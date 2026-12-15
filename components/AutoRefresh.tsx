'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AutoRefresh({
  intervalMs = 15000,
}: {
  intervalMs?: number;
}) {
  const router = useRouter();

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const active = document.activeElement;
      const isEditing =
        active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
      const hasOpenJoin = document.querySelector('details.join-box[open]');
      const hasOpenPopup = document.querySelector('.popup-backdrop');
      if (!isEditing && !hasOpenJoin && !hasOpenPopup) {
        router.refresh();
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);

  return null;
}
