import { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { FireworkKind } from '../net/messages';
import type { WorldApi } from '../world/api';
import { map, spots } from '../world/layout';
import { currentMap } from '../world/map-choice';
import { MIDNIGHT_SECONDS, SHOW_SECONDS } from '../world/timeline';
import { Cues, type Cue } from './cues';
import type { FireworkShow } from './firework-show';
import type { LanternFleet } from './lantern-fleet';
import { seeded } from './random';
import type { SunClock } from './sun-clock';

const COUNTDOWN = 10;
/** 쏘아 올려서 터질 때까지 걸리는 시간(초). 새해 0시에 맞춰 터지도록 그만큼 먼저 올린다. */
const CLIMB = 1.55;
/** 해변을 따라 떠오르는 등불의 수 */
const LANTERNS = 34;
/** 쇼를 보러 온 자리로 치는 거리(m) */
const AT_VIEW = 14;
const kinds: readonly FireworkKind[] = ['chrysanthemum', 'palm', 'ring', 'willow'];

export interface MomentScreen {
  /** quiet이면 하늘의 드론이 세는 숫자를 작게 따라 보여 준다. */
  countdown(left: number | null, quiet: boolean): void;
  title(text: string, sub: string): void;
  caption(text: string): void;
}

export interface MomentOptions {
  /** 드론쇼가 시작되었거나, 한창일 때 들어왔을 때 */
  onShow: () => void;
}

/** 가족이 함께 맞는 순간들: 드론쇼의 시작, 새해 0시, 첫 해가 떠오르는 순간 */
export class Moments {
  private readonly show: Cues;
  private readonly dawn: Cues;
  private readonly at = new Vector3();
  private left: number | null = null;
  private readonly interest = { yaw: 0, pitch: 0 };
  /** 이번 드론쇼를 알려 주었으면 true */
  private told = false;

  constructor(
    private readonly world: WorldApi,
    private readonly sound: Sound,
    private readonly fireworks: FireworkShow,
    private readonly fleet: LanternFleet,
    private readonly screen: MomentScreen,
    private readonly options: MomentOptions,
  ) {
    this.show = new Cues([
      { at: MIDNIGHT_SECONDS, run: () => this.newYear() },
      ...[4, 8, 12].map((wait) => ({ at: MIDNIGHT_SECONDS + wait, run: () => sound.bell(0.7, true) })),
      ...this.fiesta(),
    ]);
    this.dawn = new Cues([
      { at: 0, run: () => this.firstSun() },
      ...[6, 12].map((at) => ({ at, run: () => sound.bell(0.75, true) })),
      ...this.sunFireworks(),
      ...this.lanterns(),
    ]);
  }

  update(clock: SunClock): void {
    const { show, sinceSunrise } = clock;
    this.tellShow(show);
    this.show.update(show);
    this.dawn.update(sinceSunrise);
    const toMidnight = show === null || clock.held ? null : MIDNIGHT_SECONDS - show;
    const toSunrise = sinceSunrise === null || clock.held ? null : -sinceSunrise;
    const quiet = toMidnight !== null;
    const until = toMidnight ?? toSunrise;
    const left = until !== null && until > 0 && until <= COUNTDOWN ? Math.ceil(until) : null;
    if (left === this.left) return;
    this.left = left;
    this.screen.countdown(left, quiet);
    // 드론쇼의 곡에는 초읽기 소리가 들어 있다.
    if (left !== null && !quiet) this.sound.tick(left);
  }

  /** 드론쇼가 시작되면 한 번 알려 준다. 도중에 들어온 사람에게도 알려 준다. */
  private tellShow(show: number | null): void {
    if (show === null) {
      this.told = false;
      return;
    }
    if (this.told || show < 1 || show > SHOW_SECONDS - 20) return;
    this.told = true;
    const place = { gwangalli: '광안리 ', village: '바다 위 ', jeju: '성산 앞바다 ' }[currentMap()];
    this.screen.caption(show < 6 ? `${place}드론쇼가 시작돼요` : `${place}드론쇼가 한창이에요`);
    this.options.onShow();
  }

  /**
   * 가만히 있으면 카메라가 바라볼 곳. 드론쇼가 시작될 때와 새해 0시, 해가 떠오를 때만 있다.
   * 쇼를 보러 온 자리에서는 끝날 때까지 하늘을 본다. 윷놀이를 하거나 모닥불에 둘러앉은 사람은 방해하지 않는다.
   */
  watch(clock: SunClock, from: Vector3): { yaw: number; pitch: number } | null {
    const { show, sinceSunrise } = clock;
    const { interest } = this;
    const watching = Math.hypot(spots.view.x - from.x, spots.view.z - from.z) < AT_VIEW;
    if (show !== null && (watching || show < 14 || (show > MIDNIGHT_SECONDS - 12 && show < MIDNIGHT_SECONDS + 46))) {
      const { x, y, z } = map.stage;
      const away = Math.hypot(x - from.x, z - from.z);
      interest.yaw = Math.atan2(x - from.x, z - from.z);
      // 가까이 갈수록 올려다본다. 발밑도 조금 보여야 어디에 있는지 알 수 있다.
      interest.pitch = Math.min(0.42, Math.atan2(y - from.y, away) * 0.62);
      return interest;
    }
    if (sinceSunrise !== null && sinceSunrise > -9 && sinceSunrise < 14) {
      interest.yaw = Math.PI / 2 - map.sunAzimuth;
      interest.pitch = 0.1;
      return interest;
    }
    return null;
  }

  private newYear(): void {
    this.screen.title('2027년,\n새해 복 많이 받으세요', '가족 모두 건강하고 행복하세요');
    this.sound.bell(1, true);
    this.sound.applause(0.8);
  }

  private firstSun(): void {
    this.screen.title('새해 첫 해가 떠올랐어요', '올해도 함께여서 고마워요');
    this.sound.bell(0.9, true);
  }

  private shoot(at: number, kind: FireworkKind, side: number, height: number, depth: number, seed: number, golden: boolean, scale = 1): Cue {
    const { stage } = map;
    return {
      at: at - CLIMB,
      run: () => this.fireworks.launch(kind, this.at.set(stage.x + depth, height, stage.z + side), seed, golden, 0, scale),
    };
  }

  /**
   * 새해 0시의 불꽃. 드론 그림을 가리지 않도록 큰 불꽃은 양옆에서, 작은 불꽃은 그림 아래에서 터진다.
   * 세로로 든 휴대폰에서는 양옆이 보이지 않으므로 아래쪽 불꽃이 꼭 있어야 한다. 화면마다 같은 씨앗을 쓴다.
   */
  private fiesta(): Cue[] {
    const random = seeded(2027);
    const cues: Cue[] = [];
    const add = (at: number, kind: FireworkKind, side: number, height: number, golden: boolean, scale: number) =>
      cues.push(this.shoot(MIDNIGHT_SECONDS + at, kind, side, height, 30 + random() * 60, Math.floor(random() * 1e9), golden, scale));
    for (const side of [-160, -104, 104, 160]) add(Math.abs(side) > 120 ? 0.35 : 0, 'chrysanthemum', side, 76 + random() * 14, true, 1.5);
    for (const side of [-46, 0, 46]) add(0.15 + Math.abs(side) * 0.006, 'chrysanthemum', side, 34, side !== 0, 0.62);
    for (let at = 2.2, i = 0; at < 30; at += 0.75 + random() * 0.45, i++) {
      const kind = i % 9 === 4 ? 'heart' : kinds[Math.floor(random() * kinds.length)];
      if (i % 3 === 2) add(at, kind, (random() - 0.5) * 104, 30 + random() * 10, false, 0.6);
      else add(at, kind, (i % 3 === 0 ? 1 : -1) * (100 + random() * 80), 54 + random() * 44, random() < 0.3, 1.35);
    }
    [-176, 176, -130, 130, -86, 86].forEach((side, i) => add(31.5 + i * 0.7, 'willow', side, 90 + random() * 16, true, 1.6));
    for (let i = 0; i < 9; i++) {
      const side = (i - 4) * 42;
      const low = Math.abs(side) < 90;
      add(37.5 + i * 0.32, kinds[i % 3], side, low ? 34 : 66 + random() * 36, i % 2 === 0, low ? 0.6 : 1.3);
    }
    return cues;
  }

  /** 떠오르는 해를 가리지 않도록 양옆으로 비켜서 터지는 불꽃 */
  private sunFireworks(): Cue[] {
    const random = seeded(101);
    return Array.from({ length: 12 }, (_, i) => {
      const side = (i % 2 === 0 ? 1 : -1) * (54 + random() * 78);
      return this.shoot(2.4 + i * 0.95, i === 5 || i === 11 ? 'heart' : kinds[i % kinds.length], side, 44 + random() * 30, 20 + random() * 40, 2027 + i * 13, i % 3 === 0);
    });
  }

  /** 해변을 따라 등불이 줄지어 떠오른다. */
  private lanterns(): Cue[] {
    const random = seeded(33);
    const shore = [spots.kite, spots.sparklers, spots.view, spots.lanterns, spots.campfire, spots.fireworks];
    let at = 0.6;
    return Array.from({ length: LANTERNS }, () => {
      at += 0.22 + random() * 0.3;
      const along = random() * (shore.length - 1);
      const from = shore[Math.floor(along)];
      const to = shore[Math.floor(along) + 1];
      const t = along % 1;
      const x = from.x + (to.x - from.x) * t + (random() - 0.5) * 9;
      const z = from.z + (to.z - from.z) * t + (random() - 0.5) * 9;
      return { at, run: () => this.fleet.launch(this.at.set(x, Math.max(0, this.world.terrain.heightAt(x, z)) + 0.6, z), '', null, 1.25) };
    });
  }
}
