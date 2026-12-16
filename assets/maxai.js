/* Einstein AI — la bulle et la fenêtre de discussion (22 oct. 2026)
   Maxime : « mettre cette photo pour représenter l'IA » et « faire en sorte qu'on clique sur l'image pour
   ouvrir le dialogue ». Une bulle ronde en bas à droite de toutes les pages (une fois connecté) ; l'avatar
   de Einstein AI dans Aide › Suggestions et dans Admin ouvre la même fenêtre (AMX.maxai.avatar(taille)).
   POST iaDiscuter { messages, contexte: { page, source, articles } } → { texte, reste } (Ia.gs) ;
   { mode: 'suggestion' } → { suggestion: { titre, description, pourquoi, exemple } }, qui ouvre le formulaire
   des Suggestions déjà rempli. Einstein AI ne voit pas les données : il répond avec les 5 articles de l'aide les
   plus proches de la question (choisis ici, selon le rôle de la personne), et la page ouverte.
   La discussion vit dans l'onglet (sessionStorage) ; le serveur n'en garde que le coût. */
(function () {
  'use strict';
  var AMX = window.AMX, h = AMX.h;
  var IMAGE = 'assets/max-ai.png?v=423';
  var CLE = 'amx_maxai_v1';
  var MAX_ENVOYES = 16;
  var etat = { messages: lire(), enCours: false, reste: null };
  var el = {};

  /* 30 nov. : la discussion reste sur l'appareil d'un jour à l'autre (localStorage), pour la même personne seulement ; effacée à la déconnexion. */
  function qui() { return String((AMX.session && AMX.session.courriel) || '').toLowerCase(); }
  function lire() {
    try {
      var x = JSON.parse(localStorage.getItem(CLE) || 'null');
      if (x && Array.isArray(x.messages) && x.qui && x.qui === qui()) return x.messages;
      var y = JSON.parse(sessionStorage.getItem(CLE) || '[]'); return Array.isArray(y) ? y : [];
    } catch (e) { return []; }
  }
  function garder() { try { localStorage.setItem(CLE, JSON.stringify({ qui: qui(), messages: etat.messages.slice(-40) })); } catch (e) {} }

  /* ------------------------------ Avatar ------------------------------ */
  function avatar(taille, opts) {
    opts = opts || {};
    var bouton = opts.bouton !== false;
    var a = h((bouton ? 'button' : 'span') + '.maxai-avatar', bouton ? { type: 'button', title: 'Einstein AI — cliquez pour lui parler', 'aria-label': 'Discuter avec Einstein AI' } : { 'aria-hidden': 'true' });
    a.style.width = a.style.height = taille + 'px';
    var img = h('img', { src: IMAGE, alt: '' });
    img.addEventListener('error', function () { img.remove(); a.classList.add('sans-image'); a.appendChild(h('span.mono', { text: 'AI' })); });
    a.appendChild(img);
    if (bouton) a.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); ouvrir(); });
    return a;
  }

  /* ------------------------------ Aide : les articles les plus proches ------------------------------ */
  function sansAccents(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  var VIDES = { les: 1, des: 1, une: 1, est: 1, que: 1, qui: 1, pour: 1, dans: 1, par: 1, sur: 1, avec: 1, comment: 1, quoi: 1, faire: 1, mon: 1, mes: 1, pas: 1, plus: 1, son: 1, ses: 1, aux: 1, cette: 1, cet: 1, quel: 1, quelle: 1, peut: 1, peux: 1, veux: 1, vous: 1, nous: 1, elle: 1, ils: 1, mais: 1, car: 1, donc: 1, tout: 1, tous: 1 };
  function mots(t) { return sansAccents(t).split(/[^a-z0-9]+/).filter(function (m) { return m.length >= 3 && !VIDES[m]; }).map(function (m) { return m.length > 5 ? m.slice(0, m.length - 1) : m; }); }
  function rang() {
    var r = AMX.session.role || '';
    if (r === 'proprietaire' || AMX.perm('gererAdmins')) return 4;
    if (r === 'admin' || AMX.perm('gererUtilisateurs')) return 3;
    if (r === 'gestionnaire' || AMX.perm('modifierMontants') || AMX.perm('voirResultats')) return 2;
    return 1;
  }
  var RANGS = { directeur: 2, admin: 3, proprietaire: 4 };
  function texteHtml(html) { var d = document.createElement('div'); d.innerHTML = String(html || ''); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }
  function articlesProches(question) {
    var c = AMX.AIDE_CONTENU;
    if (!c || !c.sections) return [];
    var q = mots(question);
    if (!q.length) return [];
    var r = rang(), liste = [];
    c.sections.forEach(function (s) {
      if (s.roles && r < (RANGS[s.roles] || 1)) return;
      (s.articles || []).forEach(function (a) {
        if (a.roles && r < (RANGS[a.roles] || 1)) return;
        var tete = mots(a.q + ' ' + (a.mots || '') + ' ' + s.titre).join(' '), corps = mots(texteHtml(a.r)).join(' ');
        var score = 0;
        q.forEach(function (m) { if (tete.indexOf(m) >= 0) score += 3; if (corps.indexOf(m) >= 0) score += 1; });
        if (score > 0) liste.push({ score: score, a: a, s: s });
      });
    });
    liste.sort(function (x, y) { return y.score - x.score; });
    return liste.slice(0, 5).map(function (x) { return { titre: x.s.titre + ' — ' + x.a.q, texte: texteHtml(x.a.r).slice(0, 1500) }; });
  }
  /* 30 nov. : ce qui est affiché (paramètres de l'adresse), pour qu'Einstein sache ce que « ce véhicule » veut dire. */
  function ecranOuvert() {
    var e = { titre: document.title.replace(/\s+—.*$/, '') };
    try {
      var h = location.hash || '', i = h.indexOf('?');
      if (i >= 0) new URLSearchParams(h.slice(i + 1)).forEach(function (v, k) { if (/^(vin|stock|id|q|vue|onglet|mois|cie|compagnie)$/.test(k) && v) e[k] = String(v).slice(0, 60); });
    } catch (x) {}
    return e;
  }
  function contexteDe(t) {
    var cie = '';
    try { cie = AMX.compagnieChoisie ? (AMX.compagnieChoisie('inventaire') || '') : ''; } catch (x) {}
    return { page: pageOuverte(), source: 'site', articles: articlesProches(t), ecran: ecranOuvert(), compagnie: cie };
  }
  function pageOuverte() {
    var c = AMX.courante || {};
    var s = c.section && c.section.titre, o = c.onglet && c.onglet.titre;
    return [s, o].filter(Boolean).join(' › ') || document.title.replace(/\s+—.*$/, '');
  }

  /* ------------------------------ Mise en forme des réponses ------------------------------ */
  function echapper(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function enLigne(s) { return echapper(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); }
  function rendreTexte(t) {
    var out = [], liste = null;
    String(t || '').split('\n').forEach(function (l) {
      var puce = /^\s*[-•*]\s+(.*)$/.exec(l), num = /^\s*(\d+)[.)]\s+(.*)$/.exec(l);
      if (puce || num) {
        var type = puce ? 'ul' : 'ol';
        if (!liste || liste.type !== type) { if (liste) out.push('</' + liste.type + '>'); liste = { type: type }; out.push('<' + type + '>'); }
        out.push('<li>' + enLigne(puce ? puce[1] : num[2]) + '</li>');
        return;
      }
      if (liste) { out.push('</' + liste.type + '>'); liste = null; }
      if (l.trim()) out.push('<p>' + enLigne(l) + '</p>');
    });
    if (liste) out.push('</' + liste.type + '>');
    return out.join('');
  }

  /* ------------------------------ Fenêtre ------------------------------ */
  function prenom() { var n = String(AMX.session.nom || '').trim().split(/\s+/)[0]; return n || ''; }
  function construire() {
    if (el.panneau) return;
    el.fil = h('div.maxai-fil', { 'aria-live': 'polite' });
    el.saisie = h('textarea.maxai-saisie', { rows: '2', placeholder: 'Posez votre question à Einstein AI…', 'aria-label': 'Votre message à Einstein AI' });
    el.saisie.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); envoyer(); } });
    el.saisie.addEventListener('input', function () { el.saisie.style.height = 'auto'; el.saisie.style.height = Math.min(140, el.saisie.scrollHeight) + 'px'; });
    el.envoyer = h('button.btn.primaire.maxai-envoyer', { type: 'button', 'aria-label': 'Envoyer', title: 'Envoyer (Entrée)', html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>', onclick: function () { envoyer(); } });
    el.rediger = h('button.btn.petit.maxai-rediger', { type: 'button', text: 'Rédiger une suggestion', title: 'Einstein AI rédige une suggestion d\'amélioration à partir de la discussion ; vous la relisez avant de l\'envoyer.', onclick: function () { redigerSuggestion(); } });
    el.info = h('span.maxai-info');
    el.panneau = h('div.maxai-panneau#maxai-panneau', { role: 'dialog', 'aria-label': 'Discussion avec Einstein AI' }, [
      h('div.maxai-tete', [
        avatar(40, { bouton: false }),
        h('div.maxai-nom', [h('b', 'Einstein AI'), h('span', { text: 'L\'assistant de ScanAutomax' })]),
        h('button.btn.petit.fantome', { type: 'button', text: 'Mémoire', title: 'Ce qu\'Einstein retient de vous et de votre concession', onclick: function () { ouvrirMemoire(); } }),
        h('button.btn.petit.fantome', { type: 'button', text: 'Nouvelle', title: 'Effacer la discussion', onclick: function () { nouvelle(); } }),
        h('button.maxai-fermer', { type: 'button', 'aria-label': 'Fermer', html: AMX.icones.fermer || '×', onclick: function () { fermer(); } })
      ]),
      el.fil,
      h('div.maxai-pied', [
        h('div.maxai-ecrire', [el.saisie, el.envoyer]),
        h('div.maxai-bas', [el.rediger, el.info])
      ])
    ]);
    document.body.appendChild(el.panneau);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.body.classList.contains('maxai-ouvert')) fermer(); });
  }
  function bulleMessage(m) {
    if (m.cache) return null;
    if (m.role === 'user') return h('div.maxai-msg.moi', [h('div.maxai-bulle-texte', { text: m.content })]);
    var b = h('div.maxai-bulle-texte' + (m.erreur ? '.erreur' : ''));
    if (m.erreur) b.textContent = m.content; else b.innerHTML = rendreTexte(m.content);
    if (m.outils && m.outils.length) b.appendChild(h('div.maxai-sources', { text: 'Lu dans : ' + m.outils.join(', ') }));
    if (m.memoire) b.appendChild(h('div.maxai-sources', [h('span', { text: 'Mémoire mise à jour · ' }), h('a', { href: '#', text: 'voir ce qu\'Einstein retient', onclick: function (e) { e.preventDefault(); ouvrirMemoire(); } })]));
    (m.actions || []).forEach(function (a) { b.appendChild(carteAction(m, a)); });
    return h('div.maxai-msg.lui', [avatar(28, { bouton: false }), b]);
  }
  var QUESTIONS = ['Quels véhicules d\'occasion sont en stock depuis plus de 60 jours ?', 'Combien de ventes ce mois-ci, par conseiller ?', 'Où en sont les évaluations en cours ?', 'Comment demander un avis Google à un client ?'];
  /* 1er déc. : des idées qui suivent la page ouverte (Einstein devine ce dont on a besoin). */
  function idees() {
    var e = ecranOuvert(), p = sansAccents(pageOuverte()), l = [];
    if (e.vin || e.stock) {
      var v = e.vin || e.stock;
      l.push('Que dois-je savoir sur le véhicule ' + v + ' ?', 'Le prix de ' + v + ' est-il bon face au marché ?', 'Quel est l\'historique de ' + v + ' ?');
    }
    if (/vente|livre/.test(p)) l.push('Quelles ventes du mois n\'ont pas encore leur F&I ?', 'Qui vend le plus ce mois-ci ?');
    else if (/evaluation/.test(p)) l.push('Quelles évaluations m\'attendent ?', 'Quelles évaluations attendent depuis plus d\'une heure ?');
    else if (/neuf/.test(p)) l.push('Quels neufs sont en stock depuis plus de 90 jours ?', 'Quels modèles neufs se vendent le mieux ?');
    else if (/occasion|usage|inventaire/.test(p)) l.push('Quels véhicules d\'occasion vieillissent le plus ?', 'Lesquels sont au-dessus du prix du marché ?');
    else if (/service|rendez/.test(p)) l.push('Quels rendez-vous aujourd\'hui ?', 'Quels véhicules attendent la direction au service ?');
    else if (/avis|relance|equite/.test(p)) l.push('Quels avis négatifs attendent une réponse ?', 'Quels clients ont de l\'équité positive ?');
    QUESTIONS.forEach(function (q) { if (l.length < 4 && l.indexOf(q) < 0) l.push(q); });
    return l.slice(0, 4);
  }
  function jour() { try { return new Date().toLocaleDateString('fr-CA', { timeZone: 'America/Toronto' }); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  var CLE_POINT = 'amx_maxai_point_v1';
  function pointFait() { try { var x = JSON.parse(localStorage.getItem(CLE_POINT) || 'null'); return !!(x && x.qui === qui() && x.jour === jour()); } catch (e) { return true; } }
  function marquerPoint() { try { localStorage.setItem(CLE_POINT, JSON.stringify({ qui: qui(), jour: jour() })); } catch (e) {} majBulle(); }
  function majBulle() { var b = document.getElementById('maxai-bulle'); if (b) b.classList.toggle('a-voir', !!qui() && !pointFait()); }
  /* À la première ouverture du jour, Einstein ouvre lui-même la discussion avec ce qui demande votre attention. */
  function pointDuJour() {
    if (etat.enCours || pointFait() || !qui()) return false;
    marquerPoint();
    etat.messages.push({ role: 'user', cache: true, content: '[POINT DU JOUR] Fais-moi le point : ce qui demande mon attention aujourd\'hui.' });
    envoyerMessages(true);
    return true;
  }
  function rendre() {
    if (!el.panneau) return;
    AMX.vider(el.fil);
    var p = prenom();
    el.fil.appendChild(bulleMessage({ role: 'assistant', content: 'Bonjour' + (p ? ' ' + p : '') + ' ! Je suis **Einstein AI**. Posez-moi une question sur vos véhicules, vos ventes, vos évaluations, le service ou les avis : je lis les données avec vos droits. Je peux aussi expliquer comment faire quelque chose dans ScanAutomax, ou rédiger une suggestion.' }));
    if (!etat.messages.length) {
      el.fil.appendChild(h('div.maxai-idees', idees().map(function (q) { return h('button.puce.maxai-idee', { type: 'button', text: q, onclick: function () { el.saisie.value = q; envoyer(); } }); })));
    }
    etat.messages.forEach(function (m) { var b = bulleMessage(m); if (b) el.fil.appendChild(b); });
    if (etat.enCours) el.fil.appendChild(h('div.maxai-msg.lui', [avatar(28, { bouton: false }), h('div.maxai-bulle-texte.attente', [h('span'), h('span'), h('span')])]));
    el.envoyer.disabled = etat.enCours;
    el.rediger.disabled = etat.enCours || !etat.messages.some(function (m) { return m.role === 'user'; });
    el.info.textContent = etat.reste !== null && etat.reste < 15 ? etat.reste + ' message' + (etat.reste > 1 ? 's' : '') + ' restant' + (etat.reste > 1 ? 's' : '') + ' aujourd\'hui' : '';
    el.fil.scrollTop = el.fil.scrollHeight;
  }
  function ouvrir(question) {
    construire();
    document.body.classList.add('maxai-ouvert');
    rendre();
    if (question) { el.saisie.value = question; envoyer(); }
    else { pointDuJour(); setTimeout(function () { try { el.saisie.focus(); } catch (e) {} }, 60); }
  }
  function fermer() { document.body.classList.remove('maxai-ouvert'); }
  function nouvelle() { etat.messages = []; garder(); rendre(); try { el.saisie.focus(); } catch (e) {} }

  /* ------------------------------ Actions proposées (30 nov.) ------------------------------
     Einstein propose, la personne confirme. Chaque geste passe par la page avec SA session : un formulaire déjà rempli
     (demande d'évaluation, vente, fiche d'achat) qu'elle relit et envoie, ou, pour un statut, un envoi après « Confirmer ». */
  var PAGES = {
    occasion: function (a) { return '#/inventaire/usage' + (a.vin ? '?vin=' + a.vin : (a.q ? '?q=' + encodeURIComponent(a.q) : '')); },
    neufs: function (a) { return '#/inventaire/neufs' + (a.vin ? '?vin=' + a.vin : ''); },
    evaluations: function (a) { return '#/inventaire/evaluations' + (a.vin ? '?vue=evaluation&vin=' + a.vin : ''); },
    livre_ventes: function () { return '#/vente/ventes'; },
    fiche_achat: function (a) { return '#/inventaire/achat' + (a.vin ? '?vin=' + a.vin : ''); },
    suivi_service: function () { return '#/service/suivi'; },
    rendez_vous: function () { return '#/service/rendezvous'; },
    avis: function () { return '#/relance/avis'; },
    equite: function (a) { return '#/relance/equite' + (a.compagnie ? '?cie=' + a.compagnie : ''); },
    pages_vehicules: function () { return '#/marketing/pages?vue=pages'; }
  };
  var NOMS_ACTION = { relire_openlane: 'Lancer la relecture', ouvrir_page: 'Ouvrir', demande_evaluation: 'Ouvrir la demande remplie', inscrire_vente: 'Ouvrir la vente remplie', fiche_achat: 'Ouvrir la fiche d\'achat', changer_statut: 'Confirmer le changement', dossier_renouvellement: 'Confirmer', page_vehicules: 'Préparer la page', publier_page_d2c: 'Ouvrir la publication', modifier: 'Confirmer', demande_code: 'Envoyer au développeur' };
  function executerAction(a) {
    if (a.type === 'ouvrir_page') {
      if (a.page === 'historique' && AMX.historique && AMX.historique.ouvrir) { AMX.historique.ouvrir(a.vin || a.stock || a.q || ''); return Promise.resolve(); }
      var f = PAGES[a.page]; if (!f) return Promise.reject(new Error('Page inconnue.'));
      location.hash = f(a); return Promise.resolve();
    }
    if (a.type === 'fiche_achat') { location.hash = PAGES.fiche_achat(a); return Promise.resolve(); }
    if (a.type === 'relire_openlane') {
      if (!AMX.evalOpenlane || !AMX.evalOpenlane.relire) return Promise.reject(new Error('Rechargez le site pour avoir la relecture OpenLane.'));
      return AMX.evalOpenlane.relire(a).then(function (n) { a.lancees = n; AMX.toast(n ? 'Relecture OpenLane lancée : ' + n + ' évaluation' + (n > 1 ? 's' : '') + ' (bande en bas à gauche).' : 'Aucune évaluation à relire pour ces dates.', n ? 'ok' : 'attention'); });
    }
    if (a.type === 'page_vehicules' || a.type === 'publier_page_d2c') {
      if (!AMX.pagesVehicules || !AMX.pagesVehicules.creer) return Promise.reject(new Error('Rechargez le site pour avoir les pages de véhicules.'));
      if (a.type === 'page_vehicules') AMX.pagesVehicules.creer({ compagnie: a.compagnie, demande: (a.demande || a.resume || '') + (a.prixPermis ? ' (avec les prix)' : '') });
      else AMX.pagesVehicules.publier({ compagnie: a.compagnie, id: a.id });
      return Promise.resolve();
    }
    if (a.type === 'demande_evaluation') {
      if (!AMX.evalDemandes || !AMX.evalDemandes.demander) return Promise.reject(new Error('Page des évaluations pas chargée.'));
      AMX.evalDemandes.demander({ compagnie: a.compagnie, vin: a.vin, km: a.km, client: a.client, note: a.note }); return Promise.resolve();
    }
    if (a.type === 'inscrire_vente') {
      if (!AMX.ventes || !AMX.ventes.declarer) return Promise.reject(new Error('Livre des ventes pas chargé.'));
      AMX.ventes.declarer({ compagnie: a.compagnie, type: a.typeVente || undefined, vin: a.vin, stock: a.stock, annee: a.annee, marque: a.marque, modele: a.modele, version: a.version }); return Promise.resolve();
    }
    if (a.type === 'changer_statut') {
      return AMX.post({ action: 'setStatusByVin', vin: a.vin, newStatut: a.statut }, { secours: false, delai: 60000 }).then(function (x) {
        if (!x || x.refuse || x.ok === false) throw new Error((x && x.erreur) || 'Refusé.');
        try { if (AMX.inventaire && AMX.inventaire.retoucher) ['US', 'CAN', 'DETAIL'].forEach(function (f) { AMX.inventaire.retoucher(f, a.vin, { statut: a.statut }); }); } catch (e) {}
        AMX.toast('Statut changé : ' + (a.statutLibelle || a.statut), 'ok');
      });
    }
    if (a.type === 'dossier_renouvellement') {
      var corps = { action: 'renouvellementMaj', compagnie: a.compagnie, compte: a.compte };
      ['statut', 'levier', 'prochaineLe', 'prochaineTexte', 'commentaire', 'raison'].forEach(function (k) { if (a[k]) corps[k] = a[k]; });
      return AMX.post(corps, { rejouer: false, secours: false, delai: 60000 }).then(function (x) {
        if (!x || x.refuse || x.ok === false) throw new Error((x && x.erreur) || 'Refusé.');
        if (!x.dossier) throw new Error('Le script n\'est pas à jour : déployez Renouvellement.gs.');
        try { if (AMX.renouvellement && AMX.renouvellement.vider) AMX.renouvellement.vider(); document.dispatchEvent(new CustomEvent('amx:renouvellement')); } catch (e) {}
        AMX.toast('Dossier de renouvellement enregistré', 'ok');
      });
    }
    if (a.type === 'modifier' || a.type === 'demande_code') {
      return AMX.post(Object.assign({}, a.corps), { secours: false, delai: 120000 }).then(function (x) {
        if (!x || x.refuse || x.ok === false) throw new Error((x && x.erreur) || 'Refusé.');
        if (x.trouve === false) throw new Error('Véhicule introuvable au registre : rien n\'a changé.');
        try { if (a.type === 'modifier' && a.corps.vin && AMX.inventaire && AMX.inventaire.tout) ['US', 'CAN', 'DETAIL'].forEach(function (f) { if (AMX.inventaire.lire) AMX.inventaire.lire(f, true); }); } catch (e) {}
        AMX.toast(a.type === 'modifier' ? 'Changement enregistré' : 'Demande envoyée au développeur', 'ok');
      });
    }
    return Promise.reject(new Error('Geste inconnu.'));
  }
  function carteAction(m, a) {
    var c = h('div.maxai-action' + (a.etat ? '.' + a.etat : ''));
    c.appendChild(h('div.maxai-action-texte', { text: a.resume }));
    if (a.type === 'modifier') {
      c.appendChild(h('div', { style: 'font-size:13px;margin-top:6px', text: a.nom }));
      c.appendChild(h('div', { style: 'font-size:13px', text: 'Avant : ' + a.avant }));
      c.appendChild(h('div', { style: 'font-size:13px;font-weight:700', text: 'Après : ' + a.apres }));
    }
    if (a.type === 'demande_code') c.appendChild(h('div', { style: 'font-size:13px;margin-top:6px;white-space:pre-wrap', text: a.apres }));
    if (a.type === 'dossier_renouvellement') {
      var STR = { ouvert: 'Ouvert', attente: 'En attente', pause: 'En pause', renouvele: 'Renouvelé', perdu: 'Perdu', exclu: 'Exclu', vendu: 'Vendu', rachete: 'Racheté' };
      var lev = AMX.renouvellement && AMX.renouvellement.LEVIERS ? AMX.renouvellement.LEVIERS : {};
      [['Client', a.compagnie + ' · compte ' + a.compte], ['Statut', a.statut ? STR[a.statut] || a.statut : ''], ['Levier', a.levier ? lev[a.levier] || a.levier : ''], ['Prochaine tâche', [a.prochaineLe, a.prochaineTexte].filter(Boolean).join(' — ')], ['Commentaire', a.commentaire], ['Raison', a.raison]]
        .forEach(function (p) { if (p[1]) c.appendChild(h('div', { style: 'font-size:13px', text: p[0] + ' : ' + p[1] })); });
    }
    var envoi = a.type === 'relire_openlane' || a.type === 'dossier_renouvellement' || a.type === 'changer_statut' || a.type === 'modifier' || a.type === 'demande_code';
    if (a.etat === 'erreur') c.appendChild(h('div.maxai-action-etat', { text: 'Pas fait : ' + (a.erreur || 'erreur'), style: 'color:#B42318' }));
    if (a.etat === 'fait') { c.appendChild(h('div.maxai-action-etat', { text: a.type === 'demande_code' ? '✓ Envoyée — pas encore codée' : a.type === 'relire_openlane' ? '✓ Relecture lancée' + (a.lancees !== undefined ? ' (' + a.lancees + ')' : '') : a.auto ? '✓ Fait par Einstein' : envoi ? '✓ Fait' : '✓ Ouvert' })); return c; }
    if (a.etat === 'ignore') { c.appendChild(h('div.maxai-action-etat', { text: 'Ignoré' })); return c; }
    var ok = h('button.btn.petit.primaire', { type: 'button', text: NOMS_ACTION[a.type] || 'Confirmer' });
    var non = h('button.btn.petit.fantome', { type: 'button', text: 'Ignorer', onclick: function () { a.etat = 'ignore'; garder(); rendre(); } });
    ok.onclick = function () {
      var go = function () {
        ok.disabled = true; non.disabled = true;
        executerAction(a).then(function () { a.etat = 'fait'; garder(); if (!envoi) fermer(); rendre(); })
          .catch(function (e) { ok.disabled = false; non.disabled = false; AMX.toast(AMX.erreurTexte(e), 'erreur', 8000); });
      };
      if (a.type === 'changer_statut') AMX.confirmer('Changer le statut ?', 'NIV ' + a.vin + ' → « ' + (a.statutLibelle || a.statut) + ' ». Le changement est envoyé avec votre compte.', { ok: 'Changer le statut' }).then(function (oui) { if (oui) go(); });
      else go();
    };
    c.appendChild(h('div.maxai-action-boutons', [ok, non]));
    return c;
  }
  /* ------------------------------ Ce qu'Einstein retient ------------------------------ */
  function ouvrirMemoire() {
    var corps = h('div.maxai-memoire', [h('p.doux', 'Lecture…')]);
    var m = AMX.modale({ titre: 'Ce qu\'Einstein retient', corps: corps, proteger: false, boutons: [{ texte: 'Fermer', action: function (f) { f(); } }] });
    function dessiner(r) {
      AMX.vider(corps);
      if (!r || !r.iaMemoire) { corps.appendChild(h('p', { text: 'Le script n\'est pas à jour : redéployez-le (EinsteinOutils.gs).' })); return; }
      corps.appendChild(h('p.doux', { text: 'Dites à Einstein « retiens que… » ou « oublie que… ». Vos notes personnelles ne sont vues que par vous ; les notes d\'une concession, par tous ceux qui la voient' + (r.peutConcession ? ' (vous pouvez en ajouter : vous êtes à la direction).' : ' (seule la direction en ajoute).') }));
      if (r.savoir && r.savoir.blocs && r.savoir.blocs.length) {
        corps.appendChild(h('details.maxai-savoir', [
          h('summary', { text: 'Ce qu\'Einstein sait de votre métier (' + r.savoir.blocs.length + ' sujets, sources publiques, mis à jour le ' + r.savoir.maj + ')' }),
          h('div', r.savoir.blocs.map(function (b) { return h('div.maxai-savoir-bloc', [h('b', { text: b.titre }), h('p', { text: b.texte, style: 'white-space:pre-line;margin:4px 0 10px' })]); }))
        ]));
      }
      if (!r.notes.length) { corps.appendChild(h('p', { text: 'Aucune note pour l\'instant.' })); return; }
      r.notes.forEach(function (n) {
        corps.appendChild(h('div.maxai-note', [
          h('span.puce', { text: n.portee === 'moi' ? 'À vous' : n.compagnie }),
          h('span.maxai-note-texte', { text: n.texte }),
          n.peutEffacer ? h('button.btn.petit.fantome', { type: 'button', text: 'Oublier', onclick: function (e) {
            e.target.disabled = true;
            AMX.post({ action: 'iaMemoire', op: 'oublier', id: n.id }, { secours: false }).then(dessiner).catch(function (x) { e.target.disabled = false; AMX.toast(AMX.erreurTexte(x), 'erreur'); });
          } }) : null
        ]));
      });
    }
    AMX.post({ action: 'iaMemoire', op: 'lire' }, { secours: false }).then(dessiner).catch(function (e) { AMX.vider(corps); corps.appendChild(h('p', { text: AMX.erreurTexte(e) })); });
    return m;
  }

  function messagesPourServeur() {
    return etat.messages.filter(function (m) { return !m.erreur; }).slice(-MAX_ENVOYES).map(function (m) { return { role: m.role, content: m.content }; });
  }
  function scriptPasAJour(r) { return r && r.vehicules && r.texte === undefined && r.suggestion === undefined; }
  function envoyer() {
    var t = el.saisie.value.trim();
    if (!t || etat.enCours) return;
    el.saisie.value = ''; el.saisie.style.height = 'auto';
    etat.messages.push({ role: 'user', content: t.slice(0, 4000) });
    envoyerMessages(false);
  }
  function envoyerMessages(briefing) {
    etat.enCours = true; garder(); rendre();
    var dernier = etat.messages[etat.messages.length - 1];
    var contexte = contexteDe(briefing ? pageOuverte() : dernier.content);
    var corps = { action: 'iaDiscuter', messages: messagesPourServeur(), contexte: contexte };
    if (briefing) corps.briefing = true;
    AMX.post(corps, { delai: 240000, secours: false }).then(function (r) {
      if (scriptPasAJour(r)) throw new Error('Le script n\'est pas à jour : redéployez-le (Ia.gs, Einstein AI).');
      if (!r || r.ok === false || r.refuse) throw new Error((r && r.erreur) || 'Einstein AI n\'a pas pu répondre.');
      etat.messages.push({ role: 'assistant', content: r.texte, outils: Array.isArray(r.outils) ? r.outils.slice(0, 6) : undefined,
        actions: Array.isArray(r.actions) ? r.actions.slice(0, 3).map(function (a) { return Object.assign({ etat: '' }, a); }) : undefined, memoire: r.memoire || undefined });
      if (typeof r.reste === 'number') etat.reste = r.reste;
      /* 10 déc. (Maxime : « qu'il puisse faire des modifications lui-même ») : une action marquée auto par le serveur (Maxime
         seulement : modification demandée explicitement, relecture OpenLane) part tout de suite, avec la session de la personne. */
      var msgA = etat.messages[etat.messages.length - 1];
      (msgA.actions || []).forEach(function (a) {
        if (!a.auto) return;
        executerAction(a).then(function () { a.etat = 'fait'; garder(); rendre(); })
          .catch(function (e) { a.etat = 'erreur'; a.erreur = AMX.erreurTexte(e); garder(); rendre(); });
      });
    }).catch(function (e) {
      etat.messages.push({ role: 'assistant', content: AMX.erreurTexte(e), erreur: true });
    }).then(function () { etat.enCours = false; garder(); rendre(); });
  }
  function redigerSuggestion() {
    if (etat.enCours) return;
    etat.enCours = true; rendre();
    var dernier = etat.messages.filter(function (m) { return m.role === 'user'; }).map(function (m) { return m.content; }).join(' ');
    AMX.post({ action: 'iaDiscuter', mode: 'suggestion', messages: messagesPourServeur(), contexte: { page: pageOuverte(), source: 'site', articles: articlesProches(dernier) } }, { delai: 120000 }).then(function (r) {
      etat.enCours = false; rendre();
      if (scriptPasAJour(r)) throw new Error('Le script n\'est pas à jour : redéployez-le (Ia.gs, Einstein AI).');
      if (!r || r.ok === false || r.refuse || !r.suggestion) throw new Error((r && r.erreur) || 'Einstein AI n\'a pas pu rédiger la suggestion.');
      if (typeof r.reste === 'number') etat.reste = r.reste;
      fermer();
      if (AMX.suggestions && AMX.suggestions.nouvelle) AMX.suggestions.nouvelle(Object.assign({ source: 'maxai' }, r.suggestion));
    }).catch(function (e) { etat.enCours = false; rendre(); AMX.toast(AMX.erreurTexte(e), 'erreur', 9000); });
  }

  /* ------------------------------ La bulle ------------------------------ */
  function poserBulle() {
    if (document.getElementById('maxai-bulle')) return;
    var b = avatar(58);
    b.id = 'maxai-bulle';
    b.classList.add('maxai-flottant');
    document.body.appendChild(b);
    majBulle();
  }
  function styles() {
    var css = [
      '.maxai-avatar { display: inline-flex; align-items: center; justify-content: center; flex: none; padding: 0; border-radius: 50%; overflow: hidden; background: #fff; border: 2px solid var(--vert); cursor: pointer; vertical-align: middle; }',
      'span.maxai-avatar { cursor: default; }',
      '.maxai-sources { margin-top: 6px; font-size: 12px; color: var(--encre-3); }',
      '.maxai-action { margin-top: 10px; padding: 10px 12px; border: 1px solid var(--vert); border-radius: 10px; background: var(--vert-clair); }',
      '.maxai-action.ignore { opacity: .6; border-color: var(--trait); background: transparent; }',
      '.maxai-action-texte { font-weight: 600; margin-bottom: 8px; }',
      '.maxai-action-boutons { display: flex; gap: 8px; flex-wrap: wrap; }',
      '.maxai-action-etat { font-size: 13px; color: var(--vert-fonce); }',
      '.maxai-note { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--trait); }',
      '.maxai-note-texte { flex: 1; }',
      '.maxai-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }',
      '.maxai-avatar.sans-image { background: var(--vert); }',
      '.maxai-avatar .mono { color: #fff; font-weight: 800; font-size: 12px; letter-spacing: .04em; }',
      'button.maxai-avatar:hover { box-shadow: 0 0 0 3px var(--vert-clair); }',
      '.maxai-flottant { position: fixed; right: 18px; bottom: 18px; z-index: 95; box-shadow: var(--ombre-2); border-width: 3px; transition: transform .15s; }',
      '.maxai-flottant:hover { transform: scale(1.06); }',
      '.maxai-flottant { overflow: visible; }', '.maxai-flottant img { border-radius: 50%; }',
      '.maxai-flottant.a-voir::after { content: ""; position: absolute; top: 1px; right: 1px; width: 14px; height: 14px; border-radius: 50%; background: #7832BE; border: 2px solid #fff; animation: maxaiPouls 1.8s ease-in-out infinite; }',
      '@keyframes maxaiPouls { 0%,100% { transform: scale(1); } 50% { transform: scale(1.25); } }',
      '@media (prefers-reduced-motion: reduce) { .maxai-flottant.a-voir::after { animation: none; } }',
      '#appli:not(.pret) ~ .maxai-flottant, #appli:not(.pret) ~ .maxai-panneau, body.maxai-ouvert .maxai-flottant { display: none; }',
      'body:has(.maxai-flottant) #toasts { bottom: 90px; }',
      // v130 : la bulle ne cache plus le bas des pages (boutons, dernière ligne d'un tableau).
      'body:has(.maxai-flottant) #vue { padding-bottom: 84px; }',
      'body:has(.voile) .maxai-flottant { display: none; }',
      '@media (max-width: 1100px) { body:has(.panneau:not(:empty)) .maxai-flottant { display: none; } }',
      '@media (max-width: 860px) { .maxai-flottant { width: 46px !important; height: 46px !important; right: 12px; bottom: calc(72px + env(safe-area-inset-bottom)); } body:has(.maxai-flottant) #vue { padding-bottom: calc(130px + env(safe-area-inset-bottom)); } body:has(.maxai-flottant) #toasts { bottom: calc(128px + env(safe-area-inset-bottom)); } }',
      '.maxai-panneau { display: none; position: fixed; right: 18px; bottom: 18px; z-index: 96; width: 400px; max-width: calc(100vw - 32px); height: min(640px, calc(100vh - 100px)); background: var(--carte); border: 1px solid var(--ligne); border-radius: 16px; box-shadow: 0 16px 48px rgba(16, 24, 40, .22); flex-direction: column; overflow: hidden; }',
      'body.maxai-ouvert .maxai-panneau { display: flex; }',
      '.maxai-tete { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--ligne); background: linear-gradient(120deg, var(--noir) 0%, #12402A 100%); color: #fff; }',
      '.maxai-tete .btn.fantome { color: #fff; border-color: rgba(255,255,255,.35); background: transparent; }',
      '.maxai-nom { flex: 1; display: flex; flex-direction: column; line-height: 1.2; }',
      '.maxai-nom b { font-size: 16px; } .maxai-nom span { font-size: 12px; opacity: .8; }',
      '.maxai-fermer { background: none; border: 0; color: #fff; width: 32px; height: 32px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; }',
      '.maxai-fermer:hover { background: rgba(255,255,255,.12); } .maxai-fermer svg { width: 18px; height: 18px; }',
      '.maxai-fil { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; background: var(--carte-2); }',
      '.maxai-msg { display: flex; gap: 8px; align-items: flex-end; max-width: 100%; }',
      '.maxai-msg.moi { justify-content: flex-end; }',
      '.maxai-bulle-texte { padding: 9px 12px; border-radius: 14px; font-size: 14px; line-height: 1.45; max-width: 85%; overflow-wrap: anywhere; }',
      '.maxai-msg.lui .maxai-bulle-texte { background: var(--carte); border: 1px solid var(--ligne); color: var(--encre); border-bottom-left-radius: 4px; }',
      '.maxai-msg.moi .maxai-bulle-texte { background: var(--vert); color: #fff; border-bottom-right-radius: 4px; white-space: pre-wrap; }',
      '.maxai-bulle-texte.erreur { background: var(--rouge-bg) !important; border-color: var(--rouge-bord) !important; color: var(--rouge) !important; }',
      '.maxai-bulle-texte p { margin: 0 0 6px; } .maxai-bulle-texte p:last-child { margin: 0; }',
      '.maxai-bulle-texte ul, .maxai-bulle-texte ol { margin: 4px 0 6px; padding-left: 20px; } .maxai-bulle-texte li { margin: 2px 0; }',
      '.maxai-bulle-texte.attente { display: inline-flex; gap: 4px; padding: 12px 14px; }',
      '.maxai-bulle-texte.attente span { width: 7px; height: 7px; border-radius: 50%; background: var(--encre-4); animation: maxaiPoint 1s infinite ease-in-out; }',
      '.maxai-bulle-texte.attente span:nth-child(2) { animation-delay: .15s; } .maxai-bulle-texte.attente span:nth-child(3) { animation-delay: .3s; }',
      '@keyframes maxaiPoint { 0%, 80%, 100% { opacity: .3; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }',
      '.maxai-idees { display: flex; flex-wrap: wrap; gap: 6px; padding-left: 36px; }',
      '.maxai-idee { cursor: pointer; border: 1px solid var(--vert); color: var(--vert-fonce); background: var(--vert-clair); }',
      '.maxai-pied { border-top: 1px solid var(--ligne); padding: 10px 12px; background: var(--carte); }',
      '.maxai-ecrire { display: flex; gap: 8px; align-items: flex-end; }',
      '.maxai-saisie { flex: 1; resize: none; min-height: 40px; max-height: 140px; padding: 9px 11px; border: 1px solid var(--ligne-forte); border-radius: 10px; font: inherit; font-size: 14px; }',
      '.maxai-saisie:focus { outline: none; border-color: var(--vert); box-shadow: 0 0 0 3px rgba(0, 136, 64, .15); }',
      '.maxai-envoyer { height: 40px; width: 44px; padding: 0; justify-content: center; }',
      '.maxai-bas { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; }',
      '.maxai-info { font-size: 12px; color: var(--encre-3); }',
      '.maxai-redige { display: flex; align-items: center; gap: 8px; color: var(--vert-fonce); font-weight: 500; }',
      '@media (max-width: 640px) { .maxai-panneau { right: 0; bottom: 0; width: 100vw; max-width: 100vw; height: 100dvh; border-radius: 0; } }',
      '@media print { .maxai-flottant, .maxai-panneau { display: none !important; } }'
    ].join('\n');
    document.head.appendChild(h('style#maxai-style', { text: css }));
  }

  // Déconnexion (AMX.deconnecter) : la discussion de l'ancienne personne disparaît de l'onglet.
  function vider() { etat.messages = []; etat.reste = null; try { sessionStorage.removeItem(CLE); localStorage.removeItem(CLE); } catch (e) {} fermer(); if (el.panneau) rendre(); }
  AMX.maxai = { avatar: avatar, ouvrir: ouvrir, fermer: fermer, vider: vider, articlesProches: articlesProches };
  styles();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poserBulle); else poserBulle();
})();
