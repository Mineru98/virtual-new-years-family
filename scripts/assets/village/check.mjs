/** 겹침, 도로와의 거리, 터의 기울기, 놀거리 자리를 확인한다. */
export function check(TYPES, { buildings, items, nearest, heightAt, spots, pouchSpots }) {
  const notes = [], corners = (b, grow = 0) => { const t = TYPES[b.type], s = b.scale ?? 1, c = Math.cos(b.heading), k = Math.sin(b.heading); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = (t.center[0] + u * (t.half[0] + grow)) * s, z = (t.center[1] + v * (t.half[1] + grow)) * s; return [b.x + x * c + z * k, b.z - x * k + z * c]; }); };
  const apart = (A, B) => [A, B].some((P) => P.some((p, i) => { const q = P[(i + 1) % 4], ax = q[1] - p[1], az = p[0] - q[0], f = (M) => M.map(([x, z]) => x * ax + z * az), a = f(A), b = f(B); return Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a); }));
  const inside = (b, x, z, grow) => { const t = TYPES[b.type], c = Math.cos(b.heading), k = Math.sin(b.heading), dx = x - b.x, dz = z - b.z, lx = dx * c - dz * k - t.center[0], lz = dx * k + dz * c - t.center[1]; return Math.abs(lx) < t.half[0] + grow && Math.abs(lz) < t.half[1] + grow; };
  buildings.forEach((b, i) => {
    const P = corners(b), name = `${b.type}#${i} (${b.x.toFixed(0)}, ${b.z.toFixed(0)})`;
    buildings.slice(i + 1).forEach((o, j) => { if (!apart(corners(b, 0.7), corners(o, 0.7))) notes.push(`${name}와 ${o.type}#${i + 1 + j}가 가깝다`); });
    const edge = Math.min(...P.map(([x, z], k) => { const q = P[(k + 1) % 4]; return Math.min(...[0, 0.25, 0.5, 0.75].map((t) => nearest(x + (q[0] - x) * t, z + (q[1] - z) * t)[0])); }));
    if (edge < 6) notes.push(`${name} 도로 중심에서 ${edge.toFixed(1)} m`);
    const h = P.map(([x, z]) => heightAt(x, z)), rough = Math.max(...h) - Math.min(...h);
    if (rough > 2.2) notes.push(`${name} 터의 높이 차 ${rough.toFixed(1)} m`);
    if (Math.min(...h) < 1.2) notes.push(`${name} 물가 ${Math.min(...h).toFixed(1)} m`);
    for (const s of [...Object.entries(spots), ...pouchSpots.map((p, k) => [`복주머니${k + 1}`, p])]) if (inside(b, s[1].x, s[1].z, 2)) notes.push(`${name}가 ${s[0]}을 막는다`);
    items.forEach((o) => { if (inside(b, o.x, o.z, o.type === 'flower-box' ? -0.1 : 0.25)) notes.push(`${name} 안에 ${o.type} (${o.x.toFixed(0)}, ${o.z.toFixed(0)})`); });
  });
  items.forEach((o) => {
    const d = nearest(o.x, o.z)[0];
    if (d < 4.7 && !['boardwalk'].includes(o.type) && o.y === undefined) notes.push(`${o.type} (${o.x.toFixed(0)}, ${o.z.toFixed(0)}) 도로 중심에서 ${d.toFixed(1)} m`);
    if (o.y === undefined && heightAt(o.x, o.z) < 0.4) notes.push(`${o.type} (${o.x.toFixed(0)}, ${o.z.toFixed(0)}) 물속`);
    if (!['boardwalk', 'rail-post'].includes(o.type)) for (const [k, s] of Object.entries(spots)) if (Math.hypot(s.x - o.x, s.z - o.z) < 2.4) notes.push(`${o.type}가 ${k}과 가깝다`);
  });
  return notes;
}
