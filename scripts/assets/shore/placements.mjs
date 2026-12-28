/** 광안리 산책로의 배치를 만든다. 지형의 높이를 읽어서 계단의 단 수와 높이를 맞추고, 장애물과 디딜 곳, 불빛, 그늘을 함께 적는다. */
import { D, LEVEL, NORTH, SOUTH, at, frame, locate, map, spots } from './path.mjs';
import { MOLE, PIER, PIER_LIGHTS, PONTOONS, QUAY, quayLine, tetrapodPlaces } from './harbour.mjs';
import { HARBOUR_PATH, KNOLL, LOOKOUT, MARKET, SOUTH_PATH, STAGE, TRAIL } from './plan.mjs';
import { LOOKOUT_SIZE, PLAZA, STAGE_SIZE, STONE_STEP, TIER, lookoutEdge } from './decks.mjs';
import { TYPES } from './types.mjs';

const TAU = Math.PI * 2;
const norm = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
/** 모델 좌표 (lx, lz)를 월드 좌표로 바꾼다. */
const turned = (x, z, heading, lx, lz) => { const c = Math.cos(heading), s = Math.sin(heading); return [x + lx * c + lz * s, z - lx * s + lz * c]; };

export function place(terrain) {
  const { heightAt } = terrain;
  const buildings = [], items = [], colliders = [], platforms = [], lights = [], smoke = [], contacts = [], halos = [], pines = [], notes = [];
  const box = (x, z, hx, hz, angle) => colliders.push({ type: 'box', x, z, half: [hx, hz], angle: norm(angle) });
  const disc = (x, z, r) => colliders.push({ type: 'circle', x, z, r });
  const deck = (x, z, half, angle, y, surface = 'wood') => platforms.push({ x, z, half, angle: norm(angle), y, surface });

  /** 물건 하나를 놓고 types.mjs에 적힌 장애물, 디딜 곳, 불빛, 그늘을 함께 놓는다. y를 주지 않으면 땅 위에 선다. */
  const put = (type, x, z, heading, { y, pitch, scale = 1, light = true, solid = true } = {}) => {
    const t = TYPES[type] ?? {}, item = { type, x, z, heading: norm(heading), ...(scale !== 1 ? { scale } : {}), ...(y !== undefined ? { y } : {}), ...(pitch ? { pitch } : {}) };
    (t.tall ? buildings : items).push(item);
    const base = y ?? heightAt(x, z), spot = (lx, lz) => turned(x, z, heading, lx * scale, lz * scale);
    if (solid) for (const c of t.colliders ?? []) { const [cx, cz] = spot(c.x, c.z); c.r ? disc(cx, cz, c.r * scale) : box(cx, cz, c.half[0] * scale, c.half[1] * scale, heading + (c.angle ?? 0)); }
    for (const d of t.decks ?? []) { const [dx, dz] = spot(d.x, d.z); deck(dx, dz, d.half.map((v) => v * scale), heading, base + d.y * scale, d.surface); }
    if (light) for (const [lx, ly, lz, color, power, radius] of t.lights ?? []) { const [px, pz] = spot(lx, lz); lights.push({ x: px, y: base + ly * scale, z: pz, color, power, radius }); }
    for (const [lx, ly, lz] of t.smoke ?? []) { const [px, pz] = spot(lx, lz); smoke.push({ x: px, y: base + ly * scale, z: pz }); }
    if (light) for (const [lx, ly, lz, size] of t.halos ?? []) { const [px, pz] = spot(lx, lz); halos.push([px, base + ly * scale, pz, size]); }
    for (const [hx, hz, power, cx = 0, cz = 0] of t.contacts ?? []) { const [px, pz] = spot(cx, cz); contacts.push([px, pz, hx * scale, hz * scale, norm(heading), power]); }
    return item;
  };
  /** 산책로 좌표에 놓는다. turn은 바다를 바라보는 방향에서 돌린 각도이다. */
  const along = (type, s, d, turn = 0, options) => { const p = at(s, d); return put(type, p.x, p.z, p.sea + turn, options); };

  // ---------------------------------------------------------------- 모래로 내려가는 단
  const center = at(PLAZA_S, D.stone), arm = PLAZA.radius - 0.5;
  const footOf = (s, from = 0) => { let low = Infinity; for (let u = -2; u <= 2; u++) { let n = 2; for (; n < 7; n++) { const p = at(s + u, D.sea + from + TIER.run * n + 0.3); if (LEVEL - TIER.rise * n - 0.24 < heightAt(p.x, p.z)) break; } low = Math.min(low, n === 7 ? 7 : n); } return low; };
  const stairs = STAIRS.map((s) => ({ s, hit: false }));
  const runs = [[NORTH + 1, PLAZA_S - arm], [PLAZA_S + arm, SOUTH - 1]];
  for (const [from, to] of runs) {
    const count = Math.round((to - from) / TIER.length), step = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const s = from + step * (i + 0.5), p = at(s, D.sea), n = Math.max(2, Math.min(7, footOf(s)));
      put(`terrace-${n}`, p.x, p.z, p.sea, { y: LEVEL });
      deck(...Object.values(at(s, (D.stone + D.sea) / 2)).slice(0, 2), [step / 2 + 0.05, (D.sea - D.stone) / 2 + 0.05], p.sea, LEVEL + TIER.top);
      for (let k = 1; k <= n; k++) { const q = at(s, D.sea + TIER.run * (k - 0.5) + 0.03); deck(q.x, q.z, [step / 2 + 0.05, TIER.run / 2 + 0.02], q.sea, LEVEL + TIER.top - TIER.rise * k); }
      for (const g of stairs) if (!g.hit && Math.abs(g.s - s) <= step / 2) {
        g.hit = true;
        put(`steps-${n}`, p.x, p.z, p.sea, { y: LEVEL });
        for (let k = 0; k <= n; k++) { const q = at(s, D.sea + TIER.run * k + 0.05 + TIER.run / 4); deck(q.x, q.z, [1.3, TIER.run / 4], q.sea, LEVEL + TIER.top - TIER.rise * (k + 0.5), 'rock'); }
        const end = (TIER.run * n + 0.4) / 2;
        for (const u of [-1, 1]) { const [x, z] = turned(p.x, p.z, p.sea, u * 1.36, end); box(x, z, 0.05, end + 0.2, p.sea); }
      }
    }
  }
  // 해맞이 마당
  const plazaTiers = (() => { let n = 2; for (; n < 7; n++) { const [x, z] = turned(center.x, center.z, center.sea, 0, PLAZA.radius + TIER.run * n + 0.5); if (LEVEL - TIER.rise * n - 0.24 < heightAt(x, z)) break; } return n; })();
  put('plaza', center.x, center.z, center.sea, { y: LEVEL });
  for (let k = 0; k <= plazaTiers; k++) {
    // 둥근 바닥은 폭이 다른 띠를 겹쳐서 흉내 낸다. 높은 단이 언제나 이긴다.
    const r = PLAZA.radius + TIER.run * k + 0.03, y = LEVEL + (k ? 0.03 : 0.05) - TIER.rise * k, bands = 12;
    for (let i = 0; i < bands; i++) { const z0 = (r * i) / bands, half = Math.sqrt(r * r - (z0 + r / bands / 2) ** 2), [x, z] = turned(center.x, center.z, center.sea, 0, z0 + r / bands / 2); deck(x, z, [half, r / bands / 2 + 0.01], center.sea, y); }
    const [x, z] = turned(center.x, center.z, center.sea, 0, r + TIER.run / 4); deck(x, z, [1.7, TIER.run / 4], center.sea, y - TIER.rise / 2, 'rock');
  }
  { const from = PLAZA.radius, l = TIER.run * plazaTiers + 0.4; for (const u of [-1, 1]) { const [x, z] = turned(center.x, center.z, center.sea, u * 1.76, from + l / 2); box(x, z, 0.05, l / 2 + 0.15, center.sea); } }

  // ---------------------------------------------------------------- 해변 무대와 모래 위의 길
  const ground = terrain.extent(STAGE.x, STAGE.z, [STAGE_SIZE.w / 2 + 0.5, STAGE_SIZE.d / 2 + 0.5], STAGE.heading);
  const stageY = ground.high + 0.06;
  put('stage', STAGE.x, STAGE.z, STAGE.heading, { y: stageY });
  deck(STAGE.x, STAGE.z, [STAGE_SIZE.w / 2, STAGE_SIZE.d / 2], STAGE.heading, stageY + STAGE_SIZE.high);
  deck(STAGE.x, STAGE.z, [STAGE_SIZE.w / 2 + STAGE_SIZE.step, STAGE_SIZE.d / 2 + STAGE_SIZE.step], STAGE.heading, stageY + STAGE_SIZE.high / 2);
  {
    const [ax, az] = turned(center.x, center.z, center.sea, 0, PLAZA.radius + TIER.run * plazaTiers + 0.45), [bx, bz] = turned(STAGE.x, STAGE.z, STAGE.heading, 0, -STAGE_SIZE.d / 2 - STAGE_SIZE.step + 0.05);
    path('walk', [[ax, az], [bx, bz]], { lift: 0.05, over: 0.1, half: 1.1 });
  }

  /** 마루 조각을 길을 따라 잇는다. 길은 1 m 간격의 점이거나 두 점이다. */
  function path(type, points, { lift = 0, over, half, surface = 'wood', piece = 2, last }) {
    const lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const total = lengths.at(-1), n = Math.round(total / piece), step = total / n;
    const spot = (l) => { let i = 1; while (i < points.length - 1 && lengths[i] < l) i++; const t = Math.max(0, Math.min(1, (l - lengths[i - 1]) / (lengths[i] - lengths[i - 1]))); return points[i].map((v, k) => points[i - 1][k] + (v - points[i - 1][k]) * t); };
    // 마루의 높이: 폭 안에서 가장 높은 땅보다 조금 위. 이웃과 부드럽게 잇는다.
    const joints = Array.from({ length: n + 1 }, (_, i) => { const l = i * step, p = spot(l), q = spot(Math.min(total, l + 0.4)), o = spot(Math.max(0, l - 0.4)), t = Math.hypot(q[0] - o[0], q[1] - o[1]), nx = -(q[1] - o[1]) / t, nz = (q[0] - o[0]) / t; return { p, y: Math.max(...[-half, -half / 2, 0, half / 2, half].map((u) => heightAt(p[0] + nx * u, p[1] + nz * u))) + lift }; });
    if (last !== undefined) joints[n].y = last;
    for (let pass = 0; pass < 3; pass++) { const y = joints.map((j) => j.y); joints.forEach((j, i) => { if (i && i < n) j.y = Math.max(y[i] - 0.03, (y[i - 1] + 2 * y[i] + y[i + 1]) / 4); }); }
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = joints[i], c = joints[i + 1], l = Math.hypot(c.p[0] - a.p[0], c.p[1] - a.p[1]), x = (a.p[0] + c.p[0]) / 2, z = (a.p[1] + c.p[1]) / 2, heading = Math.atan2(-(c.p[1] - a.p[1]), c.p[0] - a.p[0]), y = (a.y + c.y) / 2, pitch = Math.atan2(c.y - a.y, l);
      out.push({ x, z, y, heading, pitch, l, rise: c.y - a.y, from: a, to: c });
      if (type) put(type, x, z, heading, { y, pitch });
      const cells = Math.max(1, Math.ceil(Math.abs(c.y - a.y) / 0.08));
      if (type) for (let k = 0; k < cells; k++) { const t = (k + 0.5) / cells; deck(a.p[0] + (c.p[0] - a.p[0]) * t, a.p[1] + (c.p[1] - a.p[1]) * t, [l / cells / 2 + 0.06, half], heading, a.y + (c.y - a.y) * t + over, surface); }
    }
    return out;
  }

  // ---------------------------------------------------------------- 산책로의 물건
  const keep = [...Object.entries(spots).map(([name, p]) => ({ name, x: p.x, z: p.z, r: { spawn: 5, bus: 4.6, car: 3.6, foodtruck: 3.2, yut: 4 }[name] ?? 1.9 })), ...map.pouches.map((p, i) => ({ name: `복주머니 ${i + 1}`, x: p.x, z: p.z, r: 1.1 }))];
  const blocked = (type, x, z, heading) => {
    const t = TYPES[type]?.colliders ?? [];
    const reach = (p) => Math.min(...t.map((c) => { const [cx, cz] = turned(x, z, heading, c.x, c.z); return Math.hypot(cx - p.x, cz - p.z) - (c.r ?? Math.min(...c.half)); }));
    return t.length ? keep.find((p) => reach(p) < p.r) : null;
  };
  /** 자리나 복주머니를 막지 않을 때만 놓는다. */
  const row = (type, s, d, turn = 0, options) => {
    const p = at(s, d), hit = blocked(type, p.x, p.z, p.sea + turn);
    if (hit) { notes.push(`${type} (s ${s.toFixed(0)}, d ${d})는 ${hit.name} 때문에 놓지 않았다`); return null; }
    return along(type, s, d, turn, options);
  };
  const free = (s, zones) => !zones.some(([a, c]) => s > a && s < c);
  const SIDE = -Math.PI / 2;
  // 바다 쪽 줄: 17 m마다 가로등, 그 사이에 벤치 두 개
  const edgeZones = [[PLAZA_S - 9.8, PLAZA_S + 9.8], [61.5, 71.5]];
  for (let s = -200; s <= 206; s += 17) {
    if (Math.abs(s - PLAZA_S) > 12) row('lamp', s, D.edge);
    for (const [u, type] of [[5.2, 'bench'], [11.8, 'bench']]) { const q = s + u; if (q < SOUTH - 4 && free(q, edgeZones) && !STAIRS.some((g) => Math.abs(g - q) < 2.4)) row(type, q, D.edge - 0.85); }
  }
  for (const u of [-8.4, 8.4]) row('lamp', PLAZA_S + u, D.edge);
  // 육지 쪽 줄: 현수기, 화단, 나무 둘레 걸상이 번갈아 선다.
  const landZones = [[BAY.zone[0] - 2.4, BAY.zone[1] + 2.2], [PLAZA_S - 3.4, PLAZA_S + 3.4]];
  let turnOf = 0;
  for (let s = -198; s <= 204; s += 6.6) {
    const k = turnOf++;
    if (!free(s, landZones)) continue;
    if (k % 2 === 0) { row(`planter-${(k / 2) % 3}`, s, D.plant); continue; }
    row(`banner-${((k - 1) / 2) % 3}`, s, 6.55, SIDE);
  }
  // 나무: 야자수는 마당과 먹거리 앞에, 소나무는 그 바깥에 무리를 짓는다.
  const tree = (s, d, kind) => { const seat = row('tree-seat', s, d); if (!seat) return; if (typeof kind === 'string') put(kind, seat.x, seat.z, s * 2.1, { y: heightAt(seat.x, seat.z) }); else pines.push([seat.x, seat.z, kind[0], (s * 1.7) % 6.28, kind[1]]); };
  for (const [s, d, kind] of PALMS) tree(s, d, kind);
  for (const [s, d, type, scale] of PINES) tree(s, d, [type, scale]);
  // 마당으로 들어오는 어귀의 돌 말뚝과, 차가 넘어오지 못하게 막는 줄
  for (let i = 0; i < 4; i++) row('bollard', PLAZA_S - 2.7 + i * 1.8, 6.15);
  for (let s = BAY.zone[0] + 0.6; s < BAY.zone[1]; s += 2.35) row('bollard', s, BAY.zone[2] + 0.55);
  row('map-sign', 14.6, 9.7); row('bike-rack', 48.4, 7.9); row('bin', 13, 7.7); row('bin', -28.4, 10.2); row('bin', 52.4, 15.9, Math.PI); row('bin', -92, 15.9, Math.PI); row('bin', 118, 15.9, Math.PI); row('bin', -160, 15.9, Math.PI);
  row('foot-wash', 41.6, D.edge - 0.7, Math.PI); row('foot-wash', -69.6, D.edge - 0.7, Math.PI); row('foot-wash', 126.6, D.edge - 0.7, Math.PI);
  along('watch-chair', -47, 33.5); along('watch-chair', 92, 30);
  { const p = at(66.4, 14.1); put('canopy', p.x, p.z, p.sea); }
  for (const [type, s, turn] of [['stall-odeng', -44.6, 0.06], ['stall-hotteok', -49.4, -0.04], ['stall-goguma', -54.2, 0.08]]) row(type, s, 10.7, turn);
  row('snack-table', -47.2, 13.6, 0.4); row('snack-table', -52.4, 13.9, 2.2);
  { const [x, z] = turned(center.x, center.z, center.sea, 0, PLAZA.radius + TIER.run * plazaTiers + 1.25); put('arch', x, z, center.sea); }

  // ---------------------------------------------------------------- 산책로의 두 끝과 어항으로 가는 돌길
  for (const s of [NORTH + 1, SOUTH - 1]) { const p = at(s, D.sea); put('wing', p.x, p.z, p.sea, { y: LEVEL }); const [x, z] = turned(p.x, p.z, p.sea, 0, 1.8); box(x, z, 0.17, 3.7, p.sea); }
  path('flagstone', HARBOUR_PATH, { lift: 0.03, over: 0, half: 1.4, surface: 'rock', piece: 1 });
  path('flagstone', SOUTH_PATH, { lift: 0.03, over: 0, half: 1.4, surface: 'rock', piece: 1 });
  // 길에서 옆으로 o만큼 떨어진 자리. 양수는 북쪽 길에서는 바다, 남쪽 길에서는 도로 쪽이다.
  const beside = (line, i, o) => { const a = line[Math.min(i, line.length - 2)], c = line[Math.min(i, line.length - 2) + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]), tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l; return { x: a[0] - tz * o, z: a[1] + tx * o, tx, tz, along: Math.atan2(-tz, tx) }; };
  const pine = (p, kind, scale) => { if (locate(p.x, p.z).d < 7) return; pines.push([p.x, p.z, kind, (p.x * 1.7) % 6.28, scale]); disc(p.x, p.z, 0.3); };
  // 두 끝은 화단으로 마무리하고 길이 나가는 곳만 연다.
  row('planter-1', SOUTH - 0.8, 7, Math.PI / 2); row('planter-0', SOUTH - 0.8, 13.9, Math.PI / 2); row('planter-0', NORTH + 0.8, 8.6, Math.PI / 2); row('bollard', NORTH + 0.6, 11.3); row('bollard', NORTH + 0.6, 14.8); row('bollard', NORTH + 0.6, 16);
  for (let i = 3; i < HARBOUR_PATH.length - 8; i += 2) { const p = beside(HARBOUR_PATH, i, 2.4); put('rope-fence', p.x, p.z, p.along, { y: heightAt(p.x, p.z) }); box(p.x, p.z, 1, 0.08, p.along); }
  for (const [i, o, kind, scale] of [[8, 5.4, 0, 0.8], [15, 7.2, 2, 0.7], [25, 5.6, 1, 0.84], [33, 8, 0, 0.72], [41, 6, 2, 0.8], [52, 6.4, 1, 0.76]]) pine(beside(HARBOUR_PATH, i, -o), kind, scale);
  for (const i of [12, 29]) { const p = beside(HARBOUR_PATH, i, -2.2); put('bench', p.x, p.z, p.along); }
  for (const [i, o, kind, scale] of [[5, 5, 1, 0.78], [12, 6.4, 0, 0.84], [18, 5.2, 2, 0.72]]) pine(beside(SOUTH_PATH, i, -o), kind, scale);
  for (let i = 3; i < SOUTH_PATH.length - 2; i += 5) for (const o of [-1.85, 1.85]) { const p = beside(SOUTH_PATH, i, o); put('silk-lantern', p.x, p.z, Math.atan2(p.tz * Math.sign(o), -p.tx * Math.sign(o)), { y: heightAt(p.x, p.z) }); }
  for (const i of [6, 20, 34, 48, 62, 76]) { const a = HARBOUR_PATH[i], c = HARBOUR_PATH[i + 1]; if (!c) continue; const l = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l; put('lamp', a[0] + nx * 2, a[1] + nz * 2, Math.atan2(nx, nz)); }

  // ---------------------------------------------------------------- 민락 어항
  const yard = (l, out, type, turn = 0, options) => { const i = Math.max(0, Math.min(quayLine.length - 1, Math.round(l))), p = quayLine[i], sea = Math.atan2(-p.tz, p.tx); return put(type, p.x - p.tz * out, p.z + p.tx * out, sea + turn, options); };
  put('market', MARKET.x, MARKET.z, MARKET.heading, { y: heightAt(MARKET.x, MARKET.z) + 0.02 });
  const Q = quayLine.length;
  for (const l of [6, 14, 22, 30, 38]) if (l < Q) yard(l, -4.2, 'lamp', 0, { y: QUAY });
  yard(11, -5.6, 'crates', 0.1); yard(19, -6.6, 'net-pile', 0.7); yard(25, -6, 'crates', Math.PI + 0.2); yard(27.6, -8.2, 'drying-rack', 0.06); yard(30.5, -8, 'drying-rack', -0.05); yard(33, -6.4, 'net-pile', 2.2); yard(8, -6, 'buoys', 0.6); yard(35.5, -6.4, 'buoys', 2); yard(16.4, -3.4, 'life-ring', Math.PI, { y: QUAY }); yard(36, -3.4, 'life-ring', Math.PI, { y: QUAY });
  { const m = MOLE.x - MOLE.half; for (const z of [-318, -296, -276]) put('lamp', MOLE.x + 3.9, z, Math.PI / 2, { y: QUAY }); put('net-pile', m + 2.6, -309, 0.4, { y: QUAY }); put('crates', m + 1.6, -290, Math.PI / 2, { y: QUAY }); put('buoys', MOLE.x + 3.4, -286, 0.2, { y: QUAY }); put('bench', MOLE.x - 7.4, MOLE.to + 6.4, -0.75, { y: QUAY }); put('bench', MOLE.x + 5.6, MOLE.to + 8.2, 0.6, { y: QUAY }); }
  // 안벽과 방파제의 디딜 곳. 땅은 물가에서 끊기므로 콘크리트 위를 판으로 잇는다.
  for (let i = 0; i < quayLine.length - 1; i++) { const a = quayLine[i], c = quayLine[i + 1], l = Math.hypot(c.x - a.x, c.z - a.z), x = (a.x + c.x) / 2 + ((a.tz + c.tz) / 2) * 2.5, z = (a.z + c.z) / 2 - ((a.tx + c.tx) / 2) * 2.5, h = Math.atan2(-(c.z - a.z), c.x - a.x); deck(x, z, [l / 2 + 0.2, 2.5], h, QUAY, 'rock'); }
  /** 잔교와 비탈이 지나는 자리인가 */
  const gate = (x, z) => [[PIER, PIER.half, -PIER.length / 2, PIER.length / 2], ...PONTOONS.map((p) => [p, 0.78, -p.back, p.ahead])].some(([p, half, from, to]) => { const s = Math.sin(p.heading), c = Math.cos(p.heading), dx = x - p.x, dz = z - p.z, side = dx * c - dz * s, ahead = dx * s + dz * c; return Math.abs(side) < half + 0.3 && ahead > from - 1 && ahead < to; });
  // 물로 떨어지지 않게 안벽을 따라 막고, 잔교가 있는 곳만 비운다.
  for (let i = 0; i < quayLine.length - 1; i++) { const a = quayLine[i], c = quayLine[i + 1], l = Math.hypot(c.x - a.x, c.z - a.z); for (let k = 0; k < 8; k++) { const t = (k + 0.5) / 8, x = a.x + (c.x - a.x) * t + a.tz * 0.16, z = a.z + (c.z - a.z) * t - a.tx * 0.16; if (gate(x, z)) continue; box(x, z, l / 16 + 0.04, 0.14, Math.atan2(-(c.z - a.z), c.x - a.x)); } }
  { const { x, from, to, half, head } = MOLE; const end = to - 11; deck(x, (from + end) / 2, [half, (end - from) / 2 + 0.6], 0, QUAY, 'rock'); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI, w = head * 0.965; deck(x, to, [w * Math.cos(Math.PI / 12), w * Math.sin(Math.PI / 12)], a, QUAY, 'rock'); }
    box(x - half + 0.18, (from + 8 + end) / 2, 0.16, (end - from - 8) / 2, 0); box(x + half - 0.5, (from + end) / 2, 0.5, (end - from) / 2 + 0.6, 0);
    for (let k = 0; k < 30; k++) { const a = -Math.PI + Math.asin(half / head) + ((k + 0.5) / 30) * (TAU - 2 * Math.asin(half / head)); disc(x + Math.sin(a) * (head - 0.45), to + Math.cos(a) * (head - 0.45), a > -0.55 ? 1.45 - 0.05 : 0.95); } }
  { const { x, z, length: L, flat, half, y, heading } = PIER, slope = 5.2, spot = (lx, lz) => turned(x, z, heading, lx, lz);
    for (let k = 0; k < 8; k++) { const t = (k + 0.5) / 8, [px, pz] = spot(0, -L / 2 + flat + slope * t); deck(px, pz, [half - 0.05, slope / 16 + 0.05], heading, QUAY + (y - QUAY) * t * t * (3 - 2 * t)); }
    { const [px, pz] = spot(0, -L / 2 + flat / 2); deck(px, pz, [half, flat / 2 + 0.05], heading, QUAY + 0.02); }
    { const [px, pz] = spot(0, (flat + slope) / 2); deck(px, pz, [half - 0.05, (L - flat - slope) / 2], heading, y); }
    for (const s of [-1, 1]) { const [px, pz] = spot(s * (half - 0.06), flat / 2 + 0.4); box(px, pz, 0.13, (L - flat) / 2 - 0.4, heading); }
    { const [px, pz] = spot(0, L / 2 - 0.12); box(px, pz, half, 0.1, heading); const [qx, qz] = spot(1.15, 11.4); box(qx, qz, 0.3, 0.22, heading); }
    for (const [lx, lz] of PIER_LIGHTS) { const [px, pz] = spot(lx, lz); lights.push({ x: px, y: y + 1.1, z: pz, color: '#ffc890', power: 2.2, radius: 8 }); halos.push([px, y + 1.02, pz, 0.45]); disc(px, pz, 0.12); } }
  for (const { x, z, heading, back, ahead, ramp, half, y } of PONTOONS) {
    const spot = (lz, lx = 0) => turned(x, z, heading, lx, lz);
    for (let k = 0; k < 10; k++) { const [px, pz] = spot(-back + (ramp * (k + 0.5)) / 10 - 0.1); deck(px, pz, [0.72, ramp / 20 + 0.08], heading, QUAY + ((y - QUAY) * (k + 0.5)) / 10); }
    { const [px, pz] = spot((ahead - back + ramp) / 2); deck(px, pz, [half, (ahead + back - ramp) / 2], heading, y); }
    for (const s of [-1, 1]) { const [px, pz] = spot((ahead - back + ramp) / 2, s * (half - 0.05)); box(px, pz, 0.08, (ahead + back - ramp) / 2, heading); const [qx, qz] = spot(-back + ramp / 2, s * 0.78); box(qx, qz, 0.06, ramp / 2, heading); }
    { const [px, pz] = spot(ahead - 0.05); box(px, pz, half, 0.08, heading); const [lx, lz] = spot(ahead - 0.2, -half + 0.16); lights.push({ x: lx, y: y + 0.85, z: lz, color: '#ffc890', power: 1.8, radius: 7 }); halos.push([lx, y + 0.77, lz, 0.4]); }
  }

  // ---------------------------------------------------------------- 이기대 산책로
  {
    const ground = terrain.extent(LOOKOUT.x, LOOKOUT.z, [LOOKOUT_SIZE.w / 2, LOOKOUT_SIZE.d / 2 - 1], LOOKOUT.heading), y = Math.max(heightAt(LOOKOUT.x, LOOKOUT.z), heightAt(spots.telescope.x, spots.telescope.z)) + 0.04;
    const pieces = path('trail-deck', TRAIL, { lift: 0.03, over: 0.26, half: 1, last: y + LOOKOUT_SIZE.y - 0.265 });
    const openTo = (p, r) => [spots.mailbox, spots.swing].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < r);
    pieces.forEach((p, i) => {
      const y = p.y, c = Math.cos(p.heading), s = Math.sin(p.heading), side = (o) => [p.x + s * o, p.z + c * o];
      // 바다(북쪽)에는 난간, 땅 쪽에는 밧줄 울타리. 우체통과 그네로 드나드는 곳은 비운다.
      if (!openTo(p, 7)) { const [x, z] = side(-0.95); put('trail-rail', x, z, p.heading, { y: y + 0.26, pitch: p.pitch }); box(x, z, p.l / 2 + 0.02, 0.1, p.heading); }
      if (i > 1 && i < pieces.length - 2 && !openTo(p, 4.6)) { const [x, z] = side(1.5); put('rope-fence', x, z, p.heading, { y: heightAt(x, z), pitch: p.pitch }); box(x, z, p.l / 2, 0.08, p.heading); }
      if (i % 4 === 1) { const [x, z] = side(openTo(p, 5) ? 1.5 : 1.95); put('stone-lantern', x, z, p.heading, { y: heightAt(x, z) }); }
    });
    if (ground.high > y + LOOKOUT_SIZE.y) notes.push(`전망대 바닥보다 땅이 ${(ground.high - y - LOOKOUT_SIZE.y).toFixed(2)} m 높다`);
    put('lookout', LOOKOUT.x, LOOKOUT.z, LOOKOUT.heading, { y });
    const { w, d, cut } = LOOKOUT_SIZE; deck(LOOKOUT.x, LOOKOUT.z, [w / 2 - cut * 0.5, d / 2], LOOKOUT.heading, y + LOOKOUT_SIZE.y); { const [x, z] = turned(LOOKOUT.x, LOOKOUT.z, LOOKOUT.heading, 0, -cut / 2); deck(x, z, [w / 2, d / 2 - cut / 2], LOOKOUT.heading, y + LOOKOUT_SIZE.y); }
    const edge = lookoutEdge();
    edge.forEach((p, i) => { if (i < 2) return; const q = edge[(i + 1) % edge.length], [x, z] = turned(LOOKOUT.x, LOOKOUT.z, LOOKOUT.heading, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); box(x, z, Math.hypot(q[0] - p[0], q[1] - p[1]) / 2, 0.14, LOOKOUT.heading + Math.atan2(-(q[1] - p[1]), q[0] - p[0])); });
    for (const [lx, lz] of [[-3.9, -3.2], [3.9, -3.2]]) { const [x, z] = turned(LOOKOUT.x, LOOKOUT.z, LOOKOUT.heading, lx, lz); put('stone-lantern', x, z, LOOKOUT.heading, { y: y + LOOKOUT_SIZE.y }); }
    { const [x, z] = turned(LOOKOUT.x, LOOKOUT.z, LOOKOUT.heading, -2.6, 1.7); put('bench', x, z, LOOKOUT.heading, { y: y + LOOKOUT_SIZE.y }); }
  }

  // ---------------------------------------------------------------- 종각 언덕길
  {
    const run = STONE_STEP.run, line = KNOLL, half = STONE_STEP.width / 2, lengths = [0];
    for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const total = lengths.at(-1), spot = (l) => { let i = 1; while (i < line.length - 1 && lengths[i] < l) i++; const t = Math.max(0, Math.min(1, (l - lengths[i - 1]) / (lengths[i] - lengths[i - 1]))), a = line[i - 1], c = line[i], q = Math.hypot(c[0] - a[0], c[1] - a[1]); return { x: a[0] + (c[0] - a[0]) * t, z: a[1] + (c[1] - a[1]) * t, tx: (c[0] - a[0]) / q, tz: (c[1] - a[1]) / q }; };
    const ground = (l) => { const p = spot(l); return Math.max(...[-1, -0.5, 0, 0.5, 1].map((u) => heightAt(p.x - p.tz * u * half, p.z + p.tx * u * half))) + 0.05; };
    let l = 0, y = ground(0), k = 0;
    const tops = [[0, y]];
    while (l < total - 0.2) {
      const rise = Math.max(ground(l + run), ground(l + run / 2)) - y;
      if (rise < 0.05 && ground(Math.min(total, l + 1)) - y < 0.07) {
        // 평평한 곳은 넓적한 돌
        const p = spot(l + 0.5), h = Math.atan2(-p.tz, p.tx), next = Math.max(ground(l + 1), y - 0.12);
        put('flagstone', p.x, p.z, h, { y: (y + next) / 2, pitch: Math.atan2(next - y, 1) }); deck(p.x, p.z, [0.52, half], h, (y + next) / 2, 'rock');
        y = next; l += 1;
      } else {
        const p = spot(l + run / 2), h = Math.atan2(-p.tz, p.tx);
        y = Math.min(y + 0.17, Math.max(y, ground(l + run)));
        put(`stone-step-${k++ % 3}`, p.x, p.z, h, { y }); deck(p.x, p.z, [run / 2 + 0.02, half], h, y, 'rock'); l += run;
      }
      tops.push([l, y]);
    }
    const topAt = (q) => { let i = 1; while (i < tops.length - 1 && tops[i][0] < q) i++; const [a, b] = [tops[i - 1], tops[i]], t = Math.max(0, Math.min(1, (q - a[0]) / (b[0] - a[0] || 1))); return a[1] + (b[1] - a[1]) * t; };
    // 청사초롱은 4 m마다 길 양쪽에, 낮은 돌담은 언덕 위쪽에만 두른다.
    for (let q = 2; q < total - 1.2; q += 4.1) for (const s of [-1, 1]) { const p = spot(q), x = p.x - p.tz * s * (half + 0.42), z = p.z + p.tx * s * (half + 0.42); put('silk-lantern', x, z, Math.atan2(p.tz * s, -p.tx * s), { y: Math.max(heightAt(x, z), topAt(q) - 0.25) }); }
    for (let q = total * 0.42; q < total - 2; q += 2) for (const s of [-1, 1]) {
      const p = spot(q + 1), x = p.x - p.tz * s * (half + 0.95), z = p.z + p.tx * s * (half + 0.95), h = Math.atan2(-p.tz, p.tx);
      if (Math.hypot(x - spots.benchHill.x, z - spots.benchHill.z) < 3.4) continue;
      const y0 = topAt(q), y1 = topAt(q + 2); put(`stone-wall-${Math.round(q) % 2}`, x, z, h, { y: Math.min(heightAt(x, z), (y0 + y1) / 2) + 0.05, pitch: Math.atan2(y1 - y0, 2) }); box(x, z, 1, 0.24, h);
    }
    for (const a of [0.55, 1.75, -0.65, -1.85, 2.9]) { const x = spots.bell.x + Math.sin(spots.bell.heading + a) * 6.4, z = spots.bell.z + Math.cos(spots.bell.heading + a) * 6.4; put('silk-lantern', x, z, spots.bell.heading + a + Math.PI); }
  }

  // ---------------------------------------------------------------- 산책로의 바닥
  const line = [];
  for (let s = NORTH - 1, n = Math.round((SOUTH - NORTH + 2) / 2), i = 0; i <= n; i++) { const f = frame(s + ((SOUTH - NORTH + 2) * i) / n); line.push([f.x, f.z, f.nx, f.nz, s + ((SOUTH - NORTH + 2) * i) / n]); }
  const promenade = { line, from: D.land, to: D.stone + 0.03, bay: BAY.zone, marks: BAY.marks, sun: SUN };

  const round = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(round) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, q]) => [k, round(q)])) : v);
  return { data: round({ buildings, items, near: 42, reach: 60, tetrapods: tetrapodPlaces(), colliders, platforms, lights, smoke, pines, promenade, contacts, halos }), notes, plazaTiers };
}

