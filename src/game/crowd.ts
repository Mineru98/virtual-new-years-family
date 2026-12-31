import { Vector3, type Object3D } from 'three';
import type { GestureKind } from '../net/messages';
import { openPlaza, roomMark, type Guest, type Plaza } from '../net/plaza';
import type { Avatar, AvatarMaker } from '../player/avatar';
import { figureIds } from '../player/family';
import type { WorldApi } from '../world/api';
import { seeded } from './random';
import type { Standing } from './spawn';

/** 번호로 주고받으므로 순서를 바꾸지 않는다. */
const kinds: readonly GestureKind[] = ['cheer', 'wave', 'point', 'heart', 'bow', 'dance'];
/** 화면에 세우는 다른 방의 사람 수. 기기의 성능에 맞춘다. 나머지는 수만 센다. */
const SHOWN = [8, 14, 24];
/** 새로 온 사람을 한 명씩 세우는 간격(초). 한꺼번에 만들면 화면이 멈칫한다. */
const STEP = 0.35;

interface Fan {
  guest: Guest;
  avatar: Avatar;
  place: Standing;
  /** 손뼉을 치거나 만세를 부르는 때를 사람마다 다르게 한다. */
  beat: number;
}

/** 새해 광장에 모인 다른 방의 사람들. 모습과 몸짓만 보이고 이름은 보이지 않는다. 우리 가족의 앞쪽, 바다에 가까운 곳에 선다. */
export class Crowd {
  private readonly fans = new Map<string, Fan>();
  private readonly waiting: Guest[] = [];
  private readonly slots: Standing[];
  private readonly free: number[];
  private readonly taken = new Map<string, number>();
  private readonly camera = new Vector3();
  private plaza: Plaza | null = null;
  private closed = false;
  private sinceStep = 0;
  private time = 0;

  constructor(
    private readonly maker: AvatarMaker,
    private readonly scene: Object3D,
    private readonly world: WorldApi,
    center: { x: number; z: number },
    private readonly heading: number,
    tier: number,
  ) {
    this.slots = this.arrange(center).slice(0, SHOWN[tier] ?? SHOWN[1]);
    this.free = this.slots.map((_, i) => i);
  }

  /** 다른 방에서 온 사람의 수 */
  get count(): number {
    return this.plaza?.count ?? 0;
  }

  async join(square: string, room: string, look: { figure: Avatar['figure']; tint: number }): Promise<void> {
    const mark = await roomMark(room);
    if (this.closed) return;
    this.plaza = openPlaza(
      square,
      { room: mark, figure: figureIds.indexOf(look.figure), tint: look.tint },
      {
        onCome: (guest) => this.waiting.push(guest),
        onLeave: (id) => this.leave(id),
        onGesture: (id, gesture) => this.act(id, kinds[gesture]),
      },
    );
  }

  dress({ figure, tint }: Avatar): void {
    this.plaza?.dress(figureIds.indexOf(figure), tint);
  }

  gesture(kind: GestureKind): void {
    this.plaza?.gesture(kinds.indexOf(kind));
  }

  /** 가운데와 가까운 자리부터 채운다. 우리 가족에게 가려지는 자리와 물속은 비워 둔다. */
  private arrange({ x, z }: { x: number; z: number }): Standing[] {
    const { terrain } = this.world;
    const { heading } = this;
    const probe = new Vector3();
    const random = seeded(77);
    const places: (Standing & { far: number })[] = [];
    for (let row = 0; row < 5; row++) {
      for (let i = -7; i <= 7; i++) {
        const left = (i + (row % 2 ? 0.5 : 0)) * 1.18 + (random() - 0.5) * 0.3;
        const ahead = 1.7 + row * 1.2 + (random() - 0.5) * 0.3;
        if (row === 0 && Math.abs(left) < 1.6) continue;
        probe.set(x + Math.sin(heading) * ahead + Math.cos(heading) * left, 0, z + Math.cos(heading) * ahead - Math.sin(heading) * left);
        if (terrain.heightAt(probe.x, probe.z) < 0.22 || terrain.resolve(probe, 0.35)) continue;
        places.push({ x: probe.x, z: probe.z, heading: heading + (random() - 0.5) * 0.4, far: Math.abs(left) * 0.8 + row * 0.9 });
      }
    }
    return places.sort((a, b) => a.far - b.far);
  }

  private stand(guest: Guest): void {
    const slot = this.free.shift();
    if (slot === undefined) return;
    const place = this.slots[slot];
    const avatar = this.maker.make(figureIds[guest.figure], guest.tint);
    avatar.group.position.set(place.x, this.world.terrain.heightAt(place.x, place.z, 0), place.z);
    avatar.group.rotation.y = place.heading;
    this.scene.add(avatar.group);
    this.taken.set(guest.id, slot);
    this.fans.set(guest.id, { guest, avatar, place, beat: Math.random() * 6 });
    avatar.playOnce('wave');
  }

  private leave(id: string): void {
    const at = this.waiting.findIndex((guest) => guest.id === id);
    if (at >= 0) this.waiting.splice(at, 1);
    const fan = this.fans.get(id);
    const slot = this.taken.get(id);
    if (!fan || slot === undefined) return;
    fan.avatar.dispose();
    this.fans.delete(id);
    this.taken.delete(id);
    this.free.unshift(slot);
  }

  private act(id: string, kind: GestureKind | undefined): void {
    const avatar = this.fans.get(id)?.avatar;
    if (!avatar || !kind) return;
    if (kind === 'cheer' || kind === 'wave' || kind === 'bow') avatar.playOnce(kind);
    else if (kind === 'heart') avatar.playOnce('cheer');
  }

  /** joy는 신나는 정도(0..1)이다. facing이 있으면 모두 그 카메라를 바라본다. */
  update(dt: number, camera: Vector3, sky: Vector3, joy: number, facing: boolean): void {
    this.time += dt;
    this.sinceStep += dt;
    if (this.waiting.length > 0 && this.free.length > 0 && this.sinceStep > STEP) {
      this.sinceStep = 0;
      this.stand(this.waiting.shift() as Guest);
    }
    this.camera.copy(camera);
    for (const { avatar, place, beat } of this.fans.values()) {
      const { group } = avatar;
      const goal = facing ? Math.atan2(camera.x - place.x, camera.z - place.z) : place.heading;
      group.rotation.y += Math.atan2(Math.sin(goal - group.rotation.y), Math.cos(goal - group.rotation.y)) * (1 - Math.exp(-5 * dt));
      avatar.glad = joy > 0;
      avatar.setBase(joy > 0.5 && (this.time + beat) % 9 < 4 ? 'clap' : 'idle');
      if (joy > 0 && (this.time + beat) % 7 < dt) avatar.playOnce('cheer');
      avatar.lookAt(facing ? this.camera : sky);
      avatar.lod(camera.distanceTo(group.position));
      avatar.update(dt);
    }
  }

  /** 단체 사진에서 모두 함께 만세를 부른다. */
  cheer(): void {
    for (const { avatar } of this.fans.values()) avatar.playOnce('cheer');
  }

  close(): void {
    this.closed = true;
    this.plaza?.close();
    this.plaza = null;
    for (const id of [...this.fans.keys()]) this.leave(id);
    this.waiting.length = 0;
  }
}
