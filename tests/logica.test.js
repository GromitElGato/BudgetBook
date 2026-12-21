/* Tests voor js/logica.js. Starten met:  npm test   (of:  node --test)
   Geen extra pakketten nodig, enkel Node 18 of nieuwer.
   logica.js is een gewoon browserscript. Hier wordt het in een afgeschermde omgeving (vm) geladen,
   met een vaste "vandaag", zodat de uitkomsten altijd dezelfde zijn. */
'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BRON = fs.readFileSync(path.join(__dirname, '..', 'js', 'logica.js'), 'utf8');
const NAMEN = ['esc', 'norm', 'fmt', 'cat', 'inv', 'svc', 'sgn', 'isBel', 'isExp', 'soort', 'kind', 'forType', 'key', 'todayStr',
  'typ', 'vc', 'sums', 'kindOf', 'isSavCat', 'parseAmt', 'roundAmt', 'validAmt', 'validDate', 'totals', 'prevDay', 'eomStr', 'occN', 'genLocal', 'recatL', 'retypeL',
  'eff', 'linkSet', 'lLinkEntry', 'lSaveEntry', 'lDeleteEntry', 'lSaveCategory', 'lArchiveCategory', 'lDeleteCategory'];

const categorieen = () => [
  { name: 'Eten', type: 'General', color: '#12b5ff' },
  { name: 'Huishouden', type: 'General', color: '#ffc400' },
  { name: 'Loon', type: 'General', color: '#ff3b3b' },
  { name: 'Rente', type: 'Income', color: '#1fcc4b' },      /* oud type: komt nog voor in oudere sheets */
  { name: 'Beleggen', type: 'General', color: '#ff8a00' },
  { name: 'Sparen', type: 'Saving', color: '#ffe000' },
  { name: 'Oud', type: 'General', color: '#888888', archived: 'ja' }
];

/* laadt logica.js met een vaste datum en lege gegevens; L.D zijn de gegevens waarop de functies werken */
function laad(vandaag = '2024-03-10', gegevens = {}) {
  const [j, m, d] = vandaag.split('-').map(Number);
  const sandbox = { __nu: new Date(j, m - 1, d, 12).getTime() };
  vm.createContext(sandbox);
  vm.runInContext('{ const E = Date; Date = class extends E { constructor(...a) { a.length ? super(...a) : super(__nu); } static now() { return __nu; } }; }', sandbox);
  vm.runInContext(BRON, sandbox);
  sandbox.D = { entries: [], series: [], categories: categorieen(), settings: {}, startBalance: 0, ...gegevens };
  const L = vm.runInContext('({' + NAMEN.join(',') + '})', sandbox);
  Object.defineProperty(L, 'D', { get: () => sandbox.D });
  return L;
}
/* resultaten uit de vm hebben andere prototypes dan gewone objecten; zo vergelijk je ze toch */
const plat = x => JSON.parse(JSON.stringify(x));

let teller = 0;
const post = o => ({ id: 'x' + (++teller), date: '2024-03-01', title: 't', category: 'Eten', amount: 10, type: 'Expense', seriesId: '', occ: '', ...o });
const reeks = o => ({ id: 's1', title: 'Netflix', category: 'Huishouden', amount: 10, start: '2024-01-15', freq: 'monthly', end: '', skip: '', type: 'Expense', ...o });
const datums = L => plat(L.D.entries.map(e => e.date));

