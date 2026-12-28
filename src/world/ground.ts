import { Box3, BufferAttribute, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, Group, Matrix4, Mesh, ShaderMaterial, Vector3, type Camera, type DataArrayTexture } from 'three';
import type { Land } from './land';
import { airChunk, light, litChunk, outputChunk, panoChunk, shadowChunk } from './light';
import { shoreChunk } from './ocean';
import { WORLD_HALF } from './layout';

const CHUNK = 64;
const COUNT = (WORLD_HALF * 2) / CHUNK;
/** 단계마다 격자의 간격(m)과 그 단계를 쓰는 가장 먼 거리 */
const LEVELS = [
  { step: 1, reach: 40 },
  { step: 2, reach: 120 },
  { step: 4, reach: 290 },
  { step: 8, reach: Infinity },
];

export const groundUniforms = {
  uGroundColor: { value: null as DataArrayTexture | null },
  uGroundNormal: { value: null as DataArrayTexture | null },
};

/** 배열 텍스처에서 땅의 색과 결을 읽는다. 가까이에서는 촘촘한 무늬, 멀리서는 넓은 무늬를 써서 반복이 보이지 않게 한다. */
export const groundChunk = /* glsl */ `
uniform highp sampler2DArray uGroundColor, uGroundNormal;
uniform sampler2D uNoise;
void groundLayer(float layer, vec2 p, vec2 dx, vec2 dy, float far, out vec3 color, out vec3 bump) {
  // 바위의 금은 더 넓게 편다.
  float scale = layer == 3.0 ? 0.55 : 1.0;
  p *= scale; dx *= scale; dy *= scale;
  // 아주 멀리서는 흐린 단계를 읽어서 반복 무늬를 지운다.
  float wideScale = 0.071 * (1.0 + 7.0 * smoothstep(60.0, 260.0, length(dx) * 700.0));
  vec3 wide = textureGrad(uGroundColor, vec3(mat2(0.8, 0.6, -0.6, 0.8) * p * 0.071, layer), dx * wideScale, dy * wideScale).rgb;
  if (far < 1.0) {
    vec3 fine = textureGrad(uGroundColor, vec3(p * 0.42, layer), dx * 0.42, dy * 0.42).rgb;
    bump = textureGrad(uGroundNormal, vec3(p * 0.42, layer), dx * 0.42, dy * 0.42).rgb;
    color = mix(fine * mix(vec3(1.0), wide / max(dot(wide, vec3(0.333)), 0.02), 0.25), wide, far * 0.9 + 0.1);
    bump = vec3((bump.xy * 2.0 - 1.0) * (1.0 - far), bump.z);
  } else {
    color = wide;
    bump = vec3(0.0, 0.0, 0.5);
  }
}`;

/** 지형. 64 m 조각을 거리에 따라 네 가지 촘촘함으로 나누어 그린다. */
export class Ground {
  readonly group = new Group();
  private readonly levels: { mesh: Mesh; chunks: InstancedBufferAttribute }[];
  private readonly boxes: Box3[] = [];
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly point = new Vector3();

  constructor(land: Land, private readonly detail: number, shadows: boolean) {
    const material = createGroundMaterial(land, shadows);
    this.levels = LEVELS.map(({ step }) => {
      const geometry = gridGeometry(CHUNK / step, step);
      const chunks = new InstancedBufferAttribute(new Float32Array(COUNT * COUNT * 2), 2);
      geometry.setAttribute('chunk', chunks);
      geometry.instanceCount = 0;
      const mesh = new Mesh(geometry, material);
      mesh.name = `ground-${step}`;
      mesh.frustumCulled = false;
      mesh.renderOrder = 20;
      this.group.add(mesh);
      return { mesh, chunks };
    });
    for (let cz = 0; cz < COUNT; cz++) {
      for (let cx = 0; cx < COUNT; cx++) {
        let low = Infinity;
        let high = -Infinity;
        for (let z = 0; z <= CHUNK; z++) {
          for (let x = 0; x <= CHUNK; x++) {
            const h = land.heights[Math.min(1023, cz * CHUNK + z) * 1024 + Math.min(1023, cx * CHUNK + x)];
            low = Math.min(low, h);
            high = Math.max(high, h);
          }
        }
        const x = cx * CHUNK - WORLD_HALF;
        const z = cz * CHUNK - WORLD_HALF;
        // 깊은 바다 밑은 물빛에 가려 보이지 않는다.
        if (high > -4.5) this.boxes.push(new Box3(new Vector3(x, low - 1, z), new Vector3(x + CHUNK, high, z + CHUNK)));
      }
    }
  }

