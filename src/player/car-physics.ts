import { Vector3 } from 'three';
import type { Surface, Terrain } from '../world/api';
import { carTuning, surfaceFeel } from './car-config';
import { revsOf, SWEET } from './gearbox';
import { wrapAngle } from './motion';
import { HOME, PULL, type BodySpec } from './vehicles';

/** 움직임을 계산하는 데 필요한 치수와 성격 */
export type Frame = Omit<BodySpec, 'firstPlace'>;

/** throttle은 -1(브레이크와 후진)에서 1(가속), steer는 -1(왼쪽)에서 1(오른쪽)이다. */
export interface CarInput {
  throttle: number;
  steer: number;
  handbrake: boolean;
  /** 높은 단으로도 넘지 않을 빠르기(m/s). 굽은 길 앞이나 골목에서 작아진다. */
  limit?: number;
}

const GRAVITY = 9.8;
const MAX_STEP = 1 / 60;
/** 한 번에 이만큼(m)보다 멀리 옮기지 않아서, 빨리 달려도 얇은 난간을 뚫고 나가지 않는다. */
const MAX_MOVE = 0.25;
/** 보통 단에서 페달이 한 번 도는 동안 바퀴가 도는 수 */
const PEDAL = 2.3;
/** 단을 올린 힘이 사라지는 시간(초) */
const SURGE = 0.9;
/** 저절로 올리는 빠르기(그 단의 끝에 대한 비율)와, 앞 단의 끝에서 이만큼까지 느려지면 저절로 내리는 비율 */
const AUTO = { up: 0.86, down: 0.7 };
/** 단을 바꾼 뒤 저절로 다시 올리거나 내리기까지 두는 시간(초). 막 올린 단은 힘이 붙을 때까지 조금 더 기다린다. */
const REST = { up: 0.4, down: 0.2, settle: 1.3 };
/** 저절로 올린 단과, 바늘이 덜 오른 때 올린 단에 실리는 힘 */
const SOFT = 0.34;
/** 폴짝 뛰었다가 떨어지는 빠르기(m/s²). 장난감처럼 가볍지만 무게는 느껴지게 한다. */
const FALL = 11;
/** 길 위에서 높은 단의 빠르기가 줄어드는 가장 센 정도(m/s²). 함께 탄 사람이 앞으로 쏠리지 않는다. */
const EASE_DOWN = 7;

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
const approach = (value: number, goal: number, step: number): number => (Math.abs(goal - value) <= step ? goal : value + Math.sign(goal - value) * step);

/** 그 빠르기에서 앞바퀴를 꺾을 수 있는 가장 큰 각도 */
export function widest({ topSpeed, slowSteer }: Pick<BodySpec, 'topSpeed' | 'slowSteer'>, speed: number): number {
  const fast = clamp(Math.abs(speed) / topSpeed, 0, 1);
  return carTuning.fastSteer + (slowSteer - carTuning.fastSteer) * (1 - fast) ** 1.7;
}

const nearest = new Vector3();

/** 점(반지름 radius인 원)이 다른 차의 원들과 겹치지 않게 밀어낸다. */
function leave(other: Obstacle, point: Vector3, radius: number): void {
  const sin = Math.sin(other.heading);
  const cos = Math.cos(other.heading);
  const { probes, probeRadius } = other.spec;
  // 다리 위와 아래처럼 높이가 다르면 부딪히지 않는다.
  if (Math.abs(other.position.y - point.y) > 2.5) return;
  // 원들을 잇는 선에서 가장 가까운 자리를 찾으면 원과 원 사이의 틈에 끼지 않는다.
  const front = probes[0];
  const rear = probes[probes.length - 1];
  const ahead = (point.x - other.position.x) * sin + (point.z - other.position.z) * cos;
  const at = Math.max(rear, Math.min(front, ahead));
  nearest.set(other.position.x + sin * at, 0, other.position.z + cos * at);
  const dx = point.x - nearest.x;
  const dz = point.z - nearest.z;
  const gap = Math.hypot(dx, dz);
  const least = radius + probeRadius;
  if (gap >= least) return;
  const push = gap > 1e-4 ? (least - gap) / gap : 0;
  point.x += gap > 1e-4 ? dx * push : least;
  point.z += dz * push;
}

