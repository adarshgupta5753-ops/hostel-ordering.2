import crypto from 'crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ensureSchema, getPool } from './db';

export interface SessionData {
  userId: number;
  userName: string;
  isAdmin: boolean;
  blockLevel?: number;
}

export interface FlashData {
  msg: string;
  type: 'success' | 'warn' | 'error';
}

const SESSION_COOKIE = 'hg_session';
const FLASH_COOKIE = 'hg_flash';
const PW_RESET_COOKIE = 'hg_pw_reset';

function getSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.POSTGRES_URL ||
    'dev-fallback-secret-change-in-production'
  );
}

function sign(payload: string): string {
  const b64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSecret())
    .update(b64)
    .digest('base64url');
  return `${b64}.${sig}`;
}

function verify(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSecret())
    .update(b64)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return Buffer.from(b64, 'base64url').toString('utf8');
}

export async function getSession(): Promise<SessionData | null> {
  const store = await cookies();
  const raw = verify(store.get(SESSION_COOKIE)?.value);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SessionData;
    if (!parsed || typeof parsed.userId !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(data: SessionData): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, sign(JSON.stringify(data)), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function setFlash(
  msg: string,
  type: 'success' | 'warn' | 'error' = 'success'
): Promise<void> {
  const store = await cookies();
  store.set(FLASH_COOKIE, sign(JSON.stringify({ msg, type })), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60,
  });
}

export async function readFlash(): Promise<FlashData | null> {
  const store = await cookies();
  const raw = verify(store.get(FLASH_COOKIE)?.value);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as FlashData;
  } catch {
    return null;
  }
}

export async function setPwResetUid(uid: number): Promise<void> {
  const store = await cookies();
  const payload = JSON.stringify({ uid, exp: Date.now() + 600_000 });
  store.set(PW_RESET_COOKIE, sign(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  });
}

export async function getPwResetUid(): Promise<number | null> {
  const store = await cookies();
  const raw = verify(store.get(PW_RESET_COOKIE)?.value);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { uid: number; exp: number };
    if (!data.uid || Date.now() > data.exp) return null;
    return data.uid;
  } catch {
    return null;
  }
}

export async function clearPwResetUid(): Promise<void> {
  const store = await cookies();
  store.delete(PW_RESET_COOKIE);
}

export async function refreshAuthSession(): Promise<SessionData | null> {
  const session = await getSession();
  if (!session) return null;
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    'SELECT id, name, is_admin, is_blocked, is_deleted FROM users WHERE id = $1',
    [session.userId]
  );
  const u = res.rows[0];
  if (!u || u.is_deleted || u.is_blocked) {
    return null;
  }
  await pool.query(
    'UPDATE users SET is_logged_in = 1, last_active_at = NOW() WHERE id = $1',
    [u.id]
  );
  return {
    userId: Number(u.id),
    userName: String(u.name),
    isAdmin: Boolean(u.is_admin),
  };
}

export async function requireLogin(): Promise<SessionData> {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `UPDATE users
     SET is_logged_in = CASE WHEN is_blocked = 0 AND is_deleted = 0 THEN 1 ELSE is_logged_in END,
         last_active_at = CASE WHEN is_blocked = 0 AND is_deleted = 0 THEN NOW() ELSE last_active_at END
     WHERE id = $1
     RETURNING id, name, is_admin, is_blocked, is_deleted`,
    [session.userId]
  );
  const u = res.rows[0];
  if (!u || u.is_deleted || Number(u.is_blocked) === 1) {
    await clearSessionCookie();
    const msg =
      !u || u.is_deleted
        ? 'Your account has been deleted by the admin.'
        : 'Your account has been blocked by the admin.';
    await setFlash(msg, 'error');
    redirect('/login');
  }
  return {
    userId: Number(u.id),
    userName: String(u.name),
    isAdmin: Boolean(u.is_admin),
    blockLevel: Number(u.is_blocked ?? 0),
  };
}

export async function requireStudent(): Promise<SessionData> {
  const session = await requireLogin();
  if (session.isAdmin) {
    redirect('/admin');
  }
  return session;
}

export async function requireAdmin(): Promise<SessionData> {
  const session = await requireLogin();
  if (!session.isAdmin) {
    redirect('/');
  }
  return session;
}
