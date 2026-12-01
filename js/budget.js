// =========================
// BUDGET — KERN (Übersicht + Finanzgarten)
// Kern des Budget-Moduls. Enthält Datenmodell, Helpers, Übersicht-
// Rendering, Finanzgarten und den Sub-Tab-Switcher für alle Budget-Teile.
// Lade-Reihenfolge (index.html): budget.js -> budget-schatzkammer.js ->
// budget-taschengeld.js -> budget-taschengeld-auszahlung.js ->
// budget-sparziele.js -> budget-financing.js -> budget-analysis.js -> budget-debts.js -> budget-sparprognose.js ->
// budget-sparplaene.js -> budget-import.js -> budget-abos.js -> budget-tipps.js (-> today-budget.js liest nur)
// =========================

// =========================
// BUDGET
// =========================

let budgetRecurring = DB.get('budgetRecurring', []);
let budgetOnetime   = DB.get('budgetOnetime', []);
let budgetGoals     = DB.get('budgetGoals', []);
// Raten & Schulden — bewusst getrennt von budgetGoals: eine Schuld wird
// GETILGT, nicht "gespart". Strukturell fast identisch (Betrag,
// Fortschritt, Finanzierung), aber andere Sprache und andere Bedeutung
// für den Nutzer (siehe budget-debts.js).
let budgetDebts      = DB.get('budgetDebts', []);
let budgetMonth     = new Date();

let budgetActiveSubtab   = DB.get('budgetActiveSubtab', 'budget');       // ein tab-Wert aus BUDGET_SUBTABS
function saveBudgetActiveSubtab(){ DB.set('budgetActiveSubtab', budgetActiveSubtab); }

// =========================
// KONTOSTAND — einfaches direktes Modell
// =========================
// kontostand = exakt der manuell eingegebene Wert.
// Beim Abhaken einer Buchung wird kontostand direkt angepasst und gespeichert.
// Keine Formelberechnung aus erledigten Buchungen.
// =========================

let kontostand = DB.get('kontostand', null);

function saveKontostand() { DB.set('kontostand', kontostand); }

function saveBudgetRecurring(){ DB.set('budgetRecurring', budgetRecurring); }
function saveBudgetOnetime(){   DB.set('budgetOnetime',   budgetOnetime);   }
function saveBudgetGoals(){     DB.set('budgetGoals',     budgetGoals);     }
function saveBudgetDebts(){     DB.set('budgetDebts',     budgetDebts);     }

// Rundet exakt auf Cent — verhindert Fließkomma-Artefakte
// (z.B. 268.29999999999995 oder Anzeige mit 3 statt 2 Nachkommastellen).
// Bewusst HIER (budget.js, lädt als erstes) statt in budget-sparprognose.js:
// budget-sparziele.js und budget-financing.js rufen das schon beim Laden
// des Skripts auf (Migrationen), nicht erst bei einer späteren
// Nutzerinteraktion — zu diesem Zeitpunkt wäre budget-sparprognose.js
// noch gar nicht geladen gewesen (ReferenceError in echten Browsern,
// von einem jsdom-Test mit zusammengefügten Skripten nicht erkennbar).
function round2(v) {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}
function fmtEuro(v) {
  const r = round2(v);
  return (r < 0 ? '-' : '') + Math.abs(r).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}
// Mit Vorzeichen: „+150,00 €“ / „-12,50 €“ (0 → „+0,00 €“). Vorher stand an
// mehreren Stellen toFixed(2) mit Punkt („+150.00 €“).
function fmtEuroSigned(v) {
  return (round2(v) < 0 ? '' : '+') + fmtEuro(v);
}

// Umrechnungsfaktor "Betrag pro Vorkommen" → "Betrag pro Monat", auf
// Basis von 365,25/12 ≈ 30,4375 Tagen/Monat (Schaltjahre eingerechnet).
// EINZIGE Quelle für diese Umrechnung in ganz Nook — Sparpläne
// (sparplanMonthlyEquivalent(), budget-sparplaene.js), Sparprognose
// (sparplanerBuckets()) und die Financing-Engine (financingFreeForIncome())
// nutzen alle denselben Faktor, damit "35 €/Woche" überall im gleichen
// Monatsbetrag resultiert und nicht mehrfach leicht unterschiedlich
// gerundet wird.
const RECURRING_INTERVAL_FACTOR = {
  daily: 30.4375, weekly: 30.4375 / 7, biweekly: 30.4375 / 14,
  monthly: 1, custom: 1, yearly: 1 / 12,
};
function recurringMonthlyEquivalent(entry) {
  const factor = RECURRING_INTERVAL_FACTOR[entry.freq] ?? 1;
  return round2((entry.amount || 0) * factor);
}

