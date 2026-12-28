import { CylinderGeometry, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { SpotName } from '../world/layout';
import type { WorldApi } from '../world/api';
import { createProp } from './props';

/** 모닥불에서 통나무 의자까지의 거리(m)와 두 자리 사이의 간격 */
export const FIRE_SEAT = { back: 1.25, gap: 0.78 } as const;

export const benchSpots = ['benchNorth', 'benchSouth', 'benchHill'] as const satisfies readonly SpotName[];

/** 월드가 놓지 않은 소품을 제자리에 놓고, 사람과 차가 지나가지 못하게 한다. */
export function placeFurniture(world: WorldApi): void {
  const { spots, headings, terrain, group } = world;
  const missing = (name: string) => !world.placed?.has(name);
  const put = (object: Object3D, spot: SpotName) => {
    object.position.copy(spots[spot]);
    object.rotation.y = headings[spot];
    group.add(object);
  };
  if (missing('campfire-pot')) {
    const fire = spots.campfire;
    const pot = createProp(world, 'campfire-pot');
    put(pot, 'campfire');
    // 통나무 의자가 육지 쪽(-x)에 오게 놓으면 불 너머로 바다가 보인다.
    pot.rotation.y = 0;
    terrain.add({ type: 'circle', x: fire.x, z: fire.z, r: 0.5 });
    const x = fire.x - FIRE_SEAT.back;
    if (!pot.getObjectByName('logs')) {
      const log = new Mesh(new CylinderGeometry(0.21, 0.215, 1.9, 18).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#6a4a33', roughness: 0.95 }));
      log.position.set(x, terrain.heightAt(x, fire.z) + 0.21, fire.z);
      log.castShadow = true;
      log.receiveShadow = true;
      group.add(log);
    }
    terrain.add({ type: 'box', x, z: fire.z, half: [0.2, 0.8], angle: 0 });
  }
  if (missing('bench')) {
    for (const spot of benchSpots) {
      put(createProp(world, 'bench'), spot);
      terrain.add({ type: 'box', x: spots[spot].x, z: spots[spot].z, half: [0.85, 0.24], angle: headings[spot] });
    }
  }
  // 놀거리의 자리를 알려 주는 소품. 바다를 가리지 않게 옆에 비켜 놓는다. 모델이 없으면 놓지 않는다.
  for (const [name, spot, left, ahead] of [['kite-stand', 'kite', -2, 0.5], ['sparkler-basket', 'sparklers', -0.9, 0.7]] as const) {
    if (!missing(name)) continue;
    const object = createProp(world, name);
    if (object.children[0]?.children.length === 0) continue;
    const { x, z } = spots[spot];
    const c = Math.cos(headings[spot]);
    const s = Math.sin(headings[spot]);
    const px = x + c * left + s * ahead;
    const pz = z - s * left + c * ahead;
    object.position.set(px, terrain.heightAt(px, pz), pz);
    object.rotation.y = headings[spot] + Math.PI + Math.sign(left) * 0.5;
    group.add(object);
    terrain.add({ type: 'circle', x: px, z: pz, r: 0.4 });
  }
  raisePavilion(world);
  if (missing('letter-box')) {
    put(createProp(world, 'letter-box'), 'mailbox');
    terrain.add({ type: 'circle', x: spots.mailbox.x, z: spots.mailbox.z, r: 0.32 });
  }
}

/** 종각의 돌바닥과 앞뒤 계단. 월드가 이미 높여 두었으면 그대로 둔다. */
const PAVILION = { floor: 0.6, half: 3.3, stairs: 1.2, steps: [[3.4, 0.1, 0.45], [3.7, 0.2, 0.3], [4.1, 0.2, 0.15]] } as const;

function raisePavilion(world: WorldApi): void {
  const { terrain, spots, headings } = world;
  const root = world.part('bell.bell')?.parent;
  if (!root || !terrain.addPlatform) return;
  const { x, z } = spots.bell;
  const base = root.getWorldPosition(new Vector3()).y;
  if (terrain.heightAt(x, z) > base + PAVILION.floor / 2) return;
  const angle = headings.bell;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const at = (u: number, v: number) => ({ x: x + u * c + v * s, z: z - u * s + v * c, angle });
  const { floor, half, stairs, steps } = PAVILION;
  terrain.addPlatform({ ...at(0, 0), half: [half, half], y: base + floor, surface: 'rock' });
  for (const side of [-1, 1]) {
    for (const [out, depth, y] of steps) terrain.addPlatform({ ...at(0, side * out), half: [stairs, depth], y: base + y, surface: 'rock' });
    // 계단이 아닌 곳으로는 오르내릴 수 없다.
    terrain.add({ type: 'box', ...at(side * half, 0), half: [0.06, half] });
    for (const end of [-1, 1]) terrain.add({ type: 'box', ...at((end * (half + stairs)) / 2, side * half), half: [(half - stairs) / 2, 0.06] });
  }
}
