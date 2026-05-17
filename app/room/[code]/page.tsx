'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { getNickname, getOrCreatePlayerId } from '@/lib/identity';
import { subscribeRoom, sendChat, trackPresence, type ChatMessage } from '@/lib/supabase/realtime';
import type { Action, PlayerView } from '@/lib/game/engine';
import PhaseIndicator from '@/components/PhaseIndicator';
import CombinedFeed from '@/components/CombinedFeed';
import OpponentArea from '@/components/OpponentArea';
import MyArea from '@/components/MyArea';

type StateResp = {
  room: { code: string; host_id: string; status: string; variant: '3p' | '4-5p'; max_players: number };
  players: Array<{ id: string; nickname: string; seat: number; is_host: boolean }>;
  view: PlayerView | null;
};

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = params.code.toUpperCase();
  const [playerId, setPlayerId] = useState('');
  const [nickname, setNickname] = useState('');
  const [data, setData] = useState<StateResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const channelRef = useRef<{ cleanup: () => void; sendChat: (m: ChatMessage) => Promise<void> } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = getOrCreatePlayerId();
    const nick = getNickname();
    setPlayerId(id);
    setNickname(nick);
    if (!nick) {
      window.location.href = '/';
      return;
    }
    fetch(`/api/room/${code}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: id, nickname: nick }),
    }).catch(() => {});
  }, [code]);

  async function refresh() {
    if (!playerId) return;
    const r = await fetch(`/api/room/${code}/state?playerId=${encodeURIComponent(playerId)}`);
    const json = await r.json();
    if (!r.ok) {
      setError(json.error ?? '오류');
      return;
    }
    setData(json);
  }
  useEffect(() => {
    if (playerId) refresh();
  }, [playerId]);

  useEffect(() => {
    if (!playerId || !nickname) return;
    const sub = subscribeRoom(
      code,
      () => {
        void refresh();
      },
      (msg) => {
        setChat((arr) => [...arr.slice(-99), msg]);
      },
    );
    void trackPresence(sub.channel, { playerId, nickname });
    channelRef.current = {
      cleanup: sub.cleanup,
      sendChat: (m) => sendChat(sub.channel, m),
    };
    return () => sub.cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, playerId, nickname]);

  async function callAction(action: Action) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/room/${code}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, action }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? '오류');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function sendChatMsg(text: string) {
    if (!channelRef.current) return;
    const m: ChatMessage = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId,
      nickname,
      text,
      at: Date.now(),
    };
    setChat((arr) => [...arr.slice(-99), m]);
    void channelRef.current.sendChat(m);
  }

  if (!data) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <div className="text-stone-600">불러오는 중…</div>
      </main>
    );
  }

  const isHost = data.room.host_id === playerId;
  const inLobby = data.room.status === 'waiting' || !data.view;

  if (inLobby) {
    return (
      <main className="min-h-screen p-4">
        <div className="max-w-3xl mx-auto space-y-4">
          <Header code={code} variant={data.room.variant} />
          {error && <ErrorBanner msg={error} />}
          <Lobby
            data={data}
            isHost={isHost}
            code={code}
            playerId={playerId}
            onError={setError}
            onRefresh={refresh}
            onStart={async () => {
              setBusy(true);
              setError(null);
              try {
                const r = await fetch(`/api/room/${code}/start`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ hostId: playerId }),
                });
                const j = await r.json();
                if (!r.ok) throw new Error(j.error ?? '오류');
                await refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
      </main>
    );
  }

  const view = data.view!;
  if (view.phase === 'FINISHED') {
    return (
      <main className="min-h-screen p-4">
        <div className="max-w-3xl mx-auto space-y-4">
          <Header code={code} variant={data.room.variant} />
          {error && <ErrorBanner msg={error} />}
          <EndScreen view={view} />
        </div>
      </main>
    );
  }

  const selfSeat = view.selfSeat;
  const isMyTurn = view.turnSeat === selfSeat;
  const self = view.players.find((p) => p.seat === selfSeat)!;
  const others = view.players.filter((p) => p.seat !== selfSeat);

  return (
    <main className="h-screen flex flex-col bg-stone-50">
      {/* Top header bar */}
      <Header code={code} variant={data.room.variant} compact />
      {error && (
        <div className="px-3 py-1">
          <ErrorBanner msg={error} />
        </div>
      )}

      {/* Phase indicator strip */}
      <div className="px-3 py-1.5 border-b bg-white/80 flex items-center gap-3 flex-wrap text-xs">
        <PhaseIndicator phase={view.phase} isMyTurn={isMyTurn} />
        <span className="text-stone-600">
          덱 {view.deckSize}장 · 무덤 {view.discardSize}장 · 소진 {view.deckCyclesUsed}회
        </span>
        <span className="ml-auto text-stone-700">
          현재 차례: <b>{view.players[view.turnSeat].nickname}</b>
        </span>
      </div>

      {/* Middle row: opponents (scrollable horizontally) + combined feed (right) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-2 p-2 overflow-hidden">
        <div className="overflow-x-auto overflow-y-auto min-h-0">
          <div className="flex gap-2 items-stretch h-full">
            {others.map((p) => (
              <div key={p.seat} className="flex-1 min-w-[280px]">
                <OpponentArea
                  view={view}
                  player={p}
                  selfSeat={selfSeat}
                  isCurrentTurn={p.seat === view.turnSeat}
                  iAmCurrent={isMyTurn}
                  inTrade={view.phase === 'TRADE'}
                  onProposeTrade={async (toSeat, give, want, src) =>
                    callAction({ type: 'PROPOSE_TRADE', seat: selfSeat, toSeat, give, want, giveSource: src })
                  }
                  onProposeToCurrent={async (give, want) =>
                    callAction({ type: 'PROPOSE_TRADE_TO_CURRENT', seat: selfSeat, give, want })
                  }
                  onOfferGift={async (toSeat, give, src) =>
                    callAction({ type: 'OFFER_GIFT', seat: selfSeat, toSeat, give, giveSource: src })
                  }
                  onSetGive={async (proposalId, cards, source) =>
                    callAction({ type: 'SET_PROPOSAL_GIVE', seat: selfSeat, proposalId, cards, source })
                  }
                  onSetWant={async (proposalId, cards) =>
                    callAction({ type: 'SET_PROPOSAL_WANT', seat: selfSeat, proposalId, cards })
                  }
                  onAccept={async (id, kind) =>
                    callAction(
                      kind === 'GIFT'
                        ? { type: 'ACCEPT_GIFT', seat: selfSeat, proposalId: id }
                        : { type: 'ACCEPT_PROPOSAL', seat: selfSeat, proposalId: id },
                    )
                  }
                  onUnaccept={async (id) =>
                    callAction({ type: 'UNACCEPT_PROPOSAL', seat: selfSeat, proposalId: id })
                  }
                  onCancel={async (id) =>
                    callAction({ type: 'CANCEL_PROPOSAL', seat: selfSeat, proposalId: id })
                  }
                  onDecline={async (id, kind) =>
                    callAction(
                      kind === 'GIFT'
                        ? { type: 'DECLINE_GIFT', seat: selfSeat, proposalId: id }
                        : { type: 'DECLINE_PROPOSAL', seat: selfSeat, proposalId: id },
                    )
                  }
                  onAskCount={async (toSeat, bean) =>
                    callAction({ type: 'ASK_BEAN_COUNT', seat: selfSeat, toSeat, bean })
                  }
                  onAnswerInquiry={async (id, value) =>
                    callAction({ type: 'ANSWER_INQUIRY', seat: selfSeat, inquiryId: id, value })
                  }
                />
              </div>
            ))}
          </div>
        </div>
        <div className="min-h-0">
          <CombinedFeed log={view.log} chat={chat} selfId={playerId} onSend={sendChatMsg} />
        </div>
      </div>

      {/* My area pinned at bottom */}
      <div className="shrink-0 max-h-[42vh] overflow-y-auto">
        <MyArea view={view} self={self} isMyTurn={isMyTurn} callAction={callAction} />
      </div>
    </main>
  );
}

function Header({ code, variant, compact }: { code: string; variant: string; compact?: boolean }) {
  return (
    <header
      className={`flex items-center justify-between bg-white border-b px-3 ${
        compact ? 'py-1.5' : 'py-2 rounded-xl'
      }`}
    >
      <div className="flex items-baseline gap-2">
        <h1 className="text-lg font-bold">🌱 보난자</h1>
        <span className="text-[10px] bg-amber-100 px-1.5 py-0.5 rounded">
          {variant === '3p' ? '3인 룰' : '4-5인 룰'}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs text-stone-600">방 코드</span>
        <code className="bg-stone-100 px-1.5 py-0.5 rounded font-mono font-bold tracking-widest text-sm">
          {code}
        </code>
        <button
          className="text-[11px] bg-stone-200 hover:bg-stone-300 px-2 py-0.5 rounded"
          onClick={() =>
            navigator.clipboard?.writeText(`${window.location.origin}/room/${code}`)
          }
        >
          링크 복사
        </button>
      </div>
    </header>
  );
}

function ErrorBanner({ msg }: { msg: string }) {
  return (
    <div className="bg-red-50 border border-red-300 rounded px-3 py-1.5 text-red-700 text-xs">
      {msg}
    </div>
  );
}

function Lobby({
  data,
  isHost,
  code,
  playerId,
  onError,
  onRefresh,
  onStart,
}: {
  data: StateResp;
  isHost: boolean;
  code: string;
  playerId: string;
  onError: (msg: string | null) => void;
  onRefresh: () => Promise<void>;
  onStart: () => void;
}) {
  const need = data.room.variant === '3p' ? 3 : 4;
  const max = data.room.variant === '3p' ? 3 : 5;
  const canStart = isHost && data.players.length >= need && data.players.length <= max;
  const canAddBot = isHost && data.players.length < max;
  const isBot = (id: string) => id.startsWith('bot_');

  async function addBot() {
    onError(null);
    try {
      const r = await fetch(`/api/room/${code}/bot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostId: playerId }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? '오류');
      await onRefresh();
    } catch (e) {
      onError((e as Error).message);
    }
  }
  async function removeBot(botId: string) {
    onError(null);
    try {
      const r = await fetch(`/api/room/${code}/bot`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostId: playerId, botId }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? '오류');
      await onRefresh();
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <section className="bg-white/80 border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">대기실 ({data.players.length}/{max}명)</h2>
      <ul className="space-y-1">
        {data.players.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-sm">
            <span className="font-semibold">{p.seat + 1}.</span>
            <span>{p.nickname}</span>
            {p.is_host && <span className="text-xs bg-amber-200 px-1.5 py-0.5 rounded">호스트</span>}
            {isBot(p.id) && <span className="text-xs bg-emerald-200 px-1.5 py-0.5 rounded">봇</span>}
            {isHost && isBot(p.id) && (
              <button
                onClick={() => removeBot(p.id)}
                className="ml-auto text-xs bg-stone-200 hover:bg-stone-300 px-2 py-0.5 rounded"
              >
                제거
              </button>
            )}
          </li>
        ))}
        {Array.from({ length: max - data.players.length }).map((_, i) => (
          <li key={`empty-${i}`} className="flex items-center gap-2 text-stone-400 text-sm italic">
            <span>(대기 중인 자리)</span>
            {i === 0 && canAddBot && (
              <button
                onClick={addBot}
                className="ml-auto not-italic text-emerald-700 bg-emerald-100 hover:bg-emerald-200 text-xs px-2 py-0.5 rounded"
              >
                + 봇 추가
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="text-xs text-stone-600">
        링크 또는 방 코드를 친구에게 공유하세요. {need}~{max}명이 모이면 호스트가 시작할 수 있습니다.
        {isHost && ' 빈 자리는 봇으로 채울 수 있습니다.'}
      </div>
      {isHost ? (
        <button
          disabled={!canStart}
          onClick={onStart}
          className="bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-semibold rounded-lg px-4 py-2"
        >
          게임 시작
        </button>
      ) : (
        <div className="text-sm text-stone-600">호스트가 시작하기를 기다리는 중…</div>
      )}
    </section>
  );
}

function EndScreen({ view }: { view: PlayerView }) {
  const sorted = [...view.players].sort((a, b) => b.coins - a.coins || b.handCount - a.handCount);
  return (
    <section className="bg-white border rounded-xl p-6 space-y-3">
      <h2 className="text-2xl font-bold">🏆 게임 종료</h2>
      <ol className="space-y-1">
        {sorted.map((p, i) => (
          <li key={p.seat} className="flex items-center gap-3 text-lg">
            <span className="font-bold w-8">{i + 1}위</span>
            <span className="flex-1">{p.nickname}</span>
            <span className="text-amber-600 font-semibold">🪙 {p.coins}</span>
            <span className="text-stone-500 text-sm">손 {p.handCount}장</span>
          </li>
        ))}
      </ol>
      <a href="/" className="inline-block text-emerald-700 underline">홈으로</a>
    </section>
  );
}
