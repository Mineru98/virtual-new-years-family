import { Vector3 } from 'three';
import type { Shot } from '../player/camera-rig';
import type { PhotoPose } from '../ui/photo';
import { map } from '../world/layout';
import { flatDistance, type Stage } from './activity';
import type { Gestures } from './gestures';
import { PLACE, vehicleOf } from './seats';

/** 이 거리 안에 있는 가족은 화면의 가운데로 함께 담는다(m). */
const COMPANY = 3.2;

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

  start(): void {
    const { motion, engine, place } = this.stage;
    const vehicle = vehicleOf(place);
    // 드론쇼와 해가 보이는 쪽을 등지고 서야 하늘과 바다가 함께 담긴다.
    this.angle = this.seated ? motion.heading + 0.35 : Math.atan2(motion.position.x - map.stage.x, motion.position.z - map.stage.z) - 0.2;
    this.height = vehicle === 0 ? 1.7 : 1.15;
    this.distance = (vehicle === 0 ? 7.2 : vehicle === 1 ? 5.6 : 4.7) + (engine.camera.aspect < 1 ? 0.5 : 0);
    if (!this.seated) motion.heading = this.angle;
    this.shot.rigid = vehicle >= 0;
    this.update();
  }

  update(): void {
    const { motion, family, input, world } = this.stage;
    this.angle -= input.look.x * 0.0045;
    this.height = Math.max(0.35, Math.min(3.4, this.height + input.look.y * 0.006));
    this.distance = Math.max(2.4, Math.min(11, this.distance + input.wheel * 0.004));
    input.look.set(0, 0);
    input.wheel = 0;
    this.focus.copy(motion.position);
    let count = 1;
    for (const { player } of family) {
      if (flatDistance(player.position, motion.position) > COMPANY) continue;
      this.focus.add(player.position);
      count++;
    }
    this.focus.multiplyScalar(1 / count);
    const back = this.distance + Math.min(2.4, (count - 1) * 0.45);
    const { position, target } = this.shot;
    position.set(this.focus.x + Math.sin(this.angle) * back, this.focus.y + this.height, this.focus.z + Math.cos(this.angle) * back);
    position.y = Math.max(position.y, Math.max(0.2, world.terrain.heightAt(position.x, position.z)) + 0.3);
    target.set(this.focus.x, this.focus.y + (this.seated ? 1.05 : 1.2), this.focus.z);
  }

  pose(pose: PhotoPose): void {
    const { motion, hold } = this.stage;
    if (!this.seated) {
      motion.heading = this.angle;
      if (pose !== 'dance') hold(null);
    }
    this.gestures.play(pose);
  }
}
