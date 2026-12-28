import { CapsuleGeometry, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import type { ParticleOptions } from '../world/api';
import { flatDistance, ITEM, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { createFlame } from './flame';
import { FIRE_SEAT } from './furniture';
import { setMoving } from './props';
import { PLACE } from './seats';

const REACH = 2.1;
const PERFECT: [number, number] = [5, 8];
const BURNT = 11;
/** 막대를 수평에서 들어 올리는 각도 */
const STICK_LIFT = 0.16;
/** 앉는 통나무의 높이(m) */
const LOG_TOP = 0.42;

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

/** 모닥불 앞에 나란히 앉아서 가래떡을 굽는다. */
export class Campfire implements Activity {
  private roasting = false;
  private toasted = 0;
  private treat = false;
  private readonly clock = { value: 0 };
  private readonly fire: Vector3;
  private readonly flameAt: Vector3;
  private readonly mine = createStick();
  private readonly theirs = createStick();
  private readonly seatPrompt: Prompt;
  private readonly roastPrompt: Prompt;
  private readonly found: Prompt[] = [];
  private readonly rising = new Vector3(0, 0.5, 0);
  private readonly smokeAt = new Vector3();
  private readonly smoke: ParticleOptions;
  private sinceSmoke = 0;
  private readonly standing: Quit = { label: '일어나기', act: () => this.stage.stand() };

  constructor(private readonly stage: Stage) {
    const { world, seats } = stage;
    this.fire = world.spots.campfire;
    this.flameAt = this.fire.clone().setY(this.fire.y + 0.27);
    const x = this.fire.x - FIRE_SEAT.back;
    const top = world.terrain.heightAt(x, this.fire.z) + LOG_TOP;
    // 바다(+x)를 바라보면 왼쪽은 -z이다.
    seats.addFixed(PLACE.fire, x, top, this.fire.z - FIRE_SEAT.gap / 2, Math.PI / 2);
    seats.addFixed(PLACE.fire + 1, x, top, this.fire.z + FIRE_SEAT.gap / 2, Math.PI / 2);
    const flame = createFlame(this.flameAt, this.clock);
    flame.scale.setScalar(0.82);
    world.group.add(flame);
    this.theirs.paint.color.set('#d79b4c');
    this.smoke = { at: this.smokeAt, velocity: this.rising, spread: 0.12, color: '#8d8a90', size: 0.5, life: 3.4, gravity: -0.12, count: 1, glow: false };
    this.seatPrompt = { label: '모닥불 앞에 앉기', at: new Vector3(x, top + 1, this.fire.z), distance: 0, act: () => this.sit() };
    this.roastPrompt = { label: '', at: this.fire.clone().setY(this.fire.y + 1.35), distance: 0, act: () => {} };
  }

  private get seated(): boolean {
    const { place } = this.stage;
    return place === PLACE.fire || place === PLACE.fire + 1;
  }

  /** 상대 화면에 보낼 물건 번호 */
  get item(): number {
    return this.mine.group.visible ? ITEM.roast : ITEM.none;
  }

  prompts(player: Vector3): Prompt[] {
    this.found.length = 0;
    if (this.seated) {
      const { roastPrompt, stage } = this;
      if (this.roasting) {
        roastPrompt.label = '가래떡 꺼내기';
        roastPrompt.act = () => this.takeOut();
      } else if (this.treat && stage.partner?.active) {
        roastPrompt.label = `${stage.partnerName} 님에게 주기`;
        roastPrompt.act = () => this.give();
      } else {
        roastPrompt.label = '가래떡 굽기';
        roastPrompt.act = () => this.roast();
      }
      this.found.push(roastPrompt);
      return this.found;
    }
    this.seatPrompt.distance = flatDistance(player, this.seatPrompt.at);
    if (this.seatPrompt.distance < REACH) this.found.push(this.seatPrompt);
    return this.found;
  }

  quit(): Quit | null {
    return this.seated ? this.standing : null;
  }

  private sit(): void {
    const { stage, fire } = this;
    // 가까운 쪽부터 앉아 본다.
    const near = stage.motion.position.z < fire.z ? 0 : 1;
    if (!stage.sit(PLACE.fire + near)) stage.sit(PLACE.fire + 1 - near);
    stage.rig.face(Math.PI / 2 - 0.25, -0.16);
  }

  drop(): void {
    this.roasting = false;
    this.treat = false;
    this.mine.group.visible = false;
  }

  private roast(): void {
    // 덜 익어서 꺼낸 떡은 이어서 굽고, 다 구웠거나 태웠으면 새것으로 시작한다.
    if (!this.mine.group.visible || this.treat) this.toasted = 0;
    this.roasting = true;
    this.treat = false;
    this.mine.group.visible = true;
    this.stage.me.attach(this.mine.group, 'right');
    this.stage.hold('roast');
  }

  private takeOut(): void {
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
      this.stage.say('노릇하고 말랑하게 잘 구워졌어요.');
    }
  }

  private give(): void {
    const { partner, partnerName, sync, world, say } = this.stage;
    this.treat = false;
    this.mine.group.visible = false;
    sync.sendEvent({ type: 'treat' });
    if (partner) world.hearts.emit(partner.position, 1.15);
    say(`${partnerName} 님에게 가래떡을 건넸어요.`);
  }

  onEvent(event: GameEvent): void {
    if (event.type !== 'treat') return;
    this.stage.sound.sparkle();
    this.stage.world.hearts.emit(this.stage.motion.position, this.seated ? 1.15 : 1.5);
    this.stage.say(`${this.stage.partnerName} 님이 구운 가래떡을 건넸어요.`);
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
    const { partner, me } = this.stage;
    const holding = partner?.item === ITEM.roast;
    if (partner && holding) {
      if (!this.theirs.group.visible) partner.avatar.attach(this.theirs.group, 'right');
      partner.avatar.pointForward(this.theirs.group, STICK_LIFT);
    }
    this.theirs.group.visible = holding;
    if (this.mine.group.visible) me.pointForward(this.mine.group, STICK_LIFT);
  }
}
