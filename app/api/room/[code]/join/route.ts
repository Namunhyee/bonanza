import { NextRequest, NextResponse } from 'next/server';
import { joinRoom } from '@/lib/server/rooms';

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const body = await req.json();
    const { playerId, nickname } = body;
    if (typeof playerId !== 'string' || typeof nickname !== 'string')
      return NextResponse.json({ error: '잘못된 요청' }, { status: 400 });
    const result = await joinRoom({ code, playerId, nickname });
    return NextResponse.json({ ok: true, seat: result.seat, room: result.room });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
