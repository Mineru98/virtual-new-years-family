/** 정해진 때(초)에 한 번 일어나는 일 */
export interface Cue {
  at: number;
  run: () => void;
}

/** 이보다 크게(초) 건너뛰면 그 사이의 일은 하지 않는다. */
const LEAP = 1.5;

/**
 * 하늘의 시간으로 짠 시간표. 시간만 같으면 모든 화면에서 같은 일이 같은 때에 일어나고,
 * 도중에 들어온 사람은 남은 것부터 본다. 하늘을 새로 골라서 건너뛴 것은 일어나지 않는다.
 */
export class Cues {
  private last: number | null = null;

  constructor(private readonly list: readonly Cue[]) {}

  /** now는 이 시간표의 시각(초)이다. 볼 때가 아니면 null이다. */
  update(now: number | null): void {
    const before = this.last;
    this.last = now;
    if (now === null || before === null || now <= before || now - before > LEAP) return;
    for (const cue of this.list) if (cue.at > before && cue.at <= now) cue.run();
  }
}