function isoDateYMD(y, m, d) { return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`; }
// Heutiges Datum als 'YYYY-MM-DD' in LOKALER Zeit — toISOString() rechnet
// in UTC und lieferte zwischen 0 und 2 Uhr noch „gestern“.
function todayIso() { const n = new Date(); return isoDateYMD(n.getFullYear(), n.getMonth() + 1, n.getDate()); }
// Fester Bezugspunkt für 2-wöchentliche Posten ohne gespeichertes anchorDate.
const BIWEEKLY_FALLBACK_ANCHOR = '2024-01-01';
// escHtml() (Nutzertext sicher in HTML-Vorlagen) liegt in js/hub-utils.js.

// Echte Zahltermine eines wiederkehrenden Postens INNERHALB eines
// bestimmten Monats — im Gegensatz zu recurringMonthlyEquivalent()
// (Durchschnitt) liefert das die tatsächlichen Kalendertage, inkl.
// Mehrfachvorkommen bei täglich/wöchentlich/2-wöchentlich (z.B. "4
// Montage im August" → 4 Termine). Wird von der Geldfluss-Ansicht
// (budget-analysis.js) für Einnahmen UND Ausgaben gleichermaßen
// genutzt — eine einzige Generator-Funktion für beide Seiten.
// Wiederkehrende Posten gelten erst ab ihrem Startmonat (startMonth
// 'YYYY-MM', beim Anlegen auf den laufenden Monat gesetzt, im Dialog
// änderbar). Altdaten ohne startMonth gelten weiterhin in jedem Monat.
function recurringActiveInMonth(entry, year, month) {
  return !entry.startMonth || `${year}-${String(month).padStart(2, '0')}` >= entry.startMonth;
}

function recurringOccurrencesInMonth(entry, year, month) {
  if (!recurringActiveInMonth(entry, year, month)) return [];
  const daysInMonth = new Date(year, month, 0).getDate();
  const amount = entry.amount || 0;
  const results = [];
  if (entry.freq === 'monthly') {
    results.push({ date: isoDateYMD(year, month, Math.min(entry.day || 1, daysInMonth)), amount });
  } else if (entry.freq === 'yearly') {
    if (entry.dateMonth === month) {
      results.push({ date: isoDateYMD(year, month, Math.min(entry.dateDay || 1, daysInMonth)), amount });
    }
  } else if (entry.freq === 'daily') {
    for (let d = 1; d <= daysInMonth; d++) results.push({ date: isoDateYMD(year, month, d), amount });
  } else if (entry.freq === 'weekly') {
    const weekday = entry.weekday ?? 1;
    for (let d = 1; d <= daysInMonth; d++) {
      if (new Date(year, month - 1, d).getDay() === weekday) results.push({ date: isoDateYMD(year, month, d), amount });
    }
  } else if (entry.freq === 'biweekly') {
    const weekday = entry.weekday ?? 1;
    // Ohne gespeichertes anchorDate (Altdaten) ein FESTER Bezugspunkt statt
    // des jeweiligen Monatsanfangs — sonst begann der 14-Tage-Rhythmus jeden
    // Monat von vorn und sprang an der Monatsgrenze.
    const anchor = new Date((entry.anchorDate || BIWEEKLY_FALLBACK_ANCHOR) + 'T00:00:00');
    // Anker auf den ersten zum Wochentag passenden Tag ausrichten, damit
    // der 14-Tage-Rhythmus einen festen Bezugspunkt hat.
    const anchorAligned = new Date(anchor);
    while (anchorAligned.getDay() !== weekday) anchorAligned.setDate(anchorAligned.getDate() + 1);
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month - 1, d);
      if (date.getDay() !== weekday) continue;
      const diffDays = Math.round((date - anchorAligned) / 86400000);
      if (diffDays % 14 === 0) results.push({ date: isoDateYMD(year, month, d), amount });
    }
  }
  return results;
}

// Teilt einen Monat in Kalenderwochen (Montag–Sonntag) auf, die den
// gesamten Monat abdecken — die erste/letzte Woche reicht dabei bewusst
// über die Monatsgrenze hinaus, damit jede Woche vollständig bleibt
// (z.B. "Woche 1" beginnt am Montag VOR dem 1., falls der Monat nicht
// mit einem Montag startet). Grundlage für die Geldfluss-Zeitachse
// (budget-analysis.js) — 4 oder 5 Spalten, je nach Monat.
function computeMonthWeeks(year, month) {
  const lastOfMonth = new Date(year, month, 0);
  const cursor = new Date(year, month - 1, 1);
  const dow = (cursor.getDay() + 6) % 7; // 0 = Montag ... 6 = Sonntag
  cursor.setDate(cursor.getDate() - dow);
  const weeks = [];
  while (cursor <= lastOfMonth) {
    const start = new Date(cursor);
    const end = new Date(cursor); end.setDate(end.getDate() + 6);
    weeks.push({
      startDate: isoDateYMD(start.getFullYear(), start.getMonth() + 1, start.getDate()),
      endDate:   isoDateYMD(end.getFullYear(),   end.getMonth() + 1,   end.getDate()),
    });
    cursor.setDate(cursor.getDate() + 7);
  }
  return weeks;
}
function weekIndexForDate(dateStr, weeks) {
  for (let i = 0; i < weeks.length; i++) {
    if (dateStr >= weeks[i].startDate && dateStr <= weeks[i].endDate) return i;
  }
  return weeks.length - 1;
}
function migrateBudgetData() {
  let changed = false, goalsChanged = false;
  budgetRecurring.forEach(r => {
    if (!r.priority) { r.priority = 'need'; changed = true; }
    // Additiv für den Sparplaner: Sicherheit (fest/variabel) + Sonderfall-Einbeziehung.
    // Bestehende Einträge ohne diese Felder gelten als "fest" / "einbezogen" —
    // dadurch bleibt jede bisherige Berechnung (Liquidität, Kontostand, ...) unverändert.
    if (!r.certainty) { r.certainty = 'fixed'; changed = true; }
    if (r.includeInSparplan === undefined) { r.includeInSparplan = true; changed = true; }
    // "Jedem Euro einen Job": Finanzierung nur für Ausgaben relevant.
    // Fehlende Zuordnung bleibt der unveränderte Normalfall (ganz normal
    // aus dem allgemeinen Topf bezahlt) — kein Zwang, keine Warnung.
    if (r.type === 'expense' && !Array.isArray(r.funding)) { r.funding = []; changed = true; }
  });
  budgetOnetime.forEach(e => {
    if (!e.priority) { e.priority = 'need'; changed = true; }
    if (e.paid === undefined) { e.paid = false; changed = true; }
    if (e.type === 'expense' && !Array.isArray(e.funding)) { e.funding = []; changed = true; }
  });
  budgetGoals.forEach(g => {
    if (g.eta === undefined) { g.eta = null; goalsChanged = true; }
    // Priorität analog zu Ausgaben (must/need/want) — steuert die
    // Zuteilungsreihenfolge in der Sparprognose (sparplanerETAs()).
    if (!g.priority) { g.priority = 'need'; goalsChanged = true; }
    // Sparziele-Umstellung: das Sparziel ist jetzt die zentrale Entität —
    // Kategorie/Beschreibung/Startdatum sind rein informativ, Finanzierung
    // & Reservierung leben ab jetzt hier (statt am Sparplan).
    if (g.category === undefined)    { g.category = null;    goalsChanged = true; }
    if (g.description === undefined) { g.description = null; goalsChanged = true; }
    if (g.startDate === undefined)   { g.startDate = null;    goalsChanged = true; }
    // Hinweis: die eigentliche Konvertierung von altem g.fundingSources
    // (Liste von IDs) zu g.funding (Liste von {sourceId, amount}) läuft in
    // budget-financing.js (braucht goalMonthlyReserveEquivalent() aus
    // budget-sparziele.js, die hier noch nicht geladen ist). Hier nur der
    // Default für wirklich neue Sparziele ohne jegliches Finanzierungsfeld.
    if (!Array.isArray(g.funding) && !Array.isArray(g.fundingSources)) { g.funding = []; goalsChanged = true; }
    if (g.reserveActive === undefined)    { g.reserveActive = false; goalsChanged = true; }
  });
  if (changed) { saveBudgetRecurring(); saveBudgetOnetime(); }
  if (goalsChanged) { saveBudgetGoals(); }
}
migrateBudgetData();

// =========================
// HELPERS
// =========================

function budgetMonthKey(date){
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
}
function budgetMonthLabel(date){
  return date.toLocaleDateString('de-DE',{month:'long',year:'numeric'});
}
function priorityLabel(p) {
  if (p === 'must') return 'Muss';
  if (p === 'want') return 'Möchte';
  return 'Brauche';
}
function priorityClass(p) {
  if (p === 'must') return 'budget-badge-must';
  if (p === 'want') return 'budget-badge-want';
  return 'budget-badge-need';
}
// (17) Gemeinsame Muss/Brauche/Möchte-Knöpfe der Modals (Sparziel, Schuld,
// Einmalbuchung): bindet die Klicks und liefert den Setter für die
// aktive Markierung. IDs nach dem Muster `${prefix}-prio-${p}`.
function wirePriorityButtons(prefix, onChange) {
  const set = p => ['must','need','want'].forEach(x =>
    document.getElementById(`${prefix}-prio-${x}`)?.classList.toggle('active', x === p));
  ['must','need','want'].forEach(p => {
    document.getElementById(`${prefix}-prio-${p}`)?.addEventListener('click', () => { onChange(p); set(p); });
  });
  return set;
}
function priorityBadge(p) {
  return `<span class="budget-badge ${priorityClass(p)}">${priorityLabel(p)}</span>`;
}

// Bezahlt-Status wiederkehrender Posten: { 'YYYY-MM': { <id>: true } }.
// Vorher ein eigener localStorage-Key je Posten und Monat
// (rec_paid_<id>_<monat>) — wuchs unbegrenzt, wurde pro Zeile neu gelesen,
// beim Löschen nie aufgeräumt und landete in der Datensicherung unter
// „Sonstiges“ statt „Budget“. Die Migration unten übernimmt die alten Keys
// einmalig und entfernt sie.
let budgetPaid = DB.get('budgetPaid', {});
function saveBudgetPaid() { DB.set('budgetPaid', budgetPaid); }
(function migrateRecPaidKeys() {
  const old = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('rec_paid_')) old.push(k);
    }
  } catch { return; }
  if (!old.length) return;
  old.forEach(k => {
    const m = /^rec_paid_(.+)_(\d{4}-\d{2})$/.exec(k);
    if (m && DB.get(k, false) === true) (budgetPaid[m[2]] = budgetPaid[m[2]] || {})[m[1]] = true;
  });
  if (DB.set('budgetPaid', budgetPaid)) old.forEach(k => { try { localStorage.removeItem(k); } catch {} });
})();
function isRecurringPaid(id, mk) { return !!(budgetPaid[mk] && budgetPaid[mk][id]); }
function setRecurringPaid(id, mk, val) {
  if (val) (budgetPaid[mk] = budgetPaid[mk] || {})[id] = true;
  else if (budgetPaid[mk]) { delete budgetPaid[mk][id]; if (!Object.keys(budgetPaid[mk]).length) delete budgetPaid[mk]; }
  saveBudgetPaid();
}
// Beim Löschen eines Postens seinen Bezahlt-Status in allen Monaten entfernen
function removeRecurringPaid(id) {
  let changed = false;
  Object.keys(budgetPaid).forEach(mk => {
    if (budgetPaid[mk][id]) { delete budgetPaid[mk][id]; changed = true; }
    if (!Object.keys(budgetPaid[mk]).length) delete budgetPaid[mk];
  });
  if (changed) saveBudgetPaid();
}

// (15) Offene (nicht erledigte) Ausgaben eines Monats nach Priorität — die
// EINE Quelle für Status-Ampel, Karte „Verfügbar“ und Monatsprognose
// (vorher rechneten alle drei die Muss→Brauche→Möchte-Summen selbst).
// recItems optional, wenn der Aufrufer getMonthRecurringItems() schon hat.
function openExpensesByPriority(mk, recItems) {
  const y = parseInt(mk.slice(0, 4), 10), m = parseInt(mk.slice(5, 7), 10);
  const items = recItems || getMonthRecurringItems(y, m);
  const res = { must: 0, need: 0, want: 0 };
  const add = (p, amt) => { p = p || 'need'; if (p in res) res[p] += amt; };
  items.forEach(i => { if (i.type === 'expense' && !isRecurringPaid(i.id, mk)) add(i.priority, i.amount); });
  budgetOnetime.forEach(e => { if (e.monthKey === mk && e.type === 'expense' && !e.paid) add(e.priority, e.amount); });
  res.must = round2(res.must); res.need = round2(res.need); res.want = round2(res.want);
  res.total = round2(res.must + res.need + res.want);
  return res;
}
// Offene Einnahmen + Ausgaben eines Monats als Zeitachse (Tag, Betrag).
// Ausgaben ohne Priorität (Muss/Brauche/Möchte) zählen wie in
// openExpensesByPriority() nicht mit.
function openMonthFlows(mk, recItems) {
  const y = parseInt(mk.slice(0, 4), 10), m = parseInt(mk.slice(5, 7), 10);
  const items = recItems || getMonthRecurringItems(y, m);
  const flows = [];
  const add = (type, day, amount, priority) => {
    if (type === 'income') flows.push({ income: true, day: day || 1, amount });
    else if (type === 'expense') {
      const p = priority || 'need';
      if (p === 'must' || p === 'need' || p === 'want') flows.push({ income: false, day: day || 1, amount, priority: p });
    }
  };
  items.forEach(i => { if (!isRecurringPaid(i.id, mk)) add(i.type, i.day, i.amount, i.priority); });
  budgetOnetime.forEach(e => { if (e.monthKey === mk && !e.paid) add(e.type, e.day, e.amount, e.priority); });
  return flows;
}

// Deckung entlang der Zeit: ab dem Kontostand Tag für Tag, Einnahmen zählen
// ab ihrem Datum (am selben Tag vor den Ausgaben), Ausgaben an ihrem
// Fälligkeitstag. Im laufenden Monat gilt alles bereits Überfällige als
// heute fällig. Nur Ausgaben der Prioritäten in `prios` werden abgezogen —
// so prüft z. B. ['must'], ob die Pflichtausgaben rechtzeitig gedeckt sind,
// auch wenn Wünsche das Geld sonst vorher aufbrauchen würden.
// Ergebnis: tiefster Stand (min, minDay) und Stand am Monatsende (end).
function cashflowCoverage(start, flows, prios, fromDay) {
  const ev = flows
    .filter(f => f.income || prios.includes(f.priority))
    .map(f => ({ ...f, day: Math.max(f.day, fromDay || 1) }))
    .sort((a, b) => a.day - b.day || (a.income ? 0 : 1) - (b.income ? 0 : 1));
  let bal = start, min = start, minDay = null;
  ev.forEach(f => {
    bal += f.income ? f.amount : -f.amount;
    if (bal < min - 0.004) { min = bal; minDay = f.day; }
  });
  return { min: round2(min), minDay, end: round2(bal) };
}

// Ab welchem Tag die Zeitachse eines Monats läuft: im laufenden Monat ab
// heute, sonst ab dem Monatsersten.
function budgetFlowStartDay(mk) {
  const now = new Date();
  return mk === budgetMonthKey(now) ? now.getDate() : 1;
}

// Status-Kern für Ampel und Karte „Verfügbar“ (eine Berechnung für beide)
function budgetCoverage(mk, recItems) {
  const flows = openMonthFlows(mk, recItems);
  const from = budgetFlowStartDay(mk);
  const must = cashflowCoverage(kontostand, flows, ['must'], from);
  const need = cashflowCoverage(kontostand, flows, ['must', 'need'], from);
  const all  = cashflowCoverage(kontostand, flows, ['must', 'need', 'want'], from);
  const sum = (pred) => round2(flows.filter(pred).reduce((s, f) => s + f.amount, 0));
  return {
    must, need, all,
    openIncome: sum(f => f.income),
    openMust: sum(f => !f.income && f.priority === 'must'),
    openNeed: sum(f => !f.income && f.priority === 'need'),
    openWant: sum(f => !f.income && f.priority === 'want'),
  };
}

// =========================
// CENTRAL PROJECTION
// Alle Berechnungen basieren auf dem berechneten kontostand
// und den offenen (nicht bezahlten) Buchungen.
// =========================

function calcMonthProjection() {
  if (kontostand === null) return null;

  const now            = new Date();
  const todayDay       = now.getDate();
  const curMonth       = now.getMonth() + 1;
  const curYear        = now.getFullYear();
  const curMk          = budgetMonthKey(now);
  const curRecItems    = getMonthRecurringItems(curYear, curMonth);

  // Offene (nicht erledigte) Buchungen dieses Monats
  const openExp = openExpensesByPriority(curMk, curRecItems);
  let pendingIncome  = 0;
  curRecItems.forEach(item => {
    if (item.type === 'income' && !isRecurringPaid(item.id, curMk)) pendingIncome += item.amount;
  });
  budgetOnetime.filter(e => e.monthKey === curMk && !e.paid && e.type === 'income').forEach(e => { pendingIncome += e.amount; });
  // Ausgaben ohne Priorität „none“ zählen hier wie bisher mit
  let pendingExpense = openExp.total;
  curRecItems.forEach(i => { if (i.type === 'expense' && !isRecurringPaid(i.id, curMk) && !['must','need','want'].includes(i.priority || 'need')) pendingExpense += i.amount; });
  budgetOnetime.forEach(e => { if (e.monthKey === curMk && e.type === 'expense' && !e.paid && !['must','need','want'].includes(e.priority || 'need')) pendingExpense += e.amount; });

  // Monatsende-Prognose: aktueller Kontostand + alle noch offenen Buchungen
  const endOfMonth = kontostand + pendingIncome - pendingExpense;

  // --- Nächster Monat ---
  const nextMonthDate  = new Date(curYear, now.getMonth() + 1, 1);
  const nextMonth      = nextMonthDate.getMonth() + 1;
  const nextYear       = nextMonthDate.getFullYear();
  const nextItems      = getMonthRecurringItems(nextYear, nextMonth);
  const nextIncomes    = nextItems.filter(i => i.type === 'income').sort((a,b) => a.day - b.day);
  const nextExpenses   = nextItems.filter(i => i.type === 'expense');
  const firstIncomeDay  = nextIncomes.length > 0 ? nextIncomes[0].day : 31;
  const firstIncomeName = nextIncomes.length > 0 ? nextIncomes[0].name : '';
  const expensesBefore  = nextExpenses.filter(i => i.day < firstIncomeDay).sort((a,b) => a.day - b.day);

  const byPrio = {
    must: expensesBefore.filter(i => i.priority === 'must').reduce((s,i) => s+i.amount, 0),
    need: expensesBefore.filter(i => i.priority === 'need').reduce((s,i) => s+i.amount, 0),
    want: expensesBefore.filter(i => i.priority === 'want').reduce((s,i) => s+i.amount, 0),
  };
  const totalBeforeSalary = byPrio.must + byPrio.need + byPrio.want;
  const gap               = endOfMonth - totalBeforeSalary;
  const canAfford         = gap >= 0;

  const afterMust   = endOfMonth - byPrio.must;
  const afterNeed   = afterMust  - byPrio.need;
  const afterWant   = afterNeed  - byPrio.want;
  const mustCovered = afterMust >= 0;
  const needCovered = afterNeed >= 0;
  const wantCovered = afterWant >= 0;

  const openMust = openExp.must;

  return {
    kontostand, pendingIncome, pendingExpense, endOfMonth,
    nextMonthDate, firstIncomeDay, firstIncomeName, expensesBefore,
    byPrio, totalBeforeSalary, gap, canAfford,
    afterMust, afterNeed, afterWant,
    mustCovered, needCovered, wantCovered,
    openMust,
  };
}

function getMonthRecurringItems(year, month) {
  const items = budgetRecurring.filter(r => {
    if (!recurringActiveInMonth(r, year, month)) return false;
    if (r.freq === 'monthly') return true;
    if (r.freq === 'yearly')  return r.dateMonth === month;
    // Täglich/wöchentlich/2-wöchentlich: PHASE 1 (Stopgap) — erscheinen
    // einmal pro Monat mit dem Monats-Äquivalent-Betrag, damit sie in
    // der Übersicht/Prognose korrekt mitzählen. Echte Einzeltermine
    // (z.B. jeden Montag) sind Phase 2 und ändern hier noch nichts.
    if (r.freq === 'daily' || r.freq === 'weekly' || r.freq === 'biweekly') return true;
    return false;
  }).map(r => {
    let day, amount = r.amount, isAverage = false;
    if (r.freq === 'monthly') {
      day = r.day;
    } else if (r.freq === 'yearly') {
      day = r.dateDay;
    } else {
      // Eine Zeile pro Monat mit dem Monats-Äquivalent-Betrag; als Tag das
      // ERSTE echte Vorkommen in diesem Monat (vorher: immer „heute“, auch
      // in fremden Monaten — verfälschte „Ausgaben vor Gehalt“).
      const occ = recurringOccurrencesInMonth(r, year, month);
      day = occ.length ? parseInt(occ[0].date.slice(8), 10) : 1;
      amount = recurringMonthlyEquivalent(r);
      isAverage = true;
    }
    return { id: r.id, name: r.name, type: r.type, amount, day, priority: r.priority || 'need', isAverage, funding: r.funding };
  });
  // Taschengeld (budget-taschengeld.js) ist bewusst kein Eintrag in
  // budgetRecurring, sondern eine virtuelle, monatsabhängig berechnete
  // Einnahme — nur eingebunden, wenn die Funktion aktiviert ist.
  if (typeof getTaschengeldMonthEntry === 'function') {
    const tg = getTaschengeldMonthEntry(year, month);
    if (tg) items.push(tg);
  }
  return items;
}

// =========================
// ZENTRALE EINNAHMEQUELLEN — "Jedem Euro einen Job" (budget-financing.js)
// und Geldfluss-Planer (budget-analysis.js) sind bewusst monatsunabhängig
// (evergreen "Woche 1-4"-Vorlage, keine echten Kalenderdaten — siehe
// Kopfkommentar budget-analysis.js) und lesen dafür budgetRecurring-
// Einnahmen direkt statt über getMonthRecurringItems(). Diese Funktion
// ist die EINE Stelle, die zusätzlich die virtuelle Taschengeld-Quelle
// (budget-taschengeld.js) einblendet, wenn aktiviert — als vollwertiger
// Pseudo-Eintrag im selben Format (freq:'monthly', damit
// recurringMonthlyEquivalent() & Co. ihn ohne Sonderfall wie jede andere
// Einnahme behandeln). Referenzmonat ist bewusst IMMER der laufende
// Kalendermonat (nicht das im Budget-Header gewählte budgetMonth) — die
// Finanzierungs-Engine kennt gar kein "gewähltes Monat"-Konzept, jede
// andere Einnahme dort ist ja ebenfalls ein fester, evergreen Betrag.
// Jede Stelle, die bisher direkt budgetRecurring.filter(income)/.find(id)
// genutzt hat, soll stattdessen budgetIncomeSources()/budgetIncomeSourceById()
// verwenden — dann muss keine dieser Stellen wissen, dass es Taschengeld
// überhaupt gibt.
function budgetIncomeSources() {
  const sources = budgetRecurring.filter(r => r.type === 'income');
  if (typeof getTaschengeldMonthEntry === 'function') {
    const now = new Date();
    const tg = getTaschengeldMonthEntry(now.getFullYear(), now.getMonth() + 1);
    if (tg) sources.push({ id: tg.id, name: tg.name, type: 'income', freq: 'monthly', amount: tg.amount, taschengeld: true });
  }
  return sources;
}
function budgetIncomeSourceById(id) {
  return budgetIncomeSources().find(r => r.id === id) || null;
}

// =========================
// FINANCIAL STATUS
// Basiert auf dem Kontostand (Erledigtes ist dort schon verbucht) plus den
// offenen Einnahmen und Ausgaben des Monats, entlang ihrer Daten: Eine
// Einnahme, die vor einer Ausgabe eingeht, deckt sie. „Nicht gedeckt“
// heißt, der Kontostand fiele an einem Tag des Monats unter null.
// =========================

function calcFinancialStatus(mk) {
  if (kontostand === null) return null;
  // mk = budgetMonthKey des aktuell angezeigten Monats
  const useMk = mk || budgetMonthKey(new Date());
  const useYear  = parseInt(useMk.slice(0,4));
  const useMonth = parseInt(useMk.slice(5,7));
  const cov = budgetCoverage(useMk, getMonthRecurringItems(useYear, useMonth));

  // Kumulativ nach Priorität: Muss allein → Muss+Brauche → alles
  const mustCovered = cov.must.min >= 0;
  const needCovered = mustCovered && cov.need.min >= 0;
  const wantCovered = needCovered && cov.all.min >= 0;

  let status;
  if (!mustCovered)       status = 'red';
  else if (!needCovered)  status = 'orange';
  else if (!wantCovered)  status = 'yellow';
  else                    status = 'green';

  const fmt = v => fmtEuro(Math.abs(v)).replace(' €', '');
  const mm = String(useMonth).padStart(2, '0');
  // „am 27.11. fehlen 12,00 €“ — Tag, an dem der Stand am tiefsten fällt
  const gap = c => (c.minDay ? `am ${String(c.minDay).padStart(2, '0')}.${mm}. ` : '') + `fehlen ${fmt(c.min)} €`;

  const checks = [];
  if (mustCovered) {
    checks.push({ icon: '✓', iconClass: 'ok',      label: 'Muss gedeckt' });
  } else {
    checks.push({ icon: '✗', iconClass: 'bad',     label: `Muss nicht gedeckt — ${gap(cov.must)}` });
  }
  if (!mustCovered) {
    checks.push({ icon: '–', iconClass: 'neutral', label: 'Brauche nicht auswertbar' });
  } else if (needCovered) {
    checks.push({ icon: '✓', iconClass: 'ok',      label: 'Brauche gedeckt' });
  } else {
    checks.push({ icon: '✗', iconClass: 'bad',     label: `Brauche nicht gedeckt — ${gap(cov.need)}` });
  }
  if (!mustCovered || !needCovered) {
    checks.push({ icon: '–', iconClass: 'neutral', label: 'Möchte nicht auswertbar' });
  } else if (wantCovered) {
    checks.push({ icon: '✓', iconClass: 'ok',      label: 'Möchte gedeckt' });
  } else {
    checks.push({ icon: '⚠', iconClass: 'warn',   label: `Möchte nicht gedeckt — ${gap(cov.all)}` });
  }

  let hint;
  if (status === 'green') {
    // Puffer = tiefster Stand im Monat: so viel kann jetzt zusätzlich weg,
    // ohne dass irgendwann eine Ausgabe ungedeckt ist
    hint = cov.all.min > 0
      ? { text: `Alle Ausgaben gedeckt. Puffer: +${fmt(cov.all.min)} €`, type: 'good' }
      : { text: 'Alle Ausgaben sind gedeckt.', type: 'good' };
  } else if (status === 'yellow') {
    hint = { text: `Pflicht- und Brauche-Ausgaben gesichert. Für optionale Ausgaben ${gap(cov.all)}.`, type: 'warn' };
  } else if (status === 'orange') {
    hint = { text: `Brauche-Ausgaben nicht rechtzeitig gedeckt — ${gap(cov.need)}.`, type: 'bad' };
  } else {
    hint = { text: `Muss-Ausgaben nicht rechtzeitig gedeckt — ${gap(cov.must)}.`, type: 'bad' };
  }

  return { status, mustCovered, needCovered, wantCovered, checks, hint,
           openMust: cov.openMust, openNeed: cov.openNeed, openWant: cov.openWant,
           openIncome: cov.openIncome, endBalance: cov.all.end };
}

function renderFinancialStatus(fs) {
  // Update kontostand display in new card layout
  const ksDisplay = document.getElementById('b-ks-display');
  if (ksDisplay) {
    if (kontostand === null) {
      ksDisplay.textContent = '—';
      ksDisplay.className = 'b-ks-value';
    } else {
      ksDisplay.textContent = fmtEuroSigned(kontostand);
      ksDisplay.className = 'b-ks-value' + (kontostand < 0 ? ' negative' : '');
    }
  }

  const statusInner = document.getElementById('b-status-inner');
  if (!statusInner) return;

  if (!fs) {
    statusInner.innerHTML = '<div class="b-status-header"><span class="b-status-dot" style="background:var(--text-3)"></span><span class="b-status-text">Kontostand nicht gesetzt</span></div>';
    return;
  }

  const labels   = { green: 'Stabil', yellow: 'Eingeschränkt', orange: 'Aufpassen', red: 'Kritisch' };
  const dotColor = { green: 'var(--status-ok)', yellow: 'var(--status-caution)', orange: 'var(--status-warning)', red: 'var(--status-danger)' };

  // Render checks — each item already contains its own icon, class and label from calcFinancialStatus
  const checkHtml = fs.checks.map(c => `
    <div class="b-check-item">
      <span class="b-check-icon ${c.iconClass}">${c.icon}</span>
      <span>${c.label}</span>
    </div>`).join('');

  // Hint — single consistent sentence derived from the same data
  const hintHtml = fs.hint
    ? `<div class="b-status-hint ${fs.hint.type === 'bad' ? 'bad' : fs.hint.type === 'warn' ? 'warn' : ''}">${fs.hint.text}</div>`
    : '';

  statusInner.innerHTML = `
    <div class="b-status-header">
      <span class="b-status-dot" style="background:${dotColor[fs.status]}"></span>
      <span class="b-status-text">Status: <strong>${labels[fs.status]}</strong></span>
    </div>
    <div class="b-checklist">${checkHtml}</div>
    ${hintHtml}`;
}

// =========================
// RENDER BUDGET — HAUPTFUNKTION
// =========================

function renderBudget() {
  const now    = new Date();
  const curMk  = budgetMonthKey(budgetMonth);

  document.getElementById('budget-month-label').textContent = budgetMonthLabel(budgetMonth);

  renderKontostandHeader();
  renderMainCards(budgetMonth, curMk);
  renderFinancialStatus(calcFinancialStatus(curMk));
  renderOnetimeList(curMk);
  renderRecurringList(curMk);
  renderBudgetTimeline();
  renderBudgetGoals();
  renderLiquidity();
  renderFinanzgarten();
  // Tipps (budget-tipps.js): Vorlagen, Rücklage für Jahreskosten, Sparvorschlag
  if (typeof renderBudgetTips === 'function') renderBudgetTips();
  initSummaryCardToggles();
  initCardInlineToggles();
  initBudgetSubtabs();
  renderSparplaner();
}

// =========================
// BUDGET / SPARPROGNOSE / SPARPLÄNE — SUB-TAB-UMSCHALTER
// Wechselt nur den Inhalt innerhalb von #view-budget. Header,
// Sidebar und die restliche Nook-Navigation bleiben unberührt.
// Registry-Muster: neue Sub-Tabs werden künftig einfach als
// weiterer Eintrag ergänzt, ohne diese Funktionen anzufassen.
// =========================
const BUDGET_SUBTABS = [
  { tab: 'budget',     panelId: 'budget-panel-budget',     btnId: 'budget-subtab-btn-budget' },
  { tab: 'sparziele',  panelId: 'budget-panel-sparziele',  btnId: 'budget-subtab-btn-sparziele' },
  { tab: 'sparplan',   panelId: 'budget-panel-sparplan',   btnId: 'budget-subtab-btn-sparplan' },
  { tab: 'sparplaene', panelId: 'budget-panel-sparplaene', btnId: 'budget-subtab-btn-sparplaene' },
  { tab: 'schulden',   panelId: 'budget-panel-schulden',   btnId: 'budget-subtab-btn-schulden' },
];

function applyBudgetSubtabVisibility(tab) {
  BUDGET_SUBTABS.forEach(({ tab: t, panelId, btnId }) => {
    const panel = document.getElementById(panelId);
    const btn   = document.getElementById(btnId);
    if (panel) panel.classList.toggle('hidden', t !== tab);
    if (btn)   btn.classList.toggle('active', t === tab);
  });
  // "Gespart bis..."-Zusatzrechnung gehört ausschließlich zur Sparprognose
  const savedByBtn = document.getElementById('sparplan-savedby-btn');
  if (savedByBtn) savedByBtn.classList.toggle('hidden', tab !== 'sparplan');
}

function setBudgetSubtab(tab) {
  budgetActiveSubtab = tab;
  saveBudgetActiveSubtab();
  applyBudgetSubtabVisibility(tab);
  if (tab === 'sparziele')  { if (typeof renderSparziele === 'function') renderSparziele(); }
  if (tab === 'sparplan')   renderSparplaner();
  if (tab === 'sparplaene') renderSparplaene();
  if (tab === 'schulden')   { if (typeof renderSchulden === 'function') renderSchulden(); }
}

function initBudgetSubtabs() {
  BUDGET_SUBTABS.forEach(({ tab, btnId }) => {
    const btn = document.getElementById(btnId);
    if (btn && !btn._subtabBound) {
      btn._subtabBound = true;
      btn.addEventListener('click', () => setBudgetSubtab(tab));
    }
  });
  // Gespeicherten Zustand einmalig anwenden. renderSparplaner() NICHT
  // erneut triggern — läuft direkt im Anschluss ohnehin unconditional am
  // Ende von renderBudget(). Die anderen Sub-Tabs brauchen hier aber
  // ihren eigenen Render-Aufruf: sonst bleibt der zuletzt aktive Sub-Tab
  // nach einem Seiten-Reload leer, weil er sonst nur bei einem Klick auf
  // den Reiter gerendert wird (siehe setBudgetSubtab() oben).
  if (!initBudgetSubtabs._applied) {
    initBudgetSubtabs._applied = true;
    applyBudgetSubtabVisibility(budgetActiveSubtab);
    if (budgetActiveSubtab === 'sparziele')  { if (typeof renderSparziele === 'function') renderSparziele(); }
    if (budgetActiveSubtab === 'sparplaene') renderSparplaene();
    if (budgetActiveSubtab === 'schulden')   { if (typeof renderSchulden === 'function') renderSchulden(); }
  }
}

function renderKontostandHeader() {
  const valEl = document.getElementById('b-ks-header-value');
  if (!valEl) return;
  if (kontostand === null) {
    valEl.textContent = 'nicht gesetzt';
    valEl.className = 'b-ks-pill-value';
  } else {
    valEl.textContent = fmtEuroSigned(kontostand);
    valEl.className = 'b-ks-pill-value ' + (kontostand < 0 ? 'negative' : 'positive');
  }
  const btn = document.getElementById('budget-ks-header-btn');
  if (btn && !btn._ksBound) {
    btn._ksBound = true;
    btn.addEventListener('click', openKontostandModal);
  }
}

function renderMainCards(month, mk) {
  // (23) Posten des Monats EINMAL berechnen (vorher zweimal
  // getMonthRecurringItems für denselben Monat, inkl. Taschengeld-Rechnung)
  const recItems    = getMonthRecurringItems(month.getFullYear(), month.getMonth()+1);
  const recIncomes  = recItems.filter(i => i.type === 'income');
  const otIncomes   = budgetOnetime.filter(e => e.monthKey === mk && e.type === 'income');
  const recExpenses = recItems.filter(i => i.type === 'expense');
  const otExpenses  = budgetOnetime.filter(e => e.monthKey === mk && e.type === 'expense');

  // ── Verknüpfung Einnahme ↔ Ausgabe sichtbar machen ("Jedem Euro einen Job"):
  // Ausgaben mit Finanzierung (funding) und die bezahlende Einnahme bekommen
  // denselben Textmarker. Die Farben werden der Reihe nach an die
  // verknüpften Einnahmen vergeben (nicht an alle), damit gleichzeitig
  // sichtbare Paare möglichst unterschiedlich aussehen. Nur Paare, deren
  // Einnahme in diesem Monat tatsächlich in der Liste steht; reine Anzeige.
  const visibleIncomeIds = new Set(recIncomes.map(i => i.id));
  const linkedSources = funding => [...new Set((funding || [])
    .filter(f => f.amount > 0 && visibleIncomeIds.has(f.sourceId))
    .map(f => f.sourceId))];
  const fundedByIncome = new Map(); // Einnahme-ID → Namen der bezahlten Ausgaben
  [...recExpenses, ...otExpenses].forEach(x => {
    linkedSources(x.funding).forEach(id => {
      if (!fundedByIncome.has(id)) fundedByIncome.set(id, []);
      fundedByIncome.get(id).push(x.name);
    });
  });
  const LINK_COLORS = 5; // .b-link-c1 … .b-link-c5 in budget.css
  const linkColorIdx = new Map();
  [...recIncomes].sort((a, b) => (a.day || 1) - (b.day || 1))
    .filter(i => fundedByIncome.has(i.id))
    .forEach((i, n) => linkColorIdx.set(i.id, n % LINK_COLORS + 1));
  const incomeNameById = id => (recIncomes.find(i => i.id === id) || {}).name || '';
  const linkMarkHtml = (text, sourceIds, tip) => {
    if (!sourceIds.length) return escHtml(text);
    return `<mark class="b-link-mark b-link-c${linkColorIdx.get(sourceIds[0]) || 1}" title="${escHtml(tip)}">${escHtml(text)}</mark>`;
  };

  function makeClickableRow(day, monthNum, name, amount, sign, paid, onToggle, nameHtml) {
    const el = document.createElement('div');
    el.className = 'b-main-row b-main-row-clickable' + (paid ? ' b-main-row-paid' : '');
    el.title = paid ? 'Als offen markieren' : 'Als erledigt markieren';
    el.innerHTML = `
      <span class="b-main-row-day">${String(day).padStart(2,'0')}.${String(monthNum).padStart(2,'0')}</span>
      <span class="b-main-row-name">${nameHtml || escHtml(name)}</span>
      <span class="b-main-row-check">${paid ? '✓' : ''}</span>
      <span class="b-main-row-amount ${sign === '+' ? 'income' : 'expense'}">${sign}${fmtEuro(amount)}</span>`;
    el.addEventListener('click', onToggle);
    return el;
  }

  // ── KARTE 1: Einnahmen ───
  const incomeList  = document.getElementById('b-income-list');
  const incomeTotal = document.getElementById('b-income-total');
  incomeList.innerHTML = '';
  let openIncome = 0;

  const allIncomeRows = [];
  recIncomes.forEach(i => allIncomeRows.push({
    day: i.day||1, name: i.isAverage ? `⌀ ${i.name}` : i.name, amount: i.amount,
    paid: isRecurringPaid(i.id, mk),
    taschengeld: !!i.taschengeld,
    linkIds: fundedByIncome.has(i.id) ? [i.id] : [],
    linkTip: fundedByIncome.has(i.id) ? 'Bezahlt: ' + fundedByIncome.get(i.id).join(', ') : '',
    onToggle: () => {
      // Taschengeld: Datum und tatsächlich erhaltener Betrag werden im Dialog
      // erfasst, dort auch zurücknehmen (budget-taschengeld-auszahlung.js).
      if (i.taschengeld) {
        openTaschengeldPayoutModal(month.getFullYear(), month.getMonth()+1);
        return;
      }
      const nowPaid = !isRecurringPaid(i.id, mk);
      setRecurringPaid(i.id, mk, nowPaid);
      kontostand = (kontostand || 0) + (nowPaid ? i.amount : -i.amount);
      saveKontostand();
      renderBudget();
    }
  }));
  otIncomes.forEach(e => allIncomeRows.push({
    day: e.day||1, name: e.name, amount: e.amount,
    paid: e.paid||false,
    onToggle: () => {
      e.paid = !e.paid;
      kontostand = (kontostand || 0) + (e.paid ? e.amount : -e.amount);
      saveKontostand();
      saveBudgetOnetime();
      renderBudget();
    }
  }));
  allIncomeRows.sort((a,b) => a.day - b.day);

  if (!allIncomeRows.length) {
    incomeList.innerHTML = '<div class="b-main-empty">Keine Einnahmen in diesem Monat.</div>';
  } else {
    allIncomeRows.forEach(row => {
      if (!row.paid) openIncome += row.amount;
      const nameHtml = row.linkIds && row.linkIds.length ? linkMarkHtml(row.name, row.linkIds, row.linkTip) : '';
      const rowEl = makeClickableRow(row.day, month.getMonth()+1, row.name, row.amount, '+', row.paid, row.onToggle, nameHtml);
      if (row.taschengeld && typeof addTaschengeldBreakdownButton === 'function') {
        addTaschengeldBreakdownButton(rowEl, month.getFullYear(), month.getMonth()+1);
        rowEl.title = row.paid ? 'Auszahlung ändern' : 'Taschengeld erhalten';
      }
      incomeList.appendChild(rowEl);
      // Darunter: Knopf „Taschengeld erhalten“ bzw. Abweichung vom berechneten Betrag
      if (row.taschengeld && typeof tgAppendIncomeExtra === 'function') {
        tgAppendIncomeExtra(incomeList, month.getFullYear(), month.getMonth()+1);
      }
    });
  }
  incomeTotal.innerHTML = `<span class="b-main-total-label">Offen</span><span class="b-main-total-value income">+${fmtEuro(openIncome)}</span>`;
  const incSum = document.getElementById('b-income-summary-val');
  if (incSum) incSum.textContent = '+' + fmtEuro(openIncome);

  // ── KARTE 2: Ausgaben ───
  const expenseList  = document.getElementById('b-expense-list');
  const expenseTotal = document.getElementById('b-expense-total');
  expenseList.innerHTML = '';
  let openExpTotal = 0;

  const PRIO_GROUPS = [
    {key:'must', icon:'🔴', label:'Muss'},
    {key:'need', icon:'🟡', label:'Brauche'},
    {key:'want', icon:'🟢', label:'Möchte'},
  ];

  const buildExpRows = pk => {
    const rows = [];
    recExpenses.filter(i=>(i.priority||'need')===pk).forEach(i=>rows.push({
      day:i.day||1, name: i.isAverage ? `⌀ ${i.name}` : i.name, amount:i.amount,
      paid: isRecurringPaid(i.id, mk),
      linkIds: linkedSources(i.funding),
      onToggle: () => {
        const nowPaid = !isRecurringPaid(i.id, mk);
        setRecurringPaid(i.id, mk, nowPaid);
        kontostand = (kontostand || 0) + (nowPaid ? -i.amount : i.amount);
        saveKontostand();
        renderBudget();
      }
    }));
    otExpenses.filter(e=>(e.priority||'need')===pk).forEach(e=>rows.push({
      day:e.day||1, name:e.name, amount:e.amount,
      paid: e.paid||false,
      linkIds: linkedSources(e.funding),
      onToggle: () => {
        e.paid = !e.paid;
        kontostand = (kontostand || 0) + (e.paid ? -e.amount : e.amount);
        saveKontostand();
        saveBudgetOnetime();
        renderBudget();
      }
    }));
    return rows.sort((a,b)=>a.day-b.day);
  };

  let hasExp = false;
  PRIO_GROUPS.forEach(({key,icon,label})=>{
    const rows = buildExpRows(key); if(!rows.length) return; hasExp = true;
    const gh = document.createElement('div'); gh.className = 'b-main-group-head';
    gh.innerHTML = `<span>${icon}</span><span>${label}</span>`;
    expenseList.appendChild(gh);
    rows.forEach(row=>{
      if (!row.paid) openExpTotal += row.amount;
      const nameHtml = row.linkIds.length ? linkMarkHtml(row.name, row.linkIds, 'Bezahlt mit ' + row.linkIds.map(incomeNameById).join(', ')) : '';
      expenseList.appendChild(makeClickableRow(row.day, month.getMonth()+1, row.name, row.amount, '-', row.paid, row.onToggle, nameHtml));
    });
  });

  if(!hasExp) expenseList.innerHTML = '<div class="b-main-empty">Keine Ausgaben in diesem Monat.</div>';
  expenseTotal.innerHTML = `<span class="b-main-total-label">Offen</span><span class="b-main-total-value expense">-${fmtEuro(openExpTotal)}</span>`;
  const expSum = document.getElementById('b-expense-summary-val');
  if (expSum) expSum.textContent = '-' + fmtEuro(openExpTotal);

  // ── KARTE 3: Verfügbar — zeigt dieselbe Zeitachsen-Berechnung wie der Status ───
  const freeContent = document.getElementById('b-free-content');
  const freeSummary = document.getElementById('b-free-summary-val');
  freeContent.innerHTML = '';

  if (kontostand === null) {
    freeContent.innerHTML = '<div class="b-main-empty" style="padding:12px 0;">Kein Kontostand gesetzt.</div>';
    if (freeSummary) { freeSummary.textContent = '—'; freeSummary.className = 'b-mcs-value'; }
  } else {
    // Dieselbe Berechnung wie calcFinancialStatus — Zeitachse mit offenen Einnahmen
    const cov = budgetCoverage(mk, recItems);
    const vbl    = cov.all.end;
    const fmt    = v => fmtEuro(v).replace(' €', '');
    const fmtAbs = v => fmtEuro(Math.abs(v)).replace(' €', '');
    const mm     = String(month.getMonth() + 1).padStart(2, '0');
    const mustOk = cov.must.min >= 0, needOk = mustOk && cov.need.min >= 0;

    // Prioritätszeilen: offene Summe + ob sie rechtzeitig gedeckt ist
    const prioRow = (amount, dot, label, state, c) => amount > 0
      ? `<div class="b-free-prio-row">
           <span class="b-free-prio-dot ${dot}"></span>
           <span class="b-free-prio-label">${label}</span>
           <span class="b-free-prio-amt">-${fmt(amount)} €</span>
           <span class="b-free-prio-after ${state}">${state === 'ok' ? 'gedeckt' : state === 'bad' ? '-' + fmtAbs(c.min) + ' €' : '–'}</span>
         </div>` : '';
    const mustRow = prioRow(cov.openMust, 'must', 'Muss-Ausgaben', mustOk ? 'ok' : 'bad', cov.must);
    const needRow = prioRow(cov.openNeed, 'need', 'Brauche-Ausgaben', !mustOk ? 'neutral' : needOk ? 'ok' : 'bad', cov.need);
    const wantRow = prioRow(cov.openWant, 'want', 'Möchte-Ausgaben', !needOk ? 'neutral' : cov.all.min >= 0 ? 'ok' : 'bad', cov.all);
    const incomeRow = cov.openIncome > 0
      ? `<div class="b-free-row">
           <span class="b-free-label">Offene Einnahmen</span>
           <span class="b-free-val income">+${fmt(cov.openIncome)} €</span>
         </div>` : '';
    // Tiefster Stand nur zeigen, wenn er vom Kontostand abweicht
    const lowRow = cov.all.minDay
      ? `<div class="b-free-row">
           <span class="b-free-label">Tiefster Stand (${String(cov.all.minDay).padStart(2, '0')}.${mm}.)</span>
           <span class="b-free-val ${cov.all.min<0?'expense':''}">${cov.all.min<0?'-':'+'}${fmtAbs(cov.all.min)} €</span>
         </div>` : '';

    freeContent.innerHTML = `
      <div class="b-free-row">
        <span class="b-free-label">Kontostand</span>
        <span class="b-free-val ${kontostand<0?'expense':''}">${kontostand<0?'':'+'}${fmt(kontostand)} €</span>
      </div>
      ${incomeRow}${mustRow}${needRow}${wantRow}
      <div class="b-free-divider"></div>
      ${lowRow}
      <div class="b-free-row b-free-row-total">
        <span class="b-free-label-big">Am Monatsende</span>
        <span class="b-free-val-big ${vbl<0?'expense':'income'}">${vbl<0?'-':'+'}${fmtAbs(vbl)} €</span>
      </div>`;

    if (freeSummary) {
      freeSummary.textContent = (vbl<0?'-':'+')+fmtAbs(vbl)+' €';
      freeSummary.className = 'b-mcs-value '+(vbl<0?'expense':'income');
    }
  }
}

// =========================
// COMPACT SUMMARY CARD TOGGLES — unified group
// Alle drei Karten öffnen/schließen gleichzeitig.
// Zustand wird in localStorage gespeichert.
// =========================

const MAIN_CARDS_OPEN_KEY = 'budgetMainCardsOpen';

function setMainCardsOpen(open) {
  const details = ['bmc-income-detail','bmc-expense-detail','bmc-free-detail'];
  const arrows  = document.querySelectorAll('.b-main-card-summary .b-mcs-arrow');
  details.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = open ? 'block' : 'none';
  });
  arrows.forEach(a => { a.textContent = open ? '▲' : '▼'; });
  DB.set(MAIN_CARDS_OPEN_KEY, open);
  if (typeof markMainCardRoom === 'function') markMainCardRoom();
}

// Freier Platz in den Detailbereichen der Einnahmen- und Verfügbar-Karte:
// setzt data-room="yes"/"no" (nur bei geöffneten Karten). Themes können damit
// dekorative Zeichnungen NUR in schon vorhandenen leeren Platz setzen, ohne
// Karten zu vergrößern (Cozy: css/theme-cozy.css, Doodles). Einnahmen: unten
// muss mindestens 80 px frei sein, Verfügbar: die Karte muss breit genug sein
// (rechts neben den kurzen Zeilen ist dort meist leer).
function markMainCardRoom() {
  ['income', 'free'].forEach(k => {
    const d = document.getElementById('bmc-' + k + '-detail');
    if (!d) return;
    if (getComputedStyle(d).display === 'none') { delete d.dataset.room; return; }
    let room;
    if (k === 'income') {
      const cs = getComputedStyle(d);
      let used = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      [...d.children].forEach(c => { used += c.offsetHeight; });
      room = d.clientHeight - used >= 80;
    } else {
      room = d.clientWidth >= 320;
    }
    d.dataset.room = room ? 'yes' : 'no';
  });
}

function initSummaryCardToggles() {
  // Apply saved state (default: closed)
  const isOpen = DB.get(MAIN_CARDS_OPEN_KEY, false);
  setMainCardsOpen(isOpen);

  // Platz neu messen, wenn sich Inhalt oder Größe der Karten ändert
  if (typeof ResizeObserver !== 'undefined' && !window._bmcRoomObserver) {
    let queued = false;
    window._bmcRoomObserver = new ResizeObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; markMainCardRoom(); });
    });
    ['budget-main-cards', 'b-income-list', 'b-income-total', 'b-free-content', 'b-status-inner',
     'bmc-income-detail', 'bmc-free-detail'].forEach(id => {
      const el = document.getElementById(id);
      if (el) window._bmcRoomObserver.observe(el);
    });
  }

  document.querySelectorAll('.b-main-card-summary').forEach(btn => {
    if (btn._summaryBound) return;
    btn._summaryBound = true;
    btn.addEventListener('click', () => {
      const currentlyOpen = DB.get(MAIN_CARDS_OPEN_KEY, false);
      setMainCardsOpen(!currentlyOpen);
    });
  });
}

// =========================
// INLINE CARD CONTENT TOGGLES — persistent state, default collapsed
// =========================

const CARD_OPEN_KEYS = {
  'budget-recurring-list': 'budgetCardOpen_recurring',
  'budget-onetime-list':   'budgetCardOpen_onetime',
  'budget-goals-list':     'budgetCardOpen_goals',
};

function initCardInlineToggles() {
  document.querySelectorAll('.b-card-toggle-btn').forEach(btn => {
    if (btn._cardToggleBound) return;
    btn._cardToggleBound = true;

    const targetId  = btn.dataset.target;
    const storageKey = CARD_OPEN_KEYS[targetId] || null;

    // Apply saved state (default: collapsed = false)
    const isOpen = storageKey ? DB.get(storageKey, false) : false;
    const list   = document.getElementById(targetId);
    const arrow  = btn.querySelector('.b-card-arrow');
    if (list)  list.style.display  = isOpen ? 'block' : 'none';
    if (arrow) arrow.textContent   = isOpen ? '▼' : '▶';

    btn.addEventListener('click', () => {
      const nowOpen = list.style.display === 'none';
      list.style.display = nowOpen ? 'block' : 'none';
      if (arrow) arrow.textContent = nowOpen ? '▼' : '▶';
      if (storageKey) DB.set(storageKey, nowOpen);
    });
  });
}

// =========================
// ONE-TIME LIST
// =========================

function renderOnetimeList(mk) {
  const onetimeList = document.getElementById('budget-onetime-list');
  onetimeList.innerHTML = '';
  const otEntries = budgetOnetime.filter(e => e.monthKey === mk);
  if (!otEntries.length) { onetimeList.innerHTML = '<div class="empty-state">Keine einmaligen Buchungen in diesem Monat.</div>'; return; }
  function renderOtGroup(entries, type) {
    if (!entries.length) return;
    const header = document.createElement('div'); header.className = 'b-section-label';
    header.innerHTML = `<span class="b-section-dot ${type}"></span>${type==='income'?'Einnahmen':'Ausgaben'}`;
    onetimeList.appendChild(header);
    entries.forEach(e => {
      onetimeList.appendChild(makeBudgetRow({
        name:e.name, amount:e.amount, type:e.type, priority:e.priority||'need', paid:e.paid||false,
        onEdit: ()=>openOnetimeModal(e),
        onDel: async ()=>{ if (!(await confirmBudgetDelete('Buchung', e.name))) return; deleteBudgetOnetime(e.id); renderBudget(); },
        onPaidToggle: ()=>{
          const nowPaid = !e.paid; e.paid = nowPaid;
          kontostand = (kontostand || 0) + (nowPaid ? (e.type==='income' ? e.amount : -e.amount) : (e.type==='income' ? -e.amount : e.amount));
          saveKontostand(); saveBudgetOnetime(); renderBudget();
        }
      }));
    });
  }
  renderOtGroup(otEntries.filter(e=>e.type==='income'), 'income');
  renderOtGroup(otEntries.filter(e=>e.type==='expense'),'expense');
}

// =========================
// RECURRING LIST
// =========================

function renderRecurringList(mk) {
  const prioOrder = {must:0,need:1,want:2,none:1};
  function sortByPrioDay(arr) {
    return arr.slice().sort((a,b)=>{
      const pa=prioOrder[a.priority]??1, pb=prioOrder[b.priority]??1;
      if(pa!==pb) return pa-pb;
      const da=a.freq==='monthly'?(a.day||1):(a.dateDay||1);
      const db=b.freq==='monthly'?(b.day||1):(b.dateDay||1);
      return da-db;
    });
  }
  const [mkYear, mkMonth] = mk.split('-').map(Number);
  const activeRec        = budgetRecurring.filter(r => recurringActiveInMonth(r, mkYear, mkMonth));
  const allRecIncomes    = sortByPrioDay(activeRec.filter(r=>r.type==='income'));
  const allRecExpMonthly = sortByPrioDay(activeRec.filter(r=>r.type==='expense'&&r.freq==='monthly'));
  const allRecExpYearly  = sortByPrioDay(activeRec.filter(r=>r.type==='expense'&&r.freq==='yearly'));
  // Tägliche/wöchentliche Ausgaben fehlten bisher in der Liste (zählten aber in
  // allen Berechnungen mit). Eigene Gruppe, Summe = Monats-Äquivalent wie in
  // getMonthRecurringItems(), damit sie zur Karte „Ausgaben“ passt.
  const allRecExpOften   = sortByPrioDay(activeRec.filter(r=>r.type==='expense'&&['daily','weekly','biweekly'].includes(r.freq)));
  // Taschengeld (budget-taschengeld.js) ist kein Eintrag in budgetRecurring,
  // gehört aber als monatlich berechnete Einnahme sichtbar in diese Liste.
  const tgEntry = typeof getTaschengeldMonthEntry === 'function' ? getTaschengeldMonthEntry(mkYear, mkMonth) : null;
  if (tgEntry) allRecIncomes.push(Object.assign({}, tgEntry, { freq: 'monthly' }));
  const recList = document.getElementById('budget-recurring-list');
  recList.innerHTML = '';
  if (!activeRec.length && !tgEntry) {
    recList.innerHTML = `<div class="empty-state">${budgetRecurring.length ? 'In diesem Monat gilt noch kein wiederkehrender Posten.' : 'Noch keine wiederkehrenden Posten.'}</div>`;
    return;
  }

  function renderRecSubgroup(entries, type, headerLabel, sumLabel, freqOverride, totalOf) {
    if (!entries.length) return;
    const header = document.createElement('div'); header.className = 'b-section-label';
    const dotCls = type==='income'?'income':(freqOverride==='yearly'?'expense-yearly':'expense');
    header.innerHTML = `<span class="b-section-dot ${dotCls}"></span>${headerLabel}`;
    recList.appendChild(header);
    entries.forEach(r => {
      const recPaid = isRecurringPaid(r.id, mk);
      if (r.taschengeld) {
        // Betrag kommt aus der Taschengeld-Berechnung: Bearbeiten öffnet deren
        // Einstellungen, Löschen gibt es hier nicht (Abschalten dort).
        // Nach einer markierten Auszahlung: Tag und Abweichung statt „berechnet“
        const payout = tgPayout(mkYear, mkMonth);
        const diff = tgReceiptDiff(payout);
        const chip = !payout ? 'Monatlich · berechnet'
          : `Erhalten am ${tgShortDate(payout.date)}` + (diff ? ` · berechnet ${fmtEuro(payout.calculated)} · Differenz ${fmtEuroSigned(diff)}` : '');
        recList.appendChild(makeBudgetRow({
          name: r.name, amount: r.amount, type: 'income', priority: 'none', paid: recPaid,
          subtitleHtml: `<span class="b-freq-chip monthly">${chip}</span>`,
          onEdit: () => { if (typeof openTaschengeldSettingsModal === 'function') openTaschengeldSettingsModal(mkYear, mkMonth); },
          // Gleiche Regel wie in der Einnahmen-Karte: Dialog statt Sofort-Haken
          onPaidToggle: () => openTaschengeldPayoutModal(mkYear, mkMonth)
        }));
        return;
      }
      const FREQ_LABELS = { daily: 'T\u00e4glich', weekly: 'W\u00f6chentlich', biweekly: 'Alle 2 Wochen', monthly: 'Monatlich' };
      const freqChip = r.freq==='yearly'
        ? `<span class="b-freq-chip yearly">J\u00e4hrlich \u00b7 ${r.dateDay}.${String(r.dateMonth).padStart(2,'0')}.</span>`
        : `<span class="b-freq-chip monthly">${FREQ_LABELS[r.freq] || 'Monatlich'}</span>`;
      recList.appendChild(makeBudgetRow({
        name:r.name, amount:r.amount, type:r.type, priority:r.priority||'need', paid:recPaid, subtitleHtml:freqChip,
        onEdit: ()=>openRecurringModal(r),
        onDel:  async ()=>{ if (!(await confirmBudgetDelete('Posten', r.name))) return; deleteBudgetRecurring(r.id); renderBudget(); },
        onPaidToggle: ()=>{
          const np = !recPaid; setRecurringPaid(r.id, mk, np);
          kontostand = (kontostand || 0) + (np ? (r.type==='income' ? r.amount : -r.amount) : (r.type==='income' ? -r.amount : r.amount));
          saveKontostand(); renderBudget();
        }
      }));
    });
    const total=entries.reduce((s,r)=>s+(totalOf ? totalOf(r) : r.amount),0);
    const sumRow=document.createElement('div');
    sumRow.className='b-sum-row'+(freqOverride==='yearly'?' b-sum-row-yearly':'');
    sumRow.innerHTML=`<span class="b-sum-label">${sumLabel}</span><span class="b-sum-value ${type==='income'?'income':'expense'}">${type==='income'?'+':'-'}${fmtEuro(total)}</span>`;
    recList.appendChild(sumRow);
  }
  renderRecSubgroup(allRecIncomes,   'income', 'Einnahmen','Summe Einnahmen',null);
  renderRecSubgroup(allRecExpMonthly,'expense','Monatliche Fixkosten','Monatliche Gesamtkosten','monthly');
  renderRecSubgroup(allRecExpOften,  'expense','W\u00f6chentliche Kosten','Im Monat ungef\u00e4hr','monthly',
    r => recurringMonthlyEquivalent(r));
  renderRecSubgroup(allRecExpYearly, 'expense','J\u00e4hrliche Sonderkosten','J\u00e4hrliche Sonderkosten','yearly');
  // Abo-Hinweise (budget-abos.js): doppelte Abos, ruhig oberhalb der Liste.
  if (typeof renderAboHints === 'function') renderAboHints(recList, activeRec);
}


// =========================
// LIQUIDITY FORECAST
// Uses calcMonthProjection() — same data as the status bar above.
// =========================

function renderLiquidity() {
  const container = document.getElementById('budget-liquidity');
  container.innerHTML = '';

  // Update kontostand adjust button binding (the button is in the static HTML)
  const ksBtn = document.getElementById('kontostand-edit-btn');
  if (ksBtn && !ksBtn._ksBound) { ksBtn._ksBound = true; ksBtn.addEventListener('click', openKontostandModal); }

  const proj = calcMonthProjection();

  // If no kontostand set, show prompt inside liquidity area
  if (kontostand === null) {
    container.innerHTML = `
      <div class="b-liquidity-card" style="align-items:center;justify-content:center;min-height:180px;">
        <div style="text-align:center;">
          <div class="b-liq-title" style="margin-bottom:12px;">Liquiditätsvorschau</div>
          <p style="font-size:13px;color:var(--b-warm-gray);margin-bottom:16px;">Kein Kontostand gesetzt.</p>
          <button class="budget-action-btn outlined" onclick="openKontostandModal()">Kontostand eingeben</button>
        </div>
      </div>`;
    return;
  }

  if (!proj || budgetRecurring.length === 0) {
    container.innerHTML = `
      <div class="b-liquidity-card" style="min-height:180px;">
        <div class="b-liq-header">
          <span class="b-liq-title">Liquiditätsvorschau</span>
        </div>
        <p style="font-size:13px;color:var(--b-warm-gray);padding:8px 0;">Keine wiederkehrenden Buchungen vorhanden.</p>
      </div>`;
    return;
  }

  const {
    pendingIncome, pendingExpense, endOfMonth,
    nextMonthDate, firstIncomeDay, firstIncomeName, expensesBefore,
    byPrio, totalBeforeSalary, gap, canAfford,
  } = proj;

  const card = document.createElement('div');
  card.className = 'b-liquidity-card' + (canAfford ? '' : ' warn');

  // Datum im Vorschaumonat, z. B. "01.12." — macht klar, dass es die
  // Abbuchungen des NÄCHSTEN Monats sind, nicht die schon bezahlten
  const mm = String(nextMonthDate.getMonth() + 1).padStart(2, '0');
  const fmtDay = d => `${String(d).padStart(2, '0')}.${mm}.`;

  // Ausgaben vor der ersten Einnahme, nach Fälligkeit sortiert
  const expenseGroupHTML = expensesBefore
    .filter(i => ['must','need','want'].includes(i.priority))
    .map(i => `
      <div class="b-liq-expense-item">
        <span><span class="b-liq-date">${fmtDay(i.day)}</span> ${escHtml(i.name)} ${priorityBadge(i.priority)}</span>
        <span class="expense">-${fmtEuro(i.amount)}</span>
      </div>`).join('');

  const nextMonthName = nextMonthDate.toLocaleDateString('de-DE', {month:'long'});
  const beforeLabel = firstIncomeName
    ? `Ausgaben bis zur ersten Einnahme (${escHtml(firstIncomeName)}, ${fmtDay(firstIncomeDay)})`
    : `Ausgaben im ${nextMonthName} (keine Einnahme geplant)`;

  card.innerHTML = `
    <div class="b-liq-header">
      <span class="b-liq-title">Liquiditätsvorschau &middot; ${nextMonthName}</span>
      <span class="b-liq-badge ${canAfford ? 'ok' : 'warn'}">${canAfford ? '✓ Ausreichend' : '⚠ Puffer fehlt'}</span>
    </div>
    <div class="b-liq-row">
      <span class="b-liq-row-label">Du startest mit</span>
      <span class="b-liq-row-value ${endOfMonth >= 0 ? 'income' : 'expense'}">${fmtEuroSigned(endOfMonth)}</span>
    </div>
    <div class="b-liq-row">
      <span class="b-liq-row-label">${beforeLabel}</span>
      <span class="b-liq-row-value expense">-${fmtEuro(totalBeforeSalary)}</span>
    </div>
    ${expenseGroupHTML ? `<div class="b-liq-expense-list">${expenseGroupHTML}</div>` : ''}
    <div class="b-liq-divider"></div>
    <div class="b-liq-total-row">
      <span class="b-liq-total-label">${canAfford ? 'Puffer nach Ausgaben' : 'Fehlender Betrag'}</span>
      <span class="b-liq-total-value ${canAfford ? 'income' : 'expense'}">${fmtEuroSigned(gap)}</span>
    </div>`;

  container.appendChild(card);
}

// =========================
// FINANZGARTEN
// =========================

// =============================================================
// FINANZBAUM — eigene konfigurierbare Wachstumsstufen
// Standardwerte; überschreibbar per Modal → localStorage
// =============================================================

const FINANZBAUM_DEFAULT_LEVELS = [
  { min: 0,    label: 'Münze im Boden', stage: 'seed'        },
  { min: 250,  label: 'Geldspross',     stage: 'sprout'      },
  { min: 500,  label: 'Münzpflanze',    stage: 'small_plant' },
  { min: 1000, label: 'Kleiner Geldbaum', stage: 'medium_plant'},
  { min: 2000, label: 'Großer Geldbaum',  stage: 'large_plant' },
  { min: 3000, label: 'Blühender Geldbaum', stage: 'flowering' },
];

// Lädt konfigurierte Stufen aus localStorage, oder Defaults
function getTreeLevels() {
  const saved = DB.get('finanzbaumLevels', null);
  if (!saved || !Array.isArray(saved) || saved.length !== 6) return FINANZBAUM_DEFAULT_LEVELS;
  // Merge saved mins with fixed labels/stages
  return FINANZBAUM_DEFAULT_LEVELS.map((def, i) => ({
    ...def,
    min: typeof saved[i] === 'number' ? saved[i] : def.min,
  }));
}

function getTreeStage(ks) {
  const levels = getTreeLevels();
  if (ks === null || ks < 0) return levels[0];
  return stageFromThresholds(ks, levels);
}

// Alias für Mini-Bar-Rendering (braucht alle Level)
function getGardenTreeLevels() { return getTreeLevels(); }

// =============================================================
// FINANZBAUM SVGs — 6 eigene Stufen, Münzbaum-Thema
// Erkennbar: Münzen als Blätter/Früchte, goldene Akzente
// Stil: cozy, handgezeichnet, klar anders als Sparziel-Pflanzen
// =============================================================

const FINANZBAUM_SVGS = {
  seed:    `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs><radialGradient id="gc" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFE870"/><stop offset="50%" stop-color="#F5C518"/><stop offset="100%" stop-color="#C07C00"/></radialGradient></defs>
<ellipse cx="40" cy="68" rx="22" ry="6" fill="#C8A058" opacity=".3"/>
<path d="M22 65 Q40 57 58 65 Q48 72 40 73 Q32 72 22 65Z" fill="#B8883A"/>
<path d="M26 64 Q40 57 54 64 Q45 70 40 71 Q35 70 26 64Z" fill="#C89848"/>
<ellipse cx="40" cy="57" rx="11" ry="3.5" fill="#9A7020" opacity=".32"/>
<circle cx="40" cy="49" r="12" fill="url(#gc)"/>
<circle cx="40" cy="49" r="9.5" fill="none" stroke="#C8A010" stroke-width="1.2" opacity=".5"/>
<text x="40" y="53.5" text-anchor="middle" font-size="11" fill="#8A6008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="35" cy="44" rx="3.5" ry="2" fill="white" opacity=".4" transform="rotate(-25 35 44)"/>
<path d="M30 59 Q40 54 50 59 L50 64 Q40 68 30 64Z" fill="#B8883A"/>
</svg>`,
  sprout:    `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs><radialGradient id="gc" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFE870"/><stop offset="50%" stop-color="#F5C518"/><stop offset="100%" stop-color="#C07C00"/></radialGradient></defs>
<ellipse cx="40" cy="70" rx="20" ry="5" fill="#C8A058" opacity=".28"/>
<path d="M24 67 Q40 59 56 67 Q47 73 40 74 Q33 73 24 67Z" fill="#B8883A"/>
<path d="M28 66 Q40 59 52 66 Q44 72 40 73 Q36 72 28 66Z" fill="#C89848"/>
<path d="M40 65 Q39 55 40 38" stroke="#5A9C28" stroke-width="3.5" stroke-linecap="round" fill="none"/>
<path d="M39 54 Q29 50 27 41 Q36 40 39 50" fill="#6AA83A"/>
<path d="M41 50 Q51 46 53 37 Q44 36 41 46" fill="#7AC840" opacity=".9"/>
<circle cx="40" cy="34" r="9" fill="url(#gc)"/>
<circle cx="40" cy="34" r="7" fill="none" stroke="#C8A010" stroke-width="1" opacity=".5"/>
<text x="40" y="38" text-anchor="middle" font-size="7.5" fill="#8A6008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="35" cy="29" rx="2.8" ry="1.6" fill="white" opacity=".42" transform="rotate(-20 35 29)"/>
</svg>`,
  small_plant:    `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="gc" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFE870"/><stop offset="50%" stop-color="#F5C518"/><stop offset="100%" stop-color="#C07C00"/></radialGradient>
<radialGradient id="gl" cx="40%" cy="30%" r="70%"><stop offset="0%" stop-color="#90D855"/><stop offset="100%" stop-color="#4A9020"/></radialGradient>
</defs>
<ellipse cx="40" cy="71" rx="21" ry="5.5" fill="#C8A058" opacity=".28"/>
<path d="M22 68 Q40 60 58 68 Q48 74 40 75 Q32 74 22 68Z" fill="#B8883A"/>
<path d="M26 67 Q40 60 54 67 Q46 73 40 74 Q34 73 26 67Z" fill="#C89848"/>
<path d="M40 67 Q39 57 40 44" stroke="#4A8820" stroke-width="4" stroke-linecap="round" fill="none"/>
<path d="M39 57 Q26 52 24 42 Q35 40 39 52" fill="url(#gl)"/>
<path d="M41 52 Q54 47 56 37 Q45 35 41 47" fill="url(#gl)" opacity=".88"/>
<path d="M39 47 Q29 39 31 29 Q40 29 39 40" fill="url(#gl)" opacity=".8"/>
<path d="M41 43 Q51 35 53 25 Q43 25 41 36" fill="url(#gl)" opacity=".8"/>
<line x1="39" y1="56" x2="25" y2="49" stroke="#4A8820" stroke-width="2" stroke-linecap="round"/>
<circle cx="22" cy="47" r="9" fill="url(#gc)"/>
<circle cx="22" cy="47" r="7" fill="none" stroke="#D0A808" stroke-width="1" opacity=".52"/>
<text x="22" y="51" text-anchor="middle" font-size="7.5" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="17" cy="42" rx="2.8" ry="1.6" fill="white" opacity=".4" transform="rotate(-22 17 42)"/>
<line x1="41" y1="51" x2="55" y2="44" stroke="#4A8820" stroke-width="2" stroke-linecap="round"/>
<circle cx="58" cy="42" r="9" fill="url(#gc)"/>
<circle cx="58" cy="42" r="7" fill="none" stroke="#D0A808" stroke-width="1" opacity=".52"/>
<text x="58" y="46" text-anchor="middle" font-size="7.5" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="53" cy="37" rx="2.8" ry="1.6" fill="white" opacity=".4" transform="rotate(-22 53 37)"/>
<circle cx="40" cy="26" r="10" fill="url(#gc)"/>
<circle cx="40" cy="26" r="7.5" fill="none" stroke="#D0A808" stroke-width="1" opacity=".52"/>
<text x="40" y="30.5" text-anchor="middle" font-size="8" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="34" cy="21" rx="3.2" ry="1.8" fill="white" opacity=".42" transform="rotate(-22 34 21)"/>
</svg>`,
  medium_plant:    `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="gc" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFE870"/><stop offset="50%" stop-color="#F5C518"/><stop offset="100%" stop-color="#C07C00"/></radialGradient>
<radialGradient id="gk" cx="40%" cy="30%" r="70%"><stop offset="0%" stop-color="#90D855"/><stop offset="100%" stop-color="#3A8010"/></radialGradient>
<radialGradient id="gt" cx="30%" cy="20%" r="80%"><stop offset="0%" stop-color="#C8924A"/><stop offset="100%" stop-color="#7A4A18"/></radialGradient>
</defs>
<ellipse cx="40" cy="73" rx="24" ry="6" fill="#C8A058" opacity=".28"/>
<path d="M19 69 Q40 60 61 69 Q50 77 40 78 Q30 77 19 69Z" fill="#B8883A"/>
<path d="M23 68 Q40 61 57 68 Q47 75 40 76 Q33 75 23 68Z" fill="#C89848"/>
<path d="M39 68 Q37 57 38 45 Q39 35 40 25" stroke="url(#gt)" stroke-width="7" stroke-linecap="round" fill="none"/>
<path d="M41 68 Q40 57 40 45 Q40 35 41 25" stroke="#C8924A" stroke-width="3.5" stroke-linecap="round" fill="none" opacity=".38"/>
<path d="M38 52 Q26 47 21 37" stroke="url(#gt)" stroke-width="4.5" stroke-linecap="round" fill="none"/>
<path d="M40 46 Q53 41 57 31" stroke="url(#gt)" stroke-width="4.5" stroke-linecap="round" fill="none"/>
<path d="M39 38 Q29 30 30 20" stroke="url(#gt)" stroke-width="3.5" stroke-linecap="round" fill="none"/>
<path d="M41 34 Q50 26 51 16" stroke="url(#gt)" stroke-width="3.5" stroke-linecap="round" fill="none"/>
<ellipse cx="18" cy="32" rx="14" ry="10" fill="url(#gk)" opacity=".88"/>
<ellipse cx="60" cy="27" rx="13" ry="10" fill="url(#gk)" opacity=".88"/>
<ellipse cx="26" cy="16" rx="13" ry="9" fill="url(#gk)" opacity=".88"/>
<ellipse cx="40" cy="12" rx="16" ry="10" fill="url(#gk)"/>
<ellipse cx="52" cy="14" rx="11" ry="8" fill="url(#gk)" opacity=".85"/>
<ellipse cx="24" cy="26" rx="6" ry="3.5" fill="#F0C820" opacity=".68" transform="rotate(-28 24 26)"/>
<ellipse cx="54" cy="21" rx="6" ry="3.5" fill="#F0C820" opacity=".68" transform="rotate(26 54 21)"/>
<circle cx="15" cy="28" r="9" fill="url(#gc)"/>
<circle cx="15" cy="28" r="7" fill="none" stroke="#D0A808" stroke-width="1" opacity=".55"/>
<text x="15" y="32.5" text-anchor="middle" font-size="7.5" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="9" cy="23" rx="2.8" ry="1.6" fill="white" opacity=".42" transform="rotate(-22 9 23)"/>
<circle cx="63" cy="23" r="9" fill="url(#gc)"/>
<circle cx="63" cy="23" r="7" fill="none" stroke="#D0A808" stroke-width="1" opacity=".55"/>
<text x="63" y="27.5" text-anchor="middle" font-size="7.5" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="57" cy="18" rx="2.8" ry="1.6" fill="white" opacity=".42" transform="rotate(-22 57 18)"/>
<circle cx="25" cy="12" r="8.5" fill="url(#gc)"/>
<text x="25" y="16" text-anchor="middle" font-size="7" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="20" cy="8" rx="2.6" ry="1.5" fill="white" opacity=".4" transform="rotate(-22 20 8)"/>
<circle cx="55" cy="10" r="8.5" fill="url(#gc)"/>
<text x="55" y="14" text-anchor="middle" font-size="7" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<circle cx="40" cy="8" r="10" fill="url(#gc)"/>
<circle cx="40" cy="8" r="7.5" fill="none" stroke="#D0A808" stroke-width="1.2" opacity=".55"/>
<text x="40" y="12.5" text-anchor="middle" font-size="8" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="34" cy="4" rx="3.2" ry="1.8" fill="white" opacity=".44" transform="rotate(-22 34 4)"/>
</svg>`,
  large_plant:    `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="gc" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFE870"/><stop offset="50%" stop-color="#F5C518"/><stop offset="100%" stop-color="#C07C00"/></radialGradient>
<radialGradient id="gk" cx="40%" cy="30%" r="70%"><stop offset="0%" stop-color="#94DC58"/><stop offset="100%" stop-color="#38800E"/></radialGradient>
<radialGradient id="gt" cx="30%" cy="20%" r="80%"><stop offset="0%" stop-color="#D09A50"/><stop offset="100%" stop-color="#7A4A18"/></radialGradient>
</defs>
<ellipse cx="40" cy="74" rx="26" ry="6.5" fill="#C8A058" opacity=".3"/>
<path d="M16 70 Q40 61 64 70 Q52 78 40 80 Q28 78 16 70Z" fill="#B8883A"/>
<path d="M20 69 Q40 62 60 69 Q49 76 40 77 Q31 76 20 69Z" fill="#C89848"/>
<path d="M38 70 Q36 58 37 44 Q38 32 39 20" stroke="url(#gt)" stroke-width="9" stroke-linecap="round" fill="none"/>
<path d="M43 70 Q42 58 41 44 Q40 32 41 20" stroke="#C8924A" stroke-width="4.5" stroke-linecap="round" fill="none" opacity=".38"/>
<path d="M37 55 Q22 48 16 36" stroke="url(#gt)" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M41 48 Q56 41 62 29" stroke="url(#gt)" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M38 42 Q22 33 22 20" stroke="url(#gt)" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M42 38 Q57 29 56 16" stroke="url(#gt)" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M38 30 Q29 22 31 12" stroke="url(#gt)" stroke-width="3.5" stroke-linecap="round" fill="none"/>
<path d="M42 27 Q50 19 50 9" stroke="url(#gt)" stroke-width="3.5" stroke-linecap="round" fill="none"/>
<ellipse cx="40" cy="22" rx="32" ry="21" fill="url(#gk)" opacity=".52"/>
<ellipse cx="13" cy="31" rx="17" ry="12" fill="url(#gk)" opacity=".86"/>
<ellipse cx="65" cy="25" rx="16" ry="12" fill="url(#gk)" opacity=".86"/>
<ellipse cx="19" cy="17" rx="15" ry="11" fill="url(#gk)" opacity=".88"/>
<ellipse cx="58" cy="13" rx="14" ry="10" fill="url(#gk)" opacity=".88"/>
<ellipse cx="40" cy="10" rx="18" ry="11" fill="url(#gk)"/>
<ellipse cx="18" cy="26" rx="8" ry="4.5" fill="#F0C820" opacity=".7" transform="rotate(-30 18 26)"/>
<ellipse cx="60" cy="20" rx="8" ry="4.5" fill="#F0C820" opacity=".7" transform="rotate(28 60 20)"/>
<ellipse cx="22" cy="15" rx="7" ry="4" fill="#F8D840" opacity=".65" transform="rotate(-22 22 15)"/>
<ellipse cx="56" cy="11" rx="7" ry="4" fill="#F8D840" opacity=".65" transform="rotate(20 56 11)"/>
<ellipse cx="36" cy="8" rx="6" ry="3.5" fill="#F0C820" opacity=".62" transform="rotate(-12 36 8)"/>
<ellipse cx="46" cy="7" rx="6" ry="3.5" fill="#F0C820" opacity=".62" transform="rotate(12 46 7)"/>
<circle cx="11" cy="26" r="10" fill="url(#gc)"/>
<circle cx="11" cy="26" r="7.5" fill="none" stroke="#D0A808" stroke-width="1.2" opacity=".58"/>
<text x="11" y="30.5" text-anchor="middle" font-size="8" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="5" cy="20" rx="3.2" ry="1.8" fill="white" opacity=".44" transform="rotate(-22 5 20)"/>
<circle cx="67" cy="20" r="10" fill="url(#gc)"/>
<circle cx="67" cy="20" r="7.5" fill="none" stroke="#D0A808" stroke-width="1.2" opacity=".58"/>
<text x="67" y="24.5" text-anchor="middle" font-size="8" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="61" cy="14" rx="3.2" ry="1.8" fill="white" opacity=".44" transform="rotate(-22 61 14)"/>
<circle cx="17" cy="13" r="9.5" fill="url(#gc)"/>
<text x="17" y="17.5" text-anchor="middle" font-size="7.5" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="11" cy="8" rx="3" ry="1.7" fill="white" opacity=".42" transform="rotate(-22 11 8)"/>
<circle cx="57" cy="8" r="9.5" fill="url(#gc)"/>
<text x="57" y="12.5" text-anchor="middle" font-size="7.5" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<circle cx="32" cy="6" r="9" fill="url(#gc)"/>
<text x="32" y="10.5" text-anchor="middle" font-size="7" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<circle cx="50" cy="5" r="9" fill="url(#gc)"/>
<text x="50" y="9.5" text-anchor="middle" font-size="7" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<circle cx="40" cy="5" r="11" fill="url(#gc)"/>
<circle cx="40" cy="5" r="8" fill="none" stroke="#D0A808" stroke-width="1.2" opacity=".58"/>
<text x="40" y="9.5" text-anchor="middle" font-size="8.5" fill="#7A5008" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="33" cy="1" rx="3.5" ry="2" fill="white" opacity=".46" transform="rotate(-22 33 1)"/>
<path d="M4 42 L5.2 38 L6.4 42 L5.2 46Z" fill="#FFE040" opacity=".8"/>
<path d="M75 36 L76.2 32 L77.4 36 L76.2 40Z" fill="#FFE040" opacity=".78"/>
<circle cx="4" cy="50" r="2.2" fill="#FFE566" opacity=".65"/>
<circle cx="76" cy="44" r="2.2" fill="#FFE566" opacity=".62"/>
</svg>`,
  flowering:    `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="gc" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFF090"/><stop offset="45%" stop-color="#F5C518"/><stop offset="100%" stop-color="#B87800"/></radialGradient>
<radialGradient id="gk" cx="40%" cy="28%" r="70%"><stop offset="0%" stop-color="#98E060"/><stop offset="100%" stop-color="#368010"/></radialGradient>
<radialGradient id="gt" cx="28%" cy="18%" r="78%"><stop offset="0%" stop-color="#D4A050"/><stop offset="100%" stop-color="#6A3808"/></radialGradient>
</defs>
<ellipse cx="40" cy="76" rx="28" ry="6" fill="#C8A058" opacity=".28"/>
<path d="M15 72 Q40 63 65 72 Q52 80 40 80 Q28 80 15 72Z" fill="#B8883A"/>
<path d="M19 71 Q40 63 61 71 Q49 78 40 79 Q31 78 19 71Z" fill="#C89848"/>
<ellipse cx="28" cy="75" rx="6" ry="3" fill="#F0C820" opacity=".62"/>
<ellipse cx="52" cy="75" rx="5" ry="2.8" fill="#F0C820" opacity=".58"/>
<ellipse cx="40" cy="77" rx="4" ry="2.2" fill="#F5CC30" opacity=".55"/>
<path d="M38 72 Q36 60 37 47 Q38 36 39 22" stroke="url(#gt)" stroke-width="10" stroke-linecap="round" fill="none"/>
<path d="M44 72 Q43 60 42 47 Q41 36 42 22" stroke="#C8924A" stroke-width="5" stroke-linecap="round" fill="none" opacity=".35"/>
<path d="M37 50 Q34 45 36 40" stroke="#C08030" stroke-width="1.5" fill="none" opacity=".3" stroke-linecap="round"/>
<path d="M43 46 Q41 41 43 36" stroke="#C08030" stroke-width="1.2" fill="none" opacity=".25" stroke-linecap="round"/>
<path d="M37 57 Q21 50 15 37" stroke="url(#gt)" stroke-width="7" stroke-linecap="round" fill="none"/>
<path d="M42 50 Q57 43 63 30" stroke="url(#gt)" stroke-width="7" stroke-linecap="round" fill="none"/>
<path d="M37 44 Q20 35 21 21" stroke="url(#gt)" stroke-width="5.5" stroke-linecap="round" fill="none"/>
<path d="M43 40 Q59 31 57 17" stroke="url(#gt)" stroke-width="5.5" stroke-linecap="round" fill="none"/>
<path d="M38 33 Q27 23 29 11" stroke="url(#gt)" stroke-width="4" stroke-linecap="round" fill="none"/>
<path d="M43 30 Q52 20 52 8" stroke="url(#gt)" stroke-width="4" stroke-linecap="round" fill="none"/>
<ellipse cx="40" cy="26" rx="34" ry="24" fill="url(#gk)" opacity=".48"/>
<ellipse cx="12" cy="32" rx="18" ry="13" fill="url(#gk)" opacity=".84"/>
<ellipse cx="66" cy="27" rx="17" ry="13" fill="url(#gk)" opacity=".84"/>
<ellipse cx="17" cy="18" rx="16" ry="12" fill="url(#gk)" opacity=".88"/>
<ellipse cx="62" cy="14" rx="15" ry="11" fill="url(#gk)" opacity=".88"/>
<ellipse cx="40" cy="12" rx="20" ry="13" fill="url(#gk)"/>
<ellipse cx="14" cy="28" rx="9" ry="5" fill="#90C840" opacity=".6" transform="rotate(-28 14 28)"/>
<ellipse cx="64" cy="24" rx="9" ry="5" fill="#90C840" opacity=".6" transform="rotate(24 64 24)"/>
<ellipse cx="20" cy="15" rx="8" ry="4.5" fill="#A8D848" opacity=".55" transform="rotate(-20 20 15)"/>
<ellipse cx="59" cy="11" rx="8" ry="4.5" fill="#A8D848" opacity=".55" transform="rotate(18 59 11)"/>
<ellipse cx="36" cy="7" rx="7" ry="4" fill="#B8E050" opacity=".5" transform="rotate(-10 36 7)"/>
<ellipse cx="46" cy="6" rx="7" ry="4" fill="#B8E050" opacity=".5" transform="rotate(10 46 6)"/>
<circle cx="10" cy="28" r="10.5" fill="url(#gc)"/>
<circle cx="10" cy="28" r="8" fill="none" stroke="#E8B800" stroke-width="1.4" opacity=".62"/>
<text x="10" y="32.5" text-anchor="middle" font-size="8" fill="#7A4C00" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="3" cy="22" rx="3.5" ry="2" fill="white" opacity=".45" transform="rotate(-22 3 22)"/>
<circle cx="68" cy="23" r="10.5" fill="url(#gc)"/>
<circle cx="68" cy="23" r="8" fill="none" stroke="#E8B800" stroke-width="1.4" opacity=".62"/>
<text x="68" y="27.5" text-anchor="middle" font-size="8" fill="#7A4C00" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="61" cy="17" rx="3.5" ry="2" fill="white" opacity=".45" transform="rotate(-22 61 17)"/>
<circle cx="17" cy="14" r="9.5" fill="url(#gc)"/>
<circle cx="17" cy="14" r="7" fill="none" stroke="#E8B800" stroke-width="1.2" opacity=".58"/>
<text x="17" y="18.5" text-anchor="middle" font-size="7.5" fill="#7A4C00" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="11" cy="9" rx="3" ry="1.7" fill="white" opacity=".42" transform="rotate(-22 11 9)"/>
<circle cx="60" cy="10" r="9.5" fill="url(#gc)"/>
<circle cx="60" cy="10" r="7" fill="none" stroke="#E8B800" stroke-width="1.2" opacity=".58"/>
<text x="60" y="14.5" text-anchor="middle" font-size="7.5" fill="#7A4C00" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="54" cy="5" rx="3" ry="1.7" fill="white" opacity=".42" transform="rotate(-22 54 5)"/>
<circle cx="30" cy="8" r="9" fill="url(#gc)"/>
<text x="30" y="12.5" text-anchor="middle" font-size="7" fill="#7A4C00" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="24" cy="3" rx="2.8" ry="1.6" fill="white" opacity=".4" transform="rotate(-22 24 3)"/>
<circle cx="52" cy="7" r="9" fill="url(#gc)"/>
<text x="52" y="11.5" text-anchor="middle" font-size="7" fill="#7A4C00" font-weight="700" font-family="Georgia,serif">€</text>
<circle cx="40" cy="5" r="11" fill="url(#gc)"/>
<circle cx="40" cy="5" r="8.5" fill="none" stroke="#F0C800" stroke-width="1.8" opacity=".68"/>
<text x="40" y="9.5" text-anchor="middle" font-size="8.5" fill="#7A4C00" font-weight="700" font-family="Georgia,serif">€</text>
<ellipse cx="33" cy="1" rx="3.8" ry="2.2" fill="white" opacity=".48" transform="rotate(-22 33 1)"/>
<path d="M3 44 L4.4 39.5 L5.8 44 L4.4 48.5Z" fill="#FFE040" opacity=".86"/>
<path d="M4.4 38 L9.4 44 L4.4 50 L-0.6 44Z" fill="#FFEE80" opacity=".5" transform="rotate(45 4.4 44)"/>
<path d="M75 38 L76.4 33.5 L77.8 38 L76.4 42.5Z" fill="#FFE040" opacity=".84"/>
<path d="M76.4 32 L81.4 38 L76.4 44 L71.4 38Z" fill="#FFEE80" opacity=".48" transform="rotate(45 76.4 38)"/>
<path d="M5 20 L6.1 16.4 L7.2 20 L6.1 23.6Z" fill="#FFD820" opacity=".76"/>
<path d="M74 15 L75.1 11.4 L76.2 15 L75.1 18.6Z" fill="#FFD820" opacity=".74"/>
<circle cx="4" cy="52" r="2.2" fill="#FFE566" opacity=".68"/>
<circle cx="76" cy="46" r="2.2" fill="#FFE566" opacity=".65"/>
<circle cx="5" cy="28" r="1.8" fill="#FFF0A0" opacity=".62"/>
<circle cx="75" cy="22" r="1.8" fill="#FFF0A0" opacity=".6"/>
</svg>`,
};

function buildFinanzbaumSvg(stage) {
  // RPG-Stil: Schatzhort statt Münzbaum (js/budget-schatzkammer.js)
  if (typeof isTreasureStyle === 'function' && isTreasureStyle()) return HOARD_SVGS[stage] || HOARD_SVGS.seed;
  return FINANZBAUM_SVGS[stage] || FINANZBAUM_SVGS.seed;
}
const GOAL_STAGE_THRESHOLDS = [
  { min: 0,   stage: 'seed' },
  { min: 20,  stage: 'sprout' },
  { min: 40,  stage: 'small_plant' },
  { min: 60,  stage: 'medium_plant' },
  { min: 80,  stage: 'large_plant' },
  { min: 100, stage: 'flowering' },
];
function getGoalStage(pct) {
  return stageFromThresholds(pct, GOAL_STAGE_THRESHOLDS).stage;
}

// Plant-type emoji map
const PLANT_EMOJIS = {
  sunflower:     '🌻',
  cactus:        '🌵',
  bonsai:        '🌳',
  potplant:      '🪴',
  cherryblossom: '🌸',
};
const PLANT_NAMES = {
  sunflower:     'Sonnenblume',
  cactus:        'Kaktus',
  bonsai:        'Bonsai',
  potplant:      'Zimmerpflanze',
  cherryblossom: 'Kirschblüte',
};
// Theme-abhängige Anzeige: im RPG-Stil Schatz-Symbole/-Namen
// (TREASURE_EMOJIS/TREASURE_NAMES, js/budget-schatzkammer.js). Gespeichert
// bleibt immer der Pflanzen-Schlüssel (goal.plantType).
function gardenTreasureMode() { return typeof isTreasureStyle === 'function' && isTreasureStyle(); }
function gardenPlantEmoji(type) {
  return gardenTreasureMode() ? (TREASURE_EMOJIS[type] || '🪙') : (PLANT_EMOJIS[type] || '🌱');
}
function gardenPlantName(type) {
  return gardenTreasureMode() ? (TREASURE_NAMES[type] || 'Schatz') : (PLANT_NAMES[type] || 'Pflanze');
}

// Plant-type specific tint colors for SVG (stem/leaf color)
// =============================================================
// PLANT SVGS — 5 Pflanzen × 6 Stufen = 30 einzigartige SVGs
// Jede Pflanze hat ihre eigene eindeutige Silhouette.
// viewBox: 80×80 · fill="none" baseline
// =============================================================

const PLANT_SVGS = {

  // ─────────────────────────────────────────────────────────────
  // 🌻 SONNENBLUME
  // Erkennbar: langer gerader Stängel, runde Blüte mit Strahlen
  // ─────────────────────────────────────────────────────────────
  sunflower: {
    seed: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="64" rx="18" ry="5" fill="#C5A882" opacity=".28"/>
      <ellipse cx="40" cy="60" rx="9" ry="7" fill="#8B6340"/>
      <ellipse cx="40" cy="57" rx="6" ry="5" fill="#A07848"/>
      <line x1="37" y1="55" x2="38" y2="52" stroke="#C09A62" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>
      <line x1="43" y1="54" x2="42" y2="51" stroke="#C09A62" stroke-width="1.5" stroke-linecap="round" opacity=".5"/>
    </svg>`,
    sprout: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="68" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <line x1="40" y1="66" x2="40" y2="44" stroke="#7A9B3A" stroke-width="3" stroke-linecap="round"/>
      <!-- Kleines Keimblatt links -->
      <path d="M40 56 Q30 52 29 44 Q37 44 40 52" fill="#A8C848"/>
      <!-- Kleines Keimblatt rechts -->
      <path d="M40 52 Q50 48 51 40 Q43 40 40 48" fill="#8FB83A" opacity=".85"/>
      <!-- Tiny knospe oben -->
      <ellipse cx="40" cy="43" rx="3" ry="4" fill="#C8D870"/>
    </svg>`,
    small_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="70" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <!-- Stängel — gerade, charakteristisch für Sonnenblume -->
      <line x1="40" y1="68" x2="40" y2="22" stroke="#5A8A20" stroke-width="3" stroke-linecap="round"/>
      <!-- Blätter am Stängel — herzförmig, rau -->
      <path d="M40 58 Q26 54 24 42 Q36 42 40 54" fill="#7AAF38"/>
      <path d="M40 50 Q54 46 56 34 Q44 34 40 46" fill="#8FBF40" opacity=".88"/>
      <path d="M40 42 Q28 36 30 24 Q40 24 40 36" fill="#7AAF38" opacity=".8"/>
      <!-- Knospe — rund geschlossen -->
      <circle cx="40" cy="19" r="5" fill="#C8C840"/>
      <path d="M40 19 Q37 14 40 11 Q43 14 40 19" fill="#8B9E3A"/>
    </svg>`,
    medium_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="72" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <line x1="40" y1="70" x2="40" y2="18" stroke="#4A7A18" stroke-width="3.5" stroke-linecap="round"/>
      <!-- Mehrere Blätter, herzförmig -->
      <path d="M40 62 Q24 56 22 42 Q36 40 40 56" fill="#7AAF38"/>
      <path d="M40 54 Q56 48 58 34 Q44 32 40 48" fill="#8FBF40" opacity=".85"/>
      <path d="M40 46 Q26 38 28 26 Q40 24 40 38" fill="#7AAF38" opacity=".8"/>
      <path d="M40 38 Q52 32 54 20 Q44 18 40 30" fill="#8FBF40" opacity=".75"/>
      <!-- Knospe — deutlicher, halb offen -->
      <circle cx="40" cy="15" r="7" fill="#D4C840"/>
      <path d="M40 15 Q35 9 40 6 Q45 9 40 15" fill="#8B9E3A"/>
      <path d="M40 15 Q33 11 31 6 Q37 5 40 10" fill="#A0B030" opacity=".7"/>
    </svg>`,
    large_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="74" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <line x1="40" y1="72" x2="40" y2="16" stroke="#3A6A10" stroke-width="4" stroke-linecap="round"/>
      <!-- Viele Blätter -->
      <path d="M40 64 Q22 56 20 40 Q36 38 40 56" fill="#6A9F28"/>
      <path d="M40 56 Q58 48 60 32 Q44 30 40 48" fill="#7AAF38" opacity=".85"/>
      <path d="M40 48 Q24 40 26 26 Q40 24 40 38" fill="#6A9F28" opacity=".8"/>
      <path d="M40 40 Q54 34 56 20 Q44 18 40 32" fill="#7AAF38" opacity=".75"/>
      <!-- Blüte fast offen — deutliche Knospe mit Blütenblatt-Ansätzen -->
      <circle cx="40" cy="13" r="9" fill="#C8B030"/>
      <!-- Blütenblätter beginnen sich zu zeigen -->
      <ellipse cx="40" cy="5" rx="4" ry="6" fill="#E8C830" opacity=".8"/>
      <ellipse cx="32" cy="8" rx="4" ry="6" fill="#E8C830" opacity=".7" transform="rotate(-45 32 8)"/>
      <ellipse cx="48" cy="8" rx="4" ry="6" fill="#E8C830" opacity=".7" transform="rotate(45 48 8)"/>
    </svg>`,
    flowering: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="74" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <line x1="40" y1="72" x2="40" y2="24" stroke="#3A6A10" stroke-width="4" stroke-linecap="round"/>
      <!-- Blätter -->
      <path d="M40 64 Q23 56 21 42 Q37 40 40 56" fill="#6A9F28"/>
      <path d="M40 56 Q57 48 59 34 Q43 32 40 48" fill="#7AAF38" opacity=".85"/>
      <path d="M40 48 Q25 40 27 28 Q40 26 40 40" fill="#6A9F28" opacity=".8"/>
      <!-- Blüte — große Sonnenblume, strahlende Blütenblätter -->
      <!-- Blütenblätter (Strahlen) -->
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#F5C518"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#F5C518" transform="rotate(30 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#F5C518" transform="rotate(60 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#F5C518" transform="rotate(90 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#F5C518" transform="rotate(120 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#F5C518" transform="rotate(150 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#E8B820" transform="rotate(180 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#E8B820" transform="rotate(210 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#E8B820" transform="rotate(240 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#E8B820" transform="rotate(270 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#E8B820" transform="rotate(300 40 22)"/>
      <ellipse cx="40" cy="10" rx="4.5" ry="8" fill="#E8B820" transform="rotate(330 40 22)"/>
      <!-- Blütenmitte — braune Scheibe -->
      <circle cx="40" cy="22" r="10" fill="#6B4010"/>
      <circle cx="40" cy="22" r="8"  fill="#7A4A18"/>
      <!-- Muster auf Blütenmitte -->
      <circle cx="37" cy="20" r="1.2" fill="#5A3008" opacity=".6"/>
      <circle cx="43" cy="20" r="1.2" fill="#5A3008" opacity=".6"/>
      <circle cx="40" cy="25" r="1.2" fill="#5A3008" opacity=".6"/>
      <circle cx="37" cy="25" r="1"   fill="#5A3008" opacity=".4"/>
      <circle cx="43" cy="25" r="1"   fill="#5A3008" opacity=".4"/>
    </svg>`,
  },

  // ─────────────────────────────────────────────────────────────
  // 🌵 KAKTUS
  // Erkennbar: säulenförmig, Stacheln, niemals Baumsylhouette
  // ─────────────────────────────────────────────────────────────
  cactus: {
    seed: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="64" rx="18" ry="5" fill="#C5A882" opacity=".28"/>
      <!-- Sandiger Boden -->
      <ellipse cx="40" cy="62" rx="12" ry="3" fill="#D4B882" opacity=".5"/>
      <!-- Winziger Kaktus-Samen: oval, stachelig -->
      <ellipse cx="40" cy="57" rx="7" ry="6" fill="#5A8A40"/>
      <line x1="36" y1="53" x2="34" y2="50" stroke="#4A7A30" stroke-width="1.2" stroke-linecap="round"/>
      <line x1="40" y1="52" x2="40" y2="49" stroke="#4A7A30" stroke-width="1.2" stroke-linecap="round"/>
      <line x1="44" y1="53" x2="46" y2="50" stroke="#4A7A30" stroke-width="1.2" stroke-linecap="round"/>
    </svg>`,
    sprout: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="68" rx="16" ry="4" fill="#C5A882" opacity=".28"/>
      <!-- Boden -->
      <ellipse cx="40" cy="66" rx="10" ry="2.5" fill="#D4B882" opacity=".45"/>
      <!-- Kleiner runder Kaktus-Knubbel -->
      <ellipse cx="40" cy="58" rx="8" ry="10" fill="#5A9A48"/>
      <!-- Stacheln -->
      <line x1="32" y1="55" x2="28" y2="52" stroke="#3A6A28" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="32" y1="60" x2="27" y2="60" stroke="#3A6A28" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="48" y1="55" x2="52" y2="52" stroke="#3A6A28" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="48" y1="60" x2="53" y2="60" stroke="#3A6A28" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="40" y1="48" x2="40" y2="44" stroke="#3A6A28" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,
    small_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="70" rx="16" ry="4" fill="#C5A882" opacity=".28"/>
      <ellipse cx="40" cy="68" rx="10" ry="2.5" fill="#D4B882" opacity=".4"/>
      <!-- Kleiner Säulenkaktus -->
      <rect x="34" y="40" width="12" height="28" rx="6" fill="#5A9A48"/>
      <!-- Rippen -->
      <line x1="40" y1="40" x2="40" y2="68" stroke="#4A8038" stroke-width="1" opacity=".5"/>
      <!-- Stacheln gleichmäßig -->
      <line x1="34" y1="48" x2="29" y2="46" stroke="#2A5A18" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="34" y1="54" x2="29" y2="52" stroke="#2A5A18" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="34" y1="60" x2="29" y2="58" stroke="#2A5A18" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="46" y1="48" x2="51" y2="46" stroke="#2A5A18" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="46" y1="54" x2="51" y2="52" stroke="#2A5A18" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="46" y1="60" x2="51" y2="58" stroke="#2A5A18" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="40" y1="40" x2="40" y2="36" stroke="#2A5A18" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,
    medium_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="72" rx="16" ry="4" fill="#C5A882" opacity=".28"/>
      <ellipse cx="40" cy="70" rx="10" ry="2.5" fill="#D4B882" opacity=".4"/>
      <!-- Hauptstamm — höher -->
      <rect x="35" y="28" width="10" height="42" rx="5" fill="#5A9A48"/>
      <line x1="40" y1="28" x2="40" y2="70" stroke="#4A8038" stroke-width="1" opacity=".45"/>
      <!-- Linker Arm -->
      <path d="M35 50 Q22 50 22 38 Q22 30 28 30 Q34 30 35 38" fill="#4A9040"/>
      <!-- Rechter Arm -->
      <path d="M45 46 Q58 46 58 34 Q58 26 52 26 Q46 26 45 34" fill="#5A9A48"/>
      <!-- Stacheln am Stamm -->
      <line x1="35" y1="36" x2="30" y2="34" stroke="#2A5A18" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="45" y1="36" x2="50" y2="34" stroke="#2A5A18" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="35" y1="58" x2="30" y2="56" stroke="#2A5A18" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="45" y1="58" x2="50" y2="56" stroke="#2A5A18" stroke-width="1.4" stroke-linecap="round"/>
      <!-- Stacheln an Armen -->
      <line x1="24" y1="36" x2="21" y2="33" stroke="#2A5A18" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="56" y1="32" x2="59" y2="29" stroke="#2A5A18" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`,
    large_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="74" rx="16" ry="4" fill="#C5A882" opacity=".28"/>
      <ellipse cx="40" cy="72" rx="10" ry="2.5" fill="#D4B882" opacity=".4"/>
      <!-- Großer Hauptstamm -->
      <rect x="35" y="18" width="10" height="54" rx="5" fill="#4A9040"/>
      <line x1="40" y1="18" x2="40" y2="72" stroke="#3A7830" stroke-width="1" opacity=".4"/>
      <!-- Linker Arm — kürzer, nach oben -->
      <path d="M35 44 Q18 44 18 28 Q18 18 26 18 Q34 18 35 28" fill="#4A9040"/>
      <!-- Linker Arm Rippe -->
      <line x1="26" y1="18" x2="26" y2="44" stroke="#3A7830" stroke-width="0.8" opacity=".4"/>
      <!-- Rechter Arm — höher angesetzt -->
      <path d="M45 38 Q62 38 62 22 Q62 12 54 12 Q46 12 45 22" fill="#5A9A48"/>
      <line x1="54" y1="12" x2="54" y2="38" stroke="#3A7830" stroke-width="0.8" opacity=".4"/>
      <!-- Stacheln -->
      <line x1="35" y1="26" x2="30" y2="23" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="35" y1="56" x2="30" y2="53" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="45" y1="26" x2="50" y2="23" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="45" y1="56" x2="50" y2="53" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="18" y1="26" x2="14" y2="24" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="62" y1="20" x2="66" y2="18" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`,
    flowering: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="74" rx="16" ry="4" fill="#C5A882" opacity=".28"/>
      <ellipse cx="40" cy="72" rx="10" ry="2.5" fill="#D4B882" opacity=".4"/>
      <!-- Großer Hauptstamm -->
      <rect x="35" y="18" width="10" height="54" rx="5" fill="#4A9040"/>
      <line x1="40" y1="18" x2="40" y2="72" stroke="#3A7830" stroke-width="1" opacity=".4"/>
      <!-- Linker Arm -->
      <path d="M35 44 Q18 44 18 28 Q18 18 26 18 Q34 18 35 28" fill="#4A9040"/>
      <line x1="26" y1="18" x2="26" y2="44" stroke="#3A7830" stroke-width="0.8" opacity=".4"/>
      <!-- Rechter Arm -->
      <path d="M45 38 Q62 38 62 22 Q62 12 54 12 Q46 12 45 22" fill="#5A9A48"/>
      <line x1="54" y1="12" x2="54" y2="38" stroke="#3A7830" stroke-width="0.8" opacity=".4"/>
      <!-- Stacheln -->
      <line x1="35" y1="30" x2="30" y2="27" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="35" y1="58" x2="30" y2="55" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="45" y1="30" x2="50" y2="27" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="45" y1="58" x2="50" y2="55" stroke="#1A4A10" stroke-width="1.4" stroke-linecap="round"/>
      <!-- Blüten oben auf allen 3 Spitzen -->
      <!-- Blüte auf Hauptstamm -->
      <circle cx="40" cy="15" r="5" fill="#F8E8F0"/>
      <circle cx="40" cy="15" r="3" fill="#F87090"/>
      <circle cx="40" cy="9"  r="3.5" fill="#F87090" opacity=".85"/>
      <circle cx="33" cy="11" r="3"   fill="#F87090" opacity=".75"/>
      <circle cx="47" cy="11" r="3"   fill="#F87090" opacity=".75"/>
      <circle cx="34" cy="18" r="3"   fill="#F87090" opacity=".7"/>
      <circle cx="46" cy="18" r="3"   fill="#F87090" opacity=".7"/>
      <!-- Blüte auf linkem Arm -->
      <circle cx="26" cy="15" r="4" fill="#F8D8E8"/>
      <circle cx="26" cy="15" r="2.5" fill="#F87090"/>
      <!-- Blüte auf rechtem Arm -->
      <circle cx="54" cy="9"  r="4" fill="#F8D8E8"/>
      <circle cx="54" cy="9"  r="2.5" fill="#F87090"/>
    </svg>`,
  },

  // ─────────────────────────────────────────────────────────────
  // 🌳 BONSAI
  // Erkennbar: asymmetrischer, gekrümmter Stamm, breite flache Krone
  // Immer kompakt, nie zu groß
  // ─────────────────────────────────────────────────────────────
  bonsai: {
    seed: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="64" rx="18" ry="5" fill="#C5A882" opacity=".28"/>
      <!-- Flache Bonsai-Schale schon sichtbar -->
      <rect x="28" y="60" width="24" height="7" rx="3" fill="#C08A50"/>
      <rect x="26" y="65" width="28" height="3" rx="1.5" fill="#A07040"/>
      <!-- Samen in der Schale -->
      <ellipse cx="40" cy="60" rx="6" ry="4.5" fill="#7A5A30"/>
      <ellipse cx="40" cy="58.5" rx="4.5" ry="3" fill="#9A7240"/>
    </svg>`,
    sprout: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Bonsai-Schale -->
      <rect x="27" y="60" width="26" height="7" rx="3" fill="#C08A50"/>
      <rect x="25" y="65" width="30" height="3" rx="1.5" fill="#A07040"/>
      <!-- Erster kleiner Trieb — schon leicht schräg -->
      <path d="M40 60 Q38 50 36 40" stroke="#6B4226" stroke-width="3" stroke-linecap="round" fill="none"/>
      <!-- Erstes Blättchen -->
      <path d="M36 40 Q28 38 27 32 Q34 32 36 38" fill="#5A8A3C"/>
      <path d="M36 40 Q44 36 45 28 Q38 28 36 36" fill="#6A9A48" opacity=".85"/>
    </svg>`,
    small_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Bonsai-Schale -->
      <rect x="26" y="62" width="28" height="8" rx="3.5" fill="#C08A50"/>
      <rect x="24" y="68" width="32" height="3" rx="1.5" fill="#A07040"/>
      <!-- Stamm — schräg, charakteristisch für Bonsai -->
      <path d="M40 62 Q36 52 34 38 Q33 30 36 22" stroke="#6B4226" stroke-width="4" stroke-linecap="round" fill="none"/>
      <!-- Kleiner Seitenzweig links unten -->
      <path d="M36 48 Q24 46 22 38" stroke="#7A4E2A" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <!-- Blattmasse — klein, kompakt -->
      <circle cx="22" cy="36" r="8" fill="#5A8A3C" opacity=".88"/>
      <circle cx="34" cy="20" r="9" fill="#6A9A48"/>
      <circle cx="42" cy="25" r="7" fill="#5A8A3C" opacity=".82"/>
    </svg>`,
    medium_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Bonsai-Schale — etwas breiter -->
      <rect x="22" y="64" width="36" height="8" rx="4" fill="#C08A50"/>
      <rect x="20" y="70" width="40" height="3.5" rx="1.5" fill="#A07040"/>
      <!-- Stamm — S-Kurve, typischer Bonsai -->
      <path d="M40 64 Q37 54 35 44 Q32 34 36 24 Q38 18 42 14" stroke="#5A3818" stroke-width="5" stroke-linecap="round" fill="none"/>
      <!-- Zweige -->
      <path d="M36 44 Q22 42 18 32" stroke="#7A4E2A" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <path d="M38 32 Q52 28 56 18" stroke="#7A4E2A" stroke-width="2" stroke-linecap="round" fill="none"/>
      <!-- Blattwolken — flach und breit -->
      <ellipse cx="18" cy="28" rx="11" ry="8"  fill="#5A8A3C" opacity=".9"/>
      <ellipse cx="56" cy="16" rx="9"  ry="7"  fill="#6A9A48" opacity=".85"/>
      <ellipse cx="40" cy="12" rx="12" ry="7"  fill="#5A8A3C"/>
      <ellipse cx="54" cy="22" rx="8"  ry="6"  fill="#6A9A48" opacity=".8"/>
    </svg>`,
    large_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Bonsai-Schale — groß und flach -->
      <rect x="18" y="66" width="44" height="8" rx="4" fill="#B87A40"/>
      <rect x="16" y="72" width="48" height="4" rx="2" fill="#9A6430"/>
      <!-- Markante S-Kurve -->
      <path d="M40 66 Q36 56 33 46 Q30 36 34 26 Q37 18 42 12" stroke="#4A2E10" stroke-width="6" stroke-linecap="round" fill="none"/>
      <!-- Seitenzweige — mehrere Ebenen -->
      <path d="M34 52 Q18 50 14 38" stroke="#6B4226" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M36 38 Q54 34 58 22" stroke="#6B4226" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <path d="M38 28 Q22 24 20 14" stroke="#6B4226" stroke-width="2" stroke-linecap="round" fill="none"/>
      <!-- Blattwolken — flache, breite Ebenen, typisch Bonsai -->
      <ellipse cx="14" cy="34" rx="12" ry="8"  fill="#4A7A30" opacity=".9"/>
      <ellipse cx="58" cy="20" rx="11" ry="7"  fill="#5A8A3C" opacity=".88"/>
      <ellipse cx="20" cy="12" rx="11" ry="7"  fill="#4A7A30" opacity=".88"/>
      <ellipse cx="42" cy="8"  rx="14" ry="7"  fill="#5A8A3C"/>
      <ellipse cx="58" cy="10" rx="9"  ry="6"  fill="#4A7A30" opacity=".82"/>
    </svg>`,
    flowering: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Bonsai-Schale -->
      <rect x="16" y="66" width="48" height="8" rx="4" fill="#B87A40"/>
      <rect x="14" y="72" width="52" height="4" rx="2" fill="#9A6430"/>
      <!-- Stamm -->
      <path d="M40 66 Q36 56 33 46 Q30 36 34 26 Q37 18 42 12" stroke="#4A2E10" stroke-width="6" stroke-linecap="round" fill="none"/>
      <!-- Zweige -->
      <path d="M34 52 Q18 50 14 38" stroke="#6B4226" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M36 38 Q54 34 58 22" stroke="#6B4226" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <path d="M38 28 Q22 24 20 14" stroke="#6B4226" stroke-width="2" stroke-linecap="round" fill="none"/>
      <!-- Blattwolken -->
      <ellipse cx="14" cy="34" rx="13" ry="9"  fill="#4A7A30" opacity=".85"/>
      <ellipse cx="58" cy="20" rx="12" ry="8"  fill="#5A8A3C" opacity=".82"/>
      <ellipse cx="20" cy="12" rx="12" ry="8"  fill="#4A7A30" opacity=".85"/>
      <ellipse cx="42" cy="8"  rx="15" ry="8"  fill="#5A8A3C"/>
      <ellipse cx="58" cy="10" rx="10" ry="7"  fill="#4A7A30" opacity=".8"/>
      <!-- Rosa Blüten über die Krone gestreut -->
      <circle cx="10" cy="30" r="4"  fill="#F9A8D4" opacity=".9"/>
      <circle cx="18" cy="25" r="3.5" fill="#FBCFE8" opacity=".85"/>
      <circle cx="55" cy="15" r="4"  fill="#F9A8D4" opacity=".9"/>
      <circle cx="62" cy="22" r="3"  fill="#FBCFE8" opacity=".8"/>
      <circle cx="16" cy="7"  r="3.5" fill="#F9A8D4" opacity=".85"/>
      <circle cx="28" cy="5"  r="3"  fill="#FBCFE8" opacity=".8"/>
      <circle cx="42" cy="3"  r="3.5" fill="#F9A8D4" opacity=".88"/>
      <circle cx="52" cy="5"  r="3"  fill="#FBCFE8" opacity=".78"/>
      <circle cx="62" cy="8"  r="3.5" fill="#F9A8D4" opacity=".82"/>
    </svg>`,
  },

  // ─────────────────────────────────────────────────────────────
  // 🪴 ZIMMERPFLANZE
  // Erkennbar: IMMER im Blumentopf, tropische breite Blätter
  // ─────────────────────────────────────────────────────────────
  potplant: {
    seed: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Topf — immer vorhanden -->
      <path d="M28 56 L32 72 L48 72 L52 56 Z" fill="#C07848"/>
      <rect x="26" y="53" width="28" height="5" rx="2.5" fill="#D08858"/>
      <!-- Erde im Topf -->
      <ellipse cx="40" cy="56" rx="12" ry="3.5" fill="#6B4226"/>
      <!-- Samen sichtbar in der Erde -->
      <ellipse cx="40" cy="55" rx="4" ry="3" fill="#8B5E30"/>
      <ellipse cx="40" cy="54" rx="3" ry="2" fill="#A07848"/>
    </svg>`,
    sprout: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Topf -->
      <path d="M28 56 L32 72 L48 72 L52 56 Z" fill="#C07848"/>
      <rect x="26" y="53" width="28" height="5" rx="2.5" fill="#D08858"/>
      <ellipse cx="40" cy="56" rx="12" ry="3.5" fill="#6B4226"/>
      <!-- Kleiner Stängel -->
      <line x1="40" y1="55" x2="40" y2="38" stroke="#5A8A3C" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Erstes Blättchen — rund tropisch -->
      <ellipse cx="33" cy="36" rx="8" ry="5" fill="#6AAF48" transform="rotate(-30 33 36)"/>
      <ellipse cx="47" cy="34" rx="8" ry="5" fill="#5A9A38" transform="rotate(30 47 34)"/>
    </svg>`,
    small_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Topf -->
      <path d="M26 58 L30 74 L50 74 L54 58 Z" fill="#C07848"/>
      <rect x="24" y="55" width="32" height="5" rx="2.5" fill="#D08858"/>
      <ellipse cx="40" cy="58" rx="14" ry="4" fill="#6B4226"/>
      <!-- Stängel -->
      <line x1="40" y1="57" x2="40" y2="30" stroke="#4A7A2C" stroke-width="3" stroke-linecap="round"/>
      <!-- Monstera-artige Blätter — herzförmig mit Kerben -->
      <path d="M40 48 Q24 44 20 30 Q30 26 40 40" fill="#5A9A38"/>
      <path d="M22 32 Q20 26 24 22" stroke="#5A9A38" stroke-width="1" fill="none"/>
      <path d="M40 42 Q56 38 60 24 Q50 20 40 34" fill="#6AAF48" opacity=".88"/>
      <path d="M58 26 Q60 20 56 16" stroke="#6AAF48" stroke-width="1" fill="none"/>
      <!-- Kleines Blatt oben -->
      <ellipse cx="40" cy="28" rx="7" ry="5" fill="#5A9A38" opacity=".85"/>
    </svg>`,
    medium_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Topf -->
      <path d="M24 60 L28 76 L52 76 L56 60 Z" fill="#C07848"/>
      <rect x="22" y="56" width="36" height="6" rx="3" fill="#D08858"/>
      <ellipse cx="40" cy="60" rx="16" ry="4.5" fill="#6B4226"/>
      <!-- Stängel -->
      <line x1="40" y1="59" x2="40" y2="22" stroke="#3A6A1C" stroke-width="3.5" stroke-linecap="round"/>
      <!-- Große tropische Blätter — Monstera-Silhouette -->
      <path d="M40 52 Q20 46 16 28 Q28 22 40 42" fill="#4A8A28"/>
      <!-- Einschnitte -->
      <path d="M18 30 Q16 24 20 18" stroke="#4A8A28" stroke-width="1.5" fill="none"/>
      <path d="M40 44 Q60 38 64 20 Q52 14 40 34" fill="#5A9A38" opacity=".88"/>
      <path d="M62 22 Q64 16 60 10" stroke="#5A9A38" stroke-width="1.5" fill="none"/>
      <path d="M40 36 Q24 28 26 14 Q36 10 40 24" fill="#4A8A28" opacity=".82"/>
      <path d="M40 30 Q56 24 58 10 Q48 6 40 20" fill="#5A9A38" opacity=".78"/>
    </svg>`,
    large_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Topf — breiter -->
      <path d="M20 62 L24 78 L56 78 L60 62 Z" fill="#B86A38"/>
      <rect x="18" y="58" width="44" height="6" rx="3" fill="#C87848"/>
      <ellipse cx="40" cy="62" rx="20" ry="5" fill="#5A3818"/>
      <!-- Mehrere Stängel aus dem Topf -->
      <line x1="40" y1="61" x2="40" y2="16" stroke="#3A6A1C" stroke-width="4" stroke-linecap="round"/>
      <line x1="36" y1="61" x2="28" y2="30" stroke="#3A6A1C" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="44" y1="61" x2="52" y2="28" stroke="#3A6A1C" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Üppige Blätter, gross -->
      <path d="M40 54 Q16 46 12 24 Q28 18 40 44" fill="#4A8A28"/>
      <path d="M14 28 Q12 20 16 12" stroke="#4A8A28" stroke-width="1.5" fill="none"/>
      <path d="M40 46 Q64 38 68 16 Q52 10 40 36" fill="#5A9A38" opacity=".88"/>
      <path d="M66 20 Q68 12 64 6" stroke="#5A9A38" stroke-width="1.5" fill="none"/>
      <path d="M28 30 Q12 24 14 10 Q24 6 28 18" fill="#4A8A28" opacity=".85"/>
      <path d="M52 28 Q68 22 66 8 Q56 4 52 16" fill="#5A9A38" opacity=".82"/>
      <ellipse cx="40" cy="14" rx="12" ry="8" fill="#6AAF48" opacity=".75"/>
    </svg>`,
    flowering: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Topf -->
      <path d="M20 62 L24 78 L56 78 L60 62 Z" fill="#B86A38"/>
      <rect x="18" y="58" width="44" height="6" rx="3" fill="#C87848"/>
      <ellipse cx="40" cy="62" rx="20" ry="5" fill="#5A3818"/>
      <!-- Stängel -->
      <line x1="40" y1="61" x2="40" y2="14" stroke="#2A5A0C" stroke-width="4" stroke-linecap="round"/>
      <line x1="36" y1="61" x2="26" y2="28" stroke="#2A5A0C" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="44" y1="61" x2="54" y2="26" stroke="#2A5A0C" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Blätter -->
      <path d="M40 54 Q14 44 10 22 Q28 16 40 44" fill="#3A7818"/>
      <path d="M12 26 Q10 18 14 10" stroke="#3A7818" stroke-width="1.5" fill="none"/>
      <path d="M40 46 Q66 36 70 14 Q52 8 40 36" fill="#4A8828" opacity=".88"/>
      <path d="M68 18 Q70 10 66 4" stroke="#4A8828" stroke-width="1.5" fill="none"/>
      <path d="M26 28 Q10 22 12 8 Q22 4 26 16" fill="#3A7818" opacity=".85"/>
      <path d="M54 26 Q70 20 68 6 Q58 2 54 14" fill="#4A8828" opacity=".82"/>
      <!-- Kleine weiße Blüten -->
      <circle cx="40" cy="12" r="5" fill="white" opacity=".9"/>
      <circle cx="40" cy="12" r="3" fill="#FFE8B0"/>
      <circle cx="16" cy="18" r="4.5" fill="white" opacity=".85"/>
      <circle cx="16" cy="18" r="2.5" fill="#FFE8B0"/>
      <circle cx="64" cy="10" r="4.5" fill="white" opacity=".85"/>
      <circle cx="64" cy="10" r="2.5" fill="#FFE8B0"/>
    </svg>`,
  },

  // ─────────────────────────────────────────────────────────────
  // 🌸 KIRSCHBLÜTE
  // 0–60%: normaler Baum mit grünen Blättern
  // 80%: erste vereinzelte rosa Blüten
  // 100%: voller Kirschblütenbaum
  // ─────────────────────────────────────────────────────────────
  cherryblossom: {
    seed: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="64" rx="18" ry="5" fill="#C5A882" opacity=".28"/>
      <ellipse cx="40" cy="60" rx="9" ry="7" fill="#6B4226"/>
      <ellipse cx="40" cy="57" rx="6" ry="5" fill="#8B5C30"/>
      <!-- Kleine rötliche Keimlinge angedeutet -->
      <line x1="38" y1="55" x2="37" y2="51" stroke="#9A7A5A" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>
      <line x1="42" y1="54" x2="43" y2="50" stroke="#9A7A5A" stroke-width="1.5" stroke-linecap="round" opacity=".5"/>
    </svg>`,
    sprout: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="68" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <!-- Dünner Stamm -->
      <line x1="40" y1="67" x2="40" y2="40" stroke="#8B5C30" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Erste grüne Blättchen — spitz wie Kirschblätter -->
      <path d="M40 52 Q30 48 28 40 Q36 38 40 48" fill="#6A9A3A"/>
      <path d="M40 48 Q50 44 52 36 Q44 34 40 44" fill="#7AAF42" opacity=".88"/>
    </svg>`,
    small_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="70" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <!-- Stamm — leicht verdreht, charakteristisch -->
      <path d="M40 69 Q41 58 39 44 Q38 34 40 22" stroke="#7A4A20" stroke-width="4" stroke-linecap="round" fill="none"/>
      <!-- Zweige -->
      <path d="M39 44 Q26 40 22 28" stroke="#8B5C30" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <path d="M40 35 Q52 30 56 18" stroke="#8B5C30" stroke-width="2" stroke-linecap="round" fill="none"/>
      <!-- Grüne Blattwolken — oval, charakteristisch Kirsche -->
      <ellipse cx="22" cy="25" rx="10" ry="7" fill="#5A9A3A" opacity=".9"/>
      <ellipse cx="56" cy="16" rx="9"  ry="7" fill="#6AAF42" opacity=".85"/>
      <ellipse cx="40" cy="19" rx="11" ry="7" fill="#5A9A3A"/>
    </svg>`,
    medium_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="72" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <!-- Stamm — stärker, typisch Kirschbaum -->
      <path d="M40 71 Q42 60 38 48 Q36 38 40 24 Q41 16 42 10" stroke="#6B3A18" stroke-width="5" stroke-linecap="round" fill="none"/>
      <!-- Seitenzweige -->
      <path d="M38 52 Q22 48 16 34" stroke="#7A4A20" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M40 40 Q56 34 62 20" stroke="#7A4A20" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <path d="M41 28 Q26 22 24 10" stroke="#7A4A20" stroke-width="2" stroke-linecap="round" fill="none"/>
      <!-- Grüne Krone — breit und üppig -->
      <ellipse cx="16" cy="30" rx="12" ry="9"  fill="#4A8A28" opacity=".9"/>
      <ellipse cx="62" cy="18" rx="11" ry="8"  fill="#5A9A32" opacity=".85"/>
      <ellipse cx="24" cy="8"  rx="11" ry="7"  fill="#4A8A28" opacity=".88"/>
      <ellipse cx="42" cy="7"  rx="14" ry="8"  fill="#5A9A32"/>
      <ellipse cx="56" cy="10" rx="9"  ry="6"  fill="#4A8A28" opacity=".82"/>
    </svg>`,
    large_plant: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="74" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <!-- Kräftiger Stamm -->
      <path d="M40 73 Q43 62 38 50 Q35 40 40 26 Q42 16 42 8" stroke="#5A3010" stroke-width="6" stroke-linecap="round" fill="none"/>
      <!-- Große Äste -->
      <path d="M38 54 Q20 50 14 34" stroke="#6B3A18" stroke-width="3.5" stroke-linecap="round" fill="none"/>
      <path d="M40 42 Q58 36 65 20" stroke="#6B3A18" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M41 30 Q24 24 22 10" stroke="#6B3A18" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <path d="M42 20 Q58 14 62 4" stroke="#6B3A18" stroke-width="2" stroke-linecap="round" fill="none"/>
      <!-- Krone — hauptsächlich grün mit ERSTEN vereinzelten rosa Blüten -->
      <ellipse cx="14" cy="30" rx="13" ry="10" fill="#4A8A28" opacity=".88"/>
      <ellipse cx="65" cy="18" rx="12" ry="9"  fill="#5A9A32" opacity=".84"/>
      <ellipse cx="22" cy="8"  rx="12" ry="8"  fill="#4A8A28" opacity=".88"/>
      <ellipse cx="42" cy="5"  rx="16" ry="9"  fill="#5A9A32"/>
      <ellipse cx="60" cy="7"  rx="10" ry="7"  fill="#4A8A28" opacity=".82"/>
      <!-- Erste vereinzelte rosa Blüten — noch wenige -->
      <circle cx="10" cy="24" r="3.5" fill="#FBCFE8" opacity=".9"/>
      <circle cx="18" cy="20" r="3"   fill="#F9A8D4" opacity=".85"/>
      <circle cx="66" cy="12" r="3.5" fill="#FBCFE8" opacity=".88"/>
      <circle cx="28" cy="5"  r="3"   fill="#F9A8D4" opacity=".82"/>
      <circle cx="52" cy="4"  r="3.5" fill="#FBCFE8" opacity=".85"/>
    </svg>`,
    flowering: `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="40" cy="74" rx="17" ry="4" fill="#C5A882" opacity=".28"/>
      <!-- Stamm — nun dunkelgrau/braun, wie echter Kirschbaum im Frühling -->
      <path d="M40 73 Q43 62 38 50 Q35 40 40 26 Q42 16 42 8" stroke="#4A2A08" stroke-width="6" stroke-linecap="round" fill="none"/>
      <!-- Äste -->
      <path d="M38 54 Q20 50 14 34" stroke="#5A3010" stroke-width="3.5" stroke-linecap="round" fill="none"/>
      <path d="M40 42 Q58 36 65 20" stroke="#5A3010" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M41 30 Q24 24 22 10" stroke="#5A3010" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      <path d="M42 20 Q58 14 62 4" stroke="#5A3010" stroke-width="2" stroke-linecap="round" fill="none"/>
      <!-- VOLLE rosa Krone — Haupteindruck rosa, Frühling -->
      <ellipse cx="14" cy="30" rx="14" ry="11" fill="#FBCFE8" opacity=".88"/>
      <ellipse cx="65" cy="18" rx="13" ry="10" fill="#F9A8D4" opacity=".85"/>
      <ellipse cx="22" cy="8"  rx="13" ry="9"  fill="#FBCFE8" opacity=".9"/>
      <ellipse cx="42" cy="5"  rx="18" ry="10" fill="#F9A8D4" opacity=".92"/>
      <ellipse cx="60" cy="8"  rx="11" ry="8"  fill="#FBCFE8" opacity=".85"/>
      <!-- Einzelne Blüten sichtbar — 5-blättrig -->
      <!-- Blüte 1 -->
      <circle cx="8"  cy="26" r="5" fill="#F9A8D4" opacity=".9"/>
      <circle cx="8"  cy="26" r="2.5" fill="#F472B6"/>
      <!-- Blüte 2 -->
      <circle cx="20" cy="16" r="4.5" fill="#FBCFE8" opacity=".88"/>
      <circle cx="20" cy="16" r="2"   fill="#F472B6"/>
      <!-- Blüte 3 -->
      <circle cx="38" cy="3"  r="5" fill="#F9A8D4" opacity=".9"/>
      <circle cx="38" cy="3"  r="2.5" fill="#F472B6"/>
      <!-- Blüte 4 -->
      <circle cx="60" cy="4"  r="4.5" fill="#FBCFE8" opacity=".88"/>
      <circle cx="60" cy="4"  r="2"   fill="#F472B6"/>
      <!-- Blüte 5 -->
      <circle cx="67" cy="14" r="5" fill="#F9A8D4" opacity=".88"/>
      <circle cx="67" cy="14" r="2.5" fill="#F472B6"/>
      <!-- Herabfallende Blütenblätter -->
      <ellipse cx="22" cy="44" rx="2" ry="3.5" fill="#FBCFE8" opacity=".6" transform="rotate(20 22 44)"/>
      <ellipse cx="56" cy="40" rx="2" ry="3.5" fill="#F9A8D4" opacity=".55" transform="rotate(-15 56 40)"/>
      <ellipse cx="14" cy="48" rx="1.5" ry="3" fill="#FBCFE8" opacity=".5" transform="rotate(35 14 48)"/>
    </svg>`,
  },

};

