import type { Stage } from './activity';
import { PLACE } from './seats';

/** 여러 명이 같은 순간에 모여들 때 각자 설 자리를 고른다. */

interface Flat {
  x: number;
  z: number;
}

/** 가까이 있는 사람. order는 방 안에서 겹치지 않는 번호(tint)이다. */
export interface Comer extends Flat {
  order: number;
}

/** 이 거리 안에 있으면 그 자리에 서 있는 것으로 본다(m). */
const HERE = 0.42;

/**
 * me가 설 자리의 번호. 모든 화면에서 같은 순서로 자리를 나누어 보기 때문에, 동시에 눌러도 서로 다른 자리로 간다.
 * 이미 자리에 서 있는 사람이 먼저이고, 나머지는 번호 순서대로 가까운 자리를 고른다. bias는 뒤에 있는 자리마다 더하는 거리이다.
 * 빈자리가 없으면 -1이다.
 */
export function slotFor(slots: readonly Flat[], comers: readonly Comer[], me: number, bias = 0): number {
  const taken = new Map<number, number>();
  const pick = ({ order, x, z }: Comer, most: number) => {
    let best = -1;
    let least = Infinity;
    slots.forEach((slot, i) => {
      const away = Math.hypot(slot.x - x, slot.z - z);
      const cost = away + i * bias;
      if (away > most || cost >= least || taken.has(i)) return;
      least = cost;
      best = i;
    });
    if (best >= 0) taken.set(best, order);
    return best;
  };
  const line = [...comers].sort((a, b) => a.order - b.order);
  const waiting = line.filter((comer) => pick(comer, HERE) < 0);
  for (const comer of waiting) pick(comer, Infinity);
  for (const [slot, order] of taken) if (order === me) return slot;
  return -1;
}

/** at의 둘레에 서 있는 사람들. 나도 들어 있다. */
export function comersNear({ family, motion, sync }: Pick<Stage, 'family' | 'motion' | 'sync'>, at: Flat, range: number): Comer[] {
  const comers: Comer[] = [{ order: sync.me.tint, x: motion.position.x, z: motion.position.z }];
  for (const { peer, player } of family) {
    const { x, z } = player.position;
    if (player.place === PLACE.ground && Math.hypot(x - at.x, z - at.z) < range + 0.5) comers.push({ order: peer.profile.tint, x, z });
  }
  return comers;
}

/**
 * 같은 자리에 다른 사람도 서 있어서 내가 비켜야 하는지 여부. 화면마다 보이는 위치가 조금씩 늦어서, 동시에 누르면 드물게 같은 자리를 고른다.
 * 번호가 작은 사람이 남으므로 한 사람만 움직인다.
 */
export function yieldsHere({ family, motion, sync }: Pick<Stage, 'family' | 'motion' | 'sync'>): boolean {
  const { x, z } = motion.position;
  for (const { peer, player } of family) {
    if (player.place === PLACE.ground && peer.profile.tint < sync.me.tint && Math.hypot(player.position.x - x, player.position.z - z) < 0.3) return true;
  }
  return false;
}
