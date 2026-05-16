'use client';

import clsx from 'clsx';
import type { Action, PlayerView } from '@/lib/game/engine';
import type { BeanId } from '@/lib/game/beans';
import { beanName } from '@/lib/game/beans';
import { canHarvest as canHarvestRule } from '@/lib/game/rules';
import type { DragPayload } from '@/lib/dnd';
import BeanCard from './BeanCard';
import BeanField from './BeanField';

type Props = {
  view: PlayerView;
  self: PlayerView['players'][number];
  isMyTurn: boolean;
  callAction: (a: Action) => Promise<void>;
};

export default function MyArea({ view, self, isMyTurn, callAction }: Props) {
  const selfSeat = self.seat;
  const hand = self.hand ?? [];
  const pending = self.pendingPlant ?? [];

  function fieldAccepts(payload: DragPayload, fieldIdx: number): boolean {
    if (!isMyTurn && view.phase !== 'PLANT_PENDING') return false;
    const f = self.fields[fieldIdx];
    const bean = payload.bean;
    if (f.bean !== null && f.count > 0 && f.bean !== bean) return false;
    if (view.phase === 'PLANT_1') {
      // both first and second plant consume hand[0]
      if (payload.kind !== 'hand') return false;
      if (payload.cardIdx !== 0) return false;
      return true;
    }
    if (view.phase === 'PLANT_PENDING') {
      // anyone with pending can plant — but only their own pending payload
      return payload.kind === 'pending' && pending.length > 0;
    }
    return false;
  }

  async function dropOnField(payload: DragPayload, fieldIdx: number) {
    if (view.phase === 'PLANT_1' && payload.kind === 'hand' && payload.cardIdx === 0) {
      if (!view.plantedFrontThisTurn) {
        await callAction({ type: 'PLANT_HAND_FRONT', seat: selfSeat, fieldIdx });
      } else {
        await callAction({ type: 'PLANT_HAND_SECOND', seat: selfSeat, fieldIdx });
      }
      return;
    }
    if (view.phase === 'PLANT_PENDING' && payload.kind === 'pending') {
      await callAction({
        type: 'PLANT_PENDING',
        seat: selfSeat,
        cardIdx: payload.cardIdx,
        fieldIdx,
      });
    }
  }

  function harvestable(idx: number) {
    return canHarvestRule({ fields: self.fields }, idx);
  }

  const inTrade = view.phase === 'TRADE';
  const inPlant1 = view.phase === 'PLANT_1' && isMyTurn;
  const inPendingPhase = view.phase === 'PLANT_PENDING' && pending.length > 0;
  const inRevealMyTurn = view.phase === 'REVEAL' && isMyTurn;

  return (
    <div className="bg-emerald-50/90 border-t-4 border-emerald-500 rounded-t-xl p-3 space-y-2 shadow-lg">
      {/* Header */}
      <header className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-sm">
          🧑 {self.nickname} <span className="text-emerald-700">(나)</span>
        </span>
        <span className="text-sm">🪙 {self.coins}</span>
        {isMyTurn && (
          <span className="text-[10px] bg-amber-500 text-white px-1.5 py-0.5 rounded">
            내 차례
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {view.variant === '4-5p' && !self.thirdFieldBought && (
            <button
              disabled={self.coins < 3}
              onClick={() => callAction({ type: 'BUY_THIRD_FIELD', seat: selfSeat })}
              className="text-[11px] bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white px-2 py-1 rounded"
            >
              3호 콩밭 (3🪙)
            </button>
          )}
          {inTrade && isMyTurn && (
            <button
              onClick={() => callAction({ type: 'END_TRADE_PHASE', seat: selfSeat })}
              className="text-[11px] bg-stone-700 hover:bg-stone-900 text-white px-2 py-1 rounded"
            >
              거래 단계 종료
            </button>
          )}
          {inRevealMyTurn && (
            <button
              onClick={() => callAction({ type: 'REVEAL_TWO', seat: selfSeat })}
              className="text-[11px] bg-amber-500 hover:bg-amber-600 text-white px-2 py-1 rounded"
            >
              덱에서 2장 공개
            </button>
          )}
          {inPlant1 && view.plantedFrontThisTurn && (
            <button
              onClick={() => callAction({ type: 'SKIP_SECOND_PLANT', seat: selfSeat })}
              className="text-[11px] bg-stone-500 hover:bg-stone-600 text-white px-2 py-1 rounded"
            >
              두 번째 심기 생략
            </button>
          )}
          {inPlant1 && hand.length === 0 && !view.plantedFrontThisTurn && (
            <button
              onClick={() => callAction({ type: 'PLANT_HAND_FRONT', seat: selfSeat, fieldIdx: 0 })}
              className="text-[11px] bg-stone-500 hover:bg-stone-600 text-white px-2 py-1 rounded"
            >
              손 비어있음 — 다음
            </button>
          )}
        </div>
      </header>

      {/* Hint */}
      <div className="text-[11px] text-stone-700">
        {hintFor(view, isMyTurn, pending.length, hand.length)}
      </div>

      {/* Fields */}
      <div className="grid grid-cols-3 gap-2">
        {self.fields.map((f, i) => (
          <BeanField
            key={i}
            fieldIdx={i}
            bean={f.bean}
            count={f.count}
            onHarvest={() => callAction({ type: 'HARVEST', seat: selfSeat, fieldIdx: i })}
            canHarvest={harvestable(i)}
            onDropCard={(p) => dropOnField(p, i)}
            canAccept={(p) => fieldAccepts(p, i)}
          />
        ))}
      </div>

      {/* Pending plant strip */}
      {pending.length > 0 && (
        <div className="bg-amber-100/70 border border-amber-400 rounded p-2 space-y-1">
          <div className="text-[11px] font-semibold text-amber-900">
            받은 콩 {pending.length}장 — 콩밭으로 드래그하세요
          </div>
          <div className="flex flex-wrap gap-1">
            {pending.map((c, i) => (
              <BeanCard
                key={i}
                bean={c}
                size="sm"
                drag={{ kind: 'pending', cardIdx: i, bean: c }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Hand */}
      <div>
        <div className="text-[11px] font-semibold mb-1 flex items-center gap-2">
          <span>손에 든 카드 ({hand.length}장, 맨 앞부터 순서대로)</span>
          {inPlant1 && !view.plantedFrontThisTurn && hand.length > 0 && (
            <span className="text-red-600">← 맨 앞을 의무 심기</span>
          )}
          {inTrade && <span className="text-amber-700">→ 상대 영역으로 드래그해서 거래</span>}
        </div>
        {hand.length === 0 ? (
          <div className="text-stone-500 italic text-xs">손에 카드 없음</div>
        ) : (
          <div className="flex flex-wrap gap-1">
            {hand.map((c, i) => {
              const isFront = i === 0;
              const draggable = canDragHand(view, isMyTurn, i);
              return (
                <div key={i} className="relative">
                  <BeanCard
                    bean={c}
                    size="md"
                    drag={draggable ? { kind: 'hand', cardIdx: i, bean: c } : undefined}
                    label={isFront && inPlant1 ? '맨 앞' : undefined}
                  />
                  {isFront && inPlant1 && !view.plantedFrontThisTurn && (
                    <span className="absolute -top-1 -left-1 bg-red-600 text-white text-[9px] px-1 rounded">
                      ↑맨앞
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Revealed (current player only) */}
      {view.revealed.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded p-2">
          <div className="text-[11px] font-semibold mb-1">
            공개된 카드 ({view.revealed.length}장) —{' '}
            {isMyTurn ? '상대 영역으로 드래그하여 거래/기증' : '현재 플레이어 보관'}
          </div>
          <div className="flex flex-wrap gap-1">
            {view.revealed.map((c, i) => (
              <BeanCard
                key={i}
                bean={c}
                size="sm"
                drag={isMyTurn && inTrade ? { kind: 'revealed', cardIdx: i, bean: c } : undefined}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function canDragHand(view: PlayerView, isMyTurn: boolean, idx: number): boolean {
  if (view.phase === 'TRADE') return true; // any hand card can go into a trade slot
  if (view.phase === 'PLANT_1' && isMyTurn) return idx === 0; // only the front card
  return false;
}

function hintFor(view: PlayerView, isMyTurn: boolean, pendingN: number, handN: number): string {
  if (view.phase === 'FINISHED') return '게임 종료';
  if (view.phase === 'PLANT_PENDING' && pendingN > 0) {
    return `받은 콩 ${pendingN}장을 모두 콩밭에 드래그해서 심으세요.`;
  }
  if (!isMyTurn) {
    return `${view.players[view.turnSeat].nickname}의 차례입니다.${view.phase === 'TRADE' ? ' 상대 영역으로 카드를 드래그하여 거래 제안을 보낼 수 있어요.' : ''}`;
  }
  switch (view.phase) {
    case 'PLANT_1':
      if (handN === 0) return '손에 카드가 없습니다.';
      return view.plantedFrontThisTurn
        ? '원하면 한 장 더 심을 수 있습니다 (맨 앞 카드만). 아니면 두 번째 심기 생략.'
        : '손 맨 앞 카드를 의무적으로 콩밭으로 드래그하세요.';
    case 'REVEAL':
      return '덱에서 2장을 공개하세요.';
    case 'TRADE':
      return '상대 영역에 카드를 드래그하여 거래/기증 제안. 또는 거래 단계를 종료하세요.';
    default:
      return '';
  }
}