/* ---------------------------------------------------------------------------------------------- */
describe('wat telt als uitgave, inkomst, belegging of spaargeld', () => {
  const gevallen = [
    ['gewone uitgave', { category: 'Eten', type: 'Expense' }, { typ: 'Expense', sgn: -1, isExp: true, isBel: false, kindOf: 'exp', soort: 'Uitgave' }],
    ['inkomst', { category: 'Loon', type: 'Income' }, { typ: 'Income', sgn: 1, isExp: false, isBel: false, kindOf: 'inc', soort: 'Inkomst' }],
    ['alles in een spaarcategorie is spaargeld, wat het type op de transactie ook zegt (uitgave)', { category: 'Sparen', type: 'Expense' }, { typ: 'Saving', sgn: 0, isExp: false, isBel: false, kindOf: 'sav', soort: 'Sparen' }],
    ['alles in een spaarcategorie is spaargeld, wat het type op de transactie ook zegt (inkomst)', { category: 'Sparen', type: 'Income' }, { typ: 'Saving', sgn: 0, isExp: false, isBel: false, kindOf: 'sav', soort: 'Sparen' }],
    ['oude spaarpost in een gewone categorie telt als spaargeld, niet als uitgave', { category: 'Eten', type: 'Saving' }, { typ: 'Saving', sgn: 0, isExp: false, isBel: false, kindOf: 'sav', soort: 'Sparen' }],
    ['uitgave in de beleggingscategorie is belegd, geen uitgave (maar gaat wel van het saldo af)', { category: 'Beleggen', type: 'Expense' }, { typ: 'Expense', sgn: -1, isExp: false, isBel: true, kindOf: 'bel', soort: 'Belegging' }],
    ['inkomst in de beleggingscategorie is gewoon een inkomst, geen belegging', { category: 'Beleggen', type: 'Income' }, { typ: 'Income', sgn: 1, isExp: false, isBel: false, kindOf: 'inc', soort: 'Inkomst' }],
    ['zonder type op de transactie geldt het (oude) type van de categorie', { category: 'Rente' }, { typ: 'Income', sgn: 1, isExp: false, isBel: false, kindOf: 'inc', soort: 'Inkomst' }],
    ['verwijderde categorie zonder type telt als uitgave', { category: 'Bestaat niet' }, { typ: 'Expense', sgn: -1, isExp: true, isBel: false, kindOf: 'exp', soort: 'Uitgave' }]
  ];
  for (const [naam, e, v] of gevallen) {
    test(naam, () => {
      const L = laad();
      assert.equal(L.typ(e), v.typ, 'typ');
      assert.equal(L.sgn(e), v.sgn, 'sgn');
      assert.equal(L.isExp(e), v.isExp, 'isExp');
      assert.equal(L.isBel(e), v.isBel, 'isBel');
      assert.equal(L.kindOf(e), v.kindOf, 'kindOf');
      assert.equal(L.soort(e), v.soort, 'soort');
    });
  }

  test('beleggingscategorie is standaard "Beleggen" en volgt de instelling', () => {
    const L = laad('2024-03-10', { settings: {} });
    assert.equal(L.inv(), 'Beleggen');
    L.D.settings.investCat = 'Aandelen';
    L.D.categories.push({ name: 'Aandelen', type: 'General', color: '#000000' });
    assert.equal(L.isBel({ category: 'Aandelen', type: 'Expense' }), true);
    assert.equal(L.isBel({ category: 'Beleggen', type: 'Expense' }), false);
  });

  test('kind: enkel een spaarcategorie is "Saving", al de rest "General"', () => {
    const L = laad();
    assert.equal(L.kind({ type: 'Saving' }), 'Saving');
    for (const t of ['General', 'Income', 'Expense']) assert.equal(L.kind({ type: t }), 'General');
  });

  test('forType: gewone categorieën eerst, dan spaar; gearchiveerde enkel als ze al gekozen zijn', () => {
    const L = laad();
    assert.deepEqual(plat(L.forType('Expense').map(c => c.name)), ['Eten', 'Huishouden', 'Loon', 'Rente', 'Beleggen', 'Sparen']);
    assert.ok(L.forType('Expense', 'Oud').some(c => c.name === 'Oud'));
  });

  test('vc: kleurklasse volgt het soort', () => {
    const L = laad();
    assert.equal(L.vc({ category: 'Loon', type: 'Income' }), 'pos');
    assert.equal(L.vc({ category: 'Sparen', type: 'Expense' }), 'sav');
    assert.equal(L.vc({ category: 'Eten', type: 'Expense' }), 'neg');
  });
});

