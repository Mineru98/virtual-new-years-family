/**
 * 하늘의 시간. 12월 31일 저녁부터 새해 아침까지를 하나의 숫자로 나타낸다. 화면이 여러 개여도 이 숫자만 같으면 하늘과 드론쇼가 똑같이 보인다.
 * -2 해가 막 진 저녁, -1.6 밤, -1.5..-0.7 드론쇼, -0.7..0 별밤, 0.55 여명, 1 해가 수평선에 걸리는 순간, 2 해가 높이 뜬 아침
 */
export const HOUR = {
  dusk: -2,
  night: -1.6,
  showStart: -1.5,
  showEnd: -0.7,
  stars: -0.5,
  dawn: 0.55,
  sunrise: 1,
  morning: 2,
} as const;

/** 드론쇼의 길이와, 시작하고 나서 새해 0시가 되기까지의 시간(초) */
export const SHOW_SECONDS = 236;
export const MIDNIGHT_SECONDS = 150;

/** 드론쇼가 흐르는 동안 1초에 늘어나는 하늘의 시간 */
export const SHOW_RATE = (HOUR.showEnd - HOUR.showStart) / SHOW_SECONDS;

/** 새해 0시 */
export const MIDNIGHT = HOUR.showStart + MIDNIGHT_SECONDS * SHOW_RATE;

/** 드론쇼가 시작하고 지난 시간(초). 쇼를 하는 때가 아니면 null이다. */
export function showSeconds(clock: number): number | null {
  if (clock < HOUR.showStart || clock > HOUR.showEnd) return null;
  return (clock - HOUR.showStart) / SHOW_RATE;
}
