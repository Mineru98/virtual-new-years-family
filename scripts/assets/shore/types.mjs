/**
 * 물건의 종류마다 모델 좌표로 적은 값.
 * tall은 멀리서도 가벼운 모델로 보이는 것, colliders는 장애물, decks는 올라설 수 있는 바닥, lights는 [x, y, z, 색, 세기, 닿는 거리],
 * smoke는 김이 오르는 자리, contacts는 바닥에 닿는 곳의 그늘 [반 너비, 반 깊이, 진하기, x, z]이다.
 */
const disc = (x, z, r) => ({ x, z, r });
const box = (x, z, hx, hz, angle = 0) => ({ x, z, half: [hx, hz], angle });
const planter = { tall: true, colliders: [box(0, 0, 1.9, 0.6)], contacts: [[1.9, 0.6, 0.75]] };
const stall = (extra) => ({ tall: true, colliders: [box(0, -0.1, 1.42, 0.72)], contacts: [[1.35, 0.7, 0.8]], lights: [[0, 2.05, 0.75, '#ffbd70', 4.6, 9]], halos: [[-0.8, 2.0, 0.8, 0.5], [0, 1.95, 0.8, 0.5], [0.8, 2.0, 0.8, 0.5]], ...extra });

export const TYPES = {
  ...Object.fromEntries([2, 3, 4, 5, 6, 7].flatMap((n) => [[`terrace-${n}`, { tall: true }], [`steps-${n}`, { tall: true }]])),
  plaza: { tall: true },
  wing: { tall: true },
  stage: { tall: true, colliders: [-4.4, 4.4].flatMap((x) => [disc(x, -3.9, 0.12), disc(x, 3.9, 0.12), box(x * 0.95, -0.5, 0.24, 0.95), box(x * 0.95, 2.2, 0.24, 0.95)]), lights: [[-4.4, 0.95, -3.9, '#ffc47e', 1.9, 7], [4.4, 0.95, -3.9, '#ffc47e', 1.9, 7]], halos: [-4.4, 4.4].flatMap((x) => [-3.9, 3.9].map((z) => [x, 0.94, z, 0.42])) },
  walk: { tall: true },
  lamp: { tall: true, colliders: [disc(0, 0, 0.2)], contacts: [[0.2, 0.2, 0.8]], lights: [[0, 3.95, 0, '#ffcb8e', 5.4, 15]], halos: [[0, 4.26, 1.02, 0.85], [0, 4.26, -0.88, 0.85]] },
  bench: { colliders: [box(0, -0.03, 0.92, 0.3)], contacts: [[0.88, 0.26, 0.6]] },
  block: { colliders: [box(0, 0, 0.75, 0.25)], contacts: [[0.75, 0.25, 0.75]] },
  bin: { colliders: [box(0, 0, 0.48, 0.24)], contacts: [[0.45, 0.21, 0.8]] },
  bollard: { colliders: [disc(0, 0, 0.14)], contacts: [[0.1, 0.1, 0.8]] },
  'planter-0': planter, 'planter-1': planter, 'planter-2': planter,
  'tree-seat': { tall: true, colliders: [disc(0, 0, 1.15)], contacts: [[1.05, 1.05, 0.7]] },
  'palm-0': { tall: true }, 'palm-1': { tall: true },
  ...Object.fromEntries([0, 1, 2].map((k) => [`banner-${k}`, { tall: true, colliders: [disc(0, 0, 0.16)], contacts: [[0.13, 0.13, 0.8]] }])),
  'map-sign': { colliders: [box(0, -0.05, 0.84, 0.1)], contacts: [[0.8, 0.1, 0.6, 0, -0.05]], lights: [[0, 1.75, 0.4, '#ffd6a0', 1.6, 5]] },
  'bike-rack': { colliders: [box(0, 0.05, 1.3, 0.5)], contacts: [[1.25, 0.3, 0.55]] },
  'foot-wash': { colliders: [box(0, -0.28, 0.26, 0.17)], contacts: [[0.75, 0.55, 0.5]] },
  'watch-chair': { tall: true, colliders: [box(0, 0, 0.55, 0.6)], contacts: [[0.6, 0.65, 0.5]] },
  arch: { tall: true, colliders: [disc(-1.55, 0, 0.22), disc(1.55, 0, 0.22)], contacts: [[0.12, 0.24, 0.6, -1.55], [0.12, 0.24, 0.6, 1.55]], lights: [[0, 2.5, 0.2, '#ffc880', 2.4, 7]], halos: [[0, 2.6, 0, 0.9], [-1.3, 1.9, 0, 0.7], [1.3, 1.9, 0, 0.7]] },
  canopy: { tall: true, colliders: [-1, 1].flatMap((x) => [-1, 1].map((z) => disc(x * 3.7, z * 2.6, 0.2))), contacts: [-1, 1].flatMap((x) => [-1, 1].map((z) => [0.17, 0.17, 0.8, x * 3.7, z * 2.6])), lights: [[0, 2.8, 0, '#ffc070', 5, 12]], halos: [[0, 2.56, 0, 0.55], [0, 2.56, 2.6, 0.45], [0, 2.56, -2.6, 0.45], [3.7, 2.56, 0, 0.45], [-3.7, 2.56, 0, 0.45]] },
  flagstone: { tall: true }, 'stone-step-0': { tall: true }, 'stone-step-1': { tall: true }, 'stone-step-2': { tall: true }, 'stone-wall-0': { tall: true }, 'stone-wall-1': { tall: true },
  'trail-deck': { tall: true }, 'trail-rail': { tall: true }, 'rope-fence': {}, lookout: { tall: true },
  'stone-lantern': { colliders: [disc(0, 0, 0.27)], contacts: [[0.22, 0.22, 0.7]], lights: [[0, 0.78, 0, '#ffc07a', 1.7, 6]], halos: [[0, 0.71, 0, 0.42]] },
  'silk-lantern': { tall: true, colliders: [disc(0, 0, 0.13)], contacts: [[0.12, 0.12, 0.7]], lights: [[0, 1.6, 0.36, '#ffa060', 1.9, 7]], halos: [[0, 1.66, 0.36, 0.34]] },
  market: { tall: true, colliders: [box(0, -4.1, 7, 0.14), box(-6.9, -1.3, 0.14, 2.9), box(6.9, -1.3, 0.14, 2.9), box(0, 1.6, 6.8, 0.5), ...[0, 1, 2, 3, 4].map((i) => disc(-6.85 + i * 3.425, 4.05, 0.13)), box(0, 4.35, 6.4, 0.42)], decks: [{ x: 0, z: 0, half: [7.6, 4.8], y: 0.12, surface: 'rock' }], contacts: [[7.4, 4.6, 0.7]], lights: [[-3.5, 2.3, 3.4, '#ffd9a0', 4.2, 11], [3.5, 2.3, 3.4, '#ffd9a0', 4.2, 11], [0, 1.4, 2.6, '#7fd6d0', 2.2, 8]], halos: [[-5.25, 2.42, 2.7, 0.5], [-1.75, 2.42, 2.7, 0.5], [1.75, 2.42, 2.7, 0.5], [5.25, 2.42, 2.7, 0.5]] },
  crates: { colliders: [box(0.03, 0, 0.98, 0.3)], contacts: [[0.9, 0.24, 0.75]] }, 'net-pile': { colliders: [disc(0, 0, 0.85)], contacts: [[0.8, 0.6, 0.6]] }, 'drying-rack': { colliders: [box(0, 0, 2, 0.45)], contacts: [[1.8, 0.45, 0.35]] },
  buoys: { colliders: [disc(0, 0, 0.6), disc(1.2, 0, 0.45)], contacts: [[0.5, 0.45, 0.7], [0.5, 0.35, 0.6, 1.25]] }, 'life-ring': { colliders: [disc(0, 0, 0.3)] },
  'snack-table': { colliders: [disc(0, 0, 0.36), disc(-0.62, 0.12, 0.17), disc(0.58, -0.2, 0.17)], contacts: [[0.22, 0.22, 0.6], [0.16, 0.16, 0.6, -0.62, 0.12], [0.16, 0.16, 0.6, 0.58, -0.2]] },
  'stall-odeng': stall({ smoke: [[-0.55, 1.35, 0.1], [-0.2, 1.35, 0.1]] }),
  'stall-hotteok': stall({ smoke: [[0.35, 1.25, 0.1]] }),
  'stall-goguma': stall({ smoke: [[0.86, 2.5, -0.35]] }),
};
