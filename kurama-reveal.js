import * as THREE from 'three';

export const KURAMA_RISE_SECONDS = 3;
export const KURAMA_SHOT_SECONDS = 8;
export const KURAMA_HOLD_SECONDS = 1.5;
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
  const meshes = [], shells = [], shaders = [], bodyShaders = [];
  const head = model.getObjectByName('Head_028');
  const mouth = model.getObjectByName('Mouth_032');
  const tails = [];
  model.traverse(object => {
    if (object.isBone && /^Tail\d*_/.test(object.name)) tails.push({ bone: object, rotation: object.rotation.clone() });
    if (object.isMesh) meshes.push(object);
  });
  for (const mesh of meshes) {
    const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const material = new THREE.MeshStandardMaterial({ color: 0xf3a329,
      map: source.map, emissiveMap: source.map,
      emissive: 0xe8750b, emissiveIntensity: 0.65, roughness: 0.62, metalness: 0,
      transparent: true, opacity: 0.62, depthWrite: true, fog: false });
    material.onBeforeCompile = shader => {
      shader.uniforms.kuramaEffects = { value: 1 };
      shader.fragmentShader = 'uniform float kuramaEffects;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight += vec3(0.9, 0.28, 0.015) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.4) * 0.8 * kuramaEffects;\n#include <opaque_fragment>');
      bodyShaders.push(shader);
    };
    material.customProgramCacheKey = () => 'kurama-chakra-body';
    mesh.material = material;
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    const shellMaterial = new THREE.MeshBasicMaterial({ color: 0xf58a18, transparent: true, opacity: 0.14,
      side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    shellMaterial.onBeforeCompile = shader => {
      shader.uniforms.kuramaTime = { value: 0 };
      shader.vertexShader = 'varying vec3 kuramaPosition;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += normal * 0.06; kuramaPosition = position;');
      shader.fragmentShader = 'uniform float kuramaTime; varying vec3 kuramaPosition;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        'diffuseColor.a *= 0.72 + 0.18 * sin(kuramaPosition.y * 1.5 - kuramaTime * 0.7 + sin(kuramaPosition.x));\n#include <opaque_fragment>');
      shaders.push(shader);
    };
    shellMaterial.customProgramCacheKey = () => 'kurama-flowing-shell';
    const shell = mesh.clone(false);
    shell.name = 'Kurama soft chakra shell';
    shell.material = shellMaterial;
    shell.renderOrder = 6;
    shell.raycast = () => {};
    if (mesh.isSkinnedMesh) shell.bind(mesh.skeleton, mesh.bindMatrix);
    mesh.parent.add(shell);
    shells.push(shell);
  }
  group.visible = false;
  const face = new THREE.Vector3();
  const muzzle = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const state = { group, carrier, model, mixer, clip: clip?.name ?? null, animationCount: gltf.animations.length,
    eyesAdded: false, meshes, shells, height, effects: null, progress: 0, revealed: false, age: -Infinity };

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
    carrier.position.y = -height * 0.8;
    carrier.scale.setScalar(KURAMA_START_SCALE_PERCENT / 100);
    mixer?.setTime(0);
    const root = new THREE.Group();
    root.name = 'Kurama chakra particles and glow';
    const particles = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xf6a631,
      size: height * 0.027, map: texture, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false, toneMapped: false }));
    particles.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(240 * 3), 3));
    particles.frustumCulled = false;
    const wisps = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xd7750e,
      size: height * 0.12, map: texture, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false, toneMapped: false }));
    wisps.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 3), 3));
    wisps.frustumCulled = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xf1901e, map: texture,
      transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    glow.position.y = height * 0.5;
    glow.scale.set(height * 1.8, height * 2.2, 1);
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
    const fade = THREE.MathUtils.smoothstep(age, 0, 0.8);
    for (const mesh of meshes) {
      mesh.material.opacity = fade * (enabled ? 0.62 : 0.5);
      mesh.material.emissiveIntensity = enabled ? 0.65 : 0.12;
    }
    for (const shader of bodyShaders) shader.uniforms.kuramaEffects.value = enabled ? 1 : 0;
    for (const shell of shells) shell.visible = enabled;
    for (const shader of shaders) shader.uniforms.kuramaTime.value = age;
    mixer?.update(delta);
    if (!mixer) {
      model.scale.y = scale * (1 + Math.sin(age * 0.9) * 0.008);
      model.rotation.y = Math.sin(age * 0.25) * 0.025;
      for (const [index, tail] of tails.entries()) tail.bone.rotation.z = tail.rotation.z + Math.sin(age * 0.6 + index) * 0.025;
    }
    const effects = state.effects;
    effects.root.visible = enabled;
    effects.particles.geometry.setDrawRange(0, quality < 0.7 ? 72 : 240);
    effects.wisps.geometry.setDrawRange(0, quality < 0.7 ? 12 : 48);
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
  return { state, reset, update, stop, facePosition, faceDirection, forward };
}