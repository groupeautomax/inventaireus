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
    '.pgv-ein { border: 1px solid #D9CCF2; background: #F7F2FE; border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }',
    '.pgv-ein h3 { margin: 0; font-size: 18px; display: flex; align-items: center; gap: 8px; } .pgv-ein p { margin: 0; color: var(--encre-3); font-size: 14px; }',
    '.pgv-ein textarea { min-height: 70px; font-size: 15px; } .pgv-ein .b { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }',
    '.pgv-ein .ex { display: flex; flex-wrap: wrap; gap: 6px; } .pgv-ein .ex button { font-size: 13px; }',
    '.pgv-bloc { border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px; margin: 0 0 8px; background: #fafbfc; }',
    '.pgv-ein-rep { background: #fff; border: 1px solid #E4DAF5; border-radius: 10px; padding: 8px 12px; font-size: 14px; }',
    '.pgv-ein-rep.erreur { border-color: #F2C4C4; color: #9B1C1C; }',
    '@media (max-width: 640px) { .pgv-form { grid-template-columns: 1fr; } .pgv-apercu { height: 440px; } }'
  ].join('\n');
  function css() { if (!document.getElementById('css-pgv')) { var s = document.createElement('style'); s.id = 'css-pgv'; s.textContent = CSS; document.head.appendChild(s); } }
  function perms() { return (A.session && A.session.perms) || {}; }
  function role() { var p = perms(); return String(p.role || (A.session && A.session.role) || ''); }
  function peutVoir() { var p = perms(), r = role(); return ['proprietaire', 'admin', 'gestionnaire', 'direction_ventes', 'direction_service', 'marketing'].indexOf(r) >= 0 || !!(p.gererUtilisateurs || p.gererAdmins); }
  function argent(n) { return n > 0 ? A.fmtArgent ? A.fmtArgent(n) : Math.round(n) + ' $' : ''; }
  function km(n) { return n > 0 ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' km' : ''; }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70); }
  var EXEMPLES = ['Tous nos camions 4x4 neufs, les moins chers d\'abord', 'Les occasions de moins de 30 000 $ pour un premier achat', 'Prix des employés GM sur nos Tahoe, Suburban et Yukon, les plus gros rabais d\'abord', 'Nos VUS électriques et hybrides', 'Les véhicules en stock depuis plus de 60 jours'];
  /* 16 déc. : Einstein travaille en plusieurs passes (jusqu'à ~15 min) ; la page relance tant qu'il n'a pas fini. */
  function suivreEinstein(r, surEtape, n) {
    n = n || 1;
    if (r && r.suite && n < 12) {
      if (surEtape) surEtape(r.etape || n + 1, r.phase || '');
      return poster({ action: 'pagesVehiculesEinstein', mode: 'suite', id: r.suite }, 350000).then(function (r2) { return suivreEinstein(r2, surEtape, n + 1); });
    }
    if (!r || !r.brouillon) throw new Error(r && r.suite ? 'Einstein a travaillé trop longtemps : relancez avec une demande plus courte.' : SCRIPT_PAS_A_JOUR);
    return r;
  }
  function demanderEinstein(cie, demande, page, type, surEtape) {
    return poster({ action: 'pagesVehiculesEinstein', compagnie: cie, demande: demande, page: page || null, type: type || '' }, 350000).then(function (r) { return suivreEinstein(r, surEtape); });
  }
  function texteEtape(base, n, phase) { return base + ' — passe ' + n + (phase === 'controle' ? ' (vérification)' : phase === 'fin' ? ' (dernières vérifications)' : '') + '…'; }
  /* 16 déc. : où va la page sur le site — expliqué simplement */
  function texteMenu(ou, menus) {
    if (!ou) return 'La page existe, mais aucun bouton du site n\'y mène. Les clients y arrivent par Google, une publicité, ou un lien que vous envoyez (texto, courriel, Facebook).';
    if (ou === 'TOP') return 'Un bouton à lui dans la barre du haut du site, comme « iX3 2027 » chez BMW. Pour une page importante seulement : la barre a peu de place.';
    var m = (menus || []).filter(function (x) { return x.id === ou; })[0];
    return 'Un lien dans la liste qui s\'ouvre quand on passe sur « ' + (m ? m.nom : ou) + ' » dans la barre du haut.';
  }
  function choixMenu(menus, val, avecQuestion) {
    var opts = avecQuestion ? [h('option', { value: '?', text: 'Choisissez…' })] : [];
    opts.push(h('option', { value: '', text: 'Pas dans le menu (Google, publicité, lien)' }));
    opts.push(h('option', { value: 'TOP', text: 'Un onglet à elle dans le haut du site' }));
    (menus || []).filter(function (m) { return m.id !== 'TOP'; }).forEach(function (m) { opts.push(h('option', { value: m.id, text: 'Dans la liste sous « ' + m.nom + ' »' })); });
    var sel = h('select.saisie', opts); sel.value = val;
    var exp = h('div.pgv-menu-exp', { style: { fontSize: '14px', color: 'var(--encre-3)', marginTop: '4px' } });
    var maj = function () { exp.textContent = sel.value === '?' ? 'Où les clients trouveront-ils cette page ? Choisissez une réponse.' : texteMenu(sel.value, menus); };
    sel.addEventListener('change', maj); maj();
    return { sel: sel, exp: exp };
  }
  function texteRep(r) {
    var b = r.brouillon || {}, t = b.remarque || (b.vins.length + ' véhicule(s) choisi(s).');
    if (b.retire) t += ' ' + b.retire;
    if (b.inconnus > 0) t += ' (' + b.inconnus + ' véhicule(s) inconnu(s) ignoré(s).)';
    if (b.semblables) t += ' · ' + b.semblables + ' véhicule(s) semblable(s) du site ajouté(s) pour vendre en attendant.';
    if (b.imagesRetirees) t += ' · ' + b.imagesRetirees + ' image(s) introuvable(s) retirée(s).';
    if (b.videos) t += ' · ' + b.videos + ' vidéo(s) vérifiée(s) dans la page.';
    if (b.videosRetirees) t += ' · ' + b.videosRetirees + ' vidéo(s) qui ne jouaient pas retirée(s).';
    if (b.relue) t = 'Page relue à l\'écran — ' + t;
    if (b.corrige && b.corrige.length) t += ' · Corrigé au contrôle : ' + b.corrige.join(', ') + '.';
    if (b.manques && b.manques.length) t += ' · À revoir : ' + b.manques.join(', ') + '.';
    if (b.leconRetenue) t += ' · Leçon retenue pour les prochaines pages : « ' + b.leconRetenue + ' ».';
    if (b.recherches) t += ' · ' + b.recherches + ' recherche(s) web';
    if (b.sources && b.sources.length) t += ' · Sources : ' + b.sources.slice(0, 5).join(' , ');
    return t;
  }
  /* 16 déc. (3.9.0) : Einstein relit la page — l'aperçu est affiché en plein écran, l'extension en prend jusqu'à 4 captures. */
  function extCapture() { var v = document.documentElement.getAttribute('data-amx-ext') || ''; var m = /^(\d+)\.(\d+)/.exec(v); return m && Number(m[1]) * 1000 + Number(m[2]) >= 3009; }
  function captureUne() {
    return new Promise(function (ok) {
      var id = 'c' + Date.now() + Math.random().toString(36).slice(2, 6), fini = false;
      function sur(ev) { var d = ev.data || {}; if (ev.source !== window || d.type !== 'amx:captureFaite' || d.id !== id) return; fini = true; window.removeEventListener('message', sur); ok(d.data || ''); }
      window.addEventListener('message', sur);
      window.postMessage({ type: 'amx:capture', id: id }, location.origin);
      setTimeout(function () { if (!fini) { window.removeEventListener('message', sur); ok(''); } }, 8000);
    });
  }
  // Aperçu : une page protégée (sans scripts) ne peut pas faire jouer YouTube ou Vimeo.
  // On montre l'image de la vidéo et un lien qui l'ouvre ; sur le site publié, la vidéo joue.
  function videosApercu(html) {
    return String(html || '').replace(/<iframe\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/iframe>/gi, function (tout, src) {
      var yt = /(?:youtube(?:-nocookie)?\.com\/embed\/|youtu\.be\/)([\w-]{11})/i.exec(src), vm = /player\.vimeo\.com\/video\/(\d+)/i.exec(src);
      if (!yt && !vm) return tout;
      var lien = yt ? 'https://www.youtube.com/watch?v=' + yt[1] : 'https://vimeo.com/' + vm[1];
      var img = yt ? '<img src="https://i.ytimg.com/vi/' + yt[1] + '/hqdefault.jpg" alt="" style="width:100%;height:100%;object-fit:cover;display:block">' : '<div style="width:100%;height:100%;background:#111"></div>';
      return '<a href="' + lien + '" target="_blank" rel="noopener" style="position:relative;display:block;aspect-ratio:16/9;max-width:100%;background:#000;text-decoration:none">' + img +
        '<span style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:72px;height:50px;border-radius:12px;background:#ff0000;color:#fff;font-size:26px;line-height:50px;text-align:center">&#9654;</span>' +
        '<span style="position:absolute;left:0;right:0;bottom:0;padding:6px 10px;background:rgba(0,0,0,.6);color:#fff;font:13px Arial">Aperçu : la vidéo joue sur le site publié (cliquez pour la voir sur YouTube)</span></a>';
    });
  }
  function attendre(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function capturerPage(cie, page) {
    return poster({ action: 'pagesVehiculesEinstein', mode: 'apercu', compagnie: cie, page: page }, 90000).then(function (r) {
      if (!r || !r.apercu) throw new Error(SCRIPT_PAS_A_JOUR);
      var voile = document.createElement('div');
      voile.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483646;background:#fff';
      var f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-same-origin');
      f.style.cssText = 'width:100%;height:100%;border:0;display:block';
      f.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/4.6.2/css/bootstrap.min.css"><style>body{padding:0 18px;font-family:Arial,Helvetica,sans-serif;color:#262626}</style></head><body>' + videosApercu(r.html) + '</body></html>';
      voile.appendChild(f); document.body.appendChild(voile);
      var images = [];
      function fin() { try { document.body.removeChild(voile); } catch (e) {} return images; }
      return new Promise(function (ok) { f.onload = ok; setTimeout(ok, 6000); }).then(function () { return attendre(2500); }).then(function () {
        var w = f.contentWindow, d = f.contentDocument, haut = Math.max(1, (d && d.documentElement && d.documentElement.scrollHeight) || 1), vue = (w && w.innerHeight) || 800;
        var pas = [], n = Math.min(4, Math.ceil(haut / (vue * 0.95)));
        for (var i = 0; i < n; i++) pas.push(Math.round(i * vue * 0.95));
        return pas.reduce(function (p, y) {
          return p.then(function () { try { w.scrollTo(0, y); } catch (e) {} return attendre(700); }).then(captureUne).then(function (data) { if (data) images.push(data); return attendre(600); });
        }, Promise.resolve());
      }).then(fin, function (e) { fin(); throw e; });
    });
  }
  function genreTxt(g) { return g === 'neuf' ? 'Neuf' : g === 'demo' ? 'Démo' : g === 'occasion' ? 'Occasion' : ''; }

  function lire(cie, force) {
    return A.get({ pagesVehicules: '1', compagnie: cie || '' }, { delai: 90000, secours: false, lectures: false }).then(function (d) {
      if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || d.ok === false) throw new Error((d && d.erreur) || 'Lecture impossible.');
      if (!d.pagesVehicules) throw new Error(SCRIPT_PAS_A_JOUR);
      return d;
    });
  }
  function poster(corps, delai) {
    return A.post(corps, { secours: false, delai: delai || 90000 }).then(function (r) {
      if (!r || r.refuse || r.ok === false) throw new Error((r && r.erreur) || 'Refusé.');
      if (r.vehicules && !r.page) throw new Error(SCRIPT_PAS_A_JOUR);
      return r;
    });
  }

  /* 15 déc. : un geste d'Einstein (créer une page, la publier dans D2C) ouvre cette page et la fait avancer ; la personne confirme. */
  var DEMANDE = null, VUE = null;
  function Vue(conteneur) {
    css();
    var self = this;
    this.el = conteneur; this.detruit = false;
    A.vider(conteneur);
    this.btnNouvelle = h('button.btn.primaire', { type: 'button', text: 'Nouvelle page', onclick: function () { self.editer(null); } });
    this.btnRafraichir = h('button.btn', { type: 'button', text: 'Rafraîchir', onclick: function () { self.charger(); } });
    conteneur.appendChild(h('div.entete-page', [
      h('div', [h('h1', 'Création page Web'), h('p', { text: 'Choisissez des véhicules du site ; la page publiée dans D2C se met à jour toute seule (prix, photos, vendus retirés).' })]),
      h('div.actions', A.actionsEntete ? A.actionsEntete([this.btnRafraichir, this.btnNouvelle], [this.btnNouvelle]) : [this.btnRafraichir, this.btnNouvelle])
    ]));
    this.elCies = h('div.pgv-cies'); conteneur.appendChild(this.elCies);
    this.elCorps = h('div.pgv-page'); conteneur.appendChild(this.elCorps);
    var choix = A.compagnieChoisie ? A.compagnieChoisie('inventaire') : '';
    this.cie = (DEMANDE && DEMANDE.compagnie) || choix || (A.memo && A.memo.lire('pgv_cie', '')) || 'HAWKS';
    VUE = this;
    this.surCie = function (e) { var c = e.detail && e.detail.compagnie; if (c && c !== self.cie) { self.cie = c; self.charger(); } };
    document.addEventListener('amx:compagnie', this.surCie);
    this.charger();
  }
  Vue.prototype.demonter = function () { this.detruit = true; if (VUE === this) VUE = null; document.removeEventListener('amx:compagnie', this.surCie); };
  Vue.prototype.charger = function () {
    var self = this;
    A.vider(this.elCorps); this.elCorps.appendChild(A.chargeur('Création page Web'));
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
    this.elCorps.appendChild(this.carteEinstein());
    if (DEMANDE) setTimeout(function () { self.faireDemande(); }, 0);
    if (!(d.pages || []).length) {
      this.elCorps.appendChild(h('div.pgv-vide', [h('p', { text: 'Aucune page encore pour ce site : demandez-la à Einstein ci-dessus, ou créez-la à la main.' }), h('button.btn', { type: 'button', text: 'Créer à la main', onclick: function () { self.editer(null); } })]));
      return;
    }
    d.pages.forEach(function (p) { self.elCorps.appendChild(self.carte(p)); });
  };
  Vue.prototype.carteEinstein = function () {
    var self = this, d = this.rep;
    var ta = h('textarea.saisie', { placeholder: 'Décrivez la page voulue. Ex. : « Une page avec nos Silverado 1500 neufs, une bannière animée et une vidéo YouTube » · « mets les prix dans le texte » si vous voulez des montants' });
    var rep = h('div.pgv-ein-rep', { style: { display: 'none' } });
    var btn = h('button.btn.primaire', { type: 'button', text: 'Créer la page avec Einstein' });
    var selType = h('select.saisie', { style: { width: 'auto' } }, [h('option', { value: '', text: 'Type de page : Einstein choisit' })].concat((d.types || []).map(function (t) { return h('option', { value: t.id, text: t.nom }); })));
    var qMenu = choixMenu(d.menus, '?', true);
    var cRel = h('input', { type: 'checkbox' }); cRel.checked = A.memo ? A.memo.lire('pgv_relire', true) !== false : true;
    cRel.onchange = function () { if (A.memo) A.memo.ecrire('pgv_relire', cRel.checked); };
    var zRel = h('label', { style: { display: extCapture() ? 'inline-flex' : 'none', gap: '6px', alignItems: 'center', fontSize: '14px' } }, [cRel, 'Puis Einstein relit la page à l\'écran']);
    btn.onclick = function () {
      var dem = ta.value.trim(); if (dem.length < 4) { ta.focus(); A.toast('Écrivez ce que vous voulez sur la page.', 'attention'); return; }
      if (qMenu.sel.value === '?') { qMenu.sel.focus(); A.toast('Choisissez d\'abord où mettre la page sur le site.', 'attention'); return; }
      btn.disabled = true; btn.textContent = 'Einstein cherche, écrit et vérifie la page… (jusqu\'à 15 min, vous pouvez attendre ici)'; rep.style.display = 'none';
      demanderEinstein(d.compagnie, dem, null, selType.value, function (n, ph) { btn.textContent = texteEtape('Einstein travaille encore', n, ph); }).then(function (r) {
        btn.disabled = false; btn.textContent = 'Créer la page avec Einstein';
        var cb = r.brouillon.contenu || {}, aContenu = (cb.sections || []).length || (cb.faq || []).length || (cb.blocs || []).length || r.brouillon.intro;
        if (!r.brouillon.vins.length && !aContenu) { rep.className = 'pgv-ein-rep erreur'; rep.textContent = texteRep(r); rep.style.display = ''; return; }
        r.brouillon.menu = { ou: qMenu.sel.value };
        self.editer(null, r.brouillon, texteRep(r), dem, cRel.checked && extCapture());
      }).catch(function (e) { btn.disabled = false; btn.textContent = 'Créer la page avec Einstein'; rep.className = 'pgv-ein-rep erreur'; rep.textContent = A.erreurTexte ? A.erreurTexte(e) : String(e.message || e); rep.style.display = ''; });
    };
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) btn.onclick(); });
    this.einTa = ta; this.einBtn = btn;
    return h('div.pgv-ein', [
      h('h3', [A.maxai && A.maxai.avatar ? A.maxai.avatar(28) : null, h('span', 'Demandez à Einstein')]),
      h('p', { text: 'Dites ce que vous voulez : Einstein choisit les véhicules du site, écrit le titre et le texte en français et en anglais. Vous voyez le résultat avant d\'enregistrer.' }),
      ta,
      h('div.ex', EXEMPLES.map(function (x) { return h('button.btn.petit.fantome', { type: 'button', text: x, onclick: function () { ta.value = x; ta.focus(); } }); })),
      h('label', { style: { display: 'block', fontWeight: 'bold', margin: '10px 0 4px' } }, ['Où mettre cette page sur le site ?', qMenu.sel]), qMenu.exp,
      h('div.b', [selType, ' ', btn, ' ', zRel]),
      rep,
      this.zoneLecons()
    ]);
  };
  /* 16 déc. : ce qu'Einstein a retenu de vos demandes (préférences durables) */
  Vue.prototype.zoneLecons = function () {
    var self = this, d = this.rep || {}, lecons = d.lecons || [];
    var liste = h('div');
    lecons.forEach(function (x) {
      liste.appendChild(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '4px 0', borderTop: '1px solid var(--trait)' } }, [
        h('span', { style: { flex: '1' }, text: x.texte + (x.cie ? '' : ' (toutes les concessions)') }),
        h('button.btn.petit.fantome', { type: 'button', text: 'Oublier', onclick: function () { poster({ action: 'pagesVehiculesEinstein', mode: 'lecon', op: 'retirer', compagnie: d.compagnie, id: x.id }).then(function () { A.toast('Leçon oubliée.', 'ok'); self.charger(); }).catch(function (e) { A.toast(String(e.message || e), 'erreur'); }); } })]));
    });
    var inL = h('input.saisie', { placeholder: 'Ex. : « jamais de vidéo », « toujours un tableau des versions »' });
    var cT = h('input', { type: 'checkbox' });
    var ajout = h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginTop: '6px' } }, [inL, h('label', { style: { display: 'inline-flex', gap: '4px', alignItems: 'center', fontSize: '14px' } }, [cT, 'Toutes les concessions']),
      h('button.btn.petit', { type: 'button', text: 'Ajouter', onclick: function () { var t = inL.value.trim(); if (t.length < 6) { inL.focus(); return; }
        poster({ action: 'pagesVehiculesEinstein', mode: 'lecon', op: 'ajouter', compagnie: d.compagnie, texte: t, toutes: cT.checked }).then(function () { A.toast('Einstein s\'en souviendra.', 'ok'); self.charger(); }).catch(function (e) { A.toast(String(e.message || e), 'erreur'); }); } })]);
    return h('details', { style: { marginTop: '10px' } }, [h('summary', { style: { cursor: 'pointer', fontWeight: 'bold' }, text: 'Ce qu\'Einstein a retenu (' + lecons.length + ')' }),
      h('p', { style: { margin: '6px 0', fontSize: '14px', color: 'var(--encre-3)' }, text: 'Vos préférences pour toutes les prochaines pages. Einstein en retient aussi tout seul quand vous lui dites « toujours… » ou « jamais… ».' }), liste, ajout]);
  };
  Vue.prototype.carte = function (p) {
    var self = this, el = p.enLigne || {}, ret = p.etat === 'retiree';
    var etat = ret ? h('span.pgv-puce.gris', 'Retirée') : el.installe ? h('span.pgv-puce.vert', 'En ligne — se met à jour seule') : h('span.pgv-puce.ambre', 'Pas encore dans D2C');
    var manquent = (p.choisis || []).filter(function (c) { return !c.montre; });
    return h('div.pgv-carte', [
      h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' } }, [h('h3', { text: p.titre }), etat, h('span.pgv-puce', p.id)]),
      h('div.s', { text: p.montres + ' véhicule' + (p.montres > 1 ? 's' : '') + ' sur la page' + (manquent.length ? ' · ' + manquent.length + ' plus montré' + (manquent.length > 1 ? 's' : '') + ' (vendu ou plus sur le site)' : '') }),
      p.adresse ? h('div.s', [el.installe ? 'En ligne : ' : 'Adresse prévue : ', h('a', { href: p.adresse, target: '_blank', rel: 'noopener', text: p.adresse })]) : null,
      h('div.s', { style: { fontWeight: 'bold' }, text: (p.menu && p.menu.ou === 'TOP') ? 'Menu du site : un onglet à elle dans le haut du site (« ' + (p.menu.titre || p.titre) + ' »)' + (el.installe ? '' : ' (ajouté à la publication)') : (p.menu && p.menu.nom) ? 'Menu du site : dans la liste sous « ' + p.menu.nom + ' »' + (el.installe ? '' : ' (ajouté à la publication)') : 'Menu du site : pas dans le menu — on y arrive par Google, une publicité ou un lien. « Modifier » pour la placer.' }),
      p.stats ? h('div.s', { style: { fontWeight: 'bold' }, text: p.stats.vues + ' vues · ' + p.stats.visiteurs + ' visiteurs · ' + p.stats.demandes + ' demande' + (p.stats.demandes > 1 ? 's' : '') + ' (30 jours, Google Analytics)' }) : (el.installe ? h('div.s', { text: 'Pas encore de visites mesurées (Google Analytics, 30 jours).' }) : null),
      h('div.b', [
        h('button.btn' + (p.modele ? '.primaire' : '.fantome'), { type: 'button', text: p.modele ? '★ Page modèle' : '☆ Faire une page modèle', title: 'Einstein s\'inspire des pages modèles pour les prochaines pages', onclick: function () { poster({ action: 'pagesVehiculesEinstein', mode: 'modele', id: p.id, modele: !p.modele }).then(function (r) { A.toast(r.modele ? 'Einstein s\'en inspirera pour les prochaines pages.' : 'Ce n\'est plus une page modèle.', 'ok'); self.charger(); }).catch(function (e) { A.toast(String(e.message || e), 'erreur'); }); } }),
        h('button.btn', { type: 'button', text: 'Modifier (avec Einstein)', onclick: function () { self.editer(p); } }),
        h('button.btn', { type: 'button', text: 'Aperçu', onclick: function () { self.apercu(p); } }),
        h('button.btn', { type: 'button', text: 'Publier dans D2C', onclick: function () { self.d2c(p); } }),
        h('button.btn', { type: 'button', text: 'Vérifier en ligne', onclick: function (e) { self.verifier(p, e.target); } }),
        h('button.btn.fantome', { type: 'button', text: ret ? 'Remettre' : 'Retirer', onclick: function () { self.retirer(p, ret); } })
      ])
    ]);
  };
  Vue.prototype.editer = function (p, br, remarque, demande, relireAuto) {
    var self = this, d = this.rep, cie = d.compagnie, choisis = (br ? br.vins : p ? p.vins : []).slice(), filtre = '', genre = '';
    var src = br || p || null;
    var inT = h('input.saisie', { value: src ? src.titre : '', placeholder: 'ex. Camions Silverado en vedette' });
    var inTe = h('input.saisie', { value: src ? src.titreEn : '', placeholder: 'ex. Featured Silverado trucks' });
    var inI = h('textarea.saisie', { placeholder: 'Une ou deux phrases (facultatif)' }); inI.value = src ? src.intro : '';
    var inIe = h('textarea.saisie', { placeholder: 'In English (optional)' }); inIe.value = src ? src.introEn : '';
    var inS = h('input.saisie', { value: (p && p.slug) || (br ? br.slug : ''), placeholder: 'se remplit avec le titre' });
    var inSe = h('input.saisie', { value: (p && p.slugEn) || (br ? br.slugEn : ''), placeholder: 'se remplit avec le titre anglais' });
    var contenu = JSON.parse(JSON.stringify((src && src.contenu) || { sections: [], faq: [] }));
    contenu.sections = contenu.sections || []; contenu.faq = contenu.faq || []; contenu.blocs = contenu.blocs || [];
    var zoneC = h('div.pgv-contenu');
    /* 16 déc. : place dans le menu du site (D2C › Main Menu) */
    var menuAct = (p && p.menu && p.menu.ou) || (br && br.menu && br.menu.ou) || '';
    var cmEd = choixMenu(d.menus, menuAct, false), selMenu = cmEd.sel;
    var inOng = h('input.saisie', { maxlength: '25', placeholder: 'ex. iX4 2027', value: (p && p.menu && p.menu.titre) || (br && br.menu && br.menu.titre) || '' });
    var zOng = h('label', ['Nom sur le bouton (court, 25 caractères)', inOng]);
    var majOng = function () { zOng.style.display = selMenu.value ? '' : 'none'; };
    selMenu.addEventListener('change', majOng); majOng();
    /* 15 déc. — page de promotion : la case « JE VEUX ÉCONOMISER » de chaque véhicule montre le rabais du constructeur lu sur sa fiche */
    var promo = JSON.parse(JSON.stringify((src && src.promo) || { actif: false, motif: 'employ', bandeau: '', bandeauEn: '', sous: '', sousEn: '', modeles: [], fin: '' }));
    var cPromo = h('input', { type: 'checkbox' }); cPromo.checked = !!promo.actif;
    var inMotif = h('input.saisie', { value: promo.motif || '', placeholder: 'ex. employ (vide = tous les rabais)' });
    var inBan = h('input.saisie', { value: promo.bandeau || '', placeholder: 'ex. Prix des employés GM' });
    var inBanE = h('input.saisie', { value: promo.bandeauEn || '', placeholder: 'ex. GM Employee Pricing' });
    var inSous = h('input.saisie', { value: promo.sous || '', placeholder: 'Une phrase sous le titre (facultatif)' });
    var inSousE = h('input.saisie', { value: promo.sousEn || '', placeholder: 'In English (optional)' });
    var inMod = h('input.saisie', { value: (promo.modeles || []).join(', '), placeholder: 'ex. Tahoe, Suburban, Yukon' });
    var inFin = h('input.saisie', { type: 'date', value: promo.fin || '' });
    function lirePromo() {
      return { actif: cPromo.checked, motif: inMotif.value.trim(), bandeau: inBan.value, bandeauEn: inBanE.value, sous: inSous.value, sousEn: inSousE.value,
        modeles: inMod.value.split(/[,;]+/).map(function (x) { return x.trim(); }).filter(Boolean), fin: inFin.value };
    }
    function rabaisDe(x) {
      var m = String(inMotif.value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), t = 0;
      (x.rabais || []).forEach(function (r) { var n = String((r.nom || '') + ' ' + (r.nomEn || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); if (r.montant > 0 && (!m || n.indexOf(m) >= 0)) t += r.montant; });
      return t;
    }
    function modeleOk(x) {
      var mods = lirePromo().modeles; if (!mods.length) return true;
      var t = ' ' + String((x.modele || '') + ' ' + (x.nom || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ') + ' ';
      return mods.some(function (m) { m = m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); return m && t.indexOf(' ' + m + ' ') >= 0; });
    }
    var zoneP = h('div.pgv-bloc', { style: { display: cPromo.checked ? '' : 'none' } }, [
      h('p', { style: { margin: '0 0 8px', fontSize: '13px', color: 'var(--encre-3)' }, text: 'Grand bandeau « Jusqu\'à … de rabais » et, sur chaque véhicule, la case « JE VEUX ÉCONOMISER » avec le rabais affiché sur sa fiche du site (le formulaire va au CRM, comme Location BMW). Sans véhicule choisi, la page prend d\'elle-même tous les véhicules de ces modèles qui ont le rabais.' }),
      h('div.pgv-form', [h('label', ['Rabais à montrer (mot du nom)', inMotif]), h('label', ['Modèles', inMod]), h('label', ['Étiquette du bandeau', inBan]), h('label', ['Étiquette (anglais)', inBanE]),
        h('label', ['Phrase sous le titre', inSous]), h('label', ['Phrase (anglais)', inSousE]), h('label', ['Fin de l\'offre (facultatif)', inFin])]),
      h('button.btn', { type: 'button', text: 'Choisir tous les véhicules de ces modèles avec le rabais', onclick: function () {
        choisis = vs.filter(function (x) { return x.montrable && modeleOk(x) && rabaisDe(x) > 0; }).sort(function (a, b) { return rabaisDe(b) - rabaisDe(a); }).map(function (x) { return x.vin; }).slice(0, d.max || 60);
        A.toast(choisis.length + ' véhicule(s) choisi(s).', choisis.length ? 'ok' : 'attention'); dessiner(); } })
    ]);
    cPromo.addEventListener('change', function () { zoneP.style.display = cPromo.checked ? '' : 'none'; dessiner(); });
    inMotif.addEventListener('input', function () { dessiner(); });
    function champ(obj, cle, etiq, long) {
      var el = h(long ? 'textarea.saisie' : 'input.saisie', { placeholder: etiq }); el.value = obj[cle] || '';
      el.addEventListener('input', function () { obj[cle] = el.value; });
      return h('label', [etiq, el]);
    }
    function dessinerContenu() {
      A.vider(zoneC);
      if (!contenu.seo) contenu.seo = { titre: '', titreEn: '', description: '', descriptionEn: '', motsCles: [] };
      zoneC.appendChild(h('h3', { style: { margin: '14px 0 6px' }, text: 'Google (titre et description de la page)' }));
      zoneC.appendChild(h('div.pgv-bloc', [h('div.pgv-form', [champ(contenu.seo, 'titre', 'Titre pour Google (60 car.)'), champ(contenu.seo, 'titreEn', 'Google title (English)'), champ(contenu.seo, 'description', 'Description pour Google (120 à 155 car.)', true), champ(contenu.seo, 'descriptionEn', 'Google description (English)', true)]),
        (contenu.seo.motsCles || []).length ? h('div.s', { style: { fontSize: '14px', color: 'var(--encre-3)' }, text: 'Mots-clés : ' + contenu.seo.motsCles.join(', ') }) : null]));
      zoneC.appendChild(h('h3', { style: { margin: '14px 0 6px' }, text: 'Sections (' + contenu.sections.length + ')' }));
      contenu.sections.forEach(function (x, i) {
        zoneC.appendChild(h('div.pgv-bloc', [
          h('div.pgv-form', [champ(x, 'titre', 'Titre de la section'), champ(x, 'titreEn', 'Section title (English)'), champ(x, 'texte', 'Texte', true), champ(x, 'texteEn', 'Text (English)', true)]),
          h('button.btn.fantome', { type: 'button', text: 'Retirer cette section', onclick: function () { contenu.sections.splice(i, 1); dessinerContenu(); } })]));
      });
      zoneC.appendChild(h('button.btn', { type: 'button', text: '+ Section', onclick: function () { contenu.sections.push({ titre: '', titreEn: '', texte: '', texteEn: '' }); dessinerContenu(); } }));
      zoneC.appendChild(h('h3', { style: { margin: '14px 0 6px' }, text: 'Questions fréquentes (' + contenu.faq.length + ')' }));
      contenu.faq.forEach(function (x, i) {
        zoneC.appendChild(h('div.pgv-bloc', [
          h('div.pgv-form', [champ(x, 'q', 'Question'), champ(x, 'qEn', 'Question (English)'), champ(x, 'r', 'Réponse', true), champ(x, 'rEn', 'Answer (English)', true)]),
          h('button.btn.fantome', { type: 'button', text: 'Retirer cette question', onclick: function () { contenu.faq.splice(i, 1); dessinerContenu(); } })]));
      });
      zoneC.appendChild(h('button.btn', { type: 'button', text: '+ Question', onclick: function () { contenu.faq.push({ q: '', qEn: '', r: '', rEn: '' }); dessinerContenu(); } }));
      /* 15 déc. : blocs libres (HTML, animations CSS, vidéo YouTube / Vimeo, galerie, bannière) — Einstein les écrit, on peut les retoucher */
      contenu.blocs = contenu.blocs || [];
      zoneC.appendChild(h('h3', { style: { margin: '14px 0 6px' }, text: 'Blocs libres (' + contenu.blocs.length + ')' }));
      zoneC.appendChild(h('p', { style: { margin: '0 0 6px', fontSize: '13px', color: 'var(--encre-3)' }, text: 'Bannières, animations, vidéos, galeries… en HTML. Retirés au serveur : scripts, onclick, formulaires, vidéos autres que YouTube / Vimeo. Demandez-les plutôt à Einstein.' }));
      contenu.blocs.forEach(function (x, i) {
        var sel = h('select.saisie', [['haut', 'En haut (sous le titre)'], ['milieu', 'Au milieu (sous les véhicules)'], ['bas', 'En bas (après les questions)']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
        sel.value = x.position || 'milieu'; sel.addEventListener('change', function () { x.position = sel.value; });
        var vue = h('iframe.pgv-apercu', { title: 'Aperçu du bloc', sandbox: '', style: { height: '220px' } });
        function montrer() { vue.srcdoc = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@4.6.2/dist/css/bootstrap.min.css"><div class="container-fluid">' + videosApercu(x.html || '') + '</div>'; }
        var ta = champ(x, 'html', 'HTML (français)', true), taE = champ(x, 'htmlEn', 'HTML (anglais)', true);
        [ta, taE].forEach(function (l) { var t = l.querySelector('textarea'); t.style.fontFamily = 'monospace'; t.style.minHeight = '120px'; t.addEventListener('input', montrer); });
        montrer();
        zoneC.appendChild(h('div.pgv-bloc', [
          h('div.pgv-form', [champ(x, 'nom', 'Nom du bloc'), h('label', ['Place', sel]), ta, taE]),
          h('div', { style: { fontSize: '13px', margin: '6px 0 2px' }, text: 'Aperçu (français)' }), vue,
          h('button.btn.fantome', { type: 'button', text: 'Retirer ce bloc', onclick: function () { contenu.blocs.splice(i, 1); dessinerContenu(); } })]));
      });
      zoneC.appendChild(h('button.btn', { type: 'button', text: '+ Bloc libre', onclick: function () { contenu.blocs.push({ position: 'milieu', nom: '', html: '', htmlEn: '' }); dessinerContenu(); } }));
    }
    var sAuto = !p && !br, seAuto = !p && !br;
    inT.addEventListener('input', function () { if (sAuto) inS.value = slug(inT.value); });
    inTe.addEventListener('input', function () { if (seAuto) inSe.value = slug(inTe.value); });
    inS.addEventListener('input', function () { sAuto = false; }); inSe.addEventListener('input', function () { seAuto = false; });
    var compte = h('b'), grille = h('div.pgv-grille');
    var rech = h('input.saisie', { type: 'search', placeholder: 'Chercher (modèle, année, # stock)…' });
    var selGenre = h('select.saisie', [h('option', { value: '', text: 'Neufs et occasions' }), h('option', { value: 'neuf', text: 'Neufs' }), h('option', { value: 'occasion', text: 'Occasions' }), h('option', { value: 'demo', text: 'Démos' })]);
    var vs = (d.vehicules || []).slice();
    var parVin = {}; vs.forEach(function (x) { parVin[x.vin] = x; });

    /* 17 déc. : démos achetées (BMW FS, Manheim) qui ne sont pas sur le site. PDSF − rabais démo = prix final.
       Rabais proposé = marge disponible (PDSF − coût − frais) − marge à garder. Le coût et la marge ne sortent jamais sur la page. */
    var horsSel = {}; Object.keys((p && p.hors) || {}).forEach(function (v) { horsSel[v] = Object.assign({}, p.hors[v]); });
    var horsC = (d.horsSite || []).slice(), montantsH = !!d.montants;
    Object.keys(horsSel).forEach(function (v) { if (!horsC.some(function (c) { return c.vin === v; })) { var x = horsSel[v]; horsC.unshift({ vin: v, nom: x.nom, annee: x.annee, km: x.km, pdsf: x.pdsf, photo: (x.photos || [])[0], photos: x.photos || [], cout: x.cout }); } });
    var zoneH = h('div.pgv-hors');
    function nb(v) { var n = parseFloat(String(v || '').replace(/[^0-9.,\-]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; }
    function dessinerHors() {
      A.vider(zoneH);
      if (!horsC.length) return;
      zoneH.appendChild(h('h4', { style: { margin: '14px 0 4px' }, text: 'Démos achetées pas sur le site (' + horsC.length + ')' }));
      zoneH.appendChild(h('p', { style: { margin: '0 0 6px', fontSize: '14px', color: 'var(--encre-3)' }, text: 'Cochez pour les mettre sur la page avec les photos de BMW FS (améliorées). La page montre le PDSF, le rabais démo et le prix final.' + (montantsH ? ' Rabais total = marge disponible − marge à garder + rabais additionnel (2 000 $ par défaut).' : '') }));
      horsC.forEach(function (c) {
        var sel = horsSel[c.vin], on = choisis.indexOf(c.vin) >= 0 && !!sel;
        var x = sel || { pdsf: c.pdsf || 0, frais: 0, garder: 0, plus: 2000, rabais: 0 };
        var inP = h('input.saisie', { type: 'text', inputmode: 'numeric', value: x.pdsf ? String(x.pdsf) : '', placeholder: 'PDSF', style: { width: '110px' } });
        var inF = h('input.saisie', { type: 'text', inputmode: 'numeric', value: x.frais ? String(x.frais) : '', placeholder: '0', style: { width: '90px' } });
        var inG = h('input.saisie', { type: 'text', inputmode: 'numeric', value: x.garder ? String(x.garder) : '', placeholder: '0', style: { width: '90px' } });
        var inA = h('input.saisie', { type: 'text', inputmode: 'numeric', value: String(x.plus === undefined ? 2000 : (x.plus || 0)), placeholder: '0', style: { width: '90px' } });
        var inR = h('input.saisie', { type: 'text', inputmode: 'numeric', value: x.rabais ? String(x.rabais) : '', placeholder: 'Rabais', style: { width: '110px' } });
        var info = h('div', { style: { fontSize: '14px' } });
        var rabaisTouche = !!(sel && sel.rabais);
        function calc(auto) {
          var pdsf = nb(inP.value), frais = nb(inF.value), garder = nb(inG.value), plus = nb(inA.value);
          var marge = montantsH && c.cout > 0 && pdsf > 0 ? pdsf - c.cout - frais : null;
          if (auto && !rabaisTouche && marge !== null) inR.value = String(Math.max(0, Math.round(marge - garder + plus)));
          var rab = nb(inR.value), fin = pdsf > 0 ? pdsf - rab : 0;
          var t = [];
          if (montantsH && c.cout > 0) t.push('Coût ' + argent(c.cout) + (frais ? ' + frais ' + argent(frais) : ''));
          if (marge !== null) t.push('Marge disponible ' + (marge >= 0 ? argent(marge) : '−' + argent(-marge)));
          if (pdsf > 0) t.push('Prix final ' + argent(fin));
          if (marge !== null && rab > marge) t.push('vendu ' + argent(rab - marge) + ' sous le prix payé');
          info.textContent = t.join(' · ');
          info.style.color = marge !== null && rab > marge + plus ? '#b42318' : '';
          if (horsSel[c.vin]) { horsSel[c.vin].pdsf = pdsf; horsSel[c.vin].frais = frais; horsSel[c.vin].garder = garder; horsSel[c.vin].plus = plus; horsSel[c.vin].rabais = rab; }
        }
        [inP, inF, inG, inA].forEach(function (i) { i.addEventListener('input', function () { calc(true); }); });
        inR.addEventListener('input', function () { rabaisTouche = true; calc(false); });
        var cb = h('input', { type: 'checkbox' }); cb.checked = on;
        cb.onchange = function () {
          var i = choisis.indexOf(c.vin);
          if (cb.checked) {
            if (i < 0) { if (choisis.length >= (d.max || 60)) { cb.checked = false; A.toast('Au plus ' + (d.max || 60) + ' véhicules.', 'attention'); return; } choisis.push(c.vin); }
            horsSel[c.vin] = horsSel[c.vin] || { pdsf: 0, frais: 0, garder: 0, plus: 2000, rabais: 0 }; calc(true);
          } else { if (i >= 0) choisis.splice(i, 1); delete horsSel[c.vin]; }
          compte.textContent = choisis.length + ' choisi' + (choisis.length > 1 ? 's' : '');
        };
        var ph = (c.photos || []).slice(0, 6);
        zoneH.appendChild(h('div', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px', padding: '10px', border: '1px solid var(--trait)', borderRadius: '10px', marginBottom: '8px', background: '#fff' } }, [
          h('div', { style: { display: 'flex', gap: '4px', alignItems: 'flex-start' } }, [cb].concat(ph.length ? ph.map(function (u, k) { return h('img', { src: u, alt: '', loading: 'lazy', style: { width: k ? '56px' : '120px', aspectRatio: '4/3', objectFit: 'cover', borderRadius: '6px', filter: 'brightness(1.06) contrast(1.08) saturate(1.12)' } }); }) : [h('span', { text: 'Pas de photo' })])),
          h('div', [
            h('div', { style: { fontWeight: 'bold', fontSize: '16px' }, text: (c.nom || c.vin) + (c.version ? ' ' + c.version : '') }),
            h('div', { style: { fontSize: '14px', color: 'var(--encre-3)' }, text: [km(c.km), c.acheteLe ? 'acheté le ' + c.acheteLe : '', c.stock ? '# ' + c.stock : '', 'NIV …' + String(c.vin).slice(-8), (c.photos || []).length + ' photos'].filter(Boolean).join(' · ') }),
            c.statut ? h('div', { style: { fontSize: '13px', fontWeight: 'bold', color: c.statut === 'inconnu' ? '#b45309' : '#047857' }, text: c.statut === 'stock' ? 'Chez nous (registre)' : c.statut === 'demo' ? 'Démo chez nous (Neufs)' : 'Pas dans nos registres : peut-être déjà revendu' }) : null,
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end', margin: '6px 0' } }, [
              h('label', ['PDSF', inP]), montantsH ? h('label', ['Frais', inF]) : null, montantsH ? h('label', ['Marge à garder', inG]) : null, h('label', ['Rabais additionnel', inA]), h('label', ['Rabais total', inR])
            ]),
            info
          ])
        ]));
        calc(!sel);
      });
    }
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
          h('div.t', [h('span.n', { text: x.nom || [x.annee, x.marque, x.modele].join(' ') }), h('span.d', { text: [genreTxt(x.genre), x.stock ? '# ' + x.stock : '', x.genre !== 'neuf' ? km(x.km) : ''].filter(Boolean).join(' · ') }), h('span.p', { text: argent(x.prix) || 'Sans prix' }), cPromo.checked && rabaisDe(x) > 0 ? h('span.d', { style: { color: '#0b5cad', fontWeight: 'bold' }, text: 'Rabais ' + argent(rabaisDe(x)) }) : null])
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
    var eTa = h('textarea.saisie', { placeholder: 'Posez une question (« où est cette page sur le site ? ») ou demandez un changement (« ajoute les Equinox », « texte plus court »)' });
    var eRep = h('div.pgv-ein-rep', { style: { display: remarque ? '' : 'none' }, text: remarque ? 'Einstein : ' + remarque : '' });
    var eBtn = h('button.btn.primaire', { type: 'button', text: 'Demander un changement' });
    eBtn.onclick = function () {
      var dem = eTa.value.trim(); if (dem.length < 4) { eTa.focus(); return; }
      eBtn.disabled = true; eBtn.textContent = 'Einstein cherche, écrit et vérifie… (jusqu\'à 15 min)';
      demanderEinstein(cie, dem, { titre: inT.value, titreEn: inTe.value, intro: inI.value, introEn: inIe.value, slug: inS.value, slugEn: inSe.value, vins: choisis, contenu: contenu, promo: lirePromo() }, '', function (n, ph) { eBtn.textContent = texteEtape('Einstein travaille encore', n, ph); }).then(function (r) {
        var b = r.brouillon; eBtn.disabled = false; eBtn.textContent = 'Demander un changement';
        inT.value = b.titre; inTe.value = b.titreEn; inI.value = b.intro; inIe.value = b.introEn;
        if (!p) { inS.value = b.slug; inSe.value = b.slugEn; }
        if (b.vins.length) choisis = b.vins.slice();
        if (b.contenu) { contenu = JSON.parse(JSON.stringify(b.contenu)); dessinerContenu(); }
        if (b.promo) { cPromo.checked = !!b.promo.actif; zoneP.style.display = cPromo.checked ? '' : 'none'; inMotif.value = b.promo.motif || ''; inBan.value = b.promo.bandeau || ''; inBanE.value = b.promo.bandeauEn || '';
          inSous.value = b.promo.sous || ''; inSousE.value = b.promo.sousEn || ''; inMod.value = (b.promo.modeles || []).join(', '); if (b.promo.fin) inFin.value = b.promo.fin; }
        eRep.className = 'pgv-ein-rep'; eRep.textContent = 'Einstein : ' + texteRep(r); eRep.style.display = '';
        eTa.value = ''; dessiner();
      }).catch(function (e) { eBtn.disabled = false; eBtn.textContent = 'Demander un changement'; eRep.className = 'pgv-ein-rep erreur'; eRep.textContent = A.erreurTexte ? A.erreurTexte(e) : String(e.message || e); eRep.style.display = ''; });
    };
    var qBtn = h('button.btn', { type: 'button', text: 'Poser une question', title: 'Einstein répond sans rien changer à la page' });
    qBtn.onclick = function () {
      var q = eTa.value.trim(); if (q.length < 3) { eTa.focus(); return; }
      qBtn.disabled = true; qBtn.textContent = 'Einstein réfléchit…';
      poster({ action: 'pagesVehiculesEinstein', mode: 'question', compagnie: cie, question: q, page: { id: p ? p.id : '', titre: inT.value, titreEn: inTe.value, intro: inI.value, slug: inS.value, vins: choisis, contenu: contenu, promo: lirePromo(), menu: { ou: selMenu.value, titre: inOng.value.trim(), titreEn: inOng.value.trim() } } }, 120000).then(function (r) {
        qBtn.disabled = false; qBtn.textContent = 'Poser une question';
        if (!r.question) throw new Error(SCRIPT_PAS_A_JOUR);
        eRep.className = 'pgv-ein-rep'; eRep.style.whiteSpace = 'pre-wrap'; eRep.textContent = 'Q : ' + q + '\n\nEinstein : ' + r.reponse; eRep.style.display = '';
      }).catch(function (e) { qBtn.disabled = false; qBtn.textContent = 'Poser une question'; eRep.className = 'pgv-ein-rep erreur'; eRep.textContent = A.erreurTexte ? A.erreurTexte(e) : String(e.message || e); eRep.style.display = ''; });
    };
    var rBtn = h('button.btn', { type: 'button', text: 'Einstein relit la page', title: 'Einstein regarde la page telle qu\'elle s\'affiche (captures d\'écran) et corrige ce qui est laid ou cassé', style: { display: extCapture() ? '' : 'none' } });
    rBtn.onclick = function () {
      var pg = { titre: inT.value, titreEn: inTe.value, intro: inI.value, introEn: inIe.value, slug: inS.value, slugEn: inSe.value, vins: choisis, contenu: contenu, promo: lirePromo() };
      rBtn.disabled = true; eBtn.disabled = true; rBtn.textContent = 'Captures de la page…';
      capturerPage(cie, pg).then(function (imgs) {
        if (!imgs.length) throw new Error('Aucune capture : cliquez l\'icône de l\'extension Automax ← Imports en haut de Chrome, puis « Autoriser Einstein » (une seule fois), et réessayez.');
        rBtn.textContent = 'Einstein relit la page… (jusqu\'à 4 min)';
        return poster({ action: 'pagesVehiculesEinstein', compagnie: cie, demande: eTa.value.trim() || 'Relis la page et améliore-la.', page: pg, images: imgs }, 350000).then(function (r0) { return suivreEinstein(r0, function (n, ph) { rBtn.textContent = texteEtape('Einstein relit encore', n, ph); }); });
      }).then(function (r) {
        var b = r.brouillon; rBtn.disabled = false; eBtn.disabled = false; rBtn.textContent = 'Einstein relit la page';
        inT.value = b.titre; inTe.value = b.titreEn; inI.value = b.intro; inIe.value = b.introEn;
        if (b.vins.length) choisis = b.vins.slice();
        if (b.contenu) { contenu = JSON.parse(JSON.stringify(b.contenu)); dessinerContenu(); }
        eRep.className = 'pgv-ein-rep'; eRep.textContent = 'Einstein : ' + texteRep(r); eRep.style.display = ''; dessiner();
      }).catch(function (e) { rBtn.disabled = false; eBtn.disabled = false; rBtn.textContent = 'Einstein relit la page'; eRep.className = 'pgv-ein-rep erreur'; eRep.textContent = A.erreurTexte ? A.erreurTexte(e) : String(e.message || e); eRep.style.display = ''; });
    };
    eTa.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) eBtn.onclick(); });
    var corps = h('div', [
      h('div.pgv-ein', { style: { marginBottom: '12px' } }, [h('h3', [A.maxai && A.maxai.avatar ? A.maxai.avatar(24) : null, h('span', 'Einstein')]), eRep, eTa, h('div.b', [eBtn, ' ', qBtn, ' ', rBtn])]),
      h('div.pgv-form', [
        h('label', ['Titre', inT]), h('label', ['Titre en anglais', inTe]),
        h('label', ['Introduction', inI]), h('label', ['Introduction en anglais', inIe]),
        h('label', ['Adresse de la page (français)', inS]), h('label', ['Adresse de la page (anglais)', inSe]),
        h('label', ['Où mettre cette page sur le site ?', selMenu, cmEd.exp]), zOng
      ]),
      h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '10px 0 6px', fontWeight: 'bold' } }, [cPromo, 'Page de promotion (rabais du constructeur, « JE VEUX ÉCONOMISER »)']),
      zoneP,
      h('div.pgv-choix-barre', [rech, selGenre, compte, h('button.btn.fantome', { type: 'button', text: 'Tout enlever', onclick: function () { choisis = []; dessiner(); } })]),
      h('p', { style: { margin: '0 0 6px', fontSize: '13px', color: 'var(--encre-3)' }, text: 'Cliquez les véhicules dans l\'ordre voulu sur la page. Les prix, photos et km viennent du site ; un véhicule vendu sort tout seul.' }),
      grille,
      zoneH,
      zoneC
    ]);
    dessiner(); dessinerContenu(); dessinerHors();
    if (relireAuto) setTimeout(function () { if (document.body.contains(rBtn)) rBtn.onclick(); }, 400);
    A.modale({ titre: p ? 'Modifier ' + p.id : (br ? 'Page préparée par Einstein — ' : 'Nouvelle page — ') + ((d.sites || []).filter(function (s) { return s.cie === cie; })[0] || {}).nom, corps: corps, large: true,
      boutons: [{ texte: 'Annuler', action: function (f) { f(); return false; } },
        { texte: 'Enregistrer', classe: 'primaire', action: function (f, b) {
          var pr = lirePromo();
          var infoP = (contenu.sections || []).length || (contenu.faq || []).length || (contenu.blocs || []).length;
          if (!choisis.length && !(pr.actif && pr.modeles.length) && !infoP) { A.toast('Choisissez au moins un véhicule, des modèles pour une promotion, ou ajoutez du contenu (page d\'information).', 'attention'); return false; }
          b.disabled = true; b.textContent = 'Enregistrement…';
          poster({ action: 'pagesVehiculesEnregistrer', page: { id: p ? p.id : '', compagnie: cie, titre: inT.value, titreEn: inTe.value, intro: inI.value, introEn: inIe.value, slug: inS.value, slugEn: inSe.value, vins: choisis, contenu: contenu, promo: pr, hors: (function () { var o = {}; Object.keys(horsSel).forEach(function (v) { if (choisis.indexOf(v) >= 0) o[v] = horsSel[v]; }); return o; })(), menu: { ou: selMenu.value, titre: inOng.value.trim(), titreEn: inOng.value.trim() } } })
            .then(function (r) { f(); A.toast(r.page.id + ' enregistrée — ' + r.page.montres + ' véhicule(s). ' + (r.page.enLigne && r.page.enLigne.installe ? 'La page du site se met à jour d\'ici 10 minutes.' : 'Pour la mettre en ligne : « Publier dans D2C ».') + (selMenu.value !== menuAct ? ' Menu changé : cliquez « Publier dans D2C » pour l\'appliquer au site.' : ''), 'ok', 9000); self.charger(); })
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
      var doc = '<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/4.6.2/css/bootstrap.min.css"><style>body{padding:12px 18px;font-family:Arial,Helvetica,sans-serif;color:#262626}</style></head><body>' + videosApercu(html) + '</body></html>';
      var f = h('iframe.pgv-apercu', { title: 'Aperçu de la page', sandbox: 'allow-popups allow-popups-to-escape-sandbox' });
      f.srcdoc = doc; corps.appendChild(f);
    }).catch(function (e) { A.vider(corps); corps.appendChild(h('div.pgv-vide', { text: String(e.message || e) })); });
    return m;
  };
  /* 15 déc. (3.7.0) : « Publier dans D2C » par l'extension Automax ← Imports ; sinon, le favori. */
  function versionExt() { var v = document.documentElement.getAttribute('data-amx-ext') || ''; var m = /^(\d+)\.(\d+)/.exec(v); return m ? Number(m[1]) * 1000 + Number(m[2]) : 0; }
  function extPages() { return versionExt() >= 3007; }
  Vue.prototype.d2c = function (p, auto) {
    var self = this, hote = (p.siteBase || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    if (!extPages()) return self.d2cFavori(p, hote);
    var etat = h('p', { text: 'L\'extension ouvre D2C (' + hote + ') en arrière-plan, crée la page ' + (p.slug ? '/' + p.slug + '.html' : '') + ' et y met le texte en français et en anglais. Une seule fois : après, la page se met à jour toute seule.' });
    var detail = h('div.pgv-ein-rep');
    var lancer = h('button.btn.primaire', { type: 'button', text: 'Publier dans D2C' });
    var corps = h('div', [etat, detail, h('p', [lancer]), h('p.legende', { text: 'Il faut être connecté à admin.d2cmedia.ca dans Chrome, sur le site ' + hote + ' (My Sites).' })]);
    var m = A.modale({ titre: 'Publier ' + p.id + ' dans D2C', corps: corps, proteger: false, boutons: [{ texte: 'Fermer', action: function (f) { f(); return false; } }] });
    lancer.onclick = function () {
      lancer.disabled = true; lancer.textContent = 'Lecture de la page…';
      A.get({ pagesVehiculesAPublier: '1' }, { delai: 90000, secours: false, lectures: false }).then(function (r) {
        var pages = (r && r.pages || []).filter(function (x) { return x.id === p.id; });
        if (!pages.length) throw new Error('Page introuvable ou retirée (le script est-il à jour ?).');
        var id = 'pv' + Date.now();
        var fin = function (d) {
          window.removeEventListener('message', ecoute);
          var res = d.resultat || {}, notes = (res.notes || []).join(' · ');
          if (d.erreur || !res.n) { lancer.disabled = false; lancer.textContent = 'Publier dans D2C'; }
          else { lancer.disabled = true; lancer.textContent = '✓ Publié'; lancer.className = 'btn'; lancer.style.background = 'var(--vert)'; lancer.style.color = '#fff'; lancer.style.borderColor = 'var(--vert)'; }
          if (Array.isArray(res.menus) && res.menus.length) poster({ action: 'pagesVehiculesEinstein', mode: 'menus', compagnie: p.compagnie, menus: res.menus }).catch(function () {});   /* 17 déc. : onglets du site lus par l'extension */
          if (d.erreur) { detail.className = 'pgv-ein-rep erreur'; detail.textContent = 'D2C : ' + d.erreur; return; }
          detail.className = 'pgv-ein-rep'; detail.textContent = (res.n ? 'Enregistré dans D2C. ' : 'Rien d\'enregistré. ') + notes + (res.n ? ' Vérification en ligne dans une minute…' : '');
          if (!res.n) return;
          setTimeout(function () {
            poster({ action: 'pagesVehiculesVerifier', id: p.id }).then(function (v) {
              var el = (v.page || {}).enLigne || {};
              if (el.installe) lancer.textContent = '✓ Publié et en ligne';
              detail.textContent = el.installe ? 'En ligne : ' + el.url + ' — elle se met maintenant à jour toute seule.' : 'Enregistrée dans D2C ; le site ne la montre pas encore (D2C prend parfois quelques minutes). « Vérifier en ligne » plus tard.';
              self.charger();
            }).catch(function () { self.charger(); });
          }, 60000);
        };
        var ecoute = function (ev) {
          var d = ev.data || {};
          if (ev.source !== window || d.type !== 'amx:d2cPagesEtat' || d.id !== id) return;
          if (d.fini) fin(d); else if (d.etape) { detail.className = 'pgv-ein-rep'; detail.textContent = d.etape; }
        };
        window.addEventListener('message', ecoute);
        lancer.textContent = 'Publication…'; detail.textContent = 'Ouverture de D2C…';
        window.postMessage({ type: 'amx:d2cPages', id: id, pages: pages }, location.origin);
      }).catch(function (e) { lancer.disabled = false; lancer.textContent = 'Publier dans D2C'; detail.className = 'pgv-ein-rep erreur'; detail.textContent = String(e.message || e); });
    };
    if (auto) setTimeout(function () { lancer.onclick(); }, 300);   /* demandé à Einstein : la publication part toute seule */
    return m;
  };
  Vue.prototype.d2cFavori = function (p, hote) {
    var corps = h('div', [
      h('p', { text: 'Une seule fois : après, la page se met à jour toute seule. Avec l\'extension « Automax ← Imports » 3.7.0, un seul bouton suffit ; sinon :' }),
      h('ol', [
        h('li', { text: 'Ouvrez admin.d2cmedia.ca, site ' + hote + ', Configurator › Custom Pages.' }),
        h('li', { text: 'Cliquez le favori « Automax → D2C (pages) » : il crée la page ' + (p.slug ? '/' + p.slug + '.html' : '') + ', y met le texte en français et en anglais, puis vérifie.' })
      ]),
      A.signets && A.signets.d2cpages ? h('p', [h('a.btn.petit.primaire', { href: A.signets.d2cpages.code, draggable: 'true', title: 'Glissez ce bouton dans votre barre de favoris', text: A.signets.d2cpages.nom, onclick: function (e) { e.preventDefault(); A.toast('Glissez ce bouton dans votre barre de favoris, puis cliquez-le dans D2C.', 'info'); } }), h('span', { text: '  ← à glisser dans la barre de favoris.' })]) : null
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

  Vue.prototype.faireDemande = function () {
    var dm = DEMANDE, d = this.rep || {}; if (!dm || this.detruit) return;
    if (dm.compagnie && d.compagnie && dm.compagnie !== d.compagnie) { this.cie = dm.compagnie; this.charger(); return; }
    DEMANDE = null;
    if (dm.type === 'creer') {
      if (!this.einTa) return;
      this.einTa.value = dm.demande || ''; this.einTa.scrollIntoView({ block: 'center' });
      if ((dm.demande || '').trim().length >= 4) this.einBtn.onclick();
      return;
    }
    if (dm.type === 'publier') {
      var p = (d.pages || []).filter(function (x) { return x.id === dm.id; })[0];
      if (!p) { A.toast('Page ' + dm.id + ' introuvable pour ' + (d.compagnie || 'cette concession') + '.', 'erreur', 8000); return; }
      this.d2c(p, true);
    }
  };
  function demander(dm) {
    DEMANDE = dm;
    if (VUE && !VUE.detruit) { if (dm.compagnie && dm.compagnie !== VUE.cie) { VUE.cie = dm.compagnie; VUE.charger(); } else VUE.faireDemande(); return; }
    location.hash = '#/marketing/pages?vue=pages';
  }
  AMX.pagesVehicules = {
    peutVoir: peutVoir,
    /* Einstein : { compagnie, demande } → Einstein prépare la page, la personne relit et enregistre. */
    creer: function (o) { demander({ type: 'creer', compagnie: o.compagnie, demande: o.demande }); },
    /* Einstein : { id, compagnie } → la fenêtre « Publier dans D2C » de cette page s'ouvre ; la personne clique. */
    publier: function (o) { demander({ type: 'publier', compagnie: o.compagnie, id: o.id }); }
  };
  AMX.section('pagesVehicules', {
    titre: 'Création page Web', icone: 'marketing', ordre: 38,
    visible: function () { return peutVoir(); },
    monter: function (conteneur, ctx) { return new Vue(conteneur, ctx); }
  });
})();
