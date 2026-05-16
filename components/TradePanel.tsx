'use client';

import { useState } from 'react';
import type { PlayerView, Proposal } from '@/lib/game/engine';
import type { BeanId } from '@/lib/game/beans';
import { beanName } from '@/lib/game/beans';
import BeanCard from './BeanCard';

type Props = {
  view: PlayerView;
  selfSeat: number;
  onPropose: (toSeat: number, give: BeanId[], want: BeanId[], giveSource: 'hand' | 'revealed' | 'mixed') => Promise<void>;
  onProposeToCurrent: (give: BeanId[], want: BeanId[]) => Promise<void>;
  onCounter: (proposalId: string, give: BeanId[], want: BeanId[]) => Promise<void>;
  onAccept: (proposalId: string, kind: 'TRADE' | 'GIFT') => Promise<void>;
  onDecline: (proposalId: string, kind: 'TRADE' | 'GIFT') => Promise<void>;
  onOfferGift: (toSeat: number, give: BeanId[], source: 'hand' | 'revealed' | 'mixed') => Promise<void>;
  onEndTrade: () => Promise<void>;
};

function fmtCards(cards: BeanId[]) {
  if (cards.length === 0) return '없음';
  const counts = new Map<BeanId, number>();
  for (const c of cards) counts.set(c, (counts.get(c) ?? 0) + 1);
  return Array.from(counts.entries())
    .map(([b, n]) => `${beanName(b)} × ${n}`)
    .join(', ');
}