/** 차끼리 부딪칠 때 상대 차에서 보는 것 */
export interface Obstacle {
  readonly spec: Pick<BodySpec, 'probes' | 'probeRadius'>;
  readonly position: Vector3;
  readonly heading: number;
}

/**
 * 차 한 대의 움직임. 높낮이가 있는 땅 위를 달리며, 실제보다 다루기 쉽게 만들었다.
 * heading이 0이면 +z를 바라보고, steer가 양수이면 오른쪽(-x쪽)으로 꺾인다.
 */
export class CarBody {
  readonly position = new Vector3();
  heading = 0;
  /** 앞으로 가는 속도와 옆(차의 왼쪽)으로 미끄러지는 속도 */
  speed = 0;
  slide = 0;
  yawRate = 0;
  /** 핸들을 꺾은 정도. -1(왼쪽)에서 1(오른쪽) */
  steer = 0;
  /** 앞바퀴의 각도(라디안) */
  wheelAngle = 0;
  /** 땅의 기울기에 맞춘 차체의 각도 */
  pitch = 0;
  roll = 0;
  /** 가속과 회전 때문에 스프링 위에서 흔들리는 차체의 각도 */
  dive = 0;
  lean = 0;
  bounce = 0;
  /** 바퀴가 굴러간 거리(m) */
  travel = 0;
  braking = 0;
  /** 지금 들어간 단(0부터) */
  gear = 0;
  /** 저절로 올릴 수 있는 가장 높은 단. 직접 올리면 따라 올라가고, 멈춰 서면 HOME으로 돌아온다. */
  reach = HOME;
  /** 땅이 느린 정도. 모래밭에서는 단마다의 빠르기가 이만큼으로 줄어든다. */
  footing = 1;
  /** 단을 바꾸느라 엔진의 힘이 끊겨 있는 남은 시간(초) */
  clutch = 0;
  /** 바퀴가 땅에서 떨어진 높이(m)와 오르는 빠르기(m/s) */
  air = 0;
  rise = 0;
  /** 이번 프레임에 땅에 닿은 세기(m/s) */
  landed = 0;
  /** 단을 올린 뒤에 더 밀어 주는 정도. 1에서 시작해 사라진다. */
  surge = 0;
  /** 페달이 돌아간 각도(라디안). 높은 단에서는 천천히 돈다. */
  pedal = 0;
  surface: Surface = 'road';
  /** 이번 프레임에 부딪힌 세기(m/s) */
  impact = 0;
  /** 뚫고 지나갈 수 없는 다른 차들 */
  others: readonly Obstacle[] = [];

  private diveSpeed = 0;
  private leanSpeed = 0;
  private bounceSpeed = 0;
  private settled = false;
  private sinceShift = 0;
  /** 빨라지는 정도(m/s²)를 고르게 한 것 */
  private gain = 0;
  /** 지금 엔진이 미는 힘(m/s²) */
  private push = 0;
  private readonly normal = new Vector3();
  private readonly probe = new Vector3();

  constructor(
    private readonly terrain: Terrain,
    readonly spec: Frame,
  ) {}

  place(x: number, z: number, heading: number): void {
    this.position.set(x, this.terrain.heightAt(x, z), z);
    this.heading = wrapAngle(heading);
    this.stop();
    this.settled = false;
    this.settle(0);
  }

  stop(): void {
    this.speed = 0;
    this.slide = 0;
    this.yawRate = 0;
    this.braking = 0;
  }

  get stopped(): boolean {
    return Math.abs(this.speed) < 0.4 && Math.abs(this.slide) < 0.4;
  }

  /** 엔진의 회전수(gearbox.ts) */
  get revs(): number {
    return revsOf(this.speed, this);
  }

