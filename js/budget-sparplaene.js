// =========================
// BUDGET — SPARPLÄNE
// Teil des Budget-Moduls (Reihenfolge siehe budget.js). Eigenständiges Datenmodell
// (budgetSavingsPlans), unabhängig von Sparprognose/Übersicht.
// Muss NACH budget.js geladen werden.
// =========================

// =========================
// SPARPLÄNE — DATENMODELL
// Beantwortet "Ich möchte X bis Y — wie muss ich sparen?" statt "Was
// schafft mein aktuelles Budget?". Struktur je Plan:
//   { id, name, image, targetAmount (Zahl|null — expliziter Override;
//     null = erbt vom verknüpften Sparziel, sonst Summe der Raten),
//     startDate, endDate, interval,
//     method: 'constant'|'increasing'|'decreasing'|'custom',
//     entries: [{ id, date, amount, done, linkedOnetimeId,
//       appliedGoalId — welches Sparziel bei der Einzahlung TATSÄCHLICH
//       gutgeschrieben wurde (siehe sparplanApplyDeposit()); bleibt auch
//       dann korrekt, wenn plan.goalId danach übers Bearbeiten geändert
//       wird — undefined bei Raten von vor diesem Feld }],
//     goalId: null | <budgetGoals.id> — optionale Verknüpfung zu einem
//       Sparziel (budget.js), über den Assistenten (auch nachträglich)
//       änderbar. Das Sparziel ist seit der Sparziele-Umstellung die
//       EINZIGE Datenquelle für Finanzierungsquellen und Reservierung —
//       ein Plan hält dafür keine eigenen Werte mehr (siehe
//       budget-sparziele.js).
//     linkedToBudget (Legacy, wird nicht mehr geschrieben; Altdaten ok),
//     createdAt }
// Muss NACH budget.js und budget-sparziele.js geladen werden.
// =========================
let budgetSavingsPlans = DB.get('budgetSavingsPlans', []);
function saveBudgetSavingsPlans(){ DB.set('budgetSavingsPlans', budgetSavingsPlans); }

// Migration: additives goalId-Feld + einmaliger Hochzug alter, plan-
// eigener Finanzierungsquellen auf das verknüpfte Sparziel (Legacy aus
// der Zwischenversion, in der Finanzierung noch am Sparplan hing, VOR
// der "Jedem Euro einen Job"-Umstellung). Schreibt direkt ins aktuelle
// goal.funding-Format (mit Beträgen statt nur IDs) — budget-financing.js
// hat zu diesem Zeitpunkt (lädt VOR dieser Datei) sein eigenes
// fundingSources->funding-Update bereits abgeschlossen, daher hier
// direkt im finalen Format schreiben statt über den alten Zwischenschritt.
// Ist am Sparziel bereits etwas hinterlegt, hat das Vorrang — es wird
// nichts überschrieben, nur einmalig ergänzt.
(function migrateSavingsPlans() {
  let changed = false, goalsTouched = false;
  budgetSavingsPlans.forEach(p => {
    if (p.goalId === undefined) { p.goalId = null; changed = true; }
    if (Array.isArray(p.fundingSources) && p.fundingSources.length && p.goalId) {
      const goal = budgetGoals.find(g => g.id === p.goalId);
      if (goal && (!Array.isArray(goal.funding) || !goal.funding.length)) {
        const totalGuess = sparplanMonthlyEquivalent(p);
        const n = p.fundingSources.length;
        const each = round2(totalGuess / n);
        goal.funding = p.fundingSources.map((f, i) => ({
          sourceId: f.recurringId,
          amount: i === n - 1 ? round2(totalGuess - each * (n - 1)) : each,
        }));
        goal.reserveActive = p.fundingSources.some(f => f.reserve);
        goalsTouched = true;
      }
    }
    if (p.fundingSources !== undefined) { delete p.fundingSources; changed = true; }
  });
  if (changed) saveBudgetSavingsPlans();
  if (goalsTouched) saveBudgetGoals();
})();

const SP_INTERVAL_META = {
  daily:    { label: 'Täglich' },
  weekly:   { label: 'Wöchentlich' },
  biweekly: { label: 'Zweiwöchentlich' },
  monthly:  { label: 'Monatlich' },
  custom:   { label: 'Individuell' }, // Fallback für ältere Pläne ohne echtes Intervall
};
// Beschriftung der Positionen im individuellen Sparplan (KEINE Kalender-
// daten — nur "Woche N"/"Tag N"/... je nach gewähltem Intervall).
const SP_POSITION_LABELS = { daily: 'Tag', weekly: 'Woche', biweekly: '14 Tage', monthly: 'Monat' };
const SP_METHOD_META = {
  constant:   { label: 'Konstant' },
  increasing: { label: 'Steigend' },
  decreasing: { label: 'Fallend' },
  custom:     { label: 'Individuell' },
};

// Registry der Erzeugungs-Methoden innerhalb von "Individuell". Rein
// beschreibend (Label/Icon/Text) — die eigentliche Erzeugungslogik lebt
// zentral in sparplanGenFixed()/sparplanGenRandom(), damit hier später
// leicht weitere Methoden ergänzt werden können, ohne Berechnungscode
// zu duplizieren.
const SP_CUSTOM_GENERATORS = {
  fixed:    { label: 'Fester Betrag',     icon: '💶' },
  random:   { label: 'Zufällige Beträge', icon: '🎲' },
  manual:   { label: 'Eigene Einträge',   icon: '✏️' },
  template: { label: 'Aus Vorlage',       icon: '📋' },
};

// Registry für künftige Sparvorlagen (1-Cent-Challenge, 5-Euro-Schein-
// Challenge, Münz-Challenge, Zufalls-Challenge, steigend/fallend, ...).
// Bewusst noch leer — eine Vorlage ist später nur ein weiterer Eintrag
// mit { label, icon, desc, build(count) => [Beträge] }, ohne dass
// Wizard- oder Speicherlogik angepasst werden muss.
const SP_TEMPLATE_REGISTRY = {};

function sparplanNewId() { return `sp_${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`; }

