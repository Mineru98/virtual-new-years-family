import { Emitter } from '../core/emitter';
import { FAMILY_LIMIT } from '../player/family';
import { openPair, type Pair } from './direct';
import { type Invite, roomName } from './invite';
import { Seal } from './mqtt';
import { Pacer } from './pacer';
import { browserPage, type Page } from './page';
import { newId } from './person';
import { openRelay, type Relay } from './relay';
import { isStream, type RoomState, type Stream, type Transport, type TransportEvents } from './transport';
import { isCount, isId, isMessage, isObject, isSignal, type Signal } from './validate';

const PUBLIC = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

/** 개발 서버와 자동 시험에서는 ?relay=ws://...로 다른 서버를 쓸 수 있다. 방에 들어가면 주소가 바뀌므로 미리 읽어 둔다. */
const custom = import.meta.env.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('relay') : null;

/** 사람들이 처음 만나는 서버들 */
export const RELAYS: string[] = custom ? [custom] : PUBLIC;

/** 들어오자마자 누가 있는지 물어보고 대답을 기다리는 시간. 서버가 멀면 그만큼 더 기다린다. */
const LISTEN_MS = 1000;
/** 아무도 없는 것 같아도, 아직 접속하는 중인 서버가 있으면 이만큼까지 더 기다린다. */
const PATIENT_LISTEN_MS = 3000;
/** 있다고 알리는 간격. 모두와 직접 이어져 있으면 서버에 부담을 덜 준다. */
const BEACON_MS = { relayed: 3000, direct: 6000 };
/** 이만큼 소식이 없으면 나간 사람으로 본다. */
const LOST_MS = 10500;
/** 접속이 모두 끊겼다고 서버가 알려 준 사람, 그리고 새로 고친 사람의 지난 창은 더 빨리 정리한다. */
const SHAKY_MS = 4500;
const GHOST_MS = 3800;
const TICK_MS = 1000;
/** 직접 연결로는 1초에 열 번쯤 위치를 보낸다. */
const DIRECT_GAP_MS = 95;
/** 공개 서버를 지나는 위치는 한 사람이 1초에 다섯 번, 방 전체가 서른 번을 넘지 않는다. */
const RELAY_GAP_MS = 200;
const RELAY_ROOM_RATE = 30;
/** 신호를 모아서 보내는 간격과, 한 사람씩 차례로 거는 간격 */
const SIGNAL_GAP_MS = 330;
const DIAL_GAP_MS = 250;
/** 메시지가 두 길로 와도 한 번만 전하려고 기억해 두는 번호의 수 */
const REMEMBER = 512;
const CROWD = 40;
/** 가만히 있어도 위치는 1초마다 보내므로, 이보다 오래된 위치는 지금의 자리가 아니다. */
const RECENT_MS = 1600;

/** 들어온 순서를 있었던 시간으로 견줄 때, 이보다 작은 차이는 전해지는 동안 생긴 것일 수 있다(초). */
const AGE_SLACK = 3;

/** 있다고 알리는 말. 순번(t)은 들어온 순서이고, 먼저 온 여덟 명이 방에 들어간다. */
interface Presence {
  key: string;
  rank: number;
  /** 들어온 순번. 아직 듣고만 있으면 0이다. */
  t: number;
  /** 순번을 받고 지난 시간(초) */
  age: number;
  /** 방 안에 들어왔는지 여부 */
  in: boolean;
  /** 서버마다의 접속 번호. 끊겨 있으면 0이다. */
  on: number[];
  /** 위치를 서버를 거쳐서 보내고 있는지 여부 */
  r: boolean;
  /** 지금 함께 있는 사람들. 밖에서 기다리는 사람이 빈자리를 잘못 세지 않게 한다. */
  w: string[];
}

/** 서버를 지나는 한 묶음. 비어 있는 것은 싣지 않는다. */
interface Envelope {
  f: string;
  /** 알림과, 모두 알려 달라는 부탁 */
  h?: Presence;
  q?: boolean;
  /** 메시지와 번호. to가 없으면 모두에게 보내는 것이다. */
  n?: number;
  m?: unknown[];
  to?: string[];
  /** 직접 연결을 맺는 신호들 [받는 사람, 신호] */
  s?: [string, Signal][];
  /** 작별. closed는 창을 닫은 것이고 lost는 서버가 전하는 유언이다. */
  bye?: 'closed' | 'lost';
  c?: number;
}

