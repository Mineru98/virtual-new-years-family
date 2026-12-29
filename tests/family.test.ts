// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLACE } from '../src/game/seats';
import { arcPlace } from '../src/game/spawn';
import { laneAt } from '../src/player/autopilot';
import { map, spots } from '../src/world/layout';
import { HOUR, SHOW_RATE } from '../src/world/timeline';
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

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const nextTo = (side: Side, vehicle: number, left: number, ahead: number) => {
  const { body } = side.rides.list[vehicle];
  const { x, z } = body.position;
  side.go(x + Math.cos(body.heading) * left + Math.sin(body.heading) * ahead, z - Math.sin(body.heading) * left + Math.cos(body.heading) * ahead);
};

describe('함께 들어오기', () => {
  it('여덟 자리는 서로 1 m쯤 떨어진 반원이고, 앞쪽은 바다로 트여 있다', () => {
    const places = Array.from({ length: 8 }, (_, i) => arcPlace(spots.spawn, spots.spawn.heading, i));
    for (const [i, a] of places.entries()) for (const b of places.slice(i + 1)) expect(flat(a, b)).toBeGreaterThan(0.95);
    // heading이 +x이면 뒤쪽은 -x이다.
    for (const { x } of places) expect(x).toBeLessThan(spots.spawn.x);
    // 두 사람만 와도 나란히 선다.
    expect(flat(places[0], places[1])).toBeLessThan(1.3);
  });

  it('다섯 명이 서로를 보고, 이름표와 가족 줄에 모두 나온다', () => {
    const { people } = createFamily(5);
    for (const side of people) {
      expect(side.crew.family).toHaveLength(4);
      expect(side.ui.querySelector('.family b')?.textContent).toBe('5명');
      expect(side.ui.querySelectorAll('.name-tag')).toHaveLength(4);
      for (const other of people) if (other !== side) expect(flat(side.sees(other)?.player.position ?? { x: 0, z: 0 }, other.walker.motion.position)).toBeLessThan(0.05);
    }
  });

  it('나가면 캐릭터와 이름표가 사라지고 부드럽게 알려 준다', () => {
    const { people, run } = createFamily(3);
    run(12);
    const [a, , c] = people.splice(2, 1).concat(people).reverse();
    c.leave();
    run(3);
    expect(a.crew.family).toHaveLength(1);
    expect(a.ui.querySelectorAll('.name-tag')).toHaveLength(1);
    expect(a.ui.textContent).toContain(`${c.name} 님이 나갔어요.`);
  });

  it('색이 겹치게 바꾸려고 하면 비어 있는 색만 고를 수 있다', () => {
    const { people, run } = createFamily(3);
    const [a, b] = people;
    a.press('목록 열기');
    a.press('모습 바꾸기');
    const swatches = [...a.ui.querySelectorAll<HTMLInputElement>('.swatch input')];
    expect(swatches.map(({ disabled }) => disabled)).toEqual([false, true, true, false, false, false, false, false]);
    swatches[4].click();
    a.press('좋아요');
    run(0.5);
    expect(b.sees(a)?.avatar.tint).toBe(4);
  });
});

