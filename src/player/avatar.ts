import { AnimationMixer, Group, LoopOnce, Quaternion, Vector3, type AnimationAction, type AnimationClip, type Mesh, type Object3D } from 'three';
import { MOVING_LAYER } from '../core/engine';
import { createContactShadow } from '../game/contact-shadow';
import { reachWith } from './arm';
import type { FigureId } from './family';
import { armOf, builds, eyeHeightOf, seatHeightOf, shoulderOf, type Build } from './figures/build';
import type { Leap } from './leap';
import { wrapAngle } from './motion';

/** 번호로 주고받으므로 순서를 바꾸지 말고 뒤에만 더한다. */
export const clipNames = [
  'idle',
  'walk',
  'run',
  'skate',
  'sit',
  'heart-left',
  'heart-right',
  'roll',
  'roast',
  'wave',
  'throw',
  'reach',
  'pull',
  'push',
  'cheer',
  'release',
  'bow',
  'dance',
  'sit-floor',
  'clap',
] as const;

export type ClipName = (typeof clipNames)[number];

export type Side = 'left' | 'right';

/** 이동 속도 1배로 재생할 때의 속도(m/s). 다리가 짧은 사람은 그만큼 자주 걷는다. */
const clipSpeed: Partial<Record<ClipName, number>> = { walk: 1.5, run: 3.6, roll: 1, skate: 4 };

const FADE = 0.22;

/** 한 번만 재생하고 끝나는 동작 */
const onceClips = new Set<ClipName>(['wave', 'throw', 'reach', 'pull', 'push', 'cheer', 'release', 'bow']);

/** 웃는 얼굴로 하는 동작 */
const happyClips = new Set<ClipName | null>(['heart-left', 'heart-right', 'wave', 'cheer', 'bow', 'dance', 'clap']);

/** 고개가 돌아가는 한계(라디안) */
const LOOK_YAW = 1.05;
const LOOK_PITCH = 0.55;

/** 이보다 멀면(m) 가벼운 모습으로 바꾼다. 경계에서 깜빡이지 않도록 돌아올 때는 조금 더 가까워야 한다. */
const DETAIL_AT = [5.5, 18] as const;
const DETAIL_MARGIN = 0.8;
/** 이보다 멀면(m) 몇 프레임에 한 번만 움직인다. */
const SPARSE_AT = [35, 60] as const;

const UP = new Vector3(0, 1, 0);
const scratch = new Vector3();
const pole = new Vector3();
const spin = new Quaternion();
const tilt = new Quaternion();
const parentTurn = new Quaternion();
const turned = new Quaternion();

type Limb = 'arm-left' | 'arm-right' | 'leg-left' | 'leg-right';

const limbBones: Record<Limb, readonly [string, string, string]> = {
  'arm-left': ['upper-arm-l', 'lower-arm-l', 'hand-l'],
  'arm-right': ['upper-arm-r', 'lower-arm-r', 'hand-r'],
  'leg-left': ['upper-leg-l', 'lower-leg-l', 'foot-l'],
  'leg-right': ['upper-leg-r', 'lower-leg-r', 'foot-r'],
};
const limbs = Object.keys(limbBones) as Limb[];
const sides = ['left', 'right'] as const;

/** 팔꿈치는 바깥쪽 아래, 무릎은 앞쪽 위를 향한다. */
const limbPoles: Record<Limb, Vector3> = {
  'arm-left': new Vector3(0.7, -1, -0.35),
  'arm-right': new Vector3(-0.7, -1, -0.35),
  'leg-left': new Vector3(0.12, 1, 0.8),
  'leg-right': new Vector3(-0.12, 1, 0.8),
};

/** reachLocal의 좌표를 정한 키 1.5 m 모습의 어깨 높이(m) */
const REFERENCE_SHOULDER = 0.82;

interface Reach {
  /** 캐릭터를 기준으로 한 좌표. 달리는 차 안에서도 손이 뒤처지지 않는다. */
  readonly goal: Vector3;
  /** 이번 프레임에 받은 자리. 여러 번 받으면 마지막 것을 쓴다. */
  readonly next: Vector3;
  /** 이번 프레임에 손을 뻗을 자리를 받았으면 true */
  wanted: boolean;
  weight: number;
  /** 위쪽, 아래쪽, 끝 뼈. 모델에 없으면 null이다. */
  bones: [Object3D, Object3D, Object3D] | null;
}

