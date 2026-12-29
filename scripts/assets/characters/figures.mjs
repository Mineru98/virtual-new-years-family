/** 식구들의 설계. 원래 모델에서 남길 부분과 체형을 고르고, 머리 모양과 옷, 소품을 빚는다. */
import { brows, crease, forehead, glasses, moustache } from './face.mjs';
import { beret, earFlaps, earMuffs, flatCap, fluff } from './hats.mjs';
import { auntHair, dadHair, daughterHair, grandmaHair, momHair, uncleHair } from './styles.mjs';
import { V } from './sculpt.mjs';
import { slice, backpack, camera, headphones, hood, neck, pufferJacket, quiltedVest, rollNeck, shawl } from './wear.mjs';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** 원래 모델의 부분에 색 번호를 붙인다. mean이 0이면 텍스처의 색을 그대로 쓴다. */
const dye = (name, mean, { gloss = 0, band = false, cut = false, skin = false } = {}) => (_, names) => [names.indexOf(name) + (band ? 16 : 0) + (cut ? 32 : 0) + (skin ? 64 : 0), mean, Math.round(gloss * 255)];

const part = (name, pick, color, region = 'rest', thin = null, ratios = null) => ({ name, pick: [pick].flat(), dye: color, region, thin, ratios });

/** 번호는 components()가 나눈 덩어리의 순서이다(inspect와 measure로 확인했다). */
export const basePlan = {
  a: [
    part('head', 0, dye('skin', 0, { skin: true }), 'head', null, [0.5, 0.7, 0.8]),
    part('eyes', [1, 2], dye('plain', 0, { gloss: 0.82 }), 'eye', null, [0.3, 0.4, 0.18]),
    part('ears', [3, 4], dye('skin', 0, { skin: true }), 'head'),
    part('nape', 5, dye('hair', 38, { skin: true })),
    part('napeTips', range(6, 13), dye('hair', 38, { cut: true })),
    part('sideHair', range(14, 28), dye('hair', 37, { cut: true })),
    part('fringe', range(29, 36), dye('hair', 37, { cut: true })),
    part('hat', [37, 38], dye('hat', 113)),
    part('pompom', 39, dye('trim', 240)),
    part('pompomFur', range(40, 112), dye('trim', 240, { cut: true }), 'rest', [1, 2, 99]),
    part('sweater', 113, dye('main', 61, { band: true }), 'torso', null, [1, 0.55, 0.8]),
    part('cuffs', [114, 117], dye('main', 62)),
    part('mittens', [115, 116, 118, 119], dye('mitten', 89)),
    part('scarf', [120, 121, 124], dye('scarf', 89)),
    part('scarfTail', [125], dye('scarf', 89)),
    part('scarfFringe', range(126, 133), dye('scarf', 88), 'rest', [1, 2, 99]),
    part('trousers', 134, dye('trousers', 46)),
    part('soles', [135, 138], dye('shoes', 0)),
    part('boots', [136, 139], dye('shoes', 70)),
    part('bootCuffs', [137, 140], dye('shoes', 92)),
  ],
  b: [
    part('head', 0, dye('skin', 0, { skin: true }), 'head', null, [0.5, 0.7, 0.8]),
    part('eyes', [1, 2], dye('plain', 0, { gloss: 0.82 }), 'eye', null, [0.3, 0.4, 0.18]),
    part('lashes', range(3, 6), dye('plain', 0, { cut: true }), 'eye'),
    part('hat', [7, 8], dye('hat', 211)),
    part('pompom', 9, dye('accent', 89)),
    part('pompomFur', range(10, 72), dye('accent', 89, { cut: true }), 'rest', [1, 2, 99]),
    part('coat', [73, 157], dye('main', 89), 'torso'),
    part('cuffs', [74, 95], dye('trim', 233)),
    part('cuffFur', [...range(75, 92), ...range(96, 113)], dye('trim', 228, { cut: true }), 'rest', [1, 2, 99]),
    part('mittens', [93, 94, 114, 115], dye('mitten', 62)),
    part('hem', 116, dye('trim', 233), 'torso'),
    part('hemFur', range(117, 156), dye('trim', 228, { cut: true }), 'torso', [1, 2, 99]),
    part('toggles', range(158, 181), dye('plain', 0), 'torso'),
    part('scarf', [182, 183, 186], dye('scarf', 62)),
    part('scarfTail', [187], dye('scarf', 62)),
    part('scarfFringe', range(188, 195), dye('scarf', 62), 'rest', [1, 2, 99]),
    part('trousers', 196, dye('trousers', 48)),
    part('soles', [197, 216], dye('shoes', 0)),
    part('boots', [198, 217], dye('shoes', 92)),
    part('bootCuffs', [199, 218], dye('trim', 234)),
    part('bootFur', [...range(200, 215), ...range(219, 234)], dye('trim', 228, { cut: true }), 'rest', [1, 2, 99]),
    part('longHair', range(235, 249), dye('hair', 49, { cut: true })),
    part('sideHair', range(250, 259), dye('hair', 49, { cut: true })),
    part('bangs', range(260, 265), dye('hair', 49, { cut: true })),
  ],
};

