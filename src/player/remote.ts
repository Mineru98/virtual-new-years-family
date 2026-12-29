import { Vector3 } from 'three';
import type { PoseData } from '../net/messages';
import { Timeline } from '../net/timeline';
import type { Terrain } from '../world/api';
import { clipNames, type Avatar, type ClipName } from './avatar';
import { Leap } from './leap';
import { wrapAngle } from './motion';

/** 다른 사람에게서 받은 위치를 이어서 부드럽게 움직인다. */
export class RemotePlayer {
  /** 발바닥의 자리. 앉아 있을 때도 캐릭터의 원점이다. */
  readonly position = new Vector3();
  heading = 0;
  speed = 0;
  /** 손에 든 물건 */
  item = 0;
  /** 앉은 자리. 0이면 땅 위에 서 있다. */
  place = 0;
  /** 손을 잡고 따라가는 사람의 tint + 1. 아무도 따라가지 않으면 0이다. */
  lead = 0;
  /** 놀거리마다 뜻이 다른 값 */
  a = 0;
  b = 0;
  /** 서 있는 층의 번호(indoors/site.ts의 floorOf) */
  floor = 0;
  readonly leap = new Leap();
  private readonly timeline = new Timeline(11);

  constructor(
    readonly avatar: Avatar,
    private readonly terrain: Terrain,
  ) {}

  receive(pose: PoseData): void {
    this.timeline.push(pose);
  }

  /** 한 번이라도 위치를 받았으면 true */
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
    const before = this.place;
    this.item = now[5];
    this.place = now[6];
    this.lead = now[7];
    this.a = from[8] + (to[8] - from[8]) * t;
    this.b = from[9] + (to[9] - from[9]) * t;
    this.floor = now[10];
    const clip: ClipName | undefined = clipNames[now[4]];
    if (this.place !== 0) {
      this.speed = 0;
      this.avatar.setBase(clip ?? 'sit');
      return;
    }
    // 앉아 있는 동안에는 위치를 0으로 보내므로, 앉거나 일어나는 순간에는 서 있을 때의 자리만 믿는다.
    const only = to[6] !== 0 ? from : from[6] !== 0 ? to : null;
    const x = only ? only[1] : from[1] + (to[1] - from[1]) * t;
    const z = only ? only[2] : from[2] + (to[2] - from[2]) * t;
    const heading = only ? only[3] : from[3] + wrapAngle(to[3] - from[3]) * t;
    const { position } = this;
    const jumped = before !== 0 || Math.hypot(x - position.x, z - position.z) > 3;
    const ease = jumped ? 1 : 1 - Math.exp(-18 * dt);
    const beforeX = position.x;
    const beforeZ = position.z;
    position.x += (x - position.x) * ease;
    position.z += (z - position.z) * ease;
    position.y = this.terrain.heightAt(position.x, position.z, this.floor);
    this.heading = wrapAngle(this.heading + wrapAngle(heading - this.heading) * ease);
    const moved = jumped ? 0 : Math.hypot(position.x - beforeX, position.z - beforeZ) / Math.max(dt, 1e-4);
    this.speed += (moved - this.speed) * (1 - Math.exp(-10 * dt));
    this.avatar.setBase(clip ?? 'idle', this.speed);
  }
}
