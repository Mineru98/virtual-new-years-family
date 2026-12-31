import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Letter, Profile, Shared, Vec3, YutState } from '../src/net/messages';
import { changeShared, mergeShared, newShared } from '../src/net/shared';
import { Sync } from '../src/net/sync';
import { Timeline } from '../src/net/timeline';
import { figureLabels } from '../src/player/family';
import { fakeTimers, Hub, MemoryStorage, profile } from './tools/net';

const yut = (step: number, change: Partial<YutState> = {}): YutState => ({ step, turn: 0, throws: [], last: 0, seed: 1, left: 1, pieces: [[0, 0], [0, 0]], winner: -1, ...change });

describe('상태 합치기', () => {
  it('늘어나기만 하는 값은 모두 살린다', () => {
    const a: Shared = { ...newShared(), pouches: 0b0101, strokes: { a: 3, b: 1 } };
    const b: Shared = { ...newShared(), pouches: 0b0110, strokes: { a: 2, b: 5, c: 1 } };
    expect(mergeShared(a, b)).toMatchObject({ pouches: 0b0111, strokes: { a: 3, b: 5, c: 1 } });
  });

  it('두 사람이 차를 한 대씩 동시에 세우고 라디오를 켜도 모두 남는다', () => {
    const start = newShared();
    const a = changeShared(start, { vehicles: [[1, 1, 1], start.vehicles[1]] });
    const b = changeShared(changeShared(start, { vehicles: [start.vehicles[0], [2, 2, 2]] }), { radio: [0, 3] });
    const merged = mergeShared(a, b);
    expect(merged.vehicles).toEqual([[1, 1, 1], [2, 2, 2]]);
    expect(merged.radio).toEqual([0, 3]);
    expect(mergeShared(merged, a)).toEqual(merged);
  });

  it('돌탑은 더 많이 쌓은 쪽을, 새로 쌓기 시작했으면 새 탑을 남긴다', () => {
    const tall: Shared = { ...newShared(), cairn: { round: 0, stones: [[0, 0, 0, 0], [1, 0, 0, 0]] } };
    const fresh: Shared = { ...newShared(), cairn: { round: 1, stones: [] } };
    expect(mergeShared(tall, newShared()).cairn.stones).toHaveLength(2);
    expect(mergeShared(tall, fresh).cairn.round).toBe(1);
  });

  it('윷놀이는 step이 큰 쪽이 새것이다', () => {
    const [a, b] = [yut(4), yut(5, { turn: 1 })];
    expect(mergeShared({ ...newShared(), yut: b }, { ...newShared(), yut: a }).yut).toEqual(b);
    expect(mergeShared({ ...newShared(), yut: a }, newShared()).yut).toEqual(a);
  });

  it('어떤 순서로 몇 번을 합쳐도 결과가 같다', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const make = (): Shared => ({
      vehicles: [0, 1].map(() => [random(3), random(3), 0] as Vec3) as [Vec3, Vec3],
      radio: [random(4), random(4)],
      pouches: random(4096),
      strokes: Object.fromEntries(Array.from({ length: random(16) }, () => [`k${random(24)}`, 1 + random(4)])),
      bowls: { a: random(3) },
      cairn: { round: random(2), stones: Array.from({ length: random(4) }, () => [random(3), 0, 0, 0]) },
      yut: random(3) ? yut(random(3), { last: 1 + random(5) }) : null,
      wishes: Array.from({ length: random(20) }, () => ({ text: random(4) ? '소원' : '', at: random(40), key: `k${random(2)}`, name: '엄마', tint: 0, slot: random(24) })),
      marks: [random(3), random(3), random(3), random(3)],
    });
    for (let i = 0; i < 300; i++) {
      const [a, b, c] = [make(), make(), make()];
      const left = mergeShared(mergeShared(a, b), c);
      expect(mergeShared(a, mergeShared(c, b))).toEqual(left);
      expect(mergeShared(left, b)).toEqual(left);
      expect(Object.keys(left.strokes).length).toBeLessThanOrEqual(16);
    }
  });
});

