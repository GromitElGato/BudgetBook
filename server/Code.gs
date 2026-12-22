// Budget-app: koppel dit script aan een Google Sheet (Extensies > Apps Script)
// VERSIE MET: aanmaaktijd per transactie (kolom 'created' in Entries; nieuwste bovenaan per dag)
//             + snelheidsfixes (cache per tabblad, rijen in blokken verwijderen, langere wachttijd)
//             + beveiliging (oplopende blokkade, mail bij blokkade, herhaald hashen)
const CATS = [
  ['Cadeaus','Expense','#5d4037'],['Huishouden','Expense','#ffc107'],['Vrije tijd','Expense','#ec407a'],
  ['Eten','Expense','#29b6f6'],['Maaltijdcheques','Expense','#3f51b5'],['Vakanties','Expense','#9c27b0'],
  ['Vaste kosten','Expense','#757575'],['Beleggen','Expense','#f57c00'],['Sparen','Saving','#2eb82e'],
  ['Rente','Income','#006400'],['Loon','Income','#e53935']
];
const E_H = ['id','date','title','category','amount','seriesId','occ','type','created','link'];   // created = moment van aanmaken (ms sinds 1970): bepaalt de volgorde binnen een dag in de app
const R_H = ['id','title','category','amount','start','freq','end','skip','type'];
// type per transactie: Expense | Income | Saving. Een categorie is 'gewoon' (uitgave én inkomst) of 'Saving'.
const kind_ = t => t === 'Saving' ? 'Saving' : 'General';
const DATE_KEYS = ['date','occ','start','end'];

/* ===== API + beveiliging (voor GitHub Pages) =====
   Elk verzoek moet een geldige sessiesleutel hebben. Die krijg je alleen na het invoeren van de toegangscode.
   Alleen een versleutelde vorm van de code staat in Script Properties. Niets hiervan staat op GitHub. */
const SESSION_DAYS = 14;
const HASH_ITER_NEW = 600;   // aantal keer hashen bij een NIEUWE code (setupSecurity). Meet eerst met meetHash(); één hash mag ~1 s duren.
const prop_ = k => PropertiesService.getScriptProperties().getProperty(k);
const out_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const has_ = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const same_ = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };   // vergelijking in constante tijd
const DATE_RE_ = /^\d{4}-\d{2}-\d{2}$/, ID_RE_ = /^[A-Za-z0-9_-]{1,80}$/;
function validDate_(s) {
  if (!DATE_RE_.test(String(s))) return false;
  const [y, m, d] = String(s).split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1990 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
const API_ = { getAll: getAll, syncOps: syncOps, getBackup: getBackup };   // enige functies die de app mag aanroepen

function doGet() { return out_({ ok: true, service: 'budget-api' }); }   // testpagina, geeft nooit gegevens

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (req.action === 'login') return out_(login_(req.code));
    if (!checkToken_(req.token)) return out_({ ok: false, code: 'auth', error: 'Sessie verlopen: log opnieuw in.' });
    const f = has_(API_, req.action) ? API_[req.action] : null;
    if (!f) return out_({ ok: false, code: 'error', error: 'Onbekende actie' });
    return out_({ ok: true, data: f.apply(null, req.args || []) });
  } catch (err) { return out_({ ok: false, code: 'error', error: String((err && err.message) || err) }); }
}

