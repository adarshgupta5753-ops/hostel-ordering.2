import { PoolClient } from 'pg';
import { ensureSchema, getPool, withTransaction } from './db';

let lastExpireCheckMs = 0;

export function statusBadgeClass(status: string): string {
  switch (status) {
    case 'Completed':
    case 'Active':
    case 'Delivered':
      return 'badge-completed';
    case 'Failed':
    case 'Cancelled':
      return 'badge-failed';
    default:
      return 'badge-open';
  }
}

export function progressPct(total: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((total / target) * 100)));
}

export function displayUsername(uniqueId: string): string {
  return String(uniqueId || '').replace(/__deleted_\d+$/, '');
}

export function formatMoney(val: unknown): string {
  return Number(val || 0).toFixed(2);
}

export function formatDateTime(val: unknown): string {
  if (!val) return '-';
  const d = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(d.getTime())) return String(val);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export async function notifyUser(
  client: PoolClient,
  userId: number,
  title: string,
  message: string,
  groupId: number
): Promise<void> {
  await client.query(
    'INSERT INTO notifications(user_id, group_id, title, message) VALUES($1,$2,$3,$4)',
    [userId, groupId, title, message]
  );
}

export async function syncAndCompleteGroup(
  client: PoolClient,
  gid: number,
  hostel: string,
  app: string
): Promise<{ target: number; total: number; completed: boolean }> {
  const targetRes = await client.query(
    `SELECT COALESCE(MIN(gm.threshold_value), 0) AS target
     FROM group_members gm
     JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = $1 AND u.is_blocked <> 1 AND u.is_deleted = 0`,
    [gid]
  );
  const target = Number(targetRes.rows[0]?.target ?? 0);

  const totalRes = await client.query(
    `SELECT COALESCE(SUM(o.price), 0) AS total
     FROM orders o
     JOIN users u ON u.id = o.user_id
     WHERE o.group_id = $1 AND o.status = 'Active' AND u.is_blocked <> 1 AND u.is_deleted = 0`,
    [gid]
  );
  const total = Number(totalRes.rows[0]?.total ?? 0);

  await client.query('UPDATE app_groups SET target_threshold = $1 WHERE id = $2', [
    target,
    gid,
  ]);

  let completed = false;
  if (target > 0 && total >= target) {
    const upd = await client.query(
      "UPDATE app_groups SET status = 'Completed', completed_at = NOW() WHERE id = $1 AND status = 'Open'",
      [gid]
    );
    if ((upd.rowCount ?? 0) > 0) {
      completed = true;
      await client.query(
        "UPDATE manual_requests SET status = 'Grouped' WHERE group_id = $1 AND status = 'Pending'",
        [gid]
      );
      const memRes = await client.query(
        `SELECT gm.user_id
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1 AND u.is_blocked <> 1 AND u.is_deleted = 0`,
        [gid]
      );
      for (const row of memRes.rows) {
        await notifyUser(
          client,
          Number(row.user_id),
          `Group-${gid} complete`,
          `${hostel} · ${app}: combined purchase ₹${formatMoney(total)} reached target ₹${formatMoney(target)}.`,
          gid
        );
      }
    }
  }

  return { target, total, completed };
}

export async function deactivateUserOpenGroups(
  client: PoolClient,
  userId: number
): Promise<void> {
  await client.query(
    "UPDATE manual_requests SET status = 'Failed' WHERE user_id = $1 AND status = 'Pending'",
    [userId]
  );

  const affectedRes = await client.query(
    `SELECT DISTINCT g.id, g.hostel_name, g.app_name
     FROM group_members gm
     JOIN app_groups g ON g.id = gm.group_id
     WHERE gm.user_id = $1 AND g.status = 'Open'`,
    [userId]
  );

  await client.query(
    `UPDATE orders o
     SET status = 'Cancelled'
     FROM app_groups g
     WHERE g.id = o.group_id AND o.user_id = $1 AND g.status = 'Open' AND o.status = 'Active'`,
    [userId]
  );

  for (const ag of affectedRes.rows) {
    const gid = Number(ag.id);
    const mRes = await client.query(
      `SELECT COUNT(*)::int AS cnt
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = $1 AND u.is_blocked <> 1 AND u.is_deleted = 0`,
      [gid]
    );
    if (Number(mRes.rows[0]?.cnt ?? 0) === 0) {
      await client.query(
        "UPDATE app_groups SET status = 'Failed' WHERE id = $1 AND status = 'Open'",
        [gid]
      );
    } else {
      await syncAndCompleteGroup(client, gid, String(ag.hostel_name), String(ag.app_name));
    }
  }
}

export async function expireManualRequests(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastExpireCheckMs < 15000) {
    return;
  }
  lastExpireCheckMs = now;

  await ensureSchema();
  const quick = await getPool().query(
    "SELECT 1 FROM manual_requests WHERE status = 'Pending' AND expires_at <= NOW() LIMIT 1"
  );
  if (quick.rows.length === 0) {
    return;
  }

  await withTransaction(async (client) => {
    const expRes = await client.query(
      `SELECT mr.*, g.status AS group_status
       FROM manual_requests mr
       LEFT JOIN app_groups g ON g.id = mr.group_id
       WHERE mr.status = 'Pending' AND mr.expires_at <= NOW()
       FOR UPDATE OF mr`
    );

    for (const r of expRes.rows) {
      const gid = Number(r.group_id ?? 0);
      if (gid > 0 && r.group_status === 'Completed') {
        await client.query("UPDATE manual_requests SET status = 'Grouped' WHERE id = $1", [
          r.id,
        ]);
        continue;
      }
      if (r.order_id) {
        await client.query('DELETE FROM orders WHERE id = $1', [r.order_id]);
      }
      if (gid > 0) {
        const cRes = await client.query(
          "SELECT COUNT(*)::int AS cnt FROM orders WHERE group_id = $1 AND user_id = $2 AND status = 'Active'",
          [gid, r.user_id]
        );
        if (Number(cRes.rows[0]?.cnt ?? 0) === 0) {
          await client.query(
            'DELETE FROM group_members WHERE group_id = $1 AND user_id = $2',
            [gid, r.user_id]
          );
        }
        const mRes = await client.query(
          `SELECT COUNT(*)::int AS cnt
           FROM group_members gm
           JOIN users u ON u.id = gm.user_id
           WHERE gm.group_id = $1 AND u.is_blocked <> 1 AND u.is_deleted = 0`,
          [gid]
        );
        if (Number(mRes.rows[0]?.cnt ?? 0) === 0) {
          await client.query(
            "UPDATE app_groups SET status = 'Failed' WHERE id = $1 AND status = 'Open'",
            [gid]
          );
        } else {
          const tRes = await client.query(
            `SELECT COALESCE(MIN(gm.threshold_value), 0) AS target
             FROM group_members gm
             JOIN users u ON u.id = gm.user_id
             WHERE gm.group_id = $1 AND u.is_blocked <> 1 AND u.is_deleted = 0`,
            [gid]
          );
          const target = Number(tRes.rows[0]?.target ?? 0);
          await client.query('UPDATE app_groups SET target_threshold = $1 WHERE id = $2', [
            target,
            gid,
          ]);
        }
      }
      await client.query("UPDATE manual_requests SET status = 'Failed' WHERE id = $1", [
        r.id,
      ]);
    }
  });
}
