// =========================
// BUDGET — TASCHENGELD-AUSZAHLUNG (vorzeitig oder regulär)
// Lädt direkt nach budget-taschengeld.js (braucht dessen Tagesmodell
// computeTaschengeldDays/tgAggregateDays sowie budgetTaschengeld und
// budgetTaschengeldActuals) und nach budget.js (kontostand, setRecurringPaid,
// round2, fmtEuro, todayIso). Muss VOR budget-sparziele.js stehen, weil
// getTaschengeldMonthEntry() schon beim Laden späterer Dateien laufen kann.
//
// Abrechnungszeitraum eines Monats:
//  • Beginn: Tag nach der Auszahlung des Vormonats, falls diese VOR dem
//    Monatsende lag — sonst der 1. des Monats.
//  • Ende: der markierte Auszahlungstag — ohne Markierung das Monatsende
//    (wie bisher; „Auszahlung“ in den Einstellungen bestimmt nur, an welchem
//    Tag das Geld im Budget als eingegangen zählt).
// Tage nach einem markierten Auszahlungstag gehören damit automatisch zum
// nächsten Monat; sie werden nirgends gespeichert, sondern immer aus dem
// Auszahlungstag des Vormonats abgeleitet.
//
// Altdaten: Monate ohne Eintrag in budgetTaschengeldPayouts verhalten sich
// exakt wie früher (ganzer Kalendermonat, ggf. fixierter Betrag aus
// budgetTaschengeldActuals) — keine Migration nötig.
// =========================

// { 'YYYY-MM' (Abrechnungsmonat): {
//     date:       'YYYY-MM-DD'  Tag der Auszahlung (immer im Abrechnungsmonat),
//     amount:     Zahl          tatsächlich erhaltener Betrag (damit rechnet das Budget),
//     calculated: Zahl          beim Markieren berechneter Betrag (zum Vergleich),
//     days:       Zahl          beim Markieren abgerechnete Anwesenheitstage,
//     from:       'YYYY-MM-DD'  Beginn des Abrechnungszeitraums,
//     booked:     true/false    wurde der Betrag auf den Kontostand gebucht?
// } }
let budgetTaschengeldPayouts = loadBudgetTaschengeldPayouts();

function loadBudgetTaschengeldPayouts() {
  const saved = DB.get('budgetTaschengeldPayouts', {});
  return (saved && typeof saved === 'object' && !Array.isArray(saved)) ? saved : {};
}
function saveBudgetTaschengeldPayouts() { DB.set('budgetTaschengeldPayouts', budgetTaschengeldPayouts); }

// =========================
// DATUMS-HELFER
// =========================

