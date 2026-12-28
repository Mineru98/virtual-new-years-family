import { Vector3, type Object3D } from 'three';
import type { Shot } from '../player/camera-rig';
import { scopeView } from '../ui/scope';
import type { SpotName } from '../world/layout';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';

const REACH = 2;
const FOV = 8.5;
/** 부품의 회전축에서 경통 가운데까지의 높이(m) */
const LENS = 0.16;
/** 가운데에서 이 각도(라디안) 안에 들어오면 이름을 보여 준다. */
const NEAR = 0.035;

const sights: { spot: SpotName; name: string; up: number }[] = [
  { spot: 'candleRock', name: '촛대바위', up: 11 },
  { spot: 'lighthouse', name: '해돋이 등대', up: 9 },
  { spot: 'boatA', name: '항구의 고깃배', up: 1.5 },
  { spot: 'boatB', name: '항구의 고깃배', up: 1.5 },
  { spot: 'boatC', name: '바다로 나간 배', up: 1.5 },
  { spot: 'bell', name: '새해 종각', up: 3 },
  { spot: 'pier', name: '방파제 끝', up: 2 },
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
    const { x, z } = stage.world.clock.sunDirection;
    // 처음에는 해가 떠오르는 쪽을 본다.
    this.yaw = Math.atan2(x, z);
    this.pitch = 0.012;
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
    if (elevation > -0.03 && this.way.angleTo(sun) < NEAR) return '새해 첫 해';
    let best = '';
    let least = NEAR;
    for (const { spot, name, up } of sights) {
      const at = this.stage.world.spots[spot];
      const angle = this.way.angleTo(this.look.set(at.x - this.eye.x, Math.max(0, at.y) + up - this.eye.y, at.z - this.eye.z));
      if (angle < least) {
        least = angle;
        best = name;
      }
    }
    return best;
  }
}
