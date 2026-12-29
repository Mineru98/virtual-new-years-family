import { describe, expect, it } from 'vitest';
import { createInvite, inviteUrl, parseInvite, roomName } from '../src/net/invite';
import { mapIds } from '../src/world/map-choice';
import type { Letter, Message, Shared, YutState } from '../src/net/messages';
import { connectPacket, disconnectPacket, PacketReader, publishPacket, Seal, subscribePacket } from '../src/net/mqtt';
import { personKey } from '../src/net/person';
import { newShared } from '../src/net/shared';
import { assignNames, assignTints, nearestTint } from '../src/net/tints';
import { isMessage, isSignal } from '../src/net/validate';
import { MemoryStorage } from './tools/net';

const profile = { name: '가', figure: 'grandma', tint: 7, key: 'abc123', away: false } as const;
const letter: Letter = { text: '안녕', at: Date.now(), key: 'abc123', name: '가', tint: 3 };
const yut: YutState = { step: 3, turn: 1, throws: [4, -1], last: -1, seed: 2 ** 31, left: 1, pieces: [[0, 30], [5, 12]], winner: -1 };
const event = (value: Extract<Message, { t: 'event' }>['event']): Message => ({ t: 'event', event: value });
const good: Message[] = [
  { t: 'hello', id: 'x', rank: 0.3, profile, letters: [letter], version: 3, shared: newShared(), clock: [0, 0, -1.5] },
  { t: 'hello', id: 'x', rank: 0.3, profile, letters: [], version: 3, shared: newShared(), clock: [0, 0, 0.5], again: true },
  { t: 'profile', profile },
  { t: 'pose', d: [1e12, 1, 2, 3, 4, 5, 77, 8, 7, 8, 0] },
  { t: 'pose', d: [1e12, 1, 90, 3, 4, 5, 77, 8, 7, 8, 1116] },
  { t: 'car', d: [1e12, 1, 2, 3, 4, 5, 6, 7, 3, 1] },
  { t: 'clock', d: [2, 1, -2] },
  { t: 'letter', letter: { ...letter, text: '', at: 0 } },
  { t: 'shared', version: 1, shared: { ...newShared(), strokes: { abc123: 5, 'b-2': 1 }, cairn: { round: 2, stones: [[1, 0.1, 0, 2]] }, yut } },
  { t: 'shared', version: 1, shared: { ...newShared(), rooms: { 12: [3, 37], 480: [1, 1] } } },
  { t: 'shared', version: 1, shared: { ...newShared(), bikes: { 0: [1.5, -2, 0.3, -1, 4], 7: [1, 2, 3, 0, 1] } } },
  { t: 'car', d: [1e12, 1, 2, 3, 4, 5, 6, 7, 3, 9] },
  event({ type: 'snatch', bike: 2, to: 'x' }),
  event({ type: 'horn', vehicle: 5, down: true }),
  event({ type: 'room', room: 12, act: 'bell' }),
  event({ type: 'treat', treat: 3, to: 'x' }),
  event({ type: 'hands', step: 'release', to: 'x' }),
  event({ type: 'pose', clip: 'wave' }),
  ...(['cheer', 'wave', 'point', 'heart', 'bow', 'dance'] as const).map((kind) => event({ type: 'gesture', kind })),
  event({ type: 'gather', at: [1, 2, 3], heading: 1, line: ['a', 'b'] }),
  event({ type: 'gift', kind: 'envelope', to: 'x', text: '새해 복 많이 받으렴' }),
  event({ type: 'lantern', at: [1, 2, 3], wish: '건강' }),
  event({ type: 'firework', kind: 'heart', seed: 2 ** 31, at: [1, 2, 3] }),
  event({ type: 'strike', together: true }),
  event({ type: 'swing', angle: 0.1, velocity: -1 }),
  event({ type: 'swap', step: 'accept', to: 'x' }),
  event({ type: 'horn', vehicle: 1, down: true }),
];

