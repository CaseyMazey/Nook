# Themes — Leitfaden für neue Themes

Design-Vertrag für alles, was ein Theme in Nook ausmacht. Vor dem Anlegen eines neuen Themes lesen. Technische Quellen: `js/theme-engine.js` (Presets, Grafik-Sets, Editor), `js/theme-skins.js` (Skins), `css/main.css` (Token), `js/main.js` (`setTheme`). Stand 2026-11-23.

## 1. Was ein Theme ist

Ein Theme besteht aus bis zu vier Schichten. Jede Schicht ist einzeln optional, außer der ersten.

| Schicht | Wo | Pflicht |
|---|---|---|
| **Preset** (Farben, Schrift, Tag/Nacht, Hintergrund) | `PRESET_THEMES` in `js/theme-engine.js` | ja |
| **Grafik-Set** (Icon, Hintergrund, Kalenderbilder, Banner) | `GRAPHICS_THEMES` + `assets/themes/<id>/` + Zeilen in `css/calendar.css` und `css/today.css` | meist |
| **Stil-CSS** (Karten, Navigation, Material) | eigene `css/theme-<id>.css` | nur bei eigenem Look |
| **Begleiter / Extras** | `js/theme-companion.js`, Skins (`registerSkinTarget`) | optional |

Ein neues Preset ist **ein neuer Eintrag**, die Engine wird nicht umgebaut. Vorbilder: **Beau** (Stil-CSS + Begleiter), **RPG** (eigene Stile für mehrere Tabs), **Blütenmarmor** (Farben + Grafik-Set).

## 2. Unverrückbare Regeln

1. **Keine festen Farben im UI-Code.** Jede Farbe ist ein Theme-Token aus `css/main.css`, am besten per `color-mix()` aus `--text`, `--surface-solid`, `--bg`, `--sage`, `--shadow-tint`, `--material-wood/-gold/-leaf` abgeleitet. Hex-Werte stehen nur in der Preset-Definition (`coreColors`) und in Illustrationen/Spielen. Ausnahmen siehe `CLAUDE.md`.
2. **IDs sind für immer.** (Beispiel: Das eingebaute „Cozy“ heißt seit 2026.11.25 „Standard“, behält aber die IDs `light`/`dark`, `preset_cozydark`, Grafik-Set `cozy` und Stil-ID `cozy`. Nur Anzeigenamen wurden geändert.) Die Theme-ID (`preset_<name>`), die Grafik-Set-ID und die Stil-IDs liegen in localStorage und in Exporten. **Nie umbenennen**, nur den Anzeigenamen ändern. Eine neue ID darf keine bestehende überdecken (`'cozy'` ist als Grafik-Set-ID und als Stil-ID für das Standard-Aussehen belegt).
3. **Alles geht über `setTheme()`.** Theme nie auf anderem Weg umschalten (`data-theme`, `data-theme-family`).
4. **Presets sind unveränderlich.** Nutzer bearbeiten eine Kopie. Das Preset selbst bleibt im Code.
5. **Es läuft unter `file://`.** Keine Online-Schriften, kein `fetch()`. Schriften lokal bündeln und eintragen (siehe Abschnitt 6).
6. **Jede App-Änderung erhöht `NOOK_VERSION`** und bekommt einen Changelog-Eintrag (`js/nook-version.js`).
7. **Zuständigkeiten der Tabs achten** (`AI documentation/<tab>.md`). Ein Theme ändert das Aussehen, nie das Verhalten oder die Aufgabe eines Tabs.

## 3. Das Preset (`PRESET_THEMES`)

```js
{ id: 'preset_<name>', name: 'Anzeigename', family: 'light',
  coreColors: { bg, surface, nav, modal, text, border, accent,
                quicknote?, highlight?, wood?, gold?, leaf?,
                font, headingFont?, navScale?, headingScale? },
  cardOpacity: 90, fontSize: 100, bg: { source: '<grafik-id>', size: 'cover', dim: 40 },
  night: { family: 'dark', coreColors: { … }, cardOpacity, fontSize, bg: { … } },
  calendar: { imageTheme: '<grafik-id>' }, startHeader: { banner: '<grafik-id>' },
  branding: { theme: '<grafik-id>' }, graphics: { mode: 'theme', theme: '<grafik-id>' },
  today: { style: '<id>' }, pages: { style: '<id>' } }
```

