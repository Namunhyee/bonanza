/** Generate a 6-character room code from an unambiguous alphabet. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}

export function isRoomCode(s: string): boolean {
  if (s.length !== 6) return false;
  for (const c of s) if (!ALPHABET.includes(c)) return false;
  return true;
}
