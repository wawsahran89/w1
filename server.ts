import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  type AuthedRequest,
  getEnvAdminPasscode,
  hasAnyAdminUser,
  hashPassword,
  requireAuth,
  requireRole,
  type ServerUserRole,
  signAuthToken,
  verifyPassword,
} from './src/server/auth.ts';
import { db, DEFAULT_APPEARANCE } from './src/server/db.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

const ALLOWED_ROLES: ServerUserRole[] = ['admin', 'receiver', 'deliverer', 'viewer'];
const ALLOWED_FONTS = new Set([
  'IBM Plex Sans Arabic',
  'Cairo',
  'Tajawal',
  'Noto Sans Arabic',
  'Amiri',
]);

function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getAppearanceRow() {
  const row = db
    .prepare(
      `SELECT org_name, primary_color, theme_mode, font_family, font_size_px
       FROM app_settings WHERE id = 'appearance'`,
    )
    .get() as
    | {
        org_name: string;
        primary_color: string;
        theme_mode: 'light' | 'dark';
        font_family: string;
        font_size_px: number;
      }
    | undefined;

  if (!row) return DEFAULT_APPEARANCE;
  return {
    orgName: row.org_name,
    primaryColor: row.primary_color,
    themeMode: row.theme_mode,
    fontFamily: row.font_family,
    fontSizePx: row.font_size_px,
  };
}

// --- Public / Auth Routes ---

app.get('/api/auth/bootstrap-status', (_req, res) => {
  const envConfigured = Boolean(getEnvAdminPasscode());
  const needsAdminSetup = !envConfigured && !hasAnyAdminUser();
  const appearance = getAppearanceRow();
  res.json({
    needsAdminSetup,
    orgName: appearance.orgName,
  });
});

