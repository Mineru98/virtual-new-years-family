import { Color, Vector3 } from 'three';
import type { FigureId } from '../family';

/** 꼭짓점마다 적혀 있는 색 번호. 빌드 스크립트(scripts/assets/characters/build-figures.mjs)의 번호와 같다. */
export const DYES = ['plain', 'main', 'scarf', 'hat', 'mitten', 'hair', 'trim', 'accent', 'skin', 'trousers', 'shoes', 'frame', 'metal', 'over', 'leather', 'cream'] as const;

export type Dye = (typeof DYES)[number];

/** 색마다 어울리는 네 가지 색조: 겉옷, 밝은 색, 짙은 색, 포인트 */
const shades: readonly (readonly [main: string, soft: string, deep: string, accent: string])[] = [
  ['#b9363b', '#f0dfca', '#6a2632', '#e0a84a'],
  ['#2f5788', '#d3dfe8', '#22344f', '#dba262'],
  ['#dc832a', '#f5e4c8', '#7d4526', '#3f7f7c'],
  ['#42734f', '#e9e2c9', '#2a4636', '#c65a42'],
  ['#d4839a', '#f7e8e3', '#8b4a66', '#8ba487'],
  ['#d7ab36', '#f6ebce', '#7a5c2c', '#56708f'],
  ['#5c98b7', '#eaf0ec', '#305670', '#e59f68'],
  ['#4c4854', '#dcd6cf', '#2b2931', '#b9545c'],
];
const MAIN = 0;
const SOFT = 1;
const DEEP = 2;
const ACCENT = 3;

type Choice = number | string;

/** 모습마다 다른 색 배합. 숫자는 그 사람의 색에서 고르고, 색 이름은 누구나 같은 색이다. */
const outfits: Record<FigureId, Partial<Record<Dye, Choice>>> = {
  grandpa: { main: SOFT, over: MAIN, scarf: DEEP, hat: DEEP, mitten: DEEP, hair: '#f6f4f0', trousers: '#6e6353', shoes: '#5d4636', accent: ACCENT },
  grandma: { main: MAIN, over: SOFT, scarf: SOFT, hat: SOFT, mitten: DEEP, hair: '#d9d7d6', trousers: '#5c5148', shoes: '#6a4a3a', accent: ACCENT },
  dad: { main: SOFT, over: MAIN, scarf: DEEP, hat: DEEP, mitten: DEEP, hair: '#231c1a', trousers: '#36425c', shoes: '#7a4f33', accent: ACCENT },
  mom: { main: MAIN, over: SOFT, scarf: SOFT, hat: DEEP, mitten: DEEP, hair: '#5b3325', trousers: '#463a44', shoes: '#8a5636', accent: ACCENT },
  uncle: { main: MAIN, over: DEEP, scarf: SOFT, hat: SOFT, mitten: DEEP, hair: '#4a3022', trousers: '#4b5160', shoes: '#c9bfae', accent: ACCENT },
  aunt: { main: MAIN, over: SOFT, scarf: SOFT, hat: SOFT, mitten: DEEP, hair: '#3a2722', trousers: '#3b3a44', shoes: '#7f4d33', accent: ACCENT },
  elderSon: { main: SOFT, over: DEEP, scarf: MAIN, hat: DEEP, mitten: MAIN, hair: '#2a211e', trousers: '#3f4a63', shoes: '#d8cdbb', accent: MAIN, leather: MAIN },
  elderDaughter: { main: MAIN, over: SOFT, scarf: SOFT, hat: SOFT, mitten: SOFT, hair: '#4a2c20', trousers: '#4a4450', shoes: '#8f5a37', accent: MAIN },
  son: { main: MAIN, over: SOFT, scarf: ACCENT, hat: DEEP, mitten: ACCENT, hair: '#35261f', trousers: '#5d5a52', shoes: '#96602f', accent: ACCENT },
  daughter: { main: MAIN, over: SOFT, scarf: ACCENT, hat: SOFT, mitten: SOFT, hair: '#6a3f28', trousers: '#6b4f5b', shoes: '#a4683c', accent: ACCENT },
  youngerSon: { main: ACCENT, over: MAIN, scarf: MAIN, hat: MAIN, mitten: MAIN, hair: '#5a3d2a', trousers: '#7a6a52', shoes: '#b27a42', accent: SOFT, trim: SOFT },
  youngerDaughter: { main: SOFT, over: MAIN, scarf: MAIN, hat: MAIN, mitten: MAIN, hair: '#7d4c30', trousers: MAIN, shoes: '#b27a42', accent: MAIN, trim: MAIN },
};

const common: Record<Dye, Choice> = {
  plain: '#ffffff', main: MAIN, scarf: SOFT, hat: DEEP, mitten: DEEP, hair: '#33241e', trim: '#f3ece2', accent: ACCENT, skin: '#ffffff',
  trousers: '#3a3f50', shoes: '#7b5136', frame: '#2b2321', metal: '#c9a25a', over: SOFT, leather: '#7a5034', cream: '#efe4d2',
};

/** 어르신은 살빛이 조금 더 차분하고, 아이는 더 발그레하다. 텍스처의 살빛에 곱한다. */
const complexion: Partial<Record<FigureId, string>> = { grandpa: '#f6ece2', grandma: '#fbf0e8', dad: '#f7ece0', uncle: '#faf0e4' };

const color = new Color();

/** 셰이더에 넘길 색 열여섯 개를 into에 쓴다. */
export function dyeInto(into: Vector3[], figure: FigureId, tint: number): void {
  const shade = shades[tint] ?? shades[0];
  DYES.forEach((dye, i) => {
    const choice = (dye === 'skin' ? complexion[figure] : outfits[figure][dye]) ?? common[dye];
    color.set(typeof choice === 'number' ? shade[choice] : choice);
    into[i].set(color.r, color.g, color.b);
  });
}
