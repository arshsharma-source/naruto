import * as THREE from 'three';
import { createKuramaReveal, KURAMA_SHOT_SECONDS, KURAMA_HOLD_SECONDS,
  KURAMA_CAMERA_SHAKE_SECONDS, STORM_SOUND_BOOST_PERCENT } from './kurama-reveal.js';

export const CAMERA_TURN_SECONDS = 1.5;
export const LOOK_DIRECTION_DEGREES = 11.3;
export const LOOK_PITCH_DEGREES = 5;
export const ARRIVAL_DELAY_SECONDS = 3;
export const ARRIVAL_DURATION_SECONDS = 2;
export const MAX_POINT_LIGHTS_FOR_AURAS = 2;
export const CINEMATIC_START_AFTER_EARTHQUAKE_SECONDS = 5;
export const SHOT_1_SECONDS = 3;
export const SHOT_2_SECONDS = 6;
export const SHOT_3_SECONDS = 6;
export const SHOT_4_SECONDS = 6;
export const SHOT_5_SECONDS = 4;
export const NARUTO_DELAY_AFTER_SASUKE_SECONDS = 4;
export const SLOW_MOTION_SPEED = 0.4;
export const SLOW_MOTION_SECONDS = 0.8;
export const RETURN_TO_PLAYER_SECONDS = 1.5;
const STORAGE_KEY = 'genjutsu.valleyDuel.v1';