describe('totalen', () => {
  const lijst = [
    post({ category: 'Loon', type: 'Income', amount: 2500 }),
    post({ category: 'Eten', amount: 54 }),
    post({ category: 'Beleggen', amount: 200 }),
    post({ category: 'Sparen', type: 'Saving', amount: 150 }),
    post({ category: 'Eten', type: 'Saving', amount: 20 }),
    post({ category: 'Eten', amount: 310 }),
    post({ category: 'Beleggen', type: 'Income', amount: 40 })
  ];

  test('elke transactie komt in precies één vak terecht', () => {
    const L = laad();
    assert.deepEqual(plat(L.totals(lijst)), { inc: 2540, exp: 364, bel: 200, sav: 170 });
  });

  test('de vier vakken samen zijn altijd gelijk aan alle bedragen samen', () => {
    const L = laad();
    const t = L.totals(lijst);
    assert.equal(t.inc + t.exp + t.bel + t.sav, lijst.reduce((s, e) => s + e.amount, 0));
  });

  test('sums: telt bedragen op per categorie', () => {
    const L = laad();
    assert.deepEqual(plat(L.sums(lijst)), { Loon: 2500, Eten: 384, Beleggen: 240, Sparen: 150 });
  });

  test('bedragen met cent blijven op 2 decimalen kloppen', () => {
    const L = laad();
    assert.equal(L.totals([post({ amount: 0.1 }), post({ amount: 0.2 })]).exp, 0.3);
  });
});