interface Person extends Omit<Presence, 'w'> {
  id: string;
  sees: string[];
  /** 어느 길로든 마지막으로 소식을 들은 때 */
  heardAt: number;
  seen: Set<number>;
  /** 마지막으로 받은 자세와 차의 시각 */
  latest: Record<Stream['t'], number>;
}

export interface LinkOptions {
  urls: string[];
  page: Page;
  Socket: typeof WebSocket;
  /** null이면 모두 서버를 거친다. */
  Peer: typeof RTCPeerConnection | null;
}

const isPresence = (value: unknown): value is Presence =>
  isObject(value) &&
  isId(value.key) &&
  typeof value.rank === 'number' &&
  Math.abs(value.rank) <= 10 &&
  isCount(value.t, 1e9) &&
  isCount(value.age, 1e9) &&
  typeof value.in === 'boolean' &&
  typeof value.r === 'boolean' &&
  Array.isArray(value.on) &&
  value.on.length <= 8 &&
  value.on.every((serial) => isCount(serial, 1e9)) &&
  Array.isArray(value.w) &&
  value.w.length <= FAMILY_LIMIT &&
  value.w.every(isId);

const isEnvelope = (value: unknown): value is Envelope => isObject(value) && isId(value.f);

type Placed = { id: string; rank: number; t: number };

/** 순번이 같으면 rank가 큰 사람이 먼저이다. 어느 화면에서 줄을 세워도 순서가 같다. */
const before = (a: Placed, b: Placed): boolean => (a.t !== b.t ? a.t < b.t : a.rank !== b.rank ? a.rank > b.rank : a.id < b.id);

/**
 * 여덟 명까지 한 방에서 만난다. 먼저 공개 서버에서 서로를 찾고, 두 사람씩 직접 이어지는 대로 옮겨 간다.
 * 직접 이어지지 않는 두 사람은 계속 서버를 거친다. 누가 방 안에 있는지는 각자 들은 것만으로 정하며, 모두 같은 답을 얻는다.
 */