describe('상태 동기화', () => {
  let hub: Hub;
  const storages = new Map<string, MemoryStorage>();
  const idOf = (name: string) => `p${name.codePointAt(0)}`;
  const join = (name: string, change: Partial<Profile> = {}, id = idOf(name)) => {
    const storage = storages.get(name) ?? new MemoryStorage();
    storages.set(name, storage);
    return new Sync(hub.line(id), 'room', hub.lines.length === 1, profile(name, change), storage);
  };

  beforeEach(() => {
    fakeTimers();
    hub = new Hub();
    storages.clear();
  });
  afterEach(() => void vi.useRealTimers());

  it('만나면 서로의 이름과 따로 해 둔 일을 합친다', () => {
    const people = ['가', '나', '다', '라', '마'].map((name, i) => join(name, { tint: i }));
    people[0].update({ pouches: 0b1 });
    people[1].update({ pouches: 0b100 });
    for (const one of people) one.count('bowls');
    hub.settle();
    for (const one of people) {
      expect(one.peers).toHaveLength(4);
      expect(one.shared).toEqual(people[0].shared);
      expect(one.shared.pouches).toBe(0b101);
      expect(Object.values(one.shared.bowls)).toEqual([1, 1, 1, 1, 1]);
    }
    expect(people.map(({ host }) => host)).toEqual([true, false, false, false, false]);
  });

  it('아들 다섯과 딸 셋이 모두 이름을 쓰지 않고 들어와도, 어느 화면에서나 이름과 색이 저마다 다르다', () => {
    const looks = ['son', 'son', 'son', 'elderSon', 'youngerSon', 'daughter', 'daughter', 'youngerDaughter'] as const;
    const people = looks.map((figure, i) => {
      const one = join(String.fromCodePoint(0xac00 + i), { figure, name: figureLabels[figure], tint: i % 3 });
      if (i % 3 === 2) hub.settle(700);
      return one;
    });
    hub.settle(4000);
    const seen = people.map((one) => [one.me, ...one.peers.map((peer) => peer.profile)]);
    for (const family of seen) {
      expect(family).toHaveLength(8);
      expect(new Set(family.map(({ tint }) => tint)).size).toBe(8);
      expect(family.map(({ name }) => name).sort()).toEqual(['딸', '딸 2', '막내딸', '막내아들', '아들', '아들 2', '아들 3', '큰아들']);
      // 나를 부르는 이름이 모두의 화면에서 같다.
      expect(Object.fromEntries(family.map(({ key, name, tint }) => [key, `${name}/${tint}`]))).toEqual(Object.fromEntries(seen[0].map(({ key, name, tint }) => [key, `${name}/${tint}`])));
    }
    expect(people[0].me.name).toBe('아들');
  });

  it('같은 색을 고른 세 사람이 한 번에 나뉘고, 먼저 온 사람의 색은 바뀌지 않는다', () => {
    const [a, b] = [join('가', { tint: 2 }), join('나', { tint: 3 })];
    hub.settle();
    const [c, d] = [join('다', { tint: 2 }), join('라', { tint: 2 })];
    const changed = vi.fn();
    c.events.on('me', changed);
    hub.settle(1500);
    expect([a, b, c, d].map(({ me }) => me.tint)).toEqual([2, 3, 1, 4]);
    expect(changed).toHaveBeenCalledOnce();
    for (const one of [a, b, c, d]) expect(new Set([one.me, ...one.peers.map((peer) => peer.profile)].map(({ tint }) => tint)).size).toBe(4);
    expect(a.peer(idOf('다'))?.profile.tint).toBe(1);
    // 다른 사람이 쓰는 색을 고르면 빼앗지 않고 가까운 빈 색을 받는다.
    d.setProfile({ tint: 3 });
    a.setProfile({ tint: 0 });
    hub.settle();
    expect([a, b, c, d].map(({ me }) => me.tint)).toEqual([0, 3, 1, 4]);
    d.setProfile({ tint: 1 });
    expect(d.me.tint).toBe(2);
  });

  it('여러 사람이 같은 순간에 종을 치고 복주머니를 찾아도 하나도 사라지지 않는다', () => {
    const people = Array.from({ length: 8 }, (_, i) => join(String.fromCodePoint(0xac00 + i), { tint: i }));
    hub.settle();
    for (let round = 0; round < 5; round++) {
      people.forEach((one, i) => {
        one.count('strokes');
        one.update({ pouches: one.shared.pouches | (1 << i) });
      });
      if (round % 2) hub.deliver();
    }
    hub.settle();
    for (const one of people) {
      expect(one.shared).toEqual(people[0].shared);
      expect(Object.values(one.shared.strokes).reduce((a, b) => a + b)).toBe(40);
      expect(one.shared.pouches).toBe(255);
    }
  });

  it('편지는 모두에게 한 번만 가고, 나중에 온 사람은 누구에게서든 받는다', () => {
    const [a, b] = [join('가'), join('나')];
    hub.settle();
    const received = vi.fn();
    b.events.on('letters', received);
    a.writeLetter('올해도 건강하세요');
    b.writeLetter('사랑해요');
    hub.settle();
    expect(received).toHaveBeenCalledOnce();
    a.close();
    hub.settle();
    // 편지를 쓴 사람이 없어도 남아 있는 사람이 전해 준다.
    const c = join('다');
    hub.settle();
    expect(c.letters.map(({ text, name }) => [name, text])).toEqual([['가', '올해도 건강하세요'], ['나', '사랑해요']]);
    expect(c.firstUnread).toBe(0);
    // 이미 받은 편지는 다시 보내지 않는다.
    hub.sent.length = 0;
    const again = join('가', {}, 'again');
    hub.settle();
    const hellos = hub.sent.flatMap(({ from, message }) => (message.t === 'hello' ? [{ from, letters: message.letters.length }] : []));
    expect(hellos.filter(({ from }) => from !== 'again').map(({ letters }) => letters)).toEqual([0, 0]);
    expect(again.letters).toHaveLength(2);
  });

  it('읽은 편지를 새로 고친 뒤에도 기억하고, 내가 쓴 편지는 읽지 않은 것으로 세지 않는다', () => {
    const [a, b] = [join('가'), join('나')];
    hub.settle();
    b.writeLetter('내가 쓴 것');
    for (const text of ['첫 번째', '두 번째', '세 번째']) {
      vi.advanceTimersByTime(1000);
      a.writeLetter(text);
    }
    hub.settle();
    expect(b.firstUnread).toBe(1);
    b.markRead(b.letters[1]);
    b.markRead(b.letters[3]);
    expect(b.letters[b.firstUnread].text).toBe('두 번째');
    b.update({ radio: [3, 0] });
    b.close();
    const again = join('나', {}, 'again');
    expect(again.letters[again.firstUnread].text).toBe('두 번째');
    expect(again.shared.radio).toEqual([3, 0]);
    const elsewhere = new Sync(new Hub().line('x'), 'other', false, profile('나'), storages.get('나'));
    expect(elsewhere.letters).toHaveLength(0);
  });

  it('한꺼번에 쓴 편지도 하나씩 남고, 가장 새것 스무 통만 간직한다', () => {
    const [a, b] = [join('가'), join('나')];
    hub.settle();
    for (let i = 0; i < 25; i++) a.writeLetter(`${i}`);
    hub.settle();
    expect(b.letters.map(({ text }) => text)).toEqual(Array.from({ length: 20 }, (_, i) => `${i + 5}`));
  });

  it('막 들어온 사람의 시계는 아무도 따르지 않고, 들어온 사람만 방의 시간을 따른다', () => {
    const a = join('가');
    a.readClock = () => [2, 0, -1.2];
    const heard = vi.fn();
    a.events.on('clock', heard);
    const b = join('나');
    b.readClock = () => [0, 0, 0.1];
    const got: unknown[] = [];
    b.events.on('clock', (clock) => got.push(clock));
    b.events.on('join', () => got.push('join'));
    hub.settle();
    expect(heard).not.toHaveBeenCalled();
    expect(got).toEqual([[2, 0, -1.2], 'join']);
    b.sendClock([3, 0, 1]);
    hub.deliver();
    expect(heard).toHaveBeenCalledWith([3, 0, 1]);
  });

  it('누가 보냈는지 알려 주고, 나간 사람은 목록에서 뺀다', () => {
    const [a, b, c] = [join('가'), join('나', { tint: 1 }), join('다', { tint: 2 })];
    hub.settle();
    const heard: string[] = [];
    a.events.on('event', ({ from, event }) => heard.push(`${from.profile.name} ${event.type}`));
    a.events.on('pose', ({ from, pose }) => heard.push(`${from.profile.name} ${pose[1]}`));
    a.events.on('car', ({ from, car }) => heard.push(`${from.profile.name} ${car[9]}`));
    a.events.on('leave', (peer) => heard.push(`${peer.profile.name} 나감 ${a.peers.length}`));
    b.sendEvent({ type: 'gift', kind: 'envelope', to: idOf('가'), text: '복' });
    c.sendPose([1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    c.sendCar([1, 5, 0, 0, 0, 0, 0, 0, 0, 1]);
    hub.deliver();
    b.close();
    expect(heard).toEqual(['나 gift', '다 5', '다 1', '나 나감 1']);
    expect(a.peer(idOf('나'))).toBeNull();
    c.close();
    expect(a.status).toBe('searching');
    expect(a.host).toBe(true);
  });

  it('이름과 자리 비움이 바뀌면 알리고, 같은 사람의 Peer는 그대로 유지한다', () => {
    const [a, b] = [join('가'), join('나', { tint: 1 })];
    hub.settle();
    const peer = a.peers[0];
    const changed = vi.fn();
    a.events.on('profile', changed);
    b.setProfile({ away: true });
    hub.deliver();
    expect(changed).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledWith(peer);
    expect(peer.profile.away).toBe(true);
  });

  it('한 브라우저에서 창을 두 개 열면 번호가 갈라져서 숫자가 섞이지 않는다', () => {
    const [a, b] = [join('가', { key: 'same' }), join('나', { key: 'same', tint: 1 })];
    hub.settle();
    expect(a.me.key).toBe('same');
    expect(b.me.key).not.toBe('same');
    expect(a.peers[0].profile.key).toBe(b.me.key);
    a.count('strokes');
    b.count('strokes');
    hub.settle();
    expect(Object.values(a.shared.strokes)).toEqual([1, 1]);
  });

  it('중간에 사라진 메시지가 있어도 결국 같아진다', () => {
    const [a, b, c] = [join('가'), join('나', { tint: 1 }), join('다', { tint: 2 })];
    hub.settle();
    const send = hub.push;
    hub.push = () => {};
    a.update({ pouches: 1 });
    c.update({ pouches: 4 });
    hub.push = send;
    expect(b.shared.pouches).toBe(0);
    hub.settle(25000);
    for (const one of [a, b, c]) expect(one.shared.pouches).toBe(5);
  });

  it('잘못된 상태는 퍼뜨리지 않아서, 다른 사람들과 계속 이야기할 수 있다', () => {
    const [a, b] = [join('가'), join('나', { tint: 1 })];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    a.readClock = () => [0, 0, NaN];
    a.update({ vehicles: [[NaN, 0, 0], [0, 0, 0]] });
    a.writeLetter('x'.repeat(2000));
    a.setProfile({ name: '이름이 아주아주 긴 사람'.repeat(9) });
    expect(error).toHaveBeenCalledOnce();
    hub.settle();
    expect(b.peers).toHaveLength(1);
    expect(b.letters[0].text).toHaveLength(600);
    a.sendPose([0, NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });

  it('인사가 사라지면 다시 부탁한다', () => {
    const push = hub.push.bind(hub);
    let lost = 0;
    hub.push = (from, message, to) => {
      if (message.t === 'hello' && lost < 2) lost++;
      else push(from, message, to);
    };
    const [a, b] = [join('가'), join('나')];
    hub.settle(4000);
    expect([a.peers.length, b.peers.length]).toEqual([1, 1]);
  });

  it('망가진 저장 내용은 무시한다', () => {
    const storage = new MemoryStorage();
    const letter: Letter = { text: 'ok', at: 3, key: 'k', name: '가', tint: 0 };
    for (const saved of ['{', '5', '[]', JSON.stringify({ version: 'x', shared: { vehicles: 1 }, letters: [1, letter, { text: 'x', at: 1 }], read: [1, '3:k'] })]) {
      storage.setItem('vnyf:room', saved);
      const sync = new Sync(new Hub().line('x'), 'room', true, profile('나'), storage);
      expect(sync.shared).toEqual(newShared());
      expect(sync.letters).toEqual(saved.includes('ok') ? [letter] : []);
      expect(sync.firstUnread).toBe(-1);
      sync.close();
    }
  });
});

describe('서버를 거쳐 드물게 오는 위치', () => {
  it('0.27초마다 와도 멈칫거리지 않고 걷는다', () => {
    const timeline = new Timeline(2);
    const arrivals: [number, number][] = [];
    for (let i = 0; i < 60; i++) arrivals.push([i * 267 + 250 + ((i * 37) % 7) * 12, i * 267]);
    let next = 0;
    let previous = 0;
    let slowest = Infinity;
    let behind = 0;
    for (let now = 0; now < 15000; now += 1000 / 60) {
      timeline.update(1 / 60);
      while (next < arrivals.length && arrivals[next][0] <= now) timeline.push([arrivals[next][1], arrivals[next++][1]]);
      const segment = timeline.sample();
      if (!segment) continue;
      const value = segment.from[1] + (segment.to[1] - segment.from[1]) * segment.t;
      if (now > 4000) {
        slowest = Math.min(slowest, value - previous);
        behind = Math.max(behind, now - value);
      }
      previous = value;
    }
    expect(slowest).toBeGreaterThan(9);
    expect(behind).toBeLessThan(800);
  });
});
