// Tests für das Taschengeld mit vorzeitiger Auszahlung (js/budget-taschengeld.js,
// js/budget-taschengeld-auszahlung.js) im Zusammenspiel mit den Berechnungen
// aus js/budget.js („Verfügbar“).
// Ausführen: node --test tests/   (Node 18+, keine Abhängigkeiten)
//
// Die Skripte sind klassische Browser-Skripte mit gemeinsamem globalem Scope.
// Sie werden hier in einer vm-Sandbox mit leerem DB-Speicher und einem
// „Alles-schluckenden“ DOM-Platzhalter geladen — gerechnet wird mit dem
// echten Code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// DOM-Platzhalter: jede Eigenschaft und jeder Aufruf liefert wieder ihn selbst
function fakeDom() {
  const target = function () {};
  const proxy = new Proxy(target, {
    get(_, key) {
      if (key === Symbol.toPrimitive) return () => '';
      if (key === 'length') return 0;
      if (key === 'forEach') return () => {};
      return proxy;
    },
    set: () => true,
    apply: () => proxy,
    construct: () => proxy,
  });
  return proxy;
}

// Frisches Nook mit vorgegebenem Speicherinhalt und festem „heute“
function load(store = {}, today = '2026-11-25') {
  const data = JSON.parse(JSON.stringify(store));
  const RealDate = Date;
  const now = new RealDate(today + 'T12:00:00').getTime();
  class FixedDate extends RealDate {
    constructor(...a) { super(...(a.length ? a : [now])); }
    static now() { return now; }
  }
  const ctx = {
    Date: FixedDate,
    DB: {
      get: (k, fb) => (k in data ? JSON.parse(JSON.stringify(data[k])) : fb),
      set: (k, v) => { data[k] = JSON.parse(JSON.stringify(v)); return true; },
    },
    localStorage: { length: 0, key: () => null, removeItem() {} },
    document: fakeDom(),
    window: fakeDom(),
    wireModal: () => ({ open() {}, close() {} }),
    hubAlert() {},
    registerSearchProvider() {},
    console,
  };
  vm.createContext(ctx);
  ['js/budget.js', 'js/budget-taschengeld.js', 'js/budget-taschengeld-auszahlung.js']
    .forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  // let/const der Skripte sind nur innerhalb der Sandbox sichtbar
  const run = code => JSON.parse(vm.runInContext(`JSON.stringify(${code} ?? null)`, ctx));
  return { run, data };
}

// Das Beispiel: November 2026, 7 € Mo–Fr, 10 € Sa/So, abwesend 7., 8., 21., 22.
function exampleStore(extra = {}) {
  const presentDays = {};
  const add = (mm, d) => { presentDays[`2026-${mm}-${String(d).padStart(2, '0')}`] = true; };
  for (let d = 1; d <= 30; d++) if (![7, 8, 21, 22].includes(d)) add('11', d);
  for (let d = 1; d <= 31; d++) add('12', d);
  return Object.assign({
    kontostand: 100,
    budgetTaschengeld: { enabled: true, rates: { weekday: 7, saturday: 10, sunday: 10 }, presentDays, payDay: 'last' },
  }, extra);
}
const MARK = "tgSetPayout(2026, 11, { date: '2026-11-25', amount: 154, book: true })";

test('Ohne Markierung: ganzer Monat am Monatsende (wie bisher)', () => {
  const { run } = load(exampleStore());
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).amount'), 197);
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).day'), 30);
  assert.equal(run("budgetCoverage('2026-11').openIncome"), 197);
  assert.equal(run("budgetCoverage('2026-11').all.end"), 297);
});

test('Beispiel: bis 25.11. sind 21 Tage und 156 €, danach 5 Tage und 41 €', () => {
  const { run } = load(exampleStore());
  assert.equal(run("tgPeriodBreakdown(2026, 11, '2026-11-25').total"), 156);
  assert.equal(run("tgPeriodBreakdown(2026, 11, '2026-11-25').paidDays"), 21);
  assert.equal(run("tgRestBreakdown(2026, 11, '2026-11-25').total"), 41);
  assert.equal(run("tgRestBreakdown(2026, 11, '2026-11-25').paidDays"), 5);
});

