import {
  DailyMarketDay,
  DailyStats,
  EmployeeRoleDef,
  FuelSpec,
  FuelType,
  MissionDef,
  PriceStrategy,
  SaveState,
  SpbuLevelDef,
  UpgradeDef,
  WeatherType,
} from './types';

export const SAVE_STORAGE_KEY = 'juragan_spbu_save_v1';

export const FUEL_SPECS: Record<FuelType, FuelSpec> = {
  pertalight: {
    id: 'pertalight',
    label: 'Pertalight',
    shortLabel: 'PL',
    color: '#16a34a',
    hex: 0x16a34a,
    initialCapacity: 5000,
    initialStock: 5000,
    priceOffset: 0,
    description: 'BBM harian favorit pengendara motor & mobil keluarga.',
  },
  pertamaxx: {
    id: 'pertamaxx',
    label: 'Pertamaxx',
    shortLabel: 'PX',
    color: '#2563eb',
    hex: 0x2563eb,
    initialCapacity: 3000,
    initialStock: 3000,
    priceOffset: 2400,
    description: 'Oktan tinggi pilihan mobil pribadi, taksi, & polisi.',
  },
  dex: {
    id: 'dex',
    label: 'Pertamino Dex',
    shortLabel: 'DX',
    color: '#ca8a04',
    hex: 0xca8a04,
    initialCapacity: 2000,
    initialStock: 2000,
    priceOffset: 3200,
    description: 'Solar berkualitas tinggi untuk truk, bus, & ambulans.',
  },
};

export const FUEL_ORDER: FuelType[] = ['pertalight', 'pertamaxx', 'dex'];

export const DAILY_MARKET_SCHEDULE: DailyMarketDay[] = [
  { dayIndex: 0, dayName: 'Senin', buyPriceBase: 10000, marketPriceBase: 11000 },
  { dayIndex: 1, dayName: 'Selasa', buyPriceBase: 10500, marketPriceBase: 11500 },
  { dayIndex: 2, dayName: 'Rabu', buyPriceBase: 9800, marketPriceBase: 10800 },
  { dayIndex: 3, dayName: 'Kamis', buyPriceBase: 11000, marketPriceBase: 12000 },
  { dayIndex: 4, dayName: 'Jumat', buyPriceBase: 10200, marketPriceBase: 11200 },
  { dayIndex: 5, dayName: 'Sabtu', buyPriceBase: 10800, marketPriceBase: 11900 },
  { dayIndex: 6, dayName: 'Minggu', buyPriceBase: 10400, marketPriceBase: 11500 },
];

export const STRATEGY_MULTIPLIERS: Record<
  PriceStrategy,
  { label: string; delta: number; trafficFactor: number; desc: string }
> = {
  kemurahan: {
    label: 'Kemurahan',
    delta: -500,
    trafficFactor: 1.45,
    desc: 'Antrean ramai, untung tipis per liter.',
  },
  normal: {
    label: 'Normal',
    delta: 0,
    trafficFactor: 1.0,
    desc: 'Pelanggan stabil, margin seimbang.',
  },
  kemahalan: {
    label: 'Kemahalan',
    delta: 800,
    trafficFactor: 0.62,
    desc: 'Pelanggan berkurang, untung besar per liter.',
  },
};

export const POM_TIER_INFO: Record<
  1 | 2 | 3,
  { name: string; buyers: string; trustReq: number; minDispensers: number; upgradeId?: 'pom_biasa' | 'pom_besar' }
> = {
  1: {
    name: 'Pom Mini',
    buyers: 'Motor',
    trustReq: 1,
    minDispensers: 1,
  },
  2: {
    name: 'Pom Bensin Biasa',
    buyers: 'Motor & Mobil',
    trustReq: 3,
    minDispensers: 2,
    upgradeId: 'pom_biasa',
  },
  3: {
    name: 'Pom Bensin Besar',
    buyers: 'Motor, Mobil & Truk',
    trustReq: 8,
    minDispensers: 4,
    upgradeId: 'pom_besar',
  },
};