function sign_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, prop_('SECRET'))); }
/* hash van de toegangscode, n keer herhaald. n = 1 is de oude werkwijze, dus een bestaande code blijft werken tot je setupSecurity() opnieuw uitvoert. */
function hashN_(code, n) {
  let h = prop_('SALT') + '|' + code;
  for (let i = 0; i < n; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  return h;
}
function hash_(code) { return hashN_(code, Number(prop_('HASH_ITER')) || 1); }
function makeToken_() {
  const p = Utilities.base64EncodeWebSafe(JSON.stringify({ x: Date.now() + SESSION_DAYS * 864e5 }));
  return p + '.' + sign_(p);
}
function checkToken_(t) {
  if (!t || !prop_('SECRET')) return false;
  const parts = String(t).split('.');
  if (parts.length !== 2 || !same_(sign_(parts[0]), parts[1])) return false;
  const p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  return p.x > Date.now();
}
/* inloggen met toegangscode; na 5 foute pogingen een blokkade die telkens langer wordt (1, 2, 4, 8, max. 15 minuten) */
function login_(code) {
  const p = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  const wait0 = Number(p.getProperty('LOCK_UNTIL') || 0);   // tijdens een blokkade geen lock nemen: zo kan een stroom pogingen de rest van de app niet ophouden
  if (Date.now() < wait0) return { ok: false, code: 'forbidden', error: 'Te veel foute pogingen. Probeer het over ' + Math.ceil((wait0 - Date.now()) / 60000) + ' minuten opnieuw.' };
  lock.waitLock(10000);
  try {
    const until = Number(p.getProperty('LOCK_UNTIL') || 0);
    if (Date.now() < until) return { ok: false, code: 'forbidden', error: 'Te veel foute pogingen. Probeer het over ' + Math.ceil((until - Date.now()) / 60000) + ' minuten opnieuw.' };
    if (!p.getProperty('PASS_HASH')) return { ok: false, code: 'error', error: 'De beveiliging is nog niet ingesteld in Apps Script (setupSecurity).' };
    // een code langer dan 200 tekens kan nooit juist zijn: die wordt niet gehasht (bespaart rekentijd), maar telt wel als foute poging
    if (code && String(code).length <= 200 && same_(hash_(String(code)), p.getProperty('PASS_HASH'))) { p.setProperty('FAILS', '0'); p.setProperty('STRIKES', '0'); return { ok: true, token: makeToken_() }; }
    const f = Number(p.getProperty('FAILS') || 0) + 1;
    if (f >= 5) {
      const strikes = Math.min(Number(p.getProperty('STRIKES') || 0) + 1, 5), min = Math.min(Math.pow(2, strikes - 1), 15);
      p.setProperty('FAILS', '0'); p.setProperty('STRIKES', String(strikes)); p.setProperty('LOCK_UNTIL', String(Date.now() + min * 60000));
      notify_('Budget-app: ' + min + ' min geblokkeerd na foute pogingen', 'Iemand heeft 5 keer een foute toegangscode ingevoerd (' + new Date() + '). Was jij dat niet, dan probeert iemand in te loggen. Nieuwe logins zijn nu ' + min + ' minuten geblokkeerd; apparaten die al ingelogd zijn blijven werken.');
    } else p.setProperty('FAILS', String(f));
    return { ok: false, code: 'forbidden', error: 'Onjuiste toegangscode.' };
  } finally { lock.releaseLock(); }
}
/* mail naar de eigenaar van het script; mislukt dit (bv. geen toestemming), dan gaat het inloggen gewoon door */
function notify_(subject, body) { try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), subject, body); } catch (err) { } }
/* EENMALIG uitvoeren om toestemming voor het versturen van mail te geven (en te testen of de mail aankomt) */
function testMail() { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Budget-app: testmail', 'Dit is een testmail. Meldingen bij een blokkade komen op dit adres.'); }
/* meet hoe lang het hashen duurt, om HASH_ITER_NEW te kiezen (alleen uitvoeren vanuit de editor) */
function meetHash() {
  if (!prop_('SALT')) throw new Error('Voer eerst setupSecurity() uit.');
  const t = Date.now(); hashN_('test', 100); const per = (Date.now() - t) / 100;
  Logger.log('Eén hash-stap duurt ' + per.toFixed(1) + ' ms. Met ' + HASH_ITER_NEW + ' herhalingen: ' + (per * HASH_ITER_NEW / 1000).toFixed(1) + ' s per login. Kies HASH_ITER_NEW zodat dit ongeveer 1 s is.');
}

/* EENMALIG uitvoeren.
   1) Zet in Projectinstellingen > Scripteigenschappen de eigenschap NIEUWE_CODE (minstens 12 tekens).
   2) Voer setupSecurity() uit. De leesbare code wordt daarna meteen gewist; alleen een versleutelde vorm blijft over.
   Opnieuw uitvoeren = nieuwe code en iedereen opnieuw uitloggen. */
function setupSecurity() {
  const p = PropertiesService.getScriptProperties();
  const TOEGANGSCODE = p.getProperty('NIEUWE_CODE') || '';
  if (TOEGANGSCODE.length < 12) throw new Error('Zet eerst de eigenschap NIEUWE_CODE (minstens 12 tekens) in de projectinstellingen.');
  p.setProperty('SALT', Utilities.getUuid());
  p.setProperty('HASH_ITER', String(HASH_ITER_NEW));
  p.setProperty('PASS_HASH', hash_(TOEGANGSCODE));
  p.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
  p.setProperty('FAILS', '0'); p.setProperty('STRIKES', '0'); p.setProperty('LOCK_UNTIL', '0');
  p.deleteProperty('NIEUWE_CODE');   // de leesbare code wordt meteen gewist
  Logger.log('Toegangscode ingesteld (' + HASH_ITER_NEW + ' herhalingen).');
}
/* Noodknop: heft een blokkade na foute pogingen meteen op (bv. als iemand anders je buitengesloten heeft) */
function resetLockout() { const p = PropertiesService.getScriptProperties(); p.setProperty('FAILS', '0'); p.setProperty('STRIKES', '0'); p.setProperty('LOCK_UNTIL', '0'); }
/* Noodknop (bv. verloren telefoon): alle ingelogde apparaten moeten opnieuw inloggen */
function revokeAllSessions() { PropertiesService.getScriptProperties().setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()); }

/* ---------- hulpfuncties ---------- */
const sheet_ = n => SpreadsheetApp.getActive().getSheetByName(n);
let TZ_ = null;   // tijdzone één keer ophalen (anders een trage Google-aanroep per datumcel)
const tz_ = () => TZ_ || (TZ_ = SpreadsheetApp.getActive().getSpreadsheetTimeZone());
const today_ = () => Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
const eom_ = () => { const [y, m] = today_().split('-').map(Number); return iso_(new Date(Date.UTC(y, m, 0))); }; // laatste dag van de huidige maand
const iso_ = t => t.toISOString().slice(0, 10);
const ds_ = v => v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(v || '').slice(0, 10);
function prev_(s) { const [y, m, d] = s.split('-').map(Number); return iso_(new Date(Date.UTC(y, m - 1, d - 1))); }
function locked_(f) { const l = LockService.getScriptLock(); l.waitLock(60000); try { clearRC_(); ensureSchema_(); return f(); } finally { l.releaseLock(); } }

