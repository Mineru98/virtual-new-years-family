import { Vector3, type Group } from 'three';
import { stations } from '../core/songs';
import type { GameEvent, Shared } from '../net/messages';
import type { Avatar } from '../player/avatar';
import type { FloorPlan } from '../ui/corner-map';
import { choiceSheet } from '../ui/sheets';
import type { Collider } from '../world/api';
import type { ThingKind, ThingPlan } from '../world/indoors/maker';
import { LiftRun, stepOver } from '../world/indoors/lifts';
import { furnish } from '../world/indoors/plan';
import { contains, floorOf, inward, outward, SEATS_PER_ROOM, wallsOf, type Lift, type RoomSite } from '../world/indoors/site';
import { flatDistance, ITEM, type Action, type Activity, type Member, type Prompt, type Quit, type Stage } from './activity';
import { cushions, PLACE, roomOf } from './seats';
import { Shelf } from './shelf';
import { menuOf, PRIZES, treats } from '../world/indoors/menu';
import { createTreat, dressTreat } from './treats';

const ME = 'me';
/** 방의 가구를 준비하는 거리(m) */
const PREPARE = 16;
const SIT_REACH = 1.7;
/** 음식을 다 먹을 때까지의 시간(초) */
const MEAL = 17;
/** 인형을 뽑는 동안의 시간(초) */
const CLAW = 2.4;
/** 방의 상태 비트(messages.ts의 Shared.rooms) */
const DARK = 1;
const SCREEN = 2;
const PARTY = 4;
const SPIN = 8;
const SONG = 16;

interface Place {
  place: number;
  at: Vector3;
  heading: number;
  table: { at: Vector3 } | null;
}

interface Thing extends ThingPlan {
  world: Vector3;
}

/** 방 하나에서 할 수 있는 일과 앉을 자리. 모양은 월드가 따로 그린다. */
interface Inside {
  site: RoomSite;
  seats: Place[];
  things: Thing[];
  /** 가구가 놓인 자리 */
  solids: Collider[];
}

const LINES: Partial<Record<RoomSite['kind'], readonly string[]>> = {
  classroom: ['올해의 다짐 하나, 하루에 한 번 서로 칭찬하기.', '올해의 다짐 하나, 가족과 저녁 산책하기.', '칠판에 적힌 숙제: 할머니께 전화하기.'],
  office: ['바다가 보이는 집은 해 뜨는 시간이 조금 빨라요.', '역까지 걸어서 5분. 해변까지는 걸어서 3분이에요.', '방 셋, 웃음은 가득한 집이 나와 있어요.'],
};
const VERSES = ['서두르지 않아도 해는 뜬다. 우리는 함께 기다리면 된다.', '좋은 하루는 좋은 아침 인사에서 시작한다.', '멀리 가려면 천천히, 오래 가려면 함께.', '작은 기쁨을 자주 나누는 집에 복이 머문다.', '파도는 매일 새로 오고, 우리도 매일 새로 시작한다.', '오늘 웃은 만큼 올해가 밝아진다.'];
const pickOf = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** 건물에 드나들고, 안에서 앉고, 주문하고, 이것저것 켜고 끄며 논다. */
export class Visits implements Activity {
  readonly whileSeated = true;
  /** 내가 들어와 있는 방이나 옥상, 승강기 칸 */
  here: RoomSite | null = null;

  private readonly known = new Map<number, Inside>();
  /** 승강기. 키는 칸의 방 번호이다. */
  private readonly lifts = new Map<number, LiftRun>();
  private scoping = 0;
  private readonly found: Prompt[] = [];
  private readonly props: Shelf<Group>;
  private readonly guests: Vector3[] = [];
  private readonly point = new Vector3();
  private readonly mouth = new Vector3();
  /** 들고 있는 것과 먹기 시작한 뒤의 시간 */
  private having: { treat: number; time: number } | null = null;
  private gulpAt = 0;
  private clawing: { left: number; at: Vector3 } | null = null;
  private tries = 0;
  private warming = 0;
  private washing: { room: number; left: number } | null = null;
  private singing: { room: number; left: number } | null = null;
  private time = 0;
  private rooms: NonNullable<Shared['rooms']> = {};
  private readonly up: Quit = { label: '일어나기', act: () => this.stage.stand() };
  private readonly alight: Quit = { label: '승강기에서 내리기', act: () => this.walkOut() };
  private readonly putDown: Quit = { label: '내려놓기', act: () => this.finish(false) };

