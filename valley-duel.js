import * as THREE from 'three';
import { createSafeCamera, CAMERA_FOV_DEGREES } from './cinematic-camera.js';
import { createSusanooReveal, SUSANOO_SHOT_SECONDS } from './susanoo-reveal.js';
import { createKuramaReveal, KURAMA_SHOT_SECONDS, KURAMA_HOLD_SECONDS,
  KURAMA_CAMERA_SHAKE_SECONDS, STORM_SOUND_BOOST_PERCENT, KURAMA_REVEAL_SECONDS,
  KURAMA_ORBIT_SECONDS, KURAMA_FACE_SECONDS, KURAMA_CAMERA_FOV_DEGREES } from './kurama-reveal.js';

export const CAMERA_TURN_SECONDS = 1.5;
export const LOOK_DIRECTION_DEGREES = 11.3;
export const LOOK_PITCH_DEGREES = 5;
export const ARRIVAL_DELAY_SECONDS = 3;
export const ARRIVAL_DURATION_SECONDS = 2;
export const NARUTO_FACING_OFFSET_DEGREES = 180;
export const NARUTO_TURN_SECONDS = 0.4;
export const MAX_POINT_LIGHTS_FOR_AURAS = 2;
export const CINEMATIC_START_AFTER_EARTHQUAKE_SECONDS = 5;
export const SHOT_1_SECONDS = 3;
export const SHOT_2_SECONDS = 6;
export const SHOT_3_SECONDS = 6;
export const SHOT_4_SECONDS = 6;
export const SHOT_5_SECONDS = 4;
export const FINAL_WIDE_SHOT_SECONDS = 5;
export const NARUTO_DELAY_AFTER_SASUKE_SECONDS = 4;
export const SLOW_MOTION_SPEED = 0.4;
export const SLOW_MOTION_SECONDS = 0.8;
export const RETURN_TO_PLAYER_SECONDS = 1.5;
const STORAGE_KEY = 'genjutsu.valleyDuel.v1';

