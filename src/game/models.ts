import * as THREE from 'three';
import { FUEL_SPECS } from './storage';
import {
  createAlfaminoFasciaTexture,
  createBrushedMetalBumpTexture,
  createBuildingFacadeBumpTexture,
  createBuildingFacadeTexture,
  createCardboardTexture,
  createCeramicTileBumpTexture,
  createCeramicTileTexture,
  createConcreteBumpTexture,
  createCurbStripeTexture,
  createGentengRoofBumpTexture,
  createGentengRoofTexture,
  createLeafBladeTexture,
  createPalmBarkBumpTexture,
  createPalmBarkTexture,
  createPertaminoFasciaTexture,
  createSignTexture,
  createStuccoBumpTexture,
  createStuccoWallTexture,
  createTankPadTexture,
  createWoodBumpTexture,
  createWoodPlankTexture,
  LiveDispenserDisplay,
  LivePriceTotem,
} from './textures';
import { FuelType, VehicleKind } from './types';
import { CharacterRig, createNpcCharacterRig, NpcAnimState } from './npcs';
import { createDetailedVehicleModel, VehicleRig } from './vehicles';
export type { CharacterRig, NpcAnimState, VehicleRig };

export interface DispenserRig {
  group: THREE.Group;
  display: LiveDispenserDisplay;
  hoseGroup: THREE.Group;
  nozzleAnchor: THREE.Vector3; // local offset
  beaconMat: THREE.MeshStandardMaterial;
  setHoseTarget(worldTarget: THREE.Vector3 | null, fuel: FuelType): void;
  updateBrokenVisual(broken: boolean, elapsed: number): void;
}

export interface TankPadRig {
  group: THREE.Group;
  gaugeBars: Record<FuelType, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; maxH: number }>;
  fillAnchor: THREE.Vector3;
  updateLevels(ratios: Record<FuelType, number>): void;
}


export interface AlfaminoRig {
  group: THREE.Group;
  doorLeft: THREE.Group;
  doorRight: THREE.Group;
  interiorLight: THREE.PointLight;
  interiorLedMat: THREE.MeshStandardMaterial;
  cashierRig: CharacterRig;
  updateDoors(openFactor: number): void;
}

export interface FirstPersonHandsRig {
  group: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  nozzleGroup: THREE.Group;
  heldBoxGroup: THREE.Group;
  update(
    dt: number,
    elapsed: number,
    walkSpeed: number,
    bobPhase: number,
    isFueling: boolean,
    fuelType: FuelType,
    actionAmount: number,
    isHoldingBox?: boolean,
    isRepairing?: boolean,
  ): void;
}

const _matCache = new Map<string, THREE.MeshStandardMaterial>();
function stdMat(
  color: number,
  roughness = 0.65,
  metalness = 0.1,
  emissive = 0x000000,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  const key = `${color}_${roughness}_${metalness}_${emissive}_${emissiveIntensity}`;
  const hit = _matCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
  _matCache.set(key, mat);
  return mat;
}

function stuccoMat(color: number, aniso: number, roughness = 0.88, metalness = 0.03): THREE.MeshStandardMaterial {
  const key = `stucco_${color}_${roughness}_${metalness}`;
  const hit = _matCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    map: createStuccoWallTexture(color, aniso),
    bumpMap: createStuccoBumpTexture(aniso),
    bumpScale: 0.05,
    roughness,
    metalness,
  });
  _matCache.set(key, mat);
  return mat;
}

function tileMat(color: number, aniso: number, rx = 3, ry = 2, roughness = 0.48): THREE.MeshStandardMaterial {
  const key = `tile_${color}_${rx}_${ry}_${roughness}`;
  const hit = _matCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    map: createCeramicTileTexture(color, aniso, rx, ry),
    bumpMap: createCeramicTileBumpTexture(aniso, rx, ry),
    bumpScale: 0.032,
    roughness,
    metalness: 0.08,
  });
  _matCache.set(key, mat);
  return mat;
}

function woodMat(color: number, aniso: number, roughness = 0.72): THREE.MeshStandardMaterial {
  const key = `wood_${color}_${roughness}`;
  const hit = _matCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    map: createWoodPlankTexture(color, aniso),
    bumpMap: createWoodBumpTexture(aniso),
    bumpScale: 0.042,
    roughness,
    metalness: 0.05,
  });
  _matCache.set(key, mat);
  return mat;
}

function metalBumpMat(color: number, aniso: number, roughness = 0.34, metalness = 0.48): THREE.MeshStandardMaterial {
  const key = `metalb_${color}_${roughness}_${metalness}`;
  const hit = _matCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    color,
    bumpMap: createBrushedMetalBumpTexture(aniso),
    bumpScale: 0.018,
    roughness,
    metalness,
  });
  _matCache.set(key, mat);
  return mat;
}

function addShadowMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

export function createDispenserModel(index: number, aniso: number): DispenserRig {
  const group = new THREE.Group();
  const display = new LiveDispenserDisplay(aniso);

  // Island concrete plinth with Indonesian red/white curb stripes
  const curbMat = new THREE.MeshStandardMaterial({
    map: createCurbStripeTexture(aniso),
    bumpMap: createStuccoBumpTexture(aniso, 2, 1),
    bumpScale: 0.04,
    roughness: 0.85,
    metalness: 0.05,
  });
  addShadowMesh(group, new THREE.BoxGeometry(2.0, 0.22, 1.3), curbMat, 0, 0.11, 0, false, true);

  // Stainless steel base plate
  addShadowMesh(group, new THREE.BoxGeometry(1.18, 0.14, 0.72), stdMat(0x64748b, 0.35, 0.75), 0, 0.29, 0);

  // Main dispenser cabinet (glossy white enamel)
  addShadowMesh(group, new THREE.BoxGeometry(0.95, 1.48, 0.56), stdMat(0xf1f5f9, 0.32, 0.18), 0, 1.1, 0);

  // Pertamino red side trims & blue top hood
  addShadowMesh(group, new THREE.BoxGeometry(0.14, 1.56, 0.6), stdMat(0xdc2626, 0.3, 0.2), -0.49, 1.12, 0);
  addShadowMesh(group, new THREE.BoxGeometry(0.14, 1.56, 0.6), stdMat(0xdc2626, 0.3, 0.2), 0.49, 1.12, 0);
  addShadowMesh(group, new THREE.BoxGeometry(1.16, 0.32, 0.66), stdMat(0x0f4c9c, 0.34, 0.22), 0, 1.98, 0);

  // Fuel grade badge strip
  const grades: { x: number; hex: number }[] = [
    { x: -0.28, hex: 0x16a34a },
    { x: 0, hex: 0x2563eb },
    { x: 0.28, hex: 0xca8a04 },
  ];
  for (const g of grades) {
    addShadowMesh(group, new THREE.BoxGeometry(0.24, 0.14, 0.05), stdMat(g.hex, 0.4, 0.1), g.x, 1.98, 0.34, false, false);
    addShadowMesh(group, new THREE.BoxGeometry(0.24, 0.14, 0.05), stdMat(g.hex, 0.4, 0.1), g.x, 1.98, -0.34, false, false);
    // Nozzle holster & handle
    addShadowMesh(group, new THREE.BoxGeometry(0.1, 0.24, 0.12), stdMat(g.hex, 0.35, 0.35), g.x, 1.0, 0.31, false, false);
  }

  // Front & back live digital LED screens
  const screenMat = new THREE.MeshBasicMaterial({ map: display.texture });
  const screenFront = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.56), screenMat);
  screenFront.position.set(0, 1.5, 0.29);
  group.add(screenFront);
  const screenBack = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.56), screenMat);
  screenBack.position.set(0, 1.5, -0.29);
  screenBack.rotation.y = Math.PI;
  group.add(screenBack);

  // Safety yellow bollards on both sides of island
  const bollardGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.72, 10);
  const bollardMat = stdMat(0xfacc15, 0.42, 0.2);
  addShadowMesh(group, bollardGeo, bollardMat, -0.88, 0.36, 0.45);
  addShadowMesh(group, bollardGeo, bollardMat, 0.88, 0.36, 0.45);
  addShadowMesh(group, bollardGeo, bollardMat, -0.88, 0.36, -0.45);
  addShadowMesh(group, bollardGeo, bollardMat, 0.88, 0.36, -0.45);

  // Status beacon on top (green when ready, amber when customer waiting, blue when fueling)
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.25,
    metalness: 0.2,
    emissive: 0x22c55e,
    emissiveIntensity: 0.45,
  });
  addShadowMesh(group, new THREE.CylinderGeometry(0.11, 0.13, 0.16, 12), beaconMat, 0, 2.24, 0, false, false);

  // Unit number plate
  const numTex = createSignTexture(`${index + 1}`, '', '#0f172a', '#ffffff', '#e11d2a', aniso, 128, 128);
  const numMat = new THREE.MeshBasicMaterial({ map: numTex });
  const plateF = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), numMat);
  plateF.position.set(0, 2.2, 0.34);
  group.add(plateF);

  // Animated 3D fuel hose (smooth cylinder segments visible on all mobile/desktop GPUs)
  const hoseGroup = new THREE.Group();
  hoseGroup.visible = false;
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55, metalness: 0.15 });
  const segCount = 9;
  const segGeo = new THREE.CylinderGeometry(0.036, 0.036, 1, 6);
  const segMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < segCount; i++) {
    const seg = new THREE.Mesh(segGeo, hoseMat);
    seg.castShadow = false;
    hoseGroup.add(seg);
    segMeshes.push(seg);
  }
  const nozzleTip = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.16, 0.18),
    stdMat(0x1f2937, 0.35, 0.6),
  );
  hoseGroup.add(nozzleTip);
  group.add(hoseGroup);

  const nozzleAnchor = new THREE.Vector3(0.45, 1.45, 0.32);
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  const setHoseTarget = (worldTarget: THREE.Vector3 | null, fuel: FuelType) => {
    if (!worldTarget) {
      hoseGroup.visible = false;
      return;
    }
    hoseGroup.visible = true;
    hoseMat.color.setHex(
      fuel === 'pertalight' ? 0x16a34a : fuel === 'pertamaxx' ? 0x2563eb : 0xca8a04,
    );
    const localEnd = group.worldToLocal(worldTarget.clone());
    const p0 = nozzleAnchor;
    const p2 = localEnd;
    const midX = (p0.x + p2.x) * 0.5;
    const midY = Math.min(p0.y, p2.y) - 0.58;
    const midZ = (p0.z + p2.z) * 0.5;

    const evalPt = (t: number, out: THREE.Vector3) => {
      const omt = 1 - t;
      out.set(
        omt * omt * p0.x + 2 * omt * t * midX + t * t * p2.x,
        Math.max(0.18, omt * omt * p0.y + 2 * omt * t * midY + t * t * p2.y),
        omt * omt * p0.z + 2 * omt * t * midZ + t * t * p2.z,
      );
    };

    for (let i = 0; i < segCount; i++) {
      evalPt(i / segCount, _a);
      evalPt((i + 1) / segCount, _b);
      _dir.subVectors(_b, _a);
      const len = Math.max(0.05, _dir.length());
      const seg = segMeshes[i];
      seg.position.copy(_a).addScaledVector(_dir, 0.5);
      seg.scale.set(1, len * 1.08, 1);
      seg.quaternion.setFromUnitVectors(_up, _dir.normalize());
    }
    nozzleTip.position.copy(p2);
  };

  // Broken dispenser visual details: ajar service panel + rising smoke puffs + amber spark
  const brokenPanelPivot = new THREE.Group();
  brokenPanelPivot.position.set(-0.34, 0.72, 0.285);
  const serviceDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.52, 0.04),
    metalBumpMat(0xcbd5e1, aniso, 0.42, 0.65),
  );
  serviceDoor.position.set(0.34, 0, 0.02);
  brokenPanelPivot.add(serviceDoor);
  // Dark interior cavity visible when panel is ajar
  const cavity = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.46),
    stdMat(0x0f172a, 0.9, 0.1),
  );
  cavity.position.set(0, 0.72, 0.284);
  cavity.visible = false;
  group.add(cavity);
  // Tiny tangled wire accent inside cavity
  const wireMatR = stdMat(0xef4444, 0.6, 0.1);
  const wireMatY = stdMat(0xfacc15, 0.6, 0.1);
  const wireA = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.014, 6, 12, Math.PI * 1.2), wireMatR);
  wireA.position.set(-0.1, 0.7, 0.295);
  wireA.visible = false;
  group.add(wireA);
  const wireB = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 6, 12, Math.PI), wireMatY);
  wireB.position.set(0.12, 0.68, 0.295);
  wireB.rotation.z = 1.1;
  wireB.visible = false;
  group.add(wireB);
  group.add(brokenPanelPivot);

  const smokeGroup = new THREE.Group();
  smokeGroup.visible = false;
  const puffGeo = new THREE.SphereGeometry(0.16, 8, 7);
  const smokePuffs: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; driftX: number }[] = [];
  for (let s = 0; s < 5; s++) {
    const mat = new THREE.MeshBasicMaterial({
      color: s % 2 === 0 ? 0x64748b : 0x475569,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const m = new THREE.Mesh(puffGeo, mat);
    smokeGroup.add(m);
    smokePuffs.push({ mesh: m, mat, phase: s / 5, driftX: (s - 2) * 0.08 });
  }
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const sparkMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), sparkMat);
  sparkMesh.position.set(0.04, 0.74, 0.34);
  sparkMesh.visible = false;
  smokeGroup.add(sparkMesh);
  group.add(smokeGroup);

  const updateBrokenVisual = (broken: boolean, elapsed: number) => {
    smokeGroup.visible = broken;
    cavity.visible = broken;
    wireA.visible = broken;
    wireB.visible = broken;
    if (!broken) {
      brokenPanelPivot.rotation.set(0, 0, 0);
      return;
    }
    brokenPanelPivot.rotation.y = -0.68 + Math.sin(elapsed * 2.1) * 0.035;
    brokenPanelPivot.rotation.x = 0.06;
    for (const p of smokePuffs) {
      const t = (elapsed * 0.48 + p.phase) % 1;
      p.mesh.position.set(
        p.driftX + Math.sin(elapsed * 2.4 + p.phase * 6.28) * 0.14,
        0.78 + t * 1.95,
        0.38 + t * 0.25,
      );
      const sc = 0.65 + t * 1.35;
      p.mesh.scale.setScalar(sc);
      p.mat.opacity = Math.sin(t * Math.PI) * 0.46;
    }
    const sparkCycle = (elapsed * 3.7) % 1;
    sparkMesh.visible = sparkCycle < 0.14;
    if (sparkMesh.visible) {
      sparkMesh.rotation.set(elapsed * 18, elapsed * 12, 0);
      sparkMesh.scale.setScalar(0.8 + Math.random() * 0.7);
    }
  };

  return { group, display, hoseGroup, nozzleAnchor, beaconMat, setHoseTarget, updateBrokenVisual };
}

