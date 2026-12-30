/* Schermtests voor het transactieformulier: toevoegen, splitsen, bewerken, verwijderen, en categorie voorstellen.
   Ze draaien de echte pagina in een browser (Playwright), met nagebootste gegevens en zonder internet.
   Playwright is geen vast onderdeel van het project: staat het niet geïnstalleerd, dan worden deze tests overgeslagen.
   Eenmalig installeren:  npm i -D playwright  en daarna  npx playwright install chromium
   Starten met:  npm test */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) { /* niet geïnstalleerd */ }
const SKIP = chromium ? false : 'Playwright is niet geïnstalleerd (npm i -D playwright)';

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
let server, port, browser;

const nu = new Date();
const maand = nu.getFullYear() + '-' + String(nu.getMonth() + 1).padStart(2, '0');
const gegevens = () => ({
  startBalance: 0, series: [], settings: { investCat: 'Beleggen' },
  categories: [
    { name: 'Boodschappen', type: 'General', color: '#12b5ff' },
    { name: 'Huishouden', type: 'General', color: '#ffc400' },
    { name: 'Auto', type: 'General', color: '#ff3b3b' },
    { name: 'Loon', type: 'General', color: '#4caf50' },
    { name: 'Maaltijdcheques', type: 'General', color: '#4d6bff' },
    { name: 'Supermarkt', type: 'General', color: '#12b5ff' }
  ],
  entries: [
    { id: 'e1', title: 'Tankstation', category: 'Auto', type: 'Expense', amount: 70, date: maand + '-02', created: 1 },
    { id: 'e2', title: 'Tankstation', category: 'Auto', type: 'Expense', amount: 65, date: maand + '-01', created: 2 }
  ]
});

before(async () => {
  if (SKIP) return;
  server = http.createServer((q, r) => {
    let f = path.join(ROOT, q.url.split('?')[0]); if (f.endsWith(path.sep)) f += 'index.html';
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  }).listen(0);
  port = server.address().port;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

/* opent de app ingelogd, met vaste gegevens en zonder verbinding met de server */
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(d => { localStorage.setItem('budget_session', 'x'); localStorage.setItem('budget_cache', JSON.stringify(d)); }, gegevens());
  await ctx.route('https://script.google.com/**', r => r.abort());
  const p = await ctx.newPage();
  const fouten = []; p.on('pageerror', e => fouten.push(e.message));
  await p.goto(`http://localhost:${port}/index.html`);
  await p.waitForSelector('.fab');
  await p.addStyleTag({ content: '#stale{display:none!important}' });   /* offline in de test: de melding 'kon niet verversen' zou knoppen bedekken */
  p.fouten = fouten; p.ctx = ctx;
  return p;
}
const items = p => p.locator('#v-entries .item');
const vorm = async p => { await p.click('.fab'); await p.waitForSelector('body.open'); };
const opslaan = async p => { await p.click('.sfoot .save'); await p.waitForFunction(() => !document.body.classList.contains('open')); };
const uitgaven = async p => p.evaluate(() => num(roundAmt(eff(D.entries.filter(e => e.date.startsWith(key(cur)))).filter(isExp).reduce((s, e) => s + e.amount, 0))));

test('toevoegen: de transactie staat meteen in de lijst en in de totalen', { skip: SKIP }, async () => {
  const p = await open();
  assert.equal(await items(p).count(), 2);
  await vorm(p);
  await p.fill('#amt', '12,50'); await p.fill('#title', 'Bakker');
  await opslaan(p);
  assert.equal(await items(p).count(), 3);
  assert.match(await p.textContent('#v-entries'), /Bakker/);
  assert.equal(await uitgaven(p), '147,50');
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('splitsen: beide delen staan meteen in de lijst en in de totalen', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p);
  await p.fill('#amt', '10'); await p.fill('#title', 'Grote ronde');
  await p.click('#splitbtn');
  await p.fill('#amt2', '5');
  await p.click('#catbtn2'); await p.click('#catlist2 button:has-text("Huishouden")');
  await opslaan(p);
  assert.equal(await items(p).count(), 4, 'twee bestaande + twee nieuwe delen');
  assert.equal(await uitgaven(p), '150,00');
  const tekst = await p.textContent('#v-entries');
  assert.match(tekst, /Huishouden/);
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('splitsen: een ongeldig tweede bedrag sluit het formulier niet', { skip: SKIP }, async () => {
  const p = await open();
  p.on('dialog', d => d.accept());
  await vorm(p);
  await p.fill('#amt', '10'); await p.click('#splitbtn'); await p.fill('#amt2', 'abc');
  await p.click('.sfoot .save');
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => document.body.classList.contains('open')), true);
  assert.equal(await items(p).count(), 2);
  await p.ctx.close();
});

test('bewerken: nieuw bedrag staat meteen in de lijst', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('#v-entries .item >> nth=0'); await p.click('[data-click=vEdit]');
  await p.waitForSelector('body.open');
  assert.equal(await p.inputValue('#amt'), '70');
  await p.fill('#amt', '80');
  await opslaan(p);
  assert.equal(await uitgaven(p), '145,00');
  assert.equal(await items(p).count(), 2);
  await p.ctx.close();
});