function buildPlantSvg(stage, plantType) {
  const type = plantType || 'sunflower';
  const svgs = gardenTreasureMode() ? TREASURE_SVGS : PLANT_SVGS;
  const plantSet = svgs[type] || svgs.sunflower;
  return plantSet[stage] || plantSet.seed;
}

function renderFinanzgarten() {
  const card = document.getElementById('budget-garden-card');
  if (!card) return;

  // Finanzbaum
  const treeLevel = getTreeStage(kontostand);
  const treeKsStr = kontostand !== null
    ? fmtEuro(kontostand)
    : '—';

  // Active goal — persisted by ID. Archivierte Ziele (siehe archiveGoal()
  // in budget-sparziele.js) sind erledigt und daher hier nicht mehr wählbar.
  const gardenGoals = budgetGoals.filter(g => !g.archived);
  let activeGoalId = DB.get('gardenActiveGoalId', null);
  let activeGoal   = gardenGoals.find(g => g.id === activeGoalId) || gardenGoals[0] || null;
  if (activeGoal && activeGoal.id !== activeGoalId) DB.set('gardenActiveGoalId', activeGoal.id);

  let goalPct = 0, goalStage = 'seed';
  // Bei Sparzielen mit optionalen Posten (siehe budget-sparziele.js:
  // goalItemsRequiredTotal/-FullTotal/-TrackFull) lässt sich hier wählen,
  // ob der Finanzgarten nur die Pflicht-Posten oder alle Posten inkl.
  // optionaler als Sparziel-Zielbetrag verfolgt (b-garden-track-btn unten).
  // Ohne einen einzigen optionalen Posten sind beide Summen identisch —
  // dann gibt es nichts auszuwählen, die Buttons bleiben ausgeblendet.
  let goalHasOptionalSplit = false, goalRequiredTotal = 0, goalFullTotal = 0, goalTrackFull = true;
  if (activeGoal) {
    goalPct   = activeGoal.target > 0 ? Math.min(100, Math.round((activeGoal.current / activeGoal.target) * 100)) : 0;
    goalStage = getGoalStage(goalPct);
    if (Array.isArray(activeGoal.items) && activeGoal.items.some(it => it.optional)) {
      goalHasOptionalSplit = true;
      goalRequiredTotal = typeof goalItemsRequiredTotal === 'function' ? goalItemsRequiredTotal(activeGoal) : 0;
      goalFullTotal      = typeof goalItemsFullTotal === 'function' ? goalItemsFullTotal(activeGoal) : 0;
      goalTrackFull      = typeof goalItemsTrackFull === 'function' ? goalItemsTrackFull(activeGoal) : true;
    }
  }
  const plantType  = activeGoal?.plantType || 'sunflower';
  const plantEmoji = gardenPlantEmoji(plantType);
  const plantName  = gardenPlantName(plantType);
  const treasure   = gardenTreasureMode();
  if (typeof applyTreasurePickerLabels === 'function') applyTreasurePickerLabels();

  // Render
  card.innerHTML = `
    <div class="b-garden-header">
      <div class="b-garden-title-block">
        <span class="b-garden-emoji">${treasure ? '🗝️' : '🌿'}</span>
        <span class="b-garden-title">${treasure ? 'Schatzkammer' : 'Finanzgarten'}</span>
      </div>
      ${gardenGoals.length > 0 ? `
        <button class="b-garden-select-btn" id="garden-select-goal-btn">
          <span class="b-garden-select-name">${activeGoal ? `${plantEmoji} ${escHtml(activeGoal.name)}` : 'Ziel wählen'}</span>
          <span class="b-garden-select-arrow">▾</span>
        </button>` : ''}
    </div>

    <div class="b-garden-scene">
      <!-- Finanzbaum links -->
      <div class="b-garden-plant">
        <div class="b-garden-stage-label">${treasure ? hoardStageLabel(treeLevel) : treeLevel.label}</div>
        <div class="b-garden-svg">${buildFinanzbaumSvg(treeLevel.stage)}</div>
        <div class="b-garden-plant-name">${treasure ? 'Schatzhort' : 'Finanzbaum'}</div>
        <div class="b-garden-plant-val">${treeKsStr}</div>
        <div class="b-garden-mini-bar">
          ${getGardenTreeLevels().map((lv) => `<div class="b-garden-pip${kontostand !== null && kontostand >= lv.min ? ' filled' : ''}"></div>`).join('')}
        </div>
      </div>

      <!-- Trennlinie -->
      <div class="b-garden-fence">
        ${Array(6).fill('<div class="b-garden-fence-post"></div>').join('')}
        <div class="b-garden-fence-rail"></div>
      </div>

      <!-- Sparziel rechts -->
      <div class="b-garden-plant">
        ${activeGoal ? `
          <div class="b-garden-stage-label">${goalPct}%</div>
          <div class="b-garden-svg">${buildPlantSvg(goalStage, plantType)}</div>
          <div class="b-garden-plant-name">${escHtml(activeGoal.name)}</div>
          <div class="b-garden-plant-val">${fmtEuro(activeGoal.current).replace(' €', '')} / ${fmtEuro(activeGoal.target)}</div>
          ${goalHasOptionalSplit ? `
            <div class="b-garden-track-toggle" title="Welcher Gesamtpreis als Sparziel verfolgt wird">
              <button class="b-garden-track-btn${!goalTrackFull ? ' active' : ''}" data-track="required">Pflicht ${fmtEuro(goalRequiredTotal)}</button>
              <button class="b-garden-track-btn${goalTrackFull ? ' active' : ''}" data-track="full">Alle ${fmtEuro(goalFullTotal)}</button>
            </div>
          ` : ''}
          <div class="b-garden-progress-bar">
            <div class="b-garden-progress-fill" style="width:${goalPct}%"></div>
          </div>
        ` : `
          <div class="b-garden-stage-label" style="opacity:.4">—</div>
          <div class="b-garden-svg b-garden-svg-empty">${buildPlantSvg('seed','sunflower')}</div>
          <div class="b-garden-plant-name" style="color:var(--text-3)">Kein Ziel</div>
          <div class="b-garden-plant-val" style="color:var(--text-3);font-size:11px;">Sparziel hinzufügen</div>
        `}
      </div>
    </div>
    <div class="b-garden-ground"></div>
  `;

  // Goal selector dropdown — angehängt an body, um overflow:hidden der Card zu umgehen
  const selectBtn = card.querySelector('#garden-select-goal-btn');
  if (selectBtn && gardenGoals.length > 0) {
    selectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      // Bestehende Dropdowns entfernen
      document.getElementById('garden-dropdown')?.remove();

      const dd = document.createElement('div');
      dd.id = 'garden-dropdown';
      dd.className = 'b-garden-dropdown';

      gardenGoals.forEach(g => {
        const item = document.createElement('button');
        item.className = 'b-garden-dropdown-item' + (g.id === activeGoal?.id ? ' active' : '');
        const emoji = gardenPlantEmoji(g.plantType);
        const pct   = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
        item.innerHTML = `<span>${emoji} ${escHtml(g.name)}</span><span class="b-garden-dd-pct">${pct}%</span>`;
        item.addEventListener('click', (ev) => {
          ev.stopPropagation();
          DB.set('gardenActiveGoalId', g.id);
          dd.remove();
          renderFinanzgarten();
        });
        dd.appendChild(item);
      });

      // Position: direkt unterhalb des Buttons, fixed im Viewport
      document.body.appendChild(dd);
      const rect = selectBtn.getBoundingClientRect();
      dd.style.position = 'fixed';
      dd.style.top  = (rect.bottom + 4) + 'px';
      dd.style.right = (window.innerWidth - rect.right) + 'px';
      dd.style.left = 'auto';

      // Schließen bei Klick außerhalb
      function closeDropdown(ev) {
        if (!dd.contains(ev.target) && ev.target !== selectBtn) {
          dd.remove();
          document.removeEventListener('click', closeDropdown);
        }
      }
      setTimeout(() => document.addEventListener('click', closeDropdown), 10);
    });
  }

  // Auswahl "Pflicht-Posten" vs. "Alle Posten" als verfolgter Zielbetrag —
  // ändert goal.itemsTrackFull + goal.target direkt (kein eigenes Modal),
  // gleiche Render-Kaskade wie andere Sparziel-Mutationen (z.B. goal-tx-save).
  card.querySelectorAll('.b-garden-track-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!activeGoal) return;
      const wantFull = btn.dataset.track === 'full';
      activeGoal.itemsTrackFull = wantFull;
      activeGoal.target = wantFull
        ? (typeof goalItemsFullTotal === 'function' ? goalItemsFullTotal(activeGoal) : activeGoal.target)
        : (typeof goalItemsRequiredTotal === 'function' ? goalItemsRequiredTotal(activeGoal) : activeGoal.target);
      saveBudgetGoals();
      renderFinanzgarten();
      renderBudgetGoals();
      if (typeof renderSparziele === 'function') renderSparziele();
      if (typeof renderSparplaner === 'function') renderSparplaner();
    });
  });
}