export function createCanopyStructure(
  width: number,
  depth: number,
  aniso: number,
  withLed: boolean,
): { group: THREE.Group; ledMeshes: THREE.MeshStandardMaterial[] } {
  const group = new THREE.Group();
  const ledMeshes: THREE.MeshStandardMaterial[] = [];

  const fasciaTex = createPertaminoFasciaTexture(aniso);
  const fasciaMat = new THREE.MeshStandardMaterial({
    map: fasciaTex,
    bumpMap: createBrushedMetalBumpTexture(aniso),
    bumpScale: 0.014,
    roughness: 0.35,
    metalness: 0.2,
  });
  const roofTopMat = metalBumpMat(0xe2e8f0, aniso, 0.58, 0.32);
  const ceilingMat = tileMat(0xf1f5f9, aniso, 6, 4, 0.52);

  const canopyY = 4.9;
  const canopyH = 1.05;

  // Main deck
  addShadowMesh(group, new THREE.BoxGeometry(width, 0.32, depth), roofTopMat, 0, canopyY + canopyH / 2 - 0.16, 0);
  addShadowMesh(group, new THREE.BoxGeometry(width - 0.12, 0.08, depth - 0.12), ceilingMat, 0, canopyY - canopyH / 2 + 0.04, 0, false, true);

  // 4 fascia sides
  const frontF = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, canopyH, 0.14), fasciaMat);
  frontF.position.set(0, canopyY, depth / 2);
  frontF.castShadow = true;
  group.add(frontF);

  const backF = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, canopyH, 0.14), fasciaMat);
  backF.position.set(0, canopyY, -depth / 2);
  backF.rotation.y = Math.PI;
  group.add(backF);

  const sideMat = stdMat(0xdc2626, 0.35, 0.18);
  const leftF = new THREE.Mesh(new THREE.BoxGeometry(0.16, canopyH, depth + 0.08), sideMat);
  leftF.position.set(-width / 2, canopyY, 0);
  leftF.castShadow = true;
  group.add(leftF);

  const rightF = new THREE.Mesh(new THREE.BoxGeometry(0.16, canopyH, depth + 0.08), sideMat);
  rightF.position.set(width / 2, canopyY, 0);
  rightF.castShadow = true;
  group.add(rightF);

  // Support pillars
  const colPositions: [number, number][] =
    width > 12
      ? [
          [-width * 0.33, -depth * 0.24],
          [-width * 0.33, depth * 0.24],
          [width * 0.33, -depth * 0.24],
          [width * 0.33, depth * 0.24],
        ]
      : [
          [-width * 0.3, 0],
          [width * 0.3, 0],
        ];
  const colMat = metalBumpMat(0xf1f5f9, aniso, 0.34, 0.42);
  const baseMat = stuccoMat(0xdc2626, aniso, 0.48, 0.14);
  for (const [cx, cz] of colPositions) {
    addShadowMesh(group, new THREE.CylinderGeometry(0.24, 0.28, canopyY - 0.5, 12), colMat, cx, (canopyY - 0.5) / 2, cz);
    addShadowMesh(group, new THREE.CylinderGeometry(0.32, 0.36, 0.9, 12), baseMat, cx, 0.45, cz);
  }

  // Ceiling LED recessed panels
  const cols = Math.max(2, Math.round(width / 4.2));
  const rows = Math.max(2, Math.round(depth / 3.8));
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const lx = -width / 2 + ((i + 0.5) * width) / cols;
      const lz = -depth / 2 + ((j + 0.5) * depth) / rows;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: withLed ? 0xf0f9ff : 0xfef3c7,
        emissiveIntensity: withLed ? 1.4 : 0.75,
        roughness: 0.2,
      });
      ledMeshes.push(mat);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.55), mat);
      panel.position.set(lx, canopyY - canopyH / 2 - 0.01, lz);
      group.add(panel);
    }
  }

  return { group, ledMeshes };
}

