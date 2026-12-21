/* Tests voor server/Code.gs. Het script wordt in een afgeschermde omgeving (vm) geladen met nagebootste Apps Script-objecten.
   Zo controleren we dat de server dezelfde regels volgt als js/logica.js en dat één mislukte wijziging de rest niet blokkeert. */
'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function laadServer(props = {}) {
  const opslag = Object.assign({ SCHEMA_OK: '4' }, props);
  const ctx = {
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in opslag ? opslag[k] : null), setProperty: (k, v) => { opslag[k] = String(v); }, deleteProperty: k => { delete opslag[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    Utilities: { computeDigest: () => [1, 2, 3], base64Encode: () => 'x', DigestAlgorithm: {}, Charset: {} },
    MailApp: { sendEmail() {} }, Session: { getEffectiveUser: () => ({ getEmail: () => 'a@b' }) },
    Logger: { log() {} }, console,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'server', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
  return { ctx, opslag, run: code => vm.runInContext(code, ctx) };
}
const logica = () => {
  const ctx = { D: { entries: [], series: [], categories: [], settings: {} } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'logica.js'), 'utf8') + '\nthis.occN=occN;this.validDate=validDate;this.validAmt=validAmt;this.roundAmt=roundAmt;', ctx);
  return ctx;
};

describe('syncOps: een mislukte wijziging blokkeert de rest niet', () => {
  function opzet() {
    const s = laadServer();
    const uitgevoerd = [];
    s.run(`OPS_.ok = a => { globalThis.__log.push(['ok', a]); }; OPS_.stuk = a => { throw new Error('kapot ' + a); };
           generate_ = () => {}; snapshot_ = () => ({ entries: [], series: [], categories: [], settings: {} });`);
    s.ctx.__log = uitgevoerd;
    return { s, uitgevoerd };
  }
  test('de goede wijzigingen worden uitgevoerd en de foute komt terug met haar volgnummer', () => {
    const { s, uitgevoerd } = opzet();
    const r = s.ctx.syncOps([{ fn: 'ok', args: [1] }, { fn: 'stuk', args: [2] }, { fn: 'ok', args: [3] }], true);
    assert.deepEqual(uitgevoerd.map(x => x[1]), [1, 3]);
    assert.equal(r.failed.length, 1);
    assert.equal(r.failed[0].i, 1);
    assert.match(r.failed[0].error, /kapot 2/);
    assert.ok(Array.isArray(r.entries));
  });
  test('onbekende bewerking en kapotte invoer worden netjes gemeld', () => {
    const { s } = opzet();
    const r = s.ctx.syncOps([{ fn: 'bestaatNiet' }, null, { fn: 'ok', args: 'geen lijst' }], false);
    assert.equal(r.partial, true);
    assert.deepEqual(Array.from(r.failed, f => f.i), [0, 1]);
  });
  test('ops die geen lijst is geeft gewoon een lege uitkomst', () => {
    const { s } = opzet();
    assert.equal(s.ctx.syncOps('rommel', true).failed.length, 0);
  });
});

describe('server en client volgen dezelfde regels', () => {
  const S = laadServer(), L = logica();
  test('validDate: zelfde uitkomst voor een reeks datums', () => {
    for (const d of ['2024-02-29', '2023-02-29', '1989-12-31', '1990-01-01', '2100-12-31', '2101-01-01', '275760-01-01', '2024-13-01', '', 'abc', '2024-1-1'])
      assert.equal(S.ctx.validDate_(d), L.validDate(d), d);
  });
  test('occ_ (server) en occN (client): zelfde herhalingsdatums', () => {
    for (const start of ['2024-01-31', '2024-02-29', '2023-12-15', '2024-03-01'])
      for (const freq of ['weekly', 'monthly', 'yearly'])
        for (let n = 0; n < 30; n++) assert.equal(S.ctx.occ_({ start, freq }, n), L.occN({ start, freq }, n), start + freq + n);
  });
  test('bedraggrenzen komen overeen', () => {
    for (const a of [0, 0.001, 0.004, 0.005, 0.01, 12.345, 999999999.99, 1e9])
      assert.equal(L.validAmt(L.roundAmt(a)), (v => v >= 0.01 && v < 1e9)(Math.round(a * 100) / 100), String(a));
  });
});

describe('inloggen', () => {
  test('tijdens een blokkade wordt niet gehasht en wordt geen vergrendeling genomen', () => {
    const s = laadServer({ LOCK_UNTIL: String(Date.now() + 5 * 60000), PASS_HASH: 'x' });
    let vergrendeld = false;
    s.ctx.LockService.getScriptLock = () => ({ waitLock() { vergrendeld = true; }, releaseLock() {} });
    const r = s.ctx.login_('wat dan ook');
    assert.equal(r.ok, false);
    assert.equal(r.code, 'forbidden');
    assert.equal(vergrendeld, false);
  });
  test('een code van meer dan 200 tekens telt als fout en wordt niet gehasht', () => {
    const s = laadServer({ PASS_HASH: 'x', FAILS: '0', LOCK_UNTIL: '0' });
    s.run('hash_ = () => { globalThis.__h = true; return "x"; }');
    const r = s.ctx.login_('a'.repeat(201));
    assert.equal(r.ok, false);
    assert.notEqual(s.ctx.__h, true);
    assert.equal(s.opslag.FAILS, '1');
  });
});

test('server: linkEntry is een bekende bewerking en Entries heeft een kolom link', () => {
  const s = laadServer();
  assert.equal(s.run("typeof OPS_.linkEntry"), 'function');
  assert.equal(s.run("E_H[E_H.length - 1]"), 'link');
});