// Kontostand Modal — bearbeitet kontostand direkt
const kontostandModal = wireModal('kontostand-modal-overlay', {
  closeIds: ['kontostand-modal-close', 'kontostand-cancel'],
  inputId: 'kontostand-input',
  saveId: 'kontostand-save',
});
function openKontostandModal() {
  document.getElementById('kontostand-input').value = kontostand !== null ? kontostand.toFixed(2) : '';
  kontostandModal.open();
  setTimeout(() => document.getElementById('kontostand-input').focus(), 50);
}
document.getElementById('kontostand-save').addEventListener('click', () => {
  const val = parseFloat(document.getElementById('kontostand-input').value);
  if (isNaN(val)) return;
  kontostand = val;
  saveKontostand();
  kontostandModal.close();
  renderBudget();
});

// =========================
// BUDGET ROW
// =========================

// =========================
// LÖSCHEN — einheitlich mit Rückfrage (30) und Aufräumen (31)
// =========================
function confirmBudgetDelete(kind, name) {
  return hubConfirm({
    title: `${kind} löschen?`,
    message: `„${name}“ wird endgültig entfernt.`,
    confirmText: 'Löschen', danger: true,
  });
}
function deleteBudgetRecurring(id) {
  const r = budgetRecurring.find(x => x.id === id);
  budgetRecurring = budgetRecurring.filter(x => x.id !== id);
  saveBudgetRecurring();
  removeRecurringPaid(id);
  // Gelöschte Einnahme: alle Finanzierungen, die auf sie zeigen, entfernen
  if (r && r.type === 'income' && typeof removeFundingForSource === 'function') removeFundingForSource(id);
}
function deleteBudgetOnetime(id) {
  budgetOnetime = budgetOnetime.filter(x => x.id !== id);
  saveBudgetOnetime();
}
function deleteBudgetGoal(id) {
  budgetGoals = budgetGoals.filter(g => g.id !== id);
  saveBudgetGoals();
  if (DB.get('gardenActiveGoalId', null) === id) DB.set('gardenActiveGoalId', null);
  // Verknüpfte Sparpläne nicht ins Leere zeigen lassen
  if (typeof budgetSavingsPlans !== 'undefined' && budgetSavingsPlans.some(p => p.goalId === id)) {
    budgetSavingsPlans.forEach(p => { if (p.goalId === id) p.goalId = null; });
    saveBudgetSavingsPlans();
  }
}

