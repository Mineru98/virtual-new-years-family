import { Box3, Quaternion, Vector3, type Object3D } from 'three';
import type { Avatar } from '../player/avatar';
import type { Shot } from '../player/camera-rig';
import type { ParticleOptions } from '../world/api';
import { flatDistance, ITEM, type Action, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { LightTrail } from './light-trail';
import { createGlow, createProp } from './props';

const REACH = 2.4;
/** 한 자루가 타는 시간(초) */
const BURN = 42;
/** 다 탔을 때 불꽃이 멈추는 자리(막대 길이에 대한 비율) */
const STEM = 0.35;

interface Wand {
  object: Object3D;
  glow: ReturnType<typeof createGlow>;
  trail: LightTrail;
  tip: Vector3;
  /** 막대 끝의 높이. 모델에서 읽는다. */
  length: number;
  lit: boolean;
  burnt: number;
  owed: number;
}

/** 불꽃막대에 불을 붙여 들고 다닌다. 빛 그리기를 켜면 화면을 끌어서 하늘에 그림을 그릴 수 있다. */
export class Sparklers implements Activity {
  private readonly mine: Wand;
  private readonly theirs: Wand;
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
    this.mine = this.build('#ff9a3c');
    this.theirs = this.build('#ff9a3c');
    const spot = stage.world.spots.sparklers;
    this.prompt = { label: '불꽃막대에 불 붙이기', at: spot.clone().setY(spot.y + 1.5), distance: 0, act: () => this.ignite() };
    this.found = [this.prompt];
    this.spray = { at: new Vector3(), spread: 1.5, color: '#ffd08a', size: 0.028, life: 0.42, gravity: 3.5, count: 3, glow: true };
  }

  private build(color: string): Wand {
    const { world } = this.stage;
    const object = createProp(world, 'sparkler');
    const length = new Box3().setFromObject(object).max.y;
    const glow = createGlow('#ffb765', 0.62);
    glow.material.opacity = 0.9;
    object.add(glow);
    object.visible = false;
    const trail = new LightTrail(color);
    world.group.add(trail.mesh);
    return { object, glow, trail, tip: new Vector3(), length, lit: false, burnt: 0, owed: 0 };
  }

  get item(): number {
    return this.mine.lit ? ITEM.sparkler : ITEM.none;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.stage.world.spots.sparklers);
    return this.prompt.distance < REACH && !this.mine.lit ? this.found : [];
  }

  quit(): Quit | null {
    return this.mine.lit ? this.ending : null;
  }

  actions(): readonly Action[] | null {
    return this.mine.lit ? this.buttons : null;
  }

  private ignite(): void {
    this.stage.dropEverything();
    this.light(this.mine, this.stage.me);
    this.stage.say(`불꽃막대에 불을 붙였어요. '빛 그리기'를 누르면 하늘에 그림을 그릴 수 있어요.`);
  }

  private light(wand: Wand, avatar: Avatar): void {
    wand.lit = true;
    wand.burnt = 0;
    wand.object.visible = true;
    avatar.attach(wand.object, 'right');
    this.stage.sound.whoosh();
  }

  private setDrawing(drawing: boolean): void {
    const { rig } = this.stage;
    if (drawing === this.drawing) return;
    this.drawing = drawing;
    this.toggle.pressed = drawing;
    if (drawing) {
      this.a = 0.15;
      this.b = 0.2;
      // 육지를 보고 서야 등 뒤로 바다와 하늘이 담긴다.
      this.stage.motion.heading = -Math.PI / 2 - 0.2;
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

  /** 앞에서 마주 보고, 뒤로는 바다와 하늘이 보이게 한다. 상대가 가까이 있으면 함께 담는다. */
  private aimCamera(): void {
    const { motion, partner } = this.stage;
    const { position, heading } = motion;
    const target = this.shot.target.copy(position);
    if (partner && flatDistance(partner.position, position) < 3) target.lerp(partner.position, 0.4);
    this.shot.position.set(target.x + Math.sin(heading) * 3.5, position.y + 1.25, target.z + Math.cos(heading) * 3.5);
    target.y = position.y + 1.22;
  }

  drop(): void {
    this.setDrawing(false);
    this.mine.lit = false;
    this.mine.object.visible = false;
  }

  update(dt: number): void {
    const { stage, mine, theirs } = this;
    const { me, partner, input } = stage;
    if (mine.lit) {
      if (this.drawing) {
        // 카메라가 마주 보고 있으므로 화면의 오른쪽은 캐릭터의 왼쪽이다.
        this.a = Math.max(-0.5, Math.min(0.62, this.a - input.look.x * 0.0032));
        this.b = Math.max(-0.45, Math.min(0.62, this.b - input.look.y * 0.0032));
        input.look.set(0, 0);
        this.aimCamera();
        if (stage.held !== 'idle') this.setDrawing(false);
      }
      this.raise(me, this.a, this.b);
      mine.burnt += dt;
      if (mine.burnt > BURN) {
        this.drop();
        stage.say('불꽃막대가 다 탔어요.');
      }
    }
    const lit = partner?.item === ITEM.sparkler;
    if (partner && lit) {
      if (!theirs.lit) this.light(theirs, partner.avatar);
      this.raise(partner.avatar, partner.a, partner.b);
    }
    theirs.lit = lit;
    theirs.object.visible = lit;
  }

  private raise(avatar: Avatar, right: number, up: number): void {
    avatar.reachLocal('right', right, 1.08 + up * 0.85, 0.4 - Math.max(0, up) * 0.12);
    avatar.lookAt(this.local.set(-right * 1.4, 1.3 + up, 1.2).applyQuaternion(avatar.group.quaternion).add(avatar.group.position));
  }

  late(dt: number): void {
    const { sound, engine, motion, partner } = this.stage;
    this.burn(this.mine, this.stage.me, dt, this.drawing);
    if (partner) this.burn(this.theirs, partner.avatar, dt, false);
    this.mine.trail.update(dt, engine.camera.position);
    this.theirs.trail.update(dt, engine.camera.position);
    const near = this.theirs.lit && partner ? 1 / (1 + (flatDistance(motion.position, partner.position) / 3) ** 2) : 0;
    sound.setSparkler(Math.min(1, (this.mine.lit ? 1 : 0) + near));
  }

  private burn(wand: Wand, avatar: Avatar, dt: number, drawing: boolean): void {
    const { world } = this.stage;
    const id = wand === this.mine ? 'sparkler-me' : 'sparkler-partner';
    if (!wand.lit) {
      world.light(id, wand.tip, '#ffb765', 0, 5);
      return;
    }
    avatar.group.updateMatrixWorld(true);
    // 막대는 위로 살짝 기울여 세운다.
    const { object, tip } = wand;
    object.parent?.getWorldQuaternion(this.up).invert();
    object.quaternion.copy(this.up).multiply(avatar.group.quaternion).multiply(this.up.setFromAxisAngle(this.local.set(1, 0, 0), 0.5));
    const height = wand.length * (1 - (1 - STEM) * Math.min(1, wand.burnt / BURN));
    wand.glow.position.set(0, height, 0);
    wand.glow.scale.setScalar(0.5 + Math.random() * 0.24);
    object.updateMatrixWorld(true);
    object.localToWorld(tip.set(0, height, 0));
    wand.trail.life = drawing || wand === this.theirs ? 2.6 : 0.45;
    wand.trail.push(tip);
    world.light(id, tip, '#ffb765', 3.2 + Math.random() * 1.6, 6);
    wand.owed += dt * 34;
    if (wand.owed < 1) return;
    wand.owed %= 1;
    this.spray.at.copy(tip);
    world.particles.emit(this.spray);
  }
}
