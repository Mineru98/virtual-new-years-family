import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Terrain } from '../world/api';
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
const HEAD_HEIGHT = 1.2;
/** 좁은 곳에서도 캐릭터의 뒤통수에 붙지 않도록 남기는 거리의 비율 */
const MIN_CLEARANCE = 0.3;
/** 차 뒤에서 따라갈 때의 거리, 높이(m) */
const CHASE = { back: 5.6, backBySpeed: 0.11, up: 1.75, look: 1.15 };
/** 차 안에서 본 눈의 위치. 앉은 자리에서 위와 앞으로 벗어난 거리이다. */
const EYE = { up: 0.7, ahead: 0.02, tilt: 0.21, tiltTall: 0.17 };

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

export interface Subject {
  position: Vector3;
  heading: number;
  speed: number;
  partner: Vector3 | null;
  car: CarBody | null;
  /** 차 안에서 볼 때 내 자리와 차의 회전 */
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
      if (shot.fov !== undefined) fov = shot.fov - this.baseFov;
    } else if (view === 'cabin' && subject.seat && subject.turn) {
      fov = this.cabin(subject.seat, subject.turn);
      rigid = true;
    } else if (view === 'chase' && subject.car) {
      fov = this.chase(dt, subject.car);
      rigid = true;
    } else {
      this.follow(dt, subject);
    }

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
    this.extraFov += (fov - this.extraFov) * (1 - Math.exp(-(shot ? 3.2 : 2.4) * dt));
    const wanted = this.baseFov + this.extraFov;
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

  private follow(dt: number, { position: focus, heading, speed, partner }: Subject): void {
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
    const turn = wrapAngle(heading - this.yaw);
    if (!sitting && speed > 0.4 && this.sinceLook > AUTO_TURN_DELAY && Math.abs(turn) < 2.3) {
      this.yaw = wrapAngle(this.yaw + turn * (1 - Math.exp(-0.9 * dt)));
    }

    this.goalTarget.set(focus.x, focus.y + (sitting ? 0.95 : HEAD_HEIGHT), focus.z);
    let distance = this.distance;
    if (partner) {
      const gap = Math.hypot(partner.x - focus.x, partner.z - focus.z);
      if (gap < 5) {
        // 상대가 가까이 있으면 두 사람이 함께 보이도록 가운데로 옮긴다.
        const weight = 0.5 * (1 - Math.max(0, gap - 2.5) / 2.5);
        this.goalTarget.x += (partner.x - focus.x) * Math.min(0.5, weight);
        this.goalTarget.z += (partner.z - focus.z) * Math.min(0.5, weight);
        distance += Math.min(2, gap * 0.62);
      }
    }

    const flat = Math.cos(this.pitch) * distance;
    const height = 0.55 - Math.sin(this.pitch) * distance;
    this.goal.set(this.goalTarget.x - Math.sin(this.yaw) * flat, this.goalTarget.y + height, this.goalTarget.z - Math.cos(this.yaw) * flat);
    this.keepClear(MIN_CLEARANCE, 0.35);
  }

  /** 장애물이나 언덕에 가리면 카메라를 앞으로 당기고, 땅속으로 들어가지 않게 한다. */
  private keepClear(least: number, above: number): void {
    const clear = Math.max(least, this.terrain.clearance(this.goalTarget, this.goal, 0.3));
    this.goal.set(
      this.goalTarget.x + (this.goal.x - this.goalTarget.x) * clear,
      this.goalTarget.y + (this.goal.y - this.goalTarget.y) * (0.4 + 0.6 * clear),
      this.goalTarget.z + (this.goal.z - this.goalTarget.z) * clear,
    );
    this.goal.y = Math.max(this.goal.y, Math.max(0, this.terrain.heightAt(this.goal.x, this.goal.z)) + above);
  }

  /** 차를 탄 동안 둘러본다. 한동안 끌지 않으면 다시 앞을 본다. */
  private lookAround(dt: number, returns: boolean, yawLimit: number): void {
    const { look } = this.input;
    if (this.takeLook()) {
      this.lookYaw = clamp(this.lookYaw - look.x * LOOK_SPEED, -yawLimit, yawLimit);
      this.lookPitch = clamp(this.lookPitch - look.y * LOOK_SPEED * 0.7, -0.6, 0.5);
      look.set(0, 0);
    }
    this.sinceLook += dt;
    if (!returns || this.input.dragging || this.sinceLook < 2.2) return;
    const fade = Math.exp(-1.6 * dt);
    this.lookYaw *= fade;
    this.lookPitch *= fade;
  }

  private chase(dt: number, car: CarBody): number {
    const speed = Math.abs(car.speed);
    this.lookAround(dt, speed > 2, Math.PI);
    if (this.mode !== 'chase') this.chaseYaw = car.heading;
    // 돌 때 카메라가 살짝 늦게 따라오면 차가 묵직하게 느껴진다.
    this.chaseYaw = wrapAngle(this.chaseYaw + wrapAngle(car.heading - this.chaseYaw) * (1 - Math.exp(-(2.2 + speed * 0.12) * dt)));
    const yaw = this.chaseYaw + this.lookYaw;
    this.yaw = wrapAngle(yaw);
    const back = CHASE.back + (this.camera.aspect < 1 ? 1.1 : 0) + (this.calm ? 0 : speed * CHASE.backBySpeed);
    const lead = Math.min(5, speed * 0.22) * Math.max(0, Math.cos(this.lookYaw));
    this.goalTarget.set(car.position.x + Math.sin(car.heading) * lead, car.position.y + CHASE.look, car.position.z + Math.cos(car.heading) * lead);
    const flat = back * Math.cos(this.lookPitch * 0.8);
    this.goal.set(car.position.x - Math.sin(yaw) * flat, car.position.y + CHASE.up - Math.sin(this.lookPitch) * back, car.position.z - Math.cos(yaw) * flat);
    this.keepClear(0.45, 0.6);
    return this.calm ? 0 : Math.min(11, speed * 0.55);
  }

  private cabin(seat: Vector3, turn: Quaternion): number {
    this.lookAround(0.016, false, 2.4);
    // 세로 화면은 위아래로 넓어서, 많이 숙이면 내 목도리가 보인다.
    const tall = this.camera.aspect < 1;
    this.goal.copy(seat).add(this.ahead.set(0, EYE.up, EYE.ahead).applyQuaternion(turn));
    this.ahead.set(Math.sin(this.lookYaw) * Math.cos(this.lookPitch), Math.sin(this.lookPitch - (tall ? EYE.tiltTall : EYE.tilt)), Math.cos(this.lookYaw) * Math.cos(this.lookPitch));
    this.goalTarget.copy(this.goal).addScaledVector(this.ahead.applyQuaternion(turn), 6);
    this.yaw = wrapAngle(Math.atan2(this.ahead.x, this.ahead.z));
    return tall ? 7 : 25;
  }
}