  constructor(
    private readonly stage: Stage,
    private readonly options: { onPhoto: () => void; onLook: () => void },
  ) {
    const { world, seats, engine, sound } = stage;
    this.props = new Shelf(
      () => {
        const prop = createTreat();
        engine.scene.add(prop);
        return prop;
      },
      (prop) => (prop.visible = false),
    );
    seats.prepare = (place) => {
      const site = world.rooms.byId.get(roomOf(place));
      if (site) this.open(site);
    };
    world.onDoor = (site) => {
      const { position } = stage.motion;
      const away = Math.hypot(position.x - site.x, position.z - site.z);
      if (away < 12) sound.slide(1 - away / 12);
    };
  }

  /** 방의 자리와 장애물을 처음 한 번 준비한다. */
  private open(site: RoomSite): Inside {
    const known = this.known.get(site.id);
    if (known) return known;
    const { world, seats } = this.stage;
    const inside: Inside = { site, seats: [], things: [], solids: [] };
    this.known.set(site.id, inside);
    const place = (x: number, y: number, z: number) => {
      const p = outward(site, x, z);
      return new Vector3(p.x, site.y + y, p.z);
    };
    const plan = furnish(site, false);
    if (site.aloft) for (const wall of wallsOf(site)) world.terrain.add(wall);
    for (const solid of plan.solids) world.terrain.add(solid);
    inside.solids.push(...plan.solids);
    for (const thing of plan.things) inside.things.push({ ...thing, world: place(thing.x, thing.y, thing.z) });
    for (const { x, y, z, heading, table, floor: low } of plan.seats) {
      const own = PLACE.room + site.id * SEATS_PER_ROOM + inside.seats.length;
      const at = place(x, y, z);
      const facing = heading + site.angle;
      const front = table ? { at: new Vector3(at.x + Math.sin(facing) * table.ahead, site.y + table.y, at.z + Math.cos(facing) * table.ahead) } : null;
      inside.seats.push({ place: own, at, heading: facing, table: front });
      seats.addFixed(own, at.x, at.y, at.z, facing);
      if (low) cushions.add(own);
    }
    if (site.lift) this.runOf(site.lift);
    return inside;
  }

  private runOf(lift: Lift): LiftRun {
    const { id } = lift.cabin;
    let run = this.lifts.get(id);
    if (!run) {
      run = new LiftRun(lift, (gate) => this.stage.world.terrain.add(gate));
      this.lifts.set(id, run);
      const stop = this.rooms[id]?.[1];
      if (stop) run.go(stop, true);
    }
    return run;
  }

  /** 작은 지도에 그리는 지금 방의 평면도 */
  get plan(): FloorPlan | null {
    if (!this.here) return null;
    const { site, solids, seats, things } = this.open(this.here);
    return { site, solids, seats: seats.map(({ at }) => at), things: things.map(({ world }) => world) };
  }

  private get around(): Inside | null {
    return this.here ? this.open(this.here) : null;
  }

  private get seated(): Place | null {
    const { place } = this.stage;
    return place >= PLACE.room ? (this.known.get(roomOf(place))?.seats.find((seat) => seat.place === place) ?? null) : null;
  }

  // 버튼

