// Práce s časy. Interně se všechny časy drží jako celé setiny sekundy,
// aby výpočty bodů nezávisely na zaokrouhlování desetinných čísel.

/**
 * Převede zápis času na setiny sekundy.
 * Podporuje "64.99", "1:04.99", "1:04,99", "13:34.51", "1:02:03.4" i čísla (sekundy).
 * Vrací null pro prázdnou hodnotu a pro texty jako DNS, DNF, DSQ.
 */
export function parseTime(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100);
  }
  const s = String(value).trim().replace(',', '.');
  if (s === '') return null;
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return null;
  const parts = s.split(':');
  let seconds = 0;
  for (const p of parts) seconds = seconds * 60 + Number(p);
  return Math.round(seconds * 100);
}

/** Formátuje setiny jako m:ss.cc (nebo s.cc pod minutu). */
export function formatTime(hundredths, { alwaysMinutes = false } = {}) {
  if (hundredths === null || hundredths === undefined) return '';
  const neg = hundredths < 0;
  let h = Math.abs(Math.round(hundredths));
  const cc = h % 100;
  h = (h - cc) / 100;
  const ss = h % 60;
  const mm = (h - ss) / 60;
  const pad = (n) => String(n).padStart(2, '0');
  const body = mm > 0 || alwaysMinutes ? `${mm}:${pad(ss)}.${pad(cc)}` : `${ss}.${pad(cc)}`;
  return (neg ? '-' : '') + body;
}

/** Formátuje celé sekundy jako m:ss (pro handicapové starty). */
export function formatSeconds(seconds) {
  if (seconds === null || seconds === undefined) return '';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Je hodnota značka typu DNS / DNF / DSQ? Vrací ji velkými písmeny, jinak null. */
export function statusMark(value) {
  if (typeof value !== 'string') return null;
  const s = value.trim().toUpperCase();
  return ['DNS', 'DNF', 'DSQ', 'DQ', 'WD'].includes(s) ? s : null;
}
