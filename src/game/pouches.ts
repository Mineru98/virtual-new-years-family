import { InstancedMesh, Object3D, Vector3 } from 'three';
import type { Shared } from '../net/messages';
import { POUCHES } from '../net/validate';
import { pouchReader } from '../ui/sheets';
import type { ParticleOptions, WorldApi } from '../world/api';
import { map } from '../world/layout';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';
import type { FireworkShow } from './firework-show';
import { createProp, mainMesh, setMoving } from './props';
import { twinkle } from './twinkle';

const REACH = 2.2;
/** 이보다 멀리 있는 복주머니는 그리지 않는다(m). */
const SEEN = 130;
/** 복주머니에서 이 거리 안에 있는 사람이 찾은 사람이다(m). */
const FINDER = 4;

/** 십이지 순서대로 넣어 둔 새해 인사. 모두 이 앱을 위해 새로 쓴 글이다. */
export const pouchNotes: readonly { animal: string; text: string }[] = [
  { animal: '쥐', text: '작은 것도 함께 나누면 커져요. 맛있는 건 온 가족이 둘러앉아 나눠 먹어요.' },
  { animal: '소', text: '서두르지 않아도 괜찮아요. 천천히, 꾸준히 걸으면 어느새 멀리 와 있을 거예요.' },
  { animal: '호랑이', text: '겁나는 날에는 가족의 이름을 불러요. 함께라면 호랑이보다 씩씩해요.' },
  { animal: '토끼', text: '귀를 쫑긋 세우고 들어 줄게요. 올해는 서로의 이야기를 더 많이 들어요.' },
  { animal: '용', text: '오래 미뤄 둔 꿈 하나를 꺼내 봐요. 온 가족이 제일 크게 응원할게요.' },
  { animal: '뱀', text: '묵은 걱정은 허물처럼 벗어 두고, 가벼운 마음으로 새해를 맞아요.' },
  { animal: '말', text: '떠나고 싶은 날에는 다 함께 떠나요. 길을 헤매도 웃을 일이 더 많을 거예요.' },
  { animal: '양', text: '올해는 양의 해예요. 포근한 말을 아끼지 않고 고마워, 보고 싶었어를 자주 말해요.' },
  { animal: '원숭이', text: '하루에 한 번은 꼭 가족을 웃겨 주기. 웃음소리가 끊이지 않는 집이 될 거예요.' },
  { animal: '닭', text: '새벽을 가장 먼저 여는 부지런한 한 해. 매일이 첫 해처럼 새로울 거예요.' },
  { animal: '개', text: '집에서 기다려 주는 가족이 있다는 건 큰 복이에요. 돌아오면 꼭 안아 줘요.' },
  { animal: '돼지', text: '복은 두 배로, 웃음은 세 배로. 올해 우리 가족에게 올 좋은 일을 미리 축하해요.' },
];

export const countFound = (mask: number): number => {
  let count = 0;
  for (let i = 0; i < POUCHES; i++) count += (mask >> i) & 1;
  return count;
};

/** 물속이나 장애물 안에 놓인 복주머니를 걸어서 갈 수 있는 가장 가까운 땅으로 옮긴다. 모든 화면의 지형이 같으므로 결과도 같다. */
export function settlePouches({ pouches, terrain }: Pick<WorldApi, 'pouches' | 'terrain'>): void {
  const probe = new Vector3();
  const free = (x: number, z: number): boolean => {
    probe.set(x, 0, z);
    return terrain.heightAt(x, z) > 0.2 && !terrain.resolve(probe, 0.5);
  };
  for (const at of pouches) {
    const { x, z } = at;
    search: for (let reach = 0; reach < 40; reach += 1.5) {
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        at.x = x + Math.cos(angle) * reach;
        at.z = z + Math.sin(angle) * reach;
        if (free(at.x, at.z)) break search;
      }
    }
    at.y = terrain.heightAt(at.x, at.z);
  }
}

/** 곳곳에 숨어 있는 복주머니 12개. 한 사람이 찾으면 가족 모두가 찾은 것이 된다. */
export class Pouches implements Activity {
  private readonly mesh: InstancedMesh;
  private readonly helper = new Object3D();
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly glint: ParticleOptions;
  private readonly sky = new Vector3();
  private mask: number;
  private nearest = -1;
  private sinceGlint = 0;
  /** 방금 내가 연 복주머니 */
  private mineAt = -1;

