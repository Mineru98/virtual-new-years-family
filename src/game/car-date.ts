import { Vector2, Vector3 } from 'three';
import { stations } from '../core/songs';
import type { CarData, GameEvent, Shared } from '../net/messages';
import { Autopilot, laneAt, nearestOnRoad, type RoadPlace } from '../player/autopilot';
import type { Avatar } from '../player/avatar';
import { carShape } from '../player/car-config';
import { CarBody, type CarInput } from '../player/car-physics';
import { CarView } from '../player/car-view';
import { wrapAngle } from '../player/motion';
import { CAR_FLAG, RemoteCar } from '../player/remote-car';
import type { ParticleOptions } from '../world/api';
import { flatDistance, type Action, type Activity, type Prompt, type Quit, type Stage } from './activity';
import type { Gestures } from './gestures';
import type { Hands } from './hands';
import { PLACE } from './seats';

const REACH = 2.9;
/** 차의 상태를 보내는 간격(초). 1초에 12번 */
const SEND = 1 / 12;
const HEARTBEAT = 1;
/** 하늘이 이보다 밝아지면 전조등을 스스로 끈다. */
const LIGHTS_OFF_AT = 1.12;

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits + 0;

export interface CarDateOptions {
  onPhoto: () => void;
}

/** 두 사람이 함께 타는 차. 운전하는 사람의 화면이 차의 움직임을 정하고, 옆자리의 화면은 그대로 따라간다. */
export class CarDate implements Activity {
  readonly body: CarBody;
  readonly view: CarView;
  autopilot = false;
  private readonly pilot = new Autopilot();
  private readonly remote = new RemoteCar();
  private readonly input: CarInput = { throttle: 0, steer: 0, handbrake: false };
  private readonly smooth = new Vector2();
  private readonly found: Prompt[] = [];
  private readonly driverDoor: Prompt;
  private readonly passengerDoor: Prompt;
  private readonly leaving: Quit = { label: '차에서 내리기', act: () => this.leave() };
  private readonly horn: Action;
  private readonly lamps: Action;
  private readonly radio: Action;
  private readonly seatView: Action;
  private readonly auto: Action;
  private readonly swap: Action;
  private readonly buttons: Record<'driver' | 'driverPair' | 'passenger' | 'passengerPair', readonly Action[]>;
  private readonly dust: ParticleOptions;
  private readonly hand = new Vector3();
  private readonly lane: RoadPlace = { x: 0, z: 0, heading: 0 };
  private lights: boolean | null = null;
  private wantsOut = false;
  private asked = false;
  private wasDriving = false;
  private partnerDrove = false;
  private sinceSend = 0;
  private sent = '';
  private parked = '';
  private still = 0;
  private sinceDust = 0;
  private shownLights = '';
  private cabin = false;
  private roadAt = -1;
  private throttle = 0;

