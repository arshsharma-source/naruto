import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const EFFECT_AREA_RADIUS = 12;
const EFFECT_SPAWN_HEIGHT = 18;
const SHURIKEN_FALL_SECONDS = 1.05;
const SHURIKEN_SPAWN_PER_SECOND = 12;
const KUNAI_FALL_SECONDS = 0.75;
const KUNAI_SPAWN_PER_SECOND = 16;
const STUCK_SECONDS = 3.5;
const MAX_STUCK_OBJECTS = 72;
const LEAF_COUNT = 56;
const MIST_AMOUNT = 18;
const EMBER_COUNT = 28;
const SPARK_COUNT = 40;
const LIGHTNING_FLICKER_RATE = 3;
const CHAPTER_3_FEATHER_COUNT = 150;
const RAIN_STREAK_COUNT = 1200;
const RAIN_BOX_SIZE = Object.freeze({ width: 60, height: 40, depth: 60 });
const PETAL_COUNT = 300;
const PETAL_SIZE_MIN = 0.6;
const PETAL_SIZE_MAX = 1.4;
const WIND_STRENGTH = 2.4;
const PETAL_WIND_VOLUME = 0.003;
const LANTERN_SIDE_MIN = 1.5;
const CHAPTER_3_LANTERN_COUNT = 70;
const LANTERN_HEIGHT_MIN = 2.5;
const LANTERN_HEIGHT_MAX = 16;
const LANTERN_ROW_DISTANCES = Object.freeze([[1.5, 6], [6, 14], [14, 24]]);
const LANTERN_HEIGHT = 2.4;
const LANTERN_GLOW_STRENGTH = 0.65;
const LANTERN_THREAD_LENGTH = 15;
const LANTERN_SPAWN_PER_SECOND = 1;
const LANTERN_RISE_SPEED = 1.2;
const MAX_LANTERNS = 24;
const EFFECT_FADE_IN_SECONDS = 1;
const EFFECT_FADE_OUT_SECONDS = 1.5;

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

