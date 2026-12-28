import { Quaternion, Vector3 } from 'three';
import { ROOM_SEATS, SEATS_PER_ROOM } from '../world/indoors/site';
import { BIKES, VEHICLES } from '../net/messages';
import type { Avatar } from '../player/avatar';

/**
 * 앉은 자리의 번호. 이 번호를 보내면 다른 화면에서도 정확히 그 자리에 앉는다.
 * 여러 명이 앉는 것은 첫 번째 번호이다. 버스는 10(운전석)..17, 오픈카는 20(운전석)..21, 그네는 30..31, 모닥불은 40..47,
 * 벤치는 하나에 두 자리씩 50부터, 윷놀이 돗자리는 70..77, 자전거와 오토바이는 한 대에 두 자리(핸들, 뒷자리)씩 200부터, 건물 안의 자리는 방마다 열여섯 자리씩 1000부터이다.
 */
export const PLACE = { ground: 0, bus: 10, roadster: 20, swing: 30, fire: 40, bench: 50, mat: 70, bike: 200, room: ROOM_SEATS } as const;

/** 자전거나 오토바이에 탄 자리이면 그 번호(0부터), 아니면 -1 */
export const bikeOf = (place: number): number => (place >= PLACE.bike && place < PLACE.bike + BIKES * 2 ? (place - PLACE.bike) >> 1 : -1);

/** 탈것에 탄 자리이면 번호(0 버스, 1 오픈카, 2부터 자전거와 오토바이), 아니면 -1 */
export const vehicleOf = (place: number): number =>
  place >= PLACE.bus && place < PLACE.bus + 8 ? 0 : place >= PLACE.roadster && place < PLACE.roadster + 2 ? 1 : bikeOf(place) >= 0 ? VEHICLES + bikeOf(place) : -1;

export const isDriver = (place: number): boolean => place === PLACE.bus || place === PLACE.roadster || (bikeOf(place) >= 0 && place % 2 === 0);

/** 앞줄이 있는 자리. 버스의 둘째 줄부터이다. */
export const inBack = (place: number): boolean => place >= PLACE.bus + 2 && place < PLACE.bus + 8;

/** 함께 앉는 자리의 묶음 [첫 번째 번호, 자리의 수]. 자리가 겹치면 같은 묶음의 빈자리로 옮긴다. */
export function groupOf(place: number): readonly [first: number, count: number] {
  if (place >= PLACE.room) return [place - ((place - PLACE.room) % SEATS_PER_ROOM), SEATS_PER_ROOM];
  if (place >= PLACE.bike) return [place - (place % 2), 2];
  if (place >= PLACE.mat) return [PLACE.mat, 8];
  if (place >= PLACE.bench) return [place - ((place - PLACE.bench) % 2), 2];
  if (place >= PLACE.fire) return [PLACE.fire, 8];
  if (place >= PLACE.swing) return [PLACE.swing, 2];
  if (place >= PLACE.roadster) return [PLACE.roadster, 2];
  return [PLACE.bus, 8];
}

/** 다리를 펴고 앉는 의자가 아니라 바닥에 앉는 자리인지 여부 */
export const onFloor = (place: number): boolean => (place >= PLACE.mat && place < PLACE.mat + 8) || cushions.has(place);
/** 온돌방의 방석처럼 바닥에 앉는 실내의 자리. 방에 다가갈 때 채워진다(visits.ts). */
export const cushions = new Set<number>();

/** 방의 번호. 실내의 자리가 아니면 -1이다. */
export const roomOf = (place: number): number => (place >= PLACE.room ? Math.floor((place - PLACE.room) / SEATS_PER_ROOM) : -1);

export interface Seat {
  /** 앉는 면의 가운데. 키가 다른 사람도 엉덩이가 이 자리에 닿도록, 캐릭터의 원점은 avatar.seatHeight만큼 아래에 놓는다. */
  readonly at: Vector3;
  readonly turn: Quaternion;
}

/** 자리의 지금 위치를 seat에 써 준다. 차와 그네처럼 움직이는 자리도 있다. */
type Locate = (seat: Seat) => void;

const UP = new Vector3(0, 1, 0);

export class Seats {
  private readonly places = new Map<number, { locate: Locate; seat: Seat }>();

  /** 아직 모르는 자리를 물으면 부른다. 건물 안의 자리는 필요할 때 만든다. */
  prepare: ((place: number) => void) | null = null;

  add(place: number, locate: Locate): void {
    this.places.set(place, { locate, seat: { at: new Vector3(), turn: new Quaternion() } });
  }

  /** 움직이지 않는 자리. y는 앉는 면의 높이이다. */
  addFixed(place: number, x: number, y: number, z: number, heading: number): void {
    this.add(place, ({ at, turn }) => {
      at.set(x, y, z);
      turn.setFromAxisAngle(UP, heading);
    });
  }

  find(place: number): Seat | null {
    if (!this.places.has(place)) this.prepare?.(place);
    const entry = this.places.get(place);
    if (!entry) return null;
    entry.locate(entry.seat);
    return entry.seat;
  }
}

/** turn이 바라보는 방향의 각도 */
const front = new Vector3();
export const headingOf = (turn: Quaternion): number => {
  front.set(0, 0, 1).applyQuaternion(turn);
  return Math.atan2(front.x, front.z);
};

/** 캐릭터의 엉덩이가 앉는 면에 닿게 놓고, 발바닥(원점)의 자리를 feet에 써 준다. */
export function settleInto(seat: Seat, avatar: Avatar, feet: Vector3): void {
  avatar.group.quaternion.copy(seat.turn);
  feet.copy(UP).applyQuaternion(seat.turn).multiplyScalar(-avatar.seatHeight).add(seat.at);
  avatar.group.position.copy(feet);
}
