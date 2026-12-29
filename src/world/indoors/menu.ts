import type { PictureName } from './pictures';
import type { RoomKind, RoomSite } from './site';

/** 먹는 방법: sip 마시기, bite 베어 먹기, dish 상에 놓고 먹기, hold 들고 다니기 */
export type Manner = 'sip' | 'bite' | 'dish' | 'hold';

export type Shape = 'mug' | 'glass' | 'bread' | 'cake' | 'cone' | 'bowl' | 'plate' | 'cup' | 'bag' | 'orange' | 'pack' | 'bouquet' | 'doll' | 'note';

export interface Treat {
  name: string;
  note: string;
  shape: Shape;
  color: string;
  manner: Manner;
  /** 차림표에 적는 값(천 원) */
  cost: string;
}

const treat = (name: string, note: string, shape: Shape, color: string, manner: Manner, cost = ''): Treat => ({ name, note, shape, color, manner, cost });

/** 순서가 곧 다른 화면에 보내는 번호이다. 새것은 맨 뒤에 더한다. */
export const treats: readonly Treat[] = [
  treat('따뜻한 코코아', '마시멜로 두 개를 띄웠어요', 'mug', '#5a3420', 'sip', '4.5'),
  treat('해돋이 라떼', '첫 해처럼 노란 거품', 'mug', '#e0a458', 'sip', '5.0'),
  treat('유자차', '새콤달콤하고 따뜻해요', 'mug', '#e8b83a', 'sip', '4.8'),
  treat('딸기 우유', '아이들이 좋아해요', 'glass', '#f2a0b0', 'sip', '4.8'),
  treat('소금빵', '겉은 바삭, 속은 촉촉', 'bread', '#c98a42', 'bite', '3.2'),
  treat('단팥빵', '팥이 가득 들었어요', 'bread', '#a8642c', 'bite', '2.8'),
  treat('해돋이 케이크', '한 조각에 딸기 하나', 'cake', '#f7efe2', 'bite', '6.5'),
  treat('바닐라 아이스크림', '겨울에 먹어야 제맛', 'cone', '#f6e7c8', 'bite', '4.0'),
  treat('딸기 아이스크림', '분홍빛 두 스쿱', 'cone', '#f29ab0', 'bite', '4.0'),
  treat('돼지국밥', '부산에 왔으면 한 그릇', 'bowl', '#e9dcc0', 'dish', '9.0'),
  treat('떡만둣국', '새해에는 역시 떡국', 'bowl', '#f1ead6', 'dish', '8.5'),
  treat('떡볶이', '조금 매워요', 'plate', '#c8381f', 'dish', '5.0'),
  treat('해물파전', '온 가족이 나눠 먹어요', 'plate', '#d9a548', 'dish', '12.0'),
  treat('모둠회', '오늘 아침에 들어왔어요', 'plate', '#f0a58c', 'dish', '35.0'),
  treat('해물칼국수', '국물이 시원해요', 'bowl', '#ead9b0', 'dish', '10.0'),
  treat('컵라면', '삼 분만 기다리면 돼요', 'cup', '#c8322a', 'dish', '1.5'),
  treat('과자 한 봉지', '갈매기도 좋아해요', 'bag', '#e8a52c', 'bite', '1.7'),
  treat('귤', '까먹기 좋은 제주 귤', 'orange', '#f08a24', 'bite', '0.5'),
  treat('사이다', '톡 쏘는 시원한 맛', 'glass', '#cfe8e0', 'sip', '2.0'),
  treat('쌍화차', '감기 조심하세요', 'mug', '#3a2016', 'sip', '3.0'),
  treat('손난로', '주머니 속이 따뜻해져요', 'pack', '#e8574a', 'hold', '1.0'),
  treat('봄 꽃다발', '가족에게 건네 보세요', 'bouquet', '#f2a0b0', 'hold'),
  treat('동백 꽃다발', '부산의 겨울 꽃', 'bouquet', '#c8322a', 'hold'),
  treat('곰 인형', '한 번에 쏙 뽑았어요', 'doll', '#d9a56a', 'hold'),
  treat('새해 공책', '올해의 다짐을 적어요', 'note', '#3f6a8a', 'hold'),
  treat('토끼 인형', '귀가 길고 보들보들해요', 'doll', '#f4e6ea', 'hold'),
  treat('밀면', '살얼음 육수에 부산식 밀면', 'bowl', '#d9c08a', 'dish', '8.0'),
  treat('비빔밀면', '새콤하고 매콤해요', 'bowl', '#c8472c', 'dish', '8.5'),
  treat('바삭한 치킨', '갓 튀겨서 뜨거워요', 'plate', '#c87a2c', 'dish', '18.0'),
  treat('양념 치킨', '달콤한 양념을 듬뿍', 'plate', '#a8321c', 'dish', '19.0'),
  treat('김밥', '소풍 온 기분이에요', 'plate', '#3a4a34', 'dish', '3.5'),
  treat('대구탕', '맑고 시원한 국물', 'bowl', '#e6dcc0', 'dish', '12.0'),
  treat('해장국', '속이 확 풀려요', 'bowl', '#a8441f', 'dish', '9.0'),
  treat('찐만두', '김이 모락모락', 'plate', '#f1e6cf', 'dish', '6.0'),
  treat('우동', '굵은 면에 따뜻한 국물', 'bowl', '#d9b878', 'dish', '7.0'),
  treat('물회', '얼음 띄운 새콤한 회', 'bowl', '#d0492c', 'dish', '15.0'),
  treat('곰장어구이', '불판에서 지글지글', 'plate', '#b8452a', 'dish', '25.0'),
  treat('조개구이', '입을 벌리면 다 익은 거예요', 'plate', '#e0c9a4', 'dish', '28.0'),
  treat('생선구이', '노릇노릇 고등어 한 마리', 'plate', '#b98a55', 'dish', '13.0'),
  treat('매운탕', '회 먹고 나면 역시 매운탕', 'bowl', '#c23a1e', 'dish', '20.0'),
  treat('군고구마 라떼', '노란 고구마가 가득', 'mug', '#d8a860', 'sip', '5.2'),
  treat('아메리카노', '어른들의 한 잔', 'mug', '#3a2014', 'sip', '4.0'),
  treat('크림빵', '한 입에 크림이 쏙', 'bread', '#e2b878', 'bite', '3.0'),
  treat('찹쌀도넛', '겉에 설탕을 솔솔', 'bread', '#b8722f', 'bite', '2.5'),
  treat('전복죽', '해녀 할머니가 끓인 고소한 죽', 'bowl', '#c9c08a', 'dish', '13.0'),
  treat('성게미역국', '바다 향이 가득해요', 'bowl', '#8f8a4a', 'dish', '12.0'),
  treat('고기국수', '뽀얀 국물에 돼지고기 고명', 'bowl', '#ead9b8', 'dish', '9.0'),
  treat('갈치구이', '은빛 갈치를 노릇하게', 'plate', '#cfc7b4', 'dish', '22.0'),
  treat('한라봉 주스', '꼭지가 볼록한 한라봉을 짰어요', 'glass', '#f2a02c', 'sip', '6.0'),
  treat('감귤 라떼', '귤청 위에 우유 거품', 'mug', '#f0b45a', 'sip', '5.8'),
  treat('당근 케이크', '구좌 당근으로 구웠어요', 'cake', '#c8762c', 'bite', '7.0'),
  treat('오메기떡', '팥고물을 묻힌 차조떡', 'bread', '#5a3024', 'bite', '2.0'),
];

