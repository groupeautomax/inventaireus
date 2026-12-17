/* =====================================================================================================
   comptabilite.js — Comptabilité › Recevables manufacturier, Flotte et Détail (3 déc. 2026)

   Maxime : « on fait un nouvel onglet pour comptabilité où on va mettre recevable manufacturier, séparé en flotte et détail » ;
   « fais ressortir tous les refus et classe-les par type de refus » ; « lorsqu'un paiement est refusé et après autorisé, tu dois
   l'enlever du rapport » ; « s'il y a des montants de plus de 30 jours, mets-les en rouge » ; « Einstein intégré et intelligent ».

   - Détail : incitatifs au détail refusés par GM (rapports RINH185A), classés par code de refus ; retirés dès qu'un paiement
     (RINH180A) ou une acceptation suit. En attente : acceptés, pas encore payés.
   - Flotte : primes PARC (GM Dealer Direct) refusées et non payées ; en revue chez ESC depuis plus de 14 jours.
   - Plus de 30 jours = en rouge. « Demander à Einstein » : Einstein lit tout l'historique du NIV et dit quoi faire.
   - Import : les fichiers bruts (« BRUTES ») de la Boîte de courriels GM Exchange (Global Connect), déposés ici.
   Serveur : Recevables.gs — GET ?recevables=1 · POST recevablesImport { fichiers } · POST recevablesEinstein { compagnie, cle }.
   ===================================================================================================== */
