'use client';

import { useEffect, useRef } from 'react';
import type { LogEntry } from '@/lib/game/engine';

export default function GameLog({ log }: { log: LogEntry[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [log.length]);
  return (
    <div
      ref={ref}
      className="bg-stone-900 text-stone-100 rounded-lg p-2 text-xs h-40 overflow-y-auto font-mono"
    >
      {log.map((e) => (
        <div key={e.seq} className="leading-relaxed">
          <span className="text-stone-500">[{e.seq}]</span> {e.message}
        </div>
      ))}
    </div>
  );
}
