/** 가족사진에서 설 자리를 정한다. 화면이나 게임과 관계없는 계산만 한다. */

export interface Sitter {
  id: string;
  /** 모자까지 잰 키(m) */
  height: number;
  x: number;
  z: number;
}

/** 옆 사람과의 간격(m). 앞줄은 바닥에 앉는다. */
const GAP = { front: 0.74, back: 0.7 } as const;
/** 앞줄이 뒷줄보다 앞으로 나온 거리(m) */
const DEPTH = 0.78;
/** 양끝이 카메라 쪽으로 휘어 드는 정도 */
const BEND = 0.075;

/** 앞줄에 서는 사람 수. 세 명까지는 한 줄로 서고, 그보다 많으면 작은 사람들이 앞에 앉는다. 모든 화면에서 같도록 사람 수만으로 정한다. */
export const frontCount = (total: number): number => (total <= 3 ? 0 : Math.floor(total / 2));

/**
 * 키를 보고 줄을 세운다. 작은 사람들이 앞줄에 앉아서 뒷줄의 얼굴이 모두 보인다. 돌려주는 순서가 GameEvent의 line이고, 앞의 frontCount명이 앞줄이다.
 * 줄 안에서는 큰 사람이 가운데에 서고, 지금 왼쪽에 있는 사람이 왼쪽에 서서 서로 지나치지 않게 한다.
 * heading은 사람들이 바라볼 방향이다.
 */
export function lineUp(sitters: readonly Sitter[], heading: number): string[] {
  const across = ({ x, z }: Sitter) => x * Math.cos(heading) - z * Math.sin(heading);
  const byHeight = [...sitters].sort((a, b) => a.height - b.height || (a.id < b.id ? -1 : 1));
  const front = frontCount(sitters.length);
  return [byHeight.slice(0, front), byHeight.slice(front)].flatMap((row) => arrange(row, across)).map(({ id }) => id);
}

/** 한 줄 안의 순서. 0번이 사람들이 보기에 가장 왼쪽이다. */
function arrange(row: Sitter[], across: (sitter: Sitter) => number): Sitter[] {
  const spots: Sitter[] = new Array<Sitter>(row.length);
  // 가운데 자리부터 바깥쪽으로 큰 사람을 채운다. 가운데에서 같은 거리에 있는 두 자리는 지금 서 있는 쪽을 따른다.
  const tall = [...row].sort((a, b) => b.height - a.height || (a.id < b.id ? -1 : 1));
  const middle = (row.length - 1) / 2;
  const order = row.map((_, i) => i).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b);
  for (let i = 0; i < order.length; ) {
    const pair = i + 1 < order.length && Math.abs(Math.abs(order[i] - middle) - Math.abs(order[i + 1] - middle)) < 1e-6;
    if (!pair) {
      spots[order[i]] = tall[i];
      i++;
      continue;
    }
    const [one, two] = [tall[i], tall[i + 1]];
    const oneLeft = across(one) >= across(two);
    // 번호가 작은 자리가 왼쪽(across가 큰 쪽)이다.
    spots[order[i]] = oneLeft ? one : two;
    spots[order[i + 1]] = oneLeft ? two : one;
    i += 2;
  }
  return spots;
}

export interface Place {
  x: number;
  z: number;
  /** 가운데의 카메라를 향해 조금씩 몸을 돌린다. */
  heading: number;
  front: boolean;
}

/** line에서 index번째 사람이 설 자리. at은 뒷줄의 가운데이고 heading은 카메라 쪽이다. */
export function placeOf(index: number, total: number, at: readonly [number, number, number], heading: number): Place {
  const front = frontCount(total);
  const inFront = index < front;
  const size = inFront ? front : total - front;
  const order = inFront ? index : index - front;
  // 두 줄의 사람 수가 같으면 앞줄을 반 칸 옮겨서, 앞사람이 뒷사람의 얼굴을 가리지 않게 한다.
  const stagger = inFront && size === total - front ? GAP.back / 2 : 0;
  const left = ((size - 1) / 2 - order) * (inFront ? GAP.front : GAP.back) + stagger;
  const ahead = (inFront ? DEPTH : 0) + BEND * left * left;
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  return { x: at[0] + cos * left + sin * ahead, z: at[2] - sin * left + cos * ahead, heading: heading - left * 0.075, front: inFront };
}

/** 모두 담기는 카메라의 거리와 높이(m). aspect는 화면의 가로를 세로로 나눈 값, fov는 위아래 시야각(도)이다. */
export function cameraFor(total: number, aspect: number, fov: number): { back: number; up: number; look: number } {
  const front = frontCount(total);
  const wide = (Math.max(total - front, front) - 1) * GAP.back + 1.5;
  const tall = 2.5;
  const tan = Math.tan((fov * Math.PI) / 360);
  const back = Math.max(wide / (2 * tan * aspect * 0.92), tall / (2 * tan * 0.86), 2.6);
  return { back: back + (front > 0 ? DEPTH : 0), up: 1.24, look: 1.12 + Math.min(0.5, back * 0.055) };
}
