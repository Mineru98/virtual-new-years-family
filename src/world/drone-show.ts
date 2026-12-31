import { BufferAttribute, BufferGeometry, DataTexture, FloatType, Matrix3, NearestFilter, Points, RGBAFormat, ShaderMaterial, UnsignedByteType, Vector3 } from 'three';
import { REFLECT_LAYER, type Engine } from '../core/engine';
import { Pen, type Dot } from './drone-pen';
import { gala, GALA_LIT, MOVE, program, type Formation } from './drone-shapes';
import { map } from './layout';
import type { SkyClock } from './api';
import { airChunk, light, outputChunk, panoChunk } from './light';
import { glowBlending } from './mirror';
import { showSeconds } from './timeline';

/**
 * 바다 위의 드론쇼. 모든 것이 하늘의 시간 하나로 정해지므로 여러 화면에서 저절로 똑같이 보인다.
 * 그림마다 드론의 자리와 색을 텍스처 한 줄에 적어 두고, 셰이더가 앞뒤 두 줄을 섞어서 한 번에 그린다.
 */
export class DroneShow {
  readonly points: Points;
  private readonly material: ShaderMaterial;
  private readonly count: number;
  /** 드론의 불빛. 시간을 멈추면 1초 안에 꺼진다. */
  private power = 0;
  private readonly usual: Score;
  /** 새해 카운트다운 행사의 그림. 행사가 다가오면 화면이 멈칫하지 않게 조금씩 준비한다. */
  private readonly feast: { work: Generator<void, Score> | null; score: Score | null } = { work: null, score: null };

  constructor(engine: Engine) {
    const count = (this.count = engine.quality.drones);
    this.usual = finish(arrange(program, count));
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) seeds.set([i + 0.5, (i * 0.754877) % 1, (i * 0.569840) % 1], i * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(seeds, 3));
    const { spots, stage } = map;
    const front = new Vector3(spots.view.x - stage.x, 0, spots.view.z - stage.z).normalize();
    const right = new Vector3(front.z, 0, -front.x);
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...glowBlending,
      uniforms: {
        ...light,
        uSpots: { value: this.usual.spots },
        uColors: { value: this.usual.colors },
        uFrame: { value: new Matrix3().set(right.x, 0, front.x, right.y, 1, front.y, right.z, 0, front.z) },
        uCenter: { value: new Vector3(stage.x, stage.y, stage.z) },
        uSize: { value: stage.width / 116 },
        uRows: { value: new Vector3() },
        uMoves: { value: new Vector3() },
        uFrom: { value: new Vector3() },
        uTo: { value: new Vector3() },
        uScale: { value: 1 },
        uLeast: { value: 2 },
        uPower: { value: 0 },
      },
      vertexShader: vertexShader,
      fragmentShader: /* glsl */ `
varying vec3 vLight;
varying float vCore;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  if (d > 1.0) discard;
  float core = smoothstep(vCore + 0.16, vCore - 0.12, d);
  float halo = (1.0 - d) * (1.0 - d);
  gl_FragColor = vec4(vLight * (core + halo * 0.13) + core * core * dot(vLight, vec3(0.05)), 1.0);
  ${outputChunk}
}`,
    });
    this.points = new Points(geometry, this.material);
    this.points.name = 'drones';
    this.points.frustumCulled = false;
    this.points.renderOrder = 73;
    this.points.layers.enable(REFLECT_LAYER);
    this.points.onBeforeRender = () => {
      this.material.uniforms.uScale.value = engine.pointScale;
      this.material.uniforms.uLeast.value = engine.pointHeight === null ? 3.4 * Math.max(1, engine.renderer.getPixelRatio()) : 2.2;
    };
  }

  /** 하늘의 시간에 맞는 그림을 고른다. 쇼를 하지 않거나 시간이 흐르지 않으면 드론은 하늘에 남지 않는다. */
  update({ value, running, gala: feast }: SkyClock, dt: number): void {
    if (feast !== null) {
      this.celebrate(feast, dt);
      return;
    }
    const s = showSeconds(value);
    this.power = s === null ? Number(running) : Math.max(0, Math.min(1, this.power + (running ? dt : -dt) * 1.2));
    this.points.visible = s !== null && this.power > 0;
    if (s === null || this.power === 0) return;
    this.draw(program, this.usual, s, s);
  }

  /** 행사의 그림을 준비한다. 한 번에 몇 ms씩만 일한다. 다 되었으면 true이다. */
  prepareGala(budget = 7): boolean {
    const { feast } = this;
    if (feast.score) return true;
    feast.work ??= arrange(gala, this.count);
    const until = performance.now() + budget;
    do {
      const step = feast.work.next();
      if (step.done) feast.score = step.value;
    } while (!feast.score && performance.now() < until);
    return feast.score !== null;
  }

  private celebrate(now: number, dt: number): void {
    const lit = this.prepareGala() && now > GALA_LIT[0] && now < GALA_LIT[1];
    this.power = Math.max(0, Math.min(1, this.power + (lit ? dt : -dt) * 0.6));
    const { score } = this.feast;
    this.points.visible = score !== null && this.power > 0;
    // 반짝임에 쓰는 시간은 음수가 되지 않게 옮긴다.
    if (score && this.power > 0) this.draw(gala, score, now, now + 500);
  }

  private draw(program: readonly Formation[], { spots, colors }: Score, s: number, twinkle: number): void {
    let to = program.length - 1;
    while (to > 0 && program[to].at > s) to--;
    const from = Math.max(0, to - 1);
    const a = program[from];
    const b = program[to];
    const { uSpots, uColors, uRows, uMoves, uFrom, uTo, uPower } = this.material.uniforms;
    uSpots.value = spots;
    uColors.value = colors;
    uPower.value = this.power;
    uRows.value.set(from, to, Math.min(1, (s - b.at) / b.travel));
    uMoves.value.set(MOVE[a.move], MOVE[b.move], twinkle);
    uFrom.value.set(s - a.at, a.power ?? 0, a.solid ?? 0);
    uTo.value.set(s - b.at, b.power ?? 0, b.solid ?? 0);
  }

  get drones(): number {
    return this.count;
  }
}

