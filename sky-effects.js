import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function fallbackGeometry(kind) {
  if (kind === 'shuriken') {
    const shape = new THREE.Shape();
    for (let index = 0; index < 8; index++) {
      const angle = index * Math.PI / 4;
      const radius = index % 2 ? 0.18 : 0.5;
      if (!index) shape.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      else shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    shape.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.09, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.015, bevelSegments: 1 });
    geometry.center();
    return geometry;
  }
  if (kind === 'feather') {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.5); shape.quadraticCurveTo(-0.2, 0.1, 0.03, 0.5);
    shape.quadraticCurveTo(0.25, 0.18, 0, -0.5);
    const pieces = [new THREE.ExtrudeGeometry(shape, { depth: 0.015, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 })];
    const quill = new THREE.CylinderGeometry(0.008, 0.015, 1, 5).toNonIndexed();
    quill.translate(0, 0, 0.025); pieces.push(quill);
    for (let index = 0; index < 8; index++) {
      const barb = new THREE.CylinderGeometry(0.003, 0.004, 0.18, 4).toNonIndexed();
      barb.rotateZ(index % 2 ? 0.85 : -0.85);
      barb.translate(index % 2 ? -0.055 : 0.055, -0.3 + Math.floor(index / 2) * 0.2, 0.03);
      pieces.push(barb);
    }
    const geometry = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    return geometry;
  }
  if (kind === 'lantern') {
    const pieces = [new THREE.SphereGeometry(0.5, 16, 12).toNonIndexed()];
    for (const height of [-0.3, -0.1, 0.1, 0.3]) {
      const radius = Math.sqrt(0.25 - height * height);
      const rib = new THREE.TorusGeometry(radius, 0.012, 4, 20).toNonIndexed();
      rib.rotateX(Math.PI / 2); rib.translate(0, height, 0); pieces.push(rib);
    }
    const geometry = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    return geometry;
  }
  return new THREE.ConeGeometry(0.12, 1, 6);
}

function modelParts(asset, kind, targetSize, environment, split = false) {
  const scene = asset?.gltf.scene;
  if (!scene) {
    const geometry = fallbackGeometry(kind);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox.getSize(new THREE.Vector3());
    const measure = kind === 'lantern' ? size.y : Math.max(size.x, size.y, size.z);
    geometry.center(); geometry.scale(targetSize / measure, targetSize / measure, targetSize / measure);
    const material = new THREE.MeshStandardMaterial({ color: kind === 'lantern' ? 0xc98a59 : 0x555057,
      metalness: kind === 'shuriken' || kind === 'kunai' ? 0.8 : 0, roughness: 0.4, envMap: environment });
    console.warn(`[Sky model] Procedural ${kind} fallback in use.`);
    return [{ geometry, material }];
  }
  scene.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  const parts = [];
  scene.traverse((object) => {
    if (!object.isMesh || !object.geometry?.attributes.position) return;
    const geometry = object.geometry.clone();
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld));
    geometry.computeBoundingBox();
    const center = geometry.boundingBox.getCenter(new THREE.Vector3());
    const size = geometry.boundingBox.getSize(new THREE.Vector3());
    geometry.translate(-center.x, -center.y, -center.z);
    if (kind === 'kunai' || kind === 'feather') {
      if (size.x > size.y && size.x > size.z) geometry.rotateZ(Math.PI / 2);
      else if (size.z > size.y && size.z > size.x) geometry.rotateX(-Math.PI / 2);
    } else if (kind === 'shuriken') {
      if (size.x < size.y && size.x < size.z) geometry.rotateY(-Math.PI / 2);
      else if (size.y < size.x && size.y < size.z) geometry.rotateX(Math.PI / 2);
    }
    if (kind === 'kunai') {
      geometry.computeBoundingBox();
      const min = geometry.boundingBox.min.y, max = geometry.boundingBox.max.y;
      const positions = geometry.attributes.position;
      let low = 0, high = 0, lowCount = 0, highCount = 0;
      for (let index = 0; index < positions.count; index++) {
        const height = positions.getY(index);
        const radius = Math.hypot(positions.getX(index), positions.getZ(index));
        if (height < min + (max - min) * 0.12) { low += radius; lowCount++; }
        if (height > max - (max - min) * 0.12) { high += radius; highCount++; }
      }
      if (lowCount && highCount && high / highCount < low / lowCount) geometry.rotateZ(Math.PI);
    }
    const measure = kind === 'lantern' ? size.y : Math.max(size.x, size.y, size.z);
    geometry.scale(targetSize / Math.max(measure, 0.0001), targetSize / Math.max(measure, 0.0001), targetSize / Math.max(measure, 0.0001));
    const original = Array.isArray(object.material) ? object.material[0] : object.material;
    const material = original.clone();
    if (kind === 'shuriken' || kind === 'kunai') {
      material.metalness = 0.85; material.roughness = 0.3; material.envMap = environment;
      material.envMapIntensity = 0.9;
    }
    if (kind === 'lantern' && material.emissive) {
      material.emissive.setHex(0x9d3616); material.emissiveIntensity = 0.3;
    }
    material.transparent = true;
    parts.push({ geometry, material });
  });
  if (!parts.length) return modelParts(null, kind, targetSize, environment);
  return split ? parts : [parts[0]];
}

