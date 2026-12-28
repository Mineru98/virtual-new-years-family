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

/** 가족 목록에 보여 줄, 지금 있는 곳이나 하고 있는 일 */
export function whereabouts(place: number, item: number, x: number, z: number): string {
  const vehicle = vehicleOf(place);
  if (vehicle >= 0) return `${vehicle === 0 ? '버스' : '오픈카'} ${isDriver(place) ? '운전하는 중' : '타는 중'}`;
  if (place >= PLACE.mat) return '윷놀이 하는 중';
  const doing = holding[item];
  if (doing) return doing;
  if (place >= PLACE.bench) return '벤치에서 쉬는 중';
  if (place >= PLACE.fire) return '모닥불 앞';
  if (place >= PLACE.swing) return '그네 타는 중';
  return areaAt(x, z) ?? '산책하는 중';
}

export const whereIs = ({ player, peer }: Member): string => (peer.profile.away ? '잠시 자리를 비웠어요' : whereabouts(player.place, player.item, player.position.x, player.position.z));
