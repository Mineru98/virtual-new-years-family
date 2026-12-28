import { Vector2, type Vector3 } from 'three';
import type { Vec3 } from '../net/messages';
import { CarBody, type CarInput, type Frame } from '../player/car-physics';
import { CarView } from '../player/car-view';
import { wrapAngle } from '../player/motion';
import { RemoteCar } from '../player/remote-car';
import { vehicles, type VehicleSpec } from '../player/vehicles';
import type { WorldApi } from '../world/api';

/** 운전하던 화면이 이만큼(초) 조용하면 천천히 세운다. */
const SILENT = 1.1;
/** 움직임을 정하는 화면이 바뀔 때 생긴 차이가 이보다 크면(m) 잇지 않고 바로 옮긴다. */
const LEAP = 9;

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits + 0;
const same = (a: Vec3, b: Vec3): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/**
 * 여럿이 함께 보는 탈것 하나의 움직임. 한 화면에서만 계산하고 나머지 화면은 받아서 따라간다.
 * 계산하던 화면이 바뀌거나 끊겨도 튀지 않도록, 그 순간의 차이를 slip에 담아 두고 천천히 줄인다.
 */
export class Rolling {
  readonly body: CarBody;
  readonly remote = new RemoteCar();
  /** 누군가 몰던 것이 아직 다 서지 않았으면 true */
  rolling = false;
  sinceDust = 0;
  /** 마지막으로 보낸 상태와, 보내고 지난 시간(초) */
  sent = '';
  sinceSend = 0;
  /** 몰던 사람 없이 서 있은 시간(초) */
  idle = 0;
  /** 모두가 알고 있는, 서 있는 자리 */
  parked: Vec3;
  private readonly slip = { x: 0, z: 0, turn: 0 };
  /** 지금 따라가고 있는 소식(RemoteCar.source). 따라가고 있지 않으면 -1이다. */
  private following = -1;
  private readonly braking: CarInput = { throttle: 0, steer: 0, handbrake: false };
  readonly smooth = new Vector2();
  /** 소리로 알려 준 단 */
  heard: number;

  constructor(world: WorldApi, spec: Frame, at: Vec3) {
    this.body = new CarBody(world.terrain, spec);
    this.heard = this.body.gear;
    this.parked = at;
    this.body.place(...at);
  }

  get here(): Vec3 {
    const { position, heading } = this.body;
    return [round(position.x, 2), round(position.z, 2), round(heading, 3)];
  }

  /** 운전하는 화면에서 소식이 끊겼는지 여부 */
  get silent(): boolean {
    return this.remote.silence > SILENT;
  }

  /** 다른 화면이 정한 대로 움직인다. */
  follow(dt: number): void {
    const { body, slip } = this;
    const { x, z } = body.position;
    const { heading } = body;
    if (!this.remote.update(dt, body)) return;
    if (this.following !== this.remote.source) {
      this.following = this.remote.source;
      slip.x = x - body.position.x;
      slip.z = z - body.position.z;
      slip.turn = wrapAngle(heading - body.heading);
      if (Math.hypot(slip.x, slip.z) > LEAP) slip.x = slip.z = slip.turn = 0;
    }
    this.rolling = true;
    this.ease(dt);
  }

  /** 운전하던 사람이 사라지면 가던 방향으로 천천히 멈춘다. */
  brake(dt: number): void {
    this.following = -1;
    const { braking, body } = this;
    braking.throttle = body.speed > 0.5 ? -0.55 : 0;
    braking.steer = 0;
    braking.handbrake = Math.abs(body.speed) < 2;
    body.drive(dt, braking);
  }

  drive(dt: number, input: CarInput): void {
    this.following = -1;
    this.slip.x = this.slip.z = this.slip.turn = 0;
    this.rolling = true;
    this.body.drive(dt, input);
  }

  /** 서 있는 차를 다른 화면이 알려 준 자리로 옮긴다. 가까우면 미끄러지듯 맞춘다. */
  moveTo(at: Vec3): void {
    const { body, slip } = this;
    const { x, z } = body.position;
    const { heading } = body;
    this.parked = at;
    this.rolling = false;
    this.following = -1;
    this.remote.clear();
    body.place(...at);
    slip.x = x - at[0];
    slip.z = z - at[1];
    slip.turn = wrapAngle(heading - at[2]);
    if (Math.hypot(slip.x, slip.z) > LEAP) slip.x = slip.z = slip.turn = 0;
  }

