/** scripts/assets/city/build.mjs가 만드는 public/world/gwangalli/city.json */
export interface CityData {
  /** 벽 무늬의 [이름, 칸의 폭, 층의 높이] */
  layers: [string, number, number][];
  /** 간판 글자의 순서. glyph 텍스처는 한 줄에 columns칸이다. */
  glyphs: { names: string[]; columns: number; margin: number };
  rooms: string[];
  /** 건물이 앉은 자리 [x, z, 폭의 절반, 깊이의 절반, 방향, 높이]. 지형도 이 자리로 그늘을 만든다. */
  footprints: [number, number, number, number, number, number][];
  /** 해변 도로에 면한 건물 */
  front: Shopfront[];
  /** 뒤쪽 줄 [footprint, 종류, 층수, 가게들] */
  mid: [number, string, number, string[]][];
  /** 아파트 [footprint, 판상형인지, 층수, 동 번호] */
  blocks: [number, number, number, number][];
  /** 낮은 집 [footprint, 층수, 단독주택인지] */
  houses: [number, number, number][];
  /** 유리 탑 [footprint, 좁아지는 정도, 비틀림, 꼭대기의 기울기] */
  towers: [number, number, number, number][];
  /** 지도 바깥의 건물 [x, z, 폭의 절반, 깊이의 절반, 방향, 높이, 종류] */
  far: [number, number, number, number, number, number, number][];
  lanes: { w: number; points: [number, number][] }[];
  /** 길가의 물건 [x, z, 방향, …] */
  lamps: [number, number, number][];
  trees: [number, number, number, number, number][];
  crosswalks: [number, number, number][];
  signals: [number, number, number][];
  cars: [number, number, number, number, number][];
  poles: [number, number, number][][];
  boxes: [number, number, number][];
  stops: [number, number, number][];
  /** 집 사이의 나무와 보안등 [x, z, 0 나무 | 1 보안등, 크기] */
  yard: [number, number, number, number][];
}

export interface Shopfront {
  i: number;
  style: string;
  floors: number;
  /** '실내:간판' */
  shops: string[];
  /** 세로 간판과 옥상 간판 */
  tall?: string;
  roof?: string;
}

/** 씨앗이 같으면 늘 같은 순서로 나오는 난수 */
export function seeded(seed: number): () => number {
  let s = (Math.imul(seed + 11, 48271) >>> 0) % 2147483646 + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