export const SPBU_LEVELS: SpbuLevelDef[] = [
  {
    level: 1,
    name: 'Trust Pemula',
    dispensers: 1,
    minRevenue: 0,
    minCustomers: 0,
    minReputation: 1.0,
    description: 'Pom Mini aktif (pembeli Motor). Layani pelanggan untuk naik ke Trust Lv. 3.',
  },
  {
    level: 2,
    name: 'Trust Dikenal',
    dispensers: 1,
    minRevenue: 150000,
    minCustomers: 3,
    minReputation: 2.0,
    description: 'Warga sekitar mulai percaya! Membuka fasilitas Toilet Bersih & Kanopi.',
  },
  {
    level: 3,
    name: 'Trust Dipercaya',
    dispensers: 2,
    minRevenue: 450000,
    minCustomers: 8,
    minReputation: 2.5,
    description: 'Membuka Upgrade Pom Bensin Biasa (Lv.2 — pembeli Motor & Mobil)!',
  },
  {
    level: 4,
    name: 'Trust Populer',
    dispensers: 4,
    minRevenue: 1800000,
    minCustomers: 16,
    minReputation: 3.0,
    description: 'Membuka Pulau Pompa 2, Area Parkir Luas, & Cuci Kendaraan.',
  },
  {
    level: 5,
    name: 'Trust Modern',
    dispensers: 4,
    minRevenue: 4500000,
    minCustomers: 26,
    minReputation: 3.4,
    description: 'Membuka Rekrutmen Karyawan (5 Jabatan) untuk operasional otomatis!',
  },
  {
    level: 6,
    name: 'Trust Favorit',
    dispensers: 4,
    minRevenue: 8500000,
    minCustomers: 36,
    minReputation: 3.7,
    description: 'Semakin ramai! Terus jaga pelayanan menuju Trust Lv. 8.',
  },
  {
    level: 7,
    name: 'Trust Unggulan',
    dispensers: 4,
    minRevenue: 13500000,
    minCustomers: 46,
    minReputation: 4.0,
    description: 'Satu langkah lagi membuka Pom Bensin Besar (Lv.3 — pembeli Truk & Bus)!',
  },
  {
    level: 8,
    name: 'Trust Juragan',
    dispensers: 8,
    minRevenue: 18000000,
    minCustomers: 56,
    minReputation: 4.2,
    description: 'Membuka Upgrade Pom Bensin Besar (Lv.3 — Motor, Mobil & Truk) & semua fasilitas!',
  },
];

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    id: 'pom_biasa',
    name: 'Pom Bensin Biasa (Tier 2)',
    description: 'Bangunan 2 pulau pompa Pertalit & Pertamaks. Membuka pembeli Motor & Mobil!',
    cost: 1500000,
    requiredLevel: 3,
    category: 'Operasional',
  },
  {
    id: 'pom_besar',
    name: 'Pom Bensin Besar (Tier 3)',
    description: 'SPBU 4 pulau (Pertalit, Pertamaks, Solar, Turbo) + JB Mart 2 lantai. Membuka pembeli Truk & Bus!',
    cost: 8500000,
    requiredLevel: 8,
    requiresUpgrade: 'pom_biasa',
    category: 'Operasional',
  },
  {
    id: 'toilet',
    name: 'Toilet Bersih',
    description: 'Fasilitas ringan: menambah kesabaran pelanggan & reputasi SPBU.',
    cost: 1200000,
    requiredLevel: 2,
    category: 'Fasilitas',
  },
  {
    id: 'kanopi_besar',
    name: 'Kanopi Besar Pertamino',
    description: 'Memperluas atap kanopi agar kendaraan terlindung dari hujan & panas.',
    cost: 2800000,
    requiredLevel: 2,
    category: 'Penampilan',
  },
  {
    id: 'lampu_led',
    name: 'Lampu LED Cerah',
    description: 'Penerangan malam lebih terang & menarik pelanggan malam.',
    cost: 1600000,
    requiredLevel: 3,
    category: 'Penampilan',
  },
  {
    id: 'papan_harga',
    name: 'Papan Harga Digital',
    description: 'Totem LED pinggir jalan menampilkan harga BBM live & tarik trafik +12%.',
    cost: 2200000,
    requiredLevel: 3,
    category: 'Penampilan',
  },
  {
    id: 'dispenser_2',
    name: 'Dispenser Tambahan #2',
    description: 'Melayani 2 kendaraan bersamaan di pulau pompa utama.',
    cost: 3000000,
    requiredLevel: 3,
    category: 'Operasional',
  },
  {
    id: 'tank_1',
    name: 'Tangki Penyimpanan Tahap 2',
    description: 'Kapasitas +5.000L Pertalight, +3.000L Pertamaxx, +2.000L Dex.',
    cost: 4000000,
    requiredLevel: 3,
    category: 'Operasional',
  },
  {
    id: 'area_parkir',
    name: 'Area Parkir Luas',
    description: 'Menampung lebih banyak antrean kendaraan di samping SPBU.',
    cost: 4800000,
    requiredLevel: 4,
    category: 'Operasional',
  },
  {
    id: 'cuci_mobil',
    name: 'Tempat Cuci Kendaraan',
    description: 'Pendapatan tambahan setiap hari dari layanan cuci steam.',
    cost: 6200000,
    requiredLevel: 4,
    category: 'Fasilitas',
  },
  {
    id: 'dispenser_4',
    name: 'Pulau Pompa 2 (4 Dispenser)',
    description: 'Tambah 2 unit dispenser baru untuk antrean lebih cepat.',
    cost: 7200000,
    requiredLevel: 4,
    requiresUpgrade: 'dispenser_2',
    category: 'Operasional',
  },
  {
    id: 'musala',
    name: 'Musala Nyaman',
    description: 'Fasilitas umum yang meningkatkan reputasi & loyalitas pelanggan.',
    cost: 4500000,
    requiredLevel: 8,
    category: 'Fasilitas',
  },
  {
    id: 'alfamino',
    name: 'Minimarket JB Mart',
    description: 'Aktifkan operasional minimarket untuk pendapatan tambahan harian.',
    cost: 7500000,
    requiredLevel: 8,
    category: 'Fasilitas',
  },
  {
    id: 'tank_2',
    name: 'Tangki Penyimpanan Tahap 3',
    description: 'Kapasitas +8.000L Pertalight, +5.000L Pertamaxx, +4.000L Dex.',
    cost: 9800000,
    requiredLevel: 8,
    requiresUpgrade: 'tank_1',
    category: 'Operasional',
  },
  {
    id: 'dispenser_6',
    name: 'Pulau Pompa 3 (6 Dispenser)',
    description: 'Ekspansi menjadi 6 dispenser berkapasitas tinggi.',
    cost: 12000000,
    requiredLevel: 8,
    requiresUpgrade: 'dispenser_4',
    category: 'Operasional',
  },
  {
    id: 'dispenser_8',
    name: 'Pulau Pompa 4 (8 Dispenser)',
    description: 'Kapasitas maksimal SPBU Besar dengan 8 dispenser.',
    cost: 16500000,
    requiredLevel: 8,
    requiresUpgrade: 'dispenser_6',
    category: 'Operasional',
  },
];

