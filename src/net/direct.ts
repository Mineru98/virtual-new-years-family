import { Emitter } from '../core/emitter';
import type { LinkStatus, Message } from './messages';
import { isStream, type Signaling, type Transport, type TransportEvents } from './transport';
import { isMessage, type Signal } from './validate';

const STUN: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
/** 이 안에 이어지지 않으면 포기하고 다시 건다. */
const ATTEMPT_MS = 15000;
const RETRY_MS = [1500, 5000, 15000, 40000];
/** 잠깐 끊긴 것은 스스로 이어지기도 하므로 조금 기다린다. */
const BLINK_MS = 4000;
const PING_MS = 2000;
const SILENT_MS = 8000;
/** 보내지 못하고 쌓인 양이 이보다 많으면 위치 메시지는 건너뛴다. */
const BACKLOG = 16000;

type Wire = { p: 1 } | { m: Message; n?: number };

/**
 * 두 휴대폰을 WebRTC로 직접 잇는다. 신호는 이미 짝이 정해진 우회로로 주고받는다.
 * 이름이 뒤쪽인 창이 항상 먼저 걸기 때문에 두 사람이 동시에 거는 일이 없다.
 */
export function openDirect(signaling: Signaling, Peer: typeof RTCPeerConnection): Transport {
  const events = new Emitter<TransportEvents>();
  const { me } = signaling;
  let status: LinkStatus = 'searching';
  let peer: string | null = null;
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
  let sent = 0;
  let received = 0;
  let closed = false;

  const calls = () => peer !== null && me > peer;

  const setStatus = (next: LinkStatus) => {
    if (next === status) return;
    status = next;
    events.emit('status', next);
  };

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
    setStatus('searching');
  };

  /** 연결이 깨졌거나 이어지지 않았다. 거는 쪽은 조금 기다렸다가 다시 걸고, 받는 쪽은 부탁만 한다. */
  const lose = () => {
    const wasOpen = status === 'connected';
    hangUp();
    if (closed || !peer) return;
    clearTimeout(retry);
    const wait = RETRY_MS[Math.min(wasOpen ? 0 : failures, RETRY_MS.length - 1)];
    failures = wasOpen ? 0 : failures + 1;
    retry = Number(setTimeout(() => (calls() ? void call() : signaling.signal({ k: 'again', n: attempt })), wait));
  };

  const onData = (text: unknown) => {
    heardAt = Date.now();
    let wire: Wire;
    try {
      wire = JSON.parse(String(text)) as Wire;
    } catch {
      return;
    }
    if (typeof wire !== 'object' || wire === null || !('m' in wire) || !isMessage(wire.m)) return;
    if (typeof wire.n === 'number') {
      // 순서가 뒤바뀐 위치는 버린다.
      if (wire.n <= received) return;
      received = wire.n;
    }
    events.emit('message', wire.m);
  };

  const prepare = (n: string): RTCPeerConnection => {
    hangUp();
    clearTimeout(retry);
    attempt = n;
    sent = 0;
    received = 0;
    const current = new Peer({ iceServers: STUN });
    connection = current;
    const mine = () => current === connection;
    steady = current.createDataChannel('steady', { negotiated: true, id: 0 });
    fast = current.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    for (const channel of [steady, fast]) channel.onmessage = ({ data }) => mine() && onData(data);
    steady.onopen = () => {
      if (!mine()) return;
      clearTimeout(deadline);
      failures = 0;
      heardAt = Date.now();
      setStatus('connected');
    };
    steady.onclose = () => mine() && lose();
    current.onicecandidate = ({ candidate }) => {
      if (candidate && mine()) signaling.signal({ k: 'ice', n, c: candidate.toJSON() });
    };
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

  const describe = async (current: RTCPeerConnection, k: 'offer' | 'answer') => {
    await current.setLocalDescription();
    const sdp = current.localDescription?.sdp;
    if (current === connection && sdp) signaling.signal({ k, n: attempt, sdp });
  };

  const accept = async (current: RTCPeerConnection, type: 'offer' | 'answer', sdp: string) => {
    await current.setRemoteDescription({ type, sdp });
    if (current !== connection) return;
    const waiting = early;
    early = [];
    for (const candidate of waiting) await current.addIceCandidate(candidate);
  };

  const failed = (error: unknown) => {
    console.warn('직접 연결을 만들지 못했습니다', error);
    lose();
  };

  const call = async () => {
    if (closed || !calls()) return;
    const current = prepare(crypto.randomUUID().slice(0, 8));
    try {
      await describe(current, 'offer');
    } catch (error) {
      if (current === connection) failed(error);
    }
  };

  const onSignal = async (signal: Signal) => {
    if (!peer || closed) return;
    if (signal.k === 'again') {
      if (calls() && status !== 'connected') void call();
      return;
    }
    if (signal.k === 'offer') {
      if (calls() || signal.n === attempt) return;
      prepare(signal.n);
    }
    const current = connection;
    if (!current || signal.n !== attempt) return;
    try {
      if (signal.k === 'ice') {
        if (current.remoteDescription) await current.addIceCandidate(signal.c);
        else early.push(signal.c);
      } else if (signal.k === 'offer') {
        await accept(current, 'offer', signal.sdp);
        if (current === connection) await describe(current, 'answer');
      } else if (current.signalingState === 'have-local-offer') {
        await accept(current, 'answer', signal.sdp);
      }
    } catch (error) {
      if (current === connection && signal.k !== 'ice') failed(error);
    }
  };

  const offPeer = signaling.events.on('peer', (next) => {
    // 우회로가 끊겨도 직접 연결은 살아 있을 수 있으므로 상대가 바뀌었을 때만 새로 건다.
    if (next === null || next === peer) {
      if (next && status !== 'connected' && !connection && calls()) void call();
      return;
    }
    peer = next;
    failures = 0;
    hangUp();
    clearTimeout(retry);
    if (calls()) void call();
  });
  const offSignal = signaling.events.on('signal', (signal) => void onSignal(signal));

  const ping = setInterval(() => {
    if (status !== 'connected') return;
    if (Date.now() - heardAt > SILENT_MS) lose();
    else if (steady?.readyState === 'open') steady.send('{"p":1}');
  }, PING_MS);
  const leave = () => connection?.close();
  window.addEventListener('pagehide', leave);

  return {
    events,
    send(message) {
      if (status !== 'connected' || !steady || !fast) return;
      if (!isStream(message)) {
        if (steady.readyState === 'open') steady.send(JSON.stringify({ m: message } satisfies Wire));
      } else if (fast.readyState === 'open' && fast.bufferedAmount < BACKLOG) {
        fast.send(JSON.stringify({ m: message, n: ++sent } satisfies Wire));
      }
    },
    close() {
      closed = true;
      offPeer();
      offSignal();
      clearInterval(ping);
      clearTimeout(retry);
      window.removeEventListener('pagehide', leave);
      hangUp();
    },
  };
}