const pick = (...names: string[]): number[] => names.map((name) => treats.findIndex((one) => one.name === name));

export interface Board {
  title: string;
  back: string;
  ink: string;
  warm: string;
  list: readonly number[];
}

const PAPER = { back: '#f3ead6', ink: '#3a2a20', warm: '#a63a2c' };
const DARK = { back: '#23211f', ink: '#eadfca', warm: '#f0b765' };
const SEA = { back: '#1f4358', ink: '#eef4f1', warm: '#ffd27a' };

/** 벽에 거는 차림표. 여기 적힌 것은 모두 계산대에서 고를 수 있다. */
export const boards = {
  menuCafe: { title: '오늘의 음료', ...DARK, list: pick('따뜻한 코코아', '해돋이 라떼', '유자차', '딸기 우유', '군고구마 라떼', '아메리카노') },
  menuBread: { title: '오늘 구운 빵', back: '#4a3222', ink: '#f5e6cc', warm: '#ffc877', list: pick('소금빵', '단팥빵', '크림빵', '찹쌀도넛', '해돋이 케이크') },
  menuIce: { title: '아이스크림', back: '#fbf4f0', ink: '#5a4650', warm: '#d8577a', list: pick('바닐라 아이스크림', '딸기 아이스크림', '딸기 우유', '따뜻한 코코아') },
  menuDiner: { title: '식 사', ...PAPER, list: pick('돼지국밥', '떡만둣국', '밀면', '떡볶이', '김밥', '해물파전') },
  menuSea: { title: '오늘 들어온 바다', ...SEA, list: pick('모둠회', '물회', '조개구이', '매운탕', '생선구이', '해물칼국수') },
  menuSnack: { title: '분 식', back: '#fff3d0', ink: '#4a2c1c', warm: '#d2402c', list: pick('떡볶이', '김밥', '찐만두', '우동', '컵라면', '사이다') },
  menuNoodle: { title: '밀 면', back: '#e6efe9', ink: '#24423c', warm: '#1f6f62', list: pick('밀면', '비빔밀면', '찐만두', '사이다') },
  menuChicken: { title: '치 킨', back: '#3a1d16', ink: '#ffe9c8', warm: '#ffb347', list: pick('바삭한 치킨', '양념 치킨', '떡볶이', '사이다') },
  menuSoup: { title: '돼지국밥', ...PAPER, list: pick('돼지국밥', '떡만둣국', '찐만두', '사이다') },
  menuCod: { title: '대구탕', ...SEA, list: pick('대구탕', '매운탕', '생선구이', '사이다') },
  menuHangover: { title: '해장국', ...PAPER, list: pick('해장국', '돼지국밥', '떡만둣국', '사이다') },
  menuKalguksu: { title: '해물칼국수', ...PAPER, list: pick('해물칼국수', '해물파전', '찐만두', '사이다') },
  menuDumpling: { title: '만 두', back: '#7a2620', ink: '#fff0d8', warm: '#ffd27a', list: pick('찐만두', '떡만둣국', '우동', '사이다') },
  menuEel: { title: '곰장어', back: '#2a2320', ink: '#f6e3c8', warm: '#ff8a4c', list: pick('곰장어구이', '조개구이', '매운탕', '사이다') },
  menuUdon: { title: '우 동', back: '#243a5c', ink: '#f4eedd', warm: '#ffd27a', list: pick('우동', '김밥', '찐만두', '사이다') },
  menuMulhoe: { title: '물 회', ...SEA, list: pick('물회', '모둠회', '매운탕', '사이다') },
  menuClam: { title: '조개구이', ...SEA, list: pick('조개구이', '곰장어구이', '해물칼국수', '사이다') },
  menuFish: { title: '생선구이', ...SEA, list: pick('생선구이', '대구탕', '매운탕', '사이다') },
  menuHaenyeo: { title: '해녀의 집', ...SEA, list: pick('전복죽', '성게미역국', '갈치구이', '고기국수', '물회', '오메기떡') },
  menuOrange: { title: '감귤 카페', back: '#7a3d16', ink: '#fff1d6', warm: '#ffc04a', list: pick('한라봉 주스', '감귤 라떼', '유자차', '따뜻한 코코아', '당근 케이크', '오메기떡') },
} as const satisfies Record<string, Board>;

