'use client';

import { useState } from 'react';
import clsx from 'clsx';
import type { PlayerView, Proposal, Inquiry } from '@/lib/game/engine';
import type { BeanId } from '@/lib/game/beans';
import { ALL_BEAN_IDS, beanName } from '@/lib/game/beans';
import { acceptsCardDrag, readDrag, type DragPayload } from '@/lib/dnd';
import BeanCard from './BeanCard';
import BeanField from './BeanField';

type Props = {
  view: PlayerView;
  player: PlayerView['players'][number];
  selfSeat: number;
  isCurrentTurn: boolean;
  iAmCurrent: boolean;
  inTrade: boolean;
  onProposeTrade: (toSeat: number, give: BeanId[], want: BeanId[], giveSource: 'hand' | 'revealed' | 'mixed') => Promise<void>;
  onProposeToCurrent: (give: BeanId[], want: BeanId[]) => Promise<void>;
  onOfferGift: (toSeat: number, give: BeanId[], src: 'hand' | 'revealed' | 'mixed') => Promise<void>;
  onSetGive: (proposalId: string, cards: BeanId[], source: 'hand' | 'revealed' | 'mixed') => Promise<void>;
  onSetWant: (proposalId: string, cards: BeanId[]) => Promise<void>;
  onAccept: (proposalId: string, kind: 'TRADE' | 'GIFT') => Promise<void>;
  onUnaccept: (proposalId: string) => Promise<void>;
  onCancel: (proposalId: string) => Promise<void>;
  onDecline: (proposalId: string, kind: 'TRADE' | 'GIFT') => Promise<void>;
  onAskCount: (toSeat: number, bean: BeanId) => Promise<void>;
  onAnswerInquiry: (id: string, value: number) => Promise<void>;
};

