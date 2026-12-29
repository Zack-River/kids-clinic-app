const keys = new Map<string, string>();
/** One key for one intention, however often the page is drawn. */
export function keyFor(intention: string): string {
  if (!keys.has(intention)) keys.set(intention, newKey());
  return keys.get(intention)!;
}

/** crypto.randomUUID exists only on HTTPS and localhost, and a clinic may use a plain address inside its own network. */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