  prompts(player: Vector3): Prompt[] {
    const { found, stage } = this;
    found.length = 0;
    const { rooms } = stage.world;
    if (stage.place !== PLACE.ground && stage.place < PLACE.room) return found;
    const inside = this.around;
    if (!inside) {
      for (const site of rooms.near(player.x, player.z)) {
        // 위층의 방은 승강기로만 간다.
        if (site.glass ? !site.gate : site.lift) continue;
        const door = site.gate ?? { ...this.outsideOf(site, 0.35), y: site.y };
        const distance = Math.hypot(player.x - door.x, player.z - door.z);
        if (distance < 2.3 && Math.abs(door.y - player.y) < 3) found.push({ label: `${site.name}에 들어가기`, at: new Vector3(door.x, door.y + 1.5, door.z), distance, act: () => this.enter(site) });
      }
      return found;
    }
    if (this.clawing) return found;
    const seat = this.seated;
    for (const thing of inside.things) {
      if (this.quiet(thing, inside.site)) continue;
      const distance = flatDistance(player, thing.world);
      // 앉은 채로도 자리에서 주문하고, 텔레비전을 켜고, 노래를 고를 수 있다.
      const reach = seat ? (thing.kind === 'order' ? 12 : thing.kind === 'tv' || thing.kind === 'karaoke' ? 6 : 0) : thing.reach;
      if (distance > reach) continue;
      if (thing.kind === 'order' && this.having) continue;
      const order = thing.kind === 'order';
      found.push({ label: this.labelOf(thing, inside.site), at: seat && order ? this.point.copy(seat.at).setY(seat.at.y + 0.9).clone() : thing.world, distance: seat ? (order ? 0.2 : 0.8) : distance, act: () => this.use(thing, inside.site) });
    }
    if (seat) return found;
    let best: Place | null = null;
    let nearest = SIT_REACH;
    for (const place of inside.seats) {
      const away = player.distanceTo(place.at) - 0.35;
      if (away < nearest && !stage.sitter(place.place)) [best, nearest] = [place, away];
    }
    if (best) {
      const chosen = best;
      found.push({ label: '앉기', at: new Vector3(best.at.x, best.at.y + 0.7, best.at.z), distance: Math.max(0, nearest) + 0.55, act: () => this.sit(chosen) });
    }
    return found;
  }

  /** 지금은 할 수 없는 일. 움직이는 승강기는 기다려야 한다. */
  private quiet({ kind }: Thing, { lift }: RoomSite): boolean {
    return (kind === 'floors' || kind === 'lift') && (!lift || this.runOf(lift).moving);
  }

  private labelOf({ kind, label }: Thing, { id, lift }: RoomSite): string {
    if (kind === 'lift') return lift && lift.stops[lift.at].site.id === id ? '승강기 타기' : label;
    const state = this.rooms[id]?.[1] ?? 0;
    if (kind === 'light') return state & DARK ? '불 켜기' : '불 끄기';
    if (kind === 'tv') return state & SCREEN ? '텔레비전 끄기' : '텔레비전 켜기';
    if (kind === 'karaoke') return state >= SONG ? '노래 그만하기' : label;
    if (kind === 'radio') return state >= SONG ? '라디오 끄기' : label;
    return label;
  }

  quit(): Quit | null {
    if (this.seated) return this.up;
    const lift = this.here?.kind === 'cabin' ? this.here.lift : undefined;
    if (lift && lift.open > 0.55 && !this.runOf(lift).moving) return this.alight;
    return this.having ? this.putDown : null;
  }

  toward(member: Member): readonly Action[] {
    const { having, stage } = this;
    if (!having || flatDistance(member.player.position, stage.motion.position) > 6) return [];
    const { name } = treats[having.treat];
    return [{ id: 'treat', label: `${name} 주기`, short: '나눠 주기', icon: 'gift', act: () => this.give(member) }];
  }

  // 드나들기

  /** 문 앞의 바깥쪽 자리 */
  private outsideOf(site: RoomSite, ahead: number): { x: number; z: number } {
    return outward(site, site.door.x, ahead);
  }

  /** into는 들어가는 방. 땅으로 나가면 적지 않는다. */
  private pass(x: number, z: number, heading: number, turn = 0, into?: RoomSite): void {
    const { stage } = this;
    stage.sound.door();
    stage.blink(() => {
      stage.dropEverything();
      stage.world.terrain.floor = into ? floorOf(into) : 0;
      stage.motion.place(x, z, heading);
      stage.rig.face(heading + turn, -0.1);
      stage.rig.snap();
    });
  }

  private enter(site: RoomSite): void {
    this.open(site);
    if (site.gate && !site.glass) {
      // 계단을 올라온 위층의 집. 창을 바라보고 선다.
      const p = outward(site, site.door.x, -site.d + 0.9);
      this.pass(p.x, p.z, site.angle, 0.4, site);
      return;
    }
    const p = outward(site, site.door.x, -1.5);
    // 등 뒤가 바로 벽이므로 비스듬히 바라본다.
    this.pass(p.x, p.z, site.angle + Math.PI, site.door.x > 0 ? -0.75 : 0.75, site);
  }

