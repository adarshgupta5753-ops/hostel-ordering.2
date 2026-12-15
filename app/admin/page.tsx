import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppShell from '@/components/AppShell';
import ConfirmSubmitButton from '@/components/ConfirmSubmitButton';
import { requireAdmin, setFlash } from '@/lib/auth';
import { getPool, withTransaction } from '@/lib/db';
import {
  deactivateUserOpenGroups,
  displayUsername,
  expireManualRequests,
  formatDateTime,
  formatMoney,
  statusBadgeClass,
} from '@/lib/domain';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Admin Portal · Hostel Group Orders',
};

async function closeGroupAction(formData: FormData) {
  'use server';
  await requireAdmin();
  const pool = getPool();
  const closeId = parseInt(String(formData.get('close_group') ?? '0'), 10) || 0;

  const res = await pool.query(
    "UPDATE app_groups SET status = 'Failed' WHERE id = $1 AND status = 'Open'",
    [closeId]
  );
  if ((res.rowCount ?? 0) > 0) {
    await pool.query(
      "UPDATE manual_requests SET status = 'Failed' WHERE group_id = $1 AND status = 'Pending'",
      [closeId]
    );
    await setFlash(`Group-${closeId} closed.`);
  } else {
    await setFlash(
      `Group-${closeId} could not be closed or is already closed.`,
      'warn'
    );
  }
  redirect('/admin?tab=groups');
}

async function deleteGroupAction(formData: FormData) {
  'use server';
  await requireAdmin();
  const pool = getPool();
  const delGid = parseInt(String(formData.get('delete_group') ?? '0'), 10) || 0;

  if (delGid <= 0) {
    await setFlash('Invalid group selection.', 'error');
  } else {
    const res = await pool.query(
      `UPDATE app_groups
       SET is_deleted = 1,
           deleted_at = NOW(),
           status = CASE WHEN status = 'Open' THEN 'Failed' ELSE status END
       WHERE id = $1 AND is_deleted = 0`,
      [delGid]
    );
    if ((res.rowCount ?? 0) > 0) {
      await pool.query(
        "UPDATE manual_requests SET status = 'Failed' WHERE group_id = $1 AND status = 'Pending'",
        [delGid]
      );
      await setFlash(
        `Group-${delGid} has been deleted for users. It remains visible to admin.`
      );
    } else {
      await setFlash(`Group-${delGid} not found or already deleted.`, 'warn');
    }
  }
  redirect('/admin?tab=groups');
}

