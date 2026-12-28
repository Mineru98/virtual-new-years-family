import { POUCHES } from '../net/validate';
import type { Activity, Stage } from './activity';
import { Bell } from './bell';
import { Benches } from './benches';
import { Cairn } from './cairn';
import { Campfire } from './campfire';
import { CarDate } from './car-date';
import { FireworkShow } from './firework-show';
import { Fireworks } from './fireworks';
import { placeFurniture } from './furniture';
import { Gestures } from './gestures';
import { Gulls } from './gulls';
import { Hands } from './hands';
import { Kites } from './kite';
import { LanternFleet } from './lantern-fleet';
import { Lanterns } from './lanterns';
import { Letters } from './letters';
import { PhotoMode } from './photo-mode';
import { Pouches } from './pouches';
import { Sparklers } from './sparklers';
import { Swing } from './swing';
import { Telescope } from './telescope';
import { Tteokguk } from './tteokguk';

/** 월드에 있는 모든 놀거리 */
export interface Playground {
  /** update를 부르는 순서. 뒤에 있는 것이 같은 손을 쓰면 뒤의 것이 이긴다. */
  activities: readonly Activity[];
  car: CarDate;
  fire: Campfire;
  fireworks: FireworkShow;
  fleet: LanternFleet;
  gestures: Gestures;
  hands: Hands;
  letters: Letters;
  photo: PhotoMode;
  pouches: Pouches;
}

export function createPlayground(stage: Stage, options: { onPhoto: () => void }): Playground {
  const { world, sound, engine } = stage;
  placeFurniture(world);
  const fireworks = new FireworkShow(world, sound, engine.quality.tier, engine.camera.position);
  const fleet = new LanternFleet(world);
  const gestures = new Gestures(stage);
  const hands = new Hands(stage, gestures);
  const car = new CarDate(stage, hands, gestures, options);
  const fire = new Campfire(stage);
  const letters = new Letters(stage);
  const pouches = new Pouches(stage, fireworks);
  const activities: Activity[] = [
    car,
    new Swing(stage, hands),
    fire,
    new Benches(stage),
    new Lanterns(stage, fleet),
    new Sparklers(stage),
    new Fireworks(stage, fireworks),
    new Bell(stage),
    new Tteokguk(stage),
    new Telescope(stage),
    letters,
    new Cairn(stage),
    new Kites(stage),
    new Gulls(stage),
    pouches,
    hands,
    gestures,
  ];
  if (world.pouches.length !== POUCHES) console.warn(`복주머니 자리가 ${world.pouches.length}개입니다`);
  return { activities, car, fire, fireworks, fleet, gestures, hands, letters, photo: new PhotoMode(stage, gestures), pouches };
}
