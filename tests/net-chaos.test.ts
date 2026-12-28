import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBroker } from './tools/broker';
import { fakeTimers, MemoryStorage } from './tools/net';
import { FakePeer } from './tools/peer';
import { enter, pass, poseAt, type Someone, URLS } from './tools/room';

vi.mock('../src/net/mqtt', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/net/mqtt')>()),
  Seal: (await import('./tools/broker')).openSeal,
}));

const NAMES = [...'가나다라마바사아자차'];
const SEEDS = (process.env.SEEDS ? process.env.SEEDS.split('-').map(Number) : [1, 6]) as [number, number];

/** 사람들이 아무렇게나 드나들고, 전파와 서버가 끊겼다 이어져도 조용해지면 모두 같은 방에 있어야 한다. */
describe('어수선한 방', () => {
  beforeEach(() => {
    fakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    FakeBroker.all.clear();
    FakePeer.reset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(Array.from({ length: SEEDS[1] - SEEDS[0] + 1 }, (_, i) => SEEDS[0] + i))('%i번째 이야기', async (seed) => {
    let state = seed * 7919;
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
    const any = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
    vi.spyOn(Math, 'random').mockImplementation(random);

    const stores = new Map(NAMES.map((name) => [name, new MemoryStorage()]));
    const tints = new Map<string, number>();
    let family: Someone[] = [];
    let quiet = new Set<string>();
    const truth = { strokes: 0, pouches: 0 };
    const blocked = new Set<string>();
    FakePeer.blocked = (a, b) => blocked.has([a, b].sort().join(''));
    for (const url of URLS) FakeBroker.at(url).delay = 20 + random() * 250;

    const acts: Record<string, () => void> = {
      come() {
        const missing = NAMES.filter((name) => !family.some((one) => one.name === name));
        if (missing.length === 0) return;
        const name = any(missing);
        family.push(enter(name, { creator: name === '가', tint: tints.get(name) ?? Math.floor(random() * 8), storage: stores.get(name) }));
      },
      leave() {
        const one = any(family);
        if (!one) return;
        tints.set(one.name, one.sync.me.tint);
        one.page.fire('pagehide');
        one.sync.close();
        family = family.filter((other) => other !== one);
        quiet.delete(one.name);
      },
      crash() {
        const one = any(family);
        if (!one) return;
        one.crash();
        family = family.filter((other) => other !== one);
        quiet.delete(one.name);
      },
      radio() {
        const one = any(family);
        if (!one) return;
        if (quiet.delete(one.name)) {
          one.signalOn();
          if (random() < 0.5) one.page.fire('online');
        } else {
          quiet.add(one.name);
          one.signalOff();
        }
      },
      sleep() {
        const one = any(family);
        one?.page.show(false);
        one?.page.fire('freeze');
      },
      wake: () => any(family)?.page.show(true),
      broker() {
        const broker = FakeBroker.at(any(URLS));
        broker.down = !broker.down;
        if (broker.down) broker.cut();
      },
      cut: () => FakeBroker.at(any(URLS)).cut(),
      wall() {
        const pair = [any(NAMES), any(NAMES)].sort().join('');
        if (!blocked.delete(pair)) blocked.add(pair);
      },
      drop: () => any(FakePeer.all.filter(({ connectionState }) => connectionState === 'connected'))?.change('failed'),
      strike() {
        for (const { sync } of family) if (random() < 0.6) {
          sync.count('strokes');
          truth.strokes++;
        }
      },
      pouch() {
        const bit = 1 << Math.floor(random() * 12);
        const one = any(family);
        if (!one) return;
        one.sync.update({ pouches: one.sync.shared.pouches | bit });
        truth.pouches |= bit;
      },
      park: () => any(family)?.sync.update({ vehicles: [[random() * 50, 0, 0], [1, 2, 3]] }),
      write: () => any(family)?.sync.writeLetter(`${random()}`),
      walk() {
        for (const { sync } of family) sync.sendPose(poseAt(random() * 9));
      },
    };
    const likely = ['come', 'come', 'come', 'leave', 'crash', 'radio', 'radio', 'sleep', 'wake', 'broker', 'cut', 'wall', 'drop', 'strike', 'strike', 'pouch', 'park', 'write', 'walk'];

    for (let step = 0; step < 60; step++) {
      acts[any(likely)]();
      await pass(random() < 0.3 ? random() * 20000 : random() * 900);
      for (const one of family) {
        const colours = [one.sync.me, ...one.sync.peers.map((peer) => peer.profile)].filter(({ key }, i, all) => all.findIndex((other) => other.key === key) === i).map(({ tint }) => tint);
        expect(one.sync.peers.length).toBeLessThanOrEqual(7);
        if (one.sync.status === 'full') expect(one.sync.peers).toHaveLength(0);
        // 막 들어와서 인사하는 동안이 아니면 색이 겹치지 않는다.
        if (one.log.every(({ at, type }) => type !== 'join' || Date.now() - at > 3500)) expect(new Set(colours).size).toBe(colours.length);
      }
    }

    // 모두 제자리로 돌아온다.
    for (const url of URLS) FakeBroker.at(url).down = false;
    for (const one of family) {
      one.signalOn();
      one.page.show(true);
    }
    while (family.length < 3) acts.come();
    await pass(75000);
    const inside = family.filter(({ sync }) => sync.status === 'connected');
    expect(inside).toHaveLength(Math.min(8, family.length));
    expect(family.filter(({ sync }) => sync.status === 'full')).toHaveLength(Math.max(0, family.length - 8));
    const names = inside.map(({ name }) => name);
    for (const one of inside) {
      expect(one.names).toEqual(names.filter((name) => name !== one.name).sort());
      expect(one.sync.shared).toEqual(inside[0].sync.shared);
      expect(one.sync.letters).toEqual(inside[0].sync.letters);
      expect(one.sync.peers.map(({ rank }) => rank)).toEqual(one.sync.peers.map(({ rank }) => rank).sort((a, b) => b - a));
      for (const other of inside) if (other !== one) expect(one.find(other.name)?.profile).toEqual(other.sync.me);
    }
    expect(inside.filter(({ sync }) => sync.host)).toHaveLength(1);
    if (names.includes('가')) expect(inside.find(({ sync }) => sync.host)?.name).toBe('가');
    expect(new Set(inside.map(({ sync }) => sync.me.tint)).size).toBe(inside.length);
    if (inside.length === family.length && NAMES.every((name) => names.includes(name) || !stores.get(name)?.data.size)) {
      expect(Object.values(inside[0].sync.shared.strokes).reduce((a, b) => a + b, 0)).toBe(truth.strokes);
      expect(inside[0].sync.shared.pouches).toBe(truth.pouches);
    }
    // 이제 모두 이야기할 수 있다.
    inside[0].sync.sendEvent({ type: 'gesture', kind: 'cheer' });
    await pass(1000);
    for (const one of inside.slice(1)) expect(one.count('event', inside[0].name)).toBeGreaterThan(0);
    for (const { sync } of family) sync.close();
  });
});