  constructor(
    private readonly stage: Stage,
    private readonly hands: Hands,
    gestures: Gestures,
    options: CarDateOptions,
  ) {
    const { world, seats, sync } = stage;
    this.body = new CarBody(world.terrain);
    this.view = new CarView(world);
    seats.add(PLACE.driver, ({ at, turn }) => this.view.seat(this.body, 'driver', at, turn));
    seats.add(PLACE.passenger, ({ at, turn }) => this.view.seat(this.body, 'passenger', at, turn));
    this.driverDoor = { label: '운전하기', at: new Vector3(), distance: 0, act: () => this.board(PLACE.driver) };
    this.passengerDoor = { label: '옆자리에 타기', at: new Vector3(), distance: 0, act: () => this.board(PLACE.passenger) };

    this.horn = { id: 'horn', label: '경적', icon: 'horn', hold: true, act: (down) => this.honk(down) };
    this.lamps = { id: 'lamps', label: '전조등', short: '전조등', icon: 'lamp', pressed: false, act: () => this.toggleLights() };
    this.radio = { id: 'radio', label: '라디오', short: '라디오', icon: 'radio', pressed: false, act: () => this.tune() };
    this.seatView = { id: 'view', label: '시점 바꾸기', short: '시점', icon: 'eye', pressed: false, act: () => this.changeView() };
    this.auto = { id: 'auto', label: '자동 드라이브', short: '자동', icon: 'auto', pressed: false, act: () => this.setAutopilot(!this.autopilot) };
    this.swap = { id: 'swap', label: '자리 바꾸기', short: '자리', icon: 'swap', act: () => this.askSwap() };
    const cheer: Action = { id: 'cheer', label: '만세', icon: 'cheer', act: () => gestures.play('cheer') };
    const wave: Action = { id: 'wave', label: '손 흔들기', short: '인사', icon: 'wave', act: () => gestures.play('wave') };
    const point: Action = { id: 'point', label: '저기 봐', icon: 'point', act: () => gestures.play('point') };
    const photo: Action = { id: 'photo', label: '사진 찍기', short: '사진', icon: 'camera', act: options.onPhoto };
    const { auto, radio, lamps, seatView, swap, horn } = this;
    this.buttons = {
      driver: [auto, radio, lamps, seatView, horn],
      driverPair: [auto, radio, lamps, seatView, horn, hands.toggle, swap],
      passenger: [photo, radio, seatView, swap],
      passengerPair: [photo, radio, hands.toggle, seatView, wave, cheer, point, swap],
    };
    this.dust = { at: new Vector3(), velocity: new Vector3(0, 0.7, 0), spread: 0.5, color: '#b9a88c', size: 0.5, life: 1.1, gravity: 0.25, count: 1, glow: false };
    this.body.place(...sync.shared.car);
    this.parked = sync.shared.car.join();
    this.view.apply(this.body);
    stage.motion.pushOut = (position, radius) => this.pushOut(position, radius);
    sync.events.on('car', (car) => this.remote.receive(car));
  }

  get driving(): boolean {
    return this.stage.place === PLACE.driver;
  }

  get riding(): boolean {
    return this.stage.place === PLACE.passenger;
  }

  private get inside(): boolean {
    return this.driving || this.riding;
  }

  private get partnerPlace(): number {
    return this.stage.partner?.place ?? PLACE.ground;
  }

  private get lightsOn(): boolean {
    const occupied = this.inside || this.partnerPlace === PLACE.driver || this.partnerPlace === PLACE.passenger;
    if (this.partnerPlace === PLACE.driver) return (this.remote.flags & CAR_FLAG.lights) !== 0;
    return this.lights ?? (occupied && this.stage.world.clock.value < LIGHTS_OFF_AT);
  }

  // 타고 내리기

  prompts(player: Vector3): Prompt[] {
    this.found.length = 0;
    const { body, partnerPlace } = this;
    if (this.inside || flatDistance(player, body.position) > REACH + 0.6) return this.found;
    for (const [door, side, place] of [[this.driverDoor, 1, PLACE.driver], [this.passengerDoor, -1, PLACE.passenger]] as const) {
      if (partnerPlace === place) continue;
      const x = body.position.x + Math.cos(body.heading) * side * 1.05;
      const z = body.position.z - Math.sin(body.heading) * side * 1.05;
      door.at.set(x, body.position.y + 1.55, z);
      door.distance = Math.hypot(player.x - x, player.z - z);
      if (door.distance < REACH) this.found.push(door);
    }
    return this.found;
  }

  private board(place: number): void {
    const { stage, body } = this;
    if (Math.abs(body.speed) > 2.5) {
      stage.say('차가 멈추면 탈 수 있어요.');
      return;
    }
    if (!stage.sit(place)) return;
    stage.sound.door();
    this.wantsOut = false;
    this.cabin = false;
    this.seatView.pressed = false;
    stage.rig.setView('chase');
    if (place === PLACE.driver) {
      this.still = 0;
      stage.say(stage.partner ? '왼쪽 조이스틱을 위로 밀면 출발해요.' : '왼쪽 조이스틱을 위로 밀면 출발해요. 자동 드라이브도 있어요.');
    }
  }

