import { isId } from './validate';

/** 겹칠 일이 거의 없는 짧은 번호 */
export const newId = (length = 10): string => crypto.randomUUID().replaceAll('-', '').slice(0, length);

const STORE = 'vnyf:key';

/** 이 브라우저를 쓰는 사람의 번호. 나갔다가 다시 들어와도 같은 사람으로 알아본다. */
export function personKey(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): string {
  try {
    const saved = storage.getItem(STORE);
    if (isId(saved)) return saved;
    const key = newId();
    storage.setItem(STORE, key);
    return key;
  } catch {
    return newId();
  }
}