/* voegt de kolom 'type' toe aan Entries en Recurring (bestaande rijen krijgen het type van hun categorie); gebeurt automatisch, eenmalig */
/* de controle hieronder hoeft maar één keer: daarna wordt onthouden dat alles klopt (setup() wist die markering weer) */
const SCHEMA_V = '4';   // verhoog dit getal als er een kolom bijkomt: de controle loopt dan eenmalig opnieuw (v2 = kolom 'created', v3 = kolom 'archived' bij Categories)
function ensureSchema_() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('SCHEMA_OK') === SCHEMA_V) return;
  ensureSchemaRun_();
  p.setProperty('SCHEMA_OK', SCHEMA_V);
}
function ensureSchemaRun_() {
  [['Entries', E_H], ['Recurring', R_H]].forEach(([n, h]) => {   // zorg dat het tabblad genoeg kolommen heeft
    const sh = sheet_(n), need = h.length;
    if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
  });
  const eSh = sheet_('Entries'), cc = E_H.indexOf('created') + 1;   // kolom 'created' (bestaande rijen blijven leeg = ouder dan alles met een tijd)
  if (eSh.getRange(1, cc).getValue() !== 'created') { eSh.getRange(1, cc).setValue('created'); eSh.getRange(1, cc, eSh.getMaxRows(), 1).setNumberFormat('0'); }
  const lc = E_H.indexOf('link') + 1;   // kolom 'link' (v4): id van de uitgave waaraan een inkomst (terugbetaling) gekoppeld is
  if (eSh.getRange(1, lc).getValue() !== 'link') eSh.getRange(1, lc).setValue('link');
  const cSh = sheet_('Categories');   // kolom 'archived' (D) bij Categories: 'ja' = gearchiveerd
  if (cSh.getMaxColumns() < 4) cSh.insertColumnsAfter(cSh.getMaxColumns(), 4 - cSh.getMaxColumns());
  if (cSh.getRange(1, 4).getValue() !== 'archived') cSh.getRange(1, 4).setValue('archived');
  const todo = [['Entries', E_H], ['Recurring', R_H]].filter(([n, h]) => sheet_(n).getRange(1, h.indexOf('type') + 1).getValue() !== 'type');
  if (!todo.length) return;
  const cats = Object.fromEntries(read_('Categories').map(c => [c.name, c.type]));
  todo.forEach(([n, h]) => {
    const sh = sheet_(n), col = h.indexOf('type') + 1, last = sh.getLastRow();
    sh.getRange(1, col).setValue('type');
    if (last < 2) return;
    const c = sh.getRange(2, h.indexOf('category') + 1, last - 1, 1).getValues();
    sh.getRange(2, col, last - 1, 1).setValues(c.map(r => [r[0] === '' ? '' : (['Saving', 'Income'].indexOf(cats[r[0]]) >= 0 ? cats[r[0]] : 'Expense')]));
  });
}

/* per aanvraag onthouden welke tabbladen al gelezen zijn (voorkomt dubbel inlezen van ~6000 rijen).
   Elke schrijfactie wist alleen het tabblad dat ze wijzigt; clearRC_() zonder naam wist alles. */
let RC_ = {}, IDS_ = {};   // RC_ = gelezen rijen per tabblad, IDS_ = kolom met id's (om een rij snel terug te vinden)
function clearRC_(n) { if (n) { delete RC_[n]; delete IDS_[n]; } else { RC_ = {}; IDS_ = {}; } }
function read_(name) {
  if (!RC_[name]) RC_[name] = readRaw_(name);
  return RC_[name].map(o => Object.assign({}, o));
}
function readRaw_(name) {
  const v = sheet_(name).getDataRange().getValues(), h = v.shift();
  return v.filter(r => r[0] !== '').map(r => {
    const o = Object.fromEntries(h.map((k, i) => [k, r[i]]));
    DATE_KEYS.forEach(k => { if (k in o) o[k] = ds_(o[k]); });
    if ('skip' in o) o.skip = String(o.skip || '');
    return o;
  });
}
function save_(name, obj) { // update op id, of voeg toe; de cache wordt bijgewerkt (niet gewist), zodat 200 wijzigingen niet 200 keer alles opnieuw inlezen
  const sh = sheet_(name), h = name === 'Entries' ? E_H : R_H, row = h.map(k => obj[k] ?? '');
  const ids = IDS_[name] || (IDS_[name] = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().flat()), i = ids.indexOf(obj.id);
  if (i > 0) sh.getRange(i + 1, 1, 1, h.length).setValues([row]); else { sh.appendRow(row); ids.push(obj.id); }
  if (RC_[name]) {
    const o = Object.fromEntries(h.map((k, j) => [k, row[j]]));
    if ('skip' in o) o.skip = String(o.skip || '');
    const k = RC_[name].findIndex(x => x.id === obj.id);
    if (k >= 0) RC_[name][k] = o; else RC_[name].push(o);
  }
}
/* verwijdert alle rijen die aan pred voldoen; aaneengesloten rijen gaan in één keer weg (veel sneller dan rij voor rij) */
function del_(name, pred) {
  const sh = sheet_(name), kill = new Set(read_(name).filter(pred).map(r => r.id));
  if (!kill.size) return;
  const col = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().flat();
  let i = col.length - 1;
  while (i > 0) {
    if (kill.has(col[i])) { let j = i; while (j > 1 && kill.has(col[j - 1])) j--; sh.deleteRows(j + 1, i - j + 1); i = j - 1; }
    else i--;
  }
  clearRC_(name);
}

