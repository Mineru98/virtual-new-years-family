import type { GestureKind } from '../net/messages';
import { h, icon } from './dom';
import { decorate, type PhotoCaption } from './photo-frame';

export type PhotoPose = GestureKind;

const poses: [PhotoPose, string][] = [
  ['heart', '하트'],
  ['wave', '손 흔들기'],
  ['cheer', '만세'],
  ['point', '저기 봐'],
  ['dance', '춤'],
];

export interface PhotoActions {
  onPose: (pose: PhotoPose) => void;
  onShoot: () => void;
  /** 가족을 모두 불러 모아 함께 찍는다. 사진 화면을 닫은 다음에 부른다. */
  onGather?: () => void;
  onClose: () => void;
}

/** 사진을 찍는 화면. 찍은 사진은 공유하거나 저장할 수 있다. */
export class PhotoView {
  readonly element: HTMLElement;
  /** 사진에 담기는 범위 */
  readonly frame = h('div', { class: 'frame', attrs: { 'aria-hidden': 'true' } });
  readonly shutter: HTMLButtonElement;
  private readonly flash = h('div', { class: 'flash', attrs: { 'aria-hidden': 'true' } });

  constructor(actions: PhotoActions) {
    this.shutter = h('button', { type: 'button', class: 'shutter', onclick: actions.onShoot, attrs: { 'aria-label': '사진 찍기' } });
    this.element = h(
      'div',
      {
        class: 'photo',
        tabIndex: -1,
        onkeydown: ({ key }) => {
          if (key === 'Escape') actions.onClose();
        },
      },
      h('button', { type: 'button', class: 'round leave', onclick: actions.onClose, attrs: { 'aria-label': '돌아가기' } }, icon('back')),
      this.frame,
      h(
        'div',
        { class: 'photo-bar' },
        h('div', { class: 'poses', attrs: { role: 'group', 'aria-label': '포즈' } }, actions.onGather && h('button', { type: 'button', class: 'chip gather', onclick: () => {
          actions.onClose();
          actions.onGather?.();
        } }, icon('family'), '모두 모이기'), ...poses.map(([pose, label]) => h('button', { type: 'button', class: 'chip', onclick: () => actions.onPose(pose) }, label))),
        this.shutter,
      ),
      this.flash,
    );
  }

  blink(): void {
    this.flash.classList.remove('on');
    // 같은 애니메이션을 다시 시작하려면 스타일을 한 번 계산해야 한다.
    void this.flash.offsetWidth;
    this.flash.classList.add('on');
  }
}

/** 찍은 사진을 보여 준다. 새해 액자를 씌우거나 벗긴 모습 그대로 저장하고 공유한다. */
export function photoResult(image: Blob, caption: PhotoCaption, onClose: () => void): HTMLElement {
  const picture = h('img', { alt: '새해에 가족과 함께 찍은 사진' });
  const made = new Map<boolean, Promise<Blob>>([[false, Promise.resolve(image)]]);
  let url = '';
  let framed = true;
  let current: Blob = image;
  const show = async () => {
    const wanted = framed;
    let blob = made.get(wanted);
    if (!blob) made.set(wanted, (blob = decorate(image, caption).catch(() => image)));
    const ready = await blob;
    if (wanted !== framed) return;
    current = ready;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(ready);
    picture.src = url;
  };
  const close = () => {
    URL.revokeObjectURL(url);
    onClose();
  };
  const save = async () => {
    const file = new File([current], `family-2027-${Date.now()}.jpg`, { type: current.type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch {
        // 공유 창을 닫은 경우에는 사진을 그대로 보여 준다.
      }
      return;
    }
    h('a', { href: url, download: file.name }).click();
  };
  const toggle = h('input', {
    type: 'checkbox',
    checked: true,
    onchange: () => {
      framed = toggle.checked;
      void show();
    },
  });
  void show();
  return h(
    'div',
    {
      class: 'photo-result',
      onkeydown: ({ key }) => {
        if (key === 'Escape') close();
      },
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': '찍은 사진' },
    },
    picture,
    h('label', { class: 'check light' }, toggle, h('span', {}, '새해 액자')),
    h(
      'div',
      { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'primary', onclick: () => void save() }, '사진 저장하기'),
      h('button', { type: 'button', class: 'round', onclick: close, attrs: { 'aria-label': '닫기' } }, icon('close')),
    ),
  );
}
