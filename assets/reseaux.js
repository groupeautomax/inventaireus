/* Marketing › Réseaux sociaux — le Studio des publications, dans ScanAutomax (8 déc. 2026, site v=557).
   Maxime : « on peut l'installer dans scan ? » → « Oui, refais-le ». Avant (30 nov.) : un lien vers une application Claude à
   part, privée à son compte. Maintenant tout est ici, pour toute personne de la direction ou du marketing :
     - une fiche par concession (ton, liens, heures, mots-clics, marque Metricool) ;
     - le calendrier des publications Facebook et Instagram (5 semaines) ;
     - Einstein AI rédige à partir du sujet donné par l'équipe (clé du site : aucun compte Claude) ;
     - photos : les vraies photos des véhicules du site de la concession, ou des fichiers déposés ;
     - vérifications (dates, liens, Instagram, longueur, mots-clics, prix) ; approbation par la direction ;
     - envoi à Metricool en BROUILLON : rien n'est publié tout seul.
   Serveur : StudioSocial.gs (?socialStudio=1, ?socialPhotos=1, POST social*). */
(function () {
  'use strict';
  var h = AMX.h;
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var LANGS = ['Bilingue (français, puis anglais)', 'Français', 'Anglais'];
  var CHAMPS = [['nom', 'Nom de la concession'], ['marque', 'Marque'], ['ville', 'Ville'], ['site', 'Site web (https://…)'], ['lienInventaire', 'Lien inventaire'],
    ['lienService', 'Lien service'], ['lienAccessoires', 'Lien pièces et accessoires'], ['heures', 'Heures d\'ouverture', 'zone'], ['fermetures', 'Fermetures à venir (fériés, inventaire…)', 'zone'],
    ['langue', 'Langue des publications', 'langue'], ['ton', 'Ton et style de la marque', 'zone'], ['hashtags', 'Mots-clics habituels'], ['timezone', 'Fuseau horaire']];

  function perms() { return (AMX.session && AMX.session.perms) || {}; }
  function role() { return String(AMX.session && AMX.session.role || perms().role || '').toLowerCase(); }
  function peutVoir() {
    var p = perms();
    return ['proprietaire', 'admin', 'gestionnaire', 'direction_ventes', 'direction_service', 'marketing'].indexOf(role()) >= 0 || !!(p.gererUtilisateurs || p.gererAdmins);
  }
  var pad = function (n) { return ('0' + n).slice(-2); };
  var ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  function lundi(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function parse(s) { var a = String(s || '').split('T'), d = (a[0] || '').split('-').map(Number), t = (a[1] || '00:00').split(':').map(Number); return new Date(d[0], (d[1] || 1) - 1, d[2] || 1, t[0] || 0, t[1] || 0); }
  function longue(s) { var d = parse(s); return JOURS[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + MOIS[d.getMonth()] + ', ' + pad(d.getHours()) + ' h ' + pad(d.getMinutes()); }
  function hote(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }

  /* Vérifications (mêmes règles que l'ancien Studio ; le serveur refait les erreurs). [niveau, message] */
  function verifs(p, f) {
    var out = [], t = p.texte || '', quand = parse(p.date), med = p.medias || [], res = p.reseaux || [];
    if (!t.trim()) out.push(['err', 'Le texte est vide.']);
    if (!res.length) out.push(['err', 'Aucun réseau choisi.']);
    if (quand < new Date()) out.push(['err', 'La date de publication est passée.']);
    var re = /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\s+(\d{1,2})(?:er)?\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)/gi, m, bons = 0;
    while ((m = re.exec(t))) {
      var nm = m[3].toLowerCase().replace('fevrier', 'février').replace('aout', 'août').replace('decembre', 'décembre'), mi = MOIS.indexOf(nm), y = quand.getFullYear();
      if (mi < quand.getMonth() - 2) y++;
      var vrai = JOURS[new Date(y, mi, +m[2]).getDay()];
      if (vrai !== m[1].toLowerCase()) out.push(['err', '« ' + m[0] + ' » : le ' + m[2] + ' ' + nm + ' ' + y + ' tombe un ' + vrai + '.']); else bons++;
    }
    if (bons) out.push(['ok', 'Les jours de la semaine cités concordent avec le calendrier.']);
    var urls = t.match(/https?:\/\/[^\s)]+/g) || [], hs = hote(f && f.site);
    if (!urls.length) out.push(['warn', 'Aucun lien vers le site de la concession.']);
    else urls.forEach(function (u) { if (!/^https:/.test(u)) out.push(['warn', 'Lien non sécurisé : ' + u]); else if (hs && hote(u) !== hs) out.push(['warn', 'Lien vers un autre site que celui de la concession : ' + hote(u)]); });
    if (!med.length) out.push([res.indexOf('instagram') >= 0 ? 'err' : 'warn', res.indexOf('instagram') >= 0 ? 'Instagram exige au moins une photo ou une vidéo.' : 'Aucune photo ni vidéo.']);
    else if (med.length > 10) out.push(['err', 'Maximum 10 photos ou vidéos par publication.']);
    else out.push(['ok', med.length + ' photo' + (med.length > 1 ? 's' : '') + ' ou vidéo' + (med.length > 1 ? 's' : '') + '.']);
    if (t.length > 2200) out.push(['err', 'Texte trop long pour Instagram : ' + t.length + ' caractères sur 2200.']);
    var tags = (t.match(/#[\p{L}\d_]+/gu) || []).length; if (tags > 8) out.push(['warn', tags + ' mots-clics : 5 à 8 suffisent.']);
    if (/Bilingue/.test(f && f.langue || '') && t && !/\b(the|your|our|and)\b/i.test(t)) out.push(['warn', 'Concession bilingue : la version anglaise semble manquer.']);
    if (/\$|\d+\s?%|rabais|promotion|taux/i.test(t)) out.push(['warn', 'Prix, rabais ou taux mentionnés : faites-les valider par la concession.']);
    if (f && f.nom && t && t.indexOf(f.nom) < 0) out.push(['warn', 'Le nom « ' + f.nom + ' » n\'apparaît pas dans le texte.']);
    return out;
  }

  var cache = { d: null, quand: 0 };
  function charger(force) {
    if (!force && cache.d && Date.now() - cache.quand < 30000) return Promise.resolve(cache.d);
    return AMX.get({ socialStudio: 1 }, { delai: 60000 }).then(function (d) {
      AMX.verifier(d);
      if (!d.socialStudio) throw new Error('Le script n\'est pas à jour (StudioSocial.gs) : il faut le déployer.');
      cache.d = d; cache.quand = Date.now(); return d;
    });
  }

  function VueReseaux(conteneur, ctx) {
    this.el = h('div.page.soc-page');
    conteneur.appendChild(this.el);
    injecterCss();
    this.semaine = lundi(new Date());
    this.site = String(AMX.memo.lire('soc_site', '') || '');
    this.sel = null;
    this.monter();
  }
  VueReseaux.prototype.monter = function () {
    var self = this;
    AMX.vider(this.el);
    this.elTete = h('div.entete-page');
    this.elSites = h('div.soc-sites');
    this.elCorps = h('div.soc-corps', [AMX.chargeur('Studio des publications')]);
    this.el.appendChild(this.elTete); this.el.appendChild(this.elSites); this.el.appendChild(this.elCorps);
    charger().then(function (d) { self.d = d; self.dessiner(); }, function (e) {
      AMX.vider(self.elCorps).appendChild(h('div.vide', { text: AMX.erreurTexte(e) }));
    });
  };
  VueReseaux.prototype.recharger = function () {
    var self = this;
    return charger(true).then(function (d) { self.d = d; self.dessiner(); });
  };
  VueReseaux.prototype.fiche = function () { var x = this.d && this.d.fiches[this.site]; return x ? x.fiche : {}; };
  VueReseaux.prototype.post = function () { var self = this; return (this.d.posts || []).filter(function (p) { return p.id === self.sel; })[0] || null; };
  VueReseaux.prototype.dessiner = function () {
    var self = this, d = this.d;
    if (!d.sites.length) { AMX.vider(this.elCorps).appendChild(h('div.vide', { text: 'Aucune concession dans votre portée.' })); return; }
    if (!d.sites.some(function (s) { return s.cle === self.site; })) {
      var cie = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
      var s0 = d.sites.filter(function (s) { return s.cie === cie; })[0] || d.sites[0];
      this.site = s0.cle;
    }
    AMX.memo.ecrire('soc_site', this.site);
    var actions = [
      h('button.btn', { type: 'button', text: 'Fiche de la concession', onclick: function () { self.ouvrirFiche(); } })
    ];
    if (d.peutReglerMc) actions.push(h('button.btn', { type: 'button', text: d.metricool.branche ? 'Metricool ✓' : 'Brancher Metricool', onclick: function () { self.ouvrirMetricool(); } }));
    actions.push(h('button.btn', { type: 'button', text: 'Préparer la semaine avec Einstein', onclick: function () { self.ouvrirSemaine(); } }));
    actions.push(h('button.btn.primaire', { type: 'button', text: 'Nouvelle publication', onclick: function () { self.nouvelle(); } }));
    AMX.vider(this.elTete).appendChild(h('div', [h('h1', { text: 'Réseaux sociaux' }),
      h('p.sous-titre', { text: 'Les publications Facebook et Instagram des concessions : Einstein rédige, la direction approuve, puis l\'envoi part en brouillon dans Metricool. Rien n\'est publié tout seul.' })]));
    this.elTete.appendChild(h('div.actions', actions));
    AMX.vider(this.elSites);
    d.sites.forEach(function (s) {
      var n = d.posts.filter(function (p) { return p.site === s.cle && p.statut === 'a_approuver'; }).length;
      self.elSites.appendChild(h('button.soc-site' + (s.cle === self.site ? '.actif' : ''), { type: 'button', 'aria-pressed': s.cle === self.site ? 'true' : 'false',
        onclick: function () { self.site = s.cle; self.sel = null; self.dessiner(); } }, [s.nom, n ? h('span.soc-n', { text: String(n) }) : null]));
    });
    AMX.vider(this.elCorps);
    if (!d.metricool.branche) this.elCorps.appendChild(h('p.soc-avis', { text: 'Metricool n\'est pas encore branché : les publications se préparent et s\'approuvent ici ; l\'envoi à Metricool attend la clé (le propriétaire la colle avec « Brancher Metricool »).' }));
    var grille = h('div.soc-grille');
    this.elPlan = h('section.soc-plan');
    this.elCote = h('aside.soc-cote', { 'aria-live': 'polite' });
    grille.appendChild(this.elPlan); grille.appendChild(this.elCote);
    this.elCorps.appendChild(grille);
    this.dessinerPlan(); this.dessinerCote();
  };
  VueReseaux.prototype.dessinerPlan = function () {
    var self = this, d = this.d, f = this.fiche();
    AMX.vider(this.elPlan);
    this.elPlan.appendChild(h('div.soc-nav', [
      h('button.btn.petit', { type: 'button', text: '←', 'aria-label': 'Semaines précédentes', onclick: function () { self.semaine.setDate(self.semaine.getDate() - 28); self.dessinerPlan(); } }),
      h('button.btn.petit', { type: 'button', text: 'Aujourd\'hui', onclick: function () { self.semaine = lundi(new Date()); self.dessinerPlan(); } }),
      h('button.btn.petit', { type: 'button', text: '→', 'aria-label': 'Semaines suivantes', onclick: function () { self.semaine.setDate(self.semaine.getDate() + 28); self.dessinerPlan(); } })
    ]));
    for (var w = 0; w < 5; w++) {
      var a = new Date(this.semaine); a.setDate(a.getDate() + 7 * w);
      var b = new Date(a); b.setDate(b.getDate() + 7);
      var liste = d.posts.filter(function (p) { var q = parse(p.date); return p.site === self.site && q >= a && q < b; }).sort(function (x, y) { return String(x.date).localeCompare(String(y.date)); });
      var slips = h('div.soc-slips', liste.length ? liste.map(function (p) {
        var nErr = verifs(p, f).filter(function (x) { return x[0] === 'err'; }).length, q = parse(p.date);
        return h('button.soc-slip' + (p.id === self.sel ? '.actif' : ''), { type: 'button', onclick: function () { self.sel = p.id; self.dessinerPlan(); self.dessinerCote(); } }, [
          h('span.soc-slip-d', [h('span', { text: JOURS[q.getDay()] + ' ' + q.getDate() + ', ' + pad(q.getHours()) + ' h ' + pad(q.getMinutes()) }),
            h('span', { text: (p.reseaux || []).map(function (r) { return r === 'instagram' ? 'IG' : 'FB'; }).join(' · ') + (p.medias.length ? ' · ' + p.medias.length + ' média' + (p.medias.length > 1 ? 's' : '') : '') })]),
          p.medias[0] && p.medias[0].type === 'image' ? h('img.soc-slip-img', { src: p.medias[0].url, alt: '', loading: 'lazy' }) : null,
          h('span.soc-slip-t', { text: p.texte || p.theme || 'Sans texte' }),
          h('span.soc-statut.s-' + p.statut, { text: d.statuts[p.statut] || p.statut }),
          nErr ? h('span.soc-flag', { text: ' ' + nErr + ' problème' + (nErr > 1 ? 's' : '') }) : null
        ]);
      }) : [h('p.soc-vide', { text: 'Rien de prévu.' })]);
      this.elPlan.appendChild(h('div.soc-sem', [h('div.soc-sem-t', [document.createTextNode('Semaine du ' + a.getDate() + ' ' + MOIS_C[a.getMonth()]),
        h('small', { text: liste.length + ' publication' + (liste.length > 1 ? 's' : '') })]), slips]));
    }
  };

  /* ---------------------------- Le côté : une publication ---------------------------- */
  VueReseaux.prototype.dessinerCote = function () {
    var self = this, d = this.d, p = this.post(), f = this.fiche();
    AMX.vider(this.elCote);
    if (!p) {
      this.elCote.appendChild(h('h2', { text: 'Aucune publication ouverte' }));
      this.elCote.appendChild(h('p.soc-note', { text: 'Choisissez une publication dans le calendrier, créez-en une, ou demandez à Einstein de préparer la semaine à partir de vos sujets.' }));
      return;
    }
    var etat = { medias: p.medias.map(function (m) { return Object.assign({}, m); }) };
    this.etat = etat;
    var ferme = p.statut === 'envoye';
    var inNotes = h('textarea.saisie', { rows: 3, placeholder: 'Ex. : BMW X5 2026 noir saphir en salle de montre, essais routiers cette semaine, lien de la fiche du véhicule', disabled: ferme });
    inNotes.value = p.notes || '';
    var inDate = h('input.saisie', { type: 'datetime-local', disabled: ferme }); inDate.value = p.date;
    var inTheme = h('select.saisie', { disabled: ferme }, d.themes.map(function (t) { return h('option', { value: t, text: t, selected: t === p.theme }); }));
    var cFb = h('input', { type: 'checkbox', disabled: ferme }); cFb.checked = p.reseaux.indexOf('facebook') >= 0;
    var cIg = h('input', { type: 'checkbox', disabled: ferme }); cIg.checked = p.reseaux.indexOf('instagram') >= 0;
    var inTexte = h('textarea.saisie.soc-texte', { rows: 12, disabled: ferme }); inTexte.value = p.texte || '';
    var cnt = h('div.soc-cnt');
    var elMed = h('div.soc-medias'), elChk = h('ul.soc-checks'), elMsg = h('p.soc-msg');
    var lire = function () {
      return Object.assign({}, p, { notes: inNotes.value, date: inDate.value, theme: inTheme.value, texte: inTexte.value, medias: etat.medias,
        reseaux: [cFb.checked && 'facebook', cIg.checked && 'instagram'].filter(Boolean) });
    };
    var majChecks = function () {
      var x = lire();
      AMX.vider(elChk); verifs(x, f).forEach(function (v) { elChk.appendChild(h('li.' + v[0], { text: v[1] })); });
      cnt.textContent = x.texte.length + ' caractères';
    };
    var dire = function (t, bad) { elMsg.textContent = t || ''; elMsg.className = 'soc-msg' + (bad ? ' bad' : '') + (t ? ' vu' : ''); };
    var dessinerMedias = function () {
      AMX.vider(elMed);
      if (!etat.medias.length) { elMed.appendChild(h('p.soc-vide', { text: 'Aucune photo ni vidéo pour l\'instant.' })); }
      etat.medias.forEach(function (m, i) {
        elMed.appendChild(h('div.soc-mi', [
          m.type === 'video' ? h('video', { src: m.url, muted: true, playsinline: true, controls: true, preload: 'metadata' }) : h('img', { src: m.url, alt: '', loading: 'lazy' }),
          h('div.soc-mi-n', { text: (i === 0 ? 'Principale · ' : '') + (m.nom || '') }),
          ferme ? null : h('div.soc-mi-b', [
            h('button.btn.petit', { type: 'button', text: '←', disabled: !i, 'aria-label': 'Déplacer avant', onclick: function () { var t = etat.medias[i - 1]; etat.medias[i - 1] = etat.medias[i]; etat.medias[i] = t; dessinerMedias(); majChecks(); } }),
            h('button.btn.petit', { type: 'button', text: '→', disabled: i === etat.medias.length - 1, 'aria-label': 'Déplacer après', onclick: function () { var t = etat.medias[i + 1]; etat.medias[i + 1] = etat.medias[i]; etat.medias[i] = t; dessinerMedias(); majChecks(); } }),
            h('button.btn.petit', { type: 'button', text: 'Retirer', onclick: function () { etat.medias.splice(i, 1); dessinerMedias(); majChecks(); } })
          ])
        ]));
      });
    };
    var envoyer = function (op, extra, texteOk) {
      var corps = Object.assign({ action: 'socialPost', op: op, id: p.id }, extra || {});
      dire('…');
      return AMX.post(corps, { delai: 120000 }).then(function (r) {
        if (r && r.code === 'ERREURS') throw new Error(r.erreurs.join(' '));
        AMX.verifier(r);
        if (r.supprime) { self.d.posts = self.d.posts.filter(function (x) { return x.id !== r.supprime; }); self.sel = null; }
        else self.d.posts = self.d.posts.map(function (x) { return x.id === r.post.id ? r.post : x; });
        cache.quand = 0;
        self.dessinerPlan(); self.dessinerCote();
        if (texteOk) AMX.toast(texteOk, 'ok');
      }).catch(function (e) { dire(AMX.erreurTexte(e), true); });
    };
    var champs = function () { var x = lire(); return { date: x.date, theme: x.theme, notes: x.notes, texte: x.texte, reseaux: x.reseaux, medias: x.medias }; };

    var btnGen = h('button.btn.soc-act', { type: 'button', text: p.texte ? 'Réécrire avec Einstein' : 'Rédiger avec Einstein', disabled: ferme, onclick: function () {
      btnGen.disabled = true; btnGen.textContent = 'Einstein rédige…';
      var x = lire();
      AMX.post({ action: 'socialRediger', site: self.site, date: x.date, theme: x.theme, notes: x.notes, medias: x.medias }, { delai: 180000 }).then(function (r) {
        AMX.verifier(r); inTexte.value = r.texte; majChecks(); dire('Texte proposé par Einstein. Relisez-le, puis enregistrez.');
      }).catch(function (e) { dire(AMX.erreurTexte(e), true); }).then(function () { btnGen.disabled = false; btnGen.textContent = 'Réécrire avec Einstein'; });
    } });

    /* Photos du site de la concession */
    var inQ = h('input.saisie', { placeholder: 'Ex. : X5 noir, Silverado 2026, Tucson', disabled: ferme });
    var elTr = h('div.soc-trouve'), elTrMsg = h('p.soc-note');
    var chercher = function () {
      elTrMsg.textContent = 'Recherche dans les véhicules du site…'; AMX.vider(elTr);
      AMX.get({ socialPhotos: 1, site: self.site, q: inQ.value.trim() }, { delai: 60000 }).then(function (r) {
        AMX.verifier(r);
        elTrMsg.textContent = r.vehicules.length ? r.vehicules.length + ' véhicule' + (r.vehicules.length > 1 ? 's' : '') + ' du site' + (r.total ? ' (sur ' + r.total + ' en ligne)' : '') + '.' : (r.total ? 'Aucun véhicule du site ne répond à ces mots.' : 'Le site de cette concession n\'est pas encore lu (Marketing › Annonces Google › Lire le site).');
        r.vehicules.forEach(function (v) {
          var ajout = function (n) {
            var fait = 0;
            v.photos.forEach(function (u, k) {
              if (fait >= n || etat.medias.length >= 10) return;
              if (etat.medias.some(function (m) { return m.url === u; })) return;
              etat.medias.push({ url: u, type: 'image', nom: v.titre + ' — photo ' + (k + 1) + ' (site)', source: 'site' }); fait++;
            });
            dessinerMedias(); majChecks(); dire(fait ? fait + ' photo' + (fait > 1 ? 's' : '') + ' ajoutée' + (fait > 1 ? 's' : '') + '. Enregistrez.' : 'Rien à ajouter (10 médias au plus).');
          };
          elTr.appendChild(h('div.soc-mi', [h('img', { src: v.photos[0], alt: '', loading: 'lazy' }),
            h('div.soc-mi-n', { text: v.titre + (v.etat ? ' · ' + v.etat : '') + (v.couleur ? ' · ' + v.couleur : '') + ' · ' + v.photos.length + ' photo' + (v.photos.length > 1 ? 's' : '') }),
            h('div.soc-mi-b', [h('button.btn.petit', { type: 'button', text: '1re photo', onclick: function () { ajout(1); } }),
              h('button.btn.petit', { type: 'button', text: 'Toutes', onclick: function () { ajout(10); } }),
              v.lien ? h('a.btn.petit', { href: v.lien, target: '_blank', rel: 'noopener', text: 'Fiche' }) : null])]));
        });
      }).catch(function (e) { elTrMsg.textContent = AMX.erreurTexte(e); });
    };
    inQ.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); chercher(); } });

    /* Fichier déposé */
    var inFich = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm', multiple: true, style: { display: 'none' } });
    inFich.addEventListener('change', function () {
      var fichiers = Array.prototype.slice.call(inFich.files || []); inFich.value = '';
      var suite = Promise.resolve(), n = 0, bad = [];
      fichiers.forEach(function (fi) {
        suite = suite.then(function () {
          if (etat.medias.length >= 10) { bad.push(fi.name + ' : 10 médias au plus'); return; }
          dire('Téléversement de ' + fi.name + '…');
          return reduire(fi).then(lireB64).then(function (o) {
            return AMX.post({ action: 'socialMedia', nom: fi.name, mime: o.mime, base64: o.b64 }, { delai: 180000 });
          }).then(function (r) { AMX.verifier(r); etat.medias.push({ url: r.url, type: r.type, nom: fi.name, source: 'fichier' }); n++; })
            .catch(function (e) { bad.push(fi.name + ' : ' + AMX.erreurTexte(e)); });
        });
      });
      suite.then(function () { dessinerMedias(); majChecks(); dire((n ? n + ' fichier' + (n > 1 ? 's' : '') + ' ajouté' + (n > 1 ? 's' : '') + '. Enregistrez. ' : '') + (bad.length ? 'Non ajoutés : ' + bad.join(' ; ') : ''), !!bad.length); });
    });
    var inUrl = h('input.saisie', { placeholder: 'https://…', disabled: ferme });

    var boutons = [];
    if (!ferme) boutons.push(h('button.btn.primaire', { type: 'button', text: 'Enregistrer', onclick: function () { envoyer('modifier', champs(), 'Enregistré.'); } }));
    boutons.push(h('button.btn', { type: 'button', text: 'Copier le texte', onclick: function () { try { navigator.clipboard.writeText(inTexte.value); AMX.toast('Texte copié.', 'ok'); } catch (e) {} } }));
    var gestes = [];
    if (p.statut === 'brouillon' || p.statut === 'refuse') gestes.push(h('button.btn', { type: 'button', text: 'Demander l\'approbation', onclick: function () { envoyer('demander', champs(), 'Envoyée pour approbation.'); } }));
    if (p.statut === 'a_approuver' && d.peutApprouver) {
      gestes.push(h('button.btn.primaire', { type: 'button', text: 'Approuver', onclick: function () { envoyer('approuver', null, 'Approuvée.'); } }));
      gestes.push(h('button.btn', { type: 'button', text: 'Refuser', onclick: function () {
        var r = window.prompt('Pourquoi ? (facultatif)') ; if (r === null) return; envoyer('refuser', { raison: r }, 'Refusée.');
      } }));
    }
    if (p.statut === 'approuve' && d.peutApprouver) gestes.push(h('button.btn.soc-act', { type: 'button', text: 'Envoyer à Metricool (brouillon)', disabled: !d.metricool.branche, title: d.metricool.branche ? '' : 'Metricool n\'est pas branché', onclick: function () {
      AMX.confirmer('Envoyer à Metricool ?', 'La publication arrive en BROUILLON dans le planificateur de Metricool de ' + (f.nom || '') + '. Rien n\'est publié tout seul : on la publie dans Metricool.', { ok: 'Envoyer' })
        .then(function (oui) { if (oui) envoyer('envoyer', null, 'Envoyée à Metricool (brouillon).'); });
    } }));
    if (!ferme) gestes.push(h('button.btn.danger', { type: 'button', text: 'Supprimer', onclick: function () {
      AMX.confirmer('Supprimer cette publication ?', 'Elle sera retirée du calendrier.', { ok: 'Supprimer', danger: true }).then(function (oui) { if (oui) envoyer('supprimer'); });
    } }));

    this.elCote.appendChild(h('div', [
      h('h2', { text: longue(p.date) }),
      h('span.soc-statut.s-' + p.statut, { text: d.statuts[p.statut] || p.statut }),
      p.raison ? h('p.soc-msg.bad.vu', { text: 'Refusée : ' + p.raison }) : null,
      p.metricoolUrl ? h('p.soc-note', [h('a', { href: p.metricoolUrl, target: '_blank', rel: 'noopener', text: 'Ouvrir le planificateur de Metricool' })]) : null,
      h('div.soc-ein', [h('label', { text: 'Sujet pour Einstein' }), inNotes,
        h('p.soc-note', { text: 'Einstein n\'affirme que ce que vous écrivez ici. Il regarde aussi la première photo, s\'il y en a une.' }),
        h('div.soc-acts', [btnGen])]),
      h('div.soc-row', [h('div', [h('label', { text: 'Date et heure' }), inDate]), h('div', [h('label', { text: 'Thème' }), inTheme])]),
      h('div.soc-chk', [h('label', [cFb, ' Facebook']), h('label', [cIg, ' Instagram'])]),
      h('label', { text: 'Texte de la publication' }), inTexte, cnt,
      h('label', { text: 'Photos et vidéos (la première est l\'image principale)' }), elMed,
      ferme ? null : h('div.soc-ein', [h('label', { text: 'Photos des véhicules du site de la concession' }),
        h('div.soc-row.bas', [inQ, h('button.btn', { type: 'button', text: 'Chercher', onclick: chercher })]), elTrMsg, elTr]),
      ferme ? null : h('div.soc-acts', [inFich, h('button.btn', { type: 'button', text: 'Déposer des photos ou vidéos', onclick: function () { inFich.click(); } })]),
      ferme ? null : h('div.soc-row.bas', [h('div', [h('label', { text: 'Ou ajouter par lien (https://)' }), inUrl]),
        h('button.btn', { type: 'button', text: 'Ajouter le lien', onclick: function () {
          var u = inUrl.value.trim(); if (!/^https:\/\/\S+$/.test(u)) { dire('Le lien doit commencer par https://', true); return; }
          if (etat.medias.length >= 10) { dire('10 médias au plus.', true); return; }
          etat.medias.push({ url: u, type: /\.(mp4|webm|mov)(\?|$)/i.test(u) ? 'video' : 'image', nom: hote(u), source: 'lien' }); inUrl.value = ''; dessinerMedias(); majChecks();
        } })]),
      elChk, h('div.soc-acts', boutons), h('div.soc-acts', gestes), elMsg,
      p.journal && p.journal.length ? h('details.soc-journal', [h('summary', { text: 'Historique (' + p.journal.length + ')' }),
        h('ul', p.journal.slice().reverse().map(function (j) { return h('li', { text: String(j.le || '').slice(0, 16).replace('T', ' ') + ' · ' + (j.par || '') + ' · ' + j.quoi }); }))]) : null
    ]));
    [inNotes, inDate, inTheme, cFb, cIg, inTexte].forEach(function (x) { x.addEventListener('input', majChecks); x.addEventListener('change', majChecks); });
    dessinerMedias(); majChecks();
  };

  VueReseaux.prototype.nouvelle = function () {
    var self = this, base = this.semaine < lundi(new Date()) ? lundi(new Date()) : new Date(this.semaine), dt = new Date(Math.max(base, new Date()));
    dt.setDate(dt.getDate() + 1);
    AMX.post({ action: 'socialPost', op: 'creer', site: this.site, date: ymd(dt) + 'T10:00', theme: this.d.themes[0], reseaux: ['facebook', 'instagram'] }).then(function (r) {
      AMX.verifier(r); self.d.posts.push(r.post); self.sel = r.post.id; cache.quand = 0; self.dessinerPlan(); self.dessinerCote();
    }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };

  /* ---------------------------- Préparer la semaine ---------------------------- */
  VueReseaux.prototype.ouvrirSemaine = function () {
    var self = this, d = this.d, base = this.semaine < lundi(new Date()) ? lundi(new Date()) : new Date(this.semaine);
    var n = d.posts.filter(function (p) { return p.site === self.site; }).length;
    var lignes = [1, 3].map(function (off, i) { var x = new Date(base); x.setDate(x.getDate() + off); if (x < new Date()) x.setDate(new Date().getDate() + 1 + i); return { date: ymd(x) + 'T10:00', theme: d.themes[(n + i) % 5], sujet: '' }; });
    var corps = h('div.soc-sem-form'), msg = h('p.soc-note');
    var dessiner = function () {
      AMX.vider(corps);
      corps.appendChild(h('p.soc-note', { text: 'Donnez un sujet à Einstein pour chaque publication : modèle, couleur, événement, promotion validée, lien précis. Laissé vide, Einstein reste général selon le thème.' }));
      lignes.forEach(function (w, i) {
        var inD = h('input.saisie', { type: 'datetime-local' }); inD.value = w.date; inD.addEventListener('input', function () { w.date = inD.value; });
        var inT = h('select.saisie', d.themes.map(function (t) { return h('option', { value: t, text: t, selected: t === w.theme }); })); inT.addEventListener('change', function () { w.theme = inT.value; });
        var inS = h('textarea.saisie', { rows: 2, placeholder: 'Ex. : BMW X5 2026 noir saphir arrivé en salle de montre, essais routiers cette semaine' }); inS.value = w.sujet; inS.addEventListener('input', function () { w.sujet = inS.value; });
        corps.appendChild(h('div.soc-ein', [h('div.soc-row', [h('div', [h('label', { text: 'Date et heure' }), inD]), h('div', [h('label', { text: 'Thème' }), inT])]),
          h('label', { text: 'Sujet pour Einstein' }), inS,
          lignes.length > 1 ? h('button.btn.petit', { type: 'button', text: 'Retirer', onclick: function () { lignes.splice(i, 1); dessiner(); } }) : null]));
      });
      corps.appendChild(h('button.btn', { type: 'button', text: 'Ajouter une publication', onclick: function () {
        var last = lignes[lignes.length - 1], x = last ? parse(last.date) : new Date(); x.setDate(x.getDate() + 1);
        lignes.push({ date: ymd(x) + 'T10:00', theme: d.themes[lignes.length % 5], sujet: '' }); dessiner();
      } }));
      corps.appendChild(msg);
    };
    dessiner();
    AMX.modale({ titre: 'Préparer la semaine avec Einstein — ' + (this.fiche().nom || ''), corps: corps, large: true, boutons: [
      { texte: 'Fermer' },
      { texte: 'Rédiger les brouillons', classe: 'primaire', action: function () {
        var faits = 0, suite = Promise.resolve();
        lignes.forEach(function (w) {
          suite = suite.then(function () {
            var q = parse(w.date); msg.textContent = 'Einstein rédige la publication du ' + JOURS[q.getDay()] + ' ' + q.getDate() + ' ' + MOIS[q.getMonth()] + '…';
            return AMX.post({ action: 'socialRediger', site: self.site, date: w.date, theme: w.theme, notes: w.sujet }, { delai: 180000 }).then(function (r) {
              AMX.verifier(r);
              return AMX.post({ action: 'socialPost', op: 'creer', site: self.site, date: w.date, theme: w.theme, notes: w.sujet, texte: r.texte, reseaux: ['facebook', 'instagram'] });
            }).then(function (r) { AMX.verifier(r); self.d.posts.push(r.post); faits++; });
          });
        });
        return suite.then(function () {
          cache.quand = 0; self.dessinerPlan(); AMX.toast(faits + ' brouillon' + (faits > 1 ? 's' : '') + ' prêt' + (faits > 1 ? 's' : '') + '. Ajoutez les photos, relisez, puis demandez l\'approbation.', 'ok');
        }).catch(function (e) { msg.textContent = (faits ? faits + ' brouillon(s) créé(s). ' : '') + AMX.erreurTexte(e); self.dessinerPlan(); return false; });
      } }
    ] });
  };

  /* ---------------------------- Fiche de la concession ---------------------------- */
  VueReseaux.prototype.ouvrirFiche = function () {
    var self = this, d = this.d, f = this.fiche(), modifiable = d.peutApprouver, champs = {};
    var corps = h('div.soc-fiche', [h('p.soc-note', { text: 'Einstein s\'appuie sur cette fiche pour rédiger. N\'y mettez que des informations exactes.' })]);
    CHAMPS.forEach(function (c) {
      var el;
      if (c[2] === 'langue') el = h('select.saisie', LANGS.map(function (o) { return h('option', { value: o, text: o, selected: o === (f.langue || LANGS[0]) }); }));
      else if (c[2] === 'zone') { el = h('textarea.saisie', { rows: 3 }); el.value = f[c[0]] || ''; }
      else { el = h('input.saisie'); el.value = f[c[0]] || ''; }
      el.disabled = !modifiable; champs[c[0]] = el;
      corps.appendChild(h('label', { text: c[1] })); corps.appendChild(el);
    });
    var marques = d.metricool.marques || [], elBlog;
    if (marques.length) {
      elBlog = h('select.saisie', [h('option', { value: '', text: '— Choisir la marque Metricool —' })].concat(marques.map(function (m) { return h('option', { value: m.blogId, text: m.nom + ' (' + m.blogId + ')', selected: m.blogId === f.blogId }); })));
    } else { elBlog = h('input.saisie', { placeholder: 'Le no de la marque (blogId) dans Metricool' }); elBlog.value = f.blogId || ''; }
    elBlog.disabled = !modifiable;
    corps.appendChild(h('label', { text: 'Marque dans Metricool' })); corps.appendChild(elBlog);
    if (!modifiable) corps.appendChild(h('p.soc-note', { text: 'Seule la direction modifie la fiche.' }));
    AMX.modale({ titre: 'Fiche — ' + (f.nom || ''), corps: corps, large: true, boutons: modifiable ? [{ texte: 'Fermer' }, { texte: 'Enregistrer la fiche', classe: 'primaire', action: function () {
      var nf = {}; Object.keys(champs).forEach(function (k) { nf[k] = champs[k].value.trim(); }); nf.blogId = elBlog.value.trim();
      nf.reviewers = f.reviewers || '';
      if (!nf.nom) { AMX.toast('Le nom est obligatoire.', 'erreur'); return false; }
      return AMX.post({ action: 'socialFiche', site: self.site, fiche: nf }).then(function (r) {
        AMX.verifier(r); self.d.fiches[self.site] = { fiche: r.fiche, defaut: false }; cache.quand = 0; self.dessinerCote(); AMX.toast('Fiche enregistrée.', 'ok');
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    } }] : [{ texte: 'Fermer' }] });
  };

  /* ---------------------------- Metricool (propriétaire) ---------------------------- */
  VueReseaux.prototype.ouvrirMetricool = function () {
    var self = this, mc = this.d.metricool;
    var inT = h('input.saisie', { type: 'password', autocomplete: 'off', placeholder: mc.branche ? 'Clé enregistrée (…' + mc.fin + ') — collez-en une autre pour la remplacer' : 'Clé API (userToken)' });
    var inU = h('input.saisie', { inputmode: 'numeric', autocomplete: 'off', placeholder: mc.branche ? 'No d\'utilisateur enregistré (' + mc.userId + ')' : 'No d\'utilisateur (userId)' });
    var etat = h('div');
    var dessiner = function (m) {
      AMX.vider(etat);
      etat.appendChild(h('p.soc-msg.vu' + (m.erreur ? '.bad' : ''), { text: m.branche ? (m.erreur ? 'Branché, mais la dernière vérification a échoué : ' + m.erreur : 'Branché. ' + (m.marques.length ? m.marques.length + ' marque' + (m.marques.length > 1 ? 's' : '') + ' : ' + m.marques.map(function (b) { return b.nom; }).join(', ') + '.' : '')) : 'Pas branché.' }));
    };
    dessiner(mc);
    var corps = h('div.soc-fiche', [etat,
      h('p.soc-note', { text: 'Dans Metricool : Paramètres du compte › API. L\'accès à l\'API demande le forfait Advanced (ou plus). Collez ici la clé et le numéro d\'utilisateur : ils restent sur le serveur, jamais affichés. Les publications partent en brouillon : rien n\'est publié tout seul.' }),
      h('label', { text: 'Clé API (userToken)' }), inT, h('label', { text: 'No d\'utilisateur (userId)' }), inU]);
    var appel = function (op) {
      return AMX.post({ action: 'socialMetricool', op: op, cleMc: inT.value.trim(), userMc: inU.value.trim() }, { delai: 60000 }).then(function (r) {
        if (r.metricool) { self.d.metricool = r.metricool; dessiner(r.metricool); }
        AMX.verifier(r); inT.value = ''; AMX.toast(op === 'retirer' ? 'Clé retirée.' : 'Metricool répond.', 'ok'); self.dessiner(); return false;
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    };
    var b = [{ texte: 'Fermer' }];
    if (mc.branche) { b.push({ texte: 'Retirer la clé', classe: 'danger', action: function () { return appel('retirer'); } }); b.push({ texte: 'Vérifier', action: function () { return appel('tester'); } }); }
    b.push({ texte: 'Enregistrer la clé', classe: 'primaire', action: function () { return appel('cle'); } });
    AMX.modale({ titre: 'Metricool', corps: corps, boutons: b, proteger: false });
  };

  /* ---------------------------- Fichiers ---------------------------- */
  function reduire(f) {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || typeof createImageBitmap !== 'function') return Promise.resolve(f);
    return createImageBitmap(f).then(function (bmp) {
      var mx = Math.max(bmp.width, bmp.height); if (mx <= 2560 && f.size < 8e6) return f;
      var k = Math.min(1, 2560 / mx), cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      return new Promise(function (r) { cv.toBlob(function (b) { r(b || f); }, 'image/jpeg', 0.9); });
    }).catch(function () { return f; });
  }
  function lireB64(b) {
    return new Promise(function (res, rej) {
      if (b.size > 30e6) { rej(new Error('fichier trop lourd (30 Mo au plus)')); return; }
      var r = new FileReader(); r.onload = function () { var s = String(r.result); res({ mime: b.type, b64: s.slice(s.indexOf(',') + 1) }); }; r.onerror = function () { rej(new Error('lecture impossible')); };
      r.readAsDataURL(b);
    });
  }

  function injecterCss() {
    if (document.getElementById('css-soc')) return;
    var s = document.createElement('style'); s.id = 'css-soc';
    s.textContent = [
      '.soc-sites{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}',
      '.soc-site{min-height:44px;padding:0 16px;border-radius:999px;border:1px solid var(--trait,#d9dde3);background:var(--fond-carte,#fff);font:inherit;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:8px}',
      '.soc-site.actif{background:var(--encre,#141A1F);color:#fff;border-color:var(--encre,#141A1F)}',
      '.soc-n{background:#c8371e;color:#fff;border-radius:99px;padding:0 8px;font-size:13px}',
      '.soc-avis{background:#FFF6E5;border-left:4px solid #955F10;padding:10px 14px;border-radius:8px;margin:0 0 16px;font-size:15px}',
      '.soc-grille{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:20px;align-items:start}',
      '@media(max-width:1000px){.soc-grille{grid-template-columns:minmax(0,1fr)}}',
      '.soc-nav{display:flex;gap:8px;margin-bottom:10px}',
      '.soc-sem{display:grid;grid-template-columns:9em minmax(0,1fr);border-top:1px solid var(--trait,#d9dde3);padding:12px 0}',
      '@media(max-width:640px){.soc-sem{grid-template-columns:minmax(0,1fr)}}',
      '.soc-sem-t{font-weight:700}.soc-sem-t small{display:block;font-weight:400;color:var(--encre-3,#4B5563)}',
      '.soc-slips{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}',
      '.soc-slip{text-align:left;display:block;padding:10px;border:1px solid var(--trait,#d9dde3);background:var(--fond-carte,#fff);border-radius:10px;font:inherit;cursor:pointer;color:inherit}',
      '.soc-slip.actif{border:2px solid var(--encre,#141A1F);padding:9px}',
      '.soc-slip-d{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--encre-3,#4B5563)}',
      '.soc-slip-img{display:block;width:100%;height:90px;object-fit:cover;border-radius:6px;margin-top:6px}',
      '.soc-slip-t{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:6px 0;font-size:14px}',
      '.soc-statut{display:inline-block;font-size:13px;padding:2px 9px;border-radius:99px;border:1px solid var(--encre,#141A1F)}',
      '.soc-statut.s-a_approuver{background:#c8371e;border-color:#c8371e;color:#fff}.soc-statut.s-approuve,.soc-statut.s-envoye{background:var(--encre,#141A1F);color:#fff}',
      '.soc-statut.s-refuse{border-color:#c8371e;color:#c8371e}.soc-flag{color:#c8371e;font-size:13px;font-weight:600}',
      '.soc-vide{color:var(--encre-3,#4B5563);font-size:14px;margin:4px 0}',
      '.soc-cote{background:var(--fond-carte,#fff);border:1px solid var(--trait,#d9dde3);border-radius:12px;padding:18px;position:sticky;top:12px}',
      '@media(max-width:1000px){.soc-cote{position:static}}',
      '.soc-cote h2{margin:0 0 6px;font-size:20px}.soc-cote label,.soc-fiche label,.soc-sem-form label{display:block;font-size:14px;color:var(--encre-3,#4B5563);margin:12px 0 4px}',
      '.soc-cote .saisie,.soc-fiche .saisie,.soc-sem-form .saisie{width:100%}.soc-texte{min-height:220px;line-height:1.5}',
      '.soc-ein{background:var(--fond,#f4f5f7);border:1px solid var(--trait,#d9dde3);border-radius:10px;padding:4px 12px 12px;margin-top:12px}',
      '.soc-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}.soc-row.bas{align-items:end;grid-template-columns:minmax(0,1fr) auto}',
      '@media(max-width:600px){.soc-row{grid-template-columns:minmax(0,1fr)}}',
      '.soc-chk{display:flex;gap:18px;margin-top:10px}.soc-chk label{display:flex;gap:8px;align-items:center;color:inherit;margin:0;font-size:15px}',
      '.soc-cnt{font-size:13px;color:var(--encre-3,#4B5563);text-align:right}',
      '.soc-medias,.soc-trouve{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin-top:6px}',
      '.soc-mi{border:1px solid var(--trait,#d9dde3);border-radius:8px;overflow:hidden;background:var(--fond,#f4f5f7)}',
      '.soc-mi img,.soc-mi video{display:block;width:100%;aspect-ratio:1;object-fit:cover;background:#000}',
      '.soc-mi-n{font-size:12px;padding:4px 6px 0;color:var(--encre-3,#4B5563);word-break:break-word}',
      '.soc-mi-b{display:flex;flex-wrap:wrap;gap:4px;padding:6px}.soc-mi-b .btn{flex:1 0 auto}',
      '.soc-checks{list-style:none;padding:0;margin:14px 0;border-top:1px solid var(--trait,#d9dde3)}',
      '.soc-checks li{padding:7px 0 7px 24px;border-bottom:1px solid var(--trait,#d9dde3);position:relative;font-size:14px}',
      '.soc-checks li::before{position:absolute;left:0;font-weight:700}.soc-checks .err::before{content:"✕";color:#c8371e}.soc-checks .warn::before{content:"!";color:#955F10;left:5px}.soc-checks .ok::before{content:"✓";color:#008840}',
      '.soc-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}',
      '.soc-act{background:#c8371e;border-color:#c8371e;color:#fff}',
      '.soc-note{font-size:14px;color:var(--encre-3,#4B5563);margin:8px 0 0}',
      '.soc-msg{display:none;margin:12px 0 0;padding:10px 12px;border-radius:8px;background:var(--fond,#f4f5f7);border-left:3px solid var(--encre,#141A1F);font-size:15px}',
      '.soc-msg.vu{display:block}.soc-msg.bad{border-color:#c8371e}',
      '.soc-journal{margin-top:12px;font-size:14px}.soc-journal ul{padding-left:18px;margin:6px 0}'
    ].join('\n');
    document.head.appendChild(s);
  }

  AMX.reseaux = { peutVoir: peutVoir, charger: charger, vider: function () { cache.d = null; cache.quand = 0; } };
  AMX.section('reseaux', {
    titre: 'Réseaux sociaux', icone: 'marketing', ordre: 38,
    visible: function () { return peutVoir(); },
    monter: function (conteneur, ctx) { return new VueReseaux(conteneur, ctx); }
  });
})();