async function toggleBlockUserAction(formData: FormData) {
  'use server';
  const session = await requireAdmin();
  const targetId =
    parseInt(String(formData.get('toggle_block_user') ?? '0'), 10) || 0;
  const action = String(formData.get('block_action') ?? 'block_login');
  const blockVal =
    action === 'unblock' ? 0 : action === 'block_orders' ? 2 : 1;

  if (targetId <= 0 || targetId === session.userId) {
    await setFlash('Invalid user selection.', 'error');
    redirect('/admin?tab=logins');
  }

  try {
    await withTransaction(async (client) => {
      const chk = await client.query(
        'SELECT id, name, is_admin, is_deleted FROM users WHERE id = $1 FOR UPDATE',
        [targetId]
      );
      const target = chk.rows[0];
      if (!target || target.is_deleted) {
        await setFlash('User not found or already deleted.', 'error');
        return;
      }
      if (target.is_admin) {
        await setFlash('Admin accounts cannot be blocked.', 'error');
        return;
      }
      await client.query(
        'UPDATE users SET is_blocked = $1, is_logged_in = CASE WHEN $2 = 1 THEN 0 ELSE is_logged_in END WHERE id = $3 AND is_admin = 0 AND is_deleted = 0',
        [blockVal, blockVal, targetId]
      );
      if (blockVal === 1) {
        await deactivateUserOpenGroups(client, targetId);
      }
      await setFlash(
        blockVal === 1
          ? `User ${target.name} has been blocked from logging in. Their group history is preserved for admin.`
          : blockVal === 2
            ? `User ${target.name} has been blocked from placing or joining orders (can still log in).`
            : `User ${target.name} has been unblocked.`
      );
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    await setFlash(`Failed to update user: ${message}`, 'error');
  }
  redirect('/admin?tab=logins');
}

async function permanentDeleteUserAction(formData: FormData) {
  'use server';
  const session = await requireAdmin();
  const targetId =
    parseInt(String(formData.get('permanent_delete_user') ?? '0'), 10) || 0;

  if (targetId <= 0 || targetId === session.userId) {
    await setFlash('Invalid user selection.', 'error');
    redirect('/admin?tab=logins');
  }

  try {
    await withTransaction(async (client) => {
      const chk = await client.query(
        'SELECT id, name, is_admin, is_deleted FROM users WHERE id = $1 FOR UPDATE',
        [targetId]
      );
      const target = chk.rows[0];
      if (!target || !target.is_deleted) {
        await setFlash(
          'Only soft-deleted users can be permanently deleted.',
          'error'
        );
        return;
      }
      if (target.is_admin) {
        await setFlash('Admin accounts cannot be deleted.', 'error');
        return;
      }
      await client.query(
        'DELETE FROM users WHERE id = $1 AND is_admin = 0 AND is_deleted = 1',
        [targetId]
      );
      await setFlash(
        `User ${target.name} has been permanently deleted. They can now register again.`
      );
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    await setFlash(`Failed to permanently delete user: ${message}`, 'error');
  }
  redirect('/admin?tab=logins');
}

async function deleteUserAction(formData: FormData) {
  'use server';
  const session = await requireAdmin();
  const targetId =
    parseInt(String(formData.get('delete_user') ?? '0'), 10) || 0;

  if (targetId <= 0 || targetId === session.userId) {
    await setFlash('Invalid user selection.', 'error');
    redirect('/admin?tab=logins');
  }

  try {
    await withTransaction(async (client) => {
      const chk = await client.query(
        'SELECT id, name, is_admin, is_deleted FROM users WHERE id = $1 FOR UPDATE',
        [targetId]
      );
      const target = chk.rows[0];
      if (!target || target.is_deleted) {
        await setFlash('User not found or already deleted.', 'error');
        return;
      }
      if (target.is_admin) {
        await setFlash('Admin accounts cannot be deleted.', 'error');
        return;
      }
      await client.query(
        `UPDATE users
         SET is_deleted = 1,
             deleted_at = NOW(),
             is_logged_in = 0,
             unique_id = CONCAT(LEFT(unique_id, 40), '__deleted_', id::text)
         WHERE id = $1 AND is_admin = 0 AND is_deleted = 0`,
        [targetId]
      );
      await deactivateUserOpenGroups(client, targetId);
      await setFlash(
        `User ${target.name} has been deleted for other users. Their group history is preserved for admin.`
      );
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    await setFlash(`Failed to delete user: ${message}`, 'error');
  }
  redirect('/admin?tab=logins');
}

function paginateSlice<T>(items: T[], page: number, perPage: number) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * perPage;
  return {
    items: items.slice(offset, offset + perPage),
    total,
    page: safePage,
    totalPages,
    from: total > 0 ? offset + 1 : 0,
    to: Math.min(offset + perPage, total),
  };
}

function buildAdminUrl(params: Record<string, string | number>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    sp.set(k, String(v));
  }
  return `/admin?${sp.toString()}`;
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    user_status?: string;
    student_id?: string;
    history_status?: string;
    group_status?: string;
    page?: string;
  }>;
}) {
  const session = await requireAdmin();
  await expireManualRequests();

  const params = await searchParams;
  const searchQuery = String(params.q ?? '').trim();
  const userStatusFilter = String(params.user_status ?? 'all');
  let studentIdFilter = parseInt(String(params.student_id ?? '0'), 10) || 0;
  const historyStatusFilter = String(params.history_status ?? 'all');
  const groupStatusFilter = String(params.group_status ?? 'all');
  const requestedTab = String(params.tab ?? '');
  const currentPageNum = Math.max(
    1,
    parseInt(String(params.page ?? '1'), 10) || 1
  );

  const activeTab = ['logins', 'history', 'groups'].includes(requestedTab)
    ? requestedTab
    : studentIdFilter > 0
      ? 'history'
      : 'logins';

  const pool = getPool();

  const [usersRes, historyRes, groupsRes] = await Promise.all([
    pool.query(`
      SELECT u.id, u.name, u.unique_id, u.roll_no, u.room_no, u.mobile,
             u.is_admin, u.is_blocked, u.is_deleted, u.is_logged_in,
             u.last_login_at, u.last_active_at, u.deleted_at, u.created_at,
             (
               SELECT COUNT(DISTINCT gm.group_id)::int
               FROM group_members gm
               WHERE gm.user_id = u.id
             ) + (
               SELECT COUNT(DISTINCT mr.group_id)::int
               FROM manual_requests mr
               WHERE mr.user_id = u.id
                 AND mr.status = 'Failed'
                 AND mr.group_id IS NOT NULL
                 AND NOT EXISTS (
                   SELECT 1 FROM group_members gm2
                   WHERE gm2.group_id = mr.group_id AND gm2.user_id = mr.user_id
                 )
             ) AS groups_count
      FROM users u
      ORDER BY u.is_admin DESC, u.is_deleted ASC, u.id DESC
    `),
    pool.query(
      `SELECT * FROM (
          SELECT
            gm.user_id,
            u.name AS student_name,
            u.unique_id,
            u.roll_no,
            u.room_no,
            u.is_blocked,
            u.is_deleted,
            g.id AS group_id,
            g.hostel_name,
            g.app_name,
            g.source_mode,
            g.status AS group_status,
            g.is_deleted AS group_is_deleted,
            g.target_threshold,
            gm.threshold_value AS student_threshold,
            gm.joined_at AS entered_at,
            CASE WHEN g.status = 'Completed' THEN g.completed_at ELSE NULL END AS left_or_ended_at,
            COALESCE((
              SELECT SUM(o.price)
              FROM orders o
              WHERE o.group_id = g.id AND o.user_id = gm.user_id AND o.status IN ('Active', 'Cancelled')
            ), 0) AS order_amount,
            CASE
              WHEN u.is_deleted = 1 AND g.status = 'Open' THEN 'Removed (Deleted)'
              WHEN u.is_blocked = 1 AND g.status = 'Open' THEN 'Removed (Blocked)'
              WHEN g.status = 'Open' THEN 'Active in Group'
              WHEN g.status = 'Completed' THEN 'Completed'
              ELSE 'Group Closed'
            END AS membership_state
          FROM group_members gm
          JOIN users u ON u.id = gm.user_id
          JOIN app_groups g ON g.id = gm.group_id
          WHERE ($1 = 0 OR gm.user_id = $1)

          UNION ALL

          SELECT
            mr.user_id,
            u.name AS student_name,
            u.unique_id,
            u.roll_no,
            u.room_no,
            u.is_blocked,
            u.is_deleted,
            mr.group_id,
            mr.hostel_name,
            mr.app_name,
            'Manual' AS source_mode,
            COALESCE(g.status, 'Failed') AS group_status,
            COALESCE(g.is_deleted, 0) AS group_is_deleted,
            COALESCE(g.target_threshold, mr.threshold_value) AS target_threshold,
            mr.threshold_value AS student_threshold,
            mr.created_at AS entered_at,
            mr.expires_at AS left_or_ended_at,
            mr.purchase_amount AS order_amount,
            'Expired / Left' AS membership_state
          FROM manual_requests mr
          JOIN users u ON u.id = mr.user_id
          LEFT JOIN app_groups g ON g.id = mr.group_id
          WHERE mr.status = 'Failed'
            AND mr.group_id IS NOT NULL
            AND ($1 = 0 OR mr.user_id = $1)
            AND NOT EXISTS (
              SELECT 1 FROM group_members gm2
              WHERE gm2.group_id = mr.group_id AND gm2.user_id = mr.user_id
            )
       ) AS history_rows
       ORDER BY entered_at DESC, group_id DESC`,
      [studentIdFilter]
    ),
    pool.query(`
      SELECT g.*,
        (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS members,
        (SELECT COALESCE(SUM(o.price), 0) FROM orders o WHERE o.group_id = g.id AND o.status = 'Active') AS total,
        (
          SELECT STRING_AGG(u.name || ' (' || u.roll_no || ')', ', ' ORDER BY gm.joined_at)
          FROM group_members gm
          JOIN users u ON u.id = gm.user_id
          WHERE gm.group_id = g.id
        ) AS member_list
      FROM app_groups g
      ORDER BY g.id DESC
    `),
  ]);

  const users: Record<string, any>[] = usersRes.rows;

  const onlineCutoff = Date.now() - 1800 * 1000;
  const isUserOnline = (u: Record<string, any>) => {
    if (u.is_deleted || u.is_blocked || !u.is_logged_in || !u.last_active_at) {
      return false;
    }
    const ts = new Date(String(u.last_active_at)).getTime();
    return !Number.isNaN(ts) && ts >= onlineCutoff;
  };

  const totalUsers = users.length;
  const blockedUsers = users.filter((u) => !u.is_deleted && u.is_blocked).length;
  const deletedUsers = users.filter((u) => Boolean(u.is_deleted)).length;
  const onlineUsers = users.filter(isUserOnline).length;

  const filteredUsers = users.filter((u) => {
    if (userStatusFilter === 'online' && !isUserOnline(u)) return false;
    if (userStatusFilter === 'active' && (u.is_blocked || u.is_deleted))
      return false;
    if (userStatusFilter === 'blocked' && (!u.is_blocked || u.is_deleted))
      return false;
    if (userStatusFilter === 'deleted' && !u.is_deleted) return false;
    if (searchQuery !== '') {
      const haystack = `${u.name ?? ''} ${displayUsername(String(u.unique_id ?? ''))} ${u.roll_no ?? ''} ${u.room_no ?? ''} ${u.mobile ?? ''}`.toLowerCase();
      if (!haystack.includes(searchQuery.toLowerCase())) return false;
    }
    return true;
  });

  const selectedStudent =
    studentIdFilter > 0
      ? users.find((u) => Number(u.id) === studentIdFilter) ?? null
      : null;
  if (!selectedStudent) studentIdFilter = 0;

  const allHistoryRows: Record<string, any>[] = historyRes.rows;

  const filteredHistory = allHistoryRows.filter((r) => {
    if (historyStatusFilter !== 'all' && r.group_status !== historyStatusFilter) {
      return false;
    }
    return true;
  });

  const groups: Record<string, any>[] = groupsRes.rows;

  const openGroups = groups.filter(
    (g) => !g.is_deleted && g.status === 'Open'
  ).length;
  const completedGroups = groups.filter(
    (g) => !g.is_deleted && g.status === 'Completed'
  ).length;
  const failedGroups = groups.filter(
    (g) => !g.is_deleted && g.status === 'Failed'
  ).length;
  const deletedGroups = groups.filter((g) => Boolean(g.is_deleted)).length;

  const filteredGroups = groups.filter((g) => {
    if (groupStatusFilter === 'Deleted') return Boolean(g.is_deleted);
    if (groupStatusFilter !== 'all') {
      return !g.is_deleted && g.status === groupStatusFilter;
    }
    return true;
  });

  const perPage = 20;

  const renderPagination = (
    pager: ReturnType<typeof paginateSlice>,
    baseParams: Record<string, string | number>
  ) => {
    if (pager.total <= 0 || pager.totalPages <= 1) return null;
    const prevUrl = buildAdminUrl({
      ...baseParams,
      page: Math.max(1, pager.page - 1),
    });
    const nextUrl = buildAdminUrl({
      ...baseParams,
      page: Math.min(pager.totalPages, pager.page + 1),
    });
    return (
      <div className="pagination">
        <span className="pagination-info">
          Showing {pager.from}–{pager.to} of {pager.total} (Page {pager.page} of{' '}
          {pager.totalPages})
        </span>
        <div className="pagination-links">
          {pager.page > 1 ? (
            <Link className="btn btn-secondary btn-sm" href={prevUrl}>
              ← Previous
            </Link>
          ) : null}
          {pager.page < pager.totalPages ? (
            <Link className="btn btn-secondary btn-sm" href={nextUrl}>
              Next →
            </Link>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <AppShell currentPage="admin" adminTab={activeTab}>
      <div className="page-header">
        <div>
          <h1>Admin Portal</h1>
          <p className="subtitle">
            Manage user accounts, inspect student group history, view all groups,
            and block or delete accounts.
          </p>
        </div>
      </div>

      <div className="stats">
        <Link className="stat-card stat-card-link" href="/admin?tab=logins">
          <span>Registered Accounts</span>
          <b className="num">{totalUsers}</b>
          <span className="cell-sub">
            {blockedUsers} blocked · {deletedUsers} deleted
          </span>
        </Link>
        <Link
          className="stat-card stat-card-link"
          href="/admin?tab=logins&user_status=online"
        >
          <span>Online Now</span>
          <b className="num">{onlineUsers}</b>
          <span className="cell-sub">Active within 30 mins</span>
        </Link>
        <Link className="stat-card stat-card-link" href="/admin?tab=history">
          <span>Group Memberships</span>
          <b className="num">{allHistoryRows.length}</b>
          <span className="cell-sub">Student participation records</span>
        </Link>
        <Link className="stat-card stat-card-link" href="/admin?tab=groups">
          <span>All Groups</span>
          <b className="num">{groups.length}</b>
          <span className="cell-sub">
            {openGroups} Open · {completedGroups} Completed · {failedGroups}{' '}
            Failed{deletedGroups > 0 ? ` · ${deletedGroups} Deleted` : ''}
          </span>
        </Link>
      </div>

      <div className="admin-tabs">
        <Link
          className={`admin-tab ${activeTab === 'logins' ? 'active' : ''}`}
          href="/admin?tab=logins"
        >
          <span>User Accounts</span>
          <span className="tab-count">{filteredUsers.length}</span>
        </Link>
        <Link
          className={`admin-tab ${activeTab === 'history' ? 'active' : ''}`}
          href="/admin?tab=history"
        >
          <span>Student Group History</span>
          <span className="tab-count">{filteredHistory.length}</span>
        </Link>
        <Link
          className={`admin-tab ${activeTab === 'groups' ? 'active' : ''}`}
          href="/admin?tab=groups"
        >
          <span>All Groups</span>
          <span className="tab-count">{filteredGroups.length}</span>
        </Link>
      </div>

      {activeTab === 'logins' ? (
        (() => {
          const usersPager = paginateSlice(
            filteredUsers,
            currentPageNum,
            perPage
          );
          return (
            <div className="card">
              <div className="rowhead" style={{ margin: '0 0 12px' }}>
                <h2 style={{ margin: 0 }}>User Accounts &amp; Login Activity</h2>
                <span className="muted num">
                  {usersPager.total} account{usersPager.total === 1 ? '' : 's'}
                </span>
              </div>

              <form className="admin-toolbar" method="get" action="/admin">
                <input type="hidden" name="tab" value="logins" />
                <input
                  type="text"
                  name="q"
                  defaultValue={searchQuery}
                  placeholder="Search name, username, roll number, room, or mobile..."
                />
                <select name="user_status" defaultValue={userStatusFilter}>
                  <option value="all">All Accounts</option>
                  <option value="online">Online Now</option>
                  <option value="active">Active Only</option>
                  <option value="blocked">Blocked Only</option>
                  <option value="deleted">Deleted Only</option>
                </select>
                <button type="submit" className="btn btn-sm">
                  Filter
                </button>
                {searchQuery !== '' || userStatusFilter !== 'all' ? (
                  <Link
                    className="btn btn-secondary btn-sm"
                    href="/admin?tab=logins"
                  >
                    Reset
                  </Link>
                ) : null}
              </form>

              {usersPager.items.length === 0 ? (
                <div className="empty-state">
                  <p>No user accounts matched your filter.</p>
                </div>
              ) : (
                <>
                  <div className="tablewrap">
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>User</th>
                          <th>Username</th>
                          <th>Roll &amp; Room</th>
                          <th>Mobile</th>
                          <th>Login Activity</th>
                          <th>Account Status</th>
                          <th>Groups</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usersPager.items.map((u) => {
                          const online = isUserOnline(u);
                          return (
                            <tr key={u.id}>
                              <td data-label="User">
                                <div>
                                  <b>{u.name}</b>
                                  <span className="cell-sub">
                                    {u.is_admin ? (
                                      <span className="badge badge-open">
                                        Admin
                                      </span>
                                    ) : (
                                      <span className="badge">Student</span>
                                    )}
                                  </span>
                                </div>
                              </td>
                              <td data-label="Username">
                                <code>{displayUsername(String(u.unique_id))}</code>
                              </td>
                              <td data-label="Roll & Room">
                                <div>
                                  <span>{u.roll_no || '-'}</span>
                                  <span className="cell-sub">
                                    Room: {u.room_no || '-'}
                                  </span>
                                </div>
                              </td>
                              <td data-label="Mobile" className="num">
                                {u.mobile || '-'}
                              </td>
                              <td data-label="Login Activity">
                                <div>
                                  {online ? (
                                    <span className="badge badge-completed">
                                      Online
                                    </span>
                                  ) : (
                                    <span className="badge">Offline</span>
                                  )}
                                  {u.last_login_at ? (
                                    <span className="cell-sub">
                                      Last login: {formatDateTime(u.last_login_at)}
                                    </span>
                                  ) : null}
                                  <span className="cell-sub">
                                    Registered: {formatDateTime(u.created_at)}
                                  </span>
                                </div>
                              </td>
                              <td data-label="Account Status">
                                <div>
                                  {u.is_deleted ? (
                                    <>
                                      <span className="badge badge-failed">
                                        Deleted
                                      </span>
                                      {u.deleted_at ? (
                                        <span className="cell-sub">
                                          {formatDateTime(u.deleted_at)}
                                        </span>
                                      ) : null}
                                    </>
                                  ) : Number(u.is_blocked) === 1 ? (
                                    <span className="badge badge-failed">
                                      Blocked (Login)
                                    </span>
                                  ) : Number(u.is_blocked) === 2 ? (
                                    <span className="badge badge-warn">
                                      Blocked (Orders)
                                    </span>
                                  ) : (
                                    <span className="badge badge-completed">
                                      Active
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td data-label="Groups" className="num">
                                <b>{u.groups_count}</b>
                              </td>
                              <td data-label="Actions" className="td-actions">
                                <div className="action-group">
                                  <Link
                                    className="btn btn-secondary btn-sm"
                                    href={`/admin?tab=history&student_id=${u.id}`}
                                  >
                                    History
                                  </Link>
                                  {!u.is_admin &&
                                  !u.is_deleted &&
                                  Number(u.id) !== session.userId ? (
                                    <>
                                      {Number(u.is_blocked) === 0 ? (
                                        <>
                                          <form
                                            className="inline"
                                            action={toggleBlockUserAction}
                                          >
                                            <input
                                              type="hidden"
                                              name="toggle_block_user"
                                              value={u.id}
                                            />
                                            <input
                                              type="hidden"
                                              name="block_action"
                                              value="block_orders"
                                            />
                                            <ConfirmSubmitButton
                                              className="btn-warn"
                                              message={`Block ${u.name} from placing/joining orders? They will still be able to log in.`}
                                            >
                                              Block Orders
                                            </ConfirmSubmitButton>
                                          </form>
                                          <form
                                            className="inline"
                                            action={toggleBlockUserAction}
                                          >
                                            <input
                                              type="hidden"
                                              name="toggle_block_user"
                                              value={u.id}
                                            />
                                            <input
                                              type="hidden"
                                              name="block_action"
                                              value="block_login"
                                            />
                                            <ConfirmSubmitButton
                                              className="btn-warn"
                                              message={`Fully block ${u.name} from logging in?`}
                                            >
                                              Block Login
                                            </ConfirmSubmitButton>
                                          </form>
                                        </>
                                      ) : (
                                        <form
                                          className="inline"
                                          action={toggleBlockUserAction}
                                        >
                                          <input
                                            type="hidden"
                                            name="toggle_block_user"
                                            value={u.id}
                                          />
                                          <input
                                            type="hidden"
                                            name="block_action"
                                            value="unblock"
                                          />
                                          <ConfirmSubmitButton
                                            className="btn-unblock"
                                            message={`Unblock ${u.name}?`}
                                          >
                                            Unblock
                                          </ConfirmSubmitButton>
                                        </form>
                                      )}
                                      <form
                                        className="inline"
                                        action={deleteUserAction}
                                      >
                                        <input
                                          type="hidden"
                                          name="delete_user"
                                          value={u.id}
                                        />
                                        <ConfirmSubmitButton
                                          className="danger"
                                          message={`Delete ${u.name} for other users? Their group history will be preserved for admin.`}
                                        >
                                          Delete
                                        </ConfirmSubmitButton>
                                      </form>
                                    </>
                                  ) : !u.is_admin &&
                                    u.is_deleted &&
                                    Number(u.id) !== session.userId ? (
                                    <form
                                      className="inline"
                                      action={permanentDeleteUserAction}
                                    >
                                      <input
                                        type="hidden"
                                        name="permanent_delete_user"
                                        value={u.id}
                                      />
                                      <ConfirmSubmitButton
                                        className="danger"
                                        message={`Permanently delete ${u.name}? All their records will be erased and they will be able to register again.`}
                                      >
                                        Permanent Delete
                                      </ConfirmSubmitButton>
                                    </form>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(usersPager, {
                    tab: 'logins',
                    q: searchQuery,
                    user_status: userStatusFilter,
                  })}
                </>
              )}
            </div>
          );
        })()
      ) : activeTab === 'history' ? (
        (() => {
          const historyPager = paginateSlice(
            filteredHistory,
            currentPageNum,
            perPage
          );
          return (
            <div className="card">
              <div className="rowhead" style={{ margin: '0 0 12px' }}>
                <h2 style={{ margin: 0 }}>Student Group History</h2>
                <span className="muted num">
                  {historyPager.total} record
                  {historyPager.total === 1 ? '' : 's'}
                </span>
              </div>

              <form className="admin-toolbar" method="get" action="/admin">
                <input type="hidden" name="tab" value="history" />
                <select name="student_id" defaultValue={String(studentIdFilter)}>
                  <option value="0">All Students</option>
                  {users.map((u) => {
                    if (u.is_admin && Number(u.groups_count) === 0) return null;
                    return (
                      <option key={u.id} value={u.id}>
                        {u.name} ({displayUsername(String(u.unique_id))}
                        {u.roll_no ? ` · ${u.roll_no}` : ''}
                        {u.is_deleted
                          ? ' · Deleted'
                          : u.is_blocked
                            ? ' · Blocked'
                            : ''}
                        )
                      </option>
                    );
                  })}
                </select>
                <select name="history_status" defaultValue={historyStatusFilter}>
                  <option value="all">All Group Statuses</option>
                  <option value="Open">Open</option>
                  <option value="Completed">Completed</option>
                  <option value="Failed">Failed</option>
                </select>
                <button type="submit" className="btn btn-sm">
                  Show History
                </button>
                {studentIdFilter > 0 || historyStatusFilter !== 'all' ? (
                  <Link
                    className="btn btn-secondary btn-sm"
                    href="/admin?tab=history"
                  >
                    Show All
                  </Link>
                ) : null}
              </form>

              {selectedStudent ? (
                <div className="notice">
                  Showing group history for <b>{selectedStudent.name}</b> (
                  <code>{displayUsername(String(selectedStudent.unique_id))}</code>{' '}
                  · Roll: {selectedStudent.roll_no || '-'} · Room:{' '}
                  {selectedStudent.room_no || '-'} · Mobile:{' '}
                  {selectedStudent.mobile || '-'}){' '}
                  {selectedStudent.is_deleted ? (
                    <span className="badge badge-failed">Deleted</span>
                  ) : selectedStudent.is_blocked ? (
                    <span className="badge badge-failed">Blocked</span>
                  ) : null}
                </div>
              ) : null}

              {historyPager.items.length === 0 ? (
                <div className="empty-state">
                  <p>No group history found for this selection.</p>
                </div>
              ) : (
                <>
                  <div className="tablewrap">
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Group</th>
                          <th>Hostel &amp; App</th>
                          <th>Joined At</th>
                          <th>Ended / Expired</th>
                          <th>Order / Target</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyPager.items.map((hr: Record<string, any>, i: number) => (
                          <tr key={`${hr.user_id}-${hr.group_id}-${i}`}>
                            <td data-label="Student">
                              <div>
                                <b>{hr.student_name}</b>{' '}
                                {hr.is_deleted ? (
                                  <span className="badge badge-failed">
                                    Deleted
                                  </span>
                                ) : hr.is_blocked ? (
                                  <span className="badge badge-failed">
                                    Blocked
                                  </span>
                                ) : null}
                                <span className="cell-sub">
                                  <code>
                                    {displayUsername(String(hr.unique_id))}
                                  </code>{' '}
                                  · {hr.roll_no || '-'} · {hr.room_no || '-'}
                                </span>
                              </div>
                            </td>
                            <td data-label="Group">
                              <div>
                                <Link href={`/group?id=${hr.group_id}`}>
                                  <b>Group-{hr.group_id}</b>
                                </Link>{' '}
                                {hr.group_is_deleted ? (
                                  <span className="badge badge-failed">
                                    Deleted
                                  </span>
                                ) : null}
                                <span className="cell-sub">
                                  {hr.source_mode}
                                </span>
                              </div>
                            </td>
                            <td data-label="Hostel & App">
                              <div>
                                <span>{hr.hostel_name}</span>
                                <span className="cell-sub">{hr.app_name}</span>
                              </div>
                            </td>
                            <td data-label="Joined At" className="num">
                              {formatDateTime(hr.entered_at)}
                            </td>
                            <td data-label="Ended / Expired" className="num">
                              {hr.left_or_ended_at ? (
                                formatDateTime(hr.left_or_ended_at)
                              ) : (
                                <span className="muted">Still Open</span>
                              )}
                            </td>
                            <td data-label="Order / Target" className="num">
                              <div>
                                <b>₹{formatMoney(hr.order_amount)}</b>
                                <span className="cell-sub">
                                  Target: ₹{formatMoney(hr.target_threshold)}
                                </span>
                              </div>
                            </td>
                            <td data-label="Status">
                              <div>
                                <span
                                  className={`badge ${statusBadgeClass(hr.group_status)}`}
                                >
                                  {hr.group_status}
                                </span>
                                <span className="cell-sub">
                                  {hr.membership_state}
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(historyPager, {
                    tab: 'history',
                    student_id: studentIdFilter,
                    history_status: historyStatusFilter,
                  })}
                </>
              )}
            </div>
          );
        })()
      ) : (
        (() => {
          const groupsPager = paginateSlice(
            filteredGroups,
            currentPageNum,
            perPage
          );
          return (
            <div className="card">
              <div className="rowhead" style={{ margin: '0 0 12px' }}>
                <h2 style={{ margin: 0 }}>All Groups</h2>
                <span className="muted num">
                  {groupsPager.total} group{groupsPager.total === 1 ? '' : 's'}
                </span>
              </div>

              <form className="admin-toolbar" method="get" action="/admin">
                <input type="hidden" name="tab" value="groups" />
                <select name="group_status" defaultValue={groupStatusFilter}>
                  <option value="all">All Groups</option>
                  <option value="Open">Open</option>
                  <option value="Completed">Completed</option>
                  <option value="Failed">Failed</option>
                  <option value="Deleted">Deleted Only</option>
                </select>
                <button type="submit" className="btn btn-sm">
                  Filter Groups
                </button>
                {groupStatusFilter !== 'all' ? (
                  <Link
                    className="btn btn-secondary btn-sm"
                    href="/admin?tab=groups"
                  >
                    Reset
                  </Link>
                ) : null}
              </form>

              {groupsPager.items.length === 0 ? (
                <div className="empty-state">
                  <p>No groups found.</p>
                </div>
              ) : (
                <>
                  <div className="tablewrap">
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>Group</th>
                          <th>Hostel &amp; App</th>
                          <th>Members</th>
                          <th>Total / Target</th>
                          <th>Created &amp; Completed</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupsPager.items.map((g) => (
                          <tr key={g.id}>
                            <td data-label="Group">
                              <div>
                                <b>Group-{g.id}</b>
                                <span className="cell-sub">
                                  <span className="badge badge-mode">
                                    {g.source_mode}
                                  </span>
                                </span>
                              </div>
                            </td>
                            <td data-label="Hostel & App">
                              <div>
                                <span>{g.hostel_name}</span>
                                <span className="cell-sub">{g.app_name}</span>
                              </div>
                            </td>
                            <td data-label="Members">
                              <div>
                                <b className="num">{g.members}</b>
                                <span className="cell-sub">
                                  {g.member_list || 'No active members'}
                                </span>
                              </div>
                            </td>
                            <td data-label="Total / Target" className="num">
                              <div>
                                <b>₹{formatMoney(g.total)}</b>
                                <span className="cell-sub">
                                  Target: ₹{formatMoney(g.target_threshold)}
                                </span>
                              </div>
                            </td>
                            <td data-label="Timeline" className="num">
                              <div>
                                <span>{formatDateTime(g.created_at)}</span>
                                <span className="cell-sub">
                                  Done:{' '}
                                  {g.completed_at
                                    ? formatDateTime(g.completed_at)
                                    : '-'}
                                </span>
                              </div>
                            </td>
                            <td data-label="Status">
                              <div>
                                <span
                                  className={`badge ${statusBadgeClass(g.status)}`}
                                >
                                  {g.status}
                                </span>
                                {g.is_deleted ? (
                                  <span className="cell-sub">
                                    <span className="badge badge-failed">
                                      Deleted
                                    </span>
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td data-label="Action" className="td-actions">
                              <div className="action-group">
                                <Link
                                  className="btn btn-secondary btn-sm"
                                  href={`/group?id=${g.id}`}
                                >
                                  View
                                </Link>
                                {!g.is_deleted ? (
                                  <>
                                    {g.status === 'Open' ? (
                                      <form
                                        className="inline"
                                        action={closeGroupAction}
                                      >
                                        <input
                                          type="hidden"
                                          name="close_group"
                                          value={g.id}
                                        />
                                        <ConfirmSubmitButton
                                          className="btn-warn"
                                          message={`Close Group-${g.id}?`}
                                        >
                                          Close
                                        </ConfirmSubmitButton>
                                      </form>
                                    ) : null}
                                    <form
                                      className="inline"
                                      action={deleteGroupAction}
                                    >
                                      <input
                                        type="hidden"
                                        name="delete_group"
                                        value={g.id}
                                      />
                                      <ConfirmSubmitButton
                                        className="danger"
                                        message={`Delete Group-${g.id} for all users? It will remain visible in admin.`}
                                      >
                                        Delete
                                      </ConfirmSubmitButton>
                                    </form>
                                  </>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(groupsPager, {
                    tab: 'groups',
                    group_status: groupStatusFilter,
                  })}
                </>
              )}
            </div>
          );
        })()
      )}
    </AppShell>
  );
}