/* ---------------------------------------------------------------------------------------------- */
describe('occN: de n-de herhaling van een reeks', () => {
  const L = laad();
  const o = (start, freq, n) => L.occN({ start, freq }, n);

  test('de eerste herhaling (n = 0) is de startdatum', () => {
    for (const f of ['weekly', 'monthly', 'yearly']) assert.equal(o('2024-05-17', f, 0), '2024-05-17');
  });
  test('wekelijks: telkens 7 dagen verder, ook over een maandgrens en in een schrikkeljaar', () => {
    assert.equal(o('2024-02-26', 'weekly', 1), '2024-03-04');
    assert.equal(o('2023-02-26', 'weekly', 1), '2023-03-05');
    assert.equal(o('2024-12-30', 'weekly', 1), '2025-01-06');
  });
  test('maandelijks vanaf de 31e: korte maanden schuiven mee, daarna terug naar de 31e (geen "drift")', () => {
    const rij = [0, 1, 2, 3, 4, 5, 6].map(n => o('2024-01-31', 'monthly', n));
    assert.deepEqual(plat(rij), ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30', '2024-05-31', '2024-06-30', '2024-07-31']);
  });
  test('maandelijks vanaf de 31e: februari in een gewoon jaar is de 28e', () => {
    assert.equal(o('2024-01-31', 'monthly', 13), '2025-02-28');
  });
  test('maandelijks vanaf de 29e en 30e', () => {
    assert.equal(o('2023-01-29', 'monthly', 1), '2023-02-28');
    assert.equal(o('2024-01-29', 'monthly', 1), '2024-02-29');
    assert.equal(o('2024-01-30', 'monthly', 1), '2024-02-29');
  });
  test('maandelijks over de jaargrens', () => {
    assert.equal(o('2024-11-15', 'monthly', 2), '2025-01-15');
    assert.equal(o('2024-12-31', 'monthly', 1), '2025-01-31');
    assert.equal(o('2024-01-15', 'monthly', 24), '2026-01-15');
  });
  test('jaarlijks op 29 februari: 28 februari in gewone jaren, 29 februari in schrikkeljaren', () => {
    assert.equal(o('2024-02-29', 'yearly', 1), '2025-02-28');
    assert.equal(o('2024-02-29', 'yearly', 3), '2027-02-28');
    assert.equal(o('2024-02-29', 'yearly', 4), '2028-02-29');
  });
  test('jaarlijks op een gewone datum', () => {
    assert.equal(o('2023-07-04', 'yearly', 2), '2025-07-04');
  });
});

describe('prevDay, eomStr en datumhulpjes', () => {
  test('prevDay over maand-, jaar- en schrikkelgrens', () => {
    const L = laad();
    assert.equal(L.prevDay('2024-03-01'), '2024-02-29');
    assert.equal(L.prevDay('2023-03-01'), '2023-02-28');
    assert.equal(L.prevDay('2025-01-01'), '2024-12-31');
  });
  test('eomStr: laatste dag van de huidige maand', () => {
    assert.equal(laad('2024-02-10').eomStr(), '2024-02-29');
    assert.equal(laad('2023-02-10').eomStr(), '2023-02-28');
    assert.equal(laad('2024-12-31').eomStr(), '2024-12-31');
    assert.equal(laad('2024-04-01').eomStr(), '2024-04-30');
  });
  test('todayStr en key volgen de lokale datum', () => {
    const L = laad('2024-01-05');
    assert.equal(L.todayStr(), '2024-01-05');
    assert.equal(L.key(new Date(2024, 0, 5)), '2024-01');
  });
});

describe('genLocal: herhalende transacties aanmaken', () => {
  test('maandelijks vanaf de 31e geeft telkens de laatste dag van korte maanden, tot en met het einde van deze maand', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks({ start: '2024-01-31' }));
    L.genLocal();
    assert.deepEqual(datums(L), ['2024-01-31', '2024-02-29', '2024-03-31']);
  });
  test('over een langere periode geen datumverschuiving', () => {
    const L = laad('2024-06-10');
    L.D.series.push(reeks({ start: '2024-01-31' }));
    L.genLocal();
    assert.deepEqual(datums(L), ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30', '2024-05-31', '2024-06-30']);
  });
  test('jaarlijks op 29 februari', () => {
    const L = laad('2024-06-01');
    L.D.series.push(reeks({ start: '2020-02-29', freq: 'yearly' }));
    L.genLocal();
    assert.deepEqual(datums(L), ['2020-02-29', '2021-02-28', '2022-02-28', '2023-02-28', '2024-02-29']);
  });
  test('wekelijks', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks({ start: '2024-02-26', freq: 'weekly' }));
    L.genLocal();
    assert.deepEqual(datums(L), ['2024-02-26', '2024-03-04', '2024-03-11', '2024-03-18', '2024-03-25']);
  });
  test('stopt bij de einddatum van de reeks', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks({ start: '2024-01-31', end: '2024-02-29' }));
    L.genLocal();
    assert.deepEqual(datums(L), ['2024-01-31', '2024-02-29']);
  });
  test('slaat overgeslagen herhalingen over', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks({ start: '2024-01-31', skip: '2024-02-29' }));
    L.genLocal();
    assert.deepEqual(datums(L), ['2024-01-31', '2024-03-31']);
  });
  test('twee keer uitvoeren maakt geen dubbels', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks());
    L.genLocal(); L.genLocal();
    assert.equal(L.D.entries.length, 3);
  });
  test('een herhaling die je zelf van datum veranderde, wordt niet opnieuw aangemaakt', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks());
    L.D.entries.push(post({ id: 's1_2024-02-15', seriesId: 's1', occ: '2024-02-15', date: '2024-02-20', category: 'Huishouden' }));
    L.genLocal();
    assert.equal(L.D.entries.filter(e => e.occ === '2024-02-15').length, 1);
    assert.equal(L.D.entries.find(e => e.occ === '2024-02-15').date, '2024-02-20');
  });
  test('de aangemaakte transacties erven titel, categorie, bedrag en type van de reeks', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks({ amount: 13.99, type: 'Expense' }));
    L.genLocal();
    const e = L.D.entries[0];
    assert.deepEqual(plat({ id: e.id, title: e.title, category: e.category, amount: e.amount, type: e.type, seriesId: e.seriesId, occ: e.occ }),
      { id: 's1_2024-01-15', title: 'Netflix', category: 'Huishouden', amount: 13.99, type: 'Expense', seriesId: 's1', occ: '2024-01-15' });
  });
});

