/** 하늘 파노라마를 그리는 셰이더. 조각으로 나누어 그리므로 한 화소에 계산을 많이 써도 된다. */
export const panoramaShader = {
  vertexShader: /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
  fragmentShader: /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uT, uM;
uniform vec3 uSunDir, uCloudAmbient;
uniform vec2 uSunAz, uDrift;
uniform float uExposure, uCurve, uKey, uDawn, uDusk, uGleam, uNorth;
uniform vec3 uFloor, uTint, uGlow, uHaze;
const float PI = 3.14159265, RG = 6360.0, RT = 6460.0;
const vec3 BR = vec3(5.802e-3, 13.558e-3, 33.1e-3);
const float BM = 5.3946e-3, AM = 5.94e-4;
const vec3 OZ = vec3(8.125e-4, 2.35125e-3, 1.0625e-4);

vec3 table(sampler2D t, vec2 uv) {
  vec2 size = vec2(textureSize(t, 0));
  return textureLod(t, (clamp(uv, 0.0, 1.0) * (size - 1.0) + 0.5) / size, 0.0).rgb;
}
vec3 sunlight(float h, float mu) {
  float r = RG + h;
  float horizon = -sqrt(max(0.0, 1.0 - (RG / r) * (RG / r)));
  if (mu <= horizon) return vec3(0.0);
  return table(uT, vec2(pow((mu - horizon) / (1.0 - horizon), 1.0 / 3.0), sqrt(min(1.0, h / 100.0))));
}
vec3 multiple(float h, float mu) {
  return table(uM, vec2(0.5 + 0.5 * sign(mu) * pow(abs(mu), 1.0 / 3.0), sqrt(min(1.0, h / 100.0)))) * 0.001;
}

/** 밝기의 차이가 큰 여명에서, 필터를 끼운 사진처럼 밝은 곳과 어두운 곳의 차이를 줄인다. */
vec3 shape(vec3 c) {
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-7);
  return c * pow(l / uKey, uCurve - 1.0);
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p, int octaves) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < octaves; i++) {
    sum += noise(p) * amp;
    p = TURN * p * 2.03 + 17.3;
    amp *= 0.5;
  }
  return sum;
}
float cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float best = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 o = vec2(hash(i + g), hash(i + g + 71.7));
    vec2 d = g + o - f;
    best = min(best, dot(d, d));
  }
  return 1.0 - sqrt(best);
}

/** 양떼구름과 층적운(약 3.6 km). 값은 구름의 두께이다. */
float middle(vec2 p, float open) {
  vec2 w = p + 2.6 * vec2(fbm(p * 0.09 + 3.1, 3), fbm(p * 0.09 + 11.7, 3));
  float cover = fbm(w * vec2(0.052, 0.034) + vec2(4.2, 1.7), 4);
  float puffs = cells(w * vec2(0.55, 0.36)) * 0.55 + cells(w * vec2(1.2, 0.8) + 9.0) * 0.28 + fbm(w * 1.1, 4) * 0.35;
  float d = cover * 2.4 + puffs * 0.62 - 1.72 - open;
  return max(d, 0.0);
}
/** 높은 새털구름(약 9 km) */
float high(vec2 p) {
  p = mat2(0.62, 0.785, -0.785, 0.62) * p;
  vec2 q = p + 9.0 * vec2(fbm(p * 0.03, 3), fbm(p * 0.03 + 7.0, 3));
  float streak = fbm(q * vec2(0.022, 0.16), 4) * 0.62 + fbm(q * vec2(0.09, 0.75) + 3.0, 4) * 0.38;
  float cover = fbm(p * 0.016 + 5.0, 3);
  float d = max(streak * 1.5 + cover * 1.3 - 1.42, 0.0);
  return d * d * 2.4;
}
/** 수평선 가까이에 낮게 깔린 구름(약 1.3 km) */
float low(vec2 p) {
  float cover = fbm(p * vec2(0.021, 0.013) + 31.0, 4);
  return max(cover * 1.7 + fbm(p * 0.2, 5) * 0.55 - 1.16, 0.0);
}

float hg(float c, float g) {
  return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5));
}

