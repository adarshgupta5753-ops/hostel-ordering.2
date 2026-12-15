import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function DELETE() {
  const store = await cookies();
  store.delete('hg_flash');
  return NextResponse.json({ ok: true });
}