export function openLink(invite: Invite, options: Partial<LinkOptions> = {}): Transport {
  const {
    urls = RELAYS,
    page = browserPage,
    Socket = WebSocket,
    Peer = typeof RTCPeerConnection === 'undefined' ? null : RTCPeerConnection,
  } = options;
  const id = newId();
  const events = new Emitter<TransportEvents>();
  const people = new Map<string, Person>();
  const pairs = new Map<string, Pair>();
  /** 작별 인사를 한 사람이 쓰던 접속 번호들. 늦게 도착한 소식 때문에 되살아나지 않게 한다. */
  const gone = new Map<string, Set<number>>();
  let peers: string[] = [];
  let relays: Relay[] = [];
  let who = { key: '', creator: false };
  let rank = 0;
  let turn = 0;
  let turnAt = 0;
  let inside = false;
  let state: RoomState = 'searching';
  let serials = 0;
  let count = 0;
  let asleep = false;
  let sleptAt = 0;
  let closed = false;
  let lastTick = 0;
  let beaconAt = 0;
  /** 마지막으로 누군가와 이야기할 수 있었던 때 */
  let reachedAt = 0;
  let listening = 0;
  let askedAt = 0;
  let announcing = 0;
  let announceAt = Infinity;
  let clock = 0;
  let dialing = 0;
  const dialQueue: (() => void)[] = [];
  let signaling = 0;
  let signalAt = 0;
  let signals: [string, Signal][] = [];
  const offs: (() => void)[] = [];

  const self = (): Placed => ({ id, rank, t: turn });
  const age = (): number => (turn > 0 ? Math.floor((Date.now() - turnAt) / 1000) : 0);
  const online = (): boolean => relays.some(({ serial }) => serial > 0);
  const direct = (peer: string): boolean => pairs.get(peer)?.open === true;
  const relayed = (): string[] => peers.filter((peer) => !direct(peer));

  // ───── 서버로 보내기 ─────

  const post = (index: number, content: Omit<Envelope, 'f'>, skippable = false) => relays[index].post({ f: id, ...content } satisfies Envelope, skippable);

  const announce = (ask = false) => {
    clearTimeout(announcing);
    announceAt = Infinity;
    const busy = !inside || relayed().length > 0 || [...people.values()].some((person) => !person.in);
    beaconAt = Date.now() + (busy ? BEACON_MS.relayed : BEACON_MS.direct) * (0.9 + Math.random() * 0.2);
    const h: Presence = { key: who.key, rank, t: turn, age: age(), in: inside, on: relays.map(({ serial }) => serial), r: inside && relayed().length > 0, w: peers };
    relays.forEach((_, index) => post(index, ask ? { h, q: true } : { h }));
  };

  /** 여러 사람이 물어봐도 한 번만 대답한다. */
  const announceSoon = (wait: number) => {
    const at = Date.now() + wait;
    if (at >= announceAt) return;
    announceAt = at;
    clearTimeout(announcing);
    announcing = Number(setTimeout(announce, wait));
  };

  /** 받는 사람들이 듣고 있는 서버로만 보낸다. 한 서버에 모두 있으면 한 번이면 된다. */
  const route = (to: readonly string[]): Set<number> => {
    const chosen = new Set<number>();
    for (const peer of to) {
      const on = people.get(peer)?.on ?? [];
      const index = relays.findIndex(({ serial }, i) => serial > 0 && on[i] > 0);
      if (index >= 0) chosen.add(index);
      else relays.forEach((_, i) => chosen.add(i));
    }
    return chosen;
  };

  const signal = (peer: string, content: Signal) => {
    signals.push([peer, content]);
    signaling ||= Number(
      setTimeout(
        () => {
          signaling = 0;
          signalAt = Date.now();
          const batch = signals;
          signals = [];
          const paths = new Map<number, [string, Signal][]>();
          for (const item of batch) for (const index of route([item[0]])) paths.set(index, [...(paths.get(index) ?? []), item]);
          for (const [index, s] of paths) post(index, { s });
        },
        Math.max(30, signalAt + SIGNAL_GAP_MS - Date.now()),
      ),
    );
  };

  const dialNext = () => {
    dialing = 0;
    const next = dialQueue.shift();
    if (!next) return;
    next();
    dialing = Number(setTimeout(dialNext, DIAL_GAP_MS));
  };
  const queue = (dial: () => void) => {
    dialQueue.push(dial);
    if (!dialing) dialNext();
  };

  // ───── 위치 보내기 ─────

  const makeNearby = (): { pacer: Pacer; stop: () => void } => {
    let trailing = 0;
    const pacer = new Pacer(
      () => DIRECT_GAP_MS,
      (batch) => {
        const data = JSON.stringify({ m: batch });
        for (const pair of pairs.values()) pair.hurry(data);
        // 빠른 길에서는 마지막 위치가 사라질 수 있다. 멈추면 확실한 길로 한 번 더 보낸다.
        clearTimeout(trailing);
        trailing = Number(
          setTimeout(() => {
            for (const pair of pairs.values()) pair.send(data);
          }, DIRECT_GAP_MS * 3),
        );
      },
    );
    return {
      pacer,
      stop() {
        pacer.stop();
        clearTimeout(trailing);
      },
    };
  };
  /** 마지막으로 보낸 위치들 */
  const recent = new Map<Stream['t'], { at: number; message: Stream }>();
  // 직접 가는 길은 넉넉하므로 자세와 차가 서로를 기다리지 않게 따로 보낸다.
  const nearby: Record<Stream['t'], ReturnType<typeof makeNearby>> = { pose: makeNearby(), car: makeNearby() };
  const afar = new Pacer(
    () => {
      const senders = [...people.values()].filter((person) => person.in && person.r).length + 1;
      return Math.max(RELAY_GAP_MS, (senders * 1000) / RELAY_ROOM_RATE);
    },
    (batch) => {
      for (const index of route(relayed())) post(index, { m: batch }, true);
    },
  );

  // ───── 방에 들어가고 나오기 ─────

  const report = () => {
    const next: RoomState = relays.length > 0 && relays.every(({ down }) => down) ? 'offline' : turn > 0 && !inside ? 'full' : 'searching';
    if (next === state) return;
    state = next;
    events.emit('state', next);
  };

  const part = (peer: string, bye = false) => {
    const pair = pairs.get(peer);
    pairs.delete(peer);
    pair?.close(bye);
    if (!peers.includes(peer)) return;
    peers = peers.filter((other) => other !== peer);
    events.emit('leave', peer);
  };

  const meet = (peer: string) => {
    peers = [...peers, peer];
    if (Peer) {
      pairs.set(
        peer,
        openPair({
          me: id,
          peer,
          Peer,
          queue,
          signal: (content) => signal(peer, content),
          onOpen: () => {
            if (relayed().length === 0) afar.stop();
          },
          onClose: () => {
            // 끊긴 것을 알아채기까지 보낸 것은 사라졌을 수 있다.
            if (peers.includes(peer) && !asleep) events.emit('resume', peer);
          },
          onData: (data) => {
            const person = people.get(peer);
            if (!person) return;
            person.heardAt = reachedAt = Date.now();
            if (data !== null) deliver(person, data as { n?: unknown; m?: unknown });
          },
          onBye: () => farewell(peer, people.get(peer)?.on ?? []),
        }),
      );
    }
    events.emit('join', peer);
  };

  const patience = (person: Person): number => {
    if (person.on.every((serial) => serial === 0)) return SHAKY_MS;
    const returned = [...people.values()].some((other) => other !== person && other.key === person.key && other.heardAt > person.heardAt);
    return returned ? GHOST_MS : LOST_MS;
  };

  /** 들은 것을 바탕으로 누가 방 안에 있는지 다시 정한다. */
  const review = () => {
    if (asleep || closed) return;
    const now = Date.now();
    for (const person of people.values()) if (now - person.heardAt > patience(person)) people.delete(person.id);
    const present = [...people.values()];
    const ahead = present.filter((person) => person.t > 0 && before(person, self()));
    if (inside) {
      // 마지막 자리에 두 사람이 한꺼번에 들어왔으면 순서가 뒤인 한 사람만 물러난다.
      if (ahead.filter((person) => person.in).length >= FAMILY_LIMIT) {
        inside = false;
        announceSoon(0);
      }
    } else if (turn > 0 && online()) {
      const taken = new Set(present.filter((person) => person.in).flatMap((person) => [person.id, ...person.sees]));
      for (const person of ahead) taken.add(person.id);
      for (const left of [id, ...gone.keys()]) taken.delete(left);
      if (taken.size < FAMILY_LIMIT) {
        inside = true;
        announce();
      }
    }
    const order: Placed[] = inside ? [self(), ...present.filter((person) => person.in && person.t > 0)] : [];
    const next = order.sort((a, b) => (before(a, b) ? -1 : 1)).slice(0, FAMILY_LIMIT).map((person) => person.id);
    const left = peers.filter((peer) => !next.includes(peer));
    for (const peer of left) part(peer);
    // 밖에서 기다리는 사람이 바로 들어올 수 있게 알려 준다.
    if (left.length > 0 && present.some((person) => person.t > 0 && !person.in)) announceSoon(30);
    report();
    for (const peer of next) if (peer !== id && !peers.includes(peer)) meet(peer);
  };

  /** 지금까지 들은 사람들의 뒤에 선다. 같은 순번을 받은 사람들끼리는 난수로 순서를 정한다. */
  const takeTurn = () => {
    turn = 1 + Math.max(0, ...[...people.values()].map((person) => person.t));
    turnAt = Date.now();
    rank = Math.round(((who.creator ? 1 : 0) + 0.5 - Math.min(turn, 40000) * 1e-5 + Math.random() * 9e-6) * 1e8) / 1e8;
  };

  const settle = () => {
    listening = 0;
    const alone = ![...people.values()].some((person) => person.in);
    if (alone && Date.now() - askedAt < PATIENT_LISTEN_MS && relays.some(({ serial, down }) => serial === 0 && !down)) {
      listening = Number(setTimeout(settle, LISTEN_MS / 4));
      return;
    }
    // 물어보는 사이에 서버가 끊겼으면 다시 이어진 뒤에 새로 묻는다.
    if (!online()) return;
    takeTurn();
    review();
    if (!inside) announce();
  };

  /** 처음부터 다시 들어간다. 다른 사람들이 이미 나를 나간 것으로 보았을 때이다. 오래 멈춰 있었으면 접속도 새로 한다. */
  const restart = (renew: boolean) => {
    clearTimeout(listening);
    listening = 0;
    turn = 0;
    inside = false;
    people.clear();
    for (const peer of [...peers]) part(peer);
    lastTick = reachedAt = Date.now();
    if (renew) for (const relay of relays) relay.renew();
    ask();
  };

  const ask = () => {
    if (!online()) return;
    announce(true);
    if (turn > 0 || listening) return;
    askedAt = Date.now();
    listening = Number(setTimeout(settle, Math.min(PATIENT_LISTEN_MS, Math.max(LISTEN_MS, 400 + 2.5 * Math.max(...relays.map(({ lag }) => lag))))));
  };

  const onUp = () => {
    const now = Date.now();
    if (turn > 0 && now - reachedAt > LOST_MS) restart(false);
    else ask();
    reachedAt = now;
    report();
    // 끊겨 있던 동안 빠진 말이 있을 수 있다. 직접 이어진 것은 나만의 생각일 수 있으므로 모두와 다시 인사한다.
    for (const peer of peers) events.emit('resume', peer);
  };

  const onDown = () => {
    if (asleep) return;
    // 남은 서버로 보내 달라고 바로 알린다.
    if (online()) announceSoon(0);
    report();
  };

  // ───── 받기 ─────

  function farewell(peer: string, serials: readonly number[]) {
    const known = gone.get(peer);
    gone.delete(peer);
    gone.set(peer, new Set([...(known ?? []), ...serials]));
    if (gone.size > CROWD) for (const oldest of gone.keys()) if (gone.size > CROWD) gone.delete(oldest);
    people.delete(peer);
    part(peer);
    review();
  }

  const deliver = (person: Person, { n, m }: { n?: unknown; m?: unknown }) => {
    if (!Array.isArray(m) || m.length > 4 || !peers.includes(person.id)) return;
    const fresh = isCount(n, 2 ** 40) && !person.seen.has(n);
    if (fresh) person.seen.add(n);
    if (person.seen.size > REMEMBER) for (const old of person.seen) if (person.seen.size > REMEMBER / 2) person.seen.delete(old);
    for (const message of m) {
      if (!isMessage(message)) continue;
      if (isStream(message)) {
        // 순서가 뒤바뀌었거나 두 길로 온 위치는 버린다.
        if (message.d[0] <= person.latest[message.t]) continue;
        person.latest[message.t] = message.d[0];
      } else if (!fresh) continue;
      events.emit('message', { from: person.id, message });
    }
  };

  const onPresence = (from: string, { w, ...news }: Presence, asked: boolean) => {
    const left = gone.get(from);
    if (left) {
      if (news.on.some((serial) => left.has(serial))) return;
      gone.delete(from);
    }
    let person = people.get(from);
    if (!person) {
      if (people.size >= CROWD) return;
      person = { ...news, id: from, sees: w, heardAt: 0, seen: new Set(), latest: { pose: -1, car: -1 } };
      people.set(from, person);
    }
    Object.assign(person, news, { sees: w, heardAt: Date.now() });
    if (asked) announceSoon(30 + Math.random() * 170);
    // 대답이 늦게 와서 내가 먼저인 줄 알았다. 더 오래 있던 사람의 뒤로 가야 방장과 하늘의 시간이 새로 온 나를 따르지 않는다.
    if (turn > 0 && person.t > 0 && before(self(), person) && person.age > age() + AGE_SLACK) {
      takeTurn();
      announce();
      for (const peer of peers) events.emit('resume', peer);
    }
    review();
  };

  const onEnvelope = (index: number, content: unknown) => {
    if (!isEnvelope(content)) return;
    // 서버가 되돌려준 내 것도 접속이 살아 있다는 증거이다.
    reachedAt = Date.now();
    if (content.f === id) return;
    const { f: from, h, q, n, m, to, s, bye, c } = content;
    const person = people.get(from);
    if (bye) {
      if (!isCount(c, 1e9)) return;
      if (bye === 'closed') farewell(from, [c]);
      else if (person && person.on[index] === c) {
        person.on[index] = 0;
        review();
      }
      return;
    }
    if (isPresence(h)) onPresence(from, h, q === true);
    if (!person) return;
    if (m && (!Array.isArray(to) || to.includes(id))) {
      person.heardAt = Date.now();
      // 직접 이어진 사람의 위치는 더 빠른 길로 이미 받았다.
      if (n !== undefined || !direct(from)) deliver(person, { n, m });
    }
    if (Array.isArray(s)) {
      for (const item of s) if (Array.isArray(item) && item[0] === id && isSignal(item[1])) pairs.get(from)?.receive(item[1]);
    }
  };

  // ───── 창의 상태 ─────

  const sleep = () => {
    if (asleep) return;
    asleep = true;
    sleptAt = Date.now();
    for (const relay of relays) relay.sleep();
    clearTimeout(listening);
    clearTimeout(announcing);
    listening = 0;
    announceAt = Infinity;
    turn = 0;
    inside = false;
    nearby.pose.stop();
    nearby.car.stop();
    afar.stop();
    people.clear();
    for (const peer of [...peers]) part(peer, true);
  };

  const wake = () => {
    if (closed) return;
    const slept = Date.now() - lastTick;
    lastTick = Date.now();
    if (asleep) {
      asleep = false;
      for (const relay of relays) relay.wake();
      return;
    }
    if (slept > LOST_MS) restart(true);
    else for (const relay of relays) relay.probe();
  };

  const tick = () => {
    const now = Date.now();
    const slept = now - lastTick;
    lastTick = now;
    if (asleep) {
      // 창이 닫히는 줄 알았는데 그대로 보고 있으면 다시 들어간다.
      if (!page.hidden && now - sleptAt > SHAKY_MS) wake();
      return;
    }
    if (slept > LOST_MS) {
      // 숨은 창의 타이머는 1분에 한 번만 돌기도 한다. 그때마다 들어왔다 나가지 않도록, 다시 볼 때까지 나가 있는다.
      if (page.hidden) {
        sleep();
        return;
      }
      restart(true);
    }
    for (const relay of relays) relay.watch(now);
    for (const pair of [...pairs.values()]) pair.watch(now);
    if (now >= beaconAt) announce();
    review();
  };

  return {
    id,
    events,
    get rank() {
      return rank;
    },
    open(next) {
      who = next;
      lastTick = reachedAt = Date.now();
      const seal = Seal.create(roomName(invite), invite.secret);
      relays = urls.map((url, index) =>
        openRelay({
          url,
          id,
          seal,
          Socket,
          nextSerial: () => ++serials,
          lastWords: (serial, bye) => ({ f: id, bye, c: serial }) satisfies Envelope,
          onUp,
          onDown,
          onMessage: (content) => onEnvelope(index, content),
        }),
      );
      clock = Number(setInterval(tick, TICK_MS));
      offs.push(
        page.on('pagehide', sleep),
        page.on('freeze', sleep),
        page.on('pageshow', wake),
        page.on('visibilitychange', () => {
          if (!page.hidden) wake();
        }),
        page.on('online', wake),
      );
    },
    rename(key) {
      who = { ...who, key };
      announceSoon(0);
    },
    earlier(peer) {
      const person = people.get(peer);
      if (!person) return false;
      const older = person.age + (Date.now() - person.heardAt) / 1000 - age();
      return Math.abs(older) > AGE_SLACK ? older > 0 : before(person, self());
    },
    send(message, to = peers) {
      if (isStream(message)) {
        recent.set(message.t, { at: Date.now(), message });
        if (peers.length === 0) return;
        if ([...pairs.values()].some(({ open }) => open)) nearby[message.t].pacer.push(message);
        if (relayed().length > 0) afar.push(message);
        return;
      }
      // 인사할 때 내가 서 있는 자리도 알려서, 새로 온 사람이 나를 바로 볼 수 있게 한다.
      const where = message.t === 'hello' ? [...recent.values()].filter(({ at }) => Date.now() - at < RECENT_MS).map((last) => last.message) : [];
      const content = { n: ++count, m: [message, ...where] };
      const data = JSON.stringify(content);
      const rest = to.filter((peer) => !pairs.get(peer)?.send(data));
      if (rest.length === 0) return;
      for (const index of route(rest)) post(index, to === peers ? content : { ...content, to: rest });
    },
    close() {
      sleep();
      closed = true;
      clearInterval(clock);
      clearTimeout(signaling);
      clearTimeout(dialing);
      for (const off of offs) off();
    },
  };
}
