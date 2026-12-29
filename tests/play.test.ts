// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM } from '../src/game/activity';
import { PLACE } from '../src/game/seats';
import { total } from '../src/net/contract';
import { createFamily, type Side } from './tools/family';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Run = ReturnType<typeof createFamily>['run'];

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (side: Side) => side.walker.motion.position;

/** 모두 한 놀거리 앞에 늘어선다. */
const gather = (people: readonly Side[], run: Run, spot: keyof Side['world']['spots'], { dx = 0, dz = 0, gap = 0.6 } = {}) => {
  people.forEach((side, i) => {
    const { x, z } = side.world.spots[spot];
    side.go(x + dx, z + dz + (i - (people.length - 1) / 2) * gap);
  });
  run(0.8);
};

/** 가족을 눌렀을 때 나오는 일 가운데 하나를 고른다. */
const toward = (side: Side, other: Side, label: string) => {
  const member = side.sees(other);
  const actions = member ? side.play.activities.flatMap((activity) => activity.toward?.(member) ?? []) : [];
  const action = actions.find((item) => item.label.includes(label));
  if (!action) throw new Error(`'${label}'을 고를 수 없습니다: ${actions.map((item) => item.label).join()}`);
  action.act(true);
};

/** 누구도 겹쳐 서지 않는다. */
const apart = (people: readonly Side[], least: number) => {
  for (const [i, a] of people.entries()) for (const b of people.slice(i + 1)) expect(flat(at(a), at(b)), `${a.name} ${b.name}`).toBeGreaterThan(least);
};

describe('손잡기', () => {
  it('여섯 명이 한 줄로 손을 잡고, 앞장선 사람을 따라 걷는다', () => {
    const { people, run } = createFamily(6);
    const [first, ...rest] = people;
    const { x, z } = first.world.spots.spawn;
    people.forEach((side, i) => side.go(x, z + i * 0.9));
    run(0.6);
    // 누구를 눌러도 손이 남은 사람의 옆에 이어진다.
    for (const side of rest) {
      toward(side, first.play.hands.size > 3 ? people[people.indexOf(side) - 1] : first, '손잡기');
      run(0.5);
    }
    for (const side of people) expect(side.play.hands.size, side.name).toBe(6);
    expect(first.play.hands.role).toBe('lead');
    first.rig.face(Math.PI);
    first.input.move.set(0, 1);
    run(4);
    first.input.move.set(0, 0);
    run(1);
    expect(flat(at(first), { x, z })).toBeGreaterThan(6);
    for (const side of rest) {
      const leader = people.find(({ sync }) => sync.me.tint + 1 === side.play.hands.lead);
      expect(leader).toBeDefined();
      expect(flat(at(side), at(leader as Side))).toBeLessThan(1.1);
    }
    apart(people, 0.35);
    // 가운데 사람이 놓으면 그 뒤의 사람들끼리는 그대로 손을 잡고 있다.
    const middle = rest.find((side) => people.some((other) => other.play.hands.lead === side.sync.me.tint + 1)) as Side;
    middle.press('손 놓기');
    run(0.5);
    expect(middle.play.hands.role).toBeNull();
    expect(people.filter((side) => side.play.hands.role !== null).length).toBeGreaterThanOrEqual(3);
  });

  it('두 사람이면 먼저 걷는 쪽이 앞장서고, 한 사람이 나가면 손이 풀린다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    const { x, z } = a.world.spots.spawn;
    a.go(x, z, 0);
    b.go(x + 0.9, z, 0);
    run(0.5);
    toward(b, a, '손잡기');
    run(0.5);
    expect([a.play.hands.role, b.play.hands.role]).toEqual(['lead', 'follow']);
    b.input.move.set(0, 1);
    run(1.2);
    b.input.move.set(0, 0);
    run(0.5);
    expect([a.play.hands.role, b.play.hands.role]).toEqual(['follow', 'lead']);
    people.splice(0, 1);
    a.leave();
    run(2);
    expect(b.play.hands.role).toBeNull();
  });
});

