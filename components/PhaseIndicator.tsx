'use client';

import type { Phase } from '@/lib/game/engine';
import clsx from 'clsx';

const PHASES: Array<{ id: Phase; label: string }> = [
  { id: 'PLANT_1', label: '1. 심기' },
  { id: 'REVEAL', label: '2. 공개' },
  { id: 'TRADE', label: '거래' },
  { id: 'PLANT_PENDING', label: '3. 받은 콩 심기' },
  { id: 'DRAW', label: '4. 뽑기' },
];

export default function PhaseIndicator({ phase, isMyTurn }: { phase: Phase; isMyTurn: boolean }) {
  if (phase === 'FINISHED') {
    return (
      <div className="bg-red-50 border border-red-300 rounded-lg px-3 py-2 text-red-700 font-semibold">
        게임 종료
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1">
      {PHASES.map((p) => (
        <span
          key={p.id}
          className={clsx(
            'text-xs px-2 py-1 rounded',
            p.id === phase
              ? isMyTurn
                ? 'bg-amber-500 text-white font-semibold'
                : 'bg-amber-300 text-stone-900 font-semibold'
              : 'bg-stone-200 text-stone-500',
          )}
        >
          {p.label}
        </span>
      ))}
    </div>
  );
}