- **Tag und Nacht sind ein Theme** (`night` im selben Preset), kein zweites Preset. Die Nacht bekommt eigene Farben, Durchlässigkeit und Hintergrund-Abdunklung.
- Optionale Felder in `coreColors`: `quicknote`, `highlight`, `wood`, `gold`, `leaf` (Materialfarben) und **`onAccent`** (Textfarbe auf Akzent-Knöpfen, setzt `--sage-fg`; nötig, wenn der Akzent hell ist, z. B. Cozy Nacht; ohne Angabe gilt das helle Creme aus `main.css`). Neue Felder auch in `CUSTOM_THEME_VARS` (Aufräumen) und in der Import-Prüfung (`sanitizeImportedTheme`) eintragen. Hinweis: Der Theme-Editor kennt `wood/gold/leaf/onAccent/navScale/headingScale` nicht, eine im Editor gespeicherte Kopie eines Presets verliert sie.
- Aus den Kernfarben leitet `deriveThemeVars()` alle weiteren Variablen ab. Neue abgeleitete Farben dort ergänzen, nicht im Preset.
- **Kontrast vorher messen** (WCAG AA, 4,5 : 1 für Text): Text auf `surface`, Text auf `nav`, Akzent-Buttons, Badges, Hinweise. Hellen Akzent auf hellem Grund vermeiden (Cotton Candy hatte erst Kontrast 1,1).
- Nacht: kein reines Schwarz, kein reines Weiß. Grautöne zur Themenfarbe hin tönen.
- Preset-Name darf kein bestehendes eigenes Theme verdrängen: `replaceCustomThemesMatchingPresets` ersetzt eigene Themes mit gleichem Namen **und** gleichen Kernfarben.

## 4. Grafik-Set (`assets/themes/<id>/`)

Registrierung an drei Stellen, sonst nirgends:
1. `GRAPHICS_THEMES` (`js/theme-engine.js`): `{ id, label, icon, … }`.
2. `css/calendar.css`: vier Zeilen `[data-cal-image-theme="<id>"] .cal-hero-<saison>`.
3. `css/today.css`: zwei Zeilen `[data-start-header-theme="<id>"]` für Tag und Nacht.

### Dateien (alle WebP, außer Icon)
| Datei | Zweck | Format |
|---|---|---|
| `background.webp` | Seitenhintergrund | ca. 1600 × 960 |
| `spring.webp`, `summer.webp`, `fall.webp`, `winter.webp` | Kalender-Hero, eine Datei pro Jahreszeit | breit, 3 : 1 bis 5 : 1 (Cozy-Set: 2000 × 667) |
| `banner-day.webp`, `banner-night.webp` | Heute-Banner | breit (Cozy-Set: 2000 × 341) |
| `icon.png` | App-Icon des Themes | 256 × 256, quadratisch |

Die Maße von `scripts/gen-muster-assets.py` / dem Muster-Theme sind die Vorlage für eigene Bilder (5 : 1, 2000 × 400, sichere Bereiche). Dateien klein halten (WebP, keine Vollauflösung).

### Regel: Kalender-Hero = eine Szene in vier Jahreszeiten
**Die vier Kalenderbilder sind keine vier zufälligen Bilder.** Sie sind **dieselbe Szene** in Frühling, Sommer, Herbst und Winter. Beispiel: das bisherige Cozy-Set (`assets/themes/cozy/`) zeigt immer dasselbe Flusstal: großer Baum links im Vordergrund, Fluss in der Mitte, Hügel am Horizont, Haus rechts mit Weg, Zaunpfosten mit Rotkehlchen rechts unten. Im Frühling blüht der Baum, im Winter liegt Schnee und der Fluss ist teils gefroren, der Vogel sitzt trotzdem am selben Pfosten.