function makeBudgetRow({ name, amount, type, priority, paid, subtitle, subtitleHtml, onEdit, onDel, onPaidToggle }) {
  const row = document.createElement('div');
  row.className = 'budget-row' + (paid ? ' budget-row-paid' : '');

  const left = document.createElement('div');
  left.className = 'budget-row-left';

  const nameRow = document.createElement('div');
  nameRow.className = 'budget-row-name-row';
  const nm = document.createElement('span');
  nm.className = 'budget-row-name';
  nm.textContent = name;
  if (type === 'expense') {
    const badge = document.createElement('span');
    badge.className = `budget-badge ${priorityClass(priority)}`;
    badge.textContent = priorityLabel(priority);
    nameRow.append(nm, badge);
  } else {
    nameRow.append(nm);
  }
  left.appendChild(nameRow);

  if (subtitleHtml) {
    const sub = document.createElement('div');
    sub.className = 'budget-row-sub-html';
    sub.innerHTML = subtitleHtml;
    left.appendChild(sub);
  } else if (subtitle) {
    const sub = document.createElement('span');
    sub.className = 'budget-row-sub';
    sub.textContent = subtitle;
    left.appendChild(sub);
  }

  const right = document.createElement('div');
  right.className = 'budget-row-right';

  const paidBtn = document.createElement('button');
  paidBtn.className = 'budget-paid-btn' + (paid ? ' paid' : '');
  paidBtn.title = paid ? 'Als offen markieren' : 'Als bezahlt markieren';
  paidBtn.textContent = paid ? '✓' : '○';
  paidBtn.addEventListener('click', e => { e.stopPropagation(); onPaidToggle(); });

  const amt = document.createElement('span');
  amt.className = 'budget-row-amount';
  amt.textContent = (type === 'income' ? '+' : '-') + fmtEuro(amount);
  amt.style.color = type === 'income' ? 'var(--budget-income)' : 'var(--budget-expense)';

  // Fehlende Knöpfe bekommen einen leeren Platzhalter gleicher Breite —
  // so stehen Kreis und Betrag in allen Zeilen exakt untereinander.
  const slot = () => { const s = document.createElement('span'); s.className = 'budget-row-slot'; s.setAttribute('aria-hidden', 'true'); return s; };
  right.append(paidBtn, amt);
  if (onEdit) {
    const editBtn = document.createElement('button');
    editBtn.className = 'budget-edit-btn';
    editBtn.title = 'Bearbeiten';
    editBtn.innerHTML = '&#9998;';
    editBtn.addEventListener('click', e => { e.stopPropagation(); onEdit(); });
    right.append(editBtn);
  } else right.append(slot());
  if (onDel) {
    const del = document.createElement('button');
    del.className = 'task-delete';
    del.textContent = '✕';
    del.addEventListener('click', onDel);
    right.append(del);
  } else right.append(slot());

  row.append(left, right);
  return row;
}

