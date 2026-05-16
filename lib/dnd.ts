import type { BeanId } from './game/beans';

export type DragPayload =
  | { kind: 'hand'; cardIdx: number; bean: BeanId }
  | { kind: 'pending'; cardIdx: number; bean: BeanId }
  | { kind: 'revealed'; cardIdx: number; bean: BeanId };

export const DND_MIME = 'application/x-bonanza-card';

export function setDrag(e: React.DragEvent, payload: DragPayload): void {
  try {
    e.dataTransfer.setData(DND_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', payload.bean);
  } catch {
    /* ignore */
  }
  e.dataTransfer.effectAllowed = 'move';
}

export function readDrag(e: React.DragEvent): DragPayload | null {
  const s = e.dataTransfer.getData(DND_MIME);
  if (!s) return null;
  try {
    return JSON.parse(s) as DragPayload;
  } catch {
    return null;
  }
}

/** True when the current dragover event likely carries one of our card payloads. */
export function acceptsCardDrag(e: React.DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes(DND_MIME);
}
