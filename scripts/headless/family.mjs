/**
 * 여러 명이 한 방에서 노는 것을 처음부터 끝까지 시험한다. 프로세스 하나가 한 사람의 브라우저가 되고,
 * broker.mjs의 작은 서버를 거쳐 실제와 똑같이 암호화된 메시지를 주고받는다. 화면은 그리지 않는다.
 * 사용법: node scripts/headless/family.mjs [사람 수=8] [--scenes core,play] [--map village] [--verbose]
 * 이야기는 scenes/<이름>.mjs에 있고, 기본 함수가 아래의 kit을 받는다.
 */
import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const option = (name, fallback) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : fallback);
const verbose = process.argv.includes('--verbose');

// ───── 한 사람의 브라우저 ─────

async function client({ relay, hash, storage }) {
  const { boot } = await import('./boot.mjs');
  const app = await boot({ nogl: true, relay, hash, storage, width: 390, height: 844, touch: true });
  const { env, find } = app;
  const { loader } = app;
  const { MIDNIGHT, SHOW_RATE } = await loader.load('/src/world/timeline.ts');
  const { furnish } = await loader.load('/src/world/indoors/plan.ts');
  const { outward } = await loader.load('/src/world/indoors/site.ts');
  const { figureIds } = await loader.load('/src/player/family.ts');
  const { setNewYearIn } = await loader.load('/src/game/new-year.ts');
  const frames = { count: 0, spent: 0, slowest: [] };
  const crossed = { midnight: 0, sunrise: 0 };
  let last = performance.now();
  let clock = 0;
  setInterval(() => {
    const now = performance.now();
    env.frame(now - last);
    last = now;
    const spent = performance.now() - now;
    frames.count++;
    frames.spent += spent;
    frames.slowest.push(spent);
    const { shown } = app.debug.clock;
    if (clock < MIDNIGHT && shown >= MIDNIGHT) crossed.midnight = Date.now();
    if (clock < 1 && shown >= 1) crossed.sunrise = Date.now();
    clock = shown;
  }, 1000 / 30);
  const launches = { fireworks: [], lanterns: [] };
  const round = (v) => Math.round(v * 100) / 100;
  const flat = ({ x, z }) => [round(x), round(z)];
  const commands = {
    look(figure, tint) {
      find(`.figures input[value="${figureIds[figure]}"]`).click();
      find(`.swatches input[value="${tint}"]`).click();
    },
    enter(name) {
      app.enter(name);
      const { fireworks, fleet } = app.debug.session.play;
      const [shoot, launch] = [fireworks.launch.bind(fireworks), fleet.launch.bind(fleet)];
      fireworks.launch = (...args) => (launches.fireworks.push(args[2]), shoot(...args));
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
    /** 바라보는 방향으로 끝까지 민다. */
    run(heading) {
      app.debug.rig.face(heading);
      app.debug.input.move.set(0, 1);
    },
    type(selector, text) {
      find('#ui').querySelector(selector).value = text;
    },
    sky(scene) {
      const { clock: sky, session } = app.debug;
      sky.choose(scene);
      session.sync.sendClock(sky.data);
    },
    /** 새해 0시까지 seconds초 남은 때로 옮긴다. */
    nearMidnight(seconds) {
      const { clock: sky, session } = app.debug;
      sky.choose('show');
      sky.value = MIDNIGHT - seconds * SHOW_RATE;
      session.sync.sendClock(sky.data);
    },
    /** 진짜 새해까지 seconds초 남은 때로 옮긴다. */
    newYearIn: (seconds) => setNewYearIn(seconds),
    /** 새해 카운트다운 행사가 어디까지 왔는지 알려 준다. */
    gala() {
      const { choice, crowd, photo, lit, over, view, center, bell } = app.debug.gala.debug;
      const { x, z } = app.debug.walker.motion.position;
      return { choice, others: crowd?.count ?? null, fans: crowd?.fans.size ?? 0, photo, lit, over, bell: bell !== null, invited: view.posterOpen, away: round(Math.hypot(x - center.x, z - center.z)), sky: app.debug.clock.celebrating, drones: window.game.world.clock.gala !== null, card: find('#ui .gala-card') !== null, pill: find('#ui .gala-pill').hidden ? '' : find('#ui .gala-pill').textContent };
    },
    /** 다른 가족의 목록에서 그 사람 옆으로 간다. */
    beside(id) {
      app.press('목록 열기');
      const button = find(`#ui .people [data-id="${id}"]`);
      if (!button) throw new Error(`${id}에게 갈 수 없습니다: ${find('#ui').textContent}`);
      button.click();
    },
    /** 화면에서 그 가족을 누르고, 나온 일 가운데 이름에 label이 들어 있는 것을 고른다. */
    toward(id, label) {
      const { crew, session } = app.debug;
      const member = crew.member(id);
      const actions = member ? session.play.activities.flatMap((activity) => activity.toward?.(member) ?? []) : [];
      const action = actions.find((item) => item.label.includes(label));
      if (!action) throw new Error(`'${label}'을 고를 수 없습니다: ${actions.map((item) => item.label).join(', ')}`);
      action.act(true);
      return actions.map((item) => item.label);
    },
    /** 가까이 있는 것 가운데 이름에 label이 들어 있는 것을 쓴다. */
    use(label) {
      const { session, walker } = app.debug;
      const prompts = session.play.activities.flatMap((activity) => [...(activity.prompts?.(walker.motion.position) ?? [])]);
      const prompt = prompts.find((item) => item.label.includes(label));
      if (!prompt) throw new Error(`'${label}'이 없습니다: ${prompts.map((item) => item.label).join(', ')}`);
      prompt.act();
      return prompt.label;
    },
    /** 방에서 문이나 물건, 자리의 앞을 알려 준다. */
    room(kind, thing) {
      const site = window.game.world.rooms.sites.find((one) => one.kind === kind);
      const put = (x, z) => ({ at: flat(outward(site, x, z)), heading: site.angle + Math.PI, id: site.id, name: site.name });
      if (thing === 'door') return put(site.door.x, 2);
      const { things, seats } = furnish(site, false);
      if (typeof thing === 'number') return put(seats[thing].x, seats[thing].z + 0.3);
      const found = things.find((one) => one.kind === thing);
      return put(found.x, Math.min(-0.5, found.z + 0.7));
    },
    /** kind가 있는 건물의 승강기. 칸 앞과, 칸에서 나와 두 걸음 간 자리, 멈추는 층들을 알려 준다. */
    lift(kind) {
      const { cabin, stops } = window.game.world.rooms.sites.find((one) => one.kind === kind).lift;
      return { cabin: cabin.id, front: flat(outward(cabin, 0, 1)), heading: cabin.angle, stops: stops.map(({ site, label }) => ({ id: site.id, y: round(site.y), kind: site.kind, label })) };
    },
    /** 놀거리의 값을 읽는다. */
    peek: (path) => JSON.parse(JSON.stringify(path.split('.').reduce((object, name) => object[name], app.debug.session.play) ?? null)),
    /** 놀거리에 딸린 함수를 직접 부른다. 버튼이 없는 화면을 시험할 때 쓴다. */
    call(path, ...args) {
      const names = path.split('.');
      const method = names.pop();
      const target = names.reduce((object, name) => object[name], app.debug.session.play);
      return target[method](...args) ?? null;
    },
    spot: (name) => flat(window.game.world.spots[name]),
    pouch: (index) => flat(window.game.world.pouches[index]),
    storage: () => Object.fromEntries(Array.from({ length: env.window.localStorage.length }, (_, i) => env.window.localStorage.key(i)).map((key) => [key, env.window.localStorage.getItem(key)])),
    /** 휴대폰을 잠그거나 다시 켠다. */
    hide(hidden) {
      Object.defineProperty(env.window.document, 'hidden', { value: hidden, configurable: true });
      env.window.document.dispatchEvent(new env.window.Event('visibilitychange'));
    },
    /** 창을 닫을 때처럼 작별 인사를 한다. */
    close() {
      env.window.dispatchEvent(new env.window.Event('pagehide'));
      return null;
    },
    cost() {
      const sorted = frames.slowest.sort((a, b) => a - b);
      const result = { average: round(frames.spent / Math.max(1, frames.count)), p95: round(sorted[Math.floor(sorted.length * 0.95)] ?? 0), frames: frames.count };
      frames.count = frames.spent = 0;
      frames.slowest = [];
      return result;
    },
    state() {
      const { mode, walker, session, crew, clock: sky } = app.debug;
      const { sync, play } = session;
      return {
        mode,
        id: sync.id,
        status: sync.status,
        host: sync.host,
        me: sync.me,
        peers: sync.peers.map(({ id, profile }) => ({ id, ...profile })),
        at: flat(walker.motion.position),
        place: walker.place,
        clip: walker.held,
        family: Object.fromEntries(crew.family.map(({ id, player }) => [id, { at: flat(player.position), place: player.place, item: player.item, lead: player.lead, speed: round(player.speed), floor: player.floor, y: round(player.position.y) }])),
        rides: play.rides.list.map(({ body }) => ({ at: flat(body.position), heading: round(body.heading), speed: round(body.speed), y: round(body.position.y), gear: body.gear })),
        bikes: play.bikes.list.map(({ body, down }) => ({ at: flat(body.position), speed: round(body.speed), down })),
        here: play.visits.here?.id ?? null,
        floor: session.stage.world.terrain.floor,
        y: round(walker.motion.position.y),
        lifts: Object.fromEntries(session.stage.world.rooms.sites.filter(({ kind, lift }) => kind === 'cabin' && (lift.at > 0 || lift.open < 1)).map(({ id, y, lift }) => [id, { at: lift.at, open: round(lift.open), y: round(y) }])),
        autopilot: play.rides.autopilot,
        lead: play.hands.lead,
        shared: sync.shared,
        letters: sync.letters.map(({ text }) => text),
        clock: Math.round(sky.shown * 1e4) / 1e4,
        crossed,
        launches: { fireworks: [...launches.fireworks], lanterns: [...launches.lanterns] },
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

/** 브라우저 하나를 연다. */
async function openClient(settings) {
  const child = fork(self, ['--client', JSON.stringify(settings)], {
    stdio: ['ignore', verbose ? 'inherit' : 'ignore', 'inherit', 'ipc'],
    env: { ...process.env, WORLD_MAP: option('map', process.env.WORLD_MAP ?? 'gwangalli') },
  });
  const waiting = new Map();
  let count = 0;
  await new Promise((resolve, reject) => {
    child.on('message', (message) => {
      if (message.ready) resolve();
      const wait = waiting.get(message.id);
      if (!wait) return;
      waiting.delete(message.id);
      if (message.error) wait.reject(new Error(message.error));
      else wait.resolve(message.value);
    });
    child.once('exit', () => {
      reject(new Error('프로세스가 먼저 끝났습니다'));
      for (const { reject: fail } of waiting.values()) fail(new Error('프로세스가 끝났습니다'));
    });
  });
  const call = (name, ...args) =>
    new Promise((resolve, reject) => {
      const id = ++count;
      waiting.set(id, { resolve, reject });
      child.send({ id, name, args });
    });
  return new Proxy({ kill: () => child.kill('SIGKILL') }, { get: (target, key) => target[key] ?? (key === 'then' ? undefined : (...args) => call(key, ...args)) });
}

// ───── 시험 ─────

const NAMES = ['민루', '할머니', '하나', '두리', '세찬', '네모', '다온', '여울', '아홉째'];

async function main() {
  const { openBroker } = await import('./broker.mjs');
  const broker = await openBroker();
  const started = performance.now();
  const size = Number(process.argv[2]) || 8;
  const kit = {
    size,
    broker,
    /** 지금 방에 있는 사람들 */
    people: [],
    hash: '',
    passed: 0,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    near: ([ax, az], [bx, bz], gap) => Math.hypot(ax - bx, az - bz) < gap,
    states: () => Promise.all(kit.people.map((side) => side.state())),
    title: (text) => console.log(`\n${text}`),
    pass(label) {
      kit.passed++;
      console.log(`  통과  ${label}`);
    },
    /** 새 창을 연다. 아직 방에 들어가지 않는다. */
    async open({ hash = kit.hash, storage = {} } = {}) {
      return openClient({ relay: broker.url, hash, storage });
    },
    /** 새 창을 열고 들어가서 people에 넣는다. */
    async join(index, options) {
      const side = await kit.open(options);
      if (index < 8) await side.look(index % 8, index % 8);
      await side.enter(NAMES[index]);
      side.label = NAMES[index];
      kit.people.push(side);
      return side;
    },
    /** 모든 화면의 상태가 조건에 맞을 때까지 기다린다. check는 상태의 배열을 받는다. */
    async until(label, check, seconds = 8) {
      const limit = performance.now() + seconds * 1000;
      for (;;) {
        const states = await kit.states();
        let why = '';
        let ok = false;
        try {
          ok = check(states);
        } catch (error) {
          why = error.message;
        }
        if (ok) {
          kit.pass(label);
          return states;
        }
        if (performance.now() > limit) {
          console.error(`  실패  ${label} ${why}`);
          states.forEach(({ text, buttons, shared, letters, peers, launches, ...state }, i) => console.error(i, JSON.stringify(state), JSON.stringify(shared.vehicles), peers.map(({ name, tint }) => `${name}${tint}`).join(), verbose ? text : ''));
          throw new Error(label);
        }
        await kit.sleep(60);
      }
    },
    /** 버튼이 나타나면 누른다. */
    async press(side, text, seconds = 6) {
      const limit = performance.now() + seconds * 1000;
      for (;;) {
        try {
          return await side.press(text);
        } catch (error) {
          if (performance.now() > limit) throw error;
          await kit.sleep(80);
        }
      }
    },
    async answer(side, text) {
      for (let i = 0; ; i++) {
        try {
          return await side.answer(text);
        } catch (error) {
          if (i > 60) throw error;
          await kit.sleep(80);
        }
      }
    },
    /** 모두 한 놀거리 앞에 모인다. gap(m) 간격으로 z축을 따라 늘어선다. */
    async gather(spot, { dx = 0, dz = 0, gap = 0.8, heading = Math.PI / 2, people = kit.people } = {}) {
      const [x, z] = await people[0].spot(spot);
      await Promise.all(people.map((side, i) => side.go(x + dx, z + dz + (i - (people.length - 1) / 2) * gap, heading)));
      await kit.sleep(500);
    },
    /** 화면마다 한 프레임을 계산하는 데 걸린 시간과, 서버를 지나간 메시지의 수를 잰다. */
    async measure(label, seconds) {
      await Promise.all(kit.people.map((side) => side.cost()));
      const before = { ...broker.stats };
      await kit.sleep(seconds * 1000);
      const costs = await Promise.all(kit.people.map((side) => side.cost()));
      const rate = (key) => (broker.stats[key] - before[key]) / seconds;
      const average = costs.reduce((sum, cost) => sum + cost.average, 0) / costs.length;
      console.log(`  측정  ${label}: 한 프레임 평균 ${average.toFixed(2)} ms (가장 느린 화면의 95% ${Math.max(...costs.map(({ p95 }) => p95)).toFixed(2)} ms), 서버를 지나는 메시지 1초에 ${rate('published').toFixed(1)}개, ${(rate('bytes') / 1024).toFixed(1)} KB`);
      return costs;
    },
  };
  const names = (option('scenes', '') || ['core', 'play'].filter((name) => existsSync(new URL(`./scenes/${name}.mjs`, import.meta.url))).join()).split(',');
  try {
    const first = await kit.open({ hash: '' });
    await first.look(0, 0);
    kit.hash = await first.enter(NAMES[0]);
    first.label = NAMES[0];
    kit.people.push(first);
    if (!/^#\w{10}\.\w{20}\.[gvj]$/.test(kit.hash)) throw new Error(`초대 링크가 이상합니다: ${kit.hash}`);
    await Promise.all(Array.from({ length: size - 1 }, (_, i) => kit.join(i + 1)));
    for (const name of names) {
      const { default: play } = await import(`./scenes/${name}.mjs`);
      await play(kit);
    }
    const { published, bytes, largest, leaked } = broker.stats;
    if (leaked) throw new Error('서버가 읽을 수 있는 내용이 있습니다');
    const seconds = (performance.now() - started) / 1000;
    console.log(`\n모두 ${kit.passed}가지 통과 (${size}명, ${seconds.toFixed(0)}초). 서버를 지나간 메시지 ${published}개, 평균 ${Math.round(bytes / published)}바이트, 가장 큰 것 ${largest}바이트. 모두 잠겨 있음`);
  } catch (error) {
    console.error(verbose ? error : error.message);
    process.exitCode = 1;
  }
  for (const side of kit.people) side.kill();
  await broker.close();
  process.exit();
}

if (process.argv[2] === '--client') await client(JSON.parse(process.argv[3]));
else await main();
