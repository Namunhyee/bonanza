'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { LogEntry } from '@/lib/game/engine';
import type { ChatMessage } from '@/lib/supabase/realtime';

type Props = {
  log: LogEntry[];
  chat: ChatMessage[];
  selfId: string;
  onSend: (text: string) => void;
};

type FeedItem =
  | { kind: 'log'; at: number; key: string; entry: LogEntry }
  | { kind: 'chat'; at: number; key: string; msg: ChatMessage };

export default function CombinedFeed({ log, chat, selfId, onSend }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');

  const items = useMemo<FeedItem[]>(() => {
    const merged: FeedItem[] = [];
    for (const e of log) merged.push({ kind: 'log', at: e.at, key: `l${e.seq}`, entry: e });
    for (const m of chat) merged.push({ kind: 'chat', at: m.at, key: `c${m.id}`, msg: m });
    merged.sort((a, b) => a.at - b.at);
    return merged;
  }, [log, chat]);

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [items.length]);

  function submit() {
    const v = text.trim();
    if (!v) return;
    onSend(v);
    setText('');
  }

  return (
    <div className="flex flex-col bg-white/85 border rounded-lg h-full min-h-0">
      <header className="px-2 py-1.5 border-b text-xs font-semibold text-stone-700 flex items-center justify-between">
        <span>📜 게임 로그 & 채팅</span>
        <span className="text-stone-400 font-normal">{items.length}건</span>
      </header>
      <div ref={ref} className="flex-1 min-h-0 overflow-y-auto p-2 text-xs space-y-0.5">
        {items.length === 0 && (
          <div className="text-stone-400 italic">아직 이벤트가 없습니다.</div>
        )}
        {items.map((it) =>
          it.kind === 'log' ? (
            <div key={it.key} className="text-stone-600 leading-snug">
              <span className="text-stone-400 mr-1">·</span>
              {it.entry.message}
            </div>
          ) : (
            <div key={it.key} className="leading-snug">
              <span
                className={
                  it.msg.playerId === selfId
                    ? 'text-emerald-700 font-semibold'
                    : 'text-sky-700 font-semibold'
                }
              >
                {it.msg.nickname}:
              </span>{' '}
              <span className="text-stone-900">{it.msg.text}</span>
            </div>
          ),
        )}
      </div>
      <div className="flex gap-1 p-1.5 border-t">
        <input
          className="flex-1 border rounded px-2 py-1 text-xs"
          placeholder="채팅 메시지 (Enter)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button
          onClick={submit}
          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-3 py-1 rounded"
        >
          전송
        </button>
      </div>
    </div>
  );
}