  private leave(site: RoomSite): void {
    const { terrain } = this.stage.world;
    const { gate } = site;
    const p = this.point.set(0, 0, 0);
    Object.assign(p, gate ? { x: gate.x + Math.sin(gate.angle) * 0.7, z: gate.z + Math.cos(gate.angle) * 0.7 } : this.outsideOf(site, 1));
    const { floor } = terrain;
    terrain.floor = 0;
    terrain.resolve(p, 0.35);
    terrain.floor = floor;
    this.pass(p.x, p.z, site.angle);
  }

  /** 문이 열려 있으면 칸 안으로 걸어 들어가고, 다른 층에 있으면 부른다. */
  private board(lift: Lift, site: RoomSite): void {
    const { stage } = this;
    const stop = lift.stops.findIndex((one) => one.site === site);
    if (lift.at !== stop) {
      this.send(lift, stop);
      stage.say('승강기를 불렀어요. 조금만 기다려 주세요.');
      return;
    }
    const room = stage.family.filter(({ player }) => player.floor === lift.cabin.id).length;
    const p = outward(lift.cabin, ((room % 3) - 1) * 0.7, -0.75 - (Math.floor(room / 3) % 2) * 0.75);
    stage.walkTo(this.point.set(p.x, site.y, p.z).clone(), site.angle, null);
  }

  /** 층을 고른다. 같은 칸에 탄 가족이 모두 함께 간다. */
  private pickFloor(lift: Lift): void {
    const others = lift.stops.map(({ label }, stop) => ({ label, stop })).filter(({ stop }) => stop !== lift.at);
    if (others.length === 1) this.send(lift, others[0].stop);
    else this.stage.open((close) => choiceSheet('몇 층으로 갈까요?', others.reverse().map(({ label, stop }) => ({ name: label, note: '', icon: 'arrow' as const, onPick: () => this.send(lift, stop) })), close));
  }

  /** 문 앞에서 두 걸음 나가 선다. 여럿이 함께 내려도 겹치지 않게 조금씩 비켜 선다. */
  private walkOut(): void {
    const { stage, here } = this;
    const lift = here?.lift;
    if (!lift) return;
    const { site } = lift.stops[lift.at];
    const out = stage.family.filter(({ player }) => player.floor === floorOf(site)).length % 5;
    const p = outward(lift.cabin, [0, -0.9, 0.9, -1.7, 1.7][out], 1.5 + (out > 0 ? 0.3 : 0));
    stage.walkTo(this.point.set(p.x, site.y, p.z).clone(), site.angle, null);
  }

  private send(lift: Lift, stop: number): void {
    if (this.runOf(lift).moving) return;
    this.stage.sound.ding(0.7);
    this.change(lift.cabin.id, stop);
  }

  private sit(seat: Place): void {
    const { stage } = this;
    const keep = this.having;
    if (!stage.sit(seat.place)) {
      stage.say('다른 가족이 앉은 자리예요.');
      return;
    }
    // 들고 온 것은 자리에서 이어서 먹는다.
    this.having = keep;
    // 창가와 옥상에서는 바다를 보고, 다른 자리에서는 마주 앉은 것처럼 얼굴과 음식을 함께 본다.
    const site = this.here;
    const toSea = !site || site.open || site.kind === 'sky' || (site.glass && inward(site, seat.at.x, seat.at.z).z > -0.95);
    if (toSea) stage.rig.face(seat.heading, -0.12);
    else stage.rig.face(seat.heading + Math.PI - 0.62, -0.2);
  }

  // 할 수 있는 일

