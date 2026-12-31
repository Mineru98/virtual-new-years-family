import './styles.css';
import './play.css';
import './gala.css';
import { load, save } from './game/settings';
import { parseInvite } from './net/invite';
import { figureIds, isFigure, tints } from './player/family';
import { LobbyView } from './ui/lobby';
import type { Look } from './ui/looks';
import { chooseMap, currentMap, isMapId } from './world/map-choice';

const params = new URLSearchParams(location.search);
const invite = parseInvite(location.hash);

// 무대는 월드와 게임을 불러오기 전에 정한다. 초대받았으면 방을 만든 사람이 고른 무대로 간다.
const asked = [invite?.map, params.get('map'), load('map')].find(isMapId);
if (asked) chooseMap(asked);

/** 처음 온 사람에게는 아무 모습이나 골라 준다. 마음에 들지 않으면 바로 바꿀 수 있다. */
function savedProfile(): { name: string; look: Look } {
  let saved: { name?: unknown; figure?: unknown; tint?: unknown } = {};
  try {
    saved = JSON.parse(load('profile') ?? '{}') as typeof saved;
  } catch {
    // 저장된 내용이 망가졌으면 처음 온 것처럼 시작한다.
  }
  const any = (count: number) => Math.floor(Math.random() * count);
  return {
    name: typeof saved.name === 'string' ? saved.name : '',
    look: {
      figure: isFigure(saved.figure) ? saved.figure : figureIds[any(figureIds.length)],
      tint: typeof saved.tint === 'number' && saved.tint in tints ? saved.tint : any(tints.length),
    },
  };
}

const canvas = document.querySelector<HTMLCanvasElement>('#stage') as HTMLCanvasElement;
const ui = document.querySelector<HTMLElement>('#ui') as HTMLElement;
const profile = savedProfile();
/** 화면을 그리지 않고 놀거리와 연결만 시험하는 방식 */
const noDrawing = params.get('nogl') === '1';
let game: import('./game/game').Game | null = null;

const remember = (name: string) => save('profile', JSON.stringify({ name, ...profile.look }));

const lobby = new LobbyView({
  invited: invite !== null,
  name: profile.name,
  look: profile.look,
  maps: [
    { id: 'gwangalli', title: '부산 광안리' },
    { id: 'village', title: '동해 등대마을' },
    { id: 'jeju', title: '제주 성산' },
  ],
  map: currentMap(),
  onMap(map) {
    save('map', map);
    remember(profile.name);
    // 무대마다 지형과 모델이 달라서 처음부터 다시 불러온다.
    const url = new URL(location.href);
    url.searchParams.delete('map');
    if (url.href === location.href) location.reload();
    else location.replace(url);
  },
  onLook(look) {
    profile.look = look;
    game?.pick(look);
  },
  onEnter(name) {
    remember(name);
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
    const [{ StubEngine }, { MockWorld }, { puppetMaker }] = await Promise.all([import('./dev/stub-engine'), import('./world/mock-world'), import('./player/avatar')]);
    const engine = new StubEngine();
    game = new Game(engine, new MockWorld(engine.scene), puppetMaker(), sound, lobby, ui, canvas, profile.look);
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
    game = new Game(engine, world, avatars, sound, lobby, ui, canvas, profile.look);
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
