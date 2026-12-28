import { Vector3, type Object3D } from 'three';
import type { Shared } from '../net/messages';
import type { Avatar } from '../player/avatar';
import type { Shot } from '../player/camera-rig';
import type { ParticleOptions } from '../world/api';
import { flatDistance, ITEM, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { createProp } from './props';

const REACH = 4.2;
const EAT_SECONDS = 6.5;

/** 푸드트럭에서 떡국을 먹는다. 둘 다 먹으면 한 살을 더 먹는다. */
export class Tteokguk implements Activity {
  private readonly bowls: { mine: Object3D; theirs: Object3D };
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly steam: ParticleOptions;
  private readonly rising = new Vector3(0, 0.34, 0);
  private readonly at = new Vector3();
  private readonly hand = new Vector3();
  private readonly leaving: Quit = { label: '그릇 돌려주기', act: () => this.drop() };
  private eating: number | null = null;
  private slurpAt = 0;
  private sinceSteam = 0;
  private aged = false;
  private shot: Shot | null = null;

  constructor(private readonly stage: Stage) {
    const { world } = stage;
    this.bowls = { mine: createProp(world, 'tteokguk'), theirs: createProp(world, 'tteokguk') };
    for (const bowl of Object.values(this.bowls)) {
      bowl.visible = false;
      world.group.add(bowl);
    }
    const spot = world.spots.foodtruck;
    this.prompt = { label: '떡국 한 그릇 먹기', at: spot.clone().setY(spot.y + 1.7), distance: 0, act: () => this.start() };
    this.found = [this.prompt];
    this.steam = { at: this.at, velocity: this.rising, spread: 0.05, color: '#f4efe8', size: 0.13, life: 1.3, gravity: -0.05, count: 1, glow: false };
    this.aged = this.bothAte(stage.sync.shared);
  }

  get item(): number {
    return this.eating !== null ? ITEM.bowl : ITEM.none;
  }

  private bothAte({ bowls }: Shared): boolean {
    return bowls[0] > 0 && bowls[1] > 0;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = Math.max(0, flatDistance(player, this.stage.world.spots.foodtruck) - 1.5);
    return this.eating === null && this.prompt.distance < REACH - 1.5 ? this.found : [];
  }

  quit(): Quit | null {
    return this.eating !== null ? this.leaving : null;
  }

  private start(): void {
    const { stage } = this;
    stage.dropEverything();
    this.eating = 0;
    this.slurpAt = 1.4;
    stage.hold('idle');
    // 트럭을 등지고 바다 쪽을 보며 먹는다. 마주 보는 구도로 표정을 담는다.
    const { motion, world, rig, partner } = stage;
    motion.heading = world.headings.foodtruck;
    const { position, heading } = motion;
    const target = position.clone().setY(position.y + 1.02);
    if (partner && flatDistance(partner.position, position) < 2.6) target.lerp(this.at.copy(partner.position).setY(target.y), 0.5);
    this.shot = { position: new Vector3(target.x + Math.sin(heading + 0.35) * 3, position.y + 1.3, target.z + Math.cos(heading + 0.35) * 3), target };
    rig.shot = this.shot;
  }

  drop(): void {
    if (this.eating === null) return;
    this.eating = null;
    if (this.stage.rig.shot === this.shot) this.stage.rig.shot = null;
    this.shot = null;
    this.stage.hold(null);
  }

  private finish(): void {
    const { stage } = this;
    this.drop();
    stage.me.playOnce('cheer');
    stage.sync.count('bowls');
    if (!this.aged) stage.say(stage.partner ? `따뜻한 떡국을 먹었어요. ${stage.partnerName} 님도 먹으면 함께 한 살을 먹어요.` : '따뜻한 떡국을 먹었어요.');
    else stage.say('떡국은 언제 먹어도 맛있어요.');
  }

  /** 두 사람이 모두 먹은 순간에 한 번만 축하한다. */
  onShared(shared: Shared): void {
    if (this.aged || !this.bothAte(shared)) return;
    this.aged = true;
    const { stage } = this;
    stage.sound.sparkle();
    stage.say('둘 다 떡국을 먹고 한 살 더 먹었어요.');
    stage.float('+1살', this.at.copy(stage.motion.position).setY(stage.motion.position.y + 1.7).clone());
    stage.world.hearts.emit(stage.motion.position, 1.6);
    if (!stage.partner) return;
    stage.float('+1살', this.at.copy(stage.partner.position).setY(stage.partner.position.y + 1.7).clone());
    stage.world.hearts.emit(stage.partner.position, 1.6);
  }

  update(dt: number): void {
    const { me, partner, held, motion, sound } = this.stage;
    if (this.eating !== null) {
      this.eating += dt;
      this.sip(me, this.eating);
      if (this.eating > this.slurpAt) {
        this.slurpAt += 1.5;
        sound.slurp();
      }
      if (held !== 'idle' || motion.speed > 0.6) this.drop();
      else if (this.eating > EAT_SECONDS) this.finish();
    }
    if (partner?.item === ITEM.bowl) this.sip(partner.avatar, performance.now() / 1000);
  }

  /** 왼손으로 쟁반을 받치고 오른손의 숟가락을 입으로 가져간다. */
  private sip(avatar: Avatar, t: number): void {
    const lift = Math.max(0, Math.sin((t * Math.PI * 2) / 1.5 - 1.2));
    avatar.reachLocal('left', 0.15, 0.83, 0.36);
    avatar.reachLocal('right', 0.12 - lift * 0.07, 0.92 + lift * 0.2, 0.34 - lift * 0.1);
  }

  late(dt: number): void {
    const { me, partner } = this.stage;
    this.sinceSteam += dt;
    const puff = this.sinceSteam > 0.2;
    if (puff) this.sinceSteam = 0;
    this.carry(this.bowls.mine, this.eating !== null ? me : null, puff);
    this.carry(this.bowls.theirs, partner?.item === ITEM.bowl ? partner.avatar : null, puff);
  }

  private carry(bowl: Object3D, avatar: Avatar | null, puff: boolean): void {
    bowl.visible = avatar !== null;
    if (!avatar) return;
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
