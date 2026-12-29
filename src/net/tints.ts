import { FAMILY_LIMIT } from '../player/family';

/** want가 비어 있으면 want, 아니면 목록에서 가장 가까운 빈 색. 거리가 같으면 뒤쪽이며, 빈 색이 없으면 want이다. */
export function nearestTint(want: number, taken: Iterable<number>): number {
  const used = new Set(taken);
  for (let gap = 0; gap < FAMILY_LIMIT; gap++) {
    for (const tint of [want + gap, want - gap]) if (tint >= 0 && tint < FAMILY_LIMIT && !used.has(tint)) return tint;
  }
  return want;
}

interface Standing {
  id: string;
  rank: number;
  key: string;
}
export type Dresser = Standing & { tint: number };
export type Named = Standing & { name: string };

const inLine = <T extends Standing>(people: readonly T[]): T[] => [...people].sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));

/**
 * 겹친 색을 나눈다. rank가 가장 큰 사람이 그 색을 갖고, 나머지는 아무도 쓰지 않는 색 가운데 가까운 것으로 바꾼다.
 * 같은 사람들을 알고 있으면 어느 화면에서 계산해도 같으므로, 셋이 한꺼번에 겹쳐도 한 번에 정리된다.
 */
export function assignTints(people: readonly Dresser[]): Map<string, number> {
  const line = inLine(people);
  const owners = new Map<number, Dresser>();
  for (const person of line) if (!owners.has(person.tint)) owners.set(person.tint, person);
  const used = new Set(owners.keys());
  const result = new Map<string, number>();
  for (const person of line) {
    const owner = owners.get(person.tint);
    // 새로 고친 사람의 지난 창이 잠깐 함께 보일 수 있다. 같은 사람이므로 색을 바꾸지 않는다.
    const mine = owner === person || owner?.key === person.key;
    const tint = mine ? person.tint : nearestTint(person.tint, used);
    used.add(tint);
    result.set(person.id, tint);
  }
  return result;
}

/**
 * 겹친 이름 뒤에 번호를 붙인다. 아들이 셋이면 아들, 아들 2, 아들 3이다. 먼저 온 사람이 이름을 그대로 쓴다.
 * 색과 마찬가지로, 같은 사람들을 알고 있으면 어느 화면에서 계산해도 같다.
 */
export function assignNames(people: readonly Named[]): Map<string, string> {
  const line = inLine(people);
  const owners = new Map<string, Named>();
  for (const person of line) if (!owners.has(person.name)) owners.set(person.name, person);
  const used = new Set(owners.keys());
  const result = new Map<string, string>();
  for (const person of line) {
    const owner = owners.get(person.name);
    let name = person.name;
    if (owner !== person && owner?.key !== person.key) for (let n = 2; used.has(name); n++) name = `${person.name} ${n}`;
    used.add(name);
    result.set(person.id, name);
  }
  return result;
}
