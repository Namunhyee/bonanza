import { NextRequest, NextResponse } from 'next/server';
import { createRoom } from '@/lib/server/rooms';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { hostId, hostNickname, variant } = body;
    if (typeof hostId !== 'string' || typeof hostNickname !== 'string')
      return NextResponse.json({ error: '잘못된 요청' }, { status: 400 });
    if (variant !== '3p' && variant !== '4-5p')
      return NextResponse.json({ error: 'variant 잘못됨' }, { status: 400 });
    const code = await createRoom({ hostId, hostNickname, variant });
    return NextResponse.json({ code });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
