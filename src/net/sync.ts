import { Emitter } from '../core/emitter';
import type { Peer, SyncApi, SyncEvents } from './contract';
import type { CarData, ClockData, GameEvent, Letter, LinkStatus, Message, PoseData, Profile, Shared } from './messages';
import { newId, personKey } from './person';
import { changeShared, countOf, letterId, mailMark, mergeLetters, mergeShared, newShared, sameShared } from './shared';
import { assignNames, assignTints, nearestTint } from './tints';
import type { RoomState, Transport } from './transport';
import { isClock, isCount, isId, isLetter, isMessage, isObject, isShared, LETTER_LIMIT, LETTERS_KEPT, NAME_LIMIT } from './validate';

export type { Peer, SyncEvents } from './contract';

interface Saved {
  version: number;
  shared: Shared;
  /** 받은 편지와 내가 쓴 편지 */
  letters: Letter[];
  /** 읽은 편지의 번호 */
  read: string[];
}

/** 방에 있는 다른 사람. claim은 그 사람이 알려 온 색과 이름이고, 겹치면 profile과 잠깐 다를 수 있다. */
interface Known {
  readonly peer: Peer;
  claim: { tint: number; name: string };
  /** 그 사람이 이미 가지고 있는 편지 */
  letters: Set<string>;
}

/** 먼저 와 있던 사람은 조금 기다렸다가 인사한다. 새로 온 사람의 인사를 먼저 받으면 그 사람에게 없는 편지만 보낼 수 있다. */
const GREET_MS = { newcomer: 40, resident: 160 };
/** 인사를 보냈는데 이만큼 답이 없으면 다시 부탁한다. */
const NUDGE_MS = 2500;
/** 새로 들어와서 모두의 인사를 기다리는 시간 */
const MEETING_MS = 1500;
/** 방장은 이만큼마다 함께 쓰는 상태를 다시 보낸다. 중간에 사라진 메시지가 있어도 결국 같아진다. */
const PULSE_MS = 20000;
/** 방금 바뀐 것은 아직 가는 중일 수 있으므로, 조용해진 다음에만 빠진 것을 알려 준다. */
const SETTLED_MS = 3000;
/** 짧은 사이에 여러 번 바뀐 상태는 묶어서 보낸다. */
const BUNDLE_MS = 150;

/**
 * 가족이 함께 보는 상태를 맞춘다. 함께 쓰는 상태와 편지는 어떤 순서로 합쳐도 결과가 같아서, 누구에게서 먼저 듣든 모두 같아진다.
 */
export class Sync implements SyncApi {
  readonly events = new Emitter<SyncEvents>();
  readonly id: string;
  me: Profile;
  /** 인사할 때 함께 보낼 하늘의 시간. 시계가 채워 넣는다. */
  readClock: () => ClockData = () => [0, 0, 0];

  private readonly storageKey: string;
  private readonly known = new Map<string, Known>();
  /** peers와 같은 순서의 배열. 바뀔 때만 새로 만든다. */
  private line: Peer[] = [];
  private room: RoomState = 'searching';
  private reported: LinkStatus = 'searching';
  private leader: string;
  private saved: Saved;
  /** 인사해야 할 사람들. true이면 그 사람의 인사도 다시 받아야 한다. */
  private readonly owed = new Map<string, boolean>();
  private greetAt = Infinity;
  private greeting = 0;
  /** 인사를 기다리는 사람들과 다시 부탁할 때 */
  private readonly awaited = new Map<string, number>();
  private meetingUntil = 0;
  private pulseAt = 0;
  /** 상태와 편지가 마지막으로 바뀐 때 */
  private changedAt = 0;
  private mailedAt = 0;
  private sharing = 0;
  private readonly timer: number;

