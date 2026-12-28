import { describe, expect, it } from 'vitest';
import { SunClock, WAIT_AT } from '../src/game/sun-clock';
import type { SkyClock } from '../src/world/api';

const make = () => {
  const sky = { value: 0, rate: 0 } as SkyClock;
  return { sky, clock: new SunClock(sky) };
};
const run = (clock: SunClock, seconds: number, together: boolean, step = 1 / 20) => {
  let risen = 0;
  for (let t = 0; t < seconds - 1e-9; t += step) if (clock.update(step, together)) risen++;
  return risen;
};

describe('해돋이 시계', () => {
  it('혼자서는 여명에서 기다린다', () => {
    const { clock, sky } = make();
    run(clock, 600, false);
    expect(sky.value).toBeCloseTo(WAIT_AT, 3);
    expect(sky.rate).toBe(0);
    expect(clock.untilSunrise(false)).toBeNull();
  });

  it('둘이 만나면 3분 30초쯤 뒤에 해가 뜨고, 5분쯤 뒤에 아침이 된다', () => {
    const { clock, sky } = make();
    run(clock, 300, false);
    expect(clock.untilSunrise(true)).toBeCloseTo(210, 0);
    expect(run(clock, 205, true)).toBe(0);
    expect(run(clock, 10, true)).toBe(1);
    expect(sky.value).toBeGreaterThan(1);
    run(clock, 290, true);
    expect(sky.value).toBeLessThan(2);
    run(clock, 10, true);
    expect(sky.value).toBe(2);
    expect(run(clock, 60, true)).toBe(0);
  });

  it('해가 뜬 뒤에는 혼자 남아도 아침으로 흐른다', () => {
    const { clock, sky } = make();
    clock.choose('sunrise');
    run(clock, 60, true);
    expect(sky.value).toBeGreaterThan(1);
    const before = sky.value;
    run(clock, 30, false);
    expect(sky.value).toBeGreaterThan(before);
  });

  it('고른 하늘은 멈춰 있고, 아침을 고르면 축하를 건너뛴다', () => {
    const { clock, sky } = make();
    clock.choose('morning');
    expect(run(clock, 20, true)).toBe(0);
    expect(sky.value).toBeCloseTo(1.85, 2);
    expect(clock.held).toBe(true);
    clock.choose('sunrise');
    expect(run(clock, 60, true)).toBe(1);
  });

  it('시간이 어긋나면 앞선 쪽을 따르고, 거꾸로 흐르지 않는다', () => {
    const [mine, theirs] = [make(), make()];
    run(mine.clock, 100, true);
    run(theirs.clock, 60, true);
    expect(theirs.clock.receive(mine.clock.data)).toBe(false);
    expect(theirs.clock.value).toBeCloseTo(mine.clock.value, 4);
    // 뒤처진 상대에게는 답장을 보내야 한다.
    const late = make();
    expect(mine.clock.receive(late.clock.data)).toBe(true);
    let previous = theirs.sky.value;
    for (let i = 0; i < 200; i++) {
      theirs.clock.update(1 / 20, true);
      expect(theirs.sky.value).toBeGreaterThanOrEqual(previous);
      previous = theirs.sky.value;
    }
    run(mine.clock, 10, true);
    expect(theirs.sky.value).toBeCloseTo(mine.sky.value, 3);
  });

  it('직접 고른 시간은 뒤로 돌아가는 것이라도 상대가 따른다', () => {
    const [mine, theirs] = [make(), make()];
    for (const { clock } of [mine, theirs]) {
      clock.choose('morning');
      run(clock, 10, true);
    }
    mine.clock.choose('stars');
    theirs.clock.receive(mine.clock.data);
    run(theirs.clock, 15, true);
    expect(theirs.sky.value).toBeCloseTo(0.05, 2);
    // 늦게 도착한 옛 시간은 무시한다.
    expect(theirs.clock.receive([1, 1, 1.85])).toBe(true);
    expect(theirs.clock.value).toBe(0.05);
  });
});
