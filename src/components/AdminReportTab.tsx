import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import {
  Download,
  Eye,
  FileDown,
  FileText,
  PencilLine,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  ActiveScenarioDoc,
  AuthProfile,
  COMMUNE_CODE,
  DamageReport,
  IRRIGATION_BASELINE,
  IrrigationWork,
  PCTT_DEADLINE_DISPLAY,
  PcttFundRecord,
  SCENARIO_PRESETS,
  SalinityLog,
  WATER_PLANTS,
  formatDateVi,
  formatNumberVi,
  formatVnd,
} from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  AdminReportDocument,
  AdminTableColumn,
  AdminTableRow,
  ColumnAlign,
  PageOrientation,
  exportAdminReportToDocx,
} from '../lib/adminDocxExport';
import { exportAdminReportToPdf } from '../lib/adminPdfExport';

type ReportTemplateKey = 'SALINITY' | 'IRRIGATION' | 'DAMAGE' | 'PCTT' | 'CUSTOM';

interface AdminReportTabProps {
  profile: AuthProfile;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const DAMAGE_STATUS_VI: Record<DamageReport['status'], string> = {
  CHO_THAM_DINH: 'Chờ thẩm định',
  DA_THAM_DINH: 'Đã thẩm định',
  DA_DUYET: 'Đã phê duyệt',
};

const WORK_CATEGORY_VI: Record<IrrigationWork['category'], string> = {
  CONG: 'Cống thủy lợi',
  KENH_RACH: 'Kênh rạch',
  DE_BAO: 'Đê bao',
};

const WORK_STATUS_VI: Record<IrrigationWork['status'], string> = {
  HOAT_DONG_TOT: 'Hoạt động tốt',
  DANG_DONG_NGAN_MAN: 'Đang đóng ngăn mặn',
  CAN_DUY_TU: 'Cần duy tu',
  HU_HONG: 'Hư hỏng',
};

const TIDE_VI: Record<SalinityLog['tideState'], string> = {
  TRIEU_CUONG: 'Triều cường',
  TRIEU_RONG: 'Triều ròng',
  BINH_THUONG: 'Bình thường',
};

const PLANT_IMPACT_VI: Record<SalinityLog['waterPlantImpact'], string> = {
  NONE: 'Chưa ảnh hưởng',
  LONG_DINH: 'NMN Long Định',
  THOI_LAI: 'NMN Thới Lai',
  BOTH: 'Long Định & Thới Lai',
};

function todayVietnameseLocationDate(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  return `Châu Hưng, ngày ${d} tháng ${m} năm ${y}`;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Coaxial SVG Shape Line (strictly NOT CSS underline / text-decoration).
 * Used in both the live A4 preview and the PDF canvas render.
 */
function CoaxialShapeLine({
  widthPx,
  strokePx = 1,
  className = '',
}: {
  widthPx: number;
  strokePx?: number;
  className?: string;
}) {
  return (
    <div className={`flex justify-center ${className}`}>
      <svg
        width={widthPx}
        height={Math.max(4, strokePx + 2)}
        viewBox={`0 0 ${widthPx} ${Math.max(4, strokePx + 2)}`}
        aria-hidden="true"
        className="block overflow-visible"
      >
        <line
          x1="0"
          y1={Math.max(2, strokePx)}
          x2={widthPx}
          y2={Math.max(2, strokePx)}
          stroke="#000000"
          strokeWidth={strokePx}
        />
      </svg>
    </div>
  );
}

export function AdminReportTab({ profile, onNotify }: AdminReportTabProps) {
  const isTruongAp = profile.role === 'TRUONG_AP';
  const [templateKey, setTemplateKey] = useState<ReportTemplateKey>('SALINITY');
  const [viewMode, setViewMode] = useState<'SPLIT' | 'EDIT' | 'PREVIEW'>('SPLIT');
  const [loadingSource, setLoadingSource] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const previewSheetRef = useRef<HTMLDivElement | null>(null);

  const [docState, setDocState] = useState<AdminReportDocument>({
    superiorAgency: 'ỦY BAN NHÂN DÂN XÃ CHÂU HƯNG',
    issuingAgency: 'PHÒNG KINH TẾ VÀ NÔNG NGHIỆP',
    documentNumber: 'Số:       /BC-PKT',
    locationDate: todayVietnameseLocationDate(),
    documentType: 'BÁO CÁO',
    subject: 'Tình hình xâm nhập mặn và công tác ứng phó trên địa bàn xã Châu Hưng',
    recipientLine: 'Kính gửi: Ủy ban nhân dân xã Châu Hưng.',
    openingText:
      'Thực hiện kế hoạch phòng, chống thiên tai và ứng phó hạn hán, xâm nhập mặn mùa khô năm 2026, Phòng Kinh tế và Nông nghiệp xã Châu Hưng tổng hợp tình hình đo đạc độ mặn trên tuyến sông Cửa Đại và đề xuất phương án vận hành như sau:',
    tableTitle: 'BẢNG TỔNG HỢP SỐ LIỆU ĐO ĐỘ MẶN',
    columns: [
      { id: 'c1', label: 'STT', align: 'center', widthPercent: 7 },
      { id: 'c2', label: 'Ngày · Giờ đo', align: 'center', widthPercent: 18 },
      { id: 'c3', label: 'Điểm đo / Cống', align: 'left', widthPercent: 25 },
      { id: 'c4', label: 'Độ mặn (‰)', align: 'right', widthPercent: 13 },
      { id: 'c5', label: 'Ảnh hưởng trạm nước', align: 'left', widthPercent: 17 },
      { id: 'c6', label: 'Ghi chú', align: 'left', widthPercent: 20 },
    ],
    rows: [],
    closingText:
      'Phòng Kinh tế và Nông nghiệp kính báo cáo Ủy ban nhân dân xã Châu Hưng xem xét, chỉ đạo các ấp và đơn vị cấp nước chủ động triển khai phương án ứng phó kịp thời.',
    distributionList: [
      'Như trên;',
      'Thường trực Đảng ủy xã (để b/c);',
      'Ban Chỉ huy PCTT & TKCN xã;',
      'Lưu: VT, PKT.',
    ],
    signerAuthority: '',
    signerTitle: 'TRƯỞNG PHÒNG',
    signerName: profile.fullName,
    orientation: 'portrait',
    fileNameBase: 'Bao_Cao_Do_Man_Xa_Chau_Hung',
  });

  const loadTemplateFromFirestore = useCallback(
    async (key: ReportTemplateKey) => {
      setTemplateKey(key);
      if (key === 'CUSTOM') {
        setDocState((prev) => ({
          ...prev,
          documentType: 'BÁO CÁO',
          subject: 'Tổng hợp số liệu chuyên môn nông nghiệp và phòng chống thiên tai',
          openingText:
            'Phòng Kinh tế và Nông nghiệp xã Châu Hưng báo cáo tổng hợp số liệu thực tế trên địa bàn xã như sau:',
          tableTitle: 'BẢNG TỔNG HỢP SỐ LIỆU',
          columns: [
            { id: makeId('col'), label: 'STT', align: 'center', widthPercent: 8 },
            { id: makeId('col'), label: 'Nội dung / Hạng mục', align: 'left', widthPercent: 34 },
            { id: makeId('col'), label: 'Đơn vị tính', align: 'center', widthPercent: 16 },
            { id: makeId('col'), label: 'Số lượng / Giá trị', align: 'right', widthPercent: 20 },
            { id: makeId('col'), label: 'Ghi chú', align: 'left', widthPercent: 22 },
          ],
          rows: [
            { id: makeId('row'), cells: ['1', '', '', '', ''] },
            { id: makeId('row'), cells: ['2', '', '', '', ''] },
          ],
          closingText:
            'Trên đây là báo cáo của Phòng Kinh tế và Nông nghiệp xã Châu Hưng, kính trình Ủy ban nhân dân xã xem xét, chỉ đạo.',
          orientation: 'portrait',
          fileNameBase: `Bao_Cao_Tuy_Chinh_Chau_Hung_${new Date().toISOString().slice(0, 10)}`,
        }));
        return;
      }

      setLoadingSource(true);
      try {
        if (key === 'SALINITY') {
          const [scenarioSnap, logsSnap] = await Promise.all([
            getDoc(doc(db, 'system_state', 'active_scenario')),
            getDocs(
              query(
                collection(db, 'salinity_logs'),
                where('communeCode', '==', COMMUNE_CODE)
              )
            ),
          ]);

          const scenarioData = scenarioSnap.exists()
            ? (scenarioSnap.data() as ActiveScenarioDoc)
            : null;
          const level = scenarioData?.scenarioLevel || 2;
          const preset = SCENARIO_PRESETS[level];

          const logs = logsSnap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SalinityLog, 'id'>),
            }))
            .sort((a, b) =>
              `${b.measuredDate} ${b.measuredTime}`.localeCompare(
                `${a.measuredDate} ${a.measuredTime}`
              )
            );

          const criticalCount = logs.filter((l) => l.salinityPermille > 2.0).length;

          const rows: AdminTableRow[] = logs.map((l, idx) => ({
            id: l.id,
            cells: [
              String(idx + 1),
              `${formatDateVi(l.measuredDate)} ${l.measuredTime}`,
              l.stationName,
              `${formatNumberVi(l.salinityPermille, 2)}‰`,
              TIDE_VI[l.tideState],
              PLANT_IMPACT_VI[l.waterPlantImpact],
              l.note || '',
            ],
          }));

          setDocState((prev) => ({
            ...prev,
            documentNumber: 'Số:       /BC-PKT',
            documentType: 'BÁO CÁO',
            subject: `Tình hình xâm nhập mặn sông Cửa Đại và kích hoạt ${preset.code} trên địa bàn xã Châu Hưng`,
            recipientLine:
              'Kính gửi: Ủy ban nhân dân xã Châu Hưng; Ban Chỉ huy PCTT & TKCN xã.',
            openingText: `Hiện tại xã Châu Hưng đang kích hoạt ${preset.title} (ranh mặn 4‰ sâu ${formatNumberVi(
              preset.boundary4PermilleKm,
              1
            )} km; ranh mặn 1‰ sâu ${formatNumberVi(
              preset.boundary1PermilleKm,
              1
            )} km trên sông Cửa Đại).\n${
              criticalCount > 0
                ? `Cảnh báo: Ghi nhận ${criticalCount} lượt đo độ mặn vượt ngưỡng 2,0‰, ảnh hưởng trực tiếp nguồn nước thô Nhà máy nước Long Định (${WATER_PLANTS.LONG_DINH.capacityDisplay}) và Nhà máy nước Thới Lai (${WATER_PLANTS.THOI_LAI.capacityDisplay}).`
                : `Tình hình độ mặn tại các cống đầu mối đang được theo dõi chặt chẽ nhằm bảo vệ nguồn nước thô Nhà máy nước Long Định (${WATER_PLANTS.LONG_DINH.capacityDisplay}) và Thới Lai (${WATER_PLANTS.THOI_LAI.capacityDisplay}).`
            }`,
            tableTitle: 'BẢNG TỔNG HỢP SỐ LIỆU ĐO ĐỘ MẶN HÀNG NGÀY',
            columns: [
              { id: 's1', label: 'STT', align: 'center', widthPercent: 6 },
              { id: 's2', label: 'Ngày · Giờ đo', align: 'center', widthPercent: 16 },
              { id: 's3', label: 'Điểm đo / Cống', align: 'left', widthPercent: 22 },
              { id: 's4', label: 'Độ mặn', align: 'right', widthPercent: 10 },
              { id: 's5', label: 'Con nước', align: 'center', widthPercent: 12 },
              { id: 's6', label: 'Ảnh hưởng trạm nước', align: 'left', widthPercent: 15 },
              { id: 's7', label: 'Ghi chú vận hành', align: 'left', widthPercent: 19 },
            ],
            rows,
            closingText:
              'Phòng Kinh tế và Nông nghiệp kiến nghị UBND xã chỉ đạo đóng kín hệ thống 55 cống ngăn mặn khi độ mặn ngoài sông vượt 1,0‰, đồng thời thông báo kịp thời qua các nhóm Zalo đến Trưởng ấp và người dân chủ động trữ ngọt.',
            orientation: 'landscape',
            fileNameBase: `Bao_Cao_Do_Man_Chau_Hung_${new Date().toISOString().slice(0, 10)}`,
          }));
        } else if (key === 'IRRIGATION') {
          const snap = await getDocs(
            query(
              collection(db, 'irrigation_works'),
              where('communeCode', '==', COMMUNE_CODE)
            )
          );
          const works = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<IrrigationWork, 'id'>),
            }))
            .sort((a, b) => a.code.localeCompare(b.code, 'vi'));

          const rows: AdminTableRow[] = works.map((w, idx) => ({
            id: w.id,
            cells: [
              String(idx + 1),
              w.code,
              w.name,
              WORK_CATEGORY_VI[w.category],
              w.hamlet,
              `${formatNumberVi(w.lengthMeters, 0)} m`,
              `${WORK_STATUS_VI[w.status]} (${w.gateStatus})`,
              formatDateVi(w.lastInspectedDate),
            ],
          }));

          setDocState((prev) => ({
            ...prev,
            documentNumber: 'Số:       /BC-PKT',
            documentType: 'BÁO CÁO',
            subject: 'Hiện trạng hệ thống công trình thủy lợi phục vụ ngăn mặn, trữ ngọt xã Châu Hưng',
            recipientLine: 'Kính gửi: Ủy ban nhân dân xã Châu Hưng.',
            openingText: `Toàn xã Châu Hưng hiện quản lý ${IRRIGATION_BASELINE.totalSluices} cống thủy lợi, ${IRRIGATION_BASELINE.totalCanals} tuyến kênh rạch với tổng chiều dài ${formatNumberVi(
              IRRIGATION_BASELINE.totalCanalLengthMeters,
              0
            )} m và ${formatNumberVi(
              IRRIGATION_BASELINE.totalEmbankmentKm,
              1
            )} km tuyến đê bao ngăn triều. Tình hình kiểm tra, vận hành các công trình trọng điểm được tổng hợp tại bảng sau:`,
            tableTitle: 'BẢNG KIỂM TRA HIỆN TRẠNG CÔNG TRÌNH THỦY LỢI',
            columns: [
              { id: 'i1', label: 'STT', align: 'center', widthPercent: 5 },
              { id: 'i2', label: 'Mã CT', align: 'center', widthPercent: 9 },
              { id: 'i3', label: 'Tên công trình', align: 'left', widthPercent: 22 },
              { id: 'i4', label: 'Phân loại', align: 'left', widthPercent: 12 },
              { id: 'i5', label: 'Địa bàn ấp', align: 'left', widthPercent: 13 },
              { id: 'i6', label: 'Quy mô', align: 'right', widthPercent: 10 },
              { id: 'i7', label: 'Trạng thái vận hành', align: 'left', widthPercent: 18 },
              { id: 'i8', label: 'Ngày KT', align: 'center', widthPercent: 11 },
            ],
            rows,
            closingText:
              'Đề nghị Ủy ban nhân dân xã xem xét bố trí kinh phí duy tu, nạo vét các tuyến kênh bồi lắng và gia cố kịp thời những đoạn đê bao xung yếu trước cao điểm triều cường.',
            orientation: 'landscape',
            fileNameBase: `Bao_Cao_Thuy_Loi_Chau_Hung_${new Date().toISOString().slice(0, 10)}`,
          }));
        } else if (key === 'DAMAGE') {
          const dmgQuery = isTruongAp
            ? query(
                collection(db, 'damage_reports'),
                where('hamlet', '==', profile.unit)
              )
            : query(
                collection(db, 'damage_reports'),
                where('communeCode', '==', COMMUNE_CODE)
              );

          const snap = await getDocs(dmgQuery);
          const reports = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<DamageReport, 'id'>),
            }))
            .sort((a, b) => b.reportDate.localeCompare(a.reportDate));

          const totalLoss = reports.reduce((s, r) => s + r.estimatedLossVnd, 0);
          const rows: AdminTableRow[] = reports.map((r, idx) => ({
            id: r.id,
            cells: [
              String(idx + 1),
              r.reportCode,
              formatDateVi(r.reportDate),
              r.hamlet,
              `${r.disasterType} (${r.sector})`,
              `${r.affectedAreaOrQty} — ${r.damageRatePercent}%`,
              formatVnd(r.estimatedLossVnd),
              DAMAGE_STATUS_VI[r.status],
            ],
          }));
          rows.push({
            id: 'summary_damage',
            isSummary: true,
            cells: [
              '',
              'TỔNG CỘNG',
              '',
              `${reports.length} hồ sơ`,
              '',
              '',
              formatVnd(totalLoss),
              '',
            ],
          });

          setDocState((prev) => ({
            ...prev,
            documentNumber: 'Số:       /BC-PKT',
            documentType: 'BÁO CÁO',
            subject: isTruongAp
              ? `Tổng hợp thiệt hại do thiên tai theo Thông tư 43/2015 tại ${profile.unit}`
              : 'Tổng hợp thiệt hại do thiên tai theo Thông tư liên tịch số 43/2015 trên địa bàn xã Châu Hưng',
            recipientLine:
              'Kính gửi: Ủy ban nhân dân xã Châu Hưng; Ban Chỉ huy PCTT & TKCN tỉnh Vĩnh Long.',
            openingText:
              'Căn cứ Thông tư liên tịch số 43/2015/TTLT-BNNPTNT-BKHĐT hướng dẫn thống kê, đánh giá thiệt hại do thiên tai gây ra, Phòng Kinh tế và Nông nghiệp tổng hợp tình hình thiệt hại và tiến độ thẩm định, phê duyệt trên địa bàn như sau:',
            tableTitle: 'BẢNG TỔNG HỢP THIỆT HẠI DO THIÊN TAI (THEO TT 43/2015)',
            columns: [
              { id: 'd1', label: 'STT', align: 'center', widthPercent: 5 },
              { id: 'd2', label: 'Mã phiếu', align: 'center', widthPercent: 12 },
              { id: 'd3', label: 'Ngày lập', align: 'center', widthPercent: 10 },
              { id: 'd4', label: 'Địa bàn ấp', align: 'left', widthPercent: 13 },
              { id: 'd5', label: 'Loại thiên tai', align: 'left', widthPercent: 15 },
              { id: 'd6', label: 'Mức độ ảnh hưởng', align: 'left', widthPercent: 20 },
              { id: 'd7', label: 'Ước tính (VNĐ)', align: 'right', widthPercent: 13 },
              { id: 'd8', label: 'Trạng thái duyệt', align: 'center', widthPercent: 12 },
            ],
            rows,
            closingText:
              'Kính trình Ủy ban nhân dân xã xem xét phê duyệt các hồ sơ đã qua thẩm định thực địa và tổng hợp báo cáo cấp trên theo đúng quy định.',
            orientation: 'landscape',
            fileNameBase: `Bao_Cao_Thiet_Hai_TT43_Chau_Hung_${new Date().toISOString().slice(0, 10)}`,
          }));
        } else if (key === 'PCTT' && !isTruongAp) {
          const snap = await getDocs(
            query(
              collection(db, 'pctt_fund'),
              where('communeCode', '==', COMMUNE_CODE)
            )
          );
          const records = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PcttFundRecord, 'id'>),
            }))
            .sort((a, b) => a.taxpayerName.localeCompare(b.taxpayerName, 'vi'));

          const totalDue = records.reduce((s, r) => s + r.amountDueVnd, 0);
          const totalPaid = records.reduce((s, r) => s + r.amountPaidVnd, 0);

          const rows: AdminTableRow[] = records.map((r, idx) => ({
            id: r.id,
            cells: [
              String(idx + 1),
              r.taxCode,
              r.taxpayerName,
              formatVnd(r.amountDueVnd),
              formatVnd(r.amountPaidVnd),
              r.status,
              r.receiptNumber
                ? `${r.receiptNumber}${r.paidDate ? ` (${formatDateVi(r.paidDate)})` : ''}`
                : '—',
            ],
          }));
          rows.push({
            id: 'summary_pctt',
            isSummary: true,
            cells: [
              '',
              'TỔNG CỘNG',
              `${records.length} đơn vị / đối tượng`,
              formatVnd(totalDue),
              formatVnd(totalPaid),
              '',
              '',
            ],
          });

          setDocState((prev) => ({
            ...prev,
            documentNumber: 'Số:       /BC-QPCTT',
            documentType: 'BÁO CÁO',
            subject: `Tình hình thu nộp Quỹ Phòng, chống thiên tai năm 2026 trên địa bàn xã Châu Hưng`,
            recipientLine:
              'Kính gửi: Ủy ban nhân dân xã Châu Hưng; Quỹ Phòng, chống thiên tai tỉnh Vĩnh Long.',
            openingText: `Thực hiện kế hoạch thu Quỹ Phòng, chống thiên tai năm 2026 (thời hạn hoàn thành nộp quỹ chậm nhất ngày ${PCTT_DEADLINE_DISPLAY}), tình hình thực hiện nghĩa vụ đóng góp của các doanh nghiệp và hộ kinh doanh trên địa bàn xã như sau:`,
            tableTitle: 'BẢNG THEO DÕI THU NỘP QUỸ PHÒNG CHỐNG THIÊN TAI NĂM 2026',
            columns: [
              { id: 'p1', label: 'STT', align: 'center', widthPercent: 5 },
              { id: 'p2', label: 'Mã số thuế', align: 'center', widthPercent: 13 },
              { id: 'p3', label: 'Tên đơn vị / Người nộp', align: 'left', widthPercent: 28 },
              { id: 'p4', label: 'Phải nộp (VNĐ)', align: 'right', widthPercent: 14 },
              { id: 'p5', label: 'Đã nộp (VNĐ)', align: 'right', widthPercent: 14 },
              { id: 'p6', label: 'Trạng thái', align: 'center', widthPercent: 13 },
              { id: 'p7', label: 'Biên lai / Ngày nộp', align: 'center', widthPercent: 13 },
            ],
            rows,
            closingText: `Đề nghị các bộ phận liên quan tiếp tục đôn đốc các đơn vị chưa nộp hoàn thành nghĩa vụ trước ngày ${PCTT_DEADLINE_DISPLAY} và đối chiếu danh sách tạm ngừng/chuyển địa bàn với cơ quan thuế.`,
            orientation: 'landscape',
            fileNameBase: `Bao_Cao_Quy_PCTT_2026_Chau_Hung_${new Date().toISOString().slice(0, 10)}`,
          }));
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, `report_template_${key}`);
      } finally {
        setLoadingSource(false);
      }
    },
    [isTruongAp, profile.unit]
  );

  useEffect(() => {
    void loadTemplateFromFirestore('SALINITY');
  }, [loadTemplateFromFirestore]);

  const updateField = <K extends keyof AdminReportDocument>(
    key: K,
    value: AdminReportDocument[K]
  ) => {
    setDocState((prev) => ({ ...prev, [key]: value }));
  };

  // Table Builder Mutations
  const handleAddColumn = () => {
    setDocState((prev) => ({
      ...prev,
      columns: [
        ...prev.columns,
        {
          id: makeId('col'),
          label: `Cột ${prev.columns.length + 1}`,
          align: 'left',
        },
      ],
      rows: prev.rows.map((r) => ({ ...r, cells: [...r.cells, ''] })),
    }));
  };

  const handleRemoveColumn = (colIndex: number) => {
    if (docState.columns.length <= 1) return;
    setDocState((prev) => ({
      ...prev,
      columns: prev.columns.filter((_, idx) => idx !== colIndex),
      rows: prev.rows.map((r) => ({
        ...r,
        cells: r.cells.filter((_, idx) => idx !== colIndex),
      })),
    }));
  };

  const handleUpdateColumn = (
    colIndex: number,
    patch: Partial<AdminTableColumn>
  ) => {
    setDocState((prev) => ({
      ...prev,
      columns: prev.columns.map((c, idx) =>
        idx === colIndex ? { ...c, ...patch } : c
      ),
    }));
  };

  const handleAddRow = (isSummary = false) => {
    setDocState((prev) => {
      const nextCells = prev.columns.map((_, idx) =>
        idx === 0 && !isSummary ? String(prev.rows.length + 1) : ''
      );
      return {
        ...prev,
        rows: [
          ...prev.rows,
          { id: makeId('row'), cells: nextCells, isSummary },
        ],
      };
    });
  };

  const handleRemoveRow = (rowIndex: number) => {
    setDocState((prev) => ({
      ...prev,
      rows: prev.rows.filter((_, idx) => idx !== rowIndex),
    }));
  };

  const handleUpdateCell = (rowIndex: number, colIndex: number, value: string) => {
    setDocState((prev) => ({
      ...prev,
      rows: prev.rows.map((row, rIdx) =>
        rIdx === rowIndex
          ? {
              ...row,
              cells: row.cells.map((cell, cIdx) =>
                cIdx === colIndex ? value : cell
              ),
            }
          : row
      ),
    }));
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    try {
      await exportAdminReportToDocx(docState);
      onNotify(`Đã xuất tệp Word (${docState.fileNameBase}.docx) với đường gạch ngang dạng Shapes.`);
    } catch (err) {
      console.error(err);
      onNotify('Không thể xuất tệp Word (.docx). Vui lòng thử lại.', 'error');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleExportPdf = async () => {
    if (!previewSheetRef.current) {
      onNotify('Hãy mở khung xem trước A4 để xuất file PDF.', 'error');
      return;
    }
    setExportingPdf(true);
    try {
      await exportAdminReportToPdf(
        previewSheetRef.current,
        docState.orientation,
        docState.fileNameBase
      );
      onNotify(`Đã xuất tệp PDF (${docState.fileNameBase}.pdf).`);
    } catch (err) {
      console.error(err);
      onNotify('Không thể tạo tệp PDF. Bạn có thể dùng nút "In trực tiếp" để lưu PDF.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrint = () => {
    if (viewMode === 'EDIT') {
      setViewMode('PREVIEW');
      setTimeout(() => window.print(), 150);
    } else {
      window.print();
    }
  };

  const isLandscape = docState.orientation === 'landscape';

  const templateButtons: { key: ReportTemplateKey; label: string }[] = [
    { key: 'SALINITY', label: 'Độ mặn & Kịch bản' },
    { key: 'IRRIGATION', label: 'Thủy lợi' },
    { key: 'DAMAGE', label: 'Thiệt hại TT 43/2015' },
    ...(!isTruongAp ? [{ key: 'PCTT' as const, label: 'Quỹ PCTT 2026' }] : []),
    { key: 'CUSTOM', label: 'Tự lập bảng mới' },
  ];

  return (
    <div className="space-y-5">
      {/* Top Toolbar (Hidden when printing) */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Lập bảng &amp; In báo cáo Văn bản hành chính
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Thể thức Nghị định 30/2020/NĐ-CP: tiêu đề căn giữa đồng trục, cơ quan chủ quản, đường kẻ ngang bằng Shapes (không dùng underline), xuất trực tiếp <strong className="font-mono">.docx</strong> và <strong className="font-mono">.pdf</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingDocx}
            onClick={() => void handleExportDocx()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            {exportingDocx ? 'Đang tạo Word...' : 'Xuất Word (.docx)'}
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            {exportingPdf ? 'Đang xuất PDF...' : 'Xuất PDF (.pdf)'}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            In trực tiếp
          </button>
        </div>
      </div>

      {/* Template Picker & View Switcher Bar (Hidden when printing) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 mr-1">
            Nguồn dữ liệu:
          </span>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {templateButtons.map((btn) => (
              <button
                key={btn.key}
                type="button"
                disabled={loadingSource}
                onClick={() => void loadTemplateFromFirestore(btn.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  templateKey === btn.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {templateKey !== 'CUSTOM' && (
            <button
              type="button"
              disabled={loadingSource}
              onClick={() => void loadTemplateFromFirestore(templateKey)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
              title="Tải lại dữ liệu mới nhất từ Firestore"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSource ? 'animate-spin' : ''}`} />
              Đồng bộ dữ liệu
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['portrait', 'A4 Dọc'],
                ['landscape', 'A4 Ngang'],
              ] as [PageOrientation, string][]
            ).map(([orient, label]) => (
              <button
                key={orient}
                type="button"
                onClick={() => updateField('orientation', orient)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  docState.orientation === orient
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('EDIT')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'EDIT'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <PencilLine className="w-3.5 h-3.5" />
              Soạn thảo
            </button>
            <button
              type="button"
              onClick={() => setViewMode('SPLIT')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'SPLIT'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Song song
            </button>
            <button
              type="button"
              onClick={() => setViewMode('PREVIEW')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'PREVIEW'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Xem bản in A4
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div
        className={`grid grid-cols-1 gap-6 items-start ${
          viewMode === 'SPLIT' ? '2xl:grid-cols-12' : ''
        }`}
      >
        {/* LEFT PANE: ADMINISTRATIVE METADATA & TABLE BUILDER */}
        {viewMode !== 'PREVIEW' && (
          <div
            className={`no-print space-y-5 ${
              viewMode === 'SPLIT' ? '2xl:col-span-5' : ''
            }`}
          >
            {/* Section 1: Header & Title Metadata */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                1. Quốc hiệu, Cơ quan chủ quản &amp; Tiêu đề văn bản
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cơ quan chủ quản (dòng trên)
                  </label>
                  <input
                    type="text"
                    value={docState.superiorAgency}
                    onChange={(e) => updateField('superiorAgency', e.target.value)}
                    placeholder="ỦY BAN NHÂN DÂN XÃ CHÂU HƯNG"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cơ quan ban hành (in đậm + gạch Shape)
                  </label>
                  <input
                    type="text"
                    value={docState.issuingAgency}
                    onChange={(e) => updateField('issuingAgency', e.target.value)}
                    placeholder="PHÒNG KINH TẾ VÀ NÔNG NGHIỆP"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số và ký hiệu văn bản
                  </label>
                  <input
                    type="text"
                    value={docState.documentNumber}
                    onChange={(e) => updateField('documentNumber', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Địa danh &amp; Ngày tháng năm
                  </label>
                  <input
                    type="text"
                    value={docState.locationDate}
                    onChange={(e) => updateField('locationDate', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên loại văn bản
                  </label>
                  <input
                    type="text"
                    value={docState.documentType}
                    onChange={(e) => updateField('documentType', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trích yếu nội dung (căn giữa đồng trục + gạch Shape)
                  </label>
                  <input
                    type="text"
                    value={docState.subject}
                    onChange={(e) => updateField('subject', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kính gửi
                </label>
                <input
                  type="text"
                  value={docState.recipientLine}
                  onChange={(e) => updateField('recipientLine', e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nội dung mở đầu / Nhận định chung
                </label>
                <textarea
                  rows={3}
                  value={docState.openingText}
                  onChange={(e) => updateField('openingText', e.target.value)}
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            {/* Section 2: Interactive Table Builder */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  2. Lập bảng số liệu ({docState.columns.length} cột · {docState.rows.length} dòng)
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAddColumn}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm cột
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddRow(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm dòng
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddRow(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    + Dòng tổng cộng
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tiêu đề bảng (căn giữa)
                </label>
                <input
                  type="text"
                  value={docState.tableTitle}
                  onChange={(e) => updateField('tableTitle', e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              {/* Editable Spreadsheet Grid */}
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      {docState.columns.map((col, cIdx) => (
                        <th key={col.id} className="p-2 border-r border-slate-200 min-w-[115px]">
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={col.label}
                              onChange={(e) =>
                                handleUpdateColumn(cIdx, { label: e.target.value })
                              }
                              className="w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded focus:outline-none focus:border-emerald-700"
                            />
                            <div className="flex items-center justify-between gap-1">
                              <select
                                value={col.align}
                                onChange={(e) =>
                                  handleUpdateColumn(cIdx, {
                                    align: e.target.value as ColumnAlign,
                                  })
                                }
                                className="text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-slate-600"
                              >
                                <option value="left">Trái</option>
                                <option value="center">Giữa</option>
                                <option value="right">Phải</option>
                              </select>
                              {docState.columns.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveColumn(cIdx)}
                                  className="p-0.5 text-slate-400 hover:text-red-700 cursor-pointer"
                                  title="Xóa cột"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </th>
                      ))}
                      <th className="p-2 w-10 text-center text-slate-400">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {docState.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={docState.columns.length + 1}
                          className="p-6 text-center text-slate-500"
                        >
                          Chưa có dòng dữ liệu. Nhấn &ldquo;Thêm dòng&rdquo; hoặc đồng bộ từ Firestore.
                        </td>
                      </tr>
                    ) : (
                      docState.rows.map((row, rIdx) => (
                        <tr
                          key={row.id}
                          className={row.isSummary ? 'bg-slate-50 font-semibold' : 'bg-white'}
                        >
                          {docState.columns.map((col, cIdx) => (
                            <td key={col.id} className="p-1.5 border-r border-slate-200">
                              <input
                                type="text"
                                value={row.cells[cIdx] ?? ''}
                                onChange={(e) =>
                                  handleUpdateCell(rIdx, cIdx, e.target.value)
                                }
                                className={`w-full px-2 py-1 text-xs border border-transparent hover:border-slate-300 focus:border-emerald-700 focus:bg-white rounded focus:outline-none bg-transparent ${
                                  row.isSummary ? 'font-bold' : ''
                                }`}
                              />
                            </td>
                          ))}
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(rIdx)}
                              className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                              title="Xóa dòng"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 3: Closing, Distribution & Signer */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                3. Kết luận, Nơi nhận &amp; Ký ban hành
              </h3>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Đề xuất / Kết luận
                </label>
                <textarea
                  rows={2}
                  value={docState.closingText}
                  onChange={(e) => updateField('closingText', e.target.value)}
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nơi nhận (mỗi dòng 1 mục)
                  </label>
                  <textarea
                    rows={4}
                    value={docState.distributionList.join('\n')}
                    onChange={(e) =>
                      updateField('distributionList', e.target.value.split('\n'))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Quyền hạn ký (tùy chọn, vd: KT. CHỦ TỊCH)
                    </label>
                    <input
                      type="text"
                      value={docState.signerAuthority}
                      onChange={(e) => updateField('signerAuthority', e.target.value)}
                      placeholder="Để trống nếu ký trực tiếp"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Chức vụ người ký
                    </label>
                    <input
                      type="text"
                      value={docState.signerTitle}
                      onChange={(e) => updateField('signerTitle', e.target.value)}
                      placeholder="TRƯỞNG PHÒNG"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Họ và tên người ký
                    </label>
                    <input
                      type="text"
                      value={docState.signerName}
                      onChange={(e) => updateField('signerName', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên tệp khi tải về (.docx / .pdf)
                </label>
                <input
                  type="text"
                  value={docState.fileNameBase}
                  onChange={(e) => updateField('fileNameBase', e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>
          </div>
        )}

        {/* RIGHT PANE: LIVE A4 ADMINISTRATIVE DOCUMENT PREVIEW (Decree 30/2020) */}
        {viewMode !== 'EDIT' && (
          <div
            className={`${
              viewMode === 'SPLIT' ? '2xl:col-span-7' : ''
            } overflow-x-auto pb-4`}
          >
            <div className="no-print mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>
                Bản xem trước chuẩn A4 ({isLandscape ? 'Ngang 297×210mm' : 'Dọc 210×297mm'}) · Times New Roman · Đường gạch ngang bằng Shape
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <Download className="w-3.5 h-3.5" />
                Khớp định dạng xuất Word &amp; PDF
              </span>
            </div>

            {/* Actual A4 Sheet rendered in pure hex colors & SVG shapes for 100% crisp PDF & Print */}
            <div
              ref={previewSheetRef}
              className="print-only-sheet font-admin-serif bg-white text-black border border-slate-300 mx-auto"
              style={{
                width: isLandscape ? '1060px' : '794px',
                minHeight: isLandscape ? '748px' : '1123px',
                paddingTop: '68px',
                paddingBottom: '68px',
                paddingLeft: isLandscape ? '68px' : '106px',
                paddingRight: isLandscape ? '68px' : '56px',
                color: '#000000',
                backgroundColor: '#ffffff',
                lineHeight: 1.4,
              }}
            >
              {/* 1. Official 2-Column Coaxial Centered Header */}
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  marginBottom: '18px',
                }}
              >
                <tbody>
                  <tr>
                    {/* Left Column: Cơ quan chủ quản + Cơ quan ban hành + Shape Line + Số ký hiệu */}
                    <td
                      style={{
                        width: '43%',
                        verticalAlign: 'top',
                        textAlign: 'center',
                        paddingRight: '8px',
                      }}
                    >
                      {docState.superiorAgency.trim() && (
                        <div
                          style={{
                            fontSize: '15px',
                            fontWeight: 400,
                            textTransform: 'uppercase',
                            lineHeight: 1.3,
                          }}
                        >
                          {docState.superiorAgency}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: '15px',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          lineHeight: 1.3,
                          marginTop: '2px',
                        }}
                      >
                        {docState.issuingAgency}
                      </div>
                      <CoaxialShapeLine
                        widthPx={136}
                        strokePx={1}
                        className="my-1"
                      />
                      <div style={{ fontSize: '16px', marginTop: '6px' }}>
                        {docState.documentNumber}
                      </div>
                    </td>

                    {/* Right Column: Quốc hiệu + Tiêu ngữ + Shape Line + Địa danh ngày tháng */}
                    <td
                      style={{
                        width: '57%',
                        verticalAlign: 'top',
                        textAlign: 'center',
                        paddingLeft: '8px',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '15px',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          lineHeight: 1.3,
                        }}
                      >
                        CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                      </div>
                      <div
                        style={{
                          fontSize: '16.5px',
                          fontWeight: 700,
                          lineHeight: 1.3,
                          marginTop: '2px',
                        }}
                      >
                        Độc lập - Tự do - Hạnh phúc
                      </div>
                      <CoaxialShapeLine
                        widthPx={204}
                        strokePx={1.2}
                        className="my-1"
                      />
                      <div
                        style={{
                          fontSize: '16px',
                          fontStyle: 'italic',
                          marginTop: '6px',
                        }}
                      >
                        {docState.locationDate}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* 2. Coaxial Centered Document Type, Subject & Shape Divider */}
              <div style={{ textAlign: 'center', marginTop: '14px', marginBottom: '14px' }}>
                <div
                  style={{
                    fontSize: '18.5px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.2px',
                  }}
                >
                  {docState.documentType}
                </div>
                <div
                  style={{
                    fontSize: '17px',
                    fontWeight: 700,
                    marginTop: '4px',
                    maxWidth: '88%',
                    marginLeft: 'auto',
                    marginRight: 'auto',
                  }}
                >
                  {docState.subject}
                </div>
                <CoaxialShapeLine
                  widthPx={168}
                  strokePx={1}
                  className="mt-2"
                />
              </div>

              {/* 3. Kính gửi */}
              {docState.recipientLine.trim() && (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '16.5px',
                    marginBottom: '12px',
                  }}
                >
                  {docState.recipientLine}
                </div>
              )}

              {/* 4. Opening Paragraphs */}
              {docState.openingText
                .split('\n')
                .filter((p) => p.trim().length > 0)
                .map((para, idx) => (
                  <p
                    key={idx}
                    style={{
                      fontSize: '16.5px',
                      textAlign: 'justify',
                      textIndent: '36px',
                      marginBottom: '8px',
                    }}
                  >
                    {para}
                  </p>
                ))}

              {/* 5. Table Title & Bordered Administrative Table */}
              {docState.tableTitle.trim() && (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '16px',
                    fontWeight: 700,
                    marginTop: '14px',
                    marginBottom: '8px',
                  }}
                >
                  {docState.tableTitle}
                </div>
              )}

              {docState.columns.length > 0 && (
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '14px',
                    marginBottom: '14px',
                  }}
                >
                  <thead>
                    <tr>
                      {docState.columns.map((col) => (
                        <th
                          key={col.id}
                          style={{
                            border: '1px solid #000000',
                            padding: '6px 7px',
                            textAlign: 'center',
                            fontWeight: 700,
                            backgroundColor: '#f1f5f9',
                            width: col.widthPercent
                              ? `${col.widthPercent}%`
                              : undefined,
                          }}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {docState.rows.map((row) => (
                      <tr
                        key={row.id}
                        style={{
                          backgroundColor: row.isSummary ? '#f8fafc' : '#ffffff',
                          fontWeight: row.isSummary ? 700 : 400,
                        }}
                      >
                        {docState.columns.map((col, cIdx) => (
                          <td
                            key={col.id}
                            style={{
                              border: '1px solid #000000',
                              padding: '5px 7px',
                              textAlign: col.align,
                              verticalAlign: 'middle',
                            }}
                          >
                            {row.cells[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* 6. Closing Paragraphs */}
              {docState.closingText
                .split('\n')
                .filter((p) => p.trim().length > 0)
                .map((para, idx) => (
                  <p
                    key={idx}
                    style={{
                      fontSize: '16.5px',
                      textAlign: 'justify',
                      textIndent: '36px',
                      marginBottom: '8px',
                    }}
                  >
                    {para}
                  </p>
                ))}

              {/* 7. Bottom 2-Column Distribution & Coaxial Signature Block */}
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  marginTop: '22px',
                }}
              >
                <tbody>
                  <tr>
                    <td
                      style={{
                        width: '48%',
                        verticalAlign: 'top',
                        textAlign: 'left',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 700,
                          fontStyle: 'italic',
                          marginBottom: '3px',
                        }}
                      >
                        Nơi nhận:
                      </div>
                      {docState.distributionList
                        .filter((d) => d.trim().length > 0)
                        .map((item, idx) => (
                          <div key={idx} style={{ fontSize: '13.5px', lineHeight: 1.35 }}>
                            {item.trim().startsWith('-') ? item.trim() : `- ${item.trim()}`}
                          </div>
                        ))}
                    </td>
                    <td
                      style={{
                        width: '52%',
                        verticalAlign: 'top',
                        textAlign: 'center',
                      }}
                    >
                      {docState.signerAuthority.trim() && (
                        <div
                          style={{
                            fontSize: '16px',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                          }}
                        >
                          {docState.signerAuthority}
                        </div>
                      )}
                      {docState.signerTitle.trim() && (
                        <div
                          style={{
                            fontSize: '16px',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                          }}
                        >
                          {docState.signerTitle}
                        </div>
                      )}
                      <div style={{ height: '82px' }} />
                      {docState.signerName.trim() && (
                        <div style={{ fontSize: '16.5px', fontWeight: 700 }}>
                          {docState.signerName}
                        </div>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
