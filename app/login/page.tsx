import Link from 'next/link';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import AppShell from '@/components/AppShell';
import PasswordInput from '@/components/PasswordInput';
import { setFlash, setSessionCookie } from '@/lib/auth';
import { ensureSchema, getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Login · Hostel Group Orders',
};

async function loginAction(formData: FormData) {
  'use server';
  await ensureSchema();
  const pool = getPool();

  const rawId = String(formData.get('identifier') ?? '').trim();
  const lowerId = rawId.toLowerCase();
  const password = String(formData.get('password') ?? '');

  const res = await pool.query(
    "SELECT * FROM users WHERE (unique_id = $1 OR mobile = $2 OR (email <> '' AND email = $3)) AND is_deleted = 0 LIMIT 1",
    [lowerId, rawId, lowerId]
  );
  const u = res.rows[0];

  const valid = u ? await bcrypt.compare(password, u.password_hash) : false;

  if (u && valid) {
    if (u.is_deleted) {
      await setFlash('Your account has been deleted by the admin.', 'error');
      redirect('/login');
    } else if (Number(u.is_blocked) === 1) {
      await setFlash('Your account has been blocked by the admin.', 'error');
      redirect('/login');
    } else {
      await setSessionCookie({
        userId: Number(u.id),
        userName: String(u.name),
        isAdmin: Boolean(u.is_admin),
      });
      await pool.query(
        'UPDATE users SET last_login_at = NOW(), last_active_at = NOW(), is_logged_in = 1 WHERE id = $1',
        [u.id]
      );
      if (Number(u.is_blocked) === 2) {
        await setFlash(
          'Your account has been blocked from placing or joining orders by the admin.',
          'error'
        );
      }
      redirect(u.is_admin ? '/admin' : '/');
    }
  } else {
    await setFlash('Invalid username / mobile number or password.', 'error');
    redirect('/login');
  }
}

export default function LoginPage() {
  return (
    <AppShell currentPage="login">
      <div className="card auth-card">
        <h1>Welcome Back</h1>
        <p className="subtitle">Sign in with your Username or Mobile Number.</p>
        <form action={loginAction}>
          <label>Username or Mobile Number</label>
          <input
            name="identifier"
            placeholder="e.g. rahul_101 or 9876543210"
            required
          />

          <label>Password</label>
          <PasswordInput
            name="password"
            placeholder="Enter your password"
            required
          />

          <button className="btn-block" type="submit">
            Login
          </button>
        </form>
        <p className="muted" style={{ textAlign: 'center', margin: '12px 0 0' }}>
          <Link href="/forgot-password">Forgot Password?</Link>
        </p>
        <hr className="divider" />
        <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
          Don&apos;t have an account?{' '}
          <Link href="/register">Create Account</Link>
        </p>
      </div>
    </AppShell>
  );
}
