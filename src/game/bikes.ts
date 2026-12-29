import { Vector2, Vector3 } from 'three';
import { VEHICLES, type BikeState, type CarData, type GameEvent, type Shared } from '../net/messages';
import type { Avatar } from '../player/avatar';
import { BikeView } from '../player/bike-view';
import type { CarInput } from '../player/car-physics';
import { wrapAngle } from '../player/motion';
import { CAR_FLAG, GEAR_AT } from '../player/remote-car';
import { bikeSpecs, type BikeKind, type BikeSpec } from '../player/vehicles';
import { hasKeyboard } from '../ui/dom';
import type { BikeModel, ParticleOptions, WorldApi } from '../world/api';
import { inward, outward } from '../world/indoors/site';
import { flatDistance, type Action, type Activity, type Dial, type Member, type Prompt, type Quit, type Stage } from './activity';
import { Lever } from './lever';
import type { Gestures } from './gestures';
import { Rolling } from './ride';
import type { Rides } from './rides';
import { bikeOf, isDriver, PLACE } from './seats';

const REACH = 1.9;
/** 이보다 천천히 가고 있으면 핸들을 뺏거나 뒤에 올라탈 수 있다(m/s). */
const CATCH = 3.4;
const SEND = 1 / 12;
const HEARTBEAT = 1;
/** 타던 사람이 사라지고 이만큼(초) 지나면 방장의 화면이 그 자리에 눕힌다. */
const ABANDONED = 1;
/** 뺏으려고 손을 뻗은 뒤 핸들이 비기를 기다리는 시간과, 한 번 뺏긴 사람이 다시 뺏을 수 없는 시간(초) */
const GRAB = 1.8;
const TRUCE = 4;

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits + 0;

class Bike extends Rolling {
  readonly view: BikeView;
  readonly name: string;
  readonly kind: BikeKind;
  readonly spec: BikeSpec;
  readonly first: number;
  /** 아무도 타지 않았을 때 누운 쪽. 0이면 서 있다. */
  down: number;

  constructor(
    readonly index: number,
    world: WorldApi,
    model: BikeModel,
  ) {
    const { kind, x, z, heading, down } = model.spot;
    const spec = bikeSpecs[kind];
    super(world, spec, [x, z, heading]);
    this.kind = kind;
    this.spec = spec;
    this.name = spec.name;
    this.first = PLACE.bike + index * 2;
    this.down = down;
    this.view = new BikeView(model, spec, down);
    this.view.apply(this.body, down, 0);
  }
}

/**
 * 거리에 널려 있는 자전거와 오토바이. 누워 있는 것을 일으켜 타고, 어디에서나 내리면 그 자리에 넘어진다.
 * 핸들을 잡은 사람의 화면이 움직임을 정하고, 다른 화면은 받아서 따라간다. 가족이 천천히 타고 있으면 핸들을 뺏거나 뒤에 탈 수 있다.
 */
export class Bikes implements Activity {
  readonly list: readonly Bike[];
  private readonly input: CarInput = { throttle: 0, steer: 0, handbrake: false };
  private readonly found: Prompt[] = [];
  private readonly hand = new Vector3();
  private readonly inCar = new Vector2();
  private readonly leaving: Quit = { label: '', act: () => this.getOff() };
  private readonly buttons: Record<BikeKind, readonly Action[]> & { back: readonly Action[] };
  private readonly horns: readonly Action[];
  private readonly dust: ParticleOptions;
  /** 내가 막 내려서 아직 굴러가고 있는 것 */
  private coasting: Bike | null = null;
  private coasted = 0;
  private grabbing: { bike: Bike; name: string; left: number } | null = null;
  private truce = 0;
  private throttle = 0;
  private readonly lever: Lever;
  /** 내가 탄 것의 계기판 */
  dial: Dial | null = null;
  /** 앞사람 없이 뒤에 앉아 있은 시간(초) */
  private alone = 0;

