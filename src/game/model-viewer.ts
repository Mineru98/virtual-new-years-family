import { Vector3 } from 'three';
import type { Shot } from '../player/camera-rig';
import type { Input } from '../player/input';
import type { CarBody } from '../player/car-physics';
import type { WorldApi } from '../world/api';
import type { SpotName } from '../world/layout';

interface Hero {
  name: string;
  note: string;
  spot: SpotName;
  /** 바라보는 높이, 카메라까지의 거리(m), 처음 보는 각도(모델의 앞쪽 기준) */
  height: number;
  distance: number;
  angle: number;
}

const heroes: readonly Hero[] = [
  { name: '해안도로 자동차', note: '둘이 타는 작은 차', spot: 'car', height: 0.7, distance: 5.4, angle: 0.65 },
  { name: '해돋이 등대', note: '곶 끝에서 바다를 비추는 등대', spot: 'lighthouse', height: 8.4, distance: 31, angle: 0.5 },
  { name: '새해 종각', note: '서른세 번 울리는 새해 종', spot: 'bell', height: 2.3, distance: 11, angle: 0.55 },
  { name: '2027 조형물', note: '해변에 세운 새해 인사', spot: 'sculpture', height: 1.4, distance: 8, angle: 0.35 },
  { name: '떡국 푸드트럭', note: '김이 모락모락 나는 떡국 한 그릇', spot: 'foodtruck', height: 1.3, distance: 7.4, angle: 0.55 },
  { name: '둘이 타는 그네', note: '바다를 보며 흔들리는 그네', spot: 'swing', height: 1.2, distance: 6, angle: 0.6 },
  { name: '고깃배', note: '항구에 묶어 둔 새벽 배', spot: 'boatA', height: 1.4, distance: 11, angle: 0.8 },
];

/** 정성껏 만든 모델을 한 바퀴 돌며 가까이 감상한다. 화면을 끌면 직접 돌려 볼 수 있다. */
export class ModelViewer {
  readonly shot: Shot = { position: new Vector3(), target: new Vector3(), rigid: true, fov: 38 };
  onHero: (name: string, note: string, index: number, total: number) => void = () => {};
  private index = 0;
  private yaw = 0;
  private pitch = 0.18;
  private zoom = 1;
  private idle = 0;

  constructor(
    private readonly world: WorldApi,
    private readonly input: Input,
    private readonly car: CarBody,
    private readonly camera: { readonly aspect: number },
  ) {}

  start(index = 0): void {
    this.show(index);
  }

  next(step: 1 | -1): void {
    this.show((this.index + step + heroes.length) % heroes.length);
  }

  private show(index: number): void {
    this.index = index;
    const hero = heroes[index];
    this.yaw = (hero.spot === 'car' ? this.car.heading : this.world.headings[hero.spot]) + hero.angle;
    this.pitch = 0.16;
    this.zoom = 1;
    this.onHero(hero.name, hero.note, index, heroes.length);
  }

  update(dt: number): void {
    const { input } = this;
    const hero = heroes[this.index];
    if (input.look.lengthSq() > 0) this.idle = 0;
    this.idle += dt;
    this.yaw -= input.look.x * 0.006;
    this.pitch = Math.max(-0.1, Math.min(1.1, this.pitch + input.look.y * 0.004));
    this.zoom = Math.max(0.55, Math.min(1.7, this.zoom + input.wheel * 0.0008));
    input.look.set(0, 0);
    input.wheel = 0;
    // 손을 떼고 있으면 천천히 돈다.
    if (this.idle > 1.2) this.yaw += dt * 0.16;
    const at = hero.spot === 'car' ? this.car.position : this.world.spots[hero.spot];
    const { position, target } = this.shot;
    target.set(at.x, Math.max(0, at.y) + hero.height, at.z);
    const distance = hero.distance * this.zoom * (this.camera.aspect < 1 ? 1.55 : 1);
    const flat = Math.cos(this.pitch) * distance;
    position.set(target.x + Math.sin(this.yaw) * flat, target.y + Math.sin(this.pitch) * distance, target.z + Math.cos(this.yaw) * flat);
    position.y = Math.max(position.y, Math.max(0, this.world.terrain.heightAt(position.x, position.z)) + 0.45);
  }
}
