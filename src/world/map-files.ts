import { currentMap, type MapId } from './map-choice';

/** 한 무대에서만 쓰는 파일. 다른 무대에서는 내려받지 않고, 진행률에도 넣지 않는다. */
const only: Record<MapId, RegExp> = {
  gwangalli: /^(world\/gwangalli\/|models\/(shore|bridge)|textures\/city)/,
  village: /^(world\/village\/|models\/(village|coast))/,
  jeju: /^(world\/jeju\/|models\/jeju)/,
};

export const isForeign = (path: string): boolean => (Object.keys(only) as MapId[]).some((id) => id !== currentMap() && only[id].test(path));
