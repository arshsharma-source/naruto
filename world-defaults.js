export const USE_BAKED_WORLD_DATA = true;

export const CUSTOM_SAKURA_TREES_DEFAULT = [
  { x: -45.25712768629901, z: 6.231237315744406, seed: 426523285 },
  { x: -53.59957326345692, z: 1.9844375597309996, seed: 3080959054 },
  { x: -32.127944610288004, z: -16.892554749387045, seed: 1440427527 },
  { x: -23.592747807268694, z: -7.399757932009967, seed: 4094863296 },
  { x: -53.915169107125415, z: 20.160876834001158, seed: 2454331769 },
  { x: -63.13470360799006, z: 7.450307552151068, seed: 187172957 },
  { x: -69.77203835896601, z: 42.81889934317148, seed: 2841608726 },
  { x: -47.488301173651806, z: 40.934664454523904, seed: 1201077199 },
  { x: -36.43956171597526, z: 49.87960910797767, seed: 3855512968 },
  { x: -46.024677744762144, z: 50.320293821090985, seed: 2214981441 },
  { x: -84.89511917402189, z: 34.61752961909232, seed: 574449914 },
  { x: -100.20586255514587, z: 9.594235705029815, seed: 3228885683 },
  { x: -91.6638515542201, z: 1.9549958865051313, seed: 1588354156 },
  { x: -110.27729946201141, z: 35.220289925475214, seed: 4242789925 },
  { x: -106.42797240124061, z: 41.7086866402934, seed: 2602258398 },
  { x: -100.99368372297788, z: 49.24860978269226, seed: 961726871 },
  { x: -65.41748628430427, z: 71.8501340948052, seed: 1975631113 },
  { x: -55.600790657342564, z: 74.40592748571966, seed: 335099586 },
  { x: -21.448932720844677, z: -50.27266606211096, seed: 2989535355 },
  { x: 1.9772293191751174, z: -9.813183983223288, seed: 2665563861 },
  { x: 14.86605592040642, z: -10.208058645048894, seed: 1025032334 },
  { x: -72.25248594267873, z: 69.36493776274497, seed: 3653272681 }
];

export const CANAL_PATH_DEFAULT = [
  { x: -27.43, z: 71.77 },
  { x: -29.95, z: 72.3 },
  { x: -38.01, z: 65.81 },
  { x: -45.65, z: 61.04 },
  { x: -57.77, z: 55.21 },
  { x: -76.92, z: 46.37 },
  { x: -96.59, z: 33.22 },
  { x: -104.97, z: 16.92 },
  { x: -111.4, z: 4.43 },
  { x: -113.38, z: -2.74 },
  { x: -117.89, z: -5.71 },
  { x: -119.75, z: -8.02 },
  { x: -121.85, z: -9.63 },
  { x: -123.37, z: -11.63 }
];

export const CANAL_WIDTHS_DEFAULT = [
  8.53, 11.56, 9.27, 8.64, 8.55, 8.6, 6.98,
  6.23, 12.44, 12.03, 13.07, 12.76, 14.51, 13.62
];

export const MODEL_PLACEMENTS_DEFAULT = {
  'sasuke_uchiha_hebi.glb': {
    x: -93.74739635782142, y: -1.9653179678905779, z: 53.558598308883184,
    rotation: 1.2043667810832162, scale: 6.089952815117521, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5
  },
  'naruto.glb': {
    x: -79.04504847941847, y: -1.9588516822346622, z: 59.38888413898551,
    rotation: 19.716563267948963, scale: 2.650343261029962, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5
  },
  'pain_free_fire_original_rig.glb': {
    x: -1.46, y: 20.688867785413947, z: -32.75, rotation: 0, scale: 20.5, offset: 59.14311019970454,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5,
    placementVersion: 6, hoverGlow: false, painRoofHeight: 55, painDefaultScale: 20.5,
    painDefaultFacing: 0, painEffects: true
  },
  'hokage_office.glb': {
    x: 1.68, y: 5.870219291576543, z: -37.4, rotation: 4.614650542273007, scale: 1, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5,
    placementVersion: 3, hoverGlow: true
  },
  'minato_kunai.glb': {
    x: -71.39942102151208, y: -1.8381331519612025, z: 22.94220434939658,
    rotation: -0.3332220392306443, scale: 50.302648297606915, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5,
    placementVersion: 'kunai-ground-v1', hoverGlow: true
  },
  'itachi_standing.glb': {
    x: -44.8836229566442, y: 0.12459673505799529, z: -53.95239530254624,
    rotation: 0.2992146928204096, scale: 3.172292666105657, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5,
    placementVersion: 'itachi-spawn-v1', hoverGlow: true
  },
  'pain-button': {
    x: -130.9714362891191, y: -5.153983588998007, z: 126.48256514406089,
    rotation: -2.725389476044661, scale: 1.1, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5
  },
  'valley_of_the_end.glb': {
    x: -382.3537181652751, y: -7.431928249892787, z: 407.22922444326116,
    rotation: 5.621674428025478, scale: 27.633896736380162, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5,
    placementVersion: 'valley-v3', hoverGlow: true
  },
  'valley-button': {
    x: -4.50853459028242, y: -0.011010950104546335, z: 5.448801229024738,
    rotation: 5.865751195462333, scale: 1.2100000000000002, offset: 0,
    brightness: 1, tint: 0, outline: false, aura: false, auraColor: 0, auraStrength: 0.5
  }
};

export const VALLEY_DUEL_DEFAULT = null;