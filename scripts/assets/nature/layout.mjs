/** 게임이 읽는 배치 정보. nature.glb의 scene extras(userData)에도 그대로 들어간다. */
import { CELLS, rect } from './atlas.mjs';

/** size는 한 칸이 덮는 정사각형의 한 변(m)이다. 칸의 가로 가운데가 나무의 뿌리(x = z = 0)이고, 아래 끝은 y = -size × sink이다. */
export const impostorLayout = {
  columns: 8, cell: 192, sink: 0.02,
  rows: [{ name: 'pine-a', size: 0 }, { name: 'pine-b', size: 0 }, { name: 'pine-c', size: 0 }, { name: 'pine-young', size: 0 }],
};

/** 모형의 크기에 맞춰 칸의 크기를 정한다. */
export function fitImpostors(models) {
  for (const row of impostorLayout.rows) {
    const { kit, leaf } = models.find((m) => m.name === row.name);
    let radius = 0, top = 0;
    for (const m of [kit, leaf]) for (let i = 0; i < m.count; i++) { const [x, y, z] = m.point(i); radius = Math.max(radius, Math.hypot(x, z)); top = Math.max(top, y); }
    row.size = Number((Math.max(radius * 2, top / (1 - impostorLayout.sink)) * 1.02).toFixed(2));
  }
}

export const describe = () => ({ leaf: Object.fromEntries(Object.keys(CELLS).map((name) => [name, Object.values(rect(name, 0)).map((v) => Number(v.toFixed(5)))])), impostor: impostorLayout });