test('Beispiel: 154 € erhalten, nichts doppelt, Rest zählt zum Dezember', () => {
  const { run } = load(exampleStore());
  assert.equal(run(MARK), null);
  assert.deepEqual(run("budgetTaschengeldPayouts['2026-11']"),
    { date: '2026-11-25', amount: 154, calculated: 156, days: 21, from: '2026-11-01', booked: true });
  assert.equal(run("tgReceiptDiff(tgReceipt(2026, 11))"), -2);
  // Kontostand genau einmal erhöht, keine offene Einnahme mehr im November
  assert.equal(run('kontostand'), 254);
  const cov = run("budgetCoverage('2026-11')");
  assert.equal(cov.openIncome, 0);
  assert.equal(cov.all.end, 254);
  assert.equal(cov.all.min, 254);
  assert.equal(run('calcMonthProjection().pendingIncome'), 0);
  assert.equal(run('calcMonthProjection().endOfMonth'), 254);
  // Im Budget stehen 154 € als eingegangen, am 25.
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).amount'), 154);
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).day'), 25);
  assert.equal(run("isRecurringPaid('taschengeld-auto', '2026-11')"), true);
  assert.equal(run('budgetMonthTotals(2026, 11).income'), 154);
  // Dezember: 31 Tage (23 × 7 € + 8 × 10 € = 241 €) + 41 € aus November
  assert.equal(run('computeTaschengeldBreakdown(2026, 12).total'), 241);
  assert.equal(run('getTaschengeldMonthEntry(2026, 12).amount'), 282);
  assert.equal(run('tgPeriodBreakdown(2026, 12).from'), '2026-11-26');
  assert.equal(run('tgPeriodBreakdown(2026, 12).paidDays'), 36);
  assert.equal(run("tgScenarioAmount('real', 2026, 12)"), 282);
  assert.equal(run("tgScenarioAmount('opt', 2026, 11)"), 154);
});

test('Verschieben, Betrag ändern und zurücknehmen buchen nie doppelt', () => {
  const { run } = load(exampleStore(), '2026-11-30');
  run(MARK);
  assert.equal(run("tgSetPayout(2026, 11, { date: '2026-11-27', amount: 170, book: true })"), null);
  assert.equal(run('kontostand'), 270);
  assert.equal(run("budgetTaschengeldPayouts['2026-11'].calculated"), 170); // 156 + 2 × 7
  assert.equal(run('getTaschengeldMonthEntry(2026, 12).amount'), 268);      // 241 + 27
  // Ohne Kontostand-Buchung: der Betrag steckt schon im Kontostand
  assert.equal(run("tgSetPayout(2026, 11, { date: '2026-11-27', amount: 170, book: false })"), null);
  assert.equal(run('kontostand'), 100);
  assert.equal(run("budgetCoverage('2026-11').openIncome"), 0);
  assert.equal(run('tgRemovePayout(2026, 11)'), null);
  assert.equal(run('kontostand'), 100); // ungebucht → nichts abzuziehen
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).amount'), 197);
  assert.equal(run('getTaschengeldMonthEntry(2026, 12).amount'), 241);
  assert.equal(run("budgetCoverage('2026-11').openIncome"), 197);
  run(MARK);
  run('tgRemovePayout(2026, 11)');
  assert.equal(run('kontostand'), 100);
});

test('Folgemonat schon erhalten: Zeitraum davor ist gesperrt', () => {
  const { run } = load(exampleStore(), '2026-12-31');
  run(MARK);
  assert.equal(run("tgSetPayout(2026, 12, { date: '2026-12-31', amount: 282, book: true })"), null);
  assert.match(run("tgSetPayout(2026, 11, { date: '2026-11-27', amount: 170, book: true })"), /Dezember/);
  assert.match(run('tgRemovePayout(2026, 11)'), /Dezember/);
  assert.equal(run('kontostand'), 536);
  // Nur den Betrag korrigieren (gleicher Tag) geht weiterhin
  assert.equal(run("tgSetPayout(2026, 11, { date: '2026-11-25', amount: 156, book: true })"), null);
  assert.equal(run('kontostand'), 538);
  // In umgekehrter Reihenfolge zurücknehmen
  assert.equal(run('tgRemovePayout(2026, 12)'), null);
  assert.equal(run('tgRemovePayout(2026, 11)'), null);
  assert.equal(run('kontostand'), 100);
});

test('Tag außerhalb des Monats wird abgelehnt', () => {
  const { run } = load(exampleStore(), '2026-12-02');
  assert.match(run("tgSetPayout(2026, 11, { date: '2026-12-02', amount: 197, book: true })"), /November/);
  assert.equal(run('kontostand'), 100);
});

test('Altdaten: fixierter, erledigter Monat bleibt wie er war und lässt sich zurücknehmen', () => {
  const { run } = load(exampleStore({
    kontostand: 290,
    budgetPaid: { '2026-11': { 'taschengeld-auto': true } },
    budgetTaschengeldActuals: { '2026-11': 190 },
  }), '2026-11-30');
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).amount'), 190);
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).day'), 30);
  assert.equal(run('getTaschengeldMonthEntry(2026, 12).amount'), 241); // kein Übertrag
  assert.equal(run('tgReceipt(2026, 11).legacy'), true);
  assert.equal(run("budgetCoverage('2026-11').openIncome"), 0);
  assert.equal(run('tgRemovePayout(2026, 11)'), null);
  assert.equal(run('kontostand'), 100);
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).amount'), 197);
});

test('Gespeicherte Auszahlung überlebt das Neuladen', () => {
  const first = load(exampleStore());
  first.run(MARK);
  const { run } = load(first.data, '2026-12-01');
  assert.equal(run('getTaschengeldMonthEntry(2026, 11).amount'), 154);
  assert.equal(run('getTaschengeldMonthEntry(2026, 12).amount'), 282);
});
