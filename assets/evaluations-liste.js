/* =========================================================================
   Inventaire › Occasion › Évaluations — la liste de toutes les évaluations, façon Torque (9 décembre 2026)

   Maxime : « regarde à quel point Torque est bien disposé comparativement avec nous, les différentes vues, la globalité,
   la facilité de recherche (dealer.torquemanagement.ca › Liste des évaluations) ; je veux que tu changes notre modèle ».

   Ce que Torque fait bien, repris ici :
     - une seule page avec TOUTES les évaluations, les onglets de statut en haut avec leur nombre ;
     - trois vues d'un clic : Cartes (grande photo, statut, nombre de photos, année-modèle, version, km en gros, NIV,
       client, conseiller, évaluateur, valeur client et valeur interne, boutons), Liste (tableau, colonnes au choix)
       et Statistiques (total, en attente, repris, perdus, look-to-book, top modèles repris et perdus, par conseiller,
       par évaluateur) ;
     - un panneau de filtres à droite : période, conseiller, évaluateur, marque, modèle, provenance, type de client,
       transaction, « en inventaire », « NIV en double », « avec un client », Réinitialiser ;
     - le tri (date, valeur, km, année) et une recherche qui trouve NIV, client, téléphone, modèle, conseiller.
   Ce que nous gardons de plus : « À vous » (les demandes qui attendent votre geste) en bande au-dessus, la concession
   choisie en haut du site, les montants cachés à qui ne voit pas les coûts.

   Données : GET ?evaluations=1 (le registre, MARCHE_registre — même lecture que l'ancien Registre, copie locale gz),
   AMX.evalDemandes (bande À vous), AMX.inventaire.tout() (en inventaire), AMX.photosVehicule (photos, au défilement).
   Rien d'écrit : un clic ouvre l'évaluation (Inventaire › Évaluations › Évaluer un véhicule).
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, I = AMX.icones;

  var STATUTS = (AMX.evalListes && AMX.evalListes.statuts) || [];
  var REPRIS = { repris: 1, reprisWholesale: 1, wholesale: 1, depot: 1, inventaire: 1 };
  var FINAUX = { repris: 1, reprisWholesale: 1, wholesale: 1, depot: 1, inventaire: 1, perdu: 1 };
  var ONGLETS = [
    { id: '', titre: 'Toutes', test: function () { return true; } },
    { id: 'attente', titre: 'En attente', test: function (r) { var s = st(r); return s === 'attente' || s === 'client'; } },
    { id: 'complete', titre: 'Complété / relance', test: function (r) { return st(r) === 'complete'; } },
    { id: 'relancer', titre: 'À relancer', ton: 'ambre', test: function (r) { return aRelancer(r); } },
    { id: 'echue', titre: 'Valeur échue', ton: 'rouge', test: function (r) { var v = validite(r); return !!(v && v.echue); } },
    { id: 'repris', titre: 'Repris', ton: 'vert', test: function (r) { return !!REPRIS[st(r)]; } },
    { id: 'perdu', titre: 'Perdu', ton: 'rouge', test: function (r) { return st(r) === 'perdu'; } },
    { id: 'aucun', titre: 'Sans suivi', test: function (r) { return !st(r); } }
  ];
  var PERIODES = [['7', '7 derniers jours'], ['30', '30 derniers jours'], ['90', '90 derniers jours'], ['180', '6 derniers mois'], ['annee', 'Cette année'], ['tout', 'Toutes les dates']];
  var TRIS = [['date', 'Date (récente)'], ['dateA', 'Date (ancienne)'], ['valeur', 'Valeur client (haute)'], ['km', 'Kilométrage (bas)'], ['annee', 'Année (récente)']];
  var COLONNES = [['date', 'Date'], ['vehicule', 'Véhicule'], ['client', 'Client'], ['conseiller', 'Conseiller'], ['evaluateur', 'Évaluateur'], ['valeurs', 'Valeurs'], ['statut', 'Statut'], ['validite', 'Validité'], ['concession', 'Concession']];
  var MARQUES_CIE = { STM: ['CHEVROLET', 'GMC', 'BUICK', 'CADILLAC'], HAWKS: ['CHEVROLET', 'GMC', 'BUICK', 'CADILLAC'], BMW: ['BMW', 'MINI'], VW: ['VOLKSWAGEN'], HYUNDAI: ['HYUNDAI'] };
  var PAR_PAGE = 36;

  function st(r) { return (r.suivi && r.suivi.statut) || ''; }
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function aRelancer(r) { var su = r.suivi; return !!(su && su.relanceLe && !FINAUX[su.statut] && String(su.relanceLe).slice(0, 10) <= aujourdhui()); }
  /* 9 déc. (KBB ICO, Cox) : une valeur donnée vaut VALIDITE_J jours. Échue sans résultat (ni repris, ni perdu) = client à rappeler. */
  var VALIDITE_J = 7;
  function validite(r) {
    var su = r.suivi || {};
    if (FINAUX[su.statut]) return null;
    if (!su.client && !su.valeurClient && r.statut !== 'enregistree') return null;
    var t = new Date(r.enregistreLe || r.dateMaj).getTime(); if (isNaN(t)) return null;
    var reste = Math.ceil((t + VALIDITE_J * 86400000 - Date.now()) / 86400000);
    return { reste: reste, echue: reste < 0, fin: new Date(t + VALIDITE_J * 86400000) };
  }
  function texteValidite(v) {
    if (!v) return '';
    if (v.echue) return 'Valeur échue depuis ' + (-v.reste) + ' j';
    return v.reste === 0 ? 'Valeur échue ce soir' : 'Valeur valide encore ' + v.reste + ' j';
  }
  function statut(cle) { return STATUTS.filter(function (s) { return s[0] === cle; })[0] || null; }
  function nombre(v) { if (v === null || v === undefined || v === '') return null; var n = Number(String(v).replace(/[^\d.,-]/g, '').replace(',', '.')); return isNaN(n) ? null : n; }
  function argent(v) { var n = nombre(v); return n === null ? '—' : AMX.fmtArgent(n); }
  function kmTexte(v) { var n = nombre(v); return n === null ? '' : Math.round(n).toLocaleString('fr-CA') + ' km'; }
  function concessionDe(r) { return (r.concession && AMX.CONCESSIONS_TOUTES[r.concession]) ? r.concession : 'stemarie'; }
  function cieDe(r) { return AMX.CONCESSION_COMPAGNIE[concessionDe(r)] || ''; }
  function nomPersonne(x) { x = String(x || ''); if (x.indexOf('@') < 0) return x; var p = x.split('@')[0].replace(/[._-]+/g, ' '); return p.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function evaluateur(r) { return nomPersonne(r.enregistrePar || r.par || ''); }
  function vehicule(r) { return [r.annee, r.marque, r.modele].filter(Boolean).join(' ') || r.vin || 'Véhicule'; }
  function marqueMaj(r) { return String(r.marque || '').trim().toUpperCase(); }
  function valeurClient(r) { return r.suivi ? nombre(r.suivi.valeurClient) : null; }
  function debutPeriode(p) {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    if (p === 'tout') return 0;
    if (p === 'annee') return new Date(d.getFullYear(), 0, 1).getTime();
    return d.getTime() - (Number(p) - 1) * 86400000;
  }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ------------------------------ Photos (au défilement) ------------------------------ */
  var PHOTOS = {};
  function photosDe(vin) {
    if (!PHOTOS[vin]) PHOTOS[vin] = AMX.photosVehicule ? AMX.photosVehicule(vin).catch(function () { return []; }) : Promise.resolve([]);
    return PHOTOS[vin];
  }
  var observateur = null;
  function observer(el, faire) {
    if (!('IntersectionObserver' in window)) { faire(); return; }
    if (!observateur) observateur = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) { if (e.isIntersecting && e.target.__faire) { var f = e.target.__faire; e.target.__faire = null; observateur.unobserve(e.target); f(); } });
    }, { rootMargin: '300px' });
    el.__faire = faire; observateur.observe(el);
  }
  function zonePhoto(r, grande) {
    var vin = String(r.vin || '').toUpperCase();
    var logo = AMX.logoMarque ? AMX.logoMarque(r.marque, grande ? '' : 'petit') : h('span');
    var el = h('div.evl-photo' + (grande ? '' : '.mini'), [h('div.evl-logo', [logo])]);
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return el;
    observer(el, function () {
      photosDe(vin).then(function (l) {
        if (!l || !l.length) return;
        var img = h('img', { src: grande ? (l[0].url || l[0].vignette) : (l[0].vignette || l[0].url), alt: vehicule(r), loading: 'lazy' });
        img.addEventListener('load', function () { if (img.naturalWidth > 1) el.classList.add('avec'); else img.remove(); });
        img.addEventListener('error', function () { img.remove(); });
        el.insertBefore(img, el.firstChild);
        if (grande) {
          var nb = h('button.evl-nb', { type: 'button', title: 'Voir les photos', html: I.camera ? I.camera + '<span>' + l.length + '</span>' : '📷 ' + l.length });
          nb.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); AMX.galerie(l.map(function (x) { return { url: x.url, angle: x.angle }; }), 0); });
          el.appendChild(nb);
        }
      });
    });
    return el;
  }

  /* ------------------------------ Vue ------------------------------ */
  function Vue(conteneur, ctx) {
    var self = this;
    injecterCss();
    this.n2 = !!(AMX.ui2 && AMX.ui2());   // nouvelle disposition (20 déc.), même modèle qu'Occasion et le Livre des ventes
    if (this.n2) cssEvl2();
    this.cleVue = this.n2 ? 'evl_vue2' : 'evl_vue';
    this.liste = null; this.erreur = ''; this.refus = ''; this.gen = 0; this.page = 1;
    this.onglet = ''; this.recherche = '';
    this.vue = AMX.memo.lire(this.cleVue, this.n2 ? 'liste' : 'cartes'); if (['cartes', 'liste', 'stats'].indexOf(this.vue) < 0) this.vue = this.n2 ? 'liste' : 'cartes';
    this.tri = AMX.memo.lire('evl_tri', 'date'); if (!TRIS.some(function (t) { return t[0] === self.tri; })) this.tri = 'date';
    this.cols = AMX.memo.lire('evl_cols', null) || COLONNES.map(function (c) { return c[0]; });
    this.f = this.filtresVides(); var fm = AMX.memo.lire('evl_filtres', null); if (fm && typeof fm === 'object') Object.keys(this.f).forEach(function (k) { if (fm[k] !== undefined) self.f[k] = fm[k]; });
    this.panneau = AMX.memo.lire('evl_panneau', window.innerWidth >= 1200 ? '1' : '0') === '1' && !this.n2;
    this.concession = AMX.COMPAGNIE_CONCESSION[AMX.compagnieChoisie('evaluations')] || '';
    if (this.concession && !AMX.concessionsPour('evaluations')[this.concession]) this.concession = '';
    this.construire();
    conteneur.appendChild(this.el);
    this.appliquerParams(ctx);
    this.surCompagnie = function () { var k = AMX.COMPAGNIE_CONCESSION[AMX.compagnieChoisie('evaluations')] || ''; if (k !== self.concession) { self.concession = k; self.page = 1; self.rendre(); } };
    this.surDemandes = function () { self.rendreBande(); };
    this.surInventaire = function () { self.indexInventaire(); if (self.f.inventaire) self.rendre(); };
    document.addEventListener('amx:compagnie', this.surCompagnie);
    document.addEventListener('amx:evalDemandes', this.surDemandes);
    document.addEventListener('amx:inventaire', this.surInventaire);
    this.charger(false);
    if (AMX.evalDemandes && AMX.evalDemandes.charger) AMX.evalDemandes.charger().then(function () { self.rendreBande(); }).catch(function () {});
    if (AMX.inventaire && AMX.inventaire.tout) AMX.inventaire.tout().then(function () { self.indexInventaire(); if (self.f.inventaire) self.rendre(); }).catch(function () {});
    if (AMX.carfax && AMX.carfax.charger) AMX.carfax.charger().catch(function () {});
    AMX.get({ ventes: 1, mois: 'tout', leger: 1 }, { discret: true, secours: false }).then(function (d) { if (d && Array.isArray(d.ventes)) { self.ventes = d.ventes; if (self.vue === 'stats') self.rafraichir(); } }).catch(function () {});
  }
  Vue.prototype.demonter = function () {
    this.gen++;
    document.removeEventListener('amx:compagnie', this.surCompagnie);
    document.removeEventListener('amx:evalDemandes', this.surDemandes);
    document.removeEventListener('amx:inventaire', this.surInventaire);
  };
  Vue.prototype.naviguer = function (ctx) { if (this.appliquerParams(ctx)) this.rendre(); };
  Vue.prototype.appliquerParams = function (ctx) {
    var p = (ctx && ctx.params) || {}, change = false;
    if (p.suivi !== undefined) { var s = p.suivi === 'relancer' ? 'relancer' : p.suivi; if (ONGLETS.some(function (o) { return o.id === s; }) && s !== this.onglet) { this.onglet = s; change = true; } }
    if (p.q !== undefined && p.q !== this.recherche) { this.recherche = String(p.q); this.elRecherche.value = this.recherche; change = true; }
    return change;
  };
  Vue.prototype.filtresVides = function () { return { periode: '180', conseiller: '', evaluateur: '', marque: '', modele: '', origine: '', typeClient: '', transaction: '', inventaire: false, double: false, client: false }; };
  Vue.prototype.nbFiltres = function () { var v = this.filtresVides(), f = this.f; return Object.keys(v).filter(function (k) { return f[k] !== v[k]; }).length; };
  Vue.prototype.memoriser = function () { AMX.memo.ecrire('evl_filtres', this.f); };

  Vue.prototype.construire = function () {
    var self = this;
    this.elEtat = h('p.evl-etat', { text: 'Chargement des évaluations…' });
    var nouvelle = h('button.btn.primaire', { type: 'button', html: I.plus + '<span>Nouvelle évaluation</span>', onclick: function () {
      if (AMX.evalDemandes && AMX.evalDemandes.demander) AMX.evalDemandes.demander({}); else AMX.aller('inventaire', 'evaluations', { vue: 'evaluation' });
    } });
    var sans = h('button.btn', { type: 'button', html: I.recherche + '<span>Évaluation sans enregistrer</span>', onclick: function () { AMX.aller('inventaire', 'evaluations', { vue: 'evaluation', rapide: 1 }); } });
    var menu = AMX.menuActions([
      { texte: 'Rafraîchir', action: function () { self.charger(true); } },
      { texte: 'Exporter Excel', action: function () { self.exporter(); } },
      { texte: 'Demandes d\'évaluation en cours', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'demandes' }); } },
      { texte: 'Évaluer un véhicule (sans demande)', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'evaluation' }); } },
      { texte: 'Registre détaillé (marché, Canada / É.-U.)', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'evaluations' }); } },
      { texte: 'Archive Torque', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'torque' }); } }
    ]);
    var entete = h('div.entete-page', [
      h('div', { style: { minWidth: 0 } }, [h('h1', 'Évaluations'), this.elEtat]),
      h('div.actions', [menu, sans, nouvelle])
    ]);
    this.elCies = h('div.barre-cies');
    this.elBande = h('div.evl-bande');
    this.elOnglets = h('div.evl-onglets', { role: 'tablist', 'aria-label': 'Statut de l\'évaluation' });
    // Barre d'outils : recherche · tri · vues · filtres
    this.elRecherche = h('input.saisie.evl-recherche', { type: 'search', placeholder: 'Chercher : NIV, client, téléphone, modèle, conseiller…', autocomplete: 'off', 'aria-label': 'Chercher une évaluation',
      oninput: AMX.debounce(function (e) { self.recherche = e.target.value; self.page = 1; self.rafraichir(); }, 150) });
    this.elTri = h('select.saisie.evl-tri', { 'aria-label': 'Trier' }, TRIS.map(function (t) { return h('option', { value: t[0], selected: t[0] === self.tri ? true : undefined, text: 'Tri : ' + t[1] }); }));
    this.elTri.addEventListener('change', function () { self.tri = self.elTri.value; AMX.memo.ecrire('evl_tri', self.tri); self.page = 1; self.rafraichir(); });
    this.elVues = h('div.segment.evl-vues', { role: 'group', 'aria-label': 'Vue' });
    this.btnFiltres = h('button.btn.evl-btn-filtres', { type: 'button', onclick: function () { self.panneau = !self.panneau; if (!self.n2) AMX.memo.ecrire('evl_panneau', self.panneau ? '1' : '0'); self.majPanneau(); } });
    this.btnCols = h('div.evl-cols');
    this.elMesVues = h('div.evl-mesvues');
    var outils = h('div.evl-outils', [h('div.recherche.evl-cherche', [h('span', { html: I.recherche }), this.elRecherche]), this.elMesVues, this.elTri, this.elVues, this.btnCols, this.btnFiltres]);
    this.elPortee = h('div.portee-chiffres');
    this.elCorps = h('div.evl-corps');
    this.elPlus = h('div.evl-plus');
    this.elFiltres = h('aside.evl-panneau', { 'aria-label': 'Filtrer les évaluations' });
    this.elGrille = h('div.evl-grille', [h('div.evl-principal', [this.elOnglets, outils, this.elPortee, this.elCorps, this.elPlus]), this.elFiltres]);
    this.el = h('div.page.evl-page', [entete, this.elCies, this.elBande, this.elGrille]);
    if (this.n2) this.disposer2(entete);
    this.rendreVues();
    this.rendreMesVues();
    this.majPanneau();
  };

  Vue.prototype.rendreVues = function () {
    var self = this; AMX.vider(this.elVues);
    (this.n2 ? [['liste', 'Liste', ''], ['cartes', 'Photos', ''], ['stats', 'Statistiques', '']] : [['cartes', 'Cartes', '▦'], ['liste', 'Liste', '☰'], ['stats', 'Statistiques', '▲']]).forEach(function (v) {
      self.elVues.appendChild(h('button' + (self.vue === v[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': self.vue === v[0] ? 'true' : 'false', title: v[1], html: '<span class="evl-ic" aria-hidden="true">' + v[2] + '</span><span>' + v[1] + '</span>',
        onclick: function () { self.vue = v[0]; AMX.memo.ecrire(self.cleVue, v[0]); self.page = 1; self.rendreVues(); self.rafraichir(); } }));
    });
    // « Informations à afficher » (vue Liste seulement)
    AMX.vider(this.btnCols);
    if (this.vue !== 'liste' || this.n2) return;
    var det = h('details.evl-choix', [h('summary.btn', { text: 'Colonnes' }), h('div.evl-choix-liste', COLONNES.map(function (c) {
      var cb = h('input', { type: 'checkbox', checked: self.cols.indexOf(c[0]) >= 0 ? true : undefined });
      cb.addEventListener('change', function () { self.cols = COLONNES.map(function (x) { return x[0]; }).filter(function (k) { return k === c[0] ? cb.checked : self.cols.indexOf(k) >= 0; }); AMX.memo.ecrire('evl_cols', self.cols); self.rafraichir(); });
      return h('label', [cb, h('span', { text: c[1] })]);
    }))]);
    this.btnCols.appendChild(det);
  };

  /* 9 déc. (Carbly, vAuto) : vues enregistrées — l'onglet, les filtres, la recherche, le tri et la vue, gardés sous un nom
     (sur l'appareil, par personne). */
  Vue.prototype.etatVue = function () { return { onglet: this.onglet, recherche: this.recherche, tri: this.tri, vue: this.vue, f: JSON.parse(JSON.stringify(this.f)) }; };
  Vue.prototype.appliquerVue = function (e) {
    var self = this; this.f = this.filtresVides(); Object.keys(this.f).forEach(function (k) { if (e.f && e.f[k] !== undefined) self.f[k] = e.f[k]; });
    this.onglet = e.onglet || ''; this.recherche = e.recherche || ''; this.elRecherche.value = this.recherche;
    if (e.tri) { this.tri = e.tri; this.elTri.value = e.tri; }
    if (e.vue) { this.vue = e.vue; AMX.memo.ecrire(this.cleVue, e.vue); }
    this.page = 1; this.memoriser(); this.rendreVues(); this.majPanneau(); this.rafraichir();
  };
  Vue.prototype.rendreMesVues = function () {
    var self = this, el = this.elMesVues; AMX.vider(el);
    var vues = AMX.memo.lire('evl_mesvues', []) || [];
    var det = h('details.evl-choix', [h('summary.btn', { html: '★ <span>Mes vues' + (vues.length ? ' (' + vues.length + ')' : '') + '</span>' })]);
    var liste = h('div.evl-choix-liste.evl-vues-liste');
    vues.forEach(function (v, i) {
      liste.appendChild(h('div.evl-vue-ligne', [
        h('button.evl-vue-nom', { type: 'button', text: v.nom, onclick: function () { det.open = false; self.appliquerVue(v.etat || {}); } }),
        h('button.evl-vue-x', { type: 'button', title: 'Retirer cette vue', text: '×', onclick: function () { vues.splice(i, 1); AMX.memo.ecrire('evl_mesvues', vues); self.rendreMesVues(); } })
      ]));
    });
    if (!vues.length) liste.appendChild(h('p.doux', { text: 'Aucune vue. Choisissez vos filtres, puis enregistrez-les ici.' }));
    liste.appendChild(h('button.btn.petit.primaire', { type: 'button', text: '+ Enregistrer la vue actuelle', onclick: function () { det.open = false; self.enregistrerVue(); } }));
    det.appendChild(liste); el.appendChild(det);
  };
  Vue.prototype.enregistrerVue = function () {
    var self = this;
    var nomDefaut = [(ONGLETS.filter(function (o) { return o.id === self.onglet; })[0] || {}).titre, this.f.conseiller, this.f.evaluateur, this.f.marque, this.recherche].filter(Boolean).join(' · ') || 'Ma vue';
    var champ = h('input.saisie', { type: 'text', value: nomDefaut, maxlength: '60', 'aria-label': 'Nom de la vue' });
    AMX.modale({ titre: 'Enregistrer cette vue', corps: h('div', [h('p', { text: 'Le statut, les filtres, la recherche, le tri et la vue actuels seront gardés sous ce nom, sur cet appareil.' }), champ]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
        var nom = champ.value.trim(); if (!nom) { champ.focus(); return false; }
        var vues = (AMX.memo.lire('evl_mesvues', []) || []).filter(function (v) { return v.nom !== nom; });
        vues.push({ nom: nom, etat: self.etatVue() }); if (vues.length > 20) vues = vues.slice(-20);
        AMX.memo.ecrire('evl_mesvues', vues); self.rendreMesVues(); AMX.toast('Vue « ' + nom + ' » enregistrée', 'ok');
      } }] });
    setTimeout(function () { champ.focus(); champ.select(); }, 50);
  };
  Vue.prototype.majPanneau = function () {
    if (this.n2) {
      var nf = this.nbFiltres();
      this.elFiltres.hidden = !this.panneau;
      this.btnFiltres.textContent = 'Filtres' + (nf ? ' · ' + nf : '');
      this.btnFiltres.classList.toggle('actif', nf > 0 || this.panneau);
      this.btnFiltres.setAttribute('aria-expanded', this.panneau ? 'true' : 'false');
      return;
    }
    this.elGrille.classList.toggle('avec-panneau', !!this.panneau);
    var n = this.nbFiltres();
    this.btnFiltres.innerHTML = (I.filtre || '') + '<span>' + (this.panneau ? 'Cacher les filtres' : 'Filtres') + (n ? ' · ' + n : '') + '</span>';
    this.btnFiltres.classList.toggle('actif', n > 0);
  };

  Vue.prototype.charger = function (manuel) {
    var self = this, gen = ++this.gen;
    var appliquer = function (d, copieLe) { self.liste = d.evaluations || []; self.copieLe = copieLe || 0; self.erreur = ''; self.refus = ''; self.indexDoubles(); self.rendre(); };
    if (!this.liste && AMX.cacheLocal && AMX.cacheLocal.lireGz) {
      AMX.cacheLocal.lireGz('evaluations', 7 * 86400000).then(function (o) { if (gen !== self.gen || self.liste || !o || !o.donnees || !Array.isArray(o.donnees.evaluations)) return; appliquer(o.donnees, o.quand); }).catch(function () {});
    }
    return AMX.get({ evaluations: 1 }, { copie: 'evaluations', secours: false }).then(function (d) {
      if (gen !== self.gen) return;
      if (d && d.refuse) { self.refus = d.erreur || 'Accès refusé.'; self.liste = null; self.rendre(); return; }
      if (!d || !d.ok) throw new Error((d && (d.erreur || d.message)) || 'Réponse inattendue du serveur');
      appliquer(d, 0);
      if (manuel) AMX.toast('Évaluations à jour — ' + self.liste.length, 'ok');
    }).catch(function (e) {
      if (gen !== self.gen) return;
      self.erreur = AMX.erreurTexte(e); self.rendre();
      if (!self.liste) AMX.toast('Impossible de charger les évaluations — ' + self.erreur, 'erreur');
    });
  };
  Vue.prototype.indexDoubles = function () { var c = {}; (this.liste || []).forEach(function (r) { var v = String(r.vin || '').toUpperCase(); if (v) c[v] = (c[v] || 0) + 1; }); this.doubles = c; };
  Vue.prototype.indexInventaire = function () {
    var idx = {}, partis = { arrive: 1, comptabilise: 1, transit: 1, manheimpa: 1 };
    try { (AMX.inventaire.enCache ? [].concat(AMX.inventaire.enCache('US') || [], AMX.inventaire.enCache('CAN') || [], AMX.inventaire.enCache('DETAIL') || []) : []).forEach(function (v) { if (v.vin && !partis[v.statut]) idx[String(v.vin).toUpperCase()] = v; }); } catch (e) {}
    this.inv = idx;
  };

  /** Un filtre passe ? `sauf` ignore un filtre (pour compter les onglets et les choix avec les autres filtres). */
  Vue.prototype.garde = function (r, sauf) {
    var f = this.f;
    if (sauf !== 'concession' && this.concession && concessionDe(r) !== this.concession) return false;
    if (sauf !== 'periode') { var t = new Date(r.dateMaj).getTime(); if (!(isNaN(t) || t >= debutPeriode(f.periode))) return false; }
    if (sauf !== 'onglet' && this.onglet) { var o = ONGLETS.filter(function (x) { return x.id === this.onglet; }, this)[0]; if (o && !o.test(r)) return false; }
    var su = r.suivi || {};
    if (sauf !== 'conseiller' && f.conseiller && (su.conseiller || '') !== f.conseiller) return false;
    if (sauf !== 'evaluateur' && f.evaluateur && evaluateur(r) !== f.evaluateur) return false;
    if (sauf !== 'marque' && f.marque && marqueMaj(r) !== f.marque) return false;
    if (sauf !== 'modele' && f.modele && String(r.modele || '') !== f.modele) return false;
    if (sauf !== 'origine' && f.origine && (su.origine || '') !== f.origine) return false;
    if (sauf !== 'typeClient' && f.typeClient && (su.typeClient || '') !== f.typeClient) return false;
    if (sauf !== 'transaction' && f.transaction && (su.transaction || '') !== f.transaction) return false;
    if (sauf !== 'client' && f.client && !su.client) return false;
    if (sauf !== 'inventaire' && f.inventaire && !(this.inv && this.inv[String(r.vin || '').toUpperCase()])) return false;
    if (sauf !== 'double' && f.double && !((this.doubles || {})[String(r.vin || '').toUpperCase()] > 1)) return false;
    if (sauf !== 'recherche' && this.recherche.trim()) {
      var champs = [r.vin, r.marque, r.modele, r.version, r.annee, evaluateur(r), su.client, su.telephone, String(su.telephone || '').replace(/\D/g, ''), su.courriel, su.conseiller, AMX.CONCESSIONS_TOUTES[concessionDe(r)]];
      if (AMX.correspond ? !AMX.correspond(champs, this.recherche) : champs.join(' ').toUpperCase().indexOf(this.recherche.trim().toUpperCase()) < 0) return false;
    }
    return true;
  };
  Vue.prototype.filtrees = function (sauf) { var self = this; return (this.liste || []).filter(function (r) { return self.garde(r, sauf); }); };
  Vue.prototype.trier = function (l) {
    var t = this.tri, d = function (r) { var x = new Date(r.dateMaj).getTime(); return isNaN(x) ? 0 : x; };
    var cmp = {
      date: function (a, b) { return d(b) - d(a); },
      dateA: function (a, b) { return d(a) - d(b); },
      valeur: function (a, b) { return (valeurClient(b) || nombre(b.prixPaye) || 0) - (valeurClient(a) || nombre(a.prixPaye) || 0); },
      km: function (a, b) { var x = nombre(a.km), y = nombre(b.km); return (x === null ? 1e9 : x) - (y === null ? 1e9 : y); },
      annee: function (a, b) { return (Number(b.annee) || 0) - (Number(a.annee) || 0) || d(b) - d(a); }
    }[t] || function () { return 0; };
    return l.slice().sort(cmp);
  };

  Vue.prototype.rendre = function () {
    var self = this;
    if (this.refus) { this.elEtat.textContent = this.refus; AMX.vider(this.elCorps).appendChild(h('div.vide', [h('h3', 'Accès non autorisé'), h('div', { text: this.refus })])); return; }
    if (!this.liste) { this.elEtat.textContent = this.erreur ? 'Serveur injoignable : ' + this.erreur : 'Chargement des évaluations…'; if (!this.erreur && !this.elCorps.firstChild) this.elCorps.appendChild(AMX.chargeur('Évaluations')); return; }
    AMX.barreConcessions(this.elCies, { domaine: 'evaluations', valeur: AMX.CONCESSION_COMPAGNIE[this.concession] || '',
      compte: function (c) { var cle = AMX.COMPAGNIE_CONCESSION[c] || ''; return String(self.filtrees('concession').filter(function (r) { return !cle || concessionDe(r) === cle; }).length); },
      onchange: function (c) { self.concession = AMX.COMPAGNIE_CONCESSION[c] || ''; self.page = 1; self.rendre(); } });
    this.rendreBande();
    this.rafraichir();
  };

  var A_VOUS_MAX = 4;
  function blocAVous(l) {
    var D = AMX.evalDemandes;
    var lignes = l.slice(0, A_VOUS_MAX).map(function (x) {
      var g = D.gesteDe ? D.gesteDe(x) : null, ouvrir = function () { D.ouvrir ? D.ouvrir(x) : AMX.aller('inventaire', 'evaluations', { vue: 'demandes', id: x.id }); };
      var titre = x.vehicule || [x.annee, x.marque, x.modele].filter(Boolean).join(' ') || x.vin || 'Véhicule';
      var sous = [D.etapeDe ? D.etapeDe(x) : '', kmTexte(x.km), x.vin ? String(x.vin).slice(-8) : '', x.client || x.demandeParNom || ''].filter(Boolean).join(' · ');
      return h('div.evl2-av-l', { role: 'button', tabindex: '0', title: 'Ouvrir', onclick: ouvrir, onkeydown: function (e) { if (e.key === 'Enter' && e.target === this) ouvrir(); } }, [
        zonePhoto({ vin: x.vin, marque: x.marque || String(x.vehicule || '').replace(/^\s*(19|20)\d\d\s+/, '').split(/\s+/)[0], annee: x.annee, modele: x.modele || x.vehicule }, false),
        h('div', [h('div.evl2-nom', { text: titre }), h('div.evl2-sous', { text: sous })]),
        h('button.btn' + (g ? '.primaire' : ''), { type: 'button', text: g ? g.texte : 'Ouvrir', onclick: function (e) { e.stopPropagation(); g ? g.faire() : ouvrir(); } })
      ]);
    });
    return h('section.evl2-avous', [h('div.evl2-av-tete', [h('h2', { text: 'À vous (' + l.length + ')' }),
      l.length > A_VOUS_MAX ? h('a', { href: AMX.lien('inventaire', 'evaluations', { vue: 'demandes' }), text: 'Voir les ' + l.length + ' ›' }) : null])].concat(lignes));
  }

  /** « À vous » : les demandes qui attendent mon geste (demandes-eval.js), en une bande cliquable. */
  Vue.prototype.rendreBande = function () {
    var el = this.elBande; AMX.vider(el);
    var D = AMX.evalDemandes; if (!D || !D.aFairePourMoi) return;
    var cie = AMX.compagnieChoisie('evaluations');
    var l = [];
    try { l = (D.aVous || D.aFairePourMoi)(cie) || []; } catch (e) { l = []; }
    if (this.n2) {
      /* 24 déc. (Maxime : « plus facile d'accéder à une évaluation quand on la voit ») : les demandes qui m'attendent sont ICI, avec leur bouton */
      if (l.length) el.appendChild(blocAVous(l));
      return;
    }
    if (!l.length) return;
    el.appendChild(h('a.evl-avous', { href: AMX.lien('inventaire', 'evaluations', { vue: 'demandes' }) }, [
      h('span.evl-avous-n', { text: String(l.length) }),
      h('span.evl-avous-t', [h('b', { text: 'À vous : ' + l.length + ' demande' + (l.length > 1 ? 's' : '') + ' d\'évaluation' }),
        h('span', { text: ' — ' + l.slice(0, 3).map(function (x) { return x.vehicule || x.vin || ''; }).filter(Boolean).join(' · ') + (l.length > 3 ? '…' : '') })]),
      h('span.evl-avous-go', { text: 'Ouvrir ›' })
    ]));
  };

  Vue.prototype.rafraichir = function () {
    var self = this;
    if (!this.liste) return;
    // Onglets de statut, comptés avec les autres filtres
    var base = this.filtrees('onglet');
    if (this.n2) this.rendreTuiles2(base); else AMX.vider(this.elOnglets);
    if (!this.n2) ONGLETS.forEach(function (o) {
      var n = base.filter(o.test).length, actif = self.onglet === o.id;
      if (!n && !actif && o.id) return;
      self.elOnglets.appendChild(h('button.evl-onglet' + (actif ? '.actif' : '') + (o.ton ? '.' + o.ton : ''), { type: 'button', role: 'tab', 'aria-selected': actif ? 'true' : 'false',
        onclick: function () { self.onglet = o.id; self.page = 1; self.rafraichir(); } }, [h('span', { text: o.titre }), h('b', { text: String(n) })]));
    });
    this.rendreFiltres();
    var lignes = this.trier(this.filtrees());
    var nomCie = this.concession ? (AMX.CONCESSIONS_TOUTES[this.concession] || this.concession) : 'toutes les concessions';
    this.elEtat.textContent = (this.copieLe ? 'Copie du ' + AMX.copieTexte(this.copieLe) + ' — mise à jour en cours… · ' : '') + this.liste.length + ' évaluations au total · ' + nomCie;
    var filtres = [];
    var per = PERIODES.filter(function (p) { return p[0] === self.f.periode; })[0]; if (per && self.f.periode !== 'tout') filtres.push(per[1]);
    if (this.onglet) filtres.push((ONGLETS.filter(function (o) { return o.id === self.onglet; })[0] || {}).titre);
    ['conseiller', 'evaluateur', 'marque', 'modele', 'origine', 'typeClient'].forEach(function (k) { if (self.f[k]) filtres.push(self.f[k]); });
    if (this.f.transaction) filtres.push(this.f.transaction === 'achat' ? 'Achat seulement' : 'Échange');
    if (this.f.inventaire) filtres.push('En inventaire'); if (this.f.double) filtres.push('NIV en double'); if (this.f.client) filtres.push('Avec un client');
    if (this.recherche.trim()) filtres.push('« ' + this.recherche.trim() + ' »');
    AMX.porteeChiffres(this.elPortee, { n: lignes.length, unite: ['évaluation', 'évaluations'], contexte: [nomCie], filtres: filtres, effacer: function () { self.reinitialiser(); } });
    AMX.vider(this.elCorps); AMX.vider(this.elPlus);
    if (this.vue === 'stats') { this.rendreStats(lignes); return; }
    if (!lignes.length) { this.elCorps.appendChild(h('div.vide', [h('h3', 'Aucune évaluation'), h('div', { text: 'Aucune évaluation ne correspond à ces filtres.' })])); return; }
    var montrer = lignes.slice(0, this.page * PAR_PAGE);
    if (this.vue === 'liste') { if (this.n2) this.rendreListe2(montrer); else this.rendreListe(montrer); } else this.rendreCartes(montrer);
    if (lignes.length > montrer.length) {
      this.elPlus.appendChild(h('button.btn', { type: 'button', text: 'Afficher ' + Math.min(PAR_PAGE, lignes.length - montrer.length) + ' de plus (' + (lignes.length - montrer.length) + ' restantes)',
        onclick: function () { self.page++; self.rafraichir(); } }));
    }
  };
  Vue.prototype.reinitialiser = function () {
    this.f = this.filtresVides(); this.onglet = ''; this.recherche = ''; this.elRecherche.value = ''; this.page = 1; this.memoriser(); this.majPanneau(); this.rafraichir();
  };

  /* ------------------------------ Panneau des filtres ------------------------------ */
  Vue.prototype.rendreFiltres = function () {
    var self = this, el = this.elFiltres; AMX.vider(el);
    var choix = function (cle, libelle, valeurs, nomDe) {
      var comptes = {}; self.filtrees(cle).forEach(function (r) { var v = valeurs(r); if (v) comptes[v] = (comptes[v] || 0) + 1; });
      if (self.f[cle] && !comptes[self.f[cle]]) comptes[self.f[cle]] = 0;
      var cles = Object.keys(comptes).sort(function (a, b) { return String(nomDe ? nomDe(a) : a).localeCompare(String(nomDe ? nomDe(b) : b), 'fr'); });
      var s = h('select.saisie', { 'aria-label': libelle }, [h('option', { value: '', text: 'Tous' })].concat(cles.map(function (k) { return h('option', { value: k, selected: k === self.f[cle] ? true : undefined, text: (nomDe ? nomDe(k) : k) + ' (' + comptes[k] + ')' }); })));
      s.addEventListener('change', function () { self.f[cle] = s.value; if (cle === 'marque') self.f.modele = ''; self.page = 1; self.memoriser(); self.majPanneau(); self.rafraichir(); });
      return h('label.evl-champ', [h('span', { text: libelle }), s]);
    };
    var bascule = function (cle, libelle) {
      var cb = h('input', { type: 'checkbox', checked: self.f[cle] ? true : undefined });
      cb.addEventListener('change', function () { self.f[cle] = cb.checked; self.page = 1; self.memoriser(); self.majPanneau(); self.rafraichir(); });
      return h('label.evl-bascule', [cb, h('span', { text: libelle })]);
    };
    var per = h('select.saisie', { 'aria-label': 'Période' }, PERIODES.map(function (p) { return h('option', { value: p[0], selected: p[0] === self.f.periode ? true : undefined, text: p[1] }); }));
    per.addEventListener('change', function () { self.f.periode = per.value; self.page = 1; self.memoriser(); self.majPanneau(); self.rafraichir(); });
    el.appendChild(h('div.evl-panneau-tete', [this.n2 ? this.elMesVues : h('h2', 'Filtrer les évaluations'), h('button.btn.petit', { type: 'button', text: 'Réinitialiser', onclick: function () { self.reinitialiser(); } })]));
    el.appendChild(h('label.evl-champ', [h('span', { text: 'Date' }), per]));
    el.appendChild(choix('conseiller', 'Conseiller', function (r) { return r.suivi && r.suivi.conseiller; }));
    el.appendChild(choix('evaluateur', 'Évaluateur', function (r) { return evaluateur(r); }));
    el.appendChild(choix('marque', 'Marque', function (r) { return marqueMaj(r); }, function (k) { return k.charAt(0) + k.slice(1).toLowerCase(); }));
    el.appendChild(choix('modele', 'Modèle', function (r) { return r.modele; }));
    el.appendChild(choix('origine', 'Provenance du client', function (r) { return r.suivi && r.suivi.origine; }));
    el.appendChild(choix('typeClient', 'Type de client', function (r) { return r.suivi && r.suivi.typeClient; }));
    el.appendChild(choix('transaction', 'Transaction', function (r) { return r.suivi && r.suivi.transaction; }, function (k) { return k === 'achat' ? 'Achat seulement' : (k === 'echange' ? 'Échange' : k); }));
    el.appendChild(h('div.evl-bascules', [bascule('inventaire', 'Véhicules en inventaire'), bascule('double', 'NIV en double'), bascule('client', 'Avec un client seulement')]));
  };

  /* ------------------------------ Cartes ------------------------------ */
  Vue.prototype.rendreCartes = function (lignes) {
    var self = this, couts = AMX.voitCouts ? AMX.voitCouts() : true;
    var grille = h('div.evl-cartes');
    lignes.forEach(function (r) { grille.appendChild(self.carte(r, couts)); });
    this.elCorps.appendChild(grille);
  };
  function pastilleStatut(r) {
    var s = statut(st(r));
    if (aRelancer(r)) return h('span.evl-statut.ambre', { text: 'À relancer' });
    if (!s) return h('span.evl-statut.gris', { text: r.statut === 'auto' ? 'Analyse auto' : 'Sans suivi' });
    return h('span.evl-statut.' + (REPRIS[s[0]] ? 'vert' : s[2]), { text: (REPRIS[s[0]] ? '✓ ' : '') + s[1] });
  }
  function lienEval(r) { return AMX.lien('inventaire', 'evaluations', { vue: 'evaluation', vin: r.vin }); }
  /* Réévaluation rapide (20 déc.) : reevaluation.js ; jamais pour un représentant. */
  function peutReeval() { return !!(AMX.reevaluation && AMX.reevaluation.peut()); }
  function reevaluer(vue, vin) { AMX.reevaluation.ouvrir(vin, { apres: function () { vue.charger(true); } }); }
  Vue.prototype.carte = function (r, couts) {
    var self = this, su = r.suivi || {}, vin = String(r.vin || '').toUpperCase();
    var photo = zonePhoto(r, true);
    photo.appendChild(pastilleStatut(r));
    if (this.inv && this.inv[vin]) photo.appendChild(h('span.evl-tag', { text: 'En inventaire' }));
    var valeurs = null;
    if (couts && (valeurClient(r) !== null || nombre(r.prixPaye) !== null)) {
      valeurs = h('div.evl-valeurs', [
        h('div', [h('span', { text: '$ Client' }), h('b', { text: argent(su.valeurClient) })]),
        h('div', [h('span', { text: '$ Interne' }), h('b', { text: argent(r.prixPaye) })])
      ]);
    }
    var ligne = function (lib, val, sous) { return val ? h('div.evl-info', [h('span', { text: lib }), h('b', { text: val }), sous ? h('small', { text: sous }) : null]) : null; };
    var corps = h('a.evl-carte-corps', { href: lienEval(r) }, [
      h('div.evl-titre', [h('div', [h('div.evl-veh', { text: [r.annee, r.marque, r.modele].filter(Boolean).join(' ') || 'Véhicule' }), r.version ? h('div.evl-version', { text: r.version }) : null]),
        AMX.logoMarque ? AMX.logoMarque(r.marque, 'petit') : null]),
      h('div.evl-km', { text: kmTexte(r.km) || '—' }),
      h('div.evl-niv', { text: vin || 'sans NIV' }),
      h('div.evl-date', { text: 'Modifiée le ' + (r.dateMaj ? AMX.fmtDate(r.dateMaj) : '—') + (this.concession ? '' : ' · ' + (AMX.CONCESSIONS_TOUTES[concessionDe(r)] || '')) }),
      h('div.evl-infos', [
        ligne('Client', su.client, [su.telephone, su.origine].filter(Boolean).join(' · ')),
        ligne('Conseiller', su.conseiller),
        ligne('Évaluateur', evaluateur(r))
      ]),
      valeurs,
      (function () { var v = validite(r); return v ? h('div.evl-valid' + (v.echue ? '.echue' : (v.reste <= 2 ? '.bientot' : '')), { text: texteValidite(v) }) : null; })()
    ]);
    var actions = h('div.evl-actions', [
      h('a.evl-act', { href: lienEval(r), title: 'Ouvrir l\'évaluation', html: (I.ouvrir || I.recherche) + '<span>Ouvrir</span>' }),
      h('button.evl-act', { type: 'button', title: 'Fiche d\'achat de ce véhicule', html: (I.achat || '') + '<span>Fiche d\'achat</span>', onclick: function () { AMX.aller('achat', '', { vin: vin, source: 'evaluation' }); } })
    ]);
    var val = validite(r);
    if (peutReeval()) actions.insertBefore(h('button.evl-act' + (val && val.echue ? '.rouge' : ''), { type: 'button', title: 'Réévaluation rapide : nouveau km, valeurs du jour (OpenLane, marché, É.-U.), sans refaire tout le processus', html: '<span>Réévaluer</span>', onclick: function () { reevaluer(self, vin); } }), actions.firstChild);
    else if (val && val.echue) actions.insertBefore(h('a.evl-act.rouge', { href: lienEval(r), title: 'Relire le marché et redonner une valeur', html: '<span>Réévaluer</span>' }), actions.firstChild);
    var cfx = AMX.carfax && AMX.carfax.lien ? AMX.carfax.lien(vin) : '';
    if (cfx) actions.appendChild(h('a.evl-act', { href: cfx, target: '_blank', rel: 'noopener', title: 'Rapport CARFAX', html: '<span>CARFAX</span>' }));
    if ((this.doubles || {})[vin] > 1) actions.appendChild(h('button.evl-act.ambre', { type: 'button', title: 'Ce NIV a été évalué plusieurs fois', text: this.doubles[vin] + ' évaluations', onclick: function () { self.recherche = vin; self.elRecherche.value = vin; self.onglet = ''; self.page = 1; self.rafraichir(); } }));
    return h('article.evl-carte' + (aRelancer(r) ? '.relancer' : ''), [h('a.evl-photo-lien', { href: lienEval(r), 'aria-label': 'Ouvrir l\'évaluation' }, [photo]), corps, actions]);
  };

  /* ------------------------------ Liste ------------------------------ */
  Vue.prototype.rendreListe = function (lignes) {
    var self = this, couts = AMX.voitCouts ? AMX.voitCouts() : true;
    var cols = COLONNES.filter(function (c) { return self.cols.indexOf(c[0]) >= 0 && (c[0] !== 'valeurs' || couts) && (c[0] !== 'concession' || !self.concession); });
    var cellule = {
      date: function (r) { return h('td.evl-c-date', { text: r.dateMaj ? AMX.fmtDate(r.dateMaj) : '—' }); },
      vehicule: function (r) { return h('td', [h('div.evl-c-veh', [zonePhoto(r, false), h('div', [h('b', { text: vehicule(r) }), r.version ? h('div.mini', { text: r.version }) : null, h('div.mini', { text: [kmTexte(r.km), r.vin].filter(Boolean).join(' · ') })])])]); },
      client: function (r) { var su = r.suivi || {}; return h('td', su.client ? [h('b', { text: su.client }), h('div.mini', { text: [su.telephone, su.origine].filter(Boolean).join(' · ') })] : [h('span.doux', { text: '—' })]); },
      conseiller: function (r) { return h('td', { text: (r.suivi && r.suivi.conseiller) || '—' }); },
      evaluateur: function (r) { return h('td', { text: evaluateur(r) || '—' }); },
      valeurs: function (r) { return h('td.num', [h('div', { text: 'Client : ' + argent(r.suivi && r.suivi.valeurClient) }), h('div.mini', { text: 'Interne : ' + argent(r.prixPaye) })]); },
      statut: function (r) { return h('td', [pastilleStatut(r)]); },
      validite: function (r) { var v = validite(r); return h('td', v ? [h('span.evl-valid' + (v.echue ? '.echue' : (v.reste <= 2 ? '.bientot' : '')), { text: texteValidite(v).replace('Valeur ', '') })] : [h('span.doux', { text: '—' })]); },
      concession: function (r) { return h('td', { text: AMX.CONCESSIONS_TOUTES[concessionDe(r)] || '' }); }
    };
    var corps = h('tbody', lignes.map(function (r) {
      var tr = h('tr.cliquable' + (aRelancer(r) ? '.relancer' : ''), { tabindex: '0', title: 'Ouvrir l\'évaluation' }, cols.map(function (c) { return cellule[c[0]](r); }));
      var ouvrir = function (e) { if (e.target.closest('a,button')) return; location.hash = lienEval(r).replace(/^.*#/, '#'); };
      tr.addEventListener('click', ouvrir); tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') ouvrir(e); });
      return tr;
    }));
    this.elCorps.appendChild(h('div.carte', [h('div.carte-corps.evl-table', [h('table.tableau', [h('thead', [h('tr', cols.map(function (c) { return h('th' + (c[0] === 'valeurs' ? '.num' : ''), { text: c[1] }); }))]), corps])])]));
  };


  /* ------------------------------ Nouvelle disposition (20 déc. 2026) ------------------------------
     Quatre grosses tuiles qui filtrent, « À vous » en une ligne, une seule rangée (recherche · suivi · tri · Filtres),
     puis la liste en grosses lignes. L'ancienne interface garde la page d'avant. */
  var TUILES2 = [['', 'Évaluations', 'toutes, avec ces filtres'], ['attente', 'En attente', 'pas encore réglées avec le client'],
    ['relancer', 'À relancer', 'la date de rappel est passée'], ['echue', 'Valeur échue', 'à réévaluer avant d\'acheter']];
  Vue.prototype.disposer2 = function (entete) {
    var self = this;
    this.el.classList.add('evl2');
    this.elTuiles2 = h('div.evl2-tuiles');
    this.elStatut2 = h('select.saisie.evl2-statut', { 'aria-label': 'Suivi du client' });
    this.elStatut2.addEventListener('change', function () { self.onglet = self.elStatut2.value; self.page = 1; self.rafraichir(); });
    AMX.vider(this.elTri); TRIS.forEach(function (t) { self.elTri.appendChild(h('option', { value: t[0], selected: t[0] === self.tri ? true : undefined, text: t[1] })); });
    this.elVues.className = 'evl2-vues';
    this.btnFiltres.className = 'btn evl2-filtres';
    this.elFiltres.className = 'evl-panneau evl2-pan';
    var rech = h('div.evl2-rech', [h('span', { html: I.recherche }), this.elRecherche]);
    AMX.vider(this.el);
    [entete, this.elCies, this.elBande, this.elTuiles2, h('div.evl2-rang', [rech, this.elStatut2, this.elTri, this.btnFiltres]), this.elFiltres,
      h('div.evl2-sous-rang', [this.elPortee, this.elVues]), this.elCorps, this.elPlus].forEach(function (x) { self.el.appendChild(x); });
  };
  Vue.prototype.rendreTuiles2 = function (base) {
    var self = this;
    AMX.vider(this.elTuiles2);
    TUILES2.forEach(function (t) {
      var o = ONGLETS.filter(function (x) { return x.id === t[0]; })[0]; if (!o) return;
      var n = base.filter(o.test).length, actif = self.onglet === t[0];
      self.elTuiles2.appendChild(h('button.evl2-tuile' + (actif ? '.choisie' : '') + (n && (t[0] === 'relancer' || t[0] === 'echue') ? '.ambre' : ''), { type: 'button', 'aria-label': t[1] + ' : ' + n,
        onclick: function () { self.onglet = actif ? '' : t[0]; self.page = 1; self.rafraichir(); } },
        [h('b', { text: n.toLocaleString('fr-CA') }), h('span', { text: t[1] }), h('small', { text: t[2] })]));
    });
    AMX.vider(this.elStatut2);
    ONGLETS.forEach(function (o) {
      var n = base.filter(o.test).length; if (!n && o.id && self.onglet !== o.id) return;
      self.elStatut2.appendChild(h('option', { value: o.id, selected: self.onglet === o.id ? true : undefined, text: (o.id ? o.titre : 'Tous les suivis') + ' (' + n + ')' }));
    });
  };
  Vue.prototype.rendreListe2 = function (lignes) {
    var self = this, couts = AMX.voitCouts ? AMX.voitCouts() : true;
    var el = h('div.evl2-liste' + (couts ? '' : '.sans-valeur'), [h('div.evl2-tetes', { 'aria-hidden': 'true' }, [h('span'), h('span', { text: 'Véhicule' }), h('span', { text: 'Client' }), h('span', { text: 'Évaluée' }), couts ? h('span.evl2-n', { text: 'Valeur' }) : null, h('span', { text: 'Suivi' }), h('span')])]);
    lignes.forEach(function (r) {
      var su = r.suivi || {}, v = validite(r), vin = String(r.vin || '').toUpperCase(), vc = valeurClient(r), vi = nombre(r.prixPaye);
      var nb = (self.doubles || {})[vin] || 0;
      var sousVeh = [r.version, kmTexte(r.km), vin ? vin.slice(-8) : ''].filter(Boolean).join(' · ');
      el.appendChild(h('a.evl2-ligne' + (aRelancer(r) ? '.relancer' : ''), { href: lienEval(r), title: 'Ouvrir l\'évaluation' }, [
        zonePhoto(r, false),
        h('div.evl2-veh', [h('div.evl2-nom', { text: vehicule(r) }), h('div.evl2-sous', { text: sousVeh }),
          (self.inv && self.inv[vin]) || nb > 1 ? h('div.evl2-sous.vert', { text: [self.inv && self.inv[vin] ? 'En inventaire' : '', nb > 1 ? nb + ' évaluations de ce NIV' : ''].filter(Boolean).join(' · ') }) : null]),
        h('div.evl2-cli', [h('div.evl2-nom2', { text: su.client || 'Sans client' , class: su.client ? '' : 'vide2' }), su.conseiller ? h('div.evl2-sous', { text: su.conseiller }) : null]),
        h('div.evl2-date', [h('div.evl2-nom2', { text: r.dateMaj ? AMX.fmtDate(r.dateMaj) : '—' }), h('div.evl2-sous', { text: [evaluateur(r), self.concession ? '' : (AMX.CONCESSIONS_TOUTES[concessionDe(r)] || '')].filter(Boolean).join(' · ') })]),
        couts ? h('div.evl2-n', [h('b', { text: vc !== null ? argent(vc) : argent(vi) }), vc !== null && vi !== null ? h('div.evl2-sous', { text: 'interne ' + argent(vi) }) : null]) : null,
        h('div.evl2-etat', [pastilleStatut(r), v ? h('div.evl2-sous' + (v.echue ? '.rouge' : (v.reste <= 2 ? '.ambre' : '')), { text: texteValidite(v) }) : null]),
        h('div.evl2-ouvre', [h('span.evl2-go', { text: 'Ouvrir ›' }),
          peutReeval() && vin.length === 17 ? h('span.evl2-reeval' + (v && v.echue ? '.rouge' : ''), { role: 'button', tabindex: '0', title: 'Réévaluation rapide', text: 'Réévaluer',
            onclick: function (e) { e.preventDefault(); e.stopPropagation(); reevaluer(self, vin); },
            onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); reevaluer(self, vin); } } }) : null])
      ]));
    });
    this.elCorps.appendChild(el);
  };
  function cssEvl2() {
    if (document.getElementById('css-evl2')) return;
    var P = 'html.ui2 .evl-page.evl2 ', s = document.createElement('style'); s.id = 'css-evl2';
    var regles = [
      ['.entete-page h1', 'font-size:30px;line-height:1.15'],
      ['.entete-page p', 'font-size:15px;color:#4B5563'],
      ['.entete-page .btn', 'height:44px;font-size:15px;border-radius:12px'],
      ['.evl2-tuiles', 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:8px 0 14px'],
      ['.evl2-tuile', 'background:#fff;border:2px solid transparent;border-radius:16px;padding:16px 20px;text-align:left;min-width:0;cursor:pointer;font:inherit;color:#141A1F'],
      ['.evl2-tuile:hover', 'border-color:#D5DBE1'],
      ['.evl2-ouvre', 'text-align:center'],
      ['.evl2-go', 'display:block;padding:9px 8px;border-radius:10px;border:1px solid #BFE0CD;background:#fff;color:#00652F;font-size:15px;font-weight:700;white-space:nowrap'],
      ['.evl2-ligne:hover .evl2-go', 'background:#008840;border-color:#008840;color:#fff'],
      ['.evl2-reeval', 'display:inline-block;margin-top:6px;font-size:14px;color:#4B5563;text-decoration:underline;text-underline-offset:3px;cursor:pointer'],
      ['.evl2-reeval.rouge', 'color:#B3261E;font-weight:600'],
      ['.evl2-avous', 'background:#fff;border-radius:16px;padding:6px 0;margin:0 0 14px;overflow:hidden'],
      ['.evl2-av-tete', 'display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:10px 16px 6px'],
      ['.evl2-av-tete h2', 'font-size:18px;margin:0;color:#141A1F'],
      ['.evl2-av-tete a', 'font-size:15px;font-weight:600;color:#00652F'],
      ['.evl2-av-l', 'display:grid;grid-template-columns:84px minmax(0,1fr) auto;gap:8px 16px;align-items:center;padding:10px 16px;border-top:1px solid #EDF0F3;cursor:pointer'],
      ['.evl2-av-l:hover', 'background:#F7F9FA'],
      ['.evl2-av-l > div', 'min-width:0'],
      ['.evl2-av-l .evl-photo.mini', 'width:84px;height:62px;border-radius:10px'],
      ['.evl2-av-l .btn', 'height:44px;font-size:15px;border-radius:12px'],
      ['.evl2-tuile.choisie', 'border-color:#008840'],
      ['.evl2-tuile b', 'display:block;font-size:34px;line-height:1.1;font-weight:700'],
      ['.evl2-tuile.ambre b', 'color:#955F10'],
      ['.evl2-tuile span', 'display:block;font-size:15px;font-weight:600;margin-top:4px'],
      ['.evl2-tuile small', 'display:block;font-size:14px;color:#4B5563;margin-top:2px'],
      ['.evl-bande', 'margin:0'],
      ['.evl2-regler', 'display:flex;flex-wrap:wrap;gap:6px 12px;font-size:15px;color:#4B5563;margin:0 2px 14px'],
      ['.evl2-regler span', 'font-weight:700;color:#141A1F'],
      ['.evl2-regler a', 'font-weight:600;color:#955F10;text-decoration:underline;text-underline-offset:3px'],
      ['.evl2-rang', 'display:flex;gap:10px;flex-wrap:wrap;margin:0 0 12px'],
      ['.evl2-rech', 'position:relative;flex:1 1 280px;min-width:0'],
      ['.evl2-rech > span', 'position:absolute;left:14px;top:13px;width:20px;height:20px;color:#5F6978;pointer-events:none;display:block'],
      ['.evl2-rech > span svg', 'width:20px;height:20px'],
      ['.evl2-rech input.saisie', 'width:100%;max-width:none;height:46px;font-size:16px;border-radius:12px;background:#fff;padding-left:44px;margin:0'],
      ['.evl2-rang > select.saisie', 'height:46px;font-size:15px;border-radius:12px;width:auto;max-width:240px;background-color:#fff;margin:0'],
      ['.evl2-rang > .btn', 'height:46px;font-size:15px;border-radius:12px;background:#fff;padding:0 18px'],
      ['.evl2-rang > .btn.actif', 'border-color:#008840;color:#00652F'],
      ['.evl2-pan', 'display:grid;position:static;width:auto;max-height:none;overflow:visible;background:#fff;border:0;border-radius:16px;box-shadow:none;padding:16px 20px;margin:0 0 14px;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px 16px;align-items:end'],
      ['.evl2-pan[hidden]', 'display:none'],
      ['.evl2-pan .evl-panneau-tete', 'grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:10px;margin:0;padding:0;border:0'],
      ['.evl2-pan .evl-champ', 'margin:0;font-size:14px'],
      ['.evl2-pan .evl-champ > span', 'font-size:14px;color:#4B5563'],
      ['.evl2-pan .evl-champ select', 'height:44px;font-size:15px;border-radius:10px;width:100%'],
      ['.evl2-pan .evl-bascules', 'grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px 24px;margin:0;padding:0;border:0'],
      ['.evl2-pan .evl-bascule', 'font-size:15px;margin:0'],
      ['.evl2-sous-rang', 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:6px 20px;margin:0 2px 10px'],
      ['.evl2-sous-rang .portee-chiffres', 'font-size:14px;color:#4B5563;margin:0;background:none;border:0;padding:0;flex:1 1 300px;min-width:0'],
      ['.evl2-vues', 'display:flex;gap:18px'],
      ['.evl2-vues button', 'background:none;border:0;padding:4px 0;font:inherit;font-size:15px;font-weight:600;color:#5F6978;cursor:pointer;border-bottom:2px solid transparent'],
      ['.evl2-vues button.actif', 'color:#141A1F;border-bottom-color:#008840'],
      ['.evl2-vues .evl-ic', 'display:none'],
      ['.evl2-liste', 'background:#fff;border-radius:16px;overflow:hidden;--c:84px minmax(0,1.6fr) minmax(0,1fr) minmax(0,1.15fr) 128px 160px 104px'],
      ['.evl2-liste.sans-valeur', '--c:84px minmax(0,1.6fr) minmax(0,1fr) minmax(0,1.15fr) 168px 104px'],
      ['.evl2-ligne,.evl2-tetes', 'display:grid;grid-template-columns:var(--c);gap:0 16px;align-items:center;padding:12px 16px;border-bottom:1px solid #EDF0F3'],
      ['.evl2-tetes', 'font-size:14px;font-weight:600;color:#5F6978;padding-top:10px;padding-bottom:10px'],
      ['.evl2-ligne', 'min-height:84px;color:#141A1F;text-decoration:none;font-size:15px'],
      ['.evl2-ligne:last-child', 'border-bottom:0'],
      ['.evl2-ligne:hover', 'background:#F7F9FA'],
      ['.evl2-ligne > div', 'min-width:0'],
      ['.evl2-ligne .evl-photo.mini', 'width:84px;height:62px;border-radius:10px'],
      ['.evl2-nom', 'font-size:16px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'],
      ['.evl2-nom2', 'font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'],
      ['.evl2-nom2.vide2', 'color:#5F6978'],
      ['.evl2-sous', 'font-size:14px;color:#4B5563;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px'],
      ['.evl2-sous.vert', 'color:#00652F'], ['.evl2-sous.ambre', 'color:#955F10'], ['.evl2-sous.rouge', 'color:#B3261E'],
      ['.evl2-n', 'text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:16px'],
      ['.evl2-tetes .evl2-n', 'font-size:14px'],
      ['.evl2-etat .evl-statut', 'position:static;display:inline-block;font-size:14px;padding:4px 11px;border-radius:99px;box-shadow:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'],
      ['.evl-plus', 'margin-top:14px;text-align:center'],
      ['.evl-plus .btn', 'height:46px;font-size:15px;border-radius:12px']
    ];
    var ecrire = function (l) { return l.map(function (x) { return x[0].split(',').map(function (y) { return P + y; }).join(',') + '{' + x[1] + '}'; }).join('\n'); };
    var css = ecrire(regles);
    css += '\n@media (max-width:1250px){' + ecrire([
      ['.evl2-liste', '--c:84px minmax(0,1.5fr) minmax(0,1fr) 126px 150px 104px'], ['.evl2-liste.sans-valeur', '--c:84px minmax(0,1.5fr) minmax(0,1fr) 160px 104px'],
      ['.evl2-date,.evl2-tetes > span:nth-child(4)', 'display:none']]) + '}';
    css += '\n@media (max-width:760px){' + ecrire([
      ['.entete-page h1', 'font-size:26px'],
      ['.evl2-tuiles', 'grid-template-columns:repeat(2,minmax(0,1fr));gap:10px'],
      ['.evl2-tuile', 'padding:12px 14px'], ['.evl2-tuile b', 'font-size:26px'], ['.evl2-tuile small', 'display:none'],
      ['.evl2-rech', 'flex:1 1 100%'],
      ['.evl2-rang > select.saisie', 'flex:1 1 0;min-width:0;max-width:none'],
      ['.evl2-rang > .btn', 'padding:0 14px'],
      ['.evl2-sous-rang .portee-chiffres', 'flex:1 1 100%'],
      ['.evl2-tetes', 'display:none'],
      ['.evl2-av-l', 'grid-template-columns:84px minmax(0,1fr)'], ['.evl2-av-l .btn', 'grid-column:1/-1;width:100%'],
      ['.evl2-ligne .evl2-ouvre', 'grid-column:1/-1;display:flex;gap:14px;align-items:center'], ['.evl2-ligne .evl2-go', 'flex:1'], ['.evl2-ligne .evl2-reeval', 'margin:0;padding:10px 4px'],
      ['.evl2-liste,.evl2-liste.sans-valeur', 'background:none;border-radius:0;display:grid;gap:10px;overflow:visible'],
      ['.evl2-ligne', 'grid-template-columns:84px minmax(0,1fr) auto;gap:8px 12px;background:#fff;border:0;border-radius:16px;padding:14px'],
      ['.evl2-ligne .evl2-veh', 'grid-column:2/-1'],
      ['.evl2-ligne .evl2-cli', 'grid-column:1/3'],
      ['.evl2-ligne .evl2-n', 'grid-column:3'],
      ['.sans-valeur .evl2-ligne .evl2-cli', 'grid-column:1/-1'],
      ['.evl2-ligne .evl2-etat', 'grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center'],
      ['.evl2-nom', 'white-space:normal']]) + '}';
    s.textContent = css; document.head.appendChild(s);
  }

  /* ------------------------------ Statistiques ------------------------------ */
  function prenomCle(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/@.*/, '').split(/[\s._\/&,-]+/)[0] || ''; }
  /** Ventes livrées (neuf et occasion, pas annulées, pas wholesale) dans la période et la concession choisies. */
  Vue.prototype.livraisons = function () {
    if (!this.ventes) return null;
    var debut = debutPeriode(this.f.periode), fin = Date.now(), cie = AMX.CONCESSION_COMPAGNIE[this.concession] || '';
    return this.ventes.filter(function (v) {
      if (v.type !== 'neuf' && v.type !== 'usage') return false;
      if (/annul|refus/.test(String(v.statut || ''))) return false;
      if (cie && v.compagnie !== cie) return false;
      var t = new Date(v.dateLivraison).getTime(); return !isNaN(t) && t >= debut && t <= fin;
    });
  };
  Vue.prototype.rendreStats = function (lignes) {
    var self = this, couts = AMX.voitCouts ? AMX.voitCouts() : true;
    var n = lignes.length, repris = lignes.filter(function (r) { return REPRIS[st(r)]; }), perdus = lignes.filter(function (r) { return st(r) === 'perdu'; });
    var attente = lignes.filter(function (r) { var s = st(r); return s === 'attente' || s === 'client'; }), relancer = lignes.filter(aRelancer);
    var cie = AMX.CONCESSION_COMPAGNIE[this.concession] || '';
    var nosMarques = cie ? (MARQUES_CIE[cie] || []) : [];
    var nos = nosMarques.length ? lignes.filter(function (r) { return nosMarques.indexOf(marqueMaj(r)) >= 0; }) : [];
    var pc = function (a, b) { return b ? (Math.round(a / b * 1000) / 10).toLocaleString('fr-CA') + ' %' : '—'; };
    var tuile = function (valeur, libelle, sous, onglet, ton) {
      var el = h('div.kpi' + (ton ? '.' + ton : '') + (onglet !== undefined ? '' : '.inv2-fixe'), onglet !== undefined ? { role: 'button', tabindex: '0' } : {}, [h('div.valeur', { text: valeur }), h('div.libelle', { text: libelle }), sous ? h('div.sous', { text: sous }) : null]);
      if (onglet !== undefined) el.addEventListener('click', function () { self.onglet = onglet; self.vue = 'cartes'; AMX.memo.ecrire('evl_vue', 'cartes'); self.page = 1; self.rendreVues(); self.rafraichir(); });
      return el;
    };
    this.elCorps.appendChild(h('div.kpis.evl-kpis', [
      tuile(String(n), 'Évaluations', 'Voir les évaluations', ''),
      tuile(String(attente.length), 'En attente', 'Voir les évaluations en attente', 'attente', 'attention'),
      tuile(String(repris.length), 'Repris', 'Voir les reprises', 'repris'),
      tuile(String(perdus.length), 'Perdus', 'Voir les pertes', 'perdu'),
      tuile(String(relancer.length), 'À relancer', 'date de relance passée', 'relancer'),
      tuile(pc(repris.length, n), 'Look-to-book', 'reprises ÷ évaluations'),
      nosMarques.length ? tuile(pc(nos.filter(function (r) { return REPRIS[st(r)]; }).length, nos.length), 'Look-to-book nos marques', nosMarques.map(function (m) { return m.charAt(0) + m.slice(1).toLowerCase(); }).join(', ')) : null,
      (function () { var l = self.livraisons(); if (!l) return tuile('…', 'Évaluations par livraison', 'lecture du Livre des ventes'); return tuile(l.length ? (Math.round(n / l.length * 10) / 10).toLocaleString('fr-CA') + ' : 1' : '—', 'Évaluations par livraison', n + ' évaluations · ' + l.length + ' livraisons · visé 2 : 1', undefined, l.length && n / l.length < 1.5 ? 'attention' : ''); })(),
      (function () { var l = lignes.filter(function (r) { var v = validite(r); return v && v.echue; }); return tuile(String(l.length), 'Valeurs échues', 'sans résultat — à rappeler', 'echue', l.length ? 'attention' : ''); })()
    ]));
    // Par provenance du client (vAuto : le look-to-book par source dit quelle source on néglige)
    (function () {
      var g = {};
      lignes.forEach(function (r) { var k = (r.suivi && r.suivi.origine) || 'Non indiquée'; var o = g[k] || (g[k] = { nom: k, n: 0, repris: 0, perdus: 0 }); o.n++; if (REPRIS[st(r)]) o.repris++; if (st(r) === 'perdu') o.perdus++; });
      var l = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return (a.nom === 'Non indiquée') - (b.nom === 'Non indiquée') || b.n - a.n; });
      var sans = g['Non indiquée'] ? g['Non indiquée'].n : 0;
      self.elCorps.appendChild(h('div.carte', [h('div.carte-entete', [h('h2', 'Par provenance du client'), sans ? h('span.doux', { text: pc(sans, n) + ' sans provenance indiquée' }) : null]), h('div.carte-corps.evl-table', [h('table.tableau', [
        h('thead', [h('tr', ['Provenance', 'Évaluations', 'Part', 'Repris', 'Look-to-book', 'Perdus'].map(function (t, i) { return h('th' + (i ? '.num' : ''), { text: t }); }))]),
        h('tbody', l.map(function (o) { return h('tr.cliquable', { onclick: function () { if (o.nom === 'Non indiquée') return; self.f.origine = o.nom; self.vue = 'cartes'; AMX.memo.ecrire('evl_vue', 'cartes'); self.memoriser(); self.majPanneau(); self.rendreVues(); self.rafraichir(); } },
          [h('td', [h('b', { text: o.nom })]), h('td.num', { text: String(o.n) }), h('td.num', { text: pc(o.n, n) }), h('td.num', { text: String(o.repris) }), h('td.num', [h('b', { text: pc(o.repris, o.n) })]), h('td.num', { text: String(o.perdus) })]); }))
      ])])]));
    })();
    // Top modèles repris / perdus
    var parModele = {};
    lignes.forEach(function (r) {
      var k = [r.modele || '?', r.annee || ''].join(' ').trim(), o = parModele[k] || (parModele[k] = { nom: k, marque: r.marque || '', n: 0, repris: 0, perdus: 0, somme: 0, nS: 0 });
      o.n++; if (REPRIS[st(r)]) { o.repris++; var v = valeurClient(r) || nombre(r.prixPaye); if (v !== null) { o.somme += v; o.nS++; } } if (st(r) === 'perdu') o.perdus++;
    });
    var mods = Object.keys(parModele).map(function (k) { return parModele[k]; });
    var tableTop = function (titre, cle, libQte, libPct) {
      var l = mods.filter(function (m) { return m[cle]; }).sort(function (a, b) { return b[cle] - a[cle] || b.n - a.n; }).slice(0, 5);
      var total = mods.reduce(function (s, m) { return s + m[cle]; }, 0), somme = mods.reduce(function (s, m) { return s + m.somme; }, 0), nS = mods.reduce(function (s, m) { return s + m.nS; }, 0);
      var heads = ['Modèle', libQte].concat(couts && cle === 'repris' ? ['Moyenne ($)'] : []).concat([libPct]);
      return h('div.carte.evl-top', [h('div.carte-entete', [h('h2', titre)]), h('div.carte-corps.evl-table', [
        l.length ? h('table.tableau', [h('thead', [h('tr', heads.map(function (t, i) { return h('th' + (i ? '.num' : ''), { text: t }); }))]), h('tbody', l.map(function (m) {
          return h('tr', [h('td', [h('b', { text: m.nom }), h('div.mini', { text: m.marque })]), h('td.num', [h('b', { text: String(m[cle]) }), h('span.doux', { text: ' / ' + m.n })])]
            .concat(couts && cle === 'repris' ? [h('td.num', { text: m.nS ? AMX.fmtArgent(m.somme / m.nS) : '—' })] : []).concat([h('td.num', { text: pc(m[cle], m.n) })]));
        }))]) : h('p.doux', { text: 'Aucun.' }),
        h('div.evl-top-pied', [h('div', [h('span', { text: 'Total' }), h('b', { text: String(total) })]), couts && cle === 'repris' ? h('div', [h('span', { text: 'Valeur moyenne des reprises' }), h('b', { text: nS ? AMX.fmtArgent(somme / nS) : '—' })]) : null])
      ])]);
    };
    this.elCorps.appendChild(h('div.evl-deux', [tableTop('Top 5 modèles repris (reprises wholesale comprises)', 'repris', 'Qté reprise', '% repris'), tableTop('Top 5 modèles perdus', 'perdus', 'Qté perdue', '% perdu')]));
    // Par conseiller / par évaluateur
    var livr = this.livraisons(), livrPar = {};
    (livr || []).forEach(function (v) { var k = prenomCle(v.conseiller); if (k) livrPar[k] = (livrPar[k] || 0) + 1; });
    var parPers = function (titre, cle, evaluateurs) {
      var g = {};
      lignes.forEach(function (r) {
        var k = cle(r) || '—', o = g[k] || (g[k] = { nom: k, n: 0, repris: 0, perdus: 0, attente: 0, ecart: 0, nEcart: 0, complet: 0, echues: 0 });
        var su = r.suivi || {}; o.n++; if (REPRIS[st(r)]) o.repris++; if (st(r) === 'perdu') o.perdus++; if (st(r) === 'attente' || st(r) === 'client') o.attente++;
        var vc = nombre(su.valeurClient), vi = nombre(r.prixPaye); if (vc !== null && vi !== null && vi > 0) { o.ecart += vc - vi; o.nEcart++; }
        if (su.client && su.origine && nombre(r.km) !== null && r.version) o.complet++;
        var va = validite(r); if (va && va.echue) o.echues++;
      });
      var l = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.n - a.n; });
      var heads = ['Nom', 'Évaluations', 'En attente', 'Valeurs échues', 'Perdus', 'Repris', '% repris'];
      if (!evaluateurs && livr) heads = heads.concat(['Livraisons', 'Évals / livraison']);
      if (evaluateurs) heads = heads.concat(couts ? ['Donné vs interne (moy.)', 'Fiches complètes'] : ['Fiches complètes']);
      return h('div.carte', [h('div.carte-entete', [h('h2', titre)]), h('div.carte-corps.evl-table', [h('table.tableau', [
        h('thead', [h('tr', heads.map(function (t, i) { return h('th' + (i ? '.num' : ''), { text: t }); }))]),
        h('tbody', l.map(function (o) {
          var cells = [h('td', { text: o.nom }), h('td.num', { text: String(o.n) }), h('td.num', { text: String(o.attente) }), h('td.num' + (o.echues ? '.evl-rouge' : ''), { text: String(o.echues) }), h('td.num', { text: String(o.perdus) }), h('td.num', [h('b', { text: String(o.repris) })]), h('td.num', { text: pc(o.repris, o.n) })];
          if (!evaluateurs && livr) { var nl = livrPar[prenomCle(o.nom)] || 0; cells.push(h('td.num', { text: String(nl) }), h('td.num', { text: nl ? (Math.round(o.n / nl * 10) / 10).toLocaleString('fr-CA') + ' : 1' : '—' })); }
          if (evaluateurs) {
            if (couts) { var e = o.nEcart ? o.ecart / o.nEcart : null; cells.push(h('td.num' + (e > 0 ? '.evl-rouge' : ''), { text: e === null ? '—' : (e > 0 ? '+' : '') + AMX.fmtArgent(e), title: o.nEcart + ' évaluations avec les deux valeurs' })); }
            cells.push(h('td.num', { text: pc(o.complet, o.n), title: 'client, provenance, km et version inscrits' }));
          }
          return h('tr', cells);
        }))
      ])])]);
    };
    this.elCorps.appendChild(parPers('Par conseiller', function (r) { return r.suivi && r.suivi.conseiller; }, false));
    this.elCorps.appendChild(parPers('Fiche des évaluateurs', evaluateur, true));
    this.elCorps.appendChild(h('p.doux.evl-note', { text: 'Évaluations par livraison : le nombre d\'évaluations pour chaque vente livrée (neuf et occasion) de la même période — environ 2 pour 1 est un bon repère ; sous 1,5 pour 1, des clients ne sont pas évalués. « Donné vs interne » : la valeur offerte au client moins la valeur de l\'évaluateur ; en rouge quand on donne plus. Une valeur vaut ' + VALIDITE_J + ' jours.' }));
  };

  /* ------------------------------ Export ------------------------------ */
  Vue.prototype.exporter = function () {
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var couts = AMX.voitCouts ? AMX.voitCouts() : true;
    var lignes = this.trier(this.filtrees());
    var rows = lignes.map(function (r) {
      var su = r.suivi || {}, s = statut(st(r));
      var o = { 'Date': r.dateMaj ? AMX.fmtDate(r.dateMaj) : '', 'Concession': AMX.CONCESSIONS_TOUTES[concessionDe(r)] || '', 'Année': r.annee, 'Marque': r.marque, 'Modèle': r.modele, 'Version': r.version, 'KM': nombre(r.km), 'NIV': r.vin,
        'Client': su.client || '', 'Téléphone': su.telephone || '', 'Provenance': su.origine || '', 'Type de client': su.typeClient || '', 'Conseiller': su.conseiller || '', 'Évaluateur': evaluateur(r), 'Statut': aRelancer(r) ? 'À relancer' : (s ? s[1] : ''), 'Relancer le': su.relanceLe || '', 'Validité': texteValidite(validite(r)) };
      if (couts) { o['$ Client'] = valeurClient(r); o['$ Interne'] = nombre(r.prixPaye); }
      return o;
    });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Évaluations');
    XLSX.writeFile(wb, 'evaluations-' + (this.concession || 'toutes') + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export Excel — ' + rows.length + ' ligne' + (rows.length > 1 ? 's' : ''), 'ok');
  };

  /* ------------------------------ Styles ------------------------------ */
  function injecterCss() {
    if (document.getElementById('css-evl')) return;
    document.head.appendChild(h('style#css-evl', { text: [
      '.evl-etat { margin: 2px 0 0; color: var(--encre-3); font-size: 14px; }',
      '.evl-bande:empty { display: none; } .evl-bande { margin: 0 0 12px; }',
      '.evl-avous { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-radius: 12px; background: #FDECEC; border: 1px solid #F3B4B4; color: var(--encre); text-decoration: none; }',
      '.evl-avous:hover { background: #FBE0E0; } .evl-avous-n { flex: 0 0 auto; min-width: 34px; height: 34px; border-radius: 999px; background: var(--rouge); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 16px; }',
      '.evl-avous-t { flex: 1 1 auto; min-width: 0; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .evl-avous-go { font-weight: 700; color: var(--rouge); white-space: nowrap; }',
      '.evl-grille { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }',
      '.evl-grille.avec-panneau { grid-template-columns: minmax(0, 1fr) 300px; }',
      '.evl-grille:not(.avec-panneau) .evl-panneau { display: none; }',
      '.evl-onglets { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--ligne); margin-bottom: 12px; }',
      '.evl-onglet { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border: 0; border-bottom: 3px solid transparent; background: none; font-size: 15px; font-weight: 600; color: var(--encre-3); cursor: pointer; margin-bottom: -1px; }',
      '.evl-onglet b { background: var(--gris-bg, #EEF1F4); color: var(--encre); border-radius: 999px; padding: 1px 9px; font-size: 13px; }',
      '.evl-onglet:hover { color: var(--encre); } .evl-onglet.actif { color: var(--vert-fonce, #006A32); border-bottom-color: var(--vert); } .evl-onglet.actif b { background: var(--vert); color: #fff; }',
      '.evl-onglet.ambre b { background: #FFF1D6; color: var(--ambre); } .evl-onglet.rouge b { background: #FDE2E2; color: var(--rouge); } .evl-onglet.vert b { background: #DFF3E6; color: var(--vert-fonce, #006A32); }',
      '.evl-outils { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }',
      '.evl-cherche { flex: 1 1 260px; min-width: 200px; } .evl-recherche { height: 44px; font-size: 16px; }',
      '.evl-outils > .evl-cherche { width: auto; } .evl-outils .evl-tri { height: 44px; width: 230px !important; flex: 0 0 auto; } .evl-vues button { display: inline-flex; gap: 6px; align-items: center; } .evl-ic { font-size: 14px; }',
      '.evl-btn-filtres.actif { border-color: var(--vert); color: var(--vert-fonce, #006A32); }',
      '.evl-choix { position: relative; } .evl-choix > summary { list-style: none; cursor: pointer; } .evl-choix > summary::-webkit-details-marker { display: none; }',
      '.evl-choix-liste { position: absolute; z-index: 20; right: 0; top: 46px; background: #fff; border: 1px solid var(--ligne); border-radius: 10px; padding: 8px 12px; box-shadow: 0 8px 24px rgba(0,0,0,.12); min-width: 190px; }',
      '.evl-choix-liste label { display: flex; gap: 8px; align-items: center; padding: 5px 0; font-size: 14px; cursor: pointer; }',
      '.evl-panneau { position: sticky; top: calc(var(--barre-h, 64px) + 12px); background: #fff; border: 1px solid var(--ligne); border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 12px; max-height: calc(100vh - 100px); overflow: auto; }',
      '.evl-panneau-tete { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .evl-panneau-tete h2 { font-size: 18px; margin: 0; }',
      '.evl-champ { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--encre-3); font-weight: 600; } .evl-champ select { height: 40px; font-size: 15px; color: var(--encre); font-weight: 400; }',
      '.evl-bascules { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--ligne); padding-top: 12px; } .evl-bascule { display: flex; gap: 10px; align-items: center; font-size: 15px; cursor: pointer; } .evl-bascule input { width: 18px; height: 18px; }',
      '.evl-cartes { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 16px; }',
      '.evl-carte { background: #fff; border: 1px solid var(--ligne); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; transition: box-shadow .15s; }',
      '.evl-carte:hover { box-shadow: 0 6px 20px rgba(20,26,31,.10); } .evl-carte.relancer { border-color: #F0C070; }',
      '.evl-photo-lien { display: block; color: inherit; text-decoration: none; }',
      '.evl-photo { position: relative; aspect-ratio: 16 / 10; background: var(--gris-bg, #EEF1F4); overflow: hidden; display: grid; place-items: center; }',
      '.evl-photo > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }',
      '.evl-photo .evl-logo { opacity: .3; transform: scale(1.3); filter: grayscale(1); } .evl-photo.avec .evl-logo { display: none; }',
      '.evl-photo.mini { width: 72px; height: 54px; aspect-ratio: auto; border-radius: 8px; flex: 0 0 auto; } .evl-photo.mini .evl-logo { transform: none; }',
      '.evl-statut { position: absolute; left: 10px; bottom: 10px; z-index: 2; padding: 5px 11px; border-radius: 999px; font-size: 13px; font-weight: 700; background: #fff; color: var(--encre); box-shadow: 0 1px 4px rgba(0,0,0,.15); }',
      'td .evl-statut { position: static; box-shadow: none; display: inline-block; }',
      '.evl-statut.vert { background: #DFF3E6; color: var(--vert-fonce, #006A32); } .evl-statut.ambre { background: #FFF1D6; color: var(--ambre); } .evl-statut.rouge { background: #FDE2E2; color: var(--rouge); }',
      '.evl-statut.bleu { background: #E3EEFB; color: var(--bleu); } .evl-statut.violet { background: #EFE6FA; color: #6B3FA0; } .evl-statut.gris { background: #EEF1F4; color: var(--encre-3); }',
      '.evl-tag { position: absolute; left: 10px; top: 10px; z-index: 2; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; background: var(--vert); color: #fff; }',
      '.evl-nb { position: absolute; right: 10px; bottom: 10px; z-index: 2; display: inline-flex; gap: 5px; align-items: center; border: 0; border-radius: 10px; padding: 5px 10px; background: rgba(20,26,31,.78); color: #fff; font-weight: 700; font-size: 14px; cursor: zoom-in; } .evl-nb svg { width: 16px; height: 16px; }',
      '.evl-carte-corps { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px 10px; color: inherit; text-decoration: none; flex: 1 1 auto; }',
      '.evl-titre { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; } .evl-veh { font-size: 17px; font-weight: 700; line-height: 1.25; } .evl-version { font-size: 13px; color: var(--encre-3); text-transform: uppercase; }',
      '.evl-km { font-size: 24px; font-weight: 800; letter-spacing: -.01em; margin-top: 4px; } .evl-niv { font-family: ui-monospace, Menlo, monospace; font-size: 13px; color: var(--encre-3); }',
      '.evl-date { font-size: 13px; color: var(--encre-3); margin-top: 2px; }',
      '.evl-infos { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--ligne); }',
      '.evl-info { display: flex; flex-direction: column; min-width: 0; } .evl-info span { font-size: 12px; color: var(--encre-3); } .evl-info b { font-size: 14px; overflow: hidden; text-overflow: ellipsis; } .evl-info small { font-size: 12px; color: var(--encre-3); }',
      '.evl-info:first-child { grid-column: 1 / -1; }',
      '.evl-valeurs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; padding: 8px 10px; background: var(--fond, #F5F7F9); border-radius: 10px; }',
      '.evl-valeurs div { display: flex; flex-direction: column; } .evl-valeurs span { font-size: 12px; color: var(--encre-3); } .evl-valeurs b { font-size: 17px; }',
      '.evl-actions { display: flex; border-top: 1px solid var(--ligne); }',
      '.evl-act { flex: 1 1 0; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; border: 0; border-right: 1px solid var(--ligne); background: #fff; color: var(--encre); font-size: 13px; font-weight: 600; text-decoration: none; cursor: pointer; padding: 0 6px; }',
      '.evl-act:last-child { border-right: 0; } .evl-act:hover { background: var(--fond, #F5F7F9); } .evl-act svg { width: 16px; height: 16px; } .evl-act.ambre { color: var(--ambre); }',
      '.evl-valid { margin-top: 6px; font-size: 13px; font-weight: 700; color: var(--vert-fonce, #006A32); } td .evl-valid { margin: 0; white-space: nowrap; } .evl-valid.bientot { color: var(--ambre); } .evl-valid.echue { color: var(--rouge); }',
      '.evl-act.rouge { color: var(--rouge); } .evl-rouge { color: var(--rouge); font-weight: 700; } .evl-note { font-size: 13px; margin: 4px 0 16px; }',
      '.evl-vues-liste { left: 0; right: auto; min-width: 260px; display: flex; flex-direction: column; gap: 6px; } .evl-vue-ligne { display: flex; gap: 6px; align-items: center; }',
      '.evl-vue-nom { flex: 1; text-align: left; border: 0; background: var(--fond, #F5F7F9); border-radius: 8px; padding: 9px 10px; font-size: 14px; font-weight: 600; cursor: pointer; } .evl-vue-nom:hover { background: #E6F4EC; }',
      '.evl-vue-x { border: 0; background: none; font-size: 18px; color: var(--encre-3); cursor: pointer; padding: 4px 8px; }',
      '.evl-plus { display: flex; justify-content: center; margin: 18px 0 6px; } .evl-plus:empty { display: none; }',
      '.evl-table { overflow-x: auto; } .evl-table tr.cliquable { cursor: pointer; } .evl-table tr.relancer td:first-child { box-shadow: inset 3px 0 0 var(--ambre); }',
      '.evl-c-veh { display: flex; gap: 10px; align-items: center; min-width: 220px; } .evl-c-date { white-space: nowrap; } .evl-table .mini { white-space: nowrap; } .evl-table td.num div { white-space: nowrap; }',
      '.evl-kpis { margin-bottom: 16px; display: grid !important; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); } .evl-kpis .libelle { white-space: normal; overflow: visible; } .evl-kpis .sous { white-space: normal; } .evl-deux { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }',
      '.evl-top-pied { display: flex; gap: 12px; margin-top: 10px; } .evl-top-pied > div { flex: 1; background: var(--fond, #F5F7F9); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; } .evl-top-pied span { font-size: 13px; color: var(--encre-3); } .evl-top-pied b { font-size: 22px; }',
      '@media (max-width: 1100px) { .evl-grille.avec-panneau { grid-template-columns: minmax(0, 1fr); } .evl-panneau { position: static; max-height: none; order: -1; } }',
      '@media (max-width: 760px) { .evl-deux { grid-template-columns: 1fr; } .evl-vues button span:not(.evl-ic) { display: none; } .evl-cartes { grid-template-columns: 1fr; } }'
    ].join('\n') }));
  }

  AMX.section('evalListe', {
    titre: 'Évaluations', icone: 'outils', ordre: 22,
    visible: function () { return (AMX.perm('consulter') || AMX.estAdmin()) && (!AMX.voitEvaluations || AMX.voitEvaluations()); },
    onglets: [{ id: '', titre: 'Évaluations' }],
    monter: function (conteneur, ctx) { return new Vue(conteneur, ctx); }
  });
  AMX.evalListe = { Vue: Vue, ONGLETS: ONGLETS, css: injecterCss, photo: zonePhoto };   /* css et photo servent aussi à « Demandes en cours » (demandes-eval.js) */
})();
