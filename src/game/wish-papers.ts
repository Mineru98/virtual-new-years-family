import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { Wish } from '../net/messages';
import { WISHES_KEPT } from '../net/validate';
import { paperOf } from '../ui/people';
import { paperSpots, type PaperSpot } from './wish-tree-model';

const HANDWRITING = "'Nanum Pen Script', 'Gowun Dodum', sans-serif";
/** 글씨를 모아 두는 그림. 소원지마다 한 칸을 쓰고, 맨 아래 줄에는 팻말을 쓴다. */
const COLUMNS = 4;
const ROWS = WISHES_KEPT / COLUMNS + 1;
const CELL = { width: 256, height: 200 };
/** 소원지의 폭과 길이(m) */
const PAPER = { width: 0.31, height: 0.242 };
/** 위에서 아래로 접히는 마디의 수 */
const FOLDS = 3;
const INK = '#2b2440';
/** 새로 건 소원지가 크게 흔들리는 시간(초) */
const FRESH = 3;

/**
 * 소원지마다 걸리는 자리. 두 사람이 같은 자리에 걸었으면 나중 것이 옆의 빈자리로 간다.
 * 모든 화면이 같은 소원을 같은 순서로 가지고 있으므로 걸린 자리도 같다.
 */
export function hangingAt(wishes: readonly Wish[]): (Wish | null)[] {
  const places: (Wish | null)[] = Array(WISHES_KEPT).fill(null);
  for (const wish of wishes) {
    if (!wish.text) continue;
    let slot = wish.slot;
    while (places[slot]) slot = (slot + 1) % WISHES_KEPT;
    places[slot] = wish;
  }
  return places;
}

/** 글을 칸의 폭에 맞춰 나눈다. 낱말 사이에서 나누고, 낱말이 너무 길면 글자 사이에서 나눈다. */
function wrap(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && fits(`${line} ${word}`)) line += ` ${word}`;
    else {
      if (line) lines.push(line);
      line = '';
      for (const letter of word) {
        if (line && !fits(line + letter)) {
          lines.push(line);
          line = '';
        }
        line += letter;
      }
    }
  }
  return line ? [...lines, line] : lines;
}

/** 소원나무에 걸린 소원지를 한 번에 그린다. 바람에 살랑이고, 뒷면에는 글씨가 없다. */
export class WishPapers {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly canvas = document.createElement('canvas');
  private readonly ink: CanvasTexture;
  private readonly positions: BufferAttribute;
  private places: (Wish | null)[] = [];
  private readonly shown: (string | null)[] = Array(WISHES_KEPT).fill(null);
  /** 자리마다 소원지를 건 뒤 지난 시간 */
  private readonly age = new Float32Array(WISHES_KEPT).fill(100);