describe('초대 링크', () => {
  it('만든 주소에서 방 번호와 암호, 무대를 다시 읽는다', () => {
    for (const map of mapIds) {
      const invite = createInvite(map);
      const url = inviteUrl(invite, 'https://example.com/virtual-new-years-family/?q=1#old');
      expect(url).toBe(`https://example.com/virtual-new-years-family/#${invite.room}.${invite.secret}.${map[0]}`);
      expect(parseInvite(new URL(url).hash)).toEqual(invite);
    }
  });

  it('무대가 없는 주소는 광안리이고, 같은 방으로 들어간다', () => {
    const invite = createInvite('gwangalli');
    const old = parseInvite(`#${invite.room}.${invite.secret}`);
    expect(old).toEqual(invite);
    expect(roomName(invite)).toBe(invite.room);
    expect(roomName({ ...invite, map: 'village' })).not.toBe(invite.room);
  });

  it('형식이 다른 주소는 무시한다', () => {
    const { room, secret } = createInvite();
    for (const hash of ['', '#abc', '#abcdefghij.<script>', `#${room}.${secret}.x`, `#${room}.${secret}.gg`, `#${room}.${secret}.`]) expect(parseInvite(hash)).toBeNull();
  });
});

describe('사람의 번호', () => {
  it('저장해 두고 다시 쓰며, 저장할 수 없으면 새로 만든다', () => {
    const storage = new MemoryStorage();
    const key = personKey(storage);
    expect(personKey(storage)).toBe(key);
    expect(personKey(new MemoryStorage())).not.toBe(key);
    const locked = { getItem: () => null, setItem: () => { throw new Error('막힘'); } };
    expect(personKey(locked)).toHaveLength(10);
    storage.setItem('vnyf:key', '<엉터리>');
    expect(personKey(storage)).toMatch(/^[a-z0-9]{10}$/);
  });
});

describe('색 나누기', () => {
  it('가장 가까운 빈 색을 고른다', () => {
    expect(nearestTint(3, [])).toBe(3);
    expect(nearestTint(3, [3])).toBe(4);
    expect(nearestTint(3, [3, 4])).toBe(2);
    expect(nearestTint(7, [7, 6])).toBe(5);
    expect(nearestTint(2, [0, 1, 2, 3, 4, 5, 6, 7])).toBe(2);
  });

  it('셋이 같은 색이어도 rank가 큰 사람만 남고, 이미 다른 색을 쓰는 사람은 건드리지 않는다', () => {
    const people = [
      { id: 'c', rank: 0.1, key: 'c', tint: 3 },
      { id: 'a', rank: 1.2, key: 'a', tint: 3 },
      { id: 'd', rank: 0.05, key: 'd', tint: 4 },
      { id: 'b', rank: 0.4, key: 'b', tint: 3 },
    ];
    const expected = { a: 3, b: 2, c: 5, d: 4 };
    expect(Object.fromEntries(assignTints(people))).toEqual(expected);
    expect(Object.fromEntries(assignTints([...people].reverse()))).toEqual(expected);
  });

  it('여덟 명이 모두 같은 색을 골라도 하나씩 나눠 갖고, 같은 사람의 지난 창과는 겨루지 않는다', () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, rank: i / 10, key: `k${i}`, tint: 5 }));
    expect(new Set(assignTints(eight).values()).size).toBe(8);
    const ghost = [{ id: 'old', rank: 0.4, key: 'k', tint: 5 }, { id: 'new', rank: 0.1, key: 'k', tint: 5 }];
    expect([...assignTints(ghost).values()]).toEqual([5, 5]);
  });

  it('아들이 셋이고 딸이 둘이어도 이름이 겹치지 않는다. 먼저 온 사람은 그대로이고 나머지에 번호가 붙는다', () => {
    const family = [['a', '아들'], ['b', '딸'], ['c', '아들'], ['d', '아들'], ['e', '딸'], ['f', '아들 2']].map(([id, name], i) => ({ id, name, rank: 1 - i / 10, key: id }));
    const expected = { a: '아들', b: '딸', c: '아들 3', d: '아들 4', e: '딸 2', f: '아들 2' };
    expect(Object.fromEntries(assignNames(family))).toEqual(expected);
    expect(Object.fromEntries(assignNames([...family].reverse()))).toEqual(expected);
    // 번호가 붙은 이름을 다시 넣어도 바뀌지 않는다.
    expect(Object.fromEntries(assignNames(family.map((one) => ({ ...one, name: expected[one.id as 'a'] }))))).toEqual(expected);
    const ghost = [{ id: 'old', rank: 0.4, key: 'k', name: '아들' }, { id: 'new', rank: 0.1, key: 'k', name: '아들' }];
    expect([...assignNames(ghost).values()]).toEqual(['아들', '아들']);
  });
});

