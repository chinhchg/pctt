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
  Megaphone,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AdvisoryUrgency,
  AgriAdvisory,
  AgriSector,
  AuthProfile,
  COMMUNE_CODE,
  IRRIGATION_BASELINE,
  IrrigationCategory,
  IrrigationStatus,
  IrrigationWork,
  formatDateVi,
  formatNumberVi,
  todayIsoDate,
} from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';

interface IrrigationAgriTabProps {
  profile: AuthProfile;
  hamletNames: string[];
  onOpenHamlets?: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const CATEGORY_LABELS: Record<IrrigationCategory, string> = {
  CONG: 'Cống thủy lợi',
  KENH_RACH: 'Kênh rạch',
  DE_BAO: 'Đê bao',
};

const WORK_STATUS_LABELS: Record<IrrigationStatus, { label: string; color: string }> = {
  HOAT_DONG_TOT: { label: 'Hoạt động tốt', color: 'text-emerald-700' },
  DANG_DONG_NGAN_MAN: { label: 'Đang đóng ngăn mặn', color: 'text-amber-700' },
  CAN_DUY_TU: { label: 'Cần duy tu / nạo vét', color: 'text-amber-800' },
  HU_HONG: { label: 'Hư hỏng / cần sửa khẩn', color: 'text-red-700' },
};

const URGENCY_LABELS: Record<AdvisoryUrgency, { label: string; color: string }> = {
  THONG_THUONG: { label: 'Thông thường', color: 'text-slate-600' },
  CANH_BAO: { label: 'Cảnh báo', color: 'text-amber-700' },
  KHAN_CAP: { label: 'Khẩn cấp', color: 'text-red-700' },
};

const AGRI_SECTORS: AgriSector[] = ['Trồng trọt', 'Chăn nuôi', 'Thủy sản'];

export function IrrigationAgriTab({
  profile,
  hamletNames,
  onOpenHamlets,
  onNotify,
}: IrrigationAgriTabProps) {
  const [subView, setSubView] = useState<'WORKS' | 'ADVISORIES'>('WORKS');
  const [works, setWorks] = useState<IrrigationWork[]>([]);
  const [advisories, setAdvisories] = useState<AgriAdvisory[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [workSearch, setWorkSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | IrrigationCategory>('ALL');
  const [sectorFilter, setSectorFilter] = useState<'ALL' | AgriSector>('ALL');

  // Work Modal
  const [workModalOpen, setWorkModalOpen] = useState(false);
  const [editingWork, setEditingWork] = useState<IrrigationWork | null>(null);
  const [wCode, setWCode] = useState('');
  const [wName, setWName] = useState('');
  const [wCategory, setWCategory] = useState<IrrigationCategory>('CONG');
  const [wHamlet, setWHamlet] = useState<string>('');
  const [wLength, setWLength] = useState('0');
  const [wStatus, setWStatus] = useState<IrrigationStatus>('HOAT_DONG_TOT');
  const [wGateStatus, setWGateStatus] = useState('Đóng kín ngăn mặn');
  const [wDate, setWDate] = useState(todayIsoDate());
  const [wNote, setWNote] = useState('');
  const [savingWork, setSavingWork] = useState(false);

  // Advisory Modal
  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [editingAdv, setEditingAdv] = useState<AgriAdvisory | null>(null);
  const [aTitle, setATitle] = useState('');
  const [aSector, setASector] = useState<AgriSector>('Trồng trọt');
  const [aUrgency, setAUrgency] = useState<AdvisoryUrgency>('CANH_BAO');
  const [aTarget, setATarget] = useState('Toàn xã Châu Hưng');
  const [aDate, setADate] = useState(todayIsoDate());
  const [aContent, setAContent] = useState('');
  const [savingAdv, setSavingAdv] = useState(false);

  const canEditWorks =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE' ||
    profile.role === 'DON_VI_CAP_NUOC';

  const canDeleteWorks =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE';

  const canManageAdvisories =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE';

  useEffect(() => {
    const worksQuery = query(
      collection(db, 'irrigation_works'),
      where('communeCode', '==', COMMUNE_CODE)
    );
    const unsubWorks = onSnapshot(
      worksQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IrrigationWork, 'id'>),
          }))
          .sort((a, b) => a.code.localeCompare(b.code, 'vi'));
        setWorks(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'irrigation_works');
      }
    );

