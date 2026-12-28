import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { settlePouches } from '../src/game/pouches';
import { Ride } from '../src/game/ride';
import type { CarData } from '../src/net/messages';
import { Timeline } from '../src/net/timeline';
import { Autopilot, laneAt, nearestOnRoad, roadPath } from '../src/player/autopilot';
import { carTuning } from '../src/player/car-config';
import { CarBody, type CarInput } from '../src/player/car-physics';
import { RemoteCar } from '../src/player/remote-car';
import { vehicles } from '../src/player/vehicles';
import { ROAD_HALF_WIDTH } from '../src/world/layout';
import { MockTerrain, MockWorld } from '../src/world/mock-world';

const STEP = 1 / 60;
const [bus, roadster] = vehicles;
const go: CarInput = { throttle: 1, steer: 0, handbrake: false };
const run = (car: CarBody, seconds: number, input: CarInput, step = STEP) => {
  for (let t = 0; t < seconds - 1e-9; t += step) car.drive(step, input);
};
/** 도로 위에서 도로를 따라 놓는다. */
const onRoad = (terrain = new MockTerrain(), spec = roadster, index = 40) => {
  const car = new CarBody(terrain, spec);
  const lane = laneAt(index, 1, { x: 0, z: 0, heading: 0 });
  car.place(lane.x, lane.z, lane.heading);
  return car;
};
/** 장애물이 없고 어디나 도로인 땅 */
class Plain extends MockTerrain {
  override heightAt(): number {
    return 3;
  }
  override roadAt(): number {
    return 1;
  }
  override surfaceAt(): 'road' {
    return 'road';
  }
  override resolve(): boolean {
    return false;
  }
}

