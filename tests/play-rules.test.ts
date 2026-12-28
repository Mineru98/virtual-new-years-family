import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Sound } from '../src/core/sound';
import { SHOW_SECONDS } from '../src/world/timeline';
import { MIDNIGHT_SECONDS } from '../src/world/timeline';
import { MockWorld } from '../src/world/mock-world';
import { map } from '../src/world/layout';
import { receives } from '../src/game/bows';
import { besideOf, breaksLoop, freeHand, gapFor, groupSize, handsOf, NOBODY, noLeads, overflows, rootOf, sideOf, type Side } from '../src/game/chain';
import { FireworkShow } from '../src/game/firework-show';
import { skySpot } from '../src/game/fireworks';
import { LightTrails } from '../src/game/light-trail';
import { cameraFor, frontCount, lineUp, placeOf, type Sitter } from '../src/game/line-up';
import { countInRound, GOAL, Peal, powerOf, roundsOf, TOGETHER } from '../src/game/peal';
import { Shelf } from '../src/game/shelf';
import { slotFor } from '../src/game/slots';
import { BLESSING_LIMIT } from '../src/net/validate';
import { blessings, listNames } from '../src/ui/blessing';
import { writeScore } from '../src/core/score';

describe('손을 잡은 줄', () => {
  /** [따라가는 사람, 앞사람]의 목록으로 줄을 만든다. */
  const chain = (...pairs: [number, number][]) => {
    const leads = noLeads();
    for (const [who, leader] of pairs) leads[who] = leader;
    return leads;
  };

  it('맨 앞사람과 줄의 길이, 잡은 손의 수를 센다', () => {
    const leads = chain([1, 0], [2, 1], [3, 0], [5, 4]);
    expect([0, 1, 2, 3, 4, 5, 6].map((who) => rootOf(leads, who))).toEqual([0, 0, 0, 0, 4, 4, 6]);
    expect([0, 1, 2, 3].map((who) => handsOf(leads, who))).toEqual([2, 2, 1, 1]);
    expect([0, 2, 5, 6].map((who) => groupSize(leads, who))).toEqual([4, 4, 2, 1]);
  });

  it('여덟 명이 차례로 잡으면 한 줄이 되고, 아무도 세 손을 쓰지 않는다', () => {
    const leads = noLeads();
    for (let me = 1; me < 8; me++) {
      // 모두 0번의 손을 잡으려고 한다.
      const found = freeHand(leads, me, 0, (who) => Math.abs(who - me));
      expect(found).not.toBe(NOBODY);
      leads[me] = found;
    }
    expect(groupSize(leads, 0)).toBe(8);
    for (let who = 0; who < 8; who++) expect(handsOf(leads, who)).toBeLessThanOrEqual(2);
    expect(freeHand(leads, 3, 6, () => 1)).toBe(NOBODY);
  });

  it('서로 동시에 손을 잡으면 번호가 가장 작은 한 사람만 놓는다', () => {
    const pair = chain([2, 5], [5, 2]);
    expect(rootOf(pair, 2)).toBe(NOBODY);
    expect([0, 1, 2, 3, 4, 5, 6, 7].filter((who) => breaksLoop(pair, who))).toEqual([2]);
    const ring = chain([1, 4], [4, 6], [6, 1], [7, 6]);
    expect([0, 1, 2, 3, 4, 5, 6, 7].filter((who) => breaksLoop(ring, who))).toEqual([1]);
    expect([0, 1, 2].filter((who) => breaksLoop(chain([1, 0], [2, 1]), who))).toEqual([]);
  });

  it('셋이 한 사람의 손을 잡으면 번호가 가장 큰 사람이 옮긴다', () => {
    const leads = chain([1, 0], [2, 0], [3, 0]);
    expect([1, 2, 3].filter((who) => overflows(leads, who))).toEqual([3]);
    const middle = chain([1, 0], [2, 1], [3, 1]);
    expect([2, 3].filter((who) => overflows(middle, who))).toEqual([3]);
    expect(overflows(chain([1, 0], [2, 0]), 2)).toBe(false);
  });

  it('옆자리는 앞사람의 왼쪽이나 오른쪽이고, 아이와는 더 가깝다', () => {
    const spot = { x: 0, z: 0 };
    for (const heading of [0, 0.7, 2.4, -1.9]) {
      const leader = { x: 3, z: -2, heading };
      for (const side of [1, -1] as Side[]) {
        besideOf(leader, side, 0.7, 0.1, spot);
        expect(sideOf(leader, spot.x, spot.z, side === 1 ? -1 : 1)).toBe(side);
        expect(Math.hypot(spot.x - 3, spot.z + 2)).toBeCloseTo(Math.hypot(0.7, 0.1), 6);
      }
      // 바로 뒤에 있으면 있던 쪽을 지킨다.
      expect(sideOf(leader, 3 - Math.sin(heading), -2 - Math.cos(heading), -1)).toBe(-1);
    }
    expect(gapFor(1.1, 1.75)).toBeLessThan(gapFor(1.75, 1.75));
  });
});

