import { Vector3 } from 'three';
import { stations } from '../core/songs';
import type { CarData, GameEvent, Shared } from '../net/messages';
import { Autopilot, laneAt, nearestOnRoad, type RoadPlace } from '../player/autopilot';
import type { Avatar } from '../player/avatar';
import type { CarInput } from '../player/car-physics';
import { wrapAngle } from '../player/motion';
import { CAR_FLAG, GEAR_AT } from '../player/remote-car';
import { HOME } from '../player/vehicles';
import { hasKeyboard } from '../ui/dom';
import type { ParticleOptions } from '../world/api';
import { map } from '../world/layout';
import { HOUR, showSeconds } from '../world/timeline';
import { flatDistance, type Action, type Activity, type Dial, type Member, type Prompt, type Quit, type Stage } from './activity';
import { Lever } from './lever';
import type { Gestures } from './gestures';
import { Ride } from './ride';
import { isDriver, vehicleOf } from './seats';

const REACH = 2;
/** 차의 상태를 보내는 간격(초) */
const SEND = 1 / 12;
const HEARTBEAT = 1;
/** 운전하던 사람이 사라지고 이만큼(초) 지나면 다른 화면이 차를 세운 자리를 알린다. */
const ABANDONED = 0.8;
/** 하늘이 이보다 밝아지면 전조등을 스스로 끈다. */
const LIGHTS_OFF_AT = 1.12;
/** 타고 내릴 수 있는 가장 빠른 속도(m/s) */
const BOARDING_SPEED = 2.5;
/** 두 번 눌러서 바로 내릴 때까지 기다리는 시간(초) */
const LEAVE_AGAIN = 6;

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits + 0;

const wording = {
  bus: { it: '버스', drive: '버스 운전하기', board: '버스에 타기', leave: '버스에서 내리기', full: '버스가 꽉 찼어요. 오픈카도 있어요.' },
  car: { it: '오픈카', drive: '오픈카 운전하기', board: '오픈카에 타기', leave: '차에서 내리기', full: '오픈카는 두 명까지 탈 수 있어요. 버스도 있어요.' },
} as const;

export interface RidesOptions {
  onPhoto: () => void;
}

/**
 * 가족 버스와 오픈카. 운전석에 앉은 사람의 화면이 차의 움직임을 정하고, 다른 화면은 그대로 따라간다.
 * 운전하던 사람의 연결이 끊기면 타고 있는 사람(없으면 방장)의 화면이 이어받아 천천히 세운다.
 */
export class Rides implements Activity {
  readonly list: readonly [Ride, Ride];
  autopilot = false;
  private readonly pilot = new Autopilot();
  private readonly input: CarInput = { throttle: 0, steer: 0, handbrake: false };
  private readonly found: Prompt[] = [];
  private readonly doors: readonly { drive: Prompt; board: Prompt }[];
  private readonly leaving: Quit = { label: '', act: () => this.leave() };
  private readonly horn: Action;
  private readonly lamps: Action;
  private readonly radio: Action;
  private readonly seatView: Action;
  private readonly auto: Action;
  private readonly shift: Action;
  private readonly wheel: Action;
  private readonly trade: Action;
  private readonly trades: readonly Action[];
  private readonly buttons: Record<'driver' | 'passenger' | 'heir', readonly Action[]>;
  private readonly dust: ParticleOptions;
  private readonly spark: ParticleOptions = { at: new Vector3(), velocity: new Vector3(), spread: 0.12, color: '#ffb066', size: 0.06, life: 0.35, gravity: 0.6, count: 6, glow: true };
  private readonly hand = new Vector3();
  private readonly point = new Vector3();
  private readonly lane: RoadPlace = { x: 0, z: 0, heading: 0 };
  private wantsOut = false;
  private sinceLeave = Infinity;
  /** 자리를 바꾸자고 청한 사람과 그 사람의 자리 */
  private asked: { id: string; place: number } | null = null;
  private tradeWith: Member | null = null;
  private still = 0;
  private waiting = 0;
  private cabin = false;
  private roadAt = -1;
  private throttle = 0;
  private readonly lever: Lever;
  /** 내가 탄 차의 계기판 */
  dial: Dial | null = null;

