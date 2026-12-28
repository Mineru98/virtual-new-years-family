export type Tier = 0 | 1 | 2;

export interface Quality {
  tier: Tier;
  /** 시작 해상도 배율. 프레임이 느려지면 minPixelRatio까지 낮춘다. */
  maxPixelRatio: number;
  minPixelRatio: number;
  /** HDR 버퍼와 블룸을 사용한다. */
  hdr: boolean;
  antialias: boolean;
  /** 하늘 파노라마의 가로 크기 */
  sky: number;
  /** 움직이는 물체의 그림자 지도 크기. 0이면 발밑 그림자만 쓴다. */
  shadow: number;
  /** 카메라 주변에 심는 풀의 수 */
  grass: number;
  /** 가까운 모습으로 그리는 소나무의 수와, 중간 모습으로 그리는 거리(m) */
  pines: { near: number; mid: number };
  /** 지형을 자세히 그리는 거리의 배율 */
  terrain: number;
  /** 밤바다에 비친 불빛을 그리는 그림의 높이(화소)와, 몇 프레임마다 새로 그리는지 */
  mirror: number;
  mirrorEvery: number;
  /** 드론쇼의 드론 수 */
  drones: number;
  /** 앞 프레임에서 이만큼(ms) 지나지 않았으면 그리지 않는다. 120Hz 휴대폰의 배터리와 열을 아낀다. */
  frameGap: number;
}

const presets: Record<Tier, Omit<Quality, 'tier' | 'frameGap'>> = {
  0: { maxPixelRatio: 1.25, minPixelRatio: 0.7, hdr: false, antialias: false, sky: 768, shadow: 0, grass: 1400, pines: { near: 5, mid: 46 }, terrain: 0.7, mirror: 224, mirrorEvery: 2, drones: 760 },
  1: { maxPixelRatio: 1.6, minPixelRatio: 0.85, hdr: false, antialias: true, sky: 1024, shadow: 1024, grass: 2600, pines: { near: 9, mid: 64 }, terrain: 0.9, mirror: 320, mirrorEvery: 2, drones: 1240 },
  2: { maxPixelRatio: 2, minPixelRatio: 1, hdr: true, antialias: true, sky: 1536, shadow: 2048, grass: 6500, pines: { near: 18, mid: 100 }, terrain: 1.4, mirror: 448, mirrorEvery: 1, drones: 1500 },
};

function gpuName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return '';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/** 휴대폰에서 자주 보이는 그래픽 칩. 앞에서부터 맞춰 보고 처음 맞은 단계를 쓴다. */
const PHONE_GPUS: [RegExp, (model: number) => Tier][] = [
  [/Adreno\D*(\d{3})/, (n) => (n >= 730 ? 2 : n >= 640 ? 1 : 0)],
  // 갤럭시 S는 9xx, 갤럭시 A는 5xx이다.
  [/Xclipse\D*(\d{3})/, (n) => (n >= 900 ? 2 : 1)],
  [/Immortalis-G(\d+)/, () => 2],
  [/Mali-G(\d+)/, (n) => (n >= 710 || n === 620 ? 2 : n >= 600 || n === 68 || (n >= 76 && n <= 78) ? 1 : 0)],
  [/Mali-T(\d+)/, () => 0],
  [/PowerVR\D*(\d+)/, () => 0],
];

const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches;

function guessTier(): Tier {
  if (!isTouch()) return 2;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory;
  if (memory !== undefined && memory <= 3) return 0;
  const gpu = gpuName();
  for (const [pattern, rank] of PHONE_GPUS) {
    const found = pattern.exec(gpu);
    if (found) return rank(Number(found[1]));
  }
  // 애플은 기종을 알려 주지 않는다. 아이폰은 가운데 단계에서 시작해 프레임을 보며 해상도를 조절한다.
  return /Apple/i.test(gpu) && navigator.hardwareConcurrency >= 6 ? 2 : 1;
}

/** 주소에 ?q=0, 1, 2를 붙이면 단계를 직접 지정할 수 있다. */
export function detectQuality(): Quality {
  const forced = new URLSearchParams(location.search).get('q');
  const tier = forced !== null && /^[012]$/.test(forced) ? (Number(forced) as Tier) : guessTier();
  return { ...qualityFor(tier, window.devicePixelRatio), frameGap: isTouch() ? 10.5 : 0 };
}

export function qualityFor(tier: Tier, deviceRatio: number): Quality {
  const preset = presets[tier];
  return { tier, ...preset, maxPixelRatio: Math.min(preset.maxPixelRatio, deviceRatio), frameGap: 0 };
}
