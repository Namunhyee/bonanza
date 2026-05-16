'use client';

import type { PlayerView } from '@/lib/game/engine';
import BeanField from './BeanField';
import clsx from 'clsx';

type Props = {
  player: PlayerView['players'][number];
  isCurrentTurn: boolean;
  isSelf: boolean;
  onHarvest?: (fieldIdx: number) => void;
  canHarvest?: (fieldIdx: number) => boolean;
};

export default function PlayerBoard({ player, isCurrentTurn, isSelf, onHarvest, canHarvest }: Props) {
  return (
    <div
      className={clsx(
        'rounded-xl border p-3 space-y-2',
        isCurrentTurn ? 'border-amber-500 bg-amber-50/60' : 'border-stone-300 bg-white/60',
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold">
            {player.nickname}
            {isSelf && <span className="text-emerald-700 ml-1">(나)</span>}
          </span>
          {isCurrentTurn && <span className="text-xs bg-amber-500 text-white px-1.5 py-0.5 rounded">현재 차례</span>}
        </div>
        <div className="text-sm">
          🪙 {player.coins} · 손 {player.handCount}장
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {player.fields.map((f, i) => (
          <BeanField
            key={i}
            fieldIdx={i}
            bean={f.bean}
            count={f.count}
            onHarvest={isSelf && onHarvest ? () => onHarvest(i) : undefined}
            canHarvest={canHarvest ? canHarvest(i) : false}
          />
        ))}
      </div>
      {player.pendingPlantCount > 0 && (
        <div className="text-xs text-amber-700">
          심을 콩 {player.pendingPlantCount}장 대기 중
        </div>
      )}
    </div>
  );
}