  constructor(
    private readonly stage: Stage,
    gestures: Gestures,
    options: RidesOptions,
  ) {
    this.lever = new Lever(stage, (step) => this.changeCruise(step));
    const { world, seats, sync } = stage;
    const { vehicles } = sync.shared;
    this.list = [new Ride(0, world, vehicles[0]), new Ride(1, world, vehicles[1])];
    const [bus, car] = this.list;
    bus.body.others = [car.body];
    car.body.others = [bus.body];
    for (const ride of this.list) {
      ride.spec.seats.forEach((_, i) => seats.add(ride.spec.firstPlace + i, ({ at, turn }) => ride.view.seat(ride.body, i, at, turn)));
    }
    this.doors = this.list.map((ride) => {
      const { drive, board } = wording[ride.spec.model];
      return {
        drive: { label: drive, at: new Vector3(), distance: 0, act: () => this.board(ride, 0) },
        board: { label: board, at: new Vector3(), distance: 0, act: () => this.boardNearest(ride) },
      };
    });

    this.horn = { id: 'horn', label: '경적', icon: 'horn', hold: true, act: (down) => this.honk(down) };
    this.lamps = { id: 'lamps', label: '전조등', icon: 'lamp', pressed: false, act: () => this.toggleLights() };
    this.radio = { id: 'radio', label: '라디오', short: '라디오', icon: 'radio', pressed: false, act: () => this.tune() };
    this.seatView = { id: 'view', label: '시점 바꾸기', short: '시점', icon: 'eye', pressed: false, act: () => this.changeView() };
    this.auto = { id: 'auto', label: '자동 드라이브', short: '자동', icon: 'auto', pressed: false, act: () => this.setAutopilot(!this.autopilot) };
    this.shift = { id: 'seat', label: '자리 옮기기', short: '자리', icon: 'swap', act: () => this.nextSeat() };
    this.wheel = { id: 'wheel', label: '운전하기', short: '운전', icon: 'wheel', act: () => this.takeWheel() };
    this.trade = { id: 'swap', label: '자리 바꾸기', icon: 'swap', act: () => this.askSwap() };
    this.trades = [this.trade];
    const cheer: Action = { id: 'cheer', label: '만세', icon: 'cheer', act: () => gestures.play('cheer') };
    const wave: Action = { id: 'wave', label: '손 흔들기', short: '인사', icon: 'wave', act: () => gestures.play('wave') };
    const point: Action = { id: 'point', label: '저기 봐', icon: 'point', act: () => gestures.play('point') };
    const photo: Action = { id: 'photo', label: '사진 찍기', short: '사진', icon: 'camera', act: options.onPhoto };
    const jump: Action = { id: 'jump', label: '점프하기', short: '점프', icon: 'jump', hold: true, act: (down) => down && this.leap() };
    const { auto, radio, lamps, seatView, horn, wheel, shift } = this;
    this.buttons = {
      driver: [auto, radio, lamps, seatView, horn, shift, jump],
      passenger: [photo, radio, wave, cheer, point, seatView, shift],
      heir: [wheel, photo, radio, wave, cheer, seatView, shift],
    };
    this.dust = { at: new Vector3(), velocity: new Vector3(0, 0.7, 0), spread: 0.5, color: '#b9a88c', size: 0.5, life: 1.1, gravity: 0.25, count: 1, glow: false };
    stage.motion.pushOut = (position, radius, dt) => {
      bus.pushOut(position, radius, dt);
      car.pushOut(position, radius, dt);
    };
    sync.events.on('car', ({ from, car: data }) => this.receive(data, from.id));
  }

  /** 내가 타고 있는 차 */
  get current(): Ride | null {
    return this.list[vehicleOf(this.stage.place)] ?? null;
  }

  get driving(): boolean {
    return this.current !== null && isDriver(this.stage.place);
  }

  get riding(): boolean {
    return this.current !== null && !this.driving;
  }

  private driverOf({ spec }: Ride): Member | null {
    return this.stage.sitter(spec.firstPlace);
  }

  /** 사람이 타고 있는지 여부. 나도 센다. */
  occupied({ spec }: Ride): boolean {
    return this.riders(spec.firstPlace, spec.seats.length) > 0;
  }

  private riders(first: number, count: number): number {
    const { place, family } = this.stage;
    let sum = place >= first && place < first + count ? 1 : 0;
    for (const { player } of family) if (player.place >= first && player.place < first + count) sum++;
    return sum;
  }

  private isFree(place: number): boolean {
    return this.stage.place !== place && this.stage.sitter(place) === null;
  }

  /**
   * 운전하는 사람이 없을 때 차를 돌보는 화면이 나인지 여부.
   * 타고 있는 사람 가운데 앞에 앉은 사람이고, 아무도 없으면 방장이다.
   */
  private keeping({ spec }: Ride): boolean {
    for (let i = 0; i < spec.seats.length; i++) {
      const place = spec.firstPlace + i;
      if (this.stage.place === place) return true;
      const sitter = this.stage.sitter(place);
      if (sitter && !sitter.peer.profile.away) return false;
    }
    return this.stage.sync.host;
  }

