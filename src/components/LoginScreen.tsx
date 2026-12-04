import { useState } from 'react';
import {
  AlertCircle,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Waves,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SUPER_ADMIN_EMAIL } from '../types';

const HERO_IMAGE_PATH = '/src/assets/images/chau_hung_mekong_waterways_1796394607478.jpg';

export function LoginScreen() {
  const { status, firebaseUser, authError, signInWithGoogle, logout, recheckAccess } =
    useAuth();
  const [imgFailed, setImgFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const isDenied =
    status === 'DENIED_NOT_REGISTERED' ||
    status === 'DENIED_INACTIVE' ||
    status === 'DENIED_UNVERIFIED';

  return (
    <div className="min-h-screen bg-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Visual / Editorial Column */}
      <div className="relative lg:col-span-7 bg-[#0F172A] text-white flex flex-col justify-between overflow-hidden min-h-[280px] lg:min-h-screen">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE_PATH}
            alt="Hệ thống kênh rạch và cống thủy lợi Xã Châu Hưng, Tỉnh Vĩnh Long"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A] via-[#0F172A]/65 to-[#0F172A]/40" />

        <div className="relative z-10 p-8 lg:p-12 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-600/90 flex items-center justify-center shrink-0">
            <Waves className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-emerald-300">
              Ủy ban nhân dân Xã Châu Hưng · Tỉnh Vĩnh Long
            </p>
            <p className="text-sm font-semibold text-white">
              Phòng Kinh tế &amp; Nông nghiệp
            </p>
          </div>
        </div>

        <div className="relative z-10 p-8 lg:p-12 max-w-2xl">
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            Hệ thống điều hành Phòng chống thiên tai &amp; Quản trị nông nghiệp
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-200 leading-relaxed max-w-xl">
            Theo dõi diễn biến độ mặn sông Cửa Đại, vận hành 55 cống thủy lợi và 76 tuyến kênh rạch, tổng hợp thiệt hại theo Thông tư 43/2015 và quản lý Quỹ Phòng chống thiên tai trên địa bàn xã.
          </p>

          <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-6 text-left">
            <div>
              <div className="text-xl font-semibold font-mono tabular-nums text-white">
                55 cống
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                Hạ tầng ngăn mặn
              </div>
            </div>
            <div>
              <div className="text-xl font-semibold font-mono tabular-nums text-white">
                104.639 m
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                76 tuyến kênh rạch
              </div>
            </div>
            <div>
              <div className="text-xl font-semibold font-mono tabular-nums text-white">
                12.340 m³
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                Long Định &amp; Thới Lai/ngày
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          {!isDenied ? (
            <>
              <p className="text-xs font-medium text-emerald-700 mb-2">
                Cổng nội bộ dành cho cán bộ xã &amp; đơn vị phối hợp
              </p>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Đăng nhập hệ thống
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Sử dụng tài khoản Gmail đã được quản trị viên Phòng Kinh tế &amp; Nông nghiệp cấp quyền hoạt động để truy cập dữ liệu.
              </p>

              {authError && (
                <div className="mt-5 p-3.5 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2.5 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="mt-7">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleSignIn}
                  className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.72 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.14 14.69 3.2 12.17 3.2 7.22 3.2 3.2 7.22 3.2 12.17s4.02 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.27z"
                    />
                  </svg>
                  {submitting ? 'Đang xác thực với Google...' : 'Đăng nhập bằng tài khoản Google'}
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 space-y-2.5 text-xs text-slate-600">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    Phân quyền 5 vai trò: Lãnh đạo UBND Xã, Phòng Kinh tế, Trưởng ấp, Đơn vị cấp nước và Kế toán Quỹ PCTT.
                  </span>
                </div>
                <p className="text-slate-500 pl-6">
                  Mọi tài khoản mới cần được quản trị tối cao ({SUPER_ADMIN_EMAIL}) phê duyệt kích hoạt trong danh mục cán bộ.
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <div className="w-11 h-11 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700">
                <Lock className="w-5 h-5" />
              </div>

              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {status === 'DENIED_INACTIVE'
                    ? 'Tài khoản hiện đang bị tạm khóa'
                    : status === 'DENIED_UNVERIFIED'
                    ? 'Email Google chưa được xác minh'
                    : 'Tài khoản chưa được cấp quyền truy cập'}
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {status === 'DENIED_INACTIVE'
                    ? 'Tài khoản Gmail này tồn tại trong hệ thống nhưng đang ở trạng thái tạm khóa. Vui lòng liên hệ Quản trị tối cao để mở khóa.'
                    : status === 'DENIED_UNVERIFIED'
                    ? 'Hệ thống chỉ chấp nhận tài khoản Google đã xác minh email chính chủ.'
                    : 'Địa chỉ Gmail này chưa có trong danh sách cán bộ được phép truy cập của Phòng Kinh tế & Nông nghiệp Xã Châu Hưng.'}
                </p>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="text-slate-500">Email vừa đăng nhập</div>
                <div className="font-mono font-medium text-slate-900 break-all">
                  {firebaseUser?.email || '—'}
                </div>
                <div className="text-slate-500 pt-2">Liên hệ cấp quyền</div>
                <div className="font-mono text-slate-700">{SUPER_ADMIN_EMAIL}</div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void recheckAccess()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Kiểm tra lại quyền
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Đổi tài khoản khác
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
