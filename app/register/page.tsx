import Link from 'next/link';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import AppShell from '@/components/AppShell';
import NumericInput from '@/components/NumericInput';
import PasswordInput from '@/components/PasswordInput';
import { setFlash } from '@/lib/auth';
import { ensureSchema, getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Register · Hostel Group Orders',
};

async function registerAction(formData: FormData) {
  'use server';
  await ensureSchema();
  const pool = getPool();

  const name = String(formData.get('name') ?? '').trim();
  const uniqueId = String(formData.get('unique_id') ?? '').trim().toLowerCase();
  const roll = String(formData.get('roll_no') ?? '').trim();
  const room = String(formData.get('room_no') ?? '').trim();
  const mobile = String(formData.get('mobile') ?? '').trim();
  const pass = String(formData.get('password') ?? '');

  if (
    !name ||
    !/^[a-z0-9_.-]{3,30}$/.test(uniqueId) ||
    !/^[0-9]+$/.test(roll) ||
    !room ||
    !/^[0-9]{10,15}$/.test(mobile) ||
    pass.length < 8
  ) {
    await setFlash(
      'Please check your details. Username must be 3–30 characters (letters, numbers, _, -, .), roll number and mobile number (10–15 digits) must contain only numbers, and password must be at least 8 characters.',
      'error'
    );
    redirect('/register');
  }

  const chk1 = await pool.query(
    'SELECT id FROM users WHERE unique_id = $1 OR unique_id LIKE $2 LIMIT 1',
    [uniqueId, `${uniqueId}__deleted_%`]
  );
  if (chk1.rows.length > 0) {
    await setFlash(
      'This username is already taken or blocked from re-registration.',
      'error'
    );
    redirect('/register');
  }

  const chk2 = await pool.query(
    'SELECT id FROM users WHERE mobile = $1 LIMIT 1',
    [mobile]
  );
  if (chk2.rows.length > 0) {
    await setFlash(
      'This mobile number is already registered or pending permanent removal.',
      'error'
    );
    redirect('/register');
  }

  const chk3 = await pool.query(
    'SELECT id FROM users WHERE roll_no = $1 LIMIT 1',
    [roll]
  );
  if (chk3.rows.length > 0) {
    await setFlash(
      'This roll number is already registered or pending permanent removal.',
      'error'
    );
    redirect('/register');
  }

  let registered = false;
  try {
    const hash = await bcrypt.hash(pass, 10);
    await pool.query(
      'INSERT INTO users(name, unique_id, roll_no, room_no, mobile, password_hash) VALUES($1,$2,$3,$4,$5,$6)',
      [name, uniqueId, roll, room, mobile, hash]
    );
    registered = true;
  } catch {
    registered = false;
  }

  if (registered) {
    await setFlash(
      'Registration successful. You can now log in with your username or mobile number.'
    );
    redirect('/login');
  } else {
    await setFlash(
      'Registration error: Username or mobile number may already be registered.',
      'error'
    );
    redirect('/register');
  }
}

export default function RegisterPage() {
  return (
    <AppShell currentPage="register">
      <div className="card auth-card">
        <h1>Create Student Account</h1>
        <p className="subtitle">
          Choose a username and fill in your details to join hostel group orders.
        </p>
        <form action={registerAction}>
          <label>Full Name</label>
          <input name="name" placeholder="e.g. Rahul Sharma" required />

          <label>Username</label>
          <input
            name="unique_id"
            pattern="[A-Za-z0-9_.-]{3,30}"
            title="3-30 characters: letters, numbers, _, -, ."
            placeholder="e.g. rahul_101"
            required
          />
          <span className="field-hint">
            3–30 characters (letters, numbers, _, -, .). Used for login.
          </span>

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

          <label>Mobile Number</label>
          <NumericInput
            name="mobile"
            minLength={10}
            maxLength={15}
            pattern="[0-9]{10,15}"
            title="10-15 numeric digits only"
            placeholder="10-digit mobile number"
            required
          />

          <label>Password</label>
          <PasswordInput
            name="password"
            minLength={8}
            placeholder="Minimum 8 characters"
            required
          />

          <button className="btn-block" type="submit">
            Create Account
          </button>
        </form>
        <hr className="divider" />
        <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
          Already have an account? <Link href="/login">Login</Link>
        </p>
      </div>
    </AppShell>
  );
}
