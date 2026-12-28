import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { vi } from 'vitest';
import type { Sound } from '../../src/core/sound';
import { Game } from '../../src/game/game';
import type { EngineApi } from '../../src/game/host';
import type { Who } from '../../src/net/messages';
import { Avatar } from '../../src/player/avatar';
import { LobbyView } from '../../src/ui/lobby';
import { MockWorld } from '../../src/world/mock-world';
import { Wire } from './net';

const STEP = 1 / 30;

/** 시간을 직접 흘려보내는 엔진 */
class HandEngine implements EngineApi {
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 2000);
  readonly scene = new Scene();
  readonly quality = { tier: 0 };
  private readonly updaters: ((dt: number, time: number) => void)[] = [];
  private time = 0;
  onUpdate(update: (dt: number, time: number) => void) {
    this.updaters.push(update);
    return () => {};
  }
  onResize(): void {}
  start(): void {}
  tick(): void {
    this.time += STEP;
    for (const update of this.updaters) update(STEP, this.time);
    this.camera.updateMatrixWorld();
  }
  project = (world: Vector3) => {
    const p = world.clone().project(this.camera);
    return Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1 ? null : { x: (p.x + 1) * 500, y: (1 - p.y) * 400 };
  };
  capture = async () => new Blob();
}

const puppet = () => new Avatar({ scene: new Group(), animations: [] });

function createSide(wire: Wire, who: Who, name: string) {
  const engine = new HandEngine();
  const world = new MockWorld(engine.scene);
  const played: string[] = [];
  // 소리는 어떤 것이 났는지만 적어 둔다.
  const sound = new Proxy({} as Sound, { get: (_, key) => (...args: unknown[]) => void played.push([String(key), ...args].join(' ')), set: () => true });
  const ui = document.createElement('div');
  document.body.append(ui);
  const lobby = new LobbyView({ invited: false, name, who, onPick: () => {}, onEnter: () => {} });
  ui.append(lobby.element);
  const canvas = document.createElement('canvas');
  const game = new Game(engine, world, { a: puppet(), b: puppet() }, sound, lobby, ui, canvas, who, () => (who === 'a' ? wire.left : wire.right));
  game.enter(name);
  const { session, walker, rig, input, clock, hud } = game.debug;
  if (!session) throw new Error('들어가지 못했습니다');
  const buttons = () => [...ui.querySelectorAll('button')].filter((button) => !button.hidden && !button.closest('[hidden]'));
  const label = (button: Element) => `${button.textContent} ${button.getAttribute('aria-label') ?? ''}`;
  return {
    game, engine, world, ui, input, walker, rig, clock, hud, played, name,
    sync: session.sync,
    play: session.play,
    get remote() {
      return game.debug.remote;
    },
    get car() {
      return session.play.car;
    },
    has: (text: string) => buttons().some((button) => label(button).includes(text)),
    press(text: string) {
      const button = buttons().find((item) => label(item).includes(text));
      if (!button) throw new Error(`${name}: '${text}' 버튼이 없습니다. 있는 것: ${buttons().map(label).join(' / ')}`);
      button.click();
    },
    /** 상대의 요청에 답한다. */
    answer(text: string) {
      const button = [...ui.querySelectorAll<HTMLButtonElement>('.ask button')].find((item) => item.textContent === text);
      if (!button) throw new Error(`${name}: '${text}'라고 답할 수 없습니다`);
      button.click();
    },
    go(x: number, z: number, heading = Math.PI / 2) {
      walker.motion.place(x, z, heading);
      rig.face(heading);
      rig.snap();
    },
    heard: (key: string) => played.some((line) => line.startsWith(key)),
  };
}

export type Side = ReturnType<typeof createSide>;

/** 한 방에 들어온 두 사람. 메시지는 매 프레임 전달된다. */
export function createDuo() {
  localStorage.clear();
  document.body.replaceChildren();
  // 두 창은 저장소를 따로 쓰지만 여기에서는 하나뿐이므로 저장하지 않는다.
  vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);
  const wire = new Wire();
  const a = createSide(wire, 'a', '민루');
  const b = createSide(wire, 'b', '하나');
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds - 1e-9; t += STEP) {
      vi.advanceTimersByTime(STEP * 1000);
      each?.();
      a.engine.tick();
      b.engine.tick();
      wire.deliver();
    }
  };
  return { a, b, wire, run };
}