describe('설 자리 나누기', () => {
  const slots = Array.from({ length: 8 }, (_, i) => ({ x: Math.floor(i / 2) * 0.7, z: i % 2 }));

  it('같은 곳에 모여 있다가 동시에 눌러도 여덟 명이 모두 다른 자리로 간다', () => {
    const comers = Array.from({ length: 8 }, (_, order) => ({ order, x: 1, z: 3 + order * 0.01 }));
    const found = comers.map(({ order }) => slotFor(slots, comers, order, 0.18));
    expect([...found].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(slotFor(slots.slice(0, 7), comers, 7)).toBe(-1);
  });

  it('이미 서 있는 사람의 자리는 뺏지 않고, 내 자리에 서 있으면 그대로 쓴다', () => {
    const comers = [{ order: 0, x: 0, z: 0.2 }, { order: 5, x: 0, z: 0 }];
    expect([slotFor(slots, comers, 0), slotFor(slots, comers, 5)]).toEqual([0, 2]);
    expect(slotFor(slots, [{ order: 0, x: 0, z: -0.6 }, { order: 5, x: 0.1, z: 0 }], 0)).toBe(2);
    expect(slotFor(slots, [{ order: 0, x: 0, z: -0.6 }, { order: 5, x: 0.1, z: 0 }], 5)).toBe(0);
    expect(slotFor(slots, [{ order: 3, x: 0, z: -4 }], 3)).toBe(0);
  });
});

describe('새해 종', () => {
  it('1.2초 안에 친 종은 하나의 울림으로 모으고, 같은 사람은 한 번만 센다', () => {
    const peal = new Peal();
    expect(peal.strike('a', 10)).toBe(1);
    expect(peal.strike('b', 10.5)).toBe(2);
    expect(peal.strike('b', 10.6)).toBe(2);
    expect(peal.open(10 + TOGETHER)).toBe(true);
    expect(peal.strike('c', 10 + TOGETHER)).toBe(3);
    expect(peal.open(10 + TOGETHER + 0.01)).toBe(false);
    // 첫 종에서 센다. 이어서 쳐도 끝없이 모이지 않는다.
    expect(peal.strike('d', 11.5)).toBe(1);
    expect(peal.strike('a', 60)).toBe(1);
  });

  it('여럿이 칠수록 크게 울리고, 서른세 번마다 한 바퀴이다', () => {
    const powers = [1, 2, 3, 4, 5, 8].map(powerOf);
    expect(powers[0]).toBe(0);
    expect(powers.at(-1)).toBe(1);
    for (let i = 1; i < 5; i++) expect(powers[i]).toBeGreaterThan(powers[i - 1]);
    expect([0, 1, 32, 33, 34, 66].map(countInRound)).toEqual([0, 1, 32, GOAL, 1, GOAL]);
    expect([0, 32, 33, 65, 66].map(roundsOf)).toEqual([0, 0, 1, 1, 2]);
  });
});

describe('가족사진', () => {
  const heights = [1.72, 1.6, 1.68, 1.55, 1.05, 1.2, 0.95, 1.75];
  const family = (count: number): Sitter[] => heights.slice(0, count).map((height, i) => ({ id: `p${i}`, height, x: i * 1.3 - 4, z: (i * 7) % 5 }));

  it('어느 화면에서 계산해도 순서가 같고, 모두 한 번씩만 있다', () => {
    for (let count = 1; count <= 8; count++) {
      const line = lineUp(family(count), 0.4);
      expect(new Set(line).size).toBe(count);
      expect(lineUp([...family(count)].reverse(), 0.4)).toEqual(line);
    }
  });

  it('작은 사람들이 앞줄에 서고, 줄마다 큰 사람이 가운데에 선다', () => {
    const line = lineUp(family(8), 0);
    const tall = (id: string) => heights[Number(id.slice(1))];
    const front = line.slice(0, frontCount(8)).map(tall);
    const back = line.slice(frontCount(8)).map(tall);
    expect(Math.max(...front)).toBeLessThanOrEqual(Math.min(...back));
    expect(Math.max(front[1], front[2])).toBe(Math.max(...front));
    expect(Math.min(back[0], back[3])).toBe(Math.min(...back));
    // 앞줄은 앉아서 키가 7할쯤 되므로, 뒷줄의 얼굴이 모두 그 위로 보인다.
    for (let count = 4; count <= 8; count++) {
      const all = lineUp(family(count), 0).map(tall);
      expect(Math.max(...all.slice(0, frontCount(count))) * 0.72).toBeLessThan(Math.min(...all.slice(frontCount(count))) * 0.8);
    }
  });

  it('서로 겹치지 않고 모두 화면 안에 있다', () => {
    const at: [number, number, number] = [30, 2, 100];
    for (const heading of [0, 1.5, -2.2]) {
      for (let total = 1; total <= 8; total++) {
        const places = Array.from({ length: total }, (_, i) => placeOf(i, total, at, heading));
        for (let a = 0; a < total; a++) for (let b = a + 1; b < total; b++) expect(Math.hypot(places[a].x - places[b].x, places[a].z - places[b].z), `${total}명 ${a} ${b}`).toBeGreaterThan(0.55);
        for (const [aspect, fov] of [[0.8, 55], [1.6, 50], [0.46, 62]]) {
          const { back, up } = cameraFor(total, aspect, fov);
          const eye = { x: at[0] + Math.sin(heading) * back, z: at[2] + Math.cos(heading) * back };
          const half = Math.atan(Math.tan((fov * Math.PI) / 360) * aspect);
          for (const { x, z } of places) {
            const dx = x - eye.x;
            const dz = z - eye.z;
            const ahead = -(dx * Math.sin(heading) + dz * Math.cos(heading));
            const across = dx * Math.cos(heading) - dz * Math.sin(heading);
            expect(ahead).toBeGreaterThan(1.2);
            // 어깨까지 담긴다.
            expect(Math.atan((Math.abs(across) + 0.28) / ahead), `${total}명 ${aspect}`).toBeLessThan(half);
          }
          expect(up).toBeGreaterThan(1);
        }
      }
    }
  });
});

describe('세배와 봉투', () => {
  it('절하는 사람의 앞에 있는 사람만 세배를 받는다', () => {
    const bower = { x: 5, z: 5 };
    expect(receives(bower, 0, { x: 5, z: 6.6 })).toBe(true);
    expect(receives(bower, 0, { x: 6, z: 6.8 })).toBe(true);
    expect(receives(bower, 0, { x: 5, z: 3.4 })).toBe(false);
    expect(receives(bower, 0, { x: 7, z: 5.2 })).toBe(false);
    expect(receives(bower, 0, { x: 5, z: 9 })).toBe(false);
    expect(receives(bower, Math.PI * 3 + 0.1, { x: 5, z: 3.4 })).toBe(true);
  });

  it('고르는 덕담은 봉투에 다 들어가고, 이름이 많으면 줄여 쓴다', () => {
    for (const text of blessings) expect([...text].length, text).toBeLessThanOrEqual(BLESSING_LIMIT);
    expect(new Set(blessings).size).toBe(blessings.length);
    expect(listNames(['하나'])).toBe('하나');
    expect(listNames(['하나', '두리', '세찬'])).toBe('하나, 두리, 세찬');
    expect(listNames(['하나', '두리', '세찬', '네모', '다온'])).toBe('하나, 두리 외 3명');
  });
});

describe('사람마다 쓰는 물건', () => {
  it('내려놓은 물건을 다음 사람이 이어서 쓴다', () => {
    let made = 0;
    const hidden: number[] = [];
    const shelf = new Shelf<number>(() => made++, (thing) => void hidden.push(thing));
    let fresh = 0;
    const get = (id: string) => shelf.take(id, () => fresh++);
    expect([get('a'), get('b'), get('a')]).toEqual([0, 1, 0]);
    expect(fresh).toBe(2);
    shelf.release('a');
    shelf.release('a');
    expect(hidden).toEqual([0]);
    expect(get('c')).toBe(0);
    expect([...shelf.taken.keys()].sort()).toEqual(['b', 'c']);
    expect(made).toBe(2);
  });
});

describe('불꽃과 빛', () => {
  const quiet = new Proxy({}, { get: () => () => {} }) as Sound;

  it('여덟 명이 한꺼번에 쏘아도 정한 수만 떠 있고, 줄이 넘치면 오래된 것부터 버린다', () => {
    for (const [tier, most] of [[0, 4], [1, 6], [2, 9]]) {
      const show = new FireworkShow(new MockWorld(new Scene()), quiet, tier, new Vector3());
      for (let i = 0; i < 40; i++) show.queue('ring', new Vector3(0, 50, 0), i);
      expect(show.busy).toBe(10);
      show.update(1 / 30);
      expect(show.busy).toBe(10);
      const shells = (show as unknown as { shells: { active: boolean }[] }).shells;
      expect(shells.filter(({ active }) => active)).toHaveLength(Math.min(10, most));
      for (let t = 0; t < 40; t += 1 / 30) show.update(1 / 30);
      expect(show.busy).toBe(0);
    }
  });

  it('드론쇼를 하는 동안에는 무대의 옆으로 비켜서 터뜨린다', () => {
    const { x, z, width } = map.stage;
    const from = { x: x + 260, z };
    const at = new Vector3();
    for (let i = 0; i <= 20; i++) {
      const dice = [Math.abs(Math.sin(i)), i / 20, Math.abs(Math.cos(i * 3))] as const;
      skySpot(from, true, dice, at);
      expect(Math.abs(at.z - z)).toBeGreaterThan(width * 0.6);
      expect(at.y).toBeLessThan(55);
      skySpot(from, false, dice, at);
      expect(at.y).toBeGreaterThan(40);
      expect(Math.abs(at.x - from.x)).toBeGreaterThan(100);
    }
  });

  it('여덟 명이 함께 그려도 마디의 수가 넘치지 않고, 놓으면 사라진다', () => {
    const budget = 320;
    const trails = new LightTrails(8, budget);
    const camera = new Vector3(0, 2, 5);
    const tip = new Vector3();
    for (let frame = 0; frame < 120; frame++) {
      trails.strands.forEach((strand, i) => {
        strand.life = 3;
        strand.push(tip.set(i + Math.sin(frame * 0.3), 1.5 + Math.cos(frame * 0.3), 0));
      });
      trails.update(1 / 30, camera);
      expect(trails.strands.reduce((sum, { count }) => sum + count, 0)).toBeLessThanOrEqual(budget);
    }
    expect(trails.mesh.visible).toBe(true);
    for (let i = 0; i < 8; i++) expect(trails.strands[i].count).toBeGreaterThan(20);
    for (const value of (trails.mesh.geometry.getAttribute('position').array as Float32Array)) expect(Number.isFinite(value)).toBe(true);
    for (let frame = 0; frame < 120; frame++) trails.update(1 / 30, camera);
    expect(trails.mesh.visible).toBe(false);
  });
});

describe('드론쇼 음악', () => {
  const cues = writeScore();

  it('시간 순서로 적혀 있고 쇼가 끝나기 전에 끝난다', () => {
    for (let i = 1; i < cues.length; i++) expect(cues[i].at).toBeGreaterThanOrEqual(cues[i - 1].at);
    expect(cues[0].at).toBeGreaterThanOrEqual(0);
    expect(cues.at(-1)!.at).toBeGreaterThan(SHOW_SECONDS - 16);
    expect(cues.at(-1)!.at).toBeLessThan(SHOW_SECONDS);
  });

  it('카운트다운에는 1초마다 북이 울리고, 새해 0시에 가장 많은 악기가 함께 시작한다', () => {
    const at = (second: number) => cues.filter((cue) => Math.abs(cue.at - second) < 0.03).length;
    for (let left = 10; left > 0; left--) expect(at(MIDNIGHT_SECONDS - left), `${left}초 전`).toBeGreaterThan(0);
    const midnight = at(MIDNIGHT_SECONDS);
    for (let second = 0; second < 120; second++) expect(midnight).toBeGreaterThan(at(second));
  });
});