test('verwijderen: de transactie verdwijnt meteen', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('#v-entries .item >> nth=0'); await p.click('[data-click=vDel]');
  await p.click('#askB button.dng');
  await p.waitForFunction(() => document.querySelectorAll('#v-entries .item').length === 1);
  assert.equal(await uitgaven(p), '65,00');
  await p.ctx.close();
});

test('categorie voorstellen: bekende titel vult de categorie in, een eigen keuze blijft staan', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p);
  await p.fill('#title', 'tankstation');
  assert.equal((await p.textContent('#catbtn')).trim(), 'Auto');
  await p.click('#catbtn'); await p.click('#catlist button:has-text("Loon")');
  await p.fill('#title', 'Tankstation');
  assert.equal((await p.textContent('#catbtn')).trim(), 'Loon', 'eigen keuze wordt niet overschreven');
  await p.ctx.close();
});

test('categorie voorstellen: bij bewerken verandert de categorie nooit vanzelf', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('#v-entries .item >> nth=0'); await p.click('[data-click=vEdit]');
  await p.waitForSelector('body.open');
  await p.click('#catbtn'); await p.click('#catlist button:has-text("Huishouden")');
  await p.fill('#title', 'Tankstation');
  assert.equal((await p.textContent('#catbtn')).trim(), 'Huishouden');
  await p.ctx.close();
});

test('categorie opslaan: vinkje, scherm sluit en de nieuwe naam staat in de lijst', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('#b-settings'); await p.waitForSelector('#v-settings .citem');
  await p.click('#v-settings .citem >> nth=0'); await p.waitForSelector('body.cedit');
  await p.fill('#cname', 'Eten');
  await p.click('#csheet .save');
  await p.waitForFunction(() => !document.body.classList.contains('cedit'));
  assert.match(await p.textContent('#v-settings'), /Eten/);
  await p.waitForFunction(() => !document.getElementById('csheet').classList.contains('saved'));   /* het vinkje verdwijnt kort ná het sluiten */
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('herhaling: de rij is verborgen tot je op Herhalen tikt', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p);
  assert.equal(await p.locator('#reprow').isVisible(), false);
  await p.click('#repbtn');
  assert.equal(await p.locator('#reprow').isVisible(), true);
  assert.equal(await p.locator('#repbtn').isVisible(), false);
  await p.selectOption('#rep', 'monthly');
  await p.fill('#amt', '9'); await p.fill('#title', 'Abonnement');
  await opslaan(p);
  assert.match(await p.textContent('#v-entries'), /Abonnement/);
  await p.ctx.close();
});

