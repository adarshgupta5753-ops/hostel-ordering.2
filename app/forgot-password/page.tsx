import Link from 'next/link';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import AppShell from '@/components/AppShell';
import NumericInput from '@/components/NumericInput';
import PasswordInput from '@/components/PasswordInput';
import {
  clearPwResetUid,
  getPwResetUid,
  setFlash,
  setPwResetUid,
} from '@/lib/auth';
import { ensureSchema, getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Forgot Password · Hostel Group Orders',
};

async function verifyAccountAction(formData: FormData) {
  'use server';
  await ensureSchema();
  const pool = getPool();

  const name = String(formData.get('name') ?? '').trim();
  const identifier = String(formData.get('identifier') ?? '').trim();
  const roll = String(formData.get('roll_no') ?? '').trim();
  const room = String(formData.get('room_no') ?? '').trim();

  if (!name || !identifier || !roll || !room) {
    await setFlash('Please fill in all fields to verify your account.', 'error');
    redirect('/forgot-password');
  }

  const res = await pool.query(
    `SELECT id, name, is_blocked, is_deleted
     FROM users
     WHERE is_deleted = 0
       AND (unique_id = $1 OR mobile = $2)
       AND LOWER(TRIM(name)) = LOWER($3)
       AND LOWER(TRIM(roll_no)) = LOWER($4)
       AND LOWER(TRIM(room_no)) = LOWER($5)
     LIMIT 1`,
    [identifier.toLowerCase(), identifier, name, roll, room]
  );
  const u = res.rows[0];

  if (!u || u.is_deleted) {
    await setFlash(
      'Details did not match any active account. Please check your full name, username/mobile, roll number, and room number.',
      'error'
    );
    redirect('/forgot-password');
  }
  if (u.is_blocked) {
    await setFlash('Your account has been blocked by the admin.', 'error');
    redirect('/forgot-password');
  }

  await setPwResetUid(Number(u.id));
  await setFlash('Details verified. Please enter your new password below.');
  redirect('/forgot-password');
}

async function setNewPasswordAction(formData: FormData) {
  'use server';
  await ensureSchema();
  const pool = getPool();

  const resetUid = await getPwResetUid();
  if (!resetUid) {
    await setFlash('Verification expired. Please verify your details again.', 'error');
    redirect('/forgot-password');
  }

  const newPass = String(formData.get('new_password') ?? '');
  const confirmPass = String(formData.get('confirm_password') ?? '');

  if (newPass.length < 8) {
    await setFlash('New password must be at least 8 characters.', 'error');
    redirect('/forgot-password');
  }
  if (newPass !== confirmPass) {
    await setFlash('Passwords do not match. Please re-enter them.', 'error');
    redirect('/forgot-password');
  }

  const hash = await bcrypt.hash(newPass, 10);
  await pool.query(
    'UPDATE users SET password_hash = $1 WHERE id = $2 AND is_deleted = 0 AND is_blocked = 0',
    [hash, resetUid]
  );
  await clearPwResetUid();
  await setFlash('Password updated successfully. You can now log in with your new password.');
  redirect('/login');
}

async function resetVerificationAction() {
  'use server';
  await clearPwResetUid();
  redirect('/forgot-password');
}

export default async function ForgotPasswordPage() {
  const verifiedUid = await getPwResetUid();
  const verified = Boolean(verifiedUid);

  return (
    <AppShell currentPage="forgot_password">
      <div className="card auth-card">
        <h1>Reset Password</h1>
        {!verified ? (
          <>
            <p className="subtitle">
              Enter your registered details to verify your account.
            </p>
            <form action={verifyAccountAction}>
              <label>Full Name</label>
              <input name="name" placeholder="Enter your full name" required />

              <label>Username or Mobile Number</label>
              <input
                name="identifier"
                placeholder="e.g. rahul_101 or 9876543210"
                required
              />

              <div className="two">
                <div>
                  <label>Roll Number</label>
                  <NumericInput
                    name="roll_no"
                    placeholder="e.g. 2026010101"
                    pattern="[0-9]+"
                    title="Only numeric digits allowed"
                    required
                  />
                </div>
                <div>
                  <label>Room Number</label>
                  <input name="room_no" placeholder="e.g. G-01" required />
                </div>
              </div>

              <button className="btn-block" type="submit">
                Verify Details
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="subtitle">
              Account verified. Set a new password for your account.
            </p>
            <form action={setNewPasswordAction}>
              <label>New Password</label>
              <PasswordInput
                name="new_password"
                minLength={8}
                placeholder="Minimum 8 characters"
                required
              />

              <label>Confirm New Password</label>
              <PasswordInput
                name="confirm_password"
                minLength={8}
                placeholder="Re-enter new password"
                required
              />

              <button className="btn-block" type="submit">
                Update Password
              </button>
            </form>
            <form action={resetVerificationAction} style={{ textAlign: 'center', marginTop: 12 }}>
              <button
                type="submit"
                style={{
                  background: 'transparent',
                  color: 'var(--primary)',
                  padding: 0,
                  margin: 0,
                  border: 0,
                  fontWeight: 500,
                }}
              >
                Verify different details
              </button>
            </form>
          </>
        )}
        <hr className="divider" />
        <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
          Remembered your password? <Link href="/login">Back to Login</Link>
        </p>
      </div>
    </AppShell>
  );
}
