/**
 * 사람마다 하나씩 필요한 물건(그릇, 연, 막대)을 모아 두는 선반. 처음 필요할 때 만들고, 쓰던 사람이 내려놓거나 나가면 다음 사람이 이어서 쓴다.
 * put은 물건을 치우는 일이다(화면에서 감추기).
 */
export class Shelf<T> {
  private readonly used = new Map<string, T>();
  private readonly spare: T[] = [];

  constructor(
    private readonly make: (index: number) => T,
    private readonly put: (thing: T) => void,
  ) {}

  /** 지금 쓰고 있는 물건들 */
  get taken(): ReadonlyMap<string, T> {
    return this.used;
  }

  peek(id: string): T | undefined {
    return this.used.get(id);
  }

  /** 그 사람의 물건. 처음이면 fresh를 불러 준비한다. */
  take(id: string, fresh?: (thing: T) => void): T {
    let thing = this.used.get(id);
    if (thing === undefined) {
      thing = this.spare.pop() ?? this.make(this.used.size + this.spare.length);
      this.used.set(id, thing);
      fresh?.(thing);
    }
    return thing;
  }

  release(id: string): void {
    const thing = this.used.get(id);
    if (thing === undefined) return;
    this.used.delete(id);
    this.put(thing);
    this.spare.push(thing);
  }
}
