/* =========================================================================
   Inventaire › Analyse occasion (24 octobre 2026) — AMX.analyseUsage

   Maxime (24 oct.) : « monte une analyse de nos inventaires d'occasion (regarde vAuto et les autres) avec les rangs du
   marché, le nombre de jours, le % du prix du marché et toute l'analyse nécessaire pour mieux gérer notre inventaire
   détail ; ça peut être un autre onglet ».

   Les mesures de vAuto Provision, avec nos données :
     · Jours en stock (date d'entrée au registre Detail) et tranche d'âge (0–15, 16–30, 31–45, 46–60, 61–90, 90 j +).
     · % du marché (« price to market ») = notre prix affiché ÷ médiane des comparables ajustée à notre km (Prix du
       marché, OccMarche.gs : annonces des concessionnaires lues chaque lundi) ; rang (« 3e sur 12 », du moins cher).
     · % coût / marché (« cost to market ») = notre coût ÷ la même médiane (cible ≤ 84 %) ; profit affiché = prix − coût.
     · MDS (« market days supply ») de MarketCheck : annonces actives ÷ ventes par jour des 45 derniers jours, par
       année-marque-modèle, autour de la concession (AnalyseUsage.gs, lu aux 2 heures par l'horloge).
     · Profil de prix par âge : un % du marché visé par tranche (réglable, par défaut 100 / 98 / 96 / 94 / 92 / 90 %) ;
       chaque véhicule reçoit un conseil — Baisser à X $, Monter à X $, Envisager le gros (OpenLane), Afficher un prix,
       Prix à valider (peu de comparables), En préparation, Bien placé.
     · Nos ventes au détail des 90 derniers jours (registre Detail : véhicules vendus) → délai de vente et jours
       d'approvisionnement par modèle.
     · Coût de détention : coût × taux du plan (5 % par an) × jours.
   Règle v138 : filtres → « Chiffres et liste » → chiffres calculés sur la liste filtrée → liste. Montants (coût, profit,
   % coût / marché, gros) seulement pour qui voit les coûts (même règle que les opportunités d'achat).
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, I = AMX.icones;
  var COURTS = { STM: 'Ste Marie', HAWKS: 'Hawkesbury', BMW: 'BMW Sherbrooke', VW: 'VW Brossard', HYUNDAI: 'Hyundai Longueuil' };
  var STOCK = ['achete', 'transitqc', 'stock'], VENDUS = ['arrive', 'comptabilise'];
  var STATUT_LIB = { achete: 'Acheté', transitqc: 'Transit QC', stock: 'En stock' };
  /* [code, pastille, couleur, ordre de priorité] */
  var ACTIONS = [['baisser', 'À baisser', 'rouge', 2], ['gros', 'Envisager le gros', 'ambre', 1], ['version', 'Version à préciser', 'ambre', 3], ['sansprix', 'Sans prix affiché', 'gris', 4],
    ['valider', 'Prix à valider', 'gris', 5], ['monter', 'À monter', 'bleu', 6], ['prep', 'En préparation', 'gris', 7], ['ok', 'Bien placés', 'vert', 8]];
  var A_LIB = {}; ACTIONS.forEach(function (a) { A_LIB[a[0]] = { t: a[1], c: a[2], o: a[3] }; });
  var TRIS = [['priorite', 'Priorité'], ['jours', 'Jours en stock'], ['ptm', '% du marché'], ['ctm', '% coût / marché'], ['profit', 'Profit affiché'], ['mds', 'MDS'], ['modele', 'Modèle']];
  var DEFAUTS = { tranches: [{ max: 15, cible: 100 }, { max: 30, cible: 98 }, { max: 45, cible: 96 }, { max: 60, cible: 94 }, { max: 90, cible: 92 }, { max: 0, cible: 90 }],
    tolerance: 2, ctmMax: 84, ageGros: 75, mdsHaut: 75, mdsBas: 30, tauxDetention: 5, mdsActif: true, mdsBudgetMois: 600, mdsJours: 14, mdsRayonMi: 100 };
  var LIMITE = 100;

  function nb(v) { return typeof v === 'number' && isFinite(v); }
  function num(v) { if (v === null || v === undefined || v === '') return null; if (typeof v === 'number') return isFinite(v) ? v : null; var n = AMX.montant ? AMX.montant(v) : parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }
  function argent(v) { return nb(v) ? AMX.fmtArgent(Math.round(v)) : '—'; }
  function signe(v) { return nb(v) ? (v > 0 ? '+' : (v < 0 ? '−' : '')) + AMX.fmtArgent(Math.abs(Math.round(v))) : '—'; }
  function pct(v) { return nb(v) ? String(Math.round(v * 10) / 10).replace('.', ',') + ' %' : '—'; }
  function km(v) { return nb(v) ? AMX.fmtNombre(Math.round(v)) + ' km' : 'km inconnu'; }
  function rangTexte(r, n) { return nb(r) ? (r === 1 ? '1er' : r + 'e') + ' sur ' + n : ''; }
  function moyenne(l) { l = l.filter(nb); return l.length ? l.reduce(function (a, b) { return a + b; }, 0) / l.length : null; }
  function mediane(l) { l = l.filter(nb); if (!l.length) return null; var s = l.slice().sort(function (a, b) { return a - b; }), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function somme(l) { return l.filter(nb).reduce(function (a, b) { return a + b; }, 0); }
  function nomMarque(m) { var x = String(m || '').replace(/-/g, ' '); if (/^(gmc|bmw|ram|mini)$/i.test(x)) return x.toUpperCase(); return x.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function joursEntre(iso, maintenant) { if (!iso) return null; var t = new Date(String(iso).length === 10 ? iso + 'T12:00:00' : iso).getTime(); return isFinite(t) ? Math.max(0, Math.floor(((maintenant || Date.now()) - t) / 86400000)) : null; }
  function voitCouts() { return !!(AMX.perm && (AMX.perm('modifierMontants') || AMX.perm('voirResultats'))) || (AMX.estAdmin && AMX.estAdmin()); }
  function peutRegler(d) { return !!(d && d.peutRegler); }
  /* Clé de modèle tirée du texte du registre (« CHEVROLET Equinox 2022 » → chevrolet|equinox) : nos ventes et notre stock
     comparés au même niveau. */
  var ALIAS = { chev: 'chevrolet', chevy: 'chevrolet', vw: 'volkswagen', volks: 'volkswagen', mercedes: 'mercedes' };
  function cleModele(texte) {
    var t = String(texte || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
    if (!t.length) return '';
    var marque = ALIAS[t[0]] || t[0], i = 1;
    if (t[1] === 'benz' || t[1] === 'rover') i = 2;
    while (i < t.length && /^(19|20)\d\d$/.test(t[i])) i++;
    return t[i] ? marque + '|' + t[i] : '';
  }

  /* ------------------------------ Données ------------------------------ */
  var cacheA = { rep: null, quand: 0, promesse: null };
  function chargerAnalyse(force) {
    if (!force && cacheA.rep && Date.now() - cacheA.quand < AMX.dureeCopie(5 * 60000)) return Promise.resolve(cacheA.rep);
    if (cacheA.promesse) return cacheA.promesse;
    cacheA.promesse = AMX.get({ analyseUsage: 1 }, { copie: 'analyse_usage', secours: false, delai: 60000 }).then(function (d) {
      cacheA.promesse = null;
      if (d && d.refuse) return d;
      if (!d || d.ok === false) throw new Error((d && d.erreur) || 'Réponse inattendue du serveur');
      if (!d.params) d = { ok: true, ancien: true, params: DEFAUTS, mds: {}, etat: null };   // script pas encore déployé : réglages par défaut, sans MDS
      cacheA.rep = d; cacheA.quand = Date.now();
      return d;
    }, function (e) { cacheA.promesse = null; throw e; });
    return cacheA.promesse;
  }
  function params(d) { return (d && d.params) || DEFAUTS; }
  function trancheDe(jours, tranches) {
    for (var i = 0; i < tranches.length; i++) { if (tranches[i].max && nb(jours) && jours <= tranches[i].max) return i; if (!tranches[i].max) return i; }
    return tranches.length - 1;
  }
  function libTranche(i, tranches) {
    var t = tranches[i], avant = i ? tranches[i - 1].max : -1;
    if (!t) return '';
    if (!t.max) return (avant + 1) + ' j et +';
    return (avant + 1) + '–' + t.max + ' j';
  }

  /* Un véhicule analysé : r = ligne du registre Detail, m = véhicule du Prix du marché, ctx = { p, mds, ventes }. */
  function analyser(r, m, ctx) {
    var p = ctx.p, maintenant = ctx.maintenant;
    var a = { vin: (r && r.vin) || m.vin, stock: (r && r.stock) || (m && m.stock) || '', compagnie: String((r && r.compagnie) || (m && m.compagnie) || '').toUpperCase(),
      statut: (r && r.statut) || (m && m.statut) || 'stock', dateAjout: (r && r.dateAjout) || (m && m.dateAjout) || '', texte: (r && r.modele) || (m && m.texte) || '' };
    a.vin = String(a.vin || '').toUpperCase();
    a.marque = m ? m.marque : ''; a.modele = m ? m.modele : ''; a.annee = m ? m.annee : null;
    // 25 oct. : la version (LX AWD, EX AWD…) — seules les annonces de la même version servent de comparables.
    a.version = m ? (m.versionLibelle || '') : ''; a.versionTexte = m ? (m.version || '') : ''; a.versionSource = m ? (m.versionSource || '') : '';
    a.choix = (m && m.choix) || []; a.toutesVersions = m ? (m.toutesVersions || 0) : 0; a.verdictMarche = m ? m.verdict || '' : '';
    a.nom = m ? [m.annee, nomMarque(m.marque), m.modele].filter(Boolean).join(' ') : a.texte;
    a.km = m && nb(m.km) ? m.km : null;
    // Coût du registre ; une cellule illisible (ex. « Fri Sep 01 1076… » : Sheets a pris le montant pour une date) est
    // signalée et jamais remplacée par le coût du Prix du marché (qui lit la même cellule).
    var brut = r ? String(r.cout === undefined || r.cout === null ? '' : r.cout).trim() : '', c = num(brut);
    a.coutIllisible = '';
    if (brut && brut !== '0' && (/[a-z]{3}/i.test(brut) || !nb(c) || c > 500000)) { a.coutIllisible = brut; c = null; }
    a.cout = nb(c) && c > 0 ? c : null;
    if (!a.cout && !a.coutIllisible && !r && m && nb(m.cout) && m.cout > 0 && m.cout <= 500000) a.cout = m.cout;
    // Coût absent du registre : le prix payé sur Manheim (achats BMW Financial Services), à défaut de mieux.
    var mh = AMX.manheim && AMX.manheim.parVin ? AMX.manheim.parVin(a.vin) : null;
    a.manheim = !!mh; a.coutSource = nb(a.cout) ? 'registre' : '';
    if (!nb(a.cout) && mh && mh.type === 'achat' && nb(num(mh.prix)) && num(mh.prix) > 0) { a.cout = num(mh.prix); a.coutSource = 'manheim'; }
    a.jours = joursEntre(a.dateAjout, maintenant);
    a.cle = cleModele(a.texte);
    var n = m && m.notre;
    a.prix = n && nb(n.prix) ? n.prix : null; a.source = n ? n.source || 'annonce' : ''; a.site = n ? n.site : ''; a.lien = n ? n.lien : ''; a.prixLe = n ? n.le : '';
    a.avant = n && nb(n.avant) ? n.avant : null; a.changeLe = n ? n.changeLe || '' : ''; a.vuLe = n ? n.vuLe || '' : '';
    // 26 oct. : « Since » de D2C (jours depuis le dernier prix inscrit sur le site) d'abord, sinon notre historique.
    a.joursPrixD2c = !!(n && nb(n.joursPrix));
    a.joursPrix = a.joursPrixD2c ? n.joursPrix : (a.changeLe ? joursEntre(a.changeLe, maintenant) : (a.vuLe ? joursEntre(a.vuLe, maintenant) : null));
    a.joursPrixDepuisVu = !a.joursPrixD2c && !a.changeLe && !!a.vuLe;
    var px = AMX.prixDetail && AMX.prixDetail.attente ? AMX.prixDetail.attente(a.vin) : null;
    a.prixAttente = px ? px.prix : null;
    a.prixEcrase = !!(AMX.prixDetail && AMX.prixDetail.ecrase && AMX.prixDetail.ecrase(AMX.prixDetail.dernier(a.vin)));
    a.med = m && nb(m.mediane) ? m.mediane : null; a.n = m ? m.n || 0 : 0; a.elargi = !!(m && m.elargi); a.rang = m && nb(m.rang) ? m.rang : null;
    a.p25 = m ? m.p25 : null; a.p75 = m ? m.p75 : null; a.joursMed = m ? m.joursMed : null; a.comps = (m && m.comps) || [];
    a.stats = m && m.stats ? m.stats : null;   /* 6 nov. : km, prix et jours de TOUTES les annonces de la même version (OccMarche.gs) */
    a.ptm = nb(a.prix) && nb(a.med) && a.med > 0 ? Math.round(a.prix / a.med * 1000) / 10 : null;
    a.ctm = nb(a.cout) && nb(a.med) && a.med > 0 ? Math.round(a.cout / a.med * 1000) / 10 : null;
    a.profitAff = nb(a.prix) && nb(a.cout) ? a.prix - a.cout : null;
    a.profitMarche = nb(a.med) && nb(a.cout) ? a.med - a.cout : null;
    a.detJour = nb(a.cout) ? a.cout * p.tauxDetention / 100 / 365 : null;
    a.detention = nb(a.detJour) && nb(a.jours) ? a.detJour * a.jours : null;
    a.tranche = trancheDe(a.jours, p.tranches); a.cible = p.tranches[a.tranche].cible;
    a.prixCible = nb(a.med) ? Math.round(a.med * a.cible / 100 / 100) * 100 : null;
    a.ecartCible = nb(a.prix) && nb(a.prixCible) ? a.prixCible - a.prix : null;
    var ol = AMX.openlane && AMX.openlane.valeur ? AMX.openlane.valeur(a.vin) : null;
    a.gros = ol ? (num(ol.prevision) || (AMX.openlane.ajuste ? AMX.openlane.ajuste(ol, a.km === null ? undefined : a.km) : null) || num(ol.prixMoy)) : null;
    a.grosEcart = nb(a.gros) && nb(a.cout) ? a.gros - a.cout : null;
    var md = ctx.mds[a.vin];
    a.mds = md && nb(md.mds) ? Math.round(md.mds) : null; a.mdsActifs = md ? md.actifs : null; a.mdsVendus = md ? md.vendus : null; a.mdsLu = !!md;
    var vt = ctx.ventes[a.compagnie + '#' + a.cle], vg = ctx.ventes[a.cle];
    a.ventes90 = vt ? vt.n : 0; a.ventes90Groupe = vg ? vg.n : 0; a.delaiVente = vt && vt.jours.length ? Math.round(mediane(vt.jours)) : null;
    a.action = conseil(a, p);
    a.alertes = alertes(a, p);
    return a;
  }
  function conseil(a, p) {
    var tol = p.tolerance, c = a.cible, vieux = nb(a.jours) && a.jours >= p.ageGros;
    var gros = nb(a.gros) ? 'OpenLane ' + argent(a.gros) + (voitCouts() && nb(a.grosEcart) ? ' (' + signe(a.grosEcart) + ' vs coût)' : '') : 'pas encore de valeur OpenLane';
    if (a.statut !== 'stock' && !vieux) return { code: 'prep', titre: 'En préparation', court: STATUT_LIB[a.statut] || a.statut, detail: (STATUT_LIB[a.statut] || a.statut) + (nb(a.jours) ? ' depuis ' + a.jours + ' j' : '') + (nb(a.prixCible) ? ' · prix visé ≈ ' + argent(a.prixCible) : '') };
    // Au-delà de l'âge du gros, le gros est envisagé quel que soit le prix (vAuto : « hard stop »).
    if (vieux) return { code: 'gros', titre: 'Envisager le gros', court: gros, detail: a.jours + ' j en stock · ' + gros + (nb(a.ptm) ? ' · ' + pct(a.ptm) + ' du marché' : '') };
    if (a.verdictMarche === 'version') return { code: 'version', titre: 'Préciser la version', court: '', detail: 'Version inconnue : on ne le compare pas aux autres versions. Choisissez la sienne parmi les ' + a.toutesVersions + ' annonces du modèle.' };
    if (!nb(a.prix)) return { code: 'sansprix', titre: 'Afficher un prix', court: nb(a.prixCible) ? '≈ ' + argent(a.prixCible) : '', detail: nb(a.prixCible) ? 'Prix visé ≈ ' + argent(a.prixCible) + ' (' + pct(c) + ' du marché à ' + (a.jours || 0) + ' j)' : 'Aucun prix sur le site de la concession ni dans les annonces' };
    if (a.n < 3 || !nb(a.med)) return { code: 'valider', titre: 'Prix à valider', court: a.n ? a.n + ' annonce' + (a.n > 1 ? 's' : '') + ' de la version' : 'aucune annonce de la version', detail: 'Peu d\'annonces de la même version (' + a.n + ') : comparer à la main' };
    if (a.ptm > c + tol) return { code: 'baisser', titre: 'Baisser à ' + argent(a.prixCible), montant: a.ecartCible, court: signe(a.ecartCible), detail: signe(a.ecartCible) + ' · ' + pct(a.ptm) + ' du marché, visé ' + pct(c) + ' à ' + a.jours + ' j' + (nb(a.joursPrix) && a.joursPrix >= 14 ? ' · prix inchangé depuis ' + a.joursPrix + ' j' : '') };
    if (a.ptm < c - tol) return { code: 'monter', titre: 'Monter à ' + argent(a.prixCible), montant: a.ecartCible, court: signe(a.ecartCible), detail: signe(a.ecartCible) + ' · ' + pct(a.ptm) + ' du marché, visé ' + pct(c) + ' à ' + a.jours + ' j' };
    return { code: 'ok', titre: 'Bien placé', court: '', detail: pct(a.ptm) + ' du marché (visé ' + pct(c) + ')' + (nb(a.rang) ? ' · ' + rangTexte(a.rang, a.n + 1) : '') };
  }
  /* Filtres « Prix » (26 oct.) : prix inchangé depuis 15 jours, plus vieux des identiques, prix à inscrire sur le site. */
  var FILTRES_PRIX = [['15', 'Prix inchangé 15 j +', 'ambre'], ['vieux', 'Plus vieux des identiques', 'rouge'], ['attente', 'À inscrire sur le site', 'bleu']];
  function testPrix(a, c) {
    if (c === '15') return nb(a.joursPrix) && a.joursPrix >= 15 && !nb(a.prixAttente);
    if (c === 'vieux') return !!a.plusVieux;
    if (c === 'attente') return nb(a.prixAttente);
    return true;
  }
  /* Plusieurs identiques (même concession, année, modèle et version connue) : le plus vieux en stock est à baisser en premier. */
  function marquerIdentiques(liste, p) {
    var groupes = {};
    liste.forEach(function (a) { if (!a.version || !a.annee) return; var k = [a.compagnie, a.annee, a.marque, a.modele, a.version].join('|'); (groupes[k] = groupes[k] || []).push(a); });
    Object.keys(groupes).forEach(function (k) {
      var g = groupes[k]; if (g.length < 2) return;
      g.sort(function (x, y) { return (y.jours || 0) - (x.jours || 0); });
      g.forEach(function (a, i) { a.identiques = g.length; a.plusVieux = i === 0; a.alertes = alertes(a, p); });
    });
    return liste;
  }
  function alertes(a, p) {
    var l = [];
    if (voitCouts() && a.coutIllisible) l.push({ t: 'Coût illisible au registre', c: 'rouge', title: 'La cellule « Coût » du registre contient « ' + String(a.coutIllisible).slice(0, 40) + ' » (Sheets l\'a transformée en date) : retapez le coût dans Occasion.' });
    if (voitCouts() && nb(a.ctm) && a.ctm > p.ctmMax) l.push({ t: 'Coût élevé : ' + pct(a.ctm) + ' du marché', c: 'rouge', title: 'Notre coût dépasse ' + p.ctmMax + ' % de la médiane du marché : peu de place pour le prix.' });
    if (nb(a.prixAttente)) l.push({ t: 'Nouveau prix ' + argent(a.prixAttente) + ' à inscrire sur le site', c: 'bleu', title: 'Enregistré dans ScanAutomax, pas encore inscrit dans D2C : cliquez le favori « Automax → D2C (prix) » dans D2C Media.' });
    if (a.prixEcrase) l.push({ t: 'Prix revenu à l\'ancien sur le site', c: 'ambre', title: 'Le prix inscrit dans D2C a été remis par le feed du DMS : changez-le aussi dans le DMS.' });
    // 26 oct. (Louis Prassinos) : un prix se revoit aux 15 jours ; parmi des identiques, le plus vieux baisse en premier.
    if (a.plusVieux) l.push({ t: 'Plus vieux de ' + a.identiques + ' identiques', c: 'rouge', title: a.identiques + ' ' + (a.nom || '') + ' ' + (a.version || '') + ' en stock : baisser celui-ci en premier.' });
    if (nb(a.joursPrix) && a.joursPrix >= 15 && !nb(a.prixAttente)) l.push({ t: 'Prix inchangé ' + a.joursPrix + ' j', c: (a.action.code === 'ok' || a.action.code === 'monter') ? 'gris' : 'ambre', title: a.joursPrixD2c ? 'Depuis le dernier prix inscrit dans D2C.' : (a.joursPrixDepuisVu ? 'Même prix depuis qu\'on le lit dans D2C.' : 'Dernier changement le ' + AMX.fmtDate(a.changeLe)) });
    if (nb(a.mds) && a.mds > p.mdsHaut) l.push({ t: 'Offre abondante (MDS ' + a.mds + ' j)', c: 'ambre', title: a.mdsActifs + ' en vente pour ' + a.mdsVendus + ' vendus en 45 jours autour de la concession (MarketCheck).' });
    else if (a.mdsLu && a.mds === null && nb(a.mdsActifs) && a.mdsActifs > 0) l.push({ t: 'Aucune vente en 45 j au marché', c: 'ambre', title: a.mdsActifs + ' en vente, aucun vendu en 45 jours (MarketCheck).' });
    else if (nb(a.mds) && a.mds < p.mdsBas) l.push({ t: 'Forte demande (MDS ' + a.mds + ' j)', c: 'vert', title: a.mdsActifs + ' en vente pour ' + a.mdsVendus + ' vendus en 45 jours (MarketCheck).' });
    if (a.elargi) l.push({ t: 'Marché élargi', c: 'gris', title: 'Moins de 3 comparables à l\'année ± 1 et km ± 30 000 : élargi à l\'année ± 2, tout km.' });
    return l;
  }
  /* Nos ventes au détail des 90 derniers jours, par modèle : le Livre des ventes (occasions, pas annulés, date de vente) et,
     pour ce qui n'y est pas (Hawkesbury n'a pas de livre), les véhicules du registre Detail passés à « vendu » (date = dernière
     mise à jour de la ligne). Délai de vente = date de vente − entrée au registre, quand le NIV y est. */
  function ventesDe(detail, livre, cie, maintenant) {
    var out = {}, tot = { n: 0, jours: [], livre: 0, registre: 0 }, entree = {}, vus = {};
    (detail || []).forEach(function (r) { var v = String(r.vin || '').toUpperCase(); if (v && r.dateAjout) entree[v] = r.dateAjout; });
    var duree = function (vin, dv) {
      var e = entree[vin]; if (!e || !dv) return null;
      var d = Math.round((new Date(String(dv).length === 10 ? dv + 'T12:00:00' : dv).getTime() - new Date(String(e).length === 10 ? e + 'T12:00:00' : e).getTime()) / 86400000);
      return nb(d) && d >= 0 && d < 730 ? d : null;
    };
    var ajouter = function (k, d, src, c) {
      [k, String(c || '').toUpperCase() + '#' + k].forEach(function (cle) { var x = out[cle] = out[cle] || { n: 0, jours: [] }; x.n++; if (nb(d)) x.jours.push(d); });
      tot.n++; tot[src]++; if (nb(d)) tot.jours.push(d);
    };
    (livre || []).forEach(function (v) {
      if (v.type !== 'usage' || v.statut === 'annulee') return;
      if (cie && String(v.compagnie || '').toUpperCase() !== cie) return;
      var dv = v.dateVente || v.dateLivraison, j = joursEntre(dv, maintenant); if (!nb(j) || j > 90) return;
      var k = cleModele([v.marque, v.modele].filter(Boolean).join(' ')); if (!k) return;
      var vin = String(v.vin || '').toUpperCase(); if (vin) vus[vin] = true;
      ajouter(k, duree(vin, dv), 'livre', v.compagnie);
    });
    (detail || []).forEach(function (r) {
      if (VENDUS.indexOf(String(r.statut || '')) < 0) return;
      if (cie && String(r.compagnie || '').toUpperCase() !== cie) return;
      var vin = String(r.vin || '').toUpperCase(); if (vin && vus[vin]) return;
      var j = joursEntre(r.maj, maintenant); if (!nb(j) || j > 90) return;
      var k = cleModele(r.modele); if (!k) return;
      ajouter(k, duree(vin, r.maj), 'registre', r.compagnie);
    });
    out._tout = tot;
    return out;
  }

  /* ------------------------------ La page ------------------------------ */
  AMX.section('analyse', {
    titre: 'Analyse occasion', icone: 'inventaire', ordre: 21,
    visible: function () { return AMX.perm('ficheAchat') || AMX.perm('changerStatut') || AMX.perm('modifierMontants') || AMX.estAdmin(); },
    monter: function (conteneur, ctx) { return new VueAnalyse(conteneur, ctx); }
  });
  function VueAnalyse(conteneur, ctx) {
    var self = this;
    injecterCss();
    this.conteneur = conteneur; this.compagnie = AMX.compagnieChoisie('inventaire');
    this.d = null; this.marche = null; this.detail = null; this.ouverts = {}; this.limite = LIMITE; this.erreurs = {};
    this.f = { q: (ctx && ctx.params && ctx.params.q) || '', action: (ctx && ctx.params && ctx.params.action) || AMX.memo.lire('anu_action', '') || '', tranche: '', tri: AMX.memo.lire('anu_tri', 'priorite'),
      prix: (ctx && ctx.params && (ctx.params.prix15 === '1' || ctx.params.prix15 === 1)) ? '15' : '' };
    this.construire();
    this.surCie = function (e) { self.compagnie = (e.detail && e.detail.compagnie) || ''; self.limite = LIMITE; self.rendre(); if (AMX.gesteMenuRecent()) self.charger(); };
    this.surDonnees = function () { self.rendre(); };
    this.surPrix = function () { var d = AMX.prixDetail && AMX.prixDetail.enCache(); self.pxdQuand = Date.now(); self._cle = null; self.rendre(); void d; };
    window.addEventListener('amx:prixDetail', this.surPrix);
    // 26 oct. : le registre en mémoire change (suppression ici ou ailleurs, relecture du serveur) → l'analyse suit tout de suite.
    this.surInventaire = function (e) { if (e && e.detail && e.detail.feuille !== 'DETAIL') return; var l = AMX.inventaire.enCache('DETAIL'); if (!Array.isArray(l)) return; self.detail = l; self.detailOk = true; self._cle = null; self.rendre(); };
    document.addEventListener('amx:inventaire', this.surInventaire);
    document.addEventListener('amx:compagnie', this.surCie);
    document.addEventListener('amx:occmarche', this.surDonnees);
    document.addEventListener('amx:openlane', this.surDonnees);
    this.charger(false);
  }
  VueAnalyse.prototype.demonter = function () {
    if (this.sel) this.sel.quitter();
    document.removeEventListener('amx:inventaire', this.surInventaire);
    window.removeEventListener('amx:prixDetail', this.surPrix);
    document.removeEventListener('amx:compagnie', this.surCie); document.removeEventListener('amx:occmarche', this.surDonnees); document.removeEventListener('amx:openlane', this.surDonnees);
  };
  VueAnalyse.prototype.charger = function (force) {
    var self = this;
    var fin = function () { self.rendre(); };
    // Copies du navigateur d'abord (affichage immédiat), puis le serveur.
    if (AMX.occMarche && !this.marche) AMX.occMarche.copie().then(function (d) { if (d && !self.marche) { self.marche = d; fin(); } });
    if (AMX.occMarche) AMX.occMarche.charger(force).then(function (d) { if (d && d.refuse) { self.erreurs.marche = d.erreur; } else self.marche = d; delete self.erreurs.marche; fin(); }, function (e) { self.erreurs.marche = AMX.erreurTexte(e); fin(); });
    chargerAnalyse(force).then(function (d) { if (d && d.refuse) self.erreurs.analyse = d.erreur; else { self.d = d; delete self.erreurs.analyse; } fin(); }, function (e) { self.erreurs.analyse = AMX.erreurTexte(e); fin(); });
    // Le registre Detail fait foi : une fois lu, un véhicule supprimé, vendu ou transféré n'est plus dans l'analyse,
    // même si la lecture du marché (calculée plus tôt sur le serveur) l'a encore.
    // 26 oct. (P0512 effacé, encore affiché) : la copie du registre gardée dans le navigateur sert à l'affichage immédiat,
    // mais elle peut dater de ce matin — plus de 2 minutes, on redemande le serveur (son cache est vidé à chaque écriture).
    var enMain = AMX.inventaire.enCache('DETAIL');
    if (Array.isArray(enMain) && !this.detailOk) { this.detail = enMain; this.detailOk = true; }
    var vieux = !AMX.inventaire.quand || Date.now() - AMX.inventaire.quand('DETAIL') > 120000;
    AMX.inventaire.lire('DETAIL', force || vieux).then(function (l) { self.detail = l || []; self.detailOk = Array.isArray(l); self._cle = null; fin(); }, function () { self.detail = self.detail || []; fin(); });
    if (AMX.openlane && AMX.openlane.charger) AMX.openlane.charger(false).then(fin, function () {});
    if (AMX.prixDetail) AMX.prixDetail.charger(force).then(function () { self.pxdQuand = Date.now(); self._cle = null; fin(); }, function () {});
    if (AMX.manheim && AMX.manheim.charger) AMX.manheim.charger(false).then(function () { self._cle = null; fin(); }, function () {});
    // Nos ventes : le Livre des ventes complet (copie du navigateur d'abord), si la personne y a accès.
    if (AMX.ventes && AMX.ventes.charger && (!AMX.sections.ventes || !AMX.sections.ventes.visible || AMX.sections.ventes.visible())) {
      /* 6 déc. (v535, vitesse) : la liste légère du livre (petit script, ~3 s) — ventesDe n'a besoin que de compagnie, type, statut, dates, NIV, marque, modèle ; le livre complet de toutes les années prenait 17 s */
      AMX.get({ ventes: 1, mois: 'tout', leger: 1 }, { gz: true, secours: false, discret: true, delai: 90000 }).then(function (d) { if (d && Array.isArray(d.ventes)) { self.livre = d.ventes; self._cle = null; fin(); } }, function () {});
    }
  };
  VueAnalyse.prototype.construire = function () {
    var self = this;
    this.elSous = h('p', 'Chargement…');
    this.btnReglages = h('button.btn', { type: 'button', html: (I.reglages || I.outils || '') + '<span>Réglages</span>', onclick: function () { self.reglages(); } });
    this.btnExport = h('button.btn', { type: 'button', html: (I.telecharger || '') + '<span>Exporter Excel</span>', onclick: function () { self.exporter(); } });
    this.btnRafraichir = h('button.btn', { type: 'button', html: (I.rafraichir || '') + '<span>Rafraîchir</span>', onclick: function () { self.charger(true); AMX.toast('Analyse relue', 'ok'); } });
    this.btnMds = h('button.btn', { type: 'button', html: (I.rafraichir || '') + '<span>Lire des MDS maintenant</span>', onclick: function (e) { self.lireMds(e.currentTarget); } });
    this.btnVersions = h('button.btn', { type: 'button', html: (I.rafraichir || '') + '<span>Décoder les versions manquantes</span>', onclick: function (e) { self.decoderVersions(e.currentTarget); } });
    this.elListe = h('div.carte.anu-liste');
    // 26 oct. : « Sélectionner » — cliquer ou glisser sur les occasions, puis Supprimer (droit « Supprimer »).
    this.sel = AMX.modeSelection({ liste: this.elListe, selecteur: '.anu-rangee', actions: [
      AMX.perm('supprimer') ? { texte: 'Supprimer', icone: I.corbeille, danger: true, action: function (vins, vider) {
        AMX.inventaire.supprimer(vins, { feuille: 'DETAIL' }).then(function (faits) { if (faits) vider(); });
      } } : null] });
    var actions = [this.btnRafraichir, this.btnMds, this.btnVersions, this.btnExport, this.btnReglages];
    this.elActions = h('div.actions', AMX.actionsEntete ? AMX.actionsEntete(actions, [this.btnReglages]) : actions);
    /* 27 oct. (Maxime : « le bouton Sélectionner devrait être juste en haut des stocks et de la case à cocher ») : au-dessus de la liste, à gauche. */
    this.elOutilsListe = h('div.outils-liste.anu-outils', [this.sel.bouton]);
    this.elCies = h('div.barre-cies');
    this.elQ = h('input.saisie#anu-recherche', { type: 'search', placeholder: '# stock, modèle, NIV…', 'aria-label': 'Chercher une occasion', autocomplete: 'off', value: this.f.q,
      oninput: AMX.debounce(function (e) { self.f.q = e.target.value; self.limite = LIMITE; self.rafraichir(); }, 150),
      onkeydown: function (e) { if (e.key === 'Escape' && self.elQ.value) { e.stopPropagation(); self.elQ.value = ''; self.f.q = ''; self.rafraichir(); } } });
    this.elTri = h('select.saisie#anu-tri', { 'aria-label': 'Trier', onchange: function () { self.f.tri = self.elTri.value; AMX.memo.ecrire('anu_tri', self.f.tri); self.rafraichir(); } },
      TRIS.map(function (t) { return h('option', { value: t[0], text: 'Tri : ' + t[1] }); }));
    this.elTri.value = this.f.tri;
    /* 18 nov. (Maxime : « refais ce tableau, j'aime pas plein de bulles, inspire-toi de ce qui existe sur le marché ») : plus de
       pastilles. Deux tableaux cliquables à la façon de vAuto (la liste de travail et les tranches d'âge) : une ligne = un filtre. */
    this.elQuoi = h('div.carte.anu-quoi');
    this.elAges = h('div.carte.anu-ages');
    this.elPxd = h('div.anu-pxd');
    this.elFiltres = h('div.anu-haut', [
      h('div.anu-ligne.anu-chercher', [h('div.recherche.inv2-recherche', [h('span', { html: I.recherche }), this.elQ]), this.elTri])]);
    /* 5 déc. (Maxime : « simple, sans petits caractères ») : les gros chiffres d'abord, puis « Quoi faire » ; « Âge du stock »
       se replie (ouvert d'office quand une tranche d'âge filtre la liste). */
    this.elDeux = h('div.anu-deux', [this.elQuoi, this.elAges]);
    this.elPortee = h('div.portee-chiffres');
    this.elKpis = h('div.kpis.anu-kpis');
    this.elCiesTable = h('div.carte.anu-cies');
    /* 20 déc. (nouvelle disposition, modèle d'Occasion v676) : 4 grosses tuiles qui filtrent, une ligne « À voir », une rangée
       recherche · conseil · âge · tri · Sélectionner, puis la liste ; les tableaux de chiffres sont repliés dans « Détail des chiffres ». */
    this.ui2 = document.documentElement.classList.contains('ui2');
    if (this.ui2) {
      injecterCss2();
      this.elTuiles2 = h('div.anu2-tuiles');
      this.elAFaire2 = h('div.anu2-afaire');
      this.elConseil = h('select.saisie', { 'aria-label': 'Conseil', onchange: function () { self.f.action = self.elConseil.value; AMX.memo.ecrire('anu_action', self.f.action); self.limite = LIMITE; self.rafraichir(); } });
      this.elAge = h('select.saisie', { 'aria-label': 'Âge en stock', onchange: function () { self.f.tranche = self.elAge.value; self.limite = LIMITE; self.rafraichir(); } });
      this.elFiltres = h('div.anu2-filtres', [h('div.recherche.inv2-recherche.anu2-q', [h('span', { html: I.recherche }), this.elQ]),
        h('div.anu2-choix', [this.elConseil, this.elAge, this.elTri]), this.sel.bouton]);
      this.elDetail = h('details.anu2-detail', { open: AMX.memo.lire('anu_detail', '') === '1', ontoggle: function () { AMX.memo.ecrire('anu_detail', self.elDetail.open ? '1' : ''); } },
        [h('summary', { text: 'Détail des chiffres (âge du stock, par conseil, par concession)' }), this.elKpis, this.elDeux, this.elCiesTable]);
      this.conteneur.appendChild(h('div.page.anu-page.anu2', [h('div.entete-page.anu2-tete', [h('div', [h('h1', 'Analyse occasion'), this.elSous]), this.elActions]),
        this.elCies, this.elPxd, this.elTuiles2, this.elAFaire2, this.elFiltres, this.elPortee, this.elListe, this.elDetail]));
      return;
    }
    this.conteneur.appendChild(h('div.page.anu-page', [h('div.entete-page', [h('div', [h('h1', 'Analyse occasion'), this.elSous]), this.elActions]),
      this.elCies, this.elPxd, this.elFiltres, this.elPortee, this.elKpis, this.elDeux, this.elCiesTable, this.elOutilsListe, this.elListe]));
  };
  /* Nouvelle disposition : les 4 grosses tuiles (un clic = filtre, un 2e clic le retire) et la ligne « À voir ». */
  VueAnalyse.prototype.rendreTuiles2 = function () {
    var self = this, f = this.f, couts = voitCouts();
    var pourA = this.filtrer('action'), pourP = this.filtrer('prix');
    var choisirA = function (code) { return function () { f.action = f.action === code ? '' : code; AMX.memo.ecrire('anu_action', f.action); self.limite = LIMITE; self.rafraichir(); }; };
    var choisirP = function (code) { return function () { f.prix = f.prix === code ? '' : code; self.limite = LIMITE; self.rafraichir(); }; };
    var de = function (code) { return pourA.filter(function (a) { return a.action.code === code; }); };
    var tuile = function (code, ton, titre, l, sous) {
      return h('button.anu2-tuile' + (ton ? '.' + ton : '') + (f.action === code ? '.actif' : ''), { type: 'button', 'aria-pressed': f.action === code ? 'true' : 'false',
        title: f.action === code ? 'Retirer ce filtre' : 'Voir seulement celles-là', onclick: choisirA(code) }, [h('b', { text: AMX.fmtNombre(l.length) }), h('span', { text: titre }), sous ? h('small', { text: sous }) : null]);
    };
    var baisser = de('baisser'), gros = de('gros'), sans = de('sansprix'), ok = de('ok');
    var ecB = somme(baisser.map(function (a) { return a.ecartCible; }));
    var ageG = moyenne(gros.map(function (a) { return a.jours; }));
    AMX.vider(this.elTuiles2);
    [tuile('baisser', baisser.length ? 'rouge' : '', 'À baisser', baisser, baisser.length && nb(ecB) ? signe(ecB) + ' au total' : ''),
      tuile('gros', gros.length ? 'ambre' : '', 'Envisager le gros', gros, nb(ageG) ? Math.round(ageG) + ' j en moyenne' : ''),
      tuile('sansprix', sans.length ? 'ambre' : '', 'Sans prix affiché', sans, sans.length ? 'pas sur le site' : ''),
      tuile('ok', 'vert', 'Bien placés', ok, pourA.length ? Math.round(ok.length / pourA.length * 100) + ' % du stock' : '')].forEach(function (t) { self.elTuiles2.appendChild(t); });
    AMX.vider(this.elAFaire2);
    var bouts = [];
    [['version', 'Version à préciser'], ['valider', 'Prix à valider'], ['monter', 'À monter']].forEach(function (x) {
      var n = de(x[0]).length; if (!n && f.action !== x[0]) return;
      bouts.push(h('button' + (f.action === x[0] ? '.actif' : ''), { type: 'button', text: x[1] + ' (' + n + ')', onclick: choisirA(x[0]) }));
    });
    FILTRES_PRIX.forEach(function (x) {
      var n = pourP.filter(function (a) { return testPrix(a, x[0]); }).length; if (!n && f.prix !== x[0]) return;
      bouts.push(h('button' + (f.prix === x[0] ? '.actif' : ''), { type: 'button', text: x[1] + ' (' + n + ')', onclick: choisirP(x[0]) }));
    });
    if (bouts.length) { this.elAFaire2.appendChild(h('span', { text: 'À voir :' })); bouts.forEach(function (b) { self.elAFaire2.appendChild(b); }); }
    // Menus : conseil et âge, comptés avec les autres filtres.
    AMX.vider(this.elConseil);
    this.elConseil.appendChild(h('option', { value: '', text: 'Tous les conseils (' + pourA.length + ')' }));
    ACTIONS.slice().sort(function (a, b) { return a[3] - b[3]; }).forEach(function (a) { var n = de(a[0]).length; if (n || f.action === a[0]) self.elConseil.appendChild(h('option', { value: a[0], text: a[1] + ' (' + n + ')' })); });
    this.elConseil.value = f.action || '';
    var p = this.p(), pourT = this.filtrer('tranche');
    AMX.vider(this.elAge);
    this.elAge.appendChild(h('option', { value: '', text: 'Tous les âges' }));
    p.tranches.forEach(function (t, i) { var n = pourT.filter(function (a) { return a.tranche === i; }).length; if (n || String(f.tranche) === String(i)) self.elAge.appendChild(h('option', { value: String(i), text: libTranche(i, p.tranches) + ' (' + n + ')' })); });
    this.elAge.value = String(f.tranche);
    void couts;
  };
  VueAnalyse.prototype.p = function () { return params(this.d); };
  /* Toutes nos occasions au détail : le registre Detail (en stock, acheté, transit) et ce que le Prix du marché en sait. */
  VueAnalyse.prototype.base = function () {
    var self = this, cle = [this.detailOk ? 1 : 0, this.d ? this.d.genereLe : '', this.marche ? this.marche.calculeLe || this.marche.le : '', this.detail ? this.detail.length : -1, this.livre ? this.livre.length : -1, AMX.inventaire.quand ? AMX.inventaire.quand('DETAIL') : 0,
      AMX.openlane && AMX.openlane.enCache && AMX.openlane.enCache() ? Object.keys(AMX.openlane.enCache()).length : 0, this.pxdQuand || 0].join('|');
    if (this._cle === cle && this._base) return this._base;
    var p = this.p(), maintenant = Date.now(), mParVin = {};
    ((this.marche && this.marche.vehicules) || []).forEach(function (m) { if (m && m.vin) mParVin[String(m.vin).toUpperCase()] = m; });
    var ctx = { p: p, maintenant: maintenant, mds: (this.d && this.d.mds) || {}, ventes: ventesDe(this.detail, this.livre, '', maintenant) };
    var vus = {}, out = [];
    (this.detail || []).forEach(function (r) {
      var vin = String(r.vin || '').toUpperCase(); if (!vin || STOCK.indexOf(String(r.statut || '')) < 0 || vus[vin]) return;
      if (AMX.codesPour) { var codes = AMX.codesPour('inventaire'); if (Array.isArray(codes) && codes.indexOf(String(r.compagnie || '').toUpperCase()) < 0) return; }
      vus[vin] = true; out.push(analyser(r, mParVin[vin] || null, ctx));
    });
    // Véhicules connus du marché seulement : seulement quand le registre n'a pas pu être lu (repli).
    if (!this.detailOk) Object.keys(mParVin).forEach(function (vin) { if (!vus[vin]) { vus[vin] = true; out.push(analyser(null, mParVin[vin], ctx)); } });
    marquerIdentiques(out, p);
    this._cle = cle; this._base = out; this._ctx = ctx;
    void self;
    return out;
  };
  VueAnalyse.prototype.filtrer = function (sauf) {
    var f = this.f, cie = this.compagnie;
    return this.base().filter(function (a) {
      if (cie && a.compagnie !== cie) return false;
      if (sauf !== 'action' && f.action && a.action.code !== f.action) return false;
      if (sauf !== 'tranche' && f.tranche !== '' && String(a.tranche) !== String(f.tranche)) return false;
      if (sauf !== 'prix' && f.prix && !testPrix(a, f.prix)) return false;
      if (f.q && !AMX.correspond([a.stock, a.vin, a.nom, a.texte, a.version, a.versionTexte, COURTS[a.compagnie], a.action.titre], f.q)) return false;
      return true;
    });
  };
  VueAnalyse.prototype.trier = function (l) {
    var t = this.f.tri, c = l.slice();
    var v = function (a) {
      if (t === 'jours') return nb(a.jours) ? a.jours : -1;
      if (t === 'ptm') return nb(a.ptm) ? a.ptm : -1e6;
      if (t === 'ctm') return nb(a.ctm) ? a.ctm : -1e6;
      if (t === 'profit') return nb(a.profitAff) ? a.profitAff : -1e9;
      if (t === 'mds') return nb(a.mds) ? a.mds : (a.mdsLu && nb(a.mdsActifs) ? 1e5 : -1);
      return 0;
    };
    if (t === 'modele') c.sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), 'fr'); });
    else if (t === 'priorite') c.sort(function (a, b) { return ((A_LIB[a.action.code] || {}).o - (A_LIB[b.action.code] || {}).o) || ((b.jours || 0) - (a.jours || 0)); });
    else c.sort(function (a, b) { return v(b) - v(a); });
    return c;
  };
  VueAnalyse.prototype.rendre = function () {
    var self = this, d = this.d, m = this.marche, p = this.p();
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: this.compagnie, onchange: function (c) { self.compagnie = c; self.limite = LIMITE; self.rendre(); } });
    var bouts = [], detail = [];
    var court = function (iso) { var t = AMX.dateDe ? AMX.dateDe(iso) : new Date(iso); return t && isFinite(t.getTime()) ? t.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }) : ''; };
    if (m && m.le) bouts.push('Marché du ' + court(m.le)); else if (m) bouts.push('Marché pas encore lu (le lundi)');
    var ps = (m && m.prixSite) || {}, cies = Object.keys(ps);
    if (cies.length) {
      var plusVieux = cies.map(function (c) { return ps[c].le; }).sort()[0];
      bouts.push('nos prix du ' + court(plusVieux));
      detail.push('Nos prix (site de la concession) : ' + cies.map(function (c) { return (COURTS[c] || c) + ' ' + AMX.fmtDate(ps[c].le); }).join(', '));
    }
    if (d && d.etat) detail.push('MDS : ' + d.etat.aJour + ' / ' + d.etat.cles + ' modèles à jour' + (d.etat.erreur ? ' (' + d.etat.erreur + ')' : ''));
    if (d && d.ancien) bouts.push('réglages par défaut');
    var errs = Object.keys(this.erreurs).map(function (k) { return self.erreurs[k]; });
    this.elSous.textContent = (errs.length ? errs.join(' · ') + ' — ' : '') + (bouts.length ? bouts.join(' · ') : 'Chargement…');
    this.elSous.title = detail.join('\n');
    this.btnVersions.hidden = !(d && d.admin && !d.ancien);
    this.btnReglages.hidden = !peutRegler(d);
    this.btnMds.hidden = !(d && d.admin && !d.ancien && p.mdsActif);
    if (AMX.prixDetail && AMX.prixDetail.peut() && AMX.prixDetail.enCache()) AMX.prixDetail.carte(this.elPxd, { compagnie: this.compagnie, siBesoin: true });
    if (!this.detail && !m) return;
    this.rafraichir();
  };
  VueAnalyse.prototype.rafraichir = function () {
    var self = this, f = this.f, p = this.p();
    if (this.ui2) this.rendreTuiles2();
    this.rendreQuoi();
    this.rendreAges();
    var liste = this.trier(this.filtrer());
    var actifs = [];
    if (f.q) actifs.push('« ' + f.q + ' »');
    if (f.action) actifs.push((A_LIB[f.action] || {}).t);
    if (f.tranche !== '') actifs.push(libTranche(Number(f.tranche), p.tranches));
    if (f.prix) actifs.push(FILTRES_PRIX.filter(function (x) { return x[0] === f.prix; })[0][1]);
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: ['occasion', 'occasions'], contexte: [this.compagnie ? COURTS[this.compagnie] || this.compagnie : 'toutes les concessions', 'registre Detail'],
      filtres: actifs, effacer: function () { f.q = ''; f.action = ''; f.tranche = ''; f.prix = ''; self.elQ.value = ''; AMX.memo.ecrire('anu_action', ''); self.rafraichir(); } });
    this.rendreKpis(liste);
    this.rendreCies(liste);
    this.rendreListe(liste);
  };
  VueAnalyse.prototype.rendreKpis = function (liste) {
    var p = this.p(), couts = voitCouts();
    AMX.vider(this.elKpis);
    var tuile = function (val, lib, sous, cls, titre) { return h('div.kpi.inv2-fixe' + (cls ? '.' + cls : ''), { title: titre || '' }, [h('div.valeur', { text: val }), h('div.libelle', { text: lib }), sous ? h('div.sous', { text: sous }) : null]); };
    var ageMoy = moyenne(liste.map(function (a) { return a.jours; }));
    var vieux = liste.filter(function (a) { return nb(a.jours) && a.jours > 60; }).length, pVieux = liste.length ? Math.round(vieux / liste.length * 100) : 0;
    var avecPtm = liste.filter(function (a) { return nb(a.ptm); });
    var ptmMoy = moyenne(avecPtm.map(function (a) { return a.ptm; })), cibleMoy = moyenne(avecPtm.map(function (a) { return a.cible; }));
    var coutTot = somme(liste.map(function (a) { return a.cout; }));
    var baisser = liste.filter(function (a) { return a.action.code === 'baisser'; }), monter = liste.filter(function (a) { return a.action.code === 'monter'; });
    var gros = liste.filter(function (a) { return a.action.code === 'gros'; });
    this.elKpis.appendChild(tuile(AMX.fmtNombre(liste.length), 'Occasions', couts && coutTot ? argent(coutTot) + ' au coût' : ''));
    this.elKpis.appendChild(tuile(nb(ageMoy) ? Math.round(ageMoy) + ' j' : '—', 'Âge moyen', pVieux + ' % au-delà de 60 j', pVieux > 10 ? 'neg' : '', 'Repères : 60 à 70 % du stock à 30 jours et moins, au plus 5 % au-delà de 60 jours.'));
    this.elKpis.appendChild(tuile(pct(ptmMoy), '% du marché', nb(cibleMoy) ? 'visé ' + pct(cibleMoy) : '', nb(ptmMoy) && nb(cibleMoy) && ptmMoy > cibleMoy + p.tolerance ? 'neg' : '',
      'Notre prix ÷ médiane des annonces de la même version, ajustée à notre km (' + avecPtm.length + ' occasions avec prix et marché).'));
    this.elKpis.appendChild(tuile(AMX.fmtNombre(baisser.length) + ' · ' + AMX.fmtNombre(monter.length), 'À baisser · à monter', baisser.length || monter.length ? signe(somme(baisser.map(function (a) { return a.ecartCible; }))) + ' · ' + signe(somme(monter.map(function (a) { return a.ecartCible; }))) : '', baisser.length ? 'neg' : ''));
    this.elKpis.appendChild(tuile(AMX.fmtNombre(gros.length), 'Envisager le gros', p.ageGros + ' j et plus', gros.length ? 'neg' : ''));
  };
  /* 18 nov. — une ligne cliquable d'un tableau-filtre (Entrée et Espace comptent comme un clic) et sa barre de part. */
  function ligneFiltre(actif, clic, cellules, cls) {
    return h('tr' + (cls ? '.' + cls : '') + (actif ? '.actif' : ''), { tabindex: '0', role: 'button', 'aria-pressed': actif ? 'true' : 'false', title: actif ? 'Retirer ce filtre' : 'Voir ces occasions', onclick: clic,
      onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clic(); } } }, cellules.filter(Boolean));
  }
  function partEl(part, couleur) {
    return h('div.anu-part', [h('div.anu-barre', [h('i' + (couleur ? '.' + couleur : ''), { style: 'width:' + Math.min(100, Math.round(part)) + '%' })]), h('span', { text: Math.round(part) + ' %' })]);
  }
  function nomEl(lib, couleur) { return h('span.anu-nom', [h('i.anu-pt' + (couleur ? '.' + couleur : '')), h('b', { text: lib })]); }
  var TITRES_COL = { 'Occ.': 'Occasions', 'Âge moy.': 'Âge moyen (jours en stock)', 'Écart au visé': 'Somme des écarts entre notre prix et le prix visé (médiane du marché × % visé pour l\'âge).',
    'Au coût': 'Somme des coûts de ces occasions', 'Part': 'Part des occasions de la liste', 'Visé': '% du marché visé pour cet âge (Réglages)', '% coût': 'Notre coût ÷ médiane du marché', '% du marché': 'Notre prix ÷ médiane des annonces de la même version, ajustée à notre km' };
  function clsAge(i, tranches) { return i >= tranches.length - 2 ? 'rouge' : (i >= 2 ? 'ambre' : 'vert'); }
  /* « Quoi faire » : la liste de travail (un conseil par ligne) et le suivi des prix. Une ligne = un filtre ; les nombres
     tiennent compte des autres filtres (recherche, âge…), comme les pastilles d'avant. */
  /* 7 déc. (Maxime : « revoir le visuel de Quoi faire et Âge du stock, ce n'est pas beau ») : de grosses tuiles au lieu des
     tableaux. Une tuile = un filtre (un 2e clic le retire) ; les nombres tiennent compte des autres filtres. */
  function tuileFiltre(actif, clic, couleur, titre, n, lignes, titreInfo) {
    return h('button.anu-tuile' + (couleur ? '.' + couleur : '') + (actif ? '.actif' : ''), { type: 'button', 'aria-pressed': actif ? 'true' : 'false',
      title: titreInfo || (actif ? 'Retirer ce filtre' : 'Voir ces occasions'), onclick: clic }, [
      h('span.anu-tuile-titre', { text: titre }),
      h('span.anu-tuile-n', { text: AMX.fmtNombre(n) }),
      h('span.anu-tuile-sous', lignes.filter(Boolean).map(function (l) { return h('span', typeof l === 'string' ? { text: l } : l); }))]);
  }
  VueAnalyse.prototype.rendreQuoi = function () {
    var self = this, f = this.f, couts = voitCouts();
    AMX.vider(this.elQuoi);
    var pourA = this.filtrer('action'), pourP = this.filtrer('prix');
    var choisirA = function (code) { f.action = f.action === code ? '' : code; AMX.memo.ecrire('anu_action', f.action); self.limite = LIMITE; self.rafraichir(); };
    var choisirP = function (code) { f.prix = f.prix === code ? '' : code; self.limite = LIMITE; self.rafraichir(); };
    var sous = function (l, base, montant) {
      var age = moyenne(l.map(function (a) { return a.jours; })), ec = montant ? somme(l.map(function (a) { return a.ecartCible; })) : null, ct = couts ? somme(l.map(function (a) { return a.cout; })) : null;
      return [(base ? Math.round(l.length / base * 100) : 0) + ' % du stock' + (nb(age) ? ' · ' + Math.round(age) + ' j en moy.' : ''),
        montant && l.length && nb(ec) ? { text: 'Écart au prix visé : ' + signe(ec), class: ec < 0 ? 'neg' : 'bleu' } : null,
        ct ? 'Au coût : ' + argent(ct) : null];
    };
    var tuiles = [];
    ACTIONS.slice().sort(function (a, b) { return a[3] - b[3]; }).forEach(function (a) {
      var l = pourA.filter(function (x) { return x.action.code === a[0]; });
      if (!l.length && f.action !== a[0]) return;
      tuiles.push(tuileFiltre(f.action === a[0], function () { choisirA(a[0]); }, a[2], a[1], l.length, sous(l, pourA.length, a[0] === 'baisser' || a[0] === 'monter')));
    });
    var prix = [];
    FILTRES_PRIX.forEach(function (x) {
      var l = pourP.filter(function (a) { return testPrix(a, x[0]); });
      if (!l.length && f.prix !== x[0]) return;
      prix.push(tuileFiltre(f.prix === x[0], function () { choisirP(x[0]); }, x[2], x[1], l.length, sous(l, pourP.length, false)));
    });
    var filtre = f.action || f.prix;
    var tete = h('div.anu-titre', [h('h3', 'Quoi faire'), h('span.anu-titre-n', { text: AMX.fmtNombre(pourA.length) + ' occasion' + (pourA.length > 1 ? 's' : '') }),
      filtre ? h('button.btn.petit.fantome', { type: 'button', text: 'Tout voir', onclick: function () { f.action = ''; f.prix = ''; AMX.memo.ecrire('anu_action', ''); self.limite = LIMITE; self.rafraichir(); } }) : null].filter(Boolean));
    this.elQuoi.appendChild(h('div.carte-corps', [tete,
      tuiles.length ? h('div.anu-tuiles', tuiles) : h('div.doux', { text: 'Aucune occasion pour cette recherche.' }),
      prix.length ? h('div.anu-sous-titre', { text: 'Suivi des prix' }) : null,
      prix.length ? h('div.anu-tuiles.petites', prix) : null].filter(Boolean)));
  };
  /* « Âge du stock » : une grande barre (une couleur par tranche, cliquable) puis une tuile par tranche avec le % du marché
     contre le % visé. */
  VueAnalyse.prototype.rendreAges = function () {
    var self = this, f = this.f, p = this.p(), couts = voitCouts();
    AMX.vider(this.elAges);
    var liste = this.filtrer('tranche');
    var choisir = function (i) { f.tranche = String(f.tranche) === String(i) ? '' : i; self.limite = LIMITE; self.rafraichir(); };
    var n = liste.length;
    var tranches = p.tranches.map(function (t, i) {
      var l = liste.filter(function (a) { return a.tranche === i; });
      return { i: i, t: t, l: l, part: n ? l.length / n * 100 : 0, ptm: moyenne(l.map(function (a) { return a.ptm; })), ctm: moyenne(l.map(function (a) { return a.ctm; })),
        baisser: l.filter(function (a) { return a.action.code === 'baisser'; }).length, c: clsAge(i, p.tranches) };
    });
    var barre = h('div.anu-age-barre', tranches.filter(function (x) { return x.l.length; }).map(function (x) {
      return h('button.anu-age-seg.' + x.c + (String(f.tranche) === String(x.i) ? '.actif' : ''), { type: 'button', style: 'flex-grow:' + x.l.length,
        title: libTranche(x.i, p.tranches) + ' : ' + x.l.length + ' (' + Math.round(x.part) + ' %)', onclick: function () { choisir(x.i); } },
        [h('span', { text: x.part >= 7 ? Math.round(x.part) + ' %' : '' })]);
    }));
    var j30 = liste.filter(function (a) { return nb(a.jours) && a.jours <= 30; }).length, j60 = liste.filter(function (a) { return nb(a.jours) && a.jours > 30 && a.jours <= 60; }).length, j60p = n - j30 - j60;
    var pc = function (k) { return n ? Math.round(k / n * 100) : 0; };
    var reperes = n ? h('div.anu-reperes', { title: 'Repères : 60 à 70 % à 30 j et moins, au plus 25 % de 31 à 60 j, au plus 5 % au-delà de 60 j.' }, [
      h('div', [h('b.pos', { text: pc(j30) + ' %' }), h('span', { text: '30 j et moins' }), h('small', { text: 'visé 60-70 %' })]),
      h('div', [h('b.' + (pc(j60) > 25 ? 'neg' : 'pos'), { text: pc(j60) + ' %' }), h('span', { text: '31 à 60 j' }), h('small', { text: 'au plus 25 %' })]),
      h('div', [h('b.' + (pc(j60p) > 5 ? 'neg' : 'pos'), { text: pc(j60p) + ' %' }), h('span', { text: 'au-delà de 60 j' }), h('small', { text: 'au plus 5 %' })])]) : null;
    var tuiles = tranches.map(function (x) {
      var ecart = nb(x.ptm) && nb(x.t.cible) ? x.ptm - x.t.cible : null;
      var cls = !nb(ecart) ? '' : (ecart > p.tolerance ? 'neg' : (ecart < -p.tolerance ? 'bleu' : 'pos'));
      return tuileFiltre(String(f.tranche) === String(x.i), function () { choisir(x.i); }, x.c, libTranche(x.i, p.tranches), x.l.length, [
        Math.round(x.part) + ' % du stock',
        nb(x.ptm) ? { text: pct(x.ptm) + ' du marché (visé ' + pct(x.t.cible) + ')', class: cls } : 'Marché : —',
        couts && nb(x.ctm) ? { text: 'Coût : ' + pct(x.ctm) + ' du marché', class: x.ctm > p.ctmMax ? 'neg' : '' } : null,
        x.baisser ? { text: x.baisser + ' à baisser', class: 'neg' } : null]);
    });
    var tete = h('div.anu-titre', [h('h3', 'Âge du stock'),
      f.tranche !== '' ? h('button.btn.petit.fantome', { type: 'button', text: 'Tout le stock', onclick: function () { f.tranche = ''; self.limite = LIMITE; self.rafraichir(); } }) : null].filter(Boolean));
    this.elAges.appendChild(h('div.carte-corps', [tete, n ? barre : h('div.doux', { text: 'Aucune occasion.' }), reperes, h('div.anu-tuiles.ages', tuiles)].filter(Boolean)));
  };
  VueAnalyse.prototype.rendreCies = function (liste) {
    var self = this, p = this.p(), couts = voitCouts();
    AMX.vider(this.elCiesTable);
    var codes = {}; liste.forEach(function (a) { codes[a.compagnie] = true; });
    var cs = Object.keys(codes).filter(Boolean);
    if (this.compagnie || cs.length < 2) { this.elCiesTable.hidden = true; return; }
    this.elCiesTable.hidden = false;
    var lignes = cs.map(function (c) {
      var l = liste.filter(function (a) { return a.compagnie === c; });
      return { c: c, n: l.length, age: moyenne(l.map(function (a) { return a.jours; })), vieux: l.filter(function (a) { return nb(a.jours) && a.jours > 60; }).length,
        ptm: moyenne(l.map(function (a) { return a.ptm; })), ctm: moyenne(l.map(function (a) { return a.ctm; })), baisser: l.filter(function (a) { return a.action.code === 'baisser'; }).length,
        gros: l.filter(function (a) { return a.action.code === 'gros'; }).length, sansPrix: l.filter(function (a) { return a.action.code === 'sansprix'; }).length };
    }).sort(function (a, b) { return b.n - a.n; });
    var tete = ['Concession', 'Occasions', 'Âge moyen', 'Au-delà de 60 j', '% du marché', couts ? '% coût' : null, 'À baisser', 'Gros'].filter(function (x) { return x !== null; });
    this.elCiesTable.appendChild(h('div.carte-corps', [h('div.anu-titre', [h('h3', 'Par concession')]),
      h('div.anu-defile', [h('table.anu-table', [h('thead', [h('tr', tete.map(function (t, i) { return h('th' + (i ? '.num' : ''), { text: t }); }))]),
        h('tbody', lignes.map(function (r) {
          return h('tr', { tabindex: '0', title: 'Voir cette concession', onclick: function () { AMX.choisirCompagnie(r.c); } }, [
            h('td', [h('b', { text: COURTS[r.c] || r.c })]), h('td.num', { text: AMX.fmtNombre(r.n) }), h('td.num', { text: nb(r.age) ? Math.round(r.age) + ' j' : '—' }),
            h('td.num' + (r.n && r.vieux / r.n > 0.1 ? '.neg' : ''), { text: r.vieux + ' (' + (r.n ? Math.round(r.vieux / r.n * 100) : 0) + ' %)' }), h('td.num', { text: pct(r.ptm) }),
            couts ? h('td.num' + (nb(r.ctm) && r.ctm > p.ctmMax ? '.neg' : ''), { text: pct(r.ctm) }) : null,
            h('td.num' + (r.baisser ? '.neg' : ''), { text: String(r.baisser) }), h('td.num', { text: String(r.gros) })].filter(Boolean));
        }))])])]));
    void self;
  };
  VueAnalyse.prototype.rendreListe = function (liste) {
    var self = this;
    AMX.vider(this.elListe);
    if (!this.detail && !this.marche) { this.elListe.appendChild(AMX.chargeur ? AMX.chargeur('Analyse des occasions', { compact: true }) : h('div.vide', 'Chargement…')); return; }
    if (!liste.length) { this.elListe.appendChild(h('div.vide', [h('div', { html: I.filtre }), h('h3', 'Aucune occasion pour ces filtres'), h('div', { text: 'Effacez les filtres ou choisissez « Tous ».' })])); return; }
    /* 18 nov. : un clic sur un titre de colonne trie la liste (comme le menu « Tri »). */
    var tetes = [['anu-veh', 'Occasion', 'modele'], ['anu-age', 'Âge', 'jours'], ['anu-prix', 'Notre prix', ''], ['anu-marche', 'Marché', ''], ['anu-ptm', '% du marché', 'ptm'], ['anu-conseil', 'Conseil', 'priorite'], ['anu-act', '', '']];
    this.elListe.appendChild(h('div.anu-rangee.anu-tete', tetes.map(function (t) {
      if (!t[2]) return h('div.' + t[0], { text: t[1] });
      var actif = self.f.tri === t[2];
      return h('div.' + t[0], [h('button.anu-trier' + (actif ? '.actif' : ''), { type: 'button', title: 'Trier par ' + t[1].toLowerCase(), 'aria-pressed': actif ? 'true' : 'false', text: t[1] + (actif ? (t[2] === 'modele' ? ' ▴' : ' ▾') : ''),
        onclick: function (e) { e.stopPropagation(); self.f.tri = t[2]; AMX.memo.ecrire('anu_tri', t[2]); self.elTri.value = t[2]; self.rafraichir(); } })]);
    })));
    liste.slice(0, this.limite).forEach(function (a) { self.elListe.appendChild(self.rangee(a)); });
    if (liste.length > this.limite) this.elListe.appendChild(h('button.btn.anu-plus', { type: 'button', text: 'Afficher ' + Math.min(LIMITE, liste.length - this.limite) + ' de plus (' + (liste.length - this.limite) + ' restants)', onclick: function () { self.limite += LIMITE; self.rafraichir(); } }));
  };
  /* Une rangée : l'essentiel seulement (version, âge, prix, marché, % du marché, conseil) ; le reste dans « Détails ». */
  VueAnalyse.prototype.rangee = function (a) {
    var self = this, p = this.p(), ouvert = !!this.ouverts[a.vin];
    var basculer = function () { self.ouverts[a.vin] = !self.ouverts[a.vin]; self.rafraichir(); };
    var versionEl = a.version ? h('span.anu-version', { text: a.version, title: 'Version : ' + (a.versionTexte || a.version) + ' (' + ({ manuel: 'précisée à la main', d2c: 'site de la concession', annonce: 'notre annonce', decodeur: 'décodeur' }[a.versionSource] || 'source inconnue') + ')' })
      : (a.verdictMarche === 'version' ? h('button.anu-version.manque', { type: 'button', text: 'Version à préciser', onclick: function (e) { e.stopPropagation(); self.preciserVersion(a); } }) : null);
    var alerte = a.alertes[0];
    var veh = h('div.anu-veh', [AMX.logoMarque ? AMX.logoMarque(nomMarque(a.marque) || String(a.texte || '').split(' ')[0], 'petit') : null, h('div', [
      h('div.nom', [h('a', { href: AMX.inventaire.lien ? AMX.inventaire.lien('DETAIL', { vin: a.vin }) : '#', text: a.nom || a.vin, title: 'Ouvrir dans Occasion — ' + a.vin, onclick: function (e) { e.stopPropagation(); } }), AMX.cfxPastilles ? AMX.cfxPastilles.puce(a.vin) : null]),
      h('div.anu-ligne2', [versionEl, h('span.mini', { text: [a.stock ? '# ' + a.stock : '', COURTS[a.compagnie] || a.compagnie].filter(Boolean).join(' · ') })]),
      alerte ? h('div.anu-alertes', [h('span.anu-alerte.' + alerte.c, { text: alerte.t, title: alerte.title || '' })]) : null])]);
    var age = h('div.anu-age', [h('span.anu-jours.t' + Math.min(a.tranche, 5) + (a.tranche >= p.tranches.length - 2 ? '.vieux' : ''), { text: nb(a.jours) ? a.jours + ' j' : '—', title: a.dateAjout ? 'Entré au registre le ' + AMX.fmtDate(a.dateAjout) : '' })]);
    var prix = h('div.anu-prix', [nb(a.prix) ? h('b', { text: argent(a.prix) }) : h('span.doux', { text: '—' }),
      nb(a.prixAttente) ? h('div.mini.bleu', { text: '→ ' + argent(a.prixAttente), title: 'Nouveau prix enregistré, à inscrire sur le site (favori D2C)' })
        : (nb(a.avant) && a.changeLe ? h('div.mini', { text: (a.prix < a.avant ? '↓ ' : '↑ ') + argent(Math.abs(a.prix - a.avant)), title: 'Changé il y a ' + (a.joursPrix || 0) + ' j (avant : ' + argent(a.avant) + ')' }) : null)]);
    var marche = h('div.anu-marche', [nb(a.med) ? h('b', { text: argent(a.med) }) : h('span.doux', { text: '—' }),
      a.n ? h('div.mini', { text: a.n + ' annonce' + (a.n > 1 ? 's' : '') + (a.elargi ? ' (élargi)' : ''), title: nb(a.p25) ? 'Même version · moitié des annonces entre ' + argent(a.p25) + ' et ' + argent(a.p75) + ' (ajustées à notre km)' : 'Même version' }) : null]);
    var ecart = nb(a.ptm) ? a.ptm - a.cible : null, clsP = !nb(ecart) ? 'doux' : (ecart > p.tolerance ? 'neg' : (ecart < -p.tolerance ? 'bleu' : 'pos'));
    var ptm = h('div.anu-ptm', { title: nb(a.ptm) ? 'Visé : ' + pct(a.cible) + (nb(a.rang) ? ' · ' + rangTexte(a.rang, a.n + 1) : '') : '' }, [h('b.' + clsP, { text: pct(a.ptm) }), nb(a.ptm) ? h('div.mini.doux', { text: 'visé ' + pct(a.cible) }) : null]);
    var lib = A_LIB[a.action.code] || A_LIB.ok;
    var conseilEl = h('div.anu-conseil', { title: a.action.detail || '' }, [
      a.action.code === 'version' ? h('button.anu-action', { type: 'button', onclick: function (e) { e.stopPropagation(); self.preciserVersion(a); } }, [h('i.anu-pt.' + lib.c), h('span', { text: a.action.titre })])
        : h('span.anu-action', [h('i.anu-pt.' + lib.c), h('span', { text: a.action.titre })]),
      a.action.court ? h('div.mini', { text: a.action.court }) : null]);
    var menu = AMX.menuActions ? AMX.menuActions([
      { texte: ouvert ? 'Masquer les détails' : 'Détails et comparables', action: basculer },
      { texte: a.version ? 'Changer la version' : 'Préciser la version', action: function () { self.preciserVersion(a); } },
      AMX.prixDetail && AMX.prixDetail.peut() ? { texte: 'Modifier le prix…', action: function () { self.modifierPrix(a); } } : null,
      { texte: 'Ouvrir dans Occasion', action: function () { AMX.inventaire.aller('DETAIL', { vin: a.vin }); } },
      a.manheim && AMX.manheim.ouvrir ? { texte: 'Fiche Manheim (photos, état)', action: function () { AMX.manheim.ouvrir(a.vin); } } : null,
      AMX.perm('supprimer') ? { texte: 'Supprimer du registre…', icone: I.corbeille, action: function () { AMX.inventaire.supprimer([a.vin], { feuille: 'DETAIL' }); } } : null
    ].filter(Boolean), { titre: 'Actions — ' + (a.stock || a.vin), petit: true }) : h('span');
    var r = h('div.anu-rangee.a-' + a.action.code + (ouvert ? '.ouvert' : ''), { 'data-vin': a.vin, onclick: function (e) { if (e.target.closest('a, button, .menu')) return; basculer(); } },
      [veh, age, prix, marche, ptm, conseilEl, h('div.anu-act', [menu])]);
    if (AMX.cfxPastilles) AMX.cfxPastilles.ligne(r, a.vin);
    if (ouvert) {
      var det = details(a, p, self.marche);
      if (AMX.prixDetail && AMX.prixDetail.peut()) det.insertBefore(h('div.anu-det-actions', [h('button.btn.petit' + ((a.action.code === 'baisser' || a.action.code === 'monter' || testPrix(a, '15') || a.plusVieux) ? '.primaire' : ''), { type: 'button', text: 'Modifier le prix…', onclick: function (e) { e.stopPropagation(); self.modifierPrix(a); } })]), det.firstChild);
      r.appendChild(det);
    }
    /* 2 nov. — retirer en glissant (au doigt, vers la gauche) : même suppression que le menu (taper SUPPRIMER). À la souris,
       le menu « Actions » a déjà « Supprimer du registre… ». */
    if (AMX.perm('supprimer') && AMX.glisserPourRetirer) AMX.glisserPourRetirer(r, { texte: 'Supprimer', bouton: false, action: function () { AMX.inventaire.supprimer([a.vin], { feuille: 'DETAIL' }); } });
    return r;
  };
  VueAnalyse.prototype.modifierPrix = function (a) {
    var vise = (a.action.code === 'baisser' || a.action.code === 'monter') && nb(a.prixCible) ? a.prixCible : null;
    AMX.prixDetail.modifier({ vin: a.vin, stock: a.stock, nom: [a.nom, a.version].filter(Boolean).join(' '), compagnie: a.compagnie, prix: a.prix }, { prixVise: vise });
  };
  /* Les détails d'une occasion : coût, profit, détention, gros, MDS, ventes, alertes, puis les annonces de la même version. */
  /* 6 nov. (Maxime : « ajouter le tableau à l'analyse de marché par unité ») : le bloc de l'Évaluation — n véhicules similaires
     sur le marché, km moyen, prix moyen et jours affichés, avec le plus bas et le plus haut. Sur toutes les annonces de la même
     version (stats du serveur) ; un script d'avant n'envoie que les 12 listées : calculé sur elles, et dit. */
  function statsDe(l) {
    l = l.filter(nb); if (!l.length) return null;
    var t = 0; l.forEach(function (v) { t += v; });
    return { moy: Math.round(t / l.length), min: Math.min.apply(null, l), max: Math.max.apply(null, l), n: l.length };
  }
  function blocMarche(a, info) {
    var st = a.stats, partiel = false;
    if (!st && a.comps.length) { partiel = a.n > a.comps.length; st = { n: a.n, km: statsDe(a.comps.map(function (x) { return x.k; })), prix: statsDe(a.comps.map(function (x) { return x.p; })), jours: statsDe(a.comps.map(function (x) { return x.j; })) }; }
    if (!st || !st.n) return null;
    var km = function (v) { return nb(v) ? AMX.fmtNombre(Math.round(v)) + ' km' : '—'; }, j = function (v) { return nb(v) ? Math.round(v) + ' j' : '—'; };
    var col = function (lib, x, f) { return h('div.anu-stat-col', [h('div.l', { text: lib }), h('div.v', { text: x ? f(x.moy) : '—' }), x ? h('div.m', { text: f(x.min) + ' – ' + f(x.max) }) : null]); };
    var centre = info && info.centre ? String(info.centre).toUpperCase() : 'H3B', lieu = /^H3B/.test(centre) ? 'Montréal' : centre;
    var ou = 'même version' + (a.version ? ' (' + a.version + ')' : '') + (a.elargi ? ', élargi à l\'année ± 2' : '') + ' · rayon ' + ((info && info.rayon) || 200) + ' km autour de ' + lieu + (info && info.le ? ' · lecture du ' + AMX.fmtDateCourte(info.le) : '');
    return h('div.anu-stat', [
      h('div.anu-stat-tete', [h('span.n', { text: String(st.n) }), h('b', { text: st.n > 1 ? 'véhicules similaires sur le marché' : 'véhicule similaire sur le marché' }), h('span.doux', { text: ' · ' + ou })]),
      h('div.anu-stat-grille', [col('Km moyen', st.km, km), col('Prix moyen', st.prix, argent), col('Jours affichés', st.jours, j)]),
      partiel ? h('div.mini.doux', { text: 'Calculé sur les ' + a.comps.length + ' annonces listées (redéployez le script pour toutes les ' + a.n + ').' }) : null
    ]);
  }
  /* 26 nov. (Eric Morin, S5807FA30B1) : comme dans l'Évaluation — trier les annonces (à notre km, prix affiché, km, jours en
  ligne) et voir notre véhicule à sa place parmi elles (ligne verte « Notre véhicule »). Le tri est gardé d'une occasion à l'autre. */
  var TRIS_COMPS = [['aj', 'À notre km'], ['prix', 'Prix affiché'], ['km', 'Km'], ['jours', 'Jours en ligne']];
  function tableComps(a) {
  var tri = AMX.memo.lire('anu_comps_tri', 'aj'), sens = AMX.memo.lire('anu_comps_sens', 'asc');
  if (!TRIS_COMPS.some(function (t) { return t[0] === tri; })) tri = 'aj';
  var bloc = h('div.anu-comps');
  var val = function (x) { return tri === 'prix' ? x.p : (tri === 'km' ? x.k : (tri === 'jours' ? x.j : x.aj)); };
  var dessiner = function () {
  AMX.vider(bloc);
  var desc = sens === 'desc', sg = desc ? -1 : 1;
  var liste = a.comps.slice().sort(function (p, q) {
  var vp = nb(val(p)) ? val(p) : (desc ? -Infinity : Infinity), vq = nb(val(q)) ? val(q) : (desc ? -Infinity : Infinity);
  return (vp - vq) * sg;
  });
  var moiVal = tri === 'km' ? a.km : (tri === 'jours' ? null : a.prix), placerFin = !nb(moiVal);
  var ligneMoi = function () {
  return h('tr.anu-moi', { title: nb(a.rang) ? 'Notre rang : ' + rangTexte(a.rang, a.n + 1) + ', prix ramenés à notre kilométrage (1 = le moins cher)' : '' }, [
  h('td', [h('div', { text: [a.nom || [a.annee, a.marque, a.modele].filter(Boolean).join(' '), a.version].filter(Boolean).join(' ') }), h('div.mini.doux', { text: 'Notre véhicule' + (a.stock ? ' · # ' + a.stock : '') })]),
  h('td.num', { text: nb(a.km) ? AMX.fmtNombre(Math.round(a.km)) : '—' }),
  h('td.num', { text: argent(a.prix) }),
  h('td.num', [h('b', { text: argent(a.prix) })]),
  h('td', { text: (AMX.CONCESSIONS_TOUTES && AMX.CONCESSIONS_TOUTES[a.compagnie]) || a.compagnie || '' }),
  h('td', { text: nb(a.jours) ? a.jours + ' j' : '—' }),
  h('td', '')]);
  };
  var lignes = [], moiInsere = false;
  liste.forEach(function (x) {
  var xv = val(x);
  if (!moiInsere && !placerFin && nb(xv) && (desc ? xv <= moiVal : xv >= moiVal)) { lignes.push(ligneMoi()); moiInsere = true; }
  lignes.push(h('tr', [h('td', { text: [x.a, x.mo, x.ve || x.vl].filter(Boolean).join(' ') }), h('td.num', { text: nb(x.k) ? AMX.fmtNombre(x.k) : '—' }), h('td.num', { text: argent(x.p) }), h('td.num', [h('b', { text: argent(x.aj) })]),
  h('td', { text: [x.s, x.vi].filter(Boolean).join(', ') }), h('td', { text: nb(x.j) ? x.j + ' j' : '—' }), h('td', [/^https:\/\//.test(x.l || '') ? h('a', { href: x.l, target: '_blank', rel: 'noopener', text: 'Voir ↗' }) : null])]));
  });
  if (!moiInsere) lignes.push(ligneMoi());
  var sel = h('select.saisie', { style: { height: '28px', width: 'auto' }, 'aria-label': 'Trier les annonces', onchange: function () { tri = sel.value; sens = 'asc'; AMX.memo.ecrire('anu_comps_tri', tri); AMX.memo.ecrire('anu_comps_sens', sens); dessiner(); } },
  TRIS_COMPS.map(function (o) { return h('option', { value: o[0], selected: tri === o[0] ? true : undefined, text: 'Trier : ' + o[1] }); }));
  var btn = h('button.btn.petit.fantome', { type: 'button', text: desc ? '↓ décroissant' : '↑ croissant', title: 'Inverser l\'ordre', onclick: function () { sens = desc ? 'asc' : 'desc'; AMX.memo.ecrire('anu_comps_sens', sens); dessiner(); } });
  bloc.appendChild(h('div.anu-comps-barre', [h('span.doux', { text: liste.length + ' annonce' + (liste.length > 1 ? 's' : '') + ' de la même version, et la nôtre à sa place' }), h('span', { style: { flex: '1' } }), sel, btn]));
  bloc.appendChild(h('div.anu-defile', [h('table.anu-table', [h('thead', [h('tr', ['Annonce (même version)', 'Km', 'Prix', 'À notre km', 'Vendeur', 'En ligne', ''].map(function (t, i) { return h('th' + (i && i < 4 ? '.num' : ''), { text: t }); }))]), h('tbody', lignes)])]));
  };
  dessiner();
  return bloc;
  }
  function details(a, p, info) {
    var couts = voitCouts(), cases = [];
    var c = function (lib, val, cls, titre) { cases.push(h('div.anu-det', { title: titre || '' }, [h('span', { text: lib }), h('b' + (cls ? '.' + cls : ''), { text: val })])); };
    c('Kilométrage', nb(a.km) ? AMX.fmtNombre(Math.round(a.km)) + ' km' : '—');
    if (couts) {
      c('Coût', a.coutIllisible ? 'illisible' : argent(a.cout), a.coutIllisible ? 'neg' : '', a.coutSource === 'manheim' ? 'Prix payé sur Manheim (pas de coût au registre)' : '');
      c('% coût / marché', pct(a.ctm), nb(a.ctm) && a.ctm > p.ctmMax ? 'neg' : '', 'Repère : au plus ' + p.ctmMax + ' %');
      c('Profit affiché', signe(a.profitAff));
      c('Détention', argent(a.detention), '', 'Coût × ' + p.tauxDetention + ' % par an × jours en stock');
      c('Gros OpenLane', argent(a.gros) + (nb(a.grosEcart) ? ' (' + signe(a.grosEcart) + ')' : ''));
    } else c('Gros OpenLane', argent(a.gros));
    c('Rang', nb(a.rang) ? rangTexte(a.rang, a.n + 1) : '—', '', 'Du moins cher au plus cher, parmi les annonces de la même version');
    c('MDS', nb(a.mds) ? a.mds + ' j' : (a.mdsLu && nb(a.mdsActifs) && a.mdsActifs > 0 ? 'aucune vente' : '—'), nb(a.mds) && a.mds > p.mdsHaut ? 'neg' : '', a.mdsLu ? a.mdsActifs + ' en vente, ' + a.mdsVendus + ' vendus en 45 jours (MarketCheck)' : 'Pas encore lu');
    c('Nos ventes (90 j)', a.ventes90 + ' ici · ' + a.ventes90Groupe + ' au groupe', '', nb(a.delaiVente) ? 'Délai médian de vente ici : ' + a.delaiVente + ' j' : '');
    if (nb(a.joursPrix)) c('Prix inchangé', a.joursPrix + ' j' + (a.joursPrixDepuisVu ? '+' : ''));
    var autres = a.alertes.slice(1);
    var comps = a.comps.length ? tableComps(a) : h('div.mini.doux', { text: a.version ? 'Aucune annonce de la version ' + a.version + ' autour de nous.' : 'Version inconnue : précisez-la pour voir les annonces de la même version.' });
    return h('div.anu-details', [h('div.anu-dets', cases), autres.length ? h('div.anu-alertes', autres.map(function (x) { return h('span.puce.' + x.c, { text: x.t, title: x.title || '' }); })) : null, blocMarche(a, info), comps]);
  }
  /* Préciser la version d'une occasion : un choix parmi les versions vues au marché pour ce modèle, ou du texte libre. */
  VueAnalyse.prototype.preciserVersion = function (a) {
    var self = this, choisi = null, boutons = [];
    var champ = h('input.saisie#anu-version-texte', { type: 'text', placeholder: 'ex. LX AWD', value: a.versionSource === 'manuel' ? a.versionTexte : '', maxlength: '60',
      oninput: function () { choisi = null; boutons.forEach(function (b) { b.classList.remove('actif'); }); } });
    var liste = h('div.anu-versions', (a.choix || []).map(function (c) {
      var b = h('button.anu-version-choix' + (a.version === c.l ? '.actif' : ''), { type: 'button', onclick: function () { choisi = c; champ.value = c.l; boutons.forEach(function (x) { x.classList.toggle('actif', x === b); }); } },
        [h('b', { text: c.l }), h('span', { text: c.n + ' annonce' + (c.n > 1 ? 's' : '') })]);
      boutons.push(b); return b;
    }));
    var envoyer = function (texte, cle) {
      return AMX.post({ action: 'analyseUsageVersion', vin: a.vin, version: texte, cle: cle }, { delai: 60000 }).then(function (r) {
        if (r && r.vehicules) { AMX.toast('Le script n\'est pas à jour : déployez une nouvelle version (OccMarche.gs, AnalyseUsage.gs, RoutesAjout.gs).', 'erreur', 9000); return false; }
        if (!r || r.refuse || r.ok === false) { AMX.toast((r && r.erreur) || 'Refusé', 'erreur'); return false; }
        AMX.toast(texte ? 'Version enregistrée : ' + texte : 'Version retirée', 'ok');
        self.rechargerMarche();
        return true;
      }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    };
    var corps = h('div.anu-version-modale', [
      h('p', { text: (a.nom || a.vin) + (a.stock ? ' · # ' + a.stock : '') + ' : il sera comparé seulement aux annonces de cette version.' }),
      a.choix && a.choix.length ? h('div', [h('div.mini.doux', { text: 'Versions en vente pour ce modèle :' }), liste]) : h('p.mini.doux', { text: 'Aucune version lue au marché pour ce modèle.' }),
      h('label.champ', [h('span', { text: 'Ou écrire la version' }), champ])]);
    AMX.modale({ titre: 'Version du véhicule', corps: corps, boutons: [
      a.versionSource === 'manuel' ? { texte: 'Retirer', action: function () { return envoyer('', null); } } : null,
      { texte: 'Annuler' },
      { texte: 'Enregistrer', classe: 'primaire', action: function () {
        var t = String(champ.value || '').trim();
        if (!t) { AMX.toast('Choisissez ou écrivez la version.', 'attention'); return false; }
        return envoyer(choisi ? choisi.l : t, choisi ? choisi.c : null);
      } }].filter(Boolean) });
  };
  VueAnalyse.prototype.rechargerMarche = function () {
    var self = this;
    this._cle = null;
    if (AMX.occMarche) AMX.occMarche.charger(true).then(function (d) { if (d && !d.refuse) self.marche = d; self._cle = null; self.rendre(); }, function () {});
  };
  VueAnalyse.prototype.decoderVersions = function (b) {
    var self = this;
    if (b) b.classList.add('occupe');
    AMX.post({ action: 'analyseUsageDecoder', max: 30 }, { delai: 300000, secours: false }).then(function (r) {
      if (b) b.classList.remove('occupe');
      if (r && r.vehicules) { AMX.toast('Le script n\'est pas à jour : déployez une nouvelle version (OccMarche.gs, AnalyseUsage.gs, RoutesAjout.gs).', 'erreur', 9000); return; }
      if (!r || r.refuse || r.ok === false) { AMX.toast((r && r.erreur) || 'Refusé', 'attention', 9000); return; }
      var x = r.resultat || {};
      AMX.toast(x.lus + ' NIV décodés · ' + x.trouves + ' versions trouvées' + (x.restants ? ' · ' + x.restants + ' restants' : ''), 'ok', 9000);
      self.rechargerMarche();
    }, function (e) { if (b) b.classList.remove('occupe'); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };
  VueAnalyse.prototype.lireMds = function (b) {
    var self = this;
    if (b) b.classList.add('occupe');
    AMX.post({ action: 'analyseUsageMds', max: 15 }, { delai: 300000, secours: false }).then(function (r) {
      if (b) b.classList.remove('occupe');
      if (!r || r.refuse || (r.ok === false && !(r.resultat && r.resultat.lus))) { AMX.toast((r && r.erreur) || 'Refusé', 'attention', 9000); return; }
      if (r.vehicules) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (AnalyseUsage.gs, RoutesAjout.gs).');
      var x = r.resultat || {};
      AMX.toast(x.saut ? x.saut : (x.lus + ' MDS lus chez MarketCheck' + (x.restants ? ' · ' + x.restants + ' modèles restants (l\'horloge continue aux 2 heures)' : '') + (x.erreur ? ' · ' + x.erreur : '')), x.erreurs ? 'attention' : 'ok', 9000);
      chargerAnalyse(true).then(function (d) { self.d = d; self.rendre(); });
    }).catch(function (e) { if (b) b.classList.remove('occupe'); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };
  VueAnalyse.prototype.reglages = function () {
    var self = this, d = this.d || {}, p = this.p();
    if (d.ancien) { AMX.toast('Les réglages s\'enregistrent après le déploiement du script (AnalyseUsage.gs).', 'attention', 8000); return; }
    var champ = function (val, opts) { return h('input.saisie', Object.assign({ type: 'number', value: String(val), step: 'any' }, opts || {})); };
    var lignesT = p.tranches.map(function (t) { return { max: champ(t.max || '', { min: '1', max: '730', placeholder: 'au-delà' }), cible: champ(t.cible, { min: '70', max: '120' }) }; });
    var tbody = h('tbody', lignesT.map(function (l, i) { return h('tr', [h('td', { text: i === lignesT.length - 1 ? 'Au-delà' : 'Jusqu\'à' }), h('td', [i === lignesT.length - 1 ? h('span.doux', '—') : l.max]), h('td', [l.cible, h('span.doux', ' %')])]); }));
    var c = {
      tolerance: champ(p.tolerance, { min: '0', max: '10' }), ctmMax: champ(p.ctmMax, { min: '50', max: '120' }), ageGros: champ(p.ageGros, { min: '15', max: '365' }),
      mdsHaut: champ(p.mdsHaut, { min: '10', max: '365' }), mdsBas: champ(p.mdsBas, { min: '0', max: '365' }), tauxDetention: champ(p.tauxDetention, { min: '0', max: '30' }),
      mdsBudgetMois: champ(p.mdsBudgetMois, { min: '0', max: '5000' }), mdsJours: champ(p.mdsJours, { min: '1', max: '60' })
    };
    var actif = h('input', { type: 'checkbox', checked: p.mdsActif ? 'checked' : undefined });
    var lab = function (t, el, aide) { return h('label.champ', [h('span', { text: t }), el, aide ? h('small.doux', { text: aide }) : null]); };
    var corps = h('div.anu-reglages', [
      h('h4', 'Profil de prix par âge (% du marché visé)'),
      h('p.mini.doux', { text: 'vAuto propose par exemple 97, 95, 93, 91 % par tranches de 15 jours : une occasion fraîche peut être au marché, une vieille doit passer sous le marché.' }),
      h('table.anu-table', [h('thead', [h('tr', [h('th', ''), h('th', 'Âge (jours)'), h('th', '% visé')])]), tbody]),
      h('div.anu-grille', [
        lab('Tolérance (points de %)', c.tolerance, 'Écart permis avant « baisser » ou « monter ».'),
        lab('% coût / marché maximal', c.ctmMax, 'Au-delà : « coût élevé » (repère vAuto : 84 %).'),
        lab('Envisager le gros à partir de (jours)', c.ageGros),
        lab('Taux de détention (% par an)', c.tauxDetention, 'Intérêts du plan sur le coût.'),
        lab('MDS élevé (jours)', c.mdsHaut, 'Offre abondante : plus agressif.'),
        lab('MDS bas (jours)', c.mdsBas, 'Forte demande.')]),
      h('h4', 'MDS MarketCheck'),
      h('label.case', [actif, h('span', ' Lire le MDS des modèles de notre stock (forfait MarketCheck)')]),
      h('div.anu-grille', [lab('Appels par mois au plus', c.mdsBudgetMois), lab('Relire chaque modèle aux (jours)', c.mdsJours)])
    ]);
    AMX.modale({ titre: 'Réglages — analyse des occasions', corps: corps, large: true, boutons: [{ texte: 'Remettre par défaut', action: function () {
      var df = (d.defauts || DEFAUTS);
      return AMX.post({ action: 'analyseUsageParams', params: df }).then(function (r) { return self.apresReglages(r); });
    } }, { texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
      var v = function (el) { var x = parseFloat(String(el.value).replace(',', '.')); return isFinite(x) ? x : null; };
      var tranches = lignesT.map(function (l, i) { return { max: i === lignesT.length - 1 ? 0 : v(l.max), cible: v(l.cible) }; }).filter(function (t) { return t.cible !== null && (t.max === 0 || t.max > 0); });
      var params = { tranches: tranches, mdsActif: !!actif.checked };
      Object.keys(c).forEach(function (k) { var x = v(c[k]); if (x !== null) params[k] = x; });
      return AMX.post({ action: 'analyseUsageParams', params: params }).then(function (r) { return self.apresReglages(r); });
    } }] });
  };
  VueAnalyse.prototype.apresReglages = function (r) {
    if (!r || r.refuse || r.ok === false) { AMX.toast((r && r.erreur) || 'Refusé', 'erreur'); return false; }
    if (r.vehicules || !r.params) { AMX.toast('Le script n\'est pas à jour : déployez une nouvelle version (AnalyseUsage.gs, RoutesAjout.gs).', 'erreur', 9000); return false; }
    if (cacheA.rep) cacheA.rep.params = r.params;
    this.d = cacheA.rep || this.d; this._cle = null;
    AMX.toast('Réglages enregistrés', 'ok');
    this.rendre();
    return true;
  };
  VueAnalyse.prototype.exporter = function () {
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var p = this.p(), couts = voitCouts(), liste = this.trier(this.filtrer());
    if (!liste.length) { AMX.toast('Rien à exporter.', 'attention'); return; }
    var lignes = liste.map(function (a) {
      var o = { 'Stock': a.stock, 'NIV': a.vin, 'Concession': COURTS[a.compagnie] || a.compagnie, 'Véhicule': a.nom, 'Version': a.version || (a.verdictMarche === 'version' ? 'à préciser' : ''), 'Source de la version': ({ manuel: 'à la main', d2c: 'site de la concession', annonce: 'notre annonce', decodeur: 'décodeur' })[a.versionSource] || '', 'Km': a.km, 'Statut': STATUT_LIB[a.statut] || a.statut, 'Entré le': a.dateAjout, 'Jours en stock': a.jours,
        'Tranche': libTranche(a.tranche, p.tranches), 'Notre prix': a.prix, 'Source du prix': a.source === 'site' ? 'site (D2C)' : (a.source ? 'annonce' : ''), 'Prix d\'avant': a.avant, 'Prix changé le': a.changeLe,
        'Médiane du marché (même version, ajustée au km)': a.med, 'Annonces de la même version': a.n, 'Rang (du moins cher)': a.rang, '% du marché': a.ptm, '% visé': a.cible, 'Prix visé': a.prixCible, 'Écart au prix visé': a.ecartCible };
      if (couts) { o['Coût'] = a.cout; o['Source du coût'] = a.coutSource === 'manheim' ? 'prix payé Manheim' : (a.coutSource ? 'registre' : ''); o['% coût / marché'] = a.ctm; o['Profit affiché'] = a.profitAff; o['Profit au marché'] = a.profitMarche; o['Coût de détention cumulé'] = nb(a.detention) ? Math.round(a.detention) : null; o['Gros OpenLane'] = a.gros; o['Gros − coût'] = a.grosEcart; }
      o['MDS (j)'] = a.mds; o['En vente (MarketCheck)'] = a.mdsActifs; o['Vendus 45 j (MarketCheck)'] = a.mdsVendus; o['Nos ventes du modèle ici (90 j)'] = a.ventes90; o['Nos ventes du modèle au groupe (90 j)'] = a.ventes90Groupe; o['Délai de vente ici (j)'] = a.delaiVente;
      o['Conseil'] = a.action.titre; o['Détail'] = a.action.detail; o['Alertes'] = a.alertes.map(function (x) { return x.t; }).join(' · ');
      return o;
    });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lignes), 'Analyse occasion');
    XLSX.writeFile(wb, 'analyse-usage-' + (this.compagnie || 'groupe').toLowerCase() + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export Excel — ' + lignes.length + ' occasions', 'ok');
  };

  /* Pour les tests et l'Accueil. */
  AMX.analyseUsage = { Vue: VueAnalyse, analyser: analyser, details: details, conseil: conseil, cleModele: cleModele, trancheDe: trancheDe, libTranche: libTranche, ventesDe: ventesDe, charger: chargerAnalyse, DEFAUTS: DEFAUTS, marquerIdentiques: marquerIdentiques, testPrix: testPrix };

  function injecterCss2() {
    if (document.getElementById('css-anu2')) return;
    var s = document.createElement('style'); s.id = 'css-anu2';
    s.textContent = [
      '.anu2 .anu2-tete{margin-bottom:6px;align-items:center}.anu2 .anu2-tete h1{font-size:30px;line-height:1.15;margin:0}',
      '.anu2-tuiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:12px 0 10px}',
      '.anu2-tuile{display:block;text-align:left;background:#fff;border:2px solid transparent;border-radius:16px;padding:16px 20px;font:inherit;color:#141A1F;cursor:pointer}',
      '.anu2-tuile:hover{border-color:#D5DBE1}.anu2-tuile.actif,.anu2-tuile.actif:hover{border-color:#008840}',
      '.anu2-tuile b{display:block;font-size:34px;line-height:1.1;font-weight:700}.anu2-tuile span{display:block;font-size:15px;color:#141A1F;font-weight:600}.anu2-tuile small{display:block;font-size:14px;color:#4B5563;margin-top:2px}',
      '.anu2-tuile.rouge b{color:#B42318}.anu2-tuile.ambre b{color:#955F10}.anu2-tuile.vert b{color:#00652F}',
      '.anu2-afaire{display:flex;flex-wrap:wrap;gap:6px 20px;align-items:center;font-size:15px;margin:0 2px 12px;color:#4B5563}.anu2-afaire:empty{display:none}.anu2-afaire>span{font-weight:700;color:#141A1F}',
      '.anu2-afaire button{border:0;background:none;padding:4px 0;font:inherit;font-weight:600;color:#955F10;text-decoration:underline;text-underline-offset:3px;cursor:pointer}.anu2-afaire button.actif{color:#00652F}',
      '.anu2-filtres{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:10px}.anu2-q{flex:1 1 260px;min-width:0}.anu2-q input{height:46px;font-size:15px;border-radius:12px}',
      '.anu2-choix{display:flex;gap:10px}.anu2-choix select.saisie{height:46px;font-size:15px;border-radius:12px;background-color:#fff;width:auto;max-width:230px}',
      '.anu2-filtres>.btn{height:46px;border-radius:12px}',
      '.anu2 .anu-liste{border-radius:16px}.anu2 .anu-rangee{font-size:15px}.anu2 .anu-rangee .nom a{font-size:16px;font-weight:600}',
      '.anu2-detail{margin-top:18px}.anu2-detail>summary{cursor:pointer;font-weight:600;font-size:15px;color:#4B5563;padding:8px 2px}.anu2-detail[open]>summary{margin-bottom:10px}',
      '@media(max-width:900px){.anu2-tuiles{grid-template-columns:1fr 1fr;gap:10px}.anu2-tuile{padding:12px 14px}.anu2-tuile b{font-size:28px}}',
      '@media(max-width:760px){.anu2 .anu2-tete h1{font-size:26px}.anu2-choix{flex:1 1 100%;min-width:0}.anu2-choix select.saisie{flex:1 1 0;min-width:0;width:0;text-overflow:ellipsis}.anu2-afaire{gap:2px 16px}}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function injecterCss() {
    if (document.getElementById('css-anu')) return;
    var s = document.createElement('style'); s.id = 'css-anu';
    s.textContent = [
      '.anu-haut { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; margin-bottom: 12px; }',
      '.anu-deux { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: start; } .anu-deux > .carte { margin: 0; min-width: 0; container-type: inline-size; }',
      '.anu-filtre .anu-barre { min-width: 36px; max-width: 120px; } @container (max-width: 610px) { .anu-filtre .opt2 { display: none; } }',
      '@media (max-width: 1100px) { .anu-deux { grid-template-columns: minmax(0, 1fr); } }',
      '.anu-filtre tbody tr[role=button], .anu-filtre tfoot tr { cursor: pointer; } .anu-filtre tbody tr[role=button]:hover, .anu-filtre tfoot tr:hover { background: var(--fond); }',
      '.anu-filtre tr.actif, .anu-filtre tr.actif:hover { background: var(--vert-clair); box-shadow: inset 3px 0 0 var(--vert); }',
      '.anu-filtre tr:focus-visible { outline: 2px solid var(--vert); outline-offset: -2px; }',
      '.anu-filtre tfoot td { border-top: 2px solid var(--trait); border-bottom: 0; font-weight: 600; }',
      '.anu-filtre .anu-sous th { padding-top: 14px; text-transform: uppercase; letter-spacing: .04em; }',
      '.anu-nom { display: inline-flex; align-items: center; white-space: nowrap; } .anu-nom b { font-weight: 600; }',
      '.anu-barre i.rouge { background: var(--rouge); } .anu-barre i.ambre { background: var(--ambre); } .anu-barre i.bleu { background: var(--bleu); } .anu-barre i.gris { background: var(--encre-4); }',
      '.anu-table .doux { color: var(--encre-4); }',
      '@media (max-width: 640px) { .anu-filtre .opt, .anu-filtre .anu-barre { display: none; } .anu-filtre th, .anu-filtre td { padding-left: 5px; padding-right: 5px; } .anu-filtre th { white-space: normal; } .anu-filtre .anu-nom { white-space: normal; } .anu-filtre .anu-part span { min-width: 0; } }',
      '.anu-trier { all: unset; cursor: pointer; } .anu-trier:hover, .anu-trier.actif { color: var(--encre); } .anu-trier:hover { text-decoration: underline; } .anu-trier:focus-visible { outline: 2px solid var(--vert); outline-offset: 2px; }',
      '.anu-ligne { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }',
      '.anu-stat { border: 1px solid var(--ligne); border-radius: 10px; background: var(--carte, #fff); padding: 12px 14px; margin: 10px 0; } .anu-stat-tete { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin-bottom: 8px; } .anu-stat-tete .n { font-size: 24px; font-weight: 800; line-height: 1; } .anu-stat-tete b { font-size: 14px; } .anu-stat-tete .doux { font-size: 13px; color: var(--encre-3); } .anu-stat-grille { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; } .anu-stat-col .l { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--encre-3); } .anu-stat-col .v { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; } .anu-stat-col .m { font-size: 12px; color: var(--encre-3); font-variant-numeric: tabular-nums; } @media (max-width: 560px) { .anu-stat-grille { grid-template-columns: 1fr; gap: 6px; } }',   /* 6 nov. : bloc « véhicules similaires sur le marché » */
      '.anu-ligne .recherche { flex: 1 1 320px; max-width: 520px; } .anu-ligne #anu-tri { flex: 0 0 auto; width: auto; }',
      '.anu-pt { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: var(--encre-4); }',
      '.anu-pt.rouge { background: var(--rouge); } .anu-pt.vert { background: var(--vert); } .anu-pt.bleu { background: var(--bleu); } .anu-pt.ambre { background: var(--ambre); }',
      '.anu-tuiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; } .anu-tuiles.petites { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); } .anu-tuiles.ages { grid-template-columns: repeat(auto-fill, minmax(125px, 1fr)); margin-top: 12px; }',
      '.anu-tuile { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; gap: 4px; padding: 12px 14px 12px 16px; border: 1px solid var(--ligne); border-radius: 12px; background: var(--carte, #fff); position: relative; overflow: hidden; min-width: 0; }',
      '.anu-tuile::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--encre-4); } .anu-tuile.rouge::before { background: var(--rouge); } .anu-tuile.ambre::before { background: var(--ambre); } .anu-tuile.vert::before { background: var(--vert); } .anu-tuile.bleu::before { background: var(--bleu); }',
      '.anu-tuile:hover { border-color: var(--encre-4); box-shadow: 0 2px 8px rgba(20,26,31,.08); } .anu-tuile:focus-visible { outline: 2px solid var(--vert); outline-offset: 2px; } .anu-tuile.actif { background: var(--vert-clair); border-color: var(--vert); box-shadow: inset 0 0 0 1px var(--vert); }',
      '.anu-tuile-titre { font-size: 15px; font-weight: 700; color: var(--encre); } .anu-tuile-n { font-size: 30px; font-weight: 800; line-height: 1.05; font-variant-numeric: tabular-nums; color: var(--encre); }',
      '.anu-tuile-sous { display: flex; flex-direction: column; gap: 2px; font-size: 14px; color: var(--encre-3); } .anu-tuile-sous .neg { color: var(--rouge); font-weight: 600; } .anu-tuile-sous .bleu { color: var(--bleu); font-weight: 600; } .anu-tuile-sous .pos { color: var(--vert-fonce, var(--vert)); font-weight: 600; }',
      '.anu-sous-titre { margin: 16px 0 8px; font-size: 14px; font-weight: 700; color: var(--encre-3); text-transform: uppercase; letter-spacing: .04em; }',
      '.anu-titre-n { font-size: 14px; color: var(--encre-3); } .anu-titre .btn { margin-left: auto; }',
      '.anu-age-barre { display: flex; height: 38px; border-radius: 10px; overflow: hidden; gap: 2px; background: var(--fond); }',
      '.anu-age-seg { all: unset; cursor: pointer; display: flex; align-items: center; justify-content: center; min-width: 6px; color: #fff; font-weight: 700; font-size: 14px; background: var(--encre-4); } .anu-age-seg.vert { background: var(--vert); } .anu-age-seg.ambre { background: var(--ambre); } .anu-age-seg.rouge { background: var(--rouge); } .anu-age-seg:hover { filter: brightness(1.08); } .anu-age-seg.actif { box-shadow: inset 0 0 0 3px var(--encre); } .anu-age-seg:focus-visible { outline: 2px solid var(--encre); outline-offset: -2px; }',
      '.anu-reperes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 12px; } .anu-reperes > div { display: flex; flex-direction: column; } .anu-reperes b { font-size: 24px; font-weight: 800; } .anu-reperes b.neg { color: var(--rouge); } .anu-reperes b.pos { color: var(--vert-fonce, var(--vert)); } .anu-reperes span { font-size: 15px; font-weight: 600; } .anu-reperes small { font-size: 13px; color: var(--encre-3); }',
      '@media (max-width: 640px) { .anu-tuiles, .anu-tuiles.petites, .anu-tuiles.ages { grid-template-columns: repeat(2, minmax(0, 1fr)); } .anu-tuile-n { font-size: 26px; } .anu-reperes b { font-size: 20px; } }',
      '.anu-ages-det > summary { list-style: none; cursor: pointer; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; } .anu-ages-det > summary::-webkit-details-marker { display: none; } .anu-ages-det > summary h3 { margin: 0; } .anu-ages-det > summary h3::before { content: "▸ "; color: var(--encre-3); } .anu-ages-det[open] > summary h3::before { content: "▾ "; } .anu-ages-det[open] > summary { margin-bottom: 10px; } .anu-ages-resume { font-size: 14px; color: var(--encre-3); }',
      '.kpis.anu-kpis { margin-bottom: 14px; } .kpis.anu-kpis .kpi .valeur { font-size: 30px; line-height: 1.15; } .kpis.anu-kpis .kpi .libelle { font-size: 13px; } .kpis.anu-kpis .kpi .sous { font-size: 14px; }',
      '.kpis.anu-kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); overflow: visible; } .kpis.anu-kpis .kpi { min-width: 0; } .kpis.anu-kpis .kpi:nth-child(5n) { border-right: 0; }',
      '@media (max-width: 1100px) { .kpis.anu-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } .kpis.anu-kpis .kpi { border-bottom: 1px solid var(--ligne); } } @media (max-width: 700px) { .kpis.anu-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
      '.anu-cies { margin-bottom: 14px; }',
      '.anu-titre { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; margin-bottom: 8px; } .anu-titre h3 { margin: 0; font-size: 15px; }',
      '.anu-defile { overflow-x: auto; }',
      '.anu-comps-barre { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 10px 0 6px; font-size: 12px; }',
      '.anu-table tr.anu-moi td { background: var(--vert-clair); font-weight: 600; } .anu-table tr.anu-moi td:first-child { box-shadow: inset 3px 0 0 var(--vert); } .anu-table tr.anu-moi .mini { display: block; font-weight: 500; }',
      '.anu-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }',
      '.anu-table th { text-align: left; font-size: 12px; font-weight: 600; color: var(--encre-3); padding: 6px 8px; border-bottom: 1px solid var(--trait); white-space: nowrap; }',
      '.anu-table td { padding: 7px 8px; border-bottom: 1px solid var(--trait); vertical-align: middle; }',
      '.anu-table th.num, .anu-table td.num { text-align: right; white-space: nowrap; }',
      '.anu-cies tbody tr { cursor: pointer; } .anu-cies tbody tr:hover { background: var(--fond); }',
      '.anu-part { display: flex; align-items: center; gap: 8px; } .anu-part span { font-variant-numeric: tabular-nums; min-width: 38px; }',
      '.anu-barre { flex: 1 1 auto; min-width: 60px; max-width: 160px; height: 8px; border-radius: 4px; background: var(--fond-2, #EEF1F4); overflow: hidden; }',
      '.anu-barre i { display: block; height: 100%; background: var(--vert); }',
      '.anu-repartition { display: flex; flex-wrap: wrap; gap: 6px 22px; margin-top: 10px; font-size: 13.5px; }',
      '.anu-table .neg, .anu-repartition .neg, .anu-rangee .neg { color: var(--rouge); } .anu-table .pos, .anu-rangee .pos { color: var(--vert-fonce); } .anu-table .bleu, .anu-rangee .bleu { color: var(--bleu); }',
      '.anu-liste { padding: 0; overflow: hidden; }',
      '.anu-rangee { display: grid; gap: 12px; padding: 11px 14px; border-top: 1px solid var(--trait); align-items: center; font-size: 14px; cursor: pointer;',
      '  grid-template-columns: minmax(240px, 2.2fr) 70px 110px 120px 100px minmax(170px, 1.3fr) 40px; }',
      '.anu-rangee:hover { background: var(--fond); } .anu-rangee.ouvert { background: var(--fond); }',
      '.anu-ligne2 { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; margin-top: 3px; }',
      /* 18 nov. : plus de bulles dans les lignes — du texte, la couleur seulement là où elle dit quelque chose. */
      '.anu-version { font-size: 12px; font-weight: 600; color: var(--encre-3); border: 0; background: none; padding: 0; }',
      'button.anu-version.manque { color: var(--ambre); cursor: pointer; font: inherit; font-size: 12px; font-weight: 600; text-decoration: underline; }',
      '.anu-action { display: inline-flex; align-items: center; font-weight: 600; color: var(--encre); background: none; padding: 0; text-align: left; } .anu-action .anu-pt { flex: none; }',
      'button.anu-action { border: 0; cursor: pointer; font: inherit; font-weight: 600; } button.anu-action span { text-decoration: underline; }',
      '.anu-alerte { font-size: 12px; font-weight: 600; color: var(--encre-3); } .anu-alerte.rouge { color: var(--rouge); } .anu-alerte.ambre { color: var(--ambre); } .anu-alerte.bleu { color: var(--bleu); } .anu-alerte.vert { color: var(--vert-fonce); }',
      '.anu-page .anu-rangee .cfx-pastille { background: none; padding: 0; margin: 0 0 0 8px; font-weight: 600; }',
      '.anu-details { grid-column: 1 / -1; cursor: default; background: var(--blanc, #fff); border: 1px solid var(--trait); border-radius: 8px; padding: 10px 12px; }',
      '.anu-det-actions { margin-bottom: 10px; } .anu-prix .mini.bleu { color: var(--bleu); font-weight: 600; }',
      '.anu-dets { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px 14px; margin-bottom: 10px; }',
      '.anu-det span { display: block; font-size: 12px; color: var(--encre-3); } .anu-det b { font-size: 14px; font-variant-numeric: tabular-nums; }',
      '.anu-versions { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 12px; }',
      '.anu-version-choix { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 6px 10px; border: 1px solid var(--trait); border-radius: 8px; background: var(--blanc, #fff); cursor: pointer; font: inherit; }',
      '.anu-version-choix span { font-size: 12px; color: var(--encre-3); } .anu-version-choix.actif { border-color: var(--vert); background: var(--vert-clair); }',
      '.anu-rangee.anu-tete { border-top: 0; background: var(--fond); font-size: 12px; font-weight: 600; color: var(--encre-3); text-transform: uppercase; letter-spacing: .04em; }',
      '.anu-rangee .mini { font-size: 12px; color: var(--encre-3); margin-top: 2px; } .anu-rangee .mini.doux, .anu-rangee .doux { color: var(--encre-4); }',
      '.anu-veh { display: flex; gap: 10px; align-items: flex-start; min-width: 0; } .anu-veh .nom a { font-weight: 600; color: var(--encre); text-decoration: none; } .anu-veh .nom a:hover { text-decoration: underline; }',
      '.anu-alertes { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }',
      '.anu-jours { font-size: 15px; font-weight: 700; color: var(--vert-fonce); font-variant-numeric: tabular-nums; }',
      '.anu-jours.t2, .anu-jours.t3 { color: var(--ambre); } .anu-jours.vieux { color: var(--rouge); }',
      '.anu-ptm b, .anu-marche b, .anu-prix b { font-size: 15px; font-variant-numeric: tabular-nums; }',
      '.anu-page .puce.rouge { background: #FDE2E2; color: var(--rouge); } .anu-page .puce.ambre { background: #FFF4DB; color: var(--ambre); } .anu-page .puce.bleu { background: #E3EEFB; color: var(--bleu); } .anu-page .puce.vert { background: var(--vert-clair); color: var(--vert-fonce); }',
      '.anu-act { display: flex; justify-content: flex-end; }',

      '.anu-plus { margin: 12px auto; display: block; }',
      '.anu-reglages h4 { margin: 14px 0 6px; } .anu-reglages h4:first-child { margin-top: 0; }',
      '.anu-reglages .anu-table input { width: 90px; } .anu-grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px 14px; margin-top: 10px; }',
      '.anu-grille small { display: block; margin-top: 3px; font-size: 12px; }',
      '@media (max-width: 1180px) { .anu-rangee { grid-template-columns: minmax(200px, 1.8fr) 64px 100px 110px 90px minmax(150px, 1.2fr) 40px; } }',
      '@media (max-width: 760px) { .anu-rangee { grid-template-columns: 1fr 1fr 1fr; } .anu-rangee.anu-tete { display: none; } .anu-veh, .anu-conseil { grid-column: 1 / -1; } .anu-act { position: absolute; right: 10px; top: 10px; } .anu-rangee { position: relative; } }'
    ].join('\n');
    document.head.appendChild(s);
  }
})();
