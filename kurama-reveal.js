import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export const KURAMA_RISE_SECONDS = 3;
export const KURAMA_REVEAL_SECONDS = 3.5;
export const KURAMA_ORBIT_SECONDS = 5;
export const KURAMA_FACE_SECONDS = 3.5;
export const KURAMA_SHOT_SECONDS = KURAMA_REVEAL_SECONDS + KURAMA_ORBIT_SECONDS + KURAMA_FACE_SECONDS;
export const KURAMA_HOLD_SECONDS = 1;
export const KURAMA_KEEP_OUT_MARGIN_PERCENT = 30;
export const KURAMA_MIN_CAMERA_DISTANCE = 15;
export const KURAMA_CAMERA_FOV_DEGREES = 45;
export const KURAMA_START_SCALE_PERCENT = 70;
export const KURAMA_CAMERA_SHAKE_SECONDS = 1.5;
export const STORM_SOUND_BOOST_PERCENT = 20;
export const MAX_EXTRA_POINT_LIGHTS = 1;

export async function createKuramaReveal({ loader, parent, texture }) {
  const gltf = await loader.loadAsync('./kurama.glb');
  const model = gltf.scene;
  const clip = gltf.animations.find(animation => animation.name === 'Armature|stand') ||
    gltf.animations.find(animation => /idle|stand|wait/i.test(animation.name)) || gltf.animations[0];
  const mixer = clip ? new THREE.AnimationMixer(model) : null;
  if (mixer) { mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play(); mixer.update(0); }
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const headAnchor = model.getObjectByName('Head_028')?.getWorldPosition(new THREE.Vector3()) || center;
  const height = 720;
  const scale = height / (bounds.max.y - bounds.min.y);
  const group = new THREE.Group();
  group.name = 'Kurama chakra form';
  const carrier = new THREE.Group();
  carrier.name = 'Kurama reveal';
  group.add(carrier);
  carrier.add(model);
  model.scale.multiplyScalar(scale);
  model.position.set(-headAnchor.x * scale, -bounds.min.y * scale, -headAnchor.z * scale);
  parent.add(group);
  const meshes = [], bodyShaders = [];
  const head = model.getObjectByName('Head_028');
  const mouth = model.getObjectByName('Mouth_032');
  const tails = [];
  model.traverse(object => {
    if (object.isBone && /^Tail\d*_/.test(object.name)) tails.push({ bone: object, rotation: object.rotation.clone() });
    if (object.isMesh) meshes.push(object);
  });
  for (const mesh of meshes) {
    if (!/claw|teeth|tooth|fang|nail/i.test(mesh.name)) {
      const geometry = mesh.geometry.clone();
      geometry.deleteAttribute('normal');
      geometry.deleteAttribute('tangent');
      const welded = mergeVertices(geometry, 0.0001);
      mesh.geometry = toCreasedNormals(welded, Math.PI / 3);
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
      geometry.dispose();
      welded.dispose();
    }
    const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const material = new THREE.MeshStandardMaterial({ color: source.color.clone().lerp(new THREE.Color(0xf6b56c), 0.18),
      map: source.map, emissiveMap: source.map,
      emissive: 0xd96d16, emissiveIntensity: 0.35, roughness: 0.72, metalness: 0,
      transparent: false, opacity: 1, depthWrite: true, depthTest: true, fog: false });
    material.onBeforeCompile = shader => {
      shader.uniforms.kuramaEffects = { value: 1 };
      shader.fragmentShader = 'uniform float kuramaEffects;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        `outgoingLight += vec3(0.65, 0.22, 0.025) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 5.0) * 0.55 * kuramaEffects;
        #ifdef USE_MAP
          float eyeMask = smoothstep(0.3, 0.55, sampledDiffuseColor.r)
            * (1.0 - smoothstep(0.15, 0.3, sampledDiffuseColor.g))
            * (1.0 - smoothstep(0.15, 0.3, sampledDiffuseColor.b));
          outgoingLight += vec3(0.9, 0.07, 0.008) * eyeMask * kuramaEffects;
        #endif
        #include <opaque_fragment>`);
      bodyShaders.push(shader);
    };
    material.customProgramCacheKey = () => 'kurama-solid-chakra-body';
    mesh.material = material;
    mesh.renderOrder = 0;
    mesh.frustumCulled = false;
  }
  group.visible = false;
  const face = new THREE.Vector3();
  const muzzle = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const state = { group, carrier, model, mixer, clip: clip?.name ?? null, animationCount: gltf.animations.length,
    eyesAdded: false, texturedEyeGlow: true, meshes, height, effects: null, progress: 0, revealed: false, age: -Infinity, motionTime: 0 };
  group.updateWorldMatrix(true, true);
  const poseBounds = new THREE.Box3();
  const poseInverse = new THREE.Matrix4();
  const poseTransform = new THREE.Matrix4();
  const poseRotation = new THREE.Quaternion();
  const currentRotation = new THREE.Quaternion();
  let poseTime = -Infinity;
  const bodyBounds = new THREE.Box3();
  const keepOutBounds = new THREE.Box3();
  const boundsSize = new THREE.Vector3();
  const boundsCenter = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const boundary = new THREE.Vector3();
  const volumeRay = new THREE.Ray();
  const restScale = model.scale.clone();
  const swayBones = [...(head ? [{ bone: head, offset: 0, head: true }] : []), ...tails.map(tail => ({ bone: tail.bone, offset: 0, head: false }))];

  function cameraVolume() {
    group.updateWorldMatrix(true, true);
    group.getWorldQuaternion(currentRotation);
    if (state.motionTime - poseTime >= 0.25 || poseTime === -Infinity || currentRotation.angleTo(poseRotation) > 0.0001) {
      carrier.updateMatrixWorld(true);
      poseBounds.setFromObject(model, true);
      poseBounds.expandByVector(poseBounds.getSize(boundsSize).multiplyScalar(0.01));
      poseInverse.copy(carrier.matrixWorld).invert();
      poseRotation.copy(currentRotation);
      poseTime = state.motionTime;
    }
    poseTransform.multiplyMatrices(carrier.matrixWorld, poseInverse);
    bodyBounds.copy(poseBounds).applyMatrix4(poseTransform);
    keepOutBounds.copy(bodyBounds).expandByVector(bodyBounds.getSize(boundsSize).multiplyScalar(KURAMA_KEEP_OUT_MARGIN_PERCENT / 200));
    return { body: bodyBounds, keepOut: keepOutBounds };
  }
  function protectCamera(position) {
    const { keepOut } = cameraVolume();
    facePosition(face);
    if (keepOut.containsPoint(position)) {
      if (keepOut.containsPoint(face)) boundsCenter.copy(face);
      else keepOut.getCenter(boundsCenter);
      outward.subVectors(position, boundsCenter);
      if (outward.lengthSq() < 0.0001) faceDirection(outward);
      volumeRay.set(boundsCenter, outward.normalize());
      if (volumeRay.intersectBox(keepOut, boundary)) position.copy(boundary).addScaledVector(outward, 4);
    }
    outward.subVectors(position, face);
    if (outward.length() < KURAMA_MIN_CAMERA_DISTANCE) {
      if (outward.lengthSq() < 0.0001) faceDirection(outward);
      position.copy(face).addScaledVector(outward.normalize(), KURAMA_MIN_CAMERA_DISTANCE + 1);
    }
    return position;
  }

  function facePosition(target) {
    group.updateMatrixWorld(true);
    if (head) head.getWorldPosition(target);
    else target.set(0, height * 0.78, 0).applyMatrix4(carrier.matrixWorld);
    return target;
  }
  function faceDirection(target) {
    if (head && mouth) {
      head.getWorldPosition(face); mouth.getWorldPosition(muzzle);
      target.subVectors(muzzle, face).setY(0);
      if (target.lengthSq() > 0.001) return target.normalize();
    }
    return target.set(0, 0, 1).transformDirection(group.matrixWorld);
  }
  function disposeEffects() {
    if (!state.effects) return;
    state.effects.rain?.removeFromParent();
    state.effects.rain?.geometry.dispose();
    state.effects.rain?.material.dispose();
    state.effects.root.removeFromParent();
    state.effects.root.traverse(object => { object.geometry?.dispose(); object.material?.dispose(); });
    state.effects = null;
  }
  function reset(naruto) {
    disposeEffects();
    group.visible = false;
    state.revealed = false; state.age = -Infinity; state.progress = 0;
    state.motionTime = 0;
    poseTime = -Infinity;
    for (const sway of swayBones) { sway.bone.rotation.z -= sway.offset; sway.offset = 0; }
    model.scale.copy(restScale);
    carrier.position.y = -height * 0.8;
    carrier.scale.setScalar(KURAMA_START_SCALE_PERCENT / 100);
    mixer?.setTime(0);
    const root = new THREE.Group();
    root.name = 'Kurama chakra particles and glow';
    const particles = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xf6a631,
      size: height * 0.027, map: texture, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false, toneMapped: false }));
    particles.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    particles.frustumCulled = false;
    const wisps = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xd7750e,
      size: height * 0.12, map: texture, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false, toneMapped: false }));
    wisps.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    wisps.frustumCulled = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xf1901e, map: texture,
      transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    glow.position.y = height * 0.5;
    glow.scale.set(height * 0.9, height * 1.2, 1);
    root.add(particles, wisps, glow);
    carrier.add(root);
    const rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xe9a34a,
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    rain.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
    rain.frustumCulled = false;
    rain.name = 'Kurama light on rain near Naruto';
    naruto.group.add(rain);
    state.effects = { root, particles, wisps, glow, rain, narutoHeight: naruto.height,
      seeds: Float32Array.from({ length: 240 * 4 }, () => Math.random()) };
  }
  function update(age, delta, enabled, quality) {
    state.age = age;
    group.visible = age >= 0;
    if (age < 0 || !state.effects) return;
    state.revealed = true;
    state.progress = THREE.MathUtils.smootherstep(Math.min(age / KURAMA_RISE_SECONDS, 1), 0, 1);
    carrier.position.y = -height * 0.8 * (1 - state.progress);
    carrier.scale.setScalar(THREE.MathUtils.lerp(KURAMA_START_SCALE_PERCENT / 100, 1, state.progress));
    for (const mesh of meshes) {
      mesh.material.emissiveIntensity = enabled ? 0.35 : 0.08;
    }
    for (const shader of bodyShaders) shader.uniforms.kuramaEffects.value = enabled ? 1 : 0;
    state.motionTime += Math.min(delta, 0.05);
    for (const sway of swayBones) sway.bone.rotation.z -= sway.offset;
    mixer?.update(Math.min(delta, 0.05));
    model.scale.y = restScale.y * (1 + Math.sin(state.motionTime * 0.9) * 0.004);
    for (const [index, sway] of swayBones.entries()) {
      sway.offset = Math.sin(state.motionTime * (sway.head ? 0.3 : 0.45) + index * 0.4) * (sway.head ? 0.012 : 0.006);
      sway.bone.rotation.z += sway.offset;
    }
    if (!mixer && !swayBones.length) model.rotation.y = Math.sin(state.motionTime * 0.25) * 0.02;
    const effects = state.effects;
    effects.root.visible = enabled;
    effects.particles.geometry.setDrawRange(0, quality < 0.7 ? 32 : 96);
    effects.wisps.geometry.setDrawRange(0, quality < 0.7 ? 6 : 16);
    for (const [points, wide] of [[effects.particles, false], [effects.wisps, true]]) {
      const positions = points.geometry.attributes.position;
      for (let index = 0; index < positions.count; index++) {
        const seed = index * 4;
        const phase = THREE.MathUtils.euclideanModulo(age * (wide ? 0.13 : 0.24) + effects.seeds[seed], 1);
        const angle = effects.seeds[seed + 1] * Math.PI * 2 + phase * 0.4;
        const radius = height * (0.18 + effects.seeds[seed + 2] * 0.38) * (1 + Math.exp(-age * 0.8) * 0.5);
        positions.setXYZ(index, Math.cos(angle) * radius + phase * height * 0.2,
          phase * height * 1.15, Math.sin(angle) * radius);
      }
      positions.needsUpdate = true;
    }
    const warmth = age < 6 ? 1 - THREE.MathUtils.smoothstep(age, 3, 6) : 0;
    effects.rain.visible = enabled && warmth > 0;
    effects.rain.material.opacity = warmth * 0.18;
    effects.rain.geometry.setDrawRange(0, quality < 0.7 ? 40 : 128);
    const positions = effects.rain.geometry.attributes.position;
    for (let index = 0; index < 64; index++) {
      const height = effects.narutoHeight;
      const x = (effects.seeds[index * 4] - 0.5) * height * 2;
      const z = (effects.seeds[index * 4 + 1] - 0.5) * height * 1.4;
      const y = THREE.MathUtils.euclideanModulo(effects.seeds[index * 4 + 2] - age * 0.7, 1) * height * 2;
      positions.setXYZ(index * 2, x, y, z);
      positions.setXYZ(index * 2 + 1, x - 0.25, y - 2.2, z);
    }
    positions.needsUpdate = true;
  }
  function stop() {
    group.visible = false;
    disposeEffects();
    state.revealed = false;
  }
  return { state, reset, update, stop, facePosition, faceDirection, cameraVolume, protectCamera, forward };
}