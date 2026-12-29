// @vitest-environment happy-dom
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VEHICLES } from '../src/net/messages';
import { Autopilot, bendLimit, laneAt, nearestOnRoad, roadPath } from '../src/player/autopilot';
import { CarBody, type CarInput } from '../src/player/car-physics';
import { SWEET } from '../src/player/gearbox';
import { bikeSpecs, HOME, PULL, vehicles, type BodySpec } from '../src/player/vehicles';
import { MockWorld } from '../src/world/mock-world';
import { createFamily, type Side } from './tools/family';

const kinds: [string, Omit<BodySpec, 'firstPlace'>][] = [['버스', vehicles[0]], ['오픈카', vehicles[1]], ['자전거', bikeSpecs.bicycle], ['오토바이', bikeSpecs.motorbike]];
const DT = 1 / 30;

/** 막힘도 굽은 길도 없는 곧은 도로 */
const open = () => {
  const { terrain } = new MockWorld();
  return Object.assign(Object.create(terrain) as typeof terrain, { roadAt: () => 1, surfaceAt: () => 'road', heightAt: () => 0, resolve: () => {}, normalAt: (_x: number, _z: number, n: Vector3) => n.set(0, 1, 0) });
};
const go: CarInput = { throttle: 1, steer: 0, handbrake: false };
const run = (body: CarBody, seconds: number, input: CarInput = go) => {
  for (let t = 0; t < seconds; t += DT) body.drive(DT, input);
};

describe('기어', () => {
  it.each(kinds)('%s: 단마다 끝 빠르기까지 달리고, 가장 높은 단은 보통 단보다 훨씬 빠르다', (_, spec) => {
    expect(spec.gears[HOME]).toBe(spec.topSpeed);
    expect(spec.gears.length).toBeLessThanOrEqual(PULL.length);
    const speeds = spec.gears.map((top, gear) => {
      const body = new CarBody(open(), spec);
      body.place(0, 0, 0);
      body.gear = gear;
      body.reach = gear;
      // 처음부터 높은 단이면 저절로 내려가므로, 그 단에 맞는 빠르기에서 시작한다.
      body.speed = gear > 0 ? spec.gears[gear - 1] * 0.9 : 0.6;
      run(body, 40);
      expect(body.gear).toBe(gear);
      expect(body.speed / top, `${gear + 1}단`).toBeGreaterThan(0.93);
      expect(body.speed).toBeLessThanOrEqual(top + 0.1);
      return body.speed;
    });
    expect([...speeds].sort((a, b) => a - b)).toEqual(speeds);
    expect(speeds[speeds.length - 1]).toBeGreaterThan(spec.topSpeed * 1.7);
  });

  it.each(kinds)('%s: 1단에서 출발해 보통 단까지는 저절로 오르고, 그 위로는 직접 올릴 때만 오른다', (_, spec) => {
    const body = new CarBody(open(), spec);
    body.place(0, 0, 0);
    body.ready();
    const seen = new Set<number>();
    for (let t = 0; t < 25; t += DT) {
      body.drive(DT, go);
      seen.add(body.gear);
    }
    expect([...seen]).toEqual([0, 1, 2, HOME]);
    expect(body.speed).toBeGreaterThan(spec.topSpeed * 0.93);
    // 서면 다시 1단으로 내려와 있다.
    run(body, 12, { throttle: -1, steer: 0, handbrake: false });
    expect(body.gear).toBe(0);
  });

  it.each(kinds)('%s: 단을 올리면 회전수가 떨어지고, 힘이 잠깐 끊겼다가 세게 붙는다', (_, spec) => {
    const body = new CarBody(open(), spec);
    body.place(0, 0, 0);
    run(body, 25);
    const plain = body.speed;
    const before = body.revs;
    expect(before).toBeGreaterThan(SWEET[0]);
    expect(body.shift(1)).toBe('crisp');
    expect(body.revs).toBeLessThan(before - 0.25);
    const rest = body.speed;
    run(body, spec.clutch * 0.9);
    expect(body.speed).toBeLessThanOrEqual(rest);
    run(body, 2);
    expect(body.speed).toBeGreaterThan(plain + spec.kick * 0.4);
    // 끝까지 한 단씩 올라간다.
    for (let gear = HOME + 2; gear < spec.gears.length; gear++) {
      run(body, 12);
      expect(body.shift(1)).toBe('crisp');
      expect(body.gear).toBe(gear);
    }
    run(body, 12);
    expect(body.shift(1)).toBe('end');
  });

  it.each(kinds)('%s: 너무 느리면 올리지 못하고, 일찍 올리면 알맞은 때보다 힘이 덜 붙는다', (_, spec) => {
    const at = (share: number) => {
      const body = new CarBody(open(), spec);
      body.place(0, 0, 0);
      body.gear = HOME;
      body.speed = spec.topSpeed * share;
      return body;
    };
    expect(at(0.5).shift(1)).toBe('slow');
    const early = at(0.75);
    expect(early.shift(1)).toBe('soft');
    const late = at(0.96);
    expect(late.shift(1)).toBe('crisp');
    expect(late.surge).toBeGreaterThan(early.surge + 0.3);
  });

  it.each(kinds)('%s: 높은 단에서 핸들을 크게 꺾거나 단을 내리면 부드럽게 보통 빠르기로 돌아온다', (_, spec) => {
    for (const input of [{ ...go, steer: 1 }, go]) {
      const body = new CarBody(open(), spec);
      body.place(0, 0, 0);
      body.reach = body.gear = spec.gears.length - 1;
      body.speed = spec.gears[body.gear] * 0.97;
      run(body, 5);
      if (input === go) while (body.gear > HOME) body.shift(-1);
      let hardest = 0;
      for (let t = 0; t < 8; t += DT) {
        const before = body.speed;
        body.drive(DT, input);
        hardest = Math.max(hardest, (before - body.speed) / DT);
      }
      expect(body.speed).toBeLessThan(spec.topSpeed * 1.12);
      expect(hardest).toBeLessThan(8);
    }
  });

  it.each(kinds)('%s: 모래밭과 풀밭에서도 낮은 단에 갇히지 않는다', (_, spec) => {
    for (const surface of ['sand', 'grass', 'wood']) {
      const body = new CarBody(Object.assign(open(), { roadAt: () => 0, surfaceAt: () => surface }), spec);
      body.place(0, 0, 0);
      body.ready();
      let changes = 0;
      let gear = 0;
      let slowest = Infinity;
      for (let t = 0; t < 30; t += DT) {
        body.drive(DT, go);
        if (body.gear !== gear) changes++;
        gear = body.gear;
        if (t > 14) slowest = Math.min(slowest, body.speed);
      }
      expect(changes, surface).toBeLessThanOrEqual(4);
      expect(slowest, surface).toBeGreaterThan(spec.topSpeed * (surface === 'sand' ? 0.18 : 0.26));
    }
  });

  it('굽은 길 때문에 느려졌다가 다시 달리면, 올려 두었던 단까지 저절로 돌아온다', () => {
    const body = new CarBody(open(), vehicles[1]);
    body.place(0, 0, 0);
    body.reach = body.gear = 6;
    body.speed = 34;
    run(body, 5, { ...go, limit: 14 });
    expect(body.gear).toBeLessThanOrEqual(HOME + 1);
    run(body, 25);
    expect(body.gear).toBe(6);
  });

  it('시간이 흐르지 않은 프레임이 끼어도 자리와 기울기가 깨지지 않는다', () => {
    const body = new CarBody(open(), vehicles[1]);
    body.place(0, 0, 0);
    for (const dt of [DT, 0, DT, 0, DT]) body.drive(dt, go);
    expect([body.speed, body.position.z, body.dive, body.lean, body.bounce, body.pedal].every(Number.isFinite)).toBe(true);
  });

  it('가장 낮은 단과 가장 높은 단을 넘어가지 않는다', () => {
    const body = new CarBody(open(), vehicles[0]);
    body.speed = 40;
    for (let i = 0; i < 12; i++) body.shift(1);
    expect(body.gear).toBe(vehicles[0].gears.length - 1);
    for (let i = 0; i < 12; i++) body.shift(-1);
    expect(body.gear).toBe(0);
    expect(body.shift(-1)).toBe('end');
  });
});

