import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import type { Avatar } from '../player/avatar';
import { map, spots } from '../world/layout';
import { flatDistance, ITEM, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { setMoving } from './props';

const REACH = 7;
/** 이보다 먼 곳에서 과자를 주는 사람에게는 가지 않는다(m). 지금 보고 있는 화면에서 가까운 곳에 모인다. */
const CARES = 90;
/** 한꺼번에 모여드는 사람의 수. 많으면 가까운 사람에게만 간다. */
const HOSTS = 4;

/** 갈매기가 모여 사는 곳. 가까운 쪽으로 천천히 옮겨 간다. */
const HOMES = [
  new Vector3(spots.pier.x + 6, 14, spots.pier.z),
  new Vector3(spots.view.x + (map.stage.x - spots.view.x) * 0.24, 13, spots.view.z - 24),
  new Vector3(spots.telescope.x + 14, 24, spots.telescope.z - 12),
];

/** 날개를 편 갈매기 한 마리. wing은 날갯짓의 크기로, 몸통은 0이고 날개 끝은 1이다. */
function gullGeometry(): BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const wing: number[] = [];
  const white = new Color('#f3f1ec');
  const grey = new Color('#9aa3ad');
  const dark = new Color('#2b2d33');
  const beak = new Color('#e8a53a');
  type P = [number, number, number, Color, number?];
  const face = (...points: P[]) => {
    for (let i = 1; i < points.length - 1; i++) {
      for (const [x, y, z, c, w = 0] of [points[0], points[i], points[i + 1]]) {
        position.push(x, y, z);
        color.push(c.r, c.g, c.b);
        wing.push(w);
      }
    }
  };
  // 몸통: 부리에서 꼬리까지 여섯 마디
  const rings: [number, number, number, Color][] = [
    [0.3, 0.015, 0.012, beak],
    [0.245, 0.04, 0.012, white],
    [0.17, 0.055, 0.004, white],
    [0.02, 0.075, 0, white],
    [-0.16, 0.05, 0.004, white],
    [-0.3, 0.012, 0.012, white],
  ];
  const corner = ([z, r, y, c]: (typeof rings)[number], k: number): P => {
    const angle = ((k + 0.5) / 6) * Math.PI * 2;
    return [Math.cos(angle) * r, y + Math.sin(angle) * r, z, c];
  };
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 6; k++) face(corner(rings[i], k), corner(rings[i], k + 1), corner(rings[i + 1], k + 1), corner(rings[i + 1], k));
  face([-0.02, 0.012, -0.27, white], [0.02, 0.012, -0.27, white], [0.09, 0.012, -0.41, white], [-0.09, 0.012, -0.41, white]);
  for (const s of [1, -1]) {
    const panel = (...points: P[]) => face(...(s === 1 ? points : [...points].reverse()));
    panel([0.05 * s, 0.035, 0.11, grey, 0], [0.34 * s, 0.05, 0.15, grey, 0.42], [0.34 * s, 0.04, -0.02, white, 0.42], [0.05 * s, 0.025, -0.09, white, 0]);
    panel([0.34 * s, 0.05, 0.15, grey, 0.42], [0.62 * s, 0.045, 0.04, dark, 1], [0.34 * s, 0.04, -0.02, white, 0.42]);
    panel([0.62 * s, 0.045, 0.04, dark, 1], [0.7 * s, 0.04, -0.07, dark, 1.12], [0.34 * s, 0.04, -0.02, white, 0.42]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  geometry.setAttribute('wing', new BufferAttribute(new Float32Array(wing), 1));
  geometry.computeVertexNormals();
  return geometry;
}

interface Gull {
  readonly at: Vector3;
  readonly velocity: Vector3;
  radius: number;
  height: number;
  pace: number;
  phase: number;
  flap: number;
  bank: number;
  heading: number;
}

const goal = new Vector3();
const steer = new Vector3();

/** 해변과 항구를 맴도는 갈매기 떼. 과자를 들고 있는 사람들의 손 주위로 나뉘어 모여든다. */
export class Gulls implements Activity {
  private readonly mesh: InstancedMesh;
  private readonly beat: InstancedBufferAttribute;
  private readonly gulls: Gull[];
  private readonly home = HOMES[1].clone();
  private readonly helper = new Object3D();
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly ending: Quit = { label: '그만 주기', act: () => this.drop() };
  private readonly crumb = { at: new Vector3(), spread: 0.35, color: '#e9c98a', size: 0.03, life: 0.7, gravity: 5, count: 4, glow: false };
  private feeding = false;
  private cryIn = 4;
  /** 과자를 들고 있는 사람들. 화면에서 가까운 순서이다. */
  private readonly hosts = Array.from({ length: HOSTS }, () => ({ hand: new Vector3(), visitor: 0, visitIn: 2, avatar: null as Avatar | null, away: 0, mine: false }));
  private count = 0;
  private eaten = 0;

  constructor(private readonly stage: Stage) {
    const { world, engine } = stage;
    const count = [9, 14, 20][engine.quality.tier] ?? 14;
    const geometry = gullGeometry();
    // [날갯짓의 위상, 크기]
    this.beat = new InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage);
    geometry.setAttribute('beat', this.beat);
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: 2 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float wing;\nattribute vec2 beat;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float lift = sin(beat.x - wing * 0.9) * beat.y;
transformed.y += wing * (lift * 0.3 + 0.05);
transformed.x -= sign(position.x) * wing * abs(lift) * 0.07;`,
        );
    };
    this.mesh = new InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    setMoving(this.mesh);
    world.group.add(this.mesh);
    this.gulls = Array.from({ length: count }, (_, i) => ({
      at: this.home.clone().add(new Vector3(Math.cos(i * 2.4) * 14, (i % 5) * 1.4, Math.sin(i * 2.4) * 14)),
      velocity: new Vector3(Math.sin(i), 0, Math.cos(i)).multiplyScalar(5),
      radius: 9 + ((i * 37) % 17),
      height: ((i * 13) % 9) - 3,
      pace: (0.3 + ((i * 7) % 5) * 0.035) * (i % 4 === 0 ? -1 : 1),
      phase: i * 2.4,
      flap: i,
      bank: 0,
      heading: 0,
    }));
    const spot = world.spots.pier;
    this.prompt = { label: '갈매기에게 과자 주기', at: spot.clone().setY(spot.y + 1.6), distance: 0, act: () => this.start() };
    this.found = [this.prompt];
  }

  get item(): number {
    return this.feeding ? ITEM.bread : ITEM.none;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = Math.max(0, flatDistance(player, this.stage.world.spots.pier) - 3);
    return !this.feeding && this.prompt.distance < REACH - 3 ? this.found : [];
  }

  quit(): Quit | null {
    return this.feeding ? this.ending : null;
  }

  private start(): void {
    this.stage.dropEverything();
    this.feeding = true;
    this.eaten = 0;
    this.stage.say('손을 들고 있으면 갈매기가 모여들어요.');
  }

  drop(): void {
    this.feeding = false;
  }

  update(dt: number, time: number): void {
    const { me, motion, engine, sound, family, world } = this.stage;
    if (this.feeding && flatDistance(motion.position, world.spots.pier) > 40) this.feeding = false;
    this.count = 0;
    if (this.feeding) this.offer(me, 0, true);
    for (const { player, avatar } of family) if (player.item === ITEM.bread) this.offer(avatar, flatDistance(player.position, engine.camera.position), false);

    let home = HOMES[0];
    for (const candidate of HOMES) if (candidate.distanceToSquared(motion.position) < home.distanceToSquared(motion.position)) home = candidate;
    this.home.lerp(home, 1 - Math.exp(-0.12 * dt));
    if (this.home.distanceTo(home) > 120) this.home.copy(home);

    const far = this.count === 0 && engine.camera.position.distanceTo(this.home) > 420;
    this.mesh.visible = !far;
    if (far) return;
    this.visit(dt);
    for (let i = 0; i < this.gulls.length; i++) this.fly(this.gulls[i], i, dt, time);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.beat.needsUpdate = true;

    this.cryIn -= dt * (this.count > 0 ? 2.2 : 1);
    if (this.cryIn > 0) return;
    this.cryIn = 3 + Math.random() * 6;
    const nearest = this.gulls[Math.floor(Math.random() * this.gulls.length)].at.distanceTo(engine.camera.position);
    sound.gull(1 / (1 + (nearest / 26) ** 2));
  }

  /** 손을 들어 과자를 내민다. 자리가 모자라면 가까운 사람이 먼저이다. */
  private offer(avatar: Avatar, away: number, mine: boolean): void {
    avatar.reachLocal('right', 0.24, 1.42, 0.3);
    if (away > CARES) return;
    let slot = this.count;
    if (slot >= HOSTS) {
      slot = -1;
      for (let i = 0; i < HOSTS; i++) if (this.hosts[i].away > away && (slot < 0 || this.hosts[i].away > this.hosts[slot].away)) slot = i;
      if (slot < 0) return;
    } else this.count++;
    const host = this.hosts[slot];
    if (host.avatar !== avatar) {
      host.avatar = avatar;
      host.visitIn = 1.2;
      host.visitor = 0;
    }
    host.away = away;
    host.mine = mine;
    avatar.handPosition('right', host.hand);
    avatar.lookAt(this.gulls[this.guest(slot, host.visitor)].at);
  }

  /** slot번째 사람에게 온 갈매기 가운데 turn번째의 번호. 갈매기를 사람 수만큼 고르게 나눈다. */
  private guest(slot: number, turn: number): number {
    const each = Math.max(1, Math.floor((this.gulls.length - slot - 1) / Math.max(1, this.count)) + 1);
    return Math.min(this.gulls.length - 1, slot + (turn % each) * Math.max(1, this.count));
  }

  /** 차례가 된 갈매기 한 마리가 손까지 내려와 과자를 물고 간다. */
  private visit(dt: number): void {
    for (let slot = 0; slot < this.count; slot++) {
      const host = this.hosts[slot];
      host.visitIn -= dt;
      if (host.visitIn > 0 || this.gulls[this.guest(slot, host.visitor)].at.distanceTo(host.hand) > 0.75) continue;
      this.crumb.at.copy(host.hand);
      this.stage.world.particles.emit(this.crumb);
      if (host.away < 20) this.stage.sound.pop();
      host.visitor++;
      host.visitIn = 1.1 + Math.random() * 1.6;
      if (host.mine && ++this.eaten === 5) this.stage.say('갈매기들이 새해 인사를 하는 것 같아요.');
    }
  }

  private fly(gull: Gull, index: number, dt: number, time: number): void {
    const { at, velocity } = gull;
    const angle = gull.phase + time * gull.pace;
    const slot = this.count > 0 ? index % this.count : -1;
    const host = slot < 0 ? null : this.hosts[slot];
    const hand = host?.hand ?? null;
    const visiting = host !== null && host.visitIn < 0 && index === this.guest(slot, host.visitor);
    let top = 7.5;
    if (visiting && hand) {
      goal.copy(hand).y += 0.16;
      top = 6;
    } else if (hand) {
      const ring = 2.4 + (gull.radius - 9) * 0.2;
      const round = angle * 2.6;
      goal.set(hand.x + Math.cos(round) * ring, hand.y + 0.7 + (gull.height + 3) * 0.22 + Math.sin(time + gull.phase) * 0.3, hand.z + Math.sin(round) * ring);
    } else {
      goal.set(this.home.x + Math.cos(angle) * gull.radius * 1.6, this.home.y + gull.height + Math.sin(time * 0.31 + gull.phase) * 2.2, this.home.z + Math.sin(angle) * gull.radius * 1.6);
    }
    steer.subVectors(goal, at);
    let distance = steer.length();
    if (distance > 90) {
      // 멀리 있던 갈매기는 바다 쪽 하늘에서 날아오게 한다.
      at.set(goal.x + 34 + gull.radius, goal.y + 9 + gull.height, goal.z + Math.sin(gull.phase) * 34);
      velocity.set(-top, 0, 0);
      distance = steer.subVectors(goal, at).length();
    }
    // 가까워지면 속도를 줄이고, 멀면 빠르게 날아온다.
    steer.multiplyScalar(Math.min(top, distance * (visiting ? 3 : 1.3)) / Math.max(0.01, distance));
    velocity.lerp(steer, 1 - Math.exp(-(hand ? 3 : 1.4) * dt));
    at.addScaledVector(velocity, dt);

    const speed = velocity.length();
    const heading = Math.atan2(velocity.x, velocity.z);
    const turning = Math.atan2(Math.sin(heading - gull.heading), Math.cos(heading - gull.heading));
    gull.heading = heading;
    gull.bank += (Math.max(-0.8, Math.min(0.8, -turning / Math.max(dt, 1e-3) / 3)) - gull.bank) * (1 - Math.exp(-3 * dt));
    // 올라가거나 제자리에 떠 있을 때는 세게 치고, 내려올 때는 날개를 펴고 미끄러진다.
    const effort = Math.max(0.1, Math.min(1, 0.45 + velocity.y * 0.35 + (speed < 2.5 ? 0.5 : 0)));
    gull.flap += dt * (6 + effort * 11);
    const { helper } = this;
    helper.position.copy(at);
    helper.rotation.set(-Math.atan2(velocity.y, Math.max(1.5, Math.hypot(velocity.x, velocity.z))) * 0.7, heading, gull.bank, 'YXZ');
    helper.scale.setScalar(0.95);
    helper.updateMatrix();
    this.mesh.setMatrixAt(index, helper.matrix);
    this.beat.setXY(index, gull.flap, effort);
  }
}
