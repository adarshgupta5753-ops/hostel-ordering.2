'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function ManualAutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    const id = setInterval(() => {
      const active = document.activeElement;
      const isEditing =
        active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
      const hasOpenJoin = document.querySelector('details.join-box[open]');
      if (!isEditing && !hasOpenJoin) {
        router.refresh();
      }
    }, 30000);
    return () => clearInterval(id);
  }, [router]);

  return null;
}
