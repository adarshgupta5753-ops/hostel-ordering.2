import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { requireStudent, setFlash } from '@/lib/auth';
import { withTransaction } from '@/lib/db';
import {
  expireManualRequests,
  formatMoney,
  syncAndCompleteGroup,
} from '@/lib/domain';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Automatic Order · Hostel Group Orders',
};

async function submitAutomaticOrder(formData: FormData) {
  'use server';
  const session = await requireStudent();
  if (session.blockLevel === 2) {
    await setFlash(
      'Your account is blocked by the admin. You cannot place or join orders.',
      'error'
    );
    redirect('/automatic-order');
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
    redirect('/automatic-order');
  }

  let gid = 0;
  let result = { target: 0, total: 0, completed: false };

  try {
    await withTransaction(async (client) => {
      const gRes = await client.query(
        `SELECT * FROM app_groups
         WHERE hostel_name = $1 AND app_name = $2 AND status = 'Open' AND is_deleted = 0
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [hostel, app]
      );

      if (gRes.rows.length === 0) {
        const insG = await client.query(
          `INSERT INTO app_groups (hostel_name, app_name, source_mode, target_threshold, status)
           VALUES ($1, $2, 'Automatic', $3, 'Open')
           RETURNING id`,
          [hostel, app, threshold]
        );
        gid = Number(insG.rows[0].id);
      } else {
        gid = Number(gRes.rows[0].id);
      }

      await client.query(
        `INSERT INTO group_members (group_id, user_id, threshold_value)
         VALUES ($1, $2, $3)
         ON CONFLICT (group_id, user_id)
         DO UPDATE SET threshold_value = LEAST(group_members.threshold_value, EXCLUDED.threshold_value)`,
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

      const mrRes = await client.query(
        `SELECT * FROM manual_requests
         WHERE hostel_name = $1 AND app_name = $2 AND status = 'Pending' AND group_id IS NULL AND expires_at > NOW()
         ORDER BY id
         FOR UPDATE`,
        [hostel, app]
      );

      for (const r of mrRes.rows) {
        await client.query(
          `INSERT INTO group_members (group_id, user_id, threshold_value)
           VALUES ($1, $2, $3)
           ON CONFLICT (group_id, user_id)
           DO UPDATE SET threshold_value = LEAST(group_members.threshold_value, EXCLUDED.threshold_value)`,
          [gid, r.user_id, r.threshold_value]
        );

        let rOid: number;
        if (!r.order_id) {
          const insRO = await client.query(
            `INSERT INTO orders (user_id, item_name, quantity, price, note, status, app_name, group_id)
             VALUES ($1, '', 1, $2, $3, 'Active', $4, $5)
             RETURNING id`,
            [r.user_id, r.purchase_amount, r.note, r.app_name, gid]
          );
          rOid = Number(insRO.rows[0].id);
        } else {
          rOid = Number(r.order_id);
        }

        await client.query(
          `UPDATE manual_requests SET group_id = $1, order_id = $2, status = 'Grouped' WHERE id = $3`,
          [gid, rOid, r.id]
        );
      }

      result = await syncAndCompleteGroup(client, gid, hostel, app);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    await setFlash(`Error: ${message}`, 'error');
    redirect('/automatic-order');
  }

  if (result.completed) {
    await setFlash(`Group-${gid} is complete! All members have been notified.`);
  } else {
    await setFlash(
      `Order added successfully. Group-${gid}: ₹${formatMoney(result.total)} / ₹${formatMoney(result.target)}`
    );
  }
  redirect(`/group?id=${gid}`);
}

export default async function AutomaticOrderPage() {
  const session = await requireStudent();
  await expireManualRequests();

  return (
    <AppShell currentPage="automatic_order">
      <div className="card narrow">
        <div className="badges">
          <span className="badge badge-open">Automatic Matching</span>
        </div>
        <h1>Automatic Order</h1>
        {session.blockLevel === 2 ? (
          <div className="empty-state">
            <p>
              Your account is blocked by the admin. You cannot place or join
              orders.
            </p>
            <Link className="btn btn-secondary" href="/">
              Back to Dashboard
            </Link>
          </div>
        ) : (
          <>
            <p className="subtitle">
              Your order will automatically be combined into an open group for
              the same hostel and app.
            </p>

            <form action={submitAutomaticOrder}>
              <label>Hostel</label>
              <select name="hostel_name" required defaultValue="">
                <option value="">Select hostel</option>
                <option>Tagore</option>
                <option>VS</option>
              </select>

              <label>Shopping App Name</label>
              <select name="app_name" required defaultValue="">
                <option value="">Select app</option>
                <option>Blinkit</option>
                <option>Zepto</option>
              </select>

              <div className="two">
                <div>
                  <label>
                    Threshold for Free Delivery of Your Respective App (₹)
                  </label>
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
                placeholder="Item details or contact instructions for group members"
              />

              <div className="actions-row">
                <Link
                  className="btn btn-secondary"
                  href="/new-order"
                  style={{ marginTop: 16 }}
                >
                  ← Back
                </Link>
                <button type="submit">Submit Order</button>
              </div>
            </form>
          </>
        )}
      </div>
    </AppShell>
  );
}