// =========================
// TIMELINE
// =========================

function renderBudgetTimeline(){
  const tl = document.getElementById('budget-timeline');
  tl.innerHTML = '';
  const now = new Date(); now.setHours(0,0,0,0);
  const end = new Date(now); end.setDate(end.getDate() + 59);
  const upcoming = [];
  // Nächste 60 Tage: wiederkehrende Posten über ihre echten Termine
  // (recurringOccurrencesInMonth — auch wöchentlich/2-wöchentlich; täglich
  // bewusst nicht, das würde die Liste fluten) plus Einmalbuchungen.
  const months = [];
  for (let d = new Date(now.getFullYear(), now.getMonth(), 1); d <= end; d.setMonth(d.getMonth() + 1)) {
    months.push([d.getFullYear(), d.getMonth() + 1]);
  }
  const startStr = isoDateYMD(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const endStr   = isoDateYMD(end.getFullYear(), end.getMonth() + 1, end.getDate());
  months.forEach(([y, m]) => {
    const mk = `${y}-${String(m).padStart(2, '0')}`;
    budgetRecurring.forEach(r => {
      if (r.freq === 'daily') return;
      recurringOccurrencesInMonth(r, y, m).forEach(o => {
        if (o.date < startStr || o.date > endStr) return;
        upcoming.push({ date: new Date(o.date + 'T00:00:00'), name: r.name, amount: r.amount,
          type: r.type, priority: r.priority || 'need', paid: isRecurringPaid(r.id, mk) });
      });
    });
    budgetOnetime.filter(e => e.monthKey === mk).forEach(e => {
      const ds = isoDateYMD(y, m, e.day || 1);
      if (ds < startStr || ds > endStr) return;
      upcoming.push({ date: new Date(ds + 'T00:00:00'), name: e.name, amount: e.amount,
        type: e.type, priority: e.priority || 'need', paid: !!e.paid });
    });
  });

  const prioOrder = { must: 0, need: 1, want: 2, none: 1 };
  upcoming.sort((a,b) => {
    const dd = a.date - b.date;
    if (dd !== 0) return dd;
    return (prioOrder[a.priority] ?? 1) - (prioOrder[b.priority] ?? 1);
  });

  upcoming.slice(0, 10).forEach(item => {
    const row = document.createElement('div');
    row.className = 'budget-timeline-row' + (item.paid ? ' budget-row-paid' : '');
    const ds = document.createElement('span'); ds.className = 'budget-timeline-date';
    ds.textContent = item.date.toLocaleDateString('de-DE', {day:'numeric', month:'short'});
    const nm = document.createElement('span'); nm.className = 'budget-timeline-name';
    nm.textContent = item.name;
    const badgeEl = document.createElement('span');
    if (item.type === 'expense') {
      badgeEl.className = `budget-badge ${priorityClass(item.priority)}`;
      badgeEl.textContent = priorityLabel(item.priority);
    }
    const am = document.createElement('span'); am.className = 'budget-timeline-amount';
    am.textContent = (item.type === 'income' ? '+' : '-') + fmtEuro(item.amount);
    am.style.color = item.type === 'income' ? 'var(--budget-income)' : 'var(--budget-expense)';
    row.append(ds, nm, badgeEl, am);
    tl.appendChild(row);
  });

  if (upcoming.length === 0) tl.innerHTML = '<div class="empty-state">Keine bevorstehenden Buchungen.</div>';
}

// =========================
// GOALS
// =========================

function renderBudgetGoals(){
  const container = document.getElementById('budget-goals-list');
  container.innerHTML = '';
  // Archivierte Sparziele gehören ins Archiv (siehe archiveGoal() in
  // budget-sparziele.js), nicht mehr in diese aktive Übersicht.
  const visibleGoals = budgetGoals.filter(g => !g.archived);
  if (visibleGoals.length === 0) { container.innerHTML = '<div class="empty-state">Noch keine Sparziele.</div>'; return; }
  visibleGoals.forEach(goal => {
    const pct  = goal.target > 0 ? Math.min(100, Math.round((goal.current/goal.target)*100)) : 0;
    const card = document.createElement('div'); card.className = 'budget-goal-card';
    const head = document.createElement('div'); head.className = 'budget-goal-head';
    const emoji = gardenPlantEmoji(goal.plantType);
    const nm   = document.createElement('span'); nm.className = 'budget-row-name';
    // Verknüpften Sparplan (falls vorhanden) rein informativ anzeigen —
    // sparplanForGoal() lebt in budget-sparplaene.js (später geladen),
    // daher defensiv per typeof prüfen (gleiches Muster wie bindMonthNav).
    const linkedPlan = typeof sparplanForGoal === 'function' ? sparplanForGoal(goal.id) : null;
    const linkHint = linkedPlan ? ` <span class="budget-badge" title="Verknüpfter Sparplan">🔗 ${escHtml(linkedPlan.name)}</span>` : '';
    nm.innerHTML = `<span class="budget-goal-emoji">${emoji}</span> ${escHtml(goal.name)} ${priorityBadge(goal.priority || 'need')}${linkHint}`;

    const actions = document.createElement('div'); actions.className = 'budget-goal-actions';
    const editBtn = document.createElement('button'); editBtn.className = 'budget-edit-btn';
    editBtn.title = 'Bearbeiten'; editBtn.innerHTML = '&#9998;';
    editBtn.addEventListener('click', e => { e.stopPropagation(); openEditGoalModal(goal); });
    actions.append(editBtn);
    if (typeof goalCompleted === 'function' && goalCompleted(goal)) {
      const archiveBtn = document.createElement('button'); archiveBtn.className = 'budget-edit-btn';
      archiveBtn.title = 'Archivieren'; archiveBtn.textContent = '📦';
      archiveBtn.addEventListener('click', e => { e.stopPropagation(); archiveGoal(goal.id); });
      actions.append(archiveBtn);
    }
    const del  = document.createElement('button'); del.className = 'task-delete'; del.textContent = '✕';
    del.addEventListener('click', async () => {
      if (!(await confirmBudgetDelete('Sparziel', goal.name))) return;
      deleteBudgetGoal(goal.id);
      renderBudget();
      if (typeof renderSparziele === 'function') renderSparziele();
    });
    actions.append(del);
    head.append(nm, actions);
    const bar  = document.createElement('div'); bar.className = 'budget-goal-bar';
    const fill = document.createElement('div'); fill.className = 'budget-goal-fill'; fill.style.width = pct + '%';
    bar.appendChild(fill);
    const info = document.createElement('div'); info.className = 'budget-goal-info-row';
    const txt  = document.createElement('span');
    txt.style.cssText = 'font-size:12px;color:var(--text-3);font-family:var(--mono);';
    txt.textContent = `${fmtEuro(goal.current)} / ${fmtEuro(goal.target)} (${pct}%)`;
    const btns = document.createElement('div'); btns.style.cssText = 'display:flex;gap:6px;';
    const dep  = document.createElement('button'); dep.className = 'btn-ghost'; dep.style.cssText = 'font-size:11px;padding:3px 10px;'; dep.textContent = 'Einzahlen';
    dep.addEventListener('click', () => openGoalTx(goal, 'deposit'));
    const wit  = document.createElement('button'); wit.className = 'btn-ghost'; wit.style.cssText = 'font-size:11px;padding:3px 10px;'; wit.textContent = 'Abheben';
    wit.addEventListener('click', () => openGoalTx(goal, 'withdraw'));
    btns.append(dep, wit); info.append(txt, btns);
    card.append(head, bar, info);
    container.appendChild(card);
  });
}

// =========================
// RECURRING MODAL (create + edit)
// =========================

let recurringType      = 'income';
let recurringFreq      = 'monthly';
let recurringPriority  = 'need';
let recurringCertainty = 'fixed';
let recurringEditId    = null;
// Nur für Einnahmen wählbar (siehe recurring-icon-row) — Standard, falls
// noch nichts gewählt wurde. Ausgaben speichern kein Icon.
let recurringIcon      = '💶';

// Sichtbarkeit der Sparplaner-Zusatzfelder je nach Rhythmus/Sicherheit
function updateRecurringSparplanFieldsVisibility() {
  document.getElementById('recurring-certainty-row').classList.toggle('hidden', recurringFreq !== 'monthly');
  document.getElementById('recurring-var-range-row').classList.toggle('hidden', recurringFreq !== 'monthly' || recurringCertainty !== 'variable');
  document.getElementById('recurring-sparplan-include-row').classList.toggle('hidden', recurringFreq !== 'yearly');

  // Bei "Variabel" ist der Betrag immer der Durchschnitt aus Min/Max —
  // manuelle Eingabe würde sonst von der Spanne abweichen können.
  const amountField = document.getElementById('recurring-amount');
  const isVariable = recurringFreq === 'monthly' && recurringCertainty === 'variable';
  amountField.readOnly = isVariable;
  amountField.classList.toggle('modal-input-readonly', isVariable);
  if (isVariable) syncRecurringAmountFromRange();
}

// "Jedem Euro einen Job": Finanzierung ist nur für Ausgaben sinnvoll —
// Einnahmen können nicht sich selbst finanzieren. Referenzbetrag für die
// Live-Diff-Anzeige ist der aktuell eingetragene Ausgabenbetrag.
function updateRecurringFundingVisibility() {
  const show = recurringType === 'expense';
  document.getElementById('recurring-funding-row').classList.toggle('hidden', !show);
  document.getElementById('recurring-funding-list').classList.toggle('hidden', !show);
}
// Icon-Auswahl ist nur für Einnahmen sinnvoll — Ausgaben haben keine
// eigene Icon-Anzeige (siehe resolveIncomeIcon() in budget-financing.js).
function updateRecurringIconVisibility() {
  document.getElementById('recurring-icon-row').classList.toggle('hidden', recurringType !== 'income');
}
function currentRecurringAmount() {
  return parseFloat(document.getElementById('recurring-amount').value) || 0;
}

function syncRecurringAmountFromRange() {
  const min = parseFloat(document.getElementById('recurring-var-min').value);
  const max = parseFloat(document.getElementById('recurring-var-max').value);
  const avg = round2(((isNaN(min) ? 0 : min) + (isNaN(max) ? 0 : max)) / 2);
  document.getElementById('recurring-amount').value = avg;
}

const recurringModal = wireModal('recurring-modal-overlay', {
  closeIds: ['recurring-modal-close', 'recurring-cancel'],
  inputId: 'recurring-name',
  saveId: 'recurring-save',
  onClose: () => { recurringEditId = null; },
});

function openRecurringModal(entry = null) {
  recurringEditId = entry ? entry.id : null;

  document.getElementById('recurring-modal-title').textContent =
    entry ? 'Buchung bearbeiten' : 'Wiederkehrender Posten';

  if (entry) {
    document.getElementById('recurring-name').value   = entry.name;
    document.getElementById('recurring-amount').value = entry.amount;
    recurringType      = entry.type;
    recurringFreq       = entry.freq;
    recurringPriority   = (entry.priority && entry.priority !== 'none') ? entry.priority : 'need';
    recurringCertainty  = entry.certainty === 'variable' ? 'variable' : 'fixed';
    // Bereits gewähltes Icon übernehmen — bei alten Einnahmen ohne Icon
    // (vor diesem Feature) die bisherige Namens-Heuristik als Startpunkt
    // zeigen, damit der Picker nicht leer/beliebig wirkt.
    recurringIcon = entry.type === 'income'
      ? (entry.icon || (typeof incomeIcon === 'function' ? incomeIcon(entry.name) : '💶'))
      : '💶';
    document.getElementById('recurring-var-min').value = entry.varMin ?? '';
    document.getElementById('recurring-var-max').value = entry.varMax ?? '';
    document.getElementById('recurring-sparplan-include').checked = entry.includeInSparplan !== false;
    document.getElementById('recurring-start-month').value = entry.startMonth || '';
    if (entry.freq === 'monthly') {
      document.getElementById('recurring-day').value        = entry.day || '';
      document.getElementById('recurring-date-day').value   = '';
      document.getElementById('recurring-date-month').value = '';
    } else if (entry.freq === 'weekly' || entry.freq === 'biweekly') {
      document.getElementById('recurring-day').value        = '';
      document.getElementById('recurring-date-day').value   = '';
      document.getElementById('recurring-date-month').value = '';
      document.getElementById('recurring-weekday').value    = entry.weekday ?? '1';
      document.getElementById('recurring-anchor-date').value = entry.anchorDate || todayIso();
    } else if (entry.freq === 'yearly') {
      document.getElementById('recurring-day').value        = '';
      document.getElementById('recurring-date-day').value   = entry.dateDay   || '';
      document.getElementById('recurring-date-month').value = entry.dateMonth || '';
    } else {
      // daily — keine Positionsangabe nötig
      document.getElementById('recurring-day').value        = '';
      document.getElementById('recurring-date-day').value   = '';
      document.getElementById('recurring-date-month').value = '';
    }
  } else {
    ['recurring-name','recurring-amount','recurring-day','recurring-date-day','recurring-date-month','recurring-var-min','recurring-var-max']
      .forEach(id => document.getElementById(id).value = '');
    document.getElementById('recurring-weekday').value = '1';
    document.getElementById('recurring-anchor-date').value = todayIso();
    recurringType = 'income'; recurringFreq = 'monthly'; recurringPriority = 'need'; recurringCertainty = 'fixed';
    recurringIcon = '💶';
    document.getElementById('recurring-sparplan-include').checked = true;
    document.getElementById('recurring-start-month').value = budgetMonthKey(new Date());
  }

  ['income','expense'].forEach(t =>
    document.getElementById(`recurring-type-${t}`).classList.toggle('active', t === recurringType));
  ['daily','weekly','biweekly','monthly','yearly'].forEach(f =>
    document.getElementById(`recurring-freq-${f}`).classList.toggle('active', f === recurringFreq));
  ['must','need','want'].forEach(p =>
    document.getElementById(`recurring-prio-${p}`).classList.toggle('active', p === recurringPriority));
  ['fixed','variable'].forEach(c =>
    document.getElementById(`recurring-certainty-${c}`).classList.toggle('active', c === recurringCertainty));

  document.getElementById('recurring-day-row').classList.toggle('hidden',  recurringFreq !== 'monthly');
  document.getElementById('recurring-date-row').classList.toggle('hidden', recurringFreq !== 'yearly');
  document.getElementById('recurring-weekday-row').classList.toggle('hidden', recurringFreq !== 'weekly' && recurringFreq !== 'biweekly');
  document.getElementById('recurring-anchor-row').classList.toggle('hidden', recurringFreq !== 'biweekly');
  // Priority row: always visible, but dimmed for income entries
  document.getElementById('recurring-prio-row').classList.remove('hidden');
  document.getElementById('recurring-prio-row').classList.toggle('budget-prio-row-dimmed', recurringType !== 'expense');
  document.querySelectorAll('#recurring-icon-picker .recurring-icon-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.icon === recurringIcon));
  updateRecurringSparplanFieldsVisibility();
  updateRecurringFundingVisibility();
  updateRecurringIconVisibility();
  if (typeof renderFundingEditor === 'function') {
    renderFundingEditor(document.getElementById('recurring-funding-list'), (entry && entry.funding) || [], currentRecurringAmount, 'rec-funding');
  }

  if (typeof updateAboCancelLink === 'function') updateAboCancelLink();
  recurringModal.open();
  setTimeout(() => document.getElementById('recurring-name').focus(), 50);
}

document.getElementById('add-recurring-btn').addEventListener('click', () => openRecurringModal());

['income','expense'].forEach(t => {
  document.getElementById(`recurring-type-${t}`).addEventListener('click', () => {
    recurringType = t;
    ['income','expense'].forEach(x =>
      document.getElementById(`recurring-type-${x}`).classList.toggle('active', x === t));
    document.getElementById('recurring-prio-row').classList.toggle('budget-prio-row-dimmed', t !== 'expense');
    updateRecurringFundingVisibility();
    updateRecurringIconVisibility();
  });
});
document.querySelectorAll('#recurring-icon-picker .recurring-icon-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    recurringIcon = btn.dataset.icon;
    document.querySelectorAll('#recurring-icon-picker .recurring-icon-btn').forEach(b =>
      b.classList.toggle('active', b === btn));
  });
});
['daily','weekly','biweekly','monthly','yearly'].forEach(f => {
  document.getElementById(`recurring-freq-${f}`).addEventListener('click', () => {
    recurringFreq = f;
    ['daily','weekly','biweekly','monthly','yearly'].forEach(x =>
      document.getElementById(`recurring-freq-${x}`).classList.toggle('active', x === f));
    document.getElementById('recurring-day-row').classList.toggle('hidden',  f !== 'monthly');
    document.getElementById('recurring-date-row').classList.toggle('hidden', f !== 'yearly');
    document.getElementById('recurring-weekday-row').classList.toggle('hidden', f !== 'weekly' && f !== 'biweekly');
    document.getElementById('recurring-anchor-row').classList.toggle('hidden', f !== 'biweekly');
    updateRecurringSparplanFieldsVisibility();
  });
});
['fixed','variable'].forEach(c => {
  document.getElementById(`recurring-certainty-${c}`).addEventListener('click', () => {
    recurringCertainty = c;
    ['fixed','variable'].forEach(x =>
      document.getElementById(`recurring-certainty-${x}`).classList.toggle('active', x === c));
    updateRecurringSparplanFieldsVisibility();
  });
});
['recurring-var-min','recurring-var-max'].forEach(id => {
  document.getElementById(id).addEventListener('input', () => {
    if (recurringCertainty === 'variable') syncRecurringAmountFromRange();
  });
});
['must','need','want'].forEach(p => {
  document.getElementById(`recurring-prio-${p}`).addEventListener('click', () => {
    recurringPriority = p;
    ['must','need','want'].forEach(x =>
      document.getElementById(`recurring-prio-${x}`).classList.toggle('active', x === p));
  });
});

