import { Emitter } from '../core/emitter';
import { openDirect } from './direct';
import type { Invite } from './invite';
import type { LinkStatus } from './messages';
import { openRelay } from './relay';
import type { Signaling, Transport, TransportEvents } from './transport';
import type { Signal } from './validate';

const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

/** 개발 서버와 자동 시험에서는 ?relay=ws://...로 다른 서버를 쓸 수 있다. 방에 들어가면 주소가 바뀌므로 미리 읽어 둔다. */
const custom = import.meta.env.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('relay') : null;
const relayUrls = (): string[] => (custom ? [custom] : RELAYS);

/** 연결된 통로가 없을 때 앞에 있는 상태부터 알린다. 그래서 모든 통로가 서버에 접속하지 못했을 때만 offline이 된다. */
const UNLINKED: LinkStatus[] = ['full', 'searching', 'offline'];

/**
 * 앞에 있는 통로일수록 우선해서 쓴다. 첫 번째는 직접 연결이고 나머지는 우회로이다.
 * 우회로로 먼저 만나고, 직접 연결이 열리면 옮겨 간다. 통로가 바뀌면 connected를 다시 알려서 빠진 내용을 새로 맞추게 한다.
 */
export function combine(routes: Transport[], silent: ReadonlySet<Transport> = new Set()): Transport {
  const events = new Emitter<TransportEvents>();
  const statuses: LinkStatus[] = routes.map(() => 'searching');
  /** 통로마다 연결된 상대의 창 번호. 같은 링크를 연 창이 셋 이상이면 통로마다 다를 수 있다. */
  const peers: (string | null)[] = routes.map(() => null);
  let current: number | null = null;
  let reported: LinkStatus = 'searching';

  const report = (status: LinkStatus, force = false) => {
    if (status === reported && !force) return;
    reported = status;
    events.emit('status', status);
  };

  const choose = () => {
    const best = statuses.indexOf('connected');
    if (best === -1) {
      current = null;
      // 직접 연결은 서버 상태를 모르므로 알림에서 뺀다.
      const known = statuses.filter((_, index) => !silent.has(routes[index]));
      report(UNLINKED.find((status) => known.includes(status)) ?? 'searching');
      return;
    }
    if (best === current) return;
    current = best;
    report('connected', true);
  };

  routes.forEach((route, index) => {
    route.events.on('status', (status) => {
      statuses[index] = status;
      if (status !== 'connected') peers[index] = null;
      choose();
    });
    route.events.on('message', (message) => {
      if (message.t === 'hello') peers[index] = message.id;
      if (current === null) return;
      // 통로를 옮기는 동안에는 두 통로로 메시지가 올 수 있다. 지금 상대와 다른 창에서 온 것만 거른다.
      const stranger = peers[current] !== null && peers[index] !== peers[current];
      if (index === current || !stranger) events.emit('message', message);
    });
  });

  return {
    events,
    send(message) {
      if (current !== null) routes[current].send(message);
    },
    close() {
      for (const route of routes) route.close();
    },
  };
}

/** 여러 우회로의 신호를 하나로 모은다. 같은 신호가 여러 길로 와도 한 번만 전달한다. */
export function mergeSignaling(me: string, routes: Signaling[]): Signaling {
  const events: Signaling['events'] = new Emitter();
  const peers: (string | null)[] = routes.map(() => null);
  const seen: string[] = [];
  let peer: string | null = null;
  routes.forEach((route, index) => {
    route.events.on('peer', (next) => {
      peers[index] = next;
      peer = peers.find((candidate) => candidate !== null) ?? null;
      events.emit('peer', peer);
    });
    route.events.on('signal', (signal) => {
      if (peers[index] !== peer) return;
      const key = JSON.stringify(signal);
      if (signal.k !== 'again' && seen.includes(key)) return;
      seen.push(key);
      if (seen.length > 60) seen.shift();
      events.emit('signal', signal);
    });
  });
  return {
    me,
    events,
    signal(signal: Signal) {
      routes.forEach((route, index) => {
        if (peer !== null && peers[index] === peer) route.signal(signal);
      });
    },
  };
}

export function openLink(invite: Invite): Transport {
  const me = crypto.randomUUID().slice(0, 12);
  const relays = relayUrls().map((url) => openRelay(invite, url, me));
  if (typeof RTCPeerConnection === 'undefined') return combine(relays);
  const direct = openDirect(mergeSignaling(me, relays.map(({ signaling }) => signaling)), RTCPeerConnection);
  return combine([direct, ...relays], new Set([direct]));
}
