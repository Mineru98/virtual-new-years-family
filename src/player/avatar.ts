import {
  AnimationMixer,
  Bone,
  Group,
  LoopOnce,
  Mesh,
  Quaternion,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MOVING_LAYER } from '../core/engine';
import { createContactShadow } from '../game/contact-shadow';
import { reachWith } from './arm';
import { wrapAngle } from './motion';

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
] as const;

export type ClipName = (typeof clipNames)[number];

export type Side = 'left' | 'right';

/** 이동 속도 1배로 재생할 때의 속도(m/s) */
const clipSpeed: Partial<Record<ClipName, number>> = { walk: 1.5, run: 3.6, roll: 1, skate: 4 };

const FADE = 0.22;

/** 웃는 얼굴로 하는 동작 */
const happyClips = new Set<ClipName | null>(['heart-left', 'heart-right', 'wave', 'cheer']);

/** 고개가 돌아가는 한계(라디안) */
const LOOK_YAW = 1.05;
const LOOK_PITCH = 0.55;

const UP = new Vector3(0, 1, 0);
const scratch = new Vector3();
const pole = new Vector3();
const spin = new Quaternion();
const tilt = new Quaternion();
const parentTurn = new Quaternion();
const turned = new Quaternion();

type Limb = 'arm-left' | 'arm-right' | 'leg-left' | 'leg-right';

const limbBones: Record<Limb, [string, string, string]> = {
  'arm-left': ['upper-arm-l', 'lower-arm-l', 'hand-l'],
  'arm-right': ['upper-arm-r', 'lower-arm-r', 'hand-r'],
  'leg-left': ['upper-leg-l', 'lower-leg-l', 'foot-l'],
  'leg-right': ['upper-leg-r', 'lower-leg-r', 'foot-r'],
};

/** 팔꿈치는 바깥쪽 아래, 무릎은 앞쪽 위를 향한다. */
const limbPoles: Record<Limb, [number, number, number]> = {
  'arm-left': [0.7, -1, -0.35],
  'arm-right': [-0.7, -1, -0.35],
  'leg-left': [0.12, 1, 0.8],
  'leg-right': [-0.12, 1, 0.8],
};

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

/** 캐릭터 모델 하나와 그 동작을 관리한다. */
export class Avatar {
  readonly group = new Group();
  readonly shadow: Mesh;
  /** 손을 잡고 있는 쪽 */
  holding: Side | null = null;
  /** true이면 계속 웃는다. */
  glad = false;

  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<ClipName, AnimationAction>();
  private readonly holdPose: Record<Side, Map<Bone, Quaternion>> = { left: new Map(), right: new Map() };
  private readonly holdWeight: Record<Side, number> = { left: 0, right: 0 };
  private readonly bones = new Map<string, Object3D>();
  /** 동작 위에 덧칠하는 뼈들의 원래 회전 */
  private readonly rest = new Map<Object3D, Quaternion>();
  private readonly face: Mesh[] = [];
  private readonly reaches = Object.fromEntries((Object.keys(limbBones) as Limb[]).map((limb) => [limb, { goal: new Vector3(), next: new Vector3(), wanted: false, weight: 0, bones: null }])) as Record<Limb, Reach>;
  private readonly look = { goal: new Vector3(), wanted: false, yaw: 0, pitch: 0 };
  private base: ClipName = 'idle';
  private once: ClipName | null = null;
  private blinkAt = 2;
  private smile = 0;
  private time = 0;
  private headless = false;

  constructor(gltf: Pick<GLTF, 'scene' | 'animations'>) {
    this.shadow = createContactShadow(0.92, 0.68);
    this.group.add(gltf.scene, this.shadow);
    this.mixer = new AnimationMixer(gltf.scene);
    this.group.traverse((node) => node.layers.set(MOVING_LAYER));
    gltf.scene.traverse((node) => {
      if (node instanceof Bone || node.name.startsWith('hand-')) this.bones.set(node.name, node);
      if (!(node instanceof Mesh)) return;
      node.frustumCulled = false;
      node.castShadow = true;
      if (node.morphTargetDictionary) this.face.push(node);
    });
    for (const [name, bone] of this.bones) if (/^(head|shoulder|upper-|lower-|hand|foot)/.test(name)) this.rest.set(bone, bone.quaternion.clone());
    for (const limb of Object.keys(limbBones) as Limb[]) {
      const [upper, lower, end] = limbBones[limb].map((name) => this.bones.get(name));
      if (upper && lower && end) this.reaches[limb].bones = [upper, lower, end];
    }
    for (const clip of gltf.animations) this.register(clip);
    this.mixer.addEventListener('finished', () => this.finishOnce());
    this.actions.get('idle')?.play();
  }

