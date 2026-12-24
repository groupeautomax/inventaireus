/* =========================================================================
   Section « Fiche d'achat » : remplace achat.html.
   La fiche est liée au NIV du véhicule ; le serveur synchronise le Stock #
   et le coûtant vers la ligne du registre à chaque enregistrement.

   Routes serveur utilisées (inchangées) :
     GET  ?ficheVin=VIN         → { trouve, donnees, dateMaj }
     GET  ?evalVin=VIN          → { trouve, donnees, dateMaj }   (évaluation du NIV — Outils › Évaluation)
     GET  ?checkStatutVin=VIN   → { statut, vin, modele, compagnie, stock, feuille|source }
     POST { action: 'add', sheet, vin, modele, compagnie }   (VIN absent des registres)
     POST { action: 'saveFiche', vin, data }                 → { dateMaj }
   Externes (depuis le navigateur, comme avant) :
     NHTSA vPIC (marque / modèle / année), Banque du Canada (taux USD→CAD × 0,98).

   Les ids de champs (f-*, c-*) sont imposés par le backend : les clés des
   données enregistrées sont exactement ces ids, plus `_coutantTotal`.

   Lien avec l'évaluation (Maxime, 6 oct.) : « on doit pouvoir transférer une
   évaluation en fiche d'achat pour après l'envoyer dans l'inventaire ; et si
   on remplit une fiche d'achat et que le NIV existe dans l'évaluation, le
   système doit le dire et demander d'importer. »
   → Dès qu'un NIV complet est connu (chargé, tapé ou reçu de l'évaluation),
     la fiche interroge ?evalVin= ; si une évaluation existe, une bannière le
     dit (véhicule, km, prix payé / vente, évaluée quand et par qui) avec
     « Importer dans la fiche » (remplit seulement les cases vides) et « Voir
     l'évaluation ». Arrivée depuis l'évaluation (#/achat?vin=…&source=evaluation),
     l'import se fait tout seul pour une nouvelle fiche.
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, esc = AMX.esc, I = AMX.icones;

  var URL_NHTSA = 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVINValuesBatch/';
  var URL_TAUX = 'https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1';
  var ACHETEURS = ['Marc-André', 'Tristan', 'Fred', 'Mathieu', 'Julien', 'Max F', 'HOUSE'];
  // Champs additionnés dans le coûtant (la classe .cout de l'ancienne page).
  var CHAMPS_COUT = ['f-fraisencan', 'f-fraisautres', 'f-fraistransport', 'f-carfax', 'f-prixachat',
    'f-accessoires', 'f-carrosserie', 'f-service', 'f-lavage', 'f-lavagelivraison', 'f-enregistrementcout',
    'f-adj1montant', 'f-adj2montant', 'f-presafetymontant'];
  // Champs calculés : toujours en lecture seule, jamais touchés par le verrouillage.
  var CALCULES = ['f-ecartmmr', 'f-ecartmmrpct', 'f-prixfinalpayer', 'f-prixventelivraison', 'f-ecartventeinitial'];
  var TITRES_VENTE = { CAN: 'Wholesale', DETAIL: 'Vente Detail', US: 'Vente USA' };
  var TITRE_VENTE_DEFAUT = 'Wholesale / Vente Detail / Vente USA';

  /* ------------------------------ Helpers ------------------------------ */
  function el(id) { return document.getElementById(id); }
  function num(id) { var e = el(id); var v = e ? parseFloat(e.value) : NaN; return isNaN(v) ? 0 : v; }
  function coche(id) { var e = el(id); return !!(e && e.checked); }
  function decocher(id) { var e = el(id); if (e) e.checked = false; }
  function valeur(id) { var e = el(id); return e ? String(e.value || '') : ''; }
  function val(id, v) { var e = el(id); if (e) e.value = (v === null || v === undefined) ? '' : v; }
  function fmt2(n) { return AMX.fmtArgent(n, 2); }
  function signe(n) { return (n >= 0 ? '+' : '') + fmt2(n); }
  function fin6(vin) { var v = String(vin || '').trim(); return v.length >= 6 ? v.slice(-6) : v; }

  function injecterCss() {
    if (document.getElementById('css-achat')) return;
    var s = document.createElement('style');
    s.id = 'css-achat';
    s.textContent = [
      '.achat-page .carte, .achat-page .resume-sombre, .achat-page .achat-verrou, .achat-page .achat-eval { margin-bottom: 14px; }',
      '.achat-page .achat-pile { display: flex; flex-direction: column; gap: 12px; }',
      '.achat-page textarea.achat-dommages { color: var(--rouge); font-weight: 600; border-color: var(--rouge-bg); background: var(--rouge-bg); }',
      '.achat-page textarea.achat-dommages::placeholder { color: var(--encre-4); font-weight: 400; }',
      '.achat-page .achat-dommages-liste { margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }',
      '.achat-page .achat-dommages-liste:empty { display: none; }',
      '.achat-page .achat-dommages-liste li { background: var(--rouge-bg); color: var(--rouge); border: 1px solid var(--rouge-bord); border-radius: 999px; padding: 3px 10px; font-size: 12px; font-weight: 600; }',
      '.achat-page .achat-dommages-liste li.achat-dommages-titre { background: var(--rouge); color: #fff; border-color: var(--rouge); }',
      '.achat-page a.btn.desactive { opacity: .45; pointer-events: none; }',
      '.achat-page .carte-entete-ligne { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; width: 100%; }',
      '.achat-page .achat-lookup { display: flex; gap: 8px; align-items: flex-end; flex-wrap: wrap; }',
      '.achat-page .achat-lookup .champ { flex: 1 1 240px; }',
      '.achat-page .achat-lookup .btn { height: 34px; }',
      '.achat-page .achat-contexte { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--ligne); font-size: 12.5px; color: var(--encre-2); }',
      '.achat-page .achat-contexte .modele { font-weight: 600; color: var(--encre); }',
      '.achat-page .achat-cases { display: flex; flex-wrap: wrap; gap: 4px 18px; }',
      '.achat-page .grille > .case { align-self: end; min-height: 34px; }',
      '.achat-page .achat-sous { border-top: 1px dashed var(--ligne); margin-top: 14px; padding-top: 12px; }',
      '.achat-page .achat-avec-btn { display: flex; gap: 6px; }',
      '.achat-page .achat-avec-btn input { flex: 1; }',
      '.achat-page .achat-avec-btn .btn { height: 34px; flex: none; }',
      '.achat-page .achat-calc input[readonly] { background: var(--carte-2); color: var(--encre); font-weight: 600; font-variant-numeric: tabular-nums; }',
      '.achat-page .achat-total { display: flex; justify-content: flex-end; align-items: baseline; gap: 10px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--ligne); }',
      '.achat-page .achat-total .l { font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); }',
      '.achat-page .achat-total b { font-size: 18px; font-variant-numeric: tabular-nums; }',
      '.achat-page .achat-verrou { align-items: center; flex-wrap: wrap; }',
      '.achat-page .achat-eval { align-items: center; flex-wrap: wrap; gap: 10px; }',
      '.achat-page .achat-eval .texte b { display: block; margin-bottom: 2px; }',
      '.achat-page .achat-eval .actions-ligne { display: flex; gap: 6px; flex-wrap: wrap; }',
      '.achat-page .achat-verrou .texte { flex: 1 1 260px; }',
      '.achat-page .achat-verrou .texte b { display: block; margin-bottom: 2px; }',
      '.achat-page .achat-verrou.ferme { background: var(--prune-bg); border-color: var(--prune-bord); color: var(--prune); }',
      '.achat-page .achat-verrou.ferme .btn { color: var(--prune); border-color: var(--prune-bord); background: #fff; }',
      // Dossier comptabilisé : la fiche reste parfaitement lisible et copiable.
      '.achat-page.achat-verrouille .champ input[readonly], .achat-page.achat-verrouille .champ select:disabled { color: var(--encre); -webkit-text-fill-color: var(--encre); opacity: 1; background: var(--carte-2); cursor: text; }',
      '.achat-page.achat-verrouille .case input:disabled { opacity: .85; }',
      '.achat-page .achat-print-only { display: none; }',
      '.achat-page .achat-note { margin: 0 0 20px; }',
      // 5 nov. : bloc « Vente au client — vendeur et F&I » (lu dans le Livre des ventes).
      '.achat-page .achat-vente-ligne { padding: 12px 0 0; margin-top: 12px; border-top: 1px solid var(--ligne); }',
      '.achat-page .achat-vente-ligne:first-child { padding-top: 0; margin-top: 0; border-top: 0; }',
      '.achat-page .achat-vente-ligne.annulee { opacity: .6; }',
      '.achat-page .achat-vente-tete { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-size: 13px; color: var(--encre-2); margin-bottom: 10px; }',
      '.achat-page .achat-vente-tete b { color: var(--encre); }',
      '.achat-page .achat-vente-qui { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 16px; }',
      '.achat-page .achat-vente-qui .l { font-size: 12px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--encre-3); }',
      '.achat-page .achat-vente-qui .v { font-size: 16px; font-weight: 600; color: var(--encre); margin-top: 2px; }',
      '.achat-page .achat-vente-qui .v.manque { color: var(--ambre); font-weight: 500; font-size: 14px; }',
      '.achat-page .achat-vente-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }',
      '.achat-page .achat-vente-vide { color: var(--encre-2); font-size: 13.5px; margin: 0; }',
      '@media (max-width: 600px) { .achat-page .achat-vente-qui { grid-template-columns: 1fr; } }',
      // Impression : la fiche tient sur une page lettre.
      '@media print {',
      '  @page { size: letter; margin: 0.3in; }',
      '  .achat-page { font-size: 9px; }',
      '  .achat-page .noprint, .achat-page .achat-total, .achat-page .achat-note { display: none !important; }',
      '  .achat-page .achat-print-only { display: block; }',
      '  .achat-page img.achat-print-only { height: 20px; width: auto; margin-bottom: 3px; }',
      '  .achat-page .entete-page { margin-bottom: 5px; align-items: flex-end; }',
      '  .achat-page .entete-page h1 { font-size: 13px; }',
      '  .achat-page .entete-page p { font-size: 8px; margin: 1px 0 0; }',
      '  .achat-page .resume-sombre { background: #fff !important; color: #000; border: 1px solid #bbb; border-radius: 5px; padding: 4px 10px; gap: 8px; grid-template-columns: repeat(3, 1fr); margin-bottom: 5px; }',
      '  .achat-page .resume-sombre .l { color: #555; font-size: 7px; }',
      '  .achat-page .resume-sombre .v { font-size: 12px; margin-top: 0; }',
      '  .achat-page .resume-sombre .v.pos { color: #0B5E2E; }',
      '  .achat-page .resume-sombre .v.neg { color: #912018; }',
      '  .achat-page .carte { margin-bottom: 5px; border-radius: 5px; border-color: #bbb; box-shadow: none; break-inside: avoid; }',
      '  .achat-page .carte .carte-entete { padding: 3px 8px; }',
      '  .achat-page .carte .carte-entete h2 { font-size: 8.5px; text-transform: uppercase; letter-spacing: .06em; }',
      '  .achat-page .carte .carte-corps { padding: 5px 8px; }',
      '  .achat-page .achat-pile { gap: 3px; }',
      '  .achat-page .grille { gap: 2px 8px; }',
      '  .achat-page .grille.c2, .achat-page .grille.c3, .achat-page .grille.c4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }',
      '  .achat-page .champ { gap: 0; }',
      '  .achat-page .champ > label { font-size: 7px; letter-spacing: .02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '  .achat-page .champ input, .achat-page .champ select { height: 17px; font-size: 9px; padding: 0 4px; border-radius: 3px; border-color: #ccc; background: #fff !important; color: #000 !important; -webkit-text-fill-color: #000; box-shadow: none; }',
      '  .achat-page .champ select { appearance: none; -webkit-appearance: none; }',
      '  .achat-page .achat-avec-btn { display: block; }',
      '  .achat-page .case { font-size: 8.5px; padding: 0; gap: 4px; min-height: 0; }',
      '  .achat-page .grille > .case { min-height: 17px; }',
      '  .achat-page .case input { width: 10px; height: 10px; }',
      '  .achat-page .achat-cases { gap: 2px 10px; }',
      '  .achat-page .section-titre { font-size: 7.5px; margin: 0 0 3px; }',
      '  .achat-page .achat-sous { margin-top: 4px; padding-top: 4px; }',
      '  .achat-page .achat-vente-tete { font-size: 8px; margin-bottom: 2px; }',
      '  .achat-page .achat-vente-qui { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px 8px; }',
      '  .achat-page .achat-vente-qui .l { font-size: 7px; }',
      '  .achat-page .achat-vente-qui .v, .achat-page .achat-vente-qui .v.manque { font-size: 9px; margin-top: 0; }',
      '  .achat-page .achat-vente-ligne { padding-top: 3px; margin-top: 3px; }',
      '}'
    ].join('\n');
    document.head.appendChild(s);
  }

  // Signet « Automax ← eBlock » (source : mock/signet-eblock.src.js, embarqué
  // par mock/signet-build.py) : depuis la page d'un véhicule sur eBlock, lit le
  // NIV et les dommages du rapport d'état et ouvre la fiche pré-remplie.
  var CODE_SIGNET_EBLOCK = "javascript:(function () { function texte(e) { return (e && (e.innerText || e.textContent) || '').trim(); } function itemReact() { var depart = [].slice.call(document.querySelectorAll('button[data-testid=\"carfax-ca-button\"], h3, h2, h1, button')).slice(0, 80); for (var d = 0; d < depart.length; d++) { var el = depart[d]; var cle = Object.keys(el).filter(function (k) { return k.indexOf('__reactFiber') === 0; })[0]; var f = cle ? el[cle] : null; for (var i = 0; i < 40 && f; i++, f = f.return) { var p = f.memoizedProps; if (!p || typeof p !== 'object') continue; var it = (p.auctionItem && p.auctionItem.inventoryItem) || (p.auctionItemDetails && p.auctionItemDetails.inventoryItem) || p.inventoryItemDetails || p.inventoryItem; if (it && typeof it === 'object' && typeof it.vin === 'string' && it.vin.length === 17) return it; } } return null; } function compter(liste) { var comptes = {}, ordre = []; (liste || []).forEach(function (s) { s = String(s || '').trim(); if (!s) return; if (!comptes[s]) { comptes[s] = 0; ordre.push(s); } comptes[s]++; }); return ordre.map(function (s) { return comptes[s] > 1 ? s + ' \u00d7' + comptes[s] : s; }); } function depuisReact(it) { var cr = it.conditionReport || {}; var carfax = (cr.carfaxCanadaReportStatus === 'VALID' || !cr.carfaxCanadaReportStatus) && /^https:\\/\\/vhr\\.carfax\\.ca\\//.test(cr.carfaxCanadaReportUrl || '') ? cr.carfaxCanadaReportUrl : ''; var km = String((it.mileage && it.mileage.formattedAmount) || it.mileage || '').replace(/[^0-9]/g, ''); return { vin: it.vin.toUpperCase(), dommages: compter((it.damagePhotos || []).map(function (x) { return x && x.location; })), carfax: carfax, marque: it.make || '', modele: [it.model, it.trim].filter(Boolean).join(' '), annee: it.year ? String(it.year) : '', couleur: it.exteriorColor || '', km: km }; } function vinDom() { var libs = [].slice.call(document.querySelectorAll('*')).filter(function (e) { return e.children.length === 0 && /^(VIN|NIV)$/i.test(texte(e)); }); for (var k = 0; k < libs.length; k++) { var s = libs[k].nextElementSibling; if (s && /^[A-HJ-NPR-Z0-9]{17}$/.test(texte(s).toUpperCase())) return texte(s).toUpperCase(); var p = libs[k].parentElement; for (var i = 0; i < 3 && p; i++, p = p.parentElement) { var m = (p.innerText || '').match(/\\b[A-HJ-NPR-Z0-9]{17}\\b/); if (m) return m[0]; } } var tous = (document.body.innerText || '').match(/\\b[A-HJ-NPR-Z0-9]{17}\\b/g) || []; return tous.length ? tous[0] : ''; } function panneau() { var h3 = [].slice.call(document.querySelectorAll('h3')).filter(function (e) { return /^(Damage Photos|Photos? des dommages)$/i.test(texte(e)); })[0]; if (!h3) return null; var c = h3; for (var i = 0; i < 8 && c.parentElement; i++) { c = c.parentElement; if (c.querySelectorAll('img').length >= 1) break; } return c; } function dommagesDom() { var c = panneau(); if (!c) return null; return compter((c.innerText || '').split('\\n').filter(function (s) { return s.trim() && !/^(Damage Photos|Photos? des dommages)$/i.test(s.trim()); })); } function partir(o) { var q = '#/achat?vin=' + encodeURIComponent(o.vin) + '&source=eblock'; ['dommages', 'carfax', 'marque', 'modele', 'annee', 'couleur', 'km'].forEach(function (k) { var v = Array.isArray(o[k]) ? o[k].join('\\n') : (o[k] || ''); if (v) q += '&' + k + '=' + encodeURIComponent(v); }); location.href = " + JSON.stringify(AMX.SITE) + " + q; } var it = itemReact(); if (it) { partir(depuisReact(it)); return; } var v = vinDom(); if (!v) { alert('Aucun NIV trouv\u00e9 sur cette page. Ouvrez la page du v\u00e9hicule sur eBlock, puis cliquez de nouveau.'); return; } var d = dommagesDom(); if (d) { partir({ vin: v, dommages: d }); return; } var b = [].slice.call(document.querySelectorAll('button')).filter(function (x) { return /Damage Photos|dommages/i.test(texte(x)); })[0]; if (!b) { partir({ vin: v }); return; } b.click(); var essais = 0; (function attendre() { essais++; var dd = dommagesDom(); if (dd && dd.length) { partir({ vin: v, dommages: dd }); return; } if (essais > 40) { partir({ vin: v }); return; } setTimeout(attendre, 200); })(); })();";

  /* --------------------------- Constructeurs ---------------------------- */
  // Un champ `.champ` : label + input. opts = { type, step, placeholder, mono, readonly, inputmode, apres (bouton à droite) }
  function champ(id, libelle, opts) {
    opts = opts || {};
    var attrs = { type: opts.type || 'text', id: id, step: opts.step, placeholder: opts.placeholder, autocomplete: 'off' };
    if (opts.type === 'number') attrs.inputmode = opts.inputmode || 'decimal';
    if (opts.readonly) { attrs.readonly = true; attrs.tabindex = '-1'; }
    if (opts.vin) { attrs.spellcheck = 'false'; attrs.autocapitalize = 'characters'; }
    var inp = h('input' + (opts.mono ? '.mono' : ''), attrs);
    return h('div.champ' + (opts.readonly ? '.achat-calc' : ''), [
      h('label', { 'for': id, text: libelle }),
      opts.apres ? h('div.achat-avec-btn', [inp, opts.apres]) : inp
    ]);
  }
  function cout(id, libelle, opts) { return champ(id, libelle, Object.assign({ type: 'number', step: '0.01' }, opts || {})); }
  function date(id, libelle) { return champ(id, libelle, { type: 'date' }); }
  function selection(id, libelle, options) {
    var sel = h('select', { id: id }, [h('option', { value: '', text: 'Choisir…' })].concat(options.map(function (o) { return h('option', { value: o[0], text: o[1] }); })));
    return h('div.champ', [h('label', { 'for': id, text: libelle }), sel]);
  }
  function caseA(id, libelle) { return h('label.case', [h('input', { type: 'checkbox', id: id }), h('span', { text: libelle })]); }
  function carte(titre, enfants) {
    var h2 = typeof titre === 'string' ? h('h2', { text: titre }) : titre;
    return h('div.carte', [h('div.carte-entete', [h2]), h('div.carte-corps', enfants)]);
  }

  /* ------------------------------ Section ------------------------------ */
  AMX.section('achat', {
    titre: 'Fiche d\'achat', icone: 'achat', ordre: 30,
    visible: function () { return AMX.perm('ficheAchat'); },
    monter: function (conteneur, ctx) { return new Fiche(conteneur, ctx); }
  });

  function Fiche(conteneur, ctx) {
    var self = this;
    injecterCss();
    this.conteneur = conteneur;
    this.vinCharge = '';        // dernier NIV passé à charger() (route ou bouton)
    this.vinCourant = '';       // NIV que la fiche représente (chargé ou tapé)
    this.vinVerifie = '';       // dernier NIV vérifié auprès du registre
    this.nouvelle = true;       // aucune fiche serveur pour le NIV courant
    this.verrouillee = false;
    this.coutant = 0;
    this.contexte = null;       // véhicule tel que renvoyé par checkStatutVin
    this.contexteVerifie = false;
    this.decode = null;         // { vin, make, model, year } (NHTSA)
    this.evaluation = null;     // { vin, donnees, dateMaj } — évaluation existante pour le NIV courant
    this.evalVerifiee = '';     // dernier NIV interrogé auprès des évaluations
    this.source = '';           // d'où on arrive (eblock, evaluation)
    this.generation = 0;

    this.construire();
    this.recalculer();
    this.basculerExport();
    this.rendreEblock();

    this.surInventaire = function () { self.rendreContexte(); };
    document.addEventListener('amx:inventaire', this.surInventaire);
    document.addEventListener('amx:carfax', this.surInventaire);
    if (AMX.carfax) AMX.carfax.charger().catch(function () {});
    // Une vente inscrite, modifiée ou annulée ailleurs (fenêtre de la vente) : on relit le bloc Vente, sans clignoter.
    this.surVentes = function () {
      if (!self.vinCourant || !self.carteVente || self.carteVente.classList.contains('cache')) return;
      clearTimeout(self.venteMinuterie);
      self.venteMinuterie = setTimeout(function () { self.rendreVente(self.vinCourant, true); }, 800);
    };
    document.addEventListener('amx:ventes', this.surVentes);
    this.surImpression = function () {
      self.elDateImpression.textContent = 'Groupe Automax · fiche imprimée le ' + AMX.fmtDate(new Date().toISOString(), true) + (self.vinCourant ? ' · NIV ' + self.vinCourant : '');
    };
    window.addEventListener('beforeprint', this.surImpression);

    this.prerempli = null;
    var vin = this.lireParams(ctx);
    if (vin) { this.elLookup.value = vin; this.charger(vin); }
  }

  // Paramètres de l'adresse : vin, et ce que le signet eBlock apporte
  // (dommages, eblock) — gardé pour après le chargement de la fiche.
  Fiche.prototype.lireParams = function (ctx) {
    var p = (ctx && ctx.params) || {};
    var cles = ['dommages', 'eblock', 'carfax', 'marque', 'modele', 'annee', 'couleur', 'km', 'mmr', 'tauxUs', 'depenseUs', 'destination'];   // 8 oct. : la boîte Canada / É.-U. de l'évaluation voyage aussi
    if (cles.some(function (k) { return p[k]; })) {
      var pre = {}; cles.forEach(function (k) { pre[k] = String(p[k] || ''); });
      this.prerempli = pre;
    }
    this.source = String(p.source || '');
    return p.vin ? String(p.vin).trim() : '';
  };

  Fiche.prototype.demonter = function () {
    document.removeEventListener('amx:inventaire', this.surInventaire);
    document.removeEventListener('amx:carfax', this.surInventaire);
    document.removeEventListener('amx:ventes', this.surVentes);
    clearTimeout(this.venteMinuterie);
    window.removeEventListener('beforeprint', this.surImpression);
    this.generation++;
  };

  // Même section, params modifiés (#/achat?vin=…) : on charge le nouveau NIV.
  Fiche.prototype.naviguer = function (ctx) {
    var vin = this.lireParams(ctx);
    if (vin && vin !== this.vinCharge) { this.elLookup.value = vin; this.charger(vin); }
    else if (this.prerempli && vin && vin === this.vinCourant) this.appliquerPrerempli();
  };

  Fiche.prototype.etat = function (texte) { this.elEtat.textContent = texte; };

  /* --------------------------- Construction ---------------------------- */
  Fiche.prototype.construire = function () {
    var self = this;
    AMX.vider(this.conteneur);

    // En-tête
    this.elEtat = h('p', { text: 'Entrez un NIV pour charger une fiche existante ou en créer une nouvelle.' });
    this.elDateImpression = h('div.achat-print-only.doux.petit');
    this.btnEnregistrer = h('button.btn.primaire', { type: 'button', html: I.ok + '<span>Enregistrer</span>', onclick: function () { self.enregistrer(); } });
    var entete = h('div.entete-page', [
      h('div', { style: { minWidth: 0 } }, [
        h('img.achat-print-only', { src: 'assets/logo.png', alt: 'Groupe Automax' }),
        h('h1', 'Fiche d\'achat'),
        this.elEtat,
        this.elDateImpression
      ]),
      h('div.actions.noprint', (AMX.ui2 && AMX.ui2())
        /* v134 (nouvelle interface) : « Enregistrer » seul ; Imprimer et Réinitialiser dans « … ». */
        ? [AMX.menuActions([
            { texte: 'Imprimer', icone: I.imprimer, action: function () { window.print(); } },
            { texte: 'Réinitialiser (fiche vide)', icone: I.rafraichir, action: function () { self.reinitialiser(); } }
          ]), this.btnEnregistrer]
        : [
          h('button.btn', { type: 'button', html: I.imprimer + '<span>Imprimer</span>', onclick: function () { window.print(); } }),
          h('button.btn', { type: 'button', html: I.rafraichir + '<span>Réinitialiser</span>', onclick: function () { self.reinitialiser(); } }),
          this.btnEnregistrer
        ])
    ]);

    // Lien avec le registre (par NIV)
    this.elLookup = h('input.mono', { type: 'text', id: 'vin-lookup', placeholder: 'Collez ou tapez le NIV complet', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters' });
    this.elLookup.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); self.chargerDepuisChamp(); } });
    /* 3 déc. (SA7BF0954CA ; Maxime : « juste mettre un NIV, sans rafraîchir ») : un NIV complet collé ou tapé se charge tout seul. */
    var dernierVinAuto = '';
    this.elLookup.addEventListener('input', AMX.debounce(function () {
      var v = String(self.elLookup.value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (/^[A-HJ-NPR-Z0-9]{17}$/.test(v) && v !== dernierVinAuto) { dernierVinAuto = v; self.elLookup.value = v; self.chargerDepuisChamp(); }
    }, 450));
    this.btnCharger = h('button.btn', { type: 'button', id: 'charger-btn', html: I.recherche + '<span>Charger</span>', onclick: function () { self.chargerDepuisChamp(); } });
    this.elContexte = h('div.achat-contexte.cache');
    var lookup = h('div.carte.noprint', [h('div.carte-corps', [
      h('div.achat-lookup', [h('div.champ', [h('label', { 'for': 'vin-lookup', text: 'Lien avec le registre — NIV à charger' }), this.elLookup]), this.btnCharger]),
      this.elContexte
    ])]);

    // Bannière « une évaluation existe pour ce NIV » (importer / voir)
    this.elEval = h('div.alerte-bloc.info.achat-eval.noprint.cache');

    // Bannière de verrouillage (dossier comptabilisé)
    this.elVerrou = h('div.alerte-bloc.achat-verrou.noprint.cache');

    // Résumé
    this.elSCoutant = h('div.v#s-coutant.num', '0,00 $');
    this.elSPrixVente = h('div.v#s-prixvente.num', '0,00 $');
    this.elSProfit = h('div.v.pos#s-profit.num', '0,00 $');
    var resume = h('div.resume-sombre', [
      h('div', [h('div.l', 'Coûtant total'), this.elSCoutant]),
      h('div', [h('div.l', 'Prix de vente retenu'), this.elSPrixVente]),
      h('div', [h('div.l', 'Profit estimé'), this.elSProfit])
    ]);

    // Identification
    var identification = carte('Identification du véhicule', [
      h('div.grille.c4', [
        date('f-date', 'Date'),
        champ('f-stock', 'Stock #', { mono: true }),
        selection('f-compagnie', 'Compagnie', Object.keys(AMX.COMPAGNIES).map(function (c) { return [c, c]; })),   /* 2 nov. : les cinq concessions (VW et Hyundai manquaient), selon la portée du compte */
        selection('f-destination', 'Destination inventaire', [['DETAIL', 'Detail'], ['US', 'É.-U.'], ['CAN', 'Canada']]),
        champ('f-niv', 'NIV', { mono: true, vin: true, placeholder: 'Numéro d\'identification' }),
        champ('f-marque', 'Marque'),
        champ('f-modele', 'Modèle'),
        champ('f-annee', 'Année', { type: 'number', inputmode: 'numeric' }),
        champ('f-couleur', 'Couleur'),
        champ('f-km', 'KM (obligatoire avec un stock #)', { type: 'number', inputmode: 'numeric' }),
        champ('f-fournisseur', 'Fournisseur'),
        champ('f-vendeur', 'Vendeur'),
        champ('f-villeprovenance', 'Ville de provenance'),
        selection('f-acheteur', 'Acheteur (interne)', ACHETEURS.map(function (a) { return [a, a]; }))
      ])
    ]);

    // Provenance eBlock : le lien de partage du véhicule (toujours valable
    // pour l'équipe connectée à eBlock) et les dommages que son rapport d'état
    // répertorie, en rouge comme sur eBlock.
    this.btnEblock = h('a.btn.noprint#eblock-btn', { href: '#', target: '_blank', rel: 'noopener', title: 'Ouvrir le véhicule sur eBlock', html: I.externe + '<span>Ouvrir</span>' });
    this.elDommagesListe = h('ul.achat-dommages-liste');
    // Fiche descriptive importée d'eBlock (Outils › Fiches eBlock, 7 oct.) : cote, dommages avec photos, pneus.
    this.elFicheEblock = h('div.noprint', { style: { marginTop: '10px' } });
    // Valeurs OpenLane (9 oct.) : ventes comparables et prévision Market guide du NIV (signet OpenLane).
    this.elOpenlane = h('div.noprint.achat-openlane', { style: { marginTop: '10px' } });
    var signetEblock = h('a.btn.petit.noprint', { href: CODE_SIGNET_EBLOCK, text: 'Automax ← eBlock', title: 'Glissez ce bouton dans votre barre de favoris, puis cliquez-le depuis la page du véhicule sur eBlock : le NIV et les dommages arrivent ici tout seuls.', draggable: 'true' });
    signetEblock.addEventListener('click', function (e) { e.preventDefault(); AMX.toast('Glissez ce bouton dans la barre de favoris de Chrome (Cmd+Shift+B pour l\'afficher), puis cliquez-le depuis la page du véhicule sur eBlock.', 'attention', 7000); });
    var provenance = carte(h('div.carte-entete-ligne', [h('h2', { html: 'Rapport d\'état eBlock <span class="doux petit" style="font-weight:400">— lien de partage et dommages répertoriés</span>' }), signetEblock]), [
      h('div.grille.c2', [
        champ('f-eblock', 'Lien eBlock (graph.eblock.com/share/…)', { placeholder: 'Collez le lien « Partager » du véhicule', apres: this.btnEblock }),
        h('div.champ', [h('label', { 'for': 'f-dommages', text: 'Dommages répertoriés — un par ligne' }),
          h('textarea#f-dommages.achat-dommages', { rows: '4', placeholder: 'Hood\nFront Bumper\nTires / Rims…' })])
      ]),
      this.elDommagesListe,
      this.elFicheEblock
    ]);
    // 30 nov. : la carte eBlock ne sert que pour un véhicule acheté sur eBlock.
    this.carteEblock = provenance;
    new MutationObserver(function () { self.majCarteEblock(); }).observe(this.elFicheEblock, { childList: true });
    var carteOpenlane = carte('Valeurs OpenLane', [this.elOpenlane]);

    // Coûts (inclut Frais et ajustements)
    this.elCoutantInline = h('b#s-coutant-inline.num', '0,00 $');
    var couts = carte('Coûts', [
      h('div.achat-pile', [
        h('div.grille.c4', [cout('f-prixachat', 'Prix d\'achat ($)'), cout('f-accessoires', 'Accessoires ($)'), cout('f-carrosserie', 'Carrosserie ($)')]),
        h('div.grille.c4', [cout('f-service', 'Service / Pré-safety ($)'), cout('f-lavage', 'Safety ($)'), cout('f-lavagelivraison', 'Lavage livraison ($)'), cout('f-enregistrementcout', 'Enregistrement ($)')]),
        h('div.grille.c4', [cout('f-prixencan', 'Prix encan ($)'), cout('f-adj1montant', 'Ajustement 1 ($)'), cout('f-adj2montant', 'Ajustement 2 ($)')])
      ]),
      h('div.achat-sous', [
        h('div.section-titre', 'Frais et ajustements'),
        h('div.achat-pile', [
          h('div.grille.c4', [
            cout('f-fraisencan', 'Frais encan ($)'), cout('f-fraisautres', 'Frais autres ou crédit ($)'), cout('f-fraistransport', 'Frais transport ($)'),
            cout('f-carfax', 'Carfax ($)', { apres: h('a.btn.noprint#carfax-btn', { href: 'https://vhr.carfax.ca/fr/', target: '_blank', rel: 'noopener', title: 'Ouvrir Carfax', html: I.externe + '<span>Carfax</span>' }) })
          ]),
          h('div.grille.c4', [date('f-miseligne', 'Mise en ligne — date'), date('f-adj1date', 'Ajustement 1 — date'), date('f-adj2date', 'Ajustement 2 — date'), champ('f-transporteur', 'Nom du transporteur')])
        ])
      ]),
      h('div.achat-total', [h('span.l', 'Total cumulé des coûts'), this.elCoutantInline])
    ]);

    // Statut du dossier
    var statut = carte('Statut du dossier', [
      h('div.achat-cases', [
        caseA('c-arrive', 'Arrivé'), caseA('c-transfere', 'Transféré'), caseA('c-googleachat', 'Google achat'), caseA('c-googleusa', 'Google USA'),
        caseA('c-financer', 'Financer'), caseA('c-scanstm', 'SCAN STM'), caseA('c-attentereg', 'En attente de REG'),
        caseA('c-demandepaiement', 'Demande de paiement'), caseA('c-vehiculepaye', 'Véhicule payé')
      ]),
      h('div.grille.c4', { style: { marginTop: '14px' } }, [selection('f-lienvehicule', 'Lien sur véhicule', [['oui', 'Oui'], ['non', 'Non']])])
    ]);

    // Wholesale / Vente Detail / Vente USA (selon la destination)
    this.elTitreVente = h('h2#wholesale-section-title', { text: TITRE_VENTE_DEFAUT });
    // 8 oct. : même écart que la boîte « Canada ou États-Unis ? » (paramètre du propriétaire, 3 % par défaut — avant : 2 % codé en dur).
    this.btnTaux = h('button.btn.noprint#taux-auto-btn', { type: 'button', title: 'Taux Banque du Canada du jour, moins l\'écart réglé par le propriétaire', text: 'Taux auto (−' + this.ecartTaux() + ' %)', onclick: function () { self.obtenirTaux(); } });
    if (AMX.export && AMX.export.charger) AMX.export.charger().then(function () { self.btnTaux.textContent = 'Taux auto (−' + self.ecartTaux() + ' %)'; var lab = self.el ? self.el.querySelector('label[for="f-taux"]') : null; if (lab) lab.textContent = 'Taux USD→CAD (taux − ' + self.ecartTaux() + ' %)'; }, function () {});
    this.rangWholesale = h('div.grille.c3#wholesale-row', [champ('f-wsacheteur', 'Wholesale — acheteur'), cout('f-wsprix', 'Wholesale — prix ($)'), date('f-wsdate', 'Wholesale — date de livraison')]);
    this.rangPadCanada = h('div.achat-cases#pad-canada-row', [caseA('c-pad212', 'PAD Canada (212 $)'), caseA('c-pad499-canada', 'PAD Détail (499 $)')]);
    this.rangDetail = h('div.grille.c4#detail-vente-row', [cout('f-prixdetail', 'Prix détail ($)'), caseA('c-pad499', 'PAD Détail (499 $)'), caseA('c-presafety', 'Pré-safety'), cout('f-presafetymontant', 'Montant pré-safety ($)')]);
    this.rangSafety = h('div.achat-cases#safety-row', [caseA('c-safetycpo', 'Safety + CPO')]);
    this.rangPadUsa = h('div.achat-cases#pad-usa-row', [caseA('c-pad350', 'PAD USA (350 $)')]);
    var rangCommun = h('div.grille.c4', [caseA('c-pad50', 'PAD Échange (50 $)'), cout('f-commissionacheteur', 'Commission acheteur ($) — hors coûtant'), cout('f-commissionvendeur', 'Commission vendeur ($) — hors coûtant')]);
    this.sousExport = h('div.achat-sous#export-subsection', [
      h('div.section-titre', 'Export'),
      h('div.achat-pile', [
        h('div.grille.c4', [cout('f-mmrinitial', 'MMR initial ($)'), date('f-mmrinitialdate', 'MMR initial — date'), cout('f-mmrlivraison', 'MMR livraison ($)'), date('f-mmrlivraisondate', 'MMR livraison — date')]),
        h('div.grille.c4', [
          champ('f-ecartmmr', 'Écart MMR (livraison − initial)', { readonly: true }),
          champ('f-ecartmmrpct', 'Écart MMR (%)', { readonly: true }),
          champ('f-taux', 'Taux USD→CAD (taux − ' + this.ecartTaux() + ' %)', { type: 'number', step: '0.0001', placeholder: 'ex. 1,3241', apres: this.btnTaux }),
          cout('f-defense', 'Dépense ($) — nette dans le prix de vente')
        ]),
        h('div.grille.c3', [
          champ('f-prixfinalpayer', 'Prix de vente estimé — MMR initial', { readonly: true }),
          champ('f-prixventelivraison', 'Prix de vente estimé — MMR livraison', { readonly: true }),
          champ('f-ecartventeinitial', 'Écart des deux prix (livraison − initial)', { readonly: true })
        ])
      ])
    ]);
    var vente = carte(this.elTitreVente, [
      h('div.achat-pile', [
        h('div.grille.c4', [cout('f-coutestime', 'Prix de détail ($)'), champ('f-autorisepar', 'Autorisé par')]),
        this.rangWholesale, this.rangPadCanada, this.rangDetail, this.rangSafety, this.rangPadUsa, rangCommun
      ]),
      this.sousExport
    ]);

    // 5 nov. (Maxime : « dans la fiche d'achat, choisir le vendeur (interne) lorsque le véhicule est vendu, et le F&I qui
    // s'est occupé du dossier ») : la vente du NIV vient du Livre des ventes (?venteVin=). Le vendeur (conseiller) et le F&I
    // (directeur commercial) s'inscrivent dans la vente — jamais une deuxième fois dans la fiche. Caché sans NIV ou sans
    // accès au Livre des ventes.
    this.elVente = h('div.achat-vente');
    this.elVenteEtat = h('span');
    this.carteVente = carte(h('div.carte-entete-ligne', [h('h2', 'Vente au client — vendeur et F&I'), this.elVenteEtat]), [this.elVente]);
    this.carteVente.classList.add('cache');

    // 26 oct. : le release — payé, release reçu, où cueillir. Avant de demander le transport à Central Fleet
    // (release.js, Release.gs) : ces champs partent avec la demande (lieu de cueillette, no de release, contact, heures).
    this.elReleaseEtat = h('span.noprint');
    this.elReleaseSug = h('div.noprint.rel-sug');
    this.elReleaseOutils = h('div.noprint.rel-doc');
    var release = carte(h('div.carte-entete-ligne', [h('h2', 'Release et cueillette'), this.elReleaseEtat]), [
      this.elReleaseSug,
      h('div.achat-pile', [
        h('div.grille.c4', [date('f-releasepaye', 'Payé le'), date('f-releaserecu', 'Release reçu le'), champ('f-releaseno', 'No de release / gate pass', { mono: true }), champ('f-releaselieu', 'Lieu de cueillette (encan, concession)')]),
        h('div.grille.c4', [champ('f-releaseadresse', 'Adresse de cueillette'), champ('f-releaseville', 'Ville'), champ('f-releaseprov', 'Province ou État', { placeholder: 'QC' }), champ('f-releasecp', 'Code postal')]),
        h('div.grille.c4', [champ('f-releaseheures', 'Heures de cueillette'), champ('f-releasecontact', 'Contact sur place'), champ('f-releasetel', 'Téléphone sur place'), champ('f-releasenote', 'Instructions (envoyées à Central Fleet)')])
      ]),
      h('input#f-releasepdf', { type: 'hidden' }), h('input#f-releasepdfnom', { type: 'hidden' }), h('input#f-releasesource', { type: 'hidden' }),
      h('div.rel-bas', [this.elReleaseOutils, caseA('f-releaseinutile', 'Déjà chez nous : pas de release ni de transport')])
    ]);

    // Livraison
    // 23 oct. : le transport par Central Fleet (transport.js) — la demande part d'ici, le prix et les dates reviennent ici.
    this.elTransport = h('div.noprint.achat-transport', { style: { marginTop: '12px' } });
    var livraison = carte('Livraison', [
      h('div.grille.c4', [date('f-appele', 'Appelé — date'), champ('f-livraisona', 'Livraison à'), date('f-datearrivee', 'Date d\'arrivée'), date('f-demandepaiementdate', 'Demande de paiement — date')]),
      this.elTransport
    ]);

    this.elFiche = h('div.achat-fiche', [identification, provenance, couts, carteOpenlane, statut, vente, this.carteVente, release, livraison]);
    var note = h('p.doux.petit.noprint.achat-note', 'Le coûtant total additionne tous les champs de coûts et les PAD cochés. Le prix de vente retenu dépend de la destination : prix de vente estimé (É.-U.), wholesale (Canada) ou prix détail (Detail).');

    this.elPage = h('div.page.etroite.achat-page', [entete, lookup, this.elEval, this.elVerrou, resume, this.elFiche, note]);
    this.conteneur.appendChild(this.elPage);

    // Liaisons : tout changement recalcule ; la destination bascule les blocs.
    this.elFiche.addEventListener('input', function (e) { self.recalculer(); if (e.target && (e.target.id === 'f-eblock' || e.target.id === 'f-dommages')) self.rendreEblock(); if (e.target && e.target.id === 'f-fournisseur') self.majCarteEblock(); });
    this.elFiche.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'f-destination') { self.destinationTouchee = self.vinCourant || valeur('f-niv').trim(); self.basculerExport(); } else self.recalculer();
      if (e.target && /^f-release|^c-vehiculepaye$/.test(e.target.id)) {
        if (e.target.id === 'f-releasepaye' && e.target.value && el('c-vehiculepaye')) el('c-vehiculepaye').checked = true;
        if (e.target.id === 'f-releaseprov') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
        self.rendreReleaseEtat();
      }
    });
    var niv = el('f-niv');
    niv.addEventListener('blur', function () {
      var vin = niv.value.trim();
      if (vin.length >= 6) {
        self.elLookup.value = vin;
        if (vin !== self.vinCourant) { self.vinCourant = vin; self.contexte = null; self.contexteVerifie = false; self.decode = null; self.rendreContexte(); self.rendreVente(vin); }
        if (vin !== self.vinVerifie) self.verifierVerrouillage(vin, false);
      }
      if (vin.length >= 11 && !(self.decode && self.decode.vin === vin)) self.decoderVin(vin);
      // NIV complet tapé à la main : y a-t-il une évaluation ? On le dit.
      if (vin.length === 17 && vin.toUpperCase() !== self.evalVerifiee) self.verifierEvaluation(vin, false);
    });
  };

  /* --------------------- Lien avec l'évaluation ------------------------- */
  // Correspondance évaluation → fiche (seulement les cases vides sont remplies).
  var EVAL_VERS_FICHE = [
    ['marque', 'f-marque'], ['modele', 'f-modele'], ['annee', 'f-annee'], ['km', 'f-km'],
    ['prixAchat', 'f-prixachat'],      // prix d'achat (enchère / vendeur)
    ['frais', 'f-fraisautres'],        // frais estimés à l'évaluation → « Frais autres » (à ventiler au besoin)
    ['recon', 'f-service'],            // reconditionnement estimé → « Service / Pré-safety »
    ['prixVente', 'f-prixdetail'],     // prix de vente visé → prix détail
    ['prixVente', 'f-coutestime'],     // … et « Prix de détail » du bloc vente
    ['mmr', 'f-mmrinitial'],           // 8 oct. — boîte Canada / É.-U. : MMR ($ US)
    ['tauxUs', 'f-taux'],              // taux USD→CAD déjà réduit de l'écart (ex. 1,3241)
    ['depenseUs', 'f-defense']         // ajustement retiré après conversion (6 000 $)
  ];
  function resumeEvaluation(d) {
    d = d || {};
    var veh = [d.annee, d.marque, d.modele, d.version].filter(Boolean).join(' ');
    var bouts = [];
    if (veh) bouts.push(veh);
    if (d.km) bouts.push(AMX.fmtNombre(parseInt(String(d.km).replace(/[^0-9]/g, ''), 10) || 0) + ' km');
    if (d.prixPaye || d.prixAchat) bouts.push('payé ' + AMX.fmtArgent(parseFloat(d.prixPaye || d.prixAchat) || 0, 0));
    if (d.prixVente) bouts.push('vente visée ' + AMX.fmtArgent(parseFloat(d.prixVente) || 0, 0));
    if (d.marche && d.marche.standard) bouts.push('marché ' + AMX.fmtArgent(d.marche.standard, 0));
    return bouts.join(' · ');
  }

  // Interroge les évaluations pour ce NIV ; `importer` = remplir tout de suite (arrivée depuis l'évaluation).
  Fiche.prototype.verifierEvaluation = function (vin, importer) {
    var self = this;
    vin = String(vin || '').trim().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || (AMX.voitEvaluations && !AMX.voitEvaluations()) || (AMX.voitOnglet && !AMX.voitOnglet('inventaire', 'evaluations'))) { this.evaluation = null; this.rendreEvaluation(); return Promise.resolve(); }   /* 2 nov. : rien pour un représentant ; 3 nov. : ni pour un compte sans l'onglet Évaluation */
    this.evalVerifiee = vin;
    return AMX.get({ evalVin: vin }).then(function (d) {
      if (String(self.vinCourant || '').toUpperCase() !== vin) return;
      self.evaluation = (d && d.trouve) ? { vin: vin, donnees: d.donnees || {}, dateMaj: d.dateMaj || '' } : null;
      if (self.evaluation && importer) self.importerEvaluation(true);
      self.rendreEvaluation();
    }).catch(function () { self.evalVerifiee = ''; });
  };

  Fiche.prototype.rendreEvaluation = function () {
    var self = this, ev = this.evaluation;
    AMX.vider(this.elEval);
    if (!ev || this.verrouillee) { this.elEval.classList.add('cache'); return; }
    var d = ev.donnees || {};
    var qui = d._enregistrePar || d._par || '';
    var quand = ev.dateMaj || d._le || '';
    var manquants = EVAL_VERS_FICHE.filter(function (m) { var v = d[m[0]]; var e = el(m[1]); return v !== undefined && v !== null && String(v).trim() !== '' && e && !String(e.value || '').trim(); }).length;
    this.elEval.classList.remove('cache');
    this.elEval.appendChild(h('span', { html: I.info }));
    this.elEval.appendChild(h('div.texte', { style: { flex: '1 1 260px' } }, [
      h('b', { text: 'Une évaluation existe pour ce NIV' + (ev.importee ? ' — importée dans la fiche' : '') }),
      h('span', { text: resumeEvaluation(d) + (quand ? ' · évaluée le ' + AMX.fmtDate(quand, true) : '') + (qui ? ' par ' + String(qui).split('@')[0] : '') + (ev.importee ? '.' : (manquants ? '. ' + manquants + ' case(s) de la fiche peuvent être remplies à partir d\'elle.' : '. Toutes les cases correspondantes sont déjà remplies.')) }),
      /* 12 nov. (Maxime : « les notes sur un véhicule doivent suivre partout ») */
      (function () { var n = [(d.etatVehicule && d.etatVehicule.notes) || '', d.prixNote || ''].filter(Boolean).join(' — '); return n ? h('span', { style: { display: 'block', marginTop: '4px', fontWeight: '600' }, text: 'Notes : ' + n }) : null; })()
    ]));
    var actions = h('div.actions-ligne');
    if (!ev.importee && manquants) actions.appendChild(h('button.btn.primaire.petit', { type: 'button', html: I.ok + '<span>Importer dans la fiche</span>', onclick: function () { self.importerEvaluation(false); } }));
    actions.appendChild(h('a.btn.petit', { href: AMX.lien('outils', 'evaluation', { vin: ev.vin }), text: 'Voir l\'évaluation' }));
    this.elEval.appendChild(actions);
  };

  // Remplit les cases vides de la fiche avec l'évaluation ; propose compagnie et destination Detail.
  Fiche.prototype.importerEvaluation = function (silencieux) {
    var ev = this.evaluation; if (!ev) return;
    var d = ev.donnees || {}, n = 0, libelles = [];
    EVAL_VERS_FICHE.forEach(function (m) {
      var v = d[m[0]], e = el(m[1]);
      if (v === undefined || v === null || String(v).trim() === '' || !e || String(e.value || '').trim()) return;
      if (m[1] === 'f-annee' || m[1] === 'f-km') v = String(v).replace(/[^0-9]/g, '');
      else if (m[1] === 'f-taux') { v = String(v).replace(/[^0-9.,-]/g, '').replace(',', '.'); if (!v || isNaN(parseFloat(v))) return; v = parseFloat(v).toFixed(4); }
      else if (/^f-(prixachat|fraisautres|service|prixdetail|coutestime|mmrinitial|defense)$/.test(m[1])) { v = String(v).replace(/[^0-9.,-]/g, '').replace(',', '.'); if (!v || isNaN(parseFloat(v))) return; v = String(Math.round(parseFloat(v) * 100) / 100); }
      e.value = v; n++;
      if (m[1] === 'f-fraisautres') libelles.push('frais → « Frais autres »');
      else if (m[1] === 'f-service') libelles.push('recon → « Service / Pré-safety »');
    });
    // Concession de l'évaluation → compagnie ; une évaluation vise le détail.
    var compagnie = '';
    Object.keys(AMX.COMPAGNIE_CONCESSION || {}).forEach(function (c) { if (AMX.COMPAGNIE_CONCESSION[c] === d.concession) compagnie = c; });
    if (compagnie && !valeur('f-compagnie')) { val('f-compagnie', compagnie); n++; }
    // Verdict « plus rentable aux États-Unis » de la boîte Canada / É.-U. → registre É.-U. ; sinon une évaluation vise le détail.
    if (!valeur('f-destination')) { val('f-destination', d.us && d.us.verdict === 'us' ? 'US' : 'DETAIL'); n++; }
    if (d.mmr && !valeur('f-mmrinitialdate')) val('f-mmrinitialdate', new Date().toISOString().slice(0, 10));
    if (!valeur('f-date')) val('f-date', new Date().toISOString().slice(0, 10));
    ev.importee = true;
    this.basculerExport();
    this.recalculer();
    this.rendreEvaluation();
    if (!silencieux || n) AMX.toast(n ? 'Évaluation importée : ' + n + ' case(s) remplie(s)' + (libelles.length ? ' (' + libelles.join(', ') + ')' : '') + '. Vérifiez, complétez, puis enregistrez : le véhicule ira à l\'inventaire.' : 'Rien à importer : les cases correspondantes sont déjà remplies.', n ? 'ok' : 'attention', 8000);
  };

  /* ------------------------------ Calculs ------------------------------ */
  Fiche.prototype.recalculer = function () {
    var coutant = 0;
    CHAMPS_COUT.forEach(function (id) { coutant += num(id); });
    // PAD cochés : montants fixes (le PAD Détail compte une seule fois, Detail ou Canada).
    if (coche('c-pad499') || coche('c-pad499-canada')) coutant += 499;
    if (coche('c-pad350')) coutant += 350;
    if (coche('c-pad50')) coutant += 50;
    if (coche('c-pad212')) coutant += 212;
    this.coutant = coutant;

    // MMR et prix de vente estimé (É.-U.) — avant le profit, qui en dépend.
    var mmr = num('f-mmrinitial'), mmrLivraison = num('f-mmrlivraison');
    var ecartMmr = mmrLivraison - mmr;
    val('f-ecartmmr', signe(ecartMmr));
    val('f-ecartmmrpct', mmr !== 0 ? (ecartMmr >= 0 ? '+' : '') + (100 * ecartMmr / mmr).toFixed(1) + ' %' : '—');
    var taux = num('f-taux'), depense = num('f-defense');
    var prixFinalPayer = (mmr * taux) - depense;              // référence principale : MMR initial
    var prixVenteLivraison = (mmrLivraison * taux) - depense; // même taux, même dépense
    val('f-prixfinalpayer', fmt2(prixFinalPayer));
    val('f-prixventelivraison', fmt2(prixVenteLivraison));
    val('f-ecartventeinitial', signe(prixVenteLivraison - prixFinalPayer));

    // Prix de vente retenu et profit — selon la destination choisie.
    var dest = valeur('f-destination');
    var prixDetail = num('f-prixdetail'), prixWholesale = num('f-wsprix');
    var prixVente;
    if (dest === 'US') prixVente = prixFinalPayer;
    else if (dest === 'CAN') prixVente = prixWholesale;
    else if (dest === 'DETAIL') prixVente = prixDetail;
    else prixVente = prixDetail > 0 ? prixDetail : prixWholesale;
    var profit = prixVente - coutant;

    this.elSCoutant.textContent = fmt2(coutant);
    this.elCoutantInline.textContent = fmt2(coutant);
    this.elSPrixVente.textContent = fmt2(prixVente);
    this.elSProfit.textContent = fmt2(profit);
    this.elSProfit.className = 'v num ' + (profit >= 0 ? 'pos' : 'neg');
  };

  // Blocs visibles selon la destination ; les champs des blocs cachés sont vidés (comme avant).
  Fiche.prototype.basculerExport = function () {
    var dest = valeur('f-destination');
    var us = dest === 'US', detail = dest === 'DETAIL', canada = dest === 'CAN';
    this.elTitreVente.textContent = TITRES_VENTE[dest] || TITRE_VENTE_DEFAUT;
    this.sousExport.classList.toggle('cache', canada || detail);
    this.rangPadUsa.classList.toggle('cache', !us);
    this.rangDetail.classList.toggle('cache', !detail);
    this.rangSafety.classList.toggle('cache', !detail);
    this.rangPadCanada.classList.toggle('cache', !canada);
    this.rangWholesale.classList.toggle('cache', !canada);
    if (!us) decocher('c-pad350');
    if (!detail) { decocher('c-pad499'); decocher('c-presafety'); decocher('c-safetycpo'); val('f-presafetymontant', ''); val('f-prixdetail', ''); }
    if (!canada) { decocher('c-pad212'); decocher('c-pad499-canada'); val('f-wsacheteur', ''); val('f-wsprix', ''); val('f-wsdate', ''); }
    this.recalculer();
  };

  /* ------------------------------ Données ------------------------------ */
  // Clés = ids des champs de la fiche (+ _coutantTotal), comme l'ancienne page.
  Fiche.prototype.collecter = function () {
    var data = {};
    this.elFiche.querySelectorAll('input[id], select[id], textarea[id]').forEach(function (e) {
      if (e.type === 'radio') return;
      data[e.id] = (e.type === 'checkbox') ? e.checked : e.value;
    });
    data._coutantTotal = this.coutant || 0;
    return data;
  };

  Fiche.prototype.remplir = function (data) {
    var self = this;
    Object.keys(data || {}).forEach(function (k) {
      if (k === 'vin-lookup' || k.charAt(0) === '_') return;
      var e = el(k);
      if (!e || !self.elFiche.contains(e)) return;
      if (e.type === 'checkbox') e.checked = !!data[k];
      else e.value = (data[k] === null || data[k] === undefined) ? '' : data[k];
    });
    this.recalculer();
    this.basculerExport();
    this.rendreEblock();
  };

  // Bouton « Ouvrir » actif seulement avec un lien eBlock valide ; la liste
  // rouge des dommages se met à jour à la frappe (et s'imprime).
  Fiche.prototype.rendreEblock = function () {
    var lien = AMX.eblockValide(el('f-eblock') ? el('f-eblock').value : '');
    this.btnEblock.href = lien || '#';
    this.btnEblock.classList.toggle('desactive', !lien);
    this.btnEblock.setAttribute('aria-disabled', lien ? 'false' : 'true');
    var dommages = AMX.listeDommages(el('f-dommages') ? el('f-dommages').value : '');
    if (AMX.eblockTraduireLignes) dommages = AMX.eblockTraduireLignes(dommages);   // affichage en français même si le champ est en anglais
    AMX.vider(this.elDommagesListe);
    if (dommages.length) {
      var nDom = AMX.nbDommages(dommages);
      this.elDommagesListe.appendChild(h('li.achat-dommages-titre', { text: nDom + ' dommage' + (nDom > 1 ? 's' : '') + ' répertorié' + (nDom > 1 ? 's' : '') + ' sur eBlock' }));
      dommages.forEach(function (d) { this.elDommagesListe.appendChild(h('li', { text: d })); }, this);
    }
    this.majCarteEblock();
  };

  // Carte « Rapport d'état eBlock » montrée seulement quand le véhicule vient d'eBlock.
  Fiche.prototype.majCarteEblock = function () {
    if (!this.carteEblock) return;
    var v = function (id) { return el(id) ? String(el(id).value || '').trim() : ''; };
    var oui = this.source === 'eblock' || !!v('f-eblock') || !!v('f-dommages') || /eblock/i.test(v('f-fournisseur')) ||
      (this.elFicheEblock && this.elFicheEblock.childNodes.length > 0);
    this.carteEblock.classList.toggle('cache', !oui);
  };

  Fiche.prototype.viderFormulaire = function () {
    this.elFiche.querySelectorAll('input, select, textarea').forEach(function (e) {
      var type = (e.getAttribute('type') || '').toLowerCase();
      if (type === 'checkbox' || type === 'radio') e.checked = false; else e.value = '';
    });
    this.rendreEblock();
  };

  /* ---------------------------- Chargement ----------------------------- */
  // Valeurs reçues par l'adresse (signet eBlock) : posées une fois la fiche
  // chargée, sans écraser ce qui est déjà rempli.
  Fiche.prototype.appliquerPrerempli = function () {
    var self = this;
    var p = this.prerempli; if (!p) return;
    this.prerempli = null;
    var n = 0, morceaux = [];
    function poser(id, valeur) { var e = el(id); if (valeur && e && !String(e.value || '').trim()) { e.value = valeur; n++; return true; } return false; }
    // Le signet eBlock envoie les pièces en anglais (« Hood ») : on les pose en français.
    var dommagesFr = p.dommages && AMX.eblockTraduireLignes ? AMX.eblockTraduireLignes(AMX.listeDommages(p.dommages)).join('\n') : p.dommages;
    if (poser('f-dommages', dommagesFr)) morceaux.push(AMX.nbDommages(AMX.listeDommages(dommagesFr)) + ' dommage(s) répertorié(s)');
    if (p.eblock && AMX.eblockValide(p.eblock)) poser('f-eblock', p.eblock);
    poser('f-marque', p.marque); poser('f-modele', p.modele); poser('f-annee', p.annee); poser('f-couleur', AMX.eblockTraduireCouleur ? AMX.eblockTraduireCouleur(p.couleur) : p.couleur); poser('f-km', p.km);
    // Boîte « Canada ou États-Unis ? » de l'évaluation (8 oct.) : MMR, taux ajusté et dépense → section Export ; verdict É.-U. → destination.
    if (poser('f-mmrinitial', p.mmr)) { poser('f-mmrinitialdate', new Date().toISOString().slice(0, 10)); morceaux.push('MMR ' + p.mmr + ' $ US'); }
    poser('f-taux', p.tauxUs); poser('f-defense', p.depenseUs);
    if (p.destination && /^(US|CAN|DETAIL)$/.test(p.destination) && el('f-destination') && !valeur('f-destination')) { val('f-destination', p.destination); this.basculerExport(); }
    this.rendreEblock();
    this.recalculer();
    // Le lien CARFAX qu'eBlock fournit (rapport public) s'attache au véhicule
    // tout de suite, comme s'il venait de l'import CARFAX.
    var carfax = AMX.carfax ? AMX.carfax.valide(p.carfax) : '';
    var vin = this.vinCourant || (el('f-niv') ? el('f-niv').value.trim().toUpperCase() : '');
    if (carfax && /^[A-HJ-NPR-Z0-9]{11,17}$/.test(vin)) {
      if (AMX.carfax.lien(vin) === carfax) morceaux.push('rapport CARFAX déjà en place');
      else AMX.carfax.enregistrer([{ vin: vin, lien: carfax }]).then(function () {
        AMX.toast('Rapport CARFAX d\'eBlock attaché au véhicule.', 'ok', 5000);
        self.rendreContexte();
      }).catch(function (e) { AMX.toast('Lien CARFAX non enregistré — ' + AMX.erreurTexte(e), 'erreur'); });
    }
    if (n) AMX.toast('Reçu d\'eBlock : ' + (morceaux.length ? morceaux.join(', ') + (n > morceaux.length ? ' et ' + (n - morceaux.length) + ' champ(s) rempli(s)' : '') : n + ' champ(s) rempli(s)') + '. Collez le lien « Partager » d\'eBlock, puis enregistrez.', 'ok', 8000);
    if (el('f-eblock') && !el('f-eblock').value.trim()) el('f-eblock').focus();
  };

  Fiche.prototype.chargerDepuisChamp = function () {
    var vin = this.elLookup.value.trim();
    if (!vin) { AMX.toast('Entrez un NIV d\'abord.', 'attention'); this.elLookup.focus(); return; }
    this.charger(vin);
  };

  /* 23 oct. : bloc « Transport (Central Fleet) ». La demande et ses suites remplissent les cases VIDES de la fiche ouverte
     (transporteur, appelé le, frais de transport, date d'arrivée) — le serveur fait pareil dans la fiche enregistrée, et ainsi
     « Enregistrer » ne les efface pas. */
  Fiche.prototype.rendreTransport = function (vin) {
    var self = this;
    if (!AMX.transport || !this.elTransport) return;
    AMX.vider(this.elTransport);
    var zone = h('div');
    this.elTransport.appendChild(h('div.section-titre', { style: { marginBottom: '6px' } }, 'Transport (Central Fleet)'));
    this.elTransport.appendChild(zone);
    var poser = function (id, x) { if (x === '' || x === null || x === undefined) return false; var e = el(id); if (!e || String(e.value || '').trim()) return false; e.value = x; return true; };
    var remplir = function (t) {
      if (!t || t.test) return;
      var change = poser('f-transporteur', 'Central Fleet');
      change = poser('f-appele', String(t.demandeLe || '').slice(0, 10)) || change;
      var prix = t.montant !== '' && t.montant !== undefined ? t.montant : t.prix;
      change = poser('f-fraistransport', prix === '' || prix === undefined ? '' : String(prix)) || change;
      change = poser('f-datearrivee', String(t.livraison || '').slice(0, 10)) || change;
      if (change) self.recalculer();
    };
    // Ce que la fiche contient AU MOMENT du clic (le décodeur remplit marque, modèle et année après l'ouverture).
    var prefill = function () {
      var rel = { no: valeur('f-releaseno'), lieu: valeur('f-releaselieu'), heures: valeur('f-releaseheures'), contact: valeur('f-releasecontact'), telephone: valeur('f-releasetel'), note: valeur('f-releasenote') };
      var paye = valeur('f-releasepaye') || (el('c-vehiculepaye') && el('c-vehiculepaye').checked ? 'oui' : '');
      return { compagnie: String(valeur('f-compagnie') || '').toUpperCase(), stock: valeur('f-stock'), annee: valeur('f-annee'), marque: valeur('f-marque'), modele: valeur('f-modele'),
        carrosserie: self.decode && self.decode.carrosserie,
        // 26 oct. : le release donne le lieu de cueillette et les consignes (no de release, heures, contact).
        depart: { adresse: valeur('f-releaseadresse'), ville: valeur('f-releaseville') || valeur('f-villeprovenance'), province: valeur('f-releaseprov'), codePostal: valeur('f-releasecp') },
        // 2 nov. : le document déposé (champ caché f-releasepdf) part avec la demande — case « Joindre le release ».
        consignes: AMX.release ? AMX.release.consignes(rel) : null, release: { recu: valeur('f-releaserecu'), paye: paye, no: rel.no, doc: !!valeur('f-releasepdf') } };
    };
    AMX.transport.bloc(vin, zone, Object.assign(prefill(), { prefill: prefill, onDemande: remplir, onInfos: remplir }));
  };
  /* 26 oct. : bloc « Release et cueillette ». Le document (PDF ou photo) part tout de suite au serveur (Drive, privé) ;
     les champs s'enregistrent avec la fiche. Manheim, eBlock et les Opportunités d'achat proposent le lieu ; un PDF de
     release est lu dans le navigateur pour proposer le no, l'adresse et le téléphone. Rien n'écrase une case remplie. */
  Fiche.prototype.rendreReleaseEtat = function () {
    if (!this.elReleaseEtat) return;
    AMX.vider(this.elReleaseEtat);
    var inutile = el('f-releaseinutile') && el('f-releaseinutile').checked, recu = valeur('f-releaserecu'), paye = valeur('f-releasepaye') || (el('c-vehiculepaye') && el('c-vehiculepaye').checked);
    var etat = inutile ? ['Déjà chez nous', 'gris'] : recu ? ['Release reçu — prêt à transporter', 'vert'] : paye ? ['Payé — release attendu', 'ambre'] : ['À payer', 'gris'];
    this.elReleaseEtat.appendChild(h('span.badge.' + etat[1], { text: etat[0] }));
  };
  Fiche.prototype.rendreRelease = function (vin) {
    var self = this;
    if (!this.elReleaseOutils) return;
    vin = String(vin || '').trim().toUpperCase();
    this.rendreReleaseEtat();
    AMX.vider(this.elReleaseOutils); AMX.vider(this.elReleaseSug);
    if (!AMX.release || vin.length !== 17) return;
    var poser = function (id, x) { var e = el(id); if (!x || !e || String(e.value || '').trim()) return false; e.value = x; return true; };
    var remplir = function (s, quoi) {
      var n = 0;
      [['lieu', 'f-releaselieu'], ['adresse', 'f-releaseadresse'], ['ville', 'f-releaseville'], ['province', 'f-releaseprov'], ['codePostal', 'f-releasecp'], ['telephone', 'f-releasetel'], ['contact', 'f-releasecontact'], ['no', 'f-releaseno']]
        .forEach(function (c) { if (poser(c[1], s[c[0]])) n++; });
      if (s.source) poser('f-releasesource', s.source);
      if (n) AMX.toast(n + ' champ' + (n > 1 ? 's' : '') + ' du release rempli' + (n > 1 ? 's' : '') + ' depuis ' + quoi + ' — vérifiez, puis enregistrez la fiche.', 'ok', 7000);
      if (s.vin && s.vin !== vin) AMX.toast('Attention : le document mentionne le NIV ' + s.vin + ', pas ' + vin + '.', 'attention', 10000);
      self.rendreReleaseEtat();
    };
    var inp = h('input', { type: 'file', accept: 'application/pdf,image/*', style: { display: 'none' } });
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
      if (self.verrouillee) { AMX.toast('Dossier comptabilisé : déverrouillez la fiche d\'abord.', 'attention'); return; }
      AMX.toast('Envoi du release…', 'info');
      AMX.release.lireDocument(f).then(function (lu) { remplir(lu, 'le document'); });
      AMX.release.deposer(vin, f).then(function (d) {
        val('f-releasepdf', d.pdfId || ''); val('f-releasepdfnom', d.pdfNom || f.name);
        poser('f-releaserecu', d.release && d.release.recu); poser('f-releasesource', 'pdf');
        AMX.toast((d.message || 'Release déposé') + ' Enregistrez la fiche pour garder les autres champs.', d.centralFleet && !d.centralFleet.ok ? 'attention' : 'ok', d.centralFleet ? 12000 : 8000);
        self.rendreRelease(vin);
        if (d.centralFleet && AMX.transport) { AMX.transport.vider(); self.rendreTransport(vin); }
      }, function (e) { AMX.toast('Release : ' + AMX.erreurTexte(e), 'erreur', 9000); });
    });
    this.elReleaseOutils.appendChild(inp);
    if (valeur('f-releasepdf')) this.elReleaseOutils.appendChild(h('button.btn.petit', { type: 'button', html: AMX.icones.externe + '<span>Voir le release' + (valeur('f-releasepdfnom') ? ' (' + AMX.esc(valeur('f-releasepdfnom')) + ')' : '') + '</span>', onclick: function () { AMX.release.ouvrirDoc(vin); } }));
    if (AMX.perm('ficheAchat') || AMX.perm('changerStatut')) this.elReleaseOutils.appendChild(h('button.btn.petit', { type: 'button', html: AMX.icones.plus + '<span>' + (valeur('f-releasepdf') ? 'Remplacer le document' : 'Déposer le release (PDF ou photo)') + '</span>', onclick: function () { inp.click(); } }));
    // Où est le véhicule, selon Manheim, eBlock, les Opportunités d'achat ou la fiche.
    AMX.release.vin(vin).then(function (d) {
      if (vin !== String(self.vinCourant || '').toUpperCase()) return;
      AMX.vider(self.elReleaseSug);
      // 2 nov. : le document chez Central Fleet — état du dernier envoi et bouton (Central Fleet le garde s'il n'y a pas encore de demande).
      var cf = d.release && d.release.cf;
      if (d.release && d.release.pdf && d.peutEcrire && AMX.transport && AMX.transport.envoyerRelease) {
        var envoye = cf && cf.le && !cf.erreur && !cf.ancien;
        self.elReleaseOutils.appendChild(h('button.btn.petit', { type: 'button', text: envoye ? 'Renvoyer à Central Fleet' : 'Envoyer à Central Fleet', title: 'Le document et le no de release partent à Central Fleet ; sans demande de transport, il le garde et le joint dès que la demande arrive.',
          onclick: function (ev) { var b = ev.currentTarget; b.classList.add('occupe'); AMX.transport.envoyerRelease(vin, String(valeur('f-compagnie') || d.compagnie || '').toUpperCase()).then(function (x) { b.classList.remove('occupe'); if (x && x.ok) { self.rendreRelease(vin); self.rendreTransport(vin); } }); } }));
      }
      if (cf) self.elReleaseOutils.appendChild(h('span.doux.petit', { style: cf.erreur || cf.ancien ? { color: 'var(--ambre)' } : null,
        text: cf.erreur ? 'Central Fleet : pas envoyé — ' + cf.erreur : 'Central Fleet : envoyé le ' + AMX.fmtDateCourte(String(cf.le).slice(0, 10)) + (cf.no ? ' (no ' + cf.no + ')' : '') + (cf.attente ? ', gardé jusqu\'à la demande' : '') + (cf.ancien ? ' — un autre document a été déposé depuis' : '') }));
      var sug = (d.suggestions || []).filter(function (s) { return s.source !== 'fiche'; });
      if (!sug.length) return;
      self.elReleaseSug.appendChild(h('span.doux.petit', { text: 'Où est le véhicule, selon :' }));
      sug.forEach(function (s) {
        var t = [s.lieu, [s.ville, s.province].filter(Boolean).join(', '), s.codePostal].filter(Boolean).join(' · ') + (s.paiement ? ' · paiement : ' + s.paiement : '');
        self.elReleaseSug.appendChild(h('button.btn.petit.fantome', { type: 'button', title: 'Remplir les cases vides du release', onclick: function () { remplir(s, s.libelle); } }, [h('b', { text: s.libelle + ' : ' }), h('span', { text: t })]));
      });
    }).catch(function () {});
  };
  /* 5 nov. : bloc « Vente au client — vendeur et F&I ». La vente du NIV est lue dans le Livre des ventes ; le vendeur
     (conseiller) et le F&I (directeur commercial) se choisissent dans la fenêtre de la vente (Vente › Livre des ventes),
     préremplie d'ici. Une vente sans NIV au livre (Hawkesbury : 8 derniers caractères) est retrouvée par le # stock de la
     même concession. */
  var ETATS_VENTE = { declaree: ['Attente F&I', 'ambre'], completee: ['Au livre', 'vert'], comptabilisee: ['Comptabilisée', 'vert'], annulee: ['Annulée', 'gris'] };
  var TYPES_VENTE = { neuf: 'Neuf', usage: 'Occasion', wholesale: 'Wholesale' };
  Fiche.prototype.rendreVente = function (vin, silencieux) {
    var self = this;
    if (!this.elVente) return Promise.resolve();
    vin = String(vin === undefined ? (this.vinCourant || '') : vin).trim().toUpperCase();
    var stock = String(valeur('f-stock') || '').trim().toUpperCase();
    var voit = AMX.ventes && (!AMX.voitOnglet || AMX.voitOnglet('vente', 'ventes'));
    var gen = this.venteGen = (this.venteGen || 0) + 1;
    if (!voit || (vin.length !== 17 && !stock)) { this.carteVente.classList.add('cache'); AMX.vider(this.elVente); AMX.vider(this.elVenteEtat); return Promise.resolve(); }
    this.carteVente.classList.remove('cache');
    if (!silencieux) { AMX.vider(this.elVente); AMX.vider(this.elVenteEtat); this.elVente.appendChild(h('p.achat-vente-vide', 'Lecture du Livre des ventes…')); }
    var params = { venteVin: vin.length === 17 ? vin : stock };
    if (stock) params.stock = stock;
    return AMX.get(params, { essais: 1, discret: true, secours: false }).then(function (d) {
      if (gen !== self.venteGen) return;
      if (!d || d.refuse) { self.carteVente.classList.add('cache'); return; }   // pas d'accès au Livre des ventes
      if (!Array.isArray(d.ventes)) throw new Error('le script n\'est pas à jour');
      self.dessinerVente(d.ventes, vin, stock);
    }).catch(function (e) {
      if (gen !== self.venteGen || silencieux) return;
      AMX.vider(self.elVente); AMX.vider(self.elVenteEtat);
      self.elVente.appendChild(h('p.achat-vente-vide', 'Livre des ventes injoignable : ' + AMX.erreurTexte(e)));
    });
  };
  Fiche.prototype.dessinerVente = function (ventes, vin, stock) {
    var self = this, cie = String(valeur('f-compagnie') || '').toUpperCase();
    var liste = (ventes || []).filter(function (v) {
      var vv = String(v.vin || '').toUpperCase();
      if (vin.length === 17 && vv === vin) return true;
      if (!stock || String(v.stock || '').toUpperCase() !== stock) return false;
      if (cie && v.compagnie && v.compagnie !== cie) return false;
      return !vv || vin.length !== 17 || vin.slice(-vv.length) === vv;   // un NIV différent au livre = un autre véhicule
    });
    liste.sort(function (a, b) { return (a.statut === 'annulee' ? 1 : 0) - (b.statut === 'annulee' ? 1 : 0); });   // le serveur les donne déjà de la plus récente à la plus vieille
    AMX.vider(this.elVente); AMX.vider(this.elVenteEtat);
    var vivante = liste.filter(function (v) { return v.statut !== 'annulee'; })[0];
    this.elVenteEtat.appendChild(h('span.badge.' + (vivante ? 'vert' : 'gris'), { text: vivante ? 'Vendu' : 'Pas encore vendu' }));
    liste.slice(0, 3).forEach(function (v) { self.elVente.appendChild(self.ligneVente(v)); });
    if (!vivante) {
      this.elVente.appendChild(h('p.achat-vente-vide', { style: liste.length ? { marginTop: '12px' } : null }, liste.length ? 'La vente inscrite a été annulée.' : 'Aucune vente au Livre des ventes pour ce véhicule. Quand il est vendu, déclarez la vente : le vendeur et le F&I s\'y choisissent et la ligne s\'écrit dans le livre.'));
      if (AMX.ventes.peutDeclarer()) this.elVente.appendChild(h('div.achat-vente-actions.noprint', [h('button.btn.primaire#achat-vente-declarer', { type: 'button', html: (I.vente || '') + '<span>Déclarer la vente</span>', onclick: function () { self.declarerVente(vin, stock); } })]));
    }
  };
  Fiche.prototype.ligneVente = function (v) {
    var self = this, annulee = v.statut === 'annulee', wholesale = v.type === 'wholesale';
    var etat = v.livre === 'erreur' && !annulee ? ['Pas au livre', 'rouge'] : (ETATS_VENTE[v.statut] || [v.statut || '', 'gris']);
    var dates = [];
    if (v.dateVente) dates.push('vendue le ' + AMX.fmtDateCourte(v.dateVente));
    dates.push(v.dateLivraison ? 'livrée le ' + AMX.fmtDateCourte(v.dateLivraison) : 'pas encore livrée');
    var qui = function (libelle, nom, manque) { return h('div', [h('div.l', libelle), h('div.v' + (nom ? '' : '.manque'), { text: nom || manque })]); };
    var client = v.client || v.venduA || '';
    var tete = h('div.achat-vente-tete', [
      h('b', { text: v.id || '' }), h('span', { text: TYPES_VENTE[v.type] || v.type || '' }), h('span', { text: dates.join(' · ') }),
      client ? h('span', { text: (wholesale ? 'vendu à ' : 'client : ') + client }) : null,
      h('span.badge.' + etat[1], { text: etat[0] })
    ]);
    var blocQui = h('div.achat-vente-qui', wholesale
      ? [qui('Vendeur (conseiller)', v.conseiller, 'pas inscrit'), qui('Acheteur interne', v.acheteur, 'pas inscrit')]
      : [qui('Vendeur (conseiller)', v.conseiller, 'à choisir'), qui('F&I (directeur commercial)', v.directeur, 'à choisir')]);
    var boutons = [];
    if (!annulee && (AMX.ventes.peutDeclarer() || AMX.ventes.peutCompleter())) {
      var manque = !v.conseiller || (!wholesale && !v.directeur);
      boutons.push(h('button.btn' + (manque ? '.primaire' : ''), { type: 'button', text: manque ? 'Choisir le vendeur et le F&I' : 'Modifier le vendeur ou le F&I', title: 'Ouvre la vente du Livre des ventes : le vendeur (conseiller) et le F&I s\'y choisissent parmi les comptes de la concession', onclick: function () { AMX.ventes.modifier(v, { apres: function () { self.rendreVente(self.vinCourant); } }); } }));
    }
    boutons.push(h('button.btn.fantome', { type: 'button', text: 'Ouvrir la vente', onclick: function () { AMX.ventes.ouvrir(v); } }));
    return h('div.achat-vente-ligne' + (annulee ? '.annulee' : ''), [tete, blocQui, h('div.achat-vente-actions.noprint', boutons)]);
  };
  // « Déclarer la vente » préremplie avec ce que la fiche contient au moment du clic.
  Fiche.prototype.declarerVente = function (vin, stock) {
    var self = this, dest = String(valeur('f-destination') || '').toUpperCase();
    AMX.ventes.declarer({
      compagnie: String(valeur('f-compagnie') || '').toUpperCase(), type: dest === 'US' || dest === 'CAN' ? 'wholesale' : 'usage',
      vin: vin.length === 17 ? vin : '', stock: valeur('f-stock') || stock || '', annee: valeur('f-annee'), marque: valeur('f-marque'), modele: valeur('f-modele'),
      coutant: this.coutant ? String(Math.round(this.coutant * 100) / 100) : '', acheteur: valeur('f-acheteur'), source: 'Fiche d\'achat', resterIci: true,   /* 9 nov. : l'acheteur suit jusqu'au livre */
      apres: function () { self.rendreVente(self.vinCourant); }
    });
  };

  Fiche.prototype.charger = function (vin) {
    var self = this;
    vin = String(vin || '').trim();
    if (!vin) return Promise.resolve();
    var gen = ++this.generation;
    this.vinCharge = vin;
    this.btnCharger.classList.add('occupe');
    this.etat('Recherche de la fiche…');
    this.verrouiller(false);
    /* 15 déc. (vitesse, S6647ADBEE2) : la dernière copie de cette fiche gardée sur l'appareil s'affiche tout de suite
       (« Copie du … — mise à jour… ») ; le serveur la remplace dès qu'il répond. Ce qui est tapé entre les deux est gardé
       si le serveur a autre chose (un avis propose de recharger). */
    var copieCle = 'ficheVin_' + vin.toUpperCase(), serveurArrive = false, copieMontree = null, touche = false, racine = this.elPage;
    var surSaisie = function (e) { if (copieMontree && e && e.isTrusted) touche = true; };
    if (racine) racine.addEventListener('input', surSaisie, true);
    if (AMX.cacheLocal && AMX.cacheLocal.lireGz) AMX.cacheLocal.lireGz(copieCle, 14 * 86400000).then(function (c) {
      if (!c || serveurArrive || gen !== self.generation || !c.donnees || !c.donnees.trouve) return;
      copieMontree = JSON.stringify(c.donnees.donnees || {});
      self.viderFormulaire(); self.remplir(c.donnees.donnees || {});
      self.etat('Copie du ' + AMX.fmtDate(new Date(c.quand).toISOString(), true) + ' — mise à jour…');
    }).catch(function () {});
    return AMX.get('ficheVin=' + encodeURIComponent(vin)).then(function (d) {
      serveurArrive = true;
      if (racine) racine.removeEventListener('input', surSaisie, true);
      if (gen !== self.generation) return;
      if (d && d.refuse) throw new Error(d.erreur || d.message || 'Accès refusé');
      if (d && d.trouve && AMX.cacheLocal && AMX.cacheLocal.ecrireGz) AMX.cacheLocal.ecrireGz(copieCle, d);
      var changement = self.vinCourant && self.vinCourant !== vin;
      var garderSaisie = !!(d && d.trouve && copieMontree !== null && touche);
      if (garderSaisie && JSON.stringify(d.donnees || {}) !== copieMontree) AMX.toast('Cette fiche a changé sur le serveur pendant que vous tapiez : ce que vous avez tapé est gardé.', 'attention', 15000, { texte: 'Recharger', action: function () { self.charger(vin); } });
      if (!(d && d.trouve) && copieMontree !== null) self.viderFormulaire();
      if (d && d.trouve) {
        if (!garderSaisie) { self.viderFormulaire(); self.remplir(d.donnees || {}); }
        self.nouvelle = false;
        self.etat('Fiche existante chargée — NIV se terminant par ' + fin6(vin) + (d.dateMaj ? ', mise à jour le ' + AMX.fmtDate(d.dateMaj, true) : '') + '.');
      } else {
        // Nouvelle fiche : on repart d'un formulaire vide seulement si on change de véhicule.
        if (changement) self.viderFormulaire();
        self.nouvelle = true;
        self.etat('Aucune fiche existante pour ce NIV — nouvelle fiche prête à remplir.');
      }
      val('f-niv', vin);
      self.vinCourant = vin; self.contexte = null; self.contexteVerifie = false; self.decode = null;
      self.evaluation = null; self.evalVerifiee = ''; self.rendreEvaluation();
      self.rendreContexte();
      self.appliquerPrerempli();
      if (typeof AMX.eblockFiche === 'function') AMX.eblockFiche(vin, self.elFicheEblock);
      self.rendreTransport(vin);
      self.rendreRelease(vin);
      self.rendreVente(vin);
      if (typeof AMX.openlaneBloc === 'function') { AMX.vider(self.elOpenlane); var zoneOl = h('div'); self.elOpenlane.appendChild(zoneOl); AMX.openlaneBloc(vin, zoneOl, { km: AMX.kmValide(valeur('f-km')) || undefined, source: 'achat', compagnie: String(valeur('f-compagnie') || '').toUpperCase(), previsionComplete: true }).catch(function () {}); }
      history.replaceState(null, '', AMX.lien('achat', '', { vin: vin }));
      var taches = [self.verifierVerrouillage(vin, true)];
      if (vin.length >= 11) taches.push(self.decoderVin(vin));
      // Évaluation existante ? Arrivée depuis l'évaluation sur une nouvelle fiche : import direct.
      var depuisEval = self.source === 'evaluation'; self.source = '';
      taches.push(self.verifierEvaluation(vin, depuisEval && self.nouvelle));
      return Promise.all(taches);
    }).catch(function (e) {
      if (gen !== self.generation) return;
      self.etat('Impossible de joindre le registre : ' + AMX.erreurTexte(e));
      AMX.toast('Impossible de charger la fiche — ' + AMX.erreurTexte(e), 'erreur');
    }).then(function () { if (gen === self.generation) self.btnCharger.classList.remove('occupe'); });
  };

  // NHTSA : marque / modèle / année, remplis seulement s'ils sont vides.
  Fiche.prototype.decoderVin = function (vin) {
    var self = this;
    var corps = new URLSearchParams(); corps.append('format', 'json'); corps.append('data', vin);
    return fetch(URL_NHTSA, { method: 'POST', body: corps })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var r = (d && d.Results || [])[0];
        if (!r || self.vinCourant !== vin) return;
        self.decode = { vin: vin, make: r.Make || '', model: r.Model || '', year: r.ModelYear || '' };
        if (r.Make && !valeur('f-marque')) val('f-marque', r.Make);
        if (r.Model && !valeur('f-modele')) val('f-modele', r.Model);
        if (r.ModelYear && !valeur('f-annee')) val('f-annee', r.ModelYear);
        self.rendreContexte();
      })
      .catch(function () { /* décodage silencieux : les champs restent modifiables à la main */ });
  };

  // Statut au registre : verrouille si « comptabilisé », et fournit le contexte véhicule.
  Fiche.prototype.verifierVerrouillage = function (vin, prefill) {
    var self = this;
    if (vin.length < 6) return Promise.resolve();
    this.vinVerifie = vin;
    return AMX.get({ checkStatutVin: vin }).then(function (r) {
      if (self.vinCourant !== vin) return;
      self.contexteVerifie = true;
      if (r && r.statut) {
        self.contexte = { vin: vin, statut: r.statut, modele: r.modele || '', compagnie: r.compagnie || '', stock: r.stock || '', _feuille: r.feuille || r.source || '' };
        if (prefill && self.nouvelle) self.preremplirDepuisRegistre(self.contexte);
      } else {
        self.contexte = null;
      }
      self.verrouiller(!!(r && r.statut === 'comptabilise'));
      self.rendreContexte();
    }).catch(function () { self.vinVerifie = ''; /* silencieux, comme avant */ });
  };

  // Nouvelle fiche d'un véhicule déjà au registre : compagnie, destination et stock proposés.
  Fiche.prototype.preremplirDepuisRegistre = function (v) {
    var change = false;
    if (v.compagnie && !valeur('f-compagnie') && AMX.COMPAGNIES[v.compagnie]) { val('f-compagnie', v.compagnie); change = true; }
    if (v._feuille && !valeur('f-destination') && AMX.FEUILLES.indexOf(v._feuille) >= 0) { val('f-destination', v._feuille); change = true; }
    if (v.stock && !valeur('f-stock')) { val('f-stock', v.stock); change = true; }
    if (change) this.basculerExport();
  };

  Fiche.prototype.rendreContexte = function () {
    var vin = this.vinCourant;
    AMX.vider(this.elContexte);
    if (!vin) { this.elContexte.classList.add('cache'); return; }
    var v = AMX.inventaire.parVin(vin) || this.contexte;
    var d = (this.decode && this.decode.vin === vin) ? this.decode : null;
    var morceaux = [];
    if (d && (d.make || d.model || d.year)) morceaux.push(h('span.puce', { title: 'Décodage NHTSA', text: [d.year, d.make, d.model].filter(Boolean).join(' ') }));
    // 5 nov. : pastille CARFAX (accident déclaré ou non, rien de commandé).
    if (AMX.cfxPastilles) { var pcx = AMX.cfxPastilles.puce(vin, { grande: true }); if (pcx) morceaux.push(pcx); }
    if (v) {
      morceaux.push(AMX.badgeStatut(v.statut, v._feuille));
      if (v.modele) morceaux.push(h('span.modele', { text: v.modele }));
      if (v._feuille) morceaux.push(h('span.puce', { text: 'Registre ' + AMX.inventaire.nomFeuille(v._feuille) }));
      if (v.stock) morceaux.push(h('span.puce.mono', { text: v.stock }));
      if (v.compagnie) morceaux.push(h('span.puce', { text: v.compagnie }));
      if (v._feuille) morceaux.push(h('a.petit', { href: AMX.lien('inventaire', String(v._feuille).toLowerCase(), { vin: vin }), text: 'Voir dans l\'inventaire' }));
    } else if (this.contexteVerifie) {
      morceaux.push(h('span.puce.attention', { text: 'Absent des registres' }));
      morceaux.push(h('span.doux.petit', { text: 'Il sera ajouté à la destination choisie lors de l\'enregistrement.' }));
    }
    // Rapport CARFAX attaché au véhicule : puce + le bouton « Carfax » des coûts
    // ouvre ce rapport plutôt que la page d'accueil de CARFAX.
    var lienCfx = AMX.carfax ? AMX.carfax.lien(vin) : '';
    var btnCfx = el('carfax-btn');
    if (btnCfx) { btnCfx.href = lienCfx || 'https://vhr.carfax.ca/fr/'; btnCfx.title = lienCfx ? 'Ouvrir le rapport CARFAX de ce véhicule' : 'Ouvrir Carfax'; }
    if (lienCfx) morceaux.push(h('a.puce.info.lien-puce', { href: lienCfx, target: '_blank', rel: 'noopener', text: 'CARFAX', title: 'Voir le rapport CARFAX' }));
    // 27 oct. : sans rapport, « Commander le CARFAX » par l'API officielle (carfax-api.js) — Lookup d'abord, commande facturée confirmée.
    else if (AMX.carfaxApi && /^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) morceaux.push(AMX.carfaxApi.bouton(vin, { classe: '.petit', compagnie: String(valeur('f-compagnie') || (v && v.compagnie) || '').toUpperCase(), reference: valeur('f-stock') || (v && v.stock) || '',
      vehicule: [valeur('f-annee'), valeur('f-marque'), valeur('f-modele')].filter(Boolean).join(' ') || (v && v.modele) || '', source: 'achat' }));
    if (!morceaux.length) { this.elContexte.classList.add('cache'); return; }
    this.elContexte.classList.remove('cache');
    this.elContexte.appendChild(h('span.mono.doux', { text: vin }));
    morceaux.forEach(function (m) { this.elContexte.appendChild(m); }, this);
  };

  /* --------------------------- Verrouillage ---------------------------- */
  // Dossier comptabilisé : la fiche reste consultable, imprimable et copiable —
  // seule l'écriture est bloquée. `temporaire` = déverrouillée côté client.
  Fiche.prototype.verrouiller = function (verrou, temporaire) {
    var self = this;
    this.verrouillee = !!verrou;
    this.elFiche.querySelectorAll('input, select, textarea').forEach(function (e) {
      if (e.id === 'f-niv' || CALCULES.indexOf(e.id) >= 0) return; // le NIV reste modifiable ; les calculs restent en lecture seule
      var type = (e.getAttribute('type') || '').toLowerCase();
      if (e.tagName === 'SELECT' || type === 'checkbox' || type === 'radio') e.disabled = self.verrouillee;
      else { e.readOnly = self.verrouillee; e.disabled = false; }
    });
    this.btnTaux.disabled = this.verrouillee;
    this.btnEnregistrer.disabled = this.verrouillee;
    this.elPage.classList.toggle('achat-verrouille', this.verrouillee);
    if (this.elEval) this.rendreEvaluation();

    AMX.vider(this.elVerrou);
    this.elVerrou.className = 'alerte-bloc achat-verrou noprint';
    if (this.verrouillee) {
      this.elVerrou.classList.add('ferme');
      this.elVerrou.appendChild(h('span', { html: I.cadenas }));
      this.elVerrou.appendChild(h('div.texte', [h('b', 'Dossier comptabilisé — fiche consultable, modification verrouillée'), h('span', 'Vous pouvez lire, copier et imprimer la fiche. Déverrouillez-la pour la corriger (chargeback) ; l\'opération est inscrite au journal sous votre nom.')]));
      this.elVerrou.appendChild(h('button.btn', { type: 'button', html: I.cadenas + '<span>Déverrouiller (comptabilité)</span>', onclick: function () { self.deverrouiller(); } }));
    } else if (temporaire) {
      this.elVerrou.classList.add('attention');
      this.elVerrou.appendChild(h('span', { html: I.alerte }));
      this.elVerrou.appendChild(h('div.texte', [h('b', 'Fiche déverrouillée temporairement (comptabilité)'), h('span', 'Le statut réel dans le registre reste « Comptabilisé » tant qu\'il n\'est pas changé là-bas.')]));
    } else {
      this.elVerrou.classList.add('cache');
    }
  };

  Fiche.prototype.deverrouiller = function () {
    var self = this;
    AMX.confirmer('Déverrouiller ce dossier comptabilisé ?',
      'La fiche redevient modifiable pour correction (chargeback). Cette opération est inscrite au journal sous votre nom ; le serveur vérifie vos droits à l\'enregistrement.',
      { ok: 'Déverrouiller' }).then(function (ok) {
      if (!ok) return;
      self.verrouiller(false, true);
      AMX.toast('Fiche déverrouillée pour correction', 'attention');
    });
  };

  /* --------------------------- Enregistrement -------------------------- */
  // Le véhicule est-il déjà dans un des trois registres ? Évite de le créer deux fois.
  Fiche.prototype.registreExistant = function (vin) {
    return AMX.get({ checkStatutVin: vin }).then(function (r) {
      if (r && r.statut) return { existe: true, feuille: r.feuille || r.source || '' };
      return { existe: false, feuille: '' };
    }, function () {
      // Échec réseau : on ne crée rien, plus sûr que de doubler.
      return { existe: true, feuille: '', incertain: true };
    });
  };

  /* 16 déc. (S97797E9E61, Marc-André : « je ne suis pas capable de changer d'inventaire ») : la « Destination inventaire » changée à la
     main sur un véhicule déjà au registre ne le déplaçait pas. Après l'enregistrement, on offre le transfert (même geste que
     « Transférer vers… » de l'inventaire) ; seulement si la case a été touchée, jamais d'après une vieille fiche. */
  Fiche.prototype.transfertDemande = function (vin, feuille) {
    var dest = valeur('f-destination'), touche = String(this.destinationTouchee || '').toUpperCase() === vin.toUpperCase();
    this.destinationTouchee = '';
    var de = String(feuille || (AMX.inventaire.parVin(vin) || {})._feuille || '').toUpperCase();
    return touche && dest && de && dest !== de && AMX.perm('changerStatut') ? { vin: vin, de: de, vers: dest } : null;
  };
  Fiche.prototype.offrirTransfert = function (t) {
    var self = this, I2 = AMX.inventaire;
    return I2.lire(t.de, true).catch(function () {}).then(function () {
      var v = I2.parVin(t.vin);
      if (!v || !v.id || v._feuille !== t.de) { AMX.toast('Fiche enregistrée, mais le véhicule n\'a pas été retrouvé dans l\'inventaire ' + I2.nomFeuille(t.de) + ' : transférez-le depuis Inventaire › Occasion.', 'attention', 9000); return; }
      if (v.statut === 'comptabilise') { AMX.toast('Dossier comptabilisé : le véhicule reste dans l\'inventaire ' + I2.nomFeuille(t.de) + '.', 'attention', 7000); val('f-destination', t.de); self.basculerExport(); return; }
      return AMX.confirmer('Changer d\'inventaire ?', 'La fiche est enregistrée. Déplacer aussi ce véhicule de l\'inventaire ' + I2.nomFeuille(t.de) + ' vers ' + I2.nomFeuille(t.vers) + ' ? Il y arrivera avec le statut « Acheté ».', { ok: 'Déplacer vers ' + I2.nomFeuille(t.vers) }).then(function (ok) {
        if (!ok) return;
        return AMX.post({ action: 'transfer', sheet: t.de, id: v.id, toSheet: t.vers }).then(function (d) {
          AMX.verifier(d, 'Transfert refusé par le serveur');
          AMX.toast('Véhicule déplacé vers ' + I2.nomFeuille(t.vers), 'ok');
          return Promise.all([t.de, t.vers].map(function (f) { return I2.lire(f, true).catch(function () {}); })).then(function () { self.verifierVerrouillage(t.vin, false); });
        });
      });
    }).catch(function (e) { AMX.toast('Le véhicule n\'a pas changé d\'inventaire — ' + AMX.erreurTexte(e), 'erreur', 9000); });
  };

  // Bouton unique : crée le véhicule au registre s'il n'y est pas, puis enregistre la fiche.
  Fiche.prototype.enregistrer = function () {
    var self = this;
    if (this.verrouillee) { AMX.toast('Dossier comptabilisé : déverrouillez la fiche avant d\'enregistrer.', 'attention'); return; }
    var vin = valeur('f-niv').trim();
    if (!vin) { AMX.toast('Le NIV doit être rempli avant d\'enregistrer.', 'attention'); el('f-niv').focus(); return; }
    // Km obligatoire dès qu'il y a un # stock (Maxime, 7 oct. ; même règle que le serveur, Stock.gs).
    if (valeur('f-stock').trim() && !AMX.kmValide(valeur('f-km'))) {
      AMX.toast('Le kilométrage est obligatoire pour enregistrer un # stock : entrez d\'abord le km.', 'erreur');
      el('f-km').classList.add('manque'); el('f-km').focus(); return;
    }
    var btn = this.btnEnregistrer;
    btn.classList.add('occupe');
    this.etat('Vérification du registre…');

    this.transferer = null;
    this.offrirBt = null;
    this.registreExistant(vin).then(function (etat) {
      if (etat.incertain) {
        self.etat('Registre injoignable — la fiche sera enregistrée, mais le véhicule n\'a pas été ajouté au registre (pour éviter un doublon). Réessayez plus tard.');
        return;
      }
      if (etat.existe) {
        self.transferer = self.transfertDemande(vin, etat.feuille);
        self.etat('Véhicule déjà au registre' + (etat.feuille ? ' (' + AMX.inventaire.nomFeuille(etat.feuille) + ')' : '') + ' — enregistrement de la fiche…');
        return;
      }
      // Pas encore dans un registre : on le crée une seule fois, dans la destination choisie.
      var dest = valeur('f-destination'), compagnie = valeur('f-compagnie');
      if (!dest || !compagnie) {
        var err = new Error('Ce NIV n\'est dans aucun registre : choisissez la compagnie et la destination inventaire pour qu\'il y soit ajouté, puis réenregistrez.');
        err.doux = true; throw err;
      }
      var modele = [valeur('f-marque').trim(), valeur('f-modele').trim(), valeur('f-annee').trim()].filter(Boolean).join(' ') || '(modèle non précisé)';
      self.etat('Ajout au registre ' + AMX.inventaire.nomFeuille(dest) + '…');
      return AMX.post({ action: 'add', sheet: dest, vin: vin, modele: modele, compagnie: compagnie }).then(function (d) {
        if (d && (d.refuse || d.ok === false)) {
          AMX.toast('Véhicule non ajouté au registre — ' + (d.erreur || d.message || 'action refusée'), 'attention', 7000);
          self.etat('Véhicule non ajouté au registre — enregistrement de la fiche…');
          return;
        }
        AMX.toast('Véhicule ajouté au registre ' + AMX.inventaire.nomFeuille(dest), 'ok');
        if (dest === 'DETAIL') self.offrirBt = { vin: vin, modele: modele, compagnie: compagnie };   /* 24 déc. (S08EDB10E6A) */
        AMX.inventaire.lire(dest, true).catch(function () {});
        self.etat('Véhicule ajouté à ' + AMX.inventaire.nomFeuille(dest) + ' — enregistrement de la fiche…');
      });
    }).then(function () {
      var data = self.collecter();
      /* 17 nov. : une fiche sans prix d'achat n'écrase pas un coût déjà inscrit au registre (tapé dans le panneau, ou
         transport Central Fleet + PAD ajoutés par le serveur) : le coûtant partiel ne part pas. */
      var enReg = AMX.inventaire.parVin(vin), coutReg = enReg ? parseFloat(String(enReg.cout || '').replace(/[^\d.,-]/g, '').replace(',', '.')) : NaN;
      if (num('f-prixachat') <= 0 && coutReg > 0) delete data._coutantTotal;
      AMX.ficheOublier(vin);
      return AMX.post({ action: 'saveFiche', vin: vin, data: data }).then(function (d) {
        AMX.verifier(d, 'Enregistrement refusé par le serveur');
        var quand = AMX.fmtDate(d.dateMaj || new Date().toISOString(), true);
        self.vinCourant = vin; self.vinCharge = vin; self.nouvelle = false;
        self.etat('Fiche enregistrée le ' + quand + ' — Stock # et coûtant synchronisés avec le registre.');
        AMX.toast('Fiche enregistrée (NIV …' + fin6(vin) + ')', 'ok');
        history.replaceState(null, '', AMX.lien('achat', '', { vin: vin }));
        // Le registre a changé (stock, coûtant, fiche existante) : on rafraîchit la feuille concernée.
        var v = AMX.inventaire.parVin(vin);
        if (v && v._feuille) AMX.inventaire.lire(v._feuille, true).catch(function () {});
        else if (self.contexte && self.contexte._feuille) AMX.inventaire.lire(self.contexte._feuille, true).catch(function () {});
        if (!self.contexteVerifie) self.verifierVerrouillage(vin, false);
        if (self.transferer) { var tr = self.transferer; self.transferer = null; self.offrirTransfert(tr); }
        /* 24 déc. (S08EDB10E6A, Louis Prassinos : « mettre en inventaire puis ouvrir un BT : trop de chemin ») : un véhicule qui vient
           d'entrer au registre Détail propose tout de suite la demande de travaux au service (même fenêtre que le suivi service). */
        else if (self.offrirBt && AMX.demandes && AMX.demandes.demander && AMX.perm('changerStatut')) {
          var bt = self.offrirBt; self.offrirBt = null;
          bt.stock = valeur('f-stock').trim();
          AMX.modale({ titre: 'Véhicule en inventaire', corps: h('p', { text: 'Le véhicule est au registre Détail. Ouvrir tout de suite le bon de travail (demande de travaux au service) ?' }),
            boutons: [{ texte: 'Plus tard' }, { texte: 'Ouvrir un BT', classe: 'primaire', action: function () { setTimeout(function () { AMX.demandes.demander(bt); }, 0); return true; } }] });
        }
      });
    }).catch(function (e) {
      if (e && e.doux) { self.etat(e.message); AMX.toast(e.message, 'attention', 7000); }
      else { self.etat('Échec de l\'enregistrement : ' + AMX.erreurTexte(e)); AMX.toast('Échec de l\'enregistrement — ' + AMX.erreurTexte(e), 'erreur'); }
    }).then(function () { btn.classList.remove('occupe'); });
  };

  /* ------------------------------ Divers ------------------------------- */
  // L'écart retiré au taux du jour : le paramètre du propriétaire (Export.gs, boîte Canada / É.-U.), 3 % par défaut.
  Fiche.prototype.ecartTaux = function () { var p = AMX.export && AMX.export.params ? AMX.export.params() : null; var e = p && typeof p.ecartPct === 'number' ? p.ecartPct : 3; return e; };
  Fiche.prototype.obtenirTaux = function () {
    var self = this, btn = this.btnTaux;
    if (this.verrouillee) return;
    btn.classList.add('occupe');
    var ecart = this.ecartTaux();
    var appliquer = function (brut, source) {
      var ajuste = Math.round(brut * (1 - ecart / 100) * 10000) / 10000;   // même formule qu'Export.gs et que la boîte Canada / É.-U.
      val('f-taux', ajuste.toFixed(4));
      self.recalculer();
      AMX.toast('Taux Banque du Canada ' + brut.toFixed(4) + (source ? ' (' + source + ')' : '') + ' → ' + ajuste.toFixed(4) + ' (−' + ecart + ' %)', 'ok', 5000);
    };
    // Le serveur a le taux du jour (cache 6 h, dernier taux en repli) ; sinon la Banque du Canada directement.
    var serveur = (AMX.export && AMX.export.charger) ? AMX.export.charger().then(function (d) { var t = d && d.taux; if (t && t.ok && t.taux) { appliquer(t.taux, t.date || t.source); return true; } return false; }, function () { return false; }) : Promise.resolve(false);
    serveur.then(function (fait) {
      if (fait) return;
      return fetch(URL_TAUX).then(function (r) { return r.json(); }).then(function (d) {
        var obs = d && d.observations && d.observations[0];
        var brut = obs && obs.FXUSDCAD && parseFloat(obs.FXUSDCAD.v);
        if (!brut) throw new Error('taux introuvable');
        appliquer(brut, obs.d || '');
      });
    }).catch(function () {
      AMX.toast('Taux introuvable — entrez-le manuellement.', 'erreur');
    }).then(function () { btn.classList.remove('occupe'); });
  };

  Fiche.prototype.reinitialiser = function () {
    var self = this;
    AMX.confirmer('Réinitialiser la fiche', 'Vider tous les champs de la fiche à l\'écran ? Les fiches déjà enregistrées sur le serveur ne sont pas touchées.', { ok: 'Vider la fiche' }).then(function (ok) {
      if (!ok) return;
      self.generation++;
      self.btnCharger.classList.remove('occupe');
      self.verrouiller(false);
      self.viderFormulaire();
      self.elLookup.value = '';
      self.vinCharge = ''; self.vinCourant = ''; self.vinVerifie = '';
      self.nouvelle = true; self.contexte = null; self.contexteVerifie = false; self.decode = null;
      self.evaluation = null; self.evalVerifiee = ''; self.rendreEvaluation();
      self.rendreContexte();
      self.rendreVente('');
      self.basculerExport();
      self.etat('Fiche vide. Entrez un NIV pour charger une fiche existante ou en créer une nouvelle.');
      history.replaceState(null, '', AMX.lien('achat', ''));
      self.elLookup.focus();
    });
  };
})();
