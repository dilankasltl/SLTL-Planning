export function normalizeComType(val) {
  const s = String(val || '').trim().toUpperCase();
  if (s.endsWith('3')) {
    return `${s.slice(0, -1)}2`;
  }
  return s;
}
