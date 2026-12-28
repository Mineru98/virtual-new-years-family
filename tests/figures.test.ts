import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { AnimationClip, AnimationMixer, Bone, Group, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { clipNames, joinHands, puppetMaker } from '../src/player/avatar';
import { figureIds, type FigureId } from '../src/player/family';
import { builds, jointScales, seatHeightOf, type Base } from '../src/player/figures/build';
import { createPoses, stooped, type PoseName } from '../src/player/figures/poses';

interface Rig {
  root: Bone;
  clips: AnimationClip[];
}

/** 캐릭터 GLB에서 뼈대와 동작만 꺼낸다. 텍스처가 필요 없어서 화면 없이도 된다. */
async function readRig(base: Base): Promise<Rig> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(`public/models/character-${base}.glb`);
  const bones = new Map(doc.getRoot().listNodes().map((node) => {
    const bone = new Bone();
    bone.name = node.getName();
    bone.position.fromArray(node.getTranslation());
    bone.quaternion.fromArray(node.getRotation());
    return [node, bone];
  }));
  for (const [node, bone] of bones) for (const child of node.listChildren()) bone.add(bones.get(child) as Bone);
  const clips = doc.getRoot().listAnimations().map((animation) => new AnimationClip(animation.getName(), -1, animation.listChannels().map((channel) => {
    const sampler = channel.getSampler();
    const times = Float32Array.from(sampler?.getInput()?.getArray() ?? []);
    const output = sampler?.getOutput();
    const size = output?.getElementSize() ?? 0;
    const values = new Float32Array(times.length * size);
    for (let i = 0; i < times.length; i++) values.set(output?.getElement(i, []) ?? [], i * size);
    const name = channel.getTargetNode()?.getName();
    return channel.getTargetPath() === 'rotation' ? new QuaternionKeyframeTrack(`${name}.quaternion`, times, values) : new VectorKeyframeTrack(`${name}.position`, times, values);
  })));
  return { root: [...bones.values()].find((bone) => bone.name === 'root') as Bone, clips };
}

const rigs = {} as Record<Base, Rig>;
beforeAll(async () => {
  [rigs.a, rigs.b] = await Promise.all([readRig('a'), readRig('b')]);
});

/** 그 모습의 뼈대로 동작을 틀고, 시각마다 뼈의 자리(키를 곱한 m)를 돌려준다. */
function play(figure: FigureId, name: PoseName | 'walk') {
  const build = builds[figure];
  const { root, clips } = rigs[build.base];
  const body = root.clone();
  const scales = jointScales(build);
  body.traverse((node) => {
    const scale = scales[node.name.replace(/-[lr]$/, '') as keyof typeof scales];
    if (scale) node.scale.setScalar(scale);
  });
  const scene = new Group().add(body);
  scene.scale.setScalar(build.scale);
  const poses = createPoses(root.clone(), build, clips);
  let clip = name === 'walk' ? (clips.find((candidate) => candidate.name === 'walk') as AnimationClip) : poses[name]();
  if (build.stoop) clip = stooped(clip, build.stoop);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  return {
    clip,
    at(time: number, bone: string): Vector3 {
      mixer.setTime(Math.min(time, clip.duration - 1e-4));
      scene.updateMatrixWorld(true);
      return (scene.getObjectByName(bone) as Bone).getWorldPosition(new Vector3());
    },
  };
}

