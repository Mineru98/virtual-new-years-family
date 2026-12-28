import { Vector3 } from 'three';
import type { Shared, YutState } from '../net/messages';
import type { Shot } from '../player/camera-rig';
import type { ParticleOptions } from '../world/api';
import { YutView, type YutScene } from '../ui/yut-view';
import { flatDistance, ITEM, type Activity, type Member, type Prompt, type Stage } from './activity';
import type { Gestures } from './gestures';
import { groupOf, PLACE } from './seats';
import { DONE, HOME, path } from './yut-board';
import { movePiece, movesOf, newYut, other, suggest, teamNames, throwNames, throwYut, type Move, type Team } from './yut-rules';
import { TUMBLE_SECONDS, Tumble } from './yut-sticks';
import { teamOfSeat, TRAY, YutTable } from './yut-table';

const REACH = 3.4;
/** 말이 한 칸을 뛰는 시간(초)과 높이(m) */
const HOP = { seconds: 0.24, height: 0.09 } as const;
/** 차례인 편이 이만큼(초) 가만히 있으면 다른 편이 대신 던질 수 있다. */
const PATIENCE = 25;
/** 이 거리 안에 있는 사람에게는 앉지 않아도 던진 결과가 보인다(m). */
const WATCHING = 12;
const confetti = ['#ffcf6a', '#e86a5a', '#6fa3d2', '#f6efe2', '#8fc09a'];

/** 말 하나가 옮겨 가는 길 */
interface Trip {
  team: Team;
  piece: number;
  stops: number[];
  /** 잡혀서 돌아가는 말은 한 번에 날아간다. */
  flying: boolean;
}

const teamOf = (winner: number): string => teamNames.find((_, i) => i === winner) ?? '';

/** 두 상태를 견주어 움직인 말과 그 길을 찾는다. 지나간 자리를 알 수 없으면 곧바로 간다. */
export function tripsBetween(before: YutState, after: YutState): Trip[] {
  const trips: Trip[] = [];
  const mover = before.turn;
  for (const team of [mover, other(mover)]) {
    before.pieces[team].forEach((from, piece) => {
      const to = after.pieces[team][piece];
      if (from === to) return;
      const caught = to === HOME && team !== mover;
      const way = caught ? undefined : [1, 2, 3, 4, 5, -1].map((steps) => path(from, steps)).find((stops) => stops.at(-1) === to);
      trips.push({ team, piece, stops: [from, ...(way ?? [to])], flying: caught });
    });
  }
  return trips;
}

/**
 * 돗자리에 둘러앉아 하는 윷놀이. 앉은 쪽에 따라 청 편과 홍 편으로 나뉘고, 던진 결과와 말의 자리는 모두의 화면에서 같다.
 * 혼자서도 두 편을 번갈아 둘 수 있고, 앉지 않은 사람도 옆에서 구경할 수 있다.
 */
export class Yut implements Activity {
  private readonly table: YutTable;
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly none: Prompt[] = [];
  private state: YutState;
  /** 화면에 보이고 있는 상태. 윷이 구르고 말이 뛰는 동안에는 state보다 늦다. */
  private shown: YutState;
  private tumble: { path: Tumble; at: number; team: Team; heard: number } | null = null;
  private trip: { list: Trip[]; at: number; seconds: number; hops: number } | null = null;
  private rest: Tumble;
  private view: YutView | null = null;
  private leave: () => void = () => {};
  private readonly shot: Shot = { position: new Vector3(), target: new Vector3() };
  private selected = 0;
  private moves: Move[] = [];
  private still = 0;
  /** 방금 상대편 말을 잡아서 한 번 더 던지는 차례이면 true */
  private caught = false;
  /** 내가 던지는 동작을 하는 시간 */
  private tossing = Infinity;
  /** 말의 단추와 도착하는 자리의 단추가 놓일 화면의 자리 */
  private readonly starts: ReturnType<Stage['engine']['project']>[] = [];
  private readonly goals: ReturnType<Stage['engine']['project']>[] = [];
  private readonly spot = new Vector3();
  private readonly next = new Vector3();
  private readonly paper: ParticleOptions;

  constructor(
    private readonly stage: Stage,
    private readonly gestures: Gestures,
  ) {
    const { world, seats, sync } = stage;
    this.table = new YutTable(world, seats);
    this.state = this.shown = sync.shared.yut ?? newYut();
    this.rest = new Tumble(this.shown.seed, TRAY);
    this.prompt = { label: '윷놀이 하기', at: this.table.center.clone().setY(this.table.center.y + 1.25), distance: 0, act: () => this.sit() };
    this.found = [this.prompt];
    this.paper = { at: new Vector3(), velocity: new Vector3(0, 1.6, 0), spread: 1.5, color: confetti[0], size: 0.05, life: 2.4, gravity: 1.1, count: 14, glow: false };
    this.arrange();
  }

