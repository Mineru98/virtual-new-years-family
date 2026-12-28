import { Quaternion, Vector3 } from 'three';

/**
 * 앉은 자리의 번호. 이 번호를 보내면 다른 화면에서도 정확히 그 자리에 앉는다.
 * 여러 명이 앉는 것은 첫 번째 번호이다. 버스는 10(운전석)..17, 오픈카는 20(운전석)..21, 그네는 30..31, 모닥불은 40..47,
 * 벤치는 하나에 두 자리씩 50부터, 윷놀이 돗자리는 70..77이다.
 */
export const PLACE = { ground: 0, bus: 10, roadster: 20, swing: 30, fire: 40, bench: 50, mat: 70 } as const;

/** 차에 탄 자리이면 차의 번호(0 버스, 1 오픈카), 아니면 -1 */
export const vehicleOf = (place: number): number => (place >= PLACE.bus && place < PLACE.bus + 8 ? 0 : place >= PLACE.roadster && place < PLACE.roadster + 2 ? 1 : -1);

export const isDriver = (place: number): boolean => place === PLACE.bus || place === PLACE.roadster;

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