  update(camera: Camera, eye: Vector3): void {
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const counts = LEVELS.map(() => 0);
    for (const box of this.boxes) {
      if (!this.frustum.intersectsBox(box)) continue;
      const distance = box.clampPoint(eye, this.point).distanceTo(eye) / this.detail;
      let level = LEVELS.findIndex((l) => distance < l.reach);
      if (level < 0) level = LEVELS.length - 1;
      this.levels[level].chunks.setXY(counts[level]++, box.min.x, box.min.z);
    }
    this.levels.forEach(({ mesh, chunks }, i) => {
      (mesh.geometry as InstancedBufferGeometry).instanceCount = counts[i];
      mesh.visible = counts[i] > 0;
      chunks.clearUpdateRanges();
      chunks.addUpdateRange(0, counts[i] * 2);
      chunks.needsUpdate = true;
    });
  }
}

/** 이웃 조각과의 틈을 가리려고 테두리를 아래로 접은 격자 */
function gridGeometry(cells: number, step: number): InstancedBufferGeometry {
  const side = cells + 3;
  const positions = new Float32Array(side * side * 3);
  for (let z = 0; z < side; z++) {
    for (let x = 0; x < side; x++) {
      const skirt = x === 0 || z === 0 || x === side - 1 || z === side - 1;
      positions.set([clampTo(x - 1, cells) * step, skirt ? 1 : 0, clampTo(z - 1, cells) * step], (z * side + x) * 3);
    }
  }
  const index: number[] = [];
  for (let z = 0; z < side - 1; z++) {
    for (let x = 0; x < side - 1; x++) {
      const corner = (x === 0 || x === side - 2) && (z === 0 || z === side - 2);
      if (corner) continue;
      const a = z * side + x;
      index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  return geometry;
}

const clampTo = (v: number, max: number): number => Math.max(0, Math.min(max, v));

function createGroundMaterial(land: Land, shadows: boolean): ShaderMaterial {
  return new ShaderMaterial({
    defines: shadows ? { USE_DYNAMIC_SHADOW: '' } : {},
    uniforms: {
      ...light,
      ...groundUniforms,
      uHeights: { value: land.heightTexture },
      uMasks: { value: land.maskTexture },
    },
    vertexShader: /* glsl */ `
attribute vec2 chunk;
uniform highp sampler2D uHeights;
varying vec3 vAt, vAir;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  vec2 xz = position.xz + chunk;
  float h = texelFetch(uHeights, ivec2(clamp(xz + 512.0, 0.0, 1023.0)), 0).r;
  vAt = vec3(xz.x, h, xz.y);
  vec4 clip = projectionMatrix * viewMatrix * vec4(vAt - vec3(0.0, position.y * (1.5 + 0.01 * distance(vAt, cameraPosition)), 0.0), 1.0);
  vFog = airAmount(cameraPosition, vAt);
  vAir = airColor(vAt - cameraPosition);
  gl_Position = clip;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uLand, uMasks;
uniform float uTime, uFrost, uSunAngle;
varying vec3 vAt, vAir;
varying float vFog;
${panoChunk}
${litChunk}
${shadowChunk}
${groundChunk}
${shoreChunk}
void main() {
  vec2 uv = worldUv(vAt.xz);
  vec4 land = texture2D(uLand, uv);
  vec3 N = vec3(land.x, 0.0, land.y);
  N.y = sqrt(max(1.0 - dot(N.xz, N.xz), 0.01));
  vec3 toEye = cameraPosition - vAt;
  float dist = length(toEye);
  vec3 V = toEye / dist;

  vec3 masks = texture2D(uMasks, uv).rgb;
  float forest = texture2D(uExtra, uv).g;
  vec4 broad = texture2D(uNoise, vAt.xz * 0.0113);
  vec4 patchy = texture2D(uNoise, vAt.xz * 0.061 + 0.37);
  // 경계가 흐릿하지 않고 얼룩지게 만난다.
  float ragged = (patchy.y - 0.5) * 0.5 + (patchy.x - 0.5) * 0.3;
  // 두 값이 함께 큰 곳은 포장된 땅(모래 + 바위)이거나 논(모래 + 눈)이다.
  float both = min(masks.r, masks.g), rice = min(masks.r, masks.b);
  float paved = smoothstep(0.55, 0.75, both + ragged * 0.12);
  masks -= vec3(max(both, rice), both, rice);
  float field = smoothstep(0.45, 0.65, rice) * (1.0 - paved);
  float sand = smoothstep(0.3, 0.7, masks.r + ragged * 0.6) * (1.0 - paved);
  float rock = smoothstep(0.35, 0.65, masks.g + ragged * 0.5 + (1.0 - N.y) * 0.3) * (1.0 - paved);
  float snow = smoothstep(0.38, 0.6, masks.b + ragged * 0.7) * smoothstep(0.55, 0.75, N.y) * (1.0 - paved);
  float litter = smoothstep(0.35, 0.65, forest + ragged * 0.6);
  float w[6];
  w[5] = paved;
  w[4] = snow;
  w[3] = rock * (1.0 - snow);
  w[0] = sand * (1.0 - rock) * (1.0 - snow);
  w[2] = litter * (1.0 - sand) * (1.0 - rock) * (1.0 - snow);
  w[1] = max(1.0 - w[5] - w[4] - w[3] - w[0] - w[2], 0.0);
  int a = 0, b = 1;
  if (w[1] > w[0]) { a = 1; b = 0; }
  for (int i = 2; i < 6; i++) {
    if (w[i] > w[a]) { b = a; a = i; }
    else if (w[i] > w[b]) b = i;
  }
  vec2 p = rock > 0.5 && N.y < 0.72 ? vec2(vAt.x + vAt.z, vAt.y * 1.3) : vAt.xz;
  vec2 dx = dFdx(vAt.xz), dy = dFdy(vAt.xz);
  float far = smoothstep(16.0, 70.0, dist);
  vec3 albedo, bump;
  groundLayer(float(a), p, dx, dy, far, albedo, bump);
  float share = w[b] / max(w[a] + w[b], 1e-3);
  if (share > 0.03) {
    vec3 other, otherBump;
    groundLayer(float(b), p, dx, dy, far, other, otherBump);
    float t = smoothstep(0.32, 0.68, share + (otherBump.z - bump.z) * 0.6);
    albedo = mix(albedo, other, t);
    bump = mix(bump, otherBump, t);
  }
  albedo = mix(albedo, vec3(dot(albedo, vec3(0.4, 0.45, 0.15))) * vec3(0.98, 0.92, 0.8), w[2] * 0.7);
  // 오래된 콘크리트 포장
  albedo = mix(albedo, albedo * vec3(1.75, 1.7, 1.6), w[5]);
  albedo = mix(albedo, vec3(dot(albedo, vec3(0.3, 0.5, 0.2))) * vec3(1.06, 1.0, 0.86), w[1] * 0.35);
  albedo = mix(albedo, vec3(dot(albedo, vec3(0.34, 0.46, 0.2))) * vec3(0.8, 0.77, 0.74), w[3] * 0.72);
  albedo *= mix(vec3(1.0), vec3(1.12, 1.03, 0.9), w[0]);
  float grass = w[1] + w[2] * 0.4;
  // 넓은 얼룩: 마른 풀밭의 색이 자리마다 조금씩 다르다.
  albedo *= 0.87 + 0.27 * broad.y;
  albedo = mix(albedo, albedo * mix(vec3(1.12, 1.0, 0.82), vec3(0.78, 0.92, 0.8), smoothstep(0.35, 0.65, broad.x)), grass * 0.8);

  // 겨울 논: 칸마다 볏짚과 흙, 얇은 얼음의 양이 다르다.
  float ice = 0.0;
  if (field > 0.0) {
    vec2 q = mat2(0.99156, 0.12963, -0.12963, 0.99156) * vAt.xz / vec2(27.0, 44.0);
    vec2 cell = floor(q), e = min(fract(q), 1.0 - fract(q)) * vec2(27.0, 44.0);
    float inner = smoothstep(0.7, 1.5, min(e.x, e.y) + ragged * 0.5) * field;
    vec3 dice = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.13)), dot(cell, vec2(73.16, 52.24)))) * 43758.5453);
    float rows = 0.5 + 0.5 * sin(fract(q.x) * 27.0 * 6.2832 / 0.42 + (patchy.x - 0.5) * 2.0);
    float close = smoothstep(46.0, 10.0, dist);
    vec3 straw = mix(vec3(0.33, 0.255, 0.145), vec3(0.25, 0.18, 0.105), dice.x), soil = mix(vec3(0.105, 0.078, 0.055), vec3(0.15, 0.12, 0.09), dice.z);
    float stubble = mix(0.55, smoothstep(0.45, 0.8, rows * 0.7 + bump.z * 0.5), close);
    vec3 paddy = mix(soil, straw, stubble * (0.55 + 0.45 * dice.y)) * (0.75 + 0.5 * broad.y) * (0.8 + 0.4 * bump.z);
    // 트랙터가 지나간 자국
    paddy *= 1.0 - 0.22 * smoothstep(0.9, 0.98, sin(fract(q.x) * 27.0 * 1.05 + dice.x * 6.0));
    albedo = mix(albedo, paddy, inner);
    ice = inner * step(0.62, dice.y) * smoothstep(0.5, 0.62, broad.x * 0.6 + patchy.x * 0.45 - 0.12 * bump.z);
    albedo = mix(albedo, vec3(0.2, 0.23, 0.26), ice * 0.55);
    bump.xy *= 1.0 - 0.9 * ice;
    grass *= 1.0 - inner * 0.6;
  }

  // 파도에 젖은 모래
  float level = vAt.y + (patchy.x - 0.5) * 0.12;
  float soaked = shoreline(vAt.xz) * smoothstep(0.66, 0.34, level) * (1.0 - snow);
  float film = shoreline(vAt.xz) * smoothstep(0.1, -0.02, level - swashLevel(vAt.xz, uTime - 0.55)) * step(level, 0.7);
  albedo *= mix(1.0, 0.42, soaked);
  float rough = mix(0.95, 0.24, soaked);
  float strength = mix(mix(0.55, 1.0, w[3] + w[2] * 0.4), 0.16, max(soaked, film));
  vec3 M = normalize(N + vec3(bump.x, 0.0, bump.y) * strength);

  // 서리와 눈의 반짝임
  float frost = uFrost * grass * smoothstep(0.42, 0.72, bump.z * 0.6 + patchy.x * 0.5) * (1.0 - soaked);
  albedo = mix(albedo, vec3(0.62, 0.68, 0.78), frost * mix(0.34, 0.1, far));

  float ao = land.w * mix(1.0, 0.55 + 0.9 * bump.z, 1.0 - far);
  float seen = sunVisible(vAt.xz, 0.0, uSunAngle) * dynamicShadow(vAt, N);
  // 서 있는 풀잎은 낮은 해를 옆에서 받는다.
  float lambert = max(dot(M, uSunDir) + 0.015, 0.0) + 0.075 * grass * (1.0 - soaked) * bump.z * 2.0;
  vec3 lit = ambient(M) * min(ao, 1.0) + uSun * lambert * seen + lampLight(vAt, M, 0.15);
  vec3 color = albedo * lit;
  float spark = 0.0;
  if (dist < 26.0) {
    vec4 grain = texture2D(uNoise, vAt.xz * 1.9 + V.xz * 0.05);
    spark = smoothstep(0.8, 0.95, grain.z * 0.75 + grain.w * 0.3) * (snow + frost * 0.7) * (1.0 - dist / 26.0);
    color += (uAmbUp * 1.6 + uSun * seen * 1.4) * spark;
  }
  if (ice > 0.01) {
    float f = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 R = reflect(-V, N);
    color = mix(color, skyAt(vec3(R.x, abs(R.y), R.z), 3.5), f * ice * 0.85);
  }
  if (soaked > 0.01) {
    vec3 R = reflect(-V, normalize(mix(M, vec3(0.0, 1.0, 0.0), 0.8 * film + 0.1)));
    R.y = abs(R.y);
    float f = 0.02 + 0.98 * pow(1.0 - max(dot(M, V), 0.0), 5.0);
    // 물속에 잠긴 바닥은 번들거리지 않는다.
    float shine = soaked * mix(0.1, 0.9, film) * smoothstep(-0.05, 0.03, vAt.y - swashLevel(vAt.xz, uTime));
    color = mix(color, min(skyAt(R, mix(3.0, 1.0, film)), vec3(1.0)), f * shine);
    color += uSun * seen * min(specular(M, V, uSunDir, mix(0.36, 0.24, film)) * 2.4, 3.6) * f * shine;
  }
  color = mix(color, vAir, vFog);
  gl_FragColor = vec4(color, 1.0);
  ${outputChunk}
}`,
  });
}