  // 자리

  private get seat(): number {
    const { place } = this.stage;
    return place !== PLACE.ground && groupOf(place)[0] === PLACE.mat ? place - PLACE.mat : -1;
  }

  /** 내가 앉은 편 */
  private get mine(): Team {
    return teamOfSeat(Math.max(0, this.seat));
  }

  get item(): number {
    return this.tossing < 1 ? ITEM.yut : ITEM.none;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = Math.max(0, flatDistance(player, this.table.center) - 1.6);
    return this.stage.place === PLACE.ground && this.prompt.distance < REACH - 1.6 ? this.found : this.none;
  }

  private sitters(team: Team): Member[] {
    return this.stage.family.filter(({ player }) => player.place !== PLACE.ground && groupOf(player.place)[0] === PLACE.mat && teamOfSeat(player.place - PLACE.mat) === team);
  }

  /** 사람이 적은 편의 빈자리에 앉는다. */
  private sit(): void {
    const { stage } = this;
    const counts = [this.sitters(0).length, this.sitters(1).length];
    const first: Team = counts[0] <= counts[1] ? 0 : 1;
    const order = [0, 1, 2, 3].map((i) => i + first * 4).concat([0, 1, 2, 3].map((i) => i + other(first) * 4));
    if (!order.some((seat) => stage.sit(PLACE.mat + seat))) {
      stage.say('돗자리가 꽉 찼어요. 옆에서 응원해 주세요.');
      return;
    }
    // 앉아 있던 사람이 없으면 새 판으로 시작한다.
    if (counts[0] + counts[1] === 0 && this.state.step > 0) this.publish({ ...newYut(), step: this.state.step + 1 });
    this.open();
  }

  private open(): void {
    const { stage } = this;
    const opened = stage.open((close) => {
      this.leave = () => {
        this.leave = () => {};
        this.view = null;
        if (stage.rig.shot === this.shot) stage.rig.shot = null;
        close();
        if (this.seat >= 0) stage.stand();
      };
      this.view = new YutView({
        onThrow: () => this.toss(),
        onSelect: (use) => this.select(use),
        onMove: (index) => this.play(index),
        onAgain: () => this.publish({ ...newYut(), step: this.state.step + 1, turn: this.state.winner === 0 ? 1 : 0 }),
        onCheer: () => this.gestures.play('cheer'),
        onClap: () => {
          stage.sound.applause(0.25);
          this.gestures.play('cheer');
        },
        onLeave: () => this.leave(),
      });
      return this.view.element;
    });
    if (!opened) return;
    this.aim();
    stage.rig.shot = this.shot;
  }

  private aim(): void {
    this.table.view(this.mine, this.stage.engine.camera.aspect, this.shot.position, this.shot.target);
  }

  drop(): void {
    if (this.view) this.leave();
  }

  // 놀이

  /** 지금 차례인 편을 내가 움직일 수 있는지 여부. 그 편에 아무도 없거나 오래 기다렸으면 대신 할 수 있다. */
  private get allowed(): boolean {
    return this.seat >= 0 && (this.mine === this.state.turn || this.still > PATIENCE || this.sitters(this.state.turn).length === 0);
  }

  private publish(next: YutState | null): void {
    if (next) this.stage.sync.update({ yut: next });
  }

  private toss(): void {
    if (!this.allowed || this.tumble || this.trip) return;
    this.tossing = 0;
    this.publish(throwYut(this.state, Math.floor(Math.random() * 2 ** 31)));
  }

  private select(use: number): void {
    const steps = this.shown.throws[use];
    if (!movesOf(this.shown).some((move) => this.shown.throws[move.use] === steps)) {
      this.stage.say(`${throwNames[steps]}로 옮길 수 있는 말이 없어요.`);
      return;
    }
    this.selected = use;
  }

  private play(index: number): void {
    const move = this.moves[index];
    if (!move || !this.allowed || this.trip) return;
    this.publish(movePiece(this.state, move));
  }

