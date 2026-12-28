import { connectPacket, disconnectPacket, PacketReader, pingPacket, publishPacket, type Seal, subscribePacket } from './mqtt';

const KEEP_ALIVE_S = 40;
/** 내가 보낸 신호도 서버가 되돌려주므로, 이만큼 조용하면 끊어진 연결이다. */
const SILENT_MS = 12000;
/** 화면으로 돌아왔을 때 서버가 이 안에 대답하지 않으면 새로 접속한다. */
const PROBE_MS = 2500;
const RETRY_MS = [800, 2000, 5000, 10000, 20000];
/** 밀린 암호화가 이보다 많으면 위치처럼 잃어버려도 되는 것은 보내지 않는다. */
const BACKLOG = 6;

export interface RelayOptions {
  url: string;
  /** 이 창의 번호. 같은 번호로 다시 접속하면 서버가 지난 접속을 바로 정리한다. */
  id: string;
  seal: Promise<Seal>;
  Socket: typeof WebSocket;
  /** 접속할 때마다 커지는 번호. 지난 접속의 유언이 늦게 와도 구별할 수 있다. */
  nextSerial: () => number;
  /** 접속이 끊겼을 때와 창을 닫을 때 다른 사람에게 전할 말 */
  lastWords: (serial: number, on: 'lost' | 'closed') => unknown;
  onUp: () => void;
  onDown: () => void;
  onMessage: (content: unknown) => void;
}

/** 공개 MQTT 서버 하나와의 접속. 내용은 초대 링크의 암호로 잠겨 있어서 서버가 읽을 수 없다. */
export interface Relay {
  /** 메시지를 주고받을 수 있는 접속의 번호. 끊겨 있으면 0이다. */
  readonly serial: number;
  /** 접속에 실패했거나 끊긴 뒤 아직 다시 이어지지 않았다. */
  readonly down: boolean;
  /** 서버에 말을 걸고 대답을 듣기까지 걸린 시간(ms) */
  readonly lag: number;
  /** skippable은 밀려 있으면 버려도 되는 것이다. */
  post(content: unknown, skippable?: boolean): void;
  /** 응답이 없는 접속을 버리고 새로 잇는다. 1초마다 부른다. */
  watch(now: number): void;
  /** 다른 앱에 다녀오면 끊어진 접속이 열린 것처럼 남아 있을 수 있어서, 말을 걸어 확인한다. */
  probe(): void;
  /** 오래 멈춰 있었으면 확인하지 않고 바로 새로 잇는다. */
  renew(): void;
  /** 작별 인사를 하고 끊는다. 창이 닫히는 중에는 암호화를 기다릴 수 없으므로 미리 잠가 둔 것을 보낸다. */
  sleep(): void;
  wake(): void;
}

export function openRelay({ url, id, seal, Socket, nextSerial, lastWords, onUp, onDown, onMessage }: RelayOptions): Relay {
  let socket: WebSocket | null = null;
  let ready = false;
  let down = false;
  let asleep = false;
  let serial = 0;
  let farewell: Uint8Array<ArrayBuffer> | null = null;
  let heardAt = 0;
  let pingedAt = 0;
  let deadline = Infinity;
  let failures = 0;
  let retry = 0;
  let outgoing: Promise<void> = Promise.resolve();
  let incoming: Promise<void> = Promise.resolve();
  let waiting = 0;
  let askedAt = 0;
  let lag = 0;

  const drop = () => {
    const old = socket;
    socket = null;
    farewell = null;
    const was = ready;
    ready = false;
    old?.close();
    if (was) onDown();
  };

  const fail = () => {
    drop();
    const first = !down;
    down = true;
    if (first) onDown();
    if (asleep) return;
    const wait = RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)];
    clearTimeout(retry);
    retry = Number(setTimeout(() => void open(), wait * (0.8 + Math.random() * 0.4)));
  };

  const open = async () => {
    clearTimeout(retry);
    drop();
    const mine = (serial = nextSerial());
    heardAt = Date.now();
    deadline = Infinity;
    const lock = await seal;
    const [will, bye] = await Promise.all([lock.lock(lastWords(mine, 'lost')), lock.lock(lastWords(mine, 'closed'))]);
    if (asleep || mine !== serial) return;
    const current = new Socket(url, 'mqtt');
    const reader = new PacketReader();
    current.binaryType = 'arraybuffer';
    socket = current;
    heardAt = Date.now();
    current.onopen = () => current.send(connectPacket(`vnyf-${id}`, KEEP_ALIVE_S, { topic: lock.topic, payload: will }));
    current.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      if (current !== socket) return;
      heardAt = Date.now();
      deadline = Infinity;
      let packets;
      try {
        packets = reader.push(new Uint8Array(data));
      } catch {
        fail();
        return;
      }
      for (const packet of packets) {
        if (packet.type === 'connected') {
          askedAt = Date.now();
          current.send(subscribePacket(lock.topic));
        } else if (packet.type === 'refused') fail();
        else if (packet.type === 'subscribed') {
          ready = true;
          down = false;
          lag = Date.now() - askedAt;
          failures = 0;
          farewell = publishPacket(lock.topic, bye);
          onUp();
        } else if (packet.type === 'message') {
          incoming = incoming.then(async () => {
            const content = await lock.unlock(packet.payload);
            if (content === null || asleep || current !== socket) return;
            try {
              onMessage(content);
            } catch (error) {
              // 게임에서 난 오류 때문에 다음 메시지까지 받지 못하는 일이 없게 한다.
              console.error(error);
            }
          });
        }
      }
    };
    current.onclose = () => {
      if (current === socket) fail();
    };
  };

  void open();

  return {
    get serial() {
      return ready ? serial : 0;
    },
    get down() {
      return down;
    },
    get lag() {
      return lag;
    },
    post(content, skippable = false) {
      if (!ready || (skippable && waiting > BACKLOG)) return;
      waiting++;
      // 암호화는 비동기이므로 한 줄로 이어서 보낸 순서를 지킨다.
      outgoing = outgoing.then(async () => {
        waiting--;
        const lock = await seal;
        const sealed = await lock.lock(content);
        if (ready && socket?.readyState === Socket.OPEN) socket.send(publishPacket(lock.topic, sealed));
      });
    },
    watch(now) {
      if (asleep || !socket) return;
      if (now - heardAt > SILENT_MS || now > deadline) {
        void open();
        return;
      }
      if (ready && now - pingedAt > (KEEP_ALIVE_S * 1000) / 2) {
        pingedAt = now;
        socket.send(pingPacket());
      }
    },
    probe() {
      if (asleep) return;
      if (!ready || !socket || socket.readyState !== Socket.OPEN) {
        // 접속하는 중이면 그대로 두고, 다시 시도할 때를 기다리는 중이면 바로 시도한다.
        if (!socket) void open();
        return;
      }
      deadline = Date.now() + PROBE_MS;
      socket.send(pingPacket());
    },
    renew() {
      if (!asleep) void open();
    },
    sleep() {
      if (asleep) return;
      asleep = true;
      clearTimeout(retry);
      if (ready && farewell && socket?.readyState === Socket.OPEN) {
        socket.send(farewell);
        socket.send(disconnectPacket());
      }
      serial = -1;
      drop();
    },
    wake() {
      if (!asleep) return;
      asleep = false;
      failures = 0;
      void open();
    },
  };
}