document.getElementById('recurring-amount').addEventListener('input', () => {
  if (recurringType === 'expense' && typeof updateFundingDiff === 'function') {
    updateFundingDiff(document.getElementById('recurring-funding-list'), currentRecurringAmount(), 'rec-funding');
  }
});

document.getElementById('recurring-save').addEventListener('click', () => {
  const name = document.getElementById('recurring-name').value.trim();
  if (!name) return;

  // Sparplaner-Zusatzfelder — nur relevant/gesetzt je nach Rhythmus
  const certainty = recurringFreq === 'monthly' ? recurringCertainty : 'fixed';
  let varMin, varMax, amount;
  if (certainty === 'variable') {
    varMin = parseFloat(document.getElementById('recurring-var-min').value);
    varMax = parseFloat(document.getElementById('recurring-var-max').value);
    if (isNaN(varMin)) varMin = 0;
    if (isNaN(varMax)) varMax = 0;
    // amount ist bei Variabel IMMER der Durchschnitt aus Min/Max —
    // niemals ein separat eingegebener Wert (Quelle des früheren Bugs).
    amount = round2((varMin + varMax) / 2);
  } else {
    amount = parseFloat(document.getElementById('recurring-amount').value) || 0;
  }
  const includeInSparplan = recurringFreq === 'yearly'
    ? document.getElementById('recurring-sparplan-include').checked
    : true;
  const fundingVal = (recurringType === 'expense' && typeof readFundingEditor === 'function')
    ? readFundingEditor(document.getElementById('recurring-funding-list'), 'rec-funding')
    : null;

  function applySparplanFields(e) {
    e.certainty = certainty;
    if (certainty === 'variable') { e.varMin = varMin; e.varMax = varMax; }
    else { delete e.varMin; delete e.varMax; }
    e.includeInSparplan = includeInSparplan;
  }
  // Positionsfeld je Rhythmus — eine einzige Stelle für Neuanlage UND
  // Bearbeiten, damit sich beide Pfade nicht auseinanderentwickeln.
  function applyPositionFields(e) {
    delete e.day; delete e.weekday; delete e.dateDay; delete e.dateMonth; delete e.anchorDate;
    if (recurringFreq === 'monthly') {
      e.day = parseInt(document.getElementById('recurring-day').value) || 1;
    } else if (recurringFreq === 'weekly') {
      e.weekday = parseInt(document.getElementById('recurring-weekday').value);
      if (isNaN(e.weekday)) e.weekday = 1;
    } else if (recurringFreq === 'biweekly') {
      e.weekday = parseInt(document.getElementById('recurring-weekday').value);
      if (isNaN(e.weekday)) e.weekday = 1;
      e.anchorDate = document.getElementById('recurring-anchor-date').value || todayIso();
    } else if (recurringFreq === 'yearly') {
      e.dateDay   = parseInt(document.getElementById('recurring-date-day').value)   || 1;
      e.dateMonth = parseInt(document.getElementById('recurring-date-month').value) || 1;
    }
    // daily braucht kein Positionsfeld
    const startMonth = document.getElementById('recurring-start-month').value;
    if (/^\d{4}-\d{2}$/.test(startMonth)) e.startMonth = startMonth; else delete e.startMonth;
  }

  if (recurringEditId) {
    const idx = budgetRecurring.findIndex(r => r.id === recurringEditId);
    if (idx !== -1) {
      const e = budgetRecurring[idx];
      e.name     = name;
      e.amount   = amount;
      e.type     = recurringType;
      e.freq     = recurringFreq;
      e.priority = recurringType === 'expense' ? recurringPriority : 'none';
      if (recurringType === 'expense') e.funding = fundingVal; else delete e.funding;
      if (recurringType === 'income') e.icon = recurringIcon; else delete e.icon;
      applyPositionFields(e);
      applySparplanFields(e);
    }
  } else {
    const entry = {
      id: crypto.randomUUID(), name, amount,
      type: recurringType, freq: recurringFreq,
      priority: recurringType === 'expense' ? recurringPriority : 'none',
    };
    if (recurringType === 'expense') entry.funding = fundingVal;
    if (recurringType === 'income') entry.icon = recurringIcon;
    applyPositionFields(entry);
    applySparplanFields(entry);
    budgetRecurring.push(entry);
  }

  saveBudgetRecurring();
  recurringModal.close();
  renderBudget();
});

// =========================
// ONE-TIME MODAL
// =========================

let onetimeType = 'expense', onetimePriority = 'need';

// "Jedem Euro einen Job": Finanzierung nur für Ausgaben, gilt (anders
// als bei wiederkehrenden Ausgaben) NUR für den Monat dieser Buchung —
// die Engine wertet das über monthKey in financingAllocatedForIncome()
// bereits automatisch aus (budget-financing.js).
function updateOnetimeFundingVisibility() {
  const show = onetimeType === 'expense';
  document.getElementById('onetime-funding-row').classList.toggle('hidden', !show);
  document.getElementById('onetime-funding-list').classList.toggle('hidden', !show);
}
function currentOnetimeAmount() {
  return parseFloat(document.getElementById('onetime-amount').value) || 0;
}

const onetimeModal = wireModal('onetime-modal-overlay', {
  closeIds: ['onetime-modal-close', 'onetime-cancel'],
  inputId: 'onetime-name',
  saveId: 'onetime-save',
});

// editingOnetimeId !== null → onetime-save aktualisiert die bestehende Buchung
let editingOnetimeId = null;
function openOnetimeModal(entry = null) {
  editingOnetimeId = entry ? entry.id : null;
  document.getElementById('onetime-name').value = entry ? entry.name : '';
  document.getElementById('onetime-amount').value = entry ? entry.amount : '';
  // Standard: heute — oder der 1. des angezeigten Monats, wenn ein anderer
  // Monat offen ist (die Buchung soll dort landen, wo man gerade plant).
  const dateField = document.getElementById('onetime-date');
  const nowD = new Date();
  const shown = budgetMonthKey(budgetMonth);
  if (dateField) dateField.value = entry
    ? `${entry.monthKey}-${String(entry.day || 1).padStart(2, '0')}`
    : (shown === budgetMonthKey(nowD) ? todayIso() : `${shown}-01`);
  onetimeType = entry ? entry.type : 'expense';
  onetimePriority = entry && ['must','need','want'].includes(entry.priority) ? entry.priority : 'need';
  ['income','expense'].forEach(t =>
    document.getElementById(`onetime-type-${t}`).classList.toggle('active', t === onetimeType));
  setOnetimePriorityButtons(onetimePriority);
  document.getElementById('onetime-prio-row').classList.toggle('hidden', onetimeType !== 'expense');
  updateOnetimeFundingVisibility();
  if (typeof renderFundingEditor === 'function') {
    renderFundingEditor(document.getElementById('onetime-funding-list'), entry ? (entry.funding || []) : [], currentOnetimeAmount, 'onetime-funding');
  }
  onetimeModal.open();
  setTimeout(() => document.getElementById('onetime-name').focus(), 50);
}
document.getElementById('add-onetime-btn').addEventListener('click', () => openOnetimeModal());

document.getElementById('onetime-amount').addEventListener('input', () => {
  if (onetimeType === 'expense' && typeof updateFundingDiff === 'function') {
    updateFundingDiff(document.getElementById('onetime-funding-list'), currentOnetimeAmount, 'onetime-funding');
  }
});

['income','expense'].forEach(t => {
  document.getElementById(`onetime-type-${t}`).addEventListener('click', () => {
    onetimeType = t;
    ['income','expense'].forEach(x =>
      document.getElementById(`onetime-type-${x}`).classList.toggle('active', x === t));
    document.getElementById('onetime-prio-row').classList.toggle('hidden', t !== 'expense');
    updateOnetimeFundingVisibility();
  });
});
const setOnetimePriorityButtons = wirePriorityButtons('onetime', p => { onetimePriority = p; });

document.getElementById('onetime-save').addEventListener('click', () => {
  const name = document.getElementById('onetime-name').value.trim();
  if (!name) return;
  const amount = parseFloat(document.getElementById('onetime-amount').value) || 0;
  // Monat UND Tag aus dem Datumsfeld — vorher landete die Buchung immer im
  // gerade angezeigten Monat, egal welches Datum gewählt war.
  const dateField = document.getElementById('onetime-date');
  let day = new Date().getDate(), monthKey = budgetMonthKey(budgetMonth);
  if (dateField && /^\d{4}-\d{2}-\d{2}$/.test(dateField.value)) {
    monthKey = dateField.value.slice(0, 7);
    day = parseInt(dateField.value.slice(8, 10), 10);
  }
  const fields = {
    name, type: onetimeType, amount, monthKey, day,
    priority: onetimeType === 'expense' ? onetimePriority : 'none',
    funding: onetimeType === 'expense' && typeof readFundingEditor === 'function'
      ? readFundingEditor(document.getElementById('onetime-funding-list'), 'onetime-funding')
      : undefined,
  };
  const existing = editingOnetimeId ? budgetOnetime.find(e => e.id === editingOnetimeId) : null;
  if (existing) {
    // Bereits erledigte Buchung geändert: alte Wirkung auf den Kontostand
    // zurücknehmen, neue anwenden (sonst stimmt der Kontostand nicht mehr)
    if (existing.paid && kontostand !== null) {
      const eff = e => e.type === 'income' ? e.amount : -e.amount;
      kontostand = round2(kontostand - eff(existing) + eff(fields));
      saveKontostand();
    }
    Object.assign(existing, fields);
    if (!existing.funding) delete existing.funding;
  } else {
    const entry = { id: crypto.randomUUID(), ...fields, paid: false };
    if (!entry.funding) delete entry.funding;
    budgetOnetime.push(entry);
  }
  editingOnetimeId = null;
  saveBudgetOnetime();
  onetimeModal.close();
  renderBudget();
});

// =========================
// GOAL MODALS
// =========================

// editingGoalId !== null  → goal-save aktualisiert das bestehende Ziel (Name/Icon/
// Zielbetrag/ETA), der angesparte Betrag bleibt unberührt (nur über Einzahlen/Abheben).
// editingGoalId === null → goal-save legt ein neues Ziel an (inkl. Startbetrag).
let editingGoalId = null;
// NEU: Priorität des Sparziels (must/need/want) — nutzt dieselbe Badge-/
// Button-Logik wie die Ausgaben-Priorität (priorityBadge(), .budget-prio-btn).
let goalPriority = 'need';

const setGoalPriorityButtons = wirePriorityButtons('goal', p => { goalPriority = p; });

// ── Sparziel-Posten ("Aus Posten zusammensetzen") ───────────────────
// Alternative Eingabemethode für den Zielbetrag: Statt einer Zahl trägt
// man einzelne Posten (Name + Preis) ein, deren Summe beim Speichern zu
// goal.target wird (siehe goal-save unten). goal.target bleibt dadurch
// weiterhin das EINZIGE Feld, das Finanzgarten/Finanzierung/Sparprognose/
// Sparpläne lesen — goal.items ist rein die (optionale) Herkunft dieser
// Zahl, kein zusätzlicher Datenpfad für andere Module.
// Ein Posten kann zusätzlich als "optional" markiert werden (goal-item-
// optional-btn, z.B. für "wäre schön, aber nicht zwingend"). Welcher der
// beiden Gesamtpreise (nur Pflicht-Posten vs. alle Posten) tatsächlich als
// goal.target verfolgt wird, entscheidet NICHT dieses Modal, sondern der
// Finanzgarten (renderFinanzgarten() in budget.js, siehe dortige
// b-garden-track-btn-Buttons) — hier wird nur der aktuell aktive Modus
// (editingGoalItemsTrackFull) angezeigt, nicht verändert.
let editingGoalItemsTrackFull = true;
function createGoalItemRow(item) {
  const row = document.createElement('div');
  row.className = 'goal-item-row';
  row.dataset.itemId = (item && item.id) || crypto.randomUUID();
  const nameVal  = item && item.name  ? item.name.replace(/"/g, '&quot;') : '';
  const priceVal = item && item.price ? item.price : '';
  const isOptional = !!(item && item.optional);
  row.innerHTML = `
    <input type="text" class="modal-input goal-item-name" placeholder="Name" value="${nameVal}"/>
    <input type="number" class="modal-input goal-item-price" placeholder="0.00" step="0.01" min="0" value="${priceVal}"/>
    <button type="button" class="sz-icon-btn goal-item-optional-btn${isOptional ? ' active' : ''}" title="Optional (zählt nur zum vollen Gesamtpreis)">★</button>
    <button type="button" class="sz-icon-btn goal-item-delete" title="Entfernen">&#10005;</button>`;
  row.querySelector('.goal-item-delete').addEventListener('click', () => { row.remove(); updateGoalItemsTotal(); });
  row.querySelector('.goal-item-price').addEventListener('input', updateGoalItemsTotal);
  row.querySelector('.goal-item-optional-btn').addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('active');
    updateGoalItemsTotal();
  });
  return row;
}
function renderGoalItemsEditor(items) {
  const list = document.getElementById('goal-items-list');
  if (!list) return;
  list.innerHTML = '';
  (items || []).forEach(it => list.appendChild(createGoalItemRow(it)));
  updateGoalItemsTotal();
}
// Summen der aktuell im DOM stehenden Preise, unabhängig davon, ob eine
// Zeile schon einen Namen hat (der Nutzer tippt Preis/Name in beliebiger
// Reihenfolge) — Filterung auf "gültige" Posten passiert erst beim
// tatsächlichen Speichern in readGoalItemsEditor().
function goalItemsEditorSums() {
  const list = document.getElementById('goal-items-list');
  let required = 0, full = 0, hasOptional = false;
  (list ? Array.from(list.querySelectorAll('.goal-item-row')) : []).forEach(row => {
    const price = parseFloat(row.querySelector('.goal-item-price').value) || 0;
    full += price;
    if (row.querySelector('.goal-item-optional-btn').classList.contains('active')) hasOptional = true;
    else required += price;
  });
  return { required: round2(required), full: round2(full), hasOptional };
}
function updateGoalItemsTotal() {
  const toggle = document.getElementById('goal-items-toggle');
  const targetInput = document.getElementById('goal-target');
  const summary = document.getElementById('goal-items-summary');
  if (!toggle || !targetInput || !toggle.checked) return;
  const { required, full, hasOptional } = goalItemsEditorSums();
  const tracked = editingGoalItemsTrackFull ? full : required;
  targetInput.value = tracked || '';
  if (summary) {
    if (hasOptional) {
      const alt = editingGoalItemsTrackFull ? required : full;
      summary.classList.remove('hidden');
      summary.innerHTML = `Verfolgtes Ziel: <strong>${fmtEuro(tracked)}</strong> (${editingGoalItemsTrackFull ? 'alle Posten' : 'nur Pflicht-Posten'}) — ${editingGoalItemsTrackFull ? 'nur Pflicht-Posten' : 'alle Posten'} wären ${fmtEuro(alt)}. Auswahl im Finanzgarten.`;
    } else {
      summary.classList.add('hidden');
      summary.innerHTML = '';
    }
  }
}
function readGoalItemsEditor() {
  const list = document.getElementById('goal-items-list');
  if (!list) return [];
  return Array.from(list.querySelectorAll('.goal-item-row')).map(row => ({
    id: row.dataset.itemId,
    name: row.querySelector('.goal-item-name').value.trim(),
    price: round2(parseFloat(row.querySelector('.goal-item-price').value) || 0),
    optional: row.querySelector('.goal-item-optional-btn').classList.contains('active'),
  })).filter(it => it.name || it.price > 0);
}
function setGoalItemsMode(active) {
  document.getElementById('goal-items-section').classList.toggle('hidden', !active);
  document.getElementById('goal-target').readOnly = active;
  document.getElementById('goal-target').classList.toggle('goal-target-computed', active);
  if (active) updateGoalItemsTotal();
  else { const s = document.getElementById('goal-items-summary'); if (s) { s.classList.add('hidden'); s.innerHTML = ''; } }
}
document.getElementById('goal-items-toggle').addEventListener('change', (e) => {
  const active = e.target.checked;
  const list = document.getElementById('goal-items-list');
  // Beim erstmaligen Aktivieren mit einem bereits manuell eingetragenen
  // Zielbetrag: diesen als ersten Posten übernehmen, statt ihn stillschweigend
  // zu verwerfen — sonst "verschwindet" ein vorhandener Betrag beim Umschalten.
  if (active && list && !list.children.length) {
    const targetVal = parseFloat(document.getElementById('goal-target').value) || 0;
    const nameVal = document.getElementById('goal-name').value.trim() || 'Position 1';
    list.appendChild(createGoalItemRow(targetVal > 0 ? { name: nameVal, price: targetVal } : null));
  }
  setGoalItemsMode(active);
});
document.getElementById('goal-items-add').addEventListener('click', () => {
  const list = document.getElementById('goal-items-list');
  const row = createGoalItemRow(null);
  list.appendChild(row);
  updateGoalItemsTotal();
  row.querySelector('.goal-item-name').focus();
});

const goalModal = wireModal('goal-modal-overlay', {
  closeIds: ['goal-modal-close', 'goal-cancel'],
  inputId: 'goal-name',
  saveId: 'goal-save',
  onClose: () => { editingGoalId = null; },
});
function closeGoalModal() {
  goalModal.close();
}

document.getElementById('add-goal-btn').addEventListener('click', () => {
  editingGoalId = null;
  document.getElementById('goal-modal-title').textContent = 'Neues Sparziel';
  document.getElementById('goal-current-row').classList.remove('hidden');
  document.getElementById('goal-name').value = '';
  document.getElementById('goal-target').value = '';
  document.getElementById('goal-current').value = '';
  document.getElementById('goal-eta').value = '';
  document.getElementById('goal-category').value = '';
  document.getElementById('goal-description').value = '';
  document.getElementById('goal-startdate').value = '';
  document.getElementById('goal-reserve-active').checked = false;
  goalPriority = 'need';
  setGoalPriorityButtons(goalPriority);
  document.getElementById('goal-delete').classList.add('hidden');
  if (typeof renderFundingEditor === 'function') {
    renderFundingEditor(document.getElementById('goal-funding-list'), [], null, 'goal-funding');
  }
  document.getElementById('goal-items-toggle').checked = false;
  editingGoalItemsTrackFull = true;
  renderGoalItemsEditor([]);
  setGoalItemsMode(false);
  // Reset plant selector to first option
  const firstRadio = document.querySelector('input[name="goal-plant"]');
  if (firstRadio) firstRadio.checked = true;
  goalModal.open();
  setTimeout(() => document.getElementById('goal-name').focus(), 50);
});

function openEditGoalModal(goal) {
  editingGoalId = goal.id;
  document.getElementById('goal-modal-title').textContent = 'Sparziel bearbeiten';
  // Der angesparte Betrag wird hier bewusst nicht angezeigt/editiert —
  // Änderungen daran laufen ausschließlich über Einzahlen/Abheben.
  document.getElementById('goal-current-row').classList.add('hidden');
  document.getElementById('goal-name').value = goal.name;
  document.getElementById('goal-target').value = goal.target;
  document.getElementById('goal-eta').value = goal.eta || '';
  document.getElementById('goal-category').value = goal.category || '';
  document.getElementById('goal-description').value = goal.description || '';
  document.getElementById('goal-startdate').value = goal.startDate || '';
  document.getElementById('goal-reserve-active').checked = !!goal.reserveActive;
  goalPriority = goal.priority || 'need';
  setGoalPriorityButtons(goalPriority);
  document.getElementById('goal-delete').classList.remove('hidden');
  if (typeof renderFundingEditor === 'function') {
    const suggestedTotal = typeof goalMonthlyReserveEquivalent === 'function' ? goalMonthlyReserveEquivalent(goal) : null;
    renderFundingEditor(document.getElementById('goal-funding-list'), goal.funding || [], suggestedTotal > 0 ? suggestedTotal : null, 'goal-funding');
  }
  const hasItems = Array.isArray(goal.items) && goal.items.length > 0;
  document.getElementById('goal-items-toggle').checked = hasItems;
  editingGoalItemsTrackFull = goal.itemsTrackFull !== false;
  renderGoalItemsEditor(goal.items || []);
  setGoalItemsMode(hasItems);
  const radio = document.querySelector(`input[name="goal-plant"][value="${goal.plantType}"]`);
  if (radio) radio.checked = true;
  else { const firstRadio = document.querySelector('input[name="goal-plant"]'); if (firstRadio) firstRadio.checked = true; }
  goalModal.open();
  setTimeout(() => document.getElementById('goal-name').focus(), 50);
}

document.getElementById('goal-delete').addEventListener('click', async () => {
  if (!editingGoalId) return;
  const goal = budgetGoals.find(g => g.id === editingGoalId);
  if (!goal) return;
  if (!(await confirmBudgetDelete('Sparziel', goal.name))) return;
  deleteBudgetGoal(goal.id);
  closeGoalModal();
  renderBudgetGoals();
  renderFinanzgarten();
  if (typeof renderSparziele === 'function') renderSparziele();
  if (typeof renderSparplaner === 'function') renderSparplaner();
});
document.getElementById('goal-save').addEventListener('click', () => {
  const name = document.getElementById('goal-name').value.trim();
  if (!name) return;
  const itemsVal = document.getElementById('goal-items-toggle').checked ? readGoalItemsEditor() : [];
  const target = itemsVal.length
    ? (editingGoalItemsTrackFull
        ? round2(itemsVal.reduce((s, it) => s + it.price, 0))
        : round2(itemsVal.filter(it => !it.optional).reduce((s, it) => s + it.price, 0)))
    : (parseFloat(document.getElementById('goal-target').value) || 0);
  const plantRadio = document.querySelector('input[name="goal-plant"]:checked');
  const plantType = plantRadio ? plantRadio.value : 'sunflower';
  const etaVal = document.getElementById('goal-eta').value || null;
  const categoryVal    = document.getElementById('goal-category').value.trim() || null;
  const descriptionVal = document.getElementById('goal-description').value.trim() || null;
  const startDateVal   = document.getElementById('goal-startdate').value || null;
  const reserveActiveVal = document.getElementById('goal-reserve-active').checked;
  const fundingVal = typeof readFundingEditor === 'function'
    ? readFundingEditor(document.getElementById('goal-funding-list'), 'goal-funding')
    : [];

  if (editingGoalId) {
    const goal = budgetGoals.find(g => g.id === editingGoalId);
    if (goal) {
      goal.name = name;
      goal.target = target;
      goal.items = itemsVal;
      goal.itemsTrackFull = editingGoalItemsTrackFull;
      goal.plantType = plantType;
      goal.eta = etaVal;
      goal.priority = goalPriority;
      goal.category = categoryVal;
      goal.description = descriptionVal;
      goal.startDate = startDateVal;
      goal.reserveActive = reserveActiveVal;
      goal.funding = fundingVal;
    }
    editingGoalId = null;
  } else {
    const current = parseFloat(document.getElementById('goal-current').value) || 0;
    budgetGoals.push({
      id: crypto.randomUUID(), name, target, items: itemsVal, itemsTrackFull: editingGoalItemsTrackFull, current, plantType, eta: etaVal, priority: goalPriority,
      category: categoryVal, description: descriptionVal, startDate: startDateVal,
      reserveActive: reserveActiveVal, funding: fundingVal,
    });
  }
  saveBudgetGoals();
  goalModal.close();
  renderBudgetGoals();
  renderFinanzgarten();
  renderSparplaner();
  if (typeof renderSparziele === 'function') renderSparziele();
});

// Ein gemeinsames Modal für Sparziel-Transaktionen (Einzahlen/Abheben)
// UND Schulden-Zahlungen (Bezahlen) — strukturell identisch (ein Betrag,
// eine Zielgröße), nur die Sprache unterscheidet sich. txKind steuert,
// welches Objekt/welche Felder betroffen sind.
// =========================
// DEBT MODAL (Raten & Schulden — create + edit)
// Strukturell fast identisch zum Sparziel-Modal, bewusst andere Sprache.
// =========================
let editingDebtId = null;
let debtPriority = 'need';

const setDebtPriorityButtons = wirePriorityButtons('debt', p => { debtPriority = p; });

const debtModal = wireModal('debt-modal-overlay', {
  closeIds: ['debt-modal-close', 'debt-cancel'],
  inputId: 'debt-name',
  saveId: 'debt-save',
  onClose: () => { editingDebtId = null; },
});
function closeDebtModal() {
  debtModal.close();
}

document.getElementById('debt-add-btn').addEventListener('click', () => {
  editingDebtId = null;
  document.getElementById('debt-modal-title').textContent = 'Neue Schuld';
  document.getElementById('debt-paid-row').classList.remove('hidden');
  document.getElementById('debt-name').value = '';
  document.getElementById('debt-original').value = '';
  document.getElementById('debt-paid').value = '';
  document.getElementById('debt-duedate').value = '';
  document.getElementById('debt-description').value = '';
  document.getElementById('debt-reserve-active').checked = false;
  debtPriority = 'need';
  setDebtPriorityButtons(debtPriority);
  document.getElementById('debt-delete').classList.add('hidden');
  if (typeof renderFundingEditor === 'function') {
    renderFundingEditor(document.getElementById('debt-funding-list'), [], null, 'debt-funding');
  }
  debtModal.open();
  setTimeout(() => document.getElementById('debt-name').focus(), 50);
});

function openEditDebtModal(debt) {
  editingDebtId = debt.id;
  document.getElementById('debt-modal-title').textContent = 'Schuld bearbeiten';
  // Der bereits bezahlte Betrag wird hier bewusst nicht angezeigt/editiert —
  // Änderungen laufen ausschließlich über "Bezahlen".
  document.getElementById('debt-paid-row').classList.add('hidden');
  document.getElementById('debt-name').value = debt.name;
  document.getElementById('debt-original').value = debt.originalAmount;
  document.getElementById('debt-duedate').value = debt.dueDate || '';
  document.getElementById('debt-description').value = debt.description || '';
  document.getElementById('debt-reserve-active').checked = !!debt.reserveActive;
  debtPriority = debt.priority || 'need';
  setDebtPriorityButtons(debtPriority);
  document.getElementById('debt-delete').classList.remove('hidden');
  if (typeof renderFundingEditor === 'function') {
    renderFundingEditor(document.getElementById('debt-funding-list'), debt.funding || [], null, 'debt-funding');
  }
  debtModal.open();
  setTimeout(() => document.getElementById('debt-name').focus(), 50);
}

