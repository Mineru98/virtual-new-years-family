import { Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import { wrapAngle } from '../player/motion';
import { flatDistance, type Action, type Activity, type Prompt, type Quit, type Stage } from './activity';
import type { Gestures } from './gestures';
import { PLACE } from './seats';

const REACH = 1.9;
/** 답을 기다리는 사이 이보다 멀어졌으면 손을 잡지 않는다. */
const TOO_FAR = 3.5;
const SIDE_GAP = 0.7;
const TAKE_LEAD_SECONDS = 0.35;
const FOLLOW_RADIUS = 0.25;

/** 두 자리씩 짝지어져 있다: (1, 2) (3, 4) (5, 6) ... */
const sameSeat = (a: number, b: number): boolean => a !== PLACE.ground && b !== PLACE.ground && (a + 1) >> 1 === (b + 1) >> 1;

/**
 * 손잡기. 걸을 때는 앞장선 사람이 움직이면 다른 사람이 옆에서 따라가고, 나란히 앉아 있으면 두 손을 가운데에 포갠다.
 * 따라가던 사람이 조이스틱을 밀면 역할이 바뀐다.
 */
export class Hands implements Activity {
  /** 손을 잡고 있는 동안의 내 역할 */
  role: 'lead' | 'follow' | null = null;
  private side: 1 | -1 = 1;
  private pushing = 0;
  private waiting = 0;
  /** 하트를 함께 만들기 시작한 뒤 지난 시간. 만들고 있지 않으면 null이다. */
  private heart: number | null = null;
  private apart = 0;
  private readonly goal = new Vector3();
  private readonly before = new Vector3();
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly letting: Quit = { label: '손 놓기', act: () => this.letGo() };
  /** 나란히 앉아 있을 때 쓰는 버튼 */
  readonly toggle: Action = { id: 'hands', label: '손잡기', icon: 'hold', pressed: false, act: () => (this.role ? this.letGo() : this.offer()) };
  private readonly seatedButtons: readonly Action[];

  constructor(
    private readonly stage: Stage,
    gestures: Gestures,
  ) {
    this.seatedButtons = [
      this.toggle,
      { id: 'wave', label: '손 흔들기', short: '인사', icon: 'wave', act: () => gestures.play('wave') },
      { id: 'heart', label: '하트', icon: 'heart', act: () => gestures.play('heart') },
      { id: 'cheer', label: '만세', icon: 'cheer', act: () => gestures.play('cheer') },
    ];
    this.prompt = { label: '손잡기', at: new Vector3(), distance: 0, act: () => this.offer() };
    this.found = [this.prompt];
  }

  prompts(player: Vector3): Prompt[] {
    const { partner, place } = this.stage;
    if (!partner?.active || this.waiting > 0 || this.role) return [];
    // 앉아 있을 때는 풍경을 가리지 않도록 아래쪽 버튼을 쓴다.
    if (place !== PLACE.ground || partner.place !== PLACE.ground) return [];
    this.prompt.distance = flatDistance(player, partner.position);
    if (this.prompt.distance > REACH) return [];
    this.prompt.at.copy(partner.position).setY(partner.position.y + 1.85);
    return this.found;
  }

  /** 상대와 나란히 앉아 있으면 true */
  get seatedTogether(): boolean {
    const { partner, place } = this.stage;
    return partner !== null && sameSeat(place, partner.place);
  }

  actions(): readonly Action[] | null {
    this.toggle.pressed = this.role !== null;
    this.toggle.label = this.role ? '손 놓기' : '손잡기';
    return this.seatedTogether ? this.seatedButtons : null;
  }

  private together(mine: number, theirs: number): boolean {
    return (mine === PLACE.ground && theirs === PLACE.ground) || sameSeat(mine, theirs);
  }

  quit(): Quit | null {
    return this.role && this.stage.place === PLACE.ground ? this.letting : null;
  }

  private offer(): void {
    if (this.role || this.waiting > 0) return;
    this.waiting = 12;
    this.stage.sync.sendEvent({ type: 'hands', step: 'ask' });
    this.stage.say(`${this.stage.partnerName} 님에게 손을 내밀었어요.`);
  }

  onEvent(event: GameEvent): void {
    if (event.type !== 'hands') return;
    switch (event.step) {
      case 'ask':
        this.answer();
        break;
      case 'accept':
        this.waiting = 0;
        this.join('lead');
        break;
      case 'decline':
        this.waiting = 0;
        this.stage.say(`${this.stage.partnerName} 님이 다음에 잡자고 해요.`);
        break;
      case 'release':
        this.part();
        break;
      case 'lead':
        if (!this.role) break;
        this.role = 'follow';
        this.side = this.side === 1 ? -1 : 1;
        break;
    }
  }

  private answer(): void {
    const { stage } = this;
    stage.ask(`${stage.partnerName} 님이 손을 내밀었어요.`, '손잡기', '다음에', (yes) => {
      const { motion, partner, partnerName, say, sync, place } = stage;
      const near = partner !== null && flatDistance(motion.position, partner.position) < TOO_FAR && this.together(place, partner.place);
      if (yes && !near) say(`${partnerName} 님이 멀리 있어요. 가까이 가서 다시 손을 잡아 보세요.`);
      if (yes && near && place === PLACE.ground) stage.dropEverything();
      sync.sendEvent({ type: 'hands', step: yes && near ? 'accept' : 'decline' });
      if (yes && near) this.join('follow');
    });
  }

  private join(role: 'lead' | 'follow'): void {
    const { motion, partner } = this.stage;
    if (!partner) return;
    this.role = role;
    this.apart = 0;
    // 두 사람이 서 있던 쪽을 그대로 유지해서 서로 지나쳐 자리를 바꾸지 않게 한다.
    const heading = role === 'lead' ? motion.heading : partner.heading;
    const leader = role === 'lead' ? motion.position : partner.position;
    const follower = role === 'lead' ? partner.position : motion.position;
    const across = (follower.x - leader.x) * Math.cos(heading) - (follower.z - leader.z) * Math.sin(heading);
    this.side = across >= 0 ? 1 : -1;
    this.stage.sound.sparkle();
    this.showHearts(1.5);
  }

  /** 두 사람 사이에 하트를 띄운다. */
  private showHearts(height: number): void {
    const { motion, partner, world } = this.stage;
    if (partner) world.hearts.emit(this.goal.copy(motion.position).lerp(partner.position, 0.5), height);
  }

  letGo(): void {
    if (!this.role) return;
    this.stage.sync.sendEvent({ type: 'hands', step: 'release' });
    this.part();
  }

  drop(): void {
    this.letGo();
  }

  private part(): void {
    this.role = null;
    this.waiting = 0;
  }

  /** 따라가는 동안에는 true를 돌려주고 내 위치를 직접 옮긴다. */
  follow(dt: number, pushed: number): boolean {
    const { motion, partner, sync, place } = this.stage;
    if (this.role !== 'follow' || !partner || place !== PLACE.ground || partner.place !== PLACE.ground) return false;
    this.pushing = pushed > 0.4 ? this.pushing + dt : 0;
    if (this.pushing > TAKE_LEAD_SECONDS) {
      this.pushing = 0;
      this.role = 'lead';
      this.side = this.side === 1 ? -1 : 1;
      sync.sendEvent({ type: 'hands', step: 'lead' });
      return false;
    }
    const { heading, position } = partner;
    this.goal.set(position.x + Math.cos(heading) * SIDE_GAP * this.side, 0, position.z - Math.sin(heading) * SIDE_GAP * this.side);
    this.before.copy(motion.position);
    const ease = 1 - Math.exp(-9 * dt);
    motion.position.x += (this.goal.x - motion.position.x) * ease;
    motion.position.z += (this.goal.z - motion.position.z) * ease;
    this.stage.world.terrain.resolve(motion.position, FOLLOW_RADIUS);
    motion.position.y = this.stage.world.terrain.heightAt(motion.position.x, motion.position.z);
    motion.speed = flatDistance(this.before, motion.position) / Math.max(dt, 1e-3);
    motion.heading = wrapAngle(motion.heading + wrapAngle(heading - motion.heading) * ease);
    motion.gait = motion.speed < 0.25 ? 'idle' : motion.speed > 2.7 ? 'run' : 'walk';
    return true;
  }

  update(dt: number): void {
    this.waiting = Math.max(0, this.waiting - dt);
    const { me, partner, place } = this.stage;
    if (!partner) this.part();
    // 한 사람만 앉거나 일어난 채로 잠깐이 지나면 손을 놓는다.
    if (this.role && partner && !this.together(place, partner.place)) {
      this.apart += dt;
      if (this.apart > 0.8) this.part();
    } else {
      this.apart = 0;
    }
    const seated = place !== PLACE.ground;
    // 앞장선 사람의 왼쪽(+1)에 상대가 있으면 왼손을, 따라가는 사람은 반대쪽 손을 잡는다.
    const mySide = this.role === null || seated ? null : (this.role === 'lead') === (this.side === 1) ? 'left' : 'right';
    me.holding = mySide;
    if (partner) partner.avatar.holding = mySide === null ? null : mySide === 'left' ? 'right' : 'left';
    if (this.role && partner && seated && sameSeat(place, partner.place)) this.joinSeated();
    this.watchHeart(dt);
  }

  /** 나란히 앉아서 두 사람 사이에 손을 포갠다. */
  private joinSeated(): void {
    const { me, partner } = this.stage;
    if (!partner) return;
    const mine = me.group;
    const theirs = partner.avatar.group;
    this.goal.set(0, 0.6, 0.24).applyQuaternion(mine.quaternion);
    this.goal.x += (mine.position.x + theirs.position.x) / 2;
    this.goal.y += (mine.position.y + theirs.position.y) / 2;
    this.goal.z += (mine.position.z + theirs.position.z) / 2;
    // 홀수 자리가 짝의 왼쪽이다. 왼쪽에 앉은 사람은 오른손을 내민다.
    const left = this.stage.place % 2 === 1;
    me.reach(left ? 'right' : 'left', this.goal);
    partner.avatar.reach(left ? 'left' : 'right', this.goal);
  }

  /** 두 사람의 손끝이 맞닿으면 머리 위로 하트가 떠오른다. */
  private watchHeart(dt: number): void {
    const { me, partner } = this.stage;
    const together = partner !== null && me.clip.startsWith('heart') && partner.avatar.clip.startsWith('heart');
    if (!together) {
      this.heart = null;
      return;
    }
    const before = this.heart ?? 0;
    this.heart = before + dt;
    if (before < 0.5 && this.heart >= 0.5) this.showHearts(1.75);
  }
}
