'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { getNickname, getOrCreatePlayerId } from '@/lib/identity';
import { subscribeRoom, sendChat, trackPresence, type ChatMessage } from '@/lib/supabase/realtime';
import type { Action, PlayerView } from '@/lib/game/engine';
import type { BeanId } from '@/lib/game/beans';
import { beanName } from '@/lib/game/beans';
import { canHarvest as canHarvestRule } from '@/lib/game/rules';
import PhaseIndicator from '@/components/PhaseIndicator';
import PlayerBoard from '@/components/PlayerBoard';
import Hand from '@/components/Hand';
import BeanCard from '@/components/BeanCard';
import GameLog from '@/components/GameLog';
import ChatBox from '@/components/ChatBox';
import TradePanel from '@/components/TradePanel';
import InquiryPanel from '@/components/InquiryPanel';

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

  // Identity + join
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
    }).catch(() => {
      /* ignore — joinRoom may say "already started"; we still try to view */
    });
  }, [code]);

  // Fetch state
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

  // Realtime subscribe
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
    // Track presence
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

  return (
    <main className="min-h-screen p-4">
      <div className="max-w-7xl mx-auto space-y-4">
        <Header code={code} variant={data.room.variant} chatLink={`${typeof window !== 'undefined' ? window.location.origin : ''}/room/${code}`} />
        {error && (
          <div className="bg-red-50 border border-red-300 rounded px-3 py-2 text-red-700 text-sm">
            {error}
          </div>
        )}

        {inLobby ? (
          <Lobby
            data={data}
            isHost={isHost}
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
        ) : (
          <GameArea
            view={data.view!}
            playerId={playerId}
            callAction={callAction}
            chat={chat}
            onSendChat={sendChatMsg}
          />
        )}
      </div>
    </main>
  );
}

function Header({ code, variant, chatLink }: { code: string; variant: string; chatLink: string }) {
  return (
    <header className="flex items-center justify-between bg-white/80 border rounded-xl p-3">
      <div className="flex items-baseline gap-3">
        <h1 className="text-xl font-bold">🌱 보난자</h1>
        <span className="text-xs bg-amber-100 px-2 py-1 rounded">{variant === '3p' ? '3인 룰' : '4-5인 룰'}</span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm">방 코드:</span>
        <code className="bg-stone-100 px-2 py-1 rounded font-mono font-bold tracking-widest">{code}</code>
        <button
          className="text-xs bg-stone-200 hover:bg-stone-300 px-2 py-1 rounded"
          onClick={() => navigator.clipboard?.writeText(chatLink)}
        >
          링크 복사
        </button>
      </div>
    </header>
  );
}

function Lobby({
  data,
  isHost,
  onStart,
}: {
  data: StateResp;
  isHost: boolean;
  onStart: () => void;
}) {
  const need = data.room.variant === '3p' ? 3 : 4;
  const max = data.room.variant === '3p' ? 3 : 5;
  const canStart = isHost && data.players.length >= need && data.players.length <= max;
  return (
    <section className="bg-white/80 border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">대기실 ({data.players.length}/{max}명)</h2>
      <ul className="space-y-1">
        {data.players.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-sm">
            <span className="font-semibold">{p.seat + 1}.</span>
            <span>{p.nickname}</span>
            {p.is_host && <span className="text-xs bg-amber-200 px-1.5 py-0.5 rounded">호스트</span>}
          </li>
        ))}
        {Array.from({ length: max - data.players.length }).map((_, i) => (
          <li key={`empty-${i}`} className="text-stone-400 text-sm italic">
            (대기 중인 자리)
          </li>
        ))}
      </ul>
      <div className="text-xs text-stone-600">
        링크 또는 방 코드를 친구에게 공유하세요. {need}~{max}명이 모이면 호스트가 시작할 수 있습니다.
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