function normalizedKunaiParts(scene, targetSize, environment) {
  scene.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  const geometries = [];
  let originalMaterial = null;
  scene.traverse((object) => {
    if (!object.isMesh || !object.geometry?.attributes.position) return;
    const geometry = object.geometry.clone();
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld));
    geometries.push(geometry);
    if (!originalMaterial) originalMaterial = Array.isArray(object.material) ? object.material[0] : object.material;
  });
  const geometry = mergeGeometries(geometries);
  for (const piece of geometries) piece.dispose();
  if (!geometry) return [];
  geometry.computeBoundingBox();
  const originalSize = geometry.boundingBox.getSize(new THREE.Vector3());
  if (originalSize.x > originalSize.y && originalSize.x > originalSize.z) geometry.rotateZ(Math.PI / 2);
  else if (originalSize.z > originalSize.y && originalSize.z > originalSize.x) geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.computeBoundingBox();
  const minY = geometry.boundingBox.min.y;
  const maxY = geometry.boundingBox.max.y;
  const positions = geometry.attributes.position;
  let lowRadius = 0, highRadius = 0, lowCount = 0, highCount = 0;
  for (let index = 0; index < positions.count; index++) {
    const height = positions.getY(index);
    const radius = Math.hypot(positions.getX(index), positions.getZ(index));
    if (height < minY + (maxY - minY) * 0.12) { lowRadius += radius; lowCount++; }
    if (height > maxY - (maxY - minY) * 0.12) { highRadius += radius; highCount++; }
  }
  if (lowCount && highCount && highRadius / highCount < lowRadius / lowCount) geometry.rotateZ(Math.PI);
  geometry.computeBoundingBox();
  const length = geometry.boundingBox.max.y - geometry.boundingBox.min.y;
  geometry.scale(targetSize / Math.max(length, 0.0001), targetSize / Math.max(length, 0.0001), targetSize / Math.max(length, 0.0001));
  geometry.computeBoundingBox();
  const material = originalMaterial?.clone() || new THREE.MeshStandardMaterial({ color: 0x555057 });
  material.metalness = 0.85;
  material.roughness = 0.3;
  material.envMap = environment;
  material.envMapIntensity = 0.9;
  material.transparent = true;
  return [{ geometry, material }];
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
  if (kind === 'kunai') {
    const parts = normalizedKunaiParts(scene, targetSize, environment);
    if (parts.length) return parts;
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
    kunaiNaruto: modelParts(assets.get('kunai_naruto.glb') || assets.get('minato_kunai.glb'), 'kunai', sizes.kunaiNaruto, environment.texture),
    starA: modelParts(assets.get('shuriken.glb'), 'shuriken', sizes.shuriken, environment.texture),
    starB: modelParts(assets.get('shuriken_2_-_weapon.glb'), 'shuriken', sizes.shuriken, environment.texture),
    feathers: modelParts(assets.get('3_great_feathers_pack.glb'), 'feather', sizes.feather, environment.texture, true),
    lanternA: modelParts(assets.get('japanese_paper_lantern.glb'), 'lantern', sizes.lantern, environment.texture),
    lanternB: modelParts(assets.get('spherical_japanese_paper_lantern.glb'), 'lantern', sizes.lantern, environment.texture)
  };
  if (!assets.get('kunai_naruto.glb')) console.warn('[Sky model] kunai_naruto.glb missing; using minato_kunai.glb instead.');
  else {
    const bounds = parts.kunaiNaruto[0].geometry.boundingBox;
    console.info(`[Sky model] Naruto kunai normalized to ${sizes.kunaiNaruto} units; point-down bounds ${bounds.min.toArray().map((value) => value.toFixed(3)).join(', ')} to ${bounds.max.toArray().map((value) => value.toFixed(3)).join(', ')}.`);
  }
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
  const baseTileColor = world.tiles?.material.color.clone();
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
    const rain = makePlaneInstances(plane, RAIN_STREAK_COUNT, 0x99b5cb, 0.24, root);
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
    const cloudGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x795b80, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const horizon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x52667c, transparent: true,
      opacity: 0, depthWrite: false }));
    const silhouette = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.6, 8), new THREE.MeshBasicMaterial({ color: 0x110e14,
      transparent: true, opacity: 0, depthWrite: false }));
    const crackGeometry = new THREE.BufferGeometry();
    const crackPositions = new Float32Array(24 * 3);
    crackGeometry.setAttribute('position', new THREE.BufferAttribute(crackPositions, 3));
    const crackLine = new THREE.Line(crackGeometry, new THREE.LineBasicMaterial({ color: 0xcf6b4d, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    crackLine.frustumCulled = false;
    root.add(leaf, fan, eye, moon, cloud, cloudGlow, horizon, silhouette, crackLine);
    return { root, weapons, feathers, lanterns, streaks, shadows, dust, sparks, cracks, rain, splashes, motes, beams,
      ash, petals, flames, mist, wet, leaf, fan, eye, moon, cloud, cloudGlow, horizon, silhouette, crackLine,
      station: null, records: [], feathersData: [], lanternData: [], retiredAt: null };
  }
  const pools = [];
  const landingKinds = new Set([1, 2, 3, 5, 6, 7]);
  const landingCapacity = Math.max(settings.weapons, settings.feathers, settings.lanterns, settings.restingLimit) * 3;
  const effectCapacity = Math.max(landingCapacity, 180);
  const lanternLights = [];

  function createLandingPool() {
    const root = new THREE.Group();
    group.add(root);
    const shuriken = [parts.starA, parts.starB].map((part) => makeInstances(part[0], landingCapacity, root));
    const kunai = makeInstances(parts.kunaiNaruto[0], landingCapacity, root);
    const feathers = Array.from({ length: 3 }, (_, index) => {
      const mesh = makeInstances(parts.feathers[index % parts.feathers.length], landingCapacity, root);
      mesh.material.color.setHex(0x171317);
      if (mesh.material.emissive) mesh.material.emissive.setHex(0x26090c);
      if (mesh.material.emissiveIntensity !== undefined) mesh.material.emissiveIntensity = 0.18;
      return mesh;
    });
    const lanterns = [parts.lanternA, parts.lanternB].map((part) => {
      const mesh = makeInstances(part[0], landingCapacity, root);
      if (mesh.material.emissive) mesh.material.emissive.setHex(0xff3519);
      if (mesh.material.emissiveIntensity !== undefined) mesh.material.emissiveIntensity = settings.lanternGlow;
      mesh.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;',
          'vec3 totalEmissiveRadiance = emissive;\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif');
      };
      return mesh;
    });
    const ornamentCapacity = Math.max(settings.lanterns, settings.chapter7Lanterns || 0);
    const ornamentLanterns = [parts.lanternA, parts.lanternB].map((part) => {
      const mesh = makeInstances(part[0], ornamentCapacity, root);
      if (mesh.material.emissive) mesh.material.emissive.setHex(0xff3519);
      if (mesh.material.emissiveIntensity !== undefined) mesh.material.emissiveIntensity = settings.lanternGlow;
      mesh.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;',
          'vec3 totalEmissiveRadiance = emissive;\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif');
      };
      return mesh;
    });
    const ornamentHalos = makePlaneInstances(plane, ornamentCapacity, 0xff3519, 0.44, root, true, glowTexture);
    const ornamentGroundGlow = makePlaneInstances(plane, ornamentCapacity, 0xf04424, 0.25, root, true, glowTexture);
    const impactRings = makePlaneInstances(ring, effectCapacity, 0xb83432, 0.24, root, true);
    const impactCracks = makePlaneInstances(plane, effectCapacity, 0x9b2731, 0.28, root, true, crackTexture);
    const bladeGlints = makePlaneInstances(plane, effectCapacity, 0xff7858, 0.34, root, true, glowTexture);
    const shadows = makePlaneInstances(plane, effectCapacity, 0x090708, 0.22, root, false, glowTexture);
    const streaks = makePlaneInstances(plane, effectCapacity, 0xe7a18b, 0.32, root, true, glowTexture);
    const dust = makePlaneInstances(plane, effectCapacity, 0x9d6659, 0.25, root, false, glowTexture);
    const sparks = makePlaneInstances(plane, effectCapacity, 0xf1a856, 0.5, root, true, glowTexture);
    const ash = makePlaneInstances(plane, effectCapacity * 3, 0x9a8d88, 0.22, root, false, glowTexture);
    const embers = makePlaneInstances(plane, effectCapacity, 0xd64b2e, 0.5, root, true, glowTexture);
    const halos = makePlaneInstances(plane, effectCapacity, 0xff3519, 0.52, root, true, glowTexture);
    const glowPools = makePlaneInstances(plane, effectCapacity, 0xf04424, 0.34, root, true, glowTexture);
    const flames = makePlaneInstances(plane, effectCapacity, 0x53121c, 0.32, root, true, glowTexture);
    const skyGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xc13e37,
      transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    root.add(skyGlow);
    return { root, shuriken, kunai, feathers, lanterns, ornamentLanterns, ornamentHalos, ornamentGroundGlow,
      impactRings, impactCracks, bladeGlints, shadows, streaks, dust, sparks, ash, embers, halos, glowPools, flames, skyGlow,
      records: [], lanternRecords: [], station: null, started: 0, retiredAt: null,
      nextSpawn: 0, nextLanternSpawn: 0, nextChapter7Wave: 0, specialStars: 0, nextSpecial: 0, cycle: 0 };
  }

  const landingPools = [];

  function startLandingPool(pool, station, time) {
    pool.station = station;
    pool.started = time;
    pool.retiredAt = null;
    pool.records.length = 0;
    pool.lanternRecords.length = 0;
    pool.nextSpawn = 0;
    pool.specialStars = 0;
    pool.nextSpecial = 0.45;
    pool.cycle = 0;
    pool.totalSpawned = 0;
    pool.nextLanternSpawn = 0;
    pool.nextChapter7Wave = 0;
      pool.shakeAt = -Infinity;
    console.info(`[Sky effects] Chapter ${station.chapter.number} started; FPS ${Math.round(options.getFps?.() ?? 0)}.`);
  }

  function roadLanding(station, record, groundCheck = false) {
    const player = getPlayer();
    const halfWidth = (world.path.geometry.parameters.width || 12) * 0.5;
    const minZ = station.zone.end + 4;
    const maxZ = station.zone.start - 4;
    let worldX = THREE.MathUtils.clamp(player.x + record.offsetX, -halfWidth + 0.45, halfWidth - 0.45);
    let worldZ = THREE.MathUtils.clamp(player.z + record.offsetZ, minZ, maxZ);
    if (Math.hypot(worldX - player.x, worldZ - player.z) < 2.15) {
      worldZ = THREE.MathUtils.clamp(player.z - 2.3, minZ, maxZ);
      if (Math.hypot(worldX - player.x, worldZ - player.z) < 2.05) {
        worldX = THREE.MathUtils.clamp(player.x + (record.offsetX < 0 ? -2.2 : 2.2), -halfWidth + 0.45, halfWidth - 0.45);
      }
    }
    for (const gate of story.gates) {
      const gateZ = gate.group.position.z;
      if (Math.abs(worldZ - gateZ) < 4 && Math.abs(worldX) < 6.5) {
        worldZ = THREE.MathUtils.clamp(worldZ > gateZ ? gateZ + 4.2 : gateZ - 4.2, minZ, maxZ);
      }
    }
    const mirror = station.mirror || { x: station.x, z: station.z };
    if (Math.hypot(worldX - mirror.x, worldZ - mirror.z) < 4.5) {
      worldX = THREE.MathUtils.clamp(mirror.x + (worldX < mirror.x ? -4.7 : 4.7), -halfWidth + 0.45, halfWidth - 0.45);
    }
    if (!groundCheck) return { x: worldX, z: worldZ, y: 0 };
    rayOrigin.set(worldX, 120, worldZ);
    ray.set(rayOrigin, down);
    ray.far = 150;
    const hit = ray.intersectObject(world.path, false)[0];
    return hit ? { x: worldX, z: worldZ, y: hit.point.y } : null;
  }

  function landingCount(pool, kind) {
    return pool.records.filter((record) => record.kind === kind && !record.removed).length;
  }

  function ornamentLocation(station, record, chapter) {
    const player = getPlayer();
    const side = record.side;
    let x = player.x + side * record.sideDistance;
    let z = player.z + record.zOffset;
    const clearRadius = chapter === 3 ? 4.5 : 4.2;
    if (Math.hypot(x - player.x, z - player.z) < clearRadius) z = player.z + (record.zOffset < 0 ? -5 : 5);
    if (station.mirror && Math.abs(x - station.mirror.x) < (station.mirror.width || 5) * 0.5 + 4.5 &&
        Math.abs(z - station.mirror.z) < 8) {
      const outward = x < station.mirror.x ? -1 : 1;
      x = outward * Math.max(Math.abs(station.mirror.x) + (station.mirror.width || 5) * 0.5 + 4.5, 10.5);
    }
    if (Math.hypot(x - station.x, z - station.z) < 4.5) z = station.z + (record.zOffset < 0 ? -5 : 5);
    for (const gate of story.gates) {
      if (Math.hypot(x - gate.group.position.x, z - gate.group.position.z) < 4.5) {
        z = gate.group.position.z + (record.zOffset < 0 ? -5 : 5);
      }
    }
    if (chapter === 7 && world.platform) {
      const radius = world.platform.geometry.parameters.radiusTop || 14;
      if (Math.hypot(x - world.platform.position.x, z - world.platform.position.z) < radius + 2.5) {
        x = world.platform.position.x + side * (radius + 3.2);
      }
    }
    if (Math.hypot(x - player.x, z - player.z) < clearRadius) z = player.z + (record.zOffset < 0 ? -5 : 5);
    rayOrigin.set(x, 120, z);
    ray.set(rayOrigin, down);
    ray.far = 150;
    const hits = ray.intersectObjects([world.path, world.floor], false);
    return { x, z, groundY: hits[0]?.point.y ?? world.landing.y };
  }

  function spawnOrnamentLantern(pool, elapsed, chapter, sideDistance = null, zOffset = null, stagger = 0) {
    const record = {
      chapter, side: Math.random() < 0.5 ? -1 : 1,
      sideDistance: sideDistance ?? (chapter === 3 ? 6 + settings.lanternSideMin + Math.random() * (settings.lanternSideMax - settings.lanternSideMin) :
        Math.random() < 0.24 ? 4.8 + Math.random() * 0.9 : 6 + settings.lanternSideMin + Math.random() * (settings.lanternSideMax - settings.lanternSideMin)),
      zOffset: zOffset ?? (chapter === 3 ? 3 + Math.random() * 22 : -30 + Math.random() * 40),
      start: elapsed + stagger, variant: chapter === 7 ? (Math.random() < 0.72 ? 1 : 0) : Math.floor(Math.random() * 2),
      phase: Math.random() * Math.PI * 2, scale: 0.78 + Math.random() * 0.38,
      removed: false, landedAt: 0
    };
    const position = ornamentLocation(pool.station, record, chapter);
    record.groundY = position.groundY;
    if (chapter === 3) {
      record.startY = record.groundY + 40 + Math.random() * 40;
      record.targetY = record.groundY + settings.lanternHeightMin + Math.random() *
        (settings.lanternHeightMax - settings.lanternHeightMin);
      record.speed = settings.lanternFallSpeed * (0.85 + Math.random() * 0.3);
      record.hangTime = settings.lanternHangTime;
    } else {
      record.targetY = record.groundY + 0.12;
      record.speed = THREE.MathUtils.lerp(settings.lanternRiseMin, settings.lanternRiseMax, Math.random());
      record.restTime = settings.lanternRestTime + stagger;
    }
    pool.lanternRecords.push(record);
  }

  function spawnOrnamentWaves(pool, elapsed, quality, chapter, active) {
    if (!active || pool.retiredAt !== null) return;
    pool.lanternRecords = pool.lanternRecords.filter((record) => !record.removed);
    const count = pool.lanternRecords.length;
    const cap = Math.floor((chapter === 3 ? settings.lanterns : settings.chapter7Lanterns) * quality);
    if (chapter === 3) {
      if (count < cap && elapsed >= pool.nextLanternSpawn) {
        spawnOrnamentLantern(pool, elapsed, chapter);
        pool.nextLanternSpawn = elapsed + 0.2;
      }
      return;
    }
    if (count >= cap || elapsed < pool.nextChapter7Wave) return;
    const batch = Math.min(cap - count, 6 + Math.floor(Math.random() * 5));
    for (let index = 0; index < batch; index++) {
      spawnOrnamentLantern(pool, elapsed, chapter, null, null, index * 0.14);
    }
    pool.nextChapter7Wave = elapsed + 1.65;
  }

  function updateOrnamentLanterns(pool, time, quality, chapter, active) {
    const elapsed = Math.max(0, (time - pool.started) / 1000);
    spawnOrnamentWaves(pool, elapsed, quality, chapter, active);
    const retireFade = chapter === 7 || pool.retiredAt === null ? 1 :
      1 - THREE.MathUtils.smoothstep((time - pool.retiredAt) / 1000, 0, 2.2);
    const player = getPlayer();
    const counts = [0, 0];
    let haloCount = 0;
    let glowCount = 0;
    const lights = [];
    pool.lanternRecords = pool.lanternRecords.filter((record) => !record.removed);
    for (const record of pool.lanternRecords) {
      const local = Math.max(0, elapsed - record.start);
      const position = ornamentLocation(pool.station, record, chapter);
      let y = record.targetY;
      let fade = retireFade;
      let groundGlowFade = retireFade;
      if (chapter === 3) {
        const fallTime = Math.max(0, (record.startY - record.targetY) / record.speed);
        const falling = Math.min(local, fallTime);
        y = Math.max(record.targetY, record.startY - falling * record.speed);
        const hangAge = Math.max(0, local - fallTime);
        fade *= 1 - THREE.MathUtils.smoothstep(hangAge, record.hangTime, record.hangTime + 2.2);
        groundGlowFade *= 0.42;
        if (hangAge >= record.hangTime + 2.2) record.removed = true;
      } else {
        const riseAge = Math.max(0, local - record.restTime);
        y = record.targetY + riseAge * record.speed;
        const heightFade = THREE.MathUtils.smoothstep(y, 56, 60);
        fade *= 1 - heightFade;
        groundGlowFade *= 1 - THREE.MathUtils.smoothstep(riseAge, 0.8, 2.1);
        if (y >= 60 && heightFade >= 0.98) record.removed = true;
      }
      const sway = Math.sin(local * 0.55 + record.phase) * (chapter === 3 ? 0.35 : 0.22);
      const x = position.x + sway;
      const lanternIndex = counts[record.variant]++;
      const flicker = 0.94 + Math.sin(local * 2.4 + record.phase) * 0.035 + Math.sin(local * 0.8 + record.phase * 2) * 0.025;
      const color = chapter === 7 ? 0xffd886 : 0xff8051;
      const mesh = pool.ornamentLanterns[record.variant];
      mesh.material.color.setHex(color);
      if (mesh.material.emissive) mesh.material.emissive.setHex(chapter === 7 ? 0xffb93f : 0xff3519);
      mesh.material.opacity = 1;
      transform(mesh, lanternIndex, x, y, position.z, record.scale, record.scale, record.scale,
        Math.sin(local * 0.38 + record.phase) * 0.05, record.phase + sway * 0.08, Math.sin(local * 0.26 + record.phase) * 0.06);
      mesh.setColorAt(lanternIndex, instanceColor.setScalar(Math.max(0, flicker * fade)));
      const haloIndex = haloCount++;
      transform(pool.ornamentHalos, haloIndex, x, y, position.z,
        record.scale * (chapter === 7 ? 2.6 : 2.8), record.scale * (chapter === 7 ? 2.6 : 2.8), 1,
        0, camera.rotation.y, record.phase);
      pool.ornamentHalos.setColorAt(haloIndex, instanceColor.setHex(color).multiplyScalar(Math.max(0, flicker * fade)));
      const sideOnly = chapter !== 3 || Math.abs(position.x) > (world.path.geometry.parameters.width || 12) * 0.5 + 0.25;
      const groundIndex = glowCount++;
      transform(pool.ornamentGroundGlow, groundIndex, position.x, position.groundY + 0.035, position.z,
        sideOnly ? record.scale * (chapter === 7 ? 1.55 : 1.15) * groundGlowFade : 0,
        sideOnly ? record.scale * (chapter === 7 ? 1.55 : 1.15) * groundGlowFade : 0, 1, -Math.PI / 2);
      pool.ornamentGroundGlow.setColorAt(groundIndex, instanceColor.setHex(color).multiplyScalar(0.42 * groundGlowFade));
      if (fade > 0.01) lights.push({ x, y, z: position.z, intensity: flicker * fade });
    }
    pool.ornamentLanterns.forEach((mesh, index) => {
      mesh.count = counts[index]; mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    pool.ornamentHalos.count = haloCount;
    pool.ornamentHalos.instanceMatrix.needsUpdate = true;
    if (pool.ornamentHalos.instanceColor) pool.ornamentHalos.instanceColor.needsUpdate = true;
    pool.ornamentGroundGlow.count = glowCount;
    pool.ornamentGroundGlow.instanceMatrix.needsUpdate = true;
    if (pool.ornamentGroundGlow.instanceColor) pool.ornamentGroundGlow.instanceColor.needsUpdate = true;
    lights.sort((first, second) => second.intensity - first.intensity);
    lanternLights.forEach((light, index) => {
      const source = lights[index];
      light.visible = Boolean(source && retireFade > 0.02);
      light.color.setHex(chapter === 7 ? 0xffbf55 : 0xff4828);
      light.intensity = source ? source.intensity * settings.lanternGlow * 0.55 : 0;
      if (source) light.position.set(source.x, source.y, source.z);
    });
    if (chapter === 7 && pool.retiredAt !== null && pool.lanternRecords.length === 0) {
      pool.station = null;
      pool.root.visible = false;
    }
  }

  function spawnLanding(pool, elapsed, quality) {
    const chapter = pool.station.chapter.number;
    const limits = settings.chapters?.[chapter - 1] || {};
    const capacities = {
      shuriken: limits.weapons ?? settings.weapons,
      kunai: chapter === 6 ? (limits.weapons ?? settings.weapons) : 0,
      feather: limits.feathers ?? settings.feathers,
      lantern: limits.lanterns ?? settings.lanterns,
      ember: chapter === 5 ? settings.feathers : 0
    };
    if (chapter === 6 && pool.totalSpawned >= Math.floor(settings.weapons * quality)) return false;
    let kind = 'feather';
    if (chapter === 1) kind = 'shuriken';
    else if (chapter === 2) kind = 'feather';
    else if (chapter === 3) kind = 'feather';
    else if (chapter === 5) {
      const activeStars = pool.records.some((record) => record.kind === 'shuriken' && !record.removed);
      if (pool.specialStars < 4 && elapsed >= pool.nextSpecial && !activeStars) {
        kind = 'shuriken';
        pool.specialStars++;
        pool.nextSpecial = elapsed + 1.35;
      } else kind = Math.random() < 0.7 ? 'feather' : 'ember';
    } else if (chapter === 6) kind = pool.cycle++ % 6 === 0 ? 'shuriken' : 'kunai';
    const capacity = Math.floor((capacities[kind] || 0) * quality);
    if (landingCount(pool, kind) >= capacity || pool.records.length >= effectCapacity) return false;
    let offsetX = (Math.random() - 0.5) * ((world.path.geometry.parameters.width || 12) - 1.2);
    let offsetZ = Math.random() * (settings.landingBehind + settings.landingAhead) - settings.landingAhead;
    const ordinal = pool.totalSpawned;
    if (kind === 'shuriken' && chapter !== 6) {
      const angle = ordinal * 2.399963229728653 + Math.random() * 0.16;
      const radius = 0.68 + (ordinal % 7) * 0.045;
      const forward = Math.cos(angle);
      offsetX = Math.sin(angle) * settings.shurikenSide * radius;
      offsetZ = forward >= 0 ? -forward * settings.shurikenAhead * radius : -forward * settings.shurikenBehind * radius;
    } else if (chapter === 6) {
      const ringIndex = Math.floor(ordinal / 12);
      const angle = (ordinal % 12) * Math.PI / 6 + ringIndex * 0.31;
      const radius = 3.2 + ringIndex * 1.35;
      offsetX = Math.sin(angle) * Math.min(settings.shurikenSide * 0.9, radius * 0.48);
      offsetZ = -Math.cos(angle) * radius;
    }
    const record = { kind, offsetX, offsetZ, height: 40 + Math.random() * 40, start: elapsed,
      scale: 0.65 + Math.random() * 0.7, phase: Math.random() * Math.PI * 2,
      spin: THREE.MathUtils.clamp(settings.spinSpeed * (0.75 + Math.random() * 0.5), settings.minSpinSpeed, settings.maxSpinSpeed),
      speed: settings.fallSpeed, landed: false, landX: 0, landZ: 0, groundY: 0,
      landedAt: 0, lifetime: settings.stuckLifetime, removed: false, variant: Math.floor(Math.random() * 3), ordinal };
    if (kind === 'shuriken' || kind === 'kunai') record.speed = THREE.MathUtils.lerp(settings.minFallSpeed, settings.maxFallSpeed, Math.random());
    if (kind === 'feather') record.speed = settings.featherFallSpeed * (0.75 + Math.random() * 0.55);
    if (kind === 'lantern') { record.speed = settings.lanternFallSpeed * (0.85 + Math.random() * 0.3); record.lifetime = 8; }
    if (kind === 'ember') { record.speed = 8 + Math.random() * 5; record.scale *= 0.16; }
    if (chapter === 6) { record.offsetX = THREE.MathUtils.clamp(record.offsetX, -4.8, 4.8); record.tiltX = -0.55 + Math.random() * 1.1; record.tiltZ = -0.75 + Math.random() * 1.5; }
    if (chapter === 1) record.spin = THREE.MathUtils.clamp(settings.spinSpeed * (0.75 + Math.random() * 0.5), settings.minSpinSpeed, settings.maxSpinSpeed);
    if (chapter === 5 && kind === 'shuriken') record.speed *= 0.62;
    const point = roadLanding(pool.station, record, true);
    if (!point) return false;
    record.landX = point.x; record.landZ = point.z; record.groundY = point.y;
    if (chapter === 6) {
      const halfRoad = (world.path.geometry.parameters.width || 12) * 0.5 - 0.3;
      const startX = THREE.MathUtils.clamp(record.landX + (Math.random() - 0.5) * 5.2, -halfRoad, halfRoad);
      record.driftX = startX - record.landX;
      record.driftZ = (Math.random() - 0.5) * 8;
    }
    pool.records.push(record);
    pool.totalSpawned++;
    return true;
  }

  function updateLandingBackdrop(pool, time) {
    const station = pool.station;
    const chapter = station.chapter.number;
    const elapsed = Math.max(0, (time - pool.started) / 1000);
    const retired = pool.retiredAt === null ? 0 : THREE.MathUtils.clamp((time - pool.retiredAt) / 1100, 0, 1);
    const fade = 1 - retired;
    const middleZ = (station.zone.start + station.zone.end) * 0.5;
    for (const mesh of [...pool.weapons, ...pool.feathers, ...pool.lanterns, pool.streaks, pool.shadows, pool.dust,
      pool.sparks, pool.cracks, pool.rain, pool.splashes, pool.motes, pool.ash, pool.petals, pool.flames, pool.beams, pool.mist]) mesh.count = 0;
    pool.leaf.visible = pool.fan.visible = pool.crackLine.visible = false;
    pool.cloud.visible = pool.silhouette.visible = false;
    pool.moon.visible = chapter === 1 || chapter === 3;
    pool.eye.visible = chapter === 5;
    pool.moon.material.opacity = 0;
    pool.eye.material.opacity = 0;
    pool.beams.material.opacity = 0;
    pool.mist.material.opacity = 0;
    if (chapter === 1 || chapter === 3) {
      pool.moon.position.set(0, 38, middleZ - 15);
      pool.moon.scale.setScalar(50);
      pool.moon.material.color.setHex(chapter === 1 ? 0x7d6464 : 0xa52931);
      pool.moon.material.opacity = fade * (chapter === 1 ? 0.05 : 0.06 + 0.025 * Math.sin(elapsed * 1.1));
    }
    if (chapter === 5) {
      pool.eye.position.set(0, 48, middleZ);
      pool.eye.rotation.z = elapsed * 0.06;
      pool.eye.material.opacity = fade * 0.17;
      pool.beams.count = 4;
      pool.beams.material.color.setHex(0xa52931);
      pool.beams.material.opacity = fade * settings.glow * 0.34;
      for (let index = 0; index < pool.beams.count; index++) {
        const record = pool.feathersData[index + 10];
        transform(pool.beams, index, THREE.MathUtils.clamp(record.x, -5.7, 5.7), 25, record.z, 3, 50, 1, 0, camera.rotation.y, 0);
      }
      pool.beams.instanceMatrix.needsUpdate = true;
      pool.mist.count = 6;
      for (let index = 0; index < pool.mist.count; index++) {
        const record = pool.feathersData[index];
        transform(pool.mist, index, THREE.MathUtils.clamp(record.x + Math.sin(elapsed * 0.12 + index), -5.7, 5.7), record.ground + 0.06,
          record.z, 14, 8, 1, -Math.PI / 2);
      }
      pool.mist.material.opacity = fade * (0.03 + 0.04 * (1 - THREE.MathUtils.smoothstep(elapsed, 6, 8)));
      pool.mist.instanceMatrix.needsUpdate = true;
    }
  }

  function updateLandingPool(pool, time, quality, active) {
    if (!pool.station) { pool.root.visible = false; return; }
    pool.root.visible = true;
    const chapter = pool.station.chapter.number;
    const elapsed = Math.max(0, (time - pool.started) / 1000);
    if (chapter === 7) {
      updateOrnamentLanterns(pool, time, quality, chapter, active);
      if (pool.retiredAt !== null && pool.lanternRecords.length === 0) {
        pool.station = null;
        pool.root.visible = false;
      }
      return;
    }
    const retired = pool.retiredAt === null ? 0 : THREE.MathUtils.clamp((time - pool.retiredAt) / 1100, 0, 1);
    const poolFade = active ? 1 : 1 - retired;
    const simulationTime = chapter === 6 ? (elapsed >= 6 ? elapsed - 1 : Math.min(elapsed, 5)) : elapsed;
    const player = getPlayer();
    if (active && pool.retiredAt === null) {
      let interval = chapter === 1 ? (elapsed < settings.thinWaveSeconds ? 0.46 : elapsed < settings.heavyWaveSeconds ? 0.09 :
        elapsed < settings.waveDuration ? 0.56 : 0.82) :
        chapter === 2 ? 0.17 : chapter === 3 ? 0.22 : chapter === 5 ? 0.16 : 0.075;
      if (elapsed >= pool.nextSpawn && (chapter !== 1 || elapsed < settings.waveDuration)) {
        spawnLanding(pool, elapsed, quality);
        pool.nextSpawn = elapsed + interval / Math.max(quality, 0.7);
      }
    }
    pool.records = pool.records.filter((record) => !record.removed);
    const used = { starA: 0, starB: 0, kunai: 0, feather: [0, 0, 0], lantern: [0, 0], effect: 0 };
    const totals = { starA: 0, starB: 0, kunai: 0, feather: [0, 0, 0], lantern: [0, 0], effects: 0, ash: 0 };
    const brightestLanterns = [];
    for (const record of pool.records) {
      const local = Math.max(0, simulationTime - record.start);
      const fallDuration = record.height / record.speed;
      if (!record.landed && local >= fallDuration) {
        const point = roadLanding(pool.station, record, true);
        if (point) {
          record.landX = point.x; record.landZ = point.z; record.groundY = point.y;
          record.landed = true; record.landedAt = simulationTime;
          record.velocity = 0;
          if (record.kind === 'shuriken') {
            record.impactRotationX = chapter === 6 ? record.tiltX : 0;
            record.impactRotationY = (record.spin * Math.PI * 2 * local) % (Math.PI * 2);
            record.impactRotationZ = chapter === 6 ? record.tiltZ : 0;
            const tilt = THREE.MathUtils.lerp(settings.shurikenTiltMin, settings.shurikenTiltMax, Math.random());
            const tiltDirection = Math.random() * Math.PI * 2;
            record.finalRotationX = -Math.PI / 2 + tilt * Math.cos(tiltDirection);
            record.finalRotationY = record.impactRotationY;
            record.finalRotationZ = tilt * Math.sin(tiltDirection);
            record.spin = 0;
          }
          if (chapter === 6 && (record.kind === 'kunai' || record.kind === 'shuriken') && record.ordinal % 12 === 0) {
            pool.shakeAt = simulationTime;
            pool.shakePhase = record.phase;
          }
          if (time - clock.lastImpact >= 125) {
            impact(record.landX, chapter === 6 && record.kind === 'kunai'); clock.lastImpact = time;
          }
          const resting = pool.records.filter((item) => item.landed && !item.removed);
          if (resting.length >= settings.restingLimit) {
            const oldest = resting.reduce((first, item) => item.landedAt < first.landedAt ? item : first);
            oldest.lifetime = Math.min(oldest.lifetime, simulationTime - oldest.landedAt + 0.35);
          }
        } else record.removed = true;
      }
      const landedAge = record.landed ? Math.max(0, simulationTime - record.landedAt) : 0;
      if (record.landed && landedAge > record.lifetime + 0.8) { record.removed = true; continue; }
      let fadeAge = record.landed ? THREE.MathUtils.smoothstep(landedAge, Math.max(0, record.lifetime - 0.65), record.lifetime + 0.2) : 0;
      let fade = poolFade * (1 - fadeAge);
      let worldX = record.landX;
      let worldZ = record.landZ;
      let worldY = record.groundY;
      let falling = !record.landed;
      if (falling) {
        const point = roadLanding(pool.station, record, false);
        worldX = point.x; worldZ = point.z;
        const fallProgress = THREE.MathUtils.clamp(local / fallDuration, 0, 1);
        if (chapter === 6) {
          worldX += record.driftX * (1 - fallProgress);
          worldZ += record.driftZ * (1 - fallProgress);
        }
        worldY += Math.max(0, record.height - local * record.speed);
        if (record.kind === 'feather') worldX += Math.sin(local * 1.3 + record.phase) * 0.45;
        if (record.kind === 'lantern') worldX += Math.sin(local * 0.55 + record.phase) * 0.32;
      } else if (record.kind === 'kunai') worldY += 0.58 - fadeAge * 0.12;
      else if (record.kind === 'shuriken') worldY += 0.02 - fadeAge * 0.12;
      else if (record.kind === 'feather') worldY += 0.035 - fadeAge * 0.1;
      else if (record.kind === 'lantern') worldY += 0.62 - fadeAge * 0.12;
      else worldY += falling ? 0 : 0.05;
      const cameraClear = Math.hypot(worldX - player.x, worldZ - player.z) >= 2.05;
      if (record.landed && !cameraClear) {
        record.lifetime = Math.min(record.lifetime, landedAge + 0.2);
        fadeAge = THREE.MathUtils.smoothstep(landedAge, Math.max(0, record.lifetime - 0.65), record.lifetime + 0.2);
        fade = poolFade * (1 - fadeAge);
      }
      const scale = cameraClear ? record.scale * fade : 0;
      const effectSlot = used.effect++;
      if (record.kind === 'shuriken') {
        const index = record.phase < Math.PI ? used.starA++ : used.starB++;
        const spin = falling ? (record.spin * 2 * Math.PI * local) % (2 * Math.PI) : record.impactRotationY;
        const settle = record.landed ? THREE.MathUtils.clamp(landedAge / 0.15, 0, 1) : 0;
        const wobble = record.landed ? Math.sin(landedAge * 58 + record.phase) * 0.035 * (1 - settle) : 0;
        const rotationX = falling ? (chapter === 6 ? record.tiltX : 0) :
          THREE.MathUtils.lerp(record.impactRotationX, record.finalRotationX, settle) + wobble;
        const rotationY = falling ? spin : record.finalRotationY + Math.sin(landedAge * 43 + record.phase) * 0.025 * (1 - settle);
        const rotationZ = falling ? (chapter === 6 ? record.tiltZ : 0) :
          THREE.MathUtils.lerp(record.impactRotationZ, record.finalRotationZ, settle) - wobble * 0.6;
        transform(pool.shuriken[record.phase < Math.PI ? 0 : 1], index, worldX, worldY, worldZ,
          scale, scale, scale, rotationX, rotationY, rotationZ);
      } else if (record.kind === 'kunai') {
        transform(pool.kunai, used.kunai++, worldX, worldY, worldZ, scale, scale, scale,
          falling ? record.tiltX : record.tiltX * 0.15, falling ? record.phase + local * 2 : record.phase, falling ? record.tiltZ : record.tiltZ * 0.15);
      } else if (record.kind === 'feather') {
        const variant = record.variant;
        const index = used.feather[variant]++;
        transform(pool.feathers[variant], index, worldX, worldY, worldZ, scale, scale, scale,
          record.landed ? -Math.PI / 2 : Math.sin(local * 2.2 + record.phase) * 0.65,
          record.phase + local * (record.landed ? 0.1 : 0.75), record.landed ? 0 : Math.sin(local * 1.4 + record.phase) * 0.5);
      } else if (record.kind === 'lantern') {
        const variant = Math.floor(record.phase * 10) % 2;
        const index = used.lantern[variant]++;
        const flicker = 0.92 + 0.08 * Math.sin(elapsed * 2.1 + record.phase);
        transform(pool.lanterns[variant], index, worldX, worldY, worldZ, scale, scale, scale,
          Math.sin(local * 0.4 + record.phase) * 0.06, record.phase + Math.sin(local * 0.32) * 0.08, 0);
        pool.lanterns[variant].setColorAt(index, instanceColor.setScalar(flicker * fade));
        brightestLanterns.push({ x: worldX, y: worldY, z: worldZ, brightness: flicker * fade });
      }
      transform(pool.shadows, effectSlot, worldX, record.groundY + 0.025, worldZ,
        falling && cameraClear ? 0.75 * scale : 0, falling && cameraClear ? 0.75 * scale : 0, 1, -Math.PI / 2);
      transform(pool.streaks, effectSlot, worldX, worldY + 1.5, worldZ,
        falling && (record.kind === 'shuriken' || record.kind === 'kunai') ? 0.1 * scale : 0,
        falling && (record.kind === 'shuriken' || record.kind === 'kunai') ? Math.min(7, record.speed * 0.075) * scale : 0,
        1, 0, camera.rotation.y, record.phase);
      transform(pool.bladeGlints, effectSlot, worldX + Math.sin(record.phase + local * record.spin) * 0.12,
        worldY + 0.12, worldZ, chapter === 6 && falling && (record.kind === 'kunai' || record.kind === 'shuriken') ? 0.035 * scale : 0,
        chapter === 6 && falling && (record.kind === 'kunai' || record.kind === 'shuriken') ? 0.48 * scale : 0,
        1, 0, camera.rotation.y, record.phase + local * (record.kind === 'shuriken' ? record.spin : 2));
      const impactAge = record.landed ? simulationTime - record.landedAt : Infinity;
      const puff = record.landed ? Math.max(0, 1 - impactAge / 0.55) * poolFade : 0;
      transform(pool.dust, effectSlot, worldX, record.groundY + 0.2, worldZ, puff * 1.5, puff, 1);
      transform(pool.sparks, effectSlot, worldX, record.groundY + 0.45, worldZ,
        record.landed && (record.kind === 'shuriken' || record.kind === 'kunai') ? puff * 0.7 : 0,
        record.landed && (record.kind === 'shuriken' || record.kind === 'kunai') ? puff * 1.4 : 0, 1);
      transform(pool.embers, effectSlot, worldX, falling ? worldY : worldY + 0.06, worldZ,
        record.kind === 'ember' ? scale : 0, record.kind === 'ember' ? scale * 1.4 : 0, 1, 0, camera.rotation.y, record.phase + local);
      transform(pool.halos, effectSlot, worldX, worldY, worldZ,
        record.kind === 'lantern' ? scale * 2.8 * (0.92 + 0.08 * Math.sin(elapsed * 2.1 + record.phase)) : 0,
        record.kind === 'lantern' ? scale * 2.8 : 0, 1, 0, camera.rotation.y, 0);
      transform(pool.glowPools, effectSlot, worldX, record.groundY + 0.04, worldZ,
        record.kind === 'lantern' ? scale * 1.5 : 0, record.kind === 'lantern' ? scale * 1.5 : 0, 1, -Math.PI / 2);
      transform(pool.flames, effectSlot, worldX, record.groundY + 0.48, worldZ,
        chapter === 6 && record.landed && record.kind === 'kunai' && record.ordinal % 3 !== 1 ? scale * 0.8 : 0,
        chapter === 6 && record.landed && record.kind === 'kunai' && record.ordinal % 3 !== 1 ? scale * (1.1 + Math.sin(elapsed * 7 + record.phase) * 0.12) : 0,
        1, 0, camera.rotation.y, record.phase);
      const ringProgress = record.landed && chapter === 6 ? THREE.MathUtils.clamp(impactAge / settings.shockwaveDuration, 0, 1) : 1;
      const ringRadius = record.landed && chapter === 6 && ringProgress < 1 ?
        0.08 + ringProgress * settings.shockwaveRadius : 0;
      transform(pool.impactRings, effectSlot, worldX, record.groundY + 0.045, worldZ,
        ringRadius, ringRadius, 1, -Math.PI / 2);
      if (chapter === 6) pool.impactRings.setColorAt(effectSlot,
        instanceColor.setHex(0xc03c35).multiplyScalar(1 - ringProgress));
      const crackFade = record.landed && chapter === 6 && record.ordinal % 3 === 0 ?
        1 - THREE.MathUtils.smoothstep(landedAge, settings.crackDuration - 0.4, settings.crackDuration) : 0;
      transform(pool.impactCracks, effectSlot, worldX, record.groundY + 0.04, worldZ,
        crackFade * 0.72, crackFade * 0.72, 1, -Math.PI / 2, 0, record.phase);
      if (chapter === 6) pool.impactCracks.setColorAt(effectSlot,
        instanceColor.setHex(0xb22d36).multiplyScalar(crackFade));
      for (let ashIndex = 0; ashIndex < 3; ashIndex++) {
        const dissolving = record.landed ? THREE.MathUtils.smoothstep(landedAge, record.lifetime - 0.7, record.lifetime + 0.15) : 0;
        const ashScale = dissolving * poolFade * (0.12 + ashIndex * 0.04);
        transform(pool.ash, totals.ash++, worldX + Math.sin(record.phase + ashIndex * 2.1) * 0.24,
          record.groundY + 0.12 - dissolving * (0.2 + ashIndex * 0.12), worldZ + Math.cos(record.phase + ashIndex) * 0.2,
          ashScale, ashScale * 0.7, 1, 0, camera.rotation.y, record.phase + ashIndex);
      }
      totals.effects = Math.max(totals.effects, used.effect);
    }
    for (const [mesh, count] of [[pool.shuriken[0], used.starA], [pool.shuriken[1], used.starB], [pool.kunai, used.kunai],
      [pool.feathers[0], used.feather[0]], [pool.feathers[1], used.feather[1]], [pool.feathers[2], used.feather[2]],
      [pool.lanterns[0], used.lantern[0]], [pool.lanterns[1], used.lantern[1]]]) {
      mesh.count = count; mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    for (const mesh of [pool.shadows, pool.streaks, pool.dust, pool.sparks, pool.embers, pool.halos, pool.glowPools,
      pool.flames, pool.impactRings, pool.impactCracks, pool.bladeGlints]) {
      mesh.count = totals.effects; mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    pool.ash.count = totals.ash; pool.ash.instanceMatrix.needsUpdate = true;
    for (const [mesh, opacity] of [[pool.shadows, 0.2], [pool.streaks, 0.3], [pool.dust, 0.24],
      [pool.sparks, 0.46], [pool.ash, 0.22], [pool.embers, 0.5], [pool.halos, 0.54], [pool.glowPools, 0.36],
      [pool.flames, 0.28], [pool.impactRings, 0.24], [pool.impactCracks, 0.28], [pool.bladeGlints, 0.34]]) {
      mesh.material.opacity = opacity * poolFade;
    }
    brightestLanterns.sort((first, second) => second.brightness - first.brightness);
    lanternLights.forEach((light, index) => {
      const lantern = brightestLanterns[index];
      light.visible = Boolean(active && chapter === 3 && lantern);
      light.intensity = lantern ? lantern.brightness * settings.lanternGlow * 0.7 : 0;
      if (lantern) light.position.set(lantern.x, lantern.y, lantern.z);
    });
    if (chapter === 6 && Number.isFinite(pool.shakeAt)) {
      const shakeAge = simulationTime - pool.shakeAt;
      if (shakeAge >= 0 && shakeAge < 0.15) {
        const envelope = 1 - shakeAge / 0.15;
        camera.position.x += Math.sin(shakeAge * 68 + pool.shakePhase) * settings.kunaiShake * envelope;
        camera.position.y += Math.cos(shakeAge * 54 + pool.shakePhase) * settings.kunaiShake * 0.45 * envelope;
      } else if (shakeAge >= 0.15) pool.shakeAt = -Infinity;
    }
    if (chapter === 2 || chapter === 3) {
      const falling = pool.records.filter((record) => !record.landed && !record.removed).length;
      pool.skyGlow.position.set(0, chapter === 2 ? 18 : 20, player.z - 19);
      pool.skyGlow.scale.set(chapter === 2 ? 28 : 18, chapter === 2 ? 19 : 14, 1);
      pool.skyGlow.material.color.setHex(chapter === 2 ? 0xc77a43 : 0xb5412c);
      pool.skyGlow.material.opacity = poolFade * (chapter === 2 ? settings.glow * (0.08 + Math.min(0.18, falling * 0.003)) : 0.045);
    } else pool.skyGlow.material.opacity = 0;
    if (chapter === 3) updateOrnamentLanterns(pool, time, quality, chapter, active);
    if (retired >= 1) { pool.station = null; pool.records.length = 0; pool.root.visible = false; }
  }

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

  const chapterEffects = new Map();
  const effectKinds = { 1: 'shuriken', 2: 'leaves', 3: 'mist', 5: 'sparks', 6: 'kunai', 7: 'lantern' };

  function roadBatch(part, capacity, root, feather = false, petal = false) {
    const geometry = part.geometry.clone();
    geometry.computeBoundingBox();
    const alpha = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    alpha.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('gateAlpha', alpha);
    const material = part.material.clone();
    material.transparent = true;
    material.depthWrite = false;
    if (feather) {
      material.color.setHex(0x171317);
      if (material.emissive) material.emissive.setHex(0x22060a);
    }
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float gateAlpha;\nvarying float vGateAlpha;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGateAlpha = gateAlpha;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGateAlpha;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vGateAlpha;');
      if ((feather || petal) && material.isMeshStandardMaterial) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\ntotalEmissiveRadiance += vec3(0.10, 0.004, 0.012) * pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);');
    };
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    root.add(mesh);
    return { mesh, alpha };
  }

  function createSideLanterns(effect, station, time) {
    const root = effect.root;
    const lanterns = [parts.lanternA[0], parts.lanternB[0]].map((part) => {
      const batch = roadBatch(part, CHAPTER_3_LANTERN_COUNT, root);
      batch.mesh.name = 'chapter3-side-lantern';
      batch.mesh.geometry.computeBoundingSphere();
      const material = batch.mesh.material;
      material.color.setHex(0xe46b31);
      if (material.emissive) { material.emissive.setHex(0xe6370a); material.emissiveIntensity = LANTERN_GLOW_STRENGTH; }
      const minY = batch.mesh.geometry.boundingBox.min.y;
      const height = batch.mesh.geometry.boundingBox.max.y - minY;
      const compile = material.onBeforeCompile;
      material.onBeforeCompile = (shader) => {
        compile(shader);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLanternHeight;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLanternHeight = (position.y - ${minY.toFixed(5)}) / ${Math.max(height, 0.0001).toFixed(5)};`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLanternHeight;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.35 + 0.85 * sin(clamp(vLanternHeight, 0.0, 1.0) * 3.14159);');
      };
      material.customProgramCacheKey = () => 'chapter3-side-lantern';
      return batch;
    });
    const spriteMaterial = new THREE.MeshBasicMaterial({ color: 0xf04a18, map: glowTexture, transparent: true,
      opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const halo = roadBatch({ geometry: plane, material: spriteMaterial }, CHAPTER_3_LANTERN_COUNT, root);
    spriteMaterial.color.setHex(0xff7a31); spriteMaterial.opacity = 0.4;
    const core = roadBatch({ geometry: plane, material: spriteMaterial }, CHAPTER_3_LANTERN_COUNT, root);
    spriteMaterial.color.setHex(0xd32216); spriteMaterial.opacity = 0.22;
    const ground = roadBatch({ geometry: plane, material: spriteMaterial }, CHAPTER_3_LANTERN_COUNT, root);
    const canvas = document.createElement('canvas'); canvas.width = 4; canvas.height = 128;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, 'rgba(170,25,15,0)'); gradient.addColorStop(1, 'rgba(170,25,15,0.6)');
    context.fillStyle = gradient; context.fillRect(0, 0, 4, 128);
    const threadTexture = new THREE.CanvasTexture(canvas);
    spriteMaterial.map = threadTexture; spriteMaterial.color.setHex(0xb82d22); spriteMaterial.opacity = 0.35;
    const threads = roadBatch({ geometry: plane, material: spriteMaterial }, CHAPTER_3_LANTERN_COUNT, root);
    spriteMaterial.dispose();
    const haze = makePlaneInstances(plane, 6, 0x7f251b, 0.08, root, true, glowTexture);
    const lights = Array.from({ length: 3 }, () => { const light = new THREE.PointLight(0xff4a20, 0, 18, 2); root.add(light); return light; });
    const gatePillars = [];
    const matrix = new THREE.Matrix4();
    for (const gate of story.gates) {
      const pillars = gate.group.children.find((child) => child.isInstancedMesh && child.count === 3);
      if (!pillars) continue;
      for (let index = 0; index < 2; index++) {
        pillars.getMatrixAt(index, matrix);
        const point = new THREE.Vector3().setFromMatrixPosition(matrix);
        gate.group.localToWorld(point); gatePillars.push(point);
      }
    }
    return { lanterns, halo, core, ground, threads, threadTexture, haze, lights, gatePillars,
      records: [], nextSpawn: time, sequence: 0, station };
  }

  function updateSideLanterns(effect, curtain, time, delta, inside, quality) {
    const station = curtain.station;
    const mirror = station.mirror || { x: station.x, z: station.z + 0.08, ground: station.ground };
    const player = getPlayer();
    const roadCenter = world.path.position.x, halfWidth = world.path.geometry.parameters.width * 0.5;
    const capacity = Math.floor(CHAPTER_3_LANTERN_COUNT * quality);
    if (inside && time >= curtain.nextSpawn) {
      if (curtain.records.length < capacity) {
        const sequence = curtain.sequence++;
        const row = Math.floor(sequence / 2) % 3, side = sequence % 2 ? 1 : -1;
        const distance = THREE.MathUtils.lerp(...LANTERN_ROW_DISTANCES[row], Math.random());
        curtain.records.push({ row, side, distance, offsetZ: -45 + Math.random() * 57,
          height: THREE.MathUtils.lerp(LANTERN_HEIGHT_MIN + row * 3, Math.min(LANTERN_HEIGHT_MAX, LANTERN_HEIGHT_MIN + 4 + row * 5), Math.random()),
          startHeight: 40 + Math.random() * 20, phase: Math.random() * Math.PI * 2,
          scale: LANTERN_HEIGHT / sizes.lantern * (1 + row * 0.12), variant: sequence % 4 === 0 ? 1 : 0,
          started: time, groundY: world.floor.position.y, groundAt: 0, fade: 1 });
      }
      curtain.nextSpawn = Math.max(curtain.nextSpawn + 270 + Math.random() * 120, time - 350);
    }
    const counts = [0, 0];
    let visibleCount = 0;
    const lightCandidates = [];
    curtain.records = curtain.records.filter((record, recordIndex) => {
      const age = Math.max(0, (time - record.started) / 1000);
      const descent = (record.startHeight - record.height) / 4.2;
      const hangAge = Math.max(0, age - descent);
      if (hangAge >= 14) return false;
      record.fade = THREE.MathUtils.clamp(record.fade + delta * (recordIndex < capacity ? 1 : -1), 0, 1);
      if (!record.fade) return false;
      const sway = Math.sin(age * 0.5 + record.phase) * 0.2;
      const sphere = curtain.lanterns[record.variant].mesh.geometry.boundingSphere;
      const radius = (sphere.radius + sphere.center.length()) * record.scale;
      const clearance = Math.max(LANTERN_SIDE_MIN, radius + 0.05);
      const distance = THREE.MathUtils.clamp(record.distance + sway, clearance, 24);
      const x = roadCenter + record.side * (halfWidth + distance);
      const z = player.z + record.offsetZ;
      if (time >= record.groundAt) {
        rayOrigin.set(x, mirror.ground + 100, z); ray.set(rayOrigin, down); ray.far = 200;
        const hit = ray.intersectObjects([world.floor, world.platform].filter(Boolean), false)[0];
        if (hit) record.groundY = hit.point.y;
        record.groundAt = time + 700;
      }
      const progress = THREE.MathUtils.clamp(age / descent, 0, 1);
      const eased = 1 - (1 - progress) ** 2;
      const y = record.groundY + THREE.MathUtils.lerp(record.startHeight, record.height, eased) + (progress >= 1 ? Math.sin(age * 0.45 + record.phase) * 0.12 : 0);
      const clearMirror = story.stations.every((other) => {
        const otherMirror = other.mirror || { x: other.x, z: other.z };
        if (Math.hypot(x - otherMirror.x, z - otherMirror.z) < 4 + radius) return false;
        const dx = otherMirror.x - player.x, dz = otherMirror.z - player.z, length = dx * dx + dz * dz;
        const along = length ? THREE.MathUtils.clamp(((x - player.x) * dx + (z - player.z) * dz) / length, 0, 1) : 0;
        return along >= 1 || Math.hypot(x - player.x - dx * along, z - player.z - dz * along) >= 2.5 + radius;
      });
      const clear = clearMirror && curtain.gatePillars.every((pillar) => Math.hypot(x - pillar.x, z - pillar.z) >= 2 + radius);
      const flicker = 0.92 + 0.05 * Math.sin(age * 2.1 + record.phase) + 0.03 * Math.sin(age * 0.8 + record.phase * 2);
      const opacity = clear ? effect.strength * record.fade * THREE.MathUtils.smoothstep(age, 0, 0.8) *
        (1 - THREE.MathUtils.smoothstep(hangAge, 10, 14)) * flicker : 0;
      const localX = x - mirror.x, localY = y - mirror.ground, localZ = z - mirror.z;
      const batch = curtain.lanterns[record.variant], slot = counts[record.variant]++;
      transform(batch.mesh, slot, localX, localY, localZ, record.scale, record.scale, record.scale,
        Math.sin(age * 0.4 + record.phase) * 0.025, record.phase, Math.sin(age * 0.35 + record.phase) * 0.03);
      batch.alpha.setX(slot, opacity);
      const index = visibleCount++;
      const visualSize = LANTERN_HEIGHT * (1 + record.row * 0.12);
      transform(curtain.halo.mesh, index, localX, localY, localZ - 0.05, visualSize * 3, visualSize * 3, 1, 0, camera.rotation.y);
      transform(curtain.core.mesh, index, localX, localY, localZ, visualSize * 0.8, visualSize * 0.8, 1, 0, camera.rotation.y);
      transform(curtain.threads.mesh, index, localX, localY + visualSize * 0.5 + LANTERN_THREAD_LENGTH * 0.5, localZ,
        0.035, LANTERN_THREAD_LENGTH, 1, 0, camera.rotation.y);
      const poolSize = Math.min(visualSize * 1.4, distance * 1.7);
      transform(curtain.ground.mesh, index, localX, record.groundY - mirror.ground + 0.025, localZ, poolSize, poolSize, 1, -Math.PI / 2);
      for (const batch of [curtain.halo, curtain.core, curtain.threads, curtain.ground]) batch.alpha.setX(index, opacity);
      if (opacity > 0.05) lightCandidates.push({ x: localX, y: localY, z: localZ, brightness: opacity / (1 + Math.hypot(x - player.x, z - player.z) * 0.03) });
      return true;
    });
    curtain.lanterns.forEach((batch, index) => { batch.mesh.count = counts[index]; batch.mesh.instanceMatrix.needsUpdate = true; batch.alpha.needsUpdate = true; });
    for (const batch of [curtain.halo, curtain.core, curtain.threads, curtain.ground]) {
      batch.mesh.count = visibleCount; batch.mesh.instanceMatrix.needsUpdate = true; batch.alpha.needsUpdate = true;
    }
    for (let index = 0; index < 6; index++) {
      const side = index % 2 ? 1 : -1, row = Math.floor(index / 2);
      transform(curtain.haze, index, roadCenter + side * (halfWidth + 4 + row * 7) - mirror.x,
        world.floor.position.y - mirror.ground + 2, player.z - mirror.z - 15, 5, 35, 1, -Math.PI / 2);
    }
    curtain.haze.count = 6; curtain.haze.material.opacity = effect.strength * 0.08; curtain.haze.instanceMatrix.needsUpdate = true;
    lightCandidates.sort((first, second) => second.brightness - first.brightness);
    curtain.lights.forEach((light, index) => {
      const source = lightCandidates[index]; light.visible = Boolean(source);
      if (source) { light.position.set(source.x, source.y, source.z); light.intensity = source.brightness * 0.45; }
    });
  }

  function createRoadFall(effect, station, kind, time) {
    const capacity = kind === 'feather' ? CHAPTER_3_FEATHER_COUNT : PETAL_COUNT;
    const batches = [];
    let texture = null;
    if (kind === 'feather') {
      for (let index = 0; index < 3; index++) batches.push(roadBatch(parts.feathers[index % parts.feathers.length], capacity, effect.root, true));
    } else {
      const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 128;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 0, 128);
      gradient.addColorStop(0, '#410009'); gradient.addColorStop(0.3, '#b80c27');
      gradient.addColorStop(0.5, '#ed2441'); gradient.addColorStop(0.75, '#9d0c23'); gradient.addColorStop(1, '#3b0008');
      context.fillStyle = gradient; context.fillRect(0, 0, 32, 128);
      texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      const ribbon = new THREE.PlaneGeometry(1, 1, 4, 16);
      const positions = ribbon.attributes.position;
      for (let index = 0; index < positions.count; index++) {
        const height = positions.getY(index) + 0.5;
        positions.setX(index, positions.getX(index) * (0.08 + 0.25 * Math.sin(Math.PI * height)) + 0.12 * height * height);
        positions.setZ(index, 0.12 * height * height + 0.06 * Math.sin(Math.PI * height));
      }
      ribbon.computeVertexNormals(); ribbon.computeBoundingBox();
      const shape = new THREE.Shape();
      shape.moveTo(0, -0.5); shape.lineTo(-0.1, -0.15); shape.lineTo(-0.42, 0.02); shape.lineTo(-0.2, 0.08);
      shape.lineTo(-0.35, 0.32); shape.lineTo(-0.08, 0.21); shape.lineTo(0, 0.5);
      shape.lineTo(0.08, 0.21); shape.lineTo(0.35, 0.32); shape.lineTo(0.2, 0.08);
      shape.lineTo(0.42, 0.02); shape.lineTo(0.1, -0.15); shape.closePath();
      const leaf = new THREE.ShapeGeometry(shape);
      const leafUv = leaf.attributes.uv;
      for (let index = 0; index < leafUv.count; index++) leafUv.setXY(index, leafUv.getX(index) + 0.5, leafUv.getY(index) + 0.5);
      const material = new THREE.MeshStandardMaterial({ color: 0xffc7c7, map: texture, emissive: 0x8c071a,
        emissiveMap: texture, emissiveIntensity: 0.5, roughness: 0.75, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
      for (const geometry of [ribbon, leaf]) { batches.push(roadBatch({ geometry, material }, capacity, effect.root, false, true)); geometry.dispose(); }
      material.dispose();
    }
    return { kind, station, capacity, batches, texture, records: [], nextSpawn: time, started: time, sequence: 0 };
  }

  function roadSpot(station) {
    const player = getPlayer();
    const mirror = station.mirror || { x: station.x, z: station.z, ground: station.ground };
    const halfWidth = world.path.geometry.parameters.width * 0.5 - 0.6;
    const directionX = mirror.x - player.x, directionZ = mirror.z - player.z;
    const viewLength = directionX * directionX + directionZ * directionZ;
    for (let attempt = 0; attempt < 30; attempt++) {
      const x = world.path.position.x + (Math.random() * 2 - 1) * halfWidth;
      const z = player.z - 28 + Math.random() * 40;
      if (Math.hypot(x - player.x, z - player.z) < 2.5 || Math.hypot(x - mirror.x, z - mirror.z) < 3.5) continue;
      if (story.gates.some((gate) => Math.abs(z - gate.group.position.z) < 3)) continue;
      const along = viewLength ? THREE.MathUtils.clamp(((x - player.x) * directionX + (z - player.z) * directionZ) / viewLength, 0, 1) : 0;
      if (Math.hypot(x - player.x - directionX * along, z - player.z - directionZ * along) < 2.2) continue;
      rayOrigin.set(x, Math.max(player.y, mirror.ground) + 100, z);
      ray.set(rayOrigin, down); ray.far = 200;
      const hit = ray.intersectObject(world.path, false)[0];
      if (hit) return { x, z, ground: hit.point.y };
    }
    return null;
  }

  function spawnRoadFall(fall, time) {
    const spot = roadSpot(fall.station);
    if (!spot) return;
    const variant = fall.kind === 'feather' ? Math.floor(Math.random() * fall.batches.length) : (fall.sequence++ % 10 === 9 ? 1 : 0);
    const scale = fall.kind === 'feather' ? 0.6 + Math.random() * 0.45 : THREE.MathUtils.lerp(PETAL_SIZE_MIN, PETAL_SIZE_MAX, Math.random());
    const angle = Math.random() * Math.PI * 2;
    const tilt = Math.PI / 2;
    dummy.position.set(0, 0, 0); dummy.rotation.set(tilt, angle, 0);
    dummy.scale.setScalar(scale); dummy.updateMatrix();
    const bounds = fall.batches[variant].mesh.geometry.boundingBox.clone().applyMatrix4(dummy.matrix);
    fall.records.push({ ...spot, variant, scale, angle, tilt, roll: dummy.rotation.z,
      offsetY: -bounds.min.y + 0.015, height: 40 + Math.random() * 40,
      speed: fall.kind === 'feather' ? 4 + Math.random() * 1.8 : 3.5 + Math.random() * 2,
      startX: spot.x, startZ: spot.z,
      phase: Math.random() * Math.PI * 2, started: time, landed: null });
  }

  function updateRoadFall(effect, fall, time, delta, inside, quality) {
    const elapsed = (time - fall.started) / 1000;
    const target = Math.floor(fall.capacity * quality);
    const rate = fall.kind === 'feather' ? 12 : 20;
    if (inside && time >= fall.nextSpawn) {
      if (fall.records.length < target) spawnRoadFall(fall, time);
      fall.nextSpawn = Math.max(fall.nextSpawn + 1000 / rate, time - 1000 / rate);
    }
    const mirror = fall.station.mirror || { x: fall.station.x, z: fall.station.z, ground: fall.station.ground };
    const player = getPlayer();
    const counts = fall.batches.map(() => 0);
    fall.records = fall.records.filter((record, recordIndex) => {
      const age = Math.max(0, (time - record.started) / 1000);
      let y = record.ground + record.height - age * record.speed;
      if (record.landed === null && y <= record.ground + record.offsetY) {
        rayOrigin.set(record.x, record.ground + 100, record.z); ray.set(rayOrigin, down); ray.far = 200;
        const hit = ray.intersectObject(world.path, false)[0];
        if (hit) record.ground = hit.point.y;
        record.landed = time;
      }
      const landedAge = record.landed === null ? 0 : (time - record.landed) / 1000;
      if (record.landed !== null && landedAge >= settings.stuckLifetime) return false;
      record.qualityFade = THREE.MathUtils.clamp((record.qualityFade ?? 1) + delta * (recordIndex < target ? 2 : -1), 0, 1);
      if (!record.qualityFade) return false;
      const fade = effect.strength * record.qualityFade * THREE.MathUtils.smoothstep(age, 0, 0.8) * (record.landed === null ? 1 :
        1 - THREE.MathUtils.smoothstep(landedAge, settings.stuckLifetime - 1, settings.stuckLifetime));
      if (record.landed !== null) y = record.ground + record.offsetY;
      const approach = record.landed === null ? THREE.MathUtils.smoothstep(y - record.ground - record.offsetY, 0, 3) : 0;
      const sway = (Math.sin(age * 0.8 + record.phase) * 0.4 + Math.sin(age * 0.23 + record.phase) * 0.25 +
        (fall.kind === 'petal' ? WIND_STRENGTH * (Math.sin(elapsed * 0.25 + record.phase) * 0.55 + Math.sin(elapsed * 0.55) * 0.25) : 0)) * approach;
      const progress = THREE.MathUtils.clamp((record.ground + record.height - y) / Math.max(0.1, record.height - record.offsetY), 0, 1);
      const worldX = THREE.MathUtils.lerp(record.startX, record.x, progress) + sway;
      const worldZ = THREE.MathUtils.lerp(record.startZ, record.z, progress) + (fall.kind === 'petal' ? Math.cos(elapsed * 0.25 + record.phase) * WIND_STRENGTH * 0.4 * approach : 0);
      const clearView = fall.kind !== 'petal' || story.stations.every((other) => {
        const otherMirror = other.mirror || { x: other.x, z: other.z, ground: other.ground };
        if (y > otherMirror.ground + 8) return true;
        const dx = otherMirror.x - player.x, dz = otherMirror.z - player.z, length = dx * dx + dz * dz;
        const along = length ? THREE.MathUtils.clamp(((worldX - player.x) * dx + (worldZ - player.z) * dz) / length, 0, 1) : 0;
        return along >= 1 || Math.hypot(worldX - player.x - dx * along, worldZ - player.z - dz * along) >= 2.2;
      });
      const clear = clearView && Math.hypot(worldX - player.x, worldZ - player.z) >= 2.1 && (y - record.ground > 8 ||
        (Math.hypot(worldX - mirror.x, worldZ - mirror.z) >= 3.5 && !story.gates.some((gate) => Math.abs(worldZ - gate.group.position.z) < 3)));
      const x = worldX - mirror.x, z = worldZ - mirror.z;
      const rotationX = THREE.MathUtils.lerp(record.tilt, Math.sin(age * 1.5 + record.phase) * 0.65, approach);
      const rotationY = record.angle + age * 0.7 * approach;
      const rotationZ = THREE.MathUtils.lerp(record.roll, Math.sin(age * 1.1 + record.phase) * 0.7, approach);
      const batch = fall.batches[record.variant], index = counts[record.variant]++;
      const size = clear ? record.scale : 0;
      transform(batch.mesh, index, x, y - mirror.ground, z, size, size, size, rotationX, rotationY, rotationZ);
      batch.alpha.setX(index, fade);
      return true;
    });
    fall.batches.forEach((batch, index) => {
      for (const part of [batch, batch.edges].filter(Boolean)) {
        part.mesh.count = counts[index]; part.mesh.instanceMatrix.needsUpdate = true; part.alpha.needsUpdate = true;
      }
    });
  }

  function createAmbientEffect(station, kind, time) {
    const root = new THREE.Group();
    group.add(root);
    const mirror = station.mirror || { x: station.x, z: station.z + 0.08, ground: station.ground };
    const layers = [];
    const addLayer = (type, count, color, opacity) => {
      let geometry = plane;
      if (type === 'leaves') {
        const shape = new THREE.Shape();
        shape.moveTo(0, -0.5);
        shape.quadraticCurveTo(-0.4, 0, 0, 0.5);
        shape.quadraticCurveTo(0.4, 0, 0, -0.5);
        geometry = new THREE.ShapeGeometry(shape);
      }
      const mesh = makePlaneInstances(geometry, count, color, opacity, root, false, type === 'leaves' ? null : glowTexture);
      const records = Array.from({ length: count }, (_, index) => {
        const angle = index * Math.PI * (3 - Math.sqrt(5));
        const radius = EFFECT_AREA_RADIUS * (0.16 + Math.sqrt(Math.random()) * 0.82);
        const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
        rayOrigin.set(mirror.x + x, mirror.ground + EFFECT_SPAWN_HEIGHT + 100, mirror.z + z);
        ray.set(rayOrigin, down);
        ray.far = EFFECT_SPAWN_HEIGHT + 200;
        const hit = ray.intersectObjects([world.path, world.floor, world.platform].filter(Boolean), false)[0];
        if (type === 'leaves') mesh.setColorAt(index, instanceColor.setHex(index % 2 ? 0xb45c20 : 0x56803b));
        return { x, z, ground: hit ? hit.point.y - mirror.ground : 0, phase: Math.random() * Math.PI * 2,
          height: Math.random(), scale: 0.75 + Math.random() * 0.5 };
      });
      mesh.count = count;
      layers.push({ type, mesh, geometry, opacity, records });
    };
    if (kind === 'leaves') addLayer('leaves', LEAF_COUNT, 0xffffff, 0.9);
    if (kind === 'mist') {
      addLayer('mist', MIST_AMOUNT, 0xa22930, 0.28);
      addLayer('embers', EMBER_COUNT, 0x9c2020, 0.38);
    }
    if (kind === 'sparks') addLayer('sparks', SPARK_COUNT, 0xb52a2a, 0.55);
    let lightning = null;
    if (kind === 'sparks') {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 5 * 6), 3).setUsage(THREE.DynamicDrawUsage));
      lightning = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xa92a30, transparent: true, opacity: 0.3, depthWrite: false }));
      lightning.frustumCulled = false;
      root.add(lightning);
    }
    const effect = { root, kind, layers, lightning, strength: 0, started: time, nextFlicker: 0 };
    if (station.chapter.number === 3 || station.chapter.number === 5) {
      effect.roadFall = createRoadFall(effect, station, station.chapter.number === 3 ? 'feather' : 'petal', time);
    }
    if (station.chapter.number === 3) {
      effect.curtain = createSideLanterns(effect, station, time);
    }
    if (station.chapter.number === 5) {
      effect.petalMotes = makePlaneInstances(plane, 8, 0xb42530, 0.28, root, true, glowTexture);
      effect.petalWind = options.startPetalWind?.(PETAL_WIND_VOLUME);
    }
    chapterEffects.set(station, effect);
    console.info(`[Chapter effects] Chapter ${station.chapter.number}: ${kind}, ${layers.reduce((sum, layer) => sum + layer.records.length, 0)} particles${lightning ? ', 6 lightning lines' : ''}.`);
    return effect;
  }

  function updateAmbientEffect(effect, station, time, delta, inside, quality) {
    const elapsed = (time - effect.started) / 1000;
    for (const layer of effect.layers) {
      layer.mesh.material.opacity = effect.strength * layer.opacity;
      const layerCount = station.chapter.number === 3 || station.chapter.number === 5 ? Math.floor(layer.records.length * quality) : layer.records.length;
      layer.mesh.count = layerCount;
      for (let index = 0; index < layerCount; index++) {
        const record = layer.records[index];
        const phase = record.phase + elapsed * (layer.type === 'sparks' ? 1.4 : 0.4);
        const x = record.x + Math.sin(phase) * (layer.type === 'mist' ? 0.6 : 1.1);
        const z = record.z + Math.cos(phase * 0.8) * (layer.type === 'mist' ? 0.4 : 1.1);
        const height = layer.type === 'mist' ? 0.55 : layer.type === 'embers' ? 0.2 + ((record.height * 4 + elapsed * 0.38) % 4) :
          layer.type === 'sparks' ? 0.5 + ((record.height * 5 + elapsed * 1.1) % 5) : 0.8 + record.height * 6 + Math.sin(phase * 0.7) * 0.7;
        const size = record.scale * (layer.type === 'mist' ? 3.2 : layer.type === 'leaves' ? 0.38 : layer.type === 'embers' ? 0.16 : 0.13);
        transform(layer.mesh, index, x, record.ground + height, z, size, size * (layer.type === 'mist' ? 0.4 : 1), 1,
          layer.type === 'leaves' ? Math.sin(phase) * 0.7 : 0, layer.type === 'leaves' ? phase * 0.45 : camera.rotation.y,
          layer.type === 'leaves' ? phase * 0.55 : 0);
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
    }
    if (effect.lightning) {
      const positions = effect.lightning.geometry.attributes.position;
      if (time >= effect.nextFlicker) {
        for (let bolt = 0; bolt < 6; bolt++) {
          const record = effect.layers[0].records[bolt * 5];
          let x = record.x, y = record.ground + 0.7 + Math.random() * 4, z = record.z;
          for (let segment = 0; segment < 5; segment++) {
            const index = (bolt * 5 + segment) * 2;
            positions.setXYZ(index, x, y, z);
            x += (Math.random() - 0.5) * 0.5; y += 0.22; z += (Math.random() - 0.5) * 0.5;
            positions.setXYZ(index + 1, x, y, z);
          }
        }
        positions.needsUpdate = true;
        effect.nextFlicker = time + 1000 / LIGHTNING_FLICKER_RATE;
      }
      effect.lightning.material.opacity = effect.strength * (0.1 + 0.16 * Math.max(0, Math.sin(elapsed * LIGHTNING_FLICKER_RATE * Math.PI * 2)));
    }
    if (effect.roadFall) updateRoadFall(effect, effect.roadFall, time, delta, inside, quality);
    if (effect.curtain) updateSideLanterns(effect, effect.curtain, time, delta, inside, quality);
    if (effect.petalMotes) {
      const mirror = station.mirror || { x: station.x, z: station.z + 0.08, ground: station.ground };
      const player = getPlayer();
      const count = Math.floor(8 * quality);
      for (let index = 0; index < count; index++) {
        const x = world.path.position.x + Math.sin(index * 2.4) * 4;
        const z = player.z - 4 - index * 3;
        const clear = Math.hypot(x - player.x, z - player.z) > 2.5 && Math.hypot(x - mirror.x, z - mirror.z) > 4 &&
          !story.gates.some((gate) => Math.abs(z - gate.group.position.z) < 3);
        const y = world.landing.y + ((elapsed * 0.6 + index * 1.7) % 12);
        transform(effect.petalMotes, index, x - mirror.x, y - mirror.ground, z - mirror.z,
          clear ? 0.2 : 0, clear ? 0.2 : 0, 1, 0, camera.rotation.y);
      }
      effect.petalMotes.count = count; effect.petalMotes.material.opacity = effect.strength * 0.28;
      effect.petalMotes.instanceMatrix.needsUpdate = true;
      effect.petalWind?.update(effect.strength * (inside ? 1 : 0), elapsed);
    }
  }

  function createChapterEffect(station, time) {
    const root = new THREE.Group();
    group.add(root);
    const batches = [];
    const kind = effectKinds[station.chapter.number];
    if (kind === 'leaves' || kind === 'mist' || kind === 'sparks') {
      root.removeFromParent();
      return createAmbientEffect(station, kind, time);
    }
    const variants = kind === 'shuriken' ? [parts.starA[0], parts.starB[0]] :
      kind === 'feather' ? parts.feathers.slice(0, 3) :
      kind === 'lantern' ? [parts.lanternA[0], parts.lanternB[0]] : [parts.kunai[0]];
    const capacity = kind === 'lantern' ? MAX_LANTERNS : kind === 'feather' ? 24 : MAX_STUCK_OBJECTS + Math.ceil(KUNAI_SPAWN_PER_SECOND * KUNAI_FALL_SECONDS) + 2;
    for (let variant = 0; variant < variants.length; variant++) {
        const batchCount = capacity;
        const part = variants[variant];
        const geometry = part.geometry.clone();
        const alpha = new THREE.InstancedBufferAttribute(new Float32Array(batchCount), 1);
        alpha.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('gateAlpha', alpha);
        const material = part.material.clone();
        const opacity = material.opacity;
        material.transparent = true;
        material.depthWrite = false;
        material.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float gateAlpha;\nvarying float vGateAlpha;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGateAlpha = gateAlpha;');
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGateAlpha;')
            .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vGateAlpha;');
        };
        if (kind === 'feather') {
          material.color.setHex(0x171317);
          if (material.emissive) material.emissive.setHex(0x26090c);
        }
        if (kind === 'lantern' && material.emissive) {
          material.emissive.setHex(0xff9a42);
          material.emissiveIntensity = 0.6;
        }
        const mesh = new THREE.InstancedMesh(geometry, material, batchCount);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        root.add(mesh);
        batches.push({ mesh, alpha, opacity });
    }
    const dust = kind === 'shuriken' || kind === 'kunai' ? makePlaneInstances(plane, capacity, 0x9d6659, 0.3, root, false, glowTexture) : null;
    const effect = { root, batches, dust, kind, capacity, records: [], strength: 0, nextSpawn: time, sequence: 0 };
    chapterEffects.set(station, effect);
    console.info(`[Chapter effects] Chapter ${station.chapter.number}: ${kind}, maximum ${capacity} objects.`);
    return effect;
  }

  function disposeChapterEffect(station, effect) {
    effect.root.removeFromParent();
    for (const { mesh } of effect.batches || []) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    if (effect.dust) { effect.dust.material.dispose(); effect.dust.dispose(); }
    for (const layer of effect.layers || []) {
      if (layer.geometry !== plane) layer.geometry.dispose();
      layer.mesh.material.dispose();
      layer.mesh.dispose();
    }
    if (effect.lightning) { effect.lightning.geometry.dispose(); effect.lightning.material.dispose(); }
    if (effect.roadFall) {
      for (const batch of effect.roadFall.batches) for (const part of [batch, batch.edges].filter(Boolean)) {
        part.mesh.geometry.dispose(); part.mesh.material.dispose(); part.mesh.dispose();
      }
      effect.roadFall.texture?.dispose();
    }
    if (effect.curtain) {
      for (const batch of [...effect.curtain.lanterns, effect.curtain.halo, effect.curtain.core, effect.curtain.threads, effect.curtain.ground]) {
        batch.mesh.geometry.dispose(); batch.mesh.material.dispose(); batch.mesh.dispose();
      }
      effect.curtain.threadTexture.dispose(); effect.curtain.haze.material.dispose(); effect.curtain.haze.dispose();
      for (const light of effect.curtain.lights) light.removeFromParent();
    }
    if (effect.petalMotes) { effect.petalMotes.material.dispose(); effect.petalMotes.dispose(); }
    effect.petalWind?.dispose();
    chapterEffects.delete(station);
  }

  function spawnChapterObject(effect, station, time) {
    const mirror = station.mirror || { x: station.x, z: station.z + 0.08, ground: station.ground };
    const angle = effect.sequence++ * Math.PI * (3 - Math.sqrt(5));
    const radius = EFFECT_AREA_RADIUS * (effect.kind === 'lantern' ? 0.55 + Math.random() * 0.4 : 0.18 + Math.sqrt(Math.random()) * 0.8);
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    rayOrigin.set(mirror.x + x, mirror.ground + EFFECT_SPAWN_HEIGHT + 100, mirror.z + z);
    ray.set(rayOrigin, down);
    ray.far = EFFECT_SPAWN_HEIGHT + 200;
    const hit = ray.intersectObjects([world.path, world.floor, world.platform].filter(Boolean), false)[0];
    if (!hit) return;
    const variant = (effect.sequence - 1) % effect.batches.length;
    const scale = 0.75 + Math.random() * 0.5;
    const tilt = 0.12 + Math.random() * 0.15;
    const rotation = new THREE.Euler(effect.kind === 'shuriken' ? Math.PI / 2 + tilt : tilt, angle, 0.1);
    dummy.rotation.copy(rotation); dummy.scale.setScalar(scale); dummy.position.set(0, 0, 0); dummy.updateMatrix();
    const bounds = effect.batches[variant].mesh.geometry.boundingBox.clone().applyMatrix4(dummy.matrix);
    const ground = hit.point.y - mirror.ground;
    effect.records.push({ x, z, ground, variant, scale, tilt, angle, phase: Math.random() * Math.PI * 2,
      speed: effect.kind === 'lantern' ? LANTERN_RISE_SPEED * (0.8 + Math.random() * 0.4) :
        effect.kind === 'feather' ? 2 + Math.random() : EFFECT_SPAWN_HEIGHT / (effect.kind === 'kunai' ? KUNAI_FALL_SECONDS : SHURIKEN_FALL_SECONDS),
      swing: 0.15 + Math.random() * 0.35, started: time, landed: null,
      landingY: ground - bounds.min.y - 0.04 });
  }

  function updateChapterEffects(time, delta, active, enabled, quality) {
    const player = getPlayer();
    for (const station of story.stations) {
      const inside = enabled && active === station && player.z <= station.zone.start && player.z >= station.zone.end;
      let effect = chapterEffects.get(station);
      if (inside && !effect && effectKinds[station.chapter.number]) effect = createChapterEffect(station, time);
      if (!effect) continue;
      effect.strength = THREE.MathUtils.clamp(effect.strength + delta * (inside ?
        1 / EFFECT_FADE_IN_SECONDS : -1 / EFFECT_FADE_OUT_SECONDS), 0, 1);
      if (!inside && effect.strength === 0) { disposeChapterEffect(station, effect); continue; }
      const mirror = station.mirror || { x: station.x, z: station.z + 0.08, ground: station.ground };
      effect.root.position.set(mirror.x, mirror.ground, mirror.z);
      if (effect.layers) { updateAmbientEffect(effect, station, time, delta, inside, quality); continue; }
      const spawnRate = effect.kind === 'lantern' ? LANTERN_SPAWN_PER_SECOND : effect.kind === 'feather' ? 3 :
        effect.kind === 'kunai' ? KUNAI_SPAWN_PER_SECOND : SHURIKEN_SPAWN_PER_SECOND;
      if (inside && time >= effect.nextSpawn) {
        if (effect.records.length < effect.capacity) spawnChapterObject(effect, station, time);
        effect.nextSpawn = Math.max(effect.nextSpawn + 1000 / spawnRate, time - 1000 / spawnRate);
      }
      const stuck = effect.records.filter((record) => record.landed !== null);
      while (stuck.length > MAX_STUCK_OBJECTS) {
        const oldest = stuck.shift();
        effect.records.splice(effect.records.indexOf(oldest), 1);
      }
      const counts = effect.batches.map(() => 0);
      let dustCount = 0;
      effect.records = effect.records.filter((record) => {
        const age = Math.max(0, (time - record.started) / 1000);
        const lantern = effect.kind === 'lantern', feather = effect.kind === 'feather';
        let y = lantern ? record.ground - effect.batches[record.variant].mesh.geometry.boundingBox.min.y * record.scale + age * record.speed :
          record.ground + EFFECT_SPAWN_HEIGHT - age * record.speed;
        if (!lantern && !feather && record.landed === null && y <= record.landingY) {
          rayOrigin.set(mirror.x + record.x, mirror.ground + EFFECT_SPAWN_HEIGHT + 100, mirror.z + record.z);
          ray.set(rayOrigin, down);
          ray.far = EFFECT_SPAWN_HEIGHT + 200;
          const hit = ray.intersectObjects([world.path, world.floor, world.platform].filter(Boolean), false)[0];
          if (hit) {
            record.landingY += hit.point.y - mirror.ground - record.ground;
            record.ground = hit.point.y - mirror.ground;
            record.landed = time;
          } else y = record.landingY;
        }
        const landedAge = record.landed === null ? 0 : (time - record.landed) / 1000;
        if (record.landed !== null) y = record.landingY;
        if (lantern && y >= record.ground + EFFECT_SPAWN_HEIGHT || feather && y <= record.ground || landedAge >= STUCK_SECONDS) return false;
        const fade = lantern ? THREE.MathUtils.smoothstep(age, 0, 0.6) * (1 - THREE.MathUtils.smoothstep(y - record.ground, EFFECT_SPAWN_HEIGHT - 3, EFFECT_SPAWN_HEIGHT)) :
          feather ? THREE.MathUtils.smoothstep(age, 0, 0.3) * THREE.MathUtils.smoothstep(y - record.ground, 0, 2) :
          THREE.MathUtils.smoothstep(age, 0, 0.15) * (record.landed === null ? 1 : 1 - THREE.MathUtils.smoothstep(landedAge, STUCK_SECONDS - 0.5, STUCK_SECONDS));
        const swing = Math.sin(age * 0.8 + record.phase) * record.swing;
        const batch = effect.batches[record.variant], index = counts[record.variant]++;
        const rotationX = record.landed !== null ? (effect.kind === 'shuriken' ? Math.PI / 2 + record.tilt : record.tilt) :
          feather ? Math.sin(age * 2 + record.phase) * 0.5 : lantern ? swing * 0.15 : age * 3;
        const rotationY = record.landed !== null ? record.angle : record.angle + age * (lantern ? 0.15 : 2);
        const rotationZ = record.landed !== null ? 0.1 : feather ? Math.sin(age * 1.4 + record.phase) * 0.5 : 0;
        transform(batch.mesh, index, record.x + (record.landed === null && (lantern || feather) ? swing : 0), y, record.z,
          record.scale, record.scale, record.scale, rotationX, rotationY, rotationZ);
        batch.alpha.setX(index, fade);
        if (effect.dust && record.landed !== null && landedAge < 0.5) {
          const size = 0.3 + landedAge * 1.2;
          transform(effect.dust, dustCount++, record.x, record.ground + 0.06, record.z, size, size, 1, 0, camera.rotation.y, 0);
        }
        return true;
      });
      for (const batch of effect.batches) {
        batch.mesh.material.opacity = effect.strength * batch.opacity;
        batch.mesh.count = counts[effect.batches.indexOf(batch)];
        batch.mesh.instanceMatrix.needsUpdate = true;
        batch.alpha.needsUpdate = true;
      }
      if (effect.dust) {
        effect.dust.count = dustCount; effect.dust.material.opacity = effect.strength * 0.3;
        effect.dust.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function updatePool(pool, time, quality) {
    if (!pool.station) { pool.root.visible = false; return; }
    const station = pool.station;
    const chapter = station.chapter.number;
    const config = { ...settings.chapters?.[chapter - 1], ...(chapter === 3 || chapter === 4 ? { feathers: 0 } : {}) };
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

    const rainCount = chapter === 4 ? Math.floor(RAIN_STREAK_COUNT * quality) : 0;
    pool.rain.count = rainCount; pool.splashes.count = chapter === 4 ? 24 : 0;
    pool.rain.material.opacity = fade * (0.08 + intro * 0.16);
    for (let index = 0; index < rainCount; index++) {
      const layer = index % 3;
      const x = player.x + (random(index * 3 + 1) - 0.5) * RAIN_BOX_SIZE.width;
      const z = player.z + (random(index * 3 + 2) - 0.5) * RAIN_BOX_SIZE.depth;
      const y = world.landing.y + ((random(index * 3 + 3) * RAIN_BOX_SIZE.height - elapsed * (19 + layer * 3) + 10000) % RAIN_BOX_SIZE.height);
      const nearPlayer = Math.hypot(x - player.x, z - player.z) < 4;
      const mirror = station.mirror || { x: station.x, z: station.z };
      const nearMirror = Math.hypot(x - mirror.x, z - mirror.z) < 4;
      const nearGate = story.gates.some((gate) => Math.abs(z - gate.group.position.z) < 1.5 && Math.abs(x) < 8);
      transform(pool.rain, index, x, y, z, nearPlayer || nearMirror || nearGate ? 0 : 0.025, 0.7 + layer * 0.3, 1, 0, camera.rotation.y, 0.03);
    }
    for (let index = 0; index < pool.splashes.count; index++) {
      const drop = index * Math.floor(RAIN_STREAK_COUNT / 24);
      const layer = drop % 3, speed = 19 + layer * 3;
      const x = player.x + (random(drop * 3 + 1) - 0.5) * RAIN_BOX_SIZE.width;
      const z = player.z + (random(drop * 3 + 2) - 0.5) * RAIN_BOX_SIZE.depth;
      const height = (random(drop * 3 + 3) * RAIN_BOX_SIZE.height - elapsed * speed + 10000) % RAIN_BOX_SIZE.height;
      const age = (RAIN_BOX_SIZE.height - height) / speed;
      const mirror = station.mirror || { x: station.x, z: station.z };
      const clear = Math.hypot(x - player.x, z - player.z) >= 4 && Math.hypot(x - mirror.x, z - mirror.z) >= 4 &&
        !story.gates.some((gate) => Math.abs(z - gate.group.position.z) < 1.5 && Math.abs(x) < 8);
      rayOrigin.set(x, world.landing.y + RAIN_BOX_SIZE.height + 10, z); ray.set(rayOrigin, down); ray.far = RAIN_BOX_SIZE.height + 100;
      const hit = ray.intersectObjects([world.path, world.floor, world.platform].filter(Boolean), false)[0];
      const radius = hit && clear && age < 0.6 ? 0.08 + age * 0.8 : 0;
      transform(pool.splashes, index, x, (hit?.point.y ?? world.landing.y) + 0.04, z, radius, radius, 1, -Math.PI / 2);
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
    pool.eye.visible = chapter === 5; pool.eye.position.set(0, 48, middleZ);
    if (chapter === 5) { pool.eye.lookAt(camera.position); pool.eye.rotateZ(elapsed * 0.06); }
    pool.eye.material.opacity = fade * (0.14 + intro * 0.05);
    pool.moon.visible = chapter === 1 || chapter === 3;
    pool.moon.position.set(0, 38, middleZ - 15); pool.moon.scale.setScalar(50);
    pool.moon.material.color.setHex(chapter === 1 ? 0x7d6464 : 0xa52931);
    pool.moon.material.opacity = fade * (chapter === 1 ? 0.05 + intro * 0.07 : 0.06 + 0.025 * Math.sin(elapsed * 1.1));
    pool.cloud.visible = chapter === 4; pool.cloud.position.set(player.x, 40, player.z - 20); pool.cloud.scale.set(65, 20, 1);
    pool.cloud.material.opacity = fade * (0.07 + 0.025 * (0.5 + 0.5 * Math.sin(elapsed * 0.45)));
    pool.cloudGlow.visible = pool.horizon.visible = chapter === 4;
    pool.cloudGlow.position.set(player.x, 37, player.z - 24); pool.cloudGlow.scale.set(42, 14, 1);
    pool.cloudGlow.material.opacity = fade * (0.025 + 0.025 * (0.5 + 0.5 * Math.sin(elapsed * 0.32)));
    pool.horizon.position.set(player.x, 2, player.z - 45); pool.horizon.scale.set(40, 4, 1);
    pool.horizon.material.opacity = fade * 0.09;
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
    updateChapterEffects(time, delta, active, enabled, quality);
    const legacyStation = enabled && active && [3, 4, 5].includes(active.chapter.number) ? active : null;
    let activePool = pools.find((pool) => pool.station === legacyStation && pool.retiredAt === null);
    if (legacyStation && !activePool) {
      activePool = createPool();
      startPool(activePool, legacyStation, time);
      pools.push(activePool);
    }
    for (const pool of [...pools]) {
      if (pool !== activePool && pool.retiredAt === null) pool.retiredAt = time;
      updatePool(pool, time, quality);
      if (!pool.station) { disposePool(pool); pools.splice(pools.indexOf(pool), 1); }
    }
    group.visible = enabled || chapterEffects.size > 0;
    freezeWash.style.opacity = '0';
    world.path.material.color.copy(baseRoadColor);
    if (baseTileColor) world.tiles.material.color.copy(baseTileColor);
    if (legacyStation?.chapter.number === 4) {
      world.path.material.color.multiplyScalar(0.7);
      if (baseTileColor) world.tiles.material.color.multiplyScalar(0.72);
    }
    lanternLights.forEach((light) => { light.visible = false; light.intensity = 0; });
  }
  function disposePool(pool) {
    pool.root.traverse((object) => {
      if (object.material) for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      if (object.geometry && object.geometry !== plane && object.geometry !== ring && !Object.values(parts).flat().some((part) => part.geometry === object.geometry)) object.geometry.dispose();
      if (object.isInstancedMesh) object.dispose();
    });
    pool.root.removeFromParent();
  }
  return { group, parts, environment, update, dispose() {
    freezeWash.remove();
    world.path.material.color.copy(baseRoadColor);
    if (baseTileColor) world.tiles.material.color.copy(baseTileColor);
    for (const [station, effect] of chapterEffects) disposeChapterEffect(station, effect);
    for (const pool of pools) disposePool(pool);
    for (const pool of landingPools) disposePool(pool);
    lanternLights.forEach((light) => light.removeFromParent());
    plane.dispose(); ring.dispose(); glowTexture.dispose(); leafTexture.dispose(); fanTexture.dispose(); crackTexture.dispose(); petalTexture.dispose();
    for (const list of Object.values(parts)) for (const part of list) { part.geometry.dispose(); part.material.dispose(); }
    environment.dispose(); group.removeFromParent();
  } };
}