describe('세배와 봉투', () => {
  it('절을 받은 두 사람에게만 묻고, 봉투는 절한 사람의 화면에서 열린다', () => {
    const { people, run } = createFamily(5);
    const [grandpa, grandma, child, ...others] = people;
    const { x, z } = grandpa.world.spots.spawn;
    grandpa.go(x, z, Math.PI / 2);
    grandma.go(x, z + 0.9, Math.PI / 2);
    child.go(x + 3, z + 0.4, -Math.PI / 2);
    others.forEach((side, i) => side.go(x - 4, z + i * 2));
    run(0.5);
    toward(child, grandpa, '세배하기');
    run(7.5);
    for (const side of [grandpa, grandma]) expect(side.ui.textContent).toContain(`${child.name} 님에게 세배를 받았어요`);
    for (const side of others) expect(side.ui.textContent).not.toContain('세배를 받았어요');
    grandpa.answer('덕담과 봉투 주기');
    grandpa.press('밥 잘 먹고');
    grandpa.press('봉투 주기');
    grandma.answer('고마워요');
    run(4.5);
    expect(child.ui.querySelector('.gift .handwriting')?.textContent).toContain('밥 잘 먹고');
    expect(child.ui.querySelector('.gift')?.textContent).toContain(grandpa.name);
    for (const side of [grandma, ...others]) expect(side.ui.querySelector('.gift')).toBeNull();
    child.press('고맙습니다');
    run(1);
    expect(child.game.debug.mode).toBe('play');
  });

  it('다른 창을 보고 있으면 봉투가 기다렸다가 차례로 열린다', () => {
    const { people, run } = createFamily(3);
    const [a, b, c] = people;
    a.play.letters.write();
    for (const side of [b, c]) (side.play.bows as unknown as { give: (ids: string[], text: string) => void }).give([a.id], `${side.name}의 덕담`);
    run(4);
    expect(a.ui.querySelector('.gift')).toBeNull();
    a.press('닫기');
    run(3);
    expect(a.ui.querySelector('.gift .handwriting')?.textContent).toBe('하나의 덕담');
    a.press('고맙습니다');
    run(3);
    expect(a.ui.querySelector('.gift .handwriting')?.textContent).toBe('두리의 덕담');
  });
});

describe('함께 앉아서 놀기', () => {
  it('여덟 명이 한꺼번에 모닥불에 앉아도 자리가 겹치지 않고, 가래떡을 나눈다', () => {
    const { people, run } = createFamily(8);
    gather(people, run, 'campfire', { dx: -2.2, gap: 0.4 });
    for (const side of people) side.press('모닥불에 둘러앉기');
    run(6);
    expect(new Set(people.map(({ walker }) => walker.place))).toEqual(new Set(Array.from({ length: 8 }, (_, i) => PLACE.fire + i)));
    apart(people, 0.5);
    const [a] = people;
    a.press('가래떡 굽기');
    run(6);
    a.press('가래떡 꺼내기');
    run(0.3);
    a.press('님에게 주기');
    run(0.5);
    expect(people.filter(({ ui }) => ui.textContent?.includes(`${a.name} 님이 구운 가래떡을 건넸어요`))).toHaveLength(1);
    for (const side of people) side.press('일어나기');
    run(1);
    for (const side of people) expect(side.walker.place).toBe(0);
  });

  it('그네의 흔들림이 타지 않은 사람의 화면에서도 같다', () => {
    const { people, run } = createFamily(3);
    const [a, b, c] = people;
    gather(people, run, 'swing', { dx: 0.9 });
    a.press('그네 타기');
    run(0.5);
    b.press('그네 타기');
    run(0.5);
    expect(new Set([a.walker.place, b.walker.place])).toEqual(new Set([PLACE.swing, PLACE.swing + 1]));
    // 자리가 없으면 기다려 달라고 알려 준다.
    c.press('그네 타기');
    expect(c.walker.place).toBe(0);
    expect(c.ui.textContent).toContain('그네에 두 명이 타고 있어요');
    let most = 0;
    for (let i = 0; i < 4; i++) {
      a.press('구르기');
      run(1.3, () => (most = Math.max(most, Math.abs(c.world.part('swing.seat')?.rotation.x ?? 0))));
    }
    run(1.5);
    expect(most).toBeGreaterThan(0.08);
    const angles = people.map(({ world }) => world.part('swing.seat')?.rotation.x ?? 0);
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(0.06);
  });
});

