import type { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { Surface, WorldApi } from '../world/api';

/** 발자국이 남는 바닥 */
const soft = new Set<Surface>(['sand', 'wet', 'snow']);

/** 한 사람의 걸음. 걸음마다 발소리를 내고, 모래와 눈 위에는 발자국을 남긴다. */
export class Footsteps {
  private walked = 0;

  /** sound가 없으면 발자국만 남긴다. */
  constructor(
    private readonly world: WorldApi,
    private readonly sound: Sound | null = null,
  ) {}

  update(dt: number, position: Vector3, heading: number, speed: number): void {
    if (speed < 0.3) return;
    const running = speed > 2.7;
    const before = Math.floor(this.walked);
    this.walked += (speed * dt) / (running ? 1.05 : 0.62);
    const now = Math.floor(this.walked);
    if (before === now) return;
    const { terrain, prints } = this.world;
    const surface = terrain.surfaceAt(position.x, position.z);
    this.sound?.footstep(surface, running ? 1 : 0.7);
    if (!soft.has(surface)) return;
    const side = now % 2 === 0 ? 0.095 : -0.095;
    const x = position.x + Math.cos(heading) * side;
    const z = position.z - Math.sin(heading) * side;
    prints.stamp(x, terrain.heightAt(x, z), z, heading + Math.PI);
  }
}
