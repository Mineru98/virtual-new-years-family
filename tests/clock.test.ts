import { describe, expect, it, vi } from 'vitest';
import { Cues } from '../src/game/cues';
import { flow, GO_AT, SHOW_WAIT_AT, skyScenes, startHour, SunClock, WAIT_AT } from '../src/game/sun-clock';
import type { SkyClock } from '../src/world/api';
import { HOUR, MIDNIGHT, MIDNIGHT_SECONDS, SHOW_SECONDS, showSeconds } from '../src/world/timeline';

const make = (value = 0) => {
  const sky = { value: 0, rate: 0 } as SkyClock;
  const clock = new SunClock(sky);
  clock.value = value;
  clock.snap();
  return { sky, clock };
};
const run = (clock: SunClock, seconds: number, together: boolean, step = 1 / 20, each?: () => void) => {
  for (let t = 0; t < seconds - 1e-9; t += step) {
    clock.update(step, together);
    each?.();
  }
};

describe('하늘의 시계', () => {
  it('저녁에 들어오면 노을에서, 새벽 5시부터 오후 4시 전까지는 해뜨기 전에서 시작한다', () => {
    const at = (hour: number, minute = 0) => startHour(new Date(2026, 11, 31, hour, minute));
    expect([at(16), at(20), at(23, 59), at(0), at(4, 59)]).toEqual([HOUR.dusk, HOUR.dusk, HOUR.dusk, HOUR.dusk, HOUR.dusk]);
    expect([at(5), at(9), at(15, 59)]).toEqual([0.1, 0.1, 0.1]);
  });

  it.each([false, true])('드론쇼는 저절로 시작하지 않는다. 여럿이어도 시작하기를 누를 때까지 밤에서 기다린다', (together) => {
    const { clock, sky } = make(HOUR.dusk);
    run(clock, 900, together);
    expect(clock.value).toBeCloseTo(SHOW_WAIT_AT, 6);
    expect(clock.waiting).toBe('show');
    expect(sky.rate).toBe(0);
    expect(showSeconds(sky.value)).toBeNull();
    // 값은 백만분의 일로 반올림해서 보낸다. 받은 쪽도 똑같이 기다려야 한다.
    const guest = make().clock;
    guest.receive([1, 0, clock.data[2]]);
    run(guest, 60, true);
    expect(guest.waiting).toBe('show');
  });

  it('드론쇼는 시간을 멈추거나 다시 감는 동안에는 하지 않고, 끝나면 하늘이 빈다', () => {
    const { clock, sky } = make(HOUR.showStart);
    run(clock, 60, true);
    expect([sky.running, clock.show !== null]).toEqual([true, true]);
    clock.hold(true);
    run(clock, 2, true);
    expect([sky.running, clock.show]).toEqual([false, null]);
    clock.hold(false);
    run(clock, 2, true);
    expect(sky.running).toBe(true);
    clock.choose('dawn');
    run(clock, 0.5, true);
    expect(sky.running).toBe(false);
    const { clock: whole, sky: above } = make(HOUR.showStart);
    run(whole, SHOW_SECONDS + 1, true);
    expect([showSeconds(above.value), whole.show]).toEqual([null, null]);
  });

  it('노을 50초 뒤가 밤이고, 드론쇼를 시작하면 곧 막이 올라 236초 동안 하고, 그 뒤 45초면 여명이다', () => {
    const { clock } = make(HOUR.dusk);
    run(clock, 50, false);
    expect(clock.value).toBeCloseTo(HOUR.night, 4);
    run(clock, 60, false);
    clock.go();
    run(clock, 3, false);
    expect(clock.value).toBeCloseTo(HOUR.showStart, 4);
    run(clock, MIDNIGHT_SECONDS, false);
    expect(clock.value).toBeCloseTo(MIDNIGHT, 4);
    expect(clock.show).toBeCloseTo(MIDNIGHT_SECONDS, 1);
    run(clock, SHOW_SECONDS - MIDNIGHT_SECONDS, false);
    expect(clock.value).toBeCloseTo(HOUR.showEnd, 4);
    run(clock, 45, false);
    expect(clock.value).toBeCloseTo(WAIT_AT, 4);
  });

  it('화면이 느린 휴대폰에서도 같은 때에 같은 하늘을 본다', () => {
    const [smooth, choppy] = [make(HOUR.showStart), make(HOUR.showStart)];
    run(smooth.clock, 400, true, 1 / 60);
    run(choppy.clock, 400, true, 1 / 4);
    expect(choppy.clock.value).toBeCloseTo(smooth.clock.value, 5);
    expect(flow(HOUR.showStart, 1000, true, false)).toBeCloseTo(flow(flow(HOUR.showStart, 400, true, false), 600, true, false), 6);
  });

  it('혼자서는 여명에서 기다리다가, 해돋이 보러 가기를 누르면 150초 뒤에 해가 뜬다', () => {
    const { clock, sky } = make(0.1);
    run(clock, 600, false);
    expect(sky.value).toBeCloseTo(WAIT_AT, 3);
    expect(sky.rate).toBe(0);
    expect(clock.waiting).toBe('sunrise');
    clock.go();
    expect(clock.waiting).toBeNull();
    run(clock, 149, false);
    expect(clock.sinceSunrise).toBeCloseTo(-1, 0);
    run(clock, 1.2, false);
    expect(clock.shown).toBeGreaterThanOrEqual(1);
    run(clock, 299, false);
    expect(clock.value).toBeCloseTo(HOUR.morning, 2);
    run(clock, 60, false);
    expect(clock.value).toBe(HOUR.morning);
  });

  it('둘 이상이면 잠시 기다린 뒤 저절로 흐른다', () => {
    const { clock } = make(WAIT_AT);
    run(clock, 24, true);
    expect(clock.waiting).toBe('sunrise');
    run(clock, 2, true);
    expect(clock.waiting).toBeNull();
    expect(clock.value).toBeGreaterThan(GO_AT);
  });

  it('여명과 아침, 별밤은 멈춰 있고 나머지는 이어서 흐른다', () => {
    for (const [scene, { value, held }] of Object.entries(skyScenes)) {
      const { clock } = make(0.3);
      clock.choose(scene as keyof typeof skyScenes);
      expect(clock.held).toBe(held);
      run(clock, 8, true);
      if (held) expect(clock.shown).toBeCloseTo(value, 2);
      else expect(clock.value).toBeGreaterThan(value);
    }
  });

  it('막 들어온 사람은 방의 시간을 따르고, 방의 시간을 앞당기지 않는다', () => {
    const room = make(HOUR.dusk).clock;
    room.settle();
    run(room, 90, true);
    const guest = make(0.1).clock;
    expect(room.receive(guest.data)).toBe(true);
    expect(room.value).toBeLessThan(-1);
    expect(guest.receive(room.data)).toBe(false);
    expect(guest.value).toBeCloseTo(room.value, 5);
    // 아무도 만나지 못한 사람은 자기 시간을 갖는다. 그 뒤에 온 사람은 그 시간을 따른다.
    guest.settle();
    expect(guest.data[0]).toBe(1);
  });

  it('시간이 어긋나면 앞선 쪽을 따르고, 거꾸로 흐르지 않는다', () => {
    const [mine, theirs] = [make(), make()];
    for (const { clock } of [mine, theirs]) clock.settle();
    run(mine.clock, 12, true);
    run(theirs.clock, 9, true);
    expect(theirs.clock.receive(mine.clock.data)).toBe(false);
    expect(theirs.clock.value).toBeCloseTo(mine.clock.value, 5);
    const late = make();
    late.clock.settle();
    expect(mine.clock.receive(late.clock.data)).toBe(true);
    let previous = theirs.sky.value;
    run(theirs.clock, 10, true, 1 / 20, () => {
      expect(theirs.sky.value).toBeGreaterThanOrEqual(previous);
      previous = theirs.sky.value;
    });
    run(mine.clock, 10, true);
    expect(theirs.sky.value).toBeCloseTo(mine.sky.value, 3);
  });

  it('드론쇼에서 0.2초만 뒤처져도 알려 준다', () => {
    const [mine, theirs] = [make(HOUR.showStart), make(HOUR.showStart)];
    for (const { clock } of [mine, theirs]) clock.settle();
    run(mine.clock, 10.2, true, 1 / 30);
    run(theirs.clock, 10, true, 1 / 30);
    expect(mine.clock.receive(theirs.clock.data)).toBe(true);
    theirs.clock.receive(mine.clock.data);
    expect(Math.abs((showSeconds(theirs.clock.value) ?? 0) - (showSeconds(mine.clock.value) ?? 0))).toBeLessThan(0.01);
    expect(mine.clock.receive(theirs.clock.data)).toBe(false);
  });

  it('직접 고른 시간은 뒤로 돌아가는 것이라도 모두 따른다', () => {
    const [mine, theirs] = [make(), make()];
    for (const { clock } of [mine, theirs]) {
      clock.choose('morning');
      run(clock, 10, true);
    }
    mine.clock.choose('stars');
    theirs.clock.receive(mine.clock.data);
    run(theirs.clock, 15, true);
    expect(theirs.sky.value).toBeCloseTo(HOUR.stars, 2);
    // 늦게 도착한 옛 시간은 무시한다.
    expect(theirs.clock.receive([1, 1, 1.85])).toBe(true);
    expect(theirs.clock.value).toBe(HOUR.stars);
  });

  it('하늘을 새로 고르는 동안 스쳐 지나가는 드론쇼와 해돋이는 세지 않는다', () => {
    const { clock } = make(1.85);
    clock.choose('dusk');
    let seen = 0;
    run(clock, 12, true, 1 / 30, () => {
      if (clock.show !== null || (clock.sinceSunrise ?? 99) < 1) seen++;
    });
    expect(seen).toBe(0);
  });
});

describe('시간표', () => {
  it('때가 되면 한 번씩만 하고, 건너뛴 것은 하지 않는다', () => {
    const [first, second, third] = [vi.fn(), vi.fn(), vi.fn()];
    const cues = new Cues([{ at: 1, run: first }, { at: 5, run: second }, { at: 40, run: third }]);
    for (let t = 0; t < 10; t += 0.05) cues.update(t);
    expect([first, second, third].map((spy) => spy.mock.calls.length)).toEqual([1, 1, 0]);
    cues.update(60);
    cues.update(null);
    cues.update(4.99);
    cues.update(5.01);
    expect([first, second, third].map((spy) => spy.mock.calls.length)).toEqual([1, 2, 0]);
  });
});
