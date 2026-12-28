import { Vector3 } from 'three';
import type { GameEvent, GestureKind } from '../net/messages';
import type { Avatar } from '../player/avatar';
import type { Activity, Stage } from './activity';
import { PLACE } from './seats';

const LENGTH: Record<GestureKind, number> = { cheer: 1.9, wave: 1.9, point: 2.4, heart: 2.6 };

interface Playing {
  kind: GestureKind;
  at: number;
}

/** 인사, 만세, 가리키기, 손하트. 서 있을 때나 앉아 있을 때, 차 안에서도 할 수 있다. */
export class Gestures implements Activity {
  private mine: Playing | null = null;
  private theirs: Playing | null = null;
  private readonly heart = new Vector3();

  constructor(private readonly stage: Stage) {}

  play(kind: GestureKind): void {
    this.stage.sync.sendEvent({ type: 'gesture', kind });
    this.mine = this.start(this.stage.me, kind, this.stage.place !== PLACE.ground);
  }

  onEvent(event: GameEvent): void {
    const { partner } = this.stage;
    if (event.type === 'gesture' && partner) this.theirs = this.start(partner.avatar, event.kind, partner.place !== PLACE.ground);
  }

  private start(avatar: Avatar, kind: GestureKind, seated: boolean): Playing | null {
    if (kind === 'heart') {
      this.stage.world.hearts.emit(avatar.group.position, seated ? 1.25 : 1.6);
      this.stage.sound.pop();
    }
    if (!seated && (kind === 'wave' || kind === 'cheer')) {
      avatar.playOnce(kind);
      return null;
    }
    return { kind, at: 0 };
  }

  update(dt: number): void {
    const { me, partner, place } = this.stage;
    this.mine = this.pose(this.mine, me, place !== PLACE.ground, dt);
    this.theirs = partner ? this.pose(this.theirs, partner.avatar, partner.place !== PLACE.ground, dt) : null;
  }

  private pose(playing: Playing | null, avatar: Avatar, seated: boolean, dt: number): Playing | null {
    avatar.glad = playing !== null;
    if (!playing) return null;
    playing.at += dt;
    if (playing.at > LENGTH[playing.kind]) return null;
    // 앉으면 어깨가 9 cm쯤 낮아진다.
    const low = seated ? -0.09 : 0;
    const t = playing.at * Math.PI * 2;
    switch (playing.kind) {
      case 'cheer': {
        const lift = 0.05 * Math.sin(t * 1.6);
        avatar.reachLocal('left', 0.34, 1.32 + low + lift, 0.2);
        avatar.reachLocal('right', 0.34, 1.32 + low - lift, 0.2);
        break;
      }
      case 'wave':
        avatar.reachLocal('right', 0.36 + 0.09 * Math.sin(t * 1.9), 1.22 + low, 0.26);
        break;
      case 'point':
        avatar.reachLocal('right', 0.14, 1.02 + low, 0.6);
        avatar.lookAt(this.heart.set(0, 1.25, 8).applyQuaternion(avatar.group.quaternion).add(avatar.group.position));
        break;
      case 'heart': {
        const beat = 0.02 * Math.sin(t * 1.4);
        avatar.reachLocal('left', 0.035, 0.98 + low, 0.34 + beat);
        avatar.reachLocal('right', 0.035, 0.98 + low, 0.34 + beat);
        break;
      }
    }
    return playing;
  }
}
