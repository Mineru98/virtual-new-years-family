import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LinkStatus, Message } from '../src/net/messages';
import { publishPacket } from '../src/net/mqtt';
import { openRelay, type Relay } from '../src/net/relay';
import type { Signal } from '../src/net/validate';
import { FakeSocket, fakePage, fakeTimers } from './tools/net';

// 가짜 시간은 바로 지나가지만 암호화에는 실제 시간이 걸려서, 느린 컴퓨터에서는 결과가 달라진다.
// 그래서 여기에서는 잠그지 않고 보낸다. 암호화는 link.test.ts에서 따로 확인한다.
vi.mock('../src/net/mqtt', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/net/mqtt')>()),
  Seal: {
    create: async () => ({
      topic: 'vny/test',
      lock: async (value: unknown) => new TextEncoder().encode(JSON.stringify(value)),
      unlock: async (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as unknown,
    }),
  },
}));

const invite = { room: 'room123456', secret: 'secret' };
const pose = (x: number): Message => ({ t: 'pose', d: [x, x, 0, 0, 0, 0, 0, 0, 0] });

describe('우회 연결', () => {
  const opened: Relay[] = [];
  let page: ReturnType<typeof fakePage>;

  const join = (me: string) => {
    const relay = openRelay(invite, 'wss://example.com', me);
    const seen: LinkStatus[] = [];
    const received: Message[] = [];
    const signals: Signal[] = [];
    const peers: (string | null)[] = [];
    relay.events.on('status', (status) => seen.push(status));
    relay.events.on('message', (message) => received.push(message));
    relay.signaling.events.on('signal', (signal) => signals.push(signal));
    relay.signaling.events.on('peer', (peer) => peers.push(peer));
    opened.push(relay);
    return { relay, seen, received, signals, peers };
  };
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    fakeTimers();
    FakeSocket.all = [];
    FakeSocket.down = false;
    vi.stubGlobal('WebSocket', FakeSocket);
    page = fakePage();
  });

  afterEach(() => {
    opened.splice(0).forEach((relay) => relay.close());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('두 사람이 서로를 찾아서 메시지와 신호를 주고받는다', async () => {
    const a = join('a');
    const b = join('b');
    await pass(4000);
    expect(a.seen).toEqual(['connected']);
    expect(b.seen).toEqual(['connected']);
    expect(a.peers).toEqual(['b']);
    expect(b.peers).toEqual(['a']);
    a.relay.send(pose(1));
    a.relay.signaling.signal({ k: 'again', n: 'x' });
    await pass(500);
    expect(b.received).toEqual([pose(1)]);
    expect(b.signals).toEqual([{ k: 'again', n: 'x' }]);
    expect(a.received).toEqual([]);
  });

  it('위치는 너무 자주 보내지 않고, 마지막 위치는 빠뜨리지 않는다', async () => {
    const a = join('a');
    const b = join('b');
    await pass(4000);
    for (let i = 1; i <= 60; i++) {
      a.relay.send(pose(i));
      await pass(16);
    }
    await pass(500);
    expect(b.received.length).toBeGreaterThan(5);
    expect(b.received.length).toBeLessThan(9);
    expect(b.received.at(-1)).toEqual(pose(60));
  });

  it('모양이 틀린 메시지는 버린다', async () => {
    const a = join('a');
    join('b');
    await pass(4000);
    const forge = (content: unknown) => FakeSocket.all[0].receive(publishPacket('vny/test', new TextEncoder().encode(JSON.stringify(content))));
    for (const m of [{ t: 'pose', d: [1, 2] }, { t: 'car', d: 'x' }, { t: 'event', event: { type: 'nope' } }, null, 3]) forge({ from: 'b', to: 'a', m });
    for (const s of [{ k: 'offer', n: 'x' }, { k: 'ice', n: 'x', c: null }, []]) forge({ from: 'b', to: 'a', s });
    forge('엉터리');
    forge({ from: 5, to: null });
    await pass(100);
    expect(a.received).toEqual([]);
    expect(a.signals).toEqual([]);
    expect(a.seen).toEqual(['connected']);
  });

  it('세 번째 사람에게는 방이 찼다고 알리고, 자리가 나면 들어온다', async () => {
    join('a');
    const b = join('b');
    await pass(4000);
    const c = join('c');
    await pass(6000);
    expect(c.seen.at(-1)).toBe('full');
    b.relay.close();
    await pass(8000);
    expect(c.seen.at(-1)).toBe('connected');
  });

  it('상대가 창을 닫으면 바로 알고, 새로 고친 창과 다시 이어진다', async () => {
    const a = join('a');
    join('b');
    await pass(4000);
    page.fire('pagehide');
    await pass(50);
    expect(a.seen).toContain('searching');
    await pass(4000);
    expect(a.seen.at(-1)).toBe('connected');
  });

  it('인사 없이 사라진 상대 대신 같은 링크로 새로 들어온 창과 이어진다', async () => {
    const a = join('a');
    join('b');
    await pass(4000);
    FakeSocket.all[1].frozen = true;
    await pass(4500);
    const again = join('b2');
    await pass(3000);
    expect(again.seen.at(-1)).toBe('connected');
    expect(a.peers.at(-1)).toBe('b2');
  });

  it('응답이 없는 소켓을 알아채고 스스로 다시 연결한다', async () => {
    const a = join('a');
    const b = join('b');
    await pass(4000);
    FakeSocket.all[0].frozen = true;
    await pass(24000);
    expect(b.seen).toEqual(['connected', 'searching', 'connected']);
    expect(a.seen.at(-1)).toBe('connected');
    a.relay.send(pose(3));
    await pass(500);
    expect(b.received).toEqual([pose(3)]);
  });

  it('서버에 접속하지 못하면 알리고, 다시 접속하면 상대를 찾는 상태로 돌아간다', async () => {
    FakeSocket.down = true;
    const { seen } = join('a');
    await pass(1000);
    expect(seen).toEqual(['offline']);
    FakeSocket.down = false;
    await pass(6000);
    expect(seen).toEqual(['offline', 'searching']);
  });

  it('다른 앱에 다녀오면 기다리지 않고 바로 다시 연결한다', async () => {
    join('a');
    await pass(4000);
    page.hidden = true;
    FakeSocket.all[0].frozen = true;
    // 휴대폰이 웹페이지를 멈추면 시간만 흐르고 타이머는 실행되지 않는다.
    vi.setSystemTime(Date.now() + 60000);
    page.hidden = false;
    page.fire('visibilitychange');
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('정상으로 연결되어 있으면 소켓을 새로 만들지 않는다', async () => {
    join('a');
    join('b');
    await pass(30000);
    page.fire('visibilitychange');
    await pass(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });
});
