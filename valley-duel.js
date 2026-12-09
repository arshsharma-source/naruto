import * as THREE from 'three';
import { createSafeCamera, CAMERA_FOV_DEGREES } from './cinematic-camera.js';
import { createKuramaReveal, KURAMA_RISE_SECONDS,
  KURAMA_CAMERA_SHAKE_SECONDS, STORM_SOUND_BOOST_PERCENT } from './kurama-reveal.js';
import { USE_BAKED_WORLD_DATA, VALLEY_DUEL_DEFAULT } from './world-defaults.js';

export const CAMERA_TURN_SECONDS = 1.5;
export const LOOK_DIRECTION_DEGREES = 11.3;
export const LOOK_PITCH_DEGREES = 5;
export const ARRIVAL_DELAY_SECONDS = 3;
export const ARRIVAL_DURATION_SECONDS = 2;
export const NARUTO_FACING_OFFSET_DEGREES = 180;
export const NARUTO_TURN_SECONDS = 0.4;
export const MAX_POINT_LIGHTS_FOR_AURAS = 2;
export const CINEMATIC_START_AFTER_EARTHQUAKE_SECONDS = 5;
export const SHOT_1_SECONDS = 6;
export const SHOT_2_SECONDS = 6;
export const SHOT_3_SECONDS = 6;
export const SHOT_4_SECONDS = 6;
export const SHOT_5_SECONDS = 6;
export const SHOT_DISSOLVE_SECONDS = 1;
export const SUSANOO_BEHIND_DISTANCE = 24;
export const KURAMA_BEHIND_DISTANCE = 24;
export const SUSANOO_HEIGHT_OFFSET = 0;
export const KURAMA_HEIGHT_OFFSET = 0;
export const FINAL_WIDE_SHOT_SECONDS = 5;
export const NARUTO_DELAY_AFTER_SASUKE_SECONDS = 4;
export const SLOW_MOTION_SPEED = 0.35;
export const SLOW_MOTION_SECONDS = 1.2;
export const RETURN_TO_PLAYER_SECONDS = 1.5;
export const PAIR_A_SECONDS = 22;
export const PAIR_B_SECONDS = 22;
export const FINAL_SHOT_SECONDS = 8;
export const CAMERA_MAX_SPEED = 10;
export const CAMERA_LEAP_MAX_SPEED = 25;
export const END_FRAME_HOLD_SECONDS = 1.5;
export const CAMERA_MIN_HEIGHT = 1.5;
export const CAMERA_MIN_DISTANCE_FACTOR = 1.5;
export const CAMERA_START = { position: [8.73, 1.7, 18.42], headingDegrees: 11.3 };
export const ENTRY_SHOT = { id: 'entry', duration: 7, position: CAMERA_START.position, lookAt: 'statues', push: 8, rise: 18 };
export const SASUKE_SHOT = { id: 'sasuke-susanoo', duration: 26, position: 'fit-sasuke-susanoo', lookAt: 'sasuke-susanoo', heightOffset: -9, push: 6, rise: 4 };
export const NARUTO_SHOT = { id: 'naruto-kurama', duration: 26, position: 'fit-naruto-kurama', lookAt: 'naruto-kurama', heightOffset: -9, push: 6, rise: 4 };
export const FINAL_SHOT = { id: 'final', duration: 9, position: 'fit-all', lookAt: 'all', heightOffset: 0, push: -8, rise: 4 };
export const EPIC_SHOTS = [
  { id: 'establish', seconds: SHOT_1_SECONDS },
  { id: 'a1', side: 0, stage: 1, seconds: 5 },
  { id: 'a2', side: 0, stage: 2, seconds: 4 },
  { id: 'a3', side: 0, stage: 3, seconds: 7 },
  { id: 'a4', side: 0, stage: 4, seconds: 6 },
  { id: 'b1', side: 1, stage: 1, seconds: 5 },
  { id: 'b2', side: 1, stage: 2, seconds: 4 },
  { id: 'b3', side: 1, stage: 3, seconds: 7 },
  { id: 'b4', side: 1, stage: 4, seconds: 6 },
  { id: 'final', seconds: FINAL_SHOT_SECONDS }
];
export const GIANT_LOWER_PERCENT = 25;
export const GIANT_ADJUST_STEP = 0.5;
export const GIANT_MIN_GAP = 0.08;
export const SUSANOO_LEGS_HIDDEN = false;
export const KURAMA_BEHIND_STATUE_FACTOR = 0.4;
export const SUSANOO_BEHIND_STATUE_FACTOR = 0.4;
export const MAX_GIANT_SCALE_BOOST_PERCENT = 30;
export const VIEW_POINTS = [
  { name: 'Valley button', x: -37.2, y: 1.7, z: -10 },
  { name: 'West ground', x: -40.88, y: 1.7, z: -0.14 },
  { name: 'Village ground', x: 8.73, y: 1.7, z: 18.42 }
];
export const SUSANOO_SIDE = 'left';
export const KURAMA_SIDE = 'right';
export const KURAMA_MAX_DISTANCE_FROM_NARUTO = 1.2;
export const KURAMA_HEAD_ABOVE_NARUTO = 0.8;
const STORAGE_KEY = 'genjutsu.valleyDuel.v1';
const GIANT_LAYOUT_VERSION = 5;
const layoutVersion = () => GIANT_LAYOUT_VERSION;

