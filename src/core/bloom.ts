import { AdditiveBlending, HalfFloatType, LinearFilter, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const downShader = /* glsl */ `
uniform sampler2D uInput;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
vec3 pick(vec2 offset) {
  vec3 c = texture2D(uInput, vUv + offset * uTexel).rgb;
  float peak = max(c.r, max(c.g, c.b));
  return c * (max(peak - uThreshold, 0.0) / max(peak, 1e-4));
}
void main() {
  vec3 sum = pick(vec2(0.0)) * 4.0;
  sum += pick(vec2(-1.0)) + pick(vec2(1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0));
  gl_FragColor = vec4(min(sum / 8.0, vec3(24.0)), 1.0);
}`;

const upShader = /* glsl */ `
uniform sampler2D uInput;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 pick(vec2 offset) {
  return texture2D(uInput, vUv + offset * uTexel).rgb;
}
void main() {
  vec3 sum = pick(vec2(-2.0, 0.0)) + pick(vec2(2.0, 0.0)) + pick(vec2(0.0, -2.0)) + pick(vec2(0.0, 2.0));
  sum += (pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, -1.0))) * 2.0;
  gl_FragColor = vec4(sum / 12.0, 1.0);
}`;

/** 해에서 바깥쪽으로 밝은 부분을 늘여 빛줄기를 만든다. */
const rayShader = /* glsl */ `
uniform sampler2D uInput;
uniform vec3 uSun;
uniform float uAspect;
varying vec2 vUv;
void main() {
  vec2 step_ = (uSun.xy - vUv) / 22.0;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 uv = vUv + step_ * jitter;
  vec3 sum = vec3(0.0);
  float weight = 1.0, total = 0.0;
  for (int i = 0; i < 20; i++) {
    vec2 d = (uv - uSun.xy) * vec2(uAspect, 1.0);
    // 해 둘레의 빛만 쓴다. 가리는 것이 있으면 그 뒤로 그늘이 진다.
    // 물에 비친 빛의 길은 빼려고 해보다 아래쪽은 약하게 센다.
    sum += min(texture2D(uInput, uv).rgb, vec3(2.0)) * (1.0 - smoothstep(0.0, 0.3, length(d))) * smoothstep(-0.03, 0.01, d.y) * weight;
    total += weight;
    weight *= 0.95;
    uv += step_;
  }
  vec2 away = (vUv - uSun.xy) * vec2(uAspect, 1.0);
  gl_FragColor = vec4(sum / total * exp(-dot(away, away) * 2.6), 1.0);
}`;

const mixShader = /* glsl */ `
uniform sampler2D uInput, uBloom, uRays;
uniform float uStrength, uVignette, uAspect;
uniform vec3 uSun;
varying vec2 vUv;
void main() {
  vec3 color = texture2D(uInput, vUv).rgb;
  color += texture2D(uBloom, vUv).rgb * uStrength;
  color += texture2D(uRays, vUv).rgb * uSun.z;
  vec2 c = vUv - 0.5;
  color *= 1.0 - uVignette * smoothstep(0.12, 0.7, dot(c, c) * 1.6);
  color += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.006 * (color + 0.02);
  gl_FragColor = vec4(max(color, 0.0), 1.0);
}`;

/** WebGLRenderer.setEffects에 연결하는 블룸과 해의 빛줄기, 비네트 */
export class BloomEffect {
  readonly needsSwap = true;
  strength = 0.085;
  vignette = 0.3;
  /** 화면에서 해의 자리(0..1)와 빛줄기의 세기. world.ts가 매 프레임 바꾼다. */
  readonly sun = new Vector3(0.5, 0.5, 0);

  private readonly mips: WebGLRenderTarget[] = [];
  private readonly quad = new FullScreenQuad();
  private readonly down = this.material(downShader, { uThreshold: { value: 0 } });
  private readonly up = this.material(upShader, {});
  private readonly mix = this.material(mixShader, { uBloom: { value: null }, uRays: { value: null }, uSun: { value: this.sun }, uAspect: { value: 1 }, uStrength: { value: 0 }, uVignette: { value: 0 } });
  private readonly rays = this.material(rayShader, { uSun: { value: this.sun }, uAspect: { value: 1 } });
  private readonly rayTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });

  constructor(levels = 5) {
    this.up.blending = AdditiveBlending;
    for (let i = 0; i < levels; i++) {
      this.mips.push(new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }));
    }
  }

  private material(fragmentShader: string, uniforms: ShaderMaterial['uniforms']): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uInput: { value: null }, uTexel: { value: new Vector2() }, ...uniforms },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  }

  setSize(width: number, height: number): void {
    this.mips.forEach((mip, i) => mip.setSize(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))));
    this.rayTarget.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2));
    this.mix.uniforms.uAspect.value = this.rays.uniforms.uAspect.value = width / Math.max(1, height);
  }

  private pass(renderer: WebGLRenderer, material: ShaderMaterial, input: Texture, size: { width: number; height: number }, output: WebGLRenderTarget): void {
    material.uniforms.uInput.value = input;
    material.uniforms.uTexel.value.set(0.5 / size.width, 0.5 / size.height);
    this.quad.material = material;
    renderer.setRenderTarget(output);
    this.quad.render(renderer);
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    let input: WebGLRenderTarget = readBuffer;
    this.mips.forEach((mip, i) => {
      this.down.uniforms.uThreshold.value = i === 0 ? 1.1 : 0;
      this.pass(renderer, this.down, input.texture, mip, mip);
      input = mip;
    });
    if (this.sun.z > 0) this.pass(renderer, this.rays, this.mips[1].texture, this.rayTarget, this.rayTarget);
    for (let i = this.mips.length - 1; i > 0; i--) {
      this.pass(renderer, this.up, this.mips[i].texture, this.mips[i], this.mips[i - 1]);
    }
    this.mix.uniforms.uBloom.value = this.mips[0].texture;
    this.mix.uniforms.uRays.value = this.rayTarget.texture;
    this.mix.uniforms.uStrength.value = this.strength;
    this.mix.uniforms.uVignette.value = this.vignette;
    this.pass(renderer, this.mix, readBuffer.texture, readBuffer, writeBuffer);
    renderer.autoClear = autoClear;
  }
}
