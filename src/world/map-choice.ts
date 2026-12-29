/** 고를 수 있는 무대. 앞에 있는 것이 기본이다. */
export const mapIds = ['gwangalli', 'village', 'jeju'] as const;

export type MapId = (typeof mapIds)[number];

export const isMapId = (value: unknown): value is MapId => mapIds.includes(value as MapId);

const fromScript = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.WORLD_MAP;

let chosen: MapId = isMapId(fromScript) ? fromScript : mapIds[0];

/**
 * 무대를 고른다. layout.ts를 처음 불러오기 전에 불러야 한다.
 * 그래서 월드와 게임은 무대를 고른 뒤에 동적으로 불러오고, 무대를 바꿀 때는 페이지를 새로 연다.
 */
export function chooseMap(id: MapId): void {
  chosen = id;
}

export const currentMap = (): MapId => chosen;