// Lokales Datum → 'YYYY-MM-DD', ohne UTC-Verschiebung (analog budgetMonthKey)
// — wird nur noch von den Varianten "Zielbetrag"/"Sparrate" benutzt, die
// echte Kalendertermine haben. "Individuell" arbeitet rein positionsbasiert.
function sparplanDateStr(d){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function sparplanFormatDate(dateStr){
  if (!dateStr) return '–';
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function sparplanPositionLabel(interval, position){
  return `${SP_POSITION_LABELS[interval] || 'Rate'} ${position}`;
}
// Zeigt eine Rate an — je nach Plantyp entweder als Position ("Woche 3",
// nur "Individuell") oder als echtes Kalenderdatum (alle anderen Varianten).
// Zentrale Stelle, damit Karte/Detailansicht nicht zwischen beiden Fällen
// unterscheiden müssen.
function sparplanEntryLabel(plan, entry){
  if (plan.method === 'custom') return sparplanPositionLabel(plan.interval, plan.entries.indexOf(entry) + 1);
  return sparplanFormatDate(entry.date);
}
// Liefert die offenen/erledigten Raten eines Plans in der richtigen
// Reihenfolge. Bei "Individuell" entspricht die Array-Reihenfolge bereits
// der Position (keine Kalenderdaten, daher keine Sortierung nötig); bei
// den anderen Varianten wird chronologisch nach Datum sortiert. Einzige
// Stelle im Code, an der Raten-Reihenfolge entschieden wird.
function sparplanOrderedEntries(plan, done){
  const filtered = plan.entries.filter(e => e.done === done);
  if (plan.method === 'custom') return filtered;
  return filtered.sort((a, b) => a.date.localeCompare(b.date));
}

// Nächster Termin je Intervall — 'T00:00:00' verhindert UTC-Tagesverschiebung
// (gleiches Muster wie beim "Gespart bis..."-Rechner weiter unten).
function sparplanAddInterval(date, interval){
  const d = new Date(date);
  if (interval === 'monthly') { d.setMonth(d.getMonth() + 1); return d; }
  const days = interval === 'weekly' ? 7 : interval === 'biweekly' ? 14 : 1;
  d.setDate(d.getDate() + days);
  return d;
}
function sparplanGenerateDates(startStr, endStr, interval){
  const dates = [];
  const start = new Date(startStr + 'T00:00:00');
  const end = new Date(endStr + 'T00:00:00');
  if (start > end) return [start];
  if (interval === 'monthly') {
    // Monatlich immer vom STARTTAG aus rechnen und auf das Monatsende
    // kappen — schrittweises setMonth(+1) vom 31. sprang über kurze Monate
    // (31.01. → 03.03.).
    const day = start.getDate();
    for (let k = 0; k < 2000; k++) {
      const y = start.getFullYear(), m = start.getMonth() + k;
      const dim = new Date(y, m + 1, 0).getDate();
      const d = new Date(y, m, Math.min(day, dim));
      if (d > end) break;
      dates.push(d);
    }
    return dates;
  }
  let cur = new Date(start);
  let guard = 0;
  while (cur <= end && guard < 2000) {
    dates.push(new Date(cur));
    cur = sparplanAddInterval(cur, interval);
    guard++;
  }
  return dates;
}

// ── Individuell-Generatoren — zentrale Erzeugungslogik für Beträge.
// Liefern reine Betrags-Listen (keine Kalenderdaten!) — die Position
// jeder Rate ergibt sich ausschließlich aus ihrem Index in der bereits
// bestehenden Liste (spwCustomEntries.length + i), berechnet an der
// einzigen Stelle im Wizard, an der Einträge angehängt werden. ──
function sparplanGenFixed({ amount, count }){
  return new Array(count).fill(round2(amount));
}
// Ganzzahliger Zufallsbetrag zwischen min und max (inklusive). Mit
// "Vielfaches von" werden ausschließlich Vielfache dieses Werts erzeugt,
// die innerhalb von [min, max] liegen — sonst ein gleichverteilter
// ganzzahliger Wert im Bereich.
function sparplanRandomAmount(min, max, multipleOf){
  if (multipleOf && multipleOf > 0) {
    const first = Math.ceil(min / multipleOf) * multipleOf;
    const last  = Math.floor(max / multipleOf) * multipleOf;
    if (last < first) return Math.round(first);
    const steps = Math.round((last - first) / multipleOf);
    return first + Math.floor(Math.random() * (steps + 1)) * multipleOf;
  }
  const lo = Math.ceil(min), hi = Math.floor(max);
  if (hi <= lo) return lo;
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}
function sparplanGenRandom({ min, max, count, multipleOf }){
  return Array.from({ length: count }, () => sparplanRandomAmount(min, max, multipleOf));
}

// Verteilt einen Zielbetrag auf n Termine nach Sparart. Rundungsdifferenzen
// landen bewusst auf dem letzten Termin, damit die Summe exakt stimmt.
function sparplanDistribute(n, total, method){
  if (n <= 0) return [];
  if (n === 1 || method === 'constant') {
    const each = round2(total / n);
    const arr = new Array(n).fill(each);
    arr[n - 1] = round2(total - each * (n - 1));
    return arr;
  }
  // steigend/fallend: lineare Rampe (60% → 140% des Durchschnitts), danach
  // exakt auf die Zielsumme skaliert.
  const avg = total / n;
  const lo = avg * 0.6, hi = avg * 1.4;
  let arr = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    arr.push(lo + (hi - lo) * t);
  }
  if (method === 'decreasing') arr.reverse();
  const rawSum = arr.reduce((s, v) => s + v, 0);
  arr = arr.map(v => round2(v * total / rawSum));
  const diff = round2(total - arr.reduce((s, v) => s + v, 0));
  arr[arr.length - 1] = round2(arr[arr.length - 1] + diff);
  return arr;
}
function sparplanBuildEntries(dates, amounts){
  const stamp = Date.now().toString(36);
  return dates.map((d, i) => ({ id: `spe_${stamp}_${i}`, date: sparplanDateStr(d), amount: amounts[i], done: false }));
}

// ── Abgeleitete Werte — nichts wird redundant gespeichert ──────
// Reihenfolge: expliziter Override am Plan > Zielbetrag des verknüpften
// Sparziels (lebt live nach — ändert sich das Sparziel, zieht das hier
// automatisch mit) > Summe der bereits erzeugten Raten als letzter
// Fallback (z. B. bei "Individuell" ohne Zielbetrag).
function sparplanTargetAmount(plan){
  if (typeof plan.targetAmount === 'number' && plan.targetAmount > 0) return plan.targetAmount;
  const goal = plan.goalId ? budgetGoals.find(g => g.id === plan.goalId) : null;
  if (goal && goal.target > 0) return goal.target;
  return round2(plan.entries.reduce((s, e) => s + e.amount, 0));
}
function sparplanCurrentAmount(plan){
  // BUGFIX: Bei verknüpften Plänen war der Fortschritt bisher NUR die
  // Summe der im Plan selbst abgehakten Raten — eine Einzahlung direkt
  // am Sparziel (z. B. über "Einzahlen" im Sparziele-Tab) hat den Plan
  // nie erreicht, wodurch Sparziel und Sparplan auseinanderlaufen
  // konnten (genau das ist Casey am Führerschein-Ziel aufgefallen).
  // Der aktuelle Betrag wird deshalb nie doppelt gespeichert: bei einem
  // verknüpften Plan ist das Sparziel die EINZIGE Quelle der Wahrheit.
  if (plan.goalId) {
    const goal = budgetGoals.find(g => g.id === plan.goalId);
    if (goal) return round2(goal.current || 0);
  }
  // Unabhängige Pläne (kein goalId) tracken ihren Fortschritt weiterhin
  // ausschließlich über die eigenen, abgehakten Raten.
  return round2(plan.entries.filter(e => e.done).reduce((s, e) => s + e.amount, 0));
}
// Was beim Verteilen eines Zielbetrags auf künftige Raten schon als gespart
// zählt. Bei verknüpftem Sparziel ist dessen Stand maßgeblich (er enthält
// auch erledigte Raten und Einzahlungen direkt am Ziel). Die erledigten
// Raten bleiben die Untergrenze, etwa wenn die Verknüpfung gewechselt wurde.
function sparplanAlreadySaved(doneEntries, goalId){
  const done = doneEntries.reduce((s, e) => s + e.amount, 0);
  const goal = goalId ? budgetGoals.find(g => g.id === goalId) : null;
  return round2(Math.max(done, goal ? goal.current || 0 : 0));
}
function sparplanNextEntry(plan){
  return sparplanOrderedEntries(plan, false)[0] || null;
}
function sparplanProgressPct(plan){
  const target = sparplanTargetAmount(plan);
  if (!target) return plan.entries.length && plan.entries.every(e => e.done) ? 100 : 0;
  return Math.min(100, Math.round((sparplanCurrentAmount(plan) / target) * 100));
}
function sparplanEndDate(plan){
  if (plan.endDate) return plan.endDate;
  const last = plan.entries[plan.entries.length - 1];
  return last ? last.date : null;
}
// "Individuell" hat keine Kalenderdaten — hier zählt die Anzahl noch
// offener Raten statt der verbleibenden Zeit bis zu einem Datum.
function sparplanRemainingTimeLabel(plan){
  if (plan.method === 'custom') {
    const remaining = plan.entries.filter(e => !e.done).length;
    if (remaining === 0) return 'Abgeschlossen';
    return remaining === 1 ? 'noch 1 Rate' : `noch ${remaining} Raten`;
  }
  const endStr = sparplanEndDate(plan);
  if (!endStr) return '–';
  const months = sparplanerMonthsUntil(new Date(endStr + 'T00:00:00'));
  if (months <= 0) return 'diese Periode';
  return months === 1 ? 'noch 1 Monat' : `noch ${months} Monate`;
}
function getSparplanById(id){ return budgetSavingsPlans.find(p => p.id === id) || null; }

// ── Sparziel-Verknüpfung ────────────────────────────────────────────
// Findet den (ersten) Sparplan, der ein bestimmtes Sparziel referenziert.
// Finanzierungsquellen/Reservierung selbst leben seit der Sparziele-
// Umstellung ausschließlich am Sparziel (siehe budget-sparziele.js:
// sparplanTotalReserved()/sparplanReservedForIncome()).
function sparplanForGoal(goalId){
  if (!goalId) return null;
  return budgetSavingsPlans.find(p => p.goalId === goalId) || null;
}

// Anzeige-Baustein für "wird reserviert"-Hinweise (Sparplan-Detailansicht,
// Wizard-Vorschau auf ein vorhandenes Sparziel): meldet je nachdem, ob die
// Reservierung bereits wirkt (goalReservationIsActive(), budget-financing.js)
// oder erst ab dem Startdatum des verknüpften Sparplans greift (siehe dort).
// Reine Text-Bausteine, keine eigene Berechnung — einzige Quelle der
// Wahrheit für "ist reserviert aktiv" bleibt goalReservationIsActive().
function goalReservationNote(goal, activeText, pendingTextTemplate){
  if (!goal.reserveActive) return '';
  const isActive = typeof goalReservationIsActive === 'function' ? goalReservationIsActive(goal) : true;
  if (isActive) return activeText;
  const linkedPlan = sparplanForGoal(goal.id);
  if (!linkedPlan || !linkedPlan.startDate) return activeText;
  return pendingTextTemplate.replace('{datum}', sparplanFormatDate(linkedPlan.startDate));
}

// Monats-Äquivalent der offenen Raten eines Plans — Grundlage für die
// Reservierungsrechnung, da Sparpläne unterschiedliche Intervalle haben
// können (täglich/wöchentlich/...), die Sparprognose aber monatlich
// rechnet. Nutzt den Durchschnitt der noch offenen Raten, damit
// steigende/fallende/individuelle Spararten realistisch abgebildet werden.
// Wird von budget-sparziele.js (goalMonthlyReserveEquivalent) genutzt,
// wenn ein Sparziel einen Sparplan besitzt.
function sparplanMonthlyEquivalent(plan){
  const upcoming = sparplanOrderedEntries(plan, false);
  if (!upcoming.length) return 0;
  const avgAmount = round2(upcoming.reduce((s, e) => s + e.amount, 0) / upcoming.length);
  // RECURRING_INTERVAL_FACTOR lebt zentral in budget.js — einzige Quelle
  // für "Betrag pro Vorkommen -> Betrag pro Monat" in ganz Nook.
  return round2(avgAmount * (RECURRING_INTERVAL_FACTOR[plan.interval] || 1));
}

// Für die Sparprognose: benötigte Rate im Intervall des Plans, als
// Anzeige-Label ("62,50 € / Woche"), damit ein Nutzer sieht, was er
// regelmäßig zurücklegen muss, um das verknüpfte Sparziel wie geplant
// (also im Rahmen des Sparplans) zu erreichen.
function sparplanRequiredRateLabel(plan){
  const upcoming = sparplanOrderedEntries(plan, false);
  if (!upcoming.length) return null;
  const avgAmount = round2(upcoming.reduce((s, e) => s + e.amount, 0) / upcoming.length);
  const unit = SP_POSITION_LABELS[plan.interval] || 'Periode';
  return `${fmtEuro(avgAmount)} / ${unit}`;
}

// =========================
// SPARPLÄNE — RENDERING
// =========================
function buildSparplanCard(plan){
  const target  = sparplanTargetAmount(plan);
  const current = sparplanCurrentAmount(plan);
  const pct     = sparplanProgressPct(plan);
  const next    = sparplanNextEntry(plan);

  const card = document.createElement('div'); card.className = 'sp-plan-card';
  card.innerHTML = `
    <div class="sp-plan-card-head">
      <span class="sp-plan-card-name">${plan.image ? plan.image + ' ' : '🐷 '}${escHtml(plan.name)}</span>
      <span class="budget-badge sp-plan-badge">${SP_INTERVAL_META[plan.interval]?.label || plan.interval}</span>
    </div>
    <div class="budget-goal-bar sp-plan-bar"><div class="budget-goal-fill" style="width:${pct}%"></div></div>
    <div class="sp-plan-card-row">
      <span class="sp-plan-card-amounts">${fmtEuro(current)} <span class="sp-plan-card-amounts-of">/ ${fmtEuro(target)}</span></span>
      <span class="sp-plan-card-pct">${pct}%</span>
    </div>
    <div class="sp-plan-card-meta">
      <span>${next ? `Nächste Rate: ${fmtEuro(next.amount)} · ${sparplanEntryLabel(plan, next)}` : 'Alle Raten erledigt 🎉'}</span>
      <span>${sparplanRemainingTimeLabel(plan)}</span>
    </div>
    <div class="sp-plan-card-actions">
      ${next ? `<button class="btn-primary sp-plan-pay-btn">${fmtEuro(next.amount)} einzahlen</button>` : ''}
      <button class="btn-ghost sp-plan-open-btn">Öffnen</button>
    </div>`;
  // Einzahlen direkt aus der Übersicht — nutzt exakt dieselbe Funktion wie
  // der "Erledigt"-Button in der Detailansicht (sparplanApplyDeposit()),
  // damit Finanzierungsquellen/Reservierung/Sparziel-Fortschritt/Budget-
  // Buchung garantiert identisch behandelt werden, keine zweite Logik.
  const payBtn = card.querySelector('.sp-plan-pay-btn');
  if (payBtn) {
    payBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      // Frisch holen statt der Closure-Variable "next" zu vertrauen — falls
      // sich der Plan zwischen Rendern und Klick geändert haben sollte, ist
      // das garantiert die tatsächlich nächste offene Rate (keine Doppel-
      // buchung derselben Rate möglich).
      const entry = sparplanNextEntry(plan);
      if (!entry) return;
      entry.done = true;
      sparplanApplyDeposit(plan, entry);
      saveBudgetSavingsPlans();
      refreshAfterDepositChange();
    });
  }
  card.querySelector('.sp-plan-open-btn').addEventListener('click', () => openSparplanDetail(plan.id));
  return card;
}
function renderSparplaeneGrid(){
  const grid = document.getElementById('sparplaene-grid');
  if (!grid) return;
  grid.innerHTML = '';
  if (budgetSavingsPlans.length === 0) {
    grid.innerHTML = '<div class="empty-state">Noch keine Sparpläne. Starte mit „+ Sparplan".</div>';
    return;
  }
  budgetSavingsPlans.forEach(plan => grid.appendChild(buildSparplanCard(plan)));
}
function renderSparplaene(){
  if (document.getElementById('budget-panel-sparplaene')?.classList.contains('hidden')) return;
  renderSparplaeneGrid();
}