    const advQuery = query(
      collection(db, 'agri_advisories'),
      where('communeCode', '==', COMMUNE_CODE)
    );
    const unsubAdv = onSnapshot(
      advQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AgriAdvisory, 'id'>),
          }))
          .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
        setAdvisories(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'agri_advisories');
      }
    );

    return () => {
      unsubWorks();
      unsubAdv();
    };
  }, []);

  const filteredWorks = useMemo(() => {
    const q = workSearch.trim().toLowerCase();
    return works.filter((w) => {
      if (categoryFilter !== 'ALL' && w.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        w.code.toLowerCase().includes(q) ||
        w.name.toLowerCase().includes(q) ||
        w.hamlet.toLowerCase().includes(q) ||
        w.gateStatus.toLowerCase().includes(q)
      );
    });
  }, [works, workSearch, categoryFilter]);

  const filteredAdvisories = useMemo(() => {
    return advisories.filter((a) =>
      sectorFilter === 'ALL' ? true : a.sector === sectorFilter
    );
  }, [advisories, sectorFilter]);

  const openAddWorkModal = () => {
    setEditingWork(null);
    setWCode('');
    setWName('');
    setWCategory('CONG');
    setWHamlet(hamletNames[0] || '');
    setWLength('0');
    setWStatus('HOAT_DONG_TOT');
    setWGateStatus('Đóng kín ngăn mặn');
    setWDate(todayIsoDate());
    setWNote('');
    setWorkModalOpen(true);
  };

  const openEditWorkModal = (work: IrrigationWork) => {
    setEditingWork(work);
    setWCode(work.code);
    setWName(work.name);
    setWCategory(work.category);
    setWHamlet(work.hamlet);
    setWLength(String(work.lengthMeters));
    setWStatus(work.status);
    setWGateStatus(work.gateStatus);
    setWDate(work.lastInspectedDate);
    setWNote(work.note);
    setWorkModalOpen(true);
  };

  const handleSaveWork = async (e: React.FormEvent) => {
    e.preventDefault();
    const len = Number(wLength) || 0;
    if (len < 0 || len > 200000) {
      onNotify('Chiều dài / khẩu độ không hợp lệ.', 'error');
      return;
    }

    setSavingWork(true);
    try {
      const payload = {
        code: wCode.trim().slice(0, 40),
        name: wName.trim().slice(0, 150),
        category: wCategory,
        hamlet: wHamlet.trim().slice(0, 100),
        lengthMeters: len,
        status: wStatus,
        gateStatus: wGateStatus.trim().slice(0, 80),
        lastInspectedDate: wDate,
        note: wNote.trim().slice(0, 500),
        updatedByEmail: profile.email,
        updatedAt: serverTimestamp(),
      };
      if (editingWork) {
        await updateDoc(doc(db, 'irrigation_works', editingWork.id), payload);
        onNotify(`Đã cập nhật công trình ${payload.code}.`);
      } else {
        const newRef = doc(collection(db, 'irrigation_works'));
        await setDoc(newRef, {
          ...payload,
          communeCode: COMMUNE_CODE,
          createdAt: serverTimestamp(),
        });
        onNotify(`Đã thêm công trình ${payload.code}.`);
      }
      setWorkModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editingWork ? OperationType.UPDATE : OperationType.CREATE,
        'irrigation_works'
      );
    } finally {
      setSavingWork(false);
    }
  };

  const handleDeleteWork = async (workId: string) => {
    try {
      await deleteDoc(doc(db, 'irrigation_works', workId));
      onNotify('Đã xóa công trình thủy lợi.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `irrigation_works/${workId}`);
    }
  };

  const openAddAdvModal = () => {
    setEditingAdv(null);
    setATitle('');
    setASector('Trồng trọt');
    setAUrgency('CANH_BAO');
    setATarget('Toàn xã Châu Hưng');
    setADate(todayIsoDate());
    setAContent('');
    setAdvModalOpen(true);
  };

  const openEditAdvModal = (adv: AgriAdvisory) => {
    setEditingAdv(adv);
    setATitle(adv.title);
    setASector(adv.sector);
    setAUrgency(adv.urgency);
    setATarget(adv.targetHamlets);
    setADate(adv.effectiveDate);
    setAContent(adv.content);
    setAdvModalOpen(true);
  };

  const handleSaveAdv = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdv(true);
    try {
      if (editingAdv) {
        await updateDoc(doc(db, 'agri_advisories', editingAdv.id), {
          title: aTitle.trim().slice(0, 180),
          sector: aSector,
          urgency: aUrgency,
          targetHamlets: aTarget.trim().slice(0, 200),
          effectiveDate: aDate,
          content: aContent.trim().slice(0, 2500),
          updatedAt: serverTimestamp(),
        });
        onNotify('Đã cập nhật khuyến cáo nông nghiệp.');
      } else {
        const newRef = doc(collection(db, 'agri_advisories'));
        await setDoc(newRef, {
          title: aTitle.trim().slice(0, 180),
          sector: aSector,
          urgency: aUrgency,
          targetHamlets: aTarget.trim().slice(0, 200),
          effectiveDate: aDate,
          content: aContent.trim().slice(0, 2500),
          communeCode: COMMUNE_CODE,
          authorEmail: profile.email,
          authorName: profile.fullName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify('Đã ban hành khuyến cáo nông nghiệp mới.');
      }
      setAdvModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editingAdv ? OperationType.UPDATE : OperationType.CREATE,
        'agri_advisories'
      );
    } finally {
      setSavingAdv(false);
    }
  };

  const handleDeleteAdv = async (advId: string) => {
    try {
      await deleteDoc(doc(db, 'agri_advisories', advId));
      onNotify('Đã gỡ bỏ khuyến cáo nông nghiệp.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `agri_advisories/${advId}`);
    }
  };

  const maintenanceCount = works.filter(
    (w) => w.status === 'CAN_DUY_TU' || w.status === 'HU_HONG'
  ).length;
  const closedSluiceCount = works.filter(
    (w) => w.category === 'CONG' && w.status === 'DANG_DONG_NGAN_MAN'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Thủy lợi &amp; Khuyến cáo Nông nghiệp
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Quản lý hạ tầng ngăn mặn — trữ ngọt toàn xã Châu Hưng và ban hành hướng dẫn kỹ thuật Trồng trọt, Chăn nuôi, Thủy sản.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {subView === 'WORKS' && canEditWorks && (
            <button
              type="button"
              onClick={openAddWorkModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Thêm công trình thủy lợi
            </button>
          )}
          {subView === 'ADVISORIES' && canManageAdvisories && (
            <button
              type="button"
              onClick={openAddAdvModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Megaphone className="w-4 h-4" />
              Ban hành khuyến cáo
            </button>
          )}
        </div>
      </div>

      {/* Infrastructure Baseline KPI Strip (Exact Châu Hưng figures) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Hệ thống cống thủy lợi</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {IRRIGATION_BASELINE.totalSluices} cống
          </div>
          <div className="text-xs text-amber-700 mt-0.5">
            {closedSluiceCount} cống trọng điểm đang đóng ngăn mặn
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Mạng lưới kênh rạch</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {IRRIGATION_BASELINE.totalCanals} tuyến
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums mt-0.5">
            Tổng chiều dài {formatNumberVi(IRRIGATION_BASELINE.totalCanalLengthMeters, 0)} m
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Hệ thống đê bao ngăn triều</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumberVi(IRRIGATION_BASELINE.totalEmbankmentKm, 1)} km
          </div>
          <div className="text-xs text-slate-600 mt-0.5">
            Bảo vệ vườn cây ăn trái &amp; lúa
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Hạng mục cần duy tu / Khuyến cáo</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {maintenanceCount} / {advisories.length}
          </div>
          <div className="text-xs text-slate-600 mt-0.5">
            {maintenanceCount} điểm cần duy tu · {advisories.length} khuyến cáo
          </div>
        </div>
      </div>

      {/* Sub-module Segmented Switcher */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubView('WORKS')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            subView === 'WORKS'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Danh mục công trình thủy lợi ({works.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView('ADVISORIES')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            subView === 'ADVISORIES'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Khuyến cáo nông nghiệp ({advisories.length})
        </button>
      </div>

      {/* SUBVIEW 1: IRRIGATION WORKS */}
      {subView === 'WORKS' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={workSearch}
                onChange={(e) => setWorkSearch(e.target.value)}
                placeholder="Tìm mã công trình, tên cống, kênh, ấp..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  ['ALL', 'Tất cả'],
                  ['CONG', 'Cống thủy lợi'],
                  ['KENH_RACH', 'Kênh rạch'],
                  ['DE_BAO', 'Đê bao'],
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    categoryFilter === cat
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
                  <th className="py-3 px-4 font-semibold">Mã</th>
                  <th className="py-3 px-4 font-semibold">Tên công trình</th>
                  <th className="py-3 px-4 font-semibold">Phân loại · Ấp</th>
                  <th className="py-3 px-4 font-semibold text-right">Quy mô (m)</th>
                  <th className="py-3 px-4 font-semibold">Trạng thái vận hành</th>
                  <th className="py-3 px-4 font-semibold">Kiểm tra gần nhất</th>
                  {canEditWorks && (
                    <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={7} className="py-3.5 px-4">
                        <div className="h-4 bg-slate-100 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : filteredWorks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                      Không có công trình thủy lợi khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredWorks.map((w) => {
                    const st = WORK_STATUS_LABELS[w.status];
                    return (
                      <tr key={w.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {w.code}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-xs font-semibold text-slate-900">
                            {w.name}
                          </div>
                          {w.note && (
                            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                              {w.note}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {CATEGORY_LABELS[w.category]} · {w.hamlet}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-800 whitespace-nowrap">
                          {formatNumberVi(w.lengthMeters, 0)} m
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className={`font-semibold ${st.color}`}>{st.label}</div>
                          <div className="text-[11px] text-slate-500">{w.gateStatus}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {formatDateVi(w.lastInspectedDate)}
                        </td>
                        {canEditWorks && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditWorkModal(w)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                                title="Cập nhật công trình"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {canDeleteWorks && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteWork(w.id)}
                                  className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                  title="Xóa công trình"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBVIEW 2: AGRICULTURAL ADVISORIES */}
      {subView === 'ADVISORIES' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setSectorFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                sectorFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả lĩnh vực ({advisories.length})
            </button>
            {AGRI_SECTORS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSectorFilter(sec)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  sectorFilter === sec
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>

          {filteredAdvisories.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Chưa có khuyến cáo nông nghiệp cho lĩnh vực đã chọn.
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {filteredAdvisories.map((adv) => {
                const urg = URGENCY_LABELS[adv.urgency];
                return (
                  <article key={adv.id} className="p-6">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-emerald-800">
                            {adv.sector}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${urg.color}`}>
                            Mức độ: {urg.label}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Hiệu lực {formatDateVi(adv.effectiveDate)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Phạm vi: {adv.targetHamlets}</span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900">
                          {adv.title}
                        </h3>
                      </div>

                      {canManageAdvisories && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditAdvModal(adv)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="Sửa khuyến cáo"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAdv(adv.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            title="Xóa khuyến cáo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="mt-3 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {adv.content}
                    </p>
                    <div className="mt-3 text-xs text-slate-400">
                      Người ban hành: {adv.authorName} ({adv.authorEmail})
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Add/Edit Irrigation Work */}
      {workModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingWork ? 'Cập nhật công trình thủy lợi' : 'Thêm công trình thủy lợi mới'}
              </h3>
              <button
                type="button"
                onClick={() => setWorkModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveWork} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mã công trình
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={wCode}
                    onChange={(e) => setWCode(e.target.value)}
                    placeholder="C-05, KR-12, DB-03"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Phân loại
                  </label>
                  <select
                    value={wCategory}
                    onChange={(e) => setWCategory(e.target.value as IrrigationCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    <option value="CONG">Cống thủy lợi</option>
                    <option value="KENH_RACH">Kênh rạch</option>
                    <option value="DE_BAO">Đê bao</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên công trình
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={wName}
                  onChange={(e) => setWName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Địa bàn ấp (nhập hoặc chọn)
                    </label>
                    {onOpenHamlets && (
                      <button
                        type="button"
                        onClick={() => {
                          setWorkModalOpen(false);
                          onOpenHamlets();
                        }}
                        className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        Quản lý ấp
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    list="irrigation-hamlet-options"
                    value={wHamlet}
                    onChange={(e) => setWHamlet(e.target.value)}
                    placeholder="Nhập tên ấp thực tế..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                  <datalist id="irrigation-hamlet-options">
                    {hamletNames.map((h) => (
                      <option key={h} value={h} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Chiều dài / Khẩu độ (m)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    max="200000"
                    value={wLength}
                    onChange={(e) => setWLength(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Trạng thái kỹ thuật
                  </label>
                  <select
                    value={wStatus}
                    onChange={(e) => setWStatus(e.target.value as IrrigationStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    <option value="HOAT_DONG_TOT">Hoạt động tốt</option>
                    <option value="DANG_DONG_NGAN_MAN">Đang đóng ngăn mặn</option>
                    <option value="CAN_DUY_TU">Cần duy tu / nạo vét</option>
                    <option value="HU_HONG">Hư hỏng / cần sửa khẩn</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ngày kiểm tra gần nhất
                  </label>
                  <input
                    type="date"
                    required
                    value={wDate}
                    onChange={(e) => setWDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Chế độ cửa cống / Hiện trạng tuyến
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={wGateStatus}
                  onChange={(e) => setWGateStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ghi chú kỹ thuật
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={wNote}
                  onChange={(e) => setWNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWorkModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingWork}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {savingWork ? 'Đang lưu...' : 'Lưu công trình'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Publish / Edit Advisory */}
      {advModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingAdv ? 'Chỉnh sửa khuyến cáo nông nghiệp' : 'Ban hành khuyến cáo nông nghiệp mới'}
              </h3>
              <button
                type="button"
                onClick={() => setAdvModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAdv} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tiêu đề khuyến cáo
                </label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={aTitle}
                  onChange={(e) => setATitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Lĩnh vực
                  </label>
                  <select
                    value={aSector}
                    onChange={(e) => setASector(e.target.value as AgriSector)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    {AGRI_SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mức độ ưu tiên
                  </label>
                  <select
                    value={aUrgency}
                    onChange={(e) => setAUrgency(e.target.value as AdvisoryUrgency)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    <option value="THONG_THUONG">Thông thường</option>
                    <option value="CANH_BAO">Cảnh báo</option>
                    <option value="KHAN_CAP">Khẩn cấp</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ngày hiệu lực
                  </label>
                  <input
                    type="date"
                    required
                    value={aDate}
                    onChange={(e) => setADate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Phạm vi áp dụng (Ấp / Toàn xã)
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={aTarget}
                  onChange={(e) => setATarget(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nội dung hướng dẫn kỹ thuật
                </label>
                <textarea
                  rows={5}
                  required
                  maxLength={2500}
                  value={aContent}
                  onChange={(e) => setAContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdvModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingAdv}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {savingAdv ? 'Đang ban hành...' : 'Lưu & Ban hành'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
