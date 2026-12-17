/* MMR de Manheim (17 déc. 2026) — AMX.mmr : les MMR lus par le favori / l'extension « Automax ← MMR » (Mmr.gs).
   Un MMR est en $ US, édition américaine, ajusté au kilométrage : le vrai s'il est inscrit (fiche d'achat, contrat),
   sinon le kilométrage moyen selon l'âge (20 000 km par année). Lecture seule : rien ne se fait ici sans le favori. */
(function () {
  'use strict';
  var AMX = window.AMX = window.AMX || {};
  var CODE_SIGNET_MMR = "javascript:(function () { var s = document.createElement('script'); s.src = " + JSON.stringify(AMX.SITE) + " + 'assets/signet-mmr.js?t=' + Date.now(); s.onerror = function () { alert(\"Impossible de charger le signet depuis le site d'inventaire (groupeautomax.github.io). V\u00e9rifiez votre connexion, puis recliquez.\"); }; document.body.appendChild(s); })();";
  (AMX.signets = AMX.signets || {}).mmr = { nom: 'Automax ← MMR', code: CODE_SIGNET_MMR };
  var URL_MMR = 'https://mmr.manheim.com/ui-mmr/?country=US';
  var cache = { quand: 0, parVin: null, enVol: null };
  function nb(x) { return typeof x === 'number' && isFinite(x); }
  function argentUS(n) { return nb(n) ? Math.round(n).toLocaleString('fr-CA').replace(/\s/g, ' ') + ' $ US' : '—'; }
  function charger(force) {
    if (!force && cache.parVin && Date.now() - cache.quand < 5 * 60000) return Promise.resolve(cache.parVin);
    if (cache.enVol) return cache.enVol;
    cache.enVol = AMX.get({ mmrValeurs: 1 }, { discret: true }).then(function (d) {
      cache.enVol = null;
      if (!d || !d.mmrValeurs) { cache.parVin = cache.parVin || {}; return cache.parVin; }
      cache.parVin = d.parVin || {}; cache.quand = Date.now();
      try { document.dispatchEvent(new CustomEvent('amx:mmr')); } catch (e) {}
      return cache.parVin;
    }, function () { cache.enVol = null; return cache.parVin || {}; });
    return cache.enVol;
  }
  /* { ajuste, base, le, milles, detail, titre, kmSource, bas, haut } ou null */
  function de(vin) {
    vin = String(vin || '').toUpperCase(); var a = cache.parVin && cache.parVin[vin];
    if (!a) return null;
    return { ajuste: a[0], base: a[1], le: a[2], milles: a[3], detail: a[4], titre: a[5], kmSource: a[6], bas: a[7], haut: a[8] };
  }
  function valeur(vin) { var m = de(vin); return m ? (nb(m.ajuste) ? m.ajuste : m.base) : null; }
  function texteKm(m) {
    if (!m || !nb(m.milles)) return '';
    var km = Math.round(m.milles * 1.609344 / 100) * 100;
    return km.toLocaleString('fr-CA').replace(/\s/g, ' ') + ' km' + (m.kmSource === 'age' ? ' (moyenne selon l\'âge)' : (m.kmSource === 'fiche' ? ' (fiche d\'achat)' : (m.kmSource === 'contrat' ? ' (contrat)' : '')));
  }
  function lien(vin, milles) { return URL_MMR + '&vin=' + encodeURIComponent(vin) + (milles ? '&mileage=' + Math.round(milles) : ''); }
  /* Une ligne courte : « MMR 22 500 $ US (base 27 600) · 115 000 km · lu le 17 déc. » */
  function ligne(vin) {
    var m = de(vin); if (!m) return null;
    var el = document.createElement('div'); el.className = 'amx-mmr-ligne';
    el.style.cssText = 'font-size:14px;margin:4px 0';
    var b = document.createElement('b'); b.textContent = 'MMR ' + argentUS(valeur(vin)); el.appendChild(b);
    var bits = [];
    if (nb(m.base) && m.base !== m.ajuste) bits.push('base ' + argentUS(m.base));
    if (nb(m.bas) && nb(m.haut)) bits.push('fourchette ' + argentUS(m.bas) + ' – ' + argentUS(m.haut));
    if (nb(m.detail)) bits.push('détail É.-U. ' + argentUS(m.detail));
    var k = texteKm(m); if (k) bits.push(k);
    if (m.le) bits.push('lu le ' + (AMX.fmtDateCourte ? AMX.fmtDateCourte(m.le) : String(m.le).slice(0, 10)));
    var s = document.createElement('span'); s.style.color = '#5F6978'; s.textContent = ' · ' + bits.join(' · '); el.appendChild(s);
    var a = document.createElement('a'); a.href = lien(vin, m.milles); a.target = '_blank'; a.rel = 'noopener'; a.textContent = ' Voir chez Manheim ›'; a.style.marginLeft = '6px'; el.appendChild(a);
    return el;
  }
  /* Un bloc pour une fiche : la ligne, ou « Pas encore lu » + bouton qui ouvre Manheim. */
  function bloc(vin, conteneur) {
    if (!conteneur) return;
    var poser = function () {
      conteneur.innerHTML = '';
      var l = ligne(vin);
      if (l) { conteneur.appendChild(l); return; }
      var p = document.createElement('div'); p.style.cssText = 'font-size:14px;color:#5F6978;margin:4px 0';
      p.textContent = 'MMR de Manheim : pas encore lu. ';
      var a = document.createElement('a'); a.href = lien(vin); a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Ouvrir Manheim MMR ›'; p.appendChild(a);
      conteneur.appendChild(p);
    };
    poser(); charger().then(poser);
  }
  function vider() { cache = { quand: 0, parVin: null, enVol: null }; }
  AMX.mmr = { charger: charger, de: de, valeur: valeur, ligne: ligne, bloc: bloc, lien: lien, texteKm: texteKm, vider: vider, URL: URL_MMR };
})();
