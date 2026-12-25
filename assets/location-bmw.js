/* =====================================================================================================
   location-bmw.js — Inventaire › Occasion › Location BMW (10 nov. 2026)

   Maxime : « voici l'outil pour calculer les locations des véhicules d'occasion […] un outil dans le site avec un NIV et un
   km pour calculer les locations uniquement pour BMW ; ce programme est bon nov et déc ».

   L'employé tape (ou scanne) le NIV et le km : la page décode le NIV (?decoder=, sinon NHTSA vPIC), trouve la version dans
   la grille des valeurs résiduelles de BMW Services financiers et donne, pour chaque durée offerte (24, 36, 48 mois), le
   résiduel, le taux du programme et le paiement mensuel avant taxes et taxes incluses. Prix de vente, frais et comptant se
   tapent ; le km par année se choisit (18 000, 24 000 ou 24 001 à 30 000).
   - Données : GET ?locationBmw=1 (LocationBmw.gs) — la grille « Nov-Dec'26 PO RV Tool.xlsx » et les taux du bulletin
     42-26. Elles restent dans le script (bulletin « CONFIDENTIEL », dépôt du site public) : jamais dans ce fichier, jamais
     dans le navigateur (aucune copie locale).
   - Résiduel (comme le classeur de BMW FS) : résiduel de la grille − $/km × km au compteur − $/km × (km par année − 24 000)
     × durée ÷ 12. Km au retour : 150 000 au plus.
   - Paiement (comme MOF_location_ / mensualiteLocation d'equite.js) : coût capitalisé = prix + frais − comptant ;
     (coût − résiduel) ÷ durée + (coût + résiduel) × taux ÷ 2 400 ; TPS 5 % et TVQ 9,975 % sur chaque paiement.
   Qui la voit : un compte qui voit BMW Sherbrooke et qui vend ou évalue (pas le service, le marketing, la RH ni le rôle
   utilisateur) — même règle que le serveur (LBMW_peut_).
   ===================================================================================================== */