/** 한 편의 쇼를 적어 둔 텍스처. 가로가 드론, 세로가 그림이다. */
interface Score {
  spots: DataTexture;
  colors: DataTexture;
}

function texture(data: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, width: number, rows: number, type: typeof FloatType | typeof UnsignedByteType): DataTexture {
  const map_ = new DataTexture(data, width, rows, RGBAFormat, type);
  Object.assign(map_, { minFilter: NearestFilter, magFilter: NearestFilter });
  map_.needsUpdate = true;
  return map_;
}

/** 나누어 하던 일을 끝까지 한다. */
function finish<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

const DENSEST = 0.6;
const LOOSEST = 4;

/** 드론의 수를 넘지 않으면서 거의 다 쓰는 촘촘한 그림 */
function sketch({ draw }: Formation, count: number): Dot[] {
  let low = DENSEST;
  let high = LOOSEST;
  let loose = 1;
  let best: Dot[] = [];
  let last: Dot[] = [];
  for (let i = 0; i < 7; i++) {
    const pen = new Pen(loose);
    draw(pen);
    last = pen.dots;
    if (last.length <= count) {
      best = last;
      high = loose;
      if (last.length > count * 0.97 || loose === DENSEST) break;
    } else low = loose;
    // 점의 수는 간격이 넓어질수록 줄어든다. 선은 1제곱, 면은 2제곱에 반비례한다.
    const guess = loose * (last.length / (count * 0.985)) ** 0.7;
    loose = guess <= DENSEST && low === DENSEST ? DENSEST : guess > low && guess < high ? guess : (low + high) / 2;
  }
  if (best.length > 0) return best;
  // 드론이 적은 단계에서는 가장 성긴 그림도 넘칠 수 있다. 그때는 고르게 솎아 낸다.
  const { length } = last;
  return last.filter((_, i) => i === 0 || Math.floor((i * count) / length) !== Math.floor(((i - 1) * count) / length)).slice(0, count);
}

/** 그림마다 드론의 자리를 정한다. 앞의 그림에서 가까이 있던 드론끼리 가까운 자리로 가게 해서 길이 엉키지 않는다. 그림 하나를 마칠 때마다 쉰다. */
function* arrange(program: readonly Formation[], count: number): Generator<void, Score> {
  const rows = program.length;
  const positions = new Float32Array(count * rows * 4);
  const colors = new Uint8Array(count * rows * 4);
  const pairs = new Pairs(count);
  for (const [row, formation] of program.entries()) {
    const dots = sketch(formation, count);
    // 남는 드론은 불을 끄고 다른 드론 곁에 머문다.
    const lit = dots.length;
    for (let i = lit; i < count; i++) dots.push({ ...dots[(i * 7) % lit], z: dots[(i * 7) % lit].z - 1.4, color: 0, q: 0 });
    pairs.next(dots, row > 0);
    for (let k = 0; k < count; k++) {
      const { x, y, z, m, color, q } = dots[pairs.dots[k]];
      const at = (row * count + pairs.drones[k]) * 4;
      positions[at] = x;
      positions[at + 1] = y;
      positions[at + 2] = z;
      positions[at + 3] = m;
      colors[at] = color >> 16;
      colors[at + 1] = color >> 8;
      colors[at + 2] = color;
      colors[at + 3] = Math.round(q * 255);
    }
    yield;
  }
  return { spots: texture(positions, count, rows, FloatType), colors: texture(colors, count, rows, UnsignedByteType) };
}

