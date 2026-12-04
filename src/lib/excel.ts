import * as XLSX from 'xlsx';
import {
  DamageReport,
  PCTT_DEADLINE_DISPLAY,
  PcttFundRecord,
  ROLE_LABELS,
  STAFF_ROLES,
  StaffRole,
  SUPER_ADMIN_EMAIL,
  UserAccount,
  formatDateVi,
} from '../types';

const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export interface ParsedUserRow {
  rowNumber: number;
  email: string;
  fullName: string;
  role: StaffRole | string;
  unit: string;
  isActive: boolean;
  status: 'VALID' | 'SKIPPED_SUPER_ADMIN' | 'INVALID';
  reason: string;
}

export function downloadUserImportTemplate(): void {
  const templateRows = [
    {
      email: 'lanhdao.chauhung@gmail.com',
      fullName: 'Nguyễn Văn Minh',
      role: 'ADMIN_LANH_DAO',
      unit: 'UBND Xã Châu Hưng',
      isActive: true,
    },
    {
      email: 'kinhte.chauhung@gmail.com',
      fullName: 'Trần Thị Bích Ngọc',
      role: 'PHONG_KINH_TE',
      unit: 'Phòng Kinh tế & Nông nghiệp',
      isActive: true,
    },
    {
      email: 'truongap.hunghoa@gmail.com',
      fullName: 'Lê Văn Tám',
      role: 'TRUONG_AP',
      unit: 'Ấp Hưng Hòa',
      isActive: true,
    },
    {
      email: 'capnuoc.longdinh@gmail.com',
      fullName: 'Phạm Quốc Hùng',
      role: 'DON_VI_CAP_NUOC',
      unit: 'Nhà máy nước Long Định',
      isActive: true,
    },
    {
      email: 'ketoanquy.chauhung@gmail.com',
      fullName: 'Võ Thị Thu Trang',
      role: 'KE_TOAN_QUY',
      unit: 'Ban quản lý Quỹ PCTT Xã',
      isActive: true,
    },
  ];

  const guideRows = [
    { 'Mã vai trò hợp lệ': 'ADMIN_LANH_DAO', 'Mô tả': ROLE_LABELS.ADMIN_LANH_DAO },
    { 'Mã vai trò hợp lệ': 'PHONG_KINH_TE', 'Mô tả': ROLE_LABELS.PHONG_KINH_TE },
    { 'Mã vai trò hợp lệ': 'TRUONG_AP', 'Mô tả': ROLE_LABELS.TRUONG_AP },
    { 'Mã vai trò hợp lệ': 'DON_VI_CAP_NUOC', 'Mô tả': ROLE_LABELS.DON_VI_CAP_NUOC },
    { 'Mã vai trò hợp lệ': 'KE_TOAN_QUY', 'Mô tả': ROLE_LABELS.KE_TOAN_QUY },
  ];

  const wb = XLSX.utils.book_new();
  const wsUsers = XLSX.utils.json_to_sheet(templateRows);
  wsUsers['!cols'] = [
    { wch: 32 },
    { wch: 26 },
    { wch: 20 },
    { wch: 28 },
    { wch: 12 },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 22 }, { wch: 34 }];

  XLSX.utils.book_append_sheet(wb, wsUsers, 'DanhSachTaiKhoan');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'HuongDanVaiTro');
  XLSX.writeFile(wb, 'Mau_Nhap_Nguoi_Dung_Chau_Hung.xlsx');
}

