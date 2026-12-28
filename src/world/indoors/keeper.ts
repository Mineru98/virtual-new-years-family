import { Box3, Frustum, Group, Matrix4, Mesh, Vector3, type PerspectiveCamera, type Vector4 } from 'three';
import { light } from '../light';
import { floorTexture, roomMaterials, type RoomMaterials } from './material';
import type { Maker } from './maker';
import { furnish } from './plan';
import { pictureAtlas } from './pictures';
import { CABIN, contains, inward, outward, type Opening, type RoomMap, type RoomSite } from './site';

/** 방에서 켜고 끄는 것. 적지 않은 것은 처음 상태이다. */
export interface RoomSwitches {
  dark?: boolean;
  /** 텔레비전이나 노래방의 화면 */
  screen?: boolean;
  party?: boolean;
  spin?: boolean;
}

interface Built {
  site: RoomSite;
  group: Group;
  materials: RoomMaterials;
  glow: { r: number; g: number; b: number };
  door: number;
  /** 문이 미끄러지는 거리. 옆 칸이 있는 쪽으로 움직인다. */
  slide: number;
  opened: boolean;
  used: number;
}

export interface KeeperOptions {
  rooms: RoomMap;
  /** 내가 있는 층의 번호 */
  floor: () => number;
  /** 방을 붙이는 곳과, 방 안에서 창밖이 보이지 않을 때 통째로 숨기는 바깥 */
  parent: Group;
  outside: Group;
  tier: 0 | 1 | 2;
  shadows: boolean;
  /** 가게의 그림이나 집의 겉모습을 감춘다. */
  reveal(site: RoomSite, on: boolean): void;
}

/** 진짜 방을 보여 주는 거리(m)와 한 번에 보여 주는 방의 수, 미리 지어 두는 거리 */
const SHOW = [[9, 1, 16], [14, 2, 24], [20, 3, 30]] as const;
const CACHE = 7;
const DOOR_REACH = 2.1;

/** 가까이 온 방을 짓고, 문과 등을 움직이고, 멀어지면 치운다. */
export class RoomKeeper {
  /** 문이 열리거나 닫힐 때 */
  onDoor: ((site: RoomSite, open: boolean) => void) | null = null;
  /** 내가 들어와 있는 방 */
  inside: RoomSite | null = null;

  private readonly built = new Map<number, Built>();
  private readonly shown = new Set<number>();
  private readonly switches = new Map<number, RoomSwitches>();
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly box = new Box3();
  private readonly corner = new Vector3();
  private frame = 0;
  private wanted: RoomSite[] = [];

  constructor(private readonly options: KeeperOptions) {}

  set(id: number, switches: RoomSwitches): void {
    this.switches.set(id, switches);
  }

  /** eye에서 방의 앞까지의 거리. 뒤쪽에 있으면 볼 수 없다. */
  private distance(site: RoomSite, eye: Vector3): number {
    const p = inward(site, eye.x, eye.z);
    if (p.z < -site.d - 0.3) return Infinity;
    const dx = Math.max(0, Math.abs(p.x) - site.w / 2);
    if (p.z < 0 && dx > 0.2) return Infinity;
    return Math.hypot(dx, Math.max(0, p.z), Math.max(0, eye.y - site.y - site.h - 1));
  }

