import * as THREE from 'three';
import { SpbuAudio } from './audio';
import { buildCustomMap, CustomMapResult, MapAtmosphereMode } from './customMap';
import {
  CharacterRig,
  createCharacterModel,
  createFirstPersonHands,
  createTrashBinModel,
  createTrashBoxModel,
  createUndergroundTankModel,
  createVehicleModel,
  DispenserRig,
  FirstPersonHandsRig,
  TankPadRig,
  VehicleRig,
} from './models';
import { createRandomNpc, syncNpcAtmosphere } from './npcs';
import { syncVehicleAtmosphere, updateVehicleShaders } from './vehicles';
import {
  clearSaveState,
  createInitialSaveState,
  EMPLOYEE_ROLES,
  emptyDailyStats,
  formatClock,
  formatLiter,
  formatRupiah,
  FUEL_ORDER,
  FUEL_SPECS,
  getDayMarket,
  getPricesForDay,
  INDONESIAN_NAMES,
  loadSaveState,
  MISSIONS,
  persistSaveState,
  SPBU_LEVELS,
  STRATEGY_MULTIPLIERS,
  UPGRADE_DEFS,
} from './storage';
import { createContactShadowTexture, LiveDispenserDisplay } from './textures';
import {
  ActivePrompt,
  DeliveryOrder,
  EmployeeRole,
  FloatingCallout,
  FloatingToast,
  FuelType,
  GamePhase,
  HudSnapshot,
  NightReportData,
  PaymentMethod,
  PomTier,
  PriceStrategy,
  SaveState,
  TimePeriod,
  UpgradeId,
  VehicleKind,
  WeatherType,
} from './types';

// POM BENSIN "Juragan Bensin" slab sits at world x ∈ [9.5, 36.5], z ∈ [-3, 39], top y = 0.14
const SLAB_Y = 0.14;

// Per-tier POM Bensin coordinates mapped faithfully to customMap.ts (site(28, 18, -PI/2))
// Local (lx, ly, lz) -> World (28 - lz, ly, 18 + lx)
interface DispenserSlot {
  x: number;
  z: number;
  stopX: number;
  stopZ: number;
  side: 'west' | 'east';
  label: string;
}

const DISPENSER_SLOTS_BY_TIER: Record<PomTier, DispenserSlot[]> = {
  // Tier 1: Pom Mini — 1 kiosk pump at local (0, 0.36, 4.3) -> world (23.7, SLAB_Y, 18.0) facing -X
  1: [
    { x: 23.7, z: 18.0, stopX: 21.0, stopZ: 18.0, side: 'west', label: 'PERTAMAKS' },
  ],
  // Tier 2: Pom Bensin Biasa — 2 islands at local x=-6,6, z=7.5 -> world z=12,24, pumps at lz=9.2 (west x=18.8) & lz=5.8 (east x=22.2)
  2: [
    { x: 18.8, z: 12.0, stopX: 15.8, stopZ: 12.0, side: 'west', label: 'PERTALIT' },
    { x: 18.8, z: 24.0, stopX: 15.8, stopZ: 24.0, side: 'west', label: 'PERTAMAKS' },
    { x: 22.2, z: 12.0, stopX: 25.0, stopZ: 12.0, side: 'east', label: 'PERTALIT' },
    { x: 22.2, z: 24.0, stopX: 25.0, stopZ: 24.0, side: 'east', label: 'PERTAMAKS' },
  ],
  // Tier 3: Pom Bensin Besar — 4 islands at local x=-13.5,-4.5,4.5,13.5 -> world z=4.5,13.5,22.5,31.5
  3: [
    { x: 20.1, z: 4.5, stopX: 15.8, stopZ: 4.5, side: 'west', label: 'PERTALIT' },
    { x: 20.1, z: 13.5, stopX: 15.8, stopZ: 13.5, side: 'west', label: 'PERTAMAKS' },
    { x: 20.1, z: 22.5, stopX: 15.8, stopZ: 22.5, side: 'west', label: 'SOLAR' },
    { x: 20.1, z: 31.5, stopX: 15.8, stopZ: 31.5, side: 'west', label: 'TURBO' },
    { x: 21.8, z: 4.5, stopX: 25.4, stopZ: 4.5, side: 'east', label: 'PERTALIT' },
    { x: 21.8, z: 13.5, stopX: 25.4, stopZ: 13.5, side: 'east', label: 'PERTAMAKS' },
    { x: 21.8, z: 22.5, stopX: 25.4, stopZ: 22.5, side: 'east', label: 'SOLAR' },
    { x: 21.8, z: 31.5, stopX: 25.4, stopZ: 31.5, side: 'east', label: 'TURBO' },
  ],
};

// Base slot array (up to 8 overlay rigs created once, repositioned per tier)
let DISPENSER_SLOTS: DispenserSlot[] = DISPENSER_SLOTS_BY_TIER[3];

const OFFICE_POS_BY_TIER: Record<PomTier, THREE.Vector3> = {
  1: new THREE.Vector3(29.8, SLAB_Y, 6.0), // Toilet & musala sederhana
  2: new THREE.Vector3(28.5, SLAB_Y, 21.0), // Kantor strip hijau
  3: new THREE.Vector3(29.2, SLAB_Y, 17.0), // Gedung 2 lantai JB Mart • Musala • Toilet
};

const ALFAMINO_POS_BY_TIER: Record<PomTier, THREE.Vector3> = {
  1: new THREE.Vector3(29.8, SLAB_Y, 10.5),
  2: new THREE.Vector3(28.5, SLAB_Y, 15.0),
  3: new THREE.Vector3(29.2, SLAB_Y, 11.5),
};

const TIER_CAMERA_PRESETS: Record<PomTier, [[number, number, number], [number, number, number]]> = {
  1: [[2, 5, 27], [26, 2.6, 18]],
  2: [[-6, 6, 39], [27, 3, 17]],
  3: [[-13, 9, 45], [27, 3.5, 16]],
};

const ALLOWED_VEHICLES_BY_TIER: Record<PomTier, VehicleKind[]> = {
  1: ['motor'],
  2: ['motor', 'mobil', 'taksi', 'keluarga', 'polisi', 'ambulans'],
  3: ['motor', 'mobil', 'taksi', 'keluarga', 'polisi', 'ambulans', 'truk', 'bus'],
};

const TANK_POS = new THREE.Vector3(23.5, SLAB_Y, 0.8);
const OFFICE_POS = new THREE.Vector3(29.8, SLAB_Y, 6.0);
const ALFAMINO_POS = new THREE.Vector3(29.2, SLAB_Y, 11.5);
const TRASH_BIN_POS = new THREE.Vector3(12.2, SLAB_Y, 12.2);
const PLAYER_SPAWN = new THREE.Vector3(15.2, SLAB_Y, 21.2);
const PLAYER_SPAWN_YAW = -1.25;

const CLEANUP_BOX_POSITIONS: { id: number; x: number; z: number; rotY: number; variant: number }[] = [
  { id: 0, x: 14.5, z: 19.6, rotY: 0.4, variant: 0 },
  { id: 1, x: 13.8, z: 14.8, rotY: -0.6, variant: 1 },
  { id: 2, x: 17.5, z: 12.4, rotY: 1.1, variant: 2 },
  { id: 3, x: 17.2, z: 23.2, rotY: -1.2, variant: 0 },
  { id: 4, x: 25.0, z: 14.2, rotY: 0.85, variant: 1 },
  { id: 5, x: 25.0, z: 22.0, rotY: -0.35, variant: 2 },
];

const VEHICLE_META: Record<
  VehicleKind,
  {
    label: string;
    liters: [number, number];
    fuels: FuelType[];
    patience: number;
    weight: number;
    colors: number[];
  }
> = {
  motor: {
    label: 'Motor',
    liters: [3, 6],
    fuels: ['pertalight', 'pertalight', 'pertamaxx'],
    patience: 44,
    weight: 26,
    colors: [0xdc1e28, 0x16191f, 0x1e3a8a, 0xf1f5f9, 0x16a34a],
  },
  mobil: {
    label: 'Mobil Pribadi',
    liters: [18, 38],
    fuels: ['pertalight', 'pertamaxx', 'pertamaxx'],
    patience: 52,
    weight: 22,
    colors: [0xcbd5e1, 0xd61f26, 0x14171c, 0x4e6c88, 0xd4d91a, 0xf8fafc],
  },
  taksi: {
    label: 'Taksi',
    liters: [22, 34],
    fuels: ['pertalight', 'pertamaxx'],
    patience: 46,
    weight: 12,
    colors: [0x0284c7],
  },
  keluarga: {
    label: 'Mobil Keluarga',
    liters: [28, 46],
    fuels: ['pertalight', 'pertalight', 'pertamaxx'],
    patience: 58,
    weight: 14,
    colors: [0xf4f6f8, 0x16191e, 0x4b5563, 0x3e322e, 0x5c6f82],
  },
  truk: {
    label: 'Truk Box',
    liters: [55, 95],
    fuels: ['dex'],
    patience: 60,
    weight: 14,
    colors: [0xc81d25, 0xf1f5f9, 0x181c22],
  },
  bus: {
    label: 'Bus Kota',
    liters: [75, 130],
    fuels: ['dex'],
    patience: 65,
    weight: 6,
    colors: [0x0ea5e9, 0x16a34a, 0x9333ea],
  },
  polisi: {
    label: 'Mobil Polisi',
    liters: [24, 40],
    fuels: ['pertamaxx'],
    patience: 40,
    weight: 5,
    colors: [0xf8fafc],
  },
  ambulans: {
    label: 'Ambulans',
    liters: [28, 44],
    fuels: ['dex', 'pertamaxx'],
    patience: 36,
    weight: 5,
    colors: [0xf8fafc],
  },
};

type VehicleState = 'approaching' | 'queuing' | 'waiting' | 'fueling' | 'leaving' | 'angry_leaving';

interface CustomerVehicle {
  id: number;
  kind: VehicleKind;
  label: string;
  rig: VehicleRig;
  shadow: THREE.Mesh;
  fuelType: FuelType;
  litersTarget: number;
  litersDone: number;
  paymentMethod: PaymentMethod;
  dispenserIndex: number;
  state: VehicleState;
  patience: number;
  maxPatience: number;
  waypoints: THREE.Vector3[];
  speed: number;
  isPlayerServing: boolean;
  servedByEmployeeId: string | null;
  leaveDelay: number;
  hasWarnedEmpty: boolean;
}

interface PassingCar {
  rig: VehicleRig;
  dir: 1 | -1;
  speed: number;
  laneX: number;
}

interface EmployeeActor {
  id: string;
  role: EmployeeRole;
  rig: CharacterRig;
  targetPos: THREE.Vector3;
  targetDispenser: number;
  wanderTimer: number;
  waveTimer: number;
}

interface AmbientNpcActor {
  rig: CharacterRig;
  waypoints: THREE.Vector3[];
  wpIndex: number;
  pauseTimer: number;
  waving: boolean;
}

interface TankerActor {
  orderId: string;
  fuelType: FuelType;
  liters: number;
  rig: VehicleRig;
  hoseLine: THREE.Line;
  state: 'entering' | 'unloading' | 'leaving';
  unloadProgress: number;
  honked: boolean;
}

interface InternalCallout {
  id: number;
  text: string;
  subtext?: string;
  worldPos: THREE.Vector3;
  tone: 'cash' | 'qris' | 'warn' | 'fuel';
  age: number;
  maxAge: number;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _proj = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SpbuEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: HudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private audio = new SpbuAudio();
  private maxAniso = 1;

  // Custom map & atmosphere (verbatim port of user's index__1__6079a2e0.html)
  private customMap!: CustomMapResult;
  private activeMapMode: MapAtmosphereMode = 'Cerah';
  private rainPoints!: THREE.Points;
  private rainGeo!: THREE.BufferGeometry;
  private thunderTimer = 6;
  private lightningFlash = 0;

  // World groups
  private dispensers: DispenserRig[] = [];
  private tankRig!: TankPadRig;
  private officeHitbox!: THREE.Mesh;
  private alfaminoHitbox!: THREE.Mesh;
  private trashBinRig!: { group: THREE.Group; lidPivot: THREE.Group; guideRingMat: THREE.MeshBasicMaterial };
  private trashBoxes: { id: number; group: THREE.Group }[] = [];
  private contactShadowTex!: THREE.Texture;

  // Player
  private playerRig!: CharacterRig;
  private fpHands!: FirstPersonHandsRig;
  private handActionTimer = 0;
  private playerPos = PLAYER_SPAWN.clone();
  private playerYaw = PLAYER_SPAWN_YAW;
  private camYaw = PLAYER_SPAWN_YAW;
  private camPitch = 0.34;
  private tpDistance = 12.5;
  private fpPitch = -0.02;
  private fpBobPhase = 0;
  private playerVelocity = new THREE.Vector3();
  private keys = new Set<string>();
  private joyVec = { x: 0, y: 0 };
  private isPointerDragging = false;
  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPinchDist = 0;
  private titleTime = 0;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private interactables: { obj: THREE.Object3D; kind: 'office' | 'tank' | 'dispenser' | 'alfamino' | 'trash_box' | 'trash_bin'; index?: number }[] = [];

  // Actors
  private vehicles: CustomerVehicle[] = [];
  private passingCars: PassingCar[] = [];
  private employeeActors: EmployeeActor[] = [];
  private ambientNpcs: AmbientNpcActor[] = [];
  private tankerActor: TankerActor | null = null;
  private nextVehicleId = 1;
  private nextToastId = 1;
  private nextCalloutId = 1;
  private spawnTimer = 1.4;
  private saveTimer = 0;
  private snapshotTimer = 0;
  private clockElapsed = 0;
  private weatherTimer = 95;
  private totalGameMinutesElapsed = 0;
  private toasts: (FloatingToast & { age: number })[] = [];
  private callouts: InternalCallout[] = [];
  private activePrompt: ActivePrompt | null = null;
  private playerPumpingVehicleId: number | null = null;
  private holdingBoxId: number | null = null;
  private isRepairing = false;
  private repairProgress = 0;
  private repairClankTimer = 0;
  private trashLidTimer = 0;
  private lastSaveExists = false;