describe('굽은 길', () => {
  it('곧은 길에서는 막지 않고, 굽은 길 앞에서는 멀리서부터 줄인다', () => {
    const count = roadPath.length / 2;
    const at = { x: 0, z: 0, heading: 0 };
    const limits = Array.from({ length: count }, (_, i) => bendLimit(i, laneAt(i, 1, at).heading, 31));
    expect(Math.max(...limits)).toBeGreaterThan(25);
    expect(Math.min(...limits)).toBeLessThan(20);
    // 줄이는 정도가 편하다: 2 m를 가는 동안 줄어야 하는 빠르기
    limits.forEach((v, i) => {
      const next = limits[(i + 1) % count];
      if (v < 31 && next < v) expect((v * v - next * next) / 4, `${i}`).toBeLessThan(8);
    });
  });
});

describe('함께 타기', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** 도로의 곧은 곳에 차를 놓고 모두 태운다. */
  const load = (people: Side[], vehicle: number) => {
    const spot = laneAt(Array.from({ length: roadPath.length / 2 }, (_, i) => [bendLimit(i, laneAt(i, 1, { x: 0, z: 0, heading: 0 }).heading, 31), i]).sort((a, b) => b[0] - a[0])[0][1], 1, { x: 0, z: 0, heading: 0 });
    for (const side of people) side.play.rides.list[vehicle].moveTo([spot.x, spot.z, spot.heading]);
    people.forEach((side, i) => side.walker.sit(vehicles[vehicle].firstPlace + i));
  };

  it('버스에 여덟 명이 타고 기어를 올려 달리면, 모두가 같은 자리에서 같은 단과 빠르기를 본다', () => {
    const { people, run: pass } = createFamily(8);
    load(people, 0);
    pass(0.6);
    const [driver] = people;
    const road = () => {
      // 핸들을 잡은 사람은 앞만 보고 끝까지 민다. 차로는 저절로 따라간다.
      driver.input.move.set(0, 1);
    };
    road();
    pass(8);
    driver.play.rides.dial!.shift(1);
    pass(2);
    const { body } = driver.play.rides.list[0];
    expect(body.gear).toBe(HOME + 1);
    let widest = 0;
    let fastest = 0;
    pass(14, () => {
      fastest = Math.max(fastest, body.speed);
      for (const side of people.slice(1)) {
        const other = side.play.rides.list[0].body;
        // 소식이 늦은 만큼(약 0.25초) 뒤에 있는 것은 괜찮다.
        widest = Math.max(widest, Math.hypot(other.position.x - body.position.x, other.position.z - body.position.z) - body.speed * 0.32);
      }
    });
    expect(fastest).toBeGreaterThan(17.5);
    expect(widest).toBeLessThan(1.5);
    for (const side of people) {
      expect(side.play.rides.list[0].body.gear, side.name).toBe(HOME + 1);
      expect(side.play.rides.dial?.driving, side.name).toBe(side === driver);
      expect(side.play.rides.dial?.gear, side.name).toBe(HOME + 1);
      expect(side.walker.place, side.name).toBeGreaterThanOrEqual(10);
    }
  });

  it.each([0, 1])('가속을 끝까지 누른 채 가장 높은 단으로 한 바퀴 돌아도 길에서 튕겨 나가지 않는다 (%i번 차)', (vehicle) => {
    const { people: [a], run: pass } = createFamily(1);
    load([a], vehicle);
    pass(0.3);
    a.input.move.set(0, 1);
    const eyes = new Autopilot();
    const { rides } = a.play;
    const { body } = rides.list[vehicle];
    eyes.start(body.position.x, body.position.z, body.heading);
    let near = -1;
    let away = 0;
    let bumps = 0;
    let top = 0;
    let gone = 0;
    pass(115, () => {
      // 길을 보면서 핸들만 돌리고, 브레이크는 한 번도 밟지 않는다.
      const { steer } = eyes.steer(body, DT);
      a.input.move.set(Math.sign(steer) * (Math.abs(steer) ** (1 / 1.45) * 0.9 + 0.1), 1);
      gone += body.speed * DT;
      near = nearestOnRoad(body.position.x, body.position.z, near);
      away = Math.max(away, Math.hypot(roadPath[near * 2] - body.position.x, roadPath[near * 2 + 1] - body.position.z));
      if (body.impact > 2) bumps++;
      // 바늘이 금색 구간에 들어올 때마다 올린다.
      if (rides.dial!.ripe) rides.dial!.shift(1);
      top = Math.max(top, body.speed);
    });
    expect(top).toBeGreaterThan(vehicles[vehicle].topSpeed + (vehicle ? 14 : 8));
    expect(gone).toBeGreaterThan(roadPath.length);
    expect(away).toBeLessThan(6);
    expect(bumps).toBe(0);
  });

  it('핸들을 놓고 다시 타면 보통 단에서 시작하고, 함께 탄 사람은 단을 바꾸지 못한다', () => {
    const { people: [a, b], run: pass } = createFamily(2);
    load([a, b], 1);
    pass(0.5);
    a.input.move.set(0, 1);
    pass(12);
    a.play.rides.dial!.shift(1);
    b.play.rides.dial!.shift(1);
    pass(0.6);
    expect([a, b].map((side) => side.play.rides.list[1].body.gear)).toEqual([HOME + 1, HOME + 1]);
    a.input.move.set(0, 0);
    a.walker.sit(0);
    pass(4);
    a.walker.sit(vehicles[1].firstPlace);
    pass(0.8);
    expect([a, b].map((side) => side.play.rides.list[1].body.gear)).toEqual([0, 0]);
  });

  it('자전거와 오토바이도 단이 모두에게 같고, 뒤에 탄 사람에게도 보인다', () => {
    const { people: [a, b], run: pass } = createFamily(2);
    for (const kind of ['bicycle', 'motorbike'] as const) {
      const index = a.play.bikes.list.findIndex((bike) => bike.kind === kind);
      const { first } = a.play.bikes.list[index];
      a.walker.sit(first);
      b.walker.sit(first + 1);
      pass(0.6);
      a.input.move.set(0, 1);
      const bodies = [a, b].map((side) => side.play.bikes.list[index].body);
      // 자전거는 저절로 오르는 단까지, 오토바이는 넓은 곳이 나오는 만큼만 달려 본다.
      pass(5);
      expect(bodies[0].gear, kind).toBeGreaterThan(0);
      expect(bodies[1].gear, kind).toBe(bodies[0].gear);
      expect(b.play.bikes.dial).toMatchObject({ gear: bodies[1].gear, driving: false });
      expect(bodies[1].position.distanceTo(bodies[0].position)).toBeLessThan(bodies[0].speed * 0.4 + 0.5);
      a.input.move.set(0, 0);
      a.walker.sit(0);
      b.walker.sit(0);
      pass(3);
      expect(VEHICLES + index).toBeGreaterThan(0);
    }
  });
});
