import type { Signal } from './validate';

const STUN: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
/** 이 안에 이어지지 않으면 포기하고 다시 건다. */
const ATTEMPT_MS = 15000;
const RETRY_MS = [1500, 6000, 20000, 60000, 120000];
/** 잠깐 끊긴 것은 스스로 이어지기도 하므로 조금 기다린다. */
const BLINK_MS = 4000;
const PING_MS = 2000;
const SILENT_MS = 7000;
/** 주소를 모아서 한 번에 보내려고 기다리는 시간. 서버를 지나가는 메시지의 수가 크게 준다. */
const GATHER_MS = 250;
/** 보내지 못하고 쌓인 양이 이보다 많으면 위치 메시지는 건너뛴다. */
const BACKLOG = 16000;

const PING = '{"p":1}';
const BYE = '{"b":1}';

export interface PairOptions {
  me: string;
  peer: string;
  Peer: typeof RTCPeerConnection;
  signal: (signal: Signal) => void;
  /** 여러 사람에게 한꺼번에 걸지 않도록 차례를 기다린다. */
  queue: (dial: () => void) => void;
  onOpen: () => void;
  onClose: () => void;
  /** 어떤 내용이든 도착할 때마다. 아무 내용이 없는 확인 신호이면 null이다. */
  onData: (data: unknown) => void;
  onBye: () => void;
}

/** 두 휴대폰을 WebRTC로 직접 잇는 길. 신호는 우회로로 주고받는다. */
export interface Pair {
  readonly open: boolean;
  /** 확실하고 순서대로 가는 길로 보낸다. 이어져 있지 않으면 false를 돌려준다. */
  send(data: string): boolean;
  /** 빠르지만 잃어버릴 수 있는 길로 보낸다. */
  hurry(data: string): void;
  receive(signal: Signal): void;
  /** 1초마다 부른다. */
  watch(now: number): void;
  close(bye?: boolean): void;
}

/**
 * 두 사람 가운데 거는 쪽은 번호만 보고 정한다. 양쪽이 같은 답을 얻으므로 동시에 거는 일이 없고,
 * 번호의 크기만 비교할 때와 달리 한 사람이 모두에게 거는 일도 드물다.
 */
export function dials(me: string, peer: string): boolean {
  const odd = [...me, ...peer].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 2 === 1;
  return me > peer !== odd;
}

