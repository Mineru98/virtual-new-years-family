import { Vector3 } from 'three';
import { h } from '../ui/dom';
import { colorOf } from '../ui/people';
import type { Member } from './activity';
import type { EngineApi } from './host';
import { vehicleOf } from './seats';

/** 이름표가 또렷한 거리와 사라지는 거리(m) */
const CLEAR = 16;
const GONE = 70;
/** 이름표끼리 띄우는 간격(px) */
const GAP = 4;
/** 순서를 바꾸려면 이만큼(m) 더 가까워야 한다. 나란히 있는 두 사람의 이름표가 자리를 다투지 않게 한다. */
const STICKY = 0.6;

interface Tag {
  readonly element: HTMLElement;
  readonly name: HTMLElement;
  shown: string;
  width: number;
  height: number;
  /** 겹치지 않게 위로 올린 높이(px). 천천히 바뀐다. */
  lift: number;
  alpha: number;
  distance: number;
  x: number;
  y: number;
  visible: boolean;
}

/**
 * 머리 위의 이름표. 사람마다 요소 하나를 만들어 두고 매 프레임 자리만 옮긴다.
 * 같은 차에 탄 사람들은 한 장으로 묶고, 나와 같은 차에 탄 사람의 이름은 보여 주지 않는다.
 */
export class NameTags {
  private readonly tags = new Map<string, Tag>();
  private readonly order: Tag[] = [];
  private readonly at = new Vector3();

  constructor(
    private readonly layer: HTMLElement,
    private readonly engine: EngineApi,
  ) {}

  remove(id: string): void {
    const tag = this.tags.get(id);
    if (!tag) return;
    tag.element.remove();
    this.tags.delete(id);
    const at = this.order.indexOf(tag);
    if (at >= 0) this.order.splice(at, 1);
  }

  private create(id: string): Tag {
    const name = h('b');
    const element = h('span', { class: 'name-tag' }, h('i'), name);
    this.layer.append(element);
    const tag: Tag = { element, name, shown: '', width: 0, height: 0, lift: 0, alpha: 0, distance: 0, x: 0, y: 0, visible: false };
    this.tags.set(id, tag);
    this.order.push(tag);
    return tag;
  }

  update(dt: number, family: readonly Member[], place: number): void {
    const { camera } = this.engine;
    const mine = vehicleOf(place);
    for (const member of family) {
      const { player, avatar } = member;
      const tag = this.tags.get(member.id) ?? this.create(member.id);
      const vehicle = vehicleOf(player.place);
      let label = member.name;
      let hidden = vehicle >= 0 && vehicle === mine;
      if (vehicle >= 0 && !hidden) {
        // 차 밖에서는 맨 앞에 앉은 사람의 이름만 보여 주고 나머지는 숫자로 줄인다.
        let others = 0;
        for (const other of family) {
          if (other === member || vehicleOf(other.player.place) !== vehicle) continue;
          others++;
          if (other.player.place < player.place) hidden = true;
        }
        if (others > 0) label = `${label} 외 ${others}명`;
      }
      this.label(tag, label, member.peer.profile.tint);
      this.at.copy(player.position);
      this.at.y += vehicle >= 0 ? avatar.height + 0.35 : (player.place === 0 ? avatar.height : avatar.height * 0.82) + 0.24;
      tag.distance += (camera.position.distanceTo(this.at) - tag.distance) * (tag.visible ? 1 - Math.exp(-8 * dt) : 1);
      const screen = hidden || tag.distance > GONE ? null : this.engine.project(this.at, -40);
      tag.visible = screen !== null;
      if (!screen) continue;
      tag.x = screen.x;
      tag.y = screen.y;
    }
    this.sort();
    this.stack(dt);
  }

  private label(tag: Tag, text: string, tint: number): void {
    const key = `${text}${tint}`;
    if (key === tag.shown) return;
    tag.shown = key;
    tag.name.textContent = text;
    tag.element.style.setProperty('--tint', colorOf(tint));
    tag.width = tag.element.offsetWidth;
    tag.height = tag.element.offsetHeight;
  }

  /** 가까운 사람부터 늘어놓는다. 거의 같은 거리이면 먼저 있던 순서를 지킨다. */
  private sort(): void {
    const { order } = this;
    for (let i = 1; i < order.length; i++) {
      for (let k = i; k > 0 && order[k].distance < order[k - 1].distance - STICKY; k--) {
        const near = order[k];
        order[k] = order[k - 1];
        order[k - 1] = near;
      }
    }
  }

  /** 가까운 사람의 이름표는 제자리에 두고, 뒤에 있는 사람의 것을 위로 올려서 겹치지 않게 한다. */
  private stack(dt: number): void {
    const { order } = this;
    const ease = 1 - Math.exp(-10 * dt);
    for (let i = 0; i < order.length; i++) {
      const tag = order[i];
      if (!tag.visible) {
        if (tag.alpha !== 0) tag.element.style.opacity = '0';
        tag.alpha = 0;
        tag.lift = 0;
        continue;
      }
      const scale = Math.max(0.78, Math.min(1, 1.12 - tag.distance / 60));
      let level = tag.y;
      for (let pass = 0; pass < i; pass++) {
        let moved = false;
        for (let k = 0; k < i; k++) {
          const other = order[k];
          if (!other.visible) continue;
          const wide = (tag.width + other.width) / 2 + GAP;
          const tall = (tag.height + other.height) / 2 + GAP;
          const theirs = other.y - other.lift;
          if (Math.abs(tag.x - other.x) >= wide || Math.abs(level - theirs) >= tall) continue;
          level = theirs - tall;
          moved = true;
        }
        if (!moved) break;
      }
      tag.lift += (tag.y - level - tag.lift) * ease;
      const alpha = Math.round(Math.max(0, Math.min(1, (GONE - tag.distance) / (GONE - CLEAR))) * 20) / 20;
      if (alpha !== tag.alpha) tag.element.style.opacity = String(alpha);
      tag.alpha = alpha;
      tag.element.style.transform = `translate(${tag.x.toFixed(1)}px, ${(tag.y - tag.lift).toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
    }
  }

  /** 화면에서 누른 자리에 있는 사람을 찾는다. */
  pick(x: number, y: number, family: readonly Member[]): Member | null {
    let best: Member | null = null;
    let least = Infinity;
    for (const member of family) {
      const { player, avatar } = member;
      const feet = this.engine.project(this.at.copy(player.position), -60);
      if (!feet) continue;
      const footX = feet.x;
      const footY = feet.y;
      const head = this.engine.project(this.at.setY(this.at.y + avatar.height), -60);
      if (!head) continue;
      const tall = Math.max(44, footY - head.y);
      const middle = (footY + head.y) / 2;
      if (Math.abs(x - (footX + head.x) / 2) > Math.max(26, tall * 0.36) || Math.abs(y - middle) > tall / 2 + 12) continue;
      const distance = this.engine.camera.position.distanceTo(player.position);
      if (distance >= least) continue;
      least = distance;
      best = member;
    }
    return best;
  }
}