app.post('/api/auth/bootstrap-admin', (req, res) => {
  if (getEnvAdminPasscode()) {
    res.status(409).json({ error: 'تم ضبط حساب المدير مسبقاً عبر إعدادات البيئة.' });
    return;
  }

  const body = req.body ?? {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!/^[a-zA-Z0-9_.\-]{3,40}$/.test(username)) {
    res.status(400).json({
      error: 'اسم المستخدم يجب أن يكون 3 إلى 40 حرفاً (أحرف إنجليزية أو أرقام أو _ - .).',
    });
    return;
  }
  if (!displayName || displayName.length > 120) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للمدير.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const passwordHash = hashPassword(password);

  try {
    db.exec('BEGIN IMMEDIATE');
    const existingAdmin = db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`)
      .get() as { cnt: number };
    if (existingAdmin.cnt > 0) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'تم إنشاء حساب المدير الأول مسبقاً.' });
      return;
    }

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, role, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`,
    ).run(id, username.toLowerCase(), displayName, passwordHash, now, now);
    db.exec('COMMIT');

    const token = signAuthToken(id);
    res.status(201).json({
      token,
      user: {
        id,
        username: username.toLowerCase(),
        displayName,
        role: 'admin',
        active: true,
      },
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    console.error('Bootstrap admin failed:', err);
    res.status(500).json({ error: 'تعذّر إنشاء حساب المدير الأول.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const body = req.body ?? {};
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' });
    return;
  }

  const envPasscode = getEnvAdminPasscode();
  if (username === 'admin' && envPasscode && constantTimeStringEqual(password, envPasscode)) {
    const token = signAuthToken('env-admin');
    res.json({
      token,
      user: {
        id: 'env-admin',
        username: 'admin',
        displayName: 'مدير النظام',
        role: 'admin',
        active: true,
      },
    });
    return;
  }

  const row = db
    .prepare(
      `SELECT id, username, display_name, password_hash, role, active
       FROM users WHERE LOWER(username) = LOWER(?)`,
    )
    .get(username) as
    | {
        id: string;
        username: string;
        display_name: string;
        password_hash: string;
        role: ServerUserRole;
        active: number;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
    return;
  }

  if (row.active !== 1) {
    res.status(403).json({ error: 'هذا الحساب معطّل. يرجى مراجعة مدير النظام.' });
    return;
  }

  const token = signAuthToken(row.id);
  res.json({
    token,
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      active: true,
    },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.id === 'env-admin') {
    res.status(400).json({ error: 'يُدار رمز دخول هذا الحساب من إعدادات البيئة.' });
    return;
  }

  const body = req.body ?? {};
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }

  const row = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(user.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
    hashPassword(newPassword),
    new Date().toISOString(),
    user.id,
  );
  res.json({ ok: true });
});

// --- Users Management (Admin Only) ---

app.get('/api/users', requireAuth, requireRole(['admin']), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, username, display_name, role, active, created_at, updated_at
       FROM users ORDER BY username ASC`,
    )
    .all() as Array<{
    id: string;
    username: string;
    display_name: string;
    role: ServerUserRole;
    active: number;
    created_at: string;
    updated_at: string;
  }>;

  res.json({
    users: rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      active: r.active === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

app.post('/api/users', requireAuth, requireRole(['admin']), (req, res) => {
  const body = req.body ?? {};
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const role = body.role as ServerUserRole;
  const active = body.active !== false;

  if (!/^[a-zA-Z0-9_.\-]{3,40}$/.test(username)) {
    res.status(400).json({
      error: 'اسم المستخدم يجب أن يكون 3 إلى 40 حرفاً (أحرف إنجليزية أو أرقام أو _ - .).',
    });
    return;
  }
  if (!displayName || displayName.length > 120) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للمستخدم.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }
  if (!ALLOWED_ROLES.includes(role)) {
    res.status(400).json({ error: 'الصلاحية المحددة غير صالحة.' });
    return;
  }

  const existing = db
    .prepare(`SELECT id FROM users WHERE LOWER(username) = LOWER(?)`)
    .get(username);
  if (existing) {
    res.status(409).json({ error: 'اسم المستخدم مسجّل مسبقاً.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, username, displayName, hashPassword(password), role, active ? 1 : 0, now, now);

  res.status(201).json({
    user: { id, username, displayName, role, active, createdAt: now, updatedAt: now },
  });
});

app.put('/api/users/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
  const targetId = req.params.id;
  const body = req.body ?? {};
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const role = body.role as ServerUserRole;
  const active = Boolean(body.active);
  const newPassword = typeof body.password === 'string' ? body.password : '';

  const target = db
    .prepare(`SELECT id, username, role FROM users WHERE id = ?`)
    .get(targetId) as { id: string; username: string; role: ServerUserRole } | undefined;

  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }
  if (!displayName || displayName.length > 120) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل.' });
    return;
  }
  if (!ALLOWED_ROLES.includes(role)) {
    res.status(400).json({ error: 'الصلاحية المحددة غير صالحة.' });
    return;
  }
  if (req.user!.id === targetId && (role !== 'admin' || !active)) {
    res.status(400).json({ error: 'لا يمكنك إلغاء صلاحية المدير أو تعطيل حسابك الحالي.' });
    return;
  }

  const now = new Date().toISOString();
  if (newPassword) {
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
      return;
    }
    db.prepare(
      `UPDATE users SET display_name = ?, role = ?, active = ?, password_hash = ?, updated_at = ? WHERE id = ?`,
    ).run(displayName, role, active ? 1 : 0, hashPassword(newPassword), now, targetId);
  } else {
    db.prepare(
      `UPDATE users SET display_name = ?, role = ?, active = ?, updated_at = ? WHERE id = ?`,
    ).run(displayName, role, active ? 1 : 0, now, targetId);
  }

  res.json({ ok: true });
});

app.delete('/api/users/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
  const targetId = req.params.id;
  if (req.user!.id === targetId) {
    res.status(400).json({ error: 'لا يمكنك حذف حسابك الحالي.' });
    return;
  }
  db.prepare(`DELETE FROM users WHERE id = ?`).run(targetId);
  res.json({ ok: true });
});

// --- Entities (Supplier OR Department only, no code/notes) ---

app.get('/api/entities', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`SELECT id, name, kind, active, created_by_id, created_at FROM entities ORDER BY name ASC`)
    .all() as Array<{
    id: string;
    name: string;
    kind: 'supplier' | 'department';
    active: number;
    created_by_id: string;
    created_at: string;
  }>;

  res.json({
    entities: rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      active: r.active === 1,
      createdById: r.created_by_id,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/entities', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const kind = body.kind;
  const active = body.active !== false;

  if (!name || name.length > 160) {
    res.status(400).json({ error: 'يرجى إدخال اسم الجهة بشكل صحيح.' });
    return;
  }
  if (kind !== 'supplier' && kind !== 'department') {
    res.status(400).json({ error: 'تصنيف الجهة يجب أن يكون إما جهة مسلِّمة أو جهة مستلمة.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO entities (id, name, kind, active, created_by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, name, kind, active ? 1 : 0, req.user!.id, now);

  res.status(201).json({ id });
});

app.put('/api/entities/:id', requireAuth, requireRole(['admin']), (req, res) => {
  const entityId = req.params.id;
  const body = req.body ?? {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const kind = body.kind;
  const active = Boolean(body.active);

  if (!name || name.length > 160) {
    res.status(400).json({ error: 'يرجى إدخال اسم الجهة بشكل صحيح.' });
    return;
  }
  if (kind !== 'supplier' && kind !== 'department') {
    res.status(400).json({ error: 'تصنيف الجهة يجب أن يكون إما جهة مسلِّمة أو جهة مستلمة.' });
    return;
  }

  const result = db
    .prepare(`UPDATE entities SET name = ?, kind = ?, active = ? WHERE id = ?`)
    .run(name, kind, active ? 1 : 0, entityId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'الجهة غير موجودة.' });
    return;
  }
  res.json({ ok: true });
});

app.delete('/api/entities/:id', requireAuth, requireRole(['admin']), (req, res) => {
  db.prepare(`DELETE FROM entities WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

// --- Form Types ---

app.get('/api/form-types', requireAuth, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, name, code, description, active, created_by_id, created_at
       FROM form_types ORDER BY name ASC`,
    )
    .all() as Array<{
    id: string;
    name: string;
    code: string;
    description: string;
    active: number;
    created_by_id: string;
    created_at: string;
  }>;

  res.json({
    formTypes: rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      description: r.description,
      active: r.active === 1,
      createdById: r.created_by_id,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/form-types', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const code = typeof body.code === 'string' ? body.code.trim().slice(0, 40) : '';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 400) : '';
  const active = body.active !== false;

  if (!name || name.length > 160) {
    res.status(400).json({ error: 'يرجى إدخال اسم نوع المطبوعة.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO form_types (id, name, code, description, active, created_by_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, name, code, description, active ? 1 : 0, req.user!.id, now);

  res.status(201).json({ id });
});

app.put('/api/form-types/:id', requireAuth, requireRole(['admin']), (req, res) => {
  const typeId = req.params.id;
  const body = req.body ?? {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const code = typeof body.code === 'string' ? body.code.trim().slice(0, 40) : '';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 400) : '';
  const active = Boolean(body.active);

  if (!name || name.length > 160) {
    res.status(400).json({ error: 'يرجى إدخال اسم نوع المطبوعة.' });
    return;
  }

  const result = db
    .prepare(`UPDATE form_types SET name = ?, code = ?, description = ?, active = ? WHERE id = ?`)
    .run(name, code, description, active ? 1 : 0, typeId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'نوع المطبوعة غير موجود.' });
    return;
  }
  res.json({ ok: true });
});

app.delete('/api/form-types/:id', requireAuth, requireRole(['admin']), (req, res) => {
  db.prepare(`DELETE FROM form_types WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

// --- Receipts (Admin + Receiver ONLY) ---

app.get('/api/receipts', requireAuth, requireRole(['admin', 'receiver']), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, document_number, date, source_type, entity_id, entity_name, notes,
              item_count, total_quantity, overlap_confirmed, created_by_id, created_by_name, created_at
       FROM receipts ORDER BY date DESC, created_at DESC LIMIT 300`,
    )
    .all() as Array<{
    id: string;
    document_number: string;
    date: string;
    source_type: 'from_supplier' | 'return_from_department';
    entity_id: string;
    entity_name: string;
    notes: string;
    item_count: number;
    total_quantity: number;
    overlap_confirmed: number;
    created_by_id: string;
    created_by_name: string;
    created_at: string;
  }>;

  res.json({
    receipts: rows.map((r) => ({
      id: r.id,
      documentNumber: r.document_number,
      date: r.date,
      sourceType: r.source_type,
      entityId: r.entity_id,
      entityName: r.entity_name,
      notes: r.notes,
      itemCount: r.item_count,
      totalQuantity: r.total_quantity,
      overlapConfirmed: r.overlap_confirmed === 1,
      createdById: r.created_by_id,
      createdByName: r.created_by_name,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/receipts', requireAuth, requireRole(['admin', 'receiver']), (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const documentNumber = typeof body.documentNumber === 'string' ? body.documentNumber.trim().slice(0, 80) : '';
  const date = typeof body.date === 'string' ? body.date.trim() : '';
  const sourceType = body.sourceType;
  const entityId = typeof body.entityId === 'string' ? body.entityId : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : '';
  const overlapConfirmed = Boolean(body.overlapConfirmed);
  const overlapNote = typeof body.overlapNote === 'string' ? body.overlapNote.trim().slice(0, 300) : '';
  const lines = Array.isArray(body.lines) ? body.lines : [];

  if (!documentNumber || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'يرجى إدخال رقم المستند وتاريخ صحيح.' });
    return;
  }
  if (sourceType !== 'from_supplier' && sourceType !== 'return_from_department') {
    res.status(400).json({ error: 'مصدر الاستلام غير صالح.' });
    return;
  }
  if (!entityId || lines.length === 0 || lines.length > 100) {
    res.status(400).json({ error: 'يرجى اختيار الجهة وإضافة مادة واحدة على الأقل.' });
    return;
  }

  const entityRow = db
    .prepare(`SELECT id, name, kind, active FROM entities WHERE id = ?`)
    .get(entityId) as
    | { id: string; name: string; kind: 'supplier' | 'department'; active: number }
    | undefined;

  if (!entityRow || entityRow.active !== 1) {
    res.status(400).json({ error: 'الجهة المحددة غير موجودة أو غير مفعّلة.' });
    return;
  }
  if (sourceType === 'from_supplier' && entityRow.kind !== 'supplier') {
    res.status(400).json({ error: 'الاستلام العادي يجب أن يكون من جهة مسلِّمة.' });
    return;
  }
  if (sourceType === 'return_from_department' && entityRow.kind !== 'department') {
    res.status(400).json({ error: 'استلام الراجع يجب أن يكون من جهة مستلمة.' });
    return;
  }

  const validatedLines: Array<{
    formTypeId: string;
    formTypeName: string;
    firstSerial: string;
    lastSerial: string;
    quantity: number;
    quantityManual: boolean;
    isNumericRange: boolean;
    rangeStart: number;
    rangeEnd: number;
    serialPrefix: string;
    notes: string;
  }> = [];

  for (const rawLine of lines) {
    const formTypeId = typeof rawLine?.formTypeId === 'string' ? rawLine.formTypeId : '';
    const firstSerial = typeof rawLine?.firstSerial === 'string' ? rawLine.firstSerial.trim().slice(0, 80) : '';
    const lastSerial = typeof rawLine?.lastSerial === 'string' ? rawLine.lastSerial.trim().slice(0, 80) : '';
    const quantity = Number(rawLine?.quantity);

    if (!formTypeId || !firstSerial || !lastSerial || !Number.isInteger(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'تأكد من صحة النوع والأرقام التسلسلية والكمية في كل البنود.' });
      return;
    }

    const ftRow = db
      .prepare(`SELECT id, name FROM form_types WHERE id = ?`)
      .get(formTypeId) as { id: string; name: string } | undefined;
    if (!ftRow) {
      res.status(400).json({ error: 'أحد أنواع المطبوعات المحددة غير موجود.' });
      return;
    }

    validatedLines.push({
      formTypeId: ftRow.id,
      formTypeName: ftRow.name,
      firstSerial,
      lastSerial,
      quantity,
      quantityManual: Boolean(rawLine?.quantityManual),
      isNumericRange: Boolean(rawLine?.isNumericRange),
      rangeStart: Number.isInteger(rawLine?.rangeStart) ? rawLine.rangeStart : 0,
      rangeEnd: Number.isInteger(rawLine?.rangeEnd) ? rawLine.rangeEnd : 0,
      serialPrefix: typeof rawLine?.serialPrefix === 'string' ? rawLine.serialPrefix.slice(0, 60) : '',
      notes: typeof rawLine?.notes === 'string' ? rawLine.notes.trim().slice(0, 400) : '',
    });
  }

  const receiptId = crypto.randomUUID();
  const now = new Date().toISOString();
  const totalQuantity = validatedLines.reduce((sum, l) => sum + l.quantity, 0);

  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      `INSERT INTO receipts (id, document_number, date, source_type, entity_id, entity_name, notes,
        item_count, total_quantity, overlap_confirmed, created_by_id, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      receiptId,
      documentNumber,
      date,
      sourceType,
      entityRow.id,
      entityRow.name,
      notes,
      validatedLines.length,
      totalQuantity,
      overlapConfirmed ? 1 : 0,
      req.user!.id,
      req.user!.displayName,
      now,
    );

    const insertMovement = db.prepare(
      `INSERT INTO movements (
        id, voucher_id, voucher_type, receipt_source_type, document_number, date,
        entity_id, entity_name, form_type_id, form_type_name,
        quantity, quantity_manual, first_serial, last_serial,
        is_numeric_range, range_start, range_end, serial_prefix,
        warning_confirmed, warning_note, notes, created_by_id, created_by_name, created_at
      ) VALUES (?, ?, 'receipt', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const line of validatedLines) {
      insertMovement.run(
        crypto.randomUUID(),
        receiptId,
        sourceType,
        documentNumber,
        date,
        entityRow.id,
        entityRow.name,
        line.formTypeId,
        line.formTypeName,
        line.quantity,
        line.quantityManual ? 1 : 0,
        line.firstSerial,
        line.lastSerial,
        line.isNumericRange ? 1 : 0,
        line.rangeStart,
        line.rangeEnd,
        line.serialPrefix,
        overlapConfirmed ? 1 : 0,
        overlapConfirmed ? overlapNote : '',
        line.notes,
        req.user!.id,
        req.user!.displayName,
        now,
      );
    }

    db.exec('COMMIT');
    res.status(201).json({ id: receiptId });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    console.error('Failed creating receipt:', err);
    res.status(500).json({ error: 'تعذّر حفظ مستند الاستلام.' });
  }
});

app.put('/api/receipts/:id', requireAuth, requireRole(['admin', 'receiver']), (req: AuthedRequest, res) => {
  const receiptId = req.params.id;
  const existingReceipt = db
    .prepare(`SELECT id, entity_id FROM receipts WHERE id = ?`)
    .get(receiptId) as { id: string; entity_id: string } | undefined;

  if (!existingReceipt) {
    res.status(404).json({ error: 'مستند الاستلام غير موجود.' });
    return;
  }

  const body = req.body ?? {};
  const documentNumber = typeof body.documentNumber === 'string' ? body.documentNumber.trim().slice(0, 80) : '';
  const date = typeof body.date === 'string' ? body.date.trim() : '';
  const sourceType = body.sourceType;
  const entityId = typeof body.entityId === 'string' ? body.entityId : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : '';
  const overlapConfirmed = Boolean(body.overlapConfirmed);
  const overlapNote = typeof body.overlapNote === 'string' ? body.overlapNote.trim().slice(0, 300) : '';
  const lines = Array.isArray(body.lines) ? body.lines : [];

  if (!documentNumber || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'يرجى إدخال رقم المستند وتاريخ صحيح.' });
    return;
  }
  if (sourceType !== 'from_supplier' && sourceType !== 'return_from_department') {
    res.status(400).json({ error: 'مصدر الاستلام غير صالح.' });
    return;
  }
  if (!entityId || lines.length === 0 || lines.length > 100) {
    res.status(400).json({ error: 'يرجى اختيار الجهة وإضافة مادة واحدة على الأقل.' });
    return;
  }

  const entityRow = db
    .prepare(`SELECT id, name, kind, active FROM entities WHERE id = ?`)
    .get(entityId) as
    | { id: string; name: string; kind: 'supplier' | 'department'; active: number }
    | undefined;

  if (!entityRow || (entityRow.active !== 1 && entityRow.id !== existingReceipt.entity_id)) {
    res.status(400).json({ error: 'الجهة المحددة غير موجودة أو غير مفعّلة.' });
    return;
  }
  if (sourceType === 'from_supplier' && entityRow.kind !== 'supplier') {
    res.status(400).json({ error: 'الاستلام العادي يجب أن يكون من جهة مسلِّمة.' });
    return;
  }
  if (sourceType === 'return_from_department' && entityRow.kind !== 'department') {
    res.status(400).json({ error: 'استلام الراجع يجب أن يكون من جهة مستلمة.' });
    return;
  }

  const validatedLines: Array<{
    formTypeId: string;
    formTypeName: string;
    firstSerial: string;
    lastSerial: string;
    quantity: number;
    quantityManual: boolean;
    isNumericRange: boolean;
    rangeStart: number;
    rangeEnd: number;
    serialPrefix: string;
    notes: string;
  }> = [];

  for (const rawLine of lines) {
    const formTypeId = typeof rawLine?.formTypeId === 'string' ? rawLine.formTypeId : '';
    const firstSerial = typeof rawLine?.firstSerial === 'string' ? rawLine.firstSerial.trim().slice(0, 80) : '';
    const lastSerial = typeof rawLine?.lastSerial === 'string' ? rawLine.lastSerial.trim().slice(0, 80) : '';
    const quantity = Number(rawLine?.quantity);

    if (!formTypeId || !firstSerial || !lastSerial || !Number.isInteger(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'تأكد من صحة النوع والأرقام التسلسلية والكمية في كل البنود.' });
      return;
    }

    const ftRow = db
      .prepare(`SELECT id, name FROM form_types WHERE id = ?`)
      .get(formTypeId) as { id: string; name: string } | undefined;
    if (!ftRow) {
      res.status(400).json({ error: 'أحد أنواع المطبوعات المحددة غير موجود.' });
      return;
    }

    validatedLines.push({
      formTypeId: ftRow.id,
      formTypeName: ftRow.name,
      firstSerial,
      lastSerial,
      quantity,
      quantityManual: Boolean(rawLine?.quantityManual),
      isNumericRange: Boolean(rawLine?.isNumericRange),
      rangeStart: Number.isInteger(rawLine?.rangeStart) ? rawLine.rangeStart : 0,
      rangeEnd: Number.isInteger(rawLine?.rangeEnd) ? rawLine.rangeEnd : 0,
      serialPrefix: typeof rawLine?.serialPrefix === 'string' ? rawLine.serialPrefix.slice(0, 60) : '',
      notes: typeof rawLine?.notes === 'string' ? rawLine.notes.trim().slice(0, 400) : '',
    });
  }

  const now = new Date().toISOString();
  const totalQuantity = validatedLines.reduce((sum, l) => sum + l.quantity, 0);

  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      `UPDATE receipts
       SET document_number = ?, date = ?, source_type = ?, entity_id = ?, entity_name = ?,
           notes = ?, item_count = ?, total_quantity = ?, overlap_confirmed = ?
       WHERE id = ?`,
    ).run(
      documentNumber,
      date,
      sourceType,
      entityRow.id,
      entityRow.name,
      notes,
      validatedLines.length,
      totalQuantity,
      overlapConfirmed ? 1 : 0,
      receiptId,
    );

    db.prepare(`DELETE FROM movements WHERE voucher_id = ? AND voucher_type = 'receipt'`).run(receiptId);

    const insertMovement = db.prepare(
      `INSERT INTO movements (
        id, voucher_id, voucher_type, receipt_source_type, document_number, date,
        entity_id, entity_name, form_type_id, form_type_name,
        quantity, quantity_manual, first_serial, last_serial,
        is_numeric_range, range_start, range_end, serial_prefix,
        warning_confirmed, warning_note, notes, created_by_id, created_by_name, created_at
      ) VALUES (?, ?, 'receipt', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const line of validatedLines) {
      insertMovement.run(
        crypto.randomUUID(),
        receiptId,
        sourceType,
        documentNumber,
        date,
        entityRow.id,
        entityRow.name,
        line.formTypeId,
        line.formTypeName,
        line.quantity,
        line.quantityManual ? 1 : 0,
        line.firstSerial,
        line.lastSerial,
        line.isNumericRange ? 1 : 0,
        line.rangeStart,
        line.rangeEnd,
        line.serialPrefix,
        overlapConfirmed ? 1 : 0,
        overlapConfirmed ? overlapNote : '',
        line.notes,
        req.user!.id,
        req.user!.displayName,
        now,
      );
    }

    db.exec('COMMIT');
    res.json({ ok: true, id: receiptId });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    console.error('Failed updating receipt:', err);
    res.status(500).json({ error: 'تعذّر تحديث مستند الاستلام.' });
  }
});

app.delete('/api/receipts/:id', requireAuth, requireRole(['admin', 'receiver']), (req, res) => {
  const voucherId = req.params.id;
  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(`DELETE FROM movements WHERE voucher_id = ? AND voucher_type = 'receipt'`).run(voucherId);
    const result = db.prepare(`DELETE FROM receipts WHERE id = ?`).run(voucherId);
    if (result.changes === 0) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'مستند الاستلام غير موجود.' });
      return;
    }
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore
    }
    console.error(err);
    res.status(500).json({ error: 'تعذّر حذف مستند الاستلام.' });
  }
});

