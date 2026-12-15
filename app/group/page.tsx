import AppShell from '@/components/AppShell';
import { requireLogin } from '@/lib/auth';
import { getPool } from '@/lib/db';
import {
  expireManualRequests,
  formatMoney,
  progressPct,
  statusBadgeClass,
} from '@/lib/domain';

export const dynamic = 'force-dynamic';

export default async function GroupDetailPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const session = await requireLogin();
  await expireManualRequests();

  const params = await searchParams;
  const id = parseInt(String(params.id ?? '0'), 10) || 0;
  const pool = getPool();

  const gRes = session.isAdmin
    ? await pool.query('SELECT * FROM app_groups WHERE id = $1', [id])
    : await pool.query(
        `SELECT g.*
         FROM app_groups g
         JOIN group_members gm ON gm.group_id = g.id
         WHERE g.id = $1 AND g.is_deleted = 0 AND gm.user_id = $2`,
        [id, session.userId]
      );

  const g = gRes.rows[0];
  if (!g) {
    return (
      <AppShell currentPage="group">
        <div className="card">
          <p>Group not found or you are not a member.</p>
        </div>
      </AppShell>
    );
  }

  const activeUserSql = session.isAdmin
    ? ''
    : ' AND u.is_blocked <> 1 AND u.is_deleted = 0';

  const totalFilterSql =
    g.status !== 'Open' || session.isAdmin
      ? ''
      : ' AND u.is_blocked <> 1 AND u.is_deleted = 0';

  const [membersRes, ordersRes, totalRes] = await Promise.all([
    pool.query(
      `SELECT u.id, u.name, u.roll_no, u.room_no, u.mobile, u.is_blocked, u.is_deleted, gm.threshold_value, gm.joined_at
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = $1${activeUserSql}
       ORDER BY gm.joined_at`,
      [id]
    ),
    pool.query(
      `SELECT o.*, u.name, u.is_blocked, u.is_deleted
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.group_id = $1${activeUserSql}
       ORDER BY o.created_at`,
      [id]
    ),
    pool.query(
      `SELECT COALESCE(SUM(o.price), 0) AS total
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.group_id = $1 AND o.status = 'Active'${totalFilterSql}`,
      [id]
    ),
  ]);

  const total = Number(totalRes.rows[0]?.total ?? 0);
  const target = Number(g.target_threshold ?? 0);
  const pct = progressPct(total, target);
  const members: Record<string, any>[] = membersRes.rows;
  const orders: Record<string, any>[] = ordersRes.rows;

  return (
    <AppShell currentPage="group">
      <div className="card">
        <div className="rowhead" style={{ margin: '0 0 10px' }}>
          <h1 style={{ margin: 0 }}>Group-{id}</h1>
          <div className="badges" style={{ margin: 0 }}>
            <span className={`badge ${statusBadgeClass(g.status)}`}>
              {g.status}
            </span>
            {session.isAdmin && g.is_deleted ? (
              <span className="badge badge-failed">Deleted</span>
            ) : null}
            <span className="badge">{g.hostel_name}</span>
            <span className="badge">{g.app_name}</span>
            <span className="badge badge-mode">{g.source_mode}</span>
          </div>
        </div>

        <div className="progress-wrap">
          <div className="progress-meta">
            <span>
              Combined purchase: <strong>₹{formatMoney(total)}</strong> (
              {members.length} member{members.length === 1 ? '' : 's'})
            </span>
            <span>
              Minimum threshold: <strong>₹{formatMoney(target)}</strong>
            </span>
          </div>
          <div className="progress">
            <div
              className={`progress-bar ${
                g.status === 'Completed' ? 'done' : ''
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {g.status === 'Completed' ? (
          <div className="notice">
            Group complete! Members&apos; contact details are now available.
          </div>
        ) : g.status === 'Open' ? (
          <div className="notice notice-warn">
            All members will be notified and mobile numbers will be unlocked
            once the threshold is reached.
          </div>
        ) : g.status === 'Failed' ? (
          <div className="notice notice-warn">
            This group has been closed or expired.
          </div>
        ) : null}

        <h2>Group Members</h2>
        <div className="tablewrap">
          <table className="responsive-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Roll No.</th>
                <th>Room</th>
                {g.status === 'Completed' || session.isAdmin ? (
                  <th>Mobile</th>
                ) : null}
                <th>Threshold</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td data-label="Name">
                    {m.name}{' '}
                    {session.isAdmin && m.is_deleted ? (
                      <span className="badge badge-failed">Deleted</span>
                    ) : session.isAdmin && m.is_blocked ? (
                      <span className="badge badge-failed">Blocked</span>
                    ) : null}
                  </td>
                  <td data-label="Roll No.">{m.roll_no}</td>
                  <td data-label="Room">{m.room_no}</td>
                  {g.status === 'Completed' || session.isAdmin ? (
                    <td data-label="Mobile">
                      <a href={`tel:${m.mobile}`}>{m.mobile}</a>
                    </td>
                  ) : null}
                  <td data-label="Threshold" className="num">
                    ₹{formatMoney(m.threshold_value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {g.status !== 'Completed' && !session.isAdmin ? (
          <p className="muted" style={{ marginTop: 10 }}>
            Mobile contact details will be visible once the group is completed.
          </p>
        ) : null}

        <h2>Purchase Details</h2>
        <div className="tablewrap">
          <table className="responsive-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Purchase Amount</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td data-label="Student">
                    {o.name}{' '}
                    {session.isAdmin && o.is_deleted ? (
                      <span className="badge badge-failed">Deleted</span>
                    ) : session.isAdmin && o.is_blocked ? (
                      <span className="badge badge-failed">Blocked</span>
                    ) : null}
                  </td>
                  <td data-label="Amount" className="num">
                    ₹{formatMoney(o.price)}
                  </td>
                  <td data-label="Note">{o.note || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
