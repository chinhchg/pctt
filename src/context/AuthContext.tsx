import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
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
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  recheckAccess: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('LOADING');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const resolveUserProfile = async (user: User | null) => {
    setAuthError(null);
    if (!user) {
      setFirebaseUser(null);
      setProfile(null);
      setStatus('UNAUTHENTICATED');
      return;
    }

    setFirebaseUser(user);
    const normalizedEmail = (user.email || '').trim().toLowerCase();

    if (!normalizedEmail || !user.emailVerified) {
      setProfile(null);
      setStatus('DENIED_UNVERIFIED');
      return;
    }

    // Hardcoded Super Admin bypasses Firestore users lookup and cannot be downgraded/deleted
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

    try {
      const userDocRef = doc(db, 'users', normalizedEmail);
      const snap = await getDoc(userDocRef);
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
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${normalizedEmail}`);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      void resolveUserProfile(user).catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Lỗi kiểm tra phân quyền.');
        setStatus('UNAUTHENTICATED');
      });
    });
    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Cửa sổ đăng nhập Google đã bị đóng trước khi hoàn tất.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Trình duyệt đã chặn cửa sổ bật lên. Vui lòng cho phép popup để đăng nhập.');
      } else {
        setAuthError('Không thể đăng nhập bằng Google. Vui lòng thử lại.');
      }
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
    setFirebaseUser(null);
    setStatus('UNAUTHENTICATED');
  };

  const recheckAccess = async () => {
    setStatus('LOADING');
    await resolveUserProfile(auth.currentUser);
  };

  return (
    <AuthContext.Provider
      value={{
        status,
        firebaseUser,
        profile,
        authError,
        signInWithGoogle,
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