export function createValleyDuel({ scene, camera, player, characters, loader, getEnvironment,
  getValley, getQuality, getAudio, getAudioTime, getObstacles, setCinematicMode, requestLightning, setStormBoost, isBlocked, notify }) {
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
  const kuramaFace = new THREE.Vector3();
  const kuramaFacing = new THREE.Vector3();
  const kuramaCamera = new THREE.Vector3();
  const kuramaLow = new THREE.Vector3();
  const revealStart = SHOT_1_SECONDS + SHOT_2_SECONDS + SHOT_3_SECONDS + SHOT_4_SECONDS;
  const shotDuration = SHOT_1_SECONDS + SHOT_2_SECONDS + SHOT_3_SECONDS + SHOT_4_SECONDS + SHOT_5_SECONDS;
  const ease = value => THREE.MathUtils.smootherstep(THREE.MathUtils.clamp(value, 0, 1), 0, 1);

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
    const cinematic = state.cinematic;
    const obstacles = state.kurama?.state.group.visible && (state.shot === 'kurama' || state.shot === 5)
      ? cinematic.obstacles.concat(state.kurama.state.meshes) : cinematic.obstacles;
    cameraDirection.subVectors(position, target);
    const distance = cameraDirection.length();
    if (distance > 0.1) {
      cameraRay.set(target, cameraDirection.multiplyScalar(1 / distance));
      cameraRay.far = distance + 4;
      const hit = cameraRay.intersectObjects(obstacles, false)[0];
      if (hit && hit.distance < distance + 4) position.copy(target).addScaledVector(cameraDirection, Math.max(8, hit.distance - 8));
    }
    cameraDirection.subVectors(position, from);
    const travel = cameraDirection.length();
    if (travel > 0.001) {
      cameraRay.set(from, cameraDirection.multiplyScalar(1 / travel));
      cameraRay.far = travel + 3;
      const hit = cameraRay.intersectObjects(obstacles, false)[0];
      if (hit && hit.distance <= travel + 3) {
        cameraNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        if (cameraNormal.dot(cameraDirection) > 0) cameraNormal.negate();
        position.copy(hit.point).addScaledVector(cameraNormal, 6);
      }
    }
  }

  function restoreCamera() {
    const cinematic = state.cinematic;
    if (!cinematic) return;
    camera.position.copy(cinematic.originalPosition);
    camera.quaternion.copy(cinematic.originalRotation);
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
    cinematic.elapsed += Math.min(delta, 0.05);
    const age = cinematic.elapsed;
    const elapsed = age - RETURN_TO_PLAYER_SECONDS;
    const extraDuration = state.kurama ? KURAMA_SHOT_SECONDS + KURAMA_HOLD_SECONDS : 0;
    state.kuramaAge = elapsed - revealStart;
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
    } else if (state.kurama && elapsed < revealStart + extraDuration) {
      shot = 'kurama';
      progress = ease((elapsed - revealStart) / KURAMA_SHOT_SECONDS);
      const naruto = state.cast.find(actor => actor.side === 1);
      const height = naruto.height * naruto.group.scale.y;
      naruto.group.getWorldPosition(kuramaLow);
      kuramaLow.addScaledVector(front, height * 1.65).addScaledVector(across, height * 0.3);
      kuramaLow.y += height * 0.15;
      state.kurama.facePosition(kuramaFace);
      state.kurama.faceDirection(kuramaFacing);
      const size = state.kurama.state.height * state.kurama.state.group.scale.x;
      kuramaCamera.copy(rightFoot).addScaledVector(across, -Math.max(separation * 1.6, size * 0.26));
      kuramaCamera.y += height * 2.6;
      cameraCandidate.lerpVectors(kuramaLow, kuramaCamera, progress);
      cameraCandidate.y += Math.sin(progress * Math.PI) * height;
      cameraTarget.copy(rightFoot); cameraTarget.y += height * 0.6;
      cameraTarget.lerp(kuramaFace, progress);
    } else {
      shot = 5;
      progress = (elapsed - revealStart - extraDuration) / SHOT_5_SECONDS;
      cameraCandidate.copy(shotCenter).addScaledVector(front, separation * THREE.MathUtils.lerp(1.9, 4.5, ease(progress)));
      cameraCandidate.y += THREE.MathUtils.lerp(30, 110, ease(progress));
      cameraTarget.copy(shotCenter); cameraTarget.y -= THREE.MathUtils.lerp(30, 80, ease(progress));
    }
    if (state.shot !== shot) {
      state.shot = shot;
      if (shot === 1 || shot === 4) requestLightning();
    }
    cinematic.position.lerp(cameraCandidate, 1 - Math.exp(-delta * 1.7));
    cinematic.look.lerp(cameraTarget, 1 - Math.exp(-delta * 2.3));
    clipCamera(cinematic.position, cinematic.look, camera.position);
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
        group.add(model);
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
          landing: group.position.clone(), landed: false, effects: null, edited: !!saved[specification.id] };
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

  function resetArrival() {
    state.started = performance.now();
    state.kuramaAge = -Infinity;
    state.kuramaCue = false;
    state.kurama?.reset(state.cast.find(actor => actor.side === 1));
    for (const actor of state.cast) {
      if (!actor.edited) actor.landing.copy(landingPoint(heads[actor.side].group));
      actor.group.position.copy(actor.landing);
      actor.group.visible = false;
      actor.landed = false;
      actor.lastElapsed = null;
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
        actor.landed = true;
      }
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
    const strength = age >= 0 && age < 6
      ? THREE.MathUtils.smoothstep(age, 0, 0.4) * (1 - THREE.MathUtils.smoothstep(age, 3, 6)) : 0;
    if (Math.abs((state.soundBoost || 0) - strength) > 0.015 || (strength === 0 && state.soundBoost > 0)) {
      setStormBoost(1 + strength * STORM_SOUND_BOOST_PERCENT / 100);
      state.soundBoost = strength;
    }
    for (const actor of state.cast) {
      if (!actor.effects) continue;
      actor.effects.points.material.opacity = 0.7 * (1 + strength * (actor.side === 1 ? 0.65 : 0.4));
      actor.effects.glow.material.opacity = (actor.side === 1 ? 0.24 : 0.28) * (1 + strength * 0.6);
    }
    if (enabled && state.cinematic && age >= 0 && age < KURAMA_CAMERA_SHAKE_SECONDS) {
      const amount = 0.045 * (1 - age / KURAMA_CAMERA_SHAKE_SECONDS);
      camera.position.x += Math.sin(time * 0.024) * amount;
      camera.position.y += Math.sin(time * 0.031) * amount * 0.7;
    }
  }
  function stop() {
    restoreCamera();
    state.kurama?.stop();
    if (state.soundBoost > 0) setStormBoost(1);
    state.soundBoost = 0;
    state.active = false;
    state.pending = false;
    state.actorTimes.fill(-Infinity);
    for (const actor of state.cast) { actor.group.visible = false; removeEffects(actor); }
  }
  function arm() {
    stop();
    state.pending = true;
  }
  function start() {
    if (!getEnvironment().active || isBlocked()) return false;
    if (!state.ready) { state.pending = true; prepare(); return false; }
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
        if (state.cast.some(actor => actor.group === parent) || parent === state.kurama?.state.group) return;
        parent = parent.parent;
      }
      obstacles.push(object);
    });
    const originalLook = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(100).add(camera.position);
    const panels = [...document.querySelectorAll('#model-hud, #debug-overlay, #tree-tool-help, #model-panel, #instructions, #pain-message, #itachi-message, #valley-position, #credits, #crosshair')]
      .map(element => [element, element.style.display]);
    panels.forEach(([element]) => { element.style.display = 'none'; });
    const bounds = new THREE.Box3();
    for (const child of getValley().group.children) {
      if (child !== state.kurama?.state.group) bounds.union(new THREE.Box3().setFromObject(child));
    }
    state.cinematic = { started: performance.now(), elapsed: 0, originalPosition: camera.position.clone(), originalRotation: camera.quaternion.clone(),
      originalLook, panels, obstacles, position: camera.position.clone(), look: originalLook.clone(),
      clearance: Math.max(100, bounds.max.y - Math.min(camera.position.y, bounds.min.y) + 100) };
    setCinematicMode(true);
    return true;
  }
  function skip() {
    if (!getEnvironment().active || isBlocked()) return;
    if (!state.cinematic && !start()) return;
    state.actorTimes.fill(10);
    updateCast(performance.now(), 0);
    state.kuramaAge = 20;
    state.kuramaCue = true;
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
    if (actor) { actor.landing.copy(group.position); actor.edited = true; }
    sync(entry);
    notify(`${entry.name} adjusted; press 9 to save.`);
  }
  function save(kind) {
    for (const entry of entries) {
      if ((kind === 'button') !== (entry.kind === 'button')) continue;
      const group = entry.group;
      const actor = state.cast.find(candidate => candidate.entry === entry);
      saved[entry.duelId] = { position: (actor ? actor.landing : group.position).toArray(), rotation: [group.rotation.x, group.rotation.y, group.rotation.z],
        scale: group.scale.toArray() };
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); notify(`Naruto Sasuke ${kind} placements saved.`); }
    catch { notify('Could not save Naruto Sasuke placements.'); }
  }
  function update(time, delta) {
    const blocked = isBlocked();
    if ((!getEnvironment().active || blocked) && (state.active || state.pending)) stop();
    if (state.pending && state.ready && !blocked) {
      const earthquake = getAudio()?.earthquakeStartedAt;
      if (Number.isFinite(earthquake) && getAudioTime() >= earthquake + CINEMATIC_START_AFTER_EARTHQUAKE_SECONDS) start();
    }
    if (!state.active) return;
    if (state.cinematic) updateCinematic(time, delta);
    else {
      for (let side = 0; side < state.actorTimes.length; side++) state.actorTimes[side] += delta;
      state.kuramaAge += delta;
    }
    if (state.ready) {
      updateCast(time, delta);
      updateKurama(time, delta);
    }
  }
  prepare();
  return { state, arm, start, skip, stop, update, edit, save, entries, get cameraActive() { return !!state.cinematic; } };
}