  private use(thing: Thing, site: RoomSite): void {
    const { stage } = this;
    const actions: Record<ThingKind, () => void> = {
      order: () => this.order(site),
      serve: () => this.take(menuOf(site)[0], site),
      light: () => {
        stage.sound.click();
        this.toggle(site, DARK);
      },
      tv: () => {
        stage.sound.click();
        this.toggle(site, SCREEN);
      },
      karaoke: () => this.sing(site),
      radio: () => {
        stage.sound.click();
        const state = this.rooms[site.id]?.[1] ?? 0;
        this.change(site.id, (state % SONG) + (state >= SONG ? 0 : SONG * 2));
      },
      claw: () => {
        this.clawing = { left: CLAW, at: thing.world };
        this.tries++;
        stage.sound.click();
        stage.say('집게가 내려가요. 하나, 둘…');
      },
      bell: () => this.act(site, 'bell'),
      feed: () => {
        this.act(site, 'feed');
        stage.say('물고기들이 모여들어요.');
      },
      lift: () => site.lift && this.board(site.lift, site),
      floors: () => site.lift && this.pickFloor(site.lift),
      photo: () => this.options.onPhoto(),
      scope: () => {
        this.scoping = 6;
        stage.rig.face(Math.atan2(thing.world.x - stage.motion.position.x, thing.world.z - stage.motion.position.z), 0.02);
        stage.say('멀리 있는 다리와 등대까지 또렷하게 보여요.');
      },
      read: () => {
        stage.sound.paper();
        stage.say(pickOf(LINES[site.kind] ?? VERSES));
      },
      studio: () => this.pose(site),
      warm: () => {
        this.warming = 5;
        stage.hold('idle');
        stage.say('손끝부터 따뜻해져요.');
      },
      wash: () => {
        this.washing = { room: site.id, left: 24 };
        stage.sound.door();
        this.change(site.id, (this.rooms[site.id]?.[1] ?? 0) | SPIN);
        stage.say('빙글빙글 빨래가 돌아가요.');
      },
      mirror: () => this.options.onLook(),
      arcade: () => undefined,
      leave: () => this.leave(site),
    };
    actions[thing.kind]();
  }

  private toggle(site: RoomSite, bit: number): void {
    this.change(site.id, (this.rooms[site.id]?.[1] ?? 0) ^ bit);
  }

  private change(id: number, state: number): void {
    const { sync } = this.stage;
    const count = sync.shared.rooms?.[id]?.[0] ?? 0;
    sync.update({ rooms: { ...sync.shared.rooms, [id]: [count + 1, state] } });
  }

  /** 모두에게 보이고 들리는 짧은 일 */
  private act(site: RoomSite, act: Extract<GameEvent, { type: 'room' }>['act']): void {
    this.stage.sync.sendEvent({ type: 'room', room: site.id, act });
    this.show(site.id, act);
  }

  private show(id: number, act: Extract<GameEvent, { type: 'room' }>['act']): void {
    const { stage } = this;
    const site = stage.world.rooms.byId.get(id);
    if (!site) return;
    const thing = this.open(site).things.find(({ kind }) => kind === (act === 'clap' ? 'karaoke' : act));
    const at = thing?.world ?? this.point.set(site.x, site.y + 1, site.z);
    const away = stage.motion.position.distanceTo(at);
    if (away > 14) return;
    if (act === 'bell') stage.sound.ding(1 - away / 16);
    else if (act === 'clap') stage.sound.applause(0.6);
    else if (act === 'claw') stage.sound.sparkle();
    else stage.sound.pop();
    const color = { bell: '#ffe2a0', feed: '#8fdcff', claw: '#ff9ac8', clap: '#ffd36e' }[act];
    stage.world.particles.emit({ at: new Vector3(at.x, at.y + 0.25, at.z), velocity: new Vector3(0, 0.5, 0), spread: 0.5, color, size: 0.05, life: 1, gravity: 0.4, count: 22, glow: true });
  }

  private order(site: RoomSite): void {
    const list = menuOf(site);
    this.stage.sound.paper();
    this.stage.open((close) =>
      choiceSheet(
        `${site.name}에서 고르기`,
        list.map((index) => ({ name: treats[index].name, note: treats[index].note, icon: treats[index].manner === 'hold' ? 'gift' : 'heart', onPick: () => this.take(index, site) })),
        close,
      ),
    );
  }

