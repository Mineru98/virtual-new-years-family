import { Group, Mesh, MeshStandardMaterial, OctahedronGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MOVING_LAYER } from '../core/engine';
import type { Shared, Wish } from '../net/messages';
import { letterId } from '../net/shared';
import { WISHES_KEPT } from '../net/validate';
import { wishPaper, wishReader } from '../ui/wishes';
import { createHalos } from '../world/lamplight';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';
import { createContactShadow } from './contact-shadow';
import { twinkle } from './twinkle';
import { hangingAt, WishPapers } from './wish-papers';
import { barkTexture, buildWishTree, paperSpots, RING } from './wish-tree-model';

const REACH = 3.4;
/** 이보다 멀면(m) 소원지가 흔들리는 것이 보이지 않는다. */
const FAR = 60;
const WATCH_SECONDS = 5;

/** 소원나무. 소원지에 소원을 적어 걸면 다시 들어와도 그대로 걸려 있고, 가족 모두가 읽을 수 있다. */
export class WishTree implements Activity {
  private readonly at: Vector3;
  private readonly root = new Group();
  private readonly papers: WishPapers;
  private readonly bulbs: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly lamp: Vector3;
  private readonly hang: Prompt;
  private readonly look: Prompt;
  private readonly one: Prompt[];
  private readonly both: Prompt[];
  private readonly shot = { position: new Vector3(), target: new Vector3() };
  private watching = 0;
  private known = new Set<string>();

  constructor(private readonly stage: Stage) {
    const { world } = stage;
    this.at = world.spots.wishes;
    const { geometry, bulbs, sign } = buildWishTree();
    const tree = new Mesh(geometry, new MeshStandardMaterial({ map: barkTexture(), vertexColors: true, roughness: 0.92 }));
    tree.castShadow = true;
    tree.receiveShadow = true;
    this.papers = new WishPapers(sign);
    this.bulbs = new Mesh(mergeGeometries(bulbs.map(({ x, y, z }) => new OctahedronGeometry(0.024).translate(x, y, z))), new MeshStandardMaterial({ color: '#e8b56a', emissive: '#ffb45c', roughness: 0.4 }));
    // 나무의 앞이 찾아오는 사람을 바라본다.
    this.root.add(tree, this.papers.mesh, this.bulbs);
    this.root.position.copy(this.at);
    this.root.rotation.y = world.headings.wishes + Math.PI;
    this.root.traverse((node) => node.layers.enable(MOVING_LAYER));
    this.root.updateMatrixWorld(true);
    const shadow = createContactShadow(RING * 3.2, RING * 3.2, 0.5);
    shadow.position.copy(this.at).y += 0.03;
    const halos = createHalos(bulbs.map((bulb): [number, number, number, number] => [...bulb.clone().applyMatrix4(this.root.matrixWorld).toArray(), 0.2]));
    world.group.add(this.root, shadow, halos);
    world.terrain.add({ type: 'circle', x: this.at.x, z: this.at.z, r: RING + 0.12 });
    this.lamp = this.at.clone().setY(this.at.y + 2.4);
    const above = this.at.clone().setY(this.at.y + 1.75);
    this.hang = { label: '소원 적어 걸기', at: above, distance: 0, act: () => this.write() };
    this.look = { label: '걸린 소원 읽기', at: above, distance: 0, act: () => this.read() };
    this.one = [this.hang];
    this.both = [this.hang, this.look];
  }

  private get wishes(): readonly Wish[] {
    return this.stage.sync.shared.wishes ?? [];
  }

  private get hung(): Wish[] {
    return this.wishes.filter(({ text }) => text);
  }

  prompts(player: Vector3): Prompt[] {
    this.hang.distance = flatDistance(player, this.at);
    this.look.distance = this.hang.distance;
    if (this.hang.distance > REACH || this.watching > 0) return [];
    return this.hung.length > 0 ? this.both : this.one;
  }

  /** 메뉴에서도 부른다. 멀리 있어도 적어서 걸 수 있다. */
  write(): void {
    this.stage.open((close) =>
      wishPaper({
        hung: this.hung.length > 0,
        tint: this.stage.sync.me.tint,
        onHang: (text) => {
          close();
          this.add(text);
        },
        onRead: () => {
          close();
          this.read();
        },
        onClose: close,
      }),
    );
  }