export function createValleyDuel({ scene, camera, player, characters, loader, getEnvironment,
  getValley, getQuality, getAudio, getAudioTime, getObstacles, setCinematicMode, requestLightning, setStormBoost, warmup, isBlocked, notify }) {
  let saved = {};
  if (USE_BAKED_WORLD_DATA) {
    saved = VALLEY_DUEL_DEFAULT || {};
  } else {
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; }
    catch { notify('Naruto Sasuke placements could not be read; using defaults.'); }
  }
  const entries = [];
  function register(name, id, group, kind) {
    const entry = { name, file: `valley-duel-${id}`, group, duelEntity: true, kind,
      x: 0, y: 0, z: 0, offset: 0, rotation: 0, scale: 1, duelId: id };
    restore(group, ['susanoo', 'kurama'].includes(id) && !USE_BAKED_WORLD_DATA &&
      saved[id]?.layoutVersion !== layoutVersion(id) ? null : saved[id]);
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
  const giantRestBounds = new WeakMap();
  const giantDefaultPlacements = new Map();
  const silhouetteMaterials = new WeakMap();
  const mainReference = VIEW_POINTS.reduce((sum, point) => sum.add(new THREE.Vector3(point.x, point.y, point.z)),
    new THREE.Vector3()).multiplyScalar(1 / VIEW_POINTS.length);
  function statueMiddle() {
    return heads[0].group.getWorldPosition(new THREE.Vector3())
      .add(heads[1].group.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
  }
  function giantMetrics(giant) {
    const group = giant.state.group;
    group.parent.updateWorldMatrix(true, false);
    group.updateMatrixWorld(true);
    let cached = giantRestBounds.get(giant);
    if (!cached) {
      const rotation = group.quaternion.clone(), scale = group.scale.clone();
      group.parent.getWorldQuaternion(group.quaternion).invert();
      group.scale.setScalar(1);
      group.updateMatrixWorld(true);
      for (const mesh of giant.state.meshes) mesh.skeleton?.update();
      const box = new THREE.Box3().setFromObject(giant.state.model, true);
      const inverse = group.matrixWorld.clone().invert();
      const head = giant.facePosition(new THREE.Vector3());
      const boneHead = head.clone();
      if (giant === state.kurama) {
        const headBone = giant.state.model.getObjectByName('Head_028');
        const headBones = new Set();
        headBone?.traverse(bone => { if (bone.isBone) headBones.add(bone); });
        const headBounds = new THREE.Box3();
        const vertex = new THREE.Vector3();
        for (const mesh of giant.state.meshes) {
          const indices = mesh.geometry.attributes.skinIndex, weights = mesh.geometry.attributes.skinWeight;
          if (!mesh.skeleton || !indices || !weights) continue;
          for (let index = 0; index < indices.count; index++) {
            let influence = 0;
            for (let component = 0; component < 4; component++) {
              if (headBones.has(mesh.skeleton.bones[indices.getComponent(index, component)]))
                influence += weights.getComponent(index, component);
            }
            if (influence > 0.5) headBounds.expandByPoint(mesh.getVertexPosition(index, vertex).applyMatrix4(mesh.matrixWorld));
          }
        }
        if (!headBounds.isEmpty()) {
          const forward = giant.faceDirection(new THREE.Vector3());
          const center = headBounds.getCenter(new THREE.Vector3());
          new THREE.Ray(center, forward).intersectBox(headBounds, head);
          head.y = headBounds.max.y;
        }
      }
      const chest = head.clone();
      chest.y -= Math.min(box.getSize(new THREE.Vector3()).y * 0.15, (head.y - box.min.y) * 0.35);
      cached = { box: box.applyMatrix4(inverse), head: head.applyMatrix4(inverse), chest: chest.applyMatrix4(inverse),
        boneHead: boneHead.applyMatrix4(inverse) };
      giantRestBounds.set(giant, cached);
      group.quaternion.copy(rotation); group.scale.copy(scale);
      group.updateMatrixWorld(true);
    }
    return { box: cached.box.clone().applyMatrix4(group.matrixWorld),
      head: cached.head.clone().applyMatrix4(group.matrixWorld), chest: cached.chest.clone().applyMatrix4(group.matrixWorld),
      boneHead: cached.boneHead.clone().applyMatrix4(group.matrixWorld) };
  }
  function giantObstacles() {
    const meshes = getObstacles().slice();
    getValley().model.traverse(object => { if (object.isMesh) meshes.push(object); });
    for (const head of heads) head.group.traverse(object => {
      if (!object.isMesh) return;
      for (let parent = object.parent; parent; parent = parent.parent)
        if (state.cast.some(actor => actor.group === parent)) return;
      meshes.push(object);
    });
    return [...new Set(meshes)];
  }
  function visibilityReport(obstacles = giantObstacles(), resting = false) {
    return VIEW_POINTS.map(point => {
      const eye = new THREE.Vector3(point.x, point.y, point.z);
      const result = { view: point.name, eye: eye.toArray() };
      for (const key of ['susanoo', 'kurama']) {
        const giant = state[key];
        if (!giant) continue;
        const targets = giantMetrics(giant);
        const currentHead = resting ? targets.boneHead : giant.facePosition(new THREE.Vector3());
        targets.chest.add(currentHead.clone().sub(targets.head));
        targets.head.copy(currentHead);
        result[key] = {};
        for (const part of ['head', 'chest']) {
          if (resting) targets[part].y -= 4;
          const direction = targets[part].clone().sub(eye);
          ray.set(eye, direction.clone().normalize()); ray.far = Math.max(0, direction.length() - 0.5);
          const blocker = ray.intersectObjects(obstacles, false)[0];
          result[key][part] = !blocker;
          if (blocker) result[key][`${part}Blocker`] = blocker.object.name || 'Village collision mesh';
        }
      }
      return result;
    });
  }
  function spaceGiants(normalize = false) {
    if (!state.susanoo || !state.kurama) return;
    if (normalize) placeGiants();
    const boxes = [state.susanoo, state.kurama].map(giant => giantMetrics(giant).box);
    state.giantSpacing = { separated: !boxes[0].intersectsBox(boxes[1]), raised: [0, 0],
      boxes: boxes.map(box => ({ min: box.min.toArray(), max: box.max.toArray() })) };
    for (const entry of [state.susanooEntry, state.kuramaEntry]) if (entry) sync(entry);
  }
  function placeGiants() {
    const reference = new THREE.Vector3(...CAMERA_START.position);
    for (const [side, giant] of [state.susanoo, state.kurama].entries()) {
      const actor = state.cast.find(candidate => candidate.side === side);
      const feet = actor.group.parent.localToWorld(actor.landing.clone());
      const behind = feet.clone().sub(reference).setY(0).normalize();
      const group = giant.state.group;
      giant.state.carrier.position.set(0, 0, 0);
      giant.state.carrier.scale.setScalar(1);
      group.scale.setScalar(actor.height * 2 / giant.state.height);
      group.updateMatrixWorld(true);
      const direction = giant.faceDirection(new THREE.Vector3());
      group.rotation.y += Math.atan2(-behind.x, -behind.z) - Math.atan2(direction.x, direction.z);
      group.updateMatrixWorld(true);
      const box = giantMetrics(giant).box;
      const origin = group.getWorldPosition(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const halfDepth = (Math.abs(behind.x) * size.x + Math.abs(behind.z) * size.z) * 0.5;
      const gap = side === 0 ? SUSANOO_BEHIND_DISTANCE : KURAMA_BEHIND_DISTANCE;
      const position = feet.clone().addScaledVector(behind, halfDepth + actor.height * 0.5 + gap);
      position.x -= center.x - origin.x;
      position.z -= center.z - origin.z;
      position.y = feet.y + (side === 0 ? SUSANOO_HEIGHT_OFFSET : KURAMA_HEIGHT_OFFSET) - (box.min.y - origin.y);
      group.position.copy(group.parent.worldToLocal(position));
      group.updateMatrixWorld(true);
      giantDefaultPlacements.set(side === 0 ? 'susanoo' : 'kurama', {
        position: group.position.clone(), rotation: group.rotation.clone(), scale: group.scale.clone()
      });
    }
  }
  function nextViewPoint() {
    if (!getEnvironment().active || state.cinematic || isBlocked() || !state.susanoo) return false;
    state.viewPointIndex = ((state.viewPointIndex ?? -1) + 1) % VIEW_POINTS.length;
    const point = VIEW_POINTS[state.viewPointIndex];
    player.feet.set(point.x, point.y - 1.7, point.z);
    player.velocity.set(0, 0, 0);
    setCinematicMode(false);
    getEnvironment().turn = null;
    camera.position.set(point.x, point.y, point.z);
    camera.lookAt(statueMiddle());
    camera.updateMatrixWorld(true);
    const result = visibilityReport()[state.viewPointIndex];
    console.info('[Valley viewpoint]', result);
    notify(`F1 viewpoint: ${point.name}`);
    return result;
  }
  function giantPlacement(entry) {
    const side = entry?.kind === 'susanoo' ? 0 : entry?.kind === 'kurama' ? 1 : -1;
    if (side < 0 || !heads[side]) return null;
    const statue = heads[side].group.getWorldPosition(new THREE.Vector3());
    const position = entry.group.getWorldPosition(new THREE.Vector3());
    const behind = statue.clone().sub(mainReference).setY(0).normalize();
    const head = giantMetrics(side === 0 ? state.susanoo : state.kurama).head;
    return { heightAboveStatue: head.y - statue.y, distanceBehindStatue: position.sub(statue).setY(0).dot(behind) };
  }
  function giantInfo(entry) {
    const placement = giantPlacement(entry);
    return placement ? `Head above statue: ${placement.heightAboveStatue.toFixed(2)} | Behind statue: ${placement.distanceBehindStatue.toFixed(2)}` : '';
  }
  function adjustGiant(entry, action, amount = GIANT_ADJUST_STEP) {
    if (!['susanoo', 'kurama'].includes(entry?.kind) || state.cinematic) return false;
    if (action === 'reset') {
      const defaults = giantDefaultPlacements.get(entry.kind);
      if (!defaults) return false;
      entry.group.position.copy(defaults.position); entry.group.rotation.copy(defaults.rotation); entry.group.scale.copy(defaults.scale);
      spaceGiants(); sync(entry);
      notify(`${entry.name} reset; press 9 to save.`);
      return true;
    }
    const direction = action === 'height' ? new THREE.Vector3(0, 1, 0) :
      heads[entry.kind === 'susanoo' ? 0 : 1].group.getWorldPosition(new THREE.Vector3()).sub(mainReference).setY(0).normalize();
    edit(entry, 'nudge', direction.multiplyScalar(amount));
    return true;
  }
  const state = { active: false, started: 0, cast: [], ready: false, loading: false,
    pending: false, cinematic: null, actorTimes: [-Infinity, -Infinity], shot: 0 };
  let susanooRiseSeconds = 3.5;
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
  const shotDuration = SHOT_1_SECONDS + PAIR_A_SECONDS + PAIR_B_SECONDS + FINAL_SHOT_SECONDS;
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
    cinematic.overlay?.remove();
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
    const slowStart = ARRIVAL_DURATION_SECONDS - SLOW_MOTION_SECONDS * SLOW_MOTION_SPEED * 0.5;
    const slowEnd = slowStart + SLOW_MOTION_SECONDS;
    let elapsed = age;
    if (age > slowStart) elapsed = age < slowEnd ? slowStart + (age - slowStart) * SLOW_MOTION_SPEED :
      slowStart + SLOW_MOTION_SECONDS * SLOW_MOTION_SPEED + age - slowEnd;
    return Math.abs(elapsed - ARRIVAL_DURATION_SECONDS) < 1e-9 ? ARRIVAL_DURATION_SECONDS : elapsed;
  }

  function planEpicShots(cinematic) {
    frameHeads();
    const position = new THREE.Vector3(...CAMERA_START.position);
    const fitBounds = bounds => {
      const target = bounds.getCenter(new THREE.Vector3());
      const rotation = new THREE.Matrix4().lookAt(position, target, camera.up);
      const inverse = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(rotation)).invert();
      let tangent = 0;
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
        const corner = new THREE.Vector3(x, y, z).sub(position).applyMatrix4(inverse);
        tangent = Math.max(tangent, Math.abs(corner.y) / -corner.z, Math.abs(corner.x) / (-corner.z * camera.aspect));
      }
      return { target, fov: THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(tangent * 1.15)), 1, 100) };
    };
    const pairView = side => {
      const actor = state.cast.find(candidate => candidate.side === side);
      const feet = side === 0 ? leftFoot : rightFoot;
      const height = actor.height * actor.group.getWorldScale(new THREE.Vector3()).y;
      const giant = side === 0 ? state.susanoo : state.kurama;
      const bounds = giantMetrics(giant).box.clone();
      bounds.expandByPoint(feet);
      bounds.expandByPoint(feet.clone().add(new THREE.Vector3(0, height, 0)));
      const fitted = fitBounds(bounds);
      const actorTarget = feet.clone().add(new THREE.Vector3(0, height * 0.55, 0));
      const closeFov = THREE.MathUtils.radToDeg(2 * Math.atan(height * 0.85 / position.distanceTo(actorTarget)));
      return { target: fitted.target, actorTarget, pairFov: fitted.fov, closeFov: Math.max(0.2, closeFov) };
    };
    const sasuke = pairView(0), naruto = pairView(1);
    const statueBounds = new THREE.Box3();
    for (const head of heads) for (const part of head.group.children) if (part.isMesh) statueBounds.union(new THREE.Box3().setFromObject(part));
    statueBounds.min.y -= 120;
    const statues = fitBounds(statueBounds);
    const specifications = [
      { id: 'statues', duration: SHOT_1_SECONDS, target: statues.target, fov: statues.fov },
      { id: 'sasuke', duration: SHOT_2_SECONDS, target: sasuke.actorTarget, fov: sasuke.closeFov, fromFov: sasuke.closeFov * 1.5 },
      { id: 'susanoo', duration: SHOT_3_SECONDS, target: sasuke.target, fov: sasuke.pairFov },
      { id: 'naruto', duration: SHOT_4_SECONDS, target: naruto.actorTarget, fov: naruto.closeFov, fromFov: naruto.closeFov * 1.7 },
      { id: 'kurama', duration: SHOT_5_SECONDS, target: naruto.target, fov: naruto.pairFov },
      { id: 'return', duration: SHOT_DISSOLVE_SECONDS, target: cinematic.originalLook, fov: cinematic.originalFov }
    ];
    let started = 0;
    cinematic.plan = specifications.map(shot => {
      const planned = { ...shot, started, transition: SHOT_DISSOLVE_SECONDS };
      started += shot.duration;
      return planned;
    });
    cinematic.entryRotation = cinematic.originalRotation.clone();
    cinematic.motion = { maximumSpeed: 0, crossfades: 0 };
    const overlay = document.createElement('canvas');
    Object.assign(overlay.style, { position: 'fixed', inset: '0', width: '100%', height: '100%',
      pointerEvents: 'none', zIndex: '20', opacity: '0' });
    document.body.append(overlay);
    cinematic.overlay = overlay;
    state.cinematicDuration = started;
    state.shotPlan = cinematic.plan.map(({ id, started, duration }) => ({ id, started, duration }));
  }
  function afterRender(canvas) {
    const cinematic = state.cinematic;
    if (!cinematic?.captureNeeded) return;
    cinematic.overlay.width = canvas.width; cinematic.overlay.height = canvas.height;
    cinematic.overlay.getContext('2d').drawImage(canvas, 0, 0);
    cinematic.overlay.style.opacity = '1';
    cinematic.captureNeeded = false;
    cinematic.captureReady = true;
  }

  function cameraGroundClearance(position) {
    const cinematic = state.cinematic;
    const origin = new THREE.Vector3(position.x, Math.max(position.y, cinematic?.clearance ?? 0) + 5000, position.z);
    cameraRay.set(origin, down); cameraRay.far = 15000;
    const ground = cameraRay.intersectObjects(cinematic?.obstacles ?? [], false).find(hit => hit.face &&
      cameraNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).y > 0.4);
    const floor = Math.max(0, ground?.point.y ?? 0);
    position.y = Math.max(position.y, floor + CAMERA_MIN_HEIGHT);
    return position.y - floor;
  }

  function cameraSubjectClearance(position) {
    const subjects = state.cast.filter(actor => actor.group.visible).map(actor => ({
      center: actor.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, actor.height * actor.group.scale.y * 0.5, 0)),
      height: actor.height * actor.group.getWorldScale(new THREE.Vector3()).y
    }));
    for (const giant of [state.susanoo, state.kurama]) if (giant?.state.group.visible) {
      const box = giantMetrics(giant).box;
      subjects.push({ center: box.getCenter(new THREE.Vector3()), height: box.getSize(new THREE.Vector3()).y });
    }
    let minimumRatio = Infinity;
    for (const subject of subjects) {
      const direction = position.clone().sub(subject.center);
      const minimum = subject.height * CAMERA_MIN_DISTANCE_FACTOR;
      if (direction.length() < minimum) {
        if (direction.lengthSq() < 0.01) direction.copy(new THREE.Vector3(...CAMERA_START.position).sub(subject.center));
        position.copy(subject.center).addScaledVector(direction.normalize(), minimum + 0.1);
      }
      minimumRatio = Math.min(minimumRatio, position.distanceTo(subject.center) / subject.height);
    }
    return minimumRatio;
  }

  function finishEpicCamera(delta) {
    const cinematic = state.cinematic;
    camera.position.copy(cinematic.position);
    state.cameraMotion = { ...cinematic.motion };
  }

  function updateCinematic(time, delta) {
    const cinematic = state.cinematic;
    if (!cinematic) return;
    const step = Math.min(delta, 0.05);
    cinematic.elapsed += step;
    const plan = cinematic.plan;
    const shot = plan.find(candidate => cinematic.elapsed < candidate.started + candidate.duration);
    if (!shot) { restoreCamera(); return; }
    cinematic.activeShot = shot;
    if (cinematic.enteredShot !== shot.id) {
      if (!cinematic.captureReady && cinematic.enteredShot) {
        cinematic.captureNeeded = true;
        cinematic.elapsed -= step;
        return;
      }
      cinematic.enteredShot = shot.id;
      cinematic.motion.crossfades++;
      cinematic.captureReady = false;
    }
    const localAge = cinematic.elapsed - shot.started;
    cinematic.overlay.style.opacity = String(shot.started > 0 ? 1 - ease(localAge / shot.transition) : 0);
    state.actorTimes.fill(10 + cinematic.elapsed);
    state.susanooAge = cinematic.elapsed - plan[2].started;
    state.kuramaAge = cinematic.elapsed - plan[4].started;
    state.shot = shot.id;
    const progress = ease((localAge - shot.transition) / Math.max(0.01, shot.duration - shot.transition));
    cinematic.position.fromArray(CAMERA_START.position);
    if (shot.id === 'return') cinematic.position.copy(cinematic.originalPosition);
    camera.position.copy(cinematic.position);
    cinematic.look.copy(shot.target);
    camera.lookAt(shot.target);
    if (shot.id === 'statues') camera.quaternion.slerpQuaternions(cinematic.entryRotation, camera.quaternion.clone(), ease(localAge / shot.duration));
    if (shot.id === 'return') camera.quaternion.copy(cinematic.originalRotation);
    camera.fov = THREE.MathUtils.lerp(shot.fromFov ?? shot.fov, shot.fov, progress);
    camera.near = Math.min(cinematic.originalNear, 0.08);
    camera.far = Math.max(cinematic.originalFar, camera.position.distanceTo(shot.target) + 5000);
    camera.updateProjectionMatrix();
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
        const right = naruto.group.getWorldPosition(new THREE.Vector3());
        kurama.state.group.position.copy(getValley().group.worldToLocal(right));
        const entry = register('Kurama chakra form', 'kurama', kurama.state.group, 'kurama');
        state.kurama = kurama;
        state.kuramaEntry = entry;
      }
      for (const actor of state.cast) createEffects(actor);
      state.kurama.reset(state.cast.find(actor => actor.side === 1));
      for (const actor of state.cast) await warmup?.(actor.group);
      await warmup?.(state.kurama.state.group);
      await loadSusanoo();
      state.ready = state.prepared === true;
    } catch (error) {
      notify(`Naruto Sasuke scene unavailable: ${error.message}`);
      console.warn('[Valley duel]', error.message);
      stop();
    } finally { state.loading = false; }
  }

  async function loadSusanoo() {
    if (state.susanoo || state.susanooLoading || state.susanooFailed) return;
    state.susanooLoading = true;
    let giant = null;
    try {
      const { createSusanooReveal, SUSANOO_RISE_SECONDS } = await import('./susanoo-reveal.js');
      susanooRiseSeconds = SUSANOO_RISE_SECONDS;
      giant = await createSusanooReveal({ parent: getValley().group, texture: softTexture });
      if (state.cast.length < 2) await prepare();
      const sasuke = state.cast.find(actor => actor.side === 0);
      giant.state.group.position.copy(getValley().group.worldToLocal(sasuke.group.getWorldPosition(new THREE.Vector3())));
      state.susanooEntry = register('Sasuke Susanoo', 'susanoo', giant.state.group, 'susanoo');
      state.susanoo = giant;
      spaceGiants(true);
      giant.reset();
      await warmup?.(giant.state.group);
      state.prepared = true;
    } catch (error) {
      giant?.state.group.removeFromParent();
      state.susanooFailed = true;
      notify(`Susanoo unavailable: ${error.message}`);
      console.warn('[Valley Susanoo]', error);
    } finally { state.susanooLoading = false; }
  }

  function resetArrival() {
    state.started = performance.now();
    state.kuramaAge = -Infinity;
    state.kuramaCue = false;
    state.susanooAge = -Infinity;
    state.susanooCue = false;
    for (const giant of [state.susanoo, state.kurama]) if (giant) {
      giant.state.group.visible = false;
      giant.state.age = -Infinity;
      giant.state.carrier.position.set(0, 0, 0);
    }
    for (const actor of state.cast) {
      actor.group.position.copy(actor.landing);
      actor.group.visible = false;
      actor.landed = false;
      actor.lastElapsed = null;
      actor.turnElapsed = 0;
      actor.group.quaternion.copy(actor.standingRotation);
      actor.mixer?.setTime(0);
      if (!actor.effects) createEffects(actor);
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
        const landing = actor.group.parent.localToWorld(actor.landing.clone());
        const behind = landing.clone().sub(mainReference).setY(0).normalize();
        landing.addScaledVector(behind, 145 * (1 - eased));
        landing.y += Math.sin(progress * Math.PI) * 70 + 12 * (1 - eased);
        actor.group.position.copy(actor.group.parent.worldToLocal(landing));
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
    state.kurama.update(age, delta * (state.cinematic ? state.pairSpeeds?.[1] ?? 1 : 1), enabled, getQuality());
    pairSilhouette(state.kurama, 1, enabled);
    if (state.actorTimes[1] >= ARRIVAL_DURATION_SECONDS && !state.kuramaCue) {
      state.kuramaCue = true;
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
    state.susanoo.update(age, delta * (state.cinematic ? state.pairSpeeds?.[0] ?? 1 : 1), enabled, getQuality());
    pairSilhouette(state.susanoo, 0, enabled);
    if (state.actorTimes[0] >= ARRIVAL_DURATION_SECONDS && !state.susanooCue) state.susanooCue = true;
    if (enabled && state.cinematic && age >= 0 && age < 1.5) {
      camera.position.x += Math.sin(time * 0.024) * 0.045 * (1 - age / 1.5);
      camera.position.y += Math.sin(time * 0.03) * 0.03 * (1 - age / 1.5);
    }
  }
  function pairSilhouette(giant, side, enabled) {
    const landingAge = state.actorTimes[side] - ARRIVAL_DURATION_SECONDS;
    const envelope = enabled && landingAge >= 0 && landingAge < 1.2 ? Math.sin(Math.PI * landingAge / 1.2) ** 2 : 0;
    for (const mesh of giant.state.meshes) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!silhouetteMaterials.has(material)) silhouetteMaterials.set(material, material.emissiveIntensity);
      const base = side === 1 ? (enabled ? 0.35 : 0.08) : silhouetteMaterials.get(material);
      material.emissiveIntensity = base * (1 + envelope * 0.22);
    }
  }
  function stop() {
    restoreCamera();
    for (const giant of [state.kurama, state.susanoo]) if (giant) giant.state.group.visible = false;
    if (state.soundBoost > 0) setStormBoost(1);
    state.soundBoost = 0;
    state.active = false;
    state.pending = false;
    state.skipRequested = false;
    state.actorTimes.fill(-Infinity);
    for (const actor of state.cast) actor.group.visible = false;
  }
  function arm() {
    stop();
    getEnvironment().turn = null;
    camera.position.fromArray(CAMERA_START.position);
    player.feet.copy(camera.position).add(new THREE.Vector3(0, -1.7, 0));
    setCinematicMode(true);
    state.pending = true;
  }
  function start() {
    if (!getEnvironment().active || isBlocked()) return false;
    if (!state.prepared) { state.pending = true; return false; }
    restoreCamera();
    getEnvironment().turn = null;
    state.active = true;
    state.pending = false;
    state.started = performance.now();
    state.actorTimes.fill(-Infinity);
    resetArrival();
    const obstacles = [];
    const originalLook = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(100).add(camera.position);
    const panels = [...document.querySelectorAll('#model-hud, #debug-overlay, #tree-tool-help, #model-panel, #instructions, #pain-message, #itachi-message, #valley-position, #credits, #crosshair')]
      .map(element => [element, element.style.display]);
    panels.forEach(([element]) => { element.style.display = 'none'; });
    state.cinematic = { started: performance.now(), elapsed: 0, originalPosition: camera.position.clone(), originalRotation: camera.quaternion.clone(),
      originalFov: camera.fov, originalNear: camera.near, originalFar: camera.far,
      previousSafe: camera.position.clone(),
      originalLook, panels, obstacles, position: camera.position.clone(), look: originalLook.clone() };
    planEpicShots(state.cinematic);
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
    const giantEdit = ['susanoo', 'kurama'].includes(entry.kind);
    const previous = giantEdit ? { position: group.position.clone(), rotation: group.rotation.clone(), scale: group.scale.clone() } : null;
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
    if (giantEdit) {
      spaceGiants();
      if (!state.giantSpacing.separated) {
        group.position.copy(previous.position); group.rotation.copy(previous.rotation); group.scale.copy(previous.scale);
        spaceGiants(); sync(entry);
        notify(`${entry.name}: adjustment would overlap the other giant.`);
        return;
      }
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
        ...(['susanoo', 'kurama'].includes(entry.kind) ? { layoutVersion: layoutVersion(entry.duelId), ...giantPlacement(entry) } : {}),
        ...(actor ? { facingSpace: actor.legacyFacing ? 'world' : 'local' } : {}),
        scale: group.scale.toArray() };
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); notify(`Naruto Sasuke ${kind} placements saved.`); }
    catch { notify('Could not save Naruto Sasuke placements.'); }
  }
  function update(time, delta) {
    const blocked = isBlocked();
    if ((!getEnvironment().active || blocked) && (state.active || state.pending)) stop();
    if (state.pending && state.prepared && !blocked) {
      const earthquake = getAudio()?.earthquakeStartedAt;
      if (Number.isFinite(earthquake) && getAudioTime() >= earthquake + CINEMATIC_START_AFTER_EARTHQUAKE_SECONDS) start();
    }
    if (state.skipRequested && state.cinematic) { state.skipRequested = false; skip(); }
    if (state.pending && !state.cinematic) camera.position.fromArray(CAMERA_START.position);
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
        finishEpicCamera(delta);
      }
    }
  }
  prepare();
  return { state, arm, start, skip, stop, update, edit, save, entries, safeCamera, nextViewPoint, visibilityReport, adjustGiant, giantInfo, giantPlacement,
    afterRender,
    get cameraActive() { return !!state.cinematic; } };
}