test('herhaling: een datum in de toekomst toont de rij en vraagt om een herhaling', { skip: SKIP }, async () => {
  const p = await open();
  let melding = '';
  p.on('dialog', d => { melding = d.message(); d.accept(); });
  await vorm(p);
  await p.fill('#amt', '5');
  const morgen = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  await p.fill('#date', morgen);
  await p.click('.sfoot .save');
  await p.waitForTimeout(300);
  assert.match(melding, /herhaling/i);
  assert.equal(await p.locator('#reprow').isVisible(), true);
  await p.ctx.close();
});

test('zoeken: filters zitten achter een knop en de knop toont dat er een filter aanstaat', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('.hsearch'); await p.waitForSelector('#v-search:not(.hide)');
  assert.equal(await p.locator('#sf').isVisible(), false);
  assert.equal((await p.textContent('#fbtn')).trim(), 'Filters');
  await p.click('#fbtn');
  assert.equal(await p.locator('#sf').isVisible(), true);
  await p.click('#schips button:has-text("Loon")');
  assert.equal((await p.textContent('#fbtn')).trim(), 'Filters actief');
  assert.match(await p.textContent('#sres'), /Niets gevonden/);
  await p.click('#fbox .link');
  assert.equal((await p.textContent('#fbtn')).trim(), 'Filters');
  await p.ctx.close();
});

test('instellingen: één back-upknop vraagt PDF of Excel', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('#b-settings'); await p.waitForSelector('#bkbtn');
  assert.equal(await p.locator('#v-settings .dlbtn').count(), 2, 'back-up en uitloggen');
  await p.click('#bkbtn');
  await p.waitForSelector('body.asking');
  const knoppen = await p.locator('#askB button').allTextContents();
  assert.deepEqual(knoppen.map(x => x.trim()), ['PDF', 'Excel', 'Annuleer']);
  await p.ctx.close();
});

test('uitloggen: vraagt altijd eerst om bevestiging; annuleren houdt je ingelogd', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('#b-settings'); await p.waitForSelector('#v-settings .dlbtn');
  await p.click('#v-settings .dlbtn >> nth=1');   /* Uitloggen */
  await p.waitForSelector('body.asking');
  assert.match(await p.textContent('#askT'), /zeker/);
  assert.deepEqual((await p.locator('#askB button').allTextContents()).map(x => x.trim()), ['Ja, uitloggen', 'Annuleer']);
  await p.click('#askB button:has-text("Annuleer")');
  await p.waitForFunction(() => !document.body.classList.contains('asking'));
  assert.equal(await p.evaluate(() => localStorage.getItem('budget_session')), 'x', 'sessie is er nog');
  await p.ctx.close();
});

test('uitloggen: met wachtende wijzigingen komt er een waarschuwing', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p); await p.fill('#amt', '3'); await opslaan(p);
  await p.click('#b-settings'); await p.waitForSelector('#v-settings .dlbtn');
  await p.click('#v-settings .dlbtn >> nth=1');
  await p.waitForSelector('body.asking');
  assert.match(await p.textContent('#askT'), /niet-gesynchroniseerde/);
  await p.ctx.close();
});

test('splitsen: maaltijdcheques krijgt supermarkt als tweede deel, en omgekeerd', { skip: SKIP }, async () => {
  const p = await open();
  const tweede = async () => (await p.textContent('#catbtn2')).trim();
  const kies = async naam => { await p.click('#catbtn'); await p.click(`#catlist button:text-is("${naam}")`); };
  await vorm(p);
  await kies('Maaltijdcheques');
  await p.click('#splitbtn');
  assert.equal(await tweede(), 'Supermarkt');
  await kies('Supermarkt');                       /* eerste categorie wijzigen: het voorstel volgt */
  assert.equal(await tweede(), 'Maaltijdcheques');
  await p.click('#catbtn2'); await p.click('#catlist2 button:text-is("Auto")');   /* eigen keuze blijft staan */
  await kies('Maaltijdcheques');
  assert.equal(await tweede(), 'Auto');
  await p.ctx.close();
});

