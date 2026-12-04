import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ROLE_LABELS,
  STAFF_ROLES,
  SUPER_ADMIN_EMAIL,
  StaffRole,
  UserAccount,
} from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  ParsedUserRow,
  downloadUserImportTemplate,
  exportUsersToExcel,
  parseAndValidateUserExcel,
} from '../lib/excel';

const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

interface UserManagementTabProps {
  hamletNames: string[];
  onOpenHamlets: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function UserManagementTab({
  hamletNames,
  onOpenHamlets,
  onNotify,
}: UserManagementTabProps) {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'LOCKED'>('ALL');
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [bulkRole, setBulkRole] = useState<StaffRole>('TRUONG_AP');
  const [bulkAccessMode, setBulkAccessMode] = useState<'KEEP' | 'ACTIVE' | 'LOCKED'>('KEEP');
  const [bulkUnit, setBulkUnit] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Batch Grant Multi-Account Modal state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchEmailsText, setBatchEmailsText] = useState('');
  const [batchRole, setBatchRole] = useState<StaffRole>('PHONG_KINH_TE');
  const [batchUnit, setBatchUnit] = useState('Phòng Kinh tế & Nông nghiệp');
  const [batchActive, setBatchActive] = useState(true);
  const [batchError, setBatchError] = useState('');