  onShared({ yut }: Shared, first: boolean): void {
    const next = yut ?? newYut();
    if (next === this.state || (next.step === this.state.step && next.seed === this.state.seed)) return;
    const before = this.state;
    this.state = next;
    this.still = 0;
    // 보여 주던 움직임이 있으면 끝낸 것으로 하고 새것을 보여 준다.
    this.tumble = null;
    this.trip = null;
    this.shown = before;
    if (first || next.step !== before.step + 1) {
      this.finish();
      return;
    }
    if (next.seed !== before.seed) {
      this.caught = false;
      this.tumble = { path: new Tumble(next.seed, TRAY), at: 0, team: before.turn, heard: 0 };
      return;
    }
    const list = tripsBetween(before, next);
    this.caught = list.some(({ flying }) => flying);
    if (list.length === 0) {
      this.finish();
      return;
    }
    const hops = Math.max(...list.map(({ stops, flying }) => (flying ? 1 : stops.length - 1)));
    this.trip = { list, at: 0, hops, seconds: hops * HOP.seconds + (list.some(({ flying }) => flying) ? 0.5 : 0) };
  }

  /** 보이는 상태를 실제 상태에 맞춘다. */
  private finish(): void {
    this.tumble = null;
    this.trip = null;
    this.shown = this.state;
    this.rest = new Tumble(this.shown.seed, TRAY);
    this.arrange();
    const usable = movesOf(this.shown);
    const best = suggest(this.shown);
    this.selected = best?.use ?? usable[0]?.use ?? 0;
  }

  private near(): number {
    return flatDistance(this.stage.motion.position, this.table.center);
  }

  /** 윷이 멈춘 순간 */
  private landed(team: Team): void {
    const { last, turn, left, throws } = this.state;
    const { sound } = this.stage;
    const away = this.near();
    const name = throwNames[last] ?? '';
    const passed = turn !== team && throws.length === 0;
    if (away < WATCHING) {
      if (last >= 4) sound.sparkle();
      else sound.pop();
      if (this.view) this.view.announce(name, passed ? '옮길 말이 없어서 차례가 넘어가요' : left > 0 ? '한 번 더!' : '');
      else this.stage.float(`${name}!`, this.table.toWorld(this.spot.set(TRAY.x, 0.7, 0)).clone());
    }
  }

  /** 말이 다 옮겨 간 순간 */
  private arrived(list: readonly Trip[]): void {
    const { winner, left } = this.state;
    const { sound, world, say } = this.stage;
    if (this.near() > WATCHING) return;
    if (winner >= 0) {
      sound.applause(0.9);
      sound.sparkle();
      for (const color of confetti) {
        this.paper.color = color;
        this.table.toWorld((this.paper.at as Vector3).set(0, 0.6, 0));
        world.particles.emit(this.paper);
      }
      this.view?.announce(`${teamOf(winner)} 편 승리!`, '모두 즐거운 한 판이었어요');
      if (!this.view) say(`윷놀이에서 ${teamOf(winner)} 편이 이겼어요!`);
      return;
    }
    if (list.some(({ flying }) => flying)) {
      sound.whoosh();
      this.view?.announce('잡았다!', left > 0 ? '한 번 더 던지세요' : '');
      return;
    }
    if (list.some(({ stops }) => stops.at(-1) === DONE)) {
      sound.sparkle();
      this.view?.announce('났어요!');
    } else if (list.length > 1) this.view?.announce('업었어요!');
  }

  // 화면

  /** 보이는 상태대로 말과 윷가락을 놓는다. */
  private arrange(): void {
    const { table, shown, spot } = this;
    for (const team of [0, 1] as const) {
      shown.pieces[team].forEach((at, piece) => {
        table.spot(team, piece, at, spot);
        this.nudge(shown, team, piece, spot);
        table.put(team, piece, spot, 0, team === 0 ? 2.6 : 0.5);
      });
    }
    table.throwSticks(this.rest, TUMBLE_SECONDS + 2, 0);
  }

  /** 업힌 말은 나란히 붙여 놓는다. */
  private nudge({ pieces }: YutState, team: Team, piece: number, at: Vector3): void {
    const [a, b] = pieces[team];
    if (a === b && a !== HOME && a !== DONE) at.x += piece === 0 ? -0.045 : 0.045;
  }

  private animate(dt: number): void {
    const { tumble, trip, table, stage } = this;
    if (tumble) {
      tumble.at += dt;
      table.throwSticks(tumble.path, tumble.at, tumble.team);
      const { contacts } = tumble.path;
      const loud = 1 / (1 + (this.near() / 5) ** 2);
      while (tumble.heard < contacts.length && contacts[tumble.heard].at <= tumble.at) stage.sound.clack(contacts[tumble.heard++].strength * loud);
      if (tumble.at < TUMBLE_SECONDS) return;
      const { team } = tumble;
      this.finish();
      this.landed(team);
      return;
    }
    if (!trip) return;
    const before = trip.at;
    trip.at += dt;
    for (const { team, piece, stops, flying } of trip.list) this.travel(team, piece, stops, flying, trip.at, trip.hops);
    const hop = Math.floor(trip.at / HOP.seconds);
    if (hop !== Math.floor(before / HOP.seconds) && hop <= trip.hops) stage.sound.clack(0.22 / (1 + (this.near() / 5) ** 2));
    if (trip.at < trip.seconds) return;
    const { list } = trip;
    this.finish();
    this.arrived(list);
  }