export function createUndergroundTankModel(aniso: number): TankPadRig {
  const group = new THREE.Group();

  // Concrete hazard containment pad flush on forecourt
  const padMat = new THREE.MeshStandardMaterial({
    map: createTankPadTexture(aniso),
    bumpMap: createConcreteBumpTexture(aniso, 2, 1),
    bumpScale: 0.055,
    roughness: 0.86,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  addShadowMesh(group, new THREE.BoxGeometry(7.2, 0.14, 3.8), padMat, 0, 0.07, 0, false, true);

  // Concrete bumper curb behind hatches
  addShadowMesh(group, new THREE.BoxGeometry(7.2, 0.34, 0.32), stdMat(0xfacc15, 0.72, 0.08), 0, 0.17, -1.75);

  const gaugeBars = {} as Record<FuelType, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; maxH: number }>;
  const specs: { id: FuelType; x: number }[] = [
    { id: 'pertalight', x: -2.1 },
    { id: 'pertamaxx', x: 0 },
    { id: 'dex', x: 2.1 },
  ];

  for (const s of specs) {
    const f = FUEL_SPECS[s.id];
    // Steel manhole collar & color-coded hatch lid
    addShadowMesh(group, new THREE.CylinderGeometry(0.68, 0.74, 0.16, 16), stdMat(0x334155, 0.45, 0.7), s.x, 0.16, 0.2, false, true);
    addShadowMesh(group, new THREE.CylinderGeometry(0.56, 0.56, 0.18, 16), stdMat(f.hex, 0.4, 0.35), s.x, 0.19, 0.2, false, true);
    // Brass fill valve cap
    addShadowMesh(group, new THREE.CylinderGeometry(0.14, 0.16, 0.22, 10), stdMat(0xf59e0b, 0.3, 0.85), s.x, 0.32, 0.2);

    // Tall breather vent pipe
    addShadowMesh(group, new THREE.CylinderGeometry(0.06, 0.06, 2.7, 8), stdMat(0x94a3b8, 0.35, 0.8), s.x - 0.55, 1.35, -1.35);
    addShadowMesh(group, new THREE.SphereGeometry(0.1, 10, 8), stdMat(f.hex, 0.4, 0.3), s.x - 0.55, 2.72, -1.35);

    // Live vertical sight-gauge pillar showing tank stock % right in 3D world!
    addShadowMesh(group, new THREE.BoxGeometry(0.42, 2.25, 0.28), stdMat(0x0f172a, 0.5, 0.4), s.x + 0.42, 1.12, -1.35);
    const glassCase = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 1.9, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, transparent: true, opacity: 0.4 }),
    );
    glassCase.position.set(s.x + 0.42, 1.15, -1.35);
    group.add(glassCase);

    const maxH = 1.82;
    const barMat = new THREE.MeshStandardMaterial({
      color: f.hex,
      emissive: f.hex,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, maxH, 0.22), barMat);
    bar.position.set(s.x + 0.42, 0.24 + maxH / 2, -1.35);
    group.add(bar);
    gaugeBars[s.id] = { mesh: bar, mat: barMat, maxH };
  }

  // Red APAR (fire extinguisher) box & traffic cones
  addShadowMesh(group, new THREE.BoxGeometry(0.55, 0.9, 0.38), stdMat(0xdc2626, 0.35, 0.25), -3.2, 0.45, -1.1);
  const coneMat = stdMat(0xf97316, 0.55, 0.05);
  addShadowMesh(group, new THREE.ConeGeometry(0.22, 0.62, 10), coneMat, 3.25, 0.31, 1.35);
  addShadowMesh(group, new THREE.ConeGeometry(0.22, 0.62, 10), coneMat, -3.25, 0.31, 1.35);

  const updateLevels = (ratios: Record<FuelType, number>) => {
    (Object.keys(gaugeBars) as FuelType[]).forEach((k) => {
      const r = THREE.MathUtils.clamp(ratios[k], 0.01, 1);
      const item = gaugeBars[k];
      item.mesh.scale.y = r;
      item.mesh.position.y = 0.24 + (item.maxH * r) / 2;
      if (ratios[k] <= 0.2) {
        item.mat.color.setHex(0xef4444);
        item.mat.emissive.setHex(0xef4444);
        item.mat.emissiveIntensity = 0.9;
      } else {
        item.mat.color.setHex(FUEL_SPECS[k].hex);
        item.mat.emissive.setHex(FUEL_SPECS[k].hex);
        item.mat.emissiveIntensity = 0.4;
      }
    });
  };

  return { group, gaugeBars, fillAnchor: new THREE.Vector3(0, 0.35, 0.8), updateLevels };
}

export function createOfficeModel(aniso: number): { group: THREE.Group; computerScreenMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  // Elevated tiled porch plinth
  addShadowMesh(group, new THREE.BoxGeometry(8.4, 0.28, 6.2), tileMat(0xcbd5e1, aniso, 4, 3, 0.56), 0, 0.14, 0, false, true);

  // Main office walls (textured warm off-white plaster)
  addShadowMesh(group, new THREE.BoxGeometry(7.6, 3.6, 5.2), stuccoMat(0xf8fafc, aniso, 0.86, 0.03), 0, 2.08, -0.2);

  // Accent corner pilasters & lower wainscot
  addShadowMesh(group, new THREE.BoxGeometry(7.72, 0.72, 5.32), tileMat(0x0f4c9c, aniso, 5, 1, 0.48), 0, 0.64, -0.2);

  // Overhanging red/white modern awning roof
  addShadowMesh(group, new THREE.BoxGeometry(8.8, 0.36, 6.6), metalBumpMat(0xdc2626, aniso, 0.42, 0.28), 0, 4.02, 0.1);
  addShadowMesh(group, new THREE.BoxGeometry(8.4, 0.18, 6.2), metalBumpMat(0xe2e8f0, aniso, 0.58, 0.25), 0, 4.28, 0.1);

  // Storefront glass windows (showing interior desk & glowing computer!)
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    roughness: 0.15,
    metalness: 0.3,
    transparent: true,
    opacity: 0.45,
  });
  const winFront = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.1, 0.08), glassMat);
  winFront.position.set(-1.3, 1.85, 2.42);
  group.add(winFront);

  // Window frame mullions
  addShadowMesh(group, new THREE.BoxGeometry(3.96, 0.12, 0.14), stdMat(0x334155, 0.4, 0.6), -1.3, 2.92, 2.42, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(3.96, 0.12, 0.14), stdMat(0x334155, 0.4, 0.6), -1.3, 0.78, 2.42, false, false);

  // Interior computer desk & monitor glowing inside the front window
  addShadowMesh(group, new THREE.BoxGeometry(2.1, 0.85, 0.9), stdMat(0x92400e, 0.7, 0.05), -1.3, 0.7, 1.45, false, false);
  const computerScreenMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  addShadowMesh(group, new THREE.BoxGeometry(0.95, 0.6, 0.08), computerScreenMat, -1.3, 1.5, 1.5, false, false);

  // Door with handle
  addShadowMesh(group, new THREE.BoxGeometry(1.32, 2.32, 0.12), woodMat(0x1e3a8a, aniso, 0.45), 2.1, 1.44, 2.42);
  addShadowMesh(group, new THREE.BoxGeometry(0.08, 0.42, 0.1), metalBumpMat(0xfacc15, aniso, 0.25, 0.88), 1.66, 1.38, 2.52, false, false);

  // Office signboard above awning
  const signTex = createSignTexture('KANTOR & KASIR', 'KOMPUTER MANAJEMEN · QRIS & TUNAI', '#0f2b5c', '#ffffff', '#e11d2a', aniso);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35, metalness: 0.15 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.05, 0.18), signMat);
  signBoard.position.set(0, 4.78, 2.8);
  signBoard.castShadow = true;
  group.add(signBoard);

  // AC Outdoor unit mounted on right wall
  addShadowMesh(group, new THREE.BoxGeometry(0.45, 0.65, 0.9), stdMat(0xe2e8f0, 0.5, 0.4), 4.02, 2.4, -0.5);

  return { group, computerScreenMat };
}

