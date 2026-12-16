import type {
  AppAppearanceSettings,
  DeliveryVoucher,
  EntityKind,
  EntityRecord,
  FormTypeRecord,
  InventorySummaryRow,
  MovementRecord,
  PeriodReportRow,
  ReceiptSourceType,
  ReceiptVoucher,
  UserProfile,
  UserRole,
  VoucherLineInput,
} from '../types/models.ts';
import { evaluateSerialRange } from '../utils/serials.ts';

export const DEFAULT_APPEARANCE: AppAppearanceSettings = {
  orgName: 'إدارة المطبوعات المرقمة',
  primaryColor: '#1d4ed8',
  themeMode: 'light',
  fontFamily: 'IBM Plex Sans Arabic',
  fontSizePx: 15,
};

let authTokenInMemory: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  authTokenInMemory = token;
}

export function getInMemoryAuthToken(): string | null {
  return authTokenInMemory;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (authTokenInMemory) {
    headers.set('Authorization', `Bearer ${authTokenInMemory}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data?.error === 'string' ? data.error : 'حدث خطأ أثناء الاتصال بالخادم.';
    throw new Error(message);
  }
  return data as T;
}

export async function fetchBootstrapStatus(): Promise<{
  needsAdminSetup: boolean;
  orgName: string;
}> {
  return apiFetch('/api/auth/bootstrap-status');
}

export async function bootstrapFirstAdmin(params: {
  username: string;
  displayName: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/bootstrap-admin', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setInMemoryAuthToken(res.token);
  return res;
}

export async function loginWithCredentials(params: {
  username: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setInMemoryAuthToken(res.token);
  return res;
}

export async function changeOwnPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await apiFetch('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function fetchPublicAppearance(): Promise<AppAppearanceSettings> {
  try {
    const res = await apiFetch<{ appearance: AppAppearanceSettings }>('/api/settings/appearance');
    return res.appearance ?? DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export async function saveAppearanceSettings(
  settings: AppAppearanceSettings,
): Promise<AppAppearanceSettings> {
  const res = await apiFetch<{ appearance: AppAppearanceSettings }>('/api/settings/appearance', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  return res.appearance;
}

export async function fetchEntities(): Promise<EntityRecord[]> {
  const res = await apiFetch<{ entities: EntityRecord[] }>('/api/entities');
  return res.entities;
}

export async function saveEntity(payload: {
  id?: string;
  name: string;
  kind: EntityKind;
  active: boolean;
}): Promise<void> {
  if (payload.id) {
    await apiFetch(`/api/entities/${encodeURIComponent(payload.id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  } else {
    await apiFetch('/api/entities', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}

export async function deleteEntity(entityId: string): Promise<void> {
  await apiFetch(`/api/entities/${encodeURIComponent(entityId)}`, {
    method: 'DELETE',
  });
}

export async function fetchFormTypes(): Promise<FormTypeRecord[]> {
  const res = await apiFetch<{ formTypes: FormTypeRecord[] }>('/api/form-types');
  return res.formTypes;
}

export async function saveFormType(payload: {
  id?: string;
  name: string;
  code: string;
  description: string;
  active: boolean;
}): Promise<void> {
  if (payload.id) {
    await apiFetch(`/api/form-types/${encodeURIComponent(payload.id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  } else {
    await apiFetch('/api/form-types', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}

export async function deleteFormType(typeId: string): Promise<void> {
  await apiFetch(`/api/form-types/${encodeURIComponent(typeId)}`, {
    method: 'DELETE',
  });
}

export async function fetchUsers(): Promise<UserProfile[]> {
  const res = await apiFetch<{ users: UserProfile[] }>('/api/users');
  return res.users;
}

export async function createUserAccount(payload: {
  username: string;
  displayName: string;
  password: string;
  role: UserRole;
  active: boolean;
}): Promise<UserProfile> {
  const res = await apiFetch<{ user: UserProfile }>('/api/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.user;
}

export async function updateUserAccount(
  userId: string,
  updates: {
    displayName: string;
    role: UserRole;
    active: boolean;
    password?: string;
  },
): Promise<void> {
  await apiFetch(`/api/users/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export async function deleteUserAccount(userId: string): Promise<void> {
  await apiFetch(`/api/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

export async function fetchReceipts(): Promise<ReceiptVoucher[]> {
  const res = await apiFetch<{ receipts: ReceiptVoucher[] }>('/api/receipts');
  return res.receipts;
}

export async function createReceiptVoucher(params: {
  documentNumber: string;
  date: string;
  sourceType: ReceiptSourceType;
  entityId: string;
  notes: string;
  lines: VoucherLineInput[];
  overlapConfirmed: boolean;
  overlapNote: string;
}): Promise<string> {
  const enrichedLines = params.lines.map((l) => {
    const evalResult = evaluateSerialRange(l.firstSerial, l.lastSerial);
    return {
      formTypeId: l.formTypeId,
      firstSerial: l.firstSerial.trim(),
      lastSerial: l.lastSerial.trim(),
      quantity: Math.trunc(l.quantity),
      quantityManual: l.quantityManual,
      isNumericRange: evalResult.isNumericRange,
      rangeStart: evalResult.rangeStart,
      rangeEnd: evalResult.rangeEnd,
      serialPrefix: evalResult.serialPrefix,
      notes: l.notes.trim(),
    };
  });

  const res = await apiFetch<{ id: string }>('/api/receipts', {
    method: 'POST',
    body: JSON.stringify({
      documentNumber: params.documentNumber,
      date: params.date,
      sourceType: params.sourceType,
      entityId: params.entityId,
      notes: params.notes,
      overlapConfirmed: params.overlapConfirmed,
      overlapNote: params.overlapNote,
      lines: enrichedLines,
    }),
  });
  return res.id;
}

export async function updateReceiptVoucher(
  receiptId: string,
  params: {
    documentNumber: string;
    date: string;
    sourceType: ReceiptSourceType;
    entityId: string;
    notes: string;
    lines: VoucherLineInput[];
    overlapConfirmed: boolean;
    overlapNote: string;
  },
): Promise<void> {
  const enrichedLines = params.lines.map((l) => {
    const evalResult = evaluateSerialRange(l.firstSerial, l.lastSerial);
    return {
      formTypeId: l.formTypeId,
      firstSerial: l.firstSerial.trim(),
      lastSerial: l.lastSerial.trim(),
      quantity: Math.trunc(l.quantity),
      quantityManual: l.quantityManual,
      isNumericRange: evalResult.isNumericRange,
      rangeStart: evalResult.rangeStart,
      rangeEnd: evalResult.rangeEnd,
      serialPrefix: evalResult.serialPrefix,
      notes: l.notes.trim(),
    };
  });

  await apiFetch(`/api/receipts/${encodeURIComponent(receiptId)}`, {
    method: 'PUT',
    body: JSON.stringify({
      documentNumber: params.documentNumber,
      date: params.date,
      sourceType: params.sourceType,
      entityId: params.entityId,
      notes: params.notes,
      overlapConfirmed: params.overlapConfirmed,
      overlapNote: params.overlapNote,
      lines: enrichedLines,
    }),
  });
}

export async function deleteReceiptVoucher(receiptId: string): Promise<void> {
  await apiFetch(`/api/receipts/${encodeURIComponent(receiptId)}`, {
    method: 'DELETE',
  });
}

export async function fetchDeliveries(): Promise<DeliveryVoucher[]> {
  const res = await apiFetch<{ deliveries: DeliveryVoucher[] }>('/api/deliveries');
  return res.deliveries;
}

export async function createDeliveryVoucher(params: {
  documentNumber: string;
  date: string;
  departmentId: string;
  notes: string;
  lines: VoucherLineInput[];
  overdraftConfirmed: boolean;
  overdraftNote: string;
}): Promise<string> {
  const enrichedLines = params.lines.map((l) => {
    const evalResult = evaluateSerialRange(l.firstSerial, l.lastSerial);
    return {
      formTypeId: l.formTypeId,
      firstSerial: l.firstSerial.trim(),
      lastSerial: l.lastSerial.trim(),
      quantity: Math.trunc(l.quantity),
      quantityManual: l.quantityManual,
      isNumericRange: evalResult.isNumericRange,
      rangeStart: evalResult.rangeStart,
      rangeEnd: evalResult.rangeEnd,
      serialPrefix: evalResult.serialPrefix,
      notes: l.notes.trim(),
    };
  });

  const res = await apiFetch<{ id: string }>('/api/deliveries', {
    method: 'POST',
    body: JSON.stringify({
      documentNumber: params.documentNumber,
      date: params.date,
      departmentId: params.departmentId,
      notes: params.notes,
      overdraftConfirmed: params.overdraftConfirmed,
      overdraftNote: params.overdraftNote,
      lines: enrichedLines,
    }),
  });
  return res.id;
}

export async function updateDeliveryVoucher(
  deliveryId: string,
  params: {
    documentNumber: string;
    date: string;
    departmentId: string;
    notes: string;
    lines: VoucherLineInput[];
    overdraftConfirmed: boolean;
    overdraftNote: string;
  },
): Promise<void> {
  const enrichedLines = params.lines.map((l) => {
    const evalResult = evaluateSerialRange(l.firstSerial, l.lastSerial);
    return {
      formTypeId: l.formTypeId,
      firstSerial: l.firstSerial.trim(),
      lastSerial: l.lastSerial.trim(),
      quantity: Math.trunc(l.quantity),
      quantityManual: l.quantityManual,
      isNumericRange: evalResult.isNumericRange,
      rangeStart: evalResult.rangeStart,
      rangeEnd: evalResult.rangeEnd,
      serialPrefix: evalResult.serialPrefix,
      notes: l.notes.trim(),
    };
  });

  await apiFetch(`/api/deliveries/${encodeURIComponent(deliveryId)}`, {
    method: 'PUT',
    body: JSON.stringify({
      documentNumber: params.documentNumber,
      date: params.date,
      departmentId: params.departmentId,
      notes: params.notes,
      overdraftConfirmed: params.overdraftConfirmed,
      overdraftNote: params.overdraftNote,
      lines: enrichedLines,
    }),
  });
}

export async function deleteDeliveryVoucher(deliveryId: string): Promise<void> {
  await apiFetch(`/api/deliveries/${encodeURIComponent(deliveryId)}`, {
    method: 'DELETE',
  });
}

export async function fetchMovements(): Promise<MovementRecord[]> {
  const res = await apiFetch<{ movements: MovementRecord[] }>('/api/movements');
  return res.movements;
}

export function computeInventorySummary(
  formTypes: FormTypeRecord[],
  movements: MovementRecord[],
): InventorySummaryRow[] {
  const map = new Map<string, InventorySummaryRow>();

  for (const ft of formTypes) {
    map.set(ft.id, {
      formTypeId: ft.id,
      formTypeName: ft.name,
      formTypeCode: ft.code,
      totalReceived: 0,
      totalDelivered: 0,
      remaining: 0,
    });
  }

  for (const m of movements) {
    let row = map.get(m.formTypeId);
    if (!row) {
      row = {
        formTypeId: m.formTypeId,
        formTypeName: m.formTypeName,
        formTypeCode: '',
        totalReceived: 0,
        totalDelivered: 0,
        remaining: 0,
      };
      map.set(m.formTypeId, row);
    }
    if (m.voucherType === 'receipt') {
      row.totalReceived += m.quantity;
    } else {
      row.totalDelivered += m.quantity;
    }
    row.remaining = row.totalReceived - row.totalDelivered;
  }

  return Array.from(map.values()).sort((a, b) => a.formTypeName.localeCompare(b.formTypeName, 'ar'));
}

export function computePeriodReport(
  formTypes: FormTypeRecord[],
  movements: MovementRecord[],
  startDate: string,
  endDate: string,
): PeriodReportRow[] {
  const map = new Map<string, PeriodReportRow>();

  for (const ft of formTypes) {
    map.set(ft.id, {
      formTypeId: ft.id,
      formTypeName: ft.name,
      formTypeCode: ft.code,
      openingBalance: 0,
      receivedInPeriod: 0,
      deliveredInPeriod: 0,
      closingBalance: 0,
    });
  }

  for (const m of movements) {
    let row = map.get(m.formTypeId);
    if (!row) {
      row = {
        formTypeId: m.formTypeId,
        formTypeName: m.formTypeName,
        formTypeCode: '',
        openingBalance: 0,
        receivedInPeriod: 0,
        deliveredInPeriod: 0,
        closingBalance: 0,
      };
      map.set(m.formTypeId, row);
    }

    if (m.date < startDate) {
      row.openingBalance += m.voucherType === 'receipt' ? m.quantity : -m.quantity;
    } else if (m.date >= startDate && m.date <= endDate) {
      if (m.voucherType === 'receipt') {
        row.receivedInPeriod += m.quantity;
      } else {
        row.deliveredInPeriod += m.quantity;
      }
    }
  }

  for (const row of map.values()) {
    row.closingBalance = row.openingBalance + row.receivedInPeriod - row.deliveredInPeriod;
  }

  return Array.from(map.values()).sort((a, b) => a.formTypeName.localeCompare(b.formTypeName, 'ar'));
}
