import { Vector3 } from 'three';
import type { Shot } from '../player/camera-rig';
import { prefersReducedMotion } from '../ui/dom';
import type { WorldApi } from '../world/api';
import { currentMap } from '../world/map-choice';
import type { EngineApi } from './host';
import { tourScenes } from './tour-scenes';

/** 한 구도를 보여 주는 시간과 화면이 어두워졌다 밝아지는 시간(초) */
const SCENE_SECONDS = 11;
const DIP_SECONDS = 0.9;

const scenes = tourScenes[currentMap()];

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
  private lift([x, y, z]: readonly [number, number, number], overSea: boolean, target: Vector3): Vector3 {
    return target.set(x, (overSea ? 0 : Math.max(0, this.world.terrain.heightAt(x, z))) + y, z);
  }

  update(dt: number): void {
    this.time += dt;
    if (this.time > SCENE_SECONDS) this.next(1);
    const scene = scenes[this.index];
    const still = prefersReducedMotion();
    const t = still ? 0.5 : ease(Math.min(1, this.time / SCENE_SECONDS)) * 0.8 + (this.time / SCENE_SECONDS) * 0.2;
    const high = scene.fromSea === 'both';
    const far = scene.fromSea !== undefined;
    this.shot.position.lerpVectors(this.lift(scene.from, high, this.a), this.lift(scene.to, high, this.b), t);
    this.shot.target.lerpVectors(this.lift(scene.lookFrom, far, this.a), this.lift(scene.lookTo, far, this.b), t);
    // 세로 화면에서는 좌우가 좁으므로 시야를 넓힌다.
    this.shot.fov = scene.fov * (this.engine.camera.aspect < 1 ? 1.38 : 1);
    const edge = Math.min(this.time, SCENE_SECONDS - this.time);
    this.onDip(Math.max(0, 1 - edge / DIP_SECONDS));
  }
}
