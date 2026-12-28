// @vitest-environment happy-dom
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM } from '../src/game/activity';
import { PLACE } from '../src/game/seats';
import { whereIs } from '../src/game/whereabouts';
import { changeShared, mergeShared, newShared } from '../src/net/shared';
import { outward, RoomMap, SEATS_PER_ROOM, type RoomKind, type RoomSite } from '../src/world/indoors/site';
import { menuOf, treats } from '../src/world/indoors/menu';
import { furnish } from '../src/world/indoors/plan';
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

const at = (side: Side) => side.walker.motion.position;
const roomOf = (side: Side, kind: RoomKind) => side.world.rooms.sites.find((site) => site.kind === kind) as RoomSite;
const things = (side: Side) => side.play.visits.prompts(at(side));
/** 가까이 있는 것 가운데 하나를 쓴다. */
const use = (side: Side, label: string) => {
  const found = things(side).find((prompt) => prompt.label.includes(label));
  if (!found) throw new Error(`${side.name}: '${label}'이 없습니다. 있는 것: ${things(side).map((prompt) => prompt.label).join()}`);
  found.act();
};
/** 방 안의 물건 앞에 선다. */
const stand = (side: Side, site: RoomSite, kind: string) => {
  const thing = furnish(site, false).things.find((item) => item.kind === kind);
  if (!thing) throw new Error(`${site.kind}에 ${kind}이 없습니다`);
  const p = outward(site, thing.x, Math.min(-0.5, thing.z + 0.7));
  side.go(p.x, p.z, site.angle + Math.PI);
};
/** 문밖에서 문으로 걸어 들어간다. */
const walkIn = (side: Side, site: RoomSite) => {
  const p = outward(site, site.door.x, 2);
  side.go(p.x, p.z, site.angle + Math.PI);
  side.input.move.set(0, 1);
};

