import { Vector3 } from 'three';
import { keepAwake } from '../core/awake';
import type { Sound } from '../core/sound';
import { createInvite, inviteUrl, parseInvite, type Invite } from '../net/invite';
import { openLink } from '../net/link';
import type { ClockData, GameEvent, LinkStatus, Profile, Shared, Together, Who } from '../net/messages';
import { shareLink } from '../net/share';
import { Sync } from '../net/sync';
import type { Transport } from '../net/transport';
import { POUCHES } from '../net/validate';
import type { Avatar } from '../player/avatar';
import { CameraRig, type Shot, type Subject } from '../player/camera-rig';
import { Input } from '../player/input';
import { wrapAngle } from '../player/motion';
import { RemotePlayer } from '../player/remote';
import { prefersReducedMotion } from '../ui/dom';
import { HudView } from '../ui/hud';
import type { LobbyView } from '../ui/lobby';
import { mapSheet, type MapPlace } from '../ui/map-sheet';
import { photoResult, PhotoView } from '../ui/photo';
import { helpSheet, pouchList, skySheet } from '../ui/sheets';
import { ModelView, TourView } from '../ui/stage-bars';
import type { WorldApi } from '../world/api';
import { SUN_AZIMUTH } from '../world/layout';
import type { Stage } from './activity';
import { areaAt } from './areas';
import type { EngineApi } from './host';
import { Marker } from './marker';
import { ModelViewer } from './model-viewer';
import { createPlayground, type Playground } from './playground';
import { pouchNotes } from './pouches';
import { Prompter } from './prompter';
import { ScenicTour } from './scenic-tour';
import { headingOf, PLACE, Seats } from './seats';
import { SunClock } from './sun-clock';
import { SunriseShow } from './sunrise';
import { Walker } from './walker';

type Mode = 'lobby' | 'play' | 'photo' | 'sheet' | 'tour' | 'models';

/** 입장 화면에서 캐릭터의 발밑에 비워 두는 높이(px). 캐릭터 고르기와 이름 입력란이 들어간다. */
const LOBBY_FOOTER = 150;
/** 입장 화면의 하늘. 수평선이 붉어지기 시작할 때이다. */
const LOBBY_SKY = 0.5;
/** 해가 떠오르는 쪽을 바라보는 방향 */
const SUNRISE = Math.PI / 2 - SUN_AZIMUTH;
const CLOCK_EVERY = 3;
const AREA_EVERY = 0.7;

const statusText: Record<Exclude<LinkStatus, 'connected'>, [string, string]> = {
  searching: ['상대를 기다리는 중', '초대 링크 다시 보내기'],
  full: ['이미 두 명이 있는 방이에요', '다른 창을 닫아 주세요'],
  offline: ['인터넷 연결을 확인해 주세요', '연결되면 자동으로 다시 찾아요'],
};

const other = (who: Who): Who => (who === 'a' ? 'b' : 'a');

/** 방에 들어온 뒤에만 있는 것들 */
interface Session {
  sync: Sync;
  stage: Stage;
  play: Playground;
  prompter: Prompter;
  sunrise: SunriseShow;
}

export class Game {
  private mode: Mode = 'lobby';
  private readonly input: Input;
  private readonly rig: CameraRig;
  private readonly seats = new Seats();
  private readonly walker: Walker;
  private readonly clock: SunClock;
  private readonly marker: Marker;
  private readonly hud: HudView;
  private readonly photoView: PhotoView;
  private readonly tour: ScenicTour;
  private readonly tourView: TourView;
  private readonly modelView: ModelView;
  private models: ModelViewer | null = null;
  private readonly lobbyShot: Shot = { position: new Vector3(), target: new Vector3(), rigid: true };
  private readonly point = new Vector3();
  private readonly subject: Subject;
  private session: Session | null = null;
  private invite: Invite | null = null;
  private remote: RemotePlayer | null = null;
  private view: HTMLElement;
  private sinceClock = 0;
  private sinceArea = 0;
  private sinceReply = 0;
  private area: string | null = null;
  private horning = false;

