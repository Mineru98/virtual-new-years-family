/**
 * 두 사람이 한 방에서 노는 것을 처음부터 끝까지 시험한다. 두 개의 프로세스가 각각 한 사람의 브라우저가 되고,
 * 이 파일이 연 작은 MQTT 서버를 거쳐 실제와 똑같이 암호화된 메시지를 주고받는다. 화면은 그리지 않는다.
 * 사용법: node scripts/headless/duo.mjs [--verbose]
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const verbose = process.argv.includes('--verbose');

if (process.argv[2] === '--client') await client();
else await main();

// ───── 한 사람의 브라우저 ─────

async function client() {
  const { boot } = await import('./boot.mjs');
  const [, , , relay, hash] = process.argv;
  const app = await boot({ nogl: true, relay, hash, width: 390, height: 844, touch: true });
  const { env, find } = app;
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    env.frame(now - last);
    last = now;
  }, 1000 / 30);
  const launches = { fireworks: 0, lanterns: [] };
  const round = (v) => Math.round(v * 100) / 100;
  const flat = ({ x, z }) => [round(x), round(z)];
  const commands = {
    enter(name) {
      app.enter(name);
      const { play } = app.debug.session;
      const { fireworks, fleet } = play;
      const [shoot, launch] = [fireworks.launch.bind(fireworks), fleet.launch.bind(fleet)];
      fireworks.launch = (...args) => (launches.fireworks++, shoot(...args));
      fleet.launch = (at, wish, ...rest) => (wish && launches.lanterns.push(wish), launch(at, wish, ...rest));
      return env.window.location.hash;
    },
    press: (text) => app.press(text),
    answer(text) {
      const button = [...find('#ui').querySelectorAll('.ask button')].find((item) => item.textContent === text);
      if (!button) throw new Error(`'${text}'라고 답할 수 없습니다`);
      button.click();
    },
    go: (x, z, heading) => app.go(x, z, heading),
    stick: (x, y) => app.debug.input.move.set(x, y),
    type(selector, text) {
      find('#ui').querySelector(selector).value = text;
    },
    car: () => app.debug.session.play.car.call(),
    write: () => app.debug.session.play.letters.write(),
    sky(scene) {
      const { clock, session } = app.debug;
      clock.choose(scene);
      session.sync.sendClock(clock.data);
    },
    spot: (name) => flat(window.game.world.spots[name]),
    pouch: (index) => flat(window.game.world.pouches[index]),
    state() {
      const { mode, walker, session, remote, clock } = app.debug;
      const { sync, play } = session;
      const { body, autopilot } = play.car;
      return {
        mode,
        status: sync.status,
        host: sync.host,
        me: sync.me,
        partner: sync.partner,
        at: flat(walker.motion.position),
        place: walker.place,
        remote: remote?.active ? { at: flat(remote.position), place: remote.place, item: remote.item, speed: round(remote.speed) } : null,
        car: { at: flat(body.position), speed: round(body.speed), autopilot },
        hands: play.hands.role,
        shared: sync.shared,
        letters: sync.letters.map(({ text }) => text),
        clock: round(clock.shown),
        launches,
        text: find('#ui').textContent,
        buttons: [...find('#ui').querySelectorAll('button')].filter((b) => !b.hidden && !b.closest('[hidden]')).map((b) => `${b.textContent}|${b.getAttribute('aria-label') ?? ''}`),
      };
    },
  };
  process.on('message', ({ id, name, args }) => {
    try {
      process.send({ id, value: commands[name](...args) ?? null });
    } catch (error) {
      process.send({ id, error: error.message });
    }
  });
  process.on('disconnect', () => process.exit(0));
  process.send({ ready: true });
}

// ───── 시험 ─────

/** QoS 0 발행과 구독만 하는 MQTT 3.1.1 서버 */
async function openBroker() {
  const { WebSocketServer } = await import('ws');
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1', handleProtocols: (protocols) => (protocols.has('mqtt') ? 'mqtt' : false) });
  await new Promise((resolve) => server.once('listening', resolve));
  const topics = new Map();
  const stats = { published: 0, bytes: 0, largest: 0, leaked: false, topics: new Set() };
  server.on('connection', (socket) => {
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
        const body = buffer.subarray(at, at + length);
        buffer = buffer.subarray(at + length);
        const type = whole[0] >> 4;
        if (type === 1) socket.send(Buffer.from([0x20, 2, 0, 0]));
        else if (type === 8) {
          const topic = body.subarray(4, 4 + body.readUInt16BE(2)).toString();
          topics.set(socket, topic);
          socket.send(Buffer.from([0x90, 3, body[0], body[1], 0]));
        } else if (type === 12) socket.send(Buffer.from([0xd0, 0]));
        else if (type === 3) {
          const topic = body.subarray(2, 2 + body.readUInt16BE(0)).toString();
          stats.published++;
          stats.bytes += whole.length;
          stats.largest = Math.max(stats.largest, whole.length);
          stats.topics.add(topic);
          stats.leaked ||= /민루|하나|pose|hello/.test(body.toString());
          for (const [other, wanted] of topics) if (wanted === topic && other.readyState === 1) other.send(whole);
        }
      }
    });
    socket.on('close', () => topics.delete(socket));
  });
  return { url: `ws://127.0.0.1:${server.address().port}`, stats, cut: () => server.clients.forEach((socket) => socket.terminate()), close: () => server.close() };
}

