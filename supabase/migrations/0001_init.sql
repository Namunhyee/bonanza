-- Bonanza Web schema
-- Run with: supabase db push  (or paste into Supabase SQL editor)

create extension if not exists pgcrypto;

-- ───────────── rooms ─────────────
create table if not exists public.rooms (
  code         text primary key,
  host_id      text not null,
  status       text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  variant      text not null default '3p'      check (variant in ('3p', '4-5p')),
  max_players  int  not null default 5,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ───────────── players ─────────────
create table if not exists public.players (
  id          text not null,
  room_code   text not null references public.rooms(code) on delete cascade,
  nickname    text not null,
  seat        int  not null,
  is_host     boolean not null default false,
  joined_at   timestamptz not null default now(),
  primary key (id, room_code),
  unique (room_code, seat)
);

create index if not exists players_by_room on public.players(room_code);

-- ───────────── game_state ─────────────
create table if not exists public.game_state (
  room_code   text primary key references public.rooms(code) on delete cascade,
  state       jsonb not null,
  version     bigint not null default 0,
  updated_at  timestamptz not null default now()
);

-- ───────────── actions_log ─────────────
create table if not exists public.actions_log (
  id         bigserial primary key,
  room_code  text not null references public.rooms(code) on delete cascade,
  seq        int  not null,
  player_id  text,
  action     jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists actions_log_by_room on public.actions_log(room_code, seq);

-- ───────────── GRANTS (when "Automatically expose new tables" is disabled) ─────────────
-- service_role bypasses RLS but still needs table-level GRANT to read/write via PostgREST.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on
  public.rooms, public.players, public.game_state, public.actions_log
  to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ───────────── RLS ─────────────
-- All reads/writes go through the server (service role). Clients should not directly
-- read game_state — they fetch a masked view from the API. We still enable RLS
-- so anonymous clients cannot directly query these tables.

alter table public.rooms       enable row level security;
alter table public.players     enable row level security;
alter table public.game_state  enable row level security;
alter table public.actions_log enable row level security;

-- Allow authenticated/anonymous users to read room metadata + their own player rows.
drop policy if exists "rooms_read_any" on public.rooms;
create policy "rooms_read_any" on public.rooms
  for select using (true);

drop policy if exists "players_read_in_room" on public.players;
create policy "players_read_in_room" on public.players
  for select using (true);

-- No public write policy: writes happen via the service role (server only).

-- ───────────── realtime publication ─────────────
-- Broadcast/Presence channels do not require publication.
-- If you'd like Postgres Changes too, uncomment:
-- alter publication supabase_realtime add table public.game_state, public.players, public.rooms;
