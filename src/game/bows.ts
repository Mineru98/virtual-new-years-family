import { Vector3, type Object3D } from 'three';
import type { GameEvent } from '../net/messages';
import { wrapAngle } from '../player/motion';
import { blessingWriter, envelopeCard, listNames, type EnvelopeWords } from '../ui/blessing';
import { flatDistance, type Action, type Activity, type Member, type Stage } from './activity';
import { BOW_SECONDS, type Gestures } from './gestures';
import { playProp } from './play-props';
import { isDriver, PLACE, vehicleOf } from './seats';
import { Shelf } from './shelf';
import { twinkle } from './twinkle';

/** 절하는 사람과 받는 사람 사이의 거리(m) */
const BEFORE = 1.55;
/** 절하는 사람의 앞쪽 이 거리와 각도 안에 있는 사람이 세배를 받는다. 할아버지와 할머니가 나란히 있으면 함께 받는다. */
const RECEIVE = { distance: 3.2, angle: 0.85 } as const;
/** 절을 시작한 사람이 자리를 잡은 모습이 내 화면에도 보일 때까지 기다리는 시간(초) */
const SETTLED = 0.8;
/** 봉투가 손에서 손으로 건너가는 때(초) */
const PASS = { reach: 0.45, arrive: 1.15, open: 1.9, end: 2.6 } as const;

interface Passing {
  object: Object3D;
  from: string;
  to: string;
  at: number;
}

/** 절하는 사람이 바라보는 곳에 받는 사람이 있는지 여부 */
export function receives(bower: { x: number; z: number }, heading: number, me: { x: number; z: number }): boolean {
  const dx = me.x - bower.x;
  const dz = me.z - bower.z;
  const away = Math.hypot(dx, dz);
  return away > 0.2 && away < RECEIVE.distance && Math.abs(wrapAngle(Math.atan2(dx, dz) - heading)) < RECEIVE.angle;
}

/** 세배. 절을 받은 사람은 덕담을 적은 봉투를 건네고, 받은 사람의 화면에서는 봉투가 열리며 글이 보인다. */
export class Bows implements Activity {
  private target: Member | null = null;
  private readonly bow: Action = { id: 'bow', label: '세배하기', short: '세배', icon: 'bow', act: () => this.target && this.approach(this.target) };
  private readonly bless: Action = { id: 'gift', label: '덕담 봉투 주기', short: '봉투', icon: 'gift', act: () => this.target && this.write([this.target.id]) };
  private readonly both: readonly Action[] = [this.bow, this.bless];
  private readonly only: readonly Action[] = [this.bless];
  private readonly none: readonly Action[] = [];
  /** 세배하러 가는 자리. 도착하면 절한다. */
  private going: { at: Vector3; heading: number; left: number } | null = null;
  /** 나에게 절하고 있는 사람들. 모두 일어선 다음에 한 번만 묻는다. */
  private readonly bowers = new Map<string, number>();
  /** 방금 절하기 시작한 사람들. 다른 사람의 자세는 조금 늦게 보이므로, 몸을 다 돌린 다음에 나를 향한 절인지 본다. */
  private readonly starting = new Map<string, number>();
  private readonly passing: Passing[] = [];
  private readonly envelopes: Shelf<Object3D>;
  private count = 0;
  /** 아직 열어 보지 않은 봉투 */
  private readonly received: (EnvelopeWords & { wait: number })[] = [];
  private readonly point = new Vector3();
  private readonly hand = new Vector3();

  constructor(
    private readonly stage: Stage,
    private readonly gestures: Gestures,
  ) {
    const { world } = stage;
    this.envelopes = new Shelf(
      () => {
        const object = playProp(world, 'envelope');
        // 인형 같은 손에 어울리고 멀리서도 봉투인 것을 알아볼 수 있게 크게 만든다.
        object.scale.setScalar(1.6);
        object.visible = false;
        world.group.add(object);
        return object;
      },
      (object) => (object.visible = false),
    );
  }

  toward(member: Member): readonly Action[] {
    const { stage } = this;
    const { place } = member.player;
    if (vehicleOf(stage.place) >= 0 || vehicleOf(place) >= 0 || flatDistance(stage.motion.position, member.player.position) > 6) return this.none;
    this.target = member;
    return stage.place === PLACE.ground ? this.both : this.only;
  }

