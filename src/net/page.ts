/** 창의 상태를 알려 주는 것들. 시험에서는 사람마다 따로 만들어 준다. */
export interface Page {
  readonly hidden: boolean;
  /** 듣기를 그만두는 함수를 돌려준다. */
  on(type: 'pagehide' | 'pageshow' | 'online' | 'visibilitychange' | 'freeze', listener: () => void): () => void;
}

export const browserPage: Page = {
  get hidden() {
    return document.hidden;
  },
  on(type, listener) {
    const target = type === 'visibilitychange' || type === 'freeze' ? document : window;
    target.addEventListener(type, listener);
    return () => target.removeEventListener(type, listener);
  },
};