  quit(): Quit | null {
    return this.inside ? this.leaving : null;
  }

  private leave(): void {
    if (this.body.stopped) {
      this.getOut();
      return;
    }
    this.wantsOut = true;
    if (this.driving) this.setAutopilot(false);
    this.stage.say(this.driving ? '차를 세우고 내릴게요.' : '차가 멈추면 내릴게요.');
  }

  private getOut(): void {
    const { stage, body } = this;
    const side = this.driving ? 1 : -1;
    const wasDriver = this.driving;
    this.wantsOut = false;
    this.setAutopilot(false);
    this.honk(false);
    if (wasDriver) this.park();
    const { heading, position } = body;
    const step = carShape.doorStep * side;
    stage.sound.door();
    stage.me.hideHead(false);
    stage.rig.setView('walk');
    stage.stand(position.x + Math.cos(heading) * step, position.z - Math.sin(heading) * step, wrapAngle(heading + (Math.PI / 2) * side));
  }

  /** 다른 일을 하려면 먼저 차에서 내려야 한다. */
  drop(): void {
    if (this.inside) this.getOut();
  }

  /** 서 있는 자리를 두 사람의 상태에 저장한다. */
  private park(): void {
    const { position, heading } = this.body;
    const car: Shared['car'] = [round(position.x, 2), round(position.z, 2), round(heading, 3)];
    this.body.stop();
    if (car.join() === this.parked) return;
    this.parked = car.join();
    this.stage.sync.update({ car });
  }

  onShared({ car }: Shared): void {
    if (car.join() === this.parked) return;
    this.parked = car.join();
    if (this.driving || this.partnerPlace === PLACE.driver) return;
    this.body.place(...car);
    this.remote.clear();
  }

  /** 비어 있는 차를 가까운 도로에 세운다. */
  call(): void {
    const { stage, body, lane } = this;
    if (this.inside) return;
    if (this.partnerPlace === PLACE.driver || this.partnerPlace === PLACE.passenger) {
      stage.say(`${stage.partnerName} 님이 차에 타고 있어요.`);
      return;
    }
    const me = stage.motion.position;
    if (flatDistance(me, body.position) < 12) {
      stage.say('차가 바로 옆에 있어요.');
      return;
    }
    const nearest = nearestOnRoad(me.x, me.z);
    // 사람을 덮치지 않도록 조금 앞쪽 차로에 세운다.
    laneAt(nearest + 3, 1, lane);
    if (Math.hypot(lane.x - me.x, lane.z - me.z) < 4) laneAt(nearest + 6, 1, lane);
    body.place(lane.x, lane.z, lane.heading);
    this.remote.clear();
    this.park();
    this.view.apply(body);
    stage.sound.horn(true, 0.5);
    window.setTimeout(() => stage.sound.horn(false, 0), 180);
    stage.world.particles.emit({ at: body.position.clone().setY(body.position.y + 0.8), spread: 1.4, color: '#ffd9a0', size: 0.07, life: 1.2, count: 26, glow: true });
    const away = Math.round(flatDistance(me, body.position));
    stage.say(away > 40 ? `가까운 도로에 차를 세워 두었어요. ${away} m 거리예요.` : '차를 가까이 불렀어요.');
  }

  private askSwap(): void {
    const { stage } = this;
    if (!this.body.stopped) {
      stage.say('차를 세운 뒤에 자리를 바꿀 수 있어요.');
      return;
    }
    const other = this.driving ? PLACE.passenger : PLACE.driver;
    if (this.partnerPlace !== other) {
      if (this.driving) this.park();
      this.changeSeat(other);
      return;
    }
    this.asked = true;
    stage.sync.sendEvent({ type: 'swap', step: 'ask' });
    stage.say(`${stage.partnerName} 님에게 자리를 바꾸자고 했어요.`);
  }

  private changeSeat(place: number): void {
    this.setAutopilot(false);
    this.stage.sit(place, true);
    this.stage.sound.door();
    this.remote.clear();
  }

