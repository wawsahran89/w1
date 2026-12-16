import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  KeyRound,
  Moon,
  Plus,
  Sun,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  changeOwnPassword,
  createUserAccount,
  deleteEntity,
  deleteFormType,
  deleteUserAccount,
  fetchUsers,
  saveAppearanceSettings,
  saveEntity,
  saveFormType,
  updateUserAccount,
} from '../services/apiService.ts';
import type {
  AllowedFontFamily,
  AppAppearanceSettings,
  EntityRecord,
  FormTypeRecord,
  UserProfile,
  UserRole,
} from '../types/models.ts';

interface SettingsViewProps {
  user: UserProfile;
  entities: EntityRecord[];
  formTypes: FormTypeRecord[];
  appearance: AppAppearanceSettings;
  onUpdateAppearanceLocal: (next: AppAppearanceSettings) => void;
  onRefresh: () => Promise<void>;
}

type SettingsTab = 'entities' | 'users' | 'appearance';

const ACCENT_PRESETS = [
  { label: 'أزرق رسمي', hex: '#1d4ed8' },
  { label: 'أخضر زمردي', hex: '#0f766e' },
  { label: 'أردوازي داكن', hex: '#334155' },
  { label: 'نيلي عميق', hex: '#4338ca' },
  { label: 'عنابي كلاسيكي', hex: '#881337' },
];

