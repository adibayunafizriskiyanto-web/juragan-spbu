export type FuelType = 'pertalight' | 'pertamaxx' | 'dex';

export type PriceStrategy = 'kemurahan' | 'normal' | 'kemahalan';

export type CameraMode = 'third_person' | 'first_person';

export type WeatherType = 'cerah' | 'mendung' | 'hujan' | 'badai';

export type TimePeriod = 'Pagi' | 'Siang' | 'Sore' | 'Malam' | 'Dini Hari';

export type PaymentMethod = 'Tunai' | 'QRIS';

export type VehicleKind =
  | 'motor'
  | 'mobil'
  | 'taksi'
  | 'truk'
  | 'bus'
  | 'polisi'
  | 'ambulans'
  | 'keluarga';

export type EmployeeRole =
  | 'petugas_pompa'
  | 'kasir'
  | 'kebersihan'
  | 'satpam'
  | 'manajer';

export type UpgradeId =
  | 'pom_biasa'
  | 'pom_besar'
  | 'dispenser_2'
  | 'dispenser_4'
  | 'dispenser_6'
  | 'dispenser_8'
  | 'tank_1'
  | 'tank_2'
  | 'kanopi_besar'
  | 'lampu_led'
  | 'toilet'
  | 'alfamino'
  | 'musala'
  | 'cuci_mobil'
  | 'area_parkir'
  | 'papan_harga';

export type PomTier = 1 | 2 | 3;

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface FuelSpec {
  id: FuelType;
  label: string;
  shortLabel: string;
  color: string;
  hex: number;
  initialCapacity: number;
  initialStock: number;
  priceOffset: number;
  description: string;
}

export interface FuelTankState {
  stock: number;
  capacity: number;
  lowWarned: boolean;
  emptyWarned: boolean;
}

export interface DailyMarketDay {
  dayIndex: number; // 0 = Senin .. 6 = Minggu
  dayName: string;
  buyPriceBase: number;
  marketPriceBase: number;
}

export interface PriceHistoryEntry {
  dayNumber: number;
  dayName: string;
  buyPrice: number;
  marketPrice: number;
}

export interface DeliveryOrder {
  id: string;
  fuelType: FuelType;
  liters: number;
  totalCost: number;
  orderedAtGameMin: number;
  etaGameMin: number; // arrives when elapsed game min >= etaGameMin
  status: 'perjalanan' | 'datang' | 'bongkar' | 'selesai';
  unloadProgress: number; // 0..1
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  description: string;
  cost: number;
  requiredLevel: number;
  category: 'Operasional' | 'Fasilitas' | 'Penampilan';
  requiresUpgrade?: UpgradeId;
}

export interface EmployeeRoleDef {
  role: EmployeeRole;
  name: string;
  dailySalary: number;
  hireCost: number;
  description: string;
  maxCount: number;
  vestColor: number;
  requiredLevel: number;
}

export interface EmployeeInstance {
  id: string;
  role: EmployeeRole;
  name: string;
  onShift: boolean;
  dailySalary: number;
}

export interface SpbuLevelDef {
  level: number;
  name: string;
  dispensers: number;
  minRevenue: number;
  minCustomers: number;
  minReputation: number;
  description: string;
}

export interface DailyStats {
  fuelRevenue: number;
  alfaminoRevenue: number;
  carWashRevenue: number;
  fuelCost: number;
  salaryCost: number;
  upgradeCost: number;
  litersSold: number;
  customersServed: number;
  customersLost: number;
  qrisCount: number;
  cashCount: number;
}

export interface NightReportData {
  dayNumber: number;
  dayName: string;
  stats: DailyStats;
  netProfit: number;
  balanceAfter: number;
  reputation: number;
  nextDayName: string;
  nextBuyPrice: number;
  nextMarketPrice: number;
}

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  target: number;
  reward: number;
}

