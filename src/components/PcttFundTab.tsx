import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CalendarClock,
  Download,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuthProfile,
  COMMUNE_CODE,
  PCTT_DEADLINE_DISPLAY,
  PCTT_DEADLINE_ISO,
  PcttFundRecord,
  PcttStatus,
  TaxpayerType,
  formatDateVi,
  formatVnd,
  todayIsoDate,
} from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import { exportPcttFundToExcel } from '../lib/excel';

interface PcttFundTabProps {
  profile: AuthProfile;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const PCTT_STATUSES: PcttStatus[] = [
  'Đã nộp',
  'Chưa nộp',
  'Tạm ngừng/Giải thể',
  'Chuyển địa bàn',
];

const TAXPAYER_TYPES: TaxpayerType[] = [
  'Doanh nghiệp',
  'Hộ kinh doanh',
  'Cán bộ / Công chức',
];

const STATUS_STYLE: Record<PcttStatus, string> = {
  'Đã nộp': 'text-emerald-700 font-semibold',
  'Chưa nộp': 'text-red-700 font-semibold',
  'Tạm ngừng/Giải thể': 'text-amber-700 font-medium',
  'Chuyển địa bàn': 'text-slate-600 font-medium',
};

export function PcttFundTab({ profile, onNotify }: PcttFundTabProps) {
  const [records, setRecords] = useState<PcttFundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PcttStatus>('ALL');

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PcttFundRecord | null>(null);
  const [taxCode, setTaxCode] = useState('');
  const [taxpayerName, setTaxpayerName] = useState('');
  const [taxpayerType, setTaxpayerType] = useState<TaxpayerType>('Doanh nghiệp');
  const [hamletOrAddress, setHamletOrAddress] = useState('Xã Châu Hưng, Vĩnh Long');
  const [amountDueVnd, setAmountDueVnd] = useState('5000000');
  const [amountPaidVnd, setAmountPaidVnd] = useState('0');
  const [status, setStatus] = useState<PcttStatus>('Chưa nộp');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [paidDate, setPaidDate] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Defensive guard: TRUONG_AP is strictly forbidden from Quỹ PCTT
  const isBlockedRole = profile.role === 'TRUONG_AP';

  const canWrite =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE' ||
    profile.role === 'KE_TOAN_QUY';

  const canDelete =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'KE_TOAN_QUY';

  useEffect(() => {
    if (isBlockedRole) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'pctt_fund'),
      where('communeCode', '==', COMMUNE_CODE)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PcttFundRecord, 'id'>),
          }))
          .sort((a, b) => a.taxpayerName.localeCompare(b.taxpayerName, 'vi'));
        setRecords(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'pctt_fund');
      }
    );

    return () => unsub();
  }, [isBlockedRole]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.taxCode.toLowerCase().includes(q) ||
        r.taxpayerName.toLowerCase().includes(q) ||
        r.receiptNumber.toLowerCase().includes(q) ||
        r.hamletOrAddress.toLowerCase().includes(q)
      );
    });
  }, [records, search, statusFilter]);

  const stats = useMemo(() => {
    const activeTaxpayers = records.filter(
      (r) => r.status === 'Đã nộp' || r.status === 'Chưa nộp'
    );
    const totalDue = activeTaxpayers.reduce((s, r) => s + r.amountDueVnd, 0);
    const totalPaid = records.reduce((s, r) => s + r.amountPaidVnd, 0);
    const rate = totalDue > 0 ? Math.min(100, (totalPaid / totalDue) * 100) : 0;
    const paidCount = records.filter((r) => r.status === 'Đã nộp').length;
    const unpaidCount = records.filter((r) => r.status === 'Chưa nộp').length;
    const suspendedCount = records.filter(
      (r) => r.status === 'Tạm ngừng/Giải thể' || r.status === 'Chuyển địa bàn'
    ).length;
    return { totalDue, totalPaid, rate, paidCount, unpaidCount, suspendedCount };
  }, [records]);

  const deadlineNote = useMemo(() => {
    const today = new Date();
    const deadline = new Date(`${PCTT_DEADLINE_ISO}T23:59:59`);
    const diffDays = Math.ceil(
      (deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays > 0) return `Còn ${diffDays} ngày đến hạn nộp ${PCTT_DEADLINE_DISPLAY}`;
    if (diffDays === 0) return `Hôm nay là hạn chót nộp Quỹ PCTT (${PCTT_DEADLINE_DISPLAY})`;
    return `Đã quá hạn ${Math.abs(diffDays)} ngày so với mốc ${PCTT_DEADLINE_DISPLAY}`;
  }, []);

  if (isBlockedRole) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto">
        <Lock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900">
          Phân hệ Quỹ PCTT không áp dụng cho vai trò Trưởng ấp
        </h3>
        <p className="text-sm text-slate-600 mt-1.5">
          Theo phân quyền của UBND Xã Châu Hưng, dữ liệu thu nộp Quỹ Phòng chống thiên tai chỉ hiển thị với Lãnh đạo, Phòng Kinh tế và Kế toán Quỹ.
        </p>
      </div>
    );
  }

  const openAddModal = () => {
    setEditing(null);
    setTaxCode('');
    setTaxpayerName('');
    setTaxpayerType('Doanh nghiệp');
    setHamletOrAddress('Xã Châu Hưng, Vĩnh Long');
    setAmountDueVnd('5000000');
    setAmountPaidVnd('0');
    setStatus('Chưa nộp');
    setReceiptNumber('');
    setPaidDate('');
    setNote('');
    setModalOpen(true);
  };

  const openEditModal = (rec: PcttFundRecord) => {
    setEditing(rec);
    setTaxCode(rec.taxCode);
    setTaxpayerName(rec.taxpayerName);
    setTaxpayerType(rec.taxpayerType);
    setHamletOrAddress(rec.hamletOrAddress);
    setAmountDueVnd(String(rec.amountDueVnd));
    setAmountPaidVnd(String(rec.amountPaidVnd));
    setStatus(rec.status);
    setReceiptNumber(rec.receiptNumber);
    setPaidDate(rec.paidDate);
    setNote(rec.note);
    setModalOpen(true);
  };

  const handleStatusSelect = (nextStatus: PcttStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'Đã nộp') {
      if (Number(amountPaidVnd) === 0) setAmountPaidVnd(amountDueVnd);
      if (!paidDate) setPaidDate(todayIsoDate());
    } else if (nextStatus === 'Chưa nộp') {
      setAmountPaidVnd('0');
      setPaidDate('');
      setReceiptNumber('');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const due = Number(amountDueVnd);
    const paid = Number(amountPaidVnd);
    if (Number.isNaN(due) || due < 0 || Number.isNaN(paid) || paid < 0) {
      onNotify('Số tiền phải nộp / đã nộp không hợp lệ.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        taxCode: taxCode.trim().slice(0, 30),
        taxpayerName: taxpayerName.trim().slice(0, 180),
        taxpayerType,
        hamletOrAddress: hamletOrAddress.trim().slice(0, 200),
        amountDueVnd: Math.round(due),
        amountPaidVnd: Math.round(paid),
        status,
        receiptNumber: receiptNumber.trim().slice(0, 60),
        paidDate: paidDate.trim(),
        fiscalYear: 2026,
        deadlineDate: PCTT_DEADLINE_ISO,
        note: note.trim().slice(0, 500),
        updatedByEmail: profile.email,
        updatedAt: serverTimestamp(),
      };
      if (editing) {
        await updateDoc(doc(db, 'pctt_fund', editing.id), payload);
        onNotify(`Đã cập nhật hồ sơ MST ${payload.taxCode}.`);
      } else {
        const newRef = doc(collection(db, 'pctt_fund'));
        await setDoc(newRef, {
          ...payload,
          communeCode: COMMUNE_CODE,
          createdAt: serverTimestamp(),
        });
        onNotify(`Đã thêm đối tượng nộp Quỹ PCTT (MST: ${payload.taxCode}).`);
      }
      setModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editing ? OperationType.UPDATE : OperationType.CREATE,
        'pctt_fund'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec: PcttFundRecord) => {
    try {
      await deleteDoc(doc(db, 'pctt_fund', rec.id));
      onNotify(`Đã xóa đối tượng MST ${rec.taxCode}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `pctt_fund/${rec.id}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Quản lý Thu Quỹ Phòng chống thiên tai (Quỹ PCTT 2026)
          </h2>
          <p className="text-sm text-slate-600 mt-1 flex flex-wrap items-center gap-2">
            <span>Theo dõi nghĩa vụ đóng góp của doanh nghiệp &amp; hộ kinh doanh trên địa bàn xã.</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800">
              <CalendarClock className="w-4 h-4" />
              Hạn nộp: {PCTT_DEADLINE_DISPLAY} ({deadlineNote})
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredRecords.length === 0}
            onClick={() => exportPcttFundToExcel(filteredRecords)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-700" />
            Xuất Excel Quỹ PCTT
          </button>

          {canWrite && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Thêm đối tượng nộp quỹ
            </button>
          )}
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Tổng phải thu (đang hoạt động)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatVnd(stats.totalDue)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Hạn hoàn thành {PCTT_DEADLINE_DISPLAY}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Tổng số đã thu</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700">
            {formatVnd(stats.totalPaid)}
          </div>
          <div className="text-xs text-emerald-700 font-mono tabular-nums mt-0.5">
            Đạt {stats.rate.toFixed(1)}% kế hoạch thu
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Đã nộp / Chưa nộp</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            <span className="text-emerald-700">{stats.paidCount}</span>
            {' / '}
            <span className="text-red-700">{stats.unpaidCount}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {stats.unpaidCount} đơn vị cần đôn đốc
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Tạm ngừng / Chuyển địa bàn</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {stats.suspendedCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Đối chiếu dữ liệu Chi cục Thuế
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-semibold text-slate-700">
            Tiến độ thu Quỹ PCTT năm 2026 — Xã Châu Hưng
          </span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            {stats.rate.toFixed(1)}% ({formatVnd(stats.totalPaid)} / {formatVnd(stats.totalDue)})
          </span>
        </div>
        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${Math.min(100, stats.rate)}%` }}
          />
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm MST, tên doanh nghiệp, số biên lai..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({records.length})
            </button>
            {PCTT_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Mã số thuế (MST)</th>
                <th className="py-3 px-4 font-semibold">Tên đơn vị / Người nộp</th>
                <th className="py-3 px-4 font-semibold text-right">Phải nộp</th>
                <th className="py-3 px-4 font-semibold text-right">Đã nộp</th>
                <th className="py-3 px-4 font-semibold">Trạng thái</th>
                <th className="py-3 px-4 font-semibold">Biên lai · Ngày nộp</th>
                {canWrite && (
                  <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                    Không tìm thấy đối tượng nộp quỹ phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {r.taxCode}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-semibold text-slate-900">
                        {r.taxpayerName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {r.taxpayerType} · {r.hamletOrAddress}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-800 whitespace-nowrap">
                      {formatVnd(r.amountDueVnd)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-emerald-700 whitespace-nowrap">
                      {formatVnd(r.amountPaidVnd)}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span className={STATUS_STYLE[r.status]}>{r.status}</span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {r.receiptNumber ? (
                        <div>
                          <div className="text-slate-900 font-medium">
                            {r.receiptNumber}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateVi(r.paidDate)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    {canWrite && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="Cập nhật biên lai / trạng thái"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(r)}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                              title="Xóa bản ghi"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Taxpayer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editing
                  ? 'Cập nhật hồ sơ thu Quỹ PCTT'
                  : 'Thêm đối tượng nộp Quỹ PCTT 2026'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mã số thuế (MST)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value)}
                    placeholder="1501084219"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nhóm đối tượng
                  </label>
                  <select
                    value={taxpayerType}
                    onChange={(e) => setTaxpayerType(e.target.value as TaxpayerType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    {TAXPAYER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên đơn vị / Tổ chức / Cá nhân
                </label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={taxpayerName}
                  onChange={(e) => setTaxpayerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Địa chỉ / Ấp
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={hamletOrAddress}
                  onChange={(e) => setHamletOrAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Số phải nộp (VNĐ)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="10000"
                    value={amountDueVnd}
                    onChange={(e) => setAmountDueVnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Số đã nộp (VNĐ)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="10000"
                    value={amountPaidVnd}
                    onChange={(e) => setAmountPaidVnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Trạng thái nộp
                  </label>
                  <select
                    value={status}
                    onChange={(e) => handleStatusSelect(e.target.value as PcttStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    {PCTT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Số biên lai
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={receiptNumber}
                    onChange={(e) => setReceiptNumber(e.target.value)}
                    placeholder="BL-2026/00180"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ngày nộp
                  </label>
                  <input
                    type="date"
                    value={paidDate}
                    onChange={(e) => setPaidDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ghi chú theo dõi
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Lưu thông tin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
