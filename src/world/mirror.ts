import { CustomBlending, HalfFloatType, LinearFilter, PerspectiveCamera, Plane, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, type Object3D } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { REFLECT_LAYER, type Engine } from '../core/engine';
import { map } from './layout';
import { light } from './light';

/** 물에 비칠 하늘의 범위. 가운데를 이만큼 올려다보고 위아래로 이만큼 담는다(라디안). 출렁이는 물은 높이 뜬 것도 비춘다. */
const LIFT = 0.31;
const TALL = 0.86;
/** 물결에 흔들려도 옆이 비지 않도록 화면보다 넓게 담는다. */
const WIDER = 1.18;

/**
 * 밤바다에 길게 비치는 불빛. REFLECT_LAYER에 있는 것만 물 아래에서 올려다본 모습으로 작게 그리고, 위아래로 늘여서 흐린다.
 * ocean.ts와 ground.ts의 셰이더가 mirrorChunk로 읽는다. 비출 것이 없는 낮에는 아무것도 그리지 않는다.
 */
export class Mirror {
  private readonly camera = new PerspectiveCamera();
  private readonly target: WebGLRenderTarget;
  private readonly blurred: WebGLRenderTarget;
  private readonly quad: FullScreenQuad;
  private readonly blur: ShaderMaterial;
  private readonly plane = new Plane();
  private readonly clip = new Vector4();
  private readonly q = new Vector4();
  private readonly normal = new Vector3();
  private readonly ahead = new Vector3();
  private frame = 0;
  /** 물에 비칠 수 있는 물체들. 가끔 다시 찾는다. */
  private shining: Object3D[] = [];

  constructor(private readonly engine: Engine) {
    const options = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter };
    this.target = new WebGLRenderTarget(4, 4, options);
    this.blurred = new WebGLRenderTarget(4, 4, { ...options, depthBuffer: false });
    this.camera.layers.set(REFLECT_LAYER);
    this.blur = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { uInput: { value: this.target.texture }, uStep: { value: 0 } },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
      // 물결은 불빛을 위아래로 길게 늘인다. 가운데가 밝고 멀어질수록 천천히 옅어진다.
      fragmentShader: /* glsl */ `
uniform sampler2D uInput;
uniform float uStep;
varying vec2 vUv;
void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -9; i <= 9; i++) {
    float k = float(i) / 9.0;
    float w = exp(-k * k * 3.2);
    vec2 uv = vUv + vec2(0.0, k * uStep);
    sum += min(texture2D(uInput, uv), vec4(12.0)) * w;
    total += w;
  }
  gl_FragColor = sum / total;
}`,
    });
    this.quad = new FullScreenQuad(this.blur);
    light.uMirror.value = this.target.texture;
    light.uMirrorSoft.value = this.blurred.texture;
    light.uMirrorReach.value = map.bridge?.x ?? 330;
    engine.onResize((width, height) => {
      const half = Math.min(1.15, Math.atan((Math.tan((engine.camera.fov * Math.PI) / 360) * width) / height) * WIDER);
      this.camera.aspect = Math.tan(half) / Math.tan(TALL / 2);
      this.camera.fov = (TALL * 180) / Math.PI;
      const h = engine.quality.mirror;
      const w = Math.min(1024, Math.round(h * this.camera.aspect));
      this.target.setSize(w, h);
      this.blurred.setSize(w, h >> 1);
    });
  }

  /** 월드의 모든 것을 제자리에 옮긴 다음, 화면을 그리기 전에 부른다. */
  update(): void {
    const { engine, frame } = this;
    this.frame++;
    if (frame % 40 === 0) this.find(engine.scene);
    // 낮에는 해를 가리는 다리의 그림자만 있으면 되고, 그것도 해가 낮을 때뿐이다.
    const on = light.uSunAngle.value < 0.16 && this.shining.some(shown);
    light.uMirrorOn.value = on ? 1 : 0;
    const every = engine.quality.mirrorEvery * (engine.strained ? 2 : 1);
    if (!on || (frame % every !== 0 && frame > 2)) return;
    this.aim();
    this.draw();
  }

  /** 작은 그림에 그릴 때 쓰는 셰이더를 미리 준비한다. 드론쇼가 시작될 때 끊기지 않는다. */
  warm(): void {
    this.aim();
    this.draw();
  }

  private find(root: Object3D): void {
    this.shining = [];
    root.traverse((node) => {
      if (node.layers.isEnabled(REFLECT_LAYER) && ('isMesh' in node || 'isPoints' in node || 'isLine' in node)) this.shining.push(node);
    });
  }

  /** 물 아래의 거울 자리에서 화면이 향한 쪽의 하늘을 올려다보는 카메라. 수면 아래는 비스듬한 절단면으로 잘라 낸다. */
  private aim(): void {
    const { camera, plane, clip, q, ahead } = this;
    const eye = this.engine.camera;
    eye.updateMatrixWorld();
    eye.getWorldDirection(ahead).setY(0);
    if (ahead.lengthSq() < 1e-4) ahead.set(1, 0, 0);
    ahead.normalize().multiplyScalar(Math.cos(LIFT)).setY(Math.sin(LIFT));
    camera.position.setFromMatrixPosition(eye.matrixWorld);
    camera.position.y = -Math.max(0.3, camera.position.y);
    camera.lookAt(ahead.add(camera.position));
    camera.near = eye.near;
    camera.far = eye.far;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    light.uMirrorMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    plane.setFromNormalAndCoplanarPoint(this.normal.set(0, 1, 0), ahead.set(0, 0.05, 0));
    plane.applyMatrix4(camera.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = camera.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1;
    p[14] = clip.w;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  private draw(): void {
    const { engine, target, blurred } = this;
    const { renderer, scene } = engine;
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    const alpha = renderer.getClearAlpha();
    renderer.setClearAlpha(0);
    renderer.autoClear = true;
    // 점의 크기는 작은 그림의 높이에 맞춘다.
    engine.pointHeight = (target.height * Math.tan((engine.camera.fov * Math.PI) / 360)) / Math.tan(TALL / 2);
    renderer.setRenderTarget(target);
    renderer.render(scene, this.camera);
    engine.pointHeight = null;
    this.blur.uniforms.uStep.value = 0.1;
    renderer.setRenderTarget(blurred);
    this.quad.render(renderer);
    renderer.setRenderTarget(before);
    renderer.setClearAlpha(alpha);
    renderer.autoClear = autoClear;
  }
}

/** 물에 비칠 때 뒤의 하늘을 가리지 않는 빛. 그리는 쪽에서 재질에 펼쳐 쓴다. */
export const glowBlending = { blending: CustomBlending, blendSrc: 204, blendDst: 201, blendSrcAlpha: 200, blendDstAlpha: 201 } as const;

function shown(node: Object3D): boolean {
  for (let up: Object3D | null = node; up; up = up.parent) if (!up.visible) return false;
  return true;
}