/* naam van de beleggingscategorie (staat in Settings, standaard 'Beleggen'; blijft gekoppeld bij hernoemen) */
function invest_() { const r = read_('Settings').find(x => x.key === 'investCat'); return (r && r.value) || 'Beleggen'; }
function setSetting_(k, v) {
  const sh = sheet_('Settings'), keys = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().flat(), i = keys.indexOf(k);
  // tekst wordt als tekst opgeslagen: een waarde die met '=' begint mag nooit een formule worden
  if (i > 0) { const c = sh.getRange(i + 1, 2); if (typeof v === 'string') c.setNumberFormat('@'); c.setValue(v); }
  else { if (typeof v === 'string') sh.getRange(sh.getLastRow() + 1, 2).setNumberFormat('@'); sh.appendRow([k, v]); }
  clearRC_('Settings');
}
/* zet de categorie van alle transacties en herhalingen om naar een andere naam */
function recat_(from, to) {
  [['Entries', 4], ['Recurring', 3]].forEach(([n, col]) => {
    const s = sheet_(n), last = s.getLastRow(); if (last < 2) return;
    const rg = s.getRange(2, col, last - 1, 1);
    rg.setValues(rg.getValues().map(r => [r[0] === from ? to : r[0]]));
  });
  clearRC_('Entries'); clearRC_('Recurring');
}

/* zet het type van alle transacties en herhalingen in een categorie */
function retype_(category, type) {
  [['Entries', 4, E_H.indexOf('type') + 1], ['Recurring', 3, R_H.indexOf('type') + 1]].forEach(([n, cc, tc]) => {
    const s = sheet_(n), last = s.getLastRow(); if (last < 2) return;
    const c = s.getRange(2, cc, last - 1, 1).getValues(), rg = s.getRange(2, tc, last - 1, 1), t = rg.getValues();
    rg.setValues(t.map((x, i) => [c[i][0] === category ? type : x[0]]));
  });
  clearRC_('Entries'); clearRC_('Recurring');
}

/* n-de voorkomen van een herhaling (dag wordt afgekapt: 31 -> laatste dag van de maand) */
function occ_(s, n) {
  const [y, m, d] = s.start.split('-').map(Number);
  if (s.freq === 'weekly') return iso_(new Date(Date.UTC(y, m - 1, d + 7 * n)));
  const t = m - 1 + (s.freq === 'yearly' ? 12 * n : n), yy = y + Math.floor(t / 12), mm = ((t % 12) + 12) % 12;
  const dim = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return yy + '-' + String(mm + 1).padStart(2, '0') + '-' + String(Math.min(d, dim)).padStart(2, '0');
}

/* maakt ontbrekende transacties aan voor alle herhalingen tot en met het einde van de huidige maand */
function generate_() {
  const td = eom_(), ser = read_('Recurring');
  const have = new Set(read_('Entries').filter(e => e.seriesId).map(e => e.seriesId + '|' + e.occ));
  const rows = [];
  ser.forEach(s => {
    const skip = new Set(s.skip ? s.skip.split(',') : []), last = s.end && s.end < td ? s.end : td;
    for (let n = 0; n < 5000; n++) {
      const o = occ_(s, n); if (o > last) break;
      if (!have.has(s.id + '|' + o) && !skip.has(o))
        rows.push([s.id + '_' + o, o, s.title, s.category, Number(s.amount), s.id, o, s.type]);
    }
  });
  if (rows.length) { const sh = sheet_('Entries'); sh.getRange(sh.getLastRow() + 1, 1, rows.length, 8).setValues(rows); clearRC_('Entries'); }
}

function snapshot_() {
  const st = Object.fromEntries(read_('Settings').map(r => [r.key, r.value]));
  const ct = Object.fromEntries(read_('Categories').map(c => [c.name, c.type]));
  return {
    entries: read_('Entries').map(e => ({ ...e, amount: Number(e.amount), type: e.type || (ct[e.category] === 'Saving' ? 'Saving' : ct[e.category] === 'Income' ? 'Income' : 'Expense') })),
    series: read_('Recurring').map(s => ({ id: s.id, title: s.title, category: s.category, amount: Number(s.amount), start: s.start, freq: s.freq, end: s.end, skip: s.skip, type: s.type || 'Expense' })),
    categories: read_('Categories'),
    startBalance: Number(st.startBalance) || 0,
    settings: st
  };
}

