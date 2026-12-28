/**
 * 시험에 쓰는 작은 MQTT 3.1.1 서버(WebSocket). 공개 서버 대신 쓰며, QoS 0 발행과 구독, 유언(last will)만 한다.
 * 다른 스크립트에서: import { openBroker } from './broker.mjs'; const broker = await openBroker();
 * 혼자 띄우기: node scripts/headless/broker.mjs [포트]   → 개발 서버의 주소 뒤에 ?relay=ws://127.0.0.1:포트
 */
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';

/** 잠겨 있지 않으면 보였을 낱말들. 하나라도 지나가면 stats.leaked가 true가 된다. */
const PLAIN = /"(pose|hello|profile|shared|event|letter|from|name)"/;

export async function openBroker({ port = 0, host = '127.0.0.1' } = {}) {
  const server = new WebSocketServer({ port, host, handleProtocols: (protocols) => (protocols.has('mqtt') ? 'mqtt' : false) });
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  /** 소켓마다 구독한 주소들과 유언 */
  const clients = new Map();
  const stats = { published: 0, bytes: 0, delivered: 0, largest: 0, leaked: false, topics: new Set() };

  const publish = (topic, whole) => {
    stats.published++;
    stats.bytes += whole.length;
    stats.largest = Math.max(stats.largest, whole.length);
    stats.topics.add(topic);
    stats.leaked ||= PLAIN.test(whole.toString('latin1'));
    for (const [socket, { topics }] of clients) {
      if (!topics.has(topic) || socket.readyState !== 1) continue;
      stats.delivered++;
      socket.send(whole);
    }
  };

  const field = (body, at) => {
    const end = at + 2 + body.readUInt16BE(at);
    return [body.subarray(at + 2, end), end];
  };

  const handle = (socket, client, whole, body) => {
    switch (whole[0] >> 4) {
      case 1: {
        // 고정된 10바이트 다음에 이름, 유언의 주소, 유언의 내용이 온다.
        const [, next] = field(body, 10);
        if (body[7] & 4) {
          const [topic, at] = field(body, next);
          const [message] = field(body, at);
          client.will = { topic: topic.toString(), message: Buffer.from(message) };
        }
        socket.send(Buffer.from([0x20, 2, 0, 0]));
        break;
      }
      case 3: {
        const [topic] = field(body, 0);
        publish(topic.toString(), whole);
        break;
      }
      case 8:
        for (let at = 2; at < body.length; ) {
          const [topic, end] = field(body, at);
          client.topics.add(topic.toString());
          at = end + 1;
        }
        socket.send(Buffer.from([0x90, 3, body[0], body[1], 0]));
        break;
      case 12:
        socket.send(Buffer.from([0xd0, 0]));
        break;
      case 14:
        client.will = null;
        socket.close();
        break;
    }
  };

  /** 유언도 다른 메시지처럼 구독한 사람 모두에게 보낸다. */
  const lastWords = ({ topic, message }) => {
    const name = Buffer.from(topic);
    const length = 2 + name.length + message.length;
    const size = [];
    for (let rest = length; ; ) {
      size.push((rest & 127) | (rest > 127 ? 128 : 0));
      rest >>= 7;
      if (!rest) break;
    }
    publish(topic, Buffer.concat([Buffer.from([0x30, ...size, name.length >> 8, name.length & 255]), name, message]));
  };

  server.on('connection', (socket) => {
    const client = { topics: new Set(), will: null };
    clients.set(socket, client);
    let buffer = Buffer.alloc(0);
    socket.on('message', (data) => {
      buffer = Buffer.concat([buffer, data]);
      for (;;) {
        let length = 0;
        let shift = 0;
        let at = 1;
        for (;;) {
          if (at >= buffer.length) return;
          const byte = buffer[at++];
          length |= (byte & 127) << shift;
          shift += 7;
          if (!(byte & 128)) break;
        }
        if (buffer.length < at + length) return;
        const whole = buffer.subarray(0, at + length);
        buffer = buffer.subarray(at + length);
        handle(socket, client, whole, whole.subarray(at));
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      clients.delete(socket);
      if (client.will) lastWords(client.will);
    });
  });

  return {
    url: `ws://127.0.0.1:${server.address().port}`,
    stats,
    /** 지금 접속해 있는 소켓의 수 */
    get size() {
      return clients.size;
    },
    /** 모든 접속을 갑자기 끊는다. 서버는 계속 열려 있다. */
    cut: () => server.clients.forEach((socket) => socket.terminate()),
    close: () => {
      server.clients.forEach((socket) => socket.terminate());
      server.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const broker = await openBroker({ port: Number(process.argv[2] ?? 9001) });
  console.log(`${broker.url} 에서 기다립니다. 개발 서버의 주소 뒤에 ?relay=${broker.url} 를 붙이세요.`);
}
