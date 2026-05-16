'use client';

import { BEAN_BY_ID, type BeanId } from '@/lib/game/beans';
import { setDrag, type DragPayload } from '@/lib/dnd';
import clsx from 'clsx';

type Props = {
  bean: BeanId;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  faceDown?: boolean;
  onClick?: () => void;
  label?: string;
  /** If provided, the card becomes draggable with this payload. */
  drag?: DragPayload;
};

const SIZE_CLASS = {
  sm: 'w-12 h-16 text-[10px]',
  md: 'w-16 h-24 text-xs',
  lg: 'w-24 h-36 text-sm',
} as const;

const BG: Record<BeanId, string> = {
  coffee: 'bg-bean-coffee text-white',
  wax: 'bg-bean-wax text-stone-900',
  blue: 'bg-bean-blue text-white',
  chili: 'bg-bean-chili text-white',
  stink: 'bg-bean-stink text-white',
  green: 'bg-bean-green text-white',
  soy: 'bg-bean-soy text-stone-900',
  blackeyed: 'bg-bean-blackeyed text-white',
  red: 'bg-bean-red text-white',
  garden: 'bg-bean-garden text-white',
  cocoa: 'bg-bean-cocoa text-white',
};

export default function BeanCard({
  bean,
  size = 'md',
  selected,
  faceDown,
  onClick,
  label,
  drag,
}: Props) {
  const def = BEAN_BY_ID[bean];
  if (faceDown) {
    return (
      <div
        className={clsx(
          'rounded-lg border-2 border-stone-700 bg-stone-300 flex items-center justify-center select-none',
          SIZE_CLASS[size],
          onClick && 'cursor-pointer hover:scale-105 transition',
        )}
        onClick={onClick}
      >
        <span className="text-stone-500">🌱</span>
      </div>
    );
  }
  return (
    <button
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      draggable={!!drag}
      onDragStart={drag ? (e) => setDrag(e, drag) : undefined}
      className={clsx(
        'rounded-lg border-2 flex flex-col p-1 select-none text-left',
        BG[bean],
        SIZE_CLASS[size],
        selected ? 'border-yellow-300 ring-2 ring-yellow-300' : 'border-black/40',
        onClick && 'cursor-pointer hover:scale-105 transition',
        drag && 'cursor-grab active:cursor-grabbing',
      )}
      title={`${def.name} (총 ${def.count}장)`}
    >
      <div className="font-bold">{def.name}</div>
      <div className="mt-auto opacity-90 leading-tight">
        {def.priceCard.map(([n, c]) => (
          <span key={n} className="inline-block mr-1">
            {n}→{c}
          </span>
        ))}
      </div>
      {label && <div className="text-[10px] opacity-80">{label}</div>}
    </button>
  );
}
