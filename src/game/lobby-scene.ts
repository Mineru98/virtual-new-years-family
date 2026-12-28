import { Vector3 } from 'three';
import type { Avatar } from '../player/avatar';
import type { Shot } from '../player/camera-rig';
import { prefersReducedMotion } from '../ui/dom';
import type { LobbyView } from '../ui/lobby';
import type { WorldApi } from '../world/api';
import type { EngineApi } from './host';

/** 캐릭터를 화면에 담는 높이(m). 아이와 어른의 키 차이가 보이도록 누구를 고르든 같은 거리에서 본다. */
const FIGURE = 1.72;
/** 카메라의 높이와, 캐릭터에서 물러나는 거리의 한계(m) */
const EYE = 1.2;
const BACK = { near: 3.6, far: 10 } as const;
/** 글과 버튼의 자리를 다시 재는 간격(초) */
const MEASURE_EVERY = 0.5;

/** 입장 화면. 고른 모습이 바다를 등지고 서 있고, 글과 버튼이 없는 빈 곳에 맞춰 카메라를 놓는다. */
export class LobbyScene {
  readonly shot: Shot = { position: new Vector3(), target: new Vector3(), rigid: true };
  private readonly at = new Vector3();
  private readonly lamp = new Vector3();
  private readonly heading: number;
  private since = Infinity;
  private back: number | null = null;
  private readonly goal = { back: 6, aside: 0, tilt: 0 };

  constructor(
    private readonly world: WorldApi,
    private readonly engine: EngineApi,
    private readonly lobby: LobbyView,
    me: Avatar,
  ) {
    this.heading = world.headings.spawn;
    this.at.copy(world.spots.spawn);
    me.group.position.copy(this.at);
    me.group.rotation.set(0, this.heading + Math.PI + 0.16, 0);
    this.lamp.set(-Math.sin(this.heading) * 2.2, 2.6, -Math.cos(this.heading) * 2.2).add(this.at);
    engine.onResize(() => (this.since = Infinity));
  }

  close(): void {
    this.world.light('lobby', this.lamp, '#ffdcb8', 0, 9);
  }

  private measure(): void {
    const { camera } = this.engine;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const { left, right, top, bottom } = this.lobby.clearing();
    const slope = Math.tan((camera.fov * Math.PI) / 360);
    const tall = Math.max(70, Math.min((bottom - top) * 0.88, height * 0.56));
    const back = Math.max(BACK.near, Math.min(BACK.far, (FIGURE * height) / (2 * slope * tall)));
    const feet = bottom >= height ? height * 0.8 : bottom - Math.max(6, (bottom - top - tall) * 0.45);
    this.goal.back = back;
    // 빈 곳의 가운데에 서 보이도록 카메라를 옆으로 옮긴다.
    this.goal.aside = (((left + right) / 2 - width / 2) * 2 * back * slope) / height;
    this.goal.tilt = Math.atan((2 * feet) / height * slope - slope) - Math.atan(EYE / back);
  }

  update(dt: number, time: number): void {
    this.since += dt;
    if (this.since > MEASURE_EVERY) {
      this.since = 0;
      this.measure();
    }
    const { goal, at, shot, heading } = this;
    this.back = this.back === null ? goal.back : this.back + (goal.back - this.back) * (1 - Math.exp(-6 * dt));
    const { back } = this;
    const sway = prefersReducedMotion() ? 0 : Math.sin(time * 0.16) * 0.3;
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    // 카메라는 육지 쪽에서 바다를 바라본다. 화면의 오른쪽은 (-cos, sin)이다.
    const aside = -goal.aside + sway;
    const x = at.x - sin * back - cos * aside;
    const z = at.z - cos * back + sin * aside;
    const y = at.y + EYE;
    shot.position.set(x, y, z);
    shot.target.set(x + sin * 10, y + Math.tan(goal.tilt) * 10, z + cos * 10);
    // 밤에는 캐릭터의 얼굴이 보이도록 카메라 쪽에서 따뜻한 빛을 비춘다.
    const night = Math.max(0, Math.min(1, (0.85 - this.world.clock.value) / 0.4));
    this.world.light('lobby', this.lamp, '#ffdcb8', 6 * night, 9);
  }
}
