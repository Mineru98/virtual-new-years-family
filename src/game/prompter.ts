import type { Vector3 } from 'three';
import type { HudView } from '../ui/hud';
import type { Prompt, Quit, Stage } from './activity';
import type { EngineApi } from './host';
import type { Playground } from './playground';
import { PLACE } from './seats';

/** 가까운 놀거리를 찾는 간격(초). 버튼의 자리는 매 프레임 옮긴다. */
const LOOK_EVERY = 0.12;
/** 두 번째로 가까운 행동도 보조 버튼으로 보여 주는 거리의 차이(m) */
const ALSO = 1.9;

/** 지금 할 수 있는 행동을 골라 화면의 버튼에 연결한다. */
export class Prompter {
  private since = 0;
  private at: Vector3 | null = null;

  constructor(
    private readonly hud: HudView,
    private readonly engine: EngineApi,
    private readonly stage: Stage,
    private readonly play: Playground,
  ) {}

  /** 다음 프레임에 바로 다시 고른다. */
  refresh(): void {
    this.since = LOOK_EVERY;
  }

  update(dt: number): void {
    this.since += dt;
    if (this.since >= LOOK_EVERY) {
      this.since = 0;
      this.choose();
    }
    if (!this.at) return;
    const screen = this.engine.project(this.at, 40);
    if (screen) this.hud.movePrompt(screen.x, screen.y);
    else this.hud.movePrompt(window.innerWidth / 2, window.innerHeight * 0.44);
  }

  private choose(): void {
    const { hud, stage, play } = this;
    this.at = null;
    hud.setActions(this.actions());
    const quit = this.quit();
    // 상대에게 답하는 중이거나, 등불을 바라보는 것처럼 정해진 구도를 보여 줄 때는 행동 버튼을 숨긴다.
    if (hud.asking || stage.rig.shot) {
      hud.setPrompt(null);
      hud.setSide(hud.asking ? null : (quit?.label ?? null), quit?.act);
      return;
    }
    const seated = stage.place !== PLACE.ground;
    let main: Prompt | null = null;
    let second: Prompt | null = null;
    let hand: Prompt | null = null;
    for (const activity of play.activities) {
      if (seated && activity !== play.fire && activity !== play.hands) continue;
      for (const prompt of activity.prompts?.(stage.motion.position) ?? []) {
        if (activity === play.hands) {
          hand = prompt;
          continue;
        }
        if (!main || prompt.distance < main.distance) {
          second = main;
          main = prompt;
        } else if (!second || prompt.distance < second.distance) second = prompt;
      }
    }
    if (main && second && second.distance - main.distance > ALSO) second = null;
    // 놀거리와 손잡기를 함께 할 수 있으면 놀거리를 대상 옆에, 손잡기를 보조 자리에 보여 준다.
    const shown = main ?? hand;
    const side: Quit | null = quit ?? (main && hand ? hand : second);
    hud.setSide(side?.label ?? null, side?.act);
    hud.setPrompt(shown?.label ?? null, shown?.act);
    this.at = shown?.at ?? null;
  }

  private actions() {
    for (const activity of this.play.activities) {
      const actions = activity.actions?.();
      if (actions) return actions;
    }
    return null;
  }

  private quit(): Quit | null {
    for (const activity of this.play.activities) {
      const quit = activity.quit?.();
      if (quit) return quit;
    }
    return null;
  }
}
