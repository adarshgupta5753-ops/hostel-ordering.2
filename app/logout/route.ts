import { NextResponse } from 'next/server';
import { clearSessionCookie, getSession } from '@/lib/auth';
import { ensureSchema, getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getSession();
  if (session) {
    try {
      await ensureSchema();
      await getPool().query('UPDATE users SET is_logged_in = 0 WHERE id = $1', [
        session.userId,
      ]);
    } catch {
      // ignore
    }
  }
  await clearSessionCookie();
  return NextResponse.redirect(new URL('/login', request.url));
}
