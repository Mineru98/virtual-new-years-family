import { POUCHES } from '../net/validate';
import type { Activity, Stage } from './activity';
import { Bell } from './bell';
import { Benches } from './benches';
import { Bikes } from './bikes';
import { Bows } from './bows';
import { Cairn } from './cairn';
import { Campfire } from './campfire';
import { FamilyPhoto } from './family-photo';
import { FireworkShow } from './firework-show';
import { Fireworks } from './fireworks';
import { placeFurniture } from './furniture';
import { Gestures } from './gestures';
import { Gulls } from './gulls';
import { Hands } from './hands';
import { Jumps } from './jumps';
import { Kites } from './kite';
import { LanternFleet } from './lantern-fleet';
import { Lanterns } from './lanterns';
import { Letters } from './letters';
import { PhotoMode } from './photo-mode';
import { Pouches } from './pouches';
import { Rides } from './rides';
import { Sparklers } from './sparklers';
import { Swing } from './swing';
import { Telescope } from './telescope';
import { Tteokguk } from './tteokguk';
import { Visits } from './visits';
import { Wind } from './wind';
import { WishTree } from './wish-tree';
import { Yut } from './yut';

/** 월드에 있는 모든 놀거리 */
export interface Playground {
  /** update를 부르는 순서. 뒤에 있는 것이 같은 손을 쓰면 뒤의 것이 이긴다. */
  activities: readonly Activity[];
  rides: Rides;
  bikes: Bikes;
  bows: Bows;
  family: FamilyPhoto;
  fire: Campfire;
  fireworks: FireworkShow;
  fleet: LanternFleet;
  gestures: Gestures;
  hands: Hands;
  jumps: Jumps;
  letters: Letters;
  photo: PhotoMode;
  pouches: Pouches;
  visits: Visits;
  wishes: WishTree;
  yut: Yut;
}

export function createPlayground(stage: Stage, options: { onPhoto: () => void; onLook: () => void }): Playground {
  const { world, sound, engine } = stage;
  placeFurniture(world);
  const fireworks = new FireworkShow(world, sound, engine.quality.tier, engine.camera.position);
  const fleet = new LanternFleet(world);
  const gestures = new Gestures(stage);
  const hands = new Hands(stage, gestures);
  const rides = new Rides(stage, gestures, options);
  const bikes = new Bikes(stage, gestures, rides, options);
  const fire = new Campfire(stage);
  const letters = new Letters(stage);
  const pouches = new Pouches(stage, fireworks);
  const yut = new Yut(stage, gestures);
  const bows = new Bows(stage, gestures);
  const family = new FamilyPhoto(stage, gestures);
  const visits = new Visits(stage, options);
  const wishes = new WishTree(stage);
  const jumps = new Jumps(stage, rides, bikes);
  const activities: Activity[] = [
    rides,
    bikes,
    new Swing(stage, gestures),
    fire,
    new Benches(stage),
    yut,
    new Lanterns(stage, fleet),
    wishes,
    new Sparklers(stage),
    new Fireworks(stage, fireworks),
    new Bell(stage, fireworks),
    new Tteokguk(stage),
    new Telescope(stage),
    letters,
    new Cairn(stage),
    new Kites(stage),
    new Gulls(stage),
    pouches,
    visits,
    jumps,
    new Wind(stage, rides, bikes),
    // 가족을 눌렀을 때 고르는 일은 이 순서대로 보인다.
    bows,
    hands,
    gestures,
    family,
  ];
  if (world.pouches.length !== POUCHES) console.warn(`복주머니 자리가 ${world.pouches.length}개입니다`);
  return { activities, rides, bikes, bows, family, fire, fireworks, fleet, gestures, hands, jumps, letters, photo: new PhotoMode(stage, gestures), pouches, visits, wishes, yut };
}
