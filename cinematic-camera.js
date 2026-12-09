import * as THREE from 'three';

export const CAMERA_KEEP_OUT_MARGIN_PERCENT = 30;
export const CAMERA_MIN_DISTANCE_TO_GIANT_HEADS = 15;
export const CAMERA_MIN_HEIGHT_ABOVE_GROUND = 2;
export const CAMERA_WALL_MARGIN = 3;
export const CAMERA_FOV_DEGREES = 45;

export function createSafeCamera({ getSolids, getTerrain, getGiants, getActors = () => [] }) {
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  const candidate = new THREE.Vector3();
  const sample = new THREE.Vector3();
  const resolved = new THREE.Vector3();
  const planOffset = new THREE.Vector3();
  const boxHit = new THREE.Vector3();
  const boxCenter = new THREE.Vector3();
  const boxDirection = new THREE.Vector3();
  const volumeRay = new THREE.Ray();
  const actorCache = new WeakMap();
  const transform = new THREE.Matrix4();
  const plan = { key: null, offset: new THREE.Vector3(), samples: [], corrected: 0, elapsed: 0 };
  const stats = { frames: 0, corrections: 0, plans: 0, giantViolations: 0 };
  const rendered = object => {
    for (let parent = object; parent; parent = parent.parent) if (!parent.visible) return false;
    return true;
  };

  function solve(position, target, previous, includeSweep = true) {
    const giants = getGiants().filter(giant => giant?.state.group.visible);
    const dynamicMeshes = new Set(giants.flatMap(giant => giant.state.meshes));
    const volumes = giants.map(giant => giant.cameraVolume().keepOut.clone());
    for (const actor of getActors()) {
      actor.model.traverse(object => { if (object.isMesh) dynamicMeshes.add(object); });
      if (!actor.group.visible) continue;
      let cached = actorCache.get(actor);
      actor.group.updateWorldMatrix(true, true);
      const now = performance.now() * 0.001;
      if (!cached || now - cached.time > 0.25) {
        cached = { box: new THREE.Box3().setFromObject(actor.model, true).expandByScalar(2),
          inverse: actor.group.matrixWorld.clone().invert(), time: now };
        actorCache.set(actor, cached);
      }
      transform.multiplyMatrices(actor.group.matrixWorld, cached.inverse);
      volumes.push(cached.box.clone().applyMatrix4(transform));
    }
    const solids = getSolids().filter(object => !dynamicMeshes.has(object) && rendered(object));
    const terrain = getTerrain().filter(rendered);
    for (let pass = 0; pass < 3; pass++) {
      for (const giant of getGiants()) if (giant?.state.group.visible) giant.protectCamera(position);
      direction.subVectors(position, target);
      const length = direction.length();
      if (length > CAMERA_WALL_MARGIN) {
        ray.set(target, direction.multiplyScalar(1 / length));
        ray.far = length;
        const hit = ray.intersectObjects(solids, false).find(contact => contact.face &&
          normal.copy(contact.face.normal).transformDirection(contact.object.matrixWorld).dot(direction) < -0.02);
        if (hit && hit.distance > CAMERA_WALL_MARGIN) position.copy(target).addScaledVector(direction, hit.distance - CAMERA_WALL_MARGIN);
      }
      for (const box of volumes) {
        if (box.containsPoint(position)) {
          box.getCenter(boxCenter);
          boxDirection.subVectors(position, boxCenter);
          if (boxDirection.lengthSq() < 0.001) boxDirection.set(0, 0, 1);
          volumeRay.set(boxCenter, boxDirection.normalize());
          if (volumeRay.intersectBox(box, boxHit)) position.copy(boxHit).addScaledVector(boxDirection, CAMERA_WALL_MARGIN);
        }
        if (!box.containsPoint(target)) {
          boxDirection.subVectors(position, target);
          const distance = boxDirection.length();
          if (distance > 0.001) {
            volumeRay.set(target, boxDirection.multiplyScalar(1 / distance));
            if (volumeRay.intersectBox(box, boxHit) && boxHit.distanceTo(target) < distance)
              position.copy(target).addScaledVector(boxDirection, Math.max(0, boxHit.distanceTo(target) - CAMERA_WALL_MARGIN));
          }
        }
      }
      origin.set(position.x, Math.max(position.y, target.y) + 5000, position.z);
      ray.set(origin, down);
      ray.far = 15000;
      const ground = ray.intersectObjects(terrain, false).find(contact => contact.face &&
        normal.copy(contact.face.normal).transformDirection(contact.object.matrixWorld).y > 0.4);
      if (ground) position.y = Math.max(position.y, ground.point.y + CAMERA_MIN_HEIGHT_ABOVE_GROUND);
      if (includeSweep && previous) {
        direction.subVectors(position, previous);
        const distance = direction.length();
        if (distance > 0.001) {
          ray.set(previous, direction.multiplyScalar(1 / distance));
          ray.far = distance + CAMERA_WALL_MARGIN;
          const hit = ray.intersectObjects(solids, false).find(contact => contact.face &&
            normal.copy(contact.face.normal).transformDirection(contact.object.matrixWorld).dot(direction) < -0.02);
          if (hit) {
            normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
            position.copy(hit.point).addScaledVector(normal, CAMERA_WALL_MARGIN);
          }
        }
      }
    }
    for (const giant of getGiants()) if (giant?.state.group.visible) giant.protectCamera(position);
    return position;
  }

  function preflight(key, from, to, target) {
    plan.key = key;
    plan.offset.set(0, 0, 0);
    plan.samples.length = 0;
    plan.corrected = 0;
    plan.elapsed = 0;
    for (let index = 0; index < 20; index++) {
      sample.lerpVectors(from, to, index / 19);
      resolved.copy(sample);
      solve(resolved, target, null, false);
      plan.samples.push(resolved.clone());
      if (resolved.distanceToSquared(sample) > 0.01) {
        plan.corrected++;
        planOffset.subVectors(resolved, sample);
        if (planOffset.lengthSq() > plan.offset.lengthSq()) plan.offset.copy(planOffset);
      }
    }
    stats.plans++;
  }

  function update(position, target, previous, delta, key) {
    if (key !== plan.key) preflight(key, previous, position, target);
    candidate.copy(position);
    plan.elapsed += Math.min(delta, 0.05);
    if (plan.elapsed < 0.8 && plan.samples.length === 20) {
      const progress = THREE.MathUtils.smootherstep(plan.elapsed / 0.8, 0, 1) * 19;
      const index = Math.min(18, Math.floor(progress));
      candidate.lerpVectors(plan.samples[index], plan.samples[index + 1], progress - index);
    }
    solve(candidate, target, previous);
    if (candidate.distanceToSquared(position) > 0.01) stats.corrections++;
    position.lerpVectors(previous, candidate, 1 - Math.exp(-Math.min(delta, 0.05) * 5));
    solve(position, target, previous);
    stats.frames++;
    for (const giant of getGiants()) if (giant?.state.group.visible && giant.cameraVolume().keepOut.containsPoint(position)) stats.giantViolations++;
    return position;
  }

  return { update, solve, preflight, plan, stats, reset: () => { plan.key = null; } };
}