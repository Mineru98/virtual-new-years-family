import { Emitter } from '../core/emitter';
import type { CarData, ClockData, GameEvent, Letter, LinkStatus, Message, PoseData, Profile, Shared, Who } from './messages';
import { mergeShared, newShared } from './shared';
import type { Transport } from './transport';
import { isLetter, isShared, LETTERS_KEPT } from './validate';

export interface SyncEvents {
  status: LinkStatus;
  partner: Profile | null;
  /** 내 캐릭터가 상대와 겹쳐서 바뀌었을 때 */
  me: Profile;
  /** 새 편지가 도착했을 때 */
  letters: void;
  shared: Shared;
  clock: ClockData;
  pose: PoseData;
  car: CarData;
  event: GameEvent;
}

interface Saved {
  version: number;
  shared: Shared;
  /** 받은 편지와 보낸 편지. 상대가 없을 때 쓴 편지는 다음에 만났을 때 전달된다. */
  inbox: Letter[];
  outbox: Letter[];
  /** 마지막으로 읽은 편지의 시각 */
  readAt: number;
}

const other = (who: Who): Who => (who === 'a' ? 'b' : 'a');

/**
 * 두 사람이 함께 보는 상태를 맞춘다.
 * 편지는 각자 자기 것만 보내고, 함께 쓰는 상태는 version이 큰 쪽을 따르되 늘어나기만 하는 값은 합친다.
 */
export class Sync {
  readonly events = new Emitter<SyncEvents>();
  status: LinkStatus = 'searching';
  partner: Profile | null = null;
  /** 인사할 때 함께 보낼 하늘의 시간. 시계가 채워 넣는다. */
  readClock: () => ClockData = () => [0, 0, 0];

  private readonly storageKey: string;
  private readonly id = crypto.randomUUID();
  private readonly rank: number;
  private partnerRank = -1;
  private saved: Saved;

  constructor(
    private readonly transport: Transport,
    room: string,
    invitedPartner: boolean,
    public me: Profile,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
  ) {
    // 보통은 초대한 쪽이 크다. 양쪽이 모두 초대한 사람으로 들어와도 난수로 순서가 정해진다.
    this.rank = (invitedPartner ? 1 : 0) + Math.random() * 0.5;
    this.storageKey = `sunrise:${room}`;
    this.saved = this.load();
    transport.events.on('status', (status) => this.onStatus(status));
    transport.events.on('message', (message) => this.onMessage(message));
  }

  /** 두 사람의 의견이 갈릴 때 내가 결정하는지 여부 */
  get host(): boolean {
    return this.rank > this.partnerRank;
  }

  get shared(): Shared {
    return this.saved.shared;
  }

  /** 받은 편지. 오래된 것부터 정렬되어 있다. */
  get letters(): readonly Letter[] {
    return this.saved.inbox;
  }

  /** 아직 읽지 않은 첫 번째 편지의 순서. 모두 읽었으면 -1이다. */
  get firstUnread(): number {
    return this.saved.inbox.findIndex(({ at }) => at > this.saved.readAt);
  }

  markRead(letter: Letter): void {
    if (letter.at <= this.saved.readAt) return;
    this.saved.readAt = letter.at;
    this.save();
  }

  setProfile(change: Partial<Profile>): void {
    this.me = { ...this.me, ...change };
    this.transport.send({ t: 'profile', profile: this.me });
  }

  writeLetter(text: string): void {
    const letter = { text, at: Date.now() };
    this.saved.outbox = [...this.saved.outbox, letter].slice(-LETTERS_KEPT);
    this.save();
    this.transport.send({ t: 'letter', letter });
  }

  update(change: Partial<Shared>): void {
    this.saved.version += 1;
    this.saved.shared = { ...this.saved.shared, ...change };
    this.save();
    this.transport.send({ t: 'shared', version: this.saved.version, shared: this.saved.shared });
    this.events.emit('shared', this.saved.shared);
  }

  /** strokes나 bowls에서 내 숫자를 하나 올린다. */
  count(field: 'strokes' | 'bowls'): void {
    const next: [number, number] = [...this.saved.shared[field]];
    next[this.me.who === 'a' ? 0 : 1] += 1;
    this.update({ [field]: next });
  }

  sendPose(pose: PoseData): void {
    this.transport.send({ t: 'pose', d: pose });
  }

