import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const SUSANOO_RISE_SECONDS = 3.5;
export const SUSANOO_SHOT_SECONDS = 9;
export const MAX_EXTRA_POINT_LIGHTS = 1;

export async function createSusanooReveal({ parent, texture }) {
  const base = './susanoo-assets/';
  const bodyFile = 'SusanooPerfect_SasukeRinnegan.png';
  const eyeFile = 'T_CHR_SusanooPerfect_SasukeRinnegan_Eye_BC.tga.003.png';
  const missingTextures = [];
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (/^blob:/.test(url)) return base + bodyFile;
    if (/^data:/.test(url) || /\.fbx$/i.test(url)) return url;
    const name = decodeURIComponent(url).split(/[\\/]/).pop();
    if (/eye/i.test(name)) return base + encodeURIComponent(eyeFile);
    if (/susanoo.*\.(png|tga|jpg)$/i.test(name)) return base + bodyFile;
    return url;
  });
  manager.onError = url => { missingTextures.push(url); };
  manager.addHandler(/\.tga$/i, new THREE.TextureLoader(manager));
  const model = await new FBXLoader(manager).loadAsync(base + encodeURIComponent('SASUKE SUSANNO Idle.fbx'));
  const textures = new THREE.TextureLoader();
  const [bodyMap, eyeMap] = await Promise.all([bodyFile, eyeFile].map(file => textures.loadAsync(base + encodeURIComponent(file))));
  bodyMap.colorSpace = eyeMap.colorSpace = THREE.SRGBColorSpace;
  const clip = model.animations.find(animation => /idle|stand/i.test(animation.name)) || model.animations[0];
  const mixer = clip ? new THREE.AnimationMixer(model) : null;
  if (mixer) { mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play(); mixer.update(0); }
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const height = 650;
  const scale = height / bounds.getSize(new THREE.Vector3()).y;
  model.scale.multiplyScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  const group = new THREE.Group();
  group.name = 'Sasuke Susanoo';
  const carrier = new THREE.Group();
  carrier.add(model);
  group.add(carrier);
  const meshes = [], wings = [], shaders = [];
  let head = null;
  model.traverse(object => {
    if (object.isBone && /^head$/i.test(object.name)) head = object;
    if (object.isBone && /^[LR]_wing_bone01$/i.test(object.name)) wings.push({ bone: object, scale: object.scale.clone() });
    if (!object.isMesh) return;
    const originalGeometry = object.geometry;
    object.geometry = mergeVertices(originalGeometry);
    originalGeometry.dispose();
    meshes.push(object);
    object.frustumCulled = false;
    const convert = source => {
      const eyes = /eye/i.test(source.name + object.name) || object.geometry.attributes.position.count < 1000;
      const material = new THREE.MeshStandardMaterial({ color: eyes ? 0xd5a9ff : 0x9974cc,
        map: eyes ? eyeMap : bodyMap, normalMap: source.normalMap || null,
        roughnessMap: source.roughnessMap || null, metalnessMap: source.metalnessMap || null,
        emissiveMap: eyes ? eyeMap : bodyMap, emissive: eyes ? 0xae68f0 : 0x3f176b,
        emissiveIntensity: eyes ? 0.75 : 0.28, roughness: 0.7, metalness: 0.08,
        transparent: false, opacity: 1, depthWrite: true, depthTest: true, fog: false });
      material.map.colorSpace = THREE.SRGBColorSpace;
      if (material.emissiveMap) material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      material.onBeforeCompile = shader => {
        shader.uniforms.susanooEffects = { value: 1 };
        shader.fragmentShader = 'uniform float susanooEffects;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
          'outgoingLight += vec3(0.42, 0.12, 0.8) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.5) * 0.65 * susanooEffects;\n#include <opaque_fragment>');
        shaders.push(shader);
      };
      material.customProgramCacheKey = () => 'susanoo-solid-violet-rim';
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(convert) : convert(object.material);
  });
  const state = { group, carrier, model, meshes, height, clip: clip?.name || null,
    animationCount: model.animations.length, missingTextures, textures: [bodyMap, eyeMap],
    effects: null, age: -Infinity, time: 0, progress: 0, ready: true };
  const box = new THREE.Box3(), keepOut = new THREE.Box3(), size = new THREE.Vector3();
  const inverse = new THREE.Matrix4(), transform = new THREE.Matrix4(), cached = new THREE.Box3();
  const rotation = new THREE.Quaternion(), current = new THREE.Quaternion();
  const face = new THREE.Vector3(), direction = new THREE.Vector3(), boundary = new THREE.Vector3();
  const volumeRay = new THREE.Ray();
  let boundsAt = -Infinity;

  function facePosition(target) {
    carrier.updateMatrixWorld(true);
    if (head) head.getWorldPosition(target);
    else target.set(0, height * 0.82, 0).applyMatrix4(carrier.matrixWorld);
    return target;
  }
  function faceDirection(target) { return target.set(0, 0, 1).transformDirection(group.matrixWorld); }
  function cameraVolume() {
    group.updateWorldMatrix(true, true);
    group.getWorldQuaternion(current);
    if (boundsAt === -Infinity) {
      carrier.updateMatrixWorld(true);
      cached.setFromObject(model, true);
      cached.expandByVector(cached.getSize(size).multiplyScalar(0.06));
      inverse.copy(carrier.matrixWorld).invert();
      rotation.copy(current);
      boundsAt = state.time;
    }
    transform.multiplyMatrices(carrier.matrixWorld, inverse);
    box.copy(cached).applyMatrix4(transform);
    keepOut.copy(box).expandByVector(box.getSize(size).multiplyScalar(0.15));
    return { body: box, keepOut };
  }
  function protectCamera(position) {
    const volume = cameraVolume();
    facePosition(face);
    if (volume.keepOut.containsPoint(position)) {
      volume.keepOut.getCenter(boundary);
      direction.subVectors(position, boundary);
      if (direction.lengthSq() < 0.01) faceDirection(direction);
      volumeRay.set(boundary, direction.normalize());
      if (volumeRay.intersectBox(volume.keepOut, face)) position.copy(face).addScaledVector(direction, 4);
      facePosition(face);
    }
    direction.subVectors(position, face);
    if (direction.length() < 15) {
      if (direction.lengthSq() < 0.001) faceDirection(direction);
      position.copy(face).addScaledVector(direction.normalize(), 16);
    }
    return position;
  }
  function stop() {
    group.visible = false;
    if (!state.effects) return;
    state.effects.root.removeFromParent();
    state.effects.root.traverse(object => {
      object.geometry?.dispose(); object.material?.dispose();
      if (object.isInstancedMesh) object.dispose();
    });
    state.effects = null;
  }
  function reset() {
    stop();
    state.time = 0; state.age = -Infinity; state.progress = 0;
    carrier.position.set(0, 0, 0);
    mixer?.setTime(0);
    const root = new THREE.Group();
    root.name = 'Susanoo removable chakra burst';
    const points = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0x9853ed,
      map: texture, transparent: true, opacity: 0.6, size: height * 0.026,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    points.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(128 * 3), 3));
    points.frustumCulled = false;
    const smoke = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0x26366e,
      map: texture, transparent: true, opacity: 0.35, size: height * 0.09, depthWrite: false, fog: false }));
    smoke.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(32 * 3), 3));
    smoke.frustumCulled = false;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 64), new THREE.MeshBasicMaterial({ color: 0x9457d6,
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -24.8;
    const column = new THREE.Mesh(new THREE.CylinderGeometry(8, 24, height * 0.8, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x552599, side: THREE.DoubleSide, transparent: true, opacity: 0.1,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    column.position.y = height * 0.4 - 25;
    const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0x88929b,
      map: texture, size: 12, transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
    dust.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3));
    dust.frustumCulled = false;
    const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3, 0), new THREE.MeshStandardMaterial({ color: 0x646c77, roughness: 1 }), 12);
    rocks.frustumCulled = false;
    const rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x996cde,
      transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    rain.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 6), 3));
    rain.frustumCulled = false;
    root.add(points, smoke, ring, column, dust, rocks, rain);
    group.add(root);
    state.effects = { root, points, smoke, ring, column, dust, rocks, rain,
      seeds: Float32Array.from({ length: 128 * 4 }, () => Math.random()) };
  }
  const dummy = new THREE.Object3D();
  function update(age, delta, enabled, quality) {
    state.age = age;
    group.visible = age >= 0;
    if (age < 0 || !state.effects) return;
    state.time += Math.min(delta, 0.05);
    const progress = THREE.MathUtils.smootherstep(Math.min(age / SUSANOO_RISE_SECONDS, 1), 0, 1);
    state.progress = progress;
    carrier.position.set(0, -height * 1.2 * (1 - progress), 0);
    mixer?.update(Math.min(delta, 0.05));
    for (const wing of wings) wing.bone.scale.copy(wing.scale).multiplyScalar(0.6 + progress * 0.4);
    if (!mixer) model.scale.y = scale * (1 + Math.sin(state.time * 0.8) * 0.005);
    for (const shader of shaders) shader.uniforms.susanooEffects.value = enabled ? 1 : 0;
    const effects = state.effects;
    effects.root.visible = enabled;
    effects.points.geometry.setDrawRange(0, quality < 0.7 ? 40 : 128);
    effects.smoke.geometry.setDrawRange(0, quality < 0.7 ? 10 : 32);
    for (const [points, wide] of [[effects.points, false], [effects.smoke, true]]) {
      const positions = points.geometry.attributes.position;
      for (let index = 0; index < positions.count; index++) {
        const seed = index * 4;
        const phase = THREE.MathUtils.euclideanModulo(age * (wide ? 0.12 : 0.23) + effects.seeds[seed], 1);
        const angle = effects.seeds[seed + 1] * Math.PI * 2;
        const radius = height * (0.12 + effects.seeds[seed + 2] * 0.55);
        positions.setXYZ(index, Math.cos(angle) * radius, phase * height, Math.sin(angle) * radius * 0.45);
      }
      positions.needsUpdate = true;
    }
    const burst = Math.max(0, 1 - age / 2.5);
    effects.column.visible = effects.ring.visible = effects.dust.visible = effects.rocks.visible = burst > 0;
    effects.column.material.opacity = burst * 0.11;
    effects.ring.scale.setScalar(10 + age * 100);
    effects.ring.material.opacity = burst * 0.35;
    const positions = effects.dust.geometry.attributes.position;
    for (let index = 0; index < positions.count; index++) {
      const angle = index * 2.4, radius = age * (22 + index);
      positions.setXYZ(index, Math.cos(angle) * radius, -25 + Math.max(0, age * 65 - 25 * age * age), Math.sin(angle) * radius);
    }
    positions.needsUpdate = true;
    effects.rocks.count = quality < 0.7 ? 4 : 12;
    for (let index = 0; index < effects.rocks.count; index++) {
      dummy.position.set(Math.cos(index * 2.4) * age * (30 + index), -25 + Math.max(0, age * (70 + index) - 30 * age * age), Math.sin(index * 2.4) * age * (30 + index));
      dummy.rotation.set(age + index, index, age * 0.7); dummy.updateMatrix();
      effects.rocks.setMatrixAt(index, dummy.matrix);
    }
    effects.rocks.instanceMatrix.needsUpdate = true;
    effects.rain.visible = age < 6;
    effects.rain.material.opacity = 0.13 * (1 - THREE.MathUtils.smoothstep(age, 3.5, 6));
    effects.rain.geometry.setDrawRange(0, quality < 0.7 ? 32 : 96);
    const rainPositions = effects.rain.geometry.attributes.position;
    for (let index = 0; index < 48; index++) {
      const offset = index * 4;
      const x = (effects.seeds[offset] - 0.5) * height;
      const z = (effects.seeds[offset + 1] - 0.5) * height * 0.7;
      const y = THREE.MathUtils.euclideanModulo(effects.seeds[offset + 2] - age * 0.8, 1) * height;
      rainPositions.setXYZ(index * 2, x, y, z);
      rainPositions.setXYZ(index * 2 + 1, x - 1, y - 10, z);
    }
    rainPositions.needsUpdate = true;
  }
  group.visible = false;
  parent.add(group);
  try { cameraVolume(); }
  catch (error) { group.removeFromParent(); throw error; }
  return { state, reset, update, stop, facePosition, faceDirection, cameraVolume, protectCamera };
}