import { Vector2, Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import { joinHands, type Avatar } from '../player/avatar';
import { FAMILY_LIMIT } from '../player/family';
import { wrapAngle } from '../player/motion';
import { flatDistance, type Action, type Activity, type Member, type Quit, type Stage } from './activity';
import { besideOf, breaksLoop, freeHand, gapFor, groupSize, handsOf, NOBODY, noLeads, overflows, rootOf, sideOf, type Side } from './chain';
import type { Gestures } from './gestures';
import { PLACE } from './seats';
import { twinkle } from './twinkle';

/** 이보다 멀리 있으면 손을 잡을 수 없다(m). */
const REACH = 4;
/** 손을 잡은 채 이보다 멀어지면 손을 놓친 것이다(m). */
const LOST = 7;
const TAKE_LEAD_SECONDS = 0.35;
const FOLLOW_RADIUS = 0.25;
/** 줄이 길수록 앞장선 사람이 천천히 걷는다. 한 사람마다 줄어드는 비율이다. */
const SLOWER = 0.045;
/** 옆자리가 벽이나 물이면 앞사람의 바로 뒤를 따라간다(m). */
const BEHIND = 0.76;

/** 화면에 보이는 한 사람. 나와 가족을 같은 방식으로 다룬다. */
interface Person {
  here: boolean;
  avatar: Avatar | null;
  x: number;
  z: number;
  heading: number;
  place: number;
}

const probe = new Vector3();
const point = new Vector3();

/**
 * 손잡기. 여러 명이 한 줄로 손을 잡고 걸을 수 있다. 누가 누구의 손을 잡고 따라가는지는 각자의 자세와 함께 보내므로,
 * 줄에 끼지 않은 사람의 화면에서도 똑같이 보인다. 두 사람뿐일 때는 먼저 걷는 쪽이 앞장선다.
 */
export class Hands implements Activity {
  private readonly leads = noLeads();
  private readonly people: Person[] = Array.from({ length: FAMILY_LIMIT }, () => ({ here: false, avatar: null, x: 0, z: 0, heading: 0, place: 0 }));
  /** 내가 손을 잡고 따라가는 사람의 색 번호 */
  private leader = NOBODY;
  private side: Side = 1;
  private pushing = 0;
  private apart = 0;
  private advised = -100;
  private time = 0;
  /** 손을 내밀고 답을 기다리는 시간 */
  private waiting = 0;
  /** 방금까지 나를 따라오던 사람. 그 사람이 앞장서겠다고 하면 묻지 않고 따라간다. */
  private lately = { tint: NOBODY, at: -100 };
  private readonly goal = new Vector3();
  private readonly before = new Vector3();
  private readonly pace = new Vector2();
  private readonly letting: Quit = { label: '손 놓기', act: () => this.letGo() };
  private chosen: Member | null = null;
  private readonly hold: Action = { id: 'hands', label: '손잡기', icon: 'hold', act: () => this.chosen && this.take(this.chosen) };
  private readonly release: Action = { id: 'hands', label: '손 놓기', icon: 'hold', pressed: true, act: () => this.letGo() };
  private readonly offers: readonly Action[] = [this.hold];
  private readonly releases: readonly Action[] = [this.release];
  private readonly none: readonly Action[] = [];

  constructor(
    private readonly stage: Stage,
    private readonly gestures: Pick<Gestures, 'bowing'>,
  ) {}

  private get tint(): number {
    return this.stage.sync.me.tint;
  }

  /** 내가 손을 잡고 따라가는 사람의 tint + 1. 자세와 함께 보낸다. 없으면 0이다. */
  get lead(): number {
    return this.leader + 1;
  }

  /** 손을 잡고 있는 동안의 내 역할 */
  get role(): 'lead' | 'follow' | null {
    if (this.leader !== NOBODY) return 'follow';
    return handsOf(this.leads, this.tint) > 0 ? 'lead' : null;
  }

  /** 나를 포함해서 한 줄로 손을 잡은 사람의 수. 혼자이면 1이다. */
  get size(): number {
    return groupSize(this.leads, this.tint);
  }

  private memberOf(tint: number): Member | null {
    for (const member of this.stage.family) if (member.peer.profile.tint === tint) return member;
    return null;
  }

  // 손잡기와 놓기

  toward(member: Member): readonly Action[] {
    const { tint } = member.peer.profile;
    const { place } = this.stage;
    if (this.leads[tint] === this.tint || this.leader === tint) return this.releases;
    if (this.waiting > 0 || place !== PLACE.ground || member.player.place !== PLACE.ground) return this.none;
    if (flatDistance(this.stage.motion.position, member.player.position) > REACH || rootOf(this.leads, tint) === rootOf(this.leads, this.tint)) return this.none;
    this.chosen = member;
    return this.offers;
  }

  /** 혼자이면 바로 가서 손을 잡고, 이미 누군가와 손을 잡고 있으면 우리 줄로 오라고 손을 내민다. */
  take(member: Member): void {
    const { stage } = this;
    if (this.role === null) {
      const found = freeHand(this.leads, this.tint, member.peer.profile.tint, (who) => this.distanceTo(who));
      const target = found === NOBODY ? null : this.memberOf(found);
      if (!target) return;
      stage.dropEverything();
      this.follows(target);
      stage.say(this.leads.some((lead) => lead === found) ? `${target.name} 님의 손을 잡았어요.` : `${target.name} 님의 손을 잡았어요. 먼저 걸으면 앞장서요.`);
      return;
    }
    if (handsOf(this.leads, member.peer.profile.tint) > 0) {
      stage.say(`${member.name} 님은 다른 가족과 손을 잡고 있어요.`);
      return;
    }
    this.waiting = 12;
    stage.sync.sendEvent({ type: 'hands', step: 'ask', to: member.id });
    stage.say(`${member.name} 님에게 손을 내밀었어요.`);
  }

  private distanceTo(tint: number): number {
    const { position } = this.stage.motion;
    const person = this.people[tint];
    return person.here ? Math.hypot(person.x - position.x, person.z - position.z) : Infinity;
  }

  private follows(target: Member): void {
    const { stage } = this;
    this.leader = target.peer.profile.tint;
    this.leads[this.tint] = this.leader;
    this.apart = 0;
    this.pushing = 0;
    const { position, heading } = target.player;
    const { x, z } = stage.motion.position;
    // 앞사람의 남은 손 쪽으로 간다.
    this.side = sideOf({ x: position.x, z: position.z, heading }, x, z, this.side);
    stage.sync.sendEvent({ type: 'hands', step: 'accept', to: target.id });
    stage.sound.pop();
    twinkle(stage.world, point.copy(stage.motion.position).lerp(position, 0.5), 1.1);
  }

  /** 내가 잡은 손과 나를 잡은 손을 모두 놓는다. */
  letGo(): void {
    const { sync } = this.stage;
    for (const member of this.stage.family) {
      const { tint } = member.peer.profile;
      if (tint === this.leader || this.leads[tint] === this.tint) sync.sendEvent({ type: 'hands', step: 'release', to: member.id });
    }
    this.part();
  }

  drop(): void {
    if (this.role) this.letGo();
  }

  private part(): void {
    this.leader = NOBODY;
    this.leads[this.tint] = NOBODY;
    this.pushing = 0;
    this.apart = 0;
  }

  quit(): Quit | null {
    return this.role && this.stage.place === PLACE.ground ? this.letting : null;
  }

  onLeave(): void {
    this.waiting = 0;
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type !== 'hands' || event.to !== this.stage.sync.id) return;
    const { stage } = this;
    const { tint } = from.peer.profile;
    switch (event.step) {
      case 'ask':
        if (this.leads[tint] === this.tint || (this.lately.tint === tint && this.time - this.lately.at < 2)) this.follows(from);
        else this.answer(from);
        break;
      case 'accept':
        this.waiting = 0;
        stage.sound.pop();
        // 앞장서는 사람이 바뀐 것뿐이면 다시 알리지 않는다.
        if (this.lately.tint !== tint || this.time - this.lately.at > 2) stage.say(`${from.name} 님이 손을 잡았어요.`);
        break;
      case 'decline':
        this.waiting = 0;
        stage.say(`${from.name} 님이 다음에 잡자고 해요.`);
        break;
      case 'release':
        this.lately.tint = NOBODY;
        if (this.leader === tint) this.part();
        break;
    }
  }

  private answer(from: Member): void {
    const { stage } = this;
    stage.ask(`${from.name} 님이 손을 내밀었어요.`, '손잡기', '다음에', (yes) => {
      const found = yes && this.role === null ? freeHand(this.leads, this.tint, from.peer.profile.tint, (who) => this.distanceTo(who)) : NOBODY;
      const target = found === NOBODY ? null : this.memberOf(found);
      const near = target !== null && this.distanceTo(found) < LOST && stage.place === PLACE.ground;
      if (target && near) {
        stage.dropEverything();
        this.follows(target);
        if (target !== from) stage.sync.sendEvent({ type: 'hands', step: 'accept', to: from.id });
        return;
      }
      if (yes) stage.say(`${from.name} 님이 멀리 있어요. 가까이 가서 손을 잡아 보세요.`);
      stage.sync.sendEvent({ type: 'hands', step: 'decline', to: from.id });
    });
  }

  // 걷기

  /** 내 위치를 이 놀이가 옮겼으면 true를 돌려준다. pushed는 조이스틱을 민 정도이다. */
  follow(dt: number, pushed: number): boolean {
    const { stage } = this;
    const { motion } = stage;
    if (stage.place !== PLACE.ground) return false;
    if (this.gestures.bowing) {
      // 절하는 동안에는 조이스틱을 밀어도 미끄러지지 않는다.
      motion.halt();
      return true;
    }
    if (this.leader === NOBODY) {
      const { size } = this;
      if (size < 2) return false;
      motion.update(dt, this.pace.copy(stage.input.move).multiplyScalar(1 - SLOWER * (size - 1)), stage.rig.yaw);
      return true;
    }
    const front = this.people[this.leader];
    if (!front.here || front.place !== PLACE.ground) return false;
    if (this.wantsToLead(dt, pushed)) return false;

    this.chooseSide(front);
    this.aim(front);
    this.before.copy(motion.position);
    const ease = 1 - Math.exp(-9 * dt);
    motion.position.x += (this.goal.x - motion.position.x) * ease;
    motion.position.z += (this.goal.z - motion.position.z) * ease;
    stage.world.terrain.resolve(motion.position, FOLLOW_RADIUS);
    motion.position.y = stage.world.terrain.heightAt(motion.position.x, motion.position.z);
    motion.speed = flatDistance(this.before, motion.position) / Math.max(dt, 1e-3);
    motion.heading = wrapAngle(motion.heading + wrapAngle(front.heading - motion.heading) * ease);
    motion.gait = motion.speed < 0.25 ? 'idle' : motion.speed > 2.7 ? 'run' : 'walk';
    return true;
  }

  /** 두 사람뿐이면 따라가던 사람이 걷기 시작할 때 앞장선다. 여럿이면 누가 앞장서는지 알려 준다. */
  private wantsToLead(dt: number, pushed: number): boolean {
    this.pushing = pushed > 0.4 ? this.pushing + dt : 0;
    if (this.pushing < TAKE_LEAD_SECONDS) return false;
    const { stage } = this;
    if (this.size === 2) {
      const member = this.memberOf(this.leader);
      this.part();
      if (member) stage.sync.sendEvent({ type: 'hands', step: 'ask', to: member.id });
      return true;
    }
    if (this.pushing > 0.9 && this.time - this.advised > 12) {
      this.advised = this.time;
      const root = rootOf(this.leads, this.tint);
      const name = this.memberOf(root)?.name;
      stage.say(`${name ? `${name} 님이` : '다른 가족이'} 앞장서고 있어요. 혼자 걸으려면 '손 놓기'를 눌러 주세요.`);
    }
    return false;
  }

  /** 지금 서 있는 쪽을 그대로 쓴다. 앞사람이 뒤돌아서도 줄이 크게 돌지 않는다. */
  private chooseSide(front: Person): void {
    const { x, z } = this.stage.motion.position;
    this.side = sideOf(front, x, z, this.side);
    const further = this.leads[this.leader];
    if (further !== NOBODY && this.people[further].here) {
      // 앞사람도 누군가의 손을 잡고 있으면 그 바깥쪽에 선다.
      this.side = sideOf(this.people[further], front.x, front.z, this.side);
      return;
    }
    for (let i = 0; i < FAMILY_LIMIT; i++) {
      const rival = this.people[i];
      if (i === this.tint || this.leads[i] !== this.leader || !rival.here || i > this.tint) continue;
      if (sideOf(front, rival.x, rival.z, 1) === this.side) this.side = this.side === 1 ? -1 : 1;
    }
  }

  private aim(front: Person): void {
    const { stage, goal } = this;
    const outer = this.leads[this.leader] !== NOBODY;
    const gap = gapFor(front.avatar?.height ?? 1.5, stage.me.height);
    besideOf(front, this.side, gap, outer ? 0.2 : 0.05, goal);
    probe.set(goal.x, 0, goal.z);
    const { terrain } = stage.world;
    if (terrain.resolve(probe, FOLLOW_RADIUS) && Math.hypot(probe.x - goal.x, probe.z - goal.z) > 0.12) besideOf(front, this.side, 0.1, BEHIND, goal);
  }

  // 매 프레임

  private see(): void {
    const { people, leads, stage } = this;
    for (const person of people) person.here = false;
    leads.fill(NOBODY);
    for (const { peer, player, avatar } of stage.family) {
      const { tint } = peer.profile;
      const person = people[tint];
      if (!person || !player.active) continue;
      person.here = true;
      person.avatar = avatar;
      person.x = player.position.x;
      person.z = player.position.z;
      person.heading = player.heading;
      person.place = player.place;
      leads[tint] = player.lead - 1;
    }
    const mine = people[this.tint];
    const { position, heading } = stage.motion;
    mine.here = true;
    mine.avatar = stage.me;
    mine.x = position.x;
    mine.z = position.z;
    mine.heading = heading;
    mine.place = stage.place;
    leads[this.tint] = this.leader;
    for (let i = 0; i < FAMILY_LIMIT; i++) if (leads[i] !== NOBODY && (leads[i] === i || !people[leads[i]]?.here)) leads[i] = NOBODY;
  }

  update(dt: number): void {
    this.time += dt;
    this.waiting = Math.max(0, this.waiting - dt);
    this.see();
    for (let i = 0; i < FAMILY_LIMIT; i++) {
      if (this.leads[i] !== this.tint) continue;
      this.lately.tint = i;
      this.lately.at = this.time;
    }
    if (this.leader !== NOBODY) this.check(dt);
    for (const person of this.people) if (person.here && person.avatar) person.avatar.holding = null;
    for (let i = 0; i < FAMILY_LIMIT; i++) if (this.leads[i] !== NOBODY && this.people[i].here) this.clasp(this.people[i], this.people[this.leads[i]]);
  }

  /** 앞사람이 사라지거나 앉거나 너무 멀어지면 손을 놓는다. 여러 명이 한꺼번에 잡아서 생긴 엉킴도 여기에서 푼다. */
  private check(dt: number): void {
    const { stage, leads, tint } = this;
    const front = this.people[this.leader];
    if (!front.here || breaksLoop(leads, tint)) {
      this.part();
      return;
    }
    if (overflows(leads, tint)) {
      const from = this.leader;
      this.leader = NOBODY;
      leads[tint] = NOBODY;
      const found = freeHand(leads, tint, from, (who) => this.distanceTo(who));
      this.leader = found;
      leads[tint] = found;
      return;
    }
    const seated = stage.place !== PLACE.ground;
    const beside = seated && front.place !== PLACE.ground && this.distanceTo(this.leader) < 1.1;
    const together = beside || (!seated && front.place === PLACE.ground && this.distanceTo(this.leader) < LOST);
    this.apart = together ? 0 : this.apart + dt;
    if (this.apart > 1) this.part();
  }

  /** 두 사람의 손을 가운데에서 맞댄다. 키가 달라도 편한 높이에서 만난다. */
  private clasp(a: Person, b: Person): void {
    if (!a.avatar || !b.avatar) return;
    const apart = Math.hypot(a.x - b.x, a.z - b.z);
    if (apart > 1.5 || apart < 0.05) return;
    if ((a.place === PLACE.ground) !== (b.place === PLACE.ground)) return;
    joinHands(a.avatar, b.avatar, point);
    if (a.place !== PLACE.ground) {
      // 앉아 있을 때는 무릎 위에 포갠다.
      point.copy(a.avatar.group.position).lerp(b.avatar.group.position, 0.5);
      point.y += 0.38 * (a.avatar.height + b.avatar.height) * 0.5;
      point.x += Math.sin(a.heading) * 0.2;
      point.z += Math.cos(a.heading) * 0.2;
    }
    a.avatar.holdHand(sideOf(a, b.x, b.z, 1) === 1 ? 'left' : 'right', point);
    b.avatar.holdHand(sideOf(b, a.x, a.z, 1) === 1 ? 'left' : 'right', point);
  }
}
