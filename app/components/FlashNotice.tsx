'use client';

import { useEffect } from 'react';
import type { FlashData } from '@/lib/auth';

export default function FlashNotice({ flash }: { flash: FlashData | null }) {
  useEffect(() => {
    if (flash) {
      fetch('/api/flash', { method: 'DELETE' }).catch(() => {});
    }
  }, [flash]);

  if (!flash) return null;

  const cls =
    flash.type === 'error'
      ? 'notice notice-error'
      : flash.type === 'warn'
        ? 'notice notice-warn'
        : 'notice';

  return <div className={cls}>{flash.msg}</div>;
}