export function createAlfaminoModel(aniso: number): AlfaminoRig {
  const group = new THREE.Group();
  const outerW = 9.6;
  const outerD = 6.6;
  const wallH = 3.85;
  const wallT = 0.28;
  const floorY = 0.16;

  // Glossy ceramic tiled floor slab
  addShadowMesh(
    group,
    new THREE.BoxGeometry(outerW, floorY, outerD + 0.6),
    tileMat(0xf1f5f9, aniso, 6, 4, 0.34),
    0,
    floorY / 2,
    0.15,
    false,
    true,
  );
  // Subtle entrance welcome mat inside doorway
  addShadowMesh(group, new THREE.BoxGeometry(2.2, 0.03, 1.1), stuccoMat(0xd92128, aniso, 0.92, 0.02), 0, floorY + 0.015, 2.35, false, true);

  const wallExtMat = stuccoMat(0xf8fafc, aniso, 0.84, 0.03);
  const accentBlueMat = metalBumpMat(0x0f4c9c, aniso, 0.38, 0.35);
  const frameMat = metalBumpMat(0x1e3a8a, aniso, 0.32, 0.55);

  // Back wall (solid)
  addShadowMesh(group, new THREE.BoxGeometry(outerW, wallH, wallT), wallExtMat, 0, floorY + wallH / 2, -outerD / 2 + wallT / 2);
  // Left & Right solid walls
  addShadowMesh(group, new THREE.BoxGeometry(wallT, wallH, outerD), wallExtMat, -outerW / 2 + wallT / 2, floorY + wallH / 2, 0);
  addShadowMesh(group, new THREE.BoxGeometry(wallT, wallH, outerD), wallExtMat, outerW / 2 - wallT / 2, floorY + wallH / 2, 0);

  // Front wall with wide central doorway opening (x: -1.4..+1.4, height: 2.55)
  const frontZ = outerD / 2 - wallT / 2;
  // Corner pillars
  addShadowMesh(group, new THREE.BoxGeometry(1.05, wallH, wallT), wallExtMat, -outerW / 2 + 0.525, floorY + wallH / 2, frontZ);
  addShadowMesh(group, new THREE.BoxGeometry(1.05, wallH, wallT), wallExtMat, outerW / 2 - 0.525, floorY + wallH / 2, frontZ);
  // Low window kickwalls under storefront glass
  addShadowMesh(group, new THREE.BoxGeometry(2.4, 0.72, wallT), wallExtMat, -2.6, floorY + 0.36, frontZ);
  addShadowMesh(group, new THREE.BoxGeometry(2.4, 0.72, wallT), wallExtMat, 2.6, floorY + 0.36, frontZ);
  // Header lintel above glass windows & doorway
  addShadowMesh(group, new THREE.BoxGeometry(outerW, 1.25, wallT), wallExtMat, 0, floorY + 2.6 + 0.625, frontZ);

  // Clear storefront display windows (see inside!)
  const glassPaneMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.12,
    metalness: 0.25,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const winL = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.88, 0.06), glassPaneMat);
  winL.position.set(-2.6, floorY + 1.66, frontZ);
  group.add(winL);
  const winR = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.88, 0.06), glassPaneMat);
  winR.position.set(2.6, floorY + 1.66, frontZ);
  group.add(winR);

  // Doorway frame posts & track header
  addShadowMesh(group, new THREE.BoxGeometry(0.14, 2.64, 0.32), frameMat, -1.42, floorY + 1.32, frontZ);
  addShadowMesh(group, new THREE.BoxGeometry(0.14, 2.64, 0.32), frameMat, 1.42, floorY + 1.32, frontZ);
  addShadowMesh(group, new THREE.BoxGeometry(3.04, 0.14, 0.32), frameMat, 0, floorY + 2.6, frontZ);

  // Automatic sliding glass doors (left & right leaves)
  const makeDoorLeaf = (side: -1 | 1): THREE.Group => {
    const leaf = new THREE.Group();
    const lw = 1.38;
    const lh = 2.48;
    // Glass sheet
    const glass = new THREE.Mesh(new THREE.BoxGeometry(lw - 0.14, lh - 0.14, 0.05), glassPaneMat);
    glass.position.y = lh / 2;
    leaf.add(glass);
    // Blue aluminum frame bars
    addShadowMesh(leaf, new THREE.BoxGeometry(lw, 0.1, 0.08), accentBlueMat, 0, 0.05, 0, false, false);
    addShadowMesh(leaf, new THREE.BoxGeometry(lw, 0.1, 0.08), accentBlueMat, 0, lh - 0.05, 0, false, false);
    addShadowMesh(leaf, new THREE.BoxGeometry(0.08, lh, 0.08), accentBlueMat, -lw / 2 + 0.04, lh / 2, 0, false, false);
    addShadowMesh(leaf, new THREE.BoxGeometry(0.08, lh, 0.08), accentBlueMat, lw / 2 - 0.04, lh / 2, 0, false, false);
    // Yellow safety stripe across waist height
    addShadowMesh(leaf, new THREE.BoxGeometry(lw - 0.12, 0.1, 0.06), stdMat(0xfacc15, 0.45, 0.1), 0, 1.05, 0, false, false);
    // Vertical chrome push bar handle
    addShadowMesh(leaf, new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), stdMat(0xe2e8f0, 0.2, 0.9), -side * 0.48, 1.15, 0.07, false, false);
    leaf.position.set(side * 0.7, floorY, frontZ + 0.02);
    return leaf;
  };
  const doorLeft = makeDoorLeaf(-1);
  const doorRight = makeDoorLeaf(1);
  group.add(doorLeft);
  group.add(doorRight);

  // Exterior Alfamino fascia banner & roof deck
  const fasciaMat = new THREE.MeshStandardMaterial({
    map: createAlfaminoFasciaTexture(aniso),
    bumpMap: createBrushedMetalBumpTexture(aniso),
    bumpScale: 0.014,
    roughness: 0.35,
    metalness: 0.2,
  });
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(outerW + 0.3, 1.38, 0.24), fasciaMat);
  fascia.position.set(0, 4.35, outerD / 2 + 0.22);
  fascia.castShadow = true;
  group.add(fascia);
  addShadowMesh(group, new THREE.BoxGeometry(outerW + 0.3, 0.28, outerD + 0.7), metalBumpMat(0xd92128, aniso, 0.42, 0.24), 0, floorY + wallH + 0.12, 0.15);

  // Interior ceiling panels + warm LED light bars
  const interiorLedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfefce8,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  for (const [lx, lz] of [
    [-2.4, -1.1],
    [2.4, -1.1],
    [-2.4, 1.2],
    [2.4, 1.2],
  ]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.45), interiorLedMat);
    panel.position.set(lx, floorY + wallH - 0.05, lz);
    group.add(panel);
  }
  const interiorLight = new THREE.PointLight(0xfffbeb, 1.85, 11.5, 1.5);
  interiorLight.position.set(0, 3.25, 0.2);
  group.add(interiorLight);

  // ===== INTERIOR: Drinks Chiller Cooler on Back Wall =====
  const coolerX = -1.75;
  const coolerZ = -outerD / 2 + wallT + 0.48;
  addShadowMesh(group, new THREE.BoxGeometry(3.8, 2.35, 0.85), stdMat(0xe2e8f0, 0.4, 0.35), coolerX, floorY + 1.175, coolerZ);
  const coolerGlow = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbae6fd,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  addShadowMesh(group, new THREE.BoxGeometry(3.52, 1.85, 0.08), coolerGlow, coolerX, floorY + 1.28, coolerZ + 0.36, false, false);
  // Rows of colorful chilled drink bottles inside cooler
  const drinkColors = [0xef4444, 0x22c55e, 0x3b82f6, 0xf97316, 0xfacc15, 0x06b6d4];
  for (let row = 0; row < 4; row++) {
    const ry = floorY + 0.56 + row * 0.42;
    addShadowMesh(group, new THREE.BoxGeometry(3.5, 0.04, 0.25), stdMat(0x94a3b8, 0.5, 0.5), coolerX, ry, coolerZ + 0.44, false, false);
    for (let col = 0; col < 10; col++) {
      const bx = coolerX - 1.5 + col * 0.33;
      const bColor = drinkColors[(row * 3 + col) % drinkColors.length];
      addShadowMesh(
        group,
        new THREE.CylinderGeometry(0.055, 0.06, 0.26, 8),
        stdMat(bColor, 0.25, 0.15),
        bx,
        ry + 0.15,
        coolerZ + 0.46,
        false,
        false,
      );
    }
  }
  // Cooler brand top header
  const coolerHeader = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.32, 0.9),
    new THREE.MeshStandardMaterial({
      map: createSignTexture('MINUMAN DINGIN', '', '#0284c7', '#ffffff', '#facc15', aniso, 512, 96),
      roughness: 0.35,
    }),
  );
  coolerHeader.position.set(coolerX, floorY + 2.48, coolerZ);
  group.add(coolerHeader);

  // ===== INTERIOR: Stocked Gondola Snack Shelves =====
  const addGondola = (gx: number, gz: number, length: number, rotY: number) => {
    const rack = new THREE.Group();
    rack.position.set(gx, floorY, gz);
    rack.rotation.y = rotY;
    // White steel spine & endcaps
    addShadowMesh(rack, new THREE.BoxGeometry(0.08, 1.72, length), metalBumpMat(0xf1f5f9, aniso, 0.4, 0.3), 0, 0.86, 0);
    const shelfColors = [0xdc2626, 0xfacc15, 0x2563eb, 0x16a34a, 0xf97316, 0xec4899];
    for (let t = 0; t < 3; t++) {
      const sy = 0.38 + t * 0.48;
      addShadowMesh(rack, new THREE.BoxGeometry(0.72, 0.05, length), metalBumpMat(0xe2e8f0, aniso, 0.45, 0.3), 0, sy, 0);
      // Red Alfamino price strip
      addShadowMesh(rack, new THREE.BoxGeometry(0.74, 0.055, length), stdMat(0xd92128, 0.4, 0.1), 0, sy - 0.02, 0, false, false);
      // Colorful snack boxes on both sides
      const count = Math.floor(length / 0.42);
      for (let i = 0; i < count; i++) {
        const pz = -length / 2 + 0.28 + i * 0.42;
        for (const side of [-1, 1]) {
          const c = shelfColors[(t * 5 + i + (side > 0 ? 2 : 0)) % shelfColors.length];
          const bh = 0.22 + ((i + t) % 2) * 0.08;
          addShadowMesh(
            rack,
            new THREE.BoxGeometry(0.24, bh, 0.26),
            stdMat(c, 0.55, 0.05),
            side * 0.2,
            sy + bh / 2 + 0.025,
            pz,
            false,
            false,
          );
        }
      }
    }
    group.add(rack);
  };
  addGondola(-2.85, 0.35, 2.6, 0);
  addGondola(2.85, 0.95, 2.0, 0);

  // ===== INTERIOR: Cashier Counter, POS Terminal & Cashier NPC =====
  const counterX = 2.15;
  const counterZ = -1.35;
  addShadowMesh(group, new THREE.BoxGeometry(2.6, 0.98, 0.82), woodMat(0x92400e, aniso, 0.58), counterX, floorY + 0.49, counterZ);
  addShadowMesh(group, new THREE.BoxGeometry(2.7, 0.08, 0.92), stdMat(0xf8fafc, 0.35, 0.15), counterX, floorY + 1.0, counterZ);
  // Red Alfamino front counter stripe
  addShadowMesh(group, new THREE.BoxGeometry(2.62, 0.22, 0.06), stdMat(0xd92128, 0.42, 0.1), counterX, floorY + 0.72, counterZ + 0.41, false, false);
  // POS computer monitor & register
  addShadowMesh(group, new THREE.BoxGeometry(0.56, 0.38, 0.06), stdMat(0x0f172a, 0.3, 0.5), counterX - 0.55, floorY + 1.32, counterZ);
  addShadowMesh(
    group,
    new THREE.BoxGeometry(0.48, 0.3, 0.07),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.0, roughness: 0.2 }),
    counterX - 0.55,
    floorY + 1.32,
    counterZ + 0.01,
    false,
    false,
  );
  // Tiny countertop candy rack
  addShadowMesh(group, new THREE.BoxGeometry(0.58, 0.32, 0.34), stdMat(0xfacc15, 0.4, 0.1), counterX + 0.72, floorY + 1.18, counterZ + 0.08);

  // Live Alfamino cashier standing behind the counter
  const cashierRig = createCharacterModel(0xd92128, 0x0f4c9c);
  cashierRig.group.position.set(counterX, floorY, counterZ - 0.85);
  group.add(cashierRig.group);

  // Split AC unit high on back wall
  addShadowMesh(group, new THREE.BoxGeometry(1.5, 0.42, 0.32), stdMat(0xf1f5f9, 0.35, 0.2), 2.1, floorY + 3.05, -outerD / 2 + wallT + 0.16);

  // Outdoor Alfamino table/benches flanking entrance
  addShadowMesh(group, new THREE.BoxGeometry(1.4, 0.72, 0.75), stuccoMat(0xd92128, aniso, 0.55, 0.1), -3.0, 0.36, 4.1);
  addShadowMesh(group, new THREE.BoxGeometry(1.4, 0.72, 0.75), stuccoMat(0x0f4c9c, aniso, 0.55, 0.1), 3.0, 0.36, 4.1);

  const updateDoors = (openFactor: number) => {
    const f = THREE.MathUtils.clamp(openFactor, 0, 1);
    doorLeft.position.x = -0.7 - f * 1.18;
    doorRight.position.x = 0.7 + f * 1.18;
  };

  return { group, doorLeft, doorRight, interiorLight, interiorLedMat, cashierRig, updateDoors };
}