/* ---------------------------------------------------------------------------------------------- */
describe('lSaveEntry: transactie opslaan', () => {
  const nieuw = o => ({ id: null, title: 'Colruyt', category: 'Eten', type: 'Expense', amount: 25, date: '2024-03-04', repeat: 'none', sid: 'sNieuw', newId: 'nNieuw', created: 1, ...o });

  test('nieuwe losse transactie', () => {
    const L = laad();
    L.lSaveEntry(nieuw(), 'one');
    assert.equal(L.D.entries.length, 1);
    assert.equal(L.D.series.length, 0);
    assert.deepEqual(plat(L.D.entries[0]), { id: 'nNieuw', date: '2024-03-04', title: 'Colruyt', category: 'Eten', amount: 25, type: 'Expense', seriesId: '', occ: '', created: 1 });
  });
  test('nieuwe herhalende transactie maakt een reeks en de herhalingen tot en met deze maand', () => {
    const L = laad('2024-03-10');
    L.lSaveEntry(nieuw({ date: '2024-01-15', repeat: 'monthly' }), 'one');
    assert.equal(L.D.series.length, 1);
    assert.equal(L.D.series[0].freq, 'monthly');
    assert.deepEqual(datums(L), ['2024-01-15', '2024-02-15', '2024-03-15']);
  });
  test('onbekende categorie geeft een foutmelding en verandert niets', () => {
    const L = laad();
    assert.throws(() => L.lSaveEntry(nieuw({ category: 'Bestaat niet' }), 'one'), /Categorie niet gevonden/);
    assert.equal(L.D.entries.length, 0);
  });
  test('onbekende transactie bewerken geeft een foutmelding', () => {
    const L = laad();
    assert.throws(() => L.lSaveEntry(nieuw({ id: 'bestaatNiet' }), 'one'), /Transactie niet gevonden/);
  });
  test('een losse transactie herhalend maken geeft geen dubbele eerste keer', () => {
    const L = laad('2024-03-10');
    L.D.entries.push(post({ id: 'e1', date: '2024-01-15', category: 'Huishouden', amount: 10 }));
    L.lSaveEntry(nieuw({ id: 'e1', category: 'Huishouden', date: '2024-01-15', repeat: 'monthly', sid: 's9' }), 'one');
    assert.deepEqual(datums(L), ['2024-01-15', '2024-02-15', '2024-03-15']);
    assert.equal(L.D.entries.find(e => e.id === 'e1').seriesId, 's9');
  });
  test('"alleen deze" wijzigt één herhaling en laat de reeks ongemoeid', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks());
    L.genLocal();
    L.lSaveEntry(nieuw({ id: 's1_2024-02-15', title: 'Netflix extra', category: 'Huishouden', amount: 99, date: '2024-02-15', repeat: 'monthly' }), 'one');
    const bew = L.D.entries.find(e => e.id === 's1_2024-02-15');
    assert.equal(bew.amount, 99);
    assert.equal(bew.seriesId, 's1');
    assert.equal(bew.occ, '2024-02-15');
    assert.equal(L.D.series[0].amount, 10);
    assert.equal(L.D.entries.find(e => e.id === 's1_2024-03-15').amount, 10);
    assert.equal(L.D.entries.length, 3);
  });
  test('"deze en alle toekomstige" sluit de oude reeks af en start een nieuwe', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks());
    L.genLocal();
    L.lSaveEntry(nieuw({ id: 's1_2024-02-15', title: 'Netflix duurder', category: 'Huishouden', amount: 12, date: '2024-02-15', repeat: 'monthly', sid: 'sNieuw' }), 'future');
    assert.equal(L.D.series.find(s => s.id === 's1').end, '2024-02-14');
    assert.equal(L.D.series.find(s => s.id === 'sNieuw').start, '2024-02-15');
    assert.deepEqual(plat(L.D.entries.map(e => [e.id, e.amount])), [['s1_2024-01-15', 10], ['sNieuw_2024-02-15', 12], ['sNieuw_2024-03-15', 12]]);
  });
  test('"deze en alle toekomstige" zonder herhaling maakt er een losse transactie van en stopt de reeks', () => {
    const L = laad('2024-03-10');
    L.D.series.push(reeks());
    L.genLocal();
    L.lSaveEntry(nieuw({ id: 's1_2024-02-15', category: 'Huishouden', amount: 10, date: '2024-02-15', repeat: 'none' }), 'future');
    assert.equal(L.D.series[0].end, '2024-02-14');
    assert.deepEqual(plat(L.D.entries.map(e => e.id)), ['s1_2024-01-15', 's1_2024-02-15']);
    assert.equal(L.D.entries.find(e => e.id === 's1_2024-02-15').seriesId, '');
  });
});