  private lightsOn(ride: Ride): boolean {
    const driver = this.driverOf(ride);
    if (driver) return (ride.remote.flags & CAR_FLAG.lights) !== 0;
    return ride.lights ?? (this.occupied(ride) && this.stage.world.clock.value < LIGHTS_OFF_AT);
  }

  // 타고 내리기

  prompts(player: Vector3): Prompt[] {
    const { found, list, doors, point } = this;
    found.length = 0;
    if (this.current) return found;
    for (const [i, ride] of list.entries()) {
      const { body, view, spec } = ride;
      const gap = ride.gap(player);
      if (gap > REACH || Math.abs(body.speed) > BOARDING_SPEED || Math.abs(player.y - body.position.y) > 2.4) continue;
      const { drive, board } = doors[i];
      const driver = this.driverOf(ride);
      if (!driver) {
        const [, y, z] = spec.seats[0].at;
        view.toWorld(body, spec.halfWidth, y + 1.1, z, drive.at);
        drive.distance = Math.max(gap, flatDistance(player, view.toWorld(body, spec.halfWidth + 0.5, 0, z, point)) * 0.8);
        found.push(drive);
      }
      const seat = this.nearestSeat(ride, player);
      if (seat < 0) continue;
      const [x, y, z] = spec.seats[seat].at;
      view.toWorld(body, Math.sign(x) * spec.halfWidth, y + 1.1, z, board.at);
      board.distance = gap + (driver ? 0 : 0.35);
      found.push(board);
    }
    return found;
  }

  /** 운전석을 뺀 빈자리 가운데 가장 가까운 것. 없으면 -1이다. */
  private nearestSeat({ spec, body, view }: Ride, from: Vector3): number {
    let best = -1;
    let least = Infinity;
    for (let i = 1; i < spec.seats.length; i++) {
      if (!this.isFree(spec.firstPlace + i)) continue;
      const [x, y, z] = spec.seats[i].at;
      const away = flatDistance(from, view.toWorld(body, x, y, z, this.hand));
      if (away >= least) continue;
      least = away;
      best = i;
    }
    return best;
  }

  private board(ride: Ride, seat: number): boolean {
    const { stage } = this;
    if (Math.abs(ride.body.speed) > BOARDING_SPEED) {
      stage.say(`${wording[ride.spec.model].it}가 멈추면 탈 수 있어요.`);
      return false;
    }
    if (!stage.sit(ride.spec.firstPlace + seat)) return false;
    this.settleIn(seat);
    return true;
  }

  private boardNearest(ride: Ride): void {
    const seat = this.nearestSeat(ride, this.stage.motion.position);
    if (seat < 0) this.stage.say(wording[ride.spec.model].full);
    else this.board(ride, seat);
  }

  /** 멀리 있거나 달리고 있어도 빈자리에 바로 올라탄다. 늦게 온 가족이 버스를 따라잡을 때 쓴다. */
  hop(index: number): boolean {
    const ride = this.list[index];
    const seat = this.nearestSeat(ride, ride.body.position);
    if (seat < 0 || !this.stage.sit(ride.spec.firstPlace + seat)) return false;
    this.settleIn(seat);
    this.stage.rig.snap();
    return true;
  }

  private settleIn(seat: number): void {
    const { stage } = this;
    stage.sound.door();
    this.wantsOut = false;
    this.cabin = false;
    this.seatView.pressed = false;
    this.asked = null;
    stage.rig.setView('chase');
    if (seat > 0) return;
    this.still = 0;
    stage.say(hasKeyboard() ? 'W를 누르면 출발해요. 자동 드라이브도 있어요.' : '왼쪽 아래를 위로 밀면 출발해요. 자동 드라이브도 있어요.');
  }

  quit(): Quit | null {
    const ride = this.current;
    if (!ride) return null;
    this.leaving.label = wording[ride.spec.model].leave;
    return this.leaving;
  }

  private leave(): void {
    const ride = this.current;
    if (!ride) return;
    if (ride.body.stopped || (this.riding && this.wantsOut && this.sinceLeave < LEAVE_AGAIN)) {
      this.getOut();
      return;
    }
    this.wantsOut = true;
    this.sinceLeave = 0;
    if (this.driving) this.setAutopilot(false);
    this.stage.say(this.driving ? '차를 세우고 내릴게요.' : `${wording[ride.spec.model].it}가 멈추면 내릴게요. 한 번 더 누르면 바로 내려요.`);
  }

  private getOut(): void {
    const { stage } = this;
    const ride = this.current;
    if (!ride) return;
    const { body, spec, view } = ride;
    const [x, , z] = spec.seats[ride.seatOf(stage.place)].at;
    const side = x >= 0 ? 1 : -1;
    const wasDriver = this.driving;
    this.wantsOut = false;
    this.setAutopilot(false);
    this.honk(false);
    if (wasDriver) this.park(ride);
    view.toWorld(body, spec.doorStep * side, 0, z, this.point);
    stage.sound.door();
    stage.me.hideHead(false);
    stage.rig.setView('walk');
    stage.stand(this.point.x, this.point.z, wrapAngle(body.heading + (Math.PI / 2) * side));
  }

