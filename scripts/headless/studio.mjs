/** 월드 없이 하늘빛과 평평한 땅만 있는 사진관. 캐릭터처럼 월드의 빛으로 비추는 모델을 빨리 확인할 때 쓴다. */
import { DataTexture, FloatType, LinearFilter, Mesh, PlaneGeometry, RepeatWrapping, RGBAFormat, ShaderMaterial, SphereGeometry, BackSide } from 'three';

export async function createStudio(env, load, tier) {
  const { Engine } = await load('/src/core/engine.ts');
  const { Assets } = await load('/src/core/assets.ts');
  const { qualityFor } = await load('/src/core/quality.ts');
  const { light, panoChunk, litChunk, shadowChunk, outputChunk } = await load('/src/world/light.ts');
  const { Atmosphere } = await load('/src/world/atmosphere.ts');
  const { lightStandard } = await load('/src/world/materials.ts');
  const { DynamicShadows, castsShadow } = await load('/src/world/shadows.ts');
  const quality = qualityFor(tier, 1);
  const engine = new Engine(env.stage, quality);
  const { renderer, scene, camera } = engine;
  const assets = new Assets(renderer);
  await assets.init();

  const flat = (...rgba) => {
    const texture = new DataTexture(new Float32Array([...rgba, ...rgba, ...rgba, ...rgba]), 2, 2, RGBAFormat, FloatType);
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
  light.uLand.value = flat(0, 0, 0, 1);
  light.uExtra.value = flat(0, 0, 0, 1);
  const { loadNoise } = await load('/src/world/textures.ts').catch(() => ({}));
  try {
    light.uNoise.value = await loadNoise(assets);
  } catch {
    light.uNoise.value = flat(0.5, 0.5, 0.5, 0.5);
  }
  light.uNoise.value.wrapS = light.uNoise.value.wrapT = RepeatWrapping;
  const clock = new Atmosphere(renderer, await assets.buffer('world/atmosphere.bin'), quality.sky);

  const sky = new Mesh(new SphereGeometry(900, 48, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms: light,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; ${panoChunk} void main() { gl_FragColor = vec4(skyAt(normalize(vec3(vDir.x, max(vDir.y, 0.004), vDir.z)), 0.0), 1.0); ${outputChunk} }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  const sand = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: light, defines: quality.shadow > 0 ? { USE_DYNAMIC_SHADOW: '' } : {},
    vertexShader: 'varying vec3 vAt; void main() { vAt = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0); }',
    fragmentShader: `varying vec3 vAt; uniform float uSunAngle; ${panoChunk} ${litChunk} ${shadowChunk}
    void main() { vec3 N = vec3(0.0, 1.0, 0.0); vec3 c = vec3(0.46, 0.40, 0.32) * (ambient(N) + uSun * max(dot(N, uSunDir), 0.0) * dynamicShadow(vAt, N));
      float far = smoothstep(20.0, 160.0, length(vAt - cameraPosition)); vec3 d = normalize(vAt - cameraPosition); c = mix(c, skyAt(normalize(vec3(d.x, 0.02, d.z)), 3.0), far); gl_FragColor = vec4(c, 1.0); ${outputChunk} }`,
  }));
  scene.add(sky, sand);
  const shadows = quality.shadow > 0 ? new DynamicShadows(renderer, scene, quality.shadow, 2) : null;

  return {
    engine, renderer, scene, camera, assets, light,
    /** 새로 놓은 모델의 재질을 월드의 빛에 맞춘다. world.ts가 하는 일과 같다. */
    dress() {
      scene.traverse((node) => {
        if (!node.isMesh || node === sky || node === sand) return;
        for (const material of [node.material].flat()) lightStandard(material, shadows !== null);
        if (node.layers.isEnabled(1) && castsShadow(node)) node.layers.enable(2);
      });
    },
    setClock(value) {
      clock.snap(value);
      sky.position.set(0, 0, 0);
    },
    render() {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      shadows?.update(camera.position.clone().setComponent(0, 0).setY(0));
      renderer.info.reset();
      renderer.render(scene, camera);
    },
    stats: () => ({ 호출: renderer.info.render.calls, 삼각형: renderer.info.render.triangles }),
  };
}
