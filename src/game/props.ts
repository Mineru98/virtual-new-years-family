import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { MOVING_LAYER } from '../core/engine';
import type { WorldApi } from '../world/api';

const paint = (color: string, roughness = 0.75, metalness = 0): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness, metalness });
const add = (group: Group, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
};
const lathe = (points: [number, number][], segments = 20): LatheGeometry => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), segments);

/** 모델 파일이 아직 없을 때 대신 쓰는 간단한 모양. 원점은 바닥 가운데이다. */
const standIns: Record<string, () => Object3D> = {
  'campfire-pot': () => {
    const group = new Group();
    const stone = paint('#6b655f');
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      add(group, new IcosahedronGeometry(0.13, 0).scale(1, 0.75, 1), stone, Math.cos(angle) * 0.52, 0.06, Math.sin(angle) * 0.52).rotation.y = i;
    }
    const log = paint('#4a3223');
    for (let i = 0; i < 4; i++) {
      const mesh = add(group, new CylinderGeometry(0.055, 0.06, 0.7, 8).rotateZ(Math.PI / 2.6), log, 0, 0.16, 0);
      mesh.rotation.y = (i / 4) * Math.PI * 2;
    }
    return group;
  },
  bench: () => {
    const group = new Group();
    const wood = paint('#9a6b42');
    for (const z of [-0.14, 0, 0.14]) add(group, new BoxGeometry(1.7, 0.045, 0.12), wood, 0, 0.398, z);
    add(group, new BoxGeometry(1.7, 0.12, 0.04), wood, 0, 0.62, -0.25);
    for (const x of [-0.7, 0.7]) {
      add(group, new BoxGeometry(0.07, 0.38, 0.4), paint('#37332f'), x, 0.19, 0);
      add(group, new BoxGeometry(0.05, 0.36, 0.04), paint('#37332f'), x, 0.52, -0.23);
    }
    return group;
  },
  'letter-box': () => {
    const group = new Group();
    const red = paint('#b4332c', 0.45);
    add(group, new BoxGeometry(0.42, 0.95, 0.36), red, 0, 0.62, 0);
    add(group, new CylinderGeometry(0.21, 0.21, 0.36, 20, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).rotateX(0), red, 0, 1.09, 0);
    add(group, new BoxGeometry(0.28, 0.035, 0.02), paint('#2a1a16'), 0, 0.95, 0.182);
    add(group, new BoxGeometry(0.5, 0.15, 0.44), paint('#6f6a64'), 0, 0.075, 0);
    return group;
  },
  'lucky-pouch': () => {
    const group = new Group();
    const silk = paint('#c23a3f', 0.5);
    add(group, lathe([[0, 0], [0.12, 0.005], [0.165, 0.06], [0.15, 0.14], [0.07, 0.2], [0.055, 0.215], [0.1, 0.26]]), silk);
    add(group, new TorusGeometry(0.062, 0.012, 8, 20).rotateX(Math.PI / 2), paint('#eec069', 0.35, 0.4), 0, 0.208, 0);
    add(group, new SphereGeometry(0.02, 10, 8), paint('#eec069', 0.35, 0.4), 0.075, 0.16, 0.06);
    return group;
  },
  tteokguk: () => {
    const group = new Group();
    add(group, lathe([[0, 0], [0.06, 0], [0.062, 0.018], [0.1, 0.045], [0.118, 0.085], [0.11, 0.085], [0.092, 0.05], [0, 0.04]], 28), paint('#efe9dc', 0.35));
    add(group, new CylinderGeometry(0.106, 0.106, 0.004, 28), paint('#f0e2bd', 0.3), 0, 0.07, 0);
    for (let i = 0; i < 7; i++) add(group, new CylinderGeometry(0.024, 0.024, 0.008, 14).scale(1, 1, 0.65), paint('#fffdf6', 0.5), Math.cos(i * 2.4) * 0.058, 0.074, Math.sin(i * 2.4) * 0.058).rotation.y = i;
    add(group, new BoxGeometry(0.05, 0.004, 0.012), paint('#e7b43c'), 0.01, 0.08, 0.01);
    add(group, new BoxGeometry(0.045, 0.004, 0.01), paint('#3f6b35'), -0.01, 0.082, -0.015).rotation.y = 0.8;
    return group;
  },
  sparkler: () => {
    const group = new Group();
    add(group, new CylinderGeometry(0.0035, 0.0035, 0.2, 6).translate(0, 0.1, 0), paint('#8b8b88', 0.4, 0.8));
    add(group, new CylinderGeometry(0.007, 0.007, 0.26, 8).translate(0, 0.33, 0), paint('#6a625c'));
    return group;
  },
  kite: () => {
    // 가운데에 구멍이 있는 방패연
    const shape = new Shape([new Vector2(-0.36, -0.46), new Vector2(0.36, -0.46), new Vector2(0.36, 0.46), new Vector2(-0.36, 0.46)]);
    shape.holes.push(new Path().absarc(0, 0, 0.12, 0, Math.PI * 2, true));
    const group = new Group();
    const paper = paint('#f6efe0', 0.8);
    paper.side = DoubleSide;
    add(group, new ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false, curveSegments: 20 }), paper);
    const red = paint('#c0392f', 0.8);
    red.side = DoubleSide;
    add(group, new PlaneGeometry(0.72, 0.14), red, 0, 0.39, 0.006);
    const blue = paint('#28508c', 0.8);
    blue.side = DoubleSide;
    add(group, new PlaneGeometry(0.72, 0.14), blue, 0, -0.39, 0.006);
    for (const turn of [0.9, -0.9]) add(group, new CylinderGeometry(0.005, 0.005, 1.15, 5), paint('#a8804c'), 0, 0, -0.006).rotation.z = turn * 0.72;
    return group;
  },
  'sky-lantern': () => {
    const group = new Group();
    const paper = paint('#ffd9a0', 0.9);
    paper.side = DoubleSide;
    add(group, lathe([[0.15, 0], [0.2, 0.14], [0.225, 0.3], [0.19, 0.44], [0.1, 0.52], [0, 0.54]], 18), paper);
    return group;
  },
  stone: () => new Mesh(new IcosahedronGeometry(0.2, 2).scale(1, 0.42, 0.85), paint('#8c877f', 0.9)),
};

