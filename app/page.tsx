import Link from 'next/link';
import AppShell from '@/components/AppShell';
import GroupGrid, { GroupCardItem } from '@/components/GroupGrid';
import { requireStudent } from '@/lib/auth';
import { getPool } from '@/lib/db';
import {
  expireManualRequests,
  formatMoney,
  progressPct,
  statusBadgeClass,
} from '@/lib/domain';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Dashboard · Hostel Group Orders',
};

export default async function DashboardPage() {
  const session = await requireStudent();
  await expireManualRequests();

  const pool = getPool();
  const uid = session.userId;

  const [
    unreadRes,
    myGroupsRes,
    allGroupsRes,
    openCountRes,
    completedCountRes,
    ordersRes,
  ] = await Promise.all([
    pool.query(
      'SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND is_read = 0',
      [uid]
    ),
    pool.query(
      `SELECT g.*,
          (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
          (SELECT COALESCE(SUM(o.price), 0) FROM orders o WHERE o.group_id = g.id AND o.status = 'Active') AS total,
          TRUE AS is_member
       FROM app_groups g
       WHERE g.is_deleted = 0
         AND g.status IN ('Open', 'Completed')
         AND EXISTS (SELECT 1 FROM group_members gm2 WHERE gm2.group_id = g.id AND gm2.user_id = $1)
       ORDER BY g.id DESC
       LIMIT 50`,
      [uid]
    ),
    pool.query(
      `SELECT g.*,
          (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
          (SELECT COALESCE(SUM(o.price), 0) FROM orders o WHERE o.group_id = g.id AND o.status = 'Active') AS total,
          EXISTS (SELECT 1 FROM group_members gm2 WHERE gm2.group_id = g.id AND gm2.user_id = $1) AS is_member
       FROM app_groups g
       WHERE g.is_deleted = 0
         AND g.status IN ('Open', 'Completed')
       ORDER BY g.id DESC
       LIMIT 50`,
      [uid]
    ),
    pool.query(
      "SELECT COUNT(*)::int AS cnt FROM app_groups WHERE status = 'Open' AND is_deleted = 0"
    ),
    pool.query(
      "SELECT COUNT(*)::int AS cnt FROM app_groups WHERE status = 'Completed' AND is_deleted = 0"
    ),
    pool.query(
      `SELECT o.*, g.hostel_name, g.status AS group_status
       FROM orders o
       LEFT JOIN app_groups g ON g.id = o.group_id
       WHERE o.user_id = $1
         AND (g.id IS NULL OR g.is_deleted = 0)
       ORDER BY o.created_at DESC
       LIMIT 10`,
      [uid]
    ),
  ]);
  const unread = Number(unreadRes.rows[0]?.cnt ?? 0);

  const mapGroup = (g: Record<string, unknown>): GroupCardItem => {
    const total = Number(g.total ?? 0);
    const target = Number(g.target_threshold ?? 0);
    return {
      id: Number(g.id),
      status: String(g.status),
      hostel_name: String(g.hostel_name),
      app_name: String(g.app_name),
      source_mode: String(g.source_mode),
      member_count: Number(g.member_count ?? 0),
      total,
      target_threshold: target,
      is_member: Boolean(g.is_member),
      pct: progressPct(total, target),
      badgeClass: statusBadgeClass(String(g.status)),
    };
  };

  const myGroups = myGroupsRes.rows.map(mapGroup);
  const allGroups = allGroupsRes.rows.map(mapGroup);
  const openCount = Number(openCountRes.rows[0]?.cnt ?? 0);
  const completedCount = Number(completedCountRes.rows[0]?.cnt ?? 0);

  return (
    <AppShell currentPage="index">
      <div className="page-header">
        <div>
          <h1>Welcome, {session.userName}</h1>
          <p className="subtitle">
            Track open hostel delivery groups and manage your orders.
          </p>
        </div>
        <Link className="btn" href="/new-order" style={{ marginTop: 0 }}>
          + Place Order
        </Link>
      </div>

      <div className="stats">
        <div className="stat-card">
          <span>Open Groups</span>
          <b className="num">{openCount}</b>
        </div>
        <div className="stat-card">
          <span>Completed Groups</span>
          <b className="num">{completedCount}</b>
        </div>
        <div className="stat-card">
          <span>Unread Notifications</span>
          <b className="num">{unread}</b>
        </div>
      </div>

      <div className="rowhead">
        <h2>My Groups</h2>
        <Link className="btn btn-secondary btn-sm" href="/groups">
          Full History →
        </Link>
      </div>
      <GroupGrid
        groups={myGroups}
        initialShow={3}
        emptyText="You have not joined any groups yet."
      />

      <div className="rowhead">
        <h2>All Groups</h2>
        <span className="muted">
          {allGroups.length} recent group{allGroups.length === 1 ? '' : 's'}
        </span>
      </div>
      <GroupGrid
        groups={allGroups}
        initialShow={3}
        emptyText="No groups have been created yet. Place the first order to start a group."
      />

      <h2>Your Recent Purchases</h2>
      <div className="card">
        {ordersRes.rows.length === 0 ? (
          <div className="empty-state">
            <p>You have not placed any orders yet.</p>
          </div>
        ) : (
          <div className="tablewrap">
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Hostel</th>
                  <th>App</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Group</th>
                </tr>
              </thead>
              <tbody>
                {ordersRes.rows.map((o: Record<string, any>) => (
                  <tr key={o.id}>
                    <td data-label="Hostel">{o.hostel_name ?? '-'}</td>
                    <td data-label="App">{o.app_name}</td>
                    <td data-label="Amount" className="num">
                      ₹{formatMoney(o.price)}
                    </td>
                    <td data-label="Status">
                      <span className={`badge ${statusBadgeClass(o.status)}`}>
                        {o.status}
                      </span>
                    </td>
                    <td data-label="Group">
                      {o.group_id ? (
                        <Link href={`/group?id=${o.group_id}`}>
                          Group-{o.group_id}
                        </Link>
                      ) : (
                        <span className="muted">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