// =========================
// SPARPLÄNE — ASSISTENT (Wizard)
// 3 Hauptvarianten, wie im Konzept beschrieben:
//   'target' — Zielbetrag bekannt, Nook berechnet die Sparrate
//   'rate'   — Sparrate bekannt, Nook berechnet den Endbetrag
//   'custom' — Individuell: EINE Ratenliste, die per Werkzeugleiste
//              additiv befüllt wird (siehe unten)
//
// Die Individuell-Variante hat KEINEN eigenen Zielbetrag — die Summe
// ergibt sich ausschließlich aus den erzeugten Einträgen. Die vier
// Werkzeuge (Registry: SP_CUSTOM_GENERATORS) sind keine exklusiven
// Varianten, sondern hängen ihr Ergebnis an dieselbe Liste
// (spwCustomEntries / #spw-custom-rows) an — beliebig oft kombinierbar.
// =========================
let spwVariant = null;
let spwMethod  = 'constant';
let spwInterval = 'weekly'; // gemeinsames Intervall für den GESAMTEN individuellen Plan
let spwCustomEntries = []; // [{amount}] — DIE eine Ratenliste, additiv befüllt. Position = Index im Array, keine Kalenderdaten.
let spwGeneratorMethodsUsed = new Set(); // welche Werkzeuge für diesen Plan benutzt wurden (fürs Detail-Label)
let spwRandomPreview = [];  // Vorschau-Puffer für "Zufällige Beträge" (reine Beträge), vor "Zur Liste hinzufügen"
// null = Assistent legt einen NEUEN Plan an; sonst die ID des Plans, der
// gerade bearbeitet wird (siehe openSparplanWizard(editPlan)) — derselbe
// Assistent, derselbe Speichern-Handler, nur mit vorbefüllten Feldern und
// Update-statt-Push beim Speichern.
let spwEditingPlanId = null;

// ── Sparziel-Verknüpfung (geteilter Block) ──────────────────────────
// Finanzierungsquellen/Reservierung werden NUR NOCH beim Anlegen eines
// NEUEN Sparziels hier im Wizard erfasst — bei einem vorhandenen
// Sparziel sind sie bereits dort gepflegt (budget-sparziele.js) und
// werden nur noch informativ angezeigt, nicht erneut abgefragt.
let spwGoalMode     = 'none';  // 'none' | 'new' | 'existing'
let spwGoalId       = null;    // gewähltes vorhandenes Sparziel
let spwGoalPriority = 'need';  // Priorität für ein NEU angelegtes Sparziel

// Editierbare Finanzierungsliste (mit Beträgen) — nur sichtbar, wenn im
// Wizard ein NEUES Sparziel entsteht. Nutzt denselben Editor wie das
// Sparziel-Modal (renderFundingEditor() aus budget-financing.js), damit
// es nur eine einzige Render-/Rechenlogik dafür gibt. Kein fester
// Referenzbetrag (totalAmount=null), da der endgültige Monatsbedarf des
// neuen Sparziels an dieser Stelle noch nicht feststeht.
function renderSpwGoalFundingNew(){
  const wrap = document.getElementById('spw-goal-funding-new');
  if (!wrap) return;
  if (typeof renderFundingEditor === 'function') {
    renderFundingEditor(wrap, [], null, 'spw-goal-funding');
  } else {
    wrap.innerHTML = '';
  }
}
// Liest die im Wizard für ein NEUES Sparziel gewählte Finanzierung
// (inkl. Beträge) — analog zum Sparziel-Modal.
function readSpwGoalFunding(){
  const wrap = document.getElementById('spw-goal-funding-new');
  return (wrap && typeof readFundingEditor === 'function') ? readFundingEditor(wrap, 'spw-goal-funding') : [];
}

function renderSpwGoalSelect(){
  const sel = document.getElementById('spw-goal-select');
  if (!sel) return;
  if (!budgetGoals.length) {
    sel.innerHTML = '<option value="">Noch keine Sparziele vorhanden</option>';
    spwGoalId = null;
    return;
  }
  sel.innerHTML = budgetGoals.map(g => `<option value="${g.id}">${escHtml(g.name)} (${fmtEuro(g.target)})</option>`).join('');
  spwGoalId = sel.value || null;
}

function setSpwGoalPriorityButtons(p){
  ['must','need','want'].forEach(x => {
    const btn = document.getElementById(`spw-goal-prio-${x}`);
    if (btn) btn.classList.toggle('active', x === p);
  });
}

