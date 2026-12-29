/** 스크립트에서 쓰는 무대의 지도. WORLD_MAP 환경 변수로 고른다(gwangalli | village | jeju). src/world/layout.ts와 같은 이름으로 내보낸다. */
import { gwangalli } from '../../src/world/maps/gwangalli.ts';
import { jeju } from '../../src/world/maps/jeju.ts';
import { village } from '../../src/world/maps/village.ts';

const maps = { gwangalli, village, jeju };
export const mapId = process.env.WORLD_MAP in maps ? process.env.WORLD_MAP : 'gwangalli';
export const map = maps[mapId];
export const ROAD_HALF_WIDTH = 3.4;
export const SUN_AZIMUTH = map.sunAzimuth;
export const spots = map.spots;
export const pouchSpots = map.pouches;
export const roadLoop = map.road.map(([x, z]) => [x, z]);
