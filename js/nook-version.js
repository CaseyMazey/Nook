// =========================
// NOOK-VERSION + ÄNDERUNGSPROTOKOLL
// Reine Daten (window.X, kein JSON — siehe CLAUDE.md: file://), angezeigt
// unter Einstellungen > Über Nook (js/settings.js: renderAboutSettings).
// Lädt direkt vor settings.js.
//
// Pflege (Pflicht, siehe CLAUDE.md): bei JEDER Änderung an der App
// NOOK_VERSION hochzählen (Jahr.Monat.Laufnummer) und oben in
// NOOK_CHANGELOG einen Eintrag ergänzen — kurz, aus Nutzersicht, deutsch.
// Ältere Einträge dürfen hinten wegfallen, angezeigt werden ohnehin nur
// die neuesten.
// =========================

window.NOOK_VERSION = '2026.12.2';

window.NOOK_CHANGELOG = [
  {
    version: '2026.12.2',
    date: '2026-12-10',
    items: [
      'Budget: Auf Laptop-Bildschirmen sind oben wieder alle Bereiche sichtbar und anklickbar. Die Leiste (Übersicht bis Schulden) hat jetzt eine eigene Zeile.',
      'Sparpläne: Was beim verknüpften Sparziel schon gespart ist, wird jetzt von den Raten abgezogen. Bestehende Pläne einmal bearbeiten und speichern, dann rechnen sie neu.',
    ],
  },
  {
    version: '2026.12.1',
    date: '2026-12-01',
    items: [
      'Budget: Taschengeld kannst du jetzt als „erhalten“ markieren, auch früher als geplant. Abgerechnet wird bis zu diesem Tag, die Tage danach zählen zur nächsten Auszahlung. Du trägst ein, was du wirklich bekommen hast; Nook zeigt die Differenz und rechnet in „Verfügbar“ mit diesem Betrag. Ändern und Zurücknehmen geht jederzeit (die spätere Auszahlung zuerst), der Tag ist im Kalender mit 💰 markiert.',
    ],
  },
  {
    version: '2026.11.35',
    date: '2026-11-23',
    items: [
      'Cozy: Die Budget-Doodles sitzen jetzt an den richtigen Stellen. Das Sternchen steht direkt hinter dem Betrag der Ausgaben-Karte, der Blumentopf rechts neben den Häkchen („Muss gedeckt“ usw.), zwischen dem Betrag „Am Monatsende“ und der Linie darunter.',
    ],
  },
  {
    version: '2026.11.34',
    date: '2026-11-23',
    items: [
      'Cozy: Die drei Budget-Doodles nehmen keinen Platz mehr weg, sie füllen nur schon vorhandenen leeren Platz: das Sternchen sitzt im farbigen Kopf der Ausgaben-Karte neben dem Betrag, Blümchen (Einnahmen) und Blumentopf (Verfügbar) erscheinen unten rechts nur, wenn dort wirklich Luft ist, und nie über Zeilen.',
    ],
  },
  {
    version: '2026.11.33',
    date: '2026-11-23',
    items: [
      'Cozy: Die Doodles sind aufgeräumt. Weg sind die Zeichnungen neben den Titeln und hinter den Karten (sie störten das Lesen). Geblieben sind drei schlichte Linien-Doodles an festen, freien Stellen im Budget: ein Blümchen bei den Einnahmen, ein Sternchen neben „Ausgaben“ und ein fröhlicher Blumentopf bei „Verfügbar“.',
    ],
  },
  {
    version: '2026.11.32',
    date: '2026-11-23',
    items: [
      'Cozy: Mehr Leben! Kleine Doodle-Zeichnungen (Pflanzen, Lavendel, Teetasse, Katze, Funkeln) wie ins Journal gekritzelt: neben den Seitentiteln, in den Budget-Karten und auf einzelnen Karten. Nachts mit hellen Linien.',
      'Cozy: Die Karten haben oben links einen kleinen farbigen Reiter, reihum in Moos, Honig, Terrakotta und Salbei.',
      'Cozy: Das Icon hat jetzt einen transparenten Hintergrund.',
      'Die Einstellung „Texturen“ blendet auch die Doodles aus.',
    ],
  },
  {
    version: '2026.11.31',
    date: '2026-11-23',
    items: [
      'Theme-Editor: Eine Kopie eines fertigen Themes (z. B. Cozy, Beau, RPG) behält jetzt seine Materialfarben, den Knopftext der Nachtversion und die Schriftskalierung, statt sie beim Speichern zu verlieren.',
      'Cozy ist fertig geprüft: alle Tabs in Tag und Nacht, Handy-Ansicht, Themewechsel und Theme-Lab.',
    ],
  },
  {
    version: '2026.11.30',
    date: '2026-11-23',
    items: [
      'Cozy: Ein weicher Lampenschein oben rechts, der ganz langsam „atmet“, und wenige Lichtpunkte, die wie Staub im Lampenlicht aufsteigen – ruhig und nur im Hintergrund.',
      'Neu unter Einstellungen › Darstellung › Lesbarkeit: „Texturen“ und „Atmosphäre“ lassen sich einzeln ausschalten. „Animationen reduzieren“, die Systemeinstellung „Weniger Bewegung“ und „Erhöhter Kontrast“ werden beachtet.',
    ],
  },
  {
    version: '2026.11.29',
    date: '2026-11-23',
    items: [
      'Cozy: Die Bilder wurden neu gemacht. Der Kalender zeigt jetzt dieselbe breite Fensterszene (Haus, Baum, Katze auf der Fensterbank) in allen vier Jahreszeiten, passend zugeschnitten statt stark beschnitten.',
      'Cozy: „Heute“ hat ein eigenes Banner mit einer ruhigen Teeecke, bei Tag und Nacht – links Platz für die Begrüßung, kein Papier-Etikett mehr.',
    ],
  },
  {
    version: '2026.11.28',
    date: '2026-11-23',
    items: [
      'Cozy: Eigene Bilder – ein gemütlicher Fensterplatz mit schlafender Katze. Der Kalender zeigt dieselbe Szene im Frühling, Sommer, Herbst und Winter, das Heute-Banner bei Tag und bei Nacht. Dazu ein neues Cozy-Icon.',
      'Cozy: Begrüßung und Monatstitel stehen auf einem weichen Papier-Etikett und bleiben auf dem Bild gut lesbar.',
    ],
  },
  {
    version: '2026.11.27',
    date: '2026-11-23',
    items: [
      'Cozy: Das Theme wirkt jetzt nicht mehr flach, sondern dezent wie echtes Material – Leinen im Hintergrund, Papier mit gestrichelter Stoffnaht auf den Karten, eine dünne Holzkante an der Navigation, weiche Knöpfe, ein Streifen Washi-Tape an der Schnellnotiz und ein warmer Lampenschein auf „Heute“.',
      'Bei aktiviertem „Erhöhter Kontrast“ im Betriebssystem bleibt Cozy ohne Textur.',
    ],
  },
  {
    version: '2026.11.26',
    date: '2026-11-23',
    items: [
      'Neues Theme „Cozy“ (Tag und Nacht): Creme, Moos und warmes Braun mit weicher Handschrift für Überschriften. Du findest es unter Einstellungen › Darstellung › Theme.',
      'Theme-Editor: Neue Schrift „Caveat“ (weiche Handschrift) zur Auswahl.',
    ],
  },
  {
    version: '2026.11.25',
    date: '2026-11-23',
    items: [
      'Themes: Das bisherige „Cozy“ heißt jetzt „Standard“ (und „Cozy Dark“ „Standard Dunkel“). Aussehen und deine Auswahl bleiben unverändert – der Name wird frei für ein neues, echtes Cozy-Theme.',
    ],
  },
  {
    version: '2026.11.24',
    date: '2026-11-19',
    items: [
      'Heute: Der Bild-Banner oben wächst jetzt mit seinem Inhalt – die Begrüßung wird auf Laptop-Bildschirmen nicht mehr abgeschnitten.',
    ],
  },
  {
    version: '2026.11.23',
    date: '2026-11-19',
    items: [
      'Budget: Neuer Knopf „+ Ein-/Ausgabe“ direkt neben dem Kontostand – so trägst du Buchungen auch auf dem Handy ein, ohne nach unten zu scrollen.',
    ],
  },
  {
    version: '2026.11.22',
    date: '2026-11-19',
    items: [
      'Budget: Die Vorschau „bis zum nächsten Geld“ zeigt die Abbuchungen des nächsten Monats jetzt mit Datum, nach Fälligkeit sortiert und mit dem Namen der ersten Einnahme.',
      'Budget: Das Abzeichen „Brauche“ ist jetzt orange statt grün, damit es nicht wie eine Einnahme aussieht.',
    ],
  },
  {
    version: '2026.11.21',
    date: '2026-11-19',
    items: [
      'Karteikarten: Beim Lernen scheint die Frage nicht mehr gespiegelt durch die Antwortseite – die Antwort ist wieder gut lesbar.',
    ],
  },
  {
    version: '2026.11.20',
    date: '2026-11-17',
    items: [
      'Einstellungen › Heute-Seite: neue Schalter „Bereiche der Heute-Seite“ – Wetter, Zeitblöcke, Aufgaben, Gruppenpflichten, Uhr, Schnellnotiz, Mini-Kalender, Speiseplan und „Heute ist“ lassen sich einzeln aus- und wieder einblenden. Die Daten bleiben dabei erhalten; ist die rechte Spalte ganz leer, nutzt der Rest die volle Breite',
    ],
  },
  {
    version: '2026.11.19',
    date: '2026-11-16',
    items: [
      'Speiseplan: Allergiehinweise (⚠ im Speiseplan) – lege z.B. „Laktose“ mit der Erinnerung „Lactostop mitnehmen“ an; Nook erkennt betroffene Gerichte an den Allergen-Kürzeln aus dem PDF (G = Milch) und an Stichwörtern wie Sahne oder Käse und warnt oben im Speiseplan. Vorlagen für Laktose, Gluten, Nüsse, Eier und Fisch',
    ],
  },
  {
    version: '2026.11.18',
    date: '2026-11-15',
    items: [
      'Heute: „Willkommen zurück“ – nach ein paar Tagen Pause sortierst du liegen gebliebene Aufgaben in Ruhe ein: diese Woche, irgendwann, erledigt oder weg',
      'Aufgaben: „🌙 Irgendwann“ für Aufgaben ohne Druck (zugeklappt unter der Wochenliste) und Energie 🍃 klein / 🔥 braucht Kraft – der 🍃-Knopf zeigt an müden Tagen nur die kleinen',
      'Heute: „Eine Zeile“ – ein Satz und ein Wetter-Symbol für den Tag, mit „Heute vor einem Jahr“; ohne Serie und ohne Erinnerung',
      'Nook-Jahresbuch: ab dem 15. Dezember liegt „Dein Jahr“ auf der Heute-Seite, Seite für Seite – jederzeit auch unter Einstellungen › Über Nook',
      'Projekte: Anleitungen und Pinnwand-Zettel verknüpfen; die Anleitung zeigt dann „Verwendet in“',
      'Darstellung: gut lesbare Schrift zum Einschalten, Tastatur-Fokus überall sichtbar',
      'Desktop-App: Strg + Alt + N öffnet die Schnellnotiz, auch wenn Nook im Hintergrund liegt',
    ],
  },
  {
    version: '2026.11.17',
    date: '2026-11-15',
    items: [
      'Speiseplan: Lieblingsgerichte – trag ein Wort wie „Bolognese“ ein (★ im Speiseplan), und jedes passende Gericht bekommt einen Stern, auch „Spaghetti mit Erbsen-Bolognese“; oben steht, an welchen Tagen es diese Woche noch etwas Leckeres gibt',
    ],
  },
  {
    version: '2026.11.16',
    date: '2026-11-15',
    items: [
      'Heute: Lernplan und „Bis zum nächsten Geld“ sind jetzt kleine Chips nebeneinander – der Kopf der Seite bleibt ruhig; der Lernplan zeigt die nächste Prüfung',
      'Heute: Der Wochenrückblick ist ein schlankes Panel in den Farben deines Themes (im RPG-Stil ein Zettel) und nennt mehrtägige Termine nur einmal',
      'RPG-Stil: „Fokus“ und „Heute / Morgen“ am Stundenplan sind auf dem Holz gut lesbar',
    ],
  },
  {
    version: '2026.11.15',
    date: '2026-11-15',
    items: [
      'Heute: Wochenrückblick am Wochenende – was du geschafft hast (Aufgaben, Karteikarten, Fokuszeit, Gespartes) und was nächste Woche ansteht',
      'Heute: Fokusmodus („🎯 Fokus“ am Stundenplan) – nur der laufende Block, seine Aufgaben und ein Timer (25 / 50 Min. oder bis Blockende)',
      'Karteikarten: Prüfungstermin direkt im Prüfungs-Dialog; das Tagesziel bis zur Prüfung steht als „Lernplan“ auf der Heute-Seite, ein Klick startet die Runde',
      'Kalender: Termine aus .ics-Dateien importieren (Stundenpläne, Ferien, Prüfungen) und alle Termine als .ics exportieren – unter Kalender-Einstellungen',
      'Budget: Jahresübersicht im Rückblick – zwölf Monate auf einen Blick, mit Saldo bis jetzt und fürs ganze Jahr',
    ],
  },
  {
    version: '2026.11.14',
    date: '2026-11-15',
    items: [
      'Budget: Kontoauszug importieren (Zahnrad) – aus einem CSV-Export deiner Bank schlägt Nook Gehalt, Miete, Abos & Co. als wiederkehrende Posten vor; Buchungen werden nicht gespeichert',
      'Budget: Abo-Hinweise – doppelte Abos (z.B. zwei Musikdienste), Kündigen-Link im Posten, Preiserhöhungen beim Import und die Abo-Kosten aufs Jahr',
      'Budget: Rücklage für Jahreskosten – ein Klick legt ein Sparziel an, das jährliche Posten wie Versicherungen immer deckt',
      'Budget: Sparvorschlag am Monatsende, wenn Geld übrig bleibt, und Vorlagen zum Start (Ausbildung, Studium, WG, Schule)',
      'Heute: „Bis zum nächsten Geld“ zeigt, wie viel bis zur nächsten Einnahme pro Tag frei bleibt (abschaltbar unter Einstellungen → Heute-Seite)',
      'Budget: Status und Karte „Verfügbar“ rechnen Tag für Tag mit offenen Einnahmen; Taschengeld-Auszahlungstag einstellbar; wöchentliche Ausgaben erscheinen jetzt in der Liste',
    ],
  },
  {
    version: '2026.11.13',
    date: '2026-11-06',
    items: [
      'Heute: Umschalter „Heute / Morgen“ über dem Stundenplan – abends schon sehen, was morgen ansteht',
      'Heute: „+“ in einem Projekt- oder Arbeitsblock legt eine Aufgabe für genau diesen Block an',
      'Heute: Die Termine von heute stehen als Zeile unter dem Datum (abschaltbar unter Einstellungen → Heute-Seite)',
      'Heute: Gruppenpflichten blättern dieselbe Woche wie der Kopf; der Mini-Kalender zeigt auch Google-Termine',
      'Brain Dump: Entfernte Einträge lassen sich wiederherstellen; neue Positivity-Startkarten auf Deutsch',
      'Aufgeräumt: eine gemeinsame Funktion für sicheres Einsetzen von Text, schnelleres Tippen im Stundenplan-Editor',
    ],
  },
  {
    version: '2026.11.12',
    date: '2026-11-06',
    items: [
      'Heute: Bleibt Nook über Nacht offen, springt die Seite um Mitternacht auf den neuen Tag (Stundenplan, „JETZT“, „Heute ist“, Speiseplan); die Restzeit im Fortschrittsbalken zählt jede Minute weiter',
      'Heute: Gelöschte Aufgaben lassen sich 8 Sekunden lang wiederherstellen („Rückgängig“)',
      'Gruppenpflichten: Personen und Gruppen umbenennen, Gruppenmitglieder ändern und löschen – unter „Pflichten verwalten“',
      'Stundenplan: Eine Vorlage behält die Blöcke, die es schon gab – Aufgaben bleiben zugeordnet; Stunden an Tagen ohne Schulzeit lassen sich wieder löschen',
      'Kleinere Korrekturen: Termintitel mit < im Mini-Kalender, Nook-Dialoge bei Positivity, genauere Meldungen beim PDF-Import',
    ],
  },
  {
    version: '2026.11.11',
    date: '2026-11-06',
    items: [
      'Anleitungen: Das Bücherregal scrollt seitlich – mit dem Mausrad, über Pfeile an den Rändern oder per Wischen; die Bücher rasten dabei ein',
      'Anleitungen: Ein geöffnetes Buch bleibt im Bild, das Regal springt nicht mehr an den Anfang zurück',
    ],
  },
  {
    version: '2026.11.10',
    date: '2026-11-06',
    items: [
      'Notenmanager: Fächer direkt über die Kachel „＋ Fach“ anlegen – Enter, nächstes Fach tippen, fertig',
      'Notenmanager: „+ Note“ auf jeder Fachkarte und eine Schnell-Eingabe im Fach (Note tippen, Art antippen, Enter); die letzten Noten stehen direkt auf der Karte',
      'Notenmanager: Die Liste der Leistungen im Fach wurde nicht mehr angezeigt – behoben',
    ],
  },
  {
    version: '2026.11.9',
    date: '2026-11-05',
    items: [
      'Themes: „Theme live bearbeiten“ (✦ am eigenen Theme oder im Theme-Editor) öffnet Nook mit Musterdaten – ein Stift auf jedem Element von „Heute“, der Seitenleiste und den Knöpfen legt Bild, Farben, Schrift, Form und Befestigung fest',
      'Themes: Rahmenbilder als Vorlage (Tafel, Holzschild, Pergament …) oder als eigenes Bild, mit Rückgängig; deine echten Daten bleiben dabei unberührt',
      'Themes: Element-Designs reisen beim Export und Import eines Themes mit',
    ],
  },
  {
    version: '2026.11.8',
    date: '2026-11-05',
    items: [
      'Heute: Der Stundenplan ist auch am Desktop eine einzelne, seitlich scrollende Zeile (Mausrad scrollt seitlich) und rückt den laufenden Block automatisch in die Mitte',
      'Heute: „JETZT“ wandert von selbst zum nächsten Block, sobald er beginnt; eine selbst gewählte Scrollposition bleibt beim Bearbeiten von Aufgaben erhalten',
    ],
  },
  {
    version: '2026.11.7',
    date: '2026-11-05',
    items: [
      'App-Icon füllt seine Fläche jetzt aus und ist in der Taskleiste so groß wie andere Apps (Desktop-App und installierte Web-App)',
    ],
  },
  {
    version: '2026.11.6',
    date: '2026-11-05',
    items: [
      'Heute: Stundenplan je Wochentag – eigene Zeiten, Pausen, Unterricht (Fach, Lehrkraft, Raum) und Projekt-Blöcke pro Tag, mit Vorlagen, „Kopieren nach“ und Rückgängig; bearbeiten unter Einstellungen › Stundenplan oder ✎ über der Zeitleiste',
      'Heute (RPG): Stundenplan-Schilder mit ruhiger Holzfläche statt starker Maserung, der laufende Block leuchtet golden, Vergangenes tritt zurück',
      'Budget: Wiederkehrende Posten gelten ab einem Startmonat („Gilt ab“) und erscheinen in früheren Monaten nicht mehr; Beträge stehen bündig untereinander',
      'Budget: Taschengeld steht bei den wiederkehrenden Einnahmen und in der Prognose; Sparziele in eigener Reihenfolge, die Priorität ist nur noch Markierung',
      'Budget (RPG): Schatzhort-Einstellungen passend benannt, Schatzkammer am Handy ohne Überlauf; Einnahme und bezahlte Ausgabe per Textmarker verbunden',
      'Pinnwand: „Wichtig“ ist eine Markierung für jeden Kartenstil und rückt die Karte ganz nach oben (am Handy über alle Spalten); „Nach oben/unten“ im Karten-Dialog',
      'Pinnwand: Kartenhöhe am Handy erst nach kurzem Gedrückthalten änderbar, normales Wischen scrollt; Checklisten-Einträge in einem mehrzeiligen Feld bearbeiten',
      'Karteikarten: Gruppen gibt es jetzt immer, nicht nur im Archiv; das Archiv blendet vergangene Fächer von der Tafel aus, sie behalten ihre Gruppe; eine alte Lernsession springt nicht mehr bei jedem Öffnen auf',
      'Themes: eigene Themes als Datei exportieren und importieren, eigene Bilder für Kalender, Start-Banner und Icon, neues Muster-Theme; eigener Nook-Farbwähler statt des Browser-Dialogs',
      'Projekte öffnen auf jedem Gerät die Ansicht, die dort zuletzt offen war; Einstellungen zeigen Version und Speicher wieder an, auch beim Start direkt in den Einstellungen',
      'Außerdem: Termin-Balken im Mini-Kalender wieder da, Hinweis zum Installieren auf dem Handy, RPG-Tool-Blätter mit abwechselndem Papier',
    ],
  },
  {
    version: '2026.11.5',
    date: '2026-11-04',
    items: [
      'Desktop-App: Unter Einstellungen › Über Nook gibt es jetzt „Nach Updates suchen“ – ist eine neue Version da, kannst du sie direkt installieren',
    ],
  },
  {
    version: '2026.11.4',
    date: '2026-11-04',
    items: [
      'Desktop-App: Geräte-Sync ist jetzt auch hier verfügbar – melde dich unter Einstellungen › Geräte-Sync mit E-Mail und Passwort an',
      'Der Verschlüsselungs-Dialog schließt sich nicht mehr durch einen Klick daneben, sondern nur noch über ✕ oder Abbrechen',
    ],
  },
  {
    version: '2026.11.3',
    date: '2026-11-04',
    items: [
      'Geräte-Sync: Deine Daten werden jetzt Ende-zu-Ende verschlüsselt, bevor sie dein Gerät verlassen – nicht einmal der Server kann sie lesen',
      'Wichtig: Der Sync bleibt pausiert, bis du die Verschlüsselung einmalig unter Einstellungen › Geräte-Sync eingerichtet bzw. auf weiteren Geräten mit dem Passwort entsperrt hast; danach läuft er wie gewohnt weiter',
      'Das Verschlüsselungs-Passwort und der Wiederherstellungsschlüssel lassen sich nicht wiederherstellen – bewahre beides sicher auf, sonst sind die synchronisierten Daten nicht mehr lesbar (lokale Daten auf deinen Geräten bleiben erhalten)',
    ],
  },
  {
    version: '2026.11.2',
    date: '2026-11-02',
    items: [
      'Desktop-App: Nook gibt es jetzt als Programm für Windows, macOS und Linux – ohne Browser, mit eigenem Fenster und eigenem Speicher',
      'Desktop-App: Updates werden unter Windows und Linux automatisch geladen, unter macOS erscheint ein Hinweis mit Link zum Herunterladen',
      'Desktop-App: Google-Kalender und Geräte-Sync sind dort noch nicht verfügbar; Daten aus der Web-Version übernimmst du per Backup (Einstellungen › Daten › Backup)',
    ],
  },
  {
    version: '2026.11.1',
    date: '2026-11-02',
    items: [
      'Schnellnotiz: beim Ablegen als Pinnwand-Karte geht von einer langen ersten Zeile nichts mehr verloren',
      'Pinnwand: Karten und Checklisten-Einträge per Griff ziehen oder mit den Pfeiltasten verschieben',
      'Pinnwand: Einträge direkt in der Karte hinzufügen (eingefügte Listen werden einzelne Einträge), über ✎ oder per Doppelklick bearbeiten, Fortschritt im Kartenkopf, „Erledigte löschen“',
      'Pinnwand: Löschen lässt sich rückgängig machen; Textfelder wachsen mit, Doppelklick auf den Griff stellt die Höhe wieder automatisch ein; Berichtsheft als neue Karte wählbar',
      'Pinnwand: Stilwechsel wandelt Text und Checkliste ineinander um, Abhaken springt nicht mehr nach oben, bessere Lesbarkeit auf farbigen Karten, Bedienung per Tastatur',
      'Sync: Änderungen an Pinnwand-Karten von einem anderen Gerät werden nicht mehr überschrieben, Text wird nicht mehr bei jedem Tastendruck hochgeladen',
    ],
  },
  {
    version: '2026.10.13',
    date: '2026-10-29',
    items: [
      'Karteikarten: Tagesrunden – „▶ Runde N“ fragt alle Karten ab, der Verlauf zeigt deine Verbesserung über den Tag; eine Karte steigt höchstens einmal pro Tag auf',
      'Karteikarten: Lesemodus zum Einprägen, auf Wunsch mit verdeckten Antworten, heute unsichere Karten zuerst, die Lesestelle bleibt gemerkt',
      'Karteikarten: Prüfungsplan – Thema oder Prüfung mit einem Countdown verbinden und ein Tagesziel bekommen; Zeit-Session von 2 bis 20 Minuten',
      'RPG am Handy: schmalere Ränder, mehr Platz für den Inhalt; die Mehr-Seite als genietete Lederschilder, der Motivationsspruch als Kreidetafel',
      'Karteikarten: in der Kartenliste steht immer die ganze Antwort, formatiert zum Durchlesen',
      'Heute passt am Handy wieder in die Breite; Karteikarten auf Handy, Tablet und Foldable sauber einspaltig; Box 1 heißt „Anfang“ statt „Neu“',
      'Karteikarten: Lernen nimmt jetzt nur die fälligen Karten (Leitner), „↻ Alle wiederholen“ wenn nichts fällig ist; Prüfungen wahlweise fällige oder alle gemischt; Karten innerhalb einer Box gemischt',
      'Karteikarten: nach der Session die nicht gewussten Karten als Liste mit „Nur diese nochmal“; Tastatur in der Session (Leertaste umdrehen, 1/2/3 antworten, Esc pausieren)',
      'Karteikarten: Rückseiten mit Markdown (Listen, fett, Tabellen, Code-Blöcke für Schaubilder); Filter für Karten (Text, fällig, schwierig, neu); Karte in ein anderes Thema verschieben; Export als Markdown, der sich wieder importieren lässt',
      'Karteikarten: Löschen fragt immer nach; „Gelernt“ zählt verschiedene Karten, „Wiederholt“ alle Antworten; der Tag wechselt um Mitternacht (Ortszeit) statt um 1–2 Uhr',
      'RPG-Theme: Schalter klar erkennbar – aus blass mit stumpfem Zinnknopf, an mit glühender Messingschiene und leuchtendem Knopf',
      'Karteikarten: oben steht jetzt „Heute schon gelernt“ statt „Heute fällig“',
      'Karteikarten: Lernsessions pausieren und später fortsetzen; Neuladen verliert den Fortschritt nicht mehr. Doppelte Fragen (gleiche Vorderseite in mehreren Themen einer Prüfung) kommen pro Session nur noch einmal; Lernkarte im RPG-Nachtmodus nicht mehr grell',
      'Karteikarten: Antwort-Knöpfe heißen jetzt „Nicht gewusst“, „Schwer“ und „Gewusst“ und zeigen, was mit der Karte passiert; nochmal auf die Karte klicken dreht sie zurück zur Frage',
      'Karteikarten: Archiv für Fächer – eigene Gruppen wie „1. Schuljahr“ anlegen und alte Fächer hineinschieben, sie bleiben lernbar, zählen aber nicht mehr bei „Heute fällig“; kompaktere Fachliste, die bei vielen Fächern in sich scrollt, im RPG-Theme als Kreidetafel',
      'Karteikarten: Inhaltsverzeichnis unter „Fächer“ – Prüfungen und Themen des Fachs auf einen Blick, Klick springt hin (und klappt auf), „Alle ein-/aufklappen“',
      'Karteikarten: eingeklappte Themengruppen sind nur noch eine schmale Zeile mit Fortschrittsbalken; Fachtitel im RPG-Theme besser lesbar',
      'RPG-Karteikarten: Themen auf drei Papiersorten (Pergament, Büttenpapier, honigfarben gealtert) mit wechselnden Befestigungen an verschiedenen Stellen – Messingpins, Eisen-Reißzwecken, Kupfer- und Schmiedenägel, Wachssiegel in Rot, Grün und Schwarz; Prüfungen als ledergebundene Tafel mit Goldnaht, Messingknöpfe für Lernen, Filter und + Prüfung',
    ],
  },
  {
    version: '2026.10.12',
    date: '2026-10-28',
    items: [
      'Karteikarten: Prüfungen – mehrere Themengruppen eines Fachs zu einer Prüfung zusammenfassen und alle Karten gemischt in einer Session lernen',
      'Karteikarten: Import aus Markdown – ganze Kartensätze aus einer .md-Datei (z. B. von Claude zum Lernzettel erstellt) mit Vorschau, Duplikat-Erkennung und optionaler Prüfung; Vorlage zum Kopieren im Import-Fenster',
      'Karteikarten: Lernsession nur zum Lernen – nimmt den ganzen Bereich ein, passt ohne Scrollen in jedes Fenster (auch am Handy), Fach, Lehrer und Thema bleiben sichtbar, mehrzeilige Antworten mit Zeilenumbrüchen',
      'Karteikarten: am Handy nutzbar (nichts ragt mehr aus dem Bild), Statistik kompakt mit schlichten Icons, im RPG-Theme als Holzschild, Lederriemen und Messingschild; bessere Kontraste im Dark Mode; Streak entfernt',
    ],
  },
  {
    version: '2026.10.11',
    date: '2026-10-27',
    items: [
      'RPG-Heute: Abreißkalender neu – dünner Lederriemen nur oben mit Nieten an den Enden, ohne grauen Schatten; Bilder der Heute-Seite werden nach Änderungen sofort neu geladen',
      'RPG-Heute: Taschenuhr ohne Bügel und deutlich größer (Datum steht im Kopf), Uhrzeiten der Blöcke auf hellen Etiketten, Abreißkalender als ein durchgehendes Bild, graue Schattenränder an Tagebuch und Kalender entfernt',
      'Heute: passt auf breiten Bildschirmen (ab 1500 px) in jedem Theme ohne Scrollen auf eine Seite – die rechte Spalte steht in zwei Stapeln nebeneinander',
      'RPG-Heute: Datum und KW-Knöpfe im Kopf besser lesbar, Tischplatte bei Tag heller, Tagebuch ohne grauen Rand',
      'RPG-Heute: „Der Schreibtisch des Reisenden“ – Mahagoni-Tischplatte statt Bretterwand, Aufgaben im aufgeschlagenen Reisetagebuch (über beide Seiten), Unterrichtsblöcke als Messingschilder, Speiseplan auf der Kreidetafel, Gruppenpflichten als Brief mit Wachssiegel, Schnellnotiz als Notizblatt mit Büroklammer, Mini-Kalender als Abreißkalender',
    ],
  },
  {
    version: '2026.10.10',
    date: '2026-10-26',
    items: [
      'Schnellnotiz: „↗ Ablegen“ schickt den markierten Text (oder die ganze Notiz) als Pinnwand-Karte, Projektaufgabe oder Wochenaufgabe weiter',
      'Neu: globale Suche – Strg + K (oder „Suchen“ in der Seitenleiste) findet Anleitungen, Karteikarten, Projekte, Pinnwand, Termine, Budget, Quests und Aufgaben und springt direkt hin',
      'Garten: Pflanzen lassen sich vergrößern, verkleinern und spiegeln (kleine Knöpfe neben dem ✕, auf dem Handy nach Antippen)',
    ],
  },
  {
    version: '2026.10.9',
    date: '2026-10-26',
    items: [
      'Budget: Einzahlen, Abheben und Tilgen können den Kontostand direkt mit anpassen (wie eine erledigte Sparplan-Rate)',
      'Budget: Einmalbuchungen lassen sich bearbeiten und landen im Monat des gewählten Datums',
      'Budget: Rückfrage vor jedem Löschen; gelöschte Einnahmen und Sparziele hinterlassen keine verwaisten Verknüpfungen mehr',
      'Budget: Monatsrückblick (letzte 6 Monate) und CSV-Export des Monats im Zahnrad-Menü',
      'Heute: optionale Zeile „Heute fällig“ mit den Budget-Posten des Tages',
      'Budget: Prognose zeigt Ziele in der echten Verteil-Reihenfolge; „Demnächst“ kennt jetzt auch wöchentliche Posten und Einmalbuchungen',
      'Budget: Farben im Dunkelmodus gut lesbar, Beträge überall im gleichen Format (150,00 €)',
      'RPG-Heute: die Uhr ist jetzt eine astronomische Taschenuhr – mit echter Mondphase und einem Sternenhimmel, der sich langsam mitdreht',
      'RPG-Budget: Farben auf Papier und Holz wieder gut lesbar, kleine Schrift in der Finanzierung größer',
      'Budget: Korrekturen – archivierte Ziele belegen kein Geld mehr, mehrfache Finanzierungen gehen beim Bearbeiten nicht verloren, Sparpläne am 31. springen nicht mehr über kurze Monate',
    ],
  },
  {
    version: '2026.10.8',
    date: '2026-10-26',
    items: [
      'RPG: Finanzgarten wird zur Schatzkammer – Sparziele wachsen als Sonnenamulett, Smaragd-Geode, Schatztruhe, Tonkrug oder Krone, der Finanzbaum als Schatzhort',
      'RPG: Schatzkammer als Pergament-Zettel mit Seil-Trenner, Münz-Stufen, Wachssiegel-Etikett und Stempeln',
      'Taschengeld: Heimfahrt-Wochen ziehen nur noch Samstag und Sonntag ab – der Freitag wird immer bezahlt',
      'Taschengeld: Tage zum Anklicken im Kalender – bezahlt wird jeder angeklickte Tag; Monate ohne Klicks werden geschätzt („Schätzung übernehmen“ macht daraus Klicks)',
      'Taschengeld: kein eigener Feiertagssatz mehr – Feiertage zählen wie ihr Wochentag',
      'RPG-Budget: Kontostand als Wirtshausschild, Reiter als Lederriemen, Monatsauswahl als Messingschild',
      'RPG-Budget: Sparziele als Kassenbuch mit Tintenrahmen, Sparpläne als Zettel, Prognose-Zusammenfassung als Kreidetafel, Monatsrest als Messingschild',
      'RPG-Budget: Finanzierung mit gezeichneten Holzkisten (Einnahmen), Kraftpapier-Anhängern (Posten) und einem Weidenkorb für alles Offene',
    ],
  },
  {
    version: '2026.10.7',
    date: '2026-10-23',
    items: [
      'Kalender: Kacheln der rechten Spalte (und die Wetterkarte) einzeln in den Kalender-Einstellungen ein-/ausblendbar',
      'Kalender: neue Karte „Demnächst“ mit den Terminen der nächsten 14 Tage',
      'Kalender: Monatsstatistik neu – Termine mit Vormonatsvergleich, freie Tage, Ø pro Woche, erledigte Aufgaben und Auslastung je Tag',
      'Kalender: „Heute“-Knopf, Monatswechsel per Pfeiltasten; Monatswechsel am 29.–31. überspringt keinen Monat mehr',
      'Countdowns: Klick öffnet direkt den Termin; auch für wiederkehrende Termine (zählt bis zum nächsten Vorkommen)',
      'Kalender: Kacheln der rechten Spalte per Ziehen an der Überschrift sortierbar; Tage aus Vor-/Nachmonat anklickbar',
      'RPG: Heute-Seite auf dem Holzbrett, Unterrichtsblöcke und Kacheln als angepinnte Pergament-Zettel; Theme-Editor: Heute-Stil wählbar',
      'RPG: auch Karteikarten, Budget, Spiele, Tools und Einstellungen als Pergament-Zettel auf dem Holzbrett; Theme-Editor: „Übrige Seiten“',
      'RPG-Projekte: Karte ohne Tischplatte darunter; Äste & Aufgaben als Zettel auf dem Questbrett',
    ],
  },
  {
    version: '2026.10.6',
    date: '2026-10-21',
    items: [
      'Neues Theme Zombie (aus Kuros Core) mit Hintergrund, Kalenderbildern, Banner und Icon',
      'RPG: Projektwald als Pergament-Karte, Pinnwand als Pergament-Blätter mit farbigen Pins',
      'RPG: Anleitungen als Zauberbücher in der Buchfarbe, Kapitel auf Pergament, Seitenkarten als Zettel',
      'RPG: Kalender als Pergamentblatt auf dem Holzbrett; Termine in hellen Themes besser lesbar',
      'Heute: Fortschritt verfolgen (z.B. Ausbildung in Wochen), in den Einstellungen einschaltbar',
    ],
  },
  {
    version: '2026.10.5',
    date: '2026-10-21',
    items: [
      'Neues Theme RPG mit Tag- und Nachtversion, eigenem Hintergrund, Kalenderbildern, Banner und Icon',
      'Questboard im RPG-Theme als Tavernen-Aushang mit Pergament-Zetteln und Wachssiegeln',
      'Theme-Editor: Questboard-Stil wählbar',
      'RPG mit eigenen Schriften: Alegreya für Text, Blackwood Castle für Überschriften und Tabs; Theme-Editor: eigene Überschriften-Schrift',
    ],
  },
  {
    version: '2026.10.4',
    date: '2026-10-21',
    items: [
      'Neuer Tab Questboard: Daily, Weekly, Time und Side Quests auf einem Brett',
      'Würfel entscheidet, welche Side Quest als Nächstes dran ist',
      'Optionale Schatztruhe: Münzen sammeln und eigene Belohnungen einlösen',
    ],
  },
  {
    version: '2026.10.3',
    date: '2026-10-15',
    items: [
      'Einstellungen neu gegliedert, mit Sprungleiste',
      'Startbildschirm, Schriftgröße und „Animationen reduzieren“ einstellbar',
      'Tag/Nacht automatisch nach Gerät oder Sonnenstand',
      'Untere Leiste auf dem Handy frei belegbar, Seitenleiste einklappbar',
      'Speicheranzeige, Export und Zurücksetzen je Bereich, Backup-Erinnerung',
      'Backups enthalten keine Anmeldedaten mehr und werden mit Vorschau importiert',
      'Wochen-Navigation sitzt jetzt auf der Heute-Seite',
    ],
  },
  {
    version: '2026.10.2',
    date: '2026-10-15',
    items: [
      'Heute: Speiseplan-Widget mit PDF-Import',
      'Scrollbalken folgen dem Theme',
      'Anleitungen: Tags als Filter, bessere Suche, mehr Markdown',
      'Theme-Editor: eigene Themes mit Tag- und Nachtversion',
    ],
  },
  {
    version: '2026.10.1',
    date: '2026-10-14',
    items: [
      'Neue feste Themes: Cotton Candy, Sci-Fi, Forest, Royal, Cyberpunk, Lab',
      'Cozy mit Tag- und Nachtversion',
    ],
  },
];