  /** 고른 것을 받는다. 상에 놓고 먹는 음식이면 빈자리로 가서 앉는다. */
  private take(index: number, site: RoomSite): void {
    const { stage } = this;
    const { name, manner } = treats[index];
    stage.sound.ding(0.7);
    if (manner === 'dish' && !this.seated?.table) {
      const { position } = stage.motion;
      const free = this.open(site).seats.filter(({ table, place }) => table && !stage.sitter(place)).sort((a, b) => a.at.distanceTo(position) - b.at.distanceTo(position))[0];
      if (free) this.sit(free);
    }
    this.having = { treat: index, time: 0 };
    this.gulpAt = 2.2;
    stage.say(manner === 'hold' ? `${name}, 가족을 누르면 건넬 수 있어요.` : manner === 'dish' ? `${name} 나왔어요. 맛있게 드세요.` : `${name} 나왔어요. 들고 다녀도 돼요.`);
  }

  private give(member: Member): void {
    const { stage, having } = this;
    if (!having) return;
    stage.sync.sendEvent({ type: 'treat', treat: having.treat, to: member.id });
    stage.me.playOnce('reach');
    stage.say(`${member.name} 님에게 ${treats[having.treat].name} 하나를 건넸어요.`);
    stage.sound.sparkle();
    this.finish(false);
  }

  private sing(site: RoomSite): void {
    const state = this.rooms[site.id]?.[1] ?? 0;
    if (state >= SONG) {
      this.change(site.id, state % SONG & ~PARTY);
      return;
    }
    this.stage.open((close) =>
      choiceSheet(
        '노래 고르기',
        stations.slice(1).map(({ name, songs }, i) => ({
          name,
          note: songs.map(({ title }) => title).slice(0, 2).join(', '),
          icon: 'sound',
          onPick: () => {
            this.change(site.id, (state % SONG) | PARTY | ((i + 1) * SONG));
            this.singing = { room: site.id, left: 70 };
            this.stage.hold('dance');
            this.stage.say('조명이 켜졌어요. 함께 불러요.');
          },
        })),
        close,
      ),
    );
  }

  /** 사진관의 빈 의자에 앉아서 사진 화면을 연다. */
  private pose(site: RoomSite): void {
    const { stage } = this;
    const free = this.open(site).seats.slice(0, 4).find(({ place }) => !stage.sitter(place));
    if (free) this.sit(free);
    this.options.onPhoto();
  }

  // 매 프레임

  /** 어느 방에 있는지 살피고, 다가가는 방을 미리 준비한다. */
  private look(): void {
    const { motion, world } = this.stage;
    const { terrain, rooms } = world;
    const { x, y, z } = motion.position;
    // 로비의 뒷벽 너머에 승강기 칸이 있으므로, 로비에 있던 사람은 조금 넓게 본다.
    let site = rooms.at(x, z, terrain.floor || this.here?.lift ? 0.5 : 0, terrain.floor);
    // 손을 잡고 따라가면 앞사람이 들어간 방으로 함께 들어간다.
    const leader = this.stage.leader();
    if (leader && leader.player.floor !== terrain.floor) site = rooms.at(x, z, 0.5, leader.player.floor) ?? site;
    if (site) {
      if (site.lift) this.runOf(site.lift);
      site = stepOver(site, x, z);
      if (site.aloft) this.open(site);
    }
    terrain.floor = site ? floorOf(site) : 0;
    this.here = site && (site.aloft || Math.abs(y - site.y) < 1.5) ? site : null;
    for (const near of rooms.near(x, z)) if (!near.aloft && !this.known.has(near.id) && contains(near, x, z, PREPARE)) {
      this.open(near);
      break;
    }
  }

  update(dt: number): void {
    const { stage, guests } = this;
    this.time += dt;
    this.runLifts(dt);
    this.look();
    guests.length = 0;
    guests.push(stage.motion.position);
    for (const { player } of stage.family) guests.push(player.position);
    stage.world.guests = guests;
    this.hear();
    this.wait(dt);
    if (this.having) this.eat(dt, this.having);
    if (this.warming > 0) {
      this.warming -= dt;
      stage.me.reachLocal('left', 0.13, 0.86, 0.36);
      stage.me.reachLocal('right', -0.13, 0.86, 0.36);
      if (this.warming <= 0 || stage.held !== 'idle') {
        this.warming = 0;
        if (stage.held === 'idle') stage.hold(null);
      }
    }
    for (const { player, avatar, peer } of stage.family) if (player.item === ITEM.treat) this.gesture(avatar, player.a, player.place, this.time + peer.profile.tint * 0.6);
  }

