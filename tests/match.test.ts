import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CityData } from '../src/world/city-data';
import { buildingRooms, GLASS, sailAt, villaWall, type BuildingRooms, type GlassWall } from '../src/world/indoors/buildings';
import { boards, menuOf, tableOf, treats } from '../src/world/indoors/menu';
import { furnish } from '../src/world/indoors/plan';
import { houseRooms, shopKey, shopRooms } from '../src/world/indoors/rooms';
import { inward, outward, portraitOf, type RoomKind, type RoomSite } from '../src/world/indoors/site';

/** 밖에서 본 건물과 안이 같은지, 들어갈 수 있는 모든 건물을 하나씩 살핀다. 땅의 높이는 0으로 둔다. */
const data = JSON.parse(readFileSync('public/world/gwangalli/city.json', 'utf8')) as CityData;
const flat = () => 0;
const shops = shopRooms(data, flat, flat);
const signs = [...data.front.map(({ i, shops: list }) => [i, list] as const), ...data.mid.map(([i, , , list]) => [i, list] as const)].flatMap(([i, list]) => list.map((sign, k) => ({ i, k, sign: sign.split(':')[1] })));
const lobbies = new Map(data.front.filter(({ style }) => style === 'hotel').map(({ i }) => [i, shops.get(shopKey(i, 0))!] as const));
const upstairs: BuildingRooms = buildingRooms(data, flat, flat, signs.length, lobbies);
const every = [...shops.values(), ...upstairs.rooms];

/** 방이 들어앉은 건물의 순서 */
const footOf = (site: RoomSite): number => {
  const mid = outward(site, 0, -site.d / 2);
  return data.footprints.findIndex((foot) => {
    const p = inward({ x: foot[0], z: foot[1], angle: foot[4] }, mid.x, mid.z);
    return Math.abs(p.x) < foot[2] + 0.01 && Math.abs(p.z) < foot[3] + 0.6 && Math.abs(Math.sin(foot[4] - site.angle)) < 1e-6;
  });
};
/** 건물의 좌표로 적은 방 [x0, z0, x1, z1] */
const area = (site: RoomSite, i: number): readonly [number, number, number, number] => {
  const foot = data.footprints[i];
  const p = inward({ x: foot[0], z: foot[1], angle: foot[4] }, site.x, site.z);
  return [p.x - site.w / 2, p.z - site.d, p.x + site.w / 2, p.z];
};

/** 간판의 말마다 안에 있어야 하는 것 */
const INSIDE: Record<string, readonly [RoomKind, string]> = {
  카페: ['cafe', '라떼'], 커피: ['cafe', '아메리카노'], 루프탑: ['lounge', '라떼'], 빵집: ['bakery', '빵'], 아이스크림: ['icecream', '아이스크림'], 마트: ['mart', '과자'], 약국: ['pharmacy', '쌍화차'], 문구: ['stationery', '공책'],
  꽃집: ['florist', '꽃다발'], 미용실: ['salon', ''], 안경: ['optician', ''], 사진관: ['studio', ''], 서점: ['books', ''], 부동산: ['office', ''], 세탁소: ['laundry', ''], 학원: ['classroom', ''], 호텔: ['hotel', ''], 민박: ['hotel', ''], 노래방: ['karaoke', ''],
  식당: ['diner', '국밥'], 돼지국밥: ['diner', '돼지국밥'], 밀면: ['diner', '밀면'], 분식: ['diner', '떡볶이'], 떡볶이: ['diner', '떡볶이'], 치킨: ['diner', '치킨'], 대구탕: ['diner', '대구탕'], 해장국: ['diner', '해장국'], 해물칼국수: ['diner', '해물칼국수'], 만두: ['diner', '만두'], 우동: ['diner', '우동'],
  곰장어: ['diner', '곰장어'], 물회: ['seafood', '물회'], 횟집: ['seafood', '회'], 조개구이: ['seafood', '조개구이'], 생선구이: ['seafood', '생선구이'],
};

