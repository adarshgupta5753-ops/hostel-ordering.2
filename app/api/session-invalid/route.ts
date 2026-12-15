import { NextResponse } from 'next/server';
import { clearSessionCookie, setFlash } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const reason = searchParams.get('reason');

  await clearSessionCookie();
  const msg =
    reason === 'blocked'
      ? 'Your account has been blocked by the admin.'
      : 'Your account has been deleted by the admin.';
  await setFlash(msg, 'error');

  return NextResponse.redirect(new URL('/login', request.url));
}
