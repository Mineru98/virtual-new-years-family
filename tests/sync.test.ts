import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '../src/net/messages';
import { mergeShared, newShared } from '../src/net/shared';
import { Sync } from '../src/net/sync';
import { MemoryStorage, Wire } from './tools/net';

const profile = (name: string, who: Profile['who']): Profile => ({ name, who, away: false });

function start(hostWho: Profile['who'] = 'a', guestWho: Profile['who'] = 'b', bothInvited = false) {
  const wire = new Wire();
  const stores = [new MemoryStorage(), new MemoryStorage()] as const;
  const host = new Sync(wire.left, 'room', true, profile('가', hostWho), stores[0]);
  const guest = new Sync(wire.right, 'room', bothInvited, profile('나', guestWho), stores[1]);
  return { wire, host, guest, stores };
}

describe('상태 합치기', () => {
  it('늘어나기만 하는 값은 둘 다 살리고, 나머지는 새것을 따른다', () => {
    const mine = { ...newShared(), pouches: 0b0101, strokes: [3, 1] as [number, number], radio: 1, car: [1, 1, 1] as [number, number, number] };
    const theirs = { ...newShared(), pouches: 0b0110, strokes: [2, 5] as [number, number], radio: 2, car: [2, 2, 2] as [number, number, number] };
    expect(mergeShared(mine, theirs, true)).toMatchObject({ pouches: 0b0111, strokes: [3, 5], radio: 2, car: [2, 2, 2] });
    expect(mergeShared(mine, theirs, false)).toMatchObject({ pouches: 0b0111, strokes: [3, 5], radio: 1, car: [1, 1, 1] });
  });

  it('돌탑은 더 많이 쌓은 쪽을, 새로 쌓기 시작했으면 새 탑을 남긴다', () => {
    const tall = { ...newShared(), cairn: { round: 0, stones: [[0, 0, 0, 0], [1, 0, 0, 0]] as [number, number, number, number][] } };
    const fresh = { ...newShared(), cairn: { round: 1, stones: [] } };
    expect(mergeShared(tall, newShared(), true).cairn.stones).toHaveLength(2);
    expect(mergeShared(tall, fresh, false).cairn.round).toBe(1);
  });
});

describe('상태 동기화', () => {
  afterEach(() => void vi.useRealTimers());

  it('연결되면 서로의 이름과 따로 해 둔 일을 합친다', () => {
    const { wire, host, guest } = start();
    host.update({ pouches: 0b1 });
    guest.update({ pouches: 0b100 });
    guest.count('bowls');
    wire.setStatus('connected');
    expect(host.partner?.name).toBe('나');
    expect(guest.partner?.name).toBe('가');
    expect(host.shared.pouches).toBe(0b101);
    expect(host.shared.bowls).toEqual([0, 1]);
    expect(guest.shared).toEqual(host.shared);
  });

  it('같은 캐릭터를 고르면 초대받은 쪽이 바뀐다', () => {
    const { wire, host, guest } = start('a', 'a');
    const changed = vi.fn();
    guest.events.on('me', changed);
    wire.setStatus('connected');
    expect([host.me.who, guest.me.who]).toEqual(['a', 'b']);
    expect([host.partner?.who, guest.partner?.who]).toEqual(['b', 'a']);
    expect(changed).toHaveBeenCalledOnce();
  });

  it('양쪽 모두 초대한 사람으로 들어와도 결정권과 캐릭터가 갈린다', () => {
    const { wire, host, guest } = start('a', 'a', true);
    wire.setStatus('connected');
    expect(host.host).not.toBe(guest.host);
    expect(new Set([host.me.who, guest.me.who]).size).toBe(2);
    expect(host.partner?.who).toBe(guest.me.who);
  });

  it('두 사람이 같은 순간에 바꾸어도 양쪽이 같아지고, 찾은 것은 하나도 사라지지 않는다', () => {
    const { wire, host, guest } = start();
    wire.setStatus('connected');
    host.update({ radio: 1, pouches: host.shared.pouches | 1 });
    guest.update({ radio: 2, pouches: guest.shared.pouches | 2 });
    host.count('strokes');
    guest.count('strokes');
    wire.deliver();
    expect(guest.shared).toEqual(host.shared);
    expect(host.shared).toMatchObject({ pouches: 3, strokes: [1, 1] });
  });

  it('편지는 한 번만 알리고, 상대가 없을 때 쓴 편지도 나중에 전달한다', () => {
    const { wire, host, guest } = start();
    const received = vi.fn();
    guest.events.on('letters', received);
    host.writeLetter('새해에도 사랑해');
    for (let i = 0; i < 2; i++) {
      wire.setStatus('connected');
      wire.setStatus('searching');
    }
    expect(guest.letters.map(({ text }) => text)).toEqual(['새해에도 사랑해']);
    expect(received).toHaveBeenCalledOnce();
  });

  it('읽은 곳을 새로고침 뒤에도 기억하고, 저장된 상태를 복원한다', () => {
    vi.useFakeTimers();
    const { wire, host, guest, stores } = start();
    wire.setStatus('connected');
    for (const text of ['첫 번째', '두 번째', '세 번째']) {
      vi.advanceTimersByTime(1000);
      host.writeLetter(text);
    }
    guest.update({ radio: 3 });
    wire.deliver();
    expect(guest.firstUnread).toBe(0);
    guest.markRead(guest.letters[1]);
    const again = new Sync(new Wire().right, 'room', false, profile('나', 'b'), stores[1]);
    expect(again.firstUnread).toBe(2);
    expect(again.shared.radio).toBe(3);
    const elsewhere = new Sync(new Wire().right, 'other', false, profile('나', 'b'), stores[1]);
    expect(elsewhere.letters).toHaveLength(0);
  });

  it('망가진 저장 내용은 무시한다', () => {
    const store = new MemoryStorage();
    store.setItem('sunrise:room', JSON.stringify({ version: 'x', shared: { car: 1 }, inbox: [1, { text: 'ok', at: 3 }], outbox: null }));
    const sync = new Sync(new Wire().left, 'room', true, profile('가', 'a'), store);
    expect(sync.shared).toEqual(newShared());
    expect(sync.letters).toEqual([{ text: 'ok', at: 3 }]);
  });
});
