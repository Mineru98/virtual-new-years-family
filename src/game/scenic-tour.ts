import { Vector3 } from 'three';
import type { Shot } from '../player/camera-rig';
import { prefersReducedMotion } from '../ui/dom';
import type { WorldApi } from '../world/api';
import type { EngineApi } from './host';

/** 한 구도를 보여 주는 시간과 화면이 어두워졌다 밝아지는 시간(초) */
const SCENE_SECONDS = 11;
export const DIP_SECONDS = 0.9;

/** 모두 [x, 땅이나 바다에서의 높이, z]이다. from에서 to까지 천천히 움직이면서 lookFrom에서 lookTo로 시선을 옮긴다. */
interface Scene {
  title: string;
  from: [number, number, number];
  to: [number, number, number];
  lookFrom: [number, number, number];
  lookTo: [number, number, number];
  fov: number;
}

const scenes: readonly Scene[] = [
  { title: '새해의 첫 바다', from: [128, 1.3, -14], to: [139, 1.1, -6], lookFrom: [420, 6, 88], lookTo: [420, 14, 100], fov: 40 },
  { title: '촛대바위', from: [250, 2, 58], to: [262, 3.2, 69], lookFrom: [322, 8, 90], lookTo: [326, 9, 88], fov: 34 },
  { title: '등대곶', from: [334, 2.4, 270], to: [354, 3, 280], lookFrom: [396, 6, 293], lookTo: [396, 7, 295], fov: 42 },
  { title: '둘만의 해변', from: [176, 22, 92], to: [172, 16, 40], lookFrom: [118, 0, 10], lookTo: [122, 0, -34], fov: 44 },
  { title: '항구의 아침', from: [126, 3.6, -252], to: [131, 2.8, -240], lookFrom: [182, 2, -250], lookTo: [190, 2, -232], fov: 40 },
  { title: '해안도로', from: [84, 13, -70], to: [86, 9, -34], lookFrom: [150, 0, 60], lookTo: [170, 0, 60], fov: 46 },
  { title: '종각 언덕', from: [-212.6, 2.5, 139.4], to: [-211.2, 2.2, 136.6], lookFrom: [-196, 2.2, 141], lookTo: [-196, 2, 142], fov: 50 },
  { title: '바다를 보는 그네', from: [312, 2.4, 238], to: [316.5, 2, 240.5], lookFrom: [345, 0.4, 252], lookTo: [345, 0.6, 253], fov: 42 },
];

const ease = (t: number): number => t * t * (3 - 2 * t);

/** 아름다운 구도 여덟 곳을 천천히 이어서 보여 주는 카메라 */
export class ScenicTour {
  readonly shot: Shot = { position: new Vector3(), target: new Vector3(), rigid: true, fov: 42 };
  onScene: (title: string, index: number, total: number) => void = () => {};
  /** 화면을 어둡게 덮는 정도(0..1) */
  onDip: (dark: number) => void = () => {};
  private index = 0;
  private time = 0;
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor(
    private readonly world: WorldApi,
    private readonly engine: EngineApi,
  ) {}

  start(): void {
    this.show(0);
  }

  next(step: 1 | -1): void {
    this.show((this.index + step + scenes.length) % scenes.length);
  }

  private show(index: number): void {
    this.index = index;
    this.time = 0;
    this.onScene(scenes[index].title, index, scenes.length);
  }

  /** 땅이나 바다의 높이를 더해서 언덕에 묻히지 않게 한다. */
  private lift([x, y, z]: [number, number, number], target: Vector3): Vector3 {
    return target.set(x, Math.max(0, this.world.terrain.heightAt(x, z)) + y, z);
  }

  update(dt: number): void {
    this.time += dt;
    if (this.time > SCENE_SECONDS) this.next(1);
    const scene = scenes[this.index];
    const still = prefersReducedMotion();
    const t = still ? 0.5 : ease(Math.min(1, this.time / SCENE_SECONDS)) * 0.8 + (this.time / SCENE_SECONDS) * 0.2;
    this.shot.position.lerpVectors(this.lift(scene.from, this.a), this.lift(scene.to, this.b), t);
    this.shot.target.lerpVectors(this.lift(scene.lookFrom, this.a), this.lift(scene.lookTo, this.b), t);
    // 세로 화면에서는 좌우가 좁으므로 시야를 넓힌다.
    this.shot.fov = scene.fov * (this.engine.camera.aspect < 1 ? 1.38 : 1);
    const edge = Math.min(this.time, SCENE_SECONDS - this.time);
    this.onDip(Math.max(0, 1 - edge / DIP_SECONDS));
  }
}