export function exportUsersToExcel(users: UserAccount[]): void {
  const rows = users.map((u, idx) => ({
    STT: idx + 1,
    Email: u.email,
    'Họ và tên': u.fullName,
    'Mã vai trò': u.role,
    'Tên vai trò': ROLE_LABELS[u.role],
    'Đơn vị / Ấp': u.unit,
    'Trạng thái': u.isActive ? 'Đang hoạt động' : 'Đã khóa',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 32 },
    { wch: 26 },
    { wch: 18 },
    { wch: 28 },
    { wch: 28 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'NguoiDung');
  XLSX.writeFile(wb, `Danh_Sach_Tai_Khoan_Chau_Hung_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function parseBooleanCell(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  const text = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (['false', '0', 'no', 'khong', 'không', 'khóa', 'khoa', 'locked'].includes(text)) {
    return false;
  }
  return true;
}

export async function parseAndValidateUserExcel(file: File): Promise<ParsedUserRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const ws = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  const seenEmails = new Set<string>();
  const results: ParsedUserRow[] = [];

  rawRows.forEach((raw, index) => {
    const rowNumber = index + 2;
    const pick = (...keys: string[]): string => {
      for (const k of keys) {
        for (const actualKey of Object.keys(raw)) {
          if (actualKey.trim().toLowerCase() === k.toLowerCase()) {
            const val = raw[actualKey];
            if (val !== undefined && val !== null && String(val).trim() !== '') {
              return String(val).trim();
            }
          }
        }
      }
      return '';
    };

    const email = pick('email', 'gmail', 'tai khoan', 'tài khoản').toLowerCase();
    const fullName = pick('fullName', 'ho va ten', 'họ và tên', 'hoten', 'ten', 'name');
    const roleRaw = pick('role', 'vai tro', 'vai trò', 'ma vai tro', 'mã vai trò').toUpperCase();
    const unit = pick('unit', 'don vi', 'đơn vị', 'đơn vị / ấp', 'ap', 'ấp');
    const isActiveRaw =
      raw.isActive ??
      raw.IsActive ??
      raw['Trạng thái'] ??
      raw['Trang thai'] ??
      raw['active'] ??
      true;
    const isActive = parseBooleanCell(isActiveRaw);

    if (!email && !fullName && !roleRaw && !unit) {
      return;
    }

    if (email === SUPER_ADMIN_EMAIL) {
      results.push({
        rowNumber,
        email,
        fullName: fullName || 'Super Admin',
        role: roleRaw || 'SUPER_ADMIN',
        unit: unit || 'UBND Xã Châu Hưng',
        isActive: true,
        status: 'SKIPPED_SUPER_ADMIN',
        reason: 'Bỏ qua: Tài khoản Super Admin cố định không thể ghi đè qua nhập Excel.',
      });
      return;
    }

    const errors: string[] = [];
    if (!email || !EMAIL_REGEX.test(email) || email.length > 128) {
      errors.push('Email không hợp lệ');
    } else if (seenEmails.has(email)) {
      errors.push('Trùng email trong tệp tải lên');
    } else {
      seenEmails.add(email);
    }

    if (!fullName || fullName.length > 120) {
      errors.push('Thiếu họ tên hoặc vượt quá 120 ký tự');
    }

    if (!STAFF_ROLES.includes(roleRaw as StaffRole)) {
      errors.push(`Vai trò không hợp lệ (${STAFF_ROLES.join(', ')})`);
    }

    if (!unit || unit.length > 120) {
      errors.push('Thiếu đơn vị / ấp');
    }

    if (errors.length > 0) {
      results.push({
        rowNumber,
        email,
        fullName,
        role: roleRaw,
        unit,
        isActive,
        status: 'INVALID',
        reason: errors.join('; '),
      });
    } else {
      results.push({
        rowNumber,
        email,
        fullName,
        role: roleRaw as StaffRole,
        unit,
        isActive,
        status: 'VALID',
        reason: 'Hợp lệ — sẵn sàng nhập',
      });
    }
  });

  return results;
}

const DAMAGE_STATUS_VI: Record<DamageReport['status'], string> = {
  CHO_THAM_DINH: 'Chờ thẩm định',
  DA_THAM_DINH: 'Đã thẩm định (Phòng KT)',
  DA_DUYET: 'Đã phê duyệt (Lãnh đạo)',
};

export function exportDamageReportsToExcel(reports: DamageReport[]): void {
  const rows: Record<string, string | number>[] = reports.map((r, idx) => ({
    STT: idx + 1,
    'Mã phiếu': r.reportCode,
    'Ngày ghi nhận': formatDateVi(r.reportDate),
    'Ấp / Địa bàn': r.hamlet,
    'Loại thiên tai': r.disasterType,
    'Lĩnh vực': r.sector,
    'Diện tích / Số lượng ảnh hưởng': r.affectedAreaOrQty,
    'Tỷ lệ thiệt hại (%)': r.damageRatePercent,
    'Ước tính thiệt hại (VNĐ)': r.estimatedLossVnd,
    'Trạng thái TT 43/2015': DAMAGE_STATUS_VI[r.status],
    'Người lập': r.createdByName,
    'Cán bộ thẩm định': r.verifiedByName || '—',
    'Lãnh đạo phê duyệt': r.approvedByName || '—',
    'Mô tả chi tiết': r.description,
  }));

  const totalLoss = reports.reduce((acc, r) => acc + r.estimatedLossVnd, 0);
  rows.push({
    STT: '',
    'Mã phiếu': 'TỔNG CỘNG',
    'Ngày ghi nhận': '',
    'Ấp / Địa bàn': `${reports.length} hồ sơ`,
    'Loại thiên tai': '',
    'Lĩnh vực': '',
    'Diện tích / Số lượng ảnh hưởng': '',
    'Tỷ lệ thiệt hại (%)': '',
    'Ước tính thiệt hại (VNĐ)': totalLoss,
    'Trạng thái TT 43/2015': '',
    'Người lập': '',
    'Cán bộ thẩm định': '',
    'Lãnh đạo phê duyệt': '',
    'Mô tả chi tiết': '',
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 15 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 26 },
    { wch: 18 },
    { wch: 22 },
    { wch: 24 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'ThietHai_TT43_2015');
  XLSX.writeFile(wb, `Bao_Cao_Thiet_Hai_TT43_Chau_Hung_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportPcttFundToExcel(records: PcttFundRecord[]): void {
  const rows: Record<string, string | number>[] = records.map((r, idx) => ({
    STT: idx + 1,
    'Mã số thuế (MST)': r.taxCode,
    'Tên đơn vị / Người nộp': r.taxpayerName,
    'Nhóm đối tượng': r.taxpayerType,
    'Địa chỉ / Ấp': r.hamletOrAddress,
    'Năm tài chính': r.fiscalYear,
    'Hạn nộp': PCTT_DEADLINE_DISPLAY,
    'Số phải nộp (VNĐ)': r.amountDueVnd,
    'Số đã nộp (VNĐ)': r.amountPaidVnd,
    'Trạng thái': r.status,
    'Số biên lai': r.receiptNumber || '—',
    'Ngày nộp': r.paidDate ? formatDateVi(r.paidDate) : '—',
    'Ghi chú': r.note || '',
  }));

  const totalDue = records.reduce((s, r) => s + r.amountDueVnd, 0);
  const totalPaid = records.reduce((s, r) => s + r.amountPaidVnd, 0);
  rows.push({
    STT: '',
    'Mã số thuế (MST)': 'TỔNG CỘNG',
    'Tên đơn vị / Người nộp': `${records.length} đối tượng`,
    'Nhóm đối tượng': '',
    'Địa chỉ / Ấp': '',
    'Năm tài chính': 2026,
    'Hạn nộp': PCTT_DEADLINE_DISPLAY,
    'Số phải nộp (VNĐ)': totalDue,
    'Số đã nộp (VNĐ)': totalPaid,
    'Trạng thái': '',
    'Số biên lai': '',
    'Ngày nộp': '',
    'Ghi chú': '',
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 18 },
    { wch: 34 },
    { wch: 20 },
    { wch: 24 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 20 },
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Quy_PCTT_2026');
  XLSX.writeFile(wb, `Theo_Doi_Quy_PCTT_Chau_Hung_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