/** 뼈와 그 회전 */
interface Turn {
  readonly bone: Object3D;
  readonly rotation: Quaternion;
}

export type Detail = 0 | 1 | 2;

/** 한 사람이 입는 모델. 모양과 텍스처는 나눠 쓰고 뼈대와 색만 따로 갖는다. */
export interface Body {
  readonly scene: Object3D;
  readonly build: Build;
  /** 처음 쓸 때 만드는 동작도 있다. 모델이 없으면 null이다. */
  clip(name: ClipName | 'hold-left' | 'hold-right'): AnimationClip | null;
  /** 0이 가장 자세하고 2가 가장 가볍다. */
  detail(level: Detail): void;
  face(blink: number, smile: number): void;
  dispose(): void;
}

export type Wardrobe = (figure: FigureId, tint: number) => Body;

/** 모습과 색을 정해서 사람을 만든다. */
export interface AvatarMaker {
  make(figure: FigureId, tint: number): Avatar;
}

/** 모델 없이 놀거리와 연결만 시험할 때(?nogl=1) 쓰는 사람 */
export function puppetMaker(): AvatarMaker {
  const nothing = (): void => {};
  const wardrobe: Wardrobe = (figure) => ({ scene: new Group(), build: builds[figure], clip: () => null, detail: nothing, face: nothing, dispose: nothing });
  return { make: (figure, tint) => new Avatar(wardrobe, figure, tint) };
}

/** 캐릭터 한 명과 그 동작을 관리한다. */
export class Avatar {
  readonly group = new Group();
  readonly shadow: Mesh;
  /** 손을 잡고 있는 쪽 */
  holding: Side | null = null;
  /** true이면 계속 웃는다. */
  glad = false;

  private body: Body;
  private mixer!: AnimationMixer;
  private readonly actions = new Map<ClipName, AnimationAction>();
  private readonly holdPose: Record<Side, Turn[]> = { left: [], right: [] };
  private readonly holdWeight: Record<Side, number> = { left: 0, right: 0 };
  private readonly bones = new Map<string, Object3D>();
  /** 동작 위에 덧칠하는 뼈들의 원래 회전 */
  private readonly rest: Turn[] = [];
  /** 손에 든 물건을 붙이는 곳. 몸이 작은 사람이 들어도 물건은 제 크기로 보이게 배율을 되돌린다. */
  private readonly palms: Record<Side, Group> = { left: new Group(), right: new Group() };
  private readonly reaches = Object.fromEntries(limbs.map((limb) => [limb, { goal: new Vector3(), next: new Vector3(), wanted: false, weight: 0, bones: null }])) as unknown as Record<Limb, Reach>;
  private readonly look = { goal: new Vector3(), wanted: false, yaw: 0, pitch: 0 };
  private base: ClipName = 'idle';
  private once: ClipName | null = null;
  private blinkAt = 2;
  private smile = 0;
  private time = 0;
  private headless = false;
  private level: Detail = 0;
  /** 몇 프레임에 한 번 움직이는지와, 그동안 밀린 시간 */
  private every = 1;
  private skipped = Math.floor(Math.random() * 3);
  private owed = 0;

  constructor(
    private readonly wardrobe: Wardrobe,
    private wearing: FigureId,
    private color: number,
  ) {
    this.shadow = createContactShadow(0.92, 0.68);
    this.shadow.layers.set(MOVING_LAYER);
    this.group.add(this.shadow);
    this.group.layers.set(MOVING_LAYER);
    this.body = wardrobe(wearing, color);
    this.wear();
  }

  get figure(): FigureId {
    return this.wearing;
  }

  get tint(): number {
    return this.color;
  }

  /** 모자까지 잰 키(m) */
  get height(): number {
    return this.body.build.height;
  }

