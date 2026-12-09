/* =========================================================================
   renouvellement.js — dossiers de renouvellement dans Relance › Équité (9 déc. 2026)
   -------------------------------------------------------------------------
   Maxime : faire comme le module de renouvellement de Traction, dans notre module d'équité, pour les cinq concessions.
   Chaque client d'Équité a un bouton « Dossier » : statut, représentant, directeur, levier, prochaine tâche, contact,
   commentaires et jusqu'à 3 véhicules proposés (instantané de la nouvelle mensualité qu'Équité calcule).
   Serveur : Renouvellement.gs (GET ?renouvellements=1, POST renouvellementMaj). Rien n'est envoyé au client.
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h;
  var STATUTS = { ouvert: 'Ouvert', attente: 'En attente', pause: 'En pause', renouvele: 'Renouvelé', perdu: 'Perdu', exclu: 'Exclu', vendu: 'Vendu', rachete: 'Racheté' };
  var TONS = { ouvert: 'bleu', attente: 'ambre', pause: 'gris', renouvele: 'vert', perdu: 'rouge', exclu: 'gris', vendu: 'vert', rachete: 'vert' };
  var LEVIERS = { '': '— Choisir —', equite: 'Équité positive', finContrat: 'Fin de contrat', paiement: 'Paiement semblable ou plus bas', interet: 'Sauver de l\'intérêt', fidelite: 'Offre de fidélité', promotion: 'Promotion du manufacturier', garantie: 'Fin de garantie', service: 'Visite au service', km: 'Kilométrage', famille: 'Besoin a changé (famille, travail)', autre: 'Autre' };
  var DONNEES = {}, PROMESSES = {};

  function fmt$(n) { return n === null || n === undefined || n === '' || isNaN(n) ? '—' : AMX.fmtArgent(Math.round(Number(n))); }
  function nomCourt(n) { n = String(n || ''); if (/@/.test(n)) n = n.split('@')[0]; var p = n.trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1].charAt(0) + '.' : n; }
  function cle(r) { return String(r.compte.compagnie || '').toUpperCase() + '|' + r.compte.compte; }

  function charger(cie, force) {
    var k = cie || '*';
    if (!force && DONNEES[k] && Date.now() - DONNEES[k].le < 60000) return Promise.resolve(DONNEES[k].d);
    if (PROMESSES[k]) return PROMESSES[k];
    PROMESSES[k] = AMX.get(cie ? { renouvellements: 1, compagnie: cie } : { renouvellements: 1 }, { discret: true }).then(function (d) {
      PROMESSES[k] = null;
      if (d && d.refuse) throw new Error(d.erreur || 'Refusé.');
      if (!d || !d.renouvellements) throw new Error('Le script n\'est pas à jour : déployez Renouvellement.gs.');
      DONNEES[k] = { d: d, le: Date.now() };
      try { document.dispatchEvent(new CustomEvent('amx:renouvellement')); } catch (eE) {}
      return d;
    }, function (e) { PROMESSES[k] = null; throw e; });
    return PROMESSES[k];
  }
  function dossierDe(cie, r) { var x = DONNEES[cie || '*'] || DONNEES['*']; return x && x.d.dossiers ? x.d.dossiers[cle(r)] || null : null; }
  function poser(cie, dossier) { [cie || '*', '*'].forEach(function (k) { if (DONNEES[k] && DONNEES[k].d.dossiers) DONNEES[k].d.dossiers[dossier.compagnie + '|' + dossier.compte] = dossier; }); }

  function envoyer(r, champs) {
    var c = r.compte;
    var corps = Object.assign({ action: 'renouvellementMaj', compagnie: c.compagnie, compte: c.compte, vin: c.vin || '' }, champs);
    /* 9 déc. : « Serveur occupé » (verrou pris) = rien d'écrit → on réessaie, 3 fois au plus. */
    function essai(n) {
      return AMX.post(corps, { rejouer: false }).then(function (rep) {
        if (rep && rep.reessayer && n < 3) return new Promise(function (ok) { setTimeout(ok, 2500); }).then(function () { return essai(n + 1); });
        return rep;
      });
    }
    return essai(1).then(function (rep) {
      AMX.verifier(rep, 'Dossier non enregistré');
      if (!rep.dossier) throw new Error('Le script n\'est pas à jour : déployez Renouvellement.gs.');
      poser(String(c.compagnie || '').toUpperCase(), rep.dossier);
      return rep.dossier;
    });
  }

  /** Le véhicule proposé tel qu'Équité le calcule pour ce client (jamais le client lui-même). */
  function propositionDe(r) {
    var n = r.neuf || {}, v = n.v || {}, p = r.programme && !r.programme.manquant ? r.programme : null;
    if (!r.neuf && !r.proposition) return null;
    return {
      vehicule: r.proposition ? r.proposition.vehicule : [n.annee, v.marque || r.compte.marque, n.modele, n.version].filter(Boolean).join(' '),
      vin: n.vin || '', stock: v.stock || '', etat: n.etat || '', prix: n.prix || null,
      paiement: r.mensualite, ecart: r.ecart, terme: p ? p.terme : (r.proposition ? r.proposition.terme : null), taux: p ? p.taux : (r.proposition ? r.proposition.taux : null), kmAn: p ? p.kmAn : null,
      type: p ? p.type : (r.location ? 'location' : 'financement'),
      programme: p && AMX.equite.texteProgramme ? AMX.equite.texteProgramme(r) : '',
      equite: r.equite, valeur: r.valeur, dette: r.solde
    };
  }

  /* 9 déc. — Maxime : « est-ce que le système fait le comparable de racheter une location vs le nombre de paiements restant à
     absorber, pour avoir le meilleur scénario ? ». Deux scénarios, sur les chiffres qu'Équité a déjà (valeur OpenLane, dette du
     jour, paiement, échéance) : SORTIR MAINTENANT (l'équité d'aujourd'hui part dans la transaction) ou FINIR LE CONTRAT (les
     paiements qui restent, puis l'équité à l'échéance). La valeur baisse d'environ 1,5 % par mois (dépréciation mesurée sur nos
     évaluations et l'encan, Marché par région, 17 nov.). Une estimation pour orienter la discussion, jamais une offre au client. */
  var DEP_MOIS = 0.015;
  function scenarioDe(r) {
    var c = r.compte || {}, V = r.valeur, B = r.solde, n = r.dette && r.dette.n, P = r.paiement;
    if (V === null || V === undefined || B === null || B === undefined || !n || !P) return { verdict: 'inconnu', raison: V === null || V === undefined ? 'pas encore de valeur OpenLane' : 'dette, échéance ou paiement inconnu' };
    var E0 = V - B, Vn = V * Math.pow(1 - DEP_MOIS, n), reste = Math.round(n * P), o = { E0: Math.round(E0), n: n, paiement: P, reste: reste, Vn: Math.round(Vn), location: !!r.location };
    if (r.anticipeeZero) { o.verdict = 'maintenant'; o.titre = 'Sortir maintenant'; o.pourquoi = 'Location anticipée de Hyundai : Hyundai reprend le véhicule et absorbe l\'équité négative.'; return o; }
    if (r.location) {
      var R = r.soldeEcheance !== null && r.soldeEcheance !== undefined ? r.soldeEcheance : nombreR(c.residuel);
      if (R === null) return { verdict: 'inconnu', raison: 'valeur résiduelle inconnue' };
      o.Eech = Math.round(Vn - R);
      var garde = Math.max(o.Eech, 0);   /* une location se rend : une équité négative à l'échéance n'est pas payée (hors km et usure) */
      o.gain = Math.round(garde - E0);
      if (E0 >= 0 && E0 >= garde - 500) { o.verdict = 'maintenant'; o.titre = 'Sortir maintenant'; o.pourquoi = 'Il a déjà ' + fmt$(E0) + ' d\'équité ; attendre l\'échéance ne lui rapporte pas plus (environ ' + fmt$(garde) + ').'; }
      else if (E0 < 0 && o.gain > 0) { o.verdict = 'attendre'; o.titre = 'Finir la location (' + n + ' mois)'; o.pourquoi = 'Sortir maintenant coûte ' + fmt$(-E0) + ' (équité négative ajoutée au nouveau contrat). En finissant ses ' + n + ' paiements (' + fmt$(reste) + ' en tout), il rend le véhicule' + (o.Eech > 0 ? ' avec environ ' + fmt$(o.Eech) + ' d\'équité' : ' sans rien devoir (hors km et usure)') + '.'; }
      else { o.verdict = 'maintenant'; o.titre = 'Sortir maintenant'; o.pourquoi = 'Attendre ne lui rapporte rien de plus : son équité baisse avec la valeur du véhicule.'; }
      if (E0 < 0 && o.verdict === 'attendre') { var k = moisVersZero(r, V, B, P, n, true, R); if (k) { o.k = k; o.pourquoi += ' Son équité devrait redevenir nulle dans environ ' + k + ' mois : un bon moment pour le rappeler.'; } }
      return o;
    }
    /* Financement : la dette baisse à chaque paiement, la valeur aussi. On cherche le mois où l'équité redevient positive. */
    if (E0 >= 0) { o.verdict = 'maintenant'; o.titre = 'Sortir maintenant'; o.pourquoi = 'Il a ' + fmt$(E0) + ' d\'équité aujourd\'hui ; elle sert de comptant sur le nouveau véhicule.'; return o; }
    var k2 = moisVersZero(r, V, B, P, n, false);
    o.k = k2;
    if (k2 && k2 < n) { o.verdict = 'attendre'; o.titre = 'Attendre environ ' + k2 + ' mois'; o.pourquoi = 'Sortir maintenant coûte ' + fmt$(-E0) + '. Avec ses paiements, sa dette baisse plus vite que la valeur : son équité devrait redevenir nulle dans environ ' + k2 + ' mois.'; }
    else { o.verdict = 'echeance'; o.titre = 'Attendre la fin du financement'; o.pourquoi = 'Sortir maintenant coûte ' + fmt$(-E0) + ' et la dette ne rattrape pas la valeur avant la fin (' + n + ' mois, ' + fmt$(reste) + ' de paiements).'; }
    return o;
  }
  function nombreR(x) { var v = parseFloat(String(x === null || x === undefined ? '' : x).replace(/[^0-9.\-]/g, '')); return isNaN(v) ? null : v; }
  /** Premier mois où valeur projetée − dette ≥ 0 (dette amortie au taux du contrat ; location : résiduel + paiements qui restent). */
  function moisVersZero(r, V, B, P, n, loc, R) {
    var t = r.dette && r.dette.taux, i = t && t > 0 && t < 40 ? t / 1200 : 0;
    for (var k = 1; k <= Math.min(n, 96); k++) {
      var Vk = V * Math.pow(1 - DEP_MOIS, k), Bk;
      if (loc) Bk = R + (B - R) * (n - k) / n;
      else Bk = i ? B * Math.pow(1 + i, k) - P * (Math.pow(1 + i, k) - 1) / i : B - k * P;
      if (Vk - Math.max(Bk, 0) >= 0) return k;
    }
    return null;
  }
  function blocScenario(r) {
    var o = scenarioDe(r), b = h('div.rnv-scen' + (o.verdict ? '.' + o.verdict : ''));
    b.appendChild(h('h4', { text: 'Sortir maintenant ou finir le contrat ?' }));
    if (o.verdict === 'inconnu') { b.appendChild(h('p.sous', { text: 'Pas de comparaison : ' + o.raison + '.' })); return b; }
    b.appendChild(h('div.rnv-scen-v', { text: o.titre }));
    b.appendChild(h('p', { text: o.pourquoi }));
    var t = h('table.rnv-scen-t', [h('tbody', [
      h('tr', [h('th', { text: '' }), h('th', { text: 'Maintenant' }), h('th', { text: o.location ? 'À l\'échéance (' + o.n + ' mois)' : 'Dans ' + o.n + ' mois (fin)' })]),
      h('tr', [h('td', { text: 'Valeur du véhicule' }), h('td', { text: fmt$(r.valeur) }), h('td', { text: '≈ ' + fmt$(o.Vn) })]),
      h('tr', [h('td', { text: 'Dette' }), h('td', { text: fmt$(r.solde) }), h('td', { text: o.location ? fmt$(r.soldeEcheance) + ' (résiduel)' : '0 $' })]),
      h('tr', [h('td', { text: 'Équité' }), h('td', { text: fmt$(o.E0) }), h('td', { text: o.location ? fmt$(o.Eech) + (o.Eech < 0 ? ' (il rend le véhicule)' : '') : '≈ ' + fmt$(o.Vn) })]),
      h('tr', [h('td', { text: 'Paiements à faire d\'ici là' }), h('td', { text: '—' }), h('td', { text: o.n + ' × ' + fmt$(o.paiement) + ' = ' + fmt$(o.reste) })])
    ])]);
    b.appendChild(t);
    b.appendChild(h('p.sous', { text: 'Estimation : valeur qui baisse d\'environ 1,5 % par mois, sans les frais de km et d\'usure. Pour orienter la discussion, pas pour le client.' }));
    return b;
  }

  /* 9 déc. — Maxime : « est-ce qu'on peut voir les chiffres de vente originaux ? ». La vente de ce NIV au Livre des ventes
     (?venteVin=, montants selon les droits de la personne), la plus proche de la date du contrat (6 mois au plus). */
  function blocVenteOrigine(r) {
    var c = r.compte || {}, vin = String(c.vin || '').toUpperCase(), b = h('div.rnv-vente', [h('h4', { text: 'Vente d\'origine (Livre des ventes)' })]);
    var corps = h('p.sous', { text: vin.length >= 8 ? 'Lecture du Livre des ventes…' : 'NIV inconnu : pas de vente à retrouver.' }); b.appendChild(corps);
    if (vin.length < 8) return b;
    AMX.get({ venteVin: vin }, { essais: 2, delai: 60000, discret: true }).then(function (d) {
      var ref = String(c.dateContrat || '').slice(0, 10), refMs = ref ? Date.parse(ref) : NaN;
      var l = ((d && d.ventes) || []).filter(function (v) { return v.statut !== 'annulee' && v.type !== 'wholesale'; })
        .map(function (v) { return { v: v, ecart: isNaN(refMs) ? 0 : Math.abs(Date.parse(String(v.dateVente || v.dateLivraison || '').slice(0, 10)) - refMs) }; })
        .filter(function (x) { return isNaN(refMs) || x.ecart <= 183 * 864e5; })
        .sort(function (a, b) { return a.ecart - b.ecart; });
      AMX.vider(b); b.appendChild(h('h4', { text: 'Vente d\'origine (Livre des ventes)' }));
      if (!l.length) { b.appendChild(h('p.sous', { text: 'Pas trouvée au Livre des ventes (le livre commence en 2023 chez BMW, en 2026 chez VW et Hyundai), ou vendue par une autre concession.' })); return; }
      var v = l[0].v, ligne = function (lib, val) { if (val === null || val === undefined || val === '') return; b.appendChild(h('div.rnv-vl', [h('span', { text: lib }), h('strong', { text: val })])); };
      var m = function (x) { return x === null || x === undefined || x === '' ? '' : fmt$(x); };
      ligne('Vendue le', v.dateVente ? AMX.fmtDate(v.dateVente) : ''); ligne('Livrée le', v.dateLivraison ? AMX.fmtDate(v.dateLivraison) : '');
      ligne('Véhicule', [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ') + (v.stock ? ' · # ' + v.stock : ''));
      ligne('Représentant', v.conseiller); ligne('Directeur commercial', v.directeur); ligne('Mode de paiement', v.paiement);
      if (v.montantsMasques) b.appendChild(h('p.sous', { text: 'Montants réservés à la direction.' }));
      else {
        ligne('Prix de vente', m(v.prixVente));
        var fr = v.profitReel !== null && v.profitReel !== undefined && v.profitReel !== '' ? v.profitReel : v.profitPrevu, fi = v.profitFIReel !== null && v.profitFIReel !== undefined && v.profitFIReel !== '' ? v.profitFIReel : v.profitFIPrevu;
        ligne('Profit front' + (fr === v.profitReel ? ' (comptable)' : ' (estimé)'), m(fr)); ligne('Profit F&I' + (fi === v.profitFIReel ? ' (comptable)' : ' (estimé)'), m(fi));
      }
      if (v.echangeModele || v.echangeValeur) ligne('Échange', [v.echangeModele, v.montantsMasques ? '' : m(v.echangeValeur)].filter(Boolean).join(' · '));
      if (v.id) b.appendChild(h('a.btn.petit.fantome', { href: AMX.lien('vente', 'ventes', { id: v.id }), text: 'Ouvrir la vente ' + v.id }));
    }, function (e) { corps.textContent = 'Livre des ventes illisible : ' + AMX.erreurTexte(e); });
    return b;
  }

  /** La cellule de la rangée d'Équité : bouton du dossier + statut. */
  function cellule(vue, r) {
    var cie = vue.cie;
    if (!DONNEES[cie || '*'] && !PROMESSES[cie || '*'] && !vue.__rnvDemande) {
      vue.__rnvDemande = true;
      charger(cie).then(function () { if (!vue.detruit && vue.planifierRendu) vue.planifierRendu(0); }).catch(function (e) { vue.__rnvErreur = AMX.erreurTexte(e); });
    }
    var d = dossierDe(cie, r);
    var st = d ? d.statut : '';
    var titre = d ? 'Dossier de renouvellement : ' + STATUTS[st] + (d.assigneNom ? '\nAssigné à ' + d.assigneNom : '') + (d.levier ? '\nLevier : ' + LEVIERS[d.levier] : '') + (d.prochaineLe ? '\nProchaine tâche le ' + AMX.fmtDate(d.prochaineLe) + (d.prochaineTexte ? ' : ' + d.prochaineTexte : '') : '') + (d.propositions && d.propositions.length ? '\n' + d.propositions.length + ' véhicule(s) proposé(s)' : '') : 'Ouvrir un dossier de renouvellement';
    var retard = d && d.prochaineLe && d.prochaineLe < AMX.dateIso(new Date()) && ['ouvert', 'attente'].indexOf(st) >= 0;
    return h('button.rnv-btn' + (d ? '.' + TONS[st] : '') + (retard ? '.retard' : ''), {
      type: 'button', title: titre,
      text: d ? 'Renouv. : ' + STATUTS[st] + (d.assigneNom ? ' · ' + nomCourt(d.assigneNom) : '') + (retard ? ' ⏰' : '') : '+ Renouvellement',
      onclick: function (ev) {
        ev.stopPropagation();
        var bt = ev.currentTarget;
        if (bt.__rnvOuvre) return;   /* un 2e clic pendant le chargement n'ouvre pas une 2e fenêtre */
        bt.__rnvOuvre = true; var avant = bt.textContent; bt.textContent = 'Ouverture…'; bt.disabled = true;
        ouvrir(vue, r).then(function () { bt.__rnvOuvre = false; bt.textContent = avant; bt.disabled = false; });
      }
    });
  }

  function ouvrir(vue, r) {
    var cie = vue.cie, c = r.compte;
    return Promise.all([charger(cie), AMX.equite.crm ? AMX.equite.crm(String(c.compagnie || cie || '').toUpperCase()).catch(function () { return null; }) : Promise.resolve(null)]).then(function (res) {
      var info = res[0], crm = res[1];
      var d = dossierDe(cie, r) || { statut: 'ouvert', propositions: [], commentaires: [] };
      var reps = (crm && crm.reps) || [];
      var nouveau = !dossierDe(cie, r);
      var corps = h('div.rnv');
      var selSt = h('select.saisie', Object.keys(STATUTS).map(function (k) {
        var o = h('option', { value: k, text: STATUTS[k] });
        if ((info.statutsDirection || []).indexOf(k) >= 0 && !info.peutDiriger) o.disabled = true;
        return o;
      }));
      selSt.value = d.statut || 'ouvert';
      var raison = h('input.saisie', { type: 'text', placeholder: 'Raison (obligatoire pour Perdu ou Exclu)', value: d.raison || '' });
      var optReps = [h('option', { value: '', text: '— Personne —' })].concat(reps.map(function (x) { return h('option', { value: x.courriel, text: x.nom + (x.role && x.role !== 'vendeur' ? ' (' + x.role.replace('_', ' ') + ')' : '') }); }));
      var selA = h('select.saisie', optReps); selA.value = d.assigne || '';
      if (!info.peutDiriger) selA.disabled = true;
      var selD = h('select.saisie', [h('option', { value: '', text: '— Choisir le directeur —' })].concat(reps.filter(function (x) { return x.role !== 'vendeur' && x.role !== 'bdc'; }).map(function (x) { return h('option', { value: x.courriel, text: x.nom }); })));
      selD.value = d.directeur || '';
      if (!info.peutDiriger) selD.disabled = true;
      var selL = h('select.saisie', Object.keys(LEVIERS).map(function (k) { return h('option', { value: k, text: LEVIERS[k] }); })); selL.value = d.levier || '';
      var dateT = h('input.saisie', { type: 'date', value: d.prochaineLe || '' });
      var texteT = h('input.saisie', { type: 'text', placeholder: 'Prochaine tâche : rappeler, rendez-vous, envoyer l\'offre…', value: d.prochaineTexte || '' });
      var comm = h('textarea.saisie', { placeholder: 'Commentaire (facultatif)' });
      var caseC = h('input', { type: 'checkbox' });

      /* Véhicules proposés */
      var boiteP = h('div.rnv-props');
      function dessinerProps(liste) {
        boiteP.innerHTML = '';
        if (!liste.length) boiteP.appendChild(h('p.sous', { text: 'Aucun véhicule proposé.' }));
        liste.forEach(function (p, i) {
          boiteP.appendChild(h('div.rnv-prop' + (p.retenue ? '.retenue' : ''), [
            h('div.rnv-prop-t', [h('strong', { text: p.vehicule || '—' }), p.retenue ? h('span.puce.rnv-ret', { text: 'Retenu' }) : null]),
            h('div.sous', { text: [p.paiement !== null ? fmt$(p.paiement) + ' / mois' + (p.ecart !== null && p.ecart !== undefined ? ' (' + (p.ecart >= 0 ? '+' : '') + fmt$(p.ecart) + ')' : '') : 'paiement à calculer', p.type === 'location' ? 'location' : 'financement', p.terme ? p.terme + ' mois' : '', p.taux !== null && p.taux !== undefined ? String(p.taux).replace('.', ',') + ' %' : '', p.prix ? 'prix ' + fmt$(p.prix) : '', p.stock ? '# ' + p.stock : ''].filter(Boolean).join(' · ') }),
            p.programme ? h('div.sous', { text: p.programme }) : null,
            h('div.rnv-prop-b', [
              p.retenue ? null : h('button.btn.petit', { type: 'button', text: 'Retenir', onclick: function () { geste({ retenir: i }); } }),
              h('button.btn.petit.fantome', { type: 'button', text: 'Retirer', onclick: function () { geste({ retirerProposition: i }); } })
            ])
          ]));
        });
        var prop = propositionDe(r);
        if (liste.length < (info.propMax || 3)) {
          boiteP.appendChild(h('button.btn.petit', { type: 'button', disabled: !prop, text: prop ? '+ Proposer : ' + prop.vehicule + (prop.paiement !== null ? ' — ' + fmt$(prop.paiement) + ' / mois' : '') : 'Aucun neuf calculé pour ce client',
            title: 'Garde le véhicule et la mensualité qu\'Équité calcule en ce moment. Pour proposer une autre version, utilisez « Changer la version » dans la liste, puis revenez ici.',
            onclick: function () { geste({ ajouterProposition: prop }); } }));
        }
      }
      dessinerProps(d.propositions || []);
      function geste(champs) {
        envoyer(r, champs).then(function (nd) { d = nd; dessinerProps(nd.propositions || []); dessinerComms(nd.commentaires || []); vue.planifierRendu && vue.planifierRendu(0); })
          .catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
      }

      var boiteC = h('div.rnv-comms');
      function dessinerComms(liste) {
        boiteC.innerHTML = '';
        liste.slice(0, 12).forEach(function (x) { boiteC.appendChild(h('div.rnv-comm', [h('span.sous', { text: AMX.fmtDateCourte(x.le) + ' · ' + nomCourt(x.parNom || x.par) + ' — ' }), h('span', { text: x.texte })])); });
      }
      dessinerComms(d.commentaires || []);

      var champ = function (lib, el) { return h('label.champ', [h('span', { text: lib }), el]); };
      corps.appendChild(h('p.sous', { text: [AMX.equite && c ? [c.annee, c.marque, c.modele].filter(Boolean).join(' ') : '', c.echeance ? 'échéance ' + AMX.fmtDate(c.echeance) : '', r.equite !== null && r.equite !== undefined ? 'équité ' + fmt$(r.equite) : ''].filter(Boolean).join(' · ') }));
      corps.appendChild(blocScenario(r));
      corps.appendChild(blocVenteOrigine(r));
      corps.appendChild(h('div.rnv-grille', [champ('Statut', selSt), champ('Levier retenu', selL), champ('Représentant', selA), champ('Directeur de renouvellement', selD), champ('Prochaine tâche le', dateT), champ('Quoi faire', texteT)]));
      corps.appendChild(raison);
      corps.appendChild(champ('Commentaire', comm));
      corps.appendChild(h('label.rnv-case', [caseC, ' J\'ai parlé au client aujourd\'hui (contact)']));
      if (d.dernierContactLe) corps.appendChild(h('p.sous', { text: 'Dernier contact : ' + AMX.fmtDate(d.dernierContactLe) + (d.dernierContactPar ? ' par ' + nomCourt(d.dernierContactPar) : '') }));
      corps.appendChild(h('h4', { text: 'Véhicules proposés (' + (info.propMax || 3) + ' au plus)' }));
      corps.appendChild(boiteP);
      corps.appendChild(h('h4', { text: 'Historique' }));
      corps.appendChild(boiteC);
      if (!info.peutDiriger) corps.appendChild(h('p.sous', { text: 'Seul un directeur peut mettre un dossier Exclu, Vendu ou Racheté, ou l\'assigner à quelqu\'un d\'autre.' }));

      AMX.modale({
        titre: 'Renouvellement — ' + ([c.prenom, c.nom].filter(Boolean).join(' ') || c.compte), corps: corps, large: true, classe: 'rnv-voile',
        boutons: [
          { texte: nouveau ? 'Ouvrir le dossier' : 'Enregistrer', classe: 'btn primaire', action: function (fermer, btn) {
            var champs = { statut: selSt.value, levier: selL.value, prochaineLe: dateT.value, prochaineTexte: texteT.value, raison: raison.value };
            if (info.peutDiriger) { champs.assigne = selA.value; champs.directeur = selD.value; }
            if (comm.value.trim()) champs.commentaire = comm.value.trim();
            if (caseC.checked) champs.contact = true;
            if ((champs.statut === 'perdu' || champs.statut === 'exclu') && !raison.value.trim()) { AMX.toast('Donnez la raison.', 'erreur'); return false; }
            /* 9 déc. : la fenêtre reste ouverte tant que ce n'est pas enregistré (avant : fermée tout de suite, l'erreur passait inaperçue). */
            if (btn) { btn.disabled = true; btn.textContent = 'Enregistrement…'; }
            return envoyer(r, champs).then(function () { AMX.toast('Dossier enregistré.', 'ok'); vue.planifierRendu && vue.planifierRendu(0); return true; })
              .catch(function (e) { AMX.toast('Dossier NON enregistré — ' + AMX.erreurTexte(e), 'erreur'); if (btn) { btn.disabled = false; btn.textContent = nouveau ? 'Ouvrir le dossier' : 'Enregistrer'; } return false; });
          } },
          { texte: 'Fermer', action: function () { return true; } }
        ]
      });
    }).catch(function (e) { AMX.toast('Renouvellement — ' + AMX.erreurTexte(e), 'erreur'); });
  }

  /** Pour les filtres d'Équité : le statut du dossier d'un client ('' = pas de dossier). */
  function statutDe(cie, r) { var d = dossierDe(cie, r); return d ? d.statut : ''; }
  /* 9 déc. (étape 3) : « à faire » = dossier ouvert ou en attente dont la prochaine tâche est aujourd'hui ou passée. */
  function aFaireDossier(d, auj) { return !!(d && d.prochaineLe && d.prochaineLe <= auj && ['ouvert', 'attente'].indexOf(d.statut) >= 0); }
  function moi() { return String((AMX.session && AMX.session.courriel) || '').toLowerCase(); }
  function aMoi(d) { var m = moi(); return !!(d && m && (String(d.assigne || '').toLowerCase() === m || String(d.directeur || '').toLowerCase() === m)); }
  function correspond(cie, r, quoi) {
    var d = dossierDe(cie, r); if (!d || ['ouvert', 'attente'].indexOf(d.statut) < 0) return false;
    if (quoi === 'rnvRetard') return aFaireDossier(d, AMX.dateIso(new Date()));
    if (quoi === 'rnvMoi') return aMoi(d);
    return true;
  }
  /** Pour l'Accueil : les tâches de renouvellement d'aujourd'hui ou en retard ({ n, moi, retard, cies }). */
  function aFaire(cie) {
    var x = DONNEES[cie || '*'] || DONNEES['*']; if (!x || !x.d.dossiers) return null;
    var auj = AMX.dateIso(new Date()), out = { n: 0, moi: 0, retard: 0, cies: {} };
    Object.keys(x.d.dossiers).forEach(function (k) {
      var d = x.d.dossiers[k]; if (cie && d.compagnie !== cie) return; if (!aFaireDossier(d, auj)) return;
      out.n++; if (aMoi(d)) out.moi++; if (d.prochaineLe < auj) out.retard++; out.cies[d.compagnie] = (out.cies[d.compagnie] || 0) + 1;
    });
    return out;
  }
  function retardDe(cie, r) { var d = dossierDe(cie, r); return !!(d && d.prochaineLe && d.prochaineLe < AMX.dateIso(new Date()) && ['ouvert', 'attente'].indexOf(d.statut) >= 0); }

  (function css() {
    if (document.getElementById('css-rnv')) return;
    var s = document.createElement('style'); s.id = 'css-rnv';
    s.textContent = [
      '.rnv-btn { display: block; margin-top: 6px; padding: 5px 10px; border-radius: 999px; border: 1px solid #1A64BF; background: #fff; color: #1A64BF; font-weight: 600; font-size: 13px; cursor: pointer; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }',
      '.rnv-btn.bleu { border: 0; background: #E3EEFB; color: #1A64BF; } .rnv-btn.ambre { border: 0; background: #FFF4E0; color: #955F10; } .rnv-btn.vert { border: 0; background: #E3F4EA; color: #0B6B35; } .rnv-btn.rouge { border: 0; background: #FDE2E2; color: #B42318; } .rnv-btn.gris { border: 0; background: #EEF0F3; color: #4B5563; } .rnv-btn.retard { box-shadow: 0 0 0 2px #B42318 inset; }',
      '.rnv-grille { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; margin: 8px 0; } @media (max-width: 640px) { .rnv-grille { grid-template-columns: 1fr; } }',
      '.rnv .champ { display: flex; flex-direction: column; gap: 4px; margin: 0; } .rnv .champ > span { font-size: 13px; color: var(--encre-3, #4B5563); } .rnv textarea { min-height: 60px; width: 100%; } .rnv > input.saisie { width: 100%; margin-bottom: 8px; }',
      '.rnv-case { display: flex; gap: 8px; align-items: center; margin: 8px 0; } .rnv h4 { margin: 14px 0 6px; font-size: 15px; }',
      '.rnv-prop { border: 1px solid var(--ligne, #dde); border-radius: 10px; padding: 8px 10px; margin-bottom: 8px; } .rnv-prop.retenue { border-color: #008840; background: #F3FBF6; }',
      '.rnv-prop-t { display: flex; gap: 8px; align-items: center; justify-content: space-between; } .rnv-prop-b { display: flex; gap: 6px; margin-top: 6px; } .puce.rnv-ret { background: #008840; color: #fff; }',
      '.rnv-scen { border: 1px solid var(--ligne, #dde); border-radius: 10px; padding: 10px 12px; margin: 10px 0; } .rnv-scen.maintenant { border-color: #008840; background: #F3FBF6; } .rnv-scen.attendre, .rnv-scen.echeance { border-color: #E0A030; background: #FFF9EC; } .rnv-scen h4 { margin: 0 0 4px; } .rnv-scen-v { font-size: 18px; font-weight: 700; margin-bottom: 4px; } .rnv-scen p { margin: 4px 0; font-size: 14px; }',
      '.rnv-scen-t { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 6px; } .rnv-scen-t th, .rnv-scen-t td { padding: 4px 6px; border-bottom: 1px solid var(--ligne, #eef); text-align: right; } .rnv-scen-t th:first-child, .rnv-scen-t td:first-child { text-align: left; }',
      '.rnv-vente { margin: 10px 0; } .rnv-vl { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; border-bottom: 1px solid var(--ligne, #eef); font-size: 14px; } .rnv-vente .btn { margin-top: 6px; }',
      '.rnv-comms { max-height: 180px; overflow: auto; font-size: 13px; } .rnv-comm { padding: 4px 0; border-bottom: 1px solid var(--ligne, #eef); }'
    ].join('\n');
    document.head.appendChild(s);
  })();

  AMX.renouvellement = { charger: charger, cellule: cellule, ouvrir: ouvrir, dossierDe: dossierDe, statutDe: statutDe, retardDe: retardDe, correspond: correspond, aFaire: aFaire, scenarioDe: scenarioDe, STATUTS: STATUTS, LEVIERS: LEVIERS,
    vider: function () { DONNEES = {}; PROMESSES = {}; } };
})();