  /** 다른 일을 하려면 먼저 차에서 내려야 한다. */
  drop(): void {
    if (this.current) this.getOut();
  }

  // 서 있는 자리

  /** 서 있는 자리를 가족 모두의 상태에 저장한다. */
  private park(ride: Ride): void {
    if (ride.park()) this.tellParked();
  }

  private tellParked(): void {
    this.stage.sync.update({ vehicles: [this.list[0].parked, this.list[1].parked] });
  }

  onShared({ vehicles }: Shared): void {
    this.list.forEach((ride, i) => {
      const at = vehicles[i];
      if (at.join() === ride.parked.join()) return;
      // 달리는 중에는 운전하는 화면이 알려 주는 자리가 맞다.
      if (!ride.body.stopped && (this.driverOf(ride) || ride.seatOf(this.stage.place) === 0)) ride.parked = at;
      else ride.moveTo(at);
    });
  }

  /** 비어 있는 차를 가까운 도로에 세운다. */
  call(index: number): void {
    const { stage, lane } = this;
    const ride = this.list[index];
    const { it } = wording[ride.spec.model];
    if (this.current) {
      stage.say('이미 차에 타고 있어요.');
      return;
    }
    if (this.occupied(ride)) {
      stage.say(`${it}에 가족이 타고 있어요. 가족 목록에서 함께 탈 수 있어요.`);
      return;
    }
    const me = stage.motion.position;
    if (ride.gap(me) < 9) {
      stage.say(`${it}가 바로 옆에 있어요.`);
      return;
    }
    // 사람이나 다른 차를 덮치지 않도록 조금씩 앞으로 옮기며 빈 차로를 찾는다.
    const nearest = nearestOnRoad(me.x, me.z);
    let step = 3;
    laneAt(nearest + step, 1, lane);
    while (step < 24 && !this.clearFor(ride)) laneAt(nearest + ++step, 1, lane);
    ride.moveTo([round(lane.x, 2), round(lane.z, 2), round(lane.heading, 3)]);
    this.tellParked();
    ride.view.apply(ride.body);
    stage.sound.horn(true, 0.5, index);
    window.setTimeout(() => stage.sound.horn(false, 0, index), 180);
    stage.world.particles.emit({ at: ride.body.position.clone().setY(ride.body.position.y + 0.8), spread: 1.4, color: '#ffd9a0', size: 0.07, life: 1.2, count: 26, glow: true });
    const away = Math.round(flatDistance(me, ride.body.position));
    stage.say(away > 40 ? `가까운 도로에 ${it}를 세워 두었어요. ${away} m 거리예요.` : `${it}를 가까이 불렀어요.`);
  }

  private clearFor(ride: Ride): boolean {
    const { lane, stage } = this;
    const least = ride.spec.halfLength + 1.4;
    const far = (at: Vector3, gap: number) => Math.hypot(at.x - lane.x, at.z - lane.z) > gap;
    const other = this.list[1 - ride.index];
    return far(stage.motion.position, least) && far(other.body.position, least + other.spec.halfLength) && stage.family.every(({ player }) => player.place !== 0 || far(player.position, least));
  }

  // 자리 옮기기

  private changeSeat(place: number, force = false): void {
    this.setAutopilot(false);
    this.honk(false);
    if (!this.stage.sit(place, force)) return;
    this.stage.sound.door();
    this.wantsOut = false;
    this.still = 0;
    this.stage.me.hideHead(this.cabin);
    this.stage.rig.setView(this.cabin ? 'cabin' : 'chase');
  }

  /** 다음 빈자리로 옮긴다. 자리를 옮기려고 내렸다가 다시 타지 않도록 앉은 채로 옮긴다. */
  private nextSeat(): void {
    const { stage } = this;
    const ride = this.current;
    if (!ride) return;
    if (!ride.body.stopped) {
      stage.say('차를 세운 뒤에 자리를 옮길 수 있어요.');
      return;
    }
    const { seats, firstPlace } = ride.spec;
    const now = ride.seatOf(stage.place);
    for (let step = 1; step < seats.length; step++) {
      const seat = (now + step) % seats.length;
      if (seat === 0 || !this.isFree(firstPlace + seat)) continue;
      if (now === 0) this.park(ride);
      this.changeSeat(firstPlace + seat, true);
      return;
    }
    stage.say('빈자리가 없어요. 바꾸고 싶은 가족을 눌러 보세요.');
  }

