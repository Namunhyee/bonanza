import { NextRequest, NextResponse } from 'next/server';
import { applyAction } from '@/lib/server/rooms';

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const body = await req.json();
    const { playerId, action } = body;
    if (typeof playerId !== 'string' || !action || typeof action !== 'object')
      return NextResponse.json({ error: '잘못된 요청' }, { status: 400 });
    const result = await applyAction({ code, playerId, action });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
