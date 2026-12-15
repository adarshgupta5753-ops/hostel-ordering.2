import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppShell from '@/components/AppShell';
import ManualAutoRefresh from '@/components/ManualAutoRefresh';
import { requireStudent, setFlash } from '@/lib/auth';
import { getPool, withTransaction } from '@/lib/db';
import {
  expireManualRequests,
  formatDateTime,
  formatMoney,
  progressPct,
  syncAndCompleteGroup,
} from '@/lib/domain';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Manual Order · Hostel Group Orders',
};

async function createManualGroupAction(formData: FormData) {
  'use server';
  const session = await requireStudent();
  if (session.blockLevel === 2) {
    await setFlash(
      'Your account is blocked by the admin. You cannot place or join orders.',
      'error'
    );
    redirect('/manual-order');
  }
  await expireManualRequests();

  const hostel = String(formData.get('hostel_name') ?? '');
  const app = String(formData.get('app_name') ?? '');
  const threshold = Number(formData.get('threshold') ?? 0);
  const price = Number(formData.get('price') ?? 0);
  const note = String(formData.get('note') ?? '').trim();
  const hours = parseInt(String(formData.get('patience_hours') ?? '0'), 10) || 0;
  const minutes = parseInt(String(formData.get('patience_minutes') ?? '0'), 10) || 0;
  const totalMinutes = hours * 60 + minutes;
  const uid = session.userId;

  if (
    !['Tagore', 'VS'].includes(hostel) ||
    !['Blinkit', 'Zepto'].includes(app) ||
    threshold <= 0 ||
    price <= 0 ||
    totalMinutes < 1 ||
    totalMinutes > 10080 ||
    hours < 0 ||
    minutes < 0 ||
    minutes > 59
  ) {
    await setFlash(
      'Please enter valid details. Wait time must be between 1 minute and 7 days.',
      'error'
    );
    redirect('/manual-order');
  }

  let gid = 0;
  let completed = false;

  try {
    await withTransaction(async (client) => {
      const insG = await client.query(
        `INSERT INTO app_groups (hostel_name, app_name, source_mode, target_threshold, status)
         VALUES ($1, $2, 'Manual', $3, 'Open')
         RETURNING id`,
        [hostel, app, threshold]
      );
      gid = Number(insG.rows[0].id);

      await client.query(
        'INSERT INTO group_members (group_id, user_id, threshold_value) VALUES ($1, $2, $3)',
        [gid, uid, threshold]
      );

      const insO = await client.query(
        `INSERT INTO orders (user_id, item_name, quantity, price, note, status, app_name, group_id)
         VALUES ($1, '', 1, $2, $3, 'Active', $4, $5)
         RETURNING id`,
        [uid, price, note, app, gid]
      );
      const oid = Number(insO.rows[0].id);

      await client.query(
        `INSERT INTO manual_requests
         (user_id, hostel_name, app_name, threshold_value, purchase_amount, note, patience_minutes, expires_at, status, group_id, order_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + ($8 || ' minutes')::interval, 'Pending', $9, $10)`,
        [uid, hostel, app, threshold, price, note, totalMinutes, totalMinutes, gid, oid]
      );

      // Merge any open Automatic groups for the same hostel & app into this Manual group.
      const autoGroupsRes = await client.query(
        `SELECT id FROM app_groups
         WHERE hostel_name = $1 AND app_name = $2 AND source_mode = 'Automatic' AND status = 'Open' AND is_deleted = 0 AND id <> $3
         FOR UPDATE`,
        [hostel, app, gid]
      );

      for (const ag of autoGroupsRes.rows) {
        const oldGid = Number(ag.id);
        const oldMembers = await client.query(
          'SELECT user_id, threshold_value FROM group_members WHERE group_id = $1',
          [oldGid]
        );
        for (const om of oldMembers.rows) {
          await client.query(
            `INSERT INTO group_members (group_id, user_id, threshold_value)
             VALUES ($1, $2, $3)
             ON CONFLICT (group_id, user_id)
             DO UPDATE SET threshold_value = LEAST(group_members.threshold_value, EXCLUDED.threshold_value)`,
            [gid, om.user_id, om.threshold_value]
          );
        }
        await client.query(
          "UPDATE orders SET group_id = $1 WHERE group_id = $2 AND status = 'Active'",
          [gid, oldGid]
        );
        await client.query(
          "UPDATE manual_requests SET group_id = $1 WHERE group_id = $2 AND status = 'Pending'",
          [gid, oldGid]
        );
        await client.query('DELETE FROM group_members WHERE group_id = $1', [
          oldGid,
        ]);
        await client.query('DELETE FROM app_groups WHERE id = $1', [oldGid]);
      }

      const result = await syncAndCompleteGroup(client, gid, hostel, app);
      completed = result.completed;
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    await setFlash(`Error: ${message}`, 'error');
    redirect('/manual-order');
  }

  if (completed) {
    await setFlash(
      `Group-${gid} is complete! Your order reached the target threshold.`
    );
    redirect(`/group?id=${gid}`);
  } else {
    await setFlash(
      `Your listing has been added to Group-${gid}. Other students can now join this group.`
    );
    redirect('/manual-order');
  }
}

async function joinManualGroupAction(formData: FormData) {
  'use server';
  const session = await requireStudent();
  if (session.blockLevel === 2) {
    await setFlash(
      'Your account is blocked by the admin. You cannot place or join orders.',
      'error'
    );
    redirect('/manual-order');
  }
  await expireManualRequests();

  const gid = parseInt(String(formData.get('group_id') ?? '0'), 10) || 0;
  const uid = session.userId;
  const threshold = Number(formData.get('threshold') ?? 0);
  const price = Number(formData.get('price') ?? 0);
  const note = String(formData.get('note') ?? '').trim();
  const hours = parseInt(String(formData.get('patience_hours') ?? '0'), 10) || 0;
  const minutes = parseInt(String(formData.get('patience_minutes') ?? '0'), 10) || 0;
  const totalMinutes = hours * 60 + minutes;

  if (
    gid <= 0 ||
    threshold <= 0 ||
    price <= 0 ||
    hours < 0 ||
    minutes < 0 ||
    minutes > 59 ||
    totalMinutes < 1 ||
    totalMinutes > 10080
  ) {
    await setFlash(
      'Please enter valid details. Wait time must be between 1 minute and 7 days.',
      'error'
    );
    redirect('/manual-order');
  }

  let result = { target: 0, total: 0, completed: false };

  try {
    await withTransaction(async (client) => {
      const gRes = await client.query(
        `SELECT * FROM app_groups
         WHERE id = $1 AND source_mode = 'Manual' AND status = 'Open' AND is_deleted = 0
         FOR UPDATE`,
        [gid]
      );
      const group = gRes.rows[0];
      if (!group) {
        throw new Error('This manual group is no longer available.');
      }

      const memChk = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM group_members WHERE group_id = $1 AND user_id = $2',
        [gid, uid]
      );
      if (Number(memChk.rows[0]?.cnt ?? 0) > 0) {
        throw new Error('You are already a member of this group.');
      }

      const hostel = String(group.hostel_name);
      const app = String(group.app_name);

      await client.query(
        'INSERT INTO group_members (group_id, user_id, threshold_value) VALUES ($1, $2, $3)',
        [gid, uid, threshold]
      );

      const insO = await client.query(
        `INSERT INTO orders (user_id, item_name, quantity, price, note, status, app_name, group_id)
         VALUES ($1, '', 1, $2, $3, 'Active', $4, $5)
         RETURNING id`,
        [uid, price, note, app, gid]
      );
      const oid = Number(insO.rows[0].id);

      await client.query(
        `INSERT INTO manual_requests
         (user_id, hostel_name, app_name, threshold_value, purchase_amount, note, patience_minutes, expires_at, status, group_id, order_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + ($8 || ' minutes')::interval, 'Pending', $9, $10)`,
        [uid, hostel, app, threshold, price, note, totalMinutes, totalMinutes, gid, oid]
      );

      result = await syncAndCompleteGroup(client, gid, hostel, app);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error joining group';
    await setFlash(message, 'error');
    redirect('/manual-order');
  }

  if (result.completed) {
    await setFlash(`Group-${gid} is complete! All members have been notified.`);
  } else {
    await setFlash(
      `Successfully joined Group-${gid}. Combined amount: ₹${formatMoney(result.total)} / ₹${formatMoney(result.target)}`
    );
  }
  redirect(`/group?id=${gid}`);
}

export default async function ManualOrderPage() {
  const session = await requireStudent();
  await expireManualRequests();

  const pool = getPool();
  const openRes = await pool.query(
    `SELECT g.*,
        (SELECT COUNT(*)::int
         FROM group_members gm
         JOIN users u2 ON u2.id = gm.user_id
         WHERE gm.group_id = g.id AND u2.is_blocked <> 1 AND u2.is_deleted = 0) AS members,
        (SELECT COALESCE(SUM(o.price), 0)
         FROM orders o
         JOIN users u2 ON u2.id = o.user_id
         WHERE o.group_id = g.id AND o.status = 'Active' AND u2.is_blocked <> 1 AND u2.is_deleted = 0) AS total
     FROM app_groups g
     WHERE g.source_mode = 'Manual'
       AND g.status = 'Open'
       AND g.is_deleted = 0
       AND EXISTS (
         SELECT 1 FROM group_members gm3
         JOIN users u3 ON u3.id = gm3.user_id
         WHERE gm3.group_id = g.id AND u3.is_blocked <> 1 AND u3.is_deleted = 0
       )
     ORDER BY g.id DESC`
  );

  const openGroupIds = openRes.rows.map((g: Record<string, any>) => Number(g.id));
  const membersByGroup = new Map<number, Record<string, any>[]>();
  if (openGroupIds.length > 0) {
    const allMembersRes = await pool.query(
      `SELECT gm.group_id, u.id AS user_id, u.name, u.roll_no, u.room_no, gm.threshold_value,
              COALESCE(SUM(o.price), 0) AS purchase,
              (SELECT MAX(mr.expires_at)
               FROM manual_requests mr
               WHERE mr.group_id = gm.group_id
                 AND mr.user_id = gm.user_id
                 AND mr.status = 'Pending') AS expires_at
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       LEFT JOIN orders o
         ON o.group_id = gm.group_id AND o.user_id = gm.user_id AND o.status = 'Active'
       WHERE gm.group_id = ANY($1::int[]) AND u.is_blocked <> 1 AND u.is_deleted = 0
       GROUP BY gm.group_id, gm.user_id, gm.threshold_value, u.id, u.name, u.roll_no, u.room_no`,
      [openGroupIds]
    );
    for (const m of allMembersRes.rows as Record<string, any>[]) {
      const gid = Number(m.group_id);
      const list = membersByGroup.get(gid) ?? [];
      list.push(m);
      membersByGroup.set(gid, list);
    }
  }

  const openGroups: Record<string, any>[] = openRes.rows.map(
    (g: Record<string, any>) => {
      const membersList = membersByGroup.get(Number(g.id)) ?? [];
      const isMember = membersList.some(
        (m: Record<string, any>) => Number(m.user_id) === session.userId
      );
      return {
        ...g,
        membersList,
        isMember,
      };
    }
  );

  return (
    <AppShell currentPage="manual_order">
      <ManualAutoRefresh />
      <div className="card narrow">
        <div className="badges">
          <span className="badge">Manual Mode</span>
        </div>
        <h1>Create Manual Listing</h1>
        {session.blockLevel === 2 ? (
          <div className="empty-state">
            <p>
              Your account is blocked by the admin. You cannot create or join
              manual listings.
            </p>
            <Link className="btn btn-secondary" href="/">
              Back to Dashboard
            </Link>
          </div>
        ) : (
          <>
            <p className="subtitle">
              Create your own group and set a wait timer. Other students can join
              your group from the list below.
            </p>

            <form action={createManualGroupAction}>
          <div className="two">
            <div>
              <label>Hostel</label>
              <select name="hostel_name" required defaultValue="">
                <option value="">Select hostel</option>
                <option>Tagore</option>
                <option>VS</option>
              </select>
            </div>
            <div>
              <label>Shopping App</label>
              <select name="app_name" required defaultValue="">
                <option value="">Select app</option>
                <option>Blinkit</option>
                <option>Zepto</option>
              </select>
            </div>
          </div>

          <div className="two">
            <div>
              <label>Threshold for Free Delivery of Your Respective App (₹)</label>
              <input
                type="number"
                name="threshold"
                min="1"
                step="0.01"
                placeholder="e.g. 199"
                required
              />
            </div>
            <div>
              <label>Purchase Amount (₹)</label>
              <input
                type="number"
                name="price"
                min="0.01"
                step="0.01"
                placeholder="e.g. 120"
                required
              />
            </div>
          </div>

          <label>Listing Wait Time</label>
          <div className="two">
            <div>
              <small>Hours (0–168)</small>
              <input
                type="number"
                name="patience_hours"
                min="0"
                max="168"
                defaultValue="0"
                required
              />
            </div>
            <div>
              <small>Minutes (0–59)</small>
              <input
                type="number"
                name="patience_minutes"
                min="0"
                max="59"
                defaultValue="30"
                required
              />
            </div>
          </div>

          <label>Note (optional)</label>
          <textarea
            name="note"
            placeholder="Item details or coordination notes for group members"
          />

            <div className="actions-row">
              <Link
                className="btn btn-secondary"
                href="/new-order"
                style={{ marginTop: 16 }}
              >
                ← Back
              </Link>
              <button type="submit">Create My Group</button>
            </div>
          </form>
          </>
        )}
      </div>

      <div className="rowhead">
        <h2>Available Manual Groups</h2>
        <span className="muted">
          {openGroups.length} open group{openGroups.length === 1 ? '' : 's'}
        </span>
      </div>

      {openGroups.map((g) => {
        const total = Number(g.total ?? 0);
        const target = Number(g.target_threshold ?? 0);
        const pct = progressPct(total, target);
        const membersCount = Number(g.members ?? 0);

        return (
          <div className="card" key={g.id}>
            <div className="rowhead" style={{ margin: '0 0 8px' }}>
              <h3 style={{ margin: 0 }}>Group-{g.id}</h3>
              <div className="badges" style={{ margin: 0 }}>
                <span className="badge badge-open">Open</span>
                <span className="badge">{g.hostel_name}</span>
                <span className="badge">{g.app_name}</span>
              </div>
            </div>

            <div className="progress-wrap">
              <div className="progress-meta">
                <span>
                  <strong>₹{formatMoney(total)}</strong> collected ·{' '}
                  {membersCount} student{membersCount === 1 ? '' : 's'}
                </span>
                <span>Target ₹{formatMoney(target)}</span>
              </div>
              <div className="progress">
                <div className="progress-bar" style={{ width: `${pct}%` }} />
              </div>
            </div>

            <div className="tablewrap">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Roll No.</th>
                    <th>Room</th>
                    <th>Threshold</th>
                    <th>Purchase</th>
                    <th>Expires</th>
                  </tr>
                </thead>
                <tbody>
                  {g.membersList.map((m: Record<string, any>) => (
                    <tr key={m.user_id}>
                      <td data-label="Name">{m.name}</td>
                      <td data-label="Roll No.">{m.roll_no}</td>
                      <td data-label="Room">{m.room_no}</td>
                      <td data-label="Threshold" className="num">
                        ₹{formatMoney(m.threshold_value)}
                      </td>
                      <td data-label="Purchase" className="num">
                        ₹{formatMoney(m.purchase)}
                      </td>
                      <td data-label="Expires" className="num">
                        {m.expires_at ? formatDateTime(m.expires_at) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {session.blockLevel === 2 ? (
              <div className="actions-row">
                <span className="muted">
                  Order placement is disabled because your account is blocked.
                </span>
              </div>
            ) : !g.isMember ? (
              <details className="join-box">
                <summary>+ Join Group-{g.id}</summary>
                <form action={joinManualGroupAction} style={{ marginTop: 10 }}>
                  <input type="hidden" name="group_id" value={g.id} />
                  <div className="two">
                    <div>
                      <label>Threshold for Free Delivery of Your Respective App (₹)</label>
                      <input
                        type="number"
                        name="threshold"
                        min="1"
                        step="0.01"
                        required
                      />
                    </div>
                    <div>
                      <label>Purchase Amount (₹)</label>
                      <input
                        type="number"
                        name="price"
                        min="0.01"
                        step="0.01"
                        required
                      />
                    </div>
                  </div>

                  <label>How long should your listing remain active?</label>
                  <div className="two">
                    <div>
                      <small>Hours (0–168)</small>
                      <input
                        type="number"
                        name="patience_hours"
                        min="0"
                        max="168"
                        defaultValue="0"
                        required
                      />
                    </div>
                    <div>
                      <small>Minutes (0–59)</small>
                      <input
                        type="number"
                        name="patience_minutes"
                        min="0"
                        max="59"
                        defaultValue="30"
                        required
                      />
                    </div>
                  </div>

                  <label>Note (optional)</label>
                  <textarea
                    name="note"
                    placeholder="Optional coordination note"
                  />

                  <button type="submit">Join This Group</button>
                </form>
              </details>
            ) : (
              <div className="actions-row">
                <span className="muted">
                  You are already a member of this group.
                </span>
                <Link className="btn btn-sm" href={`/group?id=${g.id}`}>
                  View Group →
                </Link>
              </div>
            )}
          </div>
        );
      })}

      {openGroups.length === 0 ? (
        <div className="card empty-state">
          <p>
            No open manual groups are available right now. Create your own group
            using the form above.
          </p>
        </div>
      ) : null}
    </AppShell>
  );
}
