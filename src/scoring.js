// Výpočetní jádro: převod výkonů na body, součty, pořadí a handicapové starty.
// Odpovídá výpočtům v listech TABULKY a VS sešitu "ČPM výsledky.xlsm".

import { parseTime, statusMark } from './time.js';

/**
 * Body za čas podle lineárního pravidla.
 *
 * Pravidlo: { baseTime: setiny, basePoints, pointsPerSecond }
 * Za každou celou sekundu nad baseTime se odečte pointsPerSecond bodů a uvnitř
 * sekundy se odečítá po krocích floor(100 / pointsPerSecond) setin, nejvýše
 * pointsPerSecond - 1 bodů. To přesně odpovídá tabulkám v Excelu:
 *   plavání 5 b/s  -> hranice .20 .40 .60 .80
 *   OCR     3 b/s  -> hranice .33 .66
 *   běh     1 b/s  -> jen celé sekundy
 * Rychlejší čas než baseTime body dál přidává. Body nikdy neklesnou pod 0.
 */
export function timeToPoints(hundredths, rule) {
  if (hundredths === null || hundredths === undefined) return 0;
  const { baseTime, basePoints, pointsPerSecond: n } = rule;
  const diff = hundredths - baseTime;
  const stepH = Math.floor(100 / n);
  let lost;
  if (diff >= 0) {
    const whole = Math.floor(diff / 100);
    const frac = diff - whole * 100;
    lost = whole * n + Math.min(n - 1, Math.floor(frac / stepH));
  } else {
    // Rychleji než základ: za každý začatý krok bod navíc (symetrie s pomalejší stranou).
    const d = -diff;
    const whole = Math.floor(d / 100);
    const frac = d - whole * 100;
    lost = -(whole * n + Math.min(n - 1, Math.floor(frac / stepH)));
  }
  return Math.max(0, basePoints - lost);
}

/** Body za šerm: přebírají se z výsledku šermu (CardSys). */
export function fencingPoints(points) {
  const n = Number(String(points ?? '').trim());
  return Number.isFinite(n) ? n : 0;
}

/**
 * Spočítá body jednoho závodníka.
 * result: { ocr, fencing, swim, laserRun, penalties: { ocr, fencing, swim, laserRun } }
 *   ocr / swim / laserRun: čas (text, číslo v sekundách nebo setiny přes *_h) nebo DNS/DNF
 *   fencing: { points } z CardSysu
 * rules: { ocr, swim, laserRun } lineární pravidla pro kategorii
 * disciplines: seznam disciplín, které se v kategorii počítají
 */
export function scoreAthlete(result, rules, disciplines) {
  const pen = result.penalties ?? {};
  const out = { points: {}, status: {}, total: 0 };
  const timed = { ocr: 'ocr', swim: 'swim', laserRun: 'laserRun' };
  for (const d of disciplines) {
    let pts = 0;
    if (d === 'fencing') {
      pts = fencingPoints(result.fencing?.points);
    } else if (timed[d]) {
      const raw = result[d];
      const mark = statusMark(raw);
      if (mark) {
        out.status[d] = mark;
      } else {
        const h = parseTime(raw);
        pts = h === null || !rules[d] ? 0 : timeToPoints(h, rules[d]);
      }
    }
    // Penalizace se odečítá od bodů disciplíny, stejně jako v Excelu.
    pts -= Number(pen[d] ?? 0) || 0;
    out.points[d] = pts;
    out.total += pts;
  }
  return out;
}

/**
 * Handicapové starty do laser-runu (Gundersen).
 * Vedoucí závodník kategorie startuje v čase 0, ostatní o tolik sekund později,
 * kolik bodů ztrácí (1 bod = 1 s). Ztráta nad maxHandicap se zastropuje
 * (v ČPM 90 s, všichni se ztrátou nad 90 s startují společně).
 * entries: [{ id, pointsBeforeLR }]  vrací Map id -> sekundy
 */
export function handicaps(entries, { maxHandicap = 90, secondsPerPoint = 1 } = {}) {
  const res = new Map();
  if (!entries.length) return res;
  const lead = Math.max(...entries.map((e) => e.pointsBeforeLR));
  for (const e of entries) {
    const hc = (lead - e.pointsBeforeLR) * secondsPerPoint;
    res.set(e.id, maxHandicap == null ? hc : Math.min(hc, maxHandicap));
  }
  return res;
}

/**
 * Pořadí podle celkových bodů sestupně. Stejný součet dostane stejné místo
 * a příznak tie, aby ho rozhodčí mohl rozhodnout ručně (v Excelu sloupec "ANO").
 * Volitelně lze pořadí přepsat ručně přes manualOrder (pole id).
 */
export function rank(entries, { manualOrder } = {}) {
  const sorted = manualOrder
    ? manualOrder.map((id) => entries.find((e) => e.id === id)).filter(Boolean)
    : [...entries].sort((a, b) => b.total - a.total);
  let place = 0;
  return sorted.map((e, i) => {
    const samePrev = i > 0 && sorted[i - 1].total === e.total;
    const sameNext = i < sorted.length - 1 && sorted[i + 1].total === e.total;
    if (!samePrev || manualOrder) place = i + 1;
    return { ...e, place, tie: samePrev || sameNext };
  });
}
