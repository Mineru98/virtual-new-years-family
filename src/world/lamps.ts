import { Color, Vector3 } from 'three';
import { LAMPS, light } from './light';

/** 제자리에 있는 등. 어두워지면 스스로 켜진다. */
export interface Lamp {
  at: Vector3;
  color: [number, number, number];
  power: number;
  radius: number;
}

interface Glow extends Lamp {
  /** 제자리에 있는 등이면 true, 게임이 켜고 끄는 불빛이면 false */
  fixed: boolean;
  weight: number;
  score: number;
}

/** 이보다 먼 등은 고르지 않는다(m). */
const REACH = 60;

const scoreOf = (glow: Lamp, focus: Vector3): number => {
  const d = Math.max(0, glow.at.distanceTo(focus) - glow.radius * 0.3);
  return glow.power / (d * d + 6);
};

/** 월드의 모든 불빛 가운데 초점에서 가까운 네 개만 셰이더에 넘긴다. 바뀔 때는 서서히 켜고 끈다. */
export class LampBoard {
  readonly fixed: Glow[] = [];
  private readonly free = new Map<string, Glow>();
  private readonly wanted: Glow[] = [];
  private readonly slots: (Glow | null)[] = Array.from({ length: LAMPS }, () => null);
  private readonly paint = new Color();
  private frame = 0;

  add(lamps: readonly Lamp[]): void {
    for (const lamp of lamps) this.fixed.push({ ...lamp, at: new Vector3().copy(lamp.at), fixed: true, weight: 0, score: 0 });
  }

  set(id: string, at: Vector3, color: string, intensity: number, radius: number): void {
    let glow = this.free.get(id);
    if (!glow) {
      glow = { fixed: false, at: new Vector3(), color: [1, 1, 1], power: 0, radius, weight: 0, score: 0 };
      this.free.set(id, glow);
    }
    glow.at.copy(at);
    const { r, g, b } = this.paint.set(color);
    glow.color[0] = r;
    glow.color[1] = g;
    glow.color[2] = b;
    glow.power = intensity;
    glow.radius = radius;
  }

  private consider(glow: Glow): void {
    const { wanted } = this;
    if (glow.score <= 0) return;
    let i = wanted.length;
    while (i > 0 && wanted[i - 1].score < glow.score) i--;
    if (i >= LAMPS) return;
    wanted.splice(i, 0, glow);
    if (wanted.length > LAMPS) wanted.pop();
  }

  private rank(focus: Vector3, night: number): void {
    this.wanted.length = 0;
    for (const glow of this.free.values()) {
      glow.score = glow.power > 0 ? scoreOf(glow, focus) * 1.5 : 0;
      this.consider(glow);
    }
    if (night < 0.02) return;
    for (const lamp of this.fixed) {
      lamp.score = lamp.at.distanceToSquared(focus) < REACH * REACH ? scoreOf(lamp, focus) * night : 0;
      this.consider(lamp);
    }
  }

  update(dt: number, focus: Vector3): void {
    const night = light.uNight.value;
    if (this.frame++ % 6 === 0) this.rank(focus, night);
    const { wanted, slots } = this;
    const step = dt * 3;
    for (let i = 0; i < LAMPS; i++) {
      let glow = slots[i];
      if (glow && !wanted.includes(glow)) {
        glow.weight = Math.max(0, glow.weight - step);
        if (glow.weight === 0) glow = slots[i] = null;
      }
      if (!glow) glow = slots[i] = wanted.find((next) => !slots.includes(next)) ?? null;
      const color = light.uLampColor.value[i];
      if (!glow) {
        color.setRGB(0, 0, 0);
        light.uLampAt.value[i].set(0, -999, 0, 1);
        continue;
      }
      if (wanted.includes(glow)) glow.weight = Math.min(1, glow.weight + step);
      const power = glow.power * glow.weight * (glow.fixed ? 1.15 * night : 0.07 + 0.2 * night);
      color.setRGB(glow.color[0] * power, glow.color[1] * power, glow.color[2] * power);
      light.uLampAt.value[i].set(glow.at.x, glow.at.y, glow.at.z, glow.radius);
    }
  }
}
