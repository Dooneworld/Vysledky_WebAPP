# Výsledky ČPM

Výsledkový servis závodů v moderním pětiboji (Český pohár mládeže a klubové závody).
Cílem je webová aplikace, která běží celá v prohlížeči: bez účtů, bez serveru,
data zůstávají u pořadatele v souboru závodu.

## Co aplikace umí

Záložky v pořadí, jak jde závod:

- **Závod** – název, datum, pořadatel, rozhodčí, počet drah; uložení a otevření souboru závodu
  (`.cpm.json`), průběžné ukládání v prohlížeči.
- **Nastavení** – šablona (ČPM nebo klubový závod), kategorie a jejich disciplíny a bodové
  tabulky, výsledkové skupiny včetně slučování (MIX žen a mužů nebo více kategorií),
  bodové tabulky, handicap, počet členů družstva, zkratky oddílů.
- **Závodníci** – import přihlášek z portálu, import z libovolné tabulky (CSV/Excel, vzor ke stažení),
  ruční přidání, úpravy a odebrání.
- **Startovka OCR** – dvojice A/B ve stejné kategorii a pohlaví, bloky s časem startu,
  pořadí podle přihlášení, losem nebo ručně šipkami.
- **Startovka plavání** – rozplavby podle přihlášeného času, nejrychlejší uprostřed bazénu, bloky s časem startu.
- **Zadávání výsledků** – po skupinách, v abecedním pořadí nebo v pořadí startovky (OCR, rozplavby,
  laser-run); body, pořadí a handicap se počítají hned; penalizace; import šermu z CardSysu.
  Enter skočí na stejné pole o řádek níž.
- **Startovka laser-runu** – rozběhy (skupiny se stejnou tratí startují společně), handicap
  v každé skupině zvlášť, startovní čísla a skutečné časy startu.
- **Výsledky disciplín** – pořadí v OCR, šermu, plavání a laser-runu (u LR i čas doběhu).
- **Výsledková listina** – po skupinách, stejný součet je zvýrazněný, export do Excelu.
- **Družstva** – sestavení ručně nebo návrhem podle oddílů, výsledková listina družstev.

Všechny startovky a výsledky se tisknou přes tlačítko Tisk (v prohlížeči lze uložit jako PDF),
každý blok, rozběh nebo skupina na samostatnou stránku.

Aplikace funguje i bez internetu: knihovna pro Excel je přiložená (`vendor/`) a po první
návštěvě si prohlížeč uloží kopii aplikace (`sw.js`).

## Spuštění

Aplikace je statická (HTML + JavaScript), stačí ji vystavit na libovolném webu,
např. GitHub Pages. Pro vyzkoušení na počítači:

```
python3 -m http.server 8000
```

a otevřít http://localhost:8000. (Přímé otevření `index.html` dvojklikem zatím nefunguje,
prohlížeče z disku nenačtou JavaScriptové moduly.)

## Nová verze a mezipaměť

GitHub Pages nechává prohlížeče držet soubory až 10 minut. Při každé změně proto
zvyšte číslo `v=` v `index.html` (u `styles.css`, `app.js` a v importmapě),
aby uživatelé hned dostali novou verzi.

## Jádro

- `src/scoring.js` – body za OCR, plavání a laser-run, šerm, penalizace, součty,
  pořadí se shodami a handicapové starty do laser-runu (1 bod = 1 s, strop 90 s).
- `src/config-cpm.js` – výchozí nastavení ČPM: bodová pravidla, kategorie,
  výsledkové skupiny a zkratky oddílů (převzato ze sešitu `ČPM výsledky.xlsm`).
- `src/importers.js` – import přihlášek z exportu portal.pentathlon.cz a výsledků
  šermu z exportu CardSys (párování podle jména bez diakritiky).
- `src/time.js` – čtení a formátování časů (interně celé setiny).
- `src/race.js` – model závodu: skupiny, rozplavby, dvojice OCR, rozběhy laser-runu, výsledky.
- `src/templates.js` – šablony nastavení (ČPM, klubový závod).
- `src/teams.js` – soutěž družstev.
- `src/export.js` – export do Excelu / CSV.
- `src/settings-ui.js`, `src/teams-ui.js` – záložky Nastavení a Družstva.

## Bodová pravidla (ČPM 2026)

| Disciplína | Základ | Krok |
|---|---|---|
| OCR | 400 b za 15,00 s | 1 b za 1/3 s |
| Plavání (všechny kategorie) | 500 b za 20,00 s (250 b za 1:10,00) | 1 b za 0,2 s |
| Laser-run J, O, U19 | 500 b za 13:20 | 1 b za 1 s |
| Laser-run U17 | 500 b za 10:30 | 1 b za 1 s |
| Laser-run U15 | 500 b za 7:40 | 1 b za 1 s |
| Šerm | body z CardSysu | |
| Handicap do laser-runu | 1 bod = 1 s | strop 90 s |

Starší tabulky z listu TABULKY, které výsledková listina ČPM 2026 nepoužívá
(v kódu `OTHER_RULES`, pro klubové závody): plavání U17+U19 352 b za 1:39,00,
plavání U15 370 b za 20,00 s a staré OCR 340 b za 20,00 s, všechny 1 b za 0,5 s.

## Testy

```
npm install
npm test
```

Testy porovnávají jádro se všemi bodovými tabulkami a s výsledkovými listinami 5. a 6. kola 2026
ze sešitu Excel (data v `test/fixtures` obsahují jen čísla, žádná jména).