test('splitsen: zonder partnercategorie blijft het gewone voorstel', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p);
  await p.click('#catbtn'); await p.click('#catlist button:text-is("Auto")');
  await p.click('#splitbtn');
  assert.notEqual((await p.textContent('#catbtn2')).trim(), 'Auto');
  await p.ctx.close();
});

const focus = p => p.evaluate(() => document.activeElement.id);

test('toetsenbord: tikken elders in het formulier houdt de focus in het tekstveld', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p); await p.waitForFunction(() => document.activeElement.id === 'amt');   /* het formulier zet zelf de focus op het bedrag */
  await p.fill('#title', 'Tank');
  await p.click('#t-Income'); await p.click('#t-Expense');
  assert.equal(await focus(p), 'title');
  assert.equal(await p.locator('#sug-title').isVisible(), false, 'suggesties sluiten bij een tik elders');
  await p.click('#catbtn'); await p.click('#catlist button:text-is("Auto")');
  assert.equal(await p.evaluate(() => document.activeElement.tagName === 'INPUT'), false, 'categorie kiezen sluit het toetsenbord');
  await p.click('#title'); await p.click('#repbtn');
  assert.equal(await focus(p), 'title');
  await p.click('#splitbtn');
  await p.waitForFunction(() => document.activeElement.id === 'amt2');
  await p.click('#splitbox .link');
  assert.equal(await focus(p), 'amt', 'splitsen annuleren: focus naar het bedrag');
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('toetsenbord: Enter gaat van bedrag naar omschrijving en sluit niets; opslaan haalt de focus weg', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p); await p.waitForFunction(() => document.activeElement.id === 'amt');   /* het formulier zet zelf de focus op het bedrag */
  await p.fill('#amt', '4'); await p.press('#amt', 'Enter');
  assert.equal(await focus(p), 'title');
  await p.keyboard.type('Koffie'); await p.keyboard.press('Enter');
  assert.equal(await focus(p), 'title');
  await opslaan(p);
  assert.equal(await focus(p), '');
  assert.equal(await items(p).count(), 3);
  await p.ctx.close();
});

test('formulier: hangt bovenaan en de knoppen staan in het formulier zelf', { skip: SKIP }, async () => {
  const p = await open();
  await vorm(p);
  await p.waitForFunction(() => Math.round(document.getElementById('sheet').getBoundingClientRect().top) === 0);
  assert.equal(await p.locator('.sbody .sfoot .save').count(), 1);
  await p.ctx.close();
});

