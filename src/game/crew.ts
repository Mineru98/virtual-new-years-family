import { Vector3, type Object3D } from 'three';
import type { Peer } from '../net/contract';
import type { PoseData } from '../net/messages';
import type { Avatar, AvatarMaker } from '../player/avatar';
import { RemotePlayer } from '../player/remote';
import type { WorldApi } from '../world/api';
import { flatDistance, type Member } from './activity';
import { Footsteps } from './footsteps';
import { headingOf, PLACE, settleInto, vehicleOf, type Seats } from './seats';

/** 이보다 가까운 사람을 가끔 바라본다(m). */
const GLANCE = 4.5;
/** 이보다 빨리 움직이면(m/s) 앞만 본다. */
const STROLLING = 2.5;
/** 카메라가 함께 담으려고 하는 거리(m) */
const COMPANY = { near: 2.5, far: 6 } as const;

class CrewMember implements Member {
  /** 화면에 보이고 목록에 들어 있는지 여부 */
  shown = false;
  readonly steps: Footsteps;

  constructor(
    public peer: Peer,
    readonly player: RemotePlayer,
    readonly avatar: Avatar,
    world: WorldApi,
  ) {
    this.steps = new Footsteps(world);
  }

  get id(): string {
    return this.peer.id;
  }

  get name(): string {
    return this.peer.profile.name;
  }
}

/** 나를 뺀 가족의 캐릭터. 들어오고 나가는 것, 자리에 앉히는 것, 멀리 있는 사람을 가볍게 그리는 것을 맡는다. */
export class Crew {
  /** 화면에 보이는 사람들. 위치를 한 번이라도 받은 사람만 있다. */
  readonly family: CrewMember[] = [];
  private readonly all = new Map<string, CrewMember>();
  private readonly point = new Vector3();
  private readonly sum = new Vector3();
  private time = 0;

  constructor(
    private readonly maker: AvatarMaker,
    private readonly scene: Object3D,
    private readonly world: WorldApi,
    private readonly seats: Seats,
  ) {}

  /** 처음 온 사람이면 true를 돌려준다. */
  join(peer: Peer): boolean {
    const known = this.all.get(peer.id);
    if (known) {
      known.peer = peer;
      this.change(peer);
      return false;
    }
    const { figure, tint } = peer.profile;
    const avatar = this.maker.make(figure, tint);
    avatar.group.visible = false;
    this.scene.add(avatar.group);
    this.all.set(peer.id, new CrewMember(peer, new RemotePlayer(avatar, this.world.terrain), avatar, this.world));
    return true;
  }

  leave(id: string): void {
    const member = this.all.get(id);
    if (!member) return;
    this.all.delete(id);
    const at = this.family.indexOf(member);
    if (at >= 0) this.family.splice(at, 1);
    member.avatar.dispose();
  }

  change({ id, profile }: Peer): void {
    this.all.get(id)?.avatar.dress(profile.figure, profile.tint);
  }

  receive(id: string, pose: PoseData): void {
    this.all.get(id)?.player.receive(pose);
  }

  member(id: string): CrewMember | null {
    const member = this.all.get(id);
    return member?.shown ? member : null;
  }

  /** 아직 위치를 받지 못해서 보이지 않는 사람도 찾는다. */
  known(id: string): CrewMember | null {
    return this.all.get(id) ?? null;
  }

  /** accept에 사람을 주면 그 사람은 빼고 찾는다. */
  nearest(at: Vector3, range: number, accept?: ((member: Member) => boolean) | CrewMember): CrewMember | null {
    let best: CrewMember | null = null;
    let least = range;
    for (const member of this.family) {
      const away = flatDistance(at, member.player.position);
      if (away > least || Math.abs(member.player.position.y - at.y) > 3 || member === accept || (typeof accept === 'function' && !accept(member))) continue;
      least = away;
      best = member;
    }
    return best;
  }

