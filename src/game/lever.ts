import { bendLimit, nearestOnRoad, offRoad } from '../player/autopilot';
import type { CarBody } from '../player/car-physics';
import { SWEET } from '../player/gearbox';
import { HOME } from '../player/vehicles';
import type { Dial, Stage } from './activity';

/** 해안도로와 다리에서 벗어난 골목에서 높은 단이 내는 빠르기의 비율. 두 바퀴는 조금 더 낸다. */
const ALLEY = { wide: 0.25, slim: 0.4 } as const;
/** 도로의 가운데 선에서 이만큼(m) 안이면 그 길을 달리는 것으로 본다. */
const NEAR_ROAD = 9;

/** 핸들을 잡은 사람의 기어 레버와 계기판. 버스, 오픈카, 자전거, 오토바이가 함께 쓴다. */
export class Lever implements Dial {
  gear = 0;
  gears = 0;
  speed = 0;
  revs = 0;
  ripe = false;
  crisp = 0;
  driving = false;
  cruising = false;
  private body: CarBody | null = null;
  private roadAt = -1;
  /** 앞의 길에서 낼 수 있는 빠르기(m/s). 골목이면 0이다. */
  private room = 0;
  private static told = false;

  /** cruise는 스스로 달리는 동안 단추를 누르면 그 빠르기를 바꾸고 true를 돌려준다. */
  constructor(
    private readonly stage: Stage,
    private readonly cruise: (step: 1 | -1) => boolean = () => false,
  ) {}

  /** 매 프레임 부른다. body는 내가 탄 것이고, 타고 있지 않으면 null이다. 화면에 보일 계기판을 돌려준다. */
  read(body: CarBody | null, driving: boolean, cruising = false): Dial | null {
    if (body !== this.body || driving !== this.driving) {
      if (body && driving) body.ready();
      [this.body, this.driving, this.roadAt, this.room] = [body, driving, -1, 0];
    }
    if (!body) return null;
    const { gears } = body.spec;
    this.gear = body.gear;
    this.gears = gears.length;
    this.speed = Math.round(body.speed * 3.6);
    this.revs = body.revs;
    this.cruising = cruising;
    this.ripe = driving && !cruising && body.gear >= body.reach && body.gear < gears.length - 1 && this.revs > SWEET[0] && this.room > gears[body.gear] * 1.05;
    if (this.ripe && !Lever.told) {
      Lever.told = true;
      this.stage.say('바늘이 끝까지 오르면 기어를 올려 보세요. 힘차게 치고 나가요.');
    }
    return this;
  }

  shift(step: 1 | -1): void {
    const { body, stage } = this;
    if (!body || !this.driving || this.cruise(step)) return;
    const done = body.shift(step);
    if (done === 'end') stage.say(step > 0 ? '가장 높은 단이에요.' : '가장 낮은 단이에요. 힘이 세서 천천히 오르기 좋아요.');
    else if (done === 'slow') stage.say('조금 더 빨리 달리면 올릴 수 있어요.');
    else {
      Lever.told = true;
      if (done === 'crisp') this.crisp++;
      // 클러치가 끊겼다가 새 단이 물리는 두 번의 떨림
      navigator.vibrate?.(done === 'crisp' ? [12, 60, 34] : [10, 50, 14]);
    }
  }

  /** 지금 길에서 낼 수 있는 가장 빠른 빠르기(m/s). 굽은 길 앞에서는 미리 줄고, 골목에서는 높은 단이 다 나오지 않는다. */
  limit(): number {
    const { body } = this;
    if (!body) return Infinity;
    const { position, heading, speed, spec } = body;
    const most = spec.gears[body.gear];
    if (body.gear < HOME) {
      this.room = 0;
      return most;
    }
    this.roadAt = nearestOnRoad(position.x, position.z, this.roadAt);
    if (offRoad(this.roadAt, position.x, position.z) > NEAR_ROAD) {
      this.roadAt = -1;
      this.room = 0;
      return spec.topSpeed + (most - spec.topSpeed) * (spec.halfWidth < 0.5 ? ALLEY.slim : ALLEY.wide);
    }
    this.room = bendLimit(this.roadAt, heading, speed, spec);
    return Math.min(most, this.room);
  }
}
