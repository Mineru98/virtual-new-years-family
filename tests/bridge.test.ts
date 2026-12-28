import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bridgePath, cableHeight, MODULE } from '../src/world/bridge-path';
import type { LandData } from '../src/world/land';
import { gwangalli } from '../src/world/maps/gwangalli';

const plan = gwangalli.bridge!;
const { road } = JSON.parse(readFileSync('public/world/gwangalli/world.json', 'utf8')) as LandData;
const path = bridgePath(road, plan);

describe('광안대교', () => {
  it('상판이 북쪽 땅에서 남쪽 땅까지 빈틈없이 이어진다', () => {
    expect(path.modules.length).toBe(path.joints.length - 1);
    expect(path.joints[0].at.z).toBeCloseTo(plan.landings[0], 1);
    expect(path.joints.at(-1)!.at.z).toBeCloseTo(plan.landings[1], 1);
    const end = new Vector3();
    path.modules.forEach((matrix, i) => {
      expect(end.set(0, 0, -MODULE / 2).applyMatrix4(matrix).distanceTo(path.joints[i].at)).toBeLessThan(0.02);
      expect(end.set(0, 0, MODULE / 2).applyMatrix4(matrix).distanceTo(path.joints[i + 1].at)).toBeLessThan(0.02);
    });
  });

  it('토막의 길이가 모델과 거의 같아서 늘어나 보이지 않는다', () => {
    for (let i = 1; i < path.joints.length; i++) expect(path.joints[i].at.distanceTo(path.joints[i - 1].at) / MODULE).toBeCloseTo(1, 1);
  });

  it('주탑과 앵커리지가 이음매에 놓인다', () => {
    for (const z of [...plan.towers, ...plan.anchors]) expect(Math.min(...path.joints.map((joint) => Math.abs(joint.at.z - z)))).toBeLessThan(0.1);
  });

  it('도로 위에 상판이 놓인다', () => {
    const p = new Vector3();
    for (const [x, z, y] of road) {
      if (Math.abs(x - plan.x) > 60 || Math.abs(z) > 351) continue;
      const i = path.joints.findIndex((joint) => joint.at.z > z) - 1;
      const { at } = path.joints[i];
      p.lerpVectors(at, path.joints[i + 1].at, (z - at.z) / (path.joints[i + 1].at.z - at.z));
      expect(Math.abs(p.y - y)).toBeLessThan(0.03);
      expect(Math.abs(p.x - x)).toBeLessThan(0.2);
    }
  });

  it('케이블이 주탑 위에서 가장 높고 매끄럽게 넘어간다', () => {
    const middle = 21.6;
    const height = (z: number) => cableHeight(z, plan, middle);
    expect(height(0)).toBeCloseTo(middle + plan.cableGap, 1);
    const top = height(plan.towers[1]);
    expect(top).toBeLessThan(plan.towerTop);
    expect(top).toBeGreaterThan(plan.towerTop - 2);
    expect(height(115.001)).toBeCloseTo(top, 2);
    for (let z = -200; z < 200; z += 0.5) expect(height(z)).toBeLessThanOrEqual(top + 0.01);
    expect(height(plan.anchors[1] - 9)).toBeGreaterThan(20);
  });
});

