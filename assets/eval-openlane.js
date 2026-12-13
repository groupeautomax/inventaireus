/* =========================================================================
   Inventaire › Évaluations › Comparaison OpenLane (10 décembre 2026)

   Maxime : « un rapport de toutes mes évaluations comparées avec OpenLane pour voir les variations ».

   Pour chaque évaluation du registre (GET ?evaluations=1, la même lecture que « Toutes les évaluations ») :
     - valeur de l'évaluateur (prix d'achat interne, prixPaye) et valeur offerte au client (suivi.valeurClient) ;
     - OpenLane = moyenne des ventes comparables du NIV, ramenée au km de l'évaluation (AMX.openlane.ajuste, 0,10 $ / km),
       sinon la moyenne telle quelle ;
     - écart = valeur comparée − OpenLane (en $ et en %). Au-dessus d'OpenLane de plus de SEUIL_PCT = en rouge.
   Chiffres sur la liste filtrée ; tableaux par évaluateur, par concession et par mois ; liste triée ; export Excel.
   « Lire OpenLane (n) » lit en direct (session OpenLane du site) les NIV jamais lus, 3 à la fois.
   Montants : seulement pour qui voit les coûts (AMX.voitCouts). Rien d'écrit, sauf la lecture OpenLane.

   11 déc. (Maxime : « fais la même chose pour l'inventaire des concessions ») : la même feuille en mode « inv »
   (section invOpenlane, Inventaire › Occasion › Comparaison OpenLane) — les occasions achetées, en transit QC ou en stock
   des trois registres, coût du registre comparé à OpenLane au km (km de la fiche d'achat, sinon celui lu chez OpenLane),
   mêmes colonnes des mois qui viennent ; lecture OpenLane source « inventaire », tâche invOpenlane:<concession>.
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h;
  var SEUIL_PCT = 5;
  /* 10 déc. (Maxime : « une colonne prévisibilité de prix dans 60 jours ; va chercher les % de variation du marché mensuel
     sur internet ») : variation mensuelle des valeurs de gros au Canada publiée par Canadian Black Book (somme des semaines du
     mois). Sources : canadianautodealer.ca (« Used vehicle prices fall faster in Canada », « Wholesale value declines ease as
     November closes »), autoremarketing.com (« Decline in wholesale vehicle values narrows to close November »).
     Semaines de nov. 2026 : −0,36 · −0,54 · −0,61 · −0,36 % → ≈ −1,9 %. À compléter chaque mois (clé AAAA-MM). */
  var MARCHE_WEB = { '2026-11': { pct: -1.9, source: 'Canadian Black Book, valeurs de gros, novembre 2026' } };
  /** Le mois du marché le plus récent (45 jours au plus). */
  function marcheWeb() {
    var cles = Object.keys(MARCHE_WEB).sort(), k = cles[cles.length - 1]; if (!k) return null;
    var fin = new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0).getTime();
    return Date.now() - fin <= 45 * 86400000 ? MARCHE_WEB[k] : null;
  }
  /** Prévision de la valeur OpenLane dans N jours (30, 60, 90) : 1er mois = variation du marché publiée (CBB), mois suivants =
      notre modèle (dépréciation du genre + saison, Marché par région). Sans l'un, l'autre fait tous les mois.
      écart = notre valeur − valeur prévue (ce qu'on aurait donné de trop ou de moins à ce moment-là). */
  /* 10 déc. (Maxime) : les 4 mois qui suivent le mois courant (en décembre : janvier, février, mars, avril) ; la valeur prévue
     est celle de la fin de chaque mois. */
  var MOIS_NOMS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  function horizons() {
    var auj = new Date(), out = [];
    for (var k = 1; k <= 4; k++) {
      var fin = new Date(auj.getFullYear(), auj.getMonth() + k + 1, 0);
      out.push({ nom: MOIS_NOMS[fin.getMonth()], annee: fin.getFullYear(), jours: Math.max(1, Math.round((fin - auj) / 86400000)), fin: fin });
    }
    return out;
  }
  var HORIZONS = horizons();
  /* 10 déc. (Maxime : « refais-le et pas d'usure ») : la saison seule, tirée de nos données (Marché par région : évaluations
     Torque, ScanAutomax et ventes à l'encan) ; ni usure ni variation publiée (MARCHE_WEB n'est plus utilisée ici). */
  /** Marché américain (véhicule exportable : NIV en 1, 4 ou 5) : saison normale de Manheim, moyenne 2014-2019 des prix
      bruts d'un mois au suivant (présentation Q1 2026 de Cox Automotive, p. 14, valeurs lues sur le graphique à 0,1 pt près). */
  var MANHEIM_MOIS = [0.4, 0.9, 3.4, 1.3, -0.4, -0.5, -0.7, 0.1, -0.3, -1.5, -0.4, 0.3];
  var MANHEIM_SOURCE = 'Manheim, saison normale (moyenne 2014-2019 des prix bruts), Cox Automotive, présentation Q1 2026';
  function exportableUS(vin) {
    var v = String(vin || '').trim().toUpperCase(); if (v.length !== 17) return false;
    try { if (AMX.export && AMX.export.exportable) return AMX.export.exportable(v); } catch (e) { }
    return /^[145]/.test(v);
  }
  /** % du marché É.-U. d'aujourd'hui à la date « fin » (portion du mois en cours, puis mois entiers). */
  function manheimJusqua(fin) {
    var d = new Date(), f = 1;
    d.setHours(0, 0, 0, 0); fin = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() + 1);
    while (d < fin) {
      var m = d.getMonth(), jm = new Date(d.getFullYear(), m + 1, 0).getDate();
      var finMois = new Date(d.getFullYear(), m + 1, 1), jusqua = finMois < fin ? finMois : fin;
      var part = Math.round((jusqua - d) / 86400000) / jm;
      f *= 1 + MANHEIM_MOIS[m] / 100 * part; d = jusqua;
    }
    return (f - 1) * 100;
  }
  function prevision(x, jours) {
    if (x.olv === null || !(x.olv > 0)) return null;
    var mr = AMX.marcheRegion; if (!mr || !mr.enCache || !mr.enCache() || !mr.saisonSeule) return null;
    var seg = mr.segment(mr.famille(x.r.marque, x.r.modele)), p = mr.saisonSeule(seg, 1, jours);
    if (!p) return null;
    var f = p.valeur, v = Math.round(x.olv * f), ecart = x.val > 0 ? x.val - v : null;
    return { valeur: v, pct: (f - 1) * 100, ecart: ecart, ecartPct: ecart === null ? null : ecart / v * 100, texte: 'saison seulement (' + (seg || 'tous les genres') + ', nos données), sans usure' };
  }
  /** Fenêtre « Variation des prix et sources » : la saison de chaque genre aux fins de mois des colonnes, la variation d'un
      mois à l'autre, et d'où viennent les données. */
  var NOMS_SEG = { 'vus-souscompact': 'VUS sous-compact', 'vus-compact': 'VUS compact', 'vus-intermediaire': 'VUS intermédiaire', 'vus-grand': 'VUS grand', 'camion-pleine': 'Pick-up pleine grandeur', 'camion-lourd': 'Pick-up lourd (HD)', 'camion-intermediaire': 'Pick-up intermédiaire', berline: 'Berline', electrique: 'Électrique', fourgonnette: 'Fourgonnette', sport: 'Sport', autre: 'Autre' };
  function resumeSaison() {
    var mr = AMX.marcheRegion, d = mr && mr.enCache && mr.enCache(), sa = d && d.saisons;
    if (!sa || !mr.saisonSeule) { AMX.toast('Les données de saison ne sont pas encore lues. Réessayez dans un instant.', 'attention'); if (mr) mr.charger().catch(function () {}); return; }
    function p1(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1).replace('.', ',') + ' %'; }
    function cls(n) { return n > 0.05 ? '.evo-hausse' : n < -0.05 ? '.evo-baisse' : ''; }
    var segs = [['tous', 'Tous les genres', sa.tous]].concat(Object.keys(sa.seg || {}).map(function (k) { return [k, NOMS_SEG[k] || k, sa.seg[k]]; }));
    // 1) à la fin de chaque mois des colonnes, par rapport à aujourd'hui
    var t1 = h('tbody');
    segs.forEach(function (g) {
      var vals = HORIZONS.map(function (m) { var p = mr.saisonSeule(g[0] === 'tous' ? '__tous__' : g[0], 1, m.jours); return p ? (p.valeur - 1) * 100 : null; });
      t1.appendChild(h('tr', [h('td', { text: g[1] })].concat(vals.map(function (v) { return h('td.num' + (v === null ? '' : cls(v)), { text: v === null ? '—' : p1(v) }); }))));
    });
    // 2) d'un mois au suivant (saison seule), 12 mois
    var t2 = h('tbody');
    segs.forEach(function (g) {
      var pc = g[2].pct || [];
      t2.appendChild(h('tr', [h('td', { text: g[1] })].concat(pc.map(function (v, i) { var dv = v - (pc[(i + 11) % 12] || 0); return h('td.num' + cls(dv), { text: p1(dv) }); }))));
    });
    var src = sa.sources || {}, n = function (x) { return AMX.fmtNombre ? AMX.fmtNombre(x || 0) : String(x || 0); };
    var tete1 = h('thead', [h('tr', [h('th', { text: 'Genre' })].concat(HORIZONS.map(function (m) { return h('th.num', { text: 'Fin ' + m.nom.toLowerCase() }); })))]);
    var tete2 = h('thead', [h('tr', [h('th', { text: 'Genre' })].concat((sa.mois || []).map(function (m) { return h('th.num', { text: m }); })))]);
    AMX.modale({ titre: 'Variation des prix et sources', large: true, corps: h('div.evo-saison', [
      h('p', { text: 'Les colonnes des mois montrent la valeur OpenLane d\'aujourd\'hui, déplacée selon la saison seulement : aucune usure, aucune variation publiée. Un + veut dire que les prix de gros sont plus hauts à ce moment-là qu\'aujourd\'hui.' }),
      h('h3', { text: 'À la fin de chaque mois, par rapport à aujourd\'hui' }), h('div.evo-defile', [h('table.evo-table', [tete1, t1])]),
      h('h3', { text: 'D\'un mois au suivant (toute l\'année)' }), h('div.evo-defile', [h('table.evo-table.evo-saison-12', [tete2, t2])]),
      h('h3', { text: 'Sources' }),
      h('ul', [
        h('li', { text: n(src.torque) + ' évaluations de l\'archive Torque (valeur interne), sept. 2024 à nov. 2026' }),
        h('li', { text: n(src.scan) + ' évaluations enregistrées dans ScanAutomax (prix d\'achat)' }),
        h('li', { text: n(src.encan) + ' ventes à l\'encan OpenLane (prix au km)' }),
        h('li', { text: 'Calcul : pour chaque modèle-année, l\'écart de chaque valeur avec la tendance du modèle est rangé par mois de l\'année, puis lissé et ramené à la moyenne (Inventaire › Évaluations › Marché par région, « Les saisons »). ' + n(sa.cohortes) + ' modèles-années, ' + n(sa.valeurs) + ' valeurs.' })
      ]),
      h('p.doux', { text: 'Janvier et décembre reposent sur moins d\'évaluations que l\'automne : ce sont les mois les moins sûrs.' })
    ]), boutons: [{ texte: 'Fermer', classe: 'primaire' }] });
  }
  var KM_LOIN = 40000;   // 10 déc. : sans prévision, des ventes à plus de 40 000 km (et 60 %) du km de l'évaluation ne comparent pas

  /* 10 déc. (Maxime) : un véhicule loin du km des ventes se calcule quand même — la vente OpenLane la plus proche en km,
     corrigée par la dépréciation (ou l'appréciation) au km que donnent les ventes elles-mêmes. Le détail des ventes vient
     de ?openlaneVin= (petit script), lu 3 à la fois pour les seuls véhicules « loin ». */
  var DETAILS = {}, DETAIL_FILE = [], DETAIL_ACTIFS = 0, DETAIL_TIC = null;
  var TAUX_KM_DEFAUT = 0.10, TAUX_KM_MIN = 0.03, TAUX_KM_MAX = 0.30;
  function ventesDe(d) {
    var v = d && d.ventes, l = v && (v.liste || v.ventes) || [];
    return l.map(function (x) { return { prix: nombre(x.prix), km: nombre(x.km), date: x.date || '', version: x.version || '' }; }).filter(function (x) { return x.prix > 0 && x.km !== null && x.km >= 0; });
  }
  function tauxKm(ventes) {
    if (ventes.length < 4) return { taux: TAUX_KM_DEFAUT, source: 'défaut' };
    var n = ventes.length, mx = 0, my = 0; ventes.forEach(function (v) { mx += v.km; my += v.prix; }); mx /= n; my /= n;
    var sxx = 0, sxy = 0; ventes.forEach(function (v) { sxx += (v.km - mx) * (v.km - mx); sxy += (v.km - mx) * (v.prix - my); });
    var etendue = Math.max.apply(null, ventes.map(function (v) { return v.km; })) - Math.min.apply(null, ventes.map(function (v) { return v.km; }));
    if (!sxx || etendue < 30000 || sxy >= 0) return { taux: TAUX_KM_DEFAUT, source: 'défaut' };
    return { taux: Math.max(TAUX_KM_MIN, Math.min(TAUX_KM_MAX, -sxy / sxx)), source: 'ventes' };
  }
  function plusProche(vin, kmEv, ol) {
    var d = DETAILS[vin]; if (!d || d === 'attente') return null;
    var ventes = ventesDe(d); if (!ventes.length) return null;
    var p = ventes.slice().sort(function (a, b) { return Math.abs(a.km - kmEv) - Math.abs(b.km - kmEv); })[0];
    var t = tauxKm(ventes), aj = (p.km - kmEv) * t.taux, v = p.prix + aj;
    var haut = nombre(ol && ol.pdsf); haut = haut && haut > p.prix ? haut : p.prix * 2;
    v = Math.max(p.prix * 0.25, Math.min(haut, v));
    return { valeur: Math.round(v), vente: p, taux: t.taux, tauxSource: t.source, ajustement: Math.round(v - p.prix), n: ventes.length };
  }
  var SANS_DETAIL = false;   /* 14 déc. : la tuile de l'Accueil ne lance aucune lecture OpenLane */
  function demanderDetail(vin) {
    if (SANS_DETAIL || DETAILS[vin]) return;
    DETAILS[vin] = 'attente'; DETAIL_FILE.push(vin); pomperDetails();
  }
  function pomperDetails() {
    while (DETAIL_ACTIFS < 3 && DETAIL_FILE.length) {
      var vin = DETAIL_FILE.shift(); DETAIL_ACTIFS++;
      (function (vin) {
        AMX.get({ openlaneVin: vin }, { essais: 1, discret: true }).then(function (r) { DETAILS[vin] = (r && r.detail) || { ventes: null }; }, function () { DETAILS[vin] = { ventes: null }; })
          .then(function () { DETAIL_ACTIFS--; pomperDetails(); if (!DETAIL_TIC) DETAIL_TIC = setTimeout(function () { DETAIL_TIC = null; document.dispatchEvent(new CustomEvent('amx:openlane')); }, 600); });
      })(vin);
    }
  }
  var PERIODES = [['30', '30 derniers jours'], ['90', '90 derniers jours'], ['180', '6 derniers mois'], ['annee', 'Cette année'], ['tout', 'Toutes les dates'], ['dates', 'Choisir les dates…']];
  var BASES = [['interne', 'Valeur de l\'évaluateur'], ['client', 'Valeur offerte au client']];
  var ETATS = [['', 'Tous les statuts'], ['repris', 'Repris'], ['perdu', 'Perdus'], ['cours', 'En cours']];
  var REPRIS = { repris: 1, reprisWholesale: 1, wholesale: 1, depot: 1, inventaire: 1 };
  var SOURCES = [['', 'ScanAutomax et Torque'], ['scan', 'ScanAutomax seulement'], ['torque', 'Torque seulement']];
  /* 10 déc. (Maxime : « ajoute aussi les évaluations Torque ») : une évaluation de l'archive Torque prend la même forme qu'une
     ligne du registre — valeur interne = valeur de l'évaluateur, directeur = évaluateur, statut ramené aux nôtres. */
  var STATUT_TORQUE = { Bought: 'repris', TradedIn: 'repris', TradedInWholesale: 'reprisWholesale', Lost: 'perdu', Completed: 'complete', Pending: 'attente', Incomplete: 'incomplete' };
  function deTorque(t) {
    return { source: 'torque', wholesale: /wholesale/i.test(t.statut || ''), torqueId: t.id, vin: String(t.vin || '').toUpperCase(), dateMaj: t.creeLe, concession: t.concession, annee: t.annee, marque: t.marque, modele: t.modele,
      version: t.serie || '', km: t.km, prixPaye: t.valeurInterne, enregistrePar: t.directeur || t.conseiller || '',
      suivi: { client: t.client || '', valeurClient: t.valeurClient, statut: STATUT_TORQUE[t.statut] || '', conseiller: t.conseiller || '' } };
  }
  /* 10 déc. (Maxime : « le but est de relancer les prospects au détail, pas de réévaluer les achats wholesale ») :
     détail = un client nommé (pas un commerçant) ou une demande d'un représentant ; wholesale = sans client, statut
     wholesale, commerçant, ou NIV acheté à l'encan (achats entrés automatiquement). */
  var GENRES = [['detail', 'Clients au détail (à relancer)'], ['wholesale', 'Achats wholesale'], ['', 'Détail et wholesale']];
  var STATUTS_WH = { wholesale: 1, reprisWholesale: 1 };
  function genreDe(r, ctx) {
    var s = r.suivi || {}, v = String(r.vin || '').toUpperCase();
    if (STATUTS_WH[s.statut] || r.wholesale) return 'wholesale';
    if (s.typeClient === 'commercant') return 'wholesale';
    if (ctx && ctx.encan[v] && !ctx.demandes[v]) return 'wholesale';
    if (s.client) return 'detail';
    if (ctx && ctx.demandes[v]) return 'detail';
    return 'wholesale';
  }
  var TRIS = [['ecart', 'Plus au-dessus d\'OpenLane'], ['ecartBas', 'Plus sous OpenLane'], ['date', 'Date (récente)']];

  function nombre(v) { if (v === null || v === undefined || v === '') return null; var n = Number(String(v).replace(/[^\d.,-]/g, '').replace(',', '.')); return isNaN(n) ? null : n; }
  function argent(n) { return n === null || n === undefined ? '—' : AMX.fmtArgent(Math.round(n)); }
  function signe(n) { return n === null ? '—' : (n < 0 ? '−' : '+') + AMX.fmtArgent(Math.abs(Math.round(n))); }
  function pct(n) { return n === null ? '—' : (n < 0 ? '−' : '+') + Math.abs(n).toFixed(1).replace('.', ',') + ' %'; }
  function concessionDe(r) { return (r.concession && AMX.CONCESSIONS_TOUTES[r.concession]) ? r.concession : 'stemarie'; }
  function nomPersonne(x) { x = String(x || ''); if (x.indexOf('@') < 0) return x; return x.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function evaluateur(r) { return nomPersonne(r.enregistrePar || r.par || '') || '(inconnu)'; }
  function vehicule(r) { return [r.annee, r.marque, r.modele].filter(Boolean).join(' ') || r.vin || 'Véhicule'; }
  function st(r) { return (r.suivi && r.suivi.statut) || ''; }
  function debut(p) { var d = new Date(); d.setHours(0, 0, 0, 0); if (p === 'tout') return 0; if (p === 'annee') return new Date(d.getFullYear(), 0, 1).getTime(); return d.getTime() - (Number(p) - 1) * 86400000; }
  function vinOk(v) { return /^[A-HJ-NPR-Z0-9]{17}$/.test(String(v || '').toUpperCase()); }

  /* ----- mode inventaire (11 déc.) ----- */
  var STOCK_INV = { achete: 1, transitqc: 1, stock: 1 };
  var NOMS_STATUT_INV = { achete: 'Acheté', transitqc: 'Transit QC', stock: 'En stock' };
  var NOMS_REG = { US: 'É.-U.', CAN: 'Canada', DETAIL: 'Detail' };
  var REGISTRES_INV = [['', 'Tous les registres'], ['DETAIL', 'Detail'], ['CAN', 'Canada'], ['US', 'É.-U.']];
  var STATUTS_INV = [['', 'Tous les statuts'], ['stock', 'En stock'], ['achete', 'Acheté'], ['transitqc', 'Transit QC']];
  var TRIS_INV = [['ecart', 'Coût le plus au-dessus d\'OpenLane'], ['ecartBas', 'Coût le plus sous OpenLane'], ['age', 'Plus vieux en stock'], ['date', 'Entrés récemment']];
  function decouper(texte) {
    var t = String(texte || '').replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim(), annee = '';
    var m = /\b(19[5-9]\d|20\d\d)\b/.exec(t);
    if (m) { annee = m[1]; t = (t.slice(0, m.index) + ' ' + t.slice(m.index + 4)).replace(/\s+/g, ' ').trim(); }
    var mots = t.split(' '), marque = mots.shift() || '';
    if (/^(land|alfa|mercedes)$/i.test(marque) && mots.length) marque += ' ' + mots.shift();
    marque = marque ? marque.charAt(0).toUpperCase() + marque.slice(1).toLowerCase() : '';
    return { annee: annee, marque: marque, modele: mots.join(' ') };
  }
  /** Une occasion du registre, sous la forme d'une ligne de la comparaison (prixPaye = coût). */
  function deRegistre(v, feuille) {
    var vin = String(v.vin || '').toUpperCase(), ol = AMX.openlane && AMX.openlane.valeur(vin), d = decouper(v.modele);
    return { source: 'inventaire', vin: vin, registre: feuille, stock: v.stock || '', statutInv: v.statut, compagnie: v.compagnie || '', id: v.id,
      concession: AMX.COMPAGNIE_CONCESSION[v.compagnie] || '', dateMaj: v.dateAjout || '',
      annee: (ol && ol.annee) || d.annee, marque: (ol && ol.marque) || d.marque, modele: (ol && ol.modele) || d.modele, version: (ol && ol.version) || '',
      km: ol ? ol.km : null, kmFiche: !!(ol && ol.kmFiche), prixPaye: v.cout, modeleRegistre: v.modele || '' };
  }
  /* 11 déc. (Maxime) : un coût qui n'est qu'un bon de travail fait après la livraison (le véhicule est encore « en stock » au
     registre) fausse la comparaison : coût sous 25 % de la valeur OpenLane, ou sous 1 000 $ sans valeur OpenLane = exclu. */
  var PARTIEL_PCT = 25, PARTIEL_MIN = 1000;
  function coutPartiel(x) { var c = x.interne; if (!(c > 0)) return false; return x.olv > 0 ? c < x.olv * PARTIEL_PCT / 100 : c < PARTIEL_MIN; }
  function joursDepuis(d) { var t = new Date(d).getTime(); return isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86400000)); }

  /** 11 déc. (Maxime) : le topo d'une occasion, sans quitter la comparaison — l'auto, le coûtant, la valeur OpenLane et
      l'évaluation faite à l'entrée (s'il y en a une). Pas de gestion du véhicule ici. */
  function ficheRapide(x) {
    var r = x.r, jrs = joursDepuis(r.dateMaj), lignes = [];
    function ligne(lib, val, cls) { lignes.push(h('tr' + (cls || ''), [h('td', { text: lib }), h('td.num', { text: val })])); }
    ligne('Coûtant (registre)', x.interne > 0 ? argent(x.interne) : '—', '.total');
    ligne('Valeur OpenLane au km', x.olv !== null ? argent(x.olv) : '—');
    if (x.olv !== null) ligne('Source', x.olSource + (x.nVentes ? ' · ' + x.nVentes + ' ventes' : ''));
    if (x.ecart !== null) ligne('Écart (OpenLane − coût)', signe(-x.ecart) + ' (' + pct(-x.pct) + ')', '.total.' + (ton(x) || 'neutre'));
    HORIZONS.forEach(function (m) { var p = prevision(x, m.jours); if (p && p.ecart !== null) ligne('Fin ' + m.nom.toLowerCase() + ' ' + m.annee, argent(p.valeur) + ' · écart ' + signe(-p.ecart)); });
    var photos = AMX.blocPhotosVehicule ? AMX.blocPhotosVehicule(x.vin, { app: true, vide: false }) : null;
    var corpsEval = h('div.evo-fr-eval', [h('div.doux', { text: 'Lecture de l\'évaluation…' })]);
    var corpsOl = h('div', { style: { marginTop: '12px' } });
    AMX.modale({ titre: vehicule(r) + (r.version ? ' ' + r.version : ''), large: true, classe: 'evo-fr', corps: h('div', [
      h('p.doux', { style: { margin: '0 0 10px' }, text: [r.stock ? '# ' + r.stock : '', x.vin, NOMS_REG[r.registre] || r.registre, NOMS_STATUT_INV[r.statutInv] || r.statutInv, AMX.CONCESSIONS_TOUTES[r.concession] || r.compagnie,
        r.km ? Math.round(nombre(r.km)).toLocaleString('fr-CA') + ' km' : 'km inconnu', r.dateMaj ? 'entré le ' + AMX.fmtDate(r.dateMaj) + (jrs === null ? '' : ' (' + jrs + ' j)') : ''].filter(Boolean).join(' · ') }),
      photos,
      h('table.evo-table.evo-fr-tab', [h('tbody', lignes)]),
      h('h3', { text: 'Évaluation' }), corpsEval,
      h('h3', { text: 'Ventes OpenLane' }), corpsOl
    ]), boutons: [{ texte: 'Fermer', action: function () { return true; } }] });
    AMX.get({ evalVin: x.vin }, { discret: true }).then(function (rep) {
      AMX.vider(corpsEval);
      var d = rep && rep.trouve && rep.donnees ? (typeof rep.donnees === 'string' ? JSON.parse(rep.donnees) : rep.donnees) : null;
      if (!d) { corpsEval.appendChild(h('p.doux', { text: 'Aucune évaluation pour ce NIV.' })); return; }
      var su = d.suivi || {}, et = d.etatVehicule || {}, t = [];
      function l(lib, val) { if (val !== null && val !== undefined && val !== '') t.push(h('tr', [h('td', { text: lib }), h('td.num', { text: String(val) })])); }
      l('Évaluée le', (d._enregistreLe || d._le) ? AMX.fmtDate(d._enregistreLe || d._le) : '');
      l('Par', d._enregistrePar || d._par || '');
      l('Valeur de l\'évaluateur', nombre(d.prixPaye) ? argent(nombre(d.prixPaye)) : '');
      l('Offert au client', nombre(su.valeurClient) ? argent(nombre(su.valeurClient)) : '');
      l('Reconditionnement prévu', nombre(d.recon) ? argent(nombre(d.recon)) : '');
      l('Prix de détail visé', nombre(d.prixVente) ? argent(nombre(d.prixVente)) : '');
      l('Km à l\'évaluation', nombre(d.km) ? Math.round(nombre(d.km)).toLocaleString('fr-CA') + ' km' : '');
      l('État général', et.general || d.etat || ''); l('Accident', et.accident || d.accident || ''); l('Pneus', d.pneus || '');
      corpsEval.appendChild(t.length ? h('table.evo-table.evo-fr-tab', [h('tbody', t)]) : h('p.doux', { text: 'Évaluation sans montant.' }));
      var notes = [et.notes, d.prixNote].filter(Boolean).join(' — ');
      if (notes) corpsEval.appendChild(h('p', { style: { margin: '8px 0 0' }, text: 'Notes : ' + notes }));
    }).catch(function () { AMX.vider(corpsEval).appendChild(h('p.doux', { text: 'Évaluation illisible pour le moment.' })); });
    if (AMX.openlaneDetail) AMX.openlaneDetail(corpsOl, x.vin, x.ol ? Object.assign({}, x.ol, r.km ? { km: r.km } : {}) : null, { km: nombre(r.km) || undefined, liens: false });
  }

  /** La ligne calculée d'une évaluation. */
  function calcul(r, base) {
    var vin = String(r.vin || '').toUpperCase();
    var ol = AMX.openlane && AMX.openlane.valeur(vin);
    var olv = null, olSource = '', proche = null;
    if (ol && ol.luLe) {
      /* 10 déc. (Prius 2017 de BMW) : le km compte, mais pas en ligne droite. 1) La prévision d'OpenLane, calculée pour le
         km de l'évaluation (lue à ± 5 000 km). 2) Sinon la moyenne des ventes ramenée au km, l'ajustement plafonné à
         ± 20 % de la moyenne et le résultat gardé entre la plus basse et la plus haute vente. 3) Sinon la moyenne. */
      var kmEv = nombre(r.km), prev = nombre(ol.prevision), kmLu = nombre(ol.km), moy = nombre(ol.prixMoy), kmMoy = nombre(ol.kmMoy);
      /* 10 déc. (Maxime, Hyundai : « les très bas km ont une trop grosse disparité ») : un km de 0 = km pas inscrit ;
         sans prévision au km, des ventes faites loin du km de l'évaluation (Kona EV à 16 000 km comparé à des ventes à
         157 000 km) ne valent pas comme comparable : pas d'écart, « à relire au km » — une relecture donne la prévision. */
      if (kmEv !== null && kmEv < 100) kmEv = null;
      if (kmEv === null && !(r.km === null || r.km === undefined || r.km === '')) { olSource = 'km inconnu'; }
      else if (prev !== null && prev > 0 && (kmEv === null || (kmLu !== null && Math.abs(kmLu - kmEv) <= 5000))) { olv = prev; olSource = 'prévision au km'; }
      else if (moy !== null && moy > 0 && kmEv !== null && kmMoy !== null && Math.abs(kmMoy - kmEv) > KM_LOIN && Math.abs(kmMoy - kmEv) > kmEv * 0.6) {
        var pp = plusProche(vin, kmEv, ol);
        if (pp) { olv = pp.valeur; olSource = 'plus proche au km'; proche = pp; }
        else if (DETAILS[vin] && DETAILS[vin] !== 'attente') olSource = 'km loin';
        else { olSource = 'km loin'; demanderDetail(vin); }
      }
      else if (moy !== null && moy > 0) {
        var aj = kmEv === null ? null : AMX.openlane.ajuste(ol, kmEv);
        if (aj !== null) {
          aj = Math.max(moy * 0.8, Math.min(moy * 1.2, aj));
          var mn = nombre(ol.prixMin), mx = nombre(ol.prixMax);
          if (mn !== null && mn > 0) aj = Math.max(mn, aj);
          if (mx !== null && mx > 0) aj = Math.min(mx, aj);
          olv = Math.round(aj); olSource = 'moyenne au km';
        } else { olv = moy; olSource = 'moyenne'; }
      }
    }
    var interne = nombre(r.prixPaye), client = r.suivi ? nombre(r.suivi.valeurClient) : null;
    var val = base === 'client' ? client : interne;
    var ecart = (val !== null && olv !== null && olv > 0) ? val - olv : null;
    return { r: r, vin: vin, ol: ol, olv: olv, olSource: olSource, proche: proche, kmLoin: olSource === 'km loin', kmInconnu: olSource === 'km inconnu', nVentes: ol ? nombre(ol.nVentes) : null, interne: interne, client: client, val: val, ecart: ecart,
      pct: ecart === null ? null : ecart / olv * 100, lu: !!(ol && ol.luLe), sansVentes: !!(ol && ol.luLe && olv === null && !olSource) };
  }
  function ton(x) { return x.pct === null ? '' : (x.pct > SEUIL_PCT ? 'rouge' : (x.pct < -SEUIL_PCT ? 'vert' : 'neutre')); }

  function Vue(conteneur, mode) {
    var self = this;
    injecterCss();
    this.inv = mode === 'inv'; this.dom = this.inv ? 'inventaire' : 'evaluations';
    this.liste = null; this.erreur = ''; this.lecture = null; this.recherche = '';
    this.f = this.inv ? { periode: 'tout', base: 'interne', source: '', genre: '', etat: '', evaluateur: '', quoi: '', registre: AMX.memo.lire('evi_registre', ''), statut: '' }
      : { periode: AMX.memo.lire('evo_periode', '90'), base: AMX.memo.lire('evo_base', 'interne'), source: AMX.memo.lire('evo_source', ''), genre: AMX.memo.lire('evo_genre', 'detail'), etat: '', evaluateur: '', quoi: '' };
    this.torque = null; this.ctxGenre = { encan: {}, demandes: {} };
    this.tri = AMX.memo.lire(this.inv ? 'evi_tri' : 'evo_tri', 'ecart');
    this.concession = AMX.COMPAGNIE_CONCESSION[AMX.compagnieChoisie(this.dom)] || '';
    this.el = h('div.page.evo-page');
    this.elTete = h('div.entete-page'); this.elCies = h('div'); this.elFiltres = h('div.evo-filtres'); this.elPortee = h('div');
    this.elCorps = h('div');
    this.el.appendChild(this.elTete); this.el.appendChild(this.elCies); this.el.appendChild(this.elFiltres); this.el.appendChild(this.elPortee); this.el.appendChild(this.elCorps);
    conteneur.appendChild(this.el);
    this.construireTete(); this.construireFiltres();
    this.surCompagnie = function () { self.concession = AMX.COMPAGNIE_CONCESSION[AMX.compagnieChoisie(self.dom)] || ''; self.rendre(); };
    this.surOl = function () { self.rendre(); };
    this.surTache = function (e) { if (e.detail && /^(eval|inv|vente)Openlane/.test(e.detail.cle || '')) self.rendre(); };
    document.addEventListener('amx:tache', this.surTache);
    document.addEventListener('amx:compagnie', this.surCompagnie);
    document.addEventListener('amx:openlane', this.surOl);
    this.rendre();
    this.charger();
  }
  Vue.prototype.demonter = function () { document.removeEventListener('amx:compagnie', this.surCompagnie); document.removeEventListener('amx:openlane', this.surOl); document.removeEventListener('amx:tache', this.surTache); };

  Vue.prototype.charger = function (manuel) {
    var self = this;
    if (this.inv) {
      var pReg = AMX.inventaire.tout(!!manuel).then(function () {
        var out = [];
        ['DETAIL', 'CAN', 'US'].forEach(function (f) { (AMX.inventaire.enCache(f) || []).forEach(function (v) { if (STOCK_INV[v.statut] && v.vin) out.push({ v: v, f: f }); }); });
        self.brut = out; self.liste = true; self.erreur = '';
      });
      var pOl2 = AMX.openlane ? AMX.openlane.charger(!!manuel).catch(function () {}) : Promise.resolve();
      var pMr2 = AMX.marcheRegion ? AMX.marcheRegion.charger().then(function () { self.rendre(); }).catch(function () {}) : Promise.resolve();
      return Promise.all([pReg, pOl2, pMr2]).then(function () { self.rendre(); if (manuel) AMX.toast('Comparaison à jour', 'ok'); })
        .catch(function (e) { self.erreur = AMX.erreurTexte(e); self.rendre(); });
    }
    if (!this.liste && AMX.cacheLocal && AMX.cacheLocal.lireGz) AMX.cacheLocal.lireGz('evaluations', 7 * 86400000).then(function (o) { if (!self.liste && o && o.donnees && Array.isArray(o.donnees.evaluations)) { self.liste = o.donnees.evaluations; self.rendre(); } }).catch(function () {});
    var pEv = AMX.get({ evaluations: 1 }, { copie: 'evaluations', secours: false }).then(function (d) {
      if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || !d.ok) throw new Error((d && d.erreur) || 'Réponse inattendue du serveur');
      self.liste = d.evaluations || []; self.erreur = '';
    });
    var pOl = AMX.openlane ? AMX.openlane.charger(!!manuel).catch(function () {}) : Promise.resolve();
    /* L'archive Torque (une fois par page ; elle ne bouge plus depuis la fin de Torque). Une panne ne bloque pas le reste. */
    var pTq = (this.torque && !manuel) ? Promise.resolve() : AMX.get({ torque: 1 }, { copie: 'torque', secours: false, gz: true }).then(function (d) {
      if (d && d.ok && Array.isArray(d.evaluations)) { self.torque = d.evaluations.filter(function (t) { return nombre(t.valeurInterne); }).map(deTorque); self.rendre(); }
    }).catch(function () {});
    /* Achats à l'encan (achats entrés automatiquement) et demandes d'évaluation : pour séparer détail et wholesale. */
    var pMr = AMX.marcheRegion ? AMX.marcheRegion.charger().then(function () { self.rendre(); }).catch(function () {}) : Promise.resolve();
    var pGenre = Promise.all([
      AMX.get({ achatsAuto: 1 }, { secours: false }).catch(function () { return null; }),
      AMX.get({ evalDemandes: 1 }, { secours: false }).catch(function () { return null; })
    ]).then(function (res) {
      var ctx = { encan: {}, demandes: {} };
      ((res[0] && res[0].achats) || []).forEach(function (a) { if (a && a.vin) ctx.encan[String(a.vin).toUpperCase()] = 1; });
      ((res[1] && res[1].demandes) || []).forEach(function (d) { if (d && d.vin) ctx.demandes[String(d.vin).toUpperCase()] = 1; });
      self.ctxGenre = ctx; self.rendre();
    });
    return Promise.all([pEv, pOl, pTq, pGenre, pMr]).then(function () { self.rendre(); if (manuel) AMX.toast('Comparaison à jour', 'ok'); })
      .catch(function (e) { self.erreur = AMX.erreurTexte(e); self.rendre(); });
  };

  Vue.prototype.construireTete = function () {
    var self = this;
    this.btnLire = h('button.btn.primaire', { type: 'button', text: 'Lire OpenLane', onclick: function () { self.lireOpenlane(); } });
    var menu = AMX.menuActions([
      { texte: 'Rafraîchir', action: function () { self.charger(true); } },
      { texte: 'Exporter Excel', action: function () { self.exporter(); } },
      this.inv ? { texte: 'Inventaire occasion', action: function () { AMX.aller('inventaire', 'usage'); } }
        : { texte: 'Toutes les évaluations', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'liste' }); } }
    ]);
    this.elSous = h('p.doux.evo-sous');
    this.elTete.appendChild(h('div', [h('h1', { text: this.inv ? 'Comparaison OpenLane — inventaire' : 'Comparaison OpenLane' }), this.elSous]));
    this.elTete.appendChild(h('div.actions', [menu, boutonEinstein(function () {
      var cie = AMX.CONCESSIONS_TOUTES[self.concession] || 'toutes les concessions';
      return self.inv ? 'Analyse notre inventaire d\'occasion de ' + cie + ' contre OpenLane (inventaire_openlane) : quels véhicules risquent une perte au gros, en commençant par les plus vieux en stock, et quoi faire.'
        : 'Analyse les évaluations de ' + cie + ' contre OpenLane (comparaison_openlane) : qui paie au-dessus du gros et quoi corriger.'; }), this.btnLire]));
  };
  /* 11 déc. (Maxime : « ajoute Einstein ») : le bouton ouvre Einstein avec la question ; il lit les mêmes chiffres par ses outils. */
  function boutonEinstein(question) {
    if (!AMX.maxai || !AMX.maxai.ouvrir) return null;
    var b = h('button.btn.evo-einstein', { type: 'button', text: 'Analyser avec Einstein', title: 'Einstein lit ces chiffres et propose quoi faire' });
    b.addEventListener('click', function () { AMX.maxai.ouvrir(question()); });
    return b;
  }

  Vue.prototype.construireFiltres = function () {
    var self = this;
    function sel(options, valeur, change) { var s = h('select.saisie'); options.forEach(function (o) { s.appendChild(h('option', { value: o[0], text: o[1] })); }); s.value = valeur; s.addEventListener('change', function () { change(s.value); self.rendre(); }); return s; }
    this.inRech = h('input.saisie', { type: 'search', placeholder: this.inv ? 'NIV, # stock, modèle…' : 'NIV, modèle, client, évaluateur…' });
    this.inRech.addEventListener('input', function () { self.recherche = self.inRech.value; clearTimeout(self.tRech); self.tRech = setTimeout(function () { self.rendre(); }, 200); });
    if (this.inv) {
      this.elFiltres.appendChild(this.inRech);
      this.elFiltres.appendChild(sel(REGISTRES_INV, this.f.registre, function (v) { self.f.registre = v; AMX.memo.ecrire('evi_registre', v); }));
      this.elFiltres.appendChild(sel(STATUTS_INV, this.f.statut, function (v) { self.f.statut = v; }));
      this.elFiltres.appendChild(sel(TRIS_INV, this.tri, function (v) { self.tri = v; AMX.memo.ecrire('evi_tri', v); }));
      this.selEval = h('select');
      return;
    }
    this.selEval = h('select.saisie'); this.selEval.addEventListener('change', function () { self.f.evaluateur = self.selEval.value; self.rendre(); });
    this.elFiltres.appendChild(this.inRech);
    /* 10 déc. (Maxime : « je veux pouvoir choisir les dates manuellement ») : « Choisir les dates… » montre du / au. */
    var an = new Date().getFullYear();
    this.f.du = AMX.memo.lire('evo_du', an + '-01-01'); this.f.au = AMX.memo.lire('evo_au', '');
    var inDu = h('input.saisie', { type: 'date', value: this.f.du, title: 'Évaluées du' }), inAu = h('input.saisie', { type: 'date', value: this.f.au, title: 'au (vide = aujourd\'hui)' });
    var boiteDates = h('span.evo-dates', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center' } }, [h('span', { text: 'du' }), inDu, h('span', { text: 'au' }), inAu]);
    function majDates() { boiteDates.style.display = self.f.periode === 'dates' ? 'inline-flex' : 'none'; }
    inDu.addEventListener('change', function () { self.f.du = inDu.value; AMX.memo.ecrire('evo_du', inDu.value); self.rendre(); });
    inAu.addEventListener('change', function () { self.f.au = inAu.value; AMX.memo.ecrire('evo_au', inAu.value); self.rendre(); });
    this.elFiltres.appendChild(sel(PERIODES, this.f.periode, function (v) { self.f.periode = v; AMX.memo.ecrire('evo_periode', v); majDates(); }));
    this.elFiltres.appendChild(boiteDates); majDates();
    this.elFiltres.appendChild(sel(GENRES, this.f.genre, function (v) { self.f.genre = v; AMX.memo.ecrire('evo_genre', v); }));
    this.elFiltres.appendChild(sel(SOURCES, this.f.source, function (v) { self.f.source = v; AMX.memo.ecrire('evo_source', v); }));
    this.elFiltres.appendChild(sel(BASES, this.f.base, function (v) { self.f.base = v; AMX.memo.ecrire('evo_base', v); }));
    this.elFiltres.appendChild(sel(ETATS, this.f.etat, function (v) { self.f.etat = v; }));
    this.elFiltres.appendChild(this.selEval);
    this.elFiltres.appendChild(sel(TRIS, this.tri, function (v) { self.tri = v; AMX.memo.ecrire('evo_tri', v); }));
  };

  Vue.prototype.garde = function (x, sauf) {
    var r = x.r, f = this.f;
    if (this.inv) {
      if (this.concession && r.concession !== this.concession) return false;
      if (f.registre && r.registre !== f.registre) return false;
      if (f.statut && r.statutInv !== f.statut) return false;
      if (sauf !== 'quoi' && f.quoi && !this.gardeQuoi(x)) return false;
      if (this.recherche && !AMX.correspond([r.vin, r.stock, vehicule(r), r.version, r.modeleRegistre], this.recherche)) return false;
      return true;
    }
    if (this.concession && concessionDe(r) !== this.concession) return false;
    var t = new Date(r.dateMaj).getTime();
    if (sauf !== 'periode' && !isNaN(t)) {
      if (f.periode === 'dates') {
        if (f.du && t < new Date(f.du + 'T00:00:00').getTime()) return false;
        if (f.au && t > new Date(f.au + 'T23:59:59').getTime()) return false;
      } else if (t < debut(f.periode)) return false;
    }
    if (r.source !== 'torque' && r.statut === 'auto' && !(r.suivi && r.suivi.client)) return false;
    if (f.genre && genreDe(r, this.ctxGenre) !== f.genre) return false;
    if (f.source === 'scan' && r.source === 'torque') return false;
    if (f.source === 'torque' && r.source !== 'torque') return false;   /* une analyse automatique sans client n'est pas une évaluation */
    var s = st(r);
    if (f.etat === 'repris' && !REPRIS[s]) return false;
    if (f.etat === 'perdu' && s !== 'perdu') return false;
    if (f.etat === 'cours' && (REPRIS[s] || s === 'perdu')) return false;
    if (sauf !== 'evaluateur' && f.evaluateur && evaluateur(r) !== f.evaluateur) return false;
    if (sauf !== 'quoi' && f.quoi && !this.gardeQuoi(x)) return false;
    if (this.recherche && !AMX.correspond([r.vin, vehicule(r), r.version, r.suivi && r.suivi.client, r.suivi && r.suivi.conseiller, evaluateur(r)], this.recherche)) return false;
    return true;
  };
  Vue.prototype.gardeQuoi = function (x) {
    var f = this.f;
    {
      if (f.quoi === 'compare' && x.ecart === null) return false;
      if (f.quoi === 'dessus' && !(x.pct !== null && x.pct > SEUIL_PCT)) return false;
      if (f.quoi === 'dessous' && !(x.pct !== null && x.pct < -SEUIL_PCT)) return false;
      if (f.quoi === 'aLire' && (x.lu || !vinOk(x.vin))) return false;
      if (f.quoi === 'kmLoin' && !x.kmLoin) return false;
      if (f.quoi === 'sansVal' && !(x.lu && x.val === null)) return false;
    }
    return true;
  };

  Vue.prototype.lignes = function () {
    var base = this.f.base, vus = {}, out = [];
    if (this.inv) {
      var exclus = this.exclus = [];
      (this.brut || []).forEach(function (o) { var v = String(o.v.vin || '').toUpperCase(); if (!v || vus[v]) return; vus[v] = 1; var x = calcul(deRegistre(o.v, o.f), 'interne');
        if (coutPartiel(x)) exclus.push(x); else out.push(x); });
      return out;
    }
    /* Le registre a une ligne par NIV et par évaluation ; on garde la plus récente par NIV. */
    (this.liste || []).concat(this.torque || []).sort(function (a, b) { return String(b.dateMaj).localeCompare(String(a.dateMaj)); }).forEach(function (r) {
      var v = String(r.vin || '').toUpperCase(); if (!v || vus[v]) return; vus[v] = 1; out.push(calcul(r, base));
    });
    return out;
  };

  Vue.prototype.rendre = function () {
    var self = this, voit = AMX.voitCouts ? AMX.voitCouts() : true;
    var inv = this.inv, sg = inv ? -1 : 1, unite = inv ? ['véhicule', 'véhicules'] : ['évaluation', 'évaluations'];
    AMX.barreConcessions(this.elCies, { domaine: this.dom, valeur: AMX.CONCESSION_COMPAGNIE[this.concession] || '', onchange: function (c) { AMX.choisirCompagnie(c); } });
    this.elCorps.innerHTML = '';
    if (!voit) { this.elCorps.appendChild(h('div.vide', { text: 'Cette comparaison montre des montants : elle est réservée aux comptes qui voient les coûts.' })); return; }
    if (this.erreur && !this.liste) { this.elCorps.appendChild(h('div.vide', { text: 'Impossible de charger ' + (inv ? 'l\'inventaire' : 'les évaluations') + ' — ' + this.erreur })); return; }
    if (!this.liste) { this.elCorps.appendChild(AMX.chargeur ? AMX.chargeur(inv ? 'Lecture de l\'inventaire' : 'Lecture des évaluations') : h('p', { text: 'Lecture…' })); return; }

    var toutes = this.lignes();
    /* Évaluateurs (comptés avec les autres filtres) */
    var cEval = {}; toutes.forEach(function (x) { if (self.garde(x, 'evaluateur')) { var e = evaluateur(x.r); cEval[e] = (cEval[e] || 0) + 1; } });
    this.selEval.innerHTML = ''; this.selEval.appendChild(h('option', { value: '', text: 'Tous les évaluateurs' }));
    Object.keys(cEval).sort().forEach(function (e) { self.selEval.appendChild(h('option', { value: e, text: e + ' (' + cEval[e] + ')' })); });
    this.selEval.value = cEval[this.f.evaluateur] ? this.f.evaluateur : ''; if (!this.selEval.value) this.f.evaluateur = '';

    var avant = toutes.filter(function (x) { return self.garde(x, 'quoi'); });
    var liste = avant.filter(function (x) { return self.garde(x); });
    var comp = avant.filter(function (x) { return x.ecart !== null; });
    var aLire = avant.filter(function (x) { return !x.lu && vinOk(x.vin); });
    var kmLoin = avant.filter(function (x) { return x.kmLoin; });
    this.aLire = aLire; this.avant = avant;
    var tl = AMX.taches.get(cleTache(this.concession, inv));
    this.btnLire.textContent = tl ? 'Arrêter la lecture (' + tl.faits + ' / ' + tl.total + ')' : 'Lire OpenLane…';
    this.btnLire.title = tl ? '' : (aLire.length ? aLire.length + ' jamais lus · ou relire par dates' : (inv ? 'Relire par dates d\'entrée au registre' : 'Relire par dates d\'évaluation'));
    this.btnLire.disabled = false;
    var lbBase = this.f.base === 'client' ? 'valeur offerte au client' : 'valeur de l\'évaluateur';
    this.elSous.textContent = inv ? 'Le coût de chaque occasion en stock (registres Detail, Canada, É.-U.) comparé à la valeur OpenLane au km du véhicule.' : 'Votre ' + lbBase + ' comparée à la valeur OpenLane au km de l\'évaluation.';

    var noms = { '': 'Toutes', compare: 'Comparées', dessus: 'Au-dessus d\'OpenLane', dessous: 'Sous OpenLane', aLire: 'OpenLane à lire', sansVal: 'Sans valeur', kmLoin: 'À relire au km' };
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: unite, contexte: inv ? 'achetés, en transit QC ou en stock' : (PERIODES.filter(function (p) { return p[0] === self.f.periode; })[0] || [])[1],
      filtres: [this.f.quoi ? noms[this.f.quoi] : '', inv && this.f.registre ? NOMS_REG[this.f.registre] : '', inv && this.f.statut ? NOMS_STATUT_INV[this.f.statut] : '', this.f.evaluateur, this.recherche ? '« ' + this.recherche + ' »' : ''].filter(Boolean),
      effacer: function () { self.f.quoi = ''; self.f.evaluateur = ''; self.recherche = ''; self.inRech.value = ''; self.rendre(); } });

    /* Tuiles (cliquables = filtre) */
    var dessus = comp.filter(function (x) { return x.pct > SEUIL_PCT; }), dessous = comp.filter(function (x) { return x.pct < -SEUIL_PCT; });
    var somme = comp.reduce(function (s, x) { return s + x.ecart; }, 0), sommeOl = comp.reduce(function (s, x) { return s + x.olv; }, 0);
    var moyPct = sommeOl ? somme / sommeOl * 100 : null;
    function tuile(quoi, titre, valeur, sous, t) {
      var corps = [h('div.evo-t-titre', { text: titre }), h('div.evo-t-v', { text: valeur }), h('div.evo-t-sous', { text: sous })];
      if (quoi === null) return h('div.evo-tuile.fixe' + (t ? '.' + t : ''), corps);
      var b = h('button.evo-tuile' + (t ? '.' + t : '') + (self.f.quoi === quoi ? '.actif' : ''), { type: 'button' }, corps);
      b.addEventListener('click', function () { self.f.quoi = self.f.quoi === quoi ? '' : quoi; self.rendre(); });
      return b;
    }
    this.elCorps.appendChild(h('div.evo-tuiles', [
      tuile('compare', inv ? 'Comparés à OpenLane' : 'Comparées à OpenLane', String(comp.length), 'sur ' + avant.length + ' ' + unite[1], ''),
      tuile(null, 'Écart moyen', moyPct === null ? '—' : pct(moyPct * sg), comp.length ? 'moyenne ' + signe(somme / comp.length * sg) + ' par véhicule' : 'aucune comparaison', moyPct === null ? '' : (moyPct > SEUIL_PCT ? 'rouge' : (moyPct < -SEUIL_PCT ? 'vert' : ''))),
      tuile('dessus', inv ? 'Coût au-dessus d\'OpenLane' : 'Au-dessus d\'OpenLane', String(dessus.length), 'plus de ' + SEUIL_PCT + ' % au-dessus' + (inv && dessus.length ? ' · ' + signe(-dessus.reduce(function (s, x) { return s + x.ecart; }, 0)) : ''), dessus.length ? 'rouge' : ''),
      tuile('dessous', inv ? 'Coût sous OpenLane' : 'Sous OpenLane', String(dessous.length), 'plus de ' + SEUIL_PCT + ' % en dessous', 'vert'),
      tuile('aLire', 'OpenLane à lire', String(aLire.length), 'jamais lus chez OpenLane', aLire.length ? 'ambre' : ''),
      tuile('kmLoin', 'À relire au km', String(kmLoin.length), 'ventes OpenLane loin du km : pas comparées', kmLoin.length ? 'ambre' : '')
    ]));

    /* Tableaux de variations */
    function groupe(titre, cle) {
      var g = {};
      liste.forEach(function (x) { if (x.ecart === null) return; var k = cle(x); var o = g[k] = g[k] || { n: 0, e: 0, ol: 0, dessus: 0 }; o.n++; o.e += x.ecart; o.ol += x.olv; if (x.pct > SEUIL_PCT) o.dessus++; });
      var cles = Object.keys(g); if (!cles.length) return null;
      cles.sort(function (a, b) { return titre === 'Par mois' ? b.localeCompare(a) : g[b].n - g[a].n; });
      var tb = h('tbody');
      cles.forEach(function (k) {
        var o = g[k], p = o.ol ? o.e / o.ol * 100 : null;
        tb.appendChild(h('tr', [h('td', { text: titre === 'Par mois' ? moisTexte(k) : k }), h('td.num', { text: String(o.n) }), h('td.num', { text: signe(o.e / o.n * sg) }),
          h('td.num.' + (p > SEUIL_PCT ? 'rouge' : (p < -SEUIL_PCT ? 'vert' : 'neutre')), { text: pct(p === null ? null : p * sg) }), h('td.num', { text: o.dessus ? String(o.dessus) : '—' })]));
      });
      return h('div.carte.evo-groupe', [h('h3', { text: titre }), h('table.evo-table', [h('thead', [h('tr', [h('th', { text: '' }), h('th.num', { text: 'Comparées' }), h('th.num', { text: 'Écart moyen' }), h('th.num', { text: 'Écart %' }), h('th.num', { text: 'Au-dessus' })])]), tb])]);
    }
    var grp = inv ? [groupe('Par registre', function (x) { return NOMS_REG[x.r.registre] || x.r.registre; }),
      this.concession ? null : groupe('Par concession', function (x) { return AMX.CONCESSIONS_TOUTES[x.r.concession] || x.r.compagnie || '(sans concession)'; }),
      groupe('Par âge en stock', function (x) { var j = joursDepuis(x.r.dateMaj); return j === null ? '(date inconnue)' : j <= 30 ? '0 à 30 jours' : j <= 60 ? '31 à 60 jours' : j <= 90 ? '61 à 90 jours' : 'plus de 90 jours'; })].filter(Boolean)
      : [groupe('Par évaluateur', function (x) { return evaluateur(x.r); }),
      this.concession ? null : groupe('Par concession', function (x) { return AMX.CONCESSIONS_TOUTES[concessionDe(x.r)] || concessionDe(x.r); }),
      groupe('Par mois', function (x) { return String(x.r.dateMaj || '').slice(0, 7); })].filter(Boolean);
    if (grp.length) this.elCorps.appendChild(h('div.evo-groupes', grp));

    /* Liste */
    var tri = this.tri;
    liste.sort(function (a, b) {
      if (tri === 'date') return String(b.r.dateMaj).localeCompare(String(a.r.dateMaj));
      if (tri === 'age') return String(a.r.dateMaj || '9').localeCompare(String(b.r.dateMaj || '9'));
      var pa = a.pct === null ? (tri === 'ecart' ? -1e9 : 1e9) : a.pct, pb = b.pct === null ? (tri === 'ecart' ? -1e9 : 1e9) : b.pct;
      return tri === 'ecart' ? pb - pa : pa - pb;
    });
    var tb = h('tbody'), max = 400;
    liste.slice(0, max).forEach(function (x) {
      var r = x.r, s = (AMX.evalListes && AMX.evalListes.statuts || []).filter(function (z) { return z[0] === st(r); })[0];
      var kmK = function (n) { return Math.round(n / 1000).toLocaleString('fr-CA') + ' k km'; };
      if (x.proche) {
        var pr = x.proche, txtP = 'vente la plus proche : ' + argent(pr.vente.prix) + ' à ' + kmK(pr.vente.km) + ' · ' + signe(pr.ajustement) + ' (' + pr.taux.toFixed(2).replace('.', ',') + ' $/km)';
        var titP = 'Les ventes OpenLane sont loin du km de l\'évaluation (' + kmK(nombre(x.ol.kmMoy)) + ' en moy.). Valeur = la vente la plus proche en km (' + argent(pr.vente.prix) + ', ' + kmK(pr.vente.km) + (pr.vente.date ? ', ' + String(pr.vente.date).slice(0, 10) : '') + ') ' + (pr.ajustement >= 0 ? 'plus une appréciation' : 'moins une dépréciation') + ' de ' + pr.taux.toFixed(2).replace('.', ',') + ' $ par km d\'écart (' + (pr.tauxSource === 'ventes' ? 'pente tirée des ' + pr.n + ' ventes' : 'taux par défaut') + '). À prendre avec prudence.';
        x.olCellPerso = [h('div', { text: argent(x.olv) }), h('div.mini', { text: txtP, title: titP })];
      }
      var olCell = x.olCellPerso ? x.olCellPerso : x.olv !== null ? [h('div', { text: argent(x.olv) }), h('div.mini', { text: (x.nVentes || 0) + ' ventes · ' + x.olSource + (x.ol && nombre(x.ol.kmMoy) ? ' · ventes à ' + Math.round(nombre(x.ol.kmMoy) / 1000) + ' k km en moy.' : ''), title: 'Prévision OpenLane au km de l\'évaluation : ' + (x.ol && x.ol.prevision ? argent(nombre(x.ol.prevision)) : '—') + ' · moyenne des ventes : ' + (x.ol && x.ol.prixMoy ? argent(nombre(x.ol.prixMoy)) : '—') + ' (' + (x.ol && x.ol.prixMin ? argent(nombre(x.ol.prixMin)) : '—') + ' à ' + (x.ol && x.ol.prixMax ? argent(nombre(x.ol.prixMax)) : '—') + ')' })]
        : x.kmLoin ? [h('span.doux', { text: DETAILS[x.vin] === 'attente' ? 'calcul au km en cours…' : 'à relire au km', title: 'Les ventes OpenLane (' + Math.round(nombre(x.ol.kmMoy) / 1000) + ' k km en moy.) sont trop loin du km de l\'évaluation pour comparer. Relire OpenLane donne la prévision à ce km.' }), h('div.mini', { text: 'ventes à ' + Math.round(nombre(x.ol.kmMoy) / 1000) + ' k km en moy.' })]
        : x.kmInconnu ? [h('span.doux', { text: 'km pas inscrit' })]
        : [h('span.doux', { text: x.sansVentes ? 'aucune vente comparable' : (vinOk(x.vin) ? 'pas encore lu' : 'NIV incomplet') })];
      var moisCells = HORIZONS.map(function (m) { var n = m.jours, p = prevision(x, n); if (!p) return h('td.num', [h('span.doux', { text: '—' })]);
          var t = 'OpenLane prévu à la fin de ' + m.nom.toLowerCase() + ' ' + m.annee + ' (' + n + ' jours) : ' + argent(p.valeur) + ' (' + pct(p.pct) + ', ' + p.texte + ')' + (p.ecart === null ? '' : (inv ? '. OpenLane moins le coût : ' : '. Écart avec notre valeur : ') + signe(p.ecart * sg) + ' (' + pct(p.ecartPct * sg) + ')');
          return h('td.num.evo-ecart.' + (p.ecartPct === null ? 'neutre' : p.ecartPct > SEUIL_PCT ? 'rouge' : p.ecartPct < -SEUIL_PCT ? 'vert' : 'neutre'), { title: t }, p.ecart === null ? [h('div', { text: argent(p.valeur) })] : [h('div', { text: signe(p.ecart * sg) }), h('div.mini', { text: argent(p.valeur) })]); });
      if (inv) {
        var jrs = joursDepuis(r.dateMaj);
        var trI = h('tr.evo-ligne.' + (ton(x) || 'aucun'), { title: 'Voir le topo du véhicule' }, [
          h('td', [h('div', { text: r.dateMaj ? AMX.fmtDate(r.dateMaj) : '—' }), h('div.mini', { text: jrs === null ? '' : jrs + ' j en stock' })]),
          h('td', [h('b', { text: vehicule(r) }), h('div.mini', { text: [r.version, r.km ? Math.round(nombre(r.km)).toLocaleString('fr-CA') + ' km' + (r.kmFiche ? ' (fiche d\'achat)' : '') : 'km inconnu', x.vin].filter(Boolean).join(' · ') })]),
          h('td', [h('div', { text: (NOMS_REG[r.registre] || r.registre) + (r.stock ? ' · # ' + r.stock : '') }), h('div.mini', { text: [NOMS_STATUT_INV[r.statutInv] || r.statutInv, AMX.CONCESSIONS_TOUTES[r.concession] || r.compagnie].filter(Boolean).join(' · ') })]),
          h('td.num', { text: x.interne !== null && x.interne > 0 ? argent(x.interne) : '—', title: x.interne > 0 ? 'Coût du registre' : 'Pas de coût au registre' }),
          h('td.num', olCell),
          moisCells,
          h('td.num.evo-ecart.' + (ton(x) || 'neutre'), x.ecart === null ? [h('span.doux', { text: '—' })] : [h('div', { text: signe(-x.ecart) }), h('div.mini', { text: pct(-x.pct) })])
        ]);
        trI.addEventListener('click', function () { ficheRapide(x); });
        tb.appendChild(trI);
        return;
      }
      var tr = h('tr.evo-ligne.' + (ton(x) || 'aucun'), { title: 'Ouvrir l\'évaluation' }, [
        h('td', [h('div', { text: r.dateMaj ? AMX.fmtDate(r.dateMaj) : '' }), r.source === 'torque' ? h('span.badge.sans-point.gris', { text: 'Torque' }) : null]),
        h('td', [h('b', { text: vehicule(r) }), h('div.mini', { text: [r.version, r.km ? Math.round(nombre(r.km)).toLocaleString('fr-CA') + ' km' : '', x.vin].filter(Boolean).join(' · ') })]),
        h('td', [h('div', { text: evaluateur(r) }), h('div.mini', { text: [r.suivi && r.suivi.client, s ? s[1] : ''].filter(Boolean).join(' · ') })]),
        h('td.num', { text: argent(x.interne) }),
        h('td.num', { text: argent(x.client) }),
        h('td.num', olCell),
        moisCells,
        h('td.num.evo-ecart.' + (ton(x) || 'neutre'), x.ecart === null ? [h('span.doux', { text: '—' })] : [h('div', { text: signe(x.ecart) }), h('div.mini', { text: pct(x.pct) })])
      ]);
      tr.addEventListener('click', function () {
        if (r.source === 'torque') AMX.aller('inventaire', 'evaluations', { vue: 'torque', vin: x.vin, id: r.torqueId });
        else AMX.aller('inventaire', 'evaluations', { vue: 'evaluation', vin: x.vin, lecture: 1 });
      });
      tb.appendChild(tr);
    });
    var lb = this.f.base === 'client' ? 'client' : 'évaluateur';
    this.elCorps.appendChild(h('div.carte.evo-liste', [
      h('div.evo-defile', [h('table.evo-table.evo-grande', [h('thead', [h('tr.evo-tete-mois', [h('th', { colSpan: inv ? 5 : 6 }), h('th.evo-lien-mois', { colSpan: HORIZONS.length }, [h('a', { href: '#', text: 'Variation des prix et sources ›', onclick: function (e) { e.preventDefault(); resumeSaison(); } })]), h('th')]), inv ? h('tr', [h('th', { text: 'Entré le' }), h('th', { text: 'Véhicule' }), h('th', { text: 'Registre · # stock' }), h('th.num', { text: 'Coût' }), h('th.num', { text: 'OpenLane' }),
        HORIZONS.map(function (m) { return h('th.num', { text: m.nom, title: 'Valeur OpenLane prévue à la fin de ' + m.nom.toLowerCase() + ' ' + m.annee + ' moins le coût (saison seulement, sans usure) ; négatif = le coût est plus haut. La valeur prévue est sous l\'écart.' }); }), h('th.num', { text: 'Écart (OpenLane − coût)', title: 'Négatif = le coût est plus haut que la valeur OpenLane' })]) : h('tr', [h('th', { text: 'Date' }), h('th', { text: 'Véhicule' }), h('th', { text: 'Évaluateur · client' }),
        h('th.num', { text: 'Évaluateur' }), h('th.num', { text: 'Offert au client' }), h('th.num', { text: 'OpenLane' }), HORIZONS.map(function (m) { return h('th.num', { text: m.nom, title: 'Notre valeur moins la valeur OpenLane prévue à la fin de ' + m.nom.toLowerCase() + ' ' + m.annee + ', saison seulement, sans usure (la valeur prévue est sous l\'écart)' }); }), h('th.num', { text: 'Écart (' + lb + ')' })])]), tb])]),
      liste.length > max ? h('p.doux', { text: 'Les ' + max + ' premières sur ' + liste.length + ' — exportez pour tout voir.' }) : null,
      !liste.length ? h('div.vide', { text: inv ? 'Aucun véhicule pour ces filtres.' : 'Aucune évaluation pour ces filtres.' }) : null
    ]));
    if (inv && this.exclus && this.exclus.length) {
      var exV = this.exclus.filter(function (x) { return !self.concession || x.r.concession === self.concession; });
      if (exV.length) this.elCorps.appendChild(h('details.carte.evo-exclus', [h('summary', { text: exV.length + ' véhicule' + (exV.length > 1 ? 's' : '') + ' exclu' + (exV.length > 1 ? 's' : '') + ' : le coût au registre n\'est qu\'un bon de travail (sous ' + PARTIEL_PCT + ' % de la valeur OpenLane, ou sous ' + argent(PARTIEL_MIN) + ')' }),
        h('table.evo-table', [h('tbody', exV.map(function (x) { var r = x.r; return h('tr', [h('td', { text: vehicule(r) }), h('td', { text: (NOMS_REG[r.registre] || r.registre) + (r.stock ? ' · # ' + r.stock : '') + ' · ' + (AMX.CONCESSIONS_TOUTES[r.concession] || r.compagnie) }), h('td.num', { text: 'coût ' + argent(x.interne) }), h('td.num', { text: x.olv ? 'OpenLane ' + argent(x.olv) : '' })]); }))])]));
    }
    if (inv) { this.elCorps.appendChild(h('p.doux.evo-note', { text: 'OpenLane = la prévision d\'OpenLane calculée pour le km du véhicule (km de la fiche d\'achat, sinon celui lu chez OpenLane) ; sans prévision, la moyenne des ventes à l\'encan du même modèle ramenée au km, sans dépasser ± 20 % ni sortir des ventes vues ; loin du km des ventes, la vente la plus proche corrigée au km. Un coût au-dessus d\'OpenLane de plus de ' + SEUIL_PCT + ' % est en rouge : au gros, ce véhicule se vendrait à perte. Écart = valeur OpenLane moins le coût : négatif quand le coût est plus haut que le marché. Les quatre colonnes des mois = la valeur OpenLane prévue à la fin de ce mois (en petit) moins le coût : saison seulement, sans usure. Seulement les occasions achetées, en transit QC ou en stock des trois registres.' })); return; }
    this.elCorps.appendChild(h('p.doux.evo-note', { text: 'OpenLane = la prévision d\'OpenLane calculée pour le km de l\'évaluation ; sans prévision, la moyenne des ventes à l\'encan du même modèle (90 jours, même version si possible) ramenée au km, sans dépasser ± 20 % ni sortir des ventes vues. Une évaluation au-dessus d\'OpenLane de plus de ' + SEUIL_PCT + ' % est en rouge : on a donné plus que ce que le véhicule vaut au gros. Les quatre colonnes des mois qui viennent = notre valeur moins la valeur OpenLane prévue à la fin de ce mois (en petit) : seulement la saison du genre, tirée de nos évaluations Torque et ScanAutomax et des ventes à l\'encan (le creux de décembre-janvier, la remontée de février-mars), sans usure. Une seule ligne par NIV : la plus récente, ScanAutomax ou Torque (valeur interne de Torque = valeur de l\'évaluateur).' }));
  };
  function moisTexte(k) { var m = /^(\d{4})-(\d{2})$/.exec(k); if (!m) return k || '—'; return ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][Number(m[2]) - 1] + ' ' + m[1]; }

  /* Lecture en direct des NIV jamais lus (session OpenLane du site), 3 à la fois ; un 2e clic arrête. */
  /* 10 déc. (Maxime : « plus clair et attaché à l'icône verte plutôt que Actions ») : le bouton vert ouvre UNE fenêtre —
     1) les évaluations jamais lues chez OpenLane, ou 2) relire celles faites entre deux dates (prévision au km de l'évaluation).
     Pendant une lecture, le même bouton l'arrête. Les autres filtres de la page (concession, détail / wholesale, source,
     statut, évaluateur, recherche) s'appliquent. */
  Vue.prototype.lireOpenlane = function () {
    var self = this;
    var inv = this.inv, mot = inv ? ['véhicule', 'véhicules'] : ['évaluation', 'évaluations'];
    if (AMX.taches.get(cleTache(this.concession, inv))) { AMX.taches.arreter(cleTache(this.concession, inv)); return; }
    function cieDe(x) { return inv ? (x.r.compagnie || '') : (AMX.CONCESSION_COMPAGNIE[concessionDe(x.r)] || ''); }
    var an = new Date().getFullYear(), auj = new Date().toISOString().slice(0, 10);
    var mode = (this.aLire || []).length ? 'jamais' : 'dates';
    var du = h('input.saisie', { type: 'date', value: (this.f.periode === 'dates' && this.f.du) || (an + '-01-01') });
    var au = h('input.saisie', { type: 'date', value: (this.f.periode === 'dates' && this.f.au) || auj });
    var seul = h('input', { type: 'checkbox', checked: true });
    var reprise = h('input', { type: 'checkbox', checked: true }), nRepris = 0;
    function luRecent(vin) { var o = AMX.openlane && AMX.openlane.valeur(vin); var t = o && o.luLe ? new Date(o.luLe).getTime() : 0; return t && Date.now() - t < REPRISE_MS; }
    function jamais() { return (self.aLire || []).map(function (x) { return { vin: x.vin, km: nombre(x.r.km), cie: cieDe(x) }; }); }
    function parDates() {
      nRepris = 0;
      var d0 = du.value ? new Date(du.value + 'T00:00:00').getTime() : 0, d1 = au.value ? new Date(au.value + 'T23:59:59').getTime() : Date.now();
      return (self.lignes ? self.lignes() : []).filter(function (x) {
        if (!vinOk(x.vin) || !self.garde(x, 'periode')) return false;
        var t = new Date(x.r.dateMaj).getTime(); if (isNaN(t) || t < d0 || t > d1) return false;
        if (seul.checked && x.olSource === 'prévision au km') return false;
        if (reprise.checked && luRecent(x.vin)) { nRepris++; return false; }
        return true;
      }).map(function (x) { return { vin: x.vin, km: nombre(x.r.km), cie: cieDe(x), forcer: true }; });
    }
    var carteJ = h('button.evo-choix', { type: 'button' }), carteD = h('button.evo-choix', { type: 'button' });
    var zoneDates = h('div.evo-choix-dates', [
      h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap' } }, [h('label.champ', [h('span', { text: inv ? 'Entrés au registre du' : 'Évaluées du' }), du]), h('label.champ', [h('span', { text: 'au' }), au])]),
      h('label.case', [seul, h('span', { text: 'Sauter celles qui ont déjà la prévision OpenLane à leur km' })]),
      h('label.case', [reprise, h('span', { text: 'Reprendre où j\'étais : sauter celles déjà lues depuis 24 h (chaque véhicule est gardé dès qu\'il est lu)' })])
    ]);
    var info = h('p.evo-choix-total');
    var m;
    function maj() {
      var nJ = jamais().length, nD = parDates().length;
      AMX.vider(carteJ); AMX.vider(carteD);
      carteJ.appendChild(h('b', { text: inv ? 'Les jamais lus' : 'Les jamais lues' })); carteJ.appendChild(h('span', { text: nJ + ' ' + mot[nJ > 1 ? 1 : 0] + ' sans valeur OpenLane' }));
      carteD.appendChild(h('b', { text: 'Relire par dates' })); carteD.appendChild(h('span', { text: inv ? 'Choisissez les dates d\'entrée au registre — donne la prévision au km' : 'Choisissez les dates d\'évaluation — donne la prévision au km' }));
      carteJ.classList.toggle('actif', mode === 'jamais'); carteD.classList.toggle('actif', mode === 'dates');
      carteJ.disabled = !nJ;
      zoneDates.style.display = mode === 'dates' ? '' : 'none';
      var n = mode === 'jamais' ? nJ : nD;
      var dejaTxt = mode === 'dates' && nRepris ? ' ' + nRepris + ' déjà lue' + (nRepris > 1 ? 's' : '') + ' depuis 24 h, sautée' + (nRepris > 1 ? 's' : '') + '.' : '';
      info.textContent = (n ? n + ' ' + mot[n > 1 ? 1 : 0] + ' seront lus chez OpenLane, 3 à la fois. Vous pouvez changer de page ou de concession et lancer une autre lecture : chacune continue (bande en bas à gauche).' : (inv ? 'Aucun véhicule à lire avec ces choix.' : 'Aucune évaluation à lire avec ces choix.')) + dejaTxt;
      var pieds = document.querySelectorAll('.modale-pied'), b = pieds.length ? pieds[pieds.length - 1].querySelector('.primaire') : null;
      if (b) { b.disabled = !n; b.textContent = n ? 'Lire ' + n + ' ' + mot[n > 1 ? 1 : 0] : 'Rien à lire'; }
    }
    carteJ.onclick = function () { mode = 'jamais'; maj(); };
    carteD.onclick = function () { mode = 'dates'; maj(); };
    [du, au, seul, reprise].forEach(function (e) { e.addEventListener('change', maj); });
    m = AMX.modale({ titre: 'Lire les valeurs OpenLane — ' + nomConc(self.concession), corps: h('div.evo-choix-corps', [
      h('p.doux', { text: inv ? 'Que voulez-vous lire ? Les filtres de la page (concession, registre, statut, recherche) s\'appliquent.' : 'Que voulez-vous lire ? Les filtres de la page (concession, détail / wholesale, statut, évaluateur) s\'appliquent.' }),
      h('div.evo-choix-rang', [carteJ, carteD]), zoneDates, info]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Lire', classe: 'primaire', action: function (fermer) {
        var file = mode === 'jamais' ? jamais() : parDates();
        if (!file.length) { AMX.toast('Rien à lire avec ces choix.', 'attention'); return; }
        fermer(); lireEnFond(file, self.concession, inv); self.rendre();
      } }] });
    maj();
  };
  Vue.prototype.relireParDate = function () { this.lireOpenlane(); };

  /* 10 déc. : la lecture vit hors de la page (AMX.taches) — elle continue quand on change de page. */
  /* 10 déc. (Maxime : « lire OpenLane dans toutes les concessions en même temps ») : une lecture par concession
     (clé evalOpenlane:<concession>) — changer de concession ne l'arrête pas, et on peut en partir une autre. */
  var REPRISE_MS = 24 * 3600000;   /* 10 déc. : une relecture arrêtée reprend où elle était (les NIV lus depuis 24 h sont sautés) */
  function cleTache(conc, inv) { return (inv === 'vente' ? 'venteOpenlane:' : inv ? 'invOpenlane:' : 'evalOpenlane:') + (conc || 'toutes'); }
  function nomConc(conc) { return conc ? (AMX.CONCESSIONS_TOUTES[conc] || conc) : 'toutes les concessions'; }
  function lireEnFond(file, conc, inv) {
    var t = AMX.taches.lancer(cleTache(conc, inv), { titre: (inv === 'vente' ? 'OpenLane ventes — ' : inv ? 'OpenLane inventaire — ' : 'OpenLane — ') + nomConc(conc), total: file.length, page: inv === 'vente' ? '#/inventaire/invopenlane?voir=ventes' : inv ? '#/inventaire/invopenlane' : '#/inventaire/evaluations?vue=openlane' });
    if (!t) return;
    var avec = 0, erreurs = 0, nonConnecte = false;
    function suivant() {
      if (t.arret || !file.length) return Promise.resolve();
      var x = file.shift();
      return AMX.openlane.direct(x.vin, x.km, { source: inv === 'vente' ? 'vente' : inv ? 'inventaire' : 'evaluation', compagnie: x.cie, forcer: !!x.forcer }).then(function (r) {
        if (r && r.nonConnecte) { t.arret = true; nonConnecte = true; return; }
        if (r && r.ok && r.valeur && (r.valeur.prixMoy || r.valeur.prevision)) avec++;
      }, function () { erreurs++; }).then(function () { t.faits++; t.detail = avec + ' avec des ventes'; AMX.taches.maj(t); return suivant(); });
    }
    Promise.all([suivant(), suivant(), suivant()]).then(function () {
      if (nonConnecte) AMX.taches.finir(t, 'OpenLane n\'est pas connecté au site : ouvrez OpenLane (Outils › Import › Valeurs OpenLane) puis recommencez.', 'erreur');
      else AMX.taches.finir(t, (inv === 'vente' ? 'Ventes vs OpenLane : ' : inv ? 'Comparaison OpenLane (inventaire) : ' : 'Comparaison OpenLane : ') + t.faits + ' NIV lus — ' + avec + ' avec des ventes comparables' + (erreurs ? ' · ' + erreurs + ' en erreur' : ''), 'ok');
    });
  }

  Vue.prototype.exporter = function () {
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var self = this, liste = this.lignes().filter(function (x) { return self.garde(x); });
    var rows = liste.map(function (x) {
      var r = x.r, o;
      if (self.inv) {
        o = { 'Entré le': r.dateMaj ? AMX.fmtDate(r.dateMaj) : '', 'Jours en stock': joursDepuis(r.dateMaj), 'Registre': NOMS_REG[r.registre] || r.registre, 'Statut': NOMS_STATUT_INV[r.statutInv] || r.statutInv, 'Concession': AMX.CONCESSIONS_TOUTES[r.concession] || r.compagnie, '# stock': r.stock, 'NIV': x.vin,
          'Année': r.annee, 'Marque': r.marque, 'Modèle': r.modele, 'Version': r.version, 'KM': nombre(r.km), 'Coût': x.interne, 'OpenLane (au km)': x.olv, 'Source OpenLane': x.olSource, 'Ventes OpenLane': x.nVentes,
          'Écart $ (OpenLane − coût)': x.ecart === null ? null : -Math.round(x.ecart), 'Écart %': x.pct === null ? null : -Math.round(x.pct * 10) / 10 };
        HORIZONS.forEach(function (m) { var p = prevision(x, m.jours) || {}; var lib = m.nom + ' ' + m.annee; o['OpenLane fin ' + lib] = p.valeur === undefined ? null : p.valeur; o['Écart fin ' + lib] = p.ecart === undefined || p.ecart === null ? null : -p.ecart; });
        return o;
      }
      o = { 'Date': r.dateMaj ? AMX.fmtDate(r.dateMaj) : '', 'Source': r.source === 'torque' ? 'Torque' : 'ScanAutomax', 'Genre': genreDe(r, self.ctxGenre) === 'wholesale' ? 'Wholesale' : 'Détail', 'Concession': AMX.CONCESSIONS_TOUTES[concessionDe(r)] || '', 'NIV': x.vin, 'Année': r.annee, 'Marque': r.marque, 'Modèle': r.modele, 'Version': r.version, 'KM': nombre(r.km),
        'Évaluateur': evaluateur(r), 'Client': (r.suivi && r.suivi.client) || '', 'Statut': st(r), 'Valeur de l\'évaluateur': x.interne, 'Valeur offerte au client': x.client,
        'OpenLane (au km)': x.olv, 'Source OpenLane': x.olSource, 'Km évaluation': nombre(x.r.km), 'Km moyen des ventes': x.ol ? nombre(x.ol.kmMoy) : null, 'Ventes OpenLane': x.nVentes, 'Écart $': x.ecart === null ? null : Math.round(x.ecart), 'Écart %': x.pct === null ? null : Math.round(x.pct * 10) / 10 };
      HORIZONS.forEach(function (m) { var p = prevision(x, m.jours) || {}; var lib = m.nom + ' ' + m.annee; o['OpenLane fin ' + lib] = p.valeur === undefined ? null : p.valeur; o['Écart fin ' + lib] = p.ecart === undefined ? null : p.ecart; });
      return o;
    });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Comparaison OpenLane');
    XLSX.writeFile(wb, (this.inv ? 'inventaire-openlane-' : 'evaluations-openlane-') + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export Excel — ' + rows.length + ' lignes', 'ok');
  };

  function injecterCss() {
    if (document.getElementById('css-evo')) return;
    document.head.appendChild(h('style#css-evo', { text: [
      '.evo-sous { margin: 2px 0 0; font-size: 14px; }',
      '.evo-choix-rang { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 10px 0; }',
      '.evo-choix { display: flex; flex-direction: column; gap: 4px; text-align: left; padding: 14px; border: 2px solid var(--trait); border-radius: 12px; background: #fff; cursor: pointer; font: inherit; }',
      '.evo-choix b { font-size: 17px; } .evo-choix span { font-size: 14px; color: var(--encre-3); }',
      '.evo-choix.actif { border-color: var(--vert); background: var(--vert-clair); }',
      '.evo-choix:disabled { opacity: .5; cursor: default; }',
      '.evo-choix-dates { padding: 4px 2px 8px; }',
      '.evo-choix-total { font-size: 15px; font-weight: 600; margin: 8px 0 0; }',
      '@media (max-width: 560px) { .evo-choix-rang { grid-template-columns: 1fr; } }',
      '.evo-filtres { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 10px; } .evo-filtres .saisie { width: auto; min-width: 170px; } .evo-filtres input.saisie { flex: 1 1 240px; }',
      '.evo-tuiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 0 0 16px; }',
      '.evo-tuile { text-align: left; background: var(--blanc, #fff); border: 1px solid var(--ligne); border-radius: 12px; padding: 14px 16px; cursor: pointer; font: inherit; color: var(--encre); }',
      '.evo-tuile:hover { border-color: var(--encre-4); } .evo-tuile.fixe { cursor: default; } .evo-tuile.fixe:hover { border-color: var(--ligne); } .evo-tuile.actif { outline: 2px solid var(--vert); outline-offset: -1px; }',
      '.evo-t-titre { font-size: 14px; font-weight: 600; color: var(--encre-3); } .evo-t-v { font-size: 30px; font-weight: 700; margin: 4px 0 2px; } .evo-t-sous { font-size: 13px; color: var(--encre-3); }',
      '.evo-tuile.rouge .evo-t-v { color: var(--rouge); } .evo-tuile.vert .evo-t-v { color: var(--vert-fonce, #006A32); } .evo-tuile.ambre .evo-t-v { color: var(--ambre); }',
      '.evo-groupes { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; margin: 0 0 16px; } .evo-groupe h3 { margin: 0 0 8px; font-size: 16px; }',
      '.evo-table { width: 100%; border-collapse: collapse; font-size: 14px; } .evo-table th { text-align: left; font-size: 13px; color: var(--encre-3); font-weight: 600; padding: 6px 8px; border-bottom: 1px solid var(--ligne); }',
      '.evo-table td { padding: 7px 8px; border-bottom: 1px solid var(--ligne); vertical-align: top; } .evo-table .num { text-align: right; white-space: nowrap; } .evo-table .mini { font-size: 12px; color: var(--encre-3); }',
      '.evo-us { color: var(--bleu); } .evo-us-ligne td { font-style: italic; border-top: 1px solid var(--trait); }',
      '.evo-tete-mois th { border-bottom: 0; padding-bottom: 0; } .evo-lien-mois { text-align: center; } .evo-lien-mois a { font-weight: 600; } .evo-saison h3 { margin: 16px 0 6px; } .evo-saison-12 td, .evo-saison-12 th { padding: 4px 6px; }',
      '.evo-baisse { color: var(--rouge); } .evo-hausse { color: var(--vert-fonce, #006A32); }',
      '.evo-einstein { border-color: #7c3aed; color: #6d28d9; }',
      '.evo-bascule-zone { padding: 12px 24px 0; } .evo-bascule button { font-size: 14px; padding: 7px 14px; }',
      '.evo-fr h3 { margin: 16px 0 6px; font-size: 15px; } .evo-fr-tab { width: 100%; } .evo-fr-tab tr.total td { font-weight: 700; } .evo-fr-tab tr.rouge td { color: var(--rouge); } .evo-fr-tab tr.vert td { color: var(--vert-fonce, #006A32); }',
      '.evo-table td.rouge, .evo-ecart.rouge { color: var(--rouge); font-weight: 700; } .evo-table td.vert, .evo-ecart.vert { color: var(--vert-fonce, #006A32); font-weight: 700; }',
      '.evo-defile { overflow-x: auto; } .evo-grande td:first-child { white-space: nowrap; } .evo-grande { min-width: 860px; } .evo-ligne { cursor: pointer; } .evo-ligne:hover td { background: var(--fond); }',
      '.evo-ligne.rouge td:first-child { box-shadow: inset 3px 0 0 var(--rouge); } .evo-note { font-size: 13px; margin-top: 10px; }'
    ].join('\n') }));
  }

  /* 10 déc. : Einstein lance une relecture par dates sans la page (AMX.evalOpenlane.relire). Mêmes règles que relireParDate. */
  AMX.evalOpenlane = {
    /* 14 déc. : le même calcul que la page (écart avec OpenLane au km), pour la tuile de l'Accueil */
    calcul: function (r, base) { SANS_DETAIL = true; try { return calcul(r, base || 'interne'); } finally { SANS_DETAIL = false; } },
    relire: function (o) {
      o = o || {};
      var conc = o.compagnie ? (AMX.COMPAGNIE_CONCESSION || {})[o.compagnie] || '' : '';
      if (AMX.taches.get(cleTache(conc))) return Promise.reject(new Error('Une lecture OpenLane est déjà en cours pour ' + nomConc(conc) + '.'));
      return Promise.all([
        AMX.get({ evaluations: 1 }, { copie: 'evaluations', secours: false }),
        AMX.openlane && AMX.openlane.charger ? AMX.openlane.charger().catch(function () {}) : null,
        AMX.get({ achatsAuto: 1 }, { secours: false }).catch(function () { return null; }),
        AMX.get({ evalDemandes: 1 }, { secours: false }).catch(function () { return null; })
      ]).then(function (res) {
        var d = res[0]; if (!d || !d.ok) throw new Error((d && d.erreur) || 'Registre des évaluations illisible.');
        var ctx = { encan: {}, demandes: {} };
        ((res[2] && res[2].achats) || []).forEach(function (a) { if (a && a.vin) ctx.encan[String(a.vin).toUpperCase()] = 1; });
        ((res[3] && res[3].demandes) || []).forEach(function (x) { if (x && x.vin) ctx.demandes[String(x.vin).toUpperCase()] = 1; });
        var d0 = new Date(o.du + 'T00:00:00').getTime(), d1 = new Date((o.au || new Date().toISOString().slice(0, 10)) + 'T23:59:59').getTime(), vus = {};
        var file = (d.evaluations || []).filter(function (r) {
          var v = String(r.vin || '').toUpperCase(); if (!vinOk(v) || vus[v]) return false;
          if (r.statut === 'auto' && !(r.suivi && r.suivi.client)) return false;
          var t = new Date(r.dateMaj).getTime(); if (isNaN(t) || t < d0 || t > d1) return false;
          if (conc && concessionDe(r) !== conc) return false;
          if (o.genre && genreDe(r, ctx) !== o.genre) return false;
          if (o.seulementSansPrevision !== false && calcul(r, 'interne').olSource === 'prévision au km') return false;
          vus[v] = 1; return true;
        }).map(function (r) { return { vin: String(r.vin).toUpperCase(), km: nombre(r.km), cie: AMX.CONCESSION_COMPAGNIE[concessionDe(r)] || '', forcer: true }; });
        if (!file.length) return 0;
        lireEnFond(file, conc); return file.length;
      });
    }
  };
  AMX.section('evalOpenlane', {
    titre: 'Comparaison OpenLane', icone: 'outils', ordre: 23,
    visible: function () { return AMX.session.role === 'admin' || AMX.session.role === 'proprietaire'; },   /* DG et propriétaires seulement */
    onglets: [{ id: '', titre: 'Comparaison OpenLane' }],
    monter: function (conteneur) { return new Vue(conteneur); }
  });

  /* ===================== 11 déc. (Maxime) : nos ventes d'occasion comparées à OpenLane =====================
     Le prix de vente au Livre des ventes (prixVente) contre la valeur OpenLane au km (même calcul que le reste de la page).
     Au-dessus d'OpenLane = bien (vert) ; sous OpenLane = rouge. VW n'inscrit pas le prix de vente : ces ventes sont comptées
     « sans prix au livre ». La valeur OpenLane est celle de la dernière lecture, pas forcément celle du jour de la vente. */
  var PERIODES_V = [['3', '3 derniers mois'], ['6', '6 derniers mois'], ['12', '12 derniers mois']];
  var TYPES_V = [['usage', 'Occasions au détail'], ['wholesale', 'Wholesale'], ['', 'Détail et wholesale']];
  function moisAvant(n) { var d = new Date(), out = []; for (var i = 0; i < n; i++) { var x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0')); } return out; }
  function VueVentes(conteneur) {
    var self = this; injecterCss();
    this.f = { periode: AMX.memo.lire('evv_periode', '3'), type: AMX.memo.lire('evv_type', 'usage'), quoi: '', conseiller: '' };
    this.recherche = ''; this.ventes = null; this.erreur = ''; this.montants = true;
    this.concession = AMX.COMPAGNIE_CONCESSION[AMX.compagnieChoisie('inventaire')] || '';
    this.el = h('div.page.evo-page'); this.elTete = h('div.entete-page'); this.elCies = h('div'); this.elFiltres = h('div.evo-filtres'); this.elPortee = h('div'); this.elCorps = h('div');
    [this.elTete, this.elCies, this.elFiltres, this.elPortee, this.elCorps].forEach(function (e) { self.el.appendChild(e); });
    conteneur.appendChild(this.el);
    this.btnLire = h('button.btn.primaire', { type: 'button' }); this.btnLire.addEventListener('click', function () { self.lireOpenlane(); });
    this.elTete.appendChild(h('div', [h('h1', { text: 'Ventes d\'occasion vs OpenLane' }), h('p.doux', { text: 'Le prix de vente inscrit au Livre des ventes comparé à la valeur OpenLane au km du véhicule.' })]));
    this.elTete.appendChild(h('div.actions', [AMX.menuActions([{ texte: 'Rafraîchir', action: function () { self.charger(true); } }, { texte: 'Exporter (Excel)', action: function () { self.exporter(); } }]),
      boutonEinstein(function () { var cie = AMX.CONCESSIONS_TOUTES[self.concession] || 'toutes les concessions';
        return 'Analyse nos ventes d\'occasion des ' + (self.f.periode || 3) + ' derniers mois de ' + cie + ' contre OpenLane (ventes_openlane) : avons-nous vendu au bon prix ? Qui vend sous le gros, quels conseillers, et ce qu\'on aurait dû faire autrement.'; }), this.btnLire]));
    var sel = function (opts, val, cb) { var s = h('select.saisie', opts.map(function (o) { return h('option', { value: o[0], text: o[1], selected: o[0] === val }); })); s.addEventListener('change', function () { cb(s.value); self.rendre(); }); return s; };
    this.inRech = h('input.saisie', { type: 'search', placeholder: 'NIV, # stock, modèle, conseiller…' });
    this.inRech.addEventListener('input', function () { self.recherche = self.inRech.value; clearTimeout(self.tR); self.tR = setTimeout(function () { self.rendre(); }, 200); });
    this.selCons = h('select.saisie'); this.selCons.addEventListener('change', function () { self.f.conseiller = self.selCons.value; self.rendre(); });
    this.elFiltres.appendChild(this.inRech);
    this.elFiltres.appendChild(sel(PERIODES_V, this.f.periode, function (v) { self.f.periode = v; AMX.memo.ecrire('evv_periode', v); self.charger(); }));
    this.elFiltres.appendChild(sel(TYPES_V, this.f.type, function (v) { self.f.type = v; AMX.memo.ecrire('evv_type', v); }));
    this.elFiltres.appendChild(this.selCons);
    this.surCompagnie = function () { self.concession = AMX.COMPAGNIE_CONCESSION[AMX.compagnieChoisie('inventaire')] || ''; self.rendre(); };
    this.surOl = function () { self.rendre(); };
    this.surTache = function (e) { if (e.detail && /^venteOpenlane/.test(e.detail.cle || '')) self.rendre(); };
    document.addEventListener('amx:compagnie', this.surCompagnie); document.addEventListener('amx:openlane', this.surOl); document.addEventListener('amx:tache', this.surTache);
    this.rendre(); this.charger();
  }
  VueVentes.prototype.demonter = function () { document.removeEventListener('amx:compagnie', this.surCompagnie); document.removeEventListener('amx:openlane', this.surOl); document.removeEventListener('amx:tache', this.surTache); };
  VueVentes.prototype.charger = function (manuel) {
    var self = this, n = Number(this.f.periode) || 3, mois = moisAvant(n), debut = mois[mois.length - 1] + '-01';
    this.ventes = null; this.rendre();
    var pOl = AMX.openlane ? AMX.openlane.charger(!!manuel).catch(function () {}) : Promise.resolve();
    var pReg = AMX.inventaire && AMX.inventaire.tout ? AMX.inventaire.tout(!!manuel).then(function (l) { self.registre = indexRegistre(l); }).catch(function () {}) : Promise.resolve();
    var pMois = Promise.all(mois.map(function (m) { return AMX.get({ ventes: 1, mois: m }, { discret: true }).catch(function () { return null; }); }));
    var pTq = AMX.get({ torque: 1, gz: true }, { discret: true }).then(function (d) { self.torque = indexTorque(d && d.evaluations); }).catch(function () {});
    var pEst = AMX.get({ coutsEstimes: 1 }, { discret: true }).then(function (d) { self.estimes = d && d.coutsEstimes ? d.parVin || {} : {}; }).catch(function () {});
    return Promise.all([pMois, pOl, pReg, pTq, pEst]).then(function (res) {
      var vus = {}, out = [], montants = true;
      res[0].forEach(function (d) { if (!d) return; if (d.montants === false) montants = false; [].concat(d.ventes || [], d.venduesAutres || []).forEach(function (v) {
        if (!v || vus[v.id] || v.statut === 'annulee' || v.horsVente) return; if (v.type !== 'usage' && v.type !== 'wholesale') return;
        if (String(v.dateVente || '') < debut) return; vus[v.id] = 1; out.push(v); }); });
      self.ventes = out; self.montants = montants; self.erreur = ''; self.rendre(); if (manuel) AMX.toast('Ventes à jour', 'ok');
    }).catch(function (e) { self.erreur = AMX.erreurTexte(e); self.ventes = []; self.rendre(); });
  };
  /* 11 déc. (Maxime) : un coûtant de moins de 5 000 $ au livre n'est qu'un bon de travail (le vrai coûtant manque) : la vente sort de
     l'analyse et paraît dans « n ventes exclues ». */
  var COUT_BT_MAX = 5000;
  VueVentes.prototype.lignes = function () {
    var self = this, exclus = this.exclus = [];
    return (this.ventes || []).filter(function (v) {
      if (self.concession && (AMX.COMPAGNIE_CONCESSION[v.compagnie] || '') !== self.concession) return false;
      if (self.f.type && v.type !== self.f.type) return false;
      return true;
    }).map(function (v) {
      var vin = String(v.vin || '').toUpperCase(), ol = vin && AMX.openlane ? AMX.openlane.valeur(vin) : null;
      var r = { vin: vin, annee: v.annee, marque: v.marque, modele: v.modele, version: ol && ol.version || '', km: ol ? ol.km : null, prixPaye: nombre(v.prixVente), dateMaj: v.dateVente, vente: v };
      var x = calcul(r, 'interne'); x.prix = nombre(v.prixVente); x.cout = nombre(v.coutant); x.coutSrc = x.cout > 0 ? 'livre' : '';
      x.profit = nombre(v.profitComptable) !== null ? nombre(v.profitComptable) : nombre(v.profitEstime);
      var entree = entreeRegistre(self.registre, v);
      if (!(x.cout >= COUT_BT_MAX)) { var est = coutEstime(self, v, entree); if (est) { x.coutLivre = x.cout; x.cout = est.cout; x.coutSrc = est.src; x.coutNote = est.note; } }
      commissions(x, v, entree);
      return x;
    }).filter(function (x) { if (x.cout > 0 && x.cout < COUT_BT_MAX) { exclus.push(x); return false; } return true; });
  };
  /* 11 déc. (Maxime) : au détail, la commission est 25 % du profit de l'auto (front : réel, sinon prévu) ; si on l'avait vendue au
     gros, la commission aurait été un % du profit au gros (OpenLane − coûtant) : Hyundai Longueuil 2,5 %, Ste Marie et Hawkesbury
     7,5 %, VW et BMW 0 %. Net = profit − commission ; Détail vs gros = net au détail − net au gros (positif = le détail a rapporté plus).
     (Le F&I est ajouté plus bas.) */
  /* Suite (Maxime) : le F&I de la transaction (réel, sinon prévu) s'ajoute au détail, lui aussi moins 25 % ; puis on retire l'intérêt
     du financement du véhicule pendant qu'il était en stock : prix payé (coûtant) × 5 % × jours (entrée au registre → vente) ÷ 365.
     Au gros, on suppose la vente tout de suite : pas d'intérêt. Sans date d'entrée connue, pas d'intérêt (dit dans la case). */
  /* Suite (Maxime) : au gros, 300 $ de frais d'encan (transport compris) ; au détail, le profit COMPTABILISÉ du Livre des ventes (il
     comprend les bons de travail), sinon le prévu, dit « prévu » ; la valeur au gros = celle d'OpenLane au moment de l'achat quand on
     la trouve : moyenne des ventes à l'encan du même modèle-année dans les 45 jours autour de l'entrée au registre (3 ventes et plus),
     ramenée au km, sinon la valeur d'aujourd'hui (dit « valeur d'aujourd'hui »). */
  var COMM_DETAIL = 0.25, COMM_GROS = { HYUNDAI: 0.025, STM: 0.075, HAWKS: 0.075, VW: 0, BMW: 0 }, TAUX_INTERET = 0.05, FRAIS_ENCAN = 300, FENETRE_ACHAT_J = 45;
  function valeurAchat(vin, dAchat, km) {
    var d = DETAILS[vin]; if (!d || d === 'attente' || !dAchat) return null;
    var toutes = ventesDe(d), t0 = dAchat.getTime();
    var pres = toutes.filter(function (v) { var dv = AMX.dateDe(v.date); return dv && Math.abs(dv.getTime() - t0) <= FENETRE_ACHAT_J * 86400000; });
    if (pres.length < 3) return null;
    var taux = tauxKm(toutes).taux, s = 0;
    pres.forEach(function (v) { s += km !== null ? v.prix + (v.km - km) * taux : v.prix; });
    var moy = s / pres.length, prix = pres.map(function (v) { return v.prix; }), mn = Math.min.apply(null, prix), mx = Math.max.apply(null, prix);
    return { valeur: Math.round(Math.max(mn * 0.8, Math.min(mx * 1.2, moy))), n: pres.length };
  }
  /* 11 déc. (Maxime : « va chercher le coûtant ») : sans vrai coûtant au livre (vide ou sous 5 000 $ = bon de travail), le coûtant
     est ESTIMÉ, dans l'ordre : 1) le coût du registre (écrit par les imports journaliers du DMS, depuis octobre) à l'entrée avant
     la vente ; 2) la valeur accordée à l'échange dans l'export du DMS (VW : ACV-TRADE1), la plus récente avant la vente, 18 mois
     au plus ; 3) la valeur interne de l'évaluation Torque la plus récente avant la vente, 12 mois au plus. Toujours dit « estimé ». */
  var NOMS_SRC_COUT = { livre: 'Livre des ventes', registre: 'registre (import du DMS)', dms: 'échange au DMS', torque: 'évaluation Torque' };
  function indexTorque(liste) {
    var idx = {};
    (liste || []).forEach(function (e) { var vin = String(e && e.vin || '').toUpperCase(), c = nombre(e && e.valeurInterne);
      if (vin.length === 17 && c >= COUT_BT_MAX) (idx[vin] = idx[vin] || []).push({ d: AMX.dateDe(e.creeLe), c: c }); });
    return idx;
  }
  function coutEstime(vue, v, entree) {
    var vin = String(v.vin || '').toUpperCase(), dv = AMX.dateDe(v.dateVente); if (!dv) return null;
    if (entree && entree.cout >= COUT_BT_MAX) return { cout: entree.cout, src: 'registre', note: 'entré au registre le ' + AMX.fmtDate(entree.d) };
    if (vin.length !== 17) return null;
    var best = null;
    ((vue.estimes || {})[vin] || []).forEach(function (l) { var d = AMX.dateDe(l[1]); if (!d || d > dv || dv - d > 548 * 864e5) return; if (!best || d > best.d) best = { d: d, c: l[0] }; });
    if (best) return { cout: best.c, src: 'dms', note: 'valeur accordée à l\'échange le ' + AMX.fmtDate(best.d) };
    ((vue.torque || {})[vin] || []).forEach(function (l) { if (!l.d || l.d > dv || dv - l.d > 365 * 864e5) return; if (!best || l.d > best.d) best = { d: l.d, c: l.c }; });
    if (best) return { cout: best.c, src: 'torque', note: 'valeur interne de l\'évaluation Torque du ' + AMX.fmtDate(best.d) };
    return null;
  }
  function indexRegistre(liste) {
    var parVin = {}, parStock = {};
    (liste || []).forEach(function (r) { if (!r || !r.dateAjout) return; var vin = String(r.vin || '').toUpperCase();
      if (vin) (parVin[vin] = parVin[vin] || []).push(r); if (r.stock) (parStock[r.compagnie + '|' + String(r.stock).toUpperCase()] = parStock[r.compagnie + '|' + String(r.stock).toUpperCase()] || []).push(r); });
    return { vin: parVin, stock: parStock };
  }
  function entreeRegistre(idx, v) {
    if (!idx) return null;
    var vin = String(v.vin || '').toUpperCase(), l = (vin && idx.vin[vin]) || (v.stock && idx.stock[v.compagnie + '|' + String(v.stock).toUpperCase()]) || [];
    var dv = AMX.dateDe(v.dateVente), best = null;
    l.forEach(function (r) { var d = AMX.dateDe(r.dateAjout); if (!d || !dv || d > dv) return; if (!best || d > best.d) best = { d: d, cout: nombre(r.cout) }; });
    return best;
  }
  function commissions(x, v, entree) {
    var compta = v.statut === 'comptabilisee' || !!v.comptabiliseLe;
    var front = compta && nombre(v.profitReel) !== null ? nombre(v.profitReel) : (nombre(v.profitPrevu) !== null ? nombre(v.profitPrevu) : nombre(v.profitReel));
    x.compta = compta && nombre(v.profitReel) !== null;
    x.front = front; x.fi = compta && nombre(v.profitFIReel) !== null ? nombre(v.profitFIReel) : (nombre(v.profitFIPrevu) !== null ? nombre(v.profitFIPrevu) : nombre(v.profitFIReel));
    var brut = front === null ? null : front + (x.fi || 0);
    x.comDet = brut === null ? null : Math.round(Math.max(0, front) * COMM_DETAIL) + Math.round(Math.max(0, x.fi || 0) * COMM_DETAIL);
    var dv = AMX.dateDe(v.dateVente), paye = x.cout > 0 ? x.cout : (entree && entree.cout > 0 ? entree.cout : null);
    x.jours = entree && dv ? Math.max(0, Math.round((dv - entree.d) / 86400000)) : null;
    x.interets = x.jours !== null && paye ? Math.round(paye * TAUX_INTERET * x.jours / 365) : null;
    x.netDet = brut === null ? null : brut - x.comDet - (x.interets || 0);
    var taux = COMM_GROS[v.compagnie]; x.tauxGros = taux === undefined ? null : taux;
    var vin = String(v.vin || '').toUpperCase(), kmV = nombre(x.r && x.r.km);
    if (vin && entree && x.cout > 0) demanderDetail(vin);
    var va = vin && entree ? valeurAchat(vin, entree.d, kmV) : null;
    x.olGros = va ? va.valeur : x.olv; x.olGrosSrc = va ? 'achat' : (x.olv ? 'aujourdhui' : ''); x.olGrosN = va ? va.n : 0;
    x.profitGros = (x.olGros !== null && x.olGros > 0 && x.cout > 0) ? Math.round(x.olGros - x.cout - FRAIS_ENCAN) : null;
    x.comGros = x.profitGros === null || x.tauxGros === null ? null : Math.round(Math.max(0, x.profitGros) * x.tauxGros);
    x.netGros = x.comGros === null ? null : x.profitGros - x.comGros;
    x.diff = x.netDet !== null && x.netGros !== null ? x.netDet - x.netGros : null;
  }
  function pctTaux(t) { return (Math.round(t * 1000) / 10).toLocaleString('fr-CA') + ' %'; }
  function tonV(x) { return x.pct === null ? '' : (x.pct < -SEUIL_PCT ? 'rouge' : (x.pct > SEUIL_PCT ? 'vert' : 'neutre')); }
  VueVentes.prototype.garde = function (x, sauf) {
    var v = x.r.vente, q = this.f.quoi;
    if (sauf !== 'cons' && this.f.conseiller && v.conseiller !== this.f.conseiller) return false;
    if (this.recherche && !AMX.correspond([x.vin, v.stock, vehicule(x.r), v.conseiller, v.client], this.recherche)) return false;
    if (sauf !== 'quoi' && q) {
      if (q === 'compare' && x.ecart === null) return false;
      if (q === 'dessus' && !(x.pct !== null && x.pct > SEUIL_PCT)) return false;
      if (q === 'dessous' && !(x.pct !== null && x.pct < -SEUIL_PCT)) return false;
      if (q === 'aLire' && !(x.vin && !x.lu && x.prix > 0)) return false;
      if (q === 'sansPrix' && x.prix > 0) return false;
      if (q === 'grosMieux' && !(x.diff !== null && x.diff < 0)) return false;
      if (q === 'nonCompta' && !(x.diff !== null && !x.compta)) return false;
      if (q === 'olAujourdhui' && !(x.diff !== null && x.olGrosSrc !== 'achat')) return false;
      if (q === 'coutEstime' && !(x.coutSrc && x.coutSrc !== 'livre')) return false;
    }
    return true;
  };
  VueVentes.prototype.rendre = function () {
    var self = this;
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: AMX.CONCESSION_COMPAGNIE[this.concession] || '', onchange: function (c) { AMX.choisirCompagnie(c); } });
    AMX.vider(this.elCorps); AMX.vider(this.elPortee);
    var tl = AMX.taches.get(cleTache(this.concession, 'vente'));
    if (this.ventes === null) { this.btnLire.textContent = 'Lire OpenLane'; this.elCorps.appendChild(AMX.chargeur ? AMX.chargeur('Lecture du Livre des ventes') : h('p', { text: 'Lecture…' })); return; }
    if (this.erreur) this.elCorps.appendChild(h('div.vide', { text: 'Livre des ventes illisible — ' + this.erreur }));
    var toutes = this.lignes();
    var cons = {}; toutes.forEach(function (x) { if (self.garde(x, 'cons')) { var c = x.r.vente.conseiller || '(sans conseiller)'; cons[c] = (cons[c] || 0) + 1; } });
    AMX.vider(this.selCons).appendChild(h('option', { value: '', text: 'Tous les conseillers' }));
    Object.keys(cons).sort().forEach(function (c) { self.selCons.appendChild(h('option', { value: c, text: c + ' (' + cons[c] + ')', selected: c === self.f.conseiller })); });
    var avant = toutes.filter(function (x) { return self.garde(x, 'quoi'); });
    var liste = toutes.filter(function (x) { return self.garde(x); });
    var aLire = avant.filter(function (x) { return x.vin && !x.lu && x.prix > 0; });
    this.aLire = aLire;
    this.btnLire.textContent = tl ? 'Arrêter la lecture (' + tl.faits + ' / ' + tl.total + ')' : 'Lire OpenLane (' + aLire.length + ')';
    this.btnLire.disabled = !tl && !aLire.length;
    var comp = avant.filter(function (x) { return x.ecart !== null; }), sansPrix = avant.filter(function (x) { return !(x.prix > 0); });
    var dessus = comp.filter(function (x) { return x.pct > SEUIL_PCT; }), dessous = comp.filter(function (x) { return x.pct < -SEUIL_PCT; });
    var somme = comp.reduce(function (s, x) { return s + x.ecart; }, 0), sommeOl = comp.reduce(function (s, x) { return s + x.olv; }, 0);
    var moyPct = sommeOl ? somme / sommeOl * 100 : null;
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: ['vente', 'ventes'], contexte: (PERIODES_V.filter(function (p) { return p[0] === self.f.periode; })[0] || [])[1],
      filtres: [this.f.conseiller, this.recherche ? '« ' + this.recherche + ' »' : ''].filter(Boolean), effacer: function () { self.f.quoi = ''; self.f.conseiller = ''; self.recherche = ''; self.inRech.value = ''; self.rendre(); } });
    function tuile(quoi, titre, valeur, sous, t) {
      var b = h('button.evo-tuile' + (t ? '.' + t : '') + (self.f.quoi === quoi ? '.actif' : ''), { type: 'button' }, [h('div.evo-t-titre', { text: titre }), h('div.evo-t-v', { text: valeur }), h('div.evo-t-sous', { text: sous })]);
      if (quoi) b.addEventListener('click', function () { self.f.quoi = self.f.quoi === quoi ? '' : quoi; self.rendre(); }); else b.disabled = true;
      return b;
    }
    this.elCorps.appendChild(h('div.evo-tuiles', [
      tuile('compare', 'Comparées à OpenLane', String(comp.length), 'sur ' + avant.length + ' ventes', ''),
      tuile(null, 'Vendu vs OpenLane', moyPct === null ? '—' : pct(moyPct), comp.length ? 'moyenne ' + signe(somme / comp.length) + ' par véhicule' : 'aucune comparaison', moyPct === null ? '' : (moyPct < -SEUIL_PCT ? 'rouge' : moyPct > SEUIL_PCT ? 'vert' : '')),
      tuile('dessus', 'Vendu au-dessus d\'OpenLane', String(dessus.length), 'plus de ' + SEUIL_PCT + ' % au-dessus', 'vert'),
      tuile('dessous', 'Vendu sous OpenLane', String(dessous.length), 'plus de ' + SEUIL_PCT + ' % en dessous', dessous.length ? 'rouge' : ''),
      tuile('aLire', 'OpenLane à lire', String(aLire.length), 'ventes avec un prix, jamais lues', aLire.length ? 'ambre' : ''),
      tuile('sansPrix', 'Sans prix au livre', String(sansPrix.length), 'prix de vente pas inscrit', sansPrix.length ? 'ambre' : '')
    ]));
    var avecDiff = avant.filter(function (x) { return x.diff !== null; });
    if (avecDiff.length) {
      var sNetDet = avecDiff.reduce(function (s, x) { return s + x.netDet; }, 0), sNetGros = avecDiff.reduce(function (s, x) { return s + x.netGros; }, 0);
      var sComDet = avecDiff.reduce(function (s, x) { return s + x.comDet; }, 0), sComGros = avecDiff.reduce(function (s, x) { return s + x.comGros; }, 0);
      var mieuxGros = avecDiff.filter(function (x) { return x.diff < 0; });
      this.elCorps.appendChild(h('div.evo-tuiles', [
        tuile(null, 'Net au détail', signe(sNetDet), 'auto + F&I − commission 25 % (' + argent(sComDet) + ') − intérêts 5 % (' + argent(avecDiff.reduce(function (s, x) { return s + (x.interets || 0); }, 0)) + ')', ''),
        tuile(null, 'Net si vendu au gros', signe(sNetGros), 'OpenLane à l\'achat − coûtant − 300 $ d\'encan − commission (' + argent(sComGros) + ')', ''),
        tuile(null, 'Détail vs gros', signe(sNetDet - sNetGros), 'moyenne ' + signe((sNetDet - sNetGros) / avecDiff.length) + ' par vente', sNetDet - sNetGros < 0 ? 'rouge' : 'vert'),
        tuile('grosMieux', 'Le gros aurait rapporté plus', String(mieuxGros.length), 'net au gros plus haut que le net au détail', mieuxGros.length ? 'rouge' : ''),
        tuile('nonCompta', 'Profit pas encore comptabilisé', String(avecDiff.filter(function (x) { return !x.compta; }).length), 'calcul fait avec le profit prévu', ''),
        tuile('olAujourdhui', 'Gros à la valeur d\'aujourd\'hui', String(avecDiff.filter(function (x) { return x.olGrosSrc !== 'achat'; }).length), 'pas assez de ventes à l\'encan autour de l\'achat', ''),
        tuile('coutEstime', 'Coûtant estimé', String(avant.filter(function (x) { return x.coutSrc && x.coutSrc !== 'livre'; }).length), 'pas au livre : registre, échange au DMS ou Torque', '')
      ]));
    }
    if (!this.montants) this.elCorps.appendChild(h('p.doux', { text: 'Les montants des ventes ne sont visibles qu\'à la direction.' }));
    function groupe(titre, cle) {
      var g = {};
      liste.forEach(function (x) { if (x.ecart === null) return; var k = cle(x); var o = g[k] = g[k] || { n: 0, e: 0, ol: 0, p: 0, np: 0 }; o.n++; o.e += x.ecart; o.ol += x.olv; if (x.profit !== null) { o.p += x.profit; o.np++; } });
      var cles = Object.keys(g); if (!cles.length) return null;
      cles.sort(function (a, b) { return titre === 'Par mois' ? b.localeCompare(a) : g[b].n - g[a].n; });
      return h('div.carte.evo-groupe', [h('h3', { text: titre }), h('table.evo-table', [h('thead', [h('tr', [h('th', { text: '' }), h('th.num', { text: 'Ventes' }), h('th.num', { text: 'Écart moyen' }), h('th.num', { text: 'Écart %' }), h('th.num', { text: 'Profit moyen' })])]),
        h('tbody', cles.map(function (k) { var o = g[k], p = o.ol ? o.e / o.ol * 100 : null; return h('tr', [h('td', { text: titre === 'Par mois' ? moisTexte(k) : k }), h('td.num', { text: String(o.n) }), h('td.num', { text: signe(o.e / o.n) }),
          h('td.num.' + (p < -SEUIL_PCT ? 'rouge' : p > SEUIL_PCT ? 'vert' : 'neutre'), { text: pct(p) }), h('td.num', { text: o.np ? signe(o.p / o.np) : '—' })]); }))])]);
    }
    var grp = [this.concession ? null : groupe('Par concession', function (x) { return AMX.CONCESSIONS_TOUTES[AMX.COMPAGNIE_CONCESSION[x.r.vente.compagnie]] || x.r.vente.compagnie; }),
      groupe('Par conseiller', function (x) { return x.r.vente.conseiller || '(sans conseiller)'; }), groupe('Par mois', function (x) { return String(x.r.dateMaj || '').slice(0, 7); })].filter(Boolean);
    if (grp.length) this.elCorps.appendChild(h('div.evo-groupes', grp));
    liste.sort(function (a, b) { var pa = a.pct === null ? 1e9 : a.pct, pb = b.pct === null ? 1e9 : b.pct; return pa - pb || String(b.r.dateMaj).localeCompare(String(a.r.dateMaj)); });
    var tb = h('tbody');
    liste.slice(0, 500).forEach(function (x) {
      var v = x.r.vente;
      var olCell = x.olv !== null ? [h('div', { text: argent(x.olv) }), h('div.mini', { text: (x.nVentes || 0) + ' ventes · ' + x.olSource })] : [h('span.doux', { text: !x.vin ? 'sans NIV' : x.lu ? (x.olSource || 'aucune vente') : 'pas encore lu' })];
      var tr = h('tr.evo-ligne.' + (tonV(x) || 'aucun'), { title: 'Voir la vente' }, [
        h('td', [h('div', { text: v.dateVente ? AMX.fmtDate(v.dateVente) : '—' }), h('div.mini', { text: v.type === 'wholesale' ? 'wholesale' : '' })]),
        h('td', [h('b', { text: vehicule(x.r) }), h('div.mini', { text: [x.r.version, x.r.km ? Math.round(nombre(x.r.km)).toLocaleString('fr-CA') + ' km' : '', x.vin].filter(Boolean).join(' · ') })]),
        h('td', [h('div', { text: v.conseiller || '—' }), h('div.mini', { text: [v.stock ? '# ' + v.stock : '', AMX.CONCESSIONS_TOUTES[AMX.COMPAGNIE_CONCESSION[v.compagnie]] || v.compagnie].filter(Boolean).join(' · ') })]),
        h('td.num', { text: x.prix > 0 ? argent(x.prix) : '—' }),
        h('td.num', { title: x.coutSrc && x.coutSrc !== 'livre' ? 'Coûtant estimé — ' + NOMS_SRC_COUT[x.coutSrc] + ' (' + x.coutNote + ')' + (x.coutLivre ? ' ; au livre : ' + argent(x.coutLivre) : ' ; rien au livre') : '' },
          x.cout > 0 ? [h('div', { text: argent(x.cout) }), x.coutSrc && x.coutSrc !== 'livre' ? h('div.mini', { text: 'estimé · ' + ({ registre: 'registre', dms: 'échange DMS', torque: 'Torque' })[x.coutSrc] }) : null] : [h('span.doux', { text: '—' })]),
        h('td.num', olCell),
        h('td.num.evo-ecart.' + (tonV(x) || 'neutre'), x.ecart === null ? [h('span.doux', { text: '—' })] : [h('div', { text: signe(x.ecart) }), h('div.mini', { text: pct(x.pct) })]),
        h('td.num', { title: x.front === null ? '' : 'Profit de l\'auto ' + signe(x.front) + ' + F&I ' + signe(x.fi || 0) + ' − commission 25 % ' + argent(x.comDet) + (x.interets !== null ? ' − intérêts 5 % sur ' + x.jours + ' j ' + argent(x.interets) : ' (date d\'entrée inconnue : pas d\'intérêts)') },
          x.netDet === null ? [h('span.doux', { text: '—' })] : [h('div', { text: signe(x.netDet) }), h('div.mini', { text: 'auto ' + signe(x.front) + ' · F&I ' + signe(x.fi || 0) + (x.compta ? ' · compta.' : ' · prévu') }),
            h('div.mini', { text: 'comm. ' + argent(x.comDet) + (x.interets !== null ? ' · int. ' + argent(x.interets) + ' (' + x.jours + ' j)' : ' · int. ? ') })]),
        h('td.num', { title: x.netGros === null ? '' : 'OpenLane ' + argent(x.olGros) + (x.olGrosSrc === 'achat' ? ' au moment de l\'achat (' + x.olGrosN + ' ventes à l\'encan ±' + FENETRE_ACHAT_J + ' j)' : ' (valeur d\'aujourd\'hui : pas assez de ventes à l\'encan autour de l\'achat)') + ' − coûtant ' + argent(x.cout) + ' − frais d\'encan et transport ' + argent(FRAIS_ENCAN) + ' − commission ' + argent(x.comGros) },
          x.netGros === null ? [h('span.doux', { text: x.tauxGros === null ? '—' : (x.cout > 0 ? 'OpenLane ?' : 'coûtant ?') })] : [h('div', { text: signe(x.netGros) }),
            h('div.mini', { text: 'OL ' + argent(x.olGros) + (x.olGrosSrc === 'achat' ? ' à l\'achat' : ' aujourd\'hui') }), h('div.mini', { text: 'encan ' + argent(FRAIS_ENCAN) + ' · comm. ' + argent(x.comGros) + ' (' + pctTaux(x.tauxGros) + ')' })]),
        h('td.num.evo-ecart.' + (x.diff === null ? 'neutre' : x.diff < 0 ? 'rouge' : 'vert'), { text: x.diff === null ? '—' : signe(x.diff) })
      ]);
      tr.addEventListener('click', function () { AMX.aller('vente', 'ventes', { id: v.id }); });
      tb.appendChild(tr);
    });
    this.elCorps.appendChild(h('div.carte', [h('div.evo-defile', [h('table.evo-table.evo-grande', [h('thead', [h('tr', [h('th', { text: 'Vendu le' }), h('th', { text: 'Véhicule' }), h('th', { text: 'Conseiller · # stock' }), h('th.num', { text: 'Prix vendu' }), h('th.num', { text: 'Coûtant' }), h('th.num', { text: 'OpenLane' }), h('th.num', { text: 'Écart (vendu − OpenLane)' }), h('th.num', { text: 'Net au détail' }), h('th.num', { text: 'Net si vendu au gros' }), h('th.num', { text: 'Détail vs gros' })])]), tb])]),
      liste.length > 500 ? h('p.doux', { text: 'Les 500 premières lignes ; l\'export a tout.' }) : null,
      !liste.length ? h('div.vide', { text: 'Aucune vente pour ces filtres.' }) : null]));
    var exV = this.exclus || [];
    if (exV.length) this.elCorps.appendChild(h('details.carte.evo-exclus', [h('summary', { text: exV.length + ' vente' + (exV.length > 1 ? 's' : '') + ' exclue' + (exV.length > 1 ? 's' : '') + ' : le coûtant au livre est sous ' + argent(COUT_BT_MAX) + ', ce n\'est qu\'un bon de travail (le vrai coûtant manque)' }),
      h('table.evo-table', [h('tbody', exV.map(function (x) { var v = x.r.vente || {}; return h('tr', [h('td', { text: vehicule(x.r) }), h('td', { text: (v.stock ? '# ' + v.stock + ' · ' : '') + (AMX.CONCESSIONS_TOUTES[AMX.COMPAGNIE_CONCESSION[v.compagnie]] || v.compagnie || '') + (v.dateVente ? ' · ' + String(v.dateVente).slice(0, 10) : '') }), h('td.num', { text: 'coûtant ' + argent(x.cout) }), h('td.num', { text: x.prix ? 'vendu ' + argent(x.prix) : '' })]); }))])]));
    this.elCorps.appendChild(h('p.doux.evo-note', { text: 'Écart = prix de vente au Livre des ventes moins la valeur OpenLane au km du véhicule (même calcul que la comparaison de l\'inventaire) : au-dessus en vert, plus de ' + SEUIL_PCT + ' % sous OpenLane en rouge. La valeur OpenLane est celle de la dernière lecture, pas forcément celle du jour de la vente. Net au détail = profit de l\'auto + F&I comptabilisés au Livre des ventes (bons de travail compris ; sinon le prévu) − 25 % de commission − intérêts (coûtant × 5 % × jours en stock ÷ 365) ; net si vendu au gros = (OpenLane au moment de l\'achat, sinon d\'aujourd\'hui − coûtant − 300 $ d\'encan et transport) − commission au gros (Hyundai Longueuil 2,5 %, Ste Marie et Hawkesbury 7,5 %, VW et BMW 0 %) ; au gros, pas d\'intérêt (vente tout de suite). Les ventes sans prix de vente au livre (VW ne l\'inscrit pas) ne sont pas comparées ; un coûtant de moins de 5 000 $ n\'est qu\'un bon de travail : ces ventes sont exclues.' }));
  };
  VueVentes.prototype.lireOpenlane = function () {
    var cle = cleTache(this.concession, 'vente');
    if (AMX.taches.get(cle)) { AMX.taches.arreter(cle); return; }
    var file = (this.aLire || []).map(function (x) { return { vin: x.vin, km: '', cie: x.r.vente.compagnie || '' }; });
    if (!file.length) return;
    lireEnFond(file, this.concession, 'vente'); this.rendre();
  };
  VueVentes.prototype.exporter = function () {
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var self = this, liste = this.lignes().filter(function (x) { return self.garde(x); });
    var rows = liste.map(function (x) { var v = x.r.vente; return { 'Vendu le': v.dateVente, 'Type': v.type === 'wholesale' ? 'Wholesale' : 'Détail', 'Concession': AMX.CONCESSIONS_TOUTES[AMX.COMPAGNIE_CONCESSION[v.compagnie]] || v.compagnie, 'Conseiller': v.conseiller, '# stock': v.stock, 'NIV': x.vin,
      'Année': x.r.annee, 'Marque': x.r.marque, 'Modèle': x.r.modele, 'KM (OpenLane)': nombre(x.r.km), 'Prix vendu': x.prix, 'Coûtant': x.cout, 'Source du coûtant': x.coutSrc ? NOMS_SRC_COUT[x.coutSrc] + (x.coutSrc !== 'livre' ? ' (estimé)' : '') : '', 'OpenLane (au km)': x.olv, 'Source OpenLane': x.olSource, 'Écart $ (vendu − OpenLane)': x.ecart === null ? null : Math.round(x.ecart), 'Écart %': x.pct === null ? null : Math.round(x.pct * 10) / 10, 'Profit de l\'auto (front)': x.front, 'F&I': x.fi, 'Commission détail (25 % auto + F&I)': x.comDet, 'Jours en stock': x.jours, 'Intérêts (5 %)': x.interets, 'Net au détail': x.netDet,
      'Profit comptabilisé': x.compta ? 'oui' : 'non (prévu)', 'OpenLane pour le gros': x.olGros, 'Moment de la valeur OpenLane': x.olGrosSrc === 'achat' ? 'à l\'achat' : 'aujourd\'hui', 'Frais d\'encan et transport': FRAIS_ENCAN,
      'Profit au gros (OpenLane − coûtant − encan)': x.profitGros, 'Taux commission gros': x.tauxGros, 'Commission gros': x.comGros, 'Net au gros': x.netGros, 'Détail vs gros': x.diff }; });
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Ventes vs OpenLane');
    XLSX.writeFile(wb, 'ventes-openlane-' + new Date().toISOString().slice(0, 10) + '.xlsx');
  };
  /* Inventaire › Occasion › Comparaison OpenLane : deux vues, Inventaire et Ventes (?voir=ventes, `vue` est réservé par la tuile). */
  function Bascule(conteneur, ctx) {
    var self = this; this.zone = h('div');
    this.seg = h('div.segment.evo-bascule', [['inv', 'Inventaire en stock'], ['ventes', 'Ventes vs OpenLane']].map(function (o) {
      var b = h('button', { type: 'button', text: o[1], 'data-v': o[0] }); b.addEventListener('click', function () { self.choisir(o[0], true); }); return b; }));
    conteneur.appendChild(h('div.evo-bascule-zone', [this.seg])); conteneur.appendChild(this.zone);
    var p = (ctx && ctx.params) || {}; this.choisir(p.voir === 'ventes' ? 'ventes' : (p.voir === 'inv' ? 'inv' : AMX.memo.lire('evi_vue', 'inv')), false);
  }
  Bascule.prototype.choisir = function (v, memo) {
    if (this.v === v) return; this.v = v; if (memo) AMX.memo.ecrire('evi_vue', v);
    if (this.enfant && this.enfant.demonter) this.enfant.demonter();
    AMX.vider(this.zone);
    [].forEach.call(this.seg.children, function (b) { b.classList.toggle('actif', b.getAttribute('data-v') === v); });
    this.enfant = v === 'ventes' ? new VueVentes(this.zone) : new Vue(this.zone, 'inv');
  };
  Bascule.prototype.naviguer = function (ctx) { var p = (ctx && ctx.params) || {}; if (p.voir === 'ventes' || p.voir === 'inv') this.choisir(p.voir, false); };
  Bascule.prototype.demonter = function () { if (this.enfant && this.enfant.demonter) this.enfant.demonter(); };
  /* 11 déc. : la même feuille pour l'inventaire des concessions (Inventaire › Occasion › Comparaison OpenLane). */
  AMX.section('invOpenlane', {
    titre: 'Comparaison OpenLane — inventaire', icone: 'outils', ordre: 24,
    visible: function () { return AMX.session.role === 'admin' || AMX.session.role === 'proprietaire'; },
    onglets: [{ id: '', titre: 'Comparaison OpenLane' }],
    monter: function (conteneur, ctx) { return new Bascule(conteneur, ctx); }
  });
})();
