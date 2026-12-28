import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Line, LineBasicMaterial, Quaternion, Vector3, type Object3D } from 'three';
import type { Avatar } from '../player/avatar';
import type { WorldApi } from '../world/api';
import { flatDistance, ITEM, type Action, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { createProp, setMoving } from './props';
import { Shelf } from './shelf';

const REACH = 2.6;
const LINE_POINTS = 22;
const SHORTEST = 5;
const LONGEST = 42;
/** 바람이 부는 방향(라디안). 새벽에는 육지에서 바다로 분다. */
const WIND = Math.PI / 2 + 0.25;

const UP = new Vector3(0, 1, 0);
const hand = new Vector3();
const goal = new Vector3();
const back = new Vector3();
const point = new Vector3();
const turn = new Quaternion();

/** 하늘에 뜬 연 하나와 연줄 */
class FlyingKite {
  readonly at = new Vector3();
  private readonly velocity = new Vector3();
  private readonly line: Line;
  private readonly points: BufferAttribute;
  private flying = false;
  private readonly model: Object3D;
  /** 줄을 감는 얼레. 모델에 들어 있으면 왼손에 쥐여 준다. */
  private readonly reel: Object3D | null;

  constructor(
    world: WorldApi,
    private readonly seed: number,
  ) {
    this.model = createProp(world, 'kite');
    this.reel = this.model.getObjectByName('reel') ?? null;
    this.reel?.removeFromParent();
    const geometry = new BufferGeometry();
    this.points = new BufferAttribute(new Float32Array(LINE_POINTS * 3), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', this.points);
    this.line = new Line(geometry, new LineBasicMaterial({ color: '#f4efe6', transparent: true, opacity: 0.6 }));
    this.line.renderOrder = 70;
    this.line.frustumCulled = false;
    setMoving(this.line);
    this.hide();
    world.group.add(this.model, this.line);
  }

  hide(): void {
    this.flying = false;
    this.model.visible = false;
    this.line.visible = false;
    this.reel?.removeFromParent();
  }

  /** length는 풀어 준 줄의 길이, lift는 줄을 당겨서 생긴 힘(0..1)이다. */
  update(dt: number, time: number, avatar: Avatar, length: number, lift: number): void {
    avatar.handPosition('right', hand);
    if (!this.flying) {
      this.flying = true;
      this.model.visible = true;
      this.line.visible = true;
      if (this.reel) {
        this.reel.position.set(0, 0, 0);
        this.reel.rotation.set(0, 0, Math.PI / 2);
        avatar.attach(this.reel, 'left');
      }
      this.at.copy(hand).add(point.set(Math.sin(WIND) * 1.5, 0.8, Math.cos(WIND) * 1.5));
      this.velocity.set(0, 2, 0);
    }
    // 바람은 세졌다 약해졌다 하고, 연은 좌우로 천천히 흔들린다.
    const gust = 0.5 + 0.3 * Math.sin(time * 0.37 + this.seed) + 0.2 * Math.sin(time * 0.91 + this.seed * 2);
    const side = WIND + 0.32 * Math.sin(time * 0.43 + this.seed) + 0.12 * Math.sin(time * 1.3 + this.seed);
    const rise = 0.62 + gust * 0.24 + lift * 0.34;
    goal.set(Math.sin(side) * Math.cos(rise), Math.sin(rise), Math.cos(side) * Math.cos(rise)).multiplyScalar(length).add(hand);
    // 목표를 향해 스프링처럼 따라가되, 줄보다 멀리는 가지 못한다.
    point.subVectors(goal, this.at);
    this.velocity.addScaledVector(point, 3.2 * dt).multiplyScalar(Math.exp(-1.9 * dt));
    this.at.addScaledVector(this.velocity, dt);
    point.subVectors(this.at, hand);
    if (point.length() > length) this.at.copy(hand).addScaledVector(point.normalize(), length);

    // 앞면이 사람 쪽 아래를 향하고, 옆으로 움직이는 만큼 기운다.
    back.subVectors(hand, this.at).normalize();
    this.model.position.copy(this.at);
    this.model.up.copy(UP);
    this.model.lookAt(point.copy(this.at).add(back));
    this.model.quaternion.multiply(turn.setFromAxisAngle(point.set(0, 0, 1), Math.sin(time * 2.1 + this.seed) * 0.12 - this.velocity.z * 0.05));
    this.drawLine(length);
  }

  private drawLine(length: number): void {
    const slack = Math.max(0, length - hand.distanceTo(this.at));
    const sag = length * 0.045 + slack * 0.5;
    for (let i = 0; i < LINE_POINTS; i++) {
      const t = i / (LINE_POINTS - 1);
      this.points.setXYZ(i, hand.x + (this.at.x - hand.x) * t, hand.y + (this.at.y - hand.y) * t - sag * 4 * t * (1 - t), hand.z + (this.at.z - hand.z) * t);
    }
    this.points.needsUpdate = true;
  }
}

/** 바닷바람에 방패연을 날린다. 줄을 풀면 멀어지고 당기면 솟아오른다. 걸어 다니면서 날릴 수 있고, 여럿이 함께 날려도 된다. */
export class Kites implements Activity {
  private readonly mine: FlyingKite;
  private readonly theirs: Shelf<FlyingKite>;
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly reel: Action = { id: 'pull', label: '줄 당기기', short: '당기기', icon: 'pull', hold: true, act: (down) => (this.pulling = down) };
  private readonly release: Action = { id: 'release', label: '줄 풀기', short: '풀기', icon: 'release', hold: true, act: (down) => (this.letting = down) };
  private readonly buttons: readonly Action[] = [this.reel, this.release];
  private readonly ending: Quit = { label: '연 거두기', act: () => this.drop() };
  private flying = false;
  private pulling = false;
  private letting = false;
  /** 풀어 준 줄의 길이(m) */
  a = 0;
  /** 당기는 힘(0..1) */
  b = 0;

  constructor(private readonly stage: Stage) {
    const { world } = stage;
    this.mine = new FlyingKite(world, 0.4);
    this.theirs = new Shelf((index) => new FlyingKite(world, 3.1 + index * 1.7), (kite) => kite.hide());
    const spot = world.spots.kite;
    this.prompt = { label: '연 날리기', at: spot.clone().setY(spot.y + 1.5), distance: 0, act: () => this.start() };
    this.found = [this.prompt];
  }

  get item(): number {
    return this.flying ? ITEM.kite : ITEM.none;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.stage.world.spots.kite);
    return !this.flying && this.prompt.distance < REACH ? this.found : [];
  }

  quit(): Quit | null {
    return this.flying ? this.ending : null;
  }

  actions(): readonly Action[] | null {
    return this.flying ? this.buttons : null;
  }

  private start(): void {
    const { stage } = this;
    stage.dropEverything();
    this.flying = true;
    this.a = SHORTEST;
    this.b = 0;
    stage.sound.whoosh();
    stage.rig.face(WIND, 0.24);
    stage.say('줄을 풀어 주면 연이 멀리 날아가요.');
  }

  drop(): void {
    this.flying = false;
    this.pulling = false;
    this.letting = false;
    this.mine.hide();
  }

  update(dt: number): void {
    const { me, family } = this.stage;
    if (this.flying) {
      if (this.letting) this.a = Math.min(LONGEST, this.a + 5.5 * dt);
      if (this.pulling) this.a = Math.max(SHORTEST - 1, this.a - 3.2 * dt);
      this.b += ((this.pulling ? 1 : this.letting ? -0.35 : 0) - this.b) * (1 - Math.exp(-2.4 * dt));
      this.hold(me, this.mine.at, this.b);
      if (this.a < SHORTEST - 0.6) {
        this.drop();
        this.stage.say('연을 거두었어요.');
      }
    }
    for (const { id, player, avatar } of family) {
      if (player.item === ITEM.kite) this.hold(avatar, this.theirs.take(id).at, player.b);
      else this.theirs.release(id);
    }
  }

  /** 오른손으로 줄을 잡고 왼손으로 얼레를 받친다. */
  private hold(avatar: Avatar, kite: Vector3, lift: number): void {
    avatar.lookAt(kite);
    avatar.reachLocal('right', 0.16, 1.06 + lift * 0.05, 0.36 - lift * 0.16);
    if (!avatar.holding) avatar.reachLocal('left', 0.1, 0.86, 0.3);
  }

  late(dt: number, time: number): void {
    const { me, family } = this.stage;
    if (this.flying) this.mine.update(dt, time, me, this.a, this.b);
    for (const { id, player, avatar } of family) if (player.item === ITEM.kite) this.theirs.peek(id)?.update(dt, time, avatar, Math.max(SHORTEST, player.a), player.b);
  }

  onLeave(id: string): void {
    this.theirs.release(id);
  }
}
