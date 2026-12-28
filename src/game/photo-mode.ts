import { Vector3 } from 'three';
import type { Vec3 } from '../net/messages';
import type { Shot } from '../player/camera-rig';
import type { PhotoPose } from '../ui/photo';
import { flatDistance, type Stage } from './activity';
import type { Gestures } from './gestures';
import { PLACE } from './seats';

const TOGETHER_RANGE = 8;
const PAIR_GAP = 0.7;

/** heading을 바라보는 사람의 왼쪽 옆자리. 정면에서 찍으면 화면 오른쪽이 된다. */
const beside = ({ x, y, z }: Vector3, heading: number): Vec3 => [x + Math.cos(heading) * PAIR_GAP, y, z - Math.sin(heading) * PAIR_GAP];

/** 바다를 배경으로 캐릭터의 앞모습을 찍는다. 화면을 끌면 카메라가 캐릭터 주위를 돈다. 차 안에서는 달리면서 찍는다. */
export class PhotoMode {
  readonly shot: Shot = { position: new Vector3(), target: new Vector3() };
  private angle = 0;
  private height = 1.15;
  private distance = 5;
  private readonly focus = new Vector3();

  constructor(
    private readonly stage: Stage,
    private readonly gestures: Gestures,
  ) {}

  private get seated(): boolean {
    return this.stage.place !== PLACE.ground;
  }

  private get inCar(): boolean {
    return this.stage.place === PLACE.driver || this.stage.place === PLACE.passenger;
  }

  start(): void {
    const { motion, engine } = this.stage;
    // 해가 뜨는 쪽을 등지고 서야 하늘과 바다가 함께 담긴다.
    this.angle = this.seated ? motion.heading + 0.35 : -Math.PI / 2 - 0.25;
    this.height = 1.15;
    this.distance = (this.inCar ? 5.6 : 4.7) + (engine.camera.aspect < 1 ? 0.5 : 0);
    if (!this.seated) motion.heading = this.angle;
    this.shot.rigid = this.inCar;
    this.update();
  }

  /** 상대와 같은 쪽에서 찍도록 카메라를 돌린다. */
  face(heading: number): void {
    this.angle = heading;
  }

  update(): void {
    const { motion, partner, input, world } = this.stage;
    this.angle -= input.look.x * 0.0045;
    this.height = Math.max(0.35, Math.min(2.8, this.height + input.look.y * 0.006));
    this.distance = Math.max(2.4, Math.min(9, this.distance + input.wheel * 0.004));
    input.look.set(0, 0);
    input.wheel = 0;
    this.focus.copy(motion.position);
    if (partner && flatDistance(partner.position, motion.position) < 3) this.focus.lerp(partner.position, 0.5);
    const { position, target } = this.shot;
    position.set(this.focus.x + Math.sin(this.angle) * this.distance, this.focus.y + this.height, this.focus.z + Math.cos(this.angle) * this.distance);
    position.y = Math.max(position.y, Math.max(0.2, world.terrain.heightAt(position.x, position.z)) + 0.3);
    target.set(this.focus.x, this.focus.y + (this.seated ? 1.05 : 1.25), this.focus.z);
  }

  /** 하트는 둘이 함께 만든다. 상대가 먼저 만들고 있으면 그 옆으로 가고, 아니면 상대를 옆자리로 부른다. */
  pose(pose: PhotoPose): void {
    const { motion, partner, sync, hold, join, held } = this.stage;
    if (this.seated || pose !== 'heart') {
      if (!this.seated) {
        motion.heading = this.angle;
        hold(null);
      }
      this.gestures.play(pose);
      return;
    }
    if (held === 'heart-right') return;
    const near = partner !== null && partner.place === PLACE.ground && flatDistance(partner.position, motion.position) <= TOGETHER_RANGE;
    if (near && partner.avatar.clip === 'heart-left') {
      join({ at: beside(partner.position, partner.heading), heading: partner.heading, clip: 'heart-right' });
      return;
    }
    motion.heading = this.angle;
    hold('heart-left');
    if (near) sync.sendEvent({ type: 'together', at: beside(motion.position, this.angle), heading: this.angle, clip: 'heart-right' });
    else if (partner === null) this.gestures.play('heart');
  }
}
