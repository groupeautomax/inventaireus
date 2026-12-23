/* =====================================================================
   Dossier historique d'un NIV, sans CARFAX payant — 23 déc. 2026 (Maxime : « ok monte un dossier historique »)
   AMX.dossier.ouvrir(vin, { annee, marque, modele, km }) — une fenêtre :
     1. ce qu'il faut retenir (rouge : problème ; ambre : il reste des vérifications ; vert : tout est fait, rien trouvé) ;
     2. ce que ScanAutomax sait déjà (km, registres, rappels NHTSA du modèle, pastille CARFAX gratuite) ;
     3. les vérifications officielles à faire selon la provenance : lien, NIV copié, résultat gardé (qui, quand).
   Rien n'est acheté. Ces sites demandent d'accepter leurs conditions ou de payer : une personne les ouvre, le script jamais.
   RÈGLE : on n'écrit jamais « sans accident » — les réclamations d'assurance du Québec ne sont accessibles qu'aux assureurs.
   Serveur : DossierHistorique.gs (GET dossierHist, POST dossierNoter).
   ===================================================================== */
(function () {
  'use strict';
  var h = AMX.h;
  var ORIGINES = [['', 'À préciser'], ['QC', 'Québec'], ['ON', 'Ontario'], ['BC', 'Colombie-Britannique'], ['AB', 'Alberta'], ['ATL', 'Provinces de l\'Atlantique'], ['US', 'États-Unis'], ['AUTRE', 'Autre province']];
  /* o : provenances visées (absent = toujours) ; jours : après ce délai, à refaire */
  var CONTROLES = [
    { k: 'inspection', t: 'Inspection en atelier', d: 'Épaisseur de peinture, châssis, soudures, coussins gonflables. La meilleure protection contre un accident réparé et non déclaré.' },
    { k: 'vol', t: 'Véhicule volé', d: 'Base publique de la police canadienne (CIPC). Gratuit.', u: 'https://www.cpic-cipc.ca/sve-rve-eng.htm', jours: 30 },
    { k: 'rdprm', t: 'Dettes sur le véhicule (RDPRM)', d: 'Registre officiel du Québec : 5 $ par NIV (tarif 2026), carte de crédit. À faire le jour de l\'achat. Une dette récente peut manquer : le prêteur a 7 jours pour l\'inscrire, 30 jours si le véhicule vient de l\'extérieur du Québec.', u: 'https://www.rdprm.gouv.qc.ca/', jours: 2, o: ['', 'QC'] },
    { k: 'saaq', t: 'Historique de propriété (SAAQ)', d: 'Dans SAAQclic Commerçants : « Obtenir l\'historique de propriété d\'un véhicule ». Des frais s\'appliquent.', u: 'https://saaqclic.saaq.gouv.qc.ca/', o: ['', 'QC'] },
    { k: 'uvip', t: 'Dossier de l\'Ontario (UVIP)', d: 'Propriétaires, odomètre, dettes, statut (récupéré, reconstruit). 20 $.', u: 'https://www.ontario.ca/page/used-vehicle-information-package', jours: 30, o: ['ON'] },
    { k: 'icbc', t: 'Réclamations en Colombie-Britannique (ICBC)', d: 'Vraies réclamations d\'assurance, avec les montants. 20 $ + TPS.', u: 'https://www.icbc.com/vehicle-history-report', o: ['BC'] },
    { k: 'alberta', t: 'Rapport de l\'Alberta (VIR)', d: 'Historique d\'immatriculation et statut en Alberta. Environ 30 $.', u: 'https://eservices.alberta.ca/vehicle-info-report.html', o: ['AB'] },
    { k: 'ibc', t: 'Déclaré irréparable (Bureau d\'assurance)', d: 'Alberta, Ontario et Atlantique seulement. Gratuit.', u: 'https://www.ibc.ca/industry-resources/insurance-data-tools/vin-verify', o: ['ON', 'AB', 'ATL'] },
    { k: 'usa', t: 'Historique américain', d: 'Titre (salvage, rebuilt, flood), odomètre et encans, par un rapport NMVTIS ou AutoCheck. Payant.', u: 'https://vehiclehistory.bja.ojp.gov/', o: ['US'] },
    { k: 'rappels', t: 'Rappels de sécurité', d: 'Transport Canada cherche par modèle ; le site du constructeur, par NIV. Gratuit.', u: 'https://wwwapps.tc.gc.ca/Saf-Sec-Sur/7/VRDB-BDRV/search-recherche/menu.aspx?lang=fra', jours: 30 }
  ];
  var CSS = [
    '.dos { display: flex; flex-direction: column; gap: 16px; } .dos h3 { margin: 0 0 8px; font-size: 16px; }',
    '.dos-verdict { padding: 12px 14px; border: 1px solid var(--ligne); border-left-width: 5px; border-radius: 10px; font-size: 15px; line-height: 1.45; }',
    '.dos-verdict.rouge { border-color: var(--rouge); background: var(--rouge-bg); } .dos-verdict.ambre { border-color: var(--ambre); } .dos-verdict.vert { border-color: var(--vert); }',
    '.dos-verdict ul { margin: 6px 0 0; padding-left: 18px; } .dos-note { color: var(--encre-3); font-size: 13px; margin: 6px 0 0; }',
    '.dos-bloc { border: 1px solid var(--ligne); border-radius: 12px; padding: 12px 14px; } .dos-bloc + .dos-bloc { margin-top: 10px; }',
    '.dos-tete { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; } .dos-tete b { flex: 1; min-width: 200px; }',
    '.dos-etat { font-size: 13px; font-weight: 600; color: var(--encre-3); } .dos-etat.ok { color: var(--vert); } .dos-etat.probleme { color: var(--rouge); } .dos-etat.vieux { color: var(--ambre); }',
    '.dos-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; } .dos-saisie { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; } .dos-saisie input { flex: 1; min-width: 200px; }',
    '.dos-prov { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }'
  ].join('\n');
  function css() { if (!document.getElementById('css-dossier')) { var s = document.createElement('style'); s.id = 'css-dossier'; s.textContent = CSS; document.head.appendChild(s); } }
  function norm(v) { v = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-HJ-NPR-Z0-9]{17}$/.test(v) ? v : ''; }

  /* La plus récente vérification de chaque source. */
  function dernieres(liste) {
    var o = {};
    (liste || []).forEach(function (x) { if (!o[x.source] || String(x.le) > String(o[x.source].le)) o[x.source] = x; });
    return o;
  }
  function controles(origine) { return CONTROLES.filter(function (c) { return !c.o || c.o.indexOf(origine || '') >= 0; }); }
  function vieux(c, x, maintenant) { return !!(c.jours && x && (maintenant || Date.now()) - Date.parse(x.le) > c.jours * 864e5); }
  /* e : { verifs, kmRecul, kmEchec } → { niveau, titre, points } */
  function verdict(e, maintenant) {
    var d = dernieres(e.verifs), origine = d.origine ? d.origine.note : '', points = [], reste = [];
    if (e.kmRecul) points.push('Le kilométrage recule dans nos données.');
    /* Un problème trouvé reste montré même si la provenance change ensuite. */
    CONTROLES.forEach(function (c) { var x = d[c.k]; if (x && x.resultat === 'probleme') points.push(c.t + ' : ' + x.note); });
    if (points.length) return { niveau: 'rouge', titre: 'Problème à régler avant d\'acheter', points: points };
    if (!origine) reste.push('Provenance du véhicule');
    if (e.kmAttente) reste.push('Kilométrage (lecture en cours)');
    if (e.kmEchec) reste.push('Kilométrage (pas lu : rouvrez le dossier)');
    controles(origine).forEach(function (c) { var x = d[c.k]; if (!x) reste.push(c.t); else if (vieux(c, x, maintenant)) reste.push(c.t + ' (à refaire)'); });
    if (reste.length) return { niveau: 'ambre', titre: 'Il reste ' + reste.length + ' vérification' + (reste.length > 1 ? 's' : ''), points: reste };
    return { niveau: 'vert', titre: 'Toutes les vérifications sont faites, rien trouvé', points: [] };
  }

  function lire(p) { return AMX.get(p, { delai: 60000, secours: false, discret: true }).then(function (d) { if (!d || d.refuse || d.ok === false) throw new Error((d && d.erreur) || 'Pas de réponse.'); return d; }); }

  function ouvrir(vin, o) {
    vin = norm(vin); o = o || {};
    if (!vin) { AMX.toast('Il faut un NIV complet (17 caractères).', 'attention'); return; }
    css();
    var e = { verifs: [], kmRecul: false, kmEchec: false, kmAttente: true }, peut = false, lu = false, occupe = false;
    var elV = h('div'), elK = h('div.dos-bloc', [h('p.dos-note', { text: 'Kilométrage : lecture…' })]), elR = h('div.dos-bloc', [h('p.dos-note', { text: 'Registres : lecture…' })]), elN = h('div.dos-bloc'), elC = h('div', [h('p.dos-note', { text: 'Lecture des vérifications…' })]);
    var elX = AMX.cfxPastilles && AMX.cfxPastilles.bloc ? h('div.dos-bloc', [h('b', { text: 'CARFAX déjà existant (lecture gratuite)' }), AMX.cfxPastilles.bloc(vin), h('p.dos-note', { text: 'Fonctionne tant qu\'un compte CARFAX est actif. Rien n\'est commandé.' })]) : null;

    function peindreVerdict() {
      AMX.vider(elV);
      if (!lu) { elV.appendChild(h('div.dos-verdict', { text: 'Lecture du dossier…' })); return; }
      var r = verdict(e);
      elV.appendChild(h('div.dos-verdict.' + r.niveau, [h('b', { text: r.titre }), r.points.length ? h('ul', r.points.map(function (t) { return h('li', { text: t }); })) : null,
        h('p.dos-note', { text: 'Ce dossier ne prouve pas l\'absence d\'accident : au Québec, les réclamations d\'assurance ne sont accessibles qu\'aux assureurs.' })]));
    }
    function noter(source, resultat, note) {
      if (occupe) return Promise.resolve(false);
      occupe = true;
      return AMX.post({ action: 'dossierNoter', vin: vin, source: source, resultat: resultat, note: note || '', idClient: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12) }).then(function (d) {
        occupe = false;
        if (!d || !d.ok || !Array.isArray(d.verifications)) throw new Error((d && d.erreur) || 'La vérification n\'a pas été enregistrée.');
        e.verifs = d.verifications; peindreControles(); peindreVerdict(); return true;
      }).catch(function (err) { occupe = false; AMX.toast(AMX.erreurTexte(err), 'erreur'); peindreControles(); return false; });
    }
    function carte(c, x) {
      var perime = vieux(c, x), etat = !x ? 'À faire' : (x.resultat === 'probleme' ? 'Problème trouvé' : (perime ? 'À refaire' : 'Rien à signaler'));
      var champ = h('input.saisie', { type: 'text', maxlength: 500, placeholder: 'Note (sans nom de personne)', 'aria-label': 'Note — ' + c.t });
      return h('div.dos-bloc', [
        h('div.dos-tete', [h('b', { text: c.t }), h('span.dos-etat' + (x ? (x.resultat === 'probleme' ? '.probleme' : (perime ? '.vieux' : '.ok')) : ''), { text: etat })]),
        h('p.dos-note', { text: c.d }),
        x ? h('p.dos-note', { text: [x.note, 'par ' + (x.par || '—') + ' le ' + AMX.fmtDate(x.le, true)].filter(Boolean).join(' · ') }) : null,
        peut ? h('div.dos-saisie', [champ]) : null,
        h('div.dos-actions', [
          c.u ? h('a.btn.petit', { href: c.u, target: '_blank', rel: 'noopener', text: 'Copier le NIV et ouvrir le site', onclick: function () { AMX.copier(vin, 'NIV copié.'); } }) : null,
          peut ? h('button.btn.petit', { type: 'button', text: 'Rien à signaler', onclick: function () { noter(c.k, 'ok', champ.value); } }) : null,
          peut ? h('button.btn.petit', { type: 'button', text: 'Problème trouvé', onclick: function () { if (!champ.value.trim()) { AMX.toast('Écrivez d\'abord ce qui a été trouvé.', 'attention'); champ.focus(); return; } noter(c.k, 'probleme', champ.value); } }) : null
        ])
      ]);
    }
    function peindreControles() {
      var d = dernieres(e.verifs), origine = d.origine ? d.origine.note : '';
      var sel = h('select.saisie', { 'aria-label': 'Provenance du véhicule', disabled: !peut }, ORIGINES.map(function (p) { return h('option', { value: p[0], text: p[1] }); }));
      sel.value = origine;
      sel.addEventListener('change', function () { if (sel.value) noter('origine', 'info', sel.value); else sel.value = origine; });
      AMX.vider(elC);
      elC.appendChild(h('label.dos-prov', [h('span', { text: 'D\'où vient le véhicule ?' }), sel]));
      controles(origine).forEach(function (c) { elC.appendChild(carte(c, d[c.k])); });
    }
    function charger() {
      lire({ dossierHist: vin }).then(function (d) { e.verifs = d.verifications || []; peut = !!d.peutNoter; lu = true; peindreControles(); peindreVerdict(); })
        .catch(function (err) { AMX.vider(elC); elC.appendChild(h('p.dos-note', { text: 'Vérifications pas lues : ' + AMX.erreurTexte(err) })); elC.appendChild(h('button.btn.petit', { type: 'button', text: 'Réessayer', onclick: charger })); AMX.vider(elV); elV.appendChild(h('div.dos-verdict.ambre', { text: 'Le dossier n\'a pas pu être lu au complet.' })); });
    }

    peindreVerdict(); charger();
    AMX.kmHistorique.charger(vin, o.km).then(function (d) {
      e.kmAttente = false; e.kmRecul = !!(d.recul || (d.kmTape && d.kmTape.sous)); AMX.vider(elK);
      var a = AMX.kmHistorique.alerte(d); if (a) elK.appendChild(a);
      elK.appendChild(AMX.kmHistorique.bloc(d)); if (lu) peindreVerdict();
    }).catch(function (err) { e.kmAttente = false; e.kmEchec = true; AMX.vider(elK); elK.appendChild(h('p.dos-note', { text: 'Kilométrage pas lu : ' + AMX.erreurTexte(err) })); if (lu) peindreVerdict(); });
    AMX.historique.lire(vin).then(function (d) {
      var v = (d.vehicules || [])[0]; AMX.vider(elR);
      elR.appendChild(h('b', { text: 'Passé chez nous' }));
      elR.appendChild(v && (v.resume || []).length ? h('ul', v.resume.map(function (t) { return h('li', { text: t }); })) : h('p.dos-note', { text: 'Ce véhicule n\'est jamais passé dans nos registres.' }));
      if (v) elR.appendChild(h('button.btn.petit.fantome', { type: 'button', text: 'Voir tout ce qui est arrivé', onclick: function () { AMX.historique.ouvrir(vin); } }));
    }).catch(function (err) { AMX.vider(elR); elR.appendChild(h('p.dos-note', { text: 'Registres pas lus : ' + AMX.erreurTexte(err) })); });
    elN.appendChild(h('b', { text: 'Rappels connus pour ce modèle (NHTSA, États-Unis)' }));
    if (o.annee && o.marque && o.modele) {
      var pn = h('p.dos-note', { text: 'Lecture…' }); elN.appendChild(pn);
      lire({ rappelsNhtsa: 1, annee: o.annee, marque: o.marque, modele: o.modele }).then(function (d) {
        pn.textContent = (d.n ? d.n + ' rappel' + (d.n > 1 ? 's' : '') + ' pour ce modèle' : 'Aucun rappel trouvé pour ce modèle') + '. Ce n\'est pas par NIV : à confirmer sur le site du constructeur.';
        if ((d.rappels || []).length) elN.appendChild(h('ul', d.rappels.slice(0, 5).map(function (r) { return h('li', { text: [r.date, r.composant].filter(Boolean).join(' — ') }); })));
      }).catch(function (err) { pn.textContent = 'Pas lus : ' + AMX.erreurTexte(err); });
    } else elN.appendChild(h('p.dos-note', { text: 'Ouvrez le dossier depuis l\'évaluation pour les voir ici.' }));

    AMX.modale({ titre: 'Dossier historique — ' + ([o.annee, o.marque, o.modele].filter(Boolean).join(' ') || vin), large: true, proteger: false,
      corps: h('div.dos', [h('div.dos-note', { text: 'NIV ' + vin }), elV, h('section', [h('h3', { text: 'Vérifications à faire' }), elC]), h('section', [h('h3', { text: 'Ce que ScanAutomax sait déjà' }), elK, elR, elX, elN])]),
      boutons: [{ texte: 'Fermer' }] });
  }

  AMX.dossier = { ouvrir: ouvrir, verdict: verdict, controles: controles };
})();