async function open(relay, hash) {
  const child = fork(fileURLToPath(import.meta.url), ['--client', relay, hash], { stdio: ['ignore', verbose ? 'inherit' : 'ignore', 'inherit', 'ipc'] });
  const waiting = new Map();
  let count = 0;
  const ready = new Promise((resolve, reject) => {
    child.on('message', (message) => {
      if (message.ready) resolve();
      const wait = waiting.get(message.id);
      if (!wait) return;
      waiting.delete(message.id);
      if (message.error) wait.reject(new Error(message.error));
      else wait.resolve(message.value);
    });
    child.once('exit', () => reject(new Error('프로세스가 먼저 끝났습니다')));
  });
  await ready;
  const call = (name, ...args) =>
    new Promise((resolve, reject) => {
      const id = ++count;
      waiting.set(id, { resolve, reject });
      child.send({ id, name, args });
    });
  const side = new Proxy({ kill: () => child.kill('SIGKILL') }, { get: (target, key) => target[key] ?? (key === 'then' ? undefined : (...args) => call(key, ...args)) });
  return side;
}

async function main() {
  const broker = await openBroker();
  const started = performance.now();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const near = ([ax, az], [bx, bz], gap) => Math.hypot(ax - bx, az - bz) < gap;
  let a;
  let b;
  let passed = 0;

  const dump = (states) => states.forEach(({ text, ...state }, i) => console.error(i ? 'b' : 'a', JSON.stringify(state), verbose ? text : ''));

  /** 두 화면의 상태가 조건에 맞을 때까지 기다린다. */
  const until = async (label, check, seconds = 6) => {
    const limit = performance.now() + seconds * 1000;
    let states;
    for (;;) {
      states = [await a.state(), await b.state()];
      let ok = false;
      try {
        ok = check(...states);
      } catch {
        // 상대가 아직 보이지 않으면 다시 확인한다.
      }
      if (ok) {
        passed++;
        console.log(`  통과  ${label}`);
        return states;
      }
      if (performance.now() > limit) {
        console.error(`  실패  ${label}`);
        dump(states);
        throw new Error(label);
      }
      await sleep(50);
    }
  };
  /** 버튼이 나타나면 누른다. */
  const press = async (side, text, seconds = 5) => {
    const limit = performance.now() + seconds * 1000;
    for (;;) {
      try {
        await side.press(text);
        return;
      } catch (error) {
        if (performance.now() > limit) throw error;
        await sleep(80);
      }
    }
  };
  const answer = async (side, text) => {
    for (let i = 0; ; i++) {
      try {
        await side.answer(text);
        return;
      } catch (error) {
        if (i > 60) throw error;
        await sleep(80);
      }
    }
  };
  const gather = async (spot, dx = 0, gap = 0.6) => {
    const [x, z] = await a.spot(spot);
    await a.go(x + dx, z - gap, Math.PI / 2);
    await b.go(x + dx, z + gap, Math.PI / 2);
    await until(`${spot}에 모인다`, (A, B) => near(A.remote.at, B.at, 0.1) && near(B.remote.at, A.at, 0.1));
  };

  try {
    console.log('들어오기');
    a = await open(broker.url, '');
    const hash = await a.enter('민루');
    if (!/^#\w{10}\.\w{20}$/.test(hash)) throw new Error(`초대 링크가 이상합니다: ${hash}`);
    b = await open(broker.url, hash);
    await b.enter('하나');
    await until('서로를 찾고, 겹친 캐릭터가 나뉜다', (A, B) => A.partner?.name === '하나' && B.partner?.name === '민루' && A.me.who !== B.me.who && A.host !== B.host, 15);

    console.log('걷기와 손잡기');
    await a.stick(0, 1);
    await until('걷는 모습이 상대에게 보인다', (A, B) => B.remote.speed > 2 && A.remote.speed < 0.3);
    await a.stick(0, 0);
    await until('멈춘 자리가 같다', (A, B) => near(B.remote.at, A.at, 0.06));
    const [sx, sz] = await a.spot('spawnA');
    await a.go(sx, sz, 0);
    await b.go(sx + 0.9, sz, 0);
    await sleep(500);
    await press(a, '손잡기');
    await answer(b, '손잡기');
    await until('손을 잡는다', (A, B) => A.hands === 'lead' && B.hands === 'follow');
    await a.stick(0, 1);
    await sleep(1500);
    await a.stick(0, 0);
    await until('손을 잡은 채 함께 걸어왔다', (A, B) => near(A.at, B.at, 0.95) && A.at[1] > sz + 2);
    await press(b, '손 놓기');
    await until('손을 놓는다', (A, B) => !A.hands && !B.hands);

    console.log('자동차 데이트');
    const { car } = await a.state();
    await a.go(car.at[0], car.at[1] - 1.6, Math.PI / 2);
    await b.go(car.at[0], car.at[1] + 1.6, Math.PI / 2);
    await press(a, '운전하기');
    await press(b, '옆자리에 타기');
    await until('같은 차에 탄다', (A, B) => A.place === 1 && B.place === 2 && A.remote.place === 2 && B.remote.place === 1);
    await press(a, '자동');
    await until('옆자리의 화면에서도 차가 달리고, 늘 좌석에 앉아 있다', (A, B) => A.car.speed > 6 && B.car.speed > 6 && near(A.car.at, B.car.at, 4.5) && near(B.at, B.car.at, 1), 12);
    await press(b, '라디오');
    await until('라디오를 함께 듣는다', (A, B) => A.shared.radio === 1 && B.shared.radio === 1);
    await press(b, '손잡기');
    await answer(a, '손잡기');
    await until('차 안에서 손을 잡는다', (A, B) => A.hands && B.hands);
    await a.stick(0, -1);
    await sleep(4500);
    await a.stick(0, 0);
    await until('차가 멈추고 두 화면의 자리가 같다', (A, B) => Math.abs(A.car.speed) < 0.2 && Math.abs(B.car.speed) < 0.2 && near(A.car.at, B.car.at, 0.1) && !A.car.autopilot, 10);
    await press(b, '자리');
    await answer(a, '바꾸기');
    await until('자리를 바꾼다', (A, B) => A.place === 2 && B.place === 1 && A.remote.place === 1);
    await b.stick(0, 1);
    await until('바뀐 사람이 운전한다', (A, B) => B.car.speed > 3 && A.car.speed > 2.5 && near(A.at, A.car.at, 1));
    await b.stick(0, 0);
    await press(b, '차에서 내리기');
    await press(a, '차에서 내리기');
    await until('차가 선 다음에 둘 다 내린다', (A, B) => !A.place && !B.place && !A.remote.place && !B.remote.place, 15);
    await until('차가 선 자리를 함께 기억한다', (A, B) => A.shared.car.join() === B.shared.car.join() && near(A.car.at, B.car.at, 0.1));

    console.log('놀거리');
    await gather('campfire', -2.2);
    await Promise.all([press(a, '모닥불'), press(b, '모닥불')]);
    await until('모닥불 앞 서로 다른 자리에 앉는다', (A, B) => A.place !== B.place && [5, 6].includes(A.place) && [5, 6].includes(B.place) && A.remote.place === B.place);
    await Promise.all([press(a, '일어나기'), press(b, '일어나기')]);

    await gather('lanterns');
    await press(a, '등불');
    await a.type('input.wish', '올해도 함께');
    await press(a, '띄우기');
    await until('소원 등불이 상대에게도 뜬다', (A, B) => B.launches.lanterns.includes('올해도 함께'));
    await sleep(1500);
    await a.stick(0, -1);
    await sleep(700);
    await a.stick(0, 0);

    await gather('sparklers');
    await Promise.all([press(a, '불꽃막대'), press(b, '불꽃막대')]);
    await until('불꽃막대를 함께 든다', (A, B) => A.remote.item === 2 && B.remote.item === 2);
    await Promise.all([press(a, '끄기'), press(b, '끄기')]);

    await gather('fireworks');
    await press(b, '불꽃');
    await until('불꽃놀이가 두 화면에서 터진다', (A, B) => A.launches.fireworks === 1 && B.launches.fireworks === 1);

    await gather('bell', 0, 0.6);
    const [bx, bz] = await a.spot('bell');
    await a.go(bx - 0.6, bz - 1.6, 0);
    await b.go(bx + 0.6, bz - 1.6, 0);
    await sleep(400);
    await Promise.all([press(a, '새해 종'), press(b, '종')]);
    await until('종을 함께 치고 횟수가 같다', (A, B) => A.shared.strokes.join() === '1,1' && B.shared.strokes.join() === '1,1');
    await until('함께 친 종이 하나로 울린다', (A, B) => [A, B].every(({ text }) => text.includes('하나로 울려요')));
    await sleep(4000);

    await gather('foodtruck', 2.2);
    await Promise.all([press(a, '떡국'), press(b, '떡국')]);
    await until('떡국 그릇이 상대에게 보인다', (A, B) => A.remote.item === 5 && B.remote.item === 5);
    await until('둘 다 먹고 한 살을 더 먹는다', (A, B) => A.shared.bowls.join() === '1,1' && B.shared.bowls.join() === '1,1', 14);

    await gather('swing', 0.9);
    await press(a, '그네');
    await press(b, '그네');
    await until('그네에 나란히 앉는다', (A, B) => A.place + B.place === 7 && A.remote.place === B.place);
    await press(a, '구르기');
    await Promise.all([press(a, '내리기'), press(b, '내리기')]);

    await gather('benchSouth', 0.9);
    await press(a, '벤치');
    await press(b, '벤치');
    await until('벤치에 나란히 앉는다', (A, B) => A.place !== B.place && A.place > 6 && B.place > 6 && B.remote.place === A.place);
    await Promise.all([press(a, '일어나기'), press(b, '일어나기')]);

    await gather('cairn', -0.9);
    await press(a, '돌');
    await until('첫 돌이 올라간다', (A, B) => B.shared.cairn.stones.length === 1);
    await sleep(2500);
    await press(b, '돌');
    await until('번갈아 쌓은 돌탑이 같다', (A, B) => A.shared.cairn.stones.length === 2 && JSON.stringify(A.shared.cairn) === JSON.stringify(B.shared.cairn));

    await gather('kite');
    await press(a, '연');
    await until('연이 상대에게 보인다', (_, B) => B.remote.item === 3);
    await press(a, '연 거두기');
    await gather('pier', -1);
    await press(b, '갈매기');
    await until('갈매기에게 과자를 준다', (A) => A.remote.item === 4);
    await press(b, '그만');

    for (const [side, index] of [[a, 0], [b, 1]]) {
      const [x, z] = await side.pouch(index);
      await side.go(x + 0.5, z, 0);
      await press(side, '복주머니');
      await press(side, '고이 간직하기');
    }
    await until('하나씩 찾은 복주머니가 합쳐진다', (A, B) => A.shared.pouches === 3 && B.shared.pouches === 3);

    await a.write();
    await a.type('textarea', '새해에도 잘 부탁해');
    await press(a, '우체통에 넣기');
    await until('편지가 도착한다', (_, B) => B.letters.join() === '새해에도 잘 부탁해');

    await b.go(-60, 60, 0);
    await sleep(300);
    await b.car();
    await until('부른 차가 두 화면에서 같은 곳에 있다', (A, B) => near(A.car.at, B.car.at, 0.1) && A.shared.car.join() === B.shared.car.join());

    console.log('하늘');
    await b.sky('stars');
    await until('고른 하늘을 함께 본다', (A, B) => A.clock < 0.07 && B.clock < 0.07, 10);
    await a.sky('sunrise');
    await until('해가 함께 떠오르고 새해 인사가 나온다', (A, B) => A.clock >= 1 && B.clock >= 1 && [A, B].every(({ text }) => text.includes('새해 복 많이 받으세요')), 45);

    console.log('끊김과 재접속');
    broker.cut();
    await until('서버가 끊겨도 스스로 다시 이어진다', (A, B) => A.status === 'connected' && B.status === 'connected' && near(A.remote.at, B.at, 0.1), 25);
    b.kill();
    const alone = async () => {
      for (let i = 0; i < 200; i++) {
        if ((await a.state()).partner === null) return;
        await sleep(100);
      }
      throw new Error('상대가 사라진 것을 모릅니다');
    };
    await alone();
    passed++;
    console.log('  통과  상대가 갑자기 사라진 것을 안다');
    b = await open(broker.url, hash);
    await b.enter('하나');
    await until('같은 링크로 돌아오면 함께한 기록이 이어진다', (A, B) => A.partner && B.partner && B.shared.pouches === 3 && B.shared.strokes.join() === '1,1' && B.letters.length === 1 && Math.abs(A.clock - B.clock) < 0.02, 20);

    const { published, bytes, largest, leaked, topics } = broker.stats;
    if (leaked || topics.size !== 1 || ![...topics][0].startsWith('vny/')) throw new Error('서버가 읽을 수 있는 내용이 있습니다');
    const seconds = (performance.now() - started) / 1000;
    console.log(`\n모두 ${passed}가지 통과 (${seconds.toFixed(0)}초). 서버를 지나간 메시지 ${published}개, 평균 ${Math.round(bytes / published)}바이트, 가장 큰 것 ${largest}바이트, 1초에 ${(published / seconds).toFixed(1)}개. 모두 잠겨 있음`);
  } catch (error) {
    console.error(error.message);
    if (verbose) dump(await Promise.all([a.state(), b.state()]));
    process.exitCode = 1;
  }
  a?.kill();
  b?.kill();
  broker.close();
  process.exit();
}
