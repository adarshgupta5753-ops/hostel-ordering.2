import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { requireStudent } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Place Order · Hostel Group Orders',
};

export default async function NewOrderPage() {
  const session = await requireStudent();

  return (
    <AppShell currentPage="new_order">
      <div className="card narrow" style={{ maxWidth: 720 }}>
        <h1>Place an Order</h1>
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
              Choose how you want to team up with hostel students for free
              delivery.
            </p>

            <div className="choice-grid">
              <Link className="choice" href="/automatic-order">
                <div className="badges">
                  <span className="badge badge-open">Fastest</span>
                </div>
                <b>Automatic Matching</b>
                <span>
                  The system automatically combines your order into an open
                  group for the same hostel and shopping app.
                </span>
                <span className="choice-cta">Continue with Automatic →</span>
              </Link>

              <Link className="choice" href="/manual-order">
                <div className="badges">
                  <span className="badge">Custom Choice</span>
                </div>
                <b>Manual Group Listing</b>
                <span>
                  Browse open student listings, create your own group, or join
                  an existing group with a wait timer.
                </span>
                <span className="choice-cta">Browse / Create Manual →</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
