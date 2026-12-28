import { Vector3, type Object3D } from 'three';
import type { Counts, Shared } from '../net/messages';
import { total } from '../net/contract';
import type { Avatar } from '../player/avatar';
import type { Shot } from '../player/camera-rig';
import type { ParticleOptions } from '../world/api';
import { flatDistance, ITEM, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { createProp } from './props';
import { Shelf } from './shelf';
import { comersNear, slotFor, yieldsHere } from './slots';
import { twinkle } from './twinkle';

const REACH = 4.4;
const EAT_SECONDS = 6.5;
const ME = 'me';
/** 트럭 앞에 나란히 서는 여덟 자리 [왼쪽, 앞](m). 가운데의 탁자를 비켜서 살짝 둥글게 선다. */
const SLOTS: readonly (readonly [number, number])[] = [-0.31, 0.31, -0.93, 0.93, -1.53, 1.53, -2.1, 2.1].map((x) => [x, 2.72 + x * x * 0.09] as const);

/** 표에서 숫자가 늘어난 사람들의 키 */
export const grown = (before: Counts, after: Counts): string[] => Object.keys(after).filter((key) => after[key] > (before[key] ?? 0));

/** 푸드트럭 앞에 나란히 서서 떡국을 먹는다. 한 그릇을 비우면 한 살을 먹는다. */
export class Tteokguk implements Activity {
  private readonly bowls: Shelf<Object3D>;
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly none: Prompt[] = [];
  private readonly steam: ParticleOptions;
  private readonly rising = new Vector3(0, 0.34, 0);
  private readonly at = new Vector3();
  private readonly hand = new Vector3();
  private readonly slots: readonly Vector3[];
  private readonly leaving: Quit = { label: '그릇 돌려주기', act: () => this.drop() };
  /** 자리로 걸어가는 동안 남은 시간. 먹기 시작하면 null이다. */
  private going: { at: Vector3; left: number } | null = null;
  private eating: number | null = null;
  private slurpAt = 0;
  private sinceSteam = 0;
  private time = 0;
  private counts: Counts;
  /** 지금 있는 가족이 모두 먹은 것을 이미 축하했는지 */
  private feasted = false;
  private readonly shot: Shot = { position: new Vector3(), target: new Vector3() };

  constructor(private readonly stage: Stage) {
    const { world } = stage;
    this.bowls = new Shelf(
      () => {
        const bowl = createProp(world, 'tteokguk');
        bowl.visible = false;
        world.group.add(bowl);
        return bowl;
      },
      (bowl) => (bowl.visible = false),
    );
    const spot = world.spots.foodtruck;
    const cos = Math.cos(world.headings.foodtruck);
    const sin = Math.sin(world.headings.foodtruck);
    this.slots = SLOTS.map(([x, z]) => {
      const slot = new Vector3(spot.x + x * cos + z * sin, 0, spot.z - x * sin + z * cos);
      world.terrain.resolve(slot, 0.3);
      return slot.setY(world.terrain.heightAt(slot.x, slot.z));
    });
    this.prompt = { label: '떡국 한 그릇 먹기', at: spot.clone().setY(spot.y + 1.7), distance: 0, act: () => this.start() };
    this.found = [this.prompt];
    this.steam = { at: this.at, velocity: this.rising, spread: 0.05, color: '#f4efe8', size: 0.13, life: 1.3, gravity: -0.05, count: 1, glow: false };
    this.counts = stage.sync.shared.bowls;
  }

  get item(): number {
    return this.eating !== null ? ITEM.bowl : ITEM.none;
  }

  private get busy(): boolean {
    return this.eating !== null || this.going !== null;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = Math.max(0, flatDistance(player, this.stage.world.spots.foodtruck) - 1.7);
    return !this.busy && this.prompt.distance < REACH - 1.7 ? this.found : this.none;
  }

  quit(): Quit | null {
    return this.busy ? this.leaving : null;
  }

  /** 비어 있는 가장 가까운 자리로 간다. */
  private start(): void {
    const { stage } = this;
    const slot = this.slots[Math.max(0, slotFor(this.slots, comersNear(stage, stage.world.spots.foodtruck, REACH), stage.sync.me.tint))];
    stage.dropEverything();
    stage.walkTo(slot, stage.world.headings.foodtruck, 'idle');
    this.going = { at: slot, left: 3 };
    this.aim();
    stage.rig.shot = this.shot;
  }

  /** 마주 보는 구도로 함께 먹는 가족의 표정을 모두 담는다. */
  private aim(): void {
    const { stage, shot } = this;
    const { family, world, engine } = stage;
    const heading = world.headings.foodtruck;
    const mine = this.going?.at ?? stage.motion.position;
    const middle = this.at.copy(mine);
    let count = 1;
    let wide = 0;
    for (const { player } of family) {
      const away = flatDistance(player.position, mine);
      if (player.item !== ITEM.bowl || away > 4.5) continue;
      middle.add(player.position);
      count++;
      wide = Math.max(wide, away);
    }
    middle.multiplyScalar(1 / count);
    const back = 3 + wide * (engine.camera.aspect < 1 ? 1.8 : 0.62);
    shot.target.set(middle.x, mine.y + 1.02, middle.z);
    shot.position.set(middle.x + Math.sin(heading + 0.3) * back, mine.y + 1.3 + wide * 0.08, middle.z + Math.cos(heading + 0.3) * back);
  }

  drop(): void {
    if (!this.busy) return;
    this.eating = null;
    this.going = null;
    this.bowls.release(ME);
    if (this.stage.rig.shot === this.shot) this.stage.rig.shot = null;
    this.stage.hold(null);
  }

  private finish(): void {
    const { stage } = this;
    this.drop();
    stage.me.playOnce('cheer');
    stage.sync.count('bowls');
  }

  /** 누가 한 그릇을 비우면 그 사람의 머리 위에 '+1살'이 떠오른다. */
  onShared({ bowls }: Shared, first: boolean): void {
    const keys = first ? [] : grown(this.counts, bowls);
    const before = this.counts;
    this.counts = bowls;
    for (const key of keys) this.cheer(key, (before[key] ?? 0) === 0);
    if (keys.length > 0) this.feast(bowls);
  }

  private cheer(key: string, firstBowl: boolean): void {
    const { stage } = this;
    const mine = key === stage.sync.me.key;
    const member = mine ? null : stage.family.find(({ peer }) => peer.profile.key === key);
    const avatar = mine ? stage.me : member?.avatar;
    if (!avatar) return;
    const { position } = avatar.group;
    if (mine || flatDistance(position, stage.motion.position) < 25) stage.float(firstBowl ? '+1살' : '한 그릇 더', new Vector3(position.x, position.y + avatar.height + 0.25, position.z));
    twinkle(stage.world, position, avatar.height * 1.05);
    if (!mine) return;
    stage.sound.sparkle();
    const count = total(this.counts);
    stage.say(firstBowl ? `떡국을 먹고 한 살 더 먹었어요. 우리 가족이 먹은 떡국은 모두 ${count}그릇이에요.` : `떡국은 언제 먹어도 맛있어요. 우리 가족이 모두 ${count}그릇을 먹었어요.`);
  }

  /** 지금 있는 가족이 모두 한 그릇씩 먹었으면 한 번만 축하한다. */
  private feast(bowls: Counts): void {
    const { stage } = this;
    if (this.feasted || stage.family.length === 0) return;
    const all = [stage.sync.me.key, ...stage.family.map(({ peer }) => peer.profile.key)].every((key) => (bowls[key] ?? 0) > 0);
    if (!all) return;
    this.feasted = true;
    stage.sound.applause(0.5);
    stage.say('온 가족이 떡국을 먹고 한 살씩 더 먹었어요.');
  }

  update(dt: number): void {
    const { me, family, held, motion, sound } = this.stage;
    this.time += dt;
    if (this.going) {
      this.going.left -= dt;
      this.aim();
      const near = flatDistance(motion.position, this.going.at) < 0.1;
      // 걸어가다가 조이스틱을 밀면 그만둔 것이다.
      if (!near && this.going.left <= 0) this.drop();
      else if (near) {
        this.going = null;
        this.eating = 0;
        this.slurpAt = 1.4;
        this.stage.hold('idle');
      }
    } else if (this.eating !== null) {
      this.eating += dt;
      this.aim();
      this.sip(me, this.eating);
      if (this.eating > this.slurpAt) {
        this.slurpAt += 1.5;
        sound.slurp();
      }
      if (held !== 'idle' || motion.speed > 0.6) this.drop();
      else if (this.eating > 0.4 && this.eating < 2.5 && yieldsHere(this.stage)) this.start();
      else if (this.eating > EAT_SECONDS) this.finish();
    }
    for (const { player, avatar, peer } of family) if (player.item === ITEM.bowl) this.sip(avatar, this.time + peer.profile.tint * 0.37);
  }

  /** 왼손으로 쟁반을 받치고 오른손의 숟가락을 입으로 가져간다. */
  private sip(avatar: Avatar, t: number): void {
    const lift = Math.max(0, Math.sin((t * Math.PI * 2) / 1.5 - 1.2));
    avatar.reachLocal('left', 0.15, 0.83, 0.36);
    // 입의 높이는 모습마다 다르다. 손이 눈을 가리지 않도록 턱 앞까지만 올린다.
    const { shoulder } = avatar.reachOf;
    const mouth = avatar.eyeHeight - 0.2;
    this.hand.set(-(0.12 - lift * 0.05), shoulder + 0.09 + (mouth - shoulder - 0.09) * lift, 0.33 - lift * 0.05);
    avatar.reach('right', this.hand.applyQuaternion(avatar.group.quaternion).add(avatar.group.position));
  }

  late(dt: number): void {
    const { me, family } = this.stage;
    this.sinceSteam += dt;
    const puff = this.sinceSteam > 0.22;
    if (puff) this.sinceSteam = 0;
    if (this.eating !== null) this.carry(this.bowls.take(ME, show), me, puff);
    for (const { id, player, avatar } of family) {
      if (player.item === ITEM.bowl) this.carry(this.bowls.take(id, show), avatar, puff);
      else this.bowls.release(id);
    }
  }

  onLeave(id: string): void {
    this.bowls.release(id);
  }

  private carry(bowl: Object3D, avatar: Avatar, puff: boolean): void {
    avatar.group.updateMatrixWorld(true);
    // 왼손 위에 쟁반의 왼쪽을 얹는다.
    avatar.handPosition('left', this.at);
    bowl.position.copy(this.at).add(this.hand.set(-0.13, 0.03, 0.02).applyQuaternion(avatar.group.quaternion));
    bowl.quaternion.copy(avatar.group.quaternion);
    if (!puff) return;
    this.at.copy(bowl.position).setY(bowl.position.y + 0.14);
    this.stage.world.particles.emit(this.steam);
  }
}

const show = (bowl: Object3D): void => void (bowl.visible = true);