export const EMPLOYEE_ROLES: EmployeeRoleDef[] = [
  {
    role: 'petugas_pompa',
    name: 'Petugas Pompa',
    dailySalary: 180000,
    hireCost: 500000,
    description: 'Otomatis mengisi BBM kendaraan yang mengantre di dispenser.',
    maxCount: 4,
    vestColor: 0xdc2626,
    requiredLevel: 5,
  },
  {
    role: 'kasir',
    name: 'Kasir',
    dailySalary: 160000,
    hireCost: 450000,
    description: 'Mempercepat pembayaran Tunai & QRIS (+25% kecepatan transaksi).',
    maxCount: 2,
    vestColor: 0x2563eb,
    requiredLevel: 5,
  },
  {
    role: 'kebersihan',
    name: 'Petugas Kebersihan',
    dailySalary: 130000,
    hireCost: 350000,
    description: 'Menjaga SPBU bersih & meningkatkan kesabaran + reputasi.',
    maxCount: 2,
    vestColor: 0xea580c,
    requiredLevel: 5,
  },
  {
    role: 'satpam',
    name: 'Satpam',
    dailySalary: 170000,
    hireCost: 500000,
    description: 'Mengatur lalu lintas antrean & menjaga keamanan malam hari.',
    maxCount: 2,
    vestColor: 0x1e3a8a,
    requiredLevel: 5,
  },
  {
    role: 'manajer',
    name: 'Manajer SPBU',
    dailySalary: 320000,
    hireCost: 1200000,
    description: 'Meningkatkan efisiensi seluruh staf & pendapatan Alfamino.',
    maxCount: 1,
    vestColor: 0xf8fafc,
    requiredLevel: 5,
  },
];

export const INDONESIAN_NAMES = [
  'Budi Santoso',
  'Rina Wulandari',
  'Agus Pratama',
  'Siti Rahma',
  'Dedi Kurniawan',
  'Dewi Lestari',
  'Eko Wijaya',
  'Putri Handayani',
  'Rizky Hidayat',
  'Yuni Kartika',
  'Hendra Saputra',
  'Tanti Kusuma',
];

export const MISSIONS: MissionDef[] = [
  {
    id: 'first_customer',
    title: 'Pelanggan Pertama',
    description: 'Layani pelanggan pertama di SPBU Mini milikmu.',
    target: 1,
    reward: 250000,
  },
  {
    id: 'serve_10',
    title: 'SPBU Mulai Ramai',
    description: 'Layani total 10 kendaraan.',
    target: 10,
    reward: 1200000,
  },
  {
    id: 'order_truck',
    title: 'Pesan Truk BBM Pertama',
    description: 'Selesaikan 1 pengiriman truk tangki BBM.',
    target: 1,
    reward: 1500000,
  },
  {
    id: 'hire_staff',
    title: 'Rekrut Karyawan Pertama',
    description: 'Capai SPBU Level 5 lalu rekrut minimal 1 karyawan.',
    target: 1,
    reward: 750000,
  },
  {
    id: 'open_alfamino',
    title: 'Buka Minimarket Alfamino',
    description: 'Bangun Minimarket Alfamino untuk pendapatan tambahan.',
    target: 1,
    reward: 3000000,
  },
  {
    id: 'reach_level_5',
    title: 'Juragan Level 5',
    description: 'Capai SPBU Modern Level 5 untuk membuka rekrutmen karyawan.',
    target: 5,
    reward: 10000000,
  },
];