function GameArea({
  view,
  playerId,
  callAction,
  chat,
  onSendChat,
}: {
  view: PlayerView;
  playerId: string;
  callAction: (a: Action) => Promise<void>;
  chat: ChatMessage[];
  onSendChat: (t: string) => void;
}) {
  const selfSeat = view.selfSeat;
  const isMyTurn = view.turnSeat === selfSeat;
  const self = view.players.find((p) => p.seat === selfSeat)!;
  const others = view.players.filter((p) => p.seat !== selfSeat);

  // PLANT_1 helpers
  const [pendingPlantPick, setPendingPlantPick] = useState<number | null>(null);

  if (view.phase === 'FINISHED') {
    return <EndScreen view={view} />;
  }

  const phaseHint = describePhase(view, isMyTurn);

  function canHarvest(fieldIdx: number): boolean {
    return canHarvestRule({ fields: self.fields }, fieldIdx);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
      <div className="space-y-4">
        {/* Phase + announcements */}
        <section className="bg-white/80 border rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <PhaseIndicator phase={view.phase} isMyTurn={isMyTurn} />
            <div className="text-sm">
              덱 {view.deckSize}장 · 무덤 {view.discardSize}장 · 소진 {view.deckCyclesUsed}회
            </div>
          </div>
          <div className="text-sm text-stone-700">{phaseHint}</div>
          <PhaseActions view={view} isMyTurn={isMyTurn} self={self} callAction={callAction} />
        </section>

        {/* Revealed cards */}
        {view.revealed.length > 0 && (
          <section className="bg-white/80 border rounded-xl p-3 space-y-1">
            <h3 className="text-sm font-semibold">공개된 카드 (현재 플레이어 보관)</h3>
            <div className="flex gap-2">
              {view.revealed.map((c, i) => (
                <BeanCard key={i} bean={c} size="md" />
              ))}
            </div>
          </section>
        )}

        {/* Other players */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {others.map((p) => (
            <PlayerBoard
              key={p.seat}
              player={p}
              isCurrentTurn={p.seat === view.turnSeat}
              isSelf={false}
            />
          ))}
        </section>

        {/* Self board */}
        <section className="bg-emerald-50/80 border-2 border-emerald-300 rounded-xl p-3 space-y-3">
          <header className="flex items-center justify-between">
            <h3 className="font-semibold">
              내 보드 — {self.nickname} · 🪙 {self.coins}
            </h3>
            {view.variant === '4-5p' && !self.thirdFieldBought && (
              <button
                disabled={self.coins < 3}
                onClick={() => callAction({ type: 'BUY_THIRD_FIELD', seat: selfSeat })}
                className="text-xs bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white px-2 py-1 rounded"
              >
                3호 콩밭 구입 (3코인)
              </button>
            )}
          </header>
          <PlayerBoard
            player={self}
            isCurrentTurn={isMyTurn}
            isSelf={true}
            onHarvest={(idx) => callAction({ type: 'HARVEST', seat: selfSeat, fieldIdx: idx })}
            canHarvest={canHarvest}
          />

          {/* Pending plants (current player must plant before DRAW) */}
          {self.pendingPlant && self.pendingPlant.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded p-2 space-y-2">
              <div className="text-sm font-semibold">
                심어야 할 카드 ({self.pendingPlant.length}장) — 카드를 선택한 뒤 콩밭을 클릭
              </div>
              <div className="flex gap-2">
                {self.pendingPlant.map((c, i) => (
                  <BeanCard
                    key={i}
                    bean={c}
                    size="sm"
                    selected={pendingPlantPick === i}
                    onClick={() => setPendingPlantPick(i)}
                  />
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {self.fields.map((f, i) => (
                  <button
                    key={i}
                    disabled={pendingPlantPick === null}
                    onClick={() => {
                      if (pendingPlantPick === null) return;
                      callAction({
                        type: 'PLANT_PENDING',
                        seat: selfSeat,
                        cardIdx: pendingPlantPick,
                        fieldIdx: i,
                      });
                      setPendingPlantPick(null);
                    }}
                    className="border-2 border-dashed border-amber-400 rounded p-2 hover:bg-amber-100 disabled:opacity-40"
                  >
                    {i + 1}번 밭 {f.bean ? `(${beanName(f.bean)} × ${f.count})` : '(빈)'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Hand */}
          <div>
            <div className="text-sm font-semibold mb-1">손에 든 카드 ({self.hand?.length ?? 0}장, 순서 고정)</div>
            <Hand cards={self.hand ?? []} highlightFront={isMyTurn && view.phase === 'PLANT_1'} />
          </div>
        </section>

        {/* Trade + Inquiry (active during TRADE phase) */}
        {view.phase === 'TRADE' && (
          <>
            <TradePanel
              view={view}
              selfSeat={selfSeat}
              onPropose={async (toSeat, give, want, src) =>
                callAction({ type: 'PROPOSE_TRADE', seat: selfSeat, toSeat, give, want, giveSource: src })
              }
              onProposeToCurrent={async (give, want) =>
                callAction({ type: 'PROPOSE_TRADE_TO_CURRENT', seat: selfSeat, give, want })
              }
              onCounter={async (parentId, give, want) =>
                callAction({ type: 'COUNTER_TRADE', seat: selfSeat, parentId, give, want })
              }
              onAccept={async (id, kind) =>
                callAction(kind === 'GIFT' ? { type: 'ACCEPT_GIFT', seat: selfSeat, proposalId: id } : { type: 'ACCEPT_PROPOSAL', seat: selfSeat, proposalId: id })
              }
              onDecline={async (id, kind) =>
                callAction(kind === 'GIFT' ? { type: 'DECLINE_GIFT', seat: selfSeat, proposalId: id } : { type: 'DECLINE_PROPOSAL', seat: selfSeat, proposalId: id })
              }
              onOfferGift={async (toSeat, give, src) =>
                callAction({ type: 'OFFER_GIFT', seat: selfSeat, toSeat, give, giveSource: src })
              }
              onEndTrade={async () => callAction({ type: 'END_TRADE_PHASE', seat: selfSeat })}
            />
          </>
        )}

        <InquiryPanel
          view={view}
          selfSeat={selfSeat}
          onAsk={async (toSeat, kind, bean) =>
            callAction(kind === 'HAS_BEAN' ? { type: 'ASK_HAS_BEAN', seat: selfSeat, toSeat, bean } : { type: 'ASK_BEAN_COUNT', seat: selfSeat, toSeat, bean })
          }
          onAnswer={async (id, value) =>
            callAction({ type: 'ANSWER_INQUIRY', seat: selfSeat, inquiryId: id, value })
          }
        />
      </div>

      <aside className="space-y-3">
        <GameLog log={view.log} />
        <ChatBox messages={chat} onSend={onSendChat} selfId={playerId} />
      </aside>
    </div>
  );
}

function describePhase(view: PlayerView, isMyTurn: boolean): string {
  if (!isMyTurn) return `${view.players[view.turnSeat].nickname}의 차례입니다.`;
  switch (view.phase) {
    case 'PLANT_1':
      if (!view.plantedFrontThisTurn) return '손 맨 앞의 카드를 의무적으로 심어야 합니다. 콩밭을 선택하세요.';
      return '원하면 한 장 더 심거나, 다음 단계로 넘어가세요.';
    case 'REVEAL':
      return '덱에서 2장을 공개하세요.';
    case 'TRADE':
      return '거래/기증/질의를 진행하거나 거래 단계를 종료하세요.';
    case 'PLANT_PENDING':
      return '받은 카드를 모두 심어야 합니다.';
    case 'DRAW':
      return '카드 3장을 보충하세요.';
    default:
      return '';
  }
}

function PhaseActions({
  view,
  isMyTurn,
  self,
  callAction,
}: {
  view: PlayerView;
  isMyTurn: boolean;
  self: PlayerView['players'][number];
  callAction: (a: Action) => Promise<void>;
}) {
  if (!isMyTurn) return null;
  const selfSeat = view.selfSeat;
  const hand = self.hand ?? [];
  if (view.phase === 'PLANT_1') {
    if (!view.plantedFrontThisTurn) {
      // need to plant front card; offer field picker
      if (hand.length === 0) {
        return (
          <button
            onClick={() => callAction({ type: 'PLANT_HAND_FRONT', seat: selfSeat, fieldIdx: 0 })}
            className="bg-amber-500 hover:bg-amber-600 text-white text-sm px-3 py-1 rounded"
          >
            (손 비어 있음) 다음 단계
          </button>
        );
      }
      return (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="text-stone-700">맨 앞 ({beanName(hand[0])}) 심을 콩밭:</span>
          {self.fields.map((f, i) => (
            <button
              key={i}
              onClick={() => callAction({ type: 'PLANT_HAND_FRONT', seat: selfSeat, fieldIdx: i })}
              className="border rounded px-2 py-0.5 hover:bg-amber-100"
              disabled={f.bean !== null && f.count > 0 && f.bean !== hand[0]}
              title={f.bean ? `${beanName(f.bean)} × ${f.count}` : '빈 콩밭'}
            >
              {i + 1}번 밭
            </button>
          ))}
        </div>
      );
    }
    return (
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="text-stone-700">한 장 더 심을 콩밭 (선택):</span>
        {self.fields.map((f, i) => (
          <button
            key={i}
            onClick={() => callAction({ type: 'PLANT_HAND_SECOND', seat: selfSeat, fieldIdx: i })}
            className="border rounded px-2 py-0.5 hover:bg-amber-100"
            disabled={hand.length === 0 || (f.bean !== null && f.count > 0 && f.bean !== hand[0])}
          >
            {i + 1}번 밭
          </button>
        ))}
        <button
          onClick={() => callAction({ type: 'SKIP_SECOND_PLANT', seat: selfSeat })}
          className="border rounded px-2 py-0.5 bg-stone-200"
        >
          건너뛰기
        </button>
      </div>
    );
  }
  if (view.phase === 'REVEAL') {
    return (
      <button
        onClick={() => callAction({ type: 'REVEAL_TWO', seat: selfSeat })}
        className="bg-amber-500 hover:bg-amber-600 text-white text-sm px-3 py-1 rounded"
      >
        덱에서 2장 공개
      </button>
    );
  }
  if (view.phase === 'DRAW') {
    return (
      <button
        onClick={() => callAction({ type: 'DRAW_THREE', seat: selfSeat })}
        className="bg-amber-500 hover:bg-amber-600 text-white text-sm px-3 py-1 rounded"
      >
        카드 3장 뽑기 (턴 종료)
      </button>
    );
  }
  return null;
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
