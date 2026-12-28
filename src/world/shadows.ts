import { DepthTexture, LessEqualCompare, LinearFilter, Matrix4, Mesh, MeshDepthMaterial, OrthographicCamera, UnsignedIntType, Vector3, WebGLRenderTarget, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { light } from './light';

/** 그림자 지도에 그리는 층 */
export const SHADOW_LAYER = 2;

/** 그림자를 만드는 영역의 폭과 높이, 앞뒤 길이(m). 해가 낮아서 좁은 영역으로도 긴 그림자가 모두 담긴다. */
const WIDTH = 30;
const HEIGHT = 16;
const DEPTH = 110;

/** 캐릭터와 자동차처럼 움직이는 물체의 햇빛 그림자 */
export class DynamicShadows {
  private readonly target: WebGLRenderTarget;
  private readonly camera = new OrthographicCamera(-WIDTH / 2, WIDTH / 2, HEIGHT / 2, -HEIGHT / 2, 0, DEPTH);
  private readonly material = new MeshDepthMaterial();
  private readonly bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  private readonly up = new Vector3(0, 1, 0);

  constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, size: number, layer: number) {
    const depth = new DepthTexture(size, size / 2, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size, size / 2, { depthTexture: depth, depthBuffer: true });
    this.camera.layers.set(layer);
    this.material.colorWrite = false;
    // 해가 뜨기 전에는 그림자를 그리지 않지만, 재질이 읽을 텍스처는 있어야 한다.
    renderer.initRenderTarget(this.target);
    light.uShadowMap.value = depth;
  }

  update(focus: Vector3): void {
    const strength = Math.max(light.uSun.value.r, light.uSun.value.g);
    light.uShadowOn.value = strength > 0.004 ? 1 : 0;
    if (light.uShadowOn.value === 0) return;
    const sun = light.uSunDir.value;
    const { camera, target, renderer } = this;
    // 텍셀 크기에 맞춰 움직여야 걸을 때 그림자의 가장자리가 떨리지 않는다.
    camera.position.copy(focus).addScaledVector(sun, DEPTH * 0.42);
    camera.position.y += 1;
    camera.up.copy(this.up);
    camera.lookAt(camera.position.x - sun.x, camera.position.y - sun.y, camera.position.z - sun.z);
    camera.updateMatrixWorld();
    light.uShadowMatrix.value.copy(this.bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

    const before = renderer.getRenderTarget();
    const { background, overrideMaterial } = this.scene;
    this.scene.overrideMaterial = this.material;
    this.scene.background = null;
    renderer.setRenderTarget(target);
    renderer.clear(false, true, false);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(before);
    this.scene.overrideMaterial = overrideMaterial;
    this.scene.background = background;
  }
}

/** 그림자 지도에 넣을 수 있는 물체인지 본다. 빛나는 점이나 반투명한 것은 넣지 않는다. */
export function castsShadow(object: Object3D): boolean {
  const mesh = object as Mesh;
  // 캐릭터는 그림자만 그리는 가벼운 모양을 따로 갖고 있다.
  if (!mesh.isMesh || mesh.userData.shadowless === true) return false;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return materials.every((m) => !m.transparent && m.depthWrite);
}