/* ---------- API voor de webapp ---------- */
function getAll() { return locked_(() => { generate_(); return snapshot_(); }); }

/* De app werkt lokaal en stuurt alle wijzigingen pas door als je op de sync-knop drukt (in porties van 10).
   ops = [{fn, args}, ...] in de volgorde waarin ze gemaakt zijn; alles gebeurt in één keer.
   Schrijfacties op Entries/Recurring/Settings wissen zelf hun cache; Categories wordt na elke bewerking gewist. */
/* Een wijziging die mislukt blokkeert de rest niet meer: ze komt met haar volgnummer terug in `failed`
   ([{i, fn, error}], i = plaats in deze portie), en de app beslist wat ermee gebeurt. Alle bewerkingen zijn herhaalbaar (idempotent). */
function syncOps(ops, last) {   // last === false: tussenportie, de app hoeft dan nog geen gegevens terug (sneller)
  return locked_(() => {
    const list = Array.isArray(ops) ? ops : [], failed = [];
    list.forEach((o, i) => {
      try {
        const f = o && has_(OPS_, o.fn) ? OPS_[o.fn] : null;
        if (!f) throw new Error('Onbekende bewerking');
        f.apply(null, Array.isArray(o.args) ? o.args : []);
      } catch (err) { failed.push({ i: i, fn: String((o && o.fn) || ''), error: String((err && err.message) || err) }); }
      clearRC_('Categories'); clearRC_('Settings');
    });
    generate_();
    return last === false ? { partial: true, failed: failed } : Object.assign(snapshot_(), { failed: failed });
  });
}

// e: {id?, date, title, category, amount, repeat: none|weekly|monthly|yearly, sid?, newId?}; scope: one|future
// sid en newId komen van de app zelf, zodat de app en de sheet dezelfde id's gebruiken
function saveEntry_(e, scope) {
  const rep = e.repeat || 'none';
  if (['none', 'weekly', 'monthly', 'yearly'].indexOf(rep) < 0) throw new Error('Ongeldige herhaling');
  if (!validDate_(e.date)) throw new Error('Ongeldige datum');
  [e.id, e.sid, e.newId].forEach(x => { if (x && !ID_RE_.test(String(x))) throw new Error('Ongeldig id'); });
  const t0 = String(e.title || '').trim().slice(0, 200);
  e = Object.assign({}, e, { title: t0.charAt(0).toUpperCase() + t0.slice(1), repeat: rep });
  const amount0 = Number(e.amount), freq = rep === 'none' ? '' : rep;
  const amount = Math.round(amount0 * 100) / 100;   // altijd op centen afgerond
  if (!(amount >= 0.01 && amount < 1e9)) throw new Error('Het bedrag moet groter zijn dan 0 en kleiner dan 1.000.000.000');
  const created = Number(e.created) > 1e12 && Number(e.created) < 4e12 ? Math.floor(Number(e.created)) : Date.now();   // tijdstip waarop de transactie in de app is aangemaakt
  const type = e.type;
  if (['Expense', 'Income', 'Saving'].indexOf(type) < 0) throw new Error('Kies een soort: uitgave, inkomst of sparen');
  const cat = read_('Categories').find(c => c.name === e.category);
  if (!cat) throw new Error('Categorie niet gevonden');
  const newSeries = start => { const id = e.sid || Utilities.getUuid();
    save_('Recurring', { id, title: e.title, category: e.category, amount, start, freq, end: '', skip: '', type }); return id; };
  if (!e.id) {
    if (freq) newSeries(e.date);
    else save_('Entries', { id: e.newId || Utilities.getUuid(), date: e.date, title: e.title, category: e.category, amount, type, created });
  } else {
    const old = read_('Entries').find(x => x.id === e.id);
    if (!old) throw new Error('Transactie niet gevonden');
    const base = { id: old.id, date: e.date, title: e.title, category: e.category, amount, seriesId: old.seriesId, occ: old.occ, type, created: old.created, link: old.link || '' };   // bewerken behoudt de oorspronkelijke aanmaaktijd
    if (!old.seriesId) {                       // gewone transactie (evt. nu herhalend maken)
      if (freq) { base.seriesId = newSeries(e.date); base.occ = e.date; }
      save_('Entries', base);
    } else if (scope === 'one') {              // enkel deze
      save_('Entries', base);
    } else {                                   // deze + alle toekomstige: reeks splitsen
      const s = read_('Recurring').find(x => x.id === old.seriesId);
      s.end = prev_(old.occ); save_('Recurring', s);
      del_('Entries', x => x.seriesId === s.id && x.occ > old.occ);
      if (!freq) { base.seriesId = ''; base.occ = ''; save_('Entries', base); }
      else { del_('Entries', x => x.id === old.id); newSeries(e.date); }
    }
  }
  generate_();
}
function linkEntry_(id, link) {   // koppel een inkomst aan een uitgave (link = id), of maak los (link = '')
  link = String(link || '');
  [id, link].forEach(x => { if (x && !ID_RE_.test(String(x))) throw new Error('Ongeldig id'); });
  const all = read_('Entries'), e = all.find(x => x.id === id);
  if (!e) throw new Error('Transactie niet gevonden');
  if (link && !all.some(x => x.id === link)) throw new Error('Die uitgave bestaat niet meer');
  e.link = link; save_('Entries', e);
}
function saveEntry(e, scope) { return locked_(() => { saveEntry_(e, scope); return snapshot_(); }); }