/** 앞 그림의 드론과 다음 그림의 점을 짝짓는다. 두 무리를 같은 방향으로 반씩 나누어 가면 가까운 것끼리 만난다. */
class Pairs {
  /** drones[k]번 드론이 dots[k]번 점으로 간다. */
  readonly drones: Uint16Array;
  readonly dots: Uint16Array;
  /** 축마다 드론이 지금 있는 자리와 다음 점의 자리 */
  private readonly from: Float32Array[];
  private readonly to: Float32Array[];

  constructor(private readonly count: number) {
    this.drones = Uint16Array.from({ length: count }, (_, i) => i);
    this.dots = Uint16Array.from({ length: count }, (_, i) => i);
    this.from = [0, 1, 2].map(() => new Float32Array(count));
    this.to = [0, 1, 2].map(() => new Float32Array(count));
  }

  next(dots: readonly Dot[], paired: boolean): void {
    const { count, from, to } = this;
    dots.forEach(({ x, y, z }, i) => [to[0][i], to[1][i], to[2][i]] = [x, y, z]);
    if (paired) this.split(0, count, 0);
    for (let k = 0; k < count; k++) for (let axis = 0; axis < 3; axis++) from[axis][this.drones[k]] = to[axis][this.dots[k]];
  }

  private split(start: number, end: number, depth: number): void {
    if (end - start <= 1) return;
    const axis = depth > 7 && depth % 3 === 0 ? 2 : this.spread(0, start, end) >= this.spread(1, start, end) ? 0 : 1;
    const middle = (start + end) >> 1;
    halve(this.drones, this.from[axis], start, end - 1, middle);
    halve(this.dots, this.to[axis], start, end - 1, middle);
    this.split(start, middle, depth + 1);
    this.split(middle, end, depth + 1);
  }

  private spread(axis: number, start: number, end: number): number {
    const values = this.to[axis];
    let low = Infinity;
    let high = -Infinity;
    for (let k = start; k < end; k++) {
      const v = values[this.dots[k]];
      if (v < low) low = v;
      if (v > high) high = v;
    }
    return high - low;
  }
}

/** middle보다 앞에는 값이 작은 것, 뒤에는 큰 것이 오게 옮긴다. 다 정렬하는 것보다 훨씬 빠르다. */
function halve(order: Uint16Array, values: Float32Array, start: number, end: number, middle: number): void {
  while (start < end) {
    const pivot = values[order[(start + end) >> 1]];
    let i = start;
    let j = end;
    while (i <= j) {
      while (values[order[i]] < pivot) i++;
      while (values[order[j]] > pivot) j--;
      if (i > j) break;
      const swap = order[i];
      order[i++] = order[j];
      order[j--] = swap;
    }
    if (middle <= j) end = j;
    else if (middle >= i) start = i;
    else return;
  }
}

