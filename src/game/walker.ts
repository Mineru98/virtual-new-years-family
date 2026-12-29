import { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { PoseData } from '../net/messages';
import { clipNames, type Avatar, type ClipName } from '../player/avatar';
import type { CameraRig } from '../player/camera-rig';
import type { Input } from '../player/input';
import { Motion, RADIUS, wrapAngle } from '../player/motion';
import type { WorldApi } from '../world/api';
import { Footsteps } from './footsteps';
import { headingOf, onFloor, PLACE, settleInto, vehicleOf, type Seats } from './seats';

const SEND_INTERVAL = 0.1;
const HEARTBEAT = 1;
/** 조이스틱을 이만큼 밀면 하던 자세를 풀고 걷는다. */
const RELEASE = 0.45;
/** 정한 자리까지 걸어가는 빠르기(m/s)와, 이보다 멀면 가까운 곳에서부터 걷는 거리(m) */
const STRIDE = 3.4;
const WALK_FROM = 7;

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits;

interface Errand {
  readonly at: Vector3;
  heading: number;
  clip: ClipName | null;
}

/** 걷기, 앉기, 정해진 자세 유지하기처럼 내 캐릭터 한 명에게 필요한 것 */
export class Walker {
  readonly motion: Motion;
  /** 걷기 대신 유지하고 있는 동작 */
  held: ClipName | null = null;
  /** 앉은 자리. 0이면 서 있다. */
  place: number = PLACE.ground;
  /** 다른 사람이 앞장서서 손을 잡고 걸을 때 내 위치를 대신 옮긴다. */
  follow: (dt: number, pushed: number) => boolean = () => false;
  /** 손을 잡고 따라가는 사람의 tint + 1을 알려 준다. */
  leader: () => number = () => 0;
  /** 자세를 풀고 일어나야 할 때 부른다. */
  onRelease: () => void = () => {};

  private errand: Errand | null = null;
  private sinceSend = 0;
  private lastSent = '';
  private readonly steps: Footsteps;

  constructor(
    private readonly world: WorldApi,
    private readonly input: Input,
    private readonly rig: CameraRig,
    private readonly seats: Seats,
    sound: Sound,
  ) {
    this.motion = new Motion(world.terrain);
    this.steps = new Footsteps(world, sound);
  }

  hold(clip: ClipName | null): void {
    this.held = clip;
    this.errand = null;
  }

  /** 정한 자리로 걸어가서 heading을 바라보고 자세를 취한다. 멀리 있으면 가까운 곳에서부터 걸어온다. */
  walkTo(at: Vector3, heading: number, clip: ClipName | null): void {
    const { motion } = this;
    this.held = null;
    this.errand = { at: at.clone(), heading, clip };
    const dx = motion.position.x - at.x;
    const dz = motion.position.z - at.z;
    const away = Math.hypot(dx, dz);
    if (away > WALK_FROM) motion.place(at.x + (dx / away) * WALK_FROM, at.z + (dz / away) * WALK_FROM, Math.atan2(-dx, -dz));
  }

  /** 정한 자리로 걸어가는 중이면 true */
  get walkingOver(): boolean {
    return this.errand !== null;
  }

  sit(place: number): void {
    this.place = place;
    this.hold(onFloor(place) ? 'sit-floor' : 'sit');
    this.motion.halt();
  }

  /** 정한 자리에 선다. 정하지 않으면 앉아 있던 자리의 바로 앞에 선다. */
  stand(x?: number, z?: number, heading?: number): void {
    if (this.place === PLACE.ground) return;
    const { motion, world } = this;
    const seat = this.seats.find(this.place);
    const facing = heading ?? (seat ? headingOf(seat.turn) : motion.heading);
    const from = seat?.at ?? motion.position;
    // 바닥에 앉아 있었으면 가운데의 판을 밟지 않도록 뒤로 일어난다.
    const step = onFloor(this.place) ? -0.55 : 0.75;
    this.place = PLACE.ground;
    this.hold(null);
    motion.place(x ?? from.x + Math.sin(facing) * step, z ?? from.z + Math.cos(facing) * step, facing);
    world.terrain.resolve(motion.position, RADIUS);
    motion.position.y = world.terrain.heightAt(motion.position.x, motion.position.z);
  }

  /** 폴짝 뛴다. 취하고 있던 자세는 푼다. 앉아 있거나 이미 떠 있으면 false이다. */
  leap(): boolean {
    if (this.place !== PLACE.ground) return false;
    if (this.held) this.onRelease();
    this.hold(null);
    return this.motion.leap.start();
  }

  /** 지금 상황에 맞게 위치를 옮기고, 재생할 동작을 돌려준다. */
  move(dt: number, walking: boolean): ClipName {
    const { motion, input } = this;
    const seated = this.place !== PLACE.ground;
    if (seated) motion.leap.cancel();
    motion.leap.update(dt);
    const riding = vehicleOf(this.place) >= 0;
    const pushed = walking && !riding ? input.move.length() : 0;
    if (pushed > RELEASE) {
      this.errand = null;
      if (this.held) this.onRelease();
    }
    if (this.errand) return this.approach(dt, this.errand);
    if (this.held || this.place !== PLACE.ground) {
      motion.speed = 0;
      // 자세를 취하고 서 있어도 차가 지나가면 비켜선다.
      if (!seated) motion.yieldTo(dt);
      return this.held ?? 'sit';
    }
    if (!walking) {
      motion.halt();
      motion.yieldTo(dt);
      return 'idle';
    }
    if (!this.follow(dt, pushed)) motion.update(dt, input.move, this.rig.yaw);
    this.steps.update(dt, motion.position, motion.heading, motion.leap.flying ? 0 : motion.speed);
    return motion.gait;
  }

  private approach(dt: number, { at, heading, clip }: Errand): ClipName {
    const { motion, world } = this;
    const { position } = motion;
    const dx = at.x - position.x;
    const dz = at.z - position.z;
    const away = Math.hypot(dx, dz);
    const speed = Math.min(STRIDE, 0.5 + away * 3);
    const step = Math.min(away, speed * dt);
    if (away > 1e-4) {
      position.x += (dx / away) * step;
      position.z += (dz / away) * step;
    }
    position.y = world.terrain.heightAt(position.x, position.z);
    const facing = away > 0.35 ? Math.atan2(dx, dz) : heading;
    const turn = wrapAngle(facing - motion.heading);
    motion.heading = wrapAngle(motion.heading + turn * (1 - Math.exp(-10 * dt)));
    motion.speed = away > 0.04 ? step / Math.max(dt, 1e-4) : 0;
    this.steps.update(dt, position, motion.heading, motion.speed);
    if (away < 0.02 && Math.abs(turn) < 0.03) {
      motion.halt();
      motion.heading = heading;
      this.hold(clip);
      return clip ?? 'idle';
    }
    return motion.speed < 0.25 ? 'idle' : motion.speed > 2.7 ? 'run' : 'walk';
  }

  /** 캐릭터를 땅이나 앉은 자리에 놓는다. */
  settle(avatar: Avatar): void {
    const { motion } = this;
    const seat = this.place === PLACE.ground ? null : this.seats.find(this.place);
    if (seat) {
      avatar.lift(null);
      settleInto(seat, avatar, motion.position);
      motion.heading = headingOf(seat.turn);
    } else {
      avatar.group.rotation.set(0, motion.heading, 0);
      avatar.group.position.copy(motion.position);
      avatar.lift(motion.leap);
    }
    avatar.shadow.visible = vehicleOf(this.place) < 0;
  }

  /** 바뀐 것이 있을 때만 1초에 10번까지 보낸다. */
  report(dt: number, clip: ClipName, item: number, a: number, b: number, send: (pose: PoseData) => void): void {
    this.sinceSend += dt;
    if (this.sinceSend < SEND_INTERVAL) return;
    const { position, heading } = this.motion;
    // 앉아 있으면 자리의 번호만으로 위치를 알 수 있다.
    const moving = this.place === PLACE.ground;
    const pose: PoseData = [
      Math.round(performance.now()),
      moving ? round(position.x, 2) : 0,
      moving ? round(position.z, 2) : 0,
      moving ? round(heading, 2) : 0,
      clipNames.indexOf(clip),
      item,
      this.place,
      this.leader(),
      round(a, 2),
      round(b, 2),
      this.world.terrain.floor,
    ];
    const key = pose.slice(1).join();
    if (key === this.lastSent && this.sinceSend < HEARTBEAT) return;
    this.lastSent = key;
    this.sinceSend = 0;
    send(pose);
  }
}