export function createToiletModel(aniso: number): THREE.Group {
  const group = new THREE.Group();
  addShadowMesh(group, new THREE.BoxGeometry(4.6, 0.2, 3.8), tileMat(0xcbd5e1, aniso, 3, 2, 0.58), 0, 0.1, 0, false, true);
  addShadowMesh(group, new THREE.BoxGeometry(4.2, 2.8, 3.2), tileMat(0xe0f2fe, aniso, 4, 3, 0.46), 0, 1.6, 0);
  addShadowMesh(group, new THREE.BoxGeometry(4.8, 0.32, 3.8), metalBumpMat(0x0284c7, aniso, 0.42, 0.25), 0, 3.12, 0);
  // Two doors
  addShadowMesh(group, new THREE.BoxGeometry(1.0, 2.0, 0.1), woodMat(0x0369a1, aniso, 0.5), -0.95, 1.2, 1.62);
  addShadowMesh(group, new THREE.BoxGeometry(1.0, 2.0, 0.1), woodMat(0xec4899, aniso, 0.5), 0.95, 1.2, 1.62);
  const signMat = new THREE.MeshStandardMaterial({
    map: createSignTexture('TOILET', 'BERSIH & GRATIS', '#0284c7', '#ffffff', '#fde047', aniso, 384, 144),
    roughness: 0.35,
  });
  const s = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.78, 0.14), signMat);
  s.position.set(0, 3.6, 1.55);
  group.add(s);
  return group;
}

export function createMusalaModel(aniso: number): THREE.Group {
  const group = new THREE.Group();
  addShadowMesh(group, new THREE.BoxGeometry(5.6, 0.26, 4.8), tileMat(0xe2e8f0, aniso, 4, 3, 0.48), 0, 0.13, 0, false, true);
  addShadowMesh(group, new THREE.BoxGeometry(4.8, 3.2, 4.0), stuccoMat(0xf8fafc, aniso, 0.84, 0.03), 0, 1.86, 0);
  // Flat green roof cornice
  addShadowMesh(group, new THREE.BoxGeometry(5.3, 0.35, 4.5), stuccoMat(0x15803d, aniso, 0.56, 0.12), 0, 3.62, 0);
  // Green dome (Lathe/Sphere dome)
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    tileMat(0x16a34a, aniso, 6, 3, 0.35),
  );
  dome.position.set(0, 3.78, 0);
  dome.castShadow = true;
  group.add(dome);
  // Finial spire
  addShadowMesh(group, new THREE.CylinderGeometry(0.05, 0.08, 0.7, 8), stdMat(0xfacc15, 0.25, 0.85), 0, 5.25, 0);
  // Doorway
  addShadowMesh(group, new THREE.BoxGeometry(1.3, 2.2, 0.12), woodMat(0x78350f, aniso, 0.68), 0, 1.35, 2.02);
  const signMat = new THREE.MeshStandardMaterial({
    map: createSignTexture('MUSALA', 'AR-RAHMAH · WUDU', '#15803d', '#ffffff', '#facc15', aniso, 384, 144),
    roughness: 0.35,
  });
  const s = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.76, 0.14), signMat);
  s.position.set(0, 3.56, 2.3);
  group.add(s);
  return group;
}

export function createCarWashModel(aniso: number): THREE.Group {
  const group = new THREE.Group();
  // Wet tiled wash pad
  addShadowMesh(group, new THREE.BoxGeometry(6.8, 0.12, 7.2), tileMat(0x334155, aniso, 5, 5, 0.28), 0, 0.06, 0, false, true);
  // Blue steel pillars
  const pMat = stdMat(0x0284c7, 0.35, 0.55);
  for (const [x, z] of [
    [-2.9, -3.0],
    [-2.9, 3.0],
    [2.9, -3.0],
    [2.9, 3.0],
  ]) {
    addShadowMesh(group, new THREE.BoxGeometry(0.32, 3.8, 0.32), pMat, x, 1.9, z);
  }
  // Roof
  addShadowMesh(group, new THREE.BoxGeometry(6.6, 0.32, 6.8), stdMat(0x0ea5e9, 0.4, 0.25), 0, 3.9, 0);
  // Interior gantry arch
  addShadowMesh(group, new THREE.BoxGeometry(4.8, 0.4, 0.5), stdMat(0xfacc15, 0.35, 0.3), 0, 3.0, 0);
  addShadowMesh(group, new THREE.BoxGeometry(0.38, 2.9, 0.5), stdMat(0xfacc15, 0.35, 0.3), -2.2, 1.5, 0);
  addShadowMesh(group, new THREE.BoxGeometry(0.38, 2.9, 0.5), stdMat(0xfacc15, 0.35, 0.3), 2.2, 1.5, 0);

  const signMat = new THREE.MeshStandardMaterial({
    map: createSignTexture('CUCI STEAM', 'MOBIL & MOTOR KILAT', '#0369a1', '#ffffff', '#38bdf8', aniso, 512, 160),
    roughness: 0.35,
  });
  const s = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.1, 0.2), signMat);
  s.position.set(0, 4.45, 3.35);
  group.add(s);
  return group;
}

export function createPriceTotemModel(aniso: number): { group: THREE.Group; totem: LivePriceTotem } {
  const group = new THREE.Group();
  const totem = new LivePriceTotem(aniso);
  // Heavy concrete base
  addShadowMesh(group, new THREE.BoxGeometry(2.6, 0.6, 1.2), stdMat(0x475569, 0.78, 0.1), 0, 0.3, 0);
  // Twin steel columns
  addShadowMesh(group, new THREE.CylinderGeometry(0.18, 0.22, 6.2, 10), stdMat(0x0f2b5c, 0.35, 0.6), -0.95, 3.1, 0);
  addShadowMesh(group, new THREE.CylinderGeometry(0.18, 0.22, 6.2, 10), stdMat(0x0f2b5c, 0.35, 0.6), 0.95, 3.1, 0);
  // Main cabinet
  addShadowMesh(group, new THREE.BoxGeometry(2.9, 3.9, 0.48), stdMat(0x0f2b5c, 0.35, 0.28), 0, 5.4, 0);
  const faceMat = new THREE.MeshBasicMaterial({ map: totem.texture });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(2.66, 3.6), faceMat);
  front.position.set(0, 5.4, 0.25);
  group.add(front);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2.66, 3.6), faceMat);
  back.position.set(0, 5.4, -0.25);
  back.rotation.y = Math.PI;
  group.add(back);
  return { group, totem };
}

export function createVehicleModel(kind: VehicleKind | 'tanker', bodyColor?: number): VehicleRig {
  return createDetailedVehicleModel(kind, bodyColor);
}

export function createCharacterModel(vestColor: number, pantsColor = 0x1e293b): CharacterRig {
  return createNpcCharacterRig(vestColor, pantsColor);
}

export function createStreetLampModel(): { group: THREE.Group; bulbMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const poleMat = stdMat(0x475569, 0.42, 0.7);
  addShadowMesh(group, new THREE.CylinderGeometry(0.08, 0.13, 6.2, 8), poleMat, 0, 3.1, 0);
  addShadowMesh(group, new THREE.BoxGeometry(0.14, 0.12, 1.5), poleMat, 0, 6.1, 0.65);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.65), bulbMat);
  bulb.position.set(0, 6.02, 1.25);
  group.add(bulb);
  return { group, bulbMat };
}

export function createBillboardModel(
  title: string,
  subtitle: string,
  bg: string,
  accent: string,
  aniso: number,
): THREE.Group {
  const group = new THREE.Group();
  addShadowMesh(group, new THREE.CylinderGeometry(0.22, 0.26, 6.5, 10), stdMat(0x334155, 0.5, 0.6), 0, 3.25, 0);
  const mat = new THREE.MeshStandardMaterial({
    map: createSignTexture(title, subtitle, bg, '#ffffff', accent, aniso, 512, 192),
    roughness: 0.4,
    metalness: 0.1,
  });
  const board = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.6, 0.3), mat);
  board.position.set(0, 6.8, 0);
  board.castShadow = true;
  group.add(board);
  return group;
}

let _palmTrunkMat: THREE.MeshStandardMaterial | null = null;
let _palmLeafMat: THREE.MeshStandardMaterial | null = null;
let _palmLeafGeo: THREE.BufferGeometry | null = null;
let _bushMat: THREE.MeshStandardMaterial | null = null;
let _bushGeo: THREE.BufferGeometry | null = null;

function getPalmLeafGeo(): THREE.BufferGeometry {
  if (_palmLeafGeo) return _palmLeafGeo;
  const g = new THREE.PlaneGeometry(1.18, 3.0, 2, 5);
  // Shift base to origin (y: 0 -> 3.0) and arch naturally downward like a real coconut frond
  g.translate(0, 1.5, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / 3.0;
    const droop = -Math.pow(t, 1.9) * 1.45;
    const vFold = -Math.abs(x) * 0.16;
    pos.setZ(i, droop + vFold);
  }
  g.computeVertexNormals();
  _palmLeafGeo = g;
  return g;
}

