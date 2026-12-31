import type { WorldMap } from './types';

const SEA = Math.PI / 2;
const LAND = -Math.PI / 2;

/** 동해안의 작은 항구마을. 초승달 해변과 등대곶, 종각 언덕이 있다. */
export const village: WorldMap = {
  title: '동해 등대마을',
  sunAzimuth: (20 * Math.PI) / 180,
  spots: {
    spawn: { x: 111, z: 6, heading: SEA },
    bus: { x: 101, z: 2, heading: SEA },
    car: { x: 101, z: 14, heading: SEA },
    /** 바다를 등지고 육지를 바라보는 2027 조형물. 사람은 서쪽에서 바라본다. */
    sculpture: { x: 131, z: -12, heading: LAND },
    foodtruck: { x: 103, z: -30, heading: SEA },
    campfire: { x: 126, z: 34, heading: LAND },
    lanterns: { x: 137, z: 20, heading: SEA },
    /** 주차장 끝의 소원나무 */
    wishes: { x: 105, z: 36, heading: 0.5 },
    sparklers: { x: 121, z: -36, heading: SEA },
    fireworks: { x: 140, z: 48, heading: SEA },
    kite: { x: 137, z: -72, heading: SEA },
    cairn: { x: 131, z: 98, heading: SEA },
    yut: { x: 121, z: 62, heading: SEA },
    pier: { x: 172, z: -214, heading: SEA },
    swing: { x: 322, z: 244, heading: 1.22 },
    mailbox: { x: 352, z: 286, heading: LAND },
    telescope: { x: 384, z: 262, heading: 1.22 },
    lighthouse: { x: 396, z: 296, heading: LAND },
    visit: { x: 94.2, z: -206.6, heading: -1.91 },
    bell: { x: -206, z: 138, heading: SEA },
    benchNorth: { x: 113, z: -92, heading: SEA },
    benchSouth: { x: 112, z: 72, heading: SEA },
    benchHill: { x: -190, z: 156, heading: SEA },
    harbor: { x: 128, z: -246, heading: SEA },
    boatA: { x: 176, z: -262, heading: Math.PI },
    boatB: { x: 190, z: -240, heading: 0 },
    boatC: { x: 420, z: -60, heading: -2.4 },
    /** 해돋이 방향에 있는 촛대바위 */
    candleRock: { x: 322, z: 88, heading: 0 },
    view: { x: 136, z: 4, heading: SEA },
  },
  pouches: [
    { x: 92, z: -52 }, { x: 58, z: -262 }, { x: -96, z: -318 }, { x: -214, z: -226 },
    { x: -268, z: -84 }, { x: -222, z: 122 }, { x: -98, z: 196 }, { x: 58, z: 262 },
    { x: 148, z: 128 }, { x: 236, z: 318 }, { x: 404, z: 316 }, { x: 132, z: -182 },
  ],
  road: [
    [92, 14, 4.6], [90, -50, 4.4], [84, -118, 4.5], [92, -178, 3.6], [104, -232, 2.9], [78, -286, 3.6], [14, -314, 6.4], [-62, -318, 11],
    [-140, -292, 18], [-204, -232, 25], [-244, -158, 31], [-262, -74, 35], [-252, 8, 36], [-222, 84, 34], [-172, 146, 27.5], [-108, 190, 19.5],
    [-38, 222, 11], [36, 244, 5], [104, 270, 8.6], [176, 304, 15.4], [252, 326, 20.8], [322, 318, 24], [362, 284, 25], [336, 254, 25],
    [270, 246, 22], [206, 234, 17], [150, 198, 11.2], [112, 140, 6.8], [98, 76, 4.9],
  ],
  stage: { x: 320, z: 20, y: 66, width: 120 },
  bikes: [
    { kind: 'bicycle', x: 108, z: -8, heading: 0.6, down: 1 },
    { kind: 'motorbike', x: 97.7, z: -14, heading: 2.7, down: -1 },
    { kind: 'bicycle', x: 120.6, z: 26, heading: 2.2, down: -1, paint: '#3f8f86' },
    { kind: 'bicycle', x: 164, z: -212.9, heading: 1.2, down: 1, paint: '#38588f' },
    { kind: 'motorbike', x: 80, z: -168, heading: -0.7, down: 1, paint: '#b5402f' },
    { kind: 'bicycle', x: 60, z: -236, heading: 2.9, down: 1, paint: '#d39a2c' },
    { kind: 'motorbike', x: 301.4, z: 262, heading: 0.4, down: -1, paint: '#4d5a3f' },
    { kind: 'bicycle', x: -199.5, z: 132.1, heading: 1.6, down: -1 },
  ],
  areas: [
    { name: '등대곶', x: 366, z: 276, r: 92 },
    { name: '방파제', x: 178, z: -214, r: 34 },
    { name: '항구마을', x: 82, z: -258, r: 112 },
    { name: '종각 언덕', x: -206, z: 138, r: 62 },
    { name: '갈대밭', x: 24, z: 232, r: 74 },
    { name: '솔숲', x: -70, z: 150, r: 76 },
    { name: '솔숲', x: 178, z: 216, r: 58 },
    { name: '해변', x: 122, z: 4, r: 118 },
    { name: '솔숲', x: -190, z: -120, r: 130 },
  ],
  bridge: null,
};
