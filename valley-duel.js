import * as THREE from 'three';

export const ENTER_RANGE = 25;
export const CAMERA_TURN_SECONDS = 1.5;
export const LOOK_DIRECTION_DEGREES = 11.3;
export const LOOK_PITCH_DEGREES = 5;
export const ARRIVAL_DELAY_SECONDS = 3;
export const ARRIVAL_DURATION_SECONDS = 2;
export const MAX_POINT_LIGHTS_FOR_AURAS = 2;
const STORAGE_KEY = 'genjutsu.valleyDuel.v1';

export function createValleyDuel({ scene, camera, player, characters, loader, getEnvironment,
  getValley, getQuality, isBlocked, canInteract, notify, jump }) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; }
  catch { notify('Naruto Sasuke placements could not be read; using defaults.'); }
  const prompt = document.createElement('div');
  prompt.id = 'valley-duel-prompt';
  Object.assign(prompt.style, { position: 'fixed', bottom: '110px', left: '50%', transform: 'translateX(-50%)',
    color: '#e5cfa5', textShadow: '0 2px 4px #000', font: '16px Georgia, serif', pointerEvents: 'none',
    zIndex: '12', whiteSpace: 'nowrap' });
  prompt.hidden = true;
  document.body.append(prompt);
  const pedestal = new THREE.Group();
  pedestal.name = 'Naruto Sasuke button';
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1, 0.45, 40),
    new THREE.MeshStandardMaterial({ color: 0x626568, roughness: 0.96 }));
  base.position.y = 0.225;
  pedestal.add(base);
  [0xffa636, 0x48216a].forEach((color, index) => {
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.73, 40, index * Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.456;
    pedestal.add(top);
  });
  const swirl = [];
  for (let index = 0; index <= 96; index++) {
    const phase = index / 96;
    swirl.push(new THREE.Vector3(Math.cos(phase * Math.PI * 4) * phase * 0.4, 0.462,
      Math.sin(phase * Math.PI * 4) * phase * 0.4));
  }
  pedestal.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(swirl),
    new THREE.LineBasicMaterial({ color: 0xe9c797, toneMapped: false })));
  pedestal.position.set(14.73, 0, 18.42);
  scene.add(pedestal);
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
  register(pedestal.name, 'button', pedestal, 'button');
  const state = { active: false, started: 0, turn: null, cast: [], ready: false, loading: false };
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
      state.ready = true;
      if (state.active) resetArrival();
    } catch (error) {
      notify(`Naruto Sasuke scene unavailable: ${error.message}`);
      console.warn('[Valley duel]', error.message);
      stop();
    } finally { state.loading = false; }
  }

  function resetArrival() {
    state.started = performance.now();
    for (const actor of state.cast) {
      if (!actor.edited) actor.landing.copy(landingPoint(heads[actor.side].group));
      actor.group.position.copy(actor.landing);
      actor.group.visible = false;
      actor.landed = false;
      actor.mixer?.setTime(0);
      removeEffects(actor);
      createEffects(actor);
    }
  }

  function updateCast(time, delta) {
    const elapsed = (time - state.started) * 0.001 - ARRIVAL_DELAY_SECONDS;
    const environment = getEnvironment();
    const quality = getQuality();
    for (const actor of state.cast) {
      if (!actor.effects) continue;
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
      actor.mixer?.update(delta);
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
  function near() { return !isBlocked() && pedestal.position.distanceTo(player.feet) <= ENTER_RANGE; }
  function stop() {
    state.active = false;
    state.turn = null;
    for (const actor of state.cast) { actor.group.visible = false; removeEffects(actor); }
  }
  function start() {
    if (!getEnvironment().active || isBlocked()) return false;
    getEnvironment().turn = null;
    state.active = true;
    state.started = performance.now();
    const target = -THREE.MathUtils.degToRad(LOOK_DIRECTION_DEGREES);
    state.turn = { elapsed: 0, eased: 0,
      yaw: THREE.MathUtils.euclideanModulo(target - camera.rotation.y + Math.PI, Math.PI * 2) - Math.PI,
      pitch: THREE.MathUtils.degToRad(LOOK_PITCH_DEGREES) - camera.rotation.x };
    if (state.ready) resetArrival();
    else prepare();
    return true;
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
    notify(`${entry.name} adjusted; press ${entry.kind === 'button' ? '8' : '9'} to save.`);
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
    pedestal.visible = !blocked;
    prompt.hidden = blocked || !canInteract() || !near();
    prompt.textContent = !getEnvironment().active ? 'Start Valley of the End first' :
      state.active ? 'Press Enter to replay' : 'Press Enter for Naruto vs Sasuke';
    if ((!getEnvironment().active || blocked) && state.active) stop();
    if (!state.active) return;
    if (state.turn) {
      const turn = state.turn;
      turn.elapsed += delta;
      const eased = THREE.MathUtils.smootherstep(Math.min(turn.elapsed / CAMERA_TURN_SECONDS, 1), 0, 1);
      camera.rotation.y += turn.yaw * (eased - turn.eased);
      camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x + turn.pitch * (eased - turn.eased), -1.55, 1.55);
      turn.eased = eased;
      if (turn.elapsed >= CAMERA_TURN_SECONDS) state.turn = null;
    }
    if (state.ready) updateCast(time, delta);
  }
  prepare();
  return { state, pedestal, near, start, stop, update, edit, save, jump: () => jump(pedestal), entries };
}