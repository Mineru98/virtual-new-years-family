import { describe, expect, it } from 'vitest';
import { Cues } from '../src/game/cues';
import { clockText, EVENT, TOLLS } from '../src/game/new-year';
import { gala, GALA_LIT, program } from '../src/world/drone-shapes';
import { Pen } from '../src/world/drone-pen';

describe('새해 카운트다운 행사의 시간표', () => {
  it('남은 시간을 분과 초로 적는다', () => {
    expect(clockText(300)).toBe('5:00');
    expect(clockText(59.2)).toBe('1:00');
    expect(clockText(7.1)).toBe('0:08');
    expect(clockText(3661)).toBe('1:01:01');
    expect(clockText(-3)).toBe('0:00');
  });

  it('드론의 그림은 때가 된 순서대로 있고, 다음 그림이 오기 전에 다 모인다', () => {
    for (const show of [program, gala]) {
      show.forEach(({ at, travel, name }, i) => {
        const next = show[i + 1];
        if (next) expect(at + travel, name).toBeLessThanOrEqual(next.at);
      });
    }
  });

  it('드론이 마지막 15초를 1초마다 하나씩 센다', () => {
    for (let left = 15; left > 0; left--) {
      const shown = gala.filter(({ at }) => at <= -left + 0.5).at(-1);
      expect(shown?.name).toBe(String(left));
    }
    expect(gala.find(({ at }) => at === 0)?.name).toBe('새해 0시');
  });

  it('새 그림은 드론 1500대로 그릴 수 있고 크기를 벗어나지 않는다', () => {
    for (const name of ['4:00', '붉은 양의 해 2027', '해 속의 양', '양 가족', '60']) {
      const pen = new Pen(1.6);
      gala.find((formation) => formation.name === name)?.draw(pen);
      expect(pen.dots.length, name).toBeGreaterThan(200);
      for (const { x, y } of pen.dots) expect(Math.max(Math.abs(x), Math.abs(y)), name).toBeLessThan(56);
    }
  });

  it('붉은 양이 떠 있는 동안에 단체 사진을 찍고, 종은 행사 안에 모두 울린다', () => {
    expect(gala.filter(({ at }) => at <= EVENT.shutter).at(-1)?.name).toBe('붉은 양');
    expect((TOLLS - 1) * EVENT.toll).toBeLessThan(EVENT.end);
    expect(GALA_LIT[1]).toBeLessThan(EVENT.end);
  });

  it('도중에 들어온 사람에게는 지나간 일이 한꺼번에 일어나지 않는다', () => {
    let rung = 0;
    const cues = new Cues(Array.from({ length: TOLLS }, (_, i) => ({ at: i * EVENT.toll, run: () => rung++ })));
    cues.update(40);
    cues.update(40.1);
    expect(rung).toBe(0);
    cues.update(41.1);
    expect(rung).toBe(1);
  });
});