(function () {
  'use strict';
  var h = AMX.h;
  var PAS_A_JOUR = 'Le script n\'est pas à jour : déployez la version qui contient Recevables.gs.';
  var VUES = ['flotte', 'detail', 'autres'];
  var LOT = 20;
  var CSS = [
    '.rec-page .rec-intro { color: var(--encre-3); font-size: 14px; margin: 0 0 12px; max-width: 820px; line-height: 1.5; }',
    '.rec-resume { display: flex; gap: 10px; flex-wrap: wrap; margin: 0 0 14px; }',
    '.rec-resume .tuile-chiffre { border: 1px solid var(--ligne); background: var(--carte); border-radius: 12px; padding: 10px 14px; min-width: 150px; }',
    '.rec-resume .tuile-chiffre b { display: block; font-size: 22px; } .rec-resume .tuile-chiffre span { color: var(--encre-3); font-size: 13px; }',
    '.rec-resume .tuile-chiffre.rouge b { color: var(--rouge); }',
    '.rec-types { display: flex; gap: 6px; flex-wrap: wrap; margin: 0 0 12px; }',
    '.rec-types button { border: 1px solid var(--ligne); background: var(--carte); border-radius: 999px; padding: 4px 12px; font-size: 13px; cursor: pointer; }',
    '.rec-types button.actif { background: var(--encre); color: #fff; border-color: var(--encre); }',
    '.rec-table td { vertical-align: top; font-size: 13.5px; } .rec-table .niv { font-family: ui-monospace, Menlo, monospace; letter-spacing: .02em; white-space: nowrap; }',
    '.rec-table tr.rouge td { color: var(--rouge); } .rec-table tr.rouge td.montant { font-weight: 800; }',
    '.rec-table .s { display: block; color: var(--encre-3); font-size: 12.5px; } .rec-table tr.rouge .s { color: var(--rouge); opacity: .8; }',
    '.rec-table .action { color: var(--encre-2); font-size: 13px; max-width: 360px; }',
    '.rec-table .ein { margin-top: 6px; border-left: 3px solid var(--vert); padding: 6px 10px; background: var(--vert-bg); color: var(--encre); border-radius: 6px; font-size: 13px; }',
    '.rec-bloc { margin: 0 0 18px; } .rec-bloc > h2 { font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: .03em; color: var(--encre-2); margin: 0 0 8px; }',
    '.rec-legende { color: var(--rouge); font-weight: 700; font-size: 13px; margin: 0 0 8px; }',
    '.rec-import { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin: 0 0 14px; font-size: 13px; color: var(--encre-3); }',
    '.rec-vues { display: flex; gap: 8px; margin: 0 0 12px; } .rec-vues button { border: 1px solid var(--ligne); background: var(--carte); border-radius: 10px; padding: 8px 18px; font-weight: 700; cursor: pointer; }',
    '.rec-vues button.actif { background: var(--vert); color: #fff; border-color: var(--vert); }',
    '.rgm-carte { border: 1px solid var(--ligne); background: var(--carte); border-radius: 14px; padding: 14px 16px; margin: 0 0 14px; }',
    '.rgm-tete { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }',
    '.rgm-tete h2 { font-size: 16px; margin: 0 0 4px; } .rgm-tete p { margin: 0; color: var(--encre-3); font-size: 13.5px; max-width: 640px; line-height: 1.45; }',
    '.rgm-sens { display: inline-block; font-size: 12px; font-weight: 700; border-radius: 999px; padding: 2px 10px; margin: 0 0 6px; }',
    '.rgm-sens.recu { background: var(--vert-bg); color: var(--vert); } .rgm-sens.retenu { background: #FFF4E5; color: #B54708; } .rgm-sens.mixte, .rgm-sens.info { background: #EEF2F6; color: var(--encre-2); }',
    '.rgm-chiffre { text-align: right; } .rgm-chiffre b { display: block; font-size: 22px; } .rgm-chiffre span { color: var(--encre-3); font-size: 12.5px; }',
    '.rgm-carte details { margin-top: 8px; } .rgm-carte summary { cursor: pointer; font-size: 13.5px; padding: 6px 0; }',
    '.rgm-carte .lien { background: none; border: 0; color: var(--vert); cursor: pointer; font-size: 13px; padding: 0; text-decoration: underline; }',
    '.rec-table tr.regle td, .rec-table tr.regle td .s { color: var(--vert); } .rec-table tr.regle { background: var(--vert-bg); }',
    '.rec-table .regle-bloc { margin-top: 6px; border-left: 3px solid var(--vert); padding: 6px 10px; background: var(--vert-bg); color: var(--vert); border-radius: 6px; font-size: 13px; font-weight: 600; }',
    '.rec-table .regle-bloc .lien { margin-left: 8px; font-weight: 400; }',
    '.rec-table tr.ecarte td, .rec-table tr.ecarte td .s { color: var(--encre-3); } .rec-table tr.ecarte { background: var(--carte-2); }',
    '.rec-table .regle-bloc.ecarte { border-left-color: var(--encre-3); background: var(--carte-2); color: var(--encre-2); }',
    '.rec-table .regle-bloc.suspens { border-left-color: #B54708; background: #FFF4E5; color: #B54708; }',
    '.rec-table .regle-bloc .note { display: block; font-weight: 400; margin-top: 2px; }',
    '.rgm-brut { white-space: pre; font: 12px/1.35 ui-monospace, Menlo, monospace; overflow: auto; max-height: 70vh; background: #F7F7F5; padding: 12px; border-radius: 8px; }'
  ].join('\n');
  function css() { if (!document.getElementById('css-comptabilite')) { var s = document.createElement('style'); s.id = 'css-comptabilite'; s.textContent = CSS; document.head.appendChild(s); } }
  function peutVoir() {
    var s = AMX.session || {}, p = s.perms || {}, r = String(s.role || '');
    if (r === 'inactif') return false;
    return r === 'proprietaire' || !!p.gererAdmins || !!p.gererUtilisateurs || p.ventesCompta === true || p.comptabilite === true || p.recevablesManuf === true;   /* 3 déc. : droit « Comptabilité — recevables manufacturier » */
  }
  function argent(n) { n = Number(n) || 0; return n ? n.toLocaleString('fr-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + ' $' : '—'; }
  function argentPrecis(n) { n = Number(n) || 0; return n.toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $'; }
  function dateCourte(d) { return d ? String(d).slice(0, 10) : ''; }
  function nomCie(c) { return (AMX.COMPAGNIES_TOUTES && AMX.COMPAGNIES_TOUTES[c]) || c; }

  function Vue(conteneur, ctx) {
    css();
    var self = this, pr = (ctx && ctx.params) || {};
    this.conteneur = conteneur; this.detruit = false;
    this.vue = VUES.indexOf(ctx && ctx.onglet) >= 0 ? ctx.onglet : (VUES.indexOf(pr.vue) >= 0 ? pr.vue : 'detail');
    this.type = ''; this.einstein = {};
    AMX.vider(conteneur);
    var page = h('div.page.rec-page'); conteneur.appendChild(page);
    page.appendChild(h('div.entete-page', [h('div', [h('h1', 'Recevables manufacturier'),
      h('p.rec-intro', { text: 'Ce que le manufacturier nous doit et n\'a pas payé : GM (primes PARC de flotte, incitatifs au détail refusés) et Hyundai (réclamations d\'incitatifs refusées, état de compte). Un refus disparaît dès qu\'il est payé ou accepté. En rouge : plus de 30 jours.' })])]));
    this.elVues = h('div.rec-vues'); page.appendChild(this.elVues);
    this.elCies = h('div.barre-cies'); page.appendChild(this.elCies);
    this.inFichiers = h('input', { type: 'file', multiple: true, accept: '.rpt,.txt,.json' });
    this.btnImport = h('button.bouton', { type: 'button', text: 'Importer des rapports GM' });
    this.elImport = h('span', { text: '' });
    page.appendChild(h('div.rec-import', [this.btnImport, this.elImport]));
    this.btnImport.addEventListener('click', function () { self.inFichiers.click(); });
    this.inFichiers.addEventListener('change', function () { self.importer(Array.prototype.slice.call(self.inFichiers.files || [])); });
    this.elCorps = h('div', [AMX.chargeur('Recevables', { compact: true })]); page.appendChild(this.elCorps);
    this.surCie = function () { if (!self.detruit) self.rendre(); };
    document.addEventListener('amx:compagnie', this.surCie);
    this.charger();
  }
  Vue.prototype.demonter = function () { this.detruit = true; document.removeEventListener('amx:compagnie', this.surCie); };
  Vue.prototype.naviguer = function (ctx) { var v = ctx && ctx.onglet; if (VUES.indexOf(v) >= 0 && v !== this.vue) { this.vue = v; this.type = ''; this.rendre(); } };
  Vue.prototype.charger = function () {
    var self = this;
    AMX.get({ recevables: '1' }, { delai: 90000, secours: false }).then(function (d) {
      if (self.detruit) return;
      if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || d.ok === false) throw new Error((d && d.erreur) || 'Lecture impossible.');
      if (!d.compagnies) throw new Error(PAS_A_JOUR);
      self.rep = d; self.marquerRegles(); self.rendre();
    }).catch(function (er) { if (self.detruit) return; AMX.vider(self.elCorps); self.elCorps.appendChild(h('div.cex-avis', { text: AMX.erreurTexte(er) })); });
  };
  /* Statut mis à la main. 14 déc. 2026, Maxime : « reçu d'un autre programme … mettre en vert comme réglé ». 17 déc., Kimberley :
     réglé ; réglé, en attente de paiement ; faux rejet ; perdu ou rétrofacturé (avec explication) ; en suspens. Le serveur garde la
     note par clé de ligne (RecevablesRegles.gs, d.regles). La ligne reste dans la liste, plus en rouge, et sort des compteurs —
     sauf « en suspens », qui reste à régler (compté, rouge après 30 jours). « Annuler » la remet comme avant. */
  var STATUTS = [
    { cle: 'regle', t: 'Réglé', classe: 'regle' },
    { cle: 'attente', t: 'Réglé, en attente de paiement', classe: 'regle' },
    { cle: 'faux', t: 'Faux rejet', classe: 'ecarte' },
    { cle: 'perdu', t: 'Perdu ou rétrofacturé', classe: 'ecarte' },
    { cle: 'suspens', t: 'En suspens (encore à régler)', classe: 'suspens', ouvert: true },
    { cle: 'autre', t: 'Reçu d\'un autre programme', classe: 'regle' }
  ];
  function statutDe(g) { return STATUTS.filter(function (x) { return x.cle === ((g && g.statut) || 'autre'); })[0] || STATUTS[STATUTS.length - 1]; }
  /* encore à régler : sans statut, ou en suspens */
  function aRegler(o) { return !o.regle || !!statutDe(o.regle).ouvert; }
  function classeLigne(o) { return !aRegler(o) ? '.' + statutDe(o.regle).classe : (o.rouge ? '.rouge' : ''); }
  function texteClasses(l) { var n = l.filter(function (o) { return !aRegler(o); }).length; return n ? ' (+ ' + n + ' déjà classé' + (n > 1 ? 's' : '') + ')' : ''; }
  Vue.prototype.marquerRegles = function () {
    var R = (this.rep && this.rep.regles) || {};
    Object.keys((this.rep && this.rep.compagnies) || {}).forEach(function (c) {
      var x = this.rep.compagnies[c], listes = [];
      if (x.detail) listes.push(x.detail.ouverts || [], x.detail.attente || []);
      if (x.flotte) listes.push(x.flotte.ouverts || [], x.flotte.enRevue || []);
      listes.forEach(function (l) {
        l.forEach(function (o) {
          if (o.rougeGM === undefined) o.rougeGM = !!o.rouge;
          o.regle = R[o.cle] || null; o.rouge = o.rougeGM && aRegler(o);
        });
        l.sort(function (a, b) { return (aRegler(a) ? 0 : 1) - (aRegler(b) ? 0 : 1); });
      });
    }, this);
  };
  Vue.prototype.envoyerStatut = function (corps, message) {
    var self = this;
    return AMX.post(Object.assign({ action: 'recevablesRegler' }, corps), { secours: false, delai: 60000 }).then(function (r) {
      if (!r || r.ok === false || r.refuse) throw new Error((r && r.erreur) || PAS_A_JOUR);
      /* un script d'avant le 17 déc. ignore le statut : ne pas laisser croire qu'il est gardé */
      if (corps.statut && ((r.regles || {})[corps.cle] || {}).statut !== corps.statut) throw new Error(PAS_A_JOUR);
      self.rep.regles = r.regles || {}; self.marquerRegles(); self.rendre(); AMX.toast(message, 'ok');
    });
  };
  Vue.prototype.boutonRegler = function (cie, o) {
    var self = this;
    if (!o.regle) {
      var b = h('button.bouton.petit', { type: 'button', text: 'Indiquer le statut', style: { marginLeft: '6px' } });
      b.addEventListener('click', function () { self.fenetreStatut(cie, o); });
      return b;
    }
    var g = o.regle, st = statutDe(g);
    var mod = h('button.lien', { type: 'button', text: 'Modifier' }), an = h('button.lien', { type: 'button', text: 'Annuler' });
    mod.addEventListener('click', function () { self.fenetreStatut(cie, o); });
    an.addEventListener('click', function () {
      an.disabled = true;
      self.envoyerStatut({ compagnie: cie, cle: o.cle, niv: o.niv || '', annuler: true }, 'Ligne remise comme avant.').catch(function (er) { an.disabled = false; AMX.toast(AMX.erreurTexte(er), 'erreur'); });
    });
    var nouvel = o.dernierAvis && g.le && dateCourte(o.dernierAvis) > dateCourte(g.le);
    return h('div.regle-bloc' + (st.classe === 'regle' ? '' : '.' + st.classe), [
      h('span', { text: st.t + (g.programme ? ' : ' + g.programme : '') + (g.montant ? ' (' + argentPrecis(g.montant) + ')' : '') + (g.par || g.le ? ' · ' + [g.par, dateCourte(g.le)].filter(Boolean).join(', ') : '') }),
      mod, an,
      g.note ? h('span.note', { text: g.note }) : null,
      nouvel ? h('span.note', { text: 'Nouvel avis de refus le ' + dateCourte(o.dernierAvis) + ', après ce statut : à vérifier.' }) : null
    ]);
  };
  Vue.prototype.fenetreStatut = function (cie, o) {
    var self = this, g = o.regle || {}, large = { width: '100%', marginTop: '4px' };
    var choix = h('select.saisie', { style: large, 'aria-label': 'Statut' }, [h('option', { value: '', text: 'Choisir un statut…' })].concat(STATUTS.map(function (x) { return h('option', { value: x.cle, text: x.t }); })));
    choix.value = o.regle ? statutDe(g).cle : '';
    var inProg = h('input.saisie', { type: 'text', placeholder: 'Ex. : Bonus de fidélité, Conquête, crédit sur facture…', style: large });
    var inMt = h('input.saisie', { type: 'text', inputmode: 'decimal', placeholder: 'Facultatif', style: large });
    var inNote = h('textarea.saisie', { maxlength: 300, style: large });
    inProg.value = g.programme || ''; inMt.value = g.montant ? String(g.montant).replace('.', ',') : ''; inNote.value = g.note || '';
    var blocAutre = h('div', { style: { marginTop: '10px' } }, [h('label', { text: 'Programme d\'où vient le montant' }), inProg]);
    var blocMt = h('div', { style: { marginTop: '10px' } }, [h('label', { text: 'Montant reçu' }), inMt]);
    var maj = function () {
      var c = choix.value;
      blocAutre.style.display = c === 'autre' ? '' : 'none'; blocMt.style.display = c === 'autre' || c === 'regle' ? '' : 'none';
      inNote.placeholder = c === 'perdu' ? 'Ex. : vente annulée en juin, véhicule vendu en août, boni repris par GM' : 'Facultatif';
    };
    choix.addEventListener('change', maj); maj();
    AMX.modale({ titre: 'Statut du refus', corps: h('div', [
      h('p', { style: { margin: '0 0 10px' }, text: (o.niv ? 'NIV ' + o.niv + ' · ' : '') + (o.programme || o.demande || '') }),
      h('label', { text: 'Statut' }), choix, blocAutre, blocMt,
      h('div', { style: { marginTop: '10px' } }, [h('label', { text: 'Explication' }), inNote])]),
      boutons: [{ texte: 'Fermer' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
        var c = choix.value, prog = inProg.value.trim(), mt = Number(String(inMt.value).replace(/[\s$]/g, '').replace(',', '.'));
        if (!c) { AMX.toast('Choisissez un statut.', 'attention'); return false; }
        if (c === 'autre' && !prog) { AMX.toast('Indiquez le programme d\'où vient le montant.', 'attention'); return false; }
        return self.envoyerStatut({ compagnie: cie, cle: o.cle, statut: c, programme: c === 'autre' ? prog : '', montant: (c === 'autre' || c === 'regle') && mt > 0 ? mt : null, note: inNote.value.trim(), niv: o.niv || '' },
          'Statut enregistré : ' + statutDe({ statut: c }).t + '.').catch(function (er) { AMX.toast(AMX.erreurTexte(er), 'erreur'); return false; });
      } }] });
    setTimeout(function () { try { choix.focus(); } catch (e) {} }, 50);
  };
  Vue.prototype.cie = function () {
    var cies = Object.keys((this.rep && this.rep.compagnies) || {}), choisie = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
    return choisie || (cies.indexOf('STM') >= 0 ? 'STM' : (cies[0] || ''));
  };
  /* Les fichiers bruts sont envoyés tels quels (en lots) : le serveur les lit, garde les nouveaux événements, ignore les doublons. */
  Vue.prototype.importer = function (fichiers) {
    var self = this; if (!fichiers.length) return;
    var lus = [], total = { ajoutes: 0, fichiers: 0, ignores: 0, factures: 0, autres: 0 };
    self.elImport.textContent = 'Lecture de ' + fichiers.length + ' fichier(s)…';
    Promise.all(fichiers.map(function (f) {
      return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok({ nom: f.name, texte: String(r.result || '') }); }; r.onerror = function () { ok(null); }; r.readAsText(f, 'ISO-8859-1'); });
    })).then(function (l) {
      lus = l.filter(Boolean);
      /* un .json { lignes: [...] } = lignes PARC (flotte) déjà lues dans Dealer Direct ; le reste = rapports bruts GM */
      var lignes = [];
      lus = lus.filter(function (f) { if (!/\.json$/i.test(f.nom)) return true; try { lignes = lignes.concat(JSON.parse(f.texte).lignes || []); } catch (e) {} return false; });
      var lots = []; for (var i = 0; i < lus.length; i += LOT) lots.push({ fichiers: lus.slice(i, i + LOT) });
      for (var j = 0; j < lignes.length; j += 200) lots.push({ lignes: lignes.slice(j, j + 200) });
      return lots.reduce(function (p, lot, n) {
        return p.then(function () {
          self.elImport.textContent = 'Envoi ' + (n + 1) + ' / ' + lots.length + '…';
          return AMX.post(Object.assign({ action: 'recevablesImport' }, lot), { secours: false, delai: 120000 }).then(function (r) {
            if (!r || r.ok === false) throw new Error((r && r.erreur) || PAS_A_JOUR);
            total.ajoutes += r.ajoutes || 0; total.fichiers += r.fichiersLus || 0; total.ignores += (r.ignores || []).length; total.factures += (r.factures && r.factures.factures) || 0; total.autres += (r.autres || []).length;
          });
        });
      }, Promise.resolve());
    }).then(function () {
      self.elImport.textContent = total.fichiers + ' rapport(s) lu(s), ' + total.ajoutes + ' nouvelle(s) ligne(s)' + (total.factures ? ', ' + total.factures + ' facture(s) de neufs jointe(s) au stock neuf' : '') + (total.autres ? ', ' + total.autres + ' autre(s) rapport(s) GM reconnu(s) (pas encore utilisés)' : '') + (total.ignores ? ', ' + total.ignores + ' fichier(s) ignoré(s) (pas un rapport d\'incitatifs ou autre concession)' : '') + '.';
      AMX.toast('Rapports importés', 'ok'); self.inFichiers.value = ''; self.charger();
    }).catch(function (er) { self.elImport.textContent = ''; AMX.toast(AMX.erreurTexte(er), 'erreur'); });
  };
  Vue.prototype.rendre = function () {
    var self = this; if (!this.rep) return;
    var cies = Object.keys(this.rep.compagnies), cie = this.cie();
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: cie, sansToutes: true,
      compte: function (c) { var x = self.rep.compagnies[c]; return x ? (self.vue === 'flotte' ? x.flotte.ouverts.filter(aRegler).length : (self.vue === 'autres' ? (x.autres || []).length : x.detail.ouverts.filter(aRegler).length)) : ''; },
      onchange: function () { self.rendre(); } });
    AMX.vider(this.elCorps);
    var x = this.rep.compagnies[cie];
    if (!x) { this.elCorps.appendChild(h('div.carte', [h('p', { style: { padding: '20px' }, text: cie === 'HYUNDAI' ? 'Aucune donnée Hyundai pour l\'instant : ouvrez le portail des ventes Hyundai (Stock › Dealer Stock List) et cliquez le favori « Automax ← Constructeur » (ou « Tout importer » de l\'extension). Les réclamations et les états de compte arrivent avec le stock.' : 'Aucune donnée pour cette concession : importez les rapports GM (Boîte de courriels GM Exchange, option « BRUTES »).' })])); return; }
    if (x.hyundai && this.vue === 'flotte') { this.elCorps.appendChild(h('div.carte', [h('p', { style: { padding: '20px' }, text: 'Hyundai n\'a pas de primes de flotte à réclamer ici : l\'aide à la flotte (Special Fleet Assistance) est payée dans l\'état de compte mensuel — voir « Autres rapports ». Les réclamations refusées sont dans « Détail ».' })])); return; }
    if (this.vue === 'flotte') this.rendreFlotte(x.flotte, cie); else if (this.vue === 'autres') this.rendreAutres(x.autres || [], cie); else this.rendreDetail(x.detail, cie, x.periode);
  };
  /* 3 déc. (Maxime : « répertorie aussi la balance de l'information… très simple à comprendre et à consulter ») : les autres
     rapports GM (et l'état de compte Hyundai), un encadré par type — ce que c'est en une phrase, le dernier montant, puis chaque rapport (détail par NIV ou
     par document, et le rapport original). */
  var SENS = { recu: 'GM nous paie', retenu: 'Retenu par GM', mixte: 'Factures et crédits', info: 'Information' };
  Vue.prototype.rendreAutres = function (liste, cie) {
    var self = this, parType = {}, ordre = [];
    liste.forEach(function (r) { if (!parType[r.type]) { parType[r.type] = []; ordre.push(r.type); } parType[r.type].push(r); });
    if (!ordre.length) { this.elCorps.appendChild(h('div.carte', [h('p', { style: { padding: '20px' }, text: 'Aucun autre rapport pour cette concession pour l\'instant. Ils arrivent avec l\'import GM (soutien aux stocks, fonds réservés, option 2, factures passées par GM).' })])); return; }
    this.elCorps.appendChild(h('p.rec-intro', { text: (cie === 'HYUNDAI' ? 'L\'état de compte mensuel de Hyundai Canada (solde du relevé, totaux par type de document, chaque ligne).' : 'Tout ce que GM nous envoie d\'autre, classé par type.') + ' Le plus récent en premier. Cliquez un rapport pour voir le détail.' }));
    ordre.forEach(function (t) {
      var rs = parType[t], d = rs[0], dernier = rs[0];
      var tete = h('div.rgm-tete', [
        h('div', [h('span.rgm-sens.' + d.sens, { text: SENS[d.sens] || '' }), h('h2', { text: d.titre }), h('p', { text: d.explication })]),
        h('div.rgm-chiffre', [h('b', { text: dernier.total === null ? '—' : argentPrecis(dernier.total) }), h('span', { text: 'dernier rapport, le ' + dateCourte(dernier.date) })])
      ]);
      var carte = h('div.rgm-carte', [tete]);
      rs.forEach(function (r) {
        var nb = (r.lignes || []).length, avecNiv = r.type !== 'HYETAT' && (r.lignes || []).some(function (l) { return l.niv; });
        var corps = h('tbody');
        (r.lignes || []).forEach(function (l) {
          corps.appendChild(h('tr', avecNiv
            ? [h('td.niv', { text: l.niv }), h('td', { text: l.facture || '' }), h('td', { text: dateCourte(l.date) }), h('td.montant', { style: { textAlign: 'right' }, text: l.montant === null ? '' : argentPrecis(l.montant) })]
            : [h('td', { text: (l.facture || '') + (l.niv ? ' · ' + l.niv : '') }), h('td', { text: l.detail || '' }), h('td', { text: dateCourte(l.date) + (l.echeance ? ' · échéance ' + dateCourte(l.echeance) : '') }), h('td.montant', { style: { textAlign: 'right' }, text: l.montant === null ? '' : argentPrecis(l.montant) })]));
        });
        var resume = r.parType ? h('div', { style: { overflowX: 'auto' } }, [h('table.tableau.rec-table', [h('thead', [h('tr', ['Type de document', 'Lignes', 'Total'].map(function (e) { return h('th', e); }))]),
          h('tbody', r.parType.slice().sort(function (a, b) { return Math.abs(b.total) - Math.abs(a.total); }).map(function (p) { return h('tr', [h('td', { text: p.libelle + (p.type ? ' (' + p.type + ')' : '') }), h('td', { text: String(p.n) }), h('td.montant', { style: { textAlign: 'right' }, text: argentPrecis(p.total) })]); }))])]) : null;
        var brut = h('button.lien', { type: 'button', text: 'Voir le rapport original' });
        brut.addEventListener('click', function () { self.voirBrut(r); });
        carte.appendChild(h('details', [
          h('summary', { text: dateCourte(r.date) + ' — ' + (r.total === null ? '' : argentPrecis(r.total)) + (nb ? ' · ' + nb + (avecNiv ? ' NIV' : ' document(s)') : '') + (r.periode ? ' · période ' + r.periode : '') }),
          resume,
          r.coupe ? h('p.rec-intro', { text: 'Les factures de véhicules (EB) ne sont pas listées une à une (relevé trop long) : voir le rapport original.' }) : null,
          nb ? h('div', { style: { overflowX: 'auto' } }, [h('table.tableau.rec-table', [h('thead', [h('tr', (avecNiv ? ['NIV', 'Facture', 'Date', 'Montant'] : (r.type === 'HYETAT' ? ['Document · NIV', 'Type', 'Date', 'Montant'] : ['Document', 'De', 'Date', 'Montant'])).map(function (e) { return h('th', e); }))]), corps])]) : null,
          h('div', { style: { margin: '6px 0 4px' } }, [brut])
        ]));
      });
      self.elCorps.appendChild(carte);
    });
  };
  Vue.prototype.voirBrut = function (r) {
    var pre = h('div.rgm-brut', { text: 'Chargement…' });
    AMX.modale({ titre: r.titre + ' — ' + dateCourte(r.date), corps: pre, large: true, boutons: [{ texte: 'Fermer', action: function (f) { f(); } }] });
    AMX.get({ recevables: '1', rapport: r.cle }, { secours: false, delai: 60000 }).then(function (d) { pre.textContent = d && d.ok ? d.texte : ((d && d.erreur) || 'Rapport introuvable.'); }, function (er) { pre.textContent = AMX.erreurTexte(er); });
  };
  Vue.prototype.boutonEinstein = function (cie, cle, cellule) {
    var self = this, b = h('button.bouton.petit', { type: 'button', text: 'Demander à Einstein' });
    if (self.einstein[cle]) { cellule.appendChild(self.blocEinstein(self.einstein[cle])); return b; }
    b.addEventListener('click', function () {
      b.disabled = true; b.textContent = 'Einstein lit l\'historique…';
      AMX.post({ action: 'recevablesEinstein', compagnie: cie, cle: cle }, { secours: false, delai: 120000 }).then(function (r) {
        if (!r || r.ok === false || !r.einstein) throw new Error((r && r.erreur) || PAS_A_JOUR);
        self.einstein[cle] = r.einstein; b.remove(); cellule.appendChild(self.blocEinstein(r.einstein));
      }).catch(function (er) { b.disabled = false; b.textContent = 'Demander à Einstein'; AMX.toast(AMX.erreurTexte(er), 'erreur'); });
    });
    return b;
  };
  Vue.prototype.blocEinstein = function (e) {
    return h('div.ein', [h('b', { text: 'Einstein — récupérable : ' + (e.recuperable || '?') }), h('div', { text: e.explication || '' }), h('div', [h('b', { text: 'À faire : ' }), e.action || ''])]);
  };
  Vue.prototype.rendreDetail = function (d, cie, per) {
    var self = this, rouges = d.ouverts.filter(function (o) { return o.rouge; }).length, hy = cie === 'HYUNDAI' && !!d.totaux;
    var nonRegles = d.ouverts.filter(aRegler), nOuverts = nonRegles.length;
    if (hy) {
      var tt = d.totaux;
      this.elCorps.appendChild(h('div.rec-resume', [
        h('div.tuile-chiffre', [h('b', { text: String(nOuverts) }), h('span', { text: 'réclamations refusées non réglées · ' + argent(nonRegles.reduce(function (t, o) { return t + (o.montant || 0); }, 0)) + texteClasses(d.ouverts) })]),
        h('div.tuile-chiffre' + (rouges ? '.rouge' : ''), [h('b', { text: String(rouges) }), h('span', { text: 'de plus de 30 jours' })]),
        h('div.tuile-chiffre', [h('b', { text: String(d.attente.length) }), h('span', { text: 'en attente chez Hyundai' })]),
        h('div.tuile-chiffre', [h('b', { text: String(tt.acceptees) }), h('span', { text: 'acceptées sur ' + tt.reclamations + ' · ' + argent(tt.montantAccepte) })])
      ]));
      this.elCorps.appendChild(h('p.rec-intro', { text: 'Réclamations d\'incitatifs du portail des ventes Hyundai (Incentive › Claim Status), 13 derniers mois. Un refus disparaît dès que le même véhicule a une réclamation acceptée pour le même programme ; repris et pas encore réglé, il passe « en attente ».' }));
    } else
    this.elCorps.appendChild(h('div.rec-resume', [
      h('div.tuile-chiffre', [h('b', { text: String(nOuverts) }), h('span', { text: 'refus à régler' + texteClasses(d.ouverts) })]),
      h('div.tuile-chiffre' + (rouges ? '.rouge' : ''), [h('b', { text: String(rouges) }), h('span', { text: 'de plus de 30 jours' })]),
      h('div.tuile-chiffre', [h('b', { text: String(d.attente.length) }), h('span', { text: 'acceptés, pas encore payés' })]),
      h('div.tuile-chiffre', [h('b', { text: String(d.retires.length) }), h('span', { text: 'refus réglés ensuite (retirés)' })])
    ]));
    if (!hy && per && per.du) this.elCorps.appendChild(h('p.rec-intro', { text: 'Rapports GM du ' + per.du + ' au ' + per.au + ' (' + per.evenements + ' lignes). Le montant d\'un incitatif refusé n\'est pas dans l\'avis de GM.' }));
    var types = Object.keys(d.parType || {}).sort();
    if (types.length > 1) {
      var tb = h('div.rec-types');
      [''].concat(types).forEach(function (t) {
        var b = h('button' + (self.type === t ? '.actif' : ''), { type: 'button', text: t ? t + ' (' + nonRegles.filter(function (o) { return o.type === t; }).length + ')' : 'Tous (' + nOuverts + ')' });
        b.addEventListener('click', function () { self.type = t; self.rendre(); }); tb.appendChild(b);
      });
      this.elCorps.appendChild(tb);
    }
    var l = d.ouverts.filter(function (o) { return !self.type || o.type === self.type; });
    var bloc = h('div.rec-bloc', [h('h2', 'Refus non payés')]);
    if (rouges) bloc.appendChild(h('p.rec-legende', { text: 'En rouge : plus de 30 jours.' }));
    var corps = h('tbody');
    l.forEach(function (o) {
      var cel = h('td.action', [h('div', { text: o.action })]);
      if (aRegler(o)) cel.appendChild(self.boutonEinstein(cie, o.cle, cel));
      cel.appendChild(self.boutonRegler(cie, o));
      corps.appendChild(h('tr' + classeLigne(o), [
        h('td', [h('b', { text: o.type }), h('span.s', { text: o.message })]),
        h('td', [h('span.niv', { text: o.niv }), h('span.s', { text: (hy ? 'Réclamation ' + o.reclamation + ' · ' : o.code + ' · ') + o.programme + (hy && o.montant ? ' · ' + argentPrecis(o.montant) : '') })]),
        h('td', [h('span', { text: dateCourte(o.premierAvis) }), h('span.s', { text: o.jours + ' jours' + (o.nbAvis > 1 ? ' · refusé ' + o.nbAvis + ' fois' : '') }),
          o.autrePaiement ? h('span.s', { text: 'Payé sous un autre incitatif : ' + o.autrePaiement }) : null]),
        cel
      ]));
    });
    bloc.appendChild(h('div.carte', [h('div', { style: { overflowX: 'auto' } }, [h('table.tableau.rec-table', [
      h('thead', [h('tr', [h('th', 'Type de refus'), h('th', hy ? 'NIV · réclamation' : 'NIV · incitatif'), h('th', 'Premier refus'), h('th', 'À faire')])]),
      l.length ? corps : h('tbody', [h('tr', [h('td', { colSpan: 4, text: 'Aucun refus non payé.' })])])])])]));
    this.elCorps.appendChild(bloc);
    if (d.attente.length) this.elCorps.appendChild(this.tableSimple(hy ? 'En attente chez Hyundai' : 'Acceptés, pas encore payés', d.attente, function (a) {
      return [h('td', [self.boutonRegler(cie, a)])].concat([h('td', [h('span.niv', { text: a.niv }), h('span.s', { text: (a.reclamation ? 'Réclamation ' + a.reclamation + ' · ' : a.code + ' · ') + a.programme })]), h('td', { text: a.message }), h('td' + (a.rouge ? '.rouge' : ''), { text: dateCourte(a.depuis) + ' · ' + a.jours + ' j' })]);
    }, ['Statut', 'NIV · incitatif', 'Dernier avis', 'Depuis']));
    if (d.retires.length) this.elCorps.appendChild(this.tableSimple('Refus réglés ensuite (retirés du rapport)', d.retires, function (r) {
      return [h('td', [h('span.niv', { text: r.niv }), h('span.s', { text: r.code + ' · ' + r.programme })]), h('td', { text: r.type }), h('td', { text: r.resolu })];
    }, ['NIV · incitatif', 'Refus', 'Réglé'], true));
  };
  Vue.prototype.rendreFlotte = function (f, cie) {
    var self = this, rouges = f.ouverts.filter(function (o) { return o.rouge; }), nonRegles = f.ouverts.filter(aRegler), total = nonRegles.reduce(function (s, o) { return s + (o.montant || 0); }, 0);
    this.elCorps.appendChild(h('div.rec-resume', [
      h('div.tuile-chiffre', [h('b', { text: argent(total) }), h('span', { text: nonRegles.length + ' NIV refusés à régler' + texteClasses(f.ouverts) })]),
      h('div.tuile-chiffre' + (rouges.length ? '.rouge' : ''), [h('b', { text: argent(rouges.reduce(function (s, o) { return s + (o.montant || 0); }, 0)) }), h('span', { text: 'de plus de 30 jours' })]),
      h('div.tuile-chiffre', [h('b', { text: String(f.enRevue.length) }), h('span', { text: 'en revue chez ESC depuis plus de 14 jours' })]),
      h('div.tuile-chiffre', [h('b', { text: String(f.retires.length) }), h('span', { text: 'refus payés ailleurs (retirés)' })])
    ]));
    var corps = h('tbody');
    f.ouverts.forEach(function (o) {
      var cel = h('td.action', [h('div', { text: o.action })]);
      if (aRegler(o)) cel.appendChild(self.boutonEinstein(cie, o.cle, cel));
      cel.appendChild(self.boutonRegler(cie, o));
      corps.appendChild(h('tr' + classeLigne(o), [
        h('td', [h('b', { text: o.type }), h('span.s', { text: o.message })]),
        h('td', [h('span', { text: 'Demande ' + o.demande }), h('span.s', { text: o.client }), o.refusAvant ? h('span.s', { text: 'Déjà refusé : ' + o.refusAvant }) : null]),
        h('td', [h('span.niv', { text: o.niv })]),
        h('td.montant', { text: argent(o.montant) }),
        h('td', [h('span', { text: dateCourte(o.soumis) }), h('span.s', { text: o.jours + ' jours' })]),
        cel
      ]));
    });
    var bloc = h('div.rec-bloc', [h('h2', 'Primes PARC refusées, non payées')]);
    if (rouges.length) bloc.appendChild(h('p.rec-legende', { text: 'En rouge : plus de 30 jours.' }));
    bloc.appendChild(h('div.carte', [h('div', { style: { overflowX: 'auto' } }, [h('table.tableau.rec-table', [
      h('thead', [h('tr', [h('th', 'Type de refus'), h('th', 'Demande · client'), h('th', 'NIV'), h('th', 'Montant'), h('th', 'Soumis'), h('th', 'À faire')])]),
      f.ouverts.length ? corps : h('tbody', [h('tr', [h('td', { colSpan: 6, text: 'Aucune prime PARC refusée non payée.' })])])])])]));
    this.elCorps.appendChild(bloc);
    if (f.enRevue.length) this.elCorps.appendChild(this.tableSimple('En revue chez ESC depuis plus de 14 jours', f.enRevue, function (a) {
      return [h('td', [self.boutonRegler(cie, a)])].concat([h('td', { text: 'Demande ' + a.demande + ' · ' + a.client }), h('td', [h('span.niv', { text: a.niv })]), h('td', { text: argent(a.montant) }), h('td', { text: dateCourte(a.soumis) + ' · ' + a.jours + ' j' })]);
    }, ['Statut', 'Demande', 'NIV', 'Montant', 'Soumis']));
    if (f.retires.length) this.elCorps.appendChild(this.tableSimple('Refus payés dans une autre demande (retirés)', f.retires, function (r) {
      return [h('td', { text: 'Demande ' + r.demande + ' · ' + r.client }), h('td', [h('span.niv', { text: r.niv })]), h('td', { text: argent(r.montant) }), h('td', { text: r.resolu })];
    }, ['Demande', 'NIV', 'Montant', 'Réglé'], true));
    this.elCorps.appendChild(h('p.rec-intro', { text: 'La flotte se lit dans GM Dealer Direct (Portail des demandes de remboursement manuelles).' }));
  };
  Vue.prototype.tableSimple = function (titre, lignes, cellules, entetes, replie) {
    var corps = h('tbody');
    lignes.forEach(function (l) { corps.appendChild(h('tr' + classeLigne(l), cellules(l))); });
    var table = h('div.carte', [h('div', { style: { overflowX: 'auto' } }, [h('table.tableau.rec-table', [h('thead', [h('tr', entetes.map(function (e) { return h('th', e); }))]), corps])])]);
    if (!replie) return h('div.rec-bloc', [h('h2', { text: titre + ' (' + lignes.length + ')' }), table]);
    var d = h('details.rec-bloc', [h('summary', { text: titre + ' (' + lignes.length + ')' }), table]);
    return d;
  };

  AMX.section('recevables', { titre: 'Recevables manufacturier', icone: 'resultat', ordre: 46,
    visible: function () { return peutVoir(); },
    monter: function (c, ctx) { return new Vue(c, ctx); } });
  AMX.recevables = { peutVoir: peutVoir };
})();