describe('여덟 식구의 몸', () => {
  it('정한 키가 되도록 크기를 맞춘다', () => {
    for (const id of figureIds) {
      const { base, height, crown, leg, torso, head, scale } = builds[id];
      const bones = base === 'a' ? [0.47, 0.46] : [0.43, 0.42];
      expect(scale * (bones[0] * leg + bones[1] * torso + crown * head)).toBeCloseTo(height, 5);
    }
    expect(builds.son.height).toBeLessThan(builds.grandma.height);
    expect(builds.dad.height).toBeGreaterThan(builds.uncle.height);
  });

  it('바닥에 앉을 때와 의자에 앉을 때 앉는 높이가 다르다', () => {
    const avatar = puppetMaker().make('daughter', 3);
    avatar.setBase('sit');
    expect(avatar.seatHeight).toBeCloseTo(seatHeightOf(builds.daughter, false));
    const seated = avatar.eyeHeight;
    expect(seated).toBeLessThan(avatar.height);
    avatar.setBase('sit-floor');
    expect(avatar.seatHeight).toBeLessThan(0.03);
    expect(avatar.eyeHeight).toBeLessThan(seated - 0.1);
  });

  it('모델이 없어도 옷을 갈아입고, 움직이고, 사라진다', () => {
    const avatar = puppetMaker().make('grandpa', 0);
    avatar.dress('son', 5);
    expect([avatar.figure, avatar.tint, avatar.height]).toEqual(['son', 5, builds.son.height]);
    for (const clip of clipNames) avatar.setBase(clip, 1.2);
    avatar.playOnce('bow');
    avatar.reachLocal('left', 0.2, 1, 0.3);
    avatar.lookAt(new Vector3(1, 1, 1));
    avatar.lod(50);
    avatar.update(0.016);
    avatar.dispose();
  });

  it('아빠와 딸은 딸의 손이 닿는 높이에서 손을 잡는다', () => {
    const maker = puppetMaker();
    const dad = maker.make('dad', 1);
    const daughter = maker.make('daughter', 2);
    daughter.group.position.set(0.7, 0, 0);
    const point = joinHands(dad, daughter, new Vector3());
    expect(point.x).toBeCloseTo(0.35);
    for (const avatar of [dad, daughter]) {
      const { shoulder, arm } = avatar.reachOf;
      expect(Math.abs(point.y - shoulder)).toBeLessThan(arm);
    }
  });
});

describe('새로 만든 동작', () => {
  it('어느 동작에서도 발목이 땅 아래로 내려가지 않는다', () => {
    for (const id of figureIds) for (const name of ['bow', 'dance', 'sit-floor', 'clap'] as const) {
      const motion = play(id, name);
      for (let t = 0; t <= motion.clip.duration; t += 0.2) for (const foot of ['foot-l', 'foot-r']) expect(motion.at(t, foot).y, `${id} ${name} ${t.toFixed(1)}`).toBeGreaterThan(0.025);
    }
  }, 60_000);

  it('걸을 때 다리가 짧은 아이의 발도 땅에 닿는다', () => {
    for (const id of ['son', 'dad'] as const) {
      const motion = play(id, 'walk');
      const lowest = Math.min(...Array.from({ length: 20 }, (_, i) => motion.at(i / 20, 'foot-l').y));
      expect(lowest).toBeGreaterThan(0.03);
      expect(lowest).toBeLessThan(0.1);
    }
  });

  it('큰절은 서서 시작해 두 손을 모으고 낮게 숙인 뒤 다시 선다', () => {
    for (const id of figureIds) {
      const motion = play(id, 'bow');
      const standing = motion.at(0, 'hips').y;
      expect(motion.at(2.3, 'hips').y).toBeLessThan(standing * 0.7);
      expect(motion.at(2.3, 'head').y).toBeLessThan(motion.at(0, 'head').y * 0.62);
      expect(motion.at(2.3, 'hand-l').distanceTo(motion.at(2.3, 'hand-r'))).toBeLessThan(0.18);
      expect(motion.at(4.2, 'hips').y).toBeCloseTo(standing, 2);
    }
    // 남자는 바닥을 짚는다.
    expect(play('dad', 'bow').at(2.3, 'hand-l').y).toBeLessThan(0.12);
  });

  it('바닥에 앉으면 엉덩이가 땅에 닿고, 되풀이하는 동작은 끝과 처음이 이어진다', () => {
    for (const id of figureIds) {
      expect(play(id, 'sit-floor').at(0, 'hips').y).toBeLessThan(0.16);
      for (const name of ['dance', 'sit-floor', 'clap'] as const) {
        const motion = play(id, name);
        for (const bone of ['hips', 'hand-l', 'foot-r']) expect(motion.at(0, bone).distanceTo(motion.at(motion.clip.duration, bone)), `${id} ${name} ${bone}`).toBeLessThan(0.01);
      }
    }
  });
});
