import { CapsuleGeometry, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import type { ParticleOptions } from '../world/api';
import { flatDistance, ITEM, type Action, type Activity, type Member, type Prompt, type Quit, type Stage } from './activity';
import { createFlame } from './flame';
import { fireSeats, type SeatSpot } from './furniture';
import { setMoving } from './props';
import { groupOf, PLACE } from './seats';
import { Shelf } from './shelf';
import { twinkle } from './twinkle';

const REACH = 2.9;
/** 구운 가래떡을 건넬 수 있는 거리(m) */
const SHARE = 4;
const PERFECT: [number, number] = [5, 8];
const BURNT = 11;
/** 막대를 수평에서 들어 올리는 각도 */
const STICK_LIFT = 0.16;

/** 구운 시간(초)에 따른 가래떡 색 */
const toastColors: [number, Color][] = [
  [0, new Color('#fbf6ea')],
  [3, new Color('#f5dfae')],
  [5, new Color('#d79b4c')],
  [8, new Color('#a2602b')],
  [BURNT, new Color('#1d1410')],
];

/** 가래떡을 꽂은 나뭇가지. 원점은 손잡이 쪽 끝이고 +Y로 뻗는다. */
function createStick() {
  const group = new Group();
  const paint = new MeshStandardMaterial({ color: '#fbf6ea', roughness: 0.55 });
  const twig = new Mesh(new CylinderGeometry(0.007, 0.011, 0.86, 7).translate(0, 0.4, 0), new MeshStandardMaterial({ color: '#6b4a31', roughness: 0.95 }));
  const cake = new Mesh(new CapsuleGeometry(0.026, 0.16, 6, 14).translate(0, 0.86, 0), paint);
  group.add(twig, cake);
  group.visible = false;
  setMoving(group);
  return { group, paint };
}

type Stick = ReturnType<typeof createStick>;

/** 모닥불에 둘러앉아서 가래떡을 굽고 옆 사람과 나눈다. 바다 쪽은 비워 두어서 모두 드론쇼와 해돋이를 볼 수 있다. */
export class Campfire implements Activity {
  readonly whileSeated = true;
  private roasting = false;
  private toasted = 0;
  private treat = false;
  private readonly clock = { value: 0 };
  private readonly fire: Vector3;
  private readonly flameAt: Vector3;
  private readonly seats: readonly SeatSpot[];
  private readonly mine = createStick();
  private readonly theirs: Shelf<Stick>;
  private readonly seatPrompt: Prompt;
  private readonly roastPrompt: Prompt;
  private readonly found: Prompt[] = [];
  private readonly rising = new Vector3(0, 0.5, 0);
  private readonly smokeAt = new Vector3();
  private readonly smoke: ParticleOptions;
  private sinceSmoke = 0;
  private readonly standing: Quit = { label: '일어나기', act: () => this.stage.stand() };
  private neighbour: Member | null = null;
  private readonly share: Action = { id: 'bread', label: '가래떡 주기', short: '가래떡', icon: 'gift', act: () => this.neighbour && this.give(this.neighbour) };
  private readonly shares: readonly Action[] = [this.share];
  private readonly none: readonly Action[] = [];

  constructor(private readonly stage: Stage) {
    const { world, seats } = stage;
    this.fire = world.spots.campfire;
    this.flameAt = this.fire.clone().setY(this.fire.y + 0.27);
    this.seats = fireSeats(world);
    this.seats.forEach(({ x, y, z, heading }, i) => seats.addFixed(PLACE.fire + i, x, y, z, heading));
    const flame = createFlame(this.flameAt, this.clock);
    flame.scale.setScalar(0.82);
    world.group.add(flame);
    this.theirs = new Shelf(createStick, ({ group }) => (group.visible = false));
    this.smoke = { at: this.smokeAt, velocity: this.rising, spread: 0.12, color: '#8d8a90', size: 0.5, life: 3.4, gravity: -0.12, count: 1, glow: false };
    this.seatPrompt = { label: '모닥불에 둘러앉기', at: this.fire.clone().setY(this.fire.y + 1.5), distance: 0, act: () => this.sit() };
    this.roastPrompt = { label: '', at: this.fire.clone().setY(this.fire.y + 1.35), distance: 0, act: () => {} };
  }

  private get seated(): boolean {
    const { place } = this.stage;
    return place !== PLACE.ground && groupOf(place)[0] === PLACE.fire;
  }

  /** 다른 사람에게 보낼 물건 번호 */
  get item(): number {
    return this.mine.group.visible ? ITEM.roast : ITEM.none;
  }

  /** 모닥불 앞에 앉은 가장 가까운 사람 */
  private beside(): Member | null {
    return this.stage.nearest(this.stage.motion.position, SHARE, ({ player }) => player.place !== PLACE.ground && groupOf(player.place)[0] === PLACE.fire);
  }

  prompts(player: Vector3): Prompt[] {
    this.found.length = 0;
    if (this.seated) {
      const { roastPrompt } = this;
      const near = this.treat ? this.beside() : null;
      if (this.roasting) {
        roastPrompt.label = '가래떡 꺼내기';
        roastPrompt.act = this.takeOut;
      } else if (near) {
        this.neighbour = near;
        roastPrompt.label = `${near.name} 님에게 주기`;
        roastPrompt.act = this.share.act as () => void;
      } else {
        roastPrompt.label = this.treat ? '하나 더 굽기' : '가래떡 굽기';
        roastPrompt.act = this.roast;
      }
      this.found.push(roastPrompt);
      return this.found;
    }
    if (this.stage.place !== PLACE.ground) return this.found;
    this.seatPrompt.distance = flatDistance(player, this.fire) - 1.2;
    if (this.seatPrompt.distance < REACH - 1.2) this.found.push(this.seatPrompt);
    return this.found;
  }

  toward(member: Member): readonly Action[] {
    if (!this.treat || flatDistance(this.stage.motion.position, member.player.position) > SHARE) return this.none;
    this.neighbour = member;
    return this.shares;
  }

  quit(): Quit | null {
    return this.seated ? this.standing : null;
  }

  /** 가까운 빈자리에 앉는다. */
  private sit(): void {
    const { stage } = this;
    const { position } = stage.motion;
    const order = this.seats.map(({ x, z }, i) => [Math.hypot(position.x - x, position.z - z), i] as const).sort(([a], [b]) => a - b);
    const free = order.find(([, i]) => stage.sit(PLACE.fire + i));
    if (!free) {
      stage.say('모닥불에 빈자리가 없어요.');
      return;
    }
    stage.rig.face(this.seats[free[1]].heading, -0.16);
  }

  drop(): void {
    this.roasting = false;
    this.treat = false;
    this.mine.group.visible = false;
  }

  private readonly roast = (): void => {
    // 덜 익어서 꺼낸 떡은 이어서 굽고, 다 구웠거나 태웠으면 새것으로 시작한다.
    if (!this.mine.group.visible || this.treat) this.toasted = 0;
    this.roasting = true;
    this.treat = false;
    this.mine.group.visible = true;
    this.stage.me.attach(this.mine.group, 'right');
    this.stage.hold('roast');
  };

  private readonly takeOut = (): void => {
    this.roasting = false;
    this.stage.hold('sit');
    if (this.toasted < PERFECT[0]) {
      this.stage.say('아직 덜 익었어요. 조금 더 구워 보세요.');
    } else if (this.toasted > PERFECT[1]) {
      this.stage.say('너무 오래 구웠어요. 다시 구워 볼까요?');
      this.mine.group.visible = false;
    } else {
      this.treat = true;
      this.stage.sound.sparkle();
      this.stage.say('노릇하고 말랑하게 잘 구워졌어요. 옆 사람과 나눠 보세요.');
    }
  };

  private give({ id, name, player, avatar }: Member): void {
    const { sync, world, say, sound } = this.stage;
    if (!this.treat) return;
    this.treat = false;
    this.mine.group.visible = false;
    sync.sendEvent({ type: 'gift', kind: 'bread', to: id, text: '' });
    sound.pop();
    twinkle(world, player.position, avatar.height * 0.85);
    say(`${name} 님에게 가래떡을 건넸어요.`);
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type !== 'gift' || event.kind !== 'bread') return;
    const { stage } = this;
    if (event.to !== stage.sync.id) {
      const taker = stage.member(event.to);
      if (taker) twinkle(stage.world, taker.player.position, taker.avatar.height * 0.85);
      return;
    }
    stage.sound.sparkle();
    twinkle(stage.world, stage.motion.position, stage.me.height * 0.95);
    stage.say(`${from.name} 님이 구운 가래떡을 건넸어요. 잘 먹겠습니다!`);
  }

  update(dt: number, time: number): void {
    const { stage, fire } = this;
    this.clock.value = time;
    const distance = flatDistance(stage.motion.position, fire);
    stage.sound.setFire(1 / (1 + (distance / 3.2) ** 2));
    if (distance < 90) {
      const flicker = 1 + 0.12 * Math.sin(time * 11) + 0.08 * Math.sin(time * 23.7) + 0.06 * Math.sin(time * 5.3);
      stage.world.light('campfire', this.flameAt, '#ff9446', 9 * flicker, 13);
      this.sinceSmoke += dt;
      if (this.sinceSmoke > 0.22) {
        this.sinceSmoke = 0;
        this.smokeAt.set(this.flameAt.x, this.flameAt.y + 1.1, this.flameAt.z);
        stage.world.particles.emit(this.smoke);
      }
    } else {
      stage.world.light('campfire', this.flameAt, '#ff9446', 0, 13);
    }
    if (!this.roasting) return;
    const before = this.toasted;
    this.toasted += dt;
    if (before < PERFECT[0] && this.toasted >= PERFECT[0]) stage.say('노릇해지고 있어요.');
    const next = Math.max(1, toastColors.findIndex(([at]) => at > this.toasted));
    const last = this.toasted >= BURNT ? toastColors.length - 1 : next;
    const [fromAt, from] = toastColors[last - 1];
    const [toAt, to] = toastColors[last];
    this.mine.paint.color.copy(from).lerp(to, Math.min(1, (this.toasted - fromAt) / (toAt - fromAt)));
  }

  late(): void {
    const { family, me } = this.stage;
    for (const { id, player, avatar } of family) {
      if (player.item !== ITEM.roast) {
        this.theirs.release(id);
        continue;
      }
      const { group } = this.theirs.take(id, (stick) => {
        stick.paint.color.set('#d79b4c');
        stick.group.visible = true;
        avatar.attach(stick.group, 'right');
      });
      avatar.pointForward(group, STICK_LIFT);
    }
    if (this.mine.group.visible) me.pointForward(this.mine.group, STICK_LIFT);
  }

  onLeave(id: string): void {
    this.theirs.release(id);
  }
}
