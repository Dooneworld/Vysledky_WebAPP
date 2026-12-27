// Výchozí nastavení pro kolo Českého poháru mládeže (podle sešitu ČPM 2026).
// Všechno tady má jít v aplikaci upravit, aby šla použít i na klubové závody.

const s = (seconds) => Math.round(seconds * 100); // sekundy -> setiny

export const RULES = {
  // List TABULKY, sloupce Q:R "OCR 2025": 400 b za 15,00 s, 1 b za 1/3 s.
  ocr: { baseTime: s(15), basePoints: 400, pointsPerSecond: 3 },
  // "Plavání 2026_5" (pojmenovaná oblast PSEN): 500 b za 20,00 s, 1 b za 0,2 s
  // (tj. 250 b za 1:10,00 na 100 m). Používá se pro všechny kategorie.
  swim: { baseTime: s(20), basePoints: 500, pointsPerSecond: 5 },
  // Laser-run, 1 b za 1 s. Body se počítají z celkového času laser-runu.
  laserRunU19: { baseTime: s(540), basePoints: 760, pointsPerSecond: 1 }, // 500 b = 13:20
  laserRunU17: { baseTime: s(360), basePoints: 770, pointsPerSecond: 1 }, // 500 b = 10:30
  laserRunU15: { baseTime: s(150), basePoints: 810, pointsPerSecond: 1 }, //  500 b = 7:40
};

// Starší tabulky z listu TABULKY. Výsledková listina ČPM 2026 (VS, VS 5) je nepoužívá,
// jsou tu pro klubové závody nebo starší pravidla. Všechny dávají 1 b za 0,5 s.
// ODHAD: nevíme, jestli se ještě někde používají a pro jakou délku tratě; ověřit u uživatele.
export const OTHER_RULES = {
  // "Plavání U17 a U19" (PU17U19): 352 b za 1:39,00.
  swimU17U19_2b: { baseTime: s(99), basePoints: 352, pointsPerSecond: 2 },
  // "Plavání U15" (PU15_): 370 b za 20,00 s.
  swimU15_2b: { baseTime: s(20), basePoints: 370, pointsPerSecond: 2 },
  // "OCR staré": 340 b za 20,00 s.
  ocrOld: { baseTime: s(20), basePoints: 340, pointsPerSecond: 2 },
};

export const DISCIPLINES = {
  ocr: 'OCR',
  fencing: 'Šerm',
  swim: 'Plavání',
  laserRun: 'Laser-run',
};

// Kategorie výsledkové listiny. code = zkratka na výsledcích (PRAC, sloupce P:Q).
export const CATEGORIES = [
  { code: 'J', portal: 'JUNIOR', label: 'Junior', disciplines: ['fencing', 'ocr', 'swim', 'laserRun'], laserRun: 'laserRunU19', lrDistance: '5×600 m' },
  { code: 'O', portal: 'OPEN', label: 'Open', disciplines: ['fencing', 'ocr', 'swim', 'laserRun'], laserRun: 'laserRunU19', lrDistance: '5×600 m' },
  { code: 'U19', portal: 'U19', label: 'U19', disciplines: ['fencing', 'ocr', 'swim', 'laserRun'], laserRun: 'laserRunU19', lrDistance: '5×600 m' },
  { code: 'U17', portal: 'U17', label: 'U17', disciplines: ['fencing', 'ocr', 'swim', 'laserRun'], laserRun: 'laserRunU17', lrDistance: '4×600 m' },
  { code: 'U15', portal: 'U15', label: 'U15', disciplines: ['ocr', 'swim', 'laserRun'], laserRun: 'laserRunU15', lrDistance: '3×600 m' },
];

// Výsledkové skupiny tak, jak je má list VS (junioři a open muži jsou spolu).
export const RESULT_GROUPS = [
  { id: 'J-F', title: 'Juniorky – ženy', categories: ['J', 'O'], sex: 'F' },
  { id: 'J-M', title: 'Junioři + Open – muži', categories: ['J', 'O'], sex: 'M' },
  { id: 'U19-F', title: 'U19 – ženy', categories: ['U19'], sex: 'F' },
  { id: 'U19-M', title: 'U19 – muži', categories: ['U19'], sex: 'M' },
  { id: 'U17-F', title: 'U17 – mladší dorostenky', categories: ['U17'], sex: 'F' },
  { id: 'U17-M', title: 'U17 – mladší dorostenci', categories: ['U17'], sex: 'M' },
  { id: 'U15-F', title: 'U15 – starší žačky', categories: ['U15'], sex: 'F' },
  { id: 'U15-M', title: 'U15 – starší žáci', categories: ['U15'], sex: 'M' },
];

// Handicap do laser-runu. List TABULKY, oblast "čas" (S3:T4803): body 0 až 480 po 0,1
// -> sekundy 1:1, tedy 1 bod = 1 s. Strop 90 s je ze startovek laser-runu (LR U15, LR velky).
export const HANDICAP = { maxHandicap: 90, secondsPerPoint: 1 };

// Zkratky oddílů na výsledcích (PRAC, sloupce M:N). Neznámý oddíl zůstane celým názvem.
export const CLUB_ABBREVIATIONS = {
  'Moderní pětiboj KK výstavby z.s.': 'MP KK výstavby',
  'Tělovýchovná jednota Dukla Praha, z.s.': 'TJ Dukla Praha',
  'VSK ČVUT Praha z.s.': 'VSK ČVUT Praha',
  'Dolar Hajnice, z.s.': 'SK Dolar Hajnice',
  'TJ Spartak Hořovice, z.s.': 'Spartak Hořovice',
  'TJ LARS Kladno z.s.': 'TJ LARS Kladno',
  'TJ KRALUPY, z.s.': 'TJ Kralupy',
  'Liga Atletů Pelhřimov z.s.': 'LA Pelhřimov',
  'Lašský sportovní klub Frýdek-Místek, z.s.': 'LSK Frýdek-Místek',
  'TJ Auto Škoda Mladá Boleslav, z.s.': 'AŠ Mladá Boleslav',
  'MOPE Praha, o.s.': 'MOPE Praha',
  PORTHOS: 'SK PORTHOS',
  'Pětibojařské sportovní centrum v Plzni, z.s.': 'PSC Plzeň',
  'Plavecký klub Příbram, z. s.': 'PK Příbram',
  'SP Rožnov z.s.': 'SP Rožnov',
  'Sportovní centrum Bystřice, z.s.': 'SC Bystřice',
  'Sportovní klub SPIRIT Brno, z.s.': 'SK SPIRIT Brno',
  'LBS sport team, z.s.': 'LBS SPORT TEAM',
  'Sportovní club Zéva Hradec Králové, z.s.': 'SC Zéva HK',
  'Plavecký klub Brno z.s.': 'PK Brno',
  'Sportclub 2020 Hradec Králové, z.s.': 'Sportclub 2020 HK',
  'SPK Benešov z.s.': 'SPK Benešov',
  'SC Olympia Radotín, z.s.': 'SC Olympia Radotín',
  'ŠK RAJA': 'SVK / ŠK RAJA',
};

export function rulesForCategory(code, rules = RULES, categories = CATEGORIES) {
  const cat = categories.find((c) => c.code === code);
  if (!cat) throw new Error(`Neznámá kategorie: ${code}`);
  return { ocr: rules.ocr, swim: rules.swim, laserRun: rules[cat.laserRun] };
}
