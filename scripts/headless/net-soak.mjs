/**
 * 여러 사람이 한 방에서 오래 노는 동안의 통신을 실제 시간, 실제 암호화, 실제 WebSocket으로 시험하고 양을 잰다.
 * 사용법: node scripts/headless/net-soak.mjs [--clients 8] [--seconds 60] [--direct all|none|half] [--calm]
 *   --direct  직접 이어지는 두 사람의 비율. 브라우저가 없으므로 WebRTC는 메모리 안에서 흉내 낸다.
 *   --calm    나가고 들어오는 일 없이 움직이기만 한다. 양을 재기 좋다.
 */
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBroker } from './broker.mjs';

const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : process.argv[at + 1];
};
const CLIENTS = Number(option('clients', 8));
const SECONDS = Number(option('seconds', 60));
const DIRECT = option('direct', 'none');
const CALM = process.argv.includes('--calm');
const NAMES = ['할아버지', '할머니', '아빠', '엄마', '삼촌', '이모', '아들', '딸', '사촌'];

/** 데이터 하나에 붙는 머리말의 크기. WebSocket은 TLS와 TCP, 직접 연결은 SCTP와 DTLS와 UDP를 더한다. */
const OVERHEAD = { relay: 6 + 22 + 40, direct: 28 + 37 + 28 };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const { openLink } = await vite.ssrLoadModule('/src/net/link.ts');
const { Sync } = await vite.ssrLoadModule('/src/net/sync.ts');
const { createInvite } = await vite.ssrLoadModule('/src/net/invite.ts');
const { FakePeer } = await vite.ssrLoadModule('/tests/tools/peer.ts');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const brokers = [await openBroker(), await openBroker()];
const invite = createInvite('gwangalli');
/** half이면 짝수 번호끼리와 홀수 번호끼리만 직접 이어진다. */
FakePeer.blocked = (a, b) => (DIRECT === 'half' ? (NAMES.indexOf(a) + NAMES.indexOf(b)) % 2 === 1 : false);

const meters = new Map();
const blankMeter = () => ({ relay: { up: [0, 0], down: [0, 0] }, direct: { up: [0, 0], down: [0, 0] } });
const add = (slot, bytes) => {
  slot[0]++;
  slot[1] += bytes;
};

function enter(name, tint, { creator = false, store = new Map() } = {}) {
  const meter = meters.get(name) ?? blankMeter();
  meters.set(name, meter);
  const sockets = new Set();
  let dead = false;
  class Meter extends WebSocket {
    constructor(url, protocol) {
      super(dead ? 'ws://127.0.0.1:9' : url, protocol);
      sockets.add(this);
      this.addEventListener('message', ({ data }) => add(meter.relay.down, data.byteLength ?? 0));
    }
    send(data) {
      add(meter.relay.up, data.byteLength);
      super.send(data);
    }
  }
  const listeners = new Map();
  const page = {
    hidden: false,
    on(type, listener) {
      listeners.set(type, listener);
      return () => listeners.delete(type);
    },
  };
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => void store.set(key, value) };
  const link = openLink(invite, { urls: brokers.map(({ url }) => url), page, Socket: Meter, Peer: DIRECT === 'none' ? null : FakePeer.for(name) });
  const sync = new Sync(link, invite.room, creator, { name, figure: 'dad', tint, away: false }, storage);
  const got = { pose: new Map(), leaves: [], joins: [] };
  sync.events.on('pose', ({ from }) => got.pose.set(from.profile.name, (got.pose.get(from.profile.name) ?? 0) + 1));
  sync.events.on('leave', (peer) => got.leaves.push(peer.profile.name));
  sync.events.on('join', (peer) => got.joins.push(peer.profile.name));
  let t = Math.random() * 100;
  let beats = 0;
  const walking = setInterval(() => {
    t += 0.1;
    const round = (v) => Math.round(v * 100) / 100;
    // 두 사람은 버스와 오픈카를 운전한다. 앉아 있으면 게임이 자세를 1초에 한 번만 보낸다.
    const driving = tint < 2;
    if (!driving) sync.sendPose([Math.round(performance.now()), round(40 + 20 * Math.sin(t / 9)), round(30 * Math.cos(t / 7)), round(t % 6.28), 2, 0, 0, 0, 0, 0, 0]);
    else if (beats++ % 10 === 0) sync.sendPose([Math.round(performance.now()), 0, 0, 0, 9, 0, tint ? 20 : 10, 0, 0, 0, 0]);
    if (driving) sync.sendCar([Math.round(performance.now()), round(20 + t), round(t * 2), 1.57, 12.34, 0.12, 0.05, 0.21, 2, tint]);
  }, 100);
  return {
    name, tint, sync, store, got,
    leave() {
      clearInterval(walking);
      sync.close();
    },
    crash() {
      dead = true;
      clearInterval(walking);
      for (const socket of sockets) if (socket.readyState < 2) socket.close();
      for (const peer of FakePeer.all) if (peer.owner === name) peer.vanish();
      sync.close();
    },
  };
}

