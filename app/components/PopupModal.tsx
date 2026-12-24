'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export interface PopupNotif {
  id: number;
  title: string;
  message: string;
  group_id: number | null;
}

export default function PopupModal({
  items,
  pollEnabled = false,
}: {
  items: PopupNotif[];
  pollEnabled?: boolean;
}) {
  const [visibleItems, setVisibleItems] = useState<PopupNotif[]>(items);
  const router = useRouter();

  // Merge newly arrived server-passed items on navigation/refresh
  useEffect(() => {
    if (items.length === 0) return;
    setVisibleItems((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const fresh = items.filter((i) => !existingIds.has(i.id));
      return fresh.length > 0 ? [...prev, ...fresh] : prev;
    });
  }, [items]);

  // Poll every 5s so group-complete popups appear immediately on ANY page
  useEffect(() => {
    if (!pollEnabled) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/notifications/popup', {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: PopupNotif[] };
        const incoming = data.items ?? [];
        if (incoming.length > 0) {
          setVisibleItems((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const fresh = incoming.filter((i) => !existingIds.has(i.id));
            return fresh.length > 0 ? [...prev, ...fresh] : prev;
          });
          router.refresh();
        }
      } catch {
        // ignore transient network errors
      }
    }, 5000);
    return () => clearInterval(id);
  }, [pollEnabled, router]);

  if (visibleItems.length === 0) return null;

  return (
    <div className="popup-backdrop" id="newGroupPopup">
      <div className="popup-card">
        <h2>New Notification</h2>
        {visibleItems.map((pn) => (
          <div className="popup-item" key={pn.id}>
            <p>
              <b>{pn.title}</b>
            </p>
            <p className="muted">{pn.message}</p>
            {pn.group_id ? (
              <Link
                className="btn btn-sm"
                href={`/group?id=${pn.group_id}`}
                onClick={() => setVisibleItems([])}
              >
                View Group-{pn.group_id}
              </Link>
            ) : null}
          </div>
        ))}
        <button
          type="button"
          className="btn-block"
          onClick={() => {
            setVisibleItems([]);
            router.refresh();
          }}
        >
          OK, Understood
        </button>
      </div>
    </div>
  );
}
