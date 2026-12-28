import { Box3, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, Vector3 } from 'three';
import { ledChunk, pixelScale } from './bridge-lights';
import { airChunk, light, litChunk, outputChunk, panoChunk } from './light';

/**
 * 행어와 난간처럼 가늘고 긴 것. 원기둥을 눈을 향한 띠 하나로 그리고, 화소보다 가늘면 폭은 그대로 두고 옅게 한다.
 * 그래서 수백 미터 밖에서도 끊기거나 반짝거리지 않는다.
 */
export class BridgeLines {
  private readonly from: number[] = [];
  private readonly to: number[] = [];
  private readonly look: number[] = [];

  /** appear보다 멀 때만 보인다(가까이에서는 진짜 모델이 보인다). 0이면 늘 보인다. glow는 밤에 비치는 정도이다. */
  add(a: Vector3, b: Vector3, radius: number, glow: number, appear = 0): void {
    this.from.push(a.x, a.y, a.z, radius);
    this.to.push(b.x, b.y, b.z);
    this.look.push(glow, appear);
  }

  build(): Mesh {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    geometry.setIndex([0, 2, 1, 0, 3, 2]);
    geometry.setAttribute('from', new InstancedBufferAttribute(new Float32Array(this.from), 4));
    geometry.setAttribute('to', new InstancedBufferAttribute(new Float32Array(this.to), 3));
    geometry.setAttribute('look', new InstancedBufferAttribute(new Float32Array(this.look), 2));
    geometry.instanceCount = this.look.length / 2;
    const scale = { value: 600 };
    const mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        name: 'bridge-lines',
        transparent: true,
        depthWrite: false,
        uniforms: { ...light, uScale: scale },
        vertexShader: /* glsl */ `
attribute vec4 from;
attribute vec3 to;
attribute vec2 look;
uniform float uScale;
varying vec3 vSide, vFront, vAir;
varying vec4 vInfo;
${panoChunk}
${airChunk}
void main() {
  vec3 at = mix(from.xyz, to, position.x), along = normalize(to - from.xyz), eye = cameraPosition - at;
  float dist = length(eye), pixel = dist / uScale;
  vec3 side = normalize(cross(along, eye));
  float width = max(from.w, pixel * 0.62);
  at += side * position.y * width;
  vSide = side * position.y;
  vFront = normalize(cross(side, along));
  float alpha = from.w / width;
  if (look.y > 0.0) alpha *= smoothstep(look.y * 0.8, look.y, dist);
  vInfo = vec4(alpha, look.x, at.z, airAmount(cameraPosition, at));
  vAir = airColor(at - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  if (alpha < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
        fragmentShader: /* glsl */ `
uniform float uTime, uNight, uShow, uGala;
varying vec3 vSide, vFront, vAir;
varying vec4 vInfo;
${panoChunk}
${litChunk}
${ledChunk}
void main() {
  float r = dot(vSide, vSide);
  vec3 N = normalize(vSide + vFront * sqrt(max(1.0 - r, 0.0)));
  vec3 albedo = vec3(0.62, 0.65, 0.68);
  vec3 color = albedo * (ambient(N) + uSun * max(dot(N, uSunDir), 0.0) * smoothstep(-0.02, 0.02, uSunDir.y));
  color += ledColor(vInfo.z, uTime, uShow, uGala) * ledPower(uNight, uShow, uGala) * vInfo.y;
  color = mix(color, vAir, vInfo.w);
  gl_FragColor = vec4(color, vInfo.x);
  ${outputChunk}
}`,
      }),
    );
    const p = new Vector3();
    const box = new Box3();
    for (const [list, size] of [[this.from, 4], [this.to, 3]] as const) for (let i = 0; i < list.length; i += size) box.expandByPoint(p.set(list[i], list[i + 1], list[i + 2]));
    geometry.boundingSphere = box.getBoundingSphere(new Sphere());
    mesh.name = 'bridge-lines';
    mesh.renderOrder = 61;
    mesh.onBeforeRender = (renderer, _scene, camera) => {
      scale.value = pixelScale(renderer, camera);
    };
    return mesh;
  }
}
