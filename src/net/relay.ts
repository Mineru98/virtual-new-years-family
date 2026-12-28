import { Emitter } from '../core/emitter';
import type { Invite } from './invite';
import type { LinkStatus, Message } from './messages';
import { connectPacket, PacketReader, pingPacket, publishPacket, Seal, subscribePacket } from './mqtt';
import { isStream, type Signaling, type Transport, type TransportEvents } from './transport';
import { isMessage, isSignal, type Signal } from './validate';

const KEEP_ALIVE_S = 40;
const BEACON_MS = 2500;
const LOST_MS = 9000;
/** 짝이 이만큼 조용한데 새 창이 찾아오면, 새로고침한 같은 사람으로 보고 짝을 바꾼다. */
const REPLACE_MS = 4000;
const RETRY_MS = 5000;
/** 내가 보낸 신호도 서버가 되돌려주므로, 이만큼 조용하면 끊어진 연결이다. */
const SILENT_MS = 12000;
/** 공개 서버에 부담을 주지 않도록 위치와 차의 상태는 이 간격으로 최신 것만 보낸다. */
const STREAM_GAP_MS = { pose: 150, car: 125 };

/** from은 보낸 쪽, to는 짝으로 정한 상대. m과 s가 없으면 접속해 있다는 신호이다. */
interface Envelope {
  from: string;
  to: string | null;
  m?: Message;
  s?: Signal;
  bye?: true;
}

const isEnvelope = (value: unknown): value is Envelope => {
  if (typeof value !== 'object' || value === null) return false;
  const { from, to } = value as Envelope;
  return typeof from === 'string' && from.length <= 64 && (to === null || typeof to === 'string');
};

export type Relay = Transport & { readonly signaling: Signaling };

/**
 * 공개 MQTT 서버를 거치는 길. 내용은 초대 링크의 암호로 잠겨 있어서 서버가 읽을 수 없다.
 * 두 사람은 여기에서 먼저 만나고, 직접 연결에 필요한 신호도 이 길로 주고받는다.
 */
