'use client';

import { getSupabaseBrowser } from './client';
import type { RealtimeChannel } from '@supabase/supabase-js';

export type ChatMessage = {
  id: string;
  playerId: string;
  nickname: string;
  text: string;
  at: number;
};

export function subscribeRoom(
  code: string,
  onStateUpdated: (payload: { version: number }) => void,
  onChat: (msg: ChatMessage) => void,
  onPresence?: (state: Record<string, unknown>) => void,
): { channel: RealtimeChannel; cleanup: () => void } {
  const sb = getSupabaseBrowser();
  const channel = sb.channel(`room:${code}`, {
    config: { broadcast: { self: false }, presence: { key: code } },
  });
  channel.on('broadcast', { event: 'state-updated' }, (msg) => {
    onStateUpdated(msg.payload as { version: number });
  });
  channel.on('broadcast', { event: 'chat' }, (msg) => {
    onChat(msg.payload as ChatMessage);
  });
  if (onPresence) {
    channel.on('presence', { event: 'sync' }, () => {
      onPresence(channel.presenceState());
    });
  }
  channel.subscribe();
  return {
    channel,
    cleanup: () => {
      sb.removeChannel(channel);
    },
  };
}

export async function sendChat(channel: RealtimeChannel, msg: ChatMessage): Promise<void> {
  await channel.send({ type: 'broadcast', event: 'chat', payload: msg });
}

export async function trackPresence(
  channel: RealtimeChannel,
  payload: { playerId: string; nickname: string },
): Promise<void> {
  await channel.track(payload);
}
