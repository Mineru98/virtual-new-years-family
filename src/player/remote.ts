import { Vector3 } from 'three';
import type { PoseData } from '../net/messages';
import { Timeline } from '../net/timeline';
import type { Terrain } from '../world/api';
import { clipNames, type Avatar } from './avatar';
import { wrapAngle } from './motion';

/** 상대에게서 받은 위치를 이어서 부드럽게 움직인다. */
export class RemotePlayer {
  readonly position = new Vector3();
  heading = 0;
  speed = 0;
  /** 손에 든 물건 */
  item = 0;
  /** 앉은 자리. 0이면 땅 위에 서 있다. */
  place = 0;
  /** 놀거리마다 뜻이 다른 값 */
  a = 0;
  b = 0;
  private readonly timeline = new Timeline(9);

  constructor(
    readonly avatar: Avatar,
    private readonly terrain: Terrain,
  ) {}

  receive(pose: PoseData): void {
    this.timeline.push(pose);
  }

  get active(): boolean {
    return this.timeline.active;
  }

  /** 앉은 자리가 있으면 위치는 게임이 그 자리에 맞춘다. */
  update(dt: number): void {
    this.timeline.update(dt);
    const segment = this.timeline.sample();
    if (!segment) return;
    const { from, to, t } = segment;
    const now = t < 0.5 ? from : to;
    this.item = now[5];
    this.place = now[6];
    this.a = from[7] + (to[7] - from[7]) * t;
    this.b = from[8] + (to[8] - from[8]) * t;
    if (this.place !== 0) {
      this.speed = 0;
      this.avatar.setBase(clipNames[now[4]] ?? 'sit');
      return;
    }
    const x = from[1] + (to[1] - from[1]) * t;
    const z = from[2] + (to[2] - from[2]) * t;
    const { position } = this;
    const jumped = Math.hypot(x - position.x, z - position.z) > 3;
    const ease = jumped ? 1 : 1 - Math.exp(-18 * dt);
    const beforeX = position.x;
    const beforeZ = position.z;
    position.x += (x - position.x) * ease;
    position.z += (z - position.z) * ease;
    position.y = this.terrain.heightAt(position.x, position.z);
    this.heading = wrapAngle(this.heading + wrapAngle(from[3] + wrapAngle(to[3] - from[3]) * t - this.heading) * ease);
    const moved = jumped ? 0 : Math.hypot(position.x - beforeX, position.z - beforeZ) / Math.max(dt, 1e-4);
    this.speed += (moved - this.speed) * (1 - Math.exp(-10 * dt));
    this.avatar.setBase(clipNames[now[4]] ?? 'idle', this.speed);
  }
}
