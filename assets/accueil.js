/* Accueil (9 octobre 2026) — la première page du site.

   Maxime : « la page d'accueil du site ne devrait pas être par défaut l'inventaire
   US ; je ferais une belle page d'accueil et laisserais le choix aux utilisateurs
   de choisir où ils commencent » ; puis « inspire-toi des plus belles pages de
   sites similaires et refais la page ».

   - Bandeau sombre : bonjour, date, concession, grande recherche de véhicule,
     actions rapides (évaluer, fiche d'achat, suivi service, valeurs OpenLane).
   - Chiffres clés : véhicules actifs par registre, valeur des inventaires, au
     service, demandes de travaux, valeurs OpenLane — chargés quand ils arrivent.
   - Sections : une carte par section visible (icône colorée, résumé, onglets avec
     compteurs, étoile = page de départ).
   - Nouveautés et page de départ en bas.
   - Page de départ : AMX.memo 'accueil_depart' = { section, onglet } ('' = Accueil),
     par appareil ; le routeur (app.js) l'applique quand l'adresse est vide ; le logo
     ramène toujours ici. AMX.accueil.depart() / choisirDepart(section, onglet). */
(function () {
  'use strict';
  var h = AMX.h, I = AMX.icones;
  var CLE_DEPART = 'accueil_depart';

  /* 21 oct. (Maxime : « 6 grosses tuiles — Vente, Inventaire, Relance, Service après-vente, Outils et Aide ») : une tuile par
     section de la barre (app.js, TUILES) ; les anciennes sections absorbées gardent leur résumé pour la page de départ. */
  var RESUMES = {
    vente: 'Livre des ventes (inscription, F&I, récapitulatif), offres reçues, véhicules en vente, acheteurs externes, soumissions de neufs, échanges entre concessions, résultats.',
    inventaire: 'Neufs (DMS et manufacturier, détail et flotte), occasion (É.-U., Canada, Detail), fiche d\'achat, évaluations.',
    relance: 'Équité des clients financés, leads, avis Google et sondages, CSI.',
    rh: 'Conditions d\'embauche, documents à signer des nouveaux employés, dossiers des employés, santé et sécurité.',
    service: 'Suivi du reconditionnement (autorisation, bons de travail, livraison), rendez-vous, textos du service.',
    outils: 'Fiches eBlock, valeurs OpenLane, imports CARFAX et D2C, vérification Excel, comptes et droits.',
    aide: 'Guide de toutes les fonctions, nouveautés, suggestions.',
    offres: 'Véhicules en vente, offres reçues, acheteurs externes, leads.',
    achat: 'La fiche d\'achat d\'un véhicule : prix, km, dommages, rapports.',
    avis: 'Les avis Google des concessions et les sondages aux clients.',
    resultat: 'Profits et résultats par période, concession et acheteur.',
    admin: 'Comptes, droits, concessions et réglages du site.'
  };
  var COULEURS = { vente: 'bleu', inventaire: 'vert', relance: 'ambre', service: 'sarcelle', rh: 'prune', outils: 'gris', aide: 'violet', neufs: 'vert', offres: 'bleu', achat: 'violet', avis: 'ambre', resultat: 'prune', admin: 'noir' };

  function injecterCss() {
    if (document.getElementById('css-accueil')) return;
    var s = document.createElement('style');
    s.id = 'css-accueil';
    s.textContent = [
      '.acc-page { max-width: 1180px; padding-top: 16px; }',
      /* bandeau */
      '.acc-hero { position: relative; border-radius: 16px; background: radial-gradient(900px 420px at 85% -20%, rgba(45,184,98,.32), transparent 60%), radial-gradient(600px 300px at 0% 120%, rgba(29,111,209,.22), transparent 60%), linear-gradient(135deg, var(--noir) 0%, var(--noir-2) 60%, #243039 100%); color: #fff; padding: 30px 32px 28px; box-shadow: 0 14px 40px rgba(16,24,40,.22); }',
      '.acc-hero::after { content: ""; position: absolute; inset: 0; border-radius: inherit; background-image: linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px); background-size: 28px 28px; mask-image: linear-gradient(180deg, rgba(0,0,0,.6), transparent 85%); pointer-events: none; }',
      '.acc-hero > * { position: relative; z-index: 1; } .acc-hero .acc-recherche { z-index: 5; }',
      '.acc-hero .sur { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: rgba(255,255,255,.62); font-weight: 600; }',
      '.acc-hero h1 { font-size: 32px; line-height: 1.1; margin: 8px 0 6px; font-weight: 800; letter-spacing: -.01em; }',
      '.acc-hero .sous { color: rgba(255,255,255,.72); font-size: 14px; }',
      '.acc-hero .sous b { color: #fff; font-weight: 600; }',
      '.acc-recherche { position: relative; margin-top: 20px; display: flex; align-items: center; gap: 10px; background: #fff; border-radius: 14px; padding: 11px 14px 11px 16px; max-width: 680px; box-shadow: 0 10px 30px rgba(0,0,0,.25); }',
      '.acc-recherche svg { width: 20px; height: 20px; color: var(--encre-3); flex: none; } .acc-recherche input { flex: 1; border: 0; background: transparent; font: inherit; font-size: 15.5px; color: var(--encre); outline: none; min-width: 0; } .acc-recherche input::placeholder { color: var(--encre-4); }',
      '.acc-recherche kbd { font: 600 12px var(--mono); color: var(--encre-3); background: var(--gris-bg); border: 1px solid var(--ligne-forte); border-radius: 6px; padding: 2px 6px; }',
      '.acc-recherche .carte { color: var(--encre); }',
      '.acc-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }',
      '.acc-actions a { display: inline-flex; align-items: center; gap: 7px; padding: 8px 13px; border-radius: 999px; background: rgba(255,255,255,.10); border: 1px solid rgba(255,255,255,.18); color: #fff; font-size: 13px; font-weight: 600; text-decoration: none; backdrop-filter: blur(6px); transition: background .12s, transform .12s; }',
      '.acc-actions a:hover { background: rgba(255,255,255,.2); text-decoration: none; transform: translateY(-1px); } .acc-actions a svg { width: 15px; height: 15px; } .acc-actions a.primaire { background: var(--vert); border-color: var(--vert); } .acc-actions a.primaire:hover { background: var(--vert-vif); }',
      /* chiffres clés */
      '.acc-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin: -22px 18px 0; position: relative; z-index: 2; }',
      '.acc-kpi { background: var(--carte); border: 1px solid var(--ligne); border-radius: 14px; padding: 14px 16px 12px; box-shadow: var(--ombre-2); text-decoration: none; color: inherit; display: flex; flex-direction: column; gap: 4px; min-width: 0; transition: transform .12s; }',
      '.acc-kpi:hover { text-decoration: none; transform: translateY(-2px); }',
      '.acc2-item.vert { border-left-color: var(--vert); } .acc2-item.vert .n { color: var(--vert-fonce); }',
      '.acc-kpi .l { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--encre-3); font-weight: 600; display: flex; align-items: center; gap: 6px; } .acc-kpi .l i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; background: var(--encre-4); }',
      '.acc-kpi .v { font-size: 26px; font-weight: 800; letter-spacing: -.01em; line-height: 1.15; } .acc-kpi .v.attente { color: var(--encre-4); font-weight: 500; }',
      '.acc-kpi .m { font-size: 12px; color: var(--encre-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .acc-kpi .m b { color: var(--encre-2); font-weight: 600; }',
      '.acc-kpi.vert .l i { background: var(--vert); } .acc-kpi.bleu .l i { background: var(--bleu); } .acc-kpi.sarcelle .l i { background: var(--sarcelle); } .acc-kpi.ambre .l i { background: var(--ambre); } .acc-kpi.violet .l i { background: var(--violet); } .acc-kpi.rouge .l i { background: var(--rouge); }',
      '.acc-kpi .alerte { color: var(--rouge); font-weight: 600; }',
      /* sections */
      '.acc-titre { display: flex; align-items: baseline; justify-content: space-between; margin: 26px 0 10px; } .acc-titre h2 { font-size: 15px; margin: 0; letter-spacing: .02em; } .acc-titre span { font-size: 12px; color: var(--encre-3); }',
      '.acc-tuiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; } @media (max-width: 1000px) { .acc-tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
      '.acc-tuile { position: relative; display: flex; flex-direction: column; gap: 11px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 16px; padding: 20px 20px 18px; min-height: 196px; box-shadow: var(--ombre); color: inherit; text-decoration: none; transition: transform .14s, box-shadow .14s, border-color .14s; overflow: hidden; }',
      '.acc-tuile::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: var(--acc, var(--ligne-forte)); opacity: 0; transition: opacity .14s; }',
      '.acc-tuile:hover { text-decoration: none; transform: translateY(-2px); box-shadow: 0 10px 26px rgba(16,24,40,.10); border-color: var(--ligne-forte); } .acc-tuile:hover::before { opacity: 1; }',
      '.acc-tuile .haut { display: flex; align-items: center; gap: 14px; padding-right: 34px; } .acc-tuile .ic { width: 50px; height: 50px; border-radius: 14px; background: var(--acc-bg, var(--gris-bg)); color: var(--acc, var(--encre)); display: flex; align-items: center; justify-content: center; flex: none; } .acc-tuile .ic svg { width: 26px; height: 26px; }',
      '.acc-tuile h2 { font-size: 19px; margin: 0; font-weight: 800; letter-spacing: -.01em; } .acc-tuile .resume { color: var(--encre-3); font-size: 12.5px; line-height: 1.45; min-height: 36px; }',
      '.acc-tuile .onglets { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; } .acc-tuile .onglets a { font-size: 12.5px; padding: 5px 11px; border-radius: 999px; background: var(--carte-2); border: 1px solid var(--ligne); color: var(--encre-2); text-decoration: none; display: inline-flex; gap: 6px; align-items: center; transition: background .12s, border-color .12s; } .acc-tuile .onglets a:hover { background: var(--gris-bg); border-color: var(--ligne-forte); color: var(--encre); } .acc-tuile .onglets a b { font-weight: 700; color: var(--acc, var(--encre)); }',
      '.acc-tuile .depart { position: absolute; top: 12px; right: 12px; border: 0; background: transparent; color: var(--encre-4); cursor: pointer; padding: 5px; border-radius: 8px; line-height: 0; transition: background .12s, color .12s; } .acc-tuile .depart:hover { background: var(--gris-bg); color: var(--encre); } .acc-tuile .depart.actif { color: var(--ambre); } .acc-tuile .depart svg { width: 18px; height: 18px; }',
      '.acc-tuile.depart-actif { border-color: var(--ambre-bord); box-shadow: 0 0 0 3px var(--ambre-bg); } .acc-tuile.depart-actif::before { opacity: 1; background: var(--ambre); }',
      '.acc-tuile.vert { --acc: var(--vert); --acc-bg: var(--vert-clair); } .acc-tuile.sarcelle { --acc: var(--sarcelle); --acc-bg: var(--sarcelle-bg); } .acc-tuile.bleu { --acc: var(--bleu); --acc-bg: var(--bleu-bg); } .acc-tuile.violet { --acc: var(--violet); --acc-bg: var(--violet-bg); } .acc-tuile.gris { --acc: var(--gris); --acc-bg: var(--gris-bg); } .acc-tuile.ambre { --acc: var(--ambre); --acc-bg: var(--ambre-bg); } .acc-tuile.prune { --acc: var(--prune); --acc-bg: var(--prune-bg); } .acc-tuile.noir { --acc: var(--noir-3); --acc-bg: var(--gris-bg); }',
      /* bas */
      /* 27 oct. : carte « Imports » (vert = fait, rouge = à faire), DG et propriétaire */
      '.acc-imp-liste { display: flex; flex-direction: column; gap: 6px; }',
      '.acc-imp { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 9px 12px; border: 1px solid var(--ligne); border-left: 4px solid var(--vert); border-radius: 10px; background: var(--carte); }',
      '.acc-imp.rouge { border-left-color: var(--rouge); border-color: var(--rouge-bord); background: var(--rouge-bg); }',
      '.acc-imp .pt { width: 12px; height: 12px; border-radius: 50%; background: var(--vert); } .acc-imp.rouge .pt { background: var(--rouge); }',
      '.acc-imp .t { font-weight: 600; display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: baseline; line-height: 1.3; } .acc-imp .mode { font-size: 12px; font-weight: 500; color: var(--encre-3); }',
      '.acc-imp .d { font-size: 13px; color: var(--vert-fonce); margin-top: 2px; } .acc-imp.rouge .d { color: var(--rouge); font-weight: 600; }',
      '.acc-imp .cies { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-top: 5px; }',
      '.imp-cie { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; border: 1px solid transparent; white-space: nowrap; }',
      '.imp-cie i { width: 8px; height: 8px; border-radius: 50%; flex: none; } .imp-cie small { font-size: 12px; font-weight: 500; }',
      '.imp-cie.vert { background: var(--vert-bg); color: var(--vert-fonce); } .imp-cie.vert i { background: var(--vert); }',
      '.imp-cie.rouge { background: #fff; color: var(--rouge); border-color: var(--rouge-bord); } .imp-cie.rouge i { background: var(--rouge); }',
      '.acc-imp .act { display: flex; gap: 10px; align-items: center; white-space: nowrap; } .acc-imp .act .lien { font-size: 13px; }',
      '.acc-imp-tete { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; flex-wrap: wrap; } .acc-imp-tete .puce.rouge { background: var(--rouge); color: #fff; } .acc-imp-tete .puce.vert { background: var(--vert-bg); color: var(--vert-fonce); }',
      '.acc-imp-leg { font-size: 13px; color: var(--encre-3); margin: 0 0 10px; }',
      '.acc-imports { margin-top: 14px; scroll-margin-top: 84px; } .acc-imports.carte { padding: 16px; border-radius: 14px; } .acc-imports h2 { font-size: 16px; margin: 0; }',
      '@media (max-width: 640px) { .acc-imp { grid-template-columns: 10px minmax(0, 1fr); gap: 8px; } .acc-imp .act { grid-column: 2; } }',
      '.acc-imp.cliquable { cursor: pointer; } .acc-imp.cliquable:hover { box-shadow: 0 0 0 2px var(--vert-clair, #dff3e7); } .acc-imp button.lien { background: none; border: 0; padding: 0; color: var(--vert-fonce, #006b32); font: inherit; text-decoration: underline; cursor: pointer; }',
      '.acc-impf p { margin: 0 0 8px; font-size: 15px; } .acc-impf-mode { color: var(--encre-3); } .acc-impf-liste { display: grid; gap: 8px; margin: 10px 0; } .acc-impf-l { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 10px 12px; border: 1px solid var(--ligne); border-left: 4px solid var(--vert); border-radius: 10px; } .acc-impf-l.rouge { border-left-color: var(--rouge); } .acc-impf-l .pt { width: 10px; height: 10px; border-radius: 50%; background: var(--vert); } .acc-impf-l.rouge .pt { background: var(--rouge); } .acc-impf-l .d { color: var(--encre-3); font-size: 14px; } .acc-impf-note { color: var(--encre-3); }',
      '.acc-bas { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 14px; } @media (max-width: 820px) { .acc-bas { grid-template-columns: 1fr; } }',
      '.acc-bas .carte { border-radius: 14px; } .acc-bas .section-titre { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--encre-3); font-weight: 600; }',
      '.acc-depart-ligne { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; } .acc-depart-ligne select { max-width: 100%; }',
      '.acc-nouveaute .item + .item { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--ligne); } .acc-nouveaute .date { color: var(--encre-3); font-size: 12px; } .acc-nouveaute .titre { font-weight: 600; margin: 2px 0 4px; font-size: 13.5px; } .acc-nouveaute p { margin: 0; color: var(--encre-2); font-size: 12.5px; line-height: 1.45; }',
      '@media (max-width: 700px) { .acc-hero { padding: 22px 18px 22px; border-radius: 12px; } .acc-hero h1 { font-size: 24px; } .acc-kpis { margin: -14px 8px 0; grid-template-columns: 1fr 1fr; gap: 8px; } .acc-kpi .v { font-size: 20px; } .acc-tuiles { grid-template-columns: 1fr; } .acc-recherche { padding: 9px 12px; } .acc-recherche kbd { display: none; } }'
    ].join('\n');
    document.head.appendChild(s);
  }

  /* ------------------------------ Départ ------------------------------- */
  function departLu() {
    /* 11 nov. : le rôle « Location BMW seulement » s'ouvre toujours sur le calculateur (sa seule page). */
    if (AMX.locationBmw && AMX.locationBmw.seul && AMX.locationBmw.seul()) return { section: 'inventaire', onglet: 'locbmw' };
    var d = AMX.memo.lire(CLE_DEPART, null);
    if (!d || typeof d !== 'object' || !d.section) return null;
    var t = AMX.traduire ? AMX.traduire(d.section, d.onglet) : null;   /* 21 oct. : ancienne section mémorisée (ex. Vente) → sa tuile */
    if (t) d = { section: t.section, onglet: t.onglet };
    var sec = AMX.sections[d.section];
    if (sec && sec.absorbee) return null;
    if (!sec || (sec.visible && !sec.visible())) return null;
    var onglets = (sec.onglets || []).filter(function (o) { return !o.visible || o.visible(); });
    var ong = onglets.filter(function (o) { return o.id === d.onglet; })[0] || onglets[0] || null;
    return { section: d.section, onglet: ong ? ong.id : '' };
  }
  function departTexte(d) {
    if (!d) return 'Accueil';
    var sec = AMX.sections[d.section]; if (!sec) return 'Accueil';
    var ong = (sec.onglets || []).filter(function (o) { return o.id === d.onglet; })[0];
    return sec.titre + (ong && !ong.racine && (sec.onglets || []).length > 1 ? ' › ' + ong.titre : '');   /* 8 nov. : la page de grosses tuiles = la tuile */
  }
  AMX.accueil = {
    /** { section, onglet } choisi par l'utilisateur, ou null = Accueil. */
    depart: departLu,
    departTexte: function () { return departTexte(departLu()); },
    choisirDepart: function (section, onglet) {
      if (!section || section === 'accueil') AMX.memo.ecrire(CLE_DEPART, '');
      else AMX.memo.ecrire(CLE_DEPART, { section: section, onglet: onglet || '' });
      document.dispatchEvent(new CustomEvent('amx:accueil-depart'));
      AMX.toast('Le site s\'ouvrira sur ' + departTexte(departLu()) + '.', 'ok');
    }
  };

  /* ------------------------------- La vue -------------------------------- */
  var EVENEMENTS = ['amx:profil', 'amx:accueil-depart', 'amx:eblock', 'amx:openlane', 'amx:demandes', 'amx:suggestions', 'amx:service', 'amx:inventaire',
    'amx:ventes', 'amx:rdv', 'amx:texto', 'amx:avis', 'amx:neufs', 'amx:compagnie', 'amx:achatsAuto', 'amx:contrats', 'amx:evalDemandes', 'amx:crmEchange', 'amx:offresGmf', 'amx:recherchesVehicule', 'amx:exportUS', 'amx:renouvellement'];   /* v131 : l'Accueil « À faire » suit aussi ces listes */
  function Accueil(conteneur, ctx) {
    injecterCss();
    var self = this;
    this.conteneur = conteneur;
    this.el = h('div.page.acc-page');
    conteneur.appendChild(this.el);
    this.rendre();
    this.sur = AMX.debounce(function () { if (self.el.isConnected) self.rendre(); }, 60);
    EVENEMENTS.forEach(function (ev) { document.addEventListener(ev, self.sur); });
    // Les chiffres arrivent après le premier rendu : inventaire, service, demandes, valeurs OpenLane.
    var relancer = function () { self.sur(); };
    if (AMX.inventaire && AMX.inventaire.tout) AMX.inventaire.tout().then(relancer, function () {});
    if (AMX.service && AMX.service.charger) AMX.service.charger().then(relancer, function () {});
    if (AMX.demandes && AMX.demandes.charger) AMX.demandes.charger().then(relancer, function () {});
    if (AMX.openlane && AMX.openlane.charger) AMX.openlane.charger().then(relancer, function () {});
    if (AMX.suggestions && AMX.suggestions.charger) AMX.suggestions.charger().then(relancer, function () {});
    // (11 oct.) RDR à compléter chez le constructeur (portail RDR BMW) : tuile rouge pour la direction.
    if (AMX.neufs && AMX.neufs.chargerPortail && AMX.sections.inventaire && (!AMX.sections.inventaire.visible || AMX.sections.inventaire.visible())) AMX.neufs.chargerPortail().then(relancer, function () {});
  }
  Accueil.prototype.demonter = function () { var self = this; EVENEMENTS.forEach(function (ev) { document.removeEventListener(ev, self.sur); }); };
  Accueil.prototype.naviguer = function () { this.rendre(); };

  var ROLES = { proprietaire: 'Propriétaire', admin: 'Administrateur', gestionnaire: 'Gestionnaire', utilisateur: 'Utilisateur', service: 'Service', marketing: 'Marketing', comptabilite: 'Comptabilité', ventes: 'Ventes', direction: 'Direction', direction_ventes: 'Direction des ventes', direction_service: 'Direction du service', directeur_commercial: 'Directeur commercial (F&I)', evaluateur: 'Évaluateur', vendeur: 'Vendeur', bdc: 'BDC', rh: 'Ressources humaines' };
  function prenom() { var n = String(AMX.session.nom || '').trim(); return n ? n.split(/\s+/)[0] : ''; }
  function salutation() { var hr = new Date().getHours(); return hr < 5 ? 'Bonne nuit' : (hr < 12 ? 'Bonjour' : (hr < 18 ? 'Bon après-midi' : 'Bonsoir')); }
  function dateLongue() { try { var t = new Date().toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); } catch (e) { return ''; } }
  function roleTexte() { var r = String(AMX.session.role || ''); return ROLES[r] || (r ? r.charAt(0).toUpperCase() + r.slice(1) : ''); }
  function fmtN(n) { return AMX.fmtNombre(n); }

  /* Chiffres clés : chacun renvoie null tant que ses données ne sont pas là (la tuile montre « … »). */
  function chiffres() {
    var out = [];
    var regs = (AMX.inventaire && AMX.inventaire.valeurRegistres) ? AMX.inventaire.valeurRegistres('') : [];
    var charges = regs.filter(function (r) { return r.charge; });
    var nActifs = charges.reduce(function (t, r) { return t + r.n; }, 0), total = charges.reduce(function (t, r) { return t + r.total; }, 0);
    out.push({ cls: 'vert', libelle: 'Véhicules actifs', valeur: charges.length ? fmtN(nActifs) : null, detail: charges.length ? charges.map(function (r) { return r.titre + ' ' + fmtN(r.n); }).join(' · ') : 'Chargement…', lien: AMX.lien('inventaire', 'us') });
    out.push({ cls: 'bleu', libelle: 'Valeur des inventaires', valeur: charges.length ? AMX.fmtArgent(total, 0) : null, detail: charges.length ? (charges.length < regs.length ? 'partiel · ' : '') + 'coût des véhicules actifs' : 'Chargement…', lien: AMX.lien('inventaire', 'detail') });
    if (AMX.sections.service && (!AMX.sections.service.visible || AMX.sections.service.visible())) {
      var svc = AMX.service && AMX.service.enCache ? AMX.service.enCache() : null;
      var enCours = svc ? svc.filter(function (s) { return s.statut === 'encours'; }).length : null;
      var direction = svc ? svc.filter(function (s) { return s.statut === 'encours' && (s.etapeCourante === 'verification' || s.etapeCourante === 'autorisation'); }).length : 0;
      out.push({ cls: 'sarcelle', libelle: 'Au service', valeur: enCours === null ? null : fmtN(enCours), detail: svc ? (direction ? direction + ' en attente de la direction' : 'rien en attente de la direction') : 'Chargement…', alerte: direction > 0, lien: AMX.lien('service', direction ? 'autoriser' : 'encours') });
      var dem = AMX.demandes && AMX.demandes.enCache ? AMX.demandes.enCache() : null;
      if (dem) { var ouvertes = dem.filter(function (d) { return d.etat === 'envoyee'; }).length, retournees = dem.filter(function (d) { return d.etat === 'retournee'; }).length; out.push({ cls: 'ambre', libelle: 'Demandes de travaux', valeur: fmtN(ouvertes), detail: retournees ? retournees + ' retournée' + (retournees > 1 ? 's' : '') + ' par le service' : 'en attente du service', alerte: retournees > 0, lien: AMX.lien('service', 'encours') }); }
    }
    // RDR à compléter sur le portail du constructeur (BMW : nouveaux, soumis, à corriger — bloquent le crédit)
    var rdr = AMX.neufs && AMX.neufs.aFaireConstructeur ? AMX.neufs.aFaireConstructeur() : null;
    if (rdr && rdr.length && AMX.sections.inventaire) { var parCie = {}; rdr.forEach(function (x) { parCie[x.compagnie] = (parCie[x.compagnie] || 0) + 1; }); var corriger = rdr.filter(function (x) { return /corriger/.test(x.ligne.statut || ''); }).length; out.push({ cls: 'rouge', libelle: 'RDR à compléter', valeur: fmtN(rdr.length), detail: Object.keys(parCie).map(function (c) { return (AMX.COMPAGNIES_TOUTES[c] || c) + ' ' + parCie[c]; }).join(' · ') + (corriger ? ' · ' + corriger + ' à corriger' : ''), alerte: true, lien: AMX.lien('inventaire', 'neufs', { onglet: 'ventes' }) }); }
    var ol = AMX.openlane && AMX.openlane.enCache ? AMX.openlane.enCache() : null;
    if (ol && AMX.sections.outils) { var vals = Object.keys(ol).map(function (k) { return ol[k]; }); var prev = vals.filter(function (r) { return r.luLe && typeof r.prevision === 'number'; }); var somme = prev.reduce(function (t, r) { return t + r.prevision; }, 0); if (vals.length) out.push({ cls: 'violet', libelle: 'Valeurs OpenLane', valeur: fmtN(prev.length), detail: prev.length ? AMX.fmtArgent(somme, 0) + ' de prévisions' : 'aucune prévision lue', lien: AMX.lien('outils', 'openlane') }); }
    if (AMX.suggestions && AMX.suggestions.aTraiter && AMX.estAdmin && AMX.estAdmin()) { var n = AMX.suggestions.aTraiter(); if (n) out.push({ cls: 'rouge', libelle: 'Suggestions à traiter', valeur: fmtN(n), detail: 'en rouge jusqu\'au traitement', alerte: true, lien: AMX.lien('aide', 'suggestions') }); }
    return out.slice(0, 6);
  }

  Accueil.prototype.rendre = function () {
    if (AMX.ui2 && AMX.ui2()) { this.rendreUi2(); return; }
    var self = this;
    var ancienneValeur = this.inputRecherche ? this.inputRecherche.value : '';
    var p = AMX.session.perms || {};
    // 22 oct. : pendant une recherche (boîte active ou remplie), le bandeau et sa boîte restent en place : les listes
    // qui arrivent en arrière-plan (amx:service, amx:eblock…) redessinent seulement le reste, sans voler le curseur.
    var garder = !!(this.elHero && this.elHero.parentNode === this.el && this.inputRecherche && (document.activeElement === this.inputRecherche || this.inputRecherche.value.trim()));
    if (garder) {
      while (this.el.lastChild && this.el.lastChild !== this.elHero) this.el.removeChild(this.el.lastChild);
      while (this.el.firstChild && this.el.firstChild !== this.elHero) this.el.removeChild(this.el.firstChild);
    } else {
      AMX.vider(this.el);

      /* ---- bandeau ---- */
      var input = h('input', { type: 'search', id: 'accueil-recherche', placeholder: 'Chercher : NIV, # stock, modèle, client, téléphone…', autocomplete: 'off', value: ancienneValeur });
      this.inputRecherche = input;
      var recherche = h('div.acc-recherche', [h('span', { html: I.recherche }), input, h('kbd', '/')]);
      var actions = [];
      var ajouterAction = function (sec, onglet, texte, icone, cls, params) { var s = AMX.sections[sec]; if (!s || (s.visible && !s.visible())) return; actions.push(h('a' + (cls ? '.' + cls : ''), { href: AMX.lien(sec, onglet, params), html: (I[icone] || '') + '<span>' + texte + '</span>' })); };
      ajouterAction('outils', 'evaluation', 'Évaluer un véhicule', 'scan', 'primaire');
      if (AMX.voitEvaluations && AMX.voitEvaluations()) ajouterAction('outils', 'evaluation', 'Évaluation sans enregistrer', 'recherche', '', { rapide: 1 });   /* 17 nov. (S04C4776488) */
      ajouterAction('achat', '', 'Nouvelle fiche d\'achat', 'achat');
      ajouterAction('service', 'encours', 'Suivi service', 'service');
      ajouterAction('outils', 'openlane', 'Valeurs OpenLane', 'outils');
      ajouterAction('avis', 'avis', 'Avis Google', 'avis');
      this.elHero = this.el.appendChild(h('div.acc-hero', [
        h('div.sur', { text: [p.nomConcession || 'Groupe Automax', dateLongue()].filter(Boolean).join(' · ') }),
        h('h1', { text: salutation() + (prenom() ? ', ' + prenom() : '') }),
        h('div.sous', [roleTexte() ? h('b', { text: roleTexte() }) : null, roleTexte() ? ' · ' : '', 'Où voulez-vous commencer aujourd\'hui ?']),
        recherche,
        AMX.recherche ? AMX.recherche.portee(h('div.acc-recherche-portee')) : null,   // 22 oct. : dans quelle concession on cherche, et pour en changer
        actions.length ? h('div.acc-actions', actions) : null
      ]));
      if (AMX.brancherRecherche) AMX.brancherRecherche(input);
    }

    /* ---- chiffres clés ---- */
    var kpis = chiffres();
    this.el.appendChild(h('div.acc-kpis', kpis.map(function (k) {
      return h('a.acc-kpi.' + k.cls, { href: k.lien }, [
        h('div.l', [h('i'), k.libelle]),
        h('div.v' + (k.valeur === null ? '.attente' : '.num'), { text: k.valeur === null ? '…' : k.valeur }),
        h('div.m' + (k.alerte ? '.alerte' : ''), { text: k.detail || '' })
      ]);
    })));

    /* ---- 27 oct. : imports à faire (DG et propriétaire) ---- */
    if (voitImports()) { var carteImp = carteImports(AMX.compagnieChoisie('inventaire')); if (carteImp) this.el.appendChild(carteImp); if (!importsCache.promesse && Date.now() - importsCache.quand > 120000) chargerImports().then(function () { self.sur(); }, function () { self.sur(); }); }

    /* ---- sections ---- */
    var depart = departLu();
    this.el.appendChild(h('div.acc-titre', [h('h2', 'Où aller'), h('span', 'L\'étoile fixe la page de départ')]));
    var tuiles = h('div.acc-tuiles');
    AMX.listeSections().filter(function (s) { return s.id !== 'accueil'; }).forEach(function (s) {
      var onglets = AMX.ongletsMenu ? AMX.ongletsMenu(s) : (s.onglets || []).filter(function (o) { return !o.visible || o.visible(); });   /* 3 nov. : sans les pages rangées dans une page de choix */
      var rac = AMX.racineTuile ? AMX.racineTuile(s) : null;   /* 8 nov. : la tuile s'ouvre sur sa page de grosses tuiles */
      var premier = rac ? rac.id : (onglets[0] ? onglets[0].id : '');
      var estDepart = !!depart && depart.section === s.id;
      var btnDepart = h('button.depart' + (estDepart ? '.actif' : ''), { type: 'button', title: estDepart ? 'Le site s\'ouvre ici — cliquez pour revenir à l\'Accueil' : 'Ouvrir le site ici par défaut', 'aria-label': 'Page de départ', html: estDepart ? ETOILE_PLEINE : ETOILE, onclick: function (e) { e.preventDefault(); e.stopPropagation(); AMX.accueil.choisirDepart(estDepart ? '' : s.id, premier); } });
      var tuile = h('a.acc-tuile.' + (COULEURS[s.id] || 'gris') + (estDepart ? '.depart-actif' : ''), { href: AMX.lien(s.id, premier), 'data-section': s.id }, [
        h('div.haut', [h('span.ic', { html: I[s.icone] || I.inventaire }), h('h2', { text: s.titre })]),
        h('div.resume', { text: RESUMES[s.id] || '' }),
        onglets.length > 1 ? h('div.onglets', onglets.map(function (o) {
          var c = o.compteur ? o.compteur() : null;
          return h('a', { href: AMX.lien(s.id, o.id), onclick: function (e) { e.stopPropagation(); } }, [o.titre, (c !== null && c !== undefined && c !== '') ? h('b', { text: String(c) }) : null]);
        })) : null,
        btnDepart
      ]);
      tuiles.appendChild(tuile);
    });
    this.el.appendChild(tuiles);

    /* ---- bas : page de départ + nouveautés ---- */
    var options = [{ v: '', t: 'Accueil (cette page)' }];
    AMX.listeSections().filter(function (s) { return s.id !== 'accueil'; }).forEach(function (s) {
      var onglets = (s.onglets || []).filter(function (o) { return (!o.visible || o.visible()) && !(o.horsMenu && o.horsMenu()); });
      /* 3 nov. : « Inventaire › Occasion › Analyse » ; 8 nov. : sur plusieurs niveaux, sans la page de grosses tuiles de la tuile */
      var chemin = function (o) {
        var t = [], x = o, n = 0;
        while (x && x.parent && n++ < 5) { var p = x.parent; x = onglets.filter(function (y) { return y.id === p; })[0]; if (x && !x.racine) t.unshift(x.titre); }
        return t.length ? t.join(' › ') + ' › ' : '';
      };
      if (onglets.length > 1) onglets.forEach(function (o) { options.push({ v: s.id + '/' + o.id, t: o.racine ? s.titre + ' (toutes les pages)' : s.titre + ' › ' + chemin(o) + o.titre }); });
      else options.push({ v: s.id + '/' + (onglets[0] ? onglets[0].id : ''), t: s.titre });
    });
    var actuel = depart ? depart.section + '/' + depart.onglet : '';
    var sel = h('select.saisie#accueil-depart', options.map(function (o) { return h('option', { value: o.v, selected: o.v === actuel ? true : undefined, text: o.t }); }));
    sel.addEventListener('change', function () { var v = sel.value.split('/'); AMX.accueil.choisirDepart(v[0] || '', v[1] || ''); });
    var carteDepart = h('div.carte', [h('div.carte-corps', [
      h('div.section-titre', { style: { marginBottom: '8px' } }, 'Page de départ'),
      h('div.acc-depart-ligne', [h('span.doux', 'À la connexion, le site s\'ouvre sur'), sel]),
      h('div.mini.doux', { style: { marginTop: '8px' } }, 'Choix gardé sur cet appareil. Le logo Groupe Automax ramène toujours ici.')
    ])]);
    var nouveautes = (AMX.AIDE_CONTENU && AMX.AIDE_CONTENU.nouveautes) ? AMX.AIDE_CONTENU.nouveautes.slice(0, 2) : [];
    var carteNouv = h('div.carte.acc-nouveaute', [h('div.carte-corps', [
      h('div.section-titre', { style: { marginBottom: '8px' } }, 'Nouveautés'),
      nouveautes.length ? h('div', nouveautes.map(function (n, i) { return h('div.item', [h('div.date', { text: n.date }), h('div.titre', { text: n.titre }), h('p', { text: String(n.texte || '').slice(0, i ? 150 : 240) + (String(n.texte || '').length > (i ? 150 : 240) ? '…' : '') })]); })) : h('p.doux', 'Rien de neuf.'),
      AMX.sections.aide ? h('div', { style: { marginTop: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' } }, [h('a.btn.petit', { href: AMX.lien('aide', 'nouveautes'), text: 'Toutes les nouveautés' }), h('a.btn.petit.fantome', { href: AMX.lien('aide', 'questions'), text: 'Guide et aide' })]) : null
    ])]);
    this.el.appendChild(h('div.acc-bas', [carteDepart, carteNouv]));
  };
  /* ------------------ v131 : Accueil « À faire » (nouvelle interface, html.ui2) ------------------
     Ce qui attend la personne aujourd'hui, selon ses droits et la concession choisie dans la barre du haut ; chaque ligne
     ouvre la page déjà filtrée. Les listes se chargent en arrière-plan (caches des modules) et la liste se complète. */
  var offresCache = { liste: null, quand: 0, promesse: null };
  function chargerOffres() {
    if (offresCache.liste && Date.now() - offresCache.quand < AMX.dureeCopie(120000)) return Promise.resolve(offresCache.liste);
    if (offresCache.promesse) return offresCache.promesse;
    offresCache.promesse = AMX.get({ offresRecues: 1 }, { discret: true }).then(function (d) { offresCache.promesse = null; offresCache.liste = (d && d.offres) || []; offresCache.quand = Date.now(); return offresCache.liste; },
      function (e) { offresCache.promesse = null; offresCache.quand = Date.now(); offresCache.liste = offresCache.liste || []; throw e; });
    return offresCache.promesse;
  }
  /* 3 nov. : AMX.voitSource tient compte des onglets cachés par le rôle (app.js) — rien à faire n'est montré pour une page cachée. */
  function voit(id) { if (AMX.voitSource) return AMX.voitSource(id); var s = (AMX.sources && AMX.sources[id]) || AMX.sections[id]; return !!s && (!s.visible || s.visible()); }
  function ongletDe(src, id) { var s = (AMX.sources && AMX.sources[src]) || AMX.sections[src]; return s ? (s.onglets || []).filter(function (o) { return o.id === id; })[0] || null : null; }
  function ongletVoit(src, id) { if (!voit(src) || (AMX.voitSource && !AMX.voitSource(src, id))) return false; var o = ongletDe(src, id); return !!o && (!o.visible || o.visible()); }
  function compteurOnglet(src, id) { var o = ongletDe(src, id), n = 0; try { n = o && o.compteur ? Number(o.compteur()) || 0 : 0; } catch (e) {} return n; }
  function jourLocal() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function deCie(c, choisie) { return !choisie || String(c || '').toUpperCase() === choisie; }

  Accueil.prototype.chargerAFaire = function () {
    var cie = AMX.compagnieChoisie('inventaire'), cieSvc = AMX.compagnieChoisie('service'), cle = cie + '|' + cieSvc;
    if (this.aFaireCle === cle && Date.now() - (this.aFaireLe || 0) < 30000) return;
    this.aFaireCle = cle; this.aFaireLe = Date.now();
    var self = this, relancer = function () { self.sur(); }, rien = function () { self.sur(); };
    if (voit('ventes') && AMX.ventes && AMX.ventes.charger) AMX.ventes.charger(cie, '').then(relancer, rien);
    if (voit('inventaire') && AMX.achatsAuto) AMX.achatsAuto.charger().then(relancer, rien);
    if (voit('inventaire') && AMX.achatsAuto && AMX.achatsAuto.contrats && AMX.achatsAuto.peutLire()) AMX.achatsAuto.contrats.charger().then(relancer, rien);
    if (ongletVoit('service', 'rendezvous') && AMX.rdv) AMX.rdv.charger(cieSvc, jourLocal(), jourLocal()).then(relancer, rien);
    if (ongletVoit('service', 'texto') && AMX.texto) AMX.texto.charger(cieSvc).then(relancer, rien);
    if (voit('avis') && AMX.avis) (AMX.avis.resume ? AMX.avis.resume() : AMX.avis.charger()).then(relancer, rien);   /* 9 nov. (vitesse) : les deux nombres seulement, pas les 4,1 Mo d'avis */
    if (voit('csi') && AMX.csiAlertes) AMX.csiAlertes.charger().then(relancer, rien);   /* 7 nov. : sondages CSI à 8 ou moins */
    if (ongletVoit('offres', 'recues')) chargerOffres().then(relancer, rien);
    if (ongletVoit('outils', 'opportunites') && AMX.offresGmf) AMX.offresGmf.charger().then(relancer, rien);   /* 16 nov. : offres d'acheteurs sur les véhicules GM Financial */
    if (AMX.exportUS && AMX.exportUS.peutVoir() && voit('exportus') && (!AMX.voitOnglet || AMX.voitOnglet('inventaire', 'exportus'))) AMX.exportUS.charger().then(relancer, rien);   /* 2 déc. : loads d'exportation É.-U. */
    if (voit('outils') && AMX.voitEvaluations() && AMX.evaluations) AMX.evaluations.charger().then(relancer, rien);   /* 2 nov. : jamais pour un représentant */
    if ((voit('demandesEval') || voit('evalPortail')) && AMX.evalDemandes) AMX.evalDemandes.charger().then(relancer, rien);   /* 27 oct. : demandes d'évaluation ; 2 nov. : portail du représentant */
    if (AMX.crmEchange && AMX.crmEchange.aRelire()) AMX.crmEchange.charger().then(relancer, rien);   /* 15 déc. : leads du site avec un échange (S319075179F) — aux 2 min au plus */
    if (voitImports()) chargerImports().then(relancer, rien);
    if (voit('rechercheVehicule') && AMX.rechercheVehicule) AMX.rechercheVehicule.charger().then(relancer, rien);
    if (AMX.renouvellement && (!AMX.voitOnglet || AMX.voitOnglet('relance', 'equite'))) AMX.renouvellement.charger(cie || '').then(relancer, rien);   /* 9 déc. : tâches de renouvellement (Équité) */
    if (voit('taux') && AMX.taux && AMX.taux.charger) AMX.taux.charger().then(relancer, rien);   /* 21 nov. : grilles des banques reçues, à confirmer (Taux Einstein) */   /* 16 nov. : nouveaux véhicules des recherches avec Einstein */
    if (voit('portefeuille') && AMX.portefeuille && AMX.portefeuille.pages) (cie ? [cie] : (AMX.codesPour ? AMX.codesPour('inventaire') : [])).forEach(function (c) { AMX.portefeuille.pages(c).then(relancer, rien); });   /* 5 nov. : réponses aux pages d'offre (toutes les concessions visibles sur « Tout le groupe ») */
  };

  /* 27 oct. — Maxime : « dans l'écran d'accueil des DG et moi, les imports qui doivent être faits doivent être en vert ou en rouge
     pour indiquer s'ils sont à faire ou non ». Carte « Imports » : un import par ligne, une pastille par concession, rouge = à faire,
     vert = fait (Imports.gs, GET ?importsEtat=1 : les dates que chaque import garde déjà). Administrateurs de concession (DG) et
     propriétaire seulement ; suit la concession choisie dans la barre du haut. */
  var importsCache = { d: null, quand: 0, promesse: null, erreur: '', qui: '' };
  var COURT_CIE = { STM: 'Ste Marie', HAWKS: 'Hawkesbury', BMW: 'BMW Sherbrooke', VW: 'VW Brossard', HYUNDAI: 'Hyundai Longueuil', '*': 'Groupe' };
  var MODES_IMP = { favori: 'favori à cliquer', tache: 'tâche du Mac', auto: 'automatique' };
  function voitImports() { var r = String((AMX.session && (AMX.session.role || (AMX.session.perms || {}).role)) || ''); return r === 'admin' || r === 'proprietaire'; }
  function chargerImports() {
    if (!voitImports()) return Promise.resolve(null);
    var qui = String(AMX.session.courriel || '');
    if (importsCache.qui !== qui) importsCache = { d: null, quand: 0, promesse: null, erreur: '', qui: qui };   // jamais l'état d'une autre personne
    if ((importsCache.d || importsCache.erreur) && Date.now() - importsCache.quand < AMX.dureeCopie(120000)) return Promise.resolve(importsCache.d);
    if (importsCache.promesse) return importsCache.promesse;
    var c = importsCache;
    c.promesse = AMX.get({ importsEtat: 1 }, { secours: false }).then(function (d) {
      c.promesse = null; c.quand = Date.now();
      if (!d || !Array.isArray(d.imports)) { c.erreur = 'Le script du site n\'est pas à jour (Imports.gs) : il faut le déployer.'; return null; }
      c.d = d; c.erreur = ''; return d;
    }, function (e) { c.promesse = null; c.quand = Date.now(); c.erreur = 'État des imports illisible : ' + ((e && e.message) || e); throw e; });
    return c.promesse;
  }
  function quandImp(iso) {
    var d = iso ? new Date(iso) : null; if (!d || isNaN(d)) return '';
    var auj = new Date(), hier = new Date(auj.getTime() - 864e5), heure = d.getHours() + ' h ' + String(d.getMinutes()).padStart(2, '0');
    if (d.toDateString() === auj.toDateString()) return 'aujourd\'hui ' + heure;
    if (d.toDateString() === hier.toDateString()) return 'hier ' + heure;
    return d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' });
  }
  function jourImp(iso) { var d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'short' }) : ''; }
  /* 2 nov. : x.rien = rien à importer (D2C là où l'export du DMS est maître) — vert, sans date qui ferait croire à un import. */
  function texteEtatImp(x) { if (x.rien) return 'Rien à importer'; return x.etat === 'fait' ? 'Fait ' + quandImp(x.le) : (x.jamais ? 'À faire — jamais fait' : 'À faire — dernier ' + quandImp(x.le)); }
  function detailImp(x) { return x.rien ? 'Rien à importer — ' + String(x.info || '').replace(/^rien à importer : /, '') : texteEtatImp(x) + (x.info ? ' · ' + x.info : ''); }
  function lignesImports(cie) {
    var d = importsCache.d, out = [], rang = { favori: 0, tache: 1, auto: 2 };
    if (!d) return out;
    d.imports.forEach(function (im) {
      var codes = Object.keys(im.cies || {}).filter(function (c) { return c === '*' ? !cie : (!cie || c === cie); });
      if (codes.length) out.push({ im: im, codes: codes, rouges: codes.filter(function (c) { return im.cies[c].etat !== 'fait'; }) });
    });
    return out.sort(function (a, b) { return (b.rouges.length ? 1 : 0) - (a.rouges.length ? 1 : 0) || (rang[a.im.mode] || 0) - (rang[b.im.mode] || 0); });
  }
  /* Le nombre à faire = une pastille rouge par concession (un import en retard chez deux concessions compte deux), comme Outils › Imports. */
  function nRougesImports(lignes) { return lignes.reduce(function (t, l) { return t + l.rouges.length; }, 0); }
  function ligneImport(l) {
    var im = l.im, rouge = l.rouges.length > 0, seul = l.codes.length === 1 ? im.cies[l.codes[0]] : null;
    var lien = ongletVoit('outils', 'imports') ? AMX.lien('outils', 'imports', rouge && im.mode !== 'auto' ? { imp: im.id, cie: l.rouges[0] || '', tuto: 1 } : { imp: im.id }) : (im.lien && voit(im.lien[0]) ? AMX.lien(im.lien[0], im.lien[1] || '', im.lien[2]) : '');   /* 27 oct. : la page Outils › Imports explique chaque import */
    var portail = typeof im.portail === 'string' ? im.portail : ((im.portail || {})[l.rouges[0] || l.codes[0]] || '');
    var etat = seul
      ? h('div.d', { text: detailImp(seul) + (seul.etat === 'fait' && seul.avant ? ' · à refaire d\'ici ' + jourImp(seul.avant) : '') })
      : h('div.cies', l.codes.map(function (c) {
          var x = im.cies[c];
          return h('span.imp-cie.' + (x.etat === 'fait' ? 'vert' : 'rouge'), { title: (COURT_CIE[c] || c) + ' : ' + detailImp(x) }, [h('i'), COURT_CIE[c] || c, h('small', { text: x.rien ? 'rien à importer' : (x.etat === 'fait' ? quandImp(x.le) : (x.jamais ? 'jamais fait' : 'à faire (' + quandImp(x.le) + ')')) })]);
        }));
    /* 30 nov. (Maxime) : un clic sur la ligne ouvre toute l'info ici, sans quitter l'Accueil */
    var ouvrir = function (e) { if (e && e.target && e.target.closest && e.target.closest('a[href^="http"]')) return; if (e) e.preventDefault(); fenetreImport(l); };
    return h('div.acc-imp.cliquable.' + (rouge ? 'rouge' : 'vert'), { role: 'listitem', tabindex: '0', title: im.quoi + ' — ' + im.cadence + '. Cliquez pour tout voir.', onclick: ouvrir, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') ouvrir(e); } }, [
      h('span.pt', { 'aria-label': rouge ? 'À faire' : 'Fait' }),
      h('div.txt', [h('div.t', [h('span', { text: im.nom }), h('span.mode', { text: (MODES_IMP[im.mode] || '') + ' · ' + im.cadence })]), etat]),
      h('div.act', [
        rouge && portail && im.mode !== 'auto' ? h('a.btn.petit' + (rouge ? '.primaire' : ''), { href: portail, target: '_blank', rel: 'noopener', text: 'Faire l\'import' }) : null,
        h('button.lien', { type: 'button', text: rouge && im.mode !== 'auto' ? 'Montre-moi comment' : 'Détails', onclick: ouvrir })
      ])
    ]);
  }
  function fenetreImport(l) {
    var im = l.im, codes = l.codes.slice(), cieTuto = l.rouges[0] || (codes.length === 1 ? codes[0] : '');
    var portailDe = function (c) { return typeof im.portail === 'string' ? im.portail : ((im.portail || {})[c] || ''); };
    var etapes = !!(AMX.tutoImport && AMX.tutoImport.aDesEtapes && AMX.tutoImport.aDesEtapes(im.id, cieTuto));
    var lignes = codes.map(function (c) {
      var x = im.cies[c] || {}, fait = x.etat === 'fait', p = portailDe(c);
      return h('div.acc-impf-l.' + (fait ? 'vert' : 'rouge'), [
        h('span.pt'),
        h('div', [h('b', { text: c === '*' ? 'Tout le groupe' : (COURT_CIE[c] || c) }), h('div.d', { text: detailImp(x) + (fait && x.avant ? ' · à refaire d\'ici ' + jourImp(x.avant) : '') })]),
        !fait && p && im.mode !== 'auto' ? h('a.btn.petit.primaire', { href: p, target: '_blank', rel: 'noopener', text: 'Faire l\'import' }) : null
      ]);
    });
    var corps = h('div.acc-impf', [
      h('p', { text: im.quoi + ' — ' + im.cadence + '.' }),
      h('p.acc-impf-mode', { text: MODES_IMP[im.mode] || '' }),
      h('div.acc-impf-liste', lignes),
      etapes ? h('p.acc-impf-note', { text: 'Pas sûr de la marche à suivre ? « Montre-moi comment » donne les étapes une à une, avec le favori à cliquer.' }) : null
    ]);
    var b = [];
    if (etapes) b.push({ texte: 'Montre-moi comment', classe: 'primaire', action: function () { setTimeout(function () { AMX.tutoImport.ouvrir(im.id, cieTuto); }, 50); } });
    b.push({ texte: 'Fermer', classe: etapes ? 'fantome' : 'primaire' });
    AMX.modale({ titre: im.nom, corps: corps, boutons: b, proteger: false, classe: 'acc-impf-voile' });
  }
  function carteImports(cie, classe) {
    if (!voitImports()) return null;
    var lignes = lignesImports(cie), nRouge = nRougesImports(lignes);
    var corps = importsCache.d
      ? (lignes.length ? h('div.acc-imp-liste', { role: 'list' }, lignes.map(ligneImport)) : h('div.acc2-vide', 'Aucun import pour cette concession.'))
      : h('div.acc2-attente', { text: importsCache.erreur || 'Lecture de l\'état des imports…' });
    return h('section.carte.acc-imports' + (classe ? '.' + classe : ''), { id: 'accueil-imports' }, [
      h('div.acc-imp-tete', [h('h2', 'Imports'), importsCache.d ? h('span.puce.' + (nRouge ? 'rouge' : 'vert'), { text: nRouge ? nRouge + ' à faire' : 'Tout est fait' }) : null]),
      h('p.acc-imp-leg', 'Rouge = à faire, vert = fait. Les favoris se cliquent dans Chrome, sur le site du fournisseur ; les tâches du Mac les cliquent toutes seules quand le Mac est allumé.'),
      corps
    ]);
  }
  /* 27 oct. : partagé avec Outils › Imports (imports.js) — une seule lecture de ?importsEtat=1 pour les deux pages. */
  AMX.importsEtat = {
    voit: voitImports, charger: chargerImports, lignes: lignesImports,
    enCache: function () { return importsCache.qui === String((AMX.session && AMX.session.courriel) || '') ? importsCache.d : null; },
    erreur: function () { return importsCache.erreur; },
    rafraichir: function () { importsCache.quand = 0; importsCache.erreur = ''; return chargerImports(); },
    compteur: function (cie) { if (!voitImports() || !importsCache.d) return ''; var n = nRougesImports(lignesImports(cie === undefined ? AMX.compagnieChoisie('inventaire') : cie)); return n || ''; }
  };
  function allerImports() { var el = document.getElementById('accueil-imports'); if (el) el.scrollIntoView({ block: 'start' }); }

  function aFaire() {
    var cie = AMX.compagnieChoisie('inventaire'), cieSvc = AMX.compagnieChoisie('service'), out = [], attente = [];
    // Occasion : registres en retard (les trois registres)
    if (voit('inventaire') && AMX.inventaire && AMX.inventaire.alertes) {
      var ch = AMX.inventaire.alertes(cie).filter(function (r) { return r.charge; });
      if (!ch.length) attente.push('inventaire occasion');
      var somme = function (k) { return ch.reduce(function (t, r) { return t + r[k]; }, 0); };
      var pire = function (k) { return ch.slice().sort(function (a, b) { return b[k] - a[k]; })[0]; };
      var detail = function (k) { return ch.filter(function (r) { return r[k]; }).map(function (r) { return r.titre + ' ' + r[k]; }).join(' · '); };
      var r1 = somme('retard'), r2 = somme('retardAchat');
      if (r1) out.push({ ton: 'rouge', n: r1, titre: 'Registre d\'immatriculation non reçu depuis 10 jours et plus', detail: detail('retard'), href: AMX.inventaire.lien(pire('retard').id, { alerte: 'retard' }), ic: 'inventaire' });
      if (r2) out.push({ ton: 'ambre', n: r2, titre: 'Achetés depuis 7 jours et plus, pas encore en stock', detail: detail('retardAchat'), href: AMX.inventaire.lien(pire('retardAchat').id, { alerte: 'retardAchat' }), ic: 'inventaire' });
    }
    // 26 oct. : achats entrés automatiquement au registre (GM Financial, Manheim), à confirmer — violet
    if (voit('inventaire') && AMX.achatsAuto && AMX.achatsAuto.enCache()) {
      var nAuto = AMX.achatsAuto.compte(cie);
      if (nAuto) { var pr = AMX.achatsAuto.parRegistre(cie), regA = Object.keys(pr).sort(function (a, b) { return pr[b] - pr[a]; })[0] || 'DETAIL';
        out.push({ ton: 'violet', n: nAuto, titre: 'Achats entrés automatiquement au registre, à confirmer', detail: 'lus sur GM Financial DealerSource, Manheim, OPENLANE, eBlock ou un contrat reçu par courriel', href: AMX.inventaire.lien(regA.toLowerCase(), { alerte: 'auto' }), ic: 'inventaire' }); }
    }
    // 26 oct. : contrats d'achat reçus par courriel qu'Einstein AI n'a pas pu entrer seul (AchatsCourriel.gs) — à vérifier
    if (voit('inventaire') && AMX.achatsAuto && AMX.achatsAuto.contrats && AMX.achatsAuto.contrats.enCache()) {
      var cv = AMX.achatsAuto.contrats.aVerifier(cie);
      if (cv.length) out.push({ ton: 'ambre', n: cv.length, titre: 'Contrats d\'achat reçus par courriel, à vérifier', detail: cv.slice(0, 2).map(function (c) { return c.raison || c.fichier; }).join(' · ') + (cv.length > 2 ? '…' : ''), href: AMX.inventaire.lien('detail', { contrats: 1 }), ic: 'inventaire' });
    }
    // 21 nov. : grilles de taux des banques reçues (courriel, Torque) qu'Einstein AI a lues — une personne confirme (GrillesRecues.gs)
    if (voit('taux') && AMX.taux && AMX.taux.recues && AMX.taux.recues()) {
      var gr = AMX.taux.recues(), nGr = gr.aConfirmer || 0, nLire = gr.aLire || 0;
      if (nGr) out.push({ ton: 'ambre', n: nGr, titre: 'Grilles de taux des banques reçues, à confirmer', detail: 'Einstein AI les a lues : vérifiez chaque programme avant qu\'il serve au comparateur' + (nLire ? ' · ' + nLire + ' autre' + (nLire > 1 ? 's' : '') + ' à lire' : ''), href: '#/vente/taux?vue=grilles&recues=1', ic: 'vente' });
      else if (nLire) out.push({ ton: 'bleu', n: nLire, titre: 'Grilles de taux des banques reçues, à lire par Einstein AI', detail: 'Taux Einstein › Lire les grilles', href: '#/vente/taux?vue=grilles&recues=1', ic: 'vente' });
    }
    // 2 déc. : loads d'exportation É.-U. qui attendent un geste (documents, PAPS, frontière, originaux) — ExportationUS.gs
    if (AMX.exportUS && AMX.exportUS.peutVoir() && voit('exportus') && (!AMX.voitOnglet || AMX.voitOnglet('inventaire', 'exportus')) && AMX.exportUS.enCache()) {
      var xu = AMX.exportUS.aFaire(cie);
      if (xu && xu.n) {
        var dxu = [xu.documents ? xu.documents + ' documents à numériser' : '', xu.paps ? xu.paps + ' PAPS à demander' : '', xu.frontiere ? xu.frontiere + ' à passer la frontière' : '', xu.originaux ? xu.originaux + ' originaux à envoyer' : ''].filter(Boolean).join(' · ');
        out.push({ ton: (xu.documents || xu.paps || xu.originaux) ? 'ambre' : 'bleu', n: xu.n, titre: 'Loads d\'exportation É.-U. en cours', detail: dxu || 'en attente du PAPS', href: AMX.lien('inventaire', 'exportus'), ic: 'inventaire' });
      }
    }
    // 9 déc. : tâches de renouvellement (Relance › Équité) prévues aujourd'hui ou en retard — rouge si en retard
    if (AMX.renouvellement && (!AMX.voitOnglet || AMX.voitOnglet('relance', 'equite'))) {
      var rv = null; try { rv = AMX.renouvellement.aFaire(cie || ''); } catch (eRv) { rv = null; }   /* 14 déc. : une erreur d'un module ne vide plus l'Accueil */
      if (rv && rv.n) {
        var cieR = cie || Object.keys(rv.cies).sort(function (a, b) { return rv.cies[b] - rv.cies[a]; })[0];
        var dRv = [rv.moi ? rv.moi + ' à vous' : '', rv.retard ? rv.retard + ' en retard' : (rv.n - rv.retard) + ' pour aujourd\'hui'].filter(Boolean).join(' · ') + (!cie && Object.keys(rv.cies).length > 1 ? ' · ' + Object.keys(rv.cies).map(function (c) { return (COURT_CIE[c] || c) + ' ' + rv.cies[c]; }).join(', ') : '');
        out.push({ ton: rv.retard ? 'rouge' : 'ambre', n: rv.n, titre: 'Tâches de renouvellement à faire', detail: dRv, href: AMX.lien('relance', 'equite', { cie: cieR, quoi: 'rnvRetard' }), ic: 'relance' });
      }
    }
    // 16 nov. : offres des acheteurs du portail sur les véhicules GM Financial (PortailGmf.gs), à traiter — ambre
    if (ongletVoit('outils', 'opportunites') && AMX.offresGmf && AMX.offresGmf.enCache()) {
      var og = AMX.offresGmf.aTraiterPour(cie);
      if (og.length) out.push({ ton: 'ambre', n: og.length, titre: 'Offres d\'acheteurs sur des véhicules GM Financial', detail: og.slice(0, 3).map(function (o) { return (o.nomLegal || o.courriel) + ' : ' + AMX.fmtArgent(o.prix) + ' — ' + (o.titre || o.vin); }).join(' · ') + (og.length > 3 ? '…' : ''), href: AMX.lien('outils', 'opportunites', { onglet: 'offres' }), ic: 'outils' });
    }
    // 26 oct. : clients d'évaluation dont la date de relance est passée (registre des évaluations, concession choisie)
    if (voit('outils') && AMX.voitEvaluations() && AMX.evaluations && AMX.evaluations.enCache()) {
      var aRel = AMX.evaluations.aRelancerPour(AMX.compagnieChoisie('evaluations'));
      if (aRel.length) out.push({ ton: 'ambre', n: aRel.length, titre: 'Clients d\'évaluation à relancer', detail: aRel.slice(0, 3).map(function (r) { return (r.suivi && r.suivi.client) || [r.annee, r.marque, r.modele].filter(Boolean).join(' '); }).join(' · ') + (aRel.length > 3 ? '…' : ''), href: AMX.lien('outils', 'evaluations', { suivi: 'relancer' }), ic: 'outils' });
    }
    // 16 nov. : nouveaux véhicules trouvés par mes recherches (Vente › Recherche de véhicule) — vert
    if (voit('rechercheVehicule') && AMX.rechercheVehicule && AMX.rechercheVehicule.enCache()) {
      var nvR = AMX.rechercheVehicule.nouveautes();
      if (nvR.n) out.push({ ton: 'vert', n: nvR.n, titre: 'Nouveaux véhicules trouvés par vos recherches', detail: nvR.recherches.slice(0, 3).map(function (r) { return r.resume + ' : ' + r.nbNouveaux; }).join(' · ') + (nvR.recherches.length > 3 ? '…' : ''), href: nvR.recherches.length === 1 ? AMX.lien('rechercheVehicule', '', { id: nvR.recherches[0].id }) : AMX.lien('rechercheVehicule', '', {}), ic: 'recherche' });
    }
    // 5 nov. (nuit) : clients qui ont répondu à leur page d'offre (Relance › Portefeuille clients, PageOffre.gs) — vert
    if (voit('portefeuille') && AMX.portefeuille && AMX.portefeuille.reponsesATraiter) {
      var rp = AMX.portefeuille.reponsesATraiter(cie);
      if (rp.length) out.push({ ton: 'vert', n: rp.length, titre: 'Clients qui ont répondu à une offre', detail: rp.slice(0, 3).map(function (p) { var r = (p.reponses || []).filter(function (x) { return x.geste !== 'refus'; }).pop(); return (p.nom || p.id) + (r ? ' : ' + ({ evaluer: 'évaluation', essai: 'essai routier', rappel: 'rappel' }[r.geste] || '') : ''); }).join(' · ') + (rp.length > 3 ? '…' : ''), href: AMX.lien('relance', 'portefeuille', { page: 'aTraiter' }), ic: 'relance' });
    }
    // 27 oct. : demandes d'évaluation — à faire pour moi (évaluateur, rouge), faites pour moi (représentant, vert, 2 jours)
    // 2 nov. : circuit du directeur — à approuver, montants à confirmer (direction) ; le représentant passe par son portail.
    var boardE = voit('demandesEval'), portailE = voit('evalPortail') && !!(AMX.representantEval && AMX.representantEval());   /* 3 nov. : le portail = celui du représentant */
    if ((boardE || portailE) && AMX.evalDemandes && AMX.evalDemandes.enCache()) {
      var cieE = AMX.compagnieChoisie('evaluations'), deAF = boardE ? (AMX.evalDemandes.aFairePourMoi(cieE) || []) : [], dePr = AMX.evalDemandes.pretesPourMoi(cieE) || [];
      var lienRep = function (p) { return portailE ? AMX.lien('evalPortail', '', p && p.id ? { id: p.id } : undefined) : AMX.lien('demandesEval', '', Object.assign({ voir: 'deMoi' }, p || {})); };
      var deAp = boardE && AMX.evalDemandes.aApprouver ? AMX.evalDemandes.aApprouver(cieE) : [], deCo = boardE && AMX.evalDemandes.aConfirmer ? AMX.evalDemandes.aConfirmer(cieE) : [];
      /* 10 nov. : demandes venues de Traction, rouges tant que la valeur n'est pas donnée */
      var deTx = boardE && AMX.evalDemandes.tractionsATraiter ? (AMX.evalDemandes.tractionsATraiter(cieE) || []) : [];
      if (deTx.length) out.push({ ton: 'rouge', n: deTx.length, titre: 'Demandes d\'évaluation de Traction, valeur à donner', detail: deTx.slice(0, 3).map(function (x) { return (x.vehicule || x.vin) + ' — ' + (x.demandeParNom || '') + (x.etat === 'approbation' ? ' (à approuver)' : ''); }).join(' · ') + (deTx.length > 3 ? '…' : ''), href: AMX.lien('demandesEval', '', { voir: ((AMX.evalDemandes.enCache() || {}).moi || {}).diriger ? 'direction' : 'tableau' }), ic: 'outils' });
      if (deAp.length) out.push({ ton: 'violet', n: deAp.length, titre: 'Demandes d\'évaluation à approuver', detail: deAp.slice(0, 3).map(function (x) { return (x.vehicule || x.vin) + ' — ' + (x.demandeParNom || ''); }).join(' · ') + (deAp.length > 3 ? '…' : ''), href: AMX.lien('demandesEval', '', { voir: 'direction' }), ic: 'outils' });
      if (deCo.length) out.push({ ton: 'bleu', n: deCo.length, titre: 'Montants d\'évaluation à confirmer', detail: deCo.slice(0, 3).map(function (x) { return (x.vehicule || x.vin) + (x.valeurEvaluateur ? ' : ' + AMX.fmtArgent(x.valeurEvaluateur) : '') + ' — ' + (x.demandeParNom || ''); }).join(' · ') + (deCo.length > 3 ? '…' : ''), href: AMX.lien('demandesEval', '', { voir: 'direction' }), ic: 'outils' });
      var retard = deAF.filter(function (x) { return x.enRetard; }).length;
      if (deAF.length) out.push({ ton: 'rouge', n: deAF.length, titre: 'Évaluations demandées, à faire pour vous', detail: (retard ? retard + ' en retard · ' : '') + deAF.slice(0, 3).map(function (x) { return (x.vehicule || x.vin) + ' — ' + (x.demandeParNom || ''); }).join(' · ') + (deAF.length > 3 ? '…' : ''), href: AMX.lien('demandesEval', ''), ic: 'outils' });
      if (dePr.length) out.push({ ton: 'vert', n: dePr.length, titre: 'Évaluations faites pour vos clients', detail: dePr.slice(0, 3).map(function (x) { return (x.client || x.vehicule || x.vin) + (x.valeur ? ' : ' + AMX.fmtArgent(x.valeur) : ''); }).join(' · ') + (dePr.length > 3 ? '…' : ''), href: lienRep(), ic: 'outils' });
      var deQ = AMX.evalDemandes.questionsPourMoi ? (AMX.evalDemandes.questionsPourMoi(cieE) || []) : [];   /* l'évaluateur attend une réponse du représentant */
      if (deQ.length) out.push({ ton: 'ambre', n: deQ.length, titre: 'Questions de l\'évaluateur sur vos demandes', detail: deQ.slice(0, 3).map(function (x) { return (x.vehicule || x.vin) + ' — ' + (x.evaluateurNom || ''); }).join(' · ') + (deQ.length > 3 ? '…' : ''), href: lienRep({ id: deQ[0].id }), ic: 'outils' });
    }
    /* 15 déc. (S319075179F) : leads du site qui mentionnent un échange — la direction confirme l'envoi du lien d'évaluation */
    var crmE = AMX.crmEchange && AMX.crmEchange.peutVoir() ? AMX.crmEchange.enCache() : null;
    if (crmE && crmE.echanges && crmE.echanges.length) {
      var lE = crmE.echanges.filter(function (x) { return deCie(x.compagnie, cie); });
      if (lE.length) out.push({ ton: 'ambre', n: lE.length, titre: 'Leads du site avec un échange : envoyer le lien d\'évaluation ?', detail: lE.slice(0, 3).map(function (x) { return (x.nom || 'client') + (x.echange ? ' — ' + x.echange : ''); }).join(' · ') + (lE.length > 3 ? '…' : ''), href: '#/accueil', clic: function () { AMX.crmEchange.ouvrir(); }, ic: 'voiture' });
    }
    // Neufs : RDR à compléter chez le constructeur
    var rdr = AMX.neufs && AMX.neufs.aFaireConstructeur ? AMX.neufs.aFaireConstructeur() : null;
    if (rdr && rdr.length && voit('inventaire')) { var nR = rdr.filter(function (x) { return deCie(x.compagnie, cie); }).length; if (nR) out.push({ ton: 'rouge', n: nR, titre: 'RDR à compléter sur le portail du constructeur', detail: 'ils bloquent le crédit', href: AMX.lien('inventaire', 'neufs', { onglet: 'ventes' }), ic: 'neufs' }); }
    // Service : direction, demandes de travaux, rendez-vous, textos
    if (voit('service')) {
      var svc = AMX.service && AMX.service.enCache ? AMX.service.enCache() : null;
      if (!svc) attente.push('suivi service');
      else {
        var dir = svc.filter(function (s) { return s.statut === 'encours' && (s.etapeCourante === 'verification' || s.etapeCourante === 'autorisation') && deCie(s.compagnie, cieSvc); }).length;
        if (dir) out.push({ ton: 'rouge', n: dir, titre: 'Véhicules qui attendent la direction (vérification ou autorisation au détail)', href: AMX.lien('service', 'autoriser'), ic: 'service' });
      }
      var dem = AMX.demandes && AMX.demandes.enCache ? AMX.demandes.enCache() : null;
      if (dem) {
        var ret = dem.filter(function (d) { return d.etat === 'retournee' && deCie(d.compagnie, cieSvc); }).length;
        var env = dem.filter(function (d) { return d.etat === 'envoyee' && deCie(d.compagnie, cieSvc); }).length;
        if (ret) out.push({ ton: 'ambre', n: ret, titre: 'Demandes de travaux retournées par le service', detail: 'une question attend votre réponse', href: AMX.lien('service', 'encours'), ic: 'service' });
        if (env) out.push({ ton: 'bleu', n: env, titre: 'Demandes de travaux en attente du service (pas encore de n° de BT)', href: AMX.lien('service', 'encours'), ic: 'service' });
      }
      if (ongletVoit('service', 'texto') && AMX.texto) {
        var tx = AMX.texto.enCache();
        if (!tx) attente.push('textos');
        else {
          var nl = (tx.conversations || []).filter(function (x) { return deCie(x.compagnie, cieSvc) && x.nonLus > 0; }).length;
          var es = (tx.estimes || []).filter(function (x) { return deCie(x.compagnie, cieSvc) && x.ouvert; }).length;
          var sr = AMX.texto.sansReponse ? AMX.texto.sansReponse().filter(function (x) { return deCie(x.compagnie, cieSvc); }).length : 0;   /* 28 oct. : clients sans réponse depuis 10 min */
          if (sr) out.push({ ton: 'rouge', n: sr, titre: 'Clients qui attendent une réponse par texto depuis 10 minutes ou plus', href: AMX.lien('service', 'texto', { conv: 'attente' }), ic: 'texto' });
          if (nl) out.push({ ton: 'ambre', n: nl, titre: 'Conversations texto non lues', href: AMX.lien('service', 'texto'), ic: 'texto' });
          if (es) out.push({ ton: 'bleu', n: es, titre: 'Estimés envoyés en attente de la réponse du client', href: AMX.lien('service', 'texto'), ic: 'texto' });
        }
      }
      if (ongletVoit('service', 'rendezvous') && AMX.rdv) {
        if (!AMX.rdv.enCache()) attente.push('rendez-vous');
        else { var nr = Number(AMX.rdv.compteur()) || 0; if (nr) out.push({ ton: 'gris', n: nr, titre: 'Rendez-vous au service aujourd\'hui', href: AMX.lien('service', 'rendezvous'), ic: 'service' }); }
      }
    }
    // Livre des ventes
    if (voit('ventes') && AMX.ventes) {
      var vr = AMX.ventes.enCache ? AMX.ventes.enCache() : null;
      if (!vr) attente.push('livre des ventes');
      else if (AMX.ventes.peutCompleter && AMX.ventes.peutCompleter()) {
        var fi = (vr.ventes || []).filter(function (v) { return v.fiAInscrire && v.statut !== 'annulee' && deCie(v.compagnie, cie); }).length;
        var dec = Number(AMX.ventes.compteur()) || 0;
        if (fi) out.push({ ton: 'ambre', n: fi, titre: 'Ventes dont le profit F&I n\'est pas inscrit', href: AMX.lien('ventes', 'liste'), ic: 'vente' });
        if (dec) out.push({ ton: 'bleu', n: dec, titre: 'Ventes inscrites à compléter par la direction', href: AMX.lien('ventes', 'liste'), ic: 'vente' });
      }
    }
    // Offres reçues des acheteurs
    if (ongletVoit('offres', 'recues')) {
      if (!offresCache.liste) attente.push('offres');
      else {
        var no = offresCache.liste.filter(function (o) { if (o.statut !== 'nouvelle') return false; var v = AMX.inventaire && AMX.inventaire.parVin ? AMX.inventaire.parVin(o.vin) : null; return deCie(o.compagnie || (v && v.compagnie), cie); }).length;
        if (no) out.push({ ton: 'ambre', n: no, titre: 'Offres d\'acheteurs à traiter', href: AMX.lien('offres', 'recues'), ic: 'offres' });
      }
    }
    // Avis Google et sondages
    if (voit('avis') && AMX.avis) {
      if (!(AMX.avis.aDesNombres ? AMX.avis.aDesNombres() : AMX.avis.enCache())) attente.push('avis');
      else {
        /* 19 nov. (S7AFE17162B) : la ligne suit la concession choisie, nomme les concessions quand on regarde tout le groupe,
           et mène à la liste des avis négatifs À TRAITER de cette concession (avant : toute la liste, d'où une confusion avec un
           avis déjà répondu). */
        var parA = AMX.avis.aTraiterParConcession ? AMX.avis.aTraiterParConcession('avis') : null;
        var parS = AMX.avis.aTraiterParConcession ? AMX.avis.aTraiterParConcession('sondages') : null;
        var somme = function (p) { return Object.keys(p).reduce(function (n, c) { return n + (!cie || c === cie ? p[c] : 0); }, 0); };
        var ou = function (p) { if (cie) return ''; var cs = Object.keys(p).filter(function (c) { return c && p[c]; }); return cs.length ? ' — ' + cs.map(function (c) { return (AMX.COMPAGNIES_TOUTES[c] || c) + (cs.length > 1 ? ' ' + p[c] : ''); }).join(' · ') : ''; };
        var seule = function (p) { var cs = Object.keys(p).filter(function (c) { return c && p[c]; }); return cie || (cs.length === 1 ? cs[0] : 'toutes'); };
        var na = parA ? somme(parA) : compteurOnglet('avis', 'avis'), ns = parS ? somme(parS) : compteurOnglet('avis', 'sondages');
        if (na) out.push({ ton: 'rouge', n: na, titre: 'Avis Google négatifs à traiter' + (parA ? ou(parA) : ''), href: AMX.lien('avis', 'avis', parA ? { atraiter: 1, cie: seule(parA) } : null), ic: 'relance' });
        if (ns) out.push({ ton: 'ambre', n: ns, titre: 'Sondages clients notés 3 ou moins (7 derniers jours)' + (parS ? ou(parS) : ''), href: AMX.lien('avis', 'sondages'), ic: 'relance' });
      }
    }
    // 7 nov. (Louis Prassinos) : sondages CSI à 8 ou moins sur 10, à traiter (CsiAlertes.gs)
    if (voit('csi') && AMX.csiAlertes) {
      if (!AMX.csiAlertes.enCache()) attente.push('CSI');
      else {
        var ca = AMX.csiAlertes.ouvertes(cie);
        if (ca.length) out.push({ ton: 'rouge', n: ca.length, titre: 'Sondages CSI à 8 ou moins sur 10, à traiter', detail: ca.slice(0, 3).map(function (a) { return a.nps + '/10 ' + (a.type === 'service' ? 'service' : 'ventes') + (a.client ? ' — ' + a.client : ''); }).join(' · ') + (ca.length > 3 ? '…' : ''), href: AMX.lien('csi', '', { alertes: 1 }), ic: 'relance' });
      }
    }
    // Suggestions des employés (administrateurs)
    if (AMX.suggestions && AMX.suggestions.aTraiter && AMX.estAdmin && AMX.estAdmin()) { var sg = Number(AMX.suggestions.aTraiter()) || 0; if (sg) out.push({ ton: 'violet', n: sg, titre: 'Suggestions d\'employés à traiter', href: AMX.lien('aide', 'suggestions'), ic: 'suggestions' }); }
    // 27 oct. : imports à faire (DG et propriétaire) — le détail est dans la carte « Imports » juste dessous.
    if (voitImports()) {
      if (!importsCache.d && !importsCache.erreur) attente.push('imports');
      var ir = lignesImports(cie).filter(function (l) { return l.rouges.length; });
      if (ir.length) out.push({ ton: 'rouge', n: nRougesImports(ir), titre: 'Imports à faire', detail: ir.slice(0, 3).map(function (l) { return l.im.nom.split(' — ')[0]; }).join(' · ') + (ir.length > 3 ? '…' : ''), href: '#accueil-imports', clic: allerImports, ic: 'outils' });
    }
    var rang = { rouge: 0, ambre: 1, violet: 2, bleu: 3, vert: 4, gris: 5 };
    out.sort(function (a, b) { return rang[a.ton] - rang[b.ton]; });
    return { items: out, attente: attente };
  }

  Accueil.prototype.rendreUi2 = function () {
    var self = this;
    var p = AMX.session.perms || {};
    this.chargerAFaire();
    var cie = AMX.compagnieChoisie('inventaire');
    var ou = cie ? (AMX.COMPAGNIES_TOUTES[cie] || cie) : (AMX.estGroupePour && !AMX.estGroupePour('inventaire') && p.nomConcession ? p.nomConcession : 'Tout le groupe');
    AMX.vider(this.el);
    this.el.classList.add('acc2');
    injecterCssPerso();
    var r = aFaire();
    var ouvert = !!AMX.memo.lire('accueil_afaire_ouvert', false), aFaireN = r.items.length;
    var presse = r.items.some(function (it) { return it.ton === 'rouge'; });
    /* v709 : « À faire » tient dans un bouton ; un clic l'agrandit, le choix est retenu sur l'appareil */
    var btnAF = h('button.acc2-btn.af' + (presse ? '.presse' : '') + (ouvert ? '.ouvert' : ''), {
      type: 'button', 'aria-expanded': ouvert ? 'true' : 'false', 'data-sans-cycle': '1',
      title: ouvert ? 'Réduire la liste' : 'Voir ce que vous avez à faire aujourd\'hui',
      onclick: function () { AMX.memo.ecrire('accueil_afaire_ouvert', !ouvert); self.rendre(); }
    }, [h('span.ic', { html: ICO_AFAIRE }), h('span', { text: 'À faire' }), h('span.nb', { text: aFaireN ? String(aFaireN) : (r.attente.length ? '…' : '✓') })]);
    this.el.appendChild(h('div.acc2-tete.avec-btn', [
      h('div', [
        h('h1', { text: salutation() + (prenom() ? ', ' + prenom() : '') }),
        h('p', { text: [ou, dateLongue(), roleTexte()].filter(Boolean).join(' · ') })
      ]),
      h('div.acc2-btns', [btnAF, h('button.acc2-btn', { type: 'button', title: 'Choisir ce qui s\'affiche sur votre accueil', onclick: function () { self.personnaliser(); } }, [h('span.ic', { html: ICO_PERSO }), h('span', { text: 'Personnaliser' })])])
    ]));
    var liste = h('div.acc2-liste', { role: 'list' });
    r.items.forEach(function (it) {
      liste.appendChild(h('a.acc2-item.' + it.ton, { href: it.href, role: 'listitem', onclick: it.clic ? function (e) { e.preventDefault(); it.clic(); } : null }, [
        h('span.n', { text: fmtN(it.n) }),
        h('span.txt', [h('span.t', { text: it.titre }), it.detail ? h('span.d', { text: it.detail }) : null]),
        h('span.go', { html: I.chevron })
      ]));
    });
    if (!r.items.length) liste.appendChild(h('div.acc2-vide', [h('b', { text: r.attente.length ? 'Vérification en cours…' : 'Rien en attente.' }), r.attente.length ? null : h('span', { text: 'Tout est à jour pour ' + (cie ? ou : 'le groupe') + '.' })]));
    var carteAFaire = h('section.carte.acc2-afaire', [
      h('div.acc2-titre', [h('h2', 'À faire aujourd\'hui'), r.items.length ? h('span.puce', { text: r.items.length + ' sujet' + (r.items.length > 1 ? 's' : '') }) : null]),
      liste,
      r.attente.length ? h('div.acc2-attente', { text: 'Vérification en cours : ' + r.attente.join(', ') + '…' }) : null
    ]);
    var rac = [];
    var ajout = function (src, onglet, texte, icone, params) { if (!voit(src)) return; rac.push(h('a.acc2-raccourci', { href: AMX.lien(src, onglet, params) }, [h('span.ic', { html: I[icone] || '' }), h('span', { text: texte })])); };
    ajout('outils', 'evaluation', 'Évaluer un véhicule', 'scan');
    if (AMX.voitEvaluations && AMX.voitEvaluations()) ajout('outils', 'evaluation', 'Évaluation sans enregistrer', 'recherche', { rapide: 1 });   /* 17 nov. (S04C4776488) */
    ajout('achat', '', 'Nouvelle fiche d\'achat', 'achat');
    if (AMX.ventes && AMX.ventes.peutDeclarer && AMX.ventes.peutDeclarer()) ajout('ventes', 'liste', 'Inscrire une vente', 'vente', { nouvelle: Date.now() });
    if (ongletVoit('service', 'rendezvous')) ajout('service', 'rendezvous', 'Nouveau rendez-vous', 'service', { nouveau: 1 });
    ajout('outils', 'openlane', 'Valeurs OpenLane', 'outils');
    var touche = /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K';
    var carteRac = h('section.carte.acc2-rac', [h('h2', 'Raccourcis'), h('div.acc2-raccourcis', rac),
      h('button.acc2-palette', { type: 'button', onclick: function () { AMX.palette(); } }, [h('span.ic', { html: I.recherche }), h('span', 'Tout le reste'), h('kbd', { text: touche })])]);
    var carteBref = h('section.carte.acc2-bref', [h('h2', 'En bref'), h('div.acc2-chiffres', chiffres().slice(0, 3).map(function (x) {
      return h('a.acc2-chiffre', { href: x.lien }, [h('span.v', { text: x.valeur === null ? '…' : x.valeur }), h('span.l', { text: x.libelle }), x.detail ? h('span.d', { text: x.detail }) : null]);
    }))]);
    var nouv = (AMX.AIDE_CONTENU && AMX.AIDE_CONTENU.nouveautes) ? AMX.AIDE_CONTENU.nouveautes[0] : null;
    var carteNouv = nouv ? h('section.carte.acc2-nouv', [h('h2', 'Nouveauté'), h('div.date', { text: nouv.date }), h('p', { text: nouv.titre }), AMX.sections.aide ? h('a', { href: AMX.lien('aide', 'nouveautes'), text: 'Toutes les nouveautés' }) : null]) : null;
    /* 14 déc. (Maxime : « les composites les plus importants en grosses tuiles … on enlève tous les menus de droite ») :
       le tableau de bord en haut, « À faire » pleine largeur ; Raccourcis, En bref, Nouveauté et la carte Imports sont retirés
       (les imports deviennent une tuile verte ou rouge ; le reste est dans le menu et la recherche du haut). */
    void carteRac; void carteBref; void carteNouv;
    if (ouvert) this.el.appendChild(h('div.acc2-plein.haut', [carteAFaire]));
    var pages = rangeePages(); if (pages) this.el.appendChild(pages);
    this.el.appendChild(this.tableauDeBord(cie));
  };

  /* ------------------ 23 déc. (S8924A275D0) : « Vos pages » — les pages que la personne ouvre le plus ------------------
     Compté sur l'appareil (AMX.memo 'accueil_pages' : { 'section/onglet': { n, le } }), rien n'est envoyé. Les pages de choix,
     l'Accueil et l'Aide ne comptent pas. Une page pas ouverte depuis 60 jours disparaît ; tout est divisé par deux quand un
     compteur atteint 200, pour que les habitudes récentes l'emportent. */
  var CLE_PAGES = 'accueil_pages', PAGES_MAX = 6, PAGES_MIN = 3, derniereCle = '';
  function pagesLues() { var p = AMX.memo.lire(CLE_PAGES, null); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; }
  function noterPage() {
    var c = AMX.courante; if (!c || !c.section || !AMX.session.courriel) return;
    var sec = c.section, ong = c.onglet, cle = sec.id + '/' + (ong ? ong.id : '');
    if (cle === derniereCle) return;
    derniereCle = cle;
    if (sec.id === 'accueil' || sec.id === 'aide' || (ong && ong.hub)) return;
    var p = pagesLues(), auj = Date.now();
    Object.keys(p).forEach(function (k) { if (!p[k] || auj - (p[k].le || 0) > 60 * 86400000) delete p[k]; });
    p[cle] = { n: ((p[cle] && p[cle].n) || 0) + 1, le: auj };
    if (p[cle].n >= 200) Object.keys(p).forEach(function (k) { p[k].n = Math.ceil(p[k].n / 2); });
    AMX.memo.ecrire(CLE_PAGES, p);
  }
  function pagesPreferees() {
    var p = pagesLues(), out = [];
    Object.keys(p).filter(function (k) { return p[k] && p[k].n >= 2; }).sort(function (a, b) { return (p[b].n - p[a].n) || (p[b].le - p[a].le); }).forEach(function (k) {
      if (out.length >= PAGES_MAX) return;
      var i = k.indexOf('/'), sec = AMX.sections[k.slice(0, i)], id = k.slice(i + 1);
      if (!sec || sec.absorbee || (sec.visible && !sec.visible())) return;
      var o = null;
      if (id) { o = (sec.onglets || []).filter(function (x) { return x.id === id; })[0]; if (!o || o.hub || (o.visible && !o.visible())) return; }
      out.push({ href: '#/' + sec.id + (id ? '/' + id : ''), titre: (o && o.titre) || sec.titre, icone: (o && o.icone) || sec.icone });
    });
    return out;
  }
  function rangeePages() {
    var l = pagesPreferees(); if (l.length < PAGES_MIN) return null;
    if (!document.getElementById('css-acc-pages')) {
      var s = document.createElement('style'); s.id = 'css-acc-pages';
      s.textContent = '.acc-pages{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 16px}.acc-pages .l{font-size:14px;color:var(--encre-3);margin-right:4px}' +
        '.acc-pages a{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border-radius:12px;background:#fff;border:1px solid var(--bordure);color:inherit;text-decoration:none;font-size:15px;font-weight:600}' +
        '.acc-pages a:hover{border-color:var(--vert);color:var(--vert-fonce)}.acc-pages .ic{display:inline-flex;width:18px;height:18px}.acc-pages .ic svg{width:18px;height:18px}';
      document.head.appendChild(s);
    }
    return h('nav.acc-pages', { 'aria-label': 'Vos pages les plus ouvertes' }, [h('span.l', 'Vos pages')].concat(l.map(function (x) {
      return h('a', { href: x.href }, [h('span.ic', { html: I[x.icone] || '' }), h('span', { text: x.titre })]);
    })));
  }
  window.addEventListener('hashchange', function () { setTimeout(noterPage, 0); });

  /* ------------------ 14 déc. : tableau de bord (grosses tuiles) ------------------ */
  var TDB = { ventes: {}, olQuand: 0, avisQuand: 0, evals: null, evalsQuand: 0, trx: null, trxQuand: 0, csi: null, csiQuand: 0, enVol: {} };
  var REPRIS_TDB = { repris: 1, reprisWholesale: 1, wholesale: 1, depot: 1, inventaire: 1 };   /* mêmes reprises que le registre (evaluation.js) */
  function moisTdb() { return jourLocal().slice(0, 7); }
  function ilYaJours(n) { var d = new Date(Date.now() - n * 86400000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function cieEval(r) { var c = String((r && r.concession) || 'stemarie').toLowerCase(); return (AMX.CONCESSION_COMPAGNIE && AMX.CONCESSION_COMPAGNIE[c]) || c.toUpperCase(); }
  function cieAvis(a) { var c = String((a && a.concession) || ''); return (AMX.CONCESSION_COMPAGNIE && AMX.CONCESSION_COMPAGNIE[c.toLowerCase()]) || c.toUpperCase(); }
  function vol(cle, f) { if (TDB.enVol[cle]) return; TDB.enVol[cle] = true; Promise.resolve().then(f).catch(function () {}).then(function () { delete TDB.enVol[cle]; }); }
  function ciesTdb() { var l = AMX.codesPour ? AMX.codesPour('inventaire') : []; l = (l || []).filter(function (c) { return c && c !== '*'; }); return l.length ? l : ['STM', 'HAWKS', 'BMW', 'VW', 'HYUNDAI']; }
  var NOMS_TDB = { STM: 'Ste Marie', HAWKS: 'Hawkesbury', BMW: 'BMW Sherbrooke', VW: 'VW Brossard', HYUNDAI: 'Hyundai Longueuil' };
  /* Les chiffres du mois d'une concession (ou du groupe : plusieurs réponses) — mêmes règles que les anciennes tuiles. */
  function chiffresVentes(reps, m, auj) {
    var tout = [], livs = [], rdr = 0, rdrOk = false, montants = false;
    reps.forEach(function (d) {
      tout = tout.concat(d.ventes || [], d.venduesAutres || []); livs = livs.concat(d.ventes || []);
      if (d.rdr) { rdr += Number(d.rdr.n) || 0; rdrOk = true; }
      if (AMX.ventes.voitMontants && AMX.ventes.voitMontants(d)) montants = true;
    });
    var ok = function (v) { return v.statut !== 'annulee'; };
    var vendu = function (v) { return ok(v) && String(v.dateVente || '').slice(0, 7) === m; };
    var livre = function (v) { var l = String(v.dateLivraison || '').slice(0, 10); return ok(v) && /^\d{4}-\d{2}-\d{2}$/.test(l) && l.slice(0, 7) === m && l <= auj; };
    var x = { rdr: rdrOk ? rdr : null, montants: montants };
    ['neuf', 'usage', 'wholesale'].forEach(function (t) {
      var lv = tout.filter(function (v) { return v.type === t && vendu(v); }), lc = livs.filter(function (v) { return v.type === t && livre(v); });
      x[t] = { vendues: lv.length, livrees: lc.length };
      if (montants && t !== 'wholesale' && AMX.ventes.profits) {
        var vis = function (v) { return !v.montantsMasques || reps.some(function (d) { return d.montants; }); };
        x[t].pv = AMX.ventes.profits(lv.filter(vis), 'estime'); x[t].pc = AMX.ventes.profits(lc.filter(vis), true);
      }
    });
    return x;
  }
  Accueil.prototype.tableauVentes = function (cie) {
    var m = moisTdb(), auj = jourLocal(), cies = ciesVues(cie);
    var reps = cies.map(function (c) { var g = TDB.ventes[c + '|' + m]; return g ? g.rep : null; });
    var cols = cies.map(function (c, i) { return { cie: c, nom: NOMS_TDB[c] || c, x: reps[i] ? chiffresVentes([reps[i]], m, auj) : null }; });
    var tous = reps.filter(Boolean);
    if (cies.length > 1) cols.push({ cie: '', nom: 'Groupe', x: tous.length === reps.length ? chiffresVentes(tous, m, auj) : null, total: true });
    var arg = function (p, k) { return p && p[k] !== null && p[k] !== undefined ? AMX.fmtArgent(Math.round(p[k]), 0) : '—'; };
    var montants = cols.some(function (c) { return c.x && c.x.montants; });
    var lignes = [
      ['Ventes neuf', function (x) { return fmtN(x.neuf.vendues); }, 'fort'],
      ['Ventes usagé', function (x) { return fmtN(x.usage.vendues); }, 'fort'],
      ['Wholesale', function (x) { return fmtN(x.wholesale.vendues); }],
      ['Livraisons neuf', function (x) { return fmtN(x.neuf.livrees); }, 'fort'],
      ['Livraisons usagé', function (x) { return fmtN(x.usage.livrees); }, 'fort']
    ];
    if (montants) lignes = lignes.concat([
      ['Profit moyen neuf — vendu', function (x) { return arg(x.neuf.pv, 'moyen'); }, 'sep'],
      ['Profit moyen neuf — comptabilisé', function (x) { return arg(x.neuf.pc, 'moyen'); }],
      ['F&I moyen neuf — vendu', function (x) { return arg(x.neuf.pv, 'fi'); }],
      ['F&I moyen neuf — comptabilisé', function (x) { return arg(x.neuf.pc, 'fi'); }],
      ['Profit moyen usagé — vendu', function (x) { return arg(x.usage.pv, 'moyen'); }, 'sep'],
      ['Profit moyen usagé — comptabilisé', function (x) { return arg(x.usage.pc, 'moyen'); }],
      ['F&I moyen usagé — vendu', function (x) { return arg(x.usage.pv, 'fi'); }],
      ['F&I moyen usagé — comptabilisé', function (x) { return arg(x.usage.pc, 'fi'); }]
    ]);
    lignes.push(['RDR manufacturier', function (x) { return x.rdr === null ? '—' : fmtN(x.rdr); }, 'sep']);
    var moisNom = ''; try { moisNom = new Date(m + '-15').toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' }); } catch (e) {}
    return h('section.carte.acc-tdb-ventes', [
      h('div.acc-tdbv-tete', [h('h2', { text: (cies.length === 1 ? 'Ventes — ' + (NOMS_TDB[cies[0]] || cies[0]) : 'Ventes par concession') + (moisNom ? ' — ' + moisNom : '') }), h('span.doux', 'Vendu = estimé des ventes vendues ce mois-ci · Comptabilisé = comptabilité des livrées')]),
      h('div.acc-tdbv-defile', [h('table.acc-tdbv', [
        h('thead', [h('tr', [h('th', '')].concat(cols.map(function (c) { return h('th.num' + (c.total ? '.total' : ''), [c.cie ? h('a', { href: AMX.lien('ventes', 'liste', { cie: c.cie }), text: c.nom }) : h('span', { text: c.nom })]); })))]),
        h('tbody', lignes.map(function (l) {
          return h('tr' + (l[2] ? '.' + l[2] : ''), [h('th', { text: l[0] })].concat(cols.map(function (c) { return h('td.num' + (c.total ? '.total' : ''), { text: c.x ? l[1](c.x) : '…' }); })));
        }))
      ])])
    ]);
  };
  function pctTxt(x, dec) { if (x === null || x === undefined || isNaN(x)) return '—'; var f = Math.pow(10, dec || 0); return (Math.round(x * f) / f).toLocaleString('fr-CA') + ' %'; }
  Accueil.prototype.chargerTdb = function (cie) {
    var aff = this.affiche || {};   /* v709 : seulement ce que la personne a sur son accueil */
    var self = this, sur = function () { self.sur(); }, m = moisTdb();
    if (aff.ventes_ && voit('ventes') && AMX.ventes && AMX.ventes.charger) ciesTdb().forEach(function (c) {   /* 14 déc. (v609) : les 5 concessions, toujours */
      var cv = c + '|' + m, gv = TDB.ventes[cv];
      if (!gv || Date.now() - gv.quand > 120000) vol('v' + cv, function () { return AMX.ventes.charger(c, m).then(function (d) { TDB.ventes[cv] = { rep: d, quand: Date.now() }; sur(); }); });
    });
    if ((aff.lookbook || aff.openlane) && (voit('evalListe') || (AMX.voitEvaluations && AMX.voitEvaluations())) && Date.now() - TDB.evalsQuand > 180000) vol('ev', function () {
      return AMX.get({ evaluations: 1 }, { copie: 'evaluations', secours: false, discret: true }).then(function (d) { if (d && d.ok) { TDB.evals = d.evaluations || []; TDB.evalsQuand = Date.now(); sur(); } });
    });
    /* 15 déc. (SA94AFA82B3, « système gelé ») : OpenLane et les avis se relançaient à CHAQUE rendu ; déjà en mémoire, ils répondaient
       tout de suite → nouveau rendu 60 ms plus tard → nouvelle relance… La page se redessinait sans fin et les clics sur « À faire »
       se perdaient (le lien était remplacé entre l'appui et le relâchement). Maintenant : au plus une lecture aux 10 min (2 min pour les avis). */
    if (aff.openlane && voit('evalOpenlane') && AMX.openlane && AMX.openlane.charger && Date.now() - (TDB.olQuand || 0) > 600000) vol('ol', function () { TDB.olQuand = Date.now(); return AMX.openlane.charger().then(sur); });
    if (aff.closing && voit('board') && Date.now() - TDB.trxQuand > 600000) vol('trx', function () {
      return AMX.get({ tractionKpi: 1 }, { secours: false, discret: true, delai: 60000 }).then(function (d) { TDB.trx = (d && d.tractionKpi) ? (d.kpi || {}) : {}; TDB.trxQuand = Date.now(); sur(); });
    });
    if (aff.avis && voit('avis') && AMX.avis && AMX.avis.charger && Date.now() - (TDB.avisQuand || 0) > 120000) vol('avis', function () { TDB.avisQuand = Date.now(); return AMX.avis.charger().then(sur); });
    if (aff.csi && voit('csi') && Date.now() - TDB.csiQuand > 600000) vol('csi', function () {
      return AMX.get({ csi: 1 }, { copie: 'csi', secours: false, discret: true }).then(function (d) { if (d && d.ok !== false && !d.refuse) { TDB.csi = d; TDB.csiQuand = Date.now(); sur(); } });
    });
    if (voitImports() && !importsCache.promesse && Date.now() - importsCache.quand > 120000) chargerImports().then(sur, sur);
  };
  /** Les tuiles : { titre, valeur (null = en lecture), sous, ton (vert|rouge|ambre|''), lien }. */
  Accueil.prototype.tuilesTdb = function (cie) {
    var out = [], m = moisTdb(), auj = jourLocal();
    var deCieV = function (v) { return !cie || String(v.compagnie || '').toUpperCase() === cie; };
    /* Évaluations des 30 derniers jours : look-to-book et écart avec OpenLane */
    if (voit('evalListe') || (AMX.voitEvaluations && AMX.voitEvaluations())) {
      var dep = ilYaJours(30), evs = TDB.evals ? TDB.evals.filter(function (r) {
        var le = String(r.creeLe || r.enregistreLe || r.dateMaj || '').slice(0, 10);
        return le >= dep && (!cie || cieEval(r) === cie) && (r.statut !== 'auto' || (r.suivi && r.suivi.client));
      }) : null;
      var nRep = evs ? evs.filter(function (r) { return r.suivi && REPRIS_TDB[r.suivi.statut]; }).length : 0;
      out.push({ cle: 'lookbook', titre: 'Look to book', valeur: evs ? (evs.length ? pctTxt(nRep / evs.length * 100) : '—') : null, sous: evs ? nRep + ' reprise' + (nRep > 1 ? 's' : '') + ' sur ' + evs.length + ' évaluations (30 j)' : 'évaluations des 30 derniers jours', lien: AMX.lien('evalListe', '') });
      if (voit('evalOpenlane') && AMX.evalOpenlane && AMX.evalOpenlane.calcul) {
        var pcts = [];
        if (evs && AMX.openlane && AMX.openlane.enCache && AMX.openlane.enCache()) evs.forEach(function (r) { try { var x = AMX.evalOpenlane.calcul(r, 'interne'); if (x && x.pct !== null && isFinite(x.pct)) pcts.push(x.pct); } catch (e) {} });
        var moy = pcts.length ? pcts.reduce(function (a, b) { return a + b; }, 0) / pcts.length : null;
        out.push({ cle: 'openlane', titre: 'Évaluations vs OpenLane', valeur: evs && AMX.openlane.enCache && AMX.openlane.enCache() ? (moy === null ? '—' : (moy > 0 ? '+' : '') + pctTxt(moy, 1)) : null,
          sous: pcts.length ? (moy > 0 ? 'au-dessus' : 'sous') + ' d\'OpenLane · ' + pcts.length + ' comparées (30 j)' : 'aucune comparaison (30 j)', ton: moy === null ? '' : (moy > 5 ? 'rouge' : (moy < -5 ? 'vert' : '')), lien: AMX.lien('evalOpenlane', '') });
      }
    }
    /* Taux de closing Traction (leads des 30 derniers jours → vendus) */
    if (voit('board')) {
      var k = TDB.trx, ret = 0, vend = 0;
      if (k) Object.keys(k).forEach(function (c) { if (!cie || c === cie) { ret += Number(k[c].retenus) || 0; vend += Number(k[c].vendus) || 0; } });
      out.push({ cle: 'closing', titre: 'Closing Traction', valeur: k ? (ret ? pctTxt(vend / ret * 100) : '—') : null, sous: k ? vend + ' vendus sur ' + ret + ' leads (30 j)' : 'leads des 30 derniers jours', lien: AMX.lien('board', '') });
    }
    /* Avis Google des 7 derniers jours (moyenne des étoiles) */
    if (voit('avis') && AMX.avis) {
      var da = AMX.avis.enCache ? AMX.avis.enCache() : null, d7 = ilYaJours(7);
      var av = da ? (da.avis || []).filter(function (a) { return a.enLigne !== false && a.etoiles > 0 && String(a.creeLe || '').slice(0, 10) >= d7 && (!cie || cieAvis(a) === cie); }) : null;
      var moyA = av && av.length ? av.reduce(function (t, a) { return t + Number(a.etoiles); }, 0) / av.length : null;
      out.push({ cle: 'avis', titre: 'Avis Google (7 j)', valeur: av ? (moyA === null ? '—' : moyA.toLocaleString('fr-CA', { maximumFractionDigits: 1 }) + ' ★') : null, sous: av ? av.length + ' avis cette semaine' : 'moyenne des 7 derniers jours', ton: moyA === null ? '' : (moyA < 4.5 ? 'ambre' : 'vert'), lien: AMX.lien('avis', 'apercu') });
    }
    /* CSI des 7 derniers jours (NPS des sondages reçus : % 9-10 moins % 0-6) */
    if (voit('csi')) {
      var dc = TDB.csi, d7c = ilYaJours(7);
      var so = dc ? (dc.sondages || []).filter(function (x) { var n = Number(x.nps); return x.nps !== null && x.nps !== '' && !isNaN(n) && n >= 0 && n <= 10 && String(x.completeLe || '').slice(0, 10) >= d7c && (!cie || x.compagnie === cie); }) : null;
      var nps = so && so.length ? Math.round((so.filter(function (x) { return Number(x.nps) >= 9; }).length - so.filter(function (x) { return Number(x.nps) <= 6; }).length) / so.length * 100) : null;
      out.push({ cle: 'csi', titre: 'CSI (7 j)', valeur: so ? (nps === null ? '—' : 'NPS ' + nps) : null, sous: so ? so.length + ' sondage' + (so.length > 1 ? 's' : '') + ' cette semaine' : 'sondages des 7 derniers jours', ton: nps === null ? '' : (nps < 70 ? 'ambre' : 'vert'), lien: AMX.lien('csi', '') });
    }
    /* Imports à faire : vert = tout est fait, rouge = au moins un à faire */
    if (voitImports()) {
      var li = importsCache.d ? lignesImports(cie) : null, nR = li ? nRougesImports(li) : 0;
      out.push({ cle: 'imports', titre: 'Imports', valeur: li ? (nR ? nR + ' à faire' : 'À jour') : null, sous: li ? (nR ? 'cliquez pour les faire' : 'tous les imports sont faits') : 'lecture de l\'état…', ton: li ? (nR ? 'rouge' : 'vert') : '', fort: true, lien: AMX.lien('outils', 'imports') });
    }
    return out;
  };
  /* ===== v709 (24 déc.) : chaque métier a son accueil, chaque personne choisit ses indicateurs ===== */
  var ICO_AFAIRE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3"/><path d="M9 3h6v4H9z"/><path d="m9 14 2 2 4-4"/></svg>';
  var ICO_PERSO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>';
  var KPI_MAX = 12;

  function leRole() { return String((AMX.session && (AMX.session.role || (AMX.session.perms || {}).role)) || 'utilisateur'); }
  function siVentes() { return !!(voit('ventes') && AMX.ventes && AMX.ventes.charger); }
  function siMontants() { var x = leRole(); return siVentes() && x !== 'vendeur' && x !== 'bdc' && !(AMX.voitCouts && !AMX.voitCouts()); }
  function siEvals() { return !!(voit('evalListe') || (AMX.voitEvaluations && AMX.voitEvaluations())); }
  function siDemEval() { return !!(AMX.evalDemandes && (voit('demandesEval') || voit('evalPortail'))); }
  function siPage(src, id) { return function () { return !!(voit(src) && (!id || ongletVoit(src, id))); }; }
  function lienDemEval() { return AMX.representantEval && AMX.representantEval() ? AMX.lien('evalPortail', '') : AMX.lien('demandesEval', ''); }
  function s1(n) { return n > 1 ? 's' : ''; }
  function moy$(p, cle) { return p && p[cle] !== null && p[cle] !== undefined && !isNaN(p[cle]) ? AMX.fmtArgent(p[cle], 0) : '—'; }
  function raccourciRh(cle, titre, src, sous) {
    return { cle: cle, groupe: 'Ressources humaines', titre: titre, aide: sous, si: siPage(src), fait: function () { return { valeur: 'Ouvrir', sous: sous, lien: AMX.lien(src, '') }; } };
  }

  /* Un indicateur = une fiche ici. si() : la personne a-t-elle la page ? fait(cie, x) : la tuile. x = chiffres des ventes du mois. */
  var KPI = [
    { cle: 'ventes', groupe: 'Ventes', titre: 'Ventes du mois', aide: 'Neuf, occasion et wholesale, avec les barres par concession', si: siVentes, v: 1 },
    { cle: 'tableauVentes', groupe: 'Ventes', titre: 'Tableau des ventes par concession', aide: 'Le tableau complet, au bas de l\'accueil', si: siVentes, v: 1 },
    { cle: 'mesVentes', groupe: 'Ventes', titre: 'Mes ventes du mois', aide: 'Seulement les vôtres', si: function () { return siVentes() && leRole() === 'vendeur'; }, v: 1, fait: function (cie, x) {
      var m = mesVentes(); return { valeur: m ? fmtN(m.v) : null, sous: m ? 'vendues ce mois-ci' : '', fort: true, lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'mesLivraisons', groupe: 'Ventes', titre: 'Mes livraisons du mois', aide: 'Seulement les vôtres', si: function () { return siVentes() && leRole() === 'vendeur'; }, v: 1, fait: function () {
      var m = mesVentes(); return { valeur: m ? fmtN(m.l) : null, sous: m ? 'livrées ce mois-ci' : '', lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'livraisons', groupe: 'Ventes', titre: 'Livraisons du mois', aide: 'Neuf et occasion livrés', si: siVentes, v: 1, fait: function (cie, x) {
      return { valeur: x ? fmtN(x.neuf.livrees + x.usage.livrees) : null, sous: x ? fmtN(x.neuf.livrees) + ' neuf · ' + fmtN(x.usage.livrees) + ' occasion' : '', lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'rdr', groupe: 'Ventes', titre: 'RDR du mois', aide: 'Ventes déclarées au manufacturier', si: siVentes, v: 1, fait: function (cie, x) {
      return { valeur: x ? (x.rdr === null ? '—' : fmtN(x.rdr)) : null, sous: 'déclarées au manufacturier', lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'wholesale', groupe: 'Ventes', titre: 'Wholesale du mois', aide: 'Vendues au gros', si: siVentes, v: 1, fait: function (cie, x) {
      return { valeur: x ? fmtN(x.wholesale.vendues) : null, sous: 'vendues au gros ce mois-ci', lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'profitAuto', groupe: 'Ventes', titre: 'Profit moyen par auto', aide: 'Estimé des ventes du mois', si: siMontants, v: 1, fait: function (cie, x) {
      return { valeur: x ? '' : null, double: x ? [{ l: 'Neuf', v: moy$(x.neuf.pv, 'moyen') }, { l: 'Occasion', v: moy$(x.usage.pv, 'moyen') }] : null, lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'fiMoyen', groupe: 'Ventes', titre: 'F&I moyen par auto', aide: 'Estimé des ventes du mois', si: siMontants, v: 1, fait: function (cie, x) {
      return { valeur: x ? '' : null, double: x ? [{ l: 'Neuf', v: moy$(x.neuf.pv, 'fi') }, { l: 'Occasion', v: moy$(x.usage.pv, 'fi') }] : null, lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'fiAInscrire', groupe: 'Ventes', titre: 'F&I à inscrire', aide: 'Ventes du mois sans profit F&I', si: siMontants, v: 1, fait: function (cie) {
      var reps = repsVentes(cie); if (!reps) return { valeur: null, lien: AMX.lien('ventes', 'liste') };
      var n = 0; reps.forEach(function (d) { (d.ventes || []).forEach(function (v) { if (v.fiAInscrire && v.statut !== 'annulee') n++; }); });
      return { valeur: fmtN(n), sous: n ? 'vente' + s1(n) + ' du mois' : 'tout est inscrit', ton: n ? 'ambre' : 'vert', lien: AMX.lien('ventes', 'liste') };
    } },
    { cle: 'closing', groupe: 'Ventes', titre: 'Closing Traction', aide: 'Leads vendus sur leads reçus, 30 jours', si: siPage('board') },
    { cle: 'evalAVous', groupe: 'Évaluations', titre: 'Évaluations à vous', aide: 'Celles qui attendent votre geste', si: siDemEval, fait: function (cie) {
      var c = AMX.evalDemandes.enCache && AMX.evalDemandes.enCache(), l = AMX.evalDemandes.aVous ? AMX.evalDemandes.aVous(cie) : [];
      var n = Array.isArray(l) ? l.length : Number(l) || 0;
      return { valeur: c || n ? fmtN(n) : null, sous: n ? 'en attente de votre geste' : 'rien ne vous attend', ton: n ? 'ambre' : (c ? 'vert' : ''), fort: true, lien: lienDemEval() };
    } },
    { cle: 'lookbook', groupe: 'Évaluations', titre: 'Look to book', aide: 'Reprises sur évaluations, 30 jours', si: siEvals },
    { cle: 'openlane', groupe: 'Évaluations', titre: 'Évaluations vs OpenLane', aide: 'Écart moyen avec les encans', si: function () { return siEvals() && !!voit('evalOpenlane'); } },
    { cle: 'stock', groupe: 'Inventaire', titre: 'Occasions en inventaire', aide: 'Véhicules actifs des registres', si: siPage('inventaire'), fait: function (cie) {
      var l = AMX.inventaire.valeurRegistres(cie) || [], charge = l.some(function (g) { return g.charge; }), n = l.reduce(function (a, g) { return a + (Number(g.n) || 0); }, 0);
      return { valeur: charge ? fmtN(n) : null, sous: l.map(function (g) { return fmtN(g.n) + ' ' + g.titre; }).join(' · '), lien: AMX.lien('inventaire', 'us') };
    } },
    { cle: 'valeurStock', groupe: 'Inventaire', titre: 'Valeur des occasions', aide: 'Au coût, tous les registres', si: function () { return !!voit('inventaire') && !(AMX.voitCouts && !AMX.voitCouts()); }, fait: function (cie) {
      var l = AMX.inventaire.valeurRegistres(cie) || [], charge = l.some(function (g) { return g.charge; }), n = l.reduce(function (a, g) { return a + (Number(g.total) || 0); }, 0);
      return { valeur: charge ? AMX.fmtArgent(n, 0) : null, sous: 'au coût', lien: AMX.lien('inventaire', 'us') };
    } },
    { cle: 'registres', groupe: 'Inventaire', titre: 'Registres en retard', aide: 'Immatriculations pas reçues', si: function () { return !!(voit('inventaire') && AMX.inventaire.alertes); }, fait: function (cie) {
      var l = AMX.inventaire.alertes(cie) || [], charge = l.some(function (g) { return g.charge; }), n = l.reduce(function (a, g) { return a + (Number(g.retard) || 0); }, 0);
      var pire = l.slice().sort(function (a, b) { return (b.retard || 0) - (a.retard || 0); })[0];
      return { valeur: charge ? fmtN(n) : null, sous: 'pas reçus après 10 jours', ton: charge ? (n ? 'ambre' : 'vert') : '', lien: pire && n ? AMX.inventaire.lien(pire.id, { alerte: 'retard' }) : AMX.lien('inventaire', 'us') };
    } },
    { cle: 'rdrAFaire', groupe: 'Inventaire', titre: 'RDR BMW à compléter', aide: 'Lus au portail du manufacturier', si: function () { return !!(voit('neufs') || voit('inventaire')) && !!(AMX.neufs && AMX.neufs.aFaireConstructeur); }, fait: function (cie) {
      var l = (AMX.neufs.aFaireConstructeur() || []).filter(function (g) { return !cie || g.compagnie === cie; }), n = l.reduce(function (a, g) { return a + (Number(g.ligne && g.ligne.n) || 0); }, 0);
      return { valeur: fmtN(n), sous: n ? 'au portail du manufacturier' : 'rien à compléter', ton: n ? 'ambre' : '', lien: AMX.lien('inventaire', 'neufs', { onglet: 'ventes' }) };
    } },
    { cle: 'service', groupe: 'Service', titre: 'Véhicules au service', aide: 'En préparation pour la vente', si: siPage('service'), fait: function () {
      var c = AMX.compagnieChoisie('service'), l = AMX.service.enCache && AMX.service.enCache();
      if (!l) return { valeur: null, lien: AMX.lien('service', 'encours') };
      l = l.filter(function (v) { return v.statut === 'encours' && deCie(v.compagnie, c); });
      var d = l.filter(function (v) { return v.etapeCourante === 'verification' || v.etapeCourante === 'autorisation'; }).length;
      return { valeur: fmtN(l.length), sous: d ? d + ' à la direction' : 'en préparation', lien: AMX.lien('service', 'encours') };
    } },
    { cle: 'demandesTravaux', groupe: 'Service', titre: 'Demandes de travaux', aide: 'En attente d\'une réponse du service', si: siPage('service'), fait: function () {
      var c = AMX.compagnieChoisie('service'), l = AMX.demandes && AMX.demandes.enCache && AMX.demandes.enCache();
      if (!l) return { valeur: null, lien: AMX.lien('service', 'encours') };
      var n = l.filter(function (d) { return d.etat === 'envoyee' && deCie(d.compagnie, c); }).length;
      return { valeur: fmtN(n), sous: n ? 'en attente d\'un bon de travail' : 'rien en attente', ton: n ? 'ambre' : 'vert', lien: AMX.lien('service', 'encours') };
    } },
    { cle: 'rdv', groupe: 'Service', titre: 'Rendez-vous aujourd\'hui', aide: 'Au carnet du service', si: function () { return !!(AMX.rdv && AMX.rdv.compteur) && siPage('service', 'rendezvous')(); }, fait: function () {
      return { valeur: AMX.rdv.enCache && !AMX.rdv.enCache() ? null : fmtN(Number(AMX.rdv.compteur()) || 0), sous: 'au carnet', lien: AMX.lien('service', 'rendezvous') };
    } },
    { cle: 'textos', groupe: 'Service', titre: 'Textos sans réponse', aide: 'Clients qui attendent', si: function () { return !!(AMX.texto && AMX.texto.sansReponse) && siPage('service', 'texto')(); }, fait: function () {
      var c = AMX.compagnieChoisie('service'), l = AMX.texto.sansReponse() || [];
      var n = l.filter(function (x) { return deCie(x.compagnie, c); }).length;
      return { valeur: AMX.texto.enCache && !AMX.texto.enCache() ? null : fmtN(n), sous: n ? 'client' + s1(n) + ' en attente' : 'tout est répondu', ton: n ? 'rouge' : '', lien: AMX.lien('service', 'texto') };
    } },
    { cle: 'avis', groupe: 'Clients', titre: 'Avis Google (7 j)', aide: 'Moyenne de la semaine', si: siPage('avis') },
    { cle: 'csi', groupe: 'Clients', titre: 'CSI (7 j)', aide: 'Satisfaction des clients', si: siPage('csi') },
    { cle: 'imports', groupe: 'Système', titre: 'Imports', aide: 'Ce qui reste à importer', si: voitImports },
    raccourciRh('embauches', 'Embauches', 'embauches', 'Commencer ou suivre une embauche'),
    raccourciRh('departs', 'Départs', 'departs', 'Commencer ou suivre un départ'),
    raccourciRh('employes', 'Dossiers des employés', 'employes', 'Ouvrir un dossier'),
    raccourciRh('documents', 'Documents à signer', 'rh', 'Envoyer et suivre')
  ];
  function kpiDe(cle) { return KPI.filter(function (k) { return k.cle === cle; })[0] || null; }
  function kpiVisible(k) { try { return !!k.si(); } catch (e) { return false; } }

  /* L'accueil de départ de chaque métier (la personne peut tout changer) */
  var ACCUEILS = {
    proprietaire: ['ventes', 'lookbook', 'openlane', 'closing', 'avis', 'csi', 'imports', 'tableauVentes'],
    admin: ['ventes', 'rdr', 'profitAuto', 'fiMoyen', 'lookbook', 'avis', 'csi', 'imports', 'tableauVentes'],
    direction_ventes: ['ventes', 'livraisons', 'evalAVous', 'closing', 'lookbook', 'stock', 'profitAuto'],
    gestionnaire: ['ventes', 'livraisons', 'profitAuto', 'evalAVous', 'stock', 'closing'],
    directeur_commercial: ['ventes', 'fiMoyen', 'fiAInscrire', 'livraisons', 'profitAuto', 'rdr'],
    vendeur: ['mesVentes', 'mesLivraisons', 'evalAVous', 'closing', 'avis', 'ventes'],
    bdc: ['closing', 'rdv', 'evalAVous', 'textos', 'avis', 'ventes'],
    direction_service: ['service', 'demandesTravaux', 'rdv', 'textos', 'csi', 'avis'],
    service: ['service', 'demandesTravaux', 'rdv', 'textos'],
    marketing: ['avis', 'csi', 'closing', 'stock', 'ventes'],
    evaluateur: ['evalAVous', 'lookbook', 'openlane', 'stock', 'registres'],
    rh: ['embauches', 'departs', 'employes', 'documents'],
    utilisateur: ['stock', 'service', 'ventes', 'avis']
  };
  function cleChoix() { return 'accueil_kpi|' + String((AMX.session && AMX.session.courriel) || '').toLowerCase(); }
  function kpiDepart(role) { return (ACCUEILS[role] || ACCUEILS.utilisateur).filter(function (c) { var k = kpiDe(c); return k && kpiVisible(k); }); }
  function kpiChoisis() {
    var l = AMX.memo.lire(cleChoix(), null);
    if (!Array.isArray(l)) return kpiDepart(leRole());
    return l.filter(function (c, i) { var k = kpiDe(c); return k && l.indexOf(c) === i && kpiVisible(k); });
  }

  /* Les réponses du Livre des ventes déjà lues ; null tant qu'il en manque une */
  function repsVentes(cie) {
    var m = moisTdb(), l = ciesVues(cie).map(function (c) { var g = TDB.ventes[c + '|' + m]; return g ? g.rep : null; });
    return l.length && l.every(Boolean) ? l : null;
  }
  function mesVentes() {
    var reps = repsVentes(''); if (!reps) return null;
    var m = moisTdb(), auj = jourLocal(), v = 0, l = 0;
    reps.forEach(function (d) {
      if (!d.montantsMiens) return;   /* sans cette clé, on ne sait pas lesquelles sont les siennes */
      (d.ventes || []).concat(d.venduesAutres || []).forEach(function (x) { if (!x.montantsMasques && x.statut !== 'annulee' && String(x.dateVente || '').slice(0, 7) === m) v++; });
      (d.ventes || []).forEach(function (x) { var j = String(x.dateLivraison || '').slice(0, 10); if (!x.montantsMasques && x.statut !== 'annulee' && j.slice(0, 7) === m && j <= auj) l++; });
    });
    return { v: v, l: l };
  }

  function dessinerTuile(t) {
    return h('a.acc-tdb-tuile' + (t.ton ? '.' + t.ton : '') + (t.fort ? '.fort' : ''), { href: t.lien }, [
      h('span.t', { text: t.titre }),
      t.double ? h('span.dbl', t.double.map(function (x) { return h('span.dbl-c', [h('span.dl', { text: x.l }), h('span.dv', { text: x.v }), x.s ? h('span.s', { text: x.s }) : null]); }))
        : h('span.v' + (t.valeur === null ? '.attente' : ''), { text: t.valeur === null ? '…' : t.valeur }),
      !t.double && t.sous ? h('span.s', { text: t.sous }) : null
    ]);
  }
  Accueil.prototype.tableauDeBord = function (cie) {
    injecterCssTdb();
    var self = this, choix = kpiChoisis(), aff = this.affiche = {};
    choix.forEach(function (c) { aff[c] = 1; if (kpiDe(c).v) aff.ventes_ = 1; });
    this.chargerTdb(cie);
    var lues = {}; this.tuilesTdb(cie).forEach(function (t) { lues[t.cle] = t; });
    var reps = aff.ventes_ ? repsVentes(cie) : null, x = null;
    if (reps) try { x = chiffresVentes(reps, moisTdb(), jourLocal()); } catch (e) {}
    var tuiles = [];
    choix.forEach(function (c) {
      if (c === 'tableauVentes') return;
      if (c === 'ventes') { tuiles.push(self.tuileVentes(cie)); return; }
      var k = kpiDe(c), t = lues[c] || null;
      if (!t && k.fait) try { t = k.fait(cie, x); } catch (e) { t = { valeur: '—' }; }
      if (!t) return;
      t.titre = t.titre || k.titre; t.lien = t.lien || AMX.lien('accueil', '');
      tuiles.push(dessinerTuile(t));
    });
    if (!tuiles.length && !aff.tableauVentes) tuiles.push(h('button.acc2-ajout', { type: 'button', text: '+ Choisir des indicateurs', onclick: function () { self.personnaliser(); } }));
    return h('section.acc-tdb', [h('div.acc-tdb-grille', tuiles), aff.tableauVentes ? this.tableauVentes(cie) : null]);
  };

  /* La fenêtre « Personnaliser » : ce qui est affiché en haut (ordre, retirer), le reste dessous (ajouter) */
  Accueil.prototype.personnaliser = function () {
    injecterCssPerso();
    var self = this, choix = kpiChoisis(), corps = h('div.perso');
    function bouger(i, d) { var c = choix.splice(i, 1)[0]; choix.splice(i + d, 0, c); dessiner(); }
    function dessiner() {
      AMX.vider(corps);
      var roles = Object.keys(ACCUEILS), sel = h('select.saisie', { 'aria-label': 'Partir de l\'accueil d\'un métier' }, [h('option', { value: '', text: 'Partir de l\'accueil d\'un métier…' })].concat(roles.map(function (x) {
        return h('option', { value: x, text: (ROLES[x] || x) + (x === leRole() ? ' (le vôtre)' : '') });
      })));
      sel.onchange = function () { if (sel.value) { choix = kpiDepart(sel.value); dessiner(); } };
      corps.appendChild(sel);
      corps.appendChild(h('h3', { text: 'Sur votre accueil (' + choix.length + ' sur ' + KPI_MAX + ')' }));
      corps.appendChild(choix.length ? h('div.perso-l', choix.map(function (c, i) {
        var k = kpiDe(c);
        return h('div.perso-r', [
          h('span.nm', { text: k.titre }),
          h('button.pb', { type: 'button', text: '↑', title: 'Monter', 'aria-label': 'Monter ' + k.titre, disabled: i === 0 ? 'disabled' : null, onclick: function () { bouger(i, -1); } }),
          h('button.pb', { type: 'button', text: '↓', title: 'Descendre', 'aria-label': 'Descendre ' + k.titre, disabled: i === choix.length - 1 ? 'disabled' : null, onclick: function () { bouger(i, 1); } }),
          h('button.pb.x', { type: 'button', text: '×', title: 'Retirer', 'aria-label': 'Retirer ' + k.titre, onclick: function () { choix.splice(i, 1); dessiner(); } })
        ]);
      })) : h('p.doux', { text: 'Rien pour l\'instant : ajoutez un indicateur plus bas.' }));
      var reste = KPI.filter(function (k) { return choix.indexOf(k.cle) < 0 && kpiVisible(k); }), groupes = [];
      reste.forEach(function (k) { if (groupes.indexOf(k.groupe) < 0) groupes.push(k.groupe); });
      if (reste.length) corps.appendChild(h('h3', { text: 'Ajouter' }));
      groupes.forEach(function (g) {
        corps.appendChild(h('div.perso-g', { text: g }));
        corps.appendChild(h('div.perso-l', reste.filter(function (k) { return k.groupe === g; }).map(function (k) {
          return h('div.perso-r', [h('span.nm', [h('span', { text: k.titre }), h('small', { text: k.aide })]),
            h('button.pb.plus', { type: 'button', text: '+ Ajouter', 'aria-label': 'Ajouter ' + k.titre, onclick: function () {
              if (choix.length >= KPI_MAX) { AMX.toast('Maximum ' + KPI_MAX + ' : retirez-en un d\'abord.', 'attention'); return; }
              choix.push(k.cle); dessiner();
            } })]);
        })));
      });
    }
    dessiner();
    AMX.modale({ titre: 'Votre accueil', corps: corps, classe: 'perso-voile', boutons: [
      { texte: 'Accueil de mon métier', classe: 'fantome', action: function (fermer) { AMX.memo.ecrire(cleChoix(), null); fermer(); self.rendre(); } },
      { texte: 'Enregistrer', classe: 'primaire', action: function (fermer) { AMX.memo.ecrire(cleChoix(), choix.slice()); fermer(); self.rendre(); } }
    ] });
  };
  function injecterCssPerso() {
    if (document.getElementById('css-accueil-perso')) return;
    var s = document.createElement('style'); s.id = 'css-accueil-perso';
    s.textContent = [
      '.acc2-tete.avec-btn { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px 20px; flex-wrap: wrap; }',
      '.acc2-btns { display: flex; gap: 10px; flex-wrap: wrap; }',
      '.acc2-btn { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border: 1px solid var(--ligne); border-radius: 14px; background: var(--carte); color: var(--encre); font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }',
      '.acc2-btn:hover { border-color: var(--vert); } .acc2-btn .ic { display: inline-flex; }',
      '.acc2-btn .nb { min-width: 26px; padding: 2px 8px; border-radius: 13px; background: #E8ECF1; text-align: center; font-size: 14px; font-weight: 700; }',
      '.acc2-btn.presse .nb { background: #C62828; color: #fff; } .acc2-btn.ouvert { border-color: var(--vert); background: var(--vert-clair); }',
      '.acc2-plein.haut { margin: 0 0 16px; }',
      '.acc2-ajout { min-height: 140px; border: 2px dashed var(--ligne); border-radius: 20px; background: none; font: inherit; font-size: 16px; font-weight: 600; color: var(--vert-fonce); cursor: pointer; }',
      '.perso h3 { margin: 18px 0 8px; font-size: 16px; } .perso select { width: 100%; min-height: 44px; font-size: 15px; }',
      '.perso-g { margin: 12px 0 4px; font-size: 13px; font-weight: 700; color: var(--encre-3); }',
      '.perso-l { border: 1px solid var(--ligne); border-radius: 12px; overflow: hidden; }',
      '.perso-r { display: flex; align-items: center; gap: 8px; min-height: 50px; padding: 6px 8px 6px 14px; border-top: 1px solid var(--ligne); } .perso-r:first-child { border-top: 0; }',
      '.perso-r .nm { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; } .perso-r small { display: block; font-size: 13px; font-weight: 400; color: var(--encre-3); }',
      '.pb { min-width: 38px; min-height: 38px; border: 1px solid var(--ligne); border-radius: 10px; background: var(--carte); color: var(--encre); font: inherit; font-size: 16px; cursor: pointer; } .pb:disabled { opacity: .3; cursor: default; }',
      '.pb.x { color: #C62828; } .pb.plus { padding: 0 12px; font-size: 14px; font-weight: 600; color: var(--vert-fonce); white-space: nowrap; }',
      '@media (max-width: 640px) { .acc2-btns { width: 100%; } .acc2-btn { flex: 1; justify-content: center; padding: 0 10px; } }'
    ].join('\n');
    document.head.appendChild(s);
  }
  /* 14 déc. (v611, Maxime : « les tableaux doivent suivre la concession ») : une concession choisie en haut → seulement elle. */
  function ciesVues(cie) { var l = ciesTdb(); return cie && l.indexOf(cie) >= 0 ? [cie] : l; }
  Accueil.prototype.tuileVentes = function (cie) {
    var m = moisTdb(), auj = jourLocal(), cies = ciesVues(cie);
    var reps = cies.map(function (c) { var g = TDB.ventes[c + '|' + m]; return g ? g.rep : null; });
    var xs = reps.map(function (r) { return r ? chiffresVentes([r], m, auj) : null; });
    var tous = reps.filter(Boolean), g = tous.length === reps.length && tous.length ? chiffresVentes(tous, m, auj) : null;
    var max = 1; xs.forEach(function (x) { if (x) max = Math.max(max, x.neuf.vendues + x.usage.vendues); });
    if (cies.length === 1) {   /* une seule concession : barres Neuf / Usagé / Wholesale */
      var x1 = xs[0], lignes = x1 ? [['Neuf', x1.neuf.vendues, 'bn'], ['Usagé', x1.usage.vendues, 'bu'], ['Wholesale', x1.wholesale.vendues, 'bw']] : [];
      var mx = 1; lignes.forEach(function (l) { mx = Math.max(mx, l[1]); });
      return h('a.acc-tdb-grande', { href: AMX.lien('ventes', 'liste', { cie: cies[0] }) }, [
        h('span.t', { text: 'Ventes du mois — ' + (NOMS_TDB[cies[0]] || cies[0]) }),
        h('span.gv', [h('span.v', { text: x1 ? fmtN(x1.neuf.vendues + x1.usage.vendues) : '…' }),
          h('span.s', { text: x1 ? fmtN(x1.neuf.livrees + x1.usage.livrees) + ' livrées · RDR ' + (x1.rdr === null ? '—' : fmtN(x1.rdr)) : 'chargement…' })]),
        h('span.barres', lignes.map(function (l) {
          var piste = h('span.piste'), b = h('span.' + l[2]); b.style.width = (l[1] / mx * 100) + '%'; piste.appendChild(b);
          return h('span.br', [h('span.nm', { text: l[0] }), piste, h('span.tt', { text: fmtN(l[1]) })]);
        }))
      ]);
    }
    return h('a.acc-tdb-grande', { href: AMX.lien('ventes', 'liste') }, [
      h('span.t', { text: 'Ventes du mois' }),
      h('span.gv', [h('span.v', { text: g ? fmtN(g.neuf.vendues + g.usage.vendues) : '…' }),
        h('span.s', { text: g ? fmtN(g.neuf.vendues) + ' neuf · ' + fmtN(g.usage.vendues) + ' usagé · ' + fmtN(g.wholesale.vendues) + ' wholesale' : 'chargement des 5 concessions…' })]),
      h('span.barres', cies.map(function (c, i) {
        var x = xs[i], n = x ? x.neuf.vendues : 0, u = x ? x.usage.vendues : 0;
        var piste = h('span.piste'), bn = h('span.bn'), bu = h('span.bu');
        bn.style.width = (n / max * 100) + '%'; bu.style.width = (u / max * 100) + '%';
        piste.appendChild(bn); piste.appendChild(bu);
        return h('span.br', [h('span.nm', { text: NOMS_TDB[c] || c }), piste, h('span.tt', { text: x ? fmtN(n + u) : '…' })]);
      })),
      h('span.leg', [h('span', [h('i.ln'), document.createTextNode('Neuf')]), h('span', [h('i.lu'), document.createTextNode('Usagé')])])
    ]);
  };
  function injecterCssTdb() {
    if (document.getElementById('css-accueil-tdb3')) return;
    var s = document.createElement('style'); s.id = 'css-accueil-tdb3';
    s.textContent = [
      '.acc-tdb { margin: 6px 0 18px; }',
      '.acc-tdb-grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 12px; }',
      '.acc-tdb-tuile { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 16px 18px 16px 20px; min-height: 118px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 14px; box-shadow: var(--ombre); color: var(--encre); text-decoration: none; overflow: hidden; transition: transform .12s, box-shadow .12s; }',
      '.acc-tdb-tuile::before { content: none; }',
      '.acc-tdb-grille { grid-auto-flow: dense; gap: 14px; } .acc-tdb-tuile { border-radius: 20px; box-shadow: none; padding: 18px 20px; min-height: 140px; }',
      '.acc-tdb-tuile .s { margin-top: auto; }',
      '.acc-tdb-tuile.ambre, .acc-tdb-tuile.fort.ambre { background: #FEF6E7; border-color: #F6DEA8; } .acc-tdb-tuile.ambre .v { color: var(--ambre); }',
      '.acc-tdb-tuile.rouge { background: #FEF3F2; border-color: #F9C7C2; } .acc-tdb-tuile.rouge .v { color: var(--rouge); }',
      '.acc-tdb-grande { grid-column: span 2; grid-row: span 2; display: flex; flex-direction: column; gap: 14px; padding: 22px 24px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 20px; color: var(--encre); text-decoration: none; min-width: 0; }',
      '.acc-tdb-grande:hover { text-decoration: none; border-color: var(--ligne-forte); }',
      '.acc-tdb-grande .t { font-size: 15px; font-weight: 700; color: var(--encre-2); }',
      '.acc-tdb-grande .gv { display: flex; align-items: baseline; gap: 14px; flex-wrap: wrap; } .acc-tdb-grande .v { font-size: 76px; font-weight: 800; line-height: 1; letter-spacing: -.03em; font-variant-numeric: tabular-nums; } .acc-tdb-grande .s { font-size: 15px; color: var(--encre-3); }',
      '.acc-tdb-grande .barres { display: flex; flex-direction: column; gap: 10px; margin-top: auto; } .acc-tdb-grande .br { display: grid; grid-template-columns: 140px minmax(0, 1fr) 44px; align-items: center; gap: 12px; font-size: 14px; }',
      '.acc-tdb-grande .nm { color: var(--encre-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .acc-tdb-grande .piste { height: 12px; border-radius: 6px; background: var(--gris-bg); display: flex; overflow: hidden; } .acc-tdb-grande .bn { background: var(--vert); } .acc-tdb-grande .bu { background: var(--bleu); } .acc-tdb-grande .bw { background: var(--gris); }',
      '.acc-tdb-grande .tt { text-align: right; font-weight: 800; font-variant-numeric: tabular-nums; } .acc-tdb-grande .leg { display: flex; gap: 16px; font-size: 12px; color: var(--encre-3); } .acc-tdb-grande .leg i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; } .acc-tdb-grande .leg .ln { background: var(--vert); } .acc-tdb-grande .leg .lu { background: var(--bleu); }',
      '.acc-tdb-ventes { margin-top: 14px; border-radius: 20px; box-shadow: none; }',
      '@media (max-width: 600px) { .acc-tdb-grande { grid-column: 1 / -1; grid-row: auto; } .acc-tdb-grande .v { font-size: 56px; } .acc-tdb-grande .br { grid-template-columns: 100px minmax(0, 1fr) 36px; } }',
      '.acc-tdb-tuile:hover { transform: translateY(-2px); box-shadow: 0 8px 22px rgba(0,0,0,.08); }',
      '.acc-tdb-tuile .t { font-size: 15px; font-weight: 700; color: var(--encre-2); }',
      '.acc-tdb-tuile .v { font-size: 38px; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }',
      '.acc-tdb-tuile .v.attente { color: var(--encre-3); }',
      '.acc-tdb-tuile .s { font-size: 13px; color: var(--encre-3); }',
      '.acc-tdb-tuile.vert::before { background: var(--vert); } .acc-tdb-tuile.rouge::before { background: var(--rouge); } .acc-tdb-tuile.ambre::before { background: var(--ambre, #D99A00); }',
      '.acc-tdb-tuile.fort.rouge { background: #FDECEC; border-color: #F3B6B6; } .acc-tdb-tuile.fort.rouge .v { color: var(--rouge); }',
      '.acc-tdb-tuile.fort.vert { background: #E8F6EE; border-color: #B7E2C6; } .acc-tdb-tuile.fort.vert .v { color: var(--vert); }',
      '.acc2-plein { max-width: none; }',
      '.acc-tdb-ventes { margin-bottom: 14px; padding: 14px 16px; } .acc-tdbv-tete { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; } .acc-tdbv-tete h2 { font-size: 18px; margin: 0; } .acc-tdbv-tete .doux { font-size: 12px; }',
      '.acc-tdbv-defile { overflow-x: auto; } .acc-tdbv { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }',
      '.acc-tdbv th, .acc-tdbv td { padding: 6px 10px; border-bottom: 1px solid var(--ligne); white-space: nowrap; } .acc-tdbv thead th { font-size: 14px; color: var(--encre-2); border-bottom: 2px solid var(--ligne-forte); } .acc-tdbv thead th a { color: inherit; }',
      '.acc-tdbv tbody th { text-align: left; font-weight: 600; font-size: 14px; color: var(--encre-2); } .acc-tdbv td { text-align: right; font-size: 15px; }',
      '.acc-tdbv tr.fort td { font-size: 22px; font-weight: 800; } .acc-tdbv tr.sep th, .acc-tdbv tr.sep td { border-top: 2px solid var(--ligne-forte); }',
      '.acc-tdbv .total { background: #F3F5F7; font-weight: 800; }',
      '.acc-tdb-tuile .dbl { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 2px; } .acc-tdb-tuile .dbl-c { display: flex; flex-direction: column; } .acc-tdb-tuile .dl { font-size: 12px; font-weight: 700; color: var(--encre-3); text-transform: uppercase; letter-spacing: .04em; } .acc-tdb-tuile .dv { font-size: 21px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.2; white-space: nowrap; }',
      '@media (max-width: 600px) { .acc-tdb-grille { grid-template-columns: 1fr 1fr; gap: 8px; } .acc-tdb-tuile { min-height: 100px; padding: 12px 12px 12px 16px; } .acc-tdb-tuile .v { font-size: 28px; } .acc-tdb-tuile .t { font-size: 13px; } }'
    ].join('\n');
    document.head.appendChild(s);
  }

  var ETOILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/></svg>';
  var ETOILE_PLEINE = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/></svg>';

  AMX.section('accueil', {
    titre: 'Accueil', icone: 'accueil', ordre: 1,
    monter: function (conteneur, ctx) {
      /* 11 nov. : le rôle « Location BMW seulement » n'a pas d'Accueil : le logo et « Accueil » mènent au calculateur. */
      if (AMX.locationBmw && AMX.locationBmw.seul && AMX.locationBmw.seul()) { setTimeout(function () { AMX.aller('inventaire', 'locbmw'); }, 0); return { demonter: function () {} }; }
      return new Accueil(conteneur, ctx);
    }
  });
})();