  /** 받는 사람의 앞으로 가서 절한다. 이미 앞쪽에 있으면 가까이만 간다. */
  private approach(member: Member): void {
    const { stage } = this;
    const { position, heading } = member.player;
    const mine = stage.motion.position;
    const bearing = Math.atan2(mine.x - position.x, mine.z - position.z);
    const front = Math.abs(wrapAngle(bearing - heading)) < 1.1 ? bearing : heading;
    const at = new Vector3(position.x + Math.sin(front) * BEFORE, 0, position.z + Math.cos(front) * BEFORE);
    stage.world.terrain.resolve(at, 0.35);
    at.y = stage.world.terrain.heightAt(at.x, at.z);
    const toward = Math.atan2(position.x - at.x, position.z - at.z);
    stage.dropEverything();
    stage.walkTo(at, toward, null);
    this.going = { at, heading: toward, left: 4 };
  }

  drop(): void {
    this.going = null;
  }

  onLeave(id: string): void {
    this.bowers.delete(id);
    this.starting.delete(id);
  }

  onEvent(event: GameEvent, from: Member): void {
    const { stage } = this;
    if (event.type === 'gesture' && event.kind === 'bow') {
      this.starting.set(from.id, 0);
      return;
    }
    if (event.type !== 'gift' || event.kind !== 'envelope') return;
    this.pass(from.id, event.to);
    if (event.to !== stage.sync.id) return;
    this.received.push({ name: from.name, tint: from.peer.profile.tint, text: event.text, wait: PASS.open });
  }

  /** 세배를 받은 사람에게 답할 방법을 묻는다. 여럿이 함께 절했으면 봉투를 한 번에 모두에게 준다. */
  private respond(ids: string[]): void {
    const { stage } = this;
    const names = ids.map((id) => stage.member(id)?.name ?? '').filter(Boolean);
    if (names.length === 0) return;
    stage.sound.sparkle();
    stage.ask(`${listNames(names)} 님에게 세배를 받았어요.`, '덕담과 봉투 주기', '고마워요', (yes) => {
      if (yes) this.write(ids);
      else this.gestures.play('wave');
    });
  }

  private write(ids: string[]): void {
    const { stage } = this;
    const names = ids.map((id) => stage.member(id)?.name ?? '').filter(Boolean);
    if (names.length === 0) return;
    stage.open((close) =>
      blessingWriter(
        names,
        (text) => {
          close();
          this.give(ids, text);
        },
        close,
      ),
    );
  }

  private give(ids: string[], text: string): void {
    const { stage } = this;
    const present = ids.map((id) => stage.member(id)).filter((member): member is Member => member !== null);
    if (present.length === 0) {
      stage.say('받을 가족이 자리를 비웠어요.');
      return;
    }
    if (stage.place === PLACE.ground) {
      const { position } = present[0].player;
      stage.motion.heading = Math.atan2(position.x - stage.motion.position.x, position.z - stage.motion.position.z);
    }
    for (const { id } of present) {
      stage.sync.sendEvent({ type: 'gift', kind: 'envelope', to: id, text });
      this.pass(stage.sync.id, id);
    }
    stage.say(`${listNames(present.map(({ name }) => name))} 님에게 덕담을 담은 봉투를 주었어요.`);
  }

  private pass(from: string, to: string): void {
    const object = this.envelopes.take(`${++this.count}`);
    this.passing.push({ object, from, to, at: 0 });
    this.stage.sound.paper();
  }

  private avatarOf(id: string) {
    return id === this.stage.sync.id ? this.stage.me : (this.stage.member(id)?.avatar ?? null);
  }

  update(dt: number): void {
    this.arrive(dt);
    this.notice(dt);
    this.meet(dt);
    this.openNext(dt);
    for (const { from, to, at } of this.passing) {
      const giver = this.avatarOf(from);
      const taker = this.avatarOf(to);
      if (giver && taker) {
        // 주는 사람은 오른손으로 내밀고, 받는 사람은 두 손으로 받는다.
        if (at < PASS.arrive + 0.2) {
          giver.reachLocal('right', 0.1, 0.92, 0.46);
          giver.reachLocal('left', 0.02, 0.88, 0.36);
          giver.lookAt(this.point.copy(taker.group.position).setY(taker.group.position.y + taker.eyeHeight));
          giver.glad = true;
        }
        if (at > PASS.reach) {
          taker.reachLocal('left', 0.06, 0.9, 0.4);
          taker.reachLocal('right', 0.06, 0.9, 0.4);
          taker.glad = true;
        }
      }
    }
  }

