/** 스크립트에서 쓰는 무대의 지도. WORLD_MAP 환경 변수로 고른다(gwangalli | village). src/world/layout.ts와 같은 이름으로 내보낸다. */
import { gwangalli } from '../../src/world/maps/gwangalli.ts';
import { village } from '../../src/world/maps/village.ts';

export const mapId = process.env.WORLD_MAP === 'village' ? 'village' : 'gwangalli';
export const map = { gwangalli, village }[mapId];
export const ROAD_HALF_WIDTH = 3.4;
export const SUN_AZIMUTH = map.sunAzimuth;
export const spots = map.spots;
export const pouchSpots = map.pouches;
export const roadLoop = map.road.map(([x, z]) => [x, z]);