  // State
  private state: SaveState;
  private phase: GamePhase = 'title';
  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private modalOpen = false;
  private nightReportOpen = false;

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    const saved = loadSaveState();
    this.lastSaveExists = Boolean(saved);
    this.state = saved ? this.normalizeSaveState(saved) : createInitialSaveState();
    this.state.cameraMode = 'first_person';
    this.audio.setMuted(this.state.muted);

    this.isSoftwareGl = detectSoftwareGl();
    const isNarrowMobile = (container.clientWidth || window.innerWidth) < 768;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const maxDpr = isNarrowMobile ? 1.5 : 1.75;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      1500,
    );
    this.scene.add(this.camera);

    // Mount the user's exact 3D map, PBR textures, shaders, planar reflections,
    // volumetric shafts, instancing, sky dome, atmosphere modes, and ACES bloom pipeline.
    this.customMap = buildCustomMap(this.renderer, this.scene, this.camera, this.isSoftwareGl, isNarrowMobile);

    this.buildWorld();
    this.setupRain();
    this.setupPlayer();
    this.fpHands = createFirstPersonHands(this.maxAniso);
    this.camera.add(this.fpHands.group);
    this.fpHands.group.visible = false;
    this.syncUpgradesVisuals();
    this.syncEmployeesVisuals();
    this.seedAmbientNpcs();
    this.syncTankGauges();
    this.syncCleanupVisuals();
    syncVehicleAtmosphere(this.activeMapMode);
    syncNpcAtmosphere(this.activeMapMode);

    this.seedPassingTraffic();
    this.spawnTimer = 2.0;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitSnapshot();
    this.lastFrameMs = performance.now();
    this.tick();
  }

  public hasSavedGame(): boolean {
    return this.lastSaveExists;
  }

  private normalizeSaveState(s: SaveState): SaveState {
    const base = createInitialSaveState();
    return {
      ...base,
      ...s,
      tanks: {
        pertalight: { ...base.tanks.pertalight, ...s.tanks?.pertalight },
        pertamaxx: { ...base.tanks.pertamaxx, ...s.tanks?.pertamaxx },
        dex: { ...base.tanks.dex, ...s.tanks?.dex },
      },
      todayStats: { ...emptyDailyStats(), ...s.todayStats },
      upgrades: Array.isArray(s.upgrades) ? s.upgrades : [],
      employees: Array.isArray(s.employees) ? s.employees : [],
      activeOrders: Array.isArray(s.activeOrders) ? s.activeOrders : [],
      priceHistory: Array.isArray(s.priceHistory) && s.priceHistory.length > 0 ? s.priceHistory : base.priceHistory,
      claimedMissions: Array.isArray(s.claimedMissions) ? s.claimedMissions : [],
      // Legacy saves without onboarding fields skip cleanup automatically
      onboardingDone: typeof s.onboardingDone === 'boolean' ? s.onboardingDone : true,
      cleanedBoxIds: Array.isArray(s.cleanedBoxIds)
        ? s.cleanedBoxIds
        : CLEANUP_BOX_POSITIONS.map((b) => b.id),
      dispenserRepaired: typeof s.dispenserRepaired === 'boolean' ? s.dispenserRepaired : true,
      pomTier: (Array.isArray(s.upgrades) && s.upgrades.includes('pom_besar')
        ? 3
        : Array.isArray(s.upgrades) && s.upgrades.includes('pom_biasa')
          ? 2
          : s.pomTier === 2 || s.pomTier === 3
            ? s.pomTier
            : 1) as PomTier,
    };
  }

  private createOverlayDispenserRig(slot: DispenserSlot): DispenserRig {
    const group = new THREE.Group();
    const display = new LiveDispenserDisplay(this.maxAniso);
    const faceSign = slot.side === 'west' ? -1 : 1;

    // Compact live LCD readout mounted cleanly in front of the user's customMap pump screen
    const screenMat = new THREE.MeshBasicMaterial({ map: display.texture });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), screenMat);
    screen.position.set(faceSign * 0.41, 1.48, 0);
    screen.rotation.y = faceSign < 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(screen);

    // Compact status beacon perched cleanly above the user's pump hood
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.25,
      metalness: 0.2,
      emissive: 0x22c55e,
      emissiveIntensity: 0.9,
    });
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.14, 12), beaconMat);
    beacon.position.set(0, 2.66, 0);
    group.add(beacon);

    // Invisible tap hitbox covering the pump island face for easy clicking/tapping
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 2.8, 1.6),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hit.position.set(0, 1.4, 0);
    group.add(hit);

    // Animated 3D fuel hose
    const hoseGroup = new THREE.Group();
    hoseGroup.visible = false;
    const hoseMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55, metalness: 0.15 });
    const segCount = 9;
    const segGeo = new THREE.CylinderGeometry(0.036, 0.036, 1, 6);
    const segMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < segCount; i++) {
      const seg = new THREE.Mesh(segGeo, hoseMat);
      hoseGroup.add(seg);
      segMeshes.push(seg);
    }
    const nozzleTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.16, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.35, metalness: 0.6 }),
    );
    hoseGroup.add(nozzleTip);
    group.add(hoseGroup);

    const nozzleAnchor = new THREE.Vector3(faceSign * 0.45, 1.32, 0.36);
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

    // Subtle rising smoke puffs & flashing spark when Dispenser #1 is broken at onboarding
    const smokeMat = new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.62, depthWrite: false });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const smokePuffs: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.18 + i * 0.04, 8, 6), smokeMat);
      puff.visible = false;
      group.add(puff);
      smokePuffs.push(puff);
    }
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), sparkMat);
    spark.position.set(faceSign * 0.5, 1.35, 0);
    spark.visible = false;
    group.add(spark);

    const updateBrokenVisual = (broken: boolean, elapsed: number) => {
      spark.visible = broken && Math.sin(elapsed * 18) > 0.6;
      spark.scale.setScalar(0.75 + Math.sin(elapsed * 29) * 0.35);
      for (let i = 0; i < smokePuffs.length; i++) {
        const puff = smokePuffs[i];
        puff.visible = broken;
        if (!broken) continue;
        const phase = (elapsed * 0.85 + i * 0.25) % 1;
        puff.position.set(
          faceSign * (0.48 + phase * 0.25) + Math.sin(elapsed * 2 + i) * 0.08,
          1.35 + phase * 1.55,
          Math.cos(elapsed * 1.8 + i) * 0.12,
        );
        puff.scale.setScalar(0.55 + phase * 1.15);
      }
    };

    return { group, display, hoseGroup, nozzleAnchor, beaconMat, setHoseTarget, updateBrokenVisual };
  }

  private buildWorld(): void {
    this.contactShadowTex = createContactShadowTexture();

    // Underground Fuel Tank Area placed neatly on the north apron of the custom Pom Bensin
    this.tankRig = createUndergroundTankModel(this.maxAniso);
    this.tankRig.group.position.copy(TANK_POS);
    this.scene.add(this.tankRig.group);
    this.interactables.push({ obj: this.tankRig.group, kind: 'tank' });

    // Invisible tap hitboxes over the user's TOILET • KANTOR and JB MART • 24 JAM facades
    const invisibleMat = new THREE.MeshBasicMaterial({ visible: false });
    this.officeHitbox = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.6, 7.6), invisibleMat);
    this.officeHitbox.position.set(OFFICE_POS.x + 1.0, SLAB_Y + 2.3, OFFICE_POS.z);
    this.scene.add(this.officeHitbox);
    this.interactables.push({ obj: this.officeHitbox, kind: 'office' });

    this.alfaminoHitbox = new THREE.Mesh(new THREE.BoxGeometry(2.2, 4.4, 14.0), invisibleMat);
    this.alfaminoHitbox.position.set(ALFAMINO_POS.x + 0.6, SLAB_Y + 2.2, ALFAMINO_POS.z);
    this.scene.add(this.alfaminoHitbox);
    this.interactables.push({ obj: this.alfaminoHitbox, kind: 'alfamino' });

    // Wheeled Trash Bin & scattered cardboard boxes for first-time cleanup on the Pom Bensin slab
    this.trashBinRig = createTrashBinModel(this.maxAniso);
    this.trashBinRig.group.position.copy(TRASH_BIN_POS);
    this.trashBinRig.group.rotation.y = Math.PI * 0.4;
    this.scene.add(this.trashBinRig.group);
    this.interactables.push({ obj: this.trashBinRig.group, kind: 'trash_bin' });

    for (const cfg of CLEANUP_BOX_POSITIONS) {
      const boxGroup = createTrashBoxModel(cfg.variant, this.maxAniso);
      boxGroup.position.set(cfg.x, SLAB_Y, cfg.z);
      boxGroup.rotation.y = cfg.rotY;
      this.scene.add(boxGroup);
      this.trashBoxes.push({ id: cfg.id, group: boxGroup });
      this.interactables.push({ obj: boxGroup, kind: 'trash_box', index: cfg.id });
    }

    // Mount lightweight live LCD/beacon/hose/smoke overlays onto the user's static dispenser islands
    for (let i = 0; i < DISPENSER_SLOTS.length; i++) {
      const slot = DISPENSER_SLOTS[i];
      const dRig = this.createOverlayDispenserRig(slot);
      dRig.group.position.set(slot.x, SLAB_Y, slot.z);
      dRig.group.visible = i < this.state.dispenserCount;
      this.scene.add(dRig.group);
      this.dispensers.push(dRig);
      this.interactables.push({ obj: dRig.group, kind: 'dispenser', index: i });
    }
  }

  private setupRain(): void {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 65;
      positions[i * 3 + 1] = Math.random() * 24;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 55;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.16,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
  }

  private setupPlayer(): void {
    this.playerRig = createCharacterModel(0xdc2626, 0x0f172a);
    this.playerRig.group.position.copy(this.playerPos);
    const shadow = this.makeShadowDisc(1.1);
    this.playerRig.group.add(shadow);
    this.scene.add(this.playerRig.group);
  }

  private makeShadowDisc(size: number): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.095;
    m.userData.fx = true;
    m.visible = false;
    return m;
  }

  private syncUpgradesVisuals(): void {
    const has = (id: UpgradeId) => this.state.upgrades.includes(id);

    // Derive physical POM Bensin tier (1 = Pom Mini, 2 = Pom Biasa, 3 = Pom Besar)
    const tier: PomTier = has('pom_besar') ? 3 : has('pom_biasa') ? 2 : 1;
    this.state.pomTier = tier;
    this.customMap.setPomLevel(tier);

    // Update active slot coordinates, office/store hitboxes & player safety
    DISPENSER_SLOTS = DISPENSER_SLOTS_BY_TIER[tier];
    OFFICE_POS.copy(OFFICE_POS_BY_TIER[tier]);
    ALFAMINO_POS.copy(ALFAMINO_POS_BY_TIER[tier]);
    if (this.officeHitbox) {
      this.officeHitbox.position.set(OFFICE_POS.x + 1.0, SLAB_Y + 2.3, OFFICE_POS.z);
    }
    if (this.alfaminoHitbox) {
      this.alfaminoHitbox.position.set(ALFAMINO_POS.x + 0.6, SLAB_Y + 2.2, ALFAMINO_POS.z);
      this.alfaminoHitbox.visible = tier >= 3;
    }

    // Active dispenser count respects both tier base and extra dispenser upgrades
    let dCount = tier === 3 ? 4 : tier === 2 ? 2 : 1;
    if (tier >= 2 && has('dispenser_2')) dCount = Math.max(dCount, 2);
    if (tier >= 2 && has('dispenser_4')) dCount = Math.max(dCount, 4);
    if (tier >= 3 && has('dispenser_6')) dCount = Math.max(dCount, 6);
    if (tier >= 3 && has('dispenser_8')) dCount = Math.max(dCount, 8);
    dCount = Math.min(dCount, DISPENSER_SLOTS.length);
    this.state.dispenserCount = dCount;

    for (let i = 0; i < this.dispensers.length; i++) {
      const rig = this.dispensers[i];
      if (i < DISPENSER_SLOTS.length) {
        const slot = DISPENSER_SLOTS[i];
        rig.group.position.set(slot.x, SLAB_Y, slot.z);
        rig.group.visible = i < dCount;
      } else {
        rig.group.visible = false;
      }
    }

    // Gently move player clear if a newly upgraded building/island overlaps playerPos
    for (const [cp, rad] of this.customMap.colliders) {
      if (Math.hypot(cp.x - this.playerPos.x, cp.z - this.playerPos.z) < rad + 0.45) {
        this.playerPos.copy(PLAYER_SPAWN);
        break;
      }
    }
  }

  private syncEmployeesVisuals(): void {
    const activeEmps = this.state.employees.filter((e) => e.onShift);
    const keepIds = new Set(activeEmps.map((e) => e.id));

    // Remove off-shift or fired actors
    for (let i = this.employeeActors.length - 1; i >= 0; i--) {
      if (!keepIds.has(this.employeeActors[i].id)) {
        this.scene.remove(this.employeeActors[i].rig.group);
        this.employeeActors.splice(i, 1);
      }
    }

    // Add newly hired / clocked-in actors on the custom Pom Bensin slab
    for (const emp of activeEmps) {
      if (this.employeeActors.some((a) => a.id === emp.id)) continue;
      const def = EMPLOYEE_ROLES.find((r) => r.role === emp.role)!;
      const rig = createCharacterModel(def.vestColor);
      rig.group.add(this.makeShadowDisc(1.0));
      const spawnX = emp.role === 'kasir' ? 27.0 : 14.0 + Math.random() * 4.5;
      const spawnZ = emp.role === 'kasir' ? 25.0 : 10.5 + Math.random() * 14.5;
      rig.group.position.set(spawnX, SLAB_Y, spawnZ);
      this.scene.add(rig.group);
      this.employeeActors.push({
        id: emp.id,
        role: emp.role,
        rig,
        targetPos: new THREE.Vector3(spawnX, SLAB_Y, spawnZ),
        targetDispenser: -1,
        wanderTimer: 2 + Math.random() * 3,
        waveTimer: 4 + Math.random() * 6,
      });
    }
  }

  private seedAmbientNpcs(): void {
    const routes: { preset: number; pts: [number, number][] }[] = [
      { preset: 0, pts: [[11.0, 29.0], [11.0, 17.5], [11.0, 7.5], [11.0, 17.5]] },
      { preset: 5, pts: [[10.4, 8.0], [10.4, 21.0], [10.4, 32.0], [10.4, 21.0]] },
      { preset: 8, pts: [[13.2, 34.0], [22.0, 34.8], [26.0, 33.5], [22.0, 34.8]] },
      { preset: 12, pts: [[12.6, 2.2], [20.5, 2.2], [12.6, 2.2]] },
    ];
    for (const r of routes) {
      const rig = createRandomNpc(r.preset);
      const waypoints = r.pts.map(([x, z]) => new THREE.Vector3(x, SLAB_Y, z));
      rig.group.position.copy(waypoints[0]);
      this.scene.add(rig.group);
      this.ambientNpcs.push({
        rig,
        waypoints,
        wpIndex: 1 % waypoints.length,
        pauseTimer: Math.random() * 2.5,
        waving: false,
      });
    }
  }

  private updateAmbientNpcs(dt: number): void {
    for (const npc of this.ambientNpcs) {
      const pos = npc.rig.group.position;
      if (npc.pauseTimer > 0) {
        npc.pauseTimer -= dt;
        const distPlayer = Math.hypot(this.playerPos.x - pos.x, this.playerPos.z - pos.z);
        if (npc.waving && distPlayer < 9) {
          npc.rig.group.rotation.y = Math.atan2(this.playerPos.x - pos.x, this.playerPos.z - pos.z);
          npc.rig.setAnimState?.('wave', dt);
        } else {
          npc.rig.setAnimState?.('idle', dt);
        }
        npc.rig.updateWalk(0, this.clockElapsed, dt);
        continue;
      }
      const target = npc.waypoints[npc.wpIndex];
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const dist = Math.hypot(dx, dz);
      const speed = 1.65;
      if (dist < 0.25) {
        npc.wpIndex = (npc.wpIndex + 1) % npc.waypoints.length;
        npc.pauseTimer = 2.0 + Math.random() * 3.0;
        npc.waving = Math.random() < 0.45;
        npc.rig.setAnimState?.(npc.waving ? 'wave' : 'idle', dt);
        npc.rig.updateWalk(0, this.clockElapsed, dt);
      } else {
        const step = Math.min(dist, speed * dt);
        pos.x += (dx / dist) * step;
        pos.z += (dz / dist) * step;
        pos.y = SLAB_Y;
        const yaw = Math.atan2(dx, dz);
        let diff = yaw - npc.rig.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        npc.rig.group.rotation.y += diff * Math.min(1, dt * 6);
        npc.rig.setAnimState?.('walk', dt);
        npc.rig.updateWalk(speed, this.clockElapsed, dt);
      }
    }
  }

  private syncTankGauges(): void {
    this.tankRig.updateLevels({
      pertalight: this.state.tanks.pertalight.stock / Math.max(1, this.state.tanks.pertalight.capacity),
      pertamaxx: this.state.tanks.pertamaxx.stock / Math.max(1, this.state.tanks.pertamaxx.capacity),
      dex: this.state.tanks.dex.stock / Math.max(1, this.state.tanks.dex.capacity),
    });
  }

  private seedPassingTraffic(): void {
    for (let i = 0; i < 6; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const kinds: VehicleKind[] = ['mobil', 'keluarga', 'taksi', 'motor', 'truk'];
      const kind = kinds[i % kinds.length];
      const colors = VEHICLE_META[kind].colors;
      const rig = createVehicleModel(kind, colors[i % colors.length]);
      const laneX = dir === 1 ? -3.2 : 3.2;
      rig.group.position.set(laneX, 0.05, -75 + i * 34);
      rig.group.rotation.y = dir === 1 ? 0 : Math.PI;
      this.scene.add(rig.group);
      this.passingCars.push({ rig, dir, speed: 12 + Math.random() * 5, laneX });
    }
  }

  // --- Event Listeners ---
  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    dom.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    dom.addEventListener('touchend', this.handleTouchEnd);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.customMap?.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.audio.unlock();
    this.keys.add(e.code);

    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      this.startGame(false);
      return;
    }
    if (e.code === 'Escape') {
      if (this.modalOpen || this.nightReportOpen) {
        return; // React modal handles Esc closing
      }
      if (this.phase === 'playing') this.setPhase('paused');
      else if (this.phase === 'paused') this.setPhase('playing');
      return;
    }
    if (this.phase !== 'playing' || this.modalOpen || this.nightReportOpen) return;

    if (e.code === 'KeyC') {
      this.toggleCameraMode();
    } else if (e.code === 'KeyE' || e.code === 'Space') {
      this.triggerInteract();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.joyVec.x = 0;
    this.joyVec.y = 0;
    this.isPointerDragging = false;
    this.dragPointerId = null;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || this.modalOpen || this.nightReportOpen) return;
    if (this.isPointerDragging) return;
    this.audio.unlock();
    this.isPointerDragging = true;
    this.dragPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (
      !this.isPointerDragging ||
      this.dragPointerId !== e.pointerId ||
      this.phase !== 'playing' ||
      this.modalOpen ||
      this.nightReportOpen
    ) {
      return;
    }
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = this.state.cameraMode === 'first_person' ? 0.0052 : 0.0062;
    this.camYaw -= dx * sens;
    if (this.state.cameraMode === 'first_person') {
      this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - dy * sens, -0.7, 0.72);
    } else {
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens, 0.16, 1.18);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.isPointerDragging || this.dragPointerId !== e.pointerId) return;
    this.isPointerDragging = false;
    this.dragPointerId = null;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist < 10 && this.phase === 'playing' && !this.modalOpen && !this.nightReportOpen) {
      this.handleWorldTap(e.clientX, e.clientY);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' || this.state.cameraMode !== 'third_person') return;
    e.preventDefault();
    this.tpDistance = THREE.MathUtils.clamp(this.tpDistance + e.deltaY * 0.012, 5.5, 28);
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (e.touches.length === 2) {
      this.isPointerDragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.lastPinchDist = Math.hypot(dx, dy);
    }
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (e.touches.length === 2 && this.state.cameraMode === 'third_person') {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const delta = this.lastPinchDist - dist;
      this.lastPinchDist = dist;
      this.tpDistance = THREE.MathUtils.clamp(this.tpDistance + delta * 0.045, 5.5, 28);
    }
  };

  private handleTouchEnd = (): void => {
    this.lastPinchDist = 0;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleWorldTap(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    for (const item of this.interactables) {
      if (!item.obj.visible) continue;
      const hits = this.raycaster.intersectObject(item.obj, true);
      if (hits.length > 0) {
        if (item.kind === 'office' || item.kind === 'tank' || item.kind === 'alfamino') {
          this.handActionTimer = 1;
          this.audio.playUiClick();
          this.onOpenComputerCallback?.(
            item.kind === 'tank' ? 'stock' : item.kind === 'alfamino' ? 'upgrades' : 'overview',
          );
          return;
        }
        if (item.kind === 'trash_box' && item.index !== undefined) {
          this.pickupTrashBox(item.index);
          return;
        }
        if (item.kind === 'trash_bin') {
          this.dropHeldBoxInBin();
          return;
        }
        if (item.kind === 'dispenser' && item.index !== undefined) {
          if (item.index === 0 && !this.state.dispenserRepaired) {
            this.startRepairDispenser();
            return;
          }
          this.handActionTimer = 1;
          this.startServingDispenser(item.index);
          return;
        }
      }
    }
  }

  private onOpenComputerCallback: ((tab?: 'overview' | 'stock' | 'upgrades') => void) | null = null;
  public setComputerOpener(cb: (tab?: 'overview' | 'stock' | 'upgrades') => void): void {
    this.onOpenComputerCallback = cb;
  }

  // --- Public Controls from React UI ---
  public startGame(continueSave: boolean): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (!continueSave) {
      clearSaveState();
      this.resetWorldActors();
      this.state = createInitialSaveState();
      this.playerPos.copy(PLAYER_SPAWN);
      this.camYaw = PLAYER_SPAWN_YAW;
      this.playerYaw = PLAYER_SPAWN_YAW;
      this.holdingBoxId = null;
      this.isRepairing = false;
      this.repairProgress = 0;
      this.syncUpgradesVisuals();
      this.syncEmployeesVisuals();
      this.syncTankGauges();
      this.syncCleanupVisuals();
      this.pushToast(
        'Selamat datang! Bersihkan SPBU dulu sebelum buka.',
        'info',
        'Buang 6 kotak ke Tempat Sampah & perbaiki Dispenser #1 (GRATIS).',
      );
    } else {
      this.holdingBoxId = null;
      this.isRepairing = false;
      this.repairProgress = 0;
      this.syncCleanupVisuals();
      this.pushToast(`Melanjutkan Hari ke-${this.state.dayNumber} (${getDayMarket(this.state.dayNumber).dayName}).`, 'success');
    }
    this.phase = 'playing';
    this.modalOpen = false;
    this.nightReportOpen = false;
    this.emitSnapshot();
  }

  public setPhase(p: GamePhase): void {
    this.phase = p;
    this.keys.clear();
    this.joyVec.x = 0;
    this.joyVec.y = 0;
    this.emitSnapshot();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.keys.clear();
      this.joyVec.x = 0;
      this.joyVec.y = 0;
    }
  }

  public closeNightReport(): void {
    this.nightReportOpen = false;
    this.emitSnapshot();
  }

  public setJoystick(x: number, y: number): void {
    this.joyVec.x = THREE.MathUtils.clamp(x, -1, 1);
    this.joyVec.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  public toggleCameraMode(): void {
    this.audio.playUiClick();
    this.state.cameraMode = this.state.cameraMode === 'third_person' ? 'first_person' : 'third_person';
    this.playerRig.group.visible = this.state.cameraMode === 'third_person';
    this.pushToast(
      this.state.cameraMode === 'first_person' ? 'Kamera: Orang Pertama (First Person)' : 'Kamera: Orang Ketiga (Third Person)',
      'info',
    );
    this.emitSnapshot();
  }

  public cycleTimeSpeed(): void {
    this.audio.playUiClick();
    this.state.timeSpeed = this.state.timeSpeed === 1 ? 2 : this.state.timeSpeed === 2 ? 5 : 1;
    this.emitSnapshot();
  }

  public toggleMute(): void {
    const m = !this.state.muted;
    this.state.muted = m;
    this.audio.setMuted(m);
    if (!m) {
      this.audio.unlock();
      this.audio.playUiClick();
    }
    this.emitSnapshot();
  }

  public setPriceStrategy(strategy: PriceStrategy): void {
    this.audio.playUiClick();
    this.state.priceStrategy = strategy;
    const delta = STRATEGY_MULTIPLIERS[strategy].delta;
    for (const f of FUEL_ORDER) {
      this.state.sellPrices[f] = Math.max(
        this.state.buyPrices[f] + 100,
        this.state.marketPrices[f] + delta,
      );
    }
    this.saveNow();
    this.emitSnapshot();
  }

  public adjustFuelPrice(fuel: FuelType, newPrice: number): void {
    const min = Math.max(5000, this.state.buyPrices[fuel] - 500);
    const max = this.state.marketPrices[fuel] + 2500;
    this.state.sellPrices[fuel] = Math.round(THREE.MathUtils.clamp(newPrice, min, max) / 100) * 100;
    // Detect closest strategy label
    const diff = this.state.sellPrices.pertalight - this.state.marketPrices.pertalight;
    this.state.priceStrategy = diff <= -300 ? 'kemurahan' : diff >= 400 ? 'kemahalan' : 'normal';
    this.emitSnapshot();
  }

  public orderFuelTruck(fuel: FuelType, liters: number): { ok: boolean; message: string } {
    this.audio.unlock();
    const tank = this.state.tanks[fuel];
    const spaceLeft = Math.max(0, tank.capacity - tank.stock);
    if (this.state.activeOrders.length >= 2) {
      this.audio.playWarning();
      return { ok: false, message: 'Maksimal 2 pengiriman truk BBM berjalan bersamaan.' };
    }
    if (liters < 1000) {
      return { ok: false, message: 'Minimal pemesanan 1.000 liter.' };
    }
    if (spaceLeft < 500) {
      this.audio.playWarning();
      return { ok: false, message: `Tangki ${FUEL_SPECS[fuel].label} masih penuh (${formatLiter(spaceLeft)} kosong).` };
    }
    const cost = Math.round(liters * this.state.buyPrices[fuel]);
    if (this.state.cash < cost) {
      this.audio.playWarning();
      return { ok: false, message: `Saldo tidak cukup. Butuh ${formatRupiah(cost)}.` };
    }
    this.state.cash -= cost;
    this.state.totalExpenses += cost;
    this.state.todayStats.fuelCost += cost;
    const order: DeliveryOrder = {
      id: `ORD-${Date.now().toString(36).slice(-5).toUpperCase()}`,
      fuelType: fuel,
      liters,
      totalCost: cost,
      orderedAtGameMin: this.totalGameMinutesElapsed,
      etaGameMin: this.totalGameMinutesElapsed + 120, // 2 jam dalam game!
      status: 'perjalanan',
      unloadProgress: 0,
    };
    this.state.activeOrders.push(order);
    this.audio.playUiClick();
    this.pushToast(
      `Truk BBM dipesan: ${formatLiter(liters)} ${FUEL_SPECS[fuel].label}`,
      'success',
      `Biaya ${formatRupiah(cost)} · Estimasi tiba 2 jam`,
    );
    this.saveNow();
    this.emitSnapshot();
    return { ok: true, message: 'Pesanan berhasil! Truk BBM sedang menuju SPBU.' };
  }

  public buyUpgrade(id: UpgradeId): { ok: boolean; message: string } {
    this.audio.unlock();
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return { ok: false, message: 'Upgrade tidak ditemukan.' };
    if (this.state.upgrades.includes(id)) return { ok: false, message: 'Sudah dimiliki.' };
    if (this.state.level < def.requiredLevel) {
      return { ok: false, message: `Butuh Trust Level ${def.requiredLevel}.` };
    }
    if (def.requiresUpgrade && !this.state.upgrades.includes(def.requiresUpgrade)) {
      return { ok: false, message: 'Beli upgrade sebelumnya terlebih dahulu.' };
    }
    if (this.state.cash < def.cost) {
      this.audio.playWarning();
      return { ok: false, message: `Saldo kurang! Butuh ${formatRupiah(def.cost)}.` };
    }
    this.state.cash -= def.cost;
    this.state.totalExpenses += def.cost;
    this.state.todayStats.upgradeCost += def.cost;
    this.state.upgrades.push(id);

    // Apply tank expansion immediately
    if (id === 'tank_1') {
      this.state.tanks.pertalight.capacity += 5000;
      this.state.tanks.pertamaxx.capacity += 3000;
      this.state.tanks.dex.capacity += 2000;
    } else if (id === 'tank_2') {
      this.state.tanks.pertalight.capacity += 8000;
      this.state.tanks.pertamaxx.capacity += 5000;
      this.state.tanks.dex.capacity += 4000;
    }

    // Reputation boost for facilities
    if (['toilet', 'musala', 'alfamino', 'lampu_led', 'kanopi_besar', 'papan_harga', 'cuci_mobil'].includes(id)) {
      this.state.reputation = Math.min(5.0, this.state.reputation + 0.2);
    }

    this.syncUpgradesVisuals();
    this.syncTankGauges();
    this.checkLevelUp();
    this.audio.playUpgradeSuccess();
    if (id === 'pom_biasa') {
      this.pushToast(
        'Selamat! SPBU naik ke Pom Bensin Biasa!',
        'success',
        'Pembeli Motor & Mobil kini mulai datang ke SPBU kamu.',
      );
    } else if (id === 'pom_besar') {
      this.pushToast(
        'Selamat! SPBU naik ke Pom Bensin Besar!',
        'success',
        '4 pulau pompa aktif — pembeli Motor, Mobil, Truk & Bus!',
      );
    } else {
      this.pushToast(`Upgrade selesai: ${def.name}!`, 'success');
    }
    this.saveNow();
    this.emitSnapshot();
    return { ok: true, message: `${def.name} berhasil dipasang!` };
  }

  public hireEmployee(role: EmployeeRole): { ok: boolean; message: string } {
    this.audio.unlock();
    const def = EMPLOYEE_ROLES.find((r) => r.role === role);
    if (!def) return { ok: false, message: 'Jabatan tidak valid.' };
    if (this.state.level < def.requiredLevel) {
      return { ok: false, message: `Butuh Trust Level ${def.requiredLevel}.` };
    }
    const existing = this.state.employees.filter((e) => e.role === role).length;
    if (existing >= def.maxCount) {
      return { ok: false, message: `Maksimal ${def.maxCount} ${def.name}.` };
    }
    if (this.state.cash < def.hireCost) {
      this.audio.playWarning();
      return { ok: false, message: `Biaya rekrut ${formatRupiah(def.hireCost)} tidak cukup.` };
    }
    this.state.cash -= def.hireCost;
    this.state.totalExpenses += def.hireCost;
    const name = INDONESIAN_NAMES[this.state.employees.length % INDONESIAN_NAMES.length];
    this.state.employees.push({
      id: `EMP-${Date.now().toString(36).slice(-4)}-${existing}`,
      role,
      name,
      onShift: true,
      dailySalary: def.dailySalary,
    });
    this.syncEmployeesVisuals();
    this.audio.playUpgradeSuccess();
    this.pushToast(`${name} direkrut sebagai ${def.name}!`, 'success');
    this.saveNow();
    this.emitSnapshot();
    return { ok: true, message: `${name} siap bertugas!` };
  }

  public toggleEmployeeShift(id: string): void {
    const emp = this.state.employees.find((e) => e.id === id);
    if (!emp) return;
    this.audio.playUiClick();
    emp.onShift = !emp.onShift;
    this.syncEmployeesVisuals();
    this.saveNow();
    this.emitSnapshot();
  }

  public fireEmployee(id: string): void {
    const idx = this.state.employees.findIndex((e) => e.id === id);
    if (idx === -1) return;
    this.audio.playUiClick();
    const emp = this.state.employees[idx];
    this.state.employees.splice(idx, 1);
    this.syncEmployeesVisuals();
    this.pushToast(`${emp.name} telah diberhentikan.`, 'info');
    this.saveNow();
    this.emitSnapshot();
  }

  public claimMission(missionId: string): void {
    if (this.state.claimedMissions.includes(missionId)) return;
    const m = MISSIONS.find((x) => x.id === missionId);
    if (!m) return;
    const progress = this.getMissionProgress(missionId);
    if (progress < m.target) return;
    this.state.claimedMissions.push(missionId);
    this.state.cash += m.reward;
    this.audio.playUpgradeSuccess();
    this.pushToast(`Misi selesai: ${m.title}!`, 'success', `Bonus +${formatRupiah(m.reward)}`);
    this.saveNow();
    this.emitSnapshot();
  }

  private getMissionProgress(id: string): number {
    switch (id) {
      case 'first_customer':
      case 'serve_10':
        return this.state.totalCustomersServed;
      case 'order_truck':
        return this.state.ordersCompleted;
      case 'hire_staff':
        return this.state.employees.length;
      case 'open_alfamino':
        return this.state.upgrades.includes('alfamino') ? 1 : 0;
      case 'reach_level_5':
        return this.state.level;
      default:
        return 0;
    }
  }

  public triggerInteract(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    const prompt = this.activePrompt;
    if (!prompt) return;
    if (prompt.kind === 'office' || prompt.kind === 'tank' || prompt.kind === 'alfamino') {
      this.handActionTimer = 1;
      this.audio.playUiClick();
      this.onOpenComputerCallback?.(
        prompt.kind === 'tank' ? 'stock' : prompt.kind === 'alfamino' ? 'upgrades' : 'overview',
      );
      return;
    }
    if (prompt.kind === 'trash_box' && prompt.dispenserIndex !== undefined) {
      this.pickupTrashBox(prompt.dispenserIndex);
      return;
    }
    if (prompt.kind === 'trash_bin') {
      this.dropHeldBoxInBin();
      return;
    }
    if (prompt.kind === 'repair_dispenser') {
      this.startRepairDispenser();
      return;
    }
    if (prompt.kind === 'dispenser' && prompt.dispenserIndex !== undefined) {
      this.handActionTimer = 1;
      this.startServingDispenser(prompt.dispenserIndex);
    }
  }

  private syncCleanupVisuals(): void {
    for (const box of this.trashBoxes) {
      const cleaned = this.state.cleanedBoxIds.includes(box.id);
      box.group.visible = !cleaned && this.holdingBoxId !== box.id;
    }
    if (this.dispensers[0]) {
      const broken = !this.state.dispenserRepaired;
      this.dispensers[0].updateBrokenVisual(broken, this.clockElapsed);
      if (broken) {
        this.dispensers[0].beaconMat.color.setHex(0xef4444);
        this.dispensers[0].beaconMat.emissive.setHex(0xef4444);
        this.dispensers[0].display.update('pertalight', 0, 0, this.state.sellPrices.pertalight, 'RUSAK');
      } else {
        this.dispensers[0].beaconMat.color.setHex(0x22c55e);
        this.dispensers[0].beaconMat.emissive.setHex(0x22c55e);
        this.dispensers[0].display.update('pertalight', 0, 0, this.state.sellPrices.pertalight, 'SIAP');
      }
    }
  }

  private pickupTrashBox(boxId: number): void {
    if (this.state.cleanedBoxIds.includes(boxId)) return;
    if (this.holdingBoxId !== null) {
      this.pushToast('Buang kotak yang sedang dibawa ke Tempat Sampah dulu.', 'warning');
      return;
    }
    const box = this.trashBoxes.find((b) => b.id === boxId);
    if (!box) return;
    const dist = Math.hypot(this.playerPos.x - box.group.position.x, this.playerPos.z - box.group.position.z);
    if (dist > 5.0) {
      this.pushToast('Dekati kotak kardus untuk mengambilnya.', 'info');
      return;
    }
    this.holdingBoxId = boxId;
    this.isRepairing = false;
    this.handActionTimer = 1;
    this.audio.playBoxPickup();
    this.syncCleanupVisuals();
    this.pushToast('Kotak diambil! Bawa & buang ke Tempat Sampah hijau.', 'info');
    this.emitSnapshot();
  }

  private dropHeldBoxInBin(): void {
    if (this.holdingBoxId === null) return;
    const dist = Math.hypot(this.playerPos.x - TRASH_BIN_POS.x, this.playerPos.z - TRASH_BIN_POS.z);
    if (dist > 5.2) {
      this.pushToast('Dekati Tempat Sampah hijau untuk membuang kotak.', 'info');
      return;
    }
    const boxId = this.holdingBoxId;
    this.holdingBoxId = null;
    if (!this.state.cleanedBoxIds.includes(boxId)) {
      this.state.cleanedBoxIds.push(boxId);
    }
    this.trashLidTimer = 0.65;
    this.handActionTimer = 1;
    this.audio.playTrashThrow();
    this.syncCleanupVisuals();
    const left = CLEANUP_BOX_POSITIONS.length - this.state.cleanedBoxIds.length;
    if (left > 0) {
      this.pushCallout(TRASH_BIN_POS, 'Dibuang!', 'cash', `Sisa ${left} kotak`);
    } else {
      this.pushCallout(TRASH_BIN_POS, 'Bersih Semua!', 'cash');
      this.pushToast('Semua kotak kardus sudah dibersihkan!', 'success');
    }
    this.checkOnboardingComplete();
    this.saveNow();
    this.emitSnapshot();
  }

  private startRepairDispenser(): void {
    if (this.state.dispenserRepaired || this.isRepairing) return;
    const d = DISPENSER_SLOTS[0];
    const dist = Math.hypot(this.playerPos.x - d.stopX, this.playerPos.z - d.stopZ);
    if (dist > 6.5) {
      this.pushToast('Dekati Dispenser #1 untuk memperbaikinya.', 'info');
      return;
    }
    if (this.holdingBoxId !== null) {
      this.pushToast('Buang kotak dulu ke Tempat Sampah sebelum memperbaiki mesin.', 'warning');
      return;
    }
    this.isRepairing = true;
    this.repairProgress = 0;
    this.repairClankTimer = 0;
    this.audio.playRepairClank();
    this.emitSnapshot();
  }

  private updateCleanupAndRepair(dt: number): void {
    // Animate green trash bin guide ring & lid bounce
    if (this.trashBinRig) {
      const targetOpacity = this.holdingBoxId !== null ? 0.55 + Math.sin(this.clockElapsed * 5.0) * 0.2 : 0;
      this.trashBinRig.guideRingMat.opacity = targetOpacity;
      if (this.trashLidTimer > 0) {
        this.trashLidTimer = Math.max(0, this.trashLidTimer - dt);
        this.trashBinRig.lidPivot.rotation.x = -0.32 - Math.sin((this.trashLidTimer / 0.65) * Math.PI) * 0.68;
      } else {
        this.trashBinRig.lidPivot.rotation.x = -0.32;
      }
    }

    // Broken dispenser smoke/sparks & repair progress
    if (this.dispensers[0]) {
      this.dispensers[0].updateBrokenVisual(!this.state.dispenserRepaired, this.clockElapsed);
    }

    if (this.isRepairing && !this.state.dispenserRepaired) {
      const d = DISPENSER_SLOTS[0];
      const dist = Math.hypot(this.playerPos.x - d.stopX, this.playerPos.z - d.stopZ);
      if (dist > 7.2) {
        this.isRepairing = false;
        this.repairProgress = 0;
        this.pushToast('Perbaikan dibatalkan — terlalu jauh dari dispenser.', 'info');
        return;
      }
      this.repairProgress = Math.min(1, this.repairProgress + dt / 1.55);
      this.repairClankTimer += dt;
      if (this.repairClankTimer >= 0.36) {
        this.repairClankTimer = 0;
        this.audio.playRepairClank();
      }
      if (this.repairProgress >= 1) {
        this.isRepairing = false;
        this.repairProgress = 1;
        this.state.dispenserRepaired = true;
        this.syncCleanupVisuals();
        this.audio.playUpgradeSuccess();
        this.pushCallout(new THREE.Vector3(d.x, 1.4, d.z), 'Normal!', 'cash', 'Perbaikan GRATIS');
        this.pushToast('Dispenser #1 selesai diperbaiki (GRATIS)!', 'success');
        this.checkOnboardingComplete();
        this.saveNow();
        this.emitSnapshot();
      }
    }
  }

  private checkOnboardingComplete(): void {
    if (this.state.onboardingDone) return;
    if (this.state.dispenserRepaired && this.state.cleanedBoxIds.length >= CLEANUP_BOX_POSITIONS.length) {
      this.state.onboardingDone = true;
      this.state.reputation = Math.min(5.0, this.state.reputation + 0.3);
      this.spawnTimer = 1.4;
      this.audio.playUpgradeSuccess();
      this.pushToast(
        'Pom Mini Bersih & Siap Dibuka!',
        'success',
        'Trust +0.3! Pelanggan motor pertama segera datang.',
      );
      this.saveNow();
    }
  }

  private startServingDispenser(dispIdx: number): void {
    const v = this.vehicles.find(
      (c) => c.dispenserIndex === dispIdx && (c.state === 'waiting' || c.state === 'fueling'),
    );
    if (!v) return;
    const tank = this.state.tanks[v.fuelType];
    if (tank.stock <= 0.5) {
      this.audio.playWarning();
      this.pushToast(
        `Stok ${FUEL_SPECS[v.fuelType].label} HABIS!`,
        'error',
        'Pesan truk BBM di komputer kantor sekarang.',
      );
      return;
    }
    if (v.state === 'waiting') {
      v.state = 'fueling';
      v.isPlayerServing = true;
      this.playerPumpingVehicleId = v.id;
      this.audio.playNozzleStart();
    } else if (v.state === 'fueling' && !v.isPlayerServing) {
      v.isPlayerServing = true;
      this.playerPumpingVehicleId = v.id;
      this.audio.playNozzleStart();
    }
    this.emitSnapshot();
  }

  private pushToast(text: string, tone: FloatingToast['tone'], subtext?: string): void {
    this.toasts.push({ id: this.nextToastId++, text, tone, subtext, age: 0 });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  private pushCallout(worldPos: THREE.Vector3, text: string, tone: InternalCallout['tone'], subtext?: string): void {
    this.callouts.push({
      id: this.nextCalloutId++,
      text,
      subtext,
      worldPos: worldPos.clone().add(new THREE.Vector3(0, 2.4, 0)),
      tone,
      age: 0,
      maxAge: 2.3,
    });
  }

  private resetWorldActors(): void {
    for (const v of this.vehicles) {
      this.scene.remove(v.rig.group);
    }
    this.vehicles = [];
    for (const e of this.employeeActors) {
      this.scene.remove(e.rig.group);
    }
    this.employeeActors = [];
    if (this.tankerActor) {
      this.scene.remove(this.tankerActor.rig.group);
      this.scene.remove(this.tankerActor.hoseLine);
      this.tankerActor = null;
    }
    for (const d of this.dispensers) {
      d.setHoseTarget(null, 'pertalight');
      d.display.update('pertalight', 0, 0, this.state.sellPrices.pertalight, 'SIAP');
    }
    this.playerPumpingVehicleId = null;
  }

  private saveNow(): void {
    persistSaveState(this.state);
    this.lastSaveExists = true;
  }

  // --- Simulation Loop ---
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.clockElapsed += dt;

    // Update ambient highway traffic & vehicle volumetric shaders even on Title screen
    updateVehicleShaders(dt);
    this.updatePassingTraffic(dt);
    this.updateAmbientNpcs(dt);
    this.updateAtmosphere(dt);

    if (this.phase === 'title') {
      // Gently orbit around the active POM tier's signature camera preset
      const [cp, ct] = TIER_CAMERA_PRESETS[this.state.pomTier];
      this.titleTime += dt;
      const swayX = Math.sin(this.titleTime * 0.24) * 3.4;
      const swayY = Math.sin(this.titleTime * 0.19) * 0.6;
      const swayZ = Math.cos(this.titleTime * 0.21) * 2.2;
      this.camera.position.set(cp[0] + swayX, cp[1] + swayY, cp[2] + swayZ);
      this.camera.lookAt(ct[0], ct[1], ct[2]);
    } else if (this.phase === 'playing') {
      const simDt = this.nightReportOpen ? dt * 0.1 : dt * this.state.timeSpeed;
      this.updateTimeAndWeather(simDt);
      this.updatePlayer(dt);
      this.updateCamera(dt);
      this.updateCleanupAndRepair(dt);
      this.updateCustomerSpawning(simDt);
      this.updateVehicles(simDt);
      this.updateEmployees(simDt);
      this.updateOrdersAndTanker(simDt);
      this.updateInteractivePrompt();
      this.updateToastsAndCallouts(dt);

      // Periodic autosave
      this.saveTimer += dt;
      if (this.saveTimer >= 12) {
        this.saveTimer = 0;
        this.saveNow();
      }
    } else {
      // Paused or gameover: keep smooth camera view
      this.updateCamera(dt);
    }

    const focus = this.phase === 'title' ? new THREE.Vector3(25, 2, 17) : this.playerPos;
    this.customMap.update(dt, focus, this.camera.position);
    this.customMap.render();

    this.snapshotTimer += dt;
    if (this.snapshotTimer >= 0.12) {
      this.snapshotTimer = 0;
      this.emitSnapshot();
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  private getTimePeriod(mins: number): TimePeriod {
    const h = mins / 60;
    if (h >= 6 && h < 11) return 'Pagi';
    if (h >= 11 && h < 15) return 'Siang';
    if (h >= 15 && h < 18) return 'Sore';
    if (h >= 18) return 'Malam';
    return 'Dini Hari';
  }

  private updateTimeAndWeather(simDt: number): void {
    // 1 real second at 1x = 2.0 in-game minutes (12 min per 24h day at 1x)
    const addMin = simDt * 2.0;
    this.state.timeMinutes += addMin;
    this.totalGameMinutesElapsed += addMin;

    // Weather transitions
    this.weatherTimer -= simDt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 65 + Math.random() * 65;
      const roll = Math.random();
      const next: WeatherType =
        roll < 0.48 ? 'cerah' : roll < 0.74 ? 'mendung' : roll < 0.92 ? 'hujan' : 'badai';
      if (next !== this.state.weather) {
        this.state.weather = next;
        const label =
          next === 'cerah' ? 'Cerah' : next === 'mendung' ? 'Mendung' : next === 'hujan' ? 'Hujan' : 'Badai Petir';
        this.pushToast(`Cuaca berubah menjadi ${label}`, 'info');
      }
    }

    // Midnight rollover -> daily salaries, Alfamino/car wash income, market prices, night report!
    if (this.state.timeMinutes >= 1440) {
      this.state.timeMinutes -= 1440;
      this.handleMidnightRollover();
    }
  }

  private handleMidnightRollover(): void {
    const finishedDay = this.state.dayNumber;
    const finishedDayName = getDayMarket(finishedDay).dayName;

    // Passive income: Alfamino & Car Wash
    const hasManager = this.state.employees.some((e) => e.role === 'manajer' && e.onShift);
    const mgrBonus = hasManager ? 1.25 : 1.0;
    if (this.state.upgrades.includes('alfamino')) {
      const alfIncome = Math.round((2400000 + this.state.reputation * 380000) * mgrBonus);
      this.state.cash += alfIncome;
      this.state.totalRevenue += alfIncome;
      this.state.todayStats.alfaminoRevenue += alfIncome;
    }
    if (this.state.upgrades.includes('cuci_mobil')) {
      const washIncome = Math.round((1350000 + this.state.reputation * 220000) * mgrBonus);
      this.state.cash += washIncome;
      this.state.totalRevenue += washIncome;
      this.state.todayStats.carWashRevenue += washIncome;
    }

    // Pay active employee salaries
    let totalSalary = 0;
    for (const emp of this.state.employees) {
      if (emp.onShift) totalSalary += emp.dailySalary;
    }
    if (totalSalary > 0) {
      this.state.cash -= totalSalary;
      this.state.totalExpenses += totalSalary;
      this.state.todayStats.salaryCost += totalSalary;
    }

    const totalIn =
      this.state.todayStats.fuelRevenue +
      this.state.todayStats.alfaminoRevenue +
      this.state.todayStats.carWashRevenue;
    const totalOut =
      this.state.todayStats.fuelCost +
      this.state.todayStats.salaryCost +
      this.state.todayStats.upgradeCost;

    // Advance to next day with new daily market prices
    this.state.dayNumber += 1;
    const nextDay = getDayMarket(this.state.dayNumber);
    const nextPrices = getPricesForDay(this.state.dayNumber);
    this.state.buyPrices = { ...nextPrices.buyPrices };
    this.state.marketPrices = { ...nextPrices.marketPrices };

    // Apply player's chosen strategy delta to new market price automatically
    const delta = STRATEGY_MULTIPLIERS[this.state.priceStrategy].delta;
    for (const f of FUEL_ORDER) {
      this.state.sellPrices[f] = Math.max(
        this.state.buyPrices[f] + 100,
        this.state.marketPrices[f] + delta,
      );
    }

    this.state.priceHistory.push({
      dayNumber: this.state.dayNumber,
      dayName: nextDay.dayName,
      buyPrice: nextPrices.buyPrices.pertalight,
      marketPrice: nextPrices.marketPrices.pertalight,
    });
    if (this.state.priceHistory.length > 7) this.state.priceHistory.shift();

    const report: NightReportData = {
      dayNumber: finishedDay,
      dayName: finishedDayName,
      stats: { ...this.state.todayStats },
      netProfit: totalIn - totalOut,
      balanceAfter: this.state.cash,
      reputation: this.state.reputation,
      nextDayName: nextDay.dayName,
      nextBuyPrice: nextPrices.buyPrices.pertalight,
      nextMarketPrice: nextPrices.marketPrices.pertalight,
    };
    this.state.lastNightReport = report;
    this.state.todayStats = emptyDailyStats();
    this.nightReportOpen = true;
    this.checkLevelUp();

    // Bankruptcy check
    const totalFuel =
      this.state.tanks.pertalight.stock + this.state.tanks.pertamaxx.stock + this.state.tanks.dex.stock;
    if (this.state.cash < -5000000 || (this.state.cash < 10000000 && totalFuel < 10)) {
      this.phase = 'gameover';
      this.audio.playWarning();
    } else {
      this.audio.playUpgradeSuccess();
    }

    this.saveNow();
    this.emitSnapshot();
  }

  private updateAtmosphere(dt: number): void {
    const h = this.state.timeMinutes / 60;
    const isRain = this.state.weather === 'hujan' || this.state.weather === 'badai';
    const isStorm = this.state.weather === 'badai';
    const isCloudy = this.state.weather === 'mendung' || isRain;
    const isNight = h >= 18.2 || h < 5.8;

    // Switch between the user's exact 4 atmosphere modes from index__1__6079a2e0.html
    const isAfternoon = h >= 15.8 && h < 18.2;
    const targetMode: MapAtmosphereMode = isNight
      ? 'Senja biru'
      : isCloudy
        ? 'Mendung'
        : isAfternoon
          ? 'Sore'
          : 'Cerah';
    if (targetMode !== this.activeMapMode) {
      this.activeMapMode = targetMode;
      this.customMap.setMode(targetMode);
      syncVehicleAtmosphere(targetMode);
      syncNpcAtmosphere(targetMode);
    }

    // Lightning flash during Badai
    if (isStorm && this.phase === 'playing') {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 6 + Math.random() * 8;
        this.lightningFlash = 1.0;
        this.audio.playThunder();
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.5);
    if (this.lightningFlash > 0.01) {
      this.customMap.sun.intensity += this.lightningFlash * 2.0;
    }

    // Rain particle fall centered around the active player/Pom Bensin area
    this.rainPoints.visible = isRain;
    this.audio.setRainActive(isRain && this.phase === 'playing', isStorm);
    if (isRain) {
      const attr = this.rainGeo.getAttribute('position') as THREE.BufferAttribute;
      const fallSpeed = isStorm ? 28 : 18;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - fallSpeed * dt;
        let x = attr.getX(i) + (isStorm ? 4.5 : 1.2) * dt;
        if (y < 0) {
          y = 22 + Math.random() * 4;
          x = this.playerPos.x + (Math.random() - 0.5) * 58;
        }
        attr.setXY(i, x, y);
      }
      attr.needsUpdate = true;
    }
  }

  private updatePlayer(dt: number): void {
    let inputX = this.joyVec.x;
    let inputY = -this.joyVec.y; // joystick up = forward
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputY -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;

    const len = Math.hypot(inputX, inputY);
    if (len > 1) {
      inputX /= len;
      inputY /= len;
    }

    const forwardX = -Math.sin(this.camYaw);
    const forwardZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    const moveSpeed = this.keys.has('ShiftLeft') ? 8.5 : 6.2;
    const wishX = (forwardX * inputY + rightX * inputX) * moveSpeed;
    const wishZ = (forwardZ * inputY + rightZ * inputX) * moveSpeed;

    this.playerVelocity.x = THREE.MathUtils.damp(this.playerVelocity.x, wishX, 12, dt);
    this.playerVelocity.z = THREE.MathUtils.damp(this.playerVelocity.z, wishZ, 12, dt);

    // Allow exploring the entire Pom Bensin, main road, and neighborhood villas opposite the street
    let finalX = THREE.MathUtils.clamp(this.playerPos.x + this.playerVelocity.x * dt, -40.0, 35.0);
    let finalZ = THREE.MathUtils.clamp(this.playerPos.z + this.playerVelocity.z * dt, -80.0, 72.0);

    // Keep player outside closed building walls depending on active tier
    if (this.state.pomTier === 3 && finalZ > 2.0 && finalZ < 32.5 && finalX > 30.8) finalX = 30.8;
    if (this.state.pomTier === 2 && finalZ > 12.0 && finalZ < 30.0 && finalX > 30.4) finalX = 30.4;

    // Push player smoothly out of customMap circular colliders (dispenser islands, totem, buildings)
    for (const [cp, rad] of this.customMap.colliders) {
      const dx = finalX - cp.x;
      const dz = finalZ - cp.z;
      const d = Math.hypot(dx, dz);
      const minD = rad + 0.35;
      if (d < minD && d > 0.001) {
        finalX = cp.x + (dx / d) * minD;
        finalZ = cp.z + (dz / d) * minD;
      }
    }

    this.playerPos.x = finalX;
    this.playerPos.z = finalZ;

    // Smooth step-up onto Pom Bensin concrete slab (y = 0.14) vs road/grass
    const isOnSlab = finalX >= 9.5 && finalX <= 36.5 && finalZ >= -3.0 && finalZ <= 39.0;
    this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, isOnSlab ? SLAB_Y : 0.05, 14, dt);

    const curSpeed = Math.hypot(this.playerVelocity.x, this.playerVelocity.z);
    if (curSpeed > 0.25) {
      const targetYaw = Math.atan2(this.playerVelocity.x, this.playerVelocity.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 10);
    }

    this.playerRig.group.position.copy(this.playerPos);
    this.playerRig.group.rotation.y = this.playerYaw;
    this.playerRig.group.visible = this.state.cameraMode === 'third_person';
    const playerAnim =
      this.holdingBoxId !== null
        ? 'hold'
        : this.playerPumpingVehicleId !== null
          ? 'fuel'
          : curSpeed > 0.2
            ? 'walk'
            : 'idle';
    this.playerRig.setAnimState?.(playerAnim, dt);
    this.playerRig.updateWalk(curSpeed, this.clockElapsed, dt);
  }

  private updateCamera(dt: number): void {
    const isFpPlaying = this.state.cameraMode === 'first_person' && this.phase === 'playing';
    this.fpHands.group.visible = isFpPlaying;

    if (this.state.cameraMode === 'first_person') {
      const walkSpeed = Math.hypot(this.playerVelocity.x, this.playerVelocity.z);
      if (walkSpeed > 0.35 && this.phase === 'playing') {
        this.fpBobPhase += dt * (4.8 + walkSpeed * 1.1);
      } else {
        this.fpBobPhase *= Math.max(0, 1 - dt * 5);
      }
      const bobY = walkSpeed > 0.35 ? Math.sin(this.fpBobPhase * 2) * 0.042 : 0;
      const swayX = walkSpeed > 0.35 ? Math.cos(this.fpBobPhase) * 0.022 : 0;
      const rx = Math.cos(this.camYaw) * swayX;
      const rz = -Math.sin(this.camYaw) * swayX;
      _v1.set(this.playerPos.x + rx, this.playerPos.y + 1.66 + bobY, this.playerPos.z + rz);
      this.camera.position.lerp(_v1, 1 - Math.exp(-16 * dt));
      const lookX = this.camera.position.x - Math.sin(this.camYaw) * Math.cos(this.fpPitch);
      const lookY = this.camera.position.y + Math.sin(this.fpPitch);
      const lookZ = this.camera.position.z - Math.cos(this.camYaw) * Math.cos(this.fpPitch);
      this.camera.lookAt(lookX, lookY, lookZ);

      // Drive animated First-Person hands (idle breath, walk swing, reach action, fueling nozzle!)
      if (this.handActionTimer > 0) {
        this.handActionTimer = Math.max(0, this.handActionTimer - dt * 3.1);
      }
      const pumpingVeh = this.playerPumpingVehicleId
        ? this.vehicles.find((v) => v.id === this.playerPumpingVehicleId && v.state === 'fueling')
        : null;
      this.fpHands.update(
        dt,
        this.clockElapsed,
        this.phase === 'playing' ? walkSpeed : 0,
        this.fpBobPhase,
        Boolean(pumpingVeh),
        pumpingVeh ? pumpingVeh.fuelType : 'pertalight',
        this.handActionTimer,
        this.holdingBoxId !== null,
        this.isRepairing,
      );
    } else {
      const horiz = Math.cos(this.camPitch) * this.tpDistance;
      const vert = Math.sin(this.camPitch) * this.tpDistance + 1.8;
      _v1.set(
        this.playerPos.x + Math.sin(this.camYaw) * horiz,
        Math.max(1.4, this.playerPos.y + vert),
        this.playerPos.z + Math.cos(this.camYaw) * horiz,
      );
      this.camera.position.lerp(_v1, 1 - Math.exp(-9 * dt));
      _v2.set(this.playerPos.x, this.playerPos.y + 1.35, this.playerPos.z);
      this.camera.lookAt(_v2);
    }
  }

  private updatePassingTraffic(dt: number): void {
    for (const c of this.passingCars) {
      c.rig.group.position.z += c.dir * c.speed * dt;
      c.rig.updateAnimation(c.speed, dt, this.clockElapsed, 0);
      if (c.dir === 1 && c.rig.group.position.z > 105) c.rig.group.position.z = -125;
      if (c.dir === -1 && c.rig.group.position.z < -125) c.rig.group.position.z = 105;
    }
  }

  private updateCustomerSpawning(simDt: number): void {
    // Let player calmly clean up scattered boxes & repair Dispenser #1 before customers arrive
    if (!this.state.onboardingDone) return;

    const maxAllowed = Math.min(
      this.state.dispenserCount * 2 + (this.state.upgrades.includes('area_parkir') ? 4 : 1),
      10,
    );
    const activeCount = this.vehicles.filter((v) => v.state !== 'leaving' && v.state !== 'angry_leaving').length;
    if (activeCount >= maxAllowed) return;

    const h = this.state.timeMinutes / 60;
    let timeFactor = 1.0;
    if (h >= 7 && h < 10) timeFactor = 1.35; // morning rush
    else if (h >= 16 && h < 19) timeFactor = 1.45; // sore rush
    else if (h >= 0 && h < 5.5) timeFactor = 0.42; // dini hari quiet

    let weatherFactor = 1.0;
    if (this.state.weather === 'mendung') weatherFactor = 0.92;
    else if (this.state.weather === 'hujan') weatherFactor = 0.72;
    else if (this.state.weather === 'badai') weatherFactor = 0.48;

    const stratFactor = STRATEGY_MULTIPLIERS[this.state.priceStrategy].trafficFactor;
    const priceDiff = this.state.sellPrices.pertalight - this.state.marketPrices.pertalight;
    const finePriceFactor = THREE.MathUtils.clamp(1.0 - priceDiff / 3200, 0.38, 1.65);
    const repFactor = 0.65 + (this.state.reputation / 5) * 0.75;
    const totemBonus = this.state.upgrades.includes('papan_harga') ? 1.12 : 1.0;
    const ledNightBonus = this.state.upgrades.includes('lampu_led') && (h >= 18 || h < 6) ? 1.25 : 1.0;

    const rate = timeFactor * weatherFactor * stratFactor * finePriceFactor * repFactor * totemBonus * ledNightBonus;

    this.spawnTimer -= simDt * rate;
    if (this.spawnTimer > 0) return;

    this.spawnTimer = 9.5 + Math.random() * 5.0;
    this.spawnCustomerVehicle();
  }

  private pickDispenserIndex(): number {
    // Pick open dispenser with shortest queue
    let best = 0;
    let bestLoad = Infinity;
    for (let i = 0; i < this.state.dispenserCount; i++) {
      const load = this.vehicles.filter(
        (v) => v.dispenserIndex === i && v.state !== 'leaving' && v.state !== 'angry_leaving',
      ).length;
      if (load < bestLoad) {
        bestLoad = load;
        best = i;
      }
    }
    return best;
  }

  private spawnCustomerVehicle(): void {
    // Strictly filter buyer vehicles by active POM tier:
    // Tier 1 (Pom Mini): Motor only
    // Tier 2 (Pom Bensin Biasa): Motor + Mobil
    // Tier 3 (Pom Bensin Besar): Motor + Mobil + Truk + Bus
    const allowed = ALLOWED_VEHICLES_BY_TIER[this.state.pomTier];
    const entries = (Object.entries(VEHICLE_META) as [VehicleKind, (typeof VEHICLE_META)[VehicleKind]][]).filter(
      ([k]) => allowed.includes(k),
    );
    const totalW = entries.reduce((sum, [, m]) => sum + m.weight, 0);
    let r = Math.random() * totalW;
    let kind: VehicleKind = allowed[0];
    for (const [k, m] of entries) {
      r -= m.weight;
      if (r <= 0) {
        kind = k;
        break;
      }
    }
    const meta = VEHICLE_META[kind];
    const fuelType = meta.fuels[Math.floor(Math.random() * meta.fuels.length)];
    const color = meta.colors[Math.floor(Math.random() * meta.colors.length)];
    const litersTarget = Math.round(
      THREE.MathUtils.lerp(meta.liters[0], meta.liters[1], Math.random()),
    );
    const dispIdx = this.pickDispenserIndex();
    const disp = DISPENSER_SLOTS[dispIdx];

    const rig = createVehicleModel(kind, color);
    rig.group.position.set(3.2, 0.05, 58);
    rig.group.rotation.y = Math.PI;
    const shadow = this.makeShadowDisc(kind === 'bus' ? 6.6 : kind === 'truk' ? 5.2 : kind === 'motor' ? 1.8 : 4.2);
    rig.group.add(shadow);
    this.scene.add(rig.group);

    // Bonus patience from facilities & staff
    const facilityPatience =
      (this.state.upgrades.includes('toilet') ? 10 : 0) +
      (this.state.upgrades.includes('musala') ? 12 : 0) +
      (this.state.employees.some((e) => e.role === 'kebersihan' && e.onShift) ? 8 : 0) +
      (this.state.employees.some((e) => e.role === 'satpam' && e.onShift) ? 8 : 0);

    const maxPatience = meta.patience + facilityPatience;
    const v: CustomerVehicle = {
      id: this.nextVehicleId++,
      kind,
      label: rig.label || meta.label,
      rig,
      shadow,
      fuelType,
      litersTarget,
      litersDone: 0,
      paymentMethod: Math.random() < 0.48 ? 'QRIS' : 'Tunai',
      dispenserIndex: dispIdx,
      state: 'approaching',
      patience: maxPatience,
      maxPatience,
      waypoints: [
        new THREE.Vector3(3.2, 0.05, 31.2),
        new THREE.Vector3(disp.stopX, SLAB_Y, 31.2),
        new THREE.Vector3(disp.stopX, SLAB_Y, disp.stopZ),
      ],
      speed: 7.4,
      isPlayerServing: false,
      servedByEmployeeId: null,
      leaveDelay: 0,
      hasWarnedEmpty: false,
    };
    this.vehicles.push(v);
    this.audio.playEnginePurr();
  }

  private updateVehicles(simDt: number): void {
    const hasKasir = this.state.employees.some((e) => e.role === 'kasir' && e.onShift);
    const hasManager = this.state.employees.some((e) => e.role === 'manajer' && e.onShift);
    const speedBoost = (hasKasir ? 1.25 : 1.0) * (hasManager ? 1.15 : 1.0);

    // Reset dispenser beacons & idle hoses first
    const dispBusy = new Array<CustomerVehicle | null>(this.dispensers.length).fill(null);

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];

      // Police & ambulance flashing light bars
      if (v.rig.sirenRed && v.rig.sirenBlue) {
        const flash = Math.floor(this.clockElapsed * 6) % 2 === 0;
        v.rig.sirenRed.emissiveIntensity = flash ? 3.4 : 0.2;
        v.rig.sirenBlue.emissiveIntensity = flash ? 0.2 : 3.4;
      }

      const disp = DISPENSER_SLOTS[v.dispenserIndex];

      if (v.state === 'approaching') {
        const wp = v.waypoints[0];
        if (!wp) {
          v.state = 'waiting';
          continue;
        }
        // Queue check along the Z-axis driving lane
        const ahead = this.vehicles.find(
          (other) =>
            other.id !== v.id &&
            other.dispenserIndex === v.dispenserIndex &&
            (other.state === 'waiting' || other.state === 'fueling' || other.state === 'queuing') &&
            Math.abs(other.rig.group.position.x - v.rig.group.position.x) < 2.2 &&
            v.rig.group.position.z > other.rig.group.position.z - 0.5 &&
            v.rig.group.position.z - other.rig.group.position.z < (other.rig.length + v.rig.length) * 0.65 + 2.2,
        );
        if (ahead) {
          v.state = 'queuing';
          continue;
        }
        this.moveVehicleToward(v, wp, simDt);
        if (v.rig.group.position.distanceTo(wp) < 0.45) {
          v.waypoints.shift();
          if (v.waypoints.length === 0) {
            v.state = 'waiting';
            v.rig.group.rotation.y = Math.PI;
          }
        }
      } else if (v.state === 'queuing') {
        v.rig.updateAnimation(0, simDt, this.clockElapsed, 0);
        v.patience -= simDt * 0.85;
        const ahead = this.vehicles.find(
          (other) =>
            other.id !== v.id &&
            other.dispenserIndex === v.dispenserIndex &&
            (other.state === 'waiting' || other.state === 'fueling') &&
            Math.abs(other.rig.group.position.x - v.rig.group.position.x) < 2.2,
        );
        if (!ahead) {
          v.state = 'approaching';
          if (v.waypoints.length === 0) {
            v.waypoints.push(new THREE.Vector3(disp.stopX, SLAB_Y, disp.stopZ));
          }
        }
        if (v.patience <= 0) {
          this.vehicleLeaveAngry(v);
        }
      } else if (v.state === 'waiting') {
        v.rig.updateAnimation(0, simDt, this.clockElapsed, 0);
        dispBusy[v.dispenserIndex] = v;
        v.patience -= simDt * 1.0;

        // Check empty stock warning
        if (this.state.tanks[v.fuelType].stock <= 0.5 && !v.hasWarnedEmpty) {
          v.hasWarnedEmpty = true;
          this.triggerTankEmptyAlert(v.fuelType);
          v.patience = Math.min(v.patience, 6);
        }
        if (v.patience <= 0) {
          this.vehicleLeaveAngry(v);
        }
      } else if (v.state === 'fueling') {
        v.rig.updateAnimation(0, simDt, this.clockElapsed, 0);
        dispBusy[v.dispenserIndex] = v;
        const tank = this.state.tanks[v.fuelType];
        const pumpRate = (v.isPlayerServing ? 11.5 : 8.5) * speedBoost; // liters per sim second
        const addLiters = Math.min(pumpRate * simDt, v.litersTarget - v.litersDone, tank.stock);

        if (addLiters <= 0.001 && tank.stock <= 0.1) {
          this.triggerTankEmptyAlert(v.fuelType);
          this.finishFueling(v, true);
        } else {
          v.litersDone += addLiters;
          tank.stock = Math.max(0, tank.stock - addLiters);
          this.checkTankThreshold(v.fuelType);
          if (v.isPlayerServing) this.audio.playPumpTick();
          if (v.litersDone >= v.litersTarget - 0.05) {
            this.finishFueling(v, false);
          }
        }

        // Update animated fuel hose
        v.rig.group.updateMatrixWorld();
        _v3.copy(v.rig.fuelCapLocal).applyMatrix4(v.rig.group.matrixWorld);
        this.dispensers[v.dispenserIndex].setHoseTarget(_v3, v.fuelType);
      } else if (v.state === 'leaving' || v.state === 'angry_leaving') {
        const wp = v.waypoints[0];
        if (!wp) {
          this.scene.remove(v.rig.group);
          this.vehicles.splice(i, 1);
          continue;
        }
        this.moveVehicleToward(v, wp, simDt * 1.15);
        if (v.rig.group.position.distanceTo(wp) < 0.7) {
          v.waypoints.shift();
        }
      }
    }

    // Update dispenser live screens & beacons
    for (let i = 0; i < this.dispensers.length; i++) {
      const rig = this.dispensers[i];
      if (i === 0 && !this.state.dispenserRepaired) {
        const flash = Math.floor(this.clockElapsed * 4.5) % 2 === 0;
        rig.setHoseTarget(null, 'pertalight');
        rig.beaconMat.color.setHex(flash ? 0xef4444 : 0xf97316);
        rig.beaconMat.emissive.setHex(flash ? 0xef4444 : 0x7c2d12);
        rig.display.update('pertalight', 0, 0, this.state.sellPrices.pertalight, 'RUSAK');
        continue;
      }
      const v = dispBusy[i];
      if (!v) {
        rig.setHoseTarget(null, 'pertalight');
        rig.beaconMat.color.setHex(0x22c55e);
        rig.beaconMat.emissive.setHex(0x22c55e);
        rig.display.update('pertalight', 0, 0, this.state.sellPrices.pertalight, 'SIAP');
      } else if (v.state === 'waiting') {
        const urgent = v.patience < v.maxPatience * 0.35;
        rig.setHoseTarget(null, v.fuelType);
        rig.beaconMat.color.setHex(urgent ? 0xef4444 : 0xf59e0b);
        rig.beaconMat.emissive.setHex(urgent ? 0xef4444 : 0xf59e0b);
        rig.display.update(v.fuelType, 0, 0, this.state.sellPrices[v.fuelType], 'ANTRI');
      } else if (v.state === 'fueling') {
        rig.beaconMat.color.setHex(0x3b82f6);
        rig.beaconMat.emissive.setHex(0x3b82f6);
        rig.display.update(
          v.fuelType,
          v.litersDone,
          v.litersDone * this.state.sellPrices[v.fuelType],
          this.state.sellPrices[v.fuelType],
          'ISI...',
        );
      }
    }

    this.syncTankGauges();
  }

  private moveVehicleToward(v: CustomerVehicle, target: THREE.Vector3, dt: number): void {
    const pos = v.rig.group.position;
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return;
    const step = Math.min(dist, v.speed * dt);
    pos.x += (dx / dist) * step;
    pos.z += (dz / dist) * step;
    const yaw = Math.atan2(dx, dz);
    let diff = yaw - v.rig.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    v.rig.group.rotation.y += diff * Math.min(1, dt * 6.5);
    v.rig.updateAnimation(step / Math.max(0.001, dt), dt, this.clockElapsed, diff);
  }

  private finishFueling(v: CustomerVehicle, partialEmpty: boolean): void {
    const liters = Math.max(0, v.litersDone);
    const total = Math.round(liters * this.state.sellPrices[v.fuelType]);
    if (total > 0) {
      this.state.cash += total;
      this.state.totalRevenue += total;
      this.state.totalLitersSold += liters;
      this.state.totalCustomersServed += 1;
      this.state.todayStats.fuelRevenue += total;
      this.state.todayStats.litersSold += liters;
      this.state.todayStats.customersServed += 1;
      if (v.paymentMethod === 'QRIS') {
        this.state.todayStats.qrisCount += 1;
        this.audio.playQrisChime();
      } else {
        this.state.todayStats.cashCount += 1;
        this.audio.playCashRegister();
      }
      this.state.reputation = Math.min(5.0, this.state.reputation + (partialEmpty ? -0.04 : 0.06));
      this.pushCallout(
        v.rig.group.position,
        `+${formatRupiah(total)}`,
        v.paymentMethod === 'QRIS' ? 'qris' : 'cash',
        `${v.paymentMethod} · ${liters.toFixed(1)} L ${FUEL_SPECS[v.fuelType].shortLabel}`,
      );
      this.checkLevelUp();
    }

    if (this.playerPumpingVehicleId === v.id) {
      this.playerPumpingVehicleId = null;
    }
    v.isPlayerServing = false;
    v.servedByEmployeeId = null;
    v.state = 'leaving';
    v.waypoints = [
      new THREE.Vector3(v.rig.group.position.x, SLAB_Y, 2.2),
      new THREE.Vector3(3.2, 0.05, 2.2),
      new THREE.Vector3(3.2, 0.05, -72),
    ];
    this.dispensers[v.dispenserIndex].setHoseTarget(null, v.fuelType);
    this.emitSnapshot();
  }

  private vehicleLeaveAngry(v: CustomerVehicle): void {
    this.state.totalCustomersLost += 1;
    this.state.todayStats.customersLost += 1;
    this.state.reputation = Math.max(1.0, this.state.reputation - 0.14);
    v.state = 'angry_leaving';
    v.waypoints = [
      new THREE.Vector3(v.rig.group.position.x, SLAB_Y, 2.2),
      new THREE.Vector3(3.2, 0.05, 2.2),
      new THREE.Vector3(3.2, 0.05, -72),
    ];
    const reason = this.state.tanks[v.fuelType].stock <= 0.5 ? 'BBM Habis!' : 'Antre Kelamaan!';
    this.pushCallout(v.rig.group.position, reason, 'warn', v.label);
    this.pushToast(`${v.label} pergi tanpa mengisi (${reason})`, 'warning');
  }

  private checkTankThreshold(fuel: FuelType): void {
    const tank = this.state.tanks[fuel];
    const ratio = tank.stock / Math.max(1, tank.capacity);
    if (ratio <= 0.2 && !tank.lowWarned && tank.stock > 0.5) {
      tank.lowWarned = true;
      this.audio.playWarning();
      this.pushToast(
        `Peringatan: Stok ${FUEL_SPECS[fuel].label} tinggal ${Math.round(ratio * 100)}%!`,
        'warning',
        'Segera pesan truk BBM di Komputer Manajemen.',
      );
    } else if (ratio > 0.25) {
      tank.lowWarned = false;
      tank.emptyWarned = false;
    }
  }

  private triggerTankEmptyAlert(fuel: FuelType): void {
    const tank = this.state.tanks[fuel];
    if (!tank.emptyWarned) {
      tank.emptyWarned = true;
      this.audio.playWarning();
      this.pushToast(
        `STOK ${FUEL_SPECS[fuel].label.toUpperCase()} HABIS!`,
        'error',
        'Pelanggan tidak bisa mengisi sampai truk BBM tiba.',
      );
    }
  }

  private checkLevelUp(): void {
    const current = this.state.level;
    for (let i = SPBU_LEVELS.length - 1; i >= current; i--) {
      const def = SPBU_LEVELS[i];
      if (
        this.state.totalRevenue >= def.minRevenue &&
        this.state.totalCustomersServed >= def.minCustomers &&
        this.state.reputation >= def.minReputation
      ) {
        if (def.level > this.state.level) {
          this.state.level = def.level;
          this.audio.playUpgradeSuccess();
          this.pushToast(`NAIK TRUST! Trust Lv.${def.level} (${def.name})`, 'success', def.description);
        }
        break;
      }
    }
  }

  private updateEmployees(simDt: number): void {
    for (const actor of this.employeeActors) {
      if (actor.role === 'petugas_pompa') {
        if (actor.targetDispenser === -1) {
          const waiting = this.vehicles.find(
            (v) =>
              v.state === 'waiting' &&
              !v.servedByEmployeeId &&
              this.state.tanks[v.fuelType].stock > 0.5,
          );
          if (waiting) {
            waiting.servedByEmployeeId = actor.id;
            actor.targetDispenser = waiting.dispenserIndex;
            const d = DISPENSER_SLOTS[waiting.dispenserIndex];
            actor.targetPos.set((d.x + d.stopX) * 0.5, SLAB_Y, d.z);
          } else {
            actor.wanderTimer -= simDt;
            if (actor.wanderTimer <= 0) {
              actor.wanderTimer = 4 + Math.random() * 4;
              actor.targetPos.set(14.5 + Math.random() * 3.2, SLAB_Y, 10.5 + Math.random() * 14.5);
            }
          }
        } else {
          const targetV = this.vehicles.find((v) => v.servedByEmployeeId === actor.id);
          if (!targetV || targetV.state === 'leaving' || targetV.state === 'angry_leaving') {
            actor.targetDispenser = -1;
          } else if (actor.rig.group.position.distanceTo(actor.targetPos) < 1.35 && targetV.state === 'waiting') {
            targetV.state = 'fueling';
            targetV.isPlayerServing = false;
            this.audio.playNozzleStart();
          }
        }
      } else {
        actor.wanderTimer -= simDt;
        if (actor.wanderTimer <= 0) {
          actor.wanderTimer = 4.5 + Math.random() * 4;
          if (actor.role === 'kasir') {
            actor.targetPos.set(27.0, SLAB_Y, 24.5 + Math.random() * 2.5);
          } else if (actor.role === 'satpam') {
            actor.targetPos.set(12.0 + Math.random() * 2.5, SLAB_Y, 8.0 + Math.random() * 22.0);
          } else {
            actor.targetPos.set(13.0 + Math.random() * 11.0, SLAB_Y, 6.0 + Math.random() * 22.0);
          }
        }
      }

      const pos = actor.rig.group.position;
      const dx = actor.targetPos.x - pos.x;
      const dz = actor.targetPos.z - pos.z;
      const dist = Math.hypot(dx, dz);
      const speed = dist > 0.25 ? 4.4 : 0;
      const isFuelingNow =
        actor.role === 'petugas_pompa' &&
        this.vehicles.some((v) => v.servedByEmployeeId === actor.id && v.state === 'fueling');
      if (dist > 0.25) {
        const step = Math.min(dist, speed * simDt);
        pos.x += (dx / dist) * step;
        pos.z += (dz / dist) * step;
        pos.y = SLAB_Y;
        actor.rig.group.rotation.y = Math.atan2(dx, dz);
        actor.rig.setAnimState?.('walk', simDt);
      } else if (isFuelingNow) {
        actor.rig.setAnimState?.('fuel', simDt);
      } else {
        actor.waveTimer -= simDt;
        if (actor.waveTimer <= 0) {
          actor.waveTimer = 5.5 + Math.random() * 6;
          actor.rig.setAnimState?.('wave', simDt);
        } else if (actor.waveTimer < 3.5) {
          actor.rig.setAnimState?.('idle', simDt);
        }
      }
      actor.rig.updateWalk(speed, this.clockElapsed, simDt);
    }
  }

  private updateOrdersAndTanker(simDt: number): void {
    // Check pending orders ready to dispatch tanker truck
    if (!this.tankerActor) {
      const dueOrder = this.state.activeOrders.find(
        (o) => o.status === 'perjalanan' && this.totalGameMinutesElapsed >= o.etaGameMin,
      );
      if (dueOrder) {
        dueOrder.status = 'datang';
        const rig = createVehicleModel('tanker');
        rig.group.position.set(3.2, 0.05, 62);
        rig.group.rotation.y = Math.PI;
        rig.group.add(this.makeShadowDisc(7.4));
        this.scene.add(rig.group);

        const hoseGeo = new THREE.BufferGeometry();
        hoseGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
        const hoseLine = new THREE.Line(
          hoseGeo,
          new THREE.LineBasicMaterial({ color: FUEL_SPECS[dueOrder.fuelType].hex, linewidth: 2 }),
        );
        hoseLine.visible = false;
        hoseLine.frustumCulled = false;
        this.scene.add(hoseLine);

        this.tankerActor = {
          orderId: dueOrder.id,
          fuelType: dueOrder.fuelType,
          liters: dueOrder.liters,
          rig,
          hoseLine,
          state: 'entering',
          unloadProgress: 0,
          honked: false,
        };
        this.audio.playTruckHorn();
        this.pushToast(
          `Truk Tangki ${FUEL_SPECS[dueOrder.fuelType].label} TIBA!`,
          'success',
          'Sedang menuju area tangki bawah tanah untuk bongkar muat.',
        );
      }
    }

    if (!this.tankerActor) return;
    const t = this.tankerActor;
    const order = this.state.activeOrders.find((o) => o.id === t.orderId);
    const unloadStop = new THREE.Vector3(17.2, SLAB_Y, 1.4);

    if (t.state === 'entering') {
      const target = t.rig.group.position.z > 8 ? new THREE.Vector3(3.2, 0.05, 2.2) : unloadStop;
      const dx = target.x - t.rig.group.position.x;
      const dz = target.z - t.rig.group.position.z;
      const dist = Math.hypot(dx, dz);
      const step = Math.min(dist, 6.2 * simDt);
      if (dist > 0.1) {
        t.rig.group.position.x += (dx / dist) * step;
        t.rig.group.position.z += (dz / dist) * step;
        t.rig.group.rotation.y = Math.atan2(dx, dz);
        t.rig.updateAnimation(6.2, simDt, this.clockElapsed, 0);
      }
      if (t.rig.group.position.distanceTo(unloadStop) < 0.7) {
        t.state = 'unloading';
        t.rig.group.rotation.y = Math.PI / 2;
        if (order) order.status = 'bongkar';
      }
    } else if (t.state === 'unloading') {
      t.rig.updateAnimation(0, simDt, this.clockElapsed, 0);
      t.unloadProgress = Math.min(1, t.unloadProgress + simDt * 0.16);
      if (order) order.unloadProgress = t.unloadProgress;

      // Animated thick fuel hose from tanker valve to underground tank fill hatch
      t.hoseLine.visible = true;
      t.rig.group.updateMatrixWorld();
      _v1.copy(t.rig.fuelCapLocal).applyMatrix4(t.rig.group.matrixWorld);
      _v2.copy(TANK_POS).add(this.tankRig.fillAnchor);
      const attr = t.hoseLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 12; i++) {
        const u = i / 11;
        const x = THREE.MathUtils.lerp(_v1.x, _v2.x, u);
        const z = THREE.MathUtils.lerp(_v1.z, _v2.z, u);
        const y = Math.max(0.28, THREE.MathUtils.lerp(_v1.y, _v2.y, u) - Math.sin(u * Math.PI) * 0.55);
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;

      // Gradually fill underground tank during unloading
      const tank = this.state.tanks[t.fuelType];
      const fillRate = t.liters * 0.16 * simDt;
      tank.stock = Math.min(tank.capacity, tank.stock + fillRate);
      if (tank.stock / tank.capacity > 0.25) {
        tank.lowWarned = false;
        tank.emptyWarned = false;
      }
      this.syncTankGauges();

      if (t.unloadProgress >= 1) {
        t.hoseLine.visible = false;
        t.state = 'leaving';
        this.state.ordersCompleted += 1;
        this.state.activeOrders = this.state.activeOrders.filter((o) => o.id !== t.orderId);
        this.audio.playUpgradeSuccess();
        this.pushCallout(
          TANK_POS,
          `+${formatLiter(t.liters)}`,
          'fuel',
          `${FUEL_SPECS[t.fuelType].label} terisi penuh`,
        );
        this.pushToast(
          `Bongkar BBM selesai: +${formatLiter(t.liters)} ${FUEL_SPECS[t.fuelType].label}`,
          'success',
        );
        this.saveNow();
      }
    } else if (t.state === 'leaving') {
      const target = t.rig.group.position.x > 4.2 ? new THREE.Vector3(3.2, 0.05, 1.4) : new THREE.Vector3(3.2, 0.05, -75);
      const dx = target.x - t.rig.group.position.x;
      const dz = target.z - t.rig.group.position.z;
      const dist = Math.hypot(dx, dz);
      const step = Math.min(dist, 7.8 * simDt);
      if (dist > 0.1) {
        t.rig.group.position.x += (dx / dist) * step;
        t.rig.group.position.z += (dz / dist) * step;
        t.rig.group.rotation.y = Math.atan2(dx, dz);
        t.rig.updateAnimation(7.8, simDt, this.clockElapsed, 0);
      }
      if (t.rig.group.position.z < -68) {
        this.scene.remove(t.rig.group);
        this.scene.remove(t.hoseLine);
        this.tankerActor = null;
      }
    }
  }

  private updateInteractivePrompt(): void {
    let best: ActivePrompt | null = null;
    let bestDist = Infinity;

    // 0a. If holding a cardboard box, show throw-into-bin prompt near the trash bin
    if (this.holdingBoxId !== null) {
      const binDist = Math.hypot(this.playerPos.x - TRASH_BIN_POS.x, this.playerPos.z - TRASH_BIN_POS.z);
      if (binDist < 4.6) {
        this.activePrompt = {
          id: 'trash-bin',
          kind: 'trash_bin',
          label: 'Tempat Sampah SPBU',
          sublabel: `Buang kotak kardus (${this.state.cleanedBoxIds.length}/${CLEANUP_BOX_POSITIONS.length} bersih)`,
          actionText: 'Buang (E)',
        };
        return;
      }
    } else {
      // 0b. Nearby scattered cardboard boxes to pick up
      for (const box of this.trashBoxes) {
        if (!box.group.visible) continue;
        const dist = Math.hypot(this.playerPos.x - box.group.position.x, this.playerPos.z - box.group.position.z);
        if (dist < 3.4 && dist < bestDist) {
          bestDist = dist;
          best = {
            id: `box-${box.id}`,
            kind: 'trash_box',
            label: 'Kotak Kardus Bekas',
            sublabel: 'Ambil lalu buang ke Tempat Sampah hijau',
            actionText: 'Ambil (E)',
            dispenserIndex: box.id,
          };
        }
      }
    }

    // 0c. Broken Dispenser #1 free repair prompt
    if (!this.state.dispenserRepaired) {
      const d0 = DISPENSER_SLOTS[0];
      const repairDist = Math.hypot(this.playerPos.x - d0.stopX, this.playerPos.z - d0.stopZ);
      if (repairDist < 5.6 && repairDist < bestDist) {
        bestDist = repairDist;
        best = {
          id: 'repair-disp-0',
          kind: 'repair_dispenser',
          label: 'Dispenser #1 (Rusak)',
          sublabel: this.isRepairing
            ? `Sedang memperbaiki mesin... ${Math.round(this.repairProgress * 100)}%`
            : 'Mesin berasap & error · Perbaikan GRATIS',
          actionText: this.isRepairing ? `${Math.round(this.repairProgress * 100)}%` : 'Perbaiki (E)',
          progress: this.isRepairing ? this.repairProgress : 0,
        };
      }
    }

    // 1. Check nearby waiting/fueling dispensers
    for (let i = 0; i < this.state.dispenserCount; i++) {
      if (i === 0 && !this.state.dispenserRepaired) continue;
      const d = DISPENSER_SLOTS[i];
      const v = this.vehicles.find(
        (c) => c.dispenserIndex === i && (c.state === 'waiting' || c.state === 'fueling'),
      );
      if (!v) continue;
      const dist = Math.hypot(this.playerPos.x - d.stopX, this.playerPos.z - d.stopZ);
      if (dist < 5.4 && dist < bestDist) {
        bestDist = dist;
        const empty = this.state.tanks[v.fuelType].stock <= 0.5;
        best = {
          id: `disp-${i}`,
          kind: 'dispenser',
          label: `Dispenser #${i + 1} · ${v.label}`,
          sublabel: empty
            ? `Stok ${FUEL_SPECS[v.fuelType].label} HABIS!`
            : `${FUEL_SPECS[v.fuelType].label} · ${v.litersTarget} L · ${v.paymentMethod}`,
          actionText:
            v.state === 'fueling'
              ? `Mengisi ${v.litersDone.toFixed(1)}/${v.litersTarget} L`
              : empty
              ? 'Stok Habis'
              : 'Isi BBM (E)',
          fuelType: v.fuelType,
          dispenserIndex: i,
          progress: v.state === 'fueling' ? v.litersDone / Math.max(1, v.litersTarget) : 0,
        };
      }
    }

    // 2. Check TOILET • KANTOR doorway computer terminal
    const officeDist = Math.hypot(this.playerPos.x - OFFICE_POS.x, this.playerPos.z - OFFICE_POS.z);
    if (officeDist < 4.8 && officeDist < bestDist) {
      bestDist = officeDist;
      best = {
        id: 'office-pc',
        kind: 'office',
        label: 'Komputer Manajemen SPBU',
        sublabel: 'Cek stok tangki, harga BBM, pesan truk, & upgrade',
        actionText: 'Buka Komputer (E)',
      };
    }

    // 3. Check underground tank area
    const tankDist = Math.hypot(this.playerPos.x - TANK_POS.x, this.playerPos.z - TANK_POS.z);
    if (tankDist < 5.2 && tankDist < bestDist) {
      bestDist = tankDist;
      best = {
        id: 'tank-pad',
        kind: 'tank',
        label: 'Tangki BBM Bawah Tanah',
        sublabel: `PL ${Math.round(this.state.tanks.pertalight.stock)}L · PX ${Math.round(this.state.tanks.pertamaxx.stock)}L · DX ${Math.round(this.state.tanks.dex.stock)}L`,
        actionText: 'Pesan Truk BBM (E)',
      };
    }

    // 4. Check JB MART storefront (available on Tier 3 Pom Bensin Besar)
    if (this.state.pomTier >= 3) {
      const alfDist = Math.hypot(this.playerPos.x - ALFAMINO_POS.x, this.playerPos.z - ALFAMINO_POS.z);
      if (alfDist < 4.8 && alfDist < bestDist) {
        const active = this.state.upgrades.includes('alfamino');
        best = {
          id: 'alfamino-kasir',
          kind: 'alfamino',
          label: active ? 'JB MART · Buka 24 Jam' : 'Minimarket JB MART',
          sublabel: active
            ? 'Minimarket aktif & menyumbang pendapatan harian'
            : 'Aktifkan upgrade minimarket agar menghasilkan pendapatan harian!',
          actionText: active ? 'Kelola SPBU (E)' : 'Aktifkan / Upgrade (E)',
        };
      }
    }

    this.activePrompt = best;
  }

  private updateToastsAndCallouts(dt: number): void {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].age += dt;
      if (this.toasts[i].age >= 4.2) this.toasts.splice(i, 1);
    }
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.age += dt;
      c.worldPos.y += dt * 0.85;
      if (c.age >= c.maxAge) this.callouts.splice(i, 1);
    }
  }

  private projectCallouts(): FloatingCallout[] {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const out: FloatingCallout[] = [];
    for (const c of this.callouts) {
      _proj.copy(c.worldPos).project(this.camera);
      if (_proj.z > 1 || _proj.z < -1) continue;
      out.push({
        id: c.id,
        text: c.text,
        subtext: c.subtext,
        x: (_proj.x * 0.5 + 0.5) * w,
        y: (-_proj.y * 0.5 + 0.5) * h,
        tone: c.tone,
        opacity: Math.max(0, 1 - c.age / c.maxAge),
      });
    }
    return out;
  }

  private emitSnapshot(): void {
    const levelDef = SPBU_LEVELS.find((l) => l.level === this.state.level) || SPBU_LEVELS[0];
    const lowFuelAlerts: FuelType[] = [];
    const emptyFuelAlerts: FuelType[] = [];
    for (const f of FUEL_ORDER) {
      const t = this.state.tanks[f];
      if (t.stock <= 0.5) emptyFuelAlerts.push(f);
      else if (t.stock / Math.max(1, t.capacity) <= 0.2) lowFuelAlerts.push(f);
    }

    const activePump = this.playerPumpingVehicleId
      ? this.vehicles.find((v) => v.id === this.playerPumpingVehicleId && v.state === 'fueling')
      : undefined;

    const snap: HudSnapshot = {
      phase: this.phase,
      cash: this.state.cash,
      reputation: this.state.reputation,
      level: this.state.level,
      levelName: levelDef.name,
      pomTier: this.state.pomTier,
      dayNumber: this.state.dayNumber,
      dayName: getDayMarket(this.state.dayNumber).dayName,
      timeText: formatClock(this.state.timeMinutes),
      timePeriod: this.getTimePeriod(this.state.timeMinutes),
      weather: this.state.weather,
      timeSpeed: this.state.timeSpeed,
      cameraMode: this.state.cameraMode,
      muted: this.state.muted,
      tanks: {
        pertalight: { ...this.state.tanks.pertalight },
        pertamaxx: { ...this.state.tanks.pertamaxx },
        dex: { ...this.state.tanks.dex },
      },
      sellPrices: { ...this.state.sellPrices },
      buyPrices: { ...this.state.buyPrices },
      marketPrices: { ...this.state.marketPrices },
      priceStrategy: this.state.priceStrategy,
      priceHistory: [...this.state.priceHistory],
      activeOrders: this.state.activeOrders.map((o) => ({
        ...o,
        etaGameMin: Math.max(0, Math.round(o.etaGameMin - this.totalGameMinutesElapsed)),
      })),
      upgrades: [...this.state.upgrades],
      employees: this.state.employees.map((e) => ({ ...e })),
      todayStats: { ...this.state.todayStats },
      totalRevenue: this.state.totalRevenue,
      totalExpenses: this.state.totalExpenses,
      totalCustomersServed: this.state.totalCustomersServed,
      totalCustomersLost: this.state.totalCustomersLost,
      totalLitersSold: this.state.totalLitersSold,
      ordersCompleted: this.state.ordersCompleted,
      claimedMissions: [...this.state.claimedMissions],
      dispenserCount: this.state.dispenserCount,
      vehicleStatus: {
        waitingCount: this.vehicles.filter((v) => v.state === 'waiting').length,
        fuelingCount: this.vehicles.filter((v) => v.state === 'fueling').length,
        queueCount: this.vehicles.filter((v) => v.state === 'queuing' || v.state === 'approaching').length,
        truckActive: Boolean(this.tankerActor),
        truckStateLabel: this.tankerActor
          ? this.tankerActor.state === 'entering'
            ? 'Truk BBM Masuk'
            : this.tankerActor.state === 'unloading'
            ? `Bongkar BBM ${Math.round(this.tankerActor.unloadProgress * 100)}%`
            : 'Truk BBM Keluar'
          : null,
      },
      activePrompt: this.activePrompt,
      lowFuelAlerts,
      emptyFuelAlerts,
      isPlayerPumping: Boolean(activePump),
      pumpingInfo: activePump
        ? {
            fuelType: activePump.fuelType,
            litersDone: activePump.litersDone,
            litersTarget: activePump.litersTarget,
            totalRupiah: activePump.litersDone * this.state.sellPrices[activePump.fuelType],
            vehicleLabel: activePump.label,
          }
        : null,
      toasts: this.toasts.map(({ id, text, tone, subtext }) => ({ id, text, tone, subtext })),
      callouts: this.projectCallouts(),
      nightReport: this.nightReportOpen ? this.state.lastNightReport : null,
      onboardingDone: this.state.onboardingDone,
      cleanedBoxCount: this.state.cleanedBoxIds.length,
      totalBoxCount: CLEANUP_BOX_POSITIONS.length,
      dispenserRepaired: this.state.dispenserRepaired,
      isHoldingBox: this.holdingBoxId !== null,
      repairProgress: this.repairProgress,
    };
    this.onSnapshot(snap);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('touchstart', this.handleTouchStart);
    dom.removeEventListener('touchmove', this.handleTouchMove);
    dom.removeEventListener('touchend', this.handleTouchEnd);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    this.dispensers.forEach((d) => d.display.dispose());
    this.customMap?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