  constructor(
    private readonly stage: Stage,
    gestures: Gestures,
    private readonly rides: Rides,
    options: { onPhoto: () => void },
  ) {
    this.lever = new Lever(stage);
    const { world, seats, sync } = stage;
    this.list = world.bikes.map((model, i) => new Bike(i, world, model));
    for (const bike of this.list) {
      bike.body.others = rides.list.map(({ body }) => body);
      for (const seat of [0, 1]) seats.add(bike.first + seat, ({ at, turn }) => bike.view.seat(bike.body, seat, at, turn));
    }
    const bell: Action = { id: 'horn', label: '따르릉', icon: 'horn', hold: true, act: (down) => this.honk(down) };
    const horn: Action = { id: 'horn', label: '경적', icon: 'horn', hold: true, act: (down) => this.honk(down) };
    const cheer: Action = { id: 'cheer', label: '만세', icon: 'cheer', act: () => gestures.play('cheer') };
    const wave: Action = { id: 'wave', label: '손 흔들기', short: '인사', icon: 'wave', act: () => gestures.play('wave') };
    const point: Action = { id: 'point', label: '저기 봐', icon: 'point', act: () => gestures.play('point') };
    const photo: Action = { id: 'photo', label: '사진 찍기', short: '사진', icon: 'camera', act: options.onPhoto };
    const jump: Action = { id: 'jump', label: '점프하기', short: '점프', icon: 'jump', hold: true, act: (down) => down && this.leap() };
    this.horns = [bell, horn];
    this.buttons = { bicycle: [bell, wave, photo, jump], motorbike: [horn, wave, photo, jump], back: [photo, wave, cheer, point] };
    this.dust = { at: new Vector3(), velocity: new Vector3(0, 0.6, 0), spread: 0.3, color: '#b9a88c', size: 0.32, life: 0.9, gravity: 0.25, count: 1, glow: false };
    sync.events.on('car', ({ from, car }) => this.receive(car, from.id));
  }

  /** 내가 타고 있는 것 */
  get current(): Bike | null {
    return this.list[bikeOf(this.stage.place)] ?? null;
  }

  get driving(): boolean {
    return this.current !== null && isDriver(this.stage.place);
  }

  private riderOf({ first }: Bike): Member | null {
    return this.stage.sitter(first);
  }

  private ridden(bike: Bike): boolean {
    return this.stage.place === bike.first || this.riderOf(bike) !== null;
  }

  // 타고 내리기

  prompts(player: Vector3): Prompt[] {
    const { found, stage } = this;
    found.length = 0;
    if (stage.place !== PLACE.ground || this.grabbing) return found;
    for (const bike of this.list) {
      const { body, first, name } = bike;
      const gap = flatDistance(player, body.position);
      if (gap > REACH || Math.abs(player.y - body.position.y) > 1.6 || Math.abs(body.speed) > CATCH) continue;
      const at = this.hand.copy(body.position).setY(body.position.y + 0.95).clone();
      const rider = this.riderOf(bike);
      if (!rider) {
        found.push({ label: bike.down === 0 ? `${name} 타기` : `${name} 일으켜 타기`, at, distance: gap * 0.8, act: () => this.board(bike, 0) });
        continue;
      }
      if (!stage.sitter(first + 1)) found.push({ label: `${rider.name} 님 뒤에 타기`, at, distance: gap * 0.8, act: () => this.board(bike, 1) });
      if (this.truce <= 0) found.push({ label: `${name} 뺏어 타기`, at, distance: gap * 0.8 + 0.25, act: () => this.snatch(bike, rider) });
    }
    return found;
  }

  private board(bike: Bike, seat: 0 | 1): boolean {
    const { stage } = this;
    if (!stage.sit(bike.first + seat)) {
      stage.say(`${stage.sitter(bike.first + seat)?.name ?? '다른 가족'} 님이 먼저 잡았어요.`);
      return false;
    }
    if (this.coasting === bike) this.coasting = null;
    this.alone = 0;
    stage.rig.setView('chase');
    if (seat === 1) {
      stage.sound.pop();
      return true;
    }
    if (bike.kind === 'bicycle') stage.sound.ding(0.6);
    else stage.sound.thump(1.4);
    stage.say(hasKeyboard() ? 'W로 달리고 A, D로 기울여요. 내리면 그 자리에 두고 갈 수 있어요.' : '왼쪽 아래를 위로 밀면 달려요. 내리면 그 자리에 두고 갈 수 있어요.');
    return true;
  }

