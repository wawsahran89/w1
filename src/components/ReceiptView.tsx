import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createReceiptVoucher,
  deleteReceiptVoucher,
  updateReceiptVoucher,
} from '../services/apiService.ts';
import type {
  EntityRecord,
  FormTypeRecord,
  MovementRecord,
  OverlapConflict,
  ReceiptSourceType,
  ReceiptVoucher,
  UserProfile,
  VoucherLineInput,
} from '../types/models.ts';
import { detectReceiptOverlaps, evaluateSerialRange } from '../utils/serials.ts';

interface ReceiptViewProps {
  user: UserProfile;
  entities: EntityRecord[];
  formTypes: FormTypeRecord[];
  receipts: ReceiptVoucher[];
  movements: MovementRecord[];
  onRefresh: () => Promise<void>;
  onNavigateSettings: () => void;
}

function createEmptyLine(): VoucherLineInput {
  return {
    key: crypto.randomUUID(),
    formTypeId: '',
    firstSerial: '',
    lastSerial: '',
    quantity: 0,
    quantityManual: false,
    autoNotice: '',
    notes: '',
  };
}

export const ReceiptView: React.FC<ReceiptViewProps> = ({
  user,
  entities,
  formTypes,
  receipts,
  movements,
  onRefresh,
  onNavigateSettings,
}) => {
  const canWrite = user.role === 'admin' || user.role === 'receiver';
  const isAdmin = user.role === 'admin';

  const supplierEntities = useMemo(
    () => entities.filter((e) => e.active && e.kind === 'supplier'),
    [entities],
  );
  const departmentEntities = useMemo(
    () => entities.filter((e) => e.active && e.kind === 'department'),
    [entities],
  );
  const activeFormTypes = useMemo(() => formTypes.filter((f) => f.active), [formTypes]);

  const formSectionRef = React.useRef<HTMLElement | null>(null);

  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<ReceiptSourceType>('from_supplier');
  const [documentNumber, setDocumentNumber] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entityId, setEntityId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<VoucherLineInput[]>(() => [createEmptyLine()]);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [overlapConflicts, setOverlapConflicts] = useState<OverlapConflict[] | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<ReceiptVoucher | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const formTypeMap = useMemo(() => new Map(formTypes.map((f) => [f.id, f])), [formTypes]);
  const selectableEntities = useMemo(() => {
    const base = sourceType === 'from_supplier' ? supplierEntities : departmentEntities;
    if (!editingReceiptId || !entityId || base.some((e) => e.id === entityId)) {
      return base;
    }
    const existingEnt = entities.find((e) => e.id === entityId);
    return existingEnt ? [existingEnt, ...base] : base;
  }, [sourceType, supplierEntities, departmentEntities, editingReceiptId, entityId, entities]);

  const handleSourceTypeChange = (nextSource: ReceiptSourceType) => {
    setSourceType(nextSource);
    setEntityId('');
  };

  const resetForm = () => {
    setEditingReceiptId(null);
    setSourceType('from_supplier');
    setDocumentNumber('');
    setDate(new Date().toISOString().slice(0, 10));
    setEntityId('');
    setNotes('');
    setLines([createEmptyLine()]);
  };

  const handleStartEdit = (rec: ReceiptVoucher) => {
    setErrorMsg('');
    setSuccessMsg('');
    setOverlapConflicts(null);
    const recMovements = movements.filter(
      (m) => m.voucherId === rec.id && m.voucherType === 'receipt',
    );
    setEditingReceiptId(rec.id);
    setSourceType(rec.sourceType);
    setDocumentNumber(rec.documentNumber);
    setDate(rec.date);
    setEntityId(rec.entityId);
    setNotes(rec.notes);
    setLines(
      recMovements.length > 0
        ? recMovements.map((m) => {
            const evalRes = evaluateSerialRange(m.firstSerial, m.lastSerial);
            return {
              key: crypto.randomUUID(),
              formTypeId: m.formTypeId,
              firstSerial: m.firstSerial,
              lastSerial: m.lastSerial,
              quantity: m.quantity,
              quantityManual: m.quantityManual,
              autoNotice: evalRes.canAutoCalculate ? '' : evalRes.notice,
              notes: m.notes,
            };
          })
        : [createEmptyLine()],
    );
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const updateLine = (key: string, patch: Partial<VoucherLineInput>) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const updated = { ...line, ...patch };
        if ('firstSerial' in patch || 'lastSerial' in patch || patch.quantityManual === false) {
          if (!updated.firstSerial.trim() || !updated.lastSerial.trim()) {
            updated.autoNotice = '';
            if (!line.quantityManual || patch.quantityManual === false) {
              updated.quantity = 0;
              updated.quantityManual = false;
            }
          } else {
            const evaluation = evaluateSerialRange(updated.firstSerial, updated.lastSerial);
            if (evaluation.canAutoCalculate && evaluation.quantity !== null) {
              updated.quantity = evaluation.quantity;
              updated.quantityManual = false;
              updated.autoNotice = '';
            } else {
              updated.quantityManual = true;
              updated.autoNotice = evaluation.notice;
            }
          }
        }
        return updated;
      }),
    );
  };

  const handleAddLine = () => {
    setLines((prev) => [...prev, createEmptyLine()]);
  };

  const handleRemoveLine = (key: string) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const validateForm = (): string | null => {
    if (!documentNumber.trim()) return 'يرجى إدخال رقم مستند الاستلام.';
    if (!date) return 'يرجى تحديد تاريخ المستند.';
    if (!entityId) {
      return sourceType === 'from_supplier'
        ? 'يرجى اختيار الجهة المسلِّمة.'
        : 'يرجى اختيار الجهة المستلمة المُرجِعة.';
    }
    if (lines.length === 0) return 'يجب إضافة مادة واحدة على الأقل.';

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const rowNum = i + 1;
      if (!l.formTypeId) return `يرجى اختيار نوع المطبوعة في السطر رقم ${rowNum}.`;
      if (!l.firstSerial.trim()) return `يرجى إدخال أول رقم تسلسلي في السطر رقم ${rowNum}.`;
      if (!l.lastSerial.trim()) return `يرجى إدخال آخر رقم تسلسلي في السطر رقم ${rowNum}.`;
      if (!Number.isInteger(l.quantity) || l.quantity <= 0) {
        return `يرجى إدخال كمية صحيحة موجبة في السطر رقم ${rowNum}.`;
      }
    }
    return null;
  };

  const commitReceipt = async (overlapConfirmed: boolean, overlapNote: string) => {
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const wasEditing = Boolean(editingReceiptId);
      if (editingReceiptId) {
        await updateReceiptVoucher(editingReceiptId, {
          documentNumber,
          date,
          sourceType,
          entityId,
          notes,
          lines,
          overlapConfirmed,
          overlapNote,
        });
      } else {
        await createReceiptVoucher({
          documentNumber,
          date,
          sourceType,
          entityId,
          notes,
          lines,
          overlapConfirmed,
          overlapNote,
        });
      }

      setOverlapConflicts(null);
      resetForm();
      setSuccessMsg(
        wasEditing
          ? 'تم تحديث مستند الاستلام وتحديث المخزون بنجاح.'
          : sourceType === 'return_from_department'
            ? 'تم حفظ مستند استلام الراجع وإضافته إلى المخزون بنجاح.'
            : 'تم حفظ مستند الاستلام وتحديث المخزون بنجاح.',
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حفظ مستند الاستلام.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const validationError = validateForm();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    const candidateLines = lines.map((l) => ({
      key: l.key,
      formTypeId: l.formTypeId,
      formTypeName: formTypeMap.get(l.formTypeId)?.name ?? '',
      firstSerial: l.firstSerial,
      lastSerial: l.lastSerial,
    }));

    const conflicts = detectReceiptOverlaps(
      candidateLines,
      movements,
      editingReceiptId ?? undefined,
    );
    if (conflicts.length > 0) {
      setOverlapConflicts(conflicts);
      return;
    }

    await commitReceipt(false, '');
  };

  const handleConfirmDeleteReceipt = async () => {
    if (!confirmDeleteTarget) return;
    const receiptId = confirmDeleteTarget.id;
    setDeletingId(receiptId);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteReceiptVoucher(receiptId);
      if (editingReceiptId === receiptId) {
        resetForm();
      }
      if (expandedId === receiptId) {
        setExpandedId(null);
      }
      setConfirmDeleteTarget(null);
      setSuccessMsg('تم حذف مستند الاستلام وتحديث المخزون بنجاح.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حذف مستند الاستلام.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredReceipts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return receipts;
    return receipts.filter(
      (r) =>
        r.documentNumber.toLowerCase().includes(q) ||
        r.entityName.toLowerCase().includes(q) ||
        r.date.includes(q),
    );
  }, [receipts, searchTerm]);

  const totalFormQty = useMemo(
    () => lines.reduce((sum, l) => sum + (Number.isFinite(l.quantity) ? l.quantity : 0), 0),
    [lines],
  );

  return (
    <div className="space-y-6">
      {canWrite && (
        <section
          ref={formSectionRef}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingReceiptId
                  ? `تعديل مستند الاستلام (${documentNumber || 'بدون رقم'})`
                  : 'تسجيل مستند استلام جديد'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                يمكن الاستلام من جهة مسلِّمة أو تسجيل راجع مطبوعات من جهة مستلمة، مع حفظ الأرقام
                التسلسلية كنصوص.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {editingReceiptId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>إلغاء التعديل</span>
                </button>
              )}
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-serial">
                إجمالي الكمية: <strong className="text-slate-900 dark:text-white">{totalFormQty}</strong>
              </div>
            </div>
          </div>

          {(selectableEntities.length === 0 || activeFormTypes.length === 0) && (
            <div className="p-4 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {selectableEntities.length === 0
                    ? sourceType === 'from_supplier'
                      ? 'لا توجد جهات مسلِّمة مفعّلة حالياً — أضف جهة مسلِّمة من الإعدادات.'
                      : 'لا توجد جهات مستلمة مفعّلة حالياً لتسجيل الراجع منها.'
                    : 'لا توجد أنواع مطبوعات مفعّلة حالياً — أضف نوع مطبوعة من الإعدادات.'}
                </span>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={onNavigateSettings}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 cursor-pointer whitespace-nowrap"
                >
                  الانتقال إلى الإعدادات
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نوع الاستلام
              </label>
              <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleSourceTypeChange('from_supplier')}
                  className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                    sourceType === 'from_supplier'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  استلام من جهة مسلِّمة
                </button>
                <button
                  type="button"
                  onClick={() => handleSourceTypeChange('return_from_department')}
                  className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                    sourceType === 'return_from_department'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  راجع من جهة مستلمة
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  رقم المستند
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="مثال: RCV-2026-001"
                  maxLength={80}
                  className="w-full px-3 py-2 text-sm text-right font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  تاريخ المستند
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-serial rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {sourceType === 'from_supplier' ? 'الجهة المسلِّمة' : 'الجهة المستلمة (الراجع منها)'}
                </label>
                <select
                  value={entityId}
                  onChange={(e) => setEntityId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2"
                >
                  <option value="">
                    {sourceType === 'from_supplier'
                      ? 'اختر الجهة المسلِّمة...'
                      : 'اختر الجهة المستلمة...'}
                  </option>
                  {selectableEntities.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  قائمة المواد المستلمة
                </h3>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة مادة</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold w-10">#</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[190px]">نوع المطبوعة</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[150px]">أول رقم تسلسلي</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[150px]">آخر رقم تسلسلي</th>
                      <th className="py-2.5 px-3 font-semibold w-32">الكمية</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[140px]">ملاحظات البند</th>
                      <th className="py-2.5 px-3 font-semibold w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {lines.map((line, index) => (
                      <React.Fragment key={line.key}>
                        <tr className="align-top">
                          <td className="py-2.5 px-3 font-mono-serial text-xs text-slate-500 pt-4">
                            {index + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              value={line.formTypeId}
                              onChange={(e) =>
                                updateLine(line.key, { formTypeId: e.target.value })
                              }
                              className="w-full px-2.5 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              <option value="">اختر النوع...</option>
                              {activeFormTypes.map((ft) => (
                                <option key={ft.id} value={ft.id}>
                                  {ft.name} {ft.code ? `(${ft.code})` : ''}
                                </option>
                              ))}
                              {line.formTypeId &&
                                !activeFormTypes.some((f) => f.id === line.formTypeId) &&
                                formTypeMap.has(line.formTypeId) && (
                                  <option value={line.formTypeId}>
                                    {formTypeMap.get(line.formTypeId)!.name} (معطّل)
                                  </option>
                                )}
                            </select>
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              dir="ltr"
                              value={line.firstSerial}
                              onChange={(e) =>
                                updateLine(line.key, { firstSerial: e.target.value })
                              }
                              placeholder="A-0001"
                              maxLength={80}
                              className="w-full px-2.5 py-2 text-sm text-right font-mono-serial rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              dir="ltr"
                              value={line.lastSerial}
                              onChange={(e) =>
                                updateLine(line.key, { lastSerial: e.target.value })
                              }
                              placeholder="A-0100"
                              maxLength={80}
                              className="w-full px-2.5 py-2 text-sm text-right font-mono-serial rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min={1}
                              placeholder="0"
                              value={line.quantity > 0 ? line.quantity : ''}
                              onChange={(e) => {
                                const parsed = Number.parseInt(e.target.value, 10);
                                updateLine(line.key, {
                                  quantity: Number.isNaN(parsed) || parsed < 0 ? 0 : parsed,
                                  quantityManual: true,
                                });
                              }}
                              readOnly={
                                !line.quantityManual &&
                                !line.autoNotice &&
                                Boolean(line.firstSerial && line.lastSerial)
                              }
                              className={`w-full px-2.5 py-2 text-sm font-mono-serial rounded-md border ${
                                line.autoNotice
                                  ? 'border-amber-400 bg-amber-50/50 dark:bg-amber-950/20'
                                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateLine(line.key, { quantityManual: !line.quantityManual })
                              }
                              className="mt-1 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer"
                            >
                              {line.quantityManual ? 'إدخال يدوي' : 'احتساب تلقائي (تعديل)'}
                            </button>
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              value={line.notes}
                              onChange={(e) => updateLine(line.key, { notes: e.target.value })}
                              placeholder="اختياري"
                              maxLength={400}
                              className="w-full px-2.5 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="py-2.5 px-3 pt-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(line.key)}
                              disabled={lines.length <= 1}
                              title="حذف السطر"
                              className="p-1.5 rounded text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                        {line.autoNotice && (
                          <tr className="bg-amber-50/60 dark:bg-amber-950/20">
                            <td
                              colSpan={7}
                              className="px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>{line.autoNotice}</span>
                              </span>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex-1 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ملاحظات المستند (اختياري)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  placeholder="بيان إضافي حول سند الاستلام..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {editingReceiptId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    إلغاء التعديل
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || selectableEntities.length === 0 || activeFormTypes.length === 0}
                  className="px-6 py-2.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition-opacity"
                  style={{ backgroundColor: 'var(--app-accent)' }}
                >
                  {saving
                    ? 'جاري الحفظ...'
                    : editingReceiptId
                      ? 'حفظ التعديلات'
                      : 'حفظ مستند الاستلام'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              سجل مستندات الاستلام
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filteredReceipts.length} مستند مسجّل
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث برقم المستند أو الجهة..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        {filteredReceipts.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            لا توجد مستندات استلام مسجّلة حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">رقم المستند</th>
                  <th className="py-2.5 px-3 font-semibold">التاريخ</th>
                  <th className="py-2.5 px-3 font-semibold">نوع الاستلام</th>
                  <th className="py-2.5 px-3 font-semibold">الجهة</th>
                  <th className="py-2.5 px-3 font-semibold">المواد</th>
                  <th className="py-2.5 px-3 font-semibold">إجمالي الكمية</th>
                  <th className="py-2.5 px-3 font-semibold">الحالة</th>
                  <th className="py-2.5 px-3 font-semibold">الموظف</th>
                  <th className="py-2.5 px-3 font-semibold w-24">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredReceipts.map((rec) => {
                  const isExpanded = expandedId === rec.id;
                  const recMovements = movements.filter((m) => m.voucherId === rec.id);

                  return (
                    <React.Fragment key={rec.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono-serial font-medium text-right" dir="ltr">
                          {rec.documentNumber}
                        </td>
                        <td className="py-2.5 px-3 font-mono-serial text-xs">{rec.date}</td>
                        <td className="py-2.5 px-3 text-xs font-medium">
                          {rec.sourceType === 'return_from_department'
                            ? 'راجع من جهة مستلمة'
                            : 'من جهة مسلِّمة'}
                        </td>
                        <td className="py-2.5 px-3">{rec.entityName}</td>
                        <td className="py-2.5 px-3 font-mono-serial">{rec.itemCount}</td>
                        <td className="py-2.5 px-3 font-mono-serial font-semibold">
                          {rec.totalQuantity}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {rec.overlapConfirmed ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>حفظ مع تداخل مؤكد</span>
                            </span>
                          ) : (
                            <span className="text-slate-600 dark:text-slate-400">سليم</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400">
                          {rec.createdByName}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                              title="عرض التفاصيل"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                            {canWrite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(rec)}
                                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                  title="تعديل المستند"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === rec.id}
                                  onClick={() => setConfirmDeleteTarget(rec)}
                                  className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="حذف المستند"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/80 dark:bg-slate-950/60">
                          <td colSpan={9} className="p-4">
                            <div className="space-y-2">
                              {rec.notes && (
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                  ملاحظات: {rec.notes}
                                </p>
                              )}
                              <table className="w-full text-xs border border-slate-200 dark:border-slate-800 rounded bg-white dark:bg-slate-900">
                                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  <tr>
                                    <th className="py-2 px-3 text-right">النوع</th>
                                    <th className="py-2 px-3 text-right">أول رقم تسلسلي</th>
                                    <th className="py-2 px-3 text-right">آخر رقم تسلسلي</th>
                                    <th className="py-2 px-3 text-right">الكمية</th>
                                    <th className="py-2 px-3 text-right">ملاحظات</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {recMovements.map((m) => (
                                    <tr key={m.id}>
                                      <td className="py-2 px-3 font-medium">{m.formTypeName}</td>
                                      <td className="py-2 px-3 font-mono-serial text-right" dir="ltr">
                                        {m.firstSerial}
                                      </td>
                                      <td className="py-2 px-3 font-mono-serial text-right" dir="ltr">
                                        {m.lastSerial}
                                      </td>
                                      <td className="py-2 px-3 font-mono-serial font-semibold">
                                        {m.quantity}
                                      </td>
                                      <td className="py-2 px-3 text-slate-500">
                                        {m.notes || m.warningNote || '-'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {overlapConflicts && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold">تحذير: تداخل في النطاق التسلسلي للاستلام</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              الأرقام التسلسلية المدخلة تتداخل مع نطاقات مستلمة مسبقاً لنفس نوع المطبوعة:
            </p>
            <div className="max-h-56 overflow-y-auto space-y-2 border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50 dark:bg-slate-950 text-xs">
              {overlapConflicts.map((c, idx) => (
                <div
                  key={idx}
                  className="pb-2 last:pb-0 border-b last:border-b-0 border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {c.formTypeName}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    النطاق الجديد:{' '}
                    <span className="font-mono-serial" dir="ltr">
                      {c.candidateFirst} .. {c.candidateLast}
                    </span>
                  </div>
                  <div className="text-amber-700 dark:text-amber-300">
                    يتداخل مع مستند ({c.existingDocNumber} / {c.existingDate}):{' '}
                    <span className="font-mono-serial" dir="ltr">
                      {c.existingFirst} .. {c.existingLast}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setOverlapConflicts(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                إلغاء للمراجعة
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  commitReceipt(
                    true,
                    `تأكيد تداخل مع مستند ${overlapConflicts[0].existingDocNumber}`,
                  )
                }
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
              >
                {saving ? 'جاري الحفظ...' : 'تأكيد الحفظ رغم التداخل'}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold">تأكيد حذف مستند الاستلام</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              هل أنت متأكد من حذف مستند الاستلام رقم{' '}
              <strong className="font-mono-serial" dir="ltr">
                {confirmDeleteTarget.documentNumber}
              </strong>{' '}
              ({confirmDeleteTarget.entityName})؟ سيتم حذف جميع حركاته من المخزون.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingId === confirmDeleteTarget.id}
                onClick={handleConfirmDeleteReceipt}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
              >
                {deletingId === confirmDeleteTarget.id ? 'جاري الحذف...' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
