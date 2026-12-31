/* =========================================================================
   Groupe Automax — interface d'inventaire v2 : noyau de l'application
   -------------------------------------------------------------------------
   Une seule page (index.html), des sections chargées par le routeur
   (#/inventaire/us, #/offres/recues, #/achat?vin=…). Chaque section est un
   module séparé (assets/*.js) qui s'enregistre avec AMX.section(...).

   Ce fichier fournit :
     - la session (courriel → code à six chiffres → jeton), même backend que
       l'app iPhone (Auth.gs) ;
     - le client API (GET avec reprise, POST sans reprise, jeton ajouté,
       session expirée détectée) ;
     - le routeur, la barre du haut, les sous-onglets ;
     - le cache d'inventaire partagé (US / CAN / DETAIL) ;
     - des utilitaires d'interface (h, esc, toast, modale, confirmer…).
   ========================================================================= */
(function () {
  'use strict';

  var URL_BACKEND = 'https://script.google.com/macros/s/AKfycbwZsbAEELfW5Ce80l3v39unBI6L3js8IQ3iYilrGDNK2zUzlv16XxkoZYZuf4t3tgfX/exec';
  // 23 nov. (vitesse) : le petit script « Scan Automax lectures » (Lectures.gs côté principal). Mesuré : une demande au script
  // principal revient en 6-7 s même vide (Google charge ses 143 fichiers / 5 Mo avant la première ligne) ; ce petit projet
  // répond en 1-1,5 s. Il sert, sans logique métier, ce que le principal a publié (registres de l'usagé, jeu des neufs) ;
  // s'il répond { repli: true } (lecture périmée par une écriture, jeton pas encore vérifié…) ou s'il ne répond pas, la
  // même demande repart vers le script principal. Jamais pour ?frais=1 / force, ni pour une écriture.
  var URL_LECTURES = 'https://script.google.com/macros/s/AKfycbyP2dRwsCBHBmn_YeF1lOj7a9LZtDZ2QUXzwNF_VMCW7uZhqqEKT0Qy8ht5Sc_Prb027Q/exec';
  var ROUTES_LECTURES = /^(torqueIndex|resultatRaw|tempsEtapes|tractionKpi|ventesSources|ventesVendus|evalDestinations|registres|neufs|ventes|evalVin|ficheVin|decoder|carfaxPastilles|photosD2c|service|avis|equite|echanges|demandes|evalDemandes|achatsAuto|achatsCourriels|crmLeads|exuLoads|boardVentes|occasions|fluxGoogle|courtoisie|openlane|rdv|csi|eblock|occasionsMarche|offresLocation|releases|avisRelances|annoncesAnalyse|torque|lmb|rapportEchanges|rapportAchats|kpi|promotions|fidelite|recevables|csiAlertes|tauxBanques|resultatCan|resultatNeuf|analyseUsage|constructeur|manheim|grillesRecues|evaluationsUs|importsEtat|provenances|pagesOffre|suggestions|coutsDms|banqueBmw|campagnesRelance|catalogue|equiteCrm|leadTextos|listesDepot|prixDetail|programmesAuto|programmesMois|soumissions|traction|transports|usagesSupprimes|googleAnalytics|offresGmf|evaluations|carfaxLiens|torqueEtat|concessionInfo|marcheRegion|cfxEtat|exportParams|tauxUsd|cfEtat|rabaisD2c|listeMatin|demandeReglages|saaqEtat|rh|rhEmbauches|rhDeparts|rhReference|rhAcces|sst|employes|employesUrgence|portefeuille|topVendeurs|haussesEchange|ventesRecap|recherchesVehicule|utilisateursOnglets|checkStatutVin|openlaneVin|torqueVin|eblockVin|manheimVin|serviceDossier|venteVin|historiqueStock|kmHistorique|offresRecues|vitrineListe|acheteursExternes|leadListe|venteRdrComparer|locationBmw|contenuPages|utilisateurs|journalAdmin|avisReglages|parametres|openlaneEtat|revueApple|echangesEtat|videos)$/;   /* 6 déc. (midi, v527) : + valeurs OpenLane et évaluations Torque d'un véhicule. 6 déc. (matin, v526) : + vérification d'un NIV de la fiche d'achat (copie des registres). 6 déc. (matin, v525) : + portefeuille, top vendeurs, hausses, récapitulatif des ventes, recherches de véhicule, onglets des comptes. 6 déc. (nuit, v524) : + SAAQ, RH (envois, embauches, départs, référence, accès), SST, employés et contacts d'urgence — la liste des employés d'un compte RH (NAS masqué, naissance) reste au principal. 6 déc. (nuit, v523) : + registre des évaluations, liens CARFAX, état Torque, concession, marché par région, états CARFAX et Central Fleet, exportation, taux, rabais D2C, liste du matin, réglages des demandes. 6 déc. (nuit, v522) : + 23 routes (neufs du manufacturier, BMW FS, grilles, imports, provenances, pages d'offre, suggestions, transports…). 6 déc. (soir, v521) : + rapports, KPI, promotions, fidélité, recevables, alertes CSI, taux, résultats Canada et neufs, analyse occasion (copies par personne). 6 déc. (soir) : + releases, demandes d'avis, analyse Google, archive Torque, LMB. 6 déc. : + rendez-vous, CSI, eBlock, prix du marché, offres de location. 5 déc. : + une évaluation, une fiche d'achat et un NIV déjà décodé (lus directement, toujours à jour) */
  /* 23 nov. (soir) : + le Livre des ventes (comptes qui voient les montants ; les autres reviennent au principal) */
  function parLectures(params, opts) {
    if (!URL_LECTURES || opts.lectures === false || !params || typeof params !== 'object') return false;
    if (params.frais || params.force || params.app || params.relire) return false;
    if (params.leger && !(params.ventes && params.mois === 'tout' && !params.compagnie)) return false;   /* 6 déc. (v534) : seule la liste légère de tout le livre */
    var cles = Object.keys(params).filter(function (k) { return k !== 'gz' && k !== '_'; });
    if (cles[0] === 'employes' && typeof AMX.rhNiveau === 'function' && AMX.rhNiveau() === 'complet') return false;   /* NAS masqué et naissance : jamais copiés */
    if (opts.lectures === true && (params.photosVin || (params.marche && !params.listes))) return true;   /* 31 déc. : analyse et photos par le petit script, sur demande seulement (mesure) */
    return cles.length > 0 && ROUTES_LECTURES.test(cles[0]) && cles.every(function (k) { return /^(torqueIndex|resultatRaw|tempsEtapes|tractionKpi|ventesSources|ventesVendus|evalDestinations|registres|neufs|ventes|compagnie|mois|sansRelire|leger|evalVin|ficheVin|decoder|carfaxPastilles|photosD2c|service|tout|avis|equite|echanges|demandes|evalDemandes|achatsAuto|achatsCourriels|crmLeads|exuLoads|boardVentes|occasions|fluxGoogle|courtoisie|openlane|rdv|du|au|csi|eblock|occasionsMarche|sansAnnonces|annoncesSeules|offresLocation|releases|avisRelances|annoncesAnalyse|torque|lmb|rapportEchanges|rapportAchats|kpi|promotions|fidelite|recevables|csiAlertes|tauxBanques|resultatCan|resultatNeuf|analyseUsage|constructeur|manheim|grillesRecues|evaluationsUs|importsEtat|provenances|pagesOffre|suggestions|coutsDms|banqueBmw|campagnesRelance|catalogue|equiteCrm|leadTextos|listesDepot|prixDetail|programmesAuto|programmesMois|soumissions|traction|transports|usagesSupprimes|googleAnalytics|offresGmf|evaluations|carfaxLiens|torqueEtat|concessionInfo|marcheRegion|cfxEtat|exportParams|tauxUsd|cfEtat|rabaisD2c|listeMatin|demandeReglages|saaqEtat|rh|rhEmbauches|rhDeparts|rhReference|rhAcces|sst|employes|employesUrgence|portefeuille|topVendeurs|haussesEchange|ventesRecap|recherchesVehicule|utilisateursOnglets|checkStatutVin|openlaneVin|torqueVin|eblockVin|manheimVin|serviceDossier|venteVin|stock|historiqueStock|q|kmHistorique|km|resume|offresRecues|vitrineListe|acheteursExternes|leadListe|venteRdrComparer|locationBmw|contenuPages|annee|type|flotte|tous|id|jour|seulMerchant|modele|date|utilisateurs|journalAdmin|avisReglages|parametres|openlaneEtat|revueApple|echangesEtat|videos)$/.test(k); });
  }
  var SITE_PUBLIC = 'https://groupeautomax.github.io/inventaireus/';

  // Mêmes clés que l'ancien site : une session ouverte reste ouverte.
  var CLE = { mail: 'pg_utilisateur_v1', nom: 'pg_nom_v1', role: 'pg_role_v1', jeton: 'pg_jeton_v1', perms: 'amx_perms_v1', expire: 'amx_session_expire_v1', tel: 'amx_tel_v1', textos: 'amx_textos_v1', canal: 'amx_canal_code_v1' };
  // CLE.canal (8 oct.) : par où cette personne a reçu son dernier code sur CET appareil — 'courriel' ou
  // 'texto'. Propre à l'appareil, gardé à la déconnexion : le bouton proposé en premier s'en souvient.

  var AMX = window.AMX = { URL: URL_BACKEND, SITE: SITE_PUBLIC, sections: {}, session: { courriel: '', nom: '', role: '', perms: null, telephone: '', textos: null } };

  // Session (6 oct.) : une connexion vaut 30 jours, sur le site comme dans l'app — c'est le serveur
  // (Auth.gs, AUTH_DUREE_JETON_J) qui tranche ; ici on garde la date pour l'afficher et éviter un aller-retour inutile.
  AMX.sessionExpire = function () { var t = parseInt(lire(CLE.expire), 10); return isFinite(t) && t > 0 ? new Date(t) : null; };
  AMX.sessionTexte = function () { var d = AMX.sessionExpire(); if (!d) return ''; var j = Math.ceil((d.getTime() - Date.now()) / 86400000); return 'Connecté jusqu\'au ' + d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'long' }) + (j > 0 ? ' (' + j + ' jour' + (j > 1 ? 's' : '') + ')' : ''); };

  /* ------------------------------ Mémoire ------------------------------ */
  function lire(c) { try { return localStorage.getItem(c) || ''; } catch (e) { return ''; } }
  function ecrire(c, v) { return ecrireStockage(c, v); }
  function effacer(c) { try { localStorage.removeItem(c); } catch (e) {} }
  /* Stockage plein (5 nov.) : le navigateur n'accorde qu'environ 5 Mo au site, et les copies de pages (amx_cache_*) le
     remplissaient. Une écriture refusée (MMR tapé, choix, session) échouait sans rien dire. Maintenant, une écriture
     refusée retire les copies de pages les plus vieilles, une à la fois, et réessaie : une copie se refait au prochain
     chargement, une saisie non. Vrai pour toute écriture du site (AMX.memo, session, AMX.cacheLocal). */
  function copiesLocales(sauf) {
    var l = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('amx_cache_') !== 0 || k === sauf) continue;
        var t = localStorage.getItem(k) || '', m = /"quand":(\d+)/.exec(t.slice(0, 40));
        l.push({ k: k, quand: m ? +m[1] : 0 });
      }
    } catch (e) {}
    return l.sort(function (a, b) { return a.quand - b.quand; });
  }
  function ecrireStockage(c, v) {
    try { localStorage.setItem(c, v); return true; } catch (e) {}
    var l = copiesLocales(c);
    for (var i = 0; i < l.length; i++) {
      try { localStorage.removeItem(l[i].k); } catch (e) {}
      try { localStorage.setItem(c, v); return true; } catch (e) {}
    }
    return false;
  }
  AMX.memo = {
    lire: function (k, defaut) { var v = lire('amx_' + k); if (v === '') return defaut; try { return JSON.parse(v); } catch (e) { return defaut; } },
    ecrire: function (k, v) { ecrire('amx_' + k, JSON.stringify(v)); }
  };

  /* ---------------------- Nouvelle interface (v131, 23 oct.) ----------------------
     Maxime : « la nouvelle interface derrière un interrupteur : barre latérale, concession dans la barre, Ctrl+K,
     Accueil « À faire », puis la page Occasion refaite ». html.ui2 l'allume. Propre à l'appareil (localStorage amx_ui) ;
     ?ui=2 / ?ui=1 dans l'adresse l'allume / l'éteint d'un lien ; menu du compte → « Essayer la nouvelle interface ».
     v132 (Maxime : « allume la nouvelle interface par défaut pour tout le monde, avec l'option de revenir à l'ancienne ») :
     allumée partout, sauf sur un appareil où quelqu'un a choisi « Revenir à l'ancienne interface » (amx_ui = '1'). */
  (function () {
    try { var p = new URLSearchParams(location.search).get('ui'); if (p === '2' || p === '1') ecrire('amx_ui', p); } catch (e) {}
    if (lire('amx_ui') !== '1') document.documentElement.classList.add('ui2');
    /* 30 nov. (Maxime : « j'aime pas les petits caractères ; tout doit être plus simple, plus fluide ») : la taille du texte,
       réglable par appareil dans le menu du compte. « Grande » par défaut ; agit sur ordinateur seulement (app.css). */
    (function () { var t = lire('amx_texte'); document.documentElement.setAttribute('data-texte', t === 'normal' || t === 'tgrand' ? t : 'grand'); })();
  })();
  AMX.ui2 = function () { return document.documentElement.classList.contains('ui2'); };
  /* Le zoom réel d'un élément (taille du texte) : currentCSSZoom quand le navigateur le donne, sinon le produit des zoom. */
  AMX.zoomDe = function (el) {
    if (el && typeof el.currentCSSZoom === 'number' && el.currentCSSZoom > 0) return el.currentCSSZoom;
    var z = 1; for (var e = el; e && e.nodeType === 1; e = e.parentElement) { var v = parseFloat(getComputedStyle(e).zoom); if (v > 0) z *= v; }
    return z || 1;
  };
  AMX.TAILLES_TEXTE = [['normal', 'Normale'], ['grand', 'Grande'], ['tgrand', 'Très grande']];
  AMX.tailleTexte = function (t) {
    if (t) { document.documentElement.setAttribute('data-texte', t); try { localStorage.setItem('amx_texte', t); } catch (e) {} }
    return document.documentElement.getAttribute('data-texte') || 'grand';
  };
  AMX.ligneTailleTexte = function () {
    var ligne = h('div.taille-texte', [h('span', 'Taille du texte')]);
    var seg = h('div.segment.petit');
    var dessiner = function () {
      AMX.vider(seg);
      AMX.TAILLES_TEXTE.forEach(function (x) {
        seg.appendChild(h('button' + (AMX.tailleTexte() === x[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': AMX.tailleTexte() === x[0] ? 'true' : 'false', text: x[1],
          onclick: function (e) { e.stopPropagation(); AMX.tailleTexte(x[0]); dessiner(); } }));
      });
    };
    dessiner(); ligne.appendChild(seg);
    return ligne;
  };
  AMX.basculerInterface = function (nouvelle) {
    ecrire('amx_ui', nouvelle ? '2' : '1');
    try { var u = new URL(location.href); u.searchParams.delete('ui'); history.replaceState(null, '', u.toString()); } catch (e) {}
    location.reload();
  };

  /* ---------------------------- Utilitaires ---------------------------- */
  var esc = AMX.esc = function (s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // h('div.classe#id', {attr: ...}, [enfants]) — petit constructeur de DOM.
  var h = AMX.h = function (sel, attrs, enfants) {
    if (Array.isArray(attrs) || typeof attrs === 'string' || attrs instanceof Node) { enfants = attrs; attrs = {}; }
    attrs = attrs || {};
    var parts = String(sel).split(/(?=[.#])/);
    var el = document.createElement(parts[0] || 'div');
    parts.slice(1).forEach(function (p) { if (p[0] === '.') el.classList.add(p.slice(1)); else if (p[0] === '#') el.id = p.slice(1); });
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.keys(v).forEach(function (d) { el.dataset[d] = v[d]; });
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    (function ajouter(e) {
      if (e === undefined || e === null || e === false) return;
      if (Array.isArray(e)) { e.forEach(ajouter); return; }
      if (e instanceof Node) { el.appendChild(e); return; }
      el.appendChild(document.createTextNode(String(e)));
    })(enfants);
    return el;
  };
  AMX.vider = function (el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; };

  // Chargement « Groupe Automax » (Maxime, 6 oct. : « quand une page load, indique
  // quelque chose de le fun qui tourne »). Un anneau vert qui tourne, une petite
  // auto qui roule, la marque, et une phrase qui change toutes les deux secondes.
  // AMX.chargeur('Inventaire Detail') → élément à poser à la place des squelettes ;
  // il arrête son horloge tout seul quand on le retire de la page.
  var CHARGEUR_PHRASES = ['On réchauffe le moteur…', 'On fait le tour du lot…', 'On compte les clés…', 'On vérifie les NIV…',
    'On remplit le réservoir…', 'On ajuste les miroirs…', 'On gonfle les pneus…', 'On lave les vitres…', 'On sort les véhicules…'];
  var chargeurIndex = Math.floor(Math.random() * CHARGEUR_PHRASES.length);
  AMX.chargeur = function (libelle, opts) {
    opts = opts || {};
    var auto = '<svg viewBox="0 0 64 34" aria-hidden="true"><path d="M7 23 L11 15 Q14 9 21 9 L37 9 Q45 9 51 15 L57 17 Q61 18 61 22 L61 25 L7 25 Z" fill="currentColor"/>' +
      '<path d="M22 11 L36 11 Q42 11 46 15 L24 15 Z" fill="#fff" opacity=".9"/><path d="M13 16 L20 16 L20 12 Q15 12 13 16 Z" fill="#fff" opacity=".9"/>' +
      '<circle cx="19" cy="26" r="4.5" fill="#fff"/><circle cx="19" cy="26" r="2.2" fill="currentColor"/><circle cx="48" cy="26" r="4.5" fill="#fff"/><circle cx="48" cy="26" r="2.2" fill="currentColor"/></svg>';
    var phrase = h('div.amx-chargeur-phrase', { text: CHARGEUR_PHRASES[chargeurIndex % CHARGEUR_PHRASES.length] });
    var el = h('div.amx-chargeur' + (opts.compact ? '.compact' : ''), { role: 'status', 'aria-live': 'polite' }, [
      h('div.amx-chargeur-roue', [h('div.amx-chargeur-anneau'), h('div.amx-chargeur-auto', { html: auto }), h('div.amx-chargeur-route')]),
      h('div.amx-chargeur-marque', [h('span', 'Groupe'), h('b', 'Automax')]),
      libelle ? h('div.amx-chargeur-libelle', { text: libelle }) : null,
      phrase
    ]);
    var horloge = setInterval(function () {
      if (!el.isConnected) { clearInterval(horloge); return; }
      chargeurIndex = (chargeurIndex + 1) % CHARGEUR_PHRASES.length;
      phrase.classList.remove('monte'); void phrase.offsetWidth;   // relance l'animation
      phrase.textContent = CHARGEUR_PHRASES[chargeurIndex]; phrase.classList.add('monte');
    }, 2000);
    return el;
  };

  var ICONES = AMX.icones = {
    accueil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11.5L12 4l9 7.5"/><path d="M5.5 10v9.5h5v-5.5h3v5.5h5V10"/></svg>',
    marketing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5v3a1 1 0 0 0 1 1h2l5 4V5.5l-5 4H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>',   /* 12 nov. : tuile Marketing (porte-voix) */
    suggestions: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2V17h5v-1.2c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z"/></svg>',
    inventaire: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l1.5-5A2 2 0 0 1 6.4 4.5h11.2a2 2 0 0 1 1.9 1.5L21 11"/><rect x="3" y="11" width="18" height="7" rx="1.5"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="16.5" cy="18" r="1.8"/></svg>',
    neufs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12l1.5-5A2 2 0 0 1 6.4 5.5h7.1"/><rect x="3" y="12" width="18" height="6.5" rx="1.5"/><circle cx="7.5" cy="18.5" r="1.8"/><circle cx="16.5" cy="18.5" r="1.8"/><path d="M18 2.5l1 2.2 2.4.3-1.8 1.6.5 2.4L18 7.8l-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z"/></svg>',
    offres: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 13.5l-7 7-10-10V3.5h7l10 10z"/><circle cx="8" cy="8" r="1.5"/></svg>',
    /* 21 oct. : tuiles Vente (poignée de main) et Relance (téléphone qui rappelle). */
    vente: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l3-3h4l2 2h3l2-2h4"/><path d="M3 10l5 6a2 2 0 0 0 3 0l1-1 1 1a2 2 0 0 0 3 0l5-6"/><path d="M8 7l4 4"/></svg>',
    relance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h3.5l1.5 4-2 1.5a10 10 0 0 0 6.5 6.5L16 14l4 1.5V19a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/><path d="M15 3a6 6 0 0 1 6 6"/><path d="M15 6.5a2.5 2.5 0 0 1 2.5 2.5"/></svg>',
    achat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/></svg>',
    service: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5a4.5 4.5 0 0 0-5.6 5.6L4 15v5h5l4.9-4.9a4.5 4.5 0 0 0 5.6-5.6l-2.6 2.6-2.6-.9-.9-2.6z"/></svg>',
    outils: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2.1 2.1 0 0 1-3-3l9.4-9.4z"/><path d="M15 5l4 4"/></svg>',
    resultat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 15l4-5 3 3 5-7"/></svg>',
    admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
    recherche: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    fermer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    texto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    points: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>',
    voiture: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12l2-5h14l2 5"/><rect x="2.5" y="12" width="19" height="6" rx="1.5"/><circle cx="7" cy="18.5" r="1.5"/><circle cx="17" cy="18.5" r="1.5"/></svg>',
    lien: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    copier: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    courriel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
    rafraichir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    telecharger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>',
    alerte: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    filtre: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16l-6 8v6l-4-2v-4z"/></svg>',
    externe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
    corbeille: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>',
    cadenas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    imprimer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>',
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M7 12h10"/></svg>'
  };
  AMX.svg = function (nom, cls) { var s = document.createElement('span'); s.className = 'ico' + (cls ? ' ' + cls : ''); s.innerHTML = ICONES[nom] || ''; return s.firstChild; };

  // Une date seule (« 2026-10-20 ») est lue comme une date locale : new Date('2026-10-20') la prend à minuit UTC,
  // ce qui donnait la veille à Montréal (11 oct.).
  AMX.dateDe = function (iso) {
    if (iso instanceof Date) return iso;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : new Date(iso);
  };
  AMX.fmtDate = function (iso, avecHeure) {
    if (!iso) return '—';
    var d = AMX.dateDe(iso);
    if (isNaN(d.getTime())) return String(iso);
    var date = d.toLocaleDateString('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
    if (!avecHeure) return date;
    return date + ' ' + d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
  };
  AMX.fmtDateCourte = function (iso) {
    if (!iso) return '—';
    var d = AMX.dateDe(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('fr-CA', { month: 'short', day: 'numeric' }).replace('.', '');
  };
  AMX.joursDepuis = function (iso) {
    if (!iso) return null;
    var d = new Date(iso); if (isNaN(d.getTime())) return null;
    return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
  };
  AMX.montant = function (v) {
    if (v === null || v === undefined) return NaN;
    var s = String(v).replace(/\s| |\$/g, '').replace(',', '.');
    var n = parseFloat(s);
    return isNaN(n) ? NaN : n;
  };
  AMX.fmtArgent = function (v, decimales) {
    var n = typeof v === 'number' ? v : AMX.montant(v);
    if (isNaN(n)) return '—';
    var d = decimales === undefined ? 0 : decimales;
    return n.toLocaleString('fr-CA', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/ /g, ' ') + ' $';
  };
  // Un kilométrage valide (> 0, chiffres seulement) ou null — même règle que Stock.gs.
  AMX.kmValide = function (x) { if (x === null || x === undefined) return null; var n = Number(String(x).replace(/[^\d.]/g, '')); return isNaN(n) || n <= 0 ? null : Math.round(n); };
  AMX.fmtNombre = function (n) { return isNaN(n) ? '—' : Number(n).toLocaleString('fr-CA').replace(/ /g, ' '); };
  AMX.initiales = function (nom) {
    var p = String(nom || '').trim().split(/[\s.@_-]+/).filter(Boolean);
    return ((p[0] || '')[0] || '?').toUpperCase() + ((p[1] || '')[0] || '').toUpperCase();
  };
  AMX.copier = function (texte, message) {
    var fini = function () { AMX.toast(message || 'Copié', 'ok'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texte).then(fini, function () { AMX.toast('Copie impossible', 'erreur'); });
    else { var t = document.createElement('textarea'); t.value = texte; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); fini(); } catch (e) {} document.body.removeChild(t); }
  };
  AMX.debounce = function (fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; };
  AMX.telechargerBase64 = function (base64, nom, mime) {
    var oct = atob(base64), tab = new Uint8Array(oct.length);
    for (var i = 0; i < oct.length; i++) tab[i] = oct.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([tab], { type: mime || 'application/pdf' }));
    var a = document.createElement('a'); a.href = url; a.download = nom || 'fichier'; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
  };
  AMX.idDrive = function (u) {
    var m = String(u || '').match(/\/d\/([A-Za-z0-9_-]{15,})/) || String(u || '').match(/[?&]id=([A-Za-z0-9_-]{15,})/);
    return m ? m[1] : '';
  };
  AMX.vignetteDrive = function (u, largeur) {
    var id = AMX.idDrive(u);
    return id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w' + (largeur || 400) : String(u || '');
  };
  /* 16 nov. (Maxime : « le window sticker doit être automatique pour tous les produits GM et Chrysler / RAM ») : l'étiquette
     d'origine du constructeur, par NIV, sans compte — GM (cws.gm.com) et Stellantis (chrysler.com) vérifiées le 16 nov. sur un
     NIV canadien ; Ford comme avant. Le préfixe du NIV (constructeur) passe avant la marque écrite (texte = modèle, marque…).
     AMX.sticker(vin, texte) → { url, source } ou null ; AMX.stickerUrl(vin, texte) → l'adresse ou ''. */
  var STICKER_PREFIXES = [
    { source: 'GM', p: ['1G', '2G', '3G', '2CN', '2CK', 'KL', '5GA', 'LRB', 'W04'] },   // 2CN / 2CK = CAMI (Ingersoll) : avant les 2C de Stellantis
    { source: 'Stellantis', p: ['1C', '2C', '3C', '1J', '1D', '2D', '3D', '1A4', '1A8', '2A4', '2A8', 'ZAC', 'ZFA', 'ZFB', 'ZAR', 'ZAS'] },
    { source: 'Ford', p: ['1FA', '1FB', '1FC', '1FD', '1FM', '1FT', '2FM', '2FT', '3FA', '3FM', '3FT', '5LM', '1LN', 'NM0'] }
  ];
  var STICKER_MARQUES = {
    GM: ['CHEVROLET', 'CHEVY', 'GMC', 'BUICK', 'CADILLAC', 'PONTIAC', 'HUMMER', 'SATURN', 'OLDSMOBILE'],
    Stellantis: ['CHRYSLER', 'DODGE', 'JEEP', 'RAM', 'FIAT', 'ALFA', 'PLYMOUTH'],
    Ford: ['FORD', 'LINCOLN']
  };
  var STICKER_URL = {
    GM: 'https://cws.gm.com/vs-cws/vehshop/v2/vehicle/windowsticker?vin=',
    Stellantis: 'https://www.chrysler.com/hostd/windowsticker/getWindowStickerPdf.do?vin=',
    Ford: 'https://www.windowsticker.ford.com/vin/'
  };
  AMX.sticker = function (vin, texte) {
    vin = String(vin || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return null;
    var source = '';
    STICKER_PREFIXES.some(function (g) { if (g.p.some(function (p) { return vin.indexOf(p) === 0; })) { source = g.source; return true; } return false; });
    if (!source) {
      var mots = ' ' + String(texte || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, ' ') + ' ';
      Object.keys(STICKER_MARQUES).some(function (s) { if (STICKER_MARQUES[s].some(function (m) { return mots.indexOf(' ' + m + ' ') >= 0; })) { source = s; return true; } return false; });
    }
    return source ? { url: STICKER_URL[source] + encodeURIComponent(vin), source: source } : null;
  };
  AMX.stickerUrl = function (vin, texte) { var s = AMX.sticker(vin, texte); return s ? s.url : ''; };

  /* ------------------------------ Toasts ------------------------------- */
  /* annuler (2 nov., facultatif) = { texte: 'Annuler', action: function () {} } : un bouton dans le toast, qui le ferme et
     appelle action (par ex. remettre ce qu'on vient de retirer). */
  /* 10 déc. (Maxime : « quand je synchronise quelque chose dans le site, ça doit continuer même si je change de page ») :
     AMX.taches — une synchronisation enregistrée ici continue quand on change de page ; une petite bande en bas à gauche
     dit où elle en est (« 12 / 91 ») avec « Arrêter ».
     25 déc. (Maxime : « dans toutes les pages la synchro arrête jamais quand elle commence, et ne resynchronise pas la même
     chose ») : une tâche lancée avec o.reprise = { genre, … } et o.reste = [ce qui reste] est gardée sur l'appareil ; si l'onglet
     est fermé ou rechargé, elle repart toute seule où elle était (AMX.taches.genres[genre]). Une seule à la fois par clé, même
     avec plusieurs onglets (navigator.locks). AMX.taches.suivre(cle, o, fn) : pour un envoi qu'on ne peut pas reprendre (fichier).
       var t = AMX.taches.lancer('cle', { titre, total, page: '#/…' })  ->  null si une tâche de cette clé tourne déjà
       t.faits++ ; AMX.taches.maj(t)  ·  if (t.arret) …  ·  AMX.taches.finir(t, 'message', 'ok')
     Événement « amx:tache » { cle, fini } à chaque changement. */
  (function () {
    var T = {}, el = null;
    var CLE_SUITE = 'amx_taches_suite', ONGLET = Math.random().toString(36).slice(2), VIVANT_MS = 150000, VIE_MS = 24 * 3600000, VERROUS = {}, GENRES = {}, tGarder = null;
    var avecVerrous = !!(window.navigator && navigator.locks && navigator.locks.request);
    function lireSuite() { try { return JSON.parse(localStorage.getItem(CLE_SUITE) || '{}') || {}; } catch (e) { return {}; } }
    function ecrireSuite(s) { try { if (Object.keys(s).length) localStorage.setItem(CLE_SUITE, JSON.stringify(s)); else localStorage.removeItem(CLE_SUITE); } catch (e) {} }
    function garder(libre) {   /* l'état des tâches de cet onglet, pour les reprendre */
      clearTimeout(tGarder); tGarder = null;
      var l = Object.keys(T).filter(function (k) { return T[k].reprise && !T[k].fini && !T[k].arret; }); if (!l.length) return;
      var s = lireSuite();
      l.forEach(function (k) { var t = T[k]; s[k] = { cle: k, qui: t.qui, titre: t.titre, page: t.page, total: t.total, faits: t.faits, avec: t.avec || 0, reprise: t.reprise, reste: t.reste || null, debut: t.debut, le: Date.now(), onglet: ONGLET, libre: !!libre }; });
      ecrireSuite(s);
    }
    function oublierSuite(cle) { var s = lireSuite(); if (s[cle]) { delete s[cle]; ecrireSuite(s); } }
    function verrouiller(cle, suite) {   /* suite(true) si cet onglet tient la clé ; le navigateur la rend tout seul si l'onglet meurt */
      if (!avecVerrous) { suite(true); return; }
      navigator.locks.request('amx-tache-' + cle, { ifAvailable: true }, function (v) {
        if (!v) { suite(false); return null; }
        return new Promise(function (rendre) { VERROUS[cle] = rendre; suite(true); });
      }).catch(function () {});
    }
    function rendreVerrou(cle) { if (VERROUS[cle]) { VERROUS[cle](); delete VERROUS[cle]; } }
    function reprendre() {
      var qui = AMX.session && AMX.session.courriel; if (!qui || !lire(CLE.jeton)) return;
      var s = lireSuite();
      Object.keys(s).forEach(function (k) {
        var e = s[k];
        if (!e || !e.reprise || Date.now() - e.debut > VIE_MS || (Array.isArray(e.reste) && !e.reste.length)) { if (!T[k]) oublierSuite(k); return; }
        if (e.qui !== qui || T[k] || VERROUS[k] || !GENRES[e.reprise.genre]) return;
        if (!avecVerrous && !e.libre && Date.now() - e.le < VIVANT_MS) return;
        verrouiller(k, function (ok) {
          if (!ok) return;
          var f = lireSuite()[k]; if (!f || T[k]) { if (!T[k]) rendreVerrou(k); return; }   /* finie entre-temps dans un autre onglet */
          var t = null; try { t = GENRES[f.reprise.genre](f); } catch (x) {}
          if (!t) rendreVerrou(k);
        });
      });
    }
    window.addEventListener('pagehide', function () { garder(true); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) garder(); });
    setInterval(function () { if (Object.keys(T).length) garder(); reprendre(); }, 45000);
    function bande() {
      if (!el) {
        el = document.createElement('div'); el.id = 'amx-taches';
        el.setAttribute('style', 'position:fixed;left:14px;bottom:14px;z-index:9000;display:flex;flex-direction:column;gap:6px;max-width:min(440px,calc(100vw - 28px));');
        document.body.appendChild(el);
      }
      return el;
    }
    function dessiner() {
      var b = bande(); b.innerHTML = '';
      b.style.bottom = window.innerWidth <= 860 ? '78px' : '14px';
      Object.keys(T).forEach(function (k) {
        var t = T[k]; if (t.fini) return;
        var pct = t.total ? Math.min(100, Math.round(t.faits / t.total * 100)) : null;
        var l = document.createElement('div');
        l.setAttribute('style', 'background:#141A1F;color:#fff;border-radius:10px;padding:9px 12px;box-shadow:0 6px 20px rgba(0,0,0,.22);font:13px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;display:flex;gap:10px;align-items:center;');
        var txt = document.createElement('div'); txt.style.flex = '1';
        var titre = document.createElement(t.page ? 'a' : 'b'); titre.textContent = t.titre; titre.setAttribute('style', 'color:#fff;font-weight:600;text-decoration:none;');
        if (t.page) { titre.href = t.page; titre.title = 'Retourner à la page'; }
        var sous = document.createElement('div'); sous.setAttribute('style', 'opacity:.8;font-size:12px;');
        sous.textContent = t.arret ? 'Arrêt après ce qui est en cours…' : ((t.total ? AMX.fmtNombre(t.faits) + ' / ' + AMX.fmtNombre(t.total) : AMX.fmtNombre(t.faits) + ' fait' + (t.faits > 1 ? 's' : '')) + (t.detail ? ' · ' + t.detail : '') + (t.reprise ? ' — continue partout, reprend si vous fermez' : ' — continue si vous changez de page'));
        var barre = document.createElement('div'); barre.setAttribute('style', 'height:3px;background:rgba(255,255,255,.18);border-radius:2px;margin-top:5px;overflow:hidden;');
        var plein = document.createElement('i'); plein.setAttribute('style', 'display:block;height:100%;background:#2FB06B;width:' + (pct === null ? 30 : pct) + '%;'); barre.appendChild(plein);
        txt.appendChild(titre); txt.appendChild(sous); txt.appendChild(barre);
        var stop = document.createElement('button'); stop.type = 'button'; stop.textContent = 'Arrêter'; stop.disabled = !!t.arret;
        stop.setAttribute('style', 'background:rgba(255,255,255,.16);border:0;color:#fff;border-radius:6px;padding:5px 10px;cursor:pointer;font:inherit;');
        stop.onclick = function () { AMX.taches.arreter(k); };
        l.appendChild(txt); l.appendChild(stop); b.appendChild(l);
      });
    }
    function annoncer(cle, fini) { try { document.dispatchEvent(new CustomEvent('amx:tache', { detail: { cle: cle, fini: !!fini } })); } catch (e) {} }
    var minuterie = null;
    AMX.taches = {
      lancer: function (cle, o) {
        if (T[cle] && !T[cle].fini) return null;
        o = o || {};
        if (o.reprise && !VERROUS[cle]) {
          var e = lireSuite()[cle];
          if (e && e.onglet !== ONGLET && !e.libre && e.qui === AMX.session.courriel && Date.now() - e.le < VIVANT_MS) { AMX.toast((o.titre || 'Cette synchronisation') + ' : déjà en cours dans un autre onglet.', 'attention', 6000); return null; }
          verrouiller(cle, function (ok) { var x = T[cle]; if (!ok && x) { x.arret = true; AMX.toast(x.titre + ' : déjà en cours dans un autre onglet.', 'attention', 6000); } });
        }
        var t = T[cle] = { cle: cle, titre: o.titre || 'Synchronisation', total: o.total || 0, faits: o.faits || 0, avec: o.avec || 0, detail: '', page: o.page || '', arret: false, fini: false, debut: o.debut || Date.now(), reprise: o.reprise || null, reste: o.reste || null, qui: AMX.session.courriel };
        if (t.reprise) garder();
        dessiner(); annoncer(cle); return t;
      },
      maj: function (t) { if (!t || t.fini) return; clearTimeout(minuterie); minuterie = setTimeout(dessiner, 120); if (t.reprise && !tGarder) tGarder = setTimeout(garder, 1200); annoncer(t.cle); },
      /* une chose de faite : elle sort de ce qui reste (et ne sera pas refaite à la reprise) */
      fait: function (t, x) { t.faits++; if (t.reste) { var i = t.reste.indexOf(x); if (i >= 0) t.reste.splice(i, 1); } AMX.taches.maj(t); },
      finir: function (t, msg, type) {
        if (!t || t.fini) return; t.fini = true; delete T[t.cle]; if (t.reprise) { oublierSuite(t.cle); rendreVerrou(t.cle); } dessiner(); annoncer(t.cle, true);
        if (msg) AMX.toast(msg, type || 'ok', 9000);
      },
      arreter: function (cle) { var t = T[cle]; if (!t || t.fini) return; t.arret = true; if (t.reprise) oublierSuite(cle); if (t.surArret) try { t.surArret(); } catch (e) {} dessiner(); annoncer(cle); },
      get: function (cle) { var t = T[cle]; return t && !t.fini ? t : null; },
      enCours: function () { return Object.keys(T).filter(function (k) { return !T[k].fini; }).length; },
      genres: GENRES, reprendre: reprendre,
      /* Un envoi en plusieurs morceaux, protégé : fn(t) → promesse. Jamais deux fois en même temps ; null s'il tourne déjà. */
      suivre: function (cle, o, fn) {
        var t = AMX.taches.lancer(cle, o);
        if (!t) { AMX.toast((o.titre || 'Cet envoi') + ' : déjà en cours, il n\'est pas relancé.', 'attention', 6000); return null; }
        var p; try { p = Promise.resolve(fn(t)); } catch (e) { p = Promise.reject(e); }
        return p.then(function (r) { AMX.taches.finir(t); return r; }, function (e) { AMX.taches.finir(t); throw e; });
      },
      toutArreter: function () { Object.keys(T).forEach(function (k) { AMX.taches.arreter(k); }); }
    };
    /* ce qui se reprend tout seul ne demande rien ; un envoi de fichier, oui */
    window.addEventListener('beforeunload', function (e) { if (Object.keys(T).some(function (k) { return !T[k].fini && !T[k].reprise; })) { e.preventDefault(); e.returnValue = ''; return ''; } });
  })();

  AMX.toast = function (texte, type, duree, annuler) {
    var zone = document.getElementById('toasts');
    if (!zone) { zone = h('div#toasts'); document.body.appendChild(zone); }
    var t = h('div.toast' + (type ? '.' + type : ''), [h('span', { text: texte })]);
    if (annuler && typeof annuler.action === 'function') {
      cssGlisser();
      t.appendChild(h('button.toast-action', { type: 'button', text: annuler.texte || 'Annuler', onclick: function () { t.remove(); annuler.action(); } }));
    }
    zone.appendChild(t);
    setTimeout(function () { t.style.opacity = '0'; t.style.transition = 'opacity .25s'; setTimeout(function () { t.remove(); }, 260); }, duree || (type === 'erreur' ? 6000 : 3200));
    return t;
  };

  /* ------------------------------ Modales ------------------------------ */
  // AMX.modale({ titre, corps (Node|string), boutons: [{texte, classe, action(fermer), primaire}], large })
  /* 10 nov. (Maxime : « le détail devrait prendre l'étendue de l'écran, fais cette transition partout ») : quand une page ouvre
     son panneau de détail (.agencement.avec-panneau, app.css), la page monte au début du détail ; au retour à la liste, elle
     revient où elle était. Échap ferme le détail (sauf dans un champ ou une fenêtre). */
  (function detailPleinEcran() {
    var positions = typeof WeakMap === 'function' ? new WeakMap() : null;
    var hautFixe = function () { var cs = getComputedStyle(document.documentElement); return (parseFloat(cs.getPropertyValue('--barre-h')) || 0) + (parseFloat(cs.getPropertyValue('--sous-h')) || 0) + 10; };
    var surClasse = function (el, avant) {
      var ouvert = el.classList.contains('avec-panneau'), etait = /(^|\s)avec-panneau(\s|$)/.test(avant || '');
      if (ouvert === etait || !positions) return;
      if (ouvert) {
        positions.set(el, window.scrollY);
        var haut = el.getBoundingClientRect().top + window.scrollY - hautFixe();
        window.scrollTo(0, Math.max(0, haut));
      } else {
        var y = positions.get(el); positions.delete(el);
        if (y === undefined) return;
        requestAnimationFrame(function () {
          window.scrollTo(0, y);
          var actif = el.querySelector('.ligne.actif, tr.actif, [data-vin].actif');
          if (actif && actif.getBoundingClientRect) { var b = actif.getBoundingClientRect(); if (b.top < hautFixe() || b.bottom > window.innerHeight) actif.scrollIntoView({ block: 'center' }); }
        });
      }
    };
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function (muts) {
        muts.forEach(function (m) { if (m.target && m.target.classList && m.target.classList.contains('agencement')) surClasse(m.target, m.oldValue); });
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.voile')) return;
      var t = e.target, tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
      var b = document.querySelector('.agencement.avec-panneau > .panneau .panneau-entete > button.fermer');
      if (b) { e.preventDefault(); b.click(); }
    });
  })();

  AMX.modale = function (o) {
    /* v130 (rapport « Refonte ergonomique », gain rapide 8) : la fenêtre est annoncée comme dialogue, le clavier reste
       dedans (Tab tourne entre ses boutons), le focus revient où il était à la fermeture, et une saisie modifiée n'est
       plus perdue par Échap ou un clic à côté : on demande d'abord (o.proteger === false pour s'en passer). Seule la
       fenêtre du dessus répond à Échap (une confirmation ouverte par-dessus une fiche ne ferme plus les deux). */
    var avant = document.activeElement;
    var idTitre = 'modale-titre-' + (++AMX.modale.n);
    var voile = h('div.voile' + (o.classe ? '.' + o.classe : ''));
    var corps = h('div.modale-corps');
    if (typeof o.corps === 'string') corps.innerHTML = o.corps; else if (o.corps) corps.appendChild(o.corps);
    var pied = h('div.modale-pied');
    var ferme = false, modifie = false, avis = null;
    var fermer = function () {
      if (ferme) return; ferme = true;
      voile.remove(); document.removeEventListener('keydown', surTouche, true);
      AMX.modale.pile = AMX.modale.pile.filter(function (x) { return x !== modale; });
      if (avant && avant.isConnected && typeof avant.focus === 'function') { try { avant.focus({ preventScroll: true }); } catch (e) {} }
      if (o.onFermer) o.onFermer();
    };
    // 14 oct. : `boutons(liste)` sur l'objet renvoyé remplace les boutons (modale remplie après un chargement).
    var poserBoutons = function (liste) {
      AMX.vider(pied);
      (liste || [{ texte: 'Fermer' }]).forEach(function (b) {
        var btn = h('button.btn' + (b.classe ? '.' + b.classe.split(' ').join('.') : ''), { text: b.texte, type: 'button' });
        btn.addEventListener('click', function () {
          if (!b.action) { fermer(); return; }
          var r = b.action(fermer, btn);
          if (r && typeof r.then === 'function') { btn.classList.add('occupe'); r.then(function (res) { btn.classList.remove('occupe'); if (res !== false) fermer(); }, function () { btn.classList.remove('occupe'); }); }
          else if (r !== false) fermer();
        });
        pied.appendChild(btn);
      });
    };
    poserBoutons(o.boutons);
    var modale = h('div.modale' + (o.large ? '.large' : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': idTitre, tabindex: '-1' }, [
      h('div.modale-entete', [h('h2', { id: idTitre, text: o.titre || '' }), h('button.fermer', { type: 'button', 'aria-label': 'Fermer', html: ICONES.fermer, onclick: fermer })]),
      corps,
      o.sansPied ? null : pied
    ]);
    voile.appendChild(modale);
    // Une saisie dans la fenêtre la rend « modifiée ».
    var marquer = function (e) { if (avis && avis.contains(e.target)) return; if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) modifie = true; else if (e.target && e.target.isContentEditable) modifie = true; };
    modale.addEventListener('input', marquer); modale.addEventListener('change', marquer);
    var demanderFermeture = function () {
      if (o.bloquante) return;
      if (!modifie || o.proteger === false) { fermer(); return; }
      if (avis) { avis.querySelector('button').focus(); return; }
      avis = h('div.modale-avis', { role: 'alert' }, [
        h('span', { text: 'Vos changements ne sont pas enregistrés.' }),
        h('button.btn.petit', { type: 'button', text: 'Continuer la saisie', onclick: function () { avis.remove(); avis = null; var c = corps.querySelector('input, select, textarea'); if (c) c.focus(); } }),
        h('button.btn.petit.danger', { type: 'button', text: 'Fermer sans enregistrer', onclick: fermer })
      ]);
      modale.insertBefore(avis, corps);
      avis.querySelector('button').focus();
    };
    voile.addEventListener('mousedown', function (e) { if (e.target === voile) { e.preventDefault(); demanderFermeture(); } });
    var focusables = function () {
      return Array.prototype.slice.call(modale.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
    };
    function surTouche(e) {
      var pile = AMX.modale.pile;
      if (pile[pile.length - 1] !== modale) return;   // une autre fenêtre est par-dessus
      if (e.key === 'Escape') { e.stopPropagation(); demanderFermeture(); return; }
      if (e.key === 'Tab') {
        var l = focusables(); if (!l.length) { e.preventDefault(); modale.focus(); return; }
        var i = l.indexOf(document.activeElement);
        if (e.shiftKey && (i <= 0)) { e.preventDefault(); l[l.length - 1].focus(); }
        else if (!e.shiftKey && (i < 0 || i === l.length - 1)) { e.preventDefault(); l[0].focus(); }
      }
    }
    document.addEventListener('keydown', surTouche, true);
    AMX.modale.pile.push(modale);
    document.body.appendChild(voile);
    var premier = corps.querySelector('input, select, textarea, button');
    if (premier && !o.sansFocus) { try { premier.focus(); } catch (e) {} }
    else { try { modale.focus({ preventScroll: true }); } catch (e) {} }
    return { fermer: fermer, el: modale, corps: corps, boutons: poserBoutons, modifie: function (v) { if (v !== undefined) modifie = !!v; return modifie; } };
  };
  AMX.modale.n = 0;
  AMX.modale.pile = [];
  /* 8 nov. (Maxime : « une ligne d'avancement comme le suivi service, pour savoir où le processus est ») : la ligne d'un
     processus (embauche, départ), même dessin que le parcours du Suivi service (.svc-parcours, app.css).
     pas = [{ court, titre, etat: fait | encours | attente | refuse | saute | afaire, courante }]. */
  AMX.ligneAvancement = function (pas, opts) {
    opts = opts || {};
    var el = h('div.svc-parcours.amx-avancement' + (opts.compact ? '.compact' : ''), { role: 'img', 'aria-label': opts.libelle || pas.map(function (p) { return p.titre || p.court; }).join(' ; ') });
    pas.forEach(function (p) {
      var cls = (p.etat || 'afaire') + (p.courante ? ' courante' : '');
      el.appendChild(h('div.svc-pas.' + cls.split(' ').join('.'), { title: p.titre || p.court }, [h('span.pt'), opts.compact ? null : h('span.lb', { text: p.court })]));
    });
    return el;
  };
  /* 8 nov. (Maxime : « revois le layout des documents dans RH pour que l'on soit partout sous un modèle de pastilles ») —
     une seule présentation pour les documents : de grosses tuiles par sujet (AMX.tuilesSujets / AMX.groupeSujets), un
     lien de retour (AMX.retourSujets), puis une grosse ligne par document (AMX.ligneDocument). Servent aux Documents de
     référence, à Santé et sécurité et à la Bibliothèque des ressources humaines. Styles injectés une fois (#css-amx-sujets). */
  var CSS_SUJETS = [
    '.hub-tuile.rouge { --acc: var(--rouge); --acc-bg: var(--rouge-bg); } .hub-tuile.gris { --acc: var(--encre-2); --acc-bg: var(--gris-bg); }',
    'button.hub-tuile { font: inherit; text-align: left; width: 100%; cursor: pointer; }',
    '.hub-tuiles.petites { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }',
    '.hub-tuiles.petites .hub-tuile { min-height: 132px; padding: 16px 16px 14px; gap: 8px; border-radius: 14px; }',
    '.hub-tuiles.petites .hub-tuile .ic { width: 42px; height: 42px; border-radius: 12px; } .hub-tuiles.petites .hub-tuile .ic svg { width: 22px; height: 22px; }',
    '.hub-tuiles.petites .hub-tuile h2 { font-size: 17px; } .hub-tuiles.petites .hub-tuile p { font-size: 13px; }',
    '.amx-groupe { margin: 6px 0 20px; } .amx-groupe > h2 { font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: .03em; color: var(--encre-2); margin: 0 0 8px; }',
    '.amx-retour { display: inline-flex; gap: 6px; align-items: center; font-weight: 700; color: var(--vert-fonce); text-decoration: none; margin: 0 0 10px; font-size: 14px; background: none; border: 0; padding: 4px 0; cursor: pointer; font-family: inherit; }',
    '.amx-retour svg { transform: rotate(180deg); width: 16px; height: 16px; }',
    '.amx-sujet-tete { display: flex; gap: 12px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; margin: 0 0 12px; }',
    '.amx-sujet-tete h2 { margin: 0 0 2px; font-size: 21px; } .amx-sujet-tete p { margin: 0; color: var(--encre-3); font-size: 14px; }',
    '.amx-docs { display: flex; flex-direction: column; gap: 8px; }',
    '.amx-doc { display: flex; gap: 10px; align-items: center; border: 1px solid var(--ligne); background: var(--carte); border-radius: 12px; padding: 6px 10px 6px 6px; min-height: 58px; }',
    '.amx-doc.retire { opacity: .6; } .amx-doc:hover { border-color: var(--encre-4); }',
    '.amx-doc-ouvrir { flex: 1 1 auto; min-width: 0; display: flex; gap: 12px; align-items: center; text-align: left; background: none; border: 0; padding: 8px 10px; cursor: pointer; font: inherit; color: var(--encre); border-radius: 9px; }',
    '.amx-doc-ouvrir:hover { background: var(--carte-2); } .amx-doc-ouvrir:focus-visible { outline: 3px solid var(--vert); outline-offset: 1px; }',
    '.amx-doc-ouvrir .t { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; } .amx-doc-ouvrir b { font-size: 15px; } .amx-doc-ouvrir .q { font-size: 13px; color: var(--encre-3); }',
    '.amx-doc .genre { flex: none; font-size: 12px; font-weight: 700; border-radius: 999px; padding: 3px 10px; background: var(--bleu-bg); color: var(--bleu); white-space: nowrap; }',
    '.amx-doc .genre.pdf { background: var(--gris-bg); color: var(--encre-2); } .amx-doc .genre.lettre { background: var(--violet-bg); color: var(--violet); } .amx-doc .genre.formulaire { background: var(--vert-clair); color: var(--vert-fonce); }',
    '.amx-doc .actions { display: flex; gap: 6px; flex: none; } .amx-vide-sujet { padding: 22px; text-align: center; color: var(--encre-3); border: 1px dashed var(--ligne); border-radius: 12px; }',
    '@media (max-width: 640px) { .amx-doc { flex-wrap: wrap; } .amx-doc .actions { width: 100%; justify-content: flex-end; } }'
  ].join('\n');
  function cssSujets() { if (!document.getElementById('css-amx-sujets')) { var st = document.createElement('style'); st.id = 'css-amx-sujets'; st.textContent = CSS_SUJETS; document.head.appendChild(st); } }
  /* L'adresse de la page affichée avec d'autres paramètres (une page montée sous deux tuiles garde la sienne). */
  AMX.lienIci = function (params) {
    var base = location.hash.replace(/^#\/?/, '').split('?')[0];
    var q = Object.keys(params || {}).filter(function (k) { return params[k] !== '' && params[k] !== null && params[k] !== undefined; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    return '#/' + base + (q ? '?' + q : '');
  };
  /* items : [{ titre, desc, n, couleur, icone, href | onclick, ouvrir }] ; opts.petites : tuiles plus basses (fenêtre). */
  AMX.tuilesSujets = function (items, opts) {
    cssSujets(); opts = opts || {};
    var cls = 'div.hub-tuiles' + (opts.petites ? '.petites' : (items.length === 4 ? '.quatre' : '') + (items.length <= 2 ? '.deux' : ''));
    return h(cls, items.map(function (x) {
      var corps = [
        h('div.haut', [h('span.ic', { html: ICONES[x.icone] || ICONES.achat }), h('h2', { text: x.titre }),
          (x.n !== '' && x.n !== null && x.n !== undefined) ? h('span.n', { text: String(x.n) }) : null]),
        x.desc ? h('p', { text: x.desc }) : null,
        h('span.ouvrir', [h('span', { text: x.ouvrir || 'Ouvrir' }), h('span', { html: ICONES.chevron })])
      ];
      return x.href ? h('a.hub-tuile.' + (x.couleur || 'gris'), { href: x.href }, corps)
        : h('button.hub-tuile.' + (x.couleur || 'gris'), { type: 'button', onclick: x.onclick }, corps);
    }));
  };
  AMX.groupeSujets = function (titre, items, opts) {
    if (!items || !items.length) return null;
    cssSujets();
    return h('section.amx-groupe', [titre ? h('h2', { text: titre }) : null, AMX.tuilesSujets(items, opts)]);
  };
  AMX.retourSujets = function (texte, cible) {
    cssSujets();
    var corps = [h('span', { html: ICONES.chevron }), h('span', { text: texte })];
    return typeof cible === 'function' ? h('button.amx-retour', { type: 'button', onclick: cible }, corps) : h('a.amx-retour', { href: cible }, corps);
  };
  /* L'en-tête d'un sujet ouvert : titre, phrase, et un bouton à droite (facultatif). */
  AMX.teteSujet = function (titre, desc, bouton) { cssSujets(); return h('div.amx-sujet-tete', [h('div', [h('h2', { text: titre }), desc ? h('p', { text: desc }) : null]), bouton || null]); };
  /* o : { titre, sous, genre, genreCls, onclick, actions: [éléments], retire } */
  AMX.ligneDocument = function (o) {
    cssSujets();
    return h('div.amx-doc' + (o.retire ? '.retire' : ''), [
      h('button.amx-doc-ouvrir', { type: 'button', onclick: o.onclick, title: o.titre }, [
        h('span.t', [h('b', { text: o.titre }), o.sous ? h('span.q', { text: o.sous }) : null]),
        o.genre ? h('span.genre' + (o.genreCls ? '.' + o.genreCls : ''), { text: o.genre }) : null
      ]),
      o.actions && o.actions.filter(Boolean).length ? h('div.actions', o.actions.filter(Boolean)) : null
    ]);
  };
  AMX.listeDocuments = function (lignes, vide) { cssSujets(); return lignes.length ? h('div.amx-docs', lignes) : h('div.amx-vide-sujet', { text: vide || 'Aucun document.' }); };

  AMX.confirmer = function (titre, message, opts) {
    opts = opts || {};
    return new Promise(function (res) {
      var corps = h('div', [typeof message === 'string' ? h('p', { style: { margin: 0, color: 'var(--encre-2)', lineHeight: '1.5' }, text: message }) : message]);
      AMX.modale({
        titre: titre, corps: corps,
        boutons: [
          { texte: opts.annuler || 'Annuler', action: function (f) { res(false); f(); return false; } },
          { texte: opts.ok || 'Confirmer', classe: opts.danger ? 'danger' : 'primaire', action: function (f) { res(true); f(); return false; } }
        ],
        onFermer: function () { res(false); }
      });
    });
  };
  // Demande de retaper une valeur (ex. le VIN) avant une action irréversible.
  AMX.confirmerSaisie = function (titre, message, attendu, opts) {
    opts = opts || {};
    return new Promise(function (res) {
      var champ = h('input.saisie', { type: 'text', placeholder: opts.placeholder || attendu, autocomplete: 'off', spellcheck: 'false' });
      var corps = h('div', [h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: message }), champ]);
      var m = AMX.modale({
        titre: titre, corps: corps,
        boutons: [
          { texte: 'Annuler', action: function (f) { res(false); f(); return false; } },
          { texte: opts.ok || 'Confirmer', classe: opts.danger ? 'danger' : 'primaire', action: function (f) {
            if (champ.value.trim().toUpperCase() !== String(attendu).trim().toUpperCase()) { champ.style.borderColor = 'var(--rouge)'; champ.focus(); return false; }
            res(true); f(); return false;
          } }
        ],
        onFermer: function () { res(false); }
      });
      champ.addEventListener('keydown', function (e) { if (e.key === 'Enter') m.el.querySelector('.modale-pied .btn.primaire, .modale-pied .btn.danger').click(); });
    });
  };
  /* 30 nov. (Eric Morin, VW : « pouvoir zoomer les photos quand on les regarde ») : double-clic ou boutons + / −, molette
     (ordinateur), pincer (téléphone) ; une photo agrandie se déplace en glissant ; sans zoom, glisser à gauche ou à droite
     change de photo. */
  AMX.galerie = function (photos, index) {
    var i = index || 0, z = 1, base = 0;
    var img = h('img', { alt: '', draggable: 'false' });
    var cadre = h('div.galerie-cadre', [img]);
    var legende = h('div.legende');
    var montrer = function () { var p = photos[i]; zoomer(1); img.src = p.url || p; legende.textContent = (p.angle ? p.angle + ' · ' : '') + (i + 1) + ' / ' + photos.length + ' · double-clic ou pincez pour zoomer'; };
    var zoomer = function (nz, cx, cy) {
      nz = Math.max(1, Math.min(6, nz || 1));
      if (z === 1) base = img.clientWidth || 0;
      if (nz === 1 || !base) { z = 1; g.classList.remove('zoom'); img.style.width = ''; return; }
      var r = cadre.getBoundingClientRect();
      if (cx == null) { cx = r.width / 2; cy = r.height / 2; } else { cx -= r.left; cy -= r.top; }
      var fx = cadre.scrollWidth ? (cadre.scrollLeft + cx) / cadre.scrollWidth : 0.5, fy = cadre.scrollHeight ? (cadre.scrollTop + cy) / cadre.scrollHeight : 0.5;
      if (z === 1) { var ir = img.getBoundingClientRect(); fx = Math.min(1, Math.max(0, (cx + r.left - ir.left) / (ir.width || 1))); fy = Math.min(1, Math.max(0, (cy + r.top - ir.top) / (ir.height || 1))); }
      z = nz; g.classList.add('zoom'); img.style.width = Math.round(base * z) + 'px';
      cadre.scrollLeft = fx * cadre.scrollWidth - cx; cadre.scrollTop = fy * cadre.scrollHeight - cy;
    };
    var aller = function (d) { i = (i + d + photos.length) % photos.length; montrer(); };
    var fermer = function () { g.remove(); document.removeEventListener('keydown', touche); window.removeEventListener('mousemove', bouge); window.removeEventListener('mouseup', lache); };
    var touche = function (e) { if (e.key === 'Escape') fermer(); if (e.key === 'ArrowRight' && z === 1) aller(1); if (e.key === 'ArrowLeft' && z === 1) aller(-1); if (e.key === '+' || e.key === '=') zoomer(z * 1.5); if (e.key === '-') zoomer(z / 1.5); };
    var g = h('div.galerie', [cadre, legende,
      h('div.galerie-zoom', [h('button', { type: 'button', 'aria-label': 'Zoom avant', text: '+', onclick: function () { zoomer(z * 1.5); } }), h('button', { type: 'button', 'aria-label': 'Zoom arrière', text: '−', onclick: function () { zoomer(z / 1.5); } })]),
      h('button.fermer', { html: ICONES.fermer, 'aria-label': 'Fermer', onclick: fermer }),
      photos.length > 1 ? h('button.fleche.g', { text: '‹', 'aria-label': 'Photo précédente', onclick: function () { aller(-1); } }) : null,
      photos.length > 1 ? h('button.fleche.d', { text: '›', 'aria-label': 'Photo suivante', onclick: function () { aller(1); } }) : null]);
    cadre.addEventListener('click', function (e) { if (e.target === cadre && z === 1) fermer(); });
    img.addEventListener('dblclick', function (e) { e.preventDefault(); zoomer(z > 1 ? 1 : 2.5, e.clientX, e.clientY); });
    cadre.addEventListener('wheel', function (e) { if (!e.ctrlKey && z === 1 && Math.abs(e.deltaY) < 30) return; e.preventDefault(); zoomer(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
    /* glisser avec la souris quand la photo est agrandie */
    var tire = null;
    img.addEventListener('mousedown', function (e) { if (z === 1) return; e.preventDefault(); tire = { x: e.clientX, y: e.clientY, l: cadre.scrollLeft, t: cadre.scrollTop }; });
    var bouge = function (e) { if (!tire) return; cadre.scrollLeft = tire.l - (e.clientX - tire.x); cadre.scrollTop = tire.t - (e.clientY - tire.y); };
    var lache = function () { tire = null; };
    window.addEventListener('mousemove', bouge); window.addEventListener('mouseup', lache);
    /* téléphone : pincer pour zoomer, double toucher, glisser pour changer de photo */
    var pince = null, depart = null, dernierToucher = 0;
    var dist = function (t) { var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx * dx + dy * dy); };
    cadre.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) { pince = { d: dist(e.touches), z: z, cx: (e.touches[0].clientX + e.touches[1].clientX) / 2, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 }; depart = null; e.preventDefault(); return; }
      if (e.touches.length === 1) {
        var maint = Date.now();
        if (maint - dernierToucher < 300) { e.preventDefault(); zoomer(z > 1 ? 1 : 2.5, e.touches[0].clientX, e.touches[0].clientY); dernierToucher = 0; depart = null; return; }
        dernierToucher = maint; depart = z === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      }
    }, { passive: false });
    cadre.addEventListener('touchmove', function (e) { if (pince && e.touches.length === 2) { e.preventDefault(); zoomer(pince.z * dist(e.touches) / (pince.d || 1), pince.cx, pince.cy); } }, { passive: false });
    cadre.addEventListener('touchend', function (e) {
      if (pince && e.touches.length < 2) { pince = null; return; }
      if (depart && e.changedTouches.length && photos.length > 1) { var dx = e.changedTouches[0].clientX - depart.x, dy = e.changedTouches[0].clientY - depart.y; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) aller(dx < 0 ? 1 : -1); }
      depart = null;
    });
    document.addEventListener('keydown', touche);
    document.body.appendChild(g);
    montrer();
  };

  /* ------------------------------ Client API --------------------------- */
  var _fetch = window.fetch.bind(window);
  var enCours = 0;
  var SECOURS_MAX_EN_COURS = 4;   // 9 nov. : au-delà, une demande lente n'a pas de requête de secours (voir AMX.get)
  function majEtat(err) {
    var e = document.getElementById('etat-sync'); if (!e) return;
    var lent = AMX.reseau && AMX.reseau.lent;
    e.className = 'etat-sync' + (err ? ' erreur' : (enCours > 0 ? ' occupe' : '')) + (lent ? ' lent' : '');
    e.title = (err ? 'Dernière requête en erreur' : (enCours > 0 ? 'Synchronisation…' : 'Connecté au serveur')) + (lent ? ' — Google répond lentement : les pages attendent plus longtemps et montrent leur dernière copie' : '');
  }
  function attendre(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // Rafraîchissement visible (Maxime, 1er nov. : « quand on change quelque chose dans un menu, comme le
  // livre des ventes de novembre à octobre, fais apparaître l'icône Automax qui tourne et rafraîchit les
  // données — c'est un principe qui doit être partout »). Un geste sur un menu (liste déroulante, case,
  // pastille de concession, segment, onglet, élément du menu Actions, bouton d'en-tête) suivi d'une
  // lecture au serveur (AMX.get) dans les GESTE_MS : la page s'estompe et l'icône Automax tourne au
  // centre jusqu'à la réponse. Rien si la réponse arrive en moins de 150 ms ou si la page montre déjà
  // son propre chargeur. Après 8 s, la page redevient lisible (sa copie reste affichée) et l'icône passe
  // en petit en haut. AMX.get(…, { discret: true }) = lecture de fond, jamais montrée ;
  // { attente: true } = toujours montrée ; AMX.patienter(promesse) pour tout le reste.
  var GESTE_MS = 700, dernierGeste = 0;
  var NAV_SEL = '#cote a, #sous-barre a, #barre nav a, a.hub-tuile';
  var MENU_SEL = 'select, input[type=radio], input[type=checkbox], input[type=date], input[type=month], [role=menuitem], [role=tab], [aria-pressed], .segment button, .choix-cie button, .barre-cies button, .inv2-statuts button, .entete-page button, ' + NAV_SEL;
  function gesteMenu(cible) {
    if (!cible || !cible.closest) return false;
    if (cible.closest('.voile, #maxai-panneau')) return false;   // une fenêtre ouverte ou Einstein : pas la page derrière
    return !!cible.closest(MENU_SEL);
  }
  /* 3 nov. (Maxime : « à chaque fois qu'on change un menu ou une concession, il faut que les données se rafraîchissent et
     qu'on voie le cycle Automax — c'est pas toujours le cas ») : la roue ne partait que si la page relisait le serveur ;
     une page qui refiltrait sa copie en mémoire (concession, onglet, pastille, mois déjà lu) changeait sans rien montrer.
     Maintenant : (1) tout changement de menu, d'onglet, de pastille, de concession ou de page montre la roue, au moins le
     temps du redessin ; une lecture au serveur lancée par le même geste la prolonge jusqu'à la réponse ; (2) juste après
     ce geste, une copie gardée par une page depuis plus de RELIRE_MS est relue au serveur (AMX.dureeCopie, utilisée par
     les caches des pages ; AMX.relireDemande pour une page qui garde sa propre copie). Les champs d'un formulaire (fiche
     d'achat, évaluation, panneau, fenêtre) ne font pas tourner la roue : ce sont des saisies, pas des menus. */
  /* 25 déc. (Maxime : « assure-toi qu'elle ne resynchronise pas la même chose ») : 15 s → 2 min quand rien n'a été écrit d'ici ;
     juste après une écriture (vente, statut, marquage…), encore 15 s pour que toutes les pages la montrent. */
  var RELIRE_MS = 120000, RELIRE_ECRIT_MS = 15000;
  var ecritures = { gen: 0, enVol: 0, le: 0 };
  var ECRITURES_LECTURE = /^(openlaneDirect|openlaneRelire|occasionOpenlane)$/;   /* des lectures chez OpenLane envoyées en POST */
  AMX.ecrituresEnVol = function () { return ecritures.enVol; };
  function relireMs() { return Date.now() - ecritures.le < RELIRE_MS ? RELIRE_ECRIT_MS : RELIRE_MS; }
  AMX.RELIRE_MS = RELIRE_MS;
  var CYCLE_SEL = 'select, input[type=radio], input[type=checkbox], input[type=date], input[type=month], [role=tab], [aria-pressed], .segment button, .choix-cie button, .barre-cies button, .inv2-statuts button, ' + NAV_SEL;
  var SAISIE_SEL = '.voile, #maxai-panneau, .panneau, form, .achat-page, .eval-page:not(.registre-page), [data-sans-cycle]';
  function gesteCycle(cible) {
    if (!cible || !cible.closest || cible.closest(SAISIE_SEL)) return false;
    return !!cible.closest(CYCLE_SEL);
  }
  var CYCLE_MS = 350, dernierCycle = 0;
  function cycleMenu() {
    if (Date.now() - dernierCycle < 400) return;   // un clic sur une case donne aussi un « change » : une seule roue
    dernierCycle = Date.now();
    AMX.patienter(attendre(CYCLE_MS));
  }
  document.addEventListener('change', function (e) {
    if (gesteMenu(e.target)) dernierGeste = Date.now();
    if (gesteCycle(e.target)) cycleMenu();
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.closest && t.closest('button, a, [role=menuitem], [role=tab]') && gesteMenu(t)) dernierGeste = Date.now();
    if (t && t.closest && t.closest('button, a, [role=tab]') && gesteCycle(t)) cycleMenu();
  }, true);
  // Un changement de concession (barre du haut, pastilles d'une page, « Voir toutes les concessions ») : roue et relecture.
  document.addEventListener('amx:compagnie', function () { dernierGeste = Date.now(); cycleMenu(); }, true);
  AMX.dureeCopie = function (ms) { return AMX.gesteMenuRecent() ? Math.min(ms, relireMs()) : ms; };
  AMX.relireDemande = function (quand) { return AMX.gesteMenuRecent() && Date.now() - (quand || 0) > relireMs(); };
  var MAJ = { n: 0, carte: null, montreLe: 0, tMontrer: null, tLong: null, tCacher: null };
  function montrerMaj() {
    MAJ.tMontrer = null;
    if (!MAJ.n || MAJ.carte) return;
    var vue = document.getElementById('vue'); if (!vue) return;
    var deja = vue.querySelector('.amx-chargeur');
    if (deja && deja.offsetParent !== null) return;   // premier chargement : la page a déjà son grand chargeur
    var r = vue.getBoundingClientRect();
    var carte = h('div.amx-maj', [AMX.chargeur('Mise à jour des données', { compact: true })]);
    carte.style.left = Math.round(r.left + r.width / 2) + 'px';
    document.body.appendChild(carte);
    vue.classList.add('amx-maj-vue');
    MAJ.carte = carte; MAJ.montreLe = Date.now();
    MAJ.tLong = setTimeout(function () {
      MAJ.tLong = null;
      if (!MAJ.carte) return;
      MAJ.carte.classList.add('long');
      var v = document.getElementById('vue'); if (v) v.classList.remove('amx-maj-vue');
    }, 8000);
  }
  function retirerMaj() {
    if (MAJ.n) return;
    if (MAJ.tLong) { clearTimeout(MAJ.tLong); MAJ.tLong = null; }
    if (MAJ.carte && MAJ.carte.parentNode) MAJ.carte.parentNode.removeChild(MAJ.carte);
    MAJ.carte = null;
    var v = document.getElementById('vue'); if (v) v.classList.remove('amx-maj-vue');
  }
  function cacherMaj() {
    if (MAJ.tMontrer) { clearTimeout(MAJ.tMontrer); MAJ.tMontrer = null; }
    if (!MAJ.carte) return;
    if (MAJ.tCacher) clearTimeout(MAJ.tCacher);
    MAJ.tCacher = setTimeout(function () { MAJ.tCacher = null; retirerMaj(); }, Math.max(0, 450 - (Date.now() - MAJ.montreLe)));   // au moins 450 ms : pas d'éclair
  }
  AMX.patienter = function (p) {
    MAJ.n++;
    if (MAJ.tCacher) { clearTimeout(MAJ.tCacher); MAJ.tCacher = null; }
    if (!MAJ.carte && !MAJ.tMontrer) MAJ.tMontrer = setTimeout(montrerMaj, 150);
    // Retiré au tour suivant : la page a d'abord le temps de se redessiner avec les nouvelles données.
    var fin = function () { setTimeout(function () { MAJ.n = Math.max(0, MAJ.n - 1); if (!MAJ.n) cacherMaj(); }, 0); };
    Promise.resolve(p).then(fin, fin);
    return p;
  };
  AMX.gesteMenuRecent = function () { return Date.now() - dernierGeste < GESTE_MS; };

  // Déconnexions intempestives (Maxime, 7 oct. : « les utilisateurs se font déconnecter à tout
  // bout de champ, il faut que ça arrête »). Diagnostic côté serveur : aucun jeton expiré ni
  // révoqué, mais des reconnexions à 1–3 minutes d'intervalle — juste après la connexion, Google
  // ne « voyait » pas encore le jeton (lecture périmée des propriétés) et répondait
  // « Session expirée » ; une seule réponse suffisait pour tout effacer. Désormais : un refus
  // « jeton » rend la session DOUTEUSE, jamais fermée d'emblée. On revérifie 1,5 s puis 3 s plus
  // tard avec un appel de permissions ; seule une double confirmation déconnecte. Un serveur
  // injoignable pendant la vérification ne déconnecte pas non plus. La requête refusée est
  // rejouée une fois si la session tient.
  var SESSION_VERIF_MS = [1500, 3000];
  var verifSession = null;
  function refusJeton(d) { return !!(d && d.refuse && d.code === 'jeton'); }
  function refusTemporaire(d) { return !!(d && d.refuse && d.code === 'temporaire'); }
  AMX.sessionDouteuse = function () {
    if (verifSession) return verifSession;
    if (!lire(CLE.jeton)) { AMX.deconnecter('Reconnectez-vous pour continuer.'); return Promise.resolve(false); }
    var essai = function (ms) {
      return attendre(ms).then(function () {
        return _fetch(URL_BACKEND + '?permissions=1&jeton=' + encodeURIComponent(lire(CLE.jeton)) + '&utilisateur=' + encodeURIComponent(lire(CLE.mail)) + '&_=' + Date.now(), { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (d) { return refusJeton(d) ? 'refus' : 'ok'; }, function () { return 'muet'; });
      });
    };
    verifSession = essai(SESSION_VERIF_MS[0]).then(function (v) { return v === 'refus' ? essai(SESSION_VERIF_MS[1]) : v; }).then(function (v) {
      verifSession = null;
      if (v === 'refus') { AMX.deconnecter('Votre session a expiré. Reconnectez-vous.'); return false; }
      return true;   // 'ok' ou serveur muet : on garde la session
    }, function () { verifSession = null; return true; });
    return verifSession;
  };
  // Un refus « jeton » sur une requête : vérification, puis rejeu (une fois) si la session tient.
  function surRefusJeton(rejouer, dejaRejoue) {
    if (dejaRejoue) { AMX.sessionDouteuse(); throw new Error('Session en cours de vérification. Réessayez dans un instant.'); }
    return AMX.sessionDouteuse().then(function (valide) {
      if (!valide) throw new Error('Session expirée');
      return rejouer();
    });
  }

  // GET avec reprise et requête de secours. Apps Script (/exec) a deux
  // humeurs : un 404 HTML passager, et une requête qui reste « en attente »
  // 20 à 60 s alors que la même, relancée, répond en 3 s (mesuré le 6 oct. :
  // 2 à 4 s côté script, 12 à 30 s vus du navigateur). Donc : chaque tentative
  // a une durée maximale (GET_DELAI_MS), un 404 est repris tout de suite, et si
  // rien n'est arrivé après GET_SECOURS_MS une deuxième tentative part en
  // parallèle — la première réponse valable gagne, l'autre est annulée. Un GET
  // ne modifie rien : le doublon est sans danger.
  var GET_SECOURS_MS = 14000;   // 17 nov. : 6 s → 14 s — Google met maintenant 4 à 8 s à démarrer chaque demande, la copie de secours partait presque toujours et doublait la charge. (GET_DELAI_MS = 25 s jusqu'au 16 oct. → AMX.reseau.delais.premier = 30 s)
  // 16 oct. (Maxime, matin où Google retenait tout : « Pas de réponse en 25 s » sur Neufs, Résultat, CSI alors que chaque
  // exécution durait 2-4 s côté Google ; ?resultatRaw=1 revenu en 96 s puis en 2 s) : PATIENCE ADAPTATIVE.
  //   - AMX.reseau suit la lenteur observée (réponses > LENT_SEUIL_MS ou délais dépassés). Tant que Google est lent :
  //     une seule requête patiente (GET_DELAI_LENT_MS), PAS de requête de secours (elle ne gagnait plus rien, elle
  //     doublait la charge), une seule relance (GET_DELAI_RELANCE_MS) ; l'état revient à « rapide » après
  //     LENT_OUBLI_MS sans lenteur ou trois réponses vives d'affilée.
  //   - Au calme : première tentative 30 s, secours à 6 s, une seule relance patiente (au lieu de 4 tentatives de 25 s).
  //   - Les pages lourdes montrent d'abord leur dernière copie (AMX.cacheLocal.lireGz / ecrireGz) et attendent.
  var LENT_SEUIL_MS = 10000, LENT_OUBLI_MS = 180000, VIF_MS = 6000;
  AMX.reseau = { lent: false, depuis: 0, dernierLent: 0, vives: 0, mesures: [],
    delais: Object.assign({ premier: 30000, lent: 90000, relance: 60000, secours: GET_SECOURS_MS }, window.__amxDelais || {}) };   // réglables (tests : window.__amxDelais)
  function noterReponse(ms, echec) {
    var r = AMX.reseau;
    r.mesures.push({ ms: ms, le: Date.now(), echec: !!echec }); if (r.mesures.length > 12) r.mesures.shift();
    if (echec || ms > LENT_SEUIL_MS) {
      r.dernierLent = Date.now(); r.vives = 0;
      if (!r.lent) { r.lent = true; r.depuis = Date.now(); majEtat(false); }
    } else if (ms < VIF_MS) {
      r.vives++;
      if (r.lent && (r.vives >= 3 || Date.now() - r.dernierLent > LENT_OUBLI_MS)) { r.lent = false; r.depuis = 0; majEtat(false); }
    }
  }
  AMX.reseau.estLent = function () { var r = AMX.reseau; if (r.lent && Date.now() - r.dernierLent > LENT_OUBLI_MS) { r.lent = false; r.depuis = 0; } return r.lent; };
  // 13 oct. (vitesse) : `opts.gz` demande la réponse compressée (?gz=1 → { ok, gz } = JSON gzip + base64, CacheGz.gs :
  // 1,4 Mo → 125 Ko pour les neufs) quand le navigateur sait la décompresser ; un script pas encore redéployé répond en
  // clair et tout continue.
  var GZ_POSSIBLE = (typeof DecompressionStream === 'function') && (typeof Response === 'function') && (typeof Blob === 'function');
  function degonfler(b64) {
    var bin = atob(b64), octets = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
    return new Response(new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  /* 9 nov. 2026 (vitesse, A) — les petites demandes lancées en même temps partent en un seul envoi (?lot=[…], RoutesAjout.gs
     ROUTES_lot_) : moins d'exécutions chez Google, donc moins de file d'attente pour tout le monde (le compte n'en fait que 30 à
     la fois, site + app + horloge). Seulement les routes de LOT_ROUTES (petites réponses), seulement au premier essai : une
     relance ou un secours part seul. Un script d'avant (pas de « lot » dans la réponse) : chaque demande repart seule, et le
     site ne regroupe plus jusqu'au prochain chargement. */
  /* 5 déc. (vitesse) : lots de 4 au lieu de 8. Dans un lot, Google exécute les demandes l'une après l'autre (mesuré :
     8 demandes de l'Accueil = 10,9 s de travail + 4 s d'attente) ; deux lots de 4 travaillent en même temps. */
  var LOT_FENETRE_MS = 30, LOT_MAX = 4, lotIndispo = false, lotEnAttente = null;
  /* 17 nov. (soir, Marc-André SAA3D295DE0) : l'évaluation elle-même (evalVin), le décodage et la fiche d'achat partent SEULS —
     dans un lot, Google exécute les routes l'une après l'autre et le lot répond quand la plus lente a fini : avec venteVin (20 s)
     la fiche s'affichait après 23 s (4 s seule). venteVin part seule aussi. Restent groupées les lectures secondaires. */
  var LOT_ROUTES = /^(achatsAuto|achatsCourriels|rdv|avis|csiAlertes|importsEtat|evalDemandes|pagesOffre|suggestions|demandes|evaluations|provenances|usagesSupprimes|photosD2c|cfxEtat|rabaisD2c|programmesMois|fidelite|equiteCrm|traction|iaReglages|saaqEtat|prixDetail|torqueVin|eblockVin|rappelsNhtsa|exportParams|evaluationsUs|concessionInfo)$/;
  function lotPermis(params, opts) {
    if (lotIndispo || opts.lot === false || !params || typeof params !== 'object') return false;
    var k = Object.keys(params)[0];
    if (!LOT_ROUTES.test(k || '') || params.frais || params.force) return false;
    if (parLectures(params, opts)) return false;   /* 5 déc. : une route du petit script « lectures » n'entre jamais dans un lot du principal */
    if (k === 'avis' && !params.resume) return false;   // la liste complète des avis (4 Mo) part seule
    return true;
  }
  /* 7 déc. (vitesse) : même chose pour le petit script « lectures » (LECT_lot_) — l'Accueil y lance une quinzaine de petites
     lectures et le navigateur n'en fait que 6 à la fois (mesuré : 5 à 7 s chacune). Seulement de petites copies : une lecture
     lourde (NIV, listes complètes) part seule. Une demande que le petit script n'a pas rend son repli (le principal la relit). */
  var LOT_LECT_ROUTES = /^(achatsAuto|achatsCourriels|avis|evalDemandes|importsEtat|pagesOffre|recherchesVehicule|demandes|csiAlertes|suggestions|evaluations|cfxEtat|cfEtat|exportParams|tauxUsd|concessionInfo|rabaisD2c|programmesMois|fidelite|equiteCrm|traction|saaqEtat|prixDetail|provenances|usagesSupprimes|coutsDms|torqueEtat|evaluationsUs|utilisateursOnglets|openlaneEtat|revueApple|avisReglages|parametres|journalAdmin|listeMatin|demandeReglages|leadTextos|offresGmf|transports|offresRecues|echangesEtat|videos|tauxBanques|grillesRecues|importsEtat|banqueBmw|campagnesRelance|soumissions|listesDepot|programmesAuto|catalogue)$/;
  var LOT_LECT_MAX = 6, lotLectIndispo = false, lotLectAttente = null;
  function lotLectPermis(params, opts) {
    if (lotLectIndispo || opts.lot === false || !params || typeof params !== 'object') return false;
    var k = Object.keys(params)[0];
    if (!LOT_LECT_ROUTES.test(k || '') || params.frais || params.force || params.gz) return false;
    if (k === 'avis' && !params.resume) return false;
    if (k === 'evaluations' && Object.keys(params).length > 1) return false;
    return true;
  }
  function erreurAbandon() { var e; try { e = new DOMException('abandon', 'AbortError'); } catch (x) { e = new Error('abandon'); e.name = 'AbortError'; } return e; }
  function lotUnSeul(it) {
    var base1 = (it.lect ? URL_LECTURES : URL_BACKEND) + '?' + it.q + (it.lect ? '&swr=1' : '') + '&utilisateur=' + encodeURIComponent(AMX.session.courriel) + '&jeton=' + encodeURIComponent(lire(CLE.jeton)) + '&_=' + Date.now() + Math.floor(Math.random() * 1000);
    _fetch(base1, { method: 'GET', cache: 'no-store', signal: it.ctrl ? it.ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(it.ok, it.ko);
  }
  function lotEnvoyer(lect) {
    var lot = lect ? lotLectAttente : lotEnAttente;
    if (lect) lotLectAttente = null; else lotEnAttente = null;
    if (!lot) return;
    clearTimeout(lot.minuterie);
    var items = lot.items.filter(function (it) { return !it.fini; });
    if (!items.length) return;
    if (items.length === 1 || (lect ? lotLectIndispo : lotIndispo)) { items.forEach(lotUnSeul); return; }
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var delai = Math.max.apply(null, items.map(function (it) { return it.delai || 30000; }));
    var minuterie = ctrl ? setTimeout(function () { ctrl.abort(); }, delai) : null;
    var url = (lect ? URL_LECTURES : URL_BACKEND) + '?lot=' + encodeURIComponent(JSON.stringify(items.map(function (it) { return it.q; }))) + (lect ? '&swr=1' : '') + '&utilisateur=' + encodeURIComponent(AMX.session.courriel) + '&jeton=' + encodeURIComponent(lire(CLE.jeton)) + '&_=' + Date.now() + Math.floor(Math.random() * 1000);
    _fetch(url, { method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (t) {
        if (minuterie) clearTimeout(minuterie);
        var d = null; try { d = JSON.parse(t); } catch (e) { d = null; }
        if (!d || d.ok !== true || !Array.isArray(d.lot) || d.lot.length !== items.length) {
          // Script d'avant (ou réponse inattendue) : chacune repart seule, plus de lot pour cette session de page.
          if (!(d && d.refuse)) { if (lect) lotLectIndispo = true; else lotIndispo = true; }
          items.forEach(lotUnSeul); return;
        }
        items.forEach(function (it, i) { if (typeof d.lot[i] === 'string') it.ok(d.lot[i]); else lotUnSeul(it); });
      }, function (err) {
        if (minuterie) clearTimeout(minuterie);
        items.forEach(function (it) { it.ko(err && err.name === 'AbortError' ? erreurAbandon() : err); });
      });
  }
  // Renvoie une promesse du TEXTE de la réponse, comme fetch().text() pour une demande seule.
  function lotAjouter(q, ctrl, delai, lect) {
    return new Promise(function (ok, ko) {
      var it = { q: q, ctrl: ctrl, delai: delai, fini: false, lect: !!lect };
      it.ok = function (t) { if (it.fini) return; it.fini = true; ok(t); };
      it.ko = function (e) { if (it.fini) return; it.fini = true; ko(e); };
      if (ctrl && ctrl.signal) ctrl.signal.addEventListener('abort', function () { it.ko(erreurAbandon()); });
      if (lect) {
        if (!lotLectAttente) lotLectAttente = { items: [], minuterie: setTimeout(function () { lotEnvoyer(true); }, LOT_FENETRE_MS) };
        lotLectAttente.items.push(it);
        if (lotLectAttente.items.length >= LOT_LECT_MAX) lotEnvoyer(true);
        return;
      }
      if (!lotEnAttente) lotEnAttente = { items: [], minuterie: setTimeout(lotEnvoyer, LOT_FENETRE_MS) };
      lotEnAttente.items.push(it);
      if (lotEnAttente.items.length >= LOT_MAX) lotEnvoyer();
    });
  }
  /* 6 déc. (vitesse) : « montrer la copie, rafraîchir derrière ». Le petit script rend une copie dont l'âge est dépassé mais
     dont la version est encore bonne (swr=1 → réponse « vieux ») : la page l'affiche tout de suite, le principal est relu en
     arrière-plan (il republie la copie) et, si ses données diffèrent et que la personne est encore sur la même page, une
     bande « Données mises à jour — Afficher » recharge la page (la copie, maintenant fraîche, revient en 2-3 s). */
  var SWR_EN_VOL = {}, swrBande = null;
  /* Comparaison sans l'ordre des clés et sans ce qui change avec l'heure (minutes d'attente, date du calcul…). */
  var SWR_VOLATILS = /^(lectures|genereLe|duCache|le|ms|gen|maintenant|aujourdhui|luLe|vieux|minutes|minutesPrise|heuresAttente|enRetard)$/;
  function swrCanon(o) {
    if (Array.isArray(o)) return '[' + o.map(swrCanon).join(',') + ']';
    if (!o || typeof o !== 'object') return JSON.stringify(o);
    return '{' + Object.keys(o).filter(function (k) { return !SWR_VOLATILS.test(k); }).sort().map(function (k) { return JSON.stringify(k) + ':' + swrCanon(o[k]); }).join(',') + '}';
  }
  function swrMontrer() {
    /* 14 déc. (Maxime : « arrêter de mettre en haut que le site doit être actualisé, c'est tannant ») : plus de bande. Le script
       principal a déjà republié la copie fraîche : la prochaine ouverture de page l'affiche, sans rien demander. */
    return;
    if (swrBande || !document.body) return;
    swrBande = h('div.amx-version', { role: 'status' }, [
      h('span', { text: 'Données mises à jour.' }),
      h('button.btn.petit.primaire', { type: 'button', text: 'Afficher', onclick: function () { location.reload(); } }),
      h('button.btn.petit.fantome', { type: 'button', text: '×', 'aria-label': 'Fermer', onclick: function () { if (swrBande) swrBande.remove(); swrBande = null; } })]);
    document.body.appendChild(swrBande);
  }
  function swrRafraichir(params, opts, q, vieux) {
    if (SWR_EN_VOL[q] && Date.now() - SWR_EN_VOL[q] < 120000) return;
    SWR_EN_VOL[q] = Date.now();
    var ici = location.hash, qui = AMX.session.courriel;
    AMX.get(params, Object.assign({}, opts, { lectures: false, discret: true, attente: false })).then(function (frais) {
      delete SWR_EN_VOL[q];
      if (!frais || frais.ok === false || frais.refuse || AMX.session.courriel !== qui || location.hash !== ici) return;
      if (swrCanon(frais) !== swrCanon(vieux)) swrMontrer();
    }, function () { delete SWR_EN_VOL[q]; });
  }
  /* 15 déc. (vitesse — Maxime : « trouve d'autres moyens pour améliorer la vitesse ») : à l'ouverture d'une évaluation, d'une
     fiche ou de l'Accueil, une quinzaine de lectures partent en même temps ; sur un téléphone, les lectures d'appoint (CARFAX,
     OpenLane, historique de km, Torque, photos D2C, rappels…) passaient devant ce qu'on attend pour afficher la page. Elles
     attendent maintenant que les lectures principales (évaluation, fiche d'achat, décodage, demandes, droits, registres) soient
     revenues — au plus 2,5 s — puis partent. Rien n'est retiré : elles partent juste après. */
  var ROUTES_PRINCIPALES = /^(evalVin|ficheVin|decoder|evalDemandes|permissions|registres|evaluations|demandes|ventes|neufs)$/;
  var ROUTES_APPOINT = /^(carfaxLiens|carfaxPastilles|openlaneVin|kmHistorique|torqueVin|photosD2c|rappelsNhtsa|venteVin|service|manheimVin|evalCommentaires|evalPartages|concessionInfo|exportParams|evaluationsUs|acheteursExternes|cfxEtat|cfxVin|adn)$/;
  var principalesEnVol = 0, attenteAppoint = [];
  function libererAppoint() { if (principalesEnVol > 0) return; var l = attenteAppoint; attenteAppoint = []; l.forEach(function (f) { f(); }); }
  /* 15 déc. (vitesse) : pour ce qui ne passe pas par AMX.get (photos de l'inventaire, en POST) — attendre que les lectures
     principales soient revenues, `max` ms au plus. */
  AMX.apresPrincipales = function (f, max) {
    var parti = false, partir = function () { if (parti) return; parti = true; f(); };
    if (principalesEnVol <= 0) { partir(); return; }
    attenteAppoint.push(partir); setTimeout(partir, max || 2500);
  };
  var getDirect;
  /* 25 déc. : la même lecture demandée deux fois (on quitte une page et on y revient pendant que Google répond, deux blocs d'une
     page) ne part qu'une fois : la 2e attend la 1re et reçoit sa propre copie. Au changement de page, une petite lecture faite il
     y a moins de 2 min est aussi réutilisée. Une écriture entre les deux annule le partage ; « frais », « force » relisent toujours. */
  var GET_EN_VOL = {}, GET_RECENTS = {}, NON_PARTAGE = /^(permissions|code|verifier|connexion)/;
  function copieDe(d) { try { return typeof structuredClone === 'function' ? structuredClone(d) : JSON.parse(JSON.stringify(d)); } catch (e) { return JSON.parse(JSON.stringify(d)); } }
  AMX.get = function (params, opts) {
    opts = opts || {};
    var p0 = params && typeof params === 'object' ? Object.keys(params)[0] : '';
    if (!p0 || opts.rejoue || opts.lectures === false || NON_PARTAGE.test(p0)) return getOrdonne(params, opts);
    var cle = AMX.session.courriel + '|' + JSON.stringify(params) + '|' + (opts.copie || '') + '|' + ecritures.gen, menu = AMX.gesteMenuRecent();
    if (GET_EN_VOL[cle]) { var pp = GET_EN_VOL[cle].then(copieDe); return !opts.discret && menu ? AMX.patienter(pp) : pp; }
    var petit = !opts.gz && !opts.copie && !params.frais && !params.force, r = GET_RECENTS[cle];
    if (petit && menu && r && Date.now() - r.le < relireMs()) return Promise.resolve(copieDe(r.d));
    var p = getOrdonne(params, opts);
    GET_EN_VOL[cle] = p;
    p.then(function (d) {
      delete GET_EN_VOL[cle];
      if (!petit || !d || d.ok === false || d.refuse || ecritures.enVol) return;
      Object.keys(GET_RECENTS).forEach(function (k) { if (Date.now() - GET_RECENTS[k].le > RELIRE_MS) delete GET_RECENTS[k]; });
      GET_RECENTS[cle] = { le: Date.now(), d: copieDe(d) };
    }, function () { delete GET_EN_VOL[cle]; });
    return p;
  };
  function getOrdonne(params, opts) {
    var cle0 = params && typeof params === 'object' ? Object.keys(params)[0] : String(params || '').split('=')[0];
    if (ROUTES_PRINCIPALES.test(cle0 || '')) {
      principalesEnVol++;
      var pp = getDirect(params, opts), fini = function () { principalesEnVol = Math.max(0, principalesEnVol - 1); setTimeout(libererAppoint, 0); };
      pp.then(fini, fini);
      return pp;
    }
    if (principalesEnVol > 0 && !opts.tout && ROUTES_APPOINT.test(cle0 || '')) {
      return new Promise(function (ok, ko) {
        var parti = false, partir = function () { if (parti) return; parti = true; getDirect(params, opts).then(ok, ko); };
        attenteAppoint.push(partir);
        setTimeout(partir, 2500);
      });
    }
    return getDirect(params, opts);
  }
  getDirect = function (params, opts) {
    opts = opts || {};
    if (opts.gz && GZ_POSSIBLE && params && typeof params === 'object' && !params.gz) params = Object.assign({}, params, { gz: 1 });
    var q = typeof params === 'string' ? params : Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    var lectures = parLectures(params, opts);   /* 23 nov. : par le petit script « lectures » quand c'est une de ses routes */
    var base = (lectures ? URL_LECTURES : URL_BACKEND) + '?' + q + (lectures ? '&swr=1' : '') + '&utilisateur=' + encodeURIComponent(AMX.session.courriel) + '&jeton=' + encodeURIComponent(lire(CLE.jeton));
    enCours++; majEtat(false);
    var montrer = !opts.discret && (opts.attente || AMX.gesteMenuRecent());
    var lent = AMX.reseau.estLent(), courrielReq = AMX.session.courriel;
    // Nombre de requêtes HTTP au plus : au calme 3 (première, secours, une relance) ; Google lent : 2 (patiente + une relance).
    var essais = opts.essais === undefined ? (lent ? 2 : 3) : opts.essais;
    var D = AMX.reseau.delais;
    var delaiPremier = opts.delai || (lent ? D.lent : D.premier);
    var delaiRelance = opts.delaiRelance || (opts.delai ? opts.delai : D.relance);
    var aborts = [], attenteTotale = 0, debutTout = Date.now();
    var unAppel = function (delai, enLot) {
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      if (ctrl) aborts.push(ctrl);
      var t0 = Date.now();
      var minuterie = ctrl ? setTimeout(function () { ctrl.abort(); }, delai) : null;
      var fin = function () { if (minuterie) clearTimeout(minuterie); };
      // 9 nov. (vitesse, A) : une petite demande peut partir avec d'autres en un seul envoi (lotAjouter) ; la réponse est la même.
      var texte = enLot ? lotAjouter(q, ctrl, delai, lectures) : _fetch(base + '&_=' + Date.now() + Math.floor(Math.random() * 1000), { method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      });
      return texte.then(function (t) {
        fin(); noterReponse(Date.now() - t0, false);
        var d; try { d = JSON.parse(t); } catch (e) { throw new Error('Réponse illisible du serveur'); }
        if (refusTemporaire(d)) throw new Error(d.erreur || 'Le serveur n\'a pas pu vérifier la session.');   // panne passagère côté Google : on réessaie, on ne déconnecte pas
        if (d && d.ok === true && typeof d.gz === 'string' && GZ_POSSIBLE) return degonfler(d.gz).then(function (t2) { var o; try { o = JSON.parse(t2); } catch (e2) { throw new Error('Réponse compressée illisible'); } if (d.vieux && o && typeof o === 'object') try { Object.defineProperty(o, '_vieuxLect', { value: true }); } catch (e3) {} return o; });
        return d;
      }, function (err) {
        fin();
        if (err && err.name === 'AbortError') { attenteTotale += delai; noterReponse(delai, true); throw new Error('Pas de réponse en ' + Math.round(Math.max(attenteTotale, Date.now() - debutTout) / 1000) + ' s'); }
        throw err;
      });
    };
    var course = new Promise(function (resolve, reject) {
      var restants = essais, enVol = 0, fini = false, derniere = null, secours = null, premiere = true;
      var lancer = function () {
        if (fini || restants <= 0) return;
        restants--; enVol++;
        var delai = premiere ? delaiPremier : delaiRelance, enLot = premiere && (lectures ? lotLectPermis(params, opts) : lotPermis(params, opts)); premiere = false;
        unAppel(delai, enLot).then(function (d) {
          if (fini) return;
          fini = true; if (secours) clearTimeout(secours);
          aborts.forEach(function (c) { try { c.abort(); } catch (e) {} });
          resolve(d);
        }, function (err) {
          enVol--;
          if (fini) return;
          derniere = err;
          if (restants > 0) setTimeout(lancer, /HTTP 404/.test(String(err && err.message)) ? 250 : 700);
          else if (enVol === 0) { fini = true; reject(derniere); }
        });
      };
      lancer();
      // Requête de secours (course) seulement quand Google est vif : quand il est lent, elle ne gagnait plus rien
      // (mesuré le 16 oct. : les deux restaient 90 s) et doublait la charge.
      // 9 nov. (vitesse) : pas de secours non plus quand plusieurs demandes sont déjà en route (au démarrage, l'Accueil en lance
      // une quinzaine : mesuré, 5 secours repartaient à 6 s et chargeaient encore Google au pire moment).
      if (!lent && opts.secours !== false) secours = setTimeout(function () { if (!fini && !AMX.reseau.estLent() && enCours <= SECOURS_MAX_EN_COURS) lancer(); }, opts.secours || D.secours);
    });
    var promesse = course.then(function (d) {
      enCours--; majEtat(false);
      if (lectures && d && d.ok === false && d.repli) return AMX.get(params, Object.assign({}, opts, { lectures: false, lot: false }));   /* 23 nov. : le petit script n'a pas (ou plus) la lecture : le principal — 15 déc. : seule, jamais dans un lot (4 replis en lot = 21 s) */
      if (lectures && d && (d._vieuxLect || (d.lectures && d.lectures.vieux))) swrRafraichir(params, opts, q, d);   /* 6 déc. : copie un peu vieille, relue derrière */
      if (refusJeton(d)) return surRefusJeton(function () { return AMX.get(params, Object.assign({}, opts, { rejoue: true })); }, opts.rejoue);
      if (opts.copie && d && !d.refuse && d.ok !== false && courrielReq && AMX.session.courriel === courrielReq && lire(CLE.jeton)) AMX.cacheLocal.ecrireGz(opts.copie, d);   // dernière bonne réponse, pour s'afficher d'un coup la prochaine fois — jamais après une déconnexion
      return d;
    }, function (err) {
      enCours--; majEtat(true);
      if (lectures) return AMX.get(params, Object.assign({}, opts, { lectures: false, lot: false }));   /* 23 nov. : petit script muet ou en panne : le principal, comme avant */
      throw err;
    });
    return montrer ? AMX.patienter(promesse) : promesse;
  };
  // POST : jamais rejoué par défaut (une écriture dédoublée coûte plus cher
  // qu'un échec). `opts.rejouer` : pour une action idempotente (modifier ou
  // supprimer un compte), un 404 HTML passager de Google ou un délai dépassé
  // est renvoyé une fois (6 oct. : « on ne peut pas supprimer un utilisateur »
  // — le serveur avait supprimé, mais la réponse n'était jamais arrivée).
  // 7 oct. (vitesse) : pour une écriture IDEMPOTENTE (statut, étape du service, # stock, coût,
  // registre reçu…), `opts.secours` lance une deuxième requête identique si rien n'est revenu après
  // POST_SECOURS_MS — Google laisse parfois un appel « en attente » 20 à 60 s alors que le même,
  // relancé, répond en 3 s. La première réponse valable gagne, l'autre est annulée. Jamais pour
  // une action qui crée quelque chose (ajout, envoi de courriel, import).
  var POST_SECOURS_MS = 15000;   // 17 nov. : 7 s → 15 s (même raison que GET_SECOURS_MS)
  AMX.post = function (corps, opts) {
    opts = opts || {};
    var envoyer = function (ctrlExterne) {
      var b = Object.assign({}, corps, { utilisateur: AMX.session.courriel, jeton: lire(CLE.jeton) });
      enCours++; majEtat(false);
      var ctrl = ctrlExterne || ((typeof AbortController !== 'undefined') ? new AbortController() : null);
      var minuterie = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.delai || 60000) : null;
      return _fetch(URL_BACKEND, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) { return r.text(); })
        .then(function (t) {
          if (minuterie) clearTimeout(minuterie);
          enCours--; majEtat(false);
          var d; try { d = JSON.parse(t); } catch (e) { throw new Error('Réponse illisible du serveur (' + t.slice(0, 60).replace(/<[^>]+>/g, '') + '…)'); }
          if (refusTemporaire(d)) throw new Error(d.erreur || 'Le serveur n\'a pas pu vérifier la session. Réessayez.');
          // Refus « jeton » : le serveur n'a rien fait, rejouer l'écriture est sans danger.
          if (refusJeton(d)) return surRefusJeton(function () { return AMX.post(corps, Object.assign({}, opts, { rejoue: true })); }, opts.rejoue);
          return d;
        }, function (err) { if (minuterie) clearTimeout(minuterie); enCours--; majEtat(true); throw (err && err.name === 'AbortError') ? new Error('Le serveur met trop de temps à répondre.') : err; });
    };
    var course = function () {
      if (!opts.secours || typeof AbortController === 'undefined') return envoyer();
      return new Promise(function (res, rej) {
        var ctrls = [], fini = false, erreurs = 0, total = 1, minuterie = null;
        var lancer = function () {
          var ctrl = new AbortController(); ctrls.push(ctrl);
          envoyer(ctrl).then(function (d) {
            if (fini) return; fini = true; if (minuterie) clearTimeout(minuterie);
            ctrls.forEach(function (c) { if (c !== ctrl) { try { c.abort(); } catch (e) {} } });
            res(d);
          }, function (e) { if (fini) return; erreurs++; if (erreurs >= total) { fini = true; if (minuterie) clearTimeout(minuterie); rej(e); } });
        };
        lancer();
        minuterie = setTimeout(function () { if (!fini) { total = 2; lancer(); } }, opts.secours === true ? POST_SECOURS_MS : opts.secours);
      });
    };
    if (corps && corps.action && !ECRITURES_LECTURE.test(corps.action)) {   /* 25 déc. : ce qui était lu avant une écriture n'est plus réutilisé */
      var vraie = course, finEcrit = function () { ecritures.enVol--; ecritures.gen++; ecritures.le = Date.now(); };
      course = function () { ecritures.enVol++; ecritures.gen++; var p = vraie(); p.then(finEcrit, finEcrit); return p; };
    }
    if (!opts.rejouer) return course();
    return course().catch(function (e) {
      var msg = AMX.erreurTexte(e);
      if (!/illisible|trop de temps|pas pu vérifier|Failed to fetch|NetworkError|Load failed|network/i.test(msg)) throw e;
      return new Promise(function (res) { setTimeout(res, 500); }).then(course);
    });
  };
  // Lève une erreur lisible si le serveur dit non.
  AMX.verifier = function (d, defaut) {
    if (!d) throw new Error(defaut || 'Aucune réponse');
    if (d.refuse) throw new Error(d.erreur || d.message || 'Action refusée pour ce compte.');
    if (d.ok === false) throw new Error(d.erreur || d.message || defaut || 'Le serveur a refusé.');
    return d;
  };
  AMX.erreurTexte = function (e) { return (e && e.message) ? e.message : String(e || 'Erreur'); };

  /* ------------------------------ Session ------------------------------ */
  AMX.perm = function (cle) {
    var p = AMX.session.perms;
    if (!p) return AMX.session.role === 'admin';
    if (p[cle] !== undefined) return !!p[cle];
    return AMX.session.role === 'admin';
  };
  AMX.estAdmin = function () { return AMX.session.role === 'admin' || AMX.session.role === 'proprietaire' || AMX.perm('gererUtilisateurs'); };
  AMX.estProprietaire = function () { return AMX.session.role === 'proprietaire' || AMX.perm('gererAdmins'); };
  /* 2 nov. (Maxime : « le représentant ne doit pas voir l'analyse de l'évaluation ») : un représentant (vendeur, BDC) sans le
     droit « Évaluateur » ne voit pas le module d'évaluation (Nouvelle, Registre, Archive Torque) ; il passe par
     Inventaire › Occasion › Évaluation, vue « Mes demandes » (3 nov. ; avant : Vente › Évaluations demandées). Le serveur
     refuse aussi ces lectures (DemandesEval.gs, DEV_refusRepresentant_). */
  AMX.representantEval = function () {
    var r = String(AMX.session.role || (AMX.session.perms || {}).role || '').toLowerCase();
    if (r !== 'vendeur' && r !== 'bdc') return false;
    return !(AMX.perm('evaluateur') || AMX.perm('gererUtilisateurs') || AMX.perm('gererAdmins'));
  };
  AMX.voitEvaluations = function () { return !AMX.representantEval(); };
  /* 17 nov. (SE41CCFCAD5, Gabriel) : un vendeur ou un BDC ne voit aucun coûtant (inventaire, totaux, export, suivi service), sauf
     s'il a le droit « Modifier les montants » ou « Voir les résultats ». Même règle que le serveur (CoutsMasques.gs). */
  AMX.voitCouts = function () {
    var r = String(AMX.session.role || (AMX.session.perms || {}).role || '').toLowerCase();
    if (r !== 'vendeur' && r !== 'bdc') return true;
    var p = AMX.session.perms || {};
    return p.modifierMontants === true || p.voirResultats === true || p.gererUtilisateurs === true || p.gererAdmins === true;
  };

  function chargerProfil(deuxieme) {
    return _fetch(URL_BACKEND + '?permissions=1&jeton=' + encodeURIComponent(lire(CLE.jeton)) + '&utilisateur=' + encodeURIComponent(lire(CLE.mail)) + '&_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (refusTemporaire(d) && !deuxieme) return attendre(1200).then(function () { return chargerProfil(true); });
        if (refusJeton(d)) {
          // Jamais de déconnexion sur une seule réponse : on revérifie, puis on recharge le profil si la session tient.
          if (deuxieme) return null;
          return AMX.sessionDouteuse().then(function (valide) { return valide ? chargerProfil(true) : null; });
        }
        var p = d && d.permissions;
        if (p) {
          ecrire(CLE.nom, p.nom || ''); ecrire(CLE.role, p.role || ''); ecrire(CLE.perms, JSON.stringify(p));
          AMX.session.nom = p.nom || ''; AMX.session.role = p.role || ''; AMX.session.perms = p;
          // Textos (6 oct.) : le numéro de la personne et l'état du service, pour le menu du compte.
          if (d.telephone !== undefined) { AMX.session.telephone = String(d.telephone || ''); ecrire(CLE.tel, AMX.session.telephone); }
          if (d.textos) { AMX.session.textos = d.textos; ecrire(CLE.textos, JSON.stringify(d.textos)); }
          AMX.appliquerPortee();
          document.dispatchEvent(new CustomEvent('amx:profil'));
        }
        return p;
      }).catch(function () { return null; });
  }

  AMX.deconnecter = function (message) {
    try { if (AMX.taches) AMX.taches.toutArreter(); } catch (e0) {}
    GET_EN_VOL = {}; GET_RECENTS = {};
    [CLE.mail, CLE.nom, CLE.role, CLE.jeton, CLE.perms, CLE.expire, CLE.tel, CLE.textos, 'pg_unlocked_v1', 'pg_unlocked_scan_v1'].forEach(effacer);
    try { if (AMX.inventaire) AMX.inventaire.vider(); if (AMX.service && AMX.service.vider) AMX.service.vider(); AMX.cacheLocal.oublier('eblock'); } catch (e) {}
    try { if (AMX.recherche && AMX.recherche.vider) AMX.recherche.vider(); if (AMX.maxai && AMX.maxai.vider) AMX.maxai.vider(); if (AMX.evaluations && AMX.evaluations.vider) AMX.evaluations.vider(); if (AMX.evalDemandes && AMX.evalDemandes.vider) AMX.evalDemandes.vider(); if (AMX.evaluationPrecharger && AMX.evaluationPrecharger.vider) AMX.evaluationPrecharger.vider(); if (AMX.achatsAuto) { AMX.achatsAuto.vider(); if (AMX.achatsAuto.contrats) AMX.achatsAuto.contrats.vider(); } if (AMX.photosD2c) AMX.photosD2c.vider(); if (AMX.lmb) AMX.lmb.vider(); if (AMX.courtoisie) AMX.courtoisie.vider(); if (AMX.exportUS) AMX.exportUS.vider(); if (AMX.portefeuille) AMX.portefeuille.vider(); if (AMX.campagnesRelance) AMX.campagnesRelance.vider(); if (AMX.equite && AMX.equite.vider) AMX.equite.vider(); if (AMX.rh) AMX.rh.vider(); if (AMX.employes) AMX.employes.vider(); if (AMX.sst) AMX.sst.vider(); if (AMX.embauches) AMX.embauches.vider(); } catch (e2) {}   // 22 oct. : recherche et discussion Einstein AI ; 26 oct. : registre des évaluations de l'Accueil
    try { Object.keys(localStorage).filter(function (k) { return /^amx_cache_/.test(k); }).forEach(effacer); } catch (e3) {}
    try { AMX.cacheLocal.viderTout(); if (AMX.vignettesVider) AMX.vignettesVider(); } catch (e5) {}   // 9 nov. : les copies d'IndexedDB aussi   // 16 oct. : toutes les copies locales, jamais celles d'une autre personne
    AMX.session = { courriel: '', nom: '', role: '', perms: null, telephone: '', textos: null };
    document.getElementById('appli').classList.remove('pret');
    porte(message || '');
  };

  // Porte (8 oct.) : « on pourrait donner le choix » — le code arrive par courriel ou par texto, au
  // choix de la personne. Le serveur (Auth.gs, `canal`) prend le numéro dans SON compte, jamais ici ;
  // sans numéro inscrit, il envoie par courriel et l'explique (`message`). Le dernier canal utilisé
  // sur cet appareil (CLE.canal) est proposé en premier la fois suivante.
  function porte(message) {
    var p = document.getElementById('porte');
    p.style.display = 'flex';
    var etape = 'courriel', courrielEnCours = lire(CLE.mail);
    var canal = lire(CLE.canal) === 'texto' ? 'texto' : 'courriel';   // dernier canal utilisé ici
    var envoi = null;   // dernière réponse de demanderCode : { canal, destination, message, textoPossible }
    /* 21 déc. (Maxime, Safari sur iPhone : « la fenêtre du code ouvre pas, je reçois le code cependant ») : la case du code
       n'attend plus la réponse du serveur. Après PORTE_ATTENTE_MS, ou si la réponse se perd (passage dans Mail, 404 de Google),
       on l'ouvre quand même. L'étape survit à un rechargement de la page pendant les 10 minutes du code (jamais le code). */
    var PORTE_ATTENTE_MS = 6000, CLE_ETAPE = 'amx_porte_etape', demande = 0;
    var retenir = function () { try { sessionStorage.setItem(CLE_ETAPE, JSON.stringify({ mail: courrielEnCours, canal: canal, quand: Date.now() })); } catch (e) {} };
    var oublierEtape = function () { try { sessionStorage.removeItem(CLE_ETAPE); } catch (e) {} };
    var versCode = function (mail, choix, avis) {
      courrielEnCours = mail;
      envoi = { canal: choix, destination: '', message: avis, incertain: true };
      etape = 'code'; dessiner('');
    };
    try {
      var garde = JSON.parse(sessionStorage.getItem(CLE_ETAPE) || 'null');
      if (garde && garde.mail && Date.now() - garde.quand < 600000) {
        courrielEnCours = garde.mail; etape = 'code';
        envoi = { canal: garde.canal, destination: '', message: 'Entrez le dernier code reçu.', incertain: true };
      }
    } catch (e) {}
    var dessiner = function (msg) {
      var enCourriel = etape === 'courriel';
      var parTexto = !!(envoi && envoi.canal === 'texto');
      AMX.vider(p);
      var champ = enCourriel
        ? h('input', { type: 'email', id: 'porte-mail', autocomplete: 'username', placeholder: 'prenom@groupeautomax.com', value: courrielEnCours })
        : h('input.code', { type: 'text', id: 'porte-code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', placeholder: '000000' });
      var erreur = h('div.erreur', { text: msg || '' });
      var boutons, bouton = null;
      if (enCourriel) {
        var bCourriel = h('button.btn.large.bloc', { type: 'button', id: 'porte-courriel', text: 'Recevoir mon code par courriel', onclick: function () { demander('courriel', this); } });
        var bTexto = h('button.btn.large.bloc', { type: 'button', id: 'porte-texto', text: 'Recevoir mon code par texto', onclick: function () { demander('texto', this); } });
        (canal === 'texto' ? bTexto : bCourriel).classList.add('primaire');
        boutons = h('div.porte-canaux', canal === 'texto' ? [bTexto, bCourriel] : [bCourriel, bTexto]);
      } else {
        bouton = h('button.btn.primaire.large.bloc', { type: 'button', id: 'porte-valider', text: 'Se connecter' });
        boutons = bouton;
      }
      var liens = null;
      if (!enCourriel) {
        var autre = parTexto ? 'courriel' : 'texto';
        liens = h('div.porte-liens', [
          // « Plutôt par texto » seulement si le compte a un numéro et que les textos sont actifs ; sinon le
          // serveur l'a déjà expliqué dans `message`, inutile de proposer un bouton qui finirait en courriel.
          (autre === 'texto' && envoi && envoi.textoPossible === false) ? null
            : h('button.lien', { type: 'button', id: 'porte-autre-canal', text: 'Recevoir plutôt par ' + autre, onclick: function () { demander(autre, this); } }),
          h('button.lien', { type: 'button', id: 'porte-changer', text: 'Changer d\'adresse', onclick: function () { demande++; oublierEtape(); etape = 'courriel'; envoi = null; dessiner(''); } })
        ]);
      } else {
        liens = h('div.porte-liens', [h('button.lien', { type: 'button', id: 'porte-deja', text: 'J\'ai déjà reçu un code', onclick: function () {
          var mail = champ.value.trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { erreur.textContent = 'Entrez d\'abord votre adresse courriel.'; return; }
          demande++; versCode(mail, canal, 'Entrez le dernier code reçu.'); retenir();
        } })]);
      }
      var carte = h('div.porte-carte', [
        h('div.porte-logo', [h('img', { src: 'assets/logo.png', alt: 'Groupe Automax' })]),
        h('h1', { text: enCourriel ? 'Inventaire et ventes' : 'Code de vérification' }),
        h('p', enCourriel
          ? 'Entrez votre adresse courriel, puis choisissez où recevoir votre code à six chiffres.'
          : (envoi && envoi.incertain) ? ['Connexion de ', h('strong', { text: courrielEnCours }), '.']
          : ['Un code vient d\'être envoyé par ', h('strong', { text: parTexto ? 'texto' : 'courriel' }), parTexto ? ' au ' : ' à ', h('strong', { text: (envoi && envoi.destination) || courrielEnCours }), '.']),
        (!enCourriel && envoi && envoi.message) ? h('p.porte-avis', { text: envoi.message }) : null,
        champ, boutons, erreur, liens,
        h('p.porte-note', enCourriel
          ? 'Par texto, le code va au cellulaire inscrit à votre compte (« Mon compte »). Une connexion vaut 30 jours sur cet appareil, comme dans l\'app ScanAutomax. Sur iPhone, ajoutez le site à l\'écran d\'accueil (Partager → « Sur l\'écran d\'accueil ») pour que Safari garde la session.'
          : 'Le code est valide 10 minutes.')
      ]);
      p.appendChild(carte);

      // Demande (ou redemande) un code par `choix` ; `declencheur` = le bouton cliqué, mis en attente.
      var demander = function (choix, declencheur) {
        var mail = enCourriel ? champ.value.trim().toLowerCase() : courrielEnCours;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { erreur.textContent = 'Entrez une adresse courriel valide.'; return; }
        erreur.textContent = '';
        var tous = Array.prototype.slice.call(carte.querySelectorAll('button'));
        var texteAvant = declencheur ? declencheur.textContent : '';
        tous.forEach(function (b) { b.disabled = true; });
        if (declencheur) declencheur.textContent = 'Envoi du code…';
        var retablir = function () { tous.forEach(function (b) { b.disabled = false; }); if (declencheur) declencheur.textContent = texteAvant; };
        var moi = ++demande, avance = false;
        courrielEnCours = mail;
        var avancer = function (avis) { if (moi !== demande || avance) return; avance = true; clearTimeout(minuterie); versCode(mail, choix, avis); retenir(); };
        var minuterie = setTimeout(function () { avancer('L\'envoi prend plus de temps que d\'habitude. Entrez le code dès que vous le recevez.'); }, PORTE_ATTENTE_MS);
        _fetch(URL_BACKEND + '?demanderCode=' + encodeURIComponent(mail) + '&canal=' + encodeURIComponent(choix) + '&_=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
          if (moi !== demande) return;
          clearTimeout(minuterie);
          if (avance) {   // la case est déjà ouverte : ne rien redessiner (un code est peut-être en train d'être tapé)
            if (!d || !d.ok) { var e = p.querySelector('.erreur'); if (e) e.textContent = (d && d.erreur) || 'Envoi impossible. Réessayez.'; }
            return;
          }
          retablir();
          if (d && !d.ok && /vient déjà d'être envoyé/.test(String(d.erreur || ''))) { avancer('Un code vient déjà d\'être envoyé : entrez-le ici.'); return; }
          if (!d || !d.ok) { erreur.textContent = (d && d.erreur) || 'Envoi impossible. Réessayez.'; return; }
          envoi = { canal: d.canal === 'texto' ? 'texto' : 'courriel', destination: d.destination || '', message: d.message || '', textoPossible: d.textoPossible !== false };
          canal = envoi.canal; ecrire(CLE.canal, canal);   // on retient le canal vraiment utilisé, pas celui demandé
          etape = 'code'; retenir(); dessiner('');
        }).catch(function () { avancer('La réponse du serveur s\'est perdue. Si vous avez reçu un code, entrez-le ici ; sinon, demandez-en un autre.'); });
      };

      var valider = function () {
        erreur.textContent = '';
        var code = champ.value.replace(/\D/g, '');
        if (code.length !== 6) { erreur.textContent = 'Le code a six chiffres.'; return; }
        bouton.disabled = true; bouton.textContent = 'Vérification…';
        _fetch(URL_BACKEND + '?courriel=' + encodeURIComponent(courrielEnCours) + '&verifierCode=' + encodeURIComponent(code) + '&_=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
          if (!d || !d.ok || !d.jeton) { bouton.disabled = false; bouton.textContent = 'Se connecter'; erreur.textContent = (d && d.erreur) || 'Code refusé.'; return; }
          oublierEtape();
          ecrire(CLE.jeton, d.jeton); ecrire(CLE.mail, courrielEnCours);
          ecrire(CLE.expire, d.expire ? String(d.expire) : String(Date.now() + 30 * 86400000));
          // 7 oct. : si le navigateur n'a pas gardé le jeton (mémoire pleine, navigation privée),
          // on libère les caches et on réessaie ; sinon on le dit clairement plutôt que de
          // laisser la personne se reconnecter en boucle.
          if (lire(CLE.jeton) !== d.jeton) {
            try { Object.keys(localStorage).filter(function (k) { return /^amx_cache_|^__amx|^amx_carfax_attente$/.test(k); }).forEach(effacer); } catch (e4) {}
            ecrire(CLE.jeton, d.jeton); ecrire(CLE.mail, courrielEnCours);
            ecrire(CLE.expire, d.expire ? String(d.expire) : String(Date.now() + 30 * 86400000));
            if (lire(CLE.jeton) !== d.jeton) { bouton.disabled = false; bouton.textContent = 'Se connecter'; erreur.textContent = 'Ce navigateur refuse de garder la session (navigation privée ? stockage bloqué ?). Ouvrez le site dans Safari ou Chrome en mode normal.'; return; }
          }
          AMX.session.courriel = courrielEnCours;
          try { AMX.inventaire.vider(); if (AMX.service && AMX.service.vider) AMX.service.vider(); AMX.cacheLocal.oublier('eblock'); } catch (e2) {}   // jamais les listes d'une autre personne
          try { AMX.cacheLocal.viderTout(); if (AMX.vignettesVider) AMX.vignettesVider(); } catch (e6) {}   // 9 nov. : ni ses copies d'IndexedDB
          return chargerProfil().then(function () { ouvrir(); AMX.toast('Connecté pour ' + (d.dureeJours || 30) + ' jours sur cet appareil.', 'ok', 5000); try { AMX.inventaire.precharger(); if (AMX.service && AMX.service.precharger) AMX.service.precharger(); } catch (e3) {} });
        }).catch(function () { bouton.disabled = false; bouton.textContent = 'Se connecter'; erreur.textContent = 'Serveur injoignable. Réessayez.'; });
      };

      // Entrée dans le champ : le canal proposé en premier (étape courriel) ou la vérification (étape code).
      champ.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        if (enCourriel) demander(canal, carte.querySelector('.porte-canaux .primaire')); else valider();
      });
      if (bouton) bouton.addEventListener('click', valider);
      setTimeout(function () { champ.focus(); }, 40);
    };
    dessiner(message);
  }

  function ouvrir() {
    document.getElementById('porte').style.display = 'none';
    document.getElementById('appli').classList.add('pret');
    appliquerTuiles();   /* 21 oct. : les modules sont tous enregistrés (scripts chargés) — on regroupe en tuiles */
    dessinerBarre();
    document.dispatchEvent(new CustomEvent('automax:connecte'));
    router();
  }

  /* ---------------------------- Sections -------------------------------- */
  // AMX.section('inventaire', { titre, icone, ordre, visible(), onglets: [{id, titre, compteur()}], monter(conteneur, ctx) })
  AMX.section = function (id, def) { def.id = id; AMX.sections[id] = def; };
  /* 14 déc. : renouvellement.js (9 déc.) appelait AMX.dateIso, qui n'existait pas — l'Accueil plantait dès qu'il y avait des tâches de renouvellement. Date locale AAAA-MM-JJ. */
  if (!AMX.dateIso) AMX.dateIso = function (d) { d = d instanceof Date ? d : new Date(d); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  AMX.listeSections = function () {
    return Object.keys(AMX.sections).map(function (k) { return AMX.sections[k]; })
      .filter(function (s) { return !s.absorbee && (!s.visible || s.visible()); })
      .sort(function (a, b) { return (a.ordre || 50) - (b.ordre || 50); });
  };

  /* ------------------------- Tuiles (21 octobre 2026) -------------------------
     Maxime : « conserver Accueil et débuter avec cela, après 6 grosses tuiles : Vente, Inventaire, Relance, Service
     après-vente, Outils et Aide ; regrouper les sous-menus dans les tuiles appropriées ». Les modules continuent de
     s'enregistrer avec AMX.section(...) : ce sont les « sources » (gardées dans AMX.sources, et dans AMX.sections pour
     leurs visible() et liens). TUILES dit sous quelle tuile et quel onglet chaque source apparaît. Un onglet de tuile peut
     offrir des « vues » (pastilles à droite de la sous-barre, ex. Résultats › É.-U. · Wholesale Canada · Neufs) : ce sont
     les anciens onglets de la source. AMX.lien / AMX.aller / le routeur traduisent les anciennes adresses
     (#/offres/recues → #/vente/offres, #/outils/evaluation → #/inventaire/evaluations?vue=evaluation…), donc les liens
     écrits dans les modules n'ont pas changé. `fixes` = paramètres ajoutés à l'adresse de la source (mode d'une page). */
  var TUILES = [
    /* 8 nov. (Maxime : « regarde pour que le layout du site soit bien uniforme avec cette présentation » → « Oui, partout ») :
       chaque tuile s'ouvre sur sa page de grosses tuiles, comme Ressources humaines. L'onglet `racine` (id « menu ») est la
       page de choix de la tuile : definirTuile range sous lui tout onglet sans parent ; les menus (barre de gauche,
       sous-barre, Accueil) listent ses pages ; la tuile s'y rouvre toujours. */
    { id: 'vente', titre: 'Vente', icone: 'vente', ordre: 10, onglets: [
      { id: 'menu', titre: 'Vente', hub: true, racine: true, icone: 'vente', desc: 'Les ventes de chaque concession : le board, le Livre des ventes, les offres aux concessionnaires acheteurs, les résultats et les KPI.' },
      { id: 'board', titre: 'Board des ventes', de: 'board', onglet: '', icone: 'vente', couleur: 'vert', desc: 'Les ventes du mois par représentant, en neuf et en occasion : objectifs, classement, écran télé.' },   /* 27 oct. : par représentant, neuf et occasion, objectifs, écran télé (board.js) */
      /* 3 nov. (Maxime : « nous avons un onglet évaluation et une autre évaluation demandée, ça porte à confusion ») :
         « Évaluations demandées » quitte Vente — le représentant trouve ses demandes dans Inventaire › Occasion › Évaluation
         (vue « Mes demandes »). L'ancienne adresse #/vente/evaldemandes y mène (router). */
      { id: 'ventes', titre: 'Livre des ventes', de: 'ventes', icone: 'achat', couleur: 'bleu', desc: 'Inscrire une vente : ScanAutomax remplit le Livre des ventes de la comptabilité. Commandes vendues, récapitulatif.', vueFixe: true, vues: [{ id: 'liste', titre: 'Liste' }, { id: 'commandes', titre: 'Commandes vendues' }, { id: 'exclues', titre: 'Exclues' }, { id: 'refusees', titre: 'Refusées' }, { id: 'recap', titre: 'Récapitulatif' }] },   /* 3 nov. : + Refusées (lignes en rouge au livre de Ste-Marie : gardées, jamais comptées) ; 2 nov. : + Exclues (aftersale, accommodation, rachat de bail : gardées, jamais comptées) ; 1er nov. : + Commandes vendues (vendues, pas encore livrées) ; 21 oct. : la vente s'inscrit ici, ScanAutomax remplit le Livre des ventes ; Liste par mois · Récapitulatif (ventes.js) */
      /* 21 nov. (Maxime : « c'est Intellitaux que je veux… fais le même outil ») : comparer les programmes des banques pour une
         transaction — taux, ristourne, boni, gain du client —, l'amortissement et le graphique de la garantie prolongée
         (taux.js, TauxBanques.gs). Réservé à la direction et au F&I : la page décide (AMX.taux.peutVoir), le serveur refuse. */
      /* 17 déc. (Maxime : « version 1, mais avec GM… je veux que le module soit intelligent ») : desking.js, Desking.gs. */
      { id: 'desking', titre: 'Einstein Desking', de: 'desking', onglet: '', icone: 'vente', couleur: 'vert', ouvrir: 'Monter une transaction', desc: 'Un neuf GM au comptant, financé ou loué : les rabais du mois, ce qui se cumule et la meilleure transaction.', visible: function () { return !!(AMX.desking && AMX.desking.peutVoir()); } },
      { id: 'taux', titre: 'Taux Einstein', de: 'taux', icone: 'resultat', couleur: 'sarcelle', ouvrir: 'Comparer les taux', desc: 'Les programmes des banques pour une transaction : taux, ristourne, boni, gain du client. Tableau d\'amortissement et garantie prolongée.', visible: function () { return !!(AMX.taux && AMX.taux.peutVoir()); }, vues: [{ id: 'comparateur', titre: 'Comparateur' }, { id: 'grilles', titre: 'Grilles de taux' }, { id: 'amortissement', titre: 'Amortissement' }, { id: 'garantie', titre: 'Garantie prolongée' }] },
      /* 3 nov. (Maxime : « regrouper offres reçues, en vente et acheteurs dans un onglet (Offre au marché) ; quand on clique
         sur l'onglet on voit clairement les choix de sous-menu en gros et non le détail ») : un onglet « page de choix »
         (hub) — trois grosses tuiles, la page s'ouvre au clic. */
      { id: 'marche', titre: 'Offre au marché', hub: true, icone: 'offres', couleur: 'violet', desc: 'Les véhicules offerts aux concessionnaires acheteurs : leurs offres, ce qui est en vente, la base des acheteurs.' },
      { id: 'offres', titre: 'Offres reçues', de: 'offres', onglet: 'recues', parent: 'marche', icone: 'courriel', couleur: 'vert', desc: 'Les offres des acheteurs : accepter, contre-offre, contrat et signature.' },
      { id: 'envente', titre: 'En vente', de: 'offres', onglet: 'vente', parent: 'marche', icone: 'vente', couleur: 'bleu', desc: 'Les véhicules publiés sur la vitrine et l\'envoi du lien à un acheteur.' },
      { id: 'acheteurs', titre: 'Acheteurs', de: 'offres', onglet: 'acheteurs', parent: 'marche', icone: 'admin', couleur: 'violet', desc: 'Les concessionnaires acheteurs inscrits : inviter, envoyer un véhicule.' },
      /* 27 oct. (Maxime) : « enlève l'onglet Soumission, inutile » — la page (soumission.js) reste, sans onglet. */
      /* 4 nov. : les échanges de neufs vivent dans Inventaire › Neufs (bulle « Échanges », Ste-Marie et Hawkesbury). L'entrée
         reste, hors des menus, pour la clé de rôle 'vente/echanges' (Admin, Onglets.gs) et AMX.voitOnglet. */
      { id: 'echanges', titre: 'Échanges de neufs', de: 'inventaire', onglet: 'neufs', fixes: { onglet: 'echanges' }, horsMenu: function () { return true; } },
      /* 29 oct. : Location LMB, réservé au propriétaire (lmb.js, Lmb.gs). 3 nov. (Maxime : « fais apparaître LMB comme une
         autre entité distincte, comme une concession ») : dans la nouvelle interface, on y va par le choix de concession
         du haut (« Location LMB ») ; l'onglet ne paraît plus dans les menus (`horsMenu`). */
      { id: 'lmb', titre: 'LMB', de: 'lmb', onglet: '', icone: 'voiture', couleur: 'gris', desc: 'Location LMB : la flotte, les contrats, les vendus, les achats et la revente.', horsMenu: function () { return AMX.ui2(); } }
    ] },
    { id: 'inventaire', titre: 'Inventaire', icone: 'inventaire', ordre: 20, onglets: [
      { id: 'menu', titre: 'Inventaire', hub: true, racine: true, icone: 'inventaire', desc: 'Les neufs et les occasions de chaque concession, et le transport des achats.' },
      { id: 'neufs', titre: 'Neufs', de: 'inventaire', onglet: 'neufs', icone: 'neufs', couleur: 'vert', desc: 'Le stock neuf du DMS et du manufacturier : commandes, ventes déclarées, écarts, marquage.' },
      /* 3 nov. (Maxime : « regroupé dans l'onglet Occasion analyse, fiche d'achat et évaluation en grosse tuile et après le
         détail s'affiche ») : Occasion est une page de choix ; l'inventaire d'occasion est la première tuile. */
      { id: 'occasion', titre: 'Occasion', hub: true, icone: 'voiture', couleur: 'bleu', desc: 'L\'inventaire d\'occasion et ses outils : choisissez une page.' },   /* neutre : un vendeur n'y voit que deux tuiles */
      { id: 'usage', titre: 'Inventaire occasion', de: 'inventaire', onglet: 'usage', parent: 'occasion', icone: 'voiture', couleur: 'vert', desc: 'Les registres É.-U., Canada et Detail : statut, # stock, coût, photos, rapports.' },
      { id: 'analyse', titre: 'Analyse', de: 'analyse', onglet: '', parent: 'occasion', icone: 'resultat', couleur: 'bleu', desc: 'Le prix de chaque occasion face au marché : % du marché, rang, jours, conseil.' },   /* 24 oct. : façon vAuto (analyse-usage.js) */
      { id: 'exportus', titre: 'Exportation É.-U.', de: 'exportus', onglet: '', parent: 'occasion', icone: 'voiture', couleur: 'violet', ouvrir: 'Bâtir et suivre les loads', desc: 'Les véhicules vendus aux États-Unis : choisir les véhicules en stock, demander le PAPS, suivre la load jusqu\'aux originaux.', visible: function () { return !!(AMX.exportUS && AMX.exportUS.peutVoir()); }, compteur: function () { return AMX.exportUS ? AMX.exportUS.compteur() : ''; } },   /* 2 déc. : Exportation É.-U. (exportation-us.js, ExportationUS.gs) */
      { id: 'invopenlane', titre: 'Comparaison OpenLane', de: 'invOpenlane', onglet: '', parent: 'occasion', icone: 'resultat', couleur: 'violet', desc: 'Le coût de chaque occasion en stock comparé à la valeur OpenLane au km, et les mois qui viennent.', visible: function () { return AMX.session.role === 'admin' || AMX.session.role === 'proprietaire'; } },   /* 11 déc. : la comparaison OpenLane des évaluations, pour l'inventaire (eval-openlane.js, mode inv) — DG et propriétaires */
      { id: 'topvendeurs', titre: 'Top vendeurs', de: 'topvendeurs', onglet: '', parent: 'occasion', cle: 'inventaire/analyse', icone: 'resultat', couleur: 'vert', desc: 'Les occasions qui se vendent le plus chez tous les concessionnaires dans 150 km : vendus, jours pour vendre, prix moyen, nos ventes à côté.' },   /* 30 nov. : Top seller de Torque, marché entier (top-vendeurs.js, TopVendeurs.gs) */
      /* 18 nov. (Maxime : « je veux que Marché par région soit une partie prenante d'une évaluation plutôt qu'un onglet différent ;
         je ne veux pas que ce soit une analyse distincte ») : plus d'onglet. Toute l'analyse est dans l'évaluation d'un véhicule
         (tuile « Marché par région », evaluation.js › AMX.marcheRegion.fiche). L'entrée reste, hors de tous les menus, pour la clé
         de rôle 'inventaire/marcheregion' (Admin, Onglets.gs, AMX.voitOnglet) : c'est elle qui ouvre ce panneau de l'évaluation. */
      { id: 'marcheregion', titre: 'Marché par région', de: 'marcheregion', onglet: '', parent: 'occasion', icone: 'resultat', couleur: 'sarcelle', horsMenu: function () { return true; }, desc: 'Dans l\'évaluation d\'un véhicule : l\'encan, le prix attendu par concession, le prix dans le temps et la saison.' },   /* 17 nov. : S83B4F8D1F5 (marche-region.js, MarcheRegion.gs) */
      { id: 'achat', titre: 'Fiche d\'achat', de: 'achat', onglet: '', parent: 'occasion', icone: 'achat', couleur: 'ambre', desc: 'Inscrire un achat ou un échange : le véhicule entre au registre et suit partout.' },
      /* 7 déc. (Maxime) : « Recherche de véhicule » et « Opportunités d'achat » vont dans Occasion (clés de rôle gardées). */
      { id: 'recherche', titre: 'Recherche de véhicule', de: 'rechercheVehicule', onglet: '', parent: 'occasion', cle: 'vente/recherche', icone: 'recherche', couleur: 'violet', ouvrir: 'Chercher un véhicule avec Einstein', desc: 'Décrivez le véhicule voulu : Einstein crée la recherche et la relit chaque jour partout — concessionnaires, sites d\'annonces, encans et nos inventaires.', visible: function () { return !!(AMX.rechercheVehicule && AMX.rechercheVehicule.peutVoir()); }, compteur: function () { return AMX.rechercheVehicule ? AMX.rechercheVehicule.compteur() : ''; } },   /* 16 nov. : recherche continue avec Einstein (recherche-vehicule.js, RechercheVehicule.gs) */
      { id: 'opportunites', titre: 'Opportunités d\'achat', de: 'outils', onglet: 'opportunites', parent: 'occasion', cle: 'outils/opportunites', icone: 'recherche', couleur: 'bleu', desc: 'Les véhicules à vendre au Canada au prix de gros ou moins, transport compris.' },   /* 24 oct. : Occasions.gs */
      /* 10 nov. (Maxime : « un rapport par concession pour les échanges chaque semaine par conseiller des ventes, et un rapport pour
         les acheteurs ») : rapports-occasion.js, RapportsOccasion.gs ; le courriel du lundi se règle sur la page. */
      { id: 'rapportsocc', titre: 'Rapports', de: 'rapportsocc', parent: 'occasion', icone: 'resultat', couleur: 'sarcelle', desc: 'Les échanges par conseiller des ventes, les achats par acheteur, et les échanges haussés après l\'évaluation.',
        vues: [{ id: 'echanges', titre: 'Échanges' }, { id: 'achats', titre: 'Achats' }, { id: 'hausses', titre: 'Hausses d\'échange' }, { id: 'sansvente', titre: 'Évalués sans vente' }] },   /* 10 nov. : HaussesEchange.gs ; 7 déc. : + évalués sans vente (SF245F4C54F) */
      { id: 'evaluations', titre: 'Évaluations', de: 'outils',   /* 9 déc. (SA315DFF9D2, Louis) : grosse tuile d'Inventaire, plus rangée sous Occasion */ icone: 'outils', couleur: 'violet',
        desc: function () { return AMX.voitEvaluations() ? 'Demander, évaluer, approuver et confirmer les évaluations.' : 'Demander une évaluation et recevoir la valeur.'; },
        visible: function () { return AMX.voitEvaluations() || AMX.representantEval(); },
        /* 3 nov. : un seul endroit pour les évaluations. Le représentant (vendeur, BDC) n'y voit que « Mes demandes » (son
           portail, demandes-eval.js), jamais l'analyse ; les autres ont le module complet. */
        /* 12 nov. (Maxime : « pas besoin de toujours répéter les menus ») : une seule page visible, « Évaluations » (la liste).
           L'évaluation sans demande, le Registre et l'Archive Torque restent ouvrables par leur adresse et par le menu
           « Actions » de la page (cachee : pas de barre de vues). */
        vues: [
          { id: 'portail', titre: 'Évaluations', de: 'evalPortail', onglet: '', visible: function () { return AMX.representantEval(); } },
          { id: 'liste', titre: 'Toutes les évaluations', de: 'evalListe', onglet: '' },   /* 9 déc. : la liste façon Torque (evaluations-liste.js) */
          { id: 'demandes', titre: 'Demandes en cours', de: 'demandesEval', onglet: '' },
          { id: 'openlane', titre: 'Comparaison OpenLane', de: 'evalOpenlane', onglet: '', visible: function () { return AMX.session.role === 'admin' || AMX.session.role === 'proprietaire'; } },   /* 10 déc. : évaluations comparées aux ventes OpenLane (eval-openlane.js) — DG et propriétaires seulement (Maxime) */
          { id: 'evaluation', titre: 'Évaluer un véhicule', cachee: true, visible: function () { return AMX.voitEvaluations(); } },
          { id: 'evaluations', titre: 'Registre', cachee: true, visible: function () { return AMX.voitEvaluations(); } },
          { id: 'torque', titre: 'Archive Torque', cachee: true, visible: function () { return AMX.voitEvaluations(); } }
        ] },   /* 27 oct. : Demandes = le board de l'évaluateur et du représentant (demandes-eval.js) */
      /* 10 nov. (Maxime : « un outil dans le site avec un NIV et un km pour calculer les locations uniquement pour BMW ; ce
         programme est bon nov et déc ») : le programme de location de BMW Services financiers pour les BMW d'occasion
         (location-bmw.js ; la grille et les taux restent dans le script, LocationBmw.gs). Comptes qui voient BMW Sherbrooke et
         qui vendent ou évaluent. */
      { id: 'locbmw', titre: 'Location BMW', de: 'locbmw', onglet: '', parent: 'occasion', icone: 'voiture', couleur: 'prune', desc: 'Le paiement de location BMW Services financiers pour une BMW d\'occasion : NIV et km, résiduel et taux du mois, paiement par durée.', visible: function () { return !!(AMX.locationBmw && AMX.locationBmw.peutVoir()); } },
      { id: 'transports', titre: 'Transports', de: 'transports', onglet: '', icone: 'voiture', couleur: 'ambre', desc: 'Le transport des achats par Central Fleet : le release, la demande, le prix et le suivi.', compteur: function () { return AMX.transport ? AMX.transport.compteur() : ''; } }   /* 23 oct. : transport des achats par Central Fleet (transport.js) */
    ] },
    { id: 'relance', titre: 'Relance', icone: 'relance', ordre: 30, onglets: [
      { id: 'menu', titre: 'Relance', hub: true, racine: true, icone: 'relance', desc: 'Retrouver les clients : l\'équité, le portefeuille, les leads, les avis Google et le CSI.' },
      { id: 'equite', titre: 'Équité', icone: 'relance', couleur: 'vert', desc: 'Les clients qui pourraient changer de véhicule : équité, dette du jour, nouvelle mensualité.', visible: function () { return !!(AMX.relance && AMX.equite); }, monter: function (c, ctx) { return AMX.relance.equite(c, ctx); }, vues: [{ id: 'clients', titre: 'Clients' }, { id: 'import', titre: 'Importer le portefeuille', de: 'outils', onglet: 'equite', cachee: true }] },   /* 6 nov. : l'importation passe par Actions › Importer */
      { id: 'portefeuille', titre: 'Portefeuille clients', de: 'portefeuille', onglet: '', icone: 'admin', couleur: 'bleu', desc: 'Tous nos clients et leurs véhicules : valeur, échéances, offres, campagnes et liste du matin.', vues: [{ id: 'clients', titre: 'Clients' }, { id: 'campagnes', titre: 'Campagnes', de: 'campagnesRelance', onglet: '', cachee: true }, { id: 'matin', titre: 'Liste du matin', de: 'listeMatin', onglet: '' }] },   /* 5 nov. : portefeuille façon Drive AI (portefeuille.js, Portefeuille.gs) ; 6 nov. : Campagnes et Liste du matin (campagnes-relance.js, CampagnesRelance.gs) */
      { id: 'crm', titre: 'CRM', de: 'crm', onglet: 'liste', icone: 'admin', couleur: 'rouge', ouvrir: 'Voir les leads à faire', desc: 'Les leads des clients : qui contacter, les rendez-vous, les relances et les ventes.', visible: function () { return !!(AMX.crm && AMX.crm.peutVoir()); }, compteur: function () { return AMX.crm ? AMX.crm.compteur() : ''; } },
      { id: 'leads', titre: 'Leads', de: 'offres', onglet: 'leads', icone: 'courriel', couleur: 'violet', desc: 'Les liens d\'évaluation envoyés aux clients et les demandes reçues.' },
      { id: 'avis', titre: 'Avis Google', de: 'avis', icone: 'ok', couleur: 'ambre', desc: 'Les avis Google de chaque concession : répondre, suivre, sondages aux clients.', vues: [{ id: 'apercu', titre: 'Aperçu' }, { id: 'avis', titre: 'Avis' }, { id: 'sondages', titre: 'Sondages' }, { id: 'demandes', titre: 'Demandes à confirmer', de: 'avisRelances', onglet: '', visible: function () { return !!(AMX.avisRelances && AMX.avisRelances.peutVoir()); } }] },   /* 30 nov. : demandes d'avis après la livraison, confirmées par le directeur (avis-relances.js, AvisRelances.gs) */
      { id: 'csi', titre: 'CSI', de: 'csi', onglet: '', icone: 'resultat', couleur: 'sarcelle', desc: 'Les scores CSI des constructeurs, ventes et service, par concession, et les alertes.' }
    ] },
    /* 12 nov. (Maxime : « un menu Marketing dans l'app et le site ; choisir les unités qu'on veut mettre de l'avant dans Google ») :
       Annonces Google = le flux des annonces de véhicules (flux-google.js, FluxGoogle.gs), en essai : rien n'est envoyé à Google. */
    { id: 'marketing', titre: 'Marketing', icone: 'marketing', ordre: 35, onglets: [
      { id: 'menu', titre: 'Marketing', hub: true, racine: true, icone: 'marketing', desc: 'Faire connaître nos véhicules : les annonces Google, les pages du site, les réseaux sociaux, et ce qu\'on met de l\'avant.' },
      { id: 'google', titre: 'Annonces Google', de: 'fluxgoogle', onglet: '', icone: 'marketing', couleur: 'violet', ouvrir: 'Choisir les véhicules à mettre de l\'avant', desc: 'Le flux des annonces de véhicules de Google, bâti à partir du site de la concession : prêts, à compléter, mis de l\'avant.', visible: function () { return !!(AMX.fluxGoogle && AMX.fluxGoogle.peutVoir()); }, compteur: function () { return AMX.fluxGoogle ? AMX.fluxGoogle.compteur() : ''; } },
      { id: 'analyse', titre: 'Analyse', de: 'annoncesanalyse', onglet: '', icone: 'resultat', couleur: 'bleu', ouvrir: 'Voir les résultats des annonces', desc: 'Les résultats des annonces par véhicule : santé du flux, exposition par âge, entonnoir, et les ventes du Livre des ventes reliées à la publicité.', visible: function () { return !!(AMX.annoncesAnalyse && AMX.annoncesAnalyse.peutVoir()); } },   /* 12 nov. : Marketing › Analyse (annonces-analyse.js) */
      { id: 'pages', titre: 'Site Web', icone: 'voiture', couleur: 'sarcelle', ouvrir: 'Créer une page ou un article avec Einstein', desc: 'Deux outils : les pages qui vendent (véhicules choisis, prix et photos qui suivent tout seuls) et le générateur d\'articles pour Google.', vueFixe: true, vues: [{ id: 'pages', titre: 'Création de page', de: 'pagesVehicules', onglet: '' }, { id: 'contenu', titre: 'Générateur de contenu', de: 'contenu', onglet: '' }] },   /* 16 déc. (Maxime : « fusionne les deux, les sous-menus séparent création de page et générateur de contenu ») : un seul onglet, deux vues. #/marketing/contenu y mène (routeur). */
      { id: 'video', titre: 'Vidéos', de: 'videos', onglet: '', icone: 'marketing', couleur: 'ambre', ouvrir: 'Préparer les vidéos de la semaine', desc: 'Des vidéos de 15 à 30 s (9:16 et 4:5) à partir des photos du site ou d\'un clip filmé dans l\'app : Einstein écrit trois versions, la direction approuve, une personne publie.', visible: function () { return !!(AMX.videos && AMX.videos.peutVoir()); }, compteur: function () { return AMX.videos ? AMX.videos.compteur() : ''; } },   /* 26 nov. : Marketing › Vidéos (videos.js, Videos.gs) */
      { id: 'reseaux', titre: 'Réseaux sociaux', de: 'reseaux', onglet: '', icone: 'marketing', couleur: 'bleu', ouvrir: 'Ouvrir le Studio des publications', desc: 'Les publications Facebook et Instagram des concessions : calendrier, Einstein qui rédige, photos des véhicules, approbation, envoi en brouillon dans Metricool.', visible: function () { return !!(AMX.reseaux && AMX.reseaux.peutVoir()); } }   /* 30 nov. : Marketing › Réseaux sociaux (reseaux.js, ouvre le Studio contenu des concessions) */
    ] },
    { id: 'service', titre: 'Service après-vente', court: 'Service', icone: 'service', ordre: 40, onglets: [
      { id: 'menu', titre: 'Service après-vente', hub: true, racine: true, icone: 'service', desc: 'Le suivi des véhicules au détail, les rendez-vous, les textos aux clients et les courtoisies.' },
      { id: 'suivi', titre: 'Suivi service', de: 'service', icone: 'service', couleur: 'vert', desc: 'Le reconditionnement des véhicules au détail, étape par étape, jusqu\'à prêt à vendre.', vues: [{ id: 'encours', titre: 'En cours' }, { id: 'autoriser', titre: 'Direction' }, { id: 'termines', titre: 'Terminés' }] },
      { id: 'rendezvous', titre: 'Rendez-vous', de: 'service', onglet: 'rendezvous', icone: 'service', couleur: 'bleu', desc: 'Le carnet de rendez-vous du service et l\'inspection filmée.' },
      { id: 'texto', titre: 'Texto', de: 'service', onglet: 'texto', icone: 'texto', couleur: 'violet', desc: 'Les estimés, les conversations par texto et les paiements des clients.' },
      { id: 'courtoisie', titre: 'Courtoisie', de: 'courtoisie', onglet: '', icone: 'voiture', couleur: 'ambre', desc: 'La flotte de courtoisie : km, rotation, écarts avec LMB.', compteur: function () { return AMX.courtoisie ? AMX.courtoisie.compteur() : ''; } }   /* 29 oct. : véhicules de courtoisie, LMB + fichier de suivi (courtoisie.js, Courtoisie.gs) */
    ] },
    /* 8 nov. (Maxime : « enlève RH de Outils et fais un onglet distinct ») : la tuile « Ressources humaines », entre Service et
       Outils. Clés « rh/… » (comme quand elles étaient sous Outils) : aucun rôle ne les cache, chaque page décide (conditions
       d'embauche : DG, directeurs, RH ; documents à signer : droit RH ou propriétaire ; dossiers : + les DG pour leur
       concession ; santé et sécurité : la gestion). Le rôle « Ressources humaines » ne voit que cette tuile et l'Aide.
       Les anciennes adresses (#/outils/ressources, rh, embauches, employes, sstrh) mènent ici (routeur). */
    /* 8 nov. (Maxime : « quand on clique sur le menu Ressources humaines, ça doit ramener au menu principal avec les 4 grosses
       tuiles ») : la tuile s'ouvre sur sa page de choix ; chaque page y revient par le fil « ‹ Ressources humaines ». */
    { id: 'rh', titre: 'Ressources humaines', court: 'RH', icone: 'admin', ordre: 45, onglets: [
      { id: 'ressources', titre: 'Ressources humaines', hub: true, racine: true, icone: 'admin', desc: 'L\'embauche et le départ, les documents de référence, les dossiers des employés, les documents à signer et la santé et sécurité, pour toutes les concessions.' },
      /* 17 nov. (Frédéric Beauvais, S07A013B13B) : pour les DG et les directeurs, seulement l'embauche et les contacts d'urgence
         « pour le moment » ; les autres volets s'ouvrent dans Accès RH (rh-acces.js, RhAcces.gs). */
      /* 8 nov. (Maxime : « un gros onglet Embauche et départ, avec dedans Commencer le processus d'embauche et Départ ») */
      { id: 'embauchedepart', titre: 'Embauche et départ', hub: true, parent: 'ressources', icone: 'admin', couleur: 'violet', desc: 'Commencer une embauche ou un départ, et voir où en est chaque dossier.' },
      /* 8 nov. (« deux grosses tuiles pour embauche et départ séparées, et après on fait la suite séparément ») : deux très
         grosses tuiles, Embauche et Départ ; chacune ouvre sa page (sa liste, son gros bouton, sa ligne d'avancement). */
      { id: 'embauches', titre: 'Embauche', de: 'embauches', onglet: '', parent: 'embauchedepart', cle: 'rh/embauches', icone: 'achat', couleur: 'vert', visible: function () { return !!(AMX.embauches && AMX.embauches.peutVoir()); }, ouvrir: 'Commencer ou suivre une embauche', desc: 'Commencer le processus d\'embauche : la fiche, l\'approbation du DG, puis la RH envoie les documents à signer. Chaque dossier a sa ligne d\'avancement.', compteur: function () { return AMX.embauches ? AMX.embauches.compteur() : ''; } },   /* 7 nov. : embauches.js, Embauches.gs */
      { id: 'departs', titre: 'Départ', de: 'departs', onglet: '', parent: 'embauchedepart', cle: 'rh/departs', icone: 'alerte', couleur: 'rouge', ouvrir: 'Commencer ou suivre un départ', visible: function () { return !!(AMX.departs && AMX.departs.peutVoir()); }, desc: 'Un employé quitte : la fiche de départ, le DG l\'approuve, la RH fait la dernière paie, le relevé d\'emploi et retire les accès.', compteur: function () { return AMX.departs ? AMX.departs.compteur() : ''; } },   /* 8 nov. : departs.js, Departs.gs */
      { id: 'reference', titre: 'Documents de référence', de: 'reference', onglet: '', parent: 'ressources', cle: 'rh/reference', icone: 'achat', couleur: 'bleu', visible: function () { return !!(AMX.reference && AMX.reference.peutVoir()); }, desc: 'Le Manuel de l\'employé, les lettres d\'offre, les formulaires et la santé et sécurité, rangés par sujet.' },   /* 8 nov. : reference.js, RhReference.gs */
      { id: 'employes', titre: 'Dossiers des employés', de: 'employes', onglet: '', parent: 'ressources', cle: 'rh/employes', icone: 'admin', couleur: 'bleu', desc: 'Le dossier de chaque employé par concession : emploi, coordonnées, contacts d\'urgence ; le NAS reste dans un fichier privé.' },
      { id: 'documents', titre: 'Documents à signer', de: 'rh', onglet: '', parent: 'ressources', cle: 'rh/rh', icone: 'achat', couleur: 'vert', desc: 'Politiques, lettres et formulaires envoyés aux nouveaux employés ; signature électronique, dossier envoyé à la paie.', compteur: function () { return AMX.rh ? AMX.rh.compteur() : ''; } },   /* 7 nov. : rh.js, PortailRH.gs */
      { id: 'sst', titre: 'Santé et sécurité', de: 'sst', onglet: '', parent: 'ressources', cle: 'rh/sst', icone: 'alerte', couleur: 'ambre', visible: function () { return !!(AMX.sst && AMX.sst.peutGerer() && AMX.rhVolet('sst')); },
        desc: 'Le registre des accidents, des premiers soins et des situations dangereuses, et la bibliothèque des documents.', compteur: function () { return AMX.sst ? AMX.sst.compteur() : ''; } },
      { id: 'urgences', titre: 'Contacts d\'urgence', de: 'rhurgences', onglet: '', parent: 'ressources', cle: 'rh/urgences', icone: 'alerte', couleur: 'rouge', ouvrir: 'Voir les contacts d\'urgence',
        visible: function () { return !!AMX.rhNiveau(); }, desc: 'Qui appeler si un employé a un accident ou un malaise : ses contacts d\'urgence, par concession.' },   /* 17 nov. : rh-acces.js */
      { id: 'acces', titre: 'Accès RH', de: 'rhacces', onglet: '', parent: 'ressources', cle: 'rh/acces', icone: 'cadenas', couleur: 'gris', ouvrir: 'Qui a accès',
        visible: function () { return AMX.rhNiveau() === 'complet'; }, desc: 'Donner ou retirer le droit « Ressources humaines » (embauche et contacts d\'urgence) et ouvrir des volets aux DG et directeurs.' }   /* 17 nov. : rh-acces.js */
    ] },
    /* 3 déc. (Maxime : « on fait un nouvel onglet pour comptabilité où on va mettre recevable manufacturier, séparé en flotte et
       détail ») : comptabilite.js, Recevables.gs. Comptabilité, direction et administrateurs (AMX.recevables.peutVoir). */
    { id: 'compta', titre: 'Comptabilité', court: 'Compta', icone: 'resultat', ordre: 47, onglets: [
      { id: 'menu', titre: 'Comptabilité', hub: true, racine: true, icone: 'resultat', desc: 'Ce que les manufacturiers nous doivent : les primes et les incitatifs refusés, en attente ou à réclamer, par concession.' },
      /* 7 déc. (Maxime : « mettre Résultat et KPI dans Comptabilité ») : clés de rôle gardées (vente/resultats, vente/kpi). */
      { id: 'resultats', titre: 'Résultats', de: 'resultat', cle: 'vente/resultats', icone: 'resultat', couleur: 'sarcelle', desc: 'Les profits par période : É.-U., wholesale Canada et neufs, lus dans les Livres des ventes.', vues: [{ id: 'us', titre: 'É.-U.' }, { id: 'can', titre: 'Wholesale Canada' }, { id: 'neuf', titre: 'Neufs' }] },
      { id: 'kpi', titre: 'KPI', de: 'kpi', cle: 'vente/kpi', icone: 'resultat', couleur: 'ambre', desc: 'Le tableau de bord du Groupe : le réel contre le budget, l\'année précédente et le composite.', vues: [{ id: 'sommaire', titre: 'Sommaire' }, { id: 'indicateurs', titre: 'Indicateurs' }, { id: 'departements', titre: 'Départements' }] },   /* 22 oct. : le tableau de bord KPI du Groupe (Réalisés et états financiers lus dans les Drive partagés, kpi.js) */
      { id: 'recevables', titre: 'Recevables manufacturier', de: 'recevables', onglet: '', icone: 'resultat', couleur: 'rouge', ouvrir: 'Voir les refus à régler',
        desc: 'Les primes PARC (flotte) et les incitatifs au détail refusés par GM et pas encore payés, classés par type de refus, avec ce qu\'il faut faire. En rouge : plus de 30 jours.',
        visible: function () { return !!(AMX.recevables && AMX.recevables.peutVoir()); },
        vues: [{ id: 'flotte', titre: 'Flotte' }, { id: 'detail', titre: 'Détail' }, { id: 'autres', titre: 'Autres rapports' }] }
    ] },
    { id: 'outils', titre: 'Outils', icone: 'outils', ordre: 50, onglets: [
      { id: 'menu', titre: 'Outils', hub: true, racine: true, icone: 'outils', desc: 'Les imports des portails, les opportunités d\'achat, les audits et les comptes.' },
      /* 3 nov. (Maxime : « regroupe dans un onglet que tu appelles Import l'onglet eBlock, OpenLane, CARFAX et D2C ») : une
         page de choix ; « État des imports » (rouge = à faire) en premier. CARFAX n'a plus de page : l'API le lit seule. */
      { id: 'import', titre: 'Import', hub: true, icone: 'telecharger', couleur: 'vert', desc: 'Les imports des portails et des fichiers, par concession : ce qui est à jour, ce qui reste à faire.', compteur: function () { return AMX.importsEtat ? AMX.importsEtat.compteur() : ''; } },
      { id: 'imports', titre: 'État des imports', de: 'outils', onglet: 'imports', parent: 'import', icone: 'ok', couleur: 'vert', desc: 'Chaque import par concession, en vert ou en rouge, avec la marche à suivre et les favoris.', compteur: function () { return AMX.importsEtat ? AMX.importsEtat.compteur() : ''; } },   /* 27 oct. : tous les imports, par concession, rouge = à faire (imports.js) */
      { id: 'eblock', titre: 'Fiches eBlock', de: 'outils', onglet: 'eblock', parent: 'import', icone: 'voiture', couleur: 'bleu', desc: 'Les fiches descriptives des achats eBlock : rapport d\'état, dommages, photos.' },
      { id: 'openlane', titre: 'Valeurs OpenLane', de: 'outils', onglet: 'openlane', parent: 'import', icone: 'resultat', couleur: 'violet', desc: 'Les ventes et la prévision de gros OpenLane pour nos véhicules.' },
      { id: 'd2c', titre: 'Import D2C', de: 'outils', onglet: 'd2c', parent: 'import', icone: 'rafraichir', couleur: 'sarcelle', desc: 'L\'inventaire que D2C Media reçoit du DMS : neufs, occasions, km et CARFAX.' },
      { id: 'hawks', titre: 'Importation Hawks', de: 'outils', onglet: 'hawks', parent: 'import', icone: 'telecharger', couleur: 'orange', desc: 'Les données d\'EasyDeal de Hawkesbury et la comparaison avec CDK.', visible: function () { return !!(AMX.importHawks && AMX.importHawks.voit()); } },   /* 21 déc. : import-hawks.js */
      /* 4 nov. (Maxime : « il faut que l'onglet liste et audit et vérification excel soit ensemble dans outils et on peut
         l'appeler audit ») : une page de choix. « Listes et audits » quitte Inventaire mais garde sa clé de rôle
         « inventaire/listes » (`cle`) : mêmes droits sur le site, dans l'app (Audit) et au serveur (Onglets.gs). */
      { id: 'audit', titre: 'Audit', hub: true, icone: 'scan', couleur: 'violet', desc: 'Vérifier où sont les véhicules : une liste déposée (prêteur, plan de financement) ou un fichier Excel comparé aux registres.' },
      { id: 'listes', titre: 'Listes et audits', de: 'listes', onglet: '', parent: 'audit', cle: 'inventaire/listes', icone: 'achat', couleur: 'vert', desc: 'Déposer une liste (PDF, Excel, CSV) : ScanAutomax dit où est chaque véhicule. L\'audit sur le terrain se fait dans l\'app.' },   /* 22 oct. : listes.js */
      { id: 'verification', titre: 'Vérification Excel', de: 'outils', onglet: 'verification', parent: 'audit', icone: 'ok', couleur: 'bleu', desc: 'Comparer un fichier Excel (DMS, transporteur…) aux registres : ce qui manque d\'un côté ou de l\'autre.' },
      { id: 'admin', titre: 'Comptes et droits', de: 'admin', onglet: '', icone: 'admin', couleur: 'sarcelle', desc: 'Les comptes, les rôles, les droits, les onglets et les réglages.' }
    ] },
    { id: 'aide', titre: 'Aide', icone: 'aide', ordre: 60, onglets: [{ de: 'aide', tous: true }, { id: 'sst', titre: 'Santé et sécurité', de: 'sst', onglet: '' }] }   /* 7 nov. : la bibliothèque SST pour tous (sst.js) */
  ];
  var TRAD = {};            // 'source/onglet' → { section, onglet, vue }
  AMX.sources = {};         // sections sources absorbées par les tuiles (id → définition d'origine)
  AMX.TUILES = TUILES;

  function ongletSource(src, id) { return ((src && src.onglets) || []).filter(function (o) { return o.id === id; })[0] || null; }
  function ongletVisible(src, id) { if (!src || (src.visible && !src.visible())) return false; var o = id ? ongletSource(src, id) : null; return o ? (!o.visible || o.visible()) : true; }
  function compteurSource(src, id) { var o = ongletSource(src, id); if (!o || !o.compteur) return ''; try { return o.compteur(); } catch (e) { return ''; } }
  /* La source et l'onglet de source derrière une vue (la vue peut avoir sa propre source, ex. Équité › Importer). */
  function sourceDeVue(o, v) { return { de: (v && v.de) || o.de, onglet: v ? (v.de ? v.onglet : v.id) : (o.onglet || '') }; }
  /* 6 nov. : une vue `cachee` (Équité › Importer le portefeuille) s'ouvre par son adresse (menu Actions de la page) mais ne
     paraît ni dans la barre des vues ni sur la tuile ; avecCachees = la compter quand même (adresse, droits). */
  function vuesVisibles(o, avecCachees) {
    return (o.vues || []).filter(function (v) {
      if (v.cachee && !avecCachees) return false;
      if (v.visible && !v.visible()) return false;
      var s = sourceDeVue(o, v); if (!s.de) return true;
      return ongletVisible(AMX.sources[s.de] || AMX.sections[s.de], s.onglet);
    });
  }
  /* Vue courante d'un onglet à vues : l'adresse (?vue=), sinon la dernière choisie sur cet appareil, sinon la première. */
  function vueCourante(tuile, o, params) {
    var vis = vuesVisibles(o); if (!vis.length) return '';
    var demandee = String((params && params.vue) || '');
    if (vuesVisibles(o, true).some(function (v) { return v.id === demandee; })) return demandee;
    /* 19 nov. (S996E9717E2, S75FE5AAEE4) : un onglet `vueFixe` (Livre des ventes) s'ouvre toujours sur sa première vue —
       deux directeurs restaient pris sur « Commandes vendues », retenue d'une visite d'avant. */
    if (!o.vueFixe) {
      var memo = String(AMX.memo.lire('vue_' + tuile.id + '_' + o.id, '') || '');
      if (vis.some(function (v) { return v.id === memo; })) return memo;
    }
    return vis[0].id;
  }
  /* 3 nov. 2026 — onglets par rôle (Maxime : « oui c'est bon », tableau proposé le même jour). Le rôle décide des onglets
     montrés ; Admin › Comptes et droits › « Onglets du portail » permet, par compte, de montrer un onglet caché ou de cacher
     un onglet montré (p.ongletsPerso = { 'tuile/onglet': true | false }). Le serveur envoie la même règle
     (Onglets.gs ONG_CACHES_ROLE_ → p.ongletsCaches) et refuse les lectures des onglets cachés (RoutesAjout.gs) ; la table
     ci-dessous ne sert que si le serveur n'est pas encore à jour. « tuile/* » = tous les onglets de la tuile. Les autres
     rôles (direction, gestionnaire, admin, propriétaire) n'ont rien de caché par le rôle : leurs droits décident. */
  var ONGLETS_CACHES_ROLE = {
    vendeur: ['vente/offres', 'vente/envente', 'vente/acheteurs', 'inventaire/analyse', 'inventaire/marcheregion', 'inventaire/achat', 'inventaire/listes', 'inventaire/rapportsocc', 'inventaire/transports', 'relance/portefeuille', 'service/rendezvous', 'service/texto', 'marketing/*', 'outils/*'],
    bdc: ['vente/offres', 'vente/envente', 'vente/acheteurs', 'vente/echanges', 'inventaire/analyse', 'inventaire/marcheregion', 'inventaire/achat', 'inventaire/listes', 'inventaire/rapportsocc', 'inventaire/transports', 'service/suivi', 'service/texto', 'marketing/*', 'outils/*'],
    service: ['vente/ventes', 'vente/recherche', 'vente/offres', 'vente/envente', 'vente/acheteurs', 'vente/echanges', 'inventaire/neufs', 'inventaire/analyse', 'inventaire/marcheregion', 'inventaire/achat', 'inventaire/evaluations', 'inventaire/listes', 'inventaire/rapportsocc', 'inventaire/transports', 'relance/equite', 'relance/portefeuille', 'relance/leads', 'marketing/*', 'outils/*'],
    marketing: ['vente/ventes', 'vente/recherche', 'vente/offres', 'vente/envente', 'vente/acheteurs', 'vente/echanges', 'inventaire/analyse', 'inventaire/marcheregion', 'inventaire/achat', 'inventaire/evaluations', 'inventaire/listes', 'inventaire/rapportsocc', 'inventaire/transports', 'relance/equite', 'relance/portefeuille', 'service/rendezvous', 'service/texto', 'outils/*'],
    utilisateur: ['vente/ventes', 'vente/recherche', 'vente/offres', 'vente/envente', 'vente/acheteurs', 'vente/echanges', 'inventaire/analyse', 'inventaire/marcheregion', 'inventaire/rapportsocc', 'inventaire/evaluations', 'inventaire/transports', 'relance/equite', 'relance/portefeuille', 'relance/leads', 'relance/avis', 'service/rendezvous', 'service/texto', 'marketing/*', 'outils/*'],
    rh: ['vente/*', 'inventaire/*', 'relance/*', 'marketing/*', 'service/*', 'outils/*'],   /* 7 nov. : rôle « Ressources humaines » — la tuile Ressources humaines et l'Aide seulement */
    evaluateur: ['vente/*', 'relance/*', 'marketing/*', 'service/*'],   /* 9 nov. : rôle « Évaluateur » — inventaire, évaluations, analyse, outils */
    locationbmw: ['vente/*', 'relance/*', 'marketing/*', 'service/*', 'outils/*', 'rh/*', 'aide/suggestions', 'inventaire/neufs', 'inventaire/usage', 'inventaire/analyse', 'inventaire/marcheregion', 'inventaire/achat', 'inventaire/rapportsocc', 'inventaire/evaluations', 'inventaire/transports', 'inventaire/listes', 'inventaire/soumissions']   /* 11 nov. : rôle « Location BMW seulement » (dirigeant de BMW) — Inventaire › Occasion › Location BMW et le guide de l'Aide ; même liste que Onglets.gs */
  };
  AMX.ONGLETS_CACHES_ROLE = ONGLETS_CACHES_ROLE;
  function cleDansListe(liste, cle) {
    return (liste || []).some(function (k) { k = String(k || ''); return k === cle || (k.slice(-2) === '/*' && cle.indexOf(k.slice(0, -1)) === 0); });
  }
  /* Les onglets que le rôle cache (liste du serveur, sinon la table ci-dessus). */
  AMX.ongletsCachesRole = function (role) {
    var p = AMX.session.perms || {};
    if (role === undefined && Array.isArray(p.ongletsCaches)) return p.ongletsCaches.slice();
    var r = String(role !== undefined ? role : (AMX.session.role || p.role || '')).toLowerCase();
    return (ONGLETS_CACHES_ROLE[r] || []).slice();
  };
  /* Vrai si l'onglet 'tuile/onglet' est caché pour la personne connectée (ou pour `role` + `perso` donnés : Admin). */
  AMX.ongletCache = function (cle, role, perso) {
    var p = AMX.session.perms || {};
    perso = perso || (role === undefined ? (p.ongletsPerso || {}) : {});
    if (perso[cle] === true) return false;
    if (perso[cle] === false) return true;
    return cleDansListe(AMX.ongletsCachesRole(role), cle);
  };
  /* 17 nov. (Frédéric Beauvais, S07A013B13B) : le niveau RH du compte — 'complet' (rôle Ressources humaines, propriétaires),
     'dg' (directeur général), 'limite' (un autre compte à qui la RH a donné le droit « Ressources humaines » : embauche et contacts
     d'urgence), '' (aucun). Le serveur le donne (perms.rhNiveau, RhAcces.gs) ; repli d'après le rôle pour un script d'avant. */
  AMX.rhNiveau = function () {
    var p = (AMX.session && AMX.session.perms) || {}, r = p.role || '';
    if (!r || r === 'inactif' || r === 'web') return '';
    if (p.rhNiveau !== undefined) return p.rhNiveau || '';
    if (r === 'rh' || r === 'proprietaire') return 'complet';
    if (r === 'admin') return 'dg';
    return p.rh === true ? 'limite' : '';
  };
  /* Un volet du module RH (departs, reference, employes, sst) que la RH a ouvert aux DG et directeurs. */
  AMX.rhVolet = function (v) {
    var n = AMX.rhNiveau(); if (n === 'complet') return true; if (!n) return false;
    if (v === 'employes' && n !== 'dg') return false;
    var vol = ((AMX.session && AMX.session.perms) || {}).rhVolets || {};
    return vol[v] === true;
  };
  /* Un onglet est-il offert à la personne ? (le rôle, puis la page elle-même) — pour cacher un bouton qui y mène. */
  AMX.voitOnglet = function (tuile, onglet) {
    var s = AMX.sections[tuile]; if (!s || !s.tuile) return true;
    var o = (s.onglets || []).filter(function (x) { return x.id === onglet; })[0];
    if (!o) {   /* 7 déc. : un onglet déplacé dans une autre tuile garde sa clé (« outils/opportunites ») */
      var cle = tuile + '/' + onglet;
      Object.keys(AMX.sections).some(function (k) { var t = AMX.sections[k]; if (!t || !t.tuile) return false; o = (t.onglets || []).filter(function (x) { return x.cle === cle; })[0]; return !!o; });
    }
    return o ? o.visible() : false;
  };
  /* Les onglets d'une tuile qui paraissent dans les menus (sous-barre, barre de gauche, Accueil) : visibles, pas les
     pages rangées dans un onglet « page de choix » (parent), pas ceux qui ont leur propre entrée (horsMenu, ex. LMB). */
  AMX.ongletsMenu = function (sec) {
    var haut = ((sec && sec.onglets) || []).filter(function (o) { return (!o.visible || o.visible()) && !o.parent && !(o.horsMenu && o.horsMenu()); });
    /* 8 nov. : une tuile qui s'ouvre sur sa page de grosses tuiles (onglet `racine`) : les menus listent les pages de
       cette page de choix (la tuile elle-même y mène). */
    if (haut.length === 1 && haut[0].racine && haut[0].enfants) return haut[0].enfants();
    return haut;
  };
  /* La page de grosses tuiles d'une tuile (onglet `racine`), ou null. */
  AMX.racineTuile = function (sec) {
    return ((sec && sec.onglets) || []).filter(function (o) { return o.racine && (!o.visible || o.visible()); })[0] || null;
  };
  /* Vrai si l'onglet `ong` est `id` ou rangé (sur un ou plusieurs niveaux) sous l'onglet `id`. */
  function sousOnglet(onglets, ong, id) {
    var x = ong, n = 0;
    while (x && n++ < 6) {
      if (x.id === id) return true;
      var p = x.parent; x = p ? (onglets || []).filter(function (y) { return y.id === p; })[0] : null;
    }
    return false;
  }
  AMX.sousOnglet = sousOnglet;
  function definirTuile(t) {
    var onglets = [];
    t.onglets.forEach(function (o) {
      if (o.tous) {   /* tous les onglets de la source, tels quels (Aide) */
        var src = AMX.sources[o.de] || AMX.sections[o.de];
        ((src && src.onglets) || []).forEach(function (so) { onglets.push({ id: so.id, titre: so.titre, de: o.de, onglet: so.id }); });
      } else onglets.push(o);
    });
    /* 8 nov. : la page de grosses tuiles de la tuile (`racine`) prend sous elle tous les onglets qui n'ont pas de parent. */
    var racine = onglets.filter(function (o) { return o.racine; })[0];
    if (racine) onglets.forEach(function (o) { if (o !== racine && !o.parent) o.parent = racine.id; });
    var def = { id: t.id, titre: t.titre, court: t.court, icone: t.icone, ordre: t.ordre, tuile: true };
    def.onglets = onglets.map(function (o) {
      var src = function () { return o.de ? (AMX.sources[o.de] || AMX.sections[o.de]) : null; };
      var cle = o.cle || (t.id + '/' + (o.id || ''));   /* `cle` : clé de rôle gardée par une page qui a changé de tuile */
      var enfants = function () { return def.onglets.filter(function (e) { return e.parent === o.id; }); };
      return {
        id: o.id, titre: o.titre, de: o.de, onglet: o.onglet, fixes: o.fixes, vues: o.vues, vueFixe: o.vueFixe, monter: o.monter,
        hub: !!o.hub, racine: !!o.racine, parent: o.parent || '', icone: o.icone, couleur: o.couleur, ouvrir: o.ouvrir || '', cle: cle,
        desc: function () { try { return typeof o.desc === 'function' ? o.desc() : (o.desc || ''); } catch (e) { return ''; } },
        horsMenu: function () { try { return !!(o.horsMenu && o.horsMenu()); } catch (e) { return false; } },
        enfants: o.hub ? function () { return enfants().filter(function (e) { return e.visible() && !e.horsMenu(); }); } : null,   /* 8 nov. : sans les pages qui ont leur propre entrée (LMB, Échanges) */
        visible: function () {
          if (o.hub) return enfants().some(function (e) { return e.visible() && !e.horsMenu(); });   /* une page de choix vit de ses tuiles */
          if (AMX.ongletCache(cle)) return false;
          if (o.visible && !o.visible()) return false;
          if (o.vues) return vuesVisibles(o).length > 0;
          return o.de ? ongletVisible(src(), o.onglet) : true;
        },
        compteur: function () {
          if (o.compteur) { try { return o.compteur(); } catch (e) { return ''; } }
          if (o.hub) { var n = ''; enfants().some(function (e) { if (!e.visible()) return false; var c = e.compteur(); if (c !== '' && c !== null && c !== undefined) { n = c; return true; } return false; }); return n; }
          if (o.vues) { var n2 = ''; vuesVisibles(o).some(function (v) { var s = sourceDeVue(o, v); var c = s.de ? compteurSource(AMX.sources[s.de] || AMX.sections[s.de], s.onglet) : ''; if (c !== '' && c !== null && c !== undefined) { n2 = c; return true; } return false; }); return n2; }
          return o.de ? compteurSource(src(), o.onglet) : '';
        }
      };
    });
    def.visible = function () { return def.onglets.some(function (o) { return o.visible(); }); };
    def.monter = function (conteneur, ctx) { return new Tuile(def, conteneur, ctx); };
    return def;
  }
  /* 3 nov. — la page d'un onglet « page de choix » (hub) : une grosse tuile par page, son titre, ce qu'on y fait, son
     compteur et ses vues ; rien d'autre. Les pages s'ouvrent au clic. */
  /* 8 nov. : une page de choix peut être rangée dans une autre (Ressources humaines › Embauche et départ) : la racine
     d'un onglet est sa page de choix du haut (celle des menus). */
  function racineOnglet(onglets, o) {
    var x = o, n = 0;
    while (x && x.parent && n++ < 5) { var p = (onglets || []).filter(function (y) { return y.id === x.parent; })[0]; if (!p) break; x = p; }
    return x || o;
  }
  AMX.racineOnglet = racineOnglet;
  function PageChoix(tuile, o, conteneur) { this.tuile = tuile; this.o = o; this.el = conteneur; this.rendre(); }
  PageChoix.prototype.rendre = function () {
    var self = this, t = this.tuile, o = this.o;
    AMX.vider(this.el);
    var liste = o.enfants ? o.enfants() : [];
    var tuiles = h('div.hub-tuiles' + (liste.length === 4 ? '.quatre' : '') + (liste.length <= 2 ? '.deux.grandes' : ''));   /* 8 nov. : deux pages = deux très grosses tuiles */
    liste.forEach(function (e) {
      /* 17 nov. : une page de choix qui n'a qu'une page pour ce compte (ex. Embauche et départ quand les départs sont fermés) :
         la tuile mène directement à cette page. */
      if (e.hub && e.enfants) { var seuls = e.enfants(); if (seuls.length === 1) e = seuls[0]; }
      var c = ''; try { c = e.compteur(); } catch (er) {}
      var vues = e.vues ? vuesVisibles(e) : [];
      tuiles.appendChild(h('a.hub-tuile.' + (e.couleur || 'gris'), { href: AMX.lien(t.id, e.id), 'data-onglet': e.id }, [
        h('div.haut', [h('span.ic', { html: ICONES[e.icone] || ICONES[t.icone] || ICONES.chevron }), h('h2', { text: e.titre }),
          (c !== '' && c !== null && c !== undefined) ? h('span.n', { text: String(c), title: 'À voir' }) : null]),
        h('p', { text: e.desc() }),
        vues.length > 1 ? h('div.vues-tuile', vues.map(function (v) {
          return h('a', { href: AMX.lien(t.id, e.id, { vue: v.id }), onclick: function (ev) { ev.stopPropagation(); } }, v.titre);
        })) : h('span.ouvrir', [h('span', { text: e.ouvrir || 'Ouvrir' }), h('span', { html: ICONES.chevron })])
      ]));
    });
    this.el.appendChild(h('div.page.hub-page', [
      h('div.entete-page', [h('div', [h('h1', { text: o.titre }), o.desc() ? h('div.sous', { text: o.desc() }) : null])]),
      liste.length ? tuiles : h('div.etat-vide', [h('p', 'Aucune page ici pour votre compte.')])
    ]));
  };
  PageChoix.prototype.naviguer = function () { this.rendre(); };
  PageChoix.prototype.rafraichir = function () { this.rendre(); };
  /* L'instance d'une tuile : monte la page de la source derrière l'onglet (et la vue) demandés, change de page quand
     l'onglet mène à une autre source, sinon délègue naviguer() à la page en place. Une page rangée dans un onglet « page de
     choix » a, au-dessus d'elle, le chemin de retour et les pages sœurs (`fil`). */
  function Tuile(def, conteneur, ctx) { this.def = def; this.conteneur = conteneur; this.enfant = null; this.cle = ''; this.fil = null; this.monterEnfant(ctx); }
  Tuile.prototype.resoudre = function (ctx) {
    var o = this.def.onglets.filter(function (x) { return x.id === ctx.onglet; })[0] || this.def.onglets[0];
    var params = {}; Object.keys(ctx.params || {}).forEach(function (k) { if (k !== 'vue') params[k] = ctx.params[k]; });
    if (o.hub) { var def = this.def; return { onglet: o, vue: '', source: null, ongletSource: '', params: params, cle: 'hub:' + o.id, monter: function (c) { return new PageChoix(def, o, c); } }; }
    var vue = o.vues ? vueCourante(this.def, o, ctx.params) : '';
    if (vue) AMX.memo.ecrire('vue_' + this.def.id + '_' + o.id, vue);
    var v = o.vues ? o.vues.filter(function (x) { return x.id === vue; })[0] : null;
    var s = sourceDeVue(o, v);
    if (o.fixes) Object.keys(o.fixes).forEach(function (k) { params[k] = o.fixes[k]; });
    var propre = v ? !v.de && !!o.monter : !!o.monter;   /* page propre à la tuile (ex. Relance › Équité › Clients) */
    return { onglet: o, vue: vue, source: propre ? null : (AMX.sources[s.de] || AMX.sections[s.de]), ongletSource: propre ? vue : s.onglet, params: params, cle: propre ? 'propre:' + o.id : 'source:' + s.de, monter: propre ? o.monter : null };
  };
  Tuile.prototype.dessinerFil = function (o) {
    var t = this.def, fil = this.fil; if (!fil) return;
    AMX.vider(fil);
    var parent = o && o.parent ? t.onglets.filter(function (x) { return x.id === o.parent; })[0] : null;
    var soeurs = parent && parent.enfants ? parent.enfants() : [];
    if (soeurs.length < 2) { fil.hidden = true; return; }   /* seule page offerte : pas de choix à refaire */
    fil.hidden = false;
    fil.appendChild(h('a.hub-retour', { href: AMX.lien(t.id, parent.id), title: 'Revenir aux grosses tuiles : ' + parent.titre }, [h('span', { html: ICONES.chevron }), h('span', { text: parent.titre })]));
    /* 9 déc. (Maxime : « est-ce qu'on a besoin de voir les sous-menus en haut ? ») : plus de longue rangée d'onglets ;
       la page où l'on est, et un menu pour passer à une page voisine sans revenir aux tuiles. */
    fil.appendChild(AMX.menuActions(soeurs.map(function (e) {
      var ici = e.id === o.id;
      return { texte: e.titre, icone: '<span class="pg-coche">' + (ici ? '✓' : '') + '</span>', action: function () { if (!ici) location.hash = AMX.lien(t.id, e.id); } };
    }), { texte: o.titre, titre: 'Changer de page dans ' + parent.titre }));
    this.majNav();
  };
  Tuile.prototype.majNav = function () { if (this.navEl) this.navEl.hidden = (!this.fil || this.fil.hidden) && (!this.vuesEl || this.vuesEl.hidden); };
  /* 19 nov. : les vues d'une page (Liste · Commandes vendues · Exclues · Refusées · Récapitulatif) sont DANS la page, sous le
     fil, en onglets bien visibles — avant, elles étaient au bout de la sous-barre du haut, loin de la page, et deux directeurs
     ne les ont jamais vues. Les paramètres de l'adresse sont gardés d'une vue à l'autre, comme avant. */
  Tuile.prototype.dessinerVues = function (o, vue, params) {
    var z = this.vuesEl; if (!z) return;
    if (o !== undefined) { this.vuesDe = o; this.vueIci = vue; this.vuesParams = params || {}; }
    o = this.vuesDe; vue = this.vueIci; params = this.vuesParams || {};
    AMX.vider(z);
    var t = this.def, vis = o && o.vues ? vuesVisibles(o) : [];
    if (vis.length < 2) { z.hidden = true; this.majNav(); return; }
    z.hidden = false; z.setAttribute('aria-label', 'Vues de ' + o.titre);
    var rang = h('div.vues-page-rang', { role: 'tablist' });
    /* 14 déc. (v612, option I choisie par Maxime) : au plus 3 vues en boutons ; les autres dans « Plus ». */
    var montrees = vis.length <= 3 ? vis : vis.filter(function (v, i) { return i < 2 || v.id === vue; });
    var autres = vis.filter(function (v) { return montrees.indexOf(v) < 0; });
    var lienVue = function (v) { var p = {}; Object.keys(params).forEach(function (k) { if (k !== 'vue') p[k] = params[k]; }); p.vue = v.id; return AMX.lien(t.id, o.id, p); };
    montrees.forEach(function (v) {
      var s = sourceDeVue(o, v), c = s.de ? compteurSource(AMX.sources[s.de] || AMX.sections[s.de], s.onglet) : '';
      var ici = v.id === vue;
      rang.appendChild(h('a' + (ici ? '.actif' : ''), { href: lienVue(v), 'data-vue': v.id, role: 'tab', 'aria-selected': ici ? 'true' : 'false' },
        [h('span', { text: v.titre }), (c !== '' && c !== null && c !== undefined) ? h('span.compteur', { text: String(c) }) : null]));
    });
    if (autres.length) rang.appendChild(h('span.vues-plus', [AMX.menuActions(autres.map(function (v) {
      return { texte: v.titre, action: function () { location.hash = lienVue(v); } };
    }), { texte: 'Plus', titre: 'Autres vues de ' + o.titre })]));
    z.appendChild(rang);
    this.majNav();
  };
  Tuile.prototype.monterEnfant = function (ctx) {
    var r = this.resoudre(ctx);
    if (this.enfant && this.enfant.demonter) { try { this.enfant.demonter(); } catch (e) {} }
    AMX.vider(this.conteneur);
    this.cle = r.cle;
    this.fil = h('nav.hub-fil', { 'aria-label': 'Pages de ' + (r.onglet.parent || this.def.titre) });
    this.vuesEl = h('nav.vues-page');
    this.navEl = h('div.page-nav', [this.fil, this.vuesEl]);   /* 9 déc. : retour, page et vues sur une seule rangée */
    this.conteneur.appendChild(this.navEl);
    var corps = h('div.tuile-corps');
    this.conteneur.appendChild(corps);
    this.dessinerFil(r.onglet);
    this.dessinerVues(r.onglet, r.vue, ctx.params);
    var sous = { onglet: r.ongletSource, params: r.params };
    this.enfant = (r.monter ? r.monter(corps, sous) : (r.source ? r.source.monter(corps, sous) : null)) || {};
  };
  Tuile.prototype.naviguer = function (ctx) {
    var r = this.resoudre(ctx);
    if (r.cle !== this.cle || !this.enfant || !this.enfant.naviguer) { this.monterEnfant(ctx); return; }
    this.dessinerFil(r.onglet);
    this.dessinerVues(r.onglet, r.vue, ctx.params);
    this.enfant.naviguer({ onglet: r.ongletSource, params: r.params });
  };
  Tuile.prototype.rafraichir = function () {
    if (this.enfant && this.enfant instanceof PageChoix) this.enfant.rafraichir();
    else if (courante.onglet) { this.dessinerFil(courante.onglet); this.dessinerVues(); }
  };
  Tuile.prototype.demonter = function () { if (this.enfant && this.enfant.demonter) { try { this.enfant.demonter(); } catch (e) {} } this.enfant = null; };

  function appliquerTuiles() {
    if (appliquerTuiles.fait) return; appliquerTuiles.fait = true;
    // 1. Les sources absorbées quittent la barre (gardées dans AMX.sources et AMX.sections pour leurs visible() et liens).
    TUILES.forEach(function (t) { t.onglets.forEach(function (o) {
      var ids = [o.de].concat((o.vues || []).map(function (v) { return v.de; })).filter(Boolean);
      ids.forEach(function (id) { if (AMX.sections[id] && !AMX.sources[id]) { AMX.sources[id] = AMX.sections[id]; AMX.sections[id].absorbee = true; } });
    }); });
    // 2. Les tuiles prennent place (une tuile peut porter l'id d'une source : Inventaire, Service, Outils, Aide).
    TUILES.forEach(function (t) { AMX.sections[t.id] = definirTuile(t); });
    // 3. Table de traduction des anciennes adresses. Un onglet « fixes » (page en mode spécial) ne traduit rien.
    TUILES.forEach(function (t) { AMX.sections[t.id].onglets.forEach(function (o) {
      if (o.fixes) return;
      if (o.vues) { o.vues.forEach(function (v) { var s = sourceDeVue(o, v); if (!s.de) return; var cle = s.de + '/' + s.onglet; if (!TRAD[cle]) TRAD[cle] = { section: t.id, onglet: o.id, vue: v.id }; }); return; }
      if (!o.de) return;
      var cle = o.de + '/' + (o.onglet || ''); if (!TRAD[cle]) TRAD[cle] = { section: t.id, onglet: o.id };
      if (!o.onglet && !TRAD[o.de + '/*']) TRAD[o.de + '/*'] = { section: t.id, onglet: o.id };
    }); });
  }
  /* L'adresse d'une ancienne section / d'un ancien onglet dans les tuiles ; null si rien à changer. */
  AMX.traduire = function (section, onglet, params) {
    if (!appliquerTuiles.fait) return null;
    /* 8 nov. : une adresse qui nomme déjà un onglet de tuile n'est jamais traduite (la tuile « rh » porte le même nom que la
       source rh.js : #/rh/embauches menait à « Documents à signer »). */
    var tu = AMX.sections[section];
    if (onglet && tu && tu.tuile && (tu.onglets || []).some(function (o) { return o.id === onglet; })) return null;
    /* 8 nov. : « #/rh » (le menu de la tuile, sans onglet) n'est pas l'ancienne page rh.js : le routeur choisit l'onglet
       de départ de la tuile (sa page de choix). */
    if (!onglet && tu && tu.tuile) return null;
    var t = TRAD[section + '/' + (onglet || '')] || TRAD[section + '/*'];
    if (!t && AMX.sources[section] && !(AMX.sections[section] && AMX.sections[section].tuile)) {   /* onglet inconnu d'une source absorbée : son premier onglet */
      var pre = section + '/'; Object.keys(TRAD).some(function (k) { if (k.indexOf(pre) === 0) { t = TRAD[k]; return true; } return false; });
    }
    if (!t) return null;
    var p = {}; Object.keys(params || {}).forEach(function (k) { p[k] = params[k]; });
    if (t.vue) p.vue = t.vue;
    if (t.section === section && t.onglet === (onglet || '') && !t.vue) return null;
    return { section: t.section, onglet: t.onglet, params: p };
  };

  /* 3 nov. : une ancienne section (source) est-elle offerte à la personne ? Sa page elle-même, puis l'onglet de tuile qui la
     montre (le rôle peut le cacher, Admin peut le rendre). Sans onglet : vrai si au moins un de ses onglets est offert. */
  AMX.voitSource = function (src, onglet) {
    var x = AMX.sources[src] || AMX.sections[src];
    if (!x || (x.visible && !x.visible())) return false;
    if (!appliquerTuiles.fait) return true;
    var offert = function (t) {
      if (!t || !AMX.voitOnglet(t.section, t.onglet)) return false;
      if (!t.vue) return true;
      var sec = AMX.sections[t.section], o = sec && (sec.onglets || []).filter(function (y) { return y.id === t.onglet; })[0];
      return !o || !o.vues || vuesVisibles(o, true).some(function (v) { return v.id === t.vue; });
    };
    if (onglet !== undefined && onglet !== null) { var t1 = TRAD[src + '/' + onglet] || TRAD[src + '/*']; return t1 ? offert(t1) : true; }
    var pre = src + '/', cles = Object.keys(TRAD).filter(function (k) { return k.indexOf(pre) === 0; });
    return !cles.length || cles.some(function (k) { return offert(TRAD[k]); });
  };

  var courante = { section: null, onglet: null, params: null, instance: null };
  AMX.courante = courante;

  /* v130 (rapport « Refonte ergonomique », gain rapide 5) : une tuile cliquée dans la barre rouvre le dernier onglet
     visité sur cet appareil ; la première fois, l'onglet le plus utilisé (Inventaire → Occasion, Relance → Avis Google). */
  var ONGLET_DEFAUT = { inventaire: 'occasion', relance: 'avis' };   /* 3 nov. : Occasion = la page de choix */
  function ongletDeDepart(sec, onglets) {
    /* 8 nov. : un onglet retenu qui est rangé sous une page de choix rouvre la page de choix (mémoire d'avant la page RH). */
    var veut = function (id) {
      var o = id ? onglets.filter(function (x) { return x.id === id; })[0] : null;
      var p = o && o.parent ? onglets.filter(function (x) { return x.id === o.parent; })[0] : null;
      return p || o;
    };
    if (!sec.tuile) return onglets[0];
    /* 8 nov. (« Oui, partout ») : une tuile qui a sa page de grosses tuiles s'ouvre toujours sur elle. */
    var rac = onglets.filter(function (o) { return o.racine; })[0];
    if (rac) return rac;
    return veut(String(AMX.memo.lire('onglet_' + sec.id, '') || '')) || veut(ONGLET_DEFAUT[sec.id]) || onglets[0];
  }

  function lireHash() {
    var hsh = location.hash.replace(/^#\/?/, '');
    var q = {}; var i = hsh.indexOf('?');
    if (i >= 0) { hsh.slice(i + 1).split('&').forEach(function (p) { var kv = p.split('='); if (kv[0]) q[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')); }); hsh = hsh.slice(0, i); }
    var parts = hsh.split('/').filter(Boolean);
    return { section: parts[0] || '', onglet: parts[1] || '', params: q };
  }
  AMX.aller = function (section, onglet, params) {
    var t = AMX.traduire(section, onglet, params);   /* 21 oct. : les anciennes adresses mènent aux tuiles */
    if (t) { section = t.section; onglet = t.onglet; params = t.params; }
    var hsh = '#/' + section + (onglet ? '/' + onglet : '');
    if (params && Object.keys(params).length) hsh += '?' + Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    if (location.hash === hsh) router(); else location.hash = hsh;
  };
  AMX.lien = function (section, onglet, params) {
    var t = AMX.traduire(section, onglet, params);
    if (t) { section = t.section; onglet = t.onglet; params = t.params; }
    var hsh = '#/' + section + (onglet ? '/' + onglet : '');
    if (params && Object.keys(params).length) hsh += '?' + Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    return hsh;
  };

  function router() {
    if (!AMX.session.courriel) return;
    var r = lireHash();
    // 9 oct. : adresse vide (connexion, ouverture du site) → la page de départ choisie par l'utilisateur (accueil.js), sinon l'Accueil.
    if (!r.section && AMX.accueil) { var dep = AMX.accueil.depart(); if (dep) { AMX.aller(dep.section, dep.onglet, r.params); return; } }
    // 9 oct. : Suggestions est devenu un onglet d'Aide ; l'ancienne adresse reste valable.
    if (r.section === 'suggestions' && !AMX.sections.suggestions && AMX.sections.aide) { AMX.aller('aide', 'suggestions', r.params); return; }
    // 11 oct. : une seule section Inventaire (Neufs · Occasion). Anciennes adresses : #/neufs → #/inventaire/neufs ;
    // #/inventaire/us|can|detail → #/inventaire/usage?registre=… (les trois registres sont des pastilles dans la page Occasion).
    if (r.section === 'neufs' && !AMX.sections.neufs && AMX.sections.inventaire) { AMX.aller('inventaire', 'neufs', r.params); return; }
    if (r.section === 'inventaire' && /^(us|can|detail)$/.test(r.onglet) && AMX.inventaire && AMX.inventaire.registres) { var pr = { registre: r.onglet }; Object.keys(r.params || {}).forEach(function (k) { pr[k] = r.params[k]; }); AMX.aller('inventaire', 'usage', pr); return; }
    // 27 oct. : l'onglet « Import CARFAX » est retiré (l'API officielle de CARFAX lit les rapports) — l'ancienne adresse mène à Outils › Imports.
    if (r.section === 'outils' && r.onglet === 'carfax') { AMX.aller('outils', 'imports'); return; }
    // 8 nov. : « Ressources humaines » a quitté Outils pour sa propre tuile (liens des courriels des conditions d'embauche).
    if (r.section === 'outils' && /^(ressources|rh|embauches|employes|sstrh)$/.test(r.onglet)) { AMX.aller('rh', { ressources: 'ressources', rh: 'documents', embauches: 'embauches', employes: 'employes', sstrh: 'sst' }[r.onglet], r.params); return; }
    // 4 nov. : « Listes et audits » a quitté Inventaire — Outils › Audit.
    if (r.section === 'inventaire' && r.onglet === 'listes') { AMX.aller('outils', 'listes', r.params); return; }
    // 7 déc. : Recherche de véhicule et Opportunités d'achat → Occasion ; Résultats et KPI → Comptabilité.
    if (r.section === 'vente' && r.onglet === 'recherche') { AMX.aller('inventaire', 'recherche', r.params); return; }
    if (r.section === 'outils' && r.onglet === 'opportunites') { AMX.aller('inventaire', 'opportunites', r.params); return; }
    if (r.section === 'vente' && /^(resultats|kpi)$/.test(r.onglet)) { AMX.aller('compta', r.onglet, r.params); return; }
    // 3 nov. : « Évaluations demandées » a quitté Vente — Inventaire › Occasion › Évaluation (vue « Mes demandes » pour le
    // représentant). Les liens des courriels et textos déjà envoyés (DemandesEval.gs) passent par ici.
    // 4 nov. : « Échanges de neufs » a quitté Vente — la bulle « Échanges » d'Inventaire › Neufs.
    if (r.section === 'vente' && r.onglet === 'echanges') { var px = { onglet: 'echanges' }; Object.keys(r.params || {}).forEach(function (k) { if (k !== 'seul') px[k] = r.params[k]; }); AMX.aller('inventaire', 'neufs', px); return; }
    if (r.section === 'marketing' && r.onglet === 'contenu') { var pc = { vue: 'contenu' }; Object.keys(r.params || {}).forEach(function (k) { pc[k] = r.params[k]; }); AMX.aller('marketing', 'pages', pc); return; }
    if (r.section === 'vente' && r.onglet === 'evaldemandes') { var pe = { vue: 'portail' }; Object.keys(r.params || {}).forEach(function (k) { pe[k] = r.params[k]; }); AMX.aller('inventaire', 'evaluations', pe); return; }
    // 21 oct. : anciennes sections (offres, resultat, achat, avis, csi, admin…) et anciens onglets → leur tuile.
    var trad = AMX.traduire(r.section, r.onglet, r.params);
    if (trad) { AMX.aller(trad.section, trad.onglet, trad.params); return; }
    var secs = AMX.listeSections();
    var sec = AMX.sections[r.section];
    if (sec && sec.absorbee) sec = null;
    if (!sec || (sec.visible && !sec.visible())) {
      // Ancien lien (ex. index.html?vin=…) : fiche d'achat ; sinon la première section.
      var vinUrl = new URLSearchParams(location.search).get('vin');
      if (vinUrl && AMX.sections.achat) { history.replaceState(null, '', location.pathname); AMX.aller('achat', '', { vin: vinUrl }); return; }
      AMX.aller(secs[0].id, (secs[0].onglets && secs[0].onglets[0]) ? secs[0].onglets[0].id : '');
      return;
    }
    var onglets = (sec.onglets || []).filter(function (o) { return !o.visible || o.visible(); });
    var ong = onglets.length ? (onglets.filter(function (o) { return o.id === r.onglet; })[0] || ongletDeDepart(sec, onglets)) : null;
    if (onglets.length && ong.id !== r.onglet) { AMX.aller(sec.id, ong.id, r.params); return; }
    // 3 nov. : une page de choix qui n'offre qu'une page à ce compte mène droit à elle.
    if (ong && ong.hub && ong.enfants) { var seuls = ong.enfants(); if (seuls.length === 1) { AMX.aller(sec.id, seuls[0].id, r.params); return; } }
    if (sec.tuile && ong) AMX.memo.ecrire('onglet_' + sec.id, ong.parent || ong.id);   /* v130 : la tuile rouvrira cet onglet ; 3 nov. : une page rangée sous une page de choix rouvre la page de choix */

    // Démonter la section précédente si on change.
    var memeSection = courante.section && courante.section.id === sec.id;
    if (!memeSection && courante.instance && courante.instance.demonter) { try { courante.instance.demonter(); } catch (e) {} }
    courante.section = sec; courante.onglet = ong; courante.params = r.params;

    majNav(sec.id);
    dessinerSousBarre(sec, ong);
    document.title = (ong && ong.titre ? (sec.id === 'aide' ? 'Aide · ' + ong.titre : ong.titre) : sec.titre) + ' — ScanAutomax';   /* v130 : le nom de la page d'abord */

    var vue = document.getElementById('vue');
    if (!memeSection || !courante.instance) {
      AMX.vider(vue);
      courante.instance = sec.monter(vue, { onglet: ong ? ong.id : '', params: r.params }) || {};
    } else if (courante.instance.naviguer) {
      courante.instance.naviguer({ onglet: ong ? ong.id : '', params: r.params });
    } else {
      AMX.vider(vue);
      courante.instance = sec.monter(vue, { onglet: ong ? ong.id : '', params: r.params }) || {};
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', router);
  AMX.rafraichirSousBarre = function () {
    if (courante.section) dessinerSousBarre(courante.section, courante.onglet);
    if (courante.instance && courante.instance.rafraichir) { try { courante.instance.rafraichir(); } catch (e) {} }   /* 3 nov. : compteurs des pages de choix */
  };
  /* v131 : remonte la page courante (changement de concession dans la barre du haut, pour une page qui ne l'écoute pas). */
  AMX.remonter = function () {
    if (courante.instance && courante.instance.demonter) { try { courante.instance.demonter(); } catch (e) {} }
    courante.instance = null; router();
  };

  /* ------------------------------ Barre -------------------------------- */
  function dessinerBarre() {
    var barre = document.getElementById('barre');
    AMX.vider(barre);
    var nav = h('nav');
    AMX.listeSections().forEach(function (s) {
      var a = h('a', { href: s.tuile ? '#/' + s.id : AMX.lien(s.id, (s.onglets && s.onglets[0]) ? s.onglets[0].id : ''), dataset: { section: s.id }, title: s.titre }, [
        h('span', { html: ICONES[s.icone] || ICONES.inventaire }), h('span.texte', { text: s.titre }), h('span.court', { text: s.court || s.titre })
      ]);
      nav.appendChild(a);
    });
    var rech = h('div.recherche-globale', [h('span', { html: ICONES.recherche }), h('input', { type: 'search', id: 'recherche-globale', placeholder: 'NIV, # stock, modèle, client, téléphone…', autocomplete: 'off' }), h('kbd', '/')]);
    var usager = h('div.usager', { tabindex: '0' }, [
      h('div.avatar', { text: AMX.initiales(AMX.session.nom || AMX.session.courriel) }),
      h('div', [h('div.nom', { text: AMX.session.nom || AMX.session.courriel }), h('div.role', { text: (AMX.session.perms && AMX.session.perms.roleLibelle) || AMX.session.role || '' })]),
      h('div.menu', [
        h('div.info', [h('div', { text: AMX.session.nom || '' }), h('div', { text: AMX.session.courriel }), AMX.sessionTexte() ? h('div.doux', { text: AMX.sessionTexte() }) : null]),
        h('div.sep'),
        AMX.ligneTextos(),
        h('div.sep'),
        // Guide et aide (7 oct.) : la référence de toutes les fonctions, avec recherche par question (assets/aide.js).
        AMX.sections.aide ? h('button.aide-menu', { type: 'button', html: (ICONES.aide || '') + '<span>Guide et aide</span>', onclick: function () { usager.classList.remove('ouvert'); AMX.aller('aide', 'questions'); } }) : null,
        AMX.ligneTailleTexte(),
        AMX.ligneInstaller ? AMX.ligneInstaller(function () { usager.classList.remove('ouvert'); }) : null,   // 10 nov. : le site installé comme une application (pwa.js)
        h('button.ui-bascule', { type: 'button', text: AMX.ui2() ? 'Revenir à l\'ancienne interface' : 'Passer à la nouvelle interface', onclick: function () { AMX.basculerInterface(!AMX.ui2()); } }),
        h('button', { type: 'button', text: 'Déconnexion', onclick: function () { AMX.deconnecter(''); } })
      ])
    ]);
    usager.addEventListener('click', function (e) { if (e.target.closest('.menu')) return; usager.classList.toggle('ouvert'); });
    document.addEventListener('click', function (e) { if (!usager.contains(e.target)) usager.classList.remove('ouvert'); });
    barre.appendChild(h('a.marque', { href: AMX.sections.accueil ? '#/accueil' : '#/', title: 'Groupe Automax — Accueil' }, [h('img', { src: 'assets/logo.png', alt: 'Groupe Automax' })]));
    barre.appendChild(nav);
    if (AMX.ui2()) {
      /* v131 : la concession se choisit une fois, ici, pour tout le site ; Ctrl+K ouvre la palette. */
      var cie = selecteurConcession(); if (cie) barre.appendChild(cie);
      barre.appendChild(rech);
      var kbd = rech.querySelector('kbd'); if (kbd) { kbd.textContent = /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K'; kbd.title = 'Ouvrir la palette (pages, actions, véhicules)'; kbd.addEventListener('mousedown', function (e) { e.preventDefault(); AMX.palette(); }); }
      barre.appendChild(h('div.espace'));
    } else {
      barre.appendChild(h('div.espace'));
      barre.appendChild(rech);
    }
    if (AMX.scanNiv) AMX.scanNiv.dansRecherche(rech);   // 10 nov. : bouton caméra (téléphone) — le NIV lu est cherché (pwa.js)
    barre.appendChild(h('span#etat-sync.etat-sync', { title: 'Connecté au serveur' }));
    barre.appendChild(usager);
    dessinerCote();
    (AMX.brancherRecherche || brancherRechercheGlobale)(rech.querySelector('input'));   // 22 oct. : recherche.js (partout) remplace l'ancienne
    if (!dessinerBarre.branche) {
      dessinerBarre.branche = true;
      document.addEventListener('amx:profil', function () { dessinerBarre(); majNav(courante.section ? courante.section.id : ''); });
      document.addEventListener('amx:compagnie', function () { var el = document.querySelector('#barre .cie-globale'); if (el && el.__maj) el.__maj(); });
    }
  }

  /* ------------------------------ Textos (6 oct.) ------------------------------
     Chacun inscrit son propre cellulaire depuis le menu du compte : c'est là qu'arrivent
     les alertes aux directeurs (même véhicule évalué dans deux concessions) en plus du
     courriel. Le serveur garde le numéro dans la colonne L de la feuille Utilisateurs
     (POST monTelephone, Notif.gs) ; l'app ScanAutomax a le même réglage. */
  AMX.telephoneTexte = function (brut) {
    var s = String(brut || '').replace(/\D/g, '');
    if (s.length === 11 && s.charAt(0) === '1') s = s.slice(1);
    return s.length === 10 ? s.slice(0, 3) + ' ' + s.slice(3, 6) + ' ' + s.slice(6) : String(brut || '');
  };
  AMX.ligneTextos = function () {
    var tel = AMX.session.telephone || '';
    var textos = AMX.session.textos;
    var directeur = AMX.session.role === 'admin' || AMX.session.role === 'proprietaire';
    var ligne = h('div.textos' + (tel || !directeur ? '' : '.sans'), [
      h('span', { html: ICONES.texto || '' }),
      h('span.texte', [
        h('span.etiquette', { text: directeur ? 'Alertes par texto' : 'Mon cellulaire (textos)' }),
        h('span.valeur', { text: tel ? AMX.telephoneTexte(tel) : (directeur ? 'Aucun numéro — courriel seulement' : 'Aucun numéro') })
      ]),
      h('button.btn.petit', { type: 'button', text: tel ? 'Modifier' : 'Ajouter', onclick: function (e) { e.stopPropagation(); AMX.modifierTextos(); } })
    ]);
    if (textos && textos.actif === false) ligne.title = 'Les textos ne sont pas encore activés par l\'administrateur (Outils › Comptes et droits › Alertes aux directeurs).';
    return ligne;
  };
  AMX.modifierTextos = function () {
    var champ = h('input.saisie', { type: 'tel', placeholder: '514 555 0123', autocomplete: 'tel', value: AMX.telephoneTexte(AMX.session.telephone || '') });
    var corps = h('div', [
      h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: (AMX.session.role === 'admin' || AMX.session.role === 'proprietaire') ? 'Directeur : votre cellulaire reçoit les alertes d\'évaluation par texto — quand un même véhicule est évalué dans deux concessions du groupe. Le courriel part toujours.' : 'Votre cellulaire pour les textos du groupe. Les alertes d\'évaluation (même véhicule évalué dans deux concessions) vont aux directeurs seulement.' }),
      champ,
      h('p.doux.petit', { style: { margin: '10px 0 0' }, text: '10 chiffres. Laissez vide pour ne plus recevoir de textos.' })
    ]);
    AMX.modale({
      titre: 'Mon numéro pour les textos', corps: corps,
      boutons: [
        { texte: 'Annuler' },
        { texte: 'Enregistrer', classe: 'primaire', action: function () {
          var brut = champ.value.replace(/[^\d]/g, '');
          if (brut.length === 11 && brut.charAt(0) === '1') brut = brut.slice(1);
          if (brut && brut.length !== 10) { champ.style.borderColor = 'var(--rouge)'; champ.focus(); AMX.toast('Numéro : 10 chiffres (ex. 514 555 0123).', 'attention'); return false; }
          return AMX.post({ action: 'monTelephone', telephone: brut }, { rejouer: true }).then(function (d) {
            AMX.verifier(d, 'Numéro non enregistré');
            AMX.session.telephone = brut; ecrire(CLE.tel, brut);
            document.dispatchEvent(new CustomEvent('amx:profil'));
            AMX.toast(brut ? 'Textos activés au ' + AMX.telephoneTexte(brut) + '.' : 'Numéro retiré : alertes par courriel seulement.', 'ok');
          }).catch(function (e) { AMX.toast('Échec — ' + AMX.erreurTexte(e), 'erreur'); return false; });
        } }
      ]
    });
    setTimeout(function () { champ.focus(); champ.select(); }, 50);
  };
  /* ------------------------- Nouvelle interface : coquille (v131) -------------------------
     Barre latérale à deux niveaux (tuile › onglet), concession dans la barre du haut, palette Ctrl+K, menu « … ». */
  function bureauUi2() { try { return window.matchMedia('(min-width: 861px)').matches; } catch (e) { return true; } }
  if (window.matchMedia) { try { window.matchMedia('(min-width: 861px)').addEventListener('change', function () { if (AMX.ui2()) AMX.rafraichirSousBarre(); }); } catch (e) {} }
  // Toutes les concessions que le compte voit, quel que soit le domaine, dans l'ordre du groupe.
  function codesGlobaux() {
    var vus = {};
    ['inventaire', 'service', 'evaluations', 'resultats'].forEach(function (d) { (AMX.codesPour ? AMX.codesPour(d) : []).forEach(function (c) { vus[c] = true; }); });
    return Object.keys(AMX.COMPAGNIES_TOUTES || {}).filter(function (c) { return vus[c]; });
  }
  /* 3 nov. (Maxime : « fais apparaître LMB comme une autre entité distincte, comme une concession ») : pour le propriétaire,
     « Location LMB » est un choix de plus dans la liste des concessions ; le choisir ouvre les pages de LMB (Vente › LMB) ;
     choisir une concession en étant dans LMB ramène à l'Accueil de cette concession. */
  var CHOIX_LMB = '__lmb';
  function lmbOffert() { return AMX.voitOnglet('vente', 'lmb'); }
  function surLmb() { return !!(courante.section && courante.section.id === 'vente' && courante.onglet && courante.onglet.id === 'lmb'); }
  function selecteurConcession() {
    var codes = codesGlobaux(), lmb = lmbOffert();
    if (!codes.length && !lmb) return null;
    var point = h('i.cie-point');
    if (codes.length === 1 && !lmb) return h('div.cie-globale.seule', { title: 'Votre concession' }, [point, h('span', { text: AMX.COMPAGNIES_TOUTES[codes[0]] || codes[0] })]);
    var options = (codes.length > 1 ? [h('option', { value: '', text: 'Toutes les concessions' })] : []).concat(codes.map(function (c) { return h('option', { value: c, text: AMX.COMPAGNIES_TOUTES[c] || c }); }));
    if (lmb) options.push(h('optgroup', { label: 'Autre entité' }, [h('option', { value: CHOIX_LMB, text: 'Location LMB' })]));
    var sel = h('select', { 'aria-label': 'Concession', title: 'La concession affichée sur toutes les pages' }, options);
    var maj = function () {
      if (lmb && surLmb()) { sel.value = CHOIX_LMB; point.className = 'cie-point lmb'; return; }
      var c = String(AMX.memo.lire('compagnie', '') || ''); if (codes.indexOf(c) < 0) c = codes.length === 1 ? codes[0] : '';
      sel.value = c; point.className = 'cie-point ' + (c ? ((AMX.COULEUR_COMPAGNIE || {})[c] || 'gris') : 'toutes');
    };
    sel.addEventListener('change', function () {
      var c = sel.value;
      if (c === CHOIX_LMB) { maj.lmb = true; AMX.aller('vente', 'lmb'); return; }
      var etaitLmb = surLmb();
      AMX.choisirCompagnie(c); maj();
      if (etaitLmb) { AMX.aller(AMX.sections.accueil ? 'accueil' : 'inventaire', ''); return; }
      remonterSiBesoin(c);
    });
    maj();
    var el = h('label.cie-globale', [point, sel, h('span.fleche', { html: ICONES.chevron })]);
    el.__maj = maj;
    return el;
  }
  // Pages qui écoutent déjà amx:compagnie (elles se redessinent seules) ; les autres sont remontées.
  var SUIT_COMPAGNIE = { 'service/': 1, 'csi/': 1, 'listes/': 1, 'kpi/': 1, 'ventes/': 1, 'inventaire/soumissions': 1, 'inventaire/neufs': 1, 'inventaire/usage': 1, 'service/rendezvous': 1, 'service/texto': 1 };
  function remonterSiBesoin(code) {
    var o = courante.onglet, cle = o ? (o.de || '') + '/' + (o.onglet || '') : '';
    if (SUIT_COMPAGNIE[cle]) return;
    setTimeout(function () {
      var vue = document.getElementById('vue'), liste = vue && vue.querySelector('.choix-cie.suit-site');
      if (!liste) return;
      var offerts = Array.prototype.map.call(liste.querySelectorAll('button.choix'), function (b) { return b.getAttribute('data-compagnie') || ''; });
      if (offerts.indexOf(code) < 0) return;
      var actif = liste.querySelector('button.choix.actif');
      if ((actif ? actif.getAttribute('data-compagnie') || '' : null) !== code) AMX.remonter();
    }, 80);
  }
  function dessinerCote() {
    var app = document.getElementById('appli'); if (!app) return;
    var cote = document.getElementById('cote');
    if (!AMX.ui2()) { if (cote) cote.remove(); return; }
    if (!cote) { cote = h('nav#cote.cote', { 'aria-label': 'Navigation principale' }); app.insertBefore(cote, app.firstChild); }
    brancherCoteAuto(cote);
    majCote();
  }

  /* 26 oct. (Maxime : « le menu de gauche : cache-le quand on travaille la page principale et fais-le réapparaître quand
     l'utilisateur envoie son curseur à gauche ») : en ui2, sur un ordinateur avec souris, la barre latérale est cachée et la
     page prend toute la largeur ; le menu glisse quand le curseur touche le bord gauche de l'écran (bande #cote-bord), au
     bouton ☰ de la barre du haut ou au clavier (Tab), et repart quand le curseur le quitte, après un clic dans la page ou
     avec Échap. « Garder le menu affiché » (bas du menu) l'épingle comme avant (mémo cote_epingle, par appareil).
     Sur tablette ou écran tactile (pas de survol), le menu reste affiché : tout est dans le CSS (hover: hover). */
  var COTE_MEMO = 'cote_epingle', coteMinuterie = null;
  function coteEpingle() { return AMX.memo.lire(COTE_MEMO, '') === '1'; }
  function coteAuto() { var de = document.documentElement; de.classList.toggle('cote-auto', !!AMX.ui2() && !coteEpingle()); return de.classList.contains('cote-auto'); }
  function coteMontrer() { var c = document.getElementById('cote'); if (!c) return; clearTimeout(coteMinuterie); c.classList.add('visible'); }
  function coteCacher(delai) {
    var c = document.getElementById('cote'); if (!c) return;
    clearTimeout(coteMinuterie);
    coteMinuterie = setTimeout(function () { if (!c.matches(':hover') && !c.contains(document.activeElement)) c.classList.remove('visible'); }, delai === undefined ? 350 : delai);
  }
  function brancherCoteAuto(cote) {
    coteAuto();
    var barre = document.getElementById('barre');
    if (barre && !barre.querySelector('.cote-ouvrir')) {
      barre.insertBefore(h('button.cote-ouvrir', { type: 'button', 'aria-label': 'Afficher le menu', title: 'Menu (ou amenez le curseur au bord gauche de l\'écran)',
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
        onclick: function (e) { e.stopPropagation(); var c = document.getElementById('cote'); if (c && c.classList.contains('visible')) c.classList.remove('visible'); else coteMontrer(); } }), barre.firstChild);
    }
    if (cote._auto) return;
    cote._auto = true;
    var bord = document.getElementById('cote-bord');
    if (!bord) { bord = h('div#cote-bord', { 'aria-hidden': 'true' }); document.body.appendChild(bord); }
    bord.addEventListener('mouseenter', function () { if (coteAuto()) coteMontrer(); });
    cote.addEventListener('mouseenter', function () { if (coteAuto()) coteMontrer(); });
    cote.addEventListener('mouseleave', function () { if (coteAuto()) coteCacher(); });
    cote.addEventListener('focusin', function () { if (coteAuto()) coteMontrer(); });
    cote.addEventListener('focusout', function () { if (coteAuto()) coteCacher(0); });
    // Un lien choisi : la page change, le menu repart tout de suite.
    cote.addEventListener('click', function (e) {
      if (!coteAuto() || !e.target.closest('a')) return;
      setTimeout(function () { var a = document.activeElement; if (a && cote.contains(a) && a.blur) a.blur(); cote.classList.remove('visible'); }, 0);
    });
    document.addEventListener('mousedown', function (e) { if (coteAuto() && cote.classList.contains('visible') && !cote.contains(e.target) && !(e.target.closest && e.target.closest('.cote-ouvrir'))) cote.classList.remove('visible'); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && coteAuto() && cote.classList.contains('visible')) { cote.classList.remove('visible'); var a = document.activeElement; if (a && cote.contains(a) && a.blur) a.blur(); } });
  }
  function majCote() {
    var cote = document.getElementById('cote'); if (!cote || !AMX.ui2()) return;
    var ouverts = majCote.ouverts = majCote.ouverts || {};
    var secId = courante.section ? courante.section.id : '', ongId = courante.onglet ? courante.onglet.id : '';
    var defile = cote.scrollTop;
    AMX.vider(cote);
    if (majEnvLmb()) { menuLmb(cote); return; }
    cote.appendChild(h('a.cote-marque', { href: AMX.sections.accueil ? '#/accueil' : '#/', title: 'Groupe Automax — Accueil' }, [h('img', { src: 'assets/logo.png', alt: 'Groupe Automax' })]));
    var liste = h('ul.cote-liste');
    AMX.listeSections().forEach(function (s) {
      var onglets = AMX.ongletsMenu(s);
      var plusieurs = onglets.length > 1, ici = s.id === secId;
      var ouvert = plusieurs && (ouverts[s.id] !== undefined ? ouverts[s.id] : ici);
      var li = h('li.cote-tuile' + (ici ? '.actif' : '') + (ouvert ? '.ouvert' : ''));
      li.appendChild(h('div.cote-ligne', [
        h('a.cote-titre' + (ici && courante.onglet && courante.onglet.racine ? '.actif' : ''), { href: s.tuile ? '#/' + s.id : AMX.lien(s.id, onglets[0] ? onglets[0].id : ''), 'aria-current': ici && (!plusieurs || (courante.onglet && courante.onglet.racine)) ? 'page' : null, onclick: function () { if (plusieurs) ouverts[s.id] = true; } }, [h('span.ic', { html: ICONES[s.icone] || ICONES.inventaire }), h('span.t', { text: s.titre })]),
        plusieurs ? h('button.cote-plier', { type: 'button', 'aria-expanded': ouvert ? 'true' : 'false', 'aria-label': (ouvert ? 'Replier ' : 'Déplier ') + s.titre, html: ICONES.chevron, onclick: function () { ouverts[s.id] = !ouvert; majCote(); } }) : null
      ]));
      if (ouvert) {
        var ongCourant = courante.onglet;
        li.appendChild(h('ul.cote-onglets', onglets.map(function (o) {
          var c = ''; try { c = o.compteur ? o.compteur() : ''; } catch (e) {}
          var dedans = ici && !!ongCourant && ongCourant.id !== o.id && sousOnglet(s.onglets, ongCourant, o.id);   /* 8 nov. : aussi deux niveaux plus bas */
          var actif = ici && (o.id === ongId || dedans);
          var enfants = o.hub && o.enfants && actif ? o.enfants() : [];   /* 3 nov. : les pages de la page de choix ouverte */
          return h('li', [h('a' + (actif ? '.actif' : ''), { href: AMX.lien(s.id, o.id), 'aria-current': actif && !dedans ? 'page' : null }, [h('span.t', { text: o.titre }), (c !== '' && c !== null && c !== undefined) ? h('span.n', { text: String(c) }) : null]),
            enfants.length > 1 ? h('ul.cote-enfants', enfants.map(function (e) {
              var ac = !!ongCourant && sousOnglet(s.onglets, ongCourant, e.id);
              return h('li', [h('a' + (ac ? '.actif' : ''), { href: AMX.lien(s.id, e.id), 'aria-current': ac ? 'page' : null }, [h('span.t', { text: e.titre })])]);
            })) : null]);
        })));
      }
      liste.appendChild(li);
    });
    cote.appendChild(liste);
    cote.appendChild(h('div.cote-pied', [
      h('button.cote-palette', { type: 'button', onclick: function () { AMX.palette(); } }, [h('span', { html: ICONES.recherche }), h('span', 'Aller à…'), h('kbd', { text: /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K' })]),
      h('button.cote-epingle', { type: 'button', text: coteEpingle() ? 'Cacher le menu automatiquement' : 'Garder le menu affiché',
        title: coteEpingle() ? 'Le menu se cache quand vous travaillez dans la page ; amenez le curseur au bord gauche pour le revoir.' : 'Le menu reste toujours visible à gauche.',
        onclick: function () { AMX.memo.ecrire(COTE_MEMO, coteEpingle() ? '' : '1'); coteAuto(); var c = document.getElementById('cote'); if (c) c.classList.remove('visible'); majCote(); } }),
      h('button.cote-bascule', { type: 'button', text: 'Revenir à l\'ancienne interface', onclick: function () { AMX.basculerInterface(false); } })
    ]));
    cote.scrollTop = defile;
  }

  /* Menu « … » : les actions secondaires d'une page (Rafraîchir, Exporter, Actions en lot…). */
  AMX.menuActions = function (actions, opts) {
    opts = opts || {};
    var menu = h('div.menu-actions-liste', { role: 'menu', hidden: true });
    /* 27 oct. (Maxime : « plutôt que de mettre des … fais une pastille qui s'appelle Actions ») : une pastille nommée
       « Actions » et une flèche, au lieu des trois points. `opts.texte` change le nom, `opts.petit` pour une ligne de liste. */
    var nomMenu = opts.texte || 'Actions';
    var btn = h('button.btn.menu-actions-bouton' + (opts.petit ? '.petit' : ''), { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: opts.titre || nomMenu, 'aria-label': opts.titre || nomMenu,
      html: '<span>' + esc(nomMenu) + '</span><svg class="fleche-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>' });
    var env = h('div.menu-actions', [btn, menu]);
    var dehors = function (e) { if (!env.contains(e.target)) fermer(); };
    /* 17 nov. (SF473585466, Tommy, Android : « les menus déroulants sont souvent coupés de moitié ») : le menu s'ouvre
       par-dessus la page (position fixe), sous le bouton ou au-dessus s'il manque de place, avec sa propre barre de
       défilement ; une fenêtre, une carte ou un tableau qui coupe ce qui dépasse ne le coupe plus. */
    var auDefile = function (e) { if (!menu.contains(e.target)) fermer(); };
    var placer = function () {
      /* 30 nov. : la page peut être agrandie (taille du texte, zoom) ; les coordonnées du menu sont alors divisées par le zoom */
      var z = AMX.zoomDe(menu), r0 = btn.getBoundingClientRect(), vw = window.innerWidth / z, vh = window.innerHeight / z;
      var r = { top: r0.top / z, bottom: r0.bottom / z, right: r0.right / z };
      menu.style.position = 'fixed'; menu.style.top = ''; menu.style.bottom = ''; menu.style.left = ''; menu.style.right = ''; menu.style.maxHeight = '';
      var mw = Math.min(Math.max(menu.offsetWidth, 220), vw - 16), mh = menu.scrollHeight;
      var bas = vh - r.bottom - 12, haut = r.top - 12;
      if (mh <= bas || bas >= haut) { menu.style.top = Math.round(r.bottom + 6) + 'px'; menu.style.maxHeight = Math.max(140, bas) + 'px'; }
      else { menu.style.bottom = Math.round(vh - r.top + 6) + 'px'; menu.style.maxHeight = Math.max(140, haut) + 'px'; }
      menu.style.left = Math.round(Math.min(Math.max(8, r.right - mw), vw - mw - 8)) + 'px'; menu.style.right = 'auto';
    };
    var fermer = function () {
      menu.hidden = true; btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('mousedown', dehors, true); document.removeEventListener('touchstart', dehors, true);
      window.removeEventListener('scroll', auDefile, true); window.removeEventListener('resize', fermer);
    };
    var proxies = [];
    (actions || []).filter(Boolean).forEach(function (a) {
      // v135 : `bouton` = un bouton existant de la page (il garde son code) ; l'élément du menu le clique et suit son état.
      var it = h('button', { type: 'button', role: 'menuitem', html: (a.icone || '') + '<span>' + esc(a.texte || '') + '</span>' });
      it.addEventListener('click', function () { fermer(); if (a.bouton) a.bouton.click(); else a.action(); });
      if (a.bouton) proxies.push({ it: it, b: a.bouton });
      menu.appendChild(it);
    });
    var suivre = function () {
      proxies.forEach(function (p) {
        var b = p.b, cache = b.hidden || b.style.display === 'none' || b.classList.contains('cache');
        var svg = b.querySelector('svg');
        p.it.innerHTML = (svg ? svg.outerHTML : '') + '<span>' + esc((b.textContent || b.title || '').trim() || b.getAttribute('aria-label') || '') + '</span>';
        p.it.hidden = cache; p.it.disabled = !!b.disabled;
      });
    };
    btn.addEventListener('click', function () {
      if (!menu.hidden) { fermer(); return; }
      suivre();
      menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
      placer();
      document.addEventListener('mousedown', dehors, true); document.addEventListener('touchstart', dehors, true);
      setTimeout(function () { if (!menu.hidden) { window.addEventListener('scroll', auDefile, true); window.addEventListener('resize', fermer); } }, 0);
      var p = menu.querySelector('button'); if (p) p.focus({ preventScroll: true });
    });
    menu.addEventListener('keydown', function (e) {
      var l = Array.prototype.slice.call(menu.querySelectorAll('button')), i = l.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.stopPropagation(); fermer(); btn.focus(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); }
      else if (e.key === 'Tab') fermer();
    });
    suivre();
    return env;
  };
  /* 26 oct. — Maxime : « je veux le mode glisser et cliquer », « effacer plus d'un véhicule à la fois », « peu importe où je
     les vois ». Mode « Sélectionner » d'une liste dont les lignes portent data-vin : un clic coche ou décoche une ligne, on
     appuie et on glisse sur d'autres lignes pour les cocher d'un seul trait, Maj + clic coche tout l'intervalle (au doigt :
     un toucher coche). Une barre en bas donne le nombre et les actions. La sélection (des NIV) survit aux redessins de la
     liste (filtres, tri). o = { liste, selecteur ('.ligne'), tous: function () → NIV affichés, actions: [{ texte, icone,
     danger, action: function (vins, vider) }] }. Renvoie { bouton, activer, quitter, actif, vins }. */
  AMX.modeSelection = function (o) {
    var sel = {}, actif = false, dernier = null, trait = null, obs = null, typePointeur = '';
    var nb = function () { return Object.keys(sel).length; };
    var lignes = function () { return Array.prototype.slice.call(o.liste.querySelectorAll(o.selecteur + '[data-vin]')); };
    var elCompte = h('b'), elActions = h('div.barre-selection-actions');
    var barre = h('div.barre-selection', { role: 'region', 'aria-label': 'Sélection' }, [h('div.barre-selection-compte', [elCompte]), elActions]);
    var etiquette = h('span', { text: 'Sélectionner' });
    var bouton = h('button.btn.bouton-selection', { type: 'button', title: 'Cocher plusieurs véhicules : cliquez, ou appuyez et glissez sur les lignes', onclick: function () { if (actif) quitter(); else activer(); } });
    bouton.innerHTML = ICONES.check || ''; bouton.appendChild(etiquette);
    function compte() {
      var n = nb();
      elCompte.textContent = n ? n + ' véhicule' + (n > 1 ? 's' : '') + ' sélectionné' + (n > 1 ? 's' : '') : 'Cliquez ou glissez sur les lignes pour les cocher';
      elActions.querySelectorAll('[data-action]').forEach(function (b) { b.disabled = !n; var c = b.querySelector('.n'); if (c) c.textContent = n ? ' (' + n + ')' : ''; });
    }
    function appliquer() {
      lignes().forEach(function (l) { l.classList.toggle('choisie', !!sel[l.dataset.vin]); });
      AMX.vider(elActions);
      var tous = (o.tous ? o.tous() : lignes().map(function (l) { return l.dataset.vin; })).filter(Boolean);
      var tousCoches = tous.length > 0 && tous.every(function (v) { return sel[v]; });
      elActions.appendChild(h('button.btn', { type: 'button', text: tousCoches ? 'Tout décocher' : 'Tout sélectionner (' + tous.length + ')', onclick: function () { if (tousCoches) sel = {}; else tous.forEach(function (v) { sel[v] = true; }); appliquer(); } }));
      (o.actions || []).filter(Boolean).forEach(function (a, i) {
        var b = h('button.btn' + (a.danger ? '.danger' : '.primaire'), { type: 'button', 'data-action': String(i), onclick: function () { a.action(Object.keys(sel), function () { sel = {}; appliquer(); }); } });
        b.innerHTML = a.icone || ''; b.appendChild(h('span', { text: a.texte })); b.appendChild(h('span.n'));
        elActions.appendChild(b);
      });
      elActions.appendChild(h('button.btn.fantome', { type: 'button', text: 'Terminer', onclick: quitter }));
      compte();
    }
    function ligneDe(e) { var l = e.target && e.target.closest ? e.target.closest(o.selecteur + '[data-vin]') : null; return l && o.liste.contains(l) ? l : null; }
    function poser(l, etat) { if (etat) sel[l.dataset.vin] = true; else delete sel[l.dataset.vin]; l.classList.toggle('choisie', etat); }
    // `dernier` est un NIV (la liste peut s'être redessinée entre deux clics).
    function intervalle(vinA, b) { var l = lignes(), i = -1, j = l.indexOf(b); l.forEach(function (x, k) { if (x.dataset.vin === vinA) i = k; }); if (i < 0 || j < 0) return [b]; return l.slice(Math.min(i, j), Math.max(i, j) + 1); }
    var surDown = function (e) {
      typePointeur = e.pointerType || 'mouse';
      if (!actif || typePointeur === 'touch' || e.button !== 0) return;      // au doigt : le toucher (click) coche, le glisser fait défiler
      var l = ligneDe(e); if (!l || e.target.closest('input, select, textarea')) return;   // un lien de la ligne coche aussi (pas de départ de la page)
      e.preventDefault();
      if (e.shiftKey && dernier) intervalle(dernier, l).forEach(function (x) { poser(x, true); });
      else { var etat = !sel[l.dataset.vin]; poser(l, etat); trait = { etat: etat }; }
      dernier = l.dataset.vin; compte();
    };
    var surOver = function (e) { if (!actif || !trait) return; var l = ligneDe(e); if (!l) return; poser(l, trait.etat); dernier = l.dataset.vin; compte(); };
    var surUp = function () { if (trait) { trait = null; appliquer(); } };
    var surClic = function (e) {
      if (!actif) return; var l = ligneDe(e); if (!l || e.target.closest('input, select, textarea')) return;
      e.preventDefault(); e.stopPropagation();
      if (typePointeur === 'touch' || e.detail === 0) { poser(l, !sel[l.dataset.vin]); dernier = l.dataset.vin; appliquer(); }   // doigt ou clavier
    };
    var surTouche = function (e) { if (actif && e.key === 'Escape' && !document.querySelector('.voile')) quitter(); };
    function activer() {
      if (actif) return;
      actif = true; sel = {}; dernier = null; trait = null;
      o.liste.classList.add('mode-selection'); bouton.classList.add('actif'); etiquette.textContent = 'Terminer la sélection';
      o.liste.addEventListener('pointerdown', surDown, true);
      o.liste.addEventListener('pointerover', surOver, true);
      o.liste.addEventListener('click', surClic, true);
      document.addEventListener('pointerup', surUp, true);
      document.addEventListener('keydown', surTouche);
      obs = new MutationObserver(function () { if (actif) appliquer(); });
      obs.observe(o.liste, { childList: true, subtree: true });
      document.body.appendChild(barre); document.body.classList.add('avec-barre-selection');
      appliquer();
    }
    function quitter() {
      if (!actif) return;
      actif = false; trait = null; sel = {};
      if (obs) obs.disconnect(); obs = null;
      o.liste.removeEventListener('pointerdown', surDown, true);
      o.liste.removeEventListener('pointerover', surOver, true);
      o.liste.removeEventListener('click', surClic, true);
      document.removeEventListener('pointerup', surUp, true);
      document.removeEventListener('keydown', surTouche);
      o.liste.classList.remove('mode-selection'); bouton.classList.remove('actif'); etiquette.textContent = 'Sélectionner';
      lignes().forEach(function (l) { l.classList.remove('choisie'); });
      if (barre.parentNode) barre.parentNode.removeChild(barre);
      document.body.classList.remove('avec-barre-selection');
    }
    return { bouton: bouton, activer: activer, quitter: quitter, actif: function () { return actif; }, vins: function () { return Object.keys(sel); } };
  };

  /* 2 nov. — Maxime : « retirer en glissant … et applique ce principe partout ». Pièce commune « glisser pour retirer » :
     au doigt, glisser une ligne vers la gauche montre une bande rouge « Retirer » ; au-delà de seuil (96 px), relâcher
     appelle o.action. À la souris, le bouton renvoyé (« Retirer ») paraît au survol de la ligne (toujours visible sur un
     écran tactile). Le sens de « retirer » est celui de la liste : o.action ouvre SA confirmation (Livre des ventes : la vente
     va dans Exclues ; ailleurs : ne plus suivre, supprimer du registre…), jamais une suppression directe.
       var g = AMX.glisserPourRetirer(tr, { action: function () { … } });   // puis poser g.bouton dans la ligne
     o = { action (obligatoire), texte ('Retirer'), titre (infobulle du bouton), seuil (96), bouton (false = pas de bouton),
           classeBouton ('btn petit fantome'), icone (html : bouton en icône seule, texte en infobulle),
           defile (élément qui défile de côté ; sinon le premier parent qui défile) }.
     Ligne en grille (.ligne) : mettre la flèche et le bouton dans AMX.finLigne(fleche, g.bouton) — le bouton y prend la
     place de la flèche au survol.
     Le geste ne part que s'il est horizontal, vers la gauche, et quand le conteneur ne peut plus défiler vers la droite
     (sinon on laisse défiler) ; rien en mode « Sélectionner ». Le clic qui suit un glissement n'ouvre pas la ligne.
     Renvoie { bouton, detacher }. */
  function cssGlisser() {
    if (document.getElementById('css-glisser')) return;
    var st = document.createElement('style'); st.id = 'css-glisser';
    st.textContent = [
      '.glisse-ligne.glisse-en-cours > * { transform: translateX(var(--glisse, 0)); background: var(--carte); }',
      '.glisse-etiquette { position: fixed; z-index: 95; display: flex; align-items: center; justify-content: flex-end; padding: 0 14px; background: var(--rouge); color: #fff; font-weight: 600; font-size: 14px; overflow: hidden; white-space: nowrap; pointer-events: none; opacity: .75; }',
      '.glisse-etiquette.pret { opacity: 1; }',
      '.glisse-ligne .glisse-retirer { opacity: 0; } .glisse-ligne:hover .glisse-retirer, .glisse-retirer:focus-visible { opacity: 1; }',
      '@media (hover: none) { .glisse-ligne .glisse-retirer { opacity: 1; } }',
      '.toast .toast-action { margin-left: 10px; background: transparent; border: 1px solid currentColor; color: inherit; border-radius: 6px; padding: 2px 8px; cursor: pointer; font: inherit; }',
      /* o.icone : bouton en icône seule. Dans une ligne en grille (.ligne), il prend la place de la flèche « Ouvrir » (.ligne-fin)
         au survol — toute la ligne ouvre la fiche de toute façon. */
      '.glisse-retirer.icone { width: 30px; height: 30px; min-height: 0; padding: 0; display: inline-grid; place-items: center; }',
      '.glisse-retirer.icone svg { width: 16px; height: 16px; } .glisse-retirer.icone:hover { color: var(--rouge); }',
      '.ligne-fin { position: relative; width: 30px; height: 30px; justify-self: end; }',
      '.ligne-fin > .plus, .ligne-fin > .glisse-retirer { position: absolute; inset: 0; }',
      '.glisse-ligne:hover .ligne-fin > .plus { opacity: 0; }',
      '@media (hover: none) { .glisse-ligne .ligne-fin > .plus { opacity: 0; } }'
    ].join('\n');
    document.head.appendChild(st);
  }
  AMX.glisserPourRetirer = function (ligne, o) {
    o = o || {}; cssGlisser();
    var texte = o.texte || 'Retirer', seuil = o.seuil || 96;
    var lancer = function () { if (typeof o.action === 'function') o.action(); };
    ligne.classList.add('glisse-ligne');
    var bouton = o.bouton === false ? null : h('button.glisse-retirer.' + String(o.classeBouton || 'btn petit fantome').trim().split(/\s+/).join('.'), {
      type: 'button', text: texte, title: o.titre || (texte + ' (au doigt : glisser la ligne vers la gauche)'), 'aria-label': o.titre || texte,
      onclick: function (e) { e.stopPropagation(); e.preventDefault(); lancer(); }
    });
    if (bouton && o.icone) { bouton.innerHTML = o.icone; bouton.classList.add('icone'); }
    var x0 = 0, y0 = 0, dx = 0, suivi = false, sens = '', boite = null, bande = null, recent = 0;
    var defileDe = function (el) {
      if (o.defile) return o.defile;
      for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        var ox = getComputedStyle(p).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth + 2) return p;
      }
      return null;
    };
    var nettoyer = function () {
      ligne.classList.remove('glisse-en-cours'); ligne.style.removeProperty('--glisse');
      if (bande) { bande.remove(); bande = null; }
    };
    var surDebut = function (e) {
      suivi = false;
      if (e.touches.length !== 1 || ligne.closest('.mode-selection')) return;
      if (e.target.closest && e.target.closest('button, a, input, select, textarea, label')) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; sens = ''; suivi = true; boite = defileDe(ligne);
    };
    var surMouve = function (e) {
      if (!suivi) return;
      var mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (!sens) {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        var auBout = !boite || boite.scrollLeft + boite.clientWidth >= boite.scrollWidth - 2;
        sens = (mx < 0 && Math.abs(mx) > Math.abs(my) * 1.3 && auBout) ? 'h' : 'v';
        if (sens !== 'h') { suivi = false; return; }
        ligne.classList.add('glisse-en-cours');
        bande = h('div.glisse-etiquette', [h('span', { text: texte })]);
        document.body.appendChild(bande);
      }
      e.preventDefault();
      dx = Math.min(0, mx);
      ligne.style.setProperty('--glisse', dx + 'px');
      var r = ligne.getBoundingClientRect();
      bande.style.top = r.top + 'px'; bande.style.height = r.height + 'px';
      bande.style.left = (r.right + dx) + 'px'; bande.style.width = (-dx) + 'px';
      bande.classList.toggle('pret', -dx >= seuil);
    };
    var surFin = function () {
      if (!suivi) return; suivi = false;
      if (sens !== 'h') return;
      var pret = -dx >= seuil;
      nettoyer(); recent = Date.now();
      if (pret) lancer();
    };
    var surAnnule = function () { suivi = false; nettoyer(); };
    /* En capture sur la ligne : passe avant son propre onclick, qui n'ouvre donc pas la fiche juste après un glissement. */
    var surClic = function (e) { if (Date.now() - recent < 450) { e.stopImmediatePropagation(); e.preventDefault(); } };
    ligne.addEventListener('touchstart', surDebut, { passive: true });
    ligne.addEventListener('touchmove', surMouve, { passive: false });
    ligne.addEventListener('touchend', surFin);
    ligne.addEventListener('touchcancel', surAnnule);
    ligne.addEventListener('click', surClic, true);
    return {
      bouton: bouton,
      detacher: function () {
        nettoyer();
        ligne.removeEventListener('touchstart', surDebut, { passive: true });
        ligne.removeEventListener('touchmove', surMouve, { passive: false });
        ligne.removeEventListener('touchend', surFin);
        ligne.removeEventListener('touchcancel', surAnnule);
        ligne.removeEventListener('click', surClic, true);
        ligne.classList.remove('glisse-ligne');
        if (bouton && bouton.parentNode) bouton.parentNode.removeChild(bouton);
      }
    };
  };
  /* Dernière case d'une ligne en grille : la flèche « Ouvrir » et, par-dessus au survol, le bouton de AMX.glisserPourRetirer. */
  AMX.finLigne = function (fleche, bouton) { return bouton ? h('div.ligne-fin', [fleche, bouton]) : fleche; };
  /* v135 : en ui2, seuls `garder` restent visibles dans l'en-tête ; les autres boutons de `liste` descendent dans « … » (ce
     sont toujours les mêmes boutons). Hors ui2, `liste` telle quelle. */
  AMX.actionsEntete = function (liste, garder) {
    liste = (liste || []).filter(Boolean);
    if (!AMX.ui2()) return liste;
    garder = (garder || []).filter(Boolean);
    var autres = liste.filter(function (el) { return garder.indexOf(el) < 0; });
    if (!autres.length) return liste;
    return [AMX.menuActions(autres.map(function (el) { return { bouton: el }; }))].concat(liste.filter(function (el) { return garder.indexOf(el) >= 0; }));
  };

  /* Palette Ctrl+K (⌘K) : pages, actions et véhicules au même endroit, au clavier. */
  function sansAccent(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function entreesPalette() {
    var out = [];
    AMX.listeSections().forEach(function (s) {
      var onglets = (s.onglets || []).filter(function (o) { return (!o.visible || o.visible()) && !o.racine && !(o.horsMenu && o.horsMenu()); });
      if (s.tuile && AMX.racineTuile(s)) out.push({ groupe: 'Pages', t: s.titre, s: 'Toutes les pages', ic: s.icone, href: '#/' + s.id });   /* 8 nov. : la page de grosses tuiles */
      if (onglets.length > 1) onglets.forEach(function (o) { out.push({ groupe: 'Pages', t: o.titre, s: s.titre, ic: s.icone, href: AMX.lien(s.id, o.id) }); });
      else out.push({ groupe: 'Pages', t: s.titre, s: '', ic: s.icone, href: s.tuile ? '#/' + s.id : AMX.lien(s.id, onglets[0] ? onglets[0].id : '') });
    });
    var voit = function (id, onglet) { return AMX.voitSource(id, onglet); };   /* 3 nov. : selon le rôle aussi */
    var actions = [
      voit('outils', 'evaluation') && AMX.voitEvaluations() && { t: 'Nouvelle évaluation', ic: 'achat', href: AMX.lien('outils', 'evaluation') },
      voit('achat') && { t: 'Nouvelle fiche d\'achat', ic: 'achat', href: AMX.lien('achat', '') },
      voit('ventes') && AMX.ventes && AMX.ventes.peutDeclarer && AMX.ventes.peutDeclarer() && { t: 'Inscrire une vente', ic: 'vente', href: AMX.lien('ventes', 'liste', { nouvelle: Date.now() }) },
      voit('service', 'rendezvous') && { t: 'Nouveau rendez-vous', ic: 'service', href: AMX.lien('service', 'rendezvous', { nouveau: 1 }) },
      voit('evalPortail', '') && AMX.representantEval() && { t: 'Demander une évaluation', ic: 'outils', href: AMX.lien('evalPortail', '', { nouvelle: Date.now() }) },
      voit('demandesEval', '') && AMX.voitEvaluations() && { t: 'Demander une évaluation', ic: 'outils', href: AMX.lien('demandesEval', '', { nouvelle: Date.now() }) },
      voit('aide') && { t: 'Écrire une suggestion', ic: 'suggestions', href: AMX.lien('aide', 'suggestions') },
      { t: 'Revenir à l\'ancienne interface', ic: 'rafraichir', faire: function () { AMX.basculerInterface(false); } }
    ];
    actions.filter(Boolean).forEach(function (a) { a.groupe = 'Actions'; a.s = a.s || ''; out.push(a); });
    return out;
  }
  AMX.palette = function () {
    if (document.documentElement.classList.contains('env-lmb')) return;   /* 3 déc. : on reste dans LMB */
    if (document.querySelector('.voile.palette')) return;
    var input = h('input.palette-saisie', { type: 'search', placeholder: 'Aller à une page, une action ou un véhicule (NIV, # stock, client…)', autocomplete: 'off', spellcheck: 'false', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-liste', 'aria-autocomplete': 'list', 'aria-label': 'Aller à' });
    var liste = h('div.palette-liste#palette-liste', { role: 'listbox', 'aria-label': 'Résultats' });
    var m = AMX.modale({ titre: 'Aller à…', classe: 'palette', sansPied: true, proteger: false, corps: h('div.palette', [input, liste, h('div.palette-aide', { text: '↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer' })]) });
    var base = entreesPalette(), choisi = 0, items = [];
    var ouvrir = function (it) { m.fermer(); if (it.faire) it.faire(); else location.hash = String(it.href).replace(/^.*#/, '#'); };
    var marquer = function (i) {
      var els = liste.querySelectorAll('.palette-item'); if (!els.length) return;
      choisi = Math.max(0, Math.min(els.length - 1, i));
      Array.prototype.forEach.call(els, function (e, k) { e.classList.toggle('sel', k === choisi); e.setAttribute('aria-selected', k === choisi ? 'true' : 'false'); });
      input.setAttribute('aria-activedescendant', els[choisi].id); els[choisi].scrollIntoView({ block: 'nearest' });
    };
    var dessiner = function () {
      var q = sansAccent(input.value.trim()), mots = q.split(/\s+/).filter(Boolean);
      items = base.filter(function (it) { var t = sansAccent(it.t + ' ' + it.s); return mots.every(function (m2) { return t.indexOf(m2) >= 0; }); });
      if (!q) items = items.filter(function (it) { return it.groupe === 'Actions'; }).concat(items.filter(function (it) { return it.groupe === 'Pages'; }));
      if (q.length >= 2 && AMX.recherche) {
        var cie = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
        var r = AMX.recherche.resultats(input.value.trim(), cie);
        r.vehicules.slice(0, 8).forEach(function (g) {
          var titre = '', href = '';
          g.items.forEach(function (i) { if (!titre && i.src.modele) titre = i.src.modele(i.x) || ''; var p = i.src.puce(i.x); if (!href && p.principal) href = p.href; });
          if (!href && g.items.length) href = g.items[0].src.puce(g.items[0].x).href;
          items.push({ groupe: 'Véhicules', t: titre || g.vin, s: g.vin + (g.cie ? ' · ' + (AMX.COMPAGNIES_TOUTES[g.cie] || g.cie) : ''), ic: 'voiture', href: href });
        });
        (r.aVendre || []).slice(0, 4).forEach(function (g) {   /* 6 nov. : les annonces des Opportunités d'achat */
          var i0 = g.items[0], p0 = i0.src.puce(i0.x);
          items.push({ groupe: 'À vendre sur les plateformes', t: i0.src.titre(i0.x), s: (i0.src.sous(i0.x) || '') + (Number(i0.x.prix) > 0 ? ' · ' + AMX.fmtArgent(Number(i0.x.prix)) : ''), ic: 'voiture', href: p0.href });
        });
        if (r.enLecture.length) items.push({ groupe: 'Véhicules', t: 'Recherche en cours…', s: r.enLecture.join(', '), ic: 'recherche', inactif: true });
      }
      AMX.vider(liste);
      var groupe = '';
      items.forEach(function (it, k) {
        if (it.groupe !== groupe) { groupe = it.groupe; liste.appendChild(h('div.palette-groupe', { text: groupe })); }
        var el = h(it.inactif ? 'div.palette-item.inactif' : 'a.palette-item', { id: 'palette-o-' + k, role: 'option', href: it.inactif || it.faire ? null : it.href }, [h('span.ic', { html: ICONES[it.ic] || ICONES.chevron }), h('span.t', { text: it.t }), it.s ? h('span.s', { text: it.s }) : null]);
        if (!it.inactif) el.addEventListener('click', function (e) { e.preventDefault(); ouvrir(it); });
        liste.appendChild(el);
      });
      if (!items.length) liste.appendChild(h('div.palette-vide', { text: 'Rien trouvé pour « ' + input.value.trim() + ' ».' }));
      marquer(0);
    };
    input.addEventListener('input', AMX.debounce(dessiner, 90));
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); marquer(choisi + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); marquer(choisi - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); var vrais = items.filter(function (it) { return true; }); var it = vrais[choisi]; if (it && !it.inactif) ouvrir(it); }
    });
    if (AMX.recherche && AMX.recherche.prechauffer) AMX.recherche.prechauffer(function () { if (document.body.contains(liste) && input.value.trim().length >= 2) dessiner(); });
    dessiner();
  };
  document.addEventListener('keydown', function (e) {
    if (!(e.metaKey || e.ctrlKey) || String(e.key).toLowerCase() !== 'k' || e.altKey || e.shiftKey) return;
    if (!AMX.ui2() || !AMX.session.courriel || !document.getElementById('appli') || !document.getElementById('appli').classList.contains('pret')) return;
    e.preventDefault(); AMX.palette();
  });

  /* 3 déc. (Maxime : « quand on navigue dans LMB, les menus qui ne s'appliquent pas à LMB doivent être exclus et on reste dans
     l'environnement LMB ») : html.env-lmb tant qu'on est sur Vente › LMB (nouvelle interface) — menu de gauche propre à LMB, ni
     recherche du groupe, ni palette, ni fil ; on sort par « Retour aux concessions » ou le choix de concession. */
  function majEnvLmb() {
    var oui = AMX.ui2() && surLmb(), de = document.documentElement;
    de.classList.toggle('env-lmb', oui);
    document.querySelectorAll('#barre a.marque').forEach(function (a) { a.setAttribute('href', oui ? '#/vente/lmb?page=actives' : (AMX.sections.accueil ? '#/accueil' : '#/')); });
    return oui;
  }
  function menuLmb(cote) {
    var inst = courante.instance, enf = (inst && inst.enfant) || inst || {};
    var v = /[?&]page=([^&]*)/.exec(location.hash); v = enf.vue || (v ? decodeURIComponent(v[1]) : 'actives');
    var lien = function (titre, q, actif) { return h('li', [h('a' + (actif ? '.actif' : ''), { href: '#/vente/lmb?' + q, 'aria-current': actif ? 'page' : null, onclick: function () { setTimeout(majCote, 60); } }, [h('span.t', { text: titre })])]); };
    cote.appendChild(h('a.cote-marque', { href: '#/vente/lmb?page=actives', title: 'Location LMB' }, [h('img', { src: 'assets/logo.png', alt: 'Location LMB' })]));
    cote.appendChild(h('ul.cote-liste', [h('li.cote-tuile.actif.ouvert', [
      h('div.cote-ligne', [h('a.cote-titre', { href: '#/vente/lmb?page=actives' }, [h('span.ic', { html: ICONES.voiture || '' }), h('span', { text: 'Location LMB' })])]),
      h('ul.cote-onglets', [lien('Locations actives', 'page=actives', v === 'actives'), lien('Résumé', 'page=resume', v === 'resume'), AMX.lmb && AMX.lmb.pdfDePhotos ? lien('Dossiers papier', 'page=dossiers', v === 'dossiers') : null, lien('Nouvelle location', 'geste=nouvelle'), lien('Contrats', 'geste=contrats'), lien('Réglages des contrats', 'geste=reglages')])
    ])]));
    cote.appendChild(h('div.cote-pied', [
      h('a.cote-palette', { href: AMX.sections.accueil ? '#/accueil' : '#/', text: '‹ Retour aux concessions' }),
      h('button.cote-epingle', { type: 'button', text: coteEpingle() ? 'Cacher le menu automatiquement' : 'Garder le menu affiché', onclick: function () { AMX.memo.ecrire(COTE_MEMO, coteEpingle() ? '' : '1'); coteAuto(); cote.classList.remove('visible'); majCote(); } })
    ]));
  }
  if (!document.getElementById('css-env-lmb')) { var csLmb = document.createElement('style'); csLmb.id = 'css-env-lmb'; csLmb.textContent = 'html.env-lmb .recherche-globale, html.env-lmb #sous-barre, html.env-lmb .hub-fil, html.env-lmb #barre nav, html.env-lmb .scan-recherche { display: none !important; } html.env-lmb a.cote-palette { text-decoration: none; }'; document.head.appendChild(csLmb); }
  function majNav(id) {
    majEnvLmb();
    document.querySelectorAll('#barre nav a').forEach(function (a) { var ici = a.dataset.section === id; a.classList.toggle('actif', ici); if (ici) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var cie = document.querySelector('#barre .cie-globale'); if (cie && cie.__maj) cie.__maj();   /* 3 nov. : « Location LMB » quand on est dans LMB */
    majCote();
  }
  function dessinerSousBarre(sec, ong) {
    var sb = document.getElementById('sous-barre');
    AMX.vider(sb);
    var onglets = sec.tuile ? AMX.ongletsMenu(sec) : (sec.onglets || []).filter(function (o) { return !o.visible || o.visible(); });
    if (!onglets.length) { sb.style.display = 'none'; document.documentElement.style.setProperty('--sous-h', '0px'); return; }
    sb.style.display = 'flex'; document.documentElement.style.setProperty('--sous-h', '44px');
    onglets.forEach(function (o) {
      var c = o.compteur ? o.compteur() : null;
      var ici = !!ong && sousOnglet(sec.onglets, ong, o.id);   /* 3 nov. : la page de choix reste allumée sous ses pages (8 nov. : sur plusieurs niveaux) */
      sb.appendChild(h('a' + (ici ? '.actif' : ''), { href: AMX.lien(sec.id, o.id), 'aria-current': ici ? 'page' : null }, [o.titre, (c !== null && c !== undefined && c !== '') ? h('span.compteur', { text: String(c) }) : null]));
    });
    sb.appendChild(h('div.espace'));
    /* 19 nov. : les vues de l'onglet actif ne sont plus ici — elles sont dans la page (Tuile.dessinerVues). */
    if (sec.outils) { var out = h('div.outils'); sec.outils(out); sb.appendChild(out); }
    var sansVues = !sb.querySelector('.outils');
    sb.classList.toggle('sans-vues', sansVues);
    if (AMX.ui2() && sansVues && bureauUi2()) document.documentElement.style.setProperty('--sous-h', '0px');
    /* 9 déc. : sur téléphone aussi, une tuile n'a plus sa rangée d'onglets en haut — la barre du bas mène aux grosses tuiles,
       et chaque page a « ‹ Tuile » et son menu de pages voisines. */
    else if (AMX.ui2() && sansVues && sec.tuile) { sb.style.display = 'none'; document.documentElement.style.setProperty('--sous-h', '0px'); }
    majCote();
  }

  /* --------------------------- Cache inventaire ------------------------- */
  /* --------------------------- Cache local (v=39) --------------------------
     Vitesse (Maxime, 6 oct. soir) : Google met 1,5 à 11 s à répondre, même pour
     une réponse que le script sort en 1 s. Donc on garde les grosses listes dans
     localStorage et on les affiche TOUT DE SUITE au prochain chargement, puis on
     rafraîchit en arrière-plan (l'écran se redessine si ça a changé). Le serveur
     reste la vérité ; le cache n'est qu'une avance. */
  AMX.cacheLocal = {
    lire: function (cle, maxAge) {
      try {
        var t = localStorage.getItem('amx_cache_' + cle); if (!t) return null;
        var o = JSON.parse(t);
        if (!o || !o.quand || (maxAge && Date.now() - o.quand > maxAge)) return null;
        return o;
      } catch (e) { return null; }
    },
    ecrire: function (cle, donnees) {
      try { ecrireStockage('amx_cache_' + cle, JSON.stringify({ quand: Date.now(), donnees: donnees })); } catch (e) { /* trop gros : tant pis */ }
    },
    oublier: function (cle) {
      try { localStorage.removeItem('amx_cache_' + cle); localStorage.removeItem('amx_cache_' + cle + '_gz'); } catch (e) {}
      idbOp('readwrite', function (st) { return st.delete(cle); }).catch(function () {});
    },
    // 16 oct. : copies des grosses réponses (neufs, portail, résultats, OpenLane…), asynchrones.
    // 9 nov. (vitesse) : dans IndexedDB plutôt que localStorage. localStorage n'a qu'environ 5 Mo pour tout le site : mesuré le
    // 9 nov., les copies se chassaient l'une l'autre (OpenLane 4,2 Mo, Occasion et Service 760 Ko chacune…) et Neufs, Ventes,
    // Équité repartaient de zéro (12 à 42 s). IndexedDB garde des centaines de Mo, sans compression. Repli sur l'ancienne façon
    // (gzip dans localStorage) si IndexedDB n'est pas offert. Tout est effacé à la déconnexion (viderTout).
    ecrireGz: function (cle, donnees) {
      var gen = idbGen, quand = Date.now();
      return idbOp('readwrite', function (st) { return gen === idbGen ? st.put({ quand: quand, donnees: donnees }, cle) : null; }).then(function () {
        if (gen !== idbGen) return false;
        try { localStorage.removeItem('amx_cache_' + cle + '_gz'); } catch (e) {}   // l'ancienne copie compressée libère sa place
        return true;
      }).catch(function () { return gen === idbGen ? ecrireGzLocal(cle, donnees, quand) : false; });
    },
    lireGz: function (cle, maxAge) {
      return idbOp('readonly', function (st) { return st.get(cle); }).catch(function () { return null; }).then(function (o) {
        if (o && o.quand && o.donnees !== undefined) return (maxAge && Date.now() - o.quand > maxAge) ? null : { quand: o.quand, donnees: o.donnees };
        return lireGzLocal(cle, maxAge);
      });
    },
    /** 9 nov. : efface toutes les copies d'IndexedDB (déconnexion, connexion d'une autre personne). */
    viderTout: function () { idbGen++; return idbOp('readwrite', function (st) { return st.clear(); }).catch(function () {}); }
  };
  function ecrireGzLocal(cle, donnees, quand) {
    if (!GZ_ECRIRE_POSSIBLE) return Promise.resolve(false);
    return gonfler(JSON.stringify(donnees)).then(function (b64) {
      if (b64.length > CACHE_GZ_MAX) return false;
      return ecrireStockage('amx_cache_' + cle + '_gz', JSON.stringify({ quand: quand || Date.now(), gz: b64 }));
    }).catch(function () { return false; });
  }
  function lireGzLocal(cle, maxAge) {
    if (!GZ_POSSIBLE) return Promise.resolve(null);
    var o; try { var t = localStorage.getItem('amx_cache_' + cle + '_gz'); o = t ? JSON.parse(t) : null; } catch (e) { o = null; }
    if (!o || !o.quand || !o.gz || (maxAge && Date.now() - o.quand > maxAge)) return Promise.resolve(null);
    return degonfler(o.gz).then(function (t2) { return { quand: o.quand, donnees: JSON.parse(t2) }; }).catch(function () { return null; });
  }
  /* IndexedDB : une base « amx_copies », un magasin « c » (clé = nom de la copie, valeur = { quand, donnees }).
     Ouverture une fois ; si elle échoue (navigateur qui refuse, mode très restreint) on n'essaie plus et on reste sur localStorage. */
  var IDB_NOM = 'amx_copies', IDB_MAGASIN = 'c', idbPromesse = null, idbHS = false, idbGen = 0;
  function idbOuvrir() {
    if (idbHS) return Promise.reject(new Error('IndexedDB indisponible'));
    if (idbPromesse) return idbPromesse;
    idbPromesse = new Promise(function (ok, ko) {
      var fini = false, fin = function (f, v) { if (fini) return; fini = true; clearTimeout(minuterie); f(v); };
      var minuterie = setTimeout(function () { fin(ko, new Error('IndexedDB trop lent')); }, 4000);
      try {
        if (typeof indexedDB === 'undefined' || !indexedDB) return fin(ko, new Error('IndexedDB absent'));
        var r = indexedDB.open(IDB_NOM, 1);
        r.onupgradeneeded = function () { var db = r.result; if (!db.objectStoreNames.contains(IDB_MAGASIN)) db.createObjectStore(IDB_MAGASIN); };
        r.onsuccess = function () { var db = r.result; db.onversionchange = function () { try { db.close(); } catch (e) {} idbPromesse = null; }; fin(ok, db); };
        r.onerror = function () { fin(ko, r.error || new Error('IndexedDB refusé')); };
        r.onblocked = function () { fin(ko, new Error('IndexedDB bloqué')); };
      } catch (e) { fin(ko, e); }
    });
    idbPromesse.catch(function () { idbHS = true; idbPromesse = null; });
    return idbPromesse;
  }
  function idbOp(mode, faire) {
    return idbOuvrir().then(function (db) {
      return new Promise(function (ok, ko) {
        var tx, req, res;
        try { tx = db.transaction(IDB_MAGASIN, mode); req = faire(tx.objectStore(IDB_MAGASIN)); } catch (e) { ko(e); return; }
        if (req) req.onsuccess = function () { res = req.result; };
        tx.oncomplete = function () { ok(res); };
        tx.onerror = function () { ko(tx.error || new Error('IndexedDB')); };
        tx.onabort = function () { ko(tx.error || new Error('IndexedDB annulé')); };
      });
    });
  }
  var CACHE_GZ_MAX = 900000;   // ~900 Ko de base64 par copie, au-delà on n'encombre pas le navigateur
  var GZ_ECRIRE_POSSIBLE = GZ_POSSIBLE && (typeof CompressionStream === 'function');
  function gonfler(texte) {
    return new Response(new Blob([texte]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function (buf) {
      var octets = new Uint8Array(buf), s = '', PAS = 8192;
      for (var i = 0; i < octets.length; i += PAS) s += String.fromCharCode.apply(null, octets.subarray(i, i + PAS));
      return btoa(s);
    });
  }
  // Heure d'une copie locale, en clair (« hier 16 h 02 », « il y a 12 min »).
  AMX.copieTexte = function (quand) {
    if (!quand) return '';
    var d = Date.now() - quand, m = Math.round(d / 60000);
    if (m < 1) return 'à l\'instant';
    if (m < 60) return 'il y a ' + m + ' min';
    var dt = new Date(quand), hh = dt.getHours() + ' h ' + String(dt.getMinutes()).padStart(2, '0');
    var auj = new Date(); auj.setHours(0, 0, 0, 0);
    if (quand >= auj.getTime()) return 'aujourd\'hui ' + hh;
    if (quand >= auj.getTime() - 86400000) return 'hier ' + hh;
    return AMX.fmtDate ? AMX.fmtDate(dt) + ' ' + hh : dt.toLocaleDateString('fr-CA') + ' ' + hh;
  };
  var CACHE_LOCAL_MAX = 7 * 86400000;   // au-delà d'une semaine on ne s'en sert plus

  // Partagé entre les sections : la liste US / CAN / DETAIL, rechargée sur
  // demande, et un index par VIN pour la recherche globale et les offres.
  // v=39 : les trois registres arrivent en UNE requête (?registres=1, cache
  // serveur 120 s, ?frais=1 après une écriture) au lieu de trois — mesuré le
  // 6 oct. : 3 × 4-5 s en série contre 2-3 s pour l'ensemble — et le dernier
  // état est gardé dans localStorage pour s'afficher d'un coup au chargement.
  var FEUILLES = AMX.FEUILLES = ['US', 'CAN', 'DETAIL'];
  var cache = { US: null, CAN: null, DETAIL: null, quand: {} };
  var promesses = {};
  var promesseTout = null;
  (function () {   // avance depuis le cache local
    var o = AMX.cacheLocal.lire('registres', CACHE_LOCAL_MAX);
    if (o && o.donnees) FEUILLES.forEach(function (f) { if (Array.isArray(o.donnees[f])) { cache[f] = o.donnees[f]; cache[f].forEach(function (v) { v._feuille = f; }); cache.quand[f] = o.quand; } });
  })();
  function sauverRegistres() { AMX.cacheLocal.ecrire('registres', { US: cache.US || [], CAN: cache.CAN || [], DETAIL: cache.DETAIL || [] }); }
  function poserFeuille(feuille, liste) {
    liste.forEach(function (v) { v._feuille = feuille; });
    cache[feuille] = liste; cache.quand[feuille] = Date.now();
    document.dispatchEvent(new CustomEvent('amx:inventaire', { detail: { feuille: feuille } }));
  }
  // Les trois registres d'un coup ; repli sur ?sheet= par feuille si le script en ligne ne connaît pas encore la route.
  // `force` = relire le serveur (son cache de 120 s suffit : il est vidé à chaque écriture) ;
  // `force === 'frais'` = le bouton Rafraîchir : on exige un recalcul (?frais=1, ~5 s de plus).
  function chargerTout(force) {
    if (promesseTout) return promesseTout;
    promesseTout = AMX.get(force === 'frais' ? { registres: 1, frais: 1 } : { registres: 1 }).then(function (d) {
      if (!d || !d.ok || !Array.isArray(d.US)) throw new Error('route registres absente');
      FEUILLES.forEach(function (f) { poserFeuille(f, Array.isArray(d[f]) ? d[f] : []); });
      sauverRegistres();
      promesseTout = null;
      return cache;
    }, function (e) {
      promesseTout = null;
      if (!/registres absente/.test(String(e && e.message))) throw e;
      return Promise.all(FEUILLES.map(function (f) { return AMX.get({ sheet: f }).then(function (d) { poserFeuille(f, (d && d.vehicules) || []); }); })).then(function () { sauverRegistres(); return cache; });
    });
    return promesseTout;
  }
  AMX.inventaire = {
    lire: function (feuille, force) {
      if (!force && cache[feuille]) return Promise.resolve(cache[feuille]);
      if (promesses[feuille]) return promesses[feuille];
      promesses[feuille] = chargerTout(force).then(function () { delete promesses[feuille]; return cache[feuille] || []; }, function (e) { delete promesses[feuille]; throw e; });
      return promesses[feuille];
    },
    remplacer: function (feuille, liste) { if (Array.isArray(liste)) { poserFeuille(feuille, liste); sauverRegistres(); } },
    // 7 oct. (vitesse) : retouche UN véhicule en place (mise à jour optimiste avant la réponse du
    // serveur, ou `vehicule` renvoyé par lui). Renvoie les anciennes valeurs pour pouvoir revenir en
    // arrière, ou null si le véhicule n'est pas dans la liste. `cle` = id ou NIV.
    retoucher: function (feuille, cle, champs) {
      var l = cache[feuille]; if (!l || !champs) return null;
      var k = String(cle || '').toUpperCase(), v = null;
      for (var i = 0; i < l.length; i++) { if (String(l[i].id) === String(cle) || String(l[i].vin).toUpperCase() === k) { v = l[i]; break; } }
      if (!v) return null;
      var avant = {};
      Object.keys(champs).forEach(function (c) { avant[c] = v[c]; v[c] = champs[c]; });
      sauverRegistres();
      return avant;
    },
    enCache: function (feuille) { return cache[feuille]; },
    quand: function (feuille) { return cache.quand[feuille] || 0; },
    tout: function (force) {
      var manque = FEUILLES.some(function (f) { return !cache[f]; });
      var p = (force || manque) ? chargerTout(force).catch(function () { return cache; }) : Promise.resolve(cache);
      return p.then(function () { return [].concat(cache.US || [], cache.CAN || [], cache.DETAIL || []); });
    },
    precharger: function () { if (FEUILLES.some(function (f) { return !cache[f]; }) || Date.now() - Math.min(cache.quand.US || 0, cache.quand.CAN || 0, cache.quand.DETAIL || 0) > 120000) chargerTout(false).catch(function () {}); },
    parVin: function (vin) {
      vin = String(vin || '').toUpperCase();
      for (var i = 0; i < FEUILLES.length; i++) { var l = cache[FEUILLES[i]]; if (!l) continue; for (var j = 0; j < l.length; j++) if (String(l[j].vin).toUpperCase() === vin) return l[j]; }
      return null;
    },
    nomFeuille: function (f) { return { US: 'É.-U.', CAN: 'Canada', DETAIL: 'Detail' }[f] || f; },
    vider: function () { FEUILLES.forEach(function (f) { cache[f] = null; }); cache.quand = {}; AMX.cacheLocal.oublier('registres'); },
    // 26 oct. : retirer des NIV de la liste en mémoire (après une suppression) sans relire le serveur.
    retirer: function (feuille, vins) {
      var k = {}; (vins || []).forEach(function (v) { k[String(v).toUpperCase()] = true; });
      if (cache[feuille]) { poserFeuille(feuille, cache[feuille].filter(function (v) { return !k[String(v.vin).toUpperCase()]; })); sauverRegistres(); }
    }
  };
  /* 26 oct. — Maxime : « je dois pouvoir effacer des inventaires peu importe où je les vois », « plus d'un véhicule à la
     fois ». Une seule suppression pour toutes les pages (Occasion, Analyse occasion, Prix du marché, Suivi service) : le registre
     de chaque NIV est retrouvé en mémoire, une confirmation (taper SUPPRIMER), puis deleteByVinBulk par registre (droit
     « Supprimer »). La liste en mémoire est mise à jour (événement amx:inventaire) : chaque page le retire tout de suite.
     opts.feuille = registre par défaut d'un NIV absent de la mémoire. Renvoie la liste des NIV supprimés (null si annulé). */
  /* 26 oct. : les occasions effacées à la main que le DMS et D2C ne rajoutent plus (Supprimes.gs) — liste et « Laisser revenir ». */
  AMX.inventaire.effaces = function () {
    var corps = h('div', [h('p.doux', { text: 'Lecture…' })]);
    var m = AMX.modale({ titre: 'Occasions effacées', corps: corps, large: true, proteger: false, boutons: [{ texte: 'Fermer' }] });
    var dessiner = function (r) {
      AMX.vider(corps);
      corps.appendChild(h('p.doux.petit', { style: { marginTop: 0 }, text: 'Une occasion effacée du registre n\'est pas rajouté par la relecture du DMS, de la Synchro ou de D2C pendant ' + (r.jours || 365) + ' jours. Il revient seulement sous un nouveau # stock (repris plus tard en échange) ou si on l\'ajoute à la main.' }));
      if (!r.supprimes.length) { corps.appendChild(h('p', { text: 'Aucune occasion effacée pour l\'instant.' })); return; }
      var tb = h('tbody');
      r.supprimes.forEach(function (x) {
        var lever = r.peutLever ? h('button.btn.petit', { type: 'button', text: 'Laisser revenir', onclick: function () {
          lever.classList.add('occupe');
          AMX.post({ action: 'usageSupprimeLever', vin: x.vin }).then(function (y) { if (!y || y.refuse || y.ok === false) throw new Error((y && y.erreur) || 'Refusé'); AMX.toast(y.message || 'Fait', 'ok', 6000); charger(); }, function (e) { lever.classList.remove('occupe'); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
        } }) : null;
        tb.appendChild(h('tr', [
          h('td', [h('b', { text: x.modele || '—' }), h('span.sous.mono', { style: { display: 'block' }, text: x.vin + (x.stock ? ' · #' + x.stock : '') })]),
          h('td', { text: ((AMX.COMPAGNIES_TOUTES || {})[x.compagnie] || x.compagnie || '—') + (x.registre ? ' · ' + (AMX.inventaire.nomFeuille ? AMX.inventaire.nomFeuille(x.registre) : x.registre) : '') }),
          h('td', [h('span', { text: AMX.fmtDate(x.le, true) }), h('span.sous', { style: { display: 'block' }, text: x.par || '' })]),
          h('td', { text: x.revu ? 'Proposé de nouveau par ' + x.revuPar + ' le ' + AMX.fmtDateCourte(String(x.revu).slice(0, 10)) : '—' }),
          h('td', [lever])
        ]));
      });
      corps.appendChild(h('div', { style: { overflowX: 'auto' } }, [h('table.tableau', [h('thead', [h('tr', ['Véhicule', 'Concession', 'Effacé le', 'Depuis', ''].map(function (t) { return h('th', { text: t }); }))]), tb])]));
    };
    var charger = function () {
      AMX.get({ usagesSupprimes: 1 }, { secours: false }).then(function (r) {
        if (!r || r.refuse || r.ok === false) throw new Error((r && r.erreur) || 'Refusé');
        if (!Array.isArray(r.supprimes)) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Supprimes.gs).');
        dessiner(r);
      }).catch(function (e) { AMX.vider(corps); corps.appendChild(h('p', { text: AMX.erreurTexte(e) })); });
    };
    charger();
    return m;
  };
  AMX.inventaire.supprimer = function (vins, opts) {
    opts = opts || {};
    if (!AMX.perm('supprimer')) { AMX.toast('Supprimer des véhicules demande le droit « Supprimer » (Admin › Droits).', 'attention', 7000); return Promise.resolve(null); }
    var par = {}, liste = [], vus = {};
    (vins || []).forEach(function (vin) {
      var k = String(vin || '').toUpperCase(); if (!k || vus[k]) return; vus[k] = true;
      var v = AMX.inventaire.parVin(k), f = (v && v._feuille) || opts.feuille || '';
      if (!f) return;
      (par[f] = par[f] || []).push(k); liste.push(v || { vin: k });
    });
    if (!liste.length) { AMX.toast('Aucun de ces véhicules n\'est au registre (déjà supprimés ?).', 'attention'); return Promise.resolve(null); }
    var n = liste.length;
    var noms = liste.slice(0, 6).map(function (v) { return (v.modele || v.vin) + (v.stock ? ' (# ' + v.stock + ')' : ''); }).join(' · ') + (n > 6 ? ' · et ' + (n - 6) + ' autre' + (n - 6 > 1 ? 's' : '') : '');
    var titre = n > 1 ? 'Supprimer ' + n + ' véhicules' : 'Supprimer le véhicule';
    var message = noms + '. Retiré' + (n > 1 ? 's' : '') + ' du registre pour de bon — et donc de l\'analyse, du prix du marché et du suivi service. La relecture du DMS ou de D2C ne ' + (n > 1 ? 'les' : 'le') + ' rajoutera pas (sauf sous un nouveau # stock). Tapez SUPPRIMER pour confirmer.';
    return AMX.confirmerSaisie(titre, message, 'SUPPRIMER', { ok: n > 1 ? 'Supprimer les ' + n : 'Supprimer', danger: true }).then(function (ok) {
      if (!ok) return null;
      var feuilles = Object.keys(par), faits = [], refus = [], introuvables = [];
      var suite = Promise.resolve();
      feuilles.forEach(function (f) {
        suite = suite.then(function () {
          return AMX.post({ action: 'deleteByVinBulk', sheet: f, vins: par[f] }, { secours: false }).then(function (d) {
            if (!d || d.refuse || d.ok === false) { refus.push((d && (d.erreur || d.message)) || 'refusé'); return; }
            var absents = d.notFound || [];
            introuvables = introuvables.concat(absents);
            if (Array.isArray(d.vehicules)) AMX.inventaire.remplacer(f, d.vehicules); else AMX.inventaire.retirer(f, par[f]);
            faits = faits.concat(par[f].filter(function (v) { return absents.indexOf(v) < 0; }));
          });
        });
      });
      return suite.then(function () {
        if (refus.length) AMX.toast('Suppression refusée : ' + refus[0], 'erreur', 8000);
        if (faits.length) AMX.toast(faits.length + ' véhicule' + (faits.length > 1 ? 's' : '') + ' supprimé' + (faits.length > 1 ? 's' : '') + (introuvables.length ? ' · ' + introuvables.length + ' déjà absent' + (introuvables.length > 1 ? 's' : '') : ''), 'ok');
        try { document.dispatchEvent(new CustomEvent('amx:supprimes', { detail: { vins: faits } })); } catch (e) {}
        return faits;
      }, function (e) { AMX.toast('Suppression : ' + AMX.erreurTexte(e) + ' — rechargez la page pour voir ce qui a été fait.', 'erreur', 9000); return null; });
    });
  };

  /* ------------------------- Fiche d'achat (lecture) ---------------------- */
  // Les autres sections (panneau d'inventaire) lisent la fiche d'achat d'un
  // véhicule pour en montrer le rapport d'état eBlock et les dommages
  // répertoriés. Petit cache en mémoire ; la section Fiche d'achat l'invalide
  // quand elle enregistre.
  var fichesCache = {};
  AMX.ficheDe = function (vin, force) {
    var k = String(vin || '').toUpperCase();
    if (!k) return Promise.resolve(null);
    if (!force && fichesCache[k]) return fichesCache[k];
    fichesCache[k] = AMX.get({ ficheVin: k }).then(function (d) {
      return (d && d.trouve) ? (d.donnees || {}) : null;
    }).catch(function (e) { delete fichesCache[k]; throw e; });
    return fichesCache[k];
  };
  AMX.ficheOublier = function (vin) { delete fichesCache[String(vin || '').toUpperCase()]; };
  // Lien de partage d'un véhicule acheté sur eBlock (rapport d'état, photos).
  AMX.eblockValide = function (lien) { var l = String(lien || '').trim(); return /^https:\/\/(graph|app)\.eblock\.com\/\S+/i.test(l) ? l : ''; };
  // « Hood, Tires / Rims » ou une ligne par dommage → liste propre sans doublon.
  AMX.listeDommages = function (texte) {
    var vus = {}, out = [];
    String(texte || '').split(/\r?\n|;|,(?!\s*\d)/).forEach(function (s) { s = s.trim(); if (s && !vus[s.toLowerCase()]) { vus[s.toLowerCase()] = 1; out.push(s); } });
    return out;
  };
  // Nombre de dommages d'une liste : « Capot ×2 » en compte deux (comme les photos d'eBlock).
  AMX.nbDommages = function (liste) { return (liste || []).reduce(function (n, x) { var m = String(x).match(/×\s*(\d+)\s*$/); return n + (m ? parseInt(m[1], 10) : 1); }, 0); };

  /* -------------------------- Logos des marques --------------------------- */
  // Dans la liste, la vignette d'un véhicule sans photo montre le logo du
  // constructeur plutôt que « HYU ». Ordre d'essai : un fichier déposé dans
  // assets/marques/<marque>.png (logo officiel du fabricant, à fournir), puis
  // l'icône du site du constructeur (service d'icônes de Google), puis les
  // trois premières lettres si rien ne charge.
  var DOMAINES_MARQUES = {
    CHEVROLET: 'chevrolet.com', GMC: 'gmc.com', BUICK: 'buick.com', CADILLAC: 'cadillac.com',
    FORD: 'ford.com', LINCOLN: 'lincoln.com', RAM: 'ramtrucks.com', JEEP: 'jeep.com', DODGE: 'dodge.com', CHRYSLER: 'chrysler.com',
    HYUNDAI: 'hyundaiusa.com', KIA: 'kia.com', GENESIS: 'genesis.com', TOYOTA: 'toyota.com', LEXUS: 'lexus.com',
    HONDA: 'honda.com', ACURA: 'acura.com', NISSAN: 'nissanusa.com', INFINITI: 'infinitiusa.com', MAZDA: 'mazdausa.com', SUBARU: 'subaru.com',
    VOLKSWAGEN: 'vw.com', VW: 'vw.com', AUDI: 'audiusa.com', BMW: 'bmwusa.com', MINI: 'miniusa.com', 'MERCEDES-BENZ': 'mbusa.com', MERCEDES: 'mbusa.com',
    PORSCHE: 'porsche.com', TESLA: 'tesla.com', VOLVO: 'volvocars.com', 'LAND': 'landroverusa.com', 'LAND ROVER': 'landroverusa.com', JAGUAR: 'jaguarusa.com',
    MITSUBISHI: 'mitsubishicars.com', RIVIAN: 'rivian.com', POLESTAR: 'polestar.com', 'ALFA': 'alfaromeousa.com', 'ALFA ROMEO': 'alfaromeousa.com', FIAT: 'fiatusa.com',
    MASERATI: 'maserati.com', LUCID: 'lucidmotors.com', 'RANGE': 'landroverusa.com', 'RANGE ROVER': 'landroverusa.com',
    SATURN: 'gm.com', PONTIAC: 'gm.com', SMART: 'mbusa.com', SCION: 'toyota.com', SUZUKI: 'globalsuzuki.com', ISUZU: 'isuzu.com', HUMMER: 'gmc.com'
  };
  // Seules les marques connues ont une icône : pour un mot inattendu
  // (« (modèle », « RANGE »…), deviner un domaine afficherait n'importe quoi.
  AMX.domaineMarque = function (marque) {
    return DOMAINES_MARQUES[String(marque || '').trim().toUpperCase()] || '';
  };
  // Logos officiels déposés dans le dépôt (assets/marques/…), par marque en
  // majuscules. Vide = on prend l'icône du site du constructeur. On ne tente
  // pas le fichier à l'aveugle : chaque essai manqué ferait un 404 par ligne.
  AMX.LOGOS_LOCAUX = {};
  AMX.logoMarque = function (marque, cls) {
    var m = String(marque || '').trim().toUpperCase();
    var abrege = m.slice(0, 3) || '—';
    var el = h('span.logo-marque' + (cls ? '.' + cls : ''), { title: m || 'Marque inconnue' });
    var domaine = AMX.domaineMarque(m);
    var local = AMX.LOGOS_LOCAUX[m] || '';
    if (!m || (!domaine && !local)) { el.textContent = abrege; el.classList.add('texte'); return el; }
    var favicon = domaine ? 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(domaine) + '&sz=64' : '';
    var img = h('img', { alt: m, loading: 'lazy', decoding: 'async', src: local || favicon });
    img.addEventListener('error', function () {
      if (local && favicon && img.src.indexOf(local) >= 0) { img.src = favicon; return; }
      AMX.vider(el); el.textContent = abrege; el.classList.add('texte');
    });
    el.appendChild(img);
    return el;
  };

  /* ------------------------------ CARFAX --------------------------------- */
  // Liens publics des rapports CARFAX Canada (vhr.carfax.ca/?id=…), par VIN,
  // tirés du compte concessionnaire. Cache partagé par les sections.
  var carfaxCache = null, carfaxPromesse = null, carfaxFrais = null, carfaxCopieLue = false;
  /* 16 nov. (Maxime : « le CARFAX est là mais c'est long à loader ») : ?carfaxLiens=1 prend 8 à 9 s (367 Ko). La dernière
     réponse est gardée dans le navigateur (IndexedDB, AMX.cacheLocal, effacée à la déconnexion) : les liens s'affichent tout de
     suite à l'ouverture suivante, et la réponse du serveur les remplace en arrière-plan (événement amx:carfax). */
  function carfaxRelire() {
    if (carfaxFrais) return carfaxFrais;
    carfaxFrais = AMX.get({ carfaxLiens: 1 }, { copie: 'carfax_liens', discret: true }).then(function (d) {
      carfaxFrais = null; carfaxCache = (d && d.liens) || carfaxCache || {};
      document.dispatchEvent(new CustomEvent('amx:carfax'));
      return carfaxCache;
    }, function (e) { carfaxFrais = null; if (!carfaxCache) carfaxCache = {}; throw e; });
    return carfaxFrais;
  }
  AMX.carfax = {
    valide: function (lien) { var l = String(lien || '').trim(); return /^https:\/\/vhr\.carfax\.ca\/(?:[a-z]{2}\/)?(?:main)?\?id=[^\s&]+/i.test(l) ? l : ''; },
    charger: function (force) {
      if (force) return carfaxRelire();
      if (carfaxCache) return Promise.resolve(carfaxCache);
      if (carfaxPromesse) return carfaxPromesse;
      var frais = carfaxRelire();
      if (carfaxCopieLue || !AMX.cacheLocal || !AMX.cacheLocal.lireGz) return frais;
      carfaxCopieLue = true;
      carfaxPromesse = AMX.cacheLocal.lireGz('carfax_liens', 7 * 864e5).then(function (o) {
        carfaxPromesse = null;
        var l = o && o.donnees && o.donnees.liens;
        if (l && !carfaxCache) { carfaxCache = l; frais.catch(function () {}); document.dispatchEvent(new CustomEvent('amx:carfax')); return carfaxCache; }
        return frais;
      }, function () { carfaxPromesse = null; return frais; });
      return carfaxPromesse;
    },
    lien: function (vin) { return (carfaxCache && carfaxCache[String(vin || '').toUpperCase()]) || ''; },
    enCache: function () { return carfaxCache; },
    // Enregistre un ou plusieurs liens : [{vin, lien}] ; lien vide = effacer.
    enregistrer: function (liens) {
      return AMX.post({ action: 'carfaxLiens', liens: liens }).then(function (d) {
        AMX.verifier(d, 'Enregistrement impossible');
        carfaxCache = carfaxCache || {};
        (d.enregistres || []).forEach(function (vin) {
          var l = liens.filter(function (x) { return String(x.vin).toUpperCase() === vin; })[0];
          if (l && l.lien) carfaxCache[vin] = String(l.lien).trim(); else delete carfaxCache[vin];
        });
        if (AMX.cacheLocal && AMX.cacheLocal.ecrireGz && AMX.session && AMX.session.courriel) AMX.cacheLocal.ecrireGz('carfax_liens', { ok: true, liens: carfaxCache });   // 16 nov. : la copie suit
        document.dispatchEvent(new CustomEvent('amx:carfax'));
        return d;
      });
    }
  };

  /* ------------------------ Référentiels partagés ----------------------- */
  AMX.STATUTS = {
    achete:       { libelle: 'Acheté',       couleur: 'gris',     ordre: 1 },
    transitqc:    { libelle: 'Transit QC',   couleur: 'violet',   ordre: 2 },
    stock:        { libelle: 'En stock',     couleur: 'bleu',     ordre: 3 },
    transit:      { libelle: 'Expédié',      couleur: 'ambre',    ordre: 4 },
    manheimpa:    { libelle: 'Manheim PA',   couleur: 'sarcelle', ordre: 5 },
    arrive:       { libelle: 'Vendu',        couleur: 'vert',     ordre: 6 },
    comptabilise: { libelle: 'Comptabilisé', couleur: 'prune',    ordre: 7 }
  };
  AMX.statut = function (id, feuille) {
    var s = AMX.STATUTS[id] || { libelle: id || '—', couleur: 'gris', ordre: 99 };
    if (id === 'arrive' && feuille === 'US') return Object.assign({}, s, { libelle: 'Vendu É.-U.' });
    return s;
  };
  AMX.badgeStatut = function (id, feuille) { var s = AMX.statut(id, feuille); return h('span.badge.' + s.couleur, { text: s.libelle }); };
  // Les cinq concessions du groupe (6 oct.) : STM, HAWKS, BMW, VW, HYUNDAI.
  // Maxime (6 oct.) : « Ste Marie Automobiles Ltée » s'écrit comme ça partout.
  AMX.COMPAGNIES_TOUTES = { STM: 'Ste Marie Automobiles Ltée', HAWKS: 'Hawkesbury', BMW: 'BMW Sherbrooke', VW: 'VW Brossard', HYUNDAI: 'Hyundai Longueuil' };
  // Compagnie du registre → clé de concession (contrats, évaluation, offres).
  AMX.COMPAGNIE_CONCESSION = { STM: 'stemarie', HAWKS: 'hawkesbury', BMW: 'bmwsherbrooke', VW: 'vwbrossard', HYUNDAI: 'hyundailongueuil' };
  AMX.CONCESSION_COMPAGNIE = { stemarie: 'STM', hawkesbury: 'HAWKS', bmwsherbrooke: 'BMW', vwbrossard: 'VW', hyundailongueuil: 'HYUNDAI' };
  AMX.CONCESSIONS_TOUTES = {
    stemarie: 'Ste Marie Automobiles Ltée', hawkesbury: 'Hawkesbury Chevrolet Buick Cadillac', vwbrossard: 'VW Brossard', bmwsherbrooke: 'BMW Sherbrooke', hyundailongueuil: 'Hyundai Longueuil'
  };
  // Portée (Maxime, 6 oct.) : « chaque concession voit uniquement les informations
  // de sa concession ». Le serveur filtre tout ; ici on limite les sélecteurs et
  // les filtres à ce que le compte peut choisir (perms.concessions, perms.toutes).
  // AMX.COMPAGNIES / AMX.CONCESSIONS sont les listes VISIBLES ; les modules les
  // lisent au rendu, donc elles suivent le profil (amx:profil).
  AMX.COMPAGNIES = Object.assign({}, AMX.COMPAGNIES_TOUTES);
  AMX.CONCESSIONS = Object.assign({}, AMX.CONCESSIONS_TOUTES);
  AMX.appliquerPortee = function () {
    // Listes du domaine « inventaire » (sa concession, ses accès entiers, ses accès inventaire) ;
    // les autres domaines passent par AMX.compagniesPour / AMX.concessionsPour ci-dessous.
    AMX.COMPAGNIES = AMX.compagniesPour('inventaire'); AMX.CONCESSIONS = AMX.concessionsPour('inventaire');
  };
  AMX.estGroupe = function () { var p = AMX.session.perms; return !p || p.toutes !== false; };
  AMX.maConcession = function () { var p = AMX.session.perms; return (p && !p.toutes && p.concession) ? p.concession : ''; };
  // Accès supplémentaires (6 oct., soir) : perms.portees = { inventaire | evaluations | resultats | service : '*' | [codes] }.
  // Un compte limité à sa concession peut voir d'autres concessions en entier, ou un
  // seul domaine (ex. Maxime Fabian : toutes les évaluations du groupe). Les pages qui
  // ont leur domaine lisent ces listes au lieu de AMX.COMPAGNIES / AMX.CONCESSIONS.
  AMX.DOMAINES = ['inventaire', 'evaluations', 'resultats', 'service'];
  AMX.codesPour = function (domaine) {
    var p = AMX.session.perms, tous = Object.keys(AMX.COMPAGNIES_TOUTES);
    if (!p || p.toutes !== false) return tous;
    var v = p.portees && p.portees[domaine];
    if (v === '*') return tous;
    var codes = (v && v.length) ? v : (p.concessions && p.concessions.length ? p.concessions : (p.concession ? [p.concession] : tous));
    return codes.filter(function (c) { return AMX.COMPAGNIES_TOUTES[c]; });
  };
  AMX.compagniesPour = function (domaine) { var o = {}; AMX.codesPour(domaine).forEach(function (c) { o[c] = AMX.COMPAGNIES_TOUTES[c]; }); return o; };
  AMX.concessionsPour = function (domaine) { var o = {}; AMX.codesPour(domaine).forEach(function (c) { var k = AMX.COMPAGNIE_CONCESSION[c]; if (k) o[k] = AMX.CONCESSIONS_TOUTES[k]; }); return o; };
  AMX.estGroupePour = function (domaine) { return AMX.codesPour(domaine).length === Object.keys(AMX.COMPAGNIES_TOUTES).length; };
  // Bandeau « Recherche dans : … » (Maxime, 6 oct. : « rendre visible dès le début dans quelle
  // concession on cherche, ou le groupe au complet »). `compagnie` = filtre choisi ('' = tout ce
  // que le compte voit dans ce domaine) ; `partout` = la recherche ignore statuts et registres.
  AMX.bandeauPortee = function (domaine, compagnie, partout) {
    /* v130 (rapport « Refonte ergonomique », gain rapide 10) : la concession se lit déjà dans la rangée de pastilles en
       haut de la page ; le rail ne garde que l'avis utile pendant une recherche (statuts et registres ignorés). */
    if (!partout) return h('span.portee-vide', { hidden: true });
    return h('div.portee-recherche.partout', [h('span.puce.ok', { text: 'partout' }), h('span', { text: 'tous statuts et tous registres' })]);
  };
  AMX.bandeauPorteeComplet = function (domaine, compagnie, partout) {
    var codes = AMX.codesPour(domaine);
    var texte, classe = '';
    if (compagnie) { texte = AMX.COMPAGNIES_TOUTES[compagnie] || compagnie; }
    else if (AMX.estGroupePour(domaine)) { texte = 'Tout le groupe (' + codes.length + ' concessions)'; classe = '.groupe'; }
    else if (codes.length === 1) { texte = AMX.COMPAGNIES_TOUTES[codes[0]] || codes[0]; }
    else { texte = codes.map(function (c) { return AMX.COMPAGNIES_TOUTES[c] || c; }).join(' + '); }
    return h('div.portee-recherche' + classe, { title: 'La recherche porte sur ' + texte + (partout ? ', tous statuts et tous registres confondus' : '') }, [
      h('span.ic', { html: ICONES.recherche }),
      h('span', [h('span.l', 'Recherche dans : '), h('b', { text: texte })]),
      partout ? h('span.puce.ok', { text: 'partout' }) : null
    ]);
  };
  AMX.optionsCompagnies = function (vide) { var l = vide ? [h('option', { value: '', text: vide })] : []; Object.keys(AMX.COMPAGNIES).forEach(function (c) { l.push(h('option', { value: c, text: c })); }); return l; };

  /* --------------------- Concession choisie (7 oct.) ----------------------
     Maxime : « quand je suis dans une concession ça doit pas changer à moins que
     je le change ». UN seul choix pour tout le site (Inventaire, Service…), gardé
     dans localStorage : les onglets, les pages et les rechargements le gardent ;
     seul un clic sur une autre concession (ou « Toutes ») le change. '' = toutes. */
  AMX.COULEUR_COMPAGNIE = { STM: 'vert', HAWKS: 'bleu', VW: 'violet', BMW: 'sombre', HYUNDAI: 'ambre' };
  AMX.compagnieChoisie = function (domaine) {
    var c = String(AMX.memo.lire('compagnie', '') || '').toUpperCase();
    return (c && AMX.codesPour(domaine || 'inventaire').indexOf(c) >= 0) ? c : '';
  };
  AMX.choisirCompagnie = function (code) {
    code = String(code || '').toUpperCase();
    if (code === String(AMX.memo.lire('compagnie', '') || '')) return;
    AMX.memo.ecrire('compagnie', code);
    try { document.dispatchEvent(new CustomEvent('amx:compagnie', { detail: { compagnie: code } })); } catch (e) {}
  };
  // Liste verticale dans le rail (une ligne par concession : pastille, nom complet,
  // compte). Remplace le segment horizontal où 2 concessions sur 5 débordaient du
  // rail (248 px) et restaient cachées. null quand le compte n'a qu'une concession.
  // 16 oct. (Maxime : « le choix des concessions pour le neuf et les occasions est différent — rends le site uniforme ») :
  // UNE présentation partout, la rangée de pastilles (.barre) sous l'en-tête de la page ; opts.vertical garde la
  // liste du rail ; opts.sous(code) ajoute une petite ligne de chiffres sous le nom (Torque, eBlock, OpenLane, Registre) ;
  // opts.garder === false : le clic ne change pas la concession du site (filtre local).
  AMX.choixCompagnie = function (opts) {
    var codes = AMX.codesPour(opts.domaine), valeur = opts.valeur || '';
    if (codes.length < 2) return null;
    var suit = !opts.vertical && opts.garder !== false && !opts.sansToutes;   /* v131 : suit le choix du site → en ui2, la barre du haut suffit */
    /* 9 déc. (Maxime : « si en haut je suis dans une concession, je ne devrais pas avoir encore le choix plus bas ») : une page
       qui exige UNE concession (sansToutes) cache aussi sa rangée quand la concession du haut est déjà celle-là ; avec
       « Toutes les concessions » en haut, la rangée reste : la page en a besoin d'une. */
    var duHaut = !suit && !opts.vertical && opts.sansToutes && opts.garder !== false && valeur && AMX.compagnieChoisie && AMX.compagnieChoisie(opts.domaine) === valeur;
    var liste = h('div.choix-cie' + (opts.vertical ? '' : '.rangee') + (suit ? '.suit-site' : '') + (duHaut ? '.suit-haut' : ''), { role: 'radiogroup', 'aria-label': 'Concession' });
    (opts.sansToutes ? [] : [['', 'Toutes les concessions']]).concat(codes.map(function (c) { return [c, AMX.COMPAGNIES_TOUTES[c] || c]; })).forEach(function (l) {   /* sansToutes (21 oct.) : pages par concession seulement (Relance › Équité) */
      var actif = valeur === l[0], n = opts.compte ? opts.compte(l[0]) : null, sous = opts.sous ? opts.sous(l[0]) : null;
      liste.appendChild(h('button.choix' + (actif ? '.actif' : '') + (l[0] ? '.' + (AMX.COULEUR_COMPAGNIE[l[0]] || 'gris') : '.toutes') + (sous ? '.avec-sous' : ''), {
        type: 'button', role: 'radio', 'aria-checked': actif ? 'true' : 'false', 'aria-pressed': actif ? 'true' : 'false', 'data-compagnie': l[0], title: l[1],
        onclick: function () { if (!actif) { if (opts.garder !== false) AMX.choisirCompagnie(l[0]); opts.onchange(l[0]); } }
      }, [h('i.pastille'), h('span.nom', { text: l[1] }), (n === null || n === undefined) ? null : h('span.n', { text: n }), sous ? h('span.sous', { text: sous }) : null]));
    });
    /* v130 : sur téléphone, les pastilles laissent place à une seule liste déroulante (CSS ≤ 640 px). */
    if (!opts.vertical) {
      var sel = h('select.choix-cie-liste', { 'aria-label': 'Concession', onchange: function () { var c = sel.value; if (c === valeur) return; if (opts.garder !== false) AMX.choisirCompagnie(c); opts.onchange(c); } });
      liste.querySelectorAll('button.choix').forEach(function (b) {
        var c = b.getAttribute('data-compagnie') || '', n = b.querySelector('.n');
        sel.appendChild(h('option', { value: c, selected: c === valeur, text: b.title + (n && n.textContent ? ' (' + n.textContent + ')' : '') }));
      });
      liste.appendChild(sel);
    }
    return liste;
  };
  /** Pose la rangée de concessions dans `conteneur` (div.barre-cies, vidé d'abord) ; opts.extra = éléments à droite. */
  AMX.barreConcessions = function (conteneur, opts) {
    AMX.vider(conteneur);
    conteneur.classList.add('barre-cies');
    var choix = AMX.choixCompagnie(opts);
    if (choix) conteneur.appendChild(choix);
    var extra = opts.extra ? [].concat(opts.extra).filter(Boolean) : [];
    if (extra.length) conteneur.appendChild(h('div.extra', extra));
    conteneur.classList.toggle('sans-choix', !choix && !extra.length);
    return choix;
  };
  /* v138 — la même recherche partout (Occasion, Neufs, Suivi service, Livre des ventes, recherche du haut). Maxime, 23 oct. :
     « les recherches de stock dans inventaire ne fonctionnent pas, j'ai fait des tests avec Série 3 2015 » — l'export du DMS
     BMW écrit « BMW SERIE 3 2015 » sans accent (d'autres « 3 Series », « 328i xDrive »), et les pages cherchaient le texte
     tapé tel quel. Maintenant : accents, majuscules et ponctuation ignorés, chaque mot doit se trouver mais dans n'importe
     quel ordre, et « série 3 » = « 3 series » = « 3er » = 320i / 328i / 330e / M340i / M3 pour une BMW. */
  AMX.texteCherche = function (s, champs) {
    var t = String(s === undefined || s === null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    t = t.replace(/\bseries? ([1-8])\b/g, 'serie$1').replace(/\b([1-8]) series?\b/g, 'serie$1').replace(/\b([1-8])er\b/g, 'serie$1');
    if (champs && /\bbmw\b/.test(t)) {
      var plus = [];
      t.replace(/\bm?([1-8])\d\d[a-z]{0,2}\b|\bm([2-8])\b/g, function (x, a, b) { var n = a || b; if (plus.indexOf('serie' + n) < 0 && t.indexOf('serie' + n) < 0) plus.push('serie' + n); return x; });
      if (plus.length) t += ' ' + plus.join(' ');
    }
    return t;
  };
  AMX.motsCherches = function (q) { var t = AMX.texteCherche(q); return t ? t.split(' ') : []; };
  /** Le véhicule (ou la vente…) répond-il à la recherche ? champs = texte ou liste de textes ; q = texte tapé ou motsCherches(q). */
  AMX.correspond = function (champs, q) {
    var mots = Array.isArray(q) ? q : AMX.motsCherches(q);
    if (!mots.length) return true;
    var t = AMX.texteCherche(Array.isArray(champs) ? champs.join(' ') : champs, true), colle = t.replace(/ /g, '');
    return mots.every(function (m) { return t.indexOf(m) >= 0 || colle.indexOf(m) >= 0; });
  };
  /* v138 (Maxime, 23 oct. : « mettre la recherche et les onglets avant les carrés ; quand je choisis Au livre, le calcul doit
     changer pour représenter Au livre — concept qui doit s'appliquer partout ») : sur une page à filtres, l'ordre est
     filtres → cette ligne → chiffres → liste, et les chiffres portent sur ce que les filtres gardent. La ligne le dit :
     « 3 ventes · Octobre 2026 · Au livre · Neufs · « tucson » » + « Effacer les filtres ».
     opts = { n, unite: ['vente', 'ventes'], contexte: 'Octobre 2026', filtres: ['Au livre', …], effacer: fn }. */
  AMX.porteeChiffres = function (conteneur, opts) {
    AMX.vider(conteneur);
    conteneur.className = 'portee-chiffres';
    var u = opts.unite || ['élément', 'éléments'], filtres = (opts.filtres || []).filter(Boolean);
    conteneur.appendChild(h('span.l', { text: 'Chiffres et liste :' }));
    conteneur.appendChild(h('b.n', { text: AMX.fmtNombre(opts.n || 0) + ' ' + (opts.n > 1 ? u[1] : u[0]) }));
    [].concat(opts.contexte || []).filter(Boolean).forEach(function (c) { conteneur.appendChild(h('span.ctx', { text: c })); });
    filtres.forEach(function (f) { conteneur.appendChild(h('span.filtre', { text: f })); });
    if (!filtres.length) conteneur.appendChild(h('span.ctx.doux', { text: 'aucun filtre' }));
    else if (opts.effacer) conteneur.appendChild(h('button.lien.effacer', { type: 'button', onclick: opts.effacer }, [h('span', { html: '&times;' }), ' Effacer les filtres']));
    return conteneur;
  };
  AMX.STATUTS_OFFRE = {
    nouvelle: { libelle: 'À traiter', couleur: 'ambre' }, contre: { libelle: 'Contre-offre', couleur: 'violet' },
    acceptee: { libelle: 'Acceptée', couleur: 'bleu' }, contrat: { libelle: 'Contrat signé', couleur: 'vert' },
    refusee: { libelle: 'Refusée', couleur: 'rouge' }, annulee: { libelle: 'Annulée', couleur: 'gris' }
  };

  /* ----------------------- Recherche globale ---------------------------- */
  // Aussi branchée sur la grande boîte de l'Accueil (accueil.js).
  AMX.brancherRecherche = brancherRechercheGlobale;
  function brancherRechercheGlobale(input) {
    if (!input) return;
    var boite = null;
    var fermer = function () { if (boite) { boite.remove(); boite = null; } };
    var chercher = AMX.debounce(function () {
      var q = input.value.trim().toUpperCase();
      fermer();
      if (q.length < 2) return;
      Promise.all([AMX.inventaire.tout(), AMX.carfax.charger().catch(function () { return {}; })]).then(function (res2) {
        var tout = res2[0], carfax = res2[1] || {};
        var res = tout.filter(function (v) {
          return String(v.vin).toUpperCase().indexOf(q) >= 0 || String(v.stock || '').toUpperCase().indexOf(q) >= 0 || String(v.modele || '').toUpperCase().indexOf(q) >= 0;
        }).slice(0, 12);
        // Rapports CARFAX de véhicules qui ne sont pas (ou plus) à l'inventaire : par NIV (demande de Maxime, 2 oct.).
        var dansInventaire = {}; tout.forEach(function (v) { dansInventaire[String(v.vin || '').toUpperCase()] = true; });
        var horsInv = q.length >= 4 ? Object.keys(carfax).filter(function (vin) { return !dansInventaire[vin] && vin.indexOf(q) >= 0; }).slice(0, 8) : [];
        if (input.value.trim().toUpperCase() !== q) return;
        boite = h('div.carte', { style: { position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 50, maxHeight: '420px', overflow: 'auto', color: 'var(--encre)' } });
        if (!res.length && !horsInv.length) boite.appendChild(h('div', { style: { padding: '12px 14px', color: 'var(--encre-3)' }, text: 'Aucun véhicule ni rapport CARFAX pour « ' + q + ' »' }));
        horsInv.forEach(function (vin) {
          var row = h('a.recherche-carfax', { href: carfax[vin], target: '_blank', rel: 'noopener', style: { display: 'flex', gap: '10px', alignItems: 'center', padding: '9px 12px', borderBottom: '1px solid var(--ligne)', textDecoration: 'none', color: 'inherit' } }, [
            h('div', { style: { flex: 1, minWidth: 0 } }, [h('div', { style: { fontWeight: 600 }, text: 'Rapport CARFAX' }), h('div.mono.petit.doux', { text: vin })]),
            h('span.puce', { text: 'Hors inventaire' }),
            h('span.badge.gris', { text: 'Ouvrir le rapport' })
          ]);
          row.addEventListener('click', function () { fermer(); input.value = ''; });
          boite.appendChild(row);
        });
        res.forEach(function (v) {
          var s = AMX.statut(v.statut, v._feuille);
          var row = h('a', { href: AMX.lien('inventaire', v._feuille.toLowerCase(), { vin: v.vin }), style: { display: 'flex', gap: '10px', alignItems: 'center', padding: '9px 12px', borderBottom: '1px solid var(--ligne)', textDecoration: 'none', color: 'inherit' } }, [
            h('div', { style: { flex: 1, minWidth: 0 } }, [h('div', { style: { fontWeight: 600 }, text: v.modele || '—' }), h('div.mono.petit.doux', { text: v.vin + (v.stock ? '  ·  ' + v.stock : '') })]),
            h('span.puce', { text: AMX.inventaire.nomFeuille(v._feuille) }),
            h('span.badge.' + s.couleur, { text: s.libelle })
          ]);
          row.addEventListener('click', function () { fermer(); input.value = ''; });
          boite.appendChild(row);
        });
        input.parentNode.appendChild(boite);
      });
    }, 180);
    input.addEventListener('input', chercher);
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; fermer(); input.blur(); } if (e.key === 'Enter' && boite) { var a = boite.querySelector('a'); if (a) a.click(); } });
    document.addEventListener('click', function (e) { if (!input.parentNode.contains(e.target)) fermer(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && !/input|textarea|select/i.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); input.focus(); }
    });
  }

  /* ------------------- Photos HEIC / HEIF (19 nov., SEA1F749363) -------------------
     Les téléphones récents donnent des photos .heic ; Chrome, Edge et Firefox ne savent pas les lire, et chaque page qui réduit
     une photo (évaluation, demande d'évaluation, texto, inspection, suggestion…) répondait « Image illisible ». Ici, une fois
     pour tout le site : dès qu'un champ « fichier » reçoit une photo HEIC, elle est convertie en JPEG AVANT que la page la
     voie (le champ garde le même geste, la page ne change pas). Safari la lit lui-même ; ailleurs, un convertisseur est chargé
     à la demande (heic-to, sinon heic2any). Rien n'est envoyé nulle part : tout se fait dans le navigateur. */
  (function () {
    var RE = /\.(heic|heif)$/i;
    function estHeic(f) { return !!f && (/^image\/hei[cf]/i.test(f.type || '') || RE.test(f.name || '')); }
    /* 19 déc. : `empreinte` (integrity) — un fichier modifié chez le fournisseur est refusé par le navigateur. */
    function charger(url, empreinte, test) {
      return new Promise(function (ok, non) {
        if (test()) { ok(); return; }
        var sc = document.createElement('script'); sc.src = url; sc.async = true; sc.integrity = empreinte; sc.crossOrigin = 'anonymous';
        sc.onload = function () { test() ? ok() : non(new Error('Convertisseur HEIC illisible')); };
        sc.onerror = function () { non(new Error('Convertisseur HEIC injoignable')); };
        document.head.appendChild(sc);
      });
    }
    function natif(f) {
      if (!window.createImageBitmap) return Promise.reject(new Error('pas de lecture native'));
      return window.createImageBitmap(f).then(function (bmp) {
        var c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        c.getContext('2d').drawImage(bmp, 0, 0);
        return new Promise(function (ok, non) { c.toBlob(function (b) { b ? ok(b) : non(new Error('Image illisible')); }, 'image/jpeg', 0.9); });
      });
    }
    function parHeicTo(f) {
      return charger('https://cdn.jsdelivr.net/npm/heic-to@1.5.0/dist/iife/heic-to.js', 'sha384-JQrOdtYQzVQSzuXLtXlnCy/SBoroUnAej+3DszSbKjSY541MthNguTRedvgZneuy', function () { return typeof window.HeicTo === 'function'; })
        .then(function () { return window.HeicTo({ blob: f, type: 'image/jpeg', quality: 0.9 }); });
    }
    function parHeic2any(f) {
      return charger('https://cdnjs.cloudflare.com/ajax/libs/heic2any/0.0.4/heic2any.min.js', 'sha384-OTofQ0MEeiSgh62havBcemCIK0gqj809wX6UA0uPISNMRnR6NZyCdGzX3SbLrgwL', function () { return typeof window.heic2any === 'function'; })
        .then(function () { return window.heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 }); })
        .then(function (b) { return Array.isArray(b) ? b[0] : b; });
    }
    /** Le travailleur de pdf.js, vérifié par son empreinte puis servi d'ici (un Worker n'a pas d'attribut integrity). 19 déc. */
    AMX.pdfTravailleur = function (url) {
      return fetch(url, { integrity: 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2', mode: 'cors', credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(function (t) { return URL.createObjectURL(new Blob([t], { type: 'text/javascript' })); });
    };
    /** Un fichier HEIC → un fichier JPEG du même nom (.jpg) ; tout autre fichier est rendu tel quel. */
    AMX.heicVersJpeg = function (f) {
      if (!estHeic(f)) return Promise.resolve(f);
      var nom = String(f.name || 'photo').replace(RE, '') + '.jpg';
      return natif(f).catch(function () { return parHeicTo(f); }).catch(function () { return parHeic2any(f); }).then(function (b) {
        if (!b || !b.size) throw new Error('Photo HEIC illisible');
        return new File([b], nom, { type: 'image/jpeg', lastModified: f.lastModified || Date.now() });
      });
    };
    AMX.estHeic = estHeic;
    function surChoix(e) {
      var inp = e.target;
      if (!inp || inp.tagName !== 'INPUT' || inp.type !== 'file' || inp.__amxHeic || !inp.files || !inp.files.length) return;
      var fichiers = Array.prototype.slice.call(inp.files);
      if (!fichiers.some(estHeic)) return;
      e.stopImmediatePropagation(); e.stopPropagation();
      var nb = fichiers.filter(estHeic).length;
      AMX.toast(nb > 1 ? 'Conversion de ' + nb + ' photos HEIC…' : 'Conversion de la photo HEIC…', '', 4000);
      Promise.all(fichiers.map(function (f) { return AMX.heicVersJpeg(f).catch(function () { return null; }); })).then(function (liste) {
        var bons = liste.filter(Boolean), rates = liste.length - bons.length;
        if (rates) AMX.toast((rates > 1 ? rates + ' photos HEIC n\'ont pas pu être lues' : 'Cette photo HEIC n\'a pas pu être lue') + ' : enregistrez-la en JPEG et réessayez.', 'erreur', 8000);
        if (!bons.length) { try { inp.value = ''; } catch (e1) {} return; }
        try {
          var dt = new DataTransfer(); bons.forEach(function (f) { dt.items.add(f); });
          inp.__amxHeic = true; inp.files = dt.files;
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (e2) { AMX.toast('Photo HEIC : conversion impossible dans ce navigateur. Enregistrez-la en JPEG et réessayez.', 'erreur', 8000); }
        setTimeout(function () { inp.__amxHeic = false; }, 0);
      });
    }
    /* Sur un ordinateur, le champ accepte aussi .heic (sur iPhone on n'y touche pas : iOS donne déjà un JPEG tant que le champ
       ne nomme pas le HEIC). */
    var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    function elargir(inp) {
      if (IOS || !inp || inp.tagName !== 'INPUT' || inp.type !== 'file') return;
      var a = inp.getAttribute('accept') || '';
      if (a && /image\/|\.jpe?g|\.png/i.test(a) && !/hei[cf]/i.test(a)) inp.setAttribute('accept', a + ',.heic,.heif');
    }
    document.addEventListener('change', surChoix, true);                       // champs dans la page
    document.addEventListener('click', function (e) { elargir(e.target); }, true);
    try {                                                                        // champs hors de la page, ouverts par .click()
      var clic = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function () {
        if (this.type === 'file') { elargir(this); if (!this.__amxHeicEcoute) { this.__amxHeicEcoute = true; this.addEventListener('change', surChoix, true); } }
        return clic.apply(this, arguments);
      };
    } catch (e) {}
  })();

  /* ------------------- Nouvelle version du site (19 nov., SE13E15625A) -------------------
     Une page restée ouverte garde l'ancien code : une correction mise en ligne le 17 nov. n'était toujours pas vue le 18. La
     page compare, aux 15 minutes et à chaque retour sur l'onglet, les numéros de version de index.html en ligne avec les siens ;
     s'ils diffèrent : une bande « Nouvelle version — Recharger », et la page se recharge d'elle-même au prochain changement de
     page (jamais pendant qu'une fenêtre est ouverte). Seulement sur le vrai site (https), pas dans la maquette. */
  (function () {
    if (location.protocol !== 'https:') return;
    var RE = /assets\/([a-z0-9._-]+?)\.(?:js|css)\?v=(\d+)/i;
    /* Même lecture des deux côtés : les adresses des balises <script src> et <link href> seulement (jamais un commentaire ni
       un script en ligne), dans la page ouverte comme dans le index.html en ligne. */
    function signature(doc) {
      var out = [];
      Array.prototype.forEach.call(doc.querySelectorAll('script[src], link[href]'), function (e) {
        var m = RE.exec(e.getAttribute('src') || e.getAttribute('href') || ''); if (m) out.push(m[1] + ':' + m[2]);
      });
      return out.sort().join(',');
    }
    /* Garde-fou : une version déjà rechargée une fois dans cet onglet n'est plus proposée (cache d'un serveur, lecture
       différente) — jamais de rechargement en boucle. */
    function dejaVue(s) { try { return sessionStorage.getItem('amx_version_vue') === s; } catch (e) { return false; } }
    function recharger() { try { sessionStorage.setItem('amx_version_vue', enLigne); } catch (e) {} location.reload(); }
    var ici = '', enLigne = '', nouvelle = false, dernier = 0, bande = null;
    function montrer() {
      /* 14 déc. (Maxime : « arrêter de mettre en haut que le site doit être actualisé, c'est tannant ») : plus de bande ; la page
         se recharge toute seule au prochain changement de page (hashchange plus bas), sans rien demander. */
      return;
      if (bande || !document.body) return;
      bande = h('div.amx-version', { role: 'status' }, [
        h('span', { text: 'Une nouvelle version de ScanAutomax est prête.' }),
        h('button.btn.petit.primaire', { type: 'button', text: 'Recharger', onclick: recharger })]);
      document.body.appendChild(bande);
    }
    function verifier() {
      if (nouvelle || !ici || document.visibilityState !== 'visible' || Date.now() - dernier < 10 * 60000) return;
      dernier = Date.now();
      fetch(location.pathname + '?t=' + dernier, { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
        if (!html) return;
        var s = signature(new DOMParser().parseFromString(html, 'text/html'));
        if (s && s !== ici && !dejaVue(s)) { enLigne = s; nouvelle = true; montrer(); }
      }).catch(function () {});
    }
    document.addEventListener('DOMContentLoaded', function () {
      ici = signature(document);
      dernier = Date.now();
      setInterval(verifier, 15 * 60000);
      document.addEventListener('visibilitychange', verifier);
    });
    window.addEventListener('hashchange', function () {
      /* 25 déc. : jamais pendant une synchronisation ni une écriture — c'est ce qui les coupait au changement de page. */
      if (nouvelle && !document.querySelector('.voile') && !AMX.taches.enCours() && !AMX.ecrituresEnVol()) recharger();
    });
    AMX.versionNouvelle = function () { return nouvelle; };
  })();

  /* ------------------------------ Démarrage ----------------------------- */
  document.addEventListener('DOMContentLoaded', function () {
    var jeton = lire(CLE.jeton), mail = lire(CLE.mail);
    var echeance = AMX.sessionExpire();
    if (jeton && mail && echeance && echeance.getTime() < Date.now()) { AMX.deconnecter('Votre session de 30 jours est terminée. Reconnectez-vous.'); return; }
    if (jeton && mail) {
      AMX.session.courriel = mail; AMX.session.nom = lire(CLE.nom); AMX.session.role = lire(CLE.role);
      try { AMX.session.perms = JSON.parse(lire(CLE.perms) || 'null'); } catch (e) { AMX.session.perms = null; }
      AMX.session.telephone = lire(CLE.tel) || '';
      try { AMX.session.textos = JSON.parse(lire(CLE.textos) || 'null'); } catch (e) { AMX.session.textos = null; }
      AMX.appliquerPortee();
      ouvrir();
      chargerProfil();
      // v=39 : les grosses listes partent tout de suite, en parallèle du profil, pour que
      // la première page (et la suivante) s'affichent sans attendre Google.
      setTimeout(function () { AMX.taches.reprendre(); }, 5000);
      setTimeout(function () { try { AMX.inventaire.precharger(); if (AMX.service && AMX.service.precharger) AMX.service.precharger(); } catch (e) {} }, 50);
    } else {
      porte('');
    }
  });
})();