  /** 원점(발바닥)에서 눈까지의 높이(m). 바닥에 앉아 있으면 그만큼 낮다. */
  get eyeHeight(): number {
    return eyeHeightOf(this.body.build, this.base === 'sit-floor');
  }

  /** 앉아 있을 때 원점(발바닥)에서 앉은 면까지의 높이(m). 의자에 앉는 동작과 바닥에 앉는 동작이 다르다. */
  get seatHeight(): number {
    return seatHeightOf(this.body.build, this.base === 'sit-floor');
  }

  /** 모습과 색을 그 자리에서 바꾼다. 하던 동작과 손에 든 물건은 그대로 둔다. */
  dress(figure: FigureId, tint: number): void {
    if (figure === this.wearing && tint === this.color) return;
    const old = this.body;
    this.wearing = figure;
    this.color = tint;
    this.body = this.wardrobe(figure, tint);
    this.mixer.stopAllAction();
    this.group.remove(old.scene);
    this.wear();
    old.dispose();
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.group.removeFromParent();
    this.shadow.removeFromParent();
    (Array.isArray(this.shadow.material) ? this.shadow.material : [this.shadow.material]).forEach((material) => material.dispose());
    this.body.dispose();
  }

  private wear(): void {
    const { scene, build } = this.body;
    this.group.add(scene);
    this.shadow.scale.set(0.92 * build.scale, 1, 0.68 * build.scale);
    this.bones.clear();
    this.rest.length = 0;
    this.actions.clear();
    scene.traverse((node) => {
      if ((node as { isBone?: boolean }).isBone) this.bones.set(node.name, node);
    });
    for (const [name, bone] of this.bones) if (/^(head|shoulder|upper-|lower-|hand|foot)/.test(name)) this.rest.push({ bone, rotation: bone.quaternion.clone() });
    for (const limb of limbs) {
      const [upper, lower, end] = limbBones[limb].map((name) => this.bones.get(name));
      this.reaches[limb].bones = upper && lower && end ? [upper, lower, end] : null;
    }
    scene.updateMatrixWorld(true);
    for (const side of sides) {
      const hand = this.bones.get(side === 'left' ? 'hand-l' : 'hand-r');
      const palm = this.palms[side];
      (hand ?? this.group).add(palm);
      palm.scale.setScalar(hand ? 1 / (build.scale * build.arm) : 1);
      palm.traverse((node) => node.layers.enable(MOVING_LAYER));
      this.readHoldPose(side);
    }
    this.mixer = new AnimationMixer(scene);
    this.mixer.addEventListener('finished', () => this.finishOnce());
    this.once = null;
    this.action(this.base)?.play();
    this.body.detail(this.level);
    this.hideHead(this.headless);
  }