// c: {oldName?, name, type: General|Saving, color}. Hernoemen past ook alle transacties en herhalingen aan.
function saveCategory_(c) {
  const name = String(c.name || '').trim(), color = /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color.toLowerCase() : '#757575';
  if (!name) throw new Error('Geef een naam op');
  if (name.length > 30) throw new Error('De naam is te lang (maximaal 30 tekens)');
  const sh = sheet_('Categories'), v = sh.getDataRange().getValues();
  const has = n => v.some((r, i) => i > 0 && String(r[0]) === n);
  if (!c.oldName && has(name)) return;                     // al aangemaakt (herhaalde synchronisatie)
  if (c.oldName && !has(c.oldName) && has(name)) return;   // al hernoemd (herhaalde synchronisatie)
  if (v.some((r, i) => i > 0 && r[0] !== c.oldName && String(r[0]).toLowerCase() === name.toLowerCase())) throw new Error('Deze categorie bestaat al');
  if (!c.oldName) {
    sh.appendRow([name, 'General', color]);
  } else {
    const i = v.findIndex((r, k) => k > 0 && r[0] === c.oldName);
    if (i < 0) throw new Error('Categorie niet gevonden');
    const isInv = c.oldName === invest_();
    const type = v[i][1];                              // het type van een bestaande categorie blijft ongewijzigd
    sh.getRange(i + 1, 1, 1, 3).setValues([[name, type, color]]);
    if (name !== c.oldName) {
      recat_(c.oldName, name);
      if (isInv) setSetting_('investCat', name);
    }
  }
}
function saveCategory(c) { return locked_(() => { saveCategory_(c); clearRC_('Categories'); return snapshot_(); }); }

// verwijdert een categorie; wordt ze nog gebruikt, dan gaan de transacties en herhalingen naar moveTo (zelfde soort categorie)
function deleteCategory_(name, moveTo) {
  if (name === invest_()) throw new Error('De beleggingscategorie kan niet verwijderd worden');
  const sh = sheet_('Categories'), v = sh.getDataRange().getValues();
  const i = v.findIndex((r, k) => k > 0 && r[0] === name);
  if (i < 0) return;                                        // bestaat niet meer (herhaalde synchronisatie)
  const used = read_('Entries').some(e => e.category === name) || read_('Recurring').some(s => s.category === name);
  if (used) {
    const t = v.find((r, k) => k > 0 && r[0] === moveTo);
    if (!t || moveTo === name) throw new Error('Kies een categorie om de transacties naartoe te verplaatsen');
    recat_(name, moveTo);
  }
  sh.deleteRow(i + 1);
}
function deleteCategory(name, moveTo) { return locked_(() => { deleteCategory_(name, moveTo); clearRC_('Categories'); return snapshot_(); }); }

// zet de volgorde van de categorieën van één soort ('General' of 'Saving'; names = alle namen in de nieuwe volgorde)
function reorderCategories_(type, names) {
  const sh = sheet_('Categories'), v = sh.getDataRange().getValues(), pos = [], rows = {};
  v.forEach((r, i) => { if (i > 0 && kind_(r[1]) === type && !r[3]) { pos.push(i); rows[r[0]] = r.slice(0, 4); } });   // gearchiveerde categorieën doen niet mee
  if (!Array.isArray(names) || names.length !== pos.length || new Set(names).size !== names.length || names.some(n => !rows[n]))
    throw new Error('De volgorde kon niet worden opgeslagen, probeer opnieuw');
  pos.forEach((p, k) => sh.getRange(p + 1, 1, 1, 4).setValues([rows[names[k]]]));
}
function reorderCategories(type, names) { return locked_(() => { reorderCategories_(type, names); clearRC_('Categories'); return snapshot_(); }); }

// archiveren: de categorie verdwijnt uit de keuzelijst, maar alle transacties en overzichten blijven kloppen (kolom D = 'ja')
function archiveCategory_(name, flag) {
  if (flag && name === invest_()) throw new Error('De beleggingscategorie kan niet gearchiveerd worden');
  const sh = sheet_('Categories'), v = sh.getDataRange().getValues(), i = v.findIndex((r, k) => k > 0 && r[0] === name);
  if (i < 0) return;
  sh.getRange(i + 1, 4).setValue(flag ? 'ja' : '');
}
function deleteEntry_(id, scope) {
  const old = read_('Entries').find(x => x.id === id);
  if (old && old.seriesId) {
    const s = read_('Recurring').find(x => x.id === old.seriesId);
    if (scope === 'future') { s.end = prev_(old.occ); save_('Recurring', s); del_('Entries', x => x.seriesId === s.id && x.occ >= old.occ); }
    else { s.skip = (s.skip ? s.skip + ',' : '') + old.occ; save_('Recurring', s); del_('Entries', x => x.id === id); }
  } else if (old) del_('Entries', x => x.id === id);
}
function deleteEntry(id, scope) { return locked_(() => { deleteEntry_(id, scope); return snapshot_(); }); }

