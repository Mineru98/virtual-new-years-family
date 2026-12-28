import { Vector3 } from 'three';
import type { GameEvent } from '../net/messages';
import { wishWriter } from '../ui/sheets';
import { flatDistance, type Activity, type Member, type Prompt, type Stage } from './activity';
import type { LanternFleet } from './lantern-fleet';

const REACH = 2.8;
const WATCH_SECONDS = 7;

/** 소원을 적은 등불을 바다 위로 띄운다. */
export class Lanterns implements Activity {
  private watching: { at: Vector3; left: number } | null = null;
  private readonly look = { position: new Vector3(), target: new Vector3() };
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly from = new Vector3();

  constructor(
    private readonly stage: Stage,
    private readonly fleet: LanternFleet,
  ) {
    const spot = stage.world.spots.lanterns;
    this.prompt = { label: '소원 등불 띄우기', at: spot.clone().setY(spot.y + 1.8), distance: 0, act: () => this.write() };
    this.found = [this.prompt];
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.stage.world.spots.lanterns);
    return this.prompt.distance < REACH && !this.watching ? this.found : [];
  }

  private write(): void {
    this.stage.open((close) =>
      wishWriter((wish) => {
        close();
        this.release(wish);
      }, close),
    );
  }

  private release(wish: string): void {
    const { me, motion, sync, sound, rig, world } = this.stage;
    me.playOnce('release');
    // 바다를 바라보며 띄우고, 뒤에서 살짝 비켜난 곳에서 떠오르는 모습을 본다.
    motion.heading = world.headings.lanterns;
    const sin = Math.sin(motion.heading);
    const cos = Math.cos(motion.heading);
    const { position } = motion;
    this.from.set(position.x + sin * 0.45, position.y + 0.75, position.z + cos * 0.45);
    this.look.position.set(position.x - sin * 3.3 + cos * 0.8, position.y + 0.95, position.z - cos * 3.3 - sin * 0.8);
    this.look.target.copy(this.from);
    const lantern = this.fleet.launch(this.from, wish, this.look.position);
    const round = (v: number) => Math.round(v * 100) / 100;
    sync.sendEvent({ type: 'lantern', at: [round(this.from.x), round(this.from.y), round(this.from.z)], wish });
    sound.sparkle();
    this.watching = { at: lantern.at, left: WATCH_SECONDS };
    rig.shot = this.look;
  }

  onEvent(event: GameEvent, from: Member): void {
    if (event.type !== 'lantern') return;
    this.fleet.launch(this.from.set(...event.at), event.wish, this.stage.engine.camera.position);
    this.stage.sound.sparkle();
    this.stage.say(`${from.name} 님이 소원 등불을 띄웠어요.`);
  }

  drop(): void {
    this.watching = null;
    if (this.stage.rig.shot === this.look) this.stage.rig.shot = null;
  }

  update(dt: number): void {
    if (!this.watching) return;
    this.watching.left -= dt;
    this.stage.me.lookAt(this.watching.at);
    this.look.target.lerp(this.watching.at, 1 - Math.exp(-3 * dt));
    if (this.watching.left <= 0 || this.stage.motion.speed > 0.6) this.drop();
  }
}
