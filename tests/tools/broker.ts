/** 메모리 안의 MQTT 서버들. 주소마다 하나씩 있고, 실제 서버처럼 유언을 전하고 보낸 사람에게도 되돌려준다. */
export class FakeBroker {
  static readonly all = new Map<string, FakeBroker>();
  static at(url: string): FakeBroker {
    const broker = FakeBroker.all.get(url) ?? new FakeBroker();
    FakeBroker.all.set(url, broker);
    return broker;
  }

  readonly sockets: FakeSocket[] = [];
  /** 접속할 수 없는 서버 */
  down = false;
  /** 서버를 지나는 데 걸리는 시간(ms) */
  delay = 20;
  /** 지나간 메시지. at은 그때의 시각이다. */
  readonly log: { at: number; from: string; bytes: number; text: string }[] = [];

  publish(from: string, packet: Uint8Array): void {
    this.log.push({ at: Date.now(), from, bytes: packet.length, text: new TextDecoder().decode(packet) });
    for (const socket of this.sockets) if (socket.subscribed) setTimeout(() => socket.receive(packet), this.delay);
  }

  /** 모든 접속을 갑자기 끊는다. */
  cut(): void {
    for (const socket of [...this.sockets]) socket.die();
  }
}

export class FakeSocket {
  static readonly OPEN = 1;
  readyState = 0;
  subscribed = false;
  /** 끊어졌지만 아무도 모르는 상태. 보내도 가지 않고 닫혀도 알림이 오지 않는다. */
  frozen = false;
  binaryType = '';
  onopen: () => void = () => {};
  onmessage: (event: { data: ArrayBuffer }) => void = () => {};
  onclose: () => void = () => {};
  client = '';
  private will: Uint8Array | null = null;
  private readonly broker: FakeBroker;

  constructor(url: string) {
    this.broker = FakeBroker.at(url);
    this.broker.sockets.push(this);
    setTimeout(() => {
      if (this.readyState !== 0) return;
      if (this.broker.down) {
        this.die();
        return;
      }
      this.readyState = 1;
      this.onopen();
    }, 10);
  }

  send(packet: Uint8Array): void {
    if (this.frozen || this.readyState !== 1) return;
    const reply = (...bytes: number[]) => setTimeout(() => this.receive(Uint8Array.from(bytes)), this.broker.delay);
    switch (packet[0] >> 4) {
      case 1:
        this.connect(packet);
        reply(0x20, 2, 0, 0);
        break;
      case 3:
        this.broker.publish(this.client, Uint8Array.from(packet));
        break;
      case 8:
        this.subscribed = true;
        reply(0x90, 3, 0, 1, 0);
        break;
      case 12:
        reply(0xd0, 0);
        break;
      case 14:
        this.will = null;
        break;
    }
  }

  private connect(packet: Uint8Array): void {
    let at = 1;
    while (packet[at++] & 128);
    const flags = packet[at + 7];
    const view = new DataView(packet.buffer, packet.byteOffset);
    const field = (start: number) => packet.subarray(start + 2, start + 2 + view.getUint16(start));
    const name = field(at + 10);
    this.client = new TextDecoder().decode(name);
    for (const other of [...this.broker.sockets]) if (other !== this && other.client === this.client) other.die();
    if (!(flags & 4)) return;
    const topic = field(at + 12 + name.length);
    const message = field(at + 14 + name.length + topic.length);
    const length = 2 + topic.length + message.length;
    const size = length > 127 ? [(length & 127) | 128, length >> 7] : [length];
    this.will = Uint8Array.from([0x30, ...size, topic.length >> 8, topic.length & 255, ...topic, ...message]);
  }

  receive(bytes: Uint8Array): void {
    if (this.readyState === 1 && !this.frozen) this.onmessage({ data: Uint8Array.from(bytes).buffer });
  }

  /** 창을 갑자기 닫거나 서버가 끊은 상황. 서버가 유언을 전한다. */
  die(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.subscribed = false;
    this.broker.sockets.splice(this.broker.sockets.indexOf(this), 1);
    if (this.will) this.broker.publish(this.client, this.will);
    if (!this.frozen) setTimeout(() => this.onclose(), 1);
  }

  close(): void {
    // 전파가 끊긴 휴대폰이 닫아도 서버는 모른다.
    if (this.frozen) this.readyState = 3;
    else this.die();
  }
}

/** 암호화에는 실제 시간이 걸려서 가짜 시계와 함께 쓸 수 없다. vi.mock으로 Seal 대신 넣는다. */
export const openSeal = {
  create: async (room: string, secret: string) => ({
    topic: `vnyf/${room}/${secret}`,
    lock: async (value: unknown) => new TextEncoder().encode(JSON.stringify(value)),
    unlock: async (bytes: Uint8Array) => {
      try {
        return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
      } catch {
        return null;
      }
    },
  }),
};
