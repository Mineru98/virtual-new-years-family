import { Quaternion, Vector3 } from 'three';
import { createContactShadow } from '../game/contact-shadow';
import { setMoving } from '../game/props';
import type { BikeModel } from '../world/api';
import type { CarBody } from './car-physics';
import { NOSE } from './car-view';
import type { BikeSpec } from './vehicles';

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
/** 페달 한 바퀴에 바퀴가 도는 횟수 */
/** 서 있을 때 발을 디딘 왼쪽으로 기우는 각도와, 달리면서 가장 많이 기우는 각도 */
const STAND = -0.09;
const MOST = 0.6;

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** 자전거와 오토바이의 부품을 CarBody의 상태에 맞춰 움직인다. 도는 쪽으로 기울고, 아무도 없으면 옆으로 눕는다. */
export class BikeView {
  readonly turn = new Quaternion();
  /** 옆으로 기운 각도. 오른쪽(-x)이 양수이다. */
  tilt: number;
  private fall = 0;
  private readonly level = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly axis: Vector3;
  private readonly arm = new Vector3();
  private readonly shadow;

  constructor(
    readonly model: BikeModel,
    private readonly spec: BikeSpec,
    down: number,
  ) {
    this.tilt = down * spec.fall;
    this.axis = new Vector3(0, Math.cos(spec.head.rake), -Math.sin(spec.head.rake));
    model.root.rotation.order = 'YXZ';
    this.shadow = createContactShadow(spec.halfWidth * 2.6, spec.halfLength * 2.3, 0.6, 0.8);
    this.shadow.position.y = 0.03;
    setMoving(this.shadow);
    model.root.parent?.add(this.shadow);
  }

  /** down은 눕는 쪽(-1 왼쪽, 1 오른쪽)이고, 사람이 타고 있으면 null이다. */
  apply(car: CarBody, down: number | null, dt: number): void {
    const { model, spec } = this;
    const { root, steering, front, rear, crank } = model;
    const ridden = down === null;
    const moving = clamp(Math.abs(car.speed) / 2.2, 0, 1);
    const goal = ridden ? STAND * (1 - moving) + clamp(-Math.atan((car.speed * car.yawRate) / 9.8) * 1.15, -MOST, MOST) * moving : down * spec.fall;
    if (ridden || down === 0) {
      this.fall = 0;
      this.tilt += (goal - this.tilt) * (1 - Math.exp(-7 * dt));
    } else if (Math.abs(this.tilt - goal) > 0.002 || this.fall !== 0) {
      // 넘어질 때는 점점 빨라지다가 바닥에 닿아 한 번 튄다.
      const side = Math.sign(down);
      this.fall += side * (2 + 9 * Math.abs(Math.sin(this.tilt))) * dt;
      this.tilt += this.fall * dt;
      if ((this.tilt - goal) * side > 0) {
        this.tilt = goal;
        this.fall = Math.abs(this.fall) > 0.9 ? -this.fall * 0.22 : 0;
      }
    }
    const lying = clamp(Math.abs(this.tilt) / spec.fall, 0, 1);
    root.position.copy(car.position);
    root.position.y += car.air + car.bounce * 0.5 + 0.015 + 0.035 * lying;
    // 두 바퀴로 서 있을 때는 비탈에서도 똑바로 서고, 누우면 땅을 따라 기운다.
    root.rotation.set(car.pitch - car.rise * NOSE * 1.6, car.heading, car.roll * lying);
    this.level.copy(root.quaternion);
    this.turn.copy(this.level).multiply(this.spin.setFromAxisAngle(Z, this.tilt));
    root.quaternion.copy(this.turn);
    steering.quaternion.setFromAxisAngle(this.axis, this.steerOf(car, lying));
    const roll = car.travel / spec.wheelRadius;
    front.rotation.x = rear.rotation.x = roll;
    if (crank) crank.rotation.x = car.pedal;
    // 누우면 그림자도 누운 쪽으로 넓어진다.
    this.shadow.visible = root.visible;
    this.shadow.scale.x = 1 + lying * 0.7;
    this.shadow.position.set(-0.36 * Math.sin(this.tilt) * lying, 0.035, 0).applyQuaternion(this.level).add(car.position);
    this.shadow.quaternion.copy(this.level);
  }

  private steerOf(car: CarBody, lying: number): number {
    return -car.wheelAngle * (1 - lying) + 0.42 * lying * Math.sign(this.tilt);
  }

  toWorld(car: CarBody, x: number, y: number, z: number, target: Vector3): Vector3 {
    target.set(x, y, z).applyQuaternion(this.turn).add(car.position).y += car.air;
    return target;
  }

  seat(car: CarBody, index: number, at: Vector3, turn: Quaternion): void {
    const { at: [x, y, z] } = this.spec.seats[index];
    turn.copy(this.turn).multiply(this.spin.setFromAxisAngle(X, -this.spec.recline));
    this.toWorld(car, x, y, z, at);
  }

  /** 핸들을 돌린 만큼 따라 움직이는 손잡이의 자리 */
  grip(car: CarBody, side: 1 | -1, target: Vector3): Vector3 {
    const { head, grip } = this.spec;
    this.arm.set(grip[0] * side - head.at[0], grip[1] - head.at[1], grip[2] - head.at[2]).applyAxisAngle(this.axis, -car.wheelAngle);
    return this.toWorld(car, this.arm.x + head.at[0], this.arm.y + head.at[1], this.arm.z + head.at[2], target);
  }

  /** 페달이나 발판에 올린 발의 자리. 멈춰 서면 왼발로 땅을 디딘다. */
  foot(car: CarBody, index: number, side: 1 | -1, target: Vector3): Vector3 {
    const { pegs, crank } = this.spec;
    const [x, y, z] = pegs[index];
    if (index === 0 && side === 1 && Math.abs(car.speed) < 0.5) return this.toWorld(car, 0.26, 0.09, z + 0.06, target);
    if (index > 0 || crank === 0) return this.toWorld(car, x * side, y, z, target);
    const angle = car.pedal + (side === 1 ? 0 : Math.PI);
    return this.toWorld(car, x * side, y + Math.cos(angle) * crank + 0.06, z + Math.sin(angle) * crank, target);
  }
}