export function createPalmTree(scale = 1, aniso = 1): THREE.Group {
  const group = new THREE.Group();
  if (!_palmTrunkMat) {
    _palmTrunkMat = new THREE.MeshStandardMaterial({
      map: createPalmBarkTexture(aniso),
      bumpMap: createPalmBarkBumpTexture(aniso),
      bumpScale: 0.09,
      roughness: 0.92,
      metalness: 0.02,
    });
  }
  if (!_palmLeafMat) {
    _palmLeafMat = new THREE.MeshStandardMaterial({
      map: createLeafBladeTexture(aniso),
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.03,
    });
  }

  // Gently curving trunk (realistic coconut tree sway)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.28 * scale, 1.9 * scale, 0.1 * scale),
    new THREE.Vector3(0.45 * scale, 3.8 * scale, -0.08 * scale),
    new THREE.Vector3(0.32 * scale, 5.4 * scale, 0),
  ]);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.18 * scale, 7, false), _palmTrunkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const crown = new THREE.Group();
  crown.position.set(0.32 * scale, 5.35 * scale, 0);
  // Subtle coconut cluster under crown
  const nutMat = stdMat(0x6b4423, 0.85, 0.04);
  for (let c = 0; c < 4; c++) {
    const ca = (c / 4) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 7, 6), nutMat);
    nut.position.set(Math.cos(ca) * 0.22 * scale, -0.14 * scale, Math.sin(ca) * 0.22 * scale);
    crown.add(nut);
  }

  // 10 arched feathery pinnate fronds in 2 natural tiers
  const leafGeo = getPalmLeafGeo();
  for (let i = 0; i < 10; i++) {
    const tier = i < 5 ? 0 : 1;
    const angle = (i / 5) * Math.PI * 2 + tier * 0.62;
    const frond = new THREE.Mesh(leafGeo, _palmLeafMat);
    frond.rotation.order = 'YXZ';
    frond.rotation.y = angle;
    frond.rotation.x = tier === 0 ? 1.18 : 0.72;
    frond.scale.setScalar(scale * (tier === 0 ? 1.05 : 0.84));
    frond.castShadow = true;
    crown.add(frond);
  }
  group.add(crown);
  return group;
}

export function createBushCluster(scale = 1, aniso = 1): THREE.Group {
  const group = new THREE.Group();
  if (!_bushMat) {
    _bushMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e35,
      bumpMap: createStuccoBumpTexture(aniso, 2, 2),
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.02,
    });
  }
  if (!_bushGeo) {
    _bushGeo = new THREE.IcosahedronGeometry(0.58, 1);
  }
  const offsets: [number, number, number, number][] = [
    [0, 0.36, 0, 1.05],
    [-0.48, 0.28, 0.22, 0.78],
    [0.46, 0.26, -0.18, 0.82],
    [0.14, 0.32, 0.44, 0.68],
  ];
  for (const [ox, oy, oz, s] of offsets) {
    const m = new THREE.Mesh(_bushGeo, _bushMat);
    m.position.set(ox * scale, oy * scale, oz * scale);
    m.scale.set(s * scale * 1.15, s * scale * 0.78, s * scale);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

export function createUtilityPole(aniso: number): THREE.Group {
  const group = new THREE.Group();
  const poleMat = stuccoMat(0x9ca3af, aniso, 0.88, 0.08);
  const armMat = metalBumpMat(0x475569, aniso, 0.55, 0.65);
  addShadowMesh(group, new THREE.CylinderGeometry(0.11, 0.17, 9.6, 8), poleMat, 0, 4.8, 0);
  // Steel cross-arm
  addShadowMesh(group, new THREE.BoxGeometry(2.4, 0.12, 0.14), armMat, 0, 8.95, 0, false, false);
  // Ceramic insulators
  const insMat = stdMat(0xcbd5e1, 0.25, 0.15);
  for (const ix of [-0.95, 0, 0.95]) {
    addShadowMesh(group, new THREE.CylinderGeometry(0.06, 0.075, 0.22, 8), insMat, ix, 9.12, 0, false, false);
  }
  return group;
}

export function createSafetyBollard(): THREE.Group {
  const group = new THREE.Group();
  addShadowMesh(group, new THREE.CylinderGeometry(0.075, 0.085, 0.88, 10), stdMat(0xfacc15, 0.42, 0.28), 0, 0.44, 0);
  addShadowMesh(group, new THREE.CylinderGeometry(0.078, 0.078, 0.14, 10), stdMat(0x1f2937, 0.5, 0.2), 0, 0.64, 0, false, false);
  addShadowMesh(group, new THREE.SphereGeometry(0.075, 8, 6), stdMat(0xfacc15, 0.38, 0.3), 0, 0.88, 0, false, false);
  return group;
}

export function createVillageHouse(
  wallHex: number,
  roofHex: string,
  width: number,
  depth: number,
  withToren: boolean,
  aniso: number,
): { group: THREE.Group; windowMats: THREE.MeshStandardMaterial[] } {
  const group = new THREE.Group();
  const windowMats: THREE.MeshStandardMaterial[] = [];

  // Elevated foundation plinth + small front porch (teras)
  addShadowMesh(group, new THREE.BoxGeometry(width + 0.6, 0.28, depth + 2.1), tileMat(0xcbd5e1, aniso, 4, 4, 0.66), 0, 0.14, 0.65, false, true);

  // Main house walls (textured plaster stucco)
  const wallH = 3.15;
  addShadowMesh(group, new THREE.BoxGeometry(width, wallH, depth), stuccoMat(wallHex, aniso, 0.88, 0.03), 0, 0.28 + wallH / 2, 0);

  // Subtle lower stone/cement wainscot band
  addShadowMesh(group, new THREE.BoxGeometry(width + 0.08, 0.62, depth + 0.08), stuccoMat(0x94a3b8, aniso, 0.92, 0.04), 0, 0.59, 0, false, true);

  // Hipped Indonesian genteng roof with deep curved tile bump map
  const roofTex = createGentengRoofTexture(roofHex, aniso);
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    bumpMap: createGentengRoofBumpTexture(aniso),
    bumpScale: 0.12,
    roughness: 0.78,
    metalness: 0.06,
  });
  const roofR = Math.max(width, depth) * 0.82;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(roofR, 2.35, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(width / Math.max(width, depth) * 1.1, 1.0, (depth + 1.4) / Math.max(width, depth) * 1.08);
  roof.position.set(0, 0.28 + wallH + 1.05, 0.2);
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // Front porch awning roof & twin veranda pillars
  const porchZ = depth / 2 + 0.9;
  addShadowMesh(group, new THREE.BoxGeometry(width * 0.92, 0.16, 1.65), roofMat, 0, 2.75, porchZ, true, false);
  const colMat = stuccoMat(0xf8fafc, aniso, 0.82, 0.04);
  for (const sx of [-1, 1]) {
    addShadowMesh(group, new THREE.CylinderGeometry(0.09, 0.11, 2.45, 8), colMat, sx * (width * 0.38), 1.5, porchZ + 0.55);
  }

  // Wooden front door with grain & handle
  addShadowMesh(group, new THREE.BoxGeometry(1.02, 2.1, 0.1), woodMat(0x78350f, aniso, 0.72), -width * 0.18, 1.33, depth / 2 + 0.05);
  addShadowMesh(group, new THREE.SphereGeometry(0.045, 6, 6), stdMat(0xfacc15, 0.3, 0.85), -width * 0.18 + 0.34, 1.28, depth / 2 + 0.12, false, false);

  // Framed windows with warm evening interior glow
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0xfde68a,
    emissiveIntensity: 0.2,
    roughness: 0.2,
    metalness: 0.25,
  });
  windowMats.push(winMat);
  for (const wx of [width * 0.22]) {
    addShadowMesh(group, new THREE.BoxGeometry(1.15, 1.05, 0.09), winMat, wx, 1.75, depth / 2 + 0.05, false, false);
    addShadowMesh(group, new THREE.BoxGeometry(1.28, 0.08, 0.14), stdMat(0x475569, 0.6, 0.2), wx, 1.22, depth / 2 + 0.07, false, false);
  }
  // Side windows
  for (const sx of [-1, 1]) {
    addShadowMesh(group, new THREE.BoxGeometry(0.09, 0.96, 1.15), winMat, sx * (width / 2 + 0.04), 1.78, -0.2, false, false);
  }

  // Optional iconic Indonesian orange rooftop water tank (toren air!)
  if (withToren) {
    const towerX = -width * 0.42;
    const towerZ = -depth * 0.42;
    addShadowMesh(group, new THREE.CylinderGeometry(0.06, 0.08, 4.3, 6), stdMat(0x334155, 0.6, 0.5), towerX, 2.15, towerZ);
    const toren = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.05, 12), stdMat(0xea580c, 0.42, 0.12));
    toren.position.set(towerX, 4.78, towerZ);
    toren.castShadow = true;
    group.add(toren);
    addShadowMesh(group, new THREE.ConeGeometry(0.48, 0.26, 12), stdMat(0x1f2937, 0.5, 0.2), towerX, 5.42, towerZ, false, false);
  }

  // Low front yard fence & gate opening
  const fenceMat = stuccoMat(0xe2e8f0, aniso, 0.88, 0.04);
  addShadowMesh(group, new THREE.BoxGeometry(width * 0.36, 0.72, 0.16), fenceMat, -width * 0.3, 0.36, depth / 2 + 2.35, true, true);
  addShadowMesh(group, new THREE.BoxGeometry(width * 0.36, 0.72, 0.16), fenceMat, width * 0.3, 0.36, depth / 2 + 2.35, true, true);

  return { group, windowMats };
}