(function () {
  'use strict';
  var A = (typeof AMX !== 'undefined') ? AMX : {};
  var h = A.h;
  var SCRIPT_PAS_A_JOUR = 'Le script n\'est pas à jour : déployez la version qui contient LocationBmw.gs.';
  var ROLES_EXCLUS = ['service', 'direction_service', 'marketing', 'utilisateur', 'rh', 'inactif'];
  var URL_VPIC = 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/';
  /* 13 nov. : favori « Automax → D2C (offres) » — généré par mock/signet-d2c-offres-build.py (ne pas éditer à la main). */
  var CODE_SIGNET_D2C_OFFRES = "javascript:(function () { var s = document.createElement('script'); s.src = " + JSON.stringify(A.SITE || "https://groupeautomax.github.io/inventaireus/") + " + 'assets/signet-d2c-offres.js?t=' + Date.now(); s.onerror = function () { alert(\"Impossible de charger le signet depuis le site d'inventaire (groupeautomax.github.io). V\u00e9rifiez votre connexion, puis recliquez.\"); }; document.body.appendChild(s); })();";
  var NOMS_SERIES = { '2 SERIES': 'Série 2', '3 SERIES': 'Série 3', '4 SERIES': 'Série 4', '5 SERIES': 'Série 5', '7 SERIES': 'Série 7', '8 SERIES': 'Série 8', IX: 'iX' };

  /* ======================================================= Le calcul (sans page : testé par t_location_bmw.jxa.js) */
  function norm(s) { return String(s === undefined || s === null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
  /* « 48 995 », « 48 995,50 », « 48,995 » (milliers à l'anglaise), « 48995.50 $ » → nombre ; vide ou illisible → null. */
  function nombre(x) {
    if (x === null || x === undefined) return null;
    if (typeof x === 'number') return isNaN(x) ? null : x;
    var t = String(x).replace(/[\s  $]/g, '');
    if (!t) return null;
    t = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
    var n = Number(t); return isNaN(n) ? null : n;
  }
  function arrondi(n) { return Math.round(n * 100) / 100; }
  function nomSerie(s) { return NOMS_SERIES[s] || s; }
  /* La version telle que BMW l'écrit, en plus lisible : « M340I XDRIVE SEDAN » → « M340i xDrive Sedan ». */
  function joli(v) {
    return String(v || '').toLowerCase().replace(/\b([a-z])/g, function (x) { return x.toUpperCase(); })
      .replace(/\b(\d+)I\b/g, '$1i').replace(/\b(\d+)E\b/g, '$1e').replace(/\bX(drive|DRIVE)(\d*)I?\b/gi, function (x, a, n) { return 'xDrive' + n + (/i$/i.test(x) && n ? 'i' : ''); })
      .replace(/\bEdrive(\d+)/g, 'eDrive$1').replace(/\bSdrive(\d+)I\b/g, 'sDrive$1i').replace(/\bSdrive(\d+)/g, 'sDrive$1')
      .replace(/\bIx\b/g, 'iX').replace(/\bI([4-7])\b/g, 'i$1').replace(/\b(M\d+)I\b/g, '$1i').replace(/\bXm\b/g, 'XM').replace(/\bCs\b/g, 'CS').replace(/\bXb7\b/g, 'XB7').replace(/\bB8\b/g, 'B8');
  }
  function libelleLigne(l) { return l[0] + ' BMW ' + joli(l[2]); }

  /* -- Trouver la version dans la grille -- */
  var GENERIQUES = { XDRIVE: 1, SDRIVE: 1, EDRIVE: 1, SERIES: 1, SERIE: 1, SEDAN: 1, COUPE: 1, GRAN: 1, CABRIOLET: 1, ROADSTER: 1, TOURING: 1, M: 1, EDITION: 1, BMW: 1 };
  var SERIE_JETON = /^(X[1-7]|XM|Z4|IX|I[4-7]|M[2-8])$/;
  function jetons(s) {
    var out = [];
    var ajout = function (x) { if (x && out.indexOf(x) < 0) out.push(x); };
    norm(s).split(' ').forEach(function (t) {
      if (!t) return;
      ajout(t);
      if (/\d/.test(t) && /I$/.test(t)) ajout(t.slice(0, -1));
      var m = /^([XSE]DRIVE)(\d+)([IE]?)$/.exec(t);
      if (m) { ajout(m[1]); ajout(m[2]); ajout(m[1] + m[2]); }
    });
    return out;
  }
  function poids(t) { return (GENERIQUES[t] || /^\d$/.test(t)) ? 0.3 : 2; }
  function corpsDe(txt) {
    var t = ' ' + norm(txt) + ' ';
    if (/ GRAN COUPE /.test(t)) return 'gran';
    if (/ CABRIOLET | ROADSTER | CONVERTIBLE /.test(t)) return 'cabriolet';
    if (/ COUPE /.test(t)) return 'coupe';
    if (/ SEDAN /.test(t)) return 'berline';
    if (/ TOURING /.test(t)) return 'familiale';
    return '';
  }
  var CORPS_DECODEUR = { coupe: 'coupe', cabriolet: 'cabriolet', berline: 'berline', hayon: 'gran', familiale: 'familiale' };
  /** La série de la grille d'après le texte du décodeur (modèle + version) : « X3 », « 3 SERIES », « IX »… ou ''. */
  function serieDe(txt) {
    var t = ' ' + norm(txt) + ' ', m;
    if ((m = / (X[1-7]|XM|Z4|IX)(?= )/.exec(t))) return m[1];
    if (/ ALPINA XB7 /.test(t)) return 'X7';
    if (/ ALPINA B8 /.test(t)) return '8 SERIES';
    if ((m = / I([4-7]) /.exec(t))) return m[1] + ' SERIES';
    if ((m = / ([2-8]) SERIES /.exec(t))) return m[1] + ' SERIES';
    if ((m = / SERIE ([2-8]) /.exec(t))) return m[1] + ' SERIES';   /* « BMW SERIE 3 2015 » (registre, export du DMS) */
    if ((m = / M?([2-8])\d\d[A-Z]{0,2} /.exec(t))) return m[1] + ' SERIES';
    if ((m = / M([2-8]) /.exec(t))) return m[1] + ' SERIES';
    return '';
  }
  /* 13 nov. : le niveau d'une BMW — 'M' (M2 à M8, X3 M à X6 M, XM), 'MP' (M Performance : M340i, M440i, M550i, X3 M50,
     X5 M60i, i4 M50, iX M60…) ou 'base' (« M Sport Edition » comprise). Le neuf comparé à une occasion doit être du même
     niveau : une 330e ne se compare pas à une M3 (l'économie serait gonflée). */
  function niveauBmw(txt) {
    var t = ' ' + norm(txt) + ' ';
    if (/ XM /.test(t) || / M[2-8] /.test(t) || / M[2-8] ?(CS|CSL|COMPETITION) /.test(t) || / X[3-7] ?M (?!SPORT)/.test(t) || / M COMPETITION /.test(t)) return 'M';
    if (/ M[2-8]\d\d[A-Z]* /.test(t) || / M\d\d[A-Z]{0,2} /.test(t)) return 'MP';   /* M340i, M440i, M550i… ; M35i, M40i, M50, M60i, M70 */
    return 'base';
  }
  var NOM_NIVEAU = { M: 'une M', MP: 'une M Performance', base: 'une BMW ordinaire' };
  /* La carrosserie compte aussi quand les deux la disent : une Gran Coupé ne se compare pas à un cabriolet (berline et Gran Coupé : oui). */
  function memeCorps(a, b) {
    var ca = corpsDe(a), cb = corpsDe(b);
    if (!ca || !cb || ca === cb) return true;
    return (ca === 'berline' && cb === 'gran') || (ca === 'gran' && cb === 'berline');
  }
  function pointage(dec, ligne) {
    var dj = jetons(dec.texte), cj = jetons(ligne[2]), s = 0, communs = 0;
    cj.forEach(function (t) {
      var p = poids(t);
      if (dj.indexOf(t) >= 0) { s += p; if (p > 1 && !SERIE_JETON.test(t)) communs++; }   /* communs = mots de la version (pas la série) */
      else if (p > 1 && !SERIE_JETON.test(t)) s -= 0.6;
    });
    var cd = CORPS_DECODEUR[dec.carrosserie] || corpsDe(dec.texte), cc = corpsDe(ligne[2]);
    if (cd && cc) s += cd === cc ? 1 : (((cd === 'berline' && cc === 'gran') || (cd === 'gran' && cc === 'berline')) ? 0 : -2);
    if (/ - /.test(ligne[2])) s -= 0.3;   /* une édition spéciale (« - M SPORT EDITION ») : le NIV ne le dit pas ; la version de base d'abord */
    return { s: s, communs: communs };
  }
  /** dec = { annee, marque, modele, version, carrosserie } → { serie, annee, candidats: [{ ligne, s }], choix, sur, raison }. */
  function trouver(prog, dec) {
    var marque = norm(dec.marque), annee = parseInt(dec.annee, 10);
    var texte = [dec.modele, dec.version].filter(Boolean).join(' ');
    var r = { serie: '', annee: annee || null, candidats: [], choix: null, sur: false, raison: '' };
    if (marque && marque !== 'BMW') { r.horsProgramme = true; r.raison = /MINI/.test(marque) ? 'MINI : ce programme est seulement pour les BMW (la MINI a son propre bulletin).' : 'Ce NIV est un véhicule ' + (dec.marque || '?') + ' : ce programme est seulement pour les BMW.'; return r; }
    r.serie = serieDe(texte);
    if (!annee) { r.raison = 'Année-modèle inconnue : choisissez la version à la main.'; return r; }
    if (prog.annees.indexOf(annee) < 0) { r.horsProgramme = true; r.raison = 'Année-modèle ' + annee + ' : la grille de BMW FS couvre ' + prog.annees[0] + ' à ' + prog.annees[prog.annees.length - 1] + '.'; return r; }
    if (!r.serie) { r.raison = 'Série pas reconnue dans « ' + (texte || '?') + ' » : choisissez la version à la main.'; return r; }
    var lignes = prog.grille.filter(function (l) { return l[0] === annee && l[1] === r.serie; });
    if (!lignes.length) { r.raison = 'Aucune ' + nomSerie(r.serie) + ' ' + annee + ' dans la grille de BMW FS.'; return r; }
    var d = { texte: texte, carrosserie: dec.carrosserie };
    r.candidats = lignes.map(function (l) { var p = pointage(d, l); return { ligne: l, s: p.s, communs: p.communs }; })
      .sort(function (a, b) { return (b.s - a.s) || (a.ligne[2].length - b.ligne[2].length); });
    r.choix = r.candidats[0].ligne;
    var ecart = r.candidats.length > 1 ? r.candidats[0].s - r.candidats[1].s : 99;
    r.sur = r.candidats[0].communs >= 1 && ecart >= 1;
    if (!r.sur) r.raison = r.candidats.length > 1 ? 'Le NIV ne dit pas la version exacte : confirmez-la dans la liste.' : 'Vérifiez que c\'est la bonne version.';
    return r;
  }

  /* -- Le résiduel, le taux, le paiement -- */
  function estBev(ligne) { return ligne[1] === 'IX' || /^I[4-7] /.test(ligne[2]); }
  function dureeMax(prog, ligne) { var t = prog.dureeMax[ligne[1]]; var i = prog.annees.indexOf(ligne[0]); return (t && i >= 0) ? t[i] : 0; }
  /** La règle de taux qui s'applique (la première qui convient), ou null. o = { cpo, ixNbv }. */
  function regleTaux(prog, ligne, terme, o) {
    var an = ligne[0], serie = ligne[1], ver = ligne[2], bev = estBev(ligne), cpo = !!(o && o.cpo);
    var l = prog.taux || [];
    for (var i = 0; i < l.length; i++) {
      var r = l[i];
      if (!!r.cpo !== cpo) continue;
      if (an < r.annees[0] || an > r.annees[1]) continue;
      if (terme < r.termes[0] || terme > r.termes[1]) continue;
      if (r.series && r.series.indexOf(serie) < 0) continue;
      if (r.versions && r.versions.indexOf(ver) < 0) continue;
      if (r.bev !== undefined && r.bev !== bev) continue;
      if (r.ixNbv && !(o && o.ixNbv)) continue;
      return r;
    }
    return null;
  }
  /** 51-26 Protect & Save (dès le 16 déc. 2026) : l'option choisie, seulement pour un certifié. o = { cpo, ps }. */
  function reductionPs(prog, o) {
    var ps = prog && prog.protectSave; if (!ps || !o || !o.ps) return null;
    if (ps.cpoSeulement && !o.cpo) return null;
    var opt = (ps.options || []).filter(function (x) { return x.id && x.id === o.ps; })[0];
    return opt && opt.taux > 0 ? opt : null;
  }
  function tauxPs(prog, taux, opt) { var pl = (prog.protectSave && prog.protectSave.plancher) || 0; return Math.max(pl, Math.round((taux - opt.taux) * 1000) / 1000); }
  function taxePct(prog) { var t = prog.taxes || {}; return (t.tps || 0) + (t.tvq || 0); }
  /** Mensualité d'une location — même formule que MOF_location_ (MoteurOffres.gs) et mensualiteLocation (equite.js). */
  function mensualite(capNet, residuel, taux, terme, tx) {
    var amort = (capNet - residuel) / terme, loyer = (capNet + residuel) * (taux || 0) / 2400;
    var avant = Math.max(0, amort + loyer), taxes = avant * (tx || 0) / 100;
    return { amortissement: amort, loyer: loyer, avantTaxes: avant, taxes: taxes, mensualite: avant + taxes };
  }
  /** Une durée : o = { km, kmAn, prix, frais, comptant, cpo, ixNbv }. */
  function calculerTerme(prog, ligne, terme, o) {
    var i = prog.termes.indexOf(terme), base = i >= 0 ? ligne[3 + i] : 0;
    var r = { terme: terme, offert: false, raison: '', base: base };
    var mx = dureeMax(prog, ligne);
    if (!base) { r.raison = 'Pas offert : ' + mx + ' mois au plus pour l\'année-modèle ' + ligne[0] + ' (' + nomSerie(ligne[1]) + ').'; return r; }
    var km = Math.max(0, nombre(o.km) || 0), kmAn = nombre(o.kmAn) || prog.kmAn.std;
    var ch = prog.chargeKm[ligne[1]] || 0;
    r.charge = ch;
    r.ajOdometre = -ch * km;
    r.ajKmAn = -ch * (kmAn - prog.kmAn.std) * terme / 12;
    r.residuel = base + r.ajOdometre + r.ajKmAn;
    r.kmFin = km + kmAn * terme / 12;
    r.allocation = kmAn * terme / 12;
    if (r.kmFin > prog.kmFinMax) { r.raison = 'Pas offert : ' + Math.round(r.kmFin).toLocaleString('fr-CA') + ' km au retour (' + prog.kmFinMax.toLocaleString('fr-CA') + ' au plus).'; return r; }
    if (r.residuel <= 0) { r.raison = 'Pas offert : le résiduel tombe à zéro avec ce kilométrage.'; return r; }
    var regle = regleTaux(prog, ligne, terme, o);
    if (!regle) { r.raison = 'Pas de taux au bulletin pour cette durée (' + (o.cpo ? 'certifié' : 'non certifié') + ', ' + ligne[0] + ').'; return r; }
    r.offert = true; r.regle = regle; r.taux = regle.taux;
    var ps = reductionPs(prog, o);
    if (ps) { r.ps = ps; r.tauxAvantPs = regle.taux; r.taux = tauxPs(prog, regle.taux, ps); }
    var prix = nombre(o.prix);
    r.capNet = prix === null ? null : prix + (nombre(o.frais) || 0) - (nombre(o.comptant) || 0);
    r.residuelPct = prix ? r.residuel / prix * 100 : null;
    if (r.capNet !== null) {
      var m = mensualite(r.capNet, r.residuel, r.taux, terme, taxePct(prog));
      Object.keys(m).forEach(function (k) { r[k] = m[k]; });
      r.residuelPlusHaut = r.residuel >= r.capNet;
    }
    return r;
  }
  /** Validité du programme pour une date AAAA-MM-JJ : { ok, etat: avant | ok | apresBulletin | echu, texte }. */
  function validite(prog, ajd) {
    var b = prog.bulletin || {};
    if (ajd < prog.valideDu) return { ok: false, etat: 'avant', texte: 'Le programme commence le ' + dateFr(prog.valideDu) + '.' };
    if (ajd > prog.valideAu) return { ok: false, etat: 'echu', texte: 'Programme échu le ' + dateFr(prog.valideAu) + ' : il faut la grille et le bulletin du nouveau mois.' };
    if (b.demandesAu && ajd > b.demandesAu) return { ok: true, etat: 'apresBulletin', texte: 'Taux du bulletin ' + (b.no || '') + ' (demandes du ' + dateFr(b.demandesDu) + ' au ' + dateFr(b.demandesAu) + '), gardés pour décembre selon Maxime : vérifiez le bulletin du mois s\'il est arrivé.' };
    return { ok: true, etat: 'ok', texte: 'Demande de crédit jusqu\'au ' + dateFr(b.demandesAu || prog.valideAu) + ', contrat au plus tard le ' + dateFr(b.contratAu || prog.valideAu) + '.' };
  }
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  /* « 9 novembre 2026 à 12 h 55 », à l'heure d'ici. */
  function quandFr(iso, sansHeure) {
    var d = new Date(iso); if (!iso || isNaN(d.getTime())) return '';
    var p2 = function (n) { return String(n).padStart(2, '0'); };
    return dateFr(d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate())) + (sansHeure ? '' : ' à ' + d.getHours() + ' h ' + p2(d.getMinutes()));
  }
  /* « 9 nov. » (l'année seulement si ce n'est pas l'année en cours). */
  function jourCourt(iso) { var t = dateFr(iso), an = String(new Date().getFullYear()); return t.slice(-5) === ' ' + an ? t.slice(0, -5) : t; }
  /* La puce d'une liste : ↓ 1 500 $ (baisse, vert) ou ↑ 1 000 $ (hausse, ambre) depuis le premier prix vu. */
  function puceEvol(ev) {
    if (!h || !ev || ev.ecartTotal === null || !ev.premier) return null;
    return h('span.lbm-evol.' + (ev.ecartTotal < 0 ? 'baisse' : 'hausse'), { title: 'Premier prix vu ' + A.fmtArgent(ev.premier.prix) + ' le ' + dateFr(ev.premier.le) + (ev.histo.length > 2 ? ' · ' + (ev.histo.length - 1) + ' changements' : ''), text: (ev.ecartTotal < 0 ? '↓ ' : '↑ ') + A.fmtArgent(Math.abs(ev.ecartTotal)) + ' depuis le ' + jourCourt(ev.premier.le) });
  }
  function dateFr(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (Number(m[3]) === 1 ? '1er' : Number(m[3])) + ' ' + MOIS[Number(m[2]) - 1] + ' ' + m[1] : String(iso || ''); }

  /* -- Chercher un véhicule de nos registres par # stock ou NIV (complet, fin du NIV, ou un bout) : Maxime, 10 nov. -- */
  function cleRech(s) { return String(s === undefined || s === null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function chercherInventaire(liste, q, max) {
    var k = cleRech(q), vus = {}, out = [];
    if (k.length < 3) return [];
    (liste || []).forEach(function (v) {
      var vin = cleRech(v.vin), st = cleRech(v.stock), s = 0;
      if (vin.length !== 17) return;
      if (st && st === k) s = 100;
      else if (vin === k) s = 95;
      else if (k.length >= 4 && vin.slice(-k.length) === k) s = 80;          /* la fin du NIV : les 6 (ou 8) derniers */
      else if (st && st.indexOf(k) === 0) s = 60;
      else if (st && st.indexOf(k) >= 0) s = 40;
      else if (k.length >= 5 && vin.indexOf(k) >= 0) s = 30;
      if (!s) return;
      if (String(v.compagnie || '').toUpperCase() === 'BMW') s += 5;
      if (['arrive', 'comptabilise'].indexOf(v.statut) < 0) s += 3;
      if (/\bBMW\b/i.test(String(v.modele || ''))) s += 2;
      out.push({ v: v, s: s, vin: vin });
    });
    out.sort(function (a, b) { return b.s - a.s; });
    return out.filter(function (x) { if (vus[x.vin]) return false; vus[x.vin] = 1; return true; }).slice(0, max || 8).map(function (x) { return x.v; });
  }

  /* -- Nos BMW en stock (Maxime, 10 nov. : « à côté de Trouver, cliquer et chercher une BMW à travers nos stocks de BMW ») --
     Les BMW de nos registres (le modèle dit BMW), pas vendues ni parties ; un NIV une fois (Detail d'abord). */
  var STATUTS_PARTIS = ['arrive', 'comptabilise', 'transit', 'manheimpa'];
  var RANG_FEUILLE = { DETAIL: 0, CAN: 1, US: 2 };
  function anneeDe(txt) { var m = /\b(19[89]\d|20\d\d)\b/.exec(String(txt || '')); return m ? Number(m[1]) : null; }
  function bmwEnStock(liste, vendus) {
    var vus = {}, out = [];
    (liste || []).slice().sort(function (a, b) { return (RANG_FEUILLE[a._feuille] === undefined ? 9 : RANG_FEUILLE[a._feuille]) - (RANG_FEUILLE[b._feuille] === undefined ? 9 : RANG_FEUILLE[b._feuille]); }).forEach(function (v) {
      var vin = cleRech(v.vin);
      if (vin.length !== 17 || vus[vin]) return;
      if (!/\bBMW\b/i.test(String(v.modele || ''))) return;
      if (STATUTS_PARTIS.indexOf(v.statut) >= 0) return;
      if (vendus && venteDe(vendus, v)) return;   /* 15 nov. : vendue au Livre des ventes, pas encore livrée — plus à vendre */
      vus[vin] = 1;
      out.push({ v: v, vin: vin, annee: anneeDe(v.modele), serie: serieDe(v.modele) });
    });
    return out;
  }
  /* 15 nov. (Maxime : « il ne faut suggérer que ceux qui sont disponibles à vendre ») — les ventes du Livre des ventes (version
     légère) par NIV et par # stock : une occasion vendue mais pas encore livrée reste « en stock » au registre jusqu'à la
     livraison. Une vente plus vieille que l'entrée du véhicule au registre (repris, revendu plus tard) ne compte pas. */
  function indexVentes(ventes) {
    var idx = { vin: {}, stock: {}, n: 0 };
    (ventes || []).forEach(function (x) {
      if (!x || String(x.statut || '') === 'annulee') return;
      var vin = cleRech(x.vin), st = cleRech(x.stock), cie = String(x.compagnie || '').toUpperCase();
      if (vin.length === 17) (idx.vin[vin] = idx.vin[vin] || []).push(x);
      else if (st.length >= 3) (idx.stock[cie + '|' + st] = idx.stock[cie + '|' + st] || []).push(x);
      idx.n++;
    });
    return idx;
  }
  function venteDe(idx, v) {
    if (!idx || !v) return null;
    var vin = cleRech(v.vin), st = cleRech(v.stock), cie = String(v.compagnie || '').toUpperCase();
    var l = (vin.length === 17 && idx.vin[vin]) || (st.length >= 3 && idx.stock[cie + '|' + st]) || [];
    var entre = Date.parse(String(v.dateAjout || '').slice(0, 10)) || 0;
    var bonne = null;
    l.forEach(function (x) {
      var dv = Date.parse(String(x.dateVente || '').slice(0, 10)) || 0;
      if (entre && dv && dv < entre - 3 * 86400000) return;
      if (!bonne || String(x.dateVente || '') > String(bonne.dateVente || '')) bonne = x;
    });
    return bonne;
  }

  /* Dans la grille ? { ok, raison } — l'année, puis la série pour cette année (une série inconnue : on laisse choisir). */
  function admissible(prog, x) {
    var annees = {}, series = {};
    ((prog && prog.grille) || []).forEach(function (l) { annees[l[0]] = 1; series[l[0] + '|' + l[1]] = 1; });
    var liste = Object.keys(annees).map(Number).sort();
    if (!x.annee || !liste.length) return { ok: true, raison: '' };
    if (!annees[x.annee]) return { ok: false, raison: x.annee + ' : hors de la grille (' + liste[0] + ' à ' + liste[liste.length - 1] + ')' };
    if (x.serie && !series[x.annee + '|' + x.serie]) return { ok: false, raison: 'pas de ' + nomSerie(x.serie) + ' ' + x.annee + ' dans la grille' };
    return { ok: true, raison: '' };
  }

  /* -- BMW FS (Maxime, 11 nov. : « il faut pouvoir avoir accès au véhicule sur BMW FS pour faire les paiements de location ») --
     Les véhicules à vendre sur la place de marché de BMW Financial Services (Manheim › Disponible), lus par le favori
     « Automax ← Manheim » : les fiches `type: 'dispo'` de ?manheim=1.
     15 nov. (Maxime : « il ne faut suggérer que ceux qui sont disponibles à vendre ») : `liste` = seulement les véhicules
     encore à vendre — le serveur le dit (aVendre : revu au dernier passage complet du favori, vente pas finie, pas acheté) ;
     un script d'avant : lu au plus 6 h avant la lecture la plus récente. `tous` garde les autres, pour dire pourquoi un NIV
     tapé n'est plus proposé. */
  var FS_FENETRE_MS = 6 * 3600000;
  /* 18 nov. (Maxime : « les unités de BMW FS dans l'onglet Location ne doivent pas disparaître mais juste être rafraîchies ») :
     les ventes de BMW FS finissent toutes à la même date ; le lendemain, le serveur les disait « vente terminée » et la liste
     se vidait jusqu'au prochain clic du favori (lecture du 15 nov., ventes finies le 16 : plus rien les 17 et 18). Une vente
     terminée ne retire donc plus une unité : elle reste, à son dernier prix lu, marquée « à rafraîchir » (x.finie), tant
     qu'elle a été vue au dernier passage complet du favori (regle.depuis de ?manheim=1 ; sinon 6 h avant la lecture la plus
     récente). Seules partent : une unité qu'un passage complet plus récent n'a pas revue (vendue ou retirée) et une unité
     achetée par nous. Le prochain clic du favori rafraîchit le prix, la fin de vente et retire les vendues. */
  function bmwfsDisponibles(fiches, regle, maintenant) {
    var vus = {}, out = [], maxLu = 0, serveur = false, now = maintenant || Date.now();
    (fiches || []).forEach(function (f) { if (f && f.type === 'dispo') { var t = Date.parse(f.luLe || '') || 0; if (t > maxLu) maxLu = t; if (f.aVendre !== undefined) serveur = true; } });
    var depuis = Date.parse((regle && regle.depuis) || '') || (maxLu ? maxLu - FS_FENETRE_MS : 0);
    (fiches || []).forEach(function (f) {
      if (!f || f.type !== 'dispo') return;
      var vin = cleRech(f.vin);
      if (vin.length !== 17 || vus[vin]) return;
      vus[vin] = 1;
      var t = Date.parse(f.luLe || '') || 0, txt = [f.modele, f.version].filter(Boolean).join(' ');
      var fin = Date.parse(f.finVente || '') || 0, finie = !!fin && fin < now;
      var actuel = serveur ? (f.aVendre === true || (f.horsVente === 'venteFinie' && !!t && !!depuis && t >= depuis)) : (!!maxLu && t >= maxLu - FS_FENETRE_MS);
      out.push({ f: f, vin: vin, annee: Number(f.annee) || anneeDe(txt), serie: serieDe(txt), bmw: /^BMW$/i.test(String(f.marque || '').trim()), actuel: actuel,
        finie: actuel && (finie || f.horsVente === 'venteFinie'),
        hors: actuel ? '' : (serveur ? (f.horsVente || 'plusVu') : 'plusVu') });
    });
    var hors = { plusVu: 0, achete: 0, venteFinie: 0 };
    out.forEach(function (x) { if (!x.actuel && hors[x.hors] !== undefined) hors[x.hors]++; });
    var liste = out.filter(function (x) { return x.actuel; });
    return { liste: liste, tous: out, hors: hors, serveur: serveur, lu: maxLu ? new Date(maxLu).toISOString() : '', aRafraichir: liste.filter(function (x) { return x.finie; }).length };
  }
  /* 15 nov. (« il faut suivre l'évolution du prix ») — le prix demandé du jour, le premier prix vu, le dernier changement.
     L'historique vient du serveur (prixHisto : [[AAAA-MM-JJ, prix], …], un point à chaque changement). */
  function evolPrix(f) {
    var hst = (f && Array.isArray(f.prixHisto) ? f.prixHisto : []).filter(function (x) { return Array.isArray(x) && /^\d{4}-\d{2}-\d{2}$/.test(String(x[0])) && Number(x[1]) > 0; })
      .map(function (x) { return { le: String(x[0]), prix: Number(x[1]) }; });
    var prix = (f && typeof f.prix === 'number' && f.prix > 0) ? f.prix : (hst.length ? hst[hst.length - 1].prix : null);
    var r = { prix: prix, histo: hst, premier: hst.length ? hst[0] : null, avant: null, changeLe: '', ecart: null, ecartTotal: null,
      jours: (f && typeof f.jours === 'number') ? f.jours : null, depuis: (f && f.premiereVue) ? String(f.premiereVue).slice(0, 10) : '' };
    if (prix === null || !hst.length) return r;
    for (var i = hst.length - 1; i >= 0; i--) { if (hst[i].prix !== prix) { r.avant = hst[i]; r.changeLe = hst[i + 1] ? hst[i + 1].le : ''; break; } }
    if (r.avant) r.ecart = prix - r.avant.prix;
    if (r.premier.prix !== prix) r.ecartTotal = prix - r.premier.prix;
    return r;
  }
  function admissibleFs(prog, x) {
    if (!x.bmw) return { ok: false, raison: ((x.f && x.f.marque) || 'Cette marque') + ' : pas dans ce programme (BMW seulement)' };
    return admissible(prog, x);
  }
  /* « 2023 BMW iX xDrive40 » : Manheim répète souvent le modèle dans la version (« iX » + « iX xDrive40 »). */
  function texteFs(f) {
    var mo = f.modele || '', v = f.version || '';
    if (mo && v && (' ' + norm(v) + ' ').indexOf(' ' + norm(mo) + ' ') >= 0) mo = '';
    return [f.annee, f.marque, mo, v].filter(Boolean).join(' ');
  }
  /* Une fiche de BMW FS sous la forme d'une ligne de registre : pour la recherche par la fin du NIV. */
  function fsCommeInv(x) { return { vin: x.vin, stock: '', modele: texteFs(x.f), statut: '', _feuille: 'BMWFS', compagnie: '', _bmwfs: x.f, _finie: !!x.finie }; }

  /* -- 13 nov. (Maxime : « des aperçus des modèles que l'on calcule et le calcul du coûtant, estimé si BMW FS avec le transport
     et les frais d'encan ») -- */
  /* Une photo représentative : même série, l'année la plus proche, puis le plus de mots de la version en commun.
     cands = [{ url, serie, annee, txt, vin }]. */
  function photoRep(cands, serie, annee, txt, exclure) {
    if (!serie) return null;
    var tj = jetons(txt || '').filter(function (t) { return !GENERIQUES[t] && !/^\d{4}$/.test(t); }), best = null;
    (cands || []).forEach(function (c) {
      if (!c || !c.url || c.serie !== serie || (exclure && c.vin === exclure)) return;
      var dy = (annee && c.annee) ? Math.abs(c.annee - annee) : 4, com = 0;
      if (tj.length) { var cj = jetons(c.txt || ''); tj.forEach(function (t) { if (cj.indexOf(t) >= 0) com++; }); }
      var s = dy * 10 - Math.min(com, 9);
      if (!best || s < best.s) best = { s: s, c: c };
    });
    return best ? best.c : null;
  }
  /* Les réglages de transport et de frais des Opportunités d'achat (OCC_PARAMS), quand la page n'a pas pu les lire. */
  var PARAMS_OCC_DEFAUT = { frais: 400, transportBase: 250, transportKm: 0.5, facteurRoute: 1.2 };
  /* Le coûtant estimé d'un véhicule de BMW FS : prix demandé + frais d'encan + transport jusqu'à Sherbrooke — le transport et la
     distance sont ceux que les Opportunités d'achat ont calculés pour BMW Sherbrooke (occ.par.BMW), sinon inconnus. */
  function coutFs(ff, occ, params) {
    var p = Object.assign({}, PARAMS_OCC_DEFAUT, params || {});
    var prix = (ff && typeof ff.prix === 'number' && ff.prix > 0) ? ff.prix : null;
    if (prix === null && occ) { var po = nombre(occ.prix); if (po && po > 0) prix = po; }
    var k = (occ && occ.par && occ.par.BMW) || null;
    var transport = (k && typeof k.transport === 'number' && k.transport >= 0) ? Math.round(k.transport) : null;
    var frais = nombre(p.frais); if (frais === null || frais < 0) frais = PARAMS_OCC_DEFAUT.frais;
    return {
      prix: prix, frais: frais, transport: transport, distance: (k && typeof k.distance === 'number') ? k.distance : null,
      approx: !!(k && k.approx), destNom: (k && k.destNom) || 'Sherbrooke, QC', base: nombre(p.transportBase), parKm: nombre(p.transportKm),
      facteur: nombre(p.facteurRoute), total: prix === null ? null : Math.round(prix + frais + (transport || 0)), complet: prix !== null && transport !== null,
      source: k ? 'opportunites' : 'defaut'
    };
  }
  /* Le coût d'une BMW de nos registres (un coût illisible — une cellule devenue date — ou absurde est ignoré). */
  function coutRegistre(v) {
    var c = v ? (typeof A.montant === 'function' ? A.montant(v.cout) : nombre(v.cout)) : null;
    return (typeof c === 'number' && isFinite(c) && c > 500 && c < 1000000) ? Math.round(c) : null;
  }
  /* La marge au prix de vente : prix − coûtant, et en % du prix. */
  function marge(prix, cout) {
    if (prix === null || prix === undefined || !(prix > 0) || cout === null || cout === undefined) return null;
    return { montant: Math.round(prix - cout), pct: (prix - cout) / prix * 100 };
  }

  /* -- 13 nov. (Maxime : « une comparaison avec un véhicule neuf, le modèle le plus près, avec accès à nos stocks de neufs ») --
     Nos BMW neufs (Inventaire › Neufs : ligne du manufacturier — version et PDSF — et ligne du DMS — # stock, en stock) ; le plus
     près = même série, le plus de mots de la version en commun, en stock avant démo avant en route. Location du neuf : le
     programme du mois du manufacturier (Programmes du mois, lu sur bmwsherbrooke.com), au même terme et au km le plus près ;
     jamais un taux ni un résiduel « par défaut ». */
  var RANG_NEUF = { stock: 0, demo: 1, transit: 2, manufacturier: 3 };
  var ETATS_NEUF = { stock: 'en stock', demo: 'démo', transit: 'en route', manufacturier: 'pas en stock (manufacturier)' };
  function etatNeuf(v) {
    var s = norm(v && v.statut);
    if (/DEMO/.test(s)) return 'demo';
    if (/TRANSIT|COMMANDE|ATTENTE|PRODUCTION/.test(s)) return 'transit';
    return 'stock';
  }
  /** Nos BMW neufs à offrir : un par NIV, avec un PDSF, ni sortis, ni vendus, ni marqués indisponibles ; la MINI n'y est pas. */
  function neufsBmw(vehicules, cie) {
    var par = {}, ordre = [];
    (vehicules || []).forEach(function (v) {
      if (!v || v.sortiLe || (cie && v.compagnie !== cie)) return;
      if (!/^BMW$/i.test(String(v.marque || '').trim())) return;
      var vin = cleRech(v.vin); if (vin.length !== 17) return;
      if (!par[vin]) { par[vin] = []; ordre.push(vin); }
      par[vin].push(v);
    });
    var out = [];
    ordre.forEach(function (vin) {
      var l = par[vin];
      if (l.some(function (o) { return o.disponible === false || /VENDU|LIVRE/.test(norm(o.statut)); })) return;
      var c = l.filter(function (o) { return o.origine === 'constructeur'; })[0], d = l.filter(function (o) { return o.origine !== 'constructeur'; })[0];
      var prixDe = function (o) { if (!o) return null; var p = nombre(o.prix); if (!(p > 0) && o.extra) p = nombre(o.extra.pdsfTotal) || nombre(o.extra.pdsf); return p > 0 ? p : null; };
      var src = (c && (c.version || prixDe(c))) ? c : (d || c), prix = prixDe(c) || prixDe(d);
      if (!(prix >= 5000)) return;
      var txt = [src.modele, src.version].filter(Boolean).join(' '), se = serieDe(txt);
      out.push({ vin: vin, annee: Number(src.annee) || anneeDe(txt), modele: src.modele || '', version: src.version || '', txt: txt, serie: se, prix: Math.round(prix),
        etat: d ? etatNeuf(d) : etatNeuf(c), stock: (d && d.stock) || '', couleur: (c && c.couleur) || (d && d.couleur) || '', etape: (c && c.extra && c.extra.etape) || '', auDms: !!d });
    });
    return out;
  }
  /** Les neufs du plus près au plus loin d'une occasion (ligne de la grille, sinon son texte) : [{ n, meme, com }]. */
  function procheNeuf(cands, ligne, txt) {
    var serie = ligne ? ligne[1] : serieDe(txt), niv = niveauBmw(ligne ? ligne[2] : txt);
    var tj = jetons(ligne ? ligne[2] : txt).filter(function (t) { return !GENERIQUES[t] && t !== serie && !/^\d{4}$/.test(t); });
    return (cands || []).map(function (n) {
      var cj = jetons(n.txt), com = tj.filter(function (t) { return cj.indexOf(t) >= 0; }).length, memeSerie = !!serie && n.serie === serie, nivN = niveauBmw(n.txt);
      /* « même » = même série ET même niveau : le seul neuf proposé d'office ; une autre série ou un autre niveau se choisit à la main */
      var meme = memeSerie && nivN === niv && memeCorps(ligne ? ligne[2] : txt, n.txt);
      return { n: n, meme: meme, memeSerie: memeSerie, niveau: nivN, com: com, s: (meme ? 0 : memeSerie ? 500 : 1000) - com * 10 + (RANG_NEUF[n.etat] || 0) * 3 };
    }).sort(function (a, b) { return (a.s - b.s) || ((b.n.annee || 0) - (a.n.annee || 0)) || (a.n.prix - b.n.prix); });
  }
  function jetonsProgBmw(t) { return jetons(String(t || '').replace(/convertible/ig, 'cabriolet')).filter(function (x) { return x !== 'SERIES' && x !== 'SERIE' && x !== 'BMW'; }); }
  /** Programmes valables aujourd'hui (mois courant, ou un mois d'avant dont la fin n'est pas passée) — comme Équité. */
  function progsDuJour(progs, ajd) {
    var mois = String(ajd || '').slice(0, 7);
    return (progs || []).filter(function (p) { return p && (p.mois === mois || (p.fin && p.fin >= ajd && p.mois <= mois)) && (!p.fin || p.fin >= ajd); });
  }
  /** Le programme de location du manufacturier pour ce neuf : même série, tous les mots du modèle et de la version du programme
      dans le nom du neuf, l'année dans ses bornes ; le plus précis (le plus de mots) l'emporte. */
  function progLocationNeuf(progs, n, ajd) {
    var nj = jetons(String(n.txt || '').replace(/convertible/ig, 'cabriolet')), an = n.annee;
    var ok = progsDuJour(progs, ajd).filter(function (p) {
      if (p.type !== 'location' || (p.etat && p.etat !== 'neuf') || (p.marque && !/^BMW$/i.test(String(p.marque).trim()))) return false;
      var pt = [p.modele, p.version].filter(Boolean).join(' '), ps = serieDe(pt);
      if (!ps || ps !== n.serie) return false;
      if (!jetonsProgBmw(pt).every(function (t) { return nj.indexOf(t) >= 0; })) return false;
      if (nombre(p.anneeMin) && (!an || an < nombre(p.anneeMin))) return false;
      if (nombre(p.anneeMax) && (!an || an > nombre(p.anneeMax))) return false;
      return true;
    });
    ok.sort(function (a, b) { return jetonsProgBmw(b.modele + ' ' + b.version).length - jetonsProgBmw(a.modele + ' ' + a.version).length; });
    return ok[0] || null;
  }
  /** Dans la grille du programme (colonne `grille` des Programmes du mois) : au terme voulu — ou entre deux termes offerts
      (résiduel interpolé, le plus haut des deux taux) — et au km le plus près (le plus haut à égalité). null sinon. */
  function grilleLoc(p, terme, kmAn) {
    var g = p && p.grille; if (typeof g === 'string') { try { g = g ? JSON.parse(g) : null; } catch (e) { g = null; } }
    if (g && g.l) {
      var kms = Object.keys(g.l).map(Number).filter(function (k) { return !isNaN(k); });
      if (!kms.length) return null;
      var k = kms.length === 1 ? kms[0] : (kms.indexOf(kmAn) >= 0 ? kmAn : kms.slice().sort(function (a, b) { return Math.abs(a - kmAn) - Math.abs(b - kmAn) || b - a; })[0]);
      var gt = g.l[String(k)] || {}, ts = Object.keys(gt).map(Number).filter(function (t) { return t > 0; }).sort(function (a, b) { return a - b; }), a = null;
      if (ts.indexOf(terme) >= 0) a = [terme, terme];
      else { var bas = null, haut = null; ts.forEach(function (t) { if (t < terme) bas = t; else if (haut === null && t > terme) haut = t; }); if (bas !== null && haut !== null) a = [bas, haut]; }
      if (!a) return null;
      var x1 = gt[String(a[0])] || [], x2 = gt[String(a[1])] || [], r1 = nombre(x1[1]), r2 = nombre(x2[1]);
      if (r1 === null || r2 === null) return null;
      return { taux: Math.max(nombre(x1[0]) || 0, nombre(x2[0]) || 0), residuelPct: a[0] === a[1] ? r1 : Math.round((r1 + (r2 - r1) * (terme - a[0]) / (a[1] - a[0])) * 100) / 100,
        kmAn: k || null, kmExact: !k || k === kmAn, interpole: a[0] === a[1] ? null : a, rabais: Math.min(nombre(x1[2]) || 0, nombre(x2[2]) || 0) };
    }
    if (p && nombre(p.terme) === terme && nombre(p.residuelPct) > 0 && nombre(p.taux) !== null) return { taux: nombre(p.taux), residuelPct: nombre(p.residuelPct), kmAn: nombre(p.kmAn) || null, kmExact: !nombre(p.kmAn) || nombre(p.kmAn) === kmAn, interpole: null, rabais: 0 };
    return null;
  }
  /** La location du neuf à une durée : o = { prix (vide = PDSF), frais, comptant, rabais }, tx = taxes en %. Même formule que
      l'occasion ; le résiduel est un % du PDSF. */
  /* 15 nov. (Maxime : « est-ce que tu tiens compte de la taxe de luxe dans le calcul pour location ? ») — la taxe fédérale sur
     les véhicules de luxe (Loi sur la taxe sur certains biens de luxe, 1er sept. 2022) : un véhicule NEUF de plus de 100 000 $
     avant taxes (prix + frais), la moins élevée de 10 % du prix et de 20 % de la partie au-dessus de 100 000 $. Elle s'ajoute au
     coût capitalisé du neuf (la TPS et la TVQ s'appliquent ensuite sur chaque paiement). Jamais pour une occasion. */
  var LUXE_SEUIL = 100000;
  function taxeLuxe(base) { base = Number(base) || 0; if (!(base > LUXE_SEUIL)) return 0; return Math.round(Math.min(base * 0.10, (base - LUXE_SEUIL) * 0.20) * 100) / 100; }
  function locationNeuf(progs, n, terme, kmAn, o, tx, ajd) {
    var r = { terme: terme, offert: false, raison: '' };
    if (!n) { r.raison = 'Aucun neuf choisi.'; return r; }
    var p = progLocationNeuf(progs, n, ajd);
    if (!p) { r.raison = 'Aucun programme de location du manufacturier pour ce modèle ce mois-ci.'; return r; }
    r.prog = p;
    var g = grilleLoc(p, terme, kmAn);
    if (!g) { r.raison = 'Le programme du manufacturier n\'offre pas ' + terme + ' mois.'; return r; }
    var prix = nombre(o && o.prix); if (prix === null) prix = n.prix;
    var rabais = (nombre(o && o.rabais) || 0) + (g.rabais || 0);
    var fraisN = nombre(o && o.frais) || 0, luxe = taxeLuxe(prix + fraisN);
    var capNet = prix + fraisN - rabais - (nombre(o && o.comptant) || 0) + luxe, res = n.prix * g.residuelPct / 100;
    var m = mensualite(capNet, res, g.taux, terme, tx);
    r.offert = true; r.taux = g.taux; r.residuelPct = g.residuelPct; r.residuel = res; r.kmAn = g.kmAn; r.kmExact = g.kmExact; r.interpole = g.interpole;
    r.prix = prix; r.pdsf = n.prix; r.rabais = rabais; r.rabaisProg = g.rabais || 0; r.capNet = capNet; r.luxe = luxe; r.luxeBase = prix + fraisN;
    Object.keys(m).forEach(function (k) { r[k] = m[k]; });
    return r;
  }

  /** 13 nov. (Maxime : « si le véhicule n'est pas en stock, il faut pouvoir choisir un véhicule neuf du manufacturier ») : les
      versions neuves des programmes de location du mois de BMW (lus sur le site de la concession), une par modèle, version et
      année ; PDSF = celui du calculateur du site (pdsf de ?programmesMois), sinon à entrer. */
  function modelesManuf(progs, pdsf, ajd) {
    var vus = {}, out = [];
    progsDuJour(progs, ajd).forEach(function (p) {
      if (!p || p.type !== 'location' || (p.etat && p.etat !== 'neuf') || (p.marque && !/^BMW$/i.test(String(p.marque).trim())) || !String(p.version || '').trim()) return;
      var an = nombre(p.anneeMin) || nombre(p.anneeMax) || null, cle = [String(p.modele || '').toLowerCase().trim(), String(p.version || '').toLowerCase().trim(), an || ''].join('|');
      if (vus[cle]) return; vus[cle] = 1;
      var txt = [p.modele, p.version].filter(Boolean).join(' '), se = serieDe(txt); if (!se) return;
      var px = pdsf ? nombre(pdsf[cle]) : null;
      out.push({ vin: '', cle: 'm:' + cle, annee: an, modele: p.modele || '', version: p.version || '', txt: txt, serie: se, prix: px > 0 ? Math.round(px) : null,
        etat: 'manufacturier', stock: '', couleur: '', etape: '', auDms: false, manuf: true });
    });
    return out;
  }
  /** La durée qui met en valeur la plus grosse économie (paiement du neuf − paiement de l'occasion, avant taxes) : Maxime,
      13 nov. « toujours choisir le terme pour mettre en valeur la plus grosse différence de prix ». lignes = [{ u, n }]. */
  function meilleurTerme(lignes) {
    var best = null;
    (lignes || []).forEach(function (x) {
      if (!x || !x.u || !x.n || !x.u.offert || x.u.avantTaxes === undefined || !x.n.offert) return;
      var ec = x.n.avantTaxes - x.u.avantTaxes;
      if (ec > 0 && (!best || ec > best.ec + 1e-9)) best = { terme: x.u.terme, ec: ec, x: x };
    });
    return best;
  }
  /** La durée du plus petit paiement de l'occasion (avant taxes), quand ce n'est pas la durée choisie : Maxime, 13 nov. « on
      montre la plus grosse différence de paiement, mais il faut montrer le plus petit paiement aussi ». Seulement une durée où
      le neuf comparable a aussi un programme (la comparaison est dite dans les mentions). null = la durée choisie est déjà la
      moins chère. */
  function plusBasTerme(lignes, termeChoisi) {
    var bas = null, choisi = null;
    (lignes || []).forEach(function (x) {
      if (!x || !x.u || !x.n || !x.u.offert || x.u.avantTaxes === undefined || !x.n.offert) return;
      if (x.u.terme === termeChoisi) choisi = x;
      if (!bas || x.u.avantTaxes < bas.u.avantTaxes - 1e-9) bas = x;
    });
    if (!bas || !choisi || bas.u.terme === termeChoisi || !(choisi.u.avantTaxes - bas.u.avantTaxes >= 0.5)) return null;
    return bas;
  }
  var Calcul = { niveauBmw: niveauBmw, memeCorps: memeCorps, modelesManuf: modelesManuf, meilleurTerme: meilleurTerme, plusBasTerme: plusBasTerme, neufsBmw: neufsBmw, procheNeuf: procheNeuf, progLocationNeuf: progLocationNeuf, grilleLoc: grilleLoc, locationNeuf: locationNeuf, progsDuJour: progsDuJour,
    photoRep: photoRep, coutFs: coutFs, coutRegistre: coutRegistre, marge: marge, bmwfsDisponibles:bmwfsDisponibles, evolPrix: evolPrix, pointsPrix: pointsPrix, taxeLuxe: taxeLuxe, locationNeuf: locationNeuf, indexVentes: indexVentes, venteDe: venteDe, admissibleFs: admissibleFs, fsCommeInv: fsCommeInv, texteFs: texteFs, bmwEnStock: bmwEnStock, admissible: admissible, anneeDe: anneeDe, chercherInventaire: chercherInventaire, norm: norm, jetons: jetons, serieDe: serieDe, trouver: trouver, regleTaux: regleTaux, reductionPs: reductionPs, tauxPs: tauxPs, calculerTerme: calculerTerme, mensualite: mensualite, validite: validite, estBev: estBev, dureeMax: dureeMax, taxePct: taxePct, joli: joli, libelleLigne: libelleLigne };
  if (!h) { A.locationBmw = { calcul: Calcul }; return; }   /* tests sans page */

  /* ======================================================= La page */
  var CSS = [
    '.lbm-page .lbm-grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px 14px; align-items: start; }',
    '.lbm-page .lbm-niv { display: flex; gap: 8px; align-items: stretch; } .lbm-page .lbm-niv .scan-env, .lbm-page .lbm-niv input { flex: 1 1 auto; min-width: 0; }',
    '.lbm-page .lbm-niv input { font-family: ui-monospace, Menlo, Consolas, monospace; letter-spacing: .04em; text-transform: uppercase; }',
    '.lbm-page .lbm-sugg { display: flex; flex-direction: column; border: 1px solid var(--ligne); border-radius: 10px; margin-top: 6px; overflow: hidden; background: var(--carte); box-shadow: var(--ombre); }',
    '.lbm-page .lbm-sugg button { text-align: left; border: none; border-bottom: 1px solid var(--ligne); background: transparent; padding: 10px 12px; font: inherit; color: var(--encre); cursor: pointer; display: flex; gap: 6px 12px; align-items: baseline; flex-wrap: wrap; min-height: 44px; }',
    '.lbm-page .lbm-sugg button:last-child { border-bottom: none; } .lbm-page .lbm-sugg button:hover, .lbm-page .lbm-sugg button:focus-visible { background: var(--vert-clair); outline: none; }',
    '.lbm-page .lbm-sugg .st { font-weight: 800; min-width: 64px; } .lbm-page .lbm-sugg .mod { font-weight: 600; } .lbm-page .lbm-sugg .vin { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12.5px; color: var(--encre-3); } .lbm-page .lbm-sugg .etat { margin-left: auto; font-size: 12px; color: var(--encre-3); }',
    '.lbm-page .lbm-sugg .rien { padding: 10px 12px; font-size: 13px; color: var(--encre-3); }',
    '.lbm-stock .lbm-stock-outils { display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; }',
    '.lbm-stock .lbm-stock-outils input[type=search] { width: 100%; }',
    '.lbm-stock .lbm-stock-pastilles { display: flex; flex-wrap: wrap; gap: 6px; }',
    '.lbm-stock .lbm-stock-pastilles button { border: 1px solid var(--ligne); background: var(--carte); color: var(--encre); border-radius: 999px; padding: 5px 12px; font: inherit; font-size: 13px; cursor: pointer; min-height: 34px; }',
    '.lbm-stock .lbm-stock-pastilles button.actif { background: var(--vert-fonce); border-color: var(--vert-fonce); color: #fff; }',
    '.lbm-stock .lbm-stock-pastilles button .n { opacity: .75; margin-left: 5px; font-variant-numeric: tabular-nums; }',
    '.lbm-stock .lbm-stock-case { display: inline-flex; gap: 6px; align-items: center; font-size: 13.5px; cursor: pointer; } .lbm-stock .lbm-stock-case input { width: 18px; height: 18px; }',
    '.lbm-stock .lbm-stock-compte { font-size: 13px; color: var(--encre-3); }',
    '.lbm-stock .lbm-stock-liste { display: flex; flex-direction: column; border: 1px solid var(--ligne); border-radius: 10px; overflow: hidden; }',
    '.lbm-stock .lbm-stock-liste button { text-align: left; border: none; border-bottom: 1px solid var(--ligne); background: transparent; padding: 10px 12px; font: inherit; color: var(--encre); cursor: pointer; display: flex; gap: 4px 12px; align-items: baseline; flex-wrap: wrap; min-height: 48px; }',
    '.lbm-stock .lbm-stock-liste button:last-child { border-bottom: none; } .lbm-stock .lbm-stock-liste button:hover, .lbm-stock .lbm-stock-liste button:focus-visible { background: var(--vert-clair); outline: none; }',
    '.lbm-stock .lbm-stock-liste .st { font-weight: 800; min-width: 72px; } .lbm-stock .lbm-stock-liste .mod { font-weight: 600; } .lbm-stock .lbm-stock-liste .vin { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12.5px; color: var(--encre-3); }',
    '.lbm-stock .lbm-stock-liste .etat { margin-left: auto; font-size: 12.5px; color: var(--encre-3); text-align: right; }',
    '.lbm-stock .lbm-stock-liste button.hors .mod, .lbm-stock .lbm-stock-liste button.hors .st { color: var(--encre-3); }',
    '.lbm-stock .lbm-stock-liste .hors-puce { font-size: 12px; color: var(--ambre); background: var(--ambre-bg); border-radius: 999px; padding: 1px 8px; }',
    '.lbm-stock .lbm-stock-liste .rien { padding: 16px; text-align: center; font-size: 13.5px; color: var(--encre-3); }',
    '@media (max-width: 640px) { .lbm-page .lbm-niv { flex-wrap: wrap; } .lbm-page .lbm-niv .scan-env, .lbm-page .lbm-niv > input { flex: 1 1 100%; } .lbm-page .lbm-niv > .btn { flex: 1 1 0; justify-content: center; } .lbm-stock .lbm-stock-liste .etat { margin-left: 0; text-align: left; flex-basis: 100%; } }',
    '.lbm-page .lbm-vehicule { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }',
    '.lbm-page .lbm-fs { border: 1px solid var(--bleu-bord); background: var(--bleu-bg); border-radius: 10px; padding: 10px 12px; font-size: 13.5px; line-height: 1.45; display: flex; flex-direction: column; gap: 6px; }',
    '.lbm-page .lbm-fs b { color: var(--bleu); } .lbm-page .lbm-fs-actions { display: flex; gap: 8px; flex-wrap: wrap; }',
    '.lbm-page .lbm-sugg .st.fs, .lbm-stock .lbm-stock-liste .st.fs { color: var(--bleu); }',
    '.lbm-evol { font-size: 12.5px; font-weight: 700; border-radius: 999px; padding: 1px 8px; white-space: nowrap; } .lbm-evol.baisse { color: var(--vert-fonce); background: var(--vert-clair); } .lbm-evol.hausse { color: var(--ambre); background: var(--ambre-bg); }',
    '.lbm-page .lbm-evol-histo { font-size: 12.5px; color: var(--encre-3); margin-top: 2px; }',
    /* 15 nov. : le graphique de l'évolution du prix (une seule série, bleu du site ; grille et axes discrets) */
    '.lbm-page .lbm-pg { background: var(--carte); border: 1px solid var(--bleu-bord); border-radius: 10px; padding: 8px 10px 6px; display: flex; flex-direction: column; gap: 5px; max-width: 560px; }',   /* 17 nov. (Maxime : « trop gros ») : plus petit */
    '.lbm-page .lbm-pg-tete { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .lbm-page .lbm-pg-titre { font-size: 13px; font-weight: 700; color: var(--encre); } .lbm-page .lbm-pg-plat { font-size: 12.5px; color: var(--encre-3); }',
    '.lbm-page .lbm-pg-graphe { display: flex; gap: 8px; } .lbm-page .lbm-pg-axe-y { position: relative; width: 66px; flex: 0 0 66px; height: 56px; } .lbm-page .lbm-pg-axe-y span { position: absolute; right: 0; transform: translateY(-50%); font-size: 12px; color: var(--encre-3); white-space: nowrap; font-variant-numeric: tabular-nums; }',
    '.lbm-page .lbm-pg-cadre { flex: 1 1 auto; min-width: 0; } .lbm-page .lbm-pg-plot { position: relative; height: 56px; margin: 0 8px; touch-action: pan-y; }',
    '.lbm-page .lbm-pg-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; } .lbm-page .lbm-pg-svg .grille { stroke: var(--ligne); stroke-width: 1; vector-effect: non-scaling-stroke; } .lbm-page .lbm-pg-svg .trace { fill: none; stroke: var(--bleu); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }',
    '.lbm-page .lbm-pg-zone { position: absolute; inset: 0; } .lbm-page .lbm-pg-pt { position: absolute; width: 24px; height: 24px; margin: -12px 0 0 -12px; padding: 0; border: none; background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center; border-radius: 50%; }',
    '.lbm-page .lbm-pg-pt span { width: 8px; height: 8px; border-radius: 50%; background: var(--bleu); box-shadow: 0 0 0 2px var(--carte); } .lbm-page .lbm-pg-pt.bout span { width: 10px; height: 10px; } .lbm-page .lbm-pg-pt.actif span, .lbm-page .lbm-pg-pt:focus-visible span { box-shadow: 0 0 0 2px var(--carte), 0 0 0 4px var(--bleu-bord); } .lbm-page .lbm-pg-pt:focus-visible { outline: none; }',
    '.lbm-page .lbm-pg-croix { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--ligne-forte); pointer-events: none; }',
    '.lbm-page .lbm-pg-bulle { position: absolute; transform: translate(10px, -100%); background: var(--carte); border: 1px solid var(--ligne-forte); border-radius: 8px; padding: 5px 8px; box-shadow: var(--ombre); pointer-events: none; display: flex; flex-direction: column; white-space: nowrap; z-index: 2; } .lbm-page .lbm-pg-bulle.a-gauche { transform: translate(calc(-100% - 10px), -100%); }',
    '.lbm-page .lbm-pg-bulle b { font-size: 14px; color: var(--encre); font-variant-numeric: tabular-nums; } .lbm-page .lbm-pg-bulle span { font-size: 12px; color: var(--encre-3); }',
    '.lbm-page .lbm-pg-axe-x { display: flex; justify-content: space-between; font-size: 12px; color: var(--encre-3); margin-top: 2px; }',
    '.lbm-page .lbm-pg-stats { display: flex; flex-wrap: wrap; gap: 2px 14px; border-top: 1px solid var(--ligne); padding-top: 5px; } .lbm-page .lbm-pg-stat { display: flex; align-items: baseline; gap: 5px; } .lbm-page .lbm-pg-stat .l { font-size: 12px; color: var(--encre-3); } .lbm-page .lbm-pg-stat .v { font-size: 13px; font-weight: 700; color: var(--encre); font-variant-numeric: tabular-nums; } .lbm-page .lbm-pg-stat .s { display: none; }',
    '.lbm-page .lbm-pg-stat.baisse .v { color: var(--vert-fonce); } .lbm-page .lbm-pg-stat.hausse .v { color: var(--ambre); }',
    '@media (max-width: 640px) { .lbm-page .lbm-pg-axe-y { width: 60px; flex-basis: 60px; } .lbm-page .lbm-pg { max-width: none; } }',
    '.lbm-page .lbm-veh-titre { font-size: 17px; font-weight: 700; } .lbm-page .lbm-veh-sous { font-size: 13px; color: var(--encre-3); }',
    '.lbm-page .lbm-version { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .lbm-page .lbm-version select { flex: 1 1 320px; min-width: 0; max-width: 620px; }',
    '.lbm-page .lbm-avis, .lbm-ofl .lbm-avis, .lbm-ofl-apercu .lbm-avis { border-radius: 10px; padding: 10px 12px; font-size: 13.5px; line-height: 1.45; margin: 10px 0 0; }',
    '.lbm-page .lbm-avis.rouge, .lbm-ofl .lbm-avis.rouge, .lbm-ofl-apercu .lbm-avis.rouge { background: var(--rouge-bg); color: var(--rouge); border: 1px solid var(--rouge-bord); }',
    '.lbm-page .lbm-avis.ambre, .lbm-ofl .lbm-avis.ambre, .lbm-ofl-apercu .lbm-avis.ambre { background: var(--ambre-bg); color: var(--ambre); border: 1px solid var(--ambre-bord); }',
    '.lbm-page .lbm-avis.bleu, .lbm-ofl .lbm-avis.bleu, .lbm-ofl-apercu .lbm-avis.bleu { background: var(--bleu-bg); color: var(--bleu); border: 1px solid var(--bleu-bord); }',
    '.lbm-page .lbm-avis.vert, .lbm-ofl .lbm-avis.vert, .lbm-ofl-apercu .lbm-avis.vert { background: var(--vert-clair); color: var(--vert-fonce); border: 1px solid #B6E0C6; }',
    '.lbm-page [hidden] { display: none !important; }',
    '.lbm-page .lbm-km-autre, .lbm-page .champ input.lbm-km-autre { width: 150px; flex: 0 0 150px; } .lbm-page .lbm-cases { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; margin-top: 12px; font-size: 13.5px; }',
    '.lbm-page .lbm-cases label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }',
    '.lbm-page .lbm-cases input[type=checkbox] { width: 18px; height: 18px; }',
    '.lbm-page .lbm-tableau td.num, .lbm-page .lbm-tableau th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }',
    '.lbm-page .lbm-tableau td { font-size: 13.5px; } .lbm-page .lbm-tableau .gros { font-size: 17px; font-weight: 800; }',
    '.lbm-page .lbm-tableau .doux { display: block; font-size: 12px; color: var(--encre-3); font-weight: 400; white-space: normal; }',
    '.lbm-page .lbm-tableau tr.non td { color: var(--encre-3); background: var(--carte-2); }',
    '.lbm-page .lbm-tableau tr.meilleur td { background: var(--vert-clair); }',
    '.lbm-page .lbm-defile { overflow-x: auto; }',
    '.lbm-page .lbm-matrice { width: auto; min-width: 360px; } .lbm-page .lbm-matrice td, .lbm-page .lbm-matrice th { text-align: right; } .lbm-page .lbm-matrice td:first-child, .lbm-page .lbm-matrice th:first-child { text-align: left; }',
    '.lbm-page .lbm-matrice tr.actif td { font-weight: 700; }',
    '.lbm-page .lbm-cond { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.5; color: var(--encre-2); } .lbm-page .lbm-cond li { margin-bottom: 4px; }',
    '.lbm-page .lbm-vide { padding: 22px; text-align: center; color: var(--encre-3); font-size: 14px; }',
    '.lbm-page .kpis .kpi { min-width: 170px; }',
    '.lbm-detail table { width: 100%; border-collapse: collapse; font-size: 14px; } .lbm-detail td { padding: 6px 4px; border-bottom: 1px solid var(--ligne); } .lbm-detail td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }',
    '.lbm-detail tr.total td { font-weight: 800; border-top: 2px solid var(--encre-4); } .lbm-detail tr.sec td { padding-top: 14px; font-weight: 700; color: var(--encre-3); font-size: 12px; text-transform: uppercase; letter-spacing: .05em; border-bottom: none; }',
    '.lbm-detail p { font-size: 13px; color: var(--encre-3); margin: 10px 0 0; line-height: 1.45; }',
    '.lbm-page .lbm-tableau td:first-child b, .lbm-page .lbm-matrice td { white-space: nowrap; }',
    /* 13 nov. : aperçu du véhicule, photos des listes, coûtant */
    '.lbm-page .lbm-veh-tete { display: grid; grid-template-columns: minmax(180px, 260px) minmax(0, 1fr); gap: 14px; align-items: start; }',
    '.lbm-page .lbm-veh-txt { display: flex; flex-direction: column; gap: 8px; min-width: 0; }',
    '.lbm-page .lbm-photo { display: flex; flex-direction: column; gap: 6px; min-width: 0; }',
    '.lbm-page .lbm-photo-cadre { position: relative; aspect-ratio: 4 / 3; border-radius: 10px; overflow: hidden; background: var(--carte-2); border: 1px solid var(--ligne); display: flex; align-items: center; justify-content: center; color: var(--encre-3); }',
    '.lbm-page .lbm-photo-cadre img { width: 100%; height: 100%; object-fit: cover; display: block; } .lbm-page .lbm-photo-cadre.cliquable { cursor: zoom-in; }',
    '.lbm-page .lbm-photo-cadre svg { width: 56px; height: 56px; opacity: .35; } .lbm-page .lbm-photo-cadre .sans { position: absolute; bottom: 8px; left: 0; right: 0; text-align: center; font-size: 12px; }',
    '.lbm-page .lbm-photo-note { font-size: 12px; color: var(--encre-3); line-height: 1.35; }',
    '.lbm-page .lbm-photo-vign { display: flex; gap: 5px; overflow-x: auto; padding-bottom: 2px; } .lbm-page .lbm-photo-vign img { width: 58px; height: 44px; object-fit: cover; border-radius: 5px; cursor: pointer; border: 2px solid transparent; flex: none; } .lbm-page .lbm-photo-vign img.actif { border-color: var(--vert); }',
    '.lbm-mini { position: relative; width: 72px; height: 54px; border-radius: 6px; overflow: hidden; background: var(--carte-2); flex: none; display: flex; align-items: center; justify-content: center; color: var(--encre-3); }',
    '.lbm-mini img { width: 100%; height: 100%; object-fit: cover; display: block; } .lbm-mini svg { width: 30px; height: 30px; opacity: .35; }',
    '.lbm-mini .tag { position: absolute; right: 3px; bottom: 3px; font-size: 11px; line-height: 1; background: rgba(20,26,31,.75); color: #fff; border-radius: 4px; padding: 2px 4px; }',
    '.lbm-page .lbm-sugg .lbm-mini { width: 56px; height: 42px; }',
    '.lbm-stock .lbm-stock-liste button.avec-photo, .lbm-page .lbm-sugg button.avec-photo { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 12px; align-items: center; }',
    '.lbm-page .lbm-sugg button.avec-photo { grid-template-columns: 56px minmax(0, 1fr); }',
    '.lbm-txt { display: flex; gap: 4px 12px; align-items: baseline; flex-wrap: wrap; min-width: 0; }',
    '.lbm-stock .lbm-stock-liste .cout, .lbm-page .lbm-sugg .cout { font-size: 12.5px; color: var(--encre-2); font-variant-numeric: tabular-nums; }',
    '.lbm-page .lbm-cout { margin-top: 12px; border: 1px solid var(--ligne); border-radius: 10px; padding: 10px 12px 6px; }',
    '.lbm-page .lbm-cout-titre { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-weight: 700; font-size: 14.5px; margin-bottom: 4px; }',
    '.lbm-page .lbm-cout-t { width: 100%; max-width: 640px; border-collapse: collapse; font-size: 14px; } .lbm-page .lbm-cout-t td { padding: 6px 4px; border-bottom: 1px solid var(--ligne); vertical-align: top; }',
    '.lbm-page .lbm-cout-t td.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; } .lbm-page .lbm-cout-t .doux { display: block; font-size: 12px; color: var(--encre-3); }',
    '.lbm-page .lbm-cout-t tr.total td { font-weight: 800; border-top: 2px solid var(--encre-4); } .lbm-page .lbm-cout-t tr:last-child td { border-bottom: none; }',
    '.lbm-page .lbm-cout-t tr.marge td.num { font-weight: 800; } .lbm-page .lbm-cout-t tr.marge.plus td.num { color: var(--vert-fonce); } .lbm-page .lbm-cout-t tr.marge.moins td.num { color: var(--rouge); }',
    '.lbm-page .lbm-cout-note { font-size: 12.5px; color: var(--encre-3); margin: 6px 0 4px; line-height: 1.45; }',
    '.lbm-page .lbm-neuf-choix-ligne select { width: 100%; max-width: 720px; }',
    '.lbm-page .lbm-neuf-veh { display: flex; gap: 12px; align-items: center; margin-top: 12px; } .lbm-page .lbm-neuf-veh .lbm-mini { width: 96px; height: 72px; }',
    '.lbm-page .lbm-lien { font-size: 13px; color: var(--vert-fonce); text-decoration: none; font-weight: 600; } .lbm-page .lbm-lien:hover { text-decoration: underline; }',
    '.lbm-page .lbm-comp td.plus-cher span:first-child { color: var(--ambre); font-weight: 700; } .lbm-page .lbm-comp td.moins-cher span:first-child { color: var(--vert-fonce); font-weight: 700; }',
    '.lbm-page .lbm-comp .ecart-tel { display: none; } .lbm-page .lbm-comp .ecart-tel.plus-cher { color: var(--ambre); font-weight: 700; } .lbm-page .lbm-comp .ecart-tel.moins-cher { color: var(--vert-fonce); font-weight: 700; }',
    /* 13 nov. : plus grosse économie, offres du site */
    '.lbm-page .lbm-comp tr.meilleur td { background: var(--vert-clair, #e8f5ee); } .lbm-meilleur { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: var(--vert-fonce, #0F7B4F); color: #fff; font-size: 12px; font-weight: 700; vertical-align: 1px; }',
    '.lbm-page .lbm-offre-bloc { margin-top: 10px; } .lbm-page .lbm-offre-ligne { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; } .lbm-page .lbm-offre-ligne .doux { font-size: 13px; color: var(--encre-3); }',
    '.btn.attention { box-shadow: inset 0 0 0 2px var(--ambre); }',
    '.lbm-ofl-apercu .lbm-veh-titre, .lbm-ofl .lbm-veh-titre { font-weight: 700; font-size: 16px; } .lbm-ofl-apercu .lbm-veh-sous, .lbm-ofl .lbm-veh-sous { font-size: 13px; color: var(--encre-3); margin-top: 2px; }',
    '.lbm-ofl-gros-ligne { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 14px 0; } .lbm-ofl-gros { border: 1px solid var(--trait, #e5e5e5); border-radius: 10px; padding: 12px 8px; text-align: center; }',
    '.lbm-ofl-gros .v { font-size: 26px; font-weight: 800; line-height: 1.1; } .lbm-ofl-gros .l { font-size: 13px; color: var(--encre-3); margin-top: 4px; } .lbm-ofl-gros:last-child { background: #1c69d4; border-color: #1c69d4; color: #fff; } .lbm-ofl-gros:last-child .l { color: #fff; }',
    '.lbm-ofl-apercu p, .lbm-ofl p { line-height: 1.5; } .lbm-ofl-apercu .doux, .lbm-ofl .doux { color: var(--encre-3); font-size: 13px; }',
    '.lbm-ofl-liste { display: flex; flex-direction: column; gap: 10px; margin: 12px 0 6px; } .lbm-ofl-ligne { display: grid; grid-template-columns: 112px minmax(0, 1fr) auto; gap: 12px; align-items: center; border: 1px solid var(--trait, #e5e5e5); border-radius: 10px; padding: 10px; }',
    '.lbm-ofl-ligne.pb { border-color: var(--ambre); background: var(--ambre-clair, #fff7e6); } .lbm-ofl-photo { width: 112px; height: 80px; border-radius: 8px; overflow: hidden; background: var(--fond, #f4f5f7); display: flex; align-items: center; justify-content: center; } .lbm-ofl-photo img { width: 100%; height: 100%; object-fit: cover; }',
    '.lbm-ofl-chiffres { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 4px; font-size: 14px; } .lbm-ofl-chiffres .eco { color: #1c69d4; } .lbm-ofl-pb { margin-top: 4px; font-size: 13px; color: var(--ambre); font-weight: 600; }',
    '.lbm-ofl-cands { max-height: 460px; overflow: auto; padding-right: 4px; } .lbm-ofl-section > input.saisie { width: 100%; max-width: 420px; }',
    '.lbm-ofl-actions { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; } .lbm-ofl-section { margin-top: 18px; border-top: 1px solid var(--trait, #e5e5e5); padding-top: 12px; } .lbm-ofl-section h3 { margin: 0 0 8px; font-size: 16px; }',
    '.lbm-ofl-etapes { margin: 0; padding-left: 20px; line-height: 1.55; } .lbm-ofl-etapes li { margin-bottom: 10px; } .lbm-ofl-url { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 6px; } .lbm-ofl-url input { max-width: 340px; }',
    '.lbm-ofl-boutons { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; } .lbm-ofl-copie { display: grid; grid-template-columns: 130px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--trait, #eee); font-size: 13.5px; }',
    '.lbm-ofl-copie .l { color: var(--encre-3); } .lbm-ofl-copie .v { overflow-wrap: anywhere; }',
    '.lbm-ofl-sync { display: flex; gap: 8px 14px; align-items: center; flex-wrap: wrap; justify-content: space-between; margin-top: 10px; } .lbm-ofl-sync .lbm-ofl-boutons { margin-top: 0; }',
    '.lbm-ofl-chg { margin: 6px 0 0; padding-left: 18px; font-size: 13px; color: var(--encre-3); line-height: 1.5; }',
    '.lbm-ofl .lbm-avis .btn { margin-left: 6px; vertical-align: middle; }',
    '.lbm-ofl-repli { margin-top: 10px; } .lbm-ofl-repli > summary { cursor: pointer; font-weight: 600; font-size: 14px; padding: 6px 0; } .lbm-ofl-section.lbm-ofl-repli > summary { font-size: 16px; }',
    '@media (max-width: 640px) { .lbm-ofl-ligne { grid-template-columns: 80px minmax(0, 1fr); } .lbm-ofl-photo { width: 80px; height: 60px; } .lbm-ofl-actions { grid-column: 1 / -1; justify-content: flex-start; } .lbm-ofl-gros .v { font-size: 20px; } .lbm-ofl-copie { grid-template-columns: 1fr auto; } .lbm-ofl-copie .l { grid-column: 1 / -1; } }',
    '@media (max-width: 640px) { .lbm-page .lbm-comp td, .lbm-page .lbm-comp th { padding: 8px 6px; } .lbm-page .lbm-comp .gros { font-size: 15px; } .lbm-page .lbm-comp .col-ecart { display: none; } .lbm-page .lbm-comp .ecart-tel { display: block; } .lbm-page .lbm-neuf-veh .lbm-mini { width: 80px; height: 60px; } }',
    '@media (max-width: 640px) { .lbm-page .lbm-veh-tete { grid-template-columns: 1fr; } .lbm-page .lbm-photo { max-width: 380px; } .lbm-stock .lbm-stock-liste button.avec-photo { grid-template-columns: 60px minmax(0, 1fr); gap: 10px; } .lbm-stock .lbm-stock-liste .lbm-mini { width: 60px; height: 45px; } }',
    '@media (max-width: 640px) { .lbm-page .lbm-grille { grid-template-columns: 1fr 1fr; } .lbm-page .lbm-tableau .col-taxes, .lbm-page .lbm-tableau .col-avant, .lbm-page .lbm-tableau .col-total { display: none; } .lbm-page .lbm-tableau td, .lbm-page .lbm-tableau th { padding: 8px 7px; } .lbm-page .lbm-tableau .gros { font-size: 16px; } .lbm-page .lbm-matrice { min-width: 0; } .lbm-page .lbm-matrice td, .lbm-page .lbm-matrice th { padding: 7px 6px; font-size: 12.5px; } }'
  ].join('\n');
  function css() { if (document.getElementById('css-location-bmw')) return; var s = document.createElement('style'); s.id = 'css-location-bmw'; s.textContent = CSS; document.head.appendChild(s); }

  function role() { return String((A.session && (A.session.role || (A.session.perms || {}).role)) || '').toLowerCase(); }
  function peutVoir() {
    var r = role();
    if (!r || ROLES_EXCLUS.indexOf(r) >= 0) return false;
    return A.codesPour ? A.codesPour('inventaire').indexOf('BMW') >= 0 : false;
  }
  function argent(n, d) { if (n === null || n === undefined || isNaN(n)) return '—'; if (Math.abs(n) < 0.005) n = 0; return A.fmtArgent(n, d === undefined ? 0 : d); }
  function pct(n, d) { return (n === null || n === undefined || isNaN(n)) ? '—' : Number(n).toLocaleString('fr-CA', { minimumFractionDigits: d === undefined ? 2 : d, maximumFractionDigits: d === undefined ? 2 : d }) + '\u00a0%'; }
  function kmTxt(n) { return (n === null || n === undefined || isNaN(n)) ? '—' : A.fmtNombre(Math.round(n)) + ' km'; }
  function ajd() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  /* Les données du programme : gardées en mémoire seulement (confidentielles), 6 h. */
  var cache = { rep: null, le: 0, enCours: null };
  function charger(force) {
    if (cache.enCours) return cache.enCours;
    if (!force && cache.rep && Date.now() - cache.le < 6 * 3600000) return Promise.resolve(cache.rep);
    cache.enCours = A.get({ locationBmw: '1' }, { secours: false, delai: 60000 }).then(function (d) {
      cache.enCours = null;
      if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || !d.programme || !Array.isArray(d.programme.grille)) throw new Error((d && d.erreur) || SCRIPT_PAS_A_JOUR);
      cache.rep = d; cache.le = Date.now();
      return d;
    }, function (e) { cache.enCours = null; throw e; });
    return cache.enCours;
  }

  /* Le décodeur : le script (?decoder=, vPIC puis MarketCheck), sinon vPIC directement. */
  function decoder(vin) {
    var vpic = function () {
      return fetch(URL_VPIC + encodeURIComponent(vin) + '?format=json').then(function (r) { return r.json(); }).then(function (d) {
        var r = (d && d.Results || [])[0]; if (!r || !r.Make) return null;
        var body = String(r.BodyClass || '').toLowerCase();
        var c = /convertible|cabriolet|roadster/.test(body) ? 'cabriolet' : (/coupe/.test(body) ? 'coupe' : (/sedan|saloon/.test(body) ? 'berline' : (/hatchback|liftback/.test(body) ? 'hayon' : (/sport utility|suv|mpv/.test(body) ? 'vus' : ''))));
        return { annee: r.ModelYear || '', marque: r.Make || '', modele: r.Model || '', version: [r.Trim, r.Series].filter(Boolean).join(' '), carrosserie: c, source: 'NHTSA vPIC' };
      }).catch(function () { return null; });
    };
    return A.get({ decoder: vin }, { secours: false, delai: 30000 }).then(function (d) {
      if (d && d.ok && d.marque) return { annee: d.annee, marque: d.marque, modele: d.modele, version: d.version, carrosserie: d.carrosserie, source: d.source || 'serveur' };
      return vpic();
    }, function () { return vpic(); });
  }

  function VueLocation(conteneur, ctx) {
    css();
    var self = this, p = (ctx && ctx.params) || {};
    this.detruit = false; this.rep = null; this.dec = null; this.trouve = null; this.ligne = null; this.manuel = false; this.vinCourant = '';
    this.o = {
      km: p.km || '', kmAn: Number(A.memo.lire('locbmw_kman', 24000)) || 24000, kmAutre: '',
      prix: p.prix || '', frais: String(A.memo.lire('locbmw_frais', '') || ''), comptant: '', cpo: A.memo.lire('locbmw_cpo', '1') !== '0', ixNbv: false, ps: String(A.memo.lire('locbmw_ps', '') || '')
    };
    if ([18000, 24000].indexOf(this.o.kmAn) < 0) { this.o.kmAutre = String(this.o.kmAn); }
    A.vider(conteneur);
    this.el = h('div.page.lbm-page'); conteneur.appendChild(this.el);
    this.elSous = h('p', { text: 'Programme BMW Services financiers pour les BMW d\'occasion.' });
    this.btnConditions = h('button.btn', { type: 'button', html: (A.icones.info || '') + '<span>Conditions du programme</span>', onclick: function () { self.ouvrirConditions(); } });
    this.btnEffacer = h('button.btn', { type: 'button', text: 'Nouveau calcul', onclick: function () { self.effacer(); } });
    /* 13 nov. : les offres de location choisies pour bmwsherbrooke.com (OffresLocation.gs). */
    this.offres = null; this.offresPret = null;
    this.btnOffres = h('button.btn', { type: 'button', hidden: seul(), title: 'Les offres de location publiées sur bmwsherbrooke.com', html: (A.icones.liste || A.icones.inventaire || '') + '<span>Offres du site</span>', onclick: function () { self.ouvrirOffres(); } });
    this.el.appendChild(h('div.entete-page', [
      h('div', [h('h1', 'Location BMW'), this.elSous]),
      h('div.actions', A.actionsEntete ? A.actionsEntete([this.btnEffacer, this.btnOffres, this.btnConditions], [this.btnOffres, this.btnConditions]) : [this.btnEffacer, this.btnOffres, this.btnConditions])
    ]));
    if (!seul()) this.chargerOffres(false);
    this.elAvisProg = h('div'); this.el.appendChild(this.elAvisProg);

    /* 1. Le véhicule */
    this.inVin = h('input.saisie.niv#lbm-vin', { type: 'text', maxlength: '17', value: String(p.vin || p.stock || '').toUpperCase(), placeholder: 'NIV, 6 derniers du NIV ou # stock', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'NIV ou # stock' });
    this.btnTrouver = h('button.btn.primaire', { type: 'button', html: (A.icones.recherche || '') + '<span>Trouver</span>', onclick: function () { self.trouverSaisie(); } });
    this.btnStock = h('button.btn', { type: 'button', title: 'Parcourir nos BMW en stock (tous les registres)', html: (A.icones.voiture || A.icones.inventaire || '') + '<span>Nos BMW</span>', onclick: function () { self.ouvrirStock(); } });
    this.btnFs = h('button.btn', { type: 'button', hidden: !A.manheim, title: 'Les BMW à vendre sur la place de marché de BMW Financial Services (Manheim), lues par le favori « Automax ← Manheim »', html: (A.icones.voiture || A.icones.inventaire || '') + '<span>BMW FS</span>', onclick: function () { self.ouvrirFs(); } });
    this.elSugg = h('div.lbm-sugg', { hidden: true, role: 'listbox', 'aria-label': 'Véhicules de notre inventaire' });
    this.inKm = h('input#lbm-km', { type: 'text', inputmode: 'numeric', value: this.o.km, placeholder: 'ex. 42 000', autocomplete: 'off' });
    this.elKmAide = h('div.aide', { text: 'Le km au compteur aujourd\'hui.' });
    this.elVeh = h('div.lbm-vehicule');
    this.elCout = h('div.lbm-cout', { hidden: true });
    /* 13 nov. : la comparaison avec un BMW neuf (nos neufs + programmes du mois du manufacturier). */
    this.neufVin = ''; this.neufData = null; this.neufPret = null; this.neufErreur = '';
    this.inPrixNeuf = h('input#lbm-prix-neuf', { type: 'text', inputmode: 'decimal', value: '', placeholder: 'PDSF', autocomplete: 'off', 'aria-label': 'Prix de vente du neuf' });
    this.elNeufTable = h('div');
    this.inPrixNeuf.addEventListener('input', A.debounce(function () { self.majNeufTable(); }, 180));
    this.el.appendChild(h('div.carte', { style: { marginBottom: '14px' } }, [
      h('div.carte-entete', [h('h2', '1. Le véhicule')]),
      h('div.carte-corps', [
        h('div.lbm-grille', [
          h('div.champ', { style: { gridColumn: 'span 2' } }, [h('label', { for: 'lbm-vin', text: 'NIV ou # stock' }), h('div.lbm-niv', [this.inVin, this.btnTrouver, this.btnStock, this.btnFs]), this.elSugg, h('div.aide', { text: 'Le NIV complet, ses 6 derniers caractères ou le # stock d\'un véhicule de nos registres — ou « Nos BMW » pour parcourir nos BMW en stock, « BMW FS » pour les BMW à vendre chez BMW Financial Services.' })]),
          h('div.champ', [h('label', { for: 'lbm-km', text: 'Km au compteur' }), this.inKm, this.elKmAide])
        ]),
        this.elVeh,
        this.elCout
      ])
    ]));

    /* 2. La location */
    var champ = function (id, lib, input, aide) { return h('div.champ', [h('label', { for: id, text: lib }), input, aide ? h('div.aide', { text: aide }) : null]); };
    this.inPrix = h('input#lbm-prix', { type: 'text', inputmode: 'decimal', value: this.o.prix, placeholder: 'ex. 48 995', autocomplete: 'off' });
    this.inFrais = h('input#lbm-frais', { type: 'text', inputmode: 'decimal', value: this.o.frais, placeholder: '0', autocomplete: 'off' });
    this.inComptant = h('input#lbm-comptant', { type: 'text', inputmode: 'decimal', value: this.o.comptant, placeholder: '0', autocomplete: 'off' });
    this.segCpo = h('div.segment.bloc', { role: 'radiogroup', 'aria-label': 'Certification' });
    this.segKm = h('div.segment.bloc', { role: 'radiogroup', 'aria-label': 'Km par année' });
    this.inKmAutre = h('input.lbm-km-autre#lbm-km-autre', { type: 'text', inputmode: 'numeric', value: this.o.kmAutre, placeholder: '24 001 à 30 000', autocomplete: 'off', 'aria-label': 'Km par année (24 001 à 30 000)' });
    this.selPs = h('select.saisie#lbm-ps', { 'aria-label': 'Ensemble Protect & Save' });
    this.elPsAide = h('div.aide');
    this.elPs = h('div.champ', { hidden: true, style: { gridColumn: '1 / -1' } }, [h('label', { for: 'lbm-ps', text: 'Protect & Save (taux réduit, 51-26)' }), this.selPs, this.elPsAide]);
    this.selPs.addEventListener('change', function () { self.o.ps = self.selPs.value; try { A.memo.ecrire('locbmw_ps', self.o.ps); } catch (e) {} self.dessinerPs(); self.rendreResultat(); });
    this.caseIx = h('input#lbm-ixnbv', { type: 'checkbox' });
    this.elIx = h('label', { for: 'lbm-ixnbv', hidden: true }, [this.caseIx, h('span', { text: 'iX hors bail acheté de BMW FS à la valeur comptable nette (programme iX amélioré)' })]);
    this.el.appendChild(h('div.carte', { style: { marginBottom: '14px' } }, [
      h('div.carte-entete', [h('h2', '2. La location')]),
      h('div.carte-corps', [
        h('div.lbm-grille', [
          h('div.champ', [h('label', { text: 'Certification' }), this.segCpo]),
          h('div.champ', { style: { gridColumn: 'span 2' } }, [h('label', { text: 'Km par année' }), h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, [this.segKm, this.inKmAutre])]),
          champ('lbm-prix', 'Prix de vente', this.inPrix, 'Avant taxes.'),
          champ('lbm-frais', 'Frais d\'administration', this.inFrais, 'Ajoutés au coût capitalisé.'),
          champ('lbm-comptant', 'Comptant (avant taxes)', this.inComptant, 'Réduit le coût capitalisé.'),
          this.elPs
        ]),
        h('div.lbm-cases', [this.elIx])
      ])
    ]));
    this.dessinerSegments();

    /* 3. Le résultat */
    this.elKpis = h('div.kpis', { hidden: true });
    this.elResultat = h('div');
    this.el.appendChild(this.elKpis);
    this.el.appendChild(this.elResultat);
    this.elResultat.appendChild(h('div.carte', [h('div.lbm-vide', { text: 'Entrez le NIV et le km : le paiement de chaque durée s\'affiche ici.' })]));

    /* Les saisies : chaque changement refait le calcul sur place (aucune lecture au serveur). */
    var recalc = A.debounce(function () { self.lireSaisies(); self.rendreResultat(); }, 180);
    [this.inKm, this.inPrix, this.inFrais, this.inComptant, this.inKmAutre].forEach(function (i) { i.addEventListener('input', recalc); });
    this.inKmAutre.addEventListener('focus', function () { if (self.o.kmAn === 18000 || self.o.kmAn === 24000) { self.o.kmAutre = self.inKmAutre.value; } });
    this.caseIx.addEventListener('change', function () { self.o.ixNbv = self.caseIx.checked; self.rendreResultat(); });
    this.inFrais.addEventListener('change', function () { try { A.memo.ecrire('locbmw_frais', self.inFrais.value.trim()); } catch (e) {} });
    this.inVin.addEventListener('input', function () {
      var v = self.inVin.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (v !== self.inVin.value) self.inVin.value = v;
      if (v.length === 17 && v !== self.vinCourant) { self.cacherSugg(); self.lireVin(false); }
      else if (v.length < 17) suggerer();
    });
    var suggerer = A.debounce(function () { self.suggerer(false); }, 200);
    this.inVin.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); self.trouverSaisie(); }
      else if (e.key === 'Escape') self.cacherSugg();
      else if (e.key === 'ArrowDown' && !self.elSugg.hidden) { var b = self.elSugg.querySelector('button'); if (b) { e.preventDefault(); b.focus(); } }
    });
    this.elSugg.addEventListener('keydown', function (e) {
      var l = [].slice.call(self.elSugg.querySelectorAll('button')), i = l.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && i < l.length - 1) { e.preventDefault(); l[i + 1].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (i > 0) l[i - 1].focus(); else self.inVin.focus(); }
      else if (e.key === 'Escape') { self.cacherSugg(); self.inVin.focus(); }
    });
    /* Un clic ailleurs ferme la liste des véhicules. */
    document.addEventListener('click', function (e) { if (self.detruit || self.elSugg.hidden) return; if (self.elSugg.contains(e.target) || e.target === self.inVin || self.btnTrouver.contains(e.target)) return; self.cacherSugg(); });
    /* Nos registres (É.-U., Canada, Detail) : pour chercher par # stock ou par la fin du NIV. */
    this.invListe = null;
    this.invPret = (A.inventaire && A.inventaire.tout ? A.inventaire.tout() : Promise.resolve([])).then(function (l) { self.invListe = l || []; return self.invListe; }, function () { self.invListe = []; return []; });
    /* BMW FS : les véhicules à vendre sur la place de marché de BMW Financial Services (fiches Manheim « Disponible »). */
    this.fs = null; this.fsChoisi = null; this.fsVeh = null; this.fsMarche = null;
    this.fsPret = (A.manheim && A.manheim.charger ? A.manheim.charger(false) : Promise.resolve(null)).then(function (d) {
      self.mhFiches = (d && d.fiches) || [];
      self.fs = bmwfsDisponibles(self.mhFiches, d && d.aVendre); self.fsEtat = (d && d.etat && d.etat.dispos) || null; return self.fs;
    }, function (e) { self.fs = { liste: [], tous: [], hors: {}, lu: '', aRafraichir: 0 }; self.fsErreur = A.erreurTexte ? A.erreurTexte(e) : String(e && e.message || e); return self.fs; });
    /* 15 nov. : le Livre des ventes (version légère) — une occasion vendue mais pas encore livrée n'est plus proposée. */
    this.vendus = null;
    this.vendusPret = this.chargerVendus();
    /* 13 nov. : les photos du site de chaque concession (D2C) — aperçu du véhicule et photos représentatives. Arrivées après le
       véhicule : l'aperçu se refait. */
    this.vehPret = '';
    this.photosPret = (A.photosD2c && A.photosD2c.charger ? A.photosD2c.charger(false) : Promise.resolve(null)).then(function () {
      if (!self.detruit && self.vehPret && self.vehPret === self.vinCourant) self.rendreVehicule();
      return true;
    }, function () { return false; });
    this.inVin.addEventListener('change', function () { var v = self.inVin.value.trim().toUpperCase(); if (v.length === 17 && v !== self.vinCourant) self.lireVin(false); });

    charger(false).then(function (rep) {
      if (self.detruit) return;
      self.rep = rep; self.rendreProgramme();
      if (self.inVin.value.trim().length === 17) self.lireVin(false); else { self.rendreResultat(); if (self.inVin.value.trim()) self.trouverSaisie(); }
    }, function (e) {
      if (self.detruit) return;
      A.vider(self.elAvisProg);
      self.elAvisProg.appendChild(h('div.lbm-avis.rouge', { text: A.erreurTexte(e) }));
      A.vider(self.elResultat);
    });
  }
  VueLocation.prototype.demonter = function () { this.detruit = true; };
  VueLocation.prototype.naviguer = function (ctx) {
    var p = (ctx && ctx.params) || {};
    if (p.stock && !p.vin) { this.nouveauVehicule(''); this.inVin.value = String(p.stock).toUpperCase(); if (p.km) this.inKm.value = p.km; if (p.prix) this.inPrix.value = p.prix; this.lireSaisies(); if (this.rep) this.trouverSaisie(); return; }
    if (p.vin && String(p.vin).toUpperCase() !== this.vinCourant) {
      this.nouveauVehicule(p.vin);
      this.inVin.value = String(p.vin).toUpperCase();
      if (p.km) this.inKm.value = p.km;
      if (p.prix) this.inPrix.value = p.prix;
      this.lireSaisies();
      if (this.rep) this.lireVin(false);
    }
  };
  VueLocation.prototype.prog = function () { return this.rep && this.rep.programme; };
  VueLocation.prototype.dessinerSegments = function () {
    var self = this;
    A.vider(this.segCpo);
    [[true, 'Certifié (CPO)'], [false, 'Non certifié']].forEach(function (c) {
      var actif = self.o.cpo === c[0];
      self.segCpo.appendChild(h('button' + (actif ? '.actif' : ''), { type: 'button', role: 'radio', 'aria-checked': actif ? 'true' : 'false', text: c[1], onclick: function () {
        self.o.cpo = c[0]; try { A.memo.ecrire('locbmw_cpo', c[0] ? '1' : '0'); } catch (e) {} self.dessinerSegments(); self.dessinerPs(); self.rendreResultat();
      } }));
    });
    A.vider(this.segKm);
    var autre = [18000, 24000].indexOf(this.o.kmAn) < 0;
    [[18000, '18 000'], [24000, '24 000'], ['autre', 'Plus élevé']].forEach(function (c) {
      var actif = c[0] === 'autre' ? autre : self.o.kmAn === c[0];
      self.segKm.appendChild(h('button' + (actif ? '.actif' : ''), { type: 'button', role: 'radio', 'aria-checked': actif ? 'true' : 'false', text: c[1], onclick: function () {
        if (c[0] === 'autre') {
          var n = nombre(self.inKmAutre.value);
          self.o.kmAn = (n && n >= 24001 && n <= 30000) ? Math.round(n) : 30000;
          if (!n || n < 24001 || n > 30000) self.inKmAutre.value = '30 000';
          self.inKmAutre.hidden = false; setTimeout(function () { self.inKmAutre.focus(); self.inKmAutre.select(); }, 0);
        } else { self.o.kmAn = c[0]; self.inKmAutre.hidden = true; }
        try { A.memo.ecrire('locbmw_kman', self.o.kmAn); } catch (e) {}
        self.dessinerSegments(); self.rendreResultat();
      } }));
    });
    this.inKmAutre.hidden = !autre;
    if (autre && !this.inKmAutre.value) this.inKmAutre.value = A.fmtNombre(this.o.kmAn);
  };
  /* 51-26 Protect & Save : le choix paraît pour un certifié quand le programme le prévoit. */
  VueLocation.prototype.dessinerPs = function () {
    if (!this.elPs) return;
    var prog = this.prog(), ps = prog && prog.protectSave;
    var voir = !!(ps && (!ps.cpoSeulement || this.o.cpo));
    this.elPs.hidden = !voir; if (!voir) return;
    var cle = (ps.no || '') + '|' + ps.options.map(function (x) { return x.id; }).join(',');
    if (this.selPs.dataset.cle !== cle) {
      A.vider(this.selPs);
      var self = this;
      ps.options.forEach(function (x) { self.selPs.appendChild(h('option', { value: x.id, text: x.taux ? '− ' + pct(x.taux) + ' sur le taux' : 'Aucun ensemble (taux du programme)' })); });
      this.selPs.dataset.cle = cle;
    }
    if (!ps.options.some(function (x) { return x.id === (this.o.ps || ''); }, this)) this.o.ps = '';
    this.selPs.value = this.o.ps || '';
    var opt = reductionPs(prog, this.o), ajdx = (this.rep && this.rep.aujourdhui) || ajd(), avant = ps.du && ajdx < ps.du;
    A.vider(this.elPsAide);
    if (avant) this.elPsAide.appendChild(h('div', { style: { color: 'var(--ambre)', fontWeight: '600' }, text: 'Pour les transactions soumises à compter du ' + dateFr(ps.du) + ' : avant cette date, laissez « Aucun ensemble ».' }));
    this.elPsAide.appendChild(h('div', { text: opt ? opt.libelle + '. Taux jamais sous ' + pct(ps.plancher) + '.' : 'Réduction du taux si le client achète les produits de BMW FS. Certifié seulement.' }));
    if (opt) this.elPsAide.appendChild(h('ul.lbm-cond', ps.conditions.map(function (c) { return h('li', { text: c }); })));
  };
  VueLocation.prototype.lireSaisies = function () {
    this.o.km = this.inKm.value; this.o.prix = this.inPrix.value; this.o.frais = this.inFrais.value; this.o.comptant = this.inComptant.value;
    if ([18000, 24000].indexOf(this.o.kmAn) < 0) {
      var n = nombre(this.inKmAutre.value);
      this.kmAutreHors = !(n && n >= 24001 && n <= 30000);
      this.o.kmAn = this.kmAutreHors ? 30000 : Math.round(n);
      try { A.memo.ecrire('locbmw_kman', this.o.kmAn); } catch (e) {}
    } else this.kmAutreHors = false;
  };
  VueLocation.prototype.rendreProgramme = function () {
    var prog = this.prog(); if (!prog) return;
    var b = prog.bulletin || {}, v = validite(prog, this.rep.aujourdhui || ajd());
    this.validite = v;
    this.elSous.textContent = (prog.nom || 'Location BMW d\'occasion') + ' — bulletin ' + (b.no || '') + ' et grille des résiduels de BMW FS.';
    A.vider(this.elAvisProg);
    if (!v.ok) this.elAvisProg.appendChild(h('div.lbm-avis.rouge', { text: v.texte }));
    else if (v.etat === 'apresBulletin') this.elAvisProg.appendChild(h('div.lbm-avis.ambre', { text: v.texte }));
  };
  VueLocation.prototype.effacer = function () {
    this.inVin.value = ''; this.inKm.value = ''; this.inPrix.value = ''; this.inComptant.value = '';
    this.vinCourant = ''; this.invChoisi = null; this.fsChoisi = null; this.fsVeh = null; this.fsAncien = null; this.fsMarche = null; this.fsOcc = null; this.vehPret = ''; this.cacherSugg(); this.dec = null; this.trouve = null; this.ligne = null; this.manuel = false; this.forcerManuel = false; this.choixManuel = false; this.caseIx.checked = false; this.o.ixNbv = false;
    this.lireSaisies(); A.vider(this.elVeh); this.elKmAide.textContent = 'Le km au compteur aujourd\'hui.'; this.rendreResultat();
    try { this.inVin.focus(); } catch (e) {}
  };

  /* -- Chercher par # stock ou NIV dans nos registres -- */
  VueLocation.prototype.cacherSugg = function () { A.vider(this.elSugg); this.elSugg.hidden = true; this.entreeQ = ''; };
  VueLocation.prototype.ligneSugg = function (v) {
    var self = this, vin = String(v.vin || '').toUpperCase();
    if (v._bmwfs) {
      var ff = v._bmwfs;
      return h('button.avec-photo', { type: 'button', role: 'option', title: vin, onclick: function () { self.choisirFs(ff); } }, [
        self.mini(vin, ff, serieDe(v.modele), anneeDe(v.modele), v.modele),
        h('span.lbm-txt', [
          h('span.st.fs', { text: 'BMW FS' }),
          h('span.mod', { text: v.modele || '—' }),
          h('span.vin', { text: '…' + vin.slice(-8) }),
          puceEvol(evolPrix(ff)),
          h('span.etat', { text: [kmTxt(ff.km), ff.prix ? argent(ff.prix) : '', [ff.ville, ff.province].filter(Boolean).join(', '), v._finie ? 'vente terminée, à rafraîchir' : ''].filter(Boolean).join(' · ') })
        ])
      ]);
    }
    var st = A.statut ? A.statut(v.statut, v._feuille) : { libelle: v.statut || '' };
    return h('button.avec-photo', { type: 'button', role: 'option', title: vin, onclick: function () { self.choisirInv(v); } }, [
      self.mini(vin, null, serieDe(v.modele), anneeDe(v.modele), v.modele),
      h('span.lbm-txt', [
        h('span.st', { text: v.stock ? '# ' + v.stock : 'sans # stock' }),
        h('span.mod', { text: v.modele || '—' }),
        h('span.vin', { text: '…' + vin.slice(-8) }),
        h('span.etat', { text: [st.libelle, A.inventaire && A.inventaire.nomFeuille ? A.inventaire.nomFeuille(v._feuille) : v._feuille, v.compagnie].filter(Boolean).join(' · ') })
      ])
    ]);
  };
  /** Montre les véhicules qui répondent (dès 3 caractères). entree = l'employé a fait Entrée ou « Trouver ». */
  VueLocation.prototype.suggerer = function (entree) {
    var self = this, q = this.inVin.value.trim();
    if (q.length < 3 || q.length >= 17) { this.cacherSugg(); return; }
    if (!this.invListe || !this.fs) { Promise.all([this.invPret, this.fsPret]).then(function () { if (!self.detruit && self.inVin.value.trim() === q) self.suggerer(entree); }); return; }
    var l = chercherInventaire(this.listeRech(), q, 8);
    if (entree && l.length === 1) { this.choisirInv(l[0]); return; }
    if (entree && l.length && cleRech(l[0].stock) === cleRech(q) && !(l[1] && cleRech(l[1].stock) === cleRech(q))) { this.choisirInv(l[0]); return; }
    if (entree) this.entreeQ = q;
    else if (this.entreeQ === q) return;   /* la liste (ou « aucun véhicule ») d'un Entrée reste : la frappe en attente ne l'efface pas */
    A.vider(this.elSugg);
    if (!l.length) { if (entree) this.elSugg.appendChild(h('div.rien', { text: 'Aucun véhicule de nos registres ni de BMW FS avec « ' + q + ' ». Tapez le NIV complet (17 caractères).' })); else { this.cacherSugg(); return; } }
    l.forEach(function (v) { self.elSugg.appendChild(self.ligneSugg(v)); });
    this.elSugg.hidden = false;
  };
  /* Nos registres encore à vendre (pas partis, pas vendus au Livre des ventes), puis les véhicules encore à vendre sur BMW FS
     (une même BMW chez nous passe en premier). 15 nov. : seulement ce qui est disponible à vendre. */
  VueLocation.prototype.listeRech = function () {
    var vd = this.vendus;
    var l = (this.invListe || []).filter(function (v) { return STATUTS_PARTIS.indexOf(v.statut) < 0 && !(vd && venteDe(vd, v)); });
    ((this.fs && this.fs.liste) || []).forEach(function (x) { l.push(fsCommeInv(x)); });
    return l;
  };
  /* Le Livre des ventes, version légère (NIV, # stock, dates) : une lecture par page, partagée. Pas pour un compte qui ne voit
     pas les ventes (ni le rôle « Location BMW seulement »). */
  var VENTES_LEGER = null;
  VueLocation.prototype.chargerVendus = function () {
    var self = this;
    if (seul() || (A.voitOnglet && !A.voitOnglet('vente', 'ventes'))) { this.vendus = indexVentes([]); this.vendusSans = true; return Promise.resolve(this.vendus); }
    if (!VENTES_LEGER) VENTES_LEGER = A.get({ ventes: 1, mois: 'tout', leger: 1 }, { gz: true, secours: false, discret: true, delai: 90000 }).then(function (d) {
      if (!d || !Array.isArray(d.ventes)) throw new Error('ventes illisibles');
      return d.ventes;
    }).catch(function () { VENTES_LEGER = null; return null; });
    return VENTES_LEGER.then(function (l) {
      if (l === null) { self.vendus = indexVentes([]); self.vendusErreur = true; return self.vendus; }
      self.vendus = indexVentes(l);
      if (!self.detruit && self.inv && self.vehPret === self.vinCourant) self.rendreVehicule();
      return self.vendus;
    });
  };
  VueLocation.prototype.trouverSaisie = function () {
    var v = this.inVin.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    this.inVin.value = v;
    if (v.length === 17) { this.cacherSugg(); this.lireVin(true); return; }
    if (v.length < 3) { A.toast('Tapez le NIV, les 6 derniers du NIV ou le # stock.', 'attention'); return; }
    this.suggerer(true);
  };
  /* -- « Nos BMW » et « BMW FS » : une liste à parcourir et filtrer ; un clic met le véhicule dans le calculateur --
     mode 'stock' = les BMW de nos registres (Detail, Canada, É.-U.) ; mode 'fs' = les véhicules à vendre sur la place de
     marché de BMW Financial Services (Manheim › Disponible, lus par le favori « Automax ← Manheim »). */
  VueLocation.prototype.ouvrirStock = function () { this.ouvrirListe('stock'); };
  VueLocation.prototype.ouvrirFs = function () { this.ouvrirListe('fs'); };
  VueLocation.prototype.ouvrirListe = function (mode) {
    var self = this, fs = mode === 'fs', montants = !!(this.rep && this.rep.montants);
    this.cacherSugg();
    var f = { q: '', feuille: '', serie: '', seulsProgramme: true };
    var inQ = h('input.saisie', { type: 'search', placeholder: fs ? 'Modèle, série, année, ville ou 6 derniers du NIV' : 'Modèle, série, année, # stock ou 6 derniers du NIV', autocomplete: 'off', spellcheck: 'false', 'aria-label': fs ? 'Chercher dans les véhicules de BMW FS' : 'Chercher dans nos BMW' });
    var elFeuilles = h('div.lbm-stock-pastilles', { role: 'group', 'aria-label': 'Registre', hidden: fs });
    var elSeries = h('div.lbm-stock-pastilles', { role: 'group', 'aria-label': 'Série' });
    var caseProg = h('input', { type: 'checkbox', checked: true });
    var elCompte = h('span.lbm-stock-compte');
    var elInfo = h('div', { hidden: !fs });
    var elListe = h('div.lbm-stock-liste', { role: 'listbox', 'aria-label': fs ? 'Véhicules à vendre sur BMW FS' : 'Nos BMW en stock' });
    var corps = h('div', [
      elInfo,
      h('div.lbm-stock-outils', [inQ, elFeuilles, elSeries, h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' } }, [h('label.lbm-stock-case', [caseProg, h('span', { text: 'Seulement les années et séries du programme' })]), elCompte])]),
      elListe
    ]);
    var m = A.modale({ titre: fs ? 'À vendre sur BMW FS' : 'Nos BMW en stock', corps: corps, large: true, classe: 'lbm-stock', proteger: false, boutons: [{ texte: 'Fermer' }] });
    elListe.appendChild(A.chargeur(fs ? 'Lecture des véhicules de BMW FS' : 'Lecture de nos registres', { compact: true }));
    var tous = null;
    var nomF = function (fe) { return A.inventaire && A.inventaire.nomFeuille ? A.inventaire.nomFeuille(fe) : fe; };
    var champs = function (x) {
      if (fs) return [texteFs(x.f), x.vin, x.f.ville, x.f.province, x.f.couleur, x.serie ? nomSerie(x.serie) : '', x.annee];
      return [x.v.modele, x.v.stock, x.vin, x.v.compagnie, nomF(x.v._feuille), x.serie ? nomSerie(x.serie) : '', x.annee];
    };
    var garde = function (x, sauf) {
      if (!fs && sauf !== 'feuille' && f.feuille && x.v._feuille !== f.feuille) return false;
      if (sauf !== 'serie' && f.serie && (x.serie || '?') !== f.serie) return false;
      if (sauf !== 'prog' && f.seulsProgramme && !x.adm.ok) return false;
      if (f.q && !(A.correspond ? A.correspond(champs(x), f.q) : champs(x).join(' ').toUpperCase().indexOf(f.q.toUpperCase()) >= 0)) return false;
      return true;
    };
    var pastilles = function (el, cle, choix) {
      A.vider(el);
      choix.forEach(function (c) {
        var n = tous.filter(function (x) { return garde(x, cle) && (!c.val || (cle === 'feuille' ? x.v._feuille : (x.serie || '?')) === c.val); }).length;
        if (c.val && !n && f[cle] !== c.val) return;
        el.appendChild(h('button' + (f[cle] === c.val ? '.actif' : ''), { type: 'button', 'aria-pressed': f[cle] === c.val ? 'true' : 'false', onclick: function () { f[cle] = c.val; dessiner(); } }, [document.createTextNode(c.lib), h('span.n', { text: String(n) })]));
      });
    };
    var ligne = function (x) {
      if (fs) {
        var ff = x.f, puces = [];
        if (!x.adm.ok) puces.push(h('span.hors-puce', { text: 'Hors programme · ' + x.adm.raison }));
        var ev = evolPrix(ff), pe = puceEvol(ev);
        if (pe) puces.push(pe);
        if (x.finie) puces.push(h('span.hors-puce', { title: 'La vente lue s\'est terminée : prix et disponibilité à rafraîchir avec le favori « Automax ← Manheim »', text: 'Vente terminée' + (ff.finVente ? ' le ' + jourCourt(ff.finVente) : '') + ' · à rafraîchir' }));
        var cf = null;
        if (montants && self.opp) { var c0 = coutFs(ff, self.opp.parVin[x.vin], self.opp.params); if (c0.total !== null) cf = h('span.cout', { title: 'Prix demandé + frais d\'encan + transport jusqu\'à Sherbrooke (estimés)', text: 'coûtant ≈ ' + argent(c0.total) + (c0.complet ? '' : ' sans transport') }); }
        return h('button.avec-photo' + (x.adm.ok ? '' : '.hors'), { type: 'button', role: 'option', title: x.vin, onclick: function () { m.fermer(); self.choisirFs(ff); } }, [
          self.mini(x.vin, ff, x.serie, x.annee, texteFs(ff)),
          h('span.lbm-txt', [
            h('span.st.fs', { text: ff.prix ? argent(ff.prix) : 'BMW FS' }),
            h('span.mod', { text: texteFs(ff) || '—' }),
            h('span.vin', { text: '…' + x.vin.slice(-8) })
          ].concat(puces, [cf,
            h('span.etat', { text: [kmTxt(ff.km), typeof ff.cote === 'number' ? 'CR ' + String(ff.cote.toFixed(1)).replace('.', ',') : '', [ff.ville, ff.province].filter(Boolean).join(', '), ev.jours !== null ? 'vu en vente depuis ' + ev.jours + ' j' : ''].filter(Boolean).join(' · ') })
          ]))
        ]);
      }
      var v = x.v, st = A.statut ? A.statut(v.statut, v._feuille) : { libelle: v.statut || '' };
      var jours = A.joursDepuis && v.dateAjout ? A.joursDepuis(v.dateAjout) : null;
      var cr = montants ? coutRegistre(v) : null;
      return h('button.avec-photo' + (x.adm.ok ? '' : '.hors'), { type: 'button', role: 'option', title: x.vin, onclick: function () { m.fermer(); self.choisirInv(v); } }, [
        self.mini(x.vin, null, x.serie, x.annee, v.modele),
        h('span.lbm-txt', [
          h('span.st', { text: v.stock ? '# ' + v.stock : 'sans # stock' }),
          h('span.mod', { text: v.modele || '—' }),
          h('span.vin', { text: '…' + x.vin.slice(-8) }),
          x.adm.ok ? null : h('span.hors-puce', { text: 'Hors programme · ' + x.adm.raison }),
          cr !== null ? h('span.cout', { title: 'Coût au registre', text: 'coût ' + argent(cr) }) : null,
          h('span.etat', { text: [st.libelle, nomF(v._feuille), v.compagnie, (jours !== null && !isNaN(jours)) ? jours + ' j' : ''].filter(Boolean).join(' · ') })
        ])
      ]);
    };
    var dessiner = function () {
      if (!tous) return;
      if (!fs) pastilles(elFeuilles, 'feuille', [{ val: '', lib: 'Tous les registres' }].concat(['DETAIL', 'CAN', 'US'].map(function (fe) { return { val: fe, lib: nomF(fe) }; })));
      var vues = {}; tous.forEach(function (x) { vues[x.serie || '?'] = 1; });
      var series = [{ val: '', lib: 'Toutes les séries' }].concat(Object.keys(vues).sort(function (a, b) { return (a === '?') - (b === '?') || nomSerie(a).localeCompare(nomSerie(b), 'fr', { numeric: true }); }).map(function (s) { return { val: s, lib: s === '?' ? 'Autre' : nomSerie(s) }; }));
      pastilles(elSeries, 'serie', series);
      var l = tous.filter(function (x) { return garde(x); });
      var hors = tous.filter(function (x) { return garde(x, 'prog') && !x.adm.ok; }).length;
      elCompte.textContent = l.length + (fs ? ' véhicule' + (l.length > 1 ? 's' : '') : ' BMW') + (f.seulsProgramme && hors ? ' · ' + hors + ' hors programme caché' + (fs ? '' : 'e') + (hors > 1 ? 's' : '') : '');
      A.vider(elListe);
      if (!l.length) { elListe.appendChild(h('div.rien', { text: tous.length ? (fs ? 'Aucun véhicule ne répond à ces filtres.' : 'Aucune BMW ne répond à ces filtres.') : (fs ? 'Aucun véhicule de BMW FS : cliquez le favori « Automax ← Manheim » dans Manheim › Disponible (Outils › Opportunités d\'achat › Sources).' : 'Aucune BMW en stock dans nos registres.') })); return; }
      l.forEach(function (x) { elListe.appendChild(ligne(x)); });
    };
    inQ.addEventListener('input', A.debounce(function () { f.q = inQ.value.trim(); dessiner(); }, 150));
    inQ.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var b = elListe.querySelector('button'); if (b && elListe.querySelectorAll('button').length === 1) { e.preventDefault(); b.click(); } } else if (e.key === 'ArrowDown') { var p = elListe.querySelector('button'); if (p) { e.preventDefault(); p.focus(); } } });
    elListe.addEventListener('keydown', function (e) {
      var l = [].slice.call(elListe.querySelectorAll('button')), i = l.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && i < l.length - 1) { e.preventDefault(); l[i + 1].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (i > 0) l[i - 1].focus(); else inQ.focus(); }
    });
    caseProg.addEventListener('change', function () { f.seulsProgramme = caseProg.checked; dessiner(); });
    /* Les photos (D2C) et, pour qui voit les coûts, le coûtant estimé (Opportunités d'achat) arrivent après : la liste se refait
       une fois, sans perdre la recherche. */
    var redessiner = function () { if (tous && document.body.contains(elListe)) { var foc = document.activeElement === inQ; dessiner(); if (foc) inQ.focus(); } };
    this.photosPret.then(redessiner);
    if (fs && montants) this.chargerOpp().then(redessiner);
    var prog = this.prog();
    if (fs) {
      this.fsPret.then(function () {
        var lu = self.fs && self.fs.lu, age = lu ? (Date.now() - Date.parse(lu)) / 86400000 : null;
        A.vider(elInfo);
        if (self.fsErreur) elInfo.appendChild(h('div.lbm-avis.rouge', { style: { marginTop: 0, marginBottom: '10px' }, text: 'Lecture des fiches Manheim impossible : ' + self.fsErreur }));
        else if (!lu) elInfo.appendChild(h('div.lbm-avis.ambre', { style: { marginTop: 0, marginBottom: '10px' }, text: 'Les véhicules de BMW FS n\'ont pas encore été lus : dans Manheim (marketplace.manheim.ca › Disponible), cliquez le favori « Automax ← Manheim ».' }));
        else elInfo.appendChild(h('div.lbm-avis.' + (age > 3 ? 'ambre' : 'bleu'), { style: { marginTop: 0, marginBottom: '10px' }, text: 'Lus sur BMW FS (Manheim › Disponible) le ' + quandFr(lu) + ' par le favori « Automax ← Manheim »' + (age > 3 ? ' : il y a ' + Math.floor(age) + ' jours — recliquez le favori dans Manheim pour la liste du jour.' : '.') + ' Le prix est le prix demandé par BMW FS (ce que la concession paierait), pas un prix de vente.' }));
        /* 18 nov. : une vente terminée depuis la lecture ne retire plus l'unité — elle reste, à rafraîchir. */
        var nRaf = (self.fs && self.fs.aRafraichir) || 0, nListe = ((self.fs && self.fs.liste) || []).length;
        if (lu && nRaf) elInfo.appendChild(h('div.lbm-avis.ambre', { style: { marginTop: 0, marginBottom: '10px' }, text: (nRaf === nListe ? 'La vente de ces ' + nRaf + ' véhicules' : 'La vente de ' + nRaf + ' véhicule' + (nRaf > 1 ? 's' : '')) + ' s\'est terminée depuis la lecture : ' + (nRaf > 1 ? 'ils restent' : 'il reste') + ' ici, au dernier prix lu. Recliquez le favori « Automax ← Manheim » dans Manheim (Disponible) pour rafraîchir les prix et retirer ce qui est vendu.' }));
        /* 15 nov. : seulement ce qui est encore à vendre ; les autres sont comptés, pas proposés. */
        var hs = (self.fs && self.fs.hors) || {}, nHors = (hs.plusVu || 0) + (hs.achete || 0) + (hs.venteFinie || 0);
        if (lu && nHors) elInfo.appendChild(h('div.lbm-veh-sous', { style: { margin: '-4px 0 10px' }, text: nHors + ' véhicule' + (nHors > 1 ? 's' : '') + ' de BMW FS ' + (nHors > 1 ? 'ne sont' : 'n\'est') + ' plus à vendre et n\'' + (nHors > 1 ? 'apparaissent' : 'apparaît') + ' plus ici : ' + [hs.plusVu ? hs.plusVu + ' plus vu' + (hs.plusVu > 1 ? 's' : '') + ' au dernier passage complet du favori (vendu' + (hs.plusVu > 1 ? 's' : '') + ' ou retiré' + (hs.plusVu > 1 ? 's' : '') + ')' : '', hs.achete ? hs.achete + ' acheté' + (hs.achete > 1 ? 's' : '') + ' par nous' : '', hs.venteFinie ? hs.venteFinie + ' vente' + (hs.venteFinie > 1 ? 's' : '') + ' terminée' + (hs.venteFinie > 1 ? 's' : '') + ' et pas revue' + (hs.venteFinie > 1 ? 's' : '') + ' depuis' : ''].filter(Boolean).join(', ') + '.' }));
        tous = ((self.fs && self.fs.liste) || []).map(function (x) { x.adm = admissibleFs(prog, x); return x; });
        tous.sort(function (a, b) { return (b.adm.ok - a.adm.ok) || (b.bmw - a.bmw) || texteFs(a.f).replace(/^\d+ /, '').localeCompare(texteFs(b.f).replace(/^\d+ /, ''), 'fr', { numeric: true }) || ((b.annee || 0) - (a.annee || 0)); });
        if (!tous.some(function (x) { return x.adm.ok; })) { f.seulsProgramme = false; caseProg.checked = false; }
        dessiner();
      });
      return;
    }
    /* 15 nov. : seulement nos BMW encore à vendre — pas parties, pas vendues au Livre des ventes (la vérification arrive après). */
    var construireStock = function () {
      var sans = bmwEnStock(self.invListe), avec = bmwEnStock(self.invListe, self.vendus), nV = sans.length - avec.length;
      tous = avec.map(function (x) { x.adm = admissible(prog, x); return x; });
      tous.sort(function (a, b) { return (b.adm.ok - a.adm.ok) || (RANG_FEUILLE[a.v._feuille] - RANG_FEUILLE[b.v._feuille]) || String(a.v.modele || '').localeCompare(String(b.v.modele || ''), 'fr', { numeric: true }) || ((b.annee || 0) - (a.annee || 0)); });
      if (!tous.some(function (x) { return x.adm.ok; })) { f.seulsProgramme = false; caseProg.checked = false; }
      A.vider(elInfo);
      if (!self.vendus) elInfo.appendChild(h('div.lbm-veh-sous', { style: { marginBottom: '10px' }, text: 'Vérification des ventes du Livre des ventes…' }));
      else if (nV) elInfo.appendChild(h('div.lbm-veh-sous', { style: { marginBottom: '10px' }, text: nV + ' BMW vendue' + (nV > 1 ? 's' : '') + ' au Livre des ventes (pas encore livrée' + (nV > 1 ? 's' : '') + ') ne ' + (nV > 1 ? 'sont' : 'est') + ' plus proposée' + (nV > 1 ? 's' : '') + '.' }));
      elInfo.hidden = !elInfo.firstChild;
      dessiner();
    };
    this.invPret.then(function () {
      construireStock();
      if (!self.vendus) self.vendusPret.then(function () { if (document.body.contains(elListe)) { var foc = document.activeElement === inQ; construireStock(); if (foc) inQ.focus(); } });
    });
  };
  VueLocation.prototype.choisirInv = function (v) {
    if (v && v._bmwfs) { this.choisirFs(v._bmwfs); return; }
    this.cacherSugg();
    this.nouveauVehicule(v.vin);
    this.inVin.value = String(v.vin || '').toUpperCase();
    this.invChoisi = v; this.fsChoisi = null;
    this.vinCourant = '';
    this.lireVin(false);
  };
  /* Un véhicule de BMW FS : son NIV et son km (lu sur BMW FS) ; le prix de vente reste à entrer. */
  VueLocation.prototype.choisirFs = function (ff) {
    this.cacherSugg();
    this.nouveauVehicule(ff.vin);
    this.inVin.value = String(ff.vin || '').toUpperCase();
    this.fsChoisi = ff; this.invChoisi = null;
    if (!this.inKm.value.trim() && typeof ff.km === 'number' && ff.km > 0) { this.inKm.value = A.fmtNombre(Math.round(ff.km)); this.elKmAide.textContent = 'Km lu sur BMW FS (Manheim) — vérifiez le compteur.'; }
    this.vinCourant = '';
    this.lireVin(false);
  };
  /* 13 nov. : « Préparer l'offre » (fenêtre Offres du site) — un véhicule de nos BMW sur le site, avec le km et le prix du site ;
     l'aperçu de l'offre s'ouvre tout seul quand tout est calculé (blocOffre). */
  VueLocation.prototype.preparerOffre = function (c) {
    this.cacherSugg();
    this.vinCourant = '';
    this.nouveauVehicule(c.vin);
    this.inVin.value = String(c.vin || '').toUpperCase();
    if (c.km > 0) { this.inKm.value = A.fmtNombre(Math.round(c.km)); this.elKmAide.textContent = 'Km affiché sur bmwsherbrooke.com — vérifiez le compteur.'; }
    if (c.prix > 0) { this.inPrix.value = A.fmtNombre(Math.round(c.prix)); this.prixSource = 'prix affiché sur bmwsherbrooke.com'; }
    var inv = A.inventaire && A.inventaire.parVin ? A.inventaire.parVin(c.vin) : null;
    this.invChoisi = (inv && String(inv.vin || '').toUpperCase() === String(c.vin).toUpperCase()) ? inv : { vin: c.vin, stock: c.stock, compagnie: 'BMW', statut: c.statut, _feuille: c.feuille, modele: c.nom };
    this.fsChoisi = null;
    this.offreAuto = String(c.vin || '').toUpperCase();
    this.lireSaisies();
    this.lireVin(false);
    try { this.el.scrollIntoView({ block: 'start' }); } catch (e) {}
  };
  /* Un autre véhicule que celui à l'écran : le km et le prix de l'ancien ne le suivent pas. */
  VueLocation.prototype.nouveauVehicule = function (vin) {
    if (String(vin || '').toUpperCase() === this.vinCourant) return;
    this.inKm.value = ''; this.inPrix.value = ''; this.prixSource = '';
    this.neufVin = ''; if (this.inPrixNeuf) this.inPrixNeuf.value = '';
    this.elKmAide.textContent = 'Le km au compteur aujourd\'hui.';
    this.lireSaisies();
  };

  /* -- Le NIV : décoder, retrouver la version, compléter le km et le prix si le véhicule est à notre inventaire -- */
  VueLocation.prototype.lireVin = function (manuel) {
    var self = this, vin = this.inVin.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    this.inVin.value = vin;
    if (!this.rep) return;
    if (vin.length !== 17) { if (manuel) A.toast('Le NIV a 17 caractères.', 'attention'); return; }
    this.vinCourant = vin; this.dec = null; this.trouve = null; this.ligne = null; this.manuel = false; this.forcerManuel = false; this.choixManuel = false;
    A.vider(this.elVeh);
    this.elVeh.appendChild(A.chargeur('Décodage du NIV', { compact: true }));
    var cleOk = A.niv ? A.niv.cleValide(vin) : true;
    var inv = (this.invChoisi && String(this.invChoisi.vin || '').toUpperCase() === vin) ? this.invChoisi : (A.inventaire && A.inventaire.parVin ? A.inventaire.parVin(vin) : null);
    var fiche = A.ficheDe ? A.ficheDe(vin).catch(function () { return null; }) : Promise.resolve(null);
    var fsVeh = (this.fsChoisi && String(this.fsChoisi.vin || '').toUpperCase() === vin) ? this.fsChoisi : null;
    this.fsVeh = null; this.fsAncien = null; this.fsMarche = null; this.fsOcc = null; this.vehPret = '';
    Promise.all([decoder(vin), fiche, this.fsPret.catch(function () { return null; })]).then(function (res) {
      if (self.detruit || self.vinCourant !== vin) return;
      var dec = res[0], f = res[1] || {};
      /* À vendre sur BMW FS ? (choisi dans la liste, ou un NIV tapé qui y est) */
      if (!fsVeh && self.fs) self.fs.liste.forEach(function (x) { if (x.vin === vin) fsVeh = x.f; });
      /* 15 nov. : plus à vendre sur BMW FS — on le dit, sans prix ni coûtant. */
      if (fsVeh && self.fs && !self.fs.liste.some(function (x) { return x.vin === vin; }) && (self.fs.tous || []).some(function (x) { return x.vin === vin; })) fsVeh = null;
      self.fsAncien = null;
      if (!fsVeh && self.fs) (self.fs.tous || []).forEach(function (x) { if (x.vin === vin && !x.actuel) self.fsAncien = x; });
      self.fsVeh = fsVeh;
      if (fsVeh) {
        if (!self.inKm.value.trim() && typeof fsVeh.km === 'number' && fsVeh.km > 0) { self.inKm.value = A.fmtNombre(Math.round(fsVeh.km)); self.elKmAide.textContent = 'Km lu sur BMW FS (Manheim) — vérifiez le compteur.'; }
        /* Le décodeur muet : l'année, le modèle et la version de la fiche BMW FS. */
        if (!dec && fsVeh.marque) dec = { annee: fsVeh.annee, marque: fsVeh.marque, modele: fsVeh.modele, version: fsVeh.version, source: 'BMW FS (Manheim)' };
        self.chargerMarcheFs(vin);
      }
      self.dec = dec; self.cleOk = cleOk; self.inv = inv;
      /* Le km de la fiche d'achat, et le prix affiché (D2C) quand on l'a déjà en mémoire. */
      var kmFiche = A.kmValide ? A.kmValide(f['f-km']) : null;
      if (!self.inKm.value.trim() && kmFiche) { self.inKm.value = A.fmtNombre(kmFiche); self.elKmAide.textContent = 'Km de la fiche d\'achat — vérifiez le compteur.'; }
      /* 13 nov. : le km et le prix affichés sur bmwsherbrooke.com (ceux que l'offre du site doit reprendre). */
      var cnd = ((self.offres && self.offres.candidats) || []).filter(function (x) { return x.vin === vin; })[0];
      if (cnd && !self.inKm.value.trim() && cnd.km > 0) { self.inKm.value = A.fmtNombre(Math.round(cnd.km)); self.elKmAide.textContent = 'Km affiché sur bmwsherbrooke.com — vérifiez le compteur.'; }
      if (cnd && !self.inPrix.value.trim() && cnd.prix > 0) { self.inPrix.value = A.fmtNombre(Math.round(cnd.prix)); self.prixSource = 'prix affiché sur bmwsherbrooke.com'; }
      if (!self.inPrix.value.trim()) {
        var m = A.occMarche && A.occMarche.enCache && A.occMarche.enCache(), mv = m && (m.vehicules || []).filter(function (x) { return String(x.vin || '').toUpperCase() === vin; })[0];
        if (mv && mv.notre && mv.notre.prix) { self.inPrix.value = A.fmtNombre(mv.notre.prix); self.prixSource = 'prix affiché sur le site de la concession'; }
      }
      self.lireSaisies();
      /* La version écrite par BMW FS (« iX xDrive40 », « X5 xDrive40i ») aide à trouver la bonne ligne de la grille. */
      var decT = (dec && fsVeh && fsVeh.version && dec.source !== 'BMW FS (Manheim)') ? Object.assign({}, dec, { version: [dec.version, fsVeh.version].filter(Boolean).join(' ') }) : dec;
      self.trouve = decT ? trouver(self.prog(), decT) : null;
      self.ligne = self.trouve && self.trouve.choix;
      self.vehPret = vin;
      self.rendreVehicule(); self.rendreResultat();
    });
  };
  /* Les Opportunités d'achat (Outils) : le calcul de BMW Sherbrooke pour chaque annonce (transport, frais, marché au détail).
     Seulement pour qui voit la page (le serveur refuse les autres) ; une seule lecture par page. */
  VueLocation.prototype.chargerOpp = function () {
    var self = this;
    if (this.oppPret) return this.oppPret;
    if (!A.opportunites || !A.opportunites.charger || !(A.voitOnglet ? A.voitOnglet('outils', 'opportunites') : true)) { this.oppEtat = 'non'; this.oppPret = Promise.resolve(null); return this.oppPret; }
    this.oppEtat = 'lecture';
    this.oppPret = A.opportunites.charger().then(function (d) {
      if (!d || !Array.isArray(d.occasions)) { self.oppEtat = 'non'; return null; }
      self.oppEtat = 'ok';
      var par = {};
      d.occasions.forEach(function (o) { var v = String(o.vin || '').toUpperCase(); if (v.length === 17) par[v] = o; });
      self.opp = { parVin: par, params: d.params || null };
      return self.opp;
    }, function () { self.oppEtat = 'erreur'; return null; });
    return this.oppPret;
  };
  /* Le marché au détail estimé de ce véhicule (pour proposer un prix de vente) et son calcul de transport (coûtant estimé). */
  VueLocation.prototype.chargerMarcheFs = function (vin) {
    var self = this;
    this.chargerOpp().then(function (op) {
      if (self.detruit || self.vinCourant !== vin || !op) return;
      var o = op.parVin[vin] || null;
      self.fsOcc = o;
      var k = o && ((o.par && (o.par.BMW || o.par[o.dest])) || o.calc);
      if (k && typeof k.refAjuste === 'number' && k.refAjuste > 0) self.fsMarche = { ref: k.refAjuste, plafonne: !!k.plafonne, n: o.refN || null };
      if (self.vehPret === vin) { self.rendreVehicule(); self.rendreResultat(); }
    });
  };
  VueLocation.prototype.blocFs = function () {
    var self = this, ff = this.fsVeh, ev = evolPrix(ff), finMs = Date.parse(ff.finVente || '') || 0, finie = !!finMs && finMs < Date.now();   /* 18 nov. : vente terminée = à rafraîchir, pas retirée */
    var infos = [ff.prix ? 'prix demandé ' + argent(ff.prix) : '', typeof ff.cote === 'number' ? 'CR ' + String(ff.cote.toFixed(1)).replace('.', ',') : '', kmTxt(ff.km), [ff.ville, ff.province].filter(Boolean).join(', '), ff.luLe ? 'lu le ' + quandFr(ff.luLe, true) : ''].filter(Boolean).join(' · ');
    var actions = [];
    if (A.manheim && A.manheim.ouvrir) actions.push(h('button.btn.petit', { type: 'button', text: 'Photos et état', onclick: function () { A.manheim.ouvrir(ff.vin); } }));
    if (this.fsMarche) actions.push(h('button.btn.petit', { type: 'button', title: 'Prix médian du modèle-année au Canada, ajusté au km' + (this.fsMarche.plafonne ? ', plafonné au gros OpenLane + 15 %' : '') + ' (Outils › Opportunités d\'achat)', text: 'Marché au détail estimé ' + argent(this.fsMarche.ref) + ' — prendre ce prix', onclick: function () { self.inPrix.value = A.fmtNombre(Math.round(self.fsMarche.ref)); self.prixSource = 'marché au détail estimé'; self.lireSaisies(); self.rendreResultat(); } }));
    return h('div.lbm-fs', [
      h('div', [h('b', { text: 'À vendre sur BMW FS' }), document.createTextNode(' (Manheim) : ' + infos + '.')]),
      this.graphePrix(ff, ev),
      h('div.lbm-veh-sous', { text: 'Le prix demandé est ce que la concession paierait à BMW FS, pas le prix de vente : entrez le prix de vente plus bas.' + (finie ? ' La vente lue s\'est terminée le ' + jourCourt(ff.finVente) + ' : prix et disponibilité à rafraîchir (favori « Automax ← Manheim » dans Manheim).' : '') }),
      actions.length ? h('div.lbm-fs-actions', actions) : null
    ]);
  };
  /* 15 nov. (Maxime : « je vois où l'évolution du prix ? on devrait le voir clairement quand on choisit un véhicule ? petit
     graphique ? ») — le prix demandé dans le temps, en escalier, du premier prix vu à la dernière lecture du favori ; un point à
     chaque changement, info-bulle au survol (et au clavier) ; sous le graphique : premier prix vu, prix actuel, écart,
     changements, jours en vente ; l'historique en texte reste dessous (l'équivalent du graphique sans la souris). */
  function jourLocal(d) { var p2 = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function jourMs(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN; }
  /* Les points du graphique : { le, prix, x (0-100), y (0-100), quoi } — x selon la date, y selon le prix (haut = cher). */
  function pointsPrix(ev, luLe, aujourdhui) {
    if (!ev || ev.prix === null) return null;
    var pts = ev.histo.map(function (p) { return { le: p.le, prix: p.prix }; });
    if (!pts.length) pts = [{ le: ev.depuis || aujourdhui, prix: ev.prix }];
    if (pts[pts.length - 1].prix !== ev.prix) pts.push({ le: aujourdhui, prix: ev.prix });
    var luJ = luLe ? jourLocal(new Date(luLe)) : '';
    var fin = [pts[pts.length - 1].le, luJ].filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }).sort().pop();
    var t0 = jourMs(pts[0].le), t1 = Math.max(jourMs(fin), t0);
    var prix = pts.map(function (p) { return p.prix; }), lo = Math.min.apply(null, prix), hi = Math.max.apply(null, prix);
    var marge = hi > lo ? (hi - lo) * 0.3 : Math.max(hi * 0.02, 500), dMin = lo - marge, dMax = hi + marge;
    var xDe = function (le, i) { return t1 > t0 ? (jourMs(le) - t0) / (t1 - t0) * 100 : (i ? 100 : 0); };
    var yDe = function (v) { return (dMax - v) / (dMax - dMin) * 100; };
    var out = pts.map(function (p, i) {
      var avant = i ? pts[i - 1].prix : null;
      return { le: p.le, prix: p.prix, x: xDe(p.le, i), y: yDe(p.prix), ecart: avant === null ? null : p.prix - avant, quoi: i === 0 ? 'premier' : 'changement' };
    });
    var dernier = out[out.length - 1];
    /* Le dernier segment va jusqu'à la dernière lecture ; un point « actuel » au bout quand la lecture est après le dernier changement. */
    var bout = { le: fin, prix: ev.prix, x: 100, y: yDe(ev.prix), ecart: null, quoi: 'actuel' };
    if (fin !== dernier.le || out.length === 1) out.push(bout); else dernier.quoi = dernier.quoi === 'premier' ? 'premier' : 'actuelChange';
    return { pts: out, lo: lo, hi: hi, yLo: yDe(lo), yHi: yDe(hi), fin: fin, finAujourdhui: fin === aujourdhui, unSeul: ev.histo.length <= 1 };
  }
  VueLocation.prototype.graphePrix = function (ff, ev) {
    var g = pointsPrix(ev, ff && ff.luLe, jourLocal(new Date()));
    if (!g) return null;
    var tendance = ev.ecartTotal === null ? '' : (ev.ecartTotal < 0 ? 'baisse' : 'hausse');
    var nChang = Math.max(0, ev.histo.length - 1);
    var libFin = g.finAujourdhui ? 'aujourd\'hui' : jourCourt(g.fin) + ' (dernière lecture)';
    /* L'escalier : du premier point au bout, horizontal puis vertical à chaque changement. */
    var d = 'M ' + (g.pts[0].x * 10).toFixed(1) + ' ' + g.pts[0].y.toFixed(2);
    for (var i = 1; i < g.pts.length; i++) d += ' H ' + (g.pts[i].x * 10).toFixed(1) + ' V ' + g.pts[i].y.toFixed(2);
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'lbm-pg-svg');
    var ligneH = function (y, cls) { var l = document.createElementNS(NS, 'line'); l.setAttribute('x1', 0); l.setAttribute('x2', 1000); l.setAttribute('y1', y); l.setAttribute('y2', y); l.setAttribute('class', cls); svg.appendChild(l); };
    ligneH(g.yHi, 'grille'); if (g.hi !== g.lo) ligneH(g.yLo, 'grille');
    var chemin = document.createElementNS(NS, 'path'); chemin.setAttribute('d', d); chemin.setAttribute('class', 'trace'); svg.appendChild(chemin);
    var zone = h('div.lbm-pg-zone'), plot = h('div.lbm-pg-plot', [svg, zone]);
    var croix = h('div.lbm-pg-croix', { hidden: true }), bulle = h('div.lbm-pg-bulle', { hidden: true, role: 'status' });
    plot.appendChild(croix); plot.appendChild(bulle);
    var texteQuoi = function (p) {
      if (p.quoi === 'premier') return jourCourt(p.le) + ' · premier prix vu';
      if (p.quoi === 'actuel') return libFin + ' · prix actuel';
      var e = p.ecart || 0, t = jourCourt(p.le) + ' · ' + (e < 0 ? 'baisse de ' : 'hausse de ') + A.fmtArgent(Math.abs(e));
      return p.quoi === 'actuelChange' ? t + ' (prix actuel)' : t;
    };
    var montrer = function (p) {
      croix.style.left = p.x + '%'; croix.hidden = false;
      A.vider(bulle);
      bulle.appendChild(h('b', { text: A.fmtArgent(p.prix) }));
      bulle.appendChild(h('span', { text: texteQuoi(p) }));
      bulle.hidden = false;
      bulle.style.top = Math.max(0, p.y - 6) + '%';
      bulle.classList.toggle('a-gauche', p.x > 60);
      bulle.style.left = p.x + '%';
      zone.querySelectorAll('.lbm-pg-pt').forEach(function (b) { b.classList.toggle('actif', b._p === p); });
    };
    var cacher = function () { croix.hidden = true; bulle.hidden = true; zone.querySelectorAll('.lbm-pg-pt.actif').forEach(function (b) { b.classList.remove('actif'); }); };
    g.pts.forEach(function (p) {
      var b = h('button.lbm-pg-pt' + (p.quoi === 'actuel' || p.quoi === 'actuelChange' ? '.bout' : ''), { type: 'button', 'aria-label': A.fmtArgent(p.prix) + ', ' + texteQuoi(p), style: { left: p.x + '%', top: p.y + '%' } }, [h('span')]);
      b._p = p;
      b.addEventListener('focus', function () { montrer(p); });
      b.addEventListener('blur', cacher);
      zone.appendChild(b);
    });
    /* La croix trouve la date : le point le plus près du pointeur (en x), pas besoin de viser le trait. */
    plot.addEventListener('pointermove', function (e) {
      var r = plot.getBoundingClientRect(); if (!r.width) return;
      var x = (e.clientX - r.left) / r.width * 100, best = null;
      g.pts.forEach(function (p) { if (!best || Math.abs(p.x - x) < Math.abs(best.x - x)) best = p; });
      if (best) montrer(best);
    });
    plot.addEventListener('pointerleave', cacher);
    var axeY = h('div.lbm-pg-axe-y', [h('span', { text: A.fmtArgent(g.hi), style: { top: g.yHi + '%' } })].concat(g.hi !== g.lo ? [h('span', { text: A.fmtArgent(g.lo), style: { top: g.yLo + '%' } })] : []));
    var axeX = h('div.lbm-pg-axe-x', [h('span', { text: jourCourt(g.pts[0].le) }), h('span', { text: libFin })]);
    var resumeAria = 'Prix demandé sur BMW FS : ' + ev.histo.map(function (p) { return A.fmtArgent(p.prix) + ' le ' + dateFr(p.le); }).join(', ') + (ev.histo.length ? '' : A.fmtArgent(ev.prix)) + '.';
    var titre = h('div.lbm-pg-tete', [
      h('span.lbm-pg-titre', { text: 'Évolution du prix demandé' }),
      tendance ? h('span.lbm-evol.' + tendance, { text: (tendance === 'baisse' ? '↓ ' : '↑ ') + A.fmtArgent(Math.abs(ev.ecartTotal)) + ' depuis le ' + jourCourt(ev.premier.le) })
        : h('span.lbm-pg-plat', { text: ev.premier ? 'Même prix depuis le ' + jourCourt(ev.premier.le) : 'Premier prix vu à la dernière lecture' })
    ]);
    var stat = function (lib, val, sous, cls) { return h('div.lbm-pg-stat' + (cls ? '.' + cls : ''), { title: sous || '' }, [h('span.l', { text: lib }), h('span.v', { text: val }), sous ? h('span.s', { text: sous }) : null]); };   /* 17 nov. : le détail en infobulle (plus petit) */
    var pct = ev.ecartTotal !== null && ev.premier && ev.premier.prix ? (ev.ecartTotal / ev.premier.prix * 100) : null;
    var stats = h('div.lbm-pg-stats', [
      ev.premier && nChang ? stat('Premier prix vu', A.fmtArgent(ev.premier.prix), 'le ' + jourCourt(ev.premier.le)) : null,
      stat('Prix actuel', A.fmtArgent(ev.prix), g.finAujourdhui ? 'lu aujourd\'hui' : 'lu le ' + jourCourt(g.fin)),
      !nChang ? null : stat('Écart', ev.ecartTotal === null ? 'aucun' : (ev.ecartTotal < 0 ? '−' : '+') + A.fmtArgent(Math.abs(ev.ecartTotal)), pct !== null ? (pct < 0 ? '−' : '+') + String(Math.abs(pct).toFixed(1)).replace('.', ',') + ' %' : 'même prix', tendance),
      stat('Changements', String(nChang), nChang ? (ev.changeLe ? 'dernier le ' + jourCourt(ev.changeLe) : '') : 'aucun'),
      ev.jours !== null ? stat('En vente depuis', ev.jours + ' j', ev.depuis ? 'vu le ' + jourCourt(ev.depuis) : '') : null
    ]);
    var hist = ev.histo.length > 1 ? h('div.lbm-evol-histo', { text: 'Historique du prix : ' + ev.histo.map(function (p) { return jourCourt(p.le) + ' ' + A.fmtArgent(p.prix); }).join(' → ') }) : null;
    return h('div.lbm-pg', [titre, h('div.lbm-pg-graphe', { role: 'img', 'aria-label': resumeAria }, [axeY, h('div.lbm-pg-cadre', [plot, axeX])]), stats, hist]);
  };
  /* Un NIV de BMW FS qui n'est plus à vendre : la raison, sans prix ni coûtant. */
  VueLocation.prototype.blocFsAncien = function () {
    var x = this.fsAncien, ff = x.f;
    var pourquoi = x.hors === 'achete' ? 'acheté par nous (il est dans nos registres)' : (x.hors === 'venteFinie' ? 'la vente est terminée et il n\'a pas été revu depuis' : 'pas revu au dernier passage complet du favori « Automax ← Manheim » (vendu ou retiré)');
    return h('div.lbm-avis.ambre', { style: { marginTop: 0 }, text: 'Plus à vendre sur BMW FS : ' + pourquoi + (ff.luLe ? ' — vu pour la dernière fois le ' + quandFr(ff.luLe, true) : '') + (ff.prix ? ', à ' + argent(ff.prix) : '') + '.' });
  };
  /* -- 13 nov. : les photos (Maxime : « des aperçus des modèles que l'on calcule ») --
     Le véhicule lui-même d'abord : la fiche BMW FS (Manheim), la photo du site de la concession (D2C), la fiche Manheim d'un
     achat ; sinon les photos prises dans l'app ; sinon une photo représentative (même série, l'année la plus proche) tirée des
     sites des concessions et des fiches Manheim — dite « représentative ». */
  var ICONE_AUTO = function () { return (A.icones && (A.icones.voiture || A.icones.inventaire)) || ''; };
  VueLocation.prototype.candidatsPhotos = function () {
    var im = (A.photosD2c && A.photosD2c.images) ? A.photosD2c.images() : {}, base = (A.photosD2c && A.photosD2c.base) ? A.photosD2c.base() : '';
    var fiches = this.mhFiches || [], cles = Object.keys(im), cle = cles.length + '|' + fiches.length;
    if (this.candCle === cle && this.cand) return this.cand;
    var out = [];
    cles.forEach(function (vin) {
      var x = im[vin] || [];
      if (!/^BMW$/i.test(String(x[1] || '').trim())) return;
      var txt = [x[1], x[2]].filter(Boolean).join(' '), se = serieDe(txt);
      if (se && x[0]) out.push({ url: base + x[0], serie: se, annee: Number(x[3]) || anneeDe(txt), txt: txt, vin: vin, src: 'site' });
    });
    fiches.forEach(function (f) {
      if (!f || !f.photo || !/^BMW$/i.test(String(f.marque || '').trim())) return;
      var txt = [f.modele, f.version].filter(Boolean).join(' '), se = serieDe(txt);
      if (se) out.push({ url: f.photo, serie: se, annee: Number(f.annee) || anneeDe(txt), txt: txt, vin: cleRech(f.vin), src: 'manheim' });
    });
    this.candCle = cle; this.cand = out;
    return out;
  };
  VueLocation.prototype.photoExacte = function (vin, ff) {
    if (ff && ff.photo) return { url: ff.photo, src: 'bmwfs' };
    var d = (A.photosD2c && A.photosD2c.image) ? A.photosD2c.image(vin) : null;
    if (d && d.url) return { url: d.url, src: 'site' };
    var mh = (A.manheim && A.manheim.parVin) ? A.manheim.parVin(vin) : null;
    if (mh && mh.photo) return { url: mh.photo, src: mh.type === 'dispo' ? 'bmwfs' : 'manheim' };
    return null;
  };
  /* Petite photo d'une ligne de liste (aucune lecture au serveur : ce qui est déjà en mémoire). */
  VueLocation.prototype.mini = function (vin, ff, serie, annee, txt) {
    var p = this.photoExacte(vin, ff), rep = null;
    if (!p) rep = photoRep(this.candidatsPhotos(), serie, annee, txt, vin);
    var url = p ? p.url : (rep ? rep.url : '');
    var cadre = h('span.lbm-mini', { 'aria-hidden': 'true', title: rep ? 'Photo représentative' + (rep.annee ? ' (' + rep.annee + ')' : '') + ' — pas ce véhicule' : '' });
    var vide = function () { A.vider(cadre); cadre.innerHTML = ICONE_AUTO(); };
    if (!url) { vide(); return cadre; }
    var img = h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', vide);
    cadre.appendChild(img);
    if (rep) cadre.appendChild(h('span.tag', { text: '≈' }));
    return cadre;
  };
  /* L'aperçu du véhicule calculé : la grande photo, les vignettes, d'où vient la photo. Gardé tant que le véhicule, la version
     et les photos connues ne changent pas (pas de clignement à chaque saisie). */
  VueLocation.prototype.blocPhoto = function () {
    var self = this, vin = this.vinCourant, ff = this.fsVeh, l = this.ligne, dec = this.dec || {};
    var txtDec = [dec.modele, dec.version].filter(Boolean).join(' '), sDec = serieDe(txtDec);
    /* Le décodeur muet ou trompé : le modèle inscrit au registre, sinon celui de BMW FS (comme dans les listes). */
    var txtAlt = this.inv ? String(this.inv.modele || '') : (ff ? texteFs(ff) : '');
    var serie = l ? l[1] : (sDec || serieDe(txtAlt)), annee = l ? l[0] : ((sDec ? Number(dec.annee) : anneeDe(txtAlt)) || Number(dec.annee) || null), txt = l ? l[2] : (sDec ? txtDec : txtAlt);
    var nIm = (A.photosD2c && A.photosD2c.images) ? Object.keys(A.photosD2c.images()).length : 0;
    var cle = [vin, serie, annee, txt, ff ? 'fs' : '', nIm, (this.mhFiches || []).length].join('|');
    if (this.photoCle === cle && this.elPhoto) return this.elPhoto;
    this.photoCle = cle;
    var cadre = h('div.lbm-photo-cadre'), vign = h('div.lbm-photo-vign', { hidden: true }), note = h('div.lbm-photo-note');
    var bloc = h('div.lbm-photo', [cadre, vign, note]);
    this.elPhoto = bloc;
    var sans = function () { A.vider(cadre); cadre.classList.remove('cliquable'); cadre.onclick = null; cadre.innerHTML = ICONE_AUTO(); cadre.appendChild(h('span.sans', { text: 'Pas de photo' })); };
    var montrer = function (url, clic) {
      A.vider(cadre);
      var img = h('img', { src: url, alt: 'Photo du véhicule', decoding: 'async', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', sans);
      cadre.appendChild(img);
      cadre.classList.toggle('cliquable', !!clic); cadre.onclick = clic || null;
      cadre.title = clic ? 'Voir toutes les photos et l\'état' : '';
    };
    var poser = function (urls, texte, clic) {
      if (self.photoCle !== cle || !urls.length) return;
      montrer(urls[0], clic); note.textContent = texte;
      A.vider(vign); vign.hidden = urls.length < 2;
      if (urls.length > 1) urls.slice(0, 8).forEach(function (u, i) {
        var im = h('img' + (i === 0 ? '.actif' : ''), { src: u, alt: 'Photo ' + (i + 1), loading: 'lazy', referrerpolicy: 'no-referrer' });
        im.addEventListener('click', function () { [].forEach.call(vign.querySelectorAll('img'), function (x) { x.classList.remove('actif'); }); im.classList.add('actif'); montrer(u, clic); });
        im.addEventListener('error', function () { im.remove(); });
        vign.appendChild(im);
      });
    };
    var ouvrirMh = (A.manheim && A.manheim.ouvrir) ? function () { A.manheim.ouvrir(vin); } : null;
    var ex = vin ? this.photoExacte(vin, ff) : null;
    if (ex) {
      poser([ex.url], ex.src === 'bmwfs' ? 'Photo BMW FS (Manheim)' : (ex.src === 'manheim' ? 'Photo de la fiche Manheim (achat)' : 'Photo du site de la concession'), ex.src === 'site' ? null : ouvrirMh);
      if (ex.src !== 'site' && A.manheim && A.manheim.fiche) A.manheim.fiche(vin).then(function (d) {
        var ph = ((d && d.fiche && d.fiche.photos) || []).map(function (p) { return p.u; }).filter(Boolean);
        if (ph.length > 1) poser(ph, (ex.src === 'bmwfs' ? 'Photos BMW FS (Manheim)' : 'Photos de la fiche Manheim') + ' — touchez la photo pour l\'état et les dommages', ouvrirMh);
      }).catch(function () {});
      return bloc;
    }
    var rep = photoRep(this.candidatsPhotos(), serie, annee, txt, vin);
    if (rep) poser([rep.url], 'Photo représentative — ' + nomSerie(serie) + (rep.annee ? ' ' + rep.annee : '') + ', pas ce véhicule', null);
    else sans();
    /* Les photos prises dans l'app (Drive) l'emportent sur la représentative (pas pour le rôle « Location BMW seulement » : refusé). */
    if (vin && A.photosDe && !seul()) A.photosDe(vin).then(function (ph) {
      var u = (ph || []).map(function (p) { return A.vignetteDrive ? A.vignetteDrive(p.url, 900) : p.url; }).filter(Boolean);
      if (u.length) poser(u, 'Photos prises par l\'équipe', null);
    }).catch(function () {});
    return bloc;
  };

  /* -- 13 nov. : le coûtant (seulement pour qui voit les coûts, comme les commissions) --
     Nos BMW : le coût au registre (sinon le prix payé sur Manheim). BMW FS : estimé = prix demandé + frais d'encan + transport
     jusqu'à Sherbrooke, avec les réglages et la distance des Opportunités d'achat. Puis la marge au prix de vente. */
  VueLocation.prototype.coutActuel = function () {
    if (!(this.rep && this.rep.montants) || !this.vinCourant || this.vehPret !== this.vinCourant) return null;
    if (this.fsVeh) {
      var c = coutFs(this.fsVeh, this.fsOcc, this.opp && this.opp.params);
      return { genre: 'fs', c: c, total: c.total, complet: c.complet };
    }
    if (this.inv) {
      var cr = coutRegistre(this.inv);
      if (cr !== null) return { genre: 'registre', total: cr, complet: true };
      var mh = (A.manheim && A.manheim.parVin) ? A.manheim.parVin(this.vinCourant) : null;
      if (mh && mh.type === 'achat' && typeof mh.prix === 'number' && mh.prix > 0) return { genre: 'manheim', total: Math.round(mh.prix), complet: true, mh: mh };
      return { genre: 'aucun', total: null, complet: false };
    }
    return null;
  };
  VueLocation.prototype.rendreCout = function () {
    var self = this, el = this.elCout, x = this.coutActuel();
    A.vider(el); el.hidden = !x;
    if (!x) return;
    var prix = nombre(this.o.prix), frais = nombre(this.o.frais) || 0;
    var ligne = function (lib, val, doux, cls) { return h('tr' + (cls || ''), [h('td', [document.createTextNode(lib), doux ? h('span.doux', { text: doux }) : null]), h('td.num', { text: val })]); };
    var rangs = [], titre = '', note = '';
    if (x.genre === 'fs') {
      var c = x.c, et = this.oppEtat || '';
      titre = 'Coûtant estimé — achat sur BMW FS';
      rangs.push(ligne('Prix demandé par BMW FS', argent(c.prix), 'achat immédiat, sinon la mise de départ'));
      rangs.push(ligne('Frais d\'encan', argent(c.frais), 'estimé — réglage des Opportunités d\'achat'));
      var dt = c.transport === null
        ? (et === 'ok' ? 'distance inconnue : ce véhicule n\'est plus dans les Opportunités d\'achat' : (et === 'lecture' ? 'lecture des Opportunités d\'achat…' : (et === 'erreur' ? 'Opportunités d\'achat illisibles pour le moment' : 'la distance vient d\'Outils › Opportunités d\'achat, pas ouvert à votre compte')))
        : (c.approx ? '≈ ' : '') + A.fmtNombre(c.distance) + ' km de route × ' + argent(c.parKm, 2) + ' + ' + argent(c.base) + (c.approx ? ' — ville inconnue : grande ville de la province' : '') + (this.fsVeh.ville ? ' (depuis ' + [this.fsVeh.ville, this.fsVeh.province].filter(Boolean).join(', ') + ')' : '');
      rangs.push(ligne('Transport jusqu\'à ' + c.destNom, c.transport === null ? 'inconnu' : argent(c.transport), dt));
      rangs.push(ligne('Coûtant estimé', c.total === null ? '—' : (c.complet ? '' : 'au moins ') + argent(c.total), c.complet ? '' : 'sans le transport', '.total'));
      note = 'Estimation : le prix final, les frais réels de Manheim et la facture du transporteur peuvent différer. Reconditionnement non compris.';
    } else if (x.genre === 'registre') {
      titre = 'Coûtant — notre inventaire';
      rangs.push(ligne('Coût au registre', argent(x.total), [this.inv.stock ? '# stock ' + this.inv.stock : '', A.inventaire && A.inventaire.nomFeuille ? A.inventaire.nomFeuille(this.inv._feuille) : this.inv._feuille, this.inv.compagnie].filter(Boolean).join(' · '), '.total'));
    } else if (x.genre === 'manheim') {
      titre = 'Coûtant — notre inventaire';
      rangs.push(ligne('Prix payé sur Manheim', argent(x.total), 'pas de coût au registre — frais et transport non compris', '.total'));
    } else {
      titre = 'Coûtant — notre inventaire';
      note = 'Pas de coût inscrit au registre pour ce véhicule' + (this.inv && this.inv.stock ? ' (# stock ' + this.inv.stock + ')' : '') + '.';
    }
    if (x.total !== null) {
      if (prix === null) rangs.push(ligne('Marge au prix de vente', '—', 'entrez le prix de vente (section 2)'));
      else {
        var m = marge(prix, x.total);
        rangs.push(ligne('Prix de vente (location)', argent(prix)));
        rangs.push(ligne('Marge au prix de vente', (x.complet ? '' : '≤ ') + argent(m.montant), pct(m.pct, 1) + ' du prix · avant reconditionnement' + (frais > 0 ? ' · plus ' + argent(frais) + ' de frais d\'administration' : ''), '.marge.' + (m.montant >= 0 ? 'plus' : 'moins')));
      }
    }
    el.appendChild(h('div.lbm-cout-titre', [document.createTextNode(titre), h('span.badge.gris', { text: 'coûts' })]));
    if (rangs.length) el.appendChild(h('table.lbm-cout-t', [h('tbody', rangs)]));
    if (note) el.appendChild(h('p.lbm-cout-note', { text: note }));
    /* Le calcul de transport arrive des Opportunités d'achat : demandé ici s'il ne l'a pas été. */
    if (x.genre === 'fs' && !this.oppPret && this.vinCourant) this.chargerMarcheFs(this.vinCourant);
  };
  VueLocation.prototype.rendreVehicule = function () {
    var self = this, prog = this.prog(), dec = this.dec, t = this.trouve;
    A.vider(this.elVeh);
    var lignes = [], texte = [];
    if (!this.cleOk) texte.push(h('div.lbm-avis.ambre', { style: { marginTop: 0 }, text: 'Le chiffre de contrôle de ce NIV ne concorde pas : vérifiez-le (une lettre ou un chiffre mal lu).' }));
    if (!dec) texte.push(h('div.lbm-avis.ambre', { style: { marginTop: 0 }, text: 'Le NIV n\'a pas pu être décodé : choisissez l\'année et la version à la main.' }));
    else texte.push(h('div', [h('div.lbm-veh-titre', { text: [dec.annee, dec.marque, dec.modele, dec.version].filter(Boolean).join(' ') }), h('div.lbm-veh-sous', { text: 'Décodé par ' + (dec.source || 'NHTSA vPIC') + (this.inv ? ' · à notre inventaire : # stock ' + (this.inv.stock || '—') + ' · ' + [A.statut ? A.statut(this.inv.statut, this.inv._feuille).libelle : this.inv.statut, A.inventaire && A.inventaire.nomFeuille ? A.inventaire.nomFeuille(this.inv._feuille) : this.inv._feuille, this.inv.compagnie].filter(Boolean).join(' · ') : '') })]));
    if (this.fsVeh) texte.push(this.blocFs());
    else if (this.fsAncien) texte.push(this.blocFsAncien());
    /* 15 nov. : un véhicule de nos registres qui n'est plus à vendre (parti, ou vendu au Livre des ventes). */
    if (this.inv) {
      var vdu = this.vendus ? venteDe(this.vendus, this.inv) : null;
      if (STATUTS_PARTIS.indexOf(this.inv.statut) >= 0) texte.push(h('div.lbm-avis.ambre', { style: { marginTop: 0 }, text: 'Plus à vendre : ' + ((A.statut ? A.statut(this.inv.statut, this.inv._feuille).libelle : this.inv.statut) || 'sorti de l\'inventaire') + ' au registre.' }));
      else if (vdu) texte.push(h('div.lbm-avis.ambre', { style: { marginTop: 0 }, text: 'Plus à vendre : vendu au Livre des ventes' + (vdu.dateVente ? ' le ' + dateFr(vdu.dateVente) : '') + (vdu.id ? ' (' + vdu.id + ')' : '') + (vdu.dateLivraison ? ', livraison le ' + dateFr(vdu.dateLivraison) : ', pas encore livré') + '.' }));
    }
    /* 13 nov. : l'aperçu du véhicule à côté de son nom. */
    lignes.push(h('div.lbm-veh-tete', [this.blocPhoto(), h('div.lbm-veh-txt', texte)]));
    if (t && t.raison && !t.candidats.length) lignes.push(h('div.lbm-avis.rouge', { text: t.raison }));
    /* La version de la grille : les candidats de la même série et de la même année, sinon toute la grille (à la main). */
    if (!t || !t.candidats.length) this.manuel = true;
    var options = [], liste = (!this.manuel && t && t.candidats.length) ? t.candidats.map(function (c) { return c.ligne; }) : prog.grille.slice().sort(function (a, b) { return (b[0] - a[0]) || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]); });
    var sel = h('select.saisie#lbm-version', { 'aria-label': 'Version dans la grille de BMW FS', onchange: function () {
      var k = sel.value; self.ligne = null;
      prog.grille.forEach(function (l) { if (l.join('|') === k) self.ligne = l; });
      self.choixManuel = true; self.rendreVehicule(); self.rendreResultat();
    } });
    sel.appendChild(h('option', { value: '', text: '— Choisir la version —' }));
    var groupes = {};
    liste.forEach(function (l) {
      var cle = l[0] + ' · ' + nomSerie(l[1]);
      if (!groupes[cle]) { groupes[cle] = h('optgroup', { label: cle }); options.push(groupes[cle]); }
      groupes[cle].appendChild(h('option', { value: l.join('|'), selected: self.ligne === l, text: libelleLigne(l) }));
    });
    options.forEach(function (o) { sel.appendChild(o); });
    var btnMain = h('button.btn.petit.fantome', { type: 'button', text: this.manuel ? 'Seulement les versions du NIV' : 'Toutes les versions de la grille', onclick: function () { self.manuel = !self.manuel; self.rendreVehicule(); } });
    /* Pas une BMW, ou une année hors de la grille : pas de liste, sauf si l'employé la demande (le décodeur s'est peut-être trompé). */
    if (t && t.horsProgramme && !this.forcerManuel) lignes.push(h('button.btn.petit.fantome', { type: 'button', text: 'Choisir une version à la main quand même', onclick: function () { self.forcerManuel = true; self.rendreVehicule(); } }));
    else lignes.push(h('div.champ', [h('label', { for: 'lbm-version', text: 'Version dans la grille de BMW FS' }), h('div.lbm-version', [sel, (t && t.candidats.length) ? btnMain : null])]));
    if (this.ligne && t && t.candidats.length && !this.choixManuel) {
      if (t.sur) lignes.push(h('div.lbm-avis.vert', { text: 'Version trouvée : ' + libelleLigne(this.ligne) + '.' }));
      else lignes.push(h('div.lbm-avis.ambre', { text: t.raison + ' Proposée : ' + libelleLigne(this.ligne) + '.' }));
    }
    var ix = this.ligne && this.ligne[1] === 'IX';
    this.elIx.hidden = !ix; if (!ix) { this.caseIx.checked = false; this.o.ixNbv = false; }
    lignes.forEach(function (l) { self.elVeh.appendChild(l); });
  };

  /* -- Le résultat -- */
  VueLocation.prototype.calculs = function (kmAn) {
    var prog = this.prog(), l = this.ligne, o = Object.assign({}, this.o, kmAn ? { kmAn: kmAn } : {});
    return prog.termes.map(function (t) { return calculerTerme(prog, l, t, o); });
  };
  VueLocation.prototype.rendreResultat = function () {
    this.dessinerPs();
    var self = this, prog = this.prog();
    this.rendreCout();
    A.vider(this.elResultat); this.elKpis.hidden = true;
    if (!prog) return;
    if (!this.ligne && this.trouve && this.trouve.horsProgramme) { this.elResultat.appendChild(h('div.carte', [h('div.lbm-vide', { text: 'Pas admissible : ' + this.trouve.raison })])); return; }
    if (!this.ligne) { this.elResultat.appendChild(h('div.carte', [h('div.lbm-vide', { text: this.vinCourant ? 'Choisissez la version du véhicule pour voir les paiements.' : 'Entrez le NIV et le km : le paiement de chaque durée s\'affiche ici.' })])); return; }
    var avis = [];
    if (this.validite && !this.validite.ok) avis.push(h('div.lbm-avis.rouge', { text: 'Pas admissible : ' + this.validite.texte }));
    if (!String(this.o.km || '').trim()) avis.push(h('div.lbm-avis.ambre', { text: 'Entrez le km au compteur : le résiduel en dépend (' + Math.round((prog.chargeKm[this.ligne[1]] || 0) * 100) + ' ¢ retranchés par km, ' + nomSerie(this.ligne[1]) + ').' }));
    if (this.kmAutreHors) avis.push(h('div.lbm-avis.ambre', { text: 'Km par année : entre 24 001 et 30 000 — calculé à 30 000 en attendant.' }));
    if (nombre(this.o.prix) === null) avis.push(h('div.lbm-avis.bleu', { text: 'Entrez le prix de vente pour avoir le paiement : le résiduel et le taux sont déjà là.' }));
    if (this.o.cpo && this.ligne[0] <= 2022) avis.push(h('div.lbm-avis.ambre', { text: 'Certifié (CPO) seulement si le véhicule a moins de 5 ans depuis sa mise en service.' }));
    var res = this.calculs(), offerts = res.filter(function (r) { return r.offert; });
    if (!offerts.length) avis.push(h('div.lbm-avis.rouge', { text: 'Pas admissible à la location : ' + res.map(function (r) { return r.terme + ' mois — ' + r.raison.replace(/^Pas offert : /, ''); }).join(' · ') }));
    var avecPaiement = offerts.filter(function (r) { return r.mensualite !== undefined; });
    var meilleur = avecPaiement.slice().sort(function (a, b) { return a.mensualite - b.mensualite; })[0] || null;
    if (avecPaiement.some(function (r) { return r.residuelPlusHaut; })) avis.push(h('div.lbm-avis.ambre', { text: 'Le résiduel dépasse le coût capitalisé pour au moins une durée : vérifiez le prix de vente.' }));
    var aConf = offerts.filter(function (r) { return r.regle && r.regle.aConfirmer; })[0];
    if (aConf) avis.push(h('div.lbm-avis.ambre', { text: aConf.terme + ' mois : ' + aConf.regle.aConfirmer }));
    if (this.ligne[1] === 'X5' && this.o.cpo && prog.creditX5) avis.push(h('div.lbm-avis.bleu', { text: prog.creditX5.texte }));
    avis.forEach(function (a) { self.elResultat.appendChild(a); });

    /* Les chiffres */
    A.vider(this.elKpis);
    if (offerts.length) {
      this.elKpis.hidden = false;
      var kpi = function (lib, val, sous, cls) { return h('div.kpi' + (cls || ''), [h('div.libelle', { text: lib }), h('div.valeur', { text: val }), sous ? h('div.sous', { text: sous }) : null]); };
      var r0 = meilleur || offerts[0];
      this.elKpis.appendChild(kpi('Paiement le plus bas', meilleur ? argent(meilleur.mensualite, 2) : '—', meilleur ? meilleur.terme + ' mois, taxes incluses' : 'entrez le prix de vente'));
      this.elKpis.appendChild(kpi('Taux — ' + r0.terme + ' mois', pct(r0.taux), r0.regle.libelle));
      this.elKpis.appendChild(kpi('Coût capitalisé', r0.capNet === null || r0.capNet === undefined ? '—' : argent(r0.capNet), 'prix + frais − comptant'));
      this.elKpis.appendChild(kpi('Km par année', A.fmtNombre(this.o.kmAn), this.o.kmAn === 24000 ? 'standard' : (this.o.kmAn < 24000 ? 'bas : résiduel plus haut' : 'élevé : résiduel plus bas')));
      /* 13 nov. : la marge au prix de vente (seulement pour qui voit les coûts). */
      var xc = this.coutActuel(), pv = nombre(this.o.prix);
      if (xc && xc.total !== null && pv !== null) {
        var mg = marge(pv, xc.total);
        this.elKpis.appendChild(kpi('Marge au prix de vente', (xc.complet ? '' : '≤ ') + argent(mg.montant), pct(mg.pct, 1) + ' du prix · coûtant ' + (xc.genre === 'fs' ? 'estimé ' : '') + argent(xc.total), mg.montant < 0 ? '.alerte' : ''));
      }
    }

    /* Le tableau par durée */
    var tbody = h('tbody');
    res.forEach(function (r) {
      if (!r.offert) {
        tbody.appendChild(h('tr.non', [h('td', [h('b', { text: r.terme + ' mois' })]), h('td', { colspan: '6', text: r.raison })]));
        return;
      }
      var tr = h('tr.cliquable' + (meilleur === r ? '.meilleur' : ''), { tabindex: '0', title: 'Voir le détail du calcul', onclick: function () { self.ouvrirDetail(r); }, onkeydown: function (e) { if (e.key === 'Enter') self.ouvrirDetail(r); } }, [
        h('td', [h('b', { text: r.terme + ' mois' }), h('span.doux', { text: kmTxt(r.kmFin) + ' au retour' })]),
        h('td.num', [h('span', { text: argent(r.residuel) }), h('span.doux', { text: r.residuelPct === null ? 'du prix : —' : pct(r.residuelPct, 1) + ' du prix' })]),
        h('td.num', [h('span', { text: pct(r.taux) }), h('span.doux', { text: r.regle.code + (r.regle.aConfirmer ? ' · à confirmer' : '') })]),
        h('td.num.col-avant', { text: r.avantTaxes === undefined ? '—' : argent(r.avantTaxes, 2) }),
        h('td.num.col-taxes', { text: r.taxes === undefined ? '—' : argent(r.taxes, 2) }),
        h('td.num', [h('span.gros', { text: r.mensualite === undefined ? '—' : argent(r.mensualite, 2) })]),
        h('td.num.col-total', [h('span', { text: r.mensualite === undefined ? '—' : argent(r.mensualite * r.terme + (nombre(self.o.comptant) || 0) * (1 + taxePct(prog) / 100)) }), h('span.doux', { text: 'paiements' + ((nombre(self.o.comptant) || 0) > 0 ? ' + comptant' : '') })])
      ]);
      tbody.appendChild(tr);
    });
    this.elResultat.appendChild(h('div.carte', { style: { marginBottom: '14px' } }, [
      h('div.carte-entete', [h('h2', { text: 'Paiements par durée — ' + libelleLigne(this.ligne) }), h('span.badge.' + (this.o.cpo ? 'vert' : 'gris'), { text: this.o.cpo ? 'Certifié' : 'Non certifié' })]),
      h('div.lbm-defile', [h('table.tableau.lbm-tableau', [
        h('thead', [h('tr', [h('th', 'Durée'), h('th.num', 'Résiduel'), h('th.num', 'Taux'), h('th.num.col-avant', 'Avant taxes'), h('th.num.col-taxes', 'TPS + TVQ'), h('th.num', 'Par mois'), h('th.num.col-total', 'Total payé')])]),
        tbody
      ])]),
      h('div.carte-corps', { style: { paddingTop: '8px', paddingBottom: '10px', fontSize: '12.5px', color: 'var(--encre-3)' } }, 'Touchez une durée pour le détail du calcul. Taxes : TPS 5 % et TVQ 9,975 % sur chaque paiement' + ((nombre(this.o.comptant) || 0) > 0 ? ' ; le comptant est aussi taxé à la signature (' + argent((nombre(this.o.comptant) || 0) * taxePct(prog) / 100, 2) + ').' : '.'))
    ]));

    /* 13 nov. : comparer avec un BMW neuf (le plus près, nos neufs) */
    if (this.peutNeufs()) this.elResultat.appendChild(this.carteNeuf(res));

    /* Selon le km par année */
    if (offerts.length && nombre(this.o.prix) !== null) {
      var kms = [18000, 24000, 30000];
      if (kms.indexOf(this.o.kmAn) < 0) { kms.push(this.o.kmAn); kms.sort(function (a, b) { return a - b; }); }
      var tb = h('tbody');
      kms.forEach(function (k) {
        var rr = self.calculs(k);
        tb.appendChild(h('tr' + (k === self.o.kmAn ? '.actif' : ''), [h('td', { text: A.fmtNombre(k) })].concat(rr.map(function (r) { return h('td', { text: (r.offert && r.mensualite !== undefined) ? argent(r.mensualite, 2) : '—', title: r.offert ? '' : r.raison }); }))));
      });
      this.elResultat.appendChild(h('div.carte', { style: { marginBottom: '14px' } }, [
        h('div.carte-entete', [h('h2', 'Selon le km par année (par mois, taxes incluses)')]),
        h('div.carte-corps.lbm-defile', [h('table.tableau.lbm-matrice', [h('thead', [h('tr', [h('th', 'Km par année')].concat(prog.termes.map(function (t) { return h('th', { text: t + ' mois' }); })))]), tb])])
      ]));
    }
  };

  /* -- 13 nov. : comparer avec un BMW neuf -- */
  VueLocation.prototype.peutNeufs = function () {
    if (seul() || !A.neufs || !A.neufs.charger) return false;
    return A.voitOnglet ? A.voitOnglet('inventaire', 'neufs') : true;
  };
  /** Nos neufs (Inventaire › Neufs) et les programmes du mois de BMW Sherbrooke : lus une fois par page, puis le résultat se refait. */
  VueLocation.prototype.chargerNeufs = function () {
    var self = this;
    if (this.neufPret) return this.neufPret;
    var progs = A.get({ programmesMois: 1, compagnie: 'BMW' }, { discret: true, secours: false, delai: 60000 }).then(function (d) {
      if (d && Array.isArray(d.programmes)) return { liste: d.programmes, taxePct: nombre(d.taxePct), pdsf: d.pdsf || {} };
      return { liste: [], erreur: (d && (d.erreur || d.message)) || 'Programmes du mois illisibles.' };
    }, function (e) { return { liste: [], erreur: A.erreurTexte ? A.erreurTexte(e) : String(e && e.message || e) }; });
    var neufs = A.neufs.charger().then(function (d) { return d; }, function (e) { self.neufErreur = A.erreurTexte ? A.erreurTexte(e) : String(e && e.message || e); return null; });
    this.neufPret = Promise.all([neufs, progs]).then(function (r) {
      self.neufData = { cands: neufsBmw((r[0] && r[0].vehicules) || [], 'BMW'), progs: r[1].liste, progErreur: r[1].erreur || '', taxePct: r[1].taxePct,
        manuf: modelesManuf(r[1].liste, r[1].pdsf, (self.rep && self.rep.aujourdhui) || ajd()) };
      if (!self.detruit && self.vehPret) self.rendreResultat();
      return self.neufData;
    });
    return this.neufPret;
  };
  VueLocation.prototype.neufChoisi = function () {
    var d = this.neufData; if (!d || !this.ligne) return { liste: [], n: null };
    var liste = procheNeuf(d.cands.concat(d.manuf || []), this.ligne), n = null, vinC = this.neufVin;
    if (vinC && vinC !== '__aucun') liste.forEach(function (x) { if ((x.n.vin || x.n.cle) === vinC) n = x.n; });
    if (!n && !vinC && liste.length && liste[0].meme) n = liste[0].n;   /* le plus près, tant que l'employé n'en a pas choisi un autre */
    return { liste: liste, n: n };
  };
  VueLocation.prototype.carteNeuf = function (res) {
    var self = this, carte = h('div.carte.lbm-neuf', { style: { marginBottom: '14px' } });
    var entete = h('div.carte-entete', [h('h2', 'Comparer avec un BMW neuf')]), corps = h('div.carte-corps');
    carte.appendChild(entete); carte.appendChild(corps);
    if (!this.neufData) {
      this.chargerNeufs();
      corps.appendChild(A.chargeur('Lecture de nos neufs et des programmes du mois', { compact: true }));
      return carte;
    }
    var d = this.neufData, ch = this.neufChoisi(), n = ch.n;
    if (!d.cands.length && !(d.manuf || []).length) { corps.appendChild(h('div.lbm-vide', { text: this.neufErreur ? 'Nos neufs sont illisibles pour le moment : ' + this.neufErreur : 'Aucun BMW neuf avec un PDSF dans Inventaire › Neufs, ni de modèle du manufacturier au programme du mois.' })); return carte; }
    /* Le choix du neuf : même série d'abord (le plus près en tête), puis les autres. */
    var sel = h('select.saisie.lbm-neuf-choix', { 'aria-label': 'BMW neuf à comparer', onchange: function () { self.neufVin = sel.value || '__aucun'; self.inPrixNeuf.value = ''; self.rendreResultat(); } });
    var memes = ch.liste.filter(function (x) { return x.meme && !x.n.manuf; }), memesM = ch.liste.filter(function (x) { return x.meme && x.n.manuf; }), autres = ch.liste.filter(function (x) { return !x.meme && !x.n.manuf; });
    var cleN = function (m) { return m.vin || m.cle; };
    var opt = function (x) { var m = x.n; return h('option', { value: cleN(m), selected: n && cleN(n) === cleN(m), text: [m.annee, m.modele, m.version].filter(Boolean).join(' ') + ' · ' + (m.prix ? argent(m.prix) : 'PDSF à entrer') + ' · ' + ETATS_NEUF[m.etat] + (m.stock ? ' · # ' + m.stock : '') }); };
    sel.appendChild(h('option', { value: '', text: n ? '— Choisir un autre neuf —' : '— Choisir un BMW neuf —' }));
    if (memes.length) sel.appendChild(h('optgroup', { label: nomSerie(this.ligne[1]) + ' en stock (' + memes.length + ')' }, memes.map(opt)));
    if (memesM.length) sel.appendChild(h('optgroup', { label: nomSerie(this.ligne[1]) + ' du manufacturier, pas en stock (' + memesM.length + ')' }, memesM.map(opt)));
    if (autres.length) sel.appendChild(h('optgroup', { label: 'Autres BMW neufs en stock (' + autres.length + ')' }, autres.map(opt)));
    corps.appendChild(h('div.lbm-neuf-choix-ligne', [sel]));
    if (!n) {
      corps.appendChild(h('div.lbm-avis.ambre', { style: { marginTop: '10px' }, text: memes.length ? 'Choisissez le neuf à comparer.' : 'Aucun ' + nomSerie(this.ligne[1]) + ' neuf dans nos stocks : choisissez un autre BMW neuf.' }));
      return carte;
    }
    var tete = h('div.lbm-neuf-veh', [
      this.mini(n.vin || null, null, n.serie, n.annee, n.txt),
      h('div', [
        h('div.lbm-veh-titre', { text: [n.annee, 'BMW', n.modele, n.version].filter(Boolean).join(' ') }),
        n.manuf ? h('div.lbm-veh-sous', { text: ['Modèle du manufacturier (pas dans nos stocks)', n.prix ? 'PDSF ' + argent(n.prix) + ' (bmwsherbrooke.com)' : 'PDSF à entrer'].join(' · ') })
          : h('div.lbm-veh-sous', { text: ['PDSF ' + argent(n.prix), ETATS_NEUF[n.etat] + (n.etat === 'transit' && n.etape ? ' (' + n.etape + ')' : ''), n.stock ? '# stock ' + n.stock : '', n.couleur, '…' + n.vin.slice(-8)].filter(Boolean).join(' · ') }),
        n.manuf ? null : h('a.lbm-lien', { href: '#/inventaire/neufs?vin=' + n.vin, text: 'Voir dans Inventaire › Neufs ›' })
      ])
    ]);
    corps.appendChild(tete);
    var pdsfATaper = !!(n.manuf && !n.prix);
    corps.appendChild(h('div.lbm-grille', { style: { marginTop: '12px' } }, [
      h('div.champ', [h('label', { for: 'lbm-prix-neuf', text: pdsfATaper ? 'PDSF du neuf (à entrer)' : 'Prix de vente du neuf' }), this.inPrixNeuf,
        h('div.aide', { text: pdsfATaper ? 'Le PDSF de cette version (bmwsherbrooke.com › Neufs). Frais d\'administration et comptant : ceux de la section 2.' : 'Avant taxes. Vide = le PDSF. Frais d\'administration et comptant : ceux de la section 2.' })])
    ]));
    this.inPrixNeuf.placeholder = pdsfATaper ? 'ex. 60 400' : A.fmtNombre(n.prix);
    this.neufRes = res;
    corps.appendChild(this.elNeufTable);
    this.majNeufTable();
    return carte;
  };
  /** Le tableau occasion / neuf par durée — refait seul quand on tape le prix du neuf (le champ garde le curseur). */
  VueLocation.prototype.majNeufTable = function () {
    var self = this, el = this.elNeufTable, d = this.neufData, n = this.neufChoisi().n, prog = this.prog(), res = this.neufRes || [];
    A.vider(el);
    if (!d || !n || !prog) return;
    var tx = taxePct(prog), o = this.neufSaisie(n), n2 = this.neufCalcul(n);
    var ajd0 = (this.rep && this.rep.aujourdhui) || ajd();
    if (!n2) { el.appendChild(h('div.lbm-avis.bleu', { style: { marginTop: '10px' }, text: 'Entrez le PDSF de cette version pour comparer.' })); return; }
    var lignes = res.map(function (r) { return { u: r, n: locationNeuf(d.progs, n2, r.terme, self.o.kmAn, o, tx, ajd0) }; });
    var best = meilleurTerme(lignes);
    var prg = lignes.map(function (x) { return x.n.prog; }).filter(Boolean)[0] || null;
    var tb = h('tbody');
    lignes.forEach(function (x) {
      var u = x.u, nn = x.n, um = (u.offert && u.mensualite !== undefined) ? u.mensualite : null, nm = nn.offert ? nn.mensualite : null;
      var ec = (um !== null && nm !== null) ? nm - um : null;
      var estBest = !!(best && best.terme === u.terme);
      tb.appendChild(h('tr' + (estBest ? '.meilleur' : ''), [
        h('td', [h('b', { text: u.terme + ' mois' }), estBest ? h('span.lbm-meilleur', { text: 'Plus grosse économie' }) : null]),
        h('td.num', [h('span.gros', { text: um === null ? '—' : argent(um, 2) }), h('span.doux', { text: u.offert ? pct(u.taux) + (u.residuelPct !== null && u.residuelPct !== undefined ? ' · résiduel ' + pct(u.residuelPct, 0) : '') : 'pas offert' })]),
        h('td.num', [h('span.gros', { text: nm === null ? '—' : argent(nm, 2) }), h('span.doux', { text: nn.offert ? pct(nn.taux) + ' · résiduel ' + pct(nn.residuelPct, 0) + ' du PDSF' + (nn.interpole ? ' (entre ' + nn.interpole[0] + ' et ' + nn.interpole[1] + ' mois)' : '') : nn.raison }),
          ec === null ? null : h('span.doux.ecart-tel' + (ec > 0 ? '.plus-cher' : '.moins-cher'), { text: (ec > 0 ? '+' : '') + argent(ec, 2) + ' par mois' })]),
        h('td.num.col-ecart' + (ec === null ? '' : (ec > 0 ? '.plus-cher' : '.moins-cher')), [h('span', { text: ec === null ? '—' : (ec > 0 ? '+' : '') + argent(ec, 2) }), h('span.doux.ecart-txt', { text: ec === null ? '' : (ec > 0 ? 'de plus pour le neuf' : 'de moins pour le neuf') })])
      ]));
    });
    el.appendChild(h('div.lbm-defile', [h('table.tableau.lbm-tableau.lbm-comp', [
      h('thead', [h('tr', [h('th', 'Durée'), h('th.num', 'Occasion'), h('th.num', 'Neuf'), h('th.num.col-ecart', 'Écart par mois')])]),
      tb
    ])]));
    var notes = [];
    if (nombre(this.o.prix) === null) notes.push('Entrez le prix de vente de l\'occasion (section 2) pour son paiement.');
    if (prg) notes.push('Neuf : programme de location du mois de BMW (' + [prg.modele, prg.version].filter(Boolean).join(' ') + (prg.par ? ', ' + String(prg.par).replace(/\s*\(automatique\)\s*$/, '') : '') + '), paiements par mois taxes incluses, même formule que l\'occasion.');
    var nk = lignes.filter(function (x) { return x.n.offert && !x.n.kmExact; })[0];
    if (nk) notes.push('Km par année : le programme du neuf n\'offre pas ' + A.fmtNombre(this.o.kmAn) + ' km — calculé à ' + A.fmtNombre(nk.n.kmAn) + ' km.');
    var rb = lignes.filter(function (x) { return x.n.offert && x.n.rabaisProg > 0; })[0];
    if (rb) notes.push('Rabais du programme déduit : ' + argent(rb.n.rabaisProg) + '.');
    var lx = lignes.filter(function (x) { return x.n.offert && x.n.luxe > 0; })[0];
    if (lx) notes.push('Taxe de luxe fédérale du neuf (plus de 100 000 $ avant taxes) : ' + argent(lx.n.luxe, 2) + ' sur ' + argent(lx.n.luxeBase) + ', ajoutée au coût capitalisé du neuf (pas sur l\'occasion).');
    if (!prg && d.progErreur) notes.push('Programmes du mois : ' + d.progErreur);
    if (notes.length) el.appendChild(h('p.lbm-cout-note', { style: { marginTop: '8px' }, text: notes.join(' ') }));
    el.appendChild(this.blocOffre());
  };
  /** Le neuf avec son PDSF : pour un modèle du manufacturier sans PDSF connu, celui tapé dans le champ (null sinon). */
  VueLocation.prototype.neufCalcul = function (n) {
    if (!n) return null;
    if (!n.manuf || n.prix) return n;
    var p = nombre(this.inPrixNeuf.value);
    return p > 5000 ? Object.assign({}, n, { prix: Math.round(p), pdsfTape: true }) : null;
  };
  /** Prix, frais et comptant du neuf : le champ est le prix de vente — sauf pour un modèle du manufacturier sans PDSF, où c'est le PDSF. */
  VueLocation.prototype.neufSaisie = function (n, comptant) {
    var pdsfTape = !!(n && n.manuf && !n.prix);
    return { prix: pdsfTape || this.inPrixNeuf.value.trim() === '' ? null : this.inPrixNeuf.value, frais: this.o.frais, comptant: comptant === undefined ? this.o.comptant : comptant };
  };

  /* ======================= Offres du site (13 nov.) — OffresLocation.gs ======================= */
  var STATUTS_PARTIS_OFFRE = ['arrive', 'comptabilise', 'transit', 'manheimpa'];
  function finMoisIso(iso) { var m = /^(\d{4})-(\d{2})/.exec(String(iso || '')); if (!m) return ''; var d = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)); return m[1] + '-' + m[2] + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function r2(v) { return Math.round(Number(v) * 100) / 100; }
  VueLocation.prototype.chargerOffres = function (force) {
    var self = this;
    if (this.offresPret && !force) return this.offresPret;
    this.offresPret = A.get({ offresLocation: 1, compagnie: 'BMW' }, { discret: true, secours: false, delai: 60000 }).then(function (d) {
      if (!d || d.ok === false || !Array.isArray(d.offres)) { self.offres = { erreur: (d && (d.erreur || d.message)) || 'Le script n\'est pas à jour : déployez la version qui contient OffresLocation.gs.', offres: [] }; }
      else self.offres = d;
      self.majBoutonOffres();
      if (!self.detruit && self.neufData) self.majNeufTable();
      return self.offres;
    }, function (e) { self.offres = { erreur: A.erreurTexte ? A.erreurTexte(e) : String(e && e.message || e), offres: [] }; self.majBoutonOffres(); return self.offres; });
    return this.offresPret;
  };
  VueLocation.prototype.majBoutonOffres = function () {
    var s = this.btnOffres && this.btnOffres.querySelector('span'), o = this.offres;
    if (!s) return;
    var n = o && o.offres ? o.offres.length : 0, pb = o && o.offres ? o.offres.filter(function (x) { return !x.ok; }).length : 0;
    s.textContent = 'Offres du site' + (n ? ' (' + n + ')' : '');
    /* 21 nov. : la page qui se met à jour toute seule (publie.auto) n'a plus besoin du favori — orange seulement s'il y a une offre à revoir. */
    var aFaire = o && o.offres ? o.offres.some(aRecalculerOffre) : false;
    this.btnOffres.classList.toggle('attention', !!(pb || aFaire || (o && o.publie && o.page && o.page.n && !o.publie.aJour && !o.publie.auto)));
  };
  /** Pourquoi ce véhicule ne peut pas aller sur la page ('' = il peut). */
  VueLocation.prototype.raisonPasOffre = function () {
    var v = this.inv;
    if (!v) return 'Seules nos occasions vont sur le site : ce véhicule n\'est pas dans nos registres.';
    if (String(v.compagnie || '').toUpperCase() !== 'BMW') return 'Seules les occasions de BMW Sherbrooke vont sur bmwsherbrooke.com.';
    if (STATUTS_PARTIS_OFFRE.indexOf(String(v.statut || '')) >= 0) return 'Ce véhicule est vendu.';
    if (nombre(this.o.prix) === null) return 'Entrez le prix de vente (celui affiché sur le site).';
    return '';
  };
  VueLocation.prototype.blocOffre = function () {
    var self = this, box = h('div.lbm-offre-bloc'), off = this.offres;
    if (seul()) return box;
    if (!off) { this.chargerOffres(false); return box; }
    if (!off.peutEcrire) return box;
    var raison = this.raisonPasOffre(), deja = (off.offres || []).filter(function (o) { return o.vin === self.vinCourant; })[0];
    var c = raison ? null : this.offreCalculee();
    if (!raison && c && c.erreur) raison = c.erreur;
    /* « Préparer l'offre » (fenêtre Offres du site) : une fois le véhicule, sa version et le neuf prêts, l'aperçu s'ouvre tout seul ;
       s'il manque quelque chose (PDSF d'un neuf du manufacturier…), la page descend au bouton et le dit. */
    if (this.offreAuto && this.offreAuto === this.vinCourant && this.ligne && this.neufData) {
      this.offreAuto = '';
      var selfA = this, raisonA = raison;
      setTimeout(function () {
        if (selfA.detruit) return;
        if (!raisonA) selfA.ajouterOffre();
        else { try { box.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} A.toast(raisonA, 'attention'); }
      }, 400);
    }
    var btn = h('button.btn' + (raison ? '' : '.primaire'), { type: 'button', disabled: !!raison, html: (A.icones.ajouter || '') + '<span>' + (deja ? 'Mettre à jour l\'offre du site' : 'Ajouter aux offres du site') + '</span>', onclick: function () { self.ajouterOffre(); } });
    var txt = raison || ('Page des offres de bmwsherbrooke.com : ' + c.offre.terme + ' mois (plus grosse économie : ' + argent(Math.floor(c.best.ec), 0) + ' par mois), 0 $ comptant.');
    box.appendChild(h('div.lbm-offre-ligne', [btn, h('span.doux', { text: txt })]));
    return box;
  };
  /** 21 nov. : l'offre du site à partir de ses ingrédients — fonction pure : le calculateur (offreCalculee) et l'ajout en un clic
      (offrePour) passent par elle. c = { prog, progs, l, n, n2, o0 (km, kmAn, prix, frais, cpo, ixNbv ; comptant à 0), oN, tx, ajd0,
      vin, stock }. Chaque durée garde son détail (ut, ur, ug = taux, résiduel et règle de l'occasion ; nd = le neuf comparé à cette
      durée) : c'est ce qui permet au serveur de refaire l'offre tout seul quand le prix de vente change sur le site
      (OFL_recalculer_, OffresLocation.gs). → { offre, best } ou { erreur }. */
  function construireOffre(c) {
    var prog = c.prog, l = c.l, n = c.n, n2 = c.n2, o0 = c.o0, oN = c.oN, tx = c.tx, ajd0 = c.ajd0;
    var nivU = niveauBmw(l[2]);
    if (niveauBmw(n.txt) !== nivU || (n.serie && n.serie !== l[1])) return { erreur: 'Le neuf comparé doit être comparable : même série et même niveau (' + NOM_NIVEAU[nivU] + '). Une M ou une M Performance ne se compare pas à une BMW ordinaire.' };
    if (!memeCorps(l[2], n.txt)) return { erreur: 'Le neuf comparé doit avoir la même carrosserie (' + corpsDe(l[2]).replace('gran', 'Gran Coupé') + ' ici, ' + corpsDe(n.txt).replace('gran', 'Gran Coupé') + ' pour le neuf).' };
    if (!n2) return { erreur: 'Entrez le PDSF du neuf du manufacturier.' };
    if (nombre(o0.prix) === null) return { erreur: 'Entrez le prix de vente.' };
    var frais = nombre(o0.frais) || 0;
    var lignes = prog.termes.map(function (t) { var u = calculerTerme(prog, l, t, o0); return { u: u, n: u.offert ? locationNeuf(c.progs, n2, t, o0.kmAn, oN, tx, ajd0) : { offert: false } }; });
    var best = meilleurTerme(lignes);
    if (!lignes.some(function (x) { return x.n && x.n.offert; })) return { erreur: 'Le programme de location du mois de BMW ne couvre pas le neuf comparable (' + [n2.annee, n2.modele, n2.version].filter(Boolean).join(' ') + ') : pas d\'offre pour ce véhicule tant que BMW n\'a pas de programme pour ce modèle.' };
    if (!best || best.ec < 1) return { erreur: 'Le neuf n\'est pas plus cher que l\'occasion : rien à mettre en valeur sur le site.' };
    var u = best.x.u, nn = best.x.n, prg = nn.prog || {};
    var regleDe = function (x) { return (x.regle && (x.regle.libelle || x.regle.code)) || ''; };
    /* Le neuf comparé à une durée, tel que le serveur le garde (prix null = au PDSF). */
    var neufDe = function (q) { return { prix: oN.prix === null ? null : q.prix, rabais: q.rabais || 0, luxe: r2(q.luxe || 0), taux: q.taux, residuelPct: q.residuelPct, residuel: r2(q.residuel), kmAn: q.kmAn,
      avantTaxes: r2(q.avantTaxes), taxes: r2(q.taxes), mensualite: r2(q.mensualite), interpole: !!q.interpole }; };
    var ver = joli(l[2]); if (ver.toUpperCase().indexOf(String(l[1]).toUpperCase() + ' ') === 0) ver = ver.slice(String(l[1]).length + 1);
    var progFin = /^\d{4}-\d{2}-\d{2}$/.test(String(prg.fin || '')) ? prg.fin : finMoisIso(prg.mois || ajd0);
    var nf = neufDe(nn);
    nf.source = n.manuf ? 'manufacturier' : 'stock'; nf.vin = n.vin || ''; nf.stock = n.stock || ''; nf.titre = [n2.annee, 'BMW', n2.modele, n2.version].filter(Boolean).join(' ');
    nf.annee = n2.annee; nf.modele = n2.modele; nf.version = n2.version; nf.pdsf = n2.prix; nf.frais = frais;
    nf.programme = [prg.modele, prg.version].filter(Boolean).join(' ') + (prg.par ? ' (' + String(prg.par).replace(/\s*\(automatique\)\s*$/, '') + ')' : ''); nf.progFin = progFin;
    var offre = {
      vin: c.vin, stock: c.stock || '', annee: l[0], titre: libelleLigne(l), modele: nomSerie(l[1]), version: ver, ligne: l[2],
      km: nombre(o0.km), cpo: !!o0.cpo, prix: nombre(o0.prix), frais: frais, comptant: 0,
      terme: u.terme, kmAn: o0.kmAn, taux: u.taux, regle: regleDe(u), residuel: r2(u.residuel), tx: tx,
      avantTaxes: r2(u.avantTaxes), taxes: r2(u.taxes), mensualite: r2(u.mensualite), valideAuProg: (prog.valideAu || ''),
      neuf: nf,
      termes: lignes.filter(function (x) { return x.u.offert && x.u.avantTaxes !== undefined && x.n.offert; }).map(function (x) {
        return { terme: x.u.terme, u: r2(x.u.avantTaxes), n: r2(x.n.avantTaxes), ut: x.u.taux, ur: r2(x.u.residuel), ug: regleDe(x.u), nd: neufDe(x.n) };
      })
    };
    /* Le plus petit paiement (une autre durée), avec tout ce qu'il faut pour ses mentions. */
    var bas = plusBasTerme(lignes, u.terme);
    if (bas) {
      var bu = bas.u, bn = neufDe(bas.n); delete bn.luxe;
      offre.plusBas = { terme: bu.terme, taux: bu.taux, regle: regleDe(bu), residuel: r2(bu.residuel), avantTaxes: r2(bu.avantTaxes), taxes: r2(bu.taxes), mensualite: r2(bu.mensualite), neuf: bn };
    }
    return { offre: offre, best: best };
  }
  /** L'offre pour le site : 0 $ comptant, la durée de la plus grosse économie (avant taxes). { offre, best } ou { erreur }. */
  VueLocation.prototype.offreCalculee = function () {
    var prog = this.prog(), d = this.neufData, n = this.neufChoisi().n, l = this.ligne;
    if (!prog || !l || !d) return { erreur: 'Choisissez la version et le neuf à comparer.' };
    if (!n) {
      var nivU = niveauBmw(l[2]), liste0 = this.neufChoisi().liste || [];
      return { erreur: liste0.some(function (x) { return x.meme; }) ? 'Choisissez le neuf à comparer.'
        : 'Aucun BMW neuf comparable (' + nomSerie(l[1]) + ', ' + NOM_NIVEAU[nivU] + ') dans nos neufs ni au programme du mois de BMW : pas d\'offre pour ce véhicule.' };
    }
    return construireOffre({ prog: prog, progs: d.progs, l: l, n: n, n2: this.neufCalcul(n), o0: Object.assign({}, this.o, { comptant: 0, ps: '' }), oN: this.neufSaisie(n, 0), tx: taxePct(prog),
      ajd0: (this.rep && this.rep.aujourdhui) || ajd(), vin: this.vinCourant, stock: (this.inv && this.inv.stock) || '' });
  };
  /** 21 nov. (Maxime : « ça doit être plus simple pour la publication des véhicules en location ») : l'offre d'un véhicule SANS
      l'ouvrir dans le calculateur. src = { vin, stock, annee, modele, version, nom, km, prix } (un véhicule de notre stock sur le
      site) — et, pour une offre déjà faite : { ligne, cpo, kmAn, frais, regle, neuf } (les mêmes choix qu'à l'origine).
      La version doit être sûre (sinon aPreparer : on passe par le calculateur, où une personne la confirme) ; le neuf est le
      comparable le plus proche qui a un PDSF. → { offre, best } ou { erreur, aPreparer, attente }. */
  VueLocation.prototype.offrePour = function (src) {
    var prog = this.prog(), d = this.neufData;
    if (!prog || !d) return { erreur: 'Le programme et nos neufs ne sont pas encore lus.', attente: true };
    var annee = parseInt(src.annee, 10) || anneeDe(src.nom), l = null;
    if (src.ligne) l = prog.grille.filter(function (g) { return g[0] === annee && g[2] === src.ligne; })[0] || null;
    if (!l) {
      var nomNu = String(src.nom || '').replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\bbmw\b/ig, ' ').replace(/\s+/g, ' ').trim();
      var t = trouver(prog, { annee: annee, marque: 'BMW', modele: src.modele || nomNu, version: src.version || (src.modele ? nomNu : '') });
      if (!t.choix || !t.sur) return { erreur: t.horsProgramme ? t.raison : (t.raison || 'Version à confirmer.'), aPreparer: !t.horsProgramme, horsProgramme: !!t.horsProgramme };
      l = t.choix;
    }
    if (!(nombre(src.prix) > 0)) return { erreur: 'Pas de prix sur le site.' };
    if (nombre(src.km) === null) return { erreur: 'Kilométrage inconnu : passez par le calculateur.', aPreparer: true };
    var cpo = src.cpo !== undefined ? !!src.cpo : !!this.o.cpo, kmAn = nombre(src.kmAn) || nombre(this.o.kmAn) || prog.kmAn.std;
    var frais = src.frais !== undefined && src.frais !== null ? src.frais : this.o.frais;
    /* iX rachetée de BMW FS à la valeur comptable nette : seulement si l'offre d'origine avait pris cette règle. */
    var ixNbv = !!(src.regle && (prog.taux || []).some(function (r) { return r.ixNbv && (r.libelle === src.regle || r.code === src.regle); }));
    var o0 = { km: src.km, kmAn: kmAn, prix: src.prix, frais: frais, comptant: 0, cpo: cpo, ixNbv: ixNbv };
    /* Le neuf : celui de l'offre d'origine s'il est encore comparable, sinon le comparable le plus proche qui a un PDSF. */
    var liste = procheNeuf(d.cands.concat(d.manuf || []), l).filter(function (x) { return x.meme; }), sn = src.neuf, n = null, n2 = null, prixNeuf = null;
    var pareil = function (a, b) { return String(a || '').toLowerCase().trim() === String(b || '').toLowerCase().trim(); };
    if (sn) liste.forEach(function (x) {
      if (n) return; var m = x.n;
      if (sn.vin ? m.vin === sn.vin : (m.manuf && pareil(m.modele, sn.modele) && pareil(m.version, sn.version) && (Number(m.annee) || 0) === (Number(sn.annee) || 0))) {
        n = m; n2 = m.prix ? m : (sn.pdsf > 5000 ? Object.assign({}, m, { prix: Math.round(sn.pdsf), pdsfTape: true }) : null);
        if (sn.prix > 0 && m.prix) prixNeuf = sn.prix;   /* le prix de vente du neuf entré à l'origine */
        if (!n2) n = null;
      }
    });
    if (!n) { var c0 = liste.filter(function (x) { return x.n.prix > 0; })[0]; if (c0) { n = c0.n; n2 = c0.n; prixNeuf = null; } }
    if (!n) return { erreur: liste.length ? 'Le neuf comparable n\'a pas de PDSF connu : passez par le calculateur pour l\'entrer.' : 'Aucun BMW neuf comparable (' + nomSerie(l[1]) + ', ' + NOM_NIVEAU[niveauBmw(l[2])] + ') dans nos neufs ni au programme du mois.', aPreparer: liste.length > 0 };
    return construireOffre({ prog: prog, progs: d.progs, l: l, n: n, n2: n2, o0: o0, oN: { prix: prixNeuf, frais: frais, comptant: 0 }, tx: taxePct(prog),
      ajd0: (this.rep && this.rep.aujourdhui) || ajd(), vin: String(src.vin || '').toUpperCase(), stock: src.stock || '' });
  };
  /** Ce qu'il faut pour refaire une offre de la liste : ses choix d'origine, le prix et le km du site d'aujourd'hui. */
  VueLocation.prototype.srcOffre = function (o) {
    var x = o.d || {}, c = ((this.offres && this.offres.candidats) || []).filter(function (z) { return z.vin === o.vin; })[0];
    return { vin: o.vin, stock: x.stock || o.stock || '', annee: x.annee, modele: x.modele, version: x.version, nom: x.titre, ligne: x.ligne,
      km: c && c.km > 0 ? c.km : x.km, prix: o.prixSite > 0 ? o.prixSite : (c && c.prix > 0 ? c.prix : x.prix), cpo: !!x.cpo, kmAn: x.kmAn, frais: x.frais, regle: x.regle, neuf: x.neuf };
  };
  /** L'envoi d'une offre au serveur (ajout ou mise à jour). */
  VueLocation.prototype.envoyerOffre = function (x) {
    return A.post({ action: 'offresLocationAjouter', compagnie: 'BMW', offre: x }, { delai: 90000 }).then(function (r) {
      if (r && r.vehicules && !r.id) throw new Error('Le script n\'est pas à jour : déployez la version qui contient OffresLocation.gs.');
      A.verifier(r);
      return r;
    });
  };
  /** La page du site se met-elle à jour toute seule ? (gabarit du 21 nov., publié une fois avec le favori) */
  VueLocation.prototype.pageAuto = function () { var o = this.offres; return !!(o && o.publie && o.publie.auto); };
  VueLocation.prototype.messageAjout = function (r) {
    var px = r && r.offre && r.offre.d && r.offre.d.prix;
    return (r && r.nouveau ? 'Offre ajoutée' : 'Offre mise à jour') + (r && r.ajustee && px ? ' au prix du site (' + argent(px, 0) + ')' : '')
      + (this.pageAuto() ? ' : elle paraît sur bmwsherbrooke.com d\'ici 10 minutes.' : '. La page du site changera à sa prochaine publication avec le favori.');
  };
  /** Refait plusieurs offres l'une après l'autre (nouveau mois, offres d'avant le 21 nov.) : { refaites, echecs: [{ o, raison }] }. */
  VueLocation.prototype.recalculerOffres = function (offres, surEtape) {
    var self = this, bilan = { refaites: 0, echecs: [] }, i = 0;
    self.recalcEchecs = self.recalcEchecs || {};
    var suivant = function () {
      if (i >= offres.length) return Promise.resolve(bilan);
      var o = offres[i++], c = self.offrePour(self.srcOffre(o));
      if (surEtape) surEtape(i, offres.length);
      if (c.erreur) { bilan.echecs.push({ o: o, raison: c.erreur }); self.recalcEchecs[o.vin] = c.erreur; return suivant(); }
      return self.envoyerOffre(c.offre).then(function () { bilan.refaites++; delete self.recalcEchecs[o.vin]; }, function (e) { var t = A.erreurTexte(e); bilan.echecs.push({ o: o, raison: t }); self.recalcEchecs[o.vin] = t; }).then(suivant);
    };
    return suivant();
  };
  VueLocation.prototype.ajouterOffre = function () {
    var self = this, c = this.offreCalculee();
    if (c.erreur) { A.toast(c.erreur, 'attention'); return; }
    var x = c.offre, nf = x.neuf, eco = Math.floor(nf.avantTaxes - x.avantTaxes);
    var gros = function (val, lib) { return h('div.lbm-ofl-gros', [h('div.v', { text: val }), h('div.l', { text: lib })]); };
    var corps = h('div.lbm-ofl-apercu', [
      h('div.lbm-veh-titre', { text: x.titre }),
      h('div.lbm-veh-sous', { text: [kmTxt(x.km), x.stock ? '# stock ' + x.stock : '', x.cpo ? 'certifié' : 'non certifié', x.terme + ' mois · ' + A.fmtNombre(x.kmAn) + ' km par année'].filter(Boolean).join(' · ') }),
      h('div.lbm-ofl-gros-ligne', [gros('0 $', 'comptant'), gros(argent(x.avantTaxes, 2), 'par mois, avant taxes'), gros(argent(eco, 0), 'd\'économie par mois')]),
      x.plusBas ? h('p', [h('b', { text: 'Plus petit paiement : ' + argent(x.plusBas.avantTaxes, 2) + ' par mois sur ' + x.plusBas.terme + ' mois' }),
        ' (taux ' + pct(x.plusBas.taux) + ' ; neuf comparé : ' + argent(x.plusBas.neuf.avantTaxes, 2) + ' par mois). Montré sur la page sous le paiement, avec ses mentions.']) : null,
      h('p', { text: 'Neuf comparé : ' + nf.titre + (nf.source === 'manufacturier' ? ' (manufacturier, pas en stock)' : '') + ' — ' + argent(nf.avantTaxes, 2) + ' par mois avant taxes, 0 $ comptant, ' + x.terme + ' mois (taux ' + pct(nf.taux) + ', résiduel ' + pct(nf.residuelPct, 0) + ' du PDSF).' }),
      (this.trouve && !this.trouve.sur && !this.choixManuel) ? h('div.lbm-avis.ambre', { text: 'Version devinée d\'après le NIV : ' + x.titre + '. Vérifiez-la dans « Version dans la grille de BMW FS » (section 1) avant d\'ajouter l\'offre.' }) : null,
      (nombre(this.o.comptant) || 0) ? h('div.lbm-avis.ambre', { text: 'La page du site est toujours à 0 $ comptant : l\'offre est calculée sans le comptant de la section 2.' }) : null,
      nf.kmAn && nf.kmAn !== x.kmAn ? h('div.lbm-avis.ambre', { text: 'Le programme du neuf n\'offre pas ' + A.fmtNombre(x.kmAn) + ' km par année : le neuf est comparé à ' + A.fmtNombre(nf.kmAn) + ' km (dit dans les mentions de la page).' }) : null,
      c.offre.termes.length > 1 ? h('p.doux', { text: 'Durée choisie : la plus grosse économie (' + c.offre.termes.map(function (t) { return t.terme + ' mois : ' + argent(Math.max(0, Math.floor(t.n - t.u)), 0); }).join(' · ') + ').' }) : null,
      h('p.doux', { text: this.pageAuto() ? 'L\'offre paraît sur bmwsherbrooke.com d\'ici 10 minutes. Son paiement suivra ensuite le prix affiché sur le site, tout seul.'
        : 'L\'offre va dans la liste « Offres du site ». Son paiement suivra ensuite le prix affiché sur le site, tout seul.' })
    ]);
    A.modale({ titre: 'Offre pour bmwsherbrooke.com', corps: corps, proteger: false, boutons: [{ texte: 'Annuler' }, { texte: 'Ajouter aux offres du site', classe: 'primaire', action: function () {
      return self.envoyerOffre(x).then(function (r) {
        A.toast(self.messageAjout(r), 'ok');
        self.chargerOffres(true);
        return true;
      }).catch(function (e) { A.toast(A.erreurTexte(e), 'erreur'); return false; });
    } }] });
  };
  /** La page telle qu'elle paraîtra (nouvelle fenêtre, grille Bootstrap comme le site). */
  function apercuPage(html) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aperçu — offres de location</title>'
      + '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@4.6.2/dist/css/bootstrap.min.css">'
      + '<style>body{font-family:Arial,Helvetica,sans-serif;color:#262626;background:#fff}.amx-entete{height:64px;background:#000;color:#fff;display:flex;align-items:center;padding:0 24px;font-weight:bold}</style></head><body>'
      + '<div class="amx-entete">bmwsherbrooke.com — aperçu de la page des offres</div><div class="container" style="max-width:1290px"><div class="ckeditorWrapper responsive-editor">' + html + '</div></div></body></html>';
    var u = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
    var w = window.open(u, '_blank');
    if (!w) A.toast('La fenêtre d\'aperçu a été bloquée par le navigateur.', 'attention');
    setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) {} }, 60000);
  }
  /** Une offre de la liste doit-elle être refaite par la page ? (nouveau mois, offre d'avant le suivi automatique des prix, taxe de luxe) */
  function aRecalculerOffre(o) {
    if (!o) return false;
    if (o.complet === false) return true;
    return (o.problemes || []).some(function (t) { return /recalculez|échue/i.test(t); });
  }
  /** 21 nov. : chaque véhicule de notre stock arrive avec son offre déjà calculée — « Ajouter » la met sur la page, en un clic. */
  VueLocation.prototype.sectionCandidats = function (d, m, redessiner) {
    var self = this, sec = h('div.lbm-ofl-section', [h('h3', 'Ajouter un véhicule')]), cands = d.candidats;
    if (!Array.isArray(cands)) {
      sec.appendChild(h('div.lbm-avis.ambre', { text: 'La liste de nos BMW sur le site demande la nouvelle version du script : redéployez-le. En attendant, choisissez un véhicule avec « Nos BMW », entrez son km et son prix, puis « Ajouter aux offres du site » sous la comparaison avec le neuf.' }));
      sec.appendChild(h('button.btn.petit', { type: 'button', text: 'Nos BMW', onclick: function () { m.fermer(); self.ouvrirListe('stock'); } }));
      return sec;
    }
    var libres = cands.filter(function (c) { return !c.offre; });
    if (!libres.length) { sec.appendChild(h('p.lbm-vide', { text: cands.length ? 'Toutes nos BMW d\'occasion qui sont sur bmwsherbrooke.com avec un prix et une photo sont déjà offertes.' : 'Aucune BMW d\'occasion de notre stock n\'est sur bmwsherbrooke.com avec un prix et une photo (le site est relu chaque matin).' })); return sec; }
    if (!this.prog() || !this.neufData) { sec.appendChild(A.chargeur('Calcul des offres possibles', { compact: true })); return sec; }
    var plein = (d.offres || []).length >= (d.max || 12);
    sec.appendChild(h('p.doux', { text: 'Nos BMW d\'occasion en stock et sur bmwsherbrooke.com. Chaque offre est déjà calculée : 0 $ comptant, km et prix du site, durée de la plus grosse économie face au neuf comparable — '
      + (this.o.cpo ? 'certifié' : 'non certifié') + ', ' + A.fmtNombre(nombre(this.o.kmAn) || 24000) + ' km par année' + (nombre(this.o.frais) ? ', frais de ' + argent(nombre(this.o.frais), 0) : '') + ' (les réglages du calculateur). « Ajouter » la met sur la page.'
      + (plein ? ' La page a déjà ses ' + (d.max || 12) + ' offres : retirez-en une pour en ajouter.' : '') }));
    /* Les offres possibles d'abord, puis celles à préparer dans le calculateur, puis celles sans offre. */
    var lignes = libres.map(function (c, i) {
      var r = self.offrePour({ vin: c.vin, stock: c.stock, annee: c.annee, modele: c.modele, version: c.version, nom: c.nom, km: c.km, prix: c.prix });
      return { c: c, r: r, rang: r.offre ? 0 : r.aPreparer ? 1 : 2, i: i };
    }).sort(function (a, b) { return (a.rang - b.rang) || (a.i - b.i); });
    var rech = h('input.saisie', { type: 'search', placeholder: 'Modèle, année, # stock ou fin du NIV', 'aria-label': 'Chercher un véhicule', value: this.candsQ || '' });
    var lst = h('div.lbm-ofl-liste.lbm-ofl-cands');
    var dessiner = function () {
      A.vider(lst);
      var q = rech.value.trim(), n = 0;
      self.candsQ = q;
      lignes.forEach(function (li) {
        var c = li.c, r = li.r;
        if (q && !(A.correspond ? A.correspond([String(c.nom || ''), String(c.stock || ''), String(c.vin || ''), String(c.annee || ''), String(c.modele || ''), String(c.version || '')], q) : (c.nom + ' ' + c.stock + ' ' + c.vin).toLowerCase().indexOf(q.toLowerCase()) >= 0)) return;
        n++;
        var ph = h('div.lbm-ofl-photo'); if (c.photo) ph.appendChild(h('img', { src: c.photo, alt: '', loading: 'lazy' })); else ph.innerHTML = ICONE_AUTO();
        var ckC = null;
        if (r.offre) {
          ckC = h('input', { type: 'checkbox', title: 'Cocher pour ajouter plusieurs véhicules d\'un coup', 'aria-label': 'Choisir ce véhicule', style: { marginRight: '8px', verticalAlign: 'middle' } });
          ckC.checked = !!self.candSel[c.vin];
          ckC.addEventListener('change', function () { if (ckC.checked) self.candSel[c.vin] = true; else delete self.candSel[c.vin]; majSel(); });
        }
        var txt = [h('div.lbm-veh-titre', [ckC, h('span', { text: c.nom || c.vin })]),
          h('div.lbm-veh-sous', { text: [c.stock ? '# stock ' + c.stock : '', kmTxt(c.km), argent(c.prix, 0) + ' sur le site', (c.jours !== null && c.jours !== undefined) ? c.jours + ' j en stock' : ''].filter(Boolean).join(' · ') })];
        var actions = [];
        if (r.offre) {
          var x = r.offre, eco = Math.floor(x.neuf.avantTaxes - x.avantTaxes);
          txt.push(h('div.lbm-ofl-chiffres', [h('b', { text: argent(x.avantTaxes, 2) + ' par mois avant taxes' }), h('b.eco', { text: argent(eco, 0) + ' de moins par mois que le neuf' }), h('span', { text: x.terme + ' mois, 0 $ comptant' })]));
          txt.push(h('div.lbm-veh-sous', { text: 'Version : ' + String(x.titre || '').replace(/^\d{4} BMW /, '') + ' · neuf comparé : ' + x.neuf.titre + (x.neuf.source === 'manufacturier' ? ' (manufacturier)' : '') }));
          actions.push(h('button.btn.petit.primaire', { type: 'button', text: 'Ajouter', disabled: plein, title: plein ? (d.max || 12) + ' offres au plus sur la page' : 'Mettre cette offre sur la page du site', onclick: function (e) {
            var b = e.currentTarget; b.disabled = true; b.textContent = 'Ajout…';
            self.envoyerOffre(x).then(function (rr) { A.toast(self.messageAjout(rr), 'ok'); return self.chargerOffres(true); }).then(function () { redessiner(); return self.apresAjoutD2c([c.vin], redessiner); })
              .catch(function (er) { b.disabled = false; b.textContent = 'Ajouter'; A.toast(A.erreurTexte(er), 'erreur'); });
          } }));
          actions.push(h('button.btn.petit.fantome', { type: 'button', text: 'Ajuster', title: 'Ouvrir ce véhicule dans le calculateur (autre version, autre neuf, km par année…)', onclick: function () { m.fermer(); self.preparerOffre(c); } }));
        } else {
          txt.push(h('div.lbm-veh-sous', { text: (r.aPreparer ? 'À préparer dans le calculateur : ' : 'Pas d\'offre : ') + r.erreur }));
          if (r.aPreparer) actions.push(h('button.btn.petit', { type: 'button', text: 'Préparer l\'offre', onclick: function () { m.fermer(); self.preparerOffre(c); } }));
        }
        if (c.lien) actions.push(h('a.btn.petit.fantome', { href: c.lien, target: '_blank', rel: 'noopener', text: 'Fiche du site' }));
        lst.appendChild(h('div.lbm-ofl-ligne', [ph, h('div.lbm-ofl-txt', txt), h('div.lbm-ofl-actions', actions)]));
      });
      if (!n) lst.appendChild(h('p.lbm-vide', { text: 'Aucun véhicule ne répond à « ' + q + ' ».' }));
    };
    /* 14 déc. (soir), Maxime : « je veux sélectionner plusieurs véhicules en même temps pour calculer la location et les ajouter à la
       page ». Chaque offre est déjà calculée ; « Ajouter la sélection » les ajoute l'une après l'autre, puis envoie le paiement dans le
       titre et la description de leurs fiches D2C (extension 3.4). */
    if (!this.candSel) this.candSel = {};
    var restant = Math.max(0, (d.max || 12) - (d.offres || []).length);
    var possibles = lignes.filter(function (li) { return !!li.r.offre; });
    var bSelTout = h('button.btn.petit.fantome', { type: 'button' }), bSelAj = h('button.btn.petit.primaire', { type: 'button' });
    var majSel = function () {
      var n = possibles.filter(function (li) { return self.candSel[li.c.vin]; }).length;
      bSelAj.textContent = 'Ajouter la sélection (' + n + ')' + (extD2cOk() ? ' + D2C' : '');
      bSelAj.disabled = !n || n > restant || !!self.candOccupe;
      bSelAj.title = n > restant ? 'La page a de la place pour ' + restant + ' offre' + (restant > 1 ? 's' : '') + ' de plus' : 'Ajoute les offres cochées à la page, puis met le paiement dans le titre et la description de leurs fiches D2C';
      bSelTout.textContent = n && n === Math.min(possibles.length, restant) ? 'Tout décocher' : 'Tout cocher';
      bSelTout.disabled = !possibles.length || !restant || !!self.candOccupe;
    };
    bSelTout.addEventListener('click', function () {
      var n = possibles.filter(function (li) { return self.candSel[li.c.vin]; }).length;
      if (n && n === Math.min(possibles.length, restant)) self.candSel = {};
      else { self.candSel = {}; possibles.slice(0, restant).forEach(function (li) { self.candSel[li.c.vin] = true; }); }
      dessiner(); majSel();
    });
    bSelAj.addEventListener('click', function () {
      var choisis = possibles.filter(function (li) { return self.candSel[li.c.vin]; });
      if (!choisis.length || choisis.length > restant) return;
      self.candOccupe = true; majSel();
      var faits = [], echecs = [], i = 0, tkAjout = null;
      var suivant = function () {
        if (i >= choisis.length) return Promise.resolve();
        var li = choisis[i++]; if (tkAjout) { tkAjout.faits = i; A.taches.maj(tkAjout); }
        bSelAj.textContent = 'Ajout ' + i + ' / ' + choisis.length + '…';
        return self.envoyerOffre(li.r.offre).then(function () { faits.push(li.c.vin); delete self.candSel[li.c.vin]; },
          function (er) { echecs.push((li.c.stock ? '# ' + li.c.stock : li.c.vin) + ' : ' + A.erreurTexte(er)); }).then(suivant);
      };
      var suivi = A.taches.suivre('locationAjout', { titre: 'Location BMW — ajout d\'offres', total: choisis.length, page: location.hash }, function (tk) { tkAjout = tk; return suivant(); });
      if (!suivi) { self.candOccupe = false; majSel(); return; }
      suivi.then(function () {
        self.candOccupe = false;
        var pl = faits.length > 1 ? 's' : '';
        A.toast(faits.length + ' offre' + pl + ' ajoutée' + pl + ' à la page' + (echecs.length ? ' ; ' + echecs.length + ' en erreur (' + echecs[0] + ').' : '.'), echecs.length ? 'attention' : 'ok');
        return self.chargerOffres(true);
      }).then(function () { redessiner(); return self.apresAjoutD2c(faits, redessiner); })
        .catch(function (er) { self.candOccupe = false; majSel(); A.toast(A.erreurTexte(er), 'erreur'); });
    });
    if (possibles.length) sec.appendChild(h('div.lbm-ofl-boutons', [bSelTout, bSelAj,
      h('span.doux', { text: restant ? 'Place pour ' + restant + ' offre' + (restant > 1 ? 's' : '') + ' de plus sur la page.' : 'La page est pleine.' })]));
    rech.addEventListener('input', dessiner);
    sec.appendChild(rech); sec.appendChild(lst); dessiner(); majSel();
    return sec;
  };
  /* ======================= Fiches D2C (14 déc. 2026) — extension « Automax ← Imports » 3.4 et plus =======================
     Maxime : « pour les offres au site il faut pouvoir en envoyer plusieurs à la fois ». Chaque offre cochée va dans sa fiche de
     l'admin D2C : « - Location 654 $/mois | Lease $654/mo » à la fin du titre (un seul titre chez D2C) et un paragraphe de location au
     début des descriptions française et anglaise. L'extension ouvre la fiche par # stock, remplace le paragraphe (jamais en double),
     enregistre et relit. Le texte reste en windows-1252 (D2C enlève le tiret long et les espaces insécables). Mémoire de ce qui a été
     envoyé : localStorage amx_d2c_loc_v1 (par navigateur) — sert à dire « fiche D2C pas à jour » quand le paiement change. */
  var D2C_MEMO = 'amx_d2c_loc_v1', EXT_D2C_MIN = [3, 4, 0];
  var MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function extVersion() { try { return document.documentElement.getAttribute('data-amx-ext') || ''; } catch (e) { return ''; } }
  function extD2cOk() {
    var v = extVersion().split('.').map(function (x) { return Number(x) || 0; });
    if (!extVersion()) return false;
    for (var i = 0; i < 3; i++) { if ((v[i] || 0) !== EXT_D2C_MIN[i]) return (v[i] || 0) > EXT_D2C_MIN[i]; }
    return true;
  }
  function n1252(n, d, loc) { return Number(n).toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/[  ]/g, ' '); }
  function dateLongue(iso, en) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return '';
    var j = Number(m[3]), mo = Number(m[2]) - 1;
    return en ? MONTHS_EN[mo] + ' ' + j + ', ' + m[1] : (j === 1 ? '1er' : j) + ' ' + MOIS_LONG[mo] + ' ' + m[1];
  }
  function stockOffre(o) { var x = (o && o.d) || {}; return String(x.stock || (o && o.stock) || '').trim().toUpperCase(); }
  /** Le titre et les paragraphes à mettre dans la fiche D2C de cette offre (null : pas d'offre utilisable). */
  function textesD2c(o) {
    var x = (o && o.d) || {}, stock = stockOffre(o), p = Number(x.avantTaxes);
    if (!stock || !(p > 0) || !x.terme) return null;
    var r = Math.round(p), km = Number(x.kmAn) || 24000, taux = Number(x.taux), prix = Number(x.prix), ok = function (v) { return v !== null && v !== undefined && v !== '' && !isNaN(v); };
    return {
      stock: stock,
      suffixe: 'Location ' + n1252(r, 0, 'fr-CA') + ' $/mois | Lease $' + n1252(r, 0, 'en-CA') + '/mo',
      fr: 'LOCATION : ' + n1252(p, 2, 'fr-CA') + ' $ par mois avant taxes, 0 $ comptant, ' + x.terme + ' mois, ' + n1252(km, 0, 'fr-CA') + ' km par année'
        + (ok(x.taux) ? ', taux de ' + n1252(taux, 2, 'fr-CA') + ' %' : '') + (prix > 0 ? ', prix de vente de ' + n1252(prix, 0, 'fr-CA') + ' $' : '')
        + '. Offre de BMW Services Financiers' + (x.valideAu ? ' valide jusqu\'au ' + dateLongue(x.valideAu) : '') + ', sous réserve de l\'approbation du crédit.',
      en: 'LEASE: $' + n1252(p, 2, 'en-CA') + ' per month before taxes, $0 down, ' + x.terme + ' months, ' + n1252(km, 0, 'en-CA') + ' km per year'
        + (ok(x.taux) ? ', ' + n1252(taux, 2, 'en-CA') + '% rate' : '') + (prix > 0 ? ', selling price of $' + n1252(prix, 0, 'en-CA') : '')
        + '. BMW Financial Services offer' + (x.valideAu ? ' valid until ' + dateLongue(x.valideAu, true) : '') + ', on approved credit.'
    };
  }
  function sigD2c(t) { return t ? t.suffixe + '|' + t.fr + '|' + t.en : ''; }
  function lireMemoD2c() { try { return JSON.parse(localStorage.getItem(D2C_MEMO) || '{}') || {}; } catch (e) { return {}; } }
  function ecrireMemoD2c(m) { try { localStorage.setItem(D2C_MEMO, JSON.stringify(m)); } catch (e) {} }
  /** ajour : la fiche a ce texte-là ; vieux : envoyé, mais l'offre a changé depuis ; jamais ; impossible (pas de paiement). */
  VueLocation.prototype.etatD2c = function (o) {
    var t = textesD2c(o); if (!t) return { t: null, etat: 'impossible' };
    var m = lireMemoD2c()[t.stock];
    return { t: t, etat: !m ? 'jamais' : m.sig === sigD2c(t) ? 'ajour' : 'vieux', le: m && m.le };
  };
  VueLocation.prototype.choisiD2c = function (o) {
    var e = this.etatD2c(o); if (!e.t) return false;
    var c = (this.d2cChoix || {})[o.vin];
    return c === undefined ? e.etat !== 'ajour' : !!c;
  };
  VueLocation.prototype.barreD2c = function (offres, redessiner) {
    var self = this, box = h('div.lbm-ofl-section.lbm-d2c', [h('h3', 'Fiches D2C des véhicules')]);
    if (!this.d2cChoix) this.d2cChoix = {};
    var choisies = function () { return offres.filter(function (o) { return self.choisiD2c(o); }); };
    var etats = offres.map(function (o) { return self.etatD2c(o).etat; });
    var nb = function (e) { return etats.filter(function (x) { return x === e; }).length; };
    box.appendChild(h('p.doux', { text: 'Chaque véhicule coché reçoit dans sa fiche de l\'admin D2C « - Location … $/mois | Lease $…/mo » à la fin du titre et un paragraphe de location au début des descriptions française et anglaise (paiement, 0 $ comptant, durée, km, taux, prix, date de fin). Le texte est remplacé, jamais ajouté en double. « Enlever de D2C » le retire. ' + (nb('ajour') ? nb('ajour') + ' fiche' + (nb('ajour') > 1 ? 's' : '') + ' déjà à jour (décochée' + (nb('ajour') > 1 ? 's' : '') + ').' : '') }));
    if (nb('vieux')) box.appendChild(h('div.lbm-avis.ambre', { text: nb('vieux') + ' fiche' + (nb('vieux') > 1 ? 's' : '') + ' D2C pas à jour : le paiement ou le prix a changé depuis l\'envoi. Elles sont cochées : « Envoyer à D2C » les remet à jour.' }));
    if (!extD2cOk()) {
      box.appendChild(h('div.lbm-avis.ambre', { text: extVersion()
        ? 'L\'extension Chrome « Automax ← Imports » de ce Chrome est la ' + extVersion() + ' : il faut la 3.4 ou plus. Dans chrome://extensions, cliquez « Actualiser » sur l\'extension, puis rechargez cette page.'
        : 'Il faut l\'extension Chrome « Automax ← Imports » (3.4 ou plus) dans ce Chrome pour envoyer aux fiches D2C. Une fois installée, rechargez cette page.' }));
    }
    var bTout = h('button.btn.petit.fantome', { type: 'button' }), bEnv = h('button.btn.petit.primaire', { type: 'button' }), bEnl = h('button.btn.petit.fantome', { type: 'button' });
    this.majBarreD2c = function () {
      var n = choisies().length, occ = !!self.d2cOccupe, ext = extD2cOk(), possibles = offres.filter(function (o) { return !!textesD2c(o); }).length;
      if (!occ) bEnv.textContent = 'Envoyer à D2C (' + n + ')';
      bEnv.disabled = !n || occ || !ext;
      bEnl.textContent = 'Enlever de D2C (' + n + ')'; bEnl.disabled = !n || occ || !ext;
      bTout.textContent = n && n === possibles ? 'Tout décocher' : 'Tout cocher'; bTout.disabled = occ || !possibles;
    };
    bTout.addEventListener('click', function () {
      var tous = choisies().length !== offres.filter(function (o) { return !!textesD2c(o); }).length;
      offres.forEach(function (o) { self.d2cChoix[o.vin] = tous; });
      redessiner();
    });
    bEnv.addEventListener('click', function (e) { self.envoyerD2c(choisies(), false, redessiner, e.currentTarget); });
    bEnl.addEventListener('click', function (e) {
      var l = choisies(), b = e.currentTarget;
      A.confirmer('Enlever le texte de location de D2C ?', l.length + ' fiche' + (l.length > 1 ? 's' : '') + ' D2C : le « - Location … » du titre et le paragraphe de location des descriptions seront enlevés. Les offres restent sur la page des offres.', { ok: 'Enlever', danger: true })
        .then(function (oui) { if (oui) self.envoyerD2c(l, true, redessiner, b); });
    });
    box.appendChild(h('div.lbm-ofl-boutons', [bTout, bEnv, bEnl]));
    var bi = this.d2cBilan;
    if (bi && (bi.erreur || bi.ko.length || bi.avis.length)) {
      box.appendChild(h('div.lbm-avis.' + (bi.erreur || bi.ko.length ? 'rouge' : 'ambre'), [
        bi.erreur ? h('div', { text: 'Envoi à D2C arrêté : ' + bi.erreur + '.' }) : null,
        bi.ko.length || bi.avis.length ? h('ul', bi.ko.map(function (r) { return h('li', { text: '# ' + r.stock + ' : ' + r.erreur + '.' }); })
          .concat(bi.avis.map(function (r) { return h('li', { text: '# ' + r.stock + ' : ' + r.avis + '.' }); }))) : null]));
    }
    this.majBarreD2c();
    return box;
  };
  /** Envoie les offres choisies à l'extension (fiches D2C). enlever = retirer le texte de location. */
  VueLocation.prototype.envoyerD2c = function (liste, enlever, apres, b) {
    var self = this;
    var items = liste.map(function (o) {
      if (enlever) { var s = stockOffre(o); return s ? { stock: s, suffixe: '', fr: '', en: '' } : null; }
      return textesD2c(o);
    }).filter(Boolean);
    if (!items.length) return Promise.resolve();
    if (!extD2cOk()) { A.toast('Il faut l\'extension Chrome « Automax ← Imports » 3.4 ou plus dans ce Chrome.', 'attention'); return Promise.resolve(); }
    if (this.d2cOccupe) { A.toast('Un envoi vers D2C est déjà en cours.', 'attention'); return Promise.resolve(); }
    var id = 'd2c' + Date.now();
    this.d2cOccupe = true; if (this.majBarreD2c) this.majBarreD2c();
    if (b) b.textContent = 'D2C : ouverture…';
    A.toast((enlever ? 'Retrait' : 'Envoi') + ' de ' + items.length + ' fiche' + (items.length > 1 ? 's' : '') + ' D2C : l\'admin D2C s\'ouvre dans un onglet en arrière-plan, laissez-le travailler.', 'info');
    return new Promise(function (res) {
      var minut = setTimeout(function () { fin({ fini: true, erreur: 'pas de réponse de l\'extension après 10 minutes' }); }, 600000);
      function ecoute(ev) {
        var d = ev.data || {};
        if (ev.source !== window || ev.origin !== location.origin || d.type !== 'amx:d2cLocationEtat' || d.id !== id) return;
        if (!d.fini) { if (b && document.body.contains(b)) b.textContent = 'D2C ' + (d.i || 0) + ' / ' + (d.n || items.length) + '…'; return; }
        fin(d);
      }
      function fin(d) {
        clearTimeout(minut); window.removeEventListener('message', ecoute); self.d2cOccupe = false;
        var rs = d.resultats || [], ok = rs.filter(function (r) { return r.ok; }), ko = rs.filter(function (r) { return !r.ok; });
        var m = lireMemoD2c();
        ok.forEach(function (r) {
          var t = items.filter(function (i) { return i.stock === r.stock; })[0];
          if (enlever) delete m[r.stock]; else if (t) m[r.stock] = { sig: sigD2c(t), le: new Date().toISOString() };
        });
        ecrireMemoD2c(m);
        if (self.d2cChoix) ok.forEach(function (r) { liste.forEach(function (o) { if (stockOffre(o) === r.stock) delete self.d2cChoix[o.vin]; }); });
        self.d2cBilan = { erreur: d.erreur || '', ko: ko, avis: rs.filter(function (r) { return r.avis; }) };
        var pl = ok.length > 1 ? 's' : '';
        A.toast(d.erreur ? 'D2C : ' + d.erreur + (ok.length ? ' (' + ok.length + ' fiche' + pl + ' faite' + pl + ' avant l\'arrêt)' : '') + '.'
          : ok.length + ' fiche' + pl + ' D2C ' + (enlever ? 'nettoyée' : 'mise') + pl + (enlever ? '' : ' à jour') + (ko.length ? ' ; ' + ko.length + ' en erreur (voir la liste).' : '. Le site de la concession suit en quelques minutes.'),
          d.erreur || ko.length ? 'attention' : 'ok');
        if (apres) apres();
        res(d);
      }
      window.addEventListener('message', ecoute);
      window.postMessage({ type: 'amx:d2cLocation', id: id, concession: 'BMW Sherbrooke', items: items }, location.origin);
    });
  };
  /** 14 déc. (soir) : les offres qu'on vient d'ajouter vont aussi dans leurs fiches D2C (titre + paragraphe FR/EN). */
  VueLocation.prototype.apresAjoutD2c = function (vins, apres) {
    if (!vins || !vins.length) return Promise.resolve();
    if (!extD2cOk()) { A.toast('Pour mettre le paiement dans le titre et la description des fiches D2C, il faut l\'extension Chrome « Automax ← Imports » 3.4 : les offres restent cochées dans « Fiches D2C ».', 'attention'); return Promise.resolve(); }
    var l = ((this.offres && this.offres.offres) || []).filter(function (o) { return vins.indexOf(o.vin) >= 0 && !!textesD2c(o); });
    return l.length ? this.envoyerD2c(l, false, apres, null) : Promise.resolve();
  };
  VueLocation.prototype.ouvrirOffres = function () {
    var self = this, corps = h('div.lbm-ofl');
    var m = A.modale({ titre: 'Offres de location sur bmwsherbrooke.com', corps: corps, large: true, classe: 'lbm-ofl-voile', proteger: false, boutons: [{ texte: 'Fermer' }] });
    var occupe = '';
    var dessiner = function () {
      if (!document.body.contains(corps)) return;
      A.vider(corps);
      var d = self.offres;
      if (!d) { corps.appendChild(A.chargeur('Lecture des offres du site', { compact: true })); return; }
      if (d.erreur) { corps.appendChild(h('div.lbm-avis.rouge', { text: d.erreur })); return; }
      var site = d.site || {}, pub = d.publie || {}, page = d.page || {}, ecrit = !!d.peutEcrire, sync = d.sync || null, auto = !!pub.auto;
      var url = (site.base || '') + (site.page || ''), offres = d.offres || [], pl = function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); };
      /* 1. Où en est la page, en une phrase */
      var etat = !offres.length ? { c: 'bleu', t: 'Aucune offre pour l\'instant.' }
        : auto ? { c: 'vert', t: 'La page de bmwsherbrooke.com se met à jour toute seule : ' + pl(page.n || 0, 'offre') + ' en ligne' + (offres.length > (page.n || 0) ? ', ' + (offres.length - (page.n || 0)) + ' à revoir plus bas' : '') + '. Un changement paraît en 10 minutes au plus.' }
        : pub.code === 404 ? { c: 'ambre', t: 'La page ' + url + ' n\'existe pas encore sur le site : créez-la dans D2C, ou corrigez son adresse (« La page du site », plus bas).' }
        : sync ? { c: 'ambre', t: 'Une dernière étape, une seule fois : publiez la page avec le favori (« La page du site », plus bas). Ensuite elle se met à jour toute seule — plus besoin du favori.' }
        : !page.n ? { c: 'bleu', t: 'Aucune offre prête : la page n\'a rien à montrer.' }
        : pub.aJour ? { c: 'vert', t: 'La page en ligne est à jour (' + pl(page.n, 'offre') + ').' }
        : pub.trouve ? { c: 'ambre', t: 'La page en ligne n\'a pas les offres d\'aujourd\'hui : publiez-la de nouveau avec le favori.' }
        : pub.code === 200 ? { c: 'ambre', t: 'La page existe mais n\'a pas encore les offres de ScanAutomax : publiez-la avec le favori.' }
        : { c: 'ambre', t: 'Page en ligne pas encore vérifiée.' };
      corps.appendChild(h('div.lbm-avis.' + etat.c, { style: { marginTop: 0 } }, [h('span', { text: etat.t })]));
      /* 2. Les prix du site, suivis tout seuls */
      var verifier = function (e, synchroniser) {
        var b = e.currentTarget; b.disabled = true;
        A.post({ action: 'offresLocationVerifier', compagnie: 'BMW', synchroniser: !!synchroniser }, { delai: 90000 }).then(function (r) {
          A.verifier(r); self.offres = r; self.offresPret = Promise.resolve(r); self.majBoutonOffres();
          if (synchroniser) { var sy = r.synchro || {}; A.toast(sy.erreur ? sy.erreur : sy.ajustees ? pl(sy.ajustees, 'offre') + ' ajustée' + (sy.ajustees > 1 ? 's' : '') + ' au prix du site.' : 'Prix vérifiés : rien à changer.', sy.erreur ? 'attention' : 'ok'); }
          dessiner();
        }).catch(function (er) { b.disabled = false; A.toast(A.erreurTexte(er), 'erreur'); });
      };
      var aRefaire = offres.filter(aRecalculerOffre);
      var toutRecalculer = function (e, liste) {
        var b = e.currentTarget, lib = b.textContent; b.disabled = true; occupe = 'recalcul';
        var suivi = A.taches.suivre('locationRecalcul', { titre: 'Location BMW — recalcul des offres', total: liste.length, page: location.hash }, function (tk) { return self.recalculerOffres(liste, function (i, n) { tk.faits = i; A.taches.maj(tk); b.textContent = 'Recalcul ' + i + ' / ' + n + '…'; }); });
        if (!suivi) { occupe = ''; b.disabled = false; return; }
        suivi.then(function (bilan) {
          occupe = '';
          A.toast(bilan.refaites ? pl(bilan.refaites, 'offre') + ' recalculée' + (bilan.refaites > 1 ? 's' : '') + (bilan.echecs.length ? ' ; ' + bilan.echecs.length + ' à revoir (voir la liste).' : '.') : 'Aucune offre recalculée : ' + (bilan.echecs[0] ? bilan.echecs[0].raison : 'rien à faire.'), bilan.echecs.length ? 'attention' : 'ok');
          return self.chargerOffres(true);
        }).then(dessiner).catch(function (er) { occupe = ''; b.disabled = false; b.textContent = lib; A.toast(A.erreurTexte(er), 'erreur'); });
      };
      if (offres.length && (sync || ecrit)) {
        var ligneSync = h('div.lbm-ofl-sync');
        if (sync) ligneSync.appendChild(h('span.doux', { text: (sync.le ? 'Prix du site vérifiés ' + quandFr(sync.le) : 'Prix du site pas encore vérifiés') + ' (aux ' + (sync.minutes || 30) + ' minutes, de 6 h à 23 h) : le paiement d\'une offre suit le prix affiché sur le site.' }));
        var bts = h('div.lbm-ofl-boutons');
        if (sync && ecrit) bts.appendChild(h('button.btn.petit', { type: 'button', text: 'Vérifier les prix maintenant', onclick: function (e) { verifier(e, true); } }));
        if (ecrit && !aRefaire.length) bts.appendChild(h('button.btn.petit.fantome', { type: 'button', text: 'Tout recalculer', title: 'Refaire chaque offre avec le prix du site et les programmes d\'aujourd\'hui', disabled: !self.prog() || !self.neufData, onclick: function (e) { toutRecalculer(e, offres); } }));
        ligneSync.appendChild(bts);
        corps.appendChild(ligneSync);
        var chg = (sync && sync.changements) || [];
        if (chg.length) corps.appendChild(h('ul.lbm-ofl-chg', chg.slice(0, 3).map(function (c) {
          return h('li', { text: [c.stock ? '# ' + c.stock : '', c.titre].filter(Boolean).join(' ') + ' : ' + argent(c.de, 0) + ' → ' + argent(c.a, 0) + ', paiement ' + argent(c.paieDe, 2) + ' → ' + argent(c.paieA, 2) + ' par mois'
            + (c.termeDe !== c.termeA ? ' (' + c.termeDe + ' → ' + c.termeA + ' mois)' : '') + ' · ' + quandFr(c.le) });
        })));
      }
      if (ecrit && aRefaire.length) corps.appendChild(h('div.lbm-avis.ambre', [
        h('span', { text: pl(aRefaire.length, 'offre') + ' à recalculer (nouveau mois, ou offre faite avant le suivi automatique des prix) : un clic refait tout avec le prix du site et les programmes d\'aujourd\'hui. ' }),
        h('button.btn.petit.primaire', { type: 'button', text: 'Tout recalculer', disabled: !self.prog() || !self.neufData, onclick: function (e) { toutRecalculer(e, aRefaire); } })]));
      /* 3. Les offres */
      if (!offres.length) corps.appendChild(h('p.lbm-vide', { text: ecrit ? 'Choisissez les véhicules plus bas : « Ajouter » met l\'offre sur la page.' : 'Aucune offre pour l\'instant.' }));
      /* 14 déc. : envoyer plusieurs offres d'un coup dans les fiches D2C (cases à cocher + « Envoyer à D2C ») */
      if (ecrit && offres.length) corps.appendChild(self.barreD2c(offres, dessiner));
      var liste = h('div.lbm-ofl-liste');
      offres.forEach(function (o, i) {
        var x = o.d || {}, nf = x.neuf || {}, eco = Math.floor((nf.avantTaxes || 0) - (x.avantTaxes || 0));
        var ph = h('div.lbm-ofl-photo'); if (o.photo) ph.appendChild(h('img', { src: o.photo, alt: '', loading: 'lazy' })); else ph.innerHTML = ICONE_AUTO();
        var actions = h('div.lbm-ofl-actions', [
          ecrit ? h('button.btn.petit.fantome', { type: 'button', title: 'Monter', text: '↑', disabled: i === 0, onclick: function () { self.ordreOffres(i, -1, dessiner); } }) : null,
          ecrit ? h('button.btn.petit.fantome', { type: 'button', title: 'Descendre', text: '↓', disabled: i === offres.length - 1, onclick: function () { self.ordreOffres(i, 1, dessiner); } }) : null,
          ecrit ? h('button.btn.petit', { type: 'button', text: 'Recalculer', title: 'Refaire cette offre avec le prix du site et les programmes d\'aujourd\'hui', disabled: !self.prog() || !self.neufData, onclick: function (e) { toutRecalculer(e, [o]); } }) : null,
          h('button.btn.petit.fantome', { type: 'button', text: 'Ajuster', title: 'Ouvrir ce véhicule dans le calculateur', onclick: function () { m.fermer(); var pa = { vin: o.vin }; if (o.prixSite || x.prix) pa.prix = o.prixSite || x.prix; if (x.km !== null && x.km !== undefined) pa.km = x.km; A.aller('inventaire', 'locbmw', pa); } }),
          o.lien ? h('a.btn.petit.fantome', { href: o.lien, target: '_blank', rel: 'noopener', text: 'Fiche du site' }) : null,
          ecrit ? h('button.btn.petit.danger', { type: 'button', text: 'Retirer', onclick: function () { self.retirerOffre(o, dessiner); } }) : null
        ]);
        var aj = x.ajuste, echec = self.recalcEchecs && self.recalcEchecs[o.vin];
        var ed = self.etatD2c(o), ck = null;
        if (ecrit && ed.t) {
          ck = h('input.lbm-d2c-ck', { type: 'checkbox', title: 'Cocher pour envoyer cette offre à sa fiche D2C', 'aria-label': 'Envoyer à D2C', style: { marginRight: '8px', verticalAlign: 'middle' } });
          ck.checked = self.choisiD2c(o);
          ck.addEventListener('change', function () { if (!self.d2cChoix) self.d2cChoix = {}; self.d2cChoix[o.vin] = ck.checked; if (self.majBarreD2c) self.majBarreD2c(); });
        }
        var koD2c = self.d2cBilan ? self.d2cBilan.ko.filter(function (r) { return r.stock === stockOffre(o); })[0] : null;
        liste.appendChild(h('div.lbm-ofl-ligne' + (o.ok ? '' : '.pb'), [ph, h('div.lbm-ofl-txt', [
          h('div.lbm-veh-titre', [ck, h('span', { text: (i + 1) + '. ' + (x.titre || o.vin) })]),
          h('div.lbm-ofl-chiffres', [h('b', { text: '0 $ comptant' }), h('b', { text: argent(x.avantTaxes, 2) + ' par mois avant taxes' }), h('b.eco', { text: argent(eco, 0) + ' de moins par mois que le neuf' })]),
          h('div.lbm-veh-sous', { text: [argent(x.prix, 0), x.terme + ' mois', A.fmtNombre(x.kmAn) + ' km/an', 'taux ' + pct(x.taux), 'neuf : ' + (nf.titre || '') + (nf.source === 'manufacturier' ? ' (manufacturier)' : '') + ' ' + argent(nf.avantTaxes, 2), 'valide au ' + dateFr(x.valideAu), x.stock ? '# stock ' + x.stock : ''].filter(Boolean).join(' · ') }),
          x.plusBas ? h('div.lbm-veh-sous', { text: 'Plus petit paiement : ' + argent(x.plusBas.avantTaxes, 2) + ' par mois sur ' + x.plusBas.terme + ' mois' }) : null,
          aj && aj.le ? h('div.lbm-veh-sous', { text: 'Prix du site passé de ' + argent(aj.de, 0) + ' à ' + argent(aj.a, 0) + ' ' + quandFr(aj.le) + ' : paiement recalculé tout seul (' + argent(aj.paieDe, 2) + ' → ' + argent(aj.paieA, 2) + ' par mois).' }) : null,
          o.ok ? null : h('div.lbm-ofl-pb', { text: 'Pas sur la page : ' + o.problemes.join(' ; ') + '.' }),
          echec ? h('div.lbm-ofl-pb', { text: 'Recalcul impossible : ' + echec + ' « Ajuster » l\'ouvre dans le calculateur.' }) : null,
          koD2c ? h('div.lbm-ofl-pb', { text: 'Fiche D2C : ' + koD2c.erreur + '.' })
            : ed.etat === 'ajour' ? h('div.lbm-veh-sous', { text: 'Fiche D2C à jour' + (ed.le ? ' (envoyée ' + quandFr(ed.le) + ')' : '') + '.' })
            : ed.etat === 'vieux' ? h('div.lbm-ofl-pb', { text: 'Fiche D2C pas à jour : le paiement a changé depuis l\'envoi' + (ed.le ? ' du ' + quandFr(ed.le, true) : '') + '.' }) : null
        ]), actions]));
      });
      corps.appendChild(liste);
      /* 4. Ajouter un véhicule : nos BMW d'occasion en stock et sur le site, chacune avec son offre déjà calculée */
      if (ecrit) corps.appendChild(self.sectionCandidats(d, m, dessiner));
      /* 5. La page du site */
      var etapes = h('div.lbm-ofl-section', [h('h3', 'La page du site')]);
      etapes.appendChild(h('p.doux', { text: auto ? 'Rien à publier : la page lit ses offres dans ScanAutomax à chaque visite. Une offre ajoutée, retirée ou dont le prix change paraît en 10 minutes au plus.'
        : sync ? 'Publiez la page une dernière fois avec le favori (ci-dessous) : elle lira ensuite ses offres dans ScanAutomax à chaque visite, sans favori.'
        : 'La page change quand quelqu\'un la publie avec le favori.' }));
      etapes.appendChild(h('div.lbm-ofl-boutons', [
        url ? h('a.btn', { href: url, target: '_blank', rel: 'noopener', text: 'Ouvrir la page' }) : null,
        h('button.btn', { type: 'button', disabled: !page.n, text: 'Aperçu de la page', onclick: function () { apercuPage(page.html); } }),
        h('button.btn', { type: 'button', disabled: !page.n, text: 'Aperçu en anglais', onclick: function () { apercuPage(page.htmlEn); } }),
        h('button.btn.fantome', { type: 'button', text: 'Vérifier la page en ligne', onclick: function (e) { verifier(e, false); } })
      ]));
      var inUrl = h('input.saisie', { type: 'text', value: site.page || '', placeholder: '/location-bmw-occasion.html', 'aria-label': 'Adresse de la page sur le site' });
      var repli = h('details.lbm-ofl-repli', { open: !auto && (!!sync || !pub.aJour) }, [h('summary', { text: auto ? 'Publier avec le favori (facultatif)' : 'Publier avec le favori' })]);
      if (auto) repli.appendChild(h('p.doux', { text: 'La copie de base de la page — ce qui s\'affiche pendant les premières secondes d\'une visite, et ce que Google lit — est celle de la dernière publication avec le favori' + (pub.aJour ? ' : elle est à jour.' : ' : elle n\'a pas les offres d\'aujourd\'hui. La republier de temps en temps (au début du mois, par exemple) la garde fraîche.') }));
      repli.appendChild(h('ol.lbm-ofl-etapes', [
        h('li', [h('b', { text: 'Une fois : ' }), 'dans D2C (admin.d2cmedia.ca › My Sites › bmwsherbrooke.com › Configurator › Custom Pages), la page des offres — adresse française conseillée location-bmw-occasion.html, anglaise bmw-pre-owned-lease.html. Son adresse ici :',
          h('div.lbm-ofl-url', [inUrl, ecrit ? h('button.btn.petit', { type: 'button', text: 'Enregistrer', onclick: function (e) { var b = e.currentTarget; b.disabled = true; A.post({ action: 'offresLocationReglages', compagnie: 'BMW', url: inUrl.value }).then(function (r) { A.verifier(r); A.toast('Adresse de la page enregistrée.', 'ok'); return self.chargerOffres(true); }).then(dessiner).catch(function (er) { b.disabled = false; A.toast(A.erreurTexte(er), 'erreur'); }); } }) : null])]),
        h('li', [h('b', { text: 'Une fois : ' }), 'glissez ce bouton dans votre barre de favoris : ', h('a.btn.petit.primaire', { href: CODE_SIGNET_D2C_OFFRES || '#', draggable: 'true', title: 'Glissez ce bouton dans votre barre de favoris', text: 'Automax → D2C (offres)', onclick: function (e) { e.preventDefault(); A.toast('Glissez ce bouton dans la barre de favoris, puis cliquez-le dans D2C.', 'info'); } })]),
        h('li', [h('b', { text: 'Publier : ' }), 'dans D2C, ouvrez le crayon de la page des offres (fenêtre « Page content »), cliquez le favori, puis « Remplacer et enregistrer ». Le français et l\'anglais sont remplacés ; rien d\'autre n\'est touché.'])
      ]));
      repli.appendChild(h('div.lbm-ofl-boutons', [
        h('button.btn.petit.fantome', { type: 'button', disabled: !page.n, text: 'Copier le HTML (français)', onclick: function () { A.copier(page.html, 'HTML copié : dans D2C, collez-le dans « Page content » (français).'); } }),
        h('button.btn.petit.fantome', { type: 'button', disabled: !page.n, text: 'Copier le HTML (anglais)', onclick: function () { A.copier(page.htmlEn, 'HTML copié : collez-le dans « Page content » (anglais).'); } })
      ]));
      etapes.appendChild(repli);
      corps.appendChild(etapes);
      /* Google et Facebook */
      if (page.n && page.seo) {
        var lienUtm = function (src, med) { return url + '?utm_source=' + src + '&utm_medium=' + med + '&utm_campaign=location-occasion'; };
        var ligneCopie = function (lib, val) { return h('div.lbm-ofl-copie', [h('span.l', { text: lib }), h('span.v', { text: val }), h('button.btn.petit.fantome', { type: 'button', text: 'Copier', onclick: function () { A.copier(val, lib + ' copié.'); } })]); };
        corps.appendChild(h('details.lbm-ofl-section.lbm-ofl-repli', [h('summary', { text: 'Pour Google et Facebook' }),
          h('p.doux', { text: 'Titre et description de la page (champs de la page dans D2C), et le lien à mettre dans les annonces.' }),
          ligneCopie('Titre', page.seo.titre), ligneCopie('Description', page.seo.description), ligneCopie('Title (EN)', page.seoEn.titre), ligneCopie('Description (EN)', page.seoEn.description),
          url ? ligneCopie('Lien Facebook', lienUtm('facebook', 'paid')) : null, url ? ligneCopie('Lien Google', lienUtm('google', 'cpc')) : null
        ]));
      }
    };
    dessiner();
    /* Les offres, le programme de BMW FS et nos neufs : il faut les trois pour calculer une offre sans ouvrir le calculateur. */
    var redessiner = function () { if (!occupe) dessiner(); };
    this.chargerOffres(true).then(redessiner);
    charger(false).then(function (rep) { if (!self.rep) self.rep = rep; redessiner(); }, function () {});
    if (this.peutNeufs()) this.chargerNeufs().then(redessiner, function () {});
  };
  VueLocation.prototype.ordreOffres = function (i, sens, apres) {
    var self = this, l = (this.offres && this.offres.offres || []).slice(), j = i + sens;
    if (j < 0 || j >= l.length) return;
    var t = l[i]; l[i] = l[j]; l[j] = t;
    this.offres.offres = l; apres();
    A.post({ action: 'offresLocationOrdre', compagnie: 'BMW', vins: l.map(function (o) { return o.vin; }) }).then(function (r) { A.verifier(r); return self.chargerOffres(true); }).then(apres).catch(function (e) { A.toast(A.erreurTexte(e), 'erreur'); });
  };
  VueLocation.prototype.retirerOffre = function (o, apres) {
    var self = this, x = o.d || {};
    A.confirmer('Retirer cette offre ?', (x.titre || o.vin) + ' ne sera plus sur la page des offres (' + (this.pageAuto() ? 'd\'ici 10 minutes' : 'après la prochaine publication avec le favori') + ')' + (stockOffre(o) && lireMemoD2c()[stockOffre(o)] ? ', et son texte de location sera enlevé de sa fiche D2C' : '') + '.', { ok: 'Retirer', danger: true }).then(function (oui) {
      if (!oui) return;
      return A.post({ action: 'offresLocationRetirer', compagnie: 'BMW', vin: o.vin }).then(function (r) {
        A.verifier(r); A.toast('Offre retirée.', 'ok');
        /* 14 déc. : son texte de location sort aussi de la fiche D2C, pour ne pas laisser un vieux paiement en ligne. */
        if (extD2cOk() && stockOffre(o) && lireMemoD2c()[stockOffre(o)]) self.envoyerD2c([o], true, null, null);
        return self.chargerOffres(true);
      }).then(apres);
    }).catch(function (e) { A.toast(A.erreurTexte(e), 'erreur'); });
  };

  VueLocation.prototype.ouvrirDetail = function (r) {
    var prog = this.prog(), l = this.ligne, montants = this.rep && this.rep.montants;
    var ligne = function (lib, val, cls) { return h('tr' + (cls || ''), [h('td', { text: lib }), h('td.num', { text: val })]); };
    var sec = function (t) { return h('tr.sec', [h('td', { colspan: '2', text: t })]); };
    var corps = h('div.lbm-detail', [h('table', [
      sec('Le résiduel'),
      ligne('Résiduel de la grille (' + r.terme + ' mois, 0 km)', argent(r.base)),
      ligne('Km au compteur : ' + kmTxt(nombre(this.o.km) || 0) + ' × ' + argent(r.charge, 2), argent(r.ajOdometre, 2)),
      ligne('Km par année : ' + A.fmtNombre(this.o.kmAn) + ' (standard 24 000) × ' + r.terme + ' mois', argent(r.ajKmAn, 2)),
      ligne('Résiduel du contrat', argent(r.residuel, 2), '.total'),
      sec('Le coût capitalisé'),
      ligne('Prix de vente', argent(nombre(this.o.prix), 2)),
      ligne('Frais d\'administration', argent(nombre(this.o.frais) || 0, 2)),
      ligne('Comptant', argent(-(nombre(this.o.comptant) || 0), 2)),
      ligne('Coût capitalisé', argent(r.capNet, 2), '.total'),
      sec('Le paiement'),
      ligne('Amortissement : (coût − résiduel) ÷ ' + r.terme, argent(r.amortissement, 2)),
      ligne('Frais de location : (coût + résiduel) × ' + pct(r.taux) + ' ÷ 2 400', argent(r.loyer, 2)),
      ligne('Paiement avant taxes', argent(r.avantTaxes, 2)),
      ligne('TPS 5 % + TVQ 9,975 %', argent(r.taxes, 2)),
      ligne('Paiement par mois', argent(r.mensualite, 2), '.total')
    ]),
      h('p', { text: 'Taux : ' + r.regle.libelle + ' (' + r.regle.code + ', bulletin ' + ((prog.bulletin || {}).no || '') + ', page ' + r.regle.page + ').' + (r.ps ? ' Protect & Save (bulletin ' + ((prog.protectSave || {}).no || '') + ') : ' + pct(r.tauxAvantPs) + ' − ' + pct(r.ps.taux) + ' = ' + pct(r.taux) + ' — à saisir à la main dans Dealertrack.' : '') + (r.regle.aConfirmer ? ' ' + r.regle.aConfirmer : '') + (montants && r.regle.commission !== undefined ? ' Commission BMW FS au concessionnaire : ' + pct(r.regle.commission) + '.' : '') }),
      h('p', { text: 'Allocation : ' + kmTxt(r.allocation) + ' pour la durée ; ' + kmTxt(r.kmFin) + ' au retour (' + A.fmtNombre(prog.kmFinMax) + ' au plus). Les montants exacts sont ceux du contrat dans InfoBahn ou Dealertrack.' })
    ]);
    A.modale({ titre: libelleLigne(l) + ' — ' + r.terme + ' mois', corps: corps, proteger: false, boutons: [{ texte: 'Fermer' }] });
  };
  VueLocation.prototype.ouvrirConditions = function () {
    var prog = this.prog();
    if (!prog) { A.toast('Le programme n\'est pas encore chargé.', 'attention'); return; }
    var b = prog.bulletin || {}, montants = this.rep && this.rep.montants;
    var taux = prog.taux.map(function (t) {
      return h('tr', [h('td', { text: t.libelle + (t.aConfirmer ? ' (à confirmer)' : '') }), h('td.num', { text: t.termes[0] === t.termes[1] ? t.termes[0] + ' mois' : t.termes[0] + '–' + t.termes[1] + ' mois' }), h('td.num', { text: pct(t.taux) }), montants ? h('td.num', { text: t.commission === undefined ? '—' : pct(t.commission) }) : null]);
    });
    var corps = h('div.lbm-detail', [
      h('p', { style: { marginTop: 0 }, text: (prog.nom || '') + '. Grille : ' + (prog.grilleSource || '') + '. Bulletin ' + (b.no || '') + ' (' + (b.ref || '') + ') du ' + dateFr(b.date) + ' : demandes du ' + dateFr(b.demandesDu) + ' au ' + dateFr(b.demandesAu) + ', contrat au plus tard le ' + dateFr(b.contratAu) + '. Codes : ' + ((b.codes || {}).cpo || '') + ' ; ' + ((b.codes || {}).nonCpo || '') + '.' }),
      h('table', [h('tbody', [h('tr.sec', [h('td', { text: 'Taux de location' }), h('td', ''), h('td', ''), montants ? h('td', { text: 'Commission' }) : null])].concat(taux))]),
      h('ul.lbm-cond', { style: { marginTop: '12px' } }, prog.conditions.map(function (c) { return h('li', { text: c }); }).concat(prog.creditX5 ? [h('li', { text: prog.creditX5.texte })] : []))
    ]);
    A.modale({ titre: 'Conditions du programme', corps: corps, large: true, proteger: false, boutons: [{ texte: 'Fermer' }] });
  };

  /* 11 nov. : le rôle « Location BMW seulement » (un dirigeant de BMW) — le calculateur est sa seule page (Onglets.gs, app.js,
     LocationBmwSeul.gs) ; pas de bulle d'Einstein AI ni de recherche du haut. */
  function seul() { return role() === 'locationbmw'; }
  function marquerSeul() { try { document.documentElement.classList.toggle('role-locbmw-seul', seul()); } catch (e) {} }
  if (!document.getElementById('css-locbmw-seul')) { var cs = document.createElement('style'); cs.id = 'css-locbmw-seul'; cs.textContent = 'html.role-locbmw-seul #maxai-bulle, html.role-locbmw-seul .maxai-flottant, html.role-locbmw-seul .recherche-globale, html.role-locbmw-seul .cie-globale { display: none !important; }'; document.head.appendChild(cs); }
  marquerSeul(); document.addEventListener('amx:profil', marquerSeul); document.addEventListener('automax:connecte', marquerSeul);
  A.locationBmw = { calcul: Calcul, peutVoir: peutVoir, charger: charger, seul: seul, vider: function () { cache = { rep: null, le: 0, enCours: null }; } };
  A.section('locbmw', {
    titre: 'Location BMW', icone: 'voiture', ordre: 26,
    visible: function () { return peutVoir(); },
    monter: function (conteneur, ctx) { return new VueLocation(conteneur, ctx); }
  });
})();
