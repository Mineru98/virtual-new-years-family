import { vi } from 'vitest';
import type { SyncEvents } from '../../src/net/contract';
import type { Invite } from '../../src/net/invite';
import { openLink } from '../../src/net/link';
import type { PoseData, Profile } from '../../src/net/messages';
import { Sync } from '../../src/net/sync';
import { FakeBroker, FakeSocket } from './broker';
import { FakePage, MemoryStorage, profile } from './net';
import { FakePeer } from './peer';

export const invite: Invite = { room: 'room123456', secret: 'secret', map: 'gwangalli' };
export const URLS = ['wss://one', 'wss://two'];
const NOWHERE = 'wss://nowhere';

export const poseAt = (x: number, time = Date.now()): PoseData => [time, x, 0, 0, 0, 0, 0, 0, 0, 0, 0];

export interface EnterOptions extends Partial<Profile> {
  creator?: boolean;
  urls?: string[];
  storage?: MemoryStorage;
  direct?: boolean;
}

/** 휴대폰 한 대로 방에 들어온 사람. 받은 것을 모두 적어 둔다. */
export function enter(name: string, { creator = false, urls = URLS, storage = new MemoryStorage(), direct = true, ...look }: EnterOptions = {}) {
  const page = new FakePage();
  const sockets: FakeSocket[] = [];
  const radio = { off: false };
  FakeBroker.at(NOWHERE).down = true;
  class Socket extends FakeSocket {
    constructor(url: string) {
      super(radio.off ? NOWHERE : url);
      sockets.push(this);
    }
  }
  const link = openLink(invite, { urls, page, Socket: Socket as unknown as typeof WebSocket, Peer: direct ? FakePeer.for(name) : null });
  const log: { at: number; type: keyof SyncEvents; name?: string; value: unknown }[] = [];
  const sync = new Sync(link, invite.room, creator, profile(name, look), storage);
  const note = <K extends keyof SyncEvents>(type: K, name?: (value: SyncEvents[K]) => string) =>
    sync.events.on(type, (value) => log.push({ at: Date.now(), type, name: name?.(value), value: structuredClone(value) }));
  note('status');
  note('join', (peer) => peer.profile.name);
  note('leave', (peer) => peer.profile.name);
  note('profile', (peer) => peer.profile.name);
  note('me');
  note('host');
  note('letters');
  note('clock');
  note('shared');
  note('pose', ({ from }) => from.profile.name);
  note('car', ({ from }) => from.profile.name);
  note('event', ({ from }) => from.profile.name);
  return {
    name, sync, page, storage, log, sockets,
    of: <K extends keyof SyncEvents>(type: K, who?: string) => log.filter((entry) => entry.type === type && (who === undefined || entry.name === who)).map(({ value }) => value as SyncEvents[K]),
    count: (type: keyof SyncEvents, who?: string) => log.filter((entry) => entry.type === type && (who === undefined || entry.name === who)).length,
    get names() {
      return sync.peers.map((peer) => peer.profile.name).sort();
    },
    find: (who: string) => sync.peers.find((peer) => peer.profile.name === who),
    /** 전파가 끊긴다. 서버도 상대도 알지 못하고, 다시 켤 때까지 접속할 수 없다. */
    signalOff() {
      radio.off = true;
      for (const socket of sockets) socket.frozen = true;
      FakePeer.all.filter(({ owner }) => owner === name).forEach((peer) => peer.vanish());
    },
    signalOn() {
      radio.off = false;
    },
    /** 창이 갑자기 사라진다. 작별 인사는 하지 못하지만 소켓이 닫혀서 서버가 유언을 전한다. */
    crash() {
      radio.off = true;
      for (const socket of sockets) {
        socket.onclose = () => {};
        socket.die();
      }
      FakePeer.all.filter(({ owner }) => owner === name).forEach((peer) => peer.vanish());
      sync.close();
    },
  };
}

export type Someone = ReturnType<typeof enter>;

export const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