// Zeigt bei "Vorhandenes Sparziel" die dort hinterlegte Finanzierung
// nur informativ an (bearbeitbar ausschließlich im Sparziele-Tab).
function renderSpwGoalFundingExisting(){
  const el = document.getElementById('spw-goal-funding-existing-text');
  if (!el) return;
  const goal = budgetGoals.find(g => g.id === spwGoalId);
  if (!goal || !Array.isArray(goal.funding) || !goal.funding.length) {
    el.textContent = 'Keine Finanzierungsquelle hinterlegt.';
    return;
  }
  const label = typeof fundingBreakdownLabel === 'function' ? fundingBreakdownLabel(goal.funding) : '';
  el.textContent = label + goalReservationNote(goal, ' · wird automatisch reserviert', ' · wird ab {datum} automatisch reserviert');
}

// Übernimmt Start-/Zieldatum und Name aus einem vorhandenen Sparziel in
// die AKTUELL sichtbare Wizard-Variante — aber nur in leere Felder
// ("leeres Feld → vom Sparziel übernehmen, ausgefülltes Feld →
// überschreibt nur diesen Plan"), damit nichts überschrieben wird, was
// der Nutzer bereits selbst eingegeben hat.
function applyGoalDefaultsToWizard(){
  if (spwGoalMode !== 'existing' || !spwGoalId) return;
  const goal = budgetGoals.find(g => g.id === spwGoalId);
  if (!goal) return;
  const etaDate = goal.eta ? (goal.eta.length === 7 ? goal.eta + '-01' : goal.eta) : null;
  if (spwVariant === 'target') {
    const n = document.getElementById('spw-target-name');   if (n && !n.value) n.value = goal.name;
    const a = document.getElementById('spw-target-amount'); if (a && !a.value) a.value = goal.target;
    const s = document.getElementById('spw-target-start');  if (s && !s.value && goal.startDate) s.value = goal.startDate;
    const e = document.getElementById('spw-target-end');    if (e && !e.value && etaDate) e.value = etaDate;
    updateSpwTargetPreview();
  } else if (spwVariant === 'rate') {
    const n = document.getElementById('spw-rate-name');  if (n && !n.value) n.value = goal.name;
    const s = document.getElementById('spw-rate-start'); if (s && !s.value && goal.startDate) s.value = goal.startDate;
    const e = document.getElementById('spw-rate-end');   if (e && !e.value && etaDate) e.value = etaDate;
    updateSpwRatePreview();
  } else if (spwVariant === 'custom') {
    const n = document.getElementById('spw-custom-name'); if (n && !n.value) n.value = goal.name;
  }
}

function resetSpwGoalLink(){
  spwGoalMode = 'none'; spwGoalId = null; spwGoalPriority = 'need';
  document.querySelectorAll('#sparplan-wizard-step-link [data-goalmode]').forEach(b =>
    b.classList.toggle('active', b.dataset.goalmode === 'none'));
  document.getElementById('spw-goal-existing-row').classList.add('hidden');
  document.getElementById('spw-goal-funding-existing-row').classList.add('hidden');
  document.getElementById('spw-goal-priority-row').classList.add('hidden');
  document.getElementById('spw-goal-funding-new-row').classList.add('hidden');
  document.getElementById('spw-goal-funding-new').classList.add('hidden');
  document.getElementById('spw-goal-reserve-row').classList.add('hidden');
  const reserveCb = document.getElementById('spw-goal-reserve-active');
  if (reserveCb) reserveCb.checked = false;
  setSpwGoalPriorityButtons('need');
  renderSpwGoalSelect();
  renderSpwGoalFundingNew();
}

document.querySelectorAll('#sparplan-wizard-step-link [data-goalmode]').forEach(btn => {
  btn.addEventListener('click', () => {
    spwGoalMode = btn.dataset.goalmode;
    document.querySelectorAll('#sparplan-wizard-step-link [data-goalmode]').forEach(b => b.classList.toggle('active', b === btn));
    document.getElementById('spw-goal-existing-row').classList.toggle('hidden', spwGoalMode !== 'existing');
    document.getElementById('spw-goal-funding-existing-row').classList.toggle('hidden', spwGoalMode !== 'existing');
    document.getElementById('spw-goal-priority-row').classList.toggle('hidden', spwGoalMode !== 'new');
    document.getElementById('spw-goal-funding-new-row').classList.toggle('hidden', spwGoalMode !== 'new');
    document.getElementById('spw-goal-funding-new').classList.toggle('hidden', spwGoalMode !== 'new');
    document.getElementById('spw-goal-reserve-row').classList.toggle('hidden', spwGoalMode !== 'new');
    if (spwGoalMode === 'existing') { renderSpwGoalSelect(); renderSpwGoalFundingExisting(); applyGoalDefaultsToWizard(); }
    updateSpwTargetPreview();
  });
});
document.getElementById('spw-goal-select').addEventListener('change', e => {
  spwGoalId = e.target.value || null;
  renderSpwGoalFundingExisting();
  applyGoalDefaultsToWizard();
  updateSpwTargetPreview();
});
['must','need','want'].forEach(p => {
  const btn = document.getElementById(`spw-goal-prio-${p}`);
  if (btn) btn.addEventListener('click', () => { spwGoalPriority = p; setSpwGoalPriorityButtons(p); });
});


function showSpwStep(step) {
  ['variant', 'target', 'rate', 'custom'].forEach(s => {
    const el = document.getElementById(`sparplan-wizard-step-${s}`);
    if (el) el.classList.toggle('hidden', s !== step);
  });
  document.getElementById('sparplan-wizard-back').classList.toggle('hidden', step === 'variant');
  document.getElementById('sparplan-wizard-save').classList.toggle('hidden', step === 'variant');
  // Sparziel-/Finanzierungs-Block gehört zu allen drei Varianten, nicht zur
  // Variantenauswahl selbst.
  const linkEl = document.getElementById('sparplan-wizard-step-link');
  if (linkEl) linkEl.classList.toggle('hidden', step === 'variant');
}

// Schaltet innerhalb der Individuell-Variante zwischen der Hauptansicht
// (Werkzeugleiste + Liste) und den einzelnen Generator-Formularen um.
// Die sichtbare DOM-Klasse ist die einzige Zustandsquelle.
function showSpwCustomSection(section) {
  document.getElementById('spw-custom-main').classList.toggle('hidden',         section !== 'main');
  document.getElementById('spw-custom-form-fixed').classList.toggle('hidden',   section !== 'fixed');
  document.getElementById('spw-custom-form-random').classList.toggle('hidden',  section !== 'random');
  document.getElementById('spw-custom-form-template').classList.toggle('hidden',section !== 'template');
  // Speichern ist nur in der Hauptansicht sinnvoll (dort liegt die Liste)
  document.getElementById('sparplan-wizard-save').classList.toggle('hidden', section !== 'main');
}

function renderSpwCustomRows() {
  const wrap = document.getElementById('spw-custom-rows');
  if (!wrap) return;
  wrap.innerHTML = '';
  spwCustomEntries.forEach((entry, i) => {
    const row = document.createElement('div'); row.className = 'sp-wizard-custom-row';
    row.innerHTML = `
      <span class="sp-wizard-custom-position">${sparplanPositionLabel(spwInterval, i + 1)}</span>
      <input type="number" class="modal-input spw-custom-amount" placeholder="0.00 €" step="0.01" min="0" value="${entry.amount ?? ''}"/>
      <button class="task-delete spw-custom-remove" title="Entfernen">✕</button>`;
    row.querySelector('.spw-custom-amount').addEventListener('input', e => {
      entry.amount = parseFloat(e.target.value) || 0;
      updateSpwCustomSum();
    });
    row.querySelector('.spw-custom-remove').addEventListener('click', () => {
      spwCustomEntries.splice(i, 1);
      renderSpwCustomRows();
    });
    wrap.appendChild(row);
  });
  updateSpwCustomSum();
}
function updateSpwCustomSum() {
  const sumEl = document.getElementById('spw-custom-sum');
  if (!sumEl) return;
  const sum = round2(spwCustomEntries.reduce((s, e) => s + (e.amount || 0), 0));
  sumEl.textContent = spwCustomEntries.length ? `${spwCustomEntries.length} Rate(n) · Summe ${fmtEuro(sum)}` : '';
}