describe('lDeleteEntry: transactie verwijderen', () => {
  const metReeks = () => { const L = laad('2024-03-10'); L.D.series.push(reeks()); L.genLocal(); return L; };

  test('losse transactie', () => {
    const L = laad();
    L.D.entries.push(post({ id: 'a' }), post({ id: 'b' }));
    L.lDeleteEntry('a', 'one');
    assert.deepEqual(plat(L.D.entries.map(e => e.id)), ['b']);
  });
  test('onbekend id doet niets en geeft geen fout', () => {
    const L = laad();
    L.D.entries.push(post({ id: 'a' }));
    L.lDeleteEntry('bestaatNiet', 'one');
    assert.equal(L.D.entries.length, 1);
  });
  test('"alleen deze" van een reeks: komt niet terug na genLocal', () => {
    const L = metReeks();
    L.lDeleteEntry('s1_2024-02-15', 'one');
    L.genLocal();
    assert.deepEqual(datums(L), ['2024-01-15', '2024-03-15']);
    assert.equal(L.D.series[0].skip, '2024-02-15');
  });
  test('meerdere keren "alleen deze" bewaart alle overgeslagen datums', () => {
    const L = metReeks();
    L.lDeleteEntry('s1_2024-01-15', 'one');
    L.lDeleteEntry('s1_2024-02-15', 'one');
    assert.equal(L.D.series[0].skip, '2024-01-15,2024-02-15');
    L.genLocal();
    assert.deepEqual(datums(L), ['2024-03-15']);
  });
  test('"deze en alle toekomstige": einddatum wordt de dag ervoor en latere herhalingen verdwijnen', () => {
    const L = metReeks();
    L.lDeleteEntry('s1_2024-02-15', 'future');
    L.genLocal();
    assert.equal(L.D.series[0].end, '2024-02-14');
    assert.deepEqual(datums(L), ['2024-01-15']);
  });
});