describe('가게', () => {
  it('간판이 있는 가게는 모두 열려 있고, 간판과 같은 종류의 방이 있다', () => {
    const wrong = signs.flatMap(({ i, k, sign }) => {
      const site = shops.get(shopKey(i, k));
      if (!site) return [`${i}/${k} ${sign}: 닫힘`];
      const [kind, food] = INSIDE[sign] ?? ['cafe', '없는 간판'];
      const seafood = sign === '곰장어' && site.kind === 'seafood';
      const problems = [
        site.name === sign ? '' : `이름 ${site.name}`,
        site.kind === kind || seafood ? '' : `방 ${site.kind}`,
        menuOf(site).some((index) => treats[index].name.includes(food)) ? '' : `${food}이 없음`,
      ].filter(Boolean);
      return problems.length ? [`${i}/${k} ${sign}: ${problems.join(', ')}`] : [];
    });
    expect(wrong).toEqual([]);
    expect(signs.length).toBe(474);
  });

  it('식당의 벽에 걸린 차림표는 계산대에서 고를 수 있는 것과 같다', () => {
    for (const [name, { list }] of Object.entries(boards)) expect(Math.min(...list), name).toBeGreaterThanOrEqual(0);
    for (const site of every.filter(({ kind }) => kind === 'diner' || kind === 'seafood')) expect(menuOf(site)).toBe(boards[tableOf(site)[0]].list);
  });

  it('가게의 폭과 문은 바깥에서 본 칸과 같고, 유리는 방의 앞을 모두 채운다', () => {
    for (const { i, k } of signs) {
      const site = shops.get(shopKey(i, k))!;
      const [, , hx, hz] = data.footprints[i];
      const list = signs.filter((one) => one.i === i).length;
      const [x0, z0, x1, z1] = area(site, i);
      const unit = (2 * hx) / list;
      expect(x0).toBeGreaterThanOrEqual(-hx + k * unit);
      expect(x1).toBeLessThanOrEqual(-hx + (k + 1) * unit);
      expect(site.w / unit).toBeGreaterThan(0.86);
      expect([z0 > -hz, z1 < hz]).toEqual([true, true]);
      expect([site.windows[0][0], site.windows[0][2]]).toEqual([-site.w / 2, site.w / 2]);
      // 셰이더가 그리는 칸(city-material.ts): 폭(1/8 m 단위)을 1.3 m에 가까운 칸으로 나눈 가운데의 것이 문이다.
      const panes = Math.max(1, Math.floor(Math.min(255, Math.round(site.w * 8)) / 8 / 1.3 + 0.5));
      expect(Math.abs(((site.door.x + site.w / 2) / site.w) * panes - (Math.floor(panes / 2) + 0.5))).toBeLessThan(0.02);
    }
  });

  it('멀리서 유리 너머로 보이는 그림은 그 가게의 방을 찍은 것이다', () => {
    for (const site of every.filter(({ glass, aloft }) => glass && !aloft)) expect(portraitOf(site), site.name).toBeGreaterThanOrEqual(0);
  });
});

describe('아파트와 집과 탑', () => {
  it('모든 건물에 들어갈 문이 있다', () => {
    const closed = [...data.blocks.map(([i]) => i), ...data.houses.map(([i]) => i), ...data.towers.map(([i]) => i), ...data.mid.filter(([, , , list]) => !list.length).map(([i]) => i), ...data.front.filter((one) => !one.shops.length).map(({ i }) => i)].filter((i) => {
      const found = upstairs.openings.get(i);
      return !found?.door && !found?.lobby;
    });
    expect(closed).toEqual([]);
  });

  it('방은 건물의 몸통 안에 있고, 같은 높이의 다른 방과 겹치지 않는다', () => {
    const inside = new Map<number, RoomSite[]>();
    for (const site of every) {
      const i = footOf(site);
      expect(i, `${site.name} ${site.id}`).toBeGreaterThanOrEqual(0);
      const [, , hx, hz, , height] = data.footprints[i];
      const [x0, z0, x1, z1] = area(site, i);
      expect([x0 > -hx - 0.01, x1 < hx + 0.01, z0 > -hz - 0.01], `${site.name} ${site.id}`).toEqual([true, true, true]);
      if (!site.open) expect(site.y + site.h, `${site.name} ${site.id}`).toBeLessThan(height + 0.3);
      if (site.kind !== 'atrium' && site.kind !== 'sky') expect(z1, `${site.name} ${site.id}`).toBeLessThan(hz + 0.01);
      for (const other of inside.get(i) ?? []) {
        const [a0, b0, a1, b1] = area(other, i);
        const apart = Math.max(x0 - a1, a0 - x1, z0 - b1, b0 - z1, site.y - other.y - other.h, other.y - site.y - site.h);
        expect(apart, `${site.name}와 ${other.name}`).toBeGreaterThan(-0.12);
      }
      inside.set(i, [...(inside.get(i) ?? []), site]);
    }
  });

  it('문의 색과 자리는 바깥벽의 문과 같다', () => {
    let doors = 0;
    for (const [i, { door }] of upstairs.openings) {
      if (!door) continue;
      const site = upstairs.rooms.find((one) => one.gate && footOf(one) === i) ?? upstairs.rooms.find((one) => footOf(one) === i)!;
      const foot = data.footprints[i];
      const at = inward({ x: foot[0], z: foot[1], angle: foot[4] }, site.x, site.z);
      expect(site.trim).toBe(door.trim);
      expect(at.x + site.door.x).toBeCloseTo(door.x, 5);
      doors++;
    }
    expect(doors).toBe(data.houses.length + data.mid.filter(([, name, , list]) => name === 'villa' && !list.length).length);
  });

  it('전망대의 유리는 탑의 겉면 바로 안쪽을 따라 돈다', () => {
    for (const [i, taper, twist, cut] of data.towers) {
      const sky = upstairs.openings.get(i)!.sky!;
      const foot = data.footprints[i];
      const p = inward({ x: foot[0], z: foot[1], angle: foot[4] }, sky.x, sky.z);
      sky.outline!.forEach(([x, z], k) => {
        const [ox, oz] = sailAt(foot, taper, twist, cut, k, sky.y + 1.4);
        const gap = Math.hypot(ox, oz) - Math.hypot(p.x + x, p.z + z);
        expect(gap).toBeGreaterThan(0.2);
        expect(gap).toBeLessThan(0.8);
      });
      // 꼭대기에 가깝다.
      expect(sky.y / foot[5]).toBeGreaterThan(0.75);
    }
  });
});