  private runLifts(dt: number): void {
    const { stage, here } = this;
    for (const run of this.lifts.values()) {
      const { lift } = run;
      if (!run.moving || !run.update(dt)) continue;
      const { label } = lift.stops[lift.at];
      if (here === lift.cabin) stage.say(`${label}에 도착했어요. 내려서 둘러보세요.`);
      if (here?.lift === lift) stage.sound.ding(0.8);
    }
    if (this.scoping > 0) {
      this.scoping -= dt;
      if (stage.motion.speed > 0.3) this.scoping = 0;
    }
    stage.rig.zoom = this.scoping > 0 ? 0.32 : 1;
  }

  /** 노래방이나 라디오의 음악은 그 방에 있는 사람에게 들리고, 문밖에서는 작게 들린다. */
  private hear(): void {
    const { stage, here } = this;
    const { x, z } = stage.motion.position;
    let near = 0;
    let station = 0;
    for (const site of stage.world.rooms.near(x, z)) {
      if (site.aloft && site !== here) continue;
      const song = Math.floor((this.rooms[site.id]?.[1] ?? 0) / SONG);
      if (song === 0 || site.kind === 'cabin') continue;
      const p = inward(site, x, z);
      const level = site === here ? 1 : p.z > 0 ? Math.max(0, 0.45 - p.z * 0.05 - Math.max(0, Math.abs(p.x) - site.w / 2) * 0.08) : 0;
      if (level > near) [near, station] = [level, song];
    }
    if (near > 0 || this.heard) stage.sound.setRadio(station, near, here !== null, 2);
    this.heard = near > 0;
  }
  private heard = false;

  private wait(dt: number): void {
    const { stage, clawing, washing, singing } = this;
    if (clawing) {
      clawing.left -= dt;
      stage.me.reach('right', clawing.at);
      if (clawing.left <= 0) {
        this.clawing = null;
        // 세 번째에는 꼭 뽑힌다.
        if (this.here && (this.tries >= 3 || Math.random() < 0.45)) {
          this.tries = 0;
          this.act(this.here, 'claw');
          stage.me.playOnce('cheer');
          this.take(pickOf(PRIZES), this.here);
        } else stage.say('아, 아깝게 놓쳤어요. 한 번 더 해 볼까요?');
      }
    }
    if (washing) {
      washing.left -= dt;
      if (washing.left <= 0) {
        this.washing = null;
        this.change(washing.room, (this.rooms[washing.room]?.[1] ?? 0) & ~SPIN);
        if (this.here?.id === washing.room) stage.say('빨래가 다 됐어요. 햇볕 냄새가 나요.');
      }
    }
    if (singing) {
      singing.left -= dt;
      const state = this.rooms[singing.room]?.[1] ?? 0;
      if (singing.left > 0 && state >= SONG && this.here?.id === singing.room) return;
      this.singing = null;
      if (state < SONG) return;
      this.change(singing.room, state % SONG & ~PARTY);
      const site = stage.world.rooms.byId.get(singing.room);
      if (site && this.here === site) this.act(site, 'clap');
    }
  }

  private eat(dt: number, having: { treat: number; time: number }): void {
    const { stage } = this;
    const { manner, name } = treats[having.treat];
    having.time += dt;
    this.gesture(stage.me, having.treat, stage.place, having.time);
    if (manner === 'hold') return;
    if (having.time > this.gulpAt) {
      this.gulpAt += 3;
      if (manner !== 'bite') stage.sound.slurp();
    }
    if (having.time < MEAL) return;
    this.finish(true);
    const { position } = stage.me.group;
    stage.float('맛있어요', new Vector3(position.x, position.y + stage.me.height + 0.2, position.z));
    stage.say(`${name}, 잘 먹었습니다.`);
  }