document.getElementById('debt-delete').addEventListener('click', async () => {
  if (!editingDebtId) return;
  const debt = budgetDebts.find(d => d.id === editingDebtId);
  if (!debt) return;
  if (!(await confirmBudgetDelete('Schuld', debt.name))) return;
  budgetDebts = budgetDebts.filter(d => d.id !== debt.id);
  saveBudgetDebts();
  closeDebtModal();
  if (typeof renderSchulden === 'function') renderSchulden();
  if (typeof renderFinanzanalyse === 'function') renderFinanzanalyse();
});
document.getElementById('debt-save').addEventListener('click', () => {
  const name = document.getElementById('debt-name').value.trim();
  if (!name) return;
  const originalAmount = parseFloat(document.getElementById('debt-original').value) || 0;
  const dueDateVal = document.getElementById('debt-duedate').value || null;
  const descriptionVal = document.getElementById('debt-description').value.trim() || null;
  const reserveActiveVal = document.getElementById('debt-reserve-active').checked;
  const fundingVal = typeof readFundingEditor === 'function'
    ? readFundingEditor(document.getElementById('debt-funding-list'), 'debt-funding')
    : [];

  if (editingDebtId) {
    const debt = budgetDebts.find(d => d.id === editingDebtId);
    if (debt) {
      debt.name = name;
      debt.originalAmount = originalAmount;
      debt.dueDate = dueDateVal;
      debt.description = descriptionVal;
      debt.priority = debtPriority;
      debt.reserveActive = reserveActiveVal;
      debt.funding = fundingVal;
    }
    editingDebtId = null;
  } else {
    const paidAmount = parseFloat(document.getElementById('debt-paid').value) || 0;
    budgetDebts.push({
      id: crypto.randomUUID(), name, originalAmount, paidAmount,
      dueDate: dueDateVal, description: descriptionVal, priority: debtPriority,
      reserveActive: reserveActiveVal, funding: fundingVal, createdAt: Date.now(),
    });
  }
  saveBudgetDebts();
  closeDebtModal();
  if (typeof renderSchulden === 'function') renderSchulden();
  if (typeof renderFinanzanalyse === 'function') renderFinanzanalyse();
});

let goalTxTarget = null, goalTxMode = 'deposit', goalTxKind = 'goal';
const goalTxModal = wireModal('goal-tx-modal-overlay', {
  closeIds: ['goal-tx-close', 'goal-tx-cancel'],
  inputId: 'goal-tx-amount',
  saveId: 'goal-tx-save',
  onClose: () => { goalTxTarget = null; },
});
// „Kontostand anpassen“: dieselbe Regel wie bei einer erledigten Sparplan-
// Rate (sparplanApplyDeposit) — Geld, das ins Sparziel/in die Tilgung geht,
// verlässt den Kontostand und erscheint als bezahlte Buchung im Monat.
// Vorher änderte „Einzahlen“ den Kontostand nie, eine Sparplan-Rate schon —
// dasselbe Geld bewegte sich je nach Weg unterschiedlich. Die zuletzt
// gewählte Einstellung wird gemerkt (budgetTxAdjustKs).
function prepareGoalTxKsRow() {
  const row = document.getElementById('goal-tx-ks-row');
  const cb  = document.getElementById('goal-tx-ks');
  const sub = document.getElementById('goal-tx-ks-sub');
  if (!row || !cb) return;
  row.classList.toggle('hidden', kontostand === null);
  cb.checked = DB.get('budgetTxAdjustKs', true);
  if (sub) sub.textContent = goalTxMode === 'withdraw'
    ? 'Betrag wird dem Kontostand gutgeschrieben und als Buchung vermerkt'
    : 'Betrag wird vom Kontostand abgezogen und als Buchung vermerkt';
}
function openGoalTx(goal, mode) {
  goalTxTarget = goal; goalTxMode = mode; goalTxKind = 'goal';
  document.getElementById('goal-tx-title').textContent =
    mode === 'deposit' ? `Einzahlen — ${goal.name}` : `Abheben — ${goal.name}`;
  document.getElementById('goal-tx-amount').value = '';
  prepareGoalTxKsRow();
  goalTxModal.open();
  setTimeout(() => document.getElementById('goal-tx-amount').focus(), 50);
}
function openDebtTx(debt) {
  goalTxTarget = debt; goalTxMode = 'pay'; goalTxKind = 'debt';
  document.getElementById('goal-tx-title').textContent = `Bezahlen — ${debt.name}`;
  document.getElementById('goal-tx-amount').value = '';
  prepareGoalTxKsRow();
  goalTxModal.open();
  setTimeout(() => document.getElementById('goal-tx-amount').focus(), 50);
}
// Bezahlte Buchung für den laufenden Monat + Kontostand-Änderung
function bookKontostandMovement(name, amount, type, priority) {
  if (kontostand === null || amount <= 0.005) return;
  const now = new Date();
  budgetOnetime.push({
    id: crypto.randomUUID(), name, type, amount: round2(amount),
    monthKey: budgetMonthKey(now), day: now.getDate(),
    priority: type === 'expense' ? (priority || 'need') : 'none', paid: true,
  });
  saveBudgetOnetime();
  kontostand = round2(kontostand + (type === 'income' ? amount : -amount));
  saveKontostand();
}
document.getElementById('goal-tx-save').addEventListener('click', () => {
  if (!goalTxTarget) return;
  const amt = Math.abs(parseFloat(document.getElementById('goal-tx-amount').value) || 0);
  if (amt <= 0.005) return;
  const adjustKs = kontostand !== null && document.getElementById('goal-tx-ks')?.checked;
  if (kontostand !== null) DB.set('budgetTxAdjustKs', !!document.getElementById('goal-tx-ks')?.checked);
  if (goalTxKind === 'debt') {
    const before = goalTxTarget.paidAmount || 0;
    goalTxTarget.paidAmount = round2(Math.min(goalTxTarget.originalAmount, Math.max(0, before + amt)));
    saveBudgetDebts();
    if (adjustKs) bookKontostandMovement(`Tilgung — ${goalTxTarget.name}`, goalTxTarget.paidAmount - before, 'expense', goalTxTarget.priority);
    if (typeof renderSchulden === 'function') renderSchulden();
    if (typeof renderFinanzanalyse === 'function') renderFinanzanalyse();
  } else {
    const before = goalTxTarget.current || 0;
    goalTxTarget.current = round2(Math.max(0, goalTxMode === 'deposit' ? before + amt : before - amt));
    saveBudgetGoals();
    if (adjustKs) {
      const delta = goalTxTarget.current - before;
      if (delta > 0) bookKontostandMovement(`Sparziel — ${goalTxTarget.name}`, delta, 'expense', 'need');
      else bookKontostandMovement(`Aus Sparziel — ${goalTxTarget.name}`, -delta, 'income');
    }
    if (typeof renderSparziele === 'function') renderSparziele();
  }
  goalTxModal.close();
  renderBudget();
});

// =========================
// FINANZBAUM KONFIGURATION
// =========================

function openFinanzbaumModal() {
  const levels = getTreeLevels();
  const rows   = document.getElementById('finanzbaum-config-rows');
  // RPG-Theme: der Finanzbaum ist dort der Schatzhort (budget-schatzkammer.js)
  const treasure = isTreasureStyle();
  document.getElementById('finanzbaum-modal-title').textContent = treasure ? '💰 Schatzhort konfigurieren' : '🌱 Finanzbaum konfigurieren';
  document.getElementById('finanzbaum-modal-hint').textContent = treasure
    ? 'Lege fest, ab welchem Kontostand der Schatzhort in die nächste Stufe wächst.'
    : 'Lege fest, ab welchem Kontostand der Baum in die nächste Wachstumsstufe wechselt.';
  rows.innerHTML = '';
  levels.forEach((lv, i) => {
    const row = document.createElement('div');
    row.className = 'finanzbaum-config-row';
    row.innerHTML = `
      <label class="finanzbaum-config-label">${escHtml(treasure ? hoardStageLabel(lv) : lv.label)}</label>
      <div class="finanzbaum-config-input-wrap">
        <input type="number" class="modal-input finanzbaum-min-input" data-index="${i}"
          value="${lv.min}" min="0" step="50"
          style="width:110px;padding:6px 10px;font-size:13px;"
          ${i === 0 ? 'disabled title="Startpunkt ist immer 0 €"' : ''}/>
        <span class="finanzbaum-config-unit">€</span>
      </div>`;
    rows.appendChild(row);
  });
  finanzbaumModal.open();
}

const finanzbaumModal = wireModal('finanzbaum-modal-overlay', {
  closeIds: ['finanzbaum-modal-close', 'finanzbaum-config-cancel'],
});

document.getElementById('finanzbaum-config-save').addEventListener('click', () => {
  const inputs = document.querySelectorAll('.finanzbaum-min-input');
  const mins   = Array.from(inputs).map((inp, i) => {
    if (i === 0) return 0; // Stufe 0 immer 0
    return Math.max(0, parseFloat(inp.value) || 0);
  });
  // Validierung: aufsteigend
  for (let i = 1; i < mins.length; i++) {
    if (mins[i] <= mins[i-1]) {
      inputs[i].setCustomValidity(`Muss größer als ${mins[i-1]} sein`);
      inputs[i].reportValidity();
      return;
    }
    inputs[i].setCustomValidity('');
  }
  DB.set('finanzbaumLevels', mins);
  finanzbaumModal.close();
  renderFinanzgarten();
});

// =========================
// BUDGET-ARCHIV (erfüllte Sparziele / beglichene Schulden)
// Erreichbar über den Einstellungen-Button im Budget-Header. Archivieren
// selbst (archiveGoal/restoreGoal in budget-sparziele.js, archiveDebt/
// restoreDebt in budget-debts.js) löscht nichts — nur dieses Modal zeigt
// an, was aktuell archiviert ist, und bietet die Wiederherstellung an.
// =========================

// =========================
// MONATSRÜCKBLICK (33) — ruhige Balken, keine Tabellen
// =========================
const budgetRueckblickModal = wireModal('budget-rueckblick-modal-overlay', {
  closeIds: ['budget-rueckblick-modal-close'],
});

// Summen eines Monats: wiederkehrende Posten (Stand heute) + Einmalbuchungen
function budgetMonthTotals(y, m) {
  const mk = `${y}-${String(m).padStart(2, '0')}`;
  let income = 0, expense = 0;
  getMonthRecurringItems(y, m).forEach(i => { if (i.type === 'income') income += i.amount; else expense += i.amount; });
  budgetOnetime.forEach(e => {
    if (e.monthKey !== mk) return;
    if (e.type === 'income') income += e.amount; else expense += e.amount;
  });
  return { mk, income: round2(income), expense: round2(expense) };
}

// Ansicht: 'six' = letzte sechs Monate (bis zum angezeigten Monat), 'year' = ein
// Kalenderjahr (Jahresübersicht). Künftige Monate im Jahr sind die Planung nach
// heutigem Stand und erscheinen blasser.
let budgetRbMode = 'six', budgetRbYear = new Date().getFullYear();
function openBudgetRueckblick(mode = 'six') {
  budgetRbMode = mode;
  budgetRbYear = mode === 'year' ? new Date().getFullYear() : budgetRbYear;
  renderBudgetRueckblick();
  budgetRueckblickModal.open();
}

function renderBudgetRueckblick() {
  const body = document.getElementById('budget-rueckblick-body');
  if (!body) return;
  const year = budgetRbMode === 'year';
  const nowMk = budgetMonthKey(new Date());
  const months = [];
  if (year) {
    for (let m = 0; m < 12; m++) { const d = new Date(budgetRbYear, m, 1); months.push({ date: d, ...budgetMonthTotals(budgetRbYear, m + 1) }); }
  } else {
    for (let k = 5; k >= 0; k--) {
      const d = new Date(budgetMonth.getFullYear(), budgetMonth.getMonth() - k, 1);
      months.push({ date: d, ...budgetMonthTotals(d.getFullYear(), d.getMonth() + 1) });
    }
  }
  months.forEach(x => { x.planned = year && x.mk > nowMk; });
  const hint = document.getElementById('budget-rueckblick-hint');
  if (hint) hint.textContent = year
    ? `Einnahmen und Ausgaben in ${budgetRbYear}: wiederkehrende Posten nach heutigem Stand plus Einmalbuchungen. Blasse Monate sind noch Planung. Klick auf einen Monat öffnet ihn.`
    : 'Einnahmen und Ausgaben der letzten sechs Monate — wiederkehrende Posten nach heutigem Stand, dazu die Einmalbuchungen des jeweiligen Monats. Klick auf einen Monat öffnet ihn.';
  const tabs = `
    <div class="b-rb-tabs">
      <button type="button" class="b-tip-btn${year ? '' : ' primary'}" data-rb="six">Letzte 6 Monate</button>
      <button type="button" class="b-tip-btn${year ? ' primary' : ''}" data-rb="year">Jahr</button>
      ${year ? `<span class="b-rb-yearnav"><button type="button" class="b-rb-yearbtn" data-year="-1" aria-label="Vorjahr">‹</button><b>${budgetRbYear}</b><button type="button" class="b-rb-yearbtn" data-year="1" aria-label="Folgejahr">›</button></span>` : ''}
    </div>`;
  const max = Math.max(1, ...months.map(x => Math.max(x.income, x.expense)));
  const avgSaldo = round2(months.reduce((s, x) => s + x.income - x.expense, 0) / months.length);
  const done = months.filter(x => !x.planned);
  const doneSaldo = round2(done.reduce((s, x) => s + x.income - x.expense, 0));
  const yearSaldo = round2(months.reduce((s, x) => s + x.income - x.expense, 0));
  const span = done.length ? `${done[0].date.toLocaleDateString('de-DE', { month: 'short' })}–${done[done.length - 1].date.toLocaleDateString('de-DE', { month: 'short' })}` : '';
  const foot = year
    ? `<span class="b-rb-avg">${done.length ? `Bis jetzt (${escHtml(span)}): <b class="${doneSaldo < 0 ? 'expense' : 'income'}">${fmtEuroSigned(doneSaldo)}</b>` : 'Noch keine abgeschlossenen Monate'}</span>
       <span class="b-rb-avg">Ganzes Jahr geplant: <b class="${yearSaldo < 0 ? 'expense' : 'income'}">${fmtEuroSigned(yearSaldo)}</b></span>`
    : `<span class="b-rb-avg">Ø Saldo: <b class="${avgSaldo < 0 ? 'expense' : 'income'}">${fmtEuroSigned(avgSaldo)}</b></span>`;
  body.innerHTML = tabs + months.map(x => {
    const saldo = round2(x.income - x.expense);
    const label = x.date.toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
    return `
      <button type="button" class="b-rb-row${x.mk === budgetMonthKey(budgetMonth) ? ' current' : ''}${x.planned ? ' planned' : ''}" data-mk="${x.mk}" title="${escHtml(budgetMonthLabel(x.date))} öffnen${x.planned ? ' (Planung)' : ''}">
        <span class="b-rb-month">${escHtml(label)}</span>
        <span class="b-rb-bars">
          <span class="b-rb-bar income" style="width:${(x.income / max * 100).toFixed(1)}%"></span>
          <span class="b-rb-bar expense" style="width:${(x.expense / max * 100).toFixed(1)}%"></span>
        </span>
        <span class="b-rb-vals">
          <span class="income">+${fmtEuro(x.income)}</span>
          <span class="expense">-${fmtEuro(x.expense)}</span>
        </span>
        <span class="b-rb-saldo ${saldo < 0 ? 'expense' : 'income'}">${fmtEuroSigned(saldo)}</span>
      </button>`;
  }).join('') + `
    <div class="b-rb-foot">
      <span><i class="b-rb-key income"></i>Einnahmen</span>
      <span><i class="b-rb-key expense"></i>Ausgaben</span>
      ${foot}
    </div>`;
  body.querySelectorAll('[data-rb]').forEach(b => b.addEventListener('click', () => {
    budgetRbMode = b.dataset.rb;
    if (budgetRbMode === 'year') budgetRbYear = budgetMonth.getFullYear();
    renderBudgetRueckblick();
  }));
  body.querySelectorAll('[data-year]').forEach(b => b.addEventListener('click', () => {
    budgetRbYear += Number(b.dataset.year);
    renderBudgetRueckblick();
  }));
  body.querySelectorAll('.b-rb-row').forEach(btn => btn.addEventListener('click', () => {
    const [y, m] = btn.dataset.mk.split('-').map(Number);
    budgetMonth = new Date(y, m - 1, 1);
    budgetRueckblickModal.close();
    renderBudget();
  }));
}

// =========================
// CSV-EXPORT (34) — angezeigter Monat, Excel-tauglich (Semikolon,
// Dezimalkomma, UTF-8 mit BOM). Download per Blob-Link (klappt auch
// unter file://, kein fetch nötig).
// =========================
function exportBudgetMonthCsv(month) {
  const y = month.getFullYear(), m = month.getMonth() + 1;
  const mk = budgetMonthKey(month);
  const num = v => round2(v).toFixed(2).replace('.', ',');
  const cell = v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const rows = [['Datum', 'Name', 'Art', 'Typ', 'Priorität', 'Betrag', 'Status']];
  const date = d => `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
  getMonthRecurringItems(y, m).forEach(i => rows.push([
    date(i.day || 1), (i.isAverage ? 'Ø ' : '') + i.name, 'wiederkehrend',
    i.type === 'income' ? 'Einnahme' : 'Ausgabe', i.type === 'income' ? '' : priorityLabel(i.priority || 'need'),
    num(i.type === 'income' ? i.amount : -i.amount), isRecurringPaid(i.id, mk) ? 'erledigt' : 'offen',
  ]));
  budgetOnetime.filter(e => e.monthKey === mk).forEach(e => rows.push([
    date(e.day || 1), e.name, 'einmalig',
    e.type === 'income' ? 'Einnahme' : 'Ausgabe', e.type === 'income' ? '' : priorityLabel(e.priority || 'need'),
    num(e.type === 'income' ? e.amount : -e.amount), e.paid ? 'erledigt' : 'offen',
  ]));
  const head = rows.shift();
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  const csv = '\ufeff' + [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `budget-${mk}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const budgetArchivModal = wireModal('budget-archiv-modal-overlay', {
  closeIds: ['budget-archiv-modal-close'],
});

function renderBudgetArchiv(){
  const goalsList = document.getElementById('budget-archiv-goals-list');
  const debtsList = document.getElementById('budget-archiv-debts-list');
  if (!goalsList || !debtsList) return;

  goalsList.innerHTML = '';
  const archivedGoals = budgetGoals.filter(g => g.archived);
  if (!archivedGoals.length) {
    goalsList.innerHTML = '<p class="modal-hint">Noch keine archivierten Sparziele.</p>';
  } else {
    archivedGoals.forEach(goal => {
      const row = document.createElement('div'); row.className = 'budget-archiv-row';
      const emoji = gardenPlantEmoji(goal.plantType);

      const info = document.createElement('div'); info.className = 'budget-archiv-info';
      const name = document.createElement('div'); name.className = 'archive-project-name';
      name.textContent = `${emoji} ${goal.name}`;
      const meta = document.createElement('div'); meta.className = 'archive-project-meta';
      meta.textContent = `${fmtEuro(goal.current)} / ${fmtEuro(goal.target)}`;
      info.append(name, meta);

      const restoreBtn = document.createElement('button');
      restoreBtn.className = 'btn-ghost'; restoreBtn.style.cssText = 'font-size:12px;flex-shrink:0;';
      restoreBtn.textContent = '↩ Wiederherstellen';
      restoreBtn.addEventListener('click', () => restoreGoal(goal.id));

      row.append(info, restoreBtn);
      goalsList.appendChild(row);
    });
  }

  debtsList.innerHTML = '';
  const archivedDebts = budgetDebts.filter(d => d.archived);
  if (!archivedDebts.length) {
    debtsList.innerHTML = '<p class="modal-hint">Noch keine archivierten Schulden.</p>';
  } else {
    archivedDebts.forEach(debt => {
      const row = document.createElement('div'); row.className = 'budget-archiv-row';

      const info = document.createElement('div'); info.className = 'budget-archiv-info';
      const name = document.createElement('div'); name.className = 'archive-project-name';
      name.textContent = `💳 ${debt.name}`;
      const meta = document.createElement('div'); meta.className = 'archive-project-meta';
      meta.textContent = `Vollständig beglichen · ${fmtEuro(debt.originalAmount)}`;
      info.append(name, meta);

      const restoreBtn = document.createElement('button');
      restoreBtn.className = 'btn-ghost'; restoreBtn.style.cssText = 'font-size:12px;flex-shrink:0;';
      restoreBtn.textContent = '↩ Wiederherstellen';
      restoreBtn.addEventListener('click', () => restoreDebt(debt.id));

      row.append(info, restoreBtn);
      debtsList.appendChild(row);
    });
  }
}

// =========================
// KOPFZEILEN-MENÜ — vereint Finanzbaum-Konfiguration und Archiv-Zugriff
// in einem Button neben dem "Budget"-Titel (vorher zwei einzelne Icons
// im #budget-actions-Bereich; auf Mobile rutschten sie dort isoliert
// unter den vollbreiten Monatspicker). Gleiches Dropdown-Muster wie
// .b-garden-dropdown/.task-status-dropdown: an <body> angehängt (fixed),
// umgeht overflow:hidden der umgebenden Elemente.
// =========================
let budgetHeaderMenuEl = null;
function getBudgetHeaderMenuEl() {
  if (!budgetHeaderMenuEl) {
    budgetHeaderMenuEl = document.createElement('div');
    budgetHeaderMenuEl.className = 'b-header-dropdown';
    document.body.appendChild(budgetHeaderMenuEl);
  }
  return budgetHeaderMenuEl;
}
function closeBudgetHeaderMenu() {
  if (budgetHeaderMenuEl) budgetHeaderMenuEl.classList.remove('open');
}
document.addEventListener('click', closeBudgetHeaderMenu);
document.addEventListener('scroll', closeBudgetHeaderMenu, true);
window.addEventListener('resize', closeBudgetHeaderMenu);

const budgetHeaderMenuBtn = document.getElementById('budget-header-menu-btn');
if (budgetHeaderMenuBtn) {
  budgetHeaderMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = getBudgetHeaderMenuEl();
    const wasOpen = menu.classList.contains('open');
    closeBudgetHeaderMenu();
    if (wasOpen) return;

    menu.innerHTML = `
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-finanzbaum">${isTreasureStyle() ? '💰 Schatzhort konfigurieren' : '🌳 Finanzbaum konfigurieren'}</button>
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-taschengeld">🪙 Taschengeld-Berechnung</button>
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-archiv">📦 Archiv</button>
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-rueckblick">📊 Monatsrückblick</button>
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-jahr">📅 Jahresübersicht</button>
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-csv">⬇️ Monat als CSV exportieren</button>
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-import">🏦 Kontoauszug importieren</button>
      <button type="button" class="b-header-dropdown-item" id="budget-header-menu-template">📋 Vorlage laden</button>
    `;
    const rect = budgetHeaderMenuBtn.getBoundingClientRect();
    menu.style.top   = (rect.bottom + 6) + 'px';
    menu.style.right = (window.innerWidth - rect.right) + 'px';
    menu.classList.add('open');

    document.getElementById('budget-header-menu-finanzbaum').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      openFinanzbaumModal();
    });
    document.getElementById('budget-header-menu-taschengeld').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      if (typeof openTaschengeldSettingsModal === 'function') openTaschengeldSettingsModal(budgetMonth.getFullYear(), budgetMonth.getMonth() + 1);
    });
    document.getElementById('budget-header-menu-archiv').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      renderBudgetArchiv();
      budgetArchivModal.open();
    });
    document.getElementById('budget-header-menu-rueckblick').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      openBudgetRueckblick('six');
    });
    document.getElementById('budget-header-menu-jahr').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      openBudgetRueckblick('year');
    });
    document.getElementById('budget-header-menu-csv').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      exportBudgetMonthCsv(budgetMonth);
    });
    document.getElementById('budget-header-menu-import').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      if (typeof openBudgetImport === 'function') openBudgetImport();
    });
    document.getElementById('budget-header-menu-template').addEventListener('click', () => {
      closeBudgetHeaderMenu();
      if (typeof openBudgetTemplate === 'function') openBudgetTemplate();
    });
  });
}

// Wire secondary add-buttons — bind directly, no DOMContentLoaded proxy needed
// (DOMContentLoaded may have already fired by the time budget.js runs in a SPA)
function bindSecondaryButtons() {
  const pairs = [
    ['add-recurring-btn-2',   'add-recurring-btn'],
    ['add-onetime-btn-2',     'add-onetime-btn'],
    ['add-onetime-btn-3',     'add-onetime-btn'], // Schnell-Eintrag neben dem Kontostand
    ['add-goal-btn-2',        'add-goal-btn'],
    ['sparziel-add-btn-2',    'add-goal-btn'],
  ];
  pairs.forEach(([srcId, targetId]) => {
    const srcEl    = document.getElementById(srcId);
    const targetEl = document.getElementById(targetId);
    if (srcEl && targetEl && !srcEl._secondaryBound) {
      srcEl._secondaryBound = true;
      srcEl.addEventListener('click', () => targetEl.click());
    }
  });
  // Sparprognose legt keine Sparziele mehr selbst an (Sparziele sind jetzt
  // ausschließlich im Tab "Sparziele" verwaltet) — der Button dort wechselt
  // stattdessen den Subtab und öffnet von dort aus das Sparziel-Modal.
  const sparplanGoalBtn = document.getElementById('sparplan-add-goal-btn');
  if (sparplanGoalBtn && !sparplanGoalBtn._secondaryBound) {
    sparplanGoalBtn._secondaryBound = true;
    sparplanGoalBtn.addEventListener('click', () => {
      setBudgetSubtab('sparziele');
      document.getElementById('add-goal-btn')?.click();
    });
  }
  // Re-run month nav binding in case the nav buttons appeared after initial load
  // (bindMonthNav lebt in budget-sparprognose.js, das erst nach budget.js geladen wird —
  // beim allerersten Aufruf hier ist es u.U. noch nicht definiert; die eigene
  // Selbstinvocation von budget-sparprognose.js übernimmt das initiale Binding)
  if (typeof bindMonthNav === 'function') bindMonthNav();
}
bindSecondaryButtons();


// =========================
// SUCHQUELLE (js/hub-search.js, AI documentation/search.md) — nur lesen;
// open() springt zum Eintrag über die Funktionen dieses Tabs.
// =========================
registerSearchProvider({
  id: 'budget', label: 'Budget', icon: '💰', view: 'budget',
  items: () => {
    const out = [];
    const toOverview = () => { showView('budget'); setBudgetSubtab('budget'); };
    budgetRecurring.forEach(r => out.push({ id: r.id, icon: r.type === 'income' ? '➕' : '➖', title: r.name,
      sub: `Wiederkehrend · ${r.type === 'income' ? '+' : '-'}${fmtEuro(r.amount)}`,
      open: () => { toOverview(); openRecurringModal(r); } }));
    budgetOnetime.forEach(e => {
      const [y, m] = e.monthKey.split('-').map(Number);
      out.push({ id: e.id, icon: e.type === 'income' ? '➕' : '➖', title: e.name,
        sub: `Einmalig · ${String(e.day || 1).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y} · ${e.type === 'income' ? '+' : '-'}${fmtEuro(e.amount)}`,
        open: () => { budgetMonth = new Date(y, m - 1, 1); toOverview(); openOnetimeModal(e); } });
    });
    budgetGoals.forEach(g => out.push({ id: g.id, icon: '🎯', title: g.name,
      sub: `Sparziel${g.archived ? ' (Archiv)' : ''} · ${fmtEuro(g.current)} / ${fmtEuro(g.target)}`,
      text: [g.description, g.category].filter(Boolean).join(' '),
      open: () => { showView('budget'); openEditGoalModal(g); } }));
    budgetDebts.forEach(d => out.push({ id: d.id, icon: '💳', title: d.name,
      sub: `Schuld${d.archived ? ' (Archiv)' : ''} · ${fmtEuro(d.originalAmount)}`,
      open: () => { showView('budget'); openEditDebtModal(d); } }));
    return out;
  },
});
