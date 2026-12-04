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
  CheckCircle2,
  ClipboardCheck,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuthProfile,
  COMMUNE_CODE,
  DamageReport,
  DamageSector,
  DamageStatus,
  DisasterType,
  formatDateVi,
  formatVnd,
  todayIsoDate,
} from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import { exportDamageReportsToExcel } from '../lib/excel';

interface DamageReportsTabProps {
  profile: AuthProfile;
  hamletNames: string[];
  onOpenHamlets?: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const DISASTER_TYPES: DisasterType[] = [
  'Xâm nhập mặn',
  'Hạn hán',
  'Giông lốc',
  'Sạt lở bờ sông',
  'Triều cường',
];

const DAMAGE_SECTORS: DamageSector[] = [
  'Trồng trọt',
  'Chăn nuôi',
  'Thủy sản',
  'Thủy lợi & Hạ tầng',
];

const STATUS_META: Record<DamageStatus, { label: string; step: string; color: string }> = {
  CHO_THAM_DINH: {
    label: 'Chờ thẩm định',
    step: 'Bước 1/3',
    color: 'text-amber-700',
  },
  DA_THAM_DINH: {
    label: 'Đã thẩm định (Phòng KT)',
    step: 'Bước 2/3',
    color: 'text-sky-700',
  },
  DA_DUYET: {
    label: 'Đã phê duyệt (Lãnh đạo)',
    step: 'Bước 3/3',
    color: 'text-emerald-700',
  },
};

export function DamageReportsTab({
  profile,
  hamletNames,
  onOpenHamlets,
  onNotify,
}: DamageReportsTabProps) {
  const [reports, setReports] = useState<DamageReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | DamageStatus>('ALL');
  const [hamletFilter, setHamletFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Create/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingReport, setEditingReport] = useState<DamageReport | null>(null);
  const [reportDate, setReportDate] = useState(todayIsoDate());
  const [hamlet, setHamlet] = useState<string>(
    profile.role === 'TRUONG_AP' ? profile.unit : ''
  );
  const [disasterType, setDisasterType] = useState<DisasterType>('Xâm nhập mặn');
  const [sector, setSector] = useState<DamageSector>('Trồng trọt');
  const [affectedAreaOrQty, setAffectedAreaOrQty] = useState('');
  const [damageRatePercent, setDamageRatePercent] = useState('30');
  const [estimatedLossVnd, setEstimatedLossVnd] = useState('50000000');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Workflow Action Modal (Verify / Approve)
  const [actionModal, setActionModal] = useState<{
    report: DamageReport;
    mode: 'VERIFY' | 'APPROVE';
  } | null>(null);
  const [actionNote, setActionNote] = useState('');

  const isTruongAp = profile.role === 'TRUONG_AP';
  const canCreate =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE' ||
    isTruongAp;

  const canVerify = profile.isSuperAdmin || profile.role === 'PHONG_KINH_TE';
  const canApprove = profile.isSuperAdmin || profile.role === 'ADMIN_LANH_DAO';

  useEffect(() => {
    // Strictly mirror Firestore Security Rules list boundaries:
    // TRUONG_AP queries ONLY their own hamlet (unit); commune-wide roles query communeCode == 'CHAU_HUNG'.
    const q = isTruongAp
      ? query(
          collection(db, 'damage_reports'),
          where('hamlet', '==', profile.unit)
        )
      : query(
          collection(db, 'damage_reports'),
          where('communeCode', '==', COMMUNE_CODE)
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DamageReport, 'id'>),
          }))
          .sort((a, b) => b.reportDate.localeCompare(a.reportDate));
        setReports(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'damage_reports');
      }
    );

    return () => unsub();
  }, [isTruongAp, profile.unit]);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!isTruongAp && hamletFilter !== 'ALL' && r.hamlet !== hamletFilter) return false;
      if (!q) return true;
      return (
        r.reportCode.toLowerCase().includes(q) ||
        r.hamlet.toLowerCase().includes(q) ||
        r.disasterType.toLowerCase().includes(q) ||
        r.affectedAreaOrQty.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [reports, statusFilter, hamletFilter, isTruongAp, search]);

  const totalLossVnd = useMemo(
    () => filteredReports.reduce((sum, r) => sum + r.estimatedLossVnd, 0),
    [filteredReports]
  );

  const countPending = reports.filter((r) => r.status === 'CHO_THAM_DINH').length;
  const countVerified = reports.filter((r) => r.status === 'DA_THAM_DINH').length;
  const countApproved = reports.filter((r) => r.status === 'DA_DUYET').length;

  const filterHamletOptions = useMemo(() => {
    const set = new Set<string>(hamletNames);
    reports.forEach((r) => {
      if (r.hamlet) set.add(r.hamlet);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [hamletNames, reports]);

  const openCreateModal = () => {
    setEditingReport(null);
    setReportDate(todayIsoDate());
    setHamlet(isTruongAp ? profile.unit : hamletNames[0] || '');
    setDisasterType('Xâm nhập mặn');
    setSector('Trồng trọt');
    setAffectedAreaOrQty('');
    setDamageRatePercent('35');
    setEstimatedLossVnd('50000000');
    setDescription('');
    setModalOpen(true);
  };

  const openEditModal = (r: DamageReport) => {
    if (r.status !== 'CHO_THAM_DINH') return;
    setEditingReport(r);
    setReportDate(r.reportDate);
    setHamlet(r.hamlet);
    setDisasterType(r.disasterType);
    setSector(r.sector);
    setAffectedAreaOrQty(r.affectedAreaOrQty);
    setDamageRatePercent(String(r.damageRatePercent));
    setEstimatedLossVnd(String(r.estimatedLossVnd));
    setDescription(r.description);
    setModalOpen(true);
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(damageRatePercent);
    const loss = Number(estimatedLossVnd);
    if (Number.isNaN(rate) || rate < 0 || rate > 100) {
      onNotify('Tỷ lệ thiệt hại phải từ 0 đến 100%.', 'error');
      return;
    }
    if (Number.isNaN(loss) || loss < 0) {
      onNotify('Giá trị ước tính thiệt hại không hợp lệ.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingReport) {
        const updatePayload: Record<string, unknown> = {
          reportDate,
          disasterType,
          sector,
          affectedAreaOrQty: affectedAreaOrQty.trim().slice(0, 120),
          damageRatePercent: rate,
          estimatedLossVnd: Math.round(loss),
          description: description.trim().slice(0, 1000),
          updatedAt: serverTimestamp(),
        };
        if (!isTruongAp) {
          updatePayload.hamlet = hamlet.trim().slice(0, 100);
        }
        await updateDoc(doc(db, 'damage_reports', editingReport.id), updatePayload);
        onNotify(`Đã cập nhật hồ sơ thiệt hại ${editingReport.reportCode}.`);
      } else {
        const nextSeq = String(reports.length + 1).padStart(3, '0');
        const year = reportDate.slice(0, 4);
        const generatedCode = `TH43-${year}-${nextSeq}`;
        const newRef = doc(collection(db, 'damage_reports'));
        await setDoc(newRef, {
          reportCode: generatedCode,
          reportDate,
          hamlet: isTruongAp ? profile.unit : hamlet.trim().slice(0, 100),
          disasterType,
          sector,
          affectedAreaOrQty: affectedAreaOrQty.trim().slice(0, 120),
          damageRatePercent: rate,
          estimatedLossVnd: Math.round(loss),
          description: description.trim().slice(0, 1000),
          status: 'CHO_THAM_DINH',
          createdByEmail: profile.email,
          createdByName: profile.fullName,
          verifiedByEmail: '',
          verifiedByName: '',
          verificationNote: '',
          approvedByEmail: '',
          approvedByName: '',
          approvalNote: '',
          communeCode: COMMUNE_CODE,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify(`Đã lập hồ sơ thiệt hại ${generatedCode} (Chờ thẩm định).`);
      }
      setModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editingReport ? OperationType.UPDATE : OperationType.CREATE,
        'damage_reports'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmWorkflowStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setSaving(true);
    try {
      const ref = doc(db, 'damage_reports', actionModal.report.id);
      if (actionModal.mode === 'VERIFY') {
        await updateDoc(ref, {
          status: 'DA_THAM_DINH',
          verifiedByEmail: profile.email,
          verifiedByName: profile.fullName,
          verificationNote: actionNote.trim().slice(0, 500),
          updatedAt: serverTimestamp(),
        });
        onNotify(
          `Đã thẩm định hồ sơ ${actionModal.report.reportCode} — Chuyển Lãnh đạo phê duyệt.`
        );
      } else {
        await updateDoc(ref, {
          status: 'DA_DUYET',
          approvedByEmail: profile.email,
          approvedByName: profile.fullName,
          approvalNote: actionNote.trim().slice(0, 500),
          updatedAt: serverTimestamp(),
        });
        onNotify(`Đã phê duyệt chính thức hồ sơ ${actionModal.report.reportCode}.`);
      }
      setActionModal(null);
      setActionNote('');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `damage_reports/${actionModal.report.id}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReport = async (report: DamageReport) => {
    try {
      await deleteDoc(doc(db, 'damage_reports', report.id));
      onNotify(`Đã xóa hồ sơ ${report.reportCode}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `damage_reports/${report.id}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Thống kê Thiệt hại Thiên tai (Thông tư 43/2015)
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {isTruongAp
              ? `Phạm vi địa bàn được phân quyền: ${profile.unit}. Quy trình 3 bước: Lập hồ sơ → Phòng KT thẩm định → Lãnh đạo phê duyệt.`
              : 'Quy trình phê duyệt 3 bước: Chờ thẩm định → Phòng Kinh tế thẩm định → Lãnh đạo UBND Xã phê duyệt.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredReports.length === 0}
            onClick={() => exportDamageReportsToExcel(filteredReports)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-700" />
            Xuất Excel TT 43/2015
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Lập báo cáo thiệt hại
            </button>
          )}
        </div>
      </div>

      {/* 3-Step Workflow Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Bước 1 · Chờ thẩm định</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {countPending}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Chờ Phòng Kinh tế kiểm tra
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Bước 2 · Đã thẩm định</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-sky-700">
            {countVerified}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Trình Lãnh đạo UBND Xã duyệt
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Bước 3 · Đã phê duyệt</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {countApproved}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Đủ điều kiện tổng hợp báo cáo tỉnh
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Tổng ước tính thiệt hại (đang lọc)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatVnd(totalLossVnd)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Trên {filteredReports.length} hồ sơ hiển thị
          </div>
        </div>
      </div>

      {/* Filter & Table Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã phiếu, loại thiên tai, mô tả..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            {!isTruongAp && (
              <select
                value={hamletFilter}
                onChange={(e) => setHamletFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-700"
              >
                <option value="ALL">Tất cả ấp</option>
                {filterHamletOptions.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                ['ALL', 'Tất cả'],
                ['CHO_THAM_DINH', 'Chờ thẩm định'],
                ['DA_THAM_DINH', 'Đã thẩm định'],
                ['DA_DUYET', 'Đã duyệt'],
              ] as const
            ).map(([st, label]) => (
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
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Mã phiếu · Ngày</th>
                <th className="py-3 px-4 font-semibold">Ấp · Thiên tai</th>
                <th className="py-3 px-4 font-semibold">Mức độ ảnh hưởng</th>
                <th className="py-3 px-4 font-semibold text-right">Ước tính (VNĐ)</th>
                <th className="py-3 px-4 font-semibold">Tiến trình duyệt 3 bước</th>
                <th className="py-3 px-4 font-semibold text-right">Xử lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-sm text-slate-500">
                    Chưa có hồ sơ thiệt hại nào thuộc bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredReports.map((r) => {
                  const meta = STATUS_META[r.status];
                  const canEditThis =
                    r.status === 'CHO_THAM_DINH' &&
                    (profile.isSuperAdmin ||
                      profile.role === 'ADMIN_LANH_DAO' ||
                      profile.role === 'PHONG_KINH_TE' ||
                      (isTruongAp && r.createdByEmail === profile.email));

                  const canDeleteThis =
                    profile.isSuperAdmin ||
                    profile.role === 'ADMIN_LANH_DAO' ||
                    (r.status === 'CHO_THAM_DINH' &&
                      (profile.role === 'PHONG_KINH_TE' ||
                        (isTruongAp && r.createdByEmail === profile.email)));

                  return (
                    <tr key={r.id} className="hover:bg-slate-50 transition-colors align-top">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-bold text-slate-900">
                          {r.reportCode}
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                          {formatDateVi(r.reportDate)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-semibold text-slate-900">{r.hamlet}</div>
                        <div className="text-slate-600 mt-0.5">
                          {r.disasterType} · {r.sector}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs max-w-xs">
                        <div className="font-medium text-slate-900">
                          {r.affectedAreaOrQty}{' '}
                          <span className="font-mono text-red-700">
                            ({r.damageRatePercent}%)
                          </span>
                        </div>
                        <p className="text-slate-600 mt-0.5 line-clamp-2">{r.description}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-bold text-slate-900 whitespace-nowrap">
                        {formatVnd(r.estimatedLossVnd)}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className={`font-semibold ${meta.color}`}>
                          {meta.step} · {meta.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
                          <div>Lập: {r.createdByName}</div>
                          {r.verifiedByName && (
                            <div>
                              Thẩm định: {r.verifiedByName}
                              {r.verificationNote ? ` — "${r.verificationNote}"` : ''}
                            </div>
                          )}
                          {r.approvedByName && (
                            <div className="text-emerald-800">
                              Phê duyệt: {r.approvedByName}
                              {r.approvalNote ? ` — "${r.approvalNote}"` : ''}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {r.status === 'CHO_THAM_DINH' && canVerify && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionModal({ report: r, mode: 'VERIFY' });
                                setActionNote('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-md transition-colors cursor-pointer"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              Thẩm định
                            </button>
                          )}

                          {r.status === 'DA_THAM_DINH' && canApprove && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionModal({ report: r, mode: 'APPROVE' });
                                setActionNote('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Phê duyệt
                            </button>
                          )}

                          {canEditThis && (
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title="Chỉnh sửa hồ sơ chờ thẩm định"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}

                          {canDeleteThis && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteReport(r)}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                              title="Xóa hồ sơ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Damage Report Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingReport
                  ? `Chỉnh sửa hồ sơ ${editingReport.reportCode}`
                  : 'Lập hồ sơ thiệt hại thiên tai (TT 43/2015)'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveReport} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ngày ghi nhận
                  </label>
                  <input
                    type="date"
                    required
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Ấp / Địa bàn {!isTruongAp ? '(nhập hoặc chọn)' : ''}
                    </label>
                    {!isTruongAp && onOpenHamlets && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalOpen(false);
                          onOpenHamlets();
                        }}
                        className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        Quản lý ấp
                      </button>
                    )}
                  </div>
                  {isTruongAp ? (
                    <input
                      type="text"
                      disabled
                      value={hamlet}
                      className="w-full px-3 py-2 text-sm bg-slate-100 text-slate-600 border border-slate-300 rounded-lg"
                    />
                  ) : (
                    <>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        list="damage-hamlet-options"
                        value={hamlet}
                        onChange={(e) => setHamlet(e.target.value)}
                        placeholder="Nhập tên ấp thực tế..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                      <datalist id="damage-hamlet-options">
                        {filterHamletOptions.map((h) => (
                          <option key={h} value={h} />
                        ))}
                      </datalist>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Loại hình thiên tai
                  </label>
                  <select
                    value={disasterType}
                    onChange={(e) => setDisasterType(e.target.value as DisasterType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    {DISASTER_TYPES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Lĩnh vực bị ảnh hưởng
                  </label>
                  <select
                    value={sector}
                    onChange={(e) => setSector(e.target.value as DamageSector)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    {DAMAGE_SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Diện tích / Khối lượng thiệt hại
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={affectedAreaOrQty}
                  onChange={(e) => setAffectedAreaOrQty(e.target.value)}
                  placeholder="vd: 3,5 ha sầu riêng đang nuôi trái"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tỷ lệ thiệt hại (%)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    max="100"
                    step="1"
                    value={damageRatePercent}
                    onChange={(e) => setDamageRatePercent(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ước tính giá trị (VNĐ)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="100000"
                    value={estimatedLossVnd}
                    onChange={(e) => setEstimatedLossVnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mô tả hiện trường &amp; số hộ bị ảnh hưởng
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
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
                  {saving ? 'Đang lưu...' : 'Gửi hồ sơ chờ thẩm định'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Workflow Step 2 / Step 3 Confirmation Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {actionModal.mode === 'VERIFY'
                  ? 'Bước 2: Thẩm định hồ sơ (Phòng Kinh tế)'
                  : 'Bước 3: Phê duyệt hồ sơ (Lãnh đạo UBND Xã)'}
              </h3>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmWorkflowStep} className="p-6 space-y-4">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-mono font-bold text-slate-900">
                  {actionModal.report.reportCode} · {actionModal.report.hamlet}
                </div>
                <div className="text-slate-700">
                  {actionModal.report.disasterType} — {actionModal.report.affectedAreaOrQty} (
                  {actionModal.report.damageRatePercent}%)
                </div>
                <div className="font-mono font-semibold text-slate-900">
                  Ước tính: {formatVnd(actionModal.report.estimatedLossVnd)}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {actionModal.mode === 'VERIFY'
                    ? 'Ý kiến thẩm định thực địa'
                    : 'Ý kiến phê duyệt của Lãnh đạo'}
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder={
                    actionModal.mode === 'VERIFY'
                      ? 'Đã kiểm tra hiện trường, thống nhất số liệu theo TT 43/2015...'
                      : 'Đồng ý phê duyệt, đưa vào báo cáo tổng hợp gửi cấp trên...'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActionModal(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-4 py-2 text-sm font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer ${
                    actionModal.mode === 'VERIFY'
                      ? 'bg-sky-700 hover:bg-sky-800'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {saving
                    ? 'Đang xử lý...'
                    : actionModal.mode === 'VERIFY'
                    ? 'Xác nhận Đã thẩm định'
                    : 'Xác nhận Phê duyệt chính thức'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