  constructor(
    private readonly engine: EngineApi,
    private readonly world: WorldApi,
    private readonly avatars: Record<Who, Avatar>,
    private readonly sound: Sound,
    private readonly lobby: LobbyView,
    private readonly ui: HTMLElement,
    canvas: HTMLCanvasElement,
    private who: Who,
    private readonly connect: (invite: Invite) => Transport = openLink,
  ) {
    this.input = new Input(canvas);
    this.rig = new CameraRig(engine.camera, world.terrain, this.input);
    this.rig.calm = prefersReducedMotion();
    this.walker = new Walker(world, this.input, this.rig, this.seats, sound);
    this.walker.onRelease = () => this.dropEverything();
    this.clock = new SunClock(world.clock);
    this.clock.value = LOBBY_SKY;
    this.clock.snap();
    this.marker = new Marker(world);
    this.subject = { position: this.walker.motion.position, heading: 0, speed: 0, partner: null, car: null, seat: null, turn: null };
    this.hud = new HudView({
      onPartner: () => void this.shareAgain(),
      onMap: () => this.openMap(),
      onPhoto: () => this.startPhoto(),
      onLetter: () => this.session?.play.letters.write(),
      onTour: () => this.startTour(),
      onModels: () => this.startModels(),
      onSky: () => this.openSky(),
      onCar: () => this.session?.play.car.call(),
      onPouches: () => this.openPouches(),
      onHelp: () => this.openSheet((close) => helpSheet(close)),
      onMute: (muted) => (sound.muted = muted),
      onGesture: (kind) => this.session?.play.gestures.play(kind),
      onGuideEnd: () => this.marker.clear(),
    });
    this.photoView = new PhotoView({
      onPose: (pose) => this.session?.play.photo.pose(pose),
      onShoot: () => void this.shoot(),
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
    this.input.onTap = () => this.hud.closeMenus();
    this.input.onKey = (code) => this.shortcut(code);
    engine.onResize(() => this.rig.resized());
    this.standInLobby();
    engine.scene.add(avatars.a.group, avatars.b.group);
    engine.onUpdate((dt, time) => this.update(dt, time));
  }

  // 입장

  pick(who: Who): void {
    this.who = who;
    this.avatars[who].playOnce('wave');
  }

  /** 바다를 등지고 나란히 서서 화면을 바라본다. */
  private standInLobby(): void {
    const { spawnA, spawnB } = this.world.spots;
    const heading = -Math.PI / 2;
    for (const [who, spot, turn] of [['a', spawnA, 0.12], ['b', spawnB, -0.12]] as const) {
      const { group } = this.avatars[who];
      group.position.copy(spot);
      group.rotation.set(0, heading + turn, 0);
    }
    this.walker.motion.position.copy(spawnA).lerp(spawnB, 0.5);
    this.rig.shot = this.lobbyShot;
    this.input.canMove = false;
  }

  /** 입장 버튼을 누른 직후에 호출한다. 공유 창과 소리는 사용자의 조작 안에서만 시작할 수 있다. */
  enter(name: string): void {
    if (this.session) return;
    this.sound.unlock();
    keepAwake();
    const invited = parseInvite(location.hash);
    this.invite = invited ?? createInvite();
    const hostKey = `sunrise:host:${this.invite.room}`;
    const host = !invited || localStorage.getItem(hostKey) === '1';
    if (!invited) {
      try {
        localStorage.setItem(hostKey, '1');
      } catch {
        // 저장할 수 없는 브라우저에서는 새로 고친 뒤에 결정권만 달라진다.
      }
      history.replaceState(null, '', inviteUrl(this.invite));
      void this.shareAgain();
    }

    const sync = new Sync(this.connect(this.invite), this.invite.room, host, { name, who: this.who, away: false });
    // 별이 보이는 새벽에서 시작한다. 상대가 먼저 와 있으면 상대의 시간을 따른다.
    this.clock.value = 0.12;
    sync.readClock = () => this.clock.data;
    const stage = this.createStage(sync);
    const play = createPlayground(stage, { onPhoto: () => this.startPhoto() });
    this.walker.follow = (dt, pushed) => play.hands.follow(dt, pushed);
    this.session = {
      sync,
      stage,
      play,
      prompter: new Prompter(this.hud, this.engine, stage, play),
      sunrise: new SunriseShow(this.world, this.sound, play.fireworks, play.fleet, this.hud),
    };
    this.models = new ModelViewer(this.world, this.input, play.car.body, this.engine.camera);
    this.models.onHero = (title, note) => this.modelView.setHero(title, note);
    sync.events.on('status', () => this.showPartner());
    sync.events.on('partner', (partner) => this.onPartner(partner));
    sync.events.on('me', (me) => this.changeCharacter(me.who));
    sync.events.on('pose', (pose) => this.remote?.receive(pose));
    sync.events.on('event', (event) => this.onEvent(event));
    sync.events.on('shared', (shared) => this.onShared(shared, false));
    sync.events.on('clock', (clock) => this.onClock(clock));
    document.addEventListener('visibilitychange', () => sync.setProfile({ away: document.hidden }));
    this.onShared(sync.shared, true);

    const spawn = this.world.spots[this.who === 'a' ? 'spawnA' : 'spawnB'];
    this.walker.motion.place(spawn.x, spawn.z, Math.PI / 2);
    this.avatars[other(this.who)].group.visible = false;
    this.rig.face(Math.PI / 2 - 0.12, -0.05);
    this.rig.shot = null;
    this.input.canMove = true;
    this.mode = 'play';
    this.show(this.hud.element);
    this.showPartner();
    this.hud.showHint();
  }

  /** 놀거리에 필요한 기능만 묶어서 넘긴다. 캐릭터와 상대는 바뀔 수 있으므로 getter로 읽는다. */
  private createStage(sync: Sync): Stage {
    const game = this;
    const { walker, hud } = this;
    return {
      engine: this.engine,
      world: this.world,
      sound: this.sound,
      motion: walker.motion,
      input: this.input,
      rig: this.rig,
      seats: this.seats,
      sync,
      get who() {
        return game.who;
      },
      get me() {
        return game.avatars[game.who];
      },
      get partner() {
        return game.remote?.active ? game.remote : null;
      },
      get partnerName() {
        return sync.partner?.name ?? '상대';
      },
      get held() {
        return walker.held;
      },
      get place() {
        return walker.place;
      },
      say: (text) => hud.say(text),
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
      join: (pose) => this.joinPose(pose),
      dropEverything: () => this.dropEverything(),
      open: (build) => this.openSheet(build),
      ask: (text, yes, no, answer) => this.ask(text, yes, no, answer),
    };
  }

  // 상대

  private async shareAgain(): Promise<void> {
    const sync = this.session?.sync;
    if (!this.invite || sync?.partner) return;
    if (sync?.status === 'full') {
      this.hud.say('이 링크를 연 다른 창을 닫으면 자동으로 연결돼요.');
      return;
    }
    const result = await shareLink(inviteUrl(this.invite));
    if (result === 'copied') this.hud.say('초대 링크를 복사했어요. 상대에게 붙여 넣어 보내 주세요.');
    if (result === 'failed') this.hud.say('링크를 복사하지 못했어요. 주소창의 주소를 보내 주세요.');
  }

  private showPartner(): void {
    const sync = this.session?.sync;
    if (!sync) return;
    if (sync.partner) {
      const { name, away } = sync.partner;
      this.hud.setPartner({ name, status: away ? '잠시 자리를 비웠어요' : '함께 있어요', connected: !away });
      return;
    }
    const [name, status] = statusText[sync.status === 'connected' ? 'searching' : sync.status];
    this.hud.setPartner({ name, status, connected: false });
  }

  private onPartner(partner: Profile | null): void {
    this.showPartner();
    if (!partner) {
      if (this.remote) this.hud.say('상대와 연결이 끊겼어요. 다시 들어오면 이어져요.');
      this.remote = null;
      this.avatars[other(this.who)].group.visible = false;
      return;
    }
    const isNew = !this.remote;
    const avatar = this.avatars[partner.who];
    if (this.remote?.avatar !== avatar) this.remote = new RemotePlayer(avatar, this.world.terrain);
    if (!isNew) return;
    this.hud.say(this.clock.value < 1 ? `${partner.name} 님이 왔어요. 이제 곧 해가 떠올라요.` : `${partner.name} 님이 왔어요.`);
    this.sound.sparkle();
  }

  private changeCharacter(who: Who): void {
    this.who = who;
    this.avatars[who].group.visible = true;
    this.hud.say('상대가 같은 캐릭터를 골라서 다른 캐릭터로 바꾸었어요.');
  }

  private onEvent(event: GameEvent): void {
    if (event.type === 'together') this.joinPose(event);
    for (const activity of this.session?.play.activities ?? []) activity.onEvent?.(event);
  }

  private onShared(shared: Shared, first: boolean): void {
    const play = this.session?.play;
    if (!play) return;
    for (const activity of play.activities) activity.onShared?.(shared, first);
    this.hud.setPouches(play.pouches.count, POUCHES);
  }

  /** 내 시간이 더 앞서 있으면 답장을 보내서 상대가 따라오게 한다. */
  private onClock(clock: ClockData): void {
    if (!this.clock.receive(clock) || this.sinceReply < 1) return;
    this.sinceReply = 0;
    this.session?.sync.sendClock(this.clock.data);
  }

  /** 상대의 요청을 보여 준다. 편지를 쓰는 것처럼 다른 화면을 보는 중이면 방해하지 않고 알림만 띄운다. */
  private ask(text: string, yes: string, no: string, answer: (accepted: boolean) => void): void {
    if (this.mode !== 'play' && this.mode !== 'photo') {
      this.hud.say(text);
      answer(false);
      return;
    }
    this.hud.ask(text, yes, no, answer);
  }

  // 자리와 자세

  private sit(place: number, force: boolean): boolean {
    if (!force && this.remote?.active && this.remote.place === place) return false;
    if (!force) this.dropEverything();
    this.walker.sit(place);
    if (place !== PLACE.driver && place !== PLACE.passenger) this.rig.setView('sit');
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

  /** 상대가 부르면 옆자리로 가서 함께 포즈를 취한다. 둘이 동시에 부르면 한 사람만 옮겨 간다. */
  private joinPose(pose: Together): void {
    const { held, place } = this.walker;
    const busy = place !== PLACE.ground || (held !== null && !(held.startsWith('heart') && !this.session?.sync.host));
    if (busy || (this.mode !== 'play' && this.mode !== 'photo')) return;
    this.walker.join(pose);
    if (this.mode === 'photo') this.session?.play.photo.face(pose.heading);
  }

  /** 두 사람이 같은 순간에 같은 자리에 앉았으면 결정권이 없는 쪽이 옆자리로 옮긴다. */
  private shareSeats(sync: Sync): void {
    const { place } = this.walker;
    if (place === PLACE.ground || !this.remote?.active || this.remote.place !== place || sync.host) return;
    this.sit(place % 2 === 1 ? place + 1 : place - 1, true);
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

  private startPhoto(): void {
    const { session, walker } = this;
    if (!session || this.mode !== 'play') return;
    if (walker.place === PLACE.driver && !session.play.car.body.stopped && !session.play.car.autopilot) {
      this.hud.say('차를 세우거나 자동 드라이브를 켜면 찍을 수 있어요.');
      return;
    }
    if (walker.place === PLACE.ground) this.dropEverything();
    if (this.rig.view === 'cabin') session.play.car.changeView();
    this.leaveHud('photo', this.photoView.element);
    session.play.photo.start();
    this.rig.shot = session.play.photo.shot;
  }

  private async shoot(): Promise<void> {
    const { session } = this;
    if (!session) return;
    const { sync, stage } = session;
    const names = [sync.me.name];
    if (sync.partner && stage.partner && stage.partner.position.distanceTo(stage.motion.position) < 6) names.push(sync.partner.name);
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
    const car = this.session?.play.car;
    if (!car?.driving || car.autopilot || car.body.stopped) return false;
    this.hud.say('차를 세우거나 자동 드라이브를 켜면 볼 수 있어요.');
    return true;
  }

  private openSheet(build: (close: () => void) => HTMLElement): boolean {
    if (this.mode !== 'play') return false;
    const opener = document.activeElement;
    let open = true;
    const element = build(() => {
      if (!open) return;
      open = false;
      this.mode = 'play';
      this.input.canMove = true;
      this.show(this.hud.element);
      this.hud.restoreFocus(opener);
    });
    this.leaveHud('sheet', element);
    (element.querySelector<HTMLElement>('input[type="text"], textarea') ?? element.querySelector<HTMLElement>('.primary:not(:disabled), .round'))?.focus({ preventScroll: true });
    return true;
  }

  private openMap(): void {
    const { session, walker } = this;
    if (!session) return;
    const { sync, stage, play } = session;
    const read = () => ({
      me: { x: walker.motion.position.x, z: walker.motion.position.z, heading: walker.motion.heading },
      partner: stage.partner?.position ?? null,
      partnerName: sync.partner?.name ?? '상대',
      car: play.car.body.position,
      pouches: this.world.pouches.filter((_, i) => play.pouches.isFound(i)),
    });
    this.openSheet((close) => mapSheet(this.world.terrain, read, (place) => this.guideTo(place), close));
  }

  private guideTo({ spot, name }: MapPlace): void {
    const at = this.world.spots[spot];
    this.marker.set(name, at.x, at.z);
    this.hud.say(`${name}에 빛기둥을 세웠어요.`);
  }

  private openSky(): void {
    const sync = this.session?.sync;
    if (!sync) return;
    this.openSheet((close) =>
      skySheet(
        this.clock.held,
        (scene) => {
          this.clock.choose(scene);
          sync.sendClock(this.clock.data);
        },
        (held) => {
          this.clock.hold(held);
          sync.sendClock(this.clock.data);
        },
        close,
      ),
    );
  }

  private openPouches(): void {
    const pouches = this.session?.play.pouches;
    if (!pouches) return;
    this.openSheet((close) =>
      pouchList(
        pouchNotes.map(({ animal }) => animal),
        (index) => pouches.isFound(index),
        (index) => {
          close();
          pouches.read(index);
        },
        close,
      ),
    );
  }

  private shortcut(code: string): void {
    const car = this.session?.play.car;
    if (this.mode !== 'play' || !car) return;
    if (code === 'KeyE' || code === 'Enter') this.hud.pressPrompt();
    else if (code === 'KeyQ') this.hud.pressSide();
    else if (code === 'KeyM') this.openMap();
    else if (code === 'Escape') this.hud.closeMenus();
    else if (car.driving && code === 'KeyL') car.toggleLights();
    else if ((car.driving || car.riding) && code === 'KeyR') car.tune();
    else if ((car.driving || car.riding) && code === 'KeyV') car.changeView();
  }

  // 매 프레임

  private update(dt: number, time: number): void {
    const { session } = this;
    if (session) this.updatePlay(session, dt, time);
    else this.updateLobby(dt, time);
    const viewing = this.mode === 'tour' || this.mode === 'models';
    this.world.update(dt, time, this.engine.camera.position, viewing && this.rig.shot ? this.rig.shot.target : this.walker.motion.position);
  }

  private updateLobby(dt: number, time: number): void {
    const { camera } = this.engine;
    const { position: middle } = this.walker.motion;
    this.clock.update(0, false);
    const height = window.innerHeight;
    const back = camera.aspect > 1 && height > 600 ? 7.6 : 6.2;
    // 화면 크기와 방향이 달라도 발밑의 버튼이 캐릭터를 가리지 않도록 시선의 높이를 맞춘다.
    const eye = 1.45;
    const feet = Math.atan((1 - (2 * LOBBY_FOOTER) / height) * Math.tan((camera.fov * Math.PI) / 360));
    const tilt = feet - Math.atan(eye / back);
    const sway = prefersReducedMotion() ? 0 : Math.sin(time * 0.16) * 0.5;
    const lean = this.who === 'a' ? -0.12 : 0.12;
    // 카메라는 육지 쪽(-x)에서 바다를 바라본다.
    this.lobbyShot.position.set(middle.x - back, middle.y + eye, middle.z + sway + lean);
    this.lobbyShot.target.set(middle.x - back + 10, middle.y + eye + Math.tan(tilt) * 10, middle.z + lean);
    for (const who of ['a', 'b'] as const) this.avatars[who].update(dt);
    this.rig.update(dt, this.subject);
    for (const who of ['a', 'b'] as const) {
      const screen = this.engine.project(this.point.copy(this.avatars[who].group.position));
      if (screen) this.lobby.movePick(who, screen.x, screen.y + 8);
    }
  }

  private updatePlay({ sync, play, prompter, sunrise }: Session, dt: number, time: number): void {
    const { walker, remote } = this;
    const { motion } = walker;
    const me = this.avatars[this.who];
    const together = sync.partner !== null;
    const risen = this.clock.update(dt, together);
    this.sound.setMorning(this.clock.shown >= 1);
    this.tellClock(sync, dt);
    this.shareSeats(sync);

    for (const activity of play.activities) activity.move?.(dt, time);
    const clip = walker.move(dt, this.mode === 'play');
    walker.settle(me);
    me.setBase(clip, motion.speed);
    remote?.update(dt);
    if (remote) this.placePartner(remote, dt);

    if (this.mode === 'photo') play.photo.update();
    if (this.mode === 'tour') this.tour.update(dt);
    if (this.mode === 'models') this.models?.update(dt);
    this.glance(me);
    for (const activity of play.activities) activity.update(dt, time);
    play.fireworks.update(dt);
    play.fleet.update(dt, time);
    sunrise.update(dt, this.clock, together, risen);
    if (sunrise.watching && motion.speed < 0.3) this.rig.drift(dt, SUNRISE, 0.1);
    me.update(dt);
    if (remote?.active) remote.avatar.update(dt);
    for (const activity of play.activities) activity.late?.(dt, time);

    this.follow(play, dt);
    this.report(play, dt, clip, sync);
    if (this.marker.update(dt, time, motion.position)) {
      this.hud.say(`${this.marker.name}에 도착했어요.`);
      this.sound.pop();
    }
    this.listen(dt);
    if (this.mode !== 'play') return;
    prompter.update(dt);
    this.guide();
    this.holdHorn(play);
  }

  private placePartner(remote: RemotePlayer, dt: number): void {
    const { avatar } = remote;
    avatar.group.visible = remote.active;
    const seat = remote.place === PLACE.ground ? null : this.seats.find(remote.place);
    if (seat) {
      remote.position.copy(seat.at);
      remote.heading = headingOf(seat.turn);
      avatar.group.quaternion.copy(seat.turn);
    } else {
      avatar.group.rotation.set(0, remote.heading, 0);
      this.walker.leavePrints('partner', remote.position, remote.heading, remote.speed, dt);
    }
    avatar.group.position.copy(remote.position);
    avatar.shadow.visible = remote.place === PLACE.ground || remote.place >= PLACE.fire;
  }

  /** 가까이 있는 상대를 가끔 바라본다. 나란히 앉아 있을 때는 풍경과 상대를 번갈아 본다. */
  private glance(me: Avatar): void {
    const { remote, walker } = this;
    if (!remote?.active) return;
    const { position } = walker.motion;
    const gap = position.distanceTo(remote.position);
    if (gap > 4.5 || walker.motion.speed > 2.5) return;
    const seated = walker.place !== PLACE.ground;
    const wave = Math.sin(performance.now() * 0.00045);
    if (seated ? wave > 0.55 : wave > -0.2) me.lookAt(this.point.copy(remote.position).setY(remote.position.y + 1.2));
    if (seated ? wave < -0.55 : wave < 0.3) remote.avatar.lookAt(this.point.copy(position).setY(position.y + 1.2));
  }

  private follow({ car }: Playground, dt: number): void {
    const { subject, walker, rig } = this;
    const inCar = car.driving || car.riding;
    subject.heading = walker.motion.heading;
    subject.speed = walker.motion.speed;
    subject.partner = this.remote?.active ? this.remote.position : null;
    subject.car = inCar ? car.body : null;
    const seat = rig.view === 'cabin' ? this.seats.find(walker.place) : null;
    subject.seat = seat?.at ?? null;
    subject.turn = seat?.turn ?? null;
    if (subject.seat) subject.seat = this.point.copy(subject.seat).setY(subject.seat.y + 0.42);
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

  private tellClock(sync: Sync, dt: number): void {
    this.sinceClock += dt;
    this.sinceReply += dt;
    if (!sync.partner || !sync.host || this.sinceClock < CLOCK_EVERY) return;
    this.sinceClock = 0;
    sync.sendClock(this.clock.data);
  }

  /** 물가에 가까울수록 파도 소리가 커지고, 새로운 구역에 들어서면 이름을 보여 준다. */
  private listen(dt: number): void {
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
    const car = this.session?.play.car;
    this.sound.setPlace(shore, Math.max(0, y), car?.driving || car?.riding ? Math.abs(car.body.speed) : 0);
    const { position } = this.walker.motion;
    const area = areaAt(position.x, position.z);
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

  private holdHorn({ car }: Playground): void {
    const down = this.input.isDown('KeyH');
    if (down === this.horning) return;
    this.horning = down;
    car.honk(down);
  }

  /** 자동 시험과 개발 도구에서만 사용한다. */
  get debug() {
    const { mode, walker, rig, session, remote, clock, seats, hud, marker, input } = this;
    return { mode, walker, rig, session, remote, clock, seats, hud, marker, input };
  }
}