  /** 가족이 타고 있는 것의 핸들을 넘겨 달라고 한다. 그 사람의 화면이 뒷자리로 옮겨 앉으면 그때 올라탄다. */
  private snatch(bike: Bike, rider: Member): void {
    this.grabbing = { bike, name: rider.name, left: GRAB };
    this.stage.me.playOnce('reach');
    this.stage.sync.sendEvent({ type: 'snatch', bike: bike.index, to: rider.id });
  }

  /** 달리고 있어도 그 사람의 뒤에 바로 올라탄다. */
  hop(index: number): boolean {
    const bike = this.list[index];
    if (!bike || this.stage.sitter(bike.first + 1) || !this.board(bike, 1)) return false;
    this.stage.rig.snap();
    return true;
  }

  quit(): Quit | null {
    const bike = this.current;
    if (!bike) return null;
    this.leaving.label = `${bike.name}에서 내리기`;
    return this.leaving;
  }

  private getOff(): void {
    const { stage } = this;
    const bike = this.current;
    if (!bike) return;
    const { body, view, spec, first } = bike;
    const driving = this.driving;
    this.honk(false);
    const [, , z] = spec.seats[stage.place - first].at;
    view.toWorld(body, spec.doorStep, 0, z, this.hand);
    stage.rig.setView('walk');
    stage.stand(this.hand.x, this.hand.z, body.heading);
    // 뒤에 탄 사람이 있으면 그 사람이 핸들을 이어받는다. 없으면 나와 반대쪽으로 넘어진다.
    if (!driving || stage.sitter(first) || stage.sitter(first + 1)) return;
    bike.down = 1;
    this.coasting = bike;
    this.coasted = 0;
    if (Math.abs(body.speed) < 0.5) this.lay(bike);
  }

  /** 다른 일을 하려면 먼저 내려야 한다. */
  drop(): void {
    this.grabbing = null;
    if (this.current) this.getOff();
  }

  onLeave(): void {
    this.grabbing = null;
  }

  // 놓인 자리

  /** 지금 자리에 놓고 모두에게 알린다. */
  private lay(bike: Bike): void {
    if (this.coasting === bike) this.coasting = null;
    bike.park();
    bike.idle = 0;
    this.stage.sound.thump(bike.kind === 'bicycle' ? 0.9 : 1.6);
    if (bike.kind === 'bicycle') this.stage.sound.ding(0.18);
    this.tell(bike);
  }

  private tell({ index, parked, down }: Bike): void {
    const { sync } = this.stage;
    const mark = sync.shared.bikes?.[index]?.[4] ?? 0;
    const state: BikeState = [...parked, down, mark + 1];
    sync.update({ bikes: { ...sync.shared.bikes, [index]: state } });
  }

  onShared({ bikes }: Shared, first: boolean): void {
    for (const bike of this.list) {
      const state = bikes?.[bike.index];
      if (!state) continue;
      const [x, z, heading, down] = state;
      if (bike.parked[0] === x && bike.parked[1] === z && bike.parked[2] === heading && bike.down === down) continue;
      if (this.ridden(bike) || this.coasting === bike) {
        bike.parked = [x, z, heading];
        continue;
      }
      bike.down = down;
      bike.moveTo([x, z, heading]);
      if (first) bike.view.tilt = down * bike.spec.fall;
    }
  }

  onEvent(event: GameEvent, from: Member): void {
    const { stage } = this;
    if (event.type === 'horn') {
      const bike = this.list[event.vehicle - VEHICLES];
      if (bike) this.ring(bike, event.down, this.nearness(bike));
      return;
    }
    if (event.type !== 'snatch' || event.to !== stage.sync.id) return;
    const bike = this.current;
    if (!bike || bike.index !== event.bike || !this.driving || Math.abs(bike.body.speed) > CATCH + 1.5) return;
    this.truce = TRUCE;
    this.honk(false);
    // 움직임을 넘겨주기 전에 지금 자리를 한 번 더 알린다.
    bike.sinceSend = SEND;
    this.send(bike, 0);
    if (stage.sitter(bike.first + 1) || !stage.sit(bike.first + 1, true)) {
      stage.rig.setView('walk');
      this.stage.stand();
      stage.say(`${from.name} 님이 ${bike.name}를 뺏어 탔어요!`);
      return;
    }
    stage.rig.setView('chase');
    stage.say(`${from.name} 님이 핸들을 뺏었어요! 뒤에서 꼭 잡아요.`);
  }

