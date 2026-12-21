/* Themakleur: de paarse kleur van de app kies je zelf (Instellingen > Kleur van de app).
   Uit één gekozen kleur worden de andere tinten afgeleid, met voldoende contrast voor witte letters (licht) of donkere achtergrond (donker).
   De keuze wordt per toestel bewaard en staat al klaar voor het eerste beeld. Zonder keuze blijft alles zoals het was. */
(function () {
  const K = 'budget_theme', R = document.documentElement, DEF = '#5b5bf0';
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const lum = a => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  function toHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2; let h = 0, s = 0;
    if (M !== m) { const d = M - m; s = l > .5 ? d / (2 - M - m) : d / (M + m); h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
    return [h, s, l];
  }
  function fromHsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [f(0) * 255, f(8) * 255, f(4) * 255];
  }
  /* verschuift de helderheid tot er genoeg contrast is met bg (dir -1 = donkerder, +1 = lichter) */
  function fit(h, s, l, bg, min, dir) {
    let c = fromHsl(h, s, l), n = 0;
    while (ratio(c, bg) < min && n++ < 60) { l = Math.max(0, Math.min(1, l + dir * .02)); c = fromHsl(h, s, l); }
    return c;
  }
  const WIT = [255, 255, 255], DONKER = [23, 26, 36];
  const VARS = ['--acc', '--acc2', '--acct-l', '--acct-d', '--tint', '--tintfg', '--sel-l', '--sel-d', '--hl'];
  function meta(c) { const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', c); }
  function apply(h, save) {
    if (!/^#[0-9a-f]{6}$/i.test(h || '')) return reset();
    const [h0, s0, l0] = toHsl(rgb(h)), acc = fit(h0, s0, l0, WIT, 4.5, -1), [ha, sa, la] = toHsl(acc), k = Math.min(1, sa * 1.3);
    const tint = fromHsl(ha, k, .92), set = (n, v) => R.style.setProperty(n, hex(v));
    set('--acc', acc); set('--acc2', fit(ha + 22, sa, la + .01, WIT, 3.5, -1));
    set('--acct-l', fit(ha, sa * .9, la, WIT, 5, -1)); set('--acct-d', fit(ha, sa, Math.max(la, .6), DONKER, 5.5, 1));
    set('--tint', tint); set('--tintfg', fit(ha, sa * .8, .4, tint, 7, -1));
    set('--sel-l', fromHsl(ha, k, .96)); set('--sel-d', fromHsl(ha, sa * .45, .28)); set('--hl', fromHsl(ha, sa * .35, .3));
    meta(hex(acc));
    if (save) try { localStorage.setItem(K, h.toLowerCase()); } catch (e) {}
  }
  function reset() {
    VARS.forEach(v => R.style.removeProperty(v)); meta(DEF);
    try { localStorage.removeItem(K); } catch (e) {}
  }
  const get = () => { try { return localStorage.getItem(K) || ''; } catch (e) { return ''; } };
  window.THEME = { apply, reset, get, DEF };
  const v = get(); if (v) apply(v, false);
})();
