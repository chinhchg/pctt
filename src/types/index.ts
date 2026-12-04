import type { Timestamp } from 'firebase/firestore';

export const SUPER_ADMIN_EMAIL = 'huynhthanhchinhchauhung@gmail.com';
export const COMMUNE_CODE = 'CHAU_HUNG' as const;
export const PCTT_DEADLINE_ISO = '2026-11-30';
export const PCTT_DEADLINE_DISPLAY = '30/11/2026';

export type StaffRole =
  | 'ADMIN_LANH_DAO'
  | 'PHONG_KINH_TE'
  | 'TRUONG_AP'
  | 'DON_VI_CAP_NUOC'
  | 'KE_TOAN_QUY';

export type AppRole = 'SUPER_ADMIN' | StaffRole;

export const STAFF_ROLES: StaffRole[] = [
  'ADMIN_LANH_DAO',
  'PHONG_KINH_TE',
  'TRUONG_AP',
  'DON_VI_CAP_NUOC',
  'KE_TOAN_QUY',
];

export const ROLE_LABELS: Record<AppRole, string> = {
  SUPER_ADMIN: 'Quản trị tối cao (Super Admin)',
  ADMIN_LANH_DAO: 'Lãnh đạo UBND Xã',
  PHONG_KINH_TE: 'Phòng Kinh tế & Nông nghiệp',
  TRUONG_AP: 'Trưởng ấp',
  DON_VI_CAP_NUOC: 'Đơn vị cấp nước',
  KE_TOAN_QUY: 'Kế toán Quỹ PCTT',
};