const manly = ['head', 'eyes', 'ears', 'nape', 'napeTips', 'sideHair', 'fringe', 'hat', 'pompom', 'pompomFur', 'sweater', 'cuffs', 'mittens', 'scarf', 'scarfTail', 'scarfFringe', 'trousers', 'soles', 'boots', 'bootCuffs'];
const womanly = ['head', 'eyes', 'lashes', 'hat', 'pompom', 'pompomFur', 'coat', 'cuffs', 'cuffFur', 'mittens', 'hem', 'hemFur', 'toggles', 'scarf', 'scarfTail', 'scarfFringe', 'trousers', 'soles', 'boots', 'bootCuffs', 'bootFur', 'longHair', 'sideHair', 'bangs'];

const without = (parts, ...names) => parts.filter((name) => !names.includes(name));
/** 머리 뼈를 원점으로 만든 것을 제자리로 옮긴다. */
const onHead = (body, pieces) => pieces.flat(Infinity).map((piece) => piece.move((p) => p.add(body.head)));

const bareMan = without(manly, 'hat', 'pompom', 'pompomFur', 'fringe');
const bareWoman = without(womanly, 'hat', 'pompom', 'pompomFur', 'longHair', 'sideHair', 'bangs');

export const figurePlans = {
  grandpa: {
    base: 'a', parts: without(bareMan, 'scarfTail', 'scarfFringe', 'sweater'), behind: ['sweater'], shape: { eye: 0.92, belly: 0.03, cheek: 0.02 },
    make: (body) => [onHead(body, [flatCap(), forehead(body, 60), brows(body, { inner: [0.05, 0.194], outer: [0.122, 0.186], arch: 0.01, width: 0.008, thick: 0.007, bushy: 4 }), glasses(body), moustache(body), crease(body, [[0.128, 0.13], [0.146, 0.124], [0.16, 0.114]]), crease(body, [[0.13, 0.142], [0.148, 0.142], [0.163, 0.138]])]), quiltedVest(body), slice(body, 'sweater', (p, w) => w > 0.35 || (p.z > 0.02 && p.y > 0.6 && Math.abs(p.x) < 0.13) || p.y < 0.41, { dye: 'main', mean: 61, band: true, keepAt: 1 }), slice(body, 'sweater', (p, w) => w > 0.35, { dye: 'main', mean: 61, far: true }), slice(body, 'sweater', (p, w) => w <= 0.5 && !(p.z > 0 && p.y > 0.72 && Math.abs(p.x) < 0.07), { dye: 'over', mean: 61, far: true }), slice(body, 'sweater', (p) => p.z > 0 && p.y > 0.66 && Math.abs(p.x) < 0.08, { dye: 'main', mean: 61, far: true })],
  },
  grandma: {
    base: 'b', parts: without(bareWoman, 'toggles', 'scarf', 'scarfTail', 'scarfFringe', 'coat'), behind: ['coat'], shape: { eye: 0.92, cheek: 0.03 },
    make: (body) => [onHead(body, [grandmaHair(body), forehead(body), brows(body, { inner: [0.056, 0.19], outer: [0.116, 0.184], arch: 0.009, width: 0.0042, thick: 0.003 }), crease(body, [[0.128, 0.13], [0.146, 0.124], [0.16, 0.114]]), crease(body, [[0.13, 0.142], [0.148, 0.142], [0.163, 0.138]])]), shawl(body), slice(body, 'coat', (p, w) => p.y < (w > 0.4 ? 0.63 : 0.6), { dye: 'main', mean: 89 })],
  },
  dad: {
    base: 'a', parts: without(bareMan, 'scarf', 'scarfTail', 'scarfFringe', 'sweater', 'napeTips'), behind: ['sweater'], shape: { shoulder: 0.05 },
    make: (body) => [onHead(body, [dadHair(), forehead(body), brows(body, { width: 0.0066, arch: 0.009 })]), rollNeck(), pufferJacket(body), slice(body, 'sweater', (p) => p.z > 0.02 && Math.abs(p.x) < 0.1, { dye: 'main', mean: 61, band: true, keepAt: 1 }), slice(body, 'sweater', (p) => !(p.z > 0 && Math.abs(p.x) < 0.035), { dye: 'over', mean: 61, far: true }), slice(body, 'sweater', (p) => p.z > 0 && Math.abs(p.x) < 0.04, { dye: 'main', mean: 61, far: true }), camera(body)],
  },
  mom: {
    base: 'b', parts: bareWoman, shape: {},
    make: (body) => [onHead(body, [momHair(), beret(), forehead(body), brows(body, { inner: [0.056, 0.192], outer: [0.12, 0.186], arch: 0.012, width: 0.0045, thick: 0.003 })])],
  },
  uncle: {
    base: 'a', parts: without(bareMan, 'scarf', 'scarfTail', 'scarfFringe', 'napeTips'), shape: {},
    make: (body) => [onHead(body, [uncleHair(), forehead(body), brows(body, { width: 0.0066, arch: 0.012, inner: [0.054, 0.188], outer: [0.12, 0.19] })]), neck(), hood(body), headphones(body), backpack(body)],
  },
  aunt: {
    base: 'b', parts: bareWoman, shape: { eye: 1.04 },
    make: (body) => [onHead(body, [auntHair(), earMuffs(), forehead(body), brows(body, { inner: [0.056, 0.186], outer: [0.118, 0.182], arch: 0.009, width: 0.004, thick: 0.003 })])],
  },
  elderSon: {
    base: 'a', parts: without(bareMan, 'scarfTail', 'scarfFringe', 'napeTips'), shape: { eye: 1.06, cheek: 0.02 },
    make: (body) => [onHead(body, [dadHair(), forehead(body), brows(body, { inner: [0.056, 0.188], outer: [0.12, 0.187], arch: 0.009, width: 0.006 })]), backpack(body)],
  },
  elderDaughter: {
    base: 'b', parts: without(womanly, 'toggles'), shape: { eye: 1.09, cheek: 0.02 },
    make: (body) => [onHead(body, [brows(body, { inner: [0.056, 0.184], outer: [0.118, 0.18], arch: 0.009, width: 0.004, thick: 0.003 })])],
  },
  son: {
    base: 'a', parts: without(manly, 'scarfTail', 'scarfFringe'), shape: { eye: 1.14, eyeUp: -0.006, eyeOut: 0.004, cheek: 0.055 },
    make: (body) => [onHead(body, [earFlaps(), brows(body, { inner: [0.062, 0.184], outer: [0.116, 0.184], arch: 0.008, width: 0.0055 })])],
  },
  daughter: {
    base: 'b', parts: without(womanly, 'longHair', 'sideHair', 'pompom', 'pompomFur', 'scarfTail', 'scarfFringe'), shape: { eye: 1.16, eyeUp: -0.006, eyeOut: 0.004, cheek: 0.055 },
    make: (body) => [onHead(body, [daughterHair(), [1, -1].flatMap((side) => fluff(V(side * 0.165, 0.44, -0.01), 0.062, { dye: 'accent', patch: 'fur', count: 30, seed: side + 3 })), brows(body, { inner: [0.062, 0.18], outer: [0.112, 0.178], arch: 0.008, width: 0.0042, thick: 0.003 })])],
  },
  youngerSon: {
    base: 'a', parts: without(manly, 'scarfTail', 'scarfFringe'), shape: { eye: 1.2, eyeUp: -0.01, eyeOut: 0.006, cheek: 0.075, belly: 0.02 },
    make: (body) => [onHead(body, [brows(body, { inner: [0.064, 0.18], outer: [0.11, 0.181], arch: 0.006, width: 0.005 })])],
  },
  youngerDaughter: {
    base: 'b', parts: without(bareWoman, 'scarfTail', 'scarfFringe', 'toggles'), shape: { eye: 1.22, eyeUp: -0.01, eyeOut: 0.006, cheek: 0.075 },
    make: (body) => [onHead(body, [momHair(), forehead(body), [1, -1].flatMap((side) => fluff(V(side * 0.15, 0.36, -0.02), 0.058, { dye: 'accent', patch: 'fur', count: 30, seed: side + 5 })), brows(body, { inner: [0.062, 0.178], outer: [0.108, 0.176], arch: 0.006, width: 0.0038, thick: 0.003 })])],
  },
};