const OPS_ = { saveEntry: saveEntry_, linkEntry: linkEntry_, deleteEntry: deleteEntry_, saveCategory: saveCategory_, deleteCategory: deleteCategory_, archiveCategory: archiveCategory_, reorderCategories: reorderCategories_ };

// ruwe inhoud van alle tabbladen, voor de back-up
function getBackup() {
  const out = {};
  ['Entries', 'Recurring', 'Categories', 'Settings'].forEach(n => {
    out[n] = sheet_(n).getDataRange().getValues().map(r => r.map(v => v instanceof Date ? ds_(v) : v));
  });
  return out;
}

/* ---------- automatische back-up naar Google Drive ----------
   backupInschakelen() zet een wekelijkse trigger (zondag rond 03:00). backupNu() kun je ook zelf uitvoeren.
   Elke back-up is een nieuwe Sheet met een kopie van alle tabbladen (zonder dit script) in de Drive-map "Budget Book back-ups"; de nieuwste BACKUP_KEEP blijven bewaard.
   De toegangscode staat in Script Properties en wordt niet mee gekopieerd. Mislukt een back-up, dan krijg je een mail. */
const BACKUP_KEEP = 12;
const BACKUP_FOLDER = 'Budget Book back-ups';
// Het map-ID staat NIET in de code, maar in Scripteigenschappen (BACKUP_FOLDER_ID): het stuk achter /folders/ in de Drive-link. Niet ingesteld = map met de naam hierboven, die automatisch wordt aangemaakt.
const backupFolderId_ = () => (prop_('BACKUP_FOLDER_ID') || '').trim();
const BACKUP_PREFIX = 'Budget Book back-up ';
function backupNu() {
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    SpreadsheetApp.flush();
    const ss = SpreadsheetApp.getActive();
    const fid = backupFolderId_();
    const it = fid ? null : DriveApp.getFoldersByName(BACKUP_FOLDER);
    const folder = fid ? DriveApp.getFolderById(fid) : (it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER));
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH-mm');
    kopieerZonderScript_(ss, BACKUP_PREFIX + stamp, folder);
    const all = [], fi = folder.getFiles();
    while (fi.hasNext()) { const f = fi.next(); if (f.getName().indexOf(BACKUP_PREFIX) === 0) all.push(f); }
    all.sort((a, b) => b.getDateCreated() - a.getDateCreated());
    all.slice(BACKUP_KEEP).forEach(f => f.setTrashed(true));
    Logger.log('Back-up gemaakt: ' + BACKUP_PREFIX + stamp + ' (' + Math.min(all.length, BACKUP_KEEP) + ' bewaard)');
  } catch (err) {
    notify_('Budget-app: back-up mislukt', String(err && err.message || err));
    throw err;
  } finally { lock.releaseLock(); }
}
// Niet makeCopy() gebruiken: dat kopieert ook het script dat aan de Sheet vastzit.
function kopieerZonderScript_(ss, naam, folder) {
  const kopie = SpreadsheetApp.create(naam), file = DriveApp.getFileById(kopie.getId());
  try {
    // zelfde tijdzone en landinstelling, anders kunnen datums en getallen verschuiven
    kopie.setSpreadsheetTimeZone(ss.getSpreadsheetTimeZone());
    kopie.setSpreadsheetLocale(ss.getSpreadsheetLocale());
    const leeg = kopie.getSheets()[0];
    leeg.setName('_leeg');   // voorkomt een botsing met de naam van een gekopieerd tabblad
    ss.getSheets().forEach(sh => sh.copyTo(kopie).setName(sh.getName()));
    kopie.deleteSheet(leeg);
    file.moveTo(folder);
  } catch (err) {
    file.setTrashed(true);   // geen halve back-up laten staan
    throw err;
  }
}
function backupInschakelen() {
  backupUitschakelen();
  ScriptApp.newTrigger('backupNu').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
  backupNu();   // meteen een eerste back-up, zodat je de map en de rechten kunt controleren
}
function backupUitschakelen() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'backupNu').forEach(t => ScriptApp.deleteTrigger(t));
}