describe('버스와 오픈카', () => {
  /** 모두 버스에 타고 첫 번째 사람이 운전한다. */
  const board = (people: Side[], run: (seconds: number) => void) => {
    people.forEach((side, i) => nextTo(side, 0, i % 2 ? -1.8 : 1.8, 1.55 - Math.floor(i / 2) * 1.05));
    run(0.4);
    people[0].press('버스 운전하기');
    run(0.3);
    for (const side of people.slice(1)) side.press('버스에 타기');
    run(1.6);
  };

  it('여섯 명이 한꺼번에 타도 모두 다른 자리에 앉고, 엉덩이가 의자에 닿는다', () => {
    const { people, run } = createFamily(6);
    board(people, run);
    const places = people.map(({ walker }) => walker.place);
    expect(new Set(places).size).toBe(6);
    expect(places[0]).toBe(PLACE.bus);
    for (const side of people) {
      const seat = side.game.debug.seats.find(side.walker.place);
      const { me } = side.game.debug;
      expect(me.group.position.distanceTo(seat?.at ?? me.group.position)).toBeCloseTo(me.seatHeight, 3);
      for (const other of people) if (other !== side) expect(side.sees(other)?.player.place).toBe(other.walker.place);
    }
  });

  it('승객의 화면에서도 버스가 부드럽게 달리고, 몸이 뒤처지지 않는다', () => {
    const { people, run } = createFamily(3);
    board(people, run);
    people[0].press('자동');
    run(14);
    const [driver, rider] = people;
    let before = rider.rides.list[0].body.position.clone();
    let worst = 0;
    const speeds: number[] = [];
    for (let i = 0; i < 90; i++) {
      run(1 / 30);
      const { body } = rider.rides.list[0];
      speeds.push(body.position.distanceTo(before) * 30);
      before = body.position.clone();
      worst = Math.max(worst, flat(body.position, rider.walker.motion.position));
    }
    expect(Math.min(...speeds)).toBeGreaterThan(8);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(4);
    expect(worst).toBeLessThan(2.2);
    expect(flat(driver.rides.list[0].body.position, rider.rides.list[0].body.position)).toBeLessThan(5);
  });

  it('운전하던 휴대폰이 잠기면 버스가 멈추고, 다른 사람이 운전대를 잡을 수 있다', () => {
    const { people, run } = createFamily(3);
    board(people, run);
    people[0].press('자동');
    run(6);
    const [locked] = people.splice(0, 1);
    locked.away(true);
    run(14);
    for (const side of people) expect(side.rides.list[0].body.stopped).toBe(true);
    expect(flat(people[0].rides.list[0].body.position, people[1].rides.list[0].body.position)).toBeLessThan(0.1);
  });

  it('같은 차에 탄 가족과 자리를 바꾼다', () => {
    const { people, run } = createFamily(2);
    board(people, run);
    const [a, b] = people;
    const [mine, theirs] = [a.walker.place, b.walker.place];
    const member = a.sees(b);
    if (!member) throw new Error('보이지 않습니다');
    a.rides.toward(member)[0].act(true);
    run(0.4);
    b.answer('바꾸기');
    run(1.5);
    expect([a.walker.place, b.walker.place]).toEqual([theirs, mine]);
    expect(b.rides.driving).toBe(true);
  });

  it('같은 순간에 같은 자리에 앉으면 한 사람만 다음 자리로 옮긴다', () => {
    const { people, run } = createFamily(3);
    const [a, b, c] = people;
    for (const side of people) nextTo(side, 0, -1.8, 0.5);
    run(0.3);
    a.press('버스에 타기');
    b.press('버스에 타기');
    expect(a.walker.place).toBe(b.walker.place);
    run(2);
    expect(a.walker.place).not.toBe(b.walker.place);
    expect(c.sees(a)?.player.place).toBe(a.walker.place);
    expect(c.sees(b)?.player.place).toBe(b.walker.place);
  });

  it('자동으로 달리는 버스는 길을 막은 오픈카를 비켜 가고, 사람이 나오면 속도를 줄인다', () => {
    const { people, run } = createFamily(2);
    const [driver, walker] = people;
    // 곧은 다리 위의 같은 차로에 두 대를 앞뒤로 세운다.
    const at = [330, 352].map((index) => laneAt(index, 1, { x: 0, z: 0, heading: 0 })).map(({ x, z, heading }): [number, number, number] => [x, z, heading]);
    for (const side of people) side.rides.list.forEach((ride, i) => ride.moveTo(at[i]));
    driver.sync.update({ vehicles: [at[0], at[1]] });
    run(0.5);
    nextTo(driver, 0, 1.8, 1.5);
    run(0.3);
    driver.press('버스 운전하기');
    run(0.3);
    driver.press('자동');
    const [bus, car] = driver.rides.list;
    let closest = Infinity;
    let passed = false;
    for (let i = 0; i < 30 * 30 && !passed; i++) {
      run(1 / 30);
      closest = Math.min(closest, bus.gap(car.body.position));
      passed = bus.gapAhead(car.body.position, 6) < -14;
    }
    expect(passed).toBe(true);
    expect(closest).toBeGreaterThan(car.spec.halfWidth);
    // 사람이 길 가운데로 나온다. 버스는 속도를 줄이고, 사람은 가만히 있어도 옆으로 비켜선다.
    const front = bus.body.position.clone();
    front.x += Math.sin(bus.body.heading) * 22;
    front.z += Math.cos(bus.body.heading) * 22;
    walker.go(front.x, front.z, bus.body.heading);
    const before = bus.body.speed;
    let slowest = Infinity;
    for (let i = 0; i < 30 * 5; i++) {
      run(1 / 30);
      slowest = Math.min(slowest, Math.abs(bus.body.speed));
      expect(bus.gap(walker.walker.motion.position)).toBeGreaterThan(0.2);
    }
    expect(slowest).toBeLessThan(before - 2);
  });
});

