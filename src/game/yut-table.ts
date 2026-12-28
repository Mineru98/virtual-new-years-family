import { Group, Quaternion, Vector3, type Object3D } from 'three';
import type { WorldApi } from '../world/api';
import { playProp } from './play-props';
import { setMoving } from './props';
import { PLACE, type Seats } from './seats';
import { DONE, HOME, stations } from './yut-board';
import type { Team } from './yut-rules';
import { STICK, type Tumble } from './yut-sticks';

/** 돗자리의 크기와 두께(m). 청 편이 앉은 쪽이 +z이고 바다를 바라본다. */
const MAT = { halfX: 1.8, halfZ: 1.6, top: 0.03 } as const;
/** 판은 돗자리의 한쪽에 놓고, 남은 자리에 윷을 던진다. */
export const BOARD = { x: -0.24, z: 0, scale: 0.8, top: 0.022 } as const;
export const TRAY = { x: 0.8, z: 0, halfX: 0.36, halfZ: 0.78 } as const;
/** 방석의 자리 [x, z]. 앞의 넷이 청 편, 뒤의 넷이 홍 편이다. */
export const cushions: readonly (readonly [number, number])[] = [
  [0, 1.3], [-1.1, 1.3], [1.1, 1.3], [1.52, 0],
  [0, -1.3], [1.1, -1.3], [-1.1, -1.3], [-1.52, 0],
];
/** 앉는 면의 높이. 방석이 눌린 만큼 낮다. */
const CUSHION = 0.07;

export const teamOfSeat = (seat: number): Team => (seat < 4 ? 0 : 1);

/** 이보다 멀면(m) 말과 윷가락을 그리지 않는다. */
const DETAIL = 48;
const SEEN = 150;

const UP = new Vector3(0, 1, 0);

/** 돗자리, 방석, 윷판, 말 네 개와 윷가락 네 개. 규칙은 모르고 시키는 자리에 놓기만 한다. */
export class YutTable {
  readonly group = new Group();
  readonly center: Vector3;
  private readonly detail = new Group();
  private readonly pieces: readonly (readonly [Object3D, Object3D])[];
  private readonly sticks: readonly Object3D[];
  private readonly hand = new Vector3();
  private readonly point = new Vector3();

  constructor(world: WorldApi, seats: Seats) {
    const spot = world.spots.yut;
    // 바다가 보이는 쪽을 청 편이 바라보게 돌려놓는다.
    const heading = world.headings.yut + Math.PI;
    this.group.name = 'yut';
    this.settle(world, spot, heading);
    this.center = this.group.position;
    this.group.add(playProp(world, 'yut-mat'), this.detail);

    const board = playProp(world, 'yut-board');
    board.position.set(BOARD.x, MAT.top, BOARD.z);
    board.scale.setScalar(BOARD.scale);
    this.detail.add(board);

    const pieces = playProp(world, 'yut-piece');
    this.pieces = (['blue', 'red'] as const).map((name) => {
      const shape = pieces.getObjectByName(name) ?? new Group();
      const make = () => {
        const piece = new Group().add(shape.clone());
        // 모델 안에서 옆으로 비켜 놓인 만큼 되돌린다.
        piece.children[0].position.set(0, shape.position.y, 0);
        this.detail.add(piece);
        return piece;
      };
      return [make(), make()] as const;
    });

    const yut = playProp(world, 'yut');
    this.sticks = [1, 2, 3, 4].map((i) => {
      const stick = yut.getObjectByName(`stick-${i}`) ?? new Group();
      const holder = new Group().add(stick);
      stick.position.set(0, 0, 0);
      this.detail.add(holder);
      return holder;
    });
    setMoving(this.group);
    world.group.add(this.group);

    this.group.updateMatrixWorld(true);
    cushions.forEach(([x, z], i) => {
      const at = this.group.localToWorld(new Vector3(x, MAT.top + CUSHION, z));
      const facing = heading + Math.atan2(-x * (Math.abs(z) < 0.1 ? 1 : 0.35), -z);
      seats.addFixed(PLACE.mat + i, at.x, at.y, at.z, facing);
    });
  }

