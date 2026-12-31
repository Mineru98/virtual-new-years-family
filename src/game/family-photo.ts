import { Vector3 } from 'three';
import type { GameEvent, GestureKind } from '../net/messages';
import type { Shot } from '../player/camera-rig';
import { GroupPhotoView } from '../ui/group-photo';
import { photoResult } from '../ui/photo';
import { map } from '../world/layout';
import { flatDistance, type Activity, type Member, type Prompt, type Stage } from './activity';
import type { Gestures } from './gestures';
import { cameraFor, lineUp, placeOf, type Place } from './line-up';
import { playProp } from './play-props';
import { vehicleOf } from './seats';

const REACH = 3;
/** 모일 때까지 기다리는 시간과, 셋부터 하나까지 세는 시간(초) */
const WALK = 3.4;
const COUNT = 3;
/** 셔터를 누르기 이만큼(초) 전에 포즈를 시작한다. */
const POSE_AHEAD = 0.75;
/** 밤에 사람들을 비추는 빛의 세기 */
const LAMP = 5;
/** 사진 액자를 사람들 뒤로 띄우는 거리(m) */
const FRAME_BACK = 0.62;
/** 액자가 이 거리 안에 있으면 액자 앞에 모이고, 멀면 부른 사람의 자리에 모인다(m). */
const NEAR_FRAME = 45;

interface Session {
  line: string[];
  at: [number, number, number];
  heading: number;
  time: number;
  pose: GestureKind | null;
  posed: boolean;
  taken: boolean;
  mine: Place;
}

/** 드론쇼와 해가 보이는 쪽을 등지고 카메라를 바라보는 방향 */
const facingLand = (x: number, z: number): number => Math.atan2(x - map.stage.x, z - map.stage.z);

/**
 * 가족사진. 한 사람이 부르면 운전 중이 아닌 가족이 모두 모여 앞줄은 앉고 뒷줄은 서고, 셋을 센 다음 각자의 휴대폰에서 같은 사진을 찍는다.
 * 다리와 드론쇼, 떠오르는 해가 등 뒤에 오도록 언제나 육지 쪽에서 찍는다.
 */
export class FamilyPhoto implements Activity {
  /** 사람들이 모여 서는 가운데 자리 */
  private readonly studio = new Vector3();
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly none: Prompt[] = [];
  private session: Session | null = null;
  private view: GroupPhotoView | null = null;
  private close: () => void = () => {};
  private readonly shot: Shot = { position: new Vector3(), target: new Vector3() };
  private readonly probe = new Vector3();

  constructor(
    private readonly stage: Stage,
    private readonly gestures: Gestures,
  ) {
    this.build();
    this.prompt = { label: '가족사진 찍기', at: this.studio.clone().setY(this.studio.y + 1.6), distance: 0, act: () => this.call() };
    this.found = [this.prompt];
  }

