'use client';

import { BEAN_BY_ID, coinsForHarvest, type BeanId } from '@/lib/game/beans';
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
};

export default function BeanField({
  fieldIdx,
  bean,
  count,
  selectable,
  onClick,
  onHarvest,
  canHarvest,
}: Props) {
  const coinsIfHarvest = bean && count > 0 ? coinsForHarvest(bean, count) : 0;
  return (
    <div
      className={clsx(
        'rounded-xl border-2 border-dashed border-stone-500/60 p-2 bg-amber-50/50 min-h-[120px] flex flex-col items-center gap-1',
        selectable && 'cursor-pointer hover:bg-amber-100',
      )}
      onClick={selectable ? onClick : undefined}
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