function tgMonthKeyOf(year, month) { return `${year}-${String(month).padStart(2, '0')}`; }
function tgShiftMonth(year, month, delta) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}
function tgMonthStart(year, month) { return isoDateYMD(year, month, 1); }
function tgMonthEnd(year, month) { return isoDateYMD(year, month, new Date(year, month, 0).getDate()); }
// '2026-11-25' → '25.11.'
function tgShortDate(iso) { return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`; }
function tgMonthName(year, month) {
  return new Date(year, month - 1, 1).toLocaleDateString('de-DE', { month: 'long' });
}
function tgDaysLabel(n) { return `${n} Tag${n === 1 ? '' : 'e'}`; }

// =========================
// ABRECHNUNGSZEITRAUM
// Alle Funktionen nehmen optional einen Einstellungs-Entwurf (tg), damit der
// Kalender im Einstellungsfenster schon vor dem Speichern richtig rechnet.
// =========================

// Markierte Auszahlung eines Monats oder null
function tgPayout(year, month) {
  const p = budgetTaschengeldPayouts[tgMonthKeyOf(year, month)];
  return (p && typeof p.date === 'string' && typeof p.amount === 'number') ? p : null;
}

// Tage des Vormonats, die NACH dessen Auszahlung liegen und deshalb in
// diesem Monat mitgerechnet werden. Leer ohne vorzeitige Auszahlung.
function tgCarryDays(year, month, tg = budgetTaschengeld) {
  const prev = tgShiftMonth(year, month, -1);
  const payout = tgPayout(prev.year, prev.month);
  if (!payout) return [];
  return computeTaschengeldDays(prev.year, prev.month, tg).filter(d => d.date > payout.date);
}

// Aufschlüsselung des Zeitraums eines Monats bis einschließlich `end`
// (Standard: markierter Auszahlungstag, sonst Monatsende).
// Ergebnis wie computeTaschengeldBreakdown(), zusätzlich:
//   from/to: Grenzen des Zeitraums, carry: Anteil aus dem Vormonat.
function tgPeriodBreakdown(year, month, end, tg = budgetTaschengeld) {
  const to = end || tgPayout(year, month)?.date || tgMonthEnd(year, month);
  const carryDays = tgCarryDays(year, month, tg);
  const ownDays = computeTaschengeldDays(year, month, tg).filter(d => d.date <= to);
  const bd = tgAggregateDays(carryDays.concat(ownDays), tg);
  bd.from = carryDays.length ? carryDays[0].date : tgMonthStart(year, month);
  bd.to = to;
  bd.carry = tgAggregateDays(carryDays, tg);
  bd.carry.dayTotal = carryDays.length; // alle Kalendertage, nicht nur bezahlte
  return bd;
}

// Tage des Monats NACH `end` — sie zählen zur nächsten Auszahlung
function tgRestBreakdown(year, month, end, tg = budgetTaschengeld) {
  const days = computeTaschengeldDays(year, month, tg).filter(d => d.date > end);
  const bd = tgAggregateDays(days, tg);
  bd.from = days.length ? days[0].date : null; // erster Tag nach `end`
  bd.dayTotal = days.length;
  return bd;
}

// Regulärer Auszahlungstag eines Monats laut Einstellung ('YYYY-MM-DD')
function tgRegularPayDate(year, month, tg = budgetTaschengeld) {
  const pd = tg.payDay;
  if (pd === 'last' || pd == null) return tgMonthEnd(year, month);
  return isoDateYMD(year, month, pd);
}

// Ist das Taschengeld dieses Monats schon erhalten? Liefert die Angaben dazu
// oder null. Altfall (früher per Klick „erledigt“, ohne Auszahlungs-Eintrag):
// legacy: true, kein berechneter Vergleichswert, war immer auf den
// Kontostand gebucht.
function tgReceipt(year, month) {
  const payout = tgPayout(year, month);
  if (payout) return Object.assign({ legacy: false }, payout);
  const mk = tgMonthKeyOf(year, month);
  if (!isRecurringPaid(TASCHENGELD_ENTRY_ID, mk)) return null;
  const frozen = budgetTaschengeldActuals[mk];
  return {
    legacy: true,
    date: tgRegularPayDate(year, month),
    amount: typeof frozen === 'number' ? frozen : tgPeriodBreakdown(year, month).total,
    calculated: null,
    booked: true,
  };
}

// Unterschied „erhalten minus berechnet“ (0, wenn kein Vergleichswert da ist)
function tgReceiptDiff(receipt) {
  return (receipt && typeof receipt.calculated === 'number') ? round2(receipt.amount - receipt.calculated) : 0;
}

// „Berechnet 156,00 € · Erhalten 154,00 € · Differenz -2,00 €“
function tgDiffText(calculated, received) {
  return `Berechnet ${fmtEuro(calculated)} · Erhalten ${fmtEuro(received)} · Differenz ${fmtEuroSigned(received - calculated)}`;
}

// =========================
// MARKIEREN, VERSCHIEBEN, ZURÜCKNEHMEN
// =========================

// Schutz der Abrechnungskette: Ändert sich das Ende eines Zeitraums, während
// der Folgemonat schon erhalten ist, würden Tage doppelt gezählt oder gingen
// verloren. newDate = null heißt „zurücknehmen“. Liefert eine Meldung oder null.
function tgPayoutBlocker(year, month, newDate) {
  const monthEnd = tgMonthEnd(year, month);
  const oldEnd = tgPayout(year, month)?.date || monthEnd;
  const newEnd = newDate || monthEnd;
  if (oldEnd === newEnd) return null;
  const next = tgShiftMonth(year, month, 1);
  if (!tgReceipt(next.year, next.month)) return null;
  const name = tgMonthName(next.year, next.month);
  return `Das Taschengeld für ${name} ist schon als erhalten markiert. Nimm zuerst diese Auszahlung zurück, sonst würden Tage doppelt gezählt oder gingen verloren.`;
}

// Kontostand um `delta` verschieben (0 = nichts anfassen)
function tgBookToBalance(delta) {
  if (!round2(delta)) return;
  kontostand = round2((kontostand || 0) + delta);
  saveKontostand();
}

// Auszahlung eines Monats setzen oder ändern. Der Monat gilt danach als
// „erledigt“ und zählt damit NICHT mehr zu den offenen Einnahmen; der Betrag
// steht stattdessen (bei book) genau einmal im Kontostand.
// Liefert null bei Erfolg, sonst die Meldung, warum es nicht geht.
function tgSetPayout(year, month, { date, amount, book }) {
  if (date < tgMonthStart(year, month) || date > tgMonthEnd(year, month)) {
    return `Der Auszahlungstag muss im ${tgMonthName(year, month)} liegen.`;
  }
  const blocker = tgPayoutBlocker(year, month, date);
  if (blocker) return blocker;

  const mk = tgMonthKeyOf(year, month);
  const old = tgReceipt(year, month);
  const bd = tgPeriodBreakdown(year, month, date);
  const received = round2(amount);
  // Frühere Buchung zurückrechnen und die neue buchen — in EINEM Schritt,
  // damit beim Ändern nichts doppelt auf dem Kontostand landet.
  tgBookToBalance((book ? received : 0) - (old && old.booked ? old.amount : 0));

  budgetTaschengeldPayouts[mk] = {
    date, amount: received, calculated: bd.total, days: bd.paidDays, from: bd.from, booked: !!book,
  };
  saveBudgetTaschengeldPayouts();
  unfreezeTaschengeldMonth(mk); // alter fixierter Betrag wird durch den Eintrag ersetzt
  setRecurringPaid(TASCHENGELD_ENTRY_ID, mk, true);
  return null;
}

// Auszahlung zurücknehmen: Monat ist wieder offen und wird neu berechnet.
function tgRemovePayout(year, month) {
  const old = tgReceipt(year, month);
  if (!old) return null;
  const blocker = tgPayoutBlocker(year, month, null);
  if (blocker) return blocker;

  const mk = tgMonthKeyOf(year, month);
  if (old.booked) tgBookToBalance(-old.amount);
  delete budgetTaschengeldPayouts[mk];
  saveBudgetTaschengeldPayouts();
  unfreezeTaschengeldMonth(mk);
  setRecurringPaid(TASCHENGELD_ENTRY_ID, mk, false);
  return null;
}

// Kann für diesen Monat schon eine Auszahlung markiert werden? Erst ab dem
// Monatsersten — Geld, das noch nicht da ist, kann man nicht erhalten haben.
// Bereits erhaltene Monate bleiben immer änderbar.
function tgCanMarkPayout(year, month) {
  return tgMonthStart(year, month) <= todayIso() || !!tgReceipt(year, month);
}

// =========================
// ZEILE IN DER EINNAHMEN-KARTE
// Unter der Taschengeld-Zeile: Knopf „Taschengeld erhalten“, solange offen —
// danach der Vergleich, falls der erhaltene Betrag abweicht.
// =========================
function tgAppendIncomeExtra(listEl, year, month) {
  const receipt = tgReceipt(year, month);
  if (receipt) {
    if (!tgReceiptDiff(receipt)) return;
    const line = document.createElement('div');
    line.className = 'tg-income-extra tg-diff-line';
    line.textContent = tgDiffText(receipt.calculated, receipt.amount);
    listEl.appendChild(line);
    return;
  }
  if (!tgCanMarkPayout(year, month)) return;
  const wrap = document.createElement('div');
  wrap.className = 'tg-income-extra';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tg-receive-btn';
  btn.textContent = '💰 Taschengeld erhalten';
  btn.addEventListener('click', () => openTaschengeldPayoutModal(year, month));
  wrap.appendChild(btn);
  listEl.appendChild(wrap);
}

// =========================
// DIALOG „TASCHENGELD ERHALTEN“
// =========================

let tgPayoutTarget = null;        // { year, month } des geöffneten Dialogs
let tgPayoutAmountTouched = false; // eigener Betrag eingetippt? Dann nicht überschreiben.

const taschengeldPayoutModal = wireModal('taschengeld-payout-modal-overlay', {
  closeIds: ['taschengeld-payout-modal-close', 'tg-payout-cancel'],
  inputId: 'tg-payout-amount',
  saveId: 'tg-payout-save',
});

function openTaschengeldPayoutModal(year, month) {
  if (!tgCanMarkPayout(year, month)) {
    hubAlert(`Der ${tgMonthName(year, month)} hat noch nicht begonnen — das Taschengeld dafür kannst du erst dann als erhalten markieren.`);
    return;
  }
  tgPayoutTarget = { year, month };
  const receipt = tgReceipt(year, month);
  const min = tgMonthStart(year, month);
  // Spätestens heute bzw. am Monatsende; ein schon gespeicherter (Alt-)Tag
  // in der Zukunft bleibt wählbar.
  const today = todayIso();
  let max = tgMonthEnd(year, month) < today ? tgMonthEnd(year, month) : today;
  if (receipt && receipt.date > max) max = receipt.date;

  // Vorschlag: gespeicherter Tag; sonst heute, in vergangenen Monaten der
  // reguläre Auszahlungstag.
  let date = receipt ? receipt.date : (today <= tgMonthEnd(year, month) ? today : tgRegularPayDate(year, month));
  if (date > max) date = max;
  if (date < min) date = min;

  const dateEl = document.getElementById('tg-payout-date');
  dateEl.min = min; dateEl.max = max; dateEl.value = date;

  const bd = tgPeriodBreakdown(year, month, date);
  document.getElementById('tg-payout-amount').value = (receipt ? receipt.amount : bd.total).toFixed(2);
  // Ein früher abweichend eingetragener Betrag bleibt beim Verschieben stehen
  tgPayoutAmountTouched = !!receipt && (receipt.legacy || tgReceiptDiff(receipt) !== 0);

  document.getElementById('tg-payout-book').checked = receipt ? receipt.booked : true;
  document.getElementById('tg-payout-undo').classList.toggle('hidden', !receipt);
  document.getElementById('tg-payout-title').textContent =
    `💰 ${receipt ? 'Auszahlung ändern' : 'Taschengeld erhalten'} — ${tgMonthName(year, month)} ${year}`;
  tgShowPayoutError('');
  renderTgPayoutPreview();
  taschengeldPayoutModal.open();
}

function tgShowPayoutError(text) {
  const el = document.getElementById('tg-payout-error');
  el.textContent = text;
  el.classList.toggle('hidden', !text);
}

// Gewähltes Datum, sofern es im erlaubten Bereich liegt — sonst null
function tgReadPayoutDate() {
  const el = document.getElementById('tg-payout-date');
  const v = el.value;
  return (v && v >= el.min && v <= el.max) ? v : null;
}

// Vorschau unter dem Datum: Zeitraum, berechneter Betrag, was weiterwandert
// und der Vergleich mit dem eingetragenen Betrag.
function renderTgPayoutPreview() {
  if (!tgPayoutTarget) return;
  const { year, month } = tgPayoutTarget;
  const periodEl = document.getElementById('tg-payout-period');
  const diffEl = document.getElementById('tg-payout-diff');
  const date = tgReadPayoutDate();
  if (!date) {
    periodEl.textContent = 'Bitte einen Tag in diesem Monat wählen (spätestens heute).';
    diffEl.textContent = '';
    return;
  }
  const bd = tgPeriodBreakdown(year, month, date);
  const rest = tgRestBreakdown(year, month, date);
  const amountEl = document.getElementById('tg-payout-amount');
  if (!tgPayoutAmountTouched) amountEl.value = bd.total.toFixed(2);

  const next = tgShiftMonth(year, month, 1);
  const lines = [
    `<div>Abrechnung ${tgShortDate(bd.from)}–${tgShortDate(bd.to)} · ${tgDaysLabel(bd.paidDays)} · berechnet <b>${fmtEuro(bd.total)}</b>${bd.calendarMode ? '' : ' (geschätzt)'}</div>`,
  ];
  if (bd.carry.dayTotal) lines.push(`<div>Davon vom Ende des Vormonats: ${tgDaysLabel(bd.carry.paidDays)} · ${fmtEuro(bd.carry.total)}</div>`);
  if (rest.dayTotal) lines.push(`<div>${tgShortDate(rest.from)}–${tgShortDate(tgMonthEnd(year, month))} (${tgDaysLabel(rest.paidDays)}, ${fmtEuro(rest.total)}) zählen zur ${tgMonthName(next.year, next.month)}-Auszahlung.</div>`);
  periodEl.innerHTML = lines.join('');

  const amount = parseFloat(amountEl.value);
  diffEl.textContent = (Number.isFinite(amount) && round2(amount - bd.total) !== 0) ? tgDiffText(bd.total, amount) : '';
}

document.getElementById('tg-payout-date').addEventListener('input', () => { tgShowPayoutError(''); renderTgPayoutPreview(); });
document.getElementById('tg-payout-amount').addEventListener('input', e => {
  // Feld geleert = wieder dem berechneten Betrag folgen (beim nächsten Datumswechsel)
  tgPayoutAmountTouched = e.target.value !== '';
  tgShowPayoutError('');
  if (e.target.value !== '') renderTgPayoutPreview();
});

document.getElementById('tg-payout-save').addEventListener('click', () => {
  if (!tgPayoutTarget) return;
  const date = tgReadPayoutDate();
  const amount = parseFloat(document.getElementById('tg-payout-amount').value);
  if (!date) { tgShowPayoutError('Bitte einen gültigen Auszahlungstag wählen.'); return; }
  if (!Number.isFinite(amount) || amount < 0) { tgShowPayoutError('Bitte den erhaltenen Betrag eintragen.'); return; }
  const error = tgSetPayout(tgPayoutTarget.year, tgPayoutTarget.month, {
    date, amount, book: document.getElementById('tg-payout-book').checked,
  });
  if (error) { tgShowPayoutError(error); return; }
  taschengeldPayoutModal.close();
  if (typeof renderBudget === 'function') renderBudget();
});

document.getElementById('tg-payout-undo').addEventListener('click', () => {
  if (!tgPayoutTarget) return;
  const error = tgRemovePayout(tgPayoutTarget.year, tgPayoutTarget.month);
  if (error) { tgShowPayoutError(error); return; }
  taschengeldPayoutModal.close();
  if (typeof renderBudget === 'function') renderBudget();
});