  constructor(
    private readonly stage: Stage,
    private readonly show: FireworkShow,
  ) {
    const { world, sync } = stage;
    settlePouches(world);
    const source = mainMesh(createProp(world, 'lucky-pouch'));
    if (!source) throw new Error('복주머니 모양을 만들지 못했습니다');
    this.mesh = new InstancedMesh(source.geometry, source.material, POUCHES);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    setMoving(this.mesh);
    world.group.add(this.mesh);
    this.mask = sync.shared.pouches;
    this.prompt = { label: '복주머니 열기', at: new Vector3(), distance: 0, act: () => this.open() };
    this.found = [this.prompt];
    this.glint = { at: new Vector3(), velocity: new Vector3(0, 0.5, 0), spread: 0.28, color: '#ffd277', size: 0.05, life: 1.3, gravity: -0.1, count: 1, glow: true };
  }

  get count(): number {
    return countFound(this.mask);
  }

  isFound(index: number): boolean {
    return ((this.mask >> index) & 1) === 1;
  }

  prompts(player: Vector3): Prompt[] {
    this.nearest = -1;
    let least = REACH;
    this.stage.world.pouches.forEach((at, i) => {
      if (this.isFound(i)) return;
      const distance = flatDistance(player, at);
      if (distance >= least) return;
      least = distance;
      this.nearest = i;
    });
    if (this.nearest < 0) return [];
    const at = this.stage.world.pouches[this.nearest];
    this.prompt.at.copy(at).setY(at.y + 0.95);
    // 다른 놀거리와 겹치면 복주머니를 먼저 보여 준다.
    this.prompt.distance = least - 1.5;
    return this.found;
  }

  private open(): void {
    const { stage, nearest } = this;
    if (nearest < 0 || this.isFound(nearest)) return;
    stage.me.playOnce('reach');
    stage.sound.sparkle();
    this.mineAt = nearest;
    stage.sync.update({ pouches: stage.sync.shared.pouches | (1 << nearest) });
    this.read(nearest);
  }

  /** 찾은 복주머니의 글을 다시 읽는다. */
  read(index: number): void {
    this.stage.open((close) => pouchReader(pouchNotes[index].animal, pouchNotes[index].text, this.count, close));
  }

  onShared({ pouches }: Shared, first: boolean): void {
    if (pouches === this.mask) return;
    const added = pouches & ~this.mask;
    this.mask = pouches;
    if (first) return;
    const { stage } = this;
    const count = countFound(pouches);
    const index = Math.log2(added & -added);
    const at = stage.world.pouches[index];
    if (at) twinkle(stage.world, at, 0.6);
    if (count === POUCHES) {
      this.celebrate();
      return;
    }
    const finder = at && index !== this.mineAt ? stage.nearest(at, FINDER) : null;
    this.mineAt = -1;
    stage.say(`${finder ? `${finder.name} 님이 ` : ''}${pouchNotes[index]?.animal ?? ''}띠 복주머니를 찾았어요. ${count} / ${POUCHES}`);
  }

  /** 열두 개를 모두 찾으면 금빛 불꽃이 바다 위로 이어진다. */
  private celebrate(): void {
    this.stage.say('복주머니 열두 개를 모두 찾았어요. 우리 가족의 새해 복이 가득 찼어요!');
    this.stage.sound.sparkle();
    this.stage.sound.applause(0.5);
    const { stage } = map;
    for (let i = 0; i < 9; i++) {
      this.sky.set(stage.x - 40 + ((i * 31) % 40), 62 + ((i * 17) % 34), stage.z + (i - 4) * 19);
      this.show.launch(i % 4 === 3 ? 'ring' : i % 2 ? 'willow' : 'chrysanthemum', this.sky, 1200 + i, true, 1.2 + i * 0.75);
    }
  }

  update(dt: number, time: number): void {
    const { world, motion } = this.stage;
    let nearIndex = -1;
    let near = 45;
    let count = 0;
    const eye = this.stage.engine.camera.position;
    world.pouches.forEach((at, i) => {
      if (this.isFound(i) || at.distanceTo(eye) > SEEN) return;
      const { helper } = this;
      helper.position.set(at.x, at.y + 0.18 + Math.sin(time * 1.8 + i) * 0.05, at.z);
      helper.rotation.y = time * 0.7 + i;
      helper.scale.setScalar(1.15);
      helper.updateMatrix();
      this.mesh.setMatrixAt(count++, helper.matrix);
      const distance = flatDistance(motion.position, at);
      if (distance > near) return;
      near = distance;
      nearIndex = i;
    });
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.sinceGlint += dt;
    if (nearIndex < 0 || this.sinceGlint < 0.14) return;
    this.sinceGlint = 0;
    const at = world.pouches[nearIndex];
    this.glint.at.set(at.x + (Math.random() - 0.5) * 0.5, at.y + 0.25, at.z + (Math.random() - 0.5) * 0.5);
    world.particles.emit(this.glint);
  }
}