  sendCar(car: CarData): void {
    this.transport.send({ t: 'car', d: car });
  }

  sendClock(clock: ClockData): void {
    this.transport.send({ t: 'clock', d: clock });
  }

  sendEvent(event: GameEvent): void {
    this.transport.send({ t: 'event', event });
  }

  close(): void {
    this.transport.close();
  }

  private onStatus(status: LinkStatus): void {
    this.status = status;
    if (status === 'connected') this.sendHello();
    else if (this.partner) {
      this.partnerRank = -1;
      this.partner = null;
      this.events.emit('partner', null);
    }
    this.events.emit('status', status);
  }

  private sendHello(): void {
    const { outbox, version, shared } = this.saved;
    this.transport.send({ t: 'hello', id: this.id, rank: this.rank, profile: this.me, letters: outbox, version, shared, clock: this.readClock() });
  }

  private onMessage(message: Message): void {
    switch (message.t) {
      case 'hello':
        this.receiveHello(message);
        break;
      case 'profile':
        // 인사를 받기 전에는 결정권을 알 수 없으므로 기다린다.
        if (this.partner) this.setPartner(message.profile);
        break;
      case 'pose':
        this.events.emit('pose', message.d);
        break;
      case 'car':
        this.events.emit('car', message.d);
        break;
      case 'clock':
        this.events.emit('clock', message.d);
        break;
      case 'letter':
        this.receiveLetters([message.letter]);
        break;
      case 'shared':
        this.receiveShared(message.version, message.shared);
        break;
      case 'event':
        this.events.emit('event', message.event);
        break;
    }
  }

  private receiveHello(message: Extract<Message, { t: 'hello' }>): void {
    this.partnerRank = message.rank;
    // 두 사람이 같은 캐릭터를 고르면 초대받은 쪽이 다른 캐릭터로 바꾼다.
    if (message.profile.who === this.me.who && !this.host) {
      this.setProfile({ who: other(this.me.who) });
      this.events.emit('me', this.me);
    }
    const who = message.profile.who === this.me.who ? other(this.me.who) : message.profile.who;
    this.setPartner({ ...message.profile, who });
    this.events.emit('clock', message.clock);
    this.receiveShared(message.version, message.shared);
    this.receiveLetters(message.letters);
  }

  private setPartner(profile: Profile): void {
    this.partner = profile;
    this.events.emit('partner', profile);
  }

  /** 이미 받은 편지는 건너뛴다. 여러 통이 한꺼번에 와도 한 번만 알린다. */
  private receiveLetters(letters: Letter[]): void {
    const known = new Set(this.saved.inbox.map(({ at }) => at));
    const fresh = letters.filter(({ at }) => !known.has(at));
    if (fresh.length === 0) return;
    this.saved.inbox = [...this.saved.inbox, ...fresh].sort((a, b) => a.at - b.at).slice(-LETTERS_KEPT);
    this.save();
    this.events.emit('letters', undefined);
  }

  /** 두 사람이 같은 순간에 바꾸면 version이 같아진다. 이때는 결정권이 있는 쪽의 값으로 맞춘다. */
  private receiveShared(version: number, theirs: Shared): void {
    const newer = version > this.saved.version || (version === this.saved.version && !this.host);
    const merged = mergeShared(this.saved.shared, theirs, newer);
    this.saved.version = Math.max(this.saved.version, version);
    if (JSON.stringify(merged) === JSON.stringify(this.saved.shared)) return;
    this.saved.shared = merged;
    this.save();
    this.events.emit('shared', merged);
  }

  private load(): Saved {
    const blank: Saved = { version: 0, shared: newShared(), inbox: [], outbox: [], readAt: 0 };
    try {
      const saved = JSON.parse(this.storage.getItem(this.storageKey) ?? '{}') as Partial<Saved>;
      return {
        version: Number.isInteger(saved.version) ? (saved.version as number) : 0,
        shared: isShared(saved.shared) ? saved.shared : blank.shared,
        inbox: Array.isArray(saved.inbox) ? saved.inbox.filter(isLetter) : [],
        outbox: Array.isArray(saved.outbox) ? saved.outbox.filter(isLetter) : [],
        readAt: typeof saved.readAt === 'number' ? saved.readAt : 0,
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