  private takeWheel(): void {
    const ride = this.current;
    if (!ride) return;
    if (!ride.body.stopped) this.stage.say('차를 세운 뒤에 운전할 수 있어요.');
    else if (this.isFree(ride.spec.firstPlace)) {
      this.changeSeat(ride.spec.firstPlace, true);
      this.settleIn(0);
    }
  }

  /** 같은 차에 탄 가족을 누르면 자리를 바꾸자고 할 수 있다. */
  toward(member: Member): readonly Action[] {
    const ride = this.current;
    if (!ride || !ride.body.stopped || ride.seatOf(member.player.place) < 0) return [];
    this.tradeWith = member;
    return this.trades;
  }

  private askSwap(): void {
    const { stage, tradeWith } = this;
    if (!tradeWith || !this.current) return;
    this.asked = { id: tradeWith.id, place: tradeWith.player.place };
    stage.sync.sendEvent({ type: 'swap', step: 'ask', to: tradeWith.id });
    stage.say(`${tradeWith.name} 님에게 자리를 바꾸자고 했어요.`);
  }

  onEvent(event: GameEvent, from: Member): void {
    const { stage } = this;
    if (event.type === 'horn') {
      const ride = this.list[event.vehicle];
      if (ride) stage.sound.horn(event.down, this.nearness(ride), event.vehicle);
      return;
    }
    if (event.type !== 'swap' || event.to !== stage.sync.id) return;
    const ride = this.current;
    if (event.step === 'ask') {
      if (!ride || ride.seatOf(from.player.place) < 0) return;
      const theirs = from.player.place;
      stage.ask(`${from.name} 님이 자리를 바꾸자고 해요.`, '바꾸기', '다음에', (yes) => {
        const ready = yes && ride === this.current && ride.body.stopped;
        if (ready && this.driving) this.park(ride);
        stage.sync.sendEvent({ type: 'swap', step: ready ? 'accept' : 'decline', to: from.id });
        if (ready) this.changeSeat(theirs, true);
      });
      return;
    }
    if (this.asked?.id !== from.id) return;
    const { place } = this.asked;
    this.asked = null;
    if (event.step === 'decline') {
      stage.say(`${from.name} 님이 다음에 바꾸자고 해요.`);
      return;
    }
    if (!ride || ride.seatOf(place) < 0) return;
    if (this.driving) this.park(ride);
    this.changeSeat(place, true);
  }

  // 버튼

  actions(): readonly Action[] | null {
    const ride = this.current;
    if (!ride) return null;
    this.lamps.pressed = this.lightsOn(ride);
    this.auto.pressed = this.autopilot;
    const station = this.stage.sync.shared.radio[ride.index];
    this.radio.pressed = station > 0;
    this.radio.label = station > 0 ? `라디오: ${stations[station]?.name ?? ''}` : '라디오';
    if (this.driving) return this.buttons.driver;
    return this.isFree(ride.spec.firstPlace) ? this.buttons.heir : this.buttons.passenger;
  }

  honk(down: boolean): void {
    const ride = this.current;
    if (!ride || (!this.driving && down)) return;
    if ((this.horn.pressed ?? false) === down) return;
    this.horn.pressed = down;
    this.stage.sound.horn(down, 1, ride.index);
    this.stage.sync.sendEvent({ type: 'horn', vehicle: ride.index, down });
  }

  tune(): void {
    const ride = this.current;
    if (!ride) return;
    const { sync, say } = this.stage;
    const radio: Shared['radio'] = [...sync.shared.radio];
    const station = (radio[ride.index] + 1) % stations.length;
    radio[ride.index] = station;
    sync.update({ radio });
    say(station === 0 ? '라디오를 껐어요.' : `라디오 ${station}번, ${stations[station].name}`);
  }

  toggleLights(): void {
    const ride = this.current;
    if (ride && this.driving) ride.lights = !this.lightsOn(ride);
  }

  changeView(): void {
    if (!this.current) return;
    this.cabin = !this.cabin;
    this.seatView.pressed = this.cabin;
    this.stage.rig.setView(this.cabin ? 'cabin' : 'chase');
    this.stage.me.hideHead(this.cabin);
  }

  setAutopilot(on: boolean): void {
    const ride = this.current;
    if (on === this.autopilot || (on && !ride)) return;
    this.autopilot = on;
    if (on && ride) {
      this.pilot.start(ride.body.position.x, ride.body.position.z, ride.body.heading, ride.body.speed);
      this.waiting = 0;
    }
    if (!on && ride) ride.body.reach = Math.max(HOME, ride.body.gear);
    this.stage.say(on ? '해안도로를 시원하게 달려요. 기어 단추로 더 빠르게, 더 느리게 바꿔요.' : '이제 직접 운전해요.');
  }

