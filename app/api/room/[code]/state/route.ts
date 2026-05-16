import { NextRequest, NextResponse } from 'next/server';
import { getMaskedView, listRoomPlayers, getRoom } from '@/lib/server/rooms';

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const playerId = req.nextUrl.searchParams.get('playerId') ?? '';
  if (!playerId) return NextResponse.json({ error: 'playerId 필요' }, { status: 400 });
  try {
    const room = await getRoom(code);
    if (!room) return NextResponse.json({ error: '방 없음' }, { status: 404 });
    const players = await listRoomPlayers(code);
    const view = await getMaskedView(code, playerId);
    return NextResponse.json({ room, players, view });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
