// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hangingAt } from '../src/game/wish-papers';
import { paperSpots } from '../src/game/wish-tree-model';
import type { Shared, Wish } from '../src/net/messages';
import { mergeShared, newShared } from '../src/net/shared';
import { isMessage, PAPER_LIMIT, WISHES_KEPT } from '../src/net/validate';
import { createFamily, type Side } from './tools/family';

const wish = (at: number, change: Partial<Wish> = {}): Wish => ({ text: `소원 ${at}`, at, key: 'a', name: '엄마', tint: 0, slot: at % WISHES_KEPT, ...change });
const withWishes = (...wishes: Wish[]): Shared => ({ ...newShared(), wishes });
const texts = (shared: Shared) => (shared.wishes ?? []).map(({ text }) => text);

describe('소원지 합치기', () => {
  it('같은 순간에 건 소원이 모두 남고, 합치는 순서와 상관없이 같다', () => {
    const [a, b] = [withWishes(wish(1), wish(3)), withWishes(wish(2, { key: 'b' }), wish(3))];
    expect(texts(mergeShared(a, b))).toEqual(['소원 1', '소원 2', '소원 3']);
    expect(mergeShared(a, b)).toEqual(mergeShared(b, a));
    expect(mergeShared(mergeShared(a, b), b)).toEqual(mergeShared(a, b));
  });

  it('떼어 낸 소원은 예전 상태를 가진 사람이 들어와도 되살아나지 않는다', () => {
    const [old, taken] = [withWishes(wish(1)), withWishes(wish(1, { text: '' }))];
    expect(texts(mergeShared(old, taken))).toEqual(['']);
    expect(texts(mergeShared(taken, old))).toEqual(['']);
  });

  it('스물네 장이 넘으면 오래된 것부터 내린다', () => {
    const all = Array.from({ length: 30 }, (_, i) => wish(i + 1));
    const merged = mergeShared(withWishes(...all.slice(0, 20)), withWishes(...all.slice(15)));
    expect(texts(merged)).toHaveLength(WISHES_KEPT);
    expect(texts(merged)[0]).toBe('소원 7');
  });

  it('엉터리 소원지가 든 메시지는 받지 않는다', () => {
    const message = (item: unknown) => ({ t: 'shared', version: 1, shared: { ...newShared(), wishes: [item] } });
    expect(isMessage(message(wish(1)))).toBe(true);
    expect(isMessage({ t: 'shared', version: 1, shared: { ...newShared(), wishes: undefined } })).toBe(true);
    for (const bad of [wish(1, { slot: WISHES_KEPT }), wish(1, { slot: -1 }), wish(1, { text: '가'.repeat(PAPER_LIMIT + 1) }), { text: '소원' }, null]) expect(isMessage(message(bad))).toBe(false);
  });
});

describe('소원지가 걸리는 자리', () => {
  it('자리 스물네 곳은 서로 겹치지 않는다', () => {
    for (const [i, a] of paperSpots.entries()) for (const b of paperSpots.slice(i + 1)) expect(a.at.distanceTo(b.at)).toBeGreaterThan(0.3);
  });

  it('같은 자리에 두 장이 걸리면 나중 것이 옆으로 가고, 떼어 낸 자리는 비어 있다', () => {
    const places = hangingAt([wish(1, { slot: 5 }), wish(2, { slot: 5 }), wish(3, { slot: 23 }), wish(4, { slot: 23 }), wish(5, { slot: 9, text: '' })]);
    expect(places.map((item) => item?.at ?? null).flatMap((at, i) => (at ? [[i, at]] : []))).toEqual([[0, 4], [5, 1], [6, 2], [23, 3]]);
  });
});

describe('소원나무', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const write = (side: Side, text: string) => {
    side.press('소원 적어 걸기');
    side.ui.querySelector<HTMLTextAreaElement>('.wish-paper')!.value = text;
    side.press('소원나무에 걸기');
  };
  const hung = (side: Side) => (side.sync.shared.wishes ?? []).filter(({ text }) => text);

  it('여러 명이 동시에 적어 걸고, 모두가 읽고, 늦게 온 사람도 본다', () => {
    const { people, run, join } = createFamily(4);
    const { x, z } = people[0].world.spots.wishes;
    people.forEach((side, i) => side.go(x + Math.sin(i * 1.5) * 2.2, z + Math.cos(i * 1.5) * 2.2));
    run(0.8);
    people.forEach((side, i) => write(side, `  우리 가족\n건강하기 ${i} `));
    run(1);
    for (const side of people) {
      expect(hung(side).map(({ text }) => text).sort()).toEqual([0, 1, 2, 3].map((i) => `우리 가족 건강하기 ${i}`));
      expect(side.sync.shared.wishes).toEqual(people[0].sync.shared.wishes);
    }
    // 저마다 선 자리에서 가까운 곳에 걸린다.
    expect(new Set(hung(people[0]).map(({ slot }) => slot)).size).toBe(4);
    expect(people[1].ui.textContent).toContain('소원나무에 소원을 걸었어요');
    const late = join();
    expect(hung(late)).toHaveLength(4);
  });

  it('내가 건 소원만 떼어 낼 수 있고, 떼면 모두에게서 사라진다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    const { x, z } = a.world.spots.wishes;
    people.forEach((side, i) => side.go(x + 2.2, z + i * 0.8));
    run(0.8);
    write(a, '바다 여행');
    run(0.2);
    write(b, '모두 웃기');
    run(7);
    a.press('걸린 소원 읽기');
    const cards = [...a.ui.querySelectorAll('.wish-list li')];
    expect(cards.map((card) => card.querySelector('p')?.textContent)).toEqual(['모두 웃기', '바다 여행']);
    expect(cards.map((card) => card.querySelector('button') !== null)).toEqual([false, true]);
    cards[1].querySelector('button')!.click();
    run(1);
    for (const side of people) expect(hung(side).map(({ text }) => text)).toEqual(['모두 웃기']);
  });

  it('메뉴에서는 멀리 있어도 걸 수 있다', () => {
    const { people, run } = createFamily(2);
    people[0].play.wishes.write();
    people[0].ui.querySelector<HTMLTextAreaElement>('.wish-paper')!.value = '새 친구 사귀기';
    people[0].press('소원나무에 걸기');
    run(1);
    expect(hung(people[1])).toHaveLength(1);
    expect(people[0].rig.shot).toBeNull();
    expect(people[0].ui.textContent).toContain('소원나무에 걸었어요');
  });
});
