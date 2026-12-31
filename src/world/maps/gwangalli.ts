import type { WorldMap } from './types';

const SEA = Math.PI / 2;
const LAND = -Math.PI / 2;

/**
 * 부산 광안리. 실제 바닷가를 0.4배쯤으로 줄여서 옮겼다.
 * 활처럼 휜 모래사장(z -215..215) 앞바다에 광안대교가 남북으로 지나가고, 두 주탑 사이의 바다에서 해가 떠오른다.
 * 북쪽은 민락동 어항과 유리로 된 고층 건물, 남쪽은 남천동과 이기대의 바위 절벽, 서쪽은 도시와 금련산이다.
 */
export const gwangalli: WorldMap = {
  title: '부산 광안리',
  sunAzimuth: (9 * Math.PI) / 180,
  spots: {
    spawn: { x: 29.5, z: 2, heading: SEA },
    bus: { x: 23.4, z: 27, heading: 2.95 },
    car: { x: 25.4, z: 36, heading: 2.9 },
    /** 바다를 등지고 도시를 바라보는 2027 조형물. 사람은 서쪽에서 광안대교를 배경으로 바라본다. */
    sculpture: { x: 45, z: -20, heading: LAND },
    foodtruck: { x: 25, z: -36, heading: SEA },
    campfire: { x: 46, z: 38, heading: LAND },
    lanterns: { x: 53, z: 22, heading: SEA },
    /** 산책로의 소원나무 */
    wishes: { x: 25.5, z: -16, heading: 2.7 },
    sparklers: { x: 49, z: -52, heading: SEA },
    fireworks: { x: 57, z: 62, heading: SEA },
    kite: { x: 66, z: -92, heading: SEA },
    cairn: { x: 134, z: 204, heading: 1.2 },
    yut: { x: 40, z: 60, heading: SEA },
    pier: { x: 188, z: -246, heading: 0.9 },
    swing: { x: 226, z: 316, heading: 2.2 },
    mailbox: { x: 204, z: 304, heading: LAND },
    telescope: { x: 268, z: 326, heading: 2.3 },
    lighthouse: { x: 252, z: -262, heading: LAND },
    visit: { x: 390.9, z: -456.6, heading: -2.79 },
    bell: { x: 62, z: 262, heading: 2.1 },
    benchNorth: { x: 38.6, z: -78, heading: 1.87 },
    benchSouth: { x: 50.5, z: 87, heading: 1.12 },
    benchHill: { x: 76, z: 246, heading: 2.1 },
    harbor: { x: 150, z: -262, heading: 0.9 },
    boatA: { x: 196, z: -268, heading: 0.6 },
    boatB: { x: 212, z: -290, heading: 0.6 },
    boatC: { x: 292, z: 78, heading: -2.6 },
    /** 다리 너머 남동쪽 바다의 바위섬 */
    candleRock: { x: 482, z: 262, heading: 0 },
    view: { x: 48, z: 0, heading: SEA },
  },
  pouches: [
    { x: 28, z: -28 }, { x: 110, z: -278 }, { x: 252, z: -298 }, { x: 206, z: -372 },
    { x: -40, z: -120 }, { x: -44, z: 96 }, { x: 72, z: 142 }, { x: 52, z: 276 },
    { x: 138, z: 228 }, { x: 240, z: 330 }, { x: 352, z: 372 }, { x: 60, z: -128 },
  ],
  road: [
    [13, 0, 5], [16, -52, 5], [32, -104, 5], [60, -156, 5], [94, -206, 5.2], [122, -254, 5.8], [156, -302, 7], [206, -346, 9],
    [266, -378, 11.6], [326, -400, 14.4], [372, -412, 16.4], [404, -408, 17.4], [420, -384, 17.9], [418, -352, 18.2], [410, -290, 19], [405, -207, 20], [405, -115, 21],
    [405, 0, 21.6], [405, 115, 21], [405, 207, 20], [410, 290, 19], [418, 352, 18.2], [420, 384, 17.9], [404, 408, 17.6], [370, 412, 17.4],
    [322, 402, 17], [268, 380, 16.4], [214, 350, 14.6], [168, 312, 12], [132, 266, 9], [106, 220, 6.6], [74, 164, 5.4], [42, 106, 5], [21, 52, 5],
  ],
  stage: { x: 238, z: 4, y: 76, width: 116 },
  bikes: [
    { kind: 'bicycle', x: 30.6, z: -7.6, heading: 0.5, down: 1 },
    { kind: 'motorbike', x: 17.8, z: -14, heading: 2.6, down: -1 },
    { kind: 'bicycle', x: 33, z: 48, heading: 2.2, down: -1, paint: '#3f8f86' },
    { kind: 'motorbike', x: -8.1, z: 34, heading: 1.1, down: 1, paint: '#b5402f' },
    { kind: 'bicycle', x: -16, z: -40, heading: -0.4, down: 1, paint: '#d39a2c' },
    { kind: 'bicycle', x: 66, z: 252.9, heading: 1.9, down: 1, paint: '#38588f' },
    { kind: 'bicycle', x: 183.9, z: -248.7, heading: 0.9, down: -1 },
    { kind: 'motorbike', x: 38, z: 115.9, heading: -2.4, down: -1, paint: '#4d5a3f' },
  ],
  areas: [
    { name: '광안대교', x: 408, z: 0, r: 22 },
    { name: '광안대교', x: 408, z: -160, r: 170 },
    { name: '광안대교', x: 408, z: 160, r: 170 },
    { name: '이기대 산책로', x: 262, z: 332, r: 86 },
    { name: '새해 종각', x: 64, z: 260, r: 34 },
    { name: '민락 어항', x: 184, z: -270, r: 74 },
    { name: '마린시티', x: 356, z: -440, r: 110 },
    { name: '광안리 해변', x: 56, z: 0, r: 150 },
    { name: '남천동', x: 90, z: 226, r: 60 },
  ],
  bridge: { x: 405, towers: [-115, 115], anchors: [-207, 207], landings: [-352, 352], towerTop: 62, halfWidth: 5, truss: 4.4, cableGap: 2.4 },
};
