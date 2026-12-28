import { bendLimit, nearestOnRoad, offRoad } from '../player/autopilot';
import type { CarBody } from '../player/car-physics';
import { HOME } from '../player/vehicles';
import type { Dial, Stage } from './activity';

/** 해안도로와 다리에서 벗어난 골목에서 높은 단이 내는 빠르기의 비율. 두 바퀴는 조금 더 낸다. */
const ALLEY = { wide: 0.25, slim: 0.4 } as const;
/** 도로의 가운데 선에서 이만큼(m) 안이면 그 길을 달리는 것으로 본다. */
const NEAR_ROAD = 9;
/** 처음 핸들을 잡고 이만큼(초) 달리면 기어를 한 번 알려 준다. */
const TIP_AFTER = 5;

/** 핸들을 잡은 사람의 기어 레버와 계기판. 버스, 오픈카, 자전거, 오토바이가 함께 쓴다. */
export class Lever implements Dial {
  gear = HOME;
  gears = 0;
  speed = 0;
  driving = false;
  private body: CarBody | null = null;
  private roadAt = -1;
  private held = 0;
  private static told = false;

  constructor(private readonly stage: Stage) {}

  /** 매 프레임 부른다. body는 내가 탄 것이고, 타고 있지 않으면 null이다. 화면에 보일 계기판을 돌려준다. */
  read(body: CarBody | null, driving: boolean): Dial | null {
    if (body !== this.body || driving !== this.driving) {
      // 새로 핸들을 잡으면 늘 보통 단에서 시작한다.
      if (body && driving) body.gear = HOME;
      [this.body, this.driving, this.roadAt, this.held] = [body, driving, -1, 0];
    }
    if (!body) return null;
    this.gear = body.gear;
    this.gears = body.spec.gears.length;
    this.speed = Math.round(Math.abs(body.speed) * 3.6);
    return this;
  }

  shift(step: 1 | -1): void {
    const { body, stage } = this;
    if (!body || !this.driving) return;
    if (!body.shift(step)) {
      stage.say(step > 0 ? '가장 높은 단이에요.' : '가장 낮은 단이에요. 힘이 세서 천천히 오르기 좋아요.');
      return;
    }
    Lever.told = true;
    navigator.vibrate?.(step > 0 ? 18 : 10);
  }

  /** 지금 길에서 낼 수 있는 가장 빠른 빠르기(m/s). 굽은 길 앞에서는 미리 줄고, 골목에서는 높은 단이 다 나오지 않는다. */
  limit(dt: number): number {
    const { body } = this;
    if (!body) return Infinity;
    this.held += body.stopped ? 0 : dt;
    if (!Lever.told && this.held > TIP_AFTER) {
      Lever.told = true;
      this.stage.say('기어를 올리면 힘차게 더 빨리 달려요.');
    }
    const { position, heading, speed, spec } = body;
    const most = spec.gears[body.gear];
    if (most <= spec.topSpeed) return most;
    this.roadAt = nearestOnRoad(position.x, position.z, this.roadAt);
    if (offRoad(this.roadAt, position.x, position.z) > NEAR_ROAD) {
      this.roadAt = -1;
      return spec.topSpeed + (most - spec.topSpeed) * (spec.halfWidth < 0.5 ? ALLEY.slim : ALLEY.wide);
    }
    return Math.min(most, bendLimit(this.roadAt, heading, speed));
  }
}