export function openRelay(invite: Invite, url: string, me: string): Relay {
  const events = new Emitter<TransportEvents>();
  const signals: Signaling['events'] = new Emitter();
  const strangers = new Map<string, string>();
  const streams = { pose: { at: 0, timer: 0, next: null as Message | null }, car: { at: 0, timer: 0, next: null as Message | null } };
  let status: LinkStatus = 'searching';
  let socket: WebSocket | null = null;
  let seal: Seal | null = null;
  let ready = false;
  let closed = false;
  let partner: string | null = null;
  let seenAt = 0;
  let heardAt = 0;
  let retry = 0;
  let outgoing: Promise<void> = Promise.resolve();
  let incoming: Promise<void> = Promise.resolve();

  const setStatus = (next: LinkStatus) => {
    if (next === status) return;
    status = next;
    events.emit('status', next);
  };

  const setPartner = (next: string | null) => {
    partner = next;
    if (next) setStatus('connected');
    else setStatus(ready ? 'searching' : 'offline');
    signals.emit('peer', next);
  };

  // 암호화는 비동기이므로 한 줄로 이어서 보낸 순서를 지킨다.
  const post = (content: Pick<Envelope, 'm' | 's' | 'bye'>) => {
    outgoing = outgoing.then(async () => {
      if (!seal || !ready || socket?.readyState !== WebSocket.OPEN) return;
      const envelope: Envelope = { from: me, to: partner, ...content };
      const sealed = await seal.lock(envelope);
      if (socket?.readyState === WebSocket.OPEN) socket.send(publishPacket(seal.topic, sealed));
    });
  };

  const receive = (envelope: Envelope) => {
    const { from, to } = envelope;
    if (from === me) return;
    if (envelope.bye) {
      strangers.delete(from);
      if (from === partner) setPartner(null);
      return;
    }
    if (from === partner && to !== null && to !== me) {
      // 상대가 다른 창과 짝이 되었다.
      strangers.set(from, to);
      setPartner(null);
      return;
    }
    const replaces = partner !== null && from !== partner && to === null && Date.now() - seenAt > REPLACE_MS;
    if (replaces) setPartner(null);
    if (partner === null && (to === null || to === me)) {
      seenAt = Date.now();
      setPartner(from);
      post({});
    }
    if (from !== partner) {
      if (to) strangers.set(from, to);
      // 다른 두 사람이 이미 서로 짝이면 방이 찬 것이다.
      if (partner === null && [...strangers].some(([a, b]) => strangers.get(b) === a)) setStatus('full');
      return;
    }
    seenAt = Date.now();
    if (to !== me) return;
    if (envelope.s && isSignal(envelope.s)) signals.emit('signal', envelope.s);
    if (envelope.m && isMessage(envelope.m)) events.emit('message', envelope.m);
  };

  const open = () => {
    clearTimeout(retry);
    if (closed || !seal) return;
    const current = new WebSocket(url, 'mqtt');
    const reader = new PacketReader();
    const { topic } = seal;
    current.binaryType = 'arraybuffer';
    socket = current;
    ready = false;
    heardAt = Date.now();
    current.onopen = () => current.send(connectPacket(`vny-${me}`, KEEP_ALIVE_S));
    current.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      heardAt = Date.now();
      for (const packet of reader.push(new Uint8Array(data))) {
        if (packet.type === 'connected') current.send(subscribePacket(topic));
        else if (packet.type === 'refused') current.close();
        else if (packet.type === 'subscribed') {
          ready = true;
          if (status === 'offline') setStatus('searching');
          post({});
        } else if (packet.type === 'message') {
          incoming = incoming.then(async () => {
            const envelope = await seal?.unlock(packet.payload);
            if (!closed && isEnvelope(envelope)) receive(envelope);
          });
        }
      }
    };
    current.onclose = () => {
      if (current !== socket) return;
      ready = false;
      if (partner === null) setStatus('offline');
      if (!closed) retry = Number(setTimeout(open, RETRY_MS));
    };
  };

  /** 다른 앱에 다녀오면 끊어진 소켓이 열린 것처럼 남아 있을 수 있다. 응답이 없으면 버리고 새로 연결한다. */
  const revive = () => {
    if (closed) return;
    if (socket && socket.readyState <= WebSocket.OPEN && Date.now() - heardAt < SILENT_MS) return;
    const old = socket;
    socket = null;
    old?.close();
    open();
  };
  const onVisible = () => {
    if (!document.hidden) revive();
  };
  const leave = () => post({ bye: true });
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', revive);
  window.addEventListener('pagehide', leave);

  void Seal.create(invite.room, invite.secret).then((created) => {
    seal = created;
    open();
  });
  const beacon = setInterval(() => {
    if (partner && Date.now() - seenAt > LOST_MS) setPartner(null);
    if (Date.now() - heardAt > SILENT_MS) revive();
    post({});
  }, BEACON_MS);
  const ping = setInterval(() => {
    if (ready && socket?.readyState === WebSocket.OPEN) socket.send(pingPacket());
  }, (KEEP_ALIVE_S * 1000) / 2);

  /** 너무 자주 오면 마지막 것만 기다렸다가 보낸다. 멈춘 자리처럼 마지막 상태가 사라지지 않게 한다. */
  const stream = (message: Message, kind: 'pose' | 'car') => {
    const slot = streams[kind];
    const wait = slot.at + STREAM_GAP_MS[kind] - Date.now();
    slot.next = message;
    if (slot.timer) return;
    const flush = () => {
      slot.timer = 0;
      slot.at = Date.now();
      if (slot.next && status === 'connected') post({ m: slot.next });
      slot.next = null;
    };
    if (wait <= 0) flush();
    else slot.timer = Number(setTimeout(flush, wait));
  };

  return {
    events,
    signaling: { me, events: signals, signal: (signal) => post({ s: signal }) },
    send(message) {
      if (status !== 'connected') return;
      if (isStream(message)) stream(message, message.t);
      else post({ m: message });
    },
    close() {
      post({ bye: true });
      outgoing = outgoing.then(() => {
        closed = true;
        socket?.close();
      });
      for (const { timer } of Object.values(streams)) clearTimeout(timer);
      clearInterval(beacon);
      clearInterval(ping);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', revive);
      window.removeEventListener('pagehide', leave);
    },
  };
}