  /** 한 손으로 들어서 입으로 가져가거나, 상에 놓인 그릇에서 떠먹는다. */
  private gesture(avatar: Avatar, index: number, place: number, t: number): void {
    const { manner } = treats[index] ?? treats[0];
    const table = place >= PLACE.room ? this.tableOf(place) : null;
    if (avatar.clip === 'dance' || avatar.clip === 'cheer') return;
    const lift = manner === 'hold' ? 0 : Math.max(0, Math.sin((t * Math.PI * 2) / 3 - 1.4));
    const { shoulder } = avatar.reachOf;
    const chin = avatar.eyeHeight - 0.19;
    if (manner === 'dish' && table) {
      this.mouth.set(-0.03, chin, 0.24).applyQuaternion(avatar.group.quaternion).add(avatar.group.position);
      avatar.reach('right', this.point.copy(table).setY(table.y + 0.09).lerp(this.mouth, lift));
      return;
    }
    const seated = place !== PLACE.ground;
    const low = seated ? shoulder - 0.06 : shoulder - 0.17;
    avatar.reachLocal('right', -0.12 + lift * 0.07, low + (chin - low) * lift, 0.31 - lift * 0.06);
  }

  private tableOf(place: number): Vector3 | null {
    const site = this.stage.world.rooms.byId.get(roomOf(place));
    return site ? (this.open(site).seats.find((seat) => seat.place === place)?.table?.at ?? null) : null;
  }

  late(): void {
    const { stage, props, having } = this;
    if (having) this.carry(ME, stage.me, having.treat, stage.place);
    else props.release(ME);
    for (const { id, player, avatar } of stage.family) {
      if (player.item === ITEM.treat) this.carry(id, avatar, player.a, player.place);
      else props.release(id);
    }
  }

  private carry(id: string, avatar: Avatar, index: number, place: number): void {
    const prop = this.props.take(id, (fresh) => (fresh.visible = true));
    dressTreat(prop, index);
    const table = treats[index]?.manner === 'dish' && place >= PLACE.room ? this.tableOf(place) : null;
    if (table) {
      prop.position.copy(table);
      prop.quaternion.copy(avatar.group.quaternion);
      return;
    }
    avatar.group.updateMatrixWorld(true);
    avatar.handPosition('right', prop.position);
    prop.position.y -= 0.03;
    prop.quaternion.copy(avatar.group.quaternion);
  }

  private finish(cheer: boolean): void {
    this.having = null;
    this.props.release(ME);
    if (cheer) this.stage.sound.sparkle();
  }

  get item(): number {
    return this.having ? ITEM.treat : ITEM.none;
  }

  get a(): number {
    return this.having?.treat ?? 0;
  }

  onEvent(event: GameEvent, from: Member): void {
    const { stage } = this;
    if (event.type === 'room') this.show(event.room, event.act);
    if (event.type !== 'treat') return;
    const mine = event.to === stage.sync.id;
    from.avatar.playOnce('reach');
    const { name } = treats[event.treat] ?? treats[0];
    if (!mine) return;
    if (stage.place === PLACE.ground || stage.place >= PLACE.room) {
      this.having = { treat: Math.min(event.treat, treats.length - 1), time: 0 };
      this.gulpAt = 2.2;
    }
    stage.sound.sparkle();
    stage.say(`${from.name} 님이 ${name} 하나를 주었어요.`);
  }

  onLeave(id: string): void {
    this.props.release(id);
  }

  onShared({ rooms = {} }: Shared): void {
    const { world } = this.stage;
    for (const key of new Set([...Object.keys(rooms), ...Object.keys(this.rooms)])) {
      const state = rooms[key]?.[1] ?? 0;
      if (state === (this.rooms[key]?.[1] ?? 0)) continue;
      const site = world.rooms.byId.get(Number(key));
      if (site?.kind === 'cabin') {
        // 멀리 있는 승강기는 움직이는 모습을 볼 사람이 없으므로 바로 옮긴다.
        if (site.lift) this.runOf(site.lift).go(state, !this.watching(site.lift));
        continue;
      }
      world.switchRoom(Number(key), { dark: (state & DARK) > 0, screen: (state & SCREEN) > 0, party: (state & PARTY) > 0, spin: (state & SPIN) > 0 });
    }
    this.rooms = rooms;
  }

  private watching({ cabin }: Lift): boolean {
    const { position } = this.stage.motion;
    return Math.hypot(position.x - cabin.x, position.z - cabin.z) < 30;
  }

  drop(): void {
    this.having = null;
    this.clawing = null;
    this.warming = 0;
  }
}
