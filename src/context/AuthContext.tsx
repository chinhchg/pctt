import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AuthProfile,
  SUPER_ADMIN_EMAIL,
  StaffRole,
  UserAccount,
} from '../types';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';

export type AuthStatus =
  | 'LOADING'
  | 'UNAUTHENTICATED'
  | 'AUTHORIZED'
  | 'DENIED_NOT_REGISTERED'
  | 'DENIED_INACTIVE'
  | 'DENIED_UNVERIFIED';

interface AuthContextValue {
  status: AuthStatus;
  firebaseUser: User | null;
  profile: AuthProfile | null;
  authError: string | null;
  authErrorCode: string | null;
  isStandaloneWindow: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  switchAccount: () => Promise<void>;
  logout: () => Promise<void>;
  recheckAccess: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/auth\/[a-z0-9-]+/i);
  return match ? match[0].toLowerCase() : 'auth/unknown';
}

function formatAuthErrorMessage(code: string): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Tên miền "${host}" chưa được cấp phép trong Firebase Authentication (auth/unauthorized-domain). Vui lòng thêm "${host}" vào mục Authorized domains trong Firebase Console.`;
    case 'auth/popup-closed-by-user':
      return 'Cửa sổ đăng nhập Google đã bị đóng trước khi hoàn tất.';
    case 'auth/cancelled-popup-request':
      return 'Yêu cầu đăng nhập trước đó đã bị hủy do mở nhiều cửa sổ cùng lúc. Vui lòng thử lại.';
    case 'auth/popup-blocked':
      return 'Trình duyệt đã chặn cửa sổ bật lên (popup). Hãy cho phép popup hoặc dùng nút đăng nhập chuyển hướng bên dưới.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Trình duyệt hiện tại không hỗ trợ cửa sổ bật lên. Vui lòng mở bằng Chrome/Safari hoặc dùng chế độ đăng nhập chuyển hướng.';
    case 'auth/operation-not-allowed':
      return 'Phương thức đăng nhập Google chưa được bật trong Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Lỗi kết nối mạng khi xác thực với Google. Vui lòng kiểm tra đường truyền và thử lại.';
    case 'auth/user-disabled':
      return 'Tài khoản Google này đang bị vô hiệu hóa trên hệ thống xác thực.';
    case 'auth/internal-error':
      return 'Lỗi nội bộ khi kết nối dịch vụ xác thực Google. Vui lòng tải lại trang hoặc dùng chế độ chuyển hướng.';
    default:
      return `Không thể đăng nhập bằng Google (${code}). Vui lòng thử lại.`;
  }
}

function checkIsStandaloneWindow(): boolean {
  try {
    return typeof window !== 'undefined' && window.self === window.top;
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('LOADING');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [isStandaloneWindow] = useState<boolean>(() => checkIsStandaloneWindow());
  const userDocUnsubRef = useRef<(() => void) | null>(null);

  const clearUserDocListener = () => {
    if (userDocUnsubRef.current) {
      userDocUnsubRef.current();
      userDocUnsubRef.current = null;
    }
  };

  const attachUserListener = (user: User | null) => {
    clearUserDocListener();

    if (!user) {
      setFirebaseUser(null);
      setProfile(null);
      setStatus('UNAUTHENTICATED');
      return;
    }

    setAuthError(null);
    setAuthErrorCode(null);
    setFirebaseUser(user);

    const rawEmail =
      user.email || user.providerData?.find((p) => Boolean(p.email))?.email || '';
    const normalizedEmail = rawEmail.trim().toLowerCase();

    if (!normalizedEmail || !user.emailVerified) {
      setProfile(null);
      setStatus('DENIED_UNVERIFIED');
      return;
    }

    // Hardcoded Super Admin cannot be downgraded or locked
    if (normalizedEmail === SUPER_ADMIN_EMAIL) {
      setProfile({
        uid: user.uid,
        email: SUPER_ADMIN_EMAIL,
        fullName: user.displayName || 'Huỳnh Thanh Chính (Super Admin)',
        role: 'SUPER_ADMIN',
        unit: 'Phòng Kinh tế & Nông nghiệp — Xã Châu Hưng',
        isSuperAdmin: true,
        photoURL: user.photoURL,
      });
      setStatus('AUTHORIZED');
      return;
    }

    // Real-time listener so multi-user role/permission changes take effect immediately
    const userDocRef = doc(db, 'users', normalizedEmail);
    userDocUnsubRef.current = onSnapshot(
      userDocRef,
      (snap) => {
        if (!snap.exists()) {
          setProfile(null);
          setStatus('DENIED_NOT_REGISTERED');
          return;
        }

        const data = snap.data() as Omit<UserAccount, 'id'>;
        if (data.isActive !== true) {
          setProfile(null);
          setStatus('DENIED_INACTIVE');
          return;
        }

        setProfile({
          uid: user.uid,
          email: normalizedEmail,
          fullName: data.fullName || user.displayName || normalizedEmail,
          role: data.role as StaffRole,
          unit: data.unit || 'Xã Châu Hưng',
          isSuperAdmin: false,
          photoURL: user.photoURL,
        });
        setStatus('AUTHORIZED');
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${normalizedEmail}`);
      }
    );
  };

  useEffect(() => {
    void setPersistence(auth, browserLocalPersistence).catch(() => {
      // Fallback to default Firebase persistence when browser restricts storage
    });

    // Capture any result or error from signInWithRedirect (used on standalone external domains)
    void getRedirectResult(auth).catch((err: unknown) => {
      const code = getFirebaseErrorCode(err);
      setAuthErrorCode(code);
      setAuthError(formatAuthErrorMessage(code));
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      attachUserListener(user);
    });
    return () => {
      unsubscribe();
      clearUserDocListener();
    };
  }, []);

  const signInWithGoogleRedirect = async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      setAuthErrorCode(code);
      setAuthError(formatAuthErrorMessage(code));
    }
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      // On standalone external domains (e.g. Vercel / mobile Safari), automatically fall back to redirect when popup is blocked
      if (
        isStandaloneWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr: unknown) {
          const redirectCode = getFirebaseErrorCode(redirectErr);
          setAuthErrorCode(redirectCode);
          setAuthError(formatAuthErrorMessage(redirectCode));
          return;
        }
      }
      setAuthErrorCode(code);
      setAuthError(formatAuthErrorMessage(code));
    }
  };

  const logout = async () => {
    clearUserDocListener();
    await signOut(auth);
    setProfile(null);
    setFirebaseUser(null);
    setAuthError(null);
    setAuthErrorCode(null);
    setStatus('UNAUTHENTICATED');
  };

  // Invoke signInWithPopup directly within user click gesture so browsers on Vercel/Safari do not block the popup
  const switchAccount = async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        attachUserListener(cred.user);
      }
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (
        isStandaloneWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        await signInWithGoogleRedirect();
        return;
      }
      setAuthErrorCode(code);
      setAuthError(formatAuthErrorMessage(code));
    }
  };

  const recheckAccess = async () => {
    setStatus('LOADING');
    attachUserListener(auth.currentUser);
  };

  return (
    <AuthContext.Provider
      value={{
        status,
        firebaseUser,
        profile,
        authError,
        authErrorCode,
        isStandaloneWindow,
        signInWithGoogle,
        signInWithGoogleRedirect,
        switchAccount,
        logout,
        recheckAccess,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
