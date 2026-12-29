// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { laneAt } from '../src/player/autopilot';
import { CarBody } from '../src/player/car-physics';
import { Leap } from '../src/player/leap';
import { bikeSpecs, vehicles } from '../src/player/vehicles';
import { MockTerrain } from '../src/world/mock-world';
import { createFamily } from './tools/family';

const DT = 1 / 60;

describe('점프의 높이', () => {
  it('사람은 한 번에 50~70 cm쯤 떠올랐다가 내려오고, 떠 있는 동안에는 또 뛰지 않는다', () => {
    const leap = new Leap();
    expect(leap.start()).toBe(true);
    expect(leap.start()).toBe(false);
    let top = 0;
    let time = 0;
    while (leap.flying && time < 3) {
      leap.update(DT);
      top = Math.max(top, leap.height);
      time += DT;
    }
    expect(leap.landed).toBe(true);
    expect(top).toBeGreaterThan(0.5);
    expect(top).toBeLessThan(0.7);
    expect(time).toBeLessThan(0.8);
    expect(leap.start()).toBe(true);
  });

  it('탈것마다 정한 높이만큼 뛰고, 떠 있는 동안 빠르기를 잃지 않으며, 땅에 닿으면 알려 준다', () => {
    for (const spec of [vehicles[0], vehicles[1], bikeSpecs.bicycle, bikeSpecs.motorbike]) {
      const terrain = new MockTerrain();
      const lane = laneAt(40, 1, { x: 0, z: 0, heading: 0 });
      const body = new CarBody(terrain, spec);
      body.place(lane.x, lane.z, lane.heading);
      body.speed = 8;
      body.gear = 2;
      expect(body.hop()).toBe(true);
      expect(body.hop()).toBe(false);
      let [top, landed] = [0, 0];
      for (let t = 0; t < 1.5; t += DT) {
        const { speed, air } = body;
        body.drive(DT, { throttle: 0, steer: 0, handbrake: false });
        if (air > 0 && body.air > 0) expect(body.speed).toBeCloseTo(speed, 1);
        top = Math.max(top, body.air);
        if (body.landed > 0) landed++;
      }
      expect(top / spec.hop).toBeGreaterThan(0.85);
      expect(top / spec.hop).toBeLessThan(1.05);
      expect(landed).toBe(1);
      expect(body.air).toBe(0);
    }
  });
});

describe('함께 뛰기', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('한 사람이 점프 단추를 누르면 여덟 화면에서 모두 그 사람만 뛰어오른다', () => {
    const { people, run } = createFamily(8);
    run(0.6);
    const [me, ...others] = people;
    const button = me.ui.querySelector<HTMLButtonElement>('.hud > .jump')!;
    expect(button.hidden).toBe(false);
    button.dispatchEvent(new Event('pointerdown'));
    const tops = others.map(() => 0);
    let mine = 0;
    let wrong = 0;
    run(1.2, () => {
      mine = Math.max(mine, me.game.debug.me.group.position.y - me.walker.motion.position.y);
      others.forEach((side, i) => {
        for (const { player } of side.crew.family) if (player.leap.flying && side.crew.known(me.id)?.player !== player) wrong++;
        const seen = side.crew.known(me.id)!;
        tops[i] = Math.max(tops[i], seen.avatar.group.position.y - seen.player.position.y);
      });
    });
    expect(mine).toBeGreaterThan(0.45);
    for (const top of tops) expect(top).toBeGreaterThan(0.45);
    expect(wrong).toBe(0);
    // 다 내려온 뒤에는 땅에 서 있고 몸도 원래대로이다.
    expect(me.game.debug.me.group.position.y).toBeCloseTo(me.walker.motion.position.y, 3);
    expect(me.game.debug.me.group.scale.y).toBeCloseTo(1, 3);
  });

  it('달리면서 뛰어도 가던 곳으로 가고, 앉아 있으면 뛰지 않는다', () => {
    const { people: [a], run } = createFamily(1);
    run(0.3);
    a.input.move.set(0, 1);
    run(1);
    const from = a.walker.motion.position.clone();
    a.play.jumps.jump();
    run(0.5);
    expect(a.walker.motion.position.distanceTo(from)).toBeGreaterThan(1);
    run(1);
    a.input.move.set(0, 0);
    a.walker.sit(vehicles[0].firstPlace + 3);
    run(0.2);
    a.play.jumps.jump();
    run(0.1);
    expect(a.walker.motion.leap.flying).toBe(false);
    expect(a.ui.querySelector<HTMLButtonElement>('.hud > .jump')!.hidden).toBe(true);
  });

  it('운전하는 사람이 뛰면 탈것이 뛰고, 함께 탄 사람의 화면에서도 같이 떠오른다', () => {
    const { people: [a, b, c], run } = createFamily(3);
    const lane = laneAt(40, 1, { x: 0, z: 0, heading: 0 });
    for (const side of [a, b, c]) side.play.rides.list[1].moveTo([lane.x, lane.z, lane.heading]);
    a.walker.sit(vehicles[1].firstPlace);
    b.walker.sit(vehicles[1].firstPlace + 1);
    run(0.6);
    a.input.move.set(0, 1);
    run(2);
    b.play.jumps.jump();
    run(0.2);
    expect(a.play.rides.list[1].body.air).toBe(0);
    a.play.jumps.jump();
    const tops = [0, 0, 0];
    const heads = [0, 0, 0];
    run(1.4, () => {
      [a, b, c].forEach((side, i) => {
        const { body } = side.play.rides.list[1];
        tops[i] = Math.max(tops[i], body.air);
        const rider = i === 1 ? side.game.debug.me : side.crew.known(b.id)!.avatar;
        heads[i] = Math.max(heads[i], rider.group.position.y - body.position.y);
      });
    });
    for (const top of tops) expect(top).toBeGreaterThan(vehicles[1].hop * 0.8);
    for (const head of heads) expect(Math.abs(head - heads[0])).toBeLessThan(0.12);
    run(1);
    for (const side of [a, b, c]) expect(side.play.rides.list[1].body.air).toBe(0);
  });
});