function updateSpwTargetPreview() {
  const previewEl = document.getElementById('spw-target-preview');
  if (!previewEl) return;
  const amount = parseFloat(document.getElementById('spw-target-amount').value);
  const start  = document.getElementById('spw-target-start').value;
  const end    = document.getElementById('spw-target-end').value;
  const interval = document.getElementById('spw-target-interval').value;
  if (!amount || amount <= 0 || !start || !end) { previewEl.textContent = ''; return; }
  // Genauso rechnen wie beim Speichern: Erledigtes und Gespartes abziehen.
  const editPlan = spwEditingPlanId ? getSparplanById(spwEditingPlanId) : null;
  const doneEntries = editPlan ? editPlan.entries.filter(e => e.done) : [];
  const doneDates = new Set(doneEntries.map(e => e.date));
  const dates = sparplanGenerateDates(start, end, interval).filter(d => !doneDates.has(sparplanDateStr(d)));
  if (!dates.length) { previewEl.textContent = ''; return; }
  const saved = sparplanAlreadySaved(doneEntries, spwGoalMode === 'existing' ? spwGoalId : null);
  const remaining = round2(Math.max(0, round2(amount) - saved));
  if (remaining <= 0.005) { previewEl.textContent = 'Zielbetrag ist schon erreicht.'; return; }
  const amounts = sparplanDistribute(dates.length, remaining, spwMethod);
  previewEl.innerHTML = spwMethod === 'constant'
    ? `${dates.length} Rate(n) à ${fmtEuro(amounts[0])}`
    : `${dates.length} Rate(n) von ${fmtEuro(amounts[0])} bis ${fmtEuro(amounts[amounts.length - 1])}`;
}
function updateSpwRatePreview() {
  const previewEl = document.getElementById('spw-rate-preview');
  if (!previewEl) return;
  const rate = parseFloat(document.getElementById('spw-rate-amount').value);
  const start = document.getElementById('spw-rate-start').value;
  const end   = document.getElementById('spw-rate-end').value;
  const interval = document.getElementById('spw-rate-interval').value;
  if (!rate || rate <= 0 || !start || !end) { previewEl.textContent = ''; return; }
  const dates = sparplanGenerateDates(start, end, interval);
  const total = round2(rate * dates.length);
  previewEl.innerHTML = `${dates.length} Rate(n) × ${fmtEuro(round2(rate))} = <b>${fmtEuro(total)}</b> erreichbar`;
}

// ── "Fester Betrag" — Live-Vorschau + Erzeugung ──
function readSpwFixedParams() {
  return {
    amount: parseFloat(document.getElementById('spw-fixed-amount').value),
    count:  parseInt(document.getElementById('spw-fixed-count').value, 10),
  };
}
function updateSpwFixedPreview() {
  const previewEl = document.getElementById('spw-fixed-preview');
  if (!previewEl) return;
  const { amount, count } = readSpwFixedParams();
  if (!amount || amount <= 0 || !count || count <= 0) { previewEl.textContent = ''; return; }
  const from = spwCustomEntries.length + 1, to = spwCustomEntries.length + count;
  const range = count > 1 ? `${sparplanPositionLabel(spwInterval, from)}–${to}` : sparplanPositionLabel(spwInterval, from);
  previewEl.innerHTML = `${range}: ${count} × ${fmtEuro(round2(amount))} = <b>${fmtEuro(round2(amount * count))}</b>`;
}
function applySpwFixedGenerate() {
  const { amount, count } = readSpwFixedParams();
  if (!amount || amount <= 0 || !count || count <= 0) {
    hubAlert('Angaben fehlen', 'Bitte Betrag und Anzahl angeben.'); return;
  }
  spwCustomEntries.push(...sparplanGenFixed({ amount, count }).map(a => ({ amount: a })));
  spwGeneratorMethodsUsed.add('fixed');
  renderSpwCustomRows();
  showSpwCustomSection('main');
}

// ── "Zufällige Beträge" — Vorschau mit Neu-generieren/Übernehmen.
// Nur ganze Euro (siehe sparplanRandomAmount). ──
function readSpwRandomParams() {
  return {
    min:   parseFloat(document.getElementById('spw-random-min').value),
    max:   parseFloat(document.getElementById('spw-random-max').value),
    count: parseInt(document.getElementById('spw-random-count').value, 10),
    multipleOf: document.getElementById('spw-random-multiple-toggle').checked
      ? parseFloat(document.getElementById('spw-random-multiple').value) || 0
      : 0,
  };
}
function renderSpwRandomPreview() {
  const listEl = document.getElementById('spw-random-preview-list');
  const sumEl  = document.getElementById('spw-random-preview-sum');
  if (!listEl || !sumEl) return;
  listEl.innerHTML = '';
  const baseIndex = spwCustomEntries.length; // Vorschau schließt an bereits vorhandene Raten an
  spwRandomPreview.forEach((amount, i) => {
    const row = document.createElement('div'); row.className = 'sp-detail-entry-row';
    row.innerHTML = `<span>${sparplanPositionLabel(spwInterval, baseIndex + i + 1)}</span><span class="sp-detail-entry-amount">${fmtEuro(amount)}</span>`;
    listEl.appendChild(row);
  });
  const sum = round2(spwRandomPreview.reduce((s, a) => s + a, 0));
  sumEl.innerHTML = `${spwRandomPreview.length} Rate(n) · Summe <b>${fmtEuro(sum)}</b>`;
  document.getElementById('spw-random-preview-wrap').classList.remove('hidden');
}
function applySpwRandomGenerate() {
  const { min, max, count, multipleOf } = readSpwRandomParams();
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max <= min || !count || count <= 0) {
    hubAlert('Angaben fehlen', 'Bitte einen gültigen Von/Bis-Betrag und eine Anzahl angeben.'); return;
  }
  spwRandomPreview = sparplanGenRandom({ min, max, count, multipleOf });
  renderSpwRandomPreview();
}

// ── "Aus Vorlage" — Platzhalter, Registry ist bewusst noch leer ──
function renderSpwTemplateList() {
  const wrap = document.getElementById('spw-template-list');
  if (!wrap) return;
  const keys = Object.keys(SP_TEMPLATE_REGISTRY);
  if (keys.length === 0) {
    wrap.innerHTML = '<div class="empty-state">Noch keine Vorlagen verfügbar — kommt in einem späteren Update (z. B. 1-Cent-Challenge, 5-Euro-Schein-Challenge, Münz-Challenge).</div>';
    return;
  }
  wrap.innerHTML = '';
  keys.forEach(key => {
    const tpl = SP_TEMPLATE_REGISTRY[key];
    const item = document.createElement('div'); item.className = 'sp-template-item';
    item.innerHTML = `<span>${tpl.icon || '📋'} ${tpl.label}</span><span class="badge-soon">Bald</span>`;
    wrap.appendChild(item);
  });
}