export interface Hamlet {
  id: string;
  name: string;
  code: string;
  note: string;
  communeCode: typeof COMMUNE_CODE;
  updatedByEmail: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const WATER_PLANTS = {
  LONG_DINH: {
    name: 'Nhà máy nước Long Định',
    capacityM3Day: 2880,
    capacityDisplay: '2.880 m³/ngày',
  },
  THOI_LAI: {
    name: 'Nhà máy nước Thới Lai',
    capacityM3Day: 9460,
    capacityDisplay: '9.460 m³/ngày',
  },
} as const;

export const IRRIGATION_BASELINE = {
  totalSluices: 55,
  totalCanals: 76,
  totalCanalLengthMeters: 104639,
  totalEmbankmentKm: 8.5,
} as const;

export interface ScenarioPreset {
  level: 1 | 2 | 3;
  code: string;
  title: string;
  boundary4PermilleKm: number;
  boundary1PermilleKm: number;
  severityLabel: string;
  description: string;
  recommendedActions: string[];
}

export const SCENARIO_PRESETS: Record<1 | 2 | 3, ScenarioPreset> = {
  1: {
    level: 1,
    code: 'KB1',
    title: 'Kịch bản 1 — Xâm nhập mặn trung bình nhiều năm',
    boundary4PermilleKm: 44.8,
    boundary1PermilleKm: 56.3,
    severityLabel: 'Cấp độ theo dõi',
    description:
      'Ranh mặn 4‰ trên sông Cửa Đại xâm nhập sâu 44,8 km; ranh mặn 1‰ sâu 56,3 km. Chủ động kiểm tra độ mặn trước khi mở cống lấy ngọt.',
    recommendedActions: [
      'Đo độ mặn 2 lần/ngày tại các cống đầu mối trước khi vận hành.',
      'Thông báo lịch lấy nước ngọt cho các ấp vùng cây ăn trái.',
      'Rà soát độ kín các nắp cống ven sông Cửa Đại.',
    ],
  },
  2: {
    level: 2,
    code: 'KB2',
    title: 'Kịch bản 2 — Xâm nhập mặn sâu, ảnh hưởng trực tiếp',
    boundary4PermilleKm: 52.0,
    boundary1PermilleKm: 64.0,
    severityLabel: 'Cấp độ cảnh báo cao',
    description:
      'Ranh mặn 4‰ trên sông Cửa Đại sâu 52,0 km; ranh mặn 1‰ sâu 64,0 km. Nguy cơ ảnh hưởng trực tiếp nguồn nước thô Nhà máy nước Long Định và Thới Lai.',
    recommendedActions: [
      'Đóng kín toàn bộ 55 cống ngăn mặn khi độ mặn ngoài sông vượt 1,0‰.',
      'Phối hợp Trạm cấp nước Long Định (2.880 m³/ngày) & Thới Lai (9.460 m³/ngày) trữ ngọt hồ chứa.',
      'Phát tin cảnh báo hàng ngày qua nhóm Zalo Ban chỉ huy PCTT và Trưởng ấp.',
    ],
  },
  3: {
    level: 3,
    code: 'KB3',
    title: 'Kịch bản 3 — Xâm nhập mặn cực đoan, khẩn cấp',
    boundary4PermilleKm: 86.0,
    boundary1PermilleKm: 97.0,
    severityLabel: 'Cấp độ khẩn cấp',
    description:
      'Ranh mặn 4‰ trên sông Cửa Đại tiến sâu 86,0 km; ranh mặn 1‰ sâu 97,0 km. Mặn bao trùm diện rộng, đe dọa nghiêm trọng sinh hoạt và sản xuất nông nghiệp.',
    recommendedActions: [
      'Kích hoạt trực ban PCTT 24/24 giờ tại UBND Xã Châu Hưng.',
      'Vận hành phương án cấp nước lưu động / bồn trữ ngọt công cộng cho các khu vực mặn > 2,0‰.',
      'Dừng xuống giống vụ mới, tập trung bảo vệ vườn cây ăn trái trọng điểm và tổng hợp thiệt hại TT 43/2015.',
    ],
  },
};

export interface UserAccount {
  id: string; // lowercase email
  email: string;
  fullName: string;
  role: StaffRole;
  unit: string;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuthProfile {
  uid: string;
  email: string;
  fullName: string;
  role: AppRole;
  unit: string;
  isSuperAdmin: boolean;
  photoURL?: string | null;
}

export interface ActiveScenarioDoc {
  scenarioLevel: 1 | 2 | 3;
  title: string;
  boundary4PermilleKm: number;
  boundary1PermilleKm: number;
  note: string;
  updatedByEmail: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export type WaterPlantImpact = 'NONE' | 'LONG_DINH' | 'THOI_LAI' | 'BOTH';
export type TideState = 'TRIEU_CUONG' | 'TRIEU_RONG' | 'BINH_THUONG';

export interface SalinityLog {
  id: string;
  measuredDate: string; // YYYY-MM-DD
  measuredTime: string; // HH:mm
  stationName: string;
  salinityPermille: number;
  waterPlantImpact: WaterPlantImpact;
  tideState: TideState;
  note: string;
  communeCode: typeof COMMUNE_CODE;
  recordedByEmail: string;
  recordedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type IrrigationCategory = 'CONG' | 'KENH_RACH' | 'DE_BAO';
export type IrrigationStatus =
  | 'HOAT_DONG_TOT'
  | 'DANG_DONG_NGAN_MAN'
  | 'CAN_DUY_TU'
  | 'HU_HONG';

export interface IrrigationWork {
  id: string;
  code: string;
  name: string;
  category: IrrigationCategory;
  hamlet: string;
  lengthMeters: number;
  status: IrrigationStatus;
  gateStatus: string;
  lastInspectedDate: string;
  note: string;
  communeCode: typeof COMMUNE_CODE;
  updatedByEmail: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AgriSector = 'Trồng trọt' | 'Chăn nuôi' | 'Thủy sản';
export type AdvisoryUrgency = 'THONG_THUONG' | 'CANH_BAO' | 'KHAN_CAP';

export interface AgriAdvisory {
  id: string;
  title: string;
  sector: AgriSector;
  urgency: AdvisoryUrgency;
  content: string;
  targetHamlets: string;
  effectiveDate: string;
  communeCode: typeof COMMUNE_CODE;
  authorEmail: string;
  authorName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type DisasterType =
  | 'Xâm nhập mặn'
  | 'Hạn hán'
  | 'Giông lốc'
  | 'Sạt lở bờ sông'
  | 'Triều cường';

export type DamageSector =
  | 'Trồng trọt'
  | 'Chăn nuôi'
  | 'Thủy sản'
  | 'Thủy lợi & Hạ tầng';

export type DamageStatus = 'CHO_THAM_DINH' | 'DA_THAM_DINH' | 'DA_DUYET';

export interface DamageReport {
  id: string;
  reportCode: string;
  reportDate: string;
  hamlet: string;
  disasterType: DisasterType;
  sector: DamageSector;
  affectedAreaOrQty: string;
  damageRatePercent: number;
  estimatedLossVnd: number;
  description: string;
  status: DamageStatus;
  createdByEmail: string;
  createdByName: string;
  verifiedByEmail: string;
  verifiedByName: string;
  verificationNote: string;
  approvedByEmail: string;
  approvedByName: string;
  approvalNote: string;
  communeCode: typeof COMMUNE_CODE;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type TaxpayerType = 'Doanh nghiệp' | 'Hộ kinh doanh' | 'Cán bộ / Công chức';
export type PcttStatus =
  | 'Đã nộp'
  | 'Chưa nộp'
  | 'Tạm ngừng/Giải thể'
  | 'Chuyển địa bàn';

export interface PcttFundRecord {
  id: string;
  taxCode: string;
  taxpayerName: string;
  taxpayerType: TaxpayerType;
  hamletOrAddress: string;
  amountDueVnd: number;
  amountPaidVnd: number;
  status: PcttStatus;
  receiptNumber: string;
  paidDate: string;
  fiscalYear: number;
  deadlineDate: string;
  note: string;
  communeCode: typeof COMMUNE_CODE;
  updatedByEmail: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppTabId =
  | 'salinity'
  | 'irrigation'
  | 'damage'
  | 'pctt'
  | 'reports'
  | 'hamlets'
  | 'users';

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' ₫';
}

export function formatNumberVi(value: number, maxFractionDigits = 2): string {
  return new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

export function formatDateVi(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentTimeHHmm(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}