  private travel(team: Team, piece: number, stops: readonly number[], flying: boolean, at: number, hops: number): void {
    const { table, spot, next } = this;
    // 잡힌 말은 상대편 말이 도착한 다음에 날아간다.
    const t = flying ? Math.max(0, Math.min(1, (at - hops * HOP.seconds) / 0.5)) : Math.min(stops.length - 1, at / HOP.seconds);
    const leg = Math.min(stops.length - 2, Math.floor(t));
    const u = Math.min(1, t - leg);
    table.spot(team, piece, stops[leg], spot);
    table.spot(team, piece, stops[leg + 1], next);
    const turn = Math.atan2(next.x - spot.x, next.z - spot.z);
    spot.lerp(next, u * u * (3 - 2 * u));
    table.put(team, piece, spot, (flying ? 0.42 : HOP.height) * 4 * u * (1 - u), flying ? turn + u * 9 : turn);
  }

  /** 앉아서 던지는 사람은 두 손을 들어 올린다. */
  private raise(dt: number): void {
    this.tossing += dt;
    const lift = (t: number) => Math.sin(Math.min(1, t / 0.55) * Math.PI);
    if (this.tossing < 0.55) for (const side of ['left', 'right'] as const) this.stage.me.reachLocal(side, 0.1, 0.52 + 0.34 * lift(this.tossing), 0.42);
    for (const { player, avatar } of this.stage.family) if (player.item === ITEM.yut) for (const side of ['left', 'right'] as const) avatar.reachLocal(side, 0.1, 0.75, 0.42);
  }

  private names(team: Team): string[] {
    const names = this.sitters(team).map(({ name }) => name);
    if (this.seat >= 0 && this.mine === team) names.unshift('나');
    return names;
  }

  private scene(): YutScene {
    const { shown, state } = this;
    const busy = this.tumble !== null || this.trip !== null;
    const allowed = this.allowed && !busy;
    const phase = busy ? 'tumble' : state.winner >= 0 ? 'over' : !allowed ? 'wait' : state.left > 0 ? 'throw' : 'move';
    const steps = shown.throws[this.selected];
    this.moves = phase === 'move' ? movesOf(shown).filter(({ use }) => shown.throws[use] === steps) : [];
    const best = this.moves.length > 1 ? suggest(shown) : null;
    return {
      turn: shown.turn,
      mine: this.mine,
      names: [this.names(0), this.names(1)],
      done: [shown.pieces[0].filter((at) => at === DONE).length, shown.pieces[1].filter((at) => at === DONE).length],
      phase: this.trip ? 'wait' : phase,
      throws: shown.throws.map((value) => throwNames[value]),
      selected: this.selected,
      again: state.left > 0 && (state.throws.length > 0 || this.caught),
      winner: teamOf(state.winner),
      moves: this.moves.map(({ piece, to, catches, stacks }) => ({ label: to === DONE ? '나기' : catches ? '잡기' : stacks ? '업기' : (throwNames[steps] ?? ''), best: best?.piece === piece })),
    };
  }

  update(dt: number): void {
    const { stage, table } = this;
    this.still += dt;
    table.look(stage.engine.camera.position);
    this.animate(dt);
    this.raise(dt);
    if (!this.view) return;
    if (this.seat < 0) {
      this.leave();
      return;
    }
    // 판을 내려다보는 동안에는 화면을 끌어도 돌지 않는다.
    stage.input.look.set(0, 0);
    this.aim();
    this.view.render(this.scene());
  }

  /** 말과 도착하는 자리의 단추를 지금 화면에 맞춘다. */
  late(): void {
    const { view, stage, table, spot, next, shown, starts, goals } = this;
    if (!view) return;
    starts.length = goals.length = 0;
    for (const { piece, from, to } of this.moves) {
      const { turn } = shown;
      table.spot(turn, piece, from, spot);
      this.nudge(shown, turn, piece, spot);
      spot.y += 0.05;
      table.spot(turn, piece, to, next);
      starts.push(stage.engine.project(table.toWorld(spot)));
      goals.push(stage.engine.project(table.toWorld(next)));
    }
    if (starts.length > 0) view.place(starts, goals);
  }
}