  onEvent(event: GameEvent): void {
    const { stage } = this;
    if (event.type === 'horn') {
      stage.sound.horn(event.down, this.nearness());
      return;
    }
    if (event.type !== 'swap' || !this.inside) return;
    const other = this.driving ? PLACE.passenger : PLACE.driver;
    if (event.step === 'ask') {
      stage.ask(`${stage.partnerName} 님이 자리를 바꾸자고 해요.`, '바꾸기', '다음에', (yes) => {
        const ready = yes && this.inside && this.body.stopped;
        if (ready && this.driving) this.park();
        stage.sync.sendEvent({ type: 'swap', step: ready ? 'accept' : 'decline' });
        if (ready) this.changeSeat(this.driving ? PLACE.passenger : PLACE.driver);
      });
    } else if (event.step === 'accept' && this.asked) {
      this.asked = false;
      if (this.driving) this.park();
      this.changeSeat(other);
    } else if (event.step === 'decline') {
      this.asked = false;
      stage.say(`${stage.partnerName} 님이 다음에 바꾸자고 해요.`);
    }
  }

  // 버튼

  actions(): readonly Action[] | null {
    if (!this.inside) return null;
    this.lamps.pressed = this.lightsOn;
    this.auto.pressed = this.autopilot;
    const { radio } = this.stage.sync.shared;
    this.radio.pressed = radio > 0;
    this.radio.label = radio > 0 ? `라디오: ${stations[radio].name}` : '라디오';
    const pair = this.hands.actions() !== null;
    this.swap.label = pair ? '자리 바꾸기' : '운전석으로 옮기기';
    this.swap.short = pair ? '자리' : '운전석';
    return this.buttons[`${this.driving ? 'driver' : 'passenger'}${pair ? 'Pair' : ''}`];
  }

  honk(down: boolean): void {
    if (!this.driving && down) return;
    if (this.horn.pressed === down) return;
    this.horn.pressed = down;
    this.stage.sound.horn(down, 1);
    this.stage.sync.sendEvent({ type: 'horn', down });
  }

  tune(): void {
    const { sync, say } = this.stage;
    const radio = (sync.shared.radio + 1) % stations.length;
    sync.update({ radio });
    say(radio === 0 ? '라디오를 껐어요.' : `라디오 ${radio}번, ${stations[radio].name}`);
  }

  toggleLights(): void {
    this.lights = !this.lightsOn;
  }

  changeView(): void {
    if (!this.inside) return;
    this.cabin = !this.cabin;
    this.seatView.pressed = this.cabin;
    this.stage.rig.setView(this.cabin ? 'cabin' : 'chase');
    this.stage.me.hideHead(this.cabin);
  }

  setAutopilot(on: boolean): void {
    if (on === this.autopilot) return;
    this.autopilot = on;
    const { position, heading } = this.body;
    if (on) this.pilot.start(position.x, position.z, heading);
    this.stage.say(on ? '해안도로를 천천히 달려요. 핸들을 돌리면 직접 운전해요.' : '이제 직접 운전해요.');
  }

  // 매 프레임

  /** 내가 운전할 때의 입력을 다듬는다. 휴대폰 조이스틱의 떨림을 줄이고, 도로에서는 차로를 살짝 따라가게 돕는다. */
  private readInput(dt: number): CarInput {
    const { input, stage, smooth, body } = this;
    const { move, arrows } = stage.input;
    const keyboard = arrows.lengthSq() > 0;
    const x = keyboard ? arrows.x : move.x;
    const y = keyboard ? arrows.y : move.y;
    if (this.autopilot && (Math.abs(x) > 0.35 || y < -0.3)) this.setAutopilot(false);
    if (this.wantsOut) {
      input.steer = 0;
      input.throttle = body.speed > 0.3 ? -0.8 : 0;
      input.handbrake = Math.abs(body.speed) < 2;
      return input;
    }
    if (this.autopilot) return this.pilot.steer(body.position.x, body.position.z, body.heading, body.speed);
    const dead = (value: number, zone: number) => (Math.abs(value) < zone ? 0 : (value - Math.sign(value) * zone) / (1 - zone));
    const steer = keyboard ? x : Math.sign(x) * Math.abs(dead(x, 0.1)) ** 1.45;
    const throttle = keyboard ? y : dead(y, 0.16);
    smooth.x += (steer - smooth.x) * (1 - Math.exp(-10 * dt));
    smooth.y += (throttle - smooth.y) * (1 - Math.exp(-9 * dt));
    input.steer = smooth.x + this.laneHelp(steer);
    input.throttle = Math.abs(throttle) < 0.01 && Math.abs(smooth.y) < 0.05 ? 0 : smooth.y;
    input.handbrake = stage.input.isDown('Space');
    return input;
  }

