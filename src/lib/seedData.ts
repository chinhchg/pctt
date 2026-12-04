import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AuthProfile,
  COMMUNE_CODE,
  PCTT_DEADLINE_ISO,
  SCENARIO_PRESETS,
} from '../types';
import { db } from './firebase';

let seedingInFlight = false;

export async function initializeSampleDataIfEmpty(profile: AuthProfile): Promise<boolean> {
  if (seedingInFlight) return false;
  // Only Super Admin or leadership/economic office initializes baseline commune records
  if (
    !profile.isSuperAdmin &&
    profile.role !== 'ADMIN_LANH_DAO' &&
    profile.role !== 'PHONG_KINH_TE'
  ) {
    return false;
  }

  seedingInFlight = true;
  let seededSomething = false;

  try {
    // 1. system_state/active_scenario
    const scenarioRef = doc(db, 'system_state', 'active_scenario');
    const scenarioSnap = await getDoc(scenarioRef);
    if (!scenarioSnap.exists()) {
      const kb2 = SCENARIO_PRESETS[2];
      await setDoc(scenarioRef, {
        scenarioLevel: 2,
        title: kb2.title,
        boundary4PermilleKm: kb2.boundary4PermilleKm,
        boundary1PermilleKm: kb2.boundary1PermilleKm,
        note: 'Độ mặn sông Cửa Đại đang tăng theo kỳ triều cường. Các cống đầu mối đóng kín và theo dõi nguồn nước thô Nhà máy nước Long Định, Thới Lai.',
        updatedByEmail: profile.email,
        updatedByName: profile.fullName,
        updatedAt: serverTimestamp(),
      });
      seededSomething = true;
    }

    // 2. salinity_logs
    const salSnap = await getDocs(
      query(collection(db, 'salinity_logs'), where('communeCode', '==', COMMUNE_CODE), limit(1))
    );
    if (salSnap.empty) {
      const batch = writeBatch(db);
      const sampleLogs = [
        {
          id: 'sal_2026_03_10_01',
          measuredDate: '2026-03-10',
          measuredTime: '06:30',
          stationName: 'Vàm Đồn — Sông Cửa Đại',
          salinityPermille: 1.4,
          waterPlantImpact: 'NONE',
          tideState: 'BINH_THUONG',
          note: 'Độ mặn đầu đợt triều ở mức trung bình, mở cống lấy ngọt ngắn giờ.',
        },
        {
          id: 'sal_2026_03_11_01',
          measuredDate: '2026-03-11',
          measuredTime: '07:00',
          stationName: 'Cống Long Định',
          salinityPermille: 1.8,
          waterPlantImpact: 'LONG_DINH',
          tideState: 'TRIEU_CUONG',
          note: 'Độ mặn tiệm cận 2,0‰, nhà máy nước Long Định giảm công suất lấy nước thô.',
        },
        {
          id: 'sal_2026_03_12_01',
          measuredDate: '2026-03-12',
          measuredTime: '07:15',
          stationName: 'Cống Thới Lai — Cửa Đại',
          salinityPermille: 2.3,
          waterPlantImpact: 'THOI_LAI',
          tideState: 'TRIEU_CUONG',
          note: 'Vượt ngưỡng 2,0‰! Ảnh hưởng trực tiếp trạm bơm thô Nhà máy nước Thới Lai (9.460 m³/ngày).',
        },
        {
          id: 'sal_2026_03_13_01',
          measuredDate: '2026-03-13',
          measuredTime: '06:45',
          stationName: 'Cống Long Định — Cửa Đại',
          salinityPermille: 2.6,
          waterPlantImpact: 'BOTH',
          tideState: 'TRIEU_CUONG',
          note: 'Mặn đỉnh triều đạt 2,6‰. Đóng kín toàn bộ cống ven sông Cửa Đại; cảnh báo khẩn Long Định & Thới Lai.',
        },
        {
          id: 'sal_2026_03_14_01',
          measuredDate: '2026-03-14',
          measuredTime: '14:00',
          stationName: 'Cống Châu Thành (nội đồng)',
          salinityPermille: 0.7,
          waterPlantImpact: 'NONE',
          tideState: 'TRIEU_RONG',
          note: 'Kênh nội đồng giữ được nước ngọt dưới 1,0‰ nhờ đóng cống kịp thời.',
        },
      ];

      for (const item of sampleLogs) {
        batch.set(doc(db, 'salinity_logs', item.id), {
          measuredDate: item.measuredDate,
          measuredTime: item.measuredTime,
          stationName: item.stationName,
          salinityPermille: item.salinityPermille,
          waterPlantImpact: item.waterPlantImpact,
          tideState: item.tideState,
          note: item.note,
          communeCode: COMMUNE_CODE,
          recordedByEmail: profile.email,
          recordedByName: profile.fullName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      seededSomething = true;
    }

    // 3. irrigation_works
    const irrSnap = await getDocs(
      query(collection(db, 'irrigation_works'), where('communeCode', '==', COMMUNE_CODE), limit(1))
    );
    if (irrSnap.empty) {
      const batch = writeBatch(db);
      const sampleWorks = [
        {
          id: 'work_c01',
          code: 'C-01',
          name: 'Cống đầu mối Long Định',
          category: 'CONG',
          hamlet: 'Ấp Long Định',
          lengthMeters: 18,
          status: 'DANG_DONG_NGAN_MAN',
          gateStatus: 'Đóng kín ngăn mặn',
          lastInspectedDate: '2026-03-13',
          note: 'Cống ngăn mặn trọng điểm bảo vệ khu vực Nhà máy nước Long Định.',
        },
        {
          id: 'work_c02',
          code: 'C-02',
          name: 'Cống đập Thới Lai',
          category: 'CONG',
          hamlet: 'Ấp Thới Lai',
          lengthMeters: 22,
          status: 'DANG_DONG_NGAN_MAN',
          gateStatus: 'Đóng kín ngăn mặn',
          lastInspectedDate: '2026-03-13',
          note: 'Kiểm tra gioăng cao su kín nước, trực vận hành theo kỳ triều.',
        },
        {
          id: 'work_c03',
          code: 'C-14',
          name: 'Cống nội đồng Hưng Hòa',
          category: 'CONG',
          hamlet: 'Ấp Hưng Hòa',
          lengthMeters: 12,
          status: 'HOAT_DONG_TOT',
          gateStatus: 'Mở điều tiết nội đồng',
          lastInspectedDate: '2026-03-11',
          note: 'Điều tiết nước ngọt cho 120 ha vườn cây ăn trái.',
        },
        {
          id: 'work_kr01',
          code: 'KR-01',
          name: 'Kênh trục Châu Hưng — Hưng Nhơn',
          category: 'KENH_RACH',
          hamlet: 'Ấp Hưng Nhơn',
          lengthMeters: 4850,
          status: 'HOAT_DONG_TOT',
          gateStatus: 'Thông thoáng',
          lastInspectedDate: '2026-03-08',
          note: 'Đã nạo vét trục chính quý I/2026, trữ ngọt phục vụ tưới tiêu.',
        },
        {
          id: 'work_kr02',
          code: 'KR-19',
          name: 'Kênh rạch Tân Hưng — Phú Hưng',
          category: 'KENH_RACH',
          hamlet: 'Ấp Tân Hưng',
          lengthMeters: 3120,
          status: 'CAN_DUY_TU',
          gateStatus: 'Bồi lắng cục bộ',
          lastInspectedDate: '2026-03-05',
          note: 'Đề xuất nạo vét 650 m đoạn cuối tuyến trong quý II.',
        },
        {
          id: 'work_db01',
          code: 'DB-01',
          name: 'Tuyến đê bao ven sông Cửa Đại (đoạn Long Định — Thới Lai)',
          category: 'DE_BAO',
          hamlet: 'Ấp Long Định',
          lengthMeters: 4200,
          status: 'HOAT_DONG_TOT',
          gateStatus: 'Đạt cao trình thiết kế',
          lastInspectedDate: '2026-03-12',
          note: 'Gia cố mái taluy các điểm xung yếu trước kỳ triều cường tháng 3.',
        },
        {
          id: 'work_db02',
          code: 'DB-02',
          name: 'Đê bao nội đồng Ấp Hưng Thạnh',
          category: 'DE_BAO',
          hamlet: 'Ấp Hưng Thạnh',
          lengthMeters: 4300,
          status: 'CAN_DUY_TU',
          gateStatus: 'Sụt lún nhẹ 40m',
          lastInspectedDate: '2026-03-10',
          note: 'Đã cắm biển cảnh báo và lập dự toán gia cố cừ tràm.',
        },
      ];

      for (const w of sampleWorks) {
        batch.set(doc(db, 'irrigation_works', w.id), {
          code: w.code,
          name: w.name,
          category: w.category,
          hamlet: w.hamlet,
          lengthMeters: w.lengthMeters,
          status: w.status,
          gateStatus: w.gateStatus,
          lastInspectedDate: w.lastInspectedDate,
          note: w.note,
          communeCode: COMMUNE_CODE,
          updatedByEmail: profile.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      seededSomething = true;
    }

    // 4. agri_advisories
    const advSnap = await getDocs(
      query(collection(db, 'agri_advisories'), where('communeCode', '==', COMMUNE_CODE), limit(1))
    );
    if (advSnap.empty) {
      const batch = writeBatch(db);
      const sampleAdvisories = [
        {
          id: 'adv_2026_01',
          title: 'Khuyến cáo tưới tiết kiệm và đo mặn trước khi tưới vườn sầu riêng, chôm chôm',
          sector: 'Trồng trọt',
          urgency: 'KHAN_CAP',
          targetHamlets: 'Ấp Hưng Hòa, Ấp Long Định, Ấp Thới Lai',
          effectiveDate: '2026-03-13',
          content:
            'Độ mặn trên sông Cửa Đại đã vượt 2,0‰. Nhà vườn tuyệt đối không lấy nước trực tiếp khi độ mặn vượt 0,5‰ đối với sầu riêng và 0,8‰ đối với cây có múi. Ưu tiên phủ gốc bằng rơm rạ, tưới nhỏ giọt từ ao trữ ngọt và bổ sung kali, canxi tăng sức chống chịu.',
        },
        {
          id: 'adv_2026_02',
          title: 'Đảm bảo nước uống hợp vệ sinh và phòng chống sốc nhiệt cho đàn gia súc, gia cầm',
          sector: 'Chăn nuôi',
          urgency: 'CANH_BAO',
          targetHamlets: 'Toàn xã Châu Hưng',
          effectiveDate: '2026-03-12',
          content:
            'Các hộ chăn nuôi chủ động trữ nước ngọt sạch trong bồn kín, không dùng nước nhiễm mặn cho heo và gia cầm uống. Bổ sung điện giải, vitamin C vào buổi trưa nắng nóng và tiêm phòng đầy đủ vắc-xin tụ huyết trùng, cúm gia cầm.',
        },
        {
          id: 'adv_2026_03',
          title: 'Quản lý độ mặn ao nuôi thủy sản nước ngọt và gia cố bờ bao tránh thất thoát',
          sector: 'Thủy sản',
          urgency: 'THONG_THUONG',
          targetHamlets: 'Ấp Hưng Nhơn, Ấp Tân Hưng, Ấp Phú Hưng',
          effectiveDate: '2026-03-10',
          content:
            'Kiểm tra độ mặn, pH và kiềm hai lần mỗi ngày trước khi cấp bổ sung nước vào ao cá tra, cá điêu hồng. Duy trì mực nước ao từ 1,4 m trở lên, tăng cường quạt nước ban đêm và hạn chế thay nước khi đỉnh triều mặn.',
        },
      ];

      for (const a of sampleAdvisories) {
        batch.set(doc(db, 'agri_advisories', a.id), {
          title: a.title,
          sector: a.sector,
          urgency: a.urgency,
          content: a.content,
          targetHamlets: a.targetHamlets,
          effectiveDate: a.effectiveDate,
          communeCode: COMMUNE_CODE,
          authorEmail: profile.email,
          authorName: profile.fullName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      seededSomething = true;
    }

    // 5. damage_reports (using real 3-step transitions so security rules are 100% respected)
    const dmgSnap = await getDocs(
      query(collection(db, 'damage_reports'), where('communeCode', '==', COMMUNE_CODE), limit(1))
    );
    if (dmgSnap.empty) {
      const rep1Ref = doc(db, 'damage_reports', 'rep_tt43_2026_001');
      await setDoc(rep1Ref, {
        reportCode: 'TH43-2026-001',
        reportDate: '2026-03-11',
        hamlet: 'Ấp Long Định',
        disasterType: 'Xâm nhập mặn',
        sector: 'Trồng trọt',
        affectedAreaOrQty: '4,2 ha sầu riêng giai đoạn nuôi trái',
        damageRatePercent: 45,
        estimatedLossVnd: 320000000,
        description: 'Nước mặn xâm nhập cục bộ qua đoạn cống rò rỉ làm cháy lá, rụng trái non tại 07 hộ dân.',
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

      // Step 2 & Step 3 transitions only if current role is allowed
      if (profile.isSuperAdmin || profile.role === 'PHONG_KINH_TE') {
        await updateDoc(rep1Ref, {
          status: 'DA_THAM_DINH',
          verifiedByEmail: profile.email,
          verifiedByName: profile.fullName,
          verificationNote: 'Đã kiểm tra thực địa cùng Trưởng ấp Long Định, số liệu phù hợp TT 43/2015.',
          updatedAt: serverTimestamp(),
        });
      }
      if (profile.isSuperAdmin) {
        await updateDoc(rep1Ref, {
          status: 'DA_DUYET',
          approvedByEmail: profile.email,
          approvedByName: profile.fullName,
          approvalNote: 'Thống nhất phê duyệt đưa vào báo cáo tổng hợp gửi Ban chỉ huy PCTT Tỉnh Vĩnh Long.',
          updatedAt: serverTimestamp(),
        });
      }

      const rep2Ref = doc(db, 'damage_reports', 'rep_tt43_2026_002');
      await setDoc(rep2Ref, {
        reportCode: 'TH43-2026-002',
        reportDate: '2026-03-12',
        hamlet: 'Ấp Hưng Hòa',
        disasterType: 'Xâm nhập mặn',
        sector: 'Trồng trọt',
        affectedAreaOrQty: '6,8 ha lúa Đông Xuân giai đoạn trổ',
        damageRatePercent: 35,
        estimatedLossVnd: 145000000,
        description: 'Thiếu nước ngọt tưới bổ sung kéo dài làm giảm tỷ lệ hạt chắc trên cánh đồng ven kênh.',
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
      if (profile.isSuperAdmin || profile.role === 'PHONG_KINH_TE') {
        await updateDoc(rep2Ref, {
          status: 'DA_THAM_DINH',
          verifiedByEmail: profile.email,
          verifiedByName: profile.fullName,
          verificationNote: 'Đã đối chiếu diện tích thực tế và lập biên bản hiện trường, trình Lãnh đạo phê duyệt.',
          updatedAt: serverTimestamp(),
        });
      }

      const rep3Ref = doc(db, 'damage_reports', 'rep_tt43_2026_003');
      await setDoc(rep3Ref, {
        reportCode: 'TH43-2026-003',
        reportDate: '2026-03-13',
        hamlet: 'Ấp Thới Lai',
        disasterType: 'Sạt lở bờ sông',
        sector: 'Thủy lợi & Hạ tầng',
        affectedAreaOrQty: '35 m bờ bao ven rạch Thới Lai',
        damageRatePercent: 60,
        estimatedLossVnd: 210000000,
        description: 'Sạt lở chân taluy sau triều cường rút nhanh, đe dọa 15 ha vườn cây ăn trái phía trong.',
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
      seededSomething = true;
    }

    // 6. pctt_fund
    const pcttSnap = await getDocs(
      query(collection(db, 'pctt_fund'), where('communeCode', '==', COMMUNE_CODE), limit(1))
    );
    if (pcttSnap.empty) {
      const batch = writeBatch(db);
      const samplePctt = [
        {
          id: 'pctt_2026_01',
          taxCode: '1501084219',
          taxpayerName: 'Công ty TNHH MTV Vật tư Nông nghiệp Châu Hưng',
          taxpayerType: 'Doanh nghiệp',
          hamletOrAddress: 'Ấp Châu Thành, Xã Châu Hưng',
          amountDueVnd: 12500000,
          amountPaidVnd: 12500000,
          status: 'Đã nộp',
          receiptNumber: 'BL-2026/00142',
          paidDate: '2026-02-24',
          note: 'Đã nộp đủ nghĩa vụ năm 2026 qua Kho bạc Nhà nước.',
        },
        {
          id: 'pctt_2026_02',
          taxCode: '1501129834',
          taxpayerName: 'HTX Cây ăn trái đặc sản Long Định',
          taxpayerType: 'Doanh nghiệp',
          hamletOrAddress: 'Ấp Long Định, Xã Châu Hưng',
          amountDueVnd: 6800000,
          amountPaidVnd: 6800000,
          status: 'Đã nộp',
          receiptNumber: 'BL-2026/00168',
          paidDate: '2026-03-04',
          note: 'Hoàn thành sớm trước hạn.',
        },
        {
          id: 'pctt_2026_03',
          taxCode: '1500984512',
          taxpayerName: 'Doanh nghiệp Tư nhân Xay xát Lương thực Hưng Hòa',
          taxpayerType: 'Doanh nghiệp',
          hamletOrAddress: 'Ấp Hưng Hòa, Xã Châu Hưng',
          amountDueVnd: 9200000,
          amountPaidVnd: 0,
          status: 'Chưa nộp',
          receiptNumber: '',
          paidDate: '',
          note: 'Đã gửi thông báo đôn đốc lần 1, hạn chót 30/11/2026.',
        },
        {
          id: 'pctt_2026_04',
          taxCode: '8420917365',
          taxpayerName: 'Cơ sở Thu mua Nông sản Minh Phát',
          taxpayerType: 'Hộ kinh doanh',
          hamletOrAddress: 'Ấp Thới Lai, Xã Châu Hưng',
          amountDueVnd: 2400000,
          amountPaidVnd: 0,
          status: 'Chưa nộp',
          receiptNumber: '',
          paidDate: '',
          note: 'Cam kết nộp trong quý II/2026.',
        },
        {
          id: 'pctt_2026_05',
          taxCode: '1501043321',
          taxpayerName: 'Công ty TNHH Chế biến Thủy sản Tân Hưng',
          taxpayerType: 'Doanh nghiệp',
          hamletOrAddress: 'Ấp Tân Hưng, Xã Châu Hưng',
          amountDueVnd: 5500000,
          amountPaidVnd: 0,
          status: 'Tạm ngừng/Giải thể',
          receiptNumber: '',
          paidDate: '',
          note: 'Có xác nhận tạm ngừng kinh doanh từ Chi cục Thuế.',
        },
        {
          id: 'pctt_2026_06',
          taxCode: '1501157789',
          taxpayerName: 'Công ty TNHH Xây dựng Cầu đường Phú Hưng',
          taxpayerType: 'Doanh nghiệp',
          hamletOrAddress: 'Ấp Phú Hưng, Xã Châu Hưng',
          amountDueVnd: 8000000,
          amountPaidVnd: 0,
          status: 'Chuyển địa bàn',
          receiptNumber: '',
          paidDate: '',
          note: 'Đã chuyển trụ sở về TP. Vĩnh Long từ tháng 01/2026.',
        },
      ];

      for (const p of samplePctt) {
        batch.set(doc(db, 'pctt_fund', p.id), {
          taxCode: p.taxCode,
          taxpayerName: p.taxpayerName,
          taxpayerType: p.taxpayerType,
          hamletOrAddress: p.hamletOrAddress,
          amountDueVnd: p.amountDueVnd,
          amountPaidVnd: p.amountPaidVnd,
          status: p.status,
          receiptNumber: p.receiptNumber,
          paidDate: p.paidDate,
          fiscalYear: 2026,
          deadlineDate: PCTT_DEADLINE_ISO,
          note: p.note,
          communeCode: COMMUNE_CODE,
          updatedByEmail: profile.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      seededSomething = true;
    }

    // 7. Sample staff directory entries (ONLY when Super Admin first opens the app and users is empty)
    if (profile.isSuperAdmin) {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(1)));
      if (usersSnap.empty) {
        const batch = writeBatch(db);
        const sampleUsers = [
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

        for (const u of sampleUsers) {
          batch.set(doc(db, 'users', u.email), {
            ...u,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        seededSomething = true;
      }
    }

    return seededSomething;
  } catch (err) {
    console.warn('Sample data initialization skipped or partial:', err);
    return seededSomething;
  } finally {
    seedingInFlight = false;
  }
}
