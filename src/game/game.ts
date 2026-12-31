import { Vector3 } from 'three';
import { keepAwake } from '../core/awake';
import type { Sound } from '../core/sound';
import type { Peer } from '../net/contract';
import { createInvite, inviteUrl, parseInvite, roomName, type Invite } from '../net/invite';
import { openLink } from '../net/link';
import type { ClockData, GameEvent, Shared } from '../net/messages';
import { shareLink } from '../net/share';
import { Sync } from '../net/sync';
import type { Transport } from '../net/transport';
import { POUCHES } from '../net/validate';
import type { Avatar, AvatarMaker } from '../player/avatar';
import { CameraRig, type Subject } from '../player/camera-rig';
import { FAMILY_LIMIT } from '../player/family';
import { Input } from '../player/input';
import { wrapAngle } from '../player/motion';
import { prefersReducedMotion } from '../ui/dom';
import type { RowNote } from '../ui/family-row';
import { HudView } from '../ui/hud';
import type { LobbyView } from '../ui/lobby';
import type { Look } from '../ui/looks';
import { photoResult, PhotoView } from '../ui/photo';
import { ModelView, TourView } from '../ui/stage-bars';
import { vehicles } from '../player/vehicles';
import type { CornerState } from '../ui/corner-map';
import type { WorldApi } from '../world/api';
import { HOUR } from '../world/timeline';
import type { Action, Member, Stage } from './activity';
import { areaAt } from './areas';
import { Crew } from './crew';
import type { EngineApi } from './host';
import { Gala } from './gala';
import { LobbyScene } from './lobby-scene';
import { Marker } from './marker';
import { ModelViewer } from './model-viewer';
import { Moments } from './moments';
import { NameTags } from './name-tags';
import { createPlayground, type Playground } from './playground';
import { Prompter } from './prompter';
import { ScenicTour } from './scenic-tour';
import { bikeOf, groupOf, inBack, isDriver, onFloor, PLACE, Seats, vehicleOf } from './seats';
import { load, save } from './settings';
import { startHour, SunClock } from './sun-clock';
import { Travel } from './travel';
import { Walker } from './walker';
import { roomName as nameOfRoom } from './whereabouts';
import { Windows } from './windows';

type Mode = 'lobby' | 'play' | 'photo' | 'sheet' | 'tour' | 'models';

const CLOCK_EVERY = 3;
const AREA_EVERY = 0.7;
/** 들어와서 이만큼(초) 아무도 만나지 못하면 이 방의 시간을 내가 정한다. */
const ALONE_AFTER = 6;
/** 두 사람이 같은 자리에 이만큼(초) 겹쳐 있으면 한 사람이 옮긴다. 자리를 맞바꾸는 짧은 순간은 기다려 준다. */
const OVERLAP = 0.8;
/** 가족사진에 이름을 넣는 거리(m) */
const IN_PHOTO = 7;
const MOST_GREETINGS = 5;
/** 앉은 자리에서 볼 때 눈보다 조금 높은 곳에서 본다(m). 버스의 뒷줄은 앞사람의 머리 너머가 보여야 한다. */
const EYES_UP = { front: 0.03, back: 0.2 };

/** 방에 들어온 뒤에만 있는 것들 */
interface Session {
  sync: Sync;
  stage: Stage;
  play: Playground;
  prompter: Prompter;
  moments: Moments;
  tags: NameTags;
  windows: Windows;
}

export class Game {
  private mode: Mode = 'lobby';
  private readonly input: Input;
  private readonly rig: CameraRig;
  private readonly seats = new Seats();
  private readonly walker: Walker;
  private readonly crew: Crew;
  private readonly me: Avatar;
  private readonly clock: SunClock;
  private readonly marker: Marker;
  private readonly hud: HudView;
  private readonly photoView: PhotoView;
  private readonly tour: ScenicTour;
  private readonly tourView: TourView;
  private readonly modelView: ModelView;
  private readonly lobbyScene: LobbyScene;
  private readonly travel: Travel;
  private readonly gala: Gala;
  private models: ModelViewer | null = null;
  /** 열려 있는 창을 닫는다. */
  private closeSheet: (() => void) | null = null;
  private readonly subject: Subject;
  private readonly eye = new Vector3();
  private session: Session | null = null;
  private invite: Invite | null = null;
  private view: HTMLElement;
  private lastFrame = 0;
  private sinceClock = 0;
  private sinceArea = 0;
  private sinceReply = 0;
  private sinceAwake = Infinity;
  private alone = 0;
  private overlap = 0;
  private area: string | null = null;
  private horning = false;
  private offering: SunClock['waiting'] = null;
  /** 가족에게 보이는 내 이름. 같은 이름이 있으면 번호가 붙는다. */
  private calledAs = '';

