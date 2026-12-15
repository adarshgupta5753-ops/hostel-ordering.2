import { Pool, PoolClient } from 'pg';
import bcrypt from 'bcryptjs';

const globalForPg = globalThis as unknown as {
  pgPool?: Pool;
  schemaPromise?: Promise<void>;
};

function getConnectionString(): string {
  const url =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    '';
  if (!url) {
    throw new Error(
      'Database connection string is not configured. Set POSTGRES_URL or DATABASE_URL.'
    );
  }
  return url;
}

export function getPool(): Pool {
  if (!globalForPg.pgPool) {
    const connectionString = getConnectionString();
    const isLocal =
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1');
    globalForPg.pgPool = new Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 10,
    });
  }
  return globalForPg.pgPool;
}

async function initSchema(): Promise<void> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        unique_id VARCHAR(60) NOT NULL UNIQUE,
        email VARCHAR(190) NOT NULL DEFAULT '',
        roll_no VARCHAR(60) NOT NULL DEFAULT '',
        room_no VARCHAR(40) NOT NULL DEFAULT '',
        mobile VARCHAR(20) NOT NULL DEFAULT '',
        password_hash VARCHAR(255) NOT NULL,
        is_admin SMALLINT NOT NULL DEFAULT 0,
        is_blocked SMALLINT NOT NULL DEFAULT 0,
        is_deleted SMALLINT NOT NULL DEFAULT 0,
        is_logged_in SMALLINT NOT NULL DEFAULT 0,
        last_login_at TIMESTAMPTZ NULL,
        last_active_at TIMESTAMPTZ NULL,
        deleted_at TIMESTAMPTZ NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS app_groups (
        id SERIAL PRIMARY KEY,
        app_name VARCHAR(100) NOT NULL,
        round_no INT NOT NULL DEFAULT 1,
        target_threshold NUMERIC(10,2) NOT NULL DEFAULT 1.00,
        status VARCHAR(20) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Completed','Failed')),
        hostel_name VARCHAR(30) NOT NULL DEFAULT 'Tagore',
        source_mode VARCHAR(20) NOT NULL DEFAULT 'Automatic',
        is_deleted SMALLINT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ NULL,
        deleted_at TIMESTAMPTZ NULL
      );

      CREATE INDEX IF NOT EXISTS idx_app_groups_app_status ON app_groups(app_name, status);

      CREATE TABLE IF NOT EXISTS group_members (
        id SERIAL PRIMARY KEY,
        group_id INT NOT NULL REFERENCES app_groups(id) ON DELETE CASCADE,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        threshold_value NUMERIC(10,2) NOT NULL DEFAULT 1.00,
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (group_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        item_name VARCHAR(190) NOT NULL DEFAULT '',
        quantity INT NOT NULL DEFAULT 1,
        price NUMERIC(10,2) NOT NULL DEFAULT 0,
        note TEXT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Delivered','Cancelled')),
        app_name VARCHAR(100) NOT NULL DEFAULT 'Other',
        group_id INT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_orders_group_id ON orders(group_id);

      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        group_id INT NULL,
        title VARCHAR(190) NOT NULL,
        message TEXT NOT NULL,
        is_read SMALLINT NOT NULL DEFAULT 0,
        popup_seen_at TIMESTAMPTZ NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);

      CREATE TABLE IF NOT EXISTS manual_requests (
        id SERIAL PRIMARY KEY,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        hostel_name VARCHAR(30) NOT NULL,
        app_name VARCHAR(100) NOT NULL,
        threshold_value NUMERIC(10,2) NOT NULL,
        purchase_amount NUMERIC(10,2) NOT NULL,
        note TEXT NULL,
        patience_minutes INT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Grouped','Failed')),
        group_id INT NULL,
        order_id INT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_manual_requests_status ON manual_requests(status, hostel_name, app_name);
      CREATE INDEX IF NOT EXISTS idx_manual_requests_expires ON manual_requests(expires_at);
    `);

    const adminUniqueId = 'admin2026';
    const existing = await client.query(
      'SELECT id FROM users WHERE unique_id = $1 OR email = $2 LIMIT 1',
      [adminUniqueId, 'admin@hostel.local']
    );
    if (existing.rows.length === 0) {
      const hash = await bcrypt.hash('admin@12345', 10);
      await client.query(
        'INSERT INTO users(name, unique_id, email, roll_no, room_no, mobile, password_hash, is_admin) VALUES($1,$2,$3,$4,$5,$6,$7,1)',
        ['Hostel Admin', adminUniqueId, 'admin@hostel.local', 'ADMIN', 'Office', '0000000000', hash]
      );
    }
  } finally {
    client.release();
  }
}

export async function ensureSchema(): Promise<void> {
  if (!globalForPg.schemaPromise) {
    globalForPg.schemaPromise = initSchema().catch((err) => {
      globalForPg.schemaPromise = undefined;
      throw err;
    });
  }
  return globalForPg.schemaPromise;
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
