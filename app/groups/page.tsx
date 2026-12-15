import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { requireStudent } from '@/lib/auth';
import { getPool } from '@/lib/db';
import {
  expireManualRequests,
  formatDateTime,
  formatMoney,
  progressPct,
  statusBadgeClass,
} from '@/lib/domain';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Group History · Hostel Group Orders',
};

export default async function GroupsPage() {
  const session = await requireStudent();
  await expireManualRequests();

  const pool = getPool();
  const uid = session.userId;

  const [groupsRes, failedRes] = await Promise.all([
    pool.query(
      `SELECT g.*,
          (SELECT COUNT(*)::int FROM group_members gm2 JOIN users u2 ON u2.id = gm2.user_id WHERE gm2.group_id = g.id AND (g.status <> 'Open' OR (u2.is_blocked <> 1 AND u2.is_deleted = 0))) AS members,
          (SELECT COALESCE(SUM(o.price), 0) FROM orders o JOIN users u2 ON u2.id = o.user_id WHERE o.group_id = g.id AND o.status = 'Active' AND (g.status <> 'Open' OR (u2.is_blocked <> 1 AND u2.is_deleted = 0))) AS total
       FROM group_members gm
       JOIN app_groups g ON g.id = gm.group_id
       WHERE gm.user_id = $1 AND g.is_deleted = 0
       ORDER BY g.id DESC`,
      [uid]
    ),
    pool.query(
      `SELECT r.*, u.name
       FROM manual_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.user_id = $1 AND r.status = 'Failed'
       ORDER BY r.created_at DESC`,
      [uid]
    ),
  ]);

  const groupIds = groupsRes.rows.map((g: Record<string, any>) => Number(g.id));
  const membersMap = new Map<number, string[]>();
  if (groupIds.length > 0) {
    const mRes = await pool.query(
      `SELECT gm.group_id, u.name, u.roll_no
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ANY($1::int[]) AND u.is_blocked <> 1 AND u.is_deleted = 0
       ORDER BY u.name`,
      [groupIds]
    );
    for (const row of mRes.rows as Record<string, any>[]) {
      const gid = Number(row.group_id);
      const list = membersMap.get(gid) ?? [];
      list.push(`${row.name} (${row.roll_no})`);
      membersMap.set(gid, list);
    }
  }

  const groups: Record<string, any>[] = groupsRes.rows.map(
    (g: Record<string, any>) => ({
      ...g,
      memberLabels: membersMap.get(Number(g.id)) ?? [],
    })
  );

  return (
    <AppShell currentPage="groups">
      <div className="page-header">
        <div>
          <h1>Group History</h1>
          <p className="subtitle">
            Your joined groups, active targets, and expired manual listings.
          </p>
        </div>
        <Link className="btn" href="/new-order" style={{ marginTop: 0 }}>
          + Place Order
        </Link>
      </div>

      <h2>Your Groups</h2>
      {groups.length > 0 ? (
        groups.map((g) => {
          const total = Number(g.total ?? 0);
          const target = Number(g.target_threshold ?? 0);
          const pct = progressPct(total, target);

          return (
            <div className="card card-hover" key={g.id}>
              <div className="rowhead" style={{ margin: '0 0 8px' }}>
                <h3 style={{ margin: 0 }}>Group-{g.id}</h3>
                <div className="badges" style={{ margin: 0 }}>
                  <span className={`badge ${statusBadgeClass(g.status)}`}>
                    {g.status}
                  </span>
                  <span className="badge">{g.hostel_name}</span>
                  <span className="badge">{g.app_name}</span>
                  <span className="badge badge-mode">{g.source_mode}</span>
                </div>
              </div>

              <div className="progress-wrap">
                <div className="progress-meta">
                  <span>
                    <strong>₹{formatMoney(total)}</strong> · {g.members}{' '}
                    member(s)
                  </span>
                  <span>Target ₹{formatMoney(target)}</span>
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

              <p className="muted" style={{ margin: '8px 0 0' }}>
                <b>Members:</b> {g.memberLabels.join(', ')}
              </p>
              <div className="actions-row">
                <Link className="btn btn-sm" href={`/group?id=${g.id}`}>
                  View Full Details →
                </Link>
              </div>
            </div>
          );
        })
      ) : (
        <div className="card empty-state">
          <p>You have not joined any groups yet.</p>
          <Link className="btn" href="/new-order">
            Place Your First Order
          </Link>
        </div>
      )}

      <h2>Expired / Failed Listings</h2>
      {failedRes.rows.length > 0 ? (
        failedRes.rows.map((r: Record<string, any>) => (
          <div className="card" key={r.id}>
            <div className="badges">
              <span className="badge badge-failed">Failed</span>
              <span className="badge">{r.hostel_name}</span>
              <span className="badge">{r.app_name}</span>
            </div>
            <p className="num" style={{ margin: '0 0 4px' }}>
              Threshold: <b>₹{formatMoney(r.threshold_value)}</b> · Purchase:{' '}
              <b>₹{formatMoney(r.purchase_amount)}</b>
            </p>
            <p className="muted" style={{ margin: 0 }}>
              Expired at: {formatDateTime(r.expires_at)}
            </p>
          </div>
        ))
      ) : (
        <div className="card empty-state">
          <p>No failed manual listings found.</p>
        </div>
      )}
    </AppShell>
  );
}
