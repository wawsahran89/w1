import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Search,
} from 'lucide-react';
import {
  computeInventorySummary,
  computePeriodReport,
} from '../services/apiService.ts';
import type { FormTypeRecord, MovementRecord } from '../types/models.ts';
import {
  exportElementToPdf,
  exportMovementsToExcel,
  exportPeriodReportToExcel,
  exportSummaryToExcel,
} from '../utils/exports.ts';

interface InventoryViewProps {
  orgName: string;
  formTypes: FormTypeRecord[];
  movements: MovementRecord[];
}

type InventoryTab = 'summary' | 'ledger' | 'period';

export const InventoryView: React.FC<InventoryViewProps> = ({
  orgName,
  formTypes,
  movements,
}) => {
  const [activeTab, setActiveTab] = useState<InventoryTab>('summary');
  const [exportingPdf, setExportingPdf] = useState(false);

  // Summary state
  const [summarySearch, setSummarySearch] = useState('');

  // Ledger state
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | 'receipt' | 'delivery'>('all');
  const [ledgerFormTypeFilter, setLedgerFormTypeFilter] = useState('');
  const [ledgerFromDate, setLedgerFromDate] = useState('');
  const [ledgerToDate, setLedgerToDate] = useState('');

  // Period report state
  const todayStr = new Date().toISOString().slice(0, 10);
  const firstOfMonthStr = `${todayStr.slice(0, 7)}-01`;
  const [periodMode, setPeriodMode] = useState<'day' | 'range'>('range');
  const [singleDay, setSingleDay] = useState(todayStr);
  const [rangeStart, setRangeStart] = useState(firstOfMonthStr);
  const [rangeEnd, setRangeEnd] = useState(todayStr);

  const summaryPrintRef = useRef<HTMLDivElement>(null);
  const ledgerPrintRef = useRef<HTMLDivElement>(null);
  const periodPrintRef = useRef<HTMLDivElement>(null);

  const summaryRows = useMemo(
    () => computeInventorySummary(formTypes, movements),
    [formTypes, movements],
  );

  const filteredSummary = useMemo(() => {
    const q = summarySearch.trim().toLowerCase();
    if (!q) return summaryRows;
    return summaryRows.filter(
      (r) =>
        r.formTypeName.toLowerCase().includes(q) ||
        r.formTypeCode.toLowerCase().includes(q),
    );
  }, [summaryRows, summarySearch]);

  const kpiTotals = useMemo(
    () => ({
      received: summaryRows.reduce((s, r) => s + r.totalReceived, 0),
      delivered: summaryRows.reduce((s, r) => s + r.totalDelivered, 0),
      remaining: summaryRows.reduce((s, r) => s + r.remaining, 0),
      typesCount: summaryRows.length,
    }),
    [summaryRows],
  );

  const filteredMovements = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return movements.filter((m) => {
      if (ledgerTypeFilter !== 'all' && m.voucherType !== ledgerTypeFilter) return false;
      if (ledgerFormTypeFilter && m.formTypeId !== ledgerFormTypeFilter) return false;
      if (ledgerFromDate && m.date < ledgerFromDate) return false;
      if (ledgerToDate && m.date > ledgerToDate) return false;
      if (q) {
        const hit =
          m.documentNumber.toLowerCase().includes(q) ||
          m.entityName.toLowerCase().includes(q) ||
          m.formTypeName.toLowerCase().includes(q) ||
          m.firstSerial.toLowerCase().includes(q) ||
          m.lastSerial.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [
    movements,
    ledgerSearch,
    ledgerTypeFilter,
    ledgerFormTypeFilter,
    ledgerFromDate,
    ledgerToDate,
  ]);

  const effectiveStart =
    periodMode === 'day' ? singleDay : rangeStart <= rangeEnd ? rangeStart : rangeEnd;
  const effectiveEnd =
    periodMode === 'day' ? singleDay : rangeStart <= rangeEnd ? rangeEnd : rangeStart;

  const periodRows = useMemo(
    () => computePeriodReport(formTypes, movements, effectiveStart, effectiveEnd),
    [formTypes, movements, effectiveStart, effectiveEnd],
  );

  const handleExportPdf = async (ref: React.RefObject<HTMLDivElement | null>, filename: string) => {
    if (!ref.current) return;
    setExportingPdf(true);
    try {
      await exportElementToPdf(ref.current, filename);
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation segmented bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="inline-flex max-w-full overflow-x-auto items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'summary'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            إجماليات الأنواع والمخزون
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'ledger'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            سجل الحركات
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('period')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'period'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            تقرير يوم أو فترة
          </button>
        </div>
      </div>

      {/* Tab 1: Per-Type Totals & Overall Grand Totals in Separate Sections */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          {/* Section 1: Per-type totals and balances */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 no-print">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={summarySearch}
                  onChange={(e) => setSummarySearch(e.target.value)}
                  placeholder="بحث بنوع المطبوعة أو الرمز..."
                  className="w-full pr-9 pl-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportSummaryToExcel(filteredSummary, orgName)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>تصدير Excel</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() =>
                    handleExportPdf(summaryPrintRef, `ملخص-المخزون-${todayStr}.pdf`)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                  style={{ backgroundColor: 'var(--app-accent)' }}
                >
                  <Download className="w-4 h-4" />
                  <span>{exportingPdf ? 'جاري التصدير...' : 'تصدير PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة</span>
                </button>
              </div>
            </div>

            <div ref={summaryPrintRef} className="space-y-4 bg-white dark:bg-slate-900 p-2 rounded-lg">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  إجماليات كل الأنواع وأرصدتها
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {orgName} · تاريخ التقرير: {todayStr}
                </p>
              </div>

              {filteredSummary.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  لا توجد أنواع مطبوعات مطابقة للعرض.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-sm text-right">
                    <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">الرمز</th>
                        <th className="py-2.5 px-3 font-semibold">نوع المطبوعة</th>
                        <th className="py-2.5 px-3 font-semibold">المستلم</th>
                        <th className="py-2.5 px-3 font-semibold">المسلَّم</th>
                        <th className="py-2.5 px-3 font-semibold">المتبقي</th>
                        <th className="py-2.5 px-3 font-semibold">حالة الرصيد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSummary.map((row) => (
                        <tr
                          key={row.formTypeId}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="py-2.5 px-3 font-mono-serial text-xs text-slate-500">
                            {row.formTypeCode || '-'}
                          </td>
                          <td className="py-2.5 px-3 font-medium">{row.formTypeName}</td>
                          <td className="py-2.5 px-3 font-mono-serial">
                            {row.totalReceived.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 px-3 font-mono-serial">
                            {row.totalDelivered.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 px-3 font-mono-serial font-bold">
                            {row.remaining.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 px-3 text-xs">
                            {row.remaining < 0 ? (
                              <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>عجز (رصيد سالب)</span>
                              </span>
                            ) : row.remaining === 0 ? (
                              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>نفد الرصيد</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>متوفر</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Overall Grand Totals (Separate paragraph/section) */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                الإجمالي العام للمخزون
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                خلاصة إجمالي المستلم وإجمالي المسلَّم وإجمالي المتبقي لجميع أنواع المطبوعات ({kpiTotals.typesCount} نوع)
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي المستلم</div>
                <div className="text-2xl font-bold font-mono-serial mt-1 text-emerald-700 dark:text-emerald-400">
                  {kpiTotals.received.toLocaleString('en-US')}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي المسلَّم</div>
                <div className="text-2xl font-bold font-mono-serial mt-1 text-amber-700 dark:text-amber-400">
                  {kpiTotals.delivered.toLocaleString('en-US')}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي المتبقي</div>
                <div className="text-2xl font-bold font-mono-serial mt-1 text-slate-900 dark:text-white">
                  {kpiTotals.remaining.toLocaleString('en-US')}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Movement Ledger */}
      {activeTab === 'ledger' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 no-print">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="بحث برقم المستند، الجهة، أو الرقم التسلسلي..."
                className="w-full pr-9 pl-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <select
              value={ledgerTypeFilter}
              onChange={(e) =>
                setLedgerTypeFilter(e.target.value as 'all' | 'receipt' | 'delivery')
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">كل الحركات</option>
              <option value="receipt">استلام فقط</option>
              <option value="delivery">تسليم فقط</option>
            </select>

            <select
              value={ledgerFormTypeFilter}
              onChange={(e) => setLedgerFormTypeFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">كل أنواع المطبوعات</option>
              {formTypes.map((ft) => (
                <option key={ft.id} value={ft.id}>
                  {ft.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={ledgerFromDate}
                onChange={(e) => setLedgerFromDate(e.target.value)}
                title="من تاريخ"
                className="w-full px-2 py-2 text-xs font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                value={ledgerToDate}
                onChange={(e) => setLedgerToDate(e.target.value)}
                title="إلى تاريخ"
                className="w-full px-2 py-2 text-xs font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              عدد الحركات المطابقة:{' '}
              <strong className="font-mono-serial">{filteredMovements.length}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportMovementsToExcel(filteredMovements, orgName)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>تصدير Excel</span>
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() =>
                  handleExportPdf(ledgerPrintRef, `سجل-الحركات-${todayStr}.pdf`)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                style={{ backgroundColor: 'var(--app-accent)' }}
              >
                <Download className="w-4 h-4" />
                <span>{exportingPdf ? 'جاري التصدير...' : 'تصدير PDF'}</span>
              </button>
            </div>
          </div>

          <div ref={ledgerPrintRef} className="space-y-4 bg-white dark:bg-slate-900 p-2 rounded-lg">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                سجل حركات استلام وتسليم المطبوعات المرقمة
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {orgName} · تاريخ الاستخراج: {todayStr}
              </p>
            </div>

            {filteredMovements.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                لا توجد حركات مسجّلة تطابق معايير البحث.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs sm:text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">التاريخ</th>
                      <th className="py-2.5 px-3 font-semibold">الحركة</th>
                      <th className="py-2.5 px-3 font-semibold">رقم المستند</th>
                      <th className="py-2.5 px-3 font-semibold">الجهة</th>
                      <th className="py-2.5 px-3 font-semibold">نوع المطبوعة</th>
                      <th className="py-2.5 px-3 font-semibold">أول رقم</th>
                      <th className="py-2.5 px-3 font-semibold">آخر رقم</th>
                      <th className="py-2.5 px-3 font-semibold">الكمية</th>
                      <th className="py-2.5 px-3 font-semibold">المستخدم</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredMovements.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono-serial text-xs">{m.date}</td>
                        <td className="py-2 px-3 text-xs font-semibold">
                          {m.voucherType === 'receipt' ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {m.receiptSourceType === 'return_from_department'
                                ? 'استلام (راجع)'
                                : 'استلام'}
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400">تسليم</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono-serial text-right" dir="ltr">
                          {m.documentNumber}
                        </td>
                        <td className="py-2 px-3">{m.entityName}</td>
                        <td className="py-2 px-3">{m.formTypeName}</td>
                        <td className="py-2 px-3 font-mono-serial text-right" dir="ltr">
                          {m.firstSerial}
                        </td>
                        <td className="py-2 px-3 font-mono-serial text-right" dir="ltr">
                          {m.lastSerial}
                        </td>
                        <td className="py-2 px-3 font-mono-serial font-semibold">{m.quantity}</td>
                        <td className="py-2 px-3 text-xs text-slate-500">{m.createdByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab 3: Daily or Period Report */}
      {activeTab === 'period' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4 no-print border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  نطاق التقرير
                </label>
                <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setPeriodMode('day')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      periodMode === 'day'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    يوم محدد
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodMode('range')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      periodMode === 'range'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    فترة زمنية
                  </button>
                </div>
              </div>

              {periodMode === 'day' ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    التاريخ
                  </label>
                  <input
                    type="date"
                    value={singleDay}
                    onChange={(e) => setSingleDay(e.target.value)}
                    className="px-3 py-2 text-sm font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                      من تاريخ
                    </label>
                    <input
                      type="date"
                      value={rangeStart}
                      onChange={(e) => setRangeStart(e.target.value)}
                      className="px-3 py-2 text-sm font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                      إلى تاريخ
                    </label>
                    <input
                      type="date"
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(e.target.value)}
                      className="px-3 py-2 text-sm font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportPeriodReportToExcel(periodRows, orgName, effectiveStart, effectiveEnd)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>تصدير Excel</span>
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() =>
                  handleExportPdf(
                    periodPrintRef,
                    `تقرير-المخزون-${effectiveStart}-${effectiveEnd}.pdf`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                style={{ backgroundColor: 'var(--app-accent)' }}
              >
                <FileText className="w-4 h-4" />
                <span>{exportingPdf ? 'جاري التصدير...' : 'تصدير PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة</span>
              </button>
            </div>
          </div>

          <div ref={periodPrintRef} className="space-y-4 bg-white dark:bg-slate-900 p-2 rounded-lg">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {effectiveStart === effectiveEnd
                  ? `تقرير حركة المخزون ليوم ${effectiveStart}`
                  : `تقرير حركة المخزون للفترة من ${effectiveStart} إلى ${effectiveEnd}`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {orgName} · يشمل الرصيد الافتتاحي والمستلم والمسلَّم والرصيد الختامي
              </p>
            </div>

            {periodRows.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                لا توجد أنواع مطبوعات لعرض التقرير.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">الرمز</th>
                      <th className="py-2.5 px-3 font-semibold">نوع المطبوعة</th>
                      <th className="py-2.5 px-3 font-semibold">الرصيد الافتتاحي</th>
                      <th className="py-2.5 px-3 font-semibold">المستلم</th>
                      <th className="py-2.5 px-3 font-semibold">المسلَّم</th>
                      <th className="py-2.5 px-3 font-semibold">الرصيد الختامي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {periodRows.map((row) => (
                      <tr
                        key={row.formTypeId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 px-3 font-mono-serial text-xs text-slate-500">
                          {row.formTypeCode || '-'}
                        </td>
                        <td className="py-2.5 px-3 font-medium">{row.formTypeName}</td>
                        <td className="py-2.5 px-3 font-mono-serial">
                          {row.openingBalance.toLocaleString('en-US')}
                        </td>
                        <td className="py-2.5 px-3 font-mono-serial text-emerald-700 dark:text-emerald-400">
                          {row.receivedInPeriod.toLocaleString('en-US')}
                        </td>
                        <td className="py-2.5 px-3 font-mono-serial text-amber-700 dark:text-amber-400">
                          {row.deliveredInPeriod.toLocaleString('en-US')}
                        </td>
                        <td className="py-2.5 px-3 font-mono-serial font-bold">
                          {row.closingBalance.toLocaleString('en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 font-bold text-xs">
                    <tr>
                      <td className="py-2.5 px-3" colSpan={2}>
                        الإجمالي
                      </td>
                      <td className="py-2.5 px-3 font-mono-serial">
                        {periodRows
                          .reduce((s, r) => s + r.openingBalance, 0)
                          .toLocaleString('en-US')}
                      </td>
                      <td className="py-2.5 px-3 font-mono-serial">
                        {periodRows
                          .reduce((s, r) => s + r.receivedInPeriod, 0)
                          .toLocaleString('en-US')}
                      </td>
                      <td className="py-2.5 px-3 font-mono-serial">
                        {periodRows
                          .reduce((s, r) => s + r.deliveredInPeriod, 0)
                          .toLocaleString('en-US')}
                      </td>
                      <td className="py-2.5 px-3 font-mono-serial">
                        {periodRows
                          .reduce((s, r) => s + r.closingBalance, 0)
                          .toLocaleString('en-US')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
