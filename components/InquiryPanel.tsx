'use client';

import { useState } from 'react';
import type { PlayerView, Inquiry } from '@/lib/game/engine';
import type { BeanId } from '@/lib/game/beans';
import { beanName } from '@/lib/game/beans';

type Props = {
  view: PlayerView;
  selfSeat: number;
  onAsk: (toSeat: number, kind: 'HAS_BEAN' | 'BEAN_COUNT', bean: BeanId) => Promise<void>;
  onAnswer: (inquiryId: string, value: boolean | number) => Promise<void>;
};

const BEANS_LIST: BeanId[] = ['coffee', 'wax', 'blue', 'chili', 'stink', 'green', 'soy', 'blackeyed', 'red', 'garden', 'cocoa'];

export default function InquiryPanel({ view, selfSeat, onAsk, onAnswer }: Props) {
  const others = view.players.filter((p) => p.seat !== selfSeat);
  const [toSeat, setToSeat] = useState(others[0]?.seat ?? 0);
  const [bean, setBean] = useState<BeanId>('coffee');
  const [kind, setKind] = useState<'HAS_BEAN' | 'BEAN_COUNT'>('HAS_BEAN');

  const myInbox = view.inquiries.filter((q) => q.toSeat === selfSeat && !q.answer);

  return (
    <div className="bg-white/70 border rounded-lg p-3 space-y-2 text-sm">
      <header className="font-semibold">❓ 콩 보유 질의</header>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select
          className="border rounded px-1 py-0.5"
          value={toSeat}
          onChange={(e) => setToSeat(parseInt(e.target.value))}
        >
          {others.map((p) => (
            <option key={p.seat} value={p.seat}>
              {p.nickname}
            </option>
          ))}
        </select>
        <select className="border rounded px-1 py-0.5" value={kind} onChange={(e) => setKind(e.target.value as 'HAS_BEAN' | 'BEAN_COUNT')}>
          <option value="HAS_BEAN">콩 보유 여부</option>
          <option value="BEAN_COUNT">콩 개수</option>
        </select>
        <select className="border rounded px-1 py-0.5" value={bean} onChange={(e) => setBean(e.target.value as BeanId)}>
          {BEANS_LIST.map((b) => (
            <option key={b} value={b}>
              {beanName(b)}
            </option>
          ))}
        </select>
        <button
          onClick={() => onAsk(toSeat, kind, bean)}
          className="bg-sky-500 hover:bg-sky-600 text-white px-2 py-1 rounded"
        >
          질문
        </button>
      </div>

      {myInbox.length > 0 && (
        <div className="space-y-1 border-t pt-2">
          <div className="text-xs font-semibold">📥 받은 질문</div>
          {myInbox.map((q) => (
            <InquiryRow key={q.id} q={q} view={view} onAnswer={onAnswer} />
          ))}
        </div>
      )}

      {view.inquiries.filter((q) => q.answer).length > 0 && (
        <div className="border-t pt-2 space-y-0.5 text-xs">
          <div className="font-semibold">📜 답변 기록</div>
          {view.inquiries
            .filter((q) => q.answer)
            .slice(-5)
            .map((q) => (
              <div key={q.id}>
                {view.players[q.fromSeat].nickname} → {view.players[q.toSeat].nickname}:{' '}
                {beanName(q.bean)} {q.kind === 'HAS_BEAN' ? '있나요?' : '몇 장?'} →{' '}
                <span className="font-semibold">{String(q.answer!.value)}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function InquiryRow({
  q,
  view,
  onAnswer,
}: {
  q: Inquiry;
  view: PlayerView;
  onAnswer: (id: string, val: boolean | number) => Promise<void>;
}) {
  const [n, setN] = useState(0);
  if (q.kind === 'HAS_BEAN') {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded p-2 text-xs flex items-center gap-2">
        <span>
          {view.players[q.fromSeat].nickname}: {beanName(q.bean)} 있나요?
        </span>
        <button onClick={() => onAnswer(q.id, true)} className="bg-emerald-600 text-white px-2 py-0.5 rounded">
          예
        </button>
        <button onClick={() => onAnswer(q.id, false)} className="bg-stone-400 text-white px-2 py-0.5 rounded">
          아니오
        </button>
      </div>
    );
  }
  return (
    <div className="bg-amber-50 border border-amber-200 rounded p-2 text-xs flex items-center gap-2">
      <span>
        {view.players[q.fromSeat].nickname}: {beanName(q.bean)} 몇 장?
      </span>
      <input
        type="number"
        min={0}
        max={30}
        value={n}
        onChange={(e) => setN(parseInt(e.target.value || '0'))}
        className="border rounded w-16 px-1"
      />
      <button onClick={() => onAnswer(q.id, n)} className="bg-emerald-600 text-white px-2 py-0.5 rounded">
        답변
      </button>
    </div>
  );
}