export function emptyDailyStats(): DailyStats {
  return {
    fuelRevenue: 0,
    alfaminoRevenue: 0,
    carWashRevenue: 0,
    fuelCost: 0,
    salaryCost: 0,
    upgradeCost: 0,
    litersSold: 0,
    customersServed: 0,
    customersLost: 0,
    qrisCount: 0,
    cashCount: 0,
  };
}

export function getDayMarket(dayNumber: number): DailyMarketDay {
  const idx = ((dayNumber - 1) % 7 + 7) % 7;
  return DAILY_MARKET_SCHEDULE[idx];
}

export function getPricesForDay(dayNumber: number): {
  buyPrices: Record<FuelType, number>;
  marketPrices: Record<FuelType, number>;
} {
  const day = getDayMarket(dayNumber);
  return {
    buyPrices: {
      pertalight: day.buyPriceBase + FUEL_SPECS.pertalight.priceOffset,
      pertamaxx: day.buyPriceBase + FUEL_SPECS.pertamaxx.priceOffset,
      dex: day.buyPriceBase + FUEL_SPECS.dex.priceOffset,
    },
    marketPrices: {
      pertalight: day.marketPriceBase + FUEL_SPECS.pertalight.priceOffset,
      pertamaxx: day.marketPriceBase + FUEL_SPECS.pertamaxx.priceOffset,
      dex: day.marketPriceBase + FUEL_SPECS.dex.priceOffset,
    },
  };
}

export function formatRupiah(value: number): string {
  const abs = Math.round(Math.abs(value));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return value < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatRupiahShort(value: number): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}Rp${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000_000) return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace('.', ',')}jt`;
  if (abs >= 1_000) return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  return `${sign}Rp${Math.round(abs)}`;
}

export function formatLiter(value: number): string {
  return `${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} L`;
}

export function formatClock(timeMinutes: number): string {
  const clamped = ((Math.floor(timeMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
}

export function createInitialSaveState(): SaveState {
  const day1 = getPricesForDay(1);
  const day0 = getDayMarket(0);
  const seedHistory = [
    {
      dayNumber: 0,
      dayName: day0.dayName,
      buyPrice: day0.buyPriceBase,
      marketPrice: day0.marketPriceBase,
    },
    {
      dayNumber: 1,
      dayName: getDayMarket(1).dayName,
      buyPrice: day1.buyPrices.pertalight,
      marketPrice: day1.marketPrices.pertalight,
    },
  ];
  return {
    version: 1,
    cash: 750000, // Modal awal kecil Rp750rb — pemain mulai dari bersih-bersih & perbaiki dispenser dulu
    totalRevenue: 0,
    totalExpenses: 0,
    totalLitersSold: 0,
    totalCustomersServed: 0,
    totalCustomersLost: 0,
    reputation: 3.0,
    level: 1,
    pomTier: 1,
    dayNumber: 1,
    timeMinutes: 7 * 60 + 15, // 07.15 pagi cerah
    weather: 'cerah' as WeatherType,
    tanks: {
      pertalight: { stock: 4200, capacity: 5000, lowWarned: false, emptyWarned: false },
      pertamaxx: { stock: 2600, capacity: 3000, lowWarned: false, emptyWarned: false },
      dex: { stock: 1650, capacity: 2000, lowWarned: false, emptyWarned: false },
    },
    priceStrategy: 'normal',
    sellPrices: { ...day1.marketPrices },
    buyPrices: { ...day1.buyPrices },
    marketPrices: { ...day1.marketPrices },
    priceHistory: seedHistory,
    activeOrders: [],
    upgrades: [],
    employees: [],
    todayStats: emptyDailyStats(),
    lastNightReport: null,
    claimedMissions: [],
    ordersCompleted: 0,
    dispenserCount: 1,
    muted: false,
    cameraMode: 'first_person',
    timeSpeed: 1,
    onboardingDone: false,
    cleanedBoxIds: [],
    dispenserRepaired: false,
  };
}

export function loadSaveState(): SaveState | null {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveState;
    if (!parsed || parsed.version !== 1 || !parsed.tanks) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function persistSaveState(state: SaveState): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function clearSaveState(): void {
  try {
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // ignore
  }
}
