import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dials, openPair, type Pair } from '../src/net/direct';
import { newId } from '../src/net/person';
import { isSignal, type Signal } from '../src/net/validate';
import { fakeTimers } from './tools/net';
import { FakePeer } from './tools/peer';

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('두 사람의 직접 연결', () => {
  const sent: { from: string; signal: Signal }[] = [];
  let sides: Record<string, ReturnType<typeof join>> = {};
  /** 우회로에서 신호가 도착하기까지 걸리는 시간 */
  let delay: (signal: Signal) => number;
  let lose: (signal: Signal) => boolean;

  const join = (me: string) => {
    const seen: string[] = [];
    const received: unknown[] = [];
    const pair: Pair = openPair({
      me,
      peer: me === 'a' ? 'b' : 'a',
      Peer: FakePeer.for(me),
      queue: (dial) => setTimeout(dial, 1),
      signal(signal) {
        expect(isSignal(JSON.parse(JSON.stringify(signal)))).toBe(true);
        sent.push({ from: me, signal });
        if (!lose(signal)) setTimeout(() => sides[me === 'a' ? 'b' : 'a'].pair.receive(signal), delay(signal));
      },
      onOpen: () => seen.push('open'),
      onClose: () => seen.push('close'),
      onData: (data) => data !== null && received.push(data),
      onBye: () => seen.push('bye'),
    });
    const beat = setInterval(() => pair.watch(Date.now()), 1000);
    return { pair, seen, received, beat };
  };
  const meet = () => {
    sides = { a: join('a'), b: join('b') };
    return sides;
  };
  const caller = dials('a', 'b') ? 'a' : 'b';
  const callee = caller === 'a' ? 'b' : 'a';

  beforeEach(() => {
    fakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    FakePeer.reset();
    sides = {};
    sent.length = 0;
    delay = () => 40;
    lose = () => false;
  });

  afterEach(() => {
    for (const { pair, beat } of Object.values(sides)) {
      pair.close();
      clearInterval(beat);
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('거는 쪽은 둘 중 한 명뿐이고, 한 사람에게 몰리지 않는다', () => {
    let largest = 0;
    for (let round = 0; round < 50; round++) {
      const ids = Array.from({ length: 8 }, () => newId());
      const calls = ids.map((me) => ids.filter((peer) => peer !== me && dials(me, peer)).length);
      expect(calls.reduce((a, b) => a + b)).toBe(28);
      largest += Math.max(...calls);
    }
    expect(largest / 50).toBeLessThan(6.2);
  });

  it('두 통로가 열려서 메시지가 오가고, 서버에는 두 번만 신호를 보낸다', async () => {
    const { a, b } = meet();
    await pass(1500);
    expect(a.seen).toEqual(['open']);
    expect(b.seen).toEqual(['open']);
    expect(sent.map(({ from, signal }) => [from, signal.k])).toEqual([[caller, 'offer'], [callee, 'answer'], [caller, 'ice'], [callee, 'ice']]);
    const [first] = FakePeer.all;
    expect(first.config.iceServers).toEqual([{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]);
    expect(first.channels.map(({ options }) => options)).toEqual([
      { negotiated: true, id: 0 },
      { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 },
    ]);
    expect(a.pair.send('{"n":1}')).toBe(true);
    b.pair.hurry('{"n":2}');
    await pass(50);
    expect(b.received).toEqual([{ n: 1 }]);
    expect(a.received).toEqual([{ n: 2 }]);
  });

  it('주소가 offer보다 먼저 와도 잃어버리지 않는다', async () => {
    delay = (signal) => (signal.k === 'ice' ? 5 : 900);
    const { a } = meet();
    await pass(5000);
    expect(a.seen).toEqual(['open']);
  });

  it('엉터리 데이터는 버린다', async () => {
    const { a } = meet();
    await pass(1500);
    const [steady] = FakePeer.all.find(({ owner }) => owner === 'a')?.channels ?? [];
    for (const data of ['{', '7', 'null', '"x"', '']) steady.onmessage({ data });
    expect(a.received).toEqual([]);
    expect(a.seen).toEqual(['open']);
  });

  it('공유기가 막으면 점점 드물게 다시 걸고, 길이 열리면 이어진다', async () => {
    FakePeer.blocked = () => true;
    const { a } = meet();
    await pass(600000);
    const tries = sent.filter(({ signal }) => signal.k === 'offer').length;
    expect(tries).toBeGreaterThanOrEqual(5);
    expect(tries).toBeLessThanOrEqual(9);
    expect(a.seen).toEqual([]);
    FakePeer.blocked = () => false;
    await pass(140000);
    expect(a.seen).toEqual(['open']);
  });

  it('answer가 사라져도 다음 시도에서 이어진다', async () => {
    let lost = 0;
    lose = (signal) => signal.k === 'answer' && lost++ === 0;
    const { a } = meet();
    await pass(30000);
    expect(a.seen).toEqual(['open']);
  });

  it('연결이 끊기면 다시 이어진다', async () => {
    const { a, b } = meet();
    await pass(1500);
    FakePeer.all[0].change('failed');
    await pass(100);
    expect([a.seen, b.seen]).toEqual([['open', 'close'], ['open', 'close']]);
    await pass(6000);
    expect([a.seen.at(-1), b.seen.at(-1)]).toEqual(['open', 'open']);
    expect(sent.filter(({ signal }) => signal.k === 'offer')).toHaveLength(2);
  });

  it('잠깐 끊겼다가 돌아온 것은 기다려 준다', async () => {
    const { a } = meet();
    await pass(1500);
    const mine = FakePeer.all.find(({ owner }) => owner === 'a');
    mine?.change('disconnected');
    await pass(2000);
    mine?.change('connected');
    await pass(6000);
    expect(a.seen).toEqual(['open']);
  });

  it('이어진 것처럼 보여도 아무 말이 없으면 끊긴 것으로 본다', async () => {
    const { a, b } = meet();
    await pass(1500);
    FakePeer.cut = () => true;
    await pass(12000);
    expect(a.seen).toContain('close');
    expect(b.seen).toContain('close');
    FakePeer.cut = () => false;
    await pass(30000);
    expect(a.seen.at(-1)).toBe('open');
  });

  it('작별 인사를 전하고, 닫은 뒤에는 다시 걸지 않는다', async () => {
    const { a, b } = meet();
    await pass(1500);
    a.pair.close(true);
    await pass(10);
    expect(b.seen).toContain('bye');
    b.pair.close();
    const count = FakePeer.all.length;
    await pass(60000);
    expect(FakePeer.all).toHaveLength(count);
  });
});