describe('오픈카', () => {
  it('묵직하게 가속해서 시속 70 km쯤에서 멈춘다', () => {
    const car = new CarBody(new Plain(), roadster);
    car.place(0, 0, 0);
    run(car, 1, go);
    expect(car.speed).toBeGreaterThan(3);
    expect(car.speed).toBeLessThan(5.5);
    run(car, 30, go);
    expect(car.speed * 3.6).toBeGreaterThan(62);
    expect(car.speed * 3.6).toBeLessThan(74);
    expect(car.position.x).toBeCloseTo(0, 3);
    expect(car.position.z).toBeGreaterThan(300);
  });

  it('브레이크로 멈춘 다음에야 천천히 뒤로 간다', () => {
    const car = new CarBody(new Plain(), roadster);
    car.place(0, 0, 0);
    run(car, 6, go);
    const fast = car.speed;
    run(car, fast / carTuning.brake + 0.15, { ...go, throttle: -1 });
    expect(Math.abs(car.speed)).toBeLessThan(1);
    run(car, 5, { ...go, throttle: -1 });
    expect(car.speed).toBeLessThan(-2);
    expect(car.speed).toBeGreaterThan(-carTuning.reverseSpeed - 0.1);
    run(car, 10, { ...go, throttle: 0 });
    expect(car.stopped).toBe(true);
  });

  it('오른쪽으로 꺾으면 오른쪽으로 돌고, 빠를수록 크게 돈다', () => {
    const slow = new CarBody(new Plain(), roadster);
    slow.place(0, 0, 0);
    run(slow, 1.2, go);
    const radius = (car: CarBody) => Math.abs(car.speed / car.yawRate);
    run(slow, 0.8, { throttle: 0.2, steer: 1, handbrake: false });
    expect(slow.yawRate).toBeLessThan(0);
    expect(slow.position.x).toBeLessThan(0);
    const fast = new CarBody(new Plain(), roadster);
    fast.place(0, 0, 0);
    run(fast, 9, go);
    run(fast, 0.8, { throttle: 1, steer: 1, handbrake: false });
    expect(radius(fast)).toBeGreaterThan(radius(slow) * 2.5);
    // 옆으로 넘어질 만큼 급하게 돌지 않는다.
    expect(Math.abs(fast.speed * fast.yawRate)).toBeLessThan(carTuning.grip * 1.05);
  });

  it('핸드브레이크를 당기며 돌면 뒤가 미끄러지고, 놓으면 다시 잡힌다', () => {
    const car = new CarBody(new Plain(), roadster);
    car.place(0, 0, 0);
    run(car, 5, go);
    run(car, 0.7, { throttle: 0.4, steer: 1, handbrake: true });
    expect(Math.abs(car.slide)).toBeGreaterThan(1.5);
    run(car, 1.5, { throttle: 0.4, steer: 0, handbrake: false });
    expect(Math.abs(car.slide)).toBeLessThan(0.3);
  });

  it('화면이 느린 휴대폰에서도 같은 만큼 달린다', () => {
    const [smooth, choppy] = [new CarBody(new Plain(), roadster), new CarBody(new Plain(), roadster)];
    for (const car of [smooth, choppy]) car.place(0, 0, 0);
    const input: CarInput = { throttle: 0.8, steer: 0.3, handbrake: false };
    run(smooth, 4, input, 1 / 120);
    run(choppy, 4, input, 1 / 20);
    expect(smooth.position.distanceTo(choppy.position)).toBeLessThan(1.2);
  });

  it('길 밖에서는 느려지고, 비탈에서는 내려가는 쪽으로 밀린다', () => {
    const grass = new CarBody(new MockTerrain(), roadster);
    grass.place(-20, 0, 0);
    run(grass, 12, go);
    expect(grass.speed).toBeLessThan(roadster.topSpeed * 0.55);
    class Slope extends Plain {
      override heightAt(_x = 0, z = 0): number {
        return -z * 0.12;
      }
      override normalAt(_x: number, _z: number, target: Parameters<MockTerrain['normalAt']>[2]) {
        return target.set(0, 1, 0.12).normalize();
      }
    }
    const [down, up] = [new CarBody(new Slope(), roadster), new CarBody(new Slope(), roadster)];
    down.place(0, 0, 0);
    up.place(0, 0, Math.PI);
    run(down, 3, go);
    run(up, 3, go);
    expect(down.speed).toBeGreaterThan(up.speed + 2);
    expect(down.pitch).toBeGreaterThan(0.05);
    // 멈춰 둔 차는 비탈에서도 굴러 내려가지 않는다.
    const parked = new CarBody(new Slope(), roadster);
    parked.place(0, 0, 0);
    run(parked, 5, { throttle: 0, steer: 0, handbrake: false });
    expect(parked.position.z).toBeCloseTo(0, 1);
  });

  it('벽과 바다를 뚫고 지나가지 못한다', () => {
    const terrain = new Plain();
    terrain.add({ type: 'box', x: -20, z: 30, half: [6, 1], angle: 0 });
    terrain.resolve = MockTerrain.prototype.resolve;
    const car = new CarBody(terrain, roadster);
    car.place(-20, 0, 0);
    let impact = 0;
    for (let i = 0; i < 600; i++) {
      car.drive(STEP, go);
      impact = Math.max(impact, car.impact);
    }
    expect(impact).toBeGreaterThan(3);
    expect(Math.abs(car.position.x + 20) > 6 || car.position.z < 29).toBe(true);
    const beach = new CarBody(new MockTerrain(), roadster);
    beach.place(46, 0, Math.PI / 2);
    run(beach, 10, go);
    expect(beach.position.x).toBeGreaterThan(50);
    expect(beach.position.x).toBeLessThan(62);
    expect(new MockTerrain().heightAt(beach.position.x, beach.position.z)).toBe(5);
  });
});

describe('가족 버스', () => {
  it('오픈카보다 천천히 출발하고, 시속 60 km를 넘지 않으며, 크게 돈다', () => {
    const [big, small] = [bus, roadster].map((spec) => {
      const car = new CarBody(new Plain(), spec);
      car.place(0, 0, 0);
      return car;
    });
    for (const car of [big, small]) run(car, 3, go);
    expect(big.speed).toBeLessThan(small.speed);
    run(big, 30, go);
    expect(big.speed * 3.6).toBeGreaterThan(50);
    expect(big.speed * 3.6).toBeLessThan(61);
    const radius = (spec: (typeof vehicles)[number]) => {
      const car = new CarBody(new Plain(), spec);
      car.place(0, 0, 0);
      run(car, 1.2, go);
      run(car, 1.5, { throttle: 0.2, steer: 1, handbrake: false });
      return Math.abs(car.speed / car.yawRate);
    };
    expect(radius(bus)).toBeGreaterThan(radius(roadster));
    // 두 차로 안에서 한 번에 돌 수는 없어도 해변 도로의 굽은 길은 돈다.
    expect(radius(bus)).toBeLessThan(10);
  });

  it('차끼리는 뚫고 지나가지 못한다', () => {
    const terrain = new Plain();
    for (const [mover, parked] of [[bus, roadster], [roadster, bus]]) {
      for (const aside of [0, 1.2]) {
        const [a, b] = [new CarBody(terrain, mover), new CarBody(terrain, parked)];
        a.others = [b];
        a.place(aside, 0, 0);
        b.place(0, 40, Math.PI / 2);
        let impact = 0;
        for (let i = 0; i < 60 * 8; i++) {
          a.drive(STEP, go);
          impact = Math.max(impact, a.impact);
          // 두 차의 가운데가 차 너비의 절반을 더한 것보다 가까워지지 않는다.
          expect(a.position.distanceTo(b.position)).toBeGreaterThan(mover.halfWidth + parked.halfWidth - 0.05);
        }
        expect(impact).toBeGreaterThan(2);
        expect(a.position.z).toBeLessThan(40);
      }
    }
  });
});

