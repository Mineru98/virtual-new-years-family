import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Emitter } from '../src/core/emitter';
import { openDirect } from '../src/net/direct';
import type { LinkStatus, Message } from '../src/net/messages';
import type { Signaling, Transport } from '../src/net/transport';
import { isSignal, type Signal } from '../src/net/validate';
import { fakePage, fakeTimers } from './tools/net';
import { FakePeer } from './tools/peer';

const letter: Message = { t: 'letter', letter: { text: '사랑해', at: 1 } };
const pose = (x: number): Message => ({ t: 'pose', d: [x, x, 0, 0, 0, 0, 0, 0, 0] });

describe('직접 연결', () => {
  const opened: Transport[] = [];
  const sent: { from: string; signal: Signal }[] = [];
  let sides: Record<string, Signaling>;
  /** 우회로에서 신호가 도착하기까지 걸리는 시간 */
  let delay: (signal: Signal) => number;
  let lose: (signal: Signal) => boolean;

  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const join = (me: string) => {
    const signaling: Signaling = {
      me,
      events: new Emitter(),
      signal(signal) {
        expect(isSignal(JSON.parse(JSON.stringify(signal)))).toBe(true);
        sent.push({ from: me, signal });
        if (lose(signal)) return;
        const to = me === 'a' ? 'b' : 'a';
        setTimeout(() => sides[to]?.events.emit('signal', signal), delay(signal));
      },
    };
    sides[me] = signaling;
    const direct = openDirect(signaling, FakePeer as unknown as typeof RTCPeerConnection);
    const seen: LinkStatus[] = [];
    const received: Message[] = [];
    direct.events.on('status', (status) => seen.push(status));
    direct.events.on('message', (message) => received.push(message));
    opened.push(direct);
    return { direct, seen, received };
  };
  const meet = () => {
    sides.a.events.emit('peer', 'b');
    sides.b.events.emit('peer', 'a');
  };

  beforeEach(() => {
    fakeTimers();
    fakePage();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    FakePeer.all = [];
    FakePeer.blocked = false;
    FakePeer.cut = false;
    sent.length = 0;
    sides = {};
    delay = () => 40;
    lose = () => false;
  });

  afterEach(() => {
    opened.splice(0).forEach((direct) => direct.close());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('이름이 뒤쪽인 창만 걸고, 두 통로가 열려서 메시지가 오간다', async () => {
    const a = join('a');
    const b = join('b');
    meet();
    await pass(400);
    expect(sent.filter(({ signal }) => signal.k === 'offer').map(({ from }) => from)).toEqual(['b']);
    expect(a.seen).toEqual(['connected']);
    expect(b.seen).toEqual(['connected']);
    const [first] = FakePeer.all;
    expect(first.config.iceServers).toEqual([{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]);
    expect(first.channels.map(({ options }) => options)).toEqual([
      { negotiated: true, id: 0 },
      { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 },
    ]);
    a.direct.send(letter);
    b.direct.send(pose(1));
    await pass(50);
    expect(b.received).toEqual([letter]);
    expect(a.received).toEqual([pose(1)]);
  });

  it('주소가 offer보다 먼저 와도 잃어버리지 않는다', async () => {
    delay = (signal) => (signal.k === 'ice' ? 5 : 90);
    const a = join('a');
    join('b');
    meet();
    await pass(1000);
    expect(a.seen).toEqual(['connected']);
  });

  it('늦게 온 위치와 엉터리 데이터는 버린다', async () => {
    const a = join('a');
    join('b');
    meet();
    await pass(400);
    const [, fast] = FakePeer.all.find(({ localDescription }) => localDescription?.type === 'answer')?.channels ?? [];
    for (const data of [{ m: pose(2), n: 2 }, { m: pose(1), n: 1 }, { m: pose(3), n: 3 }, { m: { t: 'pose', d: [0] }, n: 4 }, { p: 1 }, 7]) fast.onmessage({ data: JSON.stringify(data) });
    fast.onmessage({ data: '{' });
    expect(a.received).toEqual([pose(2), pose(3)]);
  });

  it('공유기가 막으면 점점 드물게 다시 걸고, 길이 열리면 이어진다', async () => {
    FakePeer.blocked = true;
    const a = join('a');
    join('b');
    meet();
    await pass(60000);
    const tries = sent.filter(({ signal }) => signal.k === 'offer').length;
    expect(tries).toBeGreaterThanOrEqual(3);
    expect(tries).toBeLessThanOrEqual(6);
    expect(a.seen).toEqual([]);
    FakePeer.blocked = false;
    await pass(60000);
    expect(a.seen).toEqual(['connected']);
  });

  it('answer가 사라져도 다음 시도에서 이어진다', async () => {
    let lost = 0;
    lose = (signal) => signal.k === 'answer' && lost++ === 0;
    const a = join('a');
    join('b');
    meet();
    await pass(30000);
    expect(a.seen).toEqual(['connected']);
  });

  it('연결이 끊기면 우회로로 돌아갔다가 다시 이어진다', async () => {
    const a = join('a');
    const b = join('b');
    meet();
    await pass(400);
    FakePeer.all[0].change('failed');
    await pass(100);
    expect(b.seen).toEqual(['connected', 'searching']);
    expect(a.seen).toEqual(['connected', 'searching']);
    await pass(5000);
    expect(a.seen.at(-1)).toBe('connected');
    expect(b.seen.at(-1)).toBe('connected');
  });

  it('잠깐 끊겼다가 돌아온 것은 기다려 준다', async () => {
    const a = join('a');
    join('b');
    meet();
    await pass(400);
    const mine = FakePeer.all[1];
    mine.change('disconnected');
    await pass(2000);
    mine.change('connected');
    await pass(6000);
    expect(a.seen).toEqual(['connected']);
  });

  it('이어진 것처럼 보여도 아무 말이 없으면 끊긴 것으로 본다', async () => {
    const a = join('a');
    const b = join('b');
    meet();
    await pass(400);
    FakePeer.cut = true;
    await pass(12000);
    expect(a.seen).toContain('searching');
    expect(b.seen).toContain('searching');
    FakePeer.cut = false;
    await pass(30000);
    expect(a.seen.at(-1)).toBe('connected');
  });

  it('우회로가 끊겨도 직접 연결은 남고, 상대가 바뀌면 새로 건다', async () => {
    const a = join('a');
    join('b');
    meet();
    await pass(400);
    sides.a.events.emit('peer', null);
    sides.b.events.emit('peer', null);
    await pass(5000);
    expect(a.seen).toEqual(['connected']);
    sides.a.events.emit('peer', '0');
    await pass(10);
    expect(a.seen).toEqual(['connected', 'searching']);
    expect(sent.filter(({ from, signal }) => from === 'a' && signal.k === 'offer')).toHaveLength(1);
  });

  it('닫은 뒤에는 다시 걸지 않는다', async () => {
    const a = join('a');
    const b = join('b');
    meet();
    await pass(400);
    a.direct.close();
    b.direct.close();
    const count = FakePeer.all.length;
    await pass(60000);
    expect(FakePeer.all).toHaveLength(count);
  });
});
