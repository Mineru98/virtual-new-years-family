import { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { FireworkKind, GestureKind } from '../net/messages';
import type { Avatar, AvatarMaker } from '../player/avatar';
import type { CameraRig, Shot } from '../player/camera-rig';
import { GalaView } from '../ui/gala';
import type { HudView } from '../ui/hud';
import type { LobbyView } from '../ui/lobby';
import type { WorldApi } from '../world/api';
import { map } from '../world/layout';
import { HOUR, MIDNIGHT, SHOW_RATE } from '../world/timeline';
import { flatDistance, type Stage } from './activity';
import { Crowd } from './crowd';
import { Cues, type Cue } from './cues';
import { GreatBell } from './great-bell';
import type { EngineApi } from './host';
import { cameraFor, lineUp, placeOf } from './line-up';
import { checkClock, clockText, EVENT, rehearsing, sinceNewYear, TOLLS } from './new-year';
import type { Playground } from './playground';
import { seeded } from './random';
import { PLACE, vehicleOf } from './seats';
import type { SunClock } from './sun-clock';
import type { Walker } from './walker';

/** 쏘아 올려서 터질 때까지 걸리는 시간(초) */
const CLIMB = 1.55;
/** 도착하는 자리에서 바다 쪽으로 나아간 광장의 가운데(m) */
const TO_SEA = 3.6;
/** 광장의 가운데에서 큰 종까지의 거리(m) */
const TO_BELL = 92;
/** 광장에 있는 것으로 치는 거리(m) */
const HERE = 30;
/** 곡의 새해 대목이 되풀이되는 길이(초) */
const VERSE = 64;
/** 사진에서 사람들을 비추는 빛의 세기 */
const LAMP = 5.5;
/** 사진과 넓은 장면에서 화면의 아래쪽 끝이 바라보는 각도(라디안). 발밑까지 담고 나머지는 하늘에 준다. */
const FLOOR = -0.19;
const kinds: readonly FireworkKind[] = ['chrysanthemum', 'palm', 'ring', 'willow'];

export interface GalaSession {
  stage: Stage;
  play: Playground;
  /** 방의 이름. 같은 방에서 온 사람을 광장에서 두 번 세우지 않으려고 쓴다. */
  room: string;
}

export interface GalaParts {
  engine: EngineApi;
  world: WorldApi;
  sound: Sound;
  hud: HudView;
  rig: CameraRig;
  walker: Walker;
  clock: SunClock;
  me: Avatar;
  maker: AvatarMaker;
  lobby: LobbyView;
  ui: HTMLElement;
  /** 열려 있는 창을 모두 닫고 걸어 다니는 화면으로 돌아온다. */
  release: () => void;
  /** 광장으로 옮긴다. ready는 화면이 어두워진 사이에 부른다. */
  travel: (ready: () => void) => void;
  /** 하늘이 잘 보이는 곳에서 멀리 있으면 데려다주겠다고 한다. */
  offerView: () => void;
  /** 단체 사진을 크게 보여 준다. */
  openPhoto: (image: Blob, names: string[]) => void;
}

/** 초대장에 아직 답하지 않았거나(ask), 광장으로 갔거나(join), 지금 방에 가족끼리 있다(stay). */
type Choice = 'ask' | 'join' | 'stay';

/**
 * 새해 카운트다운 행사. 진짜 시계로 새해 0시를 맞으며, 모든 방에서 같은 순간에 같은 일이 일어난다.
 * 5분 전에 초대장을 보낸다. 받아들이면 바닷가 광장에서 다른 방의 사람들과 함께 보고, 사양하면 지금 방에 그대로 있으면서 같은 쇼를 가족끼리 본다.
 */
export class Gala {
  private readonly view: GalaView;
  private readonly center = new Vector3();
  private readonly heading: number;
  /** 드론쇼의 가운데와, 광장에서 그쪽을 바라보는 방향 */
  private readonly sky = new Vector3(map.stage.x, map.stage.y, map.stage.z);
  private readonly toward: number;
  private readonly interest = { yaw: 0, pitch: 0 };
  private readonly at = new Vector3();
  private readonly lamp = new Vector3();
  private readonly shot: Shot = { position: new Vector3(), target: new Vector3(), rigid: true };
  private readonly show: Cues;
  private session: GalaSession | null = null;
  private choice: Choice = 'ask';
  private crowd: Crowd | null = null;
  private bell: GreatBell | null = null;
  private photo: 'before' | 'line' | 'taken' | 'after' = 'before';
  private line = 1;
  private counted: number | null = null;
  private greeted = false;
  private over = false;
  private lit = false;
  /** 넓은 장면을 보다가 스스로 움직였다. */
  private refused = false;
  /** 입장 화면에서 초대장을 받았다. */
  private fromLobby = false;

  constructor(private readonly parts: GalaParts) {
    this.view = new GalaView(parts.ui);
    const { spots, headings, terrain } = parts.world;
    this.heading = headings.view;
    this.center.set(spots.view.x + Math.sin(this.heading) * TO_SEA, 0, spots.view.z + Math.cos(this.heading) * TO_SEA);
    this.center.y = terrain.heightAt(this.center.x, this.center.z, 0);
    this.toward = Math.atan2(this.sky.x - this.center.x, this.sky.z - this.center.z);
    this.show = new Cues([...this.tolls(), ...this.fireworks(), ...this.words()]);
    this.over = sinceNewYear() > EVENT.end;
    if (!this.over) void checkClock();
  }

  /** 행사를 하는 동안 흐르는 곡의 자리(하늘의 시간). 행사가 아니면 null이다. */
  get music(): number | null {
    if (!this.lit) return null;
    const now = sinceNewYear();
    if (now < EVENT.music) return HOUR.night;
    const verse = now < 0 ? 0 : Math.min(2, Math.floor(now / VERSE));
    return MIDNIGHT + (now - verse * VERSE) * SHOW_RATE;
  }

  /** 가만히 있으면 카메라가 바라볼 곳. 광장에서는 내내, 다른 곳에서는 새해가 되는 순간에만 하늘을 본다. */
  watch(from: Vector3): { yaw: number; pitch: number } | null {
    if (!this.lit) return null;
    const now = sinceNewYear();
    if (!this.near(from) && (now < -12 || now > 46)) return null;
    const { sky, interest } = this;
    interest.yaw = Math.atan2(sky.x - from.x, sky.z - from.z);
    interest.pitch = Math.min(0.42, Math.atan2(sky.y - from.y, Math.hypot(sky.x - from.x, sky.z - from.z)) * (this.parts.engine.camera.aspect < 1 ? 0.62 : 0.85));
    return interest;
  }

  /** 광장에서 몸짓을 하면 다른 방의 사람들에게도 보인다. */
  gesture(kind: GestureKind): void {
    this.crowd?.gesture(kind);
  }

  dress(): void {
    this.crowd?.dress(this.parts.me);
  }

  enter(session: GalaSession): void {
    this.session = session;
  }

  private near(from: Vector3): boolean {
    return flatDistance(from, this.center) < HERE;
  }

  update(dt: number): void {
    if (this.over) return;
    const now = sinceNewYear();
    const { view, session } = this;
    if (now >= EVENT.end) {
      this.finish();
      return;
    }
    if (now < EVENT.poster) {
      this.announce(now);
      return;
    }
    // 드론의 그림은 초대장이 떠 있는 동안 조금씩 준비한다.
    this.parts.world.clock.gala = now;
    if (!session) {
      this.parts.clock.celebrate(now, this.skyAt(now));
      this.parts.lobby.notice = '새해 카운트다운을 하고 있어요';
      if (!view.posterOpen && this.choice === 'ask') this.invite(true);
      view.tell(now, null);
      return;
    }
    if (this.choice === 'ask') {
      if (now > EVENT.answer) this.stay();
      else if (!view.posterOpen) this.invite(false);
    }
    if (this.choice === 'join' && !this.crowd) this.gather();
    if (this.choice === 'stay' && !this.lit) this.raise();
    if (this.lit) this.perform(dt, now, session);
    view.tell(now, this.crowd ? this.crowd.count + session.stage.family.length + 1 : null);
  }

  /** 행사가 시작되기 전에는 언제 하는지만 알려 준다. */
  private announce(now: number): void {
    if (now < EVENT.notice) return;
    if (!this.session) {
      this.parts.lobby.notice = `오늘 밤 12시, 새해 카운트다운 드론쇼 · ${clockText(-now)} 남았어요`;
      return;
    }
    if (!this.greeted) {
      this.greeted = true;
      this.parts.hud.say('오늘 밤 11시 55분에 새해 카운트다운 초대장이 와요.');
    }
    if (now > EVENT.timer) this.view.tell(now, null);
  }

  private invite(lobby: boolean): void {
    // 운전하거나 걷던 손을 놓은 것으로 본다.
    this.session?.stage.input.reset();
    const pick = (choice: Choice) => () => {
      this.choice = choice;
      this.fromLobby = lobby;
      if (lobby) this.parts.lobby.go();
      else if (choice === 'stay') this.stay();
    };
    this.view.openPoster({
      lead: '모든 방의 사람이 바닷가 광장에 모여 함께 새해를 맞아요. 가족끼리 보고 싶으면 우리 방에 그대로 있어도 돼요. 드론쇼는 똑같이 보여요.',
      go: '다 함께 광장으로',
      stay: lobby ? '우리 방으로 들어가기' : '우리끼리 있을래요',
      onGo: pick('join'),
      onStay: pick('stay'),
    });
  }

  private stay(): void {
    this.choice = 'stay';
    this.view.closePoster();
    this.view.setTurn('광장으로 가기', () => {
      this.choice = 'join';
    });
  }

  /** 종과 드론이 있는 밤하늘을 연다. */
  private raise(): void {
    this.lit = true;
    if (this.choice === 'stay') this.stay();
    const open = () => {
      const now = sinceNewYear();
      this.parts.clock.celebrate(now, this.skyAt(now));
      this.hang();
    };
    // 하늘이 갑자기 바뀌는 순간을 가린다.
    if (Math.abs(this.parts.clock.shown - this.skyAt(sinceNewYear())) > 0.5) this.parts.hud.blink(open);
    else open();
  }

  private hang(): void {
    if (this.bell) return;
    const { center, sky, at } = this;
    at.subVectors(sky, center).setY(0).normalize();
    const facing = Math.atan2(-at.x, -at.z);
    this.bell = new GreatBell(this.parts.world, at.multiplyScalar(TO_BELL).add(center), facing);
  }

  /** 광장으로 가서 다른 방의 사람들을 만난다. */
  private gather(): void {
    const { parts, session } = this;
    if (!session) return;
    this.lit = true;
    this.view.closePoster();
    parts.release();
    const crowd = (this.crowd = new Crowd(parts.maker, parts.engine.scene, parts.world, this.center, this.heading, parts.engine.quality.tier));
    parts.travel(() => {
      const now = sinceNewYear();
      parts.clock.celebrate(now, this.skyAt(now));
      this.hang();
      // 도착하자마자 하늘의 드론이 보이게 한다.
      parts.rig.face(this.toward, 0.24);
    });
    void crowd.join(rehearsing ? 'new-year-2027-rehearsal' : 'new-year-2027', session.room, parts.me).catch((error: unknown) => console.warn('광장에 이어지지 못했습니다', error));
    // 막 들어온 사람에게는 가족을 부르는 안내가 먼저 보이므로 조금 뒤에 알려 준다.
    window.setTimeout(() => {
      if (this.crowd === crowd) parts.hud.say('광장에 왔어요. 다른 방의 사람은 모습만 보이고 이름은 보이지 않아요.');
    }, this.fromLobby ? 6000 : 500);
    this.view.setTurn('우리끼리 보기', () => this.leaveSquare());
  }

  /** 다른 방의 사람들과 헤어지고 가족끼리 본다. 서 있던 자리에 그대로 있다. */
  private leaveSquare(): void {
    this.crowd?.close();
    this.crowd = null;
    this.letGo();
    this.stay();
  }

  private skyAt(now: number): number {
    return MIDNIGHT + Math.max(EVENT.music + 10, Math.min(60, now)) * SHOW_RATE;
  }

  private perform(dt: number, now: number, { stage }: GalaSession): void {
    const { parts, bell, crowd } = this;
    if (parts.clock.celebrating) parts.clock.celebrate(now, this.skyAt(now));
    this.show.update(now);
    bell?.update(dt, now > -200 && now < EVENT.end - 6);
    const joy = now < 0 ? 0 : now < 14 ? 1 : now < 200 ? 0.6 : 0.2;
    const posing = this.photo === 'line' || this.photo === 'taken';
    crowd?.update(dt, parts.engine.camera.position, this.sky, joy, posing);
    const left = now < 0 && now >= -10 ? Math.ceil(-now) : this.photo === 'line' && now > EVENT.shutter - 3 && now < EVENT.shutter ? Math.ceil(EVENT.shutter - now) : null;
    if (left !== this.counted) {
      this.counted = left;
      parts.hud.countdown(left, now < 0);
      if (left !== null) parts.sound.tick(now < 0 ? left : left + 2);
    }
    if (this.choice !== 'join') return;
    this.film(now, stage);
    this.pose(now, stage);
  }

  // 카메라

  /** 발밑이 화면의 아래쪽 끝에 오도록 고개를 든 각도 */
  private get tilt(): number {
    return (this.parts.engine.camera.fov * Math.PI) / 360 + FLOOR;
  }

  /** 뒤로 back(m), 위로 up(m) 물러난 곳에서 바다와 하늘을 바라본다. */
  private frame(back: number, up: number, tilt: number): void {
    const { center, shot } = this;
    const { terrain } = this.parts.world;
    const { toward } = this;
    const x = center.x - Math.sin(toward) * back;
    const z = center.z - Math.cos(toward) * back;
    shot.position.set(x, Math.max(center.y + up, terrain.heightAt(x, z, 0) + 0.5), z);
    shot.target.set(x + Math.sin(toward) * 20, shot.position.y + Math.tan(tilt) * 20, z + Math.cos(toward) * 20);
  }

  /** 새해가 되는 동안 카메라가 천천히 물러나며 사람들과 종, 하늘을 함께 담는다. 움직이거나 화면을 끌면 그만둔다. */
  private film(now: number, stage: Stage): void {
    const [from, to] = EVENT.crane;
    const { rig, input } = stage;
    const filming = rig.shot === this.shot && this.photo === 'before';
    if (now < from || now > to || this.photo !== 'before') {
      if (filming) this.letGo();
      return;
    }
    if (!filming) {
      // 스스로 그만둔 사람을 다시 붙잡지 않는다.
      if (this.refused || now > to - 8 || rig.shot || stage.place !== PLACE.ground || !this.near(stage.motion.position)) return;
      this.parts.release();
      rig.shot = this.shot;
    } else if (input.dragging || stage.motion.speed > 0.6) {
      this.refused = true;
      this.letGo();
      return;
    }
    const t = (now - from) / (to - from);
    const ease = t * t * (3 - 2 * t);
    this.frame(6.5 + ease * 4, 1.9 + ease * 0.5, this.tilt);
  }

  private letGo(): void {
    const { rig } = this.parts;
    if (rig.shot !== this.shot) return;
    rig.shot = null;
    rig.face(this.toward, 0.24);
  }

  // 단체 사진

  /** 모두 카메라 앞에 모여 서고, 셋을 센 다음 저절로 찍힌다. 우리 가족이 앞에 서고 다른 방의 사람들이 뒤에 선다. */
  private pose(now: number, stage: Stage): void {
    const { parts } = this;
    const { me, motion, family, sync, rig } = stage;
    if (this.photo === 'before' && now > EVENT.lineUp && now < EVENT.shutter - 2) {
      if (vehicleOf(stage.place) >= 0 || !this.near(motion.position)) return;
      this.photo = 'line';
      this.letGo();
      parts.release();
      stage.dropEverything();
      // 화면마다 같은 순서가 나오도록 서 있는 곳 대신 색의 번호로 왼쪽과 오른쪽을 정한다.
      const here = family.filter(({ player, peer }) => vehicleOf(player.place) < 0 && !peer.profile.away && flatDistance(player.position, this.center) < HERE);
      const facing = this.heading + Math.PI;
      const sitters = [{ id: sync.id, height: me.height, tint: me.tint }, ...here.map(({ id, avatar }) => ({ id, height: avatar.height, tint: avatar.tint }))];
      const line = lineUp(sitters.map(({ id, height, tint }) => ({ id, height, x: Math.cos(facing) * tint, z: -Math.sin(facing) * tint })), facing);
      this.line = line.length;
      const mine = placeOf(Math.max(0, line.indexOf(sync.id)), line.length, [this.center.x, this.center.y, this.center.z], facing);
      stage.walkTo(this.at.set(mine.x, parts.world.terrain.heightAt(mine.x, mine.z, 0), mine.z), mine.heading, mine.front ? 'sit-floor' : 'idle');
      parts.hud.say('단체 사진을 찍어요. 카메라를 보고 웃어 주세요!');
    }
    if (this.photo !== 'line' && this.photo !== 'taken') return;
    if (now > EVENT.release) {
      this.photo = 'after';
      this.light(0);
      this.letGo();
      stage.hold(null);
      motion.heading = this.heading;
      return;
    }
    const { camera } = parts.engine;
    const { back } = cameraFor(this.line, camera.aspect, camera.fov);
    this.frame(Math.max(camera.aspect < 1 ? 6.4 : 5.4, back * 1.25), 1.05, this.tilt);
    if (now > EVENT.aim) rig.shot = this.shot;
    this.light(Math.min(1, now - EVENT.lineUp));
    me.glad = true;
    me.lookAt(this.shot.position);
    for (const { avatar, player } of family) {
      if (player.speed > 0.4 || flatDistance(player.position, this.center) > HERE) continue;
      avatar.glad = true;
      avatar.lookAt(this.shot.position);
    }
    if (this.photo === 'line' && now >= EVENT.shutter) {
      this.photo = 'taken';
      void this.shoot(stage);
    }
  }

  /** 밤에도 얼굴이 잘 보이도록 사람들 앞을 따뜻하게 비춘다. */
  private light(level: number): void {
    const { lamp, center, heading } = this;
    lamp.set(center.x - Math.sin(heading) * 3, center.y + 2.5, center.z - Math.cos(heading) * 3);
    this.parts.world.light('photo', lamp, '#ffd9ad', LAMP * level, 9);
  }

  private async shoot({ family, sync }: Stage): Promise<void> {
    const { parts, view, crowd } = this;
    const names = [sync.me.name, ...family.filter(({ player }) => flatDistance(player.position, this.center) < HERE).map(({ name }) => name)];
    if (crowd && crowd.count > 0) names.push(`함께한 ${crowd.count}명`);
    // 세로 화면에서는 위아래를, 가로 화면에서는 양옆을 조금 잘라 낸다.
    const { innerWidth: width, innerHeight: height } = window;
    const [w, h] = [Math.min(width, height * 1.6), Math.min(height, width * 1.6)];
    try {
      const image = await parts.engine.capture(new DOMRect((width - w) / 2, height - h, w, h));
      view.blink();
      parts.sound.shutter();
      view.showCard(image, () => parts.openPhoto(image, names));
    } catch (error) {
      console.warn('단체 사진을 만들지 못했습니다', error);
    }
  }

  // 시간표

  private tolls(): Cue[] {
    const { sound } = this.parts;
    return Array.from({ length: TOLLS }, (_, i) => ({
      at: i * EVENT.toll,
      run: () => {
        const away = Math.max(0, flatDistance(this.parts.walker.motion.position, this.center) - 20);
        sound.bell((i === 0 || i === TOLLS - 1 ? 1.15 : 0.92) / (1 + (away / 320) ** 2), i % 4 === 0 ? 1 : 0.5, 1.55);
        this.bell?.toll();
      },
    }));
  }

  private words(): Cue[] {
    const { view } = this;
    const { hud, sound, offerView } = this.parts;
    return [
      { at: EVENT.music + 1, run: () => hud.showCaption('새해를 맞는 드론쇼가 시작돼요') },
      { at: -66, run: () => hud.showCaption('이제 드론이 마지막 1분을 세요') },
      { at: -58, run: () => {
        if (this.choice === 'stay') offerView();
      } },
      { at: 0, run: () => {
        view.title('새해 복 많이 받으세요', '붉은 양의 해가 밝았어요');
        sound.applause(1);
      } },
      { at: 2.6, run: () => sound.applause(0.9) },
      { at: 15, run: () => hud.showCaption('정미년 붉은 양이 떠올랐어요') },
      { at: EVENT.lineUp + 1, run: () => {
        const { session } = this;
        if (this.choice === 'stay' && session && session.stage.family.length > 0) hud.offer('가족사진 찍기', () => session.play.family.call(), 24);
      } },
      { at: EVENT.release, run: () => sound.applause(0.7) },
      { at: VERSE, run: () => sound.applause(0.8) },
      { at: (TOLLS - 1) * EVENT.toll + 1.5, run: () => hud.showCaption('서른세 번의 종소리가 모두 울렸어요') },
      { at: VERSE * 2, run: () => sound.applause(0.8) },
      { at: 197, run: () => {
        view.title('올해도 함께해요', '새해 첫 해돋이도 이어서 볼 수 있어요');
        sound.applause(1);
      } },
    ];
  }

  /** 불꽃은 드론 그림을 가리지 않게 큰 것은 양옆에서, 작은 것은 그림 아래에서 터진다. 화면마다 같은 씨앗을 쓴다. */
  private fireworks(): Cue[] {
    const random = seeded(20270101);
    const cues: Cue[] = [];
    const { stage } = map;
    const add = (at: number, kind: FireworkKind, side: number, height: number, golden: boolean, scale: number) => {
      const seed = Math.floor(random() * 1e9);
      const depth = 10 + random() * 60;
      cues.push({
        at: at - CLIMB,
        run: () => {
          // 세로로 든 휴대폰에서는 양옆이 보이지 않으므로, 옆의 큰 불꽃을 드론 그림의 위쪽으로 옮긴다.
          const up = this.parts.engine.camera.aspect < 1 && Math.abs(side) > 66;
          const [z, y] = up ? [Math.sign(side) * (12 + (Math.abs(side) - 66) * 0.36), 138 + (height - 50) * 0.55] : [side, height];
          this.session?.play.fireworks.launch(kind, this.at.set(stage.x + depth, y, stage.z + z), seed, golden, 0, scale);
        },
      });
    };
    /** 양옆의 큰 불꽃 한 발 */
    const wing = (at: number, i: number) => add(at, i % 7 === 3 ? 'heart' : kinds[Math.floor(random() * kinds.length)], (i % 2 ? 1 : -1) * (96 + random() * 84), 58 + random() * 48, random() < 0.4, 1.3 + random() * 0.35);
    /** 세로로 든 휴대폰에서도 보이는, 그림 아래의 작은 불꽃 */
    const low = (at: number, side = (random() - 0.5) * 100) => add(at, kinds[Math.floor(random() * 3)], side, 30 + random() * 10, random() < 0.5, 0.62);
    // 1분마다 짧은 예고
    for (const minute of [-240, -180, -120, -60]) for (let i = 0; i < 6; i++) add(minute + 0.3 + i * 0.28, 'ring', (i - 2.5) * 52, 62 + Math.abs(i - 2.5) * 8, true, 0.85);
    // 마지막 다섯을 셀 때마다 양옆에서 하나씩
    for (let left = 5; left > 0; left--) for (const side of [-1, 1]) add(-left, 'chrysanthemum', side * (70 + left * 20), 48 + (5 - left) * 8, true, 0.8);
    // 0시: 하늘을 가득 채우는 한 번
    for (const side of [-170, -112, 112, 170]) add(Math.abs(side) > 120 ? 0.3 : 0, 'chrysanthemum', side, 80 + random() * 16, true, 1.75);
    for (const side of [-52, 0, 52]) add(0.1 + Math.abs(side) * 0.004, 'chrysanthemum', side, 34, side !== 0, 0.7);
    for (let at = 1.4, i = 0; at < 22; at += 0.56 + random() * 0.22, i++) {
      if (i % 3 === 2) low(at);
      else wing(at, i);
    }
    // 사진을 찍는 동안에는 얼굴과 양이 보이도록 양옆에서만 크게 터진다.
    for (let at = 22.6, i = 0; at < 36; at += 0.8, i++) wing(at, i);
    for (const side of [-120, 120]) add(EVENT.shutter - 0.55, 'chrysanthemum', side, 88, true, 1.6);
    const wave = (from: number, to: number, gap: number) => {
      for (let at = from, i = 0; at < to; at += gap + random() * gap * 0.5, i++) {
        if (i % 3 === 1) low(at);
        else wing(at, i);
      }
    };
    wave(37, 60, 0.85);
    // 곡의 새해 대목이 되풀이될 때마다 다시 크게 터진다.
    for (const again of [VERSE, VERSE * 2]) {
      [-168, 168, -120, 120, -76, 76].forEach((side, i) => add(again + i * 0.16, i % 2 ? 'willow' : 'chrysanthemum', side, 84 + random() * 18, true, 1.6));
      low(again + 0.2, 0);
      wave(again + 2, again + 16, 0.6);
      wave(again + 17, again + 58, 1);
    }
    // 마지막: 점점 빨라지다가 금빛 버드나무로 끝난다.
    wave(VERSE * 2 + 58, 199, 0.42);
    [-180, 180, -140, 140, -100, 100, -60, 60, -20, 20].forEach((side, i) => add(199.6 + i * 0.2, 'willow', side, 92 - Math.max(0, 70 - Math.abs(side)) * 0.8, true, Math.abs(side) > 80 ? 1.75 : 0.8));
    return cues;
  }

  /** 행사가 끝나면 별밤으로 이어지고, 다른 방의 사람들과 헤어진다. */
  private finish(): void {
    this.over = true;
    const { parts, view } = this;
    this.crowd?.close();
    this.crowd = null;
    this.bell?.dispose();
    this.bell = null;
    this.light(0);
    this.letGo();
    view.hide();
    parts.hud.countdown(null);
    if (!this.session) parts.lobby.notice = '새해 복 많이 받으세요. 이제 첫 해돋이를 함께 봐요';
    parts.world.clock.gala = null;
    parts.clock.disperse();
    this.lit = false;
  }

  /** 자동 시험과 개발 도구에서만 사용한다. */
  get debug() {
    const { choice, crowd, bell, photo, lit, over, view, center } = this;
    return { choice, crowd, bell, photo, lit, over, view, center };
  }
}
