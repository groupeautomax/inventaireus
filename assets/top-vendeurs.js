/* top-vendeurs.js — Inventaire › Occasion › Top vendeurs (30 nov. 2026)

   Maxime : « revoit ce que AI Torque fait et assure toi que notre version est encore meilleure » ; pour le Top seller de
   Torque : « il faudrait prendre le marché et non juste nos concessions ».
   Les véhicules d'occasion qui se vendent le plus dans un rayon de 150 km autour de la concession, 90 derniers jours,
   TOUS les concessionnaires du marché (MarketCheck), avec, à côté, ce que nous en avons vendu et en stock.
   Données : GET ?topVendeurs=1&compagnie=CIE[&frais=1] (TopVendeurs.gs) — lecture gardée 7 jours.
   Règle v138 : filtres → « Chiffres et liste » → chiffres → liste. */
(function () {
  'use strict';
  var h = AMX.h;
  var cache = {};   // CIE → { d, quand }

  function n(v) { return v === null || v === undefined ? '—' : AMX.fmtNombre(v); }
  function argent(v) { return v === null || v === undefined ? '—' : AMX.fmtArgent(v); }
  function km(v) { return v === null || v === undefined ? '—' : AMX.fmtNombre(v) + ' km'; }
  function dateCourte(s) { if (!s) return '—'; var d = new Date(String(s).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '—' : d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }); }

  function charger(cie, frais) {
    var c = cache[cie];
    if (!frais && c && Date.now() - c.quand < AMX.dureeCopie(30 * 60000)) return Promise.resolve(c.d);
    var p = { topVendeurs: 1, compagnie: cie }; if (frais) p.frais = 1;
    return AMX.get(p, { secours: false, delai: 180000 }).then(function (d) {
      if (d && d.topVendeurs) cache[cie] = { d: d, quand: Date.now() };
      return d;
    });
  }

  /** Regroupe les lignes année-modèle par modèle (toutes années). */
  function parModele(lignes) {
    var m = {};
    lignes.forEach(function (r) {
      var k = (r.marque + '|' + r.modele).toLowerCase(), x = m[k];
      if (!x) x = m[k] = { marque: r.marque, modele: r.modele, annee: null, annees: [], vendus: 0, aVendre: 0, pp: 0, np: 0, pk: 0, nk: 0, derniereVente: '', nous: { vendus: 0, stock: 0 }, nEch: 0, versionTop: '' };
      x.annees.push(r.annee); x.vendus += r.vendus; x.aVendre += r.aVendre; x.nEch += r.nEch;
      if (r.prixMoy !== null) { x.pp += r.prixMoy * r.nEch; x.np += r.nEch; }
      if (r.kmMoy !== null) { x.pk += r.kmMoy * r.nEch; x.nk += r.nEch; }
      if ((r.derniereVente || '') > x.derniereVente) x.derniereVente = r.derniereVente;
      x.nous.vendus += r.nous.vendus; x.nous.stock += r.nous.stock;
      if (r.joursMed !== null && r.joursMed !== undefined) { x.pj = (x.pj || 0) + r.joursMed * r.vendus; x.nj = (x.nj || 0) + r.vendus; }
      if (r.exact) x.exact = true;
    });
    return Object.keys(m).map(function (k) {
      var x = m[k];
      x.prixMoy = x.np ? Math.round(x.pp / x.np) : null; x.kmMoy = x.nk ? Math.round(x.pk / x.nk) : null;
      x.joursMed = x.nj ? Math.round(x.pj / x.nj) : null;
      x.mois = x.vendus > 0 ? Math.round(x.aVendre / (x.vendus / 3) * 10) / 10 : null;
      x.annees.sort(); x.libAnnees = x.annees.length > 1 ? x.annees[0] + '–' + x.annees[x.annees.length - 1] : String(x.annees[0]);
      return x;
    });
  }

  function VueTop(conteneur, ctx) {
    this.el = conteneur;
    var p = (ctx && ctx.params) || {};
    this.f = { q: p.q || '', tri: AMX.memo.lire('topv_tri', 'vendus'), groupe: AMX.memo.lire('topv_groupe', 'annee'), vue: AMX.memo.lire('topv_vue', 'marche'), nos: false };
    this.cie = this.cieDepart();
    this.construire();
    this.charger(false);
    var self = this;
    this.surCie = function () { var c = self.cieDepart(); if (c !== self.cie) { self.cie = c; self.d = null; self.dessinerConcessions(); self.charger(false); } };
    document.addEventListener('amx:compagnie', this.surCie);
  }
  VueTop.prototype.demonter = function () { document.removeEventListener('amx:compagnie', this.surCie); this.demonte = true; };
  VueTop.prototype.cieDepart = function () {
    var codes = AMX.codesPour('inventaire').filter(function (c) { return /^(STM|HAWKS|BMW|VW|HYUNDAI)$/.test(c); });
    var c = AMX.compagnieChoisie('inventaire');
    return codes.indexOf(c) >= 0 ? c : (codes[0] || 'STM');
  };
  VueTop.prototype.construire = function () {
    var self = this;
    AMX.vider(this.el);
    this.btnRelire = h('button.btn', { type: 'button', onclick: function () { self.charger(true); } }, 'Relire le marché maintenant');
    this.el.appendChild(h('div.page.topv-page', [
      h('div.entete-page', [h('div', [h('h1', { text: 'Top vendeurs' }), this.elSous = h('p.sous', { text: 'Les occasions qui se vendent le plus autour de la concession, chez tous les concessionnaires du marché.' })]),
        h('div.actions', AMX.actionsEntete ? AMX.actionsEntete([this.btnRelire], []) : [this.btnRelire])]),
      this.elCies = h('div'),
      this.elFiltres = h('div.carte.topv-filtres'),
      this.elPortee = h('div'),
      this.elKpis = h('div.kpis.topv-kpis'),
      this.elListe = h('div.carte.topv-liste')
    ]));
    this.dessinerConcessions();
    this.dessinerFiltres();
    injecterCss();
  };
  VueTop.prototype.dessinerConcessions = function () {
    var self = this;
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: this.cie, sansToutes: true, onchange: function (c) { self.cie = c; self.d = null; self.dessinerConcessions(); self.charger(false); } });
  };
  function segment(choix, valeur, surChoix, libelle) {
    return h('div.topv-seg', [libelle ? h('span.l', { text: libelle }) : null, h('div.segment', choix.map(function (c) {
      return h('button' + (c[0] === valeur ? '.actif' : ''), { type: 'button', 'aria-pressed': c[0] === valeur ? 'true' : 'false', onclick: function () { surChoix(c[0]); } }, c[1]);
    }))]);
  }
  VueTop.prototype.dessinerFiltres = function () {
    var self = this, f = this.f;
    AMX.vider(this.elFiltres);
    var q = h('input.saisie', { type: 'search', placeholder: 'Chercher un modèle (ex. : RAV4, Série 3, 2022 Equinox)…', value: f.q, 'aria-label': 'Chercher un modèle' });
    q.addEventListener('input', function () { f.q = q.value; self.rendre(); });
    this.elFiltres.appendChild(h('div.topv-ligne', [q]));
    this.elFiltres.appendChild(h('div.topv-ligne', [
      segment([['marche', 'Le marché'], ['nous', 'Nos ventes à côté']], f.vue, function (v) { f.vue = v; AMX.memo.ecrire('topv_vue', v); self.dessinerFiltres(); self.rendre(); }, 'Voir'),
      segment([['vendus', 'Nombre de vendus'], ['vitesse', 'Vitesse']], f.tri, function (v) { f.tri = v; AMX.memo.ecrire('topv_tri', v); self.dessinerFiltres(); self.rendre(); }, 'Classer par'),
      segment([['annee', 'Modèle et année'], ['modele', 'Modèle']], f.groupe, function (v) { f.groupe = v; AMX.memo.ecrire('topv_groupe', v); self.dessinerFiltres(); self.rendre(); }, 'Regrouper'),
      h('label.case', [h('input', { type: 'checkbox', checked: f.nos, onchange: function (e) { f.nos = e.target.checked; self.rendre(); } }), ' Seulement ce que nous avons vendu ou en stock'])
    ]));
  };
  VueTop.prototype.charger = function (frais) {
    var self = this, cie = this.cie;
    if (!this.d) { AMX.vider(this.elListe); this.elListe.appendChild(AMX.chargeur ? AMX.chargeur(frais ? 'Lecture du marché (1 à 2 minutes)' : 'Top vendeurs', { compact: true }) : h('p', { text: 'Lecture…' })); }
    this.btnRelire.disabled = true;
    charger(cie, frais).then(function (d) {
      if (self.demonte || cie !== self.cie) return;
      self.btnRelire.disabled = false;
      if (!d || !d.topVendeurs) { self.erreur('Le script n\'est pas à jour : redéployez-le (TopVendeurs.gs).'); return; }
      if (!d.ok) { self.erreur(d.erreur || 'Lecture impossible.'); return; }
      self.d = d;
      if (d.erreur) AMX.toast(d.erreur, 'attention');
      else if (frais && d.relu) AMX.toast('Marché relu', 'succes');
      self.rendre();
    }, function (e) { if (self.demonte) return; self.btnRelire.disabled = false; self.erreur(e && e.message ? e.message : String(e)); });
  };
  VueTop.prototype.erreur = function (msg) { AMX.vider(this.elListe); AMX.vider(this.elKpis); this.elListe.appendChild(h('p.vide', { text: msg })); };

  VueTop.prototype.lignes = function () {
    var d = this.d.donnees, f = this.f;
    var L = f.groupe === 'modele' ? parModele(d.lignes) : d.lignes.slice();
    var mots = AMX.motsCherches(f.q);
    L = L.filter(function (r) {
      if (f.nos && !(r.nous.vendus || r.nous.stock)) return false;
      return AMX.correspond([r.marque, r.modele, r.annee || r.libAnnees, r.versionTop], mots);
    });
    if (f.vue === 'nous') L.sort(function (a, b) { return (b.nous.vendus - a.nous.vendus) || (b.vendus - a.vendus); });
    else if (f.tri === 'vitesse') L = L.filter(function (r) { return r.vendus >= 3 && r.joursMed !== null && r.joursMed !== undefined; }).sort(function (a, b) { return (a.joursMed - b.joursMed) || (b.vendus - a.vendus); });
    else L.sort(function (a, b) { return b.vendus - a.vendus; });
    return L;
  };
  VueTop.prototype.rendre = function () {
    if (!this.d) return;
    var self = this, d = this.d.donnees, f = this.f, L = this.lignes();
    this.elSous.textContent = 'Occasions vendues par tous les concessionnaires dans ' + d.rayonKm + ' km de ' + (d.lieu || 'la concession') + ', ' + d.jours + ' derniers jours · marché lu le ' + AMX.fmtDate(d.luLe, true) + ' (MarketCheck).';
    this.btnRelire.hidden = !this.d.peutRelire;
    var filtres = [];
    if (f.q) filtres.push('« ' + f.q + ' »');
    if (f.nos) filtres.push('Vendus ou en stock chez nous');
    if (f.tri === 'vitesse' && f.vue !== 'nous') filtres.push('Modèles avec les jours pour vendre');
    AMX.porteeChiffres(this.elPortee, { n: L.length, unite: f.groupe === 'modele' ? ['modèle', 'modèles'] : ['modèle-année', 'modèles-années'], contexte: [AMX.COMPAGNIES_TOUTES[this.cie] || this.cie, f.vue === 'nous' ? 'Classé par nos ventes' : (f.tri === 'vitesse' ? 'Classé par vitesse' : 'Classé par vendus')], filtres: filtres,
      effacer: function () { f.q = ''; f.nos = false; self.dessinerFiltres(); self.rendre(); } });
    var vendus = 0, nousV = 0, nousS = 0, aVendre = 0;
    L.forEach(function (r) { vendus += r.vendus; aVendre += r.aVendre; nousV += r.nous.vendus; nousS += r.nous.stock; });
    AMX.vider(this.elKpis);
    var jj = L.filter(function (r) { return r.joursMed !== null && r.joursMed !== undefined; }).map(function (r) { return r.joursMed; }).sort(function (a, b) { return a - b; });
    var jMed = jj.length ? jj[Math.floor(jj.length / 2)] : null;
    [['Vendus au marché', n(vendus), '90 jours, ' + d.rayonKm + ' km'], ['Se vendent en', jMed === null ? '—' : jMed + ' jours', 'médiane des modèles détaillés'], ['À vendre au marché', n(aVendre), 'mêmes modèles et années'],
      ['Nos ventes', n(nousV), vendus ? (Math.round(nousV / vendus * 1000) / 10).toLocaleString('fr-CA') + ' % du marché (Livre des ventes)' : ''], ['Notre stock au détail', n(nousS), 'mêmes modèles et années']
    ].forEach(function (k) { self.elKpis.appendChild(h('div.kpi', [h('div.lbl', { text: k[0] }), h('div.val', { text: k[1] }), h('div.sous', { text: k[2] })])); });
    AMX.vider(this.elListe);
    if (!L.length) { this.elListe.appendChild(h('p.vide', { text: 'Aucun modèle ne répond à ces filtres.' })); return; }
    var tete = ['#', 'Modèle', f.groupe === 'modele' ? 'Années' : 'Année', 'Vendus', 'Se vend en', 'Prix moyen', 'Km moyen', 'Dernière vente', 'Chez nous'];
    var t = h('table.tableau.topv-table', [h('thead', h('tr', tete.map(function (x, i) { return h('th' + (i >= 3 && i <= 6 ? '.num' : ''), { text: x }); }))), h('tbody')]);
    var tb = t.querySelector('tbody');
    L.slice(0, 150).forEach(function (r, i) {
      var nom = [r.marque, r.modele].filter(Boolean).join(' ');
      var j = r.joursMed === undefined ? null : r.joursMed, lente = j !== null && j >= 60, rapide = j !== null && j <= 30;
      tb.appendChild(h('tr', [
        h('td.rang', { text: String(i + 1) }),
        h('td', [h('b', { text: nom }), r.versionTop ? h('div.doux', { text: 'souvent : ' + r.versionTop }) : null]),
        h('td', { text: String(r.annee || r.libAnnees) }),
        h('td.num', [h('b', { text: n(r.vendus) })]),
        h('td.num', { title: 'Jours médians en vente avant d\'être vendu · ' + r.aVendre + ' du même modèle à vendre aujourd\'hui' }, [h('span' + (rapide ? '.vert' : lente ? '.ambre' : ''), { text: j === null ? '—' : j + ' jours' }), h('div.doux', { text: n(r.aVendre) + ' à vendre' })]),
        h('td.num', { title: r.exact ? 'moyenne des ' + r.nEch + ' ventes de 90 jours' : (r.nEch ? 'd\'après ' + r.nEch + ' ventes lues' : 'pas détaillé (hors des 30 plus vendus)') }, [argent(r.prixMoy)]),
        h('td.num', { text: km(r.kmMoy) }),
        h('td', { text: dateCourte(r.derniereVente) }),
        h('td', [r.nous.vendus || r.nous.stock ? h('span', { text: (r.nous.vendus ? r.nous.vendus + ' vendu' + (r.nous.vendus > 1 ? 's' : '') : '') + (r.nous.vendus && r.nous.stock ? ' · ' : '') + (r.nous.stock ? r.nous.stock + ' en stock' : '') }) : h('span.doux', { text: '—' })])
      ]));
    });
    this.elListe.appendChild(h('div.topv-defile', [t]));
    this.elListe.appendChild(h('p.doux.topv-note', { text: 'Vendus et à vendre : comptes exacts de MarketCheck (une annonce disparue = vendue). Les 30 modèles-années les plus vendus sont détaillés : prix et km moyens, jours médians pour vendre (« Se vend en »), dernière vente. MarketCheck ne voit pas toutes les ventes : les nombres servent à comparer les modèles entre eux. « Chez nous » : Livre des ventes (90 jours) et registre Detail.' }));
  };

  var cssPose = false;
  function injecterCss() {
    if (cssPose) return; cssPose = true;
    var s = document.createElement('style'); s.id = 'css-top-vendeurs';
    s.textContent = '.topv-filtres{display:flex;flex-direction:column;gap:10px;margin-bottom:12px}.topv-ligne{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center}.topv-ligne input[type=search]{flex:1 1 320px}'
      + '.topv-seg{display:flex;align-items:center;gap:6px}.topv-seg .l{font-size:13px;color:var(--encre-3)}.topv-kpis{margin:12px 0}'
      + '.topv-defile{overflow-x:auto}.topv-table td.rang{color:var(--encre-3);width:32px}.topv-table .doux{font-size:12px;color:var(--encre-3)}.topv-table .vert{color:var(--vert-fonce);font-weight:700}.topv-table .ambre{color:var(--ambre);font-weight:700}'
      + '.topv-note{font-size:12px;margin-top:10px}@media (max-width:640px){.topv-table th:nth-child(7),.topv-table td:nth-child(7),.topv-table th:nth-child(8),.topv-table td:nth-child(8){display:none}}';
    document.head.appendChild(s);
  }

  AMX.section('topvendeurs', {
    titre: 'Top vendeurs', icone: 'inventaire', ordre: 22,
    visible: function () { return AMX.perm('ficheAchat') || AMX.perm('changerStatut') || AMX.perm('modifierMontants') || AMX.estAdmin(); },
    monter: function (conteneur, ctx) { return new VueTop(conteneur, ctx); }
  });
  AMX.topVendeurs = { charger: charger, parModele: parModele, vider: function () { cache = {}; } };
})();