export function openPair({ me, peer, Peer, signal, queue, onOpen, onClose, onData, onBye }: PairOptions): Pair {
  const calls = dials(me, peer);
  let isOpen = false;
  let connection: RTCPeerConnection | null = null;
  let steady: RTCDataChannel | null = null;
  let fast: RTCDataChannel | null = null;
  /** 몇 번째 시도인지 구별하는 번호. 지난 시도의 신호가 늦게 오면 버린다. */
  let attempt = '';
  let early: RTCIceCandidateInit[] = [];
  let failures = 0;
  let retry = 0;
  let deadline = 0;
  let blink = 0;
  let heardAt = 0;
  let sentAt = 0;
  let queued = false;
  let closed = false;

  const hangUp = () => {
    clearTimeout(deadline);
    clearTimeout(blink);
    blink = 0;
    const old = connection;
    connection = null;
    steady = null;
    fast = null;
    early = [];
    old?.close();
    if (!isOpen) return;
    isOpen = false;
    onClose();
  };

  const dial = () => {
    if (queued || closed) return;
    queued = true;
    queue(() => {
      queued = false;
      if (!closed && !connection) void call();
    });
  };

  /** 연결이 깨졌거나 이어지지 않았다. 거는 쪽은 조금 기다렸다가 다시 걸고, 받는 쪽은 부탁만 한다. */
  const lose = () => {
    const wasOpen = isOpen;
    hangUp();
    if (closed) return;
    clearTimeout(retry);
    const wait = RETRY_MS[Math.min(wasOpen ? 0 : failures, RETRY_MS.length - 1)];
    failures = wasOpen ? 0 : failures + 1;
    retry = Number(setTimeout(() => (calls ? dial() : signal({ k: 'again', n: attempt })), wait));
  };

  const receiveData = (text: unknown) => {
    heardAt = Date.now();
    let data: unknown;
    try {
      data = JSON.parse(String(text));
    } catch {
      return;
    }
    if (typeof data !== 'object' || data === null) return;
    if ('b' in data) onBye();
    else onData('p' in data ? null : data);
  };

  /** 보안 설정에 따라 여기에서 오류가 날 수도 있다. 그러면 계속 서버를 거친다. */
  const prepare = (n: string): RTCPeerConnection => {
    hangUp();
    clearTimeout(retry);
    attempt = n;
    const current = new Peer({ iceServers: STUN });
    connection = current;
    const mine = () => current === connection;
    steady = current.createDataChannel('steady', { negotiated: true, id: 0 });
    fast = current.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    for (const channel of [steady, fast]) channel.onmessage = ({ data }) => mine() && receiveData(data);
    steady.onopen = () => {
      if (!mine()) return;
      clearTimeout(deadline);
      failures = 0;
      heardAt = Date.now();
      isOpen = true;
      onOpen();
    };
    steady.onclose = () => mine() && lose();
    current.onconnectionstatechange = () => {
      if (!mine()) return;
      const { connectionState } = current;
      if (connectionState === 'failed') lose();
      else if (connectionState === 'disconnected') blink ||= Number(setTimeout(lose, BLINK_MS));
      else if (connectionState === 'connected') {
        clearTimeout(blink);
        blink = 0;
      }
    };
    deadline = Number(setTimeout(() => mine() && lose(), ATTEMPT_MS));
    return current;
  };

  /** 잠깐 기다려서 찾은 주소를 설명에 함께 담고, 그 뒤에 찾은 것은 모아서 따로 보낸다. */
  const describe = async (current: RTCPeerConnection, k: 'offer' | 'answer') => {
    const n = attempt;
    let told = false;
    let more: RTCIceCandidateInit[] = [];
    let timer = 0;
    let done: () => void = () => {};
    const gathered = new Promise<void>((resolve) => (done = resolve));
    current.onicecandidate = ({ candidate }) => {
      if (current !== connection) return;
      if (!candidate) done();
      else if (told) {
        more.push(candidate.toJSON());
        timer ||= Number(
          setTimeout(() => {
            timer = 0;
            if (current === connection) signal({ k: 'ice', n, c: more });
            more = [];
          }, GATHER_MS),
        );
      }
    };
    await current.setLocalDescription();
    await Promise.race([gathered, new Promise((resolve) => setTimeout(resolve, GATHER_MS))]);
    told = true;
    const sdp = current.localDescription?.sdp;
    if (current === connection && sdp) signal({ k, n, sdp });
  };

  const accept = async (current: RTCPeerConnection, type: 'offer' | 'answer', sdp: string) => {
    await current.setRemoteDescription({ type, sdp });
    if (current !== connection) return;
    const waiting = early;
    early = [];
    await add(current, waiting);
  };

  /** 쓸 수 없는 주소가 섞여 있어도 나머지로 이어 본다. */
  const add = async (current: RTCPeerConnection, candidates: RTCIceCandidateInit[]) => {
    for (const candidate of candidates) await current.addIceCandidate(candidate).catch(() => {});
  };

  const failed = (n: string, error: unknown) => {
    if (n !== attempt || closed) return;
    console.warn('직접 연결을 만들지 못했습니다', error);
    lose();
  };

  const call = async () => {
    const n = crypto.randomUUID().slice(0, 8);
    try {
      await describe(prepare(n), 'offer');
    } catch (error) {
      failed(n, error);
    }
  };

  const receive = async (message: Signal) => {
    if (closed) return;
    if (message.k === 'again') {
      // 지금 걸고 있는 것과 다른 시도를 두고 한 부탁이면 이미 새로 걸고 있는 것이다.
      if (!calls || (connection && message.n !== attempt)) return;
      hangUp();
      clearTimeout(retry);
      dial();
      return;
    }
    if (message.k === 'offer' && (calls || message.n === attempt)) return;
    try {
      const current = message.k === 'offer' ? prepare(message.n) : connection;
      if (!current || message.n !== attempt) return;
      if (message.k === 'ice') {
        if (current.remoteDescription) await add(current, message.c);
        else early.push(...message.c);
      } else if (message.k === 'offer') {
        await accept(current, 'offer', message.sdp);
        if (current === connection) await describe(current, 'answer');
      } else if (current.signalingState === 'have-local-offer') {
        await accept(current, 'answer', message.sdp);
      }
    } catch (error) {
      failed(message.n, error);
    }
  };

  if (calls) dial();

  return {
    get open() {
      return isOpen;
    },
    send(data) {
      if (!isOpen || steady?.readyState !== 'open') return false;
      sentAt = Date.now();
      steady.send(data);
      return true;
    },
    hurry(data) {
      if (!isOpen || fast?.readyState !== 'open' || fast.bufferedAmount > BACKLOG) return;
      sentAt = Date.now();
      fast.send(data);
    },
    receive: (message) => void receive(message),
    watch(now) {
      if (!isOpen) return;
      if (now - heardAt > SILENT_MS) lose();
      else if (now - sentAt >= PING_MS && steady?.readyState === 'open') {
        sentAt = now;
        steady.send(PING);
      }
    },
    close(bye = false) {
      if (bye && isOpen && steady?.readyState === 'open') steady.send(BYE);
      closed = true;
      clearTimeout(retry);
      hangUp();
    },
  };
}
