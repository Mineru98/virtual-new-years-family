import { Vector3 } from 'three';
import type { GameEvent, GestureKind } from '../net/messages';
import type { Avatar } from '../player/avatar';
import type { ParticleOptions } from '../world/api';
import { flatDistance, type Action, type Activity, type Member, type Prompt, type Quit, type Stage } from './activity';
import { PLACE } from './seats';

/** 큰절 한 번에 걸리는 시간(초) */
export const BOW_SECONDS = 4.3;
const LENGTH: Record<GestureKind, number> = { cheer: 1.9, wave: 1.9, point: 2.4, heart: 2.6, bow: BOW_SECONDS, dance: 14 };
/** 춤추거나 절하는 가족을 따라 할 수 있는 거리(m) */
const NEARBY = 7;

interface Playing {
  kind: GestureKind;
  /** 시작하고 지난 시간(초). 끝났으면 LENGTH보다 크다. */
  at: number;
}

const ahead = new Vector3();

/** 앉은 만큼 어깨가 낮아진 높이(m). 의자에서는 조금, 바닥에서는 많이 낮아진다. 손을 뻗을 자리를 정할 때 뺀다. */
export const sunk = (avatar: Avatar): number => (avatar.clip === 'sit-floor' ? 0.3 : avatar.clip === 'sit' ? 0.09 : 0);

/**
 * 인사, 만세, 가리키기, 손하트, 큰절, 춤. 서 있을 때는 온몸으로, 앉아 있을 때나 차 안에서는 손으로 한다.
 * 옆에서 누가 춤추거나 절하고 있으면 한 번 눌러서 함께 할 수 있다.
 */
export class Gestures implements Activity {
  private readonly mine: Playing = { kind: 'wave', at: Infinity };
  private readonly theirs = new Map<string, Playing>();
  private readonly join: Prompt;
  private readonly found: Prompt[];
  private readonly none: Prompt[] = [];
  private readonly ending: Quit = { label: '그만 추기', act: () => this.drop() };
  private readonly wave: Action = { id: 'wave', label: '인사하기', short: '인사', icon: 'wave', act: () => this.greet() };
  private readonly greetings: readonly Action[] = [this.wave];
  private greeted: Member | null = null;
  private joining: GestureKind = 'dance';
  private readonly notes: ParticleOptions;
  private sinceNote = 0;

  constructor(private readonly stage: Stage) {
    this.join = { label: '', at: new Vector3(), distance: 0, act: () => this.play(this.joining) };
    this.found = [this.join];
    this.notes = { at: new Vector3(), velocity: new Vector3(0, 0.7, 0), spread: 0.5, color: '#ffd27a', size: 0.05, life: 1.2, gravity: -0.1, count: 1, glow: true };
  }

  play(kind: GestureKind): void {
    const { stage } = this;
    if (kind === 'bow' || kind === 'dance') {
      // 온몸을 쓰는 동작은 두 손을 비우고 땅 위에서 한다.
      if (stage.place !== PLACE.ground) {
        stage.say(kind === 'bow' ? '내려서 넓은 곳에서 절해 보세요.' : '일어나면 춤출 수 있어요.');
        return;
      }
      stage.dropEverything();
      stage.motion.halt();
      stage.hold(kind === 'dance' ? 'dance' : 'idle');
    }
    stage.sync.sendEvent({ type: 'gesture', kind });
    this.start(this.mine, stage.me, kind);
  }

  /** 그 사람을 바라보며 손을 흔든다. */
  private greet(): void {
    const { motion, place } = this.stage;
    if (!this.greeted) return;
    const { position } = this.greeted.player;
    if (place === PLACE.ground) motion.heading = Math.atan2(position.x - motion.position.x, position.z - motion.position.z);
    this.play('wave');
  }

  toward(member: Member): readonly Action[] {
    this.greeted = member;
    return this.greetings;
  }

  /** 내가 큰절을 하고 있으면 true. 그동안에는 걸을 수 없다. */
  get bowing(): boolean {
    return this.mine.kind === 'bow' && this.mine.at < BOW_SECONDS;
  }

  get dancing(): boolean {
    return this.mine.kind === 'dance' && this.mine.at < LENGTH.dance;
  }

  prompts(player: Vector3): Prompt[] {
    const { stage, join } = this;
    if (stage.place !== PLACE.ground || this.bowing || this.dancing || stage.held) return this.none;
    let best: Member | null = null;
    let least = NEARBY;
    for (const member of stage.family) {
      if (!this.joinable(member)) continue;
      const away = flatDistance(player, member.player.position);
      if (away >= least) continue;
      least = away;
      best = member;
    }
    if (!best) return this.none;
    const kind = this.joinable(best) as 'dance' | 'bow';
    join.label = kind === 'dance' ? '함께 춤추기' : '함께 절하기';
    this.joining = kind;
    join.at.copy(best.player.position).setY(best.player.position.y + best.avatar.height + 0.3);
    join.distance = least * 0.4;
    return this.found;
  }

