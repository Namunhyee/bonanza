'use client';

import { useState } from 'react';
import { BEAN_BY_ID, coinsForHarvest, type BeanId } from '@/lib/game/beans';
import { acceptsCardDrag, readDrag, type DragPayload } from '@/lib/dnd';
import BeanCard from './BeanCard';
import clsx from 'clsx';

type Props = {
  fieldIdx: number;
  bean: BeanId | null;
  count: number;
  selectable?: boolean;
  onClick?: () => void;
  onHarvest?: () => void;
  canHarvest?: boolean;
  /** When provided, the field accepts drops (PLANT_HAND_FRONT/SECOND/PENDING). Should validate inside. */
  onDropCard?: (payload: DragPayload) => void;
  /** When set, the field tries to indicate whether `payload` would be valid to drop. */
  canAccept?: (payload: DragPayload) => boolean;
};

export default function BeanField({
  fieldIdx,
  bean,
  count,
  selectable,
  onClick,
  onHarvest,
  canHarvest,
  onDropCard,
  canAccept,
}: Props) {
  const [hover, setHover] = useState(false);
  const coinsIfHarvest = bean && count > 0 ? coinsForHarvest(bean, count) : 0;
  return (
    <div
      className={clsx(
        'rounded-xl border-2 border-dashed p-2 min-h-[120px] flex flex-col items-center gap-1 transition',
        hover ? 'border-emerald-500 bg-emerald-100/80' : 'border-stone-500/60 bg-amber-50/50',
        selectable && 'cursor-pointer hover:bg-amber-100',
      )}
      onClick={selectable ? onClick : undefined}
      onDragOver={
        onDropCard
          ? (e) => {
              if (!acceptsCardDrag(e)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (!hover) setHover(true);
            }
          : undefined
      }
      onDragLeave={onDropCard ? () => setHover(false) : undefined}
      onDrop={
        onDropCard
          ? (e) => {
              setHover(false);
              const payload = readDrag(e);
              if (!payload) return;
              e.preventDefault();
              if (canAccept && !canAccept(payload)) return;
              onDropCard(payload);
            }
          : undefined
      }
    >
      <div className="text-xs text-stone-600 font-medium">{fieldIdx + 1}호 콩밭</div>
      {bean && count > 0 ? (
        <>
          <BeanCard bean={bean} size="sm" />
          <div className="text-sm font-semibold">
            {BEAN_BY_ID[bean].name} × {count}
          </div>
          <div className="text-xs text-stone-600">수확 시 {coinsIfHarvest}코인</div>
          {onHarvest && (
            <button
              disabled={!canHarvest}
              onClick={(e) => {
                e.stopPropagation();
                onHarvest();
              }}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-2 py-1 rounded"
            >
              수확
            </button>
          )}
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center text-stone-400 text-xs">
          (비어있음)
        </div>
      )}
    </div>
  );
}
