import { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { PoseData, Together } from '../net/messages';
import { clipNames, type Avatar, type ClipName } from '../player/avatar';
import type { CameraRig } from '../player/camera-rig';
import type { Input } from '../player/input';
import { Motion, wrapAngle } from '../player/motion';
import type { Surface, WorldApi } from '../world/api';
import { headingOf, PLACE, type Seats } from './seats';

const SEND_INTERVAL = 0.1;
const HEARTBEAT = 1;
const POSE_HOLD_SECONDS = 6;
/** 조이스틱을 이만큼 밀면 하던 자세를 풀고 걷는다. */
const RELEASE = 0.45;
/** 발자국이 남는 바닥 */
const soft = new Set<Surface>(['sand', 'wet', 'snow']);

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits;

/** 걷기, 앉기, 정해진 자세 유지하기처럼 내 캐릭터 한 명에게 필요한 것 */
export class Walker {
  readonly motion: Motion;
  /** 걷기 대신 유지하고 있는 동작 */
  held: ClipName | null = null;
  /** 앉은 자리. 0이면 서 있다. */
  place: number = PLACE.ground;
  /** 상대가 앞장서서 손을 잡고 걸을 때 내 위치를 대신 옮긴다. */
  follow: (dt: number, pushed: number) => boolean = () => false;
  /** 자세를 풀고 일어나야 할 때 부른다. */
  onRelease: () => void = () => {};

  private heldFor = Infinity;
  private walkTo: { at: Vector3; heading: number } | null = null;
  private sinceSend = 0;
  private lastSent = '';
  private readonly strides = { me: 0, partner: 0 };

  constructor(
    private readonly world: WorldApi,
    private readonly input: Input,
    private readonly rig: CameraRig,
    private readonly seats: Seats,
    private readonly sound: Sound,
  ) {
    this.motion = new Motion(world.terrain);
  }

  hold(clip: ClipName | null, seconds = Infinity): void {
    this.held = clip;
    this.heldFor = seconds;
    this.walkTo = null;
  }

  /** 상대가 알려 준 옆자리로 가서 자세를 취한다. */
  join({ at, heading, clip: name }: Together): void {
    const clip = clipNames.find((candidate) => candidate === name);
    if (!clip) return;
    this.hold(clip, POSE_HOLD_SECONDS);
    this.walkTo = { at: new Vector3(...at), heading };
  }

  sit(place: number): void {
    this.place = place;
    this.hold('sit');
    this.motion.halt();
  }

  /** 정한 자리에 선다. 정하지 않으면 앉아 있던 자리의 바로 앞에 선다. */
  stand(x?: number, z?: number, heading?: number): void {
    if (this.place === PLACE.ground) return;
    const { motion, world } = this;
    const seat = this.seats.find(this.place);
    const facing = heading ?? (seat ? headingOf(seat.turn) : motion.heading);
    const from = seat?.at ?? motion.position;
    this.place = PLACE.ground;
    this.hold(null);
    motion.place(x ?? from.x + Math.sin(facing) * 0.75, z ?? from.z + Math.cos(facing) * 0.75, facing);
    world.terrain.resolve(motion.position, 0.3);
    motion.position.y = world.terrain.heightAt(motion.position.x, motion.position.z);
  }

  /** 지금 상황에 맞게 위치를 옮기고, 재생할 동작을 돌려준다. */
  move(dt: number, walking: boolean): ClipName {
    const { motion, input } = this;
    const seated = this.place !== PLACE.ground;
    const inCar = this.place === PLACE.driver || this.place === PLACE.passenger;
    const pushed = walking && !inCar ? input.move.length() : 0;
    if (this.held && !inCar) {
      this.heldFor -= dt;
      if (this.heldFor <= 0 || pushed > RELEASE) this.onRelease();
    }
    if (this.walkTo) this.stepAside(dt);
    if (this.held || (seated && this.place !== PLACE.ground)) {
      motion.speed = 0;
      return this.held ?? 'sit';
    }
    if (!walking) {
      motion.halt();
      return 'idle';
    }
    if (!this.follow(dt, pushed)) motion.update(dt, input.move, this.rig.yaw);
    this.leavePrints('me', motion.position, motion.heading, motion.speed, dt);
    return motion.gait;
  }

  /** 사진을 찍을 때 상대가 알려 준 자리로 짧게 옮겨 간다. */
  private stepAside(dt: number): void {
    if (!this.walkTo) return;
    const { motion } = this;
    const ease = 1 - Math.exp(-6 * dt);
    motion.position.lerp(this.walkTo.at, ease);
    motion.heading = wrapAngle(motion.heading + wrapAngle(this.walkTo.heading - motion.heading) * ease);
    if (motion.position.distanceTo(this.walkTo.at) < 0.02) this.walkTo = null;
  }

  /** 캐릭터를 땅이나 앉은 자리에 놓는다. */
  settle(avatar: Avatar): void {
    const { motion } = this;
    const seat = this.place === PLACE.ground ? null : this.seats.find(this.place);
    if (seat) {
      motion.position.copy(seat.at);
      motion.heading = headingOf(seat.turn);
      avatar.group.quaternion.copy(seat.turn);
    } else {
      avatar.group.rotation.set(0, motion.heading, 0);
    }
    avatar.group.position.copy(motion.position);
    avatar.shadow.visible = this.place === PLACE.ground || this.place >= PLACE.fire;
  }

  /** 바뀐 것이 있을 때만 1초에 10번까지 보낸다. */
  report(dt: number, clip: ClipName, item: number, a: number, b: number, send: (pose: PoseData) => void): void {
    this.sinceSend += dt;
    if (this.sinceSend < SEND_INTERVAL) return;
    const { position, heading } = this.motion;
    // 차에 타고 있으면 자리는 차가 알려 주므로 위치를 보내지 않아도 된다.
    const moving = this.place === PLACE.ground;
    const pose: PoseData = [
      Math.round(performance.now()),
      moving ? round(position.x, 2) : 0,
      moving ? round(position.z, 2) : 0,
      moving ? round(heading, 2) : 0,
      clipNames.indexOf(clip),
      item,
      this.place,
      round(a, 2),
      round(b, 2),
    ];
    const key = pose.slice(1).join();
    if (key === this.lastSent && this.sinceSend < HEARTBEAT) return;
    this.lastSent = key;
    this.sinceSend = 0;
    send(pose);
  }

  /** 걸음마다 발소리를 내고, 모래와 눈 위에는 발자국을 남긴다. */
  leavePrints(whose: 'me' | 'partner', position: Vector3, heading: number, speed: number, dt: number): void {
    if (speed < 0.3) return;
    const stride = speed > 2.7 ? 1.05 : 0.62;
    const before = this.strides[whose];
    const after = before + (speed * dt) / stride;
    this.strides[whose] = after;
    if (Math.floor(before) === Math.floor(after)) return;
    const surface = this.world.terrain.surfaceAt(position.x, position.z);
    if (whose === 'me') this.sound.footstep(surface, speed > 2.7 ? 1 : 0.7);
    if (!soft.has(surface)) return;
    const side = Math.floor(after) % 2 === 0 ? 0.095 : -0.095;
    const x = position.x + Math.cos(heading) * side;
    const z = position.z - Math.sin(heading) * side;
    this.world.prints.stamp(x, this.world.terrain.heightAt(x, z), z, heading + Math.PI);
  }
}