export type BoardName = keyof typeof boards;

/** 간판의 음식에 맞는 차림표와 상 위의 음식 */
const SPECIAL: Record<string, readonly [BoardName, ...PictureName[]]> = {
  밀면: ['menuNoodle', 'noodles'], 분식: ['menuSnack', 'tteokbokki', 'gimbap'], 떡볶이: ['menuSnack', 'tteokbokki'], 치킨: ['menuChicken', 'chicken'], 돼지국밥: ['menuSoup', 'soup'],
  대구탕: ['menuCod', 'soup', 'stew'], 해장국: ['menuHangover', 'stew'], 해물칼국수: ['menuKalguksu', 'udon'], 만두: ['menuDumpling', 'dumplings'], 곰장어: ['menuEel', 'eel'],
  우동: ['menuUdon', 'udon'], 물회: ['menuMulhoe', 'mulhoe'], 조개구이: ['menuClam', 'clams'], 생선구이: ['menuFish', 'fish'],
  '해녀의 집': ['menuHaenyeo', 'soup', 'fish', 'platter'], '감귤 카페': ['menuOrange', 'soup'],
};

const COMMON: Partial<Record<RoomKind, readonly [BoardName, ...PictureName[]]>> = { diner: ['menuDiner', 'soup', 'tteokbokki', 'gimbap'], seafood: ['menuSea', 'platter'] };

