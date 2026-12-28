/**
 * 윷판의 자리. 1..20은 오른쪽 아래의 참먹이 다음 자리에서 시작해 시계 반대 방향으로 도는 바깥 길이고 20이 참먹이이다.
 * 21..25는 모(5)에서 가운데(23)를 지나 찌모(15)로 가는 길, 26, 27, 23, 28, 29는 뒷모(10)에서 가운데를 지나 참먹이로 가는 길이다.
 * 0은 아직 나가지 않은 말, 30은 난 말이다.
 */
export const HOME = 0;
export const DONE = 30;
export const START = 20;
export const CENTER = 23;

/** 크게 그리는 다섯 자리 */
export const bigStations: readonly number[] = [5, 10, 15, START, CENTER];

const next: readonly number[] = (() => {
  const list = Array.from({ length: DONE + 1 }, (_, i) => i + 1);
  list[START] = DONE;
  list[25] = 15;
  list[29] = START;
  list[DONE] = DONE;
  // 뒷모에서 온 말은 가운데를 지나 28로 간다. 모에서 온 말은 24로 가며, 아래의 path가 가려 준다.
  list[27] = CENTER;
  return list;
})();

/** 멈춰 있던 말이 지름길로 들어서는 자리 */
const shortcut: Readonly<Record<number, number>> = { 5: 21, 10: 26, [CENTER]: 28 };

const before: Readonly<Record<number, number>> = { 1: START, 21: 5, 26: 10, 28: CENTER };

/** 말이 steps칸 가는 동안 밟는 자리를 차례로 돌려준다. 마지막이 도착하는 자리이다. steps가 -1이면 한 칸 물러난다. */
export function path(from: number, steps: number): number[] {
  if (from === DONE || steps === 0) return [];
  if (steps < 0) return from === HOME ? [] : [before[from] ?? from - 1];
  const stops: number[] = [];
  let at = from;
  let previous = 0;
  for (let i = 0; i < steps && at !== DONE; i++) {
    const to = i === 0 ? (shortcut[at] ?? next[at]) : at === CENTER ? (previous === 27 ? 28 : 24) : next[at];
    previous = at;
    at = to;
    stops.push(at);
  }
  return stops;
}

/** 참먹이까지 남은 칸 수. 지름길로 갈 때의 거리이며, 어느 말이 앞서 있는지 견줄 때 쓴다. */
export function remaining(from: number): number {
  let at = from;
  let count = 0;
  while (at !== DONE && count < 40) {
    at = path(at, 1)[0];
    count++;
  }
  return count;
}

export interface Spot2 {
  x: number;
  z: number;
}

/** 판의 반지름처럼 쓰는 길이(m): 가운데에서 바깥 길까지. 모델(assets-src/3d-builds/yut-board/stations.json)과 같은 값이다. */
const EDGE = 0.6;
const MID = EDGE / 3;

/** 판의 가운데를 기준으로 한 자리(m). x는 오른쪽, z는 청 편이 앉은 쪽(판의 아래쪽)이다. */
export const stations: readonly Spot2[] = (() => {
  const list: Spot2[] = [{ x: EDGE + 0.22, z: EDGE }];
  const step = (2 * EDGE) / 5;
  for (let i = 1; i <= 5; i++) list[i] = { x: EDGE, z: EDGE - step * i };
  for (let i = 1; i <= 5; i++) list[5 + i] = { x: EDGE - step * i, z: -EDGE };
  for (let i = 1; i <= 5; i++) list[10 + i] = { x: -EDGE, z: -EDGE + step * i };
  for (let i = 1; i <= 5; i++) list[15 + i] = { x: -EDGE + step * i, z: EDGE };
  list[21] = { x: MID * 2, z: -MID * 2 };
  list[22] = { x: MID, z: -MID };
  list[CENTER] = { x: 0, z: 0 };
  list[24] = { x: -MID, z: MID };
  list[25] = { x: -MID * 2, z: MID * 2 };
  list[26] = { x: -MID * 2, z: -MID * 2 };
  list[27] = { x: -MID, z: -MID };
  list[28] = { x: MID, z: MID };
  list[29] = { x: MID * 2, z: MID * 2 };
  return list;
})();