  /** 비탈에 놓아도 땅에 묻히지 않도록 네 귀퉁이의 높이에 맞춰 기울인다. */
  private settle(world: WorldApi, spot: Vector3, heading: number): void {
    const { terrain } = world;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const height = (x: number, z: number) => terrain.heightAt(spot.x + x * cos + z * sin, spot.z - x * sin + z * cos);
    const corners = [height(MAT.halfX, MAT.halfZ), height(-MAT.halfX, MAT.halfZ), height(MAT.halfX, -MAT.halfZ), height(-MAT.halfX, -MAT.halfZ)];
    const slopeX = (corners[0] + corners[2] - corners[1] - corners[3]) / (4 * MAT.halfX);
    const slopeZ = (corners[0] + corners[1] - corners[2] - corners[3]) / (4 * MAT.halfZ);
    const middle = Math.max(terrain.heightAt(spot.x, spot.z), corners.reduce((sum, value) => sum + value, 0) / 4);
    const normal = new Vector3(-slopeX, 1, -slopeZ).normalize();
    this.group.position.set(spot.x, middle + 0.01, spot.z);
    this.group.quaternion.setFromAxisAngle(UP, heading).multiply(new Quaternion().setFromUnitVectors(UP, normal));
  }

  /** 자리의 좌표(돗자리 기준)를 target에 쓴다. 나가지 않은 말과 난 말은 편마다 판의 옆에 모아 둔다. */
  spot(team: Team, piece: number, at: number, target: Vector3): Vector3 {
    const side = team === 0 ? 1 : -1;
    if (at === HOME) return target.set(BOARD.x - 0.42 + piece * 0.16, MAT.top, side * 0.78);
    if (at === DONE) return target.set(BOARD.x + 0.3 + piece * 0.16, MAT.top, side * 0.78);
    const { x, z } = stations[at];
    return target.set(BOARD.x + x * BOARD.scale, MAT.top + BOARD.top, BOARD.z + z * BOARD.scale);
  }

  toWorld(local: Vector3): Vector3 {
    return this.group.localToWorld(local);
  }

  /** 말을 놓는다. lift는 뛰어오른 높이, turn은 바라보는 방향이다. */
  put(team: Team, piece: number, { x, y, z }: Vector3, lift: number, turn: number): void {
    const object = this.pieces[team][piece];
    object.position.set(x, y + lift, z);
    object.rotation.y = turn;
  }

  /** 던지고 t초가 지난 윷가락을 놓는다. */
  throwSticks(tumble: Tumble, t: number, team: Team): void {
    // 던지는 편 쪽의 손 높이에서 떠난다.
    this.hand.set(-0.15, 0.62, (team === 0 ? 1 : -1) * 0.95);
    this.sticks.forEach((stick, i) => {
      tumble.pose(i, t, this.hand, this.point, stick.quaternion);
      stick.position.set(TRAY.x + this.point.x, MAT.top + STICK.rest + this.point.y, TRAY.z + this.point.z);
    });
  }

  /** 카메라가 내려다보는 자리와 바라보는 곳(월드). 세로 화면에서는 판과 던지는 자리가 위아래로 놓이는 쪽에서 본다. */
  view(team: Team, aspect: number, position: Vector3, target: Vector3): void {
    if (aspect < 1) {
      target.set(BOARD.x + 0.34, 0.02, 0);
      position.set(BOARD.x - 1.32, 2.62, 0);
    } else {
      const side = team === 0 ? 1 : -1;
      // 가로로 든 휴대폰에서는 오른쪽에 단추가 모이므로 판을 왼쪽으로 옮긴다.
      const x = 0.12 + (aspect > 1.9 ? 0.32 * side : 0);
      target.set(x, 0, -0.06 * side);
      position.set(x, 2.1 + Math.max(0, 1.6 - aspect) * 0.9, 1.42 * side);
    }
    this.toWorld(target);
    this.toWorld(position);
  }

  /** 멀리서는 돗자리만 보인다. */
  look(eye: Vector3): void {
    const away = eye.distanceTo(this.center);
    this.group.visible = away < SEEN;
    this.detail.visible = away < DETAIL;
  }
}