  /**
   * creator는 이 방을 만든 사람인지 여부이다. 그 사람이 있는 동안에는 방장이 된다.
   * me.key가 없으면 이 브라우저에 저장해 둔 번호를 쓴다.
   */
  constructor(
    private readonly transport: Transport,
    room: string,
    creator: boolean,
    me: Omit<Profile, 'key'> & { key?: string },
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
  ) {
    this.id = transport.id;
    this.leader = this.id;
    this.me = { ...me, name: me.name.slice(0, NAME_LIMIT * 2), key: me.key || personKey(storage) };
    this.storageKey = `vnyf:${room}`;
    this.saved = this.load();
    transport.events.on('state', (state) => {
      this.room = state;
      this.report();
    });
    transport.events.on('join', (id) => {
      if (transport.earlier(id)) this.meetingUntil = Date.now() + MEETING_MS;
      this.awaited.set(id, Date.now() + NUDGE_MS);
      this.greet(id, false, transport.earlier(id) ? GREET_MS.newcomer : GREET_MS.resident);
    });
    transport.events.on('resume', (id) => {
      this.greet(id, true, GREET_MS.newcomer);
      this.elect();
    });
    transport.events.on('leave', (id) => this.onLeave(id));
    transport.events.on('message', ({ from, message }) => this.onMessage(from, message));
    this.timer = Number(setInterval(() => this.tend(), 1000));
    transport.open({ key: this.me.key, creator });
  }

  get status(): LinkStatus {
    return this.known.size > 0 ? 'connected' : this.room;
  }

  get peers(): readonly Peer[] {
    return this.line;
  }

  peer(id: string): Peer | null {
    return this.known.get(id)?.peer ?? null;
  }

  get host(): boolean {
    return this.leader === this.id;
  }

  get shared(): Shared {
    return this.saved.shared;
  }

  get letters(): readonly Letter[] {
    return this.saved.letters;
  }

  /** 다른 사람이 보낸 편지 가운데 아직 읽지 않은 첫 번째의 순서. 모두 읽었으면 -1이다. */
  get firstUnread(): number {
    return this.saved.letters.findIndex((letter) => letter.key !== this.me.key && !this.saved.read.includes(letterId(letter)));
  }

  markRead(letter: Letter): void {
    const id = letterId(letter);
    if (this.saved.read.includes(id)) return;
    this.saved.read = [...this.saved.read, id].slice(-LETTERS_KEPT * 2);
    this.save();
  }

  writeLetter(text: string): void {
    const { key, name, tint } = this.me;
    const last = this.saved.letters.findLast((letter) => letter.key === key);
    const letter = { text: text.slice(0, LETTER_LIMIT), at: Math.max(Date.now(), (last?.at ?? 0) + 1), key, name, tint };
    this.saved.letters = mergeLetters(this.saved.letters, [letter]);
    this.mailedAt = Date.now();
    this.save();
    this.send({ t: 'letter', letter });
  }

  /** 고른 색을 다른 사람이 이미 쓰고 있으면 가장 가까운 빈 색으로 바꾼다. */
  setProfile(change: Partial<Profile>): void {
    const wanted = change.tint ?? this.me.tint;
    const tint = wanted === this.me.tint ? wanted : nearestTint(wanted, this.line.map(({ profile }) => profile.tint));
    this.me = { ...this.me, ...change, tint };
    this.me.name = this.me.name.slice(0, NAME_LIMIT * 2);
    this.send({ t: 'profile', profile: this.me });
    if (tint !== wanted) this.events.emit('me', this.me);
  }

  /** 늘어나기만 하는 값은 줄일 수 없다. 돌탑은 round를, 윷놀이는 step을 올려서 새로 시작한다. */
  update(change: Partial<Shared>): void {
    const next = changeShared(this.saved.shared, change);
    if (!isShared(next)) {
      // 이런 상태를 퍼뜨리면 다른 화면이 내 인사까지 받지 않는다.
      console.error('저장할 수 없는 상태입니다', change);
      return;
    }
    this.saved.version += 1;
    this.saved.shared = next;
    this.changedAt = Date.now();
    this.save();
    this.shareState();
    this.events.emit('shared', this.saved.shared);
  }

