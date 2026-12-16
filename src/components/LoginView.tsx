import React, { useState } from 'react';
import { FileCheck2, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { bootstrapFirstAdmin, loginWithCredentials } from '../services/apiService.ts';
import type { UserProfile } from '../types/models.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface LoginViewProps {
  orgName: string;
  needsAdminSetup: boolean;
  onAuthenticated: (user: UserProfile) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  orgName,
  needsAdminSetup,
  onAuthenticated,
}) => {
  const [username, setUsername] = useState(needsAdminSetup ? 'admin' : '');
  const [displayName, setDisplayName] = useState('مدير النظام');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('يرجى إدخال اسم المستخدم وكلمة المرور.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithCredentials({
        username: username.trim(),
        password,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تسجيل الدخول.');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !displayName.trim()) {
      setError('يرجى إدخال اسم المستخدم والاسم الكامل.');
      return;
    }
    if (password.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setLoading(true);
    try {
      const res = await bootstrapFirstAdmin({
        username: username.trim(),
        displayName: displayName.trim(),
        password,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر إنشاء حساب المدير.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 sm:p-6"
    >
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800">
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: 'var(--app-accent)' }}
                >
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-xl font-bold tracking-tight truncate">{orgName}</h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    نظام إدارة استلام وتسليم ومخزون المطبوعات المرقمة
                  </p>
                </div>
              </div>
              <PWAInstallButton />
            </div>

            <div className="space-y-2 pt-2">
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                {needsAdminSetup ? 'تهيئة حساب المدير الأول' : 'تسجيل الدخول إلى السجل المركزي'}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {needsAdminSetup
                  ? 'لم يتم إنشاء حساب مدير بعد. أنشئ اسم المستخدم وكلمة المرور الخاصة بالمدير للبدء بإدارة النظام وإضافة بقية المستخدمين.'
                  : 'سجّل الدخول باسم المستخدم وكلمة المرور المعتمدة من مدير النظام.'}
              </p>
            </div>

            <div className="pt-2 space-y-2.5 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                مستويات الصلاحيات في النظام
              </div>
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">مدير</strong> · جميع
                  القوائم وإدارة المستخدمين والجهات والصلاحيات
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">موظف الاستلام</strong> ·
                  الاستلام والمخزون والإعدادات
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">موظف التسليم</strong> ·
                  التسليم والمخزون والإعدادات
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">مراقب</strong> · المخزون
                  والإعدادات (عرض وتقارير فقط)
                </div>
              </div>
            </div>
          </div>

          <div className="pt-8 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>التحقق من الهوية والصلاحيات يتم بالكامل على الخادم دون الحاجة لبريد إلكتروني.</span>
          </div>
        </div>

        <div className="lg:col-span-6 p-8 sm:p-10 bg-slate-50/60 dark:bg-slate-950/50 flex flex-col justify-center">
          {needsAdminSetup ? (
            <form onSubmit={handleBootstrapAdmin} className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <UserPlus className="w-4 h-4" />
                <span>إعداد حساب المدير الأول</span>
              </div>

              {error && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  اسم المستخدم (بالإنجليزية)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  autoComplete="username"
                  className="w-full px-3 py-2 text-sm text-right font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  الاسم المعروض
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="مدير النظام"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  كلمة المرور (6 أحرف فأكثر)
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm text-right rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  تأكيد كلمة المرور
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm text-right rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold text-white transition-opacity disabled:opacity-60 cursor-pointer"
                style={{ backgroundColor: 'var(--app-accent)' }}
              >
                {loading ? 'جاري إنشاء الحساب...' : 'إنشاء حساب المدير والدخول'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Lock className="w-4 h-4" />
                <span>بيانات الدخول</span>
              </div>

              {error && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  اسم المستخدم
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  autoComplete="username"
                  className="w-full px-3 py-2 text-sm text-right font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  كلمة المرور
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full px-3 py-2 text-sm text-right rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold text-white transition-opacity disabled:opacity-60 cursor-pointer"
                style={{ backgroundColor: 'var(--app-accent)' }}
              >
                {loading ? 'جاري التحقق...' : 'تسجيل الدخول'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