describe('윷놀이', () => {
  it('다섯 명이 두 편으로 앉아 한 판을 끝내고, 구경하는 사람에게도 결과를 알려 준다', { timeout: 60000 }, () => {
    const { people, run } = createFamily(6);
    const watcher = people[5];
    const players = people.slice(0, 5);
    gather(people, run, 'yut', { dx: 2.3 });
    for (const side of players) {
      side.press('윷놀이 하기');
      run(0.4);
    }
    const team = (side: Side) => (side.walker.place - PLACE.mat < 4 ? 0 : 1);
    expect(new Set(players.map(({ walker }) => walker.place)).size).toBe(5);
    expect(players.filter((side) => team(side) === 0).length).toBe(3);
    const yut = () => watcher.sync.shared.yut;
    let turns = 0;
    while ((yut()?.winner ?? -1) < 0) {
      const turn = yut()?.turn ?? 0;
      const step = yut()?.step ?? 0;
      const waiting = players.find((side) => team(side) !== turn) as Side;
      const player = players.find((side) => team(side) === turn) as Side;
      // 차례가 아닌 편은 던질 수 없다.
      const button = [...waiting.ui.querySelectorAll('button')].find(({ textContent }) => textContent === '윷 던지기');
      expect(button?.disabled).toBe(true);
      player.press((yut()?.left ?? 1) > 0 ? '윷 던지기' : '번 말이 갈 곳');
      run(3.2);
      expect(yut()?.step).toBe(step + 1);
      for (const side of people) expect(side.sync.shared.yut).toEqual(yut());
      if (++turns > 300) throw new Error('끝나지 않습니다');
    }
    for (const side of people) expect(side.ui.textContent, side.name).toContain('편이 이겼어요');
    players[4].press('한 판 더');
    run(1);
    expect(yut()).toMatchObject({ winner: -1, throws: [], pieces: [[0, 0], [0, 0]] });
    for (const side of players) side.press('일어나기');
    run(1);
    for (const side of players) expect([side.walker.place, side.game.debug.mode]).toEqual([0, 'play']);
  });

  it('혼자서도 두 편을 번갈아 둘 수 있고, 상대편이 모두 일어나면 대신 던질 수 있다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    gather(people, run, 'yut', { dx: 2.3 });
    for (const side of people) {
      side.press('윷놀이 하기');
      run(0.4);
    }
    const throwing = () => [...a.ui.querySelectorAll('button')].find(({ textContent }) => textContent === '윷 던지기')?.disabled === false;
    // 홍 편의 차례가 될 때까지 둔다.
    for (let i = 0; i < 40 && (a.sync.shared.yut?.turn ?? 0) === 0; i++) {
      a.press((a.sync.shared.yut?.left ?? 1) > 0 ? '윷 던지기' : '번 말이 갈 곳');
      run(3.2);
    }
    expect(a.sync.shared.yut?.turn).toBe(1);
    expect(throwing()).toBe(false);
    b.press('일어나기');
    run(1);
    expect(throwing()).toBe(true);
  });
});

