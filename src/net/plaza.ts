import { currentMap } from '../world/map-choice';
import { FAMILY_LIMIT, figureIds } from '../player/family';
import { RELAYS } from './link';
import { Seal } from './mqtt';
import { browserPage, type Page } from './page';
import { newId } from './person';
import { openRelay, type Relay } from './relay';
import { isCount, isId, isObject } from './validate';

/**
 * 새해 카운트다운 행사의 광장. 방은 여덟 명까지이지만 광장에는 모든 방의 사람이 모인다.
 * 주고받는 것은 고른 모습과 색, 몸짓뿐이다. 이름과 방의 번호는 보내지 않는다.
 */
export interface Guest {
  id: string;
  /** 같은 방의 사람은 이미 가족으로 보이므로 방의 표시로 가려낸다. */
  room: string;
  /** figureIds의 번호 */
  figure: number;
  tint: number;
}

export interface PlazaEvents {
  onCome(guest: Guest): void;
  onLeave(id: string): void;
  onGesture(id: string, gesture: number): void;
}

/** 사람이 많아질수록 드물게 알려서, 한 사람이 받는 말의 수가 늘지 않게 한다(초). */
const EVERY = { least: 4, most: 20, crowd: 12 } as const;
/** 기억하는 사람의 수. 넘치면 새로 온 사람을 세지 않는다. */
const MOST = 600;
const GESTURES = 16;
const TICK_MS = 1000;
/** 몸짓은 이보다 자주 보내지 않는다(ms). */
const GESTURE_GAP = 1500;

interface Word {
  f: string;
  k: string;
  g: number;
  t: number;
  /** 보낸 순서. 두 서버로 온 같은 말을 한 번만 듣는다. */
  n: number;
  a?: number;
  bye?: 1;
}

const isWord = (value: unknown): value is Word =>
  isObject(value) && isId(value.f) && isId(value.k) && isCount(value.g, figureIds.length - 1) && isCount(value.t, FAMILY_LIMIT - 1) && isCount(value.n, 2 ** 40) && (value.a === undefined || isCount(value.a, GESTURES));

export interface PlazaOptions {
  urls: readonly string[];
  Socket: typeof WebSocket;
  page: Page;
}

export interface Plaza {
  readonly id: string;
  /** 다른 방에서 온 사람의 수 */
  readonly count: number;
  dress(figure: number, tint: number): void;
  gesture(kind: number): void;
  close(): void;
}

/** 방의 이름에서 만든 표시. 표시만 보고 방을 알아낼 수는 없다. */
export async function roomMark(name: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`plaza:${name}:${currentMap()}`));
  return [...new Uint8Array(digest)].slice(0, 5).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** name이 같으면 같은 광장이다. */
export function openPlaza(name: string, me: Omit<Guest, 'id'>, events: PlazaEvents, options: Partial<PlazaOptions> = {}): Plaza {
  const { urls = RELAYS, Socket = WebSocket, page = browserPage } = options;
  const id = newId();
  const guests = new Map<string, Guest & { heardAt: number; n: number }>();
  let { figure, tint } = me;
  let count = 0;
  let serials = 0;
  let toldAt = -Infinity;
  let gestureAt = -Infinity;
  let closed = false;

  const word = (extra: Partial<Word> = {}): Word => ({ f: id, k: me.room, g: figure, t: tint, n: ++count, ...extra });
  const every = (): number => Math.max(EVERY.least, Math.min(EVERY.most, guests.size / EVERY.crowd)) * 1000;
  const tell = (extra?: Partial<Word>) => {
    toldAt = Date.now() + Math.random() * 600;
    const said = word(extra);
    for (const relay of relays) relay.post(said);
  };
  const forget = (guest: string) => {
    if (guests.delete(guest)) events.onLeave(guest);
  };

  const hear = (content: unknown) => {
    if (!isWord(content) || content.f === id || content.k === me.room || closed) return;
    const { f, k, g, t, n, a, bye } = content;
    const known = guests.get(f);
    if (known && n <= known.n) return;
    if (bye) {
      forget(f);
      return;
    }
    const now = Date.now();
    if (!known) {
      if (guests.size >= MOST) return;
      const guest = { id: f, room: k, figure: g, tint: t, heardAt: now, n };
      guests.set(f, guest);
      events.onCome(guest);
      // 새로 온 사람에게 내가 있다고 일찍 알린다.
      toldAt = Math.min(toldAt, now - every() + 300 + Math.random() * 1500);
    } else Object.assign(known, { figure: g, tint: t, heardAt: now, n });
    if (a !== undefined) events.onGesture(f, a);
  };

  const seal = Seal.create(name, 'everyone');
  const relays: Relay[] = urls.map((url) =>
    openRelay({
      url,
      id: newId(),
      seal,
      Socket,
      nextSerial: () => ++serials,
      // 끊긴 것은 잠깐일 수 있으므로 창을 닫을 때만 작별한다.
      lastWords: (_, on) => (on === 'closed' ? { ...word(), n: 2 ** 40, bye: 1 } : null),
      onUp: () => tell(),
      onDown: () => {},
      onMessage: hear,
    }),
  );

  const timer = setInterval(() => {
    const now = Date.now();
    for (const relay of relays) relay.watch(now);
    if (now - toldAt > every() && !page.hidden) tell();
    for (const { id: guest, heardAt } of guests.values()) if (now - heardAt > every() * 3 + 6000) forget(guest);
  }, TICK_MS);
  const offs = [page.on('pagehide', () => relays.forEach((relay) => relay.sleep())), page.on('pageshow', () => relays.forEach((relay) => relay.wake()))];

  return {
    id,
    get count() {
      return guests.size;
    },
    dress(nextFigure, nextTint) {
      if (nextFigure === figure && nextTint === tint) return;
      figure = nextFigure;
      tint = nextTint;
      tell();
    },
    gesture(kind) {
      const now = Date.now();
      if (now - gestureAt < GESTURE_GAP) return;
      gestureAt = now;
      tell({ a: kind });
    },
    close() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      for (const off of offs) off();
      for (const relay of relays) relay.sleep();
      guests.clear();
    },
  };
}