  private laneHelp(steer: number): number {
    const { body, stage } = this;
    if (Math.abs(steer) > 0.3 || body.speed < 5 || stage.world.terrain.roadAt(body.position.x, body.position.z) < 0.5) {
      this.roadAt = -1;
      return 0;
    }
    this.roadAt = nearestOnRoad(body.position.x, body.position.z, this.roadAt);
    const forward = laneAt(this.roadAt, 1, this.lane).heading;
    const direction = Math.abs(wrapAngle(forward - body.heading)) <= Math.PI / 2 ? 1 : -1;
    const ahead = laneAt(this.roadAt + direction * Math.round((4 + body.speed * 0.6) / 2), direction, this.lane);
    const turn = wrapAngle(Math.atan2(ahead.x - body.position.x, ahead.z - body.position.z) - body.heading);
    return Math.max(-0.3, Math.min(0.3, -turn * 0.7)) * (1 - Math.abs(steer) / 0.3);
  }

  move(dt: number): void {
    const { body, stage } = this;
    const partnerDrives = this.partnerPlace === PLACE.driver;
    if (this.driving) {
      const input = this.readInput(dt);
      this.throttle = Math.max(0, input.throttle);
      body.drive(dt, input);
      this.send(dt);
      this.wasDriving = true;
      if (body.impact > 1.2) {
        stage.rig.jolt(body.impact);
        stage.sound.thump(body.impact);
        navigator.vibrate?.(30);
      }
      this.still = body.stopped ? this.still + dt : 0;
      // 가끔 저장해 두면 창을 닫아도 차가 있던 곳에 남는다.
      if (this.still > 1.5 && this.still - dt <= 1.5) this.park();
    } else if (partnerDrives) {
      this.remote.update(dt, body);
    } else {
      if ((this.partnerDrove || this.wasDriving) && !body.stopped) {
        // 운전하던 사람의 연결이 끊겼다. 천천히 멈춰 세운다.
        this.input.throttle = body.speed > 0.5 ? -0.55 : 0;
        this.input.steer = 0;
        this.input.handbrake = Math.abs(body.speed) < 2;
        body.drive(dt, this.input);
        if (body.stopped) this.park();
      }
      if (body.stopped) this.wasDriving = false;
    }
    if (partnerDrives) this.partnerDrove = true;
    else if (body.stopped) this.partnerDrove = false;
    if (this.wantsOut && this.inside && body.stopped) this.getOut();

    this.view.apply(body);
  }

  update(dt: number): void {
    const { stage } = this;
    this.pose(stage.me, stage.place);
    if (stage.partner) this.pose(stage.partner.avatar, this.partnerPlace);
    this.shine();
    this.listen();
    this.raiseDust(dt);
  }

  /** 운전하는 사람은 핸들을 잡고, 도는 쪽을 살짝 바라본다. */
  private pose(avatar: Avatar, place: number): void {
    const { body, view } = this;
    if (place !== PLACE.driver && place !== PLACE.passenger) return;
    const seat = place === PLACE.driver ? 'driver' : 'passenger';
    avatar.step('left', view.foot(body, seat, 1, this.hand));
    avatar.step('right', view.foot(body, seat, -1, this.hand));
    if (seat === 'passenger') return;
    avatar.reach('left', view.grip(body, 1, this.hand));
    // 손을 잡고 있으면 왼손으로만 운전한다.
    if (!this.hands.role) avatar.reach('right', view.grip(body, -1, this.hand));
    if (Math.abs(body.steer) > 0.15) avatar.lookAt(view.toWorld(body, 0.4 - body.steer * 3, 1.15, 5, this.hand));
  }