describe('다 함께 하는 새해맞이', () => {
  it('늦게 도착한 소식 때문에 같은 자리에 서면 한 사람만 옆으로 옮긴다', () => {
    const { people, run } = createFamily(3);
    const [a, b] = people;
    for (const [spot, label] of [['foodtruck', '떡국 한 그릇 먹기'], ['bell', '치기']] as const) {
      gather(people, run, spot, { gap: 0.4 });
      a.press(label);
      run(1.2);
      const { x, z } = at(a);
      gather([b], run, spot, { dz: 0.4 });
      b.press(label);
      run(0.7);
      // 두 사람이 서로를 보지 못한 채 같은 자리를 골랐다고 하자.
      at(b).set(x, at(b).y, z);
      run(1.6);
      expect(flat(at(a), { x, z }), spot).toBeLessThan(0.1);
      expect(flat(at(a), at(b)), spot).toBeGreaterThan(0.4);
      run(9);
    }
  });

  it('다섯 명이 함께 친 종은 하나로 크게 울리고, 횟수는 다섯이 오른다', () => {
    const { people, run } = createFamily(5);
    gather(people, run, 'bell', { gap: 0.4 });
    for (const side of people) side.press('치기');
    run(1.4);
    for (const side of people) {
      expect(total(side.sync.shared.strokes)).toBe(5);
      const rings = side.heard.filter((line) => line.startsWith('bell '));
      expect(rings).toHaveLength(1);
      expect(Number(rings[0].split(' ')[2])).toBe(1);
      expect(side.ui.textContent).toContain('5명의 종소리가 하나로 울려요');
    }
    run(5);
    people[0].press('치기');
    run(1.4);
    // 혼자 친 종은 작게 울린다.
    expect(people[3].heard.filter((line) => line.startsWith('bell ')).at(-1)).toMatch(/ 0$/);
  });

  it('서른세 번을 채우면 모든 화면에서 한 번만 축하한다', () => {
    const { people, run } = createFamily(3);
    const [a, b, c] = people;
    a.sync.update({ strokes: { [a.sync.me.key]: 31 } });
    gather(people, run, 'bell', { gap: 0.4 });
    const shows = people.map(({ play }) => vi.spyOn(play.fireworks, 'launch'));
    b.press('치기');
    c.press('치기');
    run(3);
    for (const [i, side] of people.entries()) {
      expect(total(side.sync.shared.strokes)).toBe(33);
      expect(side.ui.textContent).toContain('33번의 종소리가 모두 울렸어요');
      expect(shows[i]).toHaveBeenCalledTimes(11);
    }
    a.press('치기');
    run(3);
    for (const show of shows) expect(show).toHaveBeenCalledTimes(11);
  });

  it('떡국을 함께 먹으면 서로 다른 자리에 서고, 그릇을 모두 센다', () => {
    const { people, run } = createFamily(6);
    gather(people, run, 'foodtruck', { gap: 0.4 });
    for (const side of people) side.press('떡국 한 그릇 먹기');
    run(4);
    apart(people, 0.45);
    for (const side of people) for (const other of people) if (other !== side) expect(side.sees(other)?.player.item).toBe(ITEM.bowl);
    run(8);
    for (const side of people) {
      expect(total(side.sync.shared.bowls)).toBe(6);
      expect(side.walker.held).toBeNull();
      expect(side.ui.textContent).toContain('온 가족이 떡국을 먹고 한 살씩 더 먹었어요');
    }
  });

  it('가족사진은 버스에 탄 사람을 빼고 모두 모이고, 저마다 사진을 받는다', () => {
    const { people, run } = createFamily(6);
    const [rider, caller, ...rest] = people;
    const { body } = rider.rides.list[0];
    rider.go(body.position.x + Math.cos(body.heading) * 1.8, body.position.z - Math.sin(body.heading) * 1.8);
    run(0.5);
    rider.press('버스 운전하기');
    rest.forEach((side, i) => side.go(at(caller).x + 12 + i, at(caller).z + 9));
    run(1);
    caller.play.family.call();
    run(4);
    const family = [caller, ...rest];
    apart(family, 0.55);
    for (const side of family) expect(side.ui.querySelector('.group-photo'), side.name).not.toBeNull();
    expect(rider.ui.querySelector('.group-photo')).toBeNull();
    expect(rider.ui.textContent).toContain(`${caller.name} 님이 가족사진을 찍`);
    // 작은 사람들은 앞줄에 앉는다.
    expect(family.filter(({ walker }) => walker.held === 'sit-floor')).toHaveLength(2);
    rest[0].press('만세');
    run(0.3);
    for (const side of family) expect(side.ui.querySelector('.chip[aria-pressed="true"]')?.textContent).toBe('만세');
  });
});

