import { Vector3, type Object3D } from 'three';
import type { Shot } from '../player/camera-rig';
import { scopeView } from '../ui/scope';
import { map, type SpotName } from '../world/layout';
import { currentMap, type MapId } from '../world/map-choice';
import { showSeconds } from '../world/timeline';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';

const REACH = 2;
const FOV = 8.5;
/** 부품의 회전축에서 경통 가운데까지의 높이(m) */
const LENS = 0.16;
/** 가운데에서 이 각도(라디안) 안에 들어오면 이름을 보여 준다. */
const NEAR = 0.035;

interface Sight {
  name: string;
  /** 자리의 이름이거나 [x, z] */
  at: SpotName | readonly [number, number];
  /** 물이나 땅에서 바라보는 곳까지의 높이(m) */
  up: number;
}

const common: readonly Sight[] = [
  { at: 'boatA', name: '항구의 고깃배', up: 1.5 },
  { at: 'boatB', name: '항구의 고깃배', up: 1.5 },
  { at: 'boatC', name: '바다로 나간 배', up: 1.5 },
  { at: 'bell', name: '새해 종각', up: 3 },
  { at: 'sculpture', name: '2027 조형물', up: 1.5 },
  { at: 'foodtruck', name: '떡국 트럭', up: 1.6 },
];

/** 다리의 주탑과 가운데 */
const bridgeSights: readonly Sight[] = map.bridge
  ? [
      ...map.bridge.towers.map((z): Sight => ({ at: [map.bridge?.x ?? 0, z], name: '광안대교 주탑', up: map.bridge?.towerTop ? map.bridge.towerTop * 0.72 : 40 })),
      { at: [map.bridge.x, 0], name: '광안대교', up: 22 },
    ]
  : [];

const sights: readonly Sight[] = [
  ...bridgeSights,
  ...({
    gwangalli: [
      { at: 'lighthouse', name: '민락 방파제 등대', up: 9 },
      { at: 'candleRock', name: '바다 위 바위섬', up: 8 },
      { at: [360, -452], name: '마린시티', up: 50 },
      { at: 'view', name: '광안리 해변', up: 1.5 },
    ],
    village: [
      { at: 'lighthouse', name: '해돋이 등대', up: 9 },
      { at: 'candleRock', name: '촛대바위', up: 11 },
      { at: 'pier', name: '방파제 끝', up: 2 },
    ],
    jeju: [
      { at: 'lighthouse', name: '섭지코지 등대', up: 9 },
      { at: 'candleRock', name: '선돌바위', up: 10 },
      { at: [286, 284], name: '섭지코지 연대', up: 3 },
      { at: [1760, -1480], name: '우도', up: 40 },
      { at: [-6200, 1300], name: '한라산', up: 520 },
      { at: [30, -478], name: '바람개비', up: 38 },
      { at: 'view', name: '광치기해변', up: 1.5 },
      { at: 'visit', name: '초가마을', up: 3 },
    ],
  } satisfies Record<MapId, readonly Sight[]>)[currentMap()],
  ...common,
];

/** 망원경으로 먼바다를 본다. 화면을 끌어서 방향을 바꾼다. */
export class Telescope implements Activity {
  private readonly tube: Object3D | null;
  private readonly eye = new Vector3();
  private readonly shot: Shot = { position: new Vector3(), target: new Vector3(), fov: FOV, rigid: true };
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly way = new Vector3();
  private readonly look = new Vector3();
  private yaw = 0;
  private pitch = 0;
  private view: ReturnType<typeof scopeView> | null = null;

  constructor(private readonly stage: Stage) {
    const { world } = stage;
    const spot = world.spots.telescope;
    this.tube = world.part('telescope.tube');
    this.eye.copy(spot).setY(spot.y + 1.2);
    if (this.tube) this.tube.getWorldPosition(this.eye).y += LENS;
    this.prompt = { label: '망원경 보기', at: spot.clone().setY(spot.y + 1.75), distance: 0, act: () => this.open() };
    this.found = [this.prompt];
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.stage.world.spots.telescope);
    return this.prompt.distance < REACH && !this.view ? this.found : [];
  }

  private open(): void {
    const { stage } = this;
    // 처음에는 드론쇼나 해가 떠오르는 쪽을 본다.
    const { sunDirection, value } = stage.world.clock;
    const during = showSeconds(value) !== null;
    this.yaw = during ? Math.atan2(map.stage.x - this.eye.x, map.stage.z - this.eye.z) : Math.atan2(sunDirection.x, sunDirection.z);
    this.pitch = during ? Math.min(0.4, Math.atan2(map.stage.y - this.eye.y, Math.hypot(map.stage.x - this.eye.x, map.stage.z - this.eye.z))) : 0.012;
    stage.open((close) => {
      const done = () => {
        this.view = null;
        if (stage.rig.shot === this.shot) stage.rig.shot = null;
        stage.me.group.visible = true;
        stage.rig.snap();
        close();
      };
      this.view = scopeView(done);
      return this.view.element;
    });
    if (!this.view) return;
    this.aim();
    stage.rig.shot = this.shot;
    stage.rig.snap();
    stage.me.group.visible = false;
    stage.sound.click();
  }

  private aim(): void {
    const flat = Math.cos(this.pitch);
    this.way.set(Math.sin(this.yaw) * flat, Math.sin(this.pitch), Math.cos(this.yaw) * flat);
    // 통 앞쪽에서 봐야 망원경이 화면에 걸리지 않는다.
    this.shot.position.copy(this.eye).addScaledVector(this.way, 0.9);
    this.shot.target.copy(this.shot.position).addScaledVector(this.way, 50);
    if (!this.tube) return;
    this.tube.rotation.order = 'YXZ';
    this.tube.rotation.set(-this.pitch, this.yaw - this.stage.world.headings.telescope, 0);
  }

  update(): void {
    if (!this.view) return;
    const { input, world } = this.stage;
    // 크게 보이는 만큼 천천히 돌아간다.
    this.yaw -= input.look.x * 0.00042;
    this.pitch = Math.max(-0.2, Math.min(0.42, this.pitch - input.look.y * 0.00042));
    this.yaw -= input.arrows.x * 0.0022;
    this.pitch = Math.max(-0.2, Math.min(0.42, this.pitch + input.arrows.y * 0.0018));
    input.look.set(0, 0);
    this.aim();
    this.view.setName(this.nameInSight(world.clock.sunDirection, world.clock.elevation));
  }

  private nameInSight(sun: Vector3, elevation: number): string {
    const { spots, clock } = this.stage.world;
    if (elevation > -0.03 && this.way.angleTo(sun) < NEAR) return '새해 첫 해';
    const { stage } = map;
    if (showSeconds(clock.value) !== null && this.way.angleTo(this.look.set(stage.x - this.eye.x, stage.y - this.eye.y, stage.z - this.eye.z)) < NEAR * 3) return '드론쇼';
    let best = '';
    let least = NEAR;
    for (const { at, name, up } of sights) {
      if (typeof at === 'string') this.look.copy(spots[at]).setY(Math.max(0, spots[at].y));
      else this.look.set(at[0], 0, at[1]);
      this.look.y += up;
      const angle = this.way.angleTo(this.look.sub(this.eye));
      if (angle >= least) continue;
      least = angle;
      best = name;
    }
    return best;
  }
}