  constructor(sign: PaperSpot) {
    this.canvas.width = COLUMNS * CELL.width;
    this.canvas.height = ROWS * CELL.height;
    this.ink = new CanvasTexture(this.canvas);
    this.ink.colorSpace = SRGBColorSpace;
    this.ink.anisotropy = 4;
    const across = 2;
    const sheet = across * (FOLDS + 1);
    const count = WISHES_KEPT * sheet * 2 + 4;
    this.positions = new BufferAttribute(new Float32Array(count * 3), 3);
    const normals = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const index: number[] = [];
    paperSpots.forEach(({ turn }, i) => {
      const u = (i % COLUMNS) / COLUMNS;
      const v = 1 - Math.floor(i / COLUMNS) / ROWS;
      for (const back of [0, 1]) {
        const start = (i * 2 + back) * sheet;
        for (let k = 0; k < sheet; k++) {
          const side = back ? -1 : 1;
          normals.set([Math.sin(turn) * side, 0, Math.cos(turn) * side], (start + k) * 3);
          // 뒷면은 칸의 아래쪽 귀퉁이 색만 쓴다. 그곳에는 글씨가 없다.
          uvs.set(back ? [u + 0.06 / COLUMNS, v - 0.95 / ROWS] : [u + (0.01 + 0.98 * (k % 2)) / COLUMNS, v - (0.01 + (0.98 * Math.floor(k / 2)) / FOLDS) / ROWS], (start + k) * 2);
        }
        for (let fold = 0; fold < FOLDS; fold++) {
          const a = start + fold * 2;
          index.push(...(back ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3]));
        }
      }
    });
    const last = count - 4;
    const [w, h] = [0.29, 0.105];
    [[-w, h], [w, h], [-w, -h], [w, -h]].forEach(([x, y], k) => {
      this.positions.setXYZ(last + k, sign.at.x + x, sign.at.y + y, sign.at.z + 0.018);
      normals.set([0, 0, 1], (last + k) * 3);
      uvs.set([(k % 2) * (2 / COLUMNS), (k < 2 ? 1 : 0) / ROWS], (last + k) * 2);
    });
    index.push(last, last + 2, last + 1, last + 1, last + 2, last + 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, new MeshStandardMaterial({ map: this.ink, emissiveMap: this.ink, emissive: '#fff0d8', roughness: 0.95 }));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.writeSign();
    this.show([], true);
  }

  /** 새로 걸리거나 떼어 낸 자리만 다시 쓴다. still이면 이미 걸려 있던 것처럼 가만히 둔다. */
  show(wishes: readonly Wish[], still: boolean): void {
    this.places = hangingAt(wishes);
    this.places.forEach((wish, i) => {
      const mark = wish && `${wish.at}:${wish.key}`;
      if (mark === this.shown[i]) return;
      this.shown[i] = mark;
      if (!wish) return;
      if (!still) this.age[i] = 0;
      const context = this.canvas.getContext('2d');
      if (!context) return;
      this.write(context, i, wish);
      // 다른 가족의 휴대폰에서는 손글씨 글꼴이 아직 없을 수 있으므로 받은 뒤에 다시 쓴다.
      void document.fonts.load(`40px ${HANDWRITING}`, wish.text + wish.name).then(() => {
        if (this.shown[i] === mark) this.write(context, i, wish);
      });
    });
    this.sway(0);
  }

  private write(context: CanvasRenderingContext2D, slot: number, { text, name, tint }: Wish): void {
    const x = (slot % COLUMNS) * CELL.width;
    const y = Math.floor(slot / COLUMNS) * CELL.height;
    const { width, height } = CELL;
    context.fillStyle = paperOf(tint);
    context.fillRect(x, y, width, height);
    // 한지의 결
    context.strokeStyle = 'rgb(255 255 255 / 0.35)';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let i = 0; i < 9; i++) {
      const [px, py] = [x + ((i * 97 + slot * 31) % width), y + ((i * 53 + slot * 17) % height)];
      context.moveTo(px, py);
      context.lineTo(Math.min(x + width, px + 22), Math.min(y + height, py + ((i % 3) - 1) * 9 + 5));
    }
    context.stroke();
    // 새끼줄에 묶은 붉은 끈
    context.fillStyle = '#b5342f';
    context.fillRect(x + width / 2 - 4, y, 8, 17);
    context.fillStyle = INK;
    context.textBaseline = 'middle';
    context.textAlign = 'center';
    let size = 64;
    let lines: string[];
    do {
      size -= 4;
      context.font = `${size}px ${HANDWRITING}`;
      lines = wrap(text, (line) => context.measureText(line).width <= width - 26);
    } while (lines.length * size * 0.98 > 124 && size > 24);
    lines.forEach((line, i) => context.fillText(line, x + width / 2, y + 84 + (i - (lines.length - 1) / 2) * size * 0.98));
    context.font = `27px ${HANDWRITING}`;
    context.textAlign = 'right';
    context.fillText(name, x + width - 14, y + height - 20, width - 80);
    this.ink.needsUpdate = true;
  }

  private writeSign(): void {
    const context = this.canvas.getContext('2d');
    if (!context) return;
    const y = (ROWS - 1) * CELL.height;
    const draw = () => {
      context.fillStyle = '#8a6440';
      context.fillRect(0, y, CELL.width * 2, CELL.height);
      context.fillStyle = '#fff3dc';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = `150px ${HANDWRITING}`;
      context.fillText('소원나무', CELL.width, y + CELL.height / 2, CELL.width * 2 - 40);
      this.ink.needsUpdate = true;
    };
    draw();
    void document.fonts.load(`150px ${HANDWRITING}`, '소원나무').then(draw);
  }

  /** 밤에는 전구의 빛을 받아 은은하게 밝다. */
  set glow(value: number) {
    this.mesh.material.emissiveIntensity = value;
  }

  update(dt: number, time: number): void {
    for (let i = 0; i < WISHES_KEPT; i++) this.age[i] += dt;
    this.sway(time);
  }

  private sway(time: number): void {
    paperSpots.forEach(({ at, turn }, i) => {
      const fresh = Math.max(0, 1 - this.age[i] / FRESH);
      const size = this.places[i] ? Math.min(1, this.age[i] * 4) : 0;
      const seed = i * 1.7;
      const breeze = Math.sin(time * 1.5 + seed) * 0.07 + Math.sin(time * 2.7 + seed * 2.3) * 0.04 + 0.05;
      const swing = breeze + fresh * fresh * Math.sin(this.age[i] * 9) * 0.6;
      const slant = Math.sin(seed * 5) * 0.1;
      const [ox, oz] = [Math.sin(turn), Math.cos(turn)];
      for (let row = 0; row <= FOLDS; row++) {
        const down = (row / FOLDS) * PAPER.height * size;
        // 아래로 갈수록 바람을 더 받는다.
        const lean = swing * (0.6 + 0.6 * (row / FOLDS));
        const out = Math.sin(lean) * down + 0.022;
        for (const side of [0, 1]) {
          const x = (side - 0.5) * PAPER.width * size;
          const px = at.x + ox * out + oz * x;
          const py = at.y - Math.cos(lean) * down + x * slant;
          const pz = at.z + oz * out - ox * x;
          for (const back of [0, 1]) this.positions.setXYZ((i * 2 + back) * (FOLDS + 1) * 2 + row * 2 + side, px - ox * back * 0.002, py, pz - oz * back * 0.002);
        }
      }
    });
    this.positions.needsUpdate = true;
  }

  /** 소원지의 가운데 */
  middle(slot: number, target: Vector3): Vector3 {
    return target.copy(paperSpots[slot].at).setY(paperSpots[slot].at.y - PAPER.height / 2);
  }
}
