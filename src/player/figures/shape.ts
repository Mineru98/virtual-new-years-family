/**
 * 원래 모델의 꼭짓점을 옮겨서 모습마다 다른 체형과 얼굴을 만든다. 실행할 때와 빌드 스크립트가 같은 계산을 쓴다.
 * 좌표는 서 있는 자세의 미터 단위이고, 머리는 머리 뼈를 원점으로 한다.
 */
export interface Shape {
  /** 볼과 턱의 폭, 볼이 앞으로 나온 정도 */
  readonly cheek?: number;
  /** 눈의 크기와, 위아래(m), 좌우(m)로 옮기는 거리 */
  readonly eye?: number;
  readonly eyeUp?: number;
  readonly eyeOut?: number;
  /** 배가 나온 정도(m) */
  readonly belly?: number;
  /** 몸통의 폭. 어깨는 그대로이고 아래로 갈수록 넓어진다. */
  readonly skirt?: number;
  /** 어깨가 넓은 정도 */
  readonly shoulder?: number;
}

export type Point = [number, number, number];

/** 어느 부분의 꼭짓점인지에 따라 다르게 옮긴다. */
export type Region = 'head' | 'eye' | 'torso' | 'rest';

const smooth = (from: number, to: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const EYE: Point = [0.085, 0.136, 0.186];

/** 눈과 눈썹처럼 얼굴에 붙은 것은 같은 만큼 옮겨야 떨어지지 않는다. */
function face(shape: Shape, [x, y, z]: Point): Point {
  const cheek = shape.cheek ?? 0;
  if (cheek === 0) return [x, y, z];
  // 볼은 눈 아래에서 가장 통통하다.
  const low = smooth(0.24, 0.07, y) * smooth(-0.03, 0.05, y);
  const front = smooth(-0.08, 0.12, z);
  const wide = 1 + cheek * low * (0.35 + 0.65 * front);
  return [x * wide, y, z * (1 + cheek * 0.35 * low * front)];
}

/** origin은 그 부분의 기준점(머리 뼈 또는 몸의 원점)이다. 몸통에서는 가슴의 높이 chest(m)가 필요하다. */
export function reshape(shape: Shape, region: Region, point: Point, chest: number): Point {
  if (region === 'head') return face(shape, point);
  if (region === 'eye') {
    const side = Math.sign(point[0]) || 1;
    const k = shape.eye ?? 1;
    const center = face(shape, [EYE[0] * side, EYE[1], EYE[2]]);
    return [
      center[0] + side * (shape.eyeOut ?? 0) + (point[0] - EYE[0] * side) * k,
      center[1] + (shape.eyeUp ?? 0) + (point[1] - EYE[1]) * k,
      center[2] + (point[2] - EYE[2]) - Math.abs(shape.eyeOut ?? 0) * 0.5,
    ];
  }
  if (region === 'torso') {
    let [x, y, z] = point;
    const down = smooth(chest + 0.02, chest - 0.26, y);
    const core = 1 - smooth(0.17, 0.3, Math.abs(x));
    const belly = shape.belly ?? 0;
    if (belly) {
      const round = smooth(chest + 0.06, chest - 0.12, y) * smooth(chest - 0.42, chest - 0.2, y);
      z += belly * round * core * smooth(-0.1, 0.12, z);
      x *= 1 + belly * 1.6 * round * core;
    }
    const skirt = shape.skirt ?? 0;
    if (skirt) {
      x *= 1 + skirt * down * core;
      z *= 1 + skirt * down * core;
    }
    const shoulder = shape.shoulder ?? 0;
    if (shoulder) x *= 1 + shoulder * smooth(chest - 0.2, chest + 0.06, y) * core;
    return [x, y, z];
  }
  return point;
}
