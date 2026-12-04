import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { AuthProfile, COMMUNE_CODE, Hamlet } from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';

interface HamletsTabProps {
  profile: AuthProfile;
  hamlets: Hamlet[];
  loading: boolean;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function HamletsTab({
  profile,
  hamlets,
  loading,
  onNotify,
}: HamletsTabProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Hamlet | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const canManage =
    profile.isSuperAdmin ||
    profile.role === 'ADMIN_LANH_DAO' ||
    profile.role === 'PHONG_KINH_TE';

  const filteredHamlets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hamlets;
    return hamlets.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.code.toLowerCase().includes(q) ||
        h.note.toLowerCase().includes(q)
    );
  }, [hamlets, search]);

  const openAddModal = () => {
    setEditing(null);
    setName('');
    setCode('');
    setNote('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (h: Hamlet) => {
    setEditing(h);
    setName(h.name);
    setCode(h.code);
    setNote(h.note);
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = name.trim();
    const cleanCode = code.trim();
    const cleanNote = note.trim();

    if (!cleanName || cleanName.length > 100) {
      setFormError('Vui lòng nhập tên ấp thực tế (từ 1 đến 100 ký tự).');
      return;
    }

    const duplicate = hamlets.some(
      (h) =>
        h.name.trim().toLowerCase() === cleanName.toLowerCase() &&
        h.id !== editing?.id
    );
    if (duplicate) {
      setFormError(`Tên "${cleanName}" đã tồn tại trong danh mục ấp.`);
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateDoc(doc(db, 'hamlets', editing.id), {
          name: cleanName,
          code: cleanCode.slice(0, 30),
          note: cleanNote.slice(0, 300),
          updatedByEmail: profile.email,
          updatedAt: serverTimestamp(),
        });
        onNotify(`Đã cập nhật tên ấp thành "${cleanName}".`);
      } else {
        const newRef = doc(collection(db, 'hamlets'));
        await setDoc(newRef, {
          name: cleanName,
          code: cleanCode.slice(0, 30),
          note: cleanNote.slice(0, 300),
          communeCode: COMMUNE_CODE,
          updatedByEmail: profile.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify(`Đã thêm "${cleanName}" vào danh mục ấp.`);
      }
      setModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editing ? OperationType.UPDATE : OperationType.CREATE,
        'hamlets'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (h: Hamlet) => {
    try {
      await deleteDoc(doc(db, 'hamlets', h.id));
      onNotify(`Đã xóa "${h.name}" khỏi danh mục ấp.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `hamlets/${h.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Quản lý Danh mục Ấp thực tế
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Nhập, chỉnh sửa hoặc xóa tên các ấp trên địa bàn xã. Danh mục này được gợi ý tự động khi phân quyền Trưởng ấp, cập nhật công trình thủy lợi và lập báo cáo thiệt hại TT 43/2015.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm tên ấp mới
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <MapPin className="w-4 h-4 text-emerald-700" />
            <span>Danh sách ấp ({filteredHamlets.length})</span>
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên ấp, mã ấp, ghi chú..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold w-14">STT</th>
                <th className="py-3 px-4 font-semibold">Mã ấp</th>
                <th className="py-3 px-4 font-semibold">Tên ấp thực tế</th>
                <th className="py-3 px-4 font-semibold">Ghi chú địa bàn</th>
                <th className="py-3 px-4 font-semibold">Cập nhật bởi</th>
                {canManage && (
                  <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6} className="py-3.5 px-4">
                      <div className="h-4 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredHamlets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center">
                    <p className="text-sm text-slate-600">
                      {hamlets.length === 0
                        ? 'Chưa có tên ấp nào trong danh mục. Hãy nhập các ấp thực tế của xã Châu Hưng.'
                        : 'Không tìm thấy tên ấp khớp từ khóa tìm kiếm.'}
                    </p>
                    {hamlets.length === 0 && canManage && (
                      <button
                        type="button"
                        onClick={openAddModal}
                        className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Thêm tên ấp đầu tiên
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredHamlets.map((h, idx) => (
                  <tr key={h.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {h.code || '—'}
                    </td>
                    <td className="py-3 px-4 text-sm font-semibold text-slate-900">
                      {h.name}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {h.note || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500">
                      {h.updatedByEmail}
                    </td>
                    {canManage && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(h)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="Sửa tên ấp"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(h)}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            title="Xóa tên ấp"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Hamlet Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'Chỉnh sửa tên ấp' : 'Thêm tên ấp thực tế'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên ấp thực tế
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nhập tên ấp thực tế (vd: Ấp 1, Ấp Hưng Hòa...)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mã ấp (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="vd: AP-01"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ghi chú địa bàn (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Vùng trồng cây ăn trái, ven sông Cửa Đại..."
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
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Thêm ấp'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
