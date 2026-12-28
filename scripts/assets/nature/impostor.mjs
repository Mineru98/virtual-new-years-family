/**
 * 먼 소나무용 그림. 네 그루를 여덟 방향에서 정사영으로 찍어 public/textures/pine-far.webp(알베도 × AO, 알파)와 pine-far-normal.webp(물체 좌표 법선)를 만든다.
 * 열 k는 카메라가 (sin θ, 0, cos θ) 쪽에 있을 때이다(θ = k × 45°). 행은 PINES의 순서이다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { createEnv, root } from '../../headless/env.mjs';
import { bleed } from './atlas.mjs';
import { impostorLayout } from './layout.mjs';
import { clamp, toSRGB } from './noise.mjs';

export async function renderImpostors(file, dir) {
  const { columns, cell, rows } = impostorLayout, S = 6, big = cell * S;
  const env = await createEnv({ width: 64, height: 64 });
  const T = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const renderer = new T.WebGLRenderer({ canvas: env.stage, context: env.gl });
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`file://${path.resolve(root, file)}`);
  const leaf = await sharp(path.join(dir, 'leaf.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const atlas = new T.DataTexture(new Uint8Array(leaf.data), leaf.info.width, leaf.info.height, T.RGBAFormat);
  Object.assign(atlas, { colorSpace: T.SRGBColorSpace, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, needsUpdate: true });
  const material = (isLeaf, normal) => new T.ShaderMaterial({
    side: isLeaf ? T.DoubleSide : T.FrontSide, uniforms: { atlas: { value: atlas } },
    vertexShader: 'attribute vec4 color; varying vec4 c; varying vec2 t; varying vec3 n; void main(){ c = color; t = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D atlas; varying vec4 c; varying vec2 t; varying vec3 n; void main(){ vec3 a = c.rgb * c.rgb; ${isLeaf ? 'vec4 l = texture2D(atlas, t); if (l.a < 0.4) discard; a *= l.rgb;' : ''} gl_FragColor = vec4(${normal ? 'normalize(n) * 0.5 + 0.5' : 'sqrt(a * c.a)'}, 1.0); }`,
  });
  const target = new T.WebGLRenderTarget(big, big, { samples: 0 });
  const width = columns * cell, height = rows.length * cell;
  const color = Buffer.alloc(width * height * 4), normals = Buffer.alloc(width * height * 4);
  const pixels = [new Uint8Array(big * big * 4), new Uint8Array(big * big * 4)];
  for (const [row, { name, size }] of rows.entries()) {
    const scene = new T.Scene(), tree = gltf.scene.getObjectByName(name);
    scene.add(tree);
    for (let k = 0; k < columns; k++) {
      const a = (k / columns) * Math.PI * 2, y = size * (0.5 - impostorLayout.sink);
      const camera = new T.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, 100);
      camera.position.set(Math.sin(a) * 40, y, Math.cos(a) * 40); camera.lookAt(0, y, 0);
      for (const pass of [0, 1]) {
        tree.traverse((m) => { if (m.isMesh) m.material = material((m.userData.kind ??= m.material.name) === 'leaf', pass === 1); });
        renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, big, big, pixels[pass]);
      }
      for (let py = 0; py < cell; py++) for (let px = 0; px < cell; px++) {
        const c = [0, 0, 0], n = [0, 0, 0]; let cover = 0;
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
          const s = ((big - 1 - (py * S + j)) * big + px * S + i) * 4;
          if (!pixels[0][s + 3]) continue;
          cover++;
          for (let q = 0; q < 3; q++) { c[q] += (pixels[0][s + q] / 255) ** 2; n[q] += pixels[1][s + q] / 127.5 - 1; }
        }
        const d = ((row * cell + py) * width + k * cell + px) * 4, l = Math.hypot(...n) || 1, alpha = Math.round((cover / S / S) * 255);
        for (let q = 0; q < 3; q++) { color[d + q] = Math.round(clamp(toSRGB(c[q] / (cover || 1))) * 255); normals[d + q] = Math.round((n[q] / l * 0.5 + 0.5) * 255); }
        color[d + 3] = normals[d + 3] = alpha;
      }
    }
  }
  const cells = rows.flatMap((_, r) => Array.from({ length: columns }, (_, k) => [k * cell, r * cell, cell, cell]));
  bleed(color, width, height, cells); bleed(normals, width, height, cells);
  const raw = { raw: { width, height, channels: 4 } };
  const a = await sharp(color, raw).webp({ quality: 86, alphaQuality: 92, exact: true, effort: 6, smartSubsample: true }).toFile(path.join(dir, 'pine-far.webp'));
  const b = await sharp(normals, raw).removeAlpha().webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(path.join(dir, 'pine-far-normal.webp'));
  console.log(`pine-far: ${width}×${height}, 색 ${(a.size / 1024).toFixed(0)} KB, 법선 ${(b.size / 1024).toFixed(0)} KB`);
}
