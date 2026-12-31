import { AdditiveBlending, Box3, DoubleSide, Mesh, Quaternion, RingGeometry, ShaderMaterial, Vector3, type Object3D } from 'three';
import { total } from '../net/contract';
import type { GameEvent } from '../net/messages';
import type { Avatar } from '../player/avatar';
import type { Shot } from '../player/camera-rig';
import { wrapAngle } from '../player/motion';
import type { ParticleOptions } from '../world/api';
import { map } from '../world/layout';
import { flatDistance, type Activity, type Member, type Prompt, type Stage } from './activity';
import type { FireworkShow } from './firework-show';
import { countInRound, GOAL, Peal, powerOf, roundsOf } from './peal';
import { setMoving } from './props';
import { comersNear, slotFor, yieldsHere } from './slots';
import { twinkle } from './twinkle';

const REACH = 4.4;
/** 당목을 뒤로 당겼다가 종에 닿을 때까지 걸리는 시간(초) */
const PULL = 0.62;
const SWING = 0.34;
/** 당목을 잡고 있는 시간(초) */
const HOLD = PULL + SWING + 0.25;
/** 한 번 친 다음 다시 칠 수 있을 때까지 걸리는 시간(초) */
const REST = PULL + SWING + 1.6;
const WATCH_SECONDS = 4.6;
/** 당목을 다시 당기기 전에 종에서 물러나 있는 시간(초) */
const BREATH = 0.3;
/** 당목의 양옆에 네 명씩 선다. 잡는 곳에서 종 쪽으로 벗어난 거리(m)이며 앞의 것부터 채운다. */
const ROWS = [0.1, 0.7, -0.46, 1.24] as const;
const ASIDE = 0.52;
/** 서른세 번째 종이 울린 뒤 금빛이 내리는 시간(초) */
const FINALE = 9;

const turn = new Quaternion();

