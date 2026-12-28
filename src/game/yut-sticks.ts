import { Quaternion, Vector3 } from 'three';
import { seeded } from './random';
import { sticksOf } from './yut-rules';

/** 윷가락의 길이와 폭, 바닥에 누웠을 때 가운데의 높이(m) */
export const STICK = { length: 0.3, width: 0.036, rest: 0.009 } as const;
/** 던진 윷이 모두 멈출 때까지 걸리는 시간(초) */
export const TUMBLE_SECONDS = 1.9;
/** 하늘로 떴다가 처음 바닥에 닿는 때, 두 번 튀고 멈추는 때 */
const LAND = [0.78, 1.12, 1.32] as const;
const HEIGHTS = [0.95, 0.11, 0.028] as const;
/** 바닥에 닿을 때마다 마지막 자리까지 얼마나 갔는지 */
const REACHED = [0.8, 0.95, 1] as const;

/** 윷가락이 멈추는 자리의 크기(m). 가운데를 기준으로 한 절반의 길이이다. */
export interface Tray {
  halfX: number;
  halfZ: number;
}

export interface Rest {
  x: number;
  z: number;
  yaw: number;
  flat: boolean;
}

export interface Contact {
  at: number;
  strength: number;
}

const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const turn = new Quaternion();

/** 바닥에 누운 두 윷가락의 가운데 선 사이의 거리(m). 서로 만나면 0이다. */
export function gapBetween(a: Rest, b: Rest): number {
  const half = STICK.length / 2;
  const end = ({ x, z, yaw }: Rest, side: number) => [x + Math.sin(yaw) * half * side, z + Math.cos(yaw) * half * side] as const;
  const [a1, a2, b1, b2] = [end(a, -1), end(a, 1), end(b, -1), end(b, 1)];
  const cross = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (cross(a1, a2, b1) * cross(a1, a2, b2) < 0 && cross(b1, b2, a1) * cross(b1, b2, a2) < 0) return 0;
  const toLine = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number]) => {
    const dx = r[0] - q[0];
    const dz = r[1] - q[1];
    const t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(p[0] - q[0] - dx * t, p[1] - q[1] - dz * t);
  };
  return Math.min(toLine(a1, b1, b2), toLine(a2, b1, b2), toLine(b1, a1, a2), toLine(b2, a1, a2));
}

/** 네 윷가락이 멈추는 자리. 서로 겹치지 않는다. */
function restsOf(seed: number, { halfX, halfZ }: Tray): Rest[] {
  const random = seeded(seed ^ 0x3c1f);
  const sticks = sticksOf(seed);
  const rests: Rest[] = [];
  const roomX = Math.max(0, halfX - 0.13);
  const roomZ = Math.max(0, halfZ - 0.13);
  for (const flat of sticks) {
    let best: Rest | null = null;
    let widest = -1;
    for (let tries = 0; tries < 60; tries++) {
      const rest = { x: (random() * 2 - 1) * roomX, z: (random() * 2 - 1) * roomZ, yaw: random() * Math.PI * 2, flat };
      const gap = rests.length === 0 ? 1 : Math.min(...rests.map((placed) => gapBetween(rest, placed)));
      if (gap > widest) {
        widest = gap;
        best = rest;
      }
      if (gap > STICK.width * 1.7) break;
    }
    if (best) rests.push(best);
  }
  return rests;
}

/**
 * 던진 윷의 움직임. 씨앗만 같으면 모든 화면에서 똑같이 떠올라 구르고, 규칙이 정한 면으로 멈춘다.
 * 자리는 tray의 가운데를 기준으로 하며, 높이 0이 돗자리 위이다.
 */
export class Tumble {
  readonly rests: readonly Rest[];
  /** 바닥이나 서로에게 부딪히는 때. 소리를 낼 때 쓴다. */
  readonly contacts: readonly Contact[];
  private readonly spins: { rolls: number; tilt: number; yaw: number; late: number; high: number }[];

  constructor(
    readonly seed: number,
    tray: Tray,
  ) {
    this.rests = restsOf(seed, tray);
    const random = seeded(seed ^ 0x55aa);
    this.spins = this.rests.map(() => ({
      rolls: (2 + Math.floor(random() * 3)) * (random() < 0.5 ? -1 : 1),
      tilt: (random() - 0.5) * 2.4,
      yaw: (random() - 0.5) * 5,
      late: random() * 0.09,
      high: 0.86 + random() * 0.28,
    }));
    this.contacts = this.spins
      .flatMap(({ late, high }) => LAND.map((at, bounce) => ({ at: at + late, strength: [0.85, 0.42, 0.2][bounce] * high })))
      .sort((a, b) => a.at - b.at);
  }

  /** 던지고 t초가 지난 순간 index번 윷가락의 자리와 회전. from은 던지는 손의 자리이다. 윷가락은 z축을 따라 길고, 평평한 면이 +y이다. */
  pose(index: number, t: number, from: Vector3, position: Vector3, rotation: Quaternion): void {
    const rest = this.rests[index];
    const { rolls, tilt, yaw, late, high } = this.spins[index];
    const time = Math.max(0, t - late * Math.min(1, t / LAND[0]));
    let begin = 0;
    let phase = 0;
    while (phase < LAND.length && time >= LAND[phase]) begin = LAND[phase++];
    const face = rest.flat ? 0 : Math.PI;
    let roll = face;
    let pitch = 0;
    let heading = rest.yaw;
    let height = 0;
    let gone = 1;
    if (phase < LAND.length) {
      const u = (time - begin) / (LAND[phase] - begin);
      const before = phase === 0 ? 0 : REACHED[phase - 1];
      gone = before + (REACHED[phase] - before) * u;
      height = 4 * HEIGHTS[phase] * high * u * (1 - u);
      if (phase === 0) {
        // 손에서 떠난 높이에서 시작해 바닥까지 내려온다.
        height += from.y * (1 - u);
        roll += (rolls * 2 + 1) * Math.PI * (1 - u) + Math.PI;
        pitch = tilt * Math.sin(Math.PI * (1 - u) * 0.9) * (1 - u * 0.4);
        heading += yaw * (1 - u) + yaw * 0.16;
      } else if (phase === 1) {
        // 튀어 오르면서 반 바퀴를 더 구른다.
        roll += Math.PI * (1 - u);
        pitch = 0.42 * Math.sin(Math.PI * u) * Math.sign(tilt || 1);
        heading += yaw * 0.16 * (1 - u);
      } else pitch = 0.09 * Math.sin(Math.PI * u) * Math.sign(-tilt || 1);
    } else {
      // 등이 둥근 쪽으로 누우면 잠깐 흔들흔들하다가 멈춘다.
      const calm = time - LAND[2];
      if (rest.flat && calm < TUMBLE_SECONDS) roll += 0.32 * Math.exp(-calm * 7) * Math.sin(calm * 25);
    }
    position.set(from.x + (rest.x - from.x) * gone, height, from.z + (rest.z - from.z) * gone);
    rotation.setFromAxisAngle(AXIS_Y, heading).multiply(turn.setFromAxisAngle(AXIS_X, pitch)).multiply(turn.setFromAxisAngle(AXIS_Z, roll));
  }
}
