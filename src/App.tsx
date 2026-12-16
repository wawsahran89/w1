import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  FileCheck2,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { DeliveryView } from './components/DeliveryView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { LoginView } from './components/LoginView.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { ReceiptView } from './components/ReceiptView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import {
  DEFAULT_APPEARANCE,
  fetchBootstrapStatus,
  fetchDeliveries,
  fetchEntities,
  fetchFormTypes,
  fetchMovements,
  fetchPublicAppearance,
  fetchReceipts,
  setInMemoryAuthToken,
} from './services/apiService.ts';
import type {
  AppAppearanceSettings,
  DeliveryVoucher,
  EntityRecord,
  FormTypeRecord,
  MovementRecord,
  ReceiptVoucher,
  UserProfile,
  UserRole,
} from './types/models.ts';

type MenuKey = 'receipts' | 'deliveries' | 'inventory' | 'settings';

const ALL_MENU_ITEMS: Array<{
  key: MenuKey;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}> = [
  {
    key: 'receipts',
    label: 'الاستلام',
    subtitle: 'تسجيل مستندات استلام المطبوعات المرقمة والراجع',
    icon: ArrowDownToLine,
    roles: ['admin', 'receiver'],
  },
  {
    key: 'deliveries',
    label: 'التسليم',
    subtitle: 'صرف وتسليم المطبوعات للجهات المستلمة',
    icon: ArrowUpFromLine,
    roles: ['admin', 'deliverer'],
  },
  {
    key: 'inventory',
    label: 'المخزون',
    subtitle: 'إجماليات الأنواع والإجمالي العام وسجل الحركات والتقارير',
    icon: Boxes,
    roles: ['admin', 'receiver', 'deliverer', 'viewer'],
  },
  {
    key: 'settings',
    label: 'الإعدادات',
    subtitle: 'الجهات والمستخدمون وتخصيص المظهر والخطوط',
    icon: Settings,
    roles: ['admin', 'receiver', 'deliverer', 'viewer'],
  },
];

const ROLE_ARABIC: Record<UserRole, string> = {
  admin: 'مدير',
  receiver: 'موظف استلام',
  deliverer: 'موظف تسليم',
  viewer: 'مراقب',
};

const LOCAL_PREF_KEY = 'printed_forms_appearance_pref';

function defaultMenuForRole(role: UserRole): MenuKey {
  if (role === 'admin' || role === 'receiver') return 'receipts';
  if (role === 'deliverer') return 'deliveries';
  return 'inventory';
}

function applyAppearanceToDom(settings: AppAppearanceSettings): void {
  const root = document.documentElement;
  root.style.setProperty('--app-accent', settings.primaryColor);
  root.style.setProperty('--app-font-family', `"${settings.fontFamily}", sans-serif`);
  root.style.setProperty('--app-font-size', `${settings.fontSizePx}px`);
  if (settings.themeMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', settings.themeMode === 'dark' ? '#0f172a' : settings.primaryColor);
  }
}