  // 버튼

  actions(): readonly Action[] | null {
    const bike = this.current;
    if (!bike) return null;
    return this.driving ? this.buttons[bike.kind] : this.buttons.back;
  }

  honk(down: boolean): void {
    const bike = this.current;
    if (!bike || (!this.driving && down)) return;
    const horn = this.horns[bike.kind === 'bicycle' ? 0 : 1];
    if ((horn.pressed ?? false) === down) return;
    horn.pressed = down;
    this.ring(bike, down, 1);
    this.stage.sync.sendEvent({ type: 'horn', vehicle: VEHICLES + bike.index, down });
  }

  /** 타고 있는 것이 폴짝 뛴다. */
  leap(): void {
    if (this.driving && this.current?.body.hop()) this.stage.sound.leap(true);
  }

  private ring({ kind }: Bike, down: boolean, near: number): void {
    const { sound } = this.stage;
    if (kind === 'motorbike') sound.horn(down, near * 0.8);
    else if (down) {
      sound.ding(near);
      window.setTimeout(() => sound.ding(near * 0.8), 150);
    }
  }

  // 매 프레임

  private receive(car: CarData, from: string): void {
    const bike = this.list[car[9] - VEHICLES];
    if (!bike || this.stage.place === bike.first || this.coasting === bike) return;
    const rider = this.riderOf(bike);
    if (rider && rider.id !== from && !rider.peer.profile.away && !bike.silent) return;
    bike.remote.receive(car, from);
  }

  move(dt: number): void {
    this.dial = this.lever.read(this.current?.body ?? null, this.driving);
    this.truce -= dt;
    this.reachFor(dt);
    this.takeOver(dt);
    for (const bike of this.list) {
      this.moveOne(bike, dt);
      bike.view.apply(bike.body, this.ridden(bike) || this.stage.sitter(bike.first + 1) || this.stage.place === bike.first + 1 ? null : bike.down, dt);
    }
    this.shove();
  }

  /** 뺏으려고 손을 뻗은 동안 핸들이 비면 바로 올라탄다. */
  private reachFor(dt: number): void {
    const { grabbing, stage } = this;
    if (!grabbing) return;
    grabbing.left -= dt;
    const { bike, name } = grabbing;
    if (!this.riderOf(bike)) {
      this.grabbing = null;
      if (this.board(bike, 0)) stage.say(`${name} 님의 ${bike.name}를 뺏었어요! 뒤에 태우고 달려요.`);
    } else if (grabbing.left <= 0) {
      this.grabbing = null;
      stage.say('아, 놓쳤어요. 천천히 갈 때 다시 잡아 봐요.');
    }
  }

  /** 앞사람이 내리면 뒤에 탄 사람이 핸들을 이어받는다. 방금 뺏겼으면 뺏은 사람이 앉기를 기다린다. */
  private takeOver(dt: number): void {
    const { stage } = this;
    const bike = this.current;
    if (!bike || this.driving || this.riderOf(bike)) {
      this.alone = 0;
      return;
    }
    this.alone += dt;
    if (this.alone < (this.truce > 0 ? TRUCE : 0.5)) return;
    this.alone = 0;
    if (stage.sit(bike.first, true)) stage.say('이제 핸들을 잡았어요.');
    stage.rig.setView('chase');
  }

