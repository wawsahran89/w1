import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export type ServerUserRole = 'admin' | 'receiver' | 'deliverer' | 'viewer';

export interface AuthenticatedUser {
  id: string;
  username: string;
  displayName: string;
  role: ServerUserRole;
  active: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface TokenPayload {
  sub: string;
  iat: number;
  exp: number;
}

export function signAuthToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: userId,
    iat: now,
    exp: now + 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || typeof parsed.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

export function hasAnyAdminUser(): boolean {
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`)
    .get() as { cnt: number };
  return row.cnt > 0;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة أو رمز التحقق غير صالح.' });
    return;
  }

  if (payload.sub === 'env-admin') {
    if (!getEnvAdminPasscode()) {
      res.status(401).json({ error: 'حساب المدير الافتراضي غير متاح حالياً.' });
      return;
    }
    req.user = {
      id: 'env-admin',
      username: 'admin',
      displayName: 'مدير النظام',
      role: 'admin',
      active: true,
    };
    next();
    return;
  }

  const userRow = db
    .prepare(`SELECT id, username, display_name, role, active FROM users WHERE id = ?`)
    .get(payload.sub) as
    | {
        id: string;
        username: string;
        display_name: string;
        role: ServerUserRole;
        active: number;
      }
    | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'الحساب غير موجود.' });
    return;
  }
  if (userRow.active !== 1) {
    res.status(403).json({ error: 'تم تعطيل هذا الحساب من قبل مدير النظام.' });
    return;
  }

  req.user = {
    id: userRow.id,
    username: userRow.username,
    displayName: userRow.display_name,
    role: userRow.role,
    active: userRow.active === 1,
  };
  next();
}

export function requireRole(allowedRoles: ServerUserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'ليست لديك الصلاحية اللازمة لتنفيذ هذه العملية.' });
      return;
    }
    next();
  };
}
