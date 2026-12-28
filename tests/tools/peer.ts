/**
 * WebRTC를 흉내 낸 연결. offer와 answer에 적힌 번호로 상대를 찾고, 서로의 주소(ICE)를 하나라도 받으면 이어진다.
 * 실제처럼 순서가 틀린 호출은 오류를 낸다.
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
  ) {}

  send(data: string): void {
    if (this.readyState !== 'open') throw new Error('닫힌 통로입니다');
    if (FakePeer.cut) return;
    const { other } = this;
    setTimeout(() => other?.readyState === 'open' && other.onmessage({ data }), 5);
  }

  shut(): void {
    if (this.readyState === 'closed') return;
    this.readyState = 'closed';
    this.onclose();
  }
}

export class FakePeer {
  static all: FakePeer[] = [];
  /** true이면 주소를 받아도 이어지지 않는다(직접 연결을 막는 공유기). */
  static blocked = false;
  /** true이면 이어진 것처럼 보여도 데이터가 오가지 않는다. */
  static cut = false;
  readonly id = FakePeer.all.length;
  readonly channels: FakeChannel[] = [];
  signalingState = 'stable';
  connectionState = 'new';
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: { type: string; sdp: string } | null = null;
  onicecandidate: (event: { candidate: { toJSON(): RTCIceCandidateInit } | null }) => void = () => {};
  onconnectionstatechange: () => void = () => {};
  private reachable = false;

  constructor(readonly config: RTCConfiguration) {
    FakePeer.all.push(this);
  }

  createDataChannel(label: string, options: RTCDataChannelInit): FakeChannel {
    const channel = new FakeChannel(label, options);
    this.channels.push(channel);
    return channel;
  }

  async setLocalDescription(): Promise<void> {
    const type = this.signalingState === 'have-remote-offer' ? 'answer' : 'offer';
    this.localDescription = { type, sdp: `v=0 ${type} ${this.id}` };
    this.signalingState = type === 'offer' ? 'have-local-offer' : 'stable';
    for (const n of [1, 2]) setTimeout(() => this.onicecandidate({ candidate: { toJSON: () => ({ candidate: `candidate:${this.id}.${n}`, sdpMid: '0' }) } }), n * 4);
    setTimeout(() => this.onicecandidate({ candidate: null }), 12);
  }

  async setRemoteDescription(description: { type: string; sdp: string }): Promise<void> {
    if (description.type === 'answer' && this.signalingState !== 'have-local-offer') throw new Error('InvalidStateError');
    this.remoteDescription = description;
    this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable';
    this.join();
  }

  async addIceCandidate({ candidate }: RTCIceCandidateInit): Promise<void> {
    if (!this.remoteDescription) throw new Error('InvalidStateError');
    if (!candidate?.startsWith(`candidate:${this.remoteDescription.sdp.split(' ')[2]}.`)) throw new Error('다른 연결의 주소입니다');
    this.reachable = true;
    this.join();
  }

  private get peer(): FakePeer | null {
    return this.remoteDescription ? FakePeer.all[Number(this.remoteDescription.sdp.split(' ')[2])] : null;
  }

  private join(): void {
    const { peer } = this;
    if (FakePeer.blocked || !peer || this.connectionState !== 'new' || peer.connectionState !== 'new') return;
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

  close(): void {
    if (this.connectionState === 'closed') return;
    this.connectionState = 'closed';
    const others = this.channels.map(({ other }) => other);
    for (const channel of this.channels) channel.readyState = 'closed';
    setTimeout(() => others.forEach((other) => other?.shut()), 20);
  }
}
