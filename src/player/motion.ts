import { Vector2, Vector3 } from 'three';
import type { Terrain } from '../world/api';
import { Leap } from './leap';

const WALK_SPEED = 1.9;
const RUN_SPEED = 4.2;
/** 걸어 다니는 사람이 차지하는 반지름(m) */
export const RADIUS = 0.3;

export type Gait = 'idle' | 'walk' | 'run';

export const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** 내 캐릭터의 위치와 방향을 계산한다. 방향 0은 +z(남쪽), π/2는 +x(바다)를 바라보는 상태이다. */
export class Motion {
  readonly position = new Vector3();
  heading = Math.PI / 2;
  speed = 0;
  gait: Gait = 'idle';
  /** 점프. position은 늘 땅 위의 자리이고, 떠 있는 높이는 따로 센다. */
  readonly leap = new Leap();

  private readonly velocity = new Vector2();
  private readonly wish = new Vector2();
  private readonly normal = new Vector3();
  /** 차처럼 움직이는 장애물에서 밀어낸다. 게임이 채워 넣는다. */
  pushOut: (position: Vector3, radius: number, dt: number) => void = () => {};

  constructor(private readonly terrain: Terrain) {}

  place(x: number, z: number, heading: number): void {
    this.position.set(x, this.terrain.heightAt(x, z), z);
    this.heading = heading;
    this.halt();
  }

  halt(): void {
    this.velocity.set(0, 0);
    this.speed = 0;
    this.gait = 'idle';
  }

  /** 가만히 서 있을 때도 다가오는 차에게 자리를 비켜 준다. */
  yieldTo(dt: number): void {
    const { position, terrain } = this;
    this.pushOut(position, RADIUS, dt);
    position.y = terrain.heightAt(position.x, position.z);
  }

  /** move는 화면 기준 방향이고 cameraYaw는 카메라가 바라보는 방향이다. */
  update(dt: number, move: Vector2, cameraYaw: number): void {
    const { position, velocity, terrain } = this;
    const amount = Math.min(1, move.length());
    // 가파른 비탈을 오를 때는 조금 느려진다.
    terrain.normalAt(position.x, position.z, this.normal);
    const climb = velocity.lengthSq() > 0.01 ? -(this.normal.x * velocity.x + this.normal.z * velocity.y) / velocity.length() : 0;
    const slope = 1 - Math.max(0, Math.min(0.5, climb * 0.9));
    const target = (amount < 0.12 ? 0 : amount > 0.82 ? RUN_SPEED : WALK_SPEED * (amount / 0.82)) * slope;

    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    this.wish.set(move.y * sin - move.x * cos, move.y * cos + move.x * sin);
    if (this.wish.lengthSq() > 1e-6) this.wish.setLength(target);
    velocity.lerp(this.wish, 1 - Math.exp(-(target > 0 ? 9 : 12) * dt));

    const beforeX = position.x;
    const beforeZ = position.z;
    position.x += velocity.x * dt;
    position.z += velocity.y * dt;
    terrain.resolve(position, RADIUS);
    this.pushOut(position, RADIUS, dt);
    const ground = terrain.heightAt(position.x, position.z);
    // 오르내리는 승강기에서는 바닥에 바로 붙는다.
    position.y += (ground - position.y) * (terrain.floor ? 1 : 1 - Math.exp(-14 * dt));

    const moved = Math.hypot(position.x - beforeX, position.z - beforeZ) / Math.max(dt, 1e-4);
    this.speed = Math.min(velocity.length(), moved);
    // 벽에 막히면 남은 속도도 줄여서 미끄러지는 느낌을 없앤다.
    if (velocity.length() > moved + 0.5) velocity.setLength(moved + 0.5);

    if (this.speed > 0.15) {
      const facing = Math.atan2(velocity.x, velocity.y);
      this.heading = wrapAngle(this.heading + wrapAngle(facing - this.heading) * (1 - Math.exp(-11 * dt)));
    }
    this.gait = this.speed < 0.2 ? 'idle' : this.speed > 2.7 ? 'run' : 'walk';
  }
}
