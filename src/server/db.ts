import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'registry.db');

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'receiver', 'deliverer', 'viewer')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('supplier', 'department')),
    active INTEGER NOT NULL DEFAULT 1,
    created_by_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS form_types (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_by_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY,
    document_number TEXT NOT NULL,
    date TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK(source_type IN ('from_supplier', 'return_from_department')),
    entity_id TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    item_count INTEGER NOT NULL,
    total_quantity INTEGER NOT NULL,
    overlap_confirmed INTEGER NOT NULL DEFAULT 0,
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deliveries (
    id TEXT PRIMARY KEY,
    document_number TEXT NOT NULL,
    date TEXT NOT NULL,
    department_id TEXT NOT NULL,
    department_name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    item_count INTEGER NOT NULL,
    total_quantity INTEGER NOT NULL,
    overdraft_confirmed INTEGER NOT NULL DEFAULT 0,
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS movements (
    id TEXT PRIMARY KEY,
    voucher_id TEXT NOT NULL,
    voucher_type TEXT NOT NULL CHECK(voucher_type IN ('receipt', 'delivery')),
    receipt_source_type TEXT NOT NULL DEFAULT '',
    document_number TEXT NOT NULL,
    date TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    form_type_id TEXT NOT NULL,
    form_type_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    quantity_manual INTEGER NOT NULL DEFAULT 0,
    first_serial TEXT NOT NULL,
    last_serial TEXT NOT NULL,
    is_numeric_range INTEGER NOT NULL DEFAULT 0,
    range_start INTEGER NOT NULL DEFAULT 0,
    range_end INTEGER NOT NULL DEFAULT 0,
    serial_prefix TEXT NOT NULL DEFAULT '',
    warning_confirmed INTEGER NOT NULL DEFAULT 0,
    warning_note TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    id TEXT PRIMARY KEY,
    org_name TEXT NOT NULL,
    primary_color TEXT NOT NULL,
    theme_mode TEXT NOT NULL CHECK(theme_mode IN ('light', 'dark')),
    font_family TEXT NOT NULL,
    font_size_px INTEGER NOT NULL,
    updated_by_id TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export const DEFAULT_APPEARANCE = {
  orgName: 'إدارة المطبوعات المرقمة',
  primaryColor: '#1d4ed8',
  themeMode: 'light' as const,
  fontFamily: 'IBM Plex Sans Arabic',
  fontSizePx: 15,
};
