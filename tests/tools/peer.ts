/**
 * WebRTC를 흉내 낸 연결. offer와 answer에 적힌 번호로 상대를 찾고, 서로의 주소(ICE)를 하나라도 받으면 이어진다.
 * 실제처럼 순서가 틀린 호출은 오류를 내고, 그때까지 찾은 주소는 설명(sdp)에 함께 적힌다.
 */
export class FakeChannel {
  readyState = 'connecting';
  bufferedAmount = 0;
  other: FakeChannel | null = null;
  onopen: () => void = () => {};
  onclose: () => void = () => {};
  onmessage: (event: { data: string }) => void = () => {};

  constructor(
    readonly label: string,
    readonly options: RTCDataChannelInit,
    private readonly owner: FakePeer,
  ) {}

  send(data: string): void {
    if (this.readyState !== 'open') throw new Error('닫힌 통로입니다');
    FakePeer.log.push({ at: Date.now(), from: this.owner.owner, bytes: data.length, label: this.label });
    if (FakePeer.cut(this.owner.owner, this.owner.peer?.owner ?? '')) return;
    const { other } = this;
    setTimeout(() => other?.readyState === 'open' && other.onmessage({ data }), 5);
  }

  shut(): void {
    if (this.readyState === 'closed') return;
    this.readyState = 'closed';
    this.onclose();
  }
}

type Test = (a: string, b: string) => boolean;

const never: Test = () => false;

export class FakePeer {
  static all: FakePeer[] = [];
  /** true이면 주소를 받아도 이어지지 않는다(직접 연결을 막는 공유기). */
  static blocked: Test = never;
  /** true이면 이어진 것처럼 보여도 데이터가 오가지 않는다. */
  static cut: Test = never;
  static log: { at: number; from: string; bytes: number; label: string }[] = [];

  static reset(): void {
    FakePeer.all = [];
    FakePeer.log = [];
    FakePeer.blocked = never;
    FakePeer.cut = never;
  }

  /** 한 사람이 쓸 연결. 두 사람 사이만 막는 시험을 하려면 누구의 것인지 알아야 한다. */
  static for(owner: string): typeof RTCPeerConnection {
    return class extends FakePeer {
      override readonly owner = owner;
    } as unknown as typeof RTCPeerConnection;
  }

  readonly owner: string = '';
  readonly id = FakePeer.all.length;
  readonly channels: FakeChannel[] = [];
  signalingState = 'stable';
  connectionState = 'new';
  remoteDescription: { type: string; sdp: string } | null = null;
  onicecandidate: (event: { candidate: { toJSON(): RTCIceCandidateInit } | null }) => void = () => {};
  onconnectionstatechange: () => void = () => {};
  private readonly found: string[] = [];
  private type = '';
  private reachable = false;

  constructor(readonly config: RTCConfiguration) {
    FakePeer.all.push(this);
  }

  get localDescription(): { type: string; sdp: string } | null {
    return this.type ? { type: this.type, sdp: [`v=0 ${this.type} ${this.id}`, ...this.found].join('\n') } : null;
  }

  createDataChannel(label: string, options: RTCDataChannelInit): FakeChannel {
    const channel = new FakeChannel(label, options, this);
    this.channels.push(channel);
    return channel;
  }

  async setLocalDescription(): Promise<void> {
    this.type = this.signalingState === 'have-remote-offer' ? 'answer' : 'offer';
    this.signalingState = this.type === 'offer' ? 'have-local-offer' : 'stable';
    // 집 안의 주소는 바로 찾고, 바깥 주소는 조금 뒤에 찾는다.
    for (const [n, wait] of [[1, 4], [2, 400]]) {
      setTimeout(() => {
        this.found.push(`candidate:${this.id}.${n}`);
        this.onicecandidate({ candidate: { toJSON: () => ({ candidate: `candidate:${this.id}.${n}`, sdpMid: '0' }) } });
      }, wait);
    }
    setTimeout(() => this.onicecandidate({ candidate: null }), 420);
  }

  async setRemoteDescription(description: { type: string; sdp: string }): Promise<void> {
    if (description.type === 'answer' && this.signalingState !== 'have-local-offer') throw new Error('InvalidStateError');
    this.remoteDescription = description;
    this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable';
    this.reachable ||= description.sdp.includes('candidate:');
    this.join();
  }

  async addIceCandidate({ candidate }: RTCIceCandidateInit): Promise<void> {
    if (!this.remoteDescription) throw new Error('InvalidStateError');
    if (!candidate?.startsWith(`candidate:${this.other}.`)) throw new Error('다른 연결의 주소입니다');
    this.reachable = true;
    this.join();
  }

  private get other(): number {
    return Number(this.remoteDescription?.sdp.split(/\s/)[2] ?? -1);
  }

  get peer(): FakePeer | null {
    return FakePeer.all[this.other] ?? null;
  }

  private join(): void {
    const { peer } = this;
    if (!peer || FakePeer.blocked(this.owner, peer.owner) || this.connectionState !== 'new' || peer.connectionState !== 'new') return;
    if (peer.peer !== this || this.signalingState !== 'stable' || peer.signalingState !== 'stable' || !(this.reachable || peer.reachable)) return;
    for (const side of [this, peer]) {
      side.connectionState = 'connected';
      side.channels.forEach((channel, i) => {
        channel.other = (side === this ? peer : this).channels[i];
        channel.readyState = 'open';
      });
    }
    setTimeout(() => {
      for (const side of [this, peer]) {
        side.onconnectionstatechange();
        for (const channel of side.channels) channel.onopen();
      }
    }, 5);
  }

  /** 길이 끊긴 상황을 만든다. */
  change(state: string): void {
    this.connectionState = state;
    this.onconnectionstatechange();
  }

  /** 휴대폰이 꺼진 것처럼 아무에게도 알리지 않고 사라진다. */
  vanish(): void {
    this.connectionState = 'closed';
    for (const channel of this.channels) channel.readyState = 'closed';
  }

  close(): void {
    if (this.connectionState === 'closed') return;
    this.connectionState = 'closed';
    const others = this.channels.map(({ other }) => other);
    for (const channel of this.channels) channel.readyState = 'closed';
    setTimeout(() => others.forEach((other) => other?.shut()), 20);
  }
}
