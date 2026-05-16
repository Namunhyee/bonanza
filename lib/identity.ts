'use client';

/**
 * Persist a per-browser identity (UUID) in localStorage.
 * Combined with the 6-char room code, this is enough to identify a player.
 * No real authentication — anyone with the room code can join.
 */
const ID_KEY = 'bonanza.playerId';
const NICK_KEY = 'bonanza.nickname';

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // RFC4122-ish fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreatePlayerId(): string {
  if (typeof window === 'undefined') return '';
  let id = window.localStorage.getItem(ID_KEY);
  if (!id) {
    id = uuid();
    window.localStorage.setItem(ID_KEY, id);
  }
  return id;
}

export function getNickname(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(NICK_KEY) ?? '';
}

export function setNickname(name: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(NICK_KEY, name);
}