describe('건물 안', () => {
  it('가게의 문으로 걸어 들어갔다가 걸어 나오고, 벽으로는 지나갈 수 없다', () => {
    const { people: [a, b], run } = createFamily(2);
    const cafe = roomOf(a, 'cafe');
    walkIn(a, cafe);
    run(2);
    a.input.move.set(0, 0);
    expect(a.play.visits.here?.id).toBe(cafe.id);
    run(0.6);
    expect(whereIs(b.sees(a)!, b.world.rooms)).toContain(cafe.name);
    // 옆 벽으로 계속 걸어도 방 안에 있다.
    a.rig.face(cafe.angle + Math.PI / 2);
    a.input.move.set(0, 1);
    run(3);
    expect(a.play.visits.here?.id).toBe(cafe.id);
    const back = outward(cafe, cafe.door.x, -1.5);
    a.go(back.x, back.z, cafe.angle);
    run(2);
    a.input.move.set(0, 0);
    expect(a.play.visits.here).toBeNull();
  });

  it('문이 벽에 있는 집은 버튼으로 드나든다', () => {
    const { people: [a], run } = createFamily(1);
    const house = roomOf(a, 'ondol');
    const p = outward(house, house.door.x, 1);
    a.go(p.x, p.z, house.angle + Math.PI);
    run(0.3);
    use(a, '들어가기');
    run(1);
    expect(a.play.visits.here?.id).toBe(house.id);
    const door = outward(house, house.door.x, -0.6);
    a.go(door.x, door.z, house.angle);
    run(0.2);
    use(a, '밖으로 나가기');
    run(1);
    expect(a.play.visits.here).toBeNull();
  });

  it('여섯 명이 자리에 앉고, 같은 자리를 함께 누르면 한 사람만 앉는다', () => {
    const { people, run } = createFamily(6);
    const cafe = roomOf(people[0], 'cafe');
    const seats = furnish(cafe, false).seats;
    people.forEach((side) => {
      const p = outward(cafe, seats[0].x, seats[0].z + 0.3);
      side.go(p.x, p.z);
    });
    run(0.3);
    for (const side of people.slice(0, 2)) use(side, '앉기');
    run(1.5);
    const taken = people.map((side) => side.walker.place).filter((place) => place >= PLACE.room);
    expect(new Set(taken).size).toBe(taken.length);
    expect(taken.length).toBeGreaterThanOrEqual(1);
    for (const side of people) {
      if (side.walker.place >= PLACE.room) continue;
      const free = seats.find((_, i) => !people.some((other) => other.walker.place === PLACE.room + cafe.id * SEATS_PER_ROOM + i));
      const p = outward(cafe, free!.x, free!.z + 0.3);
      side.walker.motion.place(p.x, p.z, 0);
      run(0.1);
      use(side, '앉기');
      run(0.6);
    }
    const all = people.map((side) => side.walker.place);
    expect(new Set(all).size).toBe(people.length);
    // 모두의 화면에서 같은 자리에 앉아 있다.
    for (const side of people) for (const other of people) if (side !== other) expect(side.sees(other)?.player.place).toBe(other.walker.place);
  });

  it('주문한 것을 먹고, 들고 있던 것은 가족에게 건넨다', () => {
    const { people: [a, b], run } = createFamily(2);
    const cafe = roomOf(a, 'cafe');
    stand(a, cafe, 'order');
    stand(b, cafe, 'order');
    run(0.3);
    use(a, '고르기');
    const pick = menuOf(cafe)[0];
    a.press(treats[pick].name);
    run(0.6);
    expect([b.sees(a)?.player.item, b.sees(a)?.player.a]).toEqual([ITEM.treat, pick]);
    const give = a.play.visits.toward(a.sees(b)!).find((action) => action.id === 'treat');
    give?.act(true);
    run(0.6);
    expect(a.sees(b)?.player.item).toBe(ITEM.treat);
    expect(b.sees(a)?.player.item).not.toBe(ITEM.treat);
    run(40);
    expect(a.sees(b)?.player.item).not.toBe(ITEM.treat);
  });

  it('끈 불과 켠 노래는 모두에게 같고, 뒤늦게 들어온 사람에게도 이어진다', () => {
    const { people, run, join } = createFamily(3);
    const [a, b] = people;
    const site = roomOf(a, 'karaoke');
    stand(a, site, 'karaoke');
    run(0.3);
    use(a, '노래');
    [...a.ui.querySelectorAll<HTMLButtonElement>('.choice')][0].click();
    run(0.8);
    stand(b, site, 'light');
    run(0.3);
    use(b, '불 끄기');
    run(0.8);
    const late = join();
    for (const side of people) {
      expect(side.world.switched.get(site.id), side.name).toMatchObject({ dark: true, party: true });
      expect(side.sync.shared.rooms).toEqual(a.sync.shared.rooms);
    }
    stand(late, site, 'light');
    run(0.3);
    use(late, '불 켜기');
    run(0.8);
    for (const side of people) expect(side.world.switched.get(site.id)?.dark, side.name).toBe(false);
  });

  it('상에 놓고 먹는 음식의 이름이 간판과 맞고, 차림표에 없는 것은 고를 수 없다', () => {
    const { people: [a], run } = createFamily(1);
    const cafe = roomOf(a, 'cafe');
    stand(a, cafe, 'order');
    run(0.3);
    use(a, '고르기');
    const shown = [...a.ui.querySelectorAll('.choice')].map((item) => item.textContent ?? '');
    expect(shown.length).toBe(menuOf(cafe).length);
    menuOf(cafe).forEach((index, i) => expect(shown[i]).toContain(treats[index].name));
  });
});

