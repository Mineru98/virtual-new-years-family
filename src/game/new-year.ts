/** 새해 카운트다운 행사의 시각. 하늘의 시간과 달리 진짜 시계를 따르므로, 어느 방에 있든 모두 같은 순간에 새해를 맞는다. */

/** 2027년 1월 1일 0시(한국 시간) */
const MIDNIGHT_AT = Date.UTC(2026, 11, 31, 15);

/** 새해 0시를 0으로 하는 시각(초) */
export const EVENT = {
  /** 입장 화면에 미리 알리기 시작하는 때 */
  notice: -12 * 3600,
  /** 방 안의 화면에도 남은 시간을 보여 주기 시작하는 때 */
  timer: -1800,
  /** 대문 광고와 초대장이 뜨는 때 */
  poster: -300,
  /** 초대장에 답하지 않은 사람은 이때부터 지금 방에 그대로 있는 것으로 본다. */
  answer: -75,
  /** 드론쇼의 곡이 시작하는 때. 곡의 새해 대목이 0초에 온다. */
  music: -150,
  /** 카메라가 천천히 물러나며 모두와 하늘을 함께 담는 동안 */
  crane: [-11, 22],
  /** 단체 사진: 모여 서기 시작, 카메라, 셔터, 끝 */
  lineUp: 24,
  aim: 25.5,
  shutter: 32,
  release: 33.6,
  /** 종이 서른세 번 울리는 간격(초) */
  toll: 2.15,
  end: 208,
} as const;

/** 제야의 종은 서른세 번 울린다. */
export const TOLLS = 33;

/** 기기의 시계가 이보다 크게(ms) 틀리면 서버의 시각에 맞춘다. 서버는 초까지만 알려 준다. */
const TOLERANCE = 2500;

/** ?newyear=320처럼 적으면 320초 뒤를 새해로 보고 미리 해 볼 수 있다. 방에 들어가면 주소가 바뀌므로 미리 읽어 둔다. */
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('newyear');
const wait = asked === null || asked === '' ? Number.NaN : Number(asked);

/** 미리 해 보는 중이면 true. 진짜 행사에 온 사람들과 섞이지 않게 광장도 따로 쓴다. */
export const rehearsing = Number.isFinite(wait);

/** 자동 시험은 언제 돌려도 결과가 같아야 하므로, 시험이 직접 정할 때까지 새해가 오지 않는다. */
let target = rehearsing ? Date.now() + wait * 1000 : import.meta.env.MODE === 'test' ? Infinity : MIDNIGHT_AT;
let drift = 0;

/** 새해 0시까지 남은 시간을 음수로, 지난 시간을 양수로 돌려준다(초). */
export const sinceNewYear = (): number => (Date.now() + drift - target) / 1000;

/** 자동 시험에서 새해가 오는 때를 옮긴다. */
export function setNewYearIn(seconds: number): void {
  target = Date.now() + drift + seconds * 1000;
}

/** 시계가 틀린 기기에서도 같은 순간에 새해를 맞도록 서버의 시각과 견준다. 알아내지 못하면 기기의 시계를 믿는다. */
export async function checkClock(url: string = location.pathname): Promise<void> {
  if (target !== MIDNIGHT_AT) return;
  try {
    const before = Date.now();
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    const after = Date.now();
    const told = Date.parse(response.headers.get('date') ?? '');
    // 서버의 시각은 초 아래를 버린 값이므로 평균 0.5초 늦다.
    const gap = told + 500 - (before + after) / 2;
    if (Number.isFinite(gap) && after - before < 4000 && Math.abs(gap) > TOLERANCE) drift = gap;
  } catch {
    // 연결이 끊겨 있으면 기기의 시계를 쓴다.
  }
}

/** 4:07처럼 분과 초로 적는다. 한 시간이 넘으면 1:04:07로 적는다. */
export function clockText(seconds: number): string {
  const left = Math.max(0, Math.ceil(seconds));
  const [hour, minute, second] = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60];
  const two = (value: number) => String(value).padStart(2, '0');
  return hour > 0 ? `${hour}:${two(minute)}:${two(second)}` : `${minute}:${two(second)}`;
}
