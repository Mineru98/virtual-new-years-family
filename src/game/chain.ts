import { FAMILY_LIMIT } from '../player/family';

/**
 * 손을 잡고 걷는 줄. 사람은 방 안에서 겹치지 않는 색 번호(0..7)로 부르고, leads[i]는 i가 손을 잡고 따라가는 사람이다. 없으면 NOBODY이다.
 * 한 사람의 손은 둘뿐이므로 줄은 앞장선 사람(root)에서 양쪽으로 한 줄씩 뻗는다.
 */
export const NOBODY = -1;

export type Leads = readonly number[];

export const noLeads = (): number[] => Array.from({ length: FAMILY_LIMIT }, () => NOBODY);

/** 줄의 맨 앞에 있는 사람. 서로 맞물려 돌고 있으면 NOBODY이다. */
export function rootOf(leads: Leads, who: number): number {
  let at = who;
  for (let i = 0; i <= FAMILY_LIMIT; i++) {
    if (leads[at] === NOBODY) return at;
    at = leads[at];
  }
  return NOBODY;
}

/** 잡고 있는 손의 수(0..2). 두 사람이 동시에 같은 손을 잡으면 잠깐 3이 될 수 있다. */
export function handsOf(leads: Leads, who: number): number {
  let count = leads[who] === NOBODY ? 0 : 1;
  for (let i = 0; i < FAMILY_LIMIT; i++) if (leads[i] === who) count++;
  return count;
}

export function groupSize(leads: Leads, who: number): number {
  const root = rootOf(leads, who);
  if (root === NOBODY) return 1;
  let count = 0;
  for (let i = 0; i < FAMILY_LIMIT; i++) if (rootOf(leads, i) === root) count++;
  return count;
}

/** 동시에 서로의 손을 잡아서 앞장설 사람이 없어졌을 때, 손을 놓고 앞장서야 하는 사람인지 여부. 모든 화면에서 같은 한 사람이 정해진다. */
export function breaksLoop(leads: Leads, me: number): boolean {
  if (leads[me] === NOBODY) return false;
  let at = leads[me];
  let least = me;
  for (let i = 0; i < FAMILY_LIMIT && at !== me; i++) {
    if (at === NOBODY) return false;
    least = Math.min(least, at);
    at = leads[at];
  }
  return at === me && least === me;
}

/** 이미 두 손을 다 쓰는 사람의 손을 잡았는지 여부. 번호가 가장 큰 사람이 다른 자리로 옮긴다. */
export function overflows(leads: Leads, me: number): boolean {
  const leader = leads[me];
  if (leader === NOBODY || handsOf(leads, leader) <= 2) return false;
  for (let i = me + 1; i < FAMILY_LIMIT; i++) if (leads[i] === leader) return false;
  return true;
}

/**
 * wanted와 손잡고 싶을 때 실제로 잡을 사람. wanted의 두 손이 모두 차 있으면 그 줄에서 손이 남은 사람 가운데 가장 가까운 사람을 고른다.
 * 이미 같은 줄에 있으면 NOBODY이다. distance(i)는 나와 i 사이의 거리이다.
 */
export function freeHand(leads: Leads, me: number, wanted: number, distance: (who: number) => number): number {
  const root = rootOf(leads, wanted);
  if (root === NOBODY || root === rootOf(leads, me)) return NOBODY;
  if (handsOf(leads, wanted) < 2) return wanted;
  let best = NOBODY;
  let least = Infinity;
  for (let i = 0; i < FAMILY_LIMIT; i++) {
    if (i === me || rootOf(leads, i) !== root || handsOf(leads, i) >= 2) continue;
    const gap = distance(i);
    if (gap >= least) continue;
    least = gap;
    best = i;
  }
  return best;
}

export interface Standing {
  x: number;
  z: number;
  heading: number;
}

export type Side = 1 | -1;

/** leader의 왼쪽이면 1, 오른쪽이면 -1. 정확히 앞이나 뒤에 있으면 before를 그대로 쓴다. */
export function sideOf(leader: Standing, x: number, z: number, before: Side): Side {
  const across = (x - leader.x) * Math.cos(leader.heading) - (z - leader.z) * Math.sin(leader.heading);
  return Math.abs(across) < 0.14 ? before : across > 0 ? 1 : -1;
}

/** 나란히 걷는 두 사람 사이의 거리(m). 아이와는 더 가까이 걷는다. */
export const gapFor = (height: number, other: number): number => 0.3 + 0.135 * (height + other);

/** 옆자리. back은 뒤로 물러서는 거리이다. */
export function besideOf(leader: Standing, side: Side, gap: number, back: number, target: { x: number; z: number }): void {
  const sin = Math.sin(leader.heading);
  const cos = Math.cos(leader.heading);
  target.x = leader.x + cos * gap * side - sin * back;
  target.z = leader.z - sin * gap * side - cos * back;
}