describe('창', () => {
  let mask: { data: Buffer; width: number };
  beforeAll(async () => {
    const { default: sharp } = await import('sharp');
    const { data: pixels, info } = await sharp('public/textures/city-wall-mask.webp').raw().toBuffer({ resolveWithObject: true });
    mask = { data: pixels, width: info.width };
  });
  /** 벽 무늬의 한 점에 유리가 있는지. u와 v는 한 칸 안의 자리(0~1, 아래에서 위로)이다. */
  const glassAt = (name: string, u: number, v: number): boolean => {
    const layer = data.layers.findIndex(([key]) => key === name);
    const x = (layer % 5) * 256 + Math.min(255, Math.floor(u * 256));
    const y = Math.floor(layer / 5) * 256 + Math.min(255, Math.floor((1 - v) * 256));
    return mask.data[(y * mask.width + x) * 3] > 128;
  };

  it('벽 그림에서 유리가 있는 자리와 방에서 뚫어 놓은 자리가 같다', () => {
    for (const [name, [x0, y0, x1, y1]] of Object.entries(GLASS)) {
      const [, w, h] = data.layers.find(([key]) => key === name)!;
      let [inside, both, outside] = [0, 0, 0];
      for (let a = 0.5; a < 128; a++) for (let b = 0.5; b < 128; b++) {
        const [u, v] = [a / 128, b / 128];
        const open = u * w > x0 && u * w < x1 && v * h > y0 && v * h < y1;
        const glass = glassAt(name, u, v);
        if (open) inside++;
        if (open && glass) both++;
        if (!open && glass) outside++;
      }
      expect(both / inside, `${name}: 뚫린 자리에 유리가 있는 정도`).toBeGreaterThan(0.78);
      expect(outside / inside, `${name}: 뚫리지 않은 유리`).toBeLessThan(0.12);
    }
  });

  it('위층의 창은 모두 바깥벽의 유리와 같은 자리에 있다', () => {
    const wallOf = (i: number, site: RoomSite): { name: GlassWall; wide: number; base: number; step: number } | null => {
      const [, , hx, , , height] = data.footprints[i];
      const block = data.blocks.find(([at]) => at === i);
      if (block) return { name: 'veranda', wide: block[1] ? 2 * hx : 1.12 * hx, base: 3.2, step: (height - 3.2) / block[2] };
      const house = data.houses.find(([at]) => at === i);
      if (house) return { name: house[2] ? 'punch' : 'brick', wide: 2 * hx, base: 0, step: height / house[1] };
      const mid = data.mid.find(([at]) => at === i);
      if (mid) return { name: site.windows.length ? villaWall(i) : 'punch', wide: 2 * hx, base: 2.7, step: (height - 2.7) / mid[2] };
      const hotel = data.front.find((one) => one.i === i);
      return hotel ? { name: 'hotel', wide: 2 * hx, base: 4.2, step: (height - 4.2) / (hotel.floors - 1) } : null;
    };
    let windows = 0;
    for (const site of upstairs.rooms) {
      if (!site.windows.length || site.glass) continue;
      const i = footOf(site);
      const wall = wallOf(i, site)!;
      const [, w] = data.layers.find(([key]) => key === wall.name)!;
      const bay = wall.wide / Math.max(1, Math.round(wall.wide / w));
      const left = area(site, i)[0] + site.w / 2 + wall.wide / 2;
      for (const [x0, y0, x1, y1] of site.windows) {
        const spots = [[0.2, 0.25], [0.8, 0.25], [0.2, 0.8], [0.8, 0.8], [0.35, 0.5]].map(([a, b]) => {
          const u = (left + x0 + (x1 - x0) * a) / bay;
          const v = (site.y + y0 + (y1 - y0) * b - wall.base) / wall.step;
          return glassAt(wall.name, u - Math.floor(u), v - Math.floor(v));
        });
        expect(spots.filter(Boolean).length, `${site.name} ${site.id} ${wall.name}`).toBeGreaterThanOrEqual(3);
        windows++;
      }
    }
    expect(windows).toBeGreaterThan(800);
  });
});

