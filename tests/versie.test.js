/* js/version.js moet een geldig versienummer bevatten: de service worker leest het voor de cache.
   Is het bestand leeg of kapot, dan start de service worker niet en blijft de app op een oude versie hangen. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

test('version.js bevat een geheel versienummer', () => {
  const bron = fs.readFileSync(path.join(ROOT, 'js', 'version.js'), 'utf8');
  assert.ok(bron.trim().length > 0, 'version.js is leeg');
  const v = vm.runInNewContext(bron + '\nAPP_VERSION');
  assert.ok(Number.isInteger(v) && v > 0, 'APP_VERSION moet een positief geheel getal zijn');
});

test('service-worker.js laadt version.js en gebruikt APP_VERSION voor de cache', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  assert.match(sw, /importScripts\('js\/version\.js'\)/);
  assert.match(sw, /'budget-static-v'\s*\+\s*APP_VERSION/);
});

test('service worker start: met version.js erbij is APP_VERSION gedefinieerd', () => {
  const ver = fs.readFileSync(path.join(ROOT, 'js', 'version.js'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  const sandbox = { importScripts: () => vm.runInContext(ver, sandbox), self: { addEventListener() {} }, addEventListener() {}, caches: {}, clients: {}, skipWaiting() {}, location: { origin: 'http://x' } };
  vm.createContext(sandbox);
  assert.doesNotThrow(() => vm.runInContext(sw, sandbox));
});