  count(field: 'strokes' | 'bowls'): void {
    const { key } = this.me;
    const counts = this.saved.shared[field];
    this.update({ [field]: { ...counts, [key]: countOf(counts, key) + 1 } });
  }

  sendPose(pose: PoseData): void {
    this.send({ t: 'pose', d: pose });
  }

  sendCar(car: CarData): void {
    this.send({ t: 'car', d: car });
  }

  sendClock(clock: ClockData): void {
    this.send({ t: 'clock', d: clock });
  }

  sendEvent(event: GameEvent): void {
    this.send({ t: 'event', event });
  }

  close(): void {
    clearInterval(this.timer);
    clearTimeout(this.greeting);
    clearTimeout(this.sharing);
    this.transport.close();
  }

  private send(message: Message, to?: string[]): void {
    // 받는 쪽은 모양이 틀린 메시지를 조용히 버린다. 만드는 동안에는 보내는 쪽에서 바로 알 수 있게 한다.
    if (import.meta.env.DEV && !isMessage(message)) console.error('모양이 틀린 메시지입니다', JSON.stringify(message));
    this.transport.send(message, to);
  }

  private report(): void {
    const { status } = this;
    if (status === this.reported) return;
    this.reported = status;
    this.events.emit('status', status);
  }

  // ───── 인사 ─────

  private greet(id: string, again: boolean, wait: number): void {
    this.owed.set(id, again || (this.owed.get(id) ?? false));
    const at = Date.now() + wait;
    if (at >= this.greetAt) return;
    this.greetAt = at;
    clearTimeout(this.greeting);
    this.greeting = Number(setTimeout(() => this.sendHello(), wait));
  }

  private sendHello(): void {
    this.greetAt = Infinity;
    const to = [...this.owed.keys()];
    const again = [...this.owed.values()].includes(true);
    this.owed.clear();
    if (to.length === 0) return;
    const { letters, version, shared } = this.saved;
    const has = to.map((id) => this.known.get(id)?.letters);
    const missing = letters.filter((letter) => has.some((ids) => !ids?.has(letterId(letter))));
    const clock = this.readClock();
    this.send(
      {
        t: 'hello',
        id: this.id,
        rank: this.transport.rank,
        profile: this.me,
        letters: missing,
        version,
        shared,
        clock: isClock(clock) ? clock : [0, 0, -2],
        ...(again && { again: true as const }),
      },
      to,
    );
  }

  private tend(): void {
    const now = Date.now();
    for (const [id, at] of this.awaited) {
      if (now < at) continue;
      this.awaited.set(id, now + NUDGE_MS);
      this.greet(id, true, 0);
    }
    this.dress();
    if (this.host && this.known.size > 0 && now - this.pulseAt > PULSE_MS) this.shareState();
  }

  private shareState(): void {
    if (this.sharing) return;
    const wait = this.pulseAt + BUNDLE_MS - Date.now();
    if (wait > 0) {
      this.sharing = Number(
        setTimeout(() => {
          this.sharing = 0;
          this.shareState();
        }, wait),
      );
      return;
    }
    this.pulseAt = Date.now();
    const { version, shared, letters } = this.saved;
    this.send({ t: 'shared', version, shared, mail: mailMark(letters) });
  }

  private onLeave(id: string): void {
    this.awaited.delete(id);
    this.owed.delete(id);
    const gone = this.known.get(id);
    if (!gone) return;
    this.known.delete(id);
    this.line = this.line.filter((peer) => peer !== gone.peer);
    this.events.emit('leave', gone.peer);
    this.elect();
    this.report();
  }

  // ───── 받은 메시지 ─────

