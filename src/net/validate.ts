import { FAMILY_LIMIT, isFigure } from '../player/family';
import { BIKES, VEHICLES } from './messages';
import type { ClockData, Counts, GameEvent, Letter, Message, Profile, Shared, Stone, Vec3, Wish, YutState } from './messages';

/** 다른 화면이 고장 났거나 예전 버전이어도 내 화면이 멈추지 않도록, 받은 메시지의 모양을 먼저 확인한다. */

export const NAME_LIMIT = 12;
export const LETTER_LIMIT = 600;
/** 등불에 적는 소원과 소원지에 적는 소원의 길이 */
export const WISH_LIMIT = 24;
export const PAPER_LIMIT = 40;
/** 세뱃돈 대신 봉투에 넣어 주는 덕담의 길이 */
export const BLESSING_LIMIT = 40;
export const LETTERS_KEPT = 20;
/** 소원나무에 걸 수 있는 소원지의 수. 더 걸면 가장 오래된 것부터 내린다. */
export const WISHES_KEPT = 24;
export const STONES = 12;
export const POUCHES = 12;
/** 사람마다 세는 표에 남기는 사람 수. 다녀간 사람까지 넉넉히 담는다. */
export const COUNTS_KEPT = 16;

/** 자리의 번호는 이보다 작다(src/game/seats.ts). */
const SEATS = 40000;
export const ROOMS_KEPT = 48;
/** 2100년. 엉터리 시각이 적힌 편지가 늘 가장 새것이 되어 다른 편지를 밀어내지 않게 한다. */
const LATEST_TIME = 4.1e12;

type Fields = Record<string, unknown>;

export const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown, limit = 1e6): value is number => typeof value === 'number' && Math.abs(value) <= limit;
export const isCount = (value: unknown, limit = 1e6): value is number => isNumber(value, limit) && Number.isInteger(value) && value >= 0;
const isWhole = (value: unknown, low: number, high: number): value is number => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;
const isText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length <= limit;
/** 시각(ms)은 크기 때문에 따로 확인한다. */
const isTime = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value < LATEST_TIME;
const isTuple = (value: unknown, length: number, limit = 1e6): value is number[] => Array.isArray(value) && value.length === length && value.every((item) => isNumber(item, limit));
const isList = <T>(value: unknown, most: number, check: (item: unknown) => item is T): value is T[] => Array.isArray(value) && value.length <= most && value.every(check);
const oneOf = <T extends string>(value: unknown, ...names: T[]): value is T => names.includes(value as T);

/** 창의 번호(id)와 사람의 번호(key) */
export const isId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(value);

const isTint = (value: unknown): value is number => isCount(value, FAMILY_LIMIT - 1);

const isVec3 = (value: unknown): value is Vec3 => isTuple(value, 3, 2000);

const isStone = (value: unknown): value is Stone => isTuple(value, 4, 100) && isCount(value[0], 32);

export const isLetter = (value: unknown): value is Letter =>
  isObject(value) && isText(value.text, LETTER_LIMIT) && isTime(value.at) && isId(value.key) && isText(value.name, NAME_LIMIT * 2) && isTint(value.tint);

const isWish = (value: unknown): value is Wish => isLetter(value) && value.text.length <= PAPER_LIMIT && isCount((value as Fields & Letter).slot, WISHES_KEPT - 1);

const isProfile = (value: unknown): value is Profile =>
  isObject(value) && isText(value.name, NAME_LIMIT * 2) && isFigure(value.figure) && isTint(value.tint) && isId(value.key) && typeof value.away === 'boolean';

