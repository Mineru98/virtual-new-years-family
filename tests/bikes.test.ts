// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLACE } from '../src/game/seats';
import { whereIs } from '../src/game/whereabouts';
import { changeShared, mergeShared, newShared } from '../src/net/shared';
import { outward } from '../src/world/indoors/site';
import { createFamily, type Side } from './tools/family';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const bikeOf = (side: Side, i: number) => side.play.bikes.list[i];
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const near = (side: Side, i: number, away = 0.8) => {
  const { x, z } = bikeOf(side, i).body.position;
  side.go(x + away, z + away * 0.4);
};
const use = (side: Side, label: string) => {
  const list = side.play.bikes.prompts(side.walker.motion.position);
  const found = list.find((prompt) => prompt.label.includes(label));
  if (!found) throw new Error(`${side.name}: '${label}'이 없습니다. 있는 것: ${list.map((prompt) => prompt.label).join()}`);
  found.act();
};
/** 모두의 화면에서 자전거가 같은 자리에 있다. */
const agree = (people: readonly Side[], i: number, least = 0.05) => {
  for (const side of people) {
    expect(flat(bikeOf(side, i).body.position, bikeOf(people[0], i).body.position), side.name).toBeLessThan(least);
    expect(bikeOf(side, i).down, side.name).toBe(bikeOf(people[0], i).down);
  }
};
const rider = (i: number) => PLACE.bike + i * 2;

