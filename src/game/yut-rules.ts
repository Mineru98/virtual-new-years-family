import type { YutState } from '../net/messages';
import { seeded } from './random';
import { DONE, HOME, path, remaining } from './yut-board';

/** 윷놀이의 규칙. 화면이나 연결과 관계없이 상태를 받아 새 상태를 돌려주기만 한다. */

export type Team = 0 | 1;

export const teamNames = ['청', '홍'] as const;

/** 던진 결과의 이름. 1 도, 2 개, 3 걸, 4 윷, 5 모, -1 백도 */
export const throwNames: Readonly<Record<number, string>> = { [-1]: '백도', 1: '도', 2: '개', 3: '걸', 4: '윷', 5: '모' };

/** 윷가락 하나가 평평한 면을 위로 하고 떨어질 확률. 둥근 등 쪽이 무거워서 절반보다 조금 크다. */
const FLAT_UP = 0.6;
/** 백도 표시가 있는 윷가락 */
export const MARKED = 0;

export const other = (team: Team): Team => (team === 0 ? 1 : 0);

export const newYut = (): YutState => ({ step: 0, turn: 0, throws: [], last: 0, seed: 0, left: 1, pieces: [[HOME, HOME], [HOME, HOME]], winner: -1 });

/** 씨앗이 정하는 네 윷가락의 면. true이면 평평한 면이 위를 본다. */
export function sticksOf(seed: number): boolean[] {
  const random = seeded(seed ^ 0x79a7);
  return [0, 1, 2, 3].map(() => random() < FLAT_UP);
}

export function resultOf(sticks: readonly boolean[]): number {
  const flat = sticks.filter(Boolean).length;
  if (flat === 0) return 5;
  if (flat === 1 && sticks[MARKED]) return -1;
  return flat;
}

export interface Move {
  /** throws에서 쓸 윷의 순서 */
  use: number;
  /** 말의 번호. 업힌 말은 함께 움직인다. */
  piece: number;
  from: number;
  /** 지나가는 자리. 마지막이 도착하는 자리이다. */
  path: number[];
  to: number;
  /** 도착하는 자리에 상대편 말이 있으면 true */
  catches: boolean;
  /** 도착하는 자리에서 우리 편 말을 업으면 true */
  stacks: boolean;
}

/** 지금 차례인 편이 할 수 있는 수. 같은 자리에 있는 말은 하나로 센다. 던질 윷이 남아 있으면 먼저 던져야 한다. */
export function movesOf(state: YutState): Move[] {
  if (state.winner >= 0 || state.left > 0) return [];
  const mine = state.pieces[state.turn];
  const theirs = state.pieces[other(state.turn)];
  const moves: Move[] = [];
  state.throws.forEach((steps, use) => {
    if (state.throws.indexOf(steps) !== use) return;
    mine.forEach((from, piece) => {
      if (mine.indexOf(from) !== piece) return;
      const way = path(from, steps);
      if (way.length === 0) return;
      const to = way[way.length - 1];
      const onBoard = to !== DONE && to !== HOME;
      moves.push({ use, piece, from, path: way, to, catches: onBoard && theirs.includes(to), stacks: onBoard && mine.some((at, i) => i !== piece && at === to && at !== from) });
    });
  });
  return moves;
}

/** 차례를 넘겨야 하면 넘긴다. 쓸 수 없는 윷만 남았으면 버린다. */
function settle(state: YutState): YutState {
  if (state.winner >= 0 || state.left > 0 || movesOf(state).length > 0) return state;
  return { ...state, turn: other(state.turn), throws: [], left: 1 };
}

/** 윷을 던진다. 던질 수 없는 때이면 null을 돌려준다. */
export function throwYut(state: YutState, seed: number): YutState | null {
  if (state.winner >= 0 || state.left <= 0) return null;
  const last = resultOf(sticksOf(seed));
  const again = last >= 4 ? 1 : 0;
  return settle({ ...state, step: state.step + 1, seed, last, throws: [...state.throws, last], left: state.left - 1 + again });
}

/** 말을 옮긴다. 업힌 말은 함께 가고, 상대편 말을 잡으면 처음으로 돌려보낸 뒤 한 번 더 던진다. */
export function movePiece(state: YutState, move: Move): YutState | null {
  const legal = movesOf(state).find(({ use, piece }) => use === move.use && piece === move.piece);
  if (!legal) return null;
  const mine = state.pieces[state.turn].map((at, i) => (i === legal.piece || (at === legal.from && at !== HOME) ? legal.to : at));
  const theirs = state.pieces[other(state.turn)].map((at) => (legal.catches && at === legal.to ? HOME : at));
  const pieces: YutState['pieces'] = state.turn === 0 ? [mine, theirs] : [theirs, mine];
  const throws = state.throws.filter((_, i) => i !== legal.use);
  const won = mine.every((at) => at === DONE);
  return settle({ ...state, step: state.step + 1, pieces, throws, left: won ? 0 : legal.catches ? 1 : 0, winner: won ? state.turn : -1 });
}

/** 어린아이도 고르기 쉽게 추천하는 수. 나기, 잡기, 업기의 순서로 고르고, 아니면 가장 앞선 말을 옮긴다. */
export function suggest(state: YutState): Move | null {
  let best: Move | null = null;
  let most = -Infinity;
  for (const move of movesOf(state)) {
    const score = (move.to === DONE ? 60 : 0) + (move.catches ? 50 : 0) + (move.stacks ? 25 : 0) + (remaining(move.from) - remaining(move.to)) * 2 - remaining(move.to) * 0.5;
    if (score > most) {
      most = score;
      best = move;
    }
  }
  return best;
}
