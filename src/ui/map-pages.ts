import type { SpotName } from '../world/layout';
import type { MapId } from '../world/map-choice';

export interface MapPlace {
  spot: SpotName;
  name: string;
  what: string;
}

/** 무대마다 다른 지도의 생김새 */
export interface MapPage {
  title: string;
  /** 지도에 보이는 범위(m) */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** true이면 바다(+x)가 위로 오게 돌려서 그린다. 해변에 서서 바다를 볼 때와 방향이 같다. */
  seaUp: boolean;
  labels: readonly [name: string, x: number, z: number][];
  places: readonly MapPlace[];
}

export const mapPages: Record<MapId, MapPage> = {
  gwangalli: {
    title: '광안리 지도',
    left: -70,
    right: 490,
    top: -470,
    bottom: 440,
    seaUp: true,
    labels: [
      ['광안대교', 438, 0],
      ['광안리 해변', 96, 6],
      ['민락 어항', 226, -250],
      ['마린시티', 446, -390],
      ['이기대', 300, 330],
      ['새해 종각', 36, 262],
    ],
    places: [
      { spot: 'view', name: '바다 앞 전망', what: '드론쇼와 해돋이가 가장 잘 보이는 곳' },
      { spot: 'visit', name: '하늘 전망대', what: '승강기를 타고 꼭대기에서 광안대교 내려다보기' },
      { spot: 'campfire', name: '모닥불', what: '둘러앉아 가래떡 굽기' },
      { spot: 'foodtruck', name: '떡국 푸드트럭', what: '떡국 먹고 한 살 더 먹기' },
      { spot: 'yut', name: '윷놀이 마당', what: '두 편으로 나누어 윷놀이하기' },
      { spot: 'wishes', name: '소원나무', what: '소원을 적어 걸고, 가족의 소원 읽기' },
      { spot: 'lanterns', name: '소원 등불', what: '소원을 적어 하늘로 띄우기' },
      { spot: 'sparklers', name: '불꽃막대', what: '밤하늘에 빛으로 그림 그리기' },
      { spot: 'fireworks', name: '불꽃놀이', what: '바다 위로 불꽃 쏘아 올리기' },
      { spot: 'sculpture', name: '2027 조형물', what: '광안대교를 배경으로 가족사진 찍기' },
      { spot: 'kite', name: '연날리기', what: '바닷바람에 방패연 날리기' },
      { spot: 'bell', name: '새해 종각', what: '가족이 함께 서른세 번 종 치기' },
      { spot: 'cairn', name: '소원 돌탑', what: '차례로 돌을 쌓으며 소원 빌기' },
      { spot: 'pier', name: '민락 방파제', what: '갈매기에게 과자 주기' },
      { spot: 'swing', name: '이기대 그네', what: '바다를 보며 흔들리기' },
      { spot: 'mailbox', name: '덕담 우체통', what: '가족에게 편지 쓰고 읽기' },
      { spot: 'telescope', name: '망원경', what: '다리와 먼바다 살펴보기' },
      { spot: 'benchHill', name: '종각 벤치', what: '해변이 내려다보이는 자리' },
    ],
  },
  village: {
    title: '등대마을 지도',
    left: -300,
    right: 450,
    top: -350,
    bottom: 356,
    seaUp: false,
    labels: [
      ['항구마을', 40, -276],
      ['해변', 62, 26],
      ['등대곶', 300, 292],
      ['종각 언덕', -196, 108],
      ['갈대밭', 16, 212],
    ],
    places: [
      { spot: 'view', name: '바다 앞 전망', what: '드론쇼와 해돋이가 가장 잘 보이는 곳' },
      { spot: 'visit', name: '카페 해돋이', what: '창가에 앉아 코코아 마시기' },
      { spot: 'campfire', name: '모닥불', what: '둘러앉아 가래떡 굽기' },
      { spot: 'foodtruck', name: '떡국 푸드트럭', what: '떡국 먹고 한 살 더 먹기' },
      { spot: 'yut', name: '윷놀이 마당', what: '두 편으로 나누어 윷놀이하기' },
      { spot: 'wishes', name: '소원나무', what: '소원을 적어 걸고, 가족의 소원 읽기' },
      { spot: 'lanterns', name: '소원 등불', what: '소원을 적어 하늘로 띄우기' },
      { spot: 'sparklers', name: '불꽃막대', what: '밤하늘에 빛으로 그림 그리기' },
      { spot: 'fireworks', name: '불꽃놀이', what: '바다 위로 불꽃 쏘아 올리기' },
      { spot: 'sculpture', name: '2027 조형물', what: '바다를 배경으로 가족사진 찍기' },
      { spot: 'kite', name: '연날리기', what: '바닷바람에 방패연 날리기' },
      { spot: 'cairn', name: '소원 돌탑', what: '차례로 돌을 쌓으며 소원 빌기' },
      { spot: 'pier', name: '방파제', what: '갈매기에게 과자 주기' },
      { spot: 'swing', name: '흔들그네', what: '바다를 보며 흔들리기' },
      { spot: 'mailbox', name: '덕담 우체통', what: '가족에게 편지 쓰고 읽기' },
      { spot: 'telescope', name: '망원경', what: '촛대바위와 먼바다 보기' },
      { spot: 'bell', name: '새해 종각', what: '가족이 함께 서른세 번 종 치기' },
      { spot: 'benchHill', name: '언덕 벤치', what: '마을이 내려다보이는 자리' },
    ],
  },
  jeju: {
    title: '제주 성산 지도',
    left: -290,
    right: 476,
    top: -474,
    bottom: 392,
    seaUp: false,
    labels: [
      ['성산일출봉', 322, -238],
      ['성산포항', 122, -412],
      ['광치기해변', 122, -58],
      ['초가마을', 38, 48],
      ['섭지코지', 330, 262],
      ['돌담 밭', -52, -40],
      ['오름길', -232, 50],
    ],
    places: [
      { spot: 'telescope', name: '일출봉 꼭대기', what: '나무 계단을 올라 분화구와 우도 보기' },
      { spot: 'view', name: '광치기해변', what: '일출봉 옆으로 뜨는 해를 보는 곳' },
      { spot: 'visit', name: '감귤 카페', what: '귤을 고르고 따뜻한 차 마시기' },
      { spot: 'campfire', name: '모닥불', what: '둘러앉아 가래떡 굽기' },
      { spot: 'foodtruck', name: '떡국 푸드트럭', what: '떡국 먹고 한 살 더 먹기' },
      { spot: 'yut', name: '윷놀이 마당', what: '두 편으로 나누어 윷놀이하기' },
      { spot: 'wishes', name: '소원나무', what: '소원을 적어 걸고, 가족의 소원 읽기' },
      { spot: 'lanterns', name: '소원 등불', what: '소원을 적어 하늘로 띄우기' },
      { spot: 'sparklers', name: '불꽃막대', what: '밤하늘에 빛으로 그림 그리기' },
      { spot: 'fireworks', name: '불꽃놀이', what: '바다 위로 불꽃 쏘아 올리기' },
      { spot: 'sculpture', name: '2027 조형물', what: '일출봉을 배경으로 가족사진 찍기' },
      { spot: 'kite', name: '연날리기', what: '제주 바람에 방패연 날리기' },
      { spot: 'cairn', name: '소원 돌탑', what: '차례로 돌을 쌓으며 소원 빌기' },
      { spot: 'pier', name: '성산포 부두', what: '갈매기에게 과자 주기' },
      { spot: 'swing', name: '섭지코지 그네', what: '바다와 일출봉을 보며 흔들리기' },
      { spot: 'mailbox', name: '덕담 우체통', what: '가족에게 편지 쓰고 읽기' },
      { spot: 'lighthouse', name: '섭지코지 등대', what: '붉은 언덕 위의 하얀 등대' },
      { spot: 'bell', name: '새해 종각', what: '가족이 함께 서른세 번 종 치기' },
      { spot: 'benchHill', name: '꼭대기 벤치', what: '온 바다가 내려다보이는 자리' },
    ],
  },
};