Das heißt für jedes neue Set:
- **Szene zuerst festlegen:** Komposition mit festen Ankern (Baum/Möbel/Fenster, Horizont- oder Raumlinie, ein kleiner Wiedererkennungspunkt wie Vogel, Katze, Lampe). Anker bleiben in allen vier Bildern an derselben Stelle.
- **Nur Jahreszeit ändern:** Licht, Laub, Blüten, Schnee, Himmel, Kleidung/Deko. Nicht die Komposition.
- **Gleicher Stil, gleiche Farbwelt-Logik** in allen vier Bildern, Farben bleiben im Rahmen der Theme-Palette.
- **Erzeugen (bewährter Weg, Cozy-Set „fensternische“):** Basisbild mit `--quality pro --size 1440x480` erzeugen, danach **alle vier Jahreszeiten und die Nacht per `--ref` (Flux Kontext) daraus ableiten**, mit einem Prompt, der nur die Änderung beschreibt und mit „Keep the exact same room, window, … camera angle and composition“ endet. **Auch die Basis-Jahreszeit selbst über `--ref` laufen lassen**, weil Kontext den Bildausschnitt leicht verändert (Seitenverhältnis 7:3 statt 3:1); sonst passen die Ausschnitte nicht zusammen. Danach per Skript auf das Zielformat zuschneiden (Hero 3:1, Banner als Band um die Bildmitte) und einzeln prüfen. Immer **gezielt im Breitformat** erzeugen, **nicht** aus Hochformat-Bildern ausschneiden (das ging beim Beau-Theme schief: je Monat sah man nur einen Teil von Hut oder Ohr).
- **Banner** (Tag/Nacht) sind ebenfalls dieselbe Szene bei Tag und bei Nacht, passend zur Szene der Jahreszeiten, und lassen links Platz für Begrüßungstext; der Text darauf muss lesbar bleiben. Ist der Bereich links nicht ruhig genug (Katze, Vorhang), im Stil-CSS ein halbtransparentes „Papier-Etikett“ hinter `#today-greeting-block` und `#cal-hero-text` legen und das Bild per `background-position` verschieben (siehe `css/theme-cozy.css`). Beachten: Banner und Kalender-Hero werden per `cover` beschnitten, die Mitte bleibt sichtbar, die Seiten nicht sicher; wichtige Bildteile also nicht an den Rand.
- **Ohne Text im Bild.** Nie Schriftzüge, Logos oder Wasserzeichen.
- **Prüfen:** alle vier nebeneinander legen. Wirkt es wie eine Szene? Sonst nachbessern.

### Erzeugen und Kosten
`scripts/gen-image.py` (Replicate): `fast` für Entwürfe (ca. 0,3 ct), `pro` für Endfassungen (ca. 4 ct), `--ref <Bild>` zum Ändern eines vorhandenen Bildes (Flux Kontext, ca. 4 ct), vorher Kosten nennen. Fällt ein Lauf mit „Replicate-API 403: error code: 1010“ aus, blockt Cloudflare die Standard-Kennung von Python (das Skript sendet deshalb einen eigenen User-Agent). `--out` muss im Repo liegen (Rohdaten gehen nach `assets/_raw/`, git- und deploy-ignoriert). Generierte Bilder gelten als Illustrationen und sind von der Farbregel ausgenommen.

## 5. Stil-CSS (`css/theme-<id>.css`)

Nur bei eigenem Look nötig. Vorbilder: `css/theme-beau.css` (Notizbuch, Stufe 2) und `css/theme-cozy.css` (Stil-ID `stube`, Material Stufe 1: Leinen, Papier-Körnung mit Stoffnaht als `outline`, Holzkante, Leder-Knöpfe, Washi-Tape, Lampenschein; kommt ohne Pseudo-Elemente auf `.panel` und ohne Bilddateien aus, Textur entfällt bei `prefers-contrast: more`).
- Haken sind die Attribute `data-today-style` und `data-pages-style` (setzt die Engine aus `today.style` / `pages.style` im Preset und aus `todayStyle`/`pagesStyle` im Grafik-Set).
- **Neue Stil-ID** in den Stil-Listen von `theme-engine.js` eintragen (Today- und Pages-Stile, dort stehen `cozy`, `rpg`, `beau`). `'cozy'` bedeutet dort das **Standard**-Aussehen und ist belegt.
- `<link>` in `index.html` an die richtige Stelle (nach `main.css`, bei den anderen Theme-Dateien).
- Selektoren auf das Theme begrenzen (`:root[data-pages-style="<id>"] …`), nie global überschreiben. Farben nur aus Tokens und `color-mix()`.
- **Zwei Ebenen:** Umgebung (Hintergrund, Navigation, Material) gibt Atmosphäre, die Karten bleiben ruhig und lesbar. Nichts darf Bedienelemente verdecken.
- Mobile Ansicht prüfen.

## 5a. Material statt Flachheit

Das Standard-Theme ist bewusst flach. **Neue Themes sollen nicht bloß Farben tauschen**, sondern dort, wo es zur Idee passt, verschiedene Materialien zeigen (Papier, Stoff, Holz, Leder, Messing, Licht). Dosierung pro Theme festlegen:

