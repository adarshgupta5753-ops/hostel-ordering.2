import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import AppShell from '@/components/AppShell';
import NumericInput from '@/components/NumericInput';
import PasswordInput from '@/components/PasswordInput';
import { requireLogin, setFlash, setSessionCookie } from '@/lib/auth';
import { getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'My Profile · Hostel Group Orders',
};

async function updateProfileAction(formData: FormData) {
  'use server';
  const session = await requireLogin();
  const pool = getPool();

  const name = String(formData.get('name') ?? '').trim();
  const uniqueId = String(formData.get('unique_id') ?? '').trim().toLowerCase();
  const roll = String(formData.get('roll_no') ?? '').trim();
  const room = String(formData.get('room_no') ?? '').trim();
  const mobile = String(formData.get('mobile') ?? '').trim();
  const newPassword = String(formData.get('new_password') ?? '');

  if (
    !name ||
    !/^[a-z0-9_.-]{3,30}$/.test(uniqueId) ||
    !/^[0-9]+$/.test(roll) ||
    !room ||
    !/^[0-9]{10,15}$/.test(mobile)
  ) {
    await setFlash(
      'Please enter valid details. Username must be 3–30 characters (letters, numbers, _, -, .), and roll number and mobile number must contain only numbers.',
      'error'
    );
    redirect('/profile');
  }

  const chk1 = await pool.query(
    'SELECT id FROM users WHERE unique_id = $1 AND id <> $2',
    [uniqueId, session.userId]
  );
  if (chk1.rows.length > 0) {
    await setFlash(
      'This username is already registered to another account.',
      'error'
    );
    redirect('/profile');
  }

  const chk2 = await pool.query(
    'SELECT id FROM users WHERE mobile = $1 AND id <> $2 AND is_deleted = 0',
    [mobile, session.userId]
  );
  if (chk2.rows.length > 0) {
    await setFlash(
      'This mobile number is already registered to another account.',
      'error'
    );
    redirect('/profile');
  }

  try {
    await pool.query(
      'UPDATE users SET name = $1, unique_id = $2, roll_no = $3, room_no = $4, mobile = $5 WHERE id = $6',
      [name, uniqueId, roll, room, mobile, session.userId]
    );
    await setSessionCookie({
      userId: session.userId,
      userName: name,
      isAdmin: session.isAdmin,
    });
    await setFlash('Profile updated.');
  } catch {
    await setFlash(
      'Username or mobile number is already registered to another account.',
      'error'
    );
    redirect('/profile');
  }

  if (newPassword.length > 0) {
    if (newPassword.length < 8) {
      await setFlash('New password must be at least 8 characters.', 'error');
    } else {
      const hash = await bcrypt.hash(newPassword, 10);
      await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [
        hash,
        session.userId,
      ]);
      await setFlash('Profile and password updated.');
    }
  }

  redirect('/profile');
}

export default async function ProfilePage() {
  const session = await requireLogin();
  const pool = getPool();
  const res = await pool.query('SELECT * FROM users WHERE id = $1', [
    session.userId,
  ]);
  const u = res.rows[0];

  return (
    <AppShell currentPage="profile">
      <div className="card narrow">
        <h1>My Profile</h1>
        <p className="subtitle">
          Update your username, contact details, and password.
        </p>
        <form action={updateProfileAction}>
          <label>Full Name</label>
          <input name="name" defaultValue={u.name} required />

          <label>Username</label>
          <input
            name="unique_id"
            defaultValue={u.unique_id}
            pattern="[A-Za-z0-9_.-]{3,30}"
            title="3-30 characters: letters, numbers, _, -, ."
            required
          />

          <div className="two">
            <div>
              <label>Roll Number</label>
              <NumericInput
                name="roll_no"
                defaultValue={String(u.roll_no ?? '')}
                pattern="[0-9]+"
                title="Only numeric digits allowed"
                required
              />
            </div>
            <div>
              <label>Room Number</label>
              <input name="room_no" defaultValue={u.room_no} required />
            </div>
          </div>

          <label>Mobile Number</label>
          <NumericInput
            name="mobile"
            defaultValue={String(u.mobile ?? '')}
            minLength={10}
            maxLength={15}
            pattern="[0-9]{10,15}"
            title="10-15 numeric digits only"
            required
          />

          <label>New Password (optional)</label>
          <PasswordInput
            name="new_password"
            minLength={8}
            placeholder="Leave blank to keep current password"
          />

          <button type="submit">Save Changes</button>
        </form>
      </div>
    </AppShell>
  );
}
