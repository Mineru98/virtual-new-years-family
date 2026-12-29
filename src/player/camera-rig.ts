import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Terrain } from '../world/api';
import { inward, outward, type RoomSite } from '../world/indoors/site';
import type { CarBody } from './car-physics';
import type { Input } from './input';
import { wrapAngle } from './motion';

export interface Shot {
  position: Vector3;
  target: Vector3;
  /** 정하지 않으면 화면 방향에 맞는 기본 시야각을 쓴다. */
  fov?: number;
  /** true이면 뒤따라가지 않고 구도에 바로 맞춘다. */
  rigid?: boolean;
}

/** walk는 걸을 때, sit은 앉아 있을 때, chase는 차의 뒤, cabin은 차 안에서 보는 시점이다. */
export type View = 'walk' | 'sit' | 'chase' | 'cabin';

const LOOK_SPEED = 0.0052;
const AUTO_TURN_DELAY = 1.3;
/** 걸을 때 바라보는 높이. 눈보다 조금 위(m) */
const ABOVE_EYES = 0.1;
/** 좁은 곳에서도 캐릭터의 뒤통수에 붙지 않도록 남기는 거리의 비율 */
const MIN_CLEARANCE = 0.3;
/** 차 뒤에서 따라갈 때 속도에 따라 더 물러나는 거리와, 카메라의 높이에 대한 시선의 높이의 비율 */
const CHASE = { backBySpeed: 0.07, look: 0.58 };
/** 빨리 달릴수록 낮게 따라가서 길이 가까이 흐르게 한다. m/s마다 낮아지는 비율과 가장 많이 낮아지는 비율 */
const LOW = { by: 0.009, most: 0.26 };
/** 이보다 빠르면(m/s) 화면이 아주 살짝 떨린다. */
const TREMBLE = 22;
/** 차 안에서 볼 때 앞으로 내민 거리와 숙인 각도 */
const EYE = { ahead: 0.02, tilt: 0.21, tiltTall: 0.17 };
/** 볼거리를 바라보기 시작할 때까지 화면을 건드리지 않고 기다리는 시간(초) */
const CURIOUS_AFTER = 2.6;
/** 방 안에서 물러서는 거리(m) */
const INDOORS = 3.3;

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

export interface Subject {
  position: Vector3;
  heading: number;
  speed: number;
  /** 폴짝 뛰어서 땅에서 떨어진 높이(m) */
  lift: number;
  /** 발바닥에서 눈까지의 높이(m). 아이는 낮은 곳에서 본다. */
  eyes: number;
  /** 가까이 있는 사람들이 함께 보이도록 옮길 만큼과 물러설 거리(m) */
  company: Vector3;
  spread: number;
  car: CarBody | null;
  /** 직접 운전하는 중이면 true. 앞을 봐야 하므로 볼거리로 고개를 돌리지 않는다. */
  driving: boolean;
  /** 차 안에서 볼 때 눈의 자리와 차의 회전 */
  seat: Vector3 | null;
  turn: Quaternion | null;
}

/** 캐릭터와 차를 따라가는 카메라. shot을 지정하면 그 구도로 부드럽게 옮긴다. */
export class CameraRig {
  yaw = Math.PI / 2;
  pitch = -0.06;
  distance = 4.4;
  shot: Shot | null = null;
  view: View = 'walk';
  /** true이면 속도에 따라 시야각을 바꾸지 않는다. */
  calm = false;
  /** 드론쇼나 해돋이처럼 모두가 바라볼 만한 것의 방향. 화면을 끌지 않고 가만히 있으면 천천히 그쪽을 본다. */
  interest: { yaw: number; pitch: number } | null = null;

  /** 들어와 있는 방. 카메라가 벽과 천장을 뚫고 나가지 않는다. */
  indoors: RoomSite | null = null;
  /** 망원경을 볼 때 시야를 좁히는 비율 */
  zoom = 1;
  private liftY: number | null = null;
  private narrow = 1;