  private onMessage(from: string, message: Message): void {
    if (message.t === 'hello') {
      if (message.id === from) this.receiveHello(message);
      return;
    }
    const known = this.known.get(from);
    // 상태와 편지는 누가 언제 보냈든 합치면 되므로, 인사보다 먼저 와도 버리지 않는다.
    if (message.t === 'letter') {
      known?.letters.add(letterId(message.letter));
      this.receiveLetters([message.letter]);
      return;
    }
    if (message.t === 'shared') {
      this.receiveShared(message.version, message.shared, true);
      const quiet = Date.now() - this.mailedAt > SETTLED_MS;
      if (known && quiet && message.mail !== undefined && message.mail !== mailMark(this.saved.letters)) {
        this.mailedAt = Date.now();
        this.greet(from, true, GREET_MS.resident);
      }
      return;
    }
    if (!known) return;
    const { peer } = known;
    switch (message.t) {
      case 'profile':
        this.receiveProfile(known, message.profile);
        break;
      case 'pose':
        this.events.emit('pose', { from: peer, pose: message.d });
        break;
      case 'car':
        this.events.emit('car', { from: peer, car: message.d });
        break;
      case 'clock':
        this.events.emit('clock', message.d);
        break;
      case 'event':
        this.events.emit('event', { from: peer, event: message.event });
        break;
    }
  }

  private receiveHello({ id, rank, profile, letters, version, shared, clock, again }: Extract<Message, { t: 'hello' }>): void {
    this.awaited.delete(id);
    if (again) this.greet(id, false, GREET_MS.newcomer);
    // 방금 들어온 사람의 시계는 아직 이 방의 시간이 아니다. 먼저 와 있던 사람의 시간만 따른다.
    if (this.transport.earlier(id)) this.events.emit('clock', clock);
    this.receiveShared(version, shared);
    const known = this.known.get(id);
    if (known) {
      // 늦게 순번을 고친 사람은 rank도 바뀐다.
      Object.assign(known.peer, { rank });
      this.lineUp(this.line);
      this.receiveProfile(known, profile);
      this.elect();
    } else this.welcome({ id, rank, profile });
    for (const letter of letters) this.known.get(id)?.letters.add(letterId(letter));
    this.receiveLetters(letters);
  }

  private welcome(peer: Peer): void {
    this.known.set(peer.id, { peer, claim: { tint: peer.profile.tint, name: peer.profile.name }, letters: new Set() });
    this.lineUp([...this.line, peer]);
    this.partKeys(peer);
    this.dress(peer);
    this.events.emit('join', peer);
    this.elect();
    this.report();
  }

  /** rank는 들어온 순서대로 작아진다. 어느 화면에서나 가족이 같은 차례로 보인다. */
  private lineUp(peers: readonly Peer[]): void {
    this.line = [...peers].sort((a, b) => b.rank - a.rank);
  }

  private receiveProfile(known: Known, profile: Profile): void {
    const { peer } = known;
    const before = peer.profile;
    known.claim = { tint: profile.tint, name: profile.name };
    // 색과 이름은 dress가 정한다.
    peer.profile = { ...profile, tint: before.tint, name: before.name };
    this.partKeys(peer);
    const changed = JSON.stringify(peer.profile) !== JSON.stringify(before);
    if (!this.dress().has(peer) && changed) this.events.emit('profile', peer);
  }

  /** 한 브라우저에서 창을 두 개 열면 번호가 같다. 숫자가 섞이지 않도록 순서가 뒤인 창이 새 번호를 쓴다. */
  private partKeys(peer: Peer): void {
    if (peer.profile.key !== this.me.key || this.outranks(peer)) return;
    this.me = { ...this.me, key: newId() };
    this.transport.rename(this.me.key);
    this.send({ t: 'profile', profile: this.me });
  }

  private outranks(peer: Peer): boolean {
    const { rank } = this.transport;
    return rank > peer.rank || (rank === peer.rank && this.id < peer.id);
  }

