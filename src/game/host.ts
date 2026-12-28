import type { PerspectiveCamera, Scene, Vector3 } from 'three';

/** 게임이 렌더러에서 쓰는 기능. 화면을 그리지 않는 시험용 엔진도 같은 모양이다. */
export interface EngineApi {
  readonly camera: PerspectiveCamera;
  readonly scene: Scene;
  readonly quality: { readonly tier: number };
  onUpdate(update: (dt: number, time: number) => void): () => void;
  onResize(handler: (width: number, height: number) => void): void;
  start(): void;
  project(world: Vector3, margin?: number): { x: number; y: number } | null;
  capture(area: DOMRect): Promise<Blob>;
}
