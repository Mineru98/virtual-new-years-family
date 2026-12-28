// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM } from '../src/game/activity';
import { PLACE } from '../src/game/seats';
import { createDuo, type Side } from './tools/duo';
import { fakeTimers } from './tools/net';

const flat = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

describe('둘이 함께 놀기', () => {
  let a: Side;
  let b: Side;
  let duo: ReturnType<typeof createDuo>;
  let run: (seconds: number, each?: () => void) => void;

  /** 두 사람을 놀거리의 자리에 나란히 세운다. */
  const gather = (spot: keyof Side['world']['spots'], dx = 0, dz = 0) => {
    const { x, z } = a.world.spots[spot];
    a.go(x + dx, z + dz - 0.6);
    b.go(x + dx, z + dz + 0.6);
    run(1);
  };

  beforeEach(() => {
    fakeTimers();
    duo = createDuo();
    ({ a, b, run } = duo);
    duo.wire.setStatus('connected');
    run(1);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('서로의 이름이 보이고, 걸으면 상대 화면에서도 걷는다', () => {
    expect(a.ui.textContent).toContain('하나');
    expect(b.ui.textContent).toContain('민루');
    a.input.move.set(0, 1);
    run(2);
    a.input.move.set(0, 0);
    run(1);
    expect(a.walker.motion.position.x - a.world.spots.spawnA.x).toBeGreaterThan(4);
    expect(flat(b.remote!.position, a.walker.motion.position)).toBeLessThan(0.05);
    expect(b.remote!.avatar.group.visible).toBe(true);
  });

  it('손을 잡으면 앞장선 사람을 따라가고, 놓으면 멈춘다', () => {
    const { x, z } = a.world.spots.spawnA;
    a.go(x, z, 0);
    b.go(x + 0.9, z, 0);
    run(1);
    a.press('손잡기');
    run(0.3);
    b.press('손잡기');
    run(0.3);
    expect([a.play.hands.role, b.play.hands.role]).toEqual(['lead', 'follow']);
    a.input.move.set(0, 1);
    run(3);
    a.input.move.set(0, 0);
    run(1);
    expect(flat(b.walker.motion.position, a.walker.motion.position)).toBeCloseTo(0.7, 1);
    expect(b.walker.motion.position.z).toBeGreaterThan(z + 5);
    // 따라가던 사람이 조이스틱을 밀면 앞장선다.
    b.input.move.set(0, 1);
    run(1);
    b.input.move.set(0, 0);
    expect([a.play.hands.role, b.play.hands.role]).toEqual(['follow', 'lead']);
    b.press('손 놓기');
    run(0.3);
    expect([a.play.hands.role, b.play.hands.role]).toEqual([null, null]);
  });

  it('같은 차를 타고 달리고, 자리를 바꾸고, 내려도 차가 같은 곳에 있다', () => {
    const at = a.car.body.position;
    a.go(at.x, at.z - 1.6);
    b.go(at.x, at.z + 1.6);
    run(1);
    a.press('운전하기');
    run(0.5);
    b.press('옆자리에 타기');
    run(0.5);
    expect([a.walker.place, b.walker.place]).toEqual([PLACE.driver, PLACE.passenger]);
    expect([a.remote!.place, b.remote!.place]).toEqual([PLACE.passenger, PLACE.driver]);
    a.press('자동');
    let worst = 0;
    run(20, () => {
      const seat = b.walker.motion.position;
      worst = Math.max(worst, flat(seat, b.car.body.position));
    });
    expect(a.car.body.speed).toBeGreaterThan(6);
    expect(flat(a.car.body.position, b.car.body.position)).toBeLessThan(4);
    // 옆자리의 사람은 늘 좌석에 붙어 있다.
    expect(worst).toBeLessThan(1);
    b.press('라디오');
    run(0.3);
    expect(a.sync.shared.radio).toBe(1);
    expect(a.played.at(-1) ?? '').not.toBe('');
    b.press('만세');
    // 핸들을 잡으면 자동 드라이브가 꺼진다.
    a.input.move.set(0, -1);
    run(6);
    a.input.move.set(0, 0);
    run(1);
    expect(a.car.autopilot).toBe(false);
    run(3);
    expect(a.car.body.stopped).toBe(true);
    expect(flat(a.car.body.position, b.car.body.position)).toBeLessThan(0.1);
    b.press('자리');
    run(0.3);
    a.answer('바꾸기');
    run(1);
    expect([a.walker.place, b.walker.place]).toEqual([PLACE.passenger, PLACE.driver]);
    b.press('차에서 내리기');
    a.press('차에서 내리기');
    run(1.5);
    expect([a.walker.place, b.walker.place]).toEqual([0, 0]);
    expect(a.sync.shared.car).toEqual(b.sync.shared.car);
    expect(flat(a.car.body.position, b.car.body.position)).toBeLessThan(0.1);
    expect(flat(b.walker.motion.position, b.car.body.position)).toBeGreaterThan(1.2);
  });

  it('운전하던 사람의 연결이 끊기면 차가 안전하게 멈춘다', () => {
    const at = a.car.body.position;
    a.go(at.x, at.z - 1.6);
    b.go(at.x, at.z + 1.6);
    run(1);
    a.press('운전하기');
    b.press('옆자리에 타기');
    run(0.5);
    a.press('자동');
    run(10);
    expect(b.car.body.speed).toBeGreaterThan(4);
    duo.wire.setStatus('searching');
    run(0.2);
    expect(b.car.body.speed).toBeGreaterThan(1);
    run(8);
    expect(b.car.body.stopped).toBe(true);
    expect(b.walker.place).toBe(PLACE.passenger);
  });

  it('비어 있는 차를 가까이 부르면 상대 화면에서도 옮겨진다', () => {
    b.go(-60, 100);
    run(0.5);
    b.car.call();
    run(0.5);
    expect(flat(b.car.body.position, a.car.body.position)).toBeLessThan(0.1);
    expect(a.sync.shared.car).toEqual(b.sync.shared.car);
    expect(b.world.terrain.roadAt(b.car.body.position.x, b.car.body.position.z)).toBeGreaterThan(0.9);
  });

  it('모닥불 앞에 나란히 앉고, 자리가 겹치면 한 사람이 옆으로 옮긴다', () => {
    gather('campfire', -2.2);
    a.press('모닥불');
    b.press('모닥불');
    run(1);
    expect(new Set([a.walker.place, b.walker.place])).toEqual(new Set([PLACE.fire, PLACE.fire + 1]));
    expect(a.remote!.place).toBe(b.walker.place);
    expect(flat(a.walker.motion.position, b.walker.motion.position)).toBeGreaterThan(0.5);
    a.press('일어나기');
    run(0.5);
    expect(a.walker.place).toBe(0);
    expect(b.remote!.place).toBe(0);
  });

  it('그네의 흔들림이 두 화면에서 같다', () => {
    gather('swing', 0.9);
    a.press('그네');
    run(0.5);
    b.press('그네');
    run(0.5);
    expect(new Set([a.walker.place, b.walker.place])).toEqual(new Set([PLACE.swing, PLACE.swing + 1]));
    for (let i = 0; i < 4; i++) {
      a.press('구르기');
      run(1.3);
    }
    run(2);
    const [mine, theirs] = [a, b].map(({ walker }) => walker.motion.position.y);
    const [seatA, seatB] = [a, b].map(({ world }) => world.part('swing.seat')?.rotation.x ?? 0);
    expect(Math.abs(seatA - seatB)).toBeLessThan(0.05);
    expect(Math.abs(mine - theirs)).toBeLessThan(0.05);
    let most = 0;
    run(4, () => (most = Math.max(most, Math.abs(b.world.part('swing.seat')?.rotation.x ?? 0))));
    expect(most).toBeGreaterThan(0.08);
  });

  it('종을 함께 치면 크게 울리고 횟수가 함께 오른다', () => {
    gather('bell', 0, -1.6);
    a.press('종');
    run(0.4);
    b.press('함께 치기');
    run(3);
    expect(a.sync.shared.strokes).toEqual([1, 1]);
    expect(b.sync.shared.strokes).toEqual([1, 1]);
    for (const side of [a, b]) expect(side.played.some((line) => /^bell .* true$/.test(line))).toBe(true);
    run(5);
    a.press('종');
    run(3);
    expect(b.sync.shared.strokes).toEqual([2, 1]);
    // 혼자 친 종은 작게 울린다.
    expect(b.played.filter((line) => line.startsWith('bell ')).at(-1)).toMatch(/false$/);
  });

  it('둘 다 떡국을 먹어야 함께 한 살을 먹는다', () => {
    gather('foodtruck', 2.2);
    a.press('떡국');
    run(1);
    expect(b.remote!.item).toBe(ITEM.bowl);
    run(8);
    expect(b.sync.shared.bowls).toEqual([1, 0]);
    expect(a.ui.textContent).not.toContain('한 살 더');
    b.press('떡국');
    run(8.5);
    expect(a.sync.shared.bowls).toEqual([1, 1]);
    for (const side of [a, b]) expect(side.world.emitted.hearts).toBeGreaterThan(0);
  });

  it('소원을 적은 등불이 두 화면에 뜬다', () => {
    gather('lanterns');
    const launch = vi.spyOn(b.play.fleet, 'launch');
    a.press('등불');
    const input = a.ui.querySelector<HTMLInputElement>('input.wish')!;
    input.value = '올해도 함께';
    a.press('띄우기');
    run(1);
    expect(launch).toHaveBeenCalledOnce();
    expect(launch.mock.calls[0][1]).toBe('올해도 함께');
  });

  it('불꽃막대를 들면 상대 화면에도 빛이 켜지고, 불꽃놀이는 같은 모양으로 터진다', () => {
    gather('sparklers');
    a.press('불꽃막대');
    run(1);
    expect(b.remote!.item).toBe(ITEM.sparkler);
    expect(b.world.lights.get('sparkler-partner')).toBeGreaterThan(0);
    a.press('끄기');
    run(1);
    expect(b.world.lights.get('sparkler-partner')).toBe(0);

    gather('fireworks');
    const [mine, theirs] = [vi.spyOn(a.play.fireworks, 'launch'), vi.spyOn(b.play.fireworks, 'launch')];
    a.press('불꽃');
    const shot = mine.mock.calls[0].slice(0, 1).concat(mine.mock.calls[0][2] as never);
    run(4);
    expect(theirs).toHaveBeenCalledOnce();
    expect([theirs.mock.calls[0][0], theirs.mock.calls[0][2]]).toEqual(shot);
  });

  it('번갈아 돌을 쌓으면 두 화면의 돌탑이 같다', () => {
    gather('cairn', -0.9);
    a.press('돌');
    run(3);
    expect(b.sync.shared.cairn.stones).toHaveLength(1);
    b.press('돌');
    run(3);
    expect(a.sync.shared.cairn).toEqual(b.sync.shared.cairn);
    expect(a.sync.shared.cairn.stones).toHaveLength(2);
  });

  it('복주머니를 하나씩 찾으면 둘 다 찾은 것이 되고, 열두 개를 모으면 금빛 불꽃이 오른다', () => {
    const { pouches } = a.world;
    const fire = vi.spyOn(b.play.fireworks, 'launch');
    pouches.forEach((at, i) => {
      const finder = i % 2 ? b : a;
      finder.go(at.x + 0.5, at.z);
      run(0.4);
      finder.press('복주머니');
      run(0.4);
      finder.press('고이 간직하기');
      run(0.4);
    });
    expect(a.sync.shared.pouches).toBe(2 ** 12 - 1);
    expect(b.sync.shared.pouches).toBe(2 ** 12 - 1);
    run(6);
    expect(fire).toHaveBeenCalled();
  });

  it('연과 갈매기 밥도 상대에게 보인다', () => {
    gather('kite');
    a.press('연');
    run(1);
    expect(b.remote!.item).toBe(ITEM.kite);
    a.press('연 거두기');
    run(0.5);
    expect(b.remote!.item).toBe(ITEM.none);
    gather('pier', -1);
    b.press('갈매기');
    run(1);
    expect(a.remote!.item).toBe(ITEM.bread);
  });

  it('편지를 쓰면 상대의 우체통에 도착한다', () => {
    a.play.letters.write();
    a.ui.querySelector('textarea')!.value = '새해에도 잘 부탁해';
    a.press('우체통에 넣기');
    run(0.5);
    expect(b.sync.letters.map(({ text }) => text)).toEqual(['새해에도 잘 부탁해']);
    expect(b.sync.firstUnread).toBe(0);
  });

  it('하늘의 시간을 함께 보고, 해가 뜨는 순간을 같이 축하한다', () => {
    b.clock.choose('sunrise');
    b.sync.sendClock(b.clock.data);
    run(8);
    expect(a.world.clock.value).toBeCloseTo(b.world.clock.value, 2);
    const counted = new Set<string>();
    let greeted = 0;
    run(33, () => {
      if ([a, b].every(({ ui }) => ui.textContent?.includes('새해 복 많이 받으세요'))) greeted++;
      const digit = /^\s*(10|[1-9])\s*$/.exec(a.ui.querySelector('.countdown')?.textContent ?? '')?.[1];
      if (digit) counted.add(digit);
    });
    expect(counted.size).toBe(10);
    expect(greeted).toBeGreaterThan(60);
    for (const side of [a, b]) {
      expect(side.world.clock.value).toBeGreaterThan(1);
      expect(side.heard('bell')).toBe(true);
    }
  });

  it('연결이 끊겼다가 돌아오면 따로 한 일이 합쳐진다', () => {
    duo.wire.setStatus('searching');
    run(1);
    expect(a.remote).toBeNull();
    a.sync.update({ pouches: a.sync.shared.pouches | 1 });
    b.sync.update({ pouches: b.sync.shared.pouches | 8 });
    duo.wire.setStatus('connected');
    run(1);
    expect(a.sync.shared.pouches).toBe(9);
    expect(b.sync.shared).toEqual(a.sync.shared);
    expect(a.remote).not.toBeNull();
  });
});