  /** 스스로 달리는 동안에는 기어 단추가 달리는 빠르기를 바꾼다. */
  private changeCruise(step: 1 | -1): boolean {
    const ride = this.current;
    if (!this.autopilot || !ride) return false;
    const speed = this.pilot.adjust(step, ride.spec.gears[ride.spec.gears.length - 1]);
    this.stage.say(`자동 드라이브: 시속 ${Math.round((speed * 3.6) / 10) * 10} km까지 달려요.`);
    navigator.vibrate?.(12);
    return true;
  }

  /** 운전하는 차가 폴짝 뛴다. */
  leap(): void {
    if (this.driving && this.current?.body.hop()) this.stage.sound.leap(true);
  }

  // 매 프레임

  /** 내가 운전할 때의 입력을 다듬는다. 휴대폰 조이스틱의 떨림을 줄이고, 도로에서는 차로를 살짝 따라가게 돕는다. */
  private readInput(ride: Ride, dt: number): CarInput {
    const { input, stage } = this;
    const { body, smooth } = ride;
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
    if (this.autopilot) {
      this.look(ride, dt);
      return this.pilot.steer(body, dt);
    }
    const steer = keyboard ? x : Math.sign(x) * Math.abs(dead(x, 0.1)) ** 1.45;
    const throttle = keyboard ? y : dead(y, 0.16);
    smooth.x += (steer - smooth.x) * (1 - Math.exp(-10 * dt));
    smooth.y += (throttle - smooth.y) * (1 - Math.exp(-9 * dt));
    input.steer = smooth.x + this.laneHelp(ride, steer);
    input.throttle = Math.abs(throttle) < 0.01 && Math.abs(smooth.y) < 0.05 ? 0 : smooth.y;
    input.handbrake = stage.input.isDown('Space');
    return input;
  }

  /** 자동으로 달릴 때 앞을 살핀다. 사람 앞에서는 멈추고, 서 있는 차는 비켜 가고, 볼거리가 있으면 천천히 달린다. */
  private look(ride: Ride, dt: number): void {
    const { pilot, stage } = this;
    const other = this.list[1 - ride.index];
    // 비켜 가는 동안에는 옆으로 벌어져 있으므로 더 넓게 본다. 다 지나간 다음에 원래 차로로 돌아간다.
    const ahead = ride.gapAhead(other.body.position, pilot.passing ? 5 : other.spec.halfWidth + 0.4) - other.spec.halfLength;
    const sight = 20 + ride.body.speed ** 2 / 8;
    pilot.passing = Math.abs(other.body.speed) < 2 && ahead < 26 + ride.body.speed * 1.2 && ahead > -2 * (other.spec.halfLength + ride.spec.halfLength) - 1;
    pilot.gap = pilot.passing || ahead < 0 ? Infinity : ahead;
    let blocked = false;
    pilot.care = Infinity;
    for (const { player } of stage.family) {
      if (player.place !== 0 || Math.abs(player.position.y - ride.body.position.y) > 2.4) continue;
      const beside = ride.gapAhead(player.position, BESIDE);
      if (beside > -2 * ride.spec.halfLength && beside < 6 + ride.body.speed * 1.4) pilot.care = CAREFUL;
      const gap = ride.gapAhead(player.position, 0.7);
      if (gap < 0 || gap > sight || gap >= pilot.gap) continue;
      pilot.gap = gap;
      blocked = gap < 6;
    }
    // 잠시 기다려도 비켜 주지 않으면 경적을 살짝 울리고 아주 천천히 지나간다. 그 사람의 화면이 옆으로 비켜 세운다.
    this.waiting = blocked && ride.body.speed < 0.8 ? this.waiting + dt : Math.max(0, this.waiting - dt * 2);
    if (this.waiting > 3) {
      if (this.waiting - dt <= 3) {
        this.honk(true);
        window.setTimeout(() => this.honk(false), 220);
      }
      pilot.gap = 6;
    }
    pilot.pace = pilot.eager ? 1 : this.pace(ride);
  }

  /** 드론쇼가 펼쳐지거나 해가 떠오를 때 바다가 보이는 길에서는 천천히 달린다. */
  private pace({ body }: Ride): number {
    const { value } = this.stage.world.clock;
    const watching = showSeconds(value) !== null || (value > HOUR.sunrise - 0.05 && value < HOUR.sunrise + 0.12);
    if (!watching) return 1;
    return Math.hypot(body.position.x - map.stage.x, body.position.z - map.stage.z) < 300 ? 0.5 : 0.9;
  }