  /** 드론쇼가 잘 보이는 자리의 옆에 사진 액자를 세운다. */
  private build(): void {
    const { world } = this.stage;
    const { view } = world.spots;
    const heading = facingLand(view.x, view.z);
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    // 육지를 보고 섰을 때 왼쪽(남쪽)으로 비켜난 곳. 모래사장의 다른 놀거리와 겹치지 않는다.
    this.studio.set(view.x + cos * 10.5, 0, view.z - sin * 10.5);
    this.studio.y = world.terrain.heightAt(this.studio.x, this.studio.z);
    const frame = playProp(world, 'photo-frame');
    const x = this.studio.x - sin * FRAME_BACK;
    const z = this.studio.z - cos * FRAME_BACK;
    const facing = facingLand(this.studio.x, this.studio.z);
    frame.position.set(x, world.terrain.heightAt(x, z) - 0.02, z);
    frame.rotation.y = facing;
    world.group.add(frame);
    for (const side of [-1.24, 1.24]) world.terrain.add({ type: 'circle', x: x + Math.cos(facing) * side, z: z - Math.sin(facing) * side, r: 0.12 });
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.studio);
    return this.session === null && this.prompt.distance < REACH ? this.found : this.none;
  }

  /** 모두 모이기. 차에 탄 사람은 부르지 않는다. */
  call(): void {
    const { stage } = this;
    if (this.session) return;
    if (vehicleOf(stage.place) >= 0) {
      stage.say('차에서 내리면 가족을 부를 수 있어요.');
      return;
    }
    const center = this.chooseCenter();
    const heading = facingLand(center.x, center.z);
    const present = stage.family.filter(({ player, peer }) => vehicleOf(player.place) < 0 && !peer.profile.away);
    const line = lineUp([{ id: stage.sync.id, height: stage.me.height, x: stage.motion.position.x, z: stage.motion.position.z }, ...present.map(({ id, avatar, player }) => ({ id, height: avatar.height, x: player.position.x, z: player.position.z }))], heading);
    const round = (value: number) => Math.round(value * 100) / 100;
    const at: [number, number, number] = [round(center.x), round(center.y), round(center.z)];
    stage.sync.sendEvent({ type: 'gather', at, heading: round(heading), line });
    this.begin(at, round(heading), line);
  }

  private chooseCenter(): Vector3 {
    const { position } = this.stage.motion;
    if (flatDistance(position, this.studio) < NEAR_FRAME) return this.studio;
    return this.roomy(position) ? this.probe.copy(position) : this.studio;
  }

  /** 여덟 명이 서고 앞에서 찍을 수 있는 평평한 땅인지 확인한다. */
  private roomy({ x, y, z }: Vector3): boolean {
    const { terrain } = this.stage.world;
    const heading = facingLand(x, z);
    const spot = new Vector3();
    for (const [left, ahead] of [[-1.3, 0], [1.3, 0], [0, 1], [-1.2, 3.4], [1.2, 3.4], [0, 5]] as const) {
      spot.set(x + Math.cos(heading) * left + Math.sin(heading) * ahead, 0, z - Math.sin(heading) * left + Math.cos(heading) * ahead);
      const height = terrain.heightAt(spot.x, spot.z);
      if (height < 0.25 || Math.abs(height - y) > 0.9 || terrain.resolve(spot, 0.3)) return false;
    }
    return true;
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type === 'pose' && this.session && !this.session.taken) this.choose(event.clip as GestureKind | 'smile', false);
    if (event.type !== 'gather') return;
    const { stage } = this;
    if (this.session || !event.line.includes(stage.sync.id) || vehicleOf(stage.place) >= 0) {
      stage.say(`${from.name} 님이 가족사진을 찍고 있어요.`);
      return;
    }
    stage.say(`${from.name} 님이 가족사진을 찍자고 해요. 모두 모여요!`);
    this.begin(event.at, event.heading, event.line);
  }

  private begin(at: [number, number, number], heading: number, line: string[]): void {
    const { stage } = this;
    const mine = placeOf(Math.max(0, line.indexOf(stage.sync.id)), line.length, at, heading);
    const view = new GroupPhotoView({ onPose: (pose) => this.choose(pose, true), onClose: () => this.end() });
    // 편지를 쓰는 것처럼 다른 창을 보고 있으면 방해하지 않는다.
    const opened = stage.open((close) => {
      this.close = close;
      return view.element;
    });
    if (!opened) return;
    this.view = view;
    this.session = { line, at, heading, time: 0, pose: null, posed: false, taken: false, mine };
    stage.dropEverything();
    stage.walkTo(new Vector3(mine.x, stage.world.terrain.heightAt(mine.x, mine.z), mine.z), mine.heading, mine.front ? 'sit-floor' : 'idle');
    this.aim();
    stage.rig.shot = this.shot;
    stage.sound.pop();
  }

  /** 누가 포즈를 고르면 모두 함께 그 포즈를 한다. */
  private choose(pose: GestureKind | 'smile', tell: boolean): void {
    const { session } = this;
    if (!session || session.posed) return;
    session.pose = pose === 'smile' ? null : pose;
    this.view?.setPose(pose);
    if (tell) this.stage.sync.sendEvent({ type: 'pose', clip: pose });
  }

  private aim(): void {
    const { session, shot, stage } = this;
    if (!session) return;
    const { at, heading, line } = session;
    const { camera } = stage.engine;
    const { back, up, look } = cameraFor(line.length, camera.aspect, camera.fov);
    const floor = stage.world.terrain.heightAt(at[0], at[2]);
    const x = at[0] + Math.sin(heading) * back;
    const z = at[2] + Math.cos(heading) * back;
    shot.position.set(x, Math.max(floor + up, stage.world.terrain.heightAt(x, z) + 0.5), z);
    shot.target.set(at[0], floor + look, at[2]);
  }

  /** 밤에도 얼굴이 잘 보이도록 사람들 앞을 따뜻하게 비춘다. 해가 뜨면 켜지 않는다. */
  private lamp(level: number): void {
    const { session, stage, probe } = this;
    const { clock } = stage.world;
    if (session) probe.set(session.at[0] + Math.sin(session.heading) * 2.7, session.at[1] + 2.3, session.at[2] + Math.cos(session.heading) * 2.7);
    const dark = Math.max(0, Math.min(1, -clock.elevation * 7));
    stage.world.light('photo', probe, '#ffd9ad', LAMP * level * dark, 7.5);
  }

  /** 찍던 사진을 그만둔다. */
  end(): void {
    const { stage } = this;
    if (!this.session) return;
    this.session = null;
    this.view = null;
    if (stage.rig.shot === this.shot) stage.rig.shot = null;
    this.lamp(0);
    this.close();
    stage.hold(null);
    // 다시 바다를 바라본다.
    stage.motion.heading = facingLand(stage.motion.position.x, stage.motion.position.z) + Math.PI;
    stage.rig.face(stage.motion.heading, 0.02);
  }

  update(dt: number): void {
    const { session, stage, view } = this;
    if (!session || !view) return;
    session.time += dt;
    stage.input.look.set(0, 0);
    this.aim();
    this.lamp(Math.min(1, session.time));
    // 모두 카메라를 보고 웃는다.
    const { position } = this.shot;
    stage.me.glad = true;
    stage.me.lookAt(position);
    for (const id of session.line) {
      const member = stage.member(id);
      if (!member || member.player.speed > 0.4) continue;
      member.avatar.glad = true;
      member.avatar.lookAt(position);
    }
    const left = WALK + COUNT - session.time;
    const count = left > 0 && left <= COUNT ? Math.ceil(left) : null;
    if (view.count(count) && count !== null) stage.sound.tick(count + 2);
    if (!session.posed && left < POSE_AHEAD) {
      session.posed = true;
      if (session.pose) this.gestures.play(session.pose);
    }
    if (left <= 0 && !session.taken) {
      session.taken = true;
      void this.shoot(session, view);
    }
  }

  private async shoot(session: Session, view: GroupPhotoView): Promise<void> {
    const { stage } = this;
    const { sync } = stage;
    // 뒷줄의 왼쪽부터 앞줄까지, 사진에서 보이는 순서대로 이름을 적는다.
    const names = session.line.map((id) => (id === sync.id ? sync.me.name : (stage.member(id)?.name ?? ''))).filter(Boolean);
    let image: Blob;
    try {
      image = await stage.engine.capture(view.frame.getBoundingClientRect());
    } catch {
      this.end();
      stage.say('사진을 만들지 못했어요. 다시 찍어 주세요.');
      return;
    }
    if (this.session !== session) return;
    view.blink();
    stage.sound.shutter();
    view.show(photoResult(image, { names, date: new Date() }, () => this.end()));
  }
}