export function createSkyEffects(options) {
  const { renderer, assets, sizes, world, story, camera, getPlayer, impact, settings } = options;
  const sky = new THREE.Scene();
  sky.background = new THREE.Color(0x30090d);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xa92d38 }));
  glow.position.set(0, 12, -30); glow.scale.setScalar(8); sky.add(glow);
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromScene(sky, 0);
  generator.dispose(); glow.geometry.dispose(); glow.material.dispose();
  const parts = {
    kunai: modelParts(assets.get('minato_kunai.glb'), 'kunai', sizes.kunai, environment.texture),
    starA: modelParts(assets.get('shuriken.glb'), 'shuriken', sizes.shuriken, environment.texture),
    starB: modelParts(assets.get('shuriken_2_-_weapon.glb'), 'shuriken', sizes.shuriken, environment.texture),
    feathers: modelParts(assets.get('3_great_feathers_pack.glb'), 'feather', sizes.feather, environment.texture, true),
    lanternA: modelParts(assets.get('japanese_paper_lantern.glb'), 'lantern', sizes.lantern, environment.texture),
    lanternB: modelParts(assets.get('spherical_japanese_paper_lantern.glb'), 'lantern', sizes.lantern, environment.texture)
  };
  const group = new THREE.Group();
  const freezeWash = document.createElement('div');
  Object.assign(freezeWash.style, { position: 'fixed', inset: '0', zIndex: '3', pointerEvents: 'none',
    backdropFilter: 'grayscale(0.65)', opacity: '0' });
  document.body.appendChild(freezeWash);
  const dummy = new THREE.Object3D();
  const instanceColor = new THREE.Color();
  const darkFeather = new THREE.Color(0x171317);
  const goldenFeather = new THREE.Color(0xe9b86c);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const rayOrigin = new THREE.Vector3();
  const baseRoadColor = world.path.material.color.clone();
  const random = (seed) => { const value = Math.sin(seed * 127.1 + 31.7) * 43758.5453; return value - Math.floor(value); };
  const makeSpriteTexture = () => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,235,210,0.8)'); gradient.addColorStop(0.35, 'rgba(190,90,55,0.32)');
    gradient.addColorStop(1, 'rgba(90,20,20,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  };
  const glowTexture = makeSpriteTexture();
  const makeEmblem = (kind) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    context.strokeStyle = kind === 'leaf' ? '#e5c4a4' : '#dc7770';
    context.lineWidth = 9; context.lineCap = 'round'; context.shadowColor = '#e14d37'; context.shadowBlur = 18;
    if (kind === 'leaf') {
      context.beginPath(); context.arc(118, 135, 58, 0.25, Math.PI * 1.8); context.arc(118, 135, 25, Math.PI * 1.8, 0.3, true); context.stroke();
      context.beginPath(); context.moveTo(163, 100); context.lineTo(212, 56); context.lineTo(193, 109); context.stroke();
    } else {
      context.beginPath(); context.arc(128, 99, 69, Math.PI, 0); context.lineTo(171, 168); context.lineTo(85, 168); context.closePath(); context.stroke();
      context.beginPath(); context.moveTo(59, 103); context.lineTo(197, 103); context.moveTo(128, 168); context.lineTo(128, 218); context.stroke();
    }
    return new THREE.CanvasTexture(canvas);
  };
  const leafTexture = makeEmblem('leaf');
  const fanTexture = makeEmblem('fan');
  const crackCanvas = document.createElement('canvas'); crackCanvas.width = crackCanvas.height = 128;
  const crackContext = crackCanvas.getContext('2d');
  crackContext.strokeStyle = '#b39b90'; crackContext.lineWidth = 2;
  for (let index = 0; index < 7; index++) {
    const angle = index * Math.PI * 2 / 7;
    crackContext.beginPath(); crackContext.moveTo(64, 64);
    crackContext.lineTo(64 + Math.cos(angle + 0.2) * 17, 64 + Math.sin(angle + 0.2) * 17);
    crackContext.lineTo(64 + Math.cos(angle) * 48, 64 + Math.sin(angle) * 48); crackContext.stroke();
  }
  const crackTexture = new THREE.CanvasTexture(crackCanvas);
  const petalCanvas = document.createElement('canvas'); petalCanvas.width = petalCanvas.height = 32;
  const petalContext = petalCanvas.getContext('2d'); petalContext.fillStyle = '#eeb9c4';
  petalContext.beginPath(); petalContext.ellipse(16, 16, 6, 12, Math.PI / 5, 0, Math.PI * 2); petalContext.fill();
  const petalTexture = new THREE.CanvasTexture(petalCanvas);
  const plane = new THREE.PlaneGeometry(1, 1);
  const ring = new THREE.RingGeometry(0.8, 1, 20);
  const clock = { active: null, current: 0, lastImpact: -Infinity };

  function makeInstances(part, count, parent) {
    const material = part.material.clone();
    const mesh = new THREE.InstancedMesh(part.geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0;
    parent.add(mesh); return mesh;
  }
  function makePlaneInstances(geometry, count, color, opacity, parent, additive = false, map = null) {
    const material = new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, depthWrite: false,
      side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0;
    parent.add(mesh); return mesh;
  }
  function createPool() {
    const root = new THREE.Group(); group.add(root);
    const weaponCount = Math.floor(settings.weapons / 3);
    const weapons = [parts.kunai[0], parts.starA[0], parts.starB[0]].map((part) => makeInstances(part, weaponCount, root));
    const feathers = Array.from({ length: 3 }, (_, index) => makeInstances(parts.feathers[index % parts.feathers.length], Math.floor(settings.feathers / 3), root));
    for (const mesh of feathers) mesh.setColorAt(0, instanceColor.setScalar(1));
    const lanterns = [parts.lanternA[0], parts.lanternB[0]].map((part) => makeInstances(part, Math.floor(settings.lanterns / 2), root));
    for (const mesh of lanterns) {
      mesh.setColorAt(0, instanceColor.setScalar(1));
      mesh.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;',
          'vec3 totalEmissiveRadiance = emissive;\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif');
      };
    }
    const streaks = makePlaneInstances(plane, settings.weapons, 0xe7a18b, 0.25, root, true, glowTexture);
    const shadows = makePlaneInstances(plane, settings.weapons, 0x090708, 0.24, root, false, glowTexture);
    const dust = makePlaneInstances(plane, settings.weapons, 0x9d6659, 0.22, root, false, glowTexture);
    const sparks = makePlaneInstances(plane, settings.weapons, 0xf1a856, 0.45, root, true, glowTexture);
    const cracks = makePlaneInstances(plane, settings.weapons, 0x887568, 0.35, root, false, crackTexture);
    const rain = makePlaneInstances(plane, settings.rain, 0x99b5cb, 0.24, root);
    const splashes = makePlaneInstances(ring, 24, 0x82a1ad, 0.2, root);
    const motes = makePlaneInstances(plane, settings.feathers, 0xd79255, 0.24, root, true, glowTexture);
    const ash = makePlaneInstances(plane, settings.feathers, 0x9a8d88, 0.2, root, false, glowTexture);
    const petals = makePlaneInstances(plane, settings.feathers, 0xe9aabb, 0.35, root, false, petalTexture);
    const flames = makePlaneInstances(plane, settings.weapons, 0x53121c, 0.28, root, true, glowTexture);
    const beams = makePlaneInstances(plane, 8, 0xf0b66c, 0.055, root, true, glowTexture);
    const mist = makePlaneInstances(plane, 6, 0x8c1f29, 0.06, root, true, glowTexture);
    const wet = makePlaneInstances(plane, 1, 0x71899c, 0.05, root, true, glowTexture);
    const leaf = new THREE.Sprite(new THREE.SpriteMaterial({ map: leafTexture, color: 0xeabf9b, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const fan = new THREE.Sprite(new THREE.SpriteMaterial({ map: fanTexture, color: 0xdc7670, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const eye = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshBasicMaterial({
      map: world.reveal.eyeTexture, color: 0xb51e2d, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xa52931, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x394550, transparent: true,
      opacity: 0, depthWrite: false }));
    const silhouette = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.6, 8), new THREE.MeshBasicMaterial({ color: 0x110e14,
      transparent: true, opacity: 0, depthWrite: false }));
    const crackGeometry = new THREE.BufferGeometry();
    const crackPositions = new Float32Array(24 * 3);
    crackGeometry.setAttribute('position', new THREE.BufferAttribute(crackPositions, 3));
    const crackLine = new THREE.Line(crackGeometry, new THREE.LineBasicMaterial({ color: 0xcf6b4d, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    crackLine.frustumCulled = false;
    root.add(leaf, fan, eye, moon, cloud, silhouette, crackLine);
    return { root, weapons, feathers, lanterns, streaks, shadows, dust, sparks, cracks, rain, splashes, motes, beams,
      ash, petals, flames, mist, wet, leaf, fan, eye, moon, cloud, silhouette, crackLine,
      station: null, records: [], feathersData: [], lanternData: [], retiredAt: null };
  }
  const pools = [createPool(), createPool()];

  function safePosition(station, index, road = false) {
    const length = station.zone.start - station.zone.end;
    const mirror = station.mirror || { x: station.x, z: station.z };
    let x = 0, z = station.z;
    let valid = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      const seed = index * 43 + attempt * 719 + station.chapter.number * 97;
      const side = random(seed + 3) < 0.5 ? -1 : 1;
      x = side * (road ? 4.5 + random(seed + 4) * 0.8 : 11 + random(seed + 4) * 10);
      z = station.zone.end + random(seed + 5) * length;
      if (Math.hypot(x - mirror.x, z - mirror.z) < 8) continue;
      if (story.gates.some((gate) => Math.abs(z - gate.group.position.z) < 4 && Math.abs(x) < 12)) continue;
      valid = true;
      break;
    }
    if (!valid) { x = index % 2 ? 21 : -21; z = (station.zone.start + station.zone.end) / 2; }
    rayOrigin.set(x, 140, z); ray.set(rayOrigin, down);
    const hit = ray.intersectObjects([world.path, world.floor, world.platform], false)[0];
    return { x, z, ground: hit?.point.y ?? world.landing.y };
  }

  function startPool(pool, station, time) {
    pool.station = station; pool.started = time; pool.retiredAt = null; pool.root.visible = true;
    if (station.chapter.number === 1) options.rumble?.();
    const weaponCount = settings.chapters?.[station.chapter.number - 1]?.weapons ?? settings.weapons;
    pool.records = Array.from({ length: settings.weapons }, (_, index) => {
      const seed = index + station.chapter.number * 101;
      const location = safePosition(station, index, station.chapter.number === 5);
      const wave = index < weaponCount * 0.18 ? 0.8 : index < weaponCount * 0.8 ? settings.waveDuration * 0.45 : settings.waveDuration * 0.83;
      return { ...location, height: 40 + random(seed + 9) * 40, start: wave + random(seed + 12) * 1.2,
        scale: 0.7 + random(seed + 3) * 0.6, angle: random(seed + 15) * Math.PI * 2,
        tilt: (random(seed + 16) - 0.5) * 0.25, spin: settings.spinSpeed * (0.75 + random(seed + 17) * 0.5),
        slow: station.chapter.number === 1 && index >= weaponCount * 0.8,
        hit: false };
    });
    pool.feathersData = Array.from({ length: settings.feathers }, (_, index) => ({
      ...safePosition(station, index + 300), height: 40 + random(index + 183) * 40,
      start: random(index + 284) * 4, phase: random(index + 385) * Math.PI * 2,
      scale: 0.65 + random(index + 486) * 0.6 }));
    pool.lanternData = Array.from({ length: settings.lanterns }, (_, index) => ({
      ...safePosition(station, index + 600), height: 40 + random(index + 522) * 20,
      target: 4 + random(index + 623) * 10, start: index * 0.2, phase: index * 2.4 }));
  }

  function transform(mesh, index, x, y, z, scaleX, scaleY, scaleZ, rotationX = 0, rotationY = 0, rotationZ = 0) {
    dummy.position.set(x, y, z); dummy.rotation.set(rotationX, rotationY, rotationZ);
    dummy.scale.set(scaleX, scaleY, scaleZ); dummy.updateMatrix(); mesh.setMatrixAt(index, dummy.matrix);
  }
  function updatePool(pool, time, quality) {
    if (!pool.station) { pool.root.visible = false; return; }
    const station = pool.station;
    const chapter = station.chapter.number;
    const config = settings.chapters?.[chapter - 1] || {};
    const elapsed = Math.max(0, (time - pool.started) / 1000);
    const retired = pool.retiredAt !== null ? Math.min(1, (time - pool.retiredAt) / 3000) : 0;
    if (retired >= 1) { pool.station = null; pool.root.visible = false; return; }
    const intro = 1 - THREE.MathUtils.smoothstep(elapsed, 6, 8);
    const fade = 1 - retired;
    const player = getPlayer();
    const motionTime = chapter === 6 && elapsed > 5 ? (elapsed < 6 ? 5 : 5 + (elapsed - 6) * 0.4) : elapsed;
    const activeWeapons = Math.min(settings.weapons, config.weapons ?? (chapter === 1 || chapter === 6 ? settings.weapons : chapter === 2 ? 8 : chapter === 5 ? 4 : 0));
    const weaponLimit = Math.floor(activeWeapons * quality);
    const perType = Math.floor(settings.weapons / 3);
    const effectStreakCount = Math.min(settings.weapons, weaponLimit);
    pool.streaks.count = pool.shadows.count = pool.dust.count = pool.sparks.count = pool.cracks.count = effectStreakCount;
    pool.flames.count = chapter === 6 ? effectStreakCount : 0;
    const specialStars = chapter === 2 || chapter === 5;
    pool.weapons.forEach((mesh, kind) => {
      mesh.count = specialStars ? (kind === 0 ? 0 : Math.ceil(Math.max(0, weaponLimit - (kind - 1)) / 2)) :
        Math.floor(weaponLimit / 3) + (kind < weaponLimit % 3 ? 1 : 0);
      mesh.material.opacity = fade;
    });
    for (let index = 0; index < weaponLimit; index++) {
      const record = pool.records[index];
      const kind = specialStars ? 1 + index % 2 : index % 3;
      const slot = specialStars ? Math.floor(index / 2) : Math.floor(index / 3);
      if (chapter === 5) record.start = 0.5 + index * 1.35;
      const local = Math.max(0, motionTime - record.start);
      const speed = settings.fallSpeed * (record.slow || chapter === 5 ? 0.25 : 1);
      const impactTime = record.height / speed;
      const hit = chapter !== 2 && local >= impactTime;
      const falling = motionTime >= record.start && !hit;
      const y = Math.max(record.ground + (chapter === 2 ? 18 : kind === 0 ? 0.58 : 0.12), record.ground + record.height - local * speed) - retired * 1.3;
      const drift = Math.max(0, impactTime - local) * (chapter === 6 ? 2.5 : 0.8);
      const beamProgress = chapter === 2 ? THREE.MathUtils.clamp(local / Math.max(0.1, (record.height - 18) / speed), 0, 1) : 0;
      const x = chapter === 2 ? THREE.MathUtils.lerp(record.x, Math.sign(record.x) * 3.2, beamProgress) : record.x + (falling ? drift : 0);
      const z = chapter === 2 ? THREE.MathUtils.lerp(record.z, (station.zone.start + station.zone.end) / 2, beamProgress) : record.z;
      const visible = motionTime >= record.start && Math.hypot(x - player.x, z - player.z) >= 4;
      const spin = falling ? record.angle + local * record.spin * Math.PI * 2 : record.angle;
      const size = visible ? record.scale * fade * (chapter === 2 ? intro : 1) : 0;
      transform(pool.weapons[kind], slot, x, y, z, size, size, size,
        kind === 0 ? record.tilt : 0, kind === 0 ? spin : record.angle, kind === 0 ? record.tilt : spin);
      transform(pool.streaks, index, x, y + 3, z, falling && visible && beamProgress < 1 ? 0.3 : 0, falling && visible && beamProgress < 1 ? 7 : 0, 1, 0, 0, chapter === 6 ? 0.2 : 0.07);
      transform(pool.shadows, index, record.x, record.ground + 0.025, record.z, visible ? 1.0 : 0, visible ? 1.0 : 0, 1, -Math.PI / 2);
      const puff = hit ? Math.max(0, 1 - (local - impactTime) / 0.9) * fade : 0;
      transform(pool.dust, index, record.x, record.ground + 0.25, record.z, puff * 2, puff, 1);
      transform(pool.sparks, index, record.x, record.ground + 0.5, record.z, puff * 0.7, puff * 1.4, 1);
      transform(pool.cracks, index, record.x, record.ground + 0.035, record.z, hit ? 0.4 * fade : 0, hit ? 0.4 * fade : 0, 1, -Math.PI / 2);
      if (chapter === 6) transform(pool.flames, index, record.x, record.ground + 0.6, record.z,
        hit && index % 4 === 0 ? 1.1 * fade : 0, hit && index % 4 === 0 ? (1.3 + 0.2 * Math.sin(elapsed * 2 + index)) * fade : 0, 1);
      if (hit && !record.hit && pool.retiredAt === null) {
        record.hit = true;
        if (time - clock.lastImpact >= 125) { impact(record.x); clock.lastImpact = time; }
      }
    }
    for (const mesh of [...pool.weapons, pool.streaks, pool.shadows, pool.dust, pool.sparks, pool.cracks, pool.flames]) mesh.instanceMatrix.needsUpdate = true;
    pool.streaks.material.opacity = 0.22 * fade; pool.shadows.material.opacity = 0.2 * fade;
    pool.dust.material.opacity = 0.25 * fade; pool.sparks.material.opacity = 0.4 * fade; pool.cracks.material.opacity = 0.35 * fade;
    pool.flames.material.opacity = fade * (0.05 + intro * 0.23);

    const featherTotal = Math.min(settings.feathers, config.feathers ?? (chapter === 3 || chapter === 7 ? settings.feathers : chapter === 4 || chapter === 5 ? 18 : 0));
    const featherLimit = Math.floor(featherTotal * quality);
    const featherPerType = Math.floor(settings.feathers / 3);
    pool.feathers.forEach((mesh, kind) => {
      mesh.count = Math.floor(featherLimit / 3) + (kind < featherLimit % 3 ? 1 : 0);
      mesh.material.opacity = fade * (0.25 + 0.75 * intro);
    });
    pool.motes.count = retired > 0 && activeWeapons ? Math.min(weaponLimit, settings.feathers) : featherLimit;
    pool.petals.count = chapter === 7 ? featherLimit : 0;
    for (let index = 0; index < featherLimit; index++) {
      const record = pool.feathersData[index];
      const local = Math.max(0, elapsed - record.start);
      const y = Math.max(record.ground + 0.3, record.ground + record.height - local * 5.2) - retired;
      const x = record.x + Math.sin(local * 1.1 + record.phase) * 1.1;
      const visible = elapsed >= record.start && Math.hypot(x - player.x, record.z - player.z) >= 4;
      const size = visible ? record.scale * fade : 0;
      const featherKind = index % 3;
      const featherSlot = Math.floor(index / 3);
      transform(pool.feathers[featherKind], featherSlot, x, y, record.z,
        size, size, size, Math.sin(local * 2 + record.phase) * 0.5, local * 0.6, Math.sin(local * 1.5 + record.phase) * 0.5);
      pool.feathers[featherKind].setColorAt(featherSlot, instanceColor.copy(darkFeather).lerp(goldenFeather,
        chapter === 7 ? THREE.MathUtils.smoothstep(local, 2, 7) : 0));
      const gold = chapter === 7 ? THREE.MathUtils.smoothstep(local, 2, 7) * size : 0;
      const driftToItachi = chapter === 7 ? Math.max(0, elapsed - 7) * 0.35 : 0;
      let goldX = x - Math.sign(x) * Math.min(Math.abs(x) - 8, driftToItachi);
      const goldZ = record.z - driftToItachi;
      const mirror = station.mirror || { x: station.x, z: station.z };
      if (Math.hypot(goldX - mirror.x, goldZ - mirror.z) < 5) goldX = mirror.x + Math.sign(goldX - mirror.x || 1) * 5;
      const clearMote = Math.hypot(goldX - player.x, goldZ - player.z) >= 4 ? gold : 0;
      transform(pool.motes, index, goldX, y, goldZ, clearMote * 0.5, clearMote * 0.5, 1);
      if (chapter === 7) transform(pool.petals, index, x + Math.sin(local * 0.7) * 1.5, y + 2, record.z,
        size * 0.2, size * 0.3, 1, 0, camera.rotation.y, record.phase + local * 0.3);
    }
    if (retired > 0 && activeWeapons) for (let index = 0; index < pool.motes.count; index++) {
      const record = pool.records[index];
      transform(pool.motes, index, record.x + Math.sin(index * 2.4) * retired, record.ground + retired * 2, record.z, 0.2 * fade, 0.2 * fade, 1);
    }
    pool.motes.material.color.setHex(retired > 0 && activeWeapons ? 0x777071 : 0xd79255);
    for (const mesh of [...pool.feathers, pool.motes, pool.petals]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    pool.ash.count = chapter === 1 || chapter === 5 || chapter === 6 ? Math.floor(settings.feathers * quality) : 0;
    pool.ash.material.color.setHex(chapter === 1 ? 0x8b7f7b : chapter === 5 ? 0xa92b2b : 0x21181b);
    pool.ash.material.opacity = fade * (0.06 + intro * 0.16);
    for (let index = 0; index < pool.ash.count; index++) {
      const record = pool.feathersData[index];
      const local = Math.max(0, elapsed - record.start);
      const height = Math.max(record.ground + 0.2, record.height - local * (chapter === 1 ? 3.2 : 4.5));
      const x = record.x + Math.sin(local * 0.4 + record.phase) * 0.7;
      const visible = elapsed >= record.start && Math.hypot(x - player.x, record.z - player.z) >= 4;
      transform(pool.ash, index, x, height - retired, record.z, visible ? 0.18 * fade : 0, visible ? 0.3 * fade : 0, 1, 0, camera.rotation.y, record.phase);
    }
    pool.ash.instanceMatrix.needsUpdate = true;

    const lanternLimit = Math.floor(Math.min(settings.lanterns, config.lanterns ?? (chapter === 3 || chapter === 7 ? settings.lanterns : 0)) * quality);
    const lanternPerType = Math.floor(settings.lanterns / 2);
    pool.lanterns.forEach((mesh, kind) => {
      mesh.count = chapter === 7 && kind === 0 ? 0 : Math.max(0, Math.min(lanternPerType, lanternLimit - kind * lanternPerType));
      mesh.material.opacity = fade * (chapter === 3 ? 0.2 + intro * 0.8 : 1);
      if (mesh.material.emissive) mesh.material.emissive.setHex(chapter === 7 ? 0xbb7928 : 0x9d3616);
      if (mesh.material.color) mesh.material.color.setHex(chapter === 7 ? 0xffc97d : 0xee7751);
    });
    for (let index = 0; index < lanternLimit; index++) {
      const kind = Math.floor(index / lanternPerType);
      if (chapter === 7 && kind === 0) continue;
      const record = pool.lanternData[index];
      const local = Math.max(0, elapsed - record.start);
      const y = chapter === 7 ? record.ground + Math.min(record.height, local * 3) :
        Math.max(record.target, record.height - local * 6) + Math.max(0, local - 8 - index * 0.2) * 1.5;
      const visible = Math.hypot(record.x - player.x, record.z - player.z) >= 4;
      const size = visible ? fade : 0;
      transform(pool.lanterns[kind], index % lanternPerType, record.x + Math.sin(local * 0.3 + record.phase) * 0.4,
        y - retired, record.z, size, size, size, 0, record.phase, 0);
      const brightness = chapter === 3 ? 1 - THREE.MathUtils.smoothstep(local, 6 + index * 0.3, 7 + index * 0.3) : 1;
      pool.lanterns[kind].setColorAt(index % lanternPerType, instanceColor.setScalar(Math.max(0.08, brightness)));
    }
    for (const mesh of pool.lanterns) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    const rainCount = chapter === 4 ? Math.floor(settings.rain * quality) : 0;
    pool.rain.count = rainCount; pool.splashes.count = chapter === 4 ? 24 : 0;
    pool.rain.material.opacity = fade * (0.08 + intro * 0.16);
    for (let index = 0; index < rainCount; index++) {
      const layer = index % 3;
      const x = player.x + (random(index * 3 + 1) - 0.5) * settings.rainBox.width;
      const z = player.z + (random(index * 3 + 2) - 0.5) * settings.rainBox.depth;
      const y = 2 + ((random(index * 3 + 3) * settings.rainBox.height - elapsed * (19 + layer * 3) + 10000) % settings.rainBox.height);
      const nearPlayer = Math.hypot(x - player.x, z - player.z) < 4;
      const mirror = station.mirror || { x: station.x, z: station.z };
      const nearMirror = Math.hypot(x - mirror.x, z - mirror.z) < 4;
      const nearGate = story.gates.some((gate) => Math.abs(z - gate.group.position.z) < 1.5 && Math.abs(x) < 8);
      transform(pool.rain, index, x, y, z, nearPlayer || nearMirror || nearGate ? 0 : 0.025, 0.7 + layer * 0.3, 1, 0, camera.rotation.y, 0.03);
    }
    for (let index = 0; index < pool.splashes.count; index++) {
      const record = pool.feathersData[index];
      const radius = ((elapsed * 0.6 + index * 0.13) % 1) * 0.5;
      transform(pool.splashes, index, record.x, record.ground + 0.04, record.z, radius, radius, 1, -Math.PI / 2);
    }
    pool.rain.instanceMatrix.needsUpdate = pool.splashes.instanceMatrix.needsUpdate = true;
    pool.wet.count = chapter === 4 ? 1 : 0;
    if (pool.wet.count) transform(pool.wet, 0, 0, 0.035, player.z - 10, 12, 50, 1, -Math.PI / 2);
    pool.wet.material.opacity = 0.05 * fade;
    pool.wet.instanceMatrix.needsUpdate = true;
    pool.mist.count = chapter === 5 ? 6 : 0;
    for (let index = 0; index < pool.mist.count; index++) {
      const record = pool.feathersData[index];
      transform(pool.mist, index, record.x + Math.sin(elapsed * 0.12 + index), record.ground + 0.06,
        record.z, 14, 8, 1, -Math.PI / 2);
    }
    pool.mist.material.opacity = fade * (0.03 + intro * 0.04); pool.mist.instanceMatrix.needsUpdate = true;

    const middleZ = (station.zone.start + station.zone.end) / 2;
    const merge = THREE.MathUtils.smoothstep(elapsed, 0, 7);
    pool.leaf.visible = pool.fan.visible = chapter === 2;
    pool.leaf.position.set(-11 + merge * 8, 55 - merge * 15, middleZ);
    pool.fan.position.set(11 - merge * 8, 55 - merge * 15, middleZ);
    pool.leaf.scale.setScalar(18); pool.fan.scale.setScalar(18);
    pool.leaf.material.opacity = pool.fan.material.opacity = fade * (0.08 + intro * 0.2);
    pool.eye.visible = chapter === 5; pool.eye.position.set(0, 48, middleZ); pool.eye.rotation.z = elapsed * 0.06;
    pool.eye.material.opacity = fade * (0.05 + intro * 0.12);
    pool.moon.visible = chapter === 1 || chapter === 3;
    pool.moon.position.set(0, 38, middleZ - 15); pool.moon.scale.setScalar(50);
    pool.moon.material.color.setHex(chapter === 1 ? 0x7d6464 : 0xa52931);
    pool.moon.material.opacity = fade * (chapter === 1 ? 0.05 + intro * 0.07 : 0.06 + 0.025 * Math.sin(elapsed * 1.1));
    pool.cloud.visible = chapter === 4; pool.cloud.position.set(player.x, 40, player.z - 20); pool.cloud.scale.set(65, 20, 1);
    pool.cloud.material.opacity = fade * (0.07 + 0.025 * (0.5 + 0.5 * Math.sin(elapsed * 0.45)));
    pool.silhouette.visible = chapter === 4; pool.silhouette.position.set(0, 0.8, player.z - 45); pool.silhouette.scale.setScalar(0.5);
    pool.silhouette.material.opacity = fade * 0.12;
    pool.beams.count = chapter === 2 ? 1 : chapter === 5 ? 4 : chapter === 7 ? 8 : 0;
    pool.beams.material.color.setHex(chapter === 7 ? 0xf4bf71 : 0xa52931);
    pool.beams.material.opacity = fade * settings.glow * (0.18 + intro * 0.2);
    for (let index = 0; index < pool.beams.count; index++) {
      const record = pool.feathersData[index + 10];
      transform(pool.beams, index, chapter === 2 ? 0 : record.x, 25, chapter === 2 ? middleZ : record.z,
        chapter === 2 ? 6 : 3, 50, 1, 0, camera.rotation.y, 0);
    }
    pool.beams.instanceMatrix.needsUpdate = true;
    pool.crackLine.visible = chapter === 2;
    if (chapter === 2) {
      const position = pool.crackLine.geometry.attributes.position;
      for (let index = 0; index < 24; index++) position.setXYZ(index, Math.sin(index * 1.8) * 0.3, 0.05,
        station.zone.start + (station.zone.end - station.zone.start) * index / 23);
      position.needsUpdate = true; pool.crackLine.geometry.setDrawRange(0, Math.max(2, Math.floor(24 * merge)));
      pool.crackLine.material.opacity = fade * (0.08 + 0.28 * intro);
    }
  }

  function update(time, delta, active, quality, enabled) {
    if (!enabled) {
      group.visible = false; freezeWash.style.opacity = '0'; world.path.material.color.copy(baseRoadColor); return;
    }
    group.visible = true;
    if (clock.active !== active) {
      const old = pools[clock.current];
      if (old.station) old.retiredAt = time;
      clock.active = active;
      if (active) { clock.current = 1 - clock.current; startPool(pools[clock.current], active, time); }
    }
    for (const pool of pools) updatePool(pool, time, quality);
    const current = pools[clock.current];
    const elapsed = current.station ? (time - current.started) / 1000 : 0;
    const freeze = active?.chapter.number === 6 && elapsed >= 5 && elapsed <= 6 ? Math.sin((elapsed - 5) * Math.PI) : 0;
    freezeWash.style.opacity = String(freeze * 0.2);
    const wet = active?.chapter.number === 4 ? 0.27 : 0;
    world.path.material.color.copy(baseRoadColor).multiplyScalar(1 - wet);
  }
  return { group, parts, environment, update, dispose() {
    freezeWash.remove();
    world.path.material.color.copy(baseRoadColor);
    for (const pool of pools) pool.root.traverse((object) => {
      if (object.material) for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      if (object.geometry && object.geometry !== plane && object.geometry !== ring && !Object.values(parts).flat().some((part) => part.geometry === object.geometry)) object.geometry.dispose();
      if (object.isInstancedMesh) object.dispose();
    });
    plane.dispose(); ring.dispose(); glowTexture.dispose(); leafTexture.dispose(); fanTexture.dispose(); crackTexture.dispose(); petalTexture.dispose();
    for (const list of Object.values(parts)) for (const part of list) { part.geometry.dispose(); part.material.dispose(); }
    environment.dispose(); group.removeFromParent();
  } };
}