/** 해맞이 마당의 가운데 */
export const PLAZA_S = 3;
/** 모래로 내려가는 디딤단의 자리 */
export const STAIRS = [-184, -146, -110, -72, -24, 46, 84, 122, 160, 196];
const PALMS = [[-4.4, 8.3, 'palm-1'], [10.4, 8.3, 'palm-0'], [-63.4, 9.6, 'palm-1'], [-68.2, 8.6, 'palm-0'], [55.4, 8.7, 'palm-1'], [59.6, 9.8, 'palm-0'], [-122, 8.9, 'palm-1'], [-126.4, 9.9, 'palm-0'], [140, 9, 'palm-0']];
/** [s, d, 종류, 크기] */
const PINES = [[-16.4, 8.6, 0, 0.74], [-21, 9.6, 2, 0.62], [-79.4, 8.7, 1, 0.78], [-83.8, 9.9, 0, 0.64], [-101, 8.8, 2, 0.8], [79.6, 8.7, 0, 0.8], [84, 9.9, 1, 0.64], [101.5, 8.8, 2, 0.78], [116.6, 8.9, 0, 0.72], [121, 10, 1, 0.6], [164, 8.8, 2, 0.8], [168.6, 10, 0, 0.66], [186, 8.8, 1, 0.76], [-141, 8.8, 0, 0.78], [-145.6, 10, 2, 0.62], [-167, 8.8, 1, 0.8], [-186, 8.8, 2, 0.74]];
/** 가족 버스와 오픈카가 서는 자리 */
const BAY = { zone: [22.6, 43.2, 10.2], marks: [22.7, 33.4, 43.1] };
/** 해 무늬 */
const SUN = [PLAZA_S, 13, 2.7];
