/* =====================================================================================================
   lmb-dossiers.js — Location LMB › Dossiers papier (15 déc. 2026)
   Maxime : « un onglet qui conserve tous les dossiers papier pour qu'on puisse les consulter n'importe quand ».
   Un dossier par location (active, terminée, vendue) + « Papiers généraux » + dossiers créés à la main. Papiers : PDF
   ou photos ; plusieurs photos prises d'un coup = un seul PDF. Les contrats signés en ligne y sont aussi.
   Serveur : LmbDossiers.gs (POST lmbSources, op dossier*). Aucune copie des papiers n'est gardée dans le navigateur.
   ===================================================================================================== */
(function () {
  'use strict';
  if (!AMX.lmb || !AMX.lmb.Vue) return;
  var h = AMX.h, Vue = AMX.lmb.Vue, O = AMX.lmb.outils;
  var cache = { d: null, enCours: null };
  var MAX = 15 * 1024 * 1024, PAR_PAGE = 60;
  var viderAvant = AMX.lmb.vider; AMX.lmb.vider = function () { cache = { d: null, enCours: null }; return viderAvant.apply(this, arguments); };

  var st = document.createElement('style'); st.textContent = [
    '.lmbf { display: flex; align-items: center; gap: 12px; border-top: 1px solid var(--ligne); padding-right: 14px; }',
    '.lmbf:first-child { border-top: 0; }',
    '.lmbf.complet { background: var(--vert-bg); box-shadow: inset 5px 0 0 var(--vert); } .lmbf .puce.complet { background: var(--vert); color: #fff; } .lmbf-fini { background: var(--vert-bg); border-left: 5px solid var(--vert); border-radius: 6px; padding: 9px 12px; margin: 0 0 10px; font-weight: 600; }',
    '.lmbf-ouvrir { flex: 1; min-width: 0; text-align: left; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; padding: 12px 16px; display: grid; gap: 3px; }',
    '.lmbf-ouvrir:hover { background: var(--carte-2, var(--ligne)); }',
    '.lmbf-ouvrir span { font-size: 13px; color: var(--encre-2); overflow-wrap: anywhere; }',
    '.lmbf-puces { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 3px; }',
    '.lmbf-docs { list-style: none; margin: 0; padding: 0; } .lmbf-docs li { display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; padding: 11px 0; border-top: 1px solid var(--ligne); } .lmbf-docs li:first-child { border-top: 0; }',
    '.lmbf-docs .g { flex: 1 1 220px; min-width: 0; display: grid; gap: 2px; overflow-wrap: anywhere; } .lmbf-docs .g span { font-size: 13px; color: var(--encre-2); } .lmbf-docs .d { display: flex; gap: 6px; flex-wrap: wrap; }',
    '.lmbf-form .champ { display: grid; gap: 4px; margin: 0 0 12px; }',
    '.lmbf-choix { display: flex; gap: 8px; flex-wrap: wrap; margin: 4px 0 8px; } .lmbf-fichiers { font-size: 13px; margin: 0 0 10px; overflow-wrap: anywhere; }'
  ].join('\n'); document.head.appendChild(st);

  /* ------------------------------------------------------------------------------- données */
  function charger(force) {
    if (cache.enCours) return cache.enCours;
    if (cache.d && !force) return Promise.resolve(cache.d);
    var ici = cache;
    ici.enCours = O.envoyer({ op: 'dossierListe' }, 60000).then(function (r) { ici.enCours = null; if (!r.dossiers) throw new Error('Le script n\'est pas à jour — déployez LmbDossiers.gs.'); ici.d = r; return r; }, function (e) { ici.enCours = null; throw e; });
    return ici.enCours;
  }
  function poser(p) { if (!cache.d || !p) return; var l = cache.d.papiers, i = l.findIndex(function (x) { return x.id === p.id; }); if (i >= 0) l[i] = p; else l.push(p); }
  function net(x, n) { return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, n); }
  function cleLigne(l) { var f = l.f; return f.baseId ? 'L:' + f.baseId : (net(f.vin, 17) || net(f.stock, 20) ? 'V:' + net(f.vin, 17) + ':' + net(f.stock, 20) : ''); }
  /* Tous les dossiers : les locations connues, puis ceux qui n'ont plus (ou jamais eu) de ligne mais ont des papiers. */
  function dossiers(vue) {
    var par = {}, d = cache.d;
    var mettre = function (cle, o) { if (!par[cle]) par[cle] = Object.assign({ cle: cle, docs: [], retires: [], signes: [], attente: [], clientCle: '', mots: [] }, o); return par[cle]; };
    mettre('G:general', { titre: 'Papiers généraux de LMB', client: '', etat: 'general', de: {} });
    ['flotte', 'vendus'].forEach(function (t) { vue.sources(t).forEach(function (s) { (s.lignes || []).forEach(function (l) {
      var f = l.f, cle = cleLigne(l); if (!cle || !(f.modele || f.loueA)) return;
      mettre(cle, { titre: [f.stock, f.modele].filter(Boolean).join(' · ') || f.vin, client: f.loueA || '', clientCle: f._clientCle || '', etat: f._actif ? 'active' : 'finie', date: f.contrat || '', ligne: l, mots: l.c, de: { client: f.loueA || '', vehicule: f.modele || '', vin: net(f.vin, 17), stock: f.stock || '' } });
    }); }); });
    d.papiers.forEach(function (p) {
      var x = p.de || {}, o = par[p.cle] || mettre(p.cle, { titre: [x.stock, x.vehicule].filter(Boolean).join(' · ') || x.client || 'Dossier', client: x.client || '', etat: 'finie', de: x, mots: [x.client, x.vehicule, x.vin, x.stock], date: p.date });
      (p.retire ? o.retires : o.docs).push(p);
    });
    d.signes.concat(d.attente || []).forEach(function (c) { var cle = c.locId ? 'L:' + c.locId : 'C:' + c.id, o = par[cle] || mettre(cle, { titre: c.vehicule || c.id, client: c.nom, etat: 'finie', de: { client: c.nom, vehicule: c.vehicule }, mots: [c.nom, c.vehicule], date: String(c.signeLe || c.envoyeLe).slice(0, 10) }); (c.signe === false ? o.attente : o.signes).push(c); });
    return Object.keys(par).map(function (k) {
      var o = par[k];
      /* Un envoi resté sans signature ne compte plus quand le même contrat a été signé après pour la même location. */
      o.attente.forEach(function (c) { c.remplace = (o.signes.filter(function (x) { return x.type === c.type && String(x.signeLe) > String(c.envoyeLe); })[0] || {}).id || ''; });
      o.remplaces = o.attente.filter(function (c) { return c.remplace; }); o.attente = o.attente.filter(function (c) { return !c.remplace; });
      /* Vert (Maxime, 15 déc. : « mettre en vert quand le dossier est terminé et signé ») : un contrat signé en ligne ou un contrat papier, et rien en attente de signature. */
      o.complet = !o.attente.length && (o.signes.some(function (c) { return c.type !== 'dpa'; }) || o.docs.some(function (p) { return p.type === 'contrat' || p.type === 'dossier'; }));
      return o;
    });
  }
  function nb(o) { return o.docs.length + o.signes.length; }
  function genre(t) { return (cache.d && cache.d.types[t]) || t; }
  function nomSigne(c) { return c.type === 'dpa' ? 'Adhésion au prélèvement' : 'Contrat ' + (c.type === 'long' ? 'long terme' : 'court terme'); }

  /* ------------------------------------------------------------------------------- la liste */
  Vue.prototype.rendreDossiers = function () {
    var self = this;
    AMX.vider(this.elPastilles); AMX.vider(this.elKpis); AMX.vider(this.elPortee); AMX.vider(this.elCorps);
    if (!cache.d) {
      this.elCorps.appendChild(AMX.chargeur('Dossiers papier'));
      charger().then(function () { if (!self.detruit && self.vue === 'dossiers') self.rendreDossiers(); }, function (e) { if (self.detruit || self.vue !== 'dossiers') return; AMX.vider(self.elCorps); self.elCorps.appendChild(h('div.lmb-vide', [AMX.erreurTexte(e), ' ', h('button.btn.petit', { type: 'button', text: 'Réessayer', onclick: function () { self.rendreDossiers(); } })])); });
      return;
    }
    var filtre = this.filtres.dossier || 'actives', q = this.q, tous = dossiers(this);
    var garde = { actives: function (o) { return o.etat === 'active'; }, avec: function (o) { return nb(o) + o.attente.length > 0; }, sans: function (o) { return o.etat === 'active' && !nb(o); }, tous: function () { return true; } };
    var base = tous.filter(function (o) { return (!self.client || o.clientCle === self.client) && AMX.correspond(o.mots.concat([o.titre, o.client, o.etat === 'general' ? 'papiers généraux' : '']).concat(o.docs.map(function (p) { return genre(p.type) + ' ' + p.note + ' ' + p.nom; })), q); });
    /* Une recherche fouille tous les dossiers, terminés et vendus compris. */
    if (q.trim() && !this.filtres.dossier) filtre = 'tous';
    [['actives', 'Locations actives'], ['sans', 'Actives sans papier'], ['avec', 'Avec papiers'], ['tous', 'Tous']].forEach(function (x) {
      self.elPastilles.appendChild(h('button' + (filtre === x[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': filtre === x[0] ? 'true' : 'false', text: x[1] + ' ' + AMX.fmtNombre(base.filter(garde[x[0]]).length), onclick: function () { self.filtres.dossier = x[0]; self.nDossiers = PAR_PAGE; self.rendreDossiers(); } }));
    });
    this.elPortee.appendChild(h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '0 0 12px' } }, [
      h('button.btn.primaire#lmbf-ajouter', { type: 'button', text: '+ Ajouter des papiers', onclick: function () { self.ajouterPapiers(null); } }),
      h('button.btn', { type: 'button', text: 'Nouveau dossier (vieille location)', onclick: function () { self.ajouterPapiers({ cle: 'N:' + Date.now(), titre: '', client: '', de: {}, aCreer: true }); } })]));
    var ordre = { general: 0, active: 1, finie: 2 };
    var liste = base.filter(garde[filtre]).sort(function (a, b) { return ordre[a.etat] - ordre[b.etat] || String(a.client).localeCompare(String(b.client), 'fr') || String(a.titre).localeCompare(String(b.titre), 'fr', { numeric: true }); });
    if (!liste.length) { this.elCorps.appendChild(h('div.lmb-vide', { text: filtre === 'sans' ? 'Toutes les locations actives ont au moins un papier.' : 'Aucun dossier.' })); return; }
    var max = this.nDossiers || PAR_PAGE;
    this.elCorps.appendChild(h('div.carte', liste.slice(0, max).map(function (o) {
      var n = nb(o), genres = {}; o.docs.forEach(function (p) { genres[genre(p.type)] = (genres[genre(p.type)] || 0) + 1; }); if (o.signes.length) genres['Signé en ligne'] = o.signes.length;
      return h('div.lmbf' + (o.complet ? '.complet' : ''), [h('button.lmbf-ouvrir', { type: 'button', onclick: function () { self.ouvrirDossier(o.cle); } }, [
        h('b', { text: o.titre }), h('span', { text: [o.client, o.date ? O.dateCourte(o.date) : '', o.etat === 'finie' ? 'terminée ou vendue' : ''].filter(Boolean).join(' · ') || 'Assurances, permis de la compagnie, ententes…' }),
        n || o.attente.length ? h('span.lmbf-puces', (o.complet ? [h('span.puce.complet', { text: '✓ Terminé et signé' })] : []).concat(Object.keys(genres).map(function (g) { return h('span.puce.ok', { text: g + (genres[g] > 1 ? ' ×' + genres[g] : '') }); }).concat(o.attente.length ? [h('span.puce.attention', { text: 'Pas signé' + (o.attente.length > 1 ? ' ×' + o.attente.length : '') })] : []))) : h('span.lmbf-puces', [h('span.puce' + (o.etat === 'active' ? '.attention' : ''), { text: 'Aucun papier' })])
      ]), h('button.btn.petit', { type: 'button', text: '+ Ajouter', 'aria-label': 'Ajouter des papiers à ' + o.titre, onclick: function () { self.ajouterPapiers(o); } })]);
    })));
    if (liste.length > max) this.elCorps.appendChild(h('p', { style: { textAlign: 'center' } }, [h('button.btn', { type: 'button', text: 'Voir les suivants (' + AMX.fmtNombre(liste.length - max) + ')', onclick: function () { self.nDossiers = max + PAR_PAGE * 2; self.rendreDossiers(); } })]));
  };

  /* ------------------------------------------------------------------------------- un dossier */
  function ouvrirFichier(promesse, telecharger) {
    var w = telecharger ? null : window.open('', '_blank');
    return promesse.then(function (r) {
      var b64 = r.base64 || r.pdf, mime = r.mime || 'application/pdf'; if (!b64) throw new Error('Fichier introuvable.');
      if (telecharger) { AMX.telechargerBase64(b64, r.nom, mime); return; }
      var b = atob(b64), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
      var u = URL.createObjectURL(new Blob([o], { type: mime })); if (w) w.location = u; else AMX.telechargerBase64(b64, r.nom, mime);
      setTimeout(function () { URL.revokeObjectURL(u); }, 600000);
    }).catch(function (e) { if (w) w.close(); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  }
  Vue.prototype.ouvrirDossier = function (cle) {
    var self = this, corps = h('div'), m;
    var trouver = function () { return dossiers(self).filter(function (x) { return x.cle === cle; })[0]; };
    var dessiner = function () {
      var o = trouver(); AMX.vider(corps); if (!o) return;
      corps.appendChild(h('p.doux', { text: [o.client, o.de.vin ? 'NIV ' + o.de.vin : '', pl(nb(o), 'papier'), o.attente.length ? o.attente.length + ' pas signé' + (o.attente.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') }));
      if (o.complet) corps.appendChild(h('div.lmbf-fini', { text: '✓ Dossier terminé et signé' }));
      var lignes = o.signes.concat(o.attente, o.remplaces).map(function (c) {
        return { tri: c.signeLe || c.envoyeLe, el: h('li', [h('div.g', [h('b', { text: nomSigne(c) }), h('span', { text: (c.signe === false ? 'Envoyé le ' + O.dateCourte(String(c.envoyeLe).slice(0, 10)) : 'Signé en ligne le ' + O.dateCourte(String(c.signeLe).slice(0, 10))) + ' · ' + c.id }), c.remplace ? h('span', { text: 'Pas signé, remplacé par ' + c.remplace }) : c.signe === false ? h('span', [h('span.puce.attention', { text: 'Pas signé' })]) : null]), h('div.d', [
          h('button.btn.petit.primaire', { type: 'button', text: 'Ouvrir', onclick: function () { ouvrirFichier(O.envoyer({ op: 'contratPdf', id: c.id })); } }), h('button.btn.petit', { type: 'button', text: 'Télécharger', onclick: function () { ouvrirFichier(O.envoyer({ op: 'contratPdf', id: c.id }), true); } })])]) };
      }).concat(o.docs.map(function (p) { return { tri: p.date || p.le, el: ligne(p) }; })).sort(function (a, b) { return String(a.tri) < String(b.tri) ? 1 : -1; });
      corps.appendChild(lignes.length ? h('ul.lmbf-docs', lignes.map(function (x) { return x.el; })) : h('div.lmb-vide', { text: 'Aucun papier dans ce dossier.' }));
      if (o.retires.length) corps.appendChild(h('details', { style: { marginTop: '12px' } }, [h('summary', { text: 'Papiers retirés (' + o.retires.length + ')' }), h('ul.lmbf-docs', o.retires.map(ligne))]));
    };
    var changer = function (b) { return O.envoyer(Object.assign({ op: 'dossierModifier' }, b)).then(function (r) { poser(r.papier); dessiner(); if (self.vue === 'dossiers') self.rendreDossiers(); return true; }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; }); };
    var ligne = function (p) {
      var meta = [p.date ? 'du ' + O.dateCourte(p.date) : '', p.pages > 1 ? p.pages + ' pages' : '', 'ajouté le ' + O.dateCourte(String(p.le).slice(0, 10)) + (p.par ? ' par ' + p.par.split('@')[0] : '')].filter(Boolean).join(' · ');
      return h('li', [h('div.g', [h('b', { text: genre(p.type) }), p.note ? h('span', { text: p.note }) : null, h('span', { text: meta })]), h('div.d', [
        h('button.btn.petit.primaire', { type: 'button', text: 'Ouvrir', onclick: function () { ouvrirFichier(O.envoyer({ op: 'dossierLire', id: p.id })); } }),
        h('button.btn.petit', { type: 'button', text: 'Télécharger', onclick: function () { ouvrirFichier(O.envoyer({ op: 'dossierLire', id: p.id }), true); } }),
        p.retire ? h('button.btn.petit', { type: 'button', text: 'Remettre', onclick: function () { changer({ id: p.id, remettre: true }); } }) : h('button.btn.petit.fantome', { type: 'button', text: 'Modifier', onclick: function () { modifier(p); } })])]);
    };
    var modifier = function (p) {
      var t = choixGenre(p.type), dt = h('input.saisie', { type: 'date', value: p.date }), n = h('input.saisie', { type: 'text', maxlength: '200', value: p.note });
      AMX.modale({ titre: 'Modifier le papier', corps: h('div.lmbf-form', [champ('Genre de papier', t), champ('Date du papier', dt), champ('Note', n)]), boutons: [
        { texte: 'Retirer du dossier', action: function () { return AMX.confirmer('Retirer ce papier ?', 'Il reste gardé dans « Papiers retirés » : vous pourrez le remettre.').then(function (oui) { return oui ? changer({ id: p.id, retirer: true }) : false; }); } },
        { texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () { return changer({ id: p.id, type: t.value, date: dt.value, note: n.value.trim() }); } }] });
    };
    var montrer = function () {
      var o = trouver(); if (!o) { AMX.toast('Dossier introuvable.', 'attention'); return; }
      dessiner();
      m = AMX.modale({ titre: o.titre, corps: corps, large: true, proteger: false, boutons: [{ texte: 'Fermer' }, { texte: '+ Ajouter des papiers', classe: 'primaire', action: function () { self.ajouterPapiers(trouver(), dessiner); return false; } }] });
    };
    if (cache.d) montrer(); else charger().then(montrer, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };
  Vue.prototype.papiersDe = function (l) { var c = cleLigne(l); if (c) this.ouvrirDossier(c); else AMX.toast('Cette ligne n\'a ni NIV ni # stock.', 'attention'); };
  function pl(n, s) { return n + ' ' + s + (n > 1 ? 's' : ''); }
  function champ(t, el) { return h('label.champ', [h('span', { text: t }), el]); }
  function choixGenre(v) { var ty = cache.d.types; return h('select.saisie', [h('option', { value: '', text: 'Choisir…' })].concat(Object.keys(ty).map(function (k) { return h('option', { value: k, text: ty[k], selected: k === v ? true : undefined }); }))); }

  /* ------------------------------------------------------------------------------- ajouter */
  function octetsB64(u) { var s = '', i; for (i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
  function lireOctets(f) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(new Uint8Array(r.result)); }; r.onerror = function () { ko(new Error('Lecture impossible : ' + f.name)); }; r.readAsArrayBuffer(f); }); }
  /* Une photo → JPEG de 2 000 px au plus, droite (l'orientation du téléphone est appliquée par le navigateur). */
  function photo(f) {
    return new Promise(function (ok, ko) {
      var u = URL.createObjectURL(f), im = new Image();
      im.onerror = function () { URL.revokeObjectURL(u); ko(new Error('Photo illisible : ' + f.name + '. Utilisez un PDF, un JPEG ou un PNG.')); };
      im.onload = function () {
        var k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        c.toBlob(function (b) { if (!b) { ko(new Error('Photo illisible : ' + f.name)); return; } lireOctets(b).then(function (o) { ok({ o: o, l: c.width, h: c.height }); }, ko); }, 'image/jpeg', 0.82);
      };
      im.src = u;
    });
  }
  /* Photos → un PDF format lettre, une photo par page (JPEG tel quel, DCTDecode). */
  function pdfDePhotos(ph) {
    var morceaux = [], taille = 0, pos = [], enc = new TextEncoder();
    var put = function (x) { var u = typeof x === 'string' ? enc.encode(x) : x; morceaux.push(u); taille += u.length; };
    var objet = function (n, t, flux) { pos[n] = taille; put(n + ' 0 obj\n' + t); if (flux) { put('\nstream\n'); put(flux); put('\nendstream'); } put('\nendobj\n'); };
    put('%PDF-1.4\n');
    objet(1, '<< /Type /Catalog /Pages 2 0 R >>');
    objet(2, '<< /Type /Pages /Count ' + ph.length + ' /Kids [' + ph.map(function (p, i) { return (3 + i * 3) + ' 0 R'; }).join(' ') + '] >>');
    ph.forEach(function (p, i) {
      var n = 3 + i * 3, pay = p.l > p.h, L = pay ? 792 : 612, H = pay ? 612 : 792, k = Math.min((L - 24) / p.l, (H - 24) / p.h), w = p.l * k, t = p.h * k;
      var c = enc.encode('q ' + w.toFixed(2) + ' 0 0 ' + t.toFixed(2) + ' ' + ((L - w) / 2).toFixed(2) + ' ' + ((H - t) / 2).toFixed(2) + ' cm /P Do Q');
      objet(n, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + L + ' ' + H + '] /Resources << /XObject << /P ' + (n + 1) + ' 0 R >> >> /Contents ' + (n + 2) + ' 0 R >>');
      objet(n + 1, '<< /Type /XObject /Subtype /Image /Width ' + p.l + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.o.length + ' >>', p.o);
      objet(n + 2, '<< /Length ' + c.length + ' >>', c);
    });
    var x = taille, N = 3 + ph.length * 3, t = 'xref\n0 ' + N + '\n0000000000 65535 f \n'; for (var i = 1; i < N; i++) t += ('0000000000' + pos[i]).slice(-10) + ' 00000 n \n';
    put(t + 'trailer\n<< /Size ' + N + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF');
    var out = new Uint8Array(taille), a = 0; morceaux.forEach(function (m) { out.set(m, a); a += m.length; }); return out;
  }
  AMX.lmb.pdfDePhotos = pdfDePhotos;
  Vue.prototype.ajouterPapiers = function (o, apres) {
    var self = this;
    if (!cache.d) { charger().then(function () { self.ajouterPapiers(o, apres); }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); }); return; }
    var fichiers = [], tous = dossiers(this), selDossier = null, inClient, inVeh, inVin, inStock, envoi = false, faits = {};
    var parNom = {}, nomDe = function (x) { return [x.titre, x.client].filter(Boolean).join(' — ') + (x.etat === 'finie' ? ' (terminée)' : ''); };
    var haut = [];
    if (o && o.aCreer) {
      inClient = h('input.saisie', { type: 'text', maxlength: '80' }); inVeh = h('input.saisie', { type: 'text', maxlength: '80', placeholder: 'Ex. : GMC Sierra 1500 2021' }); inVin = h('input.saisie', { type: 'text', maxlength: '17' }); inStock = h('input.saisie', { type: 'text', maxlength: '20' });
      haut = [champ('Client', inClient), champ('Véhicule', inVeh), champ('NIV (si connu)', inVin), champ('# stock (si connu)', inStock)];
    } else if (!o) {
      tous.forEach(function (x) { var n = nomDe(x), k = n, i = 2; while (parNom[k]) k = n + ' · ' + i++; parNom[k] = x; });
      selDossier = h('input.saisie', { type: 'text', list: 'lmbf-dossiers', placeholder: 'Tapez le client, le # stock ou le véhicule', autocomplete: 'off' });
      haut = [champ('Dossier', selDossier), h('datalist', { id: 'lmbf-dossiers' }, Object.keys(parNom).map(function (k) { return h('option', { value: k }); }))];
    }
    var elF = h('div.lmbf-fichiers', { 'aria-live': 'polite' }), t = choixGenre(''), dt = h('input.saisie', { type: 'date' }), note = h('input.saisie', { type: 'text', maxlength: '200', placeholder: 'Facultatif' });
    var dessinerF = function () { AMX.vider(elF); elF.appendChild(h('span', { text: fichiers.length ? fichiers.map(function (f) { return f.name; }).join(', ') : 'Aucun fichier choisi.' })); if (fichiers.length) { elF.appendChild(document.createTextNode(' ')); elF.appendChild(h('button.btn.petit.fantome', { type: 'button', text: 'Vider', onclick: function () { fichiers = []; faits = {}; dessinerF(); } })); } };
    var entree = function (attr) { var i = h('input', Object.assign({ type: 'file', hidden: true }, attr)); i.addEventListener('change', function () { fichiers = fichiers.concat([].slice.call(i.files)); i.value = ''; dessinerF(); }); return i; };
    var iF = entree({ accept: 'application/pdf,image/*', multiple: true, id: 'lmbf-fichiers' }), iP = entree({ accept: 'image/*', capture: 'environment', id: 'lmbf-photo' });
    dessinerF();
    AMX.modale({ titre: o && o.aCreer ? 'Nouveau dossier' : 'Ajouter des papiers' + (o ? ' — ' + o.titre : ''), large: true, corps: h('div.lmbf-form', haut.concat([
      h('div.lmbf-choix', [h('button.btn', { type: 'button', text: 'Choisir des fichiers', onclick: function () { iF.click(); } }), h('button.btn', { type: 'button', text: 'Prendre une photo', onclick: function () { iP.click(); } }), iF, iP]),
      elF, h('p.doux', { text: 'PDF ou photos. Plusieurs photos ajoutées ensemble deviennent un seul document, une page par photo.' }),
      champ('Genre de papier', t), champ('Date du papier (facultatif)', dt), champ('Note', note)])),
      boutons: [{ texte: 'Annuler' }, { texte: 'Garder au dossier', classe: 'primaire', action: function (fermer, btn) {
        if (envoi) return false;
        var x = o || parNom[selDossier.value], non = function (m) { AMX.toast(m, 'erreur'); return false; };
        if (!x) return non('Choisissez un dossier dans la liste.');
        var de = x.aCreer ? { client: inClient.value.trim(), vehicule: inVeh.value.trim(), vin: net(inVin.value, 17), stock: inStock.value.trim() } : x.de;
        if (x.aCreer && !de.client && !de.vehicule) return non('Inscrivez le client ou le véhicule.');
        if (!fichiers.length) return non('Choisissez un fichier ou prenez une photo.');
        if (!t.value) return non('Choisissez le genre de papier.');
        envoi = true;
        var pdfs = fichiers.filter(function (f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name); }), photos = fichiers.filter(function (f) { return pdfs.indexOf(f) < 0; }), n = 0, total = pdfs.length + (photos.length ? 1 : 0);
        var un = function (cleF, nom, octets, pages) {
          if (faits[cleF]) return Promise.resolve();
          if (octets.length > MAX) return Promise.reject(new Error(nom + ' dépasse 15 Mo : séparez-le en deux.'));
          btn.textContent = 'Envoi ' + (++n) + ' de ' + total + '…';
          return O.envoyer({ op: 'dossierAjouter', cle: x.cle, de: de, type: t.value, date: dt.value, note: note.value.trim(), nom: nom, pages: pages, base64: octetsB64(octets) }, 180000).then(function (r) { faits[cleF] = true; poser(r.papier); });
        };
        var p = Promise.resolve();
        pdfs.forEach(function (f, i) { p = p.then(function () { return f.size > MAX ? Promise.reject(new Error(f.name + ' dépasse 15 Mo : séparez-le en deux.')) : lireOctets(f); }).then(function (u) { return un('p' + i + f.name + f.size, f.name, u, 0); }); });
        if (photos.length) p = p.then(function () { var l = []; return photos.reduce(function (q, f) { return q.then(function () { return photo(f); }).then(function (y) { l.push(y); }); }, Promise.resolve()).then(function () { return un('ph' + photos.map(function (f) { return f.name + f.size; }).join(), genre(t.value), pdfDePhotos(l), l.length); }); });
        return p.then(function () { AMX.toast(pl(total, 'papier') + (total > 1 ? ' gardés' : ' gardé') + ' au dossier', 'ok'); if (apres) apres(); if (self.vue === 'dossiers' && !self.detruit) self.rendreDossiers(); return true; },
          function (e) { envoi = false; btn.textContent = 'Garder au dossier'; AMX.toast(AMX.erreurTexte(e), 'erreur', 9000); return false; });
      } }] });
  };
})();
