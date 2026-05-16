import 'server-only';
import { getSupabaseService } from '@/lib/supabase/server';
import { generateRoomCode, isRoomCode } from '@/lib/room';
import { init, apply, viewFor, GameError, type GameState } from '@/lib/game/engine';
import type { PlayerView } from '@/lib/game/engine';
import type { Action } from '@/lib/game/engine';

const MAX_ATTEMPTS = 8;

export type RoomRow = {
  code: string;
  host_id: string;
  status: 'waiting' | 'playing' | 'finished';
  variant: '3p' | '4-5p';
  max_players: number;
};

export type PlayerRow = {
  id: string;
  room_code: string;
  nickname: string;
  seat: number;
  is_host: boolean;
};

export async function createRoom(args: {
  hostId: string;
  hostNickname: string;
  variant: '3p' | '4-5p';
}) {
  const svc = getSupabaseService();
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const code = generateRoomCode();
    const { error } = await svc.from('rooms').insert({
      code,
      host_id: args.hostId,
      status: 'waiting',
      variant: args.variant,
      max_players: args.variant === '3p' ? 3 : 5,
    });
    if (error) {
      if (error.code === '23505') continue; // unique violation, retry
      throw error;
    }
    const { error: pErr } = await svc.from('players').insert({
      id: args.hostId,
      room_code: code,
      nickname: args.hostNickname,
      seat: 0,
      is_host: true,
    });
    if (pErr) throw pErr;
    return code;
  }
  throw new Error('Failed to allocate unique room code');
}

export async function joinRoom(args: {
  code: string;
  playerId: string;
  nickname: string;
}) {
  if (!isRoomCode(args.code)) throw new Error('잘못된 방 코드');
  const svc = getSupabaseService();

  const { data: room, error: rErr } = await svc
    .from('rooms')
    .select('*')
    .eq('code', args.code)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!room) throw new Error('방을 찾을 수 없습니다');
  if (room.status !== 'waiting') throw new Error('이미 진행 중이거나 종료된 방입니다');

  // Already in this room?
  const { data: existing } = await svc
    .from('players')
    .select('*')
    .eq('room_code', args.code)
    .eq('id', args.playerId)
    .maybeSingle();
  if (existing) {
    // Update nickname if changed
    if (existing.nickname !== args.nickname) {
      await svc
        .from('players')
        .update({ nickname: args.nickname })
        .eq('id', args.playerId)
        .eq('room_code', args.code);
    }
    return { room, seat: existing.seat };
  }

  // Find next seat
  const { data: players, error: pErr } = await svc
    .from('players')
    .select('seat')
    .eq('room_code', args.code)
    .order('seat', { ascending: true });
  if (pErr) throw pErr;
  if (players.length >= room.max_players) throw new Error('방이 가득 찼습니다');
  const seat = players.length;
  const { error: insErr } = await svc.from('players').insert({
    id: args.playerId,
    room_code: args.code,
    nickname: args.nickname,
    seat,
    is_host: false,
  });
  if (insErr) throw insErr;
  return { room, seat };
}

export async function listRoomPlayers(code: string): Promise<PlayerRow[]> {
  const svc = getSupabaseService();
  const { data, error } = await svc
    .from('players')
    .select('*')
    .eq('room_code', code)
    .order('seat', { ascending: true });
  if (error) throw error;
  return (data ?? []) as PlayerRow[];
}

export async function getRoom(code: string): Promise<RoomRow | null> {
  const svc = getSupabaseService();
  const { data, error } = await svc.from('rooms').select('*').eq('code', code).maybeSingle();
  if (error) throw error;
  return (data ?? null) as RoomRow | null;
}

export async function startGame(args: { code: string; hostId: string }) {
  const svc = getSupabaseService();
  const room = await getRoom(args.code);
  if (!room) throw new Error('방을 찾을 수 없습니다');
  if (room.host_id !== args.hostId) throw new Error('호스트만 게임을 시작할 수 있습니다');
  if (room.status !== 'waiting') throw new Error('이미 시작된 게임입니다');
  const players = await listRoomPlayers(args.code);
  const need = room.variant === '3p' ? 3 : 4;
  const max = room.variant === '3p' ? 3 : 5;
  if (players.length < need) throw new Error(`최소 ${need}명이 필요합니다`);
  if (players.length > max) throw new Error(`최대 ${max}명까지 가능합니다`);

  const state = init({
    variant: room.variant,
    players: players.map((p) => ({ id: p.id, nickname: p.nickname })),
  });

  const { error: gErr } = await svc.from('game_state').upsert({
    room_code: args.code,
    state: state as unknown as object,
    version: 0,
    updated_at: new Date().toISOString(),
  });
  if (gErr) throw gErr;

  const { error: uErr } = await svc
    .from('rooms')
    .update({ status: 'playing', updated_at: new Date().toISOString() })
    .eq('code', args.code);
  if (uErr) throw uErr;
}

export async function loadState(code: string): Promise<{ state: GameState; version: number } | null> {
  const svc = getSupabaseService();
  const { data, error } = await svc
    .from('game_state')
    .select('state, version')
    .eq('room_code', code)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { state: data.state as unknown as GameState, version: data.version };
}

export async function getMaskedView(code: string, playerId: string): Promise<PlayerView | null> {
  const loaded = await loadState(code);
  if (!loaded) return null;
  return viewFor(loaded.state, playerId);
}

export async function applyAction(args: { code: string; playerId: string; action: Action }) {
  const svc = getSupabaseService();
  const loaded = await loadState(args.code);
  if (!loaded) throw new Error('진행 중인 게임이 아닙니다');
  // Verify the player is actually in this seat
  const seat = (args.action as { seat?: number }).seat;
  if (typeof seat !== 'number') throw new Error('잘못된 액션 형식');
  const expected = loaded.state.players[seat];
  if (!expected || expected.id !== args.playerId) {
    throw new Error('이 좌석의 액션을 보낼 수 없습니다');
  }

  let next: GameState;
  try {
    next = apply(loaded.state, args.action);
  } catch (e) {
    if (e instanceof GameError) throw new Error(e.message);
    throw e;
  }

  const newVersion = loaded.version + 1;
  const { error } = await svc
    .from('game_state')
    .update({
      state: next as unknown as object,
      version: newVersion,
      updated_at: new Date().toISOString(),
    })
    .eq('room_code', args.code)
    .eq('version', loaded.version);
  if (error) throw error;

  // Log action (fire-and-forget, but await so failures bubble up)
  await svc.from('actions_log').insert({
    room_code: args.code,
    seq: newVersion,
    player_id: args.playerId,
    action: args.action as unknown as object,
  });

  if (next.phase === 'FINISHED') {
    await svc.from('rooms').update({ status: 'finished' }).eq('code', args.code);
  }

  // Notify subscribers via Realtime broadcast
  const channel = svc.channel(`room:${args.code}`);
  await channel.send({
    type: 'broadcast',
    event: 'state-updated',
    payload: { version: newVersion },
  });
  await svc.removeChannel(channel);

  return { version: newVersion };
}
