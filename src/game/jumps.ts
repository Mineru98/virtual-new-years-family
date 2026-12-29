import { Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import type { ParticleOptions } from '../world/api';
import type { Activity, Member, Stage } from './activity';
import type { Bikes } from './bikes';
import type { Rides } from './rides';
import { PLACE } from './seats';

/** 점프 단추 하나로 걸을 때는 사람이, 운전할 때는 타고 있는 것이 폴짝 뛴다. */
export class Jumps implements Activity {
  private readonly dust: ParticleOptions = { at: new Vector3(), velocity: new Vector3(0, 0.35, 0), spread: 0.55, color: '#b9a88c', size: 0.2, life: 0.55, gravity: 0.3, count: 5, glow: false };

  constructor(
    private readonly stage: Stage,
    private readonly rides: Rides,
    private readonly bikes: Bikes,
  ) {}

  jump(): void {
    const { stage, rides, bikes } = this;
    rides.leap();
    bikes.leap();
    if (!stage.leap()) return;
    stage.sound.leap(false);
    stage.sync.sendEvent({ type: 'jump' });
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type === 'jump' && from.player.place === PLACE.ground) from.player.leap.start();
  }

  update(): void {
    const { stage } = this;
    if (stage.motion.leap.landed) {
      this.land(stage.motion.position);
      stage.sound.thump(2.2);
      stage.rig.jolt(1.6);
    }
    for (const { player } of stage.family) if (player.leap.landed) this.land(player.position);
  }

  /** 땅에 닿은 자리에서 먼지가 살짝 인다. */
  private land(at: Vector3): void {
    const { dust, stage: { world } } = this;
    const surface = world.terrain.surfaceAt(at.x, at.z);
    dust.color = surface === 'wet' || surface === 'water' ? '#cfd8df' : surface === 'snow' ? '#eef2f6' : '#b9a88c';
    dust.at.copy(at).y += 0.06;
    world.particles.emit(dust);
  }
}
