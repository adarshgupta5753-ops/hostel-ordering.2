'use client';

import { useState } from 'react';
import Link from 'next/link';

export interface GroupCardItem {
  id: number;
  status: string;
  hostel_name: string;
  app_name: string;
  source_mode: string;
  member_count: number;
  total: number;
  target_threshold: number;
  is_member: boolean;
  pct: number;
  badgeClass: string;
}

export default function GroupGrid({
  groups,
  initialShow = 3,
  emptyText,
}: {
  groups: GroupCardItem[];
  initialShow?: number;
  emptyText: string;
}) {
  const [expanded, setExpanded] = useState(false);

  if (groups.length === 0) {
    return (
      <div className="card empty-state">
        <p>{emptyText}</p>
        <Link className="btn" href="/new-order">
          + Place Order
        </Link>
      </div>
    );
  }

  const remaining = groups.length - initialShow;

  return (
    <>
      <div className="grid">
        {groups.map((g, idx) => {
          const isHidden = !expanded && idx >= initialShow;
          return (
            <div
              key={g.id}
              className={`card card-hover${isHidden ? ' is-hidden' : ''}`}
            >
              <div>
                <div className="badges">
                  <span className={`badge ${g.badgeClass}`}>{g.status}</span>
                  <span className="badge">{g.hostel_name}</span>
                  <span className="badge">{g.app_name}</span>
                  <span className="badge badge-mode">{g.source_mode}</span>
                </div>
                <h3>Group-{g.id}</h3>
                <p className="muted">{g.member_count} member(s)</p>

                <div className="progress-wrap">
                  <div className="progress-meta">
                    <span>
                      <strong>₹{g.total.toFixed(2)}</strong> collected
                    </span>
                    <span>Target ₹{g.target_threshold.toFixed(2)}</span>
                  </div>
                  <div className="progress">
                    <div
                      className={`progress-bar ${
                        g.status === 'Completed' ? 'done' : ''
                      }`}
                      style={{ width: `${g.pct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="actions-row">
                {g.is_member ? (
                  <Link className="btn btn-sm" href={`/group?id=${g.id}`}>
                    View Group →
                  </Link>
                ) : g.status === 'Open' && g.source_mode === 'Manual' ? (
                  <Link className="btn btn-secondary btn-sm" href="/manual-order">
                    Join in Manual →
                  </Link>
                ) : g.status === 'Open' ? (
                  <Link
                    className="btn btn-secondary btn-sm"
                    href="/automatic-order"
                  >
                    Order in Automatic →
                  </Link>
                ) : (
                  <span className="muted">Members only</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {remaining > 0 ? (
        <div className="see-more-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm see-more-btn"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? 'Show Less' : `See More (${remaining} more)`}
          </button>
        </div>
      ) : null}
    </>
  );
}