export function createWarungModel(title: string, aniso: number): THREE.Group {
  const group = new THREE.Group();
  addShadowMesh(group, new THREE.BoxGeometry(4.8, 0.22, 3.8), tileMat(0xd6d3d1, aniso, 3, 2, 0.68), 0, 0.11, 0, false, true);
  addShadowMesh(group, new THREE.BoxGeometry(4.2, 2.65, 3.0), stuccoMat(0xfef3c7, aniso, 0.86, 0.04), 0, 1.54, -0.2);
  // Corrugated blue awning tilted over front counter
  const awning = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 1.9), metalBumpMat(0x0284c7, aniso, 0.45, 0.38));
  awning.position.set(0, 2.55, 1.85);
  awning.rotation.x = 0.22;
  awning.castShadow = true;
  group.add(awning);
  // Hanging warung banner
  const banMat = new THREE.MeshStandardMaterial({
    map: createSignTexture(title, 'ES TEH · GORENGAN · KOPI', '#15803d', '#ffffff', '#facc15', aniso, 512, 160),
    roughness: 0.42,
  });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.86, 0.1), banMat);
  banner.position.set(0, 3.25, 1.38);
  group.add(banner);
  // Counter shelf & wooden bench with wood plank grain
  addShadowMesh(group, new THREE.BoxGeometry(3.6, 0.88, 0.55), woodMat(0x92400e, aniso, 0.72), 0, 0.66, 1.42);
  addShadowMesh(group, new THREE.BoxGeometry(3.0, 0.45, 0.38), woodMat(0xb45309, aniso, 0.76), 0, 0.34, 2.25);
  return group;
}

export function createCityRuko(
  floors: number,
  wallHex: number,
  accentHex: number,
  title: string,
  subtitle: string,
  aniso: number,
): { group: THREE.Group; windowMats: THREE.MeshStandardMaterial[] } {
  const group = new THREE.Group();
  const windowMats: THREE.MeshStandardMaterial[] = [];
  const w = 7.4;
  const d = 8.4;
  const h = floors * 3.55 + 0.6;

  // Concrete sidewalk plinth
  addShadowMesh(group, new THREE.BoxGeometry(w + 0.4, 0.24, d + 2.4), tileMat(0xcbd5e1, aniso, 4, 4, 0.68), 0, 0.12, 0.6, false, true);
  // Main building volume with textured stucco plaster
  addShadowMesh(group, new THREE.BoxGeometry(w, h, d), stuccoMat(wallHex, aniso, 0.84, 0.04), 0, 0.24 + h / 2, 0);

  // Ground-floor storefront glass / shutter + colorful signboard
  const shopMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.28,
    roughness: 0.25,
    metalness: 0.3,
  });
  windowMats.push(shopMat);
  addShadowMesh(group, new THREE.BoxGeometry(w - 1.4, 2.45, 0.12), shopMat, 0, 1.48, d / 2 + 0.05, false, false);

  const signMat = new THREE.MeshStandardMaterial({
    map: createSignTexture(title, subtitle, `#${accentHex.toString(16).padStart(6, '0')}`, '#ffffff', '#facc15', aniso, 512, 160),
    roughness: 0.38,
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 1.15, 0.18), signMat);
  sign.position.set(0, 3.38, d / 2 + 0.22);
  sign.castShadow = true;
  group.add(sign);

  // Ground canopy lip
  addShadowMesh(group, new THREE.BoxGeometry(w + 0.15, 0.22, 1.35), stdMat(accentHex, 0.42, 0.25), 0, 2.75, d / 2 + 0.62);

  // Upper floor windows & balcony railings
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    emissive: 0xfde68a,
    emissiveIntensity: 0.18,
    roughness: 0.18,
    metalness: 0.55,
  });
  windowMats.push(winMat);
  for (let f = 1; f < floors; f++) {
    const fy = 0.24 + f * 3.55 + 1.8;
    // Recessed balcony slab
    addShadowMesh(group, new THREE.BoxGeometry(w - 0.2, 0.22, 0.9), stdMat(0xe2e8f0, 0.72, 0.08), 0, fy - 1.32, d / 2 + 0.4, false, true);
    addShadowMesh(group, new THREE.BoxGeometry(w - 0.4, 0.65, 0.08), stdMat(0x334155, 0.45, 0.6), 0, fy - 0.9, d / 2 + 0.78, false, false);
    for (const wx of [-2.0, 0, 2.0]) {
      addShadowMesh(group, new THREE.BoxGeometry(1.45, 1.5, 0.1), winMat, wx, fy, d / 2 + 0.05, false, false);
    }
  }

  // Rooftop cornice parapet
  addShadowMesh(group, new THREE.BoxGeometry(w + 0.3, 0.55, d + 0.3), stdMat(accentHex, 0.48, 0.18), 0, 0.24 + h + 0.2, 0);

  return { group, windowMats };
}

export function createCityTower(
  width: number,
  height: number,
  depth: number,
  baseColorHex: string,
  trimHex: number,
  aniso: number,
): { group: THREE.Group; facadeMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const cols = Math.max(4, Math.round(width / 2.2));
  const rows = Math.max(8, Math.round(height / 3.4));
  const facadeTex = createBuildingFacadeTexture(baseColorHex, '#fef08a', cols, rows, aniso);

  const facadeMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    bumpMap: createBuildingFacadeBumpTexture(cols, rows, aniso),
    bumpScale: 0.14,
    roughness: 0.24,
    metalness: 0.62,
    emissive: 0x1e293b,
    emissiveMap: facadeTex,
    emissiveIntensity: 0.25,
  });

  // Main glass curtain wall tower
  const main = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), facadeMat);
  main.position.y = height / 2;
  main.castShadow = true;
  main.receiveShadow = true;
  group.add(main);

  // Architectural podium & vertical side trim fins
  addShadowMesh(group, new THREE.BoxGeometry(width + 1.2, 4.2, depth + 1.2), stdMat(trimHex, 0.55, 0.25), 0, 2.1, 0);
  addShadowMesh(group, new THREE.BoxGeometry(width + 0.5, 1.4, depth + 0.5), stdMat(trimHex, 0.42, 0.38), 0, height + 0.5, 0);
  // Rooftop telecom spire & red aviation beacon
  addShadowMesh(group, new THREE.CylinderGeometry(0.12, 0.24, 6.2, 8), stdMat(0x94a3b8, 0.4, 0.7), 0, height + 4.1, 0, false, false);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  beacon.position.set(0, height + 7.2, 0);
  group.add(beacon);

  return { group, facadeMat };
}