  private laneHelp({ body }: Ride, steer: number): number {
    if (Math.abs(steer) > 0.3 || body.speed < 5 || this.stage.world.terrain.roadAt(body.position.x, body.position.z) < 0.5) {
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

  private receive(car: CarData, from: string): void {
    const ride = this.list[car[9]];
    if (!ride || ride.seatOf(this.stage.place) === 0) return;
    const driver = this.driverOf(ride);
    if (driver && driver.id !== from && !driver.peer.profile.away && !ride.silent) return;
    ride.remote.receive(car, from);
  }

  move(dt: number): void {
    this.sinceLeave += dt;
    this.dial = this.lever.read(this.current?.body ?? null, this.driving, this.autopilot);
    for (const ride of this.list) this.moveOne(ride, dt);
    const { current } = this;
    if (this.wantsOut && current?.body.stopped) this.getOut();
  }

  private moveOne(ride: Ride, dt: number): void {
    const { body } = ride;
    if (ride.seatOf(this.stage.place) === 0) this.driveMine(ride, dt);
    else {
      const driver = this.driverOf(ride);
      if (!ride.silent && (driver || (ride.rolling && !this.keeping(ride)))) ride.follow(dt);
      else if (ride.rolling && !body.stopped) {
        // 운전하던 사람의 연결이 끊겼다. 모두 같은 방법으로 세우고, 한 화면만 그 자리를 알려 준다.
        ride.brake(dt);
        if (this.keeping(ride)) {
          // 다 섰으면 멈춘 자리를 바로 알려서 모든 화면의 차가 같은 곳에 선다.
          if (body.stopped) {
            body.stop();
            ride.sinceSend = SEND;
          }
          this.send(ride, dt);
        }
      } else if (ride.rolling && !driver) {
        // 내린 사람이 세운 자리를 알려 주는 것이 먼저다. 소식이 없을 때만 대신 알려 준다.
        ride.idle += dt;
        if (ride.idle > ABANDONED) {
          if (this.keeping(ride)) this.park(ride);
          else ride.rolling = false;
        }
      } else if (!driver) ride.rest(dt);
      if (driver || !body.stopped) ride.idle = 0;
    }
    ride.view.apply(body);
  }

  private driveMine(ride: Ride, dt: number): void {
    const { stage } = this;
    const { body } = ride;
    const input = this.readInput(ride, dt);
    this.throttle = body.clutch > 0 ? 0 : Math.max(0, input.throttle);
    input.limit = this.lever.limit();
    // 스스로 달릴 때는 빠르기에 맞는 단을 모두 저절로 쓴다.
    if (this.autopilot) body.reach = ride.spec.gears.length - 1;
    ride.drive(dt, input);
    ride.remote.clear();
    this.send(ride, dt);
    if (body.impact > 1.2) {
      stage.rig.jolt(body.impact);
      stage.sound.thump(body.impact);
      navigator.vibrate?.(30);
    }
    this.still = body.stopped ? this.still + dt : 0;
    // 가끔 저장해 두면 창을 닫아도 차가 있던 곳에 남는다.
    if (this.still > 1.5 && this.still - dt <= 1.5) this.park(ride);
  }

  update(dt: number): void {
    const { stage } = this;
    this.pose(stage.me, stage.place);
    for (const { player, avatar } of stage.family) this.pose(avatar, player.place);
    for (const ride of this.list) {
      this.shine(ride);
      this.raiseDust(ride, dt);
      this.listen(ride);
    }
  }

  /** 운전하는 사람은 핸들을 잡고, 도는 쪽을 살짝 바라본다. */
  private pose(avatar: Avatar, place: number): void {
    const ride = this.list[vehicleOf(place)];
    if (!ride) return;
    const { body, view } = ride;
    const seat = ride.seatOf(place);
    for (const side of [1, -1] as const) {
      const foot = view.foot(body, seat, side, this.hand);
      if (foot) avatar.step(side === 1 ? 'left' : 'right', foot);
      if (seat === 0) avatar.reach(side === 1 ? 'left' : 'right', view.grip(body, side, this.hand));
    }
    const [x, y, z] = ride.spec.seats[seat].at;
    if (seat === 0 && Math.abs(body.steer) > 0.15) avatar.lookAt(view.toWorld(body, x - body.steer * 3, y + 0.73, z + 5, this.hand));
  }

  private send(ride: Ride, dt: number): void {
    ride.sinceSend += dt;
    if (ride.sinceSend < SEND) return;
    const { position, heading, speed, slide, yawRate, steer, braking } = ride.body;
    const flags = (braking > 0.1 ? CAR_FLAG.brake : 0) | (this.lightsOn(ride) ? CAR_FLAG.lights : 0) | (ride.body.air > 0 ? CAR_FLAG.hop : 0) | (ride.body.gear << GEAR_AT);
    const car: CarData = [Math.round(performance.now()), round(position.x, 2), round(position.z, 2), round(heading, 3), round(speed, 2), round(slide, 2), round(yawRate, 3), round(steer, 2), flags, ride.index];
    const key = car.slice(1).join();
    if (key === ride.sent && ride.sinceSend < HEARTBEAT) return;
    ride.sent = key;
    ride.sinceSend = 0;
    this.stage.sync.sendCar(car);
  }

  /** 내가 차 소리를 듣는 크기(0..1) */
  private nearness(ride: Ride): number {
    if (ride === this.current) return 1;
    const distance = this.stage.engine.camera.position.distanceTo(ride.body.position);
    return 1 / (1 + (distance / 9) ** 2);
  }

  private shine(ride: Ride): void {
    const on = this.lightsOn(ride);
    const brake = ride.body.braking > 0.1 ? round(ride.body.braking, 1) : 0;
    const key = `${on}${brake}`;
    if (key === ride.shownLights) return;
    ride.shownLights = key;
    this.stage.world.setCarLights(ride.index, on, brake);
  }

  private listen(ride: Ride): void {
    const { sound, sync } = this.stage;
    const { body, index, spec } = ride;
    const near = this.nearness(ride);
    const inside = ride === this.current;
    const running = (inside && this.driving) || this.driverOf(ride) !== null;
    const throttle = Math.min(1, inside && this.driving ? this.throttle : Math.abs(body.speed) / 20);
    sound.setEngine(running && near > 0.02, body.speed, throttle, near, index, body);
    if (ride.heard !== body.gear && running) {
      sound.shift(body.gear > ride.heard, near, body.surge, spec.clutch);
      if (body.gear > HOME && body.gear > ride.heard) this.puff(ride);
    }
    ride.heard = body.gear;
    if (body.landed > 0) this.land(ride, near);
    const offRoad = body.surface !== 'road' && body.surface !== 'wood';
    sound.setTyres(running ? body.speed : 0, offRoad, Math.abs(body.slide), near, index);
    sound.setRadio(sync.shared.radio[index], near, inside, index);
  }

  /** 높은 단을 넣으면 배기구에서 불꽃이 톡 튄다. */
  private puff({ body, spec, view }: Ride): void {
    const { spark } = this;
    view.toWorld(body, spec.halfWidth * 0.5, 0.28, -spec.halfLength, spark.at);
    spark.velocity!.set(-Math.sin(body.heading), 0.25, -Math.cos(body.heading)).multiplyScalar(1.6);
    spark.count = Math.round(4 + body.surge * 10);
    this.stage.world.particles.emit(spark);
  }

  /** 폴짝 뛰었다가 땅에 닿았다. */
  private land(ride: Ride, near: number): void {
    const { stage, dust } = this;
    const { body, spec } = ride;
    stage.sound.thump(body.landed * near);
    if (ride === this.current) stage.rig.jolt(body.landed * 0.9);
    if (ride === this.current && this.driving) navigator.vibrate?.(35);
    dust.color = '#a9a6a2';
    for (const side of [1, -1]) {
      for (const end of [1, -1]) {
        ride.view.toWorld(body, spec.halfWidth * side, 0.1, (spec.wheelBase / 2) * end, dust.at);
        stage.world.particles.emit(dust);
      }
    }
  }

  /** 모래밭과 풀밭을 달리거나 미끄러지면 뒷바퀴에서 먼지가 인다. */
  private raiseDust(ride: Ride, dt: number): void {
    const { dust } = this;
    const { body, spec } = ride;
    ride.sinceDust += dt;
    const loose = body.surface !== 'road' && Math.abs(body.speed) > 3;
    if (ride.sinceDust < 0.07 || (!loose && Math.abs(body.slide) < 2)) return;
    ride.sinceDust = 0;
    dust.color = body.surface === 'wet' || body.surface === 'water' ? '#cfd8df' : loose ? '#b9a88c' : '#a9a6a2';
    ride.view.toWorld(body, (spec.halfWidth - 0.25) * (Math.random() > 0.5 ? 1 : -1), 0.12, -spec.wheelBase / 2 - 0.2, dust.at);
    this.stage.world.particles.emit(dust);
  }
}

/** 스스로 달릴 때 차 옆으로 이만큼(m) 안에 사람이 있으면, 이 빠르기(m/s)로 천천히 지나간다. */
const BESIDE = 2.2;
const CAREFUL = 8;

/** 조이스틱의 가운데에서 zone만큼은 움직이지 않은 것으로 본다. */
const dead = (value: number, zone: number): number => (Math.abs(value) < zone ? 0 : (value - Math.sign(value) * zone) / (1 - zone));