/** 구름 층 하나를 뒤쪽 하늘 위에 겹친다. seen은 지금까지 하늘이 보이는 비율이다. */
void layer(vec3 dir, float height, float amount, float thick, float soft, float shade, vec3 sky, inout vec3 color, inout float seen) {
  if (amount <= 0.0) return;
  float mu = dir.y, r = RG + 0.02;
  float t = -r * mu + sqrt(r * r * (mu * mu - 1.0) + (RG + height) * (RG + height));
  vec3 at = vec3(0.0, r, 0.0) + dir * t;
  float local = dot(normalize(at), uSunDir);
  float alpha = 1.0 - exp(-amount * thick);
  float c = dot(dir, uSunDir);
  // 해가 구름 아래쪽을 비스듬히 비춘다. 얇은 가장자리는 빛이 통과해 밝게 타오른다.
  vec3 sun = sunlight(height, local) * smoothstep(-0.036, -0.012, local);
  float phase = hg(c, 0.78) * 0.55 + hg(c, 0.3) * 0.55 + hg(c, -0.25) * 0.35 + 0.05;
  float through = exp(-shade * soft) * 0.9 + 0.1 * exp(-shade * soft * 0.25);
  vec3 lit = sun * phase * through * 1.55 + (uCloudAmbient * 0.72 + multiple(height, local) * 1.1) * (0.5 + 0.5 * exp(-amount * 1.8));
  // 멀리 있는 구름은 앞쪽 공기에 묻힌다.
  vec3 near = clamp(table(uT, vec2(pow(max(mu + 0.0025, 0.0), 1.0 / 3.0), 0.014)) / max(table(uT, vec2(pow(max((dot(normalize(at), dir)), 0.0), 1.0 / 3.0), sqrt(height / 100.0))), 1e-4), 0.0, 1.0);
  near = mix(near, vec3(1.0), 0.25);
  color = mix(color, lit * near + sky * (1.0 - near) * 0.92, alpha);
  seen *= 1.0 - alpha * 0.96;
}