function MainApp() {
  const [bootReady, setBootReady] = useState(false);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [activeMenu, setActiveMenu] = useState<MenuKey>('receipts');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [formTypes, setFormTypes] = useState<FormTypeRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptVoucher[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryVoucher[]>([]);
  const [movements, setMovements] = useState<MovementRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');

  const [appearance, setAppearance] = useState<AppAppearanceSettings>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PREF_KEY);
      if (saved) {
        return { ...DEFAULT_APPEARANCE, ...JSON.parse(saved) };
      }
    } catch {
      // Ignore
    }
    return DEFAULT_APPEARANCE;
  });

  useEffect(() => {
    applyAppearanceToDom(appearance);
  }, [appearance]);

  const handleUpdateAppearanceLocal = (next: AppAppearanceSettings) => {
    setAppearance(next);
    try {
      localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [boot, publicApp] = await Promise.all([
          fetchBootstrapStatus(),
          fetchPublicAppearance(),
        ]);
        if (!active) return;
        setNeedsAdminSetup(boot.needsAdminSetup);
        setAppearance(publicApp);
      } catch {
        // Fallback cleanly
      } finally {
        if (active) setBootReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const refreshDataForUser = useCallback(async (profile: UserProfile) => {
    setDataLoading(true);
    setDataError('');
    try {
      const canReceipts = profile.role === 'admin' || profile.role === 'receiver';
      const canDeliveries = profile.role === 'admin' || profile.role === 'deliverer';

      const [ent, ft, mov, appSet, rec, del] = await Promise.all([
        fetchEntities(),
        fetchFormTypes(),
        fetchMovements(),
        fetchPublicAppearance(),
        canReceipts ? fetchReceipts() : Promise.resolve<ReceiptVoucher[]>([]),
        canDeliveries ? fetchDeliveries() : Promise.resolve<DeliveryVoucher[]>([]),
      ]);

      setEntities(ent);
      setFormTypes(ft);
      setMovements(mov);
      setAppearance(appSet);
      setReceipts(rec);
      setDeliveries(del);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'تعذّر تحميل بيانات السجل.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  const handleAuthenticated = async (profile: UserProfile) => {
    setNeedsAdminSetup(false);
    setUserProfile(profile);
    setActiveMenu(defaultMenuForRole(profile.role));
    await refreshDataForUser(profile);
  };

  const handleLogout = () => {
    setInMemoryAuthToken(null);
    setUserProfile(null);
    setReceipts([]);
    setDeliveries([]);
    setMovements([]);
  };

  const visibleMenuItems = useMemo(() => {
    if (!userProfile) return [];
    return ALL_MENU_ITEMS.filter((item) => item.roles.includes(userProfile.role));
  }, [userProfile]);

  if (!bootReady) {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6"
      >
        <div className="text-sm text-slate-500 dark:text-slate-400">جاري تهيئة النظام...</div>
      </div>
    );
  }

  if (!userProfile) {
    return (
      <>
        <LoginView
          orgName={appearance.orgName}
          needsAdminSetup={needsAdminSetup}
          onAuthenticated={handleAuthenticated}
        />
        <OfflineIndicator />
      </>
    );
  }

  const currentMeta =
    visibleMenuItems.find((m) => m.key === activeMenu) ?? visibleMenuItems[0];

  return (
    <div
      dir="rtl"
      className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex overflow-x-hidden"
    >
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 right-0 z-50 w-64 shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-200 no-print ${
          mobileMenuOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                style={{ backgroundColor: 'var(--app-accent)' }}
              >
                <FileCheck2 className="w-4 h-4" />
              </div>
              <span className="font-bold text-sm truncate">{appearance.orgName}</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {visibleMenuItems.map((item) => {
              const Icon = item.icon;
              const active = currentMeta?.key === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveMenu(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                  style={active ? { backgroundColor: 'var(--app-accent)' } : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {userProfile.displayName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
              <span>{ROLE_ARABIC[userProfile.role]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-serial truncate" dir="ltr">
                {userProfile.username}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              aria-label="فتح القائمة"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {currentMeta?.label}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block truncate">
                {currentMeta?.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {userProfile.displayName} · {ROLE_ARABIC[userProfile.role]}
            </span>
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => refreshDataForUser(userProfile)}
              disabled={dataLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {dataError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
              {dataError}
            </div>
          )}

          {currentMeta?.key === 'receipts' &&
            (userProfile.role === 'admin' || userProfile.role === 'receiver') && (
              <ReceiptView
                user={userProfile}
                entities={entities}
                formTypes={formTypes}
                receipts={receipts}
                movements={movements}
                onRefresh={() => refreshDataForUser(userProfile)}
                onNavigateSettings={() => setActiveMenu('settings')}
              />
            )}

          {currentMeta?.key === 'deliveries' &&
            (userProfile.role === 'admin' || userProfile.role === 'deliverer') && (
              <DeliveryView
                user={userProfile}
                entities={entities}
                formTypes={formTypes}
                deliveries={deliveries}
                movements={movements}
                onRefresh={() => refreshDataForUser(userProfile)}
                onNavigateSettings={() => setActiveMenu('settings')}
              />
            )}

          {currentMeta?.key === 'inventory' && (
            <InventoryView
              orgName={appearance.orgName}
              formTypes={formTypes}
              movements={movements}
            />
          )}

          {currentMeta?.key === 'settings' && (
            <SettingsView
              user={userProfile}
              entities={entities}
              formTypes={formTypes}
              appearance={appearance}
              onUpdateAppearanceLocal={handleUpdateAppearanceLocal}
              onRefresh={() => refreshDataForUser(userProfile)}
            />
          )}
        </main>
      </div>
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