export default function OpponentArea(p: Props) {
  const { view, player, selfSeat, isCurrentTurn, iAmCurrent, inTrade } = p;
  const otherSeat = player.seat;

  const canTradeWith = inTrade && (iAmCurrent || isCurrentTurn);

  // Find the most recent PENDING proposal between me and this opponent
  const activeProp = [...view.proposals]
    .reverse()
    .find(
      (pr) =>
        pr.status === 'PENDING' &&
        pr.kind === 'TRADE' &&
        ((pr.fromSeat === selfSeat && pr.toSeat === otherSeat) ||
          (pr.fromSeat === otherSeat && pr.toSeat === selfSeat)),
    );

  // Find pending gifts involving us with this opponent
  const giftIn = view.proposals.find(
    (pr) =>
      pr.status === 'PENDING' &&
      pr.kind === 'GIFT' &&
      pr.fromSeat === otherSeat &&
      pr.toSeat === selfSeat,
  );
  const giftOut = view.proposals.find(
    (pr) =>
      pr.status === 'PENDING' &&
      pr.kind === 'GIFT' &&
      pr.fromSeat === selfSeat &&
      pr.toSeat === otherSeat,
  );

  // ── Inquiries ─────────────────────────────────────────
  const myAsk = view.inquiries.filter(
    (q) => q.fromSeat === selfSeat && q.toSeat === otherSeat,
  );
  const theirAskToMe = view.inquiries.filter(
    (q) => q.fromSeat === otherSeat && q.toSeat === selfSeat && !q.answer,
  );

  // Latest answered count per bean
  const latestAnswerForBean = new Map<BeanId, number>();
  for (const q of myAsk) {
    if (q.answer && typeof q.answer.value === 'number') {
      latestAnswerForBean.set(q.bean, q.answer.value);
    }
  }

  // ── Trade composer behavior ───────────────────────────
  // My role in the active proposal: 'from' = I created it (my side is `give`); 'to' = opponent created (my side is `want`)
  const myRole: 'from' | 'to' | null = activeProp
    ? activeProp.fromSeat === selfSeat
      ? 'from'
      : 'to'
    : null;

  const myCards = activeProp
    ? myRole === 'from'
      ? activeProp.give
      : activeProp.want
    : [];
  const theirCards = activeProp
    ? myRole === 'from'
      ? activeProp.want
      : activeProp.give
    : [];

  const myAccepted = !!activeProp && activeProp.acceptedBy.includes(selfSeat);
  const theirAccepted = !!activeProp && activeProp.acceptedBy.includes(otherSeat);

  async function sendMyCards(cards: BeanId[], source: 'hand' | 'revealed' | 'mixed') {
    if (!activeProp) {
      // Create new proposal — needs at least one card.
      if (cards.length === 0) return;
      if (iAmCurrent) {
        await p.onProposeTrade(otherSeat, cards, [], source);
      } else {
        // Non-current proposing to current: forced source 'hand'
        await p.onProposeToCurrent(cards, []);
      }
      return;
    }
    if (myRole === 'from') {
      await p.onSetGive(activeProp.id, cards, source);
    } else {
      // toSeat side has no separate source field; cards just need to be in their pool.
      await p.onSetWant(activeProp.id, cards);
    }
  }

  function detectSource(cards: Array<{ from: 'hand' | 'revealed' }>): 'hand' | 'revealed' | 'mixed' {
    const h = cards.some((c) => c.from === 'hand');
    const r = cards.some((c) => c.from === 'revealed');
    if (h && r) return 'mixed';
    if (r) return 'revealed';
    return 'hand';
  }

  function acceptDrop(payload: DragPayload): boolean {
    if (payload.kind === 'hand') return true;
    if (payload.kind === 'revealed') return iAmCurrent;
    return false;
  }

  async function handleDropOnMySide(payload: DragPayload) {
    if (payload.kind !== 'hand' && payload.kind !== 'revealed') return;
    const sourceOfNew: 'hand' | 'revealed' = payload.kind === 'hand' ? 'hand' : 'revealed';
    // Reconstruct per-card source: we know existing card sources from current giveSource (mixed assumed)
    // For simplicity we cannot know which existing card came from where, so we just use 'mixed' if any revealed
    // is present in the new combined set; otherwise 'hand'.
    // Heuristic: use existing giveSource as basis for already-present cards.
    const newCards = [...myCards, payload.bean];
    let source: 'hand' | 'revealed' | 'mixed';
    if (!activeProp || myRole === 'from') {
      // Source applies only on `give` side.
      const existingSource = activeProp ? activeProp.giveSource : 'hand';
      if (sourceOfNew === 'revealed') {
        source = existingSource === 'hand' && myCards.length > 0 ? 'mixed' : 'revealed';
        if (existingSource === 'mixed') source = 'mixed';
      } else {
        // adding from hand
        source =
          existingSource === 'revealed' && myCards.length > 0
            ? 'mixed'
            : existingSource === 'mixed'
              ? 'mixed'
              : 'hand';
      }
    } else {
      // want side — non-current never has revealed, current does; we just send cards
      source = 'hand'; // ignored for SET_PROPOSAL_WANT
    }
    await sendMyCards(newCards, source);
  }

  async function removeMyCard(idx: number) {
    if (!activeProp) return;
    const newCards = myCards.slice();
    newCards.splice(idx, 1);
    if (myRole === 'from') {
      // Keep current giveSource (might be too broad but server re-validates)
      await p.onSetGive(activeProp.id, newCards, activeProp.giveSource);
    } else {
      await p.onSetWant(activeProp.id, newCards);
    }
  }

  async function giftFromMySide() {
    if (myCards.length === 0) return;
    // Issue OFFER_GIFT with current my cards; cancel the trade proposal first.
    if (activeProp) await p.onCancel(activeProp.id);
    // For gift, source: we use 'hand' for non-current; 'mixed' or 'hand' for current.
    const source: 'hand' | 'revealed' | 'mixed' = iAmCurrent ? (activeProp?.giveSource ?? 'hand') : 'hand';
    await p.onOfferGift(otherSeat, myCards, source);
  }

  // ── Render ─────────────────────────────────────────────
  return (
    <div
      className={clsx(
        'rounded-xl border-2 p-2 space-y-2 flex flex-col min-w-[300px] bg-white/85',
        isCurrentTurn ? 'border-amber-500' : 'border-stone-300',
      )}
    >
      {/* Header */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-1 flex-wrap">
          <span className="font-semibold text-sm">{player.nickname}</span>
          {isCurrentTurn && (
            <span className="text-[10px] bg-amber-500 text-white px-1.5 py-0.5 rounded">현재 차례</span>
          )}
        </div>
        <div className="text-xs text-stone-700 whitespace-nowrap">
          🪙{player.coins} · 🂠{player.handCount}
          {player.pendingPlantCount > 0 && (
            <span className="ml-1 text-amber-700">+{player.pendingPlantCount}대기</span>
          )}
        </div>
      </div>

      {/* Fields */}
      <div className="grid grid-cols-3 gap-1">
        {player.fields.map((f, i) => (
          <BeanField key={i} fieldIdx={i} bean={f.bean} count={f.count} />
        ))}
      </div>

      {/* Inquiry chips: BEAN_COUNT only */}
      <div className="border-t pt-1.5 space-y-1">
        <div className="text-[10px] text-stone-600">
          ❓ 콩 보유 개수 질의 (클릭)
        </div>
        <div className="flex flex-wrap gap-1">
          {ALL_BEAN_IDS.map((b) => {
            const answer = latestAnswerForBean.get(b);
            return (
              <button
                key={b}
                onClick={() => p.onAskCount(otherSeat, b)}
                className={clsx(
                  'text-[10px] border rounded px-1 py-0.5 leading-none hover:bg-stone-100',
                  answer !== undefined
                    ? 'bg-amber-50 border-amber-400'
                    : 'border-stone-300',
                )}
                title={beanName(b)}
              >
                {beanName(b)}
                {answer !== undefined && (
                  <span className="ml-1 text-amber-700 font-bold">{answer}장</span>
                )}
              </button>
            );
          })}
        </div>
        {theirAskToMe.length > 0 && (
          <div className="space-y-1">
            {theirAskToMe.map((q) => (
              <InquiryAnswerRow key={q.id} q={q} onAnswer={p.onAnswerInquiry} />
            ))}
          </div>
        )}
      </div>

      {/* Trade slot (live) */}
      {canTradeWith && (
        <div className="border-t pt-1.5 space-y-1.5 bg-amber-50/60 -mx-2 -mb-2 px-2 pb-2 rounded-b-xl">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-semibold text-amber-900">
              🛒 {player.nickname}와(과)의 거래 시장
            </div>
            {activeProp && (
              <button
                onClick={() => p.onCancel(activeProp.id)}
                className="text-[10px] text-red-600 hover:underline"
              >
                협상 취소
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <TradeSlot
              label="내가 제시"
              cards={myCards}
              onDrop={handleDropOnMySide}
              canAccept={acceptDrop}
              onRemove={removeMyCard}
              accented={myAccepted}
              accentText={myAccepted ? '✓ 수락함' : ''}
            />
            <TradeSlot
              label={`${player.nickname}이(가) 제시`}
              cards={theirCards}
              onDrop={() => {}}
              canAccept={() => false}
              onRemove={() => {}}
              accented={theirAccepted}
              accentText={theirAccepted ? '✓ 수락함' : ''}
              readOnly
            />
          </div>
          <div className="flex gap-1">
            {activeProp ? (
              <>
                <button
                  onClick={() =>
                    myAccepted ? p.onUnaccept(activeProp.id) : p.onAccept(activeProp.id, 'TRADE')
                  }
                  className={clsx(
                    'flex-1 text-[11px] px-2 py-1 rounded text-white',
                    myAccepted
                      ? 'bg-stone-500 hover:bg-stone-600'
                      : 'bg-emerald-600 hover:bg-emerald-700',
                  )}
                >
                  {myAccepted ? '수락 취소' : '내가 수락'}
                </button>
                <button
                  onClick={giftFromMySide}
                  disabled={myCards.length === 0}
                  className="text-[11px] bg-sky-500 hover:bg-sky-600 disabled:opacity-40 text-white px-2 py-1 rounded"
                >
                  기증으로
                </button>
              </>
            ) : (
              <div className="flex-1 text-[10px] text-stone-500 italic text-center">
                카드를 좌측 "내가 제시"에 드롭하면 협상이 시작됩니다
              </div>
            )}
          </div>
          {activeProp && (
            <div className="text-[10px] text-stone-600 text-center">
              양쪽이 모두 ✓ 수락하면 자동으로 거래 성사
            </div>
          )}
        </div>
      )}

      {/* Gift inbox */}
      {giftIn && (
        <div className="border-t pt-1.5">
          <div className="bg-sky-50 border border-sky-300 rounded p-1.5 text-[11px] space-y-1">
            <div>
              🎁 {player.nickname}이(가) 기증 제안:{' '}
              {giftIn.give.map(beanName).join(', ') || '없음'}
            </div>
            <div className="flex gap-1">
              <button
                onClick={() => p.onAccept(giftIn.id, 'GIFT')}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded"
              >
                기증 수락
              </button>
              <button
                onClick={() => p.onDecline(giftIn.id, 'GIFT')}
                className="bg-stone-400 hover:bg-stone-500 text-white px-2 py-0.5 rounded"
              >
                거절
              </button>
            </div>
          </div>
        </div>
      )}
      {giftOut && (
        <div className="border-t pt-1.5">
          <div className="bg-stone-50 border border-stone-300 rounded p-1.5 text-[11px] flex items-center gap-2">
            <span className="flex-1">
              📤 내 기증 대기 ({giftOut.give.map(beanName).join(', ') || '없음'})
            </span>
            <button
              onClick={() => p.onCancel(giftOut.id)}
              className="text-red-600 hover:underline"
            >
              취소
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TradeSlot({
  label,
  cards,
  onDrop,
  canAccept,
  onRemove,
  accented,
  accentText,
  readOnly,
}: {
  label: string;
  cards: BeanId[];
  onDrop: (p: DragPayload) => void;
  canAccept: (p: DragPayload) => boolean;
  onRemove: (i: number) => void;
  accented: boolean;
  accentText: string;
  readOnly?: boolean;
}) {
  const [hover, setHover] = useState(false);
  return (
    <div
      className={clsx(
        'rounded-md border-2 border-dashed p-1.5 min-h-[72px] transition',
        readOnly
          ? 'border-stone-300 bg-white/40'
          : hover
            ? 'border-emerald-500 bg-emerald-100/70'
            : accented
              ? 'border-emerald-500 bg-emerald-50/70'
              : 'border-amber-400 bg-amber-100/40',
      )}
      onDragOver={
        readOnly
          ? undefined
          : (e) => {
              if (!acceptsCardDrag(e)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (!hover) setHover(true);
            }
      }
      onDragLeave={readOnly ? undefined : () => setHover(false)}
      onDrop={
        readOnly
          ? undefined
          : (e) => {
              setHover(false);
              const payload = readDrag(e);
              if (!payload) return;
              e.preventDefault();
              if (!canAccept(payload)) return;
              onDrop(payload);
            }
      }
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] text-stone-700">{label}</span>
        {accentText && (
          <span className="text-[10px] text-emerald-700 font-semibold">{accentText}</span>
        )}
      </div>
      {cards.length === 0 ? (
        <div className="text-[10px] text-stone-400 italic">
          {readOnly ? '아직 제시한 카드 없음' : '여기에 드롭'}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1">
          {cards.map((b, i) => (
            <BeanCard
              key={i}
              bean={b}
              size="sm"
              onClick={readOnly ? undefined : () => onRemove(i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function InquiryAnswerRow({
  q,
  onAnswer,
}: {
  q: Inquiry;
  onAnswer: (id: string, val: number) => Promise<void>;
}) {
  const [n, setN] = useState(0);
  return (
    <div className="bg-rose-50 border border-rose-300 rounded p-1 text-[10px] flex items-center gap-1">
      <span className="flex-1">→ 내게: {beanName(q.bean)} 몇 장?</span>
      <input
        type="number"
        min={0}
        max={30}
        value={n}
        onChange={(e) => setN(parseInt(e.target.value || '0'))}
        className="border rounded w-12 px-1"
      />
      <button
        onClick={() => onAnswer(q.id, n)}
        className="bg-emerald-600 text-white px-1.5 py-0.5 rounded"
      >
        답변
      </button>
    </div>
  );
}
