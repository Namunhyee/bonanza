'use client';

import type { BeanId } from '@/lib/game/beans';
import BeanCard from './BeanCard';

type Props = {
  cards: BeanId[];
  /** Indices currently selected (for trade proposing). */
  selected?: Set<number>;
  onToggle?: (idx: number) => void;
  highlightFront?: boolean;
};

export default function Hand({ cards, selected, onToggle, highlightFront }: Props) {
  if (cards.length === 0) {
    return <div className="text-stone-500 italic">손에 카드 없음</div>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {cards.map((c, i) => (
        <div key={i} className="relative">
          <BeanCard
            bean={c}
            size="md"
            selected={selected?.has(i)}
            onClick={onToggle ? () => onToggle(i) : undefined}
            label={i === 0 && highlightFront ? '맨 앞' : undefined}
          />
          {i === 0 && highlightFront && (
            <span className="absolute -top-2 -left-1 bg-red-600 text-white text-[10px] px-1 rounded">
              ↑맨 앞
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
