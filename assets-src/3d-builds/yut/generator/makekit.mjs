/** 놀이 소품의 kit.json을 만든다. 사용법: node makekit.mjs */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const home = fileURLToPath(new URL('../..', import.meta.url));
const write = (name, kit) => { mkdirSync(`${home}/${name}`, { recursive: true }); writeFileSync(`${home}/${name}/kit.json`, JSON.stringify(kit, null, 1) + '\n'); };
const cloth = { rough: 0.92, pattern: 'fabric' }, wood = { rough: 0.5, pattern: 'wood' }, straw = { rough: 0.95, pattern: 'rope' };
const sticks = [1, 2, 3, 4];
write('yut', {
  parts: Object.fromEntries(sticks.map((i) => [`stick-${i}`, { pivot: [(i - 2.5) * 0.06, 0.009, 0] }])),
  bodies: [
    ...sticks.flatMap((i) => [{ match: `stick_${i}`, part: `stick-${i}`, ...wood, tol: 0.0005 }, { match: `burn_back_${i}`, part: `stick-${i}`, rough: 0.7, tol: 0.0006 }]),
    ...[1, 2, 3].map((i) => ({ match: `burn_front_${i}`, part: `stick-${i + 1}`, rough: 0.7, tol: 0.0002 })), { match: 'mark', part: 'stick-1', rough: 0.6, tol: 0.0002 }],
  wholeTol: true, ao: { distance: 0.05, samples: 64, strength: 0.6, separate: true, floor: null } });
write('yut-board', {
  parts: { board: {} },
  bodies: [{ match: 'base', part: 'board', ...wood, tol: 0.0016, maxEdge: 0.8 }, { match: '*', part: 'board', ...cloth, tol: 0.0004 }],
  wholeTol: true, cull: true, ao: { distance: 0.06, samples: 64, strength: 0.7, floor: null } });
write('yut-mat', {
  parts: { mat: {} },
  bodies: [{ match: 'cushion_*', part: 'mat', ...cloth, tol: 0.0034 }, { match: 'trim_*', part: 'mat', ...cloth, tol: 0.0056 }, { match: 'stitches', part: 'mat', rough: 0.95, tol: 0.001 }, { match: 'rib_*', part: 'mat', ...straw, tol: 0.0014, maxEdge: 1.8 }, { match: '*', part: 'mat', ...straw, tol: 0.003 }],
  wholeTol: true, cull: true, ao: { distance: 0.25, samples: 96, strength: 0.9, floor: null } });
write('yut-piece', {
  parts: { blue: { pivot: [-0.08, 0, 0] }, red: { pivot: [0.08, 0, 0] } },
  bodies: ['blue', 'red'].flatMap((team, i) => [
    { match: `coat_${team}`, part: team, rough: 0.35, pattern: 'paint', tol: 0.0014 }, { match: `gold_${team}`, part: team, rough: 0.3, metal: 0.6, tol: 0.0022 },
    { match: `wool_${i + 1}`, part: team, rough: 0.75, tol: 0.0023 }, { match: `horns_${i + 1}`, part: team, rough: 0.45, tol: 0.0014 }, { match: `eyes_${i + 1}`, part: team, rough: 0.2, tol: 0.0004 },
    { match: `face_${i + 1}`, part: team, rough: 0.6, tol: 0.0016 }, { match: `*_${i + 1}`, part: team, rough: 0.6, tol: 0.0013 }]),
  wholeTol: true, cull: true, ao: { distance: 0.05, samples: 96, strength: 0.85, separate: true, floor: null } });
write('envelope', {
  parts: { envelope: {} },
  bodies: [{ match: 'paper', part: 'envelope', ...cloth, tol: 0.0004 }, { match: 'flap', part: 'envelope', ...cloth, tol: 0.0004 }, { match: 'gold', part: 'envelope', rough: 0.3, metal: 0.8, tol: 0.0004 }, { match: 'words', part: 'envelope', rough: 0.7, tol: 0.0002 }, { match: '*', part: 'envelope', rough: 0.45, tol: 0.0006 }],
  wholeTol: true, ao: { distance: 0.03, samples: 96, strength: 0.8, floor: null } });
write('photo-frame', {
  parts: { frame: {} },
  bodies: [{ match: 'petals', part: 'frame', rough: 0.6, tol: 0.0082 }, { match: 'stamens', part: 'frame', rough: 0.7, tol: 0.005 }, { match: 'leaves', part: 'frame', rough: 0.4, tol: 0.006 }, { match: 'words', part: 'frame', rough: 0.4, emissive: 0.12, tol: 0.004 }, { match: 'gold', part: 'frame', rough: 0.25, metal: 0.9, tol: 0.006 }, { match: 'panel', part: 'frame', rough: 0.4, pattern: 'paint', tol: 0.002, maxEdge: 0.5 }, { match: 'wave_*', part: 'frame', rough: 0.45, pattern: 'paint', tol: 0.002 }, { match: '*', part: 'frame', ...wood, tol: 0.002, maxEdge: 0.7 }],
  wholeTol: true, cull: true, ao: { distance: 0.35, samples: 128, strength: 0.9, floor: null } });