  // Add/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [formEmail, setFormEmail] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formRole, setFormRole] = useState<StaffRole>('PHONG_KINH_TE');
  const [formUnit, setFormUnit] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formError, setFormError] = useState('');

  // Excel import preview state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<ParsedUserRow[] | null>(null);
  const [importingExcel, setImportingExcel] = useState(false);

  useEffect(() => {
    const colRef = collection(db, 'users');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const list: UserAccount[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<UserAccount, 'id'>),
          }))
          .filter((u) => u.email.toLowerCase() !== SUPER_ADMIN_EMAIL)
          .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
        setUsers(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'users');
      }
    );
    return () => unsubscribe();
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'LOCKED' && u.isActive) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.unit.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const selectableVisibleEmails = useMemo(
    () =>
      filteredUsers
        .map((u) => u.email.toLowerCase())
        .filter((email) => email !== SUPER_ADMIN_EMAIL),
    [filteredUsers]
  );

  const allVisibleSelected =
    selectableVisibleEmails.length > 0 &&
    selectableVisibleEmails.every((email) => selectedEmails.includes(email));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedEmails((prev) =>
        prev.filter((e) => !selectableVisibleEmails.includes(e))
      );
    } else {
      setSelectedEmails((prev) =>
        Array.from(new Set([...prev, ...selectableVisibleEmails]))
      );
    }
  };

  const toggleSelectOne = (email: string) => {
    const normalized = email.toLowerCase();
    if (normalized === SUPER_ADMIN_EMAIL) return;
    setSelectedEmails((prev) =>
      prev.includes(normalized)
        ? prev.filter((item) => item !== normalized)
        : [...prev, normalized]
    );
  };

  const openAddModal = () => {
    setEditingUser(null);
    setFormEmail('');
    setFormFullName('');
    setFormRole('PHONG_KINH_TE');
    setFormUnit('Phòng Kinh tế & Nông nghiệp');
    setFormActive(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (user: UserAccount) => {
    if (user.email.toLowerCase() === SUPER_ADMIN_EMAIL) {
      onNotify('Không được phép chỉnh sửa tài khoản Super Admin cố định.', 'error');
      return;
    }
    setEditingUser(user);
    setFormEmail(user.email);
    setFormFullName(user.fullName);
    setFormRole(user.role);
    setFormUnit(user.unit);
    setFormActive(user.isActive);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const normalizedEmail = formEmail.trim().toLowerCase();
    const cleanName = formFullName.trim();
    const cleanUnit = formUnit.trim();

    if (normalizedEmail === SUPER_ADMIN_EMAIL) {
      setFormError('Tài khoản Super Admin cố định không thể thêm hoặc sửa qua biểu mẫu.');
      return;
    }
    if (!EMAIL_REGEX.test(normalizedEmail) || normalizedEmail.length > 128) {
      setFormError('Địa chỉ Gmail không đúng định dạng hợp lệ.');
      return;
    }
    if (!cleanName || cleanName.length > 120) {
      setFormError('Vui lòng nhập họ tên cán bộ (tối đa 120 ký tự).');
      return;
    }
    if (!cleanUnit || cleanUnit.length > 120) {
      setFormError('Vui lòng nhập đơn vị hoặc tên ấp phụ trách.');
      return;
    }

    setBusyAction(true);
    try {
      const ref = doc(db, 'users', normalizedEmail);
      if (editingUser) {
        await updateDoc(ref, {
          fullName: cleanName,
          role: formRole,
          unit: cleanUnit,
          isActive: formActive,
          updatedAt: serverTimestamp(),
        });
        onNotify(`Đã cập nhật tài khoản ${normalizedEmail}.`);
      } else {
        await setDoc(ref, {
          email: normalizedEmail,
          fullName: cleanName,
          role: formRole,
          unit: cleanUnit,
          isActive: formActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify(`Đã thêm tài khoản ${normalizedEmail}.`);
      }
      setModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editingUser ? OperationType.UPDATE : OperationType.CREATE,
        `users/${normalizedEmail}`
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteUser = async (user: UserAccount) => {
    const normalized = user.email.toLowerCase();
    if (normalized === SUPER_ADMIN_EMAIL) {
      onNotify('Nghiêm cấm xóa tài khoản Super Admin cố định.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      await deleteDoc(doc(db, 'users', normalized));
      setSelectedEmails((prev) => prev.filter((e) => e !== normalized));
      onNotify(`Đã xóa tài khoản ${normalized}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${normalized}`);
    } finally {
      setBusyAction(false);
    }
  };

  const safeSelectedEmails = selectedEmails.filter(
    (email) => email.toLowerCase() !== SUPER_ADMIN_EMAIL
  );

  const handleInlineRoleChange = async (user: UserAccount, nextRole: StaffRole) => {
    const normalized = user.email.toLowerCase();
    if (normalized === SUPER_ADMIN_EMAIL || user.role === nextRole) return;
    setBusyAction(true);
    try {
      await updateDoc(doc(db, 'users', normalized), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Đã đổi quyền ${normalized} sang "${ROLE_LABELS[nextRole]}".`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${normalized}`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleInlineToggleActive = async (user: UserAccount) => {
    const normalized = user.email.toLowerCase();
    if (normalized === SUPER_ADMIN_EMAIL) return;
    const nextActive = !user.isActive;
    setBusyAction(true);
    try {
      await updateDoc(doc(db, 'users', normalized), {
        isActive: nextActive,
        updatedAt: serverTimestamp(),
      });
      onNotify(
        nextActive
          ? `Đã mở khóa quyền đăng nhập cho ${normalized}.`
          : `Đã khóa quyền đăng nhập của ${normalized}.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${normalized}`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkPermissionApply = async () => {
    if (safeSelectedEmails.length === 0) return;
    setBusyAction(true);
    try {
      const batch = writeBatch(db);
      const trimmedUnit = bulkUnit.trim();
      for (const email of safeSelectedEmails) {
        const patch: Record<string, unknown> = {
          role: bulkRole,
          updatedAt: serverTimestamp(),
        };
        if (bulkAccessMode === 'ACTIVE') patch.isActive = true;
        if (bulkAccessMode === 'LOCKED') patch.isActive = false;
        if (trimmedUnit) patch.unit = trimmedUnit.slice(0, 120);
        batch.update(doc(db, 'users', email), patch);
      }
      await batch.commit();
      onNotify(
        `Đã cập nhật quyền đăng nhập & vai trò "${ROLE_LABELS[bulkRole]}" cho ${safeSelectedEmails.length} tài khoản.`
      );
      setSelectedEmails([]);
      setBulkAccessMode('KEEP');
      setBulkUnit('');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'users (bulk permission)');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBatchGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBatchError('');
    const lines = batchEmailsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      setBatchError('Vui lòng nhập ít nhất 1 địa chỉ Gmail (mỗi dòng một tài khoản).');
      return;
    }

    const parsedItems: { email: string; fullName: string; unit: string }[] = [];
    const invalidLines: string[] = [];
    const seen = new Set<string>();
    let skippedSuperAdmin = false;

    for (const line of lines) {
      const parts = line.split(/[,;\t]/).map((p) => p.trim());
      const email = (parts[0] || '').toLowerCase();
      if (email === SUPER_ADMIN_EMAIL) {
        skippedSuperAdmin = true;
        continue;
      }
      if (!EMAIL_REGEX.test(email) || email.length > 128) {
        invalidLines.push(line);
        continue;
      }
      if (seen.has(email)) continue;
      seen.add(email);

      const fallbackName = email.split('@')[0].replace(/[._-]+/g, ' ');
      const fullName = (parts[1] || fallbackName).slice(0, 120);
      const unit = (parts[2] || batchUnit.trim() || 'Xã Châu Hưng').slice(0, 120);
      parsedItems.push({ email, fullName, unit });
    }

    if (invalidLines.length > 0) {
      setBatchError(
        `Có ${invalidLines.length} dòng không đúng định dạng Gmail: ${invalidLines.slice(0, 3).join(', ')}`
      );
      return;
    }

    if (parsedItems.length === 0) {
      setBatchError('Không có tài khoản hợp lệ nào để cấp quyền.');
      return;
    }

    setBusyAction(true);
    try {
      const existingMap = new Map(users.map((u) => [u.email.toLowerCase(), u]));
      const batch = writeBatch(db);
      for (const item of parsedItems) {
        const ref = doc(db, 'users', item.email);
        if (existingMap.has(item.email)) {
          batch.update(ref, {
            fullName: item.fullName,
            role: batchRole,
            unit: item.unit,
            isActive: batchActive,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            email: item.email,
            fullName: item.fullName,
            role: batchRole,
            unit: item.unit,
            isActive: batchActive,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      onNotify(
        `Đã cấp/cập nhật quyền "${ROLE_LABELS[batchRole]}" cho ${parsedItems.length} tài khoản${
          skippedSuperAdmin ? ' (đã bỏ qua Super Admin cố định)' : ''
        }.`
      );
      setBatchModalOpen(false);
      setBatchEmailsText('');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'users (batch grant)');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkStatusChange = async (isActive: boolean) => {
    if (safeSelectedEmails.length === 0) return;
    setBusyAction(true);
    try {
      const batch = writeBatch(db);
      for (const email of safeSelectedEmails) {
        batch.update(doc(db, 'users', email), {
          isActive,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      onNotify(
        `${isActive ? 'Đã mở khóa' : 'Đã khóa'} ${safeSelectedEmails.length} tài khoản.`
      );
      setSelectedEmails([]);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'users (bulk status)');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkDelete = async () => {
    if (safeSelectedEmails.length === 0) return;
    setBusyAction(true);
    try {
      const batch = writeBatch(db);
      for (const email of safeSelectedEmails) {
        batch.delete(doc(db, 'users', email));
      }
      await batch.commit();
      onNotify(`Đã xóa hàng loạt ${safeSelectedEmails.length} tài khoản.`);
      setSelectedEmails([]);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'users (bulk delete)');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExcelFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseAndValidateUserExcel(file);
      if (parsed.length === 0) {
        onNotify('Tệp không có dữ liệu người dùng hợp lệ.', 'error');
        return;
      }
      setImportPreview(parsed);
    } catch {
      onNotify('Không thể đọc tệp Excel/CSV. Vui lòng kiểm tra định dạng tệp.', 'error');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!importPreview) return;
    const validRows = importPreview.filter(
      (r) => r.status === 'VALID' && r.email.toLowerCase() !== SUPER_ADMIN_EMAIL
    );
    if (validRows.length === 0) {
      onNotify('Không có dòng hợp lệ nào để nhập vào Firestore.', 'error');
      return;
    }

    setImportingExcel(true);
    try {
      const existingMap = new Map(users.map((u) => [u.email.toLowerCase(), u]));
      // Firestore batch limit is 500 ops; chunk at 400
      for (let i = 0; i < validRows.length; i += 400) {
        const chunk = validRows.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const row of chunk) {
          const email = row.email.toLowerCase();
          const ref = doc(db, 'users', email);
          if (existingMap.has(email)) {
            batch.update(ref, {
              fullName: row.fullName,
              role: row.role as StaffRole,
              unit: row.unit,
              isActive: row.isActive,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, {
              email,
              fullName: row.fullName,
              role: row.role as StaffRole,
              unit: row.unit,
              isActive: row.isActive,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }
      onNotify(`Đã nhập thành công ${validRows.length} tài khoản từ tệp Excel.`);
      setImportPreview(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'users (excel import)');
    } finally {
      setImportingExcel(false);
    }
  };

  const validImportCount =
    importPreview?.filter((r) => r.status === 'VALID').length ?? 0;
  const skippedSuperAdminCount =
    importPreview?.filter((r) => r.status === 'SKIPPED_SUPER_ADMIN').length ?? 0;
  const invalidImportCount =
    importPreview?.filter((r) => r.status === 'INVALID').length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header & Excel Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Quản lý tài khoản &amp; Phân quyền cán bộ
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Chỉ Quản trị tối cao (<span className="font-mono text-slate-800">{SUPER_ADMIN_EMAIL}</span>) có quyền cấp mới, phân vai trò, khóa hoặc nhập hàng loạt từ Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadUserImportTemplate()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Tải mẫu Excel (.xlsx)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-slate-600" />
            Nhập Excel / CSV
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelFileSelected}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => exportUsersToExcel(users)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" />
            Xuất Excel
          </button>

          <button
            type="button"
            onClick={() => {
              setBatchError('');
              setBatchModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Cấp quyền nhiều tài khoản
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm tài khoản
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Tổng tài khoản cán bộ</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {users.length + 1}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Gồm 1 Super Admin cố định
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Đang hoạt động</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {users.filter((u) => u.isActive).length + 1}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Được phép đăng nhập</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Đang tạm khóa</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {users.filter((u) => !u.isActive).length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Bị chặn truy cập</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Trưởng ấp phụ trách</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {users.filter((u) => u.role === 'TRUONG_AP').length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Giới hạn theo đơn vị ấp</div>
        </div>
      </div>

      {/* Excel Import Preview & Validation Drawer */}
      {importPreview && (
        <div className="bg-white border border-emerald-300 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Xem trước &amp; Kiểm tra dữ liệu nhập từ Excel ({importPreview.length} dòng)
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Hợp lệ: <span className="font-mono font-semibold text-emerald-700">{validImportCount}</span>
                {' · '}
                Bỏ qua Super Admin: <span className="font-mono font-semibold text-amber-700">{skippedSuperAdminCount}</span>
                {' · '}
                Lỗi định dạng: <span className="font-mono font-semibold text-red-700">{invalidImportCount}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={validImportCount === 0 || importingExcel}
                onClick={() => void handleConfirmExcelImport()}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {importingExcel
                  ? 'Đang nhập Firestore...'
                  : `Xác nhận nhập ${validImportCount} dòng hợp lệ`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Dòng</th>
                  <th className="py-2.5 px-3 font-semibold">Email</th>
                  <th className="py-2.5 px-3 font-semibold">Họ tên</th>
                  <th className="py-2.5 px-3 font-semibold">Vai trò</th>
                  <th className="py-2.5 px-3 font-semibold">Đơn vị / Ấp</th>
                  <th className="py-2.5 px-3 font-semibold">Kiểm tra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importPreview.map((row) => (
                  <tr
                    key={`${row.rowNumber}-${row.email}`}
                    className={
                      row.status === 'INVALID'
                        ? 'bg-red-50/50'
                        : row.status === 'SKIPPED_SUPER_ADMIN'
                        ? 'bg-amber-50/50'
                        : 'bg-white'
                    }
                  >
                    <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                      {row.rowNumber}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-900">
                      {row.email || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-800">{row.fullName || '—'}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">
                      {row.role || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-700">{row.unit || '—'}</td>
                    <td className="py-2 px-3">
                      <span
                        className={
                          row.status === 'VALID'
                            ? 'text-emerald-700 font-medium'
                            : row.status === 'SKIPPED_SUPER_ADMIN'
                            ? 'text-amber-700 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {row.reason}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Filter & Bulk Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo Gmail, họ tên, đơn vị..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-700"
            >
              <option value="ALL">Tất cả 5 vai trò</option>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['ALL', 'Tất cả'],
                  ['ACTIVE', 'Hoạt động'],
                  ['LOCKED', 'Đã khóa'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Multi-User Permission & Bulk Action Bar (Always accessible with clear selection guidance) */}
        <div
          className={`px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 transition-colors ${
            safeSelectedEmails.length > 0
              ? 'bg-slate-900 text-white'
              : 'bg-slate-50/80 text-slate-700'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium">
            <CheckSquare
              className={`w-4 h-4 ${
                safeSelectedEmails.length > 0 ? 'text-emerald-400' : 'text-slate-400'
              }`}
            />
            {safeSelectedEmails.length > 0 ? (
              <>
                <span>
                  Đang chọn <strong className="font-mono">{safeSelectedEmails.length}</strong> tài khoản để thay đổi quyền
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedEmails([])}
                  className="underline text-slate-300 hover:text-white cursor-pointer"
                >
                  Bỏ chọn
                </button>
              </>
            ) : (
              <span>
                Tích chọn nhiều tài khoản bên dưới để thay đổi quyền đăng nhập hàng loạt, hoặc đổi trực tiếp từng dòng trong bảng.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkRole}
              disabled={safeSelectedEmails.length === 0 || busyAction}
              onChange={(e) => setBulkRole(e.target.value as StaffRole)}
              className={`px-2.5 py-1.5 text-xs rounded-md border disabled:opacity-50 ${
                safeSelectedEmails.length > 0
                  ? 'bg-slate-800 border-slate-700 text-white'
                  : 'bg-white border-slate-300 text-slate-700'
              }`}
              aria-label="Chọn vai trò mới cho các tài khoản đã chọn"
            >
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  Vai trò: {ROLE_LABELS[r]}
                </option>
              ))}
            </select>

            <select
              value={bulkAccessMode}
              disabled={safeSelectedEmails.length === 0 || busyAction}
              onChange={(e) =>
                setBulkAccessMode(e.target.value as 'KEEP' | 'ACTIVE' | 'LOCKED')
              }
              className={`px-2.5 py-1.5 text-xs rounded-md border disabled:opacity-50 ${
                safeSelectedEmails.length > 0
                  ? 'bg-slate-800 border-slate-700 text-white'
                  : 'bg-white border-slate-300 text-slate-700'
              }`}
              aria-label="Chọn trạng thái đăng nhập cho các tài khoản đã chọn"
            >
              <option value="KEEP">Giữ trạng thái đăng nhập</option>
              <option value="ACTIVE">Cho phép đăng nhập</option>
              <option value="LOCKED">Khóa đăng nhập</option>
            </select>

            {bulkRole === 'TRUONG_AP' && safeSelectedEmails.length > 0 && (
              <>
                <input
                  type="text"
                  list="bulk-hamlet-options"
                  value={bulkUnit}
                  onChange={(e) => setBulkUnit(e.target.value)}
                  placeholder="Ấp mới (để trống nếu giữ nguyên)"
                  className="px-2.5 py-1.5 text-xs rounded-md bg-slate-800 border border-slate-700 text-white placeholder:text-slate-400 w-44"
                />
                <datalist id="bulk-hamlet-options">
                  {hamletNames.map((h) => (
                    <option key={h} value={h} />
                  ))}
                </datalist>
              </>
            )}

            <button
              type="button"
              disabled={safeSelectedEmails.length === 0 || busyAction}
              onClick={() => void handleBulkPermissionApply()}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              Áp dụng quyền ({safeSelectedEmails.length})
            </button>

            {safeSelectedEmails.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleBulkStatusChange(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-700 hover:bg-slate-600 text-white rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Mở khóa
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleBulkStatusChange(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Khóa
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleBulkDelete()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-red-600 hover:bg-red-500 text-white rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa
                </button>
              </>
            )}
          </div>
        </div>

        {/* Users Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả tài khoản có thể chỉnh sửa"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                </th>
                <th className="py-3 px-4 font-semibold">Tài khoản Gmail</th>
                <th className="py-3 px-4 font-semibold">Họ và tên</th>
                <th className="py-3 px-4 font-semibold">Vai trò</th>
                <th className="py-3 px-4 font-semibold">Đơn vị / Ấp</th>
                <th className="py-3 px-4 font-semibold">Trạng thái</th>
                <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* Hardcoded Immutable Super Admin Row */}
              <tr className="bg-slate-50/70">
                <td className="py-3 px-4">
                  <Shield
                    className="w-4 h-4 text-emerald-700"
                    aria-label="Tài khoản bảo vệ cố định"
                  />
                </td>
                <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                  {SUPER_ADMIN_EMAIL}
                </td>
                <td className="py-3 px-4 font-medium text-slate-900">
                  Huỳnh Thanh Chính
                </td>
                <td className="py-3 px-4 text-xs text-emerald-800 font-semibold">
                  Quản trị tối cao (SUPER_ADMIN)
                </td>
                <td className="py-3 px-4 text-xs text-slate-700">
                  Phòng Kinh tế &amp; Nông nghiệp — Xã Châu Hưng
                </td>
                <td className="py-3 px-4 text-xs font-medium text-emerald-700">
                  Hoạt động · Khóa bảo vệ cố định
                </td>
                <td className="py-3 px-4 text-right text-xs text-slate-400">
                  Không thể sửa / xóa
                </td>
              </tr>

              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="py-3.5 px-4">
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 px-4 text-center text-sm text-slate-500"
                  >
                    Không tìm thấy tài khoản cán bộ phù hợp bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const checked = selectedEmails.includes(user.email.toLowerCase());
                  return (
                    <tr
                      key={user.email}
                      className={`hover:bg-slate-50 transition-colors ${
                        checked ? 'bg-emerald-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectOne(user.email)}
                          aria-label={`Chọn ${user.email}`}
                          className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-900">
                        {user.email}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {user.fullName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <select
                          value={user.role}
                          disabled={busyAction}
                          onChange={(e) =>
                            void handleInlineRoleChange(user, e.target.value as StaffRole)
                          }
                          aria-label={`Đổi vai trò cho ${user.email}`}
                          className="px-2 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:border-emerald-600 rounded-md focus:outline-none focus:border-emerald-700 cursor-pointer"
                        >
                          {STAFF_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {user.unit}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleInlineToggleActive(user)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                            user.isActive
                              ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                              : 'text-red-800 bg-red-50 border-red-200 hover:bg-red-100'
                          }`}
                          title={
                            user.isActive
                              ? 'Nhấn để khóa quyền đăng nhập'
                              : 'Nhấn để mở khóa quyền đăng nhập'
                          }
                        >
                          {user.isActive ? (
                            <>
                              <Unlock className="w-3 h-3" />
                              Được đăng nhập
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              Đã khóa
                            </>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(user)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            title="Chỉnh sửa tài khoản"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleDeleteUser(user)}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            title="Xóa tài khoản"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? 'Cập nhật tài khoản cán bộ' : 'Thêm tài khoản cán bộ mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Địa chỉ Gmail đăng nhập
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingUser)}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="vd: truongap.hunghoa@gmail.com"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Họ và tên cán bộ
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Vai trò hệ thống
                  </label>
                  <select
                    value={formRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as StaffRole;
                      setFormRole(nextRole);
                      if (nextRole === 'TRUONG_AP' && !formUnit.trim() && hamletNames.length > 0) {
                        setFormUnit(hamletNames[0]);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      {formRole === 'TRUONG_AP' ? 'Ấp phụ trách (nhập hoặc chọn)' : 'Đơn vị công tác'}
                    </label>
                    {formRole === 'TRUONG_AP' && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalOpen(false);
                          onOpenHamlets();
                        }}
                        className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        Quản lý tên ấp
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    list={formRole === 'TRUONG_AP' ? 'user-hamlet-options' : undefined}
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder={
                      formRole === 'TRUONG_AP'
                        ? 'Nhập tên ấp thực tế...'
                        : 'Phòng Kinh tế & Nông nghiệp'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                  {formRole === 'TRUONG_AP' && (
                    <datalist id="user-hamlet-options">
                      {hamletNames.map((h) => (
                        <option key={h} value={h} />
                      ))}
                    </datalist>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span className="text-sm text-slate-700">
                  Kích hoạt tài khoản (cho phép đăng nhập ngay)
                </span>
              </label>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {busyAction
                    ? 'Đang lưu...'
                    : editingUser
                    ? 'Lưu thay đổi'
                    : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Grant / Change Login Permissions for Multiple Accounts Modal */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Cấp hoặc thay đổi quyền đăng nhập cho nhiều tài khoản
              </h3>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBatchGrantSubmit} className="p-6 space-y-4">
              {batchError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {batchError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Danh sách Gmail (mỗi dòng 1 tài khoản; có thể nhập thêm: email, họ tên, đơn vị/ấp)
                </label>
                <textarea
                  rows={5}
                  required
                  value={batchEmailsText}
                  onChange={(e) => setBatchEmailsText(e.target.value)}
                  placeholder={`canbo1@gmail.com, Nguyễn Văn A, Ấp 1\ncanbo2@gmail.com, Trần Thị B, Ấp 2\ncanbo3@gmail.com`}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Tài khoản đã tồn tại sẽ được cập nhật sang vai trò &amp; trạng thái đăng nhập mới; tài khoản chưa có sẽ được tạo mới. Tài khoản Super Admin cố định luôn được bảo vệ.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Vai trò áp dụng chung
                  </label>
                  <select
                    value={batchRole}
                    onChange={(e) => setBatchRole(e.target.value as StaffRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-700"
                  >
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Đơn vị / Ấp mặc định (nếu dòng không ghi riêng)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    list={batchRole === 'TRUONG_AP' ? 'batch-hamlet-options' : undefined}
                    value={batchUnit}
                    onChange={(e) => setBatchUnit(e.target.value)}
                    placeholder={
                      batchRole === 'TRUONG_AP'
                        ? 'Nhập tên ấp thực tế...'
                        : 'Phòng Kinh tế & Nông nghiệp'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                  {batchRole === 'TRUONG_AP' && (
                    <datalist id="batch-hamlet-options">
                      {hamletNames.map((h) => (
                        <option key={h} value={h} />
                      ))}
                    </datalist>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchActive}
                  onChange={(e) => setBatchActive(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span className="text-sm text-slate-700">
                  Cho phép đăng nhập ngay (bỏ tích nếu muốn khóa hàng loạt)
                </span>
              </label>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {busyAction ? 'Đang cập nhật...' : 'Áp dụng cho danh sách'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
