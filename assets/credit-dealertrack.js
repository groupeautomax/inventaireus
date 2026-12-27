/* ScanAutomax — où est rendue la demande de crédit dans Dealertrack (27 déc. 2026).
   Lecture seule. Les statuts arrivent par le bouton « Envoyer les statuts de crédit » de l'extension ;
   ce module les relie à un client (même concession, même nom) et dessine la petite icône de Dealertrack.
   Sert au Desking (détail par banque) et au Livre des ventes (icône devant le client). */
(function () {
  'use strict';
  var A = window.AMX, h = A.h;
  /* Couleur de Dealertrack et rang : le plus avancé l'emporte pour l'icône. */
  var S = {
    DB: ['Déboursé', '#333333', 14], PS: ['Paiement en suspens', '#71277a', 13], DR: ['Documents reçus', '#71277a', 12], DI: ['Documents incomplets', '#71277a', 11],
    AP: ['Approuvé', '#2eb135', 10], AC: ['Approuvé conditionnel', '#fc9201', 9], CS: ['Crédit en suspens', '#fc9201', 8], AD: ['Attente de décision', '#808080', 7],
    SU: ['Soumis', '#808080', 6], AS: ['Attente de soumission', '#808080', 5], CT: ['Cotation', '#0072cf', 4], AE: ['Approbation expirée', '#e70033', 3], RE: ['Refusé', '#e70033', 2], Re: ['Retiré', '#e70033', 1]
  };
  var FRAIS = 10 * 60000, cache = null, quand = 0, enVol = null, parCie = {}, trouves = {}, qui = '';

  function mots(n) {
    return String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
      .filter(function (m) { return m.length > 1 && !/^(inc|ltee|ltd|enr|senc|corp|les|mr|mme|et)$/.test(m); }).sort();
  }
  function courriel() { return (A.session && A.session.courriel) || ''; }
  function ranger(d) {
    parCie = {}; trouves = {};
    (d.lignes || []).forEach(function (l) { l._mots = mots(l.client); (parCie[l.compagnie] = parCie[l.compagnie] || []).push(l); });
  }
  function charger(force) {
    if (qui !== courriel()) vider();
    if (enVol) return enVol;
    if (cache && !force && Date.now() - quand < FRAIS) return Promise.resolve(cache);
    var moi = courriel();
    enVol = A.get({ desking: 'credit' }, { discret: true }).then(function (d) {
      enVol = null; if (moi !== courriel()) return null;
      quand = Date.now(); qui = moi;
      if (!d || !d.credit) { cache = {}; return null; }   /* script d'avant : rien d'affiché */
      cache = d; ranger(d); document.dispatchEvent(new CustomEvent('amx:creditDt')); return d;
    }, function () { enVol = null; if (!cache) { cache = {}; qui = moi; } quand = Date.now(); return null; });
    return enVol;
  }
  function vider() { cache = null; quand = 0; enVol = null; parCie = {}; trouves = {}; qui = courriel(); }

  /* Les transactions du client dans cette concession. Deux clients différents possibles : ambigu, on ne choisit pas. */
  function chercher(cie, nom) {
    var m = mots(nom), k = cie + '|' + m.join(' '); if (!m.length) return { lignes: [] };
    if (trouves[k]) return trouves[k];
    var L = parCie[cie] || [], cle = m.join(' '), l = L.filter(function (x) { return x._mots.join(' ') === cle; });
    if (!l.length && m.length > 1) {
      l = L.filter(function (x) {
        var a = x._mots, court = a.length < m.length ? a : m, long = court === a ? m : a;
        return court.length > 1 && court.every(function (z) { return long.indexOf(z) >= 0; });
      });
    }
    var noms = {}; l.forEach(function (x) { noms[x._mots.join(' ')] = 1; });
    return (trouves[k] = { lignes: l, ambigu: Object.keys(noms).length > 1 });
  }
  function jour(s) { var t = Date.parse(String(s || '').slice(0, 10) + 'T12:00:00'); return isNaN(t) ? 0 : t; }
  /* La transaction de cette vente : celle qui a bougé le plus récemment, à 90 jours au plus de la date donnée. */
  function trouver(cie, nom, date) {
    var r = chercher(cie, nom); if (!r.lignes.length || r.ambigu) return null;
    var d = jour(date), l = r.lignes.filter(function (x) { return !d || Math.abs(jour(x.modifie) - d) <= 90 * 86400000; });
    l = l.slice().sort(function (a, b) { return String(b.modifie).localeCompare(String(a.modifie)); });
    return l[0] || null;
  }
  function meilleur(l) {
    var b = ''; ((l && l.preteurs) || []).forEach(function (p) { if (S[p.statut] && (!b || S[p.statut][2] > S[b][2])) b = p.statut; }); return b;
  }
  function pastille(code) { var s = S[code]; return h('span.dt-ico', { text: code, style: { color: s[1], borderColor: s[1] }, title: s[0] }); }
  function detail(l) {
    return ((l && l.preteurs) || []).map(function (p) { return p.banque + ' : ' + ((S[p.statut] || [p.statut])[0]); }).join('\n');
  }
  function luLe(l) { return l && l.luLe ? 'Lu dans Dealertrack le ' + A.fmtDate(l.luLe, true) : ''; }
  /* La petite icône : rien quand la demande n'est pas retrouvée. */
  function icone(cie, nom, date) {
    var l = trouver(cie, nom, date), c = meilleur(l); if (!c) return null;
    var e = pastille(c); e.title = 'Dealertrack : ' + S[c][0] + '\n' + detail(l) + '\n' + luLe(l); e.setAttribute('role', 'img'); e.setAttribute('aria-label', 'Dealertrack : ' + S[c][0]); return e;
  }
  /* Le détail par banque (Desking, fiche d'une vente). null : les statuts ne sont pas disponibles. */
  function bloc(cie, nom, date) {
    if (!cache || !cache.credit) return null;
    var l = trouver(cie, nom, date), r = chercher(cie, nom), lu = (cache.lu || {})[cie];
    if (!l) {
      return h('div.dt-bloc', [h('p.dt-note', { text: !lu ? 'Les statuts de Dealertrack de cette concession n\'ont pas encore été lus.' :
        r.ambigu ? 'Plusieurs clients se ressemblent dans Dealertrack : vérifiez directement là-bas.' : 'Aucune demande à ce nom dans Dealertrack au ' + A.fmtDate(lu, true) + '.' })]);
    }
    var P = l.preteurs.slice().sort(function (a, b) { return ((S[b.statut] || [0, 0, 0])[2]) - ((S[a.statut] || [0, 0, 0])[2]); });
    return h('div.dt-bloc', [h('ul.dt-liste', P.map(function (p) {
      return h('li', [S[p.statut] ? pastille(p.statut) : null, h('b', { text: p.banque }), h('span', { text: (S[p.statut] || [p.statut])[0] + (p.genre === 'CB' ? ' · location' : '') })]);
    })), h('p.dt-note', { text: 'Demande ' + l.no + '. ' + luLe(l) + '.' })]);
  }

  /* L'état du crédit d'une vente du livre : { code, texte, detail, couleur, alerte }. Chaque vente en a un (null : statuts pas disponibles).
     alerte 'depart' : approuvé et livré depuis 48 h, escompte pas commencé ; 'probleme' : escompte commencé, problème, livré depuis 48 h.
     MÊME RÈGLE dans gs/AlertesEscompte.gs. */
  var GRIS = '#6b7280', JOURS_LUS = 30;
  function etatVente(v, maintenant) {
    if (!v || !cache || !cache.credit) return null;
    var refus = /refus/i.test(String(v.annuleRaison || '') + ' ' + String(v.horsVente || ''));
    if (v.statut === 'annulee' || v.horsVente) return refus ? { code: 'RE', texte: 'Refusé (au livre)', couleur: S.RE[1] } : { code: '×', texte: v.horsVente && v.statut !== 'annulee' ? 'Hors vente : ' + v.horsVente : 'Vente annulée', couleur: GRIS };
    if (v.type === 'wholesale') return { code: 'G', texte: 'Vente au gros : pas de crédit', couleur: GRIS };
    if (/comptant/i.test(v.paiement || '')) return { code: '$', texte: 'Comptant', couleur: '#067a3c' };
    var date = v.dateLivraison || v.dateVente, l = trouver(v.compagnie, v.client, date), c = meilleur(l), t = maintenant || Date.now();
    if (c) {
      var e = { code: c, texte: 'Dealertrack : ' + S[c][0], couleur: S[c][1], detail: detail(l) + '\n' + luLe(l) }, liv = jour(v.dateLivraison);
      if (liv && t - liv >= 2 * 86400000) {
        if (c === 'AP' || c === 'AC') { e.alerte = 'depart'; e.texte = 'Livré depuis plus de 48 h : l\'escompte n\'est pas commencé (' + S[c][0] + ')'; }
        else if (c === 'DI' || c === 'PS') { e.alerte = 'probleme'; e.texte = 'Escompte commencé, mais un problème après 48 h : ' + S[c][0]; }
      }
      return e;
    }
    if (!v.paiement) return { code: '?', texte: 'Type d\'achat pas indiqué : comptant, financement ou location', couleur: '#955f10' };
    var lu = (cache.lu || {})[v.compagnie];
    if (!lu) return { code: '…', texte: 'Dealertrack pas encore branché pour cette concession', couleur: GRIS };
    if (chercher(v.compagnie, v.client).ambigu) return { code: '≈', texte: 'Plusieurs clients se ressemblent dans Dealertrack : vérifiez là-bas', couleur: '#955f10' };
    if (jour(date) && jour(lu) - jour(date) > JOURS_LUS * 86400000) return { code: '–', texte: 'Vente d\'avant le suivi de Dealertrack', couleur: GRIS };
    return { code: '0', texte: 'Aucune demande trouvée dans Dealertrack au ' + A.fmtDate(lu, true), couleur: '#955f10' };
  }
  function iconeVente(v, maintenant) {
    var e = etatVente(v, maintenant); if (!e) return null;
    var p = h('span.dt-ico' + (e.alerte ? '.dt-' + e.alerte : ''), { text: e.code + (e.alerte ? ' !' : ''), title: e.texte + (e.detail ? '\n' + e.detail : '') });
    if (!e.alerte) { p.style.color = e.couleur; p.style.borderColor = e.couleur; }
    p.setAttribute('role', 'img'); p.setAttribute('aria-label', e.texte); return p;
  }

  var css = document.createElement('style'); css.id = 'css-credit-dt';
  css.textContent = '.dt-ico { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; min-width: 26px; height: 20px; padding: 0 4px; border: 2px solid; border-radius: 4px; background: #fff; font: 700 12px/1 Arial, sans-serif; }' +
    '.dt-ico.dt-depart { background: #c62828; border-color: #c62828; color: #fff; } .dt-ico.dt-probleme { background: #fff; border: 2px dashed #c2410c; color: #c2410c; }' +
    '.dt-liste { list-style: none; margin: 8px 0; padding: 0; } .dt-liste li { display: flex; align-items: center; gap: 10px; padding: 6px 0; flex-wrap: wrap; } .dt-liste li + li { border-top: 1px solid var(--trait, #e5e8eb); }' +
    '.dt-note { margin: 4px 0 8px; font-size: 13px; color: var(--encre-3); }';
  document.head.appendChild(css);
  A.creditDt = { charger: charger, trouver: trouver, icone: icone, etatVente: etatVente, iconeVente: iconeVente, bloc: bloc, vider: vider, statuts: S };
})();