/* ---------------------------------------------------------------------------------------------- */
describe('categorieën beheren', () => {
  test('nieuwe categorie: gewoon type, kleur in kleine letters, naam zonder spaties', () => {
    const L = laad();
    L.lSaveCategory({ oldName: null, name: '  Kleding ', color: '#ABCDEF' });
    assert.deepEqual(plat(L.D.categories.at(-1)), { name: 'Kleding', type: 'General', color: '#abcdef' });
  });
  test('nieuwe categorie met een bestaande naam wordt niet dubbel toegevoegd', () => {
    const L = laad();
    const n = L.D.categories.length;
    L.lSaveCategory({ oldName: null, name: 'Eten', color: '#000000' });
    assert.equal(L.D.categories.length, n);
  });
  test('lege naam geeft een foutmelding', () => {
    assert.throws(() => laad().lSaveCategory({ oldName: null, name: '   ', color: '#000000' }), /Geef een naam op/);
  });
  test('ongeldige kleur wordt grijs', () => {
    const L = laad();
    L.lSaveCategory({ oldName: null, name: 'Kleding', color: 'rood' });
    assert.equal(L.D.categories.at(-1).color, '#757575');
  });
  test('hernoemen past ook alle transacties en reeksen aan', () => {
    const L = laad();
    L.D.entries.push(post({ id: 'a', category: 'Eten' }), post({ id: 'b', category: 'Loon' }));
    L.D.series.push(reeks({ category: 'Eten' }));
    L.lSaveCategory({ oldName: 'Eten', name: 'Voeding', color: '#12b5ff' });
    assert.equal(L.D.entries[0].category, 'Voeding');
    assert.equal(L.D.entries[1].category, 'Loon');
    assert.equal(L.D.series[0].category, 'Voeding');
  });
  test('hernoemen behoudt het type en de archiefstatus', () => {
    const L = laad();
    L.lSaveCategory({ oldName: 'Sparen', name: 'Spaarpot', color: '#ffe000' });
    assert.equal(L.D.categories.find(c => c.name === 'Spaarpot').type, 'Saving');
    L.lSaveCategory({ oldName: 'Oud', name: 'Ouder', color: '#888888' });
    assert.equal(L.D.categories.find(c => c.name === 'Ouder').archived, 'ja');
  });
  test('de beleggingscategorie hernoemen: beleggingen blijven beleggingen', () => {
    const L = laad();
    L.D.entries.push(post({ category: 'Beleggen', amount: 200 }));
    L.lSaveCategory({ oldName: 'Beleggen', name: 'Aandelen', color: '#ff8a00' });
    assert.equal(L.inv(), 'Aandelen');
    assert.equal(L.isBel(L.D.entries[0]), true);
    assert.equal(L.totals(L.D.entries).bel, 200);
  });
  test('een andere categorie hernoemen verandert de beleggingsinstelling niet', () => {
    const L = laad();
    L.lSaveCategory({ oldName: 'Eten', name: 'Voeding', color: '#12b5ff' });
    assert.equal(L.inv(), 'Beleggen');
  });
  test('onbekende categorie hernoemen geeft een foutmelding', () => {
    assert.throws(() => laad().lSaveCategory({ oldName: 'Bestaat niet', name: 'X', color: '#000000' }), /Categorie niet gevonden/);
  });
  test('archiveren en terugzetten', () => {
    const L = laad();
    L.lArchiveCategory('Eten', true);
    assert.equal(L.D.categories.find(c => c.name === 'Eten').archived, 'ja');
    L.lArchiveCategory('Eten', false);
    assert.equal(L.D.categories.find(c => c.name === 'Eten').archived, '');
  });
  test('de beleggingscategorie kan niet gearchiveerd of verwijderd worden', () => {
    const L = laad();
    assert.throws(() => L.lArchiveCategory('Beleggen', true), /beleggingscategorie/);
    assert.throws(() => L.lDeleteCategory('Beleggen', 'Eten'), /beleggingscategorie/);
  });
  test('verwijderen verplaatst de transacties en reeksen naar de gekozen categorie', () => {
    const L = laad();
    L.D.entries.push(post({ category: 'Huishouden' }));
    L.D.series.push(reeks({ category: 'Huishouden' }));
    L.lDeleteCategory('Huishouden', 'Eten');
    assert.equal(L.D.categories.some(c => c.name === 'Huishouden'), false);
    assert.equal(L.D.entries[0].category, 'Eten');
    assert.equal(L.D.series[0].category, 'Eten');
  });
  test('recatL en retypeL', () => {
    const L = laad();
    L.D.entries.push(post({ category: 'Eten' }));
    L.D.series.push(reeks({ category: 'Eten' }));
    L.retypeL('Eten', 'Income');
    assert.equal(L.D.entries[0].type, 'Income');
    assert.equal(L.D.series[0].type, 'Income');
    L.recatL('Eten', 'Loon');
    assert.equal(L.D.entries[0].category, 'Loon');
  });
});

