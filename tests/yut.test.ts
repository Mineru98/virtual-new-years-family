import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { YutState } from '../src/net/messages';
import { newShared } from '../src/net/shared';
import { isShared } from '../src/net/validate';
import { tripsBetween } from '../src/game/yut';
import { CENTER, DONE, HOME, path, remaining, START, stations } from '../src/game/yut-board';
import { movePiece, movesOf, newYut, resultOf, sticksOf, suggest, throwYut, type Team } from '../src/game/yut-rules';
import { gapBetween, STICK, Tumble, TUMBLE_SECONDS } from '../src/game/yut-sticks';

/** 원하는 결과가 나오는 씨앗 */
const seedFor = (result: number, after = 0): number => {
  for (let seed = after + 1; ; seed++) if (resultOf(sticksOf(seed)) === result) return seed;
};

const board = (pieces: YutState['pieces'], throws: number[], turn: Team = 0): YutState => ({ ...newYut(), step: 5, turn, throws, left: 0, pieces });

const move = (state: YutState, piece: number, steps: number): YutState => {
  const found = movesOf(state).find((each) => each.piece === piece && state.throws[each.use] === steps);
  if (!found) throw new Error('둘 수 없는 수입니다');
  return movePiece(state, found)!;
};

describe('윷판', () => {
  it('바깥 길로 돌면 스무 칸이고, 참먹이에 멈춘 말은 한 칸만 더 가면 난다', () => {
    let at = HOME;
    // 모서리에 멈추지 않도록 한 번에 지나간다.
    for (const steps of [3, 4, 4, 5, 4]) at = path(at, steps).at(-1)!;
    expect(at).toBe(START);
    expect(path(START, 1)).toEqual([DONE]);
    expect(path(19, 1)).toEqual([START]);
    expect(path(19, 5)).toEqual([START, DONE]);
  });

  it('모와 뒷모와 가운데에 멈춘 말만 지름길로 간다', () => {
    expect(path(5, 1)).toEqual([21]);
    expect(path(4, 3)).toEqual([5, 6, 7]);
    expect(path(5, 5)).toEqual([21, 22, 23, 24, 25]);
    expect(path(5, 3)).toEqual([21, 22, CENTER]);
    expect(path(25, 2)).toEqual([15, 16]);
    expect(path(22, 3)).toEqual([23, 24, 25]);
    expect(path(10, 5)).toEqual([26, 27, 23, 28, 29]);
    expect(path(27, 2)).toEqual([23, 28]);
    expect(path(9, 2)).toEqual([10, 11]);
    expect(path(CENTER, 3)).toEqual([28, 29, START]);
    expect(path(CENTER, 4)).toEqual([28, 29, START, DONE]);
  });

  it('백도는 온 길로 한 칸 물러나고, 나가지 않은 말은 움직이지 않는다', () => {
    expect(path(HOME, -1)).toEqual([]);
    expect(path(DONE, -1)).toEqual([]);
    expect(path(DONE, 3)).toEqual([]);
    expect(path(1, -1)).toEqual([START]);
    expect(path(21, -1)).toEqual([5]);
    expect(path(26, -1)).toEqual([10]);
    expect(path(28, -1)).toEqual([CENTER]);
    expect(path(17, -1)).toEqual([16]);
  });

  it('남은 칸 수는 지름길을 따라 센다', () => {
    expect([HOME, 5, 10, CENTER, 15, START, DONE].map(remaining)).toEqual([12, 7, 7, 4, 6, 1, 0]);
  });

  it('자리가 서로 겹치지 않고 이웃한 자리의 간격이 고르다', () => {
    for (let a = 1; a < 30; a++) for (let b = a + 1; b < 30; b++) expect(Math.hypot(stations[a].x - stations[b].x, stations[a].z - stations[b].z), `${a} ${b}`).toBeGreaterThan(0.2);
  });
});