const problems = [];
const check = (ok, text) => {
  console.log(`  ${ok ? '통과' : '실패'}  ${text}`);
  if (!ok) problems.push(text);
};
const until = async (label, test, seconds = 15) => {
  const limit = Date.now() + seconds * 1000;
  const started = Date.now();
  while (Date.now() < limit) {
    if (test()) {
      check(true, `${label} (${((Date.now() - started) / 1000).toFixed(1)}초)`);
      return;
    }
    await sleep(50);
  }
  check(false, label);
};

const family = [];
const allMet = () => family.every(({ sync }) => sync.peers.length === family.length - 1);
const sameState = () => family.every(({ sync }) => JSON.stringify(sync.shared) === JSON.stringify(family[0].sync.shared));
const oneHost = () => family.filter(({ sync }) => sync.host).length === 1;

console.log(`${CLIENTS}명, ${SECONDS}초, 직접 연결 ${DIRECT}`);
for (let i = 0; i < CLIENTS; i++) family.push(enter(NAMES[i], i, { creator: i === 0 }));
await until('모두 한꺼번에 들어와서 만난다', () => allMet() && oneHost());
if (DIRECT !== 'none') await until('직접 이어진다', () => FakePeer.all.filter(({ connectionState }) => connectionState === 'connected').length >= (DIRECT === 'all' ? CLIENTS * (CLIENTS - 1) : 2), 20);
await sleep(3000);

/** 지금까지의 양을 지우고 잰다. */
const startMeters = () => {
  for (const meter of meters.values()) Object.assign(meter, blankMeter());
  FakePeer.log.length = 0;
  for (const { stats } of brokers) Object.assign(stats, { published: 0, bytes: 0, delivered: 0 });
  for (const { got } of family) got.pose.clear();
  return { at: performance.now(), cpu: process.cpuUsage() };
};
const report = ({ at, cpu }) => {
  const seconds = (performance.now() - at) / 1000;
  const { user, system } = process.cpuUsage(cpu);
  for (const { from, bytes } of FakePeer.log) add(meters.get(from).direct.up, bytes);
  const direct = FakePeer.log.length;
  console.log(`\n한 휴대폰이 1초에 주고받는 양 (${seconds.toFixed(0)}초 평균, 괄호 안은 머리말까지 더한 크기)`);
  const line = ([count, bytes], extra) => `${(count / seconds).toFixed(1)}개 ${(bytes / seconds / 1024).toFixed(1)} KB/s (${((bytes + count * extra) / seconds / 1024).toFixed(1)})`;
  for (const [name, { relay, direct: near }] of meters) {
    if (!family.some((one) => one.name === name)) continue;
    console.log(`  ${name.padEnd(5, '　')} 서버 ↑ ${line(relay.up, OVERHEAD.relay)}  ↓ ${line(relay.down, OVERHEAD.relay)}   직접 ↑ ${line(near.up, OVERHEAD.direct)}`);
  }
  if (direct) console.log(`  직접 연결로 오간 것은 방 전체에서 1초에 ${(direct / seconds).toFixed(0)}개. 한 사람이 받는 양은 보내는 양과 같다.`);
  brokers.forEach(({ stats }, i) => console.log(`  서버 ${i + 1}: 1초에 ${(stats.published / seconds).toFixed(1)}개 받아서 ${(stats.delivered / seconds).toFixed(0)}개를 전함, 평균 ${Math.round(stats.bytes / Math.max(1, stats.published))}바이트, 가장 큰 것 ${stats.largest}바이트`));
  const rates = family.flatMap(({ got }) => NAMES.slice(2).map((name) => got.pose.get(name)).filter(Boolean).map((n) => n / seconds));
  console.log(`  받은 위치: 걷는 사람 하나에게서 1초에 ${Math.min(...rates).toFixed(1)}~${Math.max(...rates).toFixed(1)}번`);
  console.log(`  계산: ${CLIENTS}명과 서버를 모두 합쳐 CPU ${(((user + system) / 1e6 / seconds) * 100).toFixed(1)}%\n`);
  return seconds;
};