  /** 겹친 색과 이름을 나누고, 바뀌어서 알린 사람들을 돌려준다. 아직 소개하지 않은 newcomer는 알리지 않는다. */
  private dress(newcomer?: Peer): Set<Peer> {
    const { id, me } = this;
    const { rank } = this.transport;
    const people = [{ id, rank, key: me.key, tint: me.tint, name: me.name }, ...[...this.known.values()].map(({ peer, claim }) => ({ id: peer.id, rank: peer.rank, key: peer.profile.key, ...claim }))];
    const tints = assignTints(people);
    const names = assignNames(people);
    const told = new Set<Peer>();
    for (const peer of this.line) {
      const tint = tints.get(peer.id) ?? peer.profile.tint;
      const name = names.get(peer.id) ?? peer.profile.name;
      if (tint === peer.profile.tint && name === peer.profile.name) continue;
      peer.profile = { ...peer.profile, tint, name };
      if (peer !== newcomer) told.add(peer);
    }
    const mine = { tint: tints.get(id) ?? me.tint, name: names.get(id) ?? me.name };
    // 막 들어왔을 때는 모두의 색과 이름을 들은 다음에 한 번만 바꾼다.
    if ((mine.tint !== me.tint || mine.name !== me.name) && !(this.awaited.size > 0 && Date.now() < this.meetingUntil)) {
      this.me = { ...this.me, ...mine };
      this.send({ t: 'profile', profile: this.me });
      this.events.emit('me', this.me);
    }
    for (const peer of told) this.events.emit('profile', peer);
    return told;
  }

  private elect(): void {
    let leader = this.id;
    let best: Peer | null = null;
    for (const peer of this.line) {
      if (this.outranks(peer) || (best && (best.rank > peer.rank || (best.rank === peer.rank && best.id < peer.id)))) continue;
      best = peer;
      leader = peer.id;
    }
    if (leader === this.leader) return;
    this.leader = leader;
    this.events.emit('host', this.host);
  }

  /** 이미 받은 편지는 건너뛴다. 여러 통이 한꺼번에 와도 한 번만 알린다. */
  private receiveLetters(letters: Letter[]): void {
    const had = new Set(this.saved.letters.map(letterId));
    const next = mergeLetters(this.saved.letters, letters);
    const fresh = next.filter((letter) => !had.has(letterId(letter)));
    if (fresh.length === 0) return;
    this.saved.letters = next;
    this.mailedAt = Date.now();
    this.save();
    if (fresh.some(({ key }) => key !== this.me.key)) this.events.emit('letters', undefined);
  }

  /** 상대가 모르는 것을 내가 알고 있으면 모두에게 다시 알려 준다. 인사할 때는 서로 보내므로 correct가 필요 없다. */
  private receiveShared(version: number, theirs: Shared, correct = false): void {
    const { shared } = this.saved;
    const merged = mergeShared(shared, theirs);
    const quiet = Date.now() - this.changedAt > SETTLED_MS;
    this.saved.version = Math.max(this.saved.version, version);
    if (!sameShared(merged, shared)) {
      this.saved.shared = merged;
      this.changedAt = Date.now();
      this.save();
      this.events.emit('shared', merged);
    }
    if (correct && quiet && !sameShared(merged, theirs)) {
      this.changedAt = Date.now();
      this.shareState();
    }
  }

  // ───── 저장 ─────

  private load(): Saved {
    const blank: Saved = { version: 0, shared: newShared(), letters: [], read: [] };
    try {
      const saved: unknown = JSON.parse(this.storage.getItem(this.storageKey) ?? '{}');
      if (!isObject(saved)) return blank;
      return {
        version: isCount(saved.version, 1e9) ? saved.version : 0,
        shared: isShared(saved.shared) ? mergeShared(saved.shared, saved.shared) : blank.shared,
        letters: Array.isArray(saved.letters) ? mergeLetters([], saved.letters.filter(isLetter)) : [],
        read: Array.isArray(saved.read) ? saved.read.filter((id): id is string => typeof id === 'string' && isId(id.replace(':', '-'))) : [],
      };
    } catch {
      return blank;
    }
  }

  private save(): void {
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.saved));
    } catch {
      // 비공개 모드에서는 저장하지 못할 수 있다. 접속해 있는 동안의 상태는 그대로 유지된다.
    }
  }
}
