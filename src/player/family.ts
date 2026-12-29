/**
 * 고를 수 있는 모습. 모두 두 캐릭터 모델(a, b)에서 만든다.
 * 형제자매가 많은 집도 저마다 다르게 고르도록 아들과 딸은 세 가지씩이다. 그보다 많으면 같은 모습을 골라도 된다. 색과 이름은 언제나 겹치지 않는다.
 */
export const figureIds = ['grandpa', 'grandma', 'dad', 'mom', 'uncle', 'aunt', 'elderSon', 'elderDaughter', 'son', 'daughter', 'youngerSon', 'youngerDaughter'] as const;

export type FigureId = (typeof figureIds)[number];

export const isFigure = (value: unknown): value is FigureId => figureIds.includes(value as FigureId);

export const figureLabels: Record<FigureId, string> = {
  grandpa: '할아버지',
  grandma: '할머니',
  dad: '아빠',
  mom: '엄마',
  uncle: '삼촌',
  aunt: '이모',
  elderSon: '큰아들',
  elderDaughter: '큰딸',
  son: '아들',
  daughter: '딸',
  youngerSon: '막내아들',
  youngerDaughter: '막내딸',
};

/** 한 방에 들어올 수 있는 사람 수. 사람마다 다른 색을 하나씩 가지므로 색의 수와 같다. */
export const FAMILY_LIMIT = 8;

/**
 * 사람마다 하나씩 갖는 색. 옷과 목도리, 이름표, 지도의 점을 모두 이 색으로 맞춰서 누구인지 알아보게 한다.
 * 색의 번호(0..7)는 방 안에서 겹치지 않으므로 사람의 번호로도 쓴다.
 */
export const tints = [
  { name: '동백', color: '#b8373b' },
  { name: '바다', color: '#2b4f7d' },
  { name: '귤', color: '#d9822b' },
  { name: '솔잎', color: '#3f6b4c' },
  { name: '매화', color: '#cf7f93' },
  { name: '은행', color: '#d2a93a' },
  { name: '하늘', color: '#5b93b0' },
  { name: '먹', color: '#4a4650' },
] as const;
