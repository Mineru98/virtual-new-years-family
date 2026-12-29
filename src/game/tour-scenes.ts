import type { MapId } from '../world/map-choice';

type Point = [number, number, number];

/** 모두 [x, 땅이나 바다에서의 높이, z]이다. from에서 to까지 천천히 움직이면서 lookFrom에서 lookTo로 시선을 옮긴다. */
export interface TourScene {
  title: string;
  from: Point;
  to: Point;
  lookFrom: Point;
  lookTo: Point;
  fov: number;
  /** 땅이 아니라 바다(0 m)에서 높이를 잰 쪽. 다리와 고층 건물, 드론처럼 땅의 높이와 상관없는 것을 볼 때 쓴다. */
  fromSea?: 'look' | 'both';
}

export const tourScenes: Record<MapId, readonly TourScene[]> = {
  gwangalli: [
    { title: '광안대교 앞바다', from: [54, 1.4, -22], to: [59, 1.6, -8], lookFrom: [405, 26, 26], lookTo: [405, 30, 48], fov: 42, fromSea: 'look' },
    { title: '광안리 해변', from: [72, 20, -150], to: [66, 13, -96], lookFrom: [44, 0, -10], lookTo: [48, 0, 40], fov: 46 },
    { title: '다리 위에서', from: [402, 25.5, -70], to: [402, 25.2, -28], lookFrom: [405.5, 27, 60], lookTo: [404, 29, 115], fov: 52, fromSea: 'both' },
    { title: '민락 어항', from: [172, 5, -236], to: [181, 4, -241], lookFrom: [212, 2, -284], lookTo: [240, 4, -264], fov: 42 },
    { title: '마린시티와 등대', from: [214, 5, -214], to: [232, 6, -206], lookFrom: [380, 44, -440], lookTo: [400, 50, -440], fov: 40, fromSea: 'both' },
    { title: '이기대 산책로', from: [222, 3.4, 306], to: [230, 3, 312], lookFrom: [330, 18, 180], lookTo: [370, 24, 130], fov: 46, fromSea: 'look' },
    { title: '새해 종각', from: [52, 2.6, 272], to: [54, 2.4, 268], lookFrom: [66, 2.4, 258], lookTo: [70, 2.6, 254], fov: 50 },
    { title: '드론쇼가 열리는 바다', from: [30, 9, 24], to: [36, 7, 12], lookFrom: [238, 58, 4], lookTo: [238, 66, 4], fov: 50, fromSea: 'look' },
  ],
  village: [
    { title: '해 뜨는 바다', from: [128, 1.3, -14], to: [139, 1.1, -6], lookFrom: [420, 6, 88], lookTo: [420, 14, 100], fov: 40 },
    { title: '촛대바위', from: [250, 2, 58], to: [262, 3.2, 69], lookFrom: [322, 8, 90], lookTo: [326, 9, 88], fov: 34 },
    { title: '등대곶', from: [334, 2.4, 270], to: [354, 3, 280], lookFrom: [396, 6, 293], lookTo: [396, 7, 295], fov: 42 },
    { title: '초승달 해변', from: [176, 22, 92], to: [172, 16, 40], lookFrom: [118, 0, 10], lookTo: [122, 0, -34], fov: 44 },
    { title: '작은 항구', from: [126, 3.6, -252], to: [131, 2.8, -240], lookFrom: [182, 2, -250], lookTo: [190, 2, -232], fov: 40 },
    { title: '해안도로', from: [84, 13, -70], to: [86, 9, -34], lookFrom: [150, 0, 60], lookTo: [170, 0, 60], fov: 46 },
    { title: '종각 언덕', from: [-212.6, 2.5, 139.4], to: [-211.2, 2.2, 136.6], lookFrom: [-196, 2.2, 141], lookTo: [-196, 2, 142], fov: 50 },
    { title: '바다를 보는 그네', from: [312, 2.4, 238], to: [316.5, 2, 240.5], lookFrom: [345, 0.4, 252], lookTo: [345, 0.6, 253], fov: 42 },
  ],  jeju: [
    { title: '광치기해변의 새벽', from: [132, 1.4, 52], to: [138, 1.2, 40], lookFrom: [290, 30, -200], lookTo: [300, 34, -190], fov: 46, fromSea: 'look' },
    { title: '성산일출봉', from: [196, 26, -60], to: [224, 40, -74], lookFrom: [316, 40, -236], lookTo: [322, 46, -240], fov: 50, fromSea: 'both' },
    { title: '분화구를 내려다보며', from: [232, 5.5, -262], to: [236, 7, -252], lookFrom: [330, 44, -236], lookTo: [336, 44, -226], fov: 54, fromSea: 'look' },
    { title: '유채꽃이 핀 돌담 밭', from: [58, 2.6, -36], to: [50, 3.4, -28], lookFrom: [16, 1, -70], lookTo: [8, 1, -62], fov: 50 },
    { title: '초가마을', from: [62, 3.2, 47], to: [55, 2.4, 47.4], lookFrom: [40, 1.4, 45], lookTo: [32, 1.4, 48], fov: 54 },
    { title: '섭지코지 등대', from: [342, 4.4, 300], to: [352, 3.6, 304], lookFrom: [398, 8, 298], lookTo: [398, 9, 298], fov: 46 },
    { title: '성산포항', from: [112, 5, -386], to: [122, 4, -390], lookFrom: [140, 2, -432], lookTo: [146, 2, -430], fov: 46 },
    { title: '오름에서 본 바다', from: [-214, 4, 150], to: [-212, 3.4, 144], lookFrom: [-196, 2.2, 134], lookTo: [-190, 1.6, 130], fov: 52 },
  ],
};