const vertexShader = /* glsl */ `
uniform sampler2D uSpots, uColors;
uniform mat3 uFrame;
uniform vec3 uCenter, uRows, uMoves, uFrom, uTo;
uniform float uSize, uScale, uLeast, uPower, uTime;
varying vec3 vLight;
varying float vCore;
${panoChunk}
${airChunk}
const float TAU = 6.2831853;
vec2 turn(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}
float birdSize(float i) { return i < 0.5 ? 1.0 : i < 1.5 ? 0.55 : i < 2.5 ? 0.6 : i < 3.5 ? 0.42 : 0.46; }
float ease(float a, float b, float v) { return smoothstep(0.0, 1.0, (v - a) / (b - a)); }

/** 그림이 살아 움직이게 한다. t는 이 그림이 시작하고 지난 초, gain에는 밝기를 돌려준다. */
vec3 act(vec4 spot, int move, vec3 now, out float gain) {
  vec3 p = spot.xyz;
  float m = spot.w, t = now.x, power = now.y;
  gain = 1.0;
  if (m >= 2.0 && (move == ${MOVE.sway} || move == ${MOVE.leap} || move == ${MOVE.beam} || move == ${MOVE.rise})) {
    float row = floor((m - 2.0) / 0.13 + 0.5);
    p.y += sin(p.x * 0.2 + t * 1.9 + row * 1.4) * 1.25 + sin(p.x * 0.09 - t * 1.1) * 0.8;
    gain = 0.5 + 0.6 * pow(0.5 + 0.5 * sin(p.x * 0.31 - t * 2.4 + row), 2.0);
    return p;
  }
  if (move == ${MOVE.still}) p.y += 0.3 * sin(p.x * 0.11 + t * 1.3);
  else if (move == ${MOVE.spin}) p.xz = turn(p.xz, 0.5 - power * (t - 3.0));
  else if (move == ${MOVE.sway}) p.xz = turn(p.xz, power * sin(t * 0.55 - 1.2));
  else if (move == ${MOVE.flap}) {
    float bird = floor(m + 0.001), f = fract(m + 0.001), size = birdSize(bird);
    float beat = t * (4.2 + 1.5 * (1.0 - size)) + bird * 1.9;
    p.y += (sin(beat - f * 1.1) * pow(f, 1.25) * 12.0 - cos(beat) * 0.9) * size;
    p.z += cos(beat) * f * 3.0 * size;
    p.xy += vec2(sin(t * 0.3 + bird) * 2.4, sin(t * 0.43 + bird * 2.0) * 1.8);
  } else if (move == ${MOVE.leap}) {
    float arc = mix(-0.62, 0.56, ease(1.2, 12.6, t));
    if (m < 0.8) {
      p.xy = turn(p.xy - vec2(0.0, -40.0), arc) + vec2(0.0, -40.0);
      p.y += 1.0;
      gain = smoothstep(-21.0, -18.5, p.y);
      if (m > 0.3) gain *= ease(4.0, 6.0, t) * ease(11.0, 9.0, t);
    } else {
      float splash = max(exp(-abs(t - 4.6) * 0.8) * step(0.0, p.x), exp(-abs(t - 11.4) * 0.9) * step(p.x, 0.0));
      p.y = -20.0 + (p.y + 20.0) * (0.15 + 1.5 * splash);
      gain = splash * 1.4;
    }
  } else if (move == ${MOVE.beam}) {
    if (m > 0.5) {
      p.xz = turn(p.xz, -t * 0.85 + 0.9);
      gain = 0.85 + 2.4 * pow(max(p.z / max(length(p.xz), 0.1), 0.0), 10.0);
    }
  } else if (move == ${MOVE.bloom}) {
    float open = ease(1.8, 6.4, t - (1.0 - m) * 1.5);
    float still_ = step(length(p.xy), 19.9) * step(-3.5, p.z);
    p.xy *= mix(1.0, mix(0.3 + 0.2 * m, 1.0, open), max(still_, step(-3.5, p.z)));
    p.z += (1.0 - open) * 6.0 * m;
    p.xy = turn(p.xy, 0.1 * t);
    p.xz = turn(p.xz, 0.42 * sin(t * 0.6));
    p.yz = turn(p.yz, 0.2 * sin(t * 0.47 + 1.0));
    p *= 0.8;
  } else if (move == ${MOVE.kite}) {
    p.x += sin(t * 2.7 - m * 6.5) * m * 3.4;
    p.xy = turn(p.xy, 0.13 * sin(t * 0.9));
    p.xy += vec2(sin(t * 0.52) * 4.0, sin(t * 0.77) * 1.8);
    p.xz = turn(p.xz, 0.4 * sin(t * 0.7));
  } else if (move == ${MOVE.walk}) {
    float a = floor(m + 0.001), k = fract(m + 0.001);
    float hop = mix(abs(sin(t * 2.3 + a * 1.25)), abs(sin(t * 2.3 + (a + 1.0) * 1.25)), k);
    p.y += hop * 1.3 + step(0.25, k) * sin(t * 2.3) * 0.7;
    p.xz = turn(p.xz, 0.16 * sin(t * 0.6));
  } else if (move == ${MOVE.clock}) {
    float left = 1.0 - ease(-4.0, 14.0, t);
    if (m > 0.5) p.xy = turn(p.xy, TAU * left * (m > 1.5 ? 0.17 : 2.04));
  } else if (move == ${MOVE.rise}) {
    if (m > 0.5) {
      p.xy = turn(p.xy, -0.06 * t);
      p.y += mix(-31.0, 10.0, ease(0.5, 9.5, t));
      gain = smoothstep(-11.5, -9.5, p.y);
    }
  } else if (move == ${MOVE.beat}) {
    float phase = fract(t * 0.95);
    p *= 1.0 + 0.085 * (exp(-phase * 7.0) + 0.55 * exp(-abs(phase - 0.28) * 14.0));
    p.xz = turn(p.xz, 0.5 * sin(t * 0.75));
  } else if (move == ${MOVE.launch}) {
    p.y += (3.0 - uCenter.y) / uSize;
    p.z += 6.0;
    gain = ease(0.0, 2.2, uMoves.z - (p.x + 26.0) * 0.03) * ease(235.6, 233.0, uMoves.z);
  } else if (move == ${MOVE.burst}) {
    p *= 0.25 + 0.9 * (1.0 - exp(-t * 2.6));
    p.y -= t * t * 1.2;
    gain = 1.0 + 3.0 * exp(-t * 3.0);
  } else if (move == ${MOVE.swing}) {
    float i = floor(m + 0.001), size = i < 0.5 ? 1.0 : 0.62;
    vec2 hook = vec2(i < 0.5 ? 0.0 : i < 1.5 ? -29.0 : 29.0, i < 0.5 ? 25.0 : 19.0);
    p.x -= hook.x;
    p.xz = turn(p.xz, t * 0.5 + i);
    p.xy = turn(p.xy - vec2(0.0, hook.y), 0.1 * sin(t * 1.25 + i * 1.7)) + hook;
  }
  if (now.z > 0.0 && !(move == ${MOVE.beam} && m > 0.5)) gain *= mix(0.1, 1.0, smoothstep(-0.12, 0.3, p.z / now.z));
  return p;
}

void main() {
  int id = int(position.x);
  ivec2 a = ivec2(id, int(uRows.x)), b = ivec2(id, int(uRows.y));
  float gainA, gainB;
  vec4 spotB = texelFetch(uSpots, b, 0);
  vec3 to = act(spotB, int(uMoves.y), uTo, gainB);
  vec4 paint = texelFetch(uColors, b, 0);
  vec3 color = pow(paint.rgb, vec3(2.2)) * gainB;
  vec3 p = to;
  float near = 1.0;
  if (uRows.z < 1.0) {
    vec3 from = act(texelFetch(uSpots, a, 0), int(uMoves.x), uFrom, gainA);
    vec4 old = texelFetch(uColors, a, 0);
    float wait = position.y * 0.26;
    float e = clamp((uRows.z - wait) / 0.74, 0.0, 1.0);
    e = e * e * e * (e * (e * 6.0 - 15.0) + 10.0);
    float far = distance(from, to), swell = sin(e * 3.14159);
    p = mix(from, to, e);
    // 서로 다른 깊이로 비켜 지나간다.
    p.z += (position.z - 0.5) * min(far, 34.0) * 0.8 * swell;
    p.y += (position.y - 0.5) * min(far, 20.0) * 0.16 * swell;
    color = mix(pow(old.rgb, vec3(2.2)) * gainA, color, smoothstep(0.25, 0.85, e));
    // 날아가는 동안에는 조금 어두웠다가 제자리에서 환해진다.
    near = 1.0 - 0.5 * swell * smoothstep(1.0, 12.0, far);
    paint.a = mix(old.a, paint.a, e);
  }
  float t = uMoves.z;
  float blink = 0.5 + 0.5 * sin(t * (2.2 + position.z * 3.6) + position.y * 60.0);
  if (paint.a > 0.9 && paint.a < 0.98) color *= 0.5 + 1.1 * pow(0.5 + 0.5 * sin(p.x * 0.15 - t * 2.3), 3.0);
  else color *= mix(1.0, 0.25 + 1.35 * blink * blink, paint.a);
  p += 0.07 * vec3(sin(t * 1.7 + position.y * 40.0), sin(t * 2.1 + position.z * 40.0), sin(t * 1.3 + position.y * 80.0));

  vec3 at = uCenter + uFrame * (p * uSize);
  vec4 view = viewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * view;
  float real = 1.5 * uScale / max(-view.z, 1.0);
  gl_PointSize = clamp(real, uLeast, 64.0);
  vCore = mix(0.5, 0.36, smoothstep(uLeast, uLeast * 2.5, real));
  float air = airAmount(cameraPosition, at);
  color = max(mix(vec3(dot(color, vec3(0.25, 0.6, 0.15))), color, 1.3), 0.0);
  vLight = color * near * uPower * 1.5 * (1.0 - 0.5 * air) * min(1.0, 0.35 + 0.65 * real / uLeast);
  if (dot(vLight, vec3(1.0)) < 0.004 || at.y < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