// editPlan: null → Assistent legt einen neuen Plan an (wie bisher).
// Ein Plan-Objekt → derselbe Assistent dient als vollständiger Editor:
// alle Felder werden aus dem Plan vorbefüllt, die Variante (Zielbetrag/
// Rate/Individuell) steht fest (kein Zurück zur Variantenauswahl — sie
// zu wechseln würde die Berechnungsgrundlage des Plans ändern), und
// "Speichern" aktualisiert den bestehenden Plan statt einen neuen
// anzulegen (siehe sparplan-wizard-save-Handler unten).
function openSparplanWizard(editPlan = null) {
  spwEditingPlanId = editPlan ? editPlan.id : null;
  spwVariant = null;
  spwMethod  = 'constant';
  spwInterval = 'weekly';
  spwCustomEntries = [];
  spwGeneratorMethodsUsed = new Set();
  spwRandomPreview = [];
  document.getElementById('sparplan-wizard-title').textContent = editPlan ? 'Sparplan bearbeiten' : 'Neuer Sparplan';
  document.getElementById('sparplan-wizard-save').textContent = editPlan ? 'Speichern' : 'Sparplan erstellen';
  ['spw-target-name','spw-target-amount','spw-target-start','spw-target-end',
   'spw-rate-name','spw-rate-amount','spw-rate-start','spw-rate-end',
   'spw-custom-name',
   'spw-fixed-amount','spw-fixed-count',
   'spw-random-min','spw-random-max','spw-random-count','spw-random-multiple',
  ].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('spw-target-interval').value = 'monthly';
  document.getElementById('spw-rate-interval').value   = 'monthly';
  document.getElementById('spw-target-preview').textContent = '';
  document.getElementById('spw-rate-preview').textContent   = '';
  document.getElementById('spw-fixed-preview').textContent  = '';
  document.getElementById('spw-random-multiple-toggle').checked = false;
  document.getElementById('spw-random-multiple-row').classList.add('hidden');
  document.getElementById('spw-random-preview-wrap').classList.add('hidden');
  document.querySelectorAll('#sparplan-wizard-step-target .toggle-select-btn').forEach(b => b.classList.toggle('active', b.dataset.method === 'constant'));
  document.querySelectorAll('#spw-custom-interval-picker .toggle-select-btn').forEach(b => b.classList.toggle('active', b.dataset.interval === 'weekly'));
  renderSpwCustomRows();
  showSpwCustomSection('main');
  resetSpwGoalLink();

  if (editPlan) {
    // Variante aus den vorhandenen Plan-Daten ableiten: 'custom' erkennt
    // man am method-Feld, 'target' an einem gesetzten targetAmount-Override
    // (bei 'rate' ist targetAmount immer null, siehe Speichern-Logik unten).
    spwVariant = editPlan.method === 'custom' ? 'custom'
      : (typeof editPlan.targetAmount === 'number' && editPlan.targetAmount > 0) ? 'target' : 'rate';

    if (spwVariant === 'target') {
      document.getElementById('spw-target-name').value = editPlan.name;
      document.getElementById('spw-target-amount').value = editPlan.targetAmount;
      document.getElementById('spw-target-start').value = editPlan.startDate || '';
      document.getElementById('spw-target-end').value = editPlan.endDate || '';
      document.getElementById('spw-target-interval').value = editPlan.interval;
      spwMethod = editPlan.method;
      document.querySelectorAll('#sparplan-wizard-step-target .toggle-select-btn').forEach(b => b.classList.toggle('active', b.dataset.method === editPlan.method));
      updateSpwTargetPreview();
    } else if (spwVariant === 'rate') {
      // Die Sparrate selbst wird nicht separat gespeichert (nur die
      // einzelnen Raten-Beträge) — die noch offene erste Rate ist der
      // beste verfügbare Rückschluss auf den ursprünglich eingegebenen Wert.
      const upcoming = sparplanOrderedEntries(editPlan, false);
      const rateGuess = upcoming.length ? upcoming[0].amount : (editPlan.entries[editPlan.entries.length - 1]?.amount || 0);
      document.getElementById('spw-rate-name').value = editPlan.name;
      document.getElementById('spw-rate-amount').value = rateGuess;
      document.getElementById('spw-rate-start').value = editPlan.startDate || '';
      document.getElementById('spw-rate-end').value = editPlan.endDate || '';
      document.getElementById('spw-rate-interval').value = editPlan.interval;
      updateSpwRatePreview();
    } else {
      document.getElementById('spw-custom-name').value = editPlan.name;
      spwInterval = editPlan.interval;
      document.querySelectorAll('#spw-custom-interval-picker .toggle-select-btn').forEach(b => b.classList.toggle('active', b.dataset.interval === editPlan.interval));
      // Nur die noch OFFENEN Raten sind hier editierbar — bereits erledigte
      // bleiben unangetastet und werden beim Speichern automatisch wieder
      // vorangestellt (siehe sparplan-wizard-save-Handler).
      spwCustomEntries = sparplanOrderedEntries(editPlan, false).map(e => ({ amount: e.amount }));
      spwGeneratorMethodsUsed = new Set(Array.isArray(editPlan.generatorMethods) ? editPlan.generatorMethods : []);
      renderSpwCustomRows();
    }

    // Bestehende Sparziel-Verknüpfung vorbelegen — bearbeitbar wie beim
    // Erstellen (inkl. Wechsel auf ein anderes/kein Sparziel).
    if (editPlan.goalId) {
      spwGoalMode = 'existing';
      const btn = document.querySelector('#sparplan-wizard-step-link [data-goalmode="existing"]');
      document.querySelectorAll('#sparplan-wizard-step-link [data-goalmode]').forEach(b => b.classList.toggle('active', b === btn));
      document.getElementById('spw-goal-existing-row').classList.remove('hidden');
      document.getElementById('spw-goal-funding-existing-row').classList.remove('hidden');
      renderSpwGoalSelect();
      const sel = document.getElementById('spw-goal-select');
      if (sel) sel.value = editPlan.goalId;
      spwGoalId = editPlan.goalId;
      renderSpwGoalFundingExisting();
      if (spwVariant === 'target') updateSpwTargetPreview();
    }

    showSpwStep(spwVariant);
    // Variantenwechsel ist beim Bearbeiten bewusst nicht vorgesehen (siehe
    // Kommentar oben) — "Zurück" hätte hier keine sinnvolle Zielansicht.
    document.getElementById('sparplan-wizard-back').classList.add('hidden');
  } else {
    showSpwStep('variant');
  }

  sparplanWizardModal.open();
}
// (20) Gemeinsamer Modal-Helfer statt eigener Backdrop-/Button-Logik
const sparplanWizardModal = wireModal('sparplan-wizard-modal-overlay', {
  closeIds: ['sparplan-wizard-close', 'sparplan-wizard-cancel'],
});
function closeSparplanWizard() { sparplanWizardModal.close(); }

document.querySelectorAll('.sp-wizard-variant-btn[data-variant]').forEach(btn => {
  btn.addEventListener('click', () => {
    spwVariant = btn.dataset.variant;
    showSpwStep(spwVariant);
    if (spwVariant === 'custom') showSpwCustomSection('main');
    applyGoalDefaultsToWizard();
  });
});
document.querySelectorAll('#sparplan-wizard-step-target .toggle-select-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#sparplan-wizard-step-target .toggle-select-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    spwMethod = btn.dataset.method;
    updateSpwTargetPreview();
  });
});
['spw-target-amount','spw-target-start','spw-target-end','spw-target-interval'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', updateSpwTargetPreview);
});
['spw-rate-amount','spw-rate-start','spw-rate-end','spw-rate-interval'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', updateSpwRatePreview);
});

// Gemeinsames Intervall für den GESAMTEN individuellen Plan. Wirkt sich
// nur auf die Positions-Beschriftung aus ("Woche N" → "Tag N" etc.) —
// bereits vorhandene Raten werden dabei automatisch mit-relabelt, da die
// Beschriftung nie gespeichert, sondern immer aus spwInterval berechnet
// wird (renderSpwCustomRows()).
document.querySelectorAll('#spw-custom-interval-picker .toggle-select-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#spw-custom-interval-picker .toggle-select-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    spwInterval = btn.dataset.interval;
    renderSpwCustomRows();
    updateSpwFixedPreview();
  });
});

// Werkzeugleiste innerhalb "Individuell" — jedes Werkzeug hängt seine
// Einträge an die bestehende Liste an, statt sie zu ersetzen. Beliebig
// oft und in beliebiger Reihenfolge kombinierbar. Positionen ergeben
// sich zentral aus der Listenlänge zum Zeitpunkt des Anhängens.
document.querySelectorAll('#spw-custom-main .sp-wizard-toolbar [data-generator]').forEach(btn => {
  btn.addEventListener('click', () => {
    const gen = btn.dataset.generator;
    if (gen === 'manual') {
      spwCustomEntries.push({ amount: null });
      spwGeneratorMethodsUsed.add('manual');
      renderSpwCustomRows();
    } else if (gen === 'fixed') {
      updateSpwFixedPreview();
      showSpwCustomSection('fixed');
    } else if (gen === 'random') {
      document.getElementById('spw-random-preview-wrap').classList.add('hidden');
      showSpwCustomSection('random');
    } else if (gen === 'template') {
      renderSpwTemplateList();
      showSpwCustomSection('template');
    }
  });
});
document.getElementById('spw-fixed-back').addEventListener('click', () => showSpwCustomSection('main'));
document.getElementById('spw-random-back').addEventListener('click', () => showSpwCustomSection('main'));
document.getElementById('spw-template-back').addEventListener('click', () => showSpwCustomSection('main'));

['spw-fixed-amount','spw-fixed-count'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', updateSpwFixedPreview);
});
document.getElementById('spw-fixed-generate').addEventListener('click', applySpwFixedGenerate);

document.getElementById('spw-random-multiple-toggle').addEventListener('change', e => {
  document.getElementById('spw-random-multiple-row').classList.toggle('hidden', !e.target.checked);
});
document.getElementById('spw-random-generate').addEventListener('click', applySpwRandomGenerate);
document.getElementById('spw-random-regenerate').addEventListener('click', applySpwRandomGenerate);
document.getElementById('spw-random-apply').addEventListener('click', () => {
  if (!spwRandomPreview.length) return;
  spwCustomEntries.push(...spwRandomPreview.map(amount => ({ amount })));
  spwGeneratorMethodsUsed.add('random');
  renderSpwCustomRows();
  showSpwCustomSection('main');
});

document.getElementById('sparplan-wizard-back').addEventListener('click', () => { spwVariant = null; showSpwStep('variant'); });

