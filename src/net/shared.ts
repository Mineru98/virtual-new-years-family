import { spots, type Spot } from '../world/layout';
import type { Counts, Letter, Shared, Vec3, Wish } from './messages';
import { COUNTS_KEPT, LETTERS_KEPT, ROOMS_KEPT, WISHES_KEPT } from './validate';

type Marks = NonNullable<Shared['marks']>;

const parked = ({ x, z, heading }: Spot): Vec3 => [x, z, heading];

export const newShared = (): Shared => ({
  vehicles: [parked(spots.bus), parked(spots.car)],
  radio: [0, 0],
  pouches: 0,
  strokes: {},
  bowls: {},
  cairn: { round: 0, stones: [] },
  yut: null,
  wishes: [],
  rooms: {},
  bikes: {},
  marks: [0, 0, 0, 0],
});

const marksOf = (shared: Shared): Marks => shared.marks ?? [0, 0, 0, 0];

export const countOf = (counts: Counts, key: string): number => (Object.hasOwn(counts, key) ? counts[key] : 0);

/** 사람마다 큰 쪽을 남긴다. 표가 너무 커지면 많이 센 사람부터 남기며, 어느 화면에서 줄여도 결과가 같다. */
function mergeCounts(a: Counts, b: Counts): Counts {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const entries = keys.map((key): [string, number] => [key, Math.max(countOf(a, key), countOf(b, key))]);
  if (entries.length > COUNTS_KEPT) entries.sort(([k, n], [l, m]) => m - n || (k < l ? -1 : 1));
  // 순서까지 같아야 두 상태가 같은지 글자로 비교할 수 있다.
  return Object.fromEntries(entries.slice(0, COUNTS_KEPT).sort(([k], [l]) => (k < l ? -1 : 1)));
}

/** 방마다 나중에 바꾼 쪽을 남긴다. 너무 많아지면 자주 바꾼 방부터 남긴다. */
function mergeRooms(a: Shared['rooms'] = {}, b: Shared['rooms'] = {}): NonNullable<Shared['rooms']> {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const entries = keys.map((key): [string, [number, number]] => {
    const [p, q] = [a[key] ?? [-1, 0], b[key] ?? [-1, 0]];
    return [key, p[0] > q[0] || (p[0] === q[0] && p[1] >= q[1]) ? [p[0], p[1]] : [q[0], q[1]]];
  });
  if (entries.length > ROOMS_KEPT) entries.sort(([k, p], [l, q]) => q[0] - p[0] || Number(k) - Number(l));
  return Object.fromEntries(entries.slice(0, ROOMS_KEPT).sort(([k], [l]) => Number(k) - Number(l)));
}

/** 자전거마다 나중에 옮긴 쪽을 남긴다. */
function mergeBikes(a: Shared['bikes'] = {}, b: Shared['bikes'] = {}): NonNullable<Shared['bikes']> {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort((k, l) => Number(k) - Number(l));
  return Object.fromEntries(keys.map((key) => [key, a[key] && b[key] ? pick(a[key], b[key], a[key][4] - b[key][4]) : (a[key] ?? b[key])]));
}

/** 소원지를 모두 모아서 건 순서대로 늘어놓는다. 누가 떼어 낸 것은 떼어 낸 채로 둔다. */
function mergeWishes(a: readonly Wish[] = [], b: readonly Wish[] = []): Wish[] {
  const all = new Map<string, Wish>();
  for (const { text, at, key, name, tint, slot } of [...a, ...b]) {
    const id = letterId({ at, key });
    const wish: Wish = { text, at, key, name, tint, slot };
    const kept = all.get(id);
    all.set(id, kept ? pick(kept, wish, Number(!kept.text) - Number(!text)) : wish);
  }
  return [...all.values()].sort((p, q) => p.at - q.at || (p.key < q.key ? -1 : 1)).slice(-WISHES_KEPT);
}

/** score가 큰 쪽. 같으면 내용으로 정해서, 누가 합쳐도 같은 쪽이 남는다. */
function pick<T>(a: T, b: T, score: number): T {
  if (score !== 0) return score > 0 ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

/**
 * 두 상태를 합친다. 순서를 바꾸거나 여러 번 합쳐도 결과가 같으므로, 여덟 명의 메시지가 어떤 순서로 도착해도 모두 같은 상태가 된다.
 * 늘어나기만 하는 값은 모두 살린다. 그래서 여러 사람이 같은 순간에 복주머니를 하나씩 찾거나 종을 쳐도 하나도 사라지지 않는다.
 */
export function mergeShared(a: Shared, b: Shared): Shared {
  const [m, n] = [marksOf(a), marksOf(b)];
  const size = ({ cairn }: Shared) => cairn.round * 100 + cairn.stones.length;
  const step = ({ yut }: Shared) => (yut ? yut.step : -1);
  return {
    vehicles: [pick(a.vehicles[0], b.vehicles[0], m[0] - n[0]), pick(a.vehicles[1], b.vehicles[1], m[1] - n[1])],
    radio: [pick(a.radio[0], b.radio[0], m[2] - n[2]), pick(a.radio[1], b.radio[1], m[3] - n[3])],
    pouches: a.pouches | b.pouches,
    strokes: mergeCounts(a.strokes, b.strokes),
    bowls: mergeCounts(a.bowls, b.bowls),
    cairn: pick(a.cairn, b.cairn, size(a) - size(b)),
    yut: pick(a.yut, b.yut, step(a) - step(b)),
    wishes: mergeWishes(a.wishes, b.wishes),
    rooms: mergeRooms(a.rooms, b.rooms),
    bikes: mergeBikes(a.bikes, b.bikes),
    marks: [Math.max(m[0], n[0]), Math.max(m[1], n[1]), Math.max(m[2], n[2]), Math.max(m[3], n[3])],
  };
}

/** 내가 바꾼 것을 더한다. 바뀐 차와 라디오에만 새 번호를 매긴다. */
export function changeShared(shared: Shared, change: Partial<Shared>): Shared {
  const next = { ...shared, ...change };
  const marks = [...marksOf(shared)] as Marks;
  for (const i of [0, 1] as const) {
    if (next.vehicles[i].join() !== shared.vehicles[i].join()) marks[i] += 1;
    if (next.radio[i] !== shared.radio[i]) marks[i + 2] += 1;
  }
  return mergeShared(shared, { ...next, marks });
}

export const sameShared = (a: Shared, b: Shared): boolean => JSON.stringify(mergeShared(a, a)) === JSON.stringify(mergeShared(b, b));

export const letterId = ({ at, key }: Pick<Letter, 'at' | 'key'>): string => `${at}:${key}`;

/** 같은 편지들을 가지고 있는지 견주는 숫자 */
export function mailMark(letters: readonly Letter[]): number {
  let mark = 2166136261;
  for (const letter of letters.map(letterId).join()) mark = Math.imul(mark ^ letter.charCodeAt(0), 16777619);
  return mark >>> 0;
}

/** 새로 온 편지를 더해서 쓴 순서대로 늘어놓는다. 이미 있는 편지는 한 번만 남는다. */
export function mergeLetters(kept: readonly Letter[], more: readonly Letter[]): Letter[] {
  const all = new Map(kept.map((letter) => [letterId(letter), letter]));
  for (const letter of more) {
    const { text, at, key, name, tint } = letter;
    if (!all.has(letterId(letter))) all.set(letterId(letter), { text, at, key, name, tint });
  }
  return [...all.values()].sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1)).slice(-LETTERS_KEPT);
}
