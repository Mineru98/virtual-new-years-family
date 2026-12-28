import { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { EngineApi } from '../game/host';

/** ?nogl=1에서 쓰는 엔진. 아무것도 그리지 않고 게임의 시간만 흐르게 한다. */
export class StubEngine implements EngineApi {
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 2000);
  readonly scene = new Scene();
  readonly quality = { tier: 0 };
  private readonly updaters = new Set<(dt: number, time: number) => void>();
  private readonly projected = new Vector3();

  onUpdate(update: (dt: number, time: number) => void): () => void {
    this.updaters.add(update);
    return () => this.updaters.delete(update);
  }

  onResize(handler: (width: number, height: number) => void): void {
    const resize = () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.fov = innerWidth < innerHeight ? 58 : 42;
      this.camera.updateProjectionMatrix();
      handler(innerWidth, innerHeight);
    };
    window.addEventListener('resize', resize);
    resize();
  }

  start(): void {
    let last = 0;
    let time = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      time += dt;
      for (const update of this.updaters) update(dt, time);
      this.camera.updateMatrixWorld();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  project(world: Vector3, margin = 0): { x: number; y: number } | null {
    const p = this.projected.copy(world).project(this.camera);
    const x = ((p.x + 1) / 2) * innerWidth;
    const y = ((1 - p.y) / 2) * innerHeight;
    return Math.abs(p.z) > 1 || x < margin || y < margin || x > innerWidth - margin || y > innerHeight - margin ? null : { x, y };
  }

  async capture(): Promise<Blob> {
    return new Blob([], { type: 'image/jpeg' });
  }
}
