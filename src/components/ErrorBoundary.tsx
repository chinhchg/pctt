import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  parsedInfo: FirestoreErrorInfo | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      parsedInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsedInfo: FirestoreErrorInfo | null = null;
    try {
      const candidate = JSON.parse(error.message) as FirestoreErrorInfo;
      if (candidate && typeof candidate.error === 'string' && candidate.operationType) {
        parsedInfo = candidate;
      }
    } catch {
      // Plain non-JSON error
    }

    return {
      hasError: true,
      errorMessage: parsedInfo ? parsedInfo.error : error.message,
      parsedInfo,
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '', parsedInfo: null });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { parsedInfo, errorMessage } = this.state;
    const isPermission = errorMessage.toLowerCase().includes('permission');
    const isQuota = errorMessage.toLowerCase().includes('quota');

    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-red-700 mb-4">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h2 className="text-lg font-semibold">
              {isPermission
                ? 'Không đủ quyền truy cập dữ liệu Firestore'
                : isQuota
                ? 'Hệ thống tạm vượt hạn mức truy vấn ngày'
                : 'Đã xảy ra lỗi khi xử lý dữ liệu'}
            </h2>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed mb-5">
            {isPermission
              ? 'Tài khoản hiện tại không có quyền thực hiện thao tác này theo quy định phân quyền của Phòng Kinh tế & Nông nghiệp Xã Châu Hưng.'
              : isQuota
              ? 'Hạn mức đọc/ghi miễn phí của Firestore đã đạt giới hạn trong ngày và sẽ được đặt lại vào ngày hôm sau.'
              : errorMessage || 'Vui lòng tải lại trang để tiếp tục.'}
          </p>

          {parsedInfo && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-6 text-xs font-mono text-slate-700 space-y-1.5">
              <div>Thao tác: {parsedInfo.operationType}</div>
              <div>Đường dẫn: {parsedInfo.path || '—'}</div>
              <div>Tài khoản: {parsedInfo.authInfo.email || 'Chưa đăng nhập'}</div>
            </div>
          )}

          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Tải lại ứng dụng
          </button>
        </div>
      </div>
    );
  }
}