| Stufe | Beispiel | Material |
|---|---|---|
| 0 | Standard | flach |
| 1 | Cozy (geplant) | Andeutung: feine Körnung, dünne Kanten, kleine Details |
| 2 | Beau | Notizbuch, Holznavigation, Messing |
| 3 | RPG | Holzbrett als Fläche, Pergament, Pins, Bilder je Widget |

Technische Regeln: Körnung, Naht und Glanz auf `::before`/`::after` mit `pointer-events: none`, **nie** `transform`/`filter` auf der Karte selbst (bindet `position: fixed`-Kinder an die Karte). Farben nur aus Tokens (`--material-wood/-gold/-leaf`, `--shadow-tint`). Nie Textur hinter Fließtext, die den Kontrast senkt. Pro Bildschirm wenige Materialien, nicht auf jedem Element eins. Referenzdesign mit Quelltext für Stufe 1: SecondBrain, `Nook - Cozy-Stilbuch`, Abschnitt 5a.

## 6. Schrift

- Nur **frei lizenzierte** Schriften (OFL o. ä.), Lizenz in `assets/fonts/README.md` vermerken. Keine „nur privat“ oder „All Rights Reserved“ Schriften.
- Datei unter `assets/fonts/` ablegen und in `CUSTOM_FONT_FILES` eintragen (unter `file://` gibt es kein Verzeichnis-Listing). Web-Schriften kommen lokal über `css/fonts-local.css`.
- Zierschriften nur für Überschriften/Navigation (`headingFont`), Fließtext gut lesbar. Breite Schriften mit `navScale`/`headingScale` < 1 auffangen (Beispiel Blockwelt).

## 7. Skins und Theme-Lab (optional)

- Pro Tab stylbare Elemente am Dateiende mit `registerSkinTarget({ id, label, view, selector, … })` melden (`js/theme-skins.js`).
- Braucht ein Tab neue Datenschlüssel, damit seine Elemente im Theme-Lab sichtbar sind, Beispielwerte in `js/theme-lab-sample.js` ergänzen. Im Lab nie echte Daten lesen oder schreiben.

## 8. Begleiter (optional)

Ein Grafik-Set kann eine kleine animierte Figur mitbringen (`companion` in `GRAPHICS_THEMES`, `js/theme-companion.js`). Nur wenn die Figur zur Identität des Themes gehört. Sie darf nie Bedienung verdecken, muss abschaltbar sein und bei `prefers-reduced-motion` ruhig bleiben.

## 9. Cozy-Gefühl als Messlatte (für gemütliche Themes)

Siehe Recherche in SecondBrain (`Nook - Cozy-Recherche`). Kurz: gedämpfte Warmtöne statt kräftiger, Rundungen statt Kanten, warmes weiches Licht, Natur und Material, kein Druck (keine Alarmfarben, keine Timer, kein Blinken), Bewegung langsam und abschaltbar.

## 10. Checkliste vor dem Veröffentlichen

- [ ] Eindeutige IDs für Preset, Grafik-Set und Stile; nichts Bestehendes überdeckt
- [ ] Alle Farben als Token/`color-mix()`, keine Literale außerhalb von Preset und Illustration
- [ ] Kontrast gemessen (Tag **und** Nacht), Text mind. 4,5 : 1 (`python scripts/theme-contrast.py scripts/theme-contrast.example.json`, Beispiel-Eingabe liegt daneben)
- [ ] Materialstufe festgelegt (Abschnitt 5a), nicht bloß flach; Effekte nur auf Pseudo-Elementen, Kontrast nach der Textur nochmals geprüft
- [ ] Kalender: vier Jahreszeiten = **dieselbe Szene**, Anker an gleicher Stelle, Breitformat
- [ ] Banner Tag/Nacht, Hintergrund, Icon vorhanden und klein (WebP)
- [ ] Schrift lokal, Lizenz eingetragen
- [ ] Alle Tabs in Tag und Nacht angesehen, auch schmale Mobilansicht
- [ ] Theme wechseln, exportieren, importieren, Theme-Lab öffnen
- [ ] `node --test` (im Repo-Root, ohne Pfad; `node --test tests/` scheitert unter Node 24) und `cd desktop && npm test` laufen
- [ ] `NOOK_VERSION` erhöht, Changelog-Eintrag geschrieben
- [ ] Deploy über `scripts/deploy.ps1` (nicht `wrangler pages deploy .`)
- [ ] Dokumentation (diese Datei, ggf. Tab-Doku) und SecondBrain-Notiz aktualisiert
