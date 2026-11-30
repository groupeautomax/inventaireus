/* =====================================================================================================
   avis-relances.js — Relance › Avis Google › Demandes à confirmer (30 nov. 2026)

   Maxime : « oui fait le mais le directeur des département confirme le courriel et les listes d'envoi ».
   Chaque jour, ScanAutomax propose les clients à qui demander un avis : ventes livrées (Livre des ventes) et visites terminées
   au service (carnet), des 7 derniers jours. Le directeur du département :
     1. confirme LE MESSAGE de sa concession (une fois, modifiable) — rien ne part avant ;
     2. coche LA LISTE (décoche, écarte, tape un numéro qui manque) et clique « Envoyer ».
   Rien ne part tout seul. Serveur : AvisRelances.gs (GET ?avisRelances=1, POST avisRelancesModele | Envoyer | Ecarter | Remettre).
   ===================================================================================================== */
(function () {
  'use strict';
  var h = AMX.h;
  var PAS_A_JOUR = 'Le script n\'est pas à jour : déployez la version qui contient AvisRelances.gs.';
  var ROLES = { proprietaire: 1, admin: 1, direction_ventes: 1, directeur_commercial: 1, direction_service: 1 };
  var CSS = [
    '.avr-page .avr-intro { color: var(--encre-3); font-size: 15px; margin: 0 0 14px; max-width: 820px; line-height: 1.5; }',
    '.avr-groupe { margin: 0 0 22px; }',
    '.avr-groupe > h2 { font-size: 18px; margin: 0 0 10px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }',
    '.avr-groupe > h2 .n { background: var(--ambre-bg, #FFF4D6); color: var(--ambre); border-radius: 999px; padding: 2px 10px; font-size: 13px; }',
    '.avr-msg { border: 1px solid var(--ligne); border-radius: 12px; background: var(--carte); padding: 14px 16px; margin: 0 0 12px; }',
    '.avr-msg.non { border-color: var(--ambre); background: var(--ambre-bg, #FFF8E6); }',
    '.avr-msg .etape { font-weight: 800; font-size: 14px; margin: 0 0 6px; }',
    '.avr-msg .apercu { font-size: 15px; line-height: 1.5; background: var(--fond); border-radius: 10px; padding: 10px 12px; margin: 6px 0 10px; }',
    '.avr-msg .q { color: var(--encre-3); font-size: 13px; }',
    '.avr-msg textarea { width: 100%; min-height: 84px; font-size: 15px; }',
    '.avr-liste { border: 1px solid var(--ligne); border-radius: 12px; background: var(--carte); overflow: hidden; }',
    '.avr-ligne { display: grid; grid-template-columns: 34px minmax(160px, 1.3fr) minmax(150px, 1fr) minmax(170px, 1fr) auto; gap: 8px 14px; align-items: center; padding: 10px 14px; border-top: 1px solid var(--ligne); font-size: 15px; }',
    '.avr-ligne:first-child { border-top: 0; }',
    '.avr-ligne input[type=checkbox] { width: 20px; height: 20px; }',
    '.avr-ligne .s { display: block; color: var(--encre-3); font-size: 13px; }',
    '.avr-ligne .manque { color: var(--ambre); font-weight: 700; font-size: 13px; }',
    '.avr-ligne input.saisie { padding: 6px 8px; font-size: 14px; }',
    '.avr-ligne.bloque { opacity: .62; } .avr-ligne.bloque .raison { color: var(--encre-3); font-size: 13px; }',
    '.avr-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin: 12px 0 0; }',
    '.avr-actions .q { color: var(--encre-3); font-size: 13px; }',
    '.avr-fait { margin: 10px 0 0; } .avr-fait summary { cursor: pointer; color: var(--encre-2); font-weight: 700; font-size: 14px; }',
    '.avr-fait .avr-ligne { grid-template-columns: minmax(160px, 1.3fr) minmax(150px, 1fr) minmax(170px, 1fr) auto; }',
    '.avr-statut { border-radius: 999px; padding: 2px 10px; font-size: 12.5px; font-weight: 700; }',
    '.avr-statut.envoye { background: var(--vert-bg); color: var(--vert-fonce); } .avr-statut.ecarte { background: var(--gris-bg); color: var(--encre-3); }',
    '@media (max-width: 760px) { .avr-ligne, .avr-fait .avr-ligne { grid-template-columns: 30px 1fr; } .avr-ligne > *:nth-child(n+3) { grid-column: 2; } .avr-fait .avr-ligne > * { grid-column: 1 / -1; } }'
  ].join('\n');
  function css() { if (!document.getElementById('css-avis-relances')) { var s = document.createElement('style'); s.id = 'css-avis-relances'; s.textContent = CSS; document.head.appendChild(s); } }
  function role() { var p = AMX.session && AMX.session.perms; return String((p && p.role) || '').toLowerCase(); }
  function peutVoir() { return !!ROLES[role()]; }
  function tel(t) { var d = String(t || '').replace(/\D/g, ''); if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1); return d.length === 10 ? d.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2-$3') : String(t || ''); }
  function jour(j) { try { return AMX.fmtDate ? AMX.fmtDate(j) : j; } catch (e) { return j; } }

  var cache = { d: null, quand: 0, cie: null };
  function charger(cie, force) {
    if (!force && cache.d && cache.cie === cie && Date.now() - cache.quand < (AMX.dureeCopie ? AMX.dureeCopie(60000) : 60000)) return Promise.resolve(cache.d);
    var q = { avisRelances: '1' }; if (cie) q.compagnie = cie;
    return AMX.get(q, { delai: 60000, secours: false }).then(function (d) {
      if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || !d.avisRelances) throw new Error(PAS_A_JOUR);
      cache = { d: d, quand: Date.now(), cie: cie }; return d;
    });
  }
  function compteur() {
    var d = cache.d; if (!d) return '';
    var n = 0; (d.groupes || []).forEach(function (g) { n += (g.propose || []).length; }); return n || '';
  }

  function Vue(conteneur, ctx) {
    css();
    var self = this;
    this.detruit = false; this.choix = {}; this.saisies = {};
    this.cie = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
    AMX.vider(conteneur);
    var page = h('div.page.avr-page'); conteneur.appendChild(page);
    this.btnRelire = h('button.btn', { type: 'button', text: 'Rafraîchir' });
    this.btnRelire.addEventListener('click', function () { self.charger(true); });
    page.appendChild(h('div.entete-page', [h('div', [h('h1', 'Demandes d\'avis à confirmer'),
      h('p.avr-intro', { text: 'Les clients livrés ou servis dans les 7 derniers jours. Confirmez une fois le message de votre concession, puis cochez les clients et envoyez. Rien ne part sans votre clic.' })]),
      h('div.actions', [this.btnRelire])]));
    this.elCies = h('div.barre-cies'); page.appendChild(this.elCies);
    this.elCorps = h('div', [AMX.chargeur('Demandes d\'avis', { compact: true })]); page.appendChild(this.elCorps);
    if (AMX.barreConcessions) AMX.barreConcessions(this.elCies, { domaine: 'inventaire' });
    this.surCie = function (e) { self.cie = (e.detail && e.detail.compagnie) || ''; self.charger(false); };
    document.addEventListener('amx:compagnie', this.surCie);
    this.charger(false);
  }
  Vue.prototype.demonter = function () { this.detruit = true; document.removeEventListener('amx:compagnie', this.surCie); };
  Vue.prototype.charger = function (force) {
    var self = this;
    if (force || !cache.d) { AMX.vider(this.elCorps); this.elCorps.appendChild(AMX.chargeur('Demandes d\'avis', { compact: true })); }
    charger(this.cie, force).then(function (d) { if (!self.detruit) { self.d = d; self.rendre(); } })
      .catch(function (e) { if (self.detruit) return; AMX.vider(self.elCorps); self.elCorps.appendChild(h('div.carte', [h('p', { style: { padding: '20px' }, text: AMX.erreurTexte(e) })])); });
  };
  Vue.prototype.rendre = function () {
    var self = this, d = this.d;
    AMX.vider(this.elCorps);
    if (d.erreurs && d.erreurs.length) this.elCorps.appendChild(h('p.avr-intro', { text: 'Une source n\'a pas pu être lue : ' + d.erreurs.join(' · ') }));
    if (!(d.groupes || []).length) { this.elCorps.appendChild(h('div.carte', [h('p', { style: { padding: '20px' }, text: 'Rien à confirmer pour cette concession.' })])); return; }
    d.groupes.forEach(function (g) { self.elCorps.appendChild(self.groupe(g)); });
    if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre();
  };
  Vue.prototype.groupe = function (g) {
    var self = this, cleG = g.concession + '|' + g.type;
    var bloc = h('section.avr-groupe');
    bloc.appendChild(h('h2', [h('span', { text: g.nom + ' — ' + g.titre }), g.propose.length ? h('span.n', { text: g.propose.length + ' à confirmer' }) : null]));
    /* 1. Le message */
    var m = g.modele, msg = h('div.avr-msg' + (m.approuve ? '' : '.non'));
    msg.appendChild(h('p.etape', { text: m.approuve ? '1. Message confirmé' : '1. Confirmez le message (rien ne part avant)' }));
    msg.appendChild(h('div.apercu', { text: g.apercu }));
    msg.appendChild(h('p.q', { text: m.approuve ? ('Confirmé par ' + (m.approuveNom || m.approuvePar) + ' le ' + jour(String(m.approuveLe).slice(0, 10)) + '. Courriel : « ' + m.sujet.replace('{concession}', g.nom) + ' ». Un seul rappel part ' + (this.d.rappelJours || 3) + ' jours après si le client ne répond pas.')
      : 'Le client reçoit ce texto (ou ce courriel s\'il n\'a pas de cellulaire). {prenom}, {concession} et {lien} sont remplis pour chaque client.' }));
    var btnMod = h('button.btn' + (m.approuve ? '' : '.primaire'), { type: 'button', text: m.approuve ? 'Modifier le message' : 'Confirmer le message' });
    btnMod.addEventListener('click', function () { self.modifierMessage(g); });
    msg.appendChild(h('div.avr-actions', [btnMod]));
    bloc.appendChild(msg);
    /* 2. La liste */
    if (!g.propose.length && !g.bloques.length) bloc.appendChild(h('p.avr-intro', { text: 'Aucun client livré ou servi dans les 7 derniers jours qui attend une demande.' }));
    if (g.propose.length) {
      if (!this.choix[cleG]) { this.choix[cleG] = {}; g.propose.forEach(function (x) { self.choix[cleG][x.cle] = !x.sansCoordonnees; }); }
      var choix = this.choix[cleG], liste = h('div.avr-liste');
      var btnEnv = h('button.btn.primaire', { type: 'button' }), btnEc = h('button.btn', { type: 'button', text: 'Écarter les clients cochés' });
      function maj() {
        var n = g.propose.filter(function (x) { return choix[x.cle]; }).length;
        btnEnv.textContent = 'Envoyer à ' + n + ' client' + (n > 1 ? 's' : '');
        btnEnv.disabled = !n || !m.approuve; btnEc.disabled = !n;
      }
      g.propose.forEach(function (x) {
        var cb = h('input', { type: 'checkbox', checked: !!choix[x.cle], 'aria-label': 'Envoyer à ' + x.client });
        cb.addEventListener('change', function () { choix[x.cle] = cb.checked; maj(); });
        var contact;
        if (x.sansCoordonnees) {
          var inp = h('input.saisie', { type: 'tel', placeholder: 'Cellulaire ou courriel', value: self.saisies[x.cle] || '', 'aria-label': 'Cellulaire ou courriel de ' + x.client });
          inp.addEventListener('input', function () { self.saisies[x.cle] = inp.value.trim(); var okk = !!inp.value.trim(); if (okk !== cb.checked) { cb.checked = okk; choix[x.cle] = okk; maj(); } });
          contact = h('div', [h('span.manque', { text: 'Aucun cellulaire ni courriel au dossier' }), inp]);
        } else contact = h('div', [h('span', { text: x.telephone ? tel(x.telephone) : x.courriel }), x.telephone && x.courriel ? h('span.s', { text: x.courriel }) : null]);
        liste.appendChild(h('label.avr-ligne', [cb,
          h('div', [h('b', { text: x.client || '(sans nom)' }), h('span.s', { text: (x.vehicule || '') + (x.conseiller ? ' · ' + x.conseiller : '') })]),
          contact,
          h('div', [h('span', { text: (g.type === 'service' ? 'Visite le ' : 'Livré le ') + jour(x.evenementLe) }), h('span.s', { text: x.source + ' · ' + x.ref })]),
          h('span')]));
      });
      bloc.appendChild(h('p.etape', { style: { fontWeight: 800, margin: '4px 0 8px' }, text: '2. Cochez les clients et envoyez' }));
      bloc.appendChild(liste);
      btnEnv.addEventListener('click', function () { self.envoyer(g, choix); });
      btnEc.addEventListener('click', function () { self.ecarter(g, choix); });
      bloc.appendChild(h('div.avr-actions', [btnEnv, btnEc, m.approuve ? null : h('span.q', { text: 'Confirmez d\'abord le message.' })]));
      maj();
    }
    if (g.bloques.length) {
      var lb = h('div.avr-liste');
      g.bloques.forEach(function (x) { lb.appendChild(h('div.avr-ligne.bloque', [h('span'), h('div', [h('b', { text: x.client }), h('span.s', { text: x.vehicule })]), h('span.raison', { text: x.bloque }), h('span', { text: jour(x.evenementLe) }), h('span')])); });
      bloc.appendChild(h('details.avr-fait', [h('summary', { text: g.bloques.length + ' client(s) qu\'on ne peut pas solliciter (STOP ou demande récente)' }), lb]));
    }
    if (g.decides.length) {
      var ld = h('div.avr-liste');
      g.decides.slice().reverse().forEach(function (x) {
        var rem = null;
        if (x.statut === 'ecarte') { rem = h('button.btn.petit', { type: 'button', text: 'Remettre' }); rem.addEventListener('click', function () { self.remettre(g, x); }); }
        ld.appendChild(h('div.avr-ligne', [h('div', [h('b', { text: x.client }), h('span.s', { text: x.vehicule })]),
          h('span.avr-statut.' + x.statut, { text: x.statut === 'envoye' ? 'Demande envoyée' : 'Écarté' + (x.raison ? ' — ' + x.raison : '') }),
          h('span.s', { text: 'par ' + (x.decidePar || '') + ' · ' + jour(String(x.decideLe).slice(0, 10)) }), rem || h('span')]));
      });
      bloc.appendChild(h('details.avr-fait', [h('summary', { text: g.decides.length + ' déjà décidé(s)' }), ld]));
    }
    return bloc;
  };
  Vue.prototype.modifierMessage = function (g) {
    var self = this, m = g.modele;
    var ta = h('textarea.saisie', { 'aria-label': 'Message' }); ta.value = m.texte;
    var sj = h('input.saisie', { type: 'text', value: m.sujet, 'aria-label': 'Objet du courriel' });
    var err = h('p', { style: { color: 'var(--rouge)', fontSize: '14px', margin: '6px 0 0' } });
    var corps = h('div', [
      h('p', { style: { fontSize: '14px', color: 'var(--encre-3)', margin: '0 0 8px' }, text: 'Texto (ou courriel) envoyé à chaque client coché. Gardez {lien} : c\'est la page « Comment ça s\'est passé ? ». {prenom} et {concession} se remplissent seuls. Pas de montant, de rabais, de concours ni de cadeau (règle de Google). « STOP pour ne plus recevoir de message » est ajouté à la fin.' }),
      h('label', { style: { fontWeight: 700, fontSize: '14px' }, text: 'Message' }), ta,
      h('label', { style: { fontWeight: 700, fontSize: '14px', display: 'block', marginTop: '10px' }, text: 'Objet du courriel' }), sj, err]);
    var mo = AMX.modale({ titre: 'Message — ' + g.nom + ' — ' + g.titre, corps: corps, boutons: [
      { texte: 'Annuler' },
      { texte: 'Confirmer ce message', classe: 'primaire', action: function () {
        err.textContent = '';
        return AMX.post({ action: 'avisRelancesModele', compagnie: g.concession, type: g.type, texte: ta.value, sujet: sj.value }, { secours: false }).then(function (r) {
          if (!r || r.ok === false || !r.modele) { err.textContent = (r && r.erreur) || PAS_A_JOUR; return false; }
          AMX.toast('Message confirmé', 'ok'); self.charger(true); return true;
        });
      } }] });
    return mo;
  };
  Vue.prototype.envoyer = function (g, choix) {
    var self = this, items = [];
    g.propose.forEach(function (x) {
      if (!choix[x.cle]) return;
      var it = { cle: x.cle }, s = self.saisies[x.cle];
      if (x.sansCoordonnees && s) { if (s.indexOf('@') > 0) it.courriel = s; else it.telephone = s; }
      items.push(it);
    });
    if (!items.length) return;
    AMX.confirmer('Envoyer la demande d\'avis à ' + items.length + ' client' + (items.length > 1 ? 's' : '') + ' ?',
      'Chacun reçoit le message confirmé (texto, sinon courriel), entre 9 h et 20 h, et un seul rappel s\'il ne répond pas.', { ok: 'Envoyer' }).then(function (oui) {
      if (!oui) return;
      return AMX.post({ action: 'avisRelancesEnvoyer', compagnie: g.concession, type: g.type, items: items }, { secours: false, delai: 120000 }).then(function (r) {
        if (!r || r.ok === false) throw new Error((r && r.erreur) || PAS_A_JOUR);
        var t = r.envoyes + ' demande(s) envoyée(s)' + (r.attente ? ', ' + r.attente + ' partiront à 9 h' : '') + (r.refuses && r.refuses.length ? ' · ' + r.refuses.length + ' non envoyée(s) : ' + r.refuses.map(function (x) { return x.raison; }).slice(0, 2).join(' ; ') : '');
        AMX.toast(t, r.refuses && r.refuses.length ? 'attention' : 'ok', 8000);
        delete self.choix[g.concession + '|' + g.type]; self.charger(true);
      });
    }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); self.charger(true); });
  };
  Vue.prototype.ecarter = function (g, choix) {
    var self = this, cles = g.propose.filter(function (x) { return choix[x.cle]; }).map(function (x) { return x.cle; });
    if (!cles.length) return;
    var raison = h('input.saisie', { type: 'text', placeholder: 'Ex. client mécontent, déjà contacté…', 'aria-label': 'Raison' });
    AMX.modale({ titre: 'Écarter ' + cles.length + ' client' + (cles.length > 1 ? 's' : '') + ' ?', proteger: false,
      corps: h('div', [h('p', { style: { margin: '0 0 8px', color: 'var(--encre-2)' }, text: 'Ils ne recevront pas de demande d\'avis pour cette livraison ou cette visite. Raison (facultative) :' }), raison]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Écarter', classe: 'primaire', action: function () {
        return AMX.post({ action: 'avisRelancesEcarter', compagnie: g.concession, type: g.type, cles: cles, raison: raison.value.trim() }, { secours: false }).then(function (r) {
          if (!r || r.ok === false) { AMX.toast((r && r.erreur) || PAS_A_JOUR, 'erreur'); return false; }
          AMX.toast(r.n + ' client(s) écarté(s)', 'ok'); delete self.choix[g.concession + '|' + g.type]; self.charger(true); return true;
        });
      } }] });
  };
  Vue.prototype.remettre = function (g, x) {
    var self = this;
    AMX.post({ action: 'avisRelancesRemettre', compagnie: g.concession, type: g.type, cles: [x.cle] }, { secours: false }).then(function (r) {
      if (!r || r.ok === false) throw new Error((r && r.erreur) || PAS_A_JOUR);
      delete self.choix[g.concession + '|' + g.type]; self.charger(true);
    }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };

  AMX.avisRelances = { charger: charger, compteur: compteur, peutVoir: peutVoir, vider: function () { cache = { d: null, quand: 0, cie: null }; } };
  AMX.section('avisRelances', { titre: 'Demandes d\'avis', icone: 'ok', ordre: 46,
    visible: peutVoir,
    monter: function (conteneur, ctx) { return new Vue(conteneur, ctx); } });
})();
