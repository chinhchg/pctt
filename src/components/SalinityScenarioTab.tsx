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
  AlertTriangle,
  Check,
  Copy,
  Droplets,
  MessageSquareText,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActiveScenarioDoc,
  AuthProfile,
  COMMUNE_CODE,
  SCENARIO_PRESETS,
  SalinityLog,
  TideState,
  WATER_PLANTS,
  WaterPlantImpact,
  currentTimeHHmm,
  formatDateVi,
  formatNumberVi,
  todayIsoDate,
} from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';

interface SalinityScenarioTabProps {
  profile: AuthProfile;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const TIDE_LABELS: Record<TideState, string> = {
  TRIEU_CUONG: 'Triều cường',
  TRIEU_RONG: 'Triều ròng',
  BINH_THUONG: 'Bình thường',
};

const PLANT_IMPACT_LABELS: Record<WaterPlantImpact, string> = {
  NONE: 'Không ảnh hưởng trạm nước',
  LONG_DINH: 'Long Định (2.880 m³/ngày)',
  THOI_LAI: 'Thới Lai (9.460 m³/ngày)',
  BOTH: 'Long Định & Thới Lai',
};

const DEFAULT_STATIONS = [
  'Vàm Đồn — Sông Cửa Đại',
  'Cống Long Định — Cửa Đại',
  'Cống Thới Lai — Cửa Đại',
  'Cống Châu Thành (nội đồng)',
  'Cống Hưng Hòa',
];

export function SalinityScenarioTab({ profile, onNotify }: SalinityScenarioTabProps) {
  const [scenario, setScenario] = useState<ActiveScenarioDoc | null>(null);
  const [logs, setLogs] = useState<SalinityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingScenario, setSavingScenario] = useState(false);
  const [scenarioNoteDraft, setScenarioNoteDraft] = useState('');

  const [search, setSearch] = useState('');
  const [onlyCritical, setOnlyCritical] = useState(false);

  // Add/Edit Salinity Log modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<SalinityLog | null>(null);
  const [measuredDate, setMeasuredDate] = useState(todayIsoDate());
  const [measuredTime, setMeasuredTime] = useState(currentTimeHHmm());
  const [stationName, setStationName] = useState(DEFAULT_STATIONS[0]);
  const [salinityPermille, setSalinityPermille] = useState('1.5');
  const [waterPlantImpact, setWaterPlantImpact] = useState<WaterPlantImpact>('NONE');
  const [tideState, setTideState] = useState<TideState>('TRIEU_CUONG');
  const [logNote, setLogNote] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  // Zalo/SMS Message Generator
  const [customAlertText, setCustomAlertText] = useState('');
  const [copied, setCopied] = useState(false);

  const canWriteSalinity =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE' ||
    profile.role === 'DON_VI_CAP_NUOC';

  const canDeleteSalinity =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE';

  useEffect(() => {
    const scenarioRef = doc(db, 'system_state', 'active_scenario');
    const unsubScenario = onSnapshot(
      scenarioRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ActiveScenarioDoc;
          setScenario(data);
          setScenarioNoteDraft(data.note || '');
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'system_state/active_scenario');
      }
    );