describe('받은 메시지 확인', () => {
  it('제대로 된 메시지는 모두 통과한다', () => {
    for (const message of good) expect(isMessage(JSON.parse(JSON.stringify(message))), JSON.stringify(message)).toBe(true);
  });

  it('모양이 조금이라도 다르면 받지 않는다', () => {
    const shared = newShared();
    const state = (change: object) => ({ t: 'shared', version: 1, shared: { ...shared, ...change } });
    const crowd = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`k${i}`, 1]));
    const bad: unknown[] = [
      null, 'x', [], {}, { t: 'nope' },
      { t: 'pose', d: [1, 2, 3] },
      { t: 'pose', d: [1, NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { t: 'pose', d: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1] },
      { t: 'pose', d: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5] },
      { t: 'pose', d: [1, 0, 0, 0, 0, 0, 0, 9, 0, 0, 0] },
      { t: 'pose', d: [1, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0] },
      { t: 'car', d: [1, 1e9, 0, 0, 0, 0, 0, 0, 0, 0] },
      { t: 'car', d: [1, 0, 0, 0, 0, 0, 0, 0, 0, 14] },
      { t: 'shared', version: 1, shared: { ...newShared(), bikes: { 0: [1, 2, 3, 2, 1] } } },
      { t: 'shared', version: 1, shared: { ...newShared(), bikes: { 12: [1, 2, 3, 0, 1] } } },
      event({ type: 'snatch', bike: 12, to: 'x' }),
      { t: 'clock', d: [0, 2, 0] },
      { t: 'clock', d: [0, 0, 5] },
      { t: 'clock', d: [0, 0, -2.1] },
      { t: 'letter', letter: { ...letter, text: 'x'.repeat(601) } },
      { t: 'letter', letter: { ...letter, at: 1e15 } },
      { t: 'letter', letter: { ...letter, key: '__proto__' } },
      { t: 'letter', letter: { text: '예전 버전', at: 1 } },
      { t: 'profile', profile: { ...profile, figure: 'robot' } },
      { t: 'profile', profile: { ...profile, tint: 8 } },
      { t: 'profile', profile: { ...profile, key: '' } },
      state({ pouches: 2 ** 12 }),
      state({ radio: [0, -1] }),
      state({ radio: 1 }),
      state({ strokes: crowd }),
      state({ strokes: { 'a b': 1 } }),
      state({ bowls: { a: -1 } }),
      state({ bowls: [1, 2] }),
      state({ cairn: { round: 0, stones: Array(13).fill([0, 0, 0, 0]) } }),
      state({ vehicles: [[0, 0, 0]] }),
      state({ yut: { ...yut, pieces: [[0, 31], [0, 0]] } }),
      state({ yut: { ...yut, throws: Array(17).fill(1) } }),
      state({ yut: undefined }),
      state({ marks: [1, 2, 3] }),
      event({ type: 'hands', step: 'ask' } as never),
      event({ type: 'gather', at: [0, 0, 0], heading: 0, line: Array(9).fill('a') }),
      event({ type: 'gift', kind: 'envelope', to: 'x', text: 'x'.repeat(81) }),
      event({ type: 'horn', vehicle: 14, down: true }),
      event({ type: 'firework', kind: 'bomb', seed: 1, at: [0, 0, 0] } as never),
      event({ type: 'lantern', at: [0, 0, 0], wish: 'x'.repeat(200) }),
      event({ type: 'toString' } as never),
      { t: 'hello', id: 'x', rank: 0.3, profile, letters: Array(21).fill(letter), version: 3, shared, clock: [0, 0, 0.5] },
    ];
    for (const message of bad) expect(isMessage(message), JSON.stringify(message)).toBe(false);
  });

  it('연결 신호의 모양도 확인한다', () => {
    expect(isSignal({ k: 'offer', n: 'a', sdp: 'v=0' })).toBe(true);
    expect(isSignal({ k: 'ice', n: 'a', c: [{ candidate: 'x' }] })).toBe(true);
    for (const signal of [null, { k: 'offer', n: 'a' }, { k: 'offer', n: 'a', sdp: 'x'.repeat(20001) }, { k: 'ice', n: 'a', c: [{}] }, { k: 'ice', n: 'a', c: null }, { k: 'again' }]) expect(isSignal(signal)).toBe(false);
  });

  it('처음 상태도 이 규칙을 지킨다', () => {
    const shared: Shared = JSON.parse(JSON.stringify(newShared()));
    expect(isMessage({ t: 'shared', version: 0, shared })).toBe(true);
  });
});