void main() {
  float az = 2.0 * atan(PANO_WARP * tan((vUv.x - 0.5) * PI * 0.99999));
  float el = vUv.y * vUv.y * (PI * 0.5 + PANO_FLOOR) - PANO_FLOOR;
  float below = max(-el, 0.0);
  el = max(el, 0.0004);
  float ce = cos(el);
  vec2 flat2 = vec2(uSunAz.x * cos(az) - uSunAz.y * sin(az), uSunAz.y * cos(az) + uSunAz.x * sin(az));
  vec3 dir = vec3(flat2.x * ce, sin(el), flat2.y * ce);

  float mu = dir.y, cosine = dot(dir, uSunDir), sunMu = uSunDir.y;
  float r0 = RG + 0.02;
  float len = -r0 * mu + sqrt(r0 * r0 * (mu * mu - 1.0) + RT * RT);
  float pr = 0.0596831 * (1.0 + cosine * cosine);
  const float g = 0.76;
  float pm = 0.1193662 * (1.0 - g * g) * (1.0 + cosine * cosine) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * cosine, 1.5));
  vec3 through = vec3(1.0), sky = vec3(0.0);
  const float STEPS = 34.0;
  for (float i = 0.0; i < STEPS; i++) {
    float a = pow(i / STEPS, 2.2) * len, b = pow((i + 1.0) / STEPS, 2.2) * len, t = (a + b) * 0.5;
    float r = sqrt(r0 * r0 + t * t + 2.0 * r0 * t * mu), h = max(r - RG, 0.0);
    float dr = exp(-h / 8.0), dm = exp(-h / 1.2), dz = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
    float local = (r0 * sunMu + t * cosine) / r;
    vec3 e = BR * dr + (BM + AM) * dm + OZ * dz;
    vec3 s = exp(-e * (b - a));
    vec3 area = through * (1.0 - s) / max(e, vec3(1e-9));
    sky += area * (sunlight(h, local) * (BR * dr * pr + BM * dm * pm) + multiple(h, local) * (BR * dr + BM * dm));
    through *= s;
  }

  vec3 color = sky;
  float seen = 1.0;
  vec2 heading = dir.xz / max(ce, 1e-4);
  // 해가 떠오르는 자리는 비워 둔다. 한밤에는 어느 쪽이 해 쪽인지 드러나지 않아야 한다.
  float toward = exp(-az * az / 0.055) * exp(-el * el / 0.012) * uGleam;
  {
    float h = 9.0, t = -r0 * mu + sqrt(r0 * r0 * (mu * mu - 1.0) + (RG + h) * (RG + h));
    vec2 p = dir.xz * t + uDrift * 60.0;
    float d = high(p) * (1.0 - smoothstep(150.0, 320.0, t));
    vec2 s = uSunAz * 9.0;
    layer(dir, h, d, 0.8, 0.5, high(p + s) * 0.8, sky, color, seen);
  }
  {
    float h = 3.6, t = -r0 * mu + sqrt(r0 * r0 * (mu * mu - 1.0) + (RG + h) * (RG + h));
    vec2 p = dir.xz * t + uDrift * 34.0;
    // 북쪽 하늘에 구름이 많고, 해 쪽 낮은 하늘은 트여 있다.
    float open = toward * 0.7 - 0.10 * sin(az + uNorth + 0.6) + 0.10 + smoothstep(0.5, 1.4, el) * 0.12;
    float d = middle(p, open) * (1.0 - smoothstep(90.0, 190.0, t));
    if (d > 0.0) {
      float shade = 0.0;
      vec2 s = uSunAz;
      shade += middle(p + s * 0.35, open) * 0.5;
      shade += middle(p + s * 0.9, open) * 0.8;
      shade += middle(p + s * 2.1, open) * 1.0;
      shade += middle(p + s * 4.6, open) * 1.2;
      layer(dir, h, d, 3.4, 2.1, shade + d * 0.8, sky, color, seen);
    }
  }
  {
    float h = 1.3, t = -r0 * mu + sqrt(r0 * r0 * (mu * mu - 1.0) + (RG + h) * (RG + h));
    vec2 p = dir.xz * t + uDrift * 22.0 + 120.0;
    float d = low(p) * smoothstep(16.0, 34.0, t) * (1.0 - toward * 0.8);
    layer(dir, h, d, 4.0, 2.0, low(p + uSunAz * 1.5) * 1.6 + d, sky, color, seen);
  }
  // 수평선 아래는 바다가 덮지만, 흐린 단계의 밉맵이 새까매지지 않도록 지평선 색을 이어 준다.
  color *= 1.0 - 0.5 * smoothstep(0.0, 0.07, below);
  // 첫 여명의 띠는 붉은색보다 호박색에 가깝다.
  color *= mix(vec3(1.0), vec3(0.82, 1.22, 1.35), uDawn * (1.0 - smoothstep(0.0, 0.3, el)));
  color *= mix(vec3(1.0), uTint, smoothstep(0.03, 0.42, el));
  vec3 shaped = shape(color * uExposure);
  if (uDusk > 0.0) {
    // 해가 진 뒤 반대쪽 바다 위로 푸른 지구의 그림자가 떠오르고, 그 위에 분홍빛 띠가 걸린다. 해가 내려갈수록 띠는 높아지며 옅어진다.
    float behind = uDusk * (1.0 - smoothstep(-0.6, 0.55, cos(az))) * seen;
    float belt = 0.05 - 1.9 * uSunDir.y;
    float rose = smoothstep(-0.135, -0.05, uSunDir.y);
    vec3 shadow = vec3(0.105, 0.128, 0.225), blush = mix(vec3(0.15, 0.135, 0.235), vec3(0.34, 0.19, 0.245), rose), upper = vec3(0.15, 0.155, 0.31);
    vec3 band = mix(shadow, blush, smoothstep(0.0, belt, el));
    band = mix(band, upper, smoothstep(belt, belt + 0.42, el)) * uKey * 4.9;
    shaped = mix(shaped, band, behind * 0.82 * (1.0 - smoothstep(0.5, 1.2, el)));
  }
  // 도시의 불빛은 육지(-x) 쪽 낮은 하늘과 구름의 배에 번진다.
  float landward = 0.5 - 0.5 * heading.x;
  vec3 town = uGlow * (exp(-el * 5.5) * (0.2 + 0.8 * landward * landward) + (1.0 - seen) * exp(-el * 1.4) * (0.25 + 0.45 * landward));
  outColor = vec4(shaped * uGleam + uFloor * (0.6 + 0.4 * dir.y) + uHaze * exp(-el * 4.5) + town, seen);
}`,
};
