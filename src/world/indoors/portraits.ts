import { Color, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, Scene, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';
import { light } from '../light';
import { floorTexture, roomMaterials } from './material';
import { pictureAtlas } from './pictures';
import { furnish } from './plan';
import { portraits, type RoomKind, type RoomSite } from './site';

/**
 * 멀리서 유리 너머로 보이는 가게 안의 그림. 따로 그리지 않고, 들어가면 보이는 그 방을 앞에서 찍어서 만든다.
 * 그래서 벽의 색, 등, 가구가 안과 밖에서 늘 같다. 방 하나는 네 칸이다:
 * 0 안쪽 벽, 1 앞쪽 물건, 2 왼쪽 벽과 오른쪽 벽, 3 천장과 바닥. 셰이더(city-material.ts)가 상자의 안쪽 면으로 붙인다.
 */

export const PORTRAIT = { columns: 4, rows: Math.ceil(portraits.length / 4), layers: 4, width: 8, height: 3.1 } as const;
type V3 = readonly [number, number, number];

/** 앞쪽 물건과 안쪽 벽을 나누는 자리(m) */
const CUT = 2.6;
const DEPTH = 8.2;
/** 뒷벽에 승강기가 있는 로비의 깊이 */
const DEPTHS: Partial<Record<RoomKind, number>> = { hotel: 7.2, lobby: 5.4, atrium: 6 };

export function takePortraits(renderer: WebGLRenderer, tier: 0 | 1 | 2): Texture {
  const { columns, rows, width: w, height: h } = PORTRAIT;
  const [cw, ch] = tier === 2 ? [512, 128] : [256, 64];
  const target = new WebGLRenderTarget(cw * columns, ch * rows * PORTRAIT.layers, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: true });
  const scene = new Scene();
  const camera = new OrthographicCamera();
  const [night, before, clear, alpha] = [light.uNight.value, renderer.getRenderTarget(), renderer.getClearColor(new Color()), renderer.getClearAlpha()];
  const auto = renderer.autoClear;
  light.uNight.value = 1;
  renderer.autoClear = false;
  renderer.setClearColor('#000000', 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  portraits.forEach(([kind, tone], i) => {
    const door = { x: -w / 2 + 3.5 * (w / 6), w: w / 6 };
    const d = DEPTHS[kind] ?? DEPTH;
    const site: RoomSite = { id: 0, kind, name: '', x: 0, y: 0, z: 0, angle: 0, w, d, h, door, glass: true, windows: [], trim: '#000000', seed: tone + 3 };
    if (DEPTHS[kind]) {
      const cabin: RoomSite = { ...site, kind: 'cabin', x: kind === 'hotel' ? -w / 2 + 1.42 : 0, z: -d };
      site.lift = { cabin, stops: [{ site, label: '' }], at: 0, open: 0, rise: 0 };
    }
    const { solid, glass, floor } = furnish(site, true).build();
    const { solid: skin, glass: pane, uniforms } = roomMaterials(false);
    uniforms.uPicture.value = pictureAtlas();
    uniforms.uFloor.value = floorTexture(floor);
    uniforms.uRoomAt.value.set(0, 0, 0, h);
    uniforms.uRoomTurn.value.set(1, 0, w / 2, d);
    uniforms.uScreen.value = kind === 'karaoke' ? 1 : 0;
    uniforms.uParty.value = kind === 'karaoke' ? 0.35 : 0;
    const group = new Group();
    group.add(new Mesh(solid, skin));
    scene.add(group);
    const [column, row] = [i % columns, Math.floor(i / columns)];
    /** 한 칸의 [layer번째 줄, 가로로 from..to]에 (at)에서 (ahead)쪽을 바라본 모습을 그린다. */
    const shot = (layer: number, from: number, to: number, at: V3, ahead: V3, up: V3, half: readonly [number, number], near: number, far: number) => {
      Object.assign(camera, { left: -half[0], right: half[0], top: half[1], bottom: -half[1], near, far });
      camera.position.set(...at);
      camera.up.set(...up);
      camera.lookAt(at[0] + ahead[0], at[1] + ahead[1], at[2] + ahead[2]);
      camera.updateProjectionMatrix();
      const area = [(column + from) * cw, (row + layer * rows) * ch, (to - from) * cw, ch] as const;
      target.viewport.set(...area);
      target.scissor.set(...area);
      target.scissorTest = true;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    };
    const [front, side, flat]: [V3, V3, V3] = [[0, h / 2, 0], [0, h / 2, -d / 2], [0, 0, -d / 2]];
    shot(0, 0, 1, front, [0, 0, -1], [0, 1, 0], [w / 2, h / 2], CUT, d + 0.5);
    shot(1, 0, 1, front, [0, 0, -1], [0, 1, 0], [w / 2, h / 2], 0.14, CUT);
    shot(2, 0, 0.5, [-w / 2 + 1.2, side[1], side[2]], [-1, 0, 0], [0, 1, 0], [d / 2, h / 2], 0, 1.5);
    shot(2, 0.5, 1, [w / 2 - 1.2, side[1], side[2]], [1, 0, 0], [0, 1, 0], [d / 2, h / 2], 0, 1.5);
    shot(3, 0, 0.5, [0, 2.3, flat[2]], [0, 1, 0], [0, 0, 1], [w / 2, d / 2], 0, 1);
    shot(3, 0.5, 1, [0, 1.9, flat[2]], [0, -1, 0], [0, 0, -1], [w / 2, d / 2], 0, 2.1);
    group.removeFromParent();
    uniforms.uFloor.value.dispose();
    for (const thing of [solid, glass, skin, pane]) thing.dispose();
  });
  target.scissorTest = false;
  target.texture.generateMipmaps = true;
  // 밉맵은 그리기가 끝날 때 만들어진다.
  renderer.setRenderTarget(target);
  renderer.render(new Scene(), camera);
  renderer.setRenderTarget(before);
  renderer.setClearColor(clear, alpha);
  renderer.autoClear = auto;
  light.uNight.value = night;
  return target.texture;
}
