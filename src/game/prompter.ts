import type { Vector3 } from 'three';
import type { HudView } from '../ui/hud';
import { flatDistance, type Member, type Prompt, type Quit, type Stage } from './activity';
import type { EngineApi } from './host';
import type { Playground } from './playground';
import { PLACE } from './seats';

/** 가까운 놀거리를 찾는 간격(초). 버튼의 자리는 매 프레임 옮긴다. */
const LOOK_EVERY = 0.12;
/** 두 번째로 가까운 행동도 보조 버튼으로 보여 주는 거리의 차이(m) */
const ALSO = 1.9;
/** 이만큼 가까운 사람에게 인사하는 버튼을 보여 준다(m). 다른 사람이 이만큼 더 가까워야 상대를 바꾼다. */
const BESIDE = 2.1;
const STICKY = 0.5;

/** 지금 할 수 있는 행동을 골라 화면의 버튼에 연결한다. */
export class Prompter {
  private since = 0;
  private at: Vector3 | null = null;
  /** 옆에 있는 사람과, 그 사람에게 할 수 있는 일을 여는 보조 버튼 */
  private beside: Member | null = null;
  private readonly greeting: Quit = { label: '', act: () => this.beside && this.onGreet(this.beside) };

  constructor(
    private readonly hud: HudView,
    private readonly engine: EngineApi,
    private readonly stage: Stage,
    private readonly play: Playground,
    private readonly onGreet: (member: Member) => void,
  ) {}

  /** 다음 프레임에 바로 다시 고른다. */
  refresh(): void {
    this.since = LOOK_EVERY;
  }

  update(dt: number): void {
    this.since += dt;
    // 회전계의 바늘은 매 프레임 움직인다.
    this.hud.setDial(this.play.rides.dial ?? this.play.bikes.dial);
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
    // 다른 사람에게 답하는 중이거나, 등불을 바라보는 것처럼 정해진 구도를 보여 줄 때는 행동 버튼을 숨긴다.
    if (hud.asking || stage.rig.shot) {
      hud.setPrompt(null);
      hud.setSide(hud.asking ? null : (quit?.label ?? null), quit?.act);
      return;
    }
    const seated = stage.place !== PLACE.ground;
    let main: Prompt | null = null;
    let second: Prompt | null = null;
    for (const activity of play.activities) {
      if (seated && !activity.whileSeated) continue;
      for (const prompt of activity.prompts?.(stage.motion.position) ?? []) {
        if (!main || prompt.distance < main.distance) {
          second = main;
          main = prompt;
        } else if (!second || prompt.distance < second.distance) second = prompt;
      }
    }
    if (main && second && second.distance - main.distance > ALSO) second = null;
    // 여럿이 모여 있어도 버튼은 두 개를 넘지 않는다. 사람에게 인사하는 버튼은 다른 할 일이 없을 때만 보인다.
    const side: Quit | null = quit ?? second ?? (main || seated || hud.hinting ? null : this.neighbour());
    hud.setSide(side?.label ?? null, side?.act);
    hud.setPrompt(main?.label ?? null, main?.act);
    this.at = main?.at ?? null;
  }

  private neighbour(): Quit | null {
    const { stage, beside } = this;
    const { position } = stage.motion;
    const near = stage.nearest(position, BESIDE, ({ player }) => player.place === PLACE.ground);
    const kept = beside && near && beside !== near && stage.member(beside.id) && flatDistance(beside.player.position, position) < Math.min(BESIDE, flatDistance(near.player.position, position) + STICKY);
    this.beside = kept ? beside : near;
    if (!this.beside) return null;
    this.greeting.label = `${this.beside.name} 님에게 인사`;
    return this.greeting;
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
