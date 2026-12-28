import { Quaternion, Vector3 } from 'three';
import { SEAT_SURFACE } from '../player/car-config';

/** 앉은 자리의 번호. 상대에게 이 번호를 보내면 상대 화면에서도 정확히 그 자리에 앉는다. */
export const PLACE = { ground: 0, driver: 1, passenger: 2, swing: 3, fire: 5, bench: 7 } as const;

export interface Seat {
  /** 캐릭터의 원점(발바닥)이 놓일 자리 */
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
      at.set(x, y - SEAT_SURFACE, z);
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
