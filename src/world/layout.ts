import { currentMap, type MapId } from './map-choice';
import { gwangalli } from './maps/gwangalli';
import { jeju } from './maps/jeju';
import type { WorldMap } from './maps/types';
import { village } from './maps/village';

export type { Area, Bridge, SkyStage, Spot, SpotName, WorldMap } from './maps/types';

/**
 * 월드의 지도. 좌표 단위는 m이고 +x가 동쪽(바다), +z가 남쪽, +y가 위쪽이다. 바다 높이는 y = 0이다.
 * 지형은 x, z가 모두 -512에서 512까지이다.
 */
export const WORLD_HALF = 512;

/** 도로 폭의 절반(m) */
export const ROAD_HALF_WIDTH = 3.4;

export const maps: Record<MapId, WorldMap> = { gwangalli, village, jeju };

/** 이 파일을 처음 불러올 때 골라 둔 무대로 정해지고, 그 뒤에는 바뀌지 않는다. */
export const map: WorldMap = maps[currentMap()];

export const SUN_AZIMUTH = map.sunAzimuth;
export const spots = map.spots;
export const pouchSpots = map.pouches;
export const roadLoop: readonly (readonly [number, number])[] = map.road.map(([x, z]) => [x, z]);
/** 무대마다 다른 자료(지형, 식생, 건물 배치)가 있는 폴더 */
export const mapFolder = `world/${currentMap()}`;
