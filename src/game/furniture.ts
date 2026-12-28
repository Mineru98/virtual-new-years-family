import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import { map, type SpotName } from '../world/layout';
import type { WorldApi } from '../world/api';
import { createProp } from './props';

/** 통나무 네 개가 모닥불을 둘러싸고, 하나에 두 사람씩 앉는다. back은 불에서 통나무까지, gap은 두 자리 사이의 거리(m)이다. */
const FIRE_SEAT = { back: 1.66, gap: 0.76, top: 0.42, length: 1.5 } as const;

export interface SeatSpot {
  x: number;
  /** 앉는 면의 높이 */
  y: number;
  z: number;
  heading: number;
}

/** 불에서 드론쇼와 해돋이가 보이는 쪽. 그쪽은 통나무를 놓지 않고 비워 둔다. */
const viewFromFire = ({ x, z }: Vector3): number => Math.atan2(map.stage.x - x, map.stage.z - z);

/** 통나무 네 개의 가운데와, 불을 바라보는 방향 */
function fireLogs(world: WorldApi): { x: number; z: number; heading: number }[] {
  const fire = world.spots.campfire;
  const open = viewFromFire(fire);
  return [-1.5, -0.5, 0.5, 1.5].map((turn) => {
    const heading = open + turn;
    return { x: fire.x - Math.sin(heading) * FIRE_SEAT.back, z: fire.z - Math.cos(heading) * FIRE_SEAT.back, heading };
  });
}

/** 모닥불 앞의 여덟 자리. i번째가 PLACE.fire + i이고, 이어진 번호가 이웃한 자리이다. */
export function fireSeats(world: WorldApi): SeatSpot[] {
  return fireLogs(world).flatMap(({ x, z, heading }) =>
    [-0.5, 0.5].map((side) => {
      const at = { x: x + Math.cos(heading) * FIRE_SEAT.gap * side, z: z - Math.sin(heading) * FIRE_SEAT.gap * side };
      return { ...at, y: world.terrain.heightAt(x, z) + FIRE_SEAT.top, heading };
    }),
  );
}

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
    terrain.add({ type: 'circle', x: fire.x, z: fire.z, r: 0.5 });
    // 모델에 들어 있는 통나무 하나를 네 군데에 나눠 놓는다. 없으면 간단한 통나무로 대신한다.
    const model = pot.getObjectByName('logs');
    model?.removeFromParent();
    for (const { x, z, heading } of fireLogs(world)) {
      const seat = new Group();
      if (model) {
        const log = model.clone();
        log.position.set(0, log.position.y, 0);
        seat.add(log);
      } else {
        const log = new Mesh(new CylinderGeometry(0.21, 0.215, FIRE_SEAT.length, 18).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#6a4a33', roughness: 0.95 }));
        log.position.y = 0.21;
        log.castShadow = true;
        log.receiveShadow = true;
        seat.add(log);
      }
      seat.position.set(x, terrain.heightAt(x, z), z);
      // 통나무는 z축을 따라 누워 있다.
      seat.rotation.y = heading + Math.PI / 2;
      group.add(seat);
      terrain.add({ type: 'box', x, z, half: [FIRE_SEAT.length / 2 - 0.1, 0.2], angle: heading });
    }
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
