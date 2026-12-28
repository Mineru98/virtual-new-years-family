import type { ClockData, GameEvent, Letter, Message, Profile, Shared, Stone, Vec3 } from './messages';

/** 상대 화면이 고장 났거나 예전 버전이어도 내 화면이 멈추지 않도록, 받은 메시지의 모양을 먼저 확인한다. */

export const NAME_LIMIT = 12;
export const LETTER_LIMIT = 600;
export const WISH_LIMIT = 24;
export const LETTERS_KEPT = 20;
export const STONES = 12;
export const POUCHES = 12;

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown, limit = 1e6): value is number => typeof value === 'number' && Math.abs(value) <= limit;
const isCount = (value: unknown, limit = 1e6): value is number => isNumber(value, limit) && Number.isInteger(value) && value >= 0;
const isText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length <= limit;
/** 시각(ms)은 크기 때문에 따로 확인한다. */
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isTuple = (value: unknown, length: number, limit = 1e6): value is number[] => Array.isArray(value) && value.length === length && value.every((item) => isNumber(item, limit));
const isCounts = (value: unknown): value is [number, number] => isTuple(value, 2) && value.every((item) => isCount(item));
const oneOf = <T extends string>(value: unknown, ...names: T[]): value is T => names.includes(value as T);

const isVec3 = (value: unknown): value is Vec3 => isTuple(value, 3, 2000);

const isStone = (value: unknown): value is Stone => isTuple(value, 4, 100) && isCount(value[0], 32);

export const isLetter = (value: unknown): value is Letter => isObject(value) && isText(value.text, LETTER_LIMIT) && isTime(value.at);

const isLetters = (value: unknown): value is Letter[] => Array.isArray(value) && value.length <= LETTERS_KEPT && value.every(isLetter);

const isProfile = (value: unknown): value is Profile => isObject(value) && isText(value.name, NAME_LIMIT * 2) && oneOf(value.who, 'a', 'b') && typeof value.away === 'boolean';

export const isShared = (value: unknown): value is Shared =>
  isObject(value) &&
  isVec3(value.car) &&
  isCount(value.radio, 9) &&
  isCount(value.pouches, 2 ** POUCHES - 1) &&
  isCounts(value.strokes) &&
  isCounts(value.bowls) &&
  isObject(value.cairn) &&
  isCount(value.cairn.round) &&
  Array.isArray(value.cairn.stones) &&
  value.cairn.stones.length <= STONES &&
  value.cairn.stones.every(isStone);

export const isClock = (value: unknown): value is ClockData => isTuple(value, 3) && isCount(value[0]) && isCount(value[1], 1) && value[2] >= 0 && value[2] <= 2;

/** 자세와 차의 상태. 첫 번째 값은 시각이고 나머지는 숫자이다. */
const isStream = (value: unknown): value is number[] => Array.isArray(value) && value.length === 9 && isTime(value[0]) && value.slice(1).every((item) => isNumber(item, 1e4));

const isEvent = (value: unknown): value is GameEvent => {
  if (!isObject(value)) return false;
  switch (value.type) {
    case 'hands':
      return oneOf(value.step, 'ask', 'accept', 'decline', 'release', 'lead');
    case 'pose':
      return isText(value.clip, 24);
    case 'gesture':
      return oneOf(value.kind, 'cheer', 'wave', 'point', 'heart');
    case 'together':
      return isVec3(value.at) && isNumber(value.heading, 100) && isText(value.clip, 24);
    case 'treat':
      return true;
    case 'lantern':
      return isVec3(value.at) && isText(value.wish, WISH_LIMIT * 2);
    case 'firework':
      return oneOf(value.kind, 'chrysanthemum', 'willow', 'heart', 'ring', 'palm') && isCount(value.seed, 2 ** 32) && isVec3(value.at);
    case 'strike':
      return typeof value.together === 'boolean';
    case 'swing':
      return isNumber(value.angle, 3) && isNumber(value.velocity, 20);
    case 'swap':
      return oneOf(value.step, 'ask', 'accept', 'decline');
    case 'horn':
      return typeof value.down === 'boolean';
    default:
      return false;
  }
};

export function isMessage(value: unknown): value is Message {
  if (!isObject(value)) return false;
  switch (value.t) {
    case 'hello':
      return isText(value.id, 64) && isNumber(value.rank, 10) && isProfile(value.profile) && isLetters(value.letters) && isCount(value.version, 1e9) && isShared(value.shared) && isClock(value.clock);
    case 'profile':
      return isProfile(value.profile);
    case 'pose':
    case 'car':
      return isStream(value.d);
    case 'clock':
      return isClock(value.d);
    case 'letter':
      return isLetter(value.letter);
    case 'shared':
      return isCount(value.version, 1e9) && isShared(value.shared);
    case 'event':
      return isEvent(value.event);
    default:
      return false;
  }
}

export type Signal =
  | { k: 'offer' | 'answer'; n: string; sdp: string }
  | { k: 'ice'; n: string; c: RTCIceCandidateInit }
  /** 받는 쪽이 연결이 끊긴 것을 먼저 알았을 때 다시 걸어 달라고 부탁한다. */
  | { k: 'again'; n: string };

export function isSignal(value: unknown): value is Signal {
  if (!isObject(value) || !isText(value.n, 32)) return false;
  switch (value.k) {
    case 'offer':
    case 'answer':
      return isText(value.sdp, 20000);
    case 'ice':
      return isObject(value.c) && isText(value.c.candidate, 1000);
    case 'again':
      return true;
    default:
      return false;
  }
}
