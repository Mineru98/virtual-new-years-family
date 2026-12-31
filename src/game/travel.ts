import { Vector3 } from 'three';
import type { Avatar } from '../player/avatar';
import type { CameraRig } from '../player/camera-rig';
import type { HudView } from '../ui/hud';
import type { WorldApi } from '../world/api';
import { outward } from '../world/indoors/site';
import type { SpotName } from '../world/layout';
import type { Member } from './activity';
import type { Crew } from './crew';
import type { Bikes } from './bikes';
import type { Rides } from './rides';
import { VEHICLES } from '../net/messages';
import { vehicleOf } from './seats';
import { arcPlace, clearOf, type Standing } from './spawn';
import type { Walker } from './walker';

/** 이보다 가까우면(m) 바로 옮기지 않고 걸어간다. */
const STROLL = 7;
/** 나란히 설 때 두 사람 사이의 거리(m) */
const SIDE_BY_SIDE = 0.95;
const OFFER_SECONDS = 24;
/** 하늘을 보러 온 가족은 바다 쪽으로 이만큼(m) 나아가 선다. 카메라가 뒤로 물러나도 계단 위의 꽃 아치에 가리지 않는다. */
const TO_SEA = 4.4;

export interface TravelParts {
  world: WorldApi;
  walker: Walker;
  rig: CameraRig;
  hud: HudView;
  crew: Crew;
  me: Avatar;
  rides: () => Rides | null;
  bikes: () => Bikes | null;
  dropEverything: () => void;
}

/** 가족의 옆이나 지도에서 고른 곳으로 바로 옮겨 가는 것 */
export class Travel {
  private readonly goal = new Vector3();

  constructor(private readonly parts: TravelParts) {}

  /** 그 사람에게 가는 방법의 이름. 이미 옆에 있으면 null이다. */
  wayTo({ player }: Member): string | null {
    const { walker } = this.parts;
    const vehicle = vehicleOf(player.place);
    if (vehicle >= 0) return vehicle === vehicleOf(walker.place) ? null : (['버스에 타기', '오픈카에 타기'][vehicle] ?? '뒤에 타기');
    return walker.motion.position.distanceTo(player.position) < 3 ? null : '옆으로 가기';
  }

  /** 달리는 차를 두고 갈 수는 없다. */
  private leaving(): boolean {
    const rides = this.parts.rides();
    if (!rides?.driving || rides.current?.body.stopped) return true;
    this.parts.hud.say('차를 세운 뒤에 갈 수 있어요.');
    return false;
  }

  goBeside(id: string): void {
    const { crew, hud, walker, world, dropEverything } = this.parts;
    const member = crew.member(id);
    if (!member || !this.leaving()) return;
    const vehicle = vehicleOf(member.player.place);
    if (vehicle >= 0) {
      hud.blink(() => {
        const { rides, bikes } = this.parts;
        const sat = vehicle < VEHICLES ? rides()?.hop(vehicle) : bikes()?.hop(vehicle - VEHICLES);
        if (!sat) hud.say('빈자리가 없어요.');
      });
      return;
    }
    const { position, heading } = member.player;
    const mine = walker.motion.position;
    // 그 사람의 왼쪽이나 오른쪽 가운데 내가 온 쪽에 나란히 선다.
    const left = (mine.x - position.x) * Math.cos(heading) - (mine.z - position.z) * Math.sin(heading) >= 0 ? SIDE_BY_SIDE : -SIDE_BY_SIDE;
    // 건물 안에 있는 사람에게 가면 그 방의 문 안쪽에 선다.
    const { floor } = member.player;
    const room = world.rooms.at(position.x, position.z, 0, floor);
    const door = room && !floor ? outward(room, room.door.x, -0.8) : null;
    // 위층에 있으면 바로 옆에 선다. 승강기 문이나 벽에 끼지 않게 그 사람의 자리에서 조금만 비킨다.
    const spot = floor ? { x: position.x + Math.cos(heading) * left * 0.5, z: position.z - Math.sin(heading) * left * 0.5, heading } : room && door ? { ...door, heading: room.angle + Math.PI } : clearOf(world.terrain, { x: position.x + Math.cos(heading) * left, z: position.z - Math.sin(heading) * left, heading });
    if (mine.distanceTo(position) > STROLL || floor !== world.terrain.floor) {
      this.jump(spot, floor);
      return;
    }
    dropEverything();
    walker.walkTo(this.goal.set(spot.x, 0, spot.z), spot.heading, null);
  }

  jumpTo(spot: SpotName): void {
    if (this.leaving()) this.jump(this.standAt(spot));
  }

  /** 새해 행사의 광장으로 간다. 타고 있던 것에서 내린다. ready는 화면이 어두워진 사이에 부른다. */
  gather(ready: () => void): void {
    this.jump(this.standAt('view'), 0, ready);
  }

  private jump({ x, z, heading }: Standing, floor = 0, ready?: () => void): void {
    const { hud, walker, world, rig, dropEverything } = this.parts;
    hud.blink(() => {
      dropEverything();
      world.terrain.floor = floor;
      walker.motion.place(x, z, heading);
      rig.face(heading, -0.05);
      rig.snap();
      ready?.();
    });
  }

  /** 여러 명이 같은 곳으로 와도 겹치지 않도록, 색의 번호마다 다른 자리에 선다. */
  standAt(spot: SpotName): Standing {
    const { world, me } = this.parts;
    const { x, z } = world.spots[spot];
    const heading = world.headings[spot];
    const ahead = spot === 'view' ? TO_SEA : 0;
    return clearOf(world.terrain, arcPlace({ x: x + Math.sin(heading) * ahead, z: z + Math.cos(heading) * ahead }, heading, me.tint));
  }

  /** 볼거리가 시작될 때 잘 보이는 곳에서 멀리 있으면 데려다준다. */
  offerView(): void {
    const { hud, walker, world } = this.parts;
    if (vehicleOf(walker.place) >= 0 || walker.motion.position.distanceTo(world.spots.view) < 25) return;
    hud.offer('가장 잘 보이는 곳으로', () => this.jumpTo('view'), OFFER_SECONDS);
  }
}