  read(): void {
    const { sync, sound } = this.stage;
    sound.pop();
    this.stage.open((close) =>
      wishReader({
        wishes: this.hung.reverse(),
        mine: (wish) => wish.key === sync.me.key,
        onTake: (wish) => {
          sync.update({ wishes: this.wishes.map((other) => (letterId(other) === letterId(wish) ? { ...other, text: '' } : other)) });
          sound.pop();
        },
        onWrite: () => {
          close();
          this.write();
        },
        onClose: close,
      }),
    );
  }

  private add(text: string): void {
    const { sync, motion, me, sound, rig, family } = this.stage;
    const near = flatDistance(motion.position, this.at) < REACH + 1;
    const slot = this.freeSlot(near ? motion.position : null);
    const { key, name, tint } = sync.me;
    sync.update({ wishes: [...this.wishes, { text, at: Date.now(), key, name, tint, slot }] });
    sound.sparkle();
    if (!near) {
      this.stage.say('소원나무에 걸었어요. 지도에서 소원나무를 고르면 보러 갈 수 있어요.');
      return;
    }
    // 걸린 소원지를 올려다보고, 어깨 너머에서 함께 본다.
    const { position, target } = this.shot;
    this.papers.middle(slot, target).applyMatrix4(this.root.matrixWorld);
    motion.heading = Math.atan2(target.x - motion.position.x, target.z - motion.position.z);
    me.playOnce('release');
    const out = paperSpots[slot].turn + this.root.rotation.y;
    position.set(target.x + Math.sin(out) * 1.55 + Math.cos(out) * 0.35, target.y + 0.12, target.z + Math.cos(out) * 1.55 - Math.sin(out) * 0.35);
    this.watching = WATCH_SECONDS;
    rig.shot = this.shot;
    twinkle(this.stage.world, target, 0);
    this.stage.say(family.length > 0 ? '소원을 걸었어요. 가족 모두가 읽을 수 있어요.' : '소원을 걸었어요. 가족이 들어오면 함께 읽을 수 있어요.');
  }

  /** 내가 선 자리에서 가장 가까운 빈자리. 멀리 있으면 나무의 앞부터 채우고, 모두 찼으면 가장 오래된 소원지의 자리를 쓴다. */
  private freeSlot(from: Vector3 | null): number {
    const kept = this.wishes.slice(-(WISHES_KEPT - 1));
    const empty = hangingAt(kept).flatMap((wish, i) => (wish ? [] : [i]));
    if (!from) return empty[0];
    const turn = Math.atan2(from.x - this.at.x, from.z - this.at.z) - this.root.rotation.y;
    const away = (slot: number) => 1 - Math.cos(paperSpots[slot].turn - turn);
    return empty.reduce((best, slot) => (away(slot) < away(best) ? slot : best));
  }

  onShared(shared: Shared, first: boolean): void {
    const wishes = shared.wishes ?? [];
    const { sync, motion, sound, say, world } = this.stage;
    const fresh = wishes.filter((wish) => wish.text && !this.known.has(letterId(wish)));
    this.known = new Set(wishes.map(letterId));
    this.papers.show(wishes, first);
    if (first) return;
    const others = fresh.filter(({ key }) => key !== sync.me.key);
    if (others.length === 0) return;
    const { name } = others[others.length - 1];
    say(others.length > 1 ? `소원나무에 소원 ${others.length}개가 새로 걸렸어요.` : `${name} 님이 소원나무에 소원을 걸었어요.`);
    if (flatDistance(motion.position, this.at) > 25) return;
    sound.sparkle();
    twinkle(world, this.at, 1.9);
  }

  drop(): void {
    this.watching = 0;
    if (this.stage.rig.shot === this.shot) this.stage.rig.shot = null;
  }

  update(dt: number, time: number): void {
    const { world, engine, motion, me } = this.stage;
    const dark = Math.max(0, Math.min(1, 0.35 - world.clock.elevation * 5));
    const near = engine.camera.position.distanceTo(this.at) < FAR;
    this.papers.glow = 0.05 + dark * 0.5;
    this.bulbs.material.emissiveIntensity = 0.5 + dark * 3;
    world.light('wishes', this.lamp, '#ffbf7a', near ? dark * 5 : 0, 7);
    if (near) this.papers.update(dt, time);
    if (this.watching <= 0) return;
    this.watching -= dt;
    me.lookAt(this.shot.target);
    if (this.watching <= 0 || motion.speed > 0.6) this.drop();
  }
}
