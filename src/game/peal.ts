/** 여러 사람이 이 시간 안에 치면 하나의 큰 울림으로 모인다(초). */
export const TOGETHER = 1.2;
/** 새해 종은 서른세 번 친다. */
export const GOAL = 33;

/** 거의 동시에 친 종을 하나의 울림으로 모은다. 첫 사람이 당목을 당긴 때부터 센다. */
export class Peal {
  private readonly hands = new Set<string>();
  private began = -Infinity;

  /** who가 now(초)에 쳤다. 이 울림에 모인 사람의 수를 돌려준다. */
  strike(who: string, now: number): number {
    if (now - this.began > TOGETHER) {
      this.hands.clear();
      this.began = now;
    }
    this.hands.add(who);
    return this.hands.size;
  }

  /** 지금 치면 함께 친 것이 되는지 여부 */
  open(now: number): boolean {
    return this.hands.size > 0 && now - this.began <= TOGETHER;
  }

  get size(): number {
    return this.hands.size;
  }
}

/** 함께 친 사람의 수에 따른 울림의 세기(0..1). 혼자는 0이고 다섯 명이면 가장 크다. */
export const powerOf = (size: number): number => Math.min(1, Math.max(0, (size - 1) / 4) ** 0.6);

/** 서른세 번을 한 바퀴로 셀 때 몇 번째인지(1..33) */
export const countInRound = (strokes: number): number => (strokes <= 0 ? 0 : ((strokes - 1) % GOAL) + 1);

/** 지금까지 서른세 번을 모두 채운 횟수 */
export const roundsOf = (strokes: number): number => Math.floor(strokes / GOAL);
