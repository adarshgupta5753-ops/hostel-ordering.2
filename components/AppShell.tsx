import Link from 'next/link';
import { getSession, readFlash } from '@/lib/auth';
import { ensureSchema, getPool } from '@/lib/db';
import AutoRefresh from './AutoRefresh';
import FlashNotice from './FlashNotice';
import LogoutLink from './LogoutLink';
import PopupModal, { PopupNotif } from './PopupModal';

interface AppShellProps {
  currentPage: string;
  adminTab?: string;
  children: React.ReactNode;
}

export default async function AppShell({
  currentPage,
  adminTab = 'logins',
  children,
}: AppShellProps) {
  const session = await getSession();
  const flash = await readFlash();

  let unread = 0;
  let popupNotifications: PopupNotif[] = [];
  let orderBlocked = false;
  let validSession = Boolean(session);

  if (session) {
    try {
      await ensureSchema();
      const pool = getPool();

      if (!session.isAdmin) {
        const [ps, s, uRes] = await Promise.all([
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
          pool.query(
            'SELECT is_blocked, is_deleted FROM users WHERE id = $1',
            [session.userId]
          ),
        ]);

        const u = uRes.rows[0];
        if (!u || u.is_deleted || Number(u.is_blocked) === 1) {
          validSession = false;
        } else {
          orderBlocked = Number(u.is_blocked ?? 0) === 2;
          popupNotifications = ps.rows.map((r: Record<string, any>) => ({
            id: Number(r.id),
            title: String(r.title),
            message: String(r.message),
            group_id: r.group_id ? Number(r.group_id) : null,
          }));

          if (popupNotifications.length > 0) {
            const ids = popupNotifications.map((p) => p.id);
            await pool.query(
              'UPDATE notifications SET popup_seen_at = NOW() WHERE id = ANY($1::int[]) AND user_id = $2',
              [ids, session.userId]
            );
          }

          unread = Number(s.rows[0]?.cnt ?? 0);
        }
      }
    } catch {
      // ignore if DB not ready on auth pages
    }
  }

  const isLoggedIn = validSession;
  const isAdmin = validSession && Boolean(session?.isAdmin);

  return (
    <>
      <header className="top">
        <Link className="brand" href={isAdmin ? '/admin' : '/'}>
          <span className="brand-mark">HG</span>
          <span>Hostel Group Orders</span>
        </Link>
        <nav>
          {isLoggedIn && isAdmin ? (
            <>
              <Link
                href="/admin?tab=logins"
                className={
                  currentPage === 'admin' && adminTab === 'logins' ? 'active' : ''
                }
              >
                Accounts
              </Link>
              <Link
                href="/admin?tab=history"
                className={
                  currentPage === 'admin' && adminTab === 'history' ? 'active' : ''
                }
              >
                Student History
              </Link>
              <Link
                href="/admin?tab=groups"
                className={
                  currentPage === 'admin' && adminTab === 'groups' ? 'active' : ''
                }
              >
                All Groups
              </Link>
              <Link
                href="/profile"
                className={currentPage === 'profile' ? 'active' : ''}
              >
                Profile
              </Link>
              <LogoutLink />
            </>
          ) : isLoggedIn ? (
            <>
              <Link
                href="/"
                className={currentPage === 'index' ? 'active' : ''}
              >
                Dashboard
              </Link>
              <Link
                href="/new-order"
                className={
                  ['new_order', 'automatic_order', 'manual_order'].includes(
                    currentPage
                  )
                    ? 'active'
                    : ''
                }
              >
                Place Order
              </Link>
              <Link
                href="/groups"
                className={
                  ['groups', 'group'].includes(currentPage) ? 'active' : ''
                }
              >
                Group History
              </Link>
              <Link
                href="/notifications"
                className={currentPage === 'notifications' ? 'active' : ''}
              >
                Notifications
                {unread > 0 ? <span className="nav-count">{unread}</span> : null}
              </Link>
              <Link
                href="/profile"
                className={currentPage === 'profile' ? 'active' : ''}
              >
                Profile
              </Link>
              <LogoutLink />
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={currentPage === 'login' ? 'active' : ''}
              >
                Login
              </Link>
              <Link
                href="/register"
                className={currentPage === 'register' ? 'active' : ''}
              >
                Register
              </Link>
            </>
          )}
        </nav>
      </header>
      <main className="container">
        {isLoggedIn && !isAdmin ? <AutoRefresh intervalMs={15000} /> : null}
        <FlashNotice flash={flash} />
        {orderBlocked ? (
          <div className="notice notice-error">
            Alert: Your account has been blocked from placing or joining orders
            by the admin. You can view your history, but cannot place new
            orders.
          </div>
        ) : null}
        <PopupModal
          items={popupNotifications}
          pollEnabled={isLoggedIn && !isAdmin}
        />
        {children}
      </main>
      <footer>Hostel Group Orders · Campus Group Delivery Coordinator</footer>
    </>
  );
}
