import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../src/core/emitter';
import { combine, mergeSignaling } from '../src/net/link';
import type { LinkStatus, Message } from '../src/net/messages';
import { connectPacket, PacketReader, publishPacket, Seal, subscribePacket } from '../src/net/mqtt';
import type { Signaling, Transport, TransportEvents } from '../src/net/transport';

describe('MQTT 패킷', () => {
  it('규격에 맞는 접속과 구독 패킷을 만든다', () => {
    expect([...connectPacket('ab', 40)]).toEqual([0x10, 14, 0, 4, 77, 81, 84, 84, 4, 2, 0, 40, 0, 2, 97, 98]);
    expect([...subscribePacket('a/b')]).toEqual([0x82, 8, 0, 1, 0, 3, 97, 47, 98, 0]);
  });

  it('조각나거나 합쳐진 데이터를 패킷 단위로 읽는다', () => {
    const payload = new Uint8Array(300).map((_, i) => i % 251);
    const stream = new Uint8Array([0x20, 2, 0, 0, 0x90, 3, 0, 1, 0, ...publishPacket('t', payload), ...publishPacket('t', Uint8Array.of(7))]);
    const reader = new PacketReader();
    const packets = [];
    for (let at = 0; at < stream.length; at += 37) packets.push(...reader.push(stream.slice(at, at + 37)));
    expect(packets.map((packet) => packet.type)).toEqual(['connected', 'subscribed', 'message', 'message']);
    expect(packets[2]).toEqual({ type: 'message', payload });
  });
});

describe('암호화', () => {
  it('같은 초대 링크로만 열 수 있고, 주소는 이 앱의 것만 쓴다', async () => {
    const mine = await Seal.create('room', 'secret');
    const same = await Seal.create('room', 'secret');
    const stranger = await Seal.create('room', 'other');
    const sealed = await mine.lock({ hello: '새해 복 많이 받으세요' });
    expect(new TextDecoder().decode(sealed)).not.toContain('새해');
    expect(await same.unlock(sealed)).toEqual({ hello: '새해 복 많이 받으세요' });
    expect(await stranger.unlock(sealed)).toBeNull();
    expect(same.topic).toBe(mine.topic);
    expect(stranger.topic).not.toBe(mine.topic);
    expect(mine.topic).toMatch(/^vny\/[0-9a-f]{32}$/);
    expect(mine.topic).not.toContain('room');
  });

  it('중간에서 바꾼 데이터는 버린다', async () => {
    const seal = await Seal.create('room', 'secret');
    const sealed = await seal.lock({ a: 1 });
    sealed[sealed.length - 1] ^= 1;
    expect(await seal.unlock(sealed)).toBeNull();
  });
});

const pose: Message = { t: 'pose', d: [1, 2, 0, 0, 0, 0, 0, 0, 0] };
const hello = (id: string): Message => ({ t: 'hello', id }) as Message;

describe('통로 선택', () => {
  const fake = () => {
    const events = new Emitter<TransportEvents>();
    const route: Transport = { events, send: vi.fn(), close: vi.fn() };
    return route;
  };
  const watch = (link: Transport) => {
    const seen: LinkStatus[] = [];
    const received: Message[] = [];
    link.events.on('status', (status) => seen.push(status));
    link.events.on('message', (message) => received.push(message));
    return { seen, received };
  };

  it('우회로로 먼저 만나고, 직접 연결이 열리면 옮겨 갔다가 끊기면 되돌아온다', () => {
    const [direct, relay] = [fake(), fake()];
    const link = combine([direct, relay], new Set([direct]));
    const { seen } = watch(link);
    relay.events.emit('status', 'connected');
    link.send(pose);
    expect(relay.send).toHaveBeenCalledTimes(1);
    direct.events.emit('status', 'connected');
    link.send(pose);
    expect(direct.send).toHaveBeenCalledTimes(1);
    expect(relay.send).toHaveBeenCalledTimes(1);
    direct.events.emit('status', 'searching');
    link.send(pose);
    expect(relay.send).toHaveBeenCalledTimes(2);
    // 통로를 옮길 때마다 다시 인사하도록 connected를 새로 알린다.
    expect(seen).toEqual(['connected', 'connected', 'connected']);
  });

  it('직접 연결만 남아도 방은 유지되고, 서버를 못 찾을 때만 offline이다', () => {
    const [direct, relay, spare] = [fake(), fake(), fake()];
    const { seen } = watch(combine([direct, relay, spare], new Set([direct])));
    relay.events.emit('status', 'connected');
    direct.events.emit('status', 'connected');
    relay.events.emit('status', 'offline');
    spare.events.emit('status', 'offline');
    expect(seen.at(-1)).toBe('connected');
    direct.events.emit('status', 'searching');
    expect(seen.at(-1)).toBe('offline');
    spare.events.emit('status', 'searching');
    expect(seen.at(-1)).toBe('searching');
    spare.events.emit('status', 'full');
    expect(seen.at(-1)).toBe('full');
  });

  it('지금 상대와 다른 창에서 온 메시지는 거른다', () => {
    const [direct, relay] = [fake(), fake()];
    const { received } = watch(combine([direct, relay], new Set([direct])));
    relay.events.emit('status', 'connected');
    relay.events.emit('message', hello('one'));
    direct.events.emit('status', 'connected');
    direct.events.emit('message', hello('one'));
    relay.events.emit('message', pose);
    expect(received).toHaveLength(3);
    relay.events.emit('message', hello('two'));
    relay.events.emit('message', pose);
    expect(received).toHaveLength(3);
  });
});

describe('신호 모으기', () => {
  const route = () => ({ me: 'm', events: new Emitter(), signal: vi.fn() }) as unknown as Signaling & { signal: ReturnType<typeof vi.fn> };

  it('같은 상대와 이어진 모든 길로 보내고, 겹쳐서 온 신호는 한 번만 받는다', () => {
    const [a, b] = [route(), route()];
    const merged = mergeSignaling('m', [a, b]);
    const peers: (string | null)[] = [];
    const signals: unknown[] = [];
    merged.events.on('peer', (peer) => peers.push(peer));
    merged.events.on('signal', (signal) => signals.push(signal));
    a.events.emit('peer', 'p');
    b.events.emit('peer', 'p');
    merged.signal({ k: 'again', n: '1' });
    expect(a.signal).toHaveBeenCalledOnce();
    expect(b.signal).toHaveBeenCalledOnce();
    const offer = { k: 'offer', n: '1', sdp: 'x' } as const;
    a.events.emit('signal', offer);
    b.events.emit('signal', { ...offer });
    expect(signals).toEqual([offer]);
    b.events.emit('peer', 'stranger');
    b.events.emit('signal', { k: 'offer', n: '2', sdp: 'y' });
    expect(signals).toHaveLength(1);
    a.events.emit('peer', null);
    expect(peers.at(-1)).toBe('stranger');
  });
});
