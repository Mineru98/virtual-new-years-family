import { Vector3 } from 'three';
import type { CarBody } from '../player/car-physics';
import type { Shot } from '../player/camera-rig';
import type { Input } from '../player/input';
import type { WorldApi } from '../world/api';
import { map, type SpotName } from '../world/layout';
import { currentMap } from '../world/map-choice';

interface Hero {
  name: string;
  note: string;
  /** 모델이 놓인 자리. 0과 1은 차의 번호이고, 좌표를 직접 적으면 바다(0 m)에서 잰 높이이다. */
  at: SpotName | 0 | 1 | readonly [x: number, y: number, z: number];
  /** 바라보는 높이, 카메라까지의 거리(m), 처음 보는 각도(모델의 앞쪽 기준) */
  height: number;
  distance: number;
  angle: number;
}

const bus: Hero = { name: '가족 해돋이 버스', note: '여덟 식구가 함께 타는 버스', at: 0, height: 1.1, distance: 8.6, angle: 0.62 };
const car: Hero = { name: '해안도로 오픈카', note: '바람을 맞으며 달리는 작은 차', at: 1, height: 0.7, distance: 5.4, angle: 0.65 };
const shared: readonly Hero[] = [
  { name: '새해 종각', note: '서른세 번 울리는 새해 종', at: 'bell', height: 2.3, distance: 11, angle: 0.55 },
  { name: '2027 조형물', note: '바닷가에 세운 새해 인사', at: 'sculpture', height: 1.4, distance: 8, angle: 0.35 },
  { name: '떡국 푸드트럭', note: '김이 모락모락 나는 떡국 한 그릇', at: 'foodtruck', height: 1.3, distance: 7.4, angle: 0.55 },
  { name: '흔들그네', note: '바다를 보며 흔들리는 그네', at: 'swing', height: 1.2, distance: 6, angle: 0.6 },
  { name: '등대', note: '밤바다를 비추는 등대', at: 'lighthouse', height: 8.4, distance: 31, angle: 0.5 },
  { name: '고깃배', note: '항구에 묶어 둔 새벽 배', at: 'boatA', height: 1.4, distance: 11, angle: 0.8 },
];

function heroesOf(): readonly Hero[] {
  const { bridge } = map;
  if (currentMap() !== 'gwangalli' || !bridge) return [bus, car, ...shared];
  const [north] = bridge.towers;
  return [
    { name: '광안의 다리', note: '바다를 건너는 하얀 현수교', at: [bridge.x, 0, 0], height: 22, distance: 330, angle: -1.2 },
    { name: '다리의 주탑', note: '케이블을 떠받치는 높이 62 m의 탑', at: [bridge.x, 0, north], height: 33, distance: 78, angle: -1.1 },
    bus,
    car,
    ...shared,
  ];
}

/** 정성껏 만든 모델을 한 바퀴 돌며 가까이 감상한다. 화면을 끌면 직접 돌려 볼 수 있다. */
export class ModelViewer {
  readonly shot: Shot = { position: new Vector3(), target: new Vector3(), rigid: true, fov: 38 };
  onHero: (name: string, note: string, index: number, total: number) => void = () => {};
  private readonly heroes = heroesOf();
  private index = 0;
  private yaw = 0;
  private pitch = 0.18;
  private zoom = 1;
  private idle = 0;

  constructor(
    private readonly world: WorldApi,
    private readonly input: Input,
    private readonly cars: readonly CarBody[],
    private readonly camera: { readonly aspect: number },
  ) {}

  start(index = 0): void {
    this.show(index);
  }

  next(step: 1 | -1): void {
    this.show((this.index + step + this.heroes.length) % this.heroes.length);
  }

  private show(index: number): void {
    this.index = index;
    const { at, angle, name, note } = this.heroes[index];
    this.yaw = (typeof at === 'number' ? this.cars[at].heading : typeof at === 'string' ? this.world.headings[at] : 0) + angle;
    this.pitch = 0.16;
    this.zoom = 1;
    this.onHero(name, note, index, this.heroes.length);
  }

  update(dt: number): void {
    const { input } = this;
    const { at, height, distance: away } = this.heroes[this.index];
    if (input.look.lengthSq() > 0) this.idle = 0;
    this.idle += dt;
    this.yaw -= input.look.x * 0.006;
    this.pitch = Math.max(-0.1, Math.min(1.1, this.pitch + input.look.y * 0.004));
    this.zoom = Math.max(0.55, Math.min(1.7, this.zoom + input.wheel * 0.0008));
    input.look.set(0, 0);
    input.wheel = 0;
    // 손을 떼고 있으면 천천히 돈다. 큰 것은 더 천천히 돈다.
    if (this.idle > 1.2) this.yaw += (dt * 0.16) / Math.max(1, away / 40);
    const { position, target } = this.shot;
    if (typeof at === 'number') target.copy(this.cars[at].position);
    else if (typeof at === 'string') target.copy(this.world.spots[at]);
    else target.set(...at);
    target.y = Math.max(0, target.y) + height;
    const distance = away * this.zoom * (this.camera.aspect < 1 ? 1.55 : 1);
    const flat = Math.cos(this.pitch) * distance;
    position.set(target.x + Math.sin(this.yaw) * flat, target.y + Math.sin(this.pitch) * distance, target.z + Math.cos(this.yaw) * flat);
    position.y = Math.max(position.y, Math.max(0, this.world.terrain.heightAt(position.x, position.z)) + 0.45);
  }
}