const meter = startMeters();
if (CALM) await sleep(SECONDS * 1000);
else {
  const end = Date.now() + SECONDS * 1000;
  let strokes = 0;
  let pouches = 0;
  for (let round = 0; Date.now() < end; round++) {
    // 모두가 같은 순간에 종을 치고, 복주머니를 줍고, 편지를 쓴다.
    for (const { sync } of family) {
      sync.count('strokes');
      strokes++;
      const bit = Math.floor(Math.random() * 12);
      pouches |= 1 << bit;
      sync.update({ pouches: sync.shared.pouches | (1 << bit) });
      if (Math.random() < 0.3) sync.sendEvent({ type: 'gesture', kind: 'cheer' });
    }
    if (round % 3 === 0) family[round % family.length].sync.writeLetter(`${round}번째 덕담`);
    await sleep(1500);
    if (round % 3 === 1) {
      const [gone] = family.splice(round % family.length, 1);
      const crash = round % 2 === 1;
      if (crash) gone.crash();
      else gone.leave();
      await until(`${gone.name}: ${crash ? '갑자기 사라진' : '창을 닫은'} 것을 모두 안다`, () => allMet() && oneHost(), 13);
      family.push(enter(gone.name, gone.tint, { creator: gone.tint === 0, store: gone.store }));
      await until(`${gone.name}: 다시 들어와서 만난다`, () => allMet() && oneHost(), 15);
    }
    if (round % 5 === 4) {
      brokers[round % 2].cut();
      await sleep(400);
      check(family.every(({ sync }) => sync.status === 'connected'), '서버 하나가 끊겨도 함께 있다');
    }
  }
  await until('모두 같은 상태가 된다', () => allMet() && sameState(), 25);
  const [{ sync }] = family;
  const counted = Object.values(sync.shared.strokes).reduce((a, b) => a + b, 0);
  check(counted === strokes, `종을 친 횟수가 하나도 사라지지 않았다 (${counted}/${strokes})`);
  check(sync.shared.pouches === pouches, '찾은 복주머니가 하나도 사라지지 않았다');
  check(family.every(({ sync }) => sync.letters.length === family[0].sync.letters.length), `모두 같은 편지를 갖고 있다 (${sync.letters.length}통)`);
  check(family.every(({ sync, tint }) => sync.me.tint === tint), '모두 자기 색을 지켰다');
}
if (CALM) check(family.every(({ got }) => got.leaves.length === 0), '아무도 나간 것으로 보이지 않았다');
report(meter);
check(brokers.every(({ stats }) => !stats.leaked) && brokers.every(({ stats }) => [...stats.topics].every((topic) => /^vnyf\/[0-9a-f]{32}$/.test(topic))), '서버가 읽을 수 있는 내용이 없다');
for (const one of family) one.leave();
await sleep(200);
for (const broker of brokers) broker.close();
await vite.close();
console.log(problems.length ? `\n실패 ${problems.length}가지` : '\n모두 통과');
process.exit(problems.length ? 1 : 0);
