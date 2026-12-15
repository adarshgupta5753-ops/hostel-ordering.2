import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { ensureSchema, getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session || session.isAdmin) {
    return NextResponse.json({ items: [], unread: 0 });
  }

  try {
    await ensureSchema();
    const pool = getPool();

    const [ps, s] = await Promise.all([
      pool.query(
        `SELECT n.id, n.title, n.message, n.group_id
         FROM notifications n
         LEFT JOIN app_groups g ON g.id = n.group_id
         WHERE n.user_id = $1 AND n.popup_seen_at IS NULL AND (g.id IS NULL OR g.is_deleted = 0)
         ORDER BY n.created_at`,
        [session.userId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt
         FROM notifications n
         LEFT JOIN app_groups g ON g.id = n.group_id
         WHERE n.user_id = $1 AND n.is_read = 0 AND (g.id IS NULL OR g.is_deleted = 0)`,
        [session.userId]
      ),
    ]);

    const items = ps.rows.map((r: Record<string, any>) => ({
      id: Number(r.id),
      title: String(r.title),
      message: String(r.message),
      group_id: r.group_id ? Number(r.group_id) : null,
    }));

    if (items.length > 0) {
      const ids = items.map((p) => p.id);
      await pool.query(
        'UPDATE notifications SET popup_seen_at = NOW() WHERE id = ANY($1::int[]) AND user_id = $2',
        [ids, session.userId]
      );
    }

    return NextResponse.json({
      items,
      unread: Number(s.rows[0]?.cnt ?? 0),
    });
  } catch {
    return NextResponse.json({ items: [], unread: 0 });
  }
}
