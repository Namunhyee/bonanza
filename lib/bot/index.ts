import { nanoid } from 'nanoid';

export const BOT_ID_PREFIX = 'bot_';

export function isBotId(id: string): boolean {
  return id.startsWith(BOT_ID_PREFIX);
}

export function generateBotId(): string {
  return BOT_ID_PREFIX + nanoid(10);
}

const BOT_NAMES = [
  '봇 농부 가',
  '봇 농부 나',
  '봇 농부 다',
  '봇 농부 라',
  '봇 농부 마',
];

export function generateBotNickname(existing: string[]): string {
  const used = new Set(existing);
  for (const name of BOT_NAMES) {
    if (!used.has(name)) return name;
  }
  return '봇 농부 ' + (existing.length + 1);
}
