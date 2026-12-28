import './styles.css';
import { parseInvite } from './net/invite';
import type { Who } from './net/messages';
import { LobbyView } from './ui/lobby';

const PROFILE_KEY = 'sunrise:profile';

function savedProfile(): { name: string; who: Who } {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}') as { name?: unknown; who?: unknown };
    return { name: typeof saved.name === 'string' ? saved.name : '', who: saved.who === 'b' ? 'b' : 'a' };
  } catch {
    return { name: '', who: 'a' };
  }
}

const canvas = document.querySelector<HTMLCanvasElement>('#stage') as HTMLCanvasElement;
const ui = document.querySelector<HTMLElement>('#ui') as HTMLElement;
const profile = savedProfile();
const params = new URLSearchParams(location.search);
/** 화면을 그리지 않고 놀거리와 연결만 시험하는 방식 */
const noDrawing = params.get('nogl') === '1';
let game: import('./game/game').Game | null = null;

const lobby = new LobbyView({
  invited: parseInvite(location.hash) !== null,
  ...profile,
  onPick(who) {
    profile.who = who;
    game?.pick(who);
  },
  onEnter(name) {
    profile.name = name;
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // 저장하지 못해도 들어갈 수 있다.
    }
    game?.enter(name);
  },
});
ui.append(lobby.element);
// 화면 키보드가 올라오면 편지지와 버튼이 가려지지 않도록 가려진 높이를 CSS에 알려 준다.
const { visualViewport } = window;
visualViewport?.addEventListener('resize', () => {
  const covered = document.documentElement.clientHeight - visualViewport.height * visualViewport.scale;
  ui.style.setProperty('--keyboard', `${Math.max(0, Math.round(covered))}px`);
  ui.toggleAttribute('data-typing', covered > 120);
});
// 아이폰은 키보드가 닫힌 뒤에도 화면이 위로 밀린 채로 남을 때가 있다.
document.addEventListener('focusout', () => window.scrollTo(0, 0));

function canDraw(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
}

/** 화면을 먼저 보여 주고, 무거운 3D 코드와 모델은 그다음에 불러온다. */
async function start(): Promise<void> {
  if (!noDrawing && !canDraw()) {
    lobby.fail('이 브라우저에서는 3D 화면(WebGL 2)을 열 수 없어요. 크롬이나 사파리를 최신 버전으로 바꾼 뒤 다시 열어 주세요.');
    return;
  }
  const [{ Game }, { Sound }] = await Promise.all([import('./game/game'), import('./core/sound')]);
  const sound = new Sound();

  if (noDrawing) {
    const [{ StubEngine }, { MockWorld }, { Avatar }, { Group }] = await Promise.all([import('./dev/stub-engine'), import('./world/mock-world'), import('./player/avatar'), import('three')]);
    const engine = new StubEngine();
    const puppet = () => new Avatar({ scene: new Group(), animations: [] });
    game = new Game(engine, new MockWorld(engine.scene), { a: puppet(), b: puppet() }, sound, lobby, ui, canvas, profile.who);
    engine.start();
  } else {
    const [{ Engine }, { detectQuality }, { World }, { Assets }, { loadAvatars }] = await Promise.all([
      import('./core/engine'),
      import('./core/quality'),
      import('./world/world'),
      import('./core/assets'),
      import('./player/load-avatar'),
    ]);
    const engine = new Engine(canvas, detectQuality());
    const assets = new Assets(engine.renderer);
    assets.onProgress = (ratio) => (lobby.progress = Math.min(0.99, ratio));
    await assets.init();
    const [world, avatars] = await Promise.all([World.load(engine, assets), loadAvatars(engine.renderer, assets)]);
    game = new Game(engine, world, avatars, sound, lobby, ui, canvas, profile.who);
    engine.start();
    if (import.meta.env.DEV) {
      const { exposeStats } = await import('./dev/stats');
      exposeStats(engine);
      Object.assign(window, { world, engine });
    }
  }
  lobby.progress = 1;
  document.documentElement.dataset.ready = 'true';
  if (import.meta.env.DEV) Object.assign(window, { game });
}

start().catch((error: unknown) => {
  console.error(error);
  lobby.fail('불러오다가 문제가 생겼어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.');
});
