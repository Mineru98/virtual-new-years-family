import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, RepeatWrapping, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WISHES_KEPT } from '../net/validate';
import { seeded } from './random';

/** 나무를 둘러싼 돌의 반지름(m). 사람은 이 안으로 들어가지 못한다. */
export const RING = 0.92;
/** 새끼줄을 묶는 가지의 수와 자리. 한 줄에 소원지를 네 장씩 건다. */
const LINES = 6;
const PER_LINE = WISHES_KEPT / LINES;
const HOOK = { r: 1.5, y: 2.16, sag: 0.32 };

/** 소원지가 걸리는 자리. at은 새끼줄에 닿는 위쪽 가운데이고, turn은 바라보는 방향이다. */
export interface PaperSpot {
  at: Vector3;
  turn: number;
}


function painted(geometry: BufferGeometry, paint: (x: number, y: number, z: number) => Color): BufferGeometry {
  const at = geometry.getAttribute('position');
  const colors = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) paint(at.getX(i), at.getY(i), at.getZ(i)).toArray(colors, i * 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/** 점들을 따라가는 관. 이음매의 꼭짓점은 두 벌이지만 법선이 같아서 매끄럽다. bark는 껍질 무늬가 둘레에 몇 번 되풀이되는지이다. */
function tube(points: readonly Vector3[], radii: readonly number[], sides: number, ridge = 0, bark = 1): BufferGeometry {
  const ring = sides + 1;
  const positions = new Float32Array(points.length * ring * 3);
  const uvs = new Float32Array(points.length * ring * 2);
  let length = 0;
  const index: number[] = [];
  const along = new Vector3();
  const across = new Vector3(1, 0, 0);
  const third = new Vector3();
  points.forEach((point, i) => {
    along.subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]).normalize();
    // 앞 마디의 방향을 조금씩만 돌려서 관이 꼬이지 않게 한다.
    if (i === 0 && Math.abs(along.x) > 0.8) across.set(0, 0, 1);
    across.addScaledVector(along, -across.dot(along)).normalize();
    third.crossVectors(along, across);
    if (i > 0) length += point.distanceTo(points[i - 1]);
    for (let k = 0; k < ring; k++) {
      const turn = (k / sides) * Math.PI * 2;
      const r = radii[i] * (1 + ridge * Math.cos(turn * 5 + i * 0.35) + ridge * 0.6 * Math.cos(turn * 3 - i * 0.5));
      const v = i * ring + k;
      uvs.set([(k / sides) * bark, length * 0.9], v * 2);
      positions[v * 3] = point.x + (across.x * Math.cos(turn) + third.x * Math.sin(turn)) * r;
      positions[v * 3 + 1] = point.y + (across.y * Math.cos(turn) + third.y * Math.sin(turn)) * r;
      positions[v * 3 + 2] = point.z + (across.z * Math.cos(turn) + third.z * Math.sin(turn)) * r;
      if (i < points.length - 1 && k < sides) index.push(v, v + 1, v + ring, v + 1, v + 1 + ring, v + ring);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < points.length; i++) {
    const [a, b] = [i * ring, i * ring + sides];
    along.fromBufferAttribute(normals, a).add(across.fromBufferAttribute(normals, b)).normalize();
    for (const v of [a, b]) normals.setXYZ(v, along.x, along.y, along.z);
  }
  return geometry;
}

/** 새끼줄을 묶는 자리. 0번 줄이 나무의 앞(+z)에 온다. */
const hook = (i: number): Vector3 => {
  const turn = ((i - 0.5) / LINES) * Math.PI * 2;
  return new Vector3(Math.sin(turn) * HOOK.r, HOOK.y, Math.cos(turn) * HOOK.r);
};
const onLine = (line: number, t: number): Vector3 => hook(line).lerp(hook(line + 1), t).setY(HOOK.y - HOOK.sag * 4 * t * (1 - t));

/** 소원지의 자리 24곳. 앞에서 가까운 순서이고, 나무의 앞은 +z이다. */
export const paperSpots: readonly PaperSpot[] = Array.from({ length: WISHES_KEPT }, (_, i) => {
  const t = 0.14 + ((i % PER_LINE) * 0.72) / (PER_LINE - 1);
  const at = onLine(Math.floor(i / PER_LINE), t);
  return { at, turn: Math.atan2(at.x, at.z) };
}).sort((a, b) => Math.abs(a.turn) - Math.abs(b.turn) || a.turn - b.turn);

export interface WishTreeModel {
  /** 꼭짓점에 색을 칠한 한 덩어리: 줄기와 가지, 새끼줄, 둘레의 돌, 팻말 */
  geometry: BufferGeometry;
  /** 가지에 단 작은 전구의 자리 */
  bulbs: Vector3[];
  /** 팻말의 글씨를 붙이는 자리 */
  sign: PaperSpot;
}

/** 잎이 진 늙은 당산나무. 굵은 가지 여섯이 새끼줄의 매듭을 지나 하늘로 뻗는다. */
export function buildWishTree(): WishTreeModel {
  const random = seeded(2027);
  const spread = (size: number): number => (random() - 0.5) * 2 * size;
  const parts: BufferGeometry[] = [];
  const bulbs: Vector3[] = [];
  const color = new Color();
  const dark = new Color('#574b42');
  const light = new Color('#9b8d7e');
  const bark = (x: number, y: number, z: number): Color => {
    const grain = Math.sin(x * 41 + y * 7) * Math.sin(z * 37 - y * 5) * 0.5 + 0.5;
    return color.copy(dark).lerp(light, 0.2 + 0.45 * grain + Math.min(0.25, y * 0.04));
  };
  const wood = (points: Vector3[], radii: number[], sides: number, ridge = 0) => void parts.push(painted(tube(points, radii, sides, ridge, Math.max(1, Math.round(radii[0] * 9))), bark));
  /** 굵은 가지. 매듭을 지나는 자리에서 꺾이지 않고 부드럽게 휜다. */
  const limb = (points: Vector3[], radii: [number, number], sides: number) => {
    const curve = new CatmullRomCurve3(points, false, 'centripetal').getPoints(points.length * 2);
    wood(curve, curve.map((_, i) => radii[0] + (radii[1] - radii[0]) * (i / (curve.length - 1)) ** 0.8), sides, 0.05);
  };

  /** 가지 하나를 뻗고, 끝과 중간에서 더 가는 가지로 갈라진다. */
  const grow = (from: Vector3, heading: Vector3, length: number, radius: number, depth: number): void => {
    const steps = [0, 0, 4, 3, 2, 1][depth];
    const points = [from.clone()];
    const radii = [radius];
    const dir = heading.clone().normalize();
    for (let i = 1; i <= steps; i++) {
      // 느티나무처럼 부챗살로 퍼지며 위를 향한다.
      dir.add(new Vector3(spread(0.2), 0.1 + spread(0.12), spread(0.2))).normalize();
      points.push(points[i - 1].clone().addScaledVector(dir, length / steps));
      radii.push(Math.max(0.006, radius * (1 - (0.45 * i) / steps)));
    }
    wood(points, radii, [0, 0, 5, 4, 3, 3][depth]);
    if (depth >= 2 && depth <= 4 && random() < 0.5) bulbs.push(points[steps].clone().add(new Vector3(0, -0.05, 0)));
    if (depth === 5) return;
    const children = depth === 4 ? 2 : 3;
    for (let i = 0; i < children; i++) {
      const start = i === children - 1 ? points[Math.max(1, steps - 1)] : points[steps];
      const side = new Vector3(spread(1), spread(0.5), spread(1)).cross(dir).normalize();
      grow(start, dir.clone().addScaledVector(side, 0.45 + random() * 0.35), length * (0.62 + random() * 0.16), radii[steps] * 0.8, depth + 1);
    }
  };

  // 줄기: 뿌리목이 넓고 골이 졌으며, 조금 비스듬하다.
  const trunk = [0, 0.14, 0.42, 0.8, 1.15, 1.5, 1.66, 1.74].map((y) => new Vector3(Math.sin(y * 1.9) * 0.07, y - 0.1, Math.cos(y * 1.6) * 0.05 - 0.05));
  wood(trunk, [0.56, 0.42, 0.33, 0.29, 0.3, 0.33, 0.24, 0.01], 14, 0.07);
  const crown = trunk[5];
  for (let i = 0; i < LINES; i++) {
    const knot = hook(i);
    const out = new Vector3(knot.x, 0, knot.z).normalize();
    const bend = crown.clone().lerp(knot, 0.5).add(new Vector3(spread(0.08), 0.12, spread(0.08)));
    const far = knot.clone().addScaledVector(out, 0.55 + random() * 0.25).add(new Vector3(spread(0.15), 0.75 + random() * 0.3, spread(0.15)));
    const root = crown.clone().addScaledVector(out, 0.1);
    limb([root.clone().add(new Vector3(0, -0.5, 0)), root, bend, knot, far], [0.19, 0.075], 8);
    for (let k = 0; k < 3; k++) grow(k === 2 ? knot.clone().lerp(far, 0.5) : far, out.clone().multiplyScalar(0.55).add(new Vector3(spread(0.6), 0.75, spread(0.6))), 1.05 + random() * 0.3, 0.062, 2);
  }
  // 가운데로 곧게 오르는 가지
  const top = crown.clone().add(new Vector3(0.1, 1.5, 0.05));
  limb([crown.clone().add(new Vector3(0, -0.5, 0)), crown.clone().add(new Vector3(-0.05, 0.7, 0.06)), top], [0.23, 0.09], 8);
  for (let k = 0; k < 4; k++) grow(top, new Vector3(Math.sin(k * 1.6) * 0.6, 1, Math.cos(k * 1.6) * 0.6), 1.15 + random() * 0.3, 0.07, 2);

  // 새끼줄: 줄기에 세 바퀴 감고, 가지 사이로 늘어뜨린다. 꼰 결은 굵기와 색을 번갈아 바꿔서 보인다.
  const straw = new Color('#bfa574');
  const shade = new Color('#86704a');
  const twisted = (points: Vector3[], thick: number) => {
    const rope = tube(points, points.map((_, i) => thick * (i % 2 ? 0.8 : 1.15)), 5);
    let i = 0;
    parts.push(painted(rope, () => color.copy(straw).lerp(shade, Math.floor(i++ / 5) % 2 ? 0.55 : 0)));
  };
  twisted(Array.from({ length: 91 }, (_, i) => new Vector3(Math.sin(i * 0.21) * 0.325 + 0.06, 0.78 + i * 0.0021, Math.cos(i * 0.21) * 0.325 - 0.03)), 0.024);
  for (let line = 0; line < LINES; line++) twisted(Array.from({ length: 23 }, (_, i) => onLine(line, i / 22)), 0.017);

  // 둘레의 돌과 그 안의 흙
  const stone = new Color();
  const soil = new Color('#5a4838');
  parts.push(painted(new CylinderGeometry(RING * 0.72, RING, 0.2, 20, 1).translate(0, 0.06, 0), () => soil));
  for (let i = 0; i < 15; i++) {
    const turn = (i / 15) * Math.PI * 2 + spread(0.05);
    const size = 0.17 + random() * 0.05;
    const rock = new SphereGeometry(size, 7, 5).scale(1.12, 0.92 + random() * 0.25, 0.9).rotateY(random() * 6);
    const gray = 0.36 + random() * 0.16;
    parts.push(painted(rock.translate(Math.sin(turn) * RING, 0.05, Math.cos(turn) * RING), (_, y) => stone.setRGB(gray * 1.04, gray, gray * 0.94).multiplyScalar(0.55 + Math.max(0, y) * 2)));
  }

  // 팻말
  const board = new Color('#7a5534');
  const signAt = new Vector3(-0.95, 0.62, RING + 0.12);
  parts.push(painted(new CylinderGeometry(0.03, 0.035, 0.75, 7).translate(signAt.x, 0.3, signAt.z - 0.03), () => board));
  parts.push(painted(new BoxGeometry(0.62, 0.25, 0.03).translate(signAt.x, signAt.y, signAt.z), () => board));

  const geometry = mergeGeometries(parts);
  if (!geometry) throw new Error('소원나무를 만들지 못했습니다');
  geometry.computeBoundingSphere();
  return { geometry, bulbs, sign: { at: signAt, turn: 0 } };
}


/** 세로로 갈라진 나무껍질. 가지의 색에 곱한다. 좌우와 위아래가 이어진다. */
export function barkTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    const random = seeded(11);
    context.fillStyle = '#d8d2ca';
    context.fillRect(0, 0, size, size);
    context.lineCap = 'round';
    for (let i = 0; i < 420; i++) {
      const [x, y] = [random() * size, random() * size];
      const length = 14 + random() * 60;
      const bend = (random() - 0.5) * 9;
      context.strokeStyle = random() < 0.62 ? `rgb(62 50 42 / ${0.12 + random() * 0.3})` : `rgb(255 250 240 / ${0.1 + random() * 0.22})`;
      context.lineWidth = 0.8 + random() * 3.4;
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
          context.beginPath();
          context.moveTo(x + dx, y + dy);
          context.quadraticCurveTo(x + dx + bend, y + dy + length / 2, x + dx + bend * 0.3, y + dy + length);
          context.stroke();
        }
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