export default function TradePanel(p: Props) {
  const { view, selfSeat } = p;
  const isCurrent = view.turnSeat === selfSeat;
  const self = view.players.find((x) => x.seat === selfSeat);
  if (!self || !self.hand) return null;

  // Selection of cards
  const [give, setGive] = useState<Array<{ bean: BeanId; from: 'hand' | 'revealed'; idx: number }>>([]);
  const [want, setWant] = useState<BeanId[]>([]);
  const [toSeat, setToSeat] = useState<number>(view.turnSeat === selfSeat ? (selfSeat + 1) % view.players.length : view.turnSeat);

  function toggleGiveHand(i: number) {
    const exists = give.findIndex((g) => g.from === 'hand' && g.idx === i);
    if (exists >= 0) setGive(give.filter((_, x) => x !== exists));
    else setGive([...give, { bean: self!.hand![i], from: 'hand', idx: i }]);
  }
  function toggleGiveRevealed(i: number) {
    if (!isCurrent) return;
    const exists = give.findIndex((g) => g.from === 'revealed' && g.idx === i);
    if (exists >= 0) setGive(give.filter((_, x) => x !== exists));
    else setGive([...give, { bean: view.revealed[i], from: 'revealed', idx: i }]);
  }
  function toggleWant(bean: BeanId) {
    const i = want.indexOf(bean);
    if (i >= 0) setWant(want.filter((_, x) => x !== i));
    else setWant([...want, bean]);
  }

  function giveSource(): 'hand' | 'revealed' | 'mixed' {
    const hasHand = give.some((g) => g.from === 'hand');
    const hasRev = give.some((g) => g.from === 'revealed');
    if (hasHand && hasRev) return 'mixed';
    if (hasRev) return 'revealed';
    return 'hand';
  }

  async function submitTrade() {
    if (give.length === 0) return alert('주려는 카드를 선택하세요');
    const giveBeans = give.map((g) => g.bean);
    if (isCurrent) {
      await p.onPropose(toSeat, giveBeans, want, giveSource());
    } else {
      await p.onProposeToCurrent(giveBeans, want);
    }
    setGive([]);
    setWant([]);
  }

  async function submitGift() {
    if (give.length === 0) return alert('기증할 카드를 선택하세요');
    const giveBeans = give.map((g) => g.bean);
    const target = isCurrent ? toSeat : view.turnSeat;
    await p.onOfferGift(target, giveBeans, giveSource());
    setGive([]);
    setWant([]);
  }

  const activeProposals = view.proposals.filter((x) => x.status === 'PENDING');
  const myInbox = activeProposals.filter((x) => x.toSeat === selfSeat);
  const myOutbox = activeProposals.filter((x) => x.fromSeat === selfSeat);

  // Possible "want" candidates: from a single bean palette so user can ask for any bean type.
  // (We don't restrict UI to what the counterparty has; server validates.)
  const beanPalette: BeanId[] = ['coffee', 'wax', 'blue', 'chili', 'stink', 'green', 'soy', 'blackeyed', 'red', 'garden', 'cocoa'];

  return (
    <div className="space-y-3 bg-white/70 border rounded-lg p-3">
      <header className="font-semibold flex items-center gap-2">
        💬 거래
        {isCurrent ? (
          <span className="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded">현재 플레이어</span>
        ) : (
          <span className="text-xs bg-stone-100 text-stone-600 px-2 py-0.5 rounded">선 제안 가능</span>
        )}
      </header>

      {/* Compose */}
      <div className="space-y-2">
        <div className="text-xs text-stone-700">
          상대 선택:{' '}
          <select
            className="border rounded px-1 py-0.5 text-xs"
            value={isCurrent ? toSeat : view.turnSeat}
            disabled={!isCurrent}
            onChange={(e) => setToSeat(parseInt(e.target.value))}
          >
            {view.players
              .filter((x) => x.seat !== selfSeat)
              .map((x) => (
                <option key={x.seat} value={x.seat}>
                  {x.nickname} (좌석 {x.seat + 1})
                </option>
              ))}
          </select>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium">내가 줄 카드 (손에서 선택):</div>
          <div className="flex flex-wrap gap-1">
            {self.hand.map((c, i) => (
              <BeanCard
                key={`h${i}`}
                bean={c}
                size="sm"
                selected={give.some((g) => g.from === 'hand' && g.idx === i)}
                onClick={() => toggleGiveHand(i)}
              />
            ))}
          </div>
          {isCurrent && view.revealed.length > 0 && (
            <>
              <div className="text-xs font-medium pt-1">또는 공개 카드에서:</div>
              <div className="flex flex-wrap gap-1">
                {view.revealed.map((c, i) => (
                  <BeanCard
                    key={`r${i}`}
                    bean={c}
                    size="sm"
                    selected={give.some((g) => g.from === 'revealed' && g.idx === i)}
                    onClick={() => toggleGiveRevealed(i)}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium">상대에게 요구할 카드:</div>
          <div className="flex flex-wrap gap-1">
            {beanPalette.map((b) => {
              const count = want.filter((x) => x === b).length;
              return (
                <button
                  key={b}
                  onClick={() => toggleWant(b)}
                  className="text-[10px] border rounded px-1 py-0.5 hover:bg-stone-100"
                >
                  {beanName(b)}
                  {count > 0 && <span className="ml-1 text-amber-700 font-bold">× {count}</span>}
                </button>
              );
            })}
            {want.length > 0 && (
              <button
                onClick={() => setWant([])}
                className="text-[10px] border rounded px-1 py-0.5 text-red-600"
              >
                초기화
              </button>
            )}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            onClick={submitTrade}
            className="bg-amber-500 hover:bg-amber-600 text-white text-sm px-3 py-1 rounded"
          >
            {isCurrent ? '거래 제안' : '선 제안'}
          </button>
          <button
            onClick={submitGift}
            className="bg-sky-500 hover:bg-sky-600 text-white text-sm px-3 py-1 rounded"
          >
            기증 제안
          </button>
          {isCurrent && (
            <button
              onClick={p.onEndTrade}
              className="ml-auto bg-stone-700 hover:bg-stone-900 text-white text-sm px-3 py-1 rounded"
            >
              거래 단계 종료
            </button>
          )}
        </div>
      </div>

      {/* Inbox */}
      {myInbox.length > 0 && (
        <div className="space-y-1 border-t pt-2">
          <div className="text-xs font-semibold">📥 받은 제안</div>
          {myInbox.map((pr) => (
            <ProposalRow
              key={pr.id}
              p={pr}
              view={view}
              onAccept={() => p.onAccept(pr.id, pr.kind)}
              onDecline={() => p.onDecline(pr.id, pr.kind)}
              onCounter={async (give, want) => p.onCounter(pr.id, give, want)}
              selfHand={self.hand!}
            />
          ))}
        </div>
      )}

      {/* Outbox */}
      {myOutbox.length > 0 && (
        <div className="space-y-1 border-t pt-2">
          <div className="text-xs font-semibold">📤 보낸 제안</div>
          {myOutbox.map((pr) => (
            <div key={pr.id} className="text-xs">
              → {view.players[pr.toSeat].nickname}: {pr.kind === 'GIFT' ? '기증' : '거래'} (
              {fmtCards(pr.give)}
              {pr.kind === 'TRADE' && <> ↔ {fmtCards(pr.want)}</>}) {pr.depth > 0 && <span className="text-stone-500">(역제안 깊이 {pr.depth})</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ProposalRow({
  p,
  view,
  onAccept,
  onDecline,
  onCounter,
  selfHand,
}: {
  p: Proposal;
  view: PlayerView;
  onAccept: () => Promise<void>;
  onDecline: () => Promise<void>;
  onCounter: (give: BeanId[], want: BeanId[]) => Promise<void>;
  selfHand: BeanId[];
}) {
  const [showCounter, setShowCounter] = useState(false);
  const [cGive, setCGive] = useState<number[]>([]);
  const [cWant, setCWant] = useState<BeanId[]>([]);
  const beanPalette: BeanId[] = ['coffee', 'wax', 'blue', 'chili', 'stink', 'green', 'soy', 'blackeyed', 'red', 'garden', 'cocoa'];

  return (
    <div className="bg-amber-50 border border-amber-200 rounded p-2 text-xs space-y-1">
      <div>
        {view.players[p.fromSeat].nickname} → 나: {p.kind === 'GIFT' ? '기증' : '거래'} (
        {fmtCards(p.give)}
        {p.kind === 'TRADE' && <> ↔ {fmtCards(p.want)}</>})
      </div>
      <div className="flex gap-2">
        <button onClick={onAccept} className="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded">
          수락
        </button>
        <button onClick={onDecline} className="bg-stone-400 hover:bg-stone-500 text-white px-2 py-0.5 rounded">
          거절
        </button>
        {p.kind === 'TRADE' && (
          <button onClick={() => setShowCounter((v) => !v)} className="bg-sky-500 hover:bg-sky-600 text-white px-2 py-0.5 rounded">
            역제안
          </button>
        )}
      </div>
      {showCounter && (
        <div className="space-y-1 border-t border-amber-300 pt-1">
          <div>내가 줄 카드 (손):</div>
          <div className="flex flex-wrap gap-1">
            {selfHand.map((c, i) => (
              <BeanCard
                key={i}
                bean={c}
                size="sm"
                selected={cGive.includes(i)}
                onClick={() => setCGive((arr) => (arr.includes(i) ? arr.filter((x) => x !== i) : [...arr, i]))}
              />
            ))}
          </div>
          <div>요구할 카드:</div>
          <div className="flex flex-wrap gap-1">
            {beanPalette.map((b) => {
              const cnt = cWant.filter((x) => x === b).length;
              return (
                <button
                  key={b}
                  onClick={() => setCWant((arr) => [...arr, b])}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCWant((arr) => {
                      const idx = arr.indexOf(b);
                      if (idx >= 0) {
                        const next = arr.slice();
                        next.splice(idx, 1);
                        return next;
                      }
                      return arr;
                    });
                  }}
                  className="text-[10px] border rounded px-1 py-0.5"
                >
                  {beanName(b)}
                  {cnt > 0 && <span className="ml-1 text-amber-700 font-bold">× {cnt}</span>}
                </button>
              );
            })}
            {cWant.length > 0 && (
              <button onClick={() => setCWant([])} className="text-[10px] text-red-600 border rounded px-1 py-0.5">
                초기화
              </button>
            )}
          </div>
          <button
            onClick={async () => {
              const giveBeans = cGive.map((i) => selfHand[i]);
              await onCounter(giveBeans, cWant);
              setShowCounter(false);
              setCGive([]);
              setCWant([]);
            }}
            className="bg-sky-600 hover:bg-sky-700 text-white px-2 py-0.5 rounded"
          >
            역제안 보내기
          </button>
        </div>
      )}
    </div>
  );
}
