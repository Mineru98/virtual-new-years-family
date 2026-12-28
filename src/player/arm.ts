import { Quaternion, Vector3, type Object3D } from 'three';

const shoulder = new Vector3();
const elbow = new Vector3();
const hand = new Vector3();
const goal = new Vector3();
const bend = new Vector3();
const dir = new Vector3();
const from = new Vector3();
const to = new Vector3();
const turn = new Quaternion();
const parent = new Quaternion();
const world = new Quaternion();

/** object를 월드 기준으로 turn만큼 돌린다. weight가 1보다 작으면 원래 자세와 섞는다. */
function rotateWorld(object: Object3D, delta: Quaternion, weight: number): void {
  object.parent?.getWorldQuaternion(parent);
  object.getWorldQuaternion(world).premultiply(delta);
  world.premultiply(parent.invert());
  object.quaternion.slerp(world, weight);
  object.updateWorldMatrix(false, true);
}

/**
 * 손이 월드 좌표 target에 닿도록 위팔과 아래팔을 굽힌다. pole은 팔꿈치가 향하는 쪽이다.
 * 팔보다 멀면 그 방향으로 팔을 뻗는다.
 */
export function reachWith(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, pole: Vector3, weight: number): void {
  upper.updateWorldMatrix(true, true);
  shoulder.setFromMatrixPosition(upper.matrixWorld);
  elbow.setFromMatrixPosition(lower.matrixWorld);
  hand.setFromMatrixPosition(end.matrixWorld);
  const a = shoulder.distanceTo(elbow);
  const b = elbow.distanceTo(hand);
  dir.subVectors(target, shoulder);
  const distance = Math.max(Math.abs(a - b) + 0.01, Math.min(a + b - 0.004, dir.length()));
  dir.normalize();
  goal.copy(shoulder).addScaledVector(dir, distance);
  const cos = Math.max(-1, Math.min(1, (a * a + distance * distance - b * b) / (2 * a * distance)));
  bend.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, -1, 0);
  bend.normalize();
  // 팔꿈치가 있어야 할 자리
  to.copy(dir).multiplyScalar(cos * a).addScaledVector(bend, Math.sqrt(1 - cos * cos) * a).normalize();
  from.subVectors(elbow, shoulder).normalize();
  rotateWorld(upper, turn.setFromUnitVectors(from, to), weight);

  elbow.setFromMatrixPosition(lower.matrixWorld);
  hand.setFromMatrixPosition(end.matrixWorld);
  from.subVectors(hand, elbow).normalize();
  to.subVectors(goal, elbow).normalize();
  rotateWorld(lower, turn.setFromUnitVectors(from, to), weight);
}
