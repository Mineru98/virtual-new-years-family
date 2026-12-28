import { AdditiveBlending, Box3, DoubleSide, Mesh, Quaternion, RingGeometry, ShaderMaterial, Vector3, type Object3D } from 'three';
import type { GameEvent } from '../net/messages';
import type { Avatar } from '../player/avatar';
import type { Shot } from '../player/camera-rig';
import { wrapAngle } from '../player/motion';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';
import { setMoving } from './props';

const REACH = 4.4;
/** 두 사람이 이 시간 안에 치면 함께 친 것이다(초). */
export const TOGETHER = 1.2;
/** 당목을 뒤로 당겼다가 종에 닿을 때까지 걸리는 시간(초) */
const PULL = 0.62;
const SWING = 0.34;
/** 당목을 잡고 있는 시간(초) */
const HOLD = PULL + SWING + 0.25;
/** 한 번 친 다음 다시 칠 수 있을 때까지 걸리는 시간(초) */
const REST = PULL + SWING + 1.6;
const WATCH_SECONDS = 4.6;
const GOAL = 33;

const turn = new Quaternion();

/** 종소리가 퍼지는 금빛 고리 */
function createRing() {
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

/** 새해 종. 당목을 당겨서 치고, 둘이 함께 치면 더 크게 울리며 금빛 고리가 퍼진다. */
export class Bell implements Activity {
  private readonly bell: Object3D | null;
  private readonly striker: Object3D | null;
  /** 매달린 곳에서 당목까지의 길이. 줄 위쪽은 그대로 두고 아래쪽만 움직인다. */
  private hang = 2;
  /** 당목이 움직이는 방향(부모 좌표). 종을 향한다. */
  private readonly toward = new Vector3();
  private readonly center = new Vector3();
  private readonly standAt = new Vector3();
  /** 종을 향한 방향(월드), 손으로 잡는 당목의 끝, 두 사람이 서는 자리 */
  private readonly along = new Vector3(0, 0, -1);
  private readonly grip = new Vector3();
  private readonly posts = [new Vector3(), new Vector3()] as const;
  private readonly from = new Vector3();
  private readonly hand = new Vector3();
  /** 자리까지 다가간 정도(0..1). 치지 않을 때는 1이다. */
  private stepped = 1;
  private shift = 0;
  private readonly look = createRing();
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private angle = 0;
  private spin = 0;
  /** 당목을 당기기 시작한 뒤 지난 시간. 쉬고 있으면 null이다. */
  private pulling: number | null = null;
  private ringOnHit = false;
  private grand = false;
  private sinceMine = 100;
  private sinceTheirs = 100;
  private shot: Shot | null = null;
  private watch = 0;

  constructor(private readonly stage: Stage) {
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
      this.toward.subVectors(inParent, rest).setY(0);
      // 당목의 회전축이 종 바로 위에 있으면 방향을 알 수 없으므로 앞뒤로 움직이게 한다.
      if (this.toward.lengthSq() < 0.01) this.toward.set(0, 0, -1);
      this.toward.normalize();
      this.striker.updateMatrix();
      this.striker.matrixAutoUpdate = false;
      this.takePosts(box);
    }
    this.look.ring.position.copy(this.center).setY(spot.y + 1.3);
    world.group.add(this.look.ring);
    this.prompt = { label: '새해 종 치기', at: this.standAt.clone().setY(spot.y + 1.55), distance: 0, act: () => this.pull() };
    this.found = [this.prompt];
  }

  /** 당목의 양옆에 한 사람씩 선다. box는 당목과 줄을 감싸는 상자이다. */
  private takePosts(box: Box3): void {
    if (!this.striker) return;
    const { along, grip, posts, standAt } = this;
    this.striker.parent?.getWorldQuaternion(turn);
    along.copy(this.toward).applyQuaternion(turn.normalize());
    const size = box.getSize(this.hand);
    const length = Math.abs(size.x * along.x) + Math.abs(size.z * along.z);
    box.getCenter(grip).setY(box.min.y + 0.12);
    grip.addScaledVector(along, -length * 0.24);
    posts.forEach((post, i) => post.set(grip.x + along.z * (i === 0 ? -0.5 : 0.5), 0, grip.z - along.x * (i === 0 ? -0.5 : 0.5)));
    standAt.set(grip.x, standAt.y, grip.z);
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.standAt);
    // 상대가 당기는 동안에도 따라서 칠 수 있어야 한다.
    if (this.prompt.distance > REACH || this.sinceMine < REST) return [];
    this.prompt.label = this.sinceTheirs < TOGETHER ? '지금 함께 치기' : '새해 종 치기';
    return this.found;
  }

  /** 두 사람이 지금까지 친 횟수 */
  get strokes(): number {
    const [a, b] = this.stage.sync.shared.strokes;
    return a + b;
  }

  private pull(): void {
    const { me, motion, sync } = this.stage;
    const together = this.sinceTheirs < TOGETHER;
    this.from.copy(motion.position);
    this.stepped = 0;
    motion.halt();
    if (!this.striker) me.playOnce('pull');
    this.sinceMine = 0;
    sync.sendEvent({ type: 'strike', together });
    sync.count('strokes');
    this.begin(together);
    this.watchBell();
  }

  onEvent(event: GameEvent): void {
    if (event.type !== 'strike') return;
    this.sinceTheirs = 0;
    if (!this.striker) this.stage.partner?.avatar.playOnce('pull');
    this.begin(event.together || this.sinceMine < TOGETHER);
  }

  /** 이미 당기는 중이면 한 번의 큰 울림으로 합친다. */
  private begin(together: boolean): void {
    this.grand ||= together;
    if (this.pulling === null) {
      this.pulling = 0;
      this.ringOnHit = true;
    } else if (!this.ringOnHit && together) {
      // 이미 종에 닿은 뒤에 함께 친 것으로 밝혀지면 바로 한 번 더 크게 울린다.
      this.hit();
    }
  }

  /** 종과 두 사람을 옆에서 담는다. 계단 쪽에서 보면 기둥에 가리지 않고 등 뒤로 바다가 보인다. */
  private watchBell(): void {
    const { rig, engine, world } = this.stage;
    const { along, center, posts } = this;
    const side = along.z > 0 ? -1 : 1;
    const floor = world.terrain.heightAt(posts[0].x, posts[0].z);
    const narrow = engine.camera.aspect < 1;
    const back = narrow ? 6.2 : 5.1;
    const target = center.clone().addScaledVector(along, narrow ? -1.1 : -0.8).setY(floor + (narrow ? 1.15 : 1.3));
    this.shot = {
      position: new Vector3(target.x + along.z * side * back - along.x * 0.3, floor + 1.35, target.z - along.x * side * back - along.z * 0.3),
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
    const { motion, sound, world, float, partner, say } = this.stage;
    const distance = this.center.distanceTo(motion.position);
    sound.bell(1 / (1 + (distance / 70) ** 2), this.grand);
    this.spin += this.grand ? 0.5 : 0.28;
    this.look.clock.value = 0;
    this.look.power.value = this.grand ? 1 : 0;
    const count = this.strokes;
    if (distance < 30 && count > 0) float(`${((count - 1) % GOAL) + 1}번째 종소리`, this.center);
    if (this.grand) {
      world.flash('#ffc870', 0.35);
      if (partner && distance < 30) {
        world.hearts.emit(this.standAt, 1.7);
        say('두 사람의 종소리가 하나로 울려요.');
      }
    }
    if (count > 0 && count % GOAL === 0 && distance < 60) say('서른세 번의 종소리가 모두 울렸어요. 새해에는 좋은 일만 가득할 거예요.');
    this.grand = false;
  }

  update(dt: number): void {
    this.sinceMine += dt;
    this.sinceTheirs += dt;
    this.look.clock.value += dt;
    this.look.ring.visible = this.look.clock.value < 6;
    if (this.look.clock.value < 2.5) {
      const light = Math.exp(-this.look.clock.value * 1.6) * (this.look.power.value > 0 ? 14 : 4);
      this.stage.world.light('bell', this.center, '#ffc060', light, 16);
    } else this.stage.world.light('bell', this.center, '#ffc060', 0, 16);
    if (this.shot) {
      this.watch -= dt;
      if (this.watch <= 0 || this.stage.motion.speed > 0.6) this.drop();
    }
    this.stepIn(dt);
    this.moveStriker(dt);
    if (this.striker) {
      this.hand.copy(this.grip).addScaledVector(this.along, this.shift);
      if (this.sinceMine < HOLD) this.grasp(this.stage.me);
      if (this.stage.partner && this.sinceTheirs < HOLD) this.grasp(this.stage.partner.avatar);
    }
    this.spin += (-5.2 * this.angle - 0.5 * this.spin) * dt;
    this.angle += this.spin * dt;
    if (this.bell) this.bell.rotation.x = this.angle * 0.12;
  }

  /** 당목 옆으로 다가서며 종을 바라본다. */
  private stepIn(dt: number): void {
    if (this.stepped >= 1) return;
    const { motion, world, sync } = this.stage;
    this.stepped = Math.min(1, this.stepped + dt / 0.5);
    const t = this.stepped * this.stepped * (3 - 2 * this.stepped);
    if (this.striker) {
      const post = this.posts[sync.me.who === 'a' ? 0 : 1];
      const x = this.from.x + (post.x - this.from.x) * t;
      const z = this.from.z + (post.z - this.from.z) * t;
      motion.position.set(x, world.terrain.heightAt(x, z), z);
      motion.heading += wrapAngle(Math.atan2(this.along.x, this.along.z) - motion.heading) * t;
    } else motion.heading = Math.atan2(this.center.x - motion.position.x, this.center.z - motion.position.z);
  }

  /** 가까운 쪽 손으로 당목을 잡고 종을 바라본다. */
  private grasp(avatar: Avatar): void {
    const { position } = avatar.group;
    if (flatDistance(position, this.hand) > 1.3) return;
    const left = (this.hand.x - position.x) * this.along.z - (this.hand.z - position.z) * this.along.x > 0;
    avatar.reach(left ? 'left' : 'right', this.hand);
    avatar.lookAt(this.center);
  }

  /** 뒤로 천천히 당겼다가 빠르게 앞으로 나가 종을 치고, 조금 흔들리다 멈춘다. */
  private moveStriker(dt: number): void {
    if (this.pulling === null) return;
    this.pulling += dt;
    const t = this.pulling;
    let shift: number;
    if (t < PULL) shift = -0.42 * Math.sin((t / PULL) * (Math.PI / 2));
    else if (t < PULL + SWING) shift = -0.42 + 0.64 * ((t - PULL) / SWING) ** 2;
    else shift = 0.22 * Math.exp(-(t - PULL - SWING) * 2.2) * Math.cos((t - PULL - SWING) * 5);
    this.shear(shift);
    if (this.ringOnHit && t >= PULL + SWING) {
      this.ringOnHit = false;
      this.hit();
    }
    if (t > REST) {
      this.pulling = null;
      this.shear(0);
    }
  }

  /** 당목이 수평을 유지한 채 종 쪽으로 shift(m)만큼 움직이도록 줄을 비스듬히 민다. */
  private shear(shift: number): void {
    this.shift = shift;
    if (!this.striker) return;
    const { elements } = this.striker.matrix;
    elements[4] = (-this.toward.x * shift) / this.hang;
    elements[6] = (-this.toward.z * shift) / this.hang;
    this.striker.matrixWorldNeedsUpdate = true;
  }
}