  private moveOne(bike: Bike, dt: number): void {
    const { stage } = this;
    const { body } = bike;
    if (stage.place === bike.first) {
      this.drive(bike, dt);
      return;
    }
    if (this.coasting === bike) {
      // 내린 뒤에는 옆으로 넘어지면서 조금 더 미끄러진다.
      this.coasted += dt;
      Object.assign(this.input, { throttle: 0, steer: 0, handbrake: true });
      bike.drive(dt, this.input);
      this.keepOut(bike);
      this.send(bike, dt);
      if (this.riderOf(bike)) this.coasting = null;
      else if (body.stopped || this.coasted > 1.6) this.lay(bike);
      return;
    }
    const rider = this.riderOf(bike);
    const moving = !bike.silent && (rider !== null || bike.rolling || !body.stopped);
    if (moving) bike.follow(dt);
    else if (!rider && !bike.rolling) bike.rest(dt);
    // 타던 사람의 연결이 끊겼으면 그 자리에 눕힌다.
    bike.idle = rider || !bike.rolling || !bike.silent || stage.sitter(bike.first + 1) || stage.place === bike.first + 1 ? 0 : bike.idle + dt;
    if (bike.idle < ABANDONED) return;
    bike.down ||= 1;
    if (stage.sync.host) this.lay(bike);
    else bike.rolling = false;
  }

  private drive(bike: Bike, dt: number): void {
    const { stage, input } = this;
    const { body, smooth } = bike;
    const { move, arrows } = stage.input;
    const keyboard = arrows.lengthSq() > 0;
    const steer = keyboard ? arrows.x : Math.sign(move.x) * Math.max(0, (Math.abs(move.x) - 0.1) / 0.9) ** 1.4;
    const push = keyboard ? arrows.y : Math.sign(move.y) * Math.max(0, (Math.abs(move.y) - 0.16) / 0.84);
    smooth.x += (steer - smooth.x) * (1 - Math.exp(-10 * dt));
    smooth.y += (push - smooth.y) * (1 - Math.exp(-9 * dt));
    input.steer = smooth.x;
    input.throttle = push === 0 && Math.abs(smooth.y) < 0.05 ? 0 : smooth.y;
    input.handbrake = stage.input.isDown('Space');
    this.throttle = body.clutch > 0 ? 0 : Math.max(0, input.throttle);
    input.limit = this.lever.limit();
    bike.drive(dt, input);
    bike.remote.clear();
    this.keepOut(bike);
    this.send(bike, dt);
    if (body.impact > 1.4) {
      stage.rig.jolt(body.impact * 0.7);
      stage.sound.thump(body.impact);
      navigator.vibrate?.(25);
    }
  }

  /** 가게 안으로는 타고 들어가지 못한다. 문 앞에서 멈춘다. */
  private keepOut({ body, spec }: Bike): void {
    const { rooms } = this.stage.world;
    const reach = spec.halfLength * Math.sign(body.speed || 1);
    const x = body.position.x + Math.sin(body.heading) * reach;
    const z = body.position.z + Math.cos(body.heading) * reach;
    const site = rooms.at(x, z);
    if (!site || Math.abs(site.y - body.position.y) > 1.5) return;
    const p = inward(site, x, z);
    const out = outward(site, p.x, 0.12);
    body.position.x += out.x - x;
    body.position.z += out.z - z;
    body.stop();
  }

  /** 내가 모는 차가 놓여 있는 자전거를 치면 길 옆으로 밀려난다. */
  private shove(): void {
    const { rides, stage } = this;
    const car = rides.driving ? rides.current : null;
    if (!car || Math.abs(car.body.speed) < 0.8) return;
    for (const bike of this.list) {
      const { body } = bike;
      if (this.ridden(bike) || this.coasting === bike || Math.abs(body.position.y - car.body.position.y) > 1.5 || car.gap(body.position) > 0.3) continue;
      const { x: across, y: ahead } = car.local(body.position, this.inCar);
      const side = Math.sign(across || 1);
      car.view.toWorld(car.body, side * (car.spec.halfWidth + 1), 0, ahead + 0.6 * Math.sign(car.body.speed), this.hand);
      stage.world.terrain.resolve(this.hand, 0.45);
      body.place(this.hand.x, this.hand.z, wrapAngle(body.heading + side * 0.5));
      bike.down = side;
      this.lay(bike);
    }
  }