  /** 따라 할 수 있는 동작을 하고 있으면 그 이름 */
  private joinable({ id, avatar, player }: Member): 'dance' | 'bow' | null {
    if (player.place !== PLACE.ground) return null;
    if (avatar.clip === 'dance') return 'dance';
    const playing = this.theirs.get(id);
    return playing?.kind === 'bow' && playing.at < BOW_SECONDS * 0.7 ? 'bow' : null;
  }

  quit(): Quit | null {
    return this.dancing ? this.ending : null;
  }

  drop(): void {
    const { stage, mine } = this;
    if (!this.dancing) return;
    mine.at = Infinity;
    if (stage.held === 'dance') stage.hold(null);
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type !== 'gesture') return;
    let playing = this.theirs.get(from.id);
    if (!playing) this.theirs.set(from.id, (playing = { kind: event.kind, at: Infinity }));
    this.start(playing, from.avatar, event.kind);
  }

  onLeave(id: string): void {
    this.theirs.delete(id);
  }

  private start(playing: Playing, avatar: Avatar, kind: GestureKind): void {
    const seated = sunk(avatar) > 0;
    playing.kind = kind;
    playing.at = 0;
    if (kind === 'heart') {
      this.stage.world.hearts.emit(avatar.group.position, avatar.height * (seated ? 0.8 : 1.05));
      this.stage.sound.pop();
    }
    if (kind === 'bow') avatar.playOnce('bow');
    // 한 번 재생하는 동작은 끝나면 스스로 원래 자세로 돌아간다.
    if (!seated && (kind === 'wave' || kind === 'cheer')) {
      avatar.playOnce(kind);
      playing.at = Infinity;
    }
  }

  /** 웃는 얼굴은 매 프레임 지우고, 웃을 일이 있는 놀이가 다시 켠다. */
  move(): void {
    this.stage.me.glad = false;
    for (const { avatar } of this.stage.family) avatar.glad = false;
  }

  update(dt: number): void {
    const { me, place, family, held } = this.stage;
    if (this.bowing) {
      if (place !== PLACE.ground) this.mine.at = Infinity;
      else if (this.mine.at + dt >= BOW_SECONDS && held === 'idle') this.stage.hold(null);
    }
    // 걷기 시작하면 춤을 멈춘 것이다.
    if (this.dancing && held !== 'dance') this.mine.at = Infinity;
    if (this.dancing && this.mine.at + dt >= LENGTH.dance) this.mine.at = 0;
    this.pose(this.mine, me, dt);
    this.sinceNote += dt;
    const sprinkle = this.sinceNote > 0.4;
    if (sprinkle) this.sinceNote = 0;
    if (sprinkle && this.dancing) this.sparkle(me);
    for (const { id, avatar } of family) {
      const playing = this.theirs.get(id);
      if (!playing) continue;
      this.pose(playing, avatar, dt);
      if (sprinkle && avatar.clip === 'dance') this.sparkle(avatar);
    }
  }

  /** 춤추는 사람 둘레에 금빛이 떠오른다. */
  private sparkle(avatar: Avatar): void {
    const { position } = avatar.group;
    this.notes.at.set(position.x + (Math.random() - 0.5) * 1.1, position.y + avatar.height * (0.5 + Math.random() * 0.6), position.z + (Math.random() - 0.5) * 1.1);
    this.stage.world.particles.emit(this.notes);
  }

  private pose(playing: Playing, avatar: Avatar, dt: number): void {
    playing.at += dt;
    const { kind, at } = playing;
    const on = at <= LENGTH[kind];
    if (!on) return;
    avatar.glad = true;
    if (kind === 'bow' || kind === 'dance') return;
    const low = -sunk(avatar);
    const t = at * Math.PI * 2;
    switch (kind) {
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
        avatar.lookAt(ahead.set(0, 1.25, 8).applyQuaternion(avatar.group.quaternion).add(avatar.group.position));
        break;
      case 'heart': {
        const beat = 0.02 * Math.sin(t * 1.4);
        avatar.reachLocal('left', 0.035, 0.98 + low, 0.34 + beat);
        avatar.reachLocal('right', 0.035, 0.98 + low, 0.34 + beat);
        break;
      }
    }
  }
}
