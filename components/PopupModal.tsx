'use client';

import { useState } from 'react';
import Link from 'next/link';

export interface PopupNotif {
  id: number;
  title: string;
  message: string;
  group_id: number | null;
}

export default function PopupModal({ items }: { items: PopupNotif[] }) {
  const [open, setOpen] = useState(items.length > 0);

  if (!open || items.length === 0) return null;

  return (
    <div className="popup-backdrop" id="newGroupPopup">
      <div className="popup-card">
        <h2>New Notification</h2>
        {items.map((pn) => (
          <div className="popup-item" key={pn.id}>
            <p>
              <b>{pn.title}</b>
            </p>
            <p className="muted">{pn.message}</p>
            {pn.group_id ? (
              <Link className="btn btn-sm" href={`/group?id=${pn.group_id}`}>
                View Group-{pn.group_id}
              </Link>
            ) : null}
          </div>
        ))}
        <button
          type="button"
          className="btn-block"
          onClick={() => setOpen(false)}
        >
          OK, Understood
        </button>
      </div>
    </div>
  );
}
