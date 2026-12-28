/* =========================================================================
   Inventaire › Évaluations › Demandes — le représentant demande, l'évaluateur évalue (27 octobre 2026)

   Maxime : « l'envoi des évaluations à des évaluateurs par des représentants doit être simple et chacun doit avoir son
   propre board d'évaluation pour ne pas se perdre dans toutes les évaluations ; une évaluation non faite pourrait être
   rouge pâle et quand c'est fait, vert ». Choix du 27 oct. : le représentant choisit l'évaluateur (ou « Premier
   disponible ») ; courriel et texto à l'évaluateur à l'envoi ; courriel au représentant quand la valeur est donnée ;
   photos facultatives (elles vont au NIV, comme celles de l'évaluation).

   Suivi refait le même jour (« va voir ce qui existe sur le web, c'est pas super ») — repris d'ACV Max, vAuto Appraisal
   Workflow, Lotlinx, TradePending, MAX Digital :
     - quatre vues : À évaluer (l'évaluateur), Mes demandes (le représentant), Tableau (colonnes À prendre → En
       évaluation → Valeur donnée → Conclues, plein écran pour un écran au bureau) et Statistiques (délais, % sous
       15 minutes, taux d'achat par évaluateur et par représentant, raisons de perte) ;
     - un chronomètre sur chaque demande ouverte : à prendre dans les 3 minutes, ambre à 10, rouge à 15 ;
     - la disponibilité des évaluateurs (disponible / occupé / absent) — « Premier disponible » saute les absents ;
     - la valeur vaut 7 jours (ensuite « échue », réévaluer) ;
     - le résultat : présentée, achetée, perdue (avec la raison) — pris d'office du suivi de l'évaluation ;
     - un fil de messages et « info demandée » (l'évaluateur pose une question) : dans ScanAutomax seulement, aucun
       courriel ni texto de plus ;
     - réévaluer = une nouvelle demande liée à l'ancienne.

   Serveur : DemandesEval.gs — GET ?evalDemandes=1, POST evalDemander / evalDemandeAction (op : prendre, reassigner,
   relancer, annuler, faite, issue, message, reevaluer, presence). L'état se lit dans les évaluations : faite =
   évaluation ENREGISTRÉE après l'envoi ; en cours = prise ou analysée ; à faire = rien encore.

   AMX.evalDemandes : charger, enCache, demander(prefill), aFairePourMoi(cie), pretesPourMoi(cie),
   questionsPourMoi(cie), prendre(id), faite(id), message(id, texte, info), ouvrirFil(id). La page d'évaluation lit
   ?demande= (evaluation.js) : bandeau, km et client préremplis, « prise » à l'ouverture, « faite » après l'enregistrement.

   Circuit du directeur (2 nov.) — Maxime : « le mécanisme d'évaluation qui débute par un représentant doit après être
   approuvé par un directeur, après il doit être envoyé aux évaluateurs (par texto), l'évaluation va ensuite au directeur
   qui confirme le montant et après c'est envoyé au représentant ; la demande d'évaluation doit être séparée du module
   d'évaluation car le représentant ne doit pas voir l'analyse ». Deux états de plus : « approbation » (la direction
   approuve et choisit l'évaluateur, ou refuse) et « aconfirmer » (la direction confirme ou ajuste le montant, ou renvoie
   l'évaluation à l'évaluateur). Vue « Direction » (À approuver / À confirmer) pour le DG et la direction des ventes
   (moi.diriger). Le représentant a son portail, Vente › Évaluations demandées (section evalPortail, même code en mode
   portail) : ses demandes seulement, sans lien vers l'évaluation, le montant une fois confirmé.

   Plusieurs évaluateurs (4 nov.) — Maxime : « on doit pouvoir envoyer à plus d'une personne » ; « le premier qui le
   prend » ; « le directeur ou les évaluateurs peuvent transférer l'évaluation même s'ils l'ont prise » ; la direction des
   ventes approuve et confirme sans évaluer. choixEvaluateurs() (Premier disponible, Tous les présents, ou une ou plusieurs
   personnes) sert à l'envoi par la direction, à l'approbation et au transfert (op transferer { evaluateurs }). Une demande
   prise par quelqu'un d'autre montre « Prise par … » et ne s'évalue plus ici : on la transfère.
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, I = AMX.icones;
  var SCRIPT_PAS_A_JOUR = 'Le script n\'est pas à jour : déployez une nouvelle version (DemandesEval.gs).';
  var PRESENCES = { disponible: 'Disponible', occupe: 'Occupé', absent: 'Absent' };
  var TON_PRESENCE = { disponible: 'vert', occupe: 'ambre', absent: 'gris' };
  var ISSUES = { presentee: 'Présentée au client', achetee: 'Achetée', perdue: 'Perdue' };
  var RAISONS_DEFAUT = ['Écart de prix avec le client', 'Le client garde son véhicule', 'Vendu ailleurs (privé ou autre concession)', 'Pas de vente chez nous', 'Véhicule en trop mauvais état', 'Autre'];

  /* ------------------------------ Données ------------------------------ */
  var cache = { rep: null, quand: 0, promesse: null };
  function annoncer() {
    try { document.dispatchEvent(new CustomEvent('amx:evalDemandes')); } catch (e) {}
    if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre();
  }
  /* 17 nov. (soir, vitesse — Marc-André SAA3D295DE0) : la liste est gardée sur l'appareil (IndexedDB, effacée à la déconnexion)
     et s'affiche TOUT DE SUITE à l'ouverture, puis la réponse du serveur la remplace (≈ 5 s). Le serveur reste la vérité : une
     copie n'ouvre jamais d'elle-même une fiche (ficheDemandee attend la vraie réponse) et un geste part toujours au serveur. */
  var COPIE_CLE = 'eval_demandes', COPIE_MAX = 3 * 86400000, copieLue = false;
  function lireCopie() {
    if (copieLue || cache.rep || !AMX.cacheLocal || !AMX.cacheLocal.lireGz) return;
    copieLue = true;
    var courriel = (AMX.session && AMX.session.courriel) || '';
    AMX.cacheLocal.lireGz(COPIE_CLE, COPIE_MAX).then(function (o) {
      var d = o && o.donnees;
      if (!d || !Array.isArray(d.demandes) || cache.rep || d.__courriel !== courriel) return;
      cache.rep = d; cache.quand = 0; cache.copieLe = o.quand;   // quand = 0 : la prochaine lecture va au serveur
      annoncer();
    }).catch(function () {});
  }
  function ecrireCopie(d) {
    try { if (AMX.cacheLocal && AMX.cacheLocal.ecrireGz) AMX.cacheLocal.ecrireGz(COPIE_CLE, Object.assign({}, d, { __courriel: (AMX.session && AMX.session.courriel) || '' })); } catch (e) {}
  }
  function charger(force) {
    if (!force && cache.rep && cache.quand && Date.now() - cache.quand < AMX.dureeCopie(30000)) return Promise.resolve(cache.rep);
    if (cache.promesse) return cache.promesse;
    lireCopie();
    cache.promesse = AMX.get({ evalDemandes: 1 }, { secours: false }).then(function (d) {
      cache.promesse = null;
      if (!d || !Array.isArray(d.demandes)) throw new Error((d && d.erreur) || SCRIPT_PAS_A_JOUR);
      cache.rep = d; cache.quand = Date.now(); cache.copieLe = 0;
      ecrireCopie(d);
      annoncer();
      return d;
    }, function (e) { cache.promesse = null; throw e; });
    return cache.promesse;
  }
  /* 17 nov. (soir, vitesse) : les demandes qui vous attendent sont préparées d'avance pendant que la liste est affichée —
     évaluation, décodage et fiche d'achat lus en arrière-plan (3 demandes au plus, une fois par 10 min chacune). Au clic sur
     « Prendre et évaluer », la page d'évaluation les reprend (AMX.evaluationPrecharger, evaluation.js) au lieu de les relire. */
  var PRE_FAITS = {};
  function preparerMesDemandes() {
    if (!AMX.evaluationPrecharger || document.hidden) return;
    var d = cache.rep; if (!d || !cache.quand) return;
    var maintenant = Date.now(), n = 0;
    d.demandes.forEach(function (x) {
      if (n >= 3 || !x.vin || String(x.vin).length !== 17 || !x.pourMoi) return;   // pourMoi : à moi, ou prise par moi (DEV_aQui_)
      if (!(x.etat === 'afaire' || x.etat === 'encours')) return;
      if (PRE_FAITS[x.vin] && maintenant - PRE_FAITS[x.vin] < 600000) return;
      PRE_FAITS[x.vin] = maintenant; n++;
      try { AMX.evaluationPrecharger(x.vin); } catch (e) {}
    });
  }
  function poser(demande, silencieux) {
    if (!cache.rep || !demande) return;
    var i = cache.rep.demandes.map(function (x) { return x.id; }).indexOf(demande.id);
    if (i >= 0) cache.rep.demandes[i] = demande; else cache.rep.demandes.unshift(demande);
    if (!silencieux) annoncer();
  }
  /* 18 déc. (S9B47BDB3F4, Eric Morin : « Le serveur est occupé : réessayez dans un instant ») : le serveur répond cela AVANT
     de toucher à quoi que ce soit (DEV_verrou_) — la page réessaie donc seule, deux fois, au lieu de laisser la personne recliquer. */
  var OCCUPE = /^Le serveur est occupé : réessayez/, ESSAIS_OCCUPE = 2, PAUSE_OCCUPE = 3000;
  function posterPatient(corps, reste) {
    var encore = function (texte) {
      if (!OCCUPE.test(texte || '') || reste <= 0) return null;
      AMX.toast('Le serveur est occupé : nouvel essai automatique, laissez la fenêtre ouverte…', 'attention', 6000);
      return new Promise(function (r) { setTimeout(r, PAUSE_OCCUPE); }).then(function () { return posterPatient(corps, reste - 1); });
    };
    return AMX.post(corps, { secours: false }).then(function (x) { return (x && x.ok === false && encore(x.erreur)) || x; },
      function (e) { var p = encore(e && e.message); if (p) return p; throw e; });
  }
  function action(id, op, extra) {
    return posterPatient(Object.assign({ action: 'evalDemandeAction', id: id, op: op }, extra || {}), ESSAIS_OCCUPE).then(function (x) {
      if (!x || x.refuse || x.ok === false) throw new Error((x && x.erreur) || 'Refusé');
      if (!x.demande) throw new Error(SCRIPT_PAS_A_JOUR);
      if (x.ancienne) poser(x.ancienne, true);
      poser(x.demande); return x;
    });
  }
  function reglages(d) {
    d = d || cache.rep || {};
    return { delai: d.delaiMin || 15, prise: d.priseMin || 3, alerte: d.alerteMin || 10, validite: d.validiteJ || 7, maxOuvertes: d.maxOuvertes || 3,
      raisons: (d.raisonsPerte && d.raisonsPerte.length) ? d.raisonsPerte : RAISONS_DEFAUT };
  }
  function estOuverte(x) { return x.etat === 'afaire' || x.etat === 'encours'; }
  function ouvertes(liste) { return liste.filter(estOuverte); }
  function aFairePourMoi(cie) { var d = cache.rep; if (!d) return null; return ouvertes(d.demandes).filter(function (x) { return x.pourMoi && (!cie || x.compagnie === cie); }); }
  function pretesPourMoi(cie) {
    var d = cache.rep; if (!d) return null;
    var depuis = Date.now() - 2 * 86400000;
    return d.demandes.filter(function (x) { return x.deMoi && x.etat === 'faite' && !x.issue && (!cie || x.compagnie === cie) && new Date(x.confirmeLe || x.faiteLe || x.creeLe).getTime() > depuis; });
  }
  function questionsPourMoi(cie) { var d = cache.rep; if (!d) return null; return d.demandes.filter(function (x) { return x.deMoi && x.infoDemandee && (!cie || x.compagnie === cie); }); }
  /* 2 nov. : ce qui attend la direction (DG, direction des ventes) */
  function aApprouver(cie) { var d = cache.rep; if (!d || !(d.moi || {}).diriger) return []; return d.demandes.filter(function (x) { return x.etat === 'approbation' && (!cie || x.compagnie === cie); }); }
  function aConfirmer(cie) { var d = cache.rep; if (!d || !(d.moi || {}).diriger) return []; return d.demandes.filter(function (x) { return x.etat === 'aconfirmer' && (!cie || x.compagnie === cie); }); }
  /* 10 nov. (Maxime) : une demande venue de Traction reste en rouge tant que la valeur n'est pas donnée (à approuver,
     à prendre ou en évaluation). Une fois la valeur donnée, montant à confirmer compris, elle reprend ses couleurs. */
  function tractionATraiter(x) { return !!x && x.source === 'traction' && (x.etat === 'approbation' || x.etat === 'afaire' || x.etat === 'encours'); }
  function tractionsATraiter(cie) { var d = cache.rep; if (!d) return null; return d.demandes.filter(function (x) { return tractionATraiter(x) && (!cie || x.compagnie === cie); }); }

  /* ------------------------------ Petits outils ------------------------------ */
  function nomCie(c) { return (AMX.COMPAGNIES_TOUTES && AMX.COMPAGNIES_TOUTES[c]) || c; }
  function duree(min) { if (min === null || min === undefined || min === '') return ''; min = Math.max(0, Math.round(min)); if (min < 60) return min + ' min'; var hres = Math.floor(min / 60); if (hres < 48) return hres + ' h' + (min % 60 ? ' ' + (min % 60 < 10 ? '0' : '') + (min % 60) : ''); return Math.round(hres / 24) + ' j'; }
  function argent(x) { return x === '' || x === null || x === undefined ? '' : AMX.fmtArgent(x); }
  function vinValide(v) { return /^[A-HJ-NPR-Z0-9]{17}$/.test(String(v || '').toUpperCase()); }
  function depuis(iso) { var t = new Date(iso).getTime(); return isFinite(t) ? Math.max(0, (Date.now() - t) / 60000) : 0; }
  function heure(iso) { var d = new Date(iso); if (!isFinite(d.getTime())) return ''; return d.getHours() + ' h ' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  function jour(iso) { var d = new Date(iso); if (!isFinite(d.getTime())) return ''; return d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }); }
  function quand(iso) { var d = new Date(iso); if (!isFinite(d.getTime())) return ''; return d.toDateString() === new Date().toDateString() ? heure(iso) : jour(iso) + ' ' + heure(iso); }
  function finDuJour() { var d = new Date(); d.setHours(23, 59, 0, 0); return d.toISOString(); }
  function mediane(l) { if (!l.length) return null; var s = l.slice().sort(function (a, b) { return a - b; }); return s[Math.floor(s.length / 2)]; }
  function pct(n, total) { return total ? Math.round(100 * n / total) + ' %' : '—'; }
  function pluriel(n, un, plus) { return n + ' ' + (n > 1 ? (plus || un + 's') : un); }

  /* 2 nov. (Maxime : « le vendeur remplit le détail de l'évaluation, les photos et tout ») : le représentant inscrit le client et
     l'état du véhicule dans sa demande — mêmes listes et mêmes clés que les cartes « Client et suivi » et « État du véhicule »
     de l'évaluation (AMX.evalListes, evaluation.js), qui s'en remplissent à l'ouverture. Rien sur le prix. */
  function listesEval() { return AMX.evalListes || null; }
  function libelleDe(liste, code) {
    var o = (liste || []).filter(function (x) { return (Array.isArray(x) ? x[0] : x) === code; })[0];
    return o === undefined ? String(code) : (Array.isArray(o) ? o[1] : o);
  }
  function resumeDetail(d) {
    var L = listesEval(); if (!d || !L) return '';
    var s = d.suivi || {}, e = d.etatVehicule || {}, out = [];
    if (s.transaction) out.push(libelleDe(L.transactions, s.transaction).replace(/ \(.*\)$/, ''));
    if (s.cherche) out.push('cherche : ' + s.cherche);
    if (e.general) out.push('état ' + libelleDe(L.etatGeneral, e.general).toLowerCase());
    var pn = [e.pneusEte ? 'été ' + e.pneusEte.toLowerCase() : '', e.pneusHiver ? 'hiver ' + e.pneusHiver.toLowerCase() : ''].filter(Boolean).join(', ');
    if (pn) out.push('pneus ' + pn);
    if (e.pareBrise) out.push('pare-brise ' + e.pareBrise.toLowerCase());
    if (e.accident === 'oui') out.push('accident déclaré' + (e.accidentMontant ? ' (' + argent(e.accidentMontant) + ')' : ''));
    if (e.accident === 'non') out.push('aucun accident');
    if (e.cles) out.push(libelleDe(L.cles, e.cles) + ' clé' + (e.cles === '1' || e.cles === '0' ? '' : 's'));
    if (e.financement) out.push(libelleDe(L.financement, e.financement).toLowerCase() + (e.soldePret ? ' (solde ' + argent(e.soldePret) + ')' : ''));
    if (e.carrosserie) out.push('carrosserie : ' + e.carrosserie);
    (e.constats || []).forEach(function (c) { out.push(libelleDe(L.constats, c).toLowerCase()); });
    if ((e.options || []).length) out.push(pluriel(e.options.length, 'option'));
    return out.join(' · ');
  }
  function formDetail(prefill) {
    var L = listesEval(); if (!L) return null;
    var p = prefill || {}, ps = p.suivi || {}, pe = p.etatVehicule || {};
    var choix = function (libelle, options, v) {
      var sel = h('select.saisie', [h('option', { value: '', text: '—' })].concat(options.map(function (o) { var c = Array.isArray(o) ? o[0] : o; return h('option', { value: c, text: Array.isArray(o) ? o[1] : o, selected: c === v }); })));
      return { el: h('label.champ', [h('span', libelle), sel]), input: sel };
    };
    var texte = function (libelle, v, opts) {
      var i = h('input.saisie', Object.assign({ type: 'text', value: v || '' }, opts || {}));
      return { el: h('label.champ', [h('span', libelle), i]), input: i };
    };
    var puces = function (libelle, options, ton, v) {
      var choisis = Array.isArray(v) ? v.slice() : [];
      var boutons = options.map(function (o) {
        var b = h('button.de-chip', { type: 'button', 'data-code': o[0], text: o[1], onclick: function () {
          var i = choisis.indexOf(o[0]); if (i < 0) choisis.push(o[0]); else choisis.splice(i, 1); maj();
        } });
        return b;
      });
      function maj() { boutons.forEach(function (b) { var on = choisis.indexOf(b.getAttribute('data-code')) >= 0; b.classList.toggle('actif', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
      maj();
      return { el: h('div.champ.large.de-chips.' + ton, [h('span', libelle), h('div.de-chips-l', boutons)]), get: function () { return options.map(function (o) { return o[0]; }).filter(function (c) { return choisis.indexOf(c) >= 0; }); } };
    };
    var c = {
      courriel: texte('Courriel du client', ps.courriel, { type: 'email', autocomplete: 'off' }),
      typeClient: choix('Type de client', L.typesClient, ps.typeClient), langue: choix('Langue', L.langues, ps.langue),
      origine: choix('Origine', L.origines, ps.origine), transaction: choix('Transaction', L.transactions, ps.transaction),
      cherche: texte('Ce que le client cherche', ps.cherche, { placeholder: 'VUS 2025, 450 $ / mois…' }),
      general: choix('État général', L.etatGeneral, pe.general), cles: choix('Clés', L.cles, pe.cles),
      couleurExt: texte('Couleur ext.', pe.couleurExt, { placeholder: 'Blanc' }), couleurInt: texte('Couleur int.', pe.couleurInt, { placeholder: 'Noir' }),
      pneusEte: choix('Pneus d\'été', L.pneus, pe.pneusEte), pneusHiver: choix('Pneus d\'hiver', L.pneus, pe.pneusHiver),
      pneusDim: texte('Dimension pneus', pe.pneusDim, { placeholder: '235/55R19' }), pareBrise: choix('Pare-brise', L.pareBrise, pe.pareBrise),
      accident: choix('Accident déclaré', L.accident, pe.accident), accidentMontant: texte('Montant de l\'accident ($)', pe.accidentMontant, { inputmode: 'numeric' }),
      financement: choix('Financement', L.financement, pe.financement), soldePret: texte('Solde de prêt ($)', pe.soldePret, { inputmode: 'numeric' }),
      carrosserie: texte('Carrosserie', pe.carrosserie, { placeholder: 'Égratignures, bosses…' }), voyants: texte('Voyants allumés', pe.voyants, { placeholder: 'Pression des pneus…' })
    };
    var constats = puces('Constats', L.constats, 'rouge', pe.constats), garanties = puces('Garanties', L.garanties, 'bleu', pe.garanties), options = puces('Options', L.options, 'vert', pe.options);
    var majAccident = function () { c.accidentMontant.el.style.display = c.accident.input.value === 'oui' || c.accidentMontant.input.value ? '' : 'none'; };
    c.accident.input.addEventListener('change', majAccident); majAccident();
    /* 12 nov. : repliés, ouverts seulement s'ils ont déjà quelque chose (Modifier) */
    var aDu = function (o) { return Object.keys(o || {}).some(function (k) { var v = o[k]; return Array.isArray(v) ? v.length : (v !== '' && v !== null && v !== undefined); }); };
    var el = h('div.large.de-detail-form', [
      h('details.de-detail-bloc', { open: aDu(ps) }, [h('summary', 'Le client'), h('div.de-grille', [c.courriel.el, c.typeClient.el, c.langue.el, c.origine.el, c.transaction.el, c.cherche.el])]),
      h('details.de-detail-bloc', { open: aDu(pe) }, [h('summary', 'État du véhicule'), h('div.de-grille.trois', [c.general.el, c.cles.el, c.couleurExt.el, c.couleurInt.el, c.pneusEte.el, c.pneusHiver.el, c.pneusDim.el, c.pareBrise.el,
        c.accident.el, c.accidentMontant.el, c.financement.el, c.soldePret.el, c.carrosserie.el, c.voyants.el]), constats.el, garanties.el, options.el])
    ]);
    return {
      el: el,
      get: function () {
        var v = function (k) { return String(c[k].input.value || '').trim(); };
        return { suivi: { courriel: v('courriel'), typeClient: v('typeClient'), langue: v('langue'), origine: v('origine'), transaction: v('transaction'), cherche: v('cherche') },
          etatVehicule: { general: v('general'), cles: v('cles'), couleurExt: v('couleurExt'), couleurInt: v('couleurInt'), pneusEte: v('pneusEte'), pneusHiver: v('pneusHiver'),
            pneusDim: v('pneusDim'), pareBrise: v('pareBrise'), accident: v('accident'), accidentMontant: v('accident') === 'oui' ? v('accidentMontant') : '', financement: v('financement'),
            soldePret: v('soldePret'), carrosserie: v('carrosserie'), voyants: v('voyants'), constats: constats.get(), garanties: garanties.get(), options: options.get() } };
      }
    };
  }
  function reduirePhoto(fichier) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(fichier), img = new Image();
      img.onload = function () {
        try {
          var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          res(c.toDataURL('image/jpeg', 0.82).replace(/^data:image\/jpeg;base64,/, ''));
        } catch (e) { rej(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Image illisible')); };
      img.src = url;
    });
  }
  function erreur(e) { AMX.toast(AMX.erreurTexte(e), 'erreur', 8000); }

  /* Où en est une demande : la couleur de sa carte, son libellé, son chronomètre. */
  function phase(x) {
    if (x.etat === 'annulee') return 'annulee';
    if (x.etat === 'refusee') return 'refusee';
    if (x.etat === 'faite') return x.issue === 'achetee' ? 'achetee' : (x.issue === 'perdue' ? 'perdue' : (x.expiree ? 'echue' : 'faite'));
    return x.etat;
  }
  var PHASES = { approbation: ['À approuver', 'violet'], afaire: ['À prendre', 'rouge'], encours: ['En évaluation', 'ambre'], aconfirmer: ['Montant à confirmer', 'bleu'], faite: ['Valeur donnée', 'vert'], achetee: ['Achetée', 'vert'], perdue: ['Perdue', 'gris'], echue: ['Valeur échue', 'gris'], annulee: ['Annulée', 'gris'], refusee: ['Refusée', 'gris'] };
  /* 2 nov. : ce que lit le représentant dans son portail */
  var PHASES_PORTAIL = { approbation: 'En attente de la direction', afaire: 'Chez l\'évaluateur', encours: 'En évaluation', aconfirmer: 'À confirmer par la direction', faite: 'Valeur confirmée', refusee: 'Refusée par la direction' };
  function libellePhase(x, portail) {
    var ph = phase(x);
    if (portail && PHASES_PORTAIL[ph]) return ph === 'faite' && x.circuit !== 'directeur' ? 'Valeur donnée' : PHASES_PORTAIL[ph];
    if (ph === 'faite' && x.circuit === 'directeur') return 'Valeur confirmée';
    return PHASES[ph][0];
  }
  /* Ouverte du point de vue du représentant : tant que la valeur n'est pas donnée (direction comprise). */
  function enCours(x) { return x.etat === 'approbation' || x.etat === 'afaire' || x.etat === 'encours' || x.etat === 'aconfirmer'; }
  function attendDirection(x) { return x.etat === 'approbation' || x.etat === 'aconfirmer'; }
  function chrono(x, R) {
    if (!estOuverte(x)) return null;
    var min = depuis(x.creeLe), ton, texte;
    if (x.etat === 'afaire') {
      ton = min < R.prise ? 'vert' : (min < R.delai ? 'ambre' : 'rouge');
      texte = (min < 1 ? 'à l\'instant' : 'il y a ' + duree(min)) + (min >= R.prise ? ' · pas encore prise' : '');
    } else {
      ton = min < R.alerte ? 'vert' : (min < R.delai ? 'ambre' : 'rouge');
      texte = duree(min) + ' depuis l\'envoi' + (x.minutesPrise !== undefined && x.minutesPrise !== null ? ' · prise en ' + duree(x.minutesPrise) : '');
    }
    return { min: min, ton: ton, texte: texte, part: Math.min(1, min / R.delai) };
  }

  /* ------------------------------ Disponibilité ------------------------------ */
  function poserPresence(etat, courriel) {
    var jusqu = etat === 'occupe' ? new Date(Date.now() + 60 * 60000).toISOString() : (etat === 'absent' ? finDuJour() : '');
    return AMX.post({ action: 'evalDemandeAction', op: 'presence', etat: etat, jusqu: jusqu, courriel: courriel || '' }, { secours: false }).then(function (x) {
      if (!x || x.refuse || x.ok === false) throw new Error((x && x.erreur) || 'Refusé');
      if (x.presence === undefined) throw new Error(SCRIPT_PAS_A_JOUR);
      var d = cache.rep;
      if (d) {
        if (d.moi && x.courriel === d.moi.courriel) { d.moi.presence = x.presence; d.moi.presenceJusqu = x.presenceJusqu; }
        Object.keys(d.evaluateurs || {}).forEach(function (c) { d.evaluateurs[c].forEach(function (e) { if (e.courriel === x.courriel) { e.presence = x.presence; e.presenceJusqu = x.presenceJusqu; } }); });
        annoncer();
      }
      AMX.toast(x.message || 'Disponibilité changée', 'ok');
      return x;
    });
  }
  function textePresence(e) {
    var p = e.presence || 'disponible';
    if (p === 'disponible') return 'disponible';
    return PRESENCES[p].toLowerCase() + (e.presenceJusqu ? ' jusqu\'à ' + quand(e.presenceJusqu) : '');
  }
  function modalePresence(e) {
    var m = AMX.modale({ titre: e.nom + ' — disponibilité', corps: h('div.de-evaluateurs', ['disponible', 'occupe', 'absent'].map(function (p) {
      return h('button.de-eval' + ((e.presence || 'disponible') === p ? '.choisi' : ''), { type: 'button', onclick: function () { m.fermer(); poserPresence(p, e.courriel).catch(erreur); } },
        [h('b', [h('i.de-point.' + TON_PRESENCE[p]), PRESENCES[p]]), h('span', { text: p === 'occupe' ? 'pendant 1 heure' : (p === 'absent' ? 'jusqu\'à la fin de la journée' : 'reçoit les demandes') })]);
    })), boutons: [{ texte: 'Annuler' }] });
  }

  /* ------------------------------ Fenêtre « Demander une évaluation » ------------------------------ */
  function demander(prefill) {
    prefill = prefill || {};
    injecterCss();
    var corps = h('div.de-demande', [h('p.doux', 'Lecture des évaluateurs…')]);
    var m = AMX.modale({ titre: 'Demander une évaluation', corps: corps, boutons: [{ texte: 'Annuler', action: function (f) { f(); } }] });
    charger(false).then(function (d) { construireFormulaire(d, prefill, corps, m); }).catch(function (e) { AMX.vider(corps); corps.appendChild(h('p', { style: { color: 'var(--rouge)' }, text: AMX.erreurTexte(e) })); });
    return m;
  }
  function construireFormulaire(d, prefill, corps, m) {
    AMX.vider(corps);
    var R = reglages(d), moiF = d.moi || {};
    /* 2 nov. : un représentant ne reçoit pas la liste des évaluateurs — la direction choisit en approuvant. */
    var sansChoix = !!moiF.representant;
    var codes = Object.keys(d.evaluateurs || {});
    if (!codes.length) codes = AMX.codesPour ? AMX.codesPour('evaluations') : Object.keys(AMX.COMPAGNIES || {});
    var cie = prefill.compagnie && codes.indexOf(prefill.compagnie) >= 0 ? prefill.compagnie : (AMX.compagnieChoisie('evaluations') || (AMX.maConcession && AMX.maConcession()) || '');
    if (codes.indexOf(cie) < 0) cie = codes.length === 1 ? codes[0] : '';
    /* 28 déc. (Maxime) : demandée depuis le Desking, l'évaluation va à la concession de la transaction, jamais à une autre. */
    var fixe = !!(prefill.verrouCie && prefill.compagnie);
    if (fixe && codes.indexOf(prefill.compagnie) < 0) { corps.appendChild(h('p', { style: { color: 'var(--rouge)' }, text: 'Cette transaction est à ' + nomCie(prefill.compagnie) + ' : votre compte ne peut pas y demander une évaluation.' })); return; }
    var memoChoix = String(AMX.memo.lire('evalDemande_evaluateur', 'disponible') || 'disponible').split(',').filter(Boolean), picker = null;
    var selCie = h('select.saisie', [h('option', { value: '', text: 'Choisir la concession' })].concat(codes.map(function (c) { return h('option', { value: c, text: nomCie(c), selected: c === cie }); })));
    var inVin = h('input.saisie.mono', { type: 'text', maxlength: '17', autocomplete: 'off', spellcheck: 'false', placeholder: 'NIV (17 caractères)', value: prefill.vin || '', style: { textTransform: 'uppercase' } });
    var elVeh = h('div.mini.de-veh', { text: prefill.vehicule || '' });
    var inKm = h('input.saisie', { type: 'text', inputmode: 'numeric', placeholder: 'Kilométrage', value: prefill.km || '' });
    var inClient = h('input.saisie', { type: 'text', placeholder: 'Nom du client', value: prefill.client || '' });
    var inTel = h('input.saisie', { type: 'tel', placeholder: 'Téléphone (facultatif)', value: prefill.telephone || '' });
    var inNote = h('textarea.saisie', { rows: '2', placeholder: 'Note pour l\'évaluateur (facultatif) : options, dommages, ce que le client espère…' });
    inNote.value = prefill.note || '';
    var choix = choixPhotos();
    var detail = formDetail(prefill.detail);
    var elEval = h('div.de-evaluateurs'), elAvis = h('div.mini.de-avis-eval'), elChoixRes = null;
    var resumeChoix = function () {
      if (!elChoixRes) return;
      var v = picker ? picker.valeur() : ['disponible'], liste = d.evaluateurs[selCie.value] || [];
      var nEq = liste.filter(function (e) { return e.equipe && e.presence !== 'absent'; }).length || liste.filter(function (e) { return e.equipe; }).length;
      elChoixRes.textContent = v[0] === 'disponible' ? (nEq ? 'l\'équipe d\'évaluation (' + nEq + ')' : 'premier disponible') : liste.filter(function (e) { return v.indexOf(e.courriel) >= 0; }).map(function (e) { return e.nom; }).join(', ');
    };
    var dessinerEvaluateurs = function () {
      AMX.vider(elEval); elAvis.textContent = ''; picker = null;
      if (sansChoix) return;
      var liste = (d.evaluateurs[selCie.value] || []);
      if (!selCie.value) { elEval.appendChild(h('span.mini', 'Choisissez d\'abord la concession.')); return; }
      if (!liste.length) { elEval.appendChild(h('span.mini', { style: { color: 'var(--rouge)' }, text: 'Aucun évaluateur pour cette concession : la direction coche le droit « Évaluateur » dans Admin.' })); return; }
      /* 4 nov. : une ou plusieurs personnes — le premier qui la prend la fait */
      picker = choixEvaluateurs(liste, memoChoix, { maxOuvertes: R.maxOuvertes, surChange: resumeChoix });
      elEval.appendChild(picker.el);
      resumeChoix();
    };
    selCie.onchange = dessinerEvaluateurs;
    var decoder = function () {
      var v = inVin.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase(); inVin.value = v;
      if (!vinValide(v)) { elVeh.textContent = v.length ? v.length + ' / 17 caractères' : ''; return; }
      elVeh.textContent = 'Décodage…';
      AMX.get({ decoder: v }, { essais: 1 }).then(function (x) { if (inVin.value !== v) return; elVeh.textContent = x && x.ok && x.marque ? [x.annee, x.marque, x.modele, x.version].filter(Boolean).join(' ') : 'NIV valide'; elVeh.dataset.annee = (x && x.annee) || ''; elVeh.dataset.marque = (x && x.marque) || ''; elVeh.dataset.modele = (x && x.modele) || ''; }).catch(function () { elVeh.textContent = 'NIV valide'; });
    };
    inVin.addEventListener('input', function () { if (inVin.value.replace(/[^A-Za-z0-9]/g, '').length === 17) decoder(); else elVeh.textContent = ''; });
    if (prefill.vin) decoder();
    /* 12 nov. (Maxime : « le processus d'évaluation est compliqué… Torque est plus simple ; ça doit être facile de faire la
       demande ») : quatre choses à l'écran — le NIV, le km, les photos, le client. Le reste (note, client en détail, état du
       véhicule, options) est replié sous « Ajouter des détails » ; l'évaluateur est « Premier disponible » sauf si la
       direction l'ouvre. Aucune phrase d'explication. */
    var elDetails = h('details.de-plus', [h('summary', 'Ajouter des détails (facultatif)'), h('div.de-grille', [h('label.champ.large', [h('span', 'Note pour l\'évaluateur'), inNote]), detail ? detail.el : null])]);
    if (prefill.note || (prefill.detail && resumeDetail(prefill.detail))) elDetails.open = true;
    var elChoix = sansChoix ? null : h('details.de-plus', [h('summary', [h('span', 'Évaluateur : '), elChoixRes = h('b', { text: 'premier disponible' })]), h('div', [elEval, elAvis])]);
    corps.appendChild(h('div.de-grille.de-court', [
      codes.length > 1 && !cie ? h('label.champ.large', [h('span', 'Concession'), selCie]) : null,
      h('label.champ', [h('span', 'NIV'), inVin, elVeh]),
      h('label.champ', [h('span', 'Kilométrage'), inKm]),
      h('div.champ.large', [h('span', 'Photos'), choix.el]),
      h('label.champ', [h('span', 'Client'), inClient]),
      h('label.champ', [h('span', 'Téléphone'), inTel]),
      h('div.large', [elDetails, elChoix])
    ]));
    if (codes.length > 1 && cie) corps.insertBefore(h('p.de-cie-ligne', [h('span', { text: nomCie(cie) }), fixe ? null : h('button.lien', { type: 'button', text: 'changer', onclick: function (e) { e.target.parentNode.replaceWith(h('label.champ', [h('span', 'Concession'), selCie])); } })].filter(Boolean)), corps.firstChild);
    dessinerEvaluateurs();
    var envoyer = function () {
      var vin = inVin.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (!selCie.value) { AMX.toast('Choisissez la concession.', 'attention'); return false; }
      if (!vinValide(vin)) { AMX.toast('NIV invalide : 17 caractères (sans I, O ni Q).', 'attention'); inVin.focus(); return false; }
      if (!sansChoix && !(d.evaluateurs[selCie.value] || []).length) { AMX.toast('Aucun évaluateur pour cette concession.', 'erreur'); return false; }
      var fichiers = choix.fichiers(), videos = choix.videos();
      var choisis = picker ? picker.valeur() : ['disponible'];
      if (!sansChoix) AMX.memo.ecrire('evalDemande_evaluateur', choisis.join(','));
      return AMX.post({ action: 'evalDemander', compagnie: fixe ? prefill.compagnie : selCie.value, vin: vin, km: inKm.value, client: inClient.value, telephone: inTel.value, note: inNote.value, photos: fichiers.length,
        annee: elVeh.dataset.annee || '', marque: elVeh.dataset.marque || '', modele: elVeh.dataset.modele || '', evaluateur: sansChoix ? 'disponible' : choisis.join(','), evaluateurs: sansChoix ? [] : choisis,
        detail: detail ? detail.get() : null }, { secours: false, delai: 60000 }).then(function (x) {
        if (!x || x.refuse || x.ok === false) throw new Error((x && x.erreur) || 'Refusé');
        if (!x.demande) throw new Error(SCRIPT_PAS_A_JOUR);
        poser(x.demande);
        AMX.toast(x.message || 'Demande envoyée', x.deja || /absent/.test(x.message || '') ? 'attention' : 'ok', 6000);
        if (fichiers.length && !x.deja) envoyerPhotos(vin, fichiers);
        if (videos.length && !x.deja && x.demande.id) envoyerVideos(x.demande.id, videos);
        if (prefill.apres) prefill.apres(x.demande);
      }).catch(function (e) { erreur(e); return false; });
    };
    if (m.boutons) m.boutons([{ texte: 'Annuler' }, { texte: 'Envoyer la demande', classe: 'primaire', action: function () { return envoyer(); } }]);
    setTimeout(function () { (prefill.vin ? inKm : inVin).focus(); }, 50);
  }
  /* 30 nov. (Eric Morin, VW : « les vendeurs se plaignent de devoir retourner dans l'éval à chaque photo ») : chaque choix
     s'AJOUTE aux photos déjà prises (avant, un 2e choix remplaçait le premier ; sur iPhone, « Prendre une photo » n'en donne
     qu'une) ; vignettes avec × pour en retirer une ; le bouton devient « Prendre une autre photo ». */
  function choixPhotos(texteVide) {
    var liste = [];
    /* 19 déc. (SAE0A15F385, Gil, STM) : aussi des vidéos (jointes à la demande, pas au NIV) */
    var inp = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true, style: { display: 'none' } });
    var compte = h('span.mini', { text: texteVide || 'aucune photo' });
    var lib = h('span', { text: 'Prendre ou ajouter des photos ou vidéos' });
    var btn = h('button.btn.de-photos-btn', { type: 'button', onclick: function () { inp.click(); } });
    btn.innerHTML = I.photo; btn.appendChild(lib);
    var bande = h('div.de-photos-pretes');
    var dessiner = function () {
      AMX.vider(bande);
      liste.forEach(function (f, i) {
        var url = URL.createObjectURL(f), estVid = /^video\//.test(f.type || '');
        var img = estVid ? h('video', { src: url, muted: true, playsinline: true, preload: 'metadata', title: 'Vidéo ' + (i + 1) }) : h('img', { src: url, alt: 'Photo ' + (i + 1) });
        if (!estVid) img.addEventListener('load', function () { URL.revokeObjectURL(url); });
        bande.appendChild(h('div.de-photo-pret', [img, h('button', { type: 'button', 'aria-label': 'Retirer la photo ' + (i + 1), text: '×', onclick: function () { liste.splice(i, 1); dessiner(); } })]));
      });
      var nV = liste.filter(function (f) { return /^video\//.test(f.type || ''); }).length, nP = liste.length - nV;
      compte.textContent = liste.length ? [nP ? nP + ' photo' + (nP > 1 ? 's' : '') : '', nV ? nV + ' vidéo' + (nV > 1 ? 's' : '') : ''].filter(Boolean).join(' et ') + ' prête' + (liste.length > 1 ? 's' : '') : (texteVide || 'aucune photo');
      lib.textContent = liste.length ? 'Ajouter une autre photo ou vidéo' : 'Prendre ou ajouter des photos ou vidéos';
    };
    inp.onchange = function () { [].forEach.call(inp.files || [], function (f) { liste.push(f); }); inp.value = ''; dessiner(); };
    return { el: h('div.de-photos-bloc', [h('div.de-photos-ligne', [btn, compte, inp]), bande]),
      fichiers: function () { return liste.filter(function (f) { return !/^video\//.test(f.type || ''); }); },
      videos: function () { return liste.filter(function (f) { return /^video\//.test(f.type || ''); }); } };
  }

  /* 19 déc. (SAE0A15F385) : chaque vidéo part à la demande (evalDemandeAction op « video »), une à la fois. */
  var VIDEO_MAX = 34 * 1024 * 1024;
  function envoyerVideos(id, videos) {
    var n = 0, suite = Promise.resolve();
    videos.forEach(function (f, i) {
      suite = suite.then(function () {
        if (f.size > VIDEO_MAX) { AMX.toast('Vidéo ' + (i + 1) + ' trop lourde (' + Math.round(f.size / 1048576) + ' Mo, maximum 34 Mo) : envoyez une vidéo plus courte.', 'erreur', 9000); return; }
        AMX.toast('Envoi de la vidéo ' + (i + 1) + ' / ' + videos.length + ' (' + Math.round(f.size / 1048576) + ' Mo)… laissez la page ouverte.', 'info', 4000);
        return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result || '')); }; r.onerror = function () { rej(new Error('Vidéo illisible')); }; r.readAsDataURL(f); })
          .then(function (b64) { return action(id, 'video', { nom: f.name || '', mime: f.type || 'video/mp4', base64: b64 }); })
          .then(function () { n++; });
      });
    });
    suite.catch(function (e) { AMX.toast('Vidéo non envoyée — ' + AMX.erreurTexte(e), 'erreur', 8000); }).then(function () { if (n) AMX.toast(n + ' vidéo' + (n > 1 ? 's' : '') + ' jointe' + (n > 1 ? 's' : '') + ' à la demande', 'ok'); });
  }
  function envoyerPhotos(vin, fichiers) {
    /* 9 déc. (SAFAF85452C, Gabriel, BMW) : 3 photos à la fois au lieu d'une après l'autre. */
    var n = 0, suite = Promise.resolve(), un = function (f) {
      return reduirePhoto(f).then(function (b64) { return AMX.post({ action: 'uploadPhoto', vin: vin, angle: '', description: 'Évaluation', montant: '', imageBase64: b64, mimeType: 'image/jpeg' }, { delai: 120000 }); })
        .then(function (r) { if (!r || r.ok === false || r.refuse) throw new Error((r && (r.erreur || r.message)) || 'refusée'); n++; });
    };
    for (var i = 0; i < fichiers.length; i += 3) (function (lot, de) {
      suite = suite.then(function () {
        AMX.toast('Envoi des photos ' + (de + 1) + ' à ' + (de + lot.length) + ' / ' + fichiers.length + '…', 'info', 1500);
        return Promise.all(lot.map(un));
      });
    })(fichiers.slice(i, i + 3), i);
    suite.catch(function (e) { AMX.toast('Photo non envoyée — ' + AMX.erreurTexte(e), 'erreur'); }).then(function () { if (n) AMX.toast(n + ' photo' + (n > 1 ? 's' : '') + ' jointe' + (n > 1 ? 's' : '') + ' au NIV', 'ok'); if (AMX.photosOublier) AMX.photosOublier(vin); });
  }

  /* ------------------------------ Gestes sur une demande ------------------------------ */
  function droits(x, d, portail) {
    var moi = (d && d.moi) || {}, ouverte = estOuverte(x);
    return {
      /* 4 nov. : la direction des ventes n'évalue pas (droit « Évaluateur » seulement) ; une demande prise par quelqu'un
         d'autre ne s'évalue pas ici (on la transfère) */
      evaluer: !portail && ouverte && !priseParAutre(x) && (x.pourMoi || (moi.evaluateur && !x.deMoi)),
      prendre: !portail && x.etat === 'afaire' && !x.pourMoi && !x.deMoi && !priseParAutre(x) && !!moi.evaluateur,
      piloter: enCours(x) && (x.deMoi || moi.direction),
      transferer: !portail && (ouverte || (x.etat === 'approbation' && !!moi.diriger)) && (moi.direction || moi.evaluateur || x.pourMoi),
      resultat: x.etat === 'faite' && (x.deMoi || x.pourMoi || moi.direction),
      reevaluer: (x.etat === 'faite' || x.etat === 'annulee' || x.etat === 'refusee') && !x.remplaceePar && (x.deMoi || moi.direction),
      ecrire: x.deMoi || x.pourMoi || moi.direction || moi.evaluateur,
      question: !portail && ouverte && !x.deMoi && (x.pourMoi || moi.evaluateur || moi.direction),
      /* 2 nov. : le circuit du directeur */
      approuver: !portail && x.etat === 'approbation' && !!moi.diriger,
      /* 19 déc. (S9DCA58F87A, Eric Morin) : la direction des ventes change le représentant d'une demande */
      representant: !portail && !!moi.diriger && x.etat !== 'annulee' && x.etat !== 'refusee' && !/^EV-/.test(String(x.id || '')),
      confirmer: !portail && x.etat === 'aconfirmer' && !!moi.diriger,
      voirEvaluation: !portail && !!x.lien && (x.etat === 'faite' || x.etat === 'aconfirmer'),
      voirLecture: !portail && ouverte && priseParAutre(x) && !!x.vin && !!(moi.evaluateur || moi.direction || moi.diriger),
      /* 12 nov. (suggestion S8DC45A94DF) : rouvrir sa demande pour la corriger (km, note, client, état, photos) */
      modifier: x.etat !== 'annulee' && x.etat !== 'refusee' && (x.deMoi || !!moi.direction),
      /* 12 nov. (Maxime) : corriger le montant déjà donné en cliquant sur l'évaluation — la direction ; l'évaluateur quand la
         demande n'a pas de circuit */
      modifierValeur: !portail && x.etat === 'faite' && (!!moi.diriger || x.pourMoi || !!moi.evaluateur)   /* 3 déc. (SA8D5EED1FE) : évaluateurs et direction */
    };
  }
  function priseParAutre(x) { return !!x.prise && !x.pourMoi; }
  /* « Claude, Tristan (le premier qui la prend) » ; « Tristan (l'a prise) » ; un seul : son nom. */
  function texteEvaluateurs(x) {
    var dest = x.destinataires || [];
    if (x.prise) return (x.prisParNom || x.evaluateurNom || '—') + ' (l\'a prise)';
    if (dest.length > 1) return dest.map(function (e) { return e.nom; }).join(', ') + ' (le premier qui la prend)';
    return x.evaluateurNom || (dest[0] && dest[0].nom) || '—';
  }
  /* 12 nov. (Maxime : « ça doit être facile de faire la demande, la consulter, l'envoyer, la recevoir ») : chaque demande a
     au plus UN geste pour la personne qui la regarde — le gros bouton de sa ligne et de sa fiche. Tout le reste est dans
     « Actions ». null = rien à faire pour moi. */
  /* L'évaluation complète d'une demande (null si elle n'existe pas encore ou si la personne ne voit pas les évaluations).
     Lecture seule, sauf l'évaluateur de la demande tant qu'elle est ouverte. */
  function ouvrirComplete(x, portail) {
    if (portail || !x.vin || !(AMX.voitEvaluations && AMX.voitEvaluations()) || (AMX.representantEval && AMX.representantEval())) return null;
    if (['encours', 'aconfirmer', 'faite'].indexOf(x.etat) < 0 && !x.faiteLe) return null;
    var p = { vin: x.vin, demande: x.id };
    if (!(x.pourMoi && estOuverte(x))) p.lecture = 1;
    return function () { AMX.aller('outils', 'evaluation', p); };
  }
  function monAction(x, d, portail) {
    var dr = droits(x, d, portail);
    if (dr.approuver) return { texte: 'Approuver', faire: function () { approuver(x, d); } };
    if (dr.confirmer) return { texte: 'Confirmer le montant', faire: function () { confirmerMontant(x); } };
    if (dr.evaluer) return { texte: x.etat === 'afaire' ? 'Prendre et évaluer' : 'Évaluer', faire: function () { evaluer(x); } };
    /* 17 nov. (S09FFB49AFC) : prise par un autre — les autres évaluateurs et la direction la regardent (lecture seule) */
    if (dr.voirLecture) return { texte: 'Voir l\'évaluation', faire: function () { AMX.aller('outils', 'evaluation', { vin: x.vin, demande: x.id, lecture: 1 }); } };
    if (x.deMoi && x.infoDemandee) return { texte: 'Répondre', faire: function () { ficheDemande(x, { fil: true, portail: portail }); } };
    if (dr.resultat && x.deMoi && !x.issue && !x.expiree) return { texte: 'Indiquer le résultat', faire: function () { ficheDemande(x, { portail: portail }); } };
    return null;
  }
  /* 20 déc. (Maxime) : « à vous » = ce qui attend VRAIMENT mon geste, le même compte partout (onglet, tuile, liste de toutes les
     évaluations). Regarder l'évaluation prise par un autre n'en est pas un, ni une demande envoyée à d'autres évaluateurs. */
  function monTour(x, d, portail) {
    var dr = droits(x, d, portail);
    return !!(dr.approuver || dr.confirmer || (dr.evaluer && x.pourMoi) || (x.deMoi && x.infoDemandee) || (dr.resultat && x.deMoi && !x.issue && !x.expiree));
  }
  function aVous(cie) {
    var d = cache.rep; if (!d) return [];
    return d.demandes.filter(function (x) { return (!cie || x.compagnie === cie) && !terminee(x, d, false) && monTour(x, d, false); });
  }
  /* La ligne d'avancement d'une demande (même dessin que le Suivi service) */
  function pasDe(x) {
    var circuit = x.circuit === 'directeur', evaluee = x.etat === 'faite' || x.etat === 'aconfirmer', ouverte = x.etat === 'afaire' || x.etat === 'encours';
    var pas = [{ court: 'Demandée', titre: 'Demandée ' + quand(x.creeLe) + (x.demandeParNom ? ' par ' + x.demandeParNom : ''), etat: 'fait' }];
    if (circuit) pas.push({ court: x.etat === 'refusee' ? 'Refusée' : 'Approuvée', titre: x.approuveLe ? 'Approuvée ' + quand(x.approuveLe) + (x.approuveParNom ? ' par ' + x.approuveParNom : '') : 'Approbation de la direction',
      etat: x.etat === 'refusee' ? 'refuse' : (x.approuveLe || ouverte || evaluee ? 'fait' : (x.etat === 'approbation' ? 'encours' : 'afaire')) });
    pas.push({ court: 'Évaluée', titre: x.faiteLe ? 'Évaluée ' + quand(x.faiteLe) + (x.faitePar ? ' par ' + x.faitePar : '') : 'Évaluation', etat: evaluee ? 'fait' : (ouverte ? 'encours' : 'afaire') });
    if (circuit) pas.push({ court: 'Confirmée', titre: x.confirmeLe ? 'Montant confirmé ' + quand(x.confirmeLe) + (x.confirmeParNom ? ' par ' + x.confirmeParNom : '') : 'Confirmation du montant', etat: x.etat === 'faite' ? 'fait' : (x.etat === 'aconfirmer' ? 'encours' : 'afaire') });
    pas.push({ court: x.issue ? ISSUES[x.issue] : 'Résultat', titre: x.issue ? ISSUES[x.issue] : 'Achetée ou perdue', etat: x.issue ? (x.issue === 'perdue' ? 'refuse' : 'fait') : (x.etat === 'faite' ? 'encours' : 'afaire') });
    if (x.etat === 'annulee') pas.forEach(function (p) { if (p.etat !== 'fait') p.etat = 'saute'; });
    var cour = pas.filter(function (p) { return p.etat === 'encours'; })[0]; if (cour) cour.courante = true;
    return pas;
  }
  function evaluer(x) {
    var aller = function () { AMX.aller('outils', 'evaluation', { vin: x.vin, demande: x.id }); };
    /* 4 nov. : le premier qui la prend la fait — arrivé deuxième, on ne va pas plus loin */
    /* 17 nov. (vitesse) : on ouvre l'évaluation TOUT DE SUITE ; la page la prend en charge elle-même (rendreDemande) et dit
       « Prise par … » si un autre l'a prise une seconde avant — avant, on attendait la réponse du serveur (7 à 13 s). */
    aller();
  }
  function choisirIssue(x, issue) {
    if (issue !== 'perdue') return action(x.id, 'issue', { issue: x.issue === issue && x.issueSource !== 'suivi' ? '' : issue }).then(function (r) { AMX.toast(r.message, 'ok'); }).catch(erreur);
    var R = reglages(), choix = '', inAutre = h('input.saisie', { type: 'text', placeholder: 'Précisez (facultatif)', maxlength: '160' });
    var elChoix = h('div.de-raisons', R.raisons.map(function (r) {
      var b = h('button.de-eval', { type: 'button', onclick: function () { choix = r; [].forEach.call(elChoix.children, function (c) { c.classList.toggle('choisi', c === b); }); } }, [h('b', { text: r })]);
      return b;
    }));
    AMX.modale({ titre: 'Pourquoi le client n\'a pas conclu ?', corps: h('div', [h('p.mini', { text: (x.vehicule || x.vin) + (x.client ? ' — ' + x.client : '') + (x.valeur ? ' · valeur ' + argent(x.valeur) : '') }), elChoix, h('label.champ', { style: { marginTop: '10px', display: 'grid', gap: '4px' } }, [h('span.mini', 'Détail'), inAutre])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Marquer perdue', classe: 'primaire', action: function () {
        if (!choix) { AMX.toast('Choisissez une raison.', 'attention'); return false; }
        var raison = choix + (inAutre.value.trim() ? ' — ' + inAutre.value.trim() : '');
        return action(x.id, 'issue', { issue: 'perdue', raison: raison }).then(function (r) { AMX.toast(r.message, 'ok'); }).catch(function (e) { erreur(e); return false; });
      } }] });
  }
  /* 12 nov. (suggestion S8DC45A94DF, Gabriel, BMW : « pouvoir réouvrir les évaluations une fois envoyées pour modifier ou corriger —
     ajouter des photos, une mention, ajuster le kilométrage ») : la même fenêtre que la demande, remplie. Rien n'est envoyé :
     le changement s'écrit dans le fil de la demande, que l'évaluateur voit ; les photos vont au NIV. */
  function modifier(x) {
    injecterCss();
    var inKm = h('input.saisie', { type: 'text', inputmode: 'numeric', placeholder: 'Kilométrage', value: x.km || '' });
    var inClient = h('input.saisie', { type: 'text', placeholder: 'Nom du client', value: x.client || '' });
    var inTel = h('input.saisie', { type: 'tel', placeholder: 'Téléphone (facultatif)', value: x.telephone || '' });
    var inNote = h('textarea.saisie', { rows: '3', placeholder: 'Note pour l\'évaluateur : options, dommages, ce que le client espère…' });
    inNote.value = x.note || '';
    var choix = choixPhotos(x.photos ? x.photos + ' photo' + (x.photos > 1 ? 's' : '') + ' déjà jointe' + (x.photos > 1 ? 's' : '') : 'aucune photo');
    var detail = formDetail(x.detail);
    var valeurDonnee = x.etat === 'faite' || x.etat === 'aconfirmer';
    AMX.modale({ titre: 'Modifier la demande — ' + (x.vehicule || x.vin), large: true, corps: h('div.de-demande', [
      h('p.mini', { text: valeurDonnee ? 'La valeur est déjà donnée : ce que vous changez s\'ajoute à la demande, la valeur reste la même. Si le kilométrage ou l\'état change beaucoup, demandez plutôt une réévaluation.'
        : 'Ce que vous changez s\'ajoute au fil de la demande : l\'évaluateur le voit. Rien n\'est envoyé par texto.' }),
      h('div.de-grille', [
        h('label.champ', [h('span', 'Kilométrage'), inKm]),
        h('label.champ', [h('span', 'Client'), inClient]),
        h('label.champ', [h('span', 'Téléphone du client'), inTel]),
        detail ? detail.el : null,
        h('div.champ.large', [h('span', 'Ajouter des photos'), choix.el]),
        h('label.champ.large', [h('span', 'Note pour l\'évaluateur'), inNote])])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer les changements', classe: 'primaire', action: function () {
        var fichiers = choix.fichiers(), videos = choix.videos();
        var corps = { km: inKm.value, client: inClient.value, telephone: inTel.value, note: inNote.value, photosAjoutees: fichiers.length };
        if (detail) corps.detail = detail.get();
        return action(x.id, 'modifier', corps).then(function (r) {
          AMX.toast(r.message || 'Demande modifiée', r.kmApresValeur ? 'attention' : 'ok', r.kmApresValeur ? 9000 : 5000);
          if (fichiers.length) envoyerPhotos(x.vin, fichiers);
          if (videos.length) envoyerVideos(x.id, videos);
        }).catch(function (e) { erreur(e); return false; });
      } }] });
  }
  function reevaluer(x) {
    var inKm = h('input.saisie', { type: 'text', inputmode: 'numeric', value: x.km || '', placeholder: 'Kilométrage' });
    var inNote = h('textarea.saisie', { rows: '2', placeholder: 'Pourquoi ? (client revenu, km changé, dommage trouvé…)' });
    AMX.modale({ titre: 'Réévaluer ' + (x.vehicule || x.vin), corps: h('div.de-grille', [
      h('p.mini.large', { text: 'Une nouvelle demande, liée à ' + x.id + (x.valeur ? ' (valeur donnée : ' + argent(x.valeur) + ')' : '') + ', part à ' + (x.evaluateurNom || 'l\'évaluateur') + ' s\'il est disponible, sinon au premier disponible.' }),
      h('label.champ', [h('span', 'Kilométrage'), inKm]), h('label.champ.large', [h('span', 'Note'), inNote])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Demander la réévaluation', classe: 'primaire', action: function () {
        return action(x.id, 'reevaluer', { km: inKm.value, note: inNote.value }).then(function (r) { AMX.toast(r.message, r.deja ? 'attention' : 'ok', 6000); }).catch(function (e) { erreur(e); return false; });
      } }] });
  }
  /* 4 nov. (Maxime) : « le directeur ou les évaluateurs peuvent transférer l'évaluation même s'ils l'ont prise » — à une ou
     plusieurs personnes ; la demande repart (texto aux nouveaux), le premier qui la prend la fait. */
  function transferer(x, d) {
    var moiC = String(((d && d.moi) || {}).courriel || '').toLowerCase();
    var liste = (((d && d.evaluateurs) || {})[x.compagnie] || []).filter(function (e) { return e.courriel !== moiC && !(x.prise && e.courriel === x.evaluateur); });
    if (!liste.length) { AMX.toast('Aucun autre évaluateur pour cette concession.', 'attention'); return; }
    var avant = x.etat === 'approbation';
    var picker = choixEvaluateurs(liste, avant ? (x.destinataires || []).map(function (e) { return e.courriel; }) : [], {});
    AMX.modale({ titre: (avant ? 'Évaluateurs proposés — ' : 'Transférer ') + (x.vehicule || x.id), corps: h('div', [
      h('p.mini', { text: avant ? 'La demande attend toujours votre approbation : rien ne part tout de suite.'
        : (x.prise ? (x.prisParNom || 'L\'évaluateur') + ' l\'a prise ; ' : '') + 'les personnes choisies reçoivent un texto (ou un courriel) ; la première qui la prend la fait.' }),
      picker.el]),
      boutons: [{ texte: 'Annuler' }, { texte: avant ? 'Enregistrer' : 'Transférer', classe: 'primaire', action: function () {
        var v = picker.valeur();
        return action(x.id, 'transferer', { evaluateurs: v, evaluateur: v.join(',') }).then(function (r) { AMX.toast(r.message, 'ok', 6000); }).catch(function (e) { erreur(e); return false; });
      } }] });
  }
  /* 19 déc. (S9DCA58F87A, Eric Morin, VW ; Maxime : « oui, direction des ventes ») : le nouveau représentant voit la demande
     et reçoit la valeur (tout de suite si elle est déjà donnée) ; l'ancien la garde en lecture. */
  function changerRep(x, apres) {
    posterPatient({ action: 'evalDemandeAction', id: x.id, op: 'candidatsRep' }, ESSAIS_OCCUPE).then(function (r) {
      if (!r || r.refuse || r.ok === false) throw new Error((r && r.erreur) || 'Refusé');
      if (!Array.isArray(r.candidats)) throw new Error(SCRIPT_PAS_A_JOUR);
      if (!r.candidats.length) { AMX.toast('Aucun autre compte actif dans cette concession.', 'attention'); return; }
      var sel = h('select.saisie', [h('option', { value: '', text: 'Choisir le représentant' })].concat(r.candidats.map(function (c) { return h('option', { value: c.courriel, text: c.nom + (c.role ? ' — ' + c.role : '') }); })));
      AMX.modale({ titre: 'Changer de représentant — ' + (x.vehicule || x.id), corps: h('div', [
        h('p.mini', { text: 'Actuellement : ' + (x.demandeParNom || '—') + '. Le nouveau représentant voit la demande et reçoit la valeur' + (x.etat === 'faite' ? ' (envoyée tout de suite, elle est déjà donnée)' : ' quand elle sera donnée') + '. ' + (x.demandeParNom || 'L\'ancien') + ' la garde en lecture.' }),
        h('label.champ', [h('span', 'Nouveau représentant'), sel])]),
        boutons: [{ texte: 'Annuler' }, { texte: 'Changer', classe: 'primaire', action: function () {
          if (!sel.value) { AMX.toast('Choisissez le représentant.', 'attention'); return false; }
          return action(x.id, 'representant', { courriel: sel.value }).then(function (r2) { AMX.toast(r2.message, 'ok', 6000); if (apres) apres((r.candidats.filter(function (c) { return c.courriel === sel.value; })[0] || {}).nom || ''); }).catch(function (e) { erreur(e); return false; });
        } }] });
    }).catch(erreur);
  }
  /* 4 nov. : choisir un ou plusieurs évaluateurs. « Premier disponible » est seul ; sinon on coche une ou plusieurs
     personnes (« Tous les présents » d'un clic). Renvoie { el, valeur() } : ['disponible'] ou les courriels choisis. */
  function choixEvaluateurs(liste, depart, opts) {
    opts = opts || {};
    var choisis = (depart || []).filter(function (c) { return c === 'disponible' || liste.some(function (e) { return e.courriel === c; }); });
    if (!choisis.length || choisis.indexOf('disponible') >= 0) choisis = ['disponible'];
    var presents = liste.filter(function (e) { return !e.groupe && e.presence !== 'absent'; });
    /* 20 nov. : la concession a une équipe d'évaluation → « l'équipe » remplace « premier disponible » : tous avisés en même temps. */
    var equipe = liste.filter(function (e) { return e.equipe; }), equipePres = equipe.filter(function (e) { return e.presence !== 'absent'; });
    var grille = h('div.de-evaluateurs'), avis = h('div.mini.de-avis-eval'), el = h('div', [grille, avis]);
    var basculer = function (val) {
      if (val === 'disponible') choisis = ['disponible'];
      else if (val === 'tous') choisis = presents.map(function (e) { return e.courriel; });
      else {
        if (choisis[0] === 'disponible') choisis = [];
        var i = choisis.indexOf(val); if (i >= 0) choisis.splice(i, 1); else choisis.push(val);
        if (!choisis.length) choisis = ['disponible'];
      }
      dessiner();
      if (opts.surChange) opts.surChange();
    };
    var dessiner = function () {
      AMX.vider(grille);
      var dispo = choisis[0] === 'disponible';
      var tous = presents.length > 1 && choisis.length === presents.length && presents.every(function (e) { return choisis.indexOf(e.courriel) >= 0; });
      var bouton = function (val, titre, sous, ton, on, attenue) {
        return h('button.de-eval' + (on ? '.choisi' : '') + (attenue ? '.attenue' : ''), { type: 'button', 'aria-pressed': String(on), onclick: function () { basculer(val); } }, [h('b', [ton ? h('i.de-point.' + ton) : null, titre]), h('span', { text: sous })]);
      };
      if (equipe.length) grille.appendChild(bouton('disponible', 'L\'équipe d\'évaluation (' + (equipePres.length || equipe.length) + ')', (equipePres.length ? equipePres : equipe).map(function (e) { return e.nom; }).join(', ') + ' — tous avisés en même temps', equipePres.length ? 'vert' : 'gris', dispo));
      else grille.appendChild(bouton('disponible', 'Premier disponible', presents.length ? 'saute les absents, le moins occupé' : 'personne n\'est disponible : le moins chargé', presents.length ? 'vert' : 'gris', dispo));
      if (!equipe.length && presents.length > 1) grille.appendChild(bouton('tous', 'Tous les présents (' + presents.length + ')', 'le premier qui la prend la fait', null, tous));
      liste.forEach(function (e) {
        var sous = [textePresence(e), e.ouvertes ? e.ouvertes + ' en cours' : 'libre', e.groupe ? 'groupe' : ''].filter(Boolean).join(' · ');
        grille.appendChild(bouton(e.courriel, e.nom, sous, TON_PRESENCE[e.presence || 'disponible'], !dispo && choisis.indexOf(e.courriel) >= 0, e.presence === 'absent'));
      });
      var noms = liste.filter(function (e) { return choisis.indexOf(e.courriel) >= 0; });
      var absents = noms.filter(function (e) { return e.presence === 'absent'; }).map(function (e) { return e.nom; });
      var pleins = noms.filter(function (e) { return opts.maxOuvertes && e.ouvertes >= opts.maxOuvertes; }).map(function (e) { return e.nom; });
      avis.textContent = (dispo && equipe.length) ? (equipePres.length || equipe.length) + ' personne' + ((equipePres.length || equipe.length) > 1 ? 's reçoivent' : ' reçoit') + ' la demande en même temps : le premier qui la prend la fait.' + (equipe.length && !equipePres.length ? ' (toute l\'équipe est indiquée absente : elle part quand même)' : '')
        : noms.length > 1 ? noms.length + ' évaluateurs reçoivent le texto : le premier qui la prend la fait.' + (absents.length ? ' (' + absents.join(', ') + ' : absent)' : '')
        : (absents.length ? absents[0] + ' est indiqué absent : la demande partira quand même, mais elle risque d\'attendre.' : (pleins.length ? pleins[0] + ' a déjà plusieurs demandes en cours.' : ''));
    };
    dessiner();
    return { el: el, valeur: function () { return choisis.slice(); } };
  }
  function message(id, texte, info) { return action(id, 'message', { texte: texte, info: !!info }); }

  /* ------------------------------ Circuit du directeur (2 nov.) ------------------------------ */
  function approuver(x, d) {
    /* 4 nov. : un ou plusieurs évaluateurs (le premier qui la prend la fait) ; par défaut ceux proposés à l'envoi. */
    var liste = ((d && d.evaluateurs) || {})[x.compagnie] || [];
    var proposes = (x.destinataires || []).map(function (e) { return e.courriel; }).filter(Boolean);
    var picker = choixEvaluateurs(liste, proposes.length ? proposes : ['disponible'], { maxOuvertes: reglages(d).maxOuvertes });
    AMX.modale({ titre: 'Approuver la demande', corps: h('div', [
      h('p', [h('b', { text: x.vehicule || x.vin }), h('span.mini', { text: (x.vehicule ? ' · ' + x.vin : '') + (x.km ? ' · ' + AMX.fmtNombre(Number(x.km)) + ' km' : '') })]),
      h('p.mini', { text: 'Demandée par ' + (x.demandeParNom || '—') + (x.client ? ' pour ' + x.client : '') + ' · ' + quand(x.creeLe) }),
      x.note ? h('div.de-note', noter(x.note)) : null,
      h('p.mini', { style: { marginTop: '10px' }, text: 'Vous approuvez sans évaluer. Choisissez un ou plusieurs évaluateurs : chacun reçoit un texto (ou un courriel) ; le premier qui la prend la fait, puis le montant vous revient pour confirmation.' }),
      picker.el]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Approuver et envoyer', classe: 'primaire', action: function () {
        var v = picker.valeur();
        return action(x.id, 'approuver', { evaluateurs: v, evaluateur: v.join(',') }).then(function (r) { AMX.toast(r.message || 'Approuvée', /absent/.test(r.message || '') ? 'attention' : 'ok', 6000); }).catch(function (e) { erreur(e); return false; });
      } }] });
  }
  function refuser(x) {
    var inRaison = h('textarea.saisie', { rows: '2', placeholder: 'Pourquoi ? (visible par le représentant — facultatif)', maxlength: '200' });
    AMX.modale({ titre: 'Refuser la demande', corps: h('div.de-grille', [h('p.mini.large', { text: (x.vehicule || x.vin) + ' — demandée par ' + (x.demandeParNom || '—') + '. Le représentant voit le refus dans ses demandes (aucun texto).' }), h('label.champ.large', [h('span', 'Raison'), inRaison])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Refuser la demande', classe: 'danger', action: function () {
        return action(x.id, 'refuser', { raison: inRaison.value }).then(function (r) { AMX.toast(r.message || 'Refusée', 'ok'); }).catch(function (e) { erreur(e); return false; });
      } }] });
  }
  /* 15 déc. (SAF56AFC8D6, Marc-André Mongeon : « si une personne rajoute un montant sur le véhicule, une section à remplir :
     intention — pour savoir ce qui est le plan avec le véhicule ») : dès que le montant MONTE (au-dessus de l'évaluateur à la
     confirmation, au-dessus du montant donné à la modification), la case « Intention » apparaît et doit être remplie. Elle va
     dans la demande (direction et évaluateurs seulement) et dans le texto de hausse. */
  function champIntention(avant) {
    var inp = h('input.saisie', { type: 'text', maxlength: '300', value: avant || '', placeholder: 'Le plan pour ce véhicule : détail, wholesale, client fidèle, échange à garder…' });
    var el = h('label.champ.large', { style: { display: 'none' } }, [h('span', 'Intention (obligatoire quand le montant monte)'), inp]);
    return { el: el, valeur: function () { return inp.value.trim(); },
      montrer: function (oui) { el.style.display = oui ? '' : 'none'; },
      exiger: function () { el.style.display = ''; inp.style.borderColor = 'var(--rouge)'; AMX.toast('Le montant monte : inscrivez l\'intention (le plan pour ce véhicule).', 'attention'); inp.focus(); } };
  }
  function confirmerMontant(x) {
    var valEv = Number(x.valeurEvaluateur) || 0;
    var inVal = h('input.saisie', { type: 'text', inputmode: 'numeric', value: valEv ? String(valEv) : '', placeholder: 'Montant ($)' });
    var inNote = h('input.saisie', { type: 'text', maxlength: '300', placeholder: 'Note au représentant (facultatif) : ce qui a fait baisser la valeur, conditions…' });
    var elEcart = h('p.mini');
    var zInt = champIntention();
    var majEcart = function () {
      var v = Math.round(parseFloat(String(inVal.value).replace(/[^\d.,]/g, '').replace(',', '.')) || 0);
      zInt.montrer(!!(valEv && v > valEv));
      /* 4 nov. (Maxime) : une hausse part d'office par texto à Marc-André Mongeon */
      elEcart.textContent = valEv && v && v !== valEv ? 'Ajusté : ' + (v > valEv ? '+' : '−') + argent(Math.abs(v - valEv)) + ' par rapport à l\'évaluateur.' + (v > valEv ? ' Une hausse envoie un texto à Marc-André Mongeon.' : '') : '';
      elEcart.classList.toggle('de-hausse', !!(valEv && v > valEv));
    };
    inVal.addEventListener('input', majEcart);
    AMX.modale({ titre: 'Confirmer le montant', corps: h('div.de-grille', [
      h('div.large', [h('b', { text: x.vehicule || x.vin }), h('span.mini', { text: (x.vehicule ? ' · ' + x.vin : '') + (x.client ? ' · ' + x.client : '') })]),
      h('p.mini.large', { text: 'Évaluée par ' + (x.faitePar || x.evaluateurNom || '—') + (valEv ? ' : ' + argent(valEv) : '') + '. Une fois confirmé, le montant part à ' + (x.demandeParNom || 'le représentant') + ' par texto (courriel s\'il n\'a pas de cellulaire) ; il vaut ' + reglages().validite + ' jours.' }),
      h('label.champ', [h('span', 'Montant confirmé'), inVal]), h('div.champ', [h('span', '\u00a0'), elEcart]),
      zInt.el,
      h('label.champ.large', [h('span', 'Note'), inNote])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Confirmer et envoyer', classe: 'primaire', action: function () {
        var v = Math.round(parseFloat(String(inVal.value).replace(/[^\d.,]/g, '').replace(',', '.')) || 0);
        if (!v) { AMX.toast('Indiquez le montant.', 'attention'); inVal.focus(); return false; }
        if (valEv && v > valEv && !zInt.valeur()) { zInt.exiger(); return false; }
        return montantPlausible(v, valEv).then(function (oui) {
          if (!oui) { inVal.focus(); inVal.select(); return false; }
          /* 15 déc. (SDBDBC18777, Marc-André : « confirmation lente, pas sûr que le prix est parti ») : la fenêtre se ferme tout de
             suite ; un avis reste affiché pendant l'envoi, puis dit à qui le montant est parti et comment (texto ou courriel).
             En cas d'échec : un avis rouge et « Réessayer » rouvre la fenêtre. Rien n'est renvoyé tout seul (pas de double texto). */
          var enCoursT = AMX.toast('Envoi du montant de ' + argent(v) + ' à ' + (x.demandeParNom || 'le représentant') + '…', 'attention', 60000);
          action(x.id, 'confirmer', { valeur: v, note: inNote.value, intention: valEv && v > valEv ? zInt.valeur() : '' }).then(function (r) {
            if (enCoursT) enCoursT.remove();
            AMX.toast('✓ ' + (r.message || 'Montant confirmé'), 'ok', 12000);
          }, function (e) {
            if (enCoursT) enCoursT.remove();
            AMX.toast('Le montant n\'est PAS parti : ' + ((e && e.message) || 'erreur'), 'erreur', 20000, { texte: 'Réessayer', action: function () { confirmerMontant(x); } });
          });
          return true;
        });
      } }] });
    setTimeout(function () { inVal.focus(); inVal.select(); }, 60);
  }
  /* 12 nov. (DE-117 : 1 $ confirmé pour une évaluation de 33 000 $) : sous 100 $, refusé ; sous la moitié de la valeur de
     l'évaluateur, on demande de confirmer le montant tapé. Renvoie une promesse : vrai = on envoie. */
  var MONTANT_MIN = 100;
  function montantPlausible(v, valEv) {
    if (v < MONTANT_MIN) { AMX.toast('Montant trop bas (' + argent(v) + ') : vérifiez le montant.', 'erreur', 6000); return Promise.resolve(false); }
    if (valEv && v < valEv / 2 && AMX.confirmer) return AMX.confirmer('Montant beaucoup plus bas', 'Vous inscrivez ' + argent(v) + ' alors que l\'évaluation est à ' + argent(valEv) + '. C\'est bien le montant voulu ?', { ok: 'Oui, ' + argent(v) });
    return Promise.resolve(true);
  }
  /* 12 nov. (Maxime) : « on doit pouvoir modifier le prix donné quand on clique directement sur l'évaluation » */
  function modifierMontant(x) {
    var actuel = Number(x.valeur) || 0, valEv = Number(x.valeurEvaluateur) || 0, circuit = x.circuit === 'directeur';
    var inVal = h('input.saisie', { type: 'text', inputmode: 'numeric', value: actuel ? String(actuel) : '', placeholder: 'Montant ($)' });
    var inNote = h('input.saisie', { type: 'text', maxlength: '300', placeholder: 'Pourquoi (facultatif) : le représentant le voit' });
    var caseAviser = h('input', { type: 'checkbox', checked: true });
    var zInt = champIntention(x.intention), hausse = function (v) { return v > actuel; };
    inVal.addEventListener('input', function () { zInt.montrer(hausse(Math.round(parseFloat(String(inVal.value).replace(/[^\d.,]/g, '').replace(',', '.')) || 0))); });
    var lignes = [
      h('div.large', [h('b', { text: x.vehicule || x.vin }), h('span.mini', { text: (x.vehicule ? ' · ' + x.vin : '') + (x.client ? ' · ' + x.client : '') })]),
      h('p.mini.large', { text: 'Montant donné : ' + (actuel ? argent(actuel) : '—') + (valEv && valEv !== actuel ? ' · évaluateur : ' + argent(valEv) : '') + '.' }),
      h('label.champ', [h('span', 'Nouveau montant'), inVal]),
      zInt.el,
      h('label.champ.large', [h('span', 'Note'), inNote])
    ];
    if (circuit && x.demandeParNom) lignes.push(h('label.case.large', [caseAviser, h('span', { text: 'Envoyer le nouveau montant à ' + x.demandeParNom + ' (texto, sinon courriel)' })]));
    AMX.modale({ titre: 'Modifier le montant', corps: h('div.de-grille', lignes),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer le montant', classe: 'primaire', action: function () {
        var v = Math.round(parseFloat(String(inVal.value).replace(/[^\d.,]/g, '').replace(',', '.')) || 0);
        if (!v) { AMX.toast('Indiquez le nouveau montant.', 'attention'); inVal.focus(); return false; }
        if (hausse(v) && !zInt.valeur()) { zInt.exiger(); return false; }
        return montantPlausible(v, valEv || actuel).then(function (oui) {
          if (!oui) { inVal.focus(); inVal.select(); return false; }
          return action(x.id, 'valeur', { valeur: v, note: inNote.value, aviser: !!(circuit && caseAviser.checked), intention: hausse(v) ? zInt.valeur() : '' })
            .then(function (r) { AMX.toast(r.message || 'Montant modifié', 'ok', 7000); })
            .catch(function (e) { erreur(e); return false; });
        });
      } }] });
    setTimeout(function () { inVal.focus(); inVal.select(); }, 60);
  }
  function renvoyer(x) {
    var inRaison = h('textarea.saisie', { rows: '2', placeholder: 'Ce qu\'il faut revoir (l\'évaluateur le reçoit par texto)', maxlength: '300' });
    AMX.modale({ titre: 'Renvoyer à l\'évaluateur', corps: h('div.de-grille', [h('p.mini.large', { text: (x.vehicule || x.vin) + ' — l\'évaluation repart chez ' + (x.evaluateurNom || 'l\'évaluateur') + ', qui devra l\'enregistrer de nouveau.' }), h('label.champ.large', [h('span', 'Raison'), inRaison])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Renvoyer', classe: 'primaire', action: function () {
        if (!inRaison.value.trim()) { AMX.toast('Dites à l\'évaluateur ce qu\'il faut revoir.', 'attention'); inRaison.focus(); return false; }
        return action(x.id, 'renvoyer', { raison: inRaison.value }).then(function (r) { AMX.toast(r.message || 'Renvoyée', 'ok'); }).catch(function (e) { erreur(e); return false; });
      } }] });
  }


  /* ------------------------------ Fiche simple ------------------------------
     7 nov. (Marc-André Mongeon, S975B1EEB6A) : « le visuel des évaluations par courriel / texto : beaucoup trop de contenu,
     difficile à lire ; avec Torque il y a seulement le nécessaire, pas tout le contenu des coûts ». Le lien d'un courriel
     ou d'un texto (?id=) ouvre maintenant cette fiche : photos, véhicule, la valeur, l'état, le client, et les gestes de la
     direction. Pas de comparables ni d'analyses : « Évaluation complète » ouvre la page entière. Jamais pour un
     représentant (il n'a que son portail) : l'évaluation n'est lue que si le compte voit les évaluations. */
  function libListe(liste, code) {
    var x = (liste || []).filter(function (e) { return (Array.isArray(e) ? e[0] : e) === code; })[0];
    return x ? (Array.isArray(x) ? x[1] : x) : (code || '');
  }
  function ficheChamp(nom, valeur, ton) {
    if (valeur === '' || valeur === null || valeur === undefined) return null;
    return h('div.fe-champ' + (ton ? '.' + ton : ''), [h('span', { text: nom }), h('b', { text: String(valeur) })]);
  }
  function noter(t) { return AMX.marquerNegatif ? AMX.marquerNegatif(t) : [String(t || '')]; }
  function fichePastilles(titre, codes, liste, negatif) {
    codes = (codes || []).filter(Boolean);
    if (!codes.length) return null;
    return h('div.fe-ligne', [h('span.fe-l', { text: titre }), h('div.fe-puces', codes.map(function (c) { return h('span.puce' + (negatif && negatif(c) ? '.alerte' : ''), { text: libListe(liste, c) }); }))]);
  }
  function fichePhotos(el, x) {
    var vin = x.vin, liste = [];
    ((x.crm && x.crm.photos) || []).forEach(function (u) { if (/^https:/.test(String(u))) liste.push({ url: String(u), petit: String(u) }); });
    var montrer = function () {
      AMX.vider(el);
      if (!liste.length) { el.appendChild(h('div.fe-sans-photo', { text: x.photos ? x.photos + ' photo(s) prise(s) — chargement…' : 'Aucune photo pour ce NIV' })); return; }
      var grand = h('img.fe-grande', { src: liste[0].grand || liste[0].url, alt: 'Photo du véhicule' });
      var courant = 0;   /* 30 nov. (Eric Morin : « pouvoir zoomer les photos ») : la galerie plein écran, zoom compris */
      var ouvrirGalerie = function (ev) { if (ev) ev.preventDefault(); AMX.galerie(liste.map(function (q) { return { url: q.plein || q.grand || q.url }; }), courant); };
      var lienGrand = h('a.fe-grande-lien', { href: liste[0].url, title: 'Agrandir (zoom)', onclick: ouvrirGalerie }, [grand]);
      el.appendChild(lienGrand);
      if (liste.length > 1) el.appendChild(h('div.fe-bande', liste.map(function (ph, i) {
        return h('button.fe-vignette' + (i === 0 ? '.actif' : ''), { type: 'button', 'aria-label': 'Photo ' + (i + 1), onclick: function (e) {
          grand.src = ph.grand || ph.url; lienGrand.href = ph.url; courant = i;
          [].forEach.call(el.querySelectorAll('.fe-vignette'), function (b) { b.classList.remove('actif'); }); e.currentTarget.classList.add('actif');
        } }, [h('img', { src: ph.petit || ph.url, alt: '', loading: 'lazy' })]);
      })));
    };
    montrer();
    if (typeof AMX.photosDe === 'function' && vin) AMX.photosDe(vin).then(function (p) {
      (p || []).forEach(function (q) { var u = typeof q === 'string' ? q : (q && q.url) || ''; if (!u) return; liste.push({ url: u, grand: AMX.vignetteDrive ? AMX.vignetteDrive(u, 1000) : u, plein: AMX.vignetteDrive ? AMX.vignetteDrive(u, 2400) : u, petit: AMX.vignetteDrive ? AMX.vignetteDrive(u, 200) : u }); });
      if (!liste.length) x = Object.assign({}, x, { photos: 0 });
      montrer();
    }).catch(function () { x = Object.assign({}, x, { photos: 0 }); montrer(); });
  }
  function ficheEtat(ev, detail) {
    var e = Object.assign({}, (detail && detail.etatVehicule) || {}, (ev && ev.etatVehicule) || {});
    var L = AMX.evalListes || {}, rouge = function (x) { return AMX.etatNegatif && AMX.etatNegatif(x) ? 'rouge' : ''; };   /* 21 déc. (S3BDDD234F3) */
    var acc = e.accident ? libListe(L.accident, e.accident) + (e.accident === 'oui' && e.accidentMontant ? ' (' + argent(e.accidentMontant) + ')' : '') : '';
    var champs = [
      ficheChamp('État général', e.general ? libListe(L.etatGeneral, e.general) : (ev && ev.etat) || '', rouge(e.general || (ev && ev.etat))),
      ficheChamp('Pneus d\'été', e.pneusEte, rouge(e.pneusEte)), ficheChamp('Pneus d\'hiver', e.pneusHiver, rouge(e.pneusHiver)),
      ficheChamp('Pare-brise', e.pareBrise || (ev && ev.pareBrise) || '', rouge(e.pareBrise || (ev && ev.pareBrise))),
      ficheChamp('Accident', acc || (ev && ev.accident) || '', e.accident === 'oui' ? 'rouge' : ''),
      ficheChamp('Clés', e.cles ? libListe(L.cles, e.cles) : ''),
      ficheChamp('Couleur', [e.couleurExt, e.couleurInt].filter(Boolean).join(' / ')),
      ficheChamp('Financement', e.financement ? libListe(L.financement, e.financement) + (e.soldePret ? ' · solde ' + argent(e.soldePret) : '') : '')
    ].filter(Boolean);
    var lignes = [
      e.carrosserie ? h('div.fe-ligne', [h('span.fe-l', { text: 'Carrosserie' }), h('span', noter(e.carrosserie))]) : null,
      e.voyants ? h('div.fe-ligne', [h('span.fe-l', { text: 'Voyants' }), h('span.amx-negatif', { text: e.voyants })]) : null,
      fichePastilles('À noter', e.constats, L.constats, function (c) { return c !== 'vu' && c !== 'americain'; }),
      fichePastilles('Options', e.options, L.options),
      fichePastilles('Garanties', e.garanties, L.garanties),
      e.notes ? h('div.fe-ligne', [h('span.fe-l', { text: 'Notes' }), h('span', noter(e.notes))]) : null
    ].filter(Boolean);
    if (!champs.length && !lignes.length) return h('p.mini', { text: 'Rien d\'inscrit sur l\'état du véhicule.' });
    return h('div', [champs.length ? h('div.fe-champs', champs) : null].concat(lignes));
  }
  function ficheDemande(x, opts) {
    opts = opts || {};
    injecterCss();
    var portail = !!opts.portail || !!(AMX.representantEval && AMX.representantEval());
    var d = cache.rep || {}, dr = droits(x, d, portail), R = reglages(d);
    var elPhotos = h('div.fe-photos');
    var elValeur = h('div.fe-valeur'), elEtat = h('div.fe-bloc'), elClient = h('div.fe-bloc'), hEtat = null, hClient = null;
    var titreVeh = x.vehicule || [x.annee, x.marque, x.modele].filter(Boolean).join(' ') || 'Véhicule';
    var sousVeh = h('div.fe-sous', [x.km ? h('span', { text: AMX.fmtNombre(x.km) + ' km' }) : null, h('span.mono', { text: x.vin }), h('span', { text: (AMX.COMPAGNIES_TOUTES || {})[x.compagnie] || x.compagnie || '' }),
      AMX.cfxPastilles ? AMX.cfxPastilles.puce(x.vin) : null]);
    var fermerFiche = function () {};
    var voit = !portail;
    /* 12 nov. : les gestes secondaires dans « Actions » ; un seul gros bouton en bas (monAction) */
    var autres = [];
    if (dr.modifierValeur) autres.push({ texte: 'Modifier le montant', action: function () { fermerFiche(); modifierMontant(x); } });
    if (dr.modifier) autres.push({ texte: 'Modifier la demande', action: function () { fermerFiche(); modifier(x); } });
    /* 19 nov. (S29651453EC, François) : la feuille à remettre au client, une fois le montant donné (feuille-evaluation.js) */
    var feuille = AMX.feuilleEvaluation && AMX.feuilleEvaluation.possible(x) ? function (btn) { AMX.feuilleEvaluation.ouvrir(x, { portail: portail, bouton: btn || null }); } : null;
    if (feuille) autres.push({ texte: 'Feuille d\'évaluation (imprimer / PDF)', action: function () { feuille(); } });
    /* 21 nov. (SDE46C0E402, George Prassinos) : la feuille de travail, à imprimer AVANT l'évaluation — description complète du
       véhicule, cases à cocher, zones de dommages. Bâtie avec la demande et le décodeur seulement : jamais une valeur. */
    var travail = AMX.feuilleEvaluation && AMX.feuilleEvaluation.travailPossible && AMX.feuilleEvaluation.travailPossible(x) ? function (btn) { AMX.feuilleEvaluation.ouvrirTravail(x, { bouton: btn || null }); } : null;
    if (travail) autres.push({ texte: 'Feuille de travail (imprimer)', action: function () { travail(); } });
    (x.videos || []).forEach(function (v, i) { autres.push({ texte: 'Voir la vidéo' + ((x.videos || []).length > 1 ? ' ' + (i + 1) : ''), action: function () { window.open(v.url, '_blank', 'noopener'); } }); });   /* 19 déc. (SAE0A15F385) */
    autres.push({ texte: (x.messages || []).length ? 'Messages (' + x.messages.length + ')' : 'Écrire un message', action: function () { fermerFiche(); ouvrirFil(x.id); } });
    if (dr.transferer) autres.push({ texte: x.etat === 'approbation' ? 'Changer les évaluateurs proposés' : 'Transférer à un autre évaluateur', action: function () { fermerFiche(); transferer(x, d); } });
    if (dr.representant) autres.push({ texte: 'Changer de représentant', action: function () { fermerFiche(); changerRep(x); } });
    if (dr.approuver) autres.push({ texte: 'Refuser la demande', action: function () { fermerFiche(); refuser(x); } });
    if (dr.confirmer) autres.push({ texte: 'Renvoyer à l\'évaluateur', action: function () { fermerFiche(); renvoyer(x); } });
    if (dr.piloter) {
      autres.push({ texte: attendDirection(x) ? 'Relancer la direction (texto)' : 'Relancer l\'évaluateur', action: function () { action(x.id, 'relancer').then(function (r) { AMX.toast(r.message, 'ok'); }).catch(erreur); } });
      autres.push({ texte: 'Annuler la demande', action: function () { AMX.confirmer('Annuler la demande ?', titreVeh + ' · ' + x.vin, { ok: 'Annuler la demande', danger: true }).then(function (ok) { if (ok) { fermerFiche(); action(x.id, 'annuler', { raison: '' }).then(function (r) { AMX.toast(r.message, 'ok'); }).catch(erreur); } }); } });
    }
    if (dr.reevaluer) autres.push({ texte: 'Réévaluer', action: function () { fermerFiche(); reevaluer(x); } });
    if (voit && x.lien && (x.etat === 'faite' || x.etat === 'aconfirmer' || x.etat === 'encours')) autres.push({ texte: 'Évaluation complète', action: function () { fermerFiche(); AMX.aller('outils', 'evaluation', x.etat === 'aconfirmer' ? { vin: x.vin, demande: x.id } : (x.etat === 'encours' && priseParAutre(x) ? { vin: x.vin, demande: x.id, lecture: 1 } : { vin: x.vin })); } });
    if (x.issue === 'achetee') autres.push({ texte: 'Fiche d\'achat', action: function () { fermerFiche(); AMX.aller('achat', '', { vin: x.vin }); } });
    var entete = h('div.fe-entete', [h('div', [h('div.fe-titre', { text: titreVeh }), sousVeh]), autres.length && AMX.menuActions ? AMX.menuActions(autres, { petit: true }) : null]);
    var qui = h('div.fe-qui', [
      ficheChamp('Représentant', x.demandeParNom), ficheChamp('Évaluateur', x.faitePar || x.prisParNom || (x.prise || x.etat === 'faite' ? x.evaluateurNom : '')),
      ficheChamp('Demandée le', AMX.fmtDate(x.creeLe, true)), x.faiteLe ? ficheChamp('Évaluée le', AMX.fmtDate(x.faiteLe, true)) : null
    ].filter(Boolean));
    var resultat = null;
    if (dr.resultat) resultat = h('div.de-resultat', [h('b', 'Résultat :')].concat(['presentee', 'achetee', 'perdue'].map(function (k) {
      return h('button.btn' + (x.issue === k ? '.actif.' + k : ''), { type: 'button', 'aria-pressed': String(x.issue === k), onclick: function () { fermerFiche(); choisirIssue(x, k); } }, [k === 'perdue' ? 'Perdue…' : ISSUES[k]]);
    })));
    var info = null;
    if (x.infoDemandee) { var qq = (x.messages || []).filter(function (mm) { return mm.info; }).pop(); info = h('div.de-info', [h('b', { text: (qq ? qq.nom : 'L\'évaluateur') + ' demande : ' }), h('span', { text: '« ' + (qq ? qq.texte : '') + ' »' })]); }
    var fil = opts.fil || (x.infoDemandee && x.deMoi) ? blocFil(x, d, {}) : null;
    /* 9 déc. (S0A73A6E781) : l'historique de la demande — qui a changé quoi, quand. Le serveur ne l'envoie qu'à la direction et aux évaluateurs. */
    var hist = (!portail && Array.isArray(x.historique) && x.historique.length) ? h('details.fe-historique', [
      h('summary', { text: 'Historique (' + x.historique.length + ')' }),
      h('ul', x.historique.slice().reverse().map(function (e) {
        return h('li', [h('span.mini', { text: (e.le ? AMX.fmtDate(e.le, true) : '') + (e.par ? ' · ' + e.par : '') }), h('div', [h('b', { text: e.quoi || '' }), e.detail ? ' — ' + e.detail : ''])]);
      }))
    ]) : null;
    var corps = h('div.fe-fiche', [entete, AMX.ligneAvancement ? AMX.ligneAvancement(pasDe(x)) : null, info, fil, elValeur, resultat, elPhotos, hEtat = h('h3.fe-h', { text: 'État du véhicule' }), elEtat, hClient = h('h3.fe-h', { text: 'Client' }), elClient, qui, hist]);
    fichePhotos(elPhotos, x);

    var boutons = [{ texte: 'Fermer', classe: 'fantome' }];
    if (x.vin && x.etat !== 'annulee' && /^(STM|HAWKS)$/.test(x.compagnie || '') && AMX.desking && AMX.desking.peutVoir && AMX.desking.peutVoir()) boutons.push({ texte: 'Ouvrir dans le Desking', action: function (fermer) { fermer(); AMX.aller('vente', 'desking', Object.assign({ echange: x.vin }, x.client ? { client: x.client } : {}, x.telephone ? { telephone: x.telephone } : {}, x.km ? { km: String(x.km) } : {})); } });
    var geste = monAction(x, d, portail);
    if (geste && geste.texte !== 'Répondre' && geste.texte !== 'Indiquer le résultat') boutons.push({ texte: geste.texte, classe: 'primaire', action: function (fermer) { fermer(); geste.faire(); } });
    var mf = AMX.modale({ titre: titreVeh, corps: corps, large: true, classe: 'fe-voile', proteger: false, boutons: boutons });
    fermerFiche = mf.fermer;

    var dessinerValeur = function (ev) {
      AMX.vider(elValeur);
      var valEv = Number(x.valeurEvaluateur || x.valeur) || Number(ev && ev.suivi && ev.suivi.valeurClient) || Number(ev && ev.prixAchat) || 0;
      if (x.etat === 'faite' && x.montantCache) {
        /* 21 nov. : concession où le montant reste chez la direction — le représentant sait que c'est prêt, sans le montant */
        elValeur.appendChild(h('div.fe-montant.sans', [h('span', { text: 'Évaluation prête' }), h('small', { text: 'Le montant est chez la direction' + (x.confirmeParNom ? ' (' + x.confirmeParNom + ')' : '') + '.' })]));
        if (x.noteDirecteur) elValeur.appendChild(h('p.fe-note', [h('b', { text: 'Note de la direction : ' }), x.noteDirecteur]));
        if (x.intention) elValeur.appendChild(h('p.fe-note', [h('b', { text: 'Intention : ' }), x.intention]));
      } else if (x.etat === 'faite' && x.valeur) {
        var modif = dr.modifierValeur ? function () { fermerFiche(); modifierMontant(x); } : null;
        elValeur.appendChild(h('div.fe-montant' + (modif ? '.cliquable' : ''), modif ? { role: 'button', tabindex: '0', title: 'Modifier le montant', onclick: modif, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); modif(); } } } : {}, [
          h('span', { text: x.circuit === 'directeur' ? 'Valeur confirmée' : 'Valeur donnée' }), h('b', { text: argent(x.valeur) }), x.valideJusqu ? h('small', { text: 'valide jusqu\'au ' + AMX.fmtDate(x.valideJusqu) }) : null,
          modif ? h('span.fe-modifier', { text: 'Modifier' }) : null]));
        if (x.valeurEvaluateur && Number(x.valeurEvaluateur) !== Number(x.valeur) && !portail) elValeur.appendChild(h('p.mini', { text: 'Évaluateur : ' + argent(x.valeurEvaluateur) + (x.faitePar ? ' (' + x.faitePar + ')' : '') }));
        if (x.noteDirecteur) elValeur.appendChild(h('p.fe-note', [h('b', { text: 'Note de la direction : ' }), x.noteDirecteur]));
        if (x.intention) elValeur.appendChild(h('p.fe-note', [h('b', { text: 'Intention : ' }), x.intention]));
        if (feuille) { var bFeuille = h('button.btn.petit.fe-feuille-btn', { type: 'button', title: 'La feuille à remettre au client : véhicule, état, valeur évaluée, validité, déclaration et signatures', onclick: function () { feuille(bFeuille); } }, [h('span', { html: I.telecharger || '' }), h('span', { text: 'Feuille d\'évaluation' })]); elValeur.appendChild(h('div.fe-feuille', [bFeuille, x.expiree ? h('span.mini', { text: 'Valeur expirée : la feuille le dira.' }) : null])); }
      } else if (valEv) {
        elValeur.appendChild(h('div.fe-montant', [h('span', { text: x.etat === 'aconfirmer' ? 'Valeur de l\'évaluateur — à confirmer' : 'Valeur de l\'évaluateur' }), h('b', { text: argent(valEv) })]));
      } else {
        elValeur.appendChild(h('div.fe-montant.sans', [h('span', { text: x.etat === 'approbation' ? 'À approuver' : (x.etat === 'refusee' ? 'Refusée' : (x.etat === 'annulee' ? 'Annulée' : 'Pas encore évaluée')) })]));
      }
      /* 21 nov. : tant que la valeur n'est pas donnée, la feuille de travail (à remplir à la main en faisant le tour du véhicule) */
      if (travail && !feuille && !x.montantCache) { var bTravail = h('button.btn.petit.fe-feuille-btn', { type: 'button', title: 'À imprimer avant l\'évaluation : description complète du véhicule (modèle et version), cases à cocher et zones de dommages à remplir à la main. Aucune valeur.', onclick: function () { travail(bTravail); } }, [h('span', { html: I.telecharger || '' }), h('span', { text: 'Feuille de travail' })]); elValeur.appendChild(h('div.fe-feuille', [bTravail, h('span.mini', { text: 'À imprimer avant l\'évaluation.' })])); }
      if (!ev) return;
      var m = ev.marche || {}, pctM = Number(m.marchePct);
      var repere = [
        ficheChamp('Prix de vente visé', ev.prixVente ? argent(ev.prixVente) : ''),
        ficheChamp('Recon estimé', ev.recon ? argent(ev.recon) : ''),
        ficheChamp('% du marché', m.standard ? (pctM ? Math.round(pctM) + ' % (' + argent(m.standard) + ')' : argent(m.standard)) : '')
      ].filter(Boolean);
      if (repere.length) elValeur.appendChild(h('div.fe-reperes', repere));
      if (ev.prixNote) elValeur.appendChild(h('p.fe-note', [h('b', { text: 'Note de l\'évaluateur : ' }), ev.prixNote]));
      var nv = ev.etatVehicule && ev.etatVehicule.notes;
      if (nv && nv !== x.note) elValeur.appendChild(h('p.fe-note', [h('b', { text: 'Notes sur le véhicule : ' })].concat(noter(nv))));
    };
    var dessinerClient = function (ev) {
      AMX.vider(elClient);
      var s = Object.assign({}, (x.detail && x.detail.suivi) || {}, (ev && ev.suivi) || {}), L = AMX.evalListes || {};
      var champs = [
        ficheChamp('Client', s.client || x.client), ficheChamp('Type', s.typeClient ? libListe(L.typesClient, s.typeClient) : ''),
        ficheChamp('Transaction', s.transaction ? libListe(L.transactions, s.transaction) : ''), ficheChamp('Ce qu\'il cherche', s.cherche)
      ].filter(Boolean);
      if (champs.length) elClient.appendChild(h('div.fe-champs', champs));
      if (x.note) elClient.appendChild(h('p.fe-note', [h('b', { text: 'Note du représentant : ' })].concat(noter(x.note))));
      if (x.renvoiRaison && x.etat !== 'faite') elClient.appendChild(h('p.fe-note', [h('b', { text: 'Renvoyée à l\'évaluateur : ' }), x.renvoiRaison]));
      if (x.refusRaison && x.etat === 'refusee') elClient.appendChild(h('p.fe-note', [h('b', { text: 'Refusée : ' }), x.refusRaison]));
    };
    /* 12 nov. : une section vide ne paraît pas (ni son titre) */
    var tout = function (ev) { dessinerValeur(ev); AMX.vider(elEtat); var et = ficheEtat(ev, x.detail); if (et.tagName !== 'P') elEtat.appendChild(et); hEtat.style.display = elEtat.childNodes.length ? '' : 'none'; dessinerClient(ev); hClient.style.display = elClient.childNodes.length ? '' : 'none'; };
    tout(null);
    if (voit && x.vin && /^[A-HJ-NPR-Z0-9]{17}$/.test(x.vin) && x.etat !== 'approbation') {
      AMX.get({ evalVin: x.vin }, { discret: true }).then(function (r) { if (r && r.trouve && r.donnees) tout(r.donnees); }).catch(function () {});
    }
  }

  /* Fil de messages d'une demande (dans la carte, ou dans une fenêtre depuis la page d'évaluation). */
  function blocFil(x, d, brouillons) {
    var dr = droits(x, d);
    var fil = h('div.de-fil');
    var msgs = x.messages || [];
    if (!msgs.length) fil.appendChild(h('p.mini', { text: 'Aucun message. Une question sur le véhicule ? Écrivez-la ici.' }));
    msgs.forEach(function (mm) {
      fil.appendChild(h('div.de-msg.' + (mm.cote || 'direction') + (mm.info ? '.info' : ''), [
        h('div.de-msg-tete', [h('b', { text: mm.nom || '—' }), mm.info ? h('span.badge.ambre.sans-point', { text: 'Question' }) : null, h('span.mini', { text: quand(mm.le) })]),
        h('div', { text: mm.texte })]));
    });
    if (dr.ecrire) {
      var ta = h('textarea.saisie', { rows: '2', placeholder: x.infoDemandee && x.deMoi ? 'Votre réponse…' : 'Écrire un message…', 'data-brouillon': x.id });
      ta.value = (brouillons && brouillons[x.id]) || '';
      ta.addEventListener('input', function () { if (brouillons) brouillons[x.id] = ta.value; });
      var envoyer = function (info, btn) {
        var t = ta.value.trim(); if (!t) { AMX.toast('Message vide.', 'attention'); ta.focus(); return; }
        btn.classList.add('occupe');
        message(x.id, t, info).then(function (r) { if (brouillons) delete brouillons[x.id]; ta.value = ''; AMX.toast(r.message, 'ok'); }).catch(erreur).then(function () { btn.classList.remove('occupe'); });
      };
      var bEnv = h('button.btn.petit.primaire', { type: 'button', text: 'Envoyer', onclick: function () { envoyer(false, bEnv); } });
      var bInfo = dr.question ? h('button.btn.petit', { type: 'button', text: 'Poser une question au représentant', onclick: function () { envoyer(true, bInfo); } }) : null;
      ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); envoyer(false, bEnv); } });
      fil.appendChild(ta);
      fil.appendChild(h('div.de-fil-pied', [bEnv, bInfo, h('span.mini', { text: 'Visible ici et dans l\'app, sans courriel.' })]));
    }
    return fil;
  }
  function ouvrirFil(id) {
    injecterCss();
    var x = AMX.evalDemandes.une(id), d = cache.rep;
    if (!x || !d) { AMX.toast('Demande introuvable.', 'attention'); return; }
    var corps = h('div'), brouillons = {};
    var dessiner = function () { var y = AMX.evalDemandes.une(id) || x; AMX.vider(corps); corps.appendChild(blocFil(y, d, brouillons)); };
    var surMaj = function () { var ta = corps.querySelector('textarea'); if (ta && document.activeElement === ta) return; dessiner(); };
    document.addEventListener('amx:evalDemandes', surMaj);
    AMX.modale({ titre: 'Messages — ' + (x.vehicule || x.vin), corps: corps, large: true, proteger: false, onFermer: function () { document.removeEventListener('amx:evalDemandes', surMaj); } });
    dessiner();
  }

  /* ------------------------------ Page ------------------------------
     12 nov. (Maxime : « les gens disent que le processus d'évaluation est compliqué, Torque est plus simple ; il y a plein
     d'écrits partout ; ça doit être facile de faire la demande, la consulter, l'envoyer, la recevoir ; pas besoin de
     toujours répéter les menus ») : un seul écran « Évaluations » pour tout le monde — un gros bouton « Nouvelle
     évaluation », une recherche, En cours / Terminées, et une liste où ce qui attend MON geste vient en premier avec son
     bouton. Plus de vues Direction / À évaluer / Mes demandes, plus de tuiles de chiffres ni de phrases d'explication :
     le Tableau, les Statistiques, la disponibilité, le Registre, l'Archive Torque et l'évaluation sans demande sont dans
     « Actions ». Le circuit (direction → évaluateur → direction → représentant) ne change pas. */
  AMX.section('demandesEval', {
    titre: 'Évaluations', icone: 'outils', ordre: 23,
    visible: function () { return (AMX.perm('consulter') || AMX.estAdmin()) && (!AMX.voitEvaluations || AMX.voitEvaluations()); },
    onglets: [{ id: '', titre: 'Évaluations', compteur: function () { var c = AMX.compagnieChoisie('evaluations'); var l = aFaireTout(c); return l ? String(l) : ''; } }],
    monter: function (conteneur, ctx) { return new Vue(conteneur, ctx); }
  });
  /* Le représentant (vendeur, BDC) : le même écran, ses demandes seulement, jamais l'analyse ; le montant une fois confirmé. */
  AMX.section('evalPortail', {
    titre: 'Évaluations', icone: 'outils', ordre: 24,
    visible: function () { return AMX.perm('consulter') || AMX.estAdmin(); },
    onglets: [{ id: '', titre: 'Évaluations', compteur: function () { var c = AMX.compagnieChoisie('evaluations'); var l = (pretesPourMoi(c) || []).length + (questionsPourMoi(c) || []).length; return l ? String(l) : ''; } }],
    monter: function (conteneur, ctx) { return new Vue(conteneur, ctx, { portail: true }); }
  });
  /* Ce qui attend mon geste (compteur de l'onglet) */
  function aFaireTout(cie) {
    return aVous(cie).length;
  }
  /* Une demande terminée pour la personne qui regarde : annulée, refusée, ou valeur donnée sans plus rien à faire pour elle */
  function terminee(x, d, portail) {
    if (x.etat === 'annulee' || x.etat === 'refusee') return true;
    if (enCours(x)) return false;
    return !monAction(x, d, portail);
  }

  function Vue(conteneur, ctx, opts) {
    injecterCss();
    var self = this;
    this.el = conteneur; this.detruit = false;
    this.portail = !!(opts && opts.portail);
    this.vue = 'liste';                 /* liste | tableau | stats (les deux derniers par « Actions ») */
    this.groupe = 'encours';            /* encours | terminees */
    this.periode = AMX.memo.lire('evalDemandes_periode', '30');
    this.nTerminees = 60;
    this.construire();
    this.charger(false);
    this.surMaj = function () { if (!self.detruit) self.rendre(); };
    this.surCie = function () { if (!self.detruit) { self.rendre(); if (AMX.gesteMenuRecent()) self.charger(false, true); } };
    document.addEventListener('amx:evalDemandes', this.surMaj);
    document.addEventListener('amx:compagnie', this.surCie);
    this.minuterie = setInterval(function () { if (!self.detruit && !document.hidden) self.charger(true, true); }, 60000);
    this.horloge = setInterval(function () { if (!self.detruit && !document.hidden && self.vue !== 'stats') self.rendre(); }, 30000);   /* chronomètres */
    this.surPleinEcran = function () {};
    document.addEventListener('fullscreenchange', this.surPleinEcran);
    this.appliquerParams(ctx);
  }
  Vue.prototype.demonter = function () { this.detruit = true; clearInterval(this.minuterie); clearInterval(this.horloge); document.removeEventListener('amx:evalDemandes', this.surMaj); document.removeEventListener('amx:compagnie', this.surCie); document.removeEventListener('fullscreenchange', this.surPleinEcran); };
  Vue.prototype.naviguer = function (ctx) { this.appliquerParams(ctx); };
  Vue.prototype.appliquerParams = function (ctx) {
    var p = (ctx && ctx.params) || {};
    if (p.nouvelle) setTimeout(function () { demander({ vin: p.vin || '' }); }, 100);
    var voir = p.voir || '';   /* « vue » est pris par la tuile ; les anciens liens disaient voir=direction | pourMoi | deMoi */
    if (voir === 'tableau' || voir === 'stats') this.vue = voir; else if (voir) this.vue = 'liste';
    if (p.id) { this.cible = p.id; if (p.fiche !== '0') this.ficheDemandee = p.id; }
    if (cache.rep && (p.id || voir)) this.rendre();
  };
  /* 26 nov. (Eric Morin, VW, S43BBA826DC) : « Auto évaluée ? » — pour tout le monde, les représentants compris. Un client veut
  une auto que l'inventaire n'a pas : on la cherche parmi les évaluations faites par la concession (180 derniers jours) — une
  reprise à venir, un client qui pourrait vendre. GET ?evalCherche=1&q= (DemandesEval.gs › DEV_chercher) : sans les montants. */
  var CH_SUIVI_LIB = { client: 'Lien client', attente: 'En attente', complete: 'Complété / relance', perdu: 'Perdu', repris: 'Repris', wholesale: 'Wholesale', reprisWholesale: 'Repris wholesale', depot: 'Dépôt / commande', inventaire: 'En inventaire', incomplete: 'Fiche incomplète', sommaire: 'Évaluation sommaire', marketplace: 'Marketplace' };
  var CH_SUIVI_COUL = { client: 'bleu', attente: 'ambre', complete: 'vert', perdu: 'rouge', repris: 'bleu', wholesale: 'violet', reprisWholesale: 'violet', depot: 'ambre', inventaire: 'vert', marketplace: 'bleu' };
  function chercherEvaluee(compagnie) {
  if (!document.getElementById('de-cherche-css')) {
  var st = document.createElement('style'); st.id = 'de-cherche-css';
  st.textContent = [
  '.de-ch-barre { display: flex; gap: 8px; align-items: center; } .de-ch-barre input { flex: 1; min-width: 0; }',
  '.de-ch-liste { margin-top: 12px; display: grid; gap: 6px; max-height: 60vh; overflow: auto; }',
  '.de-ch-ligne { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; padding: 8px 10px; border: 1px solid var(--ligne); border-radius: 10px; background: var(--carte); font-size: 13px; }',
  '.de-ch-ligne.cliquable { cursor: pointer; } .de-ch-ligne.cliquable:hover { border-color: var(--vert); }',
  '.de-ch-ligne b { font-size: 14px; } .de-ch-ligne .mini { color: var(--encre-3); font-size: 12px; } .de-ch-ligne .droite { text-align: right; white-space: nowrap; display: grid; gap: 4px; justify-items: end; }',
  '.de-ch-ligne .cherchait { grid-column: 1 / -1; font-size: 12px; color: var(--encre-2); }'
  ].join('\n');
  document.head.appendChild(st);
  }
  var voitEval = !!(AMX.voitEvaluations && AMX.voitEvaluations()) && !(AMX.representantEval && AMX.representantEval());
  var cie = compagnie ? String(compagnie).toUpperCase() : '';
  var nomCie = cie ? ((AMX.COMPAGNIES_TOUTES && AMX.COMPAGNIES_TOUTES[cie]) || cie) : '';
  var input = h('input.saisie', { type: 'search', placeholder: 'ex. Tiguan 2022, Civic, Sierra, NIV…' });
  var btn = h('button.btn.primaire', { type: 'button', text: 'Chercher' });
  var liste = h('div.de-ch-liste');
  var aide = h('p.mini', { style: { color: 'var(--encre-3)', margin: '8px 0 0' }, text: 'Les évaluations faites ' + (nomCie ? 'par ' + nomCie : 'par vos concessions') + ' dans les 180 derniers jours : une reprise à venir, un client qui pourrait vendre. Sans les montants.' });
  var enCours = false;
  var lancer = function () {
  var q = input.value.trim(); if (q.length < 2 || enCours) return;
  enCours = true; btn.classList.add('occupe'); AMX.vider(liste); liste.appendChild(h('p.mini', { text: 'Recherche…' }));
  AMX.get({ evalCherche: 1, q: q }, { secours: false, delai: 60000 }).then(function (r) {
  enCours = false; btn.classList.remove('occupe'); AMX.vider(liste);
  if (r && r.vehicules && !r.evaluations) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (DemandesEval.gs, RoutesAjout.gs).');
  if (!r || r.ok === false || r.refuse) throw new Error((r && r.erreur) || 'Refusé');
  var deCie = function (e) { return (AMX.CONCESSION_COMPAGNIE && AMX.CONCESSION_COMPAGNIE[String(e.concession || '').toLowerCase()]) || ''; };
  var l = (r.evaluations || []).filter(function (e) { return !cie || !deCie(e) || deCie(e) === cie; });
  if (!l.length) { liste.appendChild(h('p.mini', { text: 'Aucune évaluation ne correspond à « ' + q + ' »' + (nomCie ? ' chez ' + nomCie : '') + ' dans les 180 derniers jours.' })); return; }
  liste.appendChild(h('p.mini', { style: { color: 'var(--encre-3)' }, text: l.length + ' évaluation' + (l.length > 1 ? 's' : '') + (r.total > l.length && !cie ? ' (sur ' + r.total + ')' : '') + ', la plus récente d\'abord.' }));
  l.forEach(function (e) {
  var nom = [e.annee, e.marque, e.modele, e.version].filter(Boolean).join(' ');
  var etat = e.statut ? h('span.puce.' + (CH_SUIVI_COUL[e.statut] || 'gris'), { text: CH_SUIVI_LIB[e.statut] || e.statut }) : h('span.puce.gris', { text: 'Sans suivi' });
  var qui = [e.conseiller ? 'demandée par ' + e.conseiller : '', e.par ? 'évaluée par ' + e.par : ''].filter(Boolean).join(' · ');
  var conc = (AMX.CONCESSIONS_TOUTES && AMX.CONCESSIONS_TOUTES[e.concession]) || '';
  var ligne = h('div.de-ch-ligne' + (voitEval ? '.cliquable' : ''), { title: voitEval ? 'Ouvrir l\'évaluation' : '' }, [
  h('div', [h('b', { text: nom || e.vin }), h('div.mini', { text: [e.km ? AMX.fmtNombre(Math.round(Number(e.km))) + ' km' : '', e.couleur, e.transmission, 'NIV …' + String(e.vin).slice(-8)].filter(Boolean).join(' · ') }), qui ? h('div.mini', { text: qui }) : null]),
  h('div.droite', [h('div', { text: AMX.fmtDateCourte ? AMX.fmtDateCourte(e.le) : String(e.le).slice(0, 10) }), etat, conc && !cie ? h('div.mini', { text: conc }) : null]),
  e.cherche ? h('div.cherchait', { text: 'Le client cherchait : ' + e.cherche }) : null]);
  if (voitEval) ligne.onclick = function () { AMX.aller('inventaire', 'evaluations', { vue: 'evaluation', vin: e.vin }); };
  liste.appendChild(ligne);
  });
  }).catch(function (e) { enCours = false; btn.classList.remove('occupe'); AMX.vider(liste); liste.appendChild(h('p', { style: { color: 'var(--rouge)' }, text: AMX.erreurTexte(e) })); });
  };
  btn.onclick = lancer;
  input.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); lancer(); } };
  AMX.modale({ titre: 'Auto évaluée ?', large: true, corps: h('div', [h('div.de-ch-barre', [input, btn]), aide, liste]), boutons: [{ texte: 'Fermer' }] });
  setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
  }
  Vue.prototype.construire = function () {
    var self = this;
    this.n2 = !!(AMX.ui2 && AMX.ui2());   // nouvelle disposition (20 déc.), comme Occasion et le Livre des ventes
    if (this.n2) cssDm2();
    this.btnDemander = h('button.btn.primaire.de-nouvelle', { type: 'button', html: I.plus + '<span>Nouvelle évaluation</span>', onclick: function () { demander({ compagnie: AMX.compagnieChoisie('evaluations') }); } });
    /* 20 nov. (Maxime) : « Évaluation sans enregistrer » à côté de « Nouvelle évaluation » — l'analyse d'un véhicule par NIV, ou
       par année, marque, modèle et version, sans rien écrire au registre. Seulement pour qui voit les évaluations. */
    this.btnSans = h('button.btn.de-sans', { type: 'button', hidden: true, title: 'Marché, OpenLane, CARFAX : par NIV, ou par année, marque, modèle et version. Rien n\'est enregistré.',
      html: I.recherche + '<span>Évaluation sans enregistrer</span>', onclick: function () { AMX.aller('inventaire', 'evaluations', { vue: 'evaluation', rapide: 1 }); } });
    if (!this.portail && AMX.voitEvaluations && AMX.voitEvaluations()) this.btnSans.hidden = false;
    this.btnCherche = h('button.btn.de-cherche', { type: 'button', title: 'Un client veut une auto que l\'inventaire n\'a pas ? Cherchez-la parmi les évaluations faites par la concession (180 derniers jours).',
    html: I.recherche + '<span>Auto évaluée ?</span>', onclick: function () { chercherEvaluee(AMX.compagnieChoisie('evaluations')); } }); /* 26 nov. (S43BBA826DC) */
    this.elMenu = h('span');
    this.elDispo = h('span');
    /* 19 nov. : `.page` = les marges de toutes les pages (le titre collait au bord gauche de l'écran). */
    this.el.appendChild(h('div.page.de-page' + (this.portail ? '.de-portail' : '') + (this.n2 ? '.dm2' : ''), [
      h('div.entete-page', [h('div', { style: { minWidth: 0 } }, [h('div.de-titre', [h('h1', 'Évaluations'), this.elDispo])]), h('div.actions', [this.elMenu, this.btnCherche, this.btnSans, this.btnDemander])]),
      this.elRetour = h('div'),
      this.elCies = h('div'),
      this.elGros = h('div.dm2-tuiles'),
      this.elFiltres = h('div.de-filtres', [
        h('div.recherche', [h('span', { html: I.recherche }), this.inputQ = h('input.saisie', { type: 'search', placeholder: 'Chercher : NIV, véhicule, client, nom', oninput: function () { self.rendre(); } })]),
        this.n2 ? (this.elEtape = h('select.saisie.dm2-etape', { 'aria-label': 'Étape de la demande', onchange: function () { self.groupe = this.value; self.rendre(); } })) : null,
        this.segVue = h('div.' + (this.n2 ? 'dm2-vues' : 'segment.de-vues'), { role: 'group', 'aria-label': 'Vue' })
      ]),
      this.segGroupe = h('div.evl-onglets.de-groupes', { role: 'tablist', 'aria-label': 'Étape de la demande' }),
      this.elEtats = h('div.inv2-statuts.de-etats'),
      this.elPortee = h('div'),
      this.elTuiles = h('div.kpis.de-tuiles'),
      this.elListe = h('div.de-liste')
    ]));
  };
  /* Le menu « Actions » : ce qui n'est pas la tâche du moment */
  Vue.prototype.rendreMenu = function (d) {
    var self = this, moi = d.moi || {}, items = [];
    AMX.vider(this.elMenu);
    var voitEval = !this.portail && AMX.voitEvaluations && AMX.voitEvaluations();
    if (this.btnSans) this.btnSans.hidden = !voitEval;   /* le bouton est dans l'en-tête, plus dans ce menu (20 nov.) */
    /* 21 nov. (S695042FAA2, Frédéric Beauvais) : « envoyer un lien » est aussi ici — le client fait le tour de son véhicule
       (NIV, km, photos) sur son téléphone ; le texto part du site. La même fenêtre que dans Relance › Leads. */
    if (AMX.leads && AMX.leads.nouveauLien) items.push({ texte: 'Envoyer un lien d\'évaluation au client', action: function () { AMX.leads.nouveauLien(); } });
    /* 4 déc. (SDABBC72AF5, Eric Morin, VW : « les liens envoyés au client ne nous sont pas retournés dans ScanAutomax, rien dans mes évals ») :
       ce que le client remplit arrive dans Relance › Leads (pas dans les demandes d'évaluation). Le chemin est ici, avec le nombre à répondre. */
    if (AMX.leads && (!AMX.voitOnglet || AMX.voitOnglet('relance', 'leads'))) {
      var nbRecus = AMX.leads.compteur ? AMX.leads.compteur() : '';
      items.push({ texte: 'Voir les liens remplis par les clients' + (nbRecus ? ' (' + nbRecus + ' à répondre)' : ''), action: function () { AMX.aller('relance', 'leads'); } });
    }
    if (voitEval) {
      items.push({ texte: 'Évaluer un véhicule (sans demande)', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'evaluation' }); } });
      items.push({ texte: 'Registre des évaluations', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'evaluations' }); } });
      items.push({ texte: 'Archive Torque', action: function () { AMX.aller('inventaire', 'evaluations', { vue: 'torque' }); } });
    }
    if (!this.portail && (moi.evaluateur || moi.direction)) {
      items.push({ texte: 'Tableau (écran du bureau)', action: function () { self.vue = 'tableau'; self.rendre(); } });
      items.push({ texte: 'Statistiques', action: function () { self.vue = 'stats'; self.rendre(); } });
    }
    if (!this.portail && moi.evaluateur) items.push({ texte: 'Ma disponibilité…', action: function () { modalePresence({ nom: moi.nom || 'Moi', courriel: moi.courriel, presence: moi.presence, presenceJusqu: moi.presenceJusqu }); } });
    if (!this.portail && moi.direction) items.push({ texte: 'Disponibilité des évaluateurs…', action: function () { self.modaleEquipe(d); } });
    items.push({ texte: 'Rafraîchir', action: function () { self.charger(true); } });
    if (AMX.menuActions) this.elMenu.appendChild(AMX.menuActions(items));
    /* l'évaluateur voit d'un coup d'œil s'il est « occupé » ou « absent » (sinon rien) */
    AMX.vider(this.elDispo);
    if (!this.portail && moi.evaluateur && moi.presence && moi.presence !== 'disponible')
      this.elDispo.appendChild(h('button.de-dispo.' + TON_PRESENCE[moi.presence], { type: 'button', title: 'Changer ma disponibilité', onclick: function () { modalePresence({ nom: moi.nom || 'Moi', courriel: moi.courriel, presence: moi.presence, presenceJusqu: moi.presenceJusqu }); } },
        [h('i.de-point.' + TON_PRESENCE[moi.presence]), textePresence(moi)]));
  };
  Vue.prototype.modaleEquipe = function (d) {
    var cie = AMX.compagnieChoisie('evaluations'), codes = cie ? [cie] : Object.keys(d.evaluateurs || {}), corps = h('div');
    codes.forEach(function (c) {
      var liste = (d.evaluateurs[c] || []).filter(function (e) { return !e.groupe; });
      corps.appendChild(h('h3.fe-h', { text: nomCie(c) }));
      corps.appendChild(liste.length ? h('div.de-evaluateurs', liste.map(function (e) {
        return h('button.de-eval' + (e.presence === 'absent' ? '.attenue' : ''), { type: 'button', onclick: function () { m.fermer(); modalePresence(e); } },
          [h('b', [h('i.de-point.' + TON_PRESENCE[e.presence || 'disponible']), e.nom]), h('span', { text: textePresence(e) + (e.ouvertes ? ' · ' + e.ouvertes + ' en cours' : '') })]);
      })) : h('p.mini', { text: 'Aucun évaluateur : cochez le droit « Évaluateur » dans Admin.' }));
    });
    var m = AMX.modale({ titre: 'Disponibilité des évaluateurs', corps: corps, boutons: [{ texte: 'Fermer' }] });
  };
  Vue.prototype.charger = function (force, silencieux) {
    var self = this;
    if (!cache.rep) { AMX.vider(this.elListe); this.elListe.appendChild(AMX.chargeur ? AMX.chargeur('Évaluations') : h('p.doux', 'Lecture…')); }
    else if (!this.elListe.firstChild) {
      /* 15 déc. (vitesse) : la liste déjà en mémoire s'affiche tout de suite ; le serveur la remplace. Une fiche demandée par
         l'adresse attend toujours la vraie réponse. */
      var fd = this.ficheDemandee; this.ficheDemandee = ''; this.rendre(); this.ficheDemandee = fd;
    }
    charger(force).then(function () { if (!self.detruit) { self.rendre(); if (!self.portail) preparerMesDemandes(); } }).catch(function (e) {
      if (self.detruit) return;
      if (!cache.rep) { AMX.vider(self.elListe); self.elListe.appendChild(h('div.carte', [h('div.carte-corps', [h('p', { style: { color: 'var(--rouge)' }, text: AMX.erreurTexte(e) })])])); }
      if (!silencieux) erreur(e);
    });
  };
  Vue.prototype.rendre = function () {
    var self = this, d = cache.rep; if (!d) return;
    var cie = AMX.compagnieChoisie('evaluations');
    AMX.barreConcessions(this.elCies, { domaine: 'evaluations', valeur: cie, onchange: function (c) { AMX.choisirCompagnie(c); } });
    this.rendreMenu(d);
    var base = d.demandes.filter(function (x) { return (!cie || x.compagnie === cie) && (!self.portail || x.deMoi); });
    var q = this.inputQ.value, mots = AMX.motsCherches(q);
    var cherche = function (x) { return !mots.length || AMX.correspond([x.vin, x.vehicule, x.client, x.telephone, x.demandeParNom, x.evaluateurNom, x.prisParNom, x.id, x.note], mots); };
    var liste = base.filter(cherche);
    AMX.vider(this.elRetour);
    if (this.vue === 'tableau' || this.vue === 'stats') {
      this.elRetour.appendChild(AMX.retourSujets ? AMX.retourSujets('Retour à la liste', function () { self.vue = 'liste'; self.rendre(); }) : h('button.btn', { type: 'button', text: '‹ Retour à la liste', onclick: function () { self.vue = 'liste'; self.rendre(); } }));
      this.segGroupe.style.display = 'none'; this.segVue.style.display = 'none'; this.elGros.style.display = 'none'; if (this.elEtape) this.elEtape.style.display = 'none';
      if (this.vue === 'tableau') this.rendreTableau(d, liste, cie, q); else this.rendreStats(d, liste, cie, q);
    } else {
      this.segGroupe.style.display = ''; this.segVue.style.display = ''; this.elGros.style.display = ''; if (this.elEtape) this.elEtape.style.display = '';
      AMX.vider(this.elEtats); AMX.vider(this.elPortee); AMX.vider(this.elTuiles);
      this.rendreListe(d, liste, cie);
    }
    if (this.cible) { var c = this.el.querySelector('[data-id="' + this.cible + '"]'); if (c) { c.scrollIntoView({ block: 'center' }); c.classList.add('de-cible'); this.cible = ''; } }
    /* le lien d'un courriel ou d'un texto ouvre la fiche de la demande (une fois) */
    if (this.ficheDemandee && cache.quand) { var vf = d.demandes.filter(function (x) { return x.id === self.ficheDemandee; })[0]; this.ficheDemandee = ''; if (vf) setTimeout(function () { if (!self.detruit) ficheDemande(vf, { portail: self.portail }); }, 60); }
  };

  /* La liste : En cours (ce qui attend mon geste d'abord) ou Terminées */
  Vue.prototype.rendreListe = function (d, liste, cie) {
    /* 9 déc. (Maxime : « Demandes en cours aussi ») : même disposition que « Toutes les évaluations », façon Torque — une rangée
       d'onglets avec leur nombre (En cours, À vous, chaque étape, Terminées) et deux vues, Cartes (avec la photo) ou Liste. */
    var self = this, portail = this.portail;
    if (AMX.evalListe && AMX.evalListe.css) AMX.evalListe.css();
    var enCoursL = liste.filter(function (x) { return !terminee(x, d, portail); });
    var finies = liste.filter(function (x) { return terminee(x, d, portail); });
    var aMoi = [], autres = [];
    enCoursL.forEach(function (x) { (monTour(x, d, portail) ? aMoi : autres).push(x); });
    var ETAPES = portail ? [] : ['approbation', 'afaire', 'encours', 'aconfirmer', 'faite'];
    var onglets = [['encours', 'En cours', enCoursL.length, ''], ['avous', 'À vous', aMoi.length, 'rouge']]
      .concat(ETAPES.map(function (e) { return ['e_' + e, PHASES[e][0], enCoursL.filter(function (x) { return phase(x) === e; }).length, '']; }))
      .concat([['terminees', 'Terminées', finies.length, 'vert']]);
    if (!onglets.some(function (o) { return o[0] === self.groupe; })) this.groupe = 'encours';
    AMX.vider(this.segGroupe);
    if (this.n2) this.rendreGros(onglets); else onglets.forEach(function (o) {
      var actif = self.groupe === o[0];
      if (!o[2] && !actif && o[0] !== 'encours' && o[0] !== 'terminees') return;
      self.segGroupe.appendChild(h('button.evl-onglet' + (actif ? '.actif' : '') + (o[3] ? '.' + o[3] : ''), { type: 'button', role: 'tab', 'aria-selected': String(actif), onclick: function () { self.groupe = o[0]; self.rendre(); } }, [h('span', { text: o[1] }), h('b', { text: String(o[2]) })]));
    });
    var cleVue = this.n2 ? 'de_vue2' : 'de_vue';
    var modeVue = AMX.memo.lire(cleVue, this.n2 ? 'liste' : 'cartes') === 'liste' ? 'liste' : 'cartes';
    AMX.vider(this.segVue);
    (this.n2 ? [['liste', 'Liste'], ['cartes', 'Photos']] : [['cartes', '▦ Cartes'], ['liste', '☰ Liste']]).forEach(function (v) {
      self.segVue.appendChild(h('button' + (modeVue === v[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': String(modeVue === v[0]), text: v[1], onclick: function () { AMX.memo.ecrire(cleVue, v[0]); self.rendre(); } }));
    });
    var poser = function (arr) {
      if (modeVue === 'liste') { arr.forEach(function (x) { self.elListe.appendChild(self.ligne(x, d)); }); return; }
      var g = h('div.evl-cartes.de-cartes'); arr.forEach(function (x) { g.appendChild(self.carte(x, d)); }); self.elListe.appendChild(g);
    };
    AMX.vider(this.elListe);
    if (this.groupe === 'terminees') {
      var tri = finies.slice().sort(function (a, b) { return String(b.issueLe || b.confirmeLe || b.faiteLe || b.creeLe || '').localeCompare(String(a.issueLe || a.confirmeLe || a.faiteLe || a.creeLe || '')); });
      if (!tri.length) { this.elListe.appendChild(h('p.de-vide', { text: 'Aucune évaluation terminée.' })); return; }
      poser(tri.slice(0, this.nTerminees));
      if (tri.length > this.nTerminees) this.elListe.appendChild(h('button.btn.de-plus-btn', { type: 'button', text: 'Voir ' + Math.min(60, tri.length - this.nTerminees) + ' de plus', onclick: function () { self.nTerminees += 60; self.rendre(); } }));
      return;
    }
    var RANG = { approbation: 0, aconfirmer: 1, afaire: 2, encours: 3, faite: 4 };
    var urgence = function (a, b) {
      return ((tractionATraiter(b) ? 1 : 0) - (tractionATraiter(a) ? 1 : 0)) || ((b.infoDemandee && b.deMoi ? 1 : 0) - (a.infoDemandee && a.deMoi ? 1 : 0)) || ((RANG[a.etat] || 0) - (RANG[b.etat] || 0)) || String(a.creeLe || '').localeCompare(String(b.creeLe || ''));
    };
    aMoi.sort(urgence); autres.sort(urgence);
    if (this.groupe === 'avous' || /^e_/.test(this.groupe)) {
      var etape = this.groupe.slice(2);
      var l = (this.groupe === 'avous' ? aMoi : aMoi.concat(autres).filter(function (x) { return phase(x) === etape; }));
      if (!l.length) { this.elListe.appendChild(h('p.de-vide', { text: this.groupe === 'avous' ? 'Rien n\'attend votre geste.' : 'Aucune demande à cette étape.' })); return; }
      poser(l); return;
    }
    if (!aMoi.length && !autres.length) {
      this.elListe.appendChild(h('div.de-vide-grand', [h('p', { text: 'Rien en cours.' }), h('button.btn.primaire', { type: 'button', html: I.plus + '<span>Nouvelle évaluation</span>', onclick: function () { demander({ compagnie: cie }); } })]));
      return;
    }
    if (aMoi.length) {
      this.elListe.appendChild(h('h2.de-groupe', [h('span', 'À vous'), h('b', { text: String(aMoi.length) })]));
      poser(aMoi);
    }
    if (autres.length) {
      this.elListe.appendChild(h('h2.de-groupe.doux', [h('span', aMoi.length ? 'Les autres en cours' : 'En cours'), h('b', { text: String(autres.length) })]));
      poser(autres);
    }
  };

  /* ------------------------------ Nouvelle disposition (20 déc. 2026) ------------------------------
     Trois grosses tuiles (À vous, En cours, Terminées), l'étape dans un menu, et des lignes plus grandes et plus claires. */
  Vue.prototype.rendreGros = function (onglets) {
    var self = this, SOUS = { avous: 'attendent votre geste', encours: 'pas encore terminées', terminees: 'valeur donnée ou fermées' };
    AMX.vider(this.elGros);
    ['avous', 'encours', 'terminees'].forEach(function (id) {
      var o = onglets.filter(function (x) { return x[0] === id; })[0], actif = self.groupe === id;
      self.elGros.appendChild(h('button.dm2-tuile' + (actif ? '.choisie' : '') + (id === 'avous' && o[2] ? '.ambre' : ''), { type: 'button', 'aria-label': o[1] + ' : ' + o[2],
        onclick: function () { self.groupe = actif && id !== 'encours' ? 'encours' : id; self.rendre(); } }, [h('b', { text: String(o[2]) }), h('span', { text: o[1] }), h('small', { text: SOUS[id] })]));
    });
    AMX.vider(this.elEtape);
    var etapes = onglets.filter(function (o) { return /^e_/.test(o[0]) && (o[2] || self.groupe === o[0]); });
    this.elEtape.hidden = !etapes.length;
    this.elEtape.appendChild(h('option', { value: /^e_/.test(this.groupe) ? 'encours' : this.groupe, text: 'Toutes les étapes' }));
    etapes.forEach(function (o) { self.elEtape.appendChild(h('option', { value: o[0], selected: self.groupe === o[0] ? true : undefined, text: o[1] + ' (' + o[2] + ')' })); });
  };
  function cssDm2() {
    if (document.getElementById('css-dm2')) return;
    var P = 'html.ui2 .de-page.dm2 ', s = document.createElement('style'); s.id = 'css-dm2';
    var ecrire = function (l) { return l.map(function (x) { return x[0].split(',').map(function (y) { return P + y; }).join(',') + '{' + x[1] + '}'; }).join('\n'); };
    s.textContent = ecrire([
      ['.entete-page h1', 'font-size:30px;line-height:1.15'],
      ['.entete-page .btn', 'height:44px;font-size:15px;border-radius:12px'],
      ['.dm2-tuiles', 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:8px 0 14px'],
      ['.dm2-tuile', 'background:#fff;border:2px solid transparent;border-radius:16px;padding:16px 20px;text-align:left;min-width:0;cursor:pointer;font:inherit;color:#141A1F'],
      ['.dm2-tuile:hover', 'border-color:#D5DBE1'],
      ['.dm2-tuile.choisie', 'border-color:#008840'],
      ['.dm2-tuile b', 'display:block;font-size:34px;line-height:1.1;font-weight:700'],
      ['.dm2-tuile.ambre b', 'color:#955F10'],
      ['.dm2-tuile span', 'display:block;font-size:15px;font-weight:600;margin-top:4px'],
      ['.dm2-tuile small', 'display:block;font-size:14px;color:#4B5563;margin-top:2px'],
      ['.de-filtres', 'display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin:0 0 12px;background:none;border:0;padding:0'],
      ['.de-filtres .recherche', 'position:relative;flex:1 1 280px;min-width:0;max-width:none'],
      ['.de-filtres .recherche > span', 'position:absolute;left:14px;top:13px;width:20px;height:20px;color:#5F6978;pointer-events:none;display:block'],
      ['.de-filtres .recherche > span svg', 'left:0;top:0;transform:none;width:20px;height:20px'],
      ['.de-tuiles:empty', 'display:none'],
      ['.de-filtres .recherche input.saisie', 'width:100%;max-width:none;height:46px;font-size:16px;border-radius:12px;background:#fff;padding-left:44px;margin:0'],
      ['.dm2-etape', 'height:46px;font-size:15px;border-radius:12px;width:auto;max-width:260px;background-color:#fff;margin:0'],
      ['.dm2-etape[hidden]', 'display:none'],
      ['.dm2-vues', 'display:flex;gap:18px'],
      ['.dm2-vues button', 'background:none;border:0;padding:4px 0;font:inherit;font-size:15px;font-weight:600;color:#5F6978;cursor:pointer;border-bottom:2px solid transparent'],
      ['.dm2-vues button.actif', 'color:#141A1F;border-bottom-color:#008840'],
      ['.de-groupes', 'display:none !important'],
      ['h2.de-groupe', 'font-size:20px;margin:18px 2px 10px'],
      ['h2.de-groupe b', 'background:none;color:#5F6978;padding:0;font-size:18px;font-weight:600'],
      ['.de-l', 'grid-template-columns:84px minmax(0,1fr) auto auto;grid-template-areas:"photo haut valeur btn" "photo bas valeur btn";gap:4px 18px;background:#fff;border:0;border-left:4px solid #D5DBE1;border-radius:16px;box-shadow:none;padding:14px 18px 14px 14px;margin:0 0 10px;min-height:84px'],
      ['.de-l:hover', 'background:#F7F9FA'],
      ['.de-l.a-moi', 'background:#fff'],
      ['.de-l.trx-rouge', 'background:#FDECEC'],
      ['.dm2-photo', 'grid-area:photo;align-self:center'],
      ['.dm2-photo .evl-photo.mini', 'width:84px;height:62px;border-radius:10px'],
      ['.de-l-haut', 'align-items:center;gap:4px 12px'],
      ['.de-l-titre', 'order:-1;font-size:16px;font-weight:700'],
      ['.de-l-haut .badge', 'font-size:14px'],
      ['.de-niv,.de-l-quand,.de-l-sous', 'font-size:14px;color:#4B5563'],
      ['.de-chrono', 'font-size:14px'],
      ['.de-l-valeur b', 'font-size:18px'],
      ['.de-l-valeur span', 'font-size:14px'],
      ['.de-l-btn', 'height:42px;font-size:15px;border-radius:12px'],
      ['.de-l-resume', 'font-size:14px;color:#4B5563;text-decoration:underline;text-underline-offset:3px']
    ]) + '\n@media (max-width:760px){' + ecrire([
      ['.entete-page h1', 'font-size:26px'],
      ['.dm2-tuiles', 'gap:8px'],
      ['.dm2-tuile', 'padding:12px'], ['.dm2-tuile b', 'font-size:26px'], ['.dm2-tuile small', 'display:none'],
      ['.de-filtres .recherche', 'flex:1 1 100%'],
      ['.dm2-etape', 'flex:1 1 160px;max-width:none'],
      ['.de-l', 'grid-template-columns:84px minmax(0,1fr);grid-template-areas:"photo haut" "bas bas" "valeur valeur" "btn btn";gap:8px 12px;padding:14px'],
      ['.de-l-btns', 'display:flex;justify-content:stretch;align-items:center;gap:8px'],
      ['.de-l-btn', 'flex:1 1 auto;justify-content:center'],
      ['.de-l-valeur', 'text-align:left;justify-items:start']
    ]) + '}';
    document.head.appendChild(s);
  }

  /* Une carte (vue Cartes) : la photo, l'étape, le véhicule, le km, le NIV, le client, qui l'a demandée, la valeur et mon geste. */
  Vue.prototype.carte = function (x, d) {
    var self = this, R = reglages(d), ph = phase(x), c = chrono(x, R), geste = monAction(x, d, this.portail);
    var complete = ouvrirComplete(x, this.portail);
    var ouvrir = function () { if (complete) complete(); else ficheDemande(x, { portail: self.portail }); };
    var photo = AMX.evalListe && AMX.evalListe.photo ? AMX.evalListe.photo({ vin: x.vin, marque: x.marque || String(x.vehicule || '').replace(/^\s*(19|20)\d\d\s+/, '').split(/\s+/)[0], annee: x.annee, modele: x.modele || x.vehicule }, true) : h('div.evl-photo');
    photo.appendChild(h('span.evl-statut.' + PHASES[ph][1], { text: libellePhase(x, this.portail) }));
    if (c) photo.appendChild(h('span.evl-tag.de-chrono-tag.' + c.ton, { text: duree(c.min) }));
    var titre = x.vehicule || [x.annee, x.marque, x.modele].filter(Boolean).join(' ') || x.vin;
    var valeur = null;
    if (x.etat === 'faite' && x.montantCache) valeur = h('div.evl-valeurs', [h('div', [h('span', { text: 'Valeur' }), h('b', { text: 'Prête — voir la direction' })])]);
    else if (x.etat === 'faite' && x.valeur) valeur = h('div.evl-valeurs', [h('div', [h('span', { text: 'Valeur confirmée' }), h('b', { text: argent(x.valeur) })]), x.issue ? h('div', [h('span', { text: 'Résultat' }), h('b', { text: ISSUES[x.issue] })]) : (x.expiree ? h('div', [h('span', { text: 'Validité' }), h('b.rouge', { text: 'échue' })]) : null)]);
    else if (x.etat === 'aconfirmer' && x.valeurEvaluateur && !this.portail) valeur = h('div.evl-valeurs', [h('div', [h('span', { text: 'Évaluateur' }), h('b', { text: argent(x.valeurEvaluateur) })]), h('div', [h('span', { text: 'À confirmer' }), h('b', { text: 'direction' })])]);
    var info = function (lib, val, sous) { return val ? h('div.evl-info', [h('span', { text: lib }), h('b', { text: val }), sous ? h('small', { text: sous }) : null]) : null; };
    var badges = [];
    if (x.source === 'traction') badges.push(h('span.badge.sans-point.' + (tractionATraiter(x) ? 'rouge' : 'bleu'), { text: 'Traction' }));
    if (x.source === 'lien') badges.push(h('span.badge.sans-point.bleu', { text: 'Lien client' }));
    if (x.infoDemandee) badges.push(h('span.badge.sans-point.ambre', { text: 'Question' }));
    if (priseParAutre(x) && !this.portail && estOuverte(x)) badges.push(h('span.badge.sans-point.gris', { text: 'Prise par ' + (x.prisParNom || x.evaluateurNom || '—') }));
    var corps = h('div.evl-carte-corps', { role: 'button', tabindex: '0', title: complete ? 'Ouvrir l\'évaluation complète' : 'Ouvrir la fiche', onclick: ouvrir, onkeydown: function (e) { if (e.key === 'Enter') ouvrir(); } }, [
      h('div.evl-titre', [h('div', [h('div.evl-veh', { text: titre }), badges.length ? h('div.de-l-badges', badges) : null])]),
      h('div.evl-km', { text: x.km ? AMX.fmtNombre(Number(x.km)) + ' km' : '—' }),
      h('div.evl-niv', { text: x.vin || 'sans NIV' }),
      h('div.evl-date', { text: 'Demandée ' + quand(x.creeLe) + (AMX.compagnieChoisie('evaluations') ? '' : ' · ' + nomCie(x.compagnie)) }),
      h('div.evl-infos', [
        info('Client', x.client, x.telephone || ''),
        info('Demandée par', x.demandeParNom),
        info('Évaluateur', x.prise ? (x.prisParNom || x.evaluateurNom) : (x.evaluateurNom ? 'proposée à ' + x.evaluateurNom : ''))
      ]),
      valeur,
      AMX.ligneAvancement ? h('div.de-carte-avance', [AMX.ligneAvancement(pasDe(x), { compact: true })]) : null
    ]);
    var actions = h('div.evl-actions', [
      geste ? h('button.evl-act.de-act-geste', { type: 'button', text: geste.texte, onclick: function (e) { e.stopPropagation(); geste.faire(); } })
        : h('button.evl-act', { type: 'button', text: complete ? 'Ouvrir l\'évaluation' : 'Ouvrir', onclick: ouvrir }),
      h('button.evl-act', { type: 'button', text: 'Résumé', onclick: function (e) { e.stopPropagation(); ficheDemande(x, { portail: self.portail }); } })
    ]);
    return h('article.evl-carte.de-carte-d' + (geste ? '.a-moi' : '') + (c && c.ton === 'rouge' ? '.retard' : ''), { 'data-id': x.id }, [h('div.evl-photo-lien', { onclick: ouvrir, style: { cursor: 'pointer' } }, [photo]), corps, actions]);
  };

  /* Une ligne : le véhicule, où elle en est, la valeur, et mon bouton s'il y en a un. Un clic ouvre la fiche. */
  /* 17 nov. (S25ABD0DCF4, Marc-André : « voir le NIV avant de cliquer sur le véhicule, si deux modèles identiques ») :
     les 8 derniers caractères du NIV sur chaque ligne et chaque carte (le NIV complet au survol). */
  function nivCourt(vin) { var v = String(vin || '').trim().toUpperCase(); return v.length >= 8 ? 'NIV …' + v.slice(-8) : (v ? 'NIV ' + v : ''); }
  Vue.prototype.ligne = function (x, d) {
    var self = this, R = reglages(d), ph = phase(x), c = chrono(x, R), geste = monAction(x, d, this.portail);
    var titre = x.vehicule || [x.annee, x.marque, x.modele].filter(Boolean).join(' ') || x.vin;
    var qui = this.portail ? (x.evaluateurNom && x.prise ? 'évaluée par ' + x.evaluateurNom : '') : (x.demandeParNom || '');
    var sous = [x.km ? AMX.fmtNombre(Number(x.km)) + ' km' : '', x.client || '', qui].filter(Boolean).join(' · ');
    var valeur = null;
    if (x.etat === 'faite' && x.montantCache) valeur = h('div.de-l-valeur', [h('b', { text: 'Prête' }), h('span', { text: 'voir la direction' })]);
    else if (x.etat === 'faite' && x.valeur) valeur = h('div.de-l-valeur', [h('b', { text: argent(x.valeur) }), x.expiree ? h('span.rouge', { text: 'échue' }) : (x.issue ? h('span', { text: ISSUES[x.issue] }) : null)]);
    else if (x.etat === 'aconfirmer' && x.valeurEvaluateur && !this.portail) valeur = h('div.de-l-valeur.attente', [h('b', { text: argent(x.valeurEvaluateur) }), h('span', { text: 'à confirmer' })]);
    var badges = [];
    if (x.source === 'traction') badges.push(h('span.badge.sans-point.' + (tractionATraiter(x) ? 'rouge' : 'bleu'), { text: 'Traction' }));
    if (x.source === 'lien') badges.push(h('span.badge.sans-point.bleu', { text: 'Lien client', title: 'Le client a rempli le lien d\'évaluation (NIV, km, photos) : ses photos sont dans Relance › Leads.' }));   /* 5 déc. (SDABBC72AF5) */
    if (x.infoDemandee) badges.push(h('span.badge.sans-point.ambre', { text: 'Question' }));
    if (priseParAutre(x) && !this.portail && estOuverte(x)) badges.push(h('span.badge.sans-point.gris', { text: 'Prise par ' + (x.prisParNom || x.evaluateurNom || '—') }));
    var btn = geste ? h('button.btn.primaire.de-l-btn', { type: 'button', text: geste.texte, onclick: function (e) { e.stopPropagation(); geste.faire(); } }) : null;
    /* 30 nov. (Maxime : « on ne peut pas facilement rentrer dans une évaluation déjà faite pour voir les détails ») : pour qui voit
       les évaluations, un clic sur la ligne ouvre l'évaluation complète (marché, prix, photos) ; le petit résumé reste derrière
       « Résumé ». Le représentant (portail) garde le résumé : il ne voit jamais l'analyse. */
    var complete = ouvrirComplete(x, this.portail);
    var ouvrir = function () { if (complete) complete(); else ficheDemande(x, { portail: self.portail }); };
    var actionsLigne = h('div.de-l-btns', [
      btn || (complete ? h('button.btn.de-l-btn', { type: 'button', text: 'Ouvrir l\'évaluation', onclick: function (e) { e.stopPropagation(); complete(); } }) : null),
      complete ? h('button.btn.fantome.petit.de-l-resume', { type: 'button', text: 'Résumé', onclick: function (e) { e.stopPropagation(); ficheDemande(x, { portail: self.portail }); } }) : null
    ]);
    var ligne = h('div.de-l.' + ph + (geste ? '.a-moi' : '') + (c && c.ton === 'rouge' ? '.retard' : '') + (tractionATraiter(x) ? '.trx-rouge' : ''), { 'data-id': x.id, role: 'button', tabindex: '0',
      title: complete ? 'Ouvrir l\'évaluation complète' : 'Ouvrir la fiche', onclick: ouvrir, onkeydown: function (e) { if (e.key === 'Enter') ouvrir(); } }, [
      this.n2 && AMX.evalListe && AMX.evalListe.photo ? h('div.dm2-photo', [AMX.evalListe.photo({ vin: x.vin, marque: x.marque || String(x.vehicule || '').replace(/^\s*(19|20)\d\d\s+/, '').split(/\s+/)[0], annee: x.annee, modele: x.modele || x.vehicule }, false)]) : null,
      h('div.de-l-haut', [
        h('span.badge.sans-point.' + PHASES[ph][1], { text: libellePhase(x, this.portail) }),
        h('b.de-l-titre', { text: titre }),
        nivCourt(x.vin) ? h('span.de-niv', { text: nivCourt(x.vin), title: 'NIV ' + x.vin }) : null,   // 17 nov. (S25ABD0DCF4) : le NIV avant d'ouvrir
        badges.length ? h('span.de-l-badges', badges) : null,
        c ? h('span.de-chrono.' + c.ton, { text: duree(c.min) }) : h('span.de-l-quand', { text: quand(x.confirmeLe || x.faiteLe || x.creeLe) })
      ]),
      h('div.de-l-bas', [h('span.de-l-sous', { text: sous }), AMX.ligneAvancement ? AMX.ligneAvancement(pasDe(x), { compact: true }) : null]),
      valeur, actionsLigne
    ]);
    return ligne;
  };

  /* --- Tableau (colonnes) --- */
  Vue.prototype.rendreTableau = function (d, base, cie, q) {
    var self = this, R = reglages(d);
    this.elEtats.style.display = 'none'; AMX.vider(this.elEtats);
    var semaine = Date.now() - 7 * 86400000;
    var avecDirection = base.some(function (x) { return x.circuit === 'directeur'; });   /* 2 nov. : les colonnes de la direction, dès qu'une demande suit le circuit */
    var cols = (avecDirection ? [['approbation', 'À approuver', function (x) { return x.etat === 'approbation'; }]] : []).concat([
      ['afaire', 'À prendre', function (x) { return x.etat === 'afaire'; }],
      ['encours', 'En évaluation', function (x) { return x.etat === 'encours'; }]]).concat(avecDirection ? [['aconfirmer', 'À confirmer', function (x) { return x.etat === 'aconfirmer'; }]] : []).concat([
      ['faite', 'Valeur donnée', function (x) { return x.etat === 'faite' && x.issue !== 'achetee' && x.issue !== 'perdue' && !x.remplaceePar && new Date(x.faiteLe || x.creeLe).getTime() > Date.now() - (R.validite + 3) * 86400000; }],
      ['conclues', 'Conclues (7 jours)', function (x) { return (x.issue === 'achetee' || x.issue === 'perdue') && new Date(x.issueLe || x.faiteLe || x.creeLe).getTime() > semaine; }]
    ]);
    var iFaite = cols.map(function (c) { return c[0]; }).indexOf('faite');
    var ancien = function (a, b) { return String(a.creeLe).localeCompare(String(b.creeLe)); };   /* ouvertes : la plus vieille en haut */
    var recent = function (a, b) { return String(b.issueLe || b.faiteLe || b.creeLe).localeCompare(String(a.issueLe || a.faiteLe || a.creeLe)); };
    var parCol = cols.map(function (c, i) { return base.filter(c[2]).sort(i < iFaite ? ancien : recent); });
    var colDe = function (id) { var i = cols.map(function (c) { return c[0]; }).indexOf(id); return i >= 0 ? parCol[i] : []; };
    var n = parCol.reduce(function (s, l) { return s + l.length; }, 0);
    AMX.porteeChiffres(this.elPortee, { n: n, unite: ['demande', 'demandes'], contexte: [cie ? nomCie(cie) : 'Toutes les concessions', 'Tableau'], filtres: [q ? '« ' + q + ' »' : ''], effacer: function () { self.inputQ.value = ''; self.rendre(); } });
    AMX.vider(this.elTuiles);
    var tuile = function (t, v, sous, ton) { return h('div.kpi.neutre' + (ton ? '.' + ton : ''), [h('div.libelle', { text: t }), h('div.valeur', { text: v }), sous ? h('div.sous', { text: sous }) : null]); };
    var ouv = colDe('afaire').concat(colDe('encours')), rouges = ouv.filter(function (x) { var c = chrono(x, R); return c && c.ton === 'rouge'; }).length;
    var plusVieille = ouv.reduce(function (m, x) { return Math.max(m, depuis(x.creeLe)); }, 0);
    var aujour = new Date().toDateString(), faitesJ = base.filter(function (x) { return x.etat === 'faite' && new Date(x.faiteLe).toDateString() === aujour; });
    var medJ = mediane(faitesJ.filter(function (x) { return x.minutesReponse !== null && x.minutesReponse !== undefined; }).map(function (x) { return x.minutesReponse; }));
    this.elTuiles.appendChild(tuile('Ouvertes', String(ouv.length), ouv.length ? 'la plus vieille : ' + duree(plusVieille) : 'rien en attente', ouv.length ? 'attention' : 'ok'));
    this.elTuiles.appendChild(tuile('En retard', String(rouges), 'plus de ' + R.delai + ' minutes', rouges ? 'alerte' : ''));
    this.elTuiles.appendChild(tuile('Faites aujourd\'hui', String(faitesJ.length), medJ === null ? '' : 'délai médian ' + duree(medJ), faitesJ.length ? 'ok' : ''));
    if (avecDirection) this.elTuiles.appendChild(tuile('Chez la direction', String(colDe('approbation').length + colDe('aconfirmer').length), colDe('approbation').length + ' à approuver · ' + colDe('aconfirmer').length + ' à confirmer', colDe('approbation').length + colDe('aconfirmer').length ? 'attention' : ''));
    this.elTuiles.appendChild(tuile('À présenter', String(colDe('faite').filter(function (x) { return !x.issue; }).length), 'valeur donnée, sans résultat', ''));
    AMX.vider(this.elListe);
    var grille = h('div.de-kanban' + (cols.length > 4 ? '.large' : ''));
    cols.forEach(function (c, i) {
      grille.appendChild(h('div.de-col.' + c[0], [h('div.de-col-tete', [h('b', { text: c[1] }), h('span.compteur', { text: String(parCol[i].length) })]),
        h('div.de-col-corps', parCol[i].length ? parCol[i].map(function (x) { return self.carteCompacte(x, d); }) : [h('p.mini', { text: '—' })])]));
    });
    this.elListe.appendChild(grille);
  };
  Vue.prototype.carteCompacte = function (x, d) {
    var self = this, R = reglages(d), c = chrono(x, R), ph = phase(x);
    var bas = c ? h('span.de-chrono.' + c.ton, { text: '⏱ ' + duree(c.min) + (x.etat === 'afaire' && c.min >= R.prise ? ' · pas prise' : '') }) :
      (x.etat === 'faite' ? h('b.de-mini-valeur', { text: (x.montantCache ? 'prête · voir la direction' : (x.valeur ? argent(x.valeur) : 'valeur')) + (x.issue ? ' · ' + ISSUES[x.issue] : (x.expiree ? ' · échue' : '')) }) :
        (x.etat === 'approbation' ? h('span.mini', { text: 'depuis ' + duree(depuis(x.creeLe)) }) : (x.etat === 'aconfirmer' ? h('b.de-mini-valeur.attente', { text: (x.valeurEvaluateur ? argent(x.valeurEvaluateur) + ' · ' : '') + 'à confirmer' }) : null)));
    return h('button.de-compact.' + ph + (c ? '.t-' + c.ton : '') + (tractionATraiter(x) ? '.trx-rouge' : ''), { type: 'button', 'data-id': x.id, onclick: function () { self.ouvrirDetail(x.id); } }, [
      h('b', { text: x.vehicule || x.vin }),
      nivCourt(x.vin) ? h('span.de-niv', { text: nivCourt(x.vin), title: 'NIV ' + x.vin }) : null,
      h('span.mini', { text: [x.client, x.km ? AMX.fmtNombre(Number(x.km)) + ' km' : ''].filter(Boolean).join(' · ') }),
      h('span.mini', { text: (x.demandeParNom || '—') + ' → ' + texteEvaluateurs(x) }),
      x.source === 'traction' ? (tractionATraiter(x) ? h('span.badge.rouge.sans-point', { text: 'Traction · valeur à donner' }) : h('span.badge.bleu.sans-point', { text: 'Traction' })) : null,
      x.source === 'lien' ? h('span.badge.bleu.sans-point', { text: 'Lien client' }) : null,   /* 5 déc. (SDABBC72AF5) */
      x.infoDemandee ? h('span.badge.ambre.sans-point', { text: 'Question en attente' }) : null,
      bas
    ]);
  };
  Vue.prototype.ouvrirDetail = function (id) { var x = AMX.evalDemandes.une(id); if (x) ficheDemande(x, { portail: this.portail }); };

  /* --- Statistiques --- */
  Vue.prototype.rendreStats = function (d, base, cie, q) {
    var self = this, R = reglages(d);
    AMX.vider(this.elEtats); this.elEtats.style.display = '';
    [['7', '7 jours'], ['30', '30 jours']].forEach(function (p) {
      self.elEtats.appendChild(h('button.inv2-pastille' + (self.periode === p[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': String(self.periode === p[0]), onclick: function () { self.periode = p[0]; AMX.memo.ecrire('evalDemandes_periode', p[0]); self.rendre(); } }, [p[1]]));
    });
    var limite = Date.now() - Number(this.periode) * 86400000;
    var liste = base.filter(function (x) { return x.etat !== 'annulee' && new Date(x.creeLe).getTime() > limite; });
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: ['demande', 'demandes'], contexte: [cie ? nomCie(cie) : 'Toutes les concessions', this.periode + ' derniers jours'], filtres: [q ? '« ' + q + ' »' : ''], effacer: function () { self.inputQ.value = ''; self.rendre(); } });
    var faites = liste.filter(function (x) { return x.etat === 'faite'; });
    var rep = faites.filter(function (x) { return x.minutesReponse !== null && x.minutesReponse !== undefined; });
    var prises = liste.filter(function (x) { return x.minutesPrise !== null && x.minutesPrise !== undefined; });
    var ach = faites.filter(function (x) { return x.issue === 'achetee'; }).length, per = faites.filter(function (x) { return x.issue === 'perdue'; }).length;
    AMX.vider(this.elTuiles);
    var tuile = function (t, v, sous, ton) { return h('div.kpi.neutre' + (ton ? '.' + ton : ''), [h('div.libelle', { text: t }), h('div.valeur', { text: v }), sous ? h('div.sous', { text: sous }) : null]); };
    var medP = mediane(prises.map(function (x) { return x.minutesPrise; })), medR = mediane(rep.map(function (x) { return x.minutesReponse; }));
    var sous = rep.filter(function (x) { return x.minutesReponse <= R.delai; }).length;
    this.elTuiles.appendChild(tuile('Demandes', String(liste.length), pluriel(faites.length, 'valeur') + ' données', ''));
    this.elTuiles.appendChild(tuile('Prise', medP === null ? '—' : duree(medP), 'médiane · visée ' + R.prise + ' min', medP !== null && medP <= R.prise ? 'ok' : (medP !== null ? 'attention' : '')));
    this.elTuiles.appendChild(tuile('Valeur donnée', medR === null ? '—' : duree(medR), 'médiane · ' + pct(sous, rep.length) + ' sous ' + R.delai + ' min', medR !== null && medR <= R.delai ? 'ok' : (medR !== null ? 'attention' : '')));
    this.elTuiles.appendChild(tuile('Taux d\'achat', faites.length ? pct(ach, faites.length) : '—', pluriel(ach, 'achetée') + ' · ' + pluriel(per, 'perdue'), ''));
    this.elTuiles.appendChild(tuile('Sans résultat', String(faites.filter(function (x) { return !x.issue; }).length), 'à indiquer par les représentants', ''));
    AMX.vider(this.elListe);
    var groupe = function (cle) {
      var g = {};
      liste.forEach(function (x) { var k = x[cle] || '—'; (g[k] = g[k] || []).push(x); });
      return Object.keys(g).map(function (k) { return { nom: k, l: g[k] }; }).sort(function (a, b) { return b.l.length - a.l.length; });
    };
    var ligneStats = function (gr, evaluateur) {
      var f = gr.l.filter(function (x) { return x.etat === 'faite'; }), r = f.filter(function (x) { return x.minutesReponse !== null && x.minutesReponse !== undefined; });
      var p = gr.l.filter(function (x) { return x.minutesPrise !== null && x.minutesPrise !== undefined; });
      var a = f.filter(function (x) { return x.issue === 'achetee'; }).length, pe = f.filter(function (x) { return x.issue === 'perdue'; }).length;
      var mp = mediane(p.map(function (x) { return x.minutesPrise; })), mr = mediane(r.map(function (x) { return x.minutesReponse; }));
      return h('tr', [h('td', { text: gr.nom }), h('td.num', { text: String(gr.l.length) }), h('td.num', { text: String(f.length) }),
        evaluateur ? h('td.num', { text: mp === null ? '—' : duree(mp) }) : h('td.num', { text: String(f.filter(function (x) { return x.issue === 'presentee'; }).length) }),
        evaluateur ? h('td.num', { text: mr === null ? '—' : duree(mr) }) : h('td.num', { text: String(f.filter(function (x) { return !x.issue; }).length) }),
        evaluateur ? h('td.num', { text: pct(r.filter(function (x) { return x.minutesReponse <= R.delai; }).length, r.length) }) : h('td.num', { text: String(pe) }),
        h('td.num', { text: String(a) }), h('td.num', [h('b', { text: f.length ? pct(a, f.length) : '—' })])]);
    };
    var table = function (titre, cle, evaluateur) {
      var tetes = evaluateur ? ['Évaluateur', 'Reçues', 'Faites', 'Prise', 'Valeur', 'Sous ' + R.delai + ' min', 'Achetées', 'Taux d\'achat'] : ['Représentant', 'Demandes', 'Valeurs', 'Présentées', 'Sans résultat', 'Perdues', 'Achetées', 'Taux d\'achat'];
      return h('div.carte', [h('div.carte-entete', [h('h3', { text: titre })]), h('div.carte-corps', { style: { overflowX: 'auto' } }, [h('table.tableau.de-stats', [h('thead', [h('tr', tetes.map(function (t, i) { return h(i ? 'th.num' : 'th', { text: t }); }))]), h('tbody', groupe(cle).map(function (gr) { return ligneStats(gr, evaluateur); }))])])]);
    };
    if (!liste.length) { this.elListe.appendChild(h('div.carte', [h('div.carte-corps', [h('p.doux', 'Aucune demande dans cette période.')])])); return; }
    this.elListe.appendChild(table('Par évaluateur', 'evaluateurNom', true));
    this.elListe.appendChild(table('Par représentant', 'demandeParNom', false));
    var raisons = {}; faites.forEach(function (x) { if (x.issue === 'perdue') { var r = String(x.issueRaison || 'Sans raison').split(' — ')[0]; raisons[r] = (raisons[r] || 0) + 1; } });
    var cles = Object.keys(raisons).sort(function (a, b) { return raisons[b] - raisons[a]; });
    this.elListe.appendChild(h('div.carte', [h('div.carte-entete', [h('h3', 'Pourquoi les clients n\'ont pas conclu')]), h('div.carte-corps', cles.length ? cles.map(function (r) {
      return h('div.de-raison', [h('span', { text: r }), h('i', [h('b', { style: { width: Math.round(100 * raisons[r] / per) + '%' } })]), h('b', { text: String(raisons[r]) })]);
    }) : [h('p.mini', 'Aucune demande perdue dans cette période.')])]));
    this.elListe.appendChild(h('p.mini', { text: 'Taux d\'achat = achetées ÷ valeurs données. Une demande est achetée quand le représentant l\'indique, ou quand le suivi de l\'évaluation dit « Repris ». Les demandes annulées ne comptent pas.' }));
  };

  AMX.evalDemandes = {
    charger: charger, enCache: function () { return cache.rep; }, demander: demander, poser: poser,
    /* 24 déc. (v709) : le geste et l'ouverture d'une demande, pour le bloc « À vous » de « Toutes les évaluations » */
    gesteDe: function (x) { injecterCss(); return monAction(x, cache.rep, false); }, etapeDe: function (x) { return libellePhase(x, false); },
    ouvrir: function (x) { injecterCss(); var f = ouvrirComplete(x, false); if (f) f(); else ficheDemande(x, {}); },
    aFairePourMoi: aFairePourMoi, aVous: aVous, pretesPourMoi: pretesPourMoi, questionsPourMoi: questionsPourMoi, aApprouver: aApprouver, aConfirmer: aConfirmer,
    tractionsATraiter: tractionsATraiter, tractionATraiter: tractionATraiter,
    /* 2 nov. : la page d'évaluation propose « Confirmer le montant » au directeur, juste après l'enregistrement. */
    confirmer: function (id) { var x = AMX.evalDemandes.une(id); if (x) { injecterCss(); confirmerMontant(x); } },
    modifierMontant: function (id) { var x = AMX.evalDemandes.une(id); if (x) { injecterCss(); modifierMontant(x); } },
    approuver: function (id) { var x = AMX.evalDemandes.une(id); if (x) { injecterCss(); approuver(x, cache.rep); } },
    /* 21 déc. (S662580C2FC) : Actions › Changer de représentant, depuis l'évaluation ; faux si ce compte ne peut pas changer cette demande */
    changerRepresentant: function (id, apres) { var x = AMX.evalDemandes.une(id); if (!x || !droits(x, cache.rep, false).representant) return false; injecterCss(); changerRep(x, apres); return true; },
    refuser: function (id) { var x = AMX.evalDemandes.une(id); if (x) { injecterCss(); refuser(x); } },
    renvoyer: function (id) { var x = AMX.evalDemandes.une(id); if (x) { injecterCss(); renvoyer(x); } },
    /* 7 nov. : la fiche simple d'une demande (photos, valeur, état, client) */
    fiche: function (id) { var x = AMX.evalDemandes.une(id); if (x) ficheDemande(x); return !!x; },
    /* 19 nov. : la feuille d'évaluation à imprimer (page d'évaluation, menu de la demande) */
    feuille: function (id) { var x = AMX.evalDemandes.une(id); if (!x || !AMX.feuilleEvaluation) return false; AMX.feuilleEvaluation.ouvrir(x, { portail: !!(AMX.representantEval && AMX.representantEval()) }); return true; },
    feuillePossible: function (id) { var x = AMX.evalDemandes.une(id); return !!(x && AMX.feuilleEvaluation && AMX.feuilleEvaluation.possible(x)); },
    /* 21 nov. : la feuille de travail, avant l'évaluation */
    feuilleTravail: function (id) { var x = AMX.evalDemandes.une(id); if (!x || !AMX.feuilleEvaluation || !AMX.feuilleEvaluation.ouvrirTravail) return false; AMX.feuilleEvaluation.ouvrirTravail(x, {}); return true; },
    feuilleTravailPossible: function (id) { var x = AMX.evalDemandes.une(id); return !!(x && AMX.feuilleEvaluation && AMX.feuilleEvaluation.travailPossible && AMX.feuilleEvaluation.travailPossible(x)); },
    une: function (id) { var d = cache.rep; return d ? d.demandes.filter(function (x) { return x.id === id; })[0] || null : null; },
    prendre: function (id) { return action(id, 'prendre'); },
    transferer: function (id) { var x = AMX.evalDemandes.une(id); if (x) { injecterCss(); transferer(x, cache.rep); } },
    faite: function (id) { return action(id, 'faite'); },
    message: message, ouvrirFil: ouvrirFil, reglages: reglages, phase: phase,
    vider: function () { cache = { rep: null, quand: 0, promesse: null }; copieLue = false; PRE_FAITS = {}; }
  };

  function injecterCss() {
    if (document.getElementById('css-demandes-eval')) return;
    var s = document.createElement('style'); s.id = 'css-demandes-eval';
    s.textContent = [
      '.de-page .mini, .de-demande .mini { font-size: 12px; color: var(--encre-3); } .de-page .mini.rouge { color: var(--rouge); font-weight: 600; }',
      /* 12 nov. : un seul écran, une ligne par demande */
      '.de-titre { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }',
      '.de-dispo { display: inline-flex; align-items: center; border: 1px solid var(--ligne); background: var(--carte); border-radius: 999px; padding: 3px 10px; font: inherit; font-size: 13px; color: var(--encre-2); cursor: pointer; }',
      '.de-nouvelle { min-height: 44px; font-size: 15px; padding: 0 18px; }',
      '.de-sans { min-height: 44px; font-size: 15px; padding: 0 16px; }', '.de-sans[hidden] { display: none !important; }',
      '.de-filtres { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .de-filtres .recherche { flex: 1 1 280px; } .de-vues { flex: 0 0 auto; }',
      '.de-carte-d .evl-carte-corps { cursor: pointer; } .de-carte-d.a-moi { border-color: var(--vert); box-shadow: 0 0 0 2px #CDEBD8; } .de-carte-d.retard { border-color: #F3B4B4; }',
      '.de-carte-avance { margin-top: 8px; } .de-act-geste { background: var(--vert) !important; color: #fff !important; } .de-act-geste:hover { filter: brightness(.95); }',
      '.de-chrono-tag { left: auto; right: 10px; } .de-chrono-tag.ambre { background: var(--ambre); } .de-chrono-tag.rouge { background: var(--rouge); } .de-chrono-tag.vert { background: var(--vert); }',
      '.de-cartes { margin-bottom: 18px; } .de-groupes { margin-top: 4px; }',
      '.de-groupes button { display: inline-flex; align-items: center; gap: 6px; } .de-groupes .n { font-weight: 700; opacity: .7; }',
      '.de-liste { gap: 8px; } .de-groupe { display: flex; gap: 8px; align-items: center; margin: 14px 0 2px; font-size: 13px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--encre-2); }',
      '.de-groupe b { background: var(--rouge); color: #fff; border-radius: 9px; padding: 0 8px; font-size: 12px; } .de-groupe.doux b { background: var(--gris-bg, #EEF1F4); color: var(--encre-2); }',
      '.de-l { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; grid-template-areas: "haut valeur btn" "bas valeur btn"; gap: 6px 16px; align-items: center; padding: 12px 14px;',
      '  border: 1px solid var(--ligne, #E3E7EB); border-left: 6px solid #9AA5AE; border-radius: 12px; background: var(--carte, #fff); cursor: pointer; }',
      '.de-l:hover { border-color: var(--encre-4); } .de-l:focus-visible { outline: 3px solid var(--vert); outline-offset: 2px; }',
      '.de-l.approbation { border-left-color: var(--violet, #6D4FC7); } .de-l.afaire { border-left-color: #D64545; } .de-l.encours { border-left-color: #C98A1A; } .de-l.aconfirmer { border-left-color: var(--bleu, #1A64BF); }',
      '.de-l.faite, .de-l.achetee { border-left-color: #1E8E4A; }',
      '.de-l.a-moi.approbation { background: var(--violet-bg, #F1EDFC); } .de-l.a-moi.afaire { background: #FDECEC; } .de-l.a-moi.encours { background: #FFF4DE; } .de-l.a-moi.aconfirmer { background: #E8F0FB; } .de-l.a-moi.faite { background: #E8F6EC; }',
      '.de-l.retard { box-shadow: 0 0 0 2px #D64545 inset; } .de-l.trx-rouge { background: #FDECEC; border-left-color: #B42318; }',
      '.de-l-haut { grid-area: haut; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; min-width: 0; }',
      '.de-l-titre { font-size: 16px; color: var(--encre); } .de-l-badges { display: inline-flex; gap: 6px; flex-wrap: wrap; }',
      '.de-l-quand { font-size: 13px; color: var(--encre-3); }',
      '.de-l-bas { grid-area: bas; display: flex; gap: 16px; align-items: center; flex-wrap: wrap; min-width: 0; }',
      '.de-l-btns { grid-area: btn; display: grid; gap: 4px; justify-items: end; } .de-l-resume { font-size: 13px; }',
      '.de-l-sous { font-size: 14px; color: var(--encre-2); } .de-l-bas .amx-avancement { width: 150px; flex: none; }',
      '.de-l-valeur { grid-area: valeur; text-align: right; display: grid; } .de-l-valeur b { font-size: 20px; color: #1E6B3A; font-variant-numeric: tabular-nums; } .de-l-valeur span { font-size: 13px; color: var(--encre-3); }',
      '.de-l-valeur.attente b { color: var(--bleu, #1A64BF); } .de-l-valeur .rouge { color: var(--rouge); font-weight: 600; }',
      '.de-l-btn { min-height: 40px; }',
      '.de-vide { color: var(--encre-3); padding: 18px 2px; font-size: 15px; } .de-vide-grand { text-align: center; padding: 40px 0; } .de-vide-grand p { font-size: 18px; color: var(--encre-2); margin: 0 0 14px; }',
      '.de-plus-btn { margin: 10px auto 0; display: block; }',
      '@media (max-width: 640px) { .de-l { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "haut haut" "bas bas" "valeur btn"; } .de-l-valeur { text-align: left; } .de-l-bas .amx-avancement { width: 100%; } }',
      /* le formulaire court */
      '.de-court input.saisie, .de-court select { min-height: 42px; font-size: 16px; } .de-court .champ > span { font-size: 13px; font-weight: 600; color: var(--encre-2); }',
      '.de-photos-ligne { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; } .de-photos-btn { min-height: 48px; font-size: 15px; }',
      '.de-photos-pretes { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; } .de-photos-pretes:empty { display: none; } .de-photo-pret { position: relative; }',
      '.de-photo-pret img, .de-photo-pret video { width: 84px; height: 63px; background: #000; object-fit: cover; border-radius: 8px; display: block; } .de-photo-pret button { position: absolute; top: -6px; right: -6px; width: 24px; height: 24px; border-radius: 50%; border: none; background: #141A1F; color: #fff; font-size: 15px; line-height: 1; cursor: pointer; }',
      '.de-plus { border: 1px solid var(--ligne, #E3E7EB); border-radius: 10px; padding: 8px 12px; margin-top: 8px; } .de-plus > summary { cursor: pointer; font-weight: 600; color: var(--encre-2); padding: 2px 0; }',
      '.de-plus[open] > summary { margin-bottom: 8px; } .de-cie-ligne { margin: 0 0 12px; font-weight: 700; display: flex; gap: 10px; align-items: baseline; }',
      'button.lien { background: none; border: 0; padding: 0; color: var(--vert-fonce, #0E5E31); text-decoration: underline; cursor: pointer; font: inherit; font-weight: 500; }',
      '.fe-fiche .amx-avancement { margin: 2px 0 4px; } .fe-fiche .de-resultat { padding: 10px 12px; border-radius: 10px; background: var(--fond); }',
      '.de-page { background: var(--fond); } .de-page:fullscreen { padding: 18px 22px; overflow: auto; }',
      /* 7 nov. : fiche simple (façon Torque) */
      '.fe-fiche { display: grid; gap: 12px; } .fe-entete { display: flex; justify-content: space-between; gap: 10px; align-items: flex-start; }',
      '.fe-titre { font-size: 18px; font-weight: 700; color: var(--encre); } .fe-sous { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; font-size: 13px; color: var(--encre-3); margin-top: 2px; }',
      '.fe-sous .mono { font-family: var(--police-mono, ui-monospace, Menlo, monospace); letter-spacing: .04em; }',
      '.fe-photos { display: grid; gap: 6px; } .fe-grande-lien { display: block; cursor: zoom-in; } .fe-grande { width: 100%; max-height: 340px; object-fit: cover; border-radius: 10px; background: var(--fond); display: block; }',
      '.fe-bande { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; } .fe-vignette { flex: none; padding: 0; border: 2px solid transparent; border-radius: 8px; background: none; cursor: pointer; }',
      '.fe-vignette.actif { border-color: var(--vert); } .fe-vignette img { width: 72px; height: 54px; object-fit: cover; border-radius: 6px; display: block; }',
      '.fe-sans-photo { padding: 18px; text-align: center; border: 1px dashed var(--ligne); border-radius: 10px; color: var(--encre-3); font-size: 13px; }',
      '.fe-valeur { display: grid; gap: 8px; } .fe-montant { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; padding: 12px 14px; border-radius: 10px; background: var(--vert-clair, #E8F5EE); }',
      '.fe-montant span { font-size: 13px; color: var(--vert-fonce, #0E5E31); font-weight: 600; } .fe-montant b { font-size: 26px; color: var(--vert-fonce, #0E5E31); } .fe-montant small { font-size: 12px; color: var(--encre-3); }',
      '.fe-montant.sans { background: var(--fond); } .fe-montant.sans span { color: var(--encre-3); }',
      '.fe-feuille { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 8px; } .fe-feuille-btn svg { width: 15px; height: 15px; }',
      '.fe-montant.cliquable { cursor: pointer; } .fe-montant.cliquable:hover, .fe-montant.cliquable:focus-visible { box-shadow: 0 0 0 2px var(--vert, #008840) inset; } .fe-modifier { margin-left: auto; font-size: 13px; font-weight: 700; color: var(--vert-fonce, #0E5E31); text-decoration: underline; }',
      '.fe-reperes, .fe-champs, .fe-qui { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px 14px; }',
      '.fe-champ { display: grid; gap: 1px; } .fe-champ span { font-size: 12px; color: var(--encre-3); } .fe-champ b { font-size: 14px; font-weight: 600; color: var(--encre); }',
      '.fe-champ.rouge b { color: var(--rouge); } .fe-qui { padding-top: 8px; border-top: 1px solid var(--ligne); }',
      '.fe-h { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); margin: 4px 0 -4px; font-weight: 700; }',
      '.fe-ligne { display: flex; gap: 10px; align-items: baseline; font-size: 14px; margin-top: 6px; } .fe-l { flex: none; width: 92px; font-size: 12px; color: var(--encre-3); }',
      '.fe-puces { display: flex; flex-wrap: wrap; gap: 4px; } .fe-note { margin: 0; font-size: 14px; }',
      '.fe-historique { margin-top: 14px; border-top: 1px solid var(--trait); padding-top: 10px; } .fe-historique summary { cursor: pointer; font-weight: 600; font-size: 15px; } .fe-historique ul { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 8px; } .fe-historique li { font-size: 14px; } .fe-historique .mini { display: block; }',
      '@media (max-width: 560px) { .fe-grande { max-height: 220px; } .fe-montant b { font-size: 22px; } .fe-l { width: 76px; } .fe-reperes, .fe-champs, .fe-qui { grid-template-columns: 1fr 1fr; } }',
      '.de-equipe { display: grid; gap: 8px; margin: 0 0 10px; } .de-equipe:empty { display: none; }',
      '.de-ma-dispo, .de-bande { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }',
      '.de-ma-dispo .segment button { display: inline-flex; align-items: center; gap: 6px; }',
      '.de-point { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: middle; background: var(--gris, #9AA5AE); flex: none; }',
      '.de-point.vert { background: #1E8E4A; } .de-point.ambre { background: #C98A1A; } .de-point.gris { background: #9AA5AE; }',
      '.de-puce-eval { display: inline-flex; align-items: center; border: 1px solid var(--ligne, #E3E7EB); background: var(--carte, #fff); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 13px; color: var(--encre); cursor: pointer; }',
      '.de-puce-eval:disabled { cursor: default; opacity: 1; } .de-puce-eval.attenue, .de-eval.attenue { opacity: .6; }',
      '.de-filtres { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin: 0 0 8px; } .de-filtres .recherche { flex: 1 1 220px; max-width: 380px; }',
      '.de-vues .compteur { margin-left: 6px; background: var(--rouge); color: #fff; border-radius: 9px; padding: 0 6px; font-size: 12px; }',
      '.de-etats { margin: 0 0 8px; }',
      '.de-tuiles .kpi.ok .valeur { color: var(--vert-fonce, #1E6B3A); }',
      '.de-liste { display: grid; gap: 10px; }',
      '.de-carte { border-radius: 12px; padding: 12px 14px; border: 1px solid var(--ligne, #E3E7EB); border-left-width: 6px; background: var(--carte, #fff); }',
      '.de-carte.afaire { background: #FDECEC; border-left-color: #D64545; } .de-carte.encours { background: #FFF4DE; border-left-color: #C98A1A; }',
      '.de-carte.faite { background: #E8F6EC; border-left-color: #1E8E4A; } .de-carte.achetee { background: #E3F2E8; border-left-color: #145C33; }',
      '.de-carte.perdue, .de-carte.echue, .de-carte.annulee, .de-carte.refusee { background: var(--fond-2, #F3F5F7); border-left-color: #9AA5AE; } .de-carte.annulee { opacity: .8; }',
      '.de-carte.approbation { background: var(--violet-bg, #F1EDFC); border-left-color: var(--violet, #6D4FC7); } .de-carte.aconfirmer { background: #E8F0FB; border-left-color: var(--bleu, #1A64BF); }',
      '.de-refus { margin-top: 4px; font-size: 13px; color: #7A2E2E; } .de-refus.renvoi { color: #955F10; } .de-note.direction { margin-top: 8px; background: #E8F0FB; }',
      '.de-valeur.attente b, .de-mini-valeur.attente { color: var(--bleu, #1A64BF); } .de-valeur b.attente { font-size: 18px; }',
      '.de-etapes.circuit { grid-template-columns: repeat(6, 1fr); } .de-circuit { margin: 0; padding: 8px 10px; border-radius: 8px; background: var(--violet-bg, #F1EDFC); color: var(--encre-2); }',
      '.de-kanban.large { grid-template-columns: repeat(6, minmax(190px, 1fr)); } .de-col.approbation .de-col-tete b { color: var(--violet, #6D4FC7); } .de-col.aconfirmer .de-col-tete b { color: var(--bleu, #1A64BF); }',
      '.de-compact.approbation { border-left-color: var(--violet, #6D4FC7); } .de-compact.aconfirmer { border-left-color: var(--bleu, #1A64BF); } .de-compact.refusee { border-left-color: #9AA5AE; }',
      '.de-carte.t-rouge { box-shadow: 0 0 0 2px #D64545 inset; } .de-cible { outline: 3px solid var(--vert); outline-offset: 2px; }',
      /* 10 nov. : demande de Traction pas encore évaluée — rouge, quelle que soit l'étape */
      '.de-carte.trx-rouge, .de-compact.trx-rouge { background: #FDECEC; border-left-color: #B42318; box-shadow: 0 0 0 2px #D64545 inset; }',
      '.de-tete { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; } .de-tete .de-quand, .de-tete .de-chrono { margin-left: auto; }',
      '.de-chrono { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; } .de-chrono.vert { color: #1E6B3A; } .de-chrono.ambre { color: #955F10; } .de-chrono.rouge { color: #B42318; }',
      '.de-progres { height: 4px; border-radius: 3px; background: rgba(0,0,0,.07); margin: 8px 0 2px; overflow: hidden; } .de-progres i { display: block; height: 100%; border-radius: 3px; }',
      '.de-progres i.vert { background: #1E8E4A; } .de-progres i.ambre { background: #C98A1A; } .de-progres i.rouge { background: #D64545; }',
      '.de-etapes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 8px 0 4px; }',
      '.de-etape { display: grid; grid-template-columns: 14px 1fr; column-gap: 6px; align-items: center; font-size: 12px; color: var(--encre-4); }',
      '.de-etape i { width: 10px; height: 10px; border-radius: 50%; border: 2px solid #B8C0C7; grid-row: span 2; } .de-etape b { font-weight: 600; } .de-etape span { grid-column: 2; font-size: 12px; }',
      '.de-etape.fait { color: var(--encre); } .de-etape.fait i { background: #1E8E4A; border-color: #1E8E4A; }',
      '.de-corps { display: flex; gap: 14px; align-items: flex-start; justify-content: space-between; margin-top: 6px; flex-wrap: wrap; }',
      '.de-note { margin-top: 4px; padding: 6px 8px; background: rgba(255,255,255,.65); border-radius: 8px; font-size: 13px; }',
      '.de-valeur { display: grid; text-align: right; } .de-valeur b { font-size: 24px; color: #1E6B3A; font-variant-numeric: tabular-nums; }',
      '.de-info { margin: 8px 0 0; padding: 8px 10px; border-radius: 8px; background: #FFF1CF; border: 1px solid #F1C66B; font-size: 13px; }',
      '.de-resultat { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-top: 8px; }',
      '.de-resultat .btn.actif.achetee { background: #1E8E4A; border-color: #1E8E4A; color: #fff; } .de-resultat .btn.actif.perdue { background: #6B7280; border-color: #6B7280; color: #fff; } .de-resultat .btn.actif.presentee { background: var(--bleu, #1A64BF); border-color: var(--bleu, #1A64BF); color: #fff; }',
      '.de-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; align-items: center; } .de-actions .btn.actif { box-shadow: inset 0 -2px 0 var(--vert); }',
      '.de-fil { margin-top: 10px; padding: 10px; border-radius: 10px; background: rgba(255,255,255,.75); display: grid; gap: 8px; }',
      '.de-msg { padding: 6px 10px; border-radius: 10px; background: #F3F5F7; font-size: 13px; max-width: 85%; } .de-msg.representant { justify-self: end; background: #E6F0FB; } .de-msg.info { background: #FFF1CF; }',
      '.de-msg-tete { display: flex; gap: 8px; align-items: center; margin-bottom: 2px; } .de-fil-pied { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }',
      '.de-kanban { display: grid; grid-template-columns: repeat(4, minmax(200px, 1fr)); gap: 12px; align-items: start; overflow-x: auto; }',
      '.de-col { background: var(--fond-2, #F3F5F7); border-radius: 12px; padding: 10px; min-height: 120px; } .de-col-tete { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }',
      '.de-col-tete .compteur { background: var(--carte, #fff); border-radius: 9px; padding: 1px 8px; font-size: 12px; font-weight: 700; }',
      '.de-col.afaire .de-col-tete b { color: #B42318; } .de-col.encours .de-col-tete b { color: #955F10; } .de-col.faite .de-col-tete b, .de-col.conclues .de-col-tete b { color: #1E6B3A; }',
      '.de-col-corps { display: grid; gap: 8px; }',
      '.de-compact { display: grid; gap: 3px; text-align: left; width: 100%; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--ligne, #E3E7EB); border-left-width: 5px; background: var(--carte, #fff); font: inherit; cursor: pointer; }',
      '.de-compact.afaire { border-left-color: #D64545; } .de-compact.encours { border-left-color: #C98A1A; } .de-compact.faite, .de-compact.achetee { border-left-color: #1E8E4A; } .de-compact.perdue, .de-compact.echue { border-left-color: #9AA5AE; }',
      '.de-compact.t-rouge { box-shadow: 0 0 0 2px #D64545 inset; } .de-compact .de-chrono, .de-mini-valeur { font-size: 13px; } .de-mini-valeur { color: #1E6B3A; }',
      '.de-page:fullscreen .de-kanban { grid-template-columns: repeat(4, 1fr); } .de-page:fullscreen .de-kanban.large { grid-template-columns: repeat(6, 1fr); } .de-page:fullscreen .de-compact b { font-size: 16px; } .de-page:fullscreen .de-compact .mini { font-size: 14px; }',
      '.de-stats td, .de-stats th { white-space: nowrap; }',
      '.de-raison { display: grid; grid-template-columns: minmax(160px, 1fr) 2fr 40px; gap: 10px; align-items: center; padding: 4px 0; font-size: 13px; } .de-raison i { height: 8px; background: var(--fond-2, #F3F5F7); border-radius: 4px; overflow: hidden; } .de-raison i b { display: block; height: 100%; background: #9AA5AE; }',
      '.de-grille { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; } .de-grille .champ { display: grid; gap: 4px; } .de-grille .champ > span { font-size: 12px; color: var(--encre-3); } .de-grille .large { grid-column: 1 / -1; }',
      '.de-niv { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 14px; font-weight: 700; letter-spacing: .04em; color: var(--encre, #141A1F); background: #EEF2F7; border-radius: 6px; padding: 1px 6px; white-space: nowrap; }',
      '.de-veh { min-height: 16px; } .de-avis-eval { color: #955F10; margin-top: 4px; min-height: 0; }',
      '.de-prise { color: #955F10; font-weight: 600; } .de-page .mini.de-hausse, .mini.de-hausse { color: #955F10; font-weight: 600; }',
      '.de-grille.trois { grid-template-columns: repeat(3, minmax(0, 1fr)); } .de-detail-form { display: grid; gap: 10px; }',
      '.de-detail-bloc { border: 1px solid var(--ligne, #E3E7EB); border-radius: 10px; padding: 8px 12px 12px; } .de-detail-bloc > summary { cursor: pointer; font-weight: 700; padding: 4px 0 8px; }',
      '.de-chips { margin-top: 8px; } .de-chips-l { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.de-chip { border: 1px solid var(--ligne, #E3E7EB); background: var(--carte, #fff); color: var(--encre-2); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 12.5px; cursor: pointer; }',
      '.de-chips.rouge .de-chip.actif { background: #FDECEC; border-color: #D64545; color: #B83232; font-weight: 600; } .de-chips.bleu .de-chip.actif { background: #E8F0FB; border-color: #1A64BF; color: #1A64BF; font-weight: 600; } .de-chips.vert .de-chip.actif { background: var(--vert-clair, #E6F3EC); border-color: var(--vert, #008840); color: var(--vert-fonce, #006B33); font-weight: 600; }',
      '.de-detail { margin-top: 2px; } @media (max-width: 640px) { .de-grille.trois { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
      '.de-evaluateurs, .de-raisons { display: flex; flex-wrap: wrap; gap: 8px; }',
      '.de-eval { display: grid; text-align: left; gap: 2px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--ligne, #E3E7EB); background: var(--carte, #fff); cursor: pointer; min-width: 150px; font: inherit; }',
      '.de-eval b { display: flex; align-items: center; } .de-eval span { font-size: 12px; color: var(--encre-3); } .de-eval.choisi { border-color: var(--vert); box-shadow: 0 0 0 2px var(--vert) inset; background: var(--vert-clair, #E8F6EC); }',
      '.eval-demande { padding: 10px 14px; border-radius: 10px; margin: 0 0 12px; border-left: 5px solid #D64545; background: #FDECEC; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }',
      '.eval-demande.encours { border-left-color: #C98A1A; background: #FFF4DE; } .eval-demande.faite { border-left-color: #1E8E4A; background: #E8F6EC; }',
      '.eval-demande.approbation { border-left-color: var(--violet, #6D4FC7); background: var(--violet-bg, #F1EDFC); } .eval-demande.aconfirmer { border-left-color: var(--bleu, #1A64BF); background: #E8F0FB; } .eval-demande.refusee, .eval-demande.annulee { border-left-color: #9AA5AE; background: var(--fond-2, #F3F5F7); }',
      '.eval-demande .eval-demande-boutons { display: flex; gap: 8px; flex-wrap: wrap; margin-left: auto; }',
      '.eval-demande-txt { font-weight: 600; color: var(--encre); } .eval-demande-note { font-style: italic; color: var(--encre-2); } .eval-demande .eval-demande-boutons { align-items: center; }',
      '@media (max-width: 900px) { .de-kanban { grid-template-columns: repeat(4, 240px); } .de-kanban.large { grid-template-columns: repeat(6, 230px); } .de-etapes.circuit { grid-template-columns: repeat(3, 1fr); } }',
      '@media (max-width: 640px) { .de-grille { grid-template-columns: 1fr; } .de-corps { display: block; } .de-valeur { text-align: left; margin-top: 6px; } .de-etapes, .de-etapes.circuit { grid-template-columns: 1fr 1fr; } .de-tete .de-chrono { margin-left: 0; } }'
    ].join('\n');
    document.head.appendChild(s);
  }
  injecterCss();
})();