// --- Deliveries (Admin + Deliverer ONLY) ---

app.get('/api/deliveries', requireAuth, requireRole(['admin', 'deliverer']), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, document_number, date, department_id, department_name, notes,
              item_count, total_quantity, overdraft_confirmed, created_by_id, created_by_name, created_at
       FROM deliveries ORDER BY date DESC, created_at DESC LIMIT 300`,
    )
    .all() as Array<{
    id: string;
    document_number: string;
    date: string;
    department_id: string;
    department_name: string;
    notes: string;
    item_count: number;
    total_quantity: number;
    overdraft_confirmed: number;
    created_by_id: string;
    created_by_name: string;
    created_at: string;
  }>;

  res.json({
    deliveries: rows.map((r) => ({
      id: r.id,
      documentNumber: r.document_number,
      date: r.date,
      departmentId: r.department_id,
      departmentName: r.department_name,
      notes: r.notes,
      itemCount: r.item_count,
      totalQuantity: r.total_quantity,
      overdraftConfirmed: r.overdraft_confirmed === 1,
      createdById: r.created_by_id,
      createdByName: r.created_by_name,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/deliveries', requireAuth, requireRole(['admin', 'deliverer']), (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const documentNumber = typeof body.documentNumber === 'string' ? body.documentNumber.trim().slice(0, 80) : '';
  const date = typeof body.date === 'string' ? body.date.trim() : '';
  const departmentId = typeof body.departmentId === 'string' ? body.departmentId : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : '';
  const overdraftConfirmed = Boolean(body.overdraftConfirmed);
  const overdraftNote = typeof body.overdraftNote === 'string' ? body.overdraftNote.trim().slice(0, 300) : '';
  const lines = Array.isArray(body.lines) ? body.lines : [];

  if (!documentNumber || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'يرجى إدخال رقم المستند وتاريخ صحيح.' });
    return;
  }
  if (!departmentId || lines.length === 0 || lines.length > 100) {
    res.status(400).json({ error: 'يرجى اختيار الجهة المستلمة وإضافة مادة واحدة على الأقل.' });
    return;
  }

  const deptRow = db
    .prepare(`SELECT id, name, kind, active FROM entities WHERE id = ?`)
    .get(departmentId) as
    | { id: string; name: string; kind: 'supplier' | 'department'; active: number }
    | undefined;

  if (!deptRow || deptRow.active !== 1 || deptRow.kind !== 'department') {
    res.status(400).json({ error: 'الجهة المستلمة المحددة غير صالحة أو غير مفعّلة.' });
    return;
  }

  const validatedLines: Array<{
    formTypeId: string;
    formTypeName: string;
    firstSerial: string;
    lastSerial: string;
    quantity: number;
    quantityManual: boolean;
    isNumericRange: boolean;
    rangeStart: number;
    rangeEnd: number;
    serialPrefix: string;
    notes: string;
  }> = [];

  for (const rawLine of lines) {
    const formTypeId = typeof rawLine?.formTypeId === 'string' ? rawLine.formTypeId : '';
    const firstSerial = typeof rawLine?.firstSerial === 'string' ? rawLine.firstSerial.trim().slice(0, 80) : '';
    const lastSerial = typeof rawLine?.lastSerial === 'string' ? rawLine.lastSerial.trim().slice(0, 80) : '';
    const quantity = Number(rawLine?.quantity);

    if (!formTypeId || !firstSerial || !lastSerial || !Number.isInteger(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'تأكد من صحة النوع والأرقام التسلسلية والكمية في كل البنود.' });
      return;
    }

    const ftRow = db
      .prepare(`SELECT id, name FROM form_types WHERE id = ?`)
      .get(formTypeId) as { id: string; name: string } | undefined;
    if (!ftRow) {
      res.status(400).json({ error: 'أحد أنواع المطبوعات المحددة غير موجود.' });
      return;
    }

    validatedLines.push({
      formTypeId: ftRow.id,
      formTypeName: ftRow.name,
      firstSerial,
      lastSerial,
      quantity,
      quantityManual: Boolean(rawLine?.quantityManual),
      isNumericRange: Boolean(rawLine?.isNumericRange),
      rangeStart: Number.isInteger(rawLine?.rangeStart) ? rawLine.rangeStart : 0,
      rangeEnd: Number.isInteger(rawLine?.rangeEnd) ? rawLine.rangeEnd : 0,
      serialPrefix: typeof rawLine?.serialPrefix === 'string' ? rawLine.serialPrefix.slice(0, 60) : '',
      notes: typeof rawLine?.notes === 'string' ? rawLine.notes.trim().slice(0, 400) : '',
    });
  }

  const deliveryId = crypto.randomUUID();
  const now = new Date().toISOString();
  const totalQuantity = validatedLines.reduce((sum, l) => sum + l.quantity, 0);

  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      `INSERT INTO deliveries (id, document_number, date, department_id, department_name, notes,
        item_count, total_quantity, overdraft_confirmed, created_by_id, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      deliveryId,
      documentNumber,
      date,
      deptRow.id,
      deptRow.name,
      notes,
      validatedLines.length,
      totalQuantity,
      overdraftConfirmed ? 1 : 0,
      req.user!.id,
      req.user!.displayName,
      now,
    );

    const insertMovement = db.prepare(
      `INSERT INTO movements (
        id, voucher_id, voucher_type, receipt_source_type, document_number, date,
        entity_id, entity_name, form_type_id, form_type_name,
        quantity, quantity_manual, first_serial, last_serial,
        is_numeric_range, range_start, range_end, serial_prefix,
        warning_confirmed, warning_note, notes, created_by_id, created_by_name, created_at
      ) VALUES (?, ?, 'delivery', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const line of validatedLines) {
      insertMovement.run(
        crypto.randomUUID(),
        deliveryId,
        documentNumber,
        date,
        deptRow.id,
        deptRow.name,
        line.formTypeId,
        line.formTypeName,
        line.quantity,
        line.quantityManual ? 1 : 0,
        line.firstSerial,
        line.lastSerial,
        line.isNumericRange ? 1 : 0,
        line.rangeStart,
        line.rangeEnd,
        line.serialPrefix,
        overdraftConfirmed ? 1 : 0,
        overdraftConfirmed ? overdraftNote : '',
        line.notes,
        req.user!.id,
        req.user!.displayName,
        now,
      );
    }

    db.exec('COMMIT');
    res.status(201).json({ id: deliveryId });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    console.error('Failed creating delivery:', err);
    res.status(500).json({ error: 'تعذّر حفظ مستند التسليم.' });
  }
});

app.put('/api/deliveries/:id', requireAuth, requireRole(['admin', 'deliverer']), (req: AuthedRequest, res) => {
  const deliveryId = req.params.id;
  const existingDelivery = db
    .prepare(`SELECT id, department_id FROM deliveries WHERE id = ?`)
    .get(deliveryId) as { id: string; department_id: string } | undefined;

  if (!existingDelivery) {
    res.status(404).json({ error: 'مستند التسليم غير موجود.' });
    return;
  }

  const body = req.body ?? {};
  const documentNumber = typeof body.documentNumber === 'string' ? body.documentNumber.trim().slice(0, 80) : '';
  const date = typeof body.date === 'string' ? body.date.trim() : '';
  const departmentId = typeof body.departmentId === 'string' ? body.departmentId : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : '';
  const overdraftConfirmed = Boolean(body.overdraftConfirmed);
  const overdraftNote = typeof body.overdraftNote === 'string' ? body.overdraftNote.trim().slice(0, 300) : '';
  const lines = Array.isArray(body.lines) ? body.lines : [];

  if (!documentNumber || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'يرجى إدخال رقم المستند وتاريخ صحيح.' });
    return;
  }
  if (!departmentId || lines.length === 0 || lines.length > 100) {
    res.status(400).json({ error: 'يرجى اختيار الجهة المستلمة وإضافة مادة واحدة على الأقل.' });
    return;
  }

  const deptRow = db
    .prepare(`SELECT id, name, kind, active FROM entities WHERE id = ?`)
    .get(departmentId) as
    | { id: string; name: string; kind: 'supplier' | 'department'; active: number }
    | undefined;

  if (
    !deptRow ||
    deptRow.kind !== 'department' ||
    (deptRow.active !== 1 && deptRow.id !== existingDelivery.department_id)
  ) {
    res.status(400).json({ error: 'الجهة المستلمة المحددة غير صالحة أو غير مفعّلة.' });
    return;
  }

  const validatedLines: Array<{
    formTypeId: string;
    formTypeName: string;
    firstSerial: string;
    lastSerial: string;
    quantity: number;
    quantityManual: boolean;
    isNumericRange: boolean;
    rangeStart: number;
    rangeEnd: number;
    serialPrefix: string;
    notes: string;
  }> = [];

  for (const rawLine of lines) {
    const formTypeId = typeof rawLine?.formTypeId === 'string' ? rawLine.formTypeId : '';
    const firstSerial = typeof rawLine?.firstSerial === 'string' ? rawLine.firstSerial.trim().slice(0, 80) : '';
    const lastSerial = typeof rawLine?.lastSerial === 'string' ? rawLine.lastSerial.trim().slice(0, 80) : '';
    const quantity = Number(rawLine?.quantity);

    if (!formTypeId || !firstSerial || !lastSerial || !Number.isInteger(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'تأكد من صحة النوع والأرقام التسلسلية والكمية في كل البنود.' });
      return;
    }

    const ftRow = db
      .prepare(`SELECT id, name FROM form_types WHERE id = ?`)
      .get(formTypeId) as { id: string; name: string } | undefined;
    if (!ftRow) {
      res.status(400).json({ error: 'أحد أنواع المطبوعات المحددة غير موجود.' });
      return;
    }

    validatedLines.push({
      formTypeId: ftRow.id,
      formTypeName: ftRow.name,
      firstSerial,
      lastSerial,
      quantity,
      quantityManual: Boolean(rawLine?.quantityManual),
      isNumericRange: Boolean(rawLine?.isNumericRange),
      rangeStart: Number.isInteger(rawLine?.rangeStart) ? rawLine.rangeStart : 0,
      rangeEnd: Number.isInteger(rawLine?.rangeEnd) ? rawLine.rangeEnd : 0,
      serialPrefix: typeof rawLine?.serialPrefix === 'string' ? rawLine.serialPrefix.slice(0, 60) : '',
      notes: typeof rawLine?.notes === 'string' ? rawLine.notes.trim().slice(0, 400) : '',
    });
  }

  const now = new Date().toISOString();
  const totalQuantity = validatedLines.reduce((sum, l) => sum + l.quantity, 0);

  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      `UPDATE deliveries
       SET document_number = ?, date = ?, department_id = ?, department_name = ?,
           notes = ?, item_count = ?, total_quantity = ?, overdraft_confirmed = ?
       WHERE id = ?`,
    ).run(
      documentNumber,
      date,
      deptRow.id,
      deptRow.name,
      notes,
      validatedLines.length,
      totalQuantity,
      overdraftConfirmed ? 1 : 0,
      deliveryId,
    );

    db.prepare(`DELETE FROM movements WHERE voucher_id = ? AND voucher_type = 'delivery'`).run(deliveryId);

    const insertMovement = db.prepare(
      `INSERT INTO movements (
        id, voucher_id, voucher_type, receipt_source_type, document_number, date,
        entity_id, entity_name, form_type_id, form_type_name,
        quantity, quantity_manual, first_serial, last_serial,
        is_numeric_range, range_start, range_end, serial_prefix,
        warning_confirmed, warning_note, notes, created_by_id, created_by_name, created_at
      ) VALUES (?, ?, 'delivery', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const line of validatedLines) {
      insertMovement.run(
        crypto.randomUUID(),
        deliveryId,
        documentNumber,
        date,
        deptRow.id,
        deptRow.name,
        line.formTypeId,
        line.formTypeName,
        line.quantity,
        line.quantityManual ? 1 : 0,
        line.firstSerial,
        line.lastSerial,
        line.isNumericRange ? 1 : 0,
        line.rangeStart,
        line.rangeEnd,
        line.serialPrefix,
        overdraftConfirmed ? 1 : 0,
        overdraftConfirmed ? overdraftNote : '',
        line.notes,
        req.user!.id,
        req.user!.displayName,
        now,
      );
    }

    db.exec('COMMIT');
    res.json({ ok: true, id: deliveryId });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    console.error('Failed updating delivery:', err);
    res.status(500).json({ error: 'تعذّر تحديث مستند التسليم.' });
  }
});