export interface SaveState {
  version: number;
  cash: number;
  totalRevenue: number;
  totalExpenses: number;
  totalLitersSold: number;
  totalCustomersServed: number;
  totalCustomersLost: number;
  reputation: number; // 1.0 .. 5.0
  level: number; // Trust Level 1 .. 8
  pomTier: PomTier; // 1 = Pom Mini (Motor), 2 = Pom Biasa (Motor+Mobil), 3 = Pom Besar (Motor+Mobil+Truk)
  dayNumber: number; // starts at 1 (Senin)
  timeMinutes: number; // 0..1439 (starts at 06:30 = 390)
  weather: WeatherType;
  tanks: Record<FuelType, FuelTankState>;
  priceStrategy: PriceStrategy;
  sellPrices: Record<FuelType, number>;
  buyPrices: Record<FuelType, number>;
  marketPrices: Record<FuelType, number>;
  priceHistory: PriceHistoryEntry[];
  activeOrders: DeliveryOrder[];
  upgrades: UpgradeId[];
  employees: EmployeeInstance[];
  todayStats: DailyStats;
  lastNightReport: NightReportData | null;
  claimedMissions: string[];
  ordersCompleted: number;
  dispenserCount: number;
  muted: boolean;
  cameraMode: CameraMode;
  timeSpeed: 1 | 2 | 5;
  onboardingDone: boolean;
  cleanedBoxIds: number[];
  dispenserRepaired: boolean;
}

export interface ActivePrompt {
  id: string;
  kind: 'dispenser' | 'office' | 'tank' | 'alfamino' | 'truck' | 'trash_box' | 'trash_bin' | 'repair_dispenser';
  label: string;
  sublabel: string;
  actionText: string;
  fuelType?: FuelType;
  dispenserIndex?: number;
  progress?: number; // 0..1 if actively pumping
}

export interface FloatingToast {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  subtext?: string;
}

export interface FloatingCallout {
  id: number;
  text: string;
  subtext?: string;
  x: number; // screen px
  y: number;
  tone: 'cash' | 'qris' | 'warn' | 'fuel';
  opacity: number;
}

export interface VehicleStatusSummary {
  waitingCount: number;
  fuelingCount: number;
  queueCount: number;
  truckActive: boolean;
  truckStateLabel: string | null;
}

export interface HudSnapshot {
  phase: GamePhase;
  cash: number;
  reputation: number;
  level: number;
  levelName: string;
  pomTier: PomTier;
  dayNumber: number;
  dayName: string;
  timeText: string;
  timePeriod: TimePeriod;
  weather: WeatherType;
  timeSpeed: 1 | 2 | 5;
  cameraMode: CameraMode;
  muted: boolean;
  tanks: Record<FuelType, FuelTankState>;
  sellPrices: Record<FuelType, number>;
  buyPrices: Record<FuelType, number>;
  marketPrices: Record<FuelType, number>;
  priceStrategy: PriceStrategy;
  priceHistory: PriceHistoryEntry[];
  activeOrders: DeliveryOrder[];
  upgrades: UpgradeId[];
  employees: EmployeeInstance[];
  todayStats: DailyStats;
  totalRevenue: number;
  totalExpenses: number;
  totalCustomersServed: number;
  totalCustomersLost: number;
  totalLitersSold: number;
  ordersCompleted: number;
  claimedMissions: string[];
  dispenserCount: number;
  vehicleStatus: VehicleStatusSummary;
  activePrompt: ActivePrompt | null;
  lowFuelAlerts: FuelType[];
  emptyFuelAlerts: FuelType[];
  isPlayerPumping: boolean;
  pumpingInfo: {
    fuelType: FuelType;
    litersDone: number;
    litersTarget: number;
    totalRupiah: number;
    vehicleLabel: string;
  } | null;
  toasts: FloatingToast[];
  callouts: FloatingCallout[];
  nightReport: NightReportData | null;
  onboardingDone: boolean;
  cleanedBoxCount: number;
  totalBoxCount: number;
  dispenserRepaired: boolean;
  isHoldingBox: boolean;
  repairProgress: number;
}