  /** 동작은 처음 쓸 때 준비한다. 여덟 명이 모든 동작을 한꺼번에 준비하면 들어올 때 화면이 멈칫한다. */
  private action(name: ClipName): AnimationAction | undefined {
    let action = this.actions.get(name);
    if (action) return action;
    const clip = this.body.clip(name);
    if (!clip) return undefined;
    action = this.mixer.clipAction(clip);
    if (onceClips.has(name)) {
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    this.actions.set(name, action);
    return action;
  }

  /** 손잡기 자세에서 그쪽 팔의 회전만 가져온다. */
  private readHoldPose(side: Side): void {
    this.holdPose[side].length = 0;
    const suffix = side === 'left' ? '-l' : '-r';
    for (const track of this.body.clip(`hold-${side}`)?.tracks ?? []) {
      const match = /^(.+)\.quaternion$/.exec(track.name);
      const bone = match ? this.bones.get(match[1]) : undefined;
      if (bone?.name.endsWith(suffix) && /arm|hand|shoulder/.test(bone.name)) this.holdPose[side].push({ bone, rotation: new Quaternion().fromArray(track.values, 0) });
    }
  }

  get clip(): ClipName {
    return this.base;
  }

  /** 반복 동작을 바꾼다. speed는 이동 속도(m/s)이며 걸음 속도를 맞추는 데 사용한다. */
  setBase(name: ClipName, speed = 0): void {
    const action = this.action(name);
    const natural = (clipSpeed[name] ?? 0) * this.body.build.scale * this.body.build.leg;
    if (action) action.timeScale = natural > 0 && speed > 0 ? Math.max(0.55, Math.min(1.9, speed / natural)) : 1;
    if (name === this.base) return;
    const previous = this.action(this.base);
    this.base = name;
    if (this.once) return;
    this.swap(previous, action, FADE);
  }

  /** 한 번 재생하고 원래 동작으로 돌아간다. */
  playOnce(name: ClipName): void {
    const action = this.action(name);
    if (!action) return;
    const previous = this.action(this.once ?? this.base);
    this.once = name;
    action.reset();
    this.swap(previous === action ? undefined : previous, action, 0.12);
  }

  private finishOnce(): void {
    if (!this.once) return;
    const done = this.action(this.once);
    this.once = null;
    this.swap(done, this.action(this.base), FADE);
  }

  private swap(from: AnimationAction | undefined, to: AnimationAction | undefined, seconds: number): void {
    if (!to) return;
    to.enabled = true;
    to.setEffectiveWeight(1);
    if (!to.isRunning()) to.play();
    if (from && from !== to) to.crossFadeFrom(from, seconds, false);
  }

  /** 카메라와의 거리(m)에 맞춰 자세한 정도와 움직이는 횟수를 정한다. 매 프레임 불러도 된다. */
  lod(distance: number): void {
    const near = distance + (this.level > 0 ? DETAIL_MARGIN : 0);
    const far = distance + (this.level > 1 ? DETAIL_MARGIN : 0);
    const level: Detail = far > DETAIL_AT[1] ? 2 : near > DETAIL_AT[0] ? 1 : 0;
    if (level !== this.level) {
      this.level = level;
      this.body.detail(level);
    }
    this.every = distance > SPARSE_AT[1] ? 3 : distance > SPARSE_AT[0] ? 2 : 1;
  }

  /** 차 안에서 내 눈으로 볼 때 머리가 화면을 가리지 않게 한다. */
  hideHead(hidden: boolean): void {
    this.headless = hidden;
    const { head, torso } = this.body.build;
    this.bones.get('head')?.scale.setScalar(hidden ? 0.001 : head / torso);
  }

  /** 물건을 손에 들린다. 물건의 크기는 드는 사람의 몸집과 관계없이 그대로이다. */
  attach(object: Object3D, side: Side): void {
    this.palms[side].add(object);
  }

  /** 손에 든 막대(+Y로 뻗은 물건)가 손목의 회전과 관계없이 앞쪽을 향하게 한다. lift는 위로 드는 각도이다. */
  pointForward(held: Object3D, lift: number): void {
    if (!held.parent) return;
    held.parent.getWorldQuaternion(parentTurn).invert();
    tilt.setFromAxisAngle(scratch.set(1, 0, 0), Math.PI / 2 - lift);
    held.quaternion.copy(parentTurn).multiply(this.group.quaternion).multiply(tilt);
  }

  handPosition(side: Side, target: Vector3): Vector3 {
    const hand = this.reaches[`arm-${side}`].bones?.[2];
    if (hand) return hand.getWorldPosition(target);
    return target.set((side === 'left' ? 0.36 : -0.36) * this.body.build.scale, 0.5 * this.height, 0.1).applyMatrix4(this.group.matrixWorld);
  }

  /** 이번 프레임에 그쪽 손을 월드 좌표로 뻗는다. 계속 뻗으려면 매 프레임 불러야 하고, 부르지 않으면 팔이 천천히 돌아온다. */
  reach(side: Side, target: Vector3): void {
    this.aim(side, scratch.copy(target).sub(this.group.position).applyQuaternion(spin.copy(this.group.quaternion).invert()));
  }

  /** 캐릭터를 기준으로 한 좌표(왼쪽 +x, 위 +y, 앞 +z)로 손을 뻗는다. 키 1.5 m인 모습의 좌표를 주면 몸집에 맞게 옮긴다. */
  reachLocal(side: Side, x: number, y: number, z: number): void {
    const { build } = this.body;
    const size = build.scale * build.arm;
    this.aim(side, scratch.set((side === 'left' ? x : -x) * size, shoulderOf(build) + (y - REFERENCE_SHOULDER) * size, z * size));
  }

  /** 이번 프레임에 그쪽 발을 월드 좌표에 놓는다. 차 바닥에 발을 올릴 때 쓴다. */
  step(side: Side, target: Vector3): void {
    const reach = this.reaches[`leg-${side}`];
    reach.next.copy(target).sub(this.group.position).applyQuaternion(spin.copy(this.group.quaternion).invert());
    reach.wanted = true;
  }

  /**
   * 다른 사람과 잡은 손을 point(월드)에 놓는다. 두 사람이 같은 자리를 받으면 손이 맞닿는다.
   * 자리는 joinHands로 정하면 키가 다른 아이와 어른도 편안한 높이에서 잡는다.
   */
  holdHand(side: Side, point: Vector3): void {
    this.holding = side;
    this.reach(side, point);
  }

  /** 손을 편히 내렸을 때의 높이와 어깨 높이(m), 팔 길이(m) */
  get reachOf(): { rest: number; shoulder: number; arm: number } {
    const { build } = this.body;
    const shoulder = shoulderOf(build);
    const arm = armOf(build);
    return { rest: shoulder - arm * 0.82, shoulder, arm };
  }

  private aim(side: Side, local: Vector3): void {
    this.reaches[`arm-${side}`].next.copy(local);
    this.reaches[`arm-${side}`].wanted = true;
  }

  /** 점프한 높이만큼 몸을 띄우고, 떠 있는 동안 무릎을 접고 팔을 벌린다. group의 자리를 정한 다음에 부른다. 앉아 있으면 null이다. */
  lift(leap: Leap | null): void {
    const { group, shadow, reaches } = this;
    const { build } = this.body;
    const height = leap?.height ?? 0;
    group.position.y += height;
    // 그림자는 땅에 남아 있고, 높이 뜰수록 작아진다.
    shadow.position.y = 0.025 - height;
    const spot = build.scale * (1 - Math.min(0.35, height * 0.5));
    shadow.scale.set(0.92 * spot, 1, 0.68 * spot);
    const squash = (leap?.squash ?? 0) * 0.13;
    group.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    if (!leap?.flying) return;
    const size = build.scale * build.leg;
    reaches['leg-left'].next.set(0.1, 0.26, 0.15).multiplyScalar(size);
    reaches['leg-right'].next.set(-0.1, 0.22, -0.13).multiplyScalar(size);
    reaches['leg-left'].wanted = reaches['leg-right'].wanted = true;
    this.reachLocal('left', 0.46, 0.96, 0.12);
    this.reachLocal('right', 0.46, 0.96, 0.12);
  }

  /** 이번 프레임에 고개를 돌려 target을 바라본다. */
  lookAt(target: Vector3): void {
    this.look.goal.copy(target);
    this.look.wanted = true;
  }

  /** group의 위치를 정한 다음에 불러야 손과 고개가 정확한 자리를 향한다. */
  update(dt: number): void {
    this.owed += dt;
    if (++this.skipped < this.every) return;
    this.skipped = 0;
    this.animate(this.owed);
    this.owed = 0;
  }

  private animate(dt: number): void {
    this.time += dt;
    // 믹서는 값이 바뀐 뼈만 다시 쓴다. 손과 고개를 돌린 것이 쌓이지 않도록 먼저 되돌린다.
    for (const { bone, rotation } of this.rest) bone.quaternion.copy(rotation);
    this.mixer.update(dt);
    for (const { bone, rotation } of this.rest) rotation.copy(bone.quaternion);
    for (const side of sides) {
      const target = this.holding === side ? 1 : 0;
      this.holdWeight[side] += (target - this.holdWeight[side]) * (1 - Math.exp(-7 * dt));
      if (this.holdWeight[side] < 0.01) continue;
      for (const { bone, rotation } of this.holdPose[side]) bone.quaternion.slerp(rotation, this.holdWeight[side]);
    }
    this.turnHead(dt);
    for (const limb of limbs) this.stretch(limb, dt);
    this.updateFace(dt);
  }

  private stretch(limb: Limb, dt: number): void {
    const reach = this.reaches[limb];
    if (reach.wanted) reach.goal.lerp(reach.next, reach.weight < 0.02 ? 1 : 1 - Math.exp(-28 * dt));
    reach.weight += ((reach.wanted ? 1 : 0) - reach.weight) * (1 - Math.exp(-9 * dt));
    reach.wanted = false;
    if (reach.weight < 0.01) return;
    const { bones } = reach;
    if (!bones) return;
    pole.copy(limbPoles[limb]).applyQuaternion(this.group.quaternion);
    scratch.copy(reach.goal).applyQuaternion(this.group.quaternion).add(this.group.position);
    reachWith(bones[0], bones[1], bones[2], scratch, pole, Math.min(1, reach.weight));
  }

  private turnHead(dt: number): void {
    const { look } = this;
    const head = this.bones.get('head');
    if (!head) return;
    let yaw = 0;
    let pitch = 0;
    if (look.wanted) {
      scratch.copy(look.goal).sub(this.group.position);
      scratch.y -= this.eyeHeight;
      scratch.applyQuaternion(spin.copy(this.group.quaternion).invert());
      yaw = wrapAngle(Math.atan2(scratch.x, scratch.z));
      // 뒤쪽에 있는 것은 억지로 돌아보지 않는다.
      if (Math.abs(yaw) > 2.2) yaw = 0;
      else {
        yaw = Math.max(-LOOK_YAW, Math.min(LOOK_YAW, yaw));
        pitch = Math.max(-LOOK_PITCH, Math.min(LOOK_PITCH, Math.atan2(scratch.y, Math.hypot(scratch.x, scratch.z))));
      }
    }
    look.wanted = false;
    const ease = 1 - Math.exp(-5 * dt);
    look.yaw += (yaw - look.yaw) * ease;
    look.pitch += (pitch - look.pitch) * ease;
    if (Math.abs(look.yaw) + Math.abs(look.pitch) < 0.01 || !head.parent) return;
    // 캐릭터의 앞을 기준으로 좌우, 위아래로 돌린 뒤 뼈의 좌표로 바꾼다.
    spin.setFromAxisAngle(UP, look.yaw);
    tilt.setFromAxisAngle(scratch.set(1, 0, 0), -look.pitch);
    spin.multiply(tilt);
    turned.copy(this.group.quaternion).multiply(spin);
    spin.copy(this.group.quaternion).invert();
    turned.multiply(spin);
    head.parent.getWorldQuaternion(parentTurn);
    head.getWorldQuaternion(tilt).premultiply(turned);
    head.quaternion.copy(parentTurn.invert().multiply(tilt));
  }

  /** 가끔 눈을 깜빡이고, 손을 잡고 있거나 즐거운 동작을 할 때 웃는다. */
  private updateFace(dt: number): void {
    if (this.time > this.blinkAt + 0.16) this.blinkAt = this.time + 1.8 + Math.random() * 3.4;
    const closed = this.time > this.blinkAt ? Math.sin(((this.time - this.blinkAt) / 0.16) * Math.PI) : 0;
    const happy = this.glad || this.holding !== null || happyClips.has(this.base) || happyClips.has(this.once);
    this.smile += ((happy ? 1 : 0) - this.smile) * (1 - Math.exp(-6 * dt));
    this.body.face(Math.max(0, closed), this.smile);
  }
}

/** 나란히 선 두 사람이 손을 맞잡을 자리(월드)를 target에 쓴다. 아이는 손을 들고 어른은 팔을 내려서 만난다. */
export function joinHands(one: Avatar, other: Avatar, target: Vector3): Vector3 {
  const a = one.reachOf;
  const b = other.reachOf;
  const [tall, small] = a.shoulder > b.shoulder ? [a, b] : [b, a];
  // 어른의 팔이 닿는 가장 낮은 곳과, 아이의 어깨보다 조금 높은 곳 사이에서 만난다.
  const height = Math.max(tall.rest, Math.min((tall.rest + small.rest) / 2 + 0.06, small.shoulder + small.arm * 0.3));
  target.copy(one.group.position).add(other.group.position).multiplyScalar(0.5);
  target.y += height;
  return target;
}
