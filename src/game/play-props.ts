import { BoxGeometry, CapsuleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, type BufferGeometry, type Material, type Object3D } from 'three';
import type { WorldApi } from '../world/api';
import { createProp, setMoving } from './props';
import { bigStations, stations } from './yut-board';

const paint = (color: string, roughness = 0.8): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness });
const put = (group: Group, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
};

const named = (group: Group, name: string): Group => {
  group.name = name;
  return group;
};

/** 모델 파일(yut, yut-board, yut-mat, yut-piece, envelope, photo-frame)이 없을 때 대신 쓰는 간단한 모양 */
const simple: Record<string, () => Object3D> = {
  yut: () => {
    const group = new Group();
    for (let i = 0; i < 4; i++) {
      const stick = named(new Group(), `stick-${i + 1}`);
      // 반달 모양의 나무. 평평한 면이 위(+y)이고 z축을 따라 길다.
      put(stick, new CylinderGeometry(0.018, 0.018, 0.3, 14, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), paint('#6b4227', 0.6), 0, 0.009, 0);
      put(stick, new BoxGeometry(0.035, 0.002, 0.296), paint('#e2c08c', 0.7), 0, 0.009, 0);
      const marks = i === 0 ? [0] : [-0.09, 0, 0.09];
      for (const z of marks) for (const turn of i === 0 ? [0] : [0.7, -0.7]) put(stick, new BoxGeometry(0.004, 0.0024, i === 0 ? 0.05 : 0.03).rotateY(turn), paint(i === 0 ? '#b3362e' : '#3a2417'), 0, 0.0095, z);
      stick.position.x = (i - 1.5) * 0.06;
      group.add(stick);
    }
    return group;
  },
  'yut-board': () => {
    const group = new Group();
    put(group, new BoxGeometry(1.5, 0.02, 1.5), paint('#f0e4c8', 0.95), 0, 0.01, 0);
    const line = paint('#8a6a45', 0.9);
    for (const at of [-0.6, 0.6]) {
      put(group, new BoxGeometry(1.2, 0.004, 0.012), line, 0, 0.021, at);
      put(group, new BoxGeometry(0.012, 0.004, 1.2), line, at, 0.021, 0);
    }
    for (const turn of [Math.PI / 4, -Math.PI / 4]) put(group, new BoxGeometry(1.7, 0.004, 0.012).rotateY(turn), line, 0, 0.021, 0);
    const ink = paint('#2c3a5e', 0.8);
    const red = paint('#a5352f', 0.8);
    for (let i = 1; i < stations.length; i++) {
      const big = bigStations.includes(i);
      put(group, new CylinderGeometry(big ? 0.075 : 0.045, big ? 0.075 : 0.045, 0.006, 24), big ? red : ink, stations[i].x, 0.022, stations[i].z);
    }
    return group;
  },
  'yut-mat': () => {
    const group = new Group();
    put(group, new BoxGeometry(3.6, 0.03, 3.2), paint('#cba86a', 0.95), 0, 0.015, 0);
    for (const z of [-1.57, 1.57]) put(group, new BoxGeometry(3.6, 0.034, 0.07), paint('#7a2f2b', 0.9), 0, 0.017, z);
    for (const x of [-1.77, 1.77]) put(group, new BoxGeometry(0.07, 0.034, 3.2), paint('#7a2f2b', 0.9), x, 0.017, 0);
    return group;
  },
  'yut-piece': () => {
    const group = new Group();
    for (const [name, coat] of [['blue', '#2f5a93'], ['red', '#b8373b']] as const) {
      const sheep = named(new Group(), name);
      put(sheep, new CylinderGeometry(0.045, 0.05, 0.014, 20), paint(coat, 0.5), 0, 0.007, 0);
      put(sheep, new SphereGeometry(0.036, 14, 10).scale(1, 0.92, 1.18), paint(coat, 0.85), 0, 0.05, 0);
      put(sheep, new SphereGeometry(0.019, 12, 8), paint('#f3e6d2', 0.7), 0, 0.078, 0.034);
      for (const x of [-1, 1]) put(sheep, new TorusGeometry(0.009, 0.004, 6, 12).rotateY(Math.PI / 2), paint('#d8b36c', 0.5), x * 0.019, 0.08, 0.026);
      group.add(sheep);
    }
    return group;
  },
  envelope: () => {
    const group = new Group();
    put(group, new BoxGeometry(0.1, 0.2, 0.008), paint('#f6ecd9', 0.9));
    put(group, new BoxGeometry(0.1, 0.05, 0.0095), paint('#eadbbd', 0.9), 0, 0.075, 0);
    put(group, new BoxGeometry(0.012, 0.2, 0.0098), paint('#b3362e', 0.6));
    put(group, new CapsuleGeometry(0.009, 0.03, 4, 8).rotateZ(Math.PI / 2), paint('#b3362e', 0.6), 0, 0.02, 0.008);
    return group;
  },
  'photo-frame': () => {
    const group = new Group();
    const wood = paint('#8a5a36', 0.75);
    for (const x of [-1.22, 1.22]) put(group, new BoxGeometry(0.16, 2.1, 0.09), wood, x, 1.05, 0);
    put(group, new BoxGeometry(2.6, 0.24, 0.09), wood, 0, 1.98, 0);
    put(group, new BoxGeometry(2.6, 0.12, 0.09), wood, 0, 0.06, 0);
    const paper = paint('#f3e8d2', 0.9);
    paper.side = DoubleSide;
    put(group, new PlaneGeometry(1.5, 0.16), paper, 0, 1.98, 0.047);
    for (const x of [-1.2, 1.2]) for (const y of [1.86, 1.72]) put(group, new SphereGeometry(0.07, 12, 8), paint('#b8373b', 0.7), x + Math.sign(x) * 0.02, y, 0.06);
    return group;
  },
};

const hasMesh = (object: Object3D): boolean => {
  let found = false;
  object.traverse((node) => (found ||= node instanceof Mesh));
  return found;
};

/** 놀이에 쓰는 소품을 새로 만든다. 모델이 아직 없으면 간단한 모양으로 대신한다. */
export function playProp(world: WorldApi, name: string): Object3D {
  const made = createProp(world, name);
  return hasMesh(made) ? made : setMoving(new Group().add(simple[name]?.() ?? new Group()));
}