describe('윷 던지기', () => {
  it('씨앗이 같으면 결과가 같고, 많이 던지면 확률이 알맞다', () => {
    const count = new Map<number, number>();
    const total = 40000;
    for (let seed = 0; seed < total; seed++) {
      const result = resultOf(sticksOf(seed * 7919));
      count.set(result, (count.get(result) ?? 0) + 1);
    }
    const rate = (result: number) => (count.get(result) ?? 0) / total;
    for (const [result, expected] of [[-1, 0.0384], [1, 0.1152], [2, 0.3456], [3, 0.3456], [4, 0.1296], [5, 0.0256]]) expect(rate(result), `${result}`).toBeCloseTo(expected, 1.7);
    expect(sticksOf(1234)).toEqual(sticksOf(1234));
  });

  it('도, 개, 걸, 윷, 모와 백도를 가린다', () => {
    const [flat, round] = [true, false];
    expect(resultOf([round, flat, round, round])).toBe(1);
    expect(resultOf([flat, round, round, round])).toBe(-1);
    expect(resultOf([flat, flat, round, round])).toBe(2);
    expect(resultOf([flat, flat, flat, round])).toBe(3);
    expect(resultOf([flat, flat, flat, flat])).toBe(4);
    expect(resultOf([round, round, round, round])).toBe(5);
  });

  it('윷이나 모가 나오면 한 번 더 던지고, 다 던진 다음에 말을 옮긴다', () => {
    let state = throwYut(newYut(), seedFor(4))!;
    expect(state).toMatchObject({ turn: 0, throws: [4], left: 1, last: 4, step: 1 });
    expect(movesOf(state)).toEqual([]);
    state = throwYut(state, seedFor(5))!;
    expect(state).toMatchObject({ throws: [4, 5], left: 1 });
    state = throwYut(state, seedFor(2))!;
    expect(state).toMatchObject({ turn: 0, throws: [4, 5, 2], left: 0 });
    expect(throwYut(state, 1)).toBeNull();
    expect(movesOf(state)).toHaveLength(3);
    state = move(state, 0, 5);
    expect(state).toMatchObject({ turn: 0, throws: [4, 2], pieces: [[5, HOME], [HOME, HOME]] });
    state = move(state, 0, 2);
    expect(state.pieces[0]).toEqual([22, HOME]);
    state = move(state, 1, 4);
    expect(state).toMatchObject({ turn: 1, throws: [], left: 1, pieces: [[22, 4], [HOME, HOME]] });
  });

  it('판에 말이 없을 때 백도가 나오면 차례가 넘어간다', () => {
    const state = throwYut(newYut(), seedFor(-1))!;
    expect(state).toMatchObject({ turn: 1, throws: [], left: 1, last: -1 });
  });
});

describe('말 옮기기', () => {
  it('상대편 말을 잡으면 처음으로 돌려보내고 한 번 더 던진다', () => {
    const state = move(board([[2, HOME], [5, 5]], [3]), 0, 3);
    expect(state).toMatchObject({ turn: 0, left: 1, pieces: [[5, HOME], [HOME, HOME]] });
  });

  it('잡은 다음에도 남은 윷은 그대로 쓴다', () => {
    let state = move(board([[2, HOME], [5, 9]], [3, 1]), 0, 3);
    expect(state).toMatchObject({ turn: 0, left: 1, throws: [1] });
    state = throwYut(state, seedFor(2))!;
    expect(state).toMatchObject({ turn: 0, left: 0, throws: [1, 2] });
  });

  it('같은 편을 만나면 업고, 업힌 말은 함께 움직이고 함께 잡힌다', () => {
    let state = move(board([[3, 1], [HOME, HOME]], [2, 1]), 1, 2);
    expect(state.pieces[0]).toEqual([3, 3]);
    expect(movesOf(state)).toHaveLength(1);
    state = move(state, 0, 1);
    expect(state.pieces[0]).toEqual([4, 4]);
    state = move({ ...state, throws: [4], left: 0 }, 0, 4);
    expect(state).toMatchObject({ turn: 1, left: 1, pieces: [[HOME, HOME], [4, HOME]] });
  });

  it('나가지 않은 말끼리는 업지 않는다', () => {
    const state = move(board([[HOME, HOME], [HOME, HOME]], [2]), 0, 2);
    expect(state.pieces[0]).toEqual([2, HOME]);
  });

  it('두 말이 모두 나면 이기고, 더 던지거나 옮길 수 없다', () => {
    const state = move(board([[DONE, 19], [3, 7]], [3]), 1, 3);
    expect(state).toMatchObject({ winner: 0, left: 0, pieces: [[DONE, DONE], [3, 7]] });
    expect(throwYut(state, 1)).toBeNull();
    expect(movesOf({ ...state, throws: [1] })).toEqual([]);
  });

  it('둘 수 없는 수는 받지 않는다', () => {
    const state = board([[2, HOME], [HOME, HOME]], [3]);
    expect(movePiece(state, { use: 1, piece: 0, from: 2, path: [], to: 3, catches: false, stacks: false })).toBeNull();
    expect(movePiece({ ...state, left: 1 }, movesOf(state)[0])).toBeNull();
  });

  it('추천하는 수는 나기, 잡기, 업기의 순서이다', () => {
    expect(suggest(board([[17, 3], [5, HOME]], [2, 3]))).toMatchObject({ piece: 1, catches: true });
    expect(suggest(board([[18, 3], [5, HOME]], [3, 2]))).toMatchObject({ piece: 0, to: DONE });
    expect(suggest(board([[1, 3], [HOME, HOME]], [2]))).toMatchObject({ piece: 0, stacks: true });
    expect(suggest(newYut())).toBeNull();
  });

  it('추천하는 대로 두면 언제나 끝나고, 모든 상태가 연결을 지나갈 수 있다', () => {
    for (let game = 0; game < 300; game++) {
      let state = newYut();
      let turns = 0;
      while (state.winner < 0) {
        const best = suggest(state);
        const next: YutState | null = best ? movePiece(state, best) : throwYut(state, game * 1009 + turns * 31 + 7);
        expect(next).not.toBeNull();
        expect(next!.step).toBe(state.step + 1);
        state = next!;
        if (++turns > 600) throw new Error(`끝나지 않습니다: ${JSON.stringify(state)}`);
        if (game < 20) expect(isShared({ ...newShared(), yut: state })).toBe(true);
      }
      expect(state.pieces[state.winner].every((at) => at === DONE)).toBe(true);
    }
  });
});

