/* ScanAutomax — 23 déc. 2026 : les pages se chargent quand on les ouvre.
   Dans index.html, un fichier différé s'écrit <script type="text/plain" data-page="board" src="assets/board.js?v=N"></script> : le navigateur ne le
   lit pas. Ici, une « souche » le remplace (mêmes titre et règle de visibilité) ; à l'ouverture de la page, le vrai fichier est chargé et prend sa place
   (voir AMX.section plus bas). RÈGLES : un changement de visibilité ou de titre dans un fichier différé se fait AUSSI ici ; un fichier gardé qui appelle
   AMX.x.y d'un fichier différé a besoin de « y » dans la souche. Fichiers jamais chargés (modules cachés le 23 déc.) : soumission, videos, renouvellement
   — pour en remettre un, lui rendre une balise <script> ordinaire. */
(function () {
  'use strict';
  var h = AMX.h, enCours = {};

  /* ------------------------------------------------------------ Charger */
  function unFichier(nom) {
    if (enCours[nom]) return enCours[nom];
    enCours[nom] = new Promise(function (ok, non) {
      var b = document.querySelector('script[data-page="' + nom + '"]');
      if (!b) { non(new Error('page inconnue : ' + nom)); return; }
      var s = document.createElement('script');
      s.async = false; s.src = b.getAttribute('src');   /* async = false : téléchargés ensemble, exécutés dans l'ordre */
      s.onload = function () { ok(); };
      s.onerror = function () { delete enCours[nom]; s.remove(); non(new Error('La page n\'a pas pu être chargée. Vérifiez votre connexion.')); };
      document.head.appendChild(s);
    });
    return enCours[nom];
  }
  function charger(noms) { return Promise.all(noms.map(unFichier)); }

  /* Une page qui attend son fichier : chargeur, puis la vraie page ; navigation et fermeture suivent. */
  function relais(noms, conteneur, ctx, faire) {
    var vivant = true, enfant = null;
    function erreur(e) {
      if (!vivant) return;
      AMX.vider(conteneur);
      conteneur.appendChild(h('div.page', [h('div.vide', [h('p', { text: (e && e.message) || 'La page n\'a pas pu être chargée.' }), h('button.btn', { type: 'button', text: 'Réessayer', onclick: lancer })])]));
    }
    function monter() { AMX.vider(conteneur); enfant = faire(conteneur, ctx) || {}; }
    function lancer() {
      AMX.vider(conteneur);
      conteneur.appendChild(AMX.chargeur('Ouverture de la page', { compact: true }));
      charger(noms).then(function () { if (vivant) monter(); }).catch(function (e) { if (window.console) console.error(e); erreur(e); });
    }
    lancer();
    return {
      naviguer: function (c) {
        ctx = c;
        if (!enfant) return;
        if (enfant.naviguer) { enfant.naviguer(c); return; }
        if (enfant.demonter) { try { enfant.demonter(); } catch (e) {} }
        monter();
      },
      rafraichir: function () { if (enfant && enfant.rafraichir) enfant.rafraichir(); },
      demonter: function () { vivant = false; if (enfant && enfant.demonter) enfant.demonter(); enfant = null; }
    };
  }
  /* Le vrai fichier appelle AMX.section(id, …) : on garde sa section à part, la souche reste en place et y mène (avec tous les fichiers de son groupe). */
  var souches = {}, reelles = {}, inscrire = AMX.section;
  AMX.section = function (id, def) {
    if (!souches[id]) { inscrire(id, def); return; }
    def.id = id; reelles[id] = def;
    if (def.onglets) souches[id].onglets = def.onglets;
    if (def.compteur) souches[id].compteur = def.compteur;
    if (def.visible) souches[id].visible = def.visible;
  };
  /* Une section différée. */
  function page(id, noms, titre, icone, ordre, visible) {
    var souche = { titre: titre, icone: icone, ordre: ordre, visible: visible };
    souche.monter = function (c, ctx) {
      return relais(noms, c, ctx, function (c2, ctx2) {
        var s = reelles[id];
        if (!s) throw new Error('La page n\'a pas pu être chargée.');
        return s.monter(c2, ctx2);
      });
    };
    inscrire(id, souche); souches[id] = souche;
  }
  /* Une vue d'Outils (AMX.vues.X, construite par new, avec .el). */
  function vue(noms, lire) {
    return function (ctx) {
      var el = h('div'), r = relais(noms, el, ctx, function (c, ctx2) { var V = lire(), v = new V(ctx2); c.appendChild(v.el); if (v.naviguer) v.naviguer(ctx2); return v; });
      this.el = el; this.naviguer = r.naviguer; this.demonter = r.demonter;
    };
  }
  /* Une fonction appelée avant que le fichier soit là : on charge, puis on appelle la vraie. */
  function plusTard(noms, objet, nom, delai) {
    return function () {
      var a = arguments;
      return new Promise(function (ok) { setTimeout(ok, delai || 0); }).then(function () { return charger(noms); }).then(function () { return AMX[objet][nom].apply(null, a); });
    };
  }
  AMX.pagesLegeres = { charger: charger, relais: relais, vue: vue };

  /* ------------------------------------------------------------ Qui voit quoi (copies des règles des fichiers) */
  var rien = function () { return ''; }, oublier = function () {};
  function P() { return AMX.session.perms || {}; }
  function R() { return String(P().role || AMX.session.role || ''); }
  function gere() { var p = P(); return !!(p.gererUtilisateurs || p.gererAdmins); }
  function un(liste) { return liste.indexOf(R()) >= 0; }
  function complet() { return AMX.rhNiveau() === 'complet'; }
  var DIR = ['proprietaire', 'admin', 'gestionnaire', 'direction_ventes'], EXCLUS = ['service', 'direction_service', 'marketing', 'utilisateur', 'rh', 'inactif'];
  function board() { var p = P(); if (typeof p.voirBoard === 'boolean') return p.voirBoard; return AMX.estAdmin() || DIR.concat(['directeur_commercial', 'vendeur']).indexOf(String(AMX.session.role || '')) >= 0; }
  function stock() { return !!(AMX.perm('ficheAchat') || AMX.perm('changerStatut') || AMX.perm('modifierMontants') || AMX.estAdmin()); }
  function pub() { return un(DIR.concat(['marketing'])) || gere(); }
  function web() { return un(DIR.concat(['direction_service', 'marketing'])) || gere(); }
  function rapports() { var p = AMX.session.perms; if (!p) return AMX.estAdmin(); return !!(p.voirResultats || p.modifierMontants || p.ficheAchat || p.changerStatut || gere()) || un(DIR.concat(['evaluateur'])); }
  function resultats() { return !!(AMX.perm('voirResultats') || AMX.estAdmin()); }
  function kpi() { var p = P(); if (typeof p.voirKpi === 'boolean') return p.voirKpi; return un(['admin', 'proprietaire']); }
  function taux() { return R() !== 'inactif' && (un(DIR.concat(['directeur_commercial'])) || P().ventesFI === true || gere()); }
  function codes(liste) { return !!AMX.codesPour && AMX.codesPour('inventaire').some(function (c) { return liste.indexOf(c) >= 0; }); }
  function desking() { return !!R() && !un(EXCLUS) && codes(['STM', 'HAWKS']); }
  function locbmw() { return !!R() && !un(EXCLUS) && codes(['BMW']); }
  function locSeul() { return R() === 'locationbmw'; }
  function lmb() { return P().role === 'proprietaire' || AMX.session.role === 'proprietaire' || String(AMX.session.courriel || '').toLowerCase() === 'mefournier@groupeautomax.com'; }
  function embauches() { return complet() || un(['admin']) || AMX.rhNiveau() === 'limite'; }
  function employes() { return complet() || (un(['admin']) && !!AMX.rhVolet('employes')); }
  function departs() { return complet() || ((un(['admin']) || AMX.rhNiveau() === 'limite') && !!AMX.rhVolet('departs')); }
  function reference() { return R() !== 'inactif' && (complet() || (!!AMX.rhVolet('reference') && (embauches() || un(['admin'])))); }
  function recevables() { var p = P(); return R() !== 'inactif' && (un(['proprietaire']) || gere() || p.ventesCompta === true || p.comptabilite === true || p.recevablesManuf === true); }
  function courtoisie() { return un(DIR.concat(['direction_service', 'service'])) || !!P().gererUtilisateurs; }
  function clients() { var p = P(); return !!(p.consulter || p.ficheAchat || p.changerStatut || p.voirResultats || p.gererUtilisateurs); }

  /* ------------------------------------------------------------ Les pages */
  AMX.icones.kpi = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="12" width="4" height="8" rx="1"/><rect x="10" y="7" width="4" height="13" rx="1"/><rect x="17" y="3" width="4" height="17" rx="1"/></svg>';
  AMX.icones.listes = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 11.5l2 2 4-4"/><path d="M9 17h6"/></svg>';
  var RH = ['rh', 'embauches', 'employes', 'departs', 'reference', 'rh-acces', 'sst'];
  page('board', ['board'], 'Board des ventes', 'vente', 9, board);
  page('achat', ['achat'], 'Fiche d\'achat', 'achat', 30, function () { return AMX.perm('ficheAchat'); });
  page('analyse', ['analyse-usage'], 'Analyse occasion', 'inventaire', 21, stock);
  page('topvendeurs', ['top-vendeurs'], 'Top vendeurs', 'inventaire', 22, stock);
  page('rapportsocc', ['rapports-occasion'], 'Rapports échanges et achats', 'resultat', 24, rapports);
  page('listes', ['listes'], 'Listes et audits', 'listes', 24, function () { return !!(AMX.perm('consulter') || AMX.perm('audit') || AMX.perm('changerStatut') || AMX.estAdmin()); });
  page('locbmw', ['location-bmw'], 'Location BMW', 'voiture', 26, locbmw);
  page('desking', ['taux', 'offre-doc', 'desking', 'desking-batir', 'desking-neuf', 'einstein-desking', 'einstein-conseils'], 'Einstein Desking', 'vente', 17, desking);
  page('taux', ['taux'], 'Taux Einstein', 'resultat', 18, taux);
  page('lmb', ['lmb', 'lmb-dossiers'], 'LMB', 'kpi', 52, lmb);
  page('fluxgoogle', ['flux-google'], 'Annonces Google', 'voiture', 36, pub);
  page('annoncesanalyse', ['flux-google', 'annonces-script-ads', 'annonces-analyse'], 'Analyse des annonces', 'resultat', 37, pub);
  page('contenu', ['contenu'], 'Générateur de contenu', 'aide', 37, web);
  page('pagesVehicules', ['contenu', 'pages-vehicules'], 'Création page Web', 'marketing', 38, web);
  page('reseaux', ['reseaux'], 'Réseaux sociaux', 'marketing', 38, web);
  page('portefeuille', ['equite', 'portefeuille'], 'Portefeuille clients', 'relance', 31, clients);
  page('campagnesRelance', ['equite', 'portefeuille', 'campagnes-relance'], 'Campagnes', 'relance', 32, clients);
  page('listeMatin', ['equite', 'portefeuille', 'campagnes-relance'], 'Liste du matin', 'relance', 33, clients);
  page('courtoisie', ['courtoisie'], 'Courtoisie', 'service', 16, courtoisie);
  page('recevables', ['comptabilite'], 'Recevables manufacturier', 'resultat', 46, recevables);
  page('resultat', ['graphiques', 'resultat'], 'Résultat', 'resultat', 50, resultats);
  page('kpi', ['kpi'], 'KPI', 'kpi', 51, kpi);
  page('admin', ['traction', 'admin'], 'Admin', 'admin', 90, function () { return AMX.estAdmin(); });
  page('rh', RH, 'Ressources humaines', 'achat', 56, complet);
  page('embauches', RH, 'Conditions d\'embauche', 'achat', 57, embauches);
  page('employes', RH, 'Dossiers des employés', 'admin', 57, employes);
  page('departs', RH, 'Départs', 'admin', 57, departs);
  page('reference', RH, 'Documents de référence', 'achat', 58, reference);
  page('rhurgences', RH, 'Contacts d\'urgence', 'alerte', 59, function () { return !!AMX.rhNiveau(); });
  page('rhacces', RH, 'Accès RH', 'cadenas', 60, complet);
  page('sst', RH, 'Santé et sécurité', 'alerte', 58, function () { return !!AMX.session.courriel; });

  AMX.vues = AMX.vues || {};
  AMX.vues.ImportPortefeuille = vue(['equite'], function () { return AMX.vues.ImportPortefeuille; });
  AMX.vues.ImportHawks = vue(['equite', 'import-hawks'], function () { return AMX.vues.ImportHawks; });

  /* ------------------------------------------------------------ Ce que les autres pages demandent avant l'ouverture */
  AMX.locationBmw = { peutVoir: locbmw, seul: locSeul, vider: oublier };
  AMX.desking = { peutVoir: desking };
  AMX.taux = { peutVoir: taux, vider: oublier, charger: plusTard(['taux'], 'taux', 'charger', 3000), recues: function () { return null; } };
  AMX.fluxGoogle = { peutVoir: pub, compteur: rien };
  AMX.annoncesAnalyse = { peutVoir: pub };
  AMX.reseaux = { peutVoir: web };
  AMX.pagesVehicules = { creer: plusTard(['contenu', 'pages-vehicules'], 'pagesVehicules', 'creer'), publier: plusTard(['contenu', 'pages-vehicules'], 'pagesVehicules', 'publier') };
  AMX.equite = { vider: oublier };
  AMX.relance = { equite: function (c, ctx) { return relais(['equite', 'relance'], c, ctx, function (c2, ctx2) { return AMX.relance.equite(c2, ctx2); }); } };
  AMX.portefeuille = { vider: oublier, pages: plusTard(['portefeuille'], 'portefeuille', 'pages', 3000), reponsesATraiter: function () { return []; } };
  AMX.campagnesRelance = { vider: oublier };
  AMX.lmb = { vider: oublier, pdfDePhotos: true };   /* pdfDePhotos : « Dossiers papier » existe (menu de LMB, app.js) */
  AMX.courtoisie = { compteur: rien, vider: oublier };
  AMX.recevables = { peutVoir: recevables };
  AMX.importHawks = { voit: function () { return un(['proprietaire']); } };
  AMX.rh = { peutVoir: complet, compteur: rien, vider: oublier };
  AMX.embauches = { peutVoir: embauches, compteur: rien, vider: oublier };
  AMX.employes = { peutVoir: employes, vider: oublier };
  AMX.departs = { peutVoir: departs, compteur: rien };
  AMX.reference = { peutVoir: reference };
  AMX.sst = { peutGerer: function () { return complet() || un(['admin']); }, compteur: rien, vider: oublier };

  /* L'Aide (contenu à part) et État des imports (favoris de trois pages différées) : fichiers gardés, enveloppés une fois la personne connectée. */
  var CACHES_AIDE = /^(soum-|soumissions$|rel-campagnes$|svc-texto-(estime|paiement)$)/;
  function aide() {
    return charger(['aide-contenu']).then(function () {
      var c = AMX.AIDE_CONTENU; if (!c || c.trie) return; c.trie = true;   /* les articles des modules cachés */
      c.sections = c.sections.filter(function (s) { if (CACHES_AIDE.test(s.id)) return false; s.articles = s.articles.filter(function (a) { return !CACHES_AIDE.test(a.id); }); return s.articles.length > 0; });
    });
  }
  AMX.pagesLegeres.aide = aide;
  document.addEventListener('automax:connecte', function () {
    var s = (AMX.sources && AMX.sources.aide) || AMX.sections.aide, V = AMX.vues.Imports;
    if (s && !s.enveloppe) {
      var m = s.monter; s.enveloppe = true;
      s.monter = function (c, ctx) { if (AMX.AIDE_CONTENU) return m.call(s, c, ctx); return relais(['aide-contenu'], c, ctx, function (c2, x2) { aide(); return m.call(s, c2, x2); }); };
    }
    if (V && !V.enveloppe) { AMX.vues.Imports = vue(['contenu', 'employes', 'equite'], function () { return V; }); AMX.vues.Imports.enveloppe = true; }
    setTimeout(function () { aide().catch(oublier); }, 6000);   /* pour Einstein et les nouveautés */
  });

  /* Rôle « Location BMW seulement » : même marque que location-bmw.js, avant que la page soit ouverte. */
  function marquerSeul() { try { document.documentElement.classList.toggle('role-locbmw-seul', locSeul()); } catch (e) {} }
  var cs = document.createElement('style'); cs.id = 'css-locbmw-seul'; cs.textContent = 'html.role-locbmw-seul #maxai-bulle, html.role-locbmw-seul .maxai-flottant, html.role-locbmw-seul .recherche-globale, html.role-locbmw-seul .cie-globale { display: none !important; }'; document.head.appendChild(cs);
  marquerSeul(); document.addEventListener('amx:profil', marquerSeul); document.addEventListener('automax:connecte', marquerSeul);
})();