document.getElementById('sparplan-wizard-save').addEventListener('click', () => {
  // Beim Bearbeiten: bereits erledigte Raten bleiben unangetastet (Historie
  // ist Fakt, wird nie neu berechnet) — nur die noch OFFENEN Raten werden
  // nach den (ggf. geänderten) Parametern neu erzeugt, exakt wie beim
  // erstmaligen Anlegen. id/image/createdAt bleiben erhalten.
  const editPlan = spwEditingPlanId ? getSparplanById(spwEditingPlanId) : null;
  const doneEntries = editPlan ? editPlan.entries.filter(e => e.done) : [];
  // Termine, die bereits als erledigte Rate existieren, dürfen bei der
  // Neuerzeugung NICHT nochmal auftauchen (sonst doppelter Kalendertag —
  // einmal erledigt, einmal neu offen). Betrifft nur target/rate (echte
  // Kalenderdaten); "Individuell" hat ohnehin keine Daten.
  const doneDateStrs = new Set(doneEntries.map(e => e.date));
  let plan = null;

  if (spwVariant === 'target') {
    const name   = document.getElementById('spw-target-name').value.trim();
    const amount = parseFloat(document.getElementById('spw-target-amount').value);
    const start  = document.getElementById('spw-target-start').value;
    const end    = document.getElementById('spw-target-end').value;
    const interval = document.getElementById('spw-target-interval').value;
    if (!name || !amount || amount <= 0 || !start || !end || start > end) {
      hubAlert('Angaben fehlen', 'Bitte Name, Zielbetrag sowie ein gültiges Start- und Zieldatum angeben.'); return;
    }
    const dates = sparplanGenerateDates(start, end, interval).filter(d => !doneDateStrs.has(sparplanDateStr(d)));
    // Bereits Gespartes (Raten oder Stand des Sparziels) zählt auf den Zielbetrag — nur der REST
    // wird auf die neu erzeugten künftigen Termine verteilt. Ist der Rest
    // bereits gedeckt (z. B. Zielbetrag beim Bearbeiten gesenkt), entstehen
    // keine neuen Raten mehr.
    const alreadySaved = sparplanAlreadySaved(doneEntries, spwGoalMode === 'existing' ? spwGoalId : null);
    const remaining = round2(Math.max(0, round2(amount) - alreadySaved));
    const freshEntries = remaining > 0.005
      ? sparplanBuildEntries(dates, sparplanDistribute(dates.length, remaining, spwMethod))
      : [];
    plan = { id: editPlan ? editPlan.id : sparplanNewId(), name, image: editPlan ? editPlan.image : null,
      targetAmount: round2(amount), startDate: start, endDate: end, interval, method: spwMethod,
      entries: [...doneEntries, ...freshEntries],
      createdAt: editPlan ? editPlan.createdAt : Date.now() };

  } else if (spwVariant === 'rate') {
    const name  = document.getElementById('spw-rate-name').value.trim();
    const rate  = parseFloat(document.getElementById('spw-rate-amount').value);
    const start = document.getElementById('spw-rate-start').value;
    const end   = document.getElementById('spw-rate-end').value;
    const interval = document.getElementById('spw-rate-interval').value;
    if (!name || !rate || rate <= 0 || !start || !end || start > end) {
      hubAlert('Angaben fehlen', 'Bitte Name, Sparrate sowie ein gültiges Start- und Enddatum angeben.'); return;
    }
    const dates   = sparplanGenerateDates(start, end, interval).filter(d => !doneDateStrs.has(sparplanDateStr(d)));
    const amounts = new Array(dates.length).fill(round2(rate));
    plan = { id: editPlan ? editPlan.id : sparplanNewId(), name, image: editPlan ? editPlan.image : null,
      targetAmount: null, startDate: start, endDate: end, interval, method: 'constant',
      entries: [...doneEntries, ...sparplanBuildEntries(dates, amounts)],
      createdAt: editPlan ? editPlan.createdAt : Date.now() };

  } else if (spwVariant === 'custom') {
    const name  = document.getElementById('spw-custom-name').value.trim();
    // KEINE Sortierung — die Array-Reihenfolge IST die Position (Woche 1,
    // Woche 2, ...), es gibt keine Kalenderdaten zum Sortieren.
    const valid = spwCustomEntries.filter(e => e.amount > 0);
    if (!name || (doneEntries.length === 0 && valid.length === 0)) {
      hubAlert('Angaben fehlen', 'Bitte einen Namen und mindestens eine gültige Rate angeben.'); return;
    }
    const stamp = Date.now().toString(36);
    // Kein Zielbetrag: die Summe ergibt sich ausschließlich aus den
    // erzeugten/eingetragenen Raten (sparplanTargetAmount() leitet sie
    // bei targetAmount:null automatisch aus entries[] ab). Kein Start-/
    // Enddatum: plan.interval ist das gemeinsame Intervall, anhand dessen
    // sparplanEntryLabel() die Positionen ("Woche N") beschriftet.
    plan = { id: editPlan ? editPlan.id : sparplanNewId(), name, image: editPlan ? editPlan.image : null,
      targetAmount: null, startDate: null, endDate: null, interval: spwInterval, method: 'custom',
      generatorMethods: [...spwGeneratorMethodsUsed],
      entries: [...doneEntries, ...valid.map((e, i) => ({ id: `spe_${stamp}_${i}`, amount: round2(e.amount), done: false }))],
      createdAt: editPlan ? editPlan.createdAt : Date.now() };
  }

  if (!plan) return;

  // ── Sparziel-Verknüpfung ──
  // 'existing': vorhandenes Sparziel referenzieren (keine Datenduplikation —
  //   Name/Zielbetrag/Priorität/Finanzierung/Reservierung bleiben
  //   ausschließlich im Sparziel selbst; wurden bereits als Vorschlag in
  //   die aktuelle Variante übernommen, siehe applyGoalDefaultsToWizard()).
  // 'new': neues Sparziel aus den Plan-Eckdaten anlegen (Name des Plans,
  //   Zielbetrag falls vorhanden, sonst aus den Raten abgeleitet) —
  //   inkl. der im Wizard gewählten Finanzierungsquellen/Reservierung.
  // Gilt unverändert auch beim Bearbeiten — inkl. Wechsel auf ein anderes
  // oder gar kein Sparziel mehr. Bereits verbuchte Einzahlungen bleiben
  // dabei korrekt dem ZUM ZEITPUNKT DER EINZAHLUNG verknüpften Sparziel
  // zugeordnet (siehe entry.appliedGoalId in sparplanApplyDeposit()).
  plan.goalId = null;
  if (spwGoalMode === 'existing' && spwGoalId) {
    plan.goalId = spwGoalId;
  } else if (spwGoalMode === 'new') {
    const newGoal = {
      id: crypto.randomUUID(),
      name: plan.name,
      target: sparplanTargetAmount(plan),
      current: 0,
      plantType: 'sunflower',
      category: null,
      description: null,
      startDate: plan.startDate || null,
      eta: plan.endDate || null,
      priority: spwGoalPriority,
      funding: readSpwGoalFunding(),
      reserveActive: document.getElementById('spw-goal-reserve-active')?.checked || false,
    };
    budgetGoals.push(newGoal);
    saveBudgetGoals();
    plan.goalId = newGoal.id;
  }

  if (editPlan) {
    const idx = budgetSavingsPlans.findIndex(p => p.id === editPlan.id);
    if (idx !== -1) budgetSavingsPlans[idx] = plan; else budgetSavingsPlans.push(plan);
  } else {
    budgetSavingsPlans.push(plan);
  }
  saveBudgetSavingsPlans();
  closeSparplanWizard();
  renderSparplaeneGrid();
  // Sparziel-Karten, Finanzgarten und Sparprognose spiegeln die neue/
  // geänderte Verknüpfung/Reservierung sofort wider.
  if (typeof renderBudgetGoals === 'function') renderBudgetGoals();
  if (typeof renderFinanzgarten === 'function') renderFinanzgarten();
  if (typeof renderSparplaner   === 'function') renderSparplaner();
  if (typeof renderSparziele    === 'function') renderSparziele();
  if (typeof renderMainCards === 'function' && typeof budgetMonth !== 'undefined') {
    renderMainCards(budgetMonth, budgetMonthKey(budgetMonth));
  }
  // Nach dem Bearbeiten zurück in die Detailansicht dieses Plans (statt nur
  // zur Übersicht) — fühlt sich an wie "Änderung gespeichert, hier ist das
  // Ergebnis", analog zum bisherigen Inline-Editieren in der Detailansicht.
  if (editPlan) openSparplanDetail(plan.id);
});

const spAddPlanBtn = document.getElementById('sparplan-add-plan-btn');
if (spAddPlanBtn) spAddPlanBtn.addEventListener('click', () => openSparplanWizard());

// =========================
// SPARPLÄNE — DETAILANSICHT
// Stammdaten, Fortschritt, Historie, zukünftige Raten, Löschen. Jede Rate
// ist einzeln als erledigt markierbar. Vollständiges Bearbeiten (Name,
// Zielbetrag, Zeitraum, Intervall, Sparart, Sparziel-Verknüpfung, ...)
// läuft über denselben Assistenten wie beim Anlegen (siehe
// sparplan-detail-edit-btn unten / openSparplanWizard(plan)) — kein
// separates, eingeschränktes Inline-Bearbeiten hier mehr.
// =========================
let spDetailPlanId  = null;

function openSparplanDetail(id) {
  spDetailPlanId  = id;
  renderSparplanDetailBody();
  sparplanDetailModal.open();
}
const sparplanDetailModal = wireModal('sparplan-detail-modal-overlay', {
  closeIds: ['sparplan-detail-close', 'sparplan-detail-done-btn'],
  onClose: () => { spDetailPlanId = null; },
});
function closeSparplanDetail() { sparplanDetailModal.close(); }