  constructor(
    private readonly engine: EngineApi,
    private readonly world: WorldApi,
    maker: AvatarMaker,
    private readonly sound: Sound,
    lobby: LobbyView,
    private readonly ui: HTMLElement,
    canvas: HTMLCanvasElement,
    look: Look,
    private readonly connect: (invite: Invite) => Transport = openLink,
  ) {
    this.input = new Input(canvas);
    this.rig = new CameraRig(engine.camera, world.terrain, this.input);
    this.rig.calm = prefersReducedMotion();
    this.walker = new Walker(world, this.input, this.rig, this.seats, sound);
    this.walker.onRelease = () => this.dropEverything();
    this.me = maker.make(look.figure, look.tint);
    this.crew = new Crew(maker, engine.scene, world, this.seats);
    this.clock = new SunClock(world.clock);
    this.marker = new Marker(world);
    this.subject = { position: this.walker.motion.position, heading: 0, speed: 0, lift: 0, eyes: this.me.eyeHeight, company: new Vector3(), spread: 0, car: null, driving: false, seat: null, turn: null };
    const settings = { muted: load('muted') === '1', large: load('large') === '1' };
    sound.muted = settings.muted;
    this.enlarge(settings.large);
    this.hud = new HudView(
      {
        onFamily: () => this.session?.windows.family(),
        onInvite: () => void this.callFamily(),
        onMap: () => this.session?.windows.map(),
        onPhoto: () => this.startPhoto(),
        onLetter: () => this.session?.play.letters.write(),
        onWish: () => this.session?.play.wishes.write(),
        onTour: () => this.startTour(),
        onModels: () => this.startModels(),
        onSky: () => this.session?.windows.sky(),
        onCar: () => this.session?.windows.cars(),
        onPouches: () => this.session?.windows.pouches(),
        onHelp: () => this.session?.windows.help(),
        onMute: (muted) => {
          sound.muted = muted;
          save('muted', muted ? '1' : '0');
        },
        onLarge: (large) => {
          this.enlarge(large);
          save('large', large ? '1' : '0');
        },
        onGesture: (kind) => {
          this.session?.play.gestures.play(kind);
          this.gala.gesture(kind);
        },
        onJump: () => this.session?.play.jumps.jump(),
        onGuideEnd: () => this.marker.clear(),
      },
      settings,
    );
    this.travel = new Travel({ world, walker: this.walker, rig: this.rig, hud: this.hud, crew: this.crew, me: this.me, rides: () => this.session?.play.rides ?? null, bikes: () => this.session?.play.bikes ?? null, dropEverything: () => this.dropEverything() });
    this.photoView = new PhotoView({
      onPose: (pose) => this.session?.play.photo.pose(pose),
      onShoot: () => void this.shoot(),
      onGather: () => this.session?.play.family.call(),
      onClose: () => this.backToPlay(),
    });
    this.tour = new ScenicTour(world, engine);
    this.tourView = new TourView({ onStep: (step) => this.tour.next(step), onClose: () => this.backToPlay() });
    this.tour.onScene = (title, index, total) => this.tourView.setScene(title, index, total);
    this.tour.onDip = (dark) => this.tourView.setDip(dark);
    this.modelView = new ModelView({ onStep: (step) => this.models?.next(step), onClose: () => this.backToPlay() });
    this.view = lobby.element;
    ui.append(this.hud.overlay);
    this.input.onStick = (stick) => this.hud.setStick(stick);
    this.input.onTap = (x, y) => this.tap(x, y);
    this.input.onKey = (code) => this.shortcut(code);
    this.input.canMove = false;
    engine.scene.add(this.me.group);
    this.lobbyScene = new LobbyScene(world, engine, lobby, this.me);
    this.walker.motion.position.copy(this.me.group.position);
    this.gala = new Gala({
      engine,
      world,
      sound,
      hud: this.hud,
      rig: this.rig,
      walker: this.walker,
      clock: this.clock,
      me: this.me,
      maker,
      lobby,
      ui: this.hud.overlay,
      release: () => this.release(),
      travel: (ready) => this.travel.gather(ready),
      offerView: () => this.travel.offerView(),
      openPhoto: (image, names) => void this.openSheet((close) => photoResult(image, { names, date: new Date() }, close)),
    });
    // 저녁에는 불빛이 켜진 바다를, 낮에는 해뜨기 전의 하늘을 보여 준다.
    this.clock.value = startHour(new Date()) === HOUR.dusk ? HOUR.night - 0.1 : 0.5;
    this.clock.snap();
    this.rig.shot = this.lobbyScene.shot;
    engine.onResize(() => this.rig.resized());
    engine.onUpdate((dt, time) => this.update(dt, time));
  }

