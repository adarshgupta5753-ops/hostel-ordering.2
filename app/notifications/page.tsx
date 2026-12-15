import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { requireStudent } from '@/lib/auth';
import { getPool } from '@/lib/db';
import { formatDateTime } from '@/lib/domain';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Notifications · Hostel Group Orders',
};

export default async function NotificationsPage() {
  const session = await requireStudent();
  const pool = getPool();

  await pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = $1', [
    session.userId,
  ]);

  const res = await pool.query(
    `SELECT n.*, g.hostel_name, g.app_name
     FROM notifications n
     LEFT JOIN app_groups g ON g.id = n.group_id
     WHERE n.user_id = $1
       AND (g.id IS NULL OR g.is_deleted = 0)
     ORDER BY n.created_at DESC`,
    [session.userId]
  );

  const items: Record<string, any>[] = res.rows;

  return (
    <AppShell currentPage="notifications">
      <div className="page-header">
        <div>
          <h1>Notifications</h1>
          <p className="subtitle">
            Updates when your hostel delivery groups reach their target.
          </p>
        </div>
      </div>

      {items.length > 0 ? (
        items.map((n) => (
          <div className="card card-hover" key={n.id}>
            <div className="rowhead" style={{ margin: '0 0 6px' }}>
              <h3 style={{ margin: 0 }}>{n.title}</h3>
              <span className="muted num">{formatDateTime(n.created_at)}</span>
            </div>
            <p style={{ margin: '0 0 10px' }}>{n.message}</p>
            {n.group_id ? (
              <Link className="btn btn-sm" href={`/group?id=${n.group_id}`}>
                View Group-{n.group_id} →
              </Link>
            ) : null}
          </div>
        ))
      ) : (
        <div className="card empty-state">
          <p>No notifications yet.</p>
          <Link className="btn btn-secondary" href="/">
            Back to Dashboard
          </Link>
        </div>
      )}
    </AppShell>
  );
}
