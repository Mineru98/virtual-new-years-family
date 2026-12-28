import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { settlePouches } from '../src/game/pouches';
import type { CarData } from '../src/net/messages';
import { Timeline } from '../src/net/timeline';
import { Autopilot, laneAt, nearestOnRoad, roadPath } from '../src/player/autopilot';
import { carTuning } from '../src/player/car-config';
import { CarBody, type CarInput } from '../src/player/car-physics';
import { RemoteCar } from '../src/player/remote-car';
import { MockTerrain } from '../src/world/mock-world';
import { ROAD_HALF_WIDTH } from '../src/world/layout';

const STEP = 1 / 60;
const go: CarInput = { throttle: 1, steer: 0, handbrake: false };
const run = (car: CarBody, seconds: number, input: CarInput, step = STEP) => {
  for (let t = 0; t < seconds - 1e-9; t += step) car.drive(step, input);
};
/** 도로 위에서 도로를 따라 놓는다. */
const onRoad = (terrain = new MockTerrain()) => {
  const car = new CarBody(terrain);
  const lane = laneAt(40, 1, { x: 0, z: 0, heading: 0 });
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

describe('자동차', () => {
  it('묵직하게 가속해서 시속 70 km쯤에서 멈춘다', () => {
    const car = new CarBody(new Plain());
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
    const car = new CarBody(new Plain());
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
    const slow = new CarBody(new Plain());
    slow.place(0, 0, 0);
    run(slow, 1.2, go);
    const radius = (car: CarBody) => Math.abs(car.speed / car.yawRate);
    run(slow, 0.8, { throttle: 0.2, steer: 1, handbrake: false });
    expect(slow.yawRate).toBeLessThan(0);
    expect(slow.position.x).toBeLessThan(0);
    const fast = new CarBody(new Plain());
    fast.place(0, 0, 0);
    run(fast, 9, go);
    run(fast, 0.8, { throttle: 1, steer: 1, handbrake: false });
    expect(radius(fast)).toBeGreaterThan(radius(slow) * 2.5);
    // 옆으로 넘어질 만큼 급하게 돌지 않는다.
    expect(Math.abs(fast.speed * fast.yawRate)).toBeLessThan(carTuning.grip * 1.05);
  });

  it('핸드브레이크를 당기며 돌면 뒤가 미끄러지고, 놓으면 다시 잡힌다', () => {
    const car = new CarBody(new Plain());
    car.place(0, 0, 0);
    run(car, 5, go);
    run(car, 0.7, { throttle: 0.4, steer: 1, handbrake: true });
    expect(Math.abs(car.slide)).toBeGreaterThan(1.5);
    run(car, 1.5, { throttle: 0.4, steer: 0, handbrake: false });
    expect(Math.abs(car.slide)).toBeLessThan(0.3);
  });

  it('화면이 느린 휴대폰에서도 같은 만큼 달린다', () => {
    const [smooth, choppy] = [new CarBody(new Plain()), new CarBody(new Plain())];
    for (const car of [smooth, choppy]) car.place(0, 0, 0);
    const input: CarInput = { throttle: 0.8, steer: 0.3, handbrake: false };
    run(smooth, 4, input, 1 / 120);
    run(choppy, 4, input, 1 / 20);
    expect(smooth.position.distanceTo(choppy.position)).toBeLessThan(1.2);
  });

  it('길 밖에서는 느려지고, 비탈에서는 내려가는 쪽으로 밀린다', () => {
    const grass = new CarBody(new MockTerrain());
    grass.place(-20, 0, 0);
    run(grass, 12, go);
    expect(grass.speed).toBeLessThan(carTuning.topSpeed * 0.55);
    class Slope extends Plain {
      override heightAt(_x = 0, z = 0): number {
        return -z * 0.12;
      }
      override normalAt(_x: number, _z: number, target: Parameters<MockTerrain['normalAt']>[2]) {
        return target.set(0, 1, 0.12).normalize();
      }
    }
    const [down, up] = [new CarBody(new Slope()), new CarBody(new Slope())];
    down.place(0, 0, 0);
    up.place(0, 0, Math.PI);
    run(down, 3, go);
    run(up, 3, go);
    expect(down.speed).toBeGreaterThan(up.speed + 2);
    expect(down.pitch).toBeGreaterThan(0.05);
    // 멈춰 둔 차는 비탈에서도 굴러 내려가지 않는다.
    const parked = new CarBody(new Slope());
    parked.place(0, 0, 0);
    run(parked, 5, { throttle: 0, steer: 0, handbrake: false });
    expect(parked.position.z).toBeCloseTo(0, 1);
  });

  it('벽과 바다를 뚫고 지나가지 못한다', () => {
    const terrain = new MockTerrain();
    terrain.add({ type: 'box', x: -20, z: 30, half: [6, 1], angle: 0 });
    const car = new CarBody(terrain);
    car.place(-20, 0, 0);
    let impact = 0;
    for (let i = 0; i < 600; i++) {
      car.drive(STEP, go);
      impact = Math.max(impact, car.impact);
    }
    expect(impact).toBeGreaterThan(3);
    expect(Math.abs(car.position.x + 20) > 6 || car.position.z < 29).toBe(true);
    const beach = new CarBody(new MockTerrain());
    beach.place(135, 60, Math.PI / 2);
    run(beach, 10, go);
    expect(beach.position.x).toBeLessThan(150);
    expect(new MockTerrain().heightAt(beach.position.x, beach.position.z)).toBe(3);
  });
});

describe('복주머니의 자리', () => {
  it('바다에 놓인 것은 걸어갈 수 있는 가까운 땅으로 옮긴다', () => {
    const terrain = new MockTerrain();
    const pouches = [new Vector3(100, 3, 0), new Vector3(162, -2, 40)];
    settlePouches({ terrain, pouches });
    expect(pouches[0].toArray()).toEqual([100, 3, 0]);
    expect(pouches[1].distanceTo(new Vector3(162, 3, 40))).toBeLessThan(15);
    expect(terrain.resolve(pouches[1].clone(), 0.3)).toBe(false);
  });
});

describe('자동 드라이브', () => {
  it('도로를 벗어나지 않고 32 km/h쯤으로 한 바퀴를 돈다', () => {
    const terrain = new MockTerrain();
    for (const turned of [0, Math.PI]) {
      const car = onRoad(terrain);
      car.place(car.position.x, car.position.z, car.heading + turned);
      const pilot = new Autopilot();
      pilot.start(car.position.x, car.position.z, car.heading);
      const visited = new Set<number>();
      let worst = 0;
      let distance = 0;
      let time = 0;
      for (; time < 420; time += STEP) {
        car.drive(STEP, pilot.steer(car.position.x, car.position.z, car.heading, car.speed));
        distance += car.speed * STEP;
        const near = nearestOnRoad(car.position.x, car.position.z);
        visited.add(near >> 3);
        worst = Math.max(worst, Math.hypot(roadPath[near * 2] - car.position.x, roadPath[near * 2 + 1] - car.position.z));
      }
      expect(visited.size).toBeGreaterThanOrEqual(Math.floor(roadPath.length / 2 / 8));
      // 한쪽 바퀴도 길 밖으로 나가지 않는다.
      expect(worst).toBeLessThan(ROAD_HALF_WIDTH - 0.4 + 0.3);
      const average = (distance / time) * 3.6;
      expect(average).toBeGreaterThan(25);
      expect(average).toBeLessThan(35);
    }
  });

  it('주차장에서 출발해도 도로로 올라간다', () => {
    const car = new CarBody(new MockTerrain());
    car.place(101, 14, Math.PI / 2);
    const pilot = new Autopilot();
    pilot.start(101, 14, Math.PI / 2);
    for (let t = 0; t < 14; t += STEP) car.drive(STEP, pilot.steer(car.position.x, car.position.z, car.heading, car.speed));
    const near = nearestOnRoad(car.position.x, car.position.z);
    expect(Math.hypot(roadPath[near * 2] - car.position.x, roadPath[near * 2 + 1] - car.position.z)).toBeLessThan(2.6);
    expect(car.speed).toBeGreaterThan(5);
  });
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
    const [real, seen] = [new CarBody(terrain), new CarBody(terrain)];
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
      if (i % 5 === 0 && i % 85 !== 0) mail.push({ at: now + 40 + ((i * 7) % 60), car: [now, position.x, position.z, heading, speed, slide, yawRate, steer, 0] });
      while (mail[0]?.at <= now) remote.receive(mail.shift()?.car as CarData);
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