  private enlarge(large: boolean): void {
    this.ui.toggleAttribute('data-large', large);
  }

  // 입장

  /** 입장 화면에서 모습이나 색을 바꾼다. */
  pick({ figure, tint }: Look): void {
    this.me.dress(figure, tint);
    this.me.playOnce('wave');
  }

  /** 입장 버튼을 누른 직후에 호출한다. 공유 창과 소리는 사용자의 조작 안에서만 시작할 수 있다. */
  enter(name: string): void {
    if (this.session) return;
    this.sound.unlock();
    keepAwake();
    const invited = parseInvite(location.hash);
    const invite = invited ?? createInvite();
    this.invite = invite;
    const creatorKey = `host:${invite.room}`;
    const creator = !invited || load(creatorKey) === '1';
    this.clock.value = startHour(new Date());
    if (!invited) {
      save(creatorKey, '1');
      history.replaceState(null, '', inviteUrl(invite));
      void this.callFamily();
      this.clock.settle();
    }

    const { figure, tint } = this.me;
    const sync = new Sync(this.connect(invite), roomName(invite), creator, { name, figure, tint, away: false });
    this.calledAs = sync.me.name;
    sync.readClock = () => this.clock.data;
    const stage = this.createStage(sync);
    const play = createPlayground(stage, { onPhoto: () => this.startPhoto(), onLook: () => this.session?.windows.look() });
    this.walker.follow = (dt, pushed) => play.hands.follow(dt, pushed);
    this.walker.leader = () => play.hands.lead;
    this.session = {
      sync,
      stage,
      play,
      prompter: new Prompter(this.hud, this.engine, stage, play, (member) => {
        const head = this.engine.project(this.eye.copy(member.player.position).setY(member.player.position.y + member.avatar.height)) ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        this.greet(member, head.x, head.y);
      }),
      moments: new Moments(
        this.world,
        this.sound,
        play.fireworks,
        play.fleet,
        {
          countdown: (left, quiet) => this.hud.countdown(left, quiet),
          title: (text, sub) => this.hud.title(text, sub),
          caption: (text) => this.hud.showCaption(text),
        },
        { onShow: () => this.travel.offerView() },
      ),
      tags: new NameTags(this.hud.tags, this.engine),
      windows: new Windows({
        sync,
        play,
        world: this.world,
        hud: this.hud,
        walker: this.walker,
        crew: this.crew,
        clock: this.clock,
        marker: this.marker,
        travel: this.travel,
        me: this.me,
        open: (build) => this.openSheet(build),
        onInvite: () => void this.callFamily(),
        onLook: (look) => {
          this.pick(look);
          sync.setProfile(look);
          this.showFamily();
        },
      }),
    };
    this.models = new ModelViewer(this.world, this.input, play.rides.list.map(({ body }) => body), this.engine.camera);
    this.models.onHero = (title, note) => this.modelView.setHero(title, note);
    this.listenTo(sync);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.sinceAwake = 0;
      sync.setProfile({ away: document.hidden });
    });
    this.onShared(sync.shared, true);
    this.gala.enter({ stage, play, room: roomName(invite) });

    const spawn = this.travel.standAt('spawn');
    this.walker.motion.place(spawn.x, spawn.z, spawn.heading);
    this.lobbyScene.close();
    this.hud.map.prepare(this.world);
    this.rig.face(this.world.headings.spawn, -0.05);
    this.rig.shot = null;
    this.input.canMove = true;
    this.mode = 'play';
    this.show(this.hud.element);
    this.showFamily();
    this.hud.showHint();
  }

  private listenTo({ events }: Sync): void {
    events.on('status', (status) => {
      this.showFamily();
      if (status === 'full') this.hud.say('여덟 명이 모두 모인 바닷가예요. 자리가 나면 자동으로 함께해요.');
    });
    events.on('join', (peer) => this.onJoin(peer));
    events.on('leave', (peer) => this.onLeave(peer));
    events.on('profile', (peer) => {
      this.crew.change(peer);
      this.showFamily();
    });
    events.on('me', ({ name, figure, tint }) => {
      const recolored = tint !== this.me.tint;
      this.me.dress(figure, tint);
      if (name !== this.calledAs) this.hud.say(`같은 이름이 있어서 가족에게 '${name}'로 보여요.`);
      this.calledAs = name;
      this.gala.dress();
      if (recolored) this.hud.say('다른 가족과 색이 겹쳐서 새 색으로 바꾸었어요.');
      this.showFamily();
    });
    events.on('pose', ({ from, pose }) => this.crew.receive(from.id, pose));
    events.on('event', ({ from, event }) => this.onEvent(from, event));
    events.on('shared', (shared) => this.onShared(shared, false));
    events.on('clock', (clock) => this.onClock(clock));
  }

  /** 놀거리에 필요한 기능만 묶어서 넘긴다. 바뀔 수 있는 값은 getter로 읽는다. */
  private createStage(sync: Sync): Stage {
    const { walker, hud, crew, me } = this;
    return {
      engine: this.engine,
      world: this.world,
      sound: this.sound,
      motion: walker.motion,
      input: this.input,
      rig: this.rig,
      seats: this.seats,
      sync,
      me,
      family: crew.family,
      member: (id) => crew.member(id),
      leader: () => crew.family.find(({ peer }) => peer.profile.tint + 1 === walker.leader()) ?? null,
      nearest: (at, range, accept) => crew.nearest(at, range, accept),
      sitter: (place) => crew.sitter(place),
      get held() {
        return walker.held;
      },
      get place() {
        return walker.place;
      },
      say: (text) => hud.say(text),
      blink: (run) => hud.blink(run),
      float: (text, at) => {
        const screen = this.engine.project(at);
        if (screen) hud.float(text, screen.x, screen.y);
      },
      hold: (clip) => {
        walker.hold(clip);
        hud.hideHint();
      },
      sit: (place, force) => this.sit(place, force ?? false),
      stand: (x, z, heading) => {
        walker.stand(x, z, heading);
        this.rig.setView('walk');
      },
      leap: () => this.mode === 'play' && walker.leap(),
      walkTo: (at, heading, clip) => {
        if (walker.place !== PLACE.ground) this.dropEverything();
        walker.walkTo(at, heading, clip);
      },
      dropEverything: () => this.dropEverything(),
      open: (build) => this.openSheet(build),
      ask: (text, yes, no, answer) => this.ask(text, yes, no, answer),
    };
  }

  // 가족

  private async callFamily(): Promise<void> {
    const { invite, session } = this;
    if (!invite) return;
    if (session && session.sync.peers.length + 1 >= FAMILY_LIMIT) {
      this.hud.say('여덟 명이 모두 모였어요. 이제 함께 놀아요.');
      return;
    }
    const result = await shareLink(inviteUrl(invite));
    if (result === 'copied') this.hud.say('초대 링크를 복사했어요. 가족 대화방에 붙여 넣어 주세요.');
    if (result === 'failed') this.hud.say('링크를 복사하지 못했어요. 주소창의 주소를 보내 주세요.');
  }

  private showFamily(): void {
    const sync = this.session?.sync;
    if (!sync) return;
    const { me, peers, status } = sync;
    const notes: Partial<Record<typeof status, RowNote>> = {
      full: { title: '여덟 명이 모두 모였어요', text: '자리가 나면 함께해요' },
      offline: { title: '연결하는 중이에요', text: '되면 바로 이어 드릴게요' },
    };
    this.hud.crew.set([me, ...peers.map(({ profile }) => profile)], notes[status] ?? null);
  }

  private onJoin(peer: Peer): void {
    const isNew = this.crew.join(peer);
    this.showFamily();
    if (!isNew) return;
    this.hud.announce(peer.profile.name, '왔어요.');
    this.sound.sparkle();
  }

  private onLeave({ id, profile }: Peer): void {
    const { session } = this;
    for (const activity of session?.play.activities ?? []) activity.onLeave?.(id);
    session?.tags.remove(id);
    this.crew.leave(id);
    this.showFamily();
    this.hud.announce(profile.name, '나갔어요.');
  }

  private onEvent(from: Peer, event: GameEvent): void {
    const member = this.crew.known(from.id);
    if (!member) return;
    for (const activity of this.session?.play.activities ?? []) activity.onEvent?.(event, member);
  }

  private onShared(shared: Shared, first: boolean): void {
    const play = this.session?.play;
    if (!play) return;
    for (const activity of play.activities) activity.onShared?.(shared, first);
    this.hud.setPouches(play.pouches.count, POUCHES);
  }

  /** 내 시간이 더 앞서 있으면 답장을 보내서 따라오게 한다. */
  private onClock(clock: ClockData): void {
    if (!this.clock.receive(clock) || this.sinceReply < 1) return;
    this.sinceReply = 0;
    this.session?.sync.sendClock(this.clock.data);
  }

  /** 다른 사람의 요청을 보여 준다. 편지를 쓰는 것처럼 다른 화면을 보는 중이면 방해하지 않고 알림만 띄운다. */
  private ask(text: string, yes: string, no: string, answer: (accepted: boolean) => void): void {
    if (this.mode !== 'play' && this.mode !== 'photo') {
      this.hud.say(text);
      answer(false);
      return;
    }
    this.hud.ask(text, yes, no, answer);
  }

  /** 화면을 짧게 눌렀을 때. 가족을 눌렀으면 그 사람에게 할 수 있는 일을 보여 준다. */
  private tap(x: number, y: number): void {
    this.hud.closeMenus();
    const { session } = this;
    if (!session || this.mode !== 'play' || this.rig.shot) return;
    const member = session.tags.pick(x, y, this.crew.family);
    if (member) this.greet(member, x, y);
  }

  private greet(member: Member, x: number, y: number): void {
    const actions: Action[] = [];
    for (const activity of this.session?.play.activities ?? []) actions.push(...(activity.toward?.(member) ?? []));
    const beside = this.travel.wayTo(member);
    if (beside && actions.length < MOST_GREETINGS) actions.push({ id: 'beside', label: beside, short: beside === '옆으로 가기' ? '옆으로' : '타기', icon: 'walk', act: () => this.travel.goBeside(member.id) });
    if (actions.length === 0) return;
    this.sound.pop();
    this.hud.greet({ name: member.name, tint: member.peer.profile.tint, actions: actions.slice(0, MOST_GREETINGS) }, x, y);
  }

  // 자리와 자세

  private sit(place: number, force: boolean): boolean {
    if (!force && this.crew.sitter(place)) return false;
    if (!force) this.dropEverything();
    this.walker.sit(place);
    this.overlap = 0;
    if (vehicleOf(place) < 0) this.rig.setView('sit');
    this.hud.hideHint();
    this.session?.prompter.refresh();
    return true;
  }

  /** 하던 일을 멈추고 두 손을 비운다. */
  private dropEverything(): void {
    for (const activity of this.session?.play.activities ?? []) activity.drop?.();
    if (this.walker.place !== PLACE.ground) this.session?.stage.stand();
    this.walker.hold(null);
  }

  /** 두 사람이 같은 순간에 같은 자리에 앉았으면 한 사람만 옆자리로 옮긴다. 양쪽 화면이 같은 사람을 고른다. */
  private shareSeats({ sync, play }: Session, dt: number): void {
    const { place } = this.walker;
    const rival = this.crew.sitter(place);
    this.overlap = rival ? this.overlap + dt : 0;
    if (!rival || this.overlap < OVERLAP) return;
    // 자리를 비웠다가 막 돌아온 사람이 양보한다.
    const yields = this.sinceAwake < 5 || (!rival.peer.profile.away && sync.id > rival.id);
    if (!yields) return;
    this.overlap = 0;
    const [first, count] = groupOf(place);
    for (let step = 1; step < count; step++) {
      const next = first + ((place - first + step) % count);
      if (isDriver(next) || this.crew.sitter(next) || !this.seats.find(next)) continue;
      this.sit(next, true);
      if (bikeOf(next) >= 0) this.hud.say(`${rival.name} 님이 먼저 잡아서 뒤에 탔어요.`);
      return;
    }
    this.hud.say(`${rival.name} 님이 먼저 앉은 자리예요.`);
    if (vehicleOf(place) < 0) this.dropEverything();
    else {
      play.rides.drop();
      play.bikes.drop();
    }
  }

  // 화면 전환

  private show(view: HTMLElement): void {
    if (this.view.isConnected) this.view.replaceWith(view);
    else this.ui.prepend(view);
    this.view = view;
  }

  private leaveHud(mode: Mode, view: HTMLElement): void {
    this.mode = mode;
    this.input.reset();
    this.input.canMove = false;
    this.show(view);
    view.focus({ preventScroll: true });
  }

  private backToPlay(): void {
    if (this.mode === 'photo' && this.walker.place === PLACE.ground) {
      this.walker.hold(null);
      const { motion } = this.walker;
      motion.heading = wrapAngle(motion.heading + Math.PI);
      this.rig.face(motion.heading);
    }
    const far = this.mode === 'tour' || this.mode === 'models';
    this.mode = 'play';
    this.input.canMove = true;
    this.rig.shot = null;
    if (far) this.rig.snap();
    this.show(this.hud.element);
  }

  /** 무엇을 보고 있든 걸어 다니는 화면으로 돌아온다. */
  private release(): void {
    const { session } = this;
    if (!session) return;
    this.hud.closeMenus();
    session.play.family.end();
    this.closeSheet?.();
    if (this.mode !== 'play') this.backToPlay();
  }

  private startPhoto(): void {
    const { session, walker } = this;
    if (!session || this.mode !== 'play' || this.driving()) return;
    if (walker.place === PLACE.ground) this.dropEverything();
    if (this.rig.view === 'cabin') session.play.rides.changeView();
    this.leaveHud('photo', this.photoView.element);
    session.play.photo.start();
    this.rig.shot = session.play.photo.shot;
  }

  private async shoot(): Promise<void> {
    const { session, walker } = this;
    if (!session) return;
    const { position } = walker.motion;
    const names = [session.sync.me.name, ...this.crew.family.filter(({ player }) => player.position.distanceTo(position) < IN_PHOTO).map(({ name }) => name)];
    let image: Blob;
    try {
      image = await this.engine.capture(this.photoView.frame.getBoundingClientRect());
    } catch {
      this.hud.say('사진을 만들지 못했어요. 다시 찍어 주세요.');
      return;
    }
    this.photoView.blink();
    this.sound.click();
    const result = photoResult(image, { names, date: new Date() }, () => {
      result.remove();
      this.photoView.element.hidden = false;
      this.photoView.shutter.focus({ preventScroll: true });
    });
    this.photoView.element.hidden = true;
    this.hud.overlay.before(result);
    result.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
  }

  private startTour(): void {
    if (this.mode !== 'play' || this.driving()) return;
    this.leaveHud('tour', this.tourView.element);
    this.tour.start();
    this.tour.update(0);
    this.rig.shot = this.tour.shot;
    this.rig.snap();
  }

  private startModels(): void {
    if (this.mode !== 'play' || !this.models || this.driving()) return;
    this.leaveHud('models', this.modelView.element);
    this.models.start();
    this.models.update(0);
    this.rig.shot = this.models.shot;
    this.rig.snap();
  }

  /** 직접 운전하는 중에는 앞을 봐야 한다. */
  private driving(): boolean {
    const play = this.session?.play;
    if (play?.bikes.driving && !play.bikes.current?.body.stopped) {
      this.hud.say('멈춰 서면 할 수 있어요.');
      return true;
    }
    if (!play?.rides.driving || play.rides.autopilot || play.rides.current?.body.stopped) return false;
    this.hud.say('차를 세우거나 자동 드라이브를 켜면 할 수 있어요.');
    return true;
  }

  private openSheet(build: (close: () => void) => HTMLElement): boolean {
    if (this.mode !== 'play') return false;
    const opener = document.activeElement;
    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      this.closeSheet = null;
      this.mode = 'play';
      this.input.canMove = true;
      this.show(this.hud.element);
      this.hud.restoreFocus(opener);
    };
    const element = build(close);
    this.closeSheet = close;
    this.leaveHud('sheet', element);
    (element.querySelector<HTMLElement>('input[type="text"], textarea') ?? element.querySelector<HTMLElement>('.primary:not(:disabled), .round'))?.focus({ preventScroll: true });
    return true;
  }

  private shortcut(code: string): void {
    const { session } = this;
    if (this.mode !== 'play' || !session) return;
    const { windows, play: { rides, bikes, jumps } } = session;
    if (code === 'KeyE' || code === 'Enter') this.hud.pressPrompt();
    else if (code === 'KeyQ') this.hud.pressSide();
    else if (code === 'KeyM') windows.map();
    else if (code === 'KeyF') windows.family();
    else if (code === 'Escape') this.hud.closeMenus();
    else if (code === 'KeyC' || (code === 'Space' && !rides.driving && !bikes.driving)) jumps.jump();
    else if (code === 'KeyX' || code === 'KeyZ') (rides.dial ?? bikes.dial)?.shift(code === 'KeyX' ? 1 : -1);
    else if (rides.driving && code === 'KeyL') rides.toggleLights();
    else if (rides.current && code === 'KeyR') rides.tune();
    else if (rides.current && code === 'KeyV') rides.changeView();
  }

  // 매 프레임

  private update(dt: number, time: number): void {
    const { session } = this;
    this.gala.update(dt);
    if (session) this.updatePlay(session, dt, time);
    else {
      this.clock.update(0, false);
      this.lobbyScene.update(dt, time);
      this.me.update(dt);
      this.rig.update(dt, this.subject);
    }
    const viewing = this.mode === 'tour' || this.mode === 'models' || this.mode === 'lobby';
    this.world.update(dt, time, this.engine.camera.position, viewing && this.rig.shot ? this.rig.shot.target : this.walker.motion.position);
  }

  /** 화면이 느려서 엔진이 줄여 준 시간 대신 실제로 흐른 시간. 하늘은 모든 휴대폰에서 같은 빠르기로 흘러야 한다. */
  private realTime(dt: number): number {
    const now = performance.now();
    const passed = this.lastFrame === 0 ? dt : (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    return Math.max(dt, Math.min(1, passed));
  }

  private updatePlay(session: Session, dt: number, time: number): void {
    const { walker, me, crew, clock } = this;
    const { sync, play, moments, prompter, tags } = session;
    const { motion } = walker;
    this.updateClock(session, this.realTime(dt));
    this.shareSeats(session, dt);

    for (const activity of play.activities) activity.move?.(dt, time);
    const clip = walker.move(dt, this.mode === 'play');
    me.setBase(clip, motion.speed);
    walker.settle(me);
    crew.move(dt);

    if (this.mode === 'photo') play.photo.update();
    if (this.mode === 'tour') this.tour.update(dt);
    if (this.mode === 'models') this.models?.update(dt);
    crew.glance(dt, me, motion.position, walker.place, motion.speed);
    for (const activity of play.activities) activity.update(dt, time);
    play.fireworks.update(dt);
    play.fleet.update(dt, time);
    moments.update(clock);
    this.rig.interest = play.visits.here ? null : (this.gala.watch(motion.position) ?? moments.watch(clock, motion.position));
    me.update(dt);
    crew.pose(dt, this.engine.camera.position);
    for (const activity of play.activities) activity.late?.(dt, time);

    this.follow(play, dt);
    this.report(play, dt, clip, sync);
    if (this.marker.update(dt, time, motion.position)) {
      this.hud.say(`${this.marker.name}에 도착했어요.`);
      this.sound.pop();
    }
    this.listen(play, dt);
    if (this.mode !== 'play') return;
    prompter.update(dt);
    this.hud.setJump(walker.place === PLACE.ground);
    tags.update(dt, crew.family, walker.place);
    this.guide();
    this.hud.map.update(dt, () => this.cornerState(play));
    this.holdHorn(play);
  }

  private updateClock({ sync }: Session, dt: number): void {
    const { clock } = this;
    const together = sync.peers.length > 0;
    clock.update(dt, together);
    const { music } = this.gala;
    this.sound.setSky(music ?? clock.shown, music !== null || !clock.held);
    this.sinceClock += dt;
    this.sinceReply += dt;
    this.sinceAwake += dt;
    this.alone = together ? 0 : this.alone + dt;
    if (this.alone > ALONE_AFTER) clock.settle();
    if (clock.waiting !== this.offering) {
      this.offering = clock.waiting;
      this.hud.offer(this.offering && { show: '드론쇼 시작하기', sunrise: '해돋이 보러 가기' }[this.offering], () => {
        clock.go();
        sync.sendClock(clock.data);
      });
    }
    if (!together || !sync.host || this.sinceClock < CLOCK_EVERY) return;
    this.sinceClock = 0;
    sync.sendClock(clock.data);
  }

  private follow({ rides, bikes, visits }: Playground, dt: number): void {
    const { subject, walker, rig, me, crew } = this;
    const { motion } = walker;
    const ride = rides.current ?? bikes.current;
    rig.indoors = this.mode === 'tour' || this.mode === 'models' || visits.here?.open ? null : visits.here;
    subject.heading = motion.heading;
    subject.speed = motion.speed;
    subject.lift = motion.leap.height;
    subject.eyes = onFloor(walker.place) ? me.eyeHeight - me.seatHeight * 6 : me.eyeHeight;
    subject.spread = ride ? 0 : crew.company(motion.position, subject.company);
    subject.car = ride?.body ?? null;
    subject.driving = (rides.driving && !rides.autopilot) || bikes.driving;
    const seat = rig.view === 'cabin' ? this.seats.find(walker.place) : null;
    subject.turn = seat?.turn ?? null;
    const up = inBack(walker.place) ? EYES_UP.back : EYES_UP.front;
    subject.seat = seat ? this.eye.set(0, me.eyeHeight - me.seatHeight + up, 0).applyQuaternion(seat.turn).add(seat.at) : null;
    rig.update(dt, subject);
  }

  private report(play: Playground, dt: number, clip: ReturnType<Walker['move']>, sync: Sync): void {
    let item = 0;
    let a = 0;
    let b = 0;
    for (const activity of play.activities) {
      if (!activity.item) continue;
      item = activity.item;
      a = activity.a ?? 0;
      b = activity.b ?? 0;
      break;
    }
    this.walker.report(dt, clip, item, a, b, (pose) => sync.sendPose(pose));
  }

  /** 물가에 가까울수록 파도 소리가 커지고, 새로운 구역에 들어서면 이름을 보여 준다. */
  private listen({ rides, bikes, visits }: Playground, dt: number): void {
    this.sinceArea += dt;
    if (this.sinceArea < AREA_EVERY) return;
    this.sinceArea = 0;
    const { terrain } = this.world;
    const { x, y, z } = this.engine.camera.position;
    let shore = 0;
    for (const reach of [0, 9, 22, 45, 80]) {
      if (terrain.heightAt(x + reach, z) < 0.2 || terrain.heightAt(x, z + reach) < 0.2 || terrain.heightAt(x, z - reach) < 0.2) {
        shore = 1 - reach / 100;
        break;
      }
    }
    // 건물 안에서는 파도 소리가 멀어진다.
    if (visits.here) shore *= 0.2;
    this.sound.setPlace(shore, Math.max(0, y), Math.abs((rides.current ?? bikes.current)?.body.speed ?? 0));
    const { position } = this.walker.motion;
    const area = nameOfRoom(this.world.rooms, position.x, position.z, this.world.terrain.floor) ?? areaAt(position.x, position.z);
    if (area === null || area === this.area || this.mode !== 'play') return;
    this.area = area;
    this.hud.showPlace(area);
  }

  private guide(): void {
    const { marker, rig } = this;
    if (!marker.active) {
      this.hud.setGuide(null);
      return;
    }
    const { position } = this.walker.motion;
    const dx = marker.at.x - position.x;
    const dz = marker.at.z - position.z;
    this.hud.setGuide(marker.name, Math.hypot(dx, dz), -wrapAngle(Math.atan2(dx, dz) - rig.yaw));
  }

  private cornerState({ rides, bikes, visits }: Playground): CornerState {
    const { walker: { motion: { position, heading } }, crew, marker, rig, me } = this;
    return {
      me: { x: position.x, z: position.z, heading, tint: me.tint },
      yaw: rig.yaw,
      riding: rides.current ? 'car' : bikes.current ? 'bike' : 'walk',
      family: crew.family.map(({ player, peer }) => ({ x: player.position.x, z: player.position.z, name: peer.profile.name, tint: peer.profile.tint })),
      cars: rides.list.map(({ body, spec }) => ({ x: body.position.x, z: body.position.z, long: spec === vehicles[0] })),
      bikes: bikes.list.filter((bike) => bike !== bikes.current).map(({ body }) => body.position),
      goal: marker.active ? marker.at : null,
      plan: visits.plan,
    };
  }

  private holdHorn({ rides, bikes }: Playground): void {
    const down = this.input.isDown('KeyH');
    if (down === this.horning) return;
    this.horning = down;
    rides.honk(down);
    bikes.honk(down);
  }

  /** 자동 시험과 개발 도구에서만 사용한다. */
  get debug() {
    const { mode, walker, rig, session, crew, clock, seats, hud, marker, input, me, gala } = this;
    return { mode, walker, rig, session, crew, clock, seats, hud, marker, input, me, gala };
  }
}
