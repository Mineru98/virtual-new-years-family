import { CustomToneMapping, HalfFloatType, PerspectiveCamera, Scene, UnsignedByteType, Vector3, WebGLRenderer } from 'three';
import { BloomEffect } from './bloom';
import './tonemap';
import type { Quality } from './quality';

export type Updater = (dt: number, time: number) => void;

/** 움직이는 물체를 두는 층. 그림자 지도에는 이 층의 물체만 그린다. */
export const MOVING_LAYER = 1;

/** 밤에 물에 비치는 것을 두는 층. 다리와 도시의 불빛, 드론, 불꽃처럼 스스로 빛나는 것과 그 가벼운 모습만 켠다. */
export const REFLECT_LAYER = 3;

const SAMPLE_FRAMES = 45;
const SLOW_FRAME_MS = 20.5;
const FAST_FRAME_MS = 17.2;
const RAISE_COOLDOWN_S = 14;
/** 올리자마자 다시 느려지면 다음에는 더 오래 기다린다. 해상도가 오르내리며 화면이 일렁이지 않는다. */
const LONGEST_COOLDOWN_S = 240;
const THROTTLE_LOCK_S = 40;
/** 사진은 화면보다 선명하게 찍는다. 큰 화면에서는 메모리를 너무 많이 쓰지 않도록 화소 수를 제한한다. */
const PHOTO_RATIO = 3;
const PHOTO_PIXELS = 3.2e6;

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.15, 7000);
  /** HDR 단계에서만 있다. */
  readonly bloom: BloomEffect | null;

  /** 화면이 아닌 작은 그림에 그리는 동안의 높이(화소). 점의 크기가 그 그림에 맞게 바뀐다. */
  pointHeight: number | null = null;

  /** 해상도를 가장 낮춰도 느린 상태. 자주 하지 않아도 되는 일은 더 드물게 한다. */
  strained = false;

  private readonly projected = new Vector3();
  private readonly updaters = new Set<Updater>();
  private readonly resizers = new Set<(width: number, height: number) => void>();
  private pixelRatio: number;
  private last = 0;
  private time = 0;
  private frames = 0;
  private frameSum = 0;
  private lastDrop = -Infinity;
  private lastRaise = -Infinity;
  private cooldown = RAISE_COOLDOWN_S;
  private slowAverage: number | null = null;
  private wastedDrops = 0;
  private ratioBeforeDrops: number;
  private lockedUntil = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly quality: Quality,
  ) {
    this.pixelRatio = quality.maxPixelRatio;
    this.ratioBeforeDrops = this.pixelRatio;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: quality.antialias,
      powerPreference: 'high-performance',
      outputBufferType: quality.hdr ? HalfFloatType : UnsignedByteType,
    });
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.bloom = quality.hdr ? new BloomEffect() : null;
    if (this.bloom) this.renderer.setEffects([this.bloom]);
    this.camera.layers.enable(MOVING_LAYER);
    this.resize();
    new ResizeObserver(() => {
      this.resize();
      this.last = 0;
    }).observe(canvas);
  }

  /** 매 프레임 실행할 함수를 등록하고, 해제하는 함수를 돌려준다. */
  onUpdate(update: Updater): () => void {
    this.updaters.add(update);
    return () => this.updaters.delete(update);
  }

  onResize(handler: (width: number, height: number) => void): void {
    this.resizers.add(handler);
    handler(this.canvas.clientWidth, this.canvas.clientHeight);
  }

  start(): void {
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }

  /** 거리 1에서 높이 1인 물체가 차지하는 픽셀 수. 점 입자의 크기를 정할 때 사용한다. */
  get pointScale(): number {
    return (this.pointHeight ?? this.canvas.clientHeight * this.pixelRatio) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }

  /** 화면에서 area에 들어오는 부분을 사진으로 만든다. */
  capture(area: DOMRect): Promise<Blob> {
    const { clientWidth, clientHeight } = this.canvas;
    const before = this.pixelRatio;
    this.setPixelRatio(Math.max(before, Math.min(PHOTO_RATIO, Math.sqrt(PHOTO_PIXELS / (clientWidth * clientHeight)))));
    this.renderer.render(this.scene, this.camera);
    // 그린 직후에 옮겨야 내용이 남아 있다.
    const scale = this.canvas.width / clientWidth;
    const photo = document.createElement('canvas');
    photo.width = Math.round(area.width * scale);
    photo.height = Math.round(area.height * scale);
    photo.getContext('2d')?.drawImage(this.canvas, -area.left * scale, -area.top * scale);
    this.setPixelRatio(before);
    // 사진 때문에 늦어진 프레임은 화질 조절에 넣지 않는다.
    this.last = 0;
    return new Promise((resolve, reject) => {
      photo.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('사진을 만들지 못했습니다'))), 'image/jpeg', 0.92);
    });
  }

  /** 월드 좌표를 화면 픽셀로 바꾼다. 화면 밖이거나 카메라 뒤이면 null을 돌려준다. */
  project(world: Vector3, margin = 0): { x: number; y: number } | null {
    const p = this.projected.copy(world).project(this.camera);
    if (p.z > 1 || p.z < -1) return null;
    const x = ((p.x + 1) / 2) * this.canvas.clientWidth;
    const y = ((1 - p.y) / 2) * this.canvas.clientHeight;
    const outside = x < margin || y < margin || x > this.canvas.clientWidth - margin || y > this.canvas.clientHeight - margin;
    return outside ? null : { x, y };
  }

  private resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 58 : 42;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    for (const handler of this.resizers) handler(width, height);
  }

  private tick(now: number): void {
    const elapsed = this.last === 0 ? 16 : now - this.last;
    if (elapsed < this.quality.frameGap) return;
    this.last = now;
    const dt = Math.max(0, Math.min(elapsed / 1000, 0.05));
    this.time += dt;
    // 해상도를 바꾸면 화면이 지워지므로 그리기 전에 바꾼다.
    this.adapt(elapsed);
    for (const update of this.updaters) update(dt, this.time);
    this.renderer.render(this.scene, this.camera);
  }

  /** 프레임 시간의 평균을 보고 해상도 배율을 조절한다. */
  private adapt(elapsed: number): void {
    if (elapsed > 250) return;
    this.frameSum += elapsed;
    if (++this.frames < SAMPLE_FRAMES) return;
    const average = this.frameSum / this.frames;
    this.frames = 0;
    this.frameSum = 0;
    if (this.time < this.lockedUntil) return;
    const { minPixelRatio, maxPixelRatio } = this.quality;
    this.strained = average > (this.strained ? FAST_FRAME_MS : SLOW_FRAME_MS * 1.25) && this.pixelRatio <= minPixelRatio;
    if (average > SLOW_FRAME_MS) {
      if (this.time - this.lastRaise < 6) this.cooldown = Math.min(this.cooldown * 2, LONGEST_COOLDOWN_S);
      const helped = this.slowAverage === null || average < this.slowAverage * 0.94;
      this.wastedDrops = helped ? 0 : this.wastedDrops + 1;
      if (this.wastedDrops >= 2) {
        // 저전력 모드처럼 주사율이 제한된 상태이므로 해상도를 되돌리고 한동안 그대로 둔다.
        this.setPixelRatio(this.ratioBeforeDrops);
        this.lockedUntil = this.time + THROTTLE_LOCK_S;
        this.slowAverage = null;
        this.wastedDrops = 0;
        return;
      }
      if (this.slowAverage === null) this.ratioBeforeDrops = this.pixelRatio;
      this.slowAverage = average;
      this.lastDrop = this.time;
      this.setPixelRatio(Math.max(minPixelRatio, this.pixelRatio * 0.88));
      return;
    }
    this.slowAverage = null;
    this.wastedDrops = 0;
    if (average < FAST_FRAME_MS && this.pixelRatio < maxPixelRatio && this.time - this.lastDrop > this.cooldown) {
      this.lastRaise = this.time;
      this.setPixelRatio(Math.min(maxPixelRatio, this.pixelRatio * 1.06));
    }
  }

  private setPixelRatio(ratio: number): void {
    if (ratio === this.pixelRatio) return;
    this.pixelRatio = ratio;
    this.resize();
  }
}
