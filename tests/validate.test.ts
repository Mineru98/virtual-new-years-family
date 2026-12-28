import { describe, expect, it } from 'vitest';
import { createInvite, inviteUrl, parseInvite } from '../src/net/invite';
import type { Message } from '../src/net/messages';
import { newShared } from '../src/net/shared';
import { isMessage, isSignal } from '../src/net/validate';

const profile = { name: '가', who: 'a', away: false } as const;
const good: Message[] = [
  { t: 'hello', id: 'x', rank: 0.3, profile, letters: [{ text: '안녕', at: Date.now() }], version: 3, shared: newShared(), clock: [0, 0, 0.5] },
  { t: 'profile', profile },
  { t: 'pose', d: [1e12, 1, 2, 3, 4, 5, 6, 7, 8] },
  { t: 'car', d: [1e12, 1, 2, 3, 4, 5, 6, 7, 3] },
  { t: 'clock', d: [2, 1, 2] },
  { t: 'letter', letter: { text: '', at: 0 } },
  { t: 'shared', version: 1, shared: { ...newShared(), cairn: { round: 2, stones: [[1, 0.1, 0, 2]] } } },
  { t: 'event', event: { type: 'hands', step: 'ask' } },
  { t: 'event', event: { type: 'pose', clip: 'wave' } },
  { t: 'event', event: { type: 'gesture', kind: 'heart' } },
  { t: 'event', event: { type: 'together', at: [1, 2, 3], heading: 1, clip: 'heart-left' } },
  { t: 'event', event: { type: 'treat' } },
  { t: 'event', event: { type: 'lantern', at: [1, 2, 3], wish: '건강' } },
  { t: 'event', event: { type: 'firework', kind: 'heart', seed: 2 ** 31, at: [1, 2, 3] } },
  { t: 'event', event: { type: 'strike', together: true } },
  { t: 'event', event: { type: 'swing', angle: 0.1, velocity: -1 } },
  { t: 'event', event: { type: 'swap', step: 'accept' } },
  { t: 'event', event: { type: 'horn', down: true } },
];

describe('초대 링크', () => {
  it('만든 주소에서 방 번호와 암호를 다시 읽는다', () => {
    const invite = createInvite();
    const url = inviteUrl(invite, 'https://example.com/virtual-new-years/?q=1#old');
    expect(url.startsWith('https://example.com/virtual-new-years/#')).toBe(true);
    expect(parseInvite(new URL(url).hash)).toEqual(invite);
  });

  it('형식이 다른 주소는 무시한다', () => {
    for (const hash of ['', '#abc', '#abcdefghij.<script>']) expect(parseInvite(hash)).toBeNull();
  });
});

describe('받은 메시지 확인', () => {
  it('제대로 된 메시지는 모두 통과한다', () => {
    for (const message of good) expect(isMessage(JSON.parse(JSON.stringify(message))), JSON.stringify(message)).toBe(true);
  });

  it('모양이 조금이라도 다르면 받지 않는다', () => {
    const shared = newShared();
    const bad: unknown[] = [
      null, 'x', [], {}, { t: 'nope' },
      { t: 'pose', d: [1, 2, 3] },
      { t: 'pose', d: [1, NaN, 0, 0, 0, 0, 0, 0, 0] },
      { t: 'car', d: [1, 1e9, 0, 0, 0, 0, 0, 0, 0] },
      { t: 'clock', d: [0, 2, 0] },
      { t: 'clock', d: [0, 0, 5] },
      { t: 'letter', letter: { text: 'x'.repeat(601), at: 1 } },
      { t: 'profile', profile: { ...profile, who: 'c' } },
      { t: 'shared', version: 1, shared: { ...shared, pouches: 2 ** 12 } },
      { t: 'shared', version: 1, shared: { ...shared, radio: -1 } },
      { t: 'shared', version: 1, shared: { ...shared, cairn: { round: 0, stones: Array(13).fill([0, 0, 0, 0]) } } },
      { t: 'shared', version: 1, shared: { ...shared, car: [0, 0] } },
      { t: 'event', event: { type: 'firework', kind: 'bomb', seed: 1, at: [0, 0, 0] } },
      { t: 'event', event: { type: 'lantern', at: [0, 0, 0], wish: 'x'.repeat(200) } },
      { t: 'event', event: { type: 'toString' } },
    ];
    for (const message of bad) expect(isMessage(message), JSON.stringify(message)).toBe(false);
  });

  it('연결 신호의 모양도 확인한다', () => {
    expect(isSignal({ k: 'offer', n: 'a', sdp: 'v=0' })).toBe(true);
    expect(isSignal({ k: 'ice', n: 'a', c: { candidate: 'x' } })).toBe(true);
    for (const signal of [null, { k: 'offer', n: 'a' }, { k: 'offer', n: 'a', sdp: 'x'.repeat(20001) }, { k: 'ice', n: 'a', c: {} }, { k: 'again' }]) expect(isSignal(signal)).toBe(false);
  });
});
