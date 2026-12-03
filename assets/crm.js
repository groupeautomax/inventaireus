/* ===========================================================================
   crm.js — Relance › CRM (3 déc. 2026), bloc 1 : les leads (Crm.gs).
   Reçus par courriel ADF ou ajoutés à la main ; doublons fusionnés par le serveur ; représentant, prochaine action, rendez-vous,
   issue reliée au Livre des ventes. Rien n'est envoyé : « Texto » et « Courriel » ouvrent l'appareil de la personne.
   ======================================================================== */
(function () {
  'use strict';
  var h = AMX.h, cache = { d: null, quand: 0, p: null };
  var STATUTS = { nouveau: ['Nouveau', 'bleu'], contacte: ['Contacté', 'ambre'], rdv: ['Rendez-vous', 'violet'], vendu: ['Vendu', 'vert'], perdu: ['Perdu', 'gris'], exclu: ['Exclu', 'gris'] };
  var RAISONS = { perdu: ['Acheté ailleurs', 'Pas de réponse', 'Prix', 'Financement refusé', 'Véhicule pas disponible', 'Plus intéressé', 'Autre'], exclu: ['Doublon', 'Pourriel', 'Service ou pièces', 'Mauvais numéro', 'Autre'] };
  /* 3 déc. (Maxime : « on ne va pas remplacer Traction tout de suite, on va l'observer ») : propriétaires seulement pour l'instant. */
  function peutVoir() { var p = AMX.session && AMX.session.perms; return !!(p && p.role === 'proprietaire'); }
  function charger(force) {
    if (!force && cache.d && Date.now() - cache.quand < (AMX.dureeCopie ? AMX.dureeCopie(60000) : 60000)) return Promise.resolve(cache.d);
    if (cache.p) return cache.p;
    cache.p = AMX.get({ crmLeads: 1 }, { secours: false, delai: 45000 }).then(function (d) {
      if (d && d.refuse) throw new Error(d.erreur || 'Non autorisé.');
      if (!d || !d.crm) throw new Error('Le script n\'est pas à jour — déployez Crm.gs.');
      cache.d = d; cache.quand = Date.now(); cache.p = null; if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre(); return d;
    }, function (e) { cache.p = null; throw e; });
    return cache.p;
  }
  function envoyer(b) { return AMX.post(Object.assign({ action: 'crmLead' }, b)).then(function (r) { if (!r || r.refuse || r.ok === false) throw new Error((r && r.erreur) || 'Refusé.'); if (!r.crm) throw new Error('Le script n\'est pas à jour — déployez Crm.gs.'); if (r.lead) poser(r.lead); return r; }); }
  function poser(l) { if (!cache.d) return; var i = cache.d.leads.findIndex(function (x) { return x.id === l.id; }); if (i >= 0) cache.d.leads[i] = l; else cache.d.leads.push(l); if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre(); }
  function auj() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function visibles() { var c = AMX.compagnieChoisie('inventaire'); return ((cache.d && cache.d.leads) || []).filter(function (l) { return !c || l.compagnie === c; }); }
  /* Ce qu'il y a à faire : '' = rien aujourd'hui. */
  function aFaire(l) {
    if (l.ferme) return '';
    if (!l.representant && cache.d.dirige) return 'À attribuer';
    if (l.statut === 'nouveau') return 'À contacter';
    if (l.statut === 'rdv' && l.rdvLe) { if (l.rdvLe.slice(0, 10) < auj()) return 'Rendez-vous passé : résultat ?'; if (l.rdvLe.slice(0, 10) === auj()) return 'Rendez-vous aujourd\'hui'; }
    if (l.prochaineLe && l.prochaineLe <= auj()) return l.prochaineQuoi || 'Relancer';
    if (!l.prochaineLe && !(l.statut === 'rdv' && l.rdvLe)) return 'Choisir la prochaine action';
    return '';
  }
  function compteur() { if (!cache.d) { if (peutVoir()) charger().catch(function () {}); return ''; } var n = visibles().filter(aFaire).length; return n ? String(n) : ''; }
  AMX.crm = { charger: charger, compteur: compteur, peutVoir: peutVoir, aFaire: function () { return visibles().filter(aFaire); }, enCache: function () { return cache.d; }, vider: function () { cache = { d: null, quand: 0, p: null }; } };

  function age(iso) { var m = Math.max(0, Math.round((Date.now() - AMX.dateDe(iso).getTime()) / 60000)); return m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' j'; }
  function tel(t) { return t ? t.slice(0, 3) + ' ' + t.slice(3, 6) + '-' + t.slice(6) : ''; }
  function puce(l) { var s = STATUTS[l.statut] || [l.statut, 'gris']; return h('span.badge.' + s[1], { text: s[0] }); }
  function css() {
    if (document.getElementById('css-crm')) return; var st = document.createElement('style'); st.id = 'css-crm';
    st.textContent = '.crm-barre{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 14px}.crm-barre input{flex:1 1 260px;min-width:0}.crm-liste{display:grid;gap:8px}' +
      '.crm-l{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) minmax(0,1fr) auto;gap:14px;align-items:center;padding:14px 16px;border:1px solid var(--ligne);border-radius:12px;background:#fff;cursor:pointer;text-align:left;width:100%;font:inherit;color:inherit}.crm-l:hover{border-color:var(--vert)}.crm-l.urgent{border-left:5px solid var(--rouge)}' +
      '.crm-l .n{font-weight:700;font-size:17px}.crm-l .s{color:var(--encre-3);font-size:14px;margin-top:2px}.crm-l .f{font-weight:600;color:var(--vert-fonce)}.crm-l.urgent .f{color:var(--rouge)}.crm-g{margin:18px 0 8px;font-size:16px}' +
      '.crm-contact{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.crm-champs{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px 14px;margin:8px 0 14px}.crm-info{background:var(--fond);border-radius:12px;padding:12px 14px;margin:8px 0;white-space:pre-wrap}.crm-j{list-style:none;padding:0;margin:6px 0}.crm-j li{padding:6px 0;border-bottom:1px solid var(--ligne)}' +
      '@media(max-width:720px){.crm-l{grid-template-columns:1fr auto}.crm-l>:nth-child(2),.crm-l>:nth-child(3){grid-column:1/-1}}';
    document.head.appendChild(st);
  }

  function Vue(c, ctx) {
    var self = this; css(); this.c = c; this.onglet = 'faire'; this.q = ''; this.rep = ''; this.demande = ctx && ctx.params && ctx.params.id;
    this.elCies = h('div.barre-cies'); this.elSeg = h('div.segment'); this.elListe = h('div'); this.elRep = h('span');
    this.inQ = h('input.saisie', { type: 'search', placeholder: 'Nom, téléphone, véhicule, source…', 'aria-label': 'Chercher un lead' }); this.inQ.addEventListener('input', function () { self.q = self.inQ.value; self.liste(); });
    c.appendChild(h('div.page', [h('div.entete-page', [h('div', [h('h1', 'CRM')]), h('div.actions', AMX.actionsEntete([
      h('button.btn', { type: 'button', text: 'Rafraîchir', onclick: function () { self.lire(true); } }), h('button.btn', { type: 'button', text: 'Lire les courriels maintenant', onclick: function () { envoyer({ op: 'relever' }).then(function (r) { AMX.toast(r.bilan.lus ? r.bilan.nouveaux + ' nouveau(x), ' + r.bilan.doublons + ' doublon(s)' : 'Aucun nouveau courriel', 'ok'); self.lire(true); }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); }); } }),
      h('button.btn', { type: 'button', text: 'Adresses de réception', onclick: function () { self.adresses(); } }), this.btn = h('button.btn.primaire', { type: 'button', text: '+ Nouveau lead', onclick: function () { self.nouveau(); } })], [this.btn]))]),
      this.elCies, h('div.crm-barre', [this.elSeg, this.inQ, this.elRep]), this.elListe]));
    this.surCie = function () { self.lire(false); }; document.addEventListener('amx:compagnie', this.surCie);
    this.minuterie = setInterval(function () { if (!document.hidden && !document.querySelector('.voile')) self.lire(true, true); }, 120000);
    this.lire(false);
  }
  Vue.prototype.demonter = function () { document.removeEventListener('amx:compagnie', this.surCie); clearInterval(this.minuterie); this.parti = true; };
  Vue.prototype.lire = function (force, muet) {
    var self = this; if (!cache.d) { AMX.vider(this.elListe); this.elListe.appendChild(AMX.chargeur('Les leads')); }
    return charger(force).then(function () { if (self.parti) return; self.rendre(); if (self.demande) { var l = cache.d.leads.find(function (x) { return x.id === self.demande; }); self.demande = ''; if (l) self.fiche(l); } })
      .catch(function (e) { if (self.parti || muet) return; if (cache.d) AMX.toast(AMX.erreurTexte(e), 'erreur'); else { AMX.vider(self.elListe); self.elListe.appendChild(h('div.vide', AMX.erreurTexte(e))); } });
  };
  Vue.prototype.rendre = function () {
    var self = this, l = visibles();
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: AMX.compagnieChoisie('inventaire'), onchange: function () { self.rendre(); } });
    AMX.vider(this.elSeg); [['faire', 'À faire', l.filter(aFaire).length], ['cours', 'En cours', l.filter(function (x) { return !x.ferme; }).length], ['fermes', 'Fermés', l.filter(function (x) { return x.ferme; }).length]].forEach(function (x) {
      self.elSeg.appendChild(h('button' + (self.onglet === x[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': String(self.onglet === x[0]), text: x[1] + ' (' + x[2] + ')', onclick: function () { self.onglet = x[0]; self.rendre(); } })); });
    AMX.vider(this.elRep);
    if (cache.d.dirige) { var noms = {}; l.forEach(function (x) { if (x.representant) noms[x.representant] = x.representantNom; }); var s = h('select.saisie', { 'aria-label': 'Représentant' }, [h('option', { value: '', text: 'Tous les représentants' })].concat(Object.keys(noms).map(function (k) { return h('option', { value: k, text: noms[k] }); }))); if (!noms[this.rep]) this.rep = ''; s.value = this.rep; s.onchange = function () { self.rep = s.value; self.liste(); }; this.elRep.appendChild(s); }
    this.liste();
  };
  Vue.prototype.liste = function () {
    var self = this, l = visibles().filter(function (x) { return (self.onglet === 'fermes' ? x.ferme : self.onglet === 'cours' ? !x.ferme : aFaire(x)) && (!self.rep || x.representant === self.rep) && AMX.correspond([x.nom, x.telephone, x.courriel, x.vehicule, x.vin, x.stock, x.source, x.representantNom, x.id], self.q); });
    l.sort(function (a, b) { return a.recuLe < b.recuLe ? 1 : -1; }); AMX.vider(this.elListe);
    if (!l.length) { this.elListe.appendChild(h('div.vide', self.onglet === 'faire' ? 'Rien à faire pour le moment.' : 'Aucun lead.')); return; }
    var groupes = {}; l.forEach(function (x) { var f = self.onglet !== 'faire' ? '' : /^(À attribuer|À contacter|Rendez-vous)/.test(aFaire(x)) ? aFaire(x) : x.prochaineLe ? 'À relancer' : aFaire(x); (groupes[f] = groupes[f] || []).push(x); });
    ['À contacter', 'À attribuer', 'Rendez-vous aujourd\'hui', 'Rendez-vous passé : résultat ?', 'À relancer', 'Choisir la prochaine action', ''].forEach(function (g) {
      if (!groupes[g]) return; if (g) self.elListe.appendChild(h('h2.crm-g', g + ' (' + groupes[g].length + ')'));
      self.elListe.appendChild(h('div.crm-liste', groupes[g].slice(0, 200).map(function (x) {
        var f = aFaire(x), urgent = x.statut === 'nouveau' && Date.now() - AMX.dateDe(x.recuLe).getTime() > 15 * 60000;
        return h('button.crm-l' + (urgent ? '.urgent' : ''), { type: 'button', onclick: function () { self.fiche(x); } }, [
          h('div', [h('div.n', x.nom || tel(x.telephone) || x.courriel || 'Lead à compléter'), h('div.s', (x.source || '—') + ' · il y a ' + age(x.recuLe) + (x.doublons ? ' · revenu ' + x.doublons + ' fois' : ''))]),
          h('div', [h('div', x.vehicule || 'Véhicule à préciser'), h('div.s', [x.stock ? '# ' + x.stock : '', x.echange ? 'échange : ' + x.echange : '', AMX.compagnieChoisie('inventaire') ? '' : (AMX.COMPAGNIES_TOUTES || {})[x.compagnie] || x.compagnie].filter(Boolean).join(' · '))]),
          h('div', [h('div.f', f || (x.prochaineLe ? x.prochaineQuoi + ' · ' + AMX.fmtDate(x.prochaineLe) : x.rdvLe ? 'Rendez-vous ' + AMX.fmtDate(x.rdvLe, true) : '')), h('div.s', x.representantNom || 'Sans représentant')]), puce(x)]);
      })));
    });
  };
  function champ(ins, cle, titre, val, o) { ins[cle] = h('input.saisie', Object.assign({ type: 'text', value: val || '', autocomplete: 'off' }, o || {})); return h('label.champ', [h('span', { text: titre }), ins[cle]]); }
  Vue.prototype.nouveau = function () {
    var self = this, ins = {}, cies = Object.keys(cache.d ? cache.d.adresses : {}); if (!cies.length) return;
    var s = h('select.saisie', cies.map(function (c) { return h('option', { value: c, text: (AMX.COMPAGNIES_TOUTES || {})[c] || c }); })); if (cies.indexOf(AMX.compagnieChoisie('inventaire')) >= 0) s.value = AMX.compagnieChoisie('inventaire');
    var avis = h('div'), envoi = false;
    AMX.modale({ titre: 'Nouveau lead', corps: h('div', [h('div.crm-champs', [cies.length > 1 ? h('label.champ', [h('span', 'Concession'), s]) : null, champ(ins, 'nom', 'Nom du client'), champ(ins, 'telephone', 'Téléphone', '', { type: 'tel' }), champ(ins, 'courriel', 'Courriel', '', { type: 'email' }), champ(ins, 'vehicule', 'Véhicule voulu'), champ(ins, 'echange', 'Échange (véhicule ou NIV)'), champ(ins, 'source', 'Source', '', { placeholder: 'Téléphone, visite…' }), champ(ins, 'message', 'Note')]), avis]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Ajouter', classe: 'primaire', action: function (fermer) {
        if (envoi) return false; envoi = true; var b = { op: 'creer', compagnie: s.value }; Object.keys(ins).forEach(function (k) { b[k] = ins[k].value.trim(); });
        envoyer(b).then(function (r) { fermer(); AMX.toast(r.doublon ? 'Ce client avait déjà un lead : réuni dans sa fiche' : 'Lead ajouté', 'ok'); self.rendre(); self.fiche(r.lead); }).catch(function (e) { envoi = false; avis.textContent = AMX.erreurTexte(e); avis.style.color = 'var(--rouge)'; }); return false;
      } }] });
  };
  Vue.prototype.adresses = function () {
    AMX.modale({ titre: 'Adresses de réception des leads', corps: h('div', [h('p', 'À ajouter en copie chez chaque source (D2C, GM, CarGurus, Trader…), en format ADF. Traction continue de recevoir les siens.')].concat(Object.keys(cache.d.adresses).filter(function (c) { return cache.d.adresses[c]; }).map(function (c) {
      return h('div.crm-barre', [h('b', (AMX.COMPAGNIES_TOUTES || {})[c] || c), h('span', cache.d.adresses[c]), h('button.btn.petit', { type: 'button', text: 'Copier', onclick: function () { AMX.copier(cache.d.adresses[c], 'Adresse copiée'); } })]); }))) });
  };
  Vue.prototype.fiche = function (l0) {
    var self = this, corps = h('div'), occupe = false, m;
    var agir = function (b) { if (occupe) return Promise.resolve(); occupe = true; return envoyer(Object.assign({ op: 'modifier', id: l0.id }, b)).then(function (r) { l0 = r.lead; occupe = false; AMX.toast('Enregistré', 'ok'); dessiner(); if (!self.parti) self.rendre(); }).catch(function (e) { occupe = false; AMX.toast(AMX.erreurTexte(e), 'erreur'); }); };
    var demander = function (titre, contenu, ok) { AMX.modale({ titre: titre, corps: contenu, boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function (fermer) { ok(fermer); return false; } }] }); };
    var raison = function (st) { var s = h('select.saisie', RAISONS[st].map(function (r) { return h('option', { value: r, text: r }); })); demander(st === 'perdu' ? 'Pourquoi perdu ?' : 'Pourquoi exclu ?', s, function (f) { f(); agir({ statut: st, raison: s.value }); }); };
    var rdv = function () { var d = h('input.saisie', { type: 'datetime-local', value: l0.rdvLe || '' }); demander('Rendez-vous', d, function (f) { if (!d.value) return; f(); agir({ statut: 'rdv', rdvLe: d.value.slice(0, 16) }); }); };
    var vendu = function () {
      var z = h('div', AMX.chargeur('Recherche dans le Livre des ventes', { compact: true })), choix = ''; demander('Vendu', z, function (f) { f(); agir({ statut: 'vendu', venteId: choix }); });
      envoyer({ op: 'ventes', id: l0.id }).then(function (r) { AMX.vider(z); if (!r.ventes.length) { z.appendChild(h('p', 'Aucune vente de ce client au Livre des ventes pour le moment.')); return; }
        z.appendChild(h('p', 'Est-ce cette vente ?')); r.ventes.forEach(function (v, i) { var ra = h('input', { type: 'radio', name: 'crm-v', value: v.id }); ra.onchange = function () { choix = v.id; }; if (i === 0 && r.ventes.length === 1) { ra.checked = true; choix = v.id; } z.appendChild(h('label.case', [ra, h('span', ' ' + [v.id, v.client, v.vehicule, v.stock ? '# ' + v.stock : '', v.date, v.conseiller].filter(Boolean).join(' · '))])); });
      }).catch(function (e) { AMX.vider(z); z.appendChild(h('p', AMX.erreurTexte(e))); });
    };
    var dessiner = function () {
      var l = l0, ins = {}; AMX.vider(corps);
      corps.appendChild(h('div', [puce(l), ' ', h('b', l.vehicule || 'Véhicule à préciser'), h('span.doux', ' ' + [l.stock ? '# ' + l.stock : '', l.etat, l.source, 'reçu ' + AMX.fmtDate(l.recuLe, true), l.id].filter(Boolean).join(' · '))]));
      corps.appendChild(h('div.crm-contact', [l.telephone ? h('a.btn.primaire', { href: 'tel:+1' + l.telephone, text: 'Appeler ' + tel(l.telephone) }) : null, l.telephone ? h('a.btn', { href: 'sms:+1' + l.telephone, text: 'Texto' }) : null, l.courriel ? h('a.btn', { href: 'mailto:' + l.courriel, text: 'Courriel' }) : null]));
      if (l.message) corps.appendChild(h('div.crm-info', { text: l.message }));
      if (l.ferme) corps.appendChild(h('div.crm-contact', [h('span', (STATUTS[l.statut] || [''])[0] + (l.raison ? ' : ' + l.raison : '') + (l.venteId ? ' : ' + l.venteId : '')), l.venteId ? h('a.btn', { href: '#/vente/ventes?id=' + l.venteId, text: 'Ouvrir la vente', onclick: function () { m.fermer(); } }) : null, h('button.btn', { type: 'button', text: 'Rouvrir', onclick: function () { agir({ statut: 'nouveau' }); } })]));
      else corps.appendChild(h('div.crm-contact', [l.statut === 'nouveau' ? h('button.btn.primaire', { type: 'button', text: 'Client contacté', onclick: function () { agir({ statut: 'contacte' }); } }) : null, h('button.btn', { type: 'button', text: l.statut === 'rdv' ? 'Changer le rendez-vous' : 'Rendez-vous', onclick: rdv }), h('button.btn', { type: 'button', text: 'Vendu', onclick: vendu }), h('button.btn', { type: 'button', text: 'Perdu', onclick: function () { raison('perdu'); } }), h('button.btn', { type: 'button', text: 'Exclure', onclick: function () { raison('exclu'); } }), AMX.evalDemandes && AMX.evalDemandes.demander ? h('button.btn', { type: 'button', text: 'Demander une évaluation', onclick: function () { AMX.evalDemandes.demander({ compagnie: l.compagnie, client: l.nom, telephone: l.telephone, vin: (/\b[A-HJ-NPR-Z0-9]{17}\b/i.exec(l.echange || '') || [''])[0].toUpperCase(), note: l.echange ? 'Échange : ' + l.echange : '' }); } }) : null]));
      if (l.rdvLe && !l.ferme) corps.appendChild(h('p', [h('b', 'Rendez-vous : '), AMX.fmtDate(l.rdvLe, true)]));
      var champs = [];
      if (cache.d.dirige) { var reps = (cache.d.reps[l.compagnie] || []), s = h('select.saisie', [h('option', { value: '', text: 'À attribuer' })].concat(reps.map(function (r) { return h('option', { value: r.courriel, text: r.nom }); }))); if (l.representant && !reps.some(function (r) { return r.courriel === l.representant; })) s.appendChild(h('option', { value: l.representant, text: l.representantNom || l.representant })); s.value = l.representant; s.onchange = function () { agir({ representant: s.value }); }; champs.push(h('label.champ', [h('span', 'Représentant'), s])); }
      if (!l.ferme) { champs.push(champ(ins, 'quoi', 'Prochaine action', l.prochaineQuoi, { placeholder: 'Rappeler, envoyer des photos…' }), champ(ins, 'le', 'Le', l.prochaineLe, { type: 'date', min: auj() })); champs.push(h('label.champ', [h('span', { text: ' ' }), h('button.btn', { type: 'button', text: 'Enregistrer l\'action', onclick: function () { if (!ins.le.value) { ins.le.focus(); return; } agir({ prochaineLe: ins.le.value, prochaineQuoi: ins.quoi.value.trim() || 'Relancer' }); } })])); }
      corps.appendChild(h('div.crm-champs', champs));
      var note = h('input.saisie', { type: 'text', placeholder: 'Ajouter une note' }); corps.appendChild(h('div.crm-barre', [note, h('button.btn', { type: 'button', text: 'Ajouter', onclick: function () { if (note.value.trim()) agir({ note: note.value.trim() }); } })]));
      var d = h('details', [h('summary', 'Corriger le client ou le véhicule')]), q = {}; d.appendChild(h('div.crm-champs', [champ(q, 'nom', 'Nom', l.nom), champ(q, 'telephone', 'Téléphone', tel(l.telephone)), champ(q, 'courriel', 'Courriel', l.courriel), champ(q, 'vehicule', 'Véhicule voulu', l.vehicule), champ(q, 'echange', 'Échange', l.echange)]));
      d.appendChild(h('button.btn', { type: 'button', text: 'Enregistrer', onclick: function () { var b = {}; Object.keys(q).forEach(function (k) { b[k] = q[k].value.trim(); }); agir(b); } })); corps.appendChild(d);
      corps.appendChild(h('ul.crm-j', l.journal.slice().reverse().map(function (j) { return h('li', [h('div', j.quoi), h('div.doux', AMX.fmtDate(j.le, true) + (j.par ? ' · ' + j.par : ''))]); })));
    };
    dessiner(); m = AMX.modale({ titre: l0.nom || 'Lead à compléter', corps: corps, large: true, proteger: false });
  };
  AMX.section('crm', { titre: 'CRM', icone: 'relance', ordre: 24, visible: peutVoir, onglets: [{ id: 'liste', titre: 'CRM', compteur: compteur }], monter: function (c, ctx) { return new Vue(c, ctx); } });
})();