const walkTo = (side: Side, x: number, z: number) => side.walker.walkTo(new Vector3(x, at(side).y, z), side.walker.motion.heading, null);
/** 승강기 칸 안의 n번째 자리로 걸어 들어간다. */
const board = (side: Side, site: RoomSite, n = 0) => {
  const { cabin } = site.lift!;
  const p = outward(cabin, ((n % 3) - 1) * 0.7, -0.6 - (Math.floor(n / 3) % 3) * 0.6);
  const door = outward(cabin, 0, 0.6);
  side.walker.motion.place(door.x, door.z, site.angle + Math.PI);
  walkTo(side, p.x, p.z);
};
const floors = (side: Side) => side.world.terrain.floor;

describe('승강기', () => {
  it('여덟 명이 한 칸에 타고 전망대에 오르면, 모두의 화면에서 같은 층에 함께 내린다', () => {
    const { people, run } = createFamily(8);
    const lobby = roomOf(people[0], 'atrium');
    const inside = outward(lobby, 0, -2);
    for (const side of people) side.go(inside.x, inside.z);
    run(0.5);
    people.forEach((side) => board(side, roomOf(side, 'atrium'), people.indexOf(side)));
    run(3);
    const { cabin, stops } = lobby.lift!;
    for (const side of people) expect(floors(side), side.name).toBe(cabin.id);
    use(people[3], '층');
    run(1.6);
    // 움직이는 동안에는 문이 닫혀 있고, 모두 같은 높이로 오른다.
    run(3);
    const heights = people.map((side) => at(side).y);
    expect(Math.min(...heights)).toBeGreaterThan(lobby.y + 3);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(2.5);
    for (const side of people) expect(roomOf(side, 'atrium').lift!.open, side.name).toBe(0);
    run(13);
    const sky = stops[1].site;
    for (const side of people) {
      expect(roomOf(side, 'atrium').lift!.at, side.name).toBe(1);
      expect(at(side).y, side.name).toBeCloseTo(sky.y, 1);
    }
    for (const side of people) {
      const near = outward(cabin, 0, 1.6);
      walkTo(side, near.x, near.z);
    }
    run(3);
    for (const side of people) {
      expect(floors(side), side.name).toBe(sky.id);
      expect(side.play.visits.here?.kind, side.name).toBe('sky');
      for (const other of people) if (other !== side) {
        expect(side.sees(other)?.player.floor).toBe(sky.id);
        expect(Math.abs(side.sees(other)!.player.position.y - at(other).y)).toBeLessThan(0.3);
      }
      expect(whereIs(side.sees(people[side === people[0] ? 1 : 0])!, side.world.rooms)).toContain('전망대');
    }
  });

  it('뒤늦게 들어온 사람도 승강기를 같은 층에서 보고, 1층에서 불러 탄다', () => {
    const { people: [a], run, join } = createFamily(1);
    const lobby = roomOf(a, 'lobby');
    const inside = outward(lobby, 0, -2);
    a.go(inside.x, inside.z);
    run(0.4);
    board(a, lobby);
    run(2.5);
    use(a, '층');
    a.press(lobby.lift!.stops[2].label);
    run(16);
    expect(lobby.lift!.at).toBe(2);
    const late = join();
    const theirs = roomOf(late, 'lobby');
    late.go(inside.x, inside.z);
    run(0.6);
    expect(theirs.lift!.at).toBe(2);
    expect(theirs.lift!.cabin.y).toBeCloseTo(lobby.lift!.cabin.y, 2);
    // 문이 닫힌 1층에서는 안으로 걸어 들어갈 수 없다.
    board(late, theirs);
    run(1.5);
    expect(floors(late)).toBe(0);
    const call = outward(theirs, theirs.lift ? 0.9 : 0, -theirs.d + 0.8);
    late.go(call.x, call.z);
    run(0.3);
    use(late, '승강기');
    run(17);
    for (const side of [a, late]) expect(roomOf(side, 'lobby').lift!.at, side.name).toBe(0);
    // 칸에 남아 있던 사람도 함께 내려왔다.
    expect(at(a).y).toBeCloseTo(lobby.y, 1);
    board(late, theirs);
    run(2.5);
    expect(floors(late)).toBe(theirs.lift!.cabin.id);
  });

  it('두 사람이 다른 층을 함께 눌러도 한 층으로 모인다', () => {
    const { people, run } = createFamily(2);
    const lobby = roomOf(people[0], 'lobby');
    const inside = outward(lobby, 0, -2);
    for (const side of people) side.go(inside.x, inside.z);
    run(0.4);
    people.forEach((side, i) => board(side, roomOf(side, 'lobby'), i));
    run(2.5);
    for (const side of people) use(side, '층');
    people[0].press(lobby.lift!.stops[1].label);
    people[1].press(lobby.lift!.stops[3].label);
    run(20);
    const stops = people.map((side) => roomOf(side, 'lobby').lift!.at);
    expect(stops[0]).toBe(stops[1]);
    expect(stops[0]).toBeGreaterThan(0);
    expect(at(people[0]).y).toBeCloseTo(at(people[1]).y, 1);
  });

  it('호텔 승강기로 옥상에 올라가 자리에 앉고, 창가에서 떨어지지 않는다', () => {
    const { people: [a, b], run } = createFamily(2);
    const hotel = roomOf(a, 'hotel');
    const inside = outward(hotel, 0, -2);
    a.go(inside.x, inside.z);
    run(0.4);
    board(a, hotel);
    run(2.5);
    use(a, '층');
    const { stops, cabin } = hotel.lift!;
    a.press(stops[2].label);
    run(12);
    const out = outward(cabin, 0, 1.5);
    walkTo(a, out.x, out.z);
    run(2);
    const deck = stops[2].site;
    expect(floors(a)).toBe(deck.id);
    expect(whereIs(b.sees(a)!, b.world.rooms)).toContain('옥상');
    // 난간으로 계속 걸어도 옥상에 남는다.
    a.rig.face(deck.angle);
    a.input.move.set(0, 1);
    run(6);
    a.input.move.set(0, 0);
    expect(floors(a)).toBe(deck.id);
    expect(at(a).y).toBeCloseTo(deck.y, 1);
    const seat = furnish(deck, false).seats[0];
    const p = outward(deck, seat.x, seat.z + 0.3);
    a.walker.motion.place(p.x, p.z, 0);
    run(0.3);
    use(a, '앉기');
    run(0.5);
    expect(b.sees(a)?.player.place).toBeGreaterThanOrEqual(PLACE.room);
  });

  it('빌라의 집에는 문 버튼으로 들어갔다가 같은 문 앞으로 나온다', () => {
    const { people: [a], run } = createFamily(1);
    const home = a.world.rooms.sites.find((site) => site.gate && site.windows.length)!;
    const gate = outward({ ...home.gate!, angle: home.angle }, 0, 0.8);
    a.go(gate.x, gate.z);
    run(0.3);
    use(a, '들어가기');
    run(1);
    expect(floors(a)).toBe(home.id);
    expect(at(a).y).toBeCloseTo(home.y, 1);
    const door = furnish(home, false).things.find(({ kind }) => kind === 'leave')!;
    const p = outward(home, door.x, door.z);
    a.walker.motion.place(p.x, p.z, 0);
    run(0.3);
    use(a, '내려가기');
    run(1);
    expect(floors(a)).toBe(0);
    expect(Math.hypot(at(a).x - home.gate!.x, at(a).z - home.gate!.z)).toBeLessThan(1.6);
  });
});