  /** 서 있는 동안 남은 차이를 줄인다. */
  rest(dt: number): void {
    const { slip, body, parked } = this;
    this.following = -1;
    if (slip.x === 0 && slip.z === 0 && slip.turn === 0) return;
    body.position.x = parked[0];
    body.position.z = parked[1];
    body.heading = parked[2];
    this.ease(dt);
  }

  private ease(dt: number): void {
    const { slip, body } = this;
    if (slip.x === 0 && slip.z === 0 && slip.turn === 0) return;
    const fade = Math.exp(-3.4 * dt);
    slip.x *= fade;
    slip.z *= fade;
    slip.turn *= fade;
    if (Math.abs(slip.x) + Math.abs(slip.z) + Math.abs(slip.turn) < 0.004) slip.x = slip.z = slip.turn = 0;
    body.position.x += slip.x;
    body.position.z += slip.z;
    body.heading = wrapAngle(body.heading + slip.turn);
    body.settle(dt);
  }

  /** 지금 자리를 서 있는 자리로 정한다. 자리가 달라졌으면 true를 돌려준다. */
  park(): boolean {
    const { here } = this;
    this.body.stop();
    this.rolling = false;
    if (same(here, this.parked)) return false;
    this.parked = here;
    return true;
  }
}

/** 버스나 오픈카 한 대 */
export class Ride extends Rolling {
  readonly spec: VehicleSpec;
  readonly view: CarView;
  /** 전조등을 직접 켜거나 껐으면 그 상태 */
  lights: boolean | null = null;
  shownLights = '';

  constructor(
    readonly index: number,
    world: WorldApi,
    at: Vec3,
  ) {
    super(world, vehicles[index], at);
    this.spec = vehicles[index];
    this.view = new CarView(world, this.spec);
    this.view.apply(this.body);
  }

  /** 자리의 번호(PLACE)를 이 차의 몇 번째 자리인지로 바꾼다. 이 차의 자리가 아니면 -1이다. */
  seatOf(place: number): number {
    const index = place - this.spec.firstPlace;
    return index >= 0 && index < this.spec.seats.length ? index : -1;
  }

  /** 차 안의 좌표로 바꾼 자리. x는 옆(왼쪽이 +), y는 앞이다. */
  local(position: Vector3, target: Vector2): Vector2 {
    const { body } = this;
    const dx = position.x - body.position.x;
    const dz = position.z - body.position.z;
    const sin = Math.sin(body.heading);
    const cos = Math.cos(body.heading);
    return target.set(dx * cos - dz * sin, dx * sin + dz * cos);
  }

  /** 차체에서 떨어진 거리(m). 안쪽이면 0이다. */
  gap(position: Vector3): number {
    this.local(position, scratch);
    return Math.hypot(Math.max(0, Math.abs(scratch.x) - this.spec.halfWidth), Math.max(0, Math.abs(scratch.y) - this.spec.halfLength));
  }

  /** 가는 길 앞에 있는 것까지의 거리(m). 길에서 비켜 있으면 Infinity이고, 뒤쪽이면 음수이다. */
  gapAhead(position: Vector3, halfWidth: number): number {
    const { x, y } = this.local(position, scratch);
    return Math.abs(x) > this.spec.halfWidth + halfWidth ? Infinity : y - this.spec.halfLength;
  }

  /** 걷는 사람이 차를 뚫고 지나가지 못하게 한다. 달려오는 차 앞에 있으면 부딪히기 전에 옆으로 비켜서게 한다. */
  pushOut(position: Vector3, radius: number, dt: number): void {
    const { body, spec } = this;
    if (Math.abs(position.y - body.position.y) > 2.4) return;
    const { x: across, y: ahead } = this.local(position, scratch);
    const width = spec.halfWidth + radius;
    const length = spec.halfLength + radius;
    if (Math.abs(across) >= width + 0.2) return;
    const sin = Math.sin(body.heading);
    const cos = Math.cos(body.heading);
    const speed = Math.abs(body.speed);
    const toward = ahead * Math.sign(body.speed);
    if (speed > 0.6 && toward > 0 && Math.abs(ahead) < length + 0.4 + speed * 0.6) {
      const push = Math.min(width + 0.2 - Math.abs(across), (2.2 + speed * 0.32) * dt) * Math.sign(across || 1);
      position.x += cos * push;
      position.z -= sin * push;
      if (Math.abs(ahead) >= length) return;
    }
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

const scratch = new Vector2();