app.delete('/api/deliveries/:id', requireAuth, requireRole(['admin', 'deliverer']), (req, res) => {
  const voucherId = req.params.id;
  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(`DELETE FROM movements WHERE voucher_id = ? AND voucher_type = 'delivery'`).run(voucherId);
    const result = db.prepare(`DELETE FROM deliveries WHERE id = ?`).run(voucherId);
    if (result.changes === 0) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'مستند التسليم غير موجود.' });
      return;
    }
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore
    }
    console.error(err);
    res.status(500).json({ error: 'تعذّر حذف مستند التسليم.' });
  }
});

// --- Movements (All authenticated roles can read for inventory & serial overlap checks) ---

app.get('/api/movements', requireAuth, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, voucher_id, voucher_type, receipt_source_type, document_number, date,
              entity_id, entity_name, form_type_id, form_type_name,
              quantity, quantity_manual, first_serial, last_serial,
              is_numeric_range, range_start, range_end, serial_prefix,
              warning_confirmed, warning_note, notes, created_by_id, created_by_name, created_at
       FROM movements ORDER BY date DESC, created_at DESC LIMIT 2000`,
    )
    .all() as Array<{
    id: string;
    voucher_id: string;
    voucher_type: 'receipt' | 'delivery';
    receipt_source_type: string;
    document_number: string;
    date: string;
    entity_id: string;
    entity_name: string;
    form_type_id: string;
    form_type_name: string;
    quantity: number;
    quantity_manual: number;
    first_serial: string;
    last_serial: string;
    is_numeric_range: number;
    range_start: number;
    range_end: number;
    serial_prefix: string;
    warning_confirmed: number;
    warning_note: string;
    notes: string;
    created_by_id: string;
    created_by_name: string;
    created_at: string;
  }>;

  res.json({
    movements: rows.map((r) => ({
      id: r.id,
      voucherId: r.voucher_id,
      voucherType: r.voucher_type,
      receiptSourceType: r.receipt_source_type,
      documentNumber: r.document_number,
      date: r.date,
      entityId: r.entity_id,
      entityName: r.entity_name,
      formTypeId: r.form_type_id,
      formTypeName: r.form_type_name,
      quantity: r.quantity,
      quantityManual: r.quantity_manual === 1,
      firstSerial: r.first_serial,
      lastSerial: r.last_serial,
      isNumericRange: r.is_numeric_range === 1,
      rangeStart: r.range_start,
      rangeEnd: r.range_end,
      serialPrefix: r.serial_prefix,
      warningConfirmed: r.warning_confirmed === 1,
      warningNote: r.warning_note,
      notes: r.notes,
      createdById: r.created_by_id,
      createdByName: r.created_by_name,
      createdAt: r.created_at,
    })),
  });
});

// --- Appearance Settings ---

app.get('/api/settings/appearance', (_req, res) => {
  res.json({ appearance: getAppearanceRow() });
});

app.put('/api/settings/appearance', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const orgName = typeof body.orgName === 'string' ? body.orgName.trim().slice(0, 120) : '';
  const primaryColor = typeof body.primaryColor === 'string' ? body.primaryColor.trim() : '';
  const themeMode = body.themeMode === 'dark' ? 'dark' : 'light';
  const fontFamily = typeof body.fontFamily === 'string' ? body.fontFamily : '';
  const fontSizePx = Number(body.fontSizePx);

  if (!orgName) {
    res.status(400).json({ error: 'يرجى إدخال اسم الجهة في الترويسة.' });
    return;
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor)) {
    res.status(400).json({ error: 'صيغة اللون الأساسي غير صالحة.' });
    return;
  }
  if (!ALLOWED_FONTS.has(fontFamily)) {
    res.status(400).json({ error: 'نوع الخط المحدد غير معتمد.' });
    return;
  }
  const safeSize = Number.isFinite(fontSizePx) ? Math.min(22, Math.max(12, Math.trunc(fontSizePx))) : 15;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO app_settings (id, org_name, primary_color, theme_mode, font_family, font_size_px, updated_by_id, updated_at)
     VALUES ('appearance', ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       org_name = excluded.org_name,
       primary_color = excluded.primary_color,
       theme_mode = excluded.theme_mode,
       font_family = excluded.font_family,
       font_size_px = excluded.font_size_px,
       updated_by_id = excluded.updated_by_id,
       updated_at = excluded.updated_at`,
  ).run(orgName, primaryColor, themeMode, fontFamily, safeSize, req.user!.id, now);

  res.json({ appearance: getAppearanceRow() });
});

// --- Server Boot ---

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'المسار غير موجود.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