export function createFirstPersonHands(aniso: number): FirstPersonHandsRig {
  const group = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe6b893,
    roughness: 0.62,
    metalness: 0.04,
  });
  const sleeveMat = stuccoMat(0xdc2626, aniso, 0.78, 0.04);
  const cuffMat = stdMat(0x0f2b5c, 0.72, 0.08);
  const nailMat = stdMat(0xf5dcc8, 0.35, 0.08);

  const buildArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();

    // Uniform sleeve (extending back toward shoulder off-camera)
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.072, 0.28, 14), sleeveMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(0, 0, 0.19);
    arm.add(sleeve);

    // Navy sleeve cuff trim ring
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.011, 8, 16), cuffMat);
    cuff.position.set(0, 0, 0.055);
    arm.add(cuff);

    // Smooth skin forearm
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.2, 6, 12), skinMat);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, -0.05);
    arm.add(forearm);

    // Subtle wristwatch on left wrist
    if (side === -1) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 6, 16), stdMat(0x1e293b, 0.4, 0.5));
      strap.position.set(0, 0, -0.11);
      arm.add(strap);
      const watchCase = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 12), metalBumpMat(0x94a3b8, aniso, 0.22, 0.88));
      watchCase.position.set(0, 0.047, -0.11);
      arm.add(watchCase);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.015, 12), stdMat(0xf8fafc, 0.25, 0.1));
      dial.position.set(0, 0.048, -0.11);
      arm.add(dial);
    }

    // Rounded sculpted hand palm
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.054, 12, 10), skinMat);
    palm.scale.set(0.95, 0.58, 1.18);
    palm.position.set(0, 0.004, -0.2);
    arm.add(palm);

    // 4 articulated organic fingers (slightly curled naturally)
    const fingerSpecs = [
      { ox: -side * 0.036, len: 0.068, r: 0.0125, curl: 0.34 }, // index
      { ox: -side * 0.012, len: 0.078, r: 0.013, curl: 0.38 },  // middle
      { ox: side * 0.013, len: 0.072, r: 0.0122, curl: 0.42 },  // ring
      { ox: side * 0.036, len: 0.056, r: 0.0108, curl: 0.48 },  // pinky
    ];
    for (const fs of fingerSpecs) {
      const fPivot = new THREE.Group();
      fPivot.position.set(fs.ox, 0.008, -0.252);
      fPivot.rotation.x = fs.curl;
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(fs.r, fs.len * 0.55, 5, 8), skinMat);
      finger.rotation.x = Math.PI / 2;
      finger.position.set(0, 0, -fs.len * 0.46);
      fPivot.add(finger);
      const nail = new THREE.Mesh(new THREE.BoxGeometry(fs.r * 1.1, 0.004, fs.r * 1.25), nailMat);
      nail.position.set(0, fs.r * 0.88, -fs.len * 0.65);
      fPivot.add(nail);
      arm.add(fPivot);
    }

    // Thumb angled inward naturally
    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-side * 0.048, -0.002, -0.188);
    thumbPivot.rotation.set(0.28, side * 0.52, -side * 0.4);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.04, 5, 8), skinMat);
    thumb.rotation.x = Math.PI / 2;
    thumb.position.set(0, 0, -0.03);
    thumbPivot.add(thumb);
    arm.add(thumbPivot);

    return arm;
  };

  const leftArm = buildArm(-1);
  leftArm.position.set(-0.34, -0.34, -0.52);
  leftArm.rotation.set(0.22, 0.34, 0.14);
  group.add(leftArm);

  const rightArm = buildArm(1);
  rightArm.position.set(0.34, -0.34, -0.52);
  rightArm.rotation.set(0.22, -0.34, -0.14);
  group.add(rightArm);

  // Miniature 3D Fuel Nozzle gripped by right hand when fueling!
  const nozzleGroup = new THREE.Group();
  const nozzleBodyMat = new THREE.MeshStandardMaterial({
    color: FUEL_SPECS.pertalight.hex,
    roughness: 0.36,
    metalness: 0.25,
  });
  // Handle grip
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.16, 10), nozzleBodyMat);
  grip.rotation.x = 0.32;
  nozzleGroup.add(grip);
  // Valve body
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.12), nozzleBodyMat);
  body.position.set(0, 0.078, -0.038);
  nozzleGroup.add(body);
  // Metal spout curving forward
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.18, 10), metalBumpMat(0xcbd5e1, aniso, 0.22, 0.9));
  spout.rotation.x = Math.PI / 2 + 0.18;
  spout.position.set(0, 0.072, -0.165);
  nozzleGroup.add(spout);
  // Hose tail stub dangling from bottom
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.26, 10), stdMat(0x1e293b, 0.85, 0.08));
  stub.position.set(0, -0.18, 0.045);
  stub.rotation.x = 0.22;
  nozzleGroup.add(stub);
  nozzleGroup.position.set(-0.02, 0.02, -0.24);
  nozzleGroup.rotation.set(-0.18, 0.26, -0.12);
  nozzleGroup.visible = false;
  rightArm.add(nozzleGroup);

  // Carried cardboard box held right between both arms in First Person
  const heldBoxGroup = new THREE.Group();
  const heldBoxMat = new THREE.MeshStandardMaterial({
    map: createCardboardTexture(aniso, 0),
    roughness: 0.9,
    metalness: 0.02,
  });
  const heldBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.28), heldBoxMat);
  heldBoxGroup.add(heldBody);
  const heldFlapL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.014, 0.27), heldBoxMat);
  heldFlapL.position.set(-0.14, 0.135, 0);
  heldFlapL.rotation.z = 0.55;
  heldBoxGroup.add(heldFlapL);
  const heldFlapR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.014, 0.27), heldBoxMat);
  heldFlapR.position.set(0.14, 0.135, 0);
  heldFlapR.rotation.z = -0.55;
  heldBoxGroup.add(heldFlapR);
  heldBoxGroup.position.set(0, -0.26, -0.58);
  heldBoxGroup.rotation.set(0.08, 0.12, 0);
  heldBoxGroup.visible = false;
  group.add(heldBoxGroup);

  const update = (
    _dt: number,
    elapsed: number,
    walkSpeed: number,
    bobPhase: number,
    isFueling: boolean,
    fuelType: FuelType,
    actionAmount: number,
    isHoldingBox = false,
    isRepairing = false,
  ) => {
    const idleBreath = Math.sin(elapsed * 1.9);
    const walkFactor = THREE.MathUtils.clamp(walkSpeed / 5.5, 0, 1);
    const swingL = Math.sin(bobPhase) * 0.048 * walkFactor;
    const swingR = -swingL;
    const liftL = Math.abs(Math.cos(bobPhase)) * 0.022 * walkFactor;
    const liftR = Math.abs(Math.sin(bobPhase)) * 0.022 * walkFactor;

    const act = Math.sin(actionAmount * Math.PI); // smooth 0 -> 1 -> 0 reach gesture

    heldBoxGroup.visible = isHoldingBox;
    if (isHoldingBox) {
      const boxBob = (liftL + liftR) * 0.6 + idleBreath * 0.008;
      heldBoxGroup.position.set(0, -0.24 + boxBob, -0.56);
      heldBoxGroup.rotation.set(0.1 + swingL * 0.6, Math.sin(elapsed * 1.4) * 0.03, swingL * 0.5);
      leftArm.position.set(-0.22, -0.28 + boxBob, -0.44);
      leftArm.rotation.set(0.12, 0.08, -0.05);
      rightArm.position.set(0.22, -0.28 + boxBob, -0.44);
      rightArm.rotation.set(0.12, -0.08, 0.05);
      nozzleGroup.visible = false;
      return;
    }

    if (isRepairing) {
      const ratchet = Math.sin(elapsed * 15);
      leftArm.position.set(-0.26, -0.26 + idleBreath * 0.008, -0.46);
      leftArm.rotation.set(0.18, 0.25, 0.12);
      rightArm.position.set(0.26, -0.24 + ratchet * 0.03, -0.45 - Math.abs(ratchet) * 0.04);
      rightArm.rotation.set(0.28 + ratchet * 0.22, -0.18, -0.16 + ratchet * 0.22);
      nozzleGroup.visible = false;
      return;
    }

    // Left arm natural pose
    leftArm.position.set(-0.34, -0.34 + idleBreath * 0.008 + liftL + (isFueling ? 0.025 : 0), -0.52 + swingL);
    leftArm.rotation.set(0.22 + swingL * 1.4, 0.34, 0.14 + idleBreath * 0.015);

    // Right arm: either swinging normally, reaching on tap/interact, or steadily holding the fuel nozzle
    nozzleGroup.visible = isFueling;
    if (isFueling) {
      nozzleBodyMat.color.setHex(FUEL_SPECS[fuelType].hex);
      const vib = Math.sin(elapsed * 42) * 0.0025;
      rightArm.position.set(0.26 + vib, -0.23 + idleBreath * 0.006, -0.44 + vib);
      rightArm.rotation.set(0.14, -0.2, -0.06);
    } else {
      rightArm.position.set(
        0.34 - act * 0.06,
        -0.34 + idleBreath * 0.008 + liftR + act * 0.09,
        -0.52 + swingR - act * 0.14,
      );
      rightArm.rotation.set(0.22 + swingR * 1.4 + act * 0.32, -0.34 + act * 0.14, -0.14 - idleBreath * 0.015);
    }
  };

  return { group, leftArm, rightArm, nozzleGroup, heldBoxGroup, update };
}

export function createTrashBoxModel(variant: number, aniso: number): THREE.Group {
  const group = new THREE.Group();
  const sizes: [number, number, number][] = [
    [0.68, 0.48, 0.56],
    [0.58, 0.42, 0.52],
    [0.74, 0.38, 0.58],
  ];
  const [w, h, d] = sizes[variant % sizes.length];

  const cardMat = new THREE.MeshStandardMaterial({
    map: createCardboardTexture(aniso, variant),
    bumpMap: createStuccoBumpTexture(aniso, 1, 1),
    bumpScale: 0.02,
    roughness: 0.92,
    metalness: 0.02,
  });
  const innerMat = stdMat(0x3f2a15, 0.96, 0.0);

  // Main corrugated carton seated flush at y = 0
  addShadowMesh(group, new THREE.BoxGeometry(w, h, d), cardMat, 0, h * 0.5, 0, true, true);

  // Dark inner cavity top strip so box looks open & discarded
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, d - 0.06), innerMat);
  inside.rotation.x = -Math.PI / 2;
  inside.position.set(0, h + 0.004, 0);
  group.add(inside);

  // Open top flaps tilted at messy angles
  const flapGeo = new THREE.BoxGeometry(w * 0.48, 0.02, d - 0.04);
  const flapL = new THREE.Mesh(flapGeo, cardMat);
  flapL.position.set(-w * 0.42, h + 0.11, 0);
  flapL.rotation.z = 0.65 + (variant % 2) * 0.18;
  flapL.castShadow = true;
  group.add(flapL);

  const flapR = new THREE.Mesh(flapGeo, cardMat);
  flapR.position.set(w * 0.4, h + 0.09, 0);
  flapR.rotation.z = -(0.82 - (variant % 2) * 0.14);
  flapR.castShadow = true;
  group.add(flapR);

  // Optional smaller crushed box beside variant 0/2
  if (variant % 2 === 0) {
    const mini = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, h * 0.52, d * 0.48), cardMat);
    mini.position.set(w * 0.58, h * 0.26, d * 0.22);
    mini.rotation.y = 0.42;
    mini.castShadow = true;
    mini.receiveShadow = true;
    group.add(mini);
  }

  return group;
}

export function createTrashBinModel(aniso: number): {
  group: THREE.Group;
  lidPivot: THREE.Group;
  guideRingMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();

  const bodyMat = stuccoMat(0x15803d, aniso, 0.55, 0.12);
  const rimMat = stdMat(0x14532d, 0.45, 0.18);
  const wheelMat = stdMat(0x1e293b, 0.85, 0.1);
  const metalMat = metalBumpMat(0x94a3b8, aniso, 0.35, 0.78);

  // Ground drop-zone indicator ring (subtle normally, lights up bright yellow when holding a box)
  const guideRingMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const guideRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.48, 28), guideRingMat);
  guideRing.rotation.x = -Math.PI / 2;
  guideRing.position.set(0, 0.03, 0.15);
  group.add(guideRing);

  // Main wheeled industrial bin body
  addShadowMesh(group, new THREE.BoxGeometry(1.55, 1.15, 1.05), bodyMat, 0, 0.72, 0, true, true);
  // Top reinforced rim lip
  addShadowMesh(group, new THREE.BoxGeometry(1.68, 0.12, 1.18), rimMat, 0, 1.32, 0, true, false);
  // Side lifting rib strips
  addShadowMesh(group, new THREE.BoxGeometry(1.6, 0.07, 0.08), rimMat, 0, 0.72, 0.54, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(1.6, 0.07, 0.08), rimMat, 0, 0.42, 0.54, false, false);

  // 4 heavy-duty caster wheels seated at y = 0
  const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.09, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-0.6, -0.36],
    [0.6, -0.36],
    [-0.6, 0.36],
    [0.6, 0.36],
  ]) {
    addShadowMesh(group, wheelGeo, wheelMat, wx, 0.14, wz, true, false);
  }

  // Steel push handle bar along back edge
  addShadowMesh(group, new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), metalMat, 0, 1.24, -0.62, false, false).rotation.z =
    Math.PI / 2;

  // Hinged lid slightly open inviting trash disposal
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 1.36, -0.54);
  lidPivot.rotation.x = -0.32;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 1.14), rimMat);
  lid.position.set(0, 0.04, 0.54);
  lid.castShadow = true;
  lidPivot.add(lid);
  group.add(lidPivot);

  // Crisp Indonesian "SAMPAH" front plate
  const signTex = createSignTexture('SAMPAH', 'BUANG KOTAK', '#052e16', '#fde047', '#22c55e', aniso, 256, 112);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.46), signMat);
  sign.position.set(0, 0.96, 0.54);
  group.add(sign);

  return { group, lidPivot, guideRingMat };
}