  /** 핸들을 새로 잡았다. 서 있으면 1단이고, 달리는 중에 이어받았으면 그 빠르기에 맞는 단이다. */
  ready(): void {
    const { gears } = this.spec;
    const fit = gears.findIndex((top) => top * AUTO.up > Math.abs(this.speed) / this.footing);
    this.gear = fit < 0 ? gears.length - 1 : fit;
    this.reach = Math.max(HOME, this.gear);
    this.surge = this.clutch = 0;
    this.gain = 1;
  }

  /**
   * 직접 단을 바꾼다. 'end'는 더 바꿀 단이 없고, 'slow'는 아직 느려서 올릴 수 없다는 뜻이다.
   * 바늘이 끝에 가까울 때 올리면('crisp') 힘이 가장 많이 실린다.
   */
  shift(step: 1 | -1): 'crisp' | 'soft' | 'end' | 'slow' {
    const { gears } = this.spec;
    const next = this.gear + step;
    if (next < 0 || next >= gears.length) return 'end';
    if (step < 0) {
      this.engage(next, 0);
      this.reach = next;
      return 'soft';
    }
    // 저절로 내려가는 빠르기보다 느리면 올려도 바로 다시 내려온다.
    if (Math.abs(this.speed) < gears[this.gear] * this.footing * (AUTO.down + 0.03)) return 'slow';
    const { revs } = this;
    const crisp = revs >= SWEET[0] && revs <= SWEET[1];
    this.engage(next, crisp ? 1 : SOFT + 0.2);
    this.reach = Math.max(this.reach, next);
    return crisp ? 'crisp' : 'soft';
  }

  /** 다른 사람이 바꾼 단을 따라간다. */
  follow(gear: number): void {
    if (gear !== this.gear && gear < this.spec.gears.length) this.engage(gear, gear > HOME ? 1 : SOFT);
  }

  /** 단을 넣는다. 힘이 잠깐 끊기면서 차가 숙였다가, 새 단이 물리면 뒤로 젖혀진다. */
  private engage(gear: number, surge: number): void {
    const up = gear > this.gear;
    this.surge = up ? surge : 0;
    // 저절로 바뀌는 단은 더 매끄럽게 물린다.
    this.clutch = this.spec.clutch * (surge > SOFT ? 1 : 0.6);
    this.diveSpeed += (up ? 0.3 : 0.55) / this.spec.heft;
    this.gear = gear;
    this.sinceShift = 0;
  }

  /** 빠르기에 맞춰 단이 저절로 오르내린다. HOME보다 높은 단은 직접 올린 적이 있을 때만 다시 올라간다. */
  private shiftSelf(dt: number, throttle: number): void {
    this.sinceShift += dt;
    const { gears } = this.spec;
    const speed = Math.abs(this.speed) / this.footing;
    // 모래밭이나 가파른 길에서는 단의 끝까지 가지 못한다. 더 빨라지지 않는데 다음 단이 더 세게 밀 수 있으면 일찍 올린다.
    const next = throttle * this.spec.acceleration * PULL[this.gear + 1] * (1 - (speed / gears[this.gear + 1]) ** 2);
    const up = throttle > 0.5 && this.gain < 0.3 && next > this.push - this.gain + 0.1 ? AUTO.down + 0.03 : AUTO.up;
    if (this.stopped) this.reach = HOME;
    if (this.gear > 0 && speed < gears[this.gear - 1] * AUTO.down && this.sinceShift > (this.surge > 0 && throttle > 0.1 ? REST.settle : REST.down)) this.engage(this.gear - 1, 0);
    else if (this.gear < Math.min(this.reach, gears.length - 1) && throttle > 0.1 && this.speed > 0 && speed > gears[this.gear] * up && this.sinceShift > REST.up) this.engage(this.gear + 1, SOFT);
  }

  /** 폴짝 뛴다. 이미 떠 있으면 false이다. */
  hop(): boolean {
    if (this.air > 0) return false;
    this.rise = Math.sqrt(2 * FALL * this.spec.hop);
    this.air = 0.001;
    return true;
  }