describe('kleine hulpfuncties', () => {
  const L = laad();
  test('fmt: jjjj-mm-dd naar dd/mm/jjjj', () => assert.equal(L.fmt('2024-03-05'), '05/03/2024'));
  test('norm: zonder accenten en hoofdletters (voor zoeken)', () => assert.equal(L.norm('Café Électrique'), 'cafe electrique'));
  test('esc: maakt tekst veilig om in HTML te zetten', () => assert.equal(L.esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;'));
  test('parseAmt: komma en punt als decimaalteken, met € en spaties', () => {
    assert.equal(L.parseAmt('12,50'), 12.5);
    assert.equal(L.parseAmt('12.5'), 12.5);
    assert.equal(L.parseAmt('€ 12,50'), 12.5);
    assert.equal(L.parseAmt('1234,5'), 1234.5);
    assert.ok(Number.isNaN(L.parseAmt('')));
    assert.ok(Number.isNaN(L.parseAmt('abc')));
  });
  test('parseAmt: duizendtalscheiding en dubbelzinnige invoer', () => {
    assert.equal(L.parseAmt('1.234,56'), 1234.56);
    assert.equal(L.parseAmt('1,234.56'), 1234.56);
    assert.equal(L.parseAmt('1.234.567'), 1234567);
    assert.equal(L.parseAmt('1.234,5'), 1234.5);
    for (const slecht of ['1.234', '12abc', '1e9', '1,2,3', '1.234,567', '0.125', '1.23.4', '-5', '12,'])
      assert.ok(Number.isNaN(L.parseAmt(slecht)), slecht);
  });
  test('roundAmt, validAmt en validDate: zelfde grenzen als de server', () => {
    assert.equal(L.roundAmt(10.005 + 0.0001), 10.01);
    assert.ok(L.validAmt(0.01) && !L.validAmt(0) && !L.validAmt(1e9) && !L.validAmt(NaN));
    assert.ok(L.validDate('2024-02-29') && !L.validDate('2023-02-29') && !L.validDate('1989-12-31') && !L.validDate('2101-01-01') && !L.validDate('275760-01-01'));
  });
  test('lSaveEntry weigert wat de server zou weigeren (geen vastgelopen wachtrij)', () => {
    const L2 = laad();
    const e = (o) => Object.assign({ title: 'x', category: 'Eten', type: 'Expense', amount: 5, date: '2024-01-15', repeat: 'none', sid: 's1', newId: 'n1' }, o);
    assert.throws(() => L2.lSaveEntry(e({ date: '1025-01-15' }), 'one'), /Ongeldige datum/);
    assert.throws(() => L2.lSaveEntry(e({ date: '2101-01-01', repeat: 'monthly' }), 'one'), /Ongeldige datum/);
    assert.throws(() => L2.lSaveEntry(e({ amount: 1e9 }), 'one'), /bedrag/);
    assert.throws(() => L2.lSaveEntry(e({ type: 'Foute' }), 'one'), /soort/);
    assert.throws(() => L2.lSaveEntry(e({ newId: 'a b' }), 'one'), /id/);
    assert.throws(() => L2.lSaveCategory({ name: 'x'.repeat(31) }), /te lang/);
  });
});

describe('koppelen van een terugbetaling aan een uitgave', () => {
  const u = (id, bedrag, datum = '2024-03-01') => ({ id, date: datum, title: 'IKEA', category: 'Huishouden', amount: bedrag, type: 'Expense' });
  const i = (id, bedrag, link, datum = '2024-04-02') => ({ id, date: datum, title: 'IKEA', category: 'Loon', amount: bedrag, type: 'Income', link });

  test('een deel terugbetaald: de uitgave wordt lager, de inkomst verdwijnt uit de statistieken', () => {
    const L = laad('2024-04-10', { entries: [u('u1', 100), i('i1', 30, 'u1')] });
    assert.deepEqual(plat(L.eff(L.D.entries).map(e => [e.id, e.amount])), [['u1', 70]]);
  });
  test('meer terugbetaald dan de uitgave: het overschot blijft inkomst', () => {
    const L = laad('2024-04-10', { entries: [u('u1', 100), i('i1', 130, 'u1')] });
    assert.deepEqual(plat(L.eff(L.D.entries).map(e => [e.id, e.amount])), [['i1', 30]]);
  });
  test('twee terugbetalingen voor dezelfde uitgave tellen samen; zonder koppeling verandert niets', () => {
    const L = laad('2024-04-10', { entries: [u('u1', 100), i('i1', 30, 'u1'), i('i2', 20, 'u1', '2024-04-05'), i('i3', 5, '')] });
    assert.deepEqual(plat(L.eff(L.D.entries).map(e => [e.id, e.amount])), [['u1', 50], ['i3', 5]]);
  });
  test('koppeling naar een verwijderde uitgave wordt genegeerd; lLinkEntry controleert de soorten', () => {
    const L = laad('2024-04-10', { entries: [u('u1', 100), i('i1', 30, 'weg')] });
    assert.equal(L.eff(L.D.entries).length, 2);
    assert.throws(() => L.lLinkEntry('u1', 'i1'), /inkomst aan een uitgave/);
    L.lLinkEntry('i1', 'u1'); assert.equal(L.D.entries[1].link, 'u1');
    L.lLinkEntry('i1', ''); assert.equal(L.D.entries[1].link, undefined);
  });
  test('een transactie bewerken behoudt de koppeling', () => {
    const L = laad('2024-04-10', { entries: [u('u1', 100), i('i1', 30, 'u1')] });
    L.lSaveEntry({ id: 'i1', date: '2024-04-02', title: 'IKEA retour', category: 'Loon', amount: 30, type: 'Income', repeat: 'none' }, 'one');
    assert.equal(L.D.entries.find(e => e.id === 'i1').link, 'u1');
  });
});