describe('자전거와 오토바이', () => {
  it('일으켜 타고 달리다가 내리면 그 자리에 눕고, 뒤늦게 들어온 사람에게도 거기에 있다', () => {
    const { people, run, join } = createFamily(3);
    const [a, b] = people;
    const home = { ...bikeOf(a, 0).body.position };
    near(a, 0);
    run(0.3);
    expect(a.play.bikes.prompts(a.walker.motion.position)[0].label).toBe('자전거 일으켜 타기');
    use(a, '일으켜 타기');
    run(0.5);
    expect(b.sees(a)?.player.place).toBe(rider(0));
    expect(Math.abs(bikeOf(b, 0).view.tilt)).toBeLessThan(0.6);
    // 해변을 따라 난 산책로 쪽으로 달린다.
    bikeOf(a, 0).body.place(home.x, home.z, Math.PI);
    a.input.move.set(0, 1);
    run(4);
    expect(bikeOf(a, 0).body.speed).toBeGreaterThan(4);
    expect(flat(bikeOf(b, 0).body.position, bikeOf(a, 0).body.position)).toBeLessThan(2.5);
    expect(whereIs(b.sees(a)!, b.world.rooms)).toBe('자전거 타는 중');
    a.play.bikes.quit()?.act();
    a.input.move.set(0, 0);
    expect(a.walker.place).toBe(PLACE.ground);
    run(3);
    expect(flat(bikeOf(a, 0).body.position, home)).toBeGreaterThan(8);
    const late = join();
    expect(Math.abs(bikeOf(late, 0).view.tilt)).toBeGreaterThan(1.2);
    agree(people, 0);
  });

  it('둘이 같은 순간에 잡으면 한 사람이 핸들을 잡고 다른 사람은 뒤에 탄다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    near(a, 1);
    near(b, 1, -0.8);
    run(0.3);
    use(a, '타기');
    use(b, '타기');
    run(2);
    expect([a.walker.place, b.walker.place].sort()).toEqual([rider(1), rider(1) + 1]);
  });

  it('천천히 가는 가족의 핸들을 뺏어 타면 그 사람은 뒷자리로 간다', () => {
    const { people, run } = createFamily(3);
    const [a, b, c] = people;
    near(a, 0);
    run(0.3);
    use(a, '타기');
    run(0.6);
    near(b, 0);
    run(0.3);
    expect(b.play.bikes.prompts(b.walker.motion.position).map((prompt) => prompt.label)).toEqual(['민루 님 뒤에 타기', '자전거 뺏어 타기']);
    use(b, '뺏어 타기');
    run(1);
    expect([a.walker.place, b.walker.place]).toEqual([rider(0) + 1, rider(0)]);
    expect(b.play.bikes.driving).toBe(true);
    expect(whereIs(c.sees(a)!, c.world.rooms)).toBe('자전거 뒤에 탄 중');
    b.input.move.set(0, 1);
    run(3);
    b.input.move.set(0, 0);
    expect(flat(a.walker.motion.position, b.walker.motion.position)).toBeLessThan(1.6);
    // 앞사람이 내리면 뒤에 있던 사람이 핸들을 이어받는다.
    run(4);
    b.play.bikes.quit()?.act();
    run(5);
    expect(a.walker.place).toBe(rider(0));
    expect(b.walker.place).toBe(PLACE.ground);
  });

  it('빨리 달리는 것은 잡을 수 없다', () => {
    const { people: [a, b], run } = createFamily(2);
    near(a, 1);
    run(0.3);
    use(a, '타기');
    a.input.move.set(0, 1);
    run(3);
    near(b, 1);
    expect(b.play.bikes.prompts(b.walker.motion.position)).toHaveLength(0);
  });

  it('타던 사람의 연결이 끊기면 자전거가 그 자리에 눕고 모두 같은 곳에서 본다', () => {
    const { people, run } = createFamily(3);
    const [, , c] = people;
    near(c, 0);
    run(0.3);
    use(c, '타기');
    c.input.move.set(0, 1);
    run(3);
    people.splice(2, 1);
    c.leave();
    run(5);
    agree(people, 0);
    expect(bikeOf(people[0], 0).down).not.toBe(0);
    near(people[1], 0);
    run(0.3);
    use(people[1], '일으켜 타기');
    run(0.5);
    expect(people[1].play.bikes.driving).toBe(true);
  });

  it('가게 안으로는 타고 들어가지 못한다', () => {
    const { people: [a], run } = createFamily(1);
    const cafe = a.world.rooms.sites[0];
    near(a, 0);
    run(0.3);
    use(a, '타기');
    const p = outward(cafe, cafe.door.x, 5);
    bikeOf(a, 0).body.place(p.x, p.z, cafe.angle + Math.PI);
    a.input.move.set(0, 1);
    run(3);
    expect(a.play.visits.here).toBeNull();
    expect(flat(bikeOf(a, 0).body.position, outward(cafe, cafe.door.x, 0))).toBeLessThan(1.6);
  });

  it('놓여 있는 자전거를 차가 치면 옆으로 밀려나고, 모두에게 같은 자리에 있다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    const car = a.rides.list[1];
    a.walker.motion.place(car.body.position.x + 1.4, car.body.position.z, 0);
    run(0.3);
    a.rides.prompts(a.walker.motion.position).find(({ label }) => label.includes('운전'))?.act();
    run(0.5);
    const { x, z } = car.body.position;
    const { heading } = car.body;
    const bike = bikeOf(a, 0);
    a.sync.update({ bikes: { 0: [x + Math.sin(heading) * 7, z + Math.cos(heading) * 7, 0, 1, 5] } });
    run(0.5);
    agree(people, 0);
    a.input.move.set(0, 1);
    run(2.5);
    a.input.move.set(0, 0);
    run(2);
    expect(car.gap(bike.body.position)).toBeGreaterThan(0);
    expect(a.sync.shared.bikes?.[0][4]).toBeGreaterThan(5);
    expect(flat(bikeOf(b, 0).body.position, bike.body.position)).toBeLessThan(0.05);
  });

  it('같은 때 서로 다른 것을 옮겨도 둘 다 남는다', () => {
    const base = newShared();
    const a = changeShared(base, { bikes: { 0: [1, 1, 0, 1, 1], 3: [5, 5, 0, 0, 2] } });
    const b = changeShared(base, { bikes: { 0: [2, 2, 0, -1, 2], 4: [7, 7, 0, 0, 1] } });
    expect(mergeShared(a, b)).toEqual(mergeShared(b, a));
    expect(mergeShared(a, b).bikes).toEqual({ 0: [2, 2, 0, -1, 2], 3: [5, 5, 0, 0, 2], 4: [7, 7, 0, 0, 1] });
  });
});