const FONT_OPTIONS: Array<{ value: AllowedFontFamily; label: string }> = [
  { value: 'IBM Plex Sans Arabic', label: 'IBM Plex Sans Arabic (متوازن للبيانات)' },
  { value: 'Cairo', label: 'Cairo (عصري وواضح)' },
  { value: 'Tajawal', label: 'Tajawal (ناعم ومقروء)' },
  { value: 'Noto Sans Arabic', label: 'Noto Sans Arabic (رسمي قياسي)' },
  { value: 'Amiri', label: 'Amiri (طباعي تقليدي)' },
];

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدير',
  receiver: 'موظف استلام',
  deliverer: 'موظف تسليم',
  viewer: 'مراقب',
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  entities,
  formTypes,
  appearance,
  onUpdateAppearanceLocal,
  onRefresh,
}) => {
  const isAdmin = user.role === 'admin';
  const [activeTab, setActiveTab] = useState<SettingsTab>('entities');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const supplierEntities = entities.filter((e) => e.kind === 'supplier');
  const departmentEntities = entities.filter((e) => e.kind === 'department');

  // Suppliers form (kind: 'supplier', no code or notes)
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [supplierActive, setSupplierActive] = useState(true);

  // Departments form (kind: 'department', no code or notes)
  const [editingDepartmentId, setEditingDepartmentId] = useState<string | null>(null);
  const [departmentName, setDepartmentName] = useState('');
  const [departmentActive, setDepartmentActive] = useState(true);

  // FormType form
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [typeName, setTypeName] = useState('');
  const [typeCode, setTypeCode] = useState('');
  const [typeDesc, setTypeDesc] = useState('');
  const [typeActive, setTypeActive] = useState(true);

  // Admin User Management
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('receiver');
  const [resetPasswordUserId, setResetPasswordUserId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  // Own password change (for non-admin / all DB users)
  const [currentPw, setCurrentPw] = useState('');
  const [nextPw, setNextPw] = useState('');

  // Appearance draft
  const [draftAppearance, setDraftAppearance] = useState<AppAppearanceSettings>(appearance);
  const [savingAppearance, setSavingAppearance] = useState(false);

  useEffect(() => {
    setDraftAppearance(appearance);
  }, [appearance]);

  const loadUsers = async () => {
    if (!isAdmin) return;
    setUsersLoading(true);
    try {
      const list = await fetchUsers();
      setUsersList(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر تحميل قائمة المستخدمين.');
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'users' && isAdmin) {
      loadUsers();
    }
  }, [activeTab, isAdmin]);

  const clearMessages = () => {
    setStatusMsg('');
    setErrorMsg('');
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!supplierName.trim()) {
      setErrorMsg('يرجى إدخال اسم الجهة المسلِّمة.');
      return;
    }
    try {
      await saveEntity({
        id: editingSupplierId ?? undefined,
        name: supplierName,
        kind: 'supplier',
        active: supplierActive,
      });
      setEditingSupplierId(null);
      setSupplierName('');
      setSupplierActive(true);
      setStatusMsg('تم حفظ بيانات الجهة المسلِّمة بنجاح.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حفظ الجهة المسلِّمة.');
    }
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!departmentName.trim()) {
      setErrorMsg('يرجى إدخال اسم الجهة المستلمة.');
      return;
    }
    try {
      await saveEntity({
        id: editingDepartmentId ?? undefined,
        name: departmentName,
        kind: 'department',
        active: departmentActive,
      });
      setEditingDepartmentId(null);
      setDepartmentName('');
      setDepartmentActive(true);
      setStatusMsg('تم حفظ بيانات الجهة المستلمة بنجاح.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حفظ الجهة المستلمة.');
    }
  };

  const handleSaveFormType = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!typeName.trim()) {
      setErrorMsg('يرجى إدخال اسم نوع المطبوعة.');
      return;
    }
    try {
      await saveFormType({
        id: editingTypeId ?? undefined,
        name: typeName,
        code: typeCode,
        description: typeDesc,
        active: typeActive,
      });
      setEditingTypeId(null);
      setTypeName('');
      setTypeCode('');
      setTypeDesc('');
      setTypeActive(true);
      setStatusMsg('تم حفظ نوع المطبوعة بنجاح.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حفظ نوع المطبوعة.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!newUsername.trim() || !newDisplayName.trim() || newPassword.length < 6) {
      setErrorMsg('يرجى إدخال اسم المستخدم والاسم وكلمة مرور (6 أحرف على الأقل).');
      return;
    }
    try {
      await createUserAccount({
        username: newUsername.trim(),
        displayName: newDisplayName.trim(),
        password: newPassword,
        role: newRole,
        active: true,
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNewRole('receiver');
      setStatusMsg('تم إنشاء حساب المستخدم وتحديد صلاحياته بنجاح.');
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر إنشاء الحساب.');
    }
  };

  const handleChangeUserRole = async (targetUser: UserProfile, role: UserRole) => {
    clearMessages();
    try {
      await updateUserAccount(targetUser.id, {
        displayName: targetUser.displayName,
        role,
        active: targetUser.active,
      });
      setStatusMsg(`تم تحديث صلاحية ${targetUser.displayName} إلى ${ROLE_LABELS[role]}.`);
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر تحديث الصلاحية.');
    }
  };

  const handleToggleUserActive = async (targetUser: UserProfile) => {
    clearMessages();
    try {
      await updateUserAccount(targetUser.id, {
        displayName: targetUser.displayName,
        role: targetUser.role,
        active: !targetUser.active,
      });
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر تغيير حالة الحساب.');
    }
  };

  const handleResetUserPassword = async (targetUser: UserProfile) => {
    clearMessages();
    if (resetPasswordValue.length < 6) {
      setErrorMsg('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    try {
      await updateUserAccount(targetUser.id, {
        displayName: targetUser.displayName,
        role: targetUser.role,
        active: targetUser.active,
        password: resetPasswordValue,
      });
      setResetPasswordUserId(null);
      setResetPasswordValue('');
      setStatusMsg(`تم تحديث كلمة مرور ${targetUser.displayName} بنجاح.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر تغيير كلمة المرور.');
    }
  };

  const handleOwnPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!currentPw || nextPw.length < 6) {
      setErrorMsg('يرجى إدخال كلمة المرور الحالية والجديدة (6 أحرف فأكثر).');
      return;
    }
    try {
      await changeOwnPassword({ currentPassword: currentPw, newPassword: nextPw });
      setCurrentPw('');
      setNextPw('');
      setStatusMsg('تم تغيير كلمة المرور الخاصة بك بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر تغيير كلمة المرور.');
    }
  };

  const handleAppearancePreview = (patch: Partial<AppAppearanceSettings>) => {
    const next = { ...draftAppearance, ...patch };
    setDraftAppearance(next);
    onUpdateAppearanceLocal(next);
  };

  const handlePersistAppearance = async () => {
    clearMessages();
    setSavingAppearance(true);
    try {
      if (isAdmin) {
        const saved = await saveAppearanceSettings(draftAppearance);
        onUpdateAppearanceLocal(saved);
        setStatusMsg('تم حفظ إعدادات المظهر والخطوط للنظام بالكامل.');
        await onRefresh();
      } else {
        onUpdateAppearanceLocal(draftAppearance);
        setStatusMsg('تم تطبيق تفضيلات العرض محلياً على جهازك.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حفظ إعدادات المظهر.');
    } finally {
      setSavingAppearance(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex max-w-full overflow-x-auto items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => {
              clearMessages();
              setActiveTab('entities');
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'entities'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            الجهات وأنواع المطبوعات
          </button>
          <button
            type="button"
            onClick={() => {
              clearMessages();
              setActiveTab('users');
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'users'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isAdmin ? 'المستخدمون والصلاحيات' : 'حسابي وكلمة المرور'}
          </button>
          <button
            type="button"
            onClick={() => {
              clearMessages();
              setActiveTab('appearance');
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'appearance'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            الألوان والخط وحجمه
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Tab 1: Separate Suppliers Section, Separate Departments Section, and Form Types Section */}
      {activeTab === 'entities' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Dedicated Section 1: Supplying Entities */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  إدارة الجهات المسلِّمة
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  الجهات والمطابع التي يتم استلام المطبوعات المرقمة منها إلى المخزون.
                </p>
              </div>

              {isAdmin && (
                <form
                  onSubmit={handleSaveSupplier}
                  className="space-y-3 p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="اسم الجهة المسلِّمة"
                    maxLength={160}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />

                  <div className="flex items-center justify-between pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={supplierActive}
                        onChange={(e) => setSupplierActive(e.target.checked)}
                        className="rounded"
                      />
                      <span>جهة مفعّلة</span>
                    </label>
                    <div className="flex items-center gap-2">
                      {editingSupplierId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSupplierId(null);
                            setSupplierName('');
                            setSupplierActive(true);
                          }}
                          className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                        >
                          إلغاء
                        </button>
                      )}
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer"
                        style={{ backgroundColor: 'var(--app-accent)' }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{editingSupplierId ? 'تحديث الجهة المسلِّمة' : 'إضافة جهة مسلِّمة'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {supplierEntities.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  لا توجد جهات مسلِّمة مسجّلة بعد.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-sm text-right">
                    <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-semibold">اسم الجهة المسلِّمة</th>
                        <th className="py-2 px-3 font-semibold">الحالة</th>
                        {isAdmin && <th className="py-2 px-3 font-semibold w-20">إجراءات</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {supplierEntities.map((ent) => (
                        <tr key={ent.id}>
                          <td className="py-2 px-3 font-medium">{ent.name}</td>
                          <td className="py-2 px-3 text-xs">{ent.active ? 'مفعّل' : 'معطّل'}</td>
                          {isAdmin && (
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSupplierId(ent.id);
                                    setSupplierName(ent.name);
                                    setSupplierActive(ent.active);
                                  }}
                                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                                  title="تعديل"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    clearMessages();
                                    try {
                                      await deleteEntity(ent.id);
                                      if (editingSupplierId === ent.id) {
                                        setEditingSupplierId(null);
                                        setSupplierName('');
                                        setSupplierActive(true);
                                      }
                                      setStatusMsg('تم حذف الجهة المسلِّمة بنجاح.');
                                      await onRefresh();
                                    } catch (err) {
                                      setErrorMsg(
                                        err instanceof Error ? err.message : 'تعذّر حذف الجهة.',
                                      );
                                    }
                                  }}
                                  className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Dedicated Section 2: Receiving Entities / Departments */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  إدارة الجهات المستلمة
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  الدوائر والأقسام التي يتم تسليم المطبوعات إليها أو استلام الراجع منها.
                </p>
              </div>

              {isAdmin && (
                <form
                  onSubmit={handleSaveDepartment}
                  className="space-y-3 p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <input
                    type="text"
                    value={departmentName}
                    onChange={(e) => setDepartmentName(e.target.value)}
                    placeholder="اسم الجهة أو الدائرة المستلمة"
                    maxLength={160}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />

                  <div className="flex items-center justify-between pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={departmentActive}
                        onChange={(e) => setDepartmentActive(e.target.checked)}
                        className="rounded"
                      />
                      <span>جهة مفعّلة</span>
                    </label>
                    <div className="flex items-center gap-2">
                      {editingDepartmentId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDepartmentId(null);
                            setDepartmentName('');
                            setDepartmentActive(true);
                          }}
                          className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                        >
                          إلغاء
                        </button>
                      )}
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer"
                        style={{ backgroundColor: 'var(--app-accent)' }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {editingDepartmentId ? 'تحديث الجهة المستلمة' : 'إضافة جهة مستلمة'}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {departmentEntities.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  لا توجد جهات مستلمة مسجّلة بعد.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-sm text-right">
                    <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-semibold">اسم الجهة المستلمة</th>
                        <th className="py-2 px-3 font-semibold">الحالة</th>
                        {isAdmin && <th className="py-2 px-3 font-semibold w-20">إجراءات</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {departmentEntities.map((ent) => (
                        <tr key={ent.id}>
                          <td className="py-2 px-3 font-medium">{ent.name}</td>
                          <td className="py-2 px-3 text-xs">{ent.active ? 'مفعّل' : 'معطّل'}</td>
                          {isAdmin && (
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDepartmentId(ent.id);
                                    setDepartmentName(ent.name);
                                    setDepartmentActive(ent.active);
                                  }}
                                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                                  title="تعديل"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    clearMessages();
                                    try {
                                      await deleteEntity(ent.id);
                                      if (editingDepartmentId === ent.id) {
                                        setEditingDepartmentId(null);
                                        setDepartmentName('');
                                        setDepartmentActive(true);
                                      }
                                      setStatusMsg('تم حذف الجهة المستلمة بنجاح.');
                                      await onRefresh();
                                    } catch (err) {
                                      setErrorMsg(
                                        err instanceof Error ? err.message : 'تعذّر حذف الجهة.',
                                      );
                                    }
                                  }}
                                  className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* Form Types Management */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                إدارة أنواع المطبوعات المرقمة
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                تعريف أنواع الدفاتر والنماذج المرقمة لمتابعة أرصدتها ونطاقاتها بدقة.
              </p>
            </div>

            {isAdmin && (
              <form
                onSubmit={handleSaveFormType}
                className="space-y-3 p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={typeName}
                    onChange={(e) => setTypeName(e.target.value)}
                    placeholder="اسم نوع المطبوعة"
                    maxLength={160}
                    className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    value={typeCode}
                    onChange={(e) => setTypeCode(e.target.value)}
                    placeholder="رمز النموذج (اختياري)"
                    maxLength={40}
                    className="px-3 py-2 text-sm font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <input
                  type="text"
                  value={typeDesc}
                  onChange={(e) => setTypeDesc(e.target.value)}
                  placeholder="وصف مختصر (اختياري)"
                  maxLength={400}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={typeActive}
                      onChange={(e) => setTypeActive(e.target.checked)}
                      className="rounded"
                    />
                    <span>نوع مفعّل</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {editingTypeId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTypeId(null);
                          setTypeName('');
                          setTypeCode('');
                          setTypeDesc('');
                          setTypeActive(true);
                        }}
                        className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                      >
                        إلغاء
                      </button>
                    )}
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer"
                      style={{ backgroundColor: 'var(--app-accent)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{editingTypeId ? 'تحديث النوع' : 'إضافة نوع'}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {formTypes.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                لا توجد أنواع مطبوعات مسجّلة بعد.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-3 font-semibold">الاسم</th>
                      <th className="py-2 px-3 font-semibold">الرمز</th>
                      <th className="py-2 px-3 font-semibold">الحالة</th>
                      {isAdmin && <th className="py-2 px-3 font-semibold w-20">إجراءات</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {formTypes.map((ft) => (
                      <tr key={ft.id}>
                        <td className="py-2 px-3 font-medium">{ft.name}</td>
                        <td className="py-2 px-3 font-mono-serial text-xs">{ft.code || '-'}</td>
                        <td className="py-2 px-3 text-xs">{ft.active ? 'مفعّل' : 'معطّل'}</td>
                        {isAdmin && (
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTypeId(ft.id);
                                  setTypeName(ft.name);
                                  setTypeCode(ft.code);
                                  setTypeDesc(ft.description);
                                  setTypeActive(ft.active);
                                }}
                                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                                title="تعديل"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteFormType(ft.id);
                                  await onRefresh();
                                }}
                                className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 2: Users & Permissions (Admin ONLY) / Personal Password */}
      {activeTab === 'users' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          {!isAdmin ? (
            <div className="space-y-6 max-w-md">
              <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  بيانات حسابك وصلاحيتك
                </h2>
                <p>
                  الاسم: <strong>{user.displayName}</strong> · اسم المستخدم:{' '}
                  <strong className="font-mono-serial" dir="ltr">
                    {user.username}
                  </strong>{' '}
                  · الصلاحية: <strong>{ROLE_LABELS[user.role]}</strong>
                </p>
                <p className="text-xs text-slate-500">
                  تحديد الصلاحيات وإنشاء المستخدمين من صلاحية مدير النظام حصراً.
                </p>
              </div>

              <form
                onSubmit={handleOwnPasswordChange}
                className="space-y-3 p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4" />
                  <span>تغيير كلمة المرور</span>
                </div>
                <input
                  type="password"
                  dir="ltr"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  placeholder="كلمة المرور الحالية"
                  className="w-full px-3 py-2 text-sm text-right rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="password"
                  dir="ltr"
                  value={nextPw}
                  onChange={(e) => setNextPw(e.target.value)}
                  placeholder="كلمة المرور الجديدة (6 أحرف فأكثر)"
                  className="w-full px-3 py-2 text-sm text-right rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
                  style={{ backgroundColor: 'var(--app-accent)' }}
                >
                  حفظ كلمة المرور الجديدة
                </button>
              </form>
            </div>
          ) : (
            <>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  إدارة المستخدمين وتحديد الصلاحيات
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  إنشاء حسابات باسم مستخدم وكلمة مرور دون الحاجة لبريد إلكتروني، مع تحديد
                  الصلاحيات حصرياً من قبل المدير.
                </p>
              </div>

              <form
                onSubmit={handleCreateUser}
                className="grid grid-cols-1 md:grid-cols-5 gap-3 p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 items-end"
              >
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">اسم المستخدم</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="user_1"
                    className="w-full px-3 py-2 text-sm text-right font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">الاسم المعروض</label>
                  <input
                    type="text"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="اسم الموظف"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">كلمة المرور</label>
                  <input
                    type="password"
                    dir="ltr"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="6 أحرف فأكثر"
                    className="w-full px-3 py-2 text-sm text-right rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">الصلاحية</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="admin">مدير (جميع القوائم)</option>
                    <option value="receiver">موظف استلام (الاستلام والمخزون)</option>
                    <option value="deliverer">موظف تسليم (التسليم والمخزون)</option>
                    <option value="viewer">مراقب (المخزون والإعدادات فقط)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white rounded-lg cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: 'var(--app-accent)' }}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>إنشاء مستخدم</span>
                </button>
              </form>

              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  المستخدمون المسجّلون
                </h3>
                {usersLoading ? (
                  <p className="text-xs text-slate-500">جاري تحميل المستخدمين...</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-sm text-right">
                      <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">اسم المستخدم</th>
                          <th className="py-2.5 px-3 font-semibold">الاسم المعروض</th>
                          <th className="py-2.5 px-3 font-semibold">الصلاحية</th>
                          <th className="py-2.5 px-3 font-semibold">الحالة</th>
                          <th className="py-2.5 px-3 font-semibold">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {usersList.map((u) => (
                          <React.Fragment key={u.id}>
                            <tr>
                              <td className="py-2.5 px-3 font-mono-serial text-xs text-right" dir="ltr">
                                {u.username}
                              </td>
                              <td className="py-2.5 px-3 font-medium">{u.displayName}</td>
                              <td className="py-2.5 px-3">
                                <select
                                  value={u.role}
                                  disabled={u.id === user.id}
                                  onChange={(e) =>
                                    handleChangeUserRole(u, e.target.value as UserRole)
                                  }
                                  className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                                >
                                  <option value="admin">مدير</option>
                                  <option value="receiver">موظف استلام</option>
                                  <option value="deliverer">موظف تسليم</option>
                                  <option value="viewer">مراقب</option>
                                </select>
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                <button
                                  type="button"
                                  disabled={u.id === user.id}
                                  onClick={() => handleToggleUserActive(u)}
                                  className="underline cursor-pointer disabled:opacity-50"
                                >
                                  {u.active ? 'مفعّل' : 'معطّل'}
                                </button>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetPasswordUserId(
                                        resetPasswordUserId === u.id ? null : u.id,
                                      );
                                      setResetPasswordValue('');
                                    }}
                                    className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                    <span>كلمة المرور</span>
                                  </button>
                                  {u.id !== user.id && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await deleteUserAccount(u.id);
                                        await loadUsers();
                                      }}
                                      className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-600 cursor-pointer"
                                      title="حذف المستخدم"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                            {resetPasswordUserId === u.id && (
                              <tr className="bg-slate-50 dark:bg-slate-950/60">
                                <td colSpan={5} className="p-3">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="password"
                                      dir="ltr"
                                      value={resetPasswordValue}
                                      onChange={(e) => setResetPasswordValue(e.target.value)}
                                      placeholder="كلمة المرور الجديدة (6 أحرف فأكثر)"
                                      className="px-3 py-1.5 text-xs text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleResetUserPassword(u)}
                                      className="px-3 py-1.5 text-xs font-semibold text-white rounded cursor-pointer"
                                      style={{ backgroundColor: 'var(--app-accent)' }}
                                    >
                                      تحديث كلمة المرور
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Tab 3: Appearance & Typography */}
      {activeTab === 'appearance' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              إعدادات الألوان والخط وحجمه
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isAdmin
                ? 'تخصيص الهوية البصرية ونوع الخط وحجمه لجميع مستخدمي النظام.'
                : 'يمكنك معاينة وتخصيص الألوان والخط وحجمه محلياً على متصفحك.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اسم الجهة / السجل في الترويسة
              </label>
              <input
                type="text"
                value={draftAppearance.orgName}
                onChange={(e) => handleAppearancePreview({ orgName: e.target.value })}
                disabled={!isAdmin}
                maxLength={120}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                وضع العرض (فاتح / داكن)
              </label>
              <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleAppearancePreview({ themeMode: 'light' })}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                    draftAppearance.themeMode === 'light'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                  <span>الوضع الفاتح</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAppearancePreview({ themeMode: 'dark' })}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                    draftAppearance.themeMode === 'dark'
                      ? 'bg-slate-800 text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  <span>الوضع الداكن</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اللون الأساسي للنظام
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                {ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => handleAppearancePreview({ primaryColor: preset.hex })}
                    className={`inline-flex items-center gap-2 px-3 py-2 text-xs rounded-lg border cursor-pointer ${
                      draftAppearance.primaryColor.toLowerCase() === preset.hex
                        ? 'border-slate-900 dark:border-white font-semibold'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-sm shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
                <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="color"
                    value={draftAppearance.primaryColor}
                    onChange={(e) => handleAppearancePreview({ primaryColor: e.target.value })}
                    className="w-6 h-6 border-0 bg-transparent cursor-pointer"
                  />
                  <span>لون مخصص</span>
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نوع الخط العربي
              </label>
              <select
                value={draftAppearance.fontFamily}
                onChange={(e) =>
                  handleAppearancePreview({ fontFamily: e.target.value as AllowedFontFamily })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {FONT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 md:col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  حجم الخط الأساسي
                </label>
                <span className="text-xs font-mono-serial font-semibold">
                  {draftAppearance.fontSizePx}px
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <input
                  type="range"
                  min={13}
                  max={19}
                  step={1}
                  value={draftAppearance.fontSizePx}
                  onChange={(e) =>
                    handleAppearancePreview({ fontSizePx: Number.parseInt(e.target.value, 10) })
                  }
                  className="flex-1 min-w-[200px]"
                />
                <div className="flex items-center gap-2">
                  {[
                    { label: 'صغير (14)', size: 14 },
                    { label: 'متوسط (15)', size: 15 },
                    { label: 'كبير (17)', size: 17 },
                  ].map((s) => (
                    <button
                      key={s.size}
                      type="button"
                      onClick={() => handleAppearancePreview({ fontSizePx: s.size })}
                      className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer ${
                        draftAppearance.fontSizePx === s.size
                          ? 'border-slate-900 dark:border-white font-semibold'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={savingAppearance}
              onClick={handlePersistAppearance}
              className="px-6 py-2.5 rounded-lg text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--app-accent)' }}
            >
              {savingAppearance
                ? 'جاري الحفظ...'
                : isAdmin
                  ? 'حفظ وتعميم إعدادات المظهر'
                  : 'تطبيق التخصيص على جهازي'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
