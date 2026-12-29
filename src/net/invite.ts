import { currentMap, mapIds, type MapId } from '../world/map-choice';

/** 방 번호와 암호, 그리고 함께 노는 무대. 주소의 # 뒤에만 들어가므로 웹 서버로 전송되지 않는다. */
export interface Invite {
  room: string;
  secret: string;
  map: MapId;
}

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const letters: Record<MapId, string> = { gwangalli: 'g', village: 'v', jeju: 'j' };

function randomCode(length: number): string {
  const limit = 256 - (256 % ALPHABET.length);
  let code = '';
  while (code.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < limit && code.length < length) code += ALPHABET[byte % ALPHABET.length];
    }
  }
  return code;
}

export function createInvite(map: MapId = currentMap()): Invite {
  return { room: randomCode(10), secret: randomCode(20), map };
}

/** 무대가 적혀 있지 않은 주소는 광안리이다. */
export function parseInvite(hash: string): Invite | null {
  const match = /^#?([A-Za-z0-9]{10})\.([A-Za-z0-9]{20})(?:\.([gvj]))?$/.exec(hash);
  return match ? { room: match[1], secret: match[2], map: mapIds.find((id) => letters[id] === match[3]) ?? 'gwangalli' } : null;
}

export function inviteUrl(invite: Invite, page: string = location.href): string {
  const url = new URL(page);
  url.search = '';
  url.hash = `${invite.room}.${invite.secret}.${letters[invite.map]}`;
  return url.href;
}

/** 무대가 다르면 다른 방이다. 주소의 마지막 글자를 바꿔 들어온 사람과 엉뚱한 자리에서 만나지 않게 한다. */
export const roomName = ({ room, map }: Invite): string => (map === 'gwangalli' ? room : `${room}.${letters[map]}`);