/* ---------- eenmalig uitvoeren (ook na een update; migreert de vorige versie) ---------- */
function setup() {
  PropertiesService.getScriptProperties().deleteProperty('SCHEMA_OK');
  const ss = SpreadsheetApp.getActive();
  const old = ss.getSheetByName('Entries');
  let migrate = null;
  if (old && old.getRange(1, 3).getValue() === 'category') {
    migrate = old.getDataRange().getValues().slice(1).filter(r => r[0] !== '')
      .map(r => [r[0], ds_(r[1]), r[4] || r[2], r[2], Number(r[3]), '', '']);
    old.clear();
  }
  const mk = (n, h, rows) => { let sh = ss.getSheetByName(n);
    if (!sh) { sh = ss.insertSheet(n); }
    if (sh.getLastRow() === 0) { sh.appendRow(h); sh.setFrozenRows(1); if (rows) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows); }
    return sh; };
  const E = mk('Entries', E_H), R = mk('Recurring', R_H);
  mk('Categories', ['name','type','color','archived'], CATS);
  const SET = mk('Settings', ['key','value'], [['startBalance', 0]]);
  const keys = SET.getRange(1, 1, SET.getLastRow(), 1).getValues().flat();
  ['startSparen', 'startBeleggen'].forEach(k => { if (keys.indexOf(k) < 0) SET.appendRow([k, 0]); });
  // Sparen = type Saving, Beleggen = gewone uitgave
  const CS = ss.getSheetByName('Categories'), cv = CS.getDataRange().getValues();
  cv.forEach((r, i) => { if (i > 0 && r[0] === 'Sparen' && r[1] === 'Expense') CS.getRange(i + 1, 2).setValue('Saving');
    if (i > 0 && r[0] === invest_() && r[1] === 'Saving') CS.getRange(i + 1, 2).setValue('Expense'); });
  ['B:B','C:D','G:G'].forEach(a => E.getRange(a).setNumberFormat('@'));
  E.getRange('I:I').setNumberFormat('0');   // C:D = titel en categorie als tekst: een '=' aan het begin wordt nooit een formule
  ['B:C','E:E','G:H'].forEach(a => R.getRange(a).setNumberFormat('@'));
  ss.getSheetByName('Categories').getRange('A:A').setNumberFormat('@');
  if (migrate && migrate.length) E.getRange(2, 1, migrate.length, 7).setValues(migrate);
}

/* ---------- meting: hoe lang duurt elk onderdeel? (alleen uitvoeren vanuit de editor, niet nodig voor de app) ---------- */
function meet() {
  const t0 = Date.now(), L = (n, t) => Logger.log(n + ': ' + ((Date.now() - t) / 1000).toFixed(1) + ' s');
  let t = Date.now(); ensureSchema_(); L('ensureSchema_', t);
  t = Date.now(); const raw = sheet_('Entries').getDataRange().getValues(); L('ruwe getValues Entries (' + raw.length + ' rijen)', t);
  t = Date.now(); const e = read_('Entries'); L('read_ Entries (' + e.length + ' rijen)', t);
  t = Date.now(); const r = read_('Recurring'); L('read_ Recurring (' + r.length + ' rijen)', t);
  t = Date.now(); generate_(); L('generate_', t);
  t = Date.now(); snapshot_(); L('snapshot_', t);
  Logger.log('TOTAAL: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  Logger.log('Type van een datumcel in Entries: ' + Object.prototype.toString.call(raw[1][1]));
}
/* EENMALIG uitvoeren vanuit de Apps Script-editor (kies recolorCategories, klik Uitvoeren).
   Geeft elke bestaande categorie de dichtstbijzijnde kleur uit het nieuwe palet, zonder dat twee categorieën dezelfde kleur krijgen
   (zolang er niet meer categorieën dan de 21 kleuren zijn). Je kunt het opnieuw uitvoeren; daarna kleur je per categorie zelf bij in de app. */
function recolorCategories() {
  const PAL = ['#ff3b30', '#ff5a5f', '#f4511e', '#ff7a00', '#ff9f1c', '#ffb703', '#ffd000', '#ffe14d', '#d9e63b', '#9ad33a', '#34c759',
               '#14c8a8', '#22b8f0', '#4f7cff', '#8b5cf6', '#c250f0', '#ff3d9a', '#ff6fae', '#ff8fa3', '#e63946', '#ff8c42'];
  const sh = sheet_('Categories'), v = sh.getDataRange().getValues();
  if (v.length < 2) return;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const dist = (a, b) => a.reduce((s, x, i) => s + (x - b[i]) * (x - b[i]), 0);
  const pairs = [];
  for (let i = 1; i < v.length; i++) {
    const hex = String(v[i][2] || '').toLowerCase();
    const c = /^#[0-9a-f]{6}$/.test(hex) ? rgb(hex) : [117, 117, 117];
    PAL.forEach((p, k) => pairs.push([dist(c, rgb(p)), i, k]));
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const rowDone = new Set(), colUsed = new Set(), res = {};
  pairs.forEach(([d, i, k]) => { if (rowDone.has(i) || colUsed.has(k)) return; rowDone.add(i); colUsed.add(k); res[i] = PAL[k]; });
  pairs.forEach(([d, i, k]) => { if (res[i] === undefined) res[i] = PAL[k]; });   // meer categorieën dan kleuren: dichtstbijzijnde
  const out = [];
  for (let i = 1; i < v.length; i++) out.push([res[i]]);
  sh.getRange(2, 3, out.length, 1).setValues(out);
  clearRC_();
  Logger.log(v.slice(1).map((r, i) => r[0] + ': ' + r[2] + ' -> ' + out[i][0]).join('\n'));
}