/** 종소리가 퍼지는 금빛 고리 */
export function createRing() {
  const clock = { value: 10 };
  const power = { value: 1 };
  const ring = new Mesh(
    new RingGeometry(0.4, 1, 72, 1).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { uAge: clock, uPower: power },
      vertexShader: /* glsl */ `
uniform float uAge, uPower;
varying float vAcross;
void main() {
  float r = length(position.xz);
  vAcross = (r - 0.4) / 0.6;
  float reach = (1.0 - exp(-uAge * 0.9)) * mix(9.0, 26.0, uPower);
  vec3 p = vec3(position.x / r, 0.0, position.z / r) * (reach + vAcross * mix(0.7, 1.8, uPower));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform float uAge, uPower;
varying float vAcross;
void main() {
  float line = pow(1.0 - abs(vAcross * 2.0 - 1.0), 2.0);
  float light = line * exp(-uAge * 1.1) * mix(0.35, 1.3, uPower);
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.28) * light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  ring.renderOrder = 71;
  ring.frustumCulled = false;
  setMoving(ring);
  return { ring, clock, power };
}

/**
 * 새해 종. 당목을 당겨서 치고, 여럿이 거의 동시에 치면 하나의 큰 울림이 되어 금빛 고리가 멀리 퍼진다.
 * 가족 모두의 횟수를 더해서 서른세 번을 채운다.
 */
export class Bell implements Activity {
  private readonly bell: Object3D | null;
  private readonly striker: Object3D | null;
  /** 매달린 곳에서 당목까지의 길이. 줄 위쪽은 그대로 두고 아래쪽만 움직인다. */
  private hang = 2;
  /** 당목이 움직이는 방향(부모 좌표). 종을 향한다. */
  private readonly direction = new Vector3();
  private readonly center = new Vector3();
  private readonly standAt = new Vector3();
  /** 종을 향한 방향(월드), 손으로 잡는 당목의 가운데, 당목을 따라 잡을 수 있는 거리(종 쪽, 반대쪽) */
  private readonly along = new Vector3(0, 0, -1);
  private readonly grip = new Vector3();
  private readonly reach = { near: 1.4, far: 0.5 };
  private readonly posts: Vector3[] = [];
  private post: Vector3 | null = null;
  private readonly from = new Vector3();
  private readonly hand = new Vector3();
  /** 자리까지 다가간 정도(0..1). 치지 않을 때는 1이다. */
  private stepped = 1;
  private shift = 0;
  private readonly look = createRing();
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly none: Prompt[] = [];
  private angle = 0;
  private spin = 0;
  /** 당목을 당기기 시작한 뒤 지난 시간과 그때 당목이 있던 자리. 쉬고 있으면 null이다. */
  private pulling: number | null = null;
  private pulledFrom = 0;
  private ringOnHit = false;
  /** 당목이 돌아오면 이어서 한 번 더 친다. */
  private again = false;
  private readonly peal = new Peal();
  private time = 0;
  private sinceMine = 100;
  /** 다른 가족이 당목을 잡고 있는 시간 */
  private readonly pullers = new Map<string, number>();
  private shot: Shot | null = null;
  private watch = 0;
  private rounds: number;
  private finale = 0;
  private readonly petals: ParticleOptions;
  private readonly sky = new Vector3();

  constructor(
    private readonly stage: Stage,
    private readonly fireworks: Pick<FireworkShow, 'launch'>,
  ) {
    const { world } = stage;
    const spot = world.spots.bell;
    this.bell = world.part('bell.bell');
    this.striker = world.part('bell.striker');
    this.center.copy(spot).setY(spot.y + 1.7);
    this.bell?.getWorldPosition(this.center);
    this.standAt.copy(spot);
    if (this.striker && this.bell) {
      const rest = this.striker.position;
      const box = new Box3().setFromObject(this.striker);
      const hit = this.striker.getWorldPosition(new Vector3());
      this.hang = Math.max(0.5, hit.y - box.min.y);
      const inParent = this.striker.parent ? this.striker.parent.worldToLocal(this.center.clone()) : this.center.clone();
      this.direction.subVectors(inParent, rest).setY(0);
      // 당목의 회전축이 종 바로 위에 있으면 방향을 알 수 없으므로 앞뒤로 움직이게 한다.
      if (this.direction.lengthSq() < 0.01) this.direction.set(0, 0, -1);
      this.direction.normalize();
      this.striker.updateMatrix();
      this.striker.matrixAutoUpdate = false;
      this.takePosts(box);
    }
    this.look.ring.position.copy(this.center).setY(spot.y + 1.3);
    world.group.add(this.look.ring);
    this.prompt = { label: '새해 종 치기', at: this.standAt.clone().setY(spot.y + 1.55), distance: 0, act: () => this.pull() };
    this.found = [this.prompt];
    this.rounds = roundsOf(this.strokes);
    this.petals = { at: new Vector3(), velocity: new Vector3(0, -0.35, 0), spread: 0.35, color: '#ffd27a', size: 0.06, life: 3.2, gravity: 0.05, count: 2, glow: true };
  }

  /** 당목의 양옆에 네 사람씩 선다. box는 당목과 줄을 감싸는 상자이다. */
  private takePosts(box: Box3): void {
    if (!this.striker) return;
    const { along, grip, posts, standAt } = this;
    this.striker.parent?.getWorldQuaternion(turn);
    along.copy(this.direction).applyQuaternion(turn.normalize());
    const size = box.getSize(this.hand);
    const length = Math.abs(size.x * along.x) + Math.abs(size.z * along.z);
    box.getCenter(grip).setY(box.min.y + 0.12);
    grip.addScaledVector(along, -length * 0.24);
    this.reach.near = length * 0.64;
    this.reach.far = length * 0.2;
    for (const row of ROWS) {
      for (const side of [-1, 1]) posts.push(new Vector3(grip.x + along.z * ASIDE * side + along.x * row, 0, grip.z - along.x * ASIDE * side + along.z * row));
    }
    standAt.set(grip.x, standAt.y, grip.z);
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.standAt);
    // 다른 사람이 당기는 동안에도 따라서 칠 수 있어야 한다.
    if (this.prompt.distance > REACH || this.sinceMine < REST) return this.none;
    this.prompt.label = this.peal.open(this.time) ? '지금 함께 치기' : '새해 종 치기';
    return this.found;
  }

  /** 가족 모두가 지금까지 친 횟수 */
  get strokes(): number {
    return total(this.stage.sync.shared.strokes);
  }

  private pull(): void {
    if (this.sinceMine < REST) return;
    const { me, motion, sync } = this.stage;
    const together = this.peal.open(this.time);
    this.from.copy(motion.position);
    this.post = this.freePost();
    this.stepped = 0;
    motion.halt();
    if (!this.striker) me.playOnce('pull');
    this.sinceMine = 0;
    sync.sendEvent({ type: 'strike', together });
    sync.count('strokes');
    this.begin(sync.id);
    this.watchBell();
  }

  /** 다른 사람과 겹치지 않는 자리. 당목의 가운데에 가까운 자리를 먼저 쓴다. */
  private freePost(): Vector3 | null {
    return this.posts[slotFor(this.posts, comersNear(this.stage, this.standAt, REACH), this.stage.sync.me.tint, 0.18)] ?? null;
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type !== 'strike') return;
    this.pullers.set(from.id, 0);
    if (!this.striker) from.avatar.playOnce('pull');
    this.begin(from.id);
  }

  onLeave(id: string): void {
    this.pullers.delete(id);
  }

  private begin(who: string): void {
    const merged = this.peal.open(this.time);
    this.peal.strike(who, this.time);
    if (this.pulling === null) {
      this.swing();
      return;
    }
    if (!merged) {
      this.again = true;
      return;
    }
    // 이미 종에 닿은 뒤에 함께 친 것이면 바로 한 번 더 크게 울린다.
    if (!this.ringOnHit) this.hit();
  }

  private swing(): void {
    this.pulling = 0;
    this.pulledFrom = this.shift;
    this.ringOnHit = true;
    this.again = false;
  }

  /** 종과 모인 사람들을 옆에서 담는다. 계단 쪽에서 보면 기둥에 가리지 않고 등 뒤로 바다가 보인다. */
  private watchBell(): void {
    const { rig, engine, world, family } = this.stage;
    const { along, center, posts } = this;
    const side = along.z > 0 ? -1 : 1;
    const floor = posts.length > 0 ? world.terrain.heightAt(posts[0].x, posts[0].z) : this.standAt.y;
    const narrow = engine.camera.aspect < 1;
    const crowd = family.filter(({ player }) => flatDistance(player.position, this.standAt) < 3).length;
    // 가로 화면에서는 기둥 바로 바깥에서 기둥 사이로 들여다보고, 세로 화면에서는 멀리서 가운데만 담는다.
    const back = narrow ? 6.6 : 3.9;
    // 여럿이 서면 앞사람에 가려지지 않도록 조금 높은 곳에서 본다.
    const eye = 1.35 + Math.min(0.7, crowd * 0.2);
    const target = center.clone().addScaledVector(along, narrow ? -1.35 : -1.2).setY(floor + (narrow ? 1.15 : 1.05));
    // 종 쪽에 서서 사람들을 비스듬히 본다. 그래야 모두 담기고 기둥이 가장자리로 밀려난다.
    const lead = 0.6;
    this.shot = {
      position: new Vector3(target.x + along.z * side * back + along.x * lead, floor + eye, target.z - along.x * side * back + along.z * lead),
      target,
    };
    this.watch = WATCH_SECONDS;
    rig.shot = this.shot;
  }

  drop(): void {
    if (this.shot && this.stage.rig.shot === this.shot) this.stage.rig.shot = null;
    this.shot = null;
  }

  private hit(): void {
    const { motion, sound, world, float, say } = this.stage;
    const distance = this.center.distanceTo(motion.position);
    const { size } = this.peal;
    const power = powerOf(size);
    sound.bell(1 / (1 + (distance / 70) ** 2), power);
    this.spin += 0.28 + 0.26 * power;
    this.look.clock.value = 0;
    this.look.power.value = power;
    const count = this.strokes;
    if (distance < 30 && count > 0) float(`${countInRound(count)}번째 종소리`, this.center);
    if (size > 1) {
      world.flash('#ffc870', 0.1 + 0.12 * power);
      if (distance < 30) {
        twinkle(world, this.standAt, 1.7);
        if (size > 2) say(`${size}명의 종소리가 하나로 울려요.`);
      }
    }
    const rounds = roundsOf(count);
    if (rounds > this.rounds) this.celebrate(distance);
    this.rounds = Math.max(this.rounds, rounds);
  }

  /** 서른세 번을 모두 채우면 종각에 금빛이 내리고 바다 위로 금빛 불꽃이 이어진다. */
  private celebrate(distance: number): void {
    const { sound, say, world } = this.stage;
    this.finale = FINALE;
    this.look.power.value = 1;
    sound.bell(0.9, 1);
    sound.applause(0.7);
    world.flash('#ffd38a', 0.6);
    say(`${GOAL}번의 종소리가 모두 울렸어요. 우리 가족 모두 새해 복 많이 받으세요.`);
    const { stage } = map;
    for (let i = 0; i < 11; i++) {
      this.sky.set(stage.x - 30 + ((i * 37) % 50), 58 + ((i * 23) % 34), stage.z + (((i * 7) % 11) - 5) * stage.width * 0.13);
      this.fireworks.launch(i % 5 === 4 ? 'palm' : i % 2 ? 'chrysanthemum' : 'willow', this.sky, 3300 + i, true, 0.6 + i * 0.62);
    }
    if (distance < 40) twinkle(world, this.center, 0.6);
  }

  update(dt: number): void {
    const { stage } = this;
    this.time += dt;
    this.sinceMine += dt;
    this.look.clock.value += dt;
    this.look.ring.visible = this.look.clock.value < 6;
    const { value: age } = this.look.clock;
    stage.world.light('bell', this.center, '#ffc060', this.finale > 0 ? 12 : age < 2.5 ? Math.exp(-age * 1.6) * (4 + this.look.power.value * 10) : 0, 16);
    if (this.shot) {
      this.watch -= dt;
      if (this.watch <= 0 || stage.motion.speed > 0.6) this.drop();
    }
    this.stepIn(dt);
    this.moveStriker(dt);
    this.shine(dt);
    for (const [id, since] of this.pullers) {
      if (since > HOLD) this.pullers.delete(id);
      else this.pullers.set(id, since + dt);
    }
    if (this.striker) {
      if (this.sinceMine < HOLD) this.grasp(stage.me);
      for (const { id, avatar } of stage.family) if (this.pullers.has(id)) this.grasp(avatar);
    }
    this.spin += (-5.2 * this.angle - 0.5 * this.spin) * dt;
    this.angle += this.spin * dt;
    if (this.bell) this.bell.rotation.x = this.angle * 0.12;
  }

  /** 서른세 번째 종이 울린 뒤 처마에서 금빛이 흩날린다. */
  private shine(dt: number): void {
    if (this.finale <= 0) return;
    const before = this.finale;
    this.finale -= dt;
    if (Math.floor(before * 12) === Math.floor(this.finale * 12)) return;
    const angle = Math.random() * Math.PI * 2;
    const away = 1 + Math.random() * 2.6;
    this.petals.at.set(this.center.x + Math.cos(angle) * away, this.center.y + 1.1, this.center.z + Math.sin(angle) * away);
    this.stage.world.particles.emit(this.petals);
  }

  /** 당목 옆으로 다가서며 종을 바라본다. */
  private stepIn(dt: number): void {
    const { motion, world } = this.stage;
    if (this.stepped >= 1) {
      // 같은 자리에 두 사람이 섰으면 한 사람이 옆으로 옮긴다.
      if (this.sinceMine > HOLD || !this.post || !yieldsHere(this.stage)) return;
      this.from.copy(motion.position);
      this.post = this.freePost();
      this.stepped = 0;
    }
    this.stepped = Math.min(1, this.stepped + dt / 0.5);
    const t = this.stepped * this.stepped * (3 - 2 * this.stepped);
    if (this.striker && this.post) {
      const x = this.from.x + (this.post.x - this.from.x) * t;
      const z = this.from.z + (this.post.z - this.from.z) * t;
      motion.position.set(x, world.terrain.heightAt(x, z), z);
      motion.heading += wrapAngle(Math.atan2(this.along.x, this.along.z) - motion.heading) * t;
    } else motion.heading = Math.atan2(this.center.x - motion.position.x, this.center.z - motion.position.z);
  }

  /** 가까운 쪽 손으로 당목을 잡고 종을 바라본다. 서 있는 곳에서 가장 가까운 자리를 잡는다. */
  private grasp(avatar: Avatar): void {
    const { position } = avatar.group;
    const { along, grip, hand, reach } = this;
    const row = Math.max(-reach.far, Math.min(reach.near, (position.x - grip.x) * along.x + (position.z - grip.z) * along.z));
    hand.copy(grip).addScaledVector(along, this.shift + row + 0.12);
    if (flatDistance(position, hand) > 1.3) return;
    const left = (hand.x - position.x) * along.z - (hand.z - position.z) * along.x > 0;
    avatar.reach(left ? 'left' : 'right', hand);
    avatar.lookAt(this.center);
  }

  /** 뒤로 천천히 당겼다가 빠르게 앞으로 나가 종을 치고, 조금 흔들리다 멈춘다. */
  private moveStriker(dt: number): void {
    if (this.pulling === null) return;
    this.pulling += dt;
    const t = this.pulling;
    const back = -0.42;
    let shift: number;
    if (t < PULL) shift = this.pulledFrom + (back - this.pulledFrom) * Math.sin((t / PULL) * (Math.PI / 2));
    else if (t < PULL + SWING) shift = back + 0.64 * ((t - PULL) / SWING) ** 2;
    else shift = 0.22 * Math.exp(-(t - PULL - SWING) * 2.2) * Math.cos((t - PULL - SWING) * 5);
    this.shear(shift);
    if (this.ringOnHit && t >= PULL + SWING) {
      this.ringOnHit = false;
      this.hit();
    }
    if (this.again && t > PULL + SWING + BREATH) this.swing();
    else if (t > REST) {
      this.pulling = null;
      this.shear(0);
    }
  }

  /** 당목이 수평을 유지한 채 종 쪽으로 shift(m)만큼 움직이도록 줄을 비스듬히 민다. */
  private shear(shift: number): void {
    this.shift = shift;
    if (!this.striker) return;
    const { elements } = this.striker.matrix;
    elements[4] = (-this.direction.x * shift) / this.hang;
    elements[6] = (-this.direction.z * shift) / this.hang;
    this.striker.matrixWorldNeedsUpdate = true;
  }
}
