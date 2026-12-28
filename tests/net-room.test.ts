import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBroker } from './tools/broker';
import { fakeTimers } from './tools/net';
import { FakePeer } from './tools/peer';
import { enter as open, pass, poseAt, type EnterOptions, type Someone, URLS } from './tools/room';

vi.mock('../src/net/mqtt', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/net/mqtt')>()),
  Seal: (await import('./tools/broker')).openSeal,
}));

const NAMES = ['가', '나', '다', '라', '마', '바', '사', '아'];

describe('가족의 방', () => {
  let family: Someone[] = [];
  const enter = (name: string, options?: EnterOptions) => {
    const someone = open(name, options);
    family.push(someone);
    return someone;
  };
  const gather = async (names: string[], options: EnterOptions = {}, gap = 200) => {
    const people: Someone[] = [];
    for (const [i, name] of names.entries()) {
      people.push(enter(name, { creator: i === 0, tint: i, ...options }));
      await pass(gap);
    }
    await pass(8000);
    return people;
  };
  const everyoneMet = (people: Someone[]) => people.every((one) => one.names.join() === people.filter((other) => other !== one).map(({ name }) => name).sort().join());
  const published = () => URLS.reduce((sum, url) => sum + FakeBroker.at(url).log.length, 0);

  beforeEach(() => {
    fakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    FakeBroker.all.clear();
    FakePeer.reset();
    family = [];
  });

  afterEach(() => {
    for (const { sync } of family) sync.close();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([2, 5, 8])('%i명이 서로를 모두 만나고, 직접 이어져서 이야기한다', async (n) => {
    const people = await gather(NAMES.slice(0, n));
    expect(everyoneMet(people)).toBe(true);
    expect(people.map(({ sync }) => sync.status)).toEqual(people.map(() => 'connected'));
    expect(people.map(({ sync }) => sync.host)).toEqual(people.map((_, i) => i === 0));
    expect(FakePeer.all.filter(({ connectionState }) => connectionState === 'connected')).toHaveLength(n * (n - 1));
    const before = published();
    people[1].sync.sendEvent({ type: 'gesture', kind: 'bow' });
    people[1].sync.sendPose(poseAt(3));
    await pass(100);
    for (const other of people) if (other !== people[1]) expect([other.count('event', '나'), other.of('pose').at(-1)?.pose[1]]).toEqual([1, 3]);
    // 모두 직접 이어졌으면 서버에는 가끔 있다고만 알린다.
    await pass(20000);
    expect(published() - before).toBeLessThan(n * 2 * 4.5);
    for (const one of people) expect(one.log.filter(({ type }) => type === 'leave')).toEqual([]);
  });

  it('여덟 명이 한꺼번에 들어와도 모두 만난다', async () => {
    const people = NAMES.map((name, i) => enter(name, { creator: i === 0 }));
    await pass(3500);
    expect(everyoneMet(people)).toBe(true);
    expect(new Set(people.map(({ sync }) => sync.me.tint)).size).toBe(8);
    await pass(6000);
    expect(FakePeer.all.filter(({ connectionState }) => connectionState === 'connected')).toHaveLength(56);
    // 두 서버를 합쳐도 한꺼번에 몰리지 않는다.
    expect(published()).toBeLessThan(420);
    for (const one of people) expect([one.count('leave'), one.count('join')]).toEqual([0, 7]);
  });

  it('아홉 번째 사람은 조용히 기다리다가 자리가 나면 들어온다', async () => {
    const people = await gather(NAMES);
    const ninth = enter('자');
    await pass(3000);
    expect(ninth.sync.status).toBe('full');
    expect(ninth.names).toEqual([]);
    expect(people.every((one) => one.count('join', '자') === 0)).toBe(true);
    await pass(60000);
    expect(ninth.sync.status).toBe('full');
    expect(everyoneMet(people)).toBe(true);
    people[3].page.fire('pagehide');
    people[3].page.hidden = true;
    await pass(1500);
    expect(ninth.sync.status).toBe('connected');
    await pass(2000);
    expect(ninth.names).toEqual(['가', '나', '다', '마', '바', '사', '아']);
    expect(ninth.sync.me.tint).toBe(3);
    // 돌아온 사람은 자리가 없으므로 뒤에 선다. 먼저 들어온 사람을 밀어내지 않는다.
    people[3].page.show(true);
    await pass(4000);
    expect(people[3].sync.status).toBe('full');
    expect(ninth.sync.status).toBe('connected');
  });

  it('마지막 자리에 둘이 한꺼번에 들어오면 한 사람만 들어간다', async () => {
    const people = await gather(NAMES.slice(0, 7));
    const [one, two] = [enter('자'), enter('차')];
    await pass(6000);
    expect([one, two].map(({ sync }) => sync.status).sort()).toEqual(['connected', 'full']);
    for (const other of people) expect(other.names).toHaveLength(7);
    for (const other of people) expect(other.sync.peers.length).toBeLessThanOrEqual(7);
  });

  it('서버가 멀어도 한꺼번에 들어온 여덟 명이 모두 만나고, 마지막 자리는 한 사람만 차지한다', async () => {
    for (const url of URLS) FakeBroker.at(url).delay = 280;
    const people = NAMES.slice(0, 7).map((name, i) => enter(name, { creator: i === 0, tint: 2 }));
    await pass(6000);
    expect(everyoneMet(people)).toBe(true);
    expect(new Set(people.map(({ sync }) => sync.me.tint)).size).toBe(7);
    const [one, two] = [enter('자', { tint: 2 }), enter('차', { tint: 2 })];
    await pass(8000);
    expect([one, two].map(({ sync }) => sync.status).sort()).toEqual(['connected', 'full']);
    const inside = [...people, one.sync.status === 'full' ? two : one];
    expect(everyoneMet(inside)).toBe(true);
    expect(new Set(inside.map(({ sync }) => sync.me.tint)).size).toBe(8);
    for (const one of inside) expect(one.sync.peers.map(({ profile }) => profile.tint).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7].filter((tint) => tint !== one.sync.me.tint));
  });

  it('대답이 늦게 와서 혼자인 줄 알았던 사람도 방장이 되거나 시간을 바꾸지 않는다', async () => {
    const [a, b, c] = await gather(NAMES.slice(0, 3), { direct: false });
    // 방을 만든 사람은 없고, 남은 두 사람이 드론쇼를 보고 있다.
    a.page.fire('pagehide');
    a.page.hidden = true;
    await pass(5000);
    b.sync.readClock = () => [2, 0, -1.2];
    c.sync.readClock = () => [2, 0, -1.2];
    for (const one of [b, c]) one.log.length = 0;
    const late = enter('라', { direct: false, tint: 0 });
    late.sync.readClock = () => [0, 0, 0.1];
    await pass(100);
    for (const url of URLS) FakeBroker.at(url).delay = 1100;
    await pass(9000);
    expect(late.names).toEqual(['나', '다']);
    expect(late.sync.host).toBe(false);
    expect([b, c].map(({ sync }) => sync.host)).toEqual([true, false]);
    expect(b.count('clock') + c.count('clock')).toBe(0);
    expect(b.count('host') + c.count('host')).toBe(0);
    expect(late.of('clock')).toContainEqual([2, 0, -1.2]);
  });

  it('열한 명이 한꺼번에 몰려도 여덟 명만 들어가고, 방 안에서는 모두 같은 사람들을 본다', async () => {
    const people = [...NAMES, '자', '차', '카'].map((name) => enter(name));
    await pass(6000);
    const inside = people.filter(({ sync }) => sync.status === 'connected');
    expect(inside).toHaveLength(8);
    expect(everyoneMet(inside)).toBe(true);
    expect(people.filter(({ sync }) => sync.status === 'full')).toHaveLength(3);
    expect(inside.filter(({ sync }) => sync.host)).toHaveLength(1);
  });

  it('방장이 나가면 바로 다음 사람이 맡고, 돌아오면 다시 맡는다', async () => {
    const people = await gather(NAMES.slice(0, 5));
    const [first, ...rest] = people;
    for (const one of rest) expect(one.sync.host).toBe(false);
    first.page.fire('pagehide');
    first.page.hidden = true;
    await pass(200);
    expect(rest.filter(({ sync }) => sync.host)).toHaveLength(1);
    const next = rest.find(({ sync }) => sync.host);
    expect(next?.of('host').at(-1)).toBe(true);
    for (const one of rest) if (one !== next) expect(one.of('host').at(-1)).toBe(false);
    first.page.show(true);
    await pass(4000);
    expect(first.sync.host).toBe(true);
    expect(rest.some(({ sync }) => sync.host)).toBe(false);
  });

  it('직접 이어지지 않는 두 사람만 서버를 거치고, 위치는 천천히 보낸다', async () => {
    FakePeer.blocked = (a, b) => [a, b].sort().join('') === '나다';
    const people = await gather(NAMES.slice(0, 5));
    expect(everyoneMet(people)).toBe(true);
    const [, two, three, four] = people;
    two.log.length = three.log.length = four.log.length = 0;
    const before = published();
    for (let i = 0; i < 100; i++) {
      for (const { sync } of people) sync.sendPose(poseAt(i));
      await pass(100);
    }
    two.sync.sendEvent({ type: 'gesture', kind: 'wave' });
    await pass(400);
    expect(three.count('event', '나')).toBe(1);
    expect(four.count('event', '나')).toBe(1);
    expect(three.count('pose', '나')).toBeGreaterThan(40);
    expect(three.count('pose', '나')).toBeLessThan(56);
    expect(four.count('pose', '나')).toBeGreaterThan(90);
    expect(four.count('pose', '나')).toBeLessThan(108);
    expect(three.of('pose').at(-1)?.pose[1]).toBe(99);
    // 나와 다만 1초에 다섯 번씩 보내고, 나머지는 있다고만 알린다.
    expect((published() - before) / 10).toBeLessThan(15);
    // 길이 열리면 저절로 옮겨 간다.
    FakePeer.blocked = () => false;
    await pass(130000);
    const later = published();
    for (let i = 0; i < 50; i++) {
      two.sync.sendPose(poseAt(i));
      await pass(100);
    }
    expect((published() - later) / 5).toBeLessThan(3);
  });

  it('여덟 명이 모두 서버를 거쳐도 1초에 마흔 번을 넘지 않는다', async () => {
    const people = await gather(NAMES, { direct: false });
    expect(everyoneMet(people)).toBe(true);
    const before = published();
    for (let i = 0; i < 300; i++) {
      for (const { sync } of people) sync.sendPose(poseAt(i));
      if (i % 2) people[0].sync.sendCar([Date.now(), i, 0, 0, 5, 0, 0, 0, 0, 0]);
      await pass(100);
    }
    const rate = (published() - before) / 30;
    expect(rate).toBeLessThan(40);
    expect(people[7].count('pose', '가')).toBeGreaterThan(90);
    expect(people[7].count('car', '가')).toBeGreaterThan(90);
  });

  it('새로 고친 사람은 같은 색과 기록을 그대로 갖고, 지난 창은 바로 사라진다', async () => {
    const people = await gather(NAMES.slice(0, 5));
    const [a, b, , d] = people;
    d.sync.count('bowls');
    b.sync.update({ pouches: 0b11 });
    a.sync.writeLetter('올해도 건강하세요');
    await pass(500);
    const { key, tint } = d.sync.me;
    // 작별 인사도 하지 못하고 사라졌다.
    d.crash();
    const again = enter('라', { key, tint, storage: d.storage });
    await pass(6000);
    expect(a.names).toEqual(['나', '다', '라', '마']);
    expect(again.sync.me).toMatchObject({ key, tint });
    expect(again.sync.shared).toEqual(a.sync.shared);
    expect(again.sync.shared.bowls).toEqual({ [key]: 1 });
    expect(again.sync.letters.map(({ text }) => text)).toEqual(['올해도 건강하세요']);
    again.sync.count('bowls');
    await pass(500);
    expect(a.sync.shared.bowls).toEqual({ [key]: 2 });
  });

  it('가득 찬 방에서 새로 고쳐도 자기 자리로 돌아온다', async () => {
    const people = await gather(NAMES);
    const last = people[7];
    last.crash();
    const again = enter('아', { key: last.sync.me.key, tint: 7, storage: last.storage });
    await pass(8000);
    expect(again.sync.status).toBe('connected');
    expect(again.names).toHaveLength(7);
    expect(again.sync.me.tint).toBe(7);
  });

  it('소식이 끊긴 사람은 12초 안에 나간 것으로 알고, 돌아오면 다시 만난다', async () => {
    const people = await gather(NAMES.slice(0, 3));
    const [a, b, c] = people;
    c.signalOff();
    await pass(12000);
    expect(a.names).toEqual(['나']);
    expect(b.count('leave', '다')).toBe(1);
    await pass(10000);
    expect(c.names).toEqual([]);
    expect(c.sync.status).toBe('offline');
    c.signalOn();
    c.page.fire('online');
    await pass(5000);
    expect(everyoneMet(people)).toBe(true);
  });

  it('갑자기 닫힌 창은 5초 남짓이면 안다', async () => {
    const [a, b] = await gather(NAMES.slice(0, 2));
    b.crash();
    await pass(6000);
    expect(a.names).toEqual([]);
    expect(a.sync.status).toBe('searching');
  });

  it('휴대폰을 잠갔다가 돌아오면 바로 다시 만나고 그 사이의 일을 모두 안다', async () => {
    const people = await gather(NAMES.slice(0, 4));
    const [a, b] = people;
    b.page.show(false);
    b.signalOff();
    await pass(11800);
    expect(a.names).toEqual(['다', '라']);
    a.sync.update({ pouches: 0b1000 });
    a.sync.writeLetter('어디 갔어요?');
    b.signalOn();
    b.page.show(true);
    await pass(2500);
    expect(a.names).toEqual(['나', '다', '라']);
    expect(b.sync.shared.pouches).toBe(0b1000);
    expect(b.sync.letters).toHaveLength(1);
  });

  it('서버 하나가 막혀도 다른 서버로 만나고, 도중에 끊기면 옮겨 간다', async () => {
    FakeBroker.at(URLS[0]).down = true;
    const people = await gather(NAMES.slice(0, 3), { direct: false });
    expect(everyoneMet(people)).toBe(true);
    FakeBroker.at(URLS[0]).down = false;
    await pass(25000);
    FakeBroker.at(URLS[1]).down = true;
    FakeBroker.at(URLS[1]).cut();
    await pass(300);
    people[0].sync.update({ pouches: 5 });
    await pass(2000);
    expect(everyoneMet(people)).toBe(true);
    expect(people.map(({ sync }) => sync.shared.pouches)).toEqual([5, 5, 5]);
    expect(people.every((one) => one.count('leave') === 0)).toBe(true);
  });

  it('서버가 모두 끊겨도 직접 이어진 사람들은 계속 함께 있고, 돌아오면 빠진 것을 채운다', async () => {
    FakePeer.blocked = (a, b) => [a, b].sort().join('') === '가나';
    const people = await gather(NAMES.slice(0, 3));
    const [a, b, c] = people;
    for (const url of URLS) {
      FakeBroker.at(url).down = true;
      FakeBroker.at(url).cut();
    }
    await pass(1000);
    a.sync.update({ pouches: 1 });
    await pass(4000);
    expect(c.names).toEqual(['가', '나']);
    expect(b.sync.shared.pouches).toBe(0);
    for (const url of URLS) FakeBroker.at(url).down = false;
    await pass(15000);
    expect(b.sync.shared.pouches).toBe(1);
    expect(everyoneMet(people)).toBe(true);
  });

  it('서버를 하나도 찾지 못하면 알리고, 다시 되면 이어진다', async () => {
    for (const url of URLS) FakeBroker.at(url).down = true;
    const one = enter('가');
    await pass(1500);
    expect(one.sync.status).toBe('offline');
    for (const url of URLS) FakeBroker.at(url).down = false;
    const two = enter('나');
    one.page.fire('online');
    await pass(4000);
    expect(one.names).toEqual(['나']);
    expect(two.names).toEqual(['가']);
  });

  it('엉터리 데이터가 와도 멈추지 않는다', async () => {
    const [a, b, c] = await gather(NAMES.slice(0, 3), { direct: false });
    const broker = FakeBroker.at(URLS[0]);
    const topic = new TextEncoder().encode('vnyf/room123456/secret');
    const forge = (content: unknown) => {
      const body = new TextEncoder().encode(typeof content === 'string' ? content : JSON.stringify(content));
      const length = 2 + topic.length + body.length;
      broker.publish('forger', Uint8Array.from([0x30, (length & 127) | 128, length >> 7, 0, topic.length, ...topic, ...body]));
    };
    const from = b.sync.id;
    a.log.length = 0;
    for (const m of [{ t: 'pose', d: [1, 2] }, { t: 'car', d: 'x' }, { t: 'event', event: { type: 'nope' } }, null, 3, { t: 'profile', profile: {} }]) forge({ f: from, n: 1e6 + Math.random(), m: [m] });
    for (const content of ['엉터리', '[]', '5', 'null', { f: 5 }, { f: from }, { f: from, m: 'x', n: 'y' }, { f: from, s: [[a.sync.id, { k: 'offer' }], 3] }, { f: from, h: { key: 'x' } }, { f: 'zz', h: { key: 'x', rank: 99, t: 1, in: true, on: [1], r: false, w: [] } }, { f: from, bye: 'closed' }, { f: from, bye: 'lost', c: -4 }]) forge(content);
    for (const socket of broker.sockets) socket.receive(Uint8Array.from([0x30, 255, 255, 255, 255, 255, 1]));
    await pass(5000);
    expect(a.log.filter(({ type }) => type !== 'pose')).toEqual([]);
    expect(everyoneMet([a, b, c])).toBe(true);
    b.sync.sendEvent({ type: 'gesture', kind: 'wave' });
    await pass(300);
    expect(a.count('event', '나')).toBe(1);
  });

  it('새로 온 사람은 가만히 서 있는 가족도 바로 본다', async () => {
    const [a] = await gather(NAMES.slice(0, 2));
    const c = enter('다');
    // 가만히 있으면 1초에 한 번만 보낸다.
    await pass(700);
    a.sync.sendPose(poseAt(7));
    await pass(700);
    expect(c.names).toEqual(['가', '나']);
    expect(c.of('pose', '가').map((value) => value.pose[1])).toEqual([7]);
    expect(c.log.findIndex(({ type }) => type === 'join')).toBeLessThan(c.log.findIndex(({ type }) => type === 'pose'));
  });

  it('직접 연결을 만들 수 없는 브라우저에서는 계속 서버를 거친다', async () => {
    const broken = vi.spyOn(FakePeer, 'for').mockImplementation(
      () =>
        class {
          constructor() {
            throw new Error('막혀 있습니다');
          }
        } as unknown as typeof RTCPeerConnection,
    );
    const people = await gather(NAMES.slice(0, 3));
    broken.mockRestore();
    expect(everyoneMet(people)).toBe(true);
    people[0].sync.sendEvent({ type: 'gesture', kind: 'heart' });
    await pass(300);
    expect(people.map((one) => one.count('event', '가'))).toEqual([0, 1, 1]);
  });

  it('차를 모는 사람의 자세와 차는 한 프레임에 하나로 묶여 가고, 직접 이어졌으면 늦지 않다', async () => {
    const [a, b] = await gather(NAMES.slice(0, 2));
    const late: number[] = [];
    b.sync.events.on('car', ({ car }) => late.push(Date.now() - car[0]));
    for (let i = 0; i < 40; i++) {
      a.sync.sendCar([Date.now(), i, 0, 0, 5, 0, 0, 0, 0, 0]);
      if (i % 10 === 3) {
        await pass(50);
        a.sync.sendPose(poseAt(i));
        await pass(50);
      } else await pass(100);
    }
    expect(late.length).toBeGreaterThanOrEqual(39);
    expect(Math.max(...late.slice(0, 39))).toBeLessThan(25);
  });

  it('같은 메시지가 두 길로 와도 한 번만 전한다', async () => {
    const [a, b] = await gather(NAMES.slice(0, 2), { direct: false });
    b.sync.sendEvent({ type: 'gesture', kind: 'wave' });
    await pass(300);
    const broker = FakeBroker.at(URLS[0]);
    const packet = broker.log.findLast(({ text }) => text.includes('wave'));
    expect(packet).toBeDefined();
    for (const url of URLS) FakeBroker.at(url).publish('echo', new TextEncoder().encode(packet?.text));
    await pass(300);
    expect(a.count('event', '나')).toBe(1);
  });

  it('숨어서 느려진 창은 들락날락하지 않고, 다시 볼 때 돌아온다', async () => {
    const [a, b] = await gather(NAMES.slice(0, 2));
    a.log.length = 0;
    b.page.show(false);
    // 숨은 창의 타이머가 1분에 한 번만 도는 것처럼 시계만 건너뛴다.
    vi.setSystemTime(Date.now() + 60000);
    await pass(3000);
    a.page.show(true);
    await pass(30000);
    expect(a.count('join')).toBe(0);
    expect(b.sync.peers).toHaveLength(0);
    b.page.show(true);
    await pass(4000);
    expect(a.names).toEqual(['나']);
    expect(b.names).toEqual(['가']);
  });
});