  private send(dt: number): void {
    this.sinceSend += dt;
    if (this.sinceSend < SEND) return;
    const { position, heading, speed, slide, yawRate, steer, braking } = this.body;
    const flags = (braking > 0.1 ? CAR_FLAG.brake : 0) | (this.lightsOn ? CAR_FLAG.lights : 0);
    const car: CarData = [Math.round(performance.now()), round(position.x, 2), round(position.z, 2), round(heading, 3), round(speed, 2), round(slide, 2), round(yawRate, 3), round(steer, 2), flags];
    const key = car.slice(1).join();
    if (key === this.sent && this.sinceSend < HEARTBEAT) return;
    this.sent = key;
    this.sinceSend = 0;
    this.stage.sync.sendCar(car);
  }

  /** 내가 차 소리를 듣는 크기(0..1) */
  private nearness(): number {
    if (this.inside) return 1;
    const distance = this.stage.engine.camera.position.distanceTo(this.body.position);
    return 1 / (1 + (distance / 9) ** 2);
  }

  private shine(): void {
    const on = this.lightsOn;
    const brake = this.body.braking > 0.1 ? round(this.body.braking, 1) : 0;
    const key = `${on}${brake}`;
    if (key === this.shownLights) return;
    this.shownLights = key;
    this.stage.world.setCarLights(on, brake);
  }

  private listen(): void {
    const { stage, body } = this;
    const near = this.nearness();
    const occupied = this.driving || this.partnerPlace === PLACE.driver;
    const throttle = Math.min(1, this.driving ? this.throttle : Math.abs(body.speed) / 20);
    stage.sound.setEngine(occupied && near > 0.02, body.speed, throttle, near);
    const offRoad = body.surface !== 'road' && body.surface !== 'wood';
    stage.sound.setTyres(occupied ? body.speed : 0, offRoad, Math.abs(body.slide), near);
    stage.sound.setRadio(stage.sync.shared.radio, near, this.inside);
  }

  /** 모래밭과 풀밭을 달리거나 미끄러지면 뒷바퀴에서 먼지가 인다. */
  private raiseDust(dt: number): void {
    const { body, dust } = this;
    this.sinceDust += dt;
    const loose = body.surface !== 'road' && Math.abs(body.speed) > 3;
    if (this.sinceDust < 0.07 || (!loose && Math.abs(body.slide) < 2)) return;
    this.sinceDust = 0;
    dust.color = body.surface === 'wet' || body.surface === 'water' ? '#cfd8df' : loose ? '#b9a88c' : '#a9a6a2';
    this.view.toWorld(body, Math.random() > 0.5 ? 0.6 : -0.6, 0.12, -1.3, dust.at);
    this.stage.world.particles.emit(dust);
  }

  /** 걷는 사람이 차를 뚫고 지나가지 못하게 한다. */
  private pushOut(position: Vector3, radius: number): void {
    const { body } = this;
    const dx = position.x - body.position.x;
    const dz = position.z - body.position.z;
    const sin = Math.sin(body.heading);
    const cos = Math.cos(body.heading);
    const across = dx * cos - dz * sin;
    const ahead = dx * sin + dz * cos;
    const width = carShape.halfWidth + radius;
    const length = carShape.halfLength + radius;
    if (Math.abs(across) >= width || Math.abs(ahead) >= length) return;
    const outAcross = width - Math.abs(across);
    const outAhead = length - Math.abs(ahead);
    if (outAcross < outAhead) {
      const push = outAcross * Math.sign(across || 1);
      position.x += cos * push;
      position.z -= sin * push;
    } else {
      const push = outAhead * Math.sign(ahead || 1);
      position.x += sin * push;
      position.z += cos * push;
    }
  }
}
