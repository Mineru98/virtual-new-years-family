import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Land } from './land';
import { flatten, type Models } from './models';

/** scripts/assets/jeju/things.mjs의 TURBINE과 같다. */
const HUB = 38;
const OUT = 3.1;
const UP = new Vector3(0, 1, 0);
const AXIS = new Vector3(0, 0, 1);

/** 바닷바람에 천천히 도는 풍력발전기 */
export class Turbines {
  readonly group = new Group();
  private readonly rotors: InstancedMesh[] = [];
  private readonly towers: { near: InstancedMesh[]; far: InstancedMesh[] } = { near: [], far: [] };
  private readonly bases: { at: Vector3; turn: Quaternion; scale: number }[];
  private readonly matrix = new Matrix4();
  private readonly spin = new Quaternion();

  constructor(land: Land, models: Models, places: readonly (readonly [number, number, number, number])[]) {
    this.group.name = 'turbines';
    this.bases = places.map(([x, z, scale, heading]) => ({ at: new Vector3(x, land.groundAt(x, z), z), turn: new Quaternion().setFromAxisAngle(UP, heading), scale }));
    const make = (name: string): InstancedMesh[] => {
      const node = places.length ? models.node('jeju', name) : null;
      return (node ? flatten(node) : []).map(({ kind, geometry }) => {
        const mesh = new InstancedMesh(geometry, models.dresser.material(kind, { offset: 6 }), places.length);
        mesh.frustumCulled = false;
        mesh.renderOrder = 9;
        this.group.add(mesh);
        return mesh;
      });
    };
    this.towers = { near: make('turbine'), far: make('turbine-far') };
    this.rotors = make('rotor');
    for (const mesh of [...this.towers.near, ...this.towers.far]) this.bases.forEach(({ at, turn, scale }, i) => mesh.setMatrixAt(i, this.matrix.compose(at, turn, new Vector3().setScalar(scale))));
  }

  update(eye: Vector3, time: number): void {
    if (!this.bases.length) return;
    const close = this.bases.some(({ at }) => at.distanceTo(eye) < 120);
    for (const mesh of this.towers.near) mesh.visible = close;
    for (const mesh of this.towers.far) mesh.visible = !close;
    this.bases.forEach(({ at, turn, scale }, i) => {
      const hub = new Vector3(0, HUB, OUT).multiplyScalar(scale).applyQuaternion(turn).add(at);
      this.spin.setFromAxisAngle(AXIS, -time * (0.85 + i * 0.06) - i * 1.3).premultiply(turn);
      this.matrix.compose(hub, this.spin, new Vector3().setScalar(scale));
      for (const mesh of this.rotors) mesh.setMatrixAt(i, this.matrix);
    });
    for (const mesh of this.rotors) mesh.instanceMatrix.needsUpdate = true;
  }
}
