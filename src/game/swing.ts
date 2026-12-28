import { Quaternion, Vector3, type Object3D } from 'three';
import type { GameEvent } from '../net/messages';
import { SEAT_SURFACE } from '../player/car-config';
import { flatDistance, type Action, type Activity, type Prompt, type Quit, type Stage } from './activity';
import type { Hands } from './hands';
import { PLACE } from './seats';

/** 그네의 치수(m). 부품의 원점은 줄이 매달린 위쪽 회전축이다. */
export const swingShape = {
  /** 회전축에서 앉는 면까지의 거리 */
  drop: 1.63,
  /** 가운데에서 두 자리까지 */
  gap: 0.42,
  /** 앉는 면의 앞뒤 위치 */
  ahead: 0,
} as const;

const REACH = 2.4;
const GRAVITY = 9.8;
const MOST = 0.62;
const PUSH = 0.62;

/** 두 사람이 나란히 앉는 흔들그네. 어느 쪽이든 발을 구르면 함께 흔들린다. */
export class Swing implements Activity {
  angle = 0;
  private velocity = 0;
  private wait = 0;
  private breeze = 0;
  private readonly part: Object3D | null;
  private readonly pivot = new Vector3();
  private readonly turn = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly axis = new Vector3(1, 0, 0);
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private readonly leaving: Quit = { label: '그네에서 내리기', act: () => this.stage.stand() };
  private readonly push: Action = { id: 'swing', label: '발 구르기', short: '구르기', icon: 'push', act: () => this.kick() };
  private readonly alone: readonly Action[] = [this.push];
  private readonly together: readonly Action[];

  constructor(
    private readonly stage: Stage,
    private readonly hands: Hands,
  ) {
    this.together = [this.push, hands.toggle];
    const { world, seats } = stage;
    const spot = world.spots.swing;
    this.part = world.part('swing.seat');
    this.pivot.copy(spot).setY(spot.y + swingShape.drop + SEAT_SURFACE);
    this.turn.setFromAxisAngle(new Vector3(0, 1, 0), world.headings.swing);
    if (this.part) {
      this.part.updateWorldMatrix(true, false);
      this.part.getWorldPosition(this.pivot);
      this.part.parent?.getWorldQuaternion(this.turn);
    }
    for (const side of [0, 1] as const) {
      seats.add(PLACE.swing + side, ({ at, turn }) => {
        turn.copy(this.turn).multiply(this.tilt.setFromAxisAngle(this.axis, this.angle));
        at.set(side === 0 ? swingShape.gap : -swingShape.gap, -swingShape.drop - SEAT_SURFACE, swingShape.ahead).applyQuaternion(turn).add(this.pivot);
      });
    }
    this.prompt = { label: '그네 타기', at: spot.clone().setY(spot.y + 1.3), distance: 0, act: () => this.sit() };
    this.found = [this.prompt];
  }

  private get seated(): boolean {
    const { place } = this.stage;
    return place === PLACE.swing || place === PLACE.swing + 1;
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.stage.world.spots.swing);
    return !this.seated && this.prompt.distance < REACH ? this.found : [];
  }

  quit(): Quit | null {
    return this.seated ? this.leaving : null;
  }

  actions(): readonly Action[] | null {
    if (!this.seated) return null;
    return this.hands.actions() ? this.together : this.alone;
  }

  private sit(): void {
    const { stage } = this;
    if (!stage.sit(PLACE.swing)) stage.sit(PLACE.swing + 1);
    stage.rig.face(stage.world.headings.swing - 0.3, -0.1);
  }

  /** 앞으로 나가는 때에 맞춰 구르면 더 높이 올라간다. */
  private kick(): void {
    if (this.wait > 0) return;
    this.wait = 0.55;
    // 뒤로 물러난 상태(angle > 0)에서 앞으로 민다. 회전축 아래의 자리는 angle이 음수일 때 앞(+z)으로 간다.
    const forward = this.velocity <= 0.05 ? -1 : 1;
    this.velocity += forward * PUSH;
    const round = (v: number) => Math.round(v * 1000) / 1000;
    this.stage.sync.sendEvent({ type: 'swing', angle: round(this.angle), velocity: round(this.velocity) });
    this.stage.sound.whoosh();
  }

  onEvent(event: GameEvent): void {
    if (event.type !== 'swing') return;
    this.velocity = event.velocity;
    // 각도는 갑자기 튀지 않도록 절반만 맞춘다.
    this.angle += (event.angle - this.angle) * 0.5;
  }

  private get partnerSeated(): boolean {
    const place = this.stage.partner?.place ?? PLACE.ground;
    return place === PLACE.swing || place === PLACE.swing + 1;
  }

  move(dt: number, time: number): void {
    this.wait -= dt;
    const busy = this.seated || this.partnerSeated;
    this.breeze = Math.sin(time * 0.9) * 0.012;
    this.velocity += (-(GRAVITY / swingShape.drop) * Math.sin(this.angle) - (busy ? 0.16 : 0.5) * this.velocity + this.breeze) * dt;
    this.angle += this.velocity * dt;
    if (Math.abs(this.angle) > MOST) {
      this.angle = Math.sign(this.angle) * MOST;
      this.velocity *= -0.15;
    }
    if (this.part) this.part.rotation.x = this.angle;
  }

  /** 바깥쪽 손으로 줄을 잡는다. 안쪽 손은 상대의 손을 잡을 수 있게 비워 둔다. */
  update(): void {
    const { me, partner, place } = this.stage;
    if (this.seated) me.reachLocal(place === PLACE.swing ? 'left' : 'right', 0.36, 1, 0.12);
    if (partner && this.partnerSeated) partner.avatar.reachLocal(partner.place === PLACE.swing ? 'left' : 'right', 0.36, 1, 0.12);
  }
}