  private register(clip: AnimationClip): void {
    if (clip.name === 'hold-left' || clip.name === 'hold-right') {
      this.readHoldPose(clip, clip.name === 'hold-left' ? 'left' : 'right');
      return;
    }
    const name = clipNames.find((candidate) => candidate === clip.name);
    if (!name) return;
    const action = this.mixer.clipAction(clip);
    if (clipNames.indexOf(name) >= clipNames.indexOf('wave')) {
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    this.actions.set(name, action);
  }

  /** 손잡기 자세에서 그쪽 팔의 회전만 가져온다. */
  private readHoldPose(clip: AnimationClip, side: Side): void {
    const suffix = side === 'left' ? '-l' : '-r';
    for (const track of clip.tracks) {
      const match = /^(.+)\.quaternion$/.exec(track.name);
      const bone = match ? this.bones.get(match[1]) : undefined;
      if (bone instanceof Bone && bone.name.endsWith(suffix) && /arm|hand|shoulder/.test(bone.name)) {
        this.holdPose[side].set(bone, new Quaternion().fromArray(track.values as unknown as number[], 0));
      }
    }
  }

  get clip(): ClipName {
    return this.base;
  }

  /** 반복 동작을 바꾼다. speed는 이동 속도(m/s)이며 걸음 속도를 맞추는 데 사용한다. */
  setBase(name: ClipName, speed = 0): void {
    const action = this.actions.get(name);
    const natural = clipSpeed[name];
    if (action) action.timeScale = natural && speed > 0 ? Math.max(0.55, Math.min(1.7, speed / natural)) : 1;
    if (name === this.base) return;
    const previous = this.actions.get(this.base);
    this.base = name;
    if (this.once) return;
    this.swap(previous, action, FADE);
  }

  /** 한 번 재생하고 원래 동작으로 돌아간다. */
  playOnce(name: ClipName): void {
    const action = this.actions.get(name);
    if (!action) return;
    const previous = this.actions.get(this.once ?? this.base);
    this.once = name;
    action.reset();
    this.swap(previous === action ? undefined : previous, action, 0.12);
  }

  private finishOnce(): void {
    if (!this.once) return;
    const done = this.actions.get(this.once);
    this.once = null;
    this.swap(done, this.actions.get(this.base), FADE);
  }

  private swap(from: AnimationAction | undefined, to: AnimationAction | undefined, seconds: number): void {
    if (!to) return;
    to.enabled = true;
    to.setEffectiveWeight(1);
    if (!to.isRunning()) to.play();
    if (from && from !== to) to.crossFadeFrom(from, seconds, false);
  }

  /** 차 안에서 내 눈으로 볼 때 머리가 화면을 가리지 않게 한다. */
  hideHead(hidden: boolean): void {
    this.headless = hidden;
    if (!hidden) this.bones.get('head')?.scale.setScalar(1);
  }

  attach(object: Object3D, side: Side): void {
    (this.bones.get(side === 'left' ? 'hand-l' : 'hand-r') ?? this.group).add(object);
  }

  /** 손에 든 막대(+Y로 뻗은 물건)가 손목의 회전과 관계없이 앞쪽을 향하게 한다. lift는 위로 드는 각도이다. */
  pointForward(held: Object3D, lift: number): void {
    if (!held.parent) return;
    held.parent.getWorldQuaternion(parentTurn).invert();
    tilt.setFromAxisAngle(scratch.set(1, 0, 0), Math.PI / 2 - lift);
    held.quaternion.copy(parentTurn).multiply(this.group.quaternion).multiply(tilt);
  }

  handPosition(side: Side, target: Vector3): Vector3 {
    const bone = this.bones.get(side === 'left' ? 'hand-l' : 'hand-r');
    if (bone) return bone.getWorldPosition(target);
    return target.set(side === 'left' ? 0.36 : -0.36, 0.75, 0.1).applyMatrix4(this.group.matrixWorld);
  }

  /** 이번 프레임에 그쪽 손을 월드 좌표로 뻗는다. 계속 뻗으려면 매 프레임 불러야 하고, 부르지 않으면 팔이 천천히 돌아온다. */
  reach(side: Side, target: Vector3): void {
    this.aim(side, scratch.copy(target).sub(this.group.position).applyQuaternion(spin.copy(this.group.quaternion).invert()));
  }

  /** 캐릭터를 기준으로 한 좌표(왼쪽 +x, 위 +y, 앞 +z)로 손을 뻗는다. */
  reachLocal(side: Side, x: number, y: number, z: number): void {
    this.aim(side, scratch.set(side === 'left' ? x : -x, y, z));
  }

  /** 이번 프레임에 그쪽 발을 월드 좌표에 놓는다. 차 바닥에 발을 올릴 때 쓴다. */
  step(side: Side, target: Vector3): void {
    const { next } = this.reaches[`leg-${side}`];
    next.copy(target).sub(this.group.position).applyQuaternion(spin.copy(this.group.quaternion).invert());
    this.reaches[`leg-${side}`].wanted = true;
  }

  private aim(side: Side, local: Vector3): void {
    this.reaches[`arm-${side}`].next.copy(local);
    this.reaches[`arm-${side}`].wanted = true;
  }

  /** 이번 프레임에 고개를 돌려 target을 바라본다. */
  lookAt(target: Vector3): void {
    this.look.goal.copy(target);
    this.look.wanted = true;
  }

  /** group의 위치를 정한 다음에 불러야 손과 고개가 정확한 자리를 향한다. */
  update(dt: number): void {
    this.time += dt;
    // 믹서는 값이 바뀐 뼈만 다시 쓴다. 손과 고개를 돌린 것이 쌓이지 않도록 먼저 되돌린다.
    for (const [bone, rotation] of this.rest) bone.quaternion.copy(rotation);
    this.mixer.update(dt);
    for (const [bone, rotation] of this.rest) rotation.copy(bone.quaternion);
    for (const side of ['left', 'right'] as const) {
      const target = this.holding === side ? 1 : 0;
      this.holdWeight[side] += (target - this.holdWeight[side]) * (1 - Math.exp(-7 * dt));
      if (this.holdWeight[side] < 0.01) continue;
      for (const [bone, rotation] of this.holdPose[side]) bone.quaternion.slerp(rotation, this.holdWeight[side]);
    }
    this.turnHead(dt);
    if (this.headless) this.bones.get('head')?.scale.setScalar(0.001);
    this.stretch('arm-left', dt);
    this.stretch('arm-right', dt);
    this.stretch('leg-left', dt);
    this.stretch('leg-right', dt);
    this.blink();
    this.updateSmile(dt);
  }

  private stretch(limb: Limb, dt: number): void {
    const reach = this.reaches[limb];
    if (reach.wanted) reach.goal.lerp(reach.next, reach.weight < 0.02 ? 1 : 1 - Math.exp(-28 * dt));
    reach.weight += ((reach.wanted ? 1 : 0) - reach.weight) * (1 - Math.exp(-9 * dt));
    reach.wanted = false;
    if (reach.weight < 0.01) return;
    const { bones } = reach;
    if (!bones) return;
    pole.set(...limbPoles[limb]).applyQuaternion(this.group.quaternion);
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
      head.updateWorldMatrix(true, false);
      scratch.copy(look.goal).sub(this.group.position);
      scratch.y -= 1.15;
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

  private blink(): void {
    if (this.time > this.blinkAt + 0.16) this.blinkAt = this.time + 1.8 + Math.random() * 3.4;
    const closed = this.time > this.blinkAt ? Math.sin(((this.time - this.blinkAt) / 0.16) * Math.PI) : 0;
    this.setFace('blink', Math.max(0, closed));
  }

  /** 손을 잡고 있거나 즐거운 동작을 할 때 웃는다. */
  private updateSmile(dt: number): void {
    const happy = this.glad || this.holding !== null || happyClips.has(this.base) || happyClips.has(this.once);
    this.smile += ((happy ? 1 : 0) - this.smile) * (1 - Math.exp(-6 * dt));
    this.setFace('smile', this.smile);
  }

  private setFace(name: 'blink' | 'smile', value: number): void {
    for (const mesh of this.face) {
      const index = mesh.morphTargetDictionary?.[name];
      if (index !== undefined && mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = value;
    }
  }
}
