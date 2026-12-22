/* =========================================================================
   Réévaluation rapide (20 décembre 2026)

   Maxime : « une fonction de relance des évaluations qui peut être faite avec le véhicule exportable et non exportable ;
   simple à réévaluer sans passer par le processus complet d'évaluation ».

   Une fenêtre, depuis une évaluation déjà faite :
     1. le km d'aujourd'hui (celui de l'évaluation, à corriger) ;
     2. les valeurs du jour au km : OpenLane (lu en direct), le marché canadien (MarketCheck, médiane des annonces) et,
        pour un véhicule fabriqué aux É.-U., le MMR de Manheim × taux du jour − ajustement (même calcul que la boîte
        « Canada ou États-Unis ? ») ;
     3. la nouvelle valeur (proposée : l'ancienne, ramenée au nouveau km) et, s'il y en avait une, la valeur offerte ;
     4. « Enregistrer » : la MÊME évaluation est réenregistrée (saveEvaluation) avec la nouvelle valeur — la validité de
        7 jours repart, l'ancienne valeur et ce qui a changé vont dans l'historique `reevaluations` de l'évaluation.
   Pas de nouvelle demande, pas d'évaluateur à assigner, aucun courriel ni texto.

   Seulement pour qui voit les évaluations (AMX.voitEvaluations : jamais un représentant ni un BDC) ; une valeur d'une
   demande déjà confirmée par la direction ne change pas pour le représentant (elle vit dans la demande).
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h;
  var TAUX_KM = 0.10;   // $ par km, comme l'ajustement des comparables

  function nombre(v) { var n = parseFloat(String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.').replace(/[^0-9.\-]/g, '')); return isNaN(n) ? null : n; }
  function argent(n) { return n === null || n === undefined || isNaN(n) ? '—' : AMX.fmtArgent(Math.round(n)); }
  function argentUS(n) { return n === null || n === undefined || isNaN(n) ? '—' : AMX.fmtArgent(Math.round(n)) + ' US'; }
  function kmTexte(n) { return n === null ? '—' : Math.round(n).toLocaleString('fr-CA') + ' km'; }
  function peut() { return !AMX.voitEvaluations || AMX.voitEvaluations(); }

  /* La valeur proposée : l'ancienne, ramenée au nouveau km (0,10 $ le km, au plus ± 15 %). Pure, exportée pour les tests. */
  function proposer(ancienne, kmAvant, kmNouveau) {
    var v = nombre(ancienne), a = nombre(kmAvant), n = nombre(kmNouveau);
    if (v === null) return null;
    if (a === null || n === null) return Math.round(v);
    var ajuste = v - (n - a) * TAUX_KM;
    ajuste = Math.max(v * 0.85, Math.min(v * 1.15, ajuste));
    return Math.round(ajuste / 100) * 100;
  }

  /* Le corps à renvoyer : la même évaluation, avec les nouvelles valeurs et une ligne d'historique. Pure. */
  function nouvellesDonnees(donnees, x) {
    var d = JSON.parse(JSON.stringify(donnees || {}));
    var avant = { le: new Date().toISOString(), par: (AMX.session && (AMX.session.nom || AMX.session.courriel)) || '', km: d.km || '', prixPaye: d.prixPaye || '', valeurClient: (d.suivi && d.suivi.valeurClient) || '' };
    if (x.km !== null && x.km !== undefined) d.km = String(Math.round(x.km));
    if (x.valeur !== null && x.valeur !== undefined) {
      var frais = nombre(d.frais) || 0;
      d.prixPaye = String(Math.round(x.valeur));
      d.prixAchat = String(Math.max(0, Math.round(x.valeur - frais)));
    }
    if (x.valeurClient !== null && x.valeurClient !== undefined) { d.suivi = d.suivi || {}; d.suivi.valeurClient = String(Math.round(x.valeurClient)); }
    if (x.us) {
      d.us = Object.assign({}, d.us || {}, { mmr: x.us.mmr, taux: x.us.taux, tauxAjuste: x.us.tauxAjuste, converti: x.us.converti, ajustement: x.us.ajustement, grosUS: x.us.grosUS, calculeLe: new Date().toISOString() });
      d.mmr = String(x.us.mmr); d.tauxUs = String(x.us.tauxAjuste); d.depenseUs = String(x.us.ajustement);
    }
    var ligne = Object.assign(avant, {
      nouveauKm: d.km, nouvelleValeur: d.prixPaye, nouvelleValeurClient: (d.suivi && d.suivi.valeurClient) || '',
      openlane: x.openlane !== undefined ? x.openlane : null, marche: x.marche !== undefined ? x.marche : null, grosUS: x.us ? x.us.grosUS : null, note: x.note || ''
    });
    d.reevaluations = (Array.isArray(d.reevaluations) ? d.reevaluations : []).concat([ligne]).slice(-20);
    if (x.note) d.prixNote = (d.prixNote ? d.prixNote + ' · ' : '') + 'Réévaluation : ' + x.note;
    return d;
  }

  function css() {
    if (document.getElementById('css-reeval')) return;
    var s = document.createElement('style'); s.id = 'css-reeval';
    s.textContent = [
      '.rev-corps{display:grid;gap:14px}',
      '.rev-veh{font-size:17px;font-weight:700}.rev-veh small{display:block;font-size:14px;font-weight:400;color:#4B5563;margin-top:2px}',
      '.rev-km{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}',
      '.rev-km label{display:grid;gap:4px;font-size:14px;font-weight:600}',
      '.rev-km input{height:44px;font-size:17px}',
      '.rev-valeurs{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}',
      '.rev-v{background:#F4F6F8;border-radius:12px;padding:12px 14px;min-width:0}',
      '.rev-v span{display:block;font-size:13px;color:#4B5563;font-weight:600}',
      '.rev-v b{display:block;font-size:22px;line-height:1.2;margin-top:2px}',
      '.rev-v small{display:block;font-size:13px;color:#4B5563;margin-top:2px}',
      '.rev-v.us{background:#EAF2FC}',
      '.rev-v button{margin-top:6px}',
      '.rev-v.attente b{color:#5F6978;font-weight:500;font-size:16px}',
      '.rev-ancien{font-size:15px;color:#4B5563}',
      '.rev-ancien b{color:#141A1F}'
    ].join('');
    document.head.appendChild(s);
  }

  /* opts : { vin, apres(donnees) } */
  function ouvrir(vin, opts) {
    opts = opts || {};
    vin = String(vin || '').trim().toUpperCase();
    if (!peut()) { AMX.toast('La réévaluation est réservée à qui voit les évaluations.', 'attention'); return; }
    if (vin.length !== 17) { AMX.toast('NIV introuvable pour cette évaluation.', 'attention'); return; }
    css();
    var corps = h('div.rev-corps', [h('p', { text: 'Lecture de l\'évaluation…' })]);
    var m = AMX.modale({ titre: 'Réévaluation rapide', corps: corps, large: true, boutons: [{ texte: 'Fermer' }] });
    AMX.get({ evalVin: vin }).then(function (rep) {
      if (!rep || !rep.trouve) { corps.innerHTML = ''; corps.appendChild(h('p', { text: 'Aucune évaluation enregistrée pour ce NIV : faites l\'évaluation complète.' })); return; }
      construire(corps, m, vin, rep, opts);
    }, function (e) { corps.innerHTML = ''; corps.appendChild(h('p', { text: 'Lecture impossible — ' + AMX.erreurTexte(e) })); });
  }

  function construire(corps, m, vin, rep, opts) {
    var d = rep.donnees || {};
    var kmAvant = nombre(d.km), valAvant = nombre(d.prixPaye) || nombre(d.prixAchat), vcAvant = d.suivi ? nombre(d.suivi.valeurClient) : null;
    var exportable = AMX.export && AMX.export.exportable && AMX.export.exportable(vin);
    var etat = { openlane: undefined, marche: undefined, us: null, mmr: null };
    corps.innerHTML = '';

    var veh = [d.annee, d.marque, d.modele, d.version].filter(Boolean).join(' ') || vin;
    corps.appendChild(h('div.rev-veh', [h('span', { text: veh }), h('small', { text: ['NIV ' + vin.slice(-8), rep.dateMaj ? 'évalué le ' + AMX.fmtDate(rep.dateMaj) : '', exportable ? 'fabriqué aux É.-U.' : 'pas fabriqué aux É.-U.'].filter(Boolean).join(' · ') })]));

    var inKm = h('input.saisie', { type: 'text', inputmode: 'numeric', value: kmAvant !== null ? String(Math.round(kmAvant)) : '', placeholder: 'km' });
    var inVal = h('input.saisie', { type: 'text', inputmode: 'numeric', placeholder: 'Valeur' });
    var inVc = h('input.saisie', { type: 'text', inputmode: 'numeric', placeholder: vcAvant !== null ? 'Offerte au client' : '(facultatif)' });
    var inNote = h('input.saisie', { type: 'text', placeholder: 'ex. client revenu, 3 000 km de plus' });
    var valTouchee = false, vcTouchee = false;
    inVal.addEventListener('input', function () { valTouchee = true; });
    inVc.addEventListener('input', function () { vcTouchee = true; });

    corps.appendChild(h('div.rev-ancien', { html: 'Valeur donnée : <b>' + argent(valAvant) + '</b>' + (vcAvant !== null ? ' · offerte au client : <b>' + argent(vcAvant) + '</b>' : '') + ' · km : <b>' + kmTexte(kmAvant) + '</b>' }));
    corps.appendChild(h('div.rev-km', [
      h('label', [h('span', { text: 'Km aujourd\'hui' }), inKm]),
      h('label', [h('span', { text: 'Nouvelle valeur (prix payé)' }), inVal]),
      h('label', [h('span', { text: 'Valeur offerte au client' }), inVc])
    ]));

    var elVal = h('div.rev-valeurs');
    corps.appendChild(elVal);
    corps.appendChild(h('label', { style: { display: 'grid', gap: '4px', fontSize: '14px', fontWeight: '600' } }, [h('span', { text: 'Note (facultative)' }), inNote]));

    function kmNouveau() { return nombre(inKm.value); }
    function proposerValeurs() {
      if (!valTouchee) { var p = proposer(valAvant, kmAvant, kmNouveau()); inVal.value = p !== null ? String(p) : ''; }
      if (!vcTouchee && vcAvant !== null) { var q = proposer(vcAvant, kmAvant, kmNouveau()); inVc.value = q !== null ? String(q) : ''; }
    }
    proposerValeurs();

    function tuile(cls, titre, valeur, sous, bouton) {
      return h('div.rev-v' + cls, [h('span', { text: titre }), h('b', { text: valeur }), sous ? h('small', { text: sous }) : null, bouton || null]);
    }
    function prendre(n) { return h('button.btn.petit.fantome', { type: 'button', text: 'Prendre', onclick: function () { inVal.value = String(Math.round(n)); valTouchee = true; } }); }
    function rendre() {
      elVal.innerHTML = '';
      var ol = etat.openlane;
      if (ol === undefined) elVal.appendChild(tuile('.attente', 'OpenLane au km', 'Lecture…'));
      else if (ol && ol.valeur !== null) elVal.appendChild(tuile('', 'OpenLane au km (gros)', argent(ol.valeur), ol.texte, prendre(ol.valeur)));
      else elVal.appendChild(tuile('.attente', 'OpenLane au km', 'Pas de valeur', ol && ol.texte));
      var mc = etat.marche;
      if (mc === undefined) elVal.appendChild(tuile('.attente', 'Marché canadien', 'Lecture…'));
      else if (mc && mc.mediane !== null) elVal.appendChild(tuile('', 'Marché canadien (détail)', argent(mc.mediane), mc.n + ' annonce' + (mc.n > 1 ? 's' : '') + (mc.kmMoy ? ' · ' + kmTexte(mc.kmMoy) + ' en moyenne' : '')));
      else elVal.appendChild(tuile('.attente', 'Marché canadien', 'Pas d\'annonce', mc && mc.texte));
      if (exportable) {
        var u = etat.us;
        if (u && u.grosUS !== null) elVal.appendChild(tuile('.us', 'Valeur É.-U. (MMR)', argent(u.grosUS), 'MMR ' + argentUS(u.mmr) + ' × ' + String(u.tauxAjuste).replace('.', ',') + ' − ' + argent(u.ajustement), prendre(u.grosUS)));
        else elVal.appendChild(tuile('.us.attente', 'Valeur É.-U. (MMR)', etat.mmr === null ? 'Pas de MMR' : 'Lecture…', etat.mmr === null ? 'Lisez le MMR chez Manheim (extension), ou tapez-le dans l\'évaluation complète.' : ''));
      }
    }
    rendre();

    var genOl = 0;
    function lireOpenlane() {
      var g = ++genOl, km = kmNouveau(); etat.openlane = undefined; rendre();
      if (!AMX.openlane || !AMX.openlane.direct) { etat.openlane = { valeur: null, texte: 'OpenLane pas chargé' }; rendre(); return; }
      AMX.openlane.direct(vin, km === null ? '' : km, { source: 'evaluation', compagnie: d.concession || '' }).then(function (r) {
        if (g !== genOl) return;
        var v = r && r.valeur, val = null, texte = '';
        if (v) {
          if (nombre(v.prevision) !== null) { val = nombre(v.prevision); texte = 'prévision d\'OpenLane'; }
          else if (AMX.openlane.ajuste && nombre(v.prixMoy) !== null) { val = AMX.openlane.ajuste(v, km); texte = (v.nVentes || '') + ' vente' + ((v.nVentes || 0) > 1 ? 's' : '') + ', ramené au km'; }
        }
        if (r && r.nonConnecte) texte = 'session OpenLane à rouvrir';
        etat.openlane = { valeur: val, texte: texte }; rendre();
      }, function (e) { if (g !== genOl) return; etat.openlane = { valeur: null, texte: AMX.erreurTexte(e) }; rendre(); });
    }
    function lireMarche() {
      if (!d.annee || !d.marque || !d.modele) { etat.marche = { mediane: null, texte: 'année, marque ou modèle manquant' }; rendre(); return; }
      var p = { marche: 1, pays: 'ca', portee: 'national', annee: d.annee, marque: d.marque, modele: d.modele, version: d.version || '', km: kmNouveau() || '', concession: d.concession || '', vin: vin };
      if (d.carrosserie) p.carrosserie = d.carrosserie;
      if (d.modeleMarche) p.modeleMarche = d.modeleMarche;
      AMX.get(p).then(function (a) {
        var act = a && a.actifs;
        etat.marche = (act && act.prix && nombre(act.prix.mediane) !== null) ? { mediane: nombre(act.prix.mediane), n: act.n || 0, kmMoy: act.km ? nombre(act.km.moyenne) : null } : { mediane: null, texte: (a && a.erreur) || '' };
        rendre();
      }, function (e) { etat.marche = { mediane: null, texte: AMX.erreurTexte(e) }; rendre(); });
    }
    function calculerUS() {
      if (!exportable) return;
      var mmr = (AMX.mmr && AMX.mmr.valeur) ? AMX.mmr.valeur(vin) : null;
      if (!mmr && d.us && nombre(d.us.mmr)) mmr = nombre(d.us.mmr);
      if (!mmr && nombre(d.mmr)) mmr = nombre(d.mmr);
      etat.mmr = mmr || null;
      if (!mmr) { rendre(); return; }
      AMX.export.charger().then(function () {
        var p = AMX.export.params(), t = AMX.export.taux();
        var taux = (t && nombre(t.taux)) || nombre(p.tauxManuel) || (d.us && nombre(d.us.taux));
        var ecart = d.us && nombre(d.us.ecartPct) !== null ? nombre(d.us.ecartPct) : (p.ecartPct || 0);
        var ajust = d.us && nombre(d.us.ajustement) !== null ? nombre(d.us.ajustement) : (p.ajustement || 0);
        etat.us = taux ? AMX.export.calculer(mmr, taux, ecart, ajust) : null;
        rendre();
      });
    }
    var minuterie = null;
    inKm.addEventListener('input', function () { proposerValeurs(); clearTimeout(minuterie); minuterie = setTimeout(lireOpenlane, 700); });
    lireOpenlane(); lireMarche();
    if (exportable && AMX.mmr && AMX.mmr.charger && !AMX.mmr.valeur(vin)) AMX.mmr.charger().then(calculerUS, calculerUS); else calculerUS();

    m.boutons([{ texte: 'Annuler' }, { texte: 'Enregistrer la réévaluation', classe: 'primaire', action: function () {
      var val = nombre(inVal.value), km = kmNouveau();
      if (val === null || val < 100) { AMX.toast('Entrez la nouvelle valeur.', 'attention'); inVal.focus(); return false; }
      if (km === null) { AMX.toast('Entrez le km d\'aujourd\'hui.', 'attention'); inKm.focus(); return false; }
      var donnees = nouvellesDonnees(d, {
        km: km, valeur: val, valeurClient: inVc.value.trim() ? nombre(inVc.value) : null, note: inNote.value.trim(),
        openlane: etat.openlane ? etat.openlane.valeur : null, marche: etat.marche ? etat.marche.mediane : null, us: etat.us && etat.us.grosUS !== null ? etat.us : null
      });
      return AMX.post({ action: 'saveEvaluation', vin: vin, data: donnees }).then(function (r) {
        AMX.verifier(r, 'Enregistrement refusé par le serveur');
        AMX.toast('Réévaluation enregistrée : ' + argent(val) + ' — valide 7 jours.', 'ok');
        if (AMX.cacheLocal && AMX.cacheLocal.oublier) { try { AMX.cacheLocal.oublier('evalVin_' + vin); AMX.cacheLocal.oublier('evaluations'); } catch (e) {} }
        if (AMX.export && AMX.export.oublierVerdicts) AMX.export.oublierVerdicts();
        document.dispatchEvent(new CustomEvent('amx:evaluations'));
        if (opts.apres) opts.apres(donnees);
      }, function (e) { AMX.toast('Réévaluation pas enregistrée — ' + AMX.erreurTexte(e), 'erreur'); throw e; });
    } }]);
  }

  AMX.reevaluation = { ouvrir: ouvrir, peut: peut, calcul: { proposer: proposer, nouvellesDonnees: nouvellesDonnees } };
})();