  update(dt: number): void {
    const { stage } = this;
    this.pose(stage.me, stage.place);
    for (const { player, avatar } of stage.family) this.pose(avatar, player.place);
    let loudest: Bike | null = null;
    let near = 0;
    for (const bike of this.list) {
      if (!this.ridden(bike)) continue;
      this.raiseDust(bike, dt);
      if (bike.heard !== bike.body.gear) stage.sound.shift(bike.body.gear > bike.heard, this.nearness(bike) * (bike.kind === 'bicycle' ? 0.45 : 0.85), bike.body.surge, bike.spec.clutch);
      if (bike.body.landed > 0) this.land(bike);
      bike.heard = bike.body.gear;
      const level = bike.kind === 'motorbike' ? this.nearness(bike) : 0;
      if (level > near) [loudest, near] = [bike, level];
    }
    const mine = loudest !== null && loudest === this.current && this.driving;
    stage.sound.setEngine(loudest !== null && near > 0.02, loudest?.body.speed ?? 0, mine ? this.throttle : Math.min(1, Math.abs(loudest?.body.speed ?? 0) / 17), near, 2, loudest?.body);
  }

  /** 앞사람은 손잡이를 잡고 페달을 밟는다. 뒷사람은 앞사람의 허리를 잡는다. */
  private pose(avatar: Avatar, place: number): void {
    const bike = this.list[bikeOf(place)];
    if (!bike) return;
    const { body, view, spec } = bike;
    const seat = place - bike.first;
    for (const side of [1, -1] as const) {
      const name = side === 1 ? 'left' : 'right';
      avatar.step(name, view.foot(body, seat, side, this.hand));
      if (seat === 0) avatar.reach(name, view.grip(body, side, this.hand));
      else {
        const [, y, z] = spec.seats[0].at;
        avatar.reach(name, view.toWorld(body, 0.15 * side, y + 0.16, z + 0.02, this.hand));
      }
    }
  }

  private send(bike: Bike, dt: number): void {
    bike.sinceSend += dt;
    if (bike.sinceSend < SEND) return;
    const { position, heading, speed, slide, yawRate, steer, braking } = bike.body;
    const car: CarData = [Math.round(performance.now()), round(position.x, 2), round(position.z, 2), round(heading, 3), round(speed, 2), round(slide, 2), round(yawRate, 3), round(steer, 2), (braking > 0.1 ? CAR_FLAG.brake : 0) | (bike.body.air > 0 ? CAR_FLAG.hop : 0) | (bike.body.gear << GEAR_AT), VEHICLES + bike.index];
    const key = car.slice(1).join();
    if (key === bike.sent && bike.sinceSend < HEARTBEAT) return;
    bike.sent = key;
    bike.sinceSend = 0;
    this.stage.sync.sendCar(car);
  }

  private nearness(bike: Bike): number {
    if (bike === this.current) return 1;
    return 1 / (1 + (this.stage.engine.camera.position.distanceTo(bike.body.position) / 8) ** 2);
  }

  /** 폴짝 뛰었다가 땅에 닿았다. */
  private land(bike: Bike): void {
    const { stage, dust } = this;
    const { body, spec } = bike;
    stage.sound.thump(body.landed * 0.6 * this.nearness(bike));
    if (bike === this.current) stage.rig.jolt(body.landed * 0.7);
    if (bike === this.current && this.driving) navigator.vibrate?.(28);
    dust.color = '#a9a6a2';
    for (const end of [1, -1]) {
      bike.view.toWorld(body, 0, 0.06, (spec.wheelBase / 2) * end, dust.at);
      stage.world.particles.emit(dust);
    }
  }

  private raiseDust(bike: Bike, dt: number): void {
    const { dust } = this;
    const { body, spec } = bike;
    bike.sinceDust += dt;
    if (bike.sinceDust < 0.09 || body.surface === 'road' || body.surface === 'wood' || Math.abs(body.speed) < 3) return;
    bike.sinceDust = 0;
    dust.color = body.surface === 'wet' || body.surface === 'water' ? '#cfd8df' : '#b9a88c';
    bike.view.toWorld(body, 0, 0.08, -spec.wheelBase / 2 - 0.15, dust.at);
    this.stage.world.particles.emit(dust);
  }
}