const isCounts = (value: unknown): value is Counts => {
  if (!isObject(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= COUNTS_KEPT && entries.every(([key, count]) => isId(key) && isCount(count));
};

const isThrow = (value: unknown): value is number => isWhole(value, -1, 5) && value !== 0;
const isPieces = (value: unknown): value is number[] => Array.isArray(value) && value.length === 2 && value.every((at) => isWhole(at, 0, 30));

const isYut = (value: unknown): value is YutState =>
  isObject(value) &&
  isCount(value.step, 1e9) &&
  isWhole(value.turn, 0, 1) &&
  isList(value.throws, 16, isThrow) &&
  isWhole(value.last, -1, 5) &&
  isCount(value.seed, 2 ** 32) &&
  isCount(value.left, 16) &&
  Array.isArray(value.pieces) &&
  value.pieces.length === 2 &&
  value.pieces.every(isPieces) &&
  isWhole(value.winner, -1, 1);

const isRooms = (value: unknown): value is NonNullable<Shared['rooms']> => {
  if (!isObject(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= ROOMS_KEPT && entries.every(([key, state]) => /^\d{1,4}$/.test(key) && Array.isArray(state) && state.length === 2 && isCount(state[0], 1e9) && isCount(state[1], 255));
};

const isBikes = (value: unknown): value is NonNullable<Shared['bikes']> => {
  if (!isObject(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= BIKES && entries.every(([key, state]) => /^\d{1,2}$/.test(key) && Number(key) < BIKES && isTuple(state, 5) && Math.abs(state[0]) < 1e4 && Math.abs(state[1]) < 1e4 && [-1, 0, 1].includes(state[3]) && isCount(state[4], 1e9));
};

const isPair = <T>(value: unknown, check: (item: unknown) => item is T): value is [T, T] => Array.isArray(value) && value.length === 2 && value.every(check);

export const isShared = (value: unknown): value is Shared =>
  isObject(value) &&
  isPair(value.vehicles, isVec3) &&
  isPair(value.radio, (item): item is number => isCount(item, 9)) &&
  isCount(value.pouches, 2 ** POUCHES - 1) &&
  isCounts(value.strokes) &&
  isCounts(value.bowls) &&
  isObject(value.cairn) &&
  isCount(value.cairn.round) &&
  isList(value.cairn.stones, STONES, isStone) &&
  (value.yut === null || isYut(value.yut)) &&
  (value.wishes === undefined || isList(value.wishes, WISHES_KEPT, isWish)) &&
  (value.rooms === undefined || isRooms(value.rooms)) &&
  (value.bikes === undefined || isBikes(value.bikes)) &&
  (value.marks === undefined || (Array.isArray(value.marks) && value.marks.length === 4 && value.marks.every((mark) => isCount(mark, 1e9))));

export const isClock = (value: unknown): value is ClockData => isTuple(value, 3) && isCount(value[0]) && isCount(value[1], 1) && value[2] >= -2 && value[2] <= 2;

/** 자세와 차의 상태. 첫 번째 값은 시각이고 나머지는 숫자이다. */
const isRow = (value: unknown, length: number): value is number[] => Array.isArray(value) && value.length === length && isTime(value[0]) && value.slice(1).every((item) => isNumber(item, 1e5));
const isPose = (value: unknown): boolean => isRow(value, 11) && isCount(value[4], 200) && isCount(value[5], 50) && isCount(value[6], SEATS) && isCount(value[7], FAMILY_LIMIT) && isCount(value[10], 9999);
const isCar = (value: unknown): boolean => isRow(value, 10) && isCount(value[8], 255) && isCount(value[9], VEHICLES + BIKES - 1);

const isEvent = (value: unknown): value is GameEvent => {
  if (!isObject(value)) return false;
  switch (value.type) {
    case 'hands':
      return oneOf(value.step, 'ask', 'accept', 'decline', 'release') && isId(value.to);
    case 'gesture':
      return oneOf(value.kind, 'cheer', 'wave', 'point', 'heart', 'bow', 'dance');
    case 'jump':
      return true;
    case 'gather':
      return isVec3(value.at) && isNumber(value.heading, 100) && isList(value.line, FAMILY_LIMIT, isId);
    case 'pose':
      return isText(value.clip, 24);
    case 'gift':
      return oneOf(value.kind, 'bread', 'envelope') && isId(value.to) && isText(value.text, BLESSING_LIMIT * 2);
    case 'lantern':
      return isVec3(value.at) && isText(value.wish, WISH_LIMIT * 2);
    case 'firework':
      return oneOf(value.kind, 'chrysanthemum', 'willow', 'heart', 'ring', 'palm') && isCount(value.seed, 2 ** 32) && isVec3(value.at);
    case 'strike':
      return typeof value.together === 'boolean';
    case 'swing':
      return isNumber(value.angle, 3) && isNumber(value.velocity, 20);
    case 'swap':
      return oneOf(value.step, 'ask', 'accept', 'decline') && isId(value.to);
    case 'horn':
      return isCount(value.vehicle, VEHICLES + BIKES - 1) && typeof value.down === 'boolean';
    case 'snatch':
      return isCount(value.bike, BIKES - 1) && isId(value.to);
    case 'room':
      return isCount(value.room, 9999) && oneOf(value.act, 'bell', 'feed', 'claw', 'clap');
    case 'treat':
      return isCount(value.treat, 99) && isId(value.to);
    default:
      return false;
  }
};

export function isMessage(value: unknown): value is Message {
  if (!isObject(value)) return false;
  switch (value.t) {
    case 'hello':
      return (
        isId(value.id) &&
        isNumber(value.rank, 10) &&
        isProfile(value.profile) &&
        isList(value.letters, LETTERS_KEPT, isLetter) &&
        isCount(value.version, 1e9) &&
        isShared(value.shared) &&
        isClock(value.clock)
      );
    case 'profile':
      return isProfile(value.profile);
    case 'pose':
      return isPose(value.d);
    case 'car':
      return isCar(value.d);
    case 'clock':
      return isClock(value.d);
    case 'letter':
      return isLetter(value.letter);
    case 'shared':
      return isCount(value.version, 1e9) && isShared(value.shared) && (value.mail === undefined || isCount(value.mail, 2 ** 32));
    case 'event':
      return isEvent(value.event);
    default:
      return false;
  }
}

/** 직접 연결을 맺는 데 필요한 신호. n은 몇 번째 시도인지 구별하는 번호이다. */
export type Signal =
  | { k: 'offer' | 'answer'; n: string; sdp: string }
  | { k: 'ice'; n: string; c: RTCIceCandidateInit[] }
  /** 받는 쪽이 연결이 끊긴 것을 먼저 알았을 때 다시 걸어 달라고 부탁한다. */
  | { k: 'again'; n: string };

const isCandidate = (value: unknown): value is RTCIceCandidateInit => isObject(value) && isText(value.candidate, 1000);

export function isSignal(value: unknown): value is Signal {
  if (!isObject(value) || !isText(value.n, 32)) return false;
  switch (value.k) {
    case 'offer':
    case 'answer':
      return isText(value.sdp, 20000);
    case 'ice':
      return isList(value.c, 30, isCandidate);
    case 'again':
      return true;
    default:
      return false;
  }
}
