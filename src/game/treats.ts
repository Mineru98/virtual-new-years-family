import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MOVING_LAYER } from '../core/engine';
import { treats, type Shape } from '../world/indoors/menu';

/** 색을 꼭짓점에 칠해서 한 번에 그린다. */
function tinted(geometry: BufferGeometry, hex: string, x = 0, y = 0, z = 0): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  plain.deleteAttribute('uv');
  plain.translate(x, y, z);
  const { r, g, b } = new Color(hex);
  const count = plain.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  plain.setAttribute('color', new BufferAttribute(colors, 3));
  return plain;
}

const turned = (points: readonly (readonly [number, number])[], hex: string, sides = 14, x = 0, y = 0, z = 0): BufferGeometry => tinted(new LatheGeometry(points.map(([r, h]) => new Vector2(r, h)), sides), hex, x, y, z);
const ball = (r: number, hex: string, x: number, y: number, z: number, squash = 1): BufferGeometry => tinted(new SphereGeometry(r, 10, 7).scale(1, squash, 1), hex, x, y, z);

/** 원점은 물건의 바닥 가운데이다. */
const shapes: Record<Shape, (color: string) => BufferGeometry[]> = {
  mug: (color) => [turned([[0.001, 0], [0.03, 0], [0.036, 0.075], [0.032, 0.075], [0.03, 0.064]], '#f4efe4'), turned([[0.031, 0.064], [0.001, 0.0645]], color), tinted(new TorusGeometry(0.02, 0.005, 6, 10), '#f4efe4', 0.043, 0.04, 0)],
  glass: (color) => [turned([[0.001, 0], [0.026, 0], [0.034, 0.1], [0.001, 0.1]], color), tinted(new CylinderGeometry(0.003, 0.003, 0.14, 5).rotateZ(0.2), '#e8574a', 0.008, 0.1, 0)],
  bread: (color) => [ball(0.055, color, 0, 0.03, 0, 0.58), ball(0.04, '#e0ad66', 0, 0.042, 0.006, 0.5)],
  cake: (color) => [turned([[0.001, 0], [0.07, 0], [0.075, 0.006], [0.001, 0.007]], '#ffffff'), turned([[0.045, 0], [0.045, 0.05], [0.001, 0.05]], color, 14, 0, 0.007, 0), turned([[0.046, 0.02], [0.046, 0.028]], '#e8a0a8', 14, 0, 0.007, 0), ball(0.014, '#d8343a', 0, 0.066, 0)],
  cone: (color) => [turned([[0.004, 0], [0.03, 0.1], [0.001, 0.1]], '#d9a05a', 9), ball(0.038, color, 0, 0.118, 0), ball(0.032, color, 0, 0.158, 0)],
  bowl: (color) => [turned([[0.001, 0], [0.05, 0], [0.095, 0.05], [0.1, 0.062], [0.09, 0.056]], '#3a312c', 18), turned([[0.091, 0.052], [0.001, 0.053]], color, 18), ...[[0.03, 0.02], [-0.04, 0.01], [0.0, -0.04], [-0.01, 0.05]].map(([x, z], i) => ball(0.017, i % 2 ? '#6f9a4a' : '#d8a88c', x, 0.052, z, 0.45))],
  plate: (color) => [turned([[0.001, 0], [0.07, 0], [0.13, 0.016], [0.125, 0.012], [0.001, 0.01]], '#eef2ee', 20), ...Array.from({ length: 9 }, (_, i) => ball(0.026, i % 3 === 2 ? '#7aa05a' : color, Math.cos(i * 2.4) * 0.024 * Math.sqrt(i + 0.5), 0.02, Math.sin(i * 2.4) * 0.028 * Math.sqrt(i + 0.5), 0.45))],
  cup: (color) => [turned([[0.001, 0], [0.035, 0], [0.05, 0.095], [0.001, 0.09]], color), turned([[0.0505, 0.085], [0.052, 0.098], [0.046, 0.098]], '#f6f0e2')],
  bag: (color) => [tinted(new IcosahedronGeometry(0.075, 1).scale(0.8, 1.05, 0.42), color, 0, 0.075, 0), ball(0.03, '#fbf0d0', 0, 0.075, 0.018, 1)],
  orange: (color) => [ball(0.036, color, 0, 0.032, 0, 0.88), ball(0.006, '#4f7a34', 0, 0.064, 0)],
  pack: (color) => [tinted(new IcosahedronGeometry(0.05, 1).scale(0.9, 1.1, 0.35), color, 0, 0.055, 0)],
  bouquet: (color) => [
    turned([[0.012, 0], [0.028, 0.08], [0.085, 0.24], [0.001, 0.2]], '#f1e4d0', 10),
    ...Array.from({ length: 13 }, (_, i) => ball(0.03, [color, '#ffffff', '#f2c44e'][i % 3], Math.cos(i * 2.4) * 0.021 * Math.sqrt(i), 0.25 - i * 0.004, Math.sin(i * 2.4) * 0.021 * Math.sqrt(i), 0.75)),
    ...Array.from({ length: 6 }, (_, i) => ball(0.026, '#4f7f49', Math.cos(i) * 0.082, 0.215, Math.sin(i) * 0.082, 0.6)),
  ],
  doll: (color) => {
    const rabbit = color === '#f4e6ea';
    const ears = rabbit ? [-0.025, 0.025].map((x) => ball(0.016, color, x, 0.235, 0, 2.6)) : [-0.045, 0.045].map((x) => ball(0.022, color, x, 0.21, 0));
    return [ball(0.062, color, 0, 0.065, 0, 1.05), ball(0.056, color, 0, 0.165, 0), ...ears, ball(0.022, '#fff4e4', 0, 0.152, 0.046, 0.8), ball(0.007, '#2a2020', -0.02, 0.174, 0.05), ball(0.007, '#2a2020', 0.02, 0.174, 0.05), ...[-0.06, 0.06].map((x) => ball(0.022, color, x, 0.085, 0.025)), ...[-0.032, 0.032].map((x) => ball(0.026, color, x, 0.022, 0.05))];
  },
  note: (color) => [tinted(new CylinderGeometry(0.075, 0.075, 0.016, 4, 1).rotateY(Math.PI / 4).scale(0.85, 1, 1.15), color, 0, 0.01, 0), tinted(new CylinderGeometry(0.028, 0.028, 0.004, 16), '#f2c14b', 0, 0.02, 0)],
};

const known = new Map<number, BufferGeometry>();
const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });

/** 손에 들거나 상에 놓는 물건 하나 */
export function createTreat(): Group {
  const group = new Group();
  const mesh = new Mesh(undefined, material);
  mesh.name = 'treat';
  mesh.castShadow = true;
  mesh.layers.enable(MOVING_LAYER);
  group.add(mesh);
  group.visible = false;
  return group;
}

export function dressTreat(group: Group, index: number): void {
  const { shape, color } = treats[index] ?? treats[0];
  let geometry = known.get(index);
  if (!geometry) {
    geometry = mergeGeometries(shapes[shape](color)) ?? new BufferGeometry();
    known.set(index, geometry);
  }
  (group.children[0] as Mesh).geometry = geometry;
}
