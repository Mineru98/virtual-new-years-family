import { Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import { map } from '../world/layout';
import { showSeconds } from '../world/timeline';
import { flatDistance, type Activity, type Member, type Prompt, type Stage } from './activity';
import { fireworkKinds, type FireworkShow } from './firework-show';

const REACH = 2.6;
/** 한 사람이 다시 쏠 수 있을 때까지 걸리는 시간(초) */
const REST = 2;
/** 쏘아 올린 뒤 고개를 들어 하늘을 보는 시간(초) */
const GAZE = 3;

/** 누를 때마다 차례로 바뀌는 모양 */
const kinds = fireworkKinds.filter((kind) => kind !== 'heart');

const round = (v: number): number => Math.round(v * 10) / 10;

/**
 * 불꽃이 터질 자리. 해변에서 잘 보이는 바다 위이며, 드론쇼를 하는 동안에는 그림을 가리지 않도록 양옆의 낮은 하늘을 쓴다.
 * a, b, c는 0..1의 난수이다.
 */
export function skySpot(from: { x: number; z: number }, during: boolean, [a, b, c]: readonly [number, number, number], target: Vector3): Vector3 {
  const { x, z, width } = map.stage;
  if (during) {
    const side = b < 0.5 ? -1 : 1;
    return target.set(x + (a - 0.5) * 40, 34 + c * 16, z + side * (width * 0.62 + 14 + Math.abs(b - 0.5) * 70));
  }
  // 쏜 사람의 앞쪽 바다에 가깝게 터뜨린다.
  const reach = 0.62 + a * 0.24;
  return target.set(from.x + (x - from.x) * reach, 44 + c * 24, from.z + (z - from.z) * 0.35 + (b - 0.5) * width * 0.75);
}

/** 바닷가의 단추를 누르면 바다 위로 불꽃이 올라간다. 누를 때마다 모양이 바뀌고, 여럿이 누르면 차례로 이어서 터진다. */
export class Fireworks implements Activity {
  private wait = 0;
  private gaze = 0;
  private turn = Math.floor(Math.random() * kinds.length);
  private readonly button: Prompt;
  private readonly found: Prompt[];
  private readonly none: Prompt[] = [];
  private readonly at = new Vector3();

  constructor(
    private readonly stage: Stage,
    private readonly show: FireworkShow,
  ) {
    const spot = stage.world.spots.fireworks;
    this.button = { label: '불꽃 쏘아 올리기', at: spot.clone().setY(spot.y + 1.5), distance: 0, act: () => this.launch() };
    this.found = [this.button];
  }

  prompts(player: Vector3): Prompt[] {
    this.button.distance = flatDistance(player, this.stage.world.spots.fireworks);
    return this.button.distance < REACH && this.wait <= 0 ? this.found : this.none;
  }

  private launch(): void {
    if (this.wait > 0) return;
    const { stage, at } = this;
    this.wait = REST;
    this.gaze = GAZE;
    const kind = kinds[this.turn++ % kinds.length];
    skySpot(stage.motion.position, showSeconds(stage.world.clock.value) !== null, [Math.random(), Math.random(), Math.random()], at);
    at.set(round(at.x), round(at.y), round(at.z));
    const seed = Math.floor(Math.random() * 2 ** 31);
    stage.me.playOnce('push');
    stage.sound.click();
    this.show.queue(kind, at, seed);
    stage.sync.sendEvent({ type: 'firework', kind, seed, at: [at.x, at.y, at.z] });
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type !== 'firework') return;
    from.avatar.playOnce('push');
    this.show.queue(event.kind, this.at.set(...event.at), event.seed);
  }

  update(dt: number): void {
    this.wait -= dt;
    this.gaze -= dt;
    if (this.gaze > 0) this.stage.rig.drift(dt, null, 0.2);
  }
}