  /** 자리에 도착하면 절을 시작한다. */
  private arrive(dt: number): void {
    const { going, stage } = this;
    if (!going) return;
    going.left -= dt;
    const { position, heading } = stage.motion;
    if (going.left <= 0 || stage.place !== PLACE.ground) {
      this.going = null;
      return;
    }
    if (flatDistance(position, going.at) > 0.12 || Math.abs(wrapAngle(going.heading - heading)) > 0.12) return;
    this.going = null;
    this.gestures.play('bow');
  }

  /** 절을 시작한 사람이 나를 바라보고 있으면 내가 받는 절이다. 서로 맞절을 하면 아무도 받지 않는다. */
  private notice(dt: number): void {
    const { stage, starting } = this;
    for (const [id, at] of starting) {
      starting.set(id, at + dt);
      if (at + dt < SETTLED) continue;
      starting.delete(id);
      const player = stage.member(id)?.player;
      if (player && vehicleOf(stage.place) < 0 && !this.gestures.bowing && receives(player.position, player.heading, stage.motion.position)) this.bowers.set(id, SETTLED);
    }
  }

  /** 절을 받는 동안에는 절하는 사람을 바라본다. */
  private meet(dt: number): void {
    const { stage, bowers } = this;
    if (bowers.size === 0) return;
    let done = true;
    for (const [id, at] of bowers) {
      const member = stage.member(id);
      if (!member) {
        bowers.delete(id);
        continue;
      }
      bowers.set(id, at + dt);
      if (at < BOW_SECONDS + 0.2) done = false;
      const { position } = member.player;
      stage.me.lookAt(this.point.copy(position).setY(position.y + 0.7));
      const { motion } = stage;
      if (stage.place === PLACE.ground && motion.speed < 0.2 && !this.gestures.bowing) {
        const facing = Math.atan2(position.x - motion.position.x, position.z - motion.position.z);
        motion.heading = wrapAngle(motion.heading + wrapAngle(facing - motion.heading) * (1 - Math.exp(-4 * dt)));
      }
    }
    if (!done || bowers.size === 0) return;
    const ids = [...bowers.keys()];
    bowers.clear();
    this.respond(ids);
  }

  /** 받은 봉투를 하나씩 연다. 운전 중이거나 다른 창을 보고 있으면 기다린다. */
  private openNext(dt: number): void {
    const [first] = this.received;
    if (!first) return;
    first.wait -= dt;
    if (first.wait > 0) return;
    first.wait = 0.6;
    const { stage } = this;
    if (isDriver(stage.place)) return;
    const opened = stage.open((close) =>
      envelopeCard(
        first,
        () => {
          stage.sound.paper();
          stage.sound.sparkle();
        },
        () => {
          close();
          this.gestures.play(stage.place === PLACE.ground ? 'cheer' : 'wave');
        },
        close,
      ),
    );
    if (opened) this.received.shift();
  }

  late(dt: number): void {
    for (let i = this.passing.length - 1; i >= 0; i--) {
      const envelope = this.passing[i];
      envelope.at += dt;
      const giver = this.avatarOf(envelope.from);
      const taker = this.avatarOf(envelope.to);
      if (envelope.at > PASS.end || !giver || !taker) {
        this.release(envelope);
        this.passing.splice(i, 1);
        if (taker && giver) twinkle(this.stage.world, taker.group.position, taker.height * 0.9);
        continue;
      }
      const { object, at } = envelope;
      object.visible = at > 0.12;
      giver.handPosition('right', this.point);
      taker.handPosition('right', this.hand).add(taker.handPosition('left', object.position)).multiplyScalar(0.5);
      const t = Math.max(0, Math.min(1, (at - PASS.reach) / (PASS.arrive - PASS.reach)));
      const ease = t * t * (3 - 2 * t);
      object.position.copy(this.point).lerp(this.hand, ease);
      object.position.y += 0.05 + 0.08 * Math.sin(Math.PI * ease);
      object.quaternion.copy(giver.group.quaternion).slerp(taker.group.quaternion, ease);
    }
  }

  private release({ object }: Passing): void {
    for (const [key, taken] of this.envelopes.taken) {
      if (taken !== object) continue;
      this.envelopes.release(key);
      return;
    }
  }
}
