import { FAMILY_LIMIT } from '../player/family';
import type { SyncApi } from '../net/contract';
import type { Avatar } from '../player/avatar';
import { familySheet, lookSheet, type FamilyEntry } from '../ui/family-sheet';
import type { HudView } from '../ui/hud';
import type { Look } from '../ui/looks';
import { mapSheet } from '../ui/map-sheet';
import { carSheet, helpSheet, pouchList, skySheet } from '../ui/sheets';
import type { WorldApi } from '../world/api';
import type { Crew } from './crew';
import type { Marker } from './marker';
import type { Playground } from './playground';
import { pouchNotes } from './pouches';
import type { SunClock } from './sun-clock';
import type { Travel } from './travel';
import type { Walker } from './walker';
import { roomName, whereabouts, whereIs } from './whereabouts';

export interface WindowParts {
  sync: SyncApi;
  play: Playground;
  world: WorldApi;
  hud: HudView;
  walker: Walker;
  crew: Crew;
  clock: SunClock;
  marker: Marker;
  travel: Travel;
  me: Avatar;
  open: (build: (close: () => void) => HTMLElement) => boolean;
  onInvite: () => void;
  /** 모습이나 색을 바꿨을 때 */
  onLook: (look: Look) => void;
}

const carNotes = ['여덟 명까지 함께 타요', '두 명이 바람을 맞으며 달려요'];

/** 메뉴에서 여는 창들: 가족 목록, 모습 바꾸기, 지도, 하늘 시간, 차 부르기, 복주머니, 조작 방법 */
export class Windows {
  constructor(private readonly parts: WindowParts) {}

  private people(): FamilyEntry[] {
    const { sync, walker, crew, travel } = this.parts;
    const { me } = sync;
    const { x, z } = walker.motion.position;
    return [
      { id: sync.id, name: me.name, figure: me.figure, tint: me.tint, away: false, where: whereabouts(walker.place, 0, x, z, roomName(this.parts.world.rooms, x, z, this.parts.world.terrain.floor)), go: null },
      ...sync.peers.map(({ id, profile }) => {
        const { name, figure, tint, away } = profile;
        const member = crew.member(id);
        return { id, name, figure, tint, away, where: member ? whereIs(member, this.parts.world.rooms) : '들어오는 중', go: member ? travel.wayTo(member) : null };
      }),
    ];
  }

  family(): void {
    const { open, travel, onInvite } = this.parts;
    open((close) => familySheet({ read: () => this.people(), limit: FAMILY_LIMIT, onGo: (id) => travel.goBeside(id), onLook: () => this.look(), onInvite, onClose: close }));
  }

  look(): void {
    const { open, sync, me, onLook } = this.parts;
    const taken = () => new Map(sync.peers.map(({ profile }) => [profile.tint, profile.name]));
    open((close) => lookSheet({ figure: me.figure, tint: me.tint }, taken, onLook, close));
  }

  map(): void {
    const { open, world, walker, crew, play, marker, hud, travel, me } = this.parts;
    const read = () => ({
      me: { x: walker.motion.position.x, z: walker.motion.position.z, heading: walker.motion.heading, tint: me.tint },
      family: crew.family.map(({ player, peer }) => ({ x: player.position.x, z: player.position.z, name: peer.profile.name, tint: peer.profile.tint })),
      cars: play.rides.list.map(({ body, spec }) => ({ x: body.position.x, z: body.position.z, name: spec.name })),
      pouches: world.pouches.filter((_, i) => play.pouches.isFound(i)),
    });
    open((close) =>
      mapSheet(world, read, {
        onGuide: ({ spot, name }) => {
          const at = world.spots[spot];
          marker.set(name, at.x, at.z);
          hud.say(`${name}에 빛기둥을 세웠어요.`);
        },
        onJump: ({ spot }) => travel.jumpTo(spot),
        onClose: close,
      }),
    );
  }

  sky(): void {
    const { open, clock, sync } = this.parts;
    const tell = () => sync.sendClock(clock.data);
    open((close) =>
      skySheet(
        clock.held,
        (scene) => {
          clock.choose(scene);
          tell();
        },
        (held) => {
          clock.hold(held);
          tell();
        },
        close,
      ),
    );
  }

  cars(): void {
    const { open, play } = this.parts;
    const { rides } = play;
    open((close) =>
      carSheet(
        rides.list.map((ride, i) => ({ name: ride.spec.name, note: rides.occupied(ride) ? '가족이 타고 있어요' : carNotes[i], icon: ride.spec.model, onPick: () => rides.call(i) })),
        close,
      ),
    );
  }

  pouches(): void {
    const { open, play } = this.parts;
    const { pouches } = play;
    open((close) =>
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

  help(): void {
    this.parts.open((close) => helpSheet(close));
  }
}