  update(dt: number, view: PerspectiveCamera, focus: Vector3, guests: Iterable<Vector3>): void {
    const { rooms, tier, reveal } = this.options;
    const [reach, count, early] = SHOW[tier];
    const eye = view.position;
    const site = rooms.at(focus.x, focus.z, 0.05, this.options.floor());
    this.inside = site && Math.abs(focus.y - site.y) < 1.5 ? site : null;
    const beside = this.beside();
    if (this.frame++ % 8 === 0 || [this.inside, beside].some((room) => room && !this.shown.has(room.id))) {
      const near: [number, RoomSite][] = [];
      for (const site of rooms.sites) {
        if (Math.abs(site.x - eye.x) > early + 8 || Math.abs(site.z - eye.z) > early + 8) continue;
        const far = site === this.inside ? -2 : site === beside ? -1 : site.glass && !site.aloft ? this.distance(site, eye) : Infinity;
        if (far < early) near.push([far, site]);
      }
      near.sort((a, b) => a[0] - b[0]);
      this.wanted = near.map(([, site]) => site);
      // 한 번에 하나씩 짓는다. 지금 들어온 방과 승강기는 기다리지 않는다.
      for (const [far, site] of near) if (far < 0 && !this.built.has(site.id)) this.make(site);
      const next = this.wanted.slice(0, count + 1).find((site) => !this.built.has(site.id));
      if (next) this.make(next);
      const visible = new Set(near.filter(([far, site]) => far < reach && this.built.has(site.id)).slice(0, count).map(([, site]) => site.id));
      for (const id of this.shown) if (!visible.has(id)) this.show(id, false, reveal);
      for (const id of visible) if (!this.shown.has(id)) this.show(id, true, reveal);
    }
    this.animate(dt, guests);
    this.light(eye, focus);
    this.hideOutside(view);
  }

  /** 승강기 문이 열려 있으면 문 너머로 보이는 칸이나 층 */
  private beside(): RoomSite | null {
    const { inside } = this;
    const lift = inside?.lift;
    if (!inside || !lift || lift.open < 0.02) return null;
    const { site } = lift.stops[lift.at];
    return inside === lift.cabin ? site : inside === site ? lift.cabin : null;
  }

  private show(id: number, on: boolean, reveal: KeeperOptions['reveal']): void {
    const room = this.built.get(id);
    if (!room) return;
    room.group.visible = on;
    room.used = this.frame;
    if (on) this.shown.add(id);
    else this.shown.delete(id);
    reveal(room.site, on);
  }

  private animate(dt: number, guests: Iterable<Vector3>): void {
    const people = [...guests];
    for (const id of this.shown) {
      const room = this.built.get(id)!;
      const { site, materials } = room;
      const { uniforms } = materials;
      const { dark, screen, party, spin } = this.switches.get(id) ?? {};
      const { lift } = site;
      if (lift) {
        const here = site === lift.cabin || lift.stops[lift.at].site === site;
        uniforms.uLift.value = [here ? lift.open * (CABIN.door / 2 - 0.02) : 0, lift.rise];
        if (site === lift.cabin) {
          room.group.position.y = uniforms.uRoomAt.value.y = site.y;
          room.group.updateMatrixWorld(true);
        }
      }
      const at = site.glass
        ? people.some((p) => {
            const q = inward(site, p.x, p.z);
            return Math.abs(q.x - site.door.x) < 1.5 && Math.abs(q.z) < DOOR_REACH && Math.abs(p.y - site.y) < 2;
          })
        : false;
      if (at !== room.opened) {
        room.opened = at;
        this.onDoor?.(site, at);
      }
      const ease = 1 - Math.exp(-dt * 6);
      room.door += ((at ? 1 : 0) - room.door) * ease;
      uniforms.uDoor.value = [room.door, room.slide];
      const toward = (u: { value: number }, to: number, k = ease) => (u.value += (to - u.value) * k);
      const karaoke = site.kind === 'karaoke';
      toward(uniforms.uPower, dark ? 0.03 : party ? 0.5 : 1);
      toward(uniforms.uScreen, screen || karaoke ? 1 : 0);
      toward(uniforms.uParty, party ? 1 : karaoke && !dark ? 0.35 : 0);
      uniforms.uSpin.value = spin ? 1 : 0;
      const k = uniforms.uPower.value;
      uniforms.uRoomGlow.value.setRGB(room.glow.r * k, room.glow.g * k, room.glow.b * k);
    }
  }

  /** 사람과 물건이 받는 방의 빛은 내가 있는 방이나 바로 앞에서 들여다보는 방의 것이다. */
  private light(eye: Vector3, focus: Vector3): void {
    const first = this.inside ?? this.options.rooms.at(eye.x, eye.z, 0) ?? this.wanted.find((site) => this.shown.has(site.id) && contains(site, focus.x, focus.z, 8));
    const room = first && !first.open && this.shown.has(first.id) ? this.built.get(first.id) : null;
    if (!room) {
      light.uRoomTurn.value.w = 0;
      return;
    }
    const { uRoomAt, uRoomTurn, uRoomOpen, uRoomGlow } = room.materials.uniforms;
    light.uRoomAt.value.copy(uRoomAt.value);
    light.uRoomTurn.value.copy(uRoomTurn.value);
    light.uRoomGlow.value.copy(uRoomGlow.value);
    uRoomOpen.value.forEach((open: Vector4, i: number) => light.uRoomOpen.value[i].copy(open));
  }