  private fly(dt: number): void {
    this.landed = 0;
    if (this.air <= 0) return;
    this.rise -= FALL * dt;
    this.air += this.rise * dt;
    if (this.air > 0) return;
    // 땅에 닿으면 스프링이 눌렸다가 튀어 오른다.
    this.landed = -this.rise;
    this.bounceSpeed -= this.landed * 0.32;
    this.diveSpeed += 0.4 / this.spec.heft;
    this.air = this.rise = 0;
  }

  drive(dt: number, input: CarInput): void {
    this.impact = 0;
    // 브라우저가 같은 시각으로 두 번 부르는 프레임에서는 움직일 것이 없다. 0으로 나누면 차가 사라진다.
    if (dt <= 0) return;
    this.shiftSelf(dt, input.throttle);
    this.fly(dt);
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6), Math.ceil((Math.abs(this.speed) * dt) / MAX_MOVE));
    const before = this.speed;
    for (let i = 0; i < steps; i++) this.step(dt / steps, input);
    this.gain += ((this.speed - before) / dt - this.gain) * (1 - Math.exp(-4 * dt));
    this.settle(dt);
  }

  private step(dt: number, { throttle, steer, handbrake, limit = Infinity }: CarInput): void {
    const { terrain, position } = this;
    const { topSpeed, acceleration, wheelBase, heft, gears, kick } = this.spec;
    const { reverseSpeed, brake, coast, steerIn, steerOut, grip } = carTuning;
    const onRoad = terrain.roadAt(position.x, position.z);
    const { feel, ease } = this.tread(onRoad);
    const speedScale = this.footing;
    const flying = this.air > 0;
    // 높은 단의 빠르기는 길 위에서 핸들을 곧게 잡았을 때만 낸다. 꺾을수록 보통 단의 빠르기로 돌아온다.
    const straight = 1 - clamp((Math.abs(this.steer) - 0.25) / 0.5, 0, 1);
    const extra = Math.max(0, Math.min(gears[this.gear], limit) - topSpeed) * ease * straight;
    const top = Math.min(topSpeed, gears[this.gear], this.gear > HOME ? limit : Infinity) * speedScale + extra;
    const drag = feel.drag * (1 - ease);
    const hold = feel.grip + (1 - feel.grip) * onRoad;

    // 핸들은 바로 꺾이지 않고 조금씩 따라간다. 손을 떼면 더 빨리 돌아온다.
    this.steer = approach(this.steer, clamp(steer, -1, 1), ((Math.abs(steer) < Math.abs(this.steer) ? steerOut : steerIn) / heft) * dt);
    this.wheelAngle = this.steer * widest(this.spec, this.speed);

    // 앞뒤 방향
    const before = this.speed;
    let push = 0;
    this.braking = 0;
    if (throttle > 0.02) {
      if (this.speed < -0.3) {
        push = brake * throttle;
        this.braking = throttle;
      } else {
        push = acceleration * PULL[this.gear] * throttle * Math.max(0, 1 - (Math.max(0, this.speed) / top) ** 2);
        if (this.speed < top) push += kick * this.surge * throttle;
        if (this.clutch > 0) push = -0.8;
      }
    } else if (throttle < -0.02) {
      if (this.speed > 0.3) {
        push = brake * throttle;
        this.braking = -throttle;
      } else {
        push = acceleration * 0.7 * throttle * Math.max(0, 1 - (Math.max(0, -this.speed) / (reverseSpeed * speedScale)) ** 2);
      }
    }
    terrain.normalAt(position.x, position.z, this.normal);
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const slope = GRAVITY * 0.55 * (this.normal.x * sin + this.normal.z * cos);
    const idle = Math.abs(throttle) <= 0.02;
    if (flying) push = this.braking = 0;
    this.push = push;
    let speed = this.speed + push * dt;
    this.fade(dt);
    const overspeed = Math.min(onRoad > 0.5 ? EASE_DOWN : 24, Math.max(0, Math.abs(speed) - top) * 1.6);
    let resist = flying ? 0 : drag + overspeed + (idle ? coast + Math.abs(speed) * 0.09 : 0.06);
    if (handbrake && !flying) resist += carTuning.handbrake * hold;
    // 발을 떼고 거의 멈춘 차는 비탈에서도 그대로 서 있는다.
    const parked = (idle || handbrake) && Math.abs(speed) < 0.35;
    if (!parked && !flying) speed += slope * dt;
    speed = approach(speed, 0, (parked ? 3 : resist) * dt);
    this.speed = speed;

    // 도는 방향. 앞바퀴 각도로 정해지지만 타이어가 버틸 수 있는 만큼만 돈다.
    const wanted = (-this.speed * Math.tan(this.wheelAngle)) / wheelBase;
    const most = (grip * hold * (handbrake ? 1.5 : 1)) / Math.max(2.5, Math.abs(this.speed));
    const turn = clamp(wanted, -most, most);
    // 떠 있는 동안에는 돌던 대로 돈다.
    if (!flying) this.yawRate += (turn - this.yawRate) * (1 - Math.exp(-(handbrake ? 5 : 9) * dt));
    this.heading = wrapAngle(this.heading + this.yawRate * dt);
    // 차가 도는 만큼 원래 가던 방향이 옆으로 밀리는 속도가 된다.
    const carried = this.speed * this.yawRate * dt;
    this.slide -= carried * (handbrake ? 0.9 : 0.35 + 0.35 * (1 - hold));
    const slideOut = (handbrake ? carTuning.slideOutHandbrake : carTuning.slideOut) * hold;
    this.slide *= Math.exp(-slideOut * dt);
    if (Math.abs(this.speed) < 0.3) this.slide *= Math.exp(-8 * dt);

    const nextSin = Math.sin(this.heading);
    const nextCos = Math.cos(this.heading);
    position.x += (nextSin * this.speed + nextCos * this.slide) * dt;
    position.z += (nextCos * this.speed - nextSin * this.slide) * dt;
    this.collide(dt);

    this.spin(dt);
    this.sway(dt, (this.speed - before) / dt, this.speed * this.yawRate);
  }

  /** 밟고 있는 땅의 느낌. ease는 땅이 나빠도 덜 느려지는 정도이다. */
  private tread(onRoad: number): { feel: (typeof surfaceFeel)[string]; ease: number } {
    const { position, terrain, spec: { nimble = 0 } } = this;
    this.surface = terrain.surfaceAt(position.x, position.z);
    const feel = surfaceFeel[this.surface] ?? surfaceFeel.grass;
    const ease = Math.max(onRoad, this.surface === 'water' ? 0 : nimble);
    this.footing = feel.speed + (1 - feel.speed) * ease;
    return { feel, ease };
  }

  /** 끊긴 힘이 이어지고, 그다음에 올린 힘이 천천히 사라진다. */
  private fade(dt: number): void {
    if (this.clutch > 0) this.clutch = Math.max(0, this.clutch - dt);
    else this.surge = this.surge < 0.02 ? 0 : this.surge * Math.exp(-dt / SURGE);
  }

  /** 굴러간 거리와, 단에 맞춰 돌아간 페달 */
  private spin(dt: number): void {
    const { topSpeed, gears, wheelRadius } = this.spec;
    this.travel += this.speed * dt;
    this.pedal += ((this.speed * dt) / wheelRadius / PEDAL) * (topSpeed / gears[this.gear]) ** 0.6;
  }

  /** 앞뒤로 놓은 원들이 장애물이나 다른 차에 닿으면 밀려나고, 부딪힌 쪽의 속도를 잃는다. */
  private collide(dt: number): void {
    const { position, probe, spec } = this;
    for (const reach of spec.probes) {
      const sin = Math.sin(this.heading);
      const cos = Math.cos(this.heading);
      const side = Math.sign(reach);
      probe.set(position.x + sin * reach, position.y, position.z + cos * reach);
      const { x, z } = probe;
      this.terrain.resolve(probe, spec.probeRadius);
      for (const other of this.others) leave(other, probe, spec.probeRadius);
      const dx = probe.x - x;
      const dz = probe.z - z;
      const depth = Math.hypot(dx, dz);
      if (depth < 1e-5) continue;
      position.x += dx;
      position.z += dz;
      const nx = dx / depth;
      const nz = dz / depth;
      const ahead = nx * sin + nz * cos;
      const across = nx * cos - nz * sin;
      const into = -(this.speed * ahead + this.slide * across);
      if (into > 0) {
        this.speed += ahead * into * 1.12;
        this.slide += across * into * 1.12;
        this.impact = Math.max(this.impact, into);
        // 비스듬히 닿으면 벽을 따라 차가 돌아간다.
        this.heading = wrapAngle(this.heading + across * side * clamp(into * 0.06, 0, 0.5) * dt * (12 / spec.heft));
      }
    }
  }

  /** 가속하면 앞이 들리고, 멈추면 숙이고, 돌면 바깥쪽으로 기운다. */
  private sway(dt: number, forward: number, sideways: number): void {
    const diveGoal = clamp(-forward * 0.0062, -0.05, 0.06);
    const leanGoal = clamp(sideways * 0.0085, -0.07, 0.07);
    const { heft } = this.spec;
    this.diveSpeed += (((diveGoal - this.dive) * 95) / heft - (this.diveSpeed * 11) / heft) * dt;
    this.dive += this.diveSpeed * dt;
    this.leanSpeed += (((leanGoal - this.lean) * 80) / heft - (this.leanSpeed * 9) / heft) * dt;
    this.lean += this.leanSpeed * dt;
  }

  /** 네 바퀴가 닿은 땅의 높이에 맞춰 차를 놓는다. 다른 사람이 운전하는 차도 이 함수로 땅에 맞춘다. */
  settle(dt: number): void {
    const { terrain, position } = this;
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const { wheelBase, track } = this.spec;
    const l = wheelBase / 2;
    const w = track / 2;
    const at = (ahead: number, left: number) => terrain.heightAt(position.x + sin * ahead + cos * left, position.z + cos * ahead - sin * left);
    const fl = at(l, w);
    const fr = at(l, -w);
    const rl = at(-l, w);
    const rr = at(-l, -w);
    const height = (fl + fr + rl + rr) / 4;
    const pitch = Math.atan2((rl + rr - fl - fr) / 2, wheelBase);
    const roll = Math.atan2((fl + rl - fr - rr) / 2, track);
    if (!this.settled || dt === 0) {
      position.y = height;
      this.pitch = pitch;
      this.roll = roll;
      this.settled = true;
      return;
    }
    const ease = 1 - Math.exp(-14 * dt);
    const lift = height - position.y;
    // 땅이 갑자기 솟으면 차체가 한 번 출렁인다.
    this.bounceSpeed += (-this.bounce * 120 - this.bounceSpeed * 9 - lift * 40 * Math.min(1, Math.abs(this.speed) / 4)) * dt;
    this.bounce = clamp(this.bounce + this.bounceSpeed * dt, -0.08, 0.05);
    position.y += lift * (Math.abs(lift) > 1.5 ? 1 : ease);
    this.pitch += (pitch - this.pitch) * ease;
    this.roll += (roll - this.roll) * ease;
  }

  /** 다른 사람이 운전하는 차의 상태를 받아서 바퀴와 차체를 움직인다. */
  mirror(dt: number, x: number, z: number, heading: number, speed: number, slide: number, yawRate: number, steer: number, braking: number): void {
    const forward = clamp((speed - this.speed) / Math.max(dt, 1e-3), -12, 12);
    this.position.x = x;
    this.position.z = z;
    this.heading = wrapAngle(heading);
    this.speed = speed;
    this.slide = slide;
    this.yawRate = yawRate;
    this.steer = steer;
    this.braking = braking;
    this.tread(this.terrain.roadAt(x, z));
    this.wheelAngle = steer * widest(this.spec, speed);
    this.spin(dt);
    this.fade(dt);
    this.fly(dt);
    this.sway(Math.min(dt, 1 / 30), forward, speed * yawRate);
    this.settle(dt);
  }
}
