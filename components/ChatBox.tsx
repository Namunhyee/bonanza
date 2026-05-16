'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@/lib/supabase/realtime';

type Props = {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  selfId: string;
};

export default function ChatBox({ messages, onSend, selfId }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [messages.length]);

  function submit() {
    const v = text.trim();
    if (!v) return;
    onSend(v);
    setText('');
  }

  return (
    <div className="flex flex-col gap-2 bg-white/80 border rounded-lg p-2 h-64">
      <div ref={ref} className="flex-1 overflow-y-auto text-sm space-y-1">
        {messages.length === 0 && (
          <div className="text-stone-400 italic text-xs">대화 없음</div>
        )}
        {messages.map((m) => (
          <div key={m.id}>
            <span className={m.playerId === selfId ? 'text-emerald-700 font-semibold' : 'font-semibold'}>
              {m.nickname}:
            </span>{' '}
            <span>{m.text}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          className="flex-1 border rounded px-2 py-1 text-sm"
          placeholder="메시지 입력 (Enter로 전송)"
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
          className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm px-3 py-1 rounded"
        >
          전송
        </button>
      </div>
    </div>
  );
}