export function createValleyDuel({ scene, camera, player, characters, loader, getEnvironment,
  getValley, getQuality, getAudio, getAudioTime, getObstacles, setCinematicMode, requestLightning, setStormBoost, warmup, isBlocked, notify }) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; }
  catch { notify('Naruto Sasuke placements could not be read; using defaults.'); }
  const entries = [];
  function register(name, id, group, kind) {
    const entry = { name, file: `valley-duel-${id}`, group, duelEntity: true, kind,
      x: 0, y: 0, z: 0, offset: 0, rotation: 0, scale: 1, duelId: id };
    restore(group, saved[id]);
    sync(entry);
    entries.push(entry);
    characters.push(entry);
    return entry;
  }
  function restore(group, data) {
    if (!data || !Array.isArray(data.position) || !Array.isArray(data.rotation) || !Array.isArray(data.scale) ||
      ![...data.position, ...data.rotation, ...data.scale].every(Number.isFinite) || data.scale.some(value => value <= 0)) return;
    group.position.fromArray(data.position);
    group.rotation.set(...data.rotation);
    group.scale.fromArray(data.scale);
  }
  function sync(entry) {
    const position = entry.group.getWorldPosition(new THREE.Vector3());
    entry.x = position.x; entry.y = position.y; entry.z = position.z;
    entry.rotation = entry.group.rotation.y;
    entry.scale = entry.group.scale.x;
  }
  const state = { active: false, started: 0, cast: [], ready: false, loading: false,
    pending: false, cinematic: null, actorTimes: [-Infinity, -Infinity], shot: 0 };
  const heads = [];
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const world = new THREE.Vector3();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,0.8)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.4)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const softTexture = new THREE.CanvasTexture(canvas);
  const debrisDummy = new THREE.Object3D();
  const cameraRay = new THREE.Raycaster();
  const cameraDirection = new THREE.Vector3();
  const cameraCandidate = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const cameraNormal = new THREE.Vector3();
  const leftFoot = new THREE.Vector3();
  const rightFoot = new THREE.Vector3();
  const shotCenter = new THREE.Vector3();
  const across = new THREE.Vector3();
  const front = new THREE.Vector3();
  const facingProbe = new THREE.Object3D();
  const facingPosition = new THREE.Vector3();
  const facingTarget = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion();
  const facingRotation = new THREE.Quaternion();
  const kuramaFace = new THREE.Vector3();
  const kuramaFacing = new THREE.Vector3();
  const kuramaCamera = new THREE.Vector3();
  const kuramaLow = new THREE.Vector3();
  const kuramaCenter = new THREE.Vector3();
  const kuramaSize = new THREE.Vector3();
  const kuramaSide = new THREE.Vector3();
  const clearanceOrigin = new THREE.Vector3();
  const giantCenter = new THREE.Vector3();
  const giantSize = new THREE.Vector3();
  const giantFace = new THREE.Vector3();
  const giantDirection = new THREE.Vector3();
  const giantSide = new THREE.Vector3();
  const giantBase = new THREE.Vector3();
  const finalBounds = new THREE.Box3();
  const revealStart = SHOT_1_SECONDS + SHOT_2_SECONDS + SHOT_3_SECONDS + SHOT_4_SECONDS;
  const shotDuration = SHOT_1_SECONDS + SHOT_2_SECONDS + SHOT_3_SECONDS + SHOT_4_SECONDS + SHOT_5_SECONDS;
  const ease = value => THREE.MathUtils.smootherstep(THREE.MathUtils.clamp(value, 0, 1), 0, 1);
  const safeCamera = createSafeCamera({
    getActors: () => state.cast,
    getTerrain: () => state.cinematic?.obstacles || [],
    getSolids: () => {
      const meshes = (state.cinematic?.obstacles || []).slice();
      for (const actor of state.cast) if (actor.group.visible) actor.model.traverse(object => { if (object.isMesh) meshes.push(object); });
      for (const giant of [state.susanoo, state.kurama]) if (giant?.state.group.visible) meshes.push(...giant.state.meshes);
      return meshes;
    },
    getGiants: () => [state.susanoo, state.kurama].filter(Boolean)
  });

  function frameHeads() {
    heads[0].group.updateWorldMatrix(true, true);
    heads[1].group.updateWorldMatrix(true, true);
    const sasuke = state.cast.find(actor => actor.side === 0);
    const naruto = state.cast.find(actor => actor.side === 1);
    leftFoot.copy(sasuke.landing).applyMatrix4(sasuke.group.parent.matrixWorld);
    rightFoot.copy(naruto.landing).applyMatrix4(naruto.group.parent.matrixWorld);
    shotCenter.copy(leftFoot).add(rightFoot).multiplyScalar(0.5);
    across.subVectors(rightFoot, leftFoot).setY(0).normalize();
    front.set(-across.z, 0, across.x);
    cameraDirection.subVectors(state.cinematic.originalPosition, shotCenter);
    if (front.dot(cameraDirection) < 0) front.negate();
    return Math.max(70, leftFoot.distanceTo(rightFoot));
  }

  function clipCamera(position, target, from) {
    safeCamera.solve(position, target, from);
  }

  function clearKuramaTerrain(position) {
    for (let pass = 0; pass < 2; pass++) {
      state.kurama.protectCamera(position);
      let minimumY = state.kuramaCameraPart === 'reveal' ? rightFoot.y + 3 : -Infinity;
      clearanceOrigin.set(position.x, Math.max(position.y, rightFoot.y) + 1500, position.z);
      cameraRay.set(clearanceOrigin, down);
      cameraRay.far = 4000;
      const surface = cameraRay.intersectObjects(state.cinematic.obstacles, false).find(hit => hit.face &&
        cameraNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).y > 0.4);
      if (surface) minimumY = Math.max(minimumY, surface.point.y + 5);
      position.y = Math.max(position.y, minimumY);
    }
  }

  function restoreCamera() {
    const cinematic = state.cinematic;
    if (!cinematic) return;
    camera.position.copy(cinematic.originalPosition);
    camera.quaternion.copy(cinematic.originalRotation);
    camera.fov = cinematic.originalFov;
    camera.near = cinematic.originalNear;
    camera.far = cinematic.originalFar;
    camera.updateProjectionMatrix();
    for (const [element, display] of cinematic.panels) element.style.display = display;
    state.cinematic = null;
    state.shot = 0;
    setCinematicMode(false);
  }

  function actorClock(age) {
    const slowStart = ARRIVAL_DURATION_SECONDS - SLOW_MOTION_SECONDS;
    const slowEnd = slowStart + (SLOW_MOTION_SECONDS + 0.9) / SLOW_MOTION_SPEED;
    if (age <= slowStart) return age;
    if (age < slowEnd) return slowStart + (age - slowStart) * SLOW_MOTION_SPEED;
    return ARRIVAL_DURATION_SECONDS + 0.9 + age - slowEnd;
  }

  function updateCinematic(time, delta) {
    const cinematic = state.cinematic;
    if (!cinematic) return;
    cinematic.previousSafe.copy(camera.position);
    cinematic.elapsed += Math.min(delta, 0.05);
    const age = cinematic.elapsed;
    const elapsed = age - RETURN_TO_PLAYER_SECONDS;
    const susanooDuration = state.susanoo ? SUSANOO_SHOT_SECONDS : 0;
    const kuramaStart = revealStart + susanooDuration;
    const extraDuration = (state.kurama ? KURAMA_SHOT_SECONDS + KURAMA_HOLD_SECONDS : 0) + susanooDuration + FINAL_WIDE_SHOT_SECONDS - SHOT_5_SECONDS;
    state.susanooAge = elapsed - revealStart;
    state.kuramaAge = elapsed - kuramaStart;
    const separation = frameHeads();
    state.actorTimes[0] = actorClock(elapsed - SHOT_1_SECONDS);
    state.actorTimes[1] = actorClock(elapsed - SHOT_1_SECONDS - NARUTO_DELAY_AFTER_SASUKE_SECONDS);
    if (elapsed < 0) {
      state.shot = 0;
      const progress = ease(age / RETURN_TO_PLAYER_SECONDS);
      cameraCandidate.copy(shotCenter).addScaledVector(front, separation * 3).add(new THREE.Vector3(0, 80, 0));
      cameraCandidate.lerpVectors(cinematic.originalPosition, cameraCandidate, progress);
      cameraCandidate.y += Math.sin(Math.PI * progress) * cinematic.clearance;
      clipCamera(cameraCandidate, camera.position, camera.position);
      camera.position.copy(cameraCandidate);
      cameraTarget.copy(shotCenter).add(new THREE.Vector3(0, -35, 0));
      cinematic.look.lerpVectors(cinematic.originalLook, cameraTarget, progress);
      camera.lookAt(cinematic.look);
      cinematic.position.copy(camera.position);
      return;
    }
    if (elapsed >= shotDuration + extraDuration) {
      state.shot = 6;
      if (!cinematic.returnPosition) {
        cinematic.returnPosition = camera.position.clone();
        cinematic.returnRotation = camera.quaternion.clone();
      }
      const progress = ease((elapsed - shotDuration - extraDuration) / RETURN_TO_PLAYER_SECONDS);
      cameraCandidate.lerpVectors(cinematic.returnPosition, cinematic.originalPosition, progress);
      cameraCandidate.y += Math.sin(Math.PI * progress) * cinematic.clearance;
      clipCamera(cameraCandidate, camera.position, camera.position);
      camera.position.copy(cameraCandidate);
      camera.quaternion.slerpQuaternions(cinematic.returnRotation, cinematic.originalRotation, progress);
      if (progress === 1) restoreCamera();
      return;
    }
    let shot, progress;
    if (elapsed < SHOT_1_SECONDS) {
      shot = 1; progress = elapsed / SHOT_1_SECONDS;
      cameraCandidate.copy(shotCenter).addScaledVector(front, separation * THREE.MathUtils.lerp(3, 2.5, ease(progress)));
      cameraCandidate.y += 80 - 20 * ease(progress);
      cameraTarget.copy(shotCenter); cameraTarget.y -= 35;
    } else if (elapsed < SHOT_1_SECONDS + SHOT_2_SECONDS + SHOT_3_SECONDS) {
      shot = elapsed < SHOT_1_SECONDS + SHOT_2_SECONDS ? 2 : 3;
      progress = (elapsed - SHOT_1_SECONDS - (shot === 3 ? SHOT_2_SECONDS : 0)) / (shot === 2 ? SHOT_2_SECONDS : SHOT_3_SECONDS);
      const actor = state.cast.find(candidate => candidate.side === (shot === 2 ? 0 : 1));
      actor.group.getWorldPosition(cameraTarget);
      if (!actor.group.visible) cameraTarget.copy(shot === 2 ? leftFoot : rightFoot);
      cameraTarget.y += actor.height * actor.group.scale.y * 0.55;
      const height = actor.height * Math.max(actor.group.scale.x, actor.group.scale.y);
      cameraCandidate.copy(cameraTarget).addScaledVector(front, height * THREE.MathUtils.lerp(3.2, 2.1, ease(progress)))
        .addScaledVector(across, (shot === 2 ? -1 : 1) * height * 0.75);
      cameraCandidate.y += height * 0.2;
    } else if (elapsed < SHOT_1_SECONDS + SHOT_2_SECONDS + SHOT_3_SECONDS + SHOT_4_SECONDS) {
      shot = 4;
      progress = (elapsed - SHOT_1_SECONDS - SHOT_2_SECONDS - SHOT_3_SECONDS) / SHOT_4_SECONDS;
      const framingDistance = Math.max(separation * 0.9,
        separation * 0.7 / (Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.aspect));
      cameraCandidate.copy(shotCenter).addScaledVector(front, framingDistance)
        .addScaledVector(across, separation * THREE.MathUtils.lerp(-0.2, 0.2, ease(progress)));
      cameraCandidate.y += THREE.MathUtils.lerp(-115, 10, ease(progress));
      cameraTarget.copy(shotCenter); cameraTarget.y += 20;
    } else if (state.susanoo && elapsed < kuramaStart) {
      shot = 'susanoo';
      const age = elapsed - revealStart;
      state.susanooCameraPart = age < 4 ? 'rise' : 'reveal';
      const volume = state.susanoo.cameraVolume();
      volume.body.getCenter(giantCenter); volume.body.getSize(giantSize);
      state.susanoo.facePosition(giantFace);
      state.susanoo.faceDirection(giantDirection);
      giantSide.set(-giantDirection.z, 0, giantDirection.x);
      const sasuke = state.cast.find(actor => actor.side === 0);
      sasuke.group.getWorldPosition(kuramaLow);
      if (age < 4) {
        progress = ease(age / 4);
        state.susanoo.state.group.getWorldPosition(giantBase);
        cameraCandidate.copy(giantBase).addScaledVector(front, Math.max(220, giantSize.y * 0.95))
          .addScaledVector(across, -giantSize.x * 0.15);
        cameraCandidate.y = THREE.MathUtils.lerp(giantBase.y + 18, giantCenter.y, progress);
        cameraTarget.copy(giantBase).lerp(giantFace, progress);
      } else {
        progress = ease((age - 4) / 5);
        const radius = Math.max(giantSize.y * 1.5, giantSize.x / (2 * Math.tan(THREE.MathUtils.degToRad(22.5)) * camera.aspect)) * 1.2;
        const angle = THREE.MathUtils.lerp(-0.4, 0.35, progress);
        cameraCandidate.copy(giantCenter).addScaledVector(giantDirection, Math.cos(angle) * radius)
          .addScaledVector(giantSide, Math.sin(angle) * radius);
        cameraCandidate.y = giantCenter.y;
        cameraTarget.copy(giantCenter).lerp(kuramaLow, progress * 0.35);
      }
    } else if (state.kurama && elapsed < kuramaStart + KURAMA_SHOT_SECONDS + KURAMA_HOLD_SECONDS) {
      shot = 'kurama';
      const kuramaAge = elapsed - kuramaStart;
      const naruto = state.cast.find(actor => actor.side === 1);
      const height = naruto.height * naruto.group.scale.y;
      state.kurama.facePosition(kuramaFace);
      state.kurama.faceDirection(kuramaFacing);
      const volume = state.kurama.cameraVolume();
      volume.body.getCenter(kuramaCenter);
      volume.body.getSize(kuramaSize);
      kuramaSide.set(-kuramaFacing.z, 0, kuramaFacing.x);
      const halfFov = Math.tan(THREE.MathUtils.degToRad(KURAMA_CAMERA_FOV_DEGREES * 0.5));
      const orbitRadius = Math.max(kuramaSize.y * 1.6, Math.max(kuramaSize.x, kuramaSize.z) * 0.55 / (halfFov * camera.aspect), kuramaSize.y * 0.55 / halfFov);
      if (kuramaAge < KURAMA_REVEAL_SECONDS) {
        state.kuramaCameraPart = 'reveal';
        progress = ease(kuramaAge / KURAMA_REVEAL_SECONDS);
        naruto.group.getWorldPosition(kuramaLow);
        kuramaCamera.subVectors(kuramaLow, kuramaFace).setY(0).normalize();
        cameraCandidate.copy(kuramaLow).addScaledVector(kuramaCamera, height * THREE.MathUtils.lerp(2.2, 1.7, progress));
        cameraCandidate.y += height * THREE.MathUtils.lerp(0.08, 0.7, progress);
        cameraTarget.copy(kuramaLow); cameraTarget.y += height * 0.7;
        cameraTarget.lerp(kuramaFace, progress);
      } else if (kuramaAge < KURAMA_REVEAL_SECONDS + KURAMA_ORBIT_SECONDS) {
        state.kuramaCameraPart = 'orbit';
        progress = ease((kuramaAge - KURAMA_REVEAL_SECONDS) / KURAMA_ORBIT_SECONDS);
        const angle = THREE.MathUtils.lerp(-0.55, 0.55, progress);
        cameraCandidate.copy(kuramaCenter).addScaledVector(kuramaFacing, Math.cos(angle) * orbitRadius)
          .addScaledVector(kuramaSide, Math.sin(angle) * orbitRadius);
        cameraCandidate.y = volume.body.min.y + kuramaSize.y * 0.48;
        cameraTarget.copy(kuramaCenter);
      } else {
        state.kuramaCameraPart = kuramaAge < KURAMA_SHOT_SECONDS ? 'face' : 'hold';
        progress = ease((kuramaAge - KURAMA_REVEAL_SECONDS - KURAMA_ORBIT_SECONDS) / KURAMA_FACE_SECONDS);
        const distance = Math.max(70, kuramaSize.y * THREE.MathUtils.lerp(0.85, 0.65, progress));
        cameraCandidate.copy(kuramaFace).addScaledVector(kuramaFacing, distance)
          .addScaledVector(kuramaSide, distance * THREE.MathUtils.lerp(0.65, 0.4, progress));
        cameraCandidate.y -= distance * 0.12;
        cameraTarget.copy(kuramaFace);
        if (!cinematic.faceCue) { cinematic.faceCue = true; requestLightning(); }
      }
      state.kurama.protectCamera(cameraCandidate);
    } else {
      shot = 5;
      progress = (elapsed - revealStart - extraDuration + FINAL_WIDE_SHOT_SECONDS - SHOT_5_SECONDS) / FINAL_WIDE_SHOT_SECONDS;
      finalBounds.makeEmpty();
      for (const giant of [state.susanoo, state.kurama]) if (giant) finalBounds.union(giant.cameraVolume().body);
      if (finalBounds.isEmpty()) finalBounds.setFromCenterAndSize(shotCenter, new THREE.Vector3(separation * 3, 300, separation * 3));
      finalBounds.getCenter(giantCenter); finalBounds.getSize(giantSize);
      const radius = Math.max(giantSize.x, giantSize.y, giantSize.z) * THREE.MathUtils.lerp(1.4, 1.9, ease(progress));
      cameraCandidate.copy(giantCenter).addScaledVector(front, radius);
      cameraCandidate.y += giantSize.y * THREE.MathUtils.lerp(0.25, 0.65, ease(progress));
      cameraTarget.copy(giantCenter);
    }
    if (state.shot !== shot) {
      state.shot = shot;
      if (shot === 1 || shot === 4) requestLightning();
    }
    const targetFov = ['kurama', 'susanoo', 3, 5].includes(shot) ? CAMERA_FOV_DEGREES : cinematic.originalFov;
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-delta * 4));
    camera.near = Math.min(cinematic.originalNear, 0.08);
    camera.far = cinematic.originalFar;
    for (const giant of [state.susanoo, state.kurama]) if (giant?.state.group.visible)
      camera.far = Math.max(camera.far, giant.cameraVolume().body.getSize(kuramaSize).length() * 5);
    camera.updateProjectionMatrix();
    cinematic.position.lerp(cameraCandidate, 1 - Math.exp(-delta * 1.7));
    cinematic.look.lerp(cameraTarget, 1 - Math.exp(-delta * 2.3));
    camera.position.copy(cinematic.position);
    camera.lookAt(cinematic.look);
  }

  function makeHeads() {
    const valley = getValley();
    if (!valley || heads.length) return;
    valley.group.updateWorldMatrix(true, true);
    const meshes = [];
    valley.model.traverse(object => { if (object.isMesh) meshes.push(object); });
    const anchors = ['Material004_Material004_0', 'Material003_Material003_0'];
    for (let side = 0; side < anchors.length; side++) {
      const anchor = valley.model.getObjectByName(anchors[side]);
      if (!anchor) throw new Error(`Statue head anchor missing: ${anchors[side]}`);
      const bounds = new THREE.Box3().setFromObject(anchor);
      const center = bounds.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group();
      pivot.name = side === 0 ? 'Madara statue head' : 'Hashirama statue head';
      valley.group.add(pivot);
      pivot.position.copy(valley.group.worldToLocal(center.clone()));
      pivot.updateWorldMatrix(true, false);
      const inverse = pivot.matrixWorld.clone().invert();
      for (const mesh of meshes) {
        const geometry = mesh.geometry;
        const positions = geometry.attributes.position;
        const indices = geometry.index;
        const inside = [], outside = [];
        const count = indices ? indices.count : positions.count;
        for (let triangle = 0; triangle < count; triangle += 3) {
          const vertices = [0, 1, 2].map(offset => indices ? indices.getX(triangle + offset) : triangle + offset);
          world.set(0, 0, 0);
          for (const vertex of vertices) world.add(new THREE.Vector3().fromBufferAttribute(positions, vertex));
          world.multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld);
          const selected = Math.abs(world.x - center.x) < 27 && Math.abs(world.z - center.z) < 28 && world.y > bounds.min.y - 5;
          (selected ? inside : outside).push(...vertices);
        }
        if (!inside.length) continue;
        const headGeometry = geometry.clone();
        headGeometry.setIndex(inside);
        headGeometry.clearGroups();
        const compactGeometry = headGeometry.toNonIndexed();
        compactGeometry.computeBoundingBox();
        compactGeometry.computeBoundingSphere();
        headGeometry.dispose();
        const part = new THREE.Mesh(compactGeometry, mesh.material);
        part.name = `${pivot.name}: ${mesh.name}`;
        part.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
        pivot.add(part);
        const remaining = geometry.clone();
        remaining.setIndex(outside);
        remaining.clearGroups();
        mesh.geometry = remaining;
      }
      const entry = register(pivot.name, side === 0 ? 'madara-head' : 'hashirama-head', pivot, 'head');
      heads.push(entry);
    }
  }

  function landingPoint(head) {
    head.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3();
    for (const part of head.children) if (part.isMesh) bounds.union(new THREE.Box3().setFromObject(part));
    const center = bounds.getCenter(new THREE.Vector3());
    let best = null;
    for (const dx of [0, -3, 3]) for (const dz of [0, -3, 3]) {
      ray.set(new THREE.Vector3(center.x + dx, bounds.max.y + 30, center.z + dz), down);
      ray.far = bounds.max.y - bounds.min.y + 60;
      const hit = ray.intersectObjects(head.children.filter(part => part.isMesh), false)[0];
      if (hit && (!best || hit.point.y > best.y)) best = hit.point.clone();
    }
    if (!best) throw new Error(`No landing surface on ${head.name}`);
    best.y += 0.05;
    return head.worldToLocal(best);
  }

  function createEffects(actor) {
    const root = new THREE.Group();
    root.name = `${actor.entry.name} aura and landing effects`;
    const color = actor.side === 0 ? 0x7d42ca : 0xf6a52a;
    const height = actor.height;
    const points = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
      color, map: softTexture, size: height * 0.16, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    points.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    points.frustumCulled = false;
    const smoke = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
      color: actor.side === 0 ? 0x21132e : 0xb96117, map: softTexture, size: height * 0.32,
      transparent: true, opacity: 0.42, depthWrite: false, fog: false }));
    smoke.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(32 * 3), 3));
    smoke.frustumCulled = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: softTexture, transparent: true,
      opacity: actor.side === 0 ? 0.28 : 0.24, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false, toneMapped: false }));
    glow.position.y = height * 0.5;
    glow.scale.set(height * 1.15, height * 1.65, 1);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({
      color, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.15;
    const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
      color: 0x89949c, map: softTexture, size: height * 0.09, transparent: true, opacity: 0,
      depthWrite: false, fog: false }));
    dust.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(32 * 3), 3));
    dust.frustumCulled = false;
    const debris = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(height * 0.012, 0),
      new THREE.MeshStandardMaterial({ color: 0x6a7277, roughness: 1 }), 8);
    debris.frustumCulled = false;
    root.add(points, smoke, glow, ring, dust, debris);
    actor.group.add(root);
    actor.effects = { root, points, smoke, glow, ring, dust, debris,
      seeds: Float32Array.from({ length: 96 * 4 }, () => Math.random()) };
  }

  function removeEffects(actor) {
    if (!actor.effects) return;
    actor.effects.root.removeFromParent();
    actor.effects.root.traverse(object => {
      object.geometry?.dispose(); object.material?.dispose();
      if (object.isInstancedMesh) object.dispose();
    });
    actor.effects = null;
  }

  async function prepare() {
    if (state.ready || state.loading) return;
    state.loading = true;
    try {
      makeHeads();
      const specifications = [
        { name: 'Sasuke Hebi (Valley)', id: 'sasuke', file: 'sasuke_uchiha_hebi.glb', side: 0 },
        { name: 'Naruto (Valley)', id: 'naruto', file: 'naruto.glb', side: 1 }
      ];
      for (const specification of specifications) {
        if (state.cast.some(actor => actor.side === specification.side)) continue;
        const gltf = await loader.loadAsync(`./${specification.file}`);
        const model = gltf.scene;
        const bounds = new THREE.Box3().setFromObject(model);
        const height = 36;
        const scale = height / (bounds.max.y - bounds.min.y);
        const center = bounds.getCenter(new THREE.Vector3());
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
        model.traverse(object => {
          if (!object.isMesh) return;
          object.frustumCulled = false;
          const cloneMaterial = material => {
            const copy = material.clone();
            copy.fog = false;
            if (copy.emissive) {
              copy.emissive.set(specification.side === 0 ? 0x3e1c68 : 0x9b5912);
              copy.emissiveIntensity = 0.22;
            }
            copy.onBeforeCompile = shader => {
              shader.uniforms.duelRim = { value: new THREE.Color(specification.side === 0 ? 0x64379b : 0xca811e) };
              shader.fragmentShader = 'uniform vec3 duelRim;\n' + shader.fragmentShader;
              shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
                'outgoingLight += duelRim * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0) * 0.35;\n#include <opaque_fragment>');
            };
            copy.customProgramCacheKey = () => `valley-duel-rim-${specification.side}`;
            return copy;
          };
          object.material = Array.isArray(object.material) ? object.material.map(cloneMaterial) : cloneMaterial(object.material);
        });
        const group = new THREE.Group();
        group.name = specification.name;
        const orientation = new THREE.Group();
        orientation.rotation.y = THREE.MathUtils.degToRad(specification.side === 1 ? NARUTO_FACING_OFFSET_DEGREES : 0);
        orientation.add(model);
        group.add(orientation);
        const head = heads[specification.side].group;
        head.add(group);
        group.position.copy(landingPoint(head));
        const other = heads[1 - specification.side].group.getWorldPosition(new THREE.Vector3());
        const feet = group.getWorldPosition(new THREE.Vector3());
        group.rotation.y = Math.atan2(other.x - feet.x, other.z - feet.z);
        const entry = register(specification.name, specification.id, group, 'actor');
        const clip = gltf.animations.find(animation => /idle|stand|breath/i.test(animation.name)) ||
          gltf.animations.find(animation => animation.name === 'Armature|ArmatureAction') || gltf.animations[0];
        const mixer = clip ? new THREE.AnimationMixer(model) : null;
        if (mixer) mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play();
        const actor = { entry, group, model, mixer, side: specification.side, height, modelY: model.position.y,
          landing: group.position.clone(), landed: false, effects: null, edited: !!saved[specification.id],
          manualFacing: !!saved[specification.id]?.rotation, standingRotation: group.quaternion.clone(),
          landingRotation: new THREE.Quaternion(), turnElapsed: 0, orientation,
          facingOffset: orientation.quaternion.clone(), legacyFacing: !!saved[specification.id]?.rotation && saved[specification.id]?.facingSpace !== 'local' };
        group.visible = false;
        state.cast.push(actor);
      }
      if (!state.kurama) {
        const kurama = await createKuramaReveal({ loader, parent: getValley().group, texture: softTexture });
        const naruto = state.cast.find(actor => actor.side === 1);
        const sasuke = state.cast.find(actor => actor.side === 0);
        const right = naruto.group.getWorldPosition(new THREE.Vector3());
        const left = sasuke.group.getWorldPosition(new THREE.Vector3());
        const direction = right.clone().sub(left).setY(0).normalize();
        const outward = new THREE.Vector3(-direction.z, 0, direction.x);
        if (outward.dot(new THREE.Vector3(8.73, 0, 18.42).sub(right)) < 0) outward.negate();
        const position = right.clone().addScaledVector(outward, -90).addScaledVector(direction, 18);
        const surfaces = [];
        getValley().model.traverse(object => { if (object.isMesh && /Cliff/i.test(object.name)) surfaces.push(object); });
        let support = null, nearest = Infinity;
        for (let dx = -125; dx <= 125; dx += 25) for (let dz = -125; dz <= 125; dz += 25) {
          const sample = position.clone().add(new THREE.Vector3(dx, 0, dz));
          if (sample.clone().sub(right).dot(outward) > -15) continue;
          ray.set(new THREE.Vector3(sample.x, right.y + 400, sample.z), down);
          ray.far = 900;
          const hit = ray.intersectObjects(surfaces, false)[0];
          const distance = dx * dx + dz * dz;
          if (hit && hit.point.y > right.y - 100 && distance < nearest) { support = hit.point; nearest = distance; }
        }
        if (!support) throw new Error('No cliff surface behind Hashirama for Kurama.');
        position.copy(right).addScaledVector(outward, -170).addScaledVector(direction, 55);
        position.y = support.y + 0.15;
        kurama.state.group.position.copy(getValley().group.worldToLocal(position));
        kurama.state.group.updateWorldMatrix(true, true);
        const facing = kurama.faceDirection(new THREE.Vector3());
        const towards = left.sub(right);
        kurama.state.group.rotation.y = Math.atan2(towards.x, towards.z) - Math.atan2(facing.x, facing.z);
        const entry = register('Kurama chakra form', 'kurama', kurama.state.group, 'kurama');
        state.kurama = kurama;
        state.kuramaEntry = entry;
      }
      state.ready = true;
    } catch (error) {
      notify(`Naruto Sasuke scene unavailable: ${error.message}`);
      console.warn('[Valley duel]', error.message);
      stop();
    } finally { state.loading = false; }
  }

  async function loadSusanoo() {
    if (state.susanoo || state.susanooLoading || state.susanooFailed) return;
    state.susanooLoading = true;
    try {
      const giant = await createSusanooReveal({ parent: getValley().group, texture: softTexture });
      if (state.cast.length < 2) await prepare();
      const sasuke = state.cast.find(actor => actor.side === 0), naruto = state.cast.find(actor => actor.side === 1);
      const left = sasuke.group.getWorldPosition(new THREE.Vector3()), right = naruto.group.getWorldPosition(new THREE.Vector3());
      const direction = right.clone().sub(left).setY(0).normalize();
      const outward = new THREE.Vector3(-direction.z, 0, direction.x);
      if (outward.dot(new THREE.Vector3(8.73, 0, 18.42).sub(left)) < 0) outward.negate();
      const position = left.clone().addScaledVector(direction, -190).addScaledVector(outward, -160);
      const cliffs = [];
      getValley().model.traverse(object => { if (object.isMesh && /cliff/i.test(object.name)) cliffs.push(object); });
      for (const mesh of cliffs) if (!mesh.geometry.boundsTree && mesh.geometry.computeBoundsTree) mesh.geometry.computeBoundsTree();
      let support = null, nearest = Infinity;
      for (let dx = -500; dx <= 500; dx += 50) for (let dz = -500; dz <= 500; dz += 50) {
        ray.set(new THREE.Vector3(position.x + dx, left.y + 1200, position.z + dz), down); ray.far = 3000;
        const hit = ray.intersectObjects(cliffs, false)[0];
        if (hit && dx * dx + dz * dz < nearest) { support = hit.point; nearest = dx * dx + dz * dz; }
      }
      if (!support) throw new Error('No cliff surface behind Madara for Susanoo.');
      position.copy(support);
      position.y += 25;
      giant.state.group.position.copy(getValley().group.worldToLocal(position));
      getValley().group.getWorldQuaternion(parentRotation);
      const parentYaw = new THREE.Euler().setFromQuaternion(parentRotation, 'YXZ').y;
      giant.state.group.rotation.y = Math.atan2(direction.x, direction.z) - parentYaw;
      state.susanooEntry = register('Sasuke Susanoo', 'susanoo', giant.state.group, 'susanoo');
      state.susanoo = giant;
      await warmup?.(giant.state.group);
    } catch (error) {
      state.susanooFailed = true;
      notify(`Susanoo unavailable: ${error.message}`);
      console.warn('[Valley Susanoo]', error.message);
    } finally { state.susanooLoading = false; }
  }

  function resetArrival() {
    state.started = performance.now();
    state.kuramaAge = -Infinity;
    state.kuramaCue = false;
    state.susanooAge = -Infinity;
    state.susanooCue = false;
    state.susanoo?.reset();
    state.kurama?.reset(state.cast.find(actor => actor.side === 1));
    for (const actor of state.cast) {
      if (!actor.edited) actor.landing.copy(landingPoint(heads[actor.side].group));
      actor.group.position.copy(actor.landing);
      actor.group.visible = false;
      actor.landed = false;
      actor.lastElapsed = null;
      actor.turnElapsed = 0;
      actor.group.quaternion.copy(actor.standingRotation);
      actor.mixer?.setTime(0);
      removeEffects(actor);
      createEffects(actor);
    }
  }

  function updateCast(time, delta) {
    const environment = getEnvironment();
    const quality = getQuality();
    for (const actor of state.cast) {
      if (!actor.effects) continue;
      const elapsed = state.actorTimes[actor.side];
      actor.group.visible = elapsed >= 0;
      if (elapsed < 0) continue;
      const progress = THREE.MathUtils.clamp(elapsed / ARRIVAL_DURATION_SECONDS, 0, 1);
      const eased = THREE.MathUtils.smootherstep(progress, 0, 1);
      if (progress < 1) {
        actor.group.position.copy(actor.landing);
        actor.group.position.x += (actor.side === 0 ? -1 : 1) * 120 * (1 - eased);
        actor.group.position.z -= 85 * (1 - eased);
        actor.group.position.y += Math.sin(progress * Math.PI) * 70 + 12 * (1 - eased);
      } else if (!actor.landed) {
        actor.group.position.copy(actor.landing);
        actor.landingRotation.copy(actor.group.quaternion);
        actor.landed = true;
      }
      if (actor.side === 1 && progress < 1) {
        facingTarget.copy(actor.group.position).add(new THREE.Vector3(-120, 0, 85));
        actor.group.parent.localToWorld(facingTarget);
      } else {
        const other = state.cast.find(candidate => candidate !== actor);
        other.group.getWorldPosition(facingTarget);
      }
      actor.group.getWorldPosition(facingPosition);
      facingTarget.y = facingPosition.y;
      facingProbe.position.copy(facingPosition);
      facingProbe.lookAt(facingTarget);
      actor.group.parent.getWorldQuaternion(parentRotation).invert();
      if (actor.legacyFacing) actor.orientation.quaternion.copy(parentRotation).multiply(actor.facingOffset);
      facingRotation.copy(actor.legacyFacing ? facingProbe.quaternion : parentRotation.clone().multiply(facingProbe.quaternion));
      if (actor.landed) {
        if (actor.manualFacing) facingRotation.copy(actor.standingRotation);
        actor.turnElapsed += delta;
        actor.group.quaternion.slerpQuaternions(actor.landingRotation, facingRotation, ease(actor.turnElapsed / NARUTO_TURN_SECONDS));
        if (!actor.manualFacing && actor.turnElapsed >= NARUTO_TURN_SECONDS) actor.standingRotation.copy(facingRotation);
      } else if (actor.side === 1) actor.group.quaternion.copy(facingRotation);
      const actorDelta = actor.lastElapsed === null ? delta : THREE.MathUtils.clamp(elapsed - actor.lastElapsed, 0, delta);
      actor.mixer?.update(actorDelta);
      actor.lastElapsed = elapsed;
      if (!actor.mixer) actor.model.position.y = actor.modelY + Math.sin(time * 0.0018) * actor.height * 0.006;
      const effects = actor.effects;
      effects.root.visible = environment.effectsEnabled;
      const count = quality < 0.7 ? 32 : 96;
      effects.points.geometry.setDrawRange(0, count);
      effects.smoke.geometry.setDrawRange(0, quality < 0.7 ? 12 : 32);
      for (const [points, smoke] of [[effects.points, false], [effects.smoke, true]]) {
        const positions = points.geometry.attributes.position;
        for (let index = 0; index < positions.count; index++) {
          const seed = index * 4;
          const phase = THREE.MathUtils.euclideanModulo(time * (smoke ? 0.00018 : 0.00035) *
            (0.7 + effects.seeds[seed + 3] * 0.6) + effects.seeds[seed], 1);
          const angle = effects.seeds[seed + 1] * Math.PI * 2 + phase * 3;
          const radius = actor.height * (smoke ? 0.26 : 0.18) * (0.45 + effects.seeds[seed + 2] * 0.7 + phase * 0.2);
          const trail = progress < 1 ? effects.seeds[seed + 2] * (1 - progress) : 0;
          positions.setXYZ(index, Math.cos(angle) * radius + (actor.side === 0 ? -1 : 1) * trail * 60,
            phase * actor.height * 1.35, Math.sin(angle) * radius - trail * 35);
        }
        positions.needsUpdate = true;
      }
      const landingAge = elapsed - ARRIVAL_DURATION_SECONDS;
      const burst = landingAge >= 0 && landingAge < 0.9;
      effects.ring.visible = effects.dust.visible = burst;
      effects.debris.visible = burst;
      if (burst) {
        effects.ring.scale.setScalar(2 + landingAge * 26);
        effects.ring.material.opacity = (1 - landingAge / 0.9) * 0.3;
        effects.dust.material.opacity = (1 - landingAge / 0.9) * 0.46;
        const positions = effects.dust.geometry.attributes.position;
        for (let index = 0; index < positions.count; index++) {
          const angle = index * 2.4;
          const radius = landingAge * (8 + index % 7);
          positions.setXYZ(index, Math.cos(angle) * radius, Math.max(0, landingAge * (12 + index % 4) - 13 * landingAge * landingAge), Math.sin(angle) * radius);
        }
        positions.needsUpdate = true;
        effects.debris.count = quality < 0.7 ? 3 : 8;
        for (let index = 0; index < effects.debris.count; index++) {
          const angle = index * 2.4;
          const radius = landingAge * (9 + index);
          debrisDummy.position.set(Math.cos(angle) * radius,
            Math.max(0, landingAge * (14 + index) - 18 * landingAge * landingAge), Math.sin(angle) * radius);
          debrisDummy.rotation.set(landingAge * 4 + index, index, landingAge * 3);
          debrisDummy.scale.setScalar(Math.max(0.1, 1 - landingAge));
          debrisDummy.updateMatrix();
          effects.debris.setMatrixAt(index, debrisDummy.matrix);
        }
        effects.debris.instanceMatrix.needsUpdate = true;
        if (environment.effectsEnabled && landingAge < 0.4) {
          camera.position.x += Math.sin(time * 0.025) * 0.025 * (1 - landingAge / 0.4);
          camera.position.y += Math.sin(time * 0.032) * 0.018 * (1 - landingAge / 0.4);
        }
      }
    }
  }
  function updateKurama(time, delta) {
    if (!state.kurama) return;
    const age = state.kuramaAge;
    const enabled = getEnvironment().effectsEnabled;
    state.kurama.update(age, delta, enabled, getQuality());
    if (age >= 0 && !state.kuramaCue && state.cast.every(actor => actor.landed)) {
      state.kuramaCue = true;
      requestLightning();
    }
    const kuramaStrength = age >= 0 && age < 6
      ? THREE.MathUtils.smoothstep(age, 0, 0.4) * (1 - THREE.MathUtils.smoothstep(age, 3, 6)) : 0;
    const susanooAge = state.susanooAge;
    const susanooStrength = susanooAge >= 0 && susanooAge < 6
      ? THREE.MathUtils.smoothstep(susanooAge, 0, 0.35) * (1 - THREE.MathUtils.smoothstep(susanooAge, 3.5, 6)) : 0;
    const strength = Math.max(kuramaStrength, susanooStrength);
    if (Math.abs((state.soundBoost || 0) - strength) > 0.015 || (strength === 0 && state.soundBoost > 0)) {
      setStormBoost(1 + strength * STORM_SOUND_BOOST_PERCENT / 100);
      state.soundBoost = strength;
    }
    for (const actor of state.cast) {
      if (!actor.effects) continue;
      const auraStrength = actor.side === 0 ? Math.max(kuramaStrength * 0.4, susanooStrength * 0.65) : kuramaStrength * 0.65;
      actor.effects.points.material.opacity = 0.7 * (1 + auraStrength);
      actor.effects.glow.material.opacity = (actor.side === 1 ? 0.24 : 0.28) * (1 + auraStrength);
    }
    if (enabled && state.cinematic && age >= 0 && age < KURAMA_CAMERA_SHAKE_SECONDS) {
      const amount = 0.045 * (1 - age / KURAMA_CAMERA_SHAKE_SECONDS);
      camera.position.x += Math.sin(time * 0.024) * amount;
      camera.position.y += Math.sin(time * 0.031) * amount * 0.7;
    }
  }
  function updateSusanoo(time, delta) {
    if (!state.susanoo) return;
    const age = state.susanooAge, enabled = getEnvironment().effectsEnabled;
    state.susanoo.update(age, delta, enabled, getQuality());
    if (age >= 0 && !state.susanooCue) { state.susanooCue = true; requestLightning(); }
    if (enabled && state.cinematic && age >= 0 && age < 1.5) {
      camera.position.x += Math.sin(time * 0.024) * 0.045 * (1 - age / 1.5);
      camera.position.y += Math.sin(time * 0.03) * 0.03 * (1 - age / 1.5);
    }
  }
  function stop() {
    restoreCamera();
    state.kurama?.stop();
    state.susanoo?.stop();
    if (state.soundBoost > 0) setStormBoost(1);
    state.soundBoost = 0;
    state.active = false;
    state.pending = false;
    state.skipRequested = false;
    state.actorTimes.fill(-Infinity);
    for (const actor of state.cast) { actor.group.visible = false; removeEffects(actor); }
  }
  function arm() {
    stop();
    state.pending = true;
    loadSusanoo();
  }
  function start() {
    if (!getEnvironment().active || isBlocked()) return false;
    if (!state.ready || state.susanooLoading) { state.pending = true; prepare(); loadSusanoo(); return false; }
    restoreCamera();
    getEnvironment().turn = null;
    state.active = true;
    state.pending = false;
    state.started = performance.now();
    state.actorTimes.fill(-Infinity);
    resetArrival();
    const obstacles = getObstacles().slice();
    getValley().group.traverse(object => {
      if (!object.isMesh) return;
      let parent = object.parent;
      while (parent) {
        if (state.cast.some(actor => actor.group === parent) || parent === state.kurama?.state.group || parent === state.susanoo?.state.group) return;
        parent = parent.parent;
      }
      obstacles.push(object);
    });
    for (const mesh of obstacles) if (mesh.geometry && !mesh.geometry.boundsTree && mesh.geometry.computeBoundsTree) mesh.geometry.computeBoundsTree();
    const originalLook = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(100).add(camera.position);
    const panels = [...document.querySelectorAll('#model-hud, #debug-overlay, #tree-tool-help, #model-panel, #instructions, #pain-message, #itachi-message, #valley-position, #credits, #crosshair')]
      .map(element => [element, element.style.display]);
    panels.forEach(([element]) => { element.style.display = 'none'; });
    const bounds = new THREE.Box3();
    for (const child of getValley().group.children) {
      if (child !== state.kurama?.state.group && child !== state.susanoo?.state.group) bounds.union(new THREE.Box3().setFromObject(child));
    }
    state.cinematic = { started: performance.now(), elapsed: 0, originalPosition: camera.position.clone(), originalRotation: camera.quaternion.clone(),
      originalFov: camera.fov, originalNear: camera.near, originalFar: camera.far,
      previousSafe: camera.position.clone(),
      originalLook, panels, obstacles, position: camera.position.clone(), look: originalLook.clone(),
      clearance: Math.max(100, bounds.max.y - Math.min(camera.position.y, bounds.min.y) + 100) };
    setCinematicMode(true);
    safeCamera.reset();
    return true;
  }
  function skip() {
    if (!getEnvironment().active || isBlocked()) return;
    if (!state.cinematic && !start()) { state.skipRequested = true; return; }
    state.actorTimes.fill(10);
    updateCast(performance.now(), 0);
    state.kuramaAge = 20;
    state.kuramaCue = true;
    state.susanooAge = 20;
    state.susanooCue = true;
    updateSusanoo(performance.now(), 0);
    updateKurama(performance.now(), 0);
    restoreCamera();
    state.pending = false;
  }
  function edit(entry, action, value) {
    const group = entry.group;
    if (action === 'nudge') {
      const position = group.getWorldPosition(new THREE.Vector3()).add(value);
      group.position.copy(group.parent.worldToLocal(position));
    } else if (action === 'move') group.position.copy(group.parent.worldToLocal(player.feet.clone()));
    else if (action === 'rotate') group.rotation.y += Math.PI / 2;
    else if (action === 'resize') group.scale.multiplyScalar(value);
    const actor = state.cast.find(candidate => candidate.entry === entry);
    if (actor) {
      actor.landing.copy(group.position); actor.edited = true;
      if (action === 'rotate') { actor.manualFacing = true; actor.standingRotation.copy(group.quaternion); actor.turnElapsed = NARUTO_TURN_SECONDS; }
    }
    sync(entry);
    notify(`${entry.name} adjusted; press 9 to save.`);
  }
  function save(kind) {
    for (const entry of entries) {
      if ((kind === 'button') !== (entry.kind === 'button')) continue;
      const group = entry.group;
      const actor = state.cast.find(candidate => candidate.entry === entry);
      const rotation = actor ? new THREE.Euler().setFromQuaternion(actor.standingRotation) : group.rotation;
      saved[entry.duelId] = { position: (actor ? actor.landing : group.position).toArray(), rotation: [rotation.x, rotation.y, rotation.z],
        ...(actor ? { facingSpace: actor.legacyFacing ? 'world' : 'local' } : {}),
        scale: group.scale.toArray() };
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); notify(`Naruto Sasuke ${kind} placements saved.`); }
    catch { notify('Could not save Naruto Sasuke placements.'); }
  }
  function update(time, delta) {
    const blocked = isBlocked();
    if ((!getEnvironment().active || blocked) && (state.active || state.pending)) stop();
    if (state.pending && state.ready && !state.susanooLoading && !blocked) {
      const earthquake = getAudio()?.earthquakeStartedAt;
      if (Number.isFinite(earthquake) && getAudioTime() >= earthquake + CINEMATIC_START_AFTER_EARTHQUAKE_SECONDS) start();
    }
    if (state.skipRequested && state.cinematic) { state.skipRequested = false; skip(); }
    if (!state.active) return;
    if (state.cinematic) updateCinematic(time, delta);
    else {
      for (let side = 0; side < state.actorTimes.length; side++) state.actorTimes[side] += delta;
      state.kuramaAge += delta;
      state.susanooAge += delta;
    }
    if (state.ready) {
      updateCast(time, delta);
      updateKurama(time, delta);
      updateSusanoo(time, delta);
      if (state.cinematic) {
        safeCamera.update(camera.position, state.cinematic.look, state.cinematic.previousSafe, delta,
          `${state.shot}:${state.susanooCameraPart || ''}:${state.kuramaCameraPart || ''}`);
        state.cinematic.position.copy(camera.position);
        camera.lookAt(state.cinematic.look);
      }
    }
  }
  prepare();
  return { state, arm, start, skip, stop, update, edit, save, entries, safeCamera, get cameraActive() { return !!state.cinematic; } };
}