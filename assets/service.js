/* =========================================================================
   Section « Service » : suivi du reconditionnement des véhicules au détail
   (6 octobre 2026). Même logique que l'app (Service.swift) et le script
   (Service.gs) : chaque véhicule du registre Detail suit neuf étapes —
   Arrivée → Inspection réception → Autorisation détail → BT ouvert →
   Mécanique → Carrosserie → Esthétique → Photos → Prêt à vendre — avec une
   date, un responsable, une note et une cible en jours par étape ; on mesure
   le temps jusqu'à la ligne de vente.

   Règle (Maxime, 6 oct.) : tant que l'autorisation n'est pas « accepté »,
   le BT et tout ce qui suit restent verrouillés. Un refus ferme le suivi :
   le véhicule part en wholesale (transfert Canada / É.-U. depuis ce panneau).

   Routes serveur :
     GET  ?service=1&tout=1[&compagnie=]   POST serviceEtape, serviceAutoriser,
     GET  ?serviceVin=NIV                  serviceNote, serviceCibles, serviceMiroir

   Demande de travaux (8 oct., Demande.gs) — Maxime : « quand c'est détail, on
   doit pouvoir remplir un bon de travail (lavage, inspection, autres) ; le
   service l'approuve en indiquant le no de BT pour que l'icône passe au
   vert ; le service reçoit la demande par courriel et les ventes voient le
   statut. » L'étape 3 devient « Décision : Détail / Wholesale » ; Détail
   ouvre la demande ; icône orange (envoyée) → verte (BT approuvé) → rouge
   (retournée avec une question).
     GET  ?demandes=1&tout=1   POST demandeCreer, demandeAction (approuver /
     retourner / renvoyer / annuler), demandeReglages
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, esc = AMX.esc, I = AMX.icones;

  // Même liste que SERVICE_ETAPES côté script (le serveur renvoie la sienne ; celle-ci sert avant le premier chargement).
  var ETAPES = [
    { id: 'arrivee',      libelle: 'Arrivée',                     court: 'Arrivée', cible: 0, sautable: false },
    { id: 'verification', libelle: 'Vérification à la livraison', court: 'Vérif.',  cible: 1, sautable: false, directeur: true },
    { id: 'autorisation', libelle: 'Autorisation détail',         court: 'Autor.',  cible: 1, sautable: false, porte: true, directeur: true },
    { id: 'bt',           libelle: 'BT ouvert',                   court: 'BT',      cible: 1, sautable: false },
    { id: 'mecanique',    libelle: 'Mécanique',                   court: 'Méca.',   cible: 2, sautable: true },
    { id: 'carrosserie',  libelle: 'Carrosserie',                 court: 'Carr.',   cible: 3, sautable: true },
    { id: 'esthetique',   libelle: 'Esthétique',                  court: 'Esth.',   cible: 1, sautable: false },
    { id: 'photos',       libelle: 'Photos',                      court: 'Photos',  cible: 1, sautable: false },
    { id: 'pret',         libelle: 'Prêt à vendre',               court: 'Prêt',    cible: 0, sautable: false }
  ];
  var RESULTATS = { conforme: { libelle: 'Conforme à l\'évaluation', couleur: 'vert' }, ecarts: { libelle: 'Écarts constatés', couleur: 'rouge' } };
  var STATUTS = { encours: { libelle: 'En cours', couleur: 'bleu' }, pret: { libelle: 'Prêt à vendre', couleur: 'vert' }, refuse: { libelle: 'Refusé au détail', couleur: 'rouge' }, annule: { libelle: 'Annulé', couleur: 'gris' } };
  var ETATS = { afaire: { libelle: 'À faire', couleur: 'gris' }, encours: { libelle: 'En cours', couleur: 'bleu' }, fait: { libelle: 'Fait', couleur: 'vert' }, saute: { libelle: 'Sauté', couleur: 'gris' } };

  // Au directeur : vérification à la livraison et autorisation détail.
  function attendDirecteur(s) { return s.statut === 'encours' && (s.etapeCourante === 'verification' || s.etapeCourante === 'autorisation'); }
  function etapeDef(id, liste) { var l = liste || ETAPES; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function indexEtape(id, liste) { var l = liste || ETAPES; for (var i = 0; i < l.length; i++) if (l[i].id === id) return i; return -1; }
  function marque(s) { return String(s.modele || '').trim().split(' ')[0].toUpperCase(); }
  function nomCourt(courriel) { var s = String(courriel || ''); if (!s) return ''; var n = AMX.session && AMX.session.courriel === s && AMX.session.nom ? AMX.session.nom : s.split('@')[0]; return n.replace(/[._-]/g, ' '); }

  /* ------------------------- Cache partagé (AMX.service) -------------------- */
  var cache = { reponse: null, quand: 0 };
  var promesse = null;
  // v=39 : avance depuis le cache local (affichage immédiat, rafraîchi en arrière-plan).
  // 25 oct. : un suivi encore « en cours » dont le véhicule n'est plus au registre Detail (supprimé, transféré) ne
  // s'affiche plus — le registre fait foi. Les suivis terminés ou refusés restent (historique).
  function sansSupprimes(d) { if (d && Array.isArray(d.suivis)) d.suivis = d.suivis.filter(function (s) { return !(s && s.statut === 'encours' && s.dansRegistre === false); }); return d; }
  (function () { var o = AMX.cacheLocal && AMX.cacheLocal.lire('service', 7 * 86400000); if (o && o.donnees && Array.isArray(o.donnees.suivis)) { cache.reponse = sansSupprimes(o.donnees); cache.quand = 0; } })();
  function sauverService() { if (AMX.cacheLocal && cache.reponse) AMX.cacheLocal.ecrire('service', cache.reponse); }
  AMX.service = {
    etapes: function () { return (cache.reponse && cache.reponse.etapes) || ETAPES; },
    cibles: function () { return (cache.reponse && cache.reponse.cibles) || { etapes: {}, total: 5 }; },
    charger: function (force) {
      if (!force && cache.reponse && Date.now() - cache.quand < AMX.dureeCopie(60000)) return Promise.resolve(cache.reponse);
      if (promesse) return promesse;
      // force (bouton Rafraîchir, après une écriture) : frais=1 saute le cache serveur (120 s).
      promesse = AMX.get(force ? { service: 1, tout: 1, frais: 1 } : { service: 1, tout: 1 }).then(function (d) {
        AMX.verifier(d, 'Suivi service indisponible');
        sansSupprimes(d);
        cache.reponse = d; cache.quand = Date.now(); promesse = null;
        sauverService();
        document.dispatchEvent(new CustomEvent('amx:service'));
        return d;
      }, function (e) { promesse = null; throw e; });
      return promesse;
    },
    enCache: function () { return cache.reponse ? cache.reponse.suivis : null; },
    resume: function () { return (cache.reponse && cache.reponse.resume) || null; },
    parVin: function (vin) {
      vin = String(vin || '').toUpperCase();
      var l = cache.reponse ? cache.reponse.suivis : [];
      for (var i = 0; i < l.length; i++) if (String(l[i].vin).toUpperCase() === vin) return l[i];
      return null;
    },
    remplacer: function (suivi) {
      if (!cache.reponse || !suivi) return;
      var l = cache.reponse.suivis, trouve = false;
      for (var i = 0; i < l.length; i++) if (String(l[i].vin).toUpperCase() === String(suivi.vin).toUpperCase()) { l[i] = suivi; trouve = true; }
      if (!trouve) l.unshift(suivi);
      sauverService();
      document.dispatchEvent(new CustomEvent('amx:service'));
    },
    // Au démarrage : la liste part en arrière-plan pour que la page Service s'ouvre d'un coup.
    precharger: function () { if (!cache.reponse || Date.now() - cache.quand > 120000) AMX.service.charger(false).catch(function () {}); },
    vider: function () { cache.reponse = null; cache.quand = 0; if (AMX.cacheLocal) AMX.cacheLocal.oublier('service'); },
    parcours: parcours,
    bloc: blocRegistre
  };

  /* ----------------------- Demandes de travaux (AMX.demandes) -------------------
     Cache partagé par le service, le registre Detail (puces) et la fiche du véhicule. */
  var DEM_ETATS = { envoyee: { libelle: 'Envoyée au service', couleur: 'ambre', puce: 'attention' }, approuvee: { libelle: 'BT approuvé', couleur: 'vert', puce: 'ok' }, retournee: { libelle: 'Retournée (question du service)', couleur: 'rouge', puce: 'alerte' }, annulee: { libelle: 'Annulée', couleur: 'gris', puce: '' } };
  var DEM_TRAVAUX = [{ id: 'lavage', libelle: 'Lavage' }, { id: 'inspection', libelle: 'Inspection / safety' }, { id: 'mecanique', libelle: 'Mécanique' }, { id: 'carrosserie', libelle: 'Carrosserie' }, { id: 'esthetique', libelle: 'Esthétique' }, { id: 'photos', libelle: 'Photos' }, { id: 'rappels', libelle: 'Vérifier les rappels' }, { id: 'autre', libelle: 'Autre' }];
  var demCache = { rep: null, quand: 0, promesse: null };
  (function () { var o = AMX.cacheLocal && AMX.cacheLocal.lire('demandes', 7 * 86400000); if (o && o.donnees && Array.isArray(o.donnees.demandes)) { demCache.rep = o.donnees; demCache.quand = 0; } })();
  AMX.demandes = {
    charger: function (force) {
      if (!force && demCache.rep && Date.now() - demCache.quand < AMX.dureeCopie(60000)) return Promise.resolve(demCache.rep);
      if (demCache.promesse) return demCache.promesse;
      demCache.promesse = AMX.get({ demandes: 1, tout: 1 }).then(function (d) {
        demCache.promesse = null;
        if (!d || d.refuse || !d.ok) { if (d && /route/i.test(d.erreur || '')) demCache.indisponible = true; return demCache.rep || { ok: false, demandes: [] }; }
        demCache.rep = d; demCache.quand = Date.now(); demCache.indisponible = false;
        if (AMX.cacheLocal) AMX.cacheLocal.ecrire('demandes', d);
        document.dispatchEvent(new CustomEvent('amx:demandes'));
        return d;
      }, function (e) { demCache.promesse = null; return demCache.rep || { ok: false, demandes: [] }; });
      return demCache.promesse;
    },
    enCache: function () { return demCache.rep ? demCache.rep.demandes : null; },
    travaux: function () { return (demCache.rep && demCache.rep.travaux) || DEM_TRAVAUX; },
    resume: function () { return (demCache.rep && demCache.rep.resume) || null; },
    /* 21 nov. (S3E57111A0E, Eric Morin) : à qui part une demande de la concession — { noms, repli, seuls } ou null (script d'avant) */
    versQui: function (cie) { var v = demCache.rep && demCache.rep.versQui; return (v && cie && v[String(cie).toUpperCase()]) || null; },
    // La demande vivante du NIV (envoyée / retournée), sinon la plus récente.
    parVin: function (vin, compagnie) {
    vin = String(vin || '').toUpperCase();
    var cie = String(compagnie || '').toUpperCase(); /* 26 nov. (S0ADCCFA59C) : un NIV passé de BMW à STM ne traîne plus les demandes de BMW */
    var l = demCache.rep ? demCache.rep.demandes : [], meilleure = null;
    l.forEach(function (d) {
    if (String(d.vin).toUpperCase() !== vin) return;
    if (cie && d.compagnie && String(d.compagnie).toUpperCase() !== cie) return;
        var vivante = d.etat === 'envoyee' || d.etat === 'retournee', mv = meilleure && (meilleure.etat === 'envoyee' || meilleure.etat === 'retournee');
        if (!meilleure || (vivante && !mv) || (vivante === mv && String(d.maj) > String(meilleure.maj))) meilleure = d;
      });
      return meilleure;
    },
    poser: function (demande) {
      if (!demande) return;
      if (!demCache.rep) demCache.rep = { ok: true, demandes: [], travaux: DEM_TRAVAUX };
      var l = demCache.rep.demandes, trouve = false;
      for (var i = 0; i < l.length; i++) if (l[i].id === demande.id) { l[i] = demande; trouve = true; }
      if (!trouve) l.unshift(demande);
      if (AMX.cacheLocal) AMX.cacheLocal.ecrire('demandes', demCache.rep);
      document.dispatchEvent(new CustomEvent('amx:demandes'));
    },
    vider: function () { demCache.rep = null; demCache.quand = 0; if (AMX.cacheLocal) AMX.cacheLocal.oublier('demandes'); },
    etat: function (vin) { var d = AMX.demandes.parVin(vin); return d ? d.etat : ''; },
    libelle: function (etat) { return (DEM_ETATS[etat] || {}).libelle || etat || ''; }
  };
  // La puce « BT » d'un véhicule : grise (aucune demande) / orange (envoyée) / verte (approuvée, no) / rouge (retournée).
  AMX.demandePuce = function (vin, opts) {
    opts = opts || {};
    var d = AMX.demandes.parVin(vin);
    if (!d || d.etat === 'annulee') return opts.toujours ? h('span.puce.dem-puce.dem-aucune', { text: 'BT', title: 'Aucune demande de travaux au service' }) : null;
    var e = DEM_ETATS[d.etat] || DEM_ETATS.envoyee;
    var texte = d.etat === 'approuvee' ? 'BT ' + (d.btNo || '✓') : (d.etat === 'retournee' ? 'BT · question' : 'BT · demandé');
    if (d.type === 'retouche') texte = d.etat === 'approuvee' ? 'Retouche · BT ' + (d.btNo || '✓') : (d.etat === 'retournee' ? 'Retouche · question' : 'Retouche · demandée');
    var titre = e.libelle + (d.etat === 'envoyee' && d.heuresAttente !== null && d.heuresAttente !== undefined ? ' — il y a ' + AMX.demandes.heures(d.heuresAttente) : '') + (d.etat === 'approuvee' ? ' par ' + (d.approuvePar || '') : '') + (d.etat === 'retournee' && d.commentaire ? ' : ' + d.commentaire : '') + ' — cliquez pour le suivi service';
    var el = h('a.puce.dem-puce.dem-' + d.etat + (e.puce ? '.' + e.puce : ''), { href: AMX.lien('service', 'encours', { vin: vin }), text: texte, title: titre, onclick: function (ev) { ev.stopPropagation(); } });
    return el;
  };
  AMX.demandes.heures = function (hrs) { hrs = Number(hrs) || 0; if (hrs < 1) return 'moins d\'une heure'; if (hrs < 48) return Math.round(hrs) + ' h'; return Math.round(hrs / 24) + ' j'; };

  /* ------------------------------ Parcours -------------------------------- */
  // Neuf pastilles : fait (vert), en cours (bleu), à faire (gris), sauté (hachuré),
  // autorisation en attente (ambre) ou refusée (rouge), verrouillé (cadenas).
  function parcours(s, opts) {
    opts = opts || {};
    var etapes = AMX.service.etapes();
    var idxPorte = indexEtape('autorisation', etapes);
    var accepte = s.autorisation && s.autorisation.decision === 'accepte';
    var refuse = s.autorisation && s.autorisation.decision === 'refuse';
    var el = h('div.svc-parcours' + (opts.compact ? '.compact' : ''));
    etapes.forEach(function (e, i) {
      var x = (s.etapes && s.etapes[e.id]) || { etat: 'afaire' };
      var cls = x.etat;
      var titre = e.libelle + ' — ' + (ETATS[x.etat] ? ETATS[x.etat].libelle : x.etat);
      if (e.porte) { cls = refuse ? 'refuse' : (accepte ? 'fait' : 'attente'); titre = e.libelle + ' — ' + (refuse ? 'refusé' : (accepte ? 'accepté' : 'en attente')); }
      else if (i > idxPorte && !accepte) { cls = 'verrou'; titre = e.libelle + ' — verrouillé (autorisation détail requise)'; }
      if (s.statut === 'encours' && e.id === s.etapeCourante && cls !== 'verrou') cls += ' courante';
      var court = e.court;
      if (echangeSuivi(s)) {   // 7 nov. : un échange est repris sur place, sa vérification est sautée d'office
        if (e.id === 'arrivee') { court = 'Reprise'; titre = 'Repris en échange — ' + (ETATS[x.etat] ? ETATS[x.etat].libelle : x.etat); }
        else if (e.id === 'verification' && x.auto === 'echange') titre = e.libelle + ' — sautée d\'office (échange)';
      }
      el.appendChild(h('div.svc-pas.' + cls.split(' ').join('.'), { title: titre }, [h('span.pt', e.porte && !accepte && !refuse ? '!' : (cls.indexOf('verrou') === 0 ? '' : '')), opts.compact ? null : h('span.lb', { text: court })]));
    });
    return el;
  }

  /* -------------------- Bloc pour le panneau du registre Detail --------------- */
  function blocRegistre(v, onChange) {
    var bloc = h('div.bloc', [h('h3', ['Suivi service', h('a.btn.petit', { href: AMX.lien('service', 'encours', { vin: v.vin }), text: 'Ouvrir le suivi' })])]);
    var zone = h('div.chargement', [h('span.spin'), 'Chargement…']);
    bloc.appendChild(zone);
    var dessiner = function () {
      var s = AMX.service.parVin(v.vin);
      AMX.vider(zone); zone.className = '';
      if (!s) { zone.appendChild(h('div.doux.petit', v.statut === 'stock' ? 'Déjà en stock : aucun suivi en cours.' : 'Aucun suivi pour ce véhicule.')); return; }
      var st = STATUTS[s.statut] || STATUTS.encours, cour = etapeDef(s.etapeCourante, AMX.service.etapes());
      zone.appendChild(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '8px' } }, [
        h('span.badge.' + st.couleur, { text: st.libelle }),
        s.statut === 'encours' && cour ? h('span.puce' + (s.enRetard ? '.alerte' : ''), { text: 'Étape : ' + cour.libelle + (s.joursEtape !== null && s.joursEtape !== undefined ? ' · ' + s.joursEtape + ' j' : '') }) : null,
        s.joursTotal !== null && s.joursTotal !== undefined ? h('span.puce' + (s.enRetard ? '.alerte' : ''), { text: s.joursTotal + ' j depuis l\'arrivée' }) : null
      ]));
      zone.appendChild(parcours(s));
      if (s.statut === 'encours' && s.etapeCourante === 'autorisation') zone.appendChild(h('div.alerte-bloc.attention', { style: { marginTop: '8px' } }, [h('span', { html: I.alerte }), h('div', 'En attente de la décision Détail / Wholesale : le BT ne peut pas être ouvert.')]));
      var dp = AMX.demandePuce(v.vin); if (dp) zone.appendChild(h('div', { style: { marginTop: '8px' } }, [dp]));
    };
    AMX.service.charger().then(dessiner).catch(function (e) { AMX.vider(zone); zone.className = 'doux petit'; zone.textContent = 'Suivi indisponible : ' + AMX.erreurTexte(e); });
    AMX.demandes.charger().catch(function () {});
    return bloc;
  }

  /* ------------------------------- Section -------------------------------- */
  AMX.section('service', {
    titre: 'Service', icone: 'service', ordre: 15,
    onglets: [
      { id: 'encours', titre: 'En cours', compteur: function () { var l = AMX.service.enCache(); return l ? l.filter(function (s) { return s.statut === 'encours'; }).length : ''; } },
      { id: 'autoriser', titre: 'Direction', compteur: function () { var l = AMX.service.enCache(); return l ? l.filter(attendDirecteur).length : ''; } },
      { id: 'termines', titre: 'Terminés' },
      /* 16 oct. : carnet de rendez-vous du service (assets/rdv.js, pilote VW Brossard) */
      { id: 'rendezvous', titre: 'Rendez-vous', compteur: function () { return (AMX.rdv && AMX.rdv.compteur) ? AMX.rdv.compteur() : ''; } },
      /* 20 oct. : Texto — estimés par texto, conversations, paiements, suivi de courtoisie (assets/texto.js, Texto.gs) */
      { id: 'texto', titre: 'Texto', compteur: function () { return (AMX.texto && AMX.texto.compteur) ? AMX.texto.compteur() : ''; } }
    ],
    monter: function (conteneur, ctx) { return new SectionService(conteneur, ctx); }
  });

  /* La section Service a trois sous-modules : le suivi (reconditionnement), le carnet de rendez-vous (rdv.js) et Texto (texto.js). */
  function SectionService(conteneur, ctx) { this.conteneur = conteneur; this.groupe = ''; this.sous = null; this.naviguer(ctx); }
  SectionService.prototype.naviguer = function (ctx) {
    var groupe = ctx.onglet === 'rendezvous' ? 'rdv' : (ctx.onglet === 'texto' ? 'texto' : 'suivi');
    if (groupe !== this.groupe) {
      if (this.sous && this.sous.demonter) { try { this.sous.demonter(); } catch (e) {} }
      AMX.vider(this.conteneur);
      this.groupe = groupe;
      var absent = function (nom) { this.conteneur.appendChild(h('div.page', [h('div.vide', 'Module introuvable (' + nom + ').')])); return {}; }.bind(this);
      this.sous = groupe === 'rdv' ? ((AMX.rdv && AMX.rdv.monter) ? AMX.rdv.monter(this.conteneur, ctx) : absent('assets/rdv.js'))
        : (groupe === 'texto' ? ((AMX.texto && AMX.texto.monter) ? AMX.texto.monter(this.conteneur, ctx) : absent('assets/texto.js')) : new Suivi(this.conteneur, ctx));
    } else if (this.sous && this.sous.naviguer) this.sous.naviguer(ctx);
  };
  SectionService.prototype.demonter = function () { if (this.sous && this.sous.demonter) this.sous.demonter(); };

  function Suivi(conteneur, ctx) {
    var self = this;
    this.conteneur = conteneur;
    this.onglet = ctx.onglet || 'encours';
    this.selection = ctx.params.vin || '';
    this.suivis = [];
    this.filtres = this.filtresDefaut();
    this.tri = AMX.memo.lire('svc_tri', 'jours');
    this.ecritures = 0; this.generation = 0;
    this.ui2 = !!(AMX.ui2 && AMX.ui2());   /* v133 : page refaite dans la nouvelle interface */
    this.surCie = function () { if (self.detruit) return; self.filtres.compagnie = AMX.compagnieChoisie('service'); self.construireRail(); self.rendre(); if (AMX.gesteMenuRecent()) self.charger(); };   /* 3 nov. : relit si la copie a plus de 15 s (AMX.dureeCopie) */
    document.addEventListener('amx:compagnie', this.surCie);
    this.construire();
    this.charger();
    this.surService = function () { self.suivis = AMX.service.enCache() || self.suivis; self.construireRail(); self.rendre(); AMX.rafraichirSousBarre(); };
    document.addEventListener('amx:service', this.surService);
    // Demandes de travaux (8 oct.) : puces BT sur les lignes, bloc dans le panneau, KPI « au service ».
    this.surDemandes = function () { if (!self.detruit) self.rendre(); };
    document.addEventListener('amx:demandes', this.surDemandes);
    // 26 oct. : une occasion effacée du registre Detail (ici ou ailleurs) quitte la liste tout de suite.
    this.surInventaire = function (e) { if (!self.detruit && (!e || !e.detail || e.detail.feuille === 'DETAIL')) self.rendre(); };
    document.addEventListener('amx:inventaire', this.surInventaire);
    AMX.demandes.charger().then(this.surDemandes).catch(function () {});
    // Achats eBlock : puce « eBlock · n dommages » sur les lignes, fiche dans le dossier (même cache que Fiches eBlock).
    this.surEblock = function () { if (!self.detruit) self.rendre(); };
    if (AMX.eblock) { AMX.eblock.charger().then(this.surEblock).catch(function () {}); document.addEventListener('amx:eblock', this.surEblock); }
    if (AMX.ui2() && AMX.photosD2c) AMX.photosD2c.charger().then(this.surEblock).catch(function () {});
    if (AMX.openlane) { AMX.openlane.charger().then(this.surEblock).catch(function () {}); document.addEventListener('amx:openlane', this.surEblock); }
    // Rafraîchissement périodique : sans frais=1 (le cache serveur suffit, il est vidé à chaque écriture).
    this.minuterie = setInterval(function () { if (!document.hidden && !self.ecritures) { self.charger(); AMX.demandes.charger(true).catch(function () {}); } }, 120000);
  }
  // La compagnie n'est PAS remise à zéro : c'est le choix du site (AMX.compagnieChoisie), gardé
  // d'un onglet et d'une page à l'autre tant que Maxime ne clique pas sur une autre concession.
  Suivi.prototype.filtresDefaut = function () { return { recherche: '', compagnie: AMX.compagnieChoisie('service'), etapes: null, retard: false }; };
  Suivi.prototype.demonter = function () { this.detruit = true; if (this.sel) this.sel.quitter(); document.removeEventListener('amx:inventaire', this.surInventaire); clearInterval(this.minuterie); document.removeEventListener('amx:compagnie', this.surCie); document.removeEventListener('amx:service', this.surService); document.removeEventListener('amx:profil', this.surProfil); document.removeEventListener('amx:eblock', this.surEblock); document.removeEventListener('amx:openlane', this.surEblock); document.removeEventListener('amx:demandes', this.surDemandes); };
  Suivi.prototype.naviguer = function (ctx) {
    if (ctx.onglet !== this.onglet) { this.onglet = ctx.onglet; this.filtres = this.filtresDefaut(); this.selection = ctx.params.vin || ''; this.construireRail(); this.rendre(); }
    else if (ctx.params.vin && ctx.params.vin !== this.selection) { this.selection = ctx.params.vin; this.rendre(); }
  };

  /* ---------------------------- Construction ------------------------------ */
  Suivi.prototype.construire = function () {
    var self = this;
    if (this.ui2) { this.construireUi2(); return; }
    AMX.vider(this.conteneur);
    this.elKpis = h('div.kpis');
    this.elRail = h('aside.rail');
    this.elListe = h('div');
    this.creerSelection();
    this.elPanneau = h('aside.panneau');
    this.elOutils = h('div.outils-liste');
    this.elAgencement = h('div.agencement', [this.elRail, h('div.colonne-liste', [this.elOutils, this.elListe]), this.elPanneau]);
    this.elCies = h('div.barre-cies');   /* 16 oct. : rangée de concessions sous l'en-tête, comme partout */
    this.conteneur.appendChild(h('div.page', [
      h('div.entete-page', [
        h('div', [h('h1', 'Suivi service'), h('p#svc-etat', { text: 'Chargement…' })]),
        h('div.actions', [
          h('button.btn.fantome.icone', { title: 'Filtres', html: I.filtre, onclick: function () { self.elRail.classList.toggle('ouvert'); } }),
          h('button.btn', { html: I.rafraichir + '<span>Rafraîchir</span>', onclick: function () { self.charger(true); } }),
          h('button.btn', { html: I.telecharger + '<span>Exporter Excel</span>', onclick: function () { self.exporter(); } }),
          AMX.estAdmin() ? h('button.btn', { html: I.outils + '<span>Cibles</span>', onclick: function () { self.modaleCibles(); } }) : null,
          AMX.estAdmin() ? h('button.btn', { title: 'Recopie les suivis dans l\'onglet « Service » des feuilles de concession (BMW)', html: I.externe + '<span>Feuilles</span>', onclick: function () { self.miroir(); } }) : null,
          null
        ])
      ]),
      this.elCies, this.elKpis, this.elAgencement
    ]));
    this.construireRail();
    // Les permissions (portée, compagnies visibles) arrivent souvent après le premier rendu : on refait le rail.
    var moi = this;
    // Profil (portée) arrivé après le montage : on revalide la concession choisie (un vieux choix hors portée est ignoré).
    this.surProfil = function () { if (!moi.detruit) { moi.filtres.compagnie = AMX.compagnieChoisie('service'); moi.construireRail(); moi.rendre(); } };
    document.addEventListener('amx:profil', this.surProfil);
  };

  Suivi.prototype.construireRail = function () {
    var self = this, f = this.filtres, etapes = AMX.service.etapes();
    if (this.ui2) { this.construireFiltresUi2(); return; }
    AMX.vider(this.elRail);
    var rech = h('div.recherche', [h('span', { html: I.recherche }), h('input.saisie', { type: 'search', placeholder: 'VIN, modèle, # stock, BT — tous les suivis', value: f.recherche, oninput: AMX.debounce(function (e) { f.recherche = e.target.value; self.rendre(); }, 120) })]);
    // Concession : rangée de pastilles sous l'en-tête (16 oct., même présentation partout), compte des suivis de
    // l'onglet par concession, choix gardé pour tout le site (AMX.choisirCompagnie) jusqu'au prochain clic.
    var o = this.onglet, suivis = this.suivis;
    var parOnglet = function (s) { return o === 'termines' ? s.statut !== 'encours' : o === 'autoriser' ? attendDirecteur(s) : s.statut === 'encours'; };
    AMX.barreConcessions(this.elCies, { domaine: 'service', valeur: f.compagnie,
      compte: function (c) { return suivis.filter(function (s) { return parOnglet(s) && (!c || String(s.compagnie || '').toUpperCase() === c); }).length; },
      onchange: function (c) { f.compagnie = c; self.construireRail(); self.rendre(); } });
    this.elBandeau = AMX.bandeauPortee('service', f.compagnie, !!f.recherche);
    this.elRail.appendChild(h('div.groupe', [h('h3', 'Recherche'), this.elBandeau, rech]));
    if (this.onglet !== 'termines') {
      var grp = h('div.groupe', [h('h3', ['Étape courante', h('button', { type: 'button', text: f.etapes ? 'Toutes' : '', onclick: function () { f.etapes = null; self.construireRail(); self.rendre(); } })])]);
      var base = this.base();
      etapes.forEach(function (e) {
        if (e.id === 'arrivee') return;
        var n = base.filter(function (s) { return s.statut === 'encours' && s.etapeCourante === e.id; }).length;
        var cb = h('input', { type: 'checkbox', checked: !f.etapes || f.etapes.indexOf(e.id) >= 0 });
        cb.addEventListener('change', function () {
          var cur = (f.etapes || etapes.map(function (x) { return x.id; })).slice();
          if (cb.checked) { if (cur.indexOf(e.id) < 0) cur.push(e.id); } else cur = cur.filter(function (x) { return x !== e.id; });
          f.etapes = cur; self.construireRail(); self.rendre();
        });
        grp.appendChild(h('label.case', [cb, h('span.pastille', { style: { background: e.porte ? 'var(--ambre)' : 'var(--bleu)' } }), h('span', { text: e.libelle }), h('span.compte', { text: n })]));
      });
      var cbRetard = h('input', { type: 'checkbox', checked: f.retard });
      cbRetard.addEventListener('change', function () { f.retard = cbRetard.checked; self.rendre(); });
      grp.appendChild(h('div', { style: { marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--ligne)' } }, [h('label.case', [cbRetard, h('span.pastille', { style: { background: 'var(--rouge)' } }), h('span', 'En retard seulement')])]));
      this.elRail.appendChild(grp);
    }
    var cibles = AMX.service.cibles();
    this.elRail.appendChild(h('div.groupe', [h('h3', 'Cibles'), h('div.doux.petit', { style: { lineHeight: '1.6' } }, [
      h('div', [h('b', { text: cibles.total + ' j' }), ' de l\'arrivée à « Prêt à vendre »']),
      h('div', etapes.filter(function (e) { return (cibles.etapes[e.id] || 0) > 0; }).map(function (e) { return e.court + ' ' + cibles.etapes[e.id] + ' j'; }).join(' · '))
    ])]));
  };

  /* ----------------- v133 : Suivi service refait (nouvelle interface, html.ui2) -----------------
     Comme Occasion : un en-tête avec le menu « … », au plus cinq chiffres, une barre de filtres au-dessus de la liste
     (recherche, étapes en pastilles avec leur nombre, « En retard ») ; plus de volet de gauche. */
  Suivi.prototype.construireUi2 = function () {
    var self = this;
    AMX.vider(this.conteneur);
    this.elKpis = h('div.kpis.inv2-resume');
    this.elRail = h('div.inv2-filtres');
    this.elPortee = h('div.portee-chiffres');
    this.elListe = h('div');
    this.creerSelection();
    this.elPanneau = h('aside.panneau');
    this.elOutils = h('div.outils-liste');
    this.elAgencement = h('div.agencement.sans-rail', [h('div.colonne-liste', [this.elOutils, this.elListe]), this.elPanneau]);
    this.elCies = h('div');
    this.elRechercheUi2 = h('input.saisie', { type: 'search', placeholder: 'NIV, modèle, # stock, BT — tous les suivis', value: this.filtres.recherche, 'aria-label': 'Chercher dans le suivi service',
      oninput: AMX.debounce(function (e) { self.filtres.recherche = e.target.value; self.construireFiltresUi2(); self.rendre(); }, 140) });
    cssSv2();
    this.elAFaire = h('div.sv2-afaire');
    var menu = AMX.menuActions([
      { texte: 'Rafraîchir', icone: I.rafraichir, action: function () { self.charger(true); } },
      { texte: 'Exporter Excel', icone: I.telecharger, action: function () { self.exporter(); } },
      AMX.estAdmin() ? { texte: 'Cibles (jours par étape)', icone: I.outils, action: function () { self.modaleCibles(); } } : null,
      AMX.estAdmin() ? { texte: 'Recopier dans les feuilles des concessions', icone: I.externe, action: function () { self.miroir(); } } : null
    ]);
    this.conteneur.appendChild(h('div.page.inv2.sv2', [
      h('div.entete-page.sv2-tete', [
        h('div.inv2-titre', [h('h1', 'Suivi service'), h('p#svc-etat.inv2-etat', { text: 'Chargement…' })]),
        h('div.actions', [menu])
      ]),
      /* v680 (20 déc.) : même disposition qu'Occasion — grosses tuiles qui filtrent, « À régler », une rangée, grosses lignes */
      this.elKpis, this.elAFaire, this.elRail, this.elPortee, this.elAgencement
    ]));
    this.construireFiltresUi2();
    var moi = this;
    this.surProfil = function () { if (!moi.detruit) { moi.filtres.compagnie = AMX.compagnieChoisie('service'); moi.construireRail(); moi.rendre(); } };
    document.addEventListener('amx:profil', this.surProfil);
  };
  /* v680 : une rangée — recherche · étape · tri · Sélectionner (le nombre d'une étape = ce qu'on verra en la choisissant). */
  Suivi.prototype.construireFiltresUi2 = function () {
    var self = this, f = this.filtres, cherche = !!(f.recherche && f.recherche.trim());
    if (!this.elRechWrap || this.elRechWrap.parentNode !== this.elRail) {
      AMX.vider(this.elRail);
      this.elRechWrap = h('div.recherche.inv2-recherche', [h('span', { html: I.recherche }), this.elRechercheUi2]);
      this.elPastillesUi2 = h('div.sv2-choix');
      this.elRail.appendChild(this.elRechWrap); this.elRail.appendChild(this.elPastillesUi2);
      if (this.sel) this.elRail.appendChild(this.sel.bouton);
    }
    var choix = AMX.vider(this.elPastillesUi2);
    if (this.onglet !== 'termines') {
      var enCours = this.filtrer('etapes').filter(function (s) { return s.statut === 'encours'; });
      var sel = h('select.saisie', { 'aria-label': 'Étape', onchange: function (e) { f.etapes = e.target.value ? [e.target.value] : null; f.recherche = ''; self.elRechercheUi2.value = ''; self.rendre(); } });
      sel.appendChild(h('option', { value: '', text: 'Toutes les étapes' }));
      AMX.service.etapes().forEach(function (e) {
        var n = enCours.filter(function (s) { return s.etapeCourante === e.id; }).length, ici = !cherche && f.etapes && f.etapes.indexOf(e.id) >= 0;
        if (n || ici) sel.appendChild(h('option', { value: e.id, selected: !!ici, text: e.libelle + ' (' + n + ')' }));
      });
      choix.appendChild(sel);
    }
    var tri = h('select.saisie', { 'aria-label': 'Trier', onchange: function (e) { self.tri = e.target.value; AMX.memo.ecrire('svc_tri', self.tri); self.rendre(); } });
    [['jours', 'Les plus longs d\'abord'], ['etape', 'Par étape'], ['maj', 'Derniers changements'], ['modele', 'Modèle'], ['stock', '# stock']].forEach(function (o) { tri.appendChild(h('option', { value: o[0], selected: self.tri === o[0], text: o[1] })); });
    choix.appendChild(tri);
  };

  /* ------------------------------- Données -------------------------------- */
  Suivi.prototype.charger = function (force) {
    var self = this, gen = this.generation, etat = document.getElementById('svc-etat');
    var enCache = AMX.service.enCache();
    if (enCache) { this.suivis = enCache; this.rendre(); }
    else { this.elListe.innerHTML = ''; this.elListe.appendChild(AMX.chargeur('Suivi service')); }
    return AMX.service.charger(force).then(function (d) {
      if (gen !== self.generation) return;
      self.suivis = d.suivis || [];
      if (etat) etat.textContent = self.suivis.filter(function (s) { return s.statut === 'encours'; }).length + ' véhicules en reconditionnement · synchronisé à ' + new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
      self.construireRail(); self.rendre(); AMX.rafraichirSousBarre();
    }).catch(function (e) {
      if (etat) etat.textContent = 'Serveur injoignable : ' + AMX.erreurTexte(e);
      if (!enCache) this.elListe.innerHTML = '';
      AMX.toast('Impossible de charger le suivi service : ' + AMX.erreurTexte(e), 'erreur');
    }.bind(this));
  };

  // Une écriture : jamais rejouée ; le serveur renvoie le suivi à jour.
  // 7 oct. (vitesse — Maxime : « changer de statut est trop long ») : une étape cochée se voit
  // TOUT DE SUITE (le suivi est retouché localement avant l'envoi), la requête part avec une
  // requête de secours, puis le `suivi` renvoyé par le serveur remplace la retouche ; refus ou
  // erreur → on remet l'ancien suivi.
  var ACTIONS_SECOURS = { serviceEtape: 1, serviceNote: 1, serviceAutoriser: 1, serviceDejaPret: 1 };
  Suivi.prototype.retoucheOptimiste = function (payload) {
    if (payload.action !== 'serviceEtape') return null;
    var s = AMX.service.parVin(payload.vin);
    if (!s || !s.etapes || !s.etapes[payload.etape]) return null;
    var copie = JSON.parse(JSON.stringify(s));
    var e = copie.etapes[payload.etape], now = payload.date ? new Date(payload.date).toISOString() : new Date().toISOString();
    var inchange = e.etat === payload.etat && !payload.date;
    if (payload.etat === 'encours') { e.etat = 'encours'; if (!inchange) { e.debut = now; e.fin = ''; } }
    else if (payload.etat === 'fait' || payload.etat === 'saute') { e.etat = payload.etat; if (!inchange) { e.fin = now; e.debut = e.debut || now; } }
    else { e.etat = 'afaire'; e.debut = ''; e.fin = ''; e.resultat = ''; }
    e.par = AMX.session.courriel || e.par;
    if (payload.note !== undefined) e.note = payload.note;
    if (payload.no !== undefined) { e.no = payload.no; if (payload.etape === 'bt') copie.btNo = payload.no; }
    if (payload.resultat !== undefined) e.resultat = payload.resultat;
    if (payload.etape === 'arrivee' && payload.etat === 'fait') copie.arrivee = e.fin;
    if (payload.etape === 'pret') copie.statut = payload.etat === 'fait' ? 'pret' : (copie.statut === 'pret' ? 'encours' : copie.statut);
    copie._optimiste = true;
    return { avant: s, apres: copie };
  };
  Suivi.prototype.ecrire = function (payload, message) {
    var self = this;
    this.ecritures++; this.generation++;
    var etat = document.getElementById('svc-etat'); if (etat) etat.textContent = 'Enregistrement…';
    var retouche = this.retoucheOptimiste(payload);
    if (retouche) AMX.service.remplacer(retouche.apres);
    var revenir = function () { if (retouche) { AMX.service.remplacer(retouche.avant); retouche = null; } };
    return AMX.post(payload, { secours: ACTIONS_SECOURS[payload.action] ? true : false }).then(function (d) {
      self.ecritures--;
      if (d.refuse || d.ok === false) {
        var motif = d.erreur || d.message || 'action refusée';
        AMX.toast('Non enregistré — ' + motif, d.bloque ? 'attention' : 'erreur', 6000);
        if (etat) etat.textContent = motif;
        revenir();
        throw new Error(motif);
      }
      if (d.suivi) AMX.service.remplacer(d.suivi);
      AMX.toast(d.message || message || 'Enregistré', 'ok');
      if (etat) etat.textContent = 'Enregistré à ' + new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
      // Un changement de statut du véhicule (prêt → en stock) se voit au registre.
      if (payload.etape === 'pret' || payload.action === 'serviceAutoriser') AMX.inventaire.lire('DETAIL', true).catch(function () {});
      return d;
    }, function (e) {
      self.ecritures--;
      AMX.toast('Réponse du serveur incertaine — relecture… (' + AMX.erreurTexte(e) + ')', 'attention', 6000);
      revenir();
      return AMX.service.charger(true).then(function () { throw e; });
    });
  };

  /* ------------------------------- Filtres -------------------------------- */
  /* 26 oct. — Maxime : « effacer peu importe où je les vois ». « Sélectionner » puis Supprimer (droit « Supprimer ») : le véhicule
     est retiré du registre Detail, donc du service, de l'Analyse occasion et du Prix du marché. */
  Suivi.prototype.creerSelection = function () {
    if (this.sel) this.sel.quitter();
    this.sel = AMX.modeSelection({ liste: this.elListe, selecteur: '.ligne', actions: [
      AMX.perm('supprimer') ? { texte: 'Supprimer du registre', icone: I.corbeille, danger: true, action: function (vins, vider) {
        AMX.inventaire.supprimer(vins, { feuille: 'DETAIL' }).then(function (faits) { if (faits) vider(); });
      } } : null] });
  };
  /* Le registre Detail en mémoire fait foi : un suivi « en cours » dont le véhicule n'y est plus (effacé ici ou ailleurs) est caché
     sans attendre le serveur. Seulement pour les concessions présentes dans ce registre (un accès « service » plus large que
     l'inventaire ne cache rien). */
  Suivi.prototype.absent = function (s) {
    var reg = AMX.inventaire && AMX.inventaire.enCache ? AMX.inventaire.enCache('DETAIL') : null;
    if (!Array.isArray(reg) || !reg.length || !s || s.statut !== 'encours') return false;
    if (this._regRef !== reg) {
      var vins = {}, cies = {};
      reg.forEach(function (v) { if (v && v.vin) { vins[String(v.vin).toUpperCase()] = true; cies[String(v.compagnie || '').toUpperCase()] = true; } });
      this._regRef = reg; this._regVins = vins; this._regCies = cies;
    }
    return !!this._regCies[String(s.compagnie || '').toUpperCase()] && !this._regVins[String(s.vin || '').toUpperCase()];
  };
  Suivi.prototype.base = function () {
    var f = this.filtres, o = this.onglet, self = this;
    return this.suivis.filter(function (s) {
      if (self.absent(s)) return false;
      if (f.compagnie && String(s.compagnie || '').toUpperCase() !== f.compagnie) return false;
      if (o === 'termines') return s.statut !== 'encours';
      if (o === 'autoriser') return attendDirecteur(s);
      return s.statut === 'encours';
    });
  };
  // v138 : `sauf` ('etapes', 'retard' ou 'demandes') = le filtre à ne pas appliquer, pour compter une pastille ou un chiffre.
  Suivi.prototype.filtrer = function (sauf) {
    var f = this.filtres;
    var l = this.base();
    // Recherche « partout » (Maxime, 6 oct.) : dès qu'on tape, on fouille tous les suivis —
    // en cours, direction, terminés, refusés — sans tenir compte de l'onglet, des étapes ni du
    // retard. Seule la compagnie choisie reste. La ligne dit où il en est.
    if (f.recherche && f.recherche.trim()) {
      var moi = this;
      l = this.suivis.filter(function (s) { return !moi.absent(s) && (!f.compagnie || String(s.compagnie || '').toUpperCase() === f.compagnie); });
    } else {
      if (sauf !== 'etapes' && f.etapes && this.onglet !== 'termines') l = l.filter(function (s) { return f.etapes.indexOf(s.etapeCourante) >= 0; });
      if (sauf !== 'retard' && f.retard) l = l.filter(function (s) { return s.enRetard; });
      if (sauf !== 'demandes' && f.demandes) l = l.filter(function (s) { var e = AMX.demandes.etat(s.vin); return e === 'envoyee' || e === 'retournee'; });
    }
    if (f.recherche) {
      var mots = AMX.motsCherches(f.recherche);   /* v138 : même recherche partout (AMX.correspond) */
      l = l.filter(function (s) { return AMX.correspond([s.vin, s.modele, s.stock, s.btNo], mots); });
    }
    var etapes = AMX.service.etapes();
    var cmp = {
      jours: function (a, b) { return (b.joursTotal || 0) - (a.joursTotal || 0); },
      etape: function (a, b) { return indexEtape(a.etapeCourante, etapes) - indexEtape(b.etapeCourante, etapes) || (b.joursEtape || 0) - (a.joursEtape || 0); },
      maj: function (a, b) { return new Date(b.maj) - new Date(a.maj); },
      modele: function (a, b) { return String(a.modele || '').localeCompare(String(b.modele || ''), 'fr'); },
      stock: function (a, b) { return String(a.stock || 'zzz').localeCompare(String(b.stock || 'zzz'), 'fr', { numeric: true }); }
    }[this.tri] || function () { return 0; };
    return l.slice().sort(cmp);
  };

  /* -------------------------------- Rendu --------------------------------- */
  Suivi.prototype.rendre = function () {
    if (this.elBandeau && this.elBandeau.parentNode) { var nb = AMX.bandeauPortee('service', this.filtres.compagnie, !!this.filtres.recherche); this.elBandeau.parentNode.replaceChild(nb, this.elBandeau); this.elBandeau = nb; }
    if (this.ui2 && this.elPastillesUi2) this.construireFiltresUi2();   /* v138 : les nombres des pastilles suivent les données et les filtres */
    var liste = this.filtrer();
    this.listeCourante = liste;
    this.rendreKpis(liste);
    this.rendreOutils(liste);
    this.rendreListe(liste);
    this.rendrePanneau();
  };

  Suivi.prototype.rendreKpis = function (liste) {
    var self = this, f = this.filtres, cibles = AMX.service.cibles();
    AMX.vider(this.elKpis);
    var tous = this.suivis.filter(function (s) { return !f.compagnie || String(s.compagnie || '').toUpperCase() === f.compagnie; });
    var enCours = tous.filter(function (s) { return s.statut === 'encours'; });
    var aAutoriser = enCours.filter(attendDirecteur).length;
    var enRetard = enCours.filter(function (s) { return s.enRetard; }).length;
    var prets = tous.filter(function (s) { return s.statut === 'pret' && AMX.joursDepuis(s.maj) <= 30; });
    var refuses = tous.filter(function (s) { return s.statut === 'refuse' && AMX.joursDepuis(s.maj) <= 30; }).length;
    var moy = prets.length ? Math.round(prets.reduce(function (a, s) { return a + (s.joursTotal || 0); }, 0) / prets.length * 10) / 10 : null;
    var kpi = function (valeur, libelle, opts) {
      opts = opts || {};
      var k = h((opts.onclick ? 'button' : 'div') + '.kpi' + (opts.classe ? '.' + opts.classe : '') + (opts.actif ? '.actif' : ''), opts.onclick ? { type: 'button', title: opts.titre || null, 'aria-pressed': opts.actif ? 'true' : 'false' } : { title: opts.titre || null }, [h('div.valeur', { text: valeur }), h('div.libelle', { text: libelle }), opts.sous ? h('div.sous', { text: opts.sous }) : null]);
      if (opts.onclick) k.addEventListener('click', opts.onclick);
      return k;
    };
    // Même compte que le registre Detail : au détail = en cours + prêts (suivis fermés).
    var resume = AMX.service.resume() || {};
    var auDetail = f.compagnie ? ((resume.parCompagnie || {})[f.compagnie] || {}).auDetail : resume.auDetail;
    if (auDetail === undefined || auDetail === null) auDetail = tous.filter(function (s) { return s.statut !== 'refuse' && s.dansRegistre !== false; }).length;
    var parStatut = resume.registreParStatut || {};
    var dem0 = (AMX.demandes.enCache() || []).filter(function (d) { return (!f.compagnie || String(d.compagnie || '').toUpperCase() === f.compagnie); });
    if (this.ui2) {
      /* v138 (Maxime : « quand je choisis un onglet, le calcul doit changer pour le représenter — partout ») : le premier
         chiffre, le retard et les demandes portent sur la liste que les filtres gardent (étape, recherche) ; « Au détail » et
         « Direction » restent des raccourcis vers le registre Detail et l'onglet Direction. */
      liste = liste || this.filtrer();
      var lesJours = liste.map(function (s) { return s.joursTotal; }).filter(function (j) { return typeof j === 'number' && !isNaN(j); });
      var joursMoy = lesJours.length ? Math.round(lesJours.reduce(function (a, j) { return a + j; }, 0) / lesJours.length * 10) / 10 : null;
      var sansRetard = this.filtrer('retard').filter(function (s) { return s.statut === 'encours' && s.enRetard; }).length;
      var sansDem = this.filtrer('demandes'), etatDem = function (s) { return AMX.demandes.etat(s.vin); };
      var att = sansDem.filter(function (s) { var e = etatDem(s); return e === 'envoyee' || e === 'retournee'; }).length, ret = sansDem.filter(function (s) { return etatDem(s) === 'retournee'; }).length;
      var tuile = function (n, texte, sous, ton, actif, clic) {
        return h('button.sv2-tuile' + (ton ? '.' + ton : '') + (actif ? '.actif' : ''), { type: 'button', 'aria-pressed': actif ? 'true' : 'false', onclick: function () { f.recherche = ''; if (self.elRechercheUi2) self.elRechercheUi2.value = ''; clic(); } }, [h('b', { text: String(n) }), h('span', { text: texte }), sous ? h('small', { text: sous }) : null]);
      };
      var vers = function (o) { if (self.onglet !== o) { AMX.aller('service', o); return; } self.rendre(); };
      var chercheKpi = !!(f.recherche && f.recherche.trim()), sansFiltre = !chercheKpi && !f.etapes && !f.retard && !f.demandes;
      if (this.onglet === 'termines') {
        this.elKpis.appendChild(tuile(prets.length, 'Prêts à vendre', 'en 30 jours', '', false, function () { self.rendre(); }));
        this.elKpis.appendChild(tuile(moy === null ? '—' : String(moy).replace('.', ',') + ' j', 'Temps moyen', 'cible ' + cibles.total + ' j', moy !== null && moy > cibles.total ? 'rouge' : '', false, function () { self.rendre(); }));
        this.elKpis.appendChild(tuile(refuses, 'Refusés au détail', 'en 30 jours', '', false, function () { self.rendre(); }));
        this.elKpis.appendChild(tuile(enCours.length, 'En préparation', 'voir la liste', '', false, function () { vers('encours'); }));
      } else {
        this.elKpis.appendChild(tuile(chercheKpi ? liste.length : this.filtrer('retard').filter(function (s) { return s.statut === 'encours'; }).length, chercheKpi ? 'Trouvés' : (this.onglet === 'autoriser' ? 'À la direction' : 'En préparation'), joursMoy === null ? '' : 'en moyenne ' + String(joursMoy).replace('.', ',') + ' j', '', sansFiltre, function () { f.etapes = null; f.retard = false; f.demandes = false; self.rendre(); }));
        this.elKpis.appendChild(tuile(sansRetard, 'En retard', 'plus de ' + cibles.total + ' j', sansRetard ? 'rouge' : '', !!f.retard && !chercheKpi, function () { f.retard = !f.retard; self.rendre(); }));
        if (this.onglet !== 'autoriser') this.elKpis.appendChild(tuile(aAutoriser, 'À la direction', 'à vérifier ou autoriser', aAutoriser ? 'ambre' : '', false, function () { vers('autoriser'); }));
        if (AMX.demandes.enCache()) this.elKpis.appendChild(tuile(att, 'Au service', 'en attente d\'un bon de travail', att ? 'ambre' : '', !!f.demandes && !chercheKpi, function () { f.demandes = !f.demandes; self.rendre(); }));
      }
      AMX.vider(this.elAFaire);
      var regler = [];
      if (ret && this.onglet !== 'termines') regler.push([ret + (ret > 1 ? ' demandes revenues avec une question' : ' demande revenue avec une question'), function () { f.retard = false; f.etapes = null; f.demandes = true; vers('encours'); }]);
      if (prets.length && this.onglet !== 'termines') regler.push([prets.length + (prets.length > 1 ? ' prêts à vendre' : ' prêt à vendre') + ' en 30 jours', function () { vers('termines'); }]);
      if (regler.length) { this.elAFaire.appendChild(h('span', { text: 'À voir' })); regler.forEach(function (r) { self.elAFaire.appendChild(h('button', { type: 'button', text: r[0], onclick: r[1] })); }); }
      this.rendrePorteeUi2(liste);
      return;
    }
    var sousDetail = f.compagnie ? 'registre Detail · ' + AMX.COMPAGNIES_TOUTES[f.compagnie] : (parStatut.achete || parStatut.stock ? (parStatut.achete || 0) + ' acheté' + ((parStatut.achete || 0) > 1 ? 's' : '') + ' · ' + (parStatut.stock || 0) + ' en stock' : 'registre Detail');
    this.elKpis.appendChild(kpi(auDetail, 'Au détail', { classe: 'neutre', sous: sousDetail, onclick: function () { AMX.aller('inventaire', 'detail'); } }));
    this.elKpis.appendChild(kpi(enCours.length, 'En reconditionnement', { sous: f.compagnie ? AMX.COMPAGNIES_TOUTES[f.compagnie] : 'Toutes compagnies', actif: this.onglet === 'encours' && !f.retard, onclick: function () { f.retard = false; f.etapes = null; AMX.aller('service', 'encours'); } }));
    this.elKpis.appendChild(kpi(aAutoriser, 'Direction', { classe: aAutoriser ? 'attention' : '', sous: 'à vérifier / autoriser', actif: this.onglet === 'autoriser', onclick: function () { AMX.aller('service', 'autoriser'); } }));
    this.elKpis.appendChild(kpi(enRetard, 'En retard', { classe: enRetard ? 'alerte' : '', sous: 'cible ' + cibles.total + ' j', actif: f.retard, onclick: function () { f.retard = !f.retard; if (self.onglet !== 'encours') { AMX.aller('service', 'encours'); return; } self.rendre(); } }));
    this.elKpis.appendChild(kpi(moy === null ? '—' : moy + ' j', 'Moyenne → ligne', { classe: 'neutre', sous: prets.length ? 'sur ' + prets.length + ' prêt' + (prets.length > 1 ? 's' : '') + ' (30 j)' : 'aucun prêt (30 j)' }));
    this.elKpis.appendChild(kpi(prets.length, 'Prêts 30 j', { sous: 'passés en stock', actif: this.onglet === 'termines', onclick: function () { AMX.aller('service', 'termines'); } }));
    if (refuses) this.elKpis.appendChild(kpi(refuses, 'Refusés 30 j', { classe: 'neutre', sous: 'vers wholesale' }));
    // Demandes de travaux en attente du service (8 oct.)
    var dem = (AMX.demandes.enCache() || []).filter(function (d) { return (!f.compagnie || String(d.compagnie || '').toUpperCase() === f.compagnie); });
    var attente = dem.filter(function (d) { return d.etat === 'envoyee'; }).length, retournees = dem.filter(function (d) { return d.etat === 'retournee'; }).length;
    if (AMX.demandes.enCache()) this.elKpis.appendChild(kpi(attente, 'Au service', { classe: attente ? 'attention' : 'neutre', sous: retournees ? retournees + ' retournée' + (retournees > 1 ? 's' : '') + ' avec une question' : 'demandes en attente du no de BT', actif: f.demandes, onclick: function () { f.demandes = !f.demandes; if (self.onglet !== 'encours') { AMX.aller('service', 'encours'); return; } self.rendre(); } }));
  };

  Suivi.prototype.rendrePorteeUi2 = function (liste) {
    var self = this, f = this.filtres, etapes = AMX.service.etapes(), t = (f.recherche || '').trim(), filtres = [];
    if (!this.elPortee) return;
    if (t) filtres.push('« ' + t + ' » — tous les suivis');
    else {
      if (f.etapes && this.onglet !== 'termines') filtres.push(f.etapes.map(function (id) { var e = etapes.filter(function (x) { return x.id === id; })[0]; return e ? (e.court || e.libelle) : id; }).join(' + '));
      if (f.retard) filtres.push('En retard');
      if (f.demandes) filtres.push('Demande au service');
    }
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: ['véhicule', 'véhicules'],
      contexte: [{ encours: 'En cours', autoriser: 'Direction', termines: 'Terminés' }[this.onglet] || '', f.compagnie ? (AMX.COMPAGNIES_TOUTES[f.compagnie] || f.compagnie) : 'toutes les concessions'],
      filtres: filtres,
      effacer: function () { f.etapes = null; f.retard = false; f.demandes = false; f.recherche = ''; if (self.elRechercheUi2) self.elRechercheUi2.value = ''; self.construireFiltresUi2(); self.rendre(); } });
  };
  Suivi.prototype.rendreOutils = function (liste) {
    var self = this, f = this.filtres;
    AMX.vider(this.elOutils);
    if (this.ui2) { this.elOutils.style.display = 'none'; return; }   /* v680 : tri et « Sélectionner » dans la rangée de la recherche */
    var sel = h('select.saisie', { onchange: function (e) { self.tri = e.target.value; AMX.memo.ecrire('svc_tri', self.tri); self.rendre(); } });
    [['jours', 'Jours depuis l\'arrivée'], ['etape', 'Étape'], ['maj', 'Dernière mise à jour'], ['modele', 'Modèle'], ['stock', '# stock']].forEach(function (o) { sel.appendChild(h('option', { value: o[0], selected: self.tri === o[0], text: 'Tri : ' + o[1] })); });
    /* 27 oct. (Maxime : « le bouton Sélectionner devrait être juste en haut des stocks et de la case à cocher ») : au-dessus de la liste, à gauche. */
    if (this.sel) this.elOutils.appendChild(this.sel.bouton);
    this.elOutils.appendChild(h('span.compte', [h('b', { text: liste.length }), ' véhicule' + (liste.length > 1 ? 's' : '')]));
    var puces = [];
    if (f.retard) puces.push(['En retard', function () { f.retard = false; }]);
    if (f.demandes) puces.push(['Au service (demande de travaux)', function () { f.demandes = false; }]);
    if (f.compagnie) puces.push([AMX.COMPAGNIES_TOUTES[f.compagnie] || f.compagnie, function () { f.compagnie = ''; AMX.choisirCompagnie(''); }]);
    if (f.etapes) puces.push([f.etapes.length + ' étape(s)', function () { f.etapes = null; }]);
    if (f.recherche) puces = [['« ' + f.recherche + ' » — tous les suivis' + (f.compagnie ? ', ' + (AMX.COMPAGNIES_TOUTES[f.compagnie] || f.compagnie) : ''), function () { f.recherche = ''; }]];
    puces.forEach(function (p) { var b = h('button.puce.info', { type: 'button', title: 'Retirer ce filtre', html: esc(p[0]) + ' ✕' }); b.addEventListener('click', function () { p[1](); self.construireRail(); self.rendre(); }); self.elOutils.appendChild(b); });
    this.elOutils.appendChild(h('span.espace'));
    this.elOutils.appendChild(sel);
  };

  Suivi.prototype.rendreListe = function (liste) {
    var self = this;
    AMX.vider(this.elListe);
    if (!liste.length) {
      var texte = this.onglet === 'autoriser' ? 'Aucun véhicule n\'attend la vérification à la livraison ni l\'autorisation détail.' : (this.onglet === 'termines' ? 'Aucun suivi terminé dans les 90 derniers jours.' : 'Aucun véhicule en reconditionnement — les véhicules « Acheté » du registre Detail apparaissent ici d\'eux-mêmes.');
      this.elListe.appendChild(h('div.vide', [h('div', { html: I.voiture }), h('h3', 'Rien à montrer'), h('div', texte)]));
      return;
    }
    var frag = document.createDocumentFragment();
    liste.slice(0, 400).forEach(function (s) { frag.appendChild(self.ligne(s)); });
    this.elListe.appendChild(h('div.liste', [frag]));
  };

  // 7 nov. (Louis Prassinos) : un véhicule repris en échange n'a pas de livraison à vérifier — le serveur saute l'étape
  // (Service.gs, `provenance` du suivi) ; avant le déploiement, la même règle du # stock (provenance.js).
  function echangeSuivi(s) {
    if (s.provenance) return s.provenance === 'echange';
    return !!(AMX.provenance && AMX.provenance.estEchange({ vin: s.vin, stock: s.stock, compagnie: s.compagnie }));
  }
  function puceProvenance(s) {
    if (!echangeSuivi(s)) return null;
    return h('span.puce.prov-echange', { text: 'Échange', title: 'Repris en échange : pas de vérification à la livraison' });
  }
  /* v680 : grosse ligne — photo, véhicule, avancement (la barre et l'étape en clair), jours ; carte au téléphone. */
  Suivi.prototype.ligneUi2 = function (s) {
    var self = this, etapes = AMX.service.etapes(), st = STATUTS[s.statut] || STATUTS.encours, cour = etapeDef(s.etapeCourante, etapes), enCours = s.statut === 'encours';
    var ongletDe = !enCours ? 'termines' : (attendDirecteur(s) ? 'autoriser' : 'encours');
    var ailleurs = (this.filtres.recherche && ongletDe !== this.onglet && !(this.onglet === 'encours' && ongletDe === 'autoriser')) ? { termines: 'Terminé', autoriser: 'À la direction', encours: 'En cours' }[ongletDe] : '';
    var im = AMX.photosD2c ? AMX.photosD2c.image(s.vin) : null, logo = AMX.logoMarque(marque(s));
    var photo = h('div.vignette', [logo]);
    if (im && im.url) { var i = h('img.sv2-photo', { src: im.url, alt: '', loading: 'lazy', onload: function () { if (i.naturalWidth > 1) photo.classList.add('a-photo'); } }); photo.appendChild(i); }
    var long = enCours && s.cibleEtape && s.joursEtape > s.cibleEtape;
    var depuis = enCours && s.joursEtape !== null && s.joursEtape !== undefined ? ' · depuis ' + s.joursEtape + ' j' + (s.cibleEtape ? ' (cible ' + s.cibleEtape + ')' : '') : '';
    var sous = [s.stock ? '#' + s.stock : '', echangeSuivi(s) ? 'Échange' : '', this.filtres.compagnie ? '' : (AMX.COMPAGNIES_TOUTES[s.compagnie] || s.compagnie || '')].filter(Boolean).join(' · ');
    var demande = AMX.demandePuce(s.vin) || (s.btNo ? h('span.sv2-bt', { text: 'Bon de travail ' + s.btNo }) : null);
    var jours = s.joursTotal === null || s.joursTotal === undefined ? '—' : s.joursTotal + ' j';
    var el = h('div.ligne.svc' + (this.selection && String(s.vin).toUpperCase() === String(this.selection).toUpperCase() ? '.actif' : ''), { dataset: { vin: s.vin } }, [
      photo,
      h('div.o-v', [h('div.titre', { text: s.modele || '(modèle à préciser)' }),
        h('div.o-s', [h('span', { text: sous }), h('button.o-niv', { type: 'button', title: 'Copier le NIV ' + s.vin, text: String(s.vin || '').slice(-8), onclick: function (e) { e.stopPropagation(); AMX.copier(s.vin, 'NIV copié'); } })]),
        demande || ailleurs ? h('div.o-a', [ailleurs ? h('span.sv2-ail', { text: ailleurs }) : null, demande]) : null]),
      h('div.sv2-av', [parcours(s, { compact: true }), h('div.sv2-et' + (long ? '.rouge' : (enCours && s.etapeCourante === 'autorisation' ? '.ambre' : '')), [h('b', { text: enCours ? (cour ? cour.libelle : '—') : st.libelle }), h('span', { text: depuis })])]),
      h('div.o-n.o-j' + (s.enRetard ? '.rouge' : ''), { text: jours, title: 'Depuis l\'arrivée' }),
      h('button.plus', { 'aria-label': 'Ouvrir la fiche', type: 'button', title: 'Ouvrir', html: I.chevron })
    ]);
    el.addEventListener('click', function () { self.selectionner(s.vin); });
    if (AMX.perm('supprimer') && AMX.glisserPourRetirer) {
      var g = AMX.glisserPourRetirer(el, { texte: 'Supprimer', titre: 'Supprimer du registre Detail (au doigt : glisser la ligne vers la gauche)', icone: I.corbeille, action: function () { AMX.inventaire.supprimer([s.vin], { feuille: 'DETAIL' }); } });
      if (g.bouton) el.appendChild(AMX.finLigne(el.lastChild, g.bouton));
    }
    return el;
  };
  function cssSv2() {
    if (document.getElementById('css-sv2')) return;
    var L = 'html.ui2 .sv2 .liste>.ligne';
    document.head.appendChild(h('style#css-sv2', { text: [
      '.sv2 .sv2-tete{margin-bottom:14px;align-items:center}.sv2 .sv2-tete h1{font-size:30px;line-height:1.15;margin:0}',
      'html.ui2 .sv2 .kpis.inv2-resume{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:0 0 14px;background:none;border:0;box-shadow:none;padding:0}',
      '.sv2-tuile{display:block;text-align:left;background:#fff;border:2px solid transparent;border-radius:16px;padding:16px 20px;font:inherit;color:#141A1F;cursor:pointer}.sv2-tuile:hover{border-color:#D5DBE1}.sv2-tuile.actif,.sv2-tuile.actif:hover{border-color:#008840}',
      '.sv2-tuile b{display:block;font-size:34px;line-height:1.1;font-weight:700}.sv2-tuile span{display:block;font-size:15px;font-weight:600;color:#141A1F}.sv2-tuile small{display:block;font-size:14px;color:#4B5563}.sv2-tuile.rouge b{color:#B42318}.sv2-tuile.ambre b{color:#955F10}',
      '.sv2-afaire{display:flex;flex-wrap:wrap;gap:6px 20px;align-items:center;font-size:15px;margin:0 2px 14px}.sv2-afaire:empty{display:none}.sv2-afaire>span{font-weight:700}.sv2-afaire button{border:0;background:none;padding:4px 0;font:inherit;font-weight:600;color:#955F10;text-decoration:underline;text-underline-offset:3px;cursor:pointer}',
      'html.ui2 .sv2 .inv2-filtres{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:none;border:0;box-shadow:none;padding:0;margin:0 0 12px}',
      'html.ui2 .sv2 .inv2-recherche{flex:1 1 280px;max-width:none;margin:0}html.ui2 .sv2 .inv2-recherche input{height:46px;font-size:16px;border-radius:12px;background:#fff}',
      '.sv2-choix{display:flex;gap:10px}.sv2-choix select.saisie,html.ui2 .sv2 .inv2-filtres>.btn{height:46px;font-size:15px;border-radius:12px;background-color:#fff;width:auto;max-width:250px}',
      'html.ui2 .sv2 .liste{background:#fff;border-radius:16px;border:0;overflow:hidden}',
      L + '{display:grid;grid-template-columns:84px minmax(0,1fr) minmax(260px,36%) 70px 30px;gap:0 18px;align-items:center;padding:12px 16px;min-height:78px;border:0;border-bottom:1px solid #EDF0F3;border-radius:0;margin:0;box-shadow:none;background:#fff;cursor:pointer}',
      L + '::after{display:none}' + L + ':last-child{border-bottom:0}' + L + ':hover{background:#F7F9FA}',
      '.sv2 .ligne .vignette{width:84px;height:60px;border-radius:10px;overflow:hidden;background:#F4F6F8;display:flex;align-items:center;justify-content:center;position:relative}.sv2 .vignette .logo-marque img{width:30px;height:30px;object-fit:contain}.sv2 .vignette img.sv2-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0}.sv2 .vignette.a-photo img.sv2-photo{opacity:1}',
      '.sv2 .o-v{min-width:0}.sv2 .ligne .titre{font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}.sv2 .o-s{font-size:14px;color:#4B5563;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-top:2px}.sv2 .o-niv{border:0;background:none;padding:0;font:13px ui-monospace,Menlo,monospace;color:#5F6978;cursor:copy}.sv2 .o-niv:hover{text-decoration:underline}',
      '.sv2 .o-a{display:flex;gap:4px 14px;flex-wrap:wrap;margin-top:4px;font-size:14px}.sv2 .o-a .puce{font-size:13px}.sv2-bt{color:#1A64BF;font-weight:600}.sv2-ail{color:#955F10;font-weight:600}',
      '.sv2 .sv2-av .svc-parcours{gap:4px}.sv2 .sv2-et{font-size:15px;margin-top:7px;color:#4B5563;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sv2 .sv2-et b{color:#141A1F;font-weight:600}.sv2 .sv2-et.rouge span{color:#B42318;font-weight:600}.sv2 .sv2-et.ambre b{color:#955F10}',
      '.sv2 .o-n{text-align:right;font-size:18px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.sv2 .o-n.rouge{color:#B42318}',
      '@media(max-width:760px){html.ui2 .sv2 .kpis.inv2-resume{grid-template-columns:1fr 1fr;gap:10px}.sv2-tuile{padding:12px 14px}.sv2-tuile b{font-size:28px}html.ui2 .sv2 .inv2-filtres>.sv2-choix{flex:1 1 100%;min-width:0}html.ui2 .sv2 .sv2-choix select.saisie{flex:1 1 0;min-width:0;width:0;text-overflow:ellipsis}.sv2 .sv2-tete{flex-direction:row;flex-wrap:nowrap}.sv2 .sv2-tete h1{font-size:26px}.sv2 .sv2-tete>:first-child{flex:1 1 auto}.sv2-afaire{gap:2px 16px}',
      L + '{grid-template-columns:84px minmax(0,1fr) auto;gap:10px 12px;padding:14px 12px}.sv2 .ligne .titre{white-space:normal}.sv2 .ligne .o-n{grid-column:3;grid-row:1;align-self:start}.sv2 .ligne .sv2-av{grid-column:1/-1;grid-row:2}.sv2 .o-niv{display:none}.sv2 .ligne>.plus,.sv2 .ligne>.ligne-fin{display:none!important}}'
    ].join('') }));
  }
  Suivi.prototype.ligne = function (s) {
    if (this.ui2) return this.ligneUi2(s);
    var self = this, etapes = AMX.service.etapes();
    var st = STATUTS[s.statut] || STATUTS.encours;
    var cour = etapeDef(s.etapeCourante, etapes);
    var cls = 'div.ligne.svc' + (s.enRetard ? '.retard' : '') + (s.statut === 'encours' && s.etapeCourante === 'autorisation' ? '.attente' : '') + (this.selection && String(s.vin).toUpperCase() === String(this.selection).toUpperCase() ? '.actif' : '');
    var etapeTexte = s.statut === 'encours' ? (cour ? cour.libelle : '—') : st.libelle;
    // En recherche « partout » : dire dans quel onglet le véhicule vit s'il n'est pas dans celui-ci.
    var ongletDe = s.statut !== 'encours' ? 'termines' : (attendDirecteur(s) ? 'autoriser' : 'encours');
    var ailleurs = (this.filtres.recherche && ongletDe !== this.onglet) ? { termines: 'Terminés', autoriser: 'Direction', encours: 'En cours' }[ongletDe] : '';
    var sousEtape = s.statut === 'encours' && s.joursEtape !== null && s.joursEtape !== undefined ? ('depuis ' + s.joursEtape + ' j' + (s.cibleEtape ? ' · cible ' + s.cibleEtape + ' j' : '')) : '';
    var el = h(cls, { dataset: { vin: s.vin } }, [
      h('div.vignette', { title: s.hasPhotos ? 'Photos disponibles' : 'Aucune photo' }, [AMX.logoMarque(marque(s)), s.hasPhotos ? h('span.cam', { html: I.photo }) : null]),
      h('div', { style: { minWidth: 0 } }, [
        h('div.titre', [h('span', { text: s.modele || '(modèle à préciser)' }), AMX.cfxPastilles ? AMX.cfxPastilles.puce(s.vin) : null]),
        h('div.sous', [h('span.vin', { text: s.vin }), s.stock ? h('span.puce.mono', { text: s.stock }) : null, h('span.puce', { text: s.compagnie || '—' }), puceProvenance(s), ailleurs ? h('span.puce.registre-autre', { text: 'Onglet ' + ailleurs, title: 'Ce véhicule est dans l\'onglet « ' + ailleurs + ' »' }) : null, AMX.demandePuce(s.vin) || (s.btNo ? h('span.puce.info', { text: 'BT ' + s.btNo }) : null), s.implicite ? h('span.puce', { text: 'Nouveau', title: 'Acheté au registre Detail, aucune action encore' }) : null, AMX.eblockPuce ? AMX.eblockPuce(s.vin) : null, AMX.openlanePuce ? AMX.openlanePuce(s.vin) : null])
      ]),
      h('div.cell.parcours', [h('span.l', 'Parcours'), parcours(s, { compact: true })]),
      h('div.cell.statut', [h('span.l', 'Étape'), h('span', [h('span.badge.' + (s.statut === 'encours' ? (s.etapeCourante === 'autorisation' ? 'ambre' : (s.enRetard ? 'rouge' : 'bleu')) : st.couleur), { text: etapeTexte })]), sousEtape ? h('span.jours' + (s.cibleEtape && s.joursEtape > s.cibleEtape ? '.alerte' : ''), { text: sousEtape }) : null]),
      h('div.montant', [h('span.l', 'Arrivée'), h('span' + (s.enRetard ? '.svc-rouge' : ''), { text: s.joursTotal === null || s.joursTotal === undefined ? '—' : s.joursTotal + ' j' })]),
      h('button.plus', { 'aria-label': 'Ouvrir la fiche', type: 'button', title: 'Ouvrir', html: I.chevron })
    ]);
    el.addEventListener('click', function () { self.selectionner(s.vin); });
    if (AMX.cfxPastilles) AMX.cfxPastilles.ligne(el, s.vin);
    /* 2 nov. — retirer en glissant (au doigt, vers la gauche ; à la souris, la corbeille prend la place de la flèche) : même
       suppression du registre Detail que « Sélectionner » (taper SUPPRIMER). */
    if (AMX.perm('supprimer') && AMX.glisserPourRetirer) {
      var g = AMX.glisserPourRetirer(el, { texte: 'Supprimer', titre: 'Supprimer du registre Detail (au doigt : glisser la ligne vers la gauche)', icone: I.corbeille, action: function () { AMX.inventaire.supprimer([s.vin], { feuille: 'DETAIL' }); } });
      if (g.bouton) el.appendChild(AMX.finLigne(el.lastChild, g.bouton));
    }
    return el;
  };

  Suivi.prototype.selectionner = function (vin) {
    this.selection = vin;
    history.replaceState(null, '', AMX.lien('service', this.onglet, vin ? { vin: vin } : {}));
    this.elListe.querySelectorAll('.ligne').forEach(function (l) { l.classList.toggle('actif', !!vin && l.dataset.vin === vin); });
    this.rendrePanneau();
    /* 2 nov. : la liste vient de se tasser à gauche — garder la ligne choisie en vue. */
    var choisie = vin ? this.elListe.querySelector('.ligne.actif') : null;
    if (choisie && choisie.scrollIntoView) choisie.scrollIntoView({ block: 'nearest' });
  };

  /* ------------------------------- Panneau -------------------------------- */
  Suivi.prototype.rendrePanneau = function () {
    var self = this, etapes = AMX.service.etapes(), cibles = AMX.service.cibles();
    var s = this.selection ? AMX.service.parVin(this.selection) : null;
    this.elAgencement.classList.toggle('avec-panneau', !!s);
    /* 2 nov. (Maxime : « quand on choisit un stock, l'écran doit être beaucoup plus gros et on tasse la liste des
       stocks ») : la fiche prend la place, la liste devient une colonne étroite (CSS .agencement.svc-fiche). */
    this.elAgencement.classList.toggle('svc-fiche', !!s);
    AMX.vider(this.elPanneau);
    if (!s) { this.elPanneau.style.display = 'none'; return; }
    this.elPanneau.style.display = '';
    var st = STATUTS[s.statut] || STATUTS.encours;
    var peutEtape = AMX.perm('changerStatut');
    var directeur = AMX.perm('modifierMontants') || AMX.session.role === 'admin' || AMX.session.role === 'proprietaire' || AMX.session.role === 'gestionnaire';
    var peutAutoriser = directeur;
    var accepte = s.autorisation.decision === 'accepte', refuse = s.autorisation.decision === 'refuse';
    var idxPorte = indexEtape('autorisation', etapes);
    var fermer = function () { self.selectionner(''); };

    // Dossier : ce qu'on sait déjà du véhicule (portail d'évaluation) — rapport
    // eBlock et dommages de la fiche d'achat, photos de l'app, évaluation,
    // Torque. C'est ce que le directeur corrobore à la livraison.
    var blocDossier = h('div.bloc', [h('h3', ['Évaluation, photos et dommages', h('a.btn.petit', { href: AMX.lien('achat', '', { vin: s.vin }), text: s.ficheExiste ? 'Fiche d\'achat' : 'Créer la fiche' })])]);
    // Fiche eBlock du véhicule (cote, dommages avec photos, pneus) — c'est ce que le directeur
    // compare à la livraison, même si la fiche d'achat n'est pas encore remplie.
    // 5 nov. : rapport CARFAX (pastilles, rien de commandé) — un accident inscrit se voit en rouge.
    if (AMX.cfxPastilles) { var cfxBloc = AMX.cfxPastilles.bloc(s.vin); if (cfxBloc) blocDossier.appendChild(h('div', { style: { marginBottom: '10px' } }, [cfxBloc])); }
    var zoneEblock = h('div.svc-eblock.cache', { style: { marginBottom: '10px' } });
    blocDossier.appendChild(zoneEblock);
    if (AMX.eblockFiche) AMX.eblockFiche(s.vin, zoneEblock).then(function (achats) {
      if (!(achats && achats.length) || !zoneEblock.isConnected) return;
      zoneEblock.classList.remove('cache');
      // « Rien de connu sur ce véhicule » n'a plus de sens : la fiche eBlock est là.
      var rienConnu = blocDossier.querySelector('.svc-dossier .alerte-bloc.info'); if (rienConnu) rienConnu.remove();
    });
    var zoneDossier = h('div.chargement', [h('span.spin'), 'Chargement du dossier…']);
    blocDossier.appendChild(zoneDossier);
    // Valeurs OpenLane (9 oct.) : ce que vaut le véhicule au gros aujourd'hui et dans 90 jours, pour décider vite.
    if (AMX.openlaneBloc) { var zoneOl = h('div.svc-openlane', { style: { marginTop: '10px' } }); blocDossier.appendChild(zoneOl); AMX.openlaneBloc(s.vin, zoneOl, { source: 'service', compagnie: String(s.compagnie || '').toUpperCase() }).catch(function () {}); }
    AMX.get({ serviceDossier: s.vin }).then(function (d) {
      if (!zoneDossier.isConnected) return;
      AMX.vider(zoneDossier); zoneDossier.className = 'svc-dossier';
      if (!d || d.ok === false) { zoneDossier.appendChild(h('div.doux.petit', 'Dossier indisponible.')); return; }
      var rien = true;
      if (d.dommages && d.dommages.length) {
        rien = false;
        if (AMX.eblockTraduireLignes) d.dommages = AMX.eblockTraduireLignes(d.dommages);   // vieilles fiches d'achat en anglais
        var nDom = AMX.nbDommages(d.dommages);
        zoneDossier.appendChild(h('div', { style: { marginBottom: '8px' } }, [h('span.badge.rouge', { text: nDom + ' dommage' + (nDom > 1 ? 's' : '') + ' répertorié' + (nDom > 1 ? 's' : '') + ' à l\'achat' }), h('ul.dommages-liste', d.dommages.map(function (x) { return h('li', { text: x }); }))]));
      } else if (d.fiche) zoneDossier.appendChild(h('div', { style: { marginBottom: '8px' } }, [h('span.badge.vert', { text: 'Aucun dommage répertorié à l\'achat' })]));
      if (d.eblock) { rien = false; zoneDossier.appendChild(h('div', { style: { marginBottom: '8px' } }, [h('a.btn.petit', { href: d.eblock, target: '_blank', rel: 'noopener', html: I.externe + '<span>Rapport d\'état eBlock</span>' })])); }
      if (d.fiche) {
        rien = false;
        zoneDossier.appendChild(h('dl.kv.serre', { style: { marginBottom: '8px' } }, [
          d.fiche.km ? h('dt', 'Km à l\'achat') : null, d.fiche.km ? h('dd', { text: AMX.fmtNombre(AMX.montant(d.fiche.km)) + ' km' }) : null,
          d.fiche.couleur ? h('dt', 'Couleur') : null, d.fiche.couleur ? h('dd', { text: AMX.eblockTraduireCouleur ? AMX.eblockTraduireCouleur(d.fiche.couleur) : d.fiche.couleur }) : null,
          d.fiche.prixAchat ? h('dt', 'Prix d\'achat') : null, d.fiche.prixAchat ? h('dd', { text: AMX.fmtArgent(d.fiche.prixAchat) }) : null,
          (d.fiche.recon && (d.fiche.recon.carrosserie || d.fiche.recon.service || d.fiche.recon.lavage)) ? h('dt', 'Recon prévu') : null,
          (d.fiche.recon && (d.fiche.recon.carrosserie || d.fiche.recon.service || d.fiche.recon.lavage)) ? h('dd', { text: ['carrosserie ' + (d.fiche.recon.carrosserie ? AMX.fmtArgent(d.fiche.recon.carrosserie) : '—'), 'service ' + (d.fiche.recon.service ? AMX.fmtArgent(d.fiche.recon.service) : '—'), 'lavage ' + (d.fiche.recon.lavage ? AMX.fmtArgent(d.fiche.recon.lavage) : '—')].join(' · ') }) : null
        ]));
      }
      if (d.evaluation) {
        rien = false;
        var ev = d.evaluation;
        zoneDossier.appendChild(h('div.svc-eval', [
          h('div.doux.petit', { text: 'Évaluation ' + (ev.par ? 'par ' + nomCourt(ev.par) + ' ' : '') + (ev.dateMaj ? 'le ' + AMX.fmtDate(ev.dateMaj) : '') }),
          h('div.actions-ligne', { style: { marginTop: '4px' } }, [
            ev.prixPaye ? h('span.puce', { text: 'payé ' + AMX.fmtArgent(ev.prixPaye) }) : null, ev.recon ? h('span.puce', { text: 'recon ' + AMX.fmtArgent(ev.recon) }) : null, ev.prixVente ? h('span.puce.ok', { text: 'détail ' + AMX.fmtArgent(ev.prixVente) }) : null,
            ev.etat ? h('span.puce', { text: 'état : ' + ev.etat }) : null, ev.pneus ? h('span.puce', { text: 'pneus : ' + ev.pneus }) : null, ev.pareBrise ? h('span.puce', { text: 'pare-brise : ' + ev.pareBrise }) : null, ev.accident ? h('span.puce.alerte', { text: 'accident : ' + ev.accident }) : null,
            h('a.btn.petit', { href: AMX.lien('outils', 'evaluation', { vin: s.vin }), text: 'Ouvrir l\'évaluation' })
          ]),
          ev.notes ? h('div.doux.petit', { style: { marginTop: '4px' }, text: ev.notes }) : null
        ]));
      }
      if (d.torque && d.torque.length) {
        rien = false;
        var t = d.torque[0];
        zoneDossier.appendChild(h('div.svc-eval', [
          h('div.doux.petit', { text: 'Torque : ' + (t.statutLibelle || t.statut || '') + (t.creeLe ? ' · ' + AMX.fmtDate(t.creeLe) : '') + (t.conseiller ? ' · ' + t.conseiller : '') + (d.torque.length > 1 ? ' (+' + (d.torque.length - 1) + ')' : '') }),
          h('div.actions-ligne', { style: { marginTop: '4px' } }, [
            t.etatGeneral || t.etat ? h('span.puce', { text: 'état : ' + (t.etatGeneral || t.etat) }) : null, t.pneus ? h('span.puce', { text: 'pneus : ' + t.pneus }) : null, t.pareBrise ? h('span.puce', { text: 'pare-brise : ' + t.pareBrise }) : null, t.carrosserie ? h('span.puce', { text: 'carrosserie : ' + t.carrosserie }) : null, t.accident ? h('span.puce.alerte', { text: 'accident : ' + t.accident }) : null,
            t.id ? h('a.btn.petit', { href: AMX.lien('outils', 'torque', { id: t.id }), text: 'Fiche Torque' }) : null
          ])
        ]));
      }
      if (d.photos && d.photos.length) {
        rien = false;
        var grille = h('div.vignettes', { style: { marginTop: '8px' } });
        d.photos.slice(0, 8).forEach(function (ph, i) { var img = h('img', { src: AMX.vignetteDrive(ph.url, 300), alt: ph.angle || '', title: ph.angle || ph.description || '', loading: 'lazy' }); img.addEventListener('click', function () { AMX.galerie(d.photos.map(function (x) { return { url: AMX.vignetteDrive(x.url, 1600), angle: x.angle || x.description }; }), i); }); grille.appendChild(img); });
        zoneDossier.appendChild(h('div.doux.petit', { style: { marginTop: '8px' }, text: d.photos.length + ' photo' + (d.photos.length > 1 ? 's' : '') + ' prise' + (d.photos.length > 1 ? 's' : '') + ' avec l\'app' + (d.photos.length > 8 ? ' (8 montrées)' : '') }));
        zoneDossier.appendChild(grille);
      } else zoneDossier.appendChild(h('div.doux.petit', { style: { marginTop: '6px' }, text: 'Aucune photo prise avec l\'app.' }));
      if (rien && !(d.photos && d.photos.length) && zoneEblock.classList.contains('cache')) zoneDossier.insertBefore(h('div.alerte-bloc.info', { style: { marginBottom: '8px' } }, [h('span', { html: I.info }), h('div', 'Rien de connu sur ce véhicule : ni fiche d\'achat, ni évaluation, ni photos. Le directeur vérifie sur place et note ce qu\'il voit.')]), zoneDossier.firstChild);
    }).catch(function (e) { if (!zoneDossier.isConnected) return; AMX.vider(zoneDossier); zoneDossier.className = 'doux petit'; zoneDossier.textContent = 'Dossier indisponible : ' + AMX.erreurTexte(e); });

    // Résumé
    var blocResume = h('div.bloc', [h('h3', 'Parcours'),
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '10px' } }, [
        h('span.badge.' + st.couleur, { text: st.libelle }),
        s.joursTotal !== null && s.joursTotal !== undefined ? h('span.puce' + (s.enRetard ? '.alerte' : (s.statut === 'pret' ? '.ok' : '')), { text: s.joursTotal + ' j' + (s.statut === 'pret' ? ' jusqu\'à la ligne' : ' depuis l\'arrivée') + ' · cible ' + cibles.total + ' j' }) : null
      ]),
      parcours(s)
    ]);

    // Décision : Détail / Wholesale — la porte (8 oct. : « une action doit être prise
    // dans le système lorsque dans le suivi on choisit wholesale ou détail »).
    var dem = AMX.demandes.parVin(s.vin, s.compagnie); /* 26 nov. : les demandes de la concession du suivi seulement */
    var demVivante = dem && (dem.etat === 'envoyee' || dem.etat === 'retournee') ? dem : null;
    var blocAuto = h('div.bloc', [h('h3', ['Décision : Détail ou Wholesale', accepte ? h('span.puce.ok', { text: 'Détail' }) : (refuse ? h('span.puce.alerte', { text: 'Wholesale' }) : h('span.puce.attention', { text: 'À décider' }))])]);
    // Le verdict de l'évaluation (boîte « Canada ou États-Unis ? »), quand il existe.
    var zoneVerdict = h('div.svc-verdict.cache', { style: { marginBottom: '8px' } });
    blocAuto.appendChild(zoneVerdict);
    if (AMX.export && AMX.export.verdicts) AMX.export.verdicts().then(function (par) {
      var u = par && par[String(s.vin).toUpperCase()]; if (!u || !u.verdict || !zoneVerdict.isConnected) return;
      zoneVerdict.classList.remove('cache');
      // (8 oct., soir) le verdict compare les PROFITS : É.-U., gros Canada, détail.
      zoneVerdict.appendChild(h('span.puce' + (u.verdict === 'us' ? '.info' : (u.verdict === 'ca' ? '.ok' : (u.verdict === 'detail' ? '.attention' : ''))), { text: 'Évaluation : ' + AMX.export.phraseVerdict(u).toLowerCase() + ' (' + AMX.export.texteVerdict(u) + ')' }));
      zoneVerdict.appendChild(h('span.doux.petit', { text: ' ' + AMX.export.texteProfits(u) }));
      zoneVerdict.appendChild(h('a.petit', { href: AMX.lien('outils', 'evaluation', { vin: s.vin }), text: ' Ouvrir l\'évaluation', style: { marginLeft: '6px' } }));
    }).catch(function () {});
    if (accepte || refuse) {
      blocAuto.appendChild(h('div.doux.petit', { style: { marginBottom: '8px' } }, [(accepte ? 'Accepté au détail' : 'Refusé au détail (wholesale)') + ' le ' + AMX.fmtDate(s.autorisation.le, true) + (s.autorisation.par ? ' par ' + nomCourt(s.autorisation.par) : ''), refuse && s.autorisation.motif ? h('div', { style: { color: 'var(--rouge)', marginTop: '4px' } }, ['Motif : ' + s.autorisation.motif]) : null]));
      if (refuse) blocAuto.appendChild(h('div.alerte-bloc.erreur', { style: { marginBottom: '8px' } }, [h('span', { html: I.alerte }), h('div', 'Pas d\'inspection, de lavage ni de photos pour le détail. Le véhicule part en wholesale : transférez-le vers le registre Canada ou É.-U. ci-dessous.')]));
      if (peutAutoriser) blocAuto.appendChild(h('div.actions-ligne', [h('button.btn.fantome.petit', { text: 'Remettre en attente', onclick: function () { AMX.confirmer('Remettre la décision en attente', 'La décision « ' + (accepte ? 'détail' : 'wholesale') + ' » sera effacée pour ' + s.vin + '.').then(function (ok) { if (ok) self.ecrire({ action: 'serviceAutoriser', vin: s.vin, decision: 'annuler' }); }); } })]));
    } else {
      blocAuto.appendChild(h('div.alerte-bloc.attention', { style: { marginBottom: '10px' } }, [h('span', { html: I.alerte }), h('div', 'Détail : la demande de travaux part au service (lavage, inspection…) et le BT reste verrouillé jusqu\'à son approbation. Wholesale : le véhicule est transféré tout de suite au registre Canada ou É.-U.')]));
      if (peutAutoriser) blocAuto.appendChild(h('div.actions-ligne.svc-decision', [
        h('button.btn.primaire', { html: I.ok + '<span>Détail → demander les travaux</span>', title: 'Accepte au détail et envoie la demande de travaux au service', onclick: function () { self.modaleDemande(s, null); } }),
        h('button.btn', { text: 'Détail sans demande', title: 'Accepter au détail sans envoyer de demande au service (BT à ouvrir à la main)', onclick: function () { self.ecrire({ action: 'serviceAutoriser', vin: s.vin, decision: 'accepte' }); } }),
        h('button.btn.danger', { text: 'Wholesale (Canada / É.-U.)', onclick: function () { self.modaleRefus(s); } })
      ]));
      else blocAuto.appendChild(h('div.doux.petit', 'Seuls les gestionnaires et administrateurs peuvent décider (droit « Modifier les coûts »).'));
    }

    // Demande de travaux au service (8 oct.) ; retouche d'un véhicule prêt à vendre (28 oct., suggestion S302356B768).
    var blocDemande = null;
    var detailDemande = function (bloc, d) {
      var travauxTexte = (d.travauxLibelles || []).concat(d.autre ? ['Autre : ' + d.autre] : []).join(', ');
      bloc.appendChild(h('dl.kv.serre', { style: { marginBottom: '8px' } }, [
        h('dt', 'Travaux'), h('dd', { text: travauxTexte || '—' }),
        d.notes ? h('dt', 'Notes') : null, d.notes ? h('dd', { text: d.notes }) : null,
        d.budget !== null && d.budget !== undefined && d.budget !== '' ? h('dt', 'Budget') : null, d.budget !== null && d.budget !== undefined && d.budget !== '' ? h('dd', { text: AMX.fmtArgent(d.budget) }) : null,
        h('dt', 'Demandée'), h('dd', { text: AMX.fmtDate(d.demandeLe, true) + (d.demandePar ? ' par ' + nomCourt(d.demandePar) : '') + ((d.destinatairesNoms && d.destinatairesNoms.length) ? ' · envoyée à ' + d.destinatairesNoms.join(', ') : (d.nDestinataires ? ' · ' + d.nDestinataires + ' destinataire' + (d.nDestinataires > 1 ? 's' : '') : '')) + (d.urgence === 'client' ? ' · CLIENT EN ATTENTE' : '') }),
        d.etat === 'approuvee' ? h('dt', 'BT') : null, d.etat === 'approuvee' ? h('dd', [h('span.puce.ok.mono', { text: 'BT ' + d.btNo }), h('span.doux.petit', { text: ' approuvé le ' + AMX.fmtDate(d.approuveLe, true) + (d.approuvePar ? ' par ' + nomCourt(d.approuvePar) : '') })]) : null,
        d.etat === 'retournee' ? h('dt', 'Question') : null, d.etat === 'retournee' ? h('dd', { style: { color: 'var(--rouge)' }, text: (d.commentaire || '') + (d.approuvePar ? ' — ' + nomCourt(d.approuvePar) : '') }) : null,
        d.etat === 'envoyee' ? h('dt', 'Attente') : null, d.etat === 'envoyee' ? h('dd', { text: 'depuis ' + AMX.demandes.heures(d.heuresAttente) + (d.rappels ? ' · ' + d.rappels + ' rappel' + (d.rappels > 1 ? 's' : '') + ' envoyé' + (d.rappels > 1 ? 's' : '') : '') + ' — le service a reçu un courriel avec un lien pour approuver' }) : null
      ]));
      var vivante = d.etat === 'envoyee' || d.etat === 'retournee';
      var actionsDem = h('div.actions-ligne');
      if (vivante && peutEtape) {
        actionsDem.appendChild(h('button.btn.petit' + (d.etat === 'retournee' ? '.primaire' : ''), { text: d.etat === 'retournee' ? 'Corriger et renvoyer' : 'Modifier et renvoyer', onclick: function () { self.modaleDemande(s, d, { retouche: d.type === 'retouche' }); } }));
        // Le service connecté peut approuver ici (même geste que la page du courriel).
        actionsDem.appendChild(h('button.btn.petit', { text: 'Approuver avec un no de BT', title: d.type === 'retouche' ? 'Pour le service : approuve la retouche' : 'Pour le service : approuve la demande et remplit l\'étape « BT ouvert »', onclick: function () { self.modaleApprouver(s, d); } }));
        actionsDem.appendChild(h('button.btn.fantome.petit', { text: 'Annuler la demande', onclick: function () { AMX.confirmer('Annuler la demande de travaux', 'La demande pour ' + s.vin + ' sera annulée ; le service n\'y donnera pas suite.', { ok: 'Annuler la demande', danger: true }).then(function (ok) { if (ok) self.actionDemande({ action: 'demandeAction', id: d.id, geste: 'annuler' }); }); } }));
      }
      if (actionsDem.childNodes.length) bloc.appendChild(actionsDem);
    };
    if (s.statut === 'encours' && (accepte || dem)) {
      var e0 = dem ? (DEM_ETATS[dem.etat] || DEM_ETATS.envoyee) : null;
      blocDemande = h('div.bloc.svc-demande', [h('h3', ['Demande de travaux au service', dem && dem.etat !== 'annulee' ? h('span.puce' + (e0.puce ? '.' + e0.puce : ''), { text: e0.libelle }) : h('span.puce', { text: 'Aucune' })])]);
      if (dem && dem.etat !== 'annulee') detailDemande(blocDemande, dem);
      else {
        blocDemande.appendChild(h('div.doux.petit', { style: { marginBottom: '8px' }, text: s.btNo ? 'BT ' + s.btNo + ' ouvert à la main — aucune demande n\'est passée par le service.' : 'Aucune demande envoyée au service : le BT est à ouvrir à la main, ou envoyez la demande (lavage, inspection, mécanique…).' }));
        if (peutEtape && !s.btNo) blocDemande.appendChild(h('div.actions-ligne', [h('button.btn.primaire.petit', { html: I.ok + '<span>Demander les travaux au service</span>', onclick: function () { self.modaleDemande(s, null); } })]));
      }
    } else if (s.statut === 'pret') {
      // Véhicule prêt à vendre : une retouche (lavage après des essais routiers, retouche…) — la mise en marché n'est pas rouverte.
      /* 26 nov. (S0ADCCFA59C, François) : une demande ordinaire encore « envoyée » ou « retournée » sur un véhicule prêt à vendre paraît
      aussi ici, avec ses boutons (approuver, annuler) — avant, seule une retouche s'affichait et la demande restait invisible. */
      var dr = dem && dem.etat !== 'annulee' && (dem.type === 'retouche' || dem.etat === 'envoyee' || dem.etat === 'retournee') ? dem : null;
      var e1 = dr ? (DEM_ETATS[dr.etat] || DEM_ETATS.envoyee) : null;
      blocDemande = h('div.bloc.svc-demande.svc-retouche', [h('h3', ['Retouche au service', dr ? h('span.puce' + (e1.puce ? '.' + e1.puce : ''), { text: e1.libelle }) : null])]);
      if (dr) detailDemande(blocDemande, dr);
      if (!dr || dr.etat === 'approuvee') {
        blocDemande.appendChild(h('div.doux.petit', { style: { marginBottom: '8px' }, text: 'Le véhicule est prêt à vendre. Pour un lavage ou une retouche, envoyez un bon de travail court au service : le suivi de mise en marché reste fermé.' }));
        if (peutEtape) blocDemande.appendChild(h('div.actions-ligne', [h('button.btn.petit' + (dr ? '' : '.primaire'), { html: I.ok + '<span>Nouvelle demande au service</span>', onclick: function () { self.modaleDemande(s, null, { retouche: true }); } })]));
      }
    }

    // Étapes
    var blocEtapes = h('div.bloc', [h('h3', 'Étapes')]);
    var liste = h('div.svc-etapes');
    etapes.forEach(function (e, i) {
      if (e.porte) return;
      var x = s.etapes[e.id] || { etat: 'afaire' };
      var verrou = i > idxPorte && !accepte;
      var et = ETATS[x.etat] || ETATS.afaire;
      var cible = cibles.etapes[e.id] || 0;
      var jours = x.etat === 'encours' ? AMX.joursDepuis(x.debut) : (x.etat === 'fait' && x.debut && x.fin ? Math.max(0, Math.round((new Date(x.fin) - new Date(x.debut)) / 86400000)) : null);
      var courante = s.statut === 'encours' && s.etapeCourante === e.id;
      var ligne = h('div.svc-etape' + (courante ? '.courante' : '') + (verrou ? '.verrou' : '') + (x.etat === 'fait' ? '.fait' : '') + (x.etat === 'saute' ? '.saute' : ''), [
        h('div.svc-etape-tete', [
          h('span.svc-point.' + (verrou ? 'verrou' : x.etat)),
          h('div', { style: { minWidth: 0, flex: 1 } }, [
            h('div.svc-etape-nom', [(e.id === 'arrivee' && echangeSuivi(s)) ? 'Reprise en échange' : e.libelle, cible ? h('span.doux.petit', { text: ' · cible ' + cible + ' j' }) : null]),
            h('div.doux.petit', { text: verrou ? 'Verrouillé — autorisation détail requise' : (x.etat === 'fait' ? 'Fait le ' + AMX.fmtDate(x.fin, true) + (x.par ? ' · ' + nomCourt(x.par) : '') + (jours !== null && jours > 0 ? ' · ' + jours + ' j' : '') : (x.etat === 'encours' ? 'Commencé le ' + AMX.fmtDate(x.debut, true) + (x.par ? ' · ' + nomCourt(x.par) : '') + (jours !== null ? ' · ' + jours + ' j' + (cible && jours > cible ? ' (en retard)' : '') : '') : (x.etat === 'saute' ? (x.auto === 'echange' ? 'Sauté d\'office : véhicule repris en échange' : 'Sauté' + (x.par ? ' · ' + nomCourt(x.par) : '')) : 'À faire'))) })
          ]),
          h('span.badge.' + (verrou ? 'gris' : (cible && jours !== null && jours > cible && x.etat === 'encours' ? 'rouge' : et.couleur)), { text: verrou ? 'Verrouillé' : et.libelle })
        ])
      ]);
      var res = x.resultat && RESULTATS[x.resultat];
      if (x.no || x.note || res) ligne.appendChild(h('div.svc-etape-detail', [res ? h('span.badge.' + res.couleur, { text: res.libelle }) : null, x.no ? h('span.puce.info.mono', { text: (e.id === 'bt' ? 'BT ' : '') + x.no }) : null, x.note ? h('span.doux.petit', { text: x.note }) : null]));
      // Étape « BT ouvert » : l'état de la demande au service (orange / vert / rouge), sans refaire la demande.
      if (e.id === 'bt' && dem && dem.etat !== 'annulee') { var eb = DEM_ETATS[dem.etat] || DEM_ETATS.envoyee; ligne.appendChild(h('div.svc-etape-detail.svc-etape-demande', [h('span.puce' + (eb.puce ? '.' + eb.puce : ''), { text: dem.etat === 'approuvee' ? 'BT ' + dem.btNo + ' approuvé par le service' : (dem.etat === 'retournee' ? 'Retournée : ' + (dem.commentaire || '') : 'Demande envoyée au service — en attente du no de BT (' + AMX.demandes.heures(dem.heuresAttente) + ')') })])); }
      if (e.directeur && !directeur) {
        if (x.etat !== 'fait') ligne.appendChild(h('div.doux.petit', { style: { marginTop: '6px' } }, 'Réservée aux directeurs (gestionnaires et administrateurs).'));
      } else if (peutEtape && !verrou && s.statut !== 'refuse') {
        var actions = h('div.actions-ligne.svc-actions');
        var envoyer = function (etat, extra) { return self.ecrire(Object.assign({ action: 'serviceEtape', vin: s.vin, etape: e.id, etat: etat }, extra || {})); };
        if (e.id === 'verification') {
          // Le directeur corrobore les dommages de l'évaluation (bloc du dessus) sur le véhicule livré.
          if (x.etat !== 'fait') {
            actions.appendChild(h('button.btn.primaire.petit', { html: I.ok + '<span>Conforme à l\'évaluation</span>', onclick: function () { envoyer('fait', { resultat: 'conforme' }); } }));
            actions.appendChild(h('button.btn.danger.petit', { text: 'Écarts constatés…', onclick: function () { self.modaleEcarts(s, e, x); } }));
          } else {
            actions.appendChild(h('button.btn.fantome.petit', { text: 'Modifier', onclick: function () { self.modaleEcarts(s, e, x); } }));
            actions.appendChild(h('button.btn.fantome.petit', { text: 'Refaire', onclick: function () { envoyer('afaire'); } }));
          }
          ligne.appendChild(actions);
          liste.appendChild(ligne);
          return;
        }
        if (x.etat === 'afaire' || x.etat === 'saute') {
          if (e.id === 'bt') actions.appendChild(h('button.btn.primaire.petit', { text: 'Ouvrir le BT', onclick: function () { self.modaleBt(s, e, 'fait'); } }));
          else if (e.id === 'pret') actions.appendChild(h('button.btn.primaire.petit', { html: I.ok + '<span>Marquer prêt à vendre</span>', onclick: function () { envoyer('fait'); } }));
          else if (e.id === 'arrivee') actions.appendChild(h('button.btn.petit', { text: 'Marquer arrivé', onclick: function () { envoyer('fait'); } }));
          else { actions.appendChild(h('button.btn.primaire.petit', { text: 'Commencer', onclick: function () { envoyer('encours'); } })); actions.appendChild(h('button.btn.petit', { text: 'Terminer', onclick: function () { envoyer('fait'); } })); }
          if (e.sautable && x.etat !== 'saute') actions.appendChild(h('button.btn.fantome.petit', { text: 'Sauter', title: 'Rien à faire pour cette étape', onclick: function () { envoyer('saute'); } }));
          if (x.etat === 'saute') actions.appendChild(h('button.btn.fantome.petit', { text: 'Rouvrir', onclick: function () { envoyer('afaire'); } }));
        } else if (x.etat === 'encours') {
          actions.appendChild(h('button.btn.primaire.petit', { html: I.ok + '<span>Terminer</span>', onclick: function () { envoyer('fait'); } }));
          if (e.sautable) actions.appendChild(h('button.btn.fantome.petit', { text: 'Sauter', onclick: function () { envoyer('saute'); } }));
          actions.appendChild(h('button.btn.fantome.petit', { text: 'Annuler', onclick: function () { envoyer('afaire'); } }));
        } else if (x.etat === 'fait') {
          if (e.id === 'arrivee') actions.appendChild(h('button.btn.fantome.petit', { text: 'Corriger la date', onclick: function () { self.modaleDate(s, e); } }));
          else if (e.id === 'bt') actions.appendChild(h('button.btn.fantome.petit', { text: 'Modifier le no', onclick: function () { self.modaleBt(s, e, 'fait'); } }));
          else actions.appendChild(h('button.btn.fantome.petit', { text: 'Rouvrir', onclick: function () { envoyer('encours'); } }));
        }
        if (e.id !== 'arrivee') actions.appendChild(h('button.btn.fantome.petit', { title: 'Note sur cette étape', text: x.note ? 'Modifier la note' : 'Note', onclick: function () { self.modaleNoteEtape(s, e, x); } }));
        ligne.appendChild(actions);
      }
      liste.appendChild(ligne);
    });
    blocEtapes.appendChild(liste);
    // Véhicule déjà sur la ligne (en stock avant le suivi, ou reconditionné
    // sans l'app) : un clic de directeur, tout est sauté avec une note.
    if (directeur && s.statut === 'encours') {
      var dejaStock = String(s.statutVehicule || '') === 'stock';
      blocEtapes.appendChild(h('div.svc-deja', { style: { marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--ligne)' } }, [
        h('div.doux.petit', { style: { marginBottom: '6px' }, text: dejaStock ? 'Ce véhicule est déjà « En stock » au registre : s\'il est déjà reconditionné, passez-le prêt d\'un coup.' : 'Déjà reconditionné sans passer par ici ?' }),
        h('button.btn' + (dejaStock ? '' : '.fantome') + '.petit', { html: I.ok + '<span>Déjà prêt à vendre</span>', title: 'Marque les étapes restantes « sautées » (avec une note), accepte au détail et passe « Prêt à vendre »', onclick: function () {
          AMX.confirmer('Déjà prêt à vendre', 'Les étapes non faites seront marquées « sautées » avec la note « déjà sur la ligne à la mise en place du suivi », l\'autorisation détail sera acceptée et ' + s.vin + ' passera « Prêt à vendre »' + (dejaStock ? '.' : ' (et « En stock » au registre).'), { ok: 'Marquer prêt' }).then(function (oui) {
            if (oui) self.ecrire({ action: 'serviceDejaPret', vin: s.vin });
          });
        } })
      ]));
    }

    // Notes
    var blocNotes = h('div.bloc', [h('h3', 'Notes')]);
    if (s.notes && s.notes.length) {
      blocNotes.appendChild(h('ul.chrono', s.notes.slice().reverse().slice(0, 20).map(function (n) { return h('li', [h('div', { text: n.texte }), h('div.quand', { text: AMX.fmtDate(n.quand, true) + (n.par ? ' · ' + nomCourt(n.par) : '') })]); })));
    } else blocNotes.appendChild(h('div.doux.petit', { style: { marginBottom: '8px' }, text: 'Aucune note.' }));
    if (peutEtape) {
      var champNote = h('input.saisie', { type: 'text', placeholder: 'Ajouter une note (pièce en attente, fournisseur, détail…)', maxlength: 1000 });
      var envoyerNote = function () { var t = champNote.value.trim(); if (!t) return; champNote.disabled = true; self.ecrire({ action: 'serviceNote', vin: s.vin, texte: t }, 'Note ajoutée').catch(function () { champNote.disabled = false; }); };
      champNote.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); envoyerNote(); } });
      blocNotes.appendChild(h('div', { style: { display: 'flex', gap: '6px' } }, [champNote, h('button.btn.petit', { text: 'Ajouter', onclick: envoyerNote })]));
    }

    // Véhicule + liens
    var lienCfx = AMX.carfax.lien(s.vin);
    var blocVehicule = h('div.bloc', [h('h3', 'Véhicule'),
      h('dl.kv.serre', [
        h('dt', '# stock'), h('dd', { text: s.stock || '—' }),
        h('dt', 'Compagnie'), h('dd', { text: (AMX.COMPAGNIES_TOUTES[s.compagnie] || s.compagnie || '—') }),
        h('dt', 'Registre'), h('dd', [s.dansRegistre ? AMX.badgeStatut(s.statutVehicule, 'DETAIL') : h('span.puce.attention', { text: 'absent du registre Detail' })]),
        h('dt', 'Acheté le'), h('dd', { text: s.dateAjout ? AMX.fmtDate(s.dateAjout) + ' (' + AMX.joursDepuis(s.dateAjout) + ' j)' : '—' }),
        h('dt', 'Arrivée'), h('dd', { text: s.arrivee ? AMX.fmtDate(s.arrivee) : '—' }),
        (!AMX.voitCouts || AMX.voitCouts()) ? h('dt', 'Coût') : null, (!AMX.voitCouts || AMX.voitCouts()) ? h('dd', { text: s.cout ? AMX.fmtArgent(s.cout) : '—' }) : null,
        s.rappel === 'oui' ? h('dt', 'Rappel') : null, s.rappel === 'oui' ? h('dd', [h('span.badge.rouge', { text: 'Rappel ouvert' })]) : null
      ]),
      h('div.actions-ligne', { style: { marginTop: '10px' } }, [
        s.dansRegistre ? h('a.btn.petit', { href: AMX.lien('inventaire', 'detail', { vin: s.vin }), html: I.inventaire + '<span>Registre Detail</span>' }) : null,
        h('a.btn.petit', { href: AMX.lien('achat', '', { vin: s.vin }), html: I.achat + '<span>' + (s.ficheExiste ? 'Fiche d\'achat' : 'Créer la fiche d\'achat') + '</span>' }),
        h('button.btn.petit', { html: I.photo + '<span>Photos' + (s.hasPhotos ? '' : ' (aucune)') + '</span>', onclick: function (ev) {
          ev.target.classList.add('occupe');
          AMX.photosDe(s.vin).then(function (p) { ev.target.classList.remove('occupe'); if (!p.length) { AMX.toast('Aucune photo pour ce véhicule — prenez-les avec l\'app.', 'attention'); return; } AMX.galerie(p.map(function (x) { return { url: AMX.vignetteDrive(x.url, 1600), angle: x.angle }; }), 0); });
        } }),
        lienCfx ? h('a.btn.petit', { href: lienCfx, target: '_blank', rel: 'noopener', html: I.externe + '<span>CARFAX</span>' }) : null
      ])
    ]);

    // Refusé : transfert wholesale
    var blocWholesale = null;
    if (refuse && s.dansRegistre && peutEtape) {
      blocWholesale = h('div.bloc', [h('h3', 'Wholesale'), h('div.actions-ligne', [['CAN', 'Transférer → Canada'], ['US', 'Transférer → É.-U.']].map(function (t) {
        return h('button.btn', { text: t[1], onclick: function () {
          AMX.confirmer('Transférer le véhicule', s.vin + ' sera retiré du registre Detail et ajouté au registre ' + AMX.inventaire.nomFeuille(t[0]) + ' avec le statut « Acheté ».').then(function (ok) {
            if (!ok) return;
            AMX.post({ action: 'transfer', id: s.id, toSheet: t[0], sheet: 'DETAIL' }).then(function (d) {
              AMX.verifier(d, 'Transfert refusé');
              AMX.toast('Transféré vers ' + AMX.inventaire.nomFeuille(t[0]), 'ok');
              AMX.inventaire.lire('DETAIL', true).catch(function () {}); AMX.inventaire.lire(t[0], true).catch(function () {});
              AMX.service.charger(true).then(function () { self.selectionner(''); });
            }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
          });
        } });
      }))]);
    }

    this.elPanneau.appendChild(h('div.carte.svc-fiche-carte', [
      h('div.panneau-entete', [
        h('div', { style: { minWidth: 0 } }, [
          h('h2', { text: s.modele || '(modèle à préciser)' }),
          h('div.sous', [h('span.mono', { text: s.vin }), h('button.btn.fantome.petit.icone', { title: 'Copier le VIN', html: I.copier, onclick: function () { AMX.copier(s.vin, 'VIN copié'); } }), s.stock ? h('span.puce.mono', { text: s.stock }) : null, h('span.puce', { text: s.compagnie || '—' }), s.btNo ? h('span.puce.info', { text: 'BT ' + s.btNo }) : null])
        ]),
        h('button.fermer', { title: 'Fermer', html: I.fermer, onclick: fermer })
      ]),
      blocResume, blocDossier, blocAuto, blocDemande, blocEtapes, blocNotes, blocVehicule, blocWholesale
    ]));
  };

  /* ---------------------- Demande de travaux : modales ---------------------- */
  // Une écriture de demande : le serveur renvoie la demande (et le suivi à jour).
  Suivi.prototype.actionDemande = function (payload, message) {
    var self = this, etat = document.getElementById('svc-etat');
    this.ecritures++;
    if (etat) etat.textContent = 'Envoi…';
    return AMX.post(payload).then(function (d) {
      self.ecritures--;
      if (!d || d.refuse || d.ok === false) {
        var motif = (d && (d.erreur || d.message)) || 'action refusée';
        AMX.toast('Non enregistré — ' + motif, d && d.bloque ? 'attention' : 'erreur', 7000);
        if (etat) etat.textContent = motif;
        throw new Error(motif);
      }
      if (d.demande) AMX.demandes.poser(d.demande);
      if (d.suivi) AMX.service.remplacer(d.suivi);
      AMX.toast(d.message || message || 'Enregistré', d.avertissement ? 'attention' : 'ok', d.avertissement ? 8000 : 4000);
      if (etat) etat.textContent = 'Enregistré à ' + new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
      AMX.inventaire.lire('DETAIL', true).catch(function () {});
      return d;
    }, function (e) {
      self.ecritures--;
      if (!(e && /Non enregistré|refusée|action refusée/.test(e.message))) AMX.toast('Réponse du serveur incertaine — relecture… (' + AMX.erreurTexte(e) + ')', 'attention', 6000);
      AMX.demandes.charger(true).catch(function () {}); AMX.service.charger(true).catch(function () {});
      throw e;
    });
  };
  // Le formulaire : cases (lavage, inspection…), autre, notes, budget, urgence. `existante` = corriger et renvoyer.
  Suivi.prototype.modaleDemande = function (s, existante, opts) {
    var self = this;
    return modaleDemandeTravaux(s, existante, opts || {}, function (payload) { return self.actionDemande(payload); });
  };
  // La fenêtre « Demande de travaux » : depuis le suivi service, ou depuis le panneau Occasion (retouche d'un véhicule prêt).
  function modaleDemandeTravaux(s, existante, opts, envoyer) {
    var retouche = !!opts.retouche;
    var travaux = AMX.demandes.travaux();
    var coches = {};
    /* 15 déc. (S0CD485CC4E, Louis Prassinos : « plus facile de cocher que de décocher ») : une nouvelle demande part avec RIEN de
       coché — ni travaux ni personnes du service. On coche ce qu'on veut ; l'envoi exige au moins un travail et une personne. */
    (existante ? existante.travaux : []).forEach(function (t) { coches[t] = true; });
    var cases = h('div.svc-travaux');
    var champAutre = h('input.saisie', { type: 'text', placeholder: 'Précisez (ex. : essuie-glaces, tapis)', maxlength: 300, value: existante ? existante.autre || '' : '' });
    var inputs = {};
    travaux.forEach(function (t) {
      var cb = h('input', { type: 'checkbox', checked: !!coches[t.id] });
      inputs[t.id] = cb;
      cb.addEventListener('change', function () { if (t.id === 'autre') { champAutre.style.display = cb.checked ? '' : 'none'; if (cb.checked) champAutre.focus(); } });
      cases.appendChild(h('label.case', [cb, h('span', { text: t.libelle })]));
    });
    champAutre.style.display = coches.autre ? '' : 'none';
    var notes = h('textarea.saisie', { rows: 3, placeholder: 'Ce que le service doit savoir (client, délai, pièces…)', maxlength: 1000 });
    notes.value = existante ? existante.notes || '' : '';
    var budget = h('input.saisie', { type: 'number', inputmode: 'numeric', placeholder: 'ex. 2000', min: '0', step: '50', value: existante && existante.budget !== null && existante.budget !== undefined ? existante.budget : '' });
    var urgence = h('select.saisie', [h('option', { value: 'normal', text: 'Normal' }), h('option', { value: 'client', text: 'Client en attente (urgent)' })]);
    urgence.value = existante && existante.urgence === 'client' ? 'client' : 'normal';
    /* 21 nov. : à qui part le courriel, dit AVANT l'envoi — et en ambre quand la concession n'a aucun compte « Service » */
    var vq = AMX.demandes.versQui(s.compagnie), elVersQui = null;
    var phraseNoms = function (l) { return l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1]; };
    var nomCie = (AMX.COMPAGNIES_TOUTES || {})[String(s.compagnie || '').toUpperCase()] || 'cette concession';
    if (vq && vq.noms && vq.noms.length) {
      elVersQui = vq.repli
        ? h('div.alerte-bloc.attention.svc-versqui', { style: { marginBottom: '10px' } }, [h('span', { html: I.alerte }), h('div', [h('b', { text: 'Aucun compte « Service » chez ' + nomCie + '.' }),
            h('span', { text: ' La demande part aux directeurs : ' + phraseNoms(vq.noms) + '. Pour l\'envoyer à la bonne personne : Outils › Comptes et droits › Demandes de travaux au service.' })])])
        : h('div.alerte-bloc.info.svc-versqui', { style: { marginBottom: '10px' } }, [h('span', { html: I.courriel || I.ok }), h('div', [h('b', 'Le courriel part à : '), h('span', { text: phraseNoms(vq.noms) + '.' })])]);
    } else if (vq) {
      elVersQui = h('div.alerte-bloc.erreur.svc-versqui', { style: { marginBottom: '10px' } }, [h('span', { html: I.alerte }), h('div', { text: 'Personne ne recevra cette demande : ' + nomCie + ' n\'a ni compte « Service » ni directeur. Réglez-le dans Outils › Comptes et droits › Demandes de travaux au service.' })]);
    }
    /* 3 déc. (S7623F2ECD9, Louis Prassinos : « juste avoir à cocher à qui on veut envoyer ; en vacances on choisit le remplaçant ») :
       à l'envoi d'une nouvelle demande, les personnes du service se cochent ; cochées d'office : celles qui la recevaient avant. */
    var casesDest = {};
    if (!existante && vq && Array.isArray(vq.candidats) && vq.candidats.length > 1) {
      elVersQui = h('div.champ.svc-versqui', { style: { marginBottom: '10px' } }, [h('label', 'Envoyer à'),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px 14px' } }, vq.candidats.map(function (x) {
          var cb = h('input', { type: 'checkbox' });   /* 15 déc. (S0CD485CC4E) : personne coché d'office */
          casesDest[x.courriel] = cb;
          return h('label.case', [cb, h('span', { text: x.nom || x.courriel })]);
        }))]);
    }
    /* 14 déc. (S9FECFBC25A, Frederic Beauvais : « ne pas lancer l'auto en préparation pour rien ») : la destination prévue à
       l'évaluation est rappelée ; un véhicule prévu en Wholesale est signalé en rouge (rien n'est bloqué). */
    var elDestPrevue = h('div');
    if (AMX.evalDestinations && s.vin) AMX.evalDestinations.charger().then(function () {
      var x = AMX.evalDestinations.de(s.vin); if (!x) return;
      var ws = x.cle === 'wholesale';
      elDestPrevue.appendChild(h('div.alerte-bloc' + (ws ? '.erreur' : ''), { style: { marginBottom: '10px' } }, [h('span', { html: I.alerte }),
        h('div', { text: (ws ? 'Prévu en WHOLESALE à l\'évaluation' : AMX.evalDestinations.libelle(x.cle) + ' (évaluation)') + (x.par ? ' — ' + x.par : '') + (ws ? '. Vérifiez avant de lancer lavage, huile ou photos.' : '.') })]));
    }).catch(function () {});
    var corps = h('div', [
      h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: (s.modele || '') + ' · ' + s.vin + (s.stock ? ' · # ' + s.stock : '') + (retouche
        ? ' — véhicule déjà prêt à vendre : le service reçoit un courriel et inscrit le numéro du bon de travail. Le suivi de mise en marché n\'est pas rouvert.'
        : ' — le service reçoit un courriel avec un lien : il inscrit le numéro du bon de travail, l\'étape « BT ouvert » se remplit et l\'icône passe au vert.' + (existante ? '' : ((s.autorisation && s.autorisation.decision === 'accepte') ? '' : ' Le véhicule est accepté au détail du même coup.'))) }),
      existante && existante.etat === 'retournee' ? h('div.alerte-bloc.erreur', { style: { marginBottom: '10px' } }, [h('span', { html: I.alerte }), h('div', { text: 'Question du service : ' + (existante.commentaire || '') })]) : null,
      elDestPrevue,   /* 14 déc. (S9FECFBC25A) */
      elVersQui,
      h('div.champ', [h('label', 'Travaux demandés'), cases, champAutre]),
      h('div.grille.c2', { style: { marginTop: '10px' } }, [h('div.champ', [h('label', 'Budget autorisé ($)'), budget]), h('div.champ', [h('label', 'Urgence'), urgence])]),
      h('div.champ', { style: { marginTop: '10px' } }, [h('label', 'Notes pour le service'), notes])
    ]);
    AMX.modale({ titre: existante ? 'Corriger la demande de travaux' : (retouche ? 'Retouche au service' : 'Demande de travaux au service'), corps: corps,
      boutons: [{ texte: 'Annuler' }, { texte: existante ? 'Renvoyer au service' : 'Envoyer au service', classe: 'primaire', action: function () {
        var choisis = Object.keys(inputs).filter(function (k) { return inputs[k].checked; });
        var autre = champAutre.value.trim();
        if (inputs.autre.checked && !autre) { champAutre.style.borderColor = 'var(--rouge)'; champAutre.focus(); return false; }
        if (!autre) choisis = choisis.filter(function (k) { return k !== 'autre'; });
        if (!choisis.length) { AMX.toast('Cochez au moins un travail.', 'attention'); return false; }
        var payload = existante ? { action: 'demandeAction', id: existante.id, geste: 'renvoyer' } : { action: 'demandeCreer', vin: s.vin };
        if (!existante && retouche) payload.type = 'retouche';
        Object.assign(payload, { travaux: choisis, autre: autre, notes: notes.value.trim(), budget: budget.value.trim(), urgence: urgence.value });
        var dest = Object.keys(casesDest).filter(function (c) { return casesDest[c].checked; });
        if (Object.keys(casesDest).length) { if (!dest.length) { AMX.toast('Cochez au moins une personne du service.', 'attention'); return false; } payload.choisis = dest; }
        return envoyer(payload).then(function () { return true; }, function () { return false; });
      } }] });
  }
  // Panneau Occasion (registre Detail) : retouche d'un véhicule déjà prêt à vendre.
  /* 26 nov. (SD7763DE93C, Louis Prassinos, Hyundai : « un bouton clair dans la fiche d'achat pour envoyer la demande de travaux au
  service ») : la même fenêtre que le suivi service, depuis la fiche d'achat (destination Detail) ; une demande déjà vivante
  (envoyée, retournée) est corrigée et renvoyée plutôt que doublée. */
  AMX.demandes.demander = function (v) {
  var vin = String((v && v.vin) || '').toUpperCase();
  var s = { vin: vin, modele: (v && v.modele) || '', stock: (v && v.stock) || '', compagnie: (v && v.compagnie) || '', autorisation: {} };
  var existante = null;
  try { var d0 = AMX.demandes.parVin(vin); if (d0 && (d0.etat === 'envoyee' || d0.etat === 'retournee')) existante = d0; } catch (e0) {}
  return modaleDemandeTravaux(s, existante, {}, function (payload) {
  return AMX.post(payload).then(function (d) {
  if (!d || d.refuse || d.ok === false) { var m = (d && (d.erreur || d.message)) || 'action refusée'; AMX.toast('Non envoyé — ' + m, d && d.bloque ? 'attention' : 'erreur', 7000); throw new Error(m); }
  if (d.demande) AMX.demandes.poser(d.demande);
  if (d.suivi && AMX.service && AMX.service.remplacer) AMX.service.remplacer(d.suivi);
  AMX.toast(d.message || 'Demande envoyée au service', d.avertissement ? 'attention' : 'ok', d.avertissement ? 8000 : 4000);
  AMX.inventaire.lire('DETAIL', true).catch(function () {});
  return d;
  });
  });
  };
  AMX.demandes.retouche = function (v) {
    var s = { vin: String(v.vin || '').toUpperCase(), modele: v.modele || '', stock: v.stock || '', compagnie: v.compagnie || '', autorisation: {} };
    return modaleDemandeTravaux(s, null, { retouche: true }, function (payload) {
      return AMX.post(payload).then(function (d) {
        if (!d || d.refuse || d.ok === false) { var m = (d && (d.erreur || d.message)) || 'action refusée'; AMX.toast('Non envoyé — ' + m, 'erreur', 7000); throw new Error(m); }
        if (d.demande) AMX.demandes.poser(d.demande);
        AMX.toast(d.message || 'Retouche envoyée au service', d.avertissement ? 'attention' : 'ok', d.avertissement ? 8000 : 4000);
        return d;
      });
    });
  };
  // Pour le service connecté : approuver (no de BT) ou retourner avec une question.
  Suivi.prototype.modaleApprouver = function (s, dem) {
    var self = this;
    var no = h('input.saisie.mono', { type: 'text', placeholder: 'No du bon de travail', maxlength: 40 });
    var question = h('textarea.saisie', { rows: 2, placeholder: 'Question ou raison du retour (si vous retournez la demande)', maxlength: 500 });
    AMX.modale({ titre: 'Approuver la demande — ' + s.vin, corps: h('div', [
        h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: 'Travaux : ' + ((dem.travauxLibelles || []).concat(dem.autre ? ['Autre : ' + dem.autre] : []).join(', ') || '—') + (dem.notes ? ' — ' + dem.notes : '') }),
        h('div.champ', [h('label', 'No du BT'), no]),
        h('div.champ', { style: { marginTop: '10px' } }, [h('label', 'Ou retourner avec une question'), question])
      ]),
      boutons: [{ texte: 'Annuler' },
        { texte: 'Retourner aux ventes', classe: 'danger', action: function () { if (!question.value.trim()) { question.style.borderColor = 'var(--rouge)'; question.focus(); return false; } return self.actionDemande({ action: 'demandeAction', id: dem.id, geste: 'retourner', commentaire: question.value.trim() }).then(function () { return true; }, function () { return false; }); } },
        { texte: 'Approuver', classe: 'primaire', action: function () { if (no.value.trim().length < 2) { no.style.borderColor = 'var(--rouge)'; no.focus(); return false; } return self.actionDemande({ action: 'demandeAction', id: dem.id, geste: 'approuver', btNo: no.value.trim() }).then(function () { return true; }, function () { return false; }); } }] });
  };

  /* ------------------------------- Modales -------------------------------- */
  Suivi.prototype.modaleEcarts = function (s, e, x) {
    var self = this;
    var seg = h('div.segment', { style: { marginBottom: '12px' } });
    var choix = x.resultat || 'ecarts';
    [['conforme', 'Conforme à l\'évaluation'], ['ecarts', 'Écarts constatés']].forEach(function (o) {
      var b = h('button' + (choix === o[0] ? '.actif' : ''), { type: 'button', text: o[1] });
      b.addEventListener('click', function () { choix = o[0]; seg.querySelectorAll('button').forEach(function (bb) { bb.classList.toggle('actif', bb === b); }); });
      seg.appendChild(b);
    });
    var note = h('textarea.saisie', { rows: 4, placeholder: 'Dommages non répertoriés, pièces manquantes, km différent, état des pneus… (sert à la réclamation au transporteur ou à l\'encan)', maxlength: 500 });
    note.value = x.note || '';
    AMX.modale({ titre: 'Vérification à la livraison — ' + s.vin, corps: h('div', [h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: 'Comparez le véhicule livré aux photos et aux dommages répertoriés à l\'achat (bloc « Évaluation, photos et dommages »).' }), seg, h('div.champ', [h('label', 'Constat'), note])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer la vérification', classe: 'primaire', action: function () {
        if (choix === 'ecarts' && !note.value.trim()) { note.style.borderColor = 'var(--rouge)'; note.focus(); return false; }
        return self.ecrire({ action: 'serviceEtape', vin: s.vin, etape: 'verification', etat: 'fait', resultat: choix, note: note.value.trim() });
      } }] });
  };
  // Refus au détail : on choisit tout de suite où part le véhicule (Maxime, 6 oct. :
  // « quand on fait un refus de détail, il faut proposer US ou Canada et faire le
  // choix immédiatement ») — le serveur refuse ET transfère dans la même action.
  Suivi.prototype.modaleRefus = function (s) {
    var self = this;
    var destination = '';
    var motif = h('textarea.saisie', { rows: 3, placeholder: 'Pourquoi le véhicule ne va pas au détail (kilométrage, état, marché…)', maxlength: 500 });
    var btnOk;
    var choix = h('div.svc-destinations', [['US', 'É.-U.', 'Registre É.-U. — export'], ['CAN', 'Canada', 'Registre Canada — wholesale local']].map(function (d) {
      return h('button.svc-destination', { type: 'button', dataset: { dest: d[0] }, onclick: function () {
        destination = d[0];
        choix.querySelectorAll('.svc-destination').forEach(function (b) { b.classList.toggle('actif', b.dataset.dest === destination); });
        if (btnOk) { btnOk.disabled = false; btnOk.innerHTML = 'Refuser et transférer → ' + d[1]; }
      } }, [h('b', { text: d[1] }), h('span', { text: d[2] })]);
    }));
    var corps = h('div', [
      h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: s.modele + ' · ' + s.vin + ' — aucune inspection, aucun lavage ni photo ne seront faits pour le détail.' }),
      h('div.champ', [h('label', 'Où part le véhicule ?'), choix, h('div.doux.petit', { style: { marginTop: '6px' }, text: 'Il quitte le registre Detail et arrive au registre choisi avec le statut « Acheté », tout de suite.' })]),
      h('div.champ', { style: { marginTop: '12px' } }, [h('label', 'Motif'), motif])
    ]);
    var m = AMX.modale({ titre: 'Refuser au détail', corps: corps,
      boutons: [{ texte: 'Annuler' }, { texte: 'Choisissez É.-U. ou Canada', classe: 'danger', action: function () {
        if (!destination) return false;
        return self.ecrire({ action: 'serviceAutoriser', vin: s.vin, decision: 'refuse', motif: motif.value.trim(), destination: destination }).then(function (d) {
          // Le véhicule a changé de registre : on rafraîchit les deux et la liste du service.
          AMX.inventaire.lire('DETAIL', true).catch(function () {}); AMX.inventaire.lire(destination, true).catch(function () {});
          if (d && d.transfere) AMX.service.charger(true).catch(function () {});
          return d;
        });
      } }] });
    btnOk = m && m.el ? m.el.querySelector('.btn.danger') : document.querySelector('.modale .btn.danger');
    if (btnOk) btnOk.disabled = true;
  };
  Suivi.prototype.modaleBt = function (s, e, etat) {
    var self = this;
    var no = h('input.saisie.mono', { type: 'text', placeholder: 'No du bon de travail', value: s.btNo || '', maxlength: 40 });
    AMX.modale({ titre: s.etapes.bt && s.etapes.bt.etat === 'fait' ? 'Numéro du BT' : 'Ouvrir le bon de travail', corps: h('div', [h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)' }, text: s.modele + ' · ' + s.vin }), h('div.champ', [h('label', 'No du BT'), no])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () { return self.ecrire({ action: 'serviceEtape', vin: s.vin, etape: e.id, etat: etat, no: no.value.trim() }); } }] });
  };
  Suivi.prototype.modaleDate = function (s, e) {
    var self = this;
    var val = s.arrivee ? new Date(s.arrivee) : new Date();
    var inp = h('input.saisie', { type: 'date', value: isNaN(val.getTime()) ? '' : val.toISOString().slice(0, 10) });
    AMX.modale({ titre: 'Date d\'arrivée', corps: h('div', [h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)' }, text: 'Le temps jusqu\'à la ligne de vente se compte à partir de cette date.' }), h('div.champ', [h('label', 'Arrivé le'), inp])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () { if (!inp.value) return false; return self.ecrire({ action: 'serviceEtape', vin: s.vin, etape: 'arrivee', etat: 'fait', date: inp.value + 'T12:00:00' }); } }] });
  };
  Suivi.prototype.modaleNoteEtape = function (s, e, x) {
    var self = this;
    var note = h('textarea.saisie', { rows: 3, placeholder: 'Ex. : pneus à remplacer, pare-brise commandé…', maxlength: 500 });
    note.value = x.note || '';
    AMX.modale({ titre: 'Note — ' + e.libelle, corps: h('div', [h('div.champ', [h('label', 'Note'), note])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () { return self.ecrire({ action: 'serviceEtape', vin: s.vin, etape: e.id, etat: x.etat || 'afaire', note: note.value.trim() }); } }] });
  };
  Suivi.prototype.modaleCibles = function () {
    var self = this, etapes = AMX.service.etapes(), cibles = AMX.service.cibles();
    var champs = {};
    var grille = h('div.grille.c2');
    etapes.forEach(function (e) { if (e.id === 'arrivee' || e.id === 'pret') return; var inp = h('input.saisie', { type: 'number', min: '0', step: '0.5', value: cibles.etapes[e.id] || 0 }); champs[e.id] = inp; grille.appendChild(h('div.champ', [h('label', { text: e.libelle }), inp])); });
    var total = h('input.saisie', { type: 'number', min: '1', step: '0.5', value: cibles.total });
    AMX.modale({ titre: 'Cibles en jours', corps: h('div', [h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: 'Au-delà de la cible, l\'étape ou le véhicule passe en rouge. Les outils du marché visent 3 à 5 jours de l\'arrivée à la ligne de vente.' }), h('div.champ', { style: { marginBottom: '12px' } }, [h('label', 'Total — de l\'arrivée à « Prêt à vendre »'), total]), grille]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
        var c = { etapes: {}, total: Number(total.value) || 5 };
        Object.keys(champs).forEach(function (k) { c.etapes[k] = Number(champs[k].value) || 0; });
        return AMX.post({ action: 'serviceCibles', cibles: c }).then(function (d) { AMX.verifier(d, 'Cibles refusées'); AMX.toast('Cibles enregistrées', 'ok'); return AMX.service.charger(true); }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
      } }] });
  };
  Suivi.prototype.miroir = function () {
    AMX.post({ action: 'serviceMiroir' }).then(function (d) {
      AMX.verifier(d, 'Miroir refusé');
      var r = (d.miroir && d.miroir.resultats) || {};
      var textes = Object.keys(r).map(function (c) { return c + ' : ' + (r[c].ok ? r[c].lignes + ' ligne(s)' : 'erreur — ' + r[c].erreur); });
      AMX.toast(textes.length ? 'Feuilles mises à jour · ' + textes.join(' · ') : 'Aucune feuille de concession configurée', textes.some(function (t) { return t.indexOf('erreur') >= 0; }) ? 'attention' : 'ok', 8000);
    }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };

  /* -------------------------------- Export -------------------------------- */
  Suivi.prototype.exporter = function () {
    if (typeof XLSX === 'undefined') { AMX.toast('Export indisponible (bibliothèque non chargée).', 'erreur'); return; }
    var etapes = AMX.service.etapes();
    var fin = function (s, id) { var e = s.etapes[id]; if (!e) return ''; if (e.etat === 'saute') return 'sauté'; if (e.etat === 'fait') return AMX.fmtDate(e.fin); if (e.etat === 'encours') return 'en cours'; return ''; };
    var rows = (this.listeCourante || []).map(function (s) {
      var r = { '# Stock': s.stock || '', 'VIN': s.vin, 'Modèle': s.modele || '', 'Compagnie': s.compagnie || '', 'Statut': (STATUTS[s.statut] || {}).libelle || s.statut, 'Étape courante': (etapeDef(s.etapeCourante, etapes) || {}).libelle || '', 'Jours depuis l\'arrivée': s.joursTotal === null ? '' : s.joursTotal, 'En retard': s.enRetard ? 'OUI' : '', 'Arrivée': AMX.fmtDate(s.arrivee),
        'Autorisation': s.autorisation.decision === 'accepte' ? 'Accepté' : (s.autorisation.decision === 'refuse' ? 'Refusé' : 'En attente'), 'Autorisé par': nomCourt(s.autorisation.par), 'Motif refus': s.autorisation.motif || '', 'BT no': s.btNo || '' };
      etapes.forEach(function (e) { if (e.id !== 'arrivee' && !e.porte) r[e.libelle] = fin(s, e.id); });
      var dx = AMX.demandes.parVin(s.vin); r['Demande au service'] = dx && dx.etat !== 'annulee' ? AMX.demandes.libelle(dx.etat) + (dx.btNo ? ' (BT ' + dx.btNo + ')' : '') : '';
      r['Dernière note'] = s.notes && s.notes.length ? s.notes[s.notes.length - 1].texte : '';
      r['Mis à jour'] = AMX.fmtDate(s.maj, true);
      return r;
    });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Suivi service');
    XLSX.writeFile(wb, 'suivi-service-' + new Date().toISOString().slice(0, 10) + '.xlsx');
  };
})();