describe('사람에게 다가가기', () => {
  it('멀리 있는 가족의 옆으로 가고, 버스에 탄 가족에게는 빈자리로 간다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    b.go(60, 262, 1);
    run(1);
    a.press('목록 열기');
    a.press('옆으로 가기');
    run(1);
    expect(flat(a.walker.motion.position, b.walker.motion.position)).toBeLessThan(1.6);
    nextTo(b, 0, 1.8, 1.5);
    run(0.6);
    b.press('버스 운전하기');
    run(0.6);
    a.press('목록 열기');
    a.press('버스에 타기');
    run(1);
    expect(a.rides.riding).toBe(true);
  });

  it('정한 자리로 걸어가서 자세를 취하고, 조이스틱을 밀면 그만둔다', () => {
    const { people, run } = createFamily(1);
    const [{ game, walker, input }] = people;
    const { stage } = game.debug.session ?? {};
    const at = walker.motion.position.clone();
    at.x += 30;
    stage?.walkTo(at, 0, 'clap');
    run(0.4);
    expect(walker.motion.speed).toBeGreaterThan(1);
    run(5);
    expect(flat(walker.motion.position, at)).toBeLessThan(0.05);
    expect(walker.held).toBe('clap');
    expect(walker.motion.heading).toBeCloseTo(0, 2);
    input.move.set(0, 1);
    run(0.5);
    expect(walker.held).toBeNull();
  });
});

describe('하늘', () => {
  it('한 사람이 고르면 모두의 하늘이 바뀌고, 멈추기도 함께한다', () => {
    const { people, run } = createFamily(4);
    people[2].press('메뉴');
    people[2].press('하늘 시간');
    people[2].press('별밤');
    run(12);
    for (const { clock } of people) expect(clock.shown).toBeCloseTo(-0.5, 2);
    people[1].press('메뉴');
    people[1].press('하늘 시간');
    const hold = people[1].ui.querySelector<HTMLInputElement>('.check input');
    expect(hold?.checked).toBe(true);
    hold?.click();
    people[1].press('닫기');
    run(3);
    for (const { clock } of people) expect(clock.value).toBeGreaterThan(-0.49);
  });

  it('드론쇼가 시작되면 한 번 알려 주고, 가장 잘 보이는 곳으로 데려다준다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    a.go(62, 270, 0);
    b.go(62, 274, 0);
    a.press('메뉴');
    a.press('하늘 시간');
    a.press('드론쇼');
    run(14);
    expect(a.ui.textContent).toContain('광안리 드론쇼가 시작돼요');
    for (const side of people) side.press('가장 잘 보이는 곳으로');
    run(1);
    for (const { walker } of people) expect(flat(walker.motion.position, spots.view)).toBeLessThan(4);
    expect(flat(a.walker.motion.position, b.walker.motion.position)).toBeGreaterThan(0.8);
  });

  it('쇼를 보러 온 자리에 가만히 서 있으면 끝까지 하늘을 보고, 모닥불에 앉은 사람의 화면은 돌리지 않는다', () => {
    const { people, run } = createFamily(2);
    const [watcher, sitter] = people;
    for (const { clock } of people) clock.value = HOUR.showStart + 40 * SHOW_RATE;
    watcher.go(spots.view.x + 2, spots.view.z, 0);
    sitter.go(spots.campfire.x, spots.campfire.z + 5, 0);
    run(12);
    const toStage = Math.atan2(map.stage.x - spots.view.x, map.stage.z - spots.view.z);
    expect(watcher.rig.yaw).toBeCloseTo(toStage, 1);
    expect(watcher.rig.pitch).toBeGreaterThan(0.15);
    expect(sitter.rig.yaw).toBeCloseTo(0, 1);
  });

  it('여명에서 해돋이 보러 가기를 누르면 모두 함께 흐른다', () => {
    const { people, run } = createFamily(2);
    for (const { clock } of people) clock.value = 0.545;
    run(3);
    expect(people.every((side) => side.has('해돋이 보러 가기'))).toBe(true);
    people[1].press('해돋이 보러 가기');
    run(1);
    for (const { clock } of people) expect(clock.value).toBeGreaterThan(0.56);
    expect(people.some((side) => side.has('해돋이 보러 가기'))).toBe(false);
  });
});