describe('방의 상태', () => {
  it('어느 순서로 합쳐도 같고, 나중에 바꾼 것이 남는다', () => {
    const base = newShared();
    const a = changeShared(base, { rooms: { 3: [1, 1], 9: [2, 4] } });
    const b = changeShared(base, { rooms: { 3: [2, 0], 11: [1, 2] } });
    expect(mergeShared(a, b)).toEqual(mergeShared(b, a));
    expect(mergeShared(a, b).rooms).toEqual({ 3: [2, 0], 9: [2, 4], 11: [1, 2] });
    expect(mergeShared(mergeShared(a, b), b)).toEqual(mergeShared(a, b));
  });
});

describe('방의 배치', () => {
  const kinds: RoomKind[] = ['cafe', 'seafood', 'diner', 'hotel', 'studio', 'mart', 'bakery', 'florist', 'karaoke', 'icecream', 'pharmacy', 'books', 'lounge', 'stationery', 'laundry', 'optician', 'classroom', 'office', 'salon', 'ondol', 'farmhouse', 'living', 'shed'];
  const site = (kind: RoomKind, w: number, d: number, seed: number): RoomSite => ({
    id: 1, kind, name: kind, x: 0, y: 0, z: 0, angle: 0, w, d, h: 3, door: { x: w / 4 - 0.4, w: 1.2 }, glass: !['ondol', 'farmhouse', 'living', 'shed'].includes(kind),
    windows: [[-w / 2, 0.2, w / 2, 2.8]], trim: '#333333', seed,
  });

  it.each(kinds)('%s: 문에서 할 일까지 걸어갈 수 있고, 자리가 벽 안에 있다', (kind) => {
    for (const [w, d] of [[4.4, 6], [6, 8], [9, 11]]) for (const seed of [1, 7, 23]) {
      const room = site(kind, w, d, seed);
      const { solids, seats, things: list } = furnish(room, false);
      expect(list.length, `${kind} ${w}`).toBeGreaterThan(0);
      const STEP = 0.1;
      const free = (x: number, z: number) =>
        Math.abs(x) < w / 2 - 0.3 && z < 0.1 && z > -d + 0.3 &&
        solids.every((solid) => {
          if (solid.type === 'circle') return Math.hypot(solid.x - x, solid.z - z) > solid.r + 0.28;
          const [c, s] = [Math.cos(solid.angle), Math.sin(solid.angle)];
          const [dx, dz] = [x - solid.x, z - solid.z];
          const [u, v] = [Math.abs(dx * c - dz * s) - solid.half[0], Math.abs(dx * s + dz * c) - solid.half[1]];
          return Math.hypot(Math.max(0, u), Math.max(0, v)) > 0.28;
        });
      // 문에서부터 걸어서 닿는 곳을 넓혀 간다.
      const key = (i: number, j: number) => `${i},${j}`;
      const start: [number, number] = [Math.round(room.door.x / STEP), Math.round(-0.3 / STEP)];
      const seen = new Set([key(...start)]);
      const queue = [start];
      for (let n = 0; n < queue.length; n++) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [i, j] = [queue[n][0] + di, queue[n][1] + dj];
        if (seen.has(key(i, j)) || !free(i * STEP, j * STEP)) continue;
        seen.add(key(i, j));
        queue.push([i, j]);
      }
      const reach = (x: number, z: number) => Math.min(...queue.map(([i, j]) => Math.hypot(i * STEP - x, j * STEP - z)));
      for (const thing of list) expect(reach(thing.x, thing.z), `${kind} ${w}x${d} #${seed} ${thing.kind}`).toBeLessThan(thing.reach);
      for (const seat of seats) {
        expect(Math.abs(seat.x), `${kind} 자리`).toBeLessThan(w / 2);
        expect(seat.z).toBeGreaterThan(-d);
        expect(reach(seat.x, seat.z), `${kind} ${w}x${d} #${seed} 자리`).toBeLessThan(1.3);
      }
    }
  });

  it('가까운 방만 골라낸다', () => {
    const map = new RoomMap([site('cafe', 6, 8, 1)]);
    expect(map.at(0, -2)?.kind).toBe('cafe');
    expect(map.at(0, 2)).toBeNull();
    expect(map.near(200, 200)).toHaveLength(0);
  });
});
