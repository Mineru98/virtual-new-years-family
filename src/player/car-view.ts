import { Group, Quaternion, Vector3, type Object3D } from 'three';
import { createContactShadow } from '../game/contact-shadow';
import { setMoving } from '../game/props';
import type { WorldApi } from '../world/api';
import { carShape, SEAT_SURFACE, carSeats, steeringWheel } from './car-config';
import type { CarBody } from './car-physics';

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** 차 모델의 부품을 CarBody의 상태에 맞춰 움직인다. */
export class CarView {
  readonly root: Object3D;
  /** 스프링 위에서 흔들리는 것까지 포함한 차체의 회전 */
  readonly turn = new Quaternion();
  private readonly body: Object3D | null;
  private readonly wheels: { node: Object3D; front: boolean }[] = [];
  private readonly steering: Object3D | null;
  private readonly steeringRest = new Quaternion();
  private readonly column = new Vector3(0, Math.sin(steeringWheel.tilt), -Math.cos(steeringWheel.tilt));
  private readonly sway = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly scratch = new Vector3();

  constructor(world: WorldApi) {
    this.body = world.part('car.body');
    this.root = this.gather(world);
    this.root.rotation.order = 'YXZ';
    this.steering = world.part('car.steering');
    if (this.steering) this.steeringRest.copy(this.steering.quaternion);
    // 차체는 낮아서 바로 밑이 거의 까맣다.
    const shadow = createContactShadow(carShape.halfWidth * 3, carShape.halfLength * 2.6, 0.88, 0.5);
    shadow.position.y = 0.04;
    setMoving(shadow);
    this.root.add(shadow);
  }

  /**
   * 차체는 스프링 위에서 흔들리고 바퀴는 땅에 붙어 있도록, 둘을 한 묶음 아래에 나란히 놓는다.
   * 묶음의 원점은 월드가 차체를 놓은 자리(바닥 가운데)이다.
   */
  private gather(world: WorldApi): Object3D {
    const { body } = this;
    const own = world.part('car') ?? (body?.parent && body.parent !== world.group ? body.parent : null);
    const root = own ?? new Group();
    if (!own) world.group.add(root);
    if (body) {
      body.updateWorldMatrix(true, true);
      const at = body.getWorldPosition(new Vector3());
      const turn = body.getWorldQuaternion(new Quaternion());
      if (body.parent !== root) root.add(body);
      root.position.copy(at);
      root.quaternion.copy(turn);
      body.position.set(0, 0, 0);
      body.quaternion.identity();
      root.updateMatrixWorld(true);
    }
    for (const name of ['fl', 'fr', 'rl', 'rr'] as const) {
      const node = world.part(`car.wheel-${name}`);
      if (!node) continue;
      root.attach(node);
      node.rotation.order = 'YXZ';
      this.wheels.push({ node, front: name[0] === 'f' });
    }
    return root;
  }

  apply(car: CarBody): void {
    const { root, body, sway } = this;
    root.position.copy(car.position);
    root.rotation.set(car.pitch, car.heading, car.roll);
    sway.setFromAxisAngle(X, car.dive).multiply(this.spin.setFromAxisAngle(Z, car.lean));
    this.turn.copy(root.quaternion).multiply(sway);
    if (body) {
      body.quaternion.copy(sway);
      body.position.y = car.bounce;
    }
    for (const { node, front } of this.wheels) node.rotation.set(car.travel / carShape.wheelRadius, front ? -car.wheelAngle : 0, 0);
    // 핸들은 앞바퀴보다 많이 돌아간다.
    this.steering?.quaternion.copy(this.steeringRest).premultiply(this.spin.setFromAxisAngle(this.column, -car.steer * 1.9));
  }

  /** 차 안의 좌표를 월드 좌표로 바꾼다. */
  toWorld(car: CarBody, x: number, y: number, z: number, target: Vector3): Vector3 {
    return target.set(x, y + car.bounce, z).applyQuaternion(this.turn).add(car.position);
  }

  /** 자리에 앉은 캐릭터의 원점과 회전 */
  seat(car: CarBody, side: 'driver' | 'passenger', at: Vector3, turn: Quaternion): void {
    const [x, y, z] = carSeats[side];
    turn.copy(this.turn).multiply(this.spin.setFromAxisAngle(X, -carSeats.recline));
    this.toWorld(car, x, y, z, at).add(this.scratch.set(0, -SEAT_SURFACE, 0).applyQuaternion(turn));
  }

  /** 앉은 사람의 왼발(+1)이나 오른발(-1)이 놓이는 바닥 */
  foot(car: CarBody, seat: 'driver' | 'passenger', side: 1 | -1, target: Vector3): Vector3 {
    const [x, , z] = carSeats[seat];
    const [out, up, ahead] = carSeats.foot;
    return this.toWorld(car, x + out * side, up, z + ahead, target);
  }

  /** 핸들의 왼쪽(+1)이나 오른쪽(-1)을 잡은 손의 자리 */
  grip(car: CarBody, side: 1 | -1, target: Vector3): Vector3 {
    const [x, y, z] = steeringWheel.at;
    const angle = Math.max(-0.9, Math.min(0.9, -car.steer * 0.9)) + (side === 1 ? 0.35 : Math.PI - 0.35);
    const across = Math.cos(angle) * steeringWheel.radius;
    const up = Math.sin(angle) * steeringWheel.radius;
    return this.toWorld(car, x + across, y + up * Math.cos(steeringWheel.tilt), z + up * Math.sin(steeringWheel.tilt), target);
  }
}

