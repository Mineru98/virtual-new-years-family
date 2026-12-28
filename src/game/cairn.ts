import { InstancedMesh, Object3D, Vector3 } from 'three';
import type { Shared, Stone } from '../net/messages';
import { STONES } from '../net/validate';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';
import { createProp, mainMesh, setMoving } from './props';
import { seeded } from './random';

const REACH = 2.3;
/** 돌이 떨어지기 시작하는 높이(m) */
const DROP = 0.5;
const SETTLE_SECONDS = 1.5;

/** 아래에서 i번째 돌의 반지름과 두께(m). 위로 갈수록 작아진다. */
const radiusAt = (i: number): number => 0.36 * 0.86 ** i + 0.045;
const heightAt = (i: number): number => radiusAt(i) * (0.62 + ((i * 7) % 5) * 0.05);

/** 소원을 담아 돌을 하나씩 올린다. 둘이 함께 있으면 번갈아 쌓는다. */
export class Cairn implements Activity {
  private readonly mesh: InstancedMesh;
  private readonly base: number;
  private readonly helper = new Object3D();
  private readonly at: Vector3;
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private stones: Stone[] = [];
  /** 마지막 돌을 올린 뒤 지난 시간 */
  private age = 100;
  private lastByMe = false;
  private round = 0;
  /** 돌 모양의 크기를 1로 맞추는 비율 */
  private readonly unit = new Vector3(1, 1, 1);
  private readonly bottom: number;

  constructor(private readonly stage: Stage) {
    const { world } = stage;
    this.at = world.spots.cairn;
    this.base = this.at.y;
    const source = mainMesh(createProp(world, 'stone'));
    if (!source) throw new Error('돌 모양을 만들지 못했습니다');
    source.geometry.computeBoundingBox();
    const box = source.geometry.boundingBox;
    const size = box ? box.getSize(new Vector3()) : new Vector3(0.4, 0.17, 0.34);
    this.unit.set(2 / size.x, 1 / size.y, 2 / size.z);
    this.bottom = box?.min.y ?? 0;
    this.mesh = new InstancedMesh(source.geometry, source.material, STONES);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    setMoving(this.mesh);
    world.group.add(this.mesh);
    world.terrain.add({ type: 'circle', x: this.at.x, z: this.at.z, r: 0.42 });
    this.prompt = { label: '', at: this.at.clone().setY(this.at.y + 1.2), distance: 0, act: () => this.act() };
    this.found = [this.prompt];
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.at);
    if (this.prompt.distance > REACH || this.age < 1.2) return [];
    this.prompt.label = this.stones.length >= STONES ? '새 돌탑 쌓기' : this.stones.length === 0 ? '첫 번째 돌 놓기' : '돌 올리기';
    return this.found;
  }

  private act(): void {
    const { sync, me, partner, partnerName, say } = this.stage;
    const { round, stones } = sync.shared.cairn;
    if (stones.length >= STONES) {
      sync.update({ cairn: { round: round + 1, stones: [] } });
      say('새 돌탑을 시작해요.');
      return;
    }
    if (this.lastByMe && partner && flatDistance(partner.position, this.at) < 5) {
      say(`이번에는 ${partnerName} 님 차례예요.`);
      return;
    }
    me.playOnce('reach');
    const random = seeded(Date.now());
    const wobble = 0.05 * radiusAt(stones.length) * 2;
    // 0을 더해서 -0이 되지 않게 한다. JSON으로 보내면 0이 되어 두 화면의 값이 달라진다.
    const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
    const stone: Stone = [Math.floor(random() * 5), round3((random() - 0.5) * 2 * wobble), round3((random() - 0.5) * 2 * wobble), round3(random() * 6.28)];
    sync.update({ cairn: { round, stones: [...stones, stone] } });
    // update가 onShared를 바로 부르므로, 내가 올렸다는 표시는 그다음에 남긴다.
    this.lastByMe = true;
  }

  onShared({ cairn }: Shared, first: boolean): void {
    const grew = cairn.round === this.round && cairn.stones.length > this.stones.length;
    if (cairn.round === this.round && cairn.stones.length === this.stones.length) return;
    this.round = cairn.round;
    this.stones = cairn.stones;
    this.lastByMe = false;
    this.age = first ? 100 : 0;
    this.mesh.count = this.stones.length;
    this.arrange();
    if (first || !grew) return;
    const near = flatDistance(this.stage.motion.position, this.at) < 20;
    if (!near) return;
    window.setTimeout(() => this.stage.sound.stone(), 330);
    if (this.stones.length < STONES) return;
    this.stage.world.hearts.emit(this.at, 1.6);
    this.stage.sound.sparkle();
    this.stage.say('돌탑을 다 쌓았어요. 두 사람의 소원이 꼭 이루어질 거예요.');
  }

  update(dt: number): void {
    const moving = this.age < SETTLE_SECONDS;
    this.age += dt;
    if (moving) this.arrange();
  }

  /** 새 돌은 위에서 떨어져 좌우로 기우뚱하다가 멈추고, 아래 돌들도 조금 함께 흔들린다. */
  private arrange(): void {
    const { helper, stones, age, unit } = this;
    let top = this.base - 0.03;
    let x = this.at.x;
    let z = this.at.z;
    const fall = Math.min(1, age / 0.32);
    const shake = age > 0.32 ? Math.exp(-(age - 0.32) * 4.5) * Math.sin((age - 0.32) * 19) : 0;
    stones.forEach(([kind, dx, dz, turn], i) => {
      const newest = i === stones.length - 1;
      const radius = radiusAt(i);
      const height = heightAt(i);
      x += dx;
      z += dz;
      const lift = newest ? DROP * (1 - fall * fall) : 0;
      const tilt = shake * (newest ? 0.16 : 0.02 * (i / stones.length));
      helper.position.set(x + shake * 0.006 * i, top + lift, z);
      helper.rotation.set(tilt, turn, tilt * 0.6);
      helper.scale.set(unit.x * radius, unit.y * height, unit.z * radius * (0.82 + kind * 0.04));
      helper.translateY(-this.bottom * helper.scale.y);
      helper.updateMatrix();
      this.mesh.setMatrixAt(i, helper.matrix);
      top += height * 0.93;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