describe('MQTT 패킷', () => {
  it('규격에 맞는 접속과 구독 패킷을 만든다', () => {
    expect([...connectPacket('ab', 40)]).toEqual([0x10, 14, 0, 4, 77, 81, 84, 84, 4, 2, 0, 40, 0, 2, 97, 98]);
    expect([...connectPacket('ab', 40, { topic: 'c', payload: Uint8Array.of(9, 8) })]).toEqual([0x10, 21, 0, 4, 77, 81, 84, 84, 4, 6, 0, 40, 0, 2, 97, 98, 0, 1, 99, 0, 2, 9, 8]);
    expect([...subscribePacket('a/b')]).toEqual([0x82, 8, 0, 1, 0, 3, 97, 47, 98, 0]);
    expect([...disconnectPacket()]).toEqual([0xe0, 0]);
  });

  it('조각나거나 합쳐진 데이터를 패킷 단위로 읽는다', () => {
    const payload = new Uint8Array(300).map((_, i) => i % 251);
    const stream = new Uint8Array([0x20, 2, 0, 0, 0x90, 3, 0, 1, 0, 0x90, 3, 0, 1, 0x80, ...publishPacket('t', payload), ...publishPacket('t', Uint8Array.of(7))]);
    const reader = new PacketReader();
    const packets = [];
    for (let at = 0; at < stream.length; at += 37) packets.push(...reader.push(stream.slice(at, at + 37)));
    expect(packets.map((packet) => packet.type)).toEqual(['connected', 'subscribed', 'refused', 'message', 'message']);
    expect(packets[3]).toEqual({ type: 'message', payload });
  });

  it('터무니없이 큰 패킷은 쌓아 두지 않는다', () => {
    expect(() => new PacketReader().push(Uint8Array.of(0x30, 255, 255, 255, 127))).toThrow(RangeError);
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
    expect(mine.topic).toMatch(/^vnyf\/[0-9a-f]{32}$/);
  });

  it('중간에서 바꾼 데이터는 버린다', async () => {
    const seal = await Seal.create('room', 'secret');
    const sealed = await seal.lock({ a: 1 });
    sealed[sealed.length - 1] ^= 1;
    expect(await seal.unlock(sealed)).toBeNull();
    expect(await seal.unlock(new Uint8Array(3))).toBeNull();
  });
});
