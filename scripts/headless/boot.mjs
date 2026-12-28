/**
 * index.html 대신 필요한 요소만 만들어 게임을 처음부터 실행한다.
 * nogl이면 아무것도 그리지 않는 엔진과 간단한 세상을 쓰고, 아니면 진짜 월드를 그린다.
 */
import { createEnv, createLoader } from './env.mjs';

export async function boot({ nogl = false, query = '', hash = '', relay = '', ...options } = {}) {
  const params = new URLSearchParams(query);
  if (nogl) params.set('nogl', '1');
  if (relay) params.set('relay', relay);
  const env = await createEnv({ ...options, url: `http://localhost/virtual-new-years/?${params}${hash}` });
  const { document } = env;
  const ui = document.createElement('div');
  ui.id = 'ui';
  document.body.append(ui);
  // WebGL을 쓸 수 있는지 확인하는 코드에는 비어 있는 컨텍스트를 준다.
  const create = document.createElement;
  document.createElement = (tag, ...rest) => {
    const element = create(tag, ...rest);
    if (tag === 'canvas') {
      const context = element.getContext.bind(element);
      element.getContext = (type, ...more) => (type === 'webgl2' ? { getExtension: () => null, getParameter: () => '' } : context(type, ...more));
    }
    return element;
  };
  const find = document.querySelector.bind(document);
  document.querySelector = (selector) => (selector === '#stage' ? env.stage : find(selector));
  const loader = await createLoader();
  await loader.load('/src/main.ts');
  while (!document.documentElement.dataset.ready) {
    const note = find('.lobby-note')?.textContent;
    if (note) throw new Error(note);
    env.frame();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const { game } = window;
  return {
    env,
    game,
    loader,
    find,
    get debug() {
      return game.debug;
    },
    /** 이름을 쓰지 않으면 고른 모습이 이름이 된다. */
    enter(name = '') {
      find('.enter input').value = name;
      find('form').dispatchEvent(new env.window.Event('submit', { cancelable: true }));
    },
    /** 글자가 들어 있는 버튼을 누른다. */
    press(text, root = '#ui') {
      const button = [...find(root).querySelectorAll('button')].find((item) => !item.hidden && !item.closest('[hidden]') && (item.textContent.includes(text) || item.getAttribute('aria-label')?.includes(text)));
      if (!button) throw new Error(`'${text}' 버튼이 없습니다: ${find('#ui').textContent}`);
      button.click();
    },
    /** 놀거리의 자리로 바로 옮긴다. */
    go(x, z, heading = 0) {
      game.debug.walker.motion.place(x, z, heading);
      game.debug.rig.face(heading);
      game.debug.rig.snap();
    },
  };
}
