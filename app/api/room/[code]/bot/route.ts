import { NextRequest, NextResponse } from 'next/server';
import { addBotToRoom, removeBotFromRoom } from '@/lib/server/rooms';

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const body = await req.json();
    const { hostId } = body;
    if (typeof hostId !== 'string') {
      return NextResponse.json({ error: '잘못된 요청' }, { status: 400 });
    }
    const result = await addBotToRoom({ code, hostId });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const body = await req.json();
    const { hostId, botId } = body;
    if (typeof hostId !== 'string' || typeof botId !== 'string') {
      return NextResponse.json({ error: '잘못된 요청' }, { status: 400 });
    }
    const result = await removeBotFromRoom({ code, hostId, botId });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
