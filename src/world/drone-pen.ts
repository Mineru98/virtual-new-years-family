/** 드론 한 대의 자리와 색. m과 q는 그림마다 뜻이 다른 움직임의 값이다. */
export interface Dot {
  x: number;
  y: number;
  z: number;
  color: number;
  /** 움직임에 쓰는 값 */
  m: number;
  /** 0이면 고른 빛, 1에 가까울수록 반짝거린다. */
  q: number;
}

export type Point = readonly [number, number];
export type Point3 = readonly [number, number, number];

export interface Style {
  /** 이웃한 드론 사이의 간격(m). 드론의 수에 맞춰 모두 같은 비율로 늘거나 준다. */
  gap?: number;
  color: string | ((x: number, y: number, t: number) => string);
  m?: number | ((x: number, y: number, t: number) => number);
  q?: number;
  z?: number;
}

const hex = new Map<string, number>();
const colorOf = (text: string): number => {
  let value = hex.get(text);
  if (value === undefined) hex.set(text, (value = Number.parseInt(text.slice(1), 16)));
  return value;
};

/** 두 색 사이의 색 */
export function blend(a: string, b: string, t: number): string {
  const x = colorOf(a);
  const y = colorOf(b);
  const k = Math.max(0, Math.min(1, t));
  const mix = (shift: number) => Math.round(((x >> shift) & 255) * (1 - k) + ((y >> shift) & 255) * k) << shift;
  return `#${(mix(16) | mix(8) | mix(0)).toString(16).padStart(6, '0')}`;
}

/** 여러 색을 고르게 이은 띠에서 t(0..1) 자리의 색 */
export function ramp(colors: readonly string[], t: number): string {
  const at = Math.max(0, Math.min(0.9999, t)) * (colors.length - 1);
  const i = Math.floor(at);
  return blend(colors[i], colors[i + 1], at - i);
}

/** 정해진 수의 드론으로 그림을 그린다. 선과 면을 고른 간격의 점으로 바꾼다. */
export class Pen {
  readonly dots: Dot[] = [];
  private shift: Point3 = [0, 0, 0];
  private size = 1;

  constructor(private readonly loose: number) {}

  /** 그다음에 그리는 것을 옮기고 키운다. */
  place(x: number, y: number, z = 0, size = 1): this {
    this.shift = [x, y, z];
    this.size = size;
    return this;
  }

  dot(x: number, y: number, z: number, { color, m = 0, q = 0 }: Style, t = 0): void {
    const { shift, size } = this;
    this.dots.push({
      x: x * size + shift[0],
      y: y * size + shift[1],
      z: z * size + shift[2],
      color: colorOf(typeof color === 'string' ? color : color(x, y, t)),
      m: typeof m === 'number' ? m : m(x, y, t),
      q,
    });
  }

  /** 꺾은선. 길이를 따라 고르게 놓고, 닫힌 선이면 끝을 겹치지 않는다. */
  line(points: readonly (Point | Point3)[], style: Style, closed = false): this {
    const list = closed ? [...points, points[0]] : points;
    const lengths = [0];
    const depth = (p: Point | Point3) => p[2] ?? style.z ?? 0;
    for (let i = 1; i < list.length; i++) lengths.push(lengths[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1], depth(list[i]) - depth(list[i - 1])));
    const total = lengths[lengths.length - 1];
    const gap = ((style.gap ?? 0.8) * this.loose) / this.size;
    const steps = Math.max(1, Math.round(total / gap));
    for (let k = 0, i = 1; k < (closed ? steps : steps + 1); k++) {
      const at = (k / steps) * total;
      while (i < list.length - 1 && lengths[i] < at) i++;
      const a = list[i - 1];
      const b = list[i];
      const t = (at - lengths[i - 1]) / Math.max(1e-6, lengths[i] - lengths[i - 1]);
      this.dot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, depth(a) + (depth(b) - depth(a)) * t, style, at / total);
    }
    return this;
  }

  /** 굵은 선. 나란한 선 여러 줄로 그린다. */
  stroke(points: readonly Point[], width: number, rows: number, style: Style): this {
    for (let row = 0; row < rows; row++) this.line(offset(points, (row / Math.max(1, rows - 1) - 0.5) * width), style);
    return this;
  }

  circle(cx: number, cy: number, r: number, style: Style, squash = 1): this {
    return this.line(arc(cx, cy, r, 0, Math.PI * 2, 64, squash), style, true);
  }

  /** 도형의 안쪽을 벌집처럼 고르게 채운다. */
  fill(outline: readonly Point[], style: Style, inset = 0.45): this {
    const gap = ((style.gap ?? 1.3) * this.loose) / this.size;
    let left = Infinity;
    let right = -Infinity;
    let low = Infinity;
    let high = -Infinity;
    for (const [x, y] of outline) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    const rise = gap * 0.866;
    const rows = Math.floor((high - low) / rise);
    const start = low + (high - low - rows * rise) / 2;
    const middle = (left + right) / 2;
    const half = Math.ceil((right - left) / gap / 2) + 1;
    for (let row = 0; row <= rows; row++) {
      const y = start + row * rise;
      for (let i = -half; i <= half; i++) {
        const x = middle + (i + (row % 2) * 0.5) * gap;
        if (inside(outline, x, y) && distanceTo(outline, x, y) > gap * inset) this.dot(x, y, style.z ?? 0, style, (y - low) / (high - low));
      }
    }
    return this;
  }

  /** 겉면이 닫힌 둥근 물체. at은 방향(단위 벡터)을 받아 겉면의 자리를 돌려준다. */
  solid(area: number, at: (nx: number, ny: number, nz: number) => Point3 | null, style: Style): this {
    const gap = (style.gap ?? 1.3) * this.loose;
    const count = Math.round((area * this.size * this.size) / (gap * gap * 0.866));
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      const p = at(Math.cos(a) * r, y, Math.sin(a) * r);
      if (p) this.dot(p[0], p[1], p[2], style, i / count);
    }
    return this;
  }
}

export function arc(cx: number, cy: number, r: number, from: number, to: number, steps = 32, squash = 1): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash] as const;
  });
}

/** 점들을 부드럽게 지나는 곡선 */
export function curve(points: readonly Point[], closed = false, steps = 10): Point[] {
  const n = points.length;
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const out: Point[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const spline = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([spline(0), spline(1)]);
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

function offset(points: readonly Point[], by: number): Point[] {
  if (by === 0) return [...points];
  const closed = Math.hypot(points[0][0] - points[points.length - 1][0], points[0][1] - points[points.length - 1][1]) < 1e-6;
  const n = points.length;
  return points.map((p, i) => {
    const before = i > 0 ? points[i - 1] : closed ? points[n - 2] : null;
    const after = i < n - 1 ? points[i + 1] : closed ? points[1] : null;
    const normal = (a: Point, b: Point): Point => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    };
    const n1 = before ? normal(before, p) : after ? normal(p, after) : ([0, 0] as const);
    const n2 = after ? normal(p, after) : n1;
    let x = n1[0] + n2[0];
    let y = n1[1] + n2[1];
    const l = Math.hypot(x, y) || 1;
    x /= l;
    y /= l;
    // 모서리에서도 선의 굵기가 같도록 늘인다.
    const k = by / Math.max(0.5, x * n1[0] + y * n1[1]);
    return [p[0] + x * k, p[1] + y * k];
  });
}

function inside(outline: readonly Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

function distanceTo(outline: readonly Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[j];
    const [bx, by] = outline[i];
    const ex = bx - ax;
    const ey = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, y - ay - ey * t));
  }
  return best;
}