  private readonly position = new Vector3();
  private readonly target = new Vector3();
  private readonly goal = new Vector3();
  private readonly goalTarget = new Vector3();
  /** 시점을 바꾼 순간의 차이. 천천히 0으로 줄어서 화면이 끊기지 않는다. */
  private readonly slack = new Vector3();
  private readonly slackTarget = new Vector3();
  private readonly ahead = new Vector3();
  private mode: View | Shot = 'walk';
  private sinceLook = 10;
  private settled = false;
  private baseFov: number;
  private extraFov = 0;
  /** 차 안과 차 뒤에서 둘러본 각도 */
  private lookYaw = 0;
  private lookPitch = 0;
  private chaseYaw = 0;
  private shake = 0;
  /** 힘이 끊기면 차가 다가오고, 힘이 실리면 멀어지는 거리(m) */
  private lag = 0;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly terrain: Terrain,
    private readonly input: Input,
  ) {
    this.baseFov = camera.fov;
  }

  /** 화면 크기가 바뀌어 엔진이 시야각을 새로 정한 뒤에 부른다. */
  resized(): void {
    this.baseFov = this.camera.fov;
    this.extraFov = 0;
  }

  /** 다음 프레임에 중간 과정 없이 바로 목표 구도로 옮긴다. */
  snap(): void {
    this.settled = false;
  }

  /** 앉거나 걷기 시작할 때 heading 방향을 바라보게 한다. */
  face(heading: number, pitch = this.pitch): void {
    this.yaw = wrapAngle(heading);
    this.pitch = pitch;
  }

  /** 화면을 끌지 않는 동안 천천히 그쪽을 바라보게 한다. yaw가 null이면 높낮이만 바꾼다. */
  drift(dt: number, yaw: number | null, pitch: number): void {
    if (this.shot || this.input.dragging || this.sinceLook < 1.2 || this.view === 'chase' || this.view === 'cabin') return;
    const ease = 1 - Math.exp(-1.1 * dt);
    if (yaw !== null) this.yaw = wrapAngle(this.yaw + wrapAngle(yaw - this.yaw) * ease);
    this.pitch += (pitch - this.pitch) * ease;
  }

  setView(view: View): void {
    if (view === this.view) return;
    this.view = view;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.sinceLook = 10;
  }

  jolt(strength: number): void {
    if (!this.calm) this.shake = Math.min(0.12, this.shake + strength * 0.012);
  }

  update(dt: number, subject: Subject): void {
    const { shot, view } = this;
    let rigid = false;
    let fov = 0;
    if (shot) {
      this.goal.copy(shot.position);
      this.goalTarget.copy(shot.target);
      rigid = shot.rigid ?? false;
      if (this.indoors) this.keepInside(this.indoors);
      if (shot.fov !== undefined) fov = shot.fov - this.baseFov;
    } else if (view === 'cabin' && subject.seat && subject.turn) {
      fov = this.cabin(dt, subject.seat, subject.turn, subject.car?.heading ?? subject.heading, subject.driving);
      rigid = true;
    } else if (view === 'chase' && subject.car) {
      fov = this.chase(dt, subject.car, subject.driving);
      rigid = true;
    } else {
      this.follow(dt, subject);
    }

    // 승강기를 타면 화면도 칸과 함께 오르내린다.
    const lift = this.indoors?.kind === 'cabin' ? this.indoors.y : null;
    if (lift !== null && this.liftY !== null) {
      this.position.y += lift - this.liftY;
      this.target.y += lift - this.liftY;
    }
    this.liftY = lift;
    const mode = shot ?? view;
    if (!this.settled) {
      this.slack.set(0, 0, 0);
      this.slackTarget.set(0, 0, 0);
      this.position.copy(this.goal);
      this.target.copy(this.goalTarget);
      this.extraFov = fov;
    } else if (mode !== this.mode && rigid) {
      this.slack.subVectors(this.position, this.goal);
      this.slackTarget.subVectors(this.target, this.goalTarget);
    }
    this.mode = mode;
    this.settled = true;
    if (rigid) {
      const fade = Math.exp(-4.2 * dt);
      this.slack.multiplyScalar(fade);
      this.slackTarget.multiplyScalar(fade);
      this.position.copy(this.goal).add(this.slack);
      this.target.copy(this.goalTarget).add(this.slackTarget);
    } else {
      const ease = 1 - Math.exp(-(shot ? 3.2 : 9) * dt);
      this.position.lerp(this.goal, ease);
      this.target.lerp(this.goalTarget, ease);
    }
    this.camera.position.copy(this.position);
    if (this.shake > 0.001) {
      this.camera.position.y += Math.sin(performance.now() * 0.06) * this.shake;
      this.shake *= Math.exp(-7 * dt);
    }
    this.camera.lookAt(this.target);
    this.narrow += (this.zoom - this.narrow) * (1 - Math.exp(-3 * dt));
    this.extraFov += (fov - this.extraFov) * (1 - Math.exp(-(shot ? 3.2 : 2.4) * dt));
    const wanted = (this.baseFov + this.extraFov) * this.narrow;
    if (Math.abs(this.camera.fov - wanted) > 0.02) {
      this.camera.fov = wanted;
      this.camera.updateProjectionMatrix();
    }
  }

  private takeLook(): boolean {
    const { look } = this.input;
    if (look.lengthSq() === 0) return false;
    this.sinceLook = 0;
    return true;
  }

  private follow(dt: number, { position: focus, heading, speed, lift, eyes, company, spread }: Subject): void {
    const { look } = this.input;
    const sitting = this.view === 'sit';
    if (this.takeLook()) {
      this.yaw = wrapAngle(this.yaw - look.x * LOOK_SPEED);
      this.pitch = clamp(this.pitch - look.y * LOOK_SPEED * 0.8, -0.72, 0.5);
      look.set(0, 0);
    }
    if (this.input.wheel !== 0) {
      this.distance = clamp(this.distance + this.input.wheel * 0.004, 2.6, 9);
      this.input.wheel = 0;
    }
    this.sinceLook += dt;
    const { interest } = this;
    if (interest && !this.input.dragging && this.sinceLook > CURIOUS_AFTER && speed < 0.3) {
      const ease = 1 - Math.exp(-0.9 * dt);
      this.yaw = wrapAngle(this.yaw + wrapAngle(interest.yaw - this.yaw) * ease);
      this.pitch += (interest.pitch - this.pitch) * ease;
    }
    const turn = wrapAngle(heading - this.yaw);
    if (!sitting && speed > 0.4 && this.sinceLook > AUTO_TURN_DELAY && Math.abs(turn) < 2.3) {
      this.yaw = wrapAngle(this.yaw + turn * (1 - Math.exp(-0.9 * dt)));
    }

    this.goalTarget.set(focus.x + company.x, focus.y + lift * 0.35 + eyes + (sitting ? -0.14 : ABOVE_EYES), focus.z + company.z);
    const distance = this.indoors ? Math.min(this.distance, INDOORS) : this.distance + spread;
    const flat = Math.cos(this.pitch) * distance;
    const height = 0.55 - Math.sin(this.pitch) * distance;
    this.goal.set(this.goalTarget.x - Math.sin(this.yaw) * flat, this.goalTarget.y + height, this.goalTarget.z - Math.cos(this.yaw) * flat);
    if (this.indoors) this.keepInside(this.indoors);
    else this.keepClear(MIN_CLEARANCE, 0.35);
  }

  /** 방 안에 머물게 한다. 유리로 된 앞면으로는 나가서 안을 들여다볼 수 있다. */
  private keepInside(site: RoomSite): void {
    const { goal, goalTarget } = this;
    const from = inward(site, goalTarget.x, goalTarget.z);
    const to = inward(site, goal.x, goal.z);
    const [dx, dy, dz] = [to.x - from.x, goal.y - goalTarget.y, to.z - from.z];
    const [low, high] = [site.y + 0.35, site.y + site.h - 0.22];
    const until = (at: number, step: number, limit: number) => (Math.abs(step) < 1e-4 ? 1 : Math.max(0, (limit - at) / step));
    let t = Math.min(1, until(from.x, dx, Math.sign(dx) * (site.w / 2 - 0.24)), dz < 0 ? until(from.z, dz, -site.d + 0.24) : 1);
    if (dz > 0) {
      const glass = until(from.z, dz, -0.12);
      if (glass < t && !site.glass) t = glass;
      else if (glass < t) {
        // 문턱을 막 넘었을 때만 유리 밖에서 따라간다. 문틀이 화면을 가리는 자리에는 멈추지 않는다.
        const outside = this.view === 'walk' && from.z > -0.95;
        const past = until(from.z, dz, 0.6);
        t = outside && past < 1 ? t : until(from.z, dz, -0.42);
      }
    }
    const length = Math.hypot(dx, dz) * t;
    const p = outward(site, from.x + dx * t, from.z + dz * t);
    // 벽에 바짝 다가서면 위로 올라가서 내려다본다.
    const lift = Math.max(0, 1.5 - length) * 0.55;
    goal.set(p.x, clamp(goalTarget.y + dy * t + lift, low, high), p.z);
  }

  /** 장애물이나 언덕에 가리면 카메라를 앞으로 당기고, 땅속으로 들어가지 않게 한다. */
  private keepClear(least: number, above: number): void {
    const clear = Math.max(least, this.terrain.clearance(this.goalTarget, this.goal, 0.3));
    this.goal.set(
      this.goalTarget.x + (this.goal.x - this.goalTarget.x) * clear,
      this.goalTarget.y + (this.goal.y - this.goalTarget.y) * (0.4 + 0.6 * clear),
      this.goalTarget.z + (this.goal.z - this.goalTarget.z) * clear,
    );
    // 호텔 옥상의 바닥처럼 까마득히 높은 것은 땅으로 치지 않는다.
    const ground = this.terrain.heightAt(this.goal.x, this.goal.z);
    if (ground < this.goalTarget.y + 9) this.goal.y = Math.max(this.goal.y, Math.max(0, ground) + above);
  }

  /** 차를 탄 동안 둘러본다. 한동안 끌지 않으면 볼거리가 있는 쪽이나 앞을 본다. front는 차가 향한 방향이다. */
  private lookAround(dt: number, returns: boolean, yawLimit: number, front: number, driving: boolean): void {
    const { look } = this.input;
    if (this.takeLook()) {
      this.lookYaw = clamp(this.lookYaw - look.x * LOOK_SPEED, -yawLimit, yawLimit);
      this.lookPitch = clamp(this.lookPitch - look.y * LOOK_SPEED * 0.7, -0.6, 0.5);
      look.set(0, 0);
    }
    this.sinceLook += dt;
    if (this.input.dragging || this.sinceLook < CURIOUS_AFTER) return;
    const interest = driving ? null : this.interest;
    if (!interest && !returns) return;
    const yaw = interest ? clamp(wrapAngle(interest.yaw - front), -yawLimit, yawLimit) : 0;
    const ease = 1 - Math.exp(-(interest ? 0.9 : 1.6) * dt);
    this.lookYaw += wrapAngle(yaw - this.lookYaw) * ease;
    this.lookPitch += ((interest?.pitch ?? 0) - this.lookPitch) * ease;
  }

  private chase(dt: number, car: CarBody, driving: boolean): number {
    const speed = Math.abs(car.speed);
    const { calm } = this;
    const { back: distance, up: high } = car.spec.camera;
    const up = high * (1 - (calm ? 0 : Math.min(LOW.most, speed * LOW.by)));
    this.lag += ((calm ? 0 : car.clutch > 0 ? -0.5 : car.surge * 1.1) - this.lag) * (1 - Math.exp(-9 * dt));
    if (!calm && speed > TREMBLE) this.shake = Math.max(this.shake, (speed - TREMBLE) * 0.0006);
    if (this.mode !== 'chase') this.chaseYaw = car.heading;
    this.lookAround(dt, speed > 2, Math.PI, this.chaseYaw, driving);
    // 돌 때 카메라가 살짝 늦게 따라오면 차가 묵직하게 느껴진다.
    this.chaseYaw = wrapAngle(this.chaseYaw + wrapAngle(car.heading - this.chaseYaw) * (1 - Math.exp(-(2.2 + speed * 0.12) * dt)));
    const yaw = this.chaseYaw + this.lookYaw;
    this.yaw = wrapAngle(yaw);
    const back = distance + (this.camera.aspect < 1 ? distance * 0.2 : 0) + (calm ? 0 : speed * CHASE.backBySpeed) + this.lag;
    const lead = Math.min(5, speed * 0.22) * Math.max(0, Math.cos(this.lookYaw));
    this.goalTarget.set(car.position.x + Math.sin(car.heading) * lead, car.position.y + car.air * 0.45 + up * CHASE.look + 0.12, car.position.z + Math.cos(car.heading) * lead);
    const flat = back * Math.cos(this.lookPitch * 0.8);
    this.goal.set(car.position.x - Math.sin(yaw) * flat, car.position.y + car.air * 0.25 + up - Math.sin(this.lookPitch) * back, car.position.z - Math.cos(yaw) * flat);
    this.keepClear(0.45, 0.6);
    return calm ? 0 : Math.min(this.camera.aspect < 1 ? 20 : 24, speed * 0.72 + car.surge * 6);
  }

  private cabin(dt: number, seat: Vector3, turn: Quaternion, front: number, driving: boolean): number {
    this.lookAround(dt, false, 2.6, front, driving);
    // 세로 화면은 위아래로 넓어서, 많이 숙이면 내 목도리가 보인다.
    const tall = this.camera.aspect < 1;
    this.goal.copy(seat).add(this.ahead.set(0, 0, EYE.ahead).applyQuaternion(turn));
    this.ahead.set(Math.sin(this.lookYaw) * Math.cos(this.lookPitch), Math.sin(this.lookPitch - (tall ? EYE.tiltTall : EYE.tilt)), Math.cos(this.lookYaw) * Math.cos(this.lookPitch));
    this.goalTarget.copy(this.goal).addScaledVector(this.ahead.applyQuaternion(turn), 6);
    this.yaw = wrapAngle(Math.atan2(this.ahead.x, this.ahead.z));
    return tall ? 7 : 25;
  }
}