describe('길을 비켜 주는 사람', () => {
  const world = new MockWorld();
  const ride = new Ride(0, world, [0, 0, 0]);

  it('달려오는 버스 앞에서 부딪히기 전에 옆으로 비켜선다', () => {
    for (const side of [-0.4, 0.05, 0.7]) {
      ride.body.place(0, 0, 0);
      ride.body.speed = 9;
      const person = new Vector3(side, ride.body.position.y, 20);
      let jump = 0;
      for (let t = 0; t < 5; t += STEP) {
        ride.body.position.z += 9 * STEP;
        const before = person.clone();
        ride.pushOut(person, 0.3, STEP);
        jump = Math.max(jump, person.distanceTo(before) / STEP);
        expect(ride.gap(person)).toBeGreaterThan(0.2);
      }
      // 순간 이동하지 않고 종종걸음으로 비켜선다.
      expect(jump).toBeLessThan(6);
      expect(Math.abs(person.x)).toBeLessThan(2);
    }
  });

  it('서 있는 버스는 돌아서 걸어가야 한다', () => {
    ride.body.place(0, 0, 0.4);
    const person = new Vector3(0.6, ride.body.position.y, 0.4);
    ride.pushOut(person, 0.3, STEP);
    expect(ride.gap(person)).toBeGreaterThanOrEqual(0.29);
    const far = new Vector3(4, ride.body.position.y, 0);
    ride.pushOut(far, 0.3, STEP);
    expect(far.x).toBe(4);
  });
});

describe('차를 이어받기', () => {
  it('운전하던 화면이 끊기면 부드럽게 멈추고, 다른 화면이 이어받아도 튀지 않는다', () => {
    const world = new MockWorld();
    const lane = laneAt(200, 1, { x: 0, z: 0, heading: 0 });
    const real = new Ride(0, world, [lane.x, lane.z, lane.heading]);
    const seen = new Ride(0, world, [lane.x, lane.z, lane.heading]);
    const pilot = new Autopilot();
    pilot.start(lane.x, lane.z, lane.heading);
    let worst = 0;
    const mail: { at: number; from: string; car: CarData }[] = [];
    const post = (now: number, from: string, { body }: Ride) =>
      mail.push({ at: now + 90, from, car: [now, body.position.x, body.position.z, body.heading, body.speed, body.slide, body.yawRate, body.steer, 0, 0] });
    let before = seen.body.position.clone();
    for (let i = 0; i < 60 * 14; i++) {
      const now = (i / 60) * 1000;
      if (now < 6000) {
        real.drive(STEP, pilot.steer(real.body.position.x, real.body.position.z, real.body.heading, real.body.speed));
        if (i % 6 === 0) post(now, 'a', real);
      } else if (now > 7600 && now < 9000) {
        // 다른 사람이 조금 다른 자리에서부터 이어서 운전한다.
        real.drive(STEP, { throttle: 0.5, steer: 0, handbrake: false });
        if (i % 6 === 0) post(now + 50000, 'b', real);
      }
      while (mail[0]?.at <= now || (mail[0] && mail[0].at > 40000 && mail[0].at - 50000 <= now)) {
        const letter = mail.shift();
        if (letter) seen.remote.receive(letter.car, letter.from);
      }
      if (!seen.silent) seen.follow(STEP);
      else if (!seen.body.stopped) seen.brake(STEP);
      const speed = seen.body.position.distanceTo(before) / STEP;
      if (now > 500) worst = Math.max(worst, speed);
      before = seen.body.position.clone();
    }
    // 튀었다면 한 프레임에 1 m 넘게 움직인다(초속 60 m).
    expect(worst).toBeLessThan(26);
    expect(seen.body.stopped).toBe(true);
  });

  it('서 있는 차의 자리를 새로 받으면 미끄러지듯 옮긴다', () => {
    const ride = new Ride(1, new MockWorld(), [20, 0, 0]);
    ride.moveTo([21.5, 0, 0.1]);
    ride.rest(STEP);
    expect(ride.body.position.x).toBeLessThan(20.3);
    for (let t = 0; t < 3; t += STEP) ride.rest(STEP);
    expect(ride.body.position.x).toBeCloseTo(21.5, 1);
    expect(ride.here).toEqual([21.5, 0, 0.1]);
    ride.moveTo([90, 40, 0]);
    expect(ride.body.position.x).toBe(90);
  });
});

