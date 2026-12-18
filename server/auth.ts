import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../src/types.js';
import type { DbClient } from './db.js';

export const SESSION_COOKIE_NAME = 'bunda_aci_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 hari

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean(process.env.VERCEL)
  );
}

export async function createSession(
  db: DbClient,
  userId: string
): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_MS);
  await db.run(
    'INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    [token, userId, expires.toISOString(), now.toISOString()]
  );
  return { token, expiresAt: expires.toISOString() };
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: '/',
  });
}

export interface AuthenticatedUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  owner?: AuthenticatedUser;
  sessionToken?: string;
}

export async function getSessionUser(
  db: DbClient,
  req: Request
): Promise<{ user: AuthenticatedUser; token: string } | null> {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const row = await db.get<{
    id: string;
    username: string;
    display_name: string;
    role: string;
    expires_at: string;
  }>(
    `SELECT u.id, u.username, u.display_name, u.role, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ?`,
    [token]
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.run('DELETE FROM sessions WHERE token = ?', [token]);
    return null;
  }

  const normalizedRole: UserRole = row.role === 'admin' ? 'admin' : 'owner';

  return {
    token,
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: normalizedRole,
    },
  };
}

export function requireOwnerAuth(getDb: () => Promise<DbClient>) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const db = await getDb();
      const auth = await getSessionUser(db, req);
      if (!auth) {
        res.status(401).json({
          error: 'Sesi berakhir atau belum login. Silakan masuk sebagai pemilik atau admin.',
        });
        return;
      }
      req.owner = auth.user;
      req.sessionToken = auth.token;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireOwnerRoleOnly(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.owner || req.owner.role !== 'owner') {
    res.status(403).json({
      error: 'Akses ditolak. Fitur ini hanya untuk Pemilik Toko (Owner).',
    });
    return;
  }
  next();
}