    const logsQuery = query(
      collection(db, 'salinity_logs'),
      where('communeCode', '==', COMMUNE_CODE)
    );
    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SalinityLog, 'id'>),
          }))
          .sort((a, b) => {
            const keyA = `${a.measuredDate} ${a.measuredTime}`;
            const keyB = `${b.measuredDate} ${b.measuredTime}`;
            return keyB.localeCompare(keyA);
          });
        setLogs(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'salinity_logs');
      }
    );

    return () => {
      unsubScenario();
      unsubLogs();
    };
  }, []);

  const activeLevel: 1 | 2 | 3 = scenario?.scenarioLevel || 2;
  const activePreset = SCENARIO_PRESETS[activeLevel];

  const latestLog = logs[0] || null;
  const maxSalinityLog = useMemo(() => {
    if (logs.length === 0) return null;
    return logs.reduce((max, item) =>
      item.salinityPermille > max.salinityPermille ? item : max
    );
  }, [logs]);

  const criticalLogs = useMemo(
    () => logs.filter((l) => l.salinityPermille > 2.0),
    [logs]
  );

  const hasRedAlert = criticalLogs.length > 0;

  const generatedAlertMessage = useMemo(() => {
    const peak = maxSalinityLog;
    const latest = latestLog;
    const refLog =
      latest && latest.salinityPermille > 2.0
        ? latest
        : peak && peak.salinityPermille > 2.0
        ? peak
        : latest;

    const header = hasRedAlert
      ? `[KHẨN — CẢNH BÁO XÂM NHẬP MẶN > 2,0‰] UBND XÃ CHÂU HƯNG (VĨNH LONG)`
      : `[THÔNG BÁO ĐỘ MẶN HÀNG NGÀY] PHÒNG KINH TẾ & NÔNG NGHIỆP XÃ CHÂU HƯNG`;

    const scenarioLine = `Kịch bản đang kích hoạt: ${activePreset.code} (${activePreset.title}) — Sông Cửa Đại: ranh 4‰ sâu ${formatNumberVi(
      activePreset.boundary4PermilleKm,
      1
    )} km; ranh 1‰ sâu ${formatNumberVi(activePreset.boundary1PermilleKm, 1)} km.`;

    const measureLine = refLog
      ? `Số đo đáng chú ý: ${formatNumberVi(refLog.salinityPermille, 2)}‰ tại ${refLog.stationName} lúc ${refLog.measuredTime} ngày ${formatDateVi(
          refLog.measuredDate
        )} (${TIDE_LABELS[refLog.tideState]}).`
      : 'Chưa có số đo mới trong ngày.';

    const waterPlantLine = hasRedAlert
      ? `CẢNH BÁO CẤP NƯỚC SINH HOẠT: Độ mặn vượt 2,0‰ ảnh hưởng trực tiếp Nhà máy nước Long Định (${WATER_PLANTS.LONG_DINH.capacityDisplay}) và Nhà máy nước Thới Lai (${WATER_PLANTS.THOI_LAI.capacityDisplay}). Đề nghị đơn vị cấp nước vận hành trữ ngọt, điều tiết áp lực và thông báo lịch cấp nước cho người dân.`
      : `Tình hình cấp nước: Theo dõi chặt nguồn nước thô tại Nhà máy nước Long Định (${WATER_PLANTS.LONG_DINH.capacityDisplay}) và Thới Lai (${WATER_PLANTS.THOI_LAI.capacityDisplay}).`;

    const actionLine = `Chỉ đạo vận hành: Kiểm tra đóng kín 55 cống ngăn mặn đầu mối khi mặn > 1,0‰; bà con tuyệt đối đo độ mặn trước khi tưới vườn cây ăn trái. ${
      scenario?.note ? `Ghi chú: ${scenario.note}` : ''
    }`;

    return [header, scenarioLine, measureLine, waterPlantLine, actionLine].join('\n');
  }, [activePreset, hasRedAlert, latestLog, maxSalinityLog, scenario?.note]);

  useEffect(() => {
    setCustomAlertText(generatedAlertMessage);
  }, [generatedAlertMessage]);

  const handleSelectScenario = async (level: 1 | 2 | 3) => {
    if (!canWriteSalinity) return;
    const preset = SCENARIO_PRESETS[level];
    setSavingScenario(true);
    try {
      await setDoc(doc(db, 'system_state', 'active_scenario'), {
        scenarioLevel: level,
        title: preset.title,
        boundary4PermilleKm: preset.boundary4PermilleKm,
        boundary1PermilleKm: preset.boundary1PermilleKm,
        note: scenarioNoteDraft.trim().slice(0, 500),
        updatedByEmail: profile.email,
        updatedByName: profile.fullName,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Đã chuyển kịch bản ứng phó sang ${preset.code}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'system_state/active_scenario');
    } finally {
      setSavingScenario(false);
    }
  };

  const handleSaveScenarioNote = async () => {
    if (!canWriteSalinity) return;
    setSavingScenario(true);
    try {
      await setDoc(doc(db, 'system_state', 'active_scenario'), {
        scenarioLevel: activeLevel,
        title: activePreset.title,
        boundary4PermilleKm: activePreset.boundary4PermilleKm,
        boundary1PermilleKm: activePreset.boundary1PermilleKm,
        note: scenarioNoteDraft.trim().slice(0, 500),
        updatedByEmail: profile.email,
        updatedByName: profile.fullName,
        updatedAt: serverTimestamp(),
      });
      onNotify('Đã lưu ghi chú chỉ đạo kịch bản.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'system_state/active_scenario');
    } finally {
      setSavingScenario(false);
    }
  };

  const openAddLogModal = () => {
    setEditingLog(null);
    setMeasuredDate(todayIsoDate());
    setMeasuredTime(currentTimeHHmm());
    setStationName(DEFAULT_STATIONS[0]);
    setSalinityPermille('1.2');
    setWaterPlantImpact('NONE');
    setTideState('TRIEU_CUONG');
    setLogNote('');
    setModalOpen(true);
  };

  const openEditLogModal = (log: SalinityLog) => {
    setEditingLog(log);
    setMeasuredDate(log.measuredDate);
    setMeasuredTime(log.measuredTime);
    setStationName(log.stationName);
    setSalinityPermille(String(log.salinityPermille));
    setWaterPlantImpact(log.waterPlantImpact);
    setTideState(log.tideState);
    setLogNote(log.note);
    setModalOpen(true);
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const numVal = Number(salinityPermille);
    if (Number.isNaN(numVal) || numVal < 0 || numVal > 40) {
      onNotify('Độ mặn phải nằm trong khoảng 0 đến 40‰.', 'error');
      return;
    }

    const effectivePlantImpact: WaterPlantImpact =
      numVal > 2.0 && waterPlantImpact === 'NONE' ? 'BOTH' : waterPlantImpact;

    setSavingLog(true);
    try {
      if (editingLog) {
        await updateDoc(doc(db, 'salinity_logs', editingLog.id), {
          measuredDate,
          measuredTime,
          stationName: stationName.trim().slice(0, 120),
          salinityPermille: Number(numVal.toFixed(2)),
          waterPlantImpact: effectivePlantImpact,
          tideState,
          note: logNote.trim().slice(0, 500),
          updatedAt: serverTimestamp(),
        });
        onNotify('Đã cập nhật bản ghi đo độ mặn.');
      } else {
        const newRef = doc(collection(db, 'salinity_logs'));
        await setDoc(newRef, {
          measuredDate,
          measuredTime,
          stationName: stationName.trim().slice(0, 120),
          salinityPermille: Number(numVal.toFixed(2)),
          waterPlantImpact: effectivePlantImpact,
          tideState,
          note: logNote.trim().slice(0, 500),
          communeCode: COMMUNE_CODE,
          recordedByEmail: profile.email,
          recordedByName: profile.fullName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify('Đã ghi nhận số đo độ mặn mới.');
      }
      setModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editingLog ? OperationType.UPDATE : OperationType.CREATE,
        'salinity_logs'
      );
    } finally {
      setSavingLog(false);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    try {
      await deleteDoc(doc(db, 'salinity_logs', logId));
      onNotify('Đã xóa bản ghi độ mặn.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `salinity_logs/${logId}`);
    }
  };

  const handleCopyAlert = async () => {
    try {
      await navigator.clipboard.writeText(customAlertText);
      setCopied(true);
      onNotify('Đã sao chép nội dung cảnh báo Zalo/SMS vào khay nhớ tạm.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Không thể sao chép tự động. Vui lòng chọn văn bản để sao chép.', 'error');
    }
  };

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (onlyCritical && l.salinityPermille <= 2.0) return false;
      if (!q) return true;
      return (
        l.stationName.toLowerCase().includes(q) ||
        l.note.toLowerCase().includes(q) ||
        l.measuredDate.includes(q)
      );
    });
  }, [logs, search, onlyCritical]);

  // Chart data (chronological ascending, max 12 recent points)
  const chartPoints = useMemo(() => {
    return [...logs].reverse().slice(-12);
  }, [logs]);

  const chartMaxY = useMemo(() => {
    const peak = chartPoints.reduce((m, p) => Math.max(m, p.salinityPermille), 0);
    return Math.max(4.5, Math.ceil((peak + 0.5) * 2) / 2);
  }, [chartPoints]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Giám sát Độ mặn &amp; Kịch bản Xâm nhập mặn
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Theo dõi ranh mặn sông Cửa Đại, kích hoạt kịch bản ứng phó KB1–KB3 và bảo vệ nguồn nước sinh hoạt xã Châu Hưng.
          </p>
        </div>
        {canWriteSalinity && (
          <button
            type="button"
            onClick={openAddLogModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Ghi nhận số đo độ mặn
          </button>
        )}
      </div>

      {/* RED ALERT BANNER IF SALINITY > 2.0‰ */}
      {hasRedAlert && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-5">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-red-900">
                  CẢNH BÁO ĐỎ: Độ mặn vượt ngưỡng 2,0‰ — Ảnh hưởng trực tiếp 02 Nhà máy nước sinh hoạt
                </h3>
                <p className="text-sm text-red-800 mt-1 leading-relaxed">
                  Ghi nhận <strong className="font-mono tabular-nums">{criticalLogs.length}</strong> lần đo vượt <strong className="font-mono">2,0‰</strong> (đỉnh cao nhất{' '}
                  <strong className="font-mono tabular-nums">
                    {formatNumberVi(maxSalinityLog?.salinityPermille || 0, 2)}‰
                  </strong>{' '}
                  tại {maxSalinityLog?.stationName} ngày {formatDateVi(maxSalinityLog?.measuredDate || '')}).
                  Cần vận hành ngay phương án trữ ngọt và điều tiết nguồn nước thô.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
              <div className="bg-white border border-red-200 rounded-lg px-3.5 py-2.5">
                <div className="text-xs font-semibold text-red-900">
                  {WATER_PLANTS.LONG_DINH.name}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-red-700 mt-0.5">
                  {WATER_PLANTS.LONG_DINH.capacityDisplay}
                </div>
                <div className="text-[11px] text-red-700 mt-0.5">
                  Cảnh báo nguồn nước thô
                </div>
              </div>
              <div className="bg-white border border-red-200 rounded-lg px-3.5 py-2.5">
                <div className="text-xs font-semibold text-red-900">
                  {WATER_PLANTS.THOI_LAI.name}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-red-700 mt-0.5">
                  {WATER_PLANTS.THOI_LAI.capacityDisplay}
                </div>
                <div className="text-[11px] text-red-700 mt-0.5">
                  Cảnh báo nguồn nước thô
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Scenario Selector (KB1 / KB2 / KB3) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Kịch bản ứng phó xâm nhập mặn — Sông Cửa Đại
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cập nhật bởi {scenario?.updatedByName || 'Chưa thiết lập'}
              {' · '}
              Trạng thái hiện hành: <strong className="text-slate-800">{activePreset.code} ({activePreset.severityLabel})</strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {([1, 2, 3] as const).map((level) => {
            const preset = SCENARIO_PRESETS[level];
            const isActive = activeLevel === level;
            const activeColors =
              level === 3
                ? 'border-red-500 bg-red-50/50'
                : level === 2
                ? 'border-amber-500 bg-amber-50/50'
                : 'border-emerald-600 bg-emerald-50/50';
            const titleColor =
              level === 3
                ? 'text-red-800'
                : level === 2
                ? 'text-amber-800'
                : 'text-emerald-800';

            return (
              <button
                key={level}
                type="button"
                disabled={!canWriteSalinity || savingScenario}
                onClick={() => void handleSelectScenario(level)}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  isActive
                    ? activeColors
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                } ${canWriteSalinity ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold font-mono ${titleColor}`}>
                    {preset.code} · {preset.severityLabel}
                  </span>
                  {isActive && (
                    <span className="text-xs font-semibold text-slate-900">
                      Đang kích hoạt
                    </span>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70">
                  <div>
                    <div className="text-[11px] text-slate-500">Ranh mặn 4‰</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {formatNumberVi(preset.boundary4PermilleKm, 1)} km
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Ranh mặn 1‰</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {formatNumberVi(preset.boundary1PermilleKm, 1)} km
                    </div>
                  </div>
                </div>

                <p className="mt-2.5 text-xs text-slate-600 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Scenario operational note */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            maxLength={500}
            disabled={!canWriteSalinity}
            value={scenarioNoteDraft}
            onChange={(e) => setScenarioNoteDraft(e.target.value)}
            placeholder="Nhập chỉ đạo vận hành bổ sung cho kịch bản hiện hành..."
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50 focus:outline-none focus:border-emerald-700"
          />
          {canWriteSalinity && (
            <button
              type="button"
              disabled={savingScenario}
              onClick={() => void handleSaveScenarioNote()}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lưu ghi chú chỉ đạo
            </button>
          )}
        </div>
      </div>

      {/* Chart + Quick Zalo/SMS Generator Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Salinity Trend Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Biểu đồ diễn biến độ mặn (‰)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ngưỡng cảnh báo cấp nước sinh hoạt 2,0‰ · Ngưỡng mặn 4,0‰
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Đỉnh gần nhất</div>
              <div
                className={`text-lg font-bold font-mono tabular-nums ${
                  (maxSalinityLog?.salinityPermille || 0) > 2.0
                    ? 'text-red-700'
                    : 'text-emerald-700'
                }`}
              >
                {maxSalinityLog
                  ? `${formatNumberVi(maxSalinityLog.salinityPermille, 2)}‰`
                  : '—'}
              </div>
            </div>
          </div>

          {chartPoints.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Chưa có số liệu đo độ mặn để hiển thị biểu đồ.
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-center">
              <svg
                viewBox="0 0 640 240"
                className="w-full h-[230px]"
                role="img"
                aria-label="Biểu đồ đường thể hiện độ mặn theo thời gian"
              >
                {/* Grid & Threshold Lines */}
                {[0, 1, 2, 4].map((val) => {
                  const y = 200 - (val / chartMaxY) * 170;
                  if (y < 20) return null;
                  const isCrit = val === 2;
                  return (
                    <g key={val}>
                      <line
                        x1="48"
                        y1={y}
                        x2="620"
                        y2={y}
                        stroke={isCrit ? '#DC2626' : '#E2E8F0'}
                        strokeDasharray={isCrit ? '5 4' : val === 0 ? undefined : '3 3'}
                        strokeWidth={isCrit ? 1.5 : 1}
                      />
                      <text
                        x="42"
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 text-[11px] font-mono"
                      >
                        {val}‰
                      </text>
                      {isCrit && (
                        <text
                          x="618"
                          y={y - 5}
                          textAnchor="end"
                          className="fill-red-600 text-[10px] font-semibold"
                        >
                          Ngưỡng cảnh báo 2,0‰ (Long Định &amp; Thới Lai)
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Polyline */}
                {chartPoints.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#0F766E"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={chartPoints
                      .map((p, idx) => {
                        const x =
                          64 +
                          (idx / Math.max(1, chartPoints.length - 1)) * 536;
                        const y = 200 - (p.salinityPermille / chartMaxY) * 170;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                )}

                {/* Points & Labels */}
                {chartPoints.map((p, idx) => {
                  const x =
                    chartPoints.length === 1
                      ? 330
                      : 64 + (idx / (chartPoints.length - 1)) * 536;
                  const y = 200 - (p.salinityPermille / chartMaxY) * 170;
                  const overTwo = p.salinityPermille > 2.0;
                  return (
                    <g key={p.id}>
                      <circle
                        cx={x}
                        cy={y}
                        r={overTwo ? 5.5 : 4.5}
                        fill={overTwo ? '#DC2626' : '#059669'}
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                      <text
                        x={x}
                        y={y - 10}
                        textAnchor="middle"
                        className={`text-[11px] font-mono font-semibold ${
                          overTwo ? 'fill-red-700' : 'fill-slate-700'
                        }`}
                      >
                        {formatNumberVi(p.salinityPermille, 1)}
                      </text>
                      <text
                        x={x}
                        y="222"
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-mono"
                      >
                        {p.measuredDate.slice(5).split('-').reverse().join('/')}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Right: Quick Zalo / SMS Alert Generator */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <MessageSquareText className="w-4 h-4 text-emerald-700" />
              <h3 className="text-base font-bold text-slate-900">
                Tạo tin nhắn cảnh báo Zalo / SMS
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setCustomAlertText(generatedAlertMessage)}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Tạo lại từ dữ liệu mới
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-3">
            Tự động tổng hợp kịch bản {activePreset.code}, số đo mặn mới nhất và cảnh báo Nhà máy nước Long Định / Thới Lai để gửi nhanh nhóm Zalo Ban chỉ huy PCTT &amp; Trưởng ấp.
          </p>

          <textarea
            value={customAlertText}
            onChange={(e) => setCustomAlertText(e.target.value)}
            rows={8}
            className="flex-1 w-full p-3 text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700 resize-none"
          />

          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {customAlertText.length} ký tự
            </span>
            <button
              type="button"
              onClick={() => void handleCopyAlert()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Đã sao chép tin nhắn' : 'Sao chép gửi Zalo / SMS'}
            </button>
          </div>
        </div>
      </div>

      {/* Daily Salinity Logs Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Nhật ký đo độ mặn hàng ngày ({filteredLogs.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[210px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm trạm đo, ngày, ghi chú..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setOnlyCritical(false)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  !onlyCritical ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => setOnlyCritical(true)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  onlyCritical ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Vượt 2,0‰ ({criticalLogs.length})
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Ngày · Giờ đo</th>
                <th className="py-3 px-4 font-semibold">Điểm đo / Cống</th>
                <th className="py-3 px-4 font-semibold text-right">Độ mặn (‰)</th>
                <th className="py-3 px-4 font-semibold">Con nước</th>
                <th className="py-3 px-4 font-semibold">Ảnh hưởng trạm nước</th>
                <th className="py-3 px-4 font-semibold">Ghi chú &amp; Người đo</th>
                {canWriteSalinity && (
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
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                    Chưa có bản ghi độ mặn phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isRed = log.salinityPermille > 2.0;
                  const isWarn = !isRed && log.salinityPermille >= 1.0;
                  return (
                    <tr
                      key={log.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isRed ? 'bg-red-50/35' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatDateVi(log.measuredDate)} · {log.measuredTime}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 text-xs">
                        {log.stationName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-bold whitespace-nowrap">
                        <span
                          className={
                            isRed
                              ? 'text-red-700'
                              : isWarn
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }
                        >
                          {formatNumberVi(log.salinityPermille, 2)}‰
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {TIDE_LABELS[log.tideState]}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={
                            isRed
                              ? 'font-semibold text-red-700'
                              : 'text-slate-600'
                          }
                        >
                          {PLANT_IMPACT_LABELS[log.waterPlantImpact]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                        <div className="line-clamp-2">{log.note || '—'}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Ghi nhận: {log.recordedByName}
                        </div>
                      </td>
                      {canWriteSalinity && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditLogModal(log)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title="Chỉnh sửa"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDeleteSalinity && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteLog(log.id)}
                                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                title="Xóa"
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

      {/* Add/Edit Salinity Log Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingLog ? 'Cập nhật số đo độ mặn' : 'Ghi nhận số đo độ mặn mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLog} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ngày đo
                  </label>
                  <input
                    type="date"
                    required
                    value={measuredDate}
                    onChange={(e) => setMeasuredDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Giờ đo
                  </label>
                  <input
                    type="time"
                    required
                    value={measuredTime}
                    onChange={(e) => setMeasuredTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Điểm đo / Cống thủy lợi
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  list="salinity-stations"
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
                <datalist id="salinity-stations">
                  {DEFAULT_STATIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Độ mặn đo được (‰)
                  </label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min="0"
                    max="40"
                    value={salinityPermille}
                    onChange={(e) => setSalinityPermille(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Chế độ triều
                  </label>
                  <select
                    value={tideState}
                    onChange={(e) => setTideState(e.target.value as TideState)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    <option value="TRIEU_CUONG">Triều cường</option>
                    <option value="TRIEU_RONG">Triều ròng</option>
                    <option value="BINH_THUONG">Bình thường</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mức độ ảnh hưởng Nhà máy nước
                </label>
                <select
                  value={waterPlantImpact}
                  onChange={(e) =>
                    setWaterPlantImpact(e.target.value as WaterPlantImpact)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                >
                  <option value="NONE">Không ảnh hưởng trạm nước</option>
                  <option value="LONG_DINH">Nhà máy nước Long Định (2.880 m³/ngày)</option>
                  <option value="THOI_LAI">Nhà máy nước Thới Lai (9.460 m³/ngày)</option>
                  <option value="BOTH">Cả Long Định &amp; Thới Lai</option>
                </select>
                {Number(salinityPermille) > 2.0 && (
                  <p className="text-xs text-red-700 mt-1 font-medium">
                    Độ mặn vượt 2,0‰ sẽ tự động kích hoạt cảnh báo đỏ cho Nhà máy nước Long Định &amp; Thới Lai.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ghi chú vận hành
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={logNote}
                  onChange={(e) => setLogNote(e.target.value)}
                  placeholder="Ghi nhận tình trạng đóng/mở cống, mực nước, kiến nghị..."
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
                  disabled={savingLog}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {savingLog ? 'Đang lưu...' : editingLog ? 'Lưu cập nhật' : 'Ghi nhận'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