describe('복주머니의 자리', () => {
  it('바다에 놓인 것은 걸어갈 수 있는 가까운 땅으로 옮긴다', () => {
    const terrain = new MockTerrain();
    const pouches = [new Vector3(-60, 5, 0), new Vector3(70, -2, 0)];
    settlePouches({ terrain, pouches });
    expect(pouches[0].toArray()).toEqual([-60, 5, 0]);
    expect(pouches[1].distanceTo(new Vector3(70, 5, 0))).toBeLessThan(15);
    expect(terrain.resolve(pouches[1].clone(), 0.3)).toBe(false);
  });
});

describe('자동 드라이브', () => {
  it('두 차 모두 양쪽 방향으로 도로를 벗어나지 않고 한 바퀴를 돌며, 다리를 건넌다', () => {
    const terrain = new MockTerrain();
    for (const [spec, turned] of [[bus, 0], [bus, Math.PI], [roadster, 0]] as const) {
      const car = onRoad(terrain, spec);
      car.place(car.position.x, car.position.z, car.heading + turned);
      const pilot = new Autopilot();
      pilot.start(car.position.x, car.position.z, car.heading);
      const visited = new Set<number>();
      let worst = 0;
      let distance = 0;
      let time = 0;
      let highest = 0;
      for (; time < 420; time += STEP) {
        car.drive(STEP, pilot.steer(car.position.x, car.position.z, car.heading, car.speed));
        distance += car.speed * STEP;
        highest = Math.max(highest, car.position.y);
        const near = nearestOnRoad(car.position.x, car.position.z);
        visited.add(near >> 3);
        worst = Math.max(worst, Math.hypot(roadPath[near * 2] - car.position.x, roadPath[near * 2 + 1] - car.position.z));
      }
      expect(visited.size).toBeGreaterThanOrEqual(Math.floor(roadPath.length / 2 / 8));
      // 바퀴가 길 밖으로 나가지 않는다.
      expect(worst + spec.track / 2).toBeLessThan(ROAD_HALF_WIDTH + 0.45);
      expect(highest).toBeGreaterThan(21);
      const average = (distance / time) * 3.6;
      expect(average).toBeGreaterThan(25);
      expect(average).toBeLessThan(35);
    }
  }, 30000);

  it('처음 서 있던 자리에서 출발해도 도로로 올라간다', async () => {
    const { spots } = await import('../src/world/layout');
    for (const [spec, spot] of [[bus, spots.bus], [roadster, spots.car]] as const) {
      const car = new CarBody(new MockTerrain(), spec);
      car.place(spot.x, spot.z, spot.heading);
      const pilot = new Autopilot();
      pilot.start(spot.x, spot.z, spot.heading);
      for (let t = 0; t < 16; t += STEP) car.drive(STEP, pilot.steer(car.position.x, car.position.z, car.heading, car.speed));
      const near = nearestOnRoad(car.position.x, car.position.z);
      expect(Math.hypot(roadPath[near * 2] - car.position.x, roadPath[near * 2 + 1] - car.position.z)).toBeLessThan(2.6);
      expect(car.speed).toBeGreaterThan(4);
    }
  });

  it('앞이 막히면 멈춰 서고, 트이면 다시 간다', () => {
    const car = onRoad(new MockTerrain(), bus);
    const pilot = new Autopilot();
    pilot.start(car.position.x, car.position.z, car.heading);
    const drive = (seconds: number, gapOf: () => number) => {
      for (let t = 0; t < seconds; t += STEP) {
        pilot.gap = gapOf();
        car.drive(STEP, pilot.steer(car.position.x, car.position.z, car.heading, car.speed, STEP));
      }
    };
    drive(6, () => Infinity);
    expect(car.speed).toBeGreaterThan(6);
    let left = 18;
    drive(8, () => (left -= car.speed * STEP));
    expect(car.stopped).toBe(true);
    expect(left).toBeGreaterThan(2);
    drive(4, () => Infinity);
    expect(car.speed).toBeGreaterThan(5);
  });

  it('볼거리가 있으면 천천히 달린다', () => {
    const car = onRoad(new MockTerrain(), bus);
    const pilot = new Autopilot();
    pilot.start(car.position.x, car.position.z, car.heading);
    pilot.pace = 0.4;
    for (let t = 0; t < 12; t += STEP) car.drive(STEP, pilot.steer(car.position.x, car.position.z, car.heading, car.speed, STEP));
    expect(car.speed).toBeGreaterThan(2);
    expect(car.speed).toBeLessThan(4.5);
  });

  it('등대마을의 언덕길도 버스가 한 바퀴 돈다', async () => {
    vi.resetModules();
    (await import('../src/world/map-choice')).chooseMap('village');
    const village = await import('../src/player/autopilot');
    const { CarBody: Body } = await import('../src/player/car-physics');
    const { MockTerrain: Ground } = await import('../src/world/mock-world');
    const car = new Body(new Ground(), bus);
    const lane = village.laneAt(40, 1, { x: 0, z: 0, heading: 0 });
    car.place(lane.x, lane.z, lane.heading);
    const pilot = new village.Autopilot();
    pilot.start(lane.x, lane.z, lane.heading);
    const visited = new Set<number>();
    for (let t = 0; t < 300; t += STEP) {
      car.drive(STEP, pilot.steer(car.position.x, car.position.z, car.heading, car.speed));
      visited.add(village.nearestOnRoad(car.position.x, car.position.z) >> 3);
    }
    expect(visited.size).toBeGreaterThanOrEqual(Math.floor(village.roadPath.length / 2 / 8));
    vi.resetModules();
  }, 30000);
});

