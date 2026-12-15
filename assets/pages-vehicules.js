/* Marketing › Pages de véhicules (15 déc. 2026) — PagesVehicules.gs.
   Maxime : « comme on a fait pour location BMW », « pour Hawkesbury », « je veux choisir et le faire via le site ».
   On choisit des véhicules du site de la concession ; la page publiée dans D2C se met à jour seule (prix, photos, vendus). */
(function () {
  var A = window.AMX, h = A.h;
  var SCRIPT_PAS_A_JOUR = 'Le script n\'est pas à jour : déployez la version qui contient PagesVehicules.gs.';
  var CSS = [
    '.pgv-page { display: flex; flex-direction: column; gap: 14px; }',
    '.pgv-cies { display: flex; flex-wrap: wrap; gap: 8px; }',
    '.pgv-carte { border: 1px solid var(--ligne); border-radius: 14px; background: var(--carte); padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; }',
    '.pgv-carte h3 { margin: 0; font-size: 18px; } .pgv-carte .s { color: var(--encre-3); font-size: 14px; }',
    '.pgv-carte .b { display: flex; flex-wrap: wrap; gap: 8px; }',
    '.pgv-puce { display: inline-block; font-size: 13px; font-weight: 600; padding: 2px 9px; border-radius: 999px; background: var(--fond-2, #eef1f4); }',
    '.pgv-puce.vert { background: #E3F4EA; color: #0F6B3E; } .pgv-puce.ambre { background: #FFF2D9; color: #8A5A00; } .pgv-puce.gris { background: #EEF0F2; color: #555; }',
    '.pgv-vide { padding: 22px; text-align: center; color: var(--encre-3); border: 1px dashed var(--ligne); border-radius: 14px; }',
    '.pgv-form { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; }',
    '.pgv-form label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; font-weight: 600; }',
    '.pgv-form textarea { min-height: 64px; }',
    '.pgv-choix-barre { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 12px 0 8px; }',
    '.pgv-choix-barre input[type=search] { flex: 1 1 220px; }',
    '.pgv-grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; max-height: 52vh; overflow: auto; padding: 2px; }',
    '.pgv-v { position: relative; border: 2px solid var(--ligne); border-radius: 12px; overflow: hidden; cursor: pointer; background: #fff; text-align: left; padding: 0; font: inherit; color: inherit; }',
    '.pgv-v.choisi { border-color: var(--vert, #0F7B4F); box-shadow: 0 0 0 2px rgba(15,123,79,.18); }',
    '.pgv-v.nope { opacity: .55; cursor: not-allowed; }',
    '.pgv-v img { width: 100%; aspect-ratio: 4/3; object-fit: cover; display: block; background: #eee; }',
    '.pgv-v .t { padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }',
    '.pgv-v .n { font-weight: 700; font-size: 14px; line-height: 1.25; } .pgv-v .d { font-size: 13px; color: var(--encre-3); } .pgv-v .p { font-weight: 700; font-size: 16px; }',
    '.pgv-v .rang { position: absolute; top: 8px; left: 8px; background: var(--vert, #0F7B4F); color: #fff; border-radius: 999px; min-width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-weight: 700; }',
    '.pgv-apercu { width: 100%; height: 560px; border: 1px solid var(--ligne); border-radius: 10px; background: #fff; }',
    '.pgv-code { width: 100%; min-height: 90px; font-family: ui-monospace, monospace; font-size: 12px; }',
    '@media (max-width: 640px) { .pgv-form { grid-template-columns: 1fr; } .pgv-apercu { height: 440px; } }'
  ].join('\n');
  function css() { if (!document.getElementById('css-pgv')) { var s = document.createElement('style'); s.id = 'css-pgv'; s.textContent = CSS; document.head.appendChild(s); } }
  function perms() { return (A.session && A.session.perms) || {}; }
  function role() { var p = perms(); return String(p.role || (A.session && A.session.role) || ''); }
  function peutVoir() { var p = perms(), r = role(); return ['proprietaire', 'admin', 'gestionnaire', 'direction_ventes', 'direction_service', 'marketing'].indexOf(r) >= 0 || !!(p.gererUtilisateurs || p.gererAdmins); }
  function argent(n) { return n > 0 ? A.fmtArgent ? A.fmtArgent(n) : Math.round(n) + ' $' : ''; }
  function km(n) { return n > 0 ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' km' : ''; }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70); }
  function genreTxt(g) { return g === 'neuf' ? 'Neuf' : g === 'demo' ? 'Démo' : g === 'occasion' ? 'Occasion' : ''; }

  function lire(cie, force) {
    return A.get({ pagesVehicules: '1', compagnie: cie || '' }, { delai: 90000, secours: false, lectures: false }).then(function (d) {
      if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || d.ok === false) throw new Error((d && d.erreur) || 'Lecture impossible.');
      if (!d.pagesVehicules) throw new Error(SCRIPT_PAS_A_JOUR);
      return d;
    });
  }
  function poster(corps) {
    return A.post(corps, { secours: false, delai: 90000 }).then(function (r) {
      if (!r || r.refuse || r.ok === false) throw new Error((r && r.erreur) || 'Refusé.');
      if (r.vehicules && !r.page) throw new Error(SCRIPT_PAS_A_JOUR);
      return r;
    });
  }

  function Vue(conteneur) {
    css();
    var self = this;
    this.el = conteneur; this.detruit = false;
    A.vider(conteneur);
    this.btnNouvelle = h('button.btn.primaire', { type: 'button', text: 'Nouvelle page', onclick: function () { self.editer(null); } });
    this.btnRafraichir = h('button.btn', { type: 'button', text: 'Rafraîchir', onclick: function () { self.charger(); } });
    conteneur.appendChild(h('div.entete-page', [
      h('div', [h('h1', 'Pages de véhicules'), h('p', { text: 'Choisissez des véhicules du site ; la page publiée dans D2C se met à jour toute seule (prix, photos, vendus retirés).' })]),
      h('div.actions', A.actionsEntete ? A.actionsEntete([this.btnRafraichir, this.btnNouvelle], [this.btnNouvelle]) : [this.btnRafraichir, this.btnNouvelle])
    ]));
    this.elCies = h('div.pgv-cies'); conteneur.appendChild(this.elCies);
    this.elCorps = h('div.pgv-page'); conteneur.appendChild(this.elCorps);
    var choix = A.compagnieChoisie ? A.compagnieChoisie('inventaire') : '';
    this.cie = choix || (A.memo && A.memo.lire('pgv_cie', '')) || 'HAWKS';
    this.surCie = function (e) { var c = e.detail && e.detail.compagnie; if (c && c !== self.cie) { self.cie = c; self.charger(); } };
    document.addEventListener('amx:compagnie', this.surCie);
    this.charger();
  }
  Vue.prototype.demonter = function () { this.detruit = true; document.removeEventListener('amx:compagnie', this.surCie); };
  Vue.prototype.charger = function () {
    var self = this;
    A.vider(this.elCorps); this.elCorps.appendChild(A.chargeur('Pages de véhicules'));
    lire(this.cie).then(function (d) { if (self.detruit) return; self.rep = d; self.cie = d.compagnie; if (A.memo) A.memo.ecrire('pgv_cie', self.cie); self.rendre(); })
      .catch(function (e) { if (self.detruit) return; A.vider(self.elCorps); self.elCorps.appendChild(h('div.pgv-vide', { text: A.erreurTexte ? A.erreurTexte(e) : String(e.message || e) })); });
  };
  Vue.prototype.rendre = function () {
    var self = this, d = this.rep;
    A.vider(this.elCies);
    (d.sites || []).forEach(function (s) {
      self.elCies.appendChild(h('button.btn' + (s.cie === d.compagnie ? '.primaire' : ''), { type: 'button', text: s.nom, onclick: function () { if (s.cie !== self.cie) { self.cie = s.cie; self.charger(); } } }));
    });
    A.vider(this.elCorps);
    var montrables = (d.vehicules || []).filter(function (x) { return x.montrable; }).length;
    this.elCorps.appendChild(h('p', { style: { margin: 0, color: 'var(--encre-3)' }, text: (d.vehicules || []).length + ' véhicules sur le site (' + montrables + ' avec prix et photo)' + (d.siteLuLe ? ' · site lu le ' + A.fmtDate(d.siteLuLe, true) : '') + '.' }));
    if (!(d.pages || []).length) {
      this.elCorps.appendChild(h('div.pgv-vide', [h('p', { text: 'Aucune page encore pour ce site.' }), h('button.btn.primaire', { type: 'button', text: 'Créer la première page', onclick: function () { self.editer(null); } })]));
      return;
    }
    d.pages.forEach(function (p) { self.elCorps.appendChild(self.carte(p)); });
  };
  Vue.prototype.carte = function (p) {
    var self = this, el = p.enLigne || {}, ret = p.etat === 'retiree';
    var etat = ret ? h('span.pgv-puce.gris', 'Retirée') : el.installe ? h('span.pgv-puce.vert', 'En ligne — se met à jour seule') : h('span.pgv-puce.ambre', 'Pas encore dans D2C');
    var manquent = (p.choisis || []).filter(function (c) { return !c.montre; });
    return h('div.pgv-carte', [
      h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' } }, [h('h3', { text: p.titre }), etat, h('span.pgv-puce', p.id)]),
      h('div.s', { text: p.montres + ' véhicule' + (p.montres > 1 ? 's' : '') + ' sur la page' + (manquent.length ? ' · ' + manquent.length + ' plus montré' + (manquent.length > 1 ? 's' : '') + ' (vendu ou plus sur le site)' : '') }),
      p.adresse ? h('div.s', [h('a', { href: p.adresse, target: '_blank', rel: 'noopener', text: p.adresse })]) : null,
      h('div.b', [
        h('button.btn', { type: 'button', text: 'Modifier', onclick: function () { self.editer(p); } }),
        h('button.btn', { type: 'button', text: 'Aperçu', onclick: function () { self.apercu(p); } }),
        h('button.btn', { type: 'button', text: 'Mettre dans D2C', onclick: function () { self.d2c(p); } }),
        h('button.btn', { type: 'button', text: 'Vérifier en ligne', onclick: function (e) { self.verifier(p, e.target); } }),
        h('button.btn.fantome', { type: 'button', text: ret ? 'Remettre' : 'Retirer', onclick: function () { self.retirer(p, ret); } })
      ])
    ]);
  };
  Vue.prototype.editer = function (p) {
    var self = this, d = this.rep, cie = d.compagnie, choisis = (p ? p.vins : []).slice(), filtre = '', genre = '';
    var inT = h('input.saisie', { value: p ? p.titre : '', placeholder: 'ex. Camions Silverado en vedette' });
    var inTe = h('input.saisie', { value: p ? p.titreEn : '', placeholder: 'ex. Featured Silverado trucks' });
    var inI = h('textarea.saisie', { placeholder: 'Une ou deux phrases (facultatif)' }); inI.value = p ? p.intro : '';
    var inIe = h('textarea.saisie', { placeholder: 'In English (optional)' }); inIe.value = p ? p.introEn : '';
    var inS = h('input.saisie', { value: p ? p.slug : '', placeholder: 'se remplit avec le titre' });
    var inSe = h('input.saisie', { value: p ? p.slugEn : '', placeholder: 'se remplit avec le titre anglais' });
    var sAuto = !p, seAuto = !p;
    inT.addEventListener('input', function () { if (sAuto) inS.value = slug(inT.value); });
    inTe.addEventListener('input', function () { if (seAuto) inSe.value = slug(inTe.value); });
    inS.addEventListener('input', function () { sAuto = false; }); inSe.addEventListener('input', function () { seAuto = false; });
    var compte = h('b'), grille = h('div.pgv-grille');
    var rech = h('input.saisie', { type: 'search', placeholder: 'Chercher (modèle, année, # stock)…' });
    var selGenre = h('select.saisie', [h('option', { value: '', text: 'Neufs et occasions' }), h('option', { value: 'neuf', text: 'Neufs' }), h('option', { value: 'occasion', text: 'Occasions' }), h('option', { value: 'demo', text: 'Démos' })]);
    var vs = (d.vehicules || []).slice();
    var parVin = {}; vs.forEach(function (x) { parVin[x.vin] = x; });
    function dessiner() {
      compte.textContent = choisis.length + ' choisi' + (choisis.length > 1 ? 's' : '');
      A.vider(grille);
      var liste = vs.filter(function (x) {
        if (genre && x.genre !== genre) return false;
        if (filtre && !(A.correspond ? A.correspond([x.nom, x.annee, x.marque, x.modele, x.version, x.stock, x.vin, x.couleur], filtre) : String(x.nom).toLowerCase().indexOf(filtre.toLowerCase()) >= 0)) return false;
        return true;
      });
      liste.sort(function (a, b) { var ia = choisis.indexOf(a.vin), ib = choisis.indexOf(b.vin); if ((ia >= 0) !== (ib >= 0)) return ia >= 0 ? -1 : 1; if (ia >= 0) return ia - ib; return 0; });
      if (!liste.length) { grille.appendChild(h('div.pgv-vide', 'Aucun véhicule.')); return; }
      liste.slice(0, 300).forEach(function (x) {
        var i = choisis.indexOf(x.vin);
        var b = h('button.pgv-v' + (i >= 0 ? '.choisi' : '') + (x.montrable ? '' : '.nope'), { type: 'button', title: x.montrable ? '' : 'Sans prix ou sans photo sur le site : pas montré' }, [
          i >= 0 ? h('span.rang', String(i + 1)) : null,
          x.photo ? h('img', { src: x.photo, alt: '', loading: 'lazy' }) : h('div', { style: { aspectRatio: '4/3', background: '#eee' } }),
          h('div.t', [h('span.n', { text: x.nom || [x.annee, x.marque, x.modele].join(' ') }), h('span.d', { text: [genreTxt(x.genre), x.stock ? '# ' + x.stock : '', x.genre !== 'neuf' ? km(x.km) : ''].filter(Boolean).join(' · ') }), h('span.p', { text: argent(x.prix) || 'Sans prix' })])
        ]);
        b.onclick = function () {
          if (!x.montrable && i < 0) { A.toast('Ce véhicule n\'a pas de prix ou de photo sur le site : il ne serait pas montré.', 'attention'); return; }
          if (i >= 0) choisis.splice(i, 1); else { if (choisis.length >= (d.max || 60)) { A.toast('Au plus ' + (d.max || 60) + ' véhicules.', 'attention'); return; } choisis.push(x.vin); }
          dessiner();
        };
        grille.appendChild(b);
      });
    }
    rech.addEventListener('input', function () { filtre = rech.value.trim(); dessiner(); });
    selGenre.addEventListener('change', function () { genre = selGenre.value; dessiner(); });
    var corps = h('div', [
      h('div.pgv-form', [
        h('label', ['Titre', inT]), h('label', ['Titre en anglais', inTe]),
        h('label', ['Introduction', inI]), h('label', ['Introduction en anglais', inIe]),
        h('label', ['Adresse de la page (français)', inS]), h('label', ['Adresse de la page (anglais)', inSe])
      ]),
      h('div.pgv-choix-barre', [rech, selGenre, compte, h('button.btn.fantome', { type: 'button', text: 'Tout enlever', onclick: function () { choisis = []; dessiner(); } })]),
      h('p', { style: { margin: '0 0 6px', fontSize: '13px', color: 'var(--encre-3)' }, text: 'Cliquez les véhicules dans l\'ordre voulu sur la page. Les prix, photos et km viennent du site ; un véhicule vendu sort tout seul.' }),
      grille
    ]);
    dessiner();
    A.modale({ titre: p ? 'Modifier ' + p.id : 'Nouvelle page — ' + ((d.sites || []).filter(function (s) { return s.cie === cie; })[0] || {}).nom, corps: corps, large: true,
      boutons: [{ texte: 'Annuler', action: function (f) { f(); return false; } },
        { texte: 'Enregistrer', classe: 'primaire', action: function (f, b) {
          if (!choisis.length) { A.toast('Choisissez au moins un véhicule.', 'attention'); return false; }
          b.disabled = true; b.textContent = 'Enregistrement…';
          poster({ action: 'pagesVehiculesEnregistrer', page: { id: p ? p.id : '', compagnie: cie, titre: inT.value, titreEn: inTe.value, intro: inI.value, introEn: inIe.value, slug: inS.value, slugEn: inSe.value, vins: choisis } })
            .then(function (r) { f(); A.toast(r.page.id + ' enregistrée — ' + r.page.montres + ' véhicule(s). ' + (r.page.enLigne && r.page.enLigne.installe ? 'La page du site se met à jour d\'ici 10 minutes.' : 'Pour la mettre en ligne : « Mettre dans D2C ».'), 'ok', 9000); self.charger(); })
            .catch(function (e) { b.disabled = false; b.textContent = 'Enregistrer'; A.toast(A.erreurTexte ? A.erreurTexte(e) : String(e.message || e), 'erreur', 10000); });
          return false;
        } }] });
  };
  Vue.prototype.html = function (p, langue) {
    return A.get({ pageVehicules: p.id, l: langue || 'fr' }, { delai: 90000, secours: false, lectures: false }).then(function (d) {
      if (!d || d.ok === false || !d.html) throw new Error((d && d.erreur) || SCRIPT_PAS_A_JOUR);
      return d.html;
    });
  };
  Vue.prototype.apercu = function (p) {
    var corps = h('div', [A.chargeur('Aperçu')]), self = this;
    var m = A.modale({ titre: 'Aperçu — ' + p.titre, corps: corps, large: true, proteger: false, boutons: [{ texte: 'Fermer', action: function (f) { f(); return false; } }] });
    this.html(p, 'fr').then(function (html) {
      A.vider(corps);
      var doc = '<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/4.6.2/css/bootstrap.min.css"><style>body{padding:12px 18px;font-family:Arial,Helvetica,sans-serif;color:#262626}</style></head><body>' + html + '</body></html>';
      var f = h('iframe.pgv-apercu', { title: 'Aperçu de la page', sandbox: 'allow-popups allow-popups-to-escape-sandbox' });
      f.srcdoc = doc; corps.appendChild(f);
    }).catch(function (e) { A.vider(corps); corps.appendChild(h('div.pgv-vide', { text: String(e.message || e) })); });
    return m;
  };
  Vue.prototype.d2c = function (p) {
    var corps = h('div', [
      h('p', { text: 'Une seule fois : après, la page se met à jour toute seule.' }),
      h('ol', [
        h('li', { text: 'Ouvrez admin.d2cmedia.ca, site ' + (p.siteBase || '').replace(/^https?:\/\/(www\.)?/, '') + ', Configurator › Custom Pages.' }),
        h('li', { text: 'Cliquez le favori « Automax → D2C (pages) » : il crée la page ' + (p.slug ? '/' + p.slug + '.html' : '') + ', y met le texte en français et en anglais, puis vérifie.' })
      ]),
      A.signets && A.signets.d2cpages ? h('p', [h('a.btn.petit.primaire', { href: A.signets.d2cpages.code, draggable: 'true', title: 'Glissez ce bouton dans votre barre de favoris', text: A.signets.d2cpages.nom, onclick: function (e) { e.preventDefault(); A.toast('Glissez ce bouton dans votre barre de favoris, puis cliquez-le dans D2C.', 'info'); } }), h('span', { text: '  ← à glisser dans la barre de favoris (déjà fait si vous publiez des pages du Générateur de contenu).' })]) : null
    ]);
    A.modale({ titre: 'Mettre ' + p.id + ' dans D2C', corps: corps, proteger: false, boutons: [{ texte: 'Fermer', action: function (f) { f(); return false; } }] });
  };
  Vue.prototype.verifier = function (p, b) {
    var self = this; b.disabled = true; b.textContent = 'Vérification…';
    poster({ action: 'pagesVehiculesVerifier', id: p.id }).then(function (r) {
      var el = (r.page || {}).enLigne || {};
      A.toast(el.installe ? 'En ligne : ' + el.url : el.code === 200 ? 'La page existe mais n\'a pas encore notre texte.' : 'Page pas trouvée en ligne (' + (el.code || el.erreur || '?') + ').', el.installe ? 'ok' : 'attention', 8000);
      self.charger();
    }).catch(function (e) { b.disabled = false; b.textContent = 'Vérifier en ligne'; A.toast(String(e.message || e), 'erreur'); });
  };
  Vue.prototype.retirer = function (p, remettre) {
    var self = this;
    var go = function () { poster({ action: 'pagesVehiculesRetirer', id: p.id, remettre: !!remettre }).then(function () { A.toast(remettre ? 'Page remise.' : 'Page retirée : elle dit maintenant « revenez bientôt ».', 'ok'); self.charger(); }).catch(function (e) { A.toast(String(e.message || e), 'erreur'); }); };
    if (remettre) go(); else A.confirmer('Retirer ' + p.id + ' ?', 'La page du site ne montrera plus de véhicules (elle invitera à voir l\'inventaire). Vous pourrez la remettre.').then(function (ok) { if (ok) go(); });
  };

  AMX.pagesVehicules = { peutVoir: peutVoir };
  AMX.section('pagesVehicules', {
    titre: 'Pages de véhicules', icone: 'marketing', ordre: 38,
    visible: function () { return peutVoir(); },
    monter: function (conteneur, ctx) { return new Vue(conteneur, ctx); }
  });
})();
