import { Vector3 } from 'three';
import { letterReader, letterWriter } from '../ui/sheets';
import { flatDistance, type Activity, type Prompt, type Stage } from './activity';
import { areaAt } from './areas';
import { createGlow } from './props';

const REACH = 2.1;

/** 덕담 우체통. 편지를 써서 넣으면 가족 모두가 읽을 수 있다. 나중에 들어온 가족도 앞서 쓴 편지를 받는다. */
export class Letters implements Activity {
  private readonly glow = createGlow('#ffb65a', 1.8);
  private readonly prompt: Prompt;
  private readonly found: Prompt[];
  private unread: boolean;
  private draft = '';

  constructor(private readonly stage: Stage) {
    const { sync, world } = stage;
    const spot = world.spots.mailbox;
    this.glow.position.copy(spot).setY(spot.y + 0.95);
    world.group.add(this.glow);
    this.prompt = { label: '', at: spot.clone().setY(spot.y + 1.55), distance: 0, act: () => this.use() };
    this.found = [this.prompt];
    this.unread = sync.firstUnread >= 0;
    sync.events.on('letters', () => {
      this.unread = true;
      stage.sound.sparkle();
      const letter = sync.letters.at(-1);
      const place = areaAt(spot.x, spot.z);
      stage.say(`${letter ? `${letter.name} 님의` : '새'} 편지가 ${place ? `${place}의 ` : ''}덕담 우체통에 도착했어요.`);
    });
  }

  prompts(player: Vector3): Prompt[] {
    this.prompt.distance = flatDistance(player, this.stage.world.spots.mailbox);
    if (this.prompt.distance > REACH) return [];
    this.prompt.label = this.unread ? '도착한 편지 읽기' : this.stage.sync.letters.length > 0 ? '우체통 열어 보기' : '편지 쓰기';
    return this.found;
  }

  private use(): void {
    if (this.stage.sync.letters.length === 0) this.write();
    else this.read();
  }

  /** 읽지 않은 편지부터 펼친다. */
  read(): void {
    const { sync, me, sound } = this.stage;
    const { letters, firstUnread } = sync;
    me.playOnce('reach');
    sound.pop();
    this.stage.open((close) => {
      const done = () => {
        close();
        this.unread = sync.firstUnread >= 0;
      };
      return letterReader({
        letters,
        start: firstUnread >= 0 ? firstUnread : letters.length - 1,
        onShow: (letter) => sync.markRead(letter),
        onReply: () => {
          done();
          this.write();
        },
        onClose: done,
      });
    });
  }

  write(): void {
    this.stage.open((close) =>
      letterWriter(
        this.draft,
        (text) => {
          this.draft = '';
          close();
          this.stage.sync.writeLetter(text);
          this.stage.sound.pop();
          this.stage.say(this.stage.family.length > 0 ? '편지를 덕담 우체통에 넣었어요. 가족 모두가 읽을 수 있어요.' : '편지를 덕담 우체통에 넣었어요. 가족이 들어오면 읽을 수 있어요.');
        },
        (draft) => {
          this.draft = draft;
          close();
        },
      ),
    );
  }

  update(_dt: number, time: number): void {
    this.glow.material.opacity = this.unread ? 0.4 + 0.18 * Math.sin(time * 2.6) : 0;
    this.glow.visible = this.unread;
  }
}