describe('하늘과 바닷가에서', () => {
  it('소원을 적은 등불과 불꽃이 모두의 화면에 같은 모양으로 뜬다', () => {
    const { people, run } = createFamily(4);
    const lanterns = people.map(({ play }) => vi.spyOn(play.fleet, 'launch'));
    gather(people, run, 'lanterns');
    people[0].press('소원 등불 띄우기');
    (people[0].ui.querySelector('input.wish') as HTMLInputElement).value = '모두 건강하기';
    people[0].press('등불 띄우기');
    run(1);
    for (const launch of lanterns) expect(launch.mock.calls.filter(([, wish]) => wish === '모두 건강하기')).toHaveLength(1);
    // 띄운 사람은 등불이 떠오르는 것을 잠시 바라본다.
    run(7);
    gather(people, run, 'fireworks', { gap: 0.4 });
    const shells = people.map(({ play }) => vi.spyOn(play.fireworks, 'launch'));
    for (const side of people) side.press('불꽃 쏘아 올리기');
    run(6);
    const seen = shells.map(({ mock }) => mock.calls.map(([kind, , seed]) => `${kind}${seed}`).sort().join());
    expect(seen[0].split(',')).toHaveLength(4);
    for (const list of seen) expect(list).toBe(seen[0]);
  });

  it('불꽃막대와 연과 과자를 든 모습이 보이고, 나간 사람의 물건은 치워진다', () => {
    const { people, run } = createFamily(4);
    const [a, b, c] = people;
    gather(people, run, 'sparklers', { gap: 0.4 });
    for (const side of people) side.press('불꽃막대에 불 붙이기');
    run(1);
    expect(a.crew.family.every(({ player }) => player.item === ITEM.sparkler)).toBe(true);
    for (const side of people) side.press('불꽃막대 끄기');
    gather([a], run, 'kite');
    a.press('연 날리기');
    gather([b], run, 'pier', { dx: -1 });
    b.press('갈매기에게 과자 주기');
    run(1);
    expect([c.sees(a)?.player.item, c.sees(b)?.player.item]).toEqual([ITEM.kite, ITEM.bread]);
    people.splice(0, 1);
    a.leave();
    run(3);
    expect(c.sees(a)).toBeNull();
    expect(() => run(1)).not.toThrow();
  });

  it('갈매기는 과자를 들 때만 날아오고, 내리면 먼바다로 돌아가 하늘이 빈다', () => {
    const { people, run } = createFamily(2);
    const [a, b] = people;
    const flying = (side: Side) => side.world.group.getObjectByName('gulls')?.visible;
    run(20);
    expect([flying(a), flying(b)]).toEqual([false, false]);
    gather(people, run, 'pier', { dx: -1 });
    run(5);
    expect(flying(a)).toBe(false);
    a.press('갈매기에게 과자 주기');
    run(8);
    expect([flying(a), flying(b)]).toEqual([true, true]);
    a.press('그만 주기');
    run(40);
    expect([flying(a), flying(b)]).toEqual([false, false]);
  });

  it('번갈아 돌을 쌓으면 모두의 돌탑이 같다', () => {
    const { people, run } = createFamily(3);
    gather(people, run, 'cairn', { dx: -0.9, gap: 0.4 });
    for (let i = 0; i < 12; i++) {
      people[i % 3].press('돌');
      run(1.6);
    }
    for (const side of people) expect(side.sync.shared.cairn).toEqual(people[0].sync.shared.cairn);
    expect(people[0].sync.shared.cairn.stones).toHaveLength(12);
    expect(people[1].ui.textContent).toContain('돌탑을 다 쌓았어요');
    people[2].press('새 돌탑 쌓기');
    run(1.6);
    expect(people[0].sync.shared.cairn).toMatchObject({ round: 1, stones: [] });
  });

  it('복주머니는 찾은 사람의 이름을 알려 주고, 열두 개를 모으면 모두의 하늘에 금빛 불꽃이 오른다', () => {
    const { people, run } = createFamily(3);
    const [a, b, c] = people;
    const fire = vi.spyOn(c.play.fireworks, 'launch');
    a.world.pouches.forEach((spot, i) => {
      const finder = i % 2 ? b : a;
      finder.go(spot.x + 0.5, spot.z);
      run(0.8);
      finder.press('복주머니 열기');
      run(0.5);
      if (i < 11) expect(c.ui.textContent, `${i}`).toContain(`${finder.name} 님이`);
      finder.press('고이 간직하기');
      run(0.4);
    });
    for (const side of people) expect(side.sync.shared.pouches).toBe(2 ** 12 - 1);
    run(6);
    expect(fire).toHaveBeenCalled();
  });

  it('편지를 쓰면 가족 모두의 우체통에 도착하고, 쓴 사람의 이름이 보인다', () => {
    const { people, run } = createFamily(3);
    const [a, b, c] = people;
    a.play.letters.write();
    (a.ui.querySelector('textarea') as HTMLTextAreaElement).value = '새해에도 잘 부탁해요';
    a.press('우체통에 넣기');
    run(0.5);
    for (const side of [b, c]) expect(side.sync.letters.map(({ text }) => text)).toEqual(['새해에도 잘 부탁해요']);
    gather([b], run, 'mailbox', { dx: 0.8 });
    b.press('도착한 편지 읽기');
    run(0.3);
    expect(b.ui.textContent).toContain('새해에도 잘 부탁해요');
    expect(b.ui.querySelector('.sheet')?.textContent).toContain(a.name);
  });
});
