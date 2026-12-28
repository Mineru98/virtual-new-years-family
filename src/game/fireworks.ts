import { Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';
import { fireworkKinds, type FireworkShow } from './firework-show';

const REACH = 2.6;
const REST = 0.9;
/** 쏘아 올린 뒤 고개를 들어 하늘을 보는 시간(초) */
const GAZE = 3;

/** 바닷가의 단추를 누르면 바다 위로 불꽃이 올라간다. 누를 때마다 모양이 바뀐다. */
export class Fireworks implements Activity {
  private wait = 0;
  private gaze = 0;
  private turn = 0;
  private readonly button: Prompt;
  private readonly found: Prompt[];
  private readonly at = new Vector3();

  constructor(
    private readonly stage: Stage,
    private readonly show: FireworkShow,
  ) {
    const spot = stage.world.spots.fireworks;
    this.button = { label: '불꽃 쏘아 올리기', at: spot.clone().setY(spot.y + 1.5), distance: 0, act: () => this.launch() };
    this.found = [this.button];
    this.turn = Math.floor(Math.random() * fireworkKinds.length);
  }

  prompts(player: Vector3): Prompt[] {
    this.button.distance = flatDistance(player, this.stage.world.spots.fireworks);
    return this.button.distance < REACH && this.wait <= 0 ? this.found : [];
  }

  private launch(): void {
    const { stage, at } = this;
    this.wait = REST;
    this.gaze = GAZE;
    const kind = fireworkKinds[this.turn++ % fireworkKinds.length];
    const spot = stage.world.spots.fireworks;
    at.set(spot.x + 120 + Math.random() * 45, 44 + Math.random() * 20, spot.z + (Math.random() - 0.35) * 70);
    const seed = Math.floor(Math.random() * 2 ** 31);
    stage.me.playOnce('push');
    stage.sound.click();
    this.show.launch(kind, at, seed);
    const round = (v: number) => Math.round(v * 10) / 10;
    stage.sync.sendEvent({ type: 'firework', kind, seed, at: [round(at.x), round(at.y), round(at.z)] });
  }

  onEvent(event: GameEvent): void {
    if (event.type === 'firework') this.show.launch(event.kind, this.at.set(...event.at), event.seed);
  }

  update(dt: number): void {
    this.wait -= dt;
    this.gaze -= dt;
    if (this.gaze > 0) this.stage.rig.drift(dt, null, 0.2);
  }
}