const hasMesh = (object: Object3D): boolean => {
  let found = false;
  object.traverse((node) => (found ||= node instanceof Mesh));
  return found;
};

/** 이름에 맞는 소품을 새로 만든다. 모델이 없으면 간단한 모양으로 대신해서 게임이 멈추지 않는다. */
export function createProp(world: WorldApi, name: string): Object3D {
  let object: Object3D | null = null;
  try {
    object = world.prop(name);
  } catch {
    // 모델 파일에 이 소품이 아직 없다.
  }
  if (!object || !hasMesh(object)) object = standIns[name]?.() ?? new Group();
  const group = new Group().add(object);
  setMoving(group);
  return group;
}

/** 움직이는 물체의 층에 넣는다. 물에 비칠 풍경을 찍을 때 빠진다. */
export function setMoving(object: Object3D): Object3D {
  object.traverse((node) => node.layers.set(MOVING_LAYER));
  return object;
}

/** 소품에서 가장 큰 메시 하나를 꺼낸다. 여러 개를 한 번에 그릴 때(InstancedMesh) 쓴다. 크기와 위치는 모양에 구워 넣는다. */
export function mainMesh(object: Object3D): { geometry: BufferGeometry; material: Material | Material[] } | null {
  object.updateMatrixWorld(true);
  let best: Mesh | null = null;
  let most = 0;
  object.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const count = (node.geometry as BufferGeometry).getAttribute('position').count;
    if (count <= most) return;
    most = count;
    best = node;
  });
  const mesh = best as Mesh<BufferGeometry, Material | Material[]> | null;
  if (!mesh) return null;
  const geometry = mesh.geometry.clone();
  // 압축된 정수 좌표에는 행렬을 바로 곱할 수 없으므로 실수로 바꾼다.
  for (const name of ['position', 'normal'] as const) {
    const source = geometry.getAttribute(name);
    if (!source || (source instanceof BufferAttribute && source.array instanceof Float32Array)) continue;
    const plain = new BufferAttribute(new Float32Array(source.count * 3), 3);
    for (let i = 0; i < source.count; i++) plain.setXYZ(i, source.getX(i), source.getY(i), source.getZ(i));
    geometry.setAttribute(name, plain);
  }
  return { geometry: geometry.applyMatrix4(mesh.matrixWorld), material: mesh.material };
}

/** 둥글게 번지는 빛 한 점. 항상 카메라를 바라본다. */
export function createGlow(color: string, size: number): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const material = new MeshBasicMaterial({ color, transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: 0, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position.xy * 2.0;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSpot;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= pow(max(1.0 - length(vSpot), 0.0), 2.2);\n#include <opaque_fragment>');
  };
  const glow = new Mesh(new PlaneGeometry(1, 1), material);
  glow.scale.setScalar(size);
  glow.renderOrder = 73;
  glow.layers.set(MOVING_LAYER);
  const turn = glow.quaternion;
  glow.onBeforeRender = (_renderer, _scene, camera) => {
    glow.parent?.getWorldQuaternion(turn);
    turn.invert().multiply(camera.quaternion);
    glow.updateMatrixWorld(true);
    glow.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, glow.matrixWorld);
  };
  return glow;
}
