import { AnimationClip, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack, type Bone, type KeyframeTrack } from 'three';
import { reachWith } from '../arm';
import { floorHips, jointScales, type Build } from './build';

const FPS = 20;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** 한순간의 자세. 길이는 몸 전체의 배율을 곱하기 전의 미터이고, 각도는 라디안이다. 왼쪽이 +x, 앞이 +z이다. */
interface Pose {
  hips: [x: number, y: number, z: number];
  /** 앞으로 숙이는 각도: 골반, 허리, 가슴, 목, 머리 */
  bow: [number, number, number, number, number];
  /** 왼쪽으로 기울이는 각도: 골반, 가슴, 머리 */
  lean: [number, number, number];
  /** 왼손과 오른손의 자리와, 손목을 앞으로 꺾는 각도 */
  hands: [Vector3, Vector3];
  wrist: [number, number];
  /** 왼발과 오른발의 발목 자리, 발끝이 아래로 도는 각도, 바깥으로 도는 각도 */
  feet: [Vector3, Vector3];
  toe: [number, number];
  out: [number, number];
  /** 무릎과 팔꿈치가 향하는 쪽(왼쪽 기준) */
  knee: Vector3;
  elbow: Vector3;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (from: number, to: number, t: number): number => {
  const k = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const mirrored = ({ x, y, z }: Vector3): Vector3 => new Vector3(-x, y, z);

/** 뼈대 하나를 빌려서 자세를 취하게 하고, 그 순간의 회전을 받아 적어 동작을 만든다. */
class Poser {
  private readonly bones = new Map<string, Bone>();
  private readonly ankle: number;
  private readonly stand: number;
  private readonly footTurn: Quaternion;

  constructor(private readonly root: Bone, private readonly build: Build, private readonly clips: readonly AnimationClip[]) {
    root.traverse((node) => {
      if ((node as Bone).isBone) this.bones.set(node.name, node as Bone);
    });
    const scales = jointScales(build);
    for (const [name, bone] of this.bones) {
      const scale = scales[name.replace(/-[lr]$/, '') as keyof typeof scales];
      if (scale) bone.scale.setScalar(scale);
    }
    root.updateMatrixWorld(true);
    this.stand = this.at('hips').y;
    this.ankle = this.at('foot-l').y;
    this.footTurn = this.bone('foot-l').getWorldQuaternion(new Quaternion());
  }

  private bone(name: string): Bone {
    return this.bones.get(name) as Bone;
  }

  private at(name: string): Vector3 {
    return this.bone(name).getWorldPosition(new Vector3());
  }

  /** 서 있을 때의 엉덩이와 발목 높이 */
  get heights(): { hips: number; ankle: number } {
    return { hips: this.stand, ankle: this.ankle };
  }

  /** 원래 있던 동작의 한순간을 바탕에 깐다. 옷자락과 머리카락은 이 값을 그대로 쓴다. */
  private lay(name: string, time: number, amount = 1): void {
    const clip = this.clips.find((candidate) => candidate.name === name);
    for (const track of clip?.tracks ?? []) {
      const [bone, property] = track.name.split('.');
      const target = this.bones.get(bone);
      if (!target || property !== 'quaternion') continue;
      const value = (track as KeyframeTrack & { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant().evaluate(time);
      target.quaternion.slerp(new Quaternion(value[0], value[1], value[2], value[3]), amount);
    }
  }

  private take(pose: Pose, sitting: number): void {
    this.lay('idle', 0);
    if (sitting > 0) this.lay('sit', 0, sitting);
    const { leg } = this.build;
    const hips = this.bone('hips');
    hips.position.set(pose.hips[0] / leg, pose.hips[1] / leg, pose.hips[2] / leg);
    const turn = (name: string, forward: number, side = 0): void => {
      this.bone(name).quaternion.setFromAxisAngle(X, forward).multiply(new Quaternion().setFromAxisAngle(Z, -side));
    };
    turn('hips', pose.bow[0], pose.lean[0]);
    turn('spine', pose.bow[1]);
    turn('chest', pose.bow[2], pose.lean[1]);
    turn('neck', pose.bow[3]);
    turn('head', pose.bow[4], pose.lean[2]);
    this.root.updateMatrixWorld(true);
    for (const [i, side] of (['l', 'r'] as const).entries()) {
      const pole = i === 0 ? pose.knee : mirrored(pose.knee);
      reachWith(this.bone(`upper-leg-${side}`), this.bone(`lower-leg-${side}`), this.bone(`foot-${side}`), pose.feet[i], pole, 1);
      const foot = this.bone(`foot-${side}`);
      const world = new Quaternion().setFromAxisAngle(Y, (i === 0 ? 1 : -1) * pose.out[i]).multiply(new Quaternion().setFromAxisAngle(X, pose.toe[i])).multiply(this.footTurn);
      foot.quaternion.copy((foot.parent as Bone).getWorldQuaternion(new Quaternion()).invert().multiply(world));
      const bend = i === 0 ? pose.elbow : mirrored(pose.elbow);
      reachWith(this.bone(`upper-arm-${side}`), this.bone(`lower-arm-${side}`), this.bone(`hand-${side}`), pose.hands[i], bend, 1);
      const hand = this.bone(`hand-${side}`);
      const tip = new Quaternion().setFromAxisAngle(X, pose.wrist[i]);
      const base = hand.getWorldQuaternion(new Quaternion()).premultiply(tip);
      hand.quaternion.copy((hand.parent as Bone).getWorldQuaternion(new Quaternion()).invert().multiply(base));
      hand.updateWorldMatrix(false, true);
    }
  }

  record(name: string, seconds: number, at: (time: number) => { pose: Pose; sitting?: number }): AnimationClip {
    const frames = Math.round(seconds * FPS);
    const times = Float32Array.from({ length: frames + 1 }, (_, i) => (i / frames) * seconds);
    // 다른 동작에서 넘어올 때 남는 뼈가 없도록, 원래 동작이 움직이는 뼈를 모두 적는다.
    const names = [...new Set((this.clips.find((clip) => clip.name === 'idle')?.tracks ?? []).filter((track) => track.name.endsWith('.quaternion')).map((track) => track.name.split('.')[0]))];
    const turns = new Map(names.map((bone) => [bone, new Float32Array(times.length * 4)]));
    const moves = new Float32Array(times.length * 3);
    times.forEach((time, i) => {
      const { pose, sitting = 0 } = at(time);
      this.take(pose, sitting);
      for (const [bone, values] of turns) this.bone(bone).quaternion.toArray(values, i * 4);
      this.bone('hips').position.toArray(moves, i * 3);
    });
    const tracks: KeyframeTrack[] = [...turns].map(([bone, values]) => {
      // 부호가 뒤집힌 회전 사이를 먼 길로 돌지 않게 한다.
      for (let i = 4; i < values.length; i += 4) {
        const dot = values[i] * values[i - 4] + values[i + 1] * values[i - 3] + values[i + 2] * values[i - 2] + values[i + 3] * values[i - 1];
        if (dot < 0) for (let k = 0; k < 4; k++) values[i + k] *= -1;
      }
      return new QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
    });
    tracks.push(new VectorKeyframeTrack('hips.position', times, moves));
    return new AnimationClip(name, seconds, tracks);
  }
}

export type PoseName = 'bow' | 'dance' | 'sit-floor' | 'clap';

/**
 * 큰절(bow), 어깨춤(dance), 바닥에 앉기(sit-floor), 박수(clap)를 만드는 함수들.
 * 몸의 비율이 달라도 손과 발이 제자리에 닿도록 사람마다 따로 만들고, 처음 쓸 때 계산한다.
 */
export function createPoses(root: Bone, build: Build, clips: readonly AnimationClip[]): Record<PoseName, () => AnimationClip> {
  const poser = new Poser(root, build, clips);
  const { hips: H, ankle: A } = poser.heights;
  const { leg: L, torso: T, arm: R, head: K } = build;
  const size = build.base === 'a' ? 1 : 0.915;
  /** 어깨의 높이 */
  const S = H + 0.35 * size * T;
  const reach = R * size;
  const foot = 0.085 * T * size;
  const standing = (): Pose => ({
    hips: [0, H, 0], bow: [0, 0, 0, 0, 0], lean: [0, 0, 0],
    hands: [v(0.31 * T * size, S - 0.29 * reach, 0.05), v(-0.31 * T * size, S - 0.29 * reach, 0.05)], wrist: [0, 0],
    feet: [v(foot, A, -0.015), v(-foot, A, -0.015)], toe: [0, 0], out: [0.06, 0.06],
    knee: v(0.1, 0, 1), elbow: v(0.9, -0.6, -0.5),
  });

  const lady = build.base === 'b';
  const bow = () => poser.record('bow', 4.2, (t) => {
    const p = standing();
    /** 두 손을 모으는 정도, 무릎을 꿇은 정도, 몸을 숙인 정도 */
    const join = ease(0, 0.55, t) * (1 - ease(3.65, 4.15, t));
    const down = ease(0.6, 1.45, t) * (1 - ease(3.05, 3.85, t));
    const deep = ease(1.35, 2.0, t) * (1 - ease(2.65, 3.2, t));
    const first = ease(0.5, 1.3, t) * (1 - ease(3.15, 3.95, t));
    const low = 0.215 * L * size;
    p.hips = [0, mix(H, low, down) + 0.03 * deep * L, mix(0, -0.06, down) + 0.015 * deep];
    const lift = Math.sin(Math.PI * down) * 0.05 * L;
    p.feet = [v(foot, mix(A, 0.062, first) + lift, mix(-0.015, -0.12 * L, first)), v(-foot, mix(A, 0.062, down) + lift, mix(-0.015, -0.12 * L, down))];
    p.toe = [mix(0, 2.55, first), mix(0, 2.55, down)];
    p.knee = v(0.16, 0.05, 1);
    const settle = down * (1 - deep);
    if (lady) {
      // 두 손을 이마 앞에 모으고 앉아서 윗몸을 숙인다.
      p.bow = [0.62 * deep + 0.1 * settle, 0.28 * deep + 0.04 * join, 0.16 * deep, 0.12 * deep + 0.05 * join, 0.2 * deep + 0.1 * join];
      const tilt = p.bow[0] + p.bow[1] + p.bow[2];
      // 이마의 자리를 숙인 몸을 따라 돌린다.
      const up = 0.35 * size * T + (0.11 + 0.17 * K) * size, ahead = 0.3 * reach + 0.03;
      const top = v(0.047, p.hips[1] + up * Math.cos(tilt) - ahead * Math.sin(tilt), p.hips[2] + up * Math.sin(tilt) + ahead * Math.cos(tilt));
      top.y = Math.max(top.y, 0.075);
      const left = p.hands[0].clone().lerp(top, join);
      p.hands = [left, mirrored(left).setZ(left.z - 0.012 * join)];
      p.elbow = v(1, -0.15, 0.1);
      p.wrist = [-0.5 * join, -0.5 * join];
    } else {
      // 두 손을 바닥에 짚고 이마가 손등에 닿을 만큼 깊이 숙인다.
      p.bow = [1.0 * deep + 0.12 * settle, 0.3 * deep + 0.05 * join, 0.16 * deep, 0.02 * deep + 0.04 * join, -0.1 * deep + 0.1 * join];
      const chest = v(0.045, p.hips[1] + 0.2 * T, p.hips[2] + 0.23 * reach + 0.06);
      const floor = v(0.052, 0.062, p.hips[2] + 0.35 * T * 0.99 + 0.16 * reach);
      const left = p.hands[0].clone().lerp(chest, join).lerp(floor, ease(1.05, 1.75, t) * (1 - ease(2.8, 3.35, t)));
      p.hands = [left, mirrored(left).setZ(left.z - 0.01 * join)];
      p.elbow = v(1, 0.1, -0.35);
      p.wrist = [-0.7 * deep, -0.7 * deep];
    }
    return { pose: p, sitting: down * 0.75 };
  });

  const beat = 2.4;
  const dance = () => poser.record('dance', beat, (t) => {
    const p = standing();
    const a = (t / beat) * Math.PI * 2, sway = Math.sin(a), bounce = 0.5 - 0.5 * Math.cos(a * 4), wave = Math.sin(a * 2);
    p.hips = [0.035 * sway, H - 0.012 - 0.026 * bounce * L, 0];
    p.bow = [0.04, 0.02 + 0.05 * bounce, -0.03, -0.03, -0.04 + 0.05 * bounce];
    p.lean = [0.07 * sway, -0.03 * sway + 0.05 * wave, 0.13 * sway];
    // 팔을 벌리고 손목을 너울너울 번갈아 올린다.
    p.hands = [
      v((0.3 + 0.03 * wave) * reach + 0.12 + 0.03 * sway, S + (0.1 + 0.1 * wave) * reach + 0.02 * sway, 0.09 + 0.03 * Math.cos(a * 2)),
      v(-((0.3 - 0.03 * wave) * reach + 0.12) + 0.03 * sway, S + (0.1 - 0.1 * wave) * reach - 0.02 * sway, 0.09 - 0.03 * Math.cos(a * 2)),
    ];
    p.wrist = [0.35 * Math.cos(a * 2), -0.35 * Math.cos(a * 2)];
    p.elbow = v(0.5, -1, -0.3);
    p.feet = [v(foot + 0.012, A + 0.035 * L * Math.max(0, -sway) ** 2, -0.01), v(-foot - 0.012, A + 0.035 * L * Math.max(0, sway) ** 2, -0.01)];
    p.toe = [0.25 * Math.max(0, -sway) ** 2, 0.25 * Math.max(0, sway) ** 2];
    p.out = [0.2, 0.2];
    p.knee = v(0.3, 0, 1);
    return { pose: p };
  });

  const sitFloor = () => poser.record('sit-floor', 4, (t) => {
    const p = standing();
    const breath = Math.sin((t / 4) * Math.PI * 2);
    p.hips = [0, floorHips(build) + 0.0015 * breath, -0.05];
    p.bow = [-0.06, 0.05 + 0.012 * breath, 0.02, 0.02, -0.01 - 0.015 * breath];
    p.lean = [0, 0, 0.02 * Math.sin((t / 4) * Math.PI * 2 + 1)];
    // 두 발목을 앞에서 엇갈린다.
    p.feet = [v(-0.062 * T, 0.066, 0.165 * L), v(0.058 * T, 0.07, 0.235 * L)];
    p.toe = [0.35, 0.35];
    p.out = [-1.25, -1.25];
    p.knee = v(1, 0.12, 0.42);
    const knee = v(0.195 * T, 0.19, 0.115 * L);
    p.hands = [knee, mirrored(knee)];
    p.wrist = [0.25, 0.25];
    p.elbow = v(1, -0.25, -0.5);
    return { pose: p, sitting: 1 };
  });

  const clap = () => poser.record('clap', 1.1, (t) => {
    const p = standing();
    const a = (t / 1.1) * Math.PI * 2, open = Math.pow(0.5 - 0.5 * Math.cos(a * 2), 0.8), sway = Math.sin(a);
    p.hips = [0.012 * sway, H - 0.004 - 0.012 * open * L, 0];
    p.bow = [0.02, 0.03 + 0.02 * open, 0.02, 0, -0.03 + 0.04 * open];
    p.lean = [0.03 * sway, 0.02 * sway, 0.07 * sway];
    const left = v(mix(0.056, 0.15 * reach + 0.02, open), S - 0.055 * reach, 0.245 * reach + 0.035);
    p.hands = [left.clone().add(v(0.012 * sway, 0, 0)), mirrored(left).add(v(0.012 * sway, 0, 0))];
    p.elbow = v(1, -0.55, -0.4);
    return { pose: p };
  });

  return { bow, dance, 'sit-floor': sitFloor, clap };
}

/** 어르신은 허리가 조금 굽어 있다. 모든 동작에서 허리를 숙이고 그만큼 고개를 든다. */
export function stooped(clip: AnimationClip, angle: number): AnimationClip {
  const bend = new Quaternion().setFromAxisAngle(X, angle);
  const back = new Quaternion().setFromAxisAngle(X, -angle * 0.85);
  const q = new Quaternion();
  return new AnimationClip(clip.name, clip.duration, clip.tracks.map((track) => {
    const add = track.name === 'spine.quaternion' ? bend : track.name === 'neck.quaternion' ? back : null;
    if (!add) return track;
    const copy = track.clone();
    for (let i = 0; i < copy.values.length; i += 4) q.fromArray(copy.values, i).multiply(add).toArray(copy.values, i);
    return copy;
  }));
}
