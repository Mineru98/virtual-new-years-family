import type { WorldMap } from './types';

const SEA = Math.PI / 2;
const LAND = -Math.PI / 2;
const NORTH = Math.PI;

/** 일출봉의 가운데와 분화구 둘레의 반지름(m). 땅을 만들 때와 바위의 빛깔을 칠할 때 쓴다. */
export const PEAK = { x: 322, z: -238, rim: 88 };

/**
 * 제주 동쪽 바닷가. 북동쪽에 성산일출봉, 가운데에 광치기해변, 남동쪽에 섭지코지가 있고, 안쪽에는 돌담 밭과 귤밭, 초가마을, 오름이 있다.
 * 실제의 방향을 지키면서 거리와 높이를 반쯤으로 줄였다. 새해의 해는 실제처럼 남동쪽(방위 118도)에서 뜬다.
 */
export const jeju: WorldMap = {
  title: '제주 성산',
  sunAzimuth: (28 * Math.PI) / 180,
  spots: {
    spawn: { x: 111, z: 6, heading: SEA },
    bus: { x: 101, z: 2, heading: SEA },
    car: { x: 101, z: 14, heading: SEA },
    sculpture: { x: 131, z: -12, heading: LAND },
    foodtruck: { x: 103, z: -30, heading: SEA },
    campfire: { x: 126, z: 34, heading: LAND },
    lanterns: { x: 137, z: 20, heading: SEA },
    /** 주차장 끝의 소원나무 */
    wishes: { x: 101, z: 32, heading: 0.5 },
    sparklers: { x: 121, z: -36, heading: SEA },
    fireworks: { x: 140, z: 48, heading: SEA },
    kite: { x: 137, z: -72, heading: SEA },
    cairn: { x: 131, z: 98, heading: SEA },
    yut: { x: 121, z: 62, heading: SEA },
    /** 성산포항의 부두 끝. 북쪽 바다를 본다. */
    pier: { x: 140, z: -440, heading: NORTH },
    /** 섭지코지의 풀밭 끝 */
    swing: { x: 334, z: 240, heading: 1.3 },
    mailbox: { x: 352, z: 290, heading: LAND },
    /** 일출봉 꼭대기의 전망 자리. 분화구 너머로 바다가 보인다. */
    telescope: { x: 240, z: -243, heading: 1.25 },
    lighthouse: { x: 398, z: 298, heading: LAND },
    visit: { x: 84.2, z: 52, heading: LAND },
    bell: { x: -206, z: 138, heading: SEA },
    benchNorth: { x: 113, z: -92, heading: SEA },
    benchSouth: { x: 112, z: 72, heading: SEA },
    benchHill: { x: 238, z: -231, heading: 1.1 },
    harbor: { x: 122, z: -394, heading: NORTH },
    boatA: { x: 129, z: -430, heading: 0.1 },
    boatB: { x: 152, z: -424, heading: NORTH },
    boatC: { x: 424, z: 40, heading: -2.4 },
    /** 섭지코지 앞바다의 선돌바위 */
    candleRock: { x: 330, z: 122, heading: 0.6 },
    view: { x: 136, z: 4, heading: SEA },
  },
  pouches: [
    { x: 92, z: -56 }, { x: 170, z: -262 }, { x: 199, z: -267.5 }, { x: -96, z: -262 },
    { x: -226, z: -116 }, { x: -222, z: 122 }, { x: -98, z: 212 }, { x: 34, z: 30 },
    { x: 148, z: 128 }, { x: 262, z: 330 }, { x: 412, z: 316 }, { x: 196, z: -140 },
  ],
  road: [
    [94, 14, 5], [92, -46, 5], [98, -100, 5.6], [118, -146, 7.6], [142, -192, 10], [150, -244, 11.4], [140, -300, 9], [112, -346, 6], [62, -366, 5], [2, -350, 7],
    [-58, -314, 11.5], [-122, -268, 17], [-178, -206, 22.5], [-216, -134, 27.5], [-240, -52, 31.5], [-240, 22, 33.5], [-218, 88, 32.5], [-172, 146, 27.5], [-108, 192, 20],
    [-38, 226, 13.5], [36, 250, 10], [104, 274, 11.5], [176, 302, 15.4], [252, 322, 18.6], [320, 316, 21], [362, 284, 22.4], [338, 254, 22.2],
    [270, 244, 19.6], [206, 230, 15.4], [150, 196, 10.6], [114, 140, 6.8], [98, 76, 5.2],
  ],
  stage: { x: 320, z: 30, y: 66, width: 120 },
  bikes: [
    { kind: 'bicycle', x: 108, z: -8, heading: 0.6, down: 1 },
    { kind: 'motorbike', x: 99, z: -16, heading: 2.7, down: -1, paint: '#d9822b' },
    { kind: 'bicycle', x: 120.6, z: 26, heading: 2.2, down: -1, paint: '#d9822b' },
    { kind: 'bicycle', x: 134, z: -248, heading: 1.2, down: 1, paint: '#38588f' },
    { kind: 'motorbike', x: 104, z: -384, heading: -0.7, down: 1, paint: '#3f6b4c' },
    { kind: 'bicycle', x: 70, z: 58, heading: 2.9, down: 1, paint: '#cf7f93' },
    { kind: 'motorbike', x: 344, z: 268, heading: 0.4, down: -1, paint: '#5b93b0' },
    { kind: 'bicycle', x: -199.5, z: 132.1, heading: 1.6, down: -1 },
  ],
  areas: [
    { name: '일출봉 꼭대기', x: 238, z: -238, r: 20 },
    { name: '성산일출봉', x: 316, z: -238, r: 132 },
    { name: '섭지코지', x: 356, z: 282, r: 98 },
    { name: '성산포항', x: 130, z: -408, r: 56 },
    { name: '성산마을', x: 148, z: -270, r: 92 },
    { name: '초가마을', x: 46, z: 46, r: 44 },
    { name: '새해 종각', x: -206, z: 138, r: 40 },
    { name: '오름길', x: -230, z: 20, r: 130 },
    { name: '광치기해변', x: 126, z: 0, r: 112 },
    { name: '돌담 밭길', x: -40, z: 0, r: 190 },
  ],
  bridge: null,
};
