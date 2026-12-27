// Šablony nastavení závodu. Nastavení (kategorie, výsledkové skupiny, bodové tabulky,
// handicap) se ukládá do souboru závodu a dá se v aplikaci kdykoli upravit.

import { RULES, CATEGORIES, RESULT_GROUPS, HANDICAP, CLUB_ABBREVIATIONS } from './config-cpm.js';

const s = (seconds) => Math.round(seconds * 100);

/** Názvy bodových tabulek pro nastavení. */
export const RULE_LABELS = {
  ocr: 'OCR',
  swim: 'Plavání',
  laserRunU19: 'Laser-run J, Open, U19',
  laserRunU17: 'Laser-run U17',
  laserRunU15: 'Laser-run U15',
  laserRunU13: 'Laser-run U13',
};

export function cpmConfig() {
  return structuredClone({
    template: 'cpm',
    rules: RULES,
    categories: CATEGORIES,
    groups: RESULT_GROUPS,
    handicap: HANDICAP,
    clubAbbreviations: CLUB_ABBREVIATIONS,
    swimLanes: 6,
    teamSize: 2,
  });
}

/**
 * Klubový závod: stejné kategorie a tabulky jako ČPM, ale každá kategorie má vlastní
 * výsledkovou skupinu (junioři a open zvlášť) a navíc kategorie U13.
 * ODHAD: pravidla U13 (OCR, plavání, laser-run 2×600 m, 500 b za 6:00) nejsou ze sešitu,
 * jsou jen výchozí návrh; pořadatel je upraví v Nastavení nebo kategorii smaže.
 */
export function clubConfig() {
  const c = cpmConfig();
  c.template = 'club';
  c.rules.laserRunU13 = { baseTime: s(60), basePoints: 800, pointsPerSecond: 1 }; // 500 b = 6:00
  c.categories.push({ code: 'U13', portal: 'U13', label: 'U13', disciplines: ['ocr', 'swim', 'laserRun'], laserRun: 'laserRunU13', lrDistance: '2×600 m' });
  const labels = { F: 'ženy', M: 'muži' };
  c.groups = c.categories.flatMap((cat) => ['F', 'M'].map((sex) => ({
    id: `${cat.code}-${sex}`, title: `${cat.label} – ${labels[sex]}`, categories: [cat.code], sex,
  })));
  return c;
}

export const TEMPLATES = {
  cpm: { label: 'Český pohár mládeže (ČPM)', make: cpmConfig },
  club: { label: 'Klubový závod', make: clubConfig },
};
