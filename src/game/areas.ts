/** 지도의 구역 이름. 겹치면 앞에 있는 것을 쓴다. */
const areas: readonly { name: string; x: number; z: number; r: number }[] = [
  { name: '등대곶', x: 366, z: 276, r: 92 },
  { name: '방파제', x: 178, z: -214, r: 34 },
  { name: '항구마을', x: 82, z: -258, r: 112 },
  { name: '종각 언덕', x: -206, z: 138, r: 62 },
  { name: '갈대밭', x: 24, z: 232, r: 74 },
  { name: '솔숲', x: -70, z: 150, r: 76 },
  { name: '솔숲', x: 178, z: 216, r: 58 },
  { name: '해변', x: 122, z: 4, r: 118 },
  { name: '솔숲', x: -190, z: -120, r: 130 },
];

export function areaAt(x: number, z: number): string | null {
  return areas.find((area) => Math.hypot(x - area.x, z - area.z) < area.r)?.name ?? null;
}
