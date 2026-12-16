export type UserRole = 'admin' | 'receiver' | 'deliverer' | 'viewer';

export type EntityKind = 'supplier' | 'department';

export type VoucherType = 'receipt' | 'delivery';

export type ReceiptSourceType = 'from_supplier' | 'return_from_department';

export type AllowedFontFamily =
  | 'IBM Plex Sans Arabic'
  | 'Cairo'
  | 'Tajawal'
  | 'Noto Sans Arabic'
  | 'Amiri';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface EntityRecord {
  id: string;
  name: string;
  kind: EntityKind;
  active: boolean;
  createdById: string;
  createdAt?: string;
}

export interface FormTypeRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  active: boolean;
  createdById: string;
  createdAt?: string;
}

export interface VoucherLineInput {
  key: string;
  formTypeId: string;
  firstSerial: string;
  lastSerial: string;
  quantity: number;
  quantityManual: boolean;
  autoNotice: string;
  notes: string;
}

export interface ReceiptVoucher {
  id: string;
  documentNumber: string;
  date: string;
  sourceType: ReceiptSourceType;
  entityId: string;
  entityName: string;
  notes: string;
  itemCount: number;
  totalQuantity: number;
  overlapConfirmed: boolean;
  createdById: string;
  createdByName: string;
  createdAt?: string;
}

export interface DeliveryVoucher {
  id: string;
  documentNumber: string;
  date: string;
  departmentId: string;
  departmentName: string;
  notes: string;
  itemCount: number;
  totalQuantity: number;
  overdraftConfirmed: boolean;
  createdById: string;
  createdByName: string;
  createdAt?: string;
}

export interface MovementRecord {
  id: string;
  voucherId: string;
  voucherType: VoucherType;
  receiptSourceType: ReceiptSourceType | '';
  documentNumber: string;
  date: string;
  entityId: string;
  entityName: string;
  formTypeId: string;
  formTypeName: string;
  quantity: number;
  quantityManual: boolean;
  firstSerial: string;
  lastSerial: string;
  isNumericRange: boolean;
  rangeStart: number;
  rangeEnd: number;
  serialPrefix: string;
  warningConfirmed: boolean;
  warningNote: string;
  notes: string;
  createdById: string;
  createdByName: string;
  createdAt?: string;
}

export interface AppAppearanceSettings {
  orgName: string;
  primaryColor: string;
  themeMode: 'light' | 'dark';
  fontFamily: AllowedFontFamily;
  fontSizePx: number;
}

export interface InventorySummaryRow {
  formTypeId: string;
  formTypeName: string;
  formTypeCode: string;
  totalReceived: number;
  totalDelivered: number;
  remaining: number;
}

export interface PeriodReportRow {
  formTypeId: string;
  formTypeName: string;
  formTypeCode: string;
  openingBalance: number;
  receivedInPeriod: number;
  deliveredInPeriod: number;
  closingBalance: number;
}

export interface OverlapConflict {
  lineKey: string;
  formTypeName: string;
  candidateFirst: string;
  candidateLast: string;
  existingDocNumber: string;
  existingDate: string;
  existingFirst: string;
  existingLast: string;
}

export interface OverdraftConflict {
  formTypeId: string;
  formTypeName: string;
  availableBalance: number;
  requestedQuantity: number;
  deficit: number;
}
