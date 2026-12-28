import { spots } from '../world/layout';
import type { Shared } from './messages';

export const newShared = (): Shared => ({
  car: [spots.car.x, spots.car.z, spots.car.heading],
  radio: 0,
  pouches: 0,
  strokes: [0, 0],
  bowls: [0, 0],
  cairn: { round: 0, stones: [] },
});

const most = (a: [number, number], b: [number, number]): [number, number] => [Math.max(a[0], b[0]), Math.max(a[1], b[1])];

/**
 * 두 사람의 상태를 합친다. 늘어나기만 하는 값은 둘 다 살리고, 나머지는 theirsWins에 따라 한쪽을 고른다.
 * 그래서 두 사람이 같은 순간에 복주머니를 하나씩 찾아도 둘 다 남는다.
 */
export function mergeShared(mine: Shared, theirs: Shared, theirsWins: boolean): Shared {
  const newer = theirsWins ? theirs : mine;
  const older = theirsWins ? mine : theirs;
  const size = ({ cairn }: Shared) => cairn.round * 100 + cairn.stones.length;
  return {
    car: newer.car,
    radio: newer.radio,
    pouches: mine.pouches | theirs.pouches,
    strokes: most(mine.strokes, theirs.strokes),
    bowls: most(mine.bowls, theirs.bowls),
    cairn: size(older) > size(newer) ? older.cairn : newer.cairn,
  };
}
