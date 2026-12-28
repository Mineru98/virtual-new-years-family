/** 이 브라우저에 남겨 두는 설정. 저장할 수 없는 브라우저에서는 이번에만 쓰고 잊는다. */
const PREFIX = 'vnyf:';

export function load(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // 비공개 모드에서는 저장하지 못할 수 있다.
  }
}
