import { PerspectiveCamera, Scene, type Vector3 } from 'three';
import { vi } from 'vitest';
import { Emitter } from '../../src/core/emitter';
import type { Sound } from '../../src/core/sound';
import { Game } from '../../src/game/game';
import type { EngineApi } from '../../src/game/host';
import type { Message } from '../../src/net/messages';
import type { Transport, TransportEvents } from '../../src/net/transport';
import { puppetMaker } from '../../src/player/avatar';
import { figureIds } from '../../src/player/family';
import { LobbyView } from '../../src/ui/lobby';
import { MockWorld } from '../../src/world/mock-world';

const STEP = 1 / 30;
export const NAMES = ['민루', '하나', '두리', '세찬', '네모', '다온', '여울', '가람'];

/** 한 방의 사람들을 잇는 가짜 연결. 메시지는 delay(초)만큼 늦게, 보낸 순서대로 도착한다. */
class Hub {
  delay = 0.08;
  private now = 0;
  private readonly wires: Wire[] = [];
  private readonly mail: { at: number; run: () => void }[] = [];

  connect(): Transport {
    return new Wire(this, `id-${this.wires.length}`);
  }

  post(run: () => void): void {
    this.mail.push({ at: this.now + this.delay, run });
  }

  enter(wire: Wire): void {
    const others = [...this.wires];
    this.wires.push(wire);
    for (const other of others) {
      this.post(() => {
        other.events.emit('join', wire.id);
        wire.events.emit('join', other.id);
      });
    }
  }

  leave(wire: Wire): void {
    this.wires.splice(this.wires.indexOf(wire), 1);
    for (const other of this.wires) this.post(() => other.events.emit('leave', wire.id));
  }

  send(from: Wire, message: Message, to?: readonly string[]): void {
    const copy = structuredClone(message);
    for (const wire of this.wires) if (wire !== from && (!to || to.includes(wire.id))) this.post(() => this.wires.includes(wire) && wire.events.emit('message', { from: from.id, message: structuredClone(copy) }));
  }

  order = (wire: Wire): number => this.wires.indexOf(wire);
  find = (id: string): Wire | undefined => this.wires.find((wire) => wire.id === id);

  run(dt: number): void {
    this.now += dt;
    while (this.mail.length > 0 && this.mail[0].at <= this.now) this.mail.shift()?.run();
  }
}

class Wire implements Transport {
  readonly events = new Emitter<TransportEvents>();
  constructor(
    private readonly hub: Hub,
    readonly id: string,
  ) {}
  open(): void {
    this.hub.enter(this);
  }
  rename(): void {}
  /** 먼저 들어온 사람이 크다. */
  get rank(): number {
    return 1 - Math.max(0, this.hub.order(this)) * 0.01;
  }
  earlier(id: string): boolean {
    const other = this.hub.find(id);
    return other !== undefined && this.hub.order(other) < this.hub.order(this);
  }
  send(message: Message, to?: readonly string[]): void {
    this.hub.send(this, message, to);
  }
  close(): void {
    this.hub.leave(this);
  }
}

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

function createSide(hub: Hub, index: number) {
  const engine = new HandEngine();
  const world = new MockWorld(engine.scene);
  const heard: string[] = [];
  // 소리는 어떤 것이 났는지만 적어 둔다.
  const sound = new Proxy({} as Sound, { get: (_, key) => (...args: unknown[]) => void heard.push([String(key), ...args].join(' ')), set: () => true });
  const ui = document.createElement('div');
  document.body.append(ui);
  const look = { figure: figureIds[index], tint: index };
  const name = NAMES[index];
  const lobby = new LobbyView({ invited: false, name, look, maps: [], map: 'gwangalli', onMap: () => {}, onLook: () => {}, onEnter: () => {} });
  ui.append(lobby.element);
  let wire: Transport | null = null;
  const game = new Game(engine, world, puppetMaker(), sound, lobby, ui, document.createElement('canvas'), look, () => (wire = hub.connect()));
  game.enter(name);
  const { session, walker, rig, input, clock, hud, crew } = game.debug;
  if (!session) throw new Error('들어가지 못했습니다');
  const { sync, play } = session;
  const buttons = () => [...ui.querySelectorAll('button')].filter((button) => !button.hidden && !button.closest('[hidden]'));
  const label = (button: Element) => `${button.textContent} ${button.getAttribute('aria-label') ?? ''}`;
  return {
    game, engine, world, ui, input, walker, rig, clock, hud, crew, heard, name, sync, play,
    rides: play.rides,
    id: sync.id,
    has: (text: string) => buttons().some((button) => label(button).includes(text)),
    press(text: string) {
      const button = buttons().find((item) => label(item).includes(text));
      if (!button) throw new Error(`${name}: '${text}' 버튼이 없습니다. 있는 것: ${buttons().map(label).join(' / ')}`);
      button.click();
    },
    /** 다른 사람의 요청에 답한다. */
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
    /** 이 사람의 화면에서 본 다른 사람 */
    sees: (other: { id: string }) => crew.member(other.id),
    away(hidden: boolean) {
      sync.setProfile({ away: hidden });
    },
    leave: () => wire?.close(),
  };
}

export type Side = ReturnType<typeof createSide>;

/** 한 방에 들어온 count명. 메시지는 조금 늦게 도착하고, 시간은 run으로 흘려보낸다. vi.useFakeTimers()를 먼저 불러야 한다. */
export function createFamily(count: number) {
  localStorage.clear();
  document.body.replaceChildren();
  // 창마다 저장소를 따로 쓰지만 여기에서는 하나뿐이므로 저장하지 않는다.
  vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);
  history.replaceState(null, '', location.pathname);
  const hub = new Hub();
  const people: Side[] = [];
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds - 1e-9; t += STEP) {
      vi.advanceTimersByTime(STEP * 1000);
      each?.();
      for (const side of people) side.engine.tick();
      hub.run(STEP);
    }
  };
  for (let i = 0; i < count; i++) {
    people.push(createSide(hub, i));
    run(0.1);
  }
  run(1.5);
  /** 놀고 있는 방에 한 명이 뒤늦게 들어온다. */
  const join = (): Side => {
    const side = createSide(hub, people.length);
    people.push(side);
    run(2);
    return side;
  };
  return { hub, people, run, join };
}
