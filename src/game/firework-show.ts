import { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { FireworkKind } from '../net/messages';
import type { WorldApi } from '../world/api';
import { seeded } from './random';
import { StarField } from './star-field';

export const fireworkKinds: readonly FireworkKind[] = ['chrysanthemum', 'willow', 'heart', 'ring', 'palm'];

/** 불꽃 색. 한 번 터질 때 한 벌을 골라 쓴다. */
const palettes: readonly [string, string][] = [
  ['#ffb347', '#ff5a36'],
  ['#ffd98a', '#fff1cf'],
  ['#ff6f7d', '#ffd1b0'],
  ['#7fb2ff', '#e8f0ff'],
  ['#8fe0b0', '#fff0b8'],
  ['#ff9a5a', '#7f9dff'],
];
const GOLD: [string, string] = ['#ffc65c', '#fff0c0'];
const RED: [string, string] = ['#ff4d5e', '#ffb0a0'];

/** 올라가는 시간(초) */
const CLIMB = 1.55;

interface Shell {
  kind: FireworkKind;
  at: Vector3;
  seed: number;
  golden: boolean;
  fuse: number;
  active: boolean;
}

/** 바다 위로 쏘아 올리는 불꽃. 빛의 효과만 만들며, 두 화면에서 같은 모양으로 터진다. */
export class FireworkShow {
  private readonly stars: StarField;
  private readonly shells: Shell[];
  private readonly from = new Vector3();
  private readonly turn = new Vector3();
  private readonly glowAt = new Vector3();
  private glow = 0;
  private glowColor = '#ffffff';
  /** 기기 성능에 맞춘 별의 수 */
  private readonly rich: number;

  constructor(
    private readonly world: WorldApi,
    private readonly sound: Sound,
    tier: number,
    private readonly listener: Vector3,
  ) {
    this.rich = [0.5, 0.75, 1][tier] ?? 1;
    this.stars = new StarField([3600, 6500, 10000][tier] ?? 10000);
    this.shells = Array.from({ length: 14 }, () => ({ kind: 'ring', at: new Vector3(), seed: 0, golden: false, fuse: 0, active: false }));
    world.group.add(this.stars.points);
  }

  /** at은 터지는 자리이다. wait초 뒤에 올라가기 시작한다. */
  launch(kind: FireworkKind, at: Vector3, seed: number, golden = false, wait = 0): void {
    const shell = this.shells.find(({ active }) => !active);
    if (!shell) return;
    shell.kind = kind;
    shell.at.copy(at);
    shell.seed = seed;
    shell.golden = golden;
    shell.fuse = wait + CLIMB;
    shell.active = true;
  }

  update(dt: number): void {
    this.stars.update(dt);
    this.fade(dt);
    for (const shell of this.shells) {
      if (!shell.active) continue;
      const before = shell.fuse;
      shell.fuse -= dt;
      if (before >= CLIMB && shell.fuse < CLIMB) this.climb(shell);
      if (shell.fuse > 0) continue;
      shell.active = false;
      this.burst(shell);
    }
  }

  private climb({ at, seed }: Shell): void {
    const random = seeded(seed ^ 0x51ed);
    const height = at.y - 1;
    // 꼭대기에서 속도가 0이 되도록 던진다. 저항은 거의 없다.
    const gravity = (2 * height) / CLIMB ** 2;
    this.from.set(at.x - (random() - 0.5) * 6, 1, at.z + (random() - 0.5) * 6);
    const start = this.stars.at;
    const side = (at.x - this.from.x) / CLIMB;
    const along = (at.z - this.from.z) / CLIMB;
    this.stars.add(this.from, side, gravity * CLIMB, along, '#ffcf8a', { size: 0.9, life: CLIMB, drag: 0.01, gravity, twinkle: 0, tail: 24, gap: 0.024 });
    this.stars.commit(start);
    this.sound.whistle(this.from.distanceTo(this.listener));
  }

  private burst({ kind, at, seed, golden }: Shell): void {
    const random = seeded(seed);
    const [main, accent] = golden ? GOLD : kind === 'heart' ? RED : palettes[Math.floor(random() * palettes.length)];
    const start = this.stars.at;
    const many = (count: number) => Math.round(count * this.rich);
    const tail = (count: number) => Math.max(3, Math.round(count * this.rich));
    const { stars, turn } = this;
    /** 구 위에 고르게 퍼진 방향 */
    const sphere = (i: number, count: number) => {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(1 - y * y);
      const angle = i * 2.39996 + random() * 0.2;
      turn.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      return turn;
    };
    if (kind === 'chrysanthemum') {
      const count = many(120);
      for (let i = 0; i < count; i++) {
        const { x, y, z } = sphere(i, count);
        const speed = 40 * (0.94 + random() * 0.12);
        stars.add(at, x * speed, y * speed, z * speed, main, { size: 1.05, life: 2.5 + random() * 0.5, drag: 1.35, gravity: 5, twinkle: 0.6, tail: tail(7), gap: 0.055 });
      }
      const inner = many(46);
      for (let i = 0; i < inner; i++) {
        const { x, y, z } = sphere(i, inner);
        stars.add(at, x * 17, y * 17, z * 17, accent, { size: 1.15, life: 1.9, drag: 1.3, gravity: 4, twinkle: 1, tail: tail(3), gap: 0.05 });
      }
    } else if (kind === 'willow') {
      const count = many(78);
      for (let i = 0; i < count; i++) {
        const { x, y, z } = sphere(i, count);
        const speed = 27 * (0.7 + random() * 0.35);
        stars.add(at, x * speed, y * speed * 0.8 + 6, z * speed, '#ffc46b', { size: 0.85, life: 4.2 + random(), drag: 1.05, gravity: 7.5, twinkle: 0.8, tail: tail(14), gap: 0.045 });
      }
    } else if (kind === 'palm') {
      const arms = 11;
      for (let i = 0; i < arms; i++) {
        const angle = (i / arms) * Math.PI * 2 + random() * 0.2;
        const rise = 0.35 + random() * 0.5;
        for (let k = 0; k < many(6); k++) {
          const speed = 34 - k * 1.6;
          stars.add(at, Math.cos(angle) * speed, rise * speed, Math.sin(angle) * speed, k < 2 ? accent : main, { size: 1.25 - k * 0.1, life: 2.9, drag: 1.15, gravity: 9, twinkle: 0.3, tail: tail(12), gap: 0.05 });
        }
      }
    } else {
      // 하트와 고리는 해변에서 바로 보이도록 바다를 향해 세운 평면에 그린다.
      const count = many(kind === 'heart' ? 84 : 64);
      const lean = kind === 'ring' ? 0.9 + random() * 0.5 : 0;
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        let across = Math.cos(t);
        let up = Math.sin(t);
        let deep = 0;
        if (kind === 'heart') {
          across = (16 * Math.sin(t) ** 3) / 17;
          up = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 + 0.12;
        } else {
          deep = up * Math.sin(lean);
          up *= Math.cos(lean);
        }
        const speed = kind === 'heart' ? 36 : 40;
        stars.add(at, deep * speed, up * speed, across * speed, main, { size: 1.2, life: 2.7, drag: 1.4, gravity: 3.4, twinkle: 0.3, tail: tail(6), gap: 0.045 });
      }
      if (kind === 'ring') {
        const core = many(40);
        for (let i = 0; i < core; i++) {
          const { x, y, z } = sphere(i, core);
          stars.add(at, x * 15, y * 15, z * 15, accent, { size: 1.1, life: 2.1, drag: 1.3, gravity: 4, twinkle: 1, tail: tail(3), gap: 0.05 });
        }
      }
    }
    stars.commit(start);
    const distance = at.distanceTo(this.listener);
    this.sound.boom(distance, kind === 'willow' || kind === 'chrysanthemum');
    this.world.flash(main, 0.9 / (1 + (distance / 260) ** 2));
    this.glow = 1;
    this.glowAt.copy(at);
    this.glowColor = main;
  }

  /** 터진 뒤 주변을 비추던 빛이 사그라든다. */
  private fade(dt: number): void {
    if (this.glow <= 0) return;
    this.glow = Math.max(0, this.glow - dt * 1.1);
    this.world.light('firework', this.glowAt, this.glowColor, 260 * this.glow ** 2, 170);
  }
}
