import { Matrix4, Vector3 } from 'three';
import type { LandData } from './land';
import type { Bridge } from './layout';

/** 상판 한 토막의 길이. 행어와 가로등, 불빛도 이 간격에 맞춘다. */
export const MODULE = 11.5;
/** 케이블이 지나는 자리(상판 가운데에서) */
export const CABLE_X = 6.3;
/** 케이블이 앵커리지로 들어가는 높이와 새들의 둥글기. 3D Builds의 generator/shape.mjs와 같다. */
const SPLAY = 19.75;
const ROUND = 1.2;

export interface Joint {
  /** 도로 가운데의 위치 */
  at: Vector3;
  /** 북쪽 끝에서 잰 거리와, 다리 가운데에서 잰 거리(남쪽이 +) */
  along: number;
  s: number;
  bank: number;
  /** 앵커리지 사이의 매달린 구간이면 z가 MODULE의 배수이다. */
  hung: boolean;
}

export interface BridgePath {
  joints: Joint[];
  /** 토막마다 하나씩, 모델의 z축이 남쪽을 보게 놓는 변환 */
  modules: Matrix4[];
}

/** 도로의 중심선에서 다리 구간만 잘라 토막의 이음매를 놓는다. 앵커리지 사이는 곧고, 그 바깥은 도로를 따라 휜다. */
export function bridgePath(road: LandData['road'], plan: Bridge): BridgePath {
  const [north, south] = plan.landings;
  const near = (p: LandData['road'][number]) => Math.abs(p[0] - plan.x) < 60 && p[1] > north - 12 && p[1] < south + 12;
  const first = road.findIndex((p, i) => near(p) && !near(road[(i - 1 + road.length) % road.length]));
  const line: [number, number, number, number][] = [];
  for (let i = first; near(road[i % road.length]); i++) line.push(road[i % road.length]);
  // 도로의 네 번째 값은 진행 방향의 오른쪽이 높아지는 정도이다. 여기서는 늘 남쪽으로 가고, 모델의 +x는 동쪽(왼쪽)이다.
  const flipped = line[0][1] > line[line.length - 1][1];
  if (flipped) line.reverse();

  const lengths = [0];
  for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const where = (value: number, of: (i: number) => number): [number, number] => {
    let i = 0;
    while (i < line.length - 2 && of(i + 1) < value) i++;
    return [i, (value - of(i)) / (of(i + 1) - of(i))];
  };
  const lerp = ([i, t]: [number, number], k: number) => line[i][k] + (line[i + 1][k] - line[i][k]) * t;
  const alongAt = (z: number) => {
    const [i, t] = where(z, (n) => line[n][1]);
    return lengths[i] + (lengths[i + 1] - lengths[i]) * t;
  };
  const middle = alongAt(0);
  const at = (along: number, hung: boolean): Joint => {
    const spot = where(along, (n) => lengths[n]);
    return { at: new Vector3(lerp(spot, 0), lerp(spot, 2), lerp(spot, 1)), along, s: along - middle, bank: lerp(spot, 3), hung };
  };
  const spread = (from: number, to: number, hung: boolean) => {
    const count = Math.round((to - from) / MODULE);
    return Array.from({ length: count }, (_, i) => at(from + ((to - from) * i) / count, hung));
  };
  const [a, b] = plan.anchors;
  const stops = [north, a, b, south].map(alongAt);
  const joints = [...spread(stops[0], stops[1], false), ...spread(stops[1], stops[2], true), at(stops[2], true), ...spread(stops[2], stops[3], false).slice(1), at(stops[3], false)];

  const forward = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  const modules = joints.slice(1).map((next, i) => {
    const start = joints[i];
    forward.subVectors(next.at, start.at);
    const length = forward.length();
    side.set(forward.z, 0, -forward.x).normalize();
    side.y = ((start.bank + next.bank) / 2) * (flipped ? 1 : -1);
    forward.divideScalar(length);
    up.crossVectors(forward, side).normalize();
    side.crossVectors(up, forward).normalize();
    return new Matrix4().makeBasis(side, up, forward.multiplyScalar(length / MODULE)).setPosition(start.at.clone().lerp(next.at, 0.5));
  });
  return { joints, modules };
}

/** 주케이블의 높이. 가운데는 포물선, 바깥은 앵커리지까지 조금 처진 곡선이고, 주탑 위에서는 새들을 따라 둥글게 넘어간다. */
export function cableHeight(z: number, plan: Bridge, middle: number): number {
  const tower = plan.towers[1];
  const side = plan.anchors[1] - tower;
  const peak = plan.towerTop - 0.65;
  const low = middle + plan.cableGap;
  const main = peak - low;
  const a = Math.abs(z);
  if (a <= tower) return low + main * ((tower - Math.hypot(tower - a, ROUND)) / tower) ** 2;
  const sag = main * (side / (2 * tower)) ** 2;
  const slope = (peak - SPLAY + 4 * sag) / side;
  const s = Math.hypot(a - tower, (ROUND * 2 * main) / tower / slope) / side;
  return peak - (peak - SPLAY) * s - 4 * sag * s * (1 - s);
}
