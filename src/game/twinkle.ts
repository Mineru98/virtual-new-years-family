import { Vector3 } from 'three';
import type { ParticleOptions, WorldApi } from '../world/api';

const gold: ParticleOptions = { at: new Vector3(), velocity: new Vector3(0, 0.75, 0), spread: 0.55, color: '#ffcf73', size: 0.055, life: 1.5, gravity: -0.05, count: 9, glow: true };

/** 기쁜 순간에 떠오르는 금빛. at은 발밑의 자리이고 height(m)만큼 위에서 퍼진다. */
export function twinkle(world: Pick<WorldApi, 'particles'>, at: Vector3, height: number): void {
  gold.at.copy(at).setY(at.y + height);
  world.particles.emit(gold);
}