function renderSparplanDetailBody() {
  const plan = getSparplanById(spDetailPlanId);
  const body = document.getElementById('sparplan-detail-body');
  if (!plan) { closeSparplanDetail(); return; }

  document.getElementById('sparplan-detail-title').textContent = plan.name;
  const target  = sparplanTargetAmount(plan);
  const current = sparplanCurrentAmount(plan);
  const pct     = sparplanProgressPct(plan);
  const done     = sparplanOrderedEntries(plan, true);
  const upcoming = sparplanOrderedEntries(plan, false);

  // Individuell kann aus mehreren Werkzeugen zusammengesetzt sein
  // (z. B. Fester Betrag + Zufällig) — alle benutzten Werkzeuge werden
  // angezeigt. plan.generatorMethod (Einzahl) bleibt als Fallback für
  // Pläne, die vor dieser Umstellung erzeugt wurden.
  let methodLabel = SP_METHOD_META[plan.method]?.label || plan.method;
  if (plan.method === 'custom') {
    if (Array.isArray(plan.generatorMethods) && plan.generatorMethods.length) {
      methodLabel = plan.generatorMethods.map(m => SP_CUSTOM_GENERATORS[m]?.label || m).join(' + ');
    } else if (plan.generatorMethod && SP_CUSTOM_GENERATORS[plan.generatorMethod]) {
      methodLabel = SP_CUSTOM_GENERATORS[plan.generatorMethod].label;
    }
  }
  // "Individuell" hat keinen Zeitraum (keine Kalenderdaten) — stattdessen
  // die Anzahl der Raten anzeigen.
  const zeitraumRow = plan.method === 'custom'
    ? `<div class="sp-detail-row"><span>Anzahl Raten</span><span>${plan.entries.length}</span></div>`
    : `<div class="sp-detail-row"><span>Zeitraum</span><span>${sparplanFormatDate(plan.startDate)} – ${sparplanFormatDate(plan.endDate)}</span></div>`;

  // Sparziel-Verknüpfung — welches Sparziel verknüpft ist, lässt sich hier
  // über "Bearbeiten" ändern; Name/Zielbetrag/Priorität/Finanzierung DES
  // Sparziels selbst bleiben weiterhin ausschließlich im Sparziele-Tab
  // editierbar (keine doppelte Bearbeitungslogik für dieselben Felder).
  const linkedGoal = plan.goalId ? (budgetGoals.find(g => g.id === plan.goalId) || null) : null;
  const goalRow = linkedGoal
    ? `<div class="sp-detail-row"><span>Sparziel</span><span>🔗 ${escHtml(linkedGoal.name)}</span></div>`
    : '';

  // Finanzierung — lebt seit der Sparziele-Umstellung am verknüpften
  // Sparziel, nicht mehr am Plan selbst (budget-financing.js: goal.funding).
  const fundingLabel = linkedGoal ? fundingBreakdownLabel(linkedGoal.funding) : '';
  const reserveNote = linkedGoal ? goalReservationNote(linkedGoal, ' (reserviert)', ' (reserviert ab {datum})') : '';
  const fundingRow = fundingLabel
    ? `<div class="sp-detail-row"><span>Finanzierung</span><span>${fundingLabel}${reserveNote}</span></div>`
    : '';

  body.innerHTML = `
    <div class="sp-detail-stammdaten">
      <div class="sp-detail-row"><span>Name</span><span>${escHtml(plan.name)}</span></div>
      <div class="sp-detail-row"><span>Zielbetrag</span><span>${fmtEuro(target)}</span></div>
      ${zeitraumRow}
      <div class="sp-detail-row"><span>Intervall</span><span>${SP_INTERVAL_META[plan.interval]?.label || plan.interval}</span></div>
      <div class="sp-detail-row"><span>Sparart</span><span>${methodLabel}</span></div>
      ${goalRow}
      ${fundingRow}
    </div>

    <div class="budget-goal-bar sp-plan-bar" style="margin-top:14px;"><div class="budget-goal-fill" style="width:${pct}%"></div></div>
    <div class="sp-plan-card-row"><span>${fmtEuro(current)} / ${fmtEuro(target)}</span><span>${pct}%</span></div>

    <div class="sp-detail-section-title">Zukünftige Raten</div>
    <div class="sp-detail-entry-list" id="sp-detail-upcoming">${upcoming.length ? '' : '<div class="empty-state">Keine offenen Raten mehr.</div>'}</div>

    <div class="sp-detail-section-title">Historie</div>
    <div class="sp-detail-entry-list" id="sp-detail-history">${done.length ? '' : '<div class="empty-state">Noch nichts erledigt.</div>'}</div>`;

  const upcomingEl = document.getElementById('sp-detail-upcoming');
  upcoming.forEach(e => {
    const row = document.createElement('div'); row.className = 'sp-detail-entry-row';
    row.innerHTML = `<span>${sparplanEntryLabel(plan, e)}</span><span class="sp-detail-entry-amount">${fmtEuro(e.amount)}</span>`;
    const btn = document.createElement('button'); btn.className = 'btn-ghost sp-detail-entry-btn'; btn.textContent = 'Erledigt';
    btn.addEventListener('click', () => {
      e.done = true;
      sparplanApplyDeposit(plan, e);
      saveBudgetSavingsPlans();
      renderSparplanDetailBody();
      refreshAfterDepositChange();
    });
    row.appendChild(btn);
    upcomingEl.appendChild(row);
  });
  const historyEl = document.getElementById('sp-detail-history');
  done.forEach(e => {
    const row = document.createElement('div'); row.className = 'sp-detail-entry-row sp-detail-entry-row--done';
    row.innerHTML = `<span>${sparplanEntryLabel(plan, e)}</span><span class="sp-detail-entry-amount">${fmtEuro(e.amount)}</span>`;
    const btn = document.createElement('button'); btn.className = 'btn-ghost sp-detail-entry-btn'; btn.textContent = 'Rückgängig';
    btn.addEventListener('click', () => {
      e.done = false;
      sparplanRevertDeposit(plan, e);
      saveBudgetSavingsPlans();
      renderSparplanDetailBody();
      refreshAfterDepositChange();
    });
    row.appendChild(btn);
    historyEl.appendChild(row);
  });
}

// ── Einzahlungs-Kopplung ──────────────────────────────────────────
// Wird eine Rate als erledigt markiert, verlässt das Geld "wirklich"
// das verfügbare Budget: es entsteht eine Ausgabe im Budget-Tab, der
// Kontostand sinkt entsprechend, und — falls verknüpft — der Fortschritt
// des Sparziels (und damit der Finanzgarten) steigt um denselben Betrag.
// Die erzeugte Ausgabe wird auf der Rate gespeichert (linkedOnetimeId),
// damit "Rückgängig" exakt dieselbe Buchung wieder entfernen kann.
function sparplanApplyDeposit(plan, entry){
  const onetimeId = crypto.randomUUID();
  budgetOnetime.push({
    id: onetimeId,
    name: `Sparrate — ${plan.name}`,
    date: sparplanDateStr(new Date()),
    monthKey: budgetMonthKey(new Date()),
    day: new Date().getDate(),
    type: 'expense',
    amount: entry.amount,
    priority: 'need',
    paid: true,
  });
  saveBudgetOnetime();
  entry.linkedOnetimeId = onetimeId;

  if (kontostand !== null) {
    kontostand = round2(kontostand - entry.amount);
    saveKontostand();
  }

  if (plan.goalId) {
    const goal = budgetGoals.find(g => g.id === plan.goalId);
    if (goal) { goal.current = round2((goal.current || 0) + entry.amount); saveBudgetGoals(); }
  }
  // Merkt sich, welches Sparziel TATSÄCHLICH gutgeschrieben wurde (kann seit
  // der Sparplan-Bearbeitung von plan.goalId abweichen, falls die
  // Verknüpfung NACH dieser Einzahlung geändert wurde) — sparplanRevertDeposit()
  // muss immer genau dieses Ziel wieder zurückbuchen, nicht das aktuelle.
  entry.appliedGoalId = plan.goalId || null;
}

function sparplanRevertDeposit(plan, entry){
  if (entry.linkedOnetimeId) {
    budgetOnetime = budgetOnetime.filter(e => e.id !== entry.linkedOnetimeId);
    saveBudgetOnetime();
    entry.linkedOnetimeId = null;
  }
  if (kontostand !== null) {
    kontostand = round2(kontostand + entry.amount);
    saveKontostand();
  }
  // Fallback auf plan.goalId für Raten, die vor diesem Fix eingezahlt wurden
  // (noch ohne entry.appliedGoalId) — für alle danach ist appliedGoalId die
  // verlässliche Quelle, unabhängig von einer zwischenzeitlich geänderten
  // Sparziel-Verknüpfung des Plans.
  const targetGoalId = entry.appliedGoalId !== undefined ? entry.appliedGoalId : plan.goalId;
  if (targetGoalId) {
    const goal = budgetGoals.find(g => g.id === targetGoalId);
    if (goal) { goal.current = round2(Math.max(0, (goal.current || 0) - entry.amount)); saveBudgetGoals(); }
  }
  entry.appliedGoalId = null;
}

// Aktualisiert nach einer Ein-/Auszahlung alle betroffenen Bereiche
// (Budget-Übersicht, Sparziele, Finanzgarten, Sparprognose) — analog zu
// den bestehenden Refresh-Aufrufen an anderen Stellen dieser Datei.
function refreshAfterDepositChange(){
  if (typeof renderBudget === 'function') renderBudget();
  renderSparplaeneGrid();
}

document.getElementById('sparplan-detail-edit-btn').addEventListener('click', () => {
  const plan = getSparplanById(spDetailPlanId);
  if (!plan) return;
  closeSparplanDetail();
  openSparplanWizard(plan);
});
document.getElementById('sparplan-detail-delete').addEventListener('click', async () => {
  if (!spDetailPlanId) return;
  const delId = spDetailPlanId;
  if (!(await hubConfirm({ title: 'Sparplan löschen?', message: 'Der Sparplan und seine Raten-Historie werden entfernt.', confirmText: 'Löschen', danger: true }))) return;
  budgetSavingsPlans = budgetSavingsPlans.filter(p => p.id !== delId);
  saveBudgetSavingsPlans();
  closeSparplanDetail();
  renderSparplaeneGrid();
});