describe('받은 상태 이어 붙이기', () => {
  it('들쭉날쭉하게 와도 앞으로만 부드럽게 흐른다', () => {
    const timeline = new Timeline(2);
    const arrivals: [number, number][] = [];
    for (let i = 0; i < 60; i++) arrivals.push([i * 100 + 30 + ((i * 37) % 7) * 12, i * 100]);
    let previous = -Infinity;
    let next = 0;
    for (let now = 0; now < 6000; now += 1000 / 60) {
      timeline.update(1 / 60);
      while (next < arrivals.length && arrivals[next][0] <= now) timeline.push([5000 + arrivals[next][1], arrivals[next++][1]]);
      const segment = timeline.sample();
      if (!segment) continue;
      const value = segment.from[1] + (segment.to[1] - segment.from[1]) * segment.t;
      expect(value).toBeGreaterThanOrEqual(previous - 6);
      if (now > 1500 && now < 5800) {
        expect(value - previous).toBeLessThan(50);
        expect(now - value).toBeLessThan(420);
      }
      previous = value;
    }
  });

  it('순서가 바뀐 것은 버리고, 새로 고친 상대는 처음부터 받는다', () => {
    const timeline = new Timeline(2);
    timeline.push([9000, 1]);
    timeline.push([8900, 2]);
    expect(timeline.latest[1]).toBe(1);
    timeline.push([10, 3]);
    expect(timeline.latest[1]).toBe(3);
  });

  it('옆자리에서 보는 차가 운전석의 차를 가까이 따라간다', () => {
    const terrain = new Plain();
    const [real, seen] = [new CarBody(terrain, roadster), new CarBody(terrain, roadster)];
    real.place(0, 0, 0);
    seen.place(0, 0, 0);
    const remote = new RemoteCar();
    const trail: { t: number; x: number; z: number }[] = [];
    const mail: { at: number; car: CarData }[] = [];
    let worst = 0;
    let largest = 0;
    let before = seen.position.clone();
    for (let i = 0; i < 60 * 14; i++) {
      const now = (i / 60) * 1000;
      real.drive(STEP, { throttle: 0.8, steer: Math.sin(i / 90) * 0.6, handbrake: false });
      trail.push({ t: now, x: real.position.x, z: real.position.z });
      const { position, heading, speed, slide, yawRate, steer } = real;
      if (i % 5 === 0 && i % 85 !== 0) mail.push({ at: now + 40 + ((i * 7) % 60), car: [now, position.x, position.z, heading, speed, slide, yawRate, steer, 0, 1] });
      while (mail[0]?.at <= now) remote.receive(mail.shift()?.car as CarData, 'a');
      remote.update(STEP, seen);
      if (now > 2000) {
        worst = Math.max(worst, Math.min(...trail.slice(-60).map(({ x, z }) => Math.hypot(x - seen.position.x, z - seen.position.z))));
        largest = Math.max(largest, seen.position.distanceTo(before) / STEP - seen.speed);
      }
      before = seen.position.clone();
    }
    // 지나온 길 위에 있고, 갑자기 튀지 않는다.
    expect(worst).toBeLessThan(0.35);
    expect(largest).toBeLessThan(5);
  });
});
