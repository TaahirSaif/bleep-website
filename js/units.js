// BLEEP amounts are whole numbers of 0.00000001 BLEEP and don't fit in a JS number, so they stay BigInt.
export function decimal(units, places) {
  const n = BigInt(units), one = 10n ** BigInt(places), part = String(n % one).padStart(places, '0').replace(/0+$/, '');
  return (n / one).toLocaleString('en') + (part && places ? `.${part}` : '');
}
export const bleep = (units) => decimal(units, 8);
/** "1.5" -> 150000000n. Returns null if it isn't a valid amount. */
export function toUnits(text) {
  const m = String(text).trim().replace(/,/g, '').match(/^(\d{0,12})(?:\.(\d{1,8}))?$/);
  return m && (m[1] || m[2]) ? BigInt(m[1] || 0) * 100_000_000n + BigInt((m[2] || '').padEnd(8, '0')) : null;
}
