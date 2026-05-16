import { NextRequest, NextResponse } from 'next/server';
import { startGame } from '@/lib/server/rooms';

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const body = await req.json();
    const { hostId } = body;
    if (typeof hostId !== 'string')
      return NextResponse.json({ error: '잘못된 요청' }, { status: 400 });
    await startGame({ code, hostId });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
