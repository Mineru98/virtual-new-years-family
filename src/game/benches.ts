import { Vector3 } from 'three';
import type { WorldApi } from '../world/api';
import { flatDistance, type Activity, type Prompt, type Quit, type Stage } from './activity';
import { benchSpots } from './furniture';
import { PLACE } from './seats';

const REACH = 2;
/** 앉는 면의 높이와 가운데에서 두 자리까지의 거리(m) */
const BENCH = { top: 0.42, gap: 0.4, ahead: 0.02 } as const;

interface Bench {
  prompt: Prompt;
  place: number;
  heading: number;
}

/** 바다가 보이는 벤치에 나란히 앉는다. 앉아 있는 동안에도 화면을 끌어서 둘러볼 수 있다. */
export class Benches implements Activity {
  private readonly benches: Bench[];
  private readonly found: Prompt[] = [];
  private readonly leaving: Quit = { label: '일어나기', act: () => this.stage.stand() };

  constructor(private readonly stage: Stage) {
    this.benches = benchSpots.map((spot, i) => this.build(stage.world, spot, PLACE.bench + i * 2));
  }

  private build(world: WorldApi, spot: (typeof benchSpots)[number], place: number): Bench {
    const at = world.spots[spot];
    const heading = world.headings[spot];
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    [BENCH.gap, -BENCH.gap].forEach((left, side) => {
      this.stage.seats.addFixed(place + side, at.x + cos * left + sin * BENCH.ahead, at.y + BENCH.top, at.z - sin * left + cos * BENCH.ahead, heading);
    });
    return { place, heading, prompt: { label: '벤치에 앉기', at: at.clone().setY(at.y + 1.35), distance: 0, act: () => this.sit(place, heading) } };
  }

  private get seated(): boolean {
    const { place } = this.stage;
    return place >= PLACE.bench && place < PLACE.bench + this.benches.length * 2;
  }

  prompts(player: Vector3): Prompt[] {
    this.found.length = 0;
    if (this.seated) return this.found;
    for (const { prompt } of this.benches) {
      prompt.distance = flatDistance(player, prompt.at);
      if (prompt.distance < REACH) this.found.push(prompt);
    }
    return this.found;
  }

  quit(): Quit | null {
    return this.seated ? this.leaving : null;
  }

  private sit(place: number, heading: number): void {
    const { stage } = this;
    if (!stage.sit(place) && !stage.sit(place + 1)) {
      stage.say('벤치에 두 명이 앉아 있어요.');
      return;
    }
    stage.rig.face(heading - 0.2, -0.12);
  }

  update(): void {}
}