  /** 방 안에서 창이 화면에 없으면 바깥은 그리지 않는다. */
  private hideOutside(view: PerspectiveCamera): void {
    const { outside } = this.options;
    const site = this.inside;
    let seen = true;
    if (site && site === site.lift?.cabin) seen = site.lift.open > 0.02;
    else if (site && !site.open && !site.outline && this.shown.has(site.id) && contains(site, view.position.x, view.position.z, -0.02)) {
      this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
      // 유리문이나 열린 문으로도 바깥이 보인다.
      const way: readonly Opening[] = site.leaf ? [[site.door.x - 0.47, 0, site.door.x + 0.47, 2.06]] : [];
      seen = [...site.windows, ...way].some(([x0, y0, x1, y1]) => {
        this.box.makeEmpty();
        for (const x of [x0, x1]) {
          const p = outward(site, x, 0);
          for (const y of [y0, y1]) this.box.expandByPoint(this.corner.set(p.x, site.y + y, p.z));
        }
        return this.frustum.intersectsBox(this.box);
      });
    }
    outside.visible = seen;
  }

  private mesh(maker: Maker, materials: RoomMaterials, y: number): Group {
    const { site } = maker;
    const { solid, glass, floor } = maker.build();
    const { uniforms } = materials;
    uniforms.uPicture.value = pictureAtlas();
    uniforms.uFloor.value = floorTexture(floor);
    uniforms.uRoomAt.value.set(site.x, y, site.z, site.h);
    uniforms.uRoomTurn.value.set(Math.cos(site.angle), Math.sin(site.angle), site.w / 2, site.d);
    site.windows.forEach((open, i) => uniforms.uRoomOpen.value[i]?.set(...open));
    const group = new Group();
    group.position.set(site.x, y, site.z);
    group.rotation.y = site.angle;
    const body = new Mesh(solid, materials.solid);
    body.name = 'room';
    body.renderOrder = 3;
    const panes = new Mesh(glass, materials.glass);
    panes.name = 'room-glass';
    panes.renderOrder = 64;
    panes.frustumCulled = body.frustumCulled = false;
    group.add(body);
    if (glass.getIndex()?.count) group.add(panes);
    group.visible = false;
    this.options.parent.add(group);
    group.updateMatrixWorld(true);
    return group;
  }

  private make(site: RoomSite): void {
    const { shadows } = this.options;
    const maker = furnish(site, true);
    const glow = maker.glow();
    const materials = roomMaterials(shadows, site.open);
    const room: Built = {
      site,
      group: this.mesh(maker, materials, site.y),
      materials,
      glow,
      door: 0,
      slide: site.door.w * 0.92 * (site.door.x - site.door.w > -site.w / 2 ? -1 : 1),
      opened: false,
      used: this.frame,
    };
    this.built.set(site.id, room);
    if (this.built.size <= CACHE) return;
    const old = [...this.built.values()].filter(({ site: { id } }) => !this.shown.has(id) && id !== site.id).sort((a, b) => a.used - b.used)[0];
    if (old) this.drop(old);
  }

  private drop({ site, group, materials }: Built): void {
    group.removeFromParent();
    group.traverse((node) => (node as Mesh).geometry?.dispose());
    materials.uniforms.uFloor.value?.dispose();
    materials.solid.dispose();
    materials.glass.dispose();
    this.built.delete(site.id);
  }

  /** 셰이더를 미리 준비할 방. 화면에 그린 뒤에 다시 숨긴다. */
  warm(): Group[] {
    const { sites } = this.options.rooms;
    return [sites.find((room) => room.open), sites.find((room) => room.glass) ?? sites[0]].flatMap((site) => {
      if (!site) return [];
      if (!this.built.has(site.id)) this.make(site);
      return [this.built.get(site.id)!.group];
    });
  }
}