test('kleur: de app is altijd paars en een oude themakeuze wordt gewist', { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(() => localStorage.setItem('budget_theme', '#ff0000'));
  await p.reload(); await p.waitForSelector('.tabs');
  assert.equal(await p.evaluate(() => localStorage.getItem('budget_theme')), null);
  assert.equal(await p.evaluate(() => document.documentElement.style.getPropertyValue('--acc')), '');
  await p.click('#b-settings'); await p.waitForSelector('#v-settings .card');
  assert.equal(await p.locator('.themes').count(), 0);
  assert.equal(await p.locator('#v-settings', { hasText: 'Kleur van de app' }).count(), 0);
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('transacties: woorden in een titel worden nooit gesplitst, ook niet bij lange woorden', { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(m => {
    ['Maaltijdcheques Colruyt aanvulling extra lange titel', 'Verzekeringspremie', 'Aanvullende verzekeringspremie januari', 'Tandartsonderzoek'].forEach((t, i) =>
      D.entries.push({ id: 'w' + i, title: t, category: 'Maaltijdcheques', type: 'Expense', amount: 1234.56 + i, date: m + '-03', created: 10 + i }));
    render();
  }, maand);
  await p.waitForTimeout(300);   /* de lettergrootte wordt na het tekenen aangepast */
  const gesplitst = await p.evaluate(() => {
    const out = [];
    document.querySelectorAll('.item .t b').forEach(b => {
      const tn = b.firstChild; if (!tn || tn.nodeType !== 3) return;
      const txt = tn.textContent; const re = /\S+/g; let m;
      while ((m = re.exec(txt))) {
        const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
        const tops = new Set([...r.getClientRects()].map(x => Math.round(x.top)));
        if (tops.size > 1 || b.scrollWidth > b.clientWidth + 1) out.push(m[0]);
      }
    });
    return out;
  });
  assert.deepEqual(gesplitst, []);
  await p.ctx.close();
});

test('categorieën: uitgaven en per categorie staan in één kaart', { skip: SKIP }, async () => {
  const p = await open();
  await p.click('#b-cats'); await p.waitForSelector('#v-cats .card');
  assert.equal(await p.locator('#v-cats .crow').count(), 0, 'standaard ingeklapt');
  await p.click('#v-cats h3[data-a="exp"]');
  assert.equal(await p.locator('#v-cats h3', { hasText: 'Per categorie' }).count(), 0);
  assert.equal(await p.locator('#v-cats h3', { hasText: 'Uitgaven' }).count(), 1);
  const kaart = p.locator('#v-cats .card', { has: p.locator('h3', { hasText: 'Uitgaven' }) });
  assert.equal(await kaart.locator('.ring').count(), 0);
  /* maar één categorie: het totaal zou hetzelfde bedrag herhalen en blijft dus onzichtbaar */
  assert.equal(await kaart.locator('h3 span').isVisible(), false);
  assert.equal(await kaart.locator('.crow').count(), 1);
  assert.match(await kaart.locator('.crow .pc').innerText(), /^100%$/);
  assert.equal(await kaart.locator('.leg').count(), 0);
  /* met een tweede categorie verschilt het totaal wel van de regels eronder */
  await p.evaluate(m => { D.entries.push({ id: 't2', title: 'brood', category: 'Boodschappen', type: 'Expense', amount: 5, date: m + '-03', created: 9 }); render(); }, maand);
  assert.equal(await kaart.locator('h3 span').isVisible(), true);
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('doorklikken op een categorie: transacties staan van groot naar klein', { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(m => {
    [[5, 'klein'], [120, 'groot'], [40, 'middel']].forEach(([a, t], i) =>
      D.entries.push({ id: 'd' + i, title: t, category: 'Auto', type: 'Expense', amount: a, date: m + '-0' + (i + 3), created: 20 + i }));
    render();
  }, maand);
  await p.click('#b-cats'); await p.click('#v-cats h3[data-a="exp"]'); await p.waitForSelector('#v-cats .crow[data-cat]');
  await p.click('#v-cats .crow[data-cat="Auto"]'); await p.waitForSelector('#v-drill .item');
  const titels = await p.locator('#v-drill .item .t b').allInnerTexts();
  assert.deepEqual(titels.map(t => t.trim()), ['Groot', 'Tankstation', 'Tankstation', 'Middel', 'Klein']);
  await p.selectOption('#v-drill select.sorteer', 'klein');
  assert.equal((await p.locator('#v-drill .item .t b').first().innerText()).trim(), 'Klein');
  await p.selectOption('#v-drill select.sorteer', 'oud');
  const oud = (await p.locator('#v-drill .item .t b').allInnerTexts()).map(t => t.trim());
  await p.selectOption('#v-drill select.sorteer', 'nieuw');
  assert.deepEqual((await p.locator('#v-drill .item .t b').allInnerTexts()).map(t => t.trim()), oud.slice().reverse());
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('koppelen: een uitgave die niet bij de voorstellen staat vind je met zoeken', { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(m => {
    D.entries.push({ id: 'inc1', title: 'Terugbetaling', category: 'Loon', type: 'Income', amount: 25, date: m + '-10', created: 50 });
    D.entries.push({ id: 'oud1', title: 'Zeldzame aankoop', category: 'Huishouden', type: 'Expense', amount: 99.5, date: '2023-03-05', created: 1 });
    for (let i = 0; i < 10; i++) D.entries.push({ id: 'n' + i, title: 'Terugbetaling winkel ' + i, category: 'Auto', type: 'Expense', amount: 10 + i, date: m + '-0' + (i % 9 + 1), created: 60 + i });
    render(); viewEntry('inc1');
  }, maand);
  await p.click('[data-click="vLink"]'); await p.waitForSelector('#askB .askq');
  assert.equal(await p.locator('#askB button', { hasText: 'Zeldzame' }).count(), 0, 'staat niet bij de voorstellen');
  assert.equal(await p.locator('#askB > div:not(.askpg) button').count(), 8, 'acht voorstellen per pagina');
  await p.click('#askB .askpg button[aria-label="Volgende uitgaven"]');
  assert.match(await p.locator('#askB .askpg span').innerText(), /^9–13 van 13$/);
  assert.equal(await p.locator('#askB button', { hasText: 'Zeldzame' }).count(), 1, 'de oude uitgave staat op de laatste pagina');
  await p.click('#askB .askpg button[aria-label="Vorige uitgaven"]');
  await p.fill('#askB .askq', 'zeldzame');
  await p.locator('#askB button', { hasText: 'Zeldzame aankoop' }).click();
  await p.waitForFunction(() => (D.entries.find(e => e.id === 'inc1') || {}).link === 'oud1');
  await p.click('[data-click="vLink"]').catch(() => {});
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('jaar: doorklikken op een categorie toont het hele jaar', { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(m => { D.entries.push({ id: 'j1', title: 'vroeger', category: 'Auto', type: 'Expense', amount: 7, date: m.slice(0, 4) + '-01-02', created: 1 }); render(); }, maand);
  await p.click('#b-report');
  assert.equal(await p.locator('#v-report .crow').count(), 0);
  await p.click('#v-report .texp'); await p.click('#v-report .crow[data-cat="Auto"]'); await p.waitForSelector('#v-drill .item');
  assert.equal((await p.locator('#v-drill .item .t b').allInnerTexts())[0].trim(), 'Vroeger', 'oudste bovenaan');
  assert.match(await p.locator('#stitle').innerText(), new RegExp('Auto · ' + maand.slice(0, 4)));
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('volgorde kiezen in Transacties en bij zoeken', { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(m => { [[3, 'mini'], [9000, 'maxi']].forEach(([a, t], i) => D.entries.push({ id: 's' + i, title: t, category: 'Auto', type: 'Expense', amount: a, date: m + '-0' + (i + 3), created: 70 + i })); render(); }, maand);
  const eerste = async v => (await p.locator(v + ' .item .t b').first().innerText()).trim();
  await p.selectOption('#v-entries select.sorteer', 'klein');
  assert.equal(await eerste('#v-entries'), 'Mini');
  await p.selectOption('#v-entries select.sorteer', 'groot');
  assert.equal(await eerste('#v-entries'), 'Maxi');
  await p.evaluate(() => toggleSearch());
  await p.selectOption('#sres select.sorteer', 'klein');
  assert.equal(await eerste('#sres'), 'Mini');
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});

test('jaar: regel onder een maand toont de details van die maand', { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(m => { D.entries.push({ id: 'r1', title: 'andere maand', category: 'Auto', type: 'Expense', amount: 7, date: m.slice(0, 4) + (m.slice(5) === '01' ? '-02-02' : '-01-02'), created: 1 }); render(); }, maand);
  await p.click('#b-report');
  await p.click(`#v-report .bars [data-a="${Number(maand.slice(5)) - 1}"]`);
  await p.click('#v-report .mrij[data-a="exp"]'); await p.click('#v-report .jveld .crow[data-cat="Auto"]'); await p.waitForSelector('#v-drill .item');
  assert.ok((await p.locator('#v-drill .item .t b').allInnerTexts()).every(t => t.trim() !== 'Andere maand'));
  assert.deepEqual(p.fouten, []);
  await p.ctx.close();
});
