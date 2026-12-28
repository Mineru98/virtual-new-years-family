/** 산책로 밖의 구조물이 놓이는 자리. 지형을 만드는 스크립트가 읽는 pads.json도 여기에서 나온다. */
import { spline } from '../../world/field.mjs';
import { MOLE, quayLine } from './harbour.mjs';
import { at, spots } from './path.mjs';

const near = (s, d) => { const p = at(s, d); return [p.x, p.z]; };

/** 해변의 나무 무대. 드론쇼와 해돋이를 보는 자리(spots.view)를 품는다. */
export const STAGE = { x: 49.4, z: 0, half: [4.6, 4.2], heading: Math.PI / 2 };

/** 종각 언덕으로 오르는 길. 도로 서쪽 보도에서 종각 앞 계단까지 */
export const KNOLL = spline([near(238, -6.2), [90, 229], [82.6, 238.4], [80.2, 247.2], [75, 254.2], [67.9, 258.6]], 1);

/** 산책로의 북쪽 끝에서 어항 마당으로 내려가는 돌길 */
export const HARBOUR_PATH = spline([near(-206.5, 13), [113, -210], [128, -226], [139.5, -240.5], [147, -250.5]], 1);

/** 산책로의 남쪽 끝에서 도로 높이로 올라가 종각 언덕길의 맞은편까지 가는 돌길 */
export const SOUTH_PATH = spline([near(211.4, 10.4), near(218, 10.4), near(225, 9.2), near(231.5, 7), near(236.8, 5.7)], 1);

/** 이기대 해안 산책로. 도로에서 우체통과 그네를 지나 망원경 전망대까지 */
export const TRAIL = spline([[180.4, 313.6], [190, 308.6], [200, 308.6], [209.5, 311.4], [218.4, 319.4], [227.4, 321.6], [237, 317], [247, 314.6], [256.2, 318.4], [263.42, 324.08]], 1);
/** 망원경 전망대. heading은 바다 쪽 */
export const LOOKOUT = { x: 267.2, z: 326.6, half: [4.6, 4.2], heading: spots.telescope.heading };

/** 민락 어항의 횟집촌. heading은 물 쪽 */
export const MARKET = { x: 158.6, z: -282.4, half: [7.2, 4.4], heading: 0.746 };

export function pads() {
  const r = (v) => Math.round(v * 100) / 100;
  const along = (line, step, radius, feather) => line.filter((_, i) => i % step === 0).map(([x, z]) => ({ x: r(x), z: r(z), radius, feather }));
  return [
    { x: STAGE.x, z: STAGE.z, radius: 5.5, feather: 5 },
    { x: MARKET.x, z: MARKET.z, radius: 9, height: 2.6, feather: 5 },
    ...[-5, -1.7, 1.7, 5].map((u) => ({ x: r(MARKET.x + Math.cos(MARKET.heading) * u + Math.sin(MARKET.heading) * 2.4), z: r(MARKET.z - Math.sin(MARKET.heading) * u + Math.cos(MARKET.heading) * 2.4), radius: 2, height: 2.6, feather: 2 })),
    { x: LOOKOUT.x, z: LOOKOUT.z, radius: 5, feather: 4 },
    // 안벽의 콘크리트보다 땅이 높지 않게 한다.
    ...quayLine.filter((_, i) => i % 2 === 0).map((p) => ({ x: r(p.x + p.tz * 5.4), z: r(p.z - p.tx * 5.4), radius: 3, height: 2.42, feather: 3 })),
    // 안벽 밑의 땅은 벽에서 조금 물려서 깎는다. 멀리서 지형을 성기게 그려도 벽 앞으로 삐져나오지 않는다.
    ...quayLine.map((p) => ({ x: r(p.x + p.tz * 0.6), z: r(p.z - p.tx * 0.6), radius: 1.6, height: -3.6, feather: 0.8 })),
    { x: MOLE.x, z: MOLE.to, radius: 11, height: 2.42, feather: 1.5 },
    ...along(HARBOUR_PATH, 4, 2, 3), ...along(KNOLL, 4, 2, 3), ...along(TRAIL, 4, 2, 3),
  ];
}
