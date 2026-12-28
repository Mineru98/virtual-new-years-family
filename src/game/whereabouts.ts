import { VEHICLES } from '../net/messages';
import { bikeSpecs } from '../player/vehicles';
import { map } from '../world/layout';
import type { RoomMap } from '../world/indoors/site';
import { areaAt } from './areas';
import { ITEM, type Member } from './activity';
import { isDriver, PLACE, vehicleOf } from './seats';

const holding: Partial<Record<number, string>> = {
  [ITEM.roast]: '가래떡 굽는 중',
  [ITEM.sparkler]: '불꽃막대 놀이 중',
  [ITEM.kite]: '연 날리는 중',
  [ITEM.bread]: '갈매기에게 과자 주는 중',
  [ITEM.bowl]: '떡국 먹는 중',
};

const name = (bike: number): string => (map.bikes[bike] ? bikeSpecs[map.bikes[bike].kind].name : '자전거');

/** 가족 목록에 보여 줄, 지금 있는 곳이나 하고 있는 일 */
export function whereabouts(place: number, item: number, x: number, z: number, room: string | null = null): string {
  const vehicle = vehicleOf(place);
  if (vehicle >= VEHICLES) return `${name(vehicle - VEHICLES)} ${isDriver(place) ? '타는 중' : '뒤에 탄 중'}`;
  if (vehicle >= 0) return `${vehicle === 0 ? '버스' : '오픈카'} ${isDriver(place) ? '운전하는 중' : '타는 중'}`;
  if (room) return item === ITEM.treat ? `${room}에서 먹는 중` : `${room} 안`;
  if (place >= PLACE.mat) return '윷놀이 하는 중';
  const doing = holding[item];
  if (doing) return doing;
  if (place >= PLACE.bench) return '벤치에서 쉬는 중';
  if (place >= PLACE.fire) return '모닥불 앞';
  if (place >= PLACE.swing) return '그네 타는 중';
  return areaAt(x, z) ?? '산책하는 중';
}

export const whereIs = ({ player, peer }: Member, rooms: RoomMap): string => {
  const { x, z } = player.position;
  return peer.profile.away ? '잠시 자리를 비웠어요' : whereabouts(player.place, player.item, x, z, roomName(rooms, x, z));
};

/** 건물 안이면 그 이름 */
export const roomName = (rooms: RoomMap, x: number, z: number): string | null => (rooms.roofAt(x, z) ? '호텔 옥상 전망대' : (rooms.at(x, z)?.name ?? null));