describe('보여 주기', () => {
  it('바뀐 상태에서 말이 지나간 길을 찾는다', () => {
    const before = board([[2, HOME], [5, 5]], [3]);
    const trips = tripsBetween(before, move(before, 0, 3));
    expect(trips).toEqual([
      { team: 0, piece: 0, stops: [2, 3, 4, 5], flying: false },
      { team: 1, piece: 0, stops: [5, HOME], flying: true },
      { team: 1, piece: 1, stops: [5, HOME], flying: true },
    ]);
    const start = board([[HOME, 23], [HOME, HOME]], [4]);
    expect(tripsBetween(start, move(start, 1, 4))[0].stops).toEqual([23, 28, 29, START, DONE]);
  });

  it('윷가락은 규칙이 정한 면으로, 서로 겹치지 않고 돗자리 안에서 멈춘다', () => {
    const tray = { halfX: 0.36, halfZ: 0.78 };
    const from = new Vector3(0, 0.9, 1.2);
    const at = new Vector3();
    const turn = new Quaternion();
    const up = new Vector3();
    for (let seed = 1; seed < 400; seed++) {
      const tumble = new Tumble(seed, tray);
      const sticks = sticksOf(seed);
      for (let i = 0; i < 4; i++) {
        tumble.pose(i, TUMBLE_SECONDS + 1, from, at, turn);
        up.set(0, 1, 0).applyQuaternion(turn);
        expect(Math.sign(up.y)).toBe(sticks[i] ? 1 : -1);
        expect(Math.abs(up.y)).toBeGreaterThan(0.98);
        expect(at.y).toBeCloseTo(0, 5);
        expect(Math.abs(at.x)).toBeLessThan(tray.halfX);
        expect(Math.abs(at.z)).toBeLessThan(tray.halfZ);
        for (let j = 0; j < i; j++) expect(gapBetween(tumble.rests[i], tumble.rests[j]), `${seed}`).toBeGreaterThan(STICK.width);
      }
    }
  });

  it('구르는 동안 갑자기 튀지 않고 바닥 아래로 내려가지 않는다', () => {
    const at = new Vector3();
    const last = new Vector3();
    const turn = new Quaternion();
    const before = new Quaternion();
    const from = new Vector3(0, 0.9, 1.2);
    for (const seed of [3, 77, 1024, 99999]) {
      const tumble = new Tumble(seed, { halfX: 0.36, halfZ: 0.78 });
      for (let i = 0; i < 4; i++) {
        tumble.pose(i, 0, from, last, before);
        for (let t = 0.005; t < TUMBLE_SECONDS + 0.2; t += 0.005) {
          tumble.pose(i, t, from, at, turn);
          expect(at.y).toBeGreaterThanOrEqual(0);
          expect(at.distanceTo(last), `${seed} ${i} ${t}`).toBeLessThan(0.05);
          expect(turn.angleTo(before), `${seed} ${i} ${t}`).toBeLessThan(0.35);
          last.copy(at);
          before.copy(turn);
        }
      }
    }
  });
});
