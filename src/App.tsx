import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ClipboardList,
  Droplets,
  Landmark,
  LogOut,
  MapPin,
  Menu,
  Printer,
  Sprout,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { SalinityScenarioTab } from './components/SalinityScenarioTab';
import { IrrigationAgriTab } from './components/IrrigationAgriTab';
import { DamageReportsTab } from './components/DamageReportsTab';
import { PcttFundTab } from './components/PcttFundTab';
import { AdminReportTab } from './components/AdminReportTab';
import { HamletsTab } from './components/HamletsTab';
import { UserManagementTab } from './components/UserManagementTab';
import { useHamlets } from './hooks/useHamlets';
import { initializeSampleDataIfEmpty } from './lib/seedData';
import { AppTabId, ROLE_LABELS } from './types';

interface NavItem {
  id: AppTabId;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
}

function DashboardShell() {
  const { status, profile, logout, switchAccount } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTabId>('salinity');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const seededForUidRef = useRef<string | null>(null);
  const { hamlets, hamletNames, loading: hamletsLoading } = useHamlets(
    status === 'AUTHORIZED'
  );

  const notify = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 4200);
  }, []);

  useEffect(() => {
    if (status === 'AUTHORIZED' && profile && seededForUidRef.current !== profile.uid) {
      seededForUidRef.current = profile.uid;
      void initializeSampleDataIfEmpty(profile).then((seeded) => {
        if (seeded) {
          notify('Đã khởi tạo dữ liệu mẫu ban đầu cho Xã Châu Hưng trên Firestore.');
        }
      });
    }
  }, [status, profile, notify]);

  const navItems: NavItem[] = useMemo(() => {
    if (!profile) return [];
    const items: NavItem[] = [
      {
        id: 'salinity',
        label: 'Độ mặn & Kịch bản',
        breadcrumb: 'Độ mặn & Kịch bản sông Cửa Đại',
        icon: Droplets,
      },
      {
        id: 'irrigation',
        label: 'Thủy lợi & Nông nghiệp',
        breadcrumb: 'Thủy lợi & Khuyến cáo nông nghiệp',
        icon: Sprout,
      },
      {
        id: 'damage',
        label: 'Thiệt hại TT 43/2015',
        breadcrumb: 'Thống kê thiệt hại TT 43/2015',
        icon: ClipboardList,
      },
    ];

    // Tab 4 (Quỹ PCTT) is strictly hidden from TRUONG_AP
    if (profile.role !== 'TRUONG_AP') {
      items.push({
        id: 'pctt',
        label: 'Quỹ PCTT',
        breadcrumb: 'Theo dõi thu Quỹ PCTT 2026',
        icon: Landmark,
      });
    }

    // Lập bảng & In báo cáo hành chính (.docx / .pdf)
    items.push({
      id: 'reports',
      label: 'Lập bảng & In báo cáo',
      breadcrumb: 'Lập bảng & In báo cáo văn bản hành chính',
      icon: Printer,
    });

    // Danh mục Ấp (manageable by SUPER_ADMIN, ADMIN_LANH_DAO, PHONG_KINH_TE; viewable by others)
    items.push({
      id: 'hamlets',
      label: 'Danh mục Ấp',
      breadcrumb: 'Quản lý danh mục tên ấp thực tế',
      icon: MapPin,
    });

    // Super Admin User Management ONLY for hardcoded SUPER_ADMIN
    if (profile.isSuperAdmin) {
      items.push({
        id: 'users',
        label: 'Quản trị người dùng',
        breadcrumb: 'Quản trị tài khoản & Phân quyền',
        icon: Users,
      });
    }

    return items;
  }, [profile]);

  useEffect(() => {
    if (navItems.length > 0 && !navItems.some((item) => item.id === activeTab)) {
      setActiveTab('salinity');
    }
  }, [navItems, activeTab]);

  if (status === 'LOADING') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-700 text-white flex items-center justify-center mx-auto">
            <Waves className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-700">
            Đang kiểm tra xác thực &amp; phân quyền hệ thống...
          </p>
        </div>
      </div>
    );
  }

  if (status !== 'AUTHORIZED' || !profile) {
    return <LoginScreen />;
  }

  const activeNav = navItems.find((item) => item.id === activeTab) || navItems[0];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0">
          <Waves className="w-5 h-5 text-white" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-white truncate">
            Xã Châu Hưng
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            Phòng Kinh tế &amp; Nông nghiệp
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Điều hướng chính">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isCurrent = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                isCurrent
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white truncate">
            {profile.fullName}
          </div>
          <div className="text-[11px] text-emerald-400 truncate mt-0.5">
            {ROLE_LABELS[profile.role]}
          </div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5">
            {profile.unit}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void switchAccount()}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Đổi tài khoản
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-red-200 bg-red-950/60 hover:bg-red-900/70 border border-red-900/60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:block w-[260px] shrink-0 bg-[#0F172A] text-white sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[260px] max-w-[82vw] bg-[#0F172A] text-white h-full z-10 flex flex-col">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Đóng thanh điều hướng"
              className="absolute top-4 right-3 p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left + Account summary on right */}
        <header className="no-print h-14 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                Xã Châu Hưng, Vĩnh Long
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {activeNav?.breadcrumb}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 text-xs text-slate-600">
            <span className="hidden xl:inline font-mono text-slate-500 truncate max-w-[200px]">
              {profile.email}
            </span>
            <span className="hidden xl:inline text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="hidden md:inline font-semibold text-emerald-800 whitespace-nowrap">
              {ROLE_LABELS[profile.role]}
            </span>
            <button
              type="button"
              onClick={() => void switchAccount()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Chuyển sang tài khoản Google khác"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Đổi tài khoản</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Đăng xuất khỏi hệ thống"
            >
              <LogOut className="w-3.5 h-3.5" />
              Đăng xuất
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'salinity' && (
            <SalinityScenarioTab profile={profile} onNotify={notify} />
          )}
          {activeTab === 'irrigation' && (
            <IrrigationAgriTab
              profile={profile}
              hamletNames={hamletNames}
              onOpenHamlets={() => setActiveTab('hamlets')}
              onNotify={notify}
            />
          )}
          {activeTab === 'damage' && (
            <DamageReportsTab
              profile={profile}
              hamletNames={hamletNames}
              onOpenHamlets={() => setActiveTab('hamlets')}
              onNotify={notify}
            />
          )}
          {activeTab === 'pctt' && (
            <PcttFundTab profile={profile} onNotify={notify} />
          )}
          {activeTab === 'reports' && (
            <AdminReportTab profile={profile} onNotify={notify} />
          )}
          {activeTab === 'hamlets' && (
            <HamletsTab
              profile={profile}
              hamlets={hamlets}
              loading={hamletsLoading}
              onNotify={notify}
            />
          )}
          {activeTab === 'users' && profile.isSuperAdmin && (
            <UserManagementTab
              hamletNames={hamletNames}
              onOpenHamlets={() => setActiveTab('hamlets')}
              onNotify={notify}
            />
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="no-print px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-200 bg-white text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            Phòng Kinh tế &amp; Nông nghiệp — UBND Xã Châu Hưng, Tỉnh Vĩnh Long
          </span>
          <span>
            Hệ thống quản trị nội bộ · Dữ liệu lưu trữ bảo mật trên Cloud Firestore
          </span>
        </footer>
      </div>

      {/* Transient Feedback Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-lg border shadow-md flex items-center gap-2.5 text-xs font-medium ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-300 text-red-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <CheckCircle2
            className={`w-4 h-4 shrink-0 ${
              toast.tone === 'error' ? 'text-red-600' : 'text-emerald-400'
            }`}
          />
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <DashboardShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