/** 이 식당의 차림표와 상에 차려 둔 음식의 그림 */
export function tableOf({ kind, name }: Pick<RoomSite, 'kind' | 'name'>): readonly [BoardName, ...PictureName[]] {
  return (kind === 'diner' || kind === 'seafood' || kind === 'cafe' ? SPECIAL[name] : undefined) ?? COMMON[kind] ?? ['menuCafe', 'soup'];
}

const DRINKS = boards.menuCafe.list;
const LIGHT = pick('따뜻한 코코아', '유자차', '귤');
/** 식당이 아닌 곳에서 고를 수 있는 것 */
const others: Partial<Record<RoomKind, readonly number[]>> = {
  cafe: [...DRINKS, ...pick('소금빵', '해돋이 케이크')], lounge: [...DRINKS, ...pick('사이다', '해돋이 케이크')], bakery: [...boards.menuBread.list, ...pick('따뜻한 코코아', '딸기 우유')], icecream: boards.menuIce.list,
  mart: pick('컵라면', '과자 한 봉지', '귤', '사이다', '딸기 우유'), pharmacy: pick('쌍화차', '손난로', '유자차'), stationery: pick('새해 공책', '과자 한 봉지', '손난로'), florist: pick('봄 꽃다발', '동백 꽃다발'),
  office: pick('쌍화차', '유자차', '귤'), laundry: pick('사이다', '따뜻한 코코아', '딸기 우유'), hotel: pick('유자차', '해돋이 라떼', '따뜻한 코코아', '귤'), karaoke: pick('사이다', '딸기 우유', '과자 한 봉지', '귤'), farmhouse: pick('떡만둣국'),
  suite: pick('유자차', '해돋이 라떼', '귤'), sky: [...DRINKS, ...pick('소금빵', '과자 한 봉지')], atrium: DRINKS,
};

/** 이곳에서 고를 수 있는 것의 번호 */
export function menuOf(site: Pick<RoomSite, 'kind' | 'name'>): readonly number[] {
  if (site.kind === 'diner' || site.kind === 'seafood') return boards[tableOf(site)[0]].list;
  if (site.name === '감귤 카페') return [...boards.menuOrange.list, ...pick('소금빵', '아메리카노')];
  return others[site.kind] ?? LIGHT;
}

export const PRIZES = pick('곰 인형', '토끼 인형');
