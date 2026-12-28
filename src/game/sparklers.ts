import { Box3, Color, Quaternion, Vector3, type Object3D } from 'three';
import type { Avatar } from '../player/avatar';
import type { Shot } from '../player/camera-rig';
import { FAMILY_LIMIT, tints } from '../player/family';
import type { ParticleOptions } from '../world/api';
import { map } from '../world/layout';
import { flatDistance, ITEM, type Action, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { LightTrails, type Strand } from './light-trail';
import { createGlow, createProp } from './props';
import { Shelf } from './shelf';

const REACH = 2.4;
/** 한 자루가 타는 시간(초) */
const BURN = 42;
/** 다 탔을 때 불꽃이 멈추는 자리(막대 길이에 대한 비율) */
const STEM = 0.35;
const ME = 'me';

/** 빛 그리기에 쓰는 마디의 수. 여럿이 함께 그리면 나누어 쓴다. */
const BUDGET = [320, 520, 760];
/** 주변을 비추는 막대의 수. 내 것과 가까운 사람의 것만 비춘다. */
const LAMPS = 3;
const GOLD = new Color('#ff9a3c');

interface Wand {
  object: Object3D;
  glow: ReturnType<typeof createGlow>;
  strand: Strand;
  tip: Vector3;
  /** 막대 끝의 높이. 모델에서 읽는다. */
  length: number;
  burnt: number;
  owed: number;
}

/** 불꽃막대에 불을 붙여 들고 다닌다. 빛 그리기를 켜면 화면을 끌어서 하늘에 그림을 그릴 수 있고, 여럿이 함께 그릴 수 있다. */
export class Sparklers implements Activity {
  private readonly trails: LightTrails;
  private readonly wands: Shelf<Wand>;
  private lit = false;
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly toggle: Action = { id: 'draw', label: '빛 그리기', short: '그리기', icon: 'spark', pressed: false, act: () => this.setDrawing(!this.drawing) };
  private readonly buttons: readonly Action[] = [this.toggle];
  private readonly ending: Quit = { label: '불꽃막대 끄기', act: () => this.drop() };
  private readonly shot: Shot = { position: new Vector3(), target: new Vector3() };
  private readonly spray: ParticleOptions;
  private readonly local = new Vector3();
  private readonly up = new Quaternion();
  private drawing = false;
  /** 손을 뻗은 자리. 캐릭터 앞의 세로 평면에서 오른쪽(x)과 위(y)로 벗어난 거리이다. */
  a = 0.3;
  b = 0.05;

  constructor(private readonly stage: Stage) {
    const { world, engine } = stage;
    this.trails = new LightTrails(FAMILY_LIMIT, BUDGET[engine.quality.tier] ?? BUDGET[1]);
    world.group.add(this.trails.mesh);
    this.wands = new Shelf(
      (index) => this.build(this.trails.strands[index % FAMILY_LIMIT]),
      ({ object }) => {
        object.visible = false;
        object.removeFromParent();
      },
    );
    const spot = world.spots.sparklers;
    this.prompt = { label: '불꽃막대에 불 붙이기', at: spot.clone().setY(spot.y + 1.5), distance: 0, act: () => this.ignite() };
    this.found = [this.prompt];
    this.spray = { at: new Vector3(), spread: 1.5, color: '#ffd08a', size: 0.028, life: 0.42, gravity: 3.5, count: 3, glow: true };
  }

  private build(strand: Strand): Wand {
    const object = createProp(this.stage.world, 'sparkler');
    const length = new Box3().setFromObject(object).max.y;
    const glow = createGlow('#ffb765', 0.62);
    glow.material.opacity = 0.9;
    object.add(glow);
    object.visible = false;
    return { object, glow, strand, tip: new Vector3(), length, burnt: 0, owed: 0 };
  }

  get item(): number {
    return this.lit ? ITEM.sparkler : ITEM.none;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.stage.world.spots.sparklers);
    return this.prompt.distance < REACH && !this.lit ? this.found : [];
  }

  quit(): Quit | null {
    return this.lit ? this.ending : null;
  }

  actions(): readonly Action[] | null {
    return this.lit ? this.buttons : null;
  }

  private ignite(): void {
    const { stage } = this;
    stage.dropEverything();
    this.lit = true;
    this.light(ME, stage.me, stage.sync.me.tint);
    stage.say(`불꽃막대에 불을 붙였어요. '빛 그리기'를 누르면 하늘에 그림을 그릴 수 있어요.`);
  }

  /** 그 사람의 막대. 처음이면 불을 붙여 손에 쥐여 준다. 빛의 색에는 그 사람의 색을 조금 섞는다. */
  private light(id: string, avatar: Avatar, tint: number): Wand {
    return this.wands.take(id, (wand) => {
      wand.burnt = 0;
      wand.object.visible = true;
      wand.strand.clear();
      wand.strand.color.set(tints[tint]?.color ?? '#ff9a3c').lerp(GOLD, 0.55).multiplyScalar(1.25);
      avatar.attach(wand.object, 'right');
      this.stage.sound.whoosh();
    });
  }

  private setDrawing(drawing: boolean): void {
    const { rig, motion } = this.stage;
    if (drawing === this.drawing) return;
    this.drawing = drawing;
    this.toggle.pressed = drawing;
    if (drawing) {
      this.a = 0.15;
      this.b = 0.2;
      // 육지를 보고 서야 등 뒤로 바다와 하늘이 담긴다.
      motion.heading = Math.atan2(motion.position.x - map.stage.x, motion.position.z - map.stage.z) - 0.2;
      rig.shot = this.shot;
      this.aimCamera();
      this.stage.hold('idle');
    } else {
      this.a = 0.3;
      this.b = 0.05;
      if (rig.shot === this.shot) rig.shot = null;
      this.stage.hold(null);
    }
  }

  /** 앞에서 마주 보고, 뒤로는 바다와 하늘이 보이게 한다. 함께 그리는 가족이 가까이 있으면 모두 담는다. */
  private aimCamera(): void {
    const { motion, family } = this.stage;
    const { position, heading } = motion;
    const target = this.shot.target.copy(position);
    let count = 1;
    let wide = 0;
    for (const { player } of family) {
      const away = flatDistance(player.position, position);
      if (player.item !== ITEM.sparkler || away > 3.6) continue;
      target.add(player.position);
      count++;
      wide = Math.max(wide, away);
    }
    target.multiplyScalar(1 / count);
    const back = 3.5 + wide * 0.55;
    this.shot.position.set(target.x + Math.sin(heading) * back, position.y + 1.25, target.z + Math.cos(heading) * back);
    target.y = position.y + 1.22;
  }

  drop(): void {
    this.setDrawing(false);
    this.lit = false;
    this.wands.release(ME);
  }

  onLeave(id: string): void {
    this.wands.release(id);
  }

  update(dt: number): void {
    const { stage } = this;
    const { me, family, input } = stage;
    if (this.lit) {
      if (this.drawing) {
        // 카메라가 마주 보고 있으므로 화면의 오른쪽은 캐릭터의 왼쪽이다.
        this.a = Math.max(-0.5, Math.min(0.62, this.a - input.look.x * 0.0032));
        this.b = Math.max(-0.45, Math.min(0.62, this.b - input.look.y * 0.0032));
        input.look.set(0, 0);
        this.aimCamera();
        if (stage.held !== 'idle') this.setDrawing(false);
      }
      this.raise(me, this.a, this.b);
      const mine = this.wands.peek(ME);
      if (mine && (mine.burnt += dt) > BURN) {
        this.drop();
        stage.say('불꽃막대가 다 탔어요.');
      }
    }
    for (const { id, player, avatar, peer } of family) {
      if (player.item !== ITEM.sparkler) {
        this.wands.release(id);
        continue;
      }
      this.light(id, avatar, peer.profile.tint).burnt += dt;
      this.raise(avatar, player.a, player.b);
    }
  }

  private raise(avatar: Avatar, right: number, up: number): void {
    avatar.reachLocal('right', right, 1.08 + up * 0.85, 0.4 - Math.max(0, up) * 0.12);
    avatar.lookAt(this.local.set(-right * 1.4, 1.3 + up, 1.2).applyQuaternion(avatar.group.quaternion).add(avatar.group.position));
  }

  late(dt: number): void {
    const { sound, engine, motion, family, me, world } = this.stage;
    let heard = this.lit ? 1 : 0;
    let lamp = 0;
    const mine = this.wands.peek(ME);
    if (mine) this.burn(mine, me, dt, this.drawing ? 2.6 : 0.45, lamp++);
    for (const { id, avatar, player } of family) {
      const wand = this.wands.peek(id);
      if (!wand) continue;
      const away = flatDistance(motion.position, player.position);
      heard += 1 / (1 + (away / 3) ** 2);
      this.burn(wand, avatar, dt, 2.6, away < 12 && lamp < LAMPS ? lamp++ : -1);
    }
    for (; lamp < this.lamps; lamp++) world.light(`sparkler-${lamp}`, motion.position, '#ffb765', 0, 5);
    this.lamps = Math.min(LAMPS, (mine ? 1 : 0) + family.length);
    this.trails.update(dt, engine.camera.position);
    sound.setSparkler(Math.min(1, heard));
  }
  private lamps = 0;

  private burn(wand: Wand, avatar: Avatar, dt: number, life: number, lamp: number): void {
    const { world } = this.stage;
    avatar.group.updateMatrixWorld(true);
    // 막대는 위로 살짝 기울여 세운다.
    const { object, tip, strand } = wand;
    object.parent?.getWorldQuaternion(this.up).invert();
    object.quaternion.copy(this.up).multiply(avatar.group.quaternion).multiply(this.up.setFromAxisAngle(this.local.set(1, 0, 0), 0.5));
    const height = wand.length * (1 - (1 - STEM) * Math.min(1, wand.burnt / BURN));
    wand.glow.position.set(0, height, 0);
    wand.glow.scale.setScalar(0.5 + Math.random() * 0.24);
    object.updateMatrixWorld(true);
    object.localToWorld(tip.set(0, height, 0));
    strand.life = life;
    strand.push(tip);
    if (lamp >= 0) world.light(`sparkler-${lamp}`, tip, '#ffb765', 3.2 + Math.random() * 1.6, 6);
    // 막대가 많으면 불티를 나누어 뿌린다.
    wand.owed += (dt * 34) / Math.max(1, this.wands.taken.size * 0.5);
    if (wand.owed < 1) return;
    wand.owed %= 1;
    this.spray.at.copy(tip);
    world.particles.emit(this.spray);
  }
}
