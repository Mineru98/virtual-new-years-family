import { Vector3 } from 'three';
import type { WorldApi } from '../world/api';
import type { Sound } from '../core/sound';
import type { FireworkShow } from './firework-show';
import type { LanternFleet } from './lantern-fleet';
import type { SunClock } from './sun-clock';

const WATCH_SECONDS = 12;
const COUNTDOWN = 10;

interface Screen {
  countdown(left: number | null): void;
  title(text: string, sub: string): void;
}

/** 해가 떠오르기 10초 전의 카운트다운과, 떠오르는 순간의 종소리, 불꽃, 등불 */
export class SunriseShow {
  private shown: number | null = null;
  private readonly at = new Vector3();
  private lanternsLeft = 0;
  private nextLantern = 0;
  private watch = 0;
  private bells: number[] = [];

  constructor(
    private readonly world: WorldApi,
    private readonly sound: Sound,
    private readonly fireworks: FireworkShow,
    private readonly fleet: LanternFleet,
    private readonly screen: Screen,
  ) {}

  update(dt: number, clock: SunClock, together: boolean, risen: boolean): void {
    const until = clock.untilSunrise(together);
    const left = until !== null && until <= COUNTDOWN ? Math.max(1, Math.ceil(until)) : null;
    if (left !== this.shown) {
      this.shown = left;
      this.screen.countdown(left);
      if (left !== null) this.sound.tick(left);
    }
    if (left !== null && left <= 5) this.watch = 1;
    if (risen) this.celebrate();
    this.watch -= dt;
    this.bells = this.bells.map((wait) => wait - dt).filter((wait) => {
      if (wait > 0) return true;
      this.sound.bell(0.75, true);
      return false;
    });
    this.riseLanterns(dt);
  }

  /** 해가 떠오르기 직전부터 잠시 동안 true. 가만히 서 있으면 카메라가 해를 바라본다. */
  get watching(): boolean {
    return this.watch > 0;
  }

  private celebrate(): void {
    this.watch = WATCH_SECONDS;
    this.screen.title('새해 복 많이 받으세요', '2027년의 첫 해가 떠올랐어요');
    this.sound.bell(0.9, true);
    this.bells = [6, 12];
    this.lanternsLeft = 34;
    this.nextLantern = 0.6;
    // 두 화면에서 똑같이 터지도록 씨앗과 순서를 정해 둔다.
    for (let i = 0; i < 12; i++) {
      this.at.set(285 + ((i * 47) % 70), 42 + ((i * 29) % 26), -88 + ((i * 53) % 176));
      const kind = i === 5 || i === 11 ? 'heart' : (['chrysanthemum', 'willow', 'ring', 'palm'] as const)[i % 4];
      this.fireworks.launch(kind, this.at, 2027 + i * 13, i % 3 === 0, 1 + i * 0.95);
    }
  }

  /** 해변을 따라 등불이 줄지어 떠오른다. */
  private riseLanterns(dt: number): void {
    if (this.lanternsLeft <= 0) return;
    this.nextLantern -= dt;
    if (this.nextLantern > 0) return;
    this.nextLantern = 0.22 + Math.random() * 0.3;
    this.lanternsLeft--;
    const x = 142 + Math.random() * 16;
    const z = -90 + Math.random() * 190;
    this.at.set(x, Math.max(0, this.world.terrain.heightAt(x, z)) + 0.6, z);
    this.fleet.launch(this.at, '', null, 1.25);
  }
}