  sitter(place: number): CrewMember | null {
    if (place === PLACE.ground) return null;
    for (const member of this.family) if (member.player.place === place) return member;
    return null;
  }

  /** 받은 위치로 옮기고 자리에 앉힌다. 차가 움직인 다음에 불러야 앉은 사람이 뒤처지지 않는다. */
  move(dt: number): void {
    for (const member of this.all.values()) {
      const { player, avatar } = member;
      player.update(dt);
      if (!player.active) continue;
      if (!member.shown) {
        member.shown = true;
        avatar.group.visible = true;
        this.family.push(member);
      }
      const seat = player.place === PLACE.ground ? null : this.seats.find(player.place);
      if (seat) {
        player.leap.cancel();
        avatar.lift(null);
        settleInto(seat, avatar, player.position);
        player.heading = headingOf(seat.turn);
      } else {
        avatar.group.rotation.set(0, player.heading, 0);
        avatar.group.position.copy(player.position);
        player.leap.update(dt);
        avatar.lift(player.leap);
        member.steps.update(dt, player.position, player.heading, player.leap.flying ? 0 : player.speed);
      }
      avatar.shadow.visible = vehicleOf(player.place) < 0;
    }
  }

  /** 자세를 잡는다. 카메라에서 먼 사람은 가볍게 그린다. */
  pose(dt: number, camera: Vector3): void {
    for (const { avatar, player } of this.family) {
      avatar.lod(camera.distanceTo(player.position));
      avatar.update(dt);
    }
  }

  /** 가까이 있는 사람끼리 가끔 바라본다. 앉아 있을 때는 풍경과 사람을 번갈아 본다. */
  glance(dt: number, me: Avatar, position: Vector3, place: number, speed: number): void {
    this.time += dt;
    const { family, point } = this;
    if (speed < STROLLING && this.wants(0, place !== PLACE.ground)) {
      const near = this.nearest(position, GLANCE);
      if (near) me.lookAt(point.copy(near.player.position).setY(near.player.position.y + near.avatar.eyeHeight));
    }
    for (let i = 0; i < family.length; i++) {
      const { player, avatar } = family[i];
      if (player.speed > STROLLING || !this.wants(i + 1, player.place !== PLACE.ground)) continue;
      const near = this.nearest(player.position, GLANCE, family[i]);
      const mine = flatDistance(position, player.position);
      if (mine < GLANCE && (!near || mine < flatDistance(near.player.position, player.position))) point.copy(position).setY(position.y + me.eyeHeight);
      else if (near) point.copy(near.player.position).setY(near.player.position.y + near.avatar.eyeHeight);
      else continue;
      avatar.lookAt(point);
    }
  }

  /** 사람마다 다른 때에 고개를 돌리게 한다. */
  private wants(index: number, seated: boolean): boolean {
    const wave = Math.sin(this.time * 0.45 + index * 2.4);
    return seated ? wave > 0.55 : wave > -0.2;
  }

  /**
   * 가까이 있는 사람들이 함께 보이는 구도를 찾는다. 가운데로 옮길 만큼을 target에 쓰고, 물러설 거리(m)를 돌려준다.
   * 거리에 따라 서서히 바뀌므로 사람이 드나들어도 카메라가 튀지 않는다.
   */
  company(position: Vector3, target: Vector3): number {
    const { sum } = this;
    sum.set(0, 0, 0);
    let weights = 0;
    let spread = 0;
    for (const { player } of this.family) {
      const gap = flatDistance(position, player.position);
      if (gap > COMPANY.far) continue;
      const weight = Math.min(1, (COMPANY.far - gap) / (COMPANY.far - COMPANY.near));
      weights += weight;
      sum.x += (player.position.x - position.x) * weight;
      sum.z += (player.position.z - position.z) * weight;
      spread = Math.max(spread, gap * weight);
    }
    target.copy(sum.multiplyScalar(1 / (1 + weights)));
    return Math.min(3, spread * 0.62);
  }
}
