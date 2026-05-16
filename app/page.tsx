'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getOrCreatePlayerId, getNickname, setNickname } from '@/lib/identity';

export default function HomePage() {
  const router = useRouter();
  const [nickname, setNick] = useState('');
  const [code, setCode] = useState('');
  const [variant, setVariant] = useState<'3p' | '4-5p'>('3p');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setNick(getNickname());
  }, []);

  async function handleCreate() {
    if (!nickname.trim()) {
      setError('닉네임을 입력해주세요');
      return;
    }
    setBusy(true);
    setError(null);
    setNickname(nickname.trim());
    const playerId = getOrCreatePlayerId();
    try {
      const r = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostId: playerId, hostNickname: nickname.trim(), variant }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? '오류');
      router.push(`/room/${data.code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function handleJoin() {
    const trimmed = code.trim().toUpperCase();
    if (!nickname.trim()) {
      setError('닉네임을 입력해주세요');
      return;
    }
    if (trimmed.length !== 6) {
      setError('방 코드는 6자리입니다');
      return;
    }
    setBusy(true);
    setError(null);
    setNickname(nickname.trim());
    const playerId = getOrCreatePlayerId();
    try {
      const r = await fetch(`/api/room/${trimmed}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, nickname: nickname.trim() }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? '오류');
      router.push(`/room/${trimmed}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white/80 shadow rounded-2xl p-8 space-y-6">
        <header className="text-center space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">🌱 보난자</h1>
          <p className="text-sm text-slate-600">친구들과 함께하는 콩 농장 카드 게임</p>
        </header>

        <label className="block space-y-1">
          <span className="text-sm font-medium">닉네임</span>
          <input
            className="w-full border rounded-lg px-3 py-2"
            placeholder="농부 이름"
            maxLength={12}
            value={nickname}
            onChange={(e) => setNick(e.target.value)}
          />
        </label>

        <section className="space-y-3 border-t pt-4">
          <h2 className="text-sm font-semibold">새 방 만들기</h2>
          <div className="flex gap-2">
            <label className="flex-1 cursor-pointer">
              <input
                type="radio"
                className="sr-only peer"
                name="variant"
                value="3p"
                checked={variant === '3p'}
                onChange={() => setVariant('3p')}
              />
              <div className="text-center rounded-lg border px-3 py-2 peer-checked:bg-amber-100 peer-checked:border-amber-400">
                3인 정식 룰
              </div>
            </label>
            <label className="flex-1 cursor-pointer">
              <input
                type="radio"
                className="sr-only peer"
                name="variant"
                value="4-5p"
                checked={variant === '4-5p'}
                onChange={() => setVariant('4-5p')}
              />
              <div className="text-center rounded-lg border px-3 py-2 peer-checked:bg-amber-100 peer-checked:border-amber-400">
                4~5인 룰
              </div>
            </label>
          </div>
          <button
            className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-semibold rounded-lg py-2"
            onClick={handleCreate}
            disabled={busy}
          >
            방 만들기
          </button>
        </section>

        <section className="space-y-3 border-t pt-4">
          <h2 className="text-sm font-semibold">방 코드로 참가</h2>
          <input
            className="w-full border rounded-lg px-3 py-2 uppercase tracking-widest font-mono"
            placeholder="ABCDEF"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button
            className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg py-2"
            onClick={handleJoin}
            disabled={busy}
          >
            참가하기
          </button>
        </section>

        {error && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-2">
            {error}
          </div>
        )}
      </div>
    </main>
  );
}