describe('마을의 집', () => {
  it('앞벽의 창과 문은 집 모델의 것과 같은 자리에 있다', async () => {
    const { Builder } = await import('../scripts/assets/village/lib.mjs');
    const models = { ...(await import('../scripts/assets/village/houses.mjs')), ...(await import('../scripts/assets/village/shops.mjs')), ...(await import('../scripts/assets/jeju/houses.mjs')) } as unknown as Record<string, (b: unknown) => void>;
    const names = ['cafe', 'seafood', 'mart', 'minbak', 'giwa', 'slate', 'brick', 'shed', 'angeori', 'bakgeori', 'haenyeo', 'orange-cafe', 'orange-store', 'stone-shop', 'stone-home', 'inn'];
    /** 제주의 모델은 이름이 두 낱말이면 붙여 쓴다. */
    const modelOf = (name: string) => name.replace(/-(\w)/, (_, c: string) => c.toUpperCase());
    const rooms = houseRooms(names.map((type) => ({ type, x: 0, z: 0, heading: 0 })), flat);
    expect(rooms.length).toBe(names.length);
    names.forEach((name, n) => {
      const holes: [number, number, number, number][] = [];
      const b = new Builder(name, { far: 1 });
      const wall = b.wall.bind(b);
      b.wall = (material: unknown, w: number, h: number, list: { x: number; y: number; w: number; h: number }[] = [], options: unknown) => {
        // 앞을 보는 벽만 모은다.
        if (new Vector3(0, 0, 1).transformDirection(b.m).z > 0.99) for (const o of list) {
          const [p, q] = [new Vector3(o.x - o.w / 2, o.y, 0).applyMatrix4(b.m), new Vector3(o.x + o.w / 2, o.y + o.h, 0).applyMatrix4(b.m)];
          if (p.y < 2.4) holes.push([p.x, p.y, q.x, q.y]);
        }
        return wall(material, w, h, list, options);
      };
      models[modelOf(name)](b);
      const site = rooms[n];
      const within = (x0: number, y0: number, x1: number, y1: number) => holes.some(([a, c, d, e]) => x0 > a - 0.12 && x1 < d + 0.12 && y0 > c - 0.12 && y1 < e + 0.12);
      for (const [x0, y0, x1, y1] of site.windows) expect(within(site.x + x0, site.y + y0, site.x + x1, site.y + y1), `${name}의 창 ${x0.toFixed(2)}`).toBe(true);
      const door = site.x + site.door.x;
      if (name !== 'shed') expect(holes.some(([a, c, d]) => c < 0.6 && door > a && door < d), `${name}의 문`).toBe(true);
    });
  });
});

describe('방 안', () => {
  it('모든 방에 할 일이 있고, 방의 크기에 맞게 채워진다', () => {
    const kinds = new Map<RoomKind, RoomSite>();
    for (const site of every) if (!kinds.has(site.kind)) kinds.set(site.kind, site);
    for (const site of kinds.values()) expect(furnish(site, false).things.length, site.kind).toBeGreaterThan(0);
    expect(kinds.size).toBeGreaterThanOrEqual(26);
  });
});
