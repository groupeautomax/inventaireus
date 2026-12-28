/* =====================================================================================================
   exportation-us.js — Inventaire › Occasion › Exportation É.-U. (2 déc. 2026)

   Les loads des véhicules vendus aux États-Unis (ce que fait Marie-Émilie Fournier ; Julien Paquette et Mathieu Primeau
   aussi). Maxime : « on part des véhicules en stock avec les photos en les choisissant pour créer un load, on doit pouvoir
   suivre les loads et ça doit être bien incorporé dans ScanAutomax ».
   - Données : ExportationUS.gs — GET ?exuLoads=1, ?exuDoc=1, ?exuExcel=LD-… ; POST exuCreer, exuModifier, exuDoc,
     exuDocRetirer, exuCourriel, exuPhotos, exuFrontiere, exuAnnuler, exuDecoder, exuReglages.
   - Pages (paramètre ?voir= ; « vue » est réservé par la tuile) : la liste des loads, « nouvelle » (choisir les véhicules
     en stock, avec leurs photos), et une load (?id=LD-101) avec sa ligne d'avancement et la prochaine étape en gros.
   - Aucun courriel ne part tout seul : chaque envoi passe par un aperçu et un clic.
   - Ailleurs dans ScanAutomax : AMX.exportUS.loadDe(vin) (puce et bloc du panneau Occasion), compteur de la tuile,
     ligne de l'Accueil (AMX.exportUS.aFaire()).
   ===================================================================================================== */
(function () {
  'use strict';
  var h = AMX.h;

  var CSS = [
    '.exu-page { display: flex; flex-direction: column; gap: 14px; }',
    '.exu-filtres { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }',
    '.exu-filtres .saisie.recherche { flex: 1 1 260px; max-width: 460px; }',
    '.exu-chiffres { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }',
    '.exu-chiffre { border: 1px solid var(--ligne); background: var(--carte); border-radius: 12px; padding: 12px 14px; text-align: left; font: inherit; cursor: pointer; color: var(--encre); }',
    '.exu-chiffre:hover { border-color: var(--encre-4); } .exu-chiffre.actif { border-color: var(--vert-fonce); box-shadow: 0 0 0 2px var(--vert-clair); }',
    '.exu-chiffre b { display: block; font-size: 26px; line-height: 1.1; font-variant-numeric: tabular-nums; } .exu-chiffre span { font-size: 13px; color: var(--encre-3); }',
    '.exu-chiffre.ambre b { color: var(--ambre); } .exu-chiffre.vert b { color: var(--vert-fonce); }',
    '.exu-loads { display: flex; flex-direction: column; gap: 8px; }',
    '.exu-load { display: grid; grid-template-columns: minmax(150px, 1.1fr) minmax(220px, 2fr) minmax(160px, 1fr); gap: 14px; align-items: center; border: 1px solid var(--ligne); background: var(--carte); border-radius: 12px; padding: 12px 14px; cursor: pointer; text-align: left; font: inherit; color: var(--encre); width: 100%; }',
    '.exu-load:hover { border-color: var(--encre-4); } .exu-load.annulee { opacity: .55; }',
    '.exu-load .id { font-weight: 800; font-size: 16px; } .exu-load .s { display: block; color: var(--encre-3); font-size: 13px; margin-top: 2px; }',
    '.exu-load .etape { font-weight: 700; font-size: 14px; } .exu-load .etape.fini { color: var(--vert-fonce); }',
    '.exu-puce { display: inline-block; border-radius: 999px; padding: 2px 9px; font-size: 12px; font-weight: 700; margin: 0 4px 3px 0; white-space: nowrap; background: var(--gris-bg); color: var(--encre-2); }',
    '.exu-puce.dent { background: var(--bleu-bg); color: var(--bleu); } .exu-puce.direct { background: var(--violet-bg); color: var(--violet); }',
    '.exu-puce.ambre { background: var(--ambre-bg); color: var(--ambre); } .exu-puce.ok { background: var(--vert-clair); color: var(--vert-fonce); } .exu-puce.rouge { background: var(--rouge-bg); color: var(--rouge); }',
    '.exu-vide { padding: 26px; text-align: center; color: var(--encre-3); border: 1px dashed var(--ligne); border-radius: 12px; }',
    '.exu-ph4 { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; } .exu-ph4-etat { font-weight: 700; }',
    '.exu-ph4-t { position: relative; padding: 0; border: 3px solid var(--ligne); border-radius: 12px; overflow: hidden; background: var(--gris-bg); cursor: pointer; aspect-ratio: 4 / 3; }',
    '.exu-ph4-t img { width: 100%; height: 100%; object-fit: cover; display: block; } .exu-ph4-t.choisie { border-color: var(--vert-fonce); box-shadow: 0 0 0 3px var(--vert-clair); }',
    '.exu-ph4-t span { position: absolute; left: 0; right: 0; bottom: 0; padding: 5px 8px; font-size: 13px; font-weight: 700; color: #fff; background: rgba(20, 26, 31, .78); } .exu-ph4-t.choisie span { background: var(--vert-fonce); } .exu-ph4-t span[hidden] { display: none; }',
    /* Nouvelle load : grille de véhicules avec photo */
    '.exu-groupe { grid-column: 1 / -1; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 10px; padding: 10px 14px; border-radius: 12px; background: var(--fond-2, #F4F6F8); font-size: 15px; }',
    '.exu-groupe b { font-size: 16px; } .exu-groupe span { color: var(--encre-3); } .exu-groupe .btn { margin-left: auto; }',
    '.exu-groupe.load { background: #E8F1FB; }',
    '.exu-grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; padding-bottom: 90px; }',
    '.exu-carte { position: relative; border: 2px solid var(--ligne); background: var(--carte); border-radius: 14px; overflow: hidden; cursor: pointer; text-align: left; font: inherit; color: var(--encre); padding: 0; display: flex; flex-direction: column; }',
    '.exu-carte:hover { border-color: var(--encre-4); } .exu-carte.choisie { border-color: var(--vert-fonce); box-shadow: 0 0 0 3px var(--vert-clair); }',
    '.exu-carte.prise { opacity: .5; cursor: not-allowed; }',
    '.exu-carte .ph { aspect-ratio: 4 / 3; background: var(--gris-bg); display: flex; align-items: center; justify-content: center; overflow: hidden; }',
    '.exu-carte .ph img { width: 100%; height: 100%; object-fit: cover; display: block; } .exu-carte .ph .sans { color: var(--encre-3); font-size: 13px; }',
    '.exu-carte .coche { position: absolute; top: 10px; left: 10px; width: 28px; height: 28px; border-radius: 50%; background: rgba(255,255,255,.92); border: 2px solid var(--encre-4); display: flex; align-items: center; justify-content: center; font-weight: 900; color: #fff; }',
    '.exu-carte.choisie .coche { background: var(--vert-fonce); border-color: var(--vert-fonce); }',
    '.exu-carte .nbph { position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,.6); color: #fff; font-size: 12px; font-weight: 700; border-radius: 999px; padding: 2px 8px; }',
    '.exu-carte .tx { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 3px; } .exu-carte .tx b { font-size: 15px; } .exu-carte .tx .s { color: var(--encre-3); font-size: 12.5px; }',
    '.exu-etq { margin-top: 4px; font-size: 13px; font-weight: 700; color: var(--bleu); text-decoration: underline; cursor: pointer; }',
    '.exu-etq.ok { color: var(--vert-fonce); text-decoration: none; } .exu-etq.sans { color: var(--ambre); text-decoration: none; } .exu-etq.lit { color: var(--encre-3); text-decoration: none; cursor: progress; }',
    '.exu-carte .tx .mono, .exu-mono { font-family: var(--mono); font-size: 12px; }',
    '.exu-barre-bas { position: sticky; bottom: 0; z-index: 5; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; background: var(--carte); border: 1px solid var(--ligne); border-radius: 14px; padding: 12px 80px 12px 14px; box-shadow: 0 -4px 18px rgba(0,0,0,.08); margin-top: -76px; }',
    '.exu-barre-bas .n { font-weight: 800; font-size: 16px; margin-right: auto; }',
    '.exu-barre-bas select.saisie { width: auto; min-width: 170px; flex: 0 1 220px; }',
    '@media (max-width: 640px) { .exu-barre-bas { padding: 10px 66px 10px 10px; gap: 8px; } .exu-barre-bas .n { width: 100%; font-size: 15px; } .exu-barre-bas select.saisie { flex: 1 1 140px; min-width: 0; } }',
    /* Fiche d'une load */
    '.exu-tete { display: flex; gap: 12px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }',
    '.exu-tete h2 { margin: 0; font-size: 22px; } .exu-tete p { margin: 2px 0 0; color: var(--encre-3); font-size: 14px; }',
    '.exu-prochaine { border: 2px solid var(--vert-fonce); background: var(--vert-clair); border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; }',
    '.exu-prochaine.fini { border-color: var(--ligne); background: var(--carte); }',
    '.exu-prochaine h3 { margin: 0; font-size: 18px; } .exu-prochaine p { margin: 0; color: var(--encre-2); font-size: 14px; }',
    '.exu-prochaine .champs { display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end; } .exu-prochaine .champs label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 700; color: var(--encre-2); }',
    '.exu-section { border: 1px solid var(--ligne); background: var(--carte); border-radius: 14px; padding: 14px 16px; }',
    '.exu-section > h3 { margin: 0 0 10px; font-size: 15px; display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; }',
    '.exu-grille-champs { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }',
    '.exu-grille-champs label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 700; color: var(--encre-2); }',
    '.exu-vehs { display: flex; flex-direction: column; gap: 12px; }',
    '.exu-veh { border: 1px solid var(--ligne); border-radius: 12px; padding: 12px; display: grid; grid-template-columns: 120px 1fr; gap: 12px; }',
    '.exu-veh .ph { width: 120px; height: 90px; border-radius: 10px; overflow: hidden; background: var(--gris-bg); } .exu-veh .ph .pv-mini { width: 120px; height: 90px; }',
    '.exu-veh .nom { font-weight: 800; font-size: 15px; } .exu-veh .s { color: var(--encre-3); font-size: 12.5px; }',
    '.exu-veh .champs { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 8px; margin-top: 8px; }',
    '.exu-veh .champs label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; font-weight: 700; color: var(--encre-2); }',
    '.exu-veh .champs .saisie { padding: 6px 8px; font-size: 13px; }',
    '.exu-docs { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; align-items: center; }',
    '.exu-etiq { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: var(--gris-bg, #f3f4f6); font-size: 14px; }',
    '.exu-etiq.vert { background: var(--vert-clair, #e6f4ec); color: var(--vert-fonce, #0b5d2f); }',
    '.exu-etiq.ambre { background: #fff4e0; color: #7a4b00; }',
    '.exu-doc { display: inline-flex; gap: 6px; align-items: center; border: 1px solid var(--ligne); border-radius: 10px; padding: 5px 8px; font-size: 13px; }',
    '.exu-doc.ok { border-color: var(--vert); background: var(--vert-clair); } .exu-doc.manque { border-color: var(--ambre-bg); background: #FFF8EC; }',
    '.exu-doc b { font-family: var(--mono); font-size: 12px; } .exu-doc label { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; color: var(--encre-2); }',
    '.exu-doc .src { font-size: 11.5px; color: var(--vert-fonce); font-weight: 700; }',
    '.exu-auto { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; border: 1px solid var(--ligne); background: var(--carte); border-radius: 12px; padding: 10px 14px; font-size: 13.5px; }',
    '.exu-auto .adr { font-family: var(--mono); font-weight: 700; } .exu-auto .s { color: var(--encre-3); flex: 1 1 260px; }',
    '.exu-verifier { border: 1px solid var(--ambre-bg); background: #FFF8EC; border-radius: 10px; padding: 8px 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 13.5px; }',
    '.exu-texte { width: 100%; min-height: 120px; font-family: var(--mono); font-size: 12px; white-space: pre; }',
    '.exu-apercu dl { display: grid; grid-template-columns: 90px 1fr; gap: 4px 10px; margin: 0 0 10px; font-size: 13px; } .exu-apercu dt { color: var(--encre-3); } .exu-apercu dd { margin: 0; word-break: break-word; }',
    '.exu-apercu pre { background: var(--carte-2); border: 1px solid var(--ligne); border-radius: 10px; padding: 10px; max-height: 300px; overflow: auto; font-size: 12px; white-space: pre-wrap; }',
    '.exu-journal { font-size: 13px; color: var(--encre-2); display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow: auto; } .exu-journal .d { color: var(--encre-3); margin-right: 6px; }',
    '.exu-bloc-inv { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 13px; }',
    '@media (max-width: 760px) { .exu-load { grid-template-columns: 1fr; } .exu-veh { grid-template-columns: 1fr; } .exu-veh .ph, .exu-veh .ph .pv-mini { width: 100%; height: 160px; } }'
  ].join('\n');
  function css() { if (!document.getElementById('css-exportation-us')) { var st = document.createElement('style'); st.id = 'css-exportation-us'; st.textContent = CSS; document.head.appendChild(st); } }

  var IMPORTATEURS = { DENT: 'Mr Dent', DIRECT: 'Direct Imported' };
  var ETAPE_TEXTE = {
    documents: 'Documents à numériser', paps: 'Demander le PAPS', papsRecu: 'En attente du PAPS',
    frontiere: 'À passer la frontière', originaux: 'Originaux à envoyer (LAZR)', '': 'Terminée'
  };
  var NOMS_CIE = { STM: 'Ste Marie', HAWKS: 'Hawkesbury', BMW: 'BMW Sherbrooke', VW: 'VW Brossard', HYUNDAI: 'Hyundai Longueuil' };
  function nomCie(c) { return (AMX.COMPAGNIES_TOUTES && AMX.COMPAGNIES_TOUTES[c]) || NOMS_CIE[c] || c || ''; }
  function jour(s) { s = String(s || ''); return s ? (AMX.fmtDate ? AMX.fmtDate(s) : s.slice(0, 10)) : ''; }
  function nb(n) { return AMX.fmtNombre ? AMX.fmtNombre(n) : String(n); }
  function argent(n) { return n === null || n === undefined || n === '' ? '' : (AMX.fmtArgent ? AMX.fmtArgent(n) : n + ' $'); }

  /* ------------------------------------------------------------------------------------ droits et données */
  function peutVoir() {
    var s = AMX.session || {}, p = s.perms || {};
    if (s.role === 'inactif') return false;
    if (p.exportUS === true) return true;
    if (s.role === 'proprietaire') return true;
    if (p.exportUS === false) return false;
    return s.role === 'admin';
  }

  var cache = { rep: null, le: 0, enCours: null };
  function charger(force) {
    if (!peutVoir()) return Promise.reject(new Error('Réservé aux personnes qui font les loads.'));
    var duree = AMX.dureeCopie ? AMX.dureeCopie(60000) : 60000;
    if (!force && cache.rep && Date.now() - cache.le < duree) return Promise.resolve(cache.rep);
    if (cache.enCours && !force) return cache.enCours;
    var p = AMX.get({ exuLoads: 1 }, { delai: 60000 }).then(function (d) {
      cache.enCours = null;
      if (!d || !d.exuLoads || !Array.isArray(d.loads)) throw new Error('Le script n\'est pas à jour (ExportationUS.gs) : il faut le déployer.');
      cache.rep = d; cache.le = Date.now();
      document.dispatchEvent(new CustomEvent('amx:exportUS'));
      return d;
    }, function (e) { cache.enCours = null; throw e; });
    cache.enCours = p;
    return p;
  }
  function poserLoad(l) {
    if (!cache.rep || !l) return;
    var i = cache.rep.loads.findIndex(function (x) { return x.id === l.id; });
    if (i >= 0) cache.rep.loads[i] = l; else cache.rep.loads.unshift(l);
    document.dispatchEvent(new CustomEvent('amx:exportUS'));
  }
  var ETQ_EN_COURS = {};
  /* 18 déc. (Maxime : « ça prend une éternité pour voir les photos » ; Mathieu et Julien) : les véhicules à exporter ne sont pas
     sur le site de la concession, leurs photos viennent toutes de l'app. Avant, un appel au script par véhicule (4 à 6 s, 3 à la
     fois : 2 min 30 pour 83 véhicules). Maintenant UN appel (getPhotosByVins, Api.gs) pour toute la liste, gardé 10 min ; il remplit
     aussi la mémoire de la page (amx_photos_<NIV>) pour que les fiches et les loads s'ouvrent tout de suite. */
  var LOT_PHOTOS = { m: null, le: 0, p: null };
  function photosLot(vins) {
    var manque = vins.filter(function (v) { return !(LOT_PHOTOS.m && LOT_PHOTOS.m[v]); });
    if (!manque.length && Date.now() - LOT_PHOTOS.le < 600000) return Promise.resolve(LOT_PHOTOS.m);
    if (LOT_PHOTOS.p) return LOT_PHOTOS.p;
    LOT_PHOTOS.p = AMX.post({ action: 'getPhotosByVins', vins: vins.slice(0, 400) }, { delai: 90000 }).then(function (d) {
      LOT_PHOTOS.p = null; if (!d || !d.lot) return null;
      LOT_PHOTOS.m = Object.assign(LOT_PHOTOS.m || {}, d.lot); LOT_PHOTOS.le = Date.now();
      Object.keys(d.lot).forEach(function (v) { if (d.lot[v].length) try { sessionStorage.setItem('amx_photos_' + v, JSON.stringify({ t: Date.now(), p: d.lot[v] })); } catch (e) {} });
      return LOT_PHOTOS.m;
    }, function () { LOT_PHOTOS.p = null; return null; });
    return LOT_PHOTOS.p;
  }
  function premiereApp(l) { var x = l && l[0]; var u = x && (typeof x === 'string' ? x : x.url); return u ? (AMX.vignetteDrive ? AMX.vignetteDrive(u, 400) : u) : ''; }
  function post(corps, opts) {
    return AMX.post(corps, Object.assign({ delai: 120000, secours: false }, opts || {})).then(function (r) {
      if (r && r.vehicules && !r.load && !r.apercu) throw new Error('Le script n\'est pas à jour (ExportationUS.gs) : il faut le déployer.');
      if (!r || r.ok === false || r.refuse) { var e = new Error((r && r.erreur) || 'Refusé.'); e.code = r && r.code; throw e; }
      if (r.load) poserLoad(r.load);
      return r;
    });
  }
  /* 9 déc. : le nom d'un port de la frontière (« 0712Champlain Rouses Point » → « Lacolle (Champlain) »). */
  function nomPort(p, rep) {
    var n = rep && rep.listes && rep.listes.portsNoms && rep.listes.portsNoms[String(p || '').trim()];
    return n || String(p || '').replace(/^\d{4}/, '').trim();
  }
  /* 9 déc. : l'étiquette de la porte lue par Einstein sur les photos, véhicule par véhicule, tant qu'il en reste à lire. */
  var ETIQ_EN_COURS = {};
  function lireEtiquettes(id, vin, forcer) {
    var cle = id + '|' + (vin || '*');
    if (ETIQ_EN_COURS[cle]) return ETIQ_EN_COURS[cle];
    var total = { trouves: 0, sans: 0, erreurs: [] }, tours = 0;
    var tour = function () {
      tours++;
      return post({ action: 'exuEtiquette', id: id, vin: vin || '', forcer: !!forcer }, { delai: 300000 }).then(function (r) {
        total.trouves += r.trouves || 0; total.sans += r.sans || 0; total.erreurs = total.erreurs.concat(r.erreurs || []);
        if (r.reste > 0 && !vin && tours < 10 && (r.lus || 0) > 0) return tour();
        return total;
      });
    };
    var p = ETIQ_EN_COURS[cle] = tour().then(function (t) { delete ETIQ_EN_COURS[cle]; return t; }, function (e) { delete ETIQ_EN_COURS[cle]; throw e; });
    return p;
  }
  function etiquetteALire(v) {
    if (!v.etiquette) return true;
    if (!v.couleur && v.etiquette.couleur === undefined) return true;   /* 18 déc. : couleur pas encore demandée */
    if (v.etiquette.trouve) return false;
    var t = Date.parse(v.etiquette.le || ''); return !t || Date.now() - t > 6 * 3600000;
  }

  /* La load ouverte d'un véhicule (pas annulée, pas terminée). */
  function loadDe(vin) {
    if (!cache.rep) return null;
    vin = String(vin || '').toUpperCase();
    var l = cache.rep.loads.filter(function (x) { return x.etat !== 'annulee' && x.vehicules.some(function (v) { return v.vin === vin; }); });
    l.sort(function (a, b) { return (a.terminee ? 1 : 0) - (b.terminee ? 1 : 0) || String(b.creeLe).localeCompare(String(a.creeLe)); });
    return l[0] || null;
  }
  function enCours(l) { return l.etat !== 'annulee' && !l.terminee; }
  function voitCie(l, cie) { return !cie || l.compagnies.indexOf(cie) >= 0; }
  /* Pour l'Accueil et la tuile : les loads qui attendent un geste. */
  function aFaire(cie) {
    if (!cache.rep) return null;
    var l = cache.rep.loads.filter(function (x) { return enCours(x) && voitCie(x, cie); });
    return { n: l.length, documents: l.filter(function (x) { return x.courante === 'documents'; }).length, paps: l.filter(function (x) { return x.courante === 'paps'; }).length, frontiere: l.filter(function (x) { return x.courante === 'frontiere'; }).length, originaux: l.filter(function (x) { return x.courante === 'originaux'; }).length };
  }
  function compteur() {
    var cie = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
    var a = aFaire(cie); return a && a.n ? a.n : '';
  }

  function lireFichier(f) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result)); }; r.onerror = function () { rej(new Error('Lecture du fichier impossible.')); }; r.readAsDataURL(f); }); }
  function mimeDe(f) {
    var t = String(f.type || '').toLowerCase();
    if (t) return t === 'image/jpg' ? 'image/jpeg' : t;
    if (/\.pdf$/i.test(f.name)) return 'application/pdf';
    if (/\.heic$/i.test(f.name)) return 'image/heic';
    return '';
  }

  AMX.section('exportus', {
    titre: 'Exportation É.-U.', icone: 'voiture', ordre: 13,
    visible: function () { return peutVoir(); },
    monter: function (conteneur, ctx) { return new VueExport(conteneur, ctx); }
  });
  AMX.exportUS = { peutVoir: peutVoir, charger: charger, enCache: function () { return cache.rep; }, loadDe: loadDe, aFaire: aFaire, compteur: compteur, bloc: blocInventaire, puce: puceInventaire, vider: function () { cache = { rep: null, le: 0, enCours: null }; } };

  /* ------------------------------------------------------------------------------------ page */
  function voirDe(p) { return p.id ? 'load' : (p.voir === 'nouvelle' ? 'nouvelle' : 'liste'); }

  function VueExport(conteneur, ctx) {
    css();
    var self = this, p = (ctx && ctx.params) || {};
    this.conteneur = conteneur; this.detruit = false;
    this.compagnie = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
    this.voir = voirDe(p); this.id = p.id || '';
    this.filtre = 'encours'; this.q = ''; this.etape = '';
    this.choix = {}; this.impChoix = ''; this.qVeh = ''; this.impFiltre = '';
    AMX.vider(conteneur);
    conteneur = h('div.page.exu-pagewrap'); this.conteneur.appendChild(conteneur);
    this.btnRafraichir = h('button.btn', { type: 'button', text: 'Rafraîchir', onclick: function () { self.charger(true); } });
    this.btnReglages = h('button.btn', { type: 'button', text: 'Réglages', onclick: function () { self.reglages(); } });
    this.btnNouvelle = h('button.btn.primaire', { type: 'button', text: '+ Nouvelle load', onclick: function () { self.aller({ voir: 'nouvelle' }); } });
    this.elSous = h('p', { text: 'Les véhicules vendus aux États-Unis : bâtir la load, demander le PAPS, suivre jusqu\'aux originaux.' });
    conteneur.appendChild(h('div.entete-page', [
      h('div', [h('h1', 'Exportation É.-U.'), this.elSous]),
      h('div.actions', AMX.actionsEntete([this.btnRafraichir, this.btnReglages, this.btnNouvelle], [this.btnNouvelle]))
    ]));
    this.elCies = h('div.barre-cies'); conteneur.appendChild(this.elCies);
    this.elCorps = h('div.exu-page'); conteneur.appendChild(this.elCorps);
    this.surCie = function (e) { self.compagnie = (e.detail && e.detail.compagnie) || ''; self.rendre(); };
    document.addEventListener('amx:compagnie', this.surCie);
    if (cache.rep) { this.rep = cache.rep; this.rendre(); } else this.elCorps.appendChild(AMX.chargeur('Exportation É.-U.'));
    this.charger(false);
  }
  VueExport.prototype.demonter = function () { this.detruit = true; document.removeEventListener('amx:compagnie', this.surCie); };
  VueExport.prototype.naviguer = function (ctx) {
    var p = (ctx && ctx.params) || {}, v = voirDe(p);
    if (v !== this.voir || (p.id || '') !== this.id) { this.voir = v; this.id = p.id || ''; this.rendre(); window.scrollTo(0, 0); }
  };
  VueExport.prototype.aller = function (params) {
    var cible = AMX.lienIci(params || {});
    if (location.hash === cible) { this.naviguer({ params: params || {} }); return; }
    location.hash = cible;
    var self = this; setTimeout(function () { if (!self.detruit && (voirDe(params || {}) !== self.voir || ((params && params.id) || '') !== self.id)) self.naviguer({ params: params || {} }); }, 60);
  };
  VueExport.prototype.charger = function (force) {
    var self = this;
    charger(force).then(function (d) {
      if (self.detruit) return;
      self.rep = d; self.erreur = ''; self.rendre(); if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre();
      if (force) AMX.toast('Loads à jour', 'ok');
    }, function (e) {
      if (self.detruit) return;
      self.erreur = e.message || String(e); self.rendre();
    });
  };
  VueExport.prototype.rendre = function () {
    var self = this;
    if (cache.rep) this.rep = cache.rep;   /* toujours la dernière lecture (une écriture la corrige en place) */
    this.btnReglages.style.display = (this.rep && this.rep.peutRegler) ? '' : 'none';
    this.btnNouvelle.style.display = this.voir === 'nouvelle' ? 'none' : '';
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: this.compagnie, onchange: function (c) { self.compagnie = c; if (AMX.choisirCompagnie) AMX.choisirCompagnie(c); self.rendre(); } });
    AMX.vider(this.elCorps);
    if (!this.rep) {
      this.elCorps.appendChild(this.erreur ? h('div.exu-vide', { text: this.erreur }) : AMX.chargeur('Exportation É.-U.'));
      return;
    }
    if (this.erreur) this.elCorps.appendChild(h('p.doux', { text: 'Dernière lecture impossible : ' + this.erreur + ' (données gardées affichées).' }));
    if (this.voir === 'nouvelle') return this.rendreNouvelle();
    if (this.voir === 'load') return this.rendreLoad();
    return this.rendreListe();
  };

  /* ---------- la liste des loads ---------- */
  VueExport.prototype.loadsFiltrees = function (sauf) {
    var self = this, q = this.q;
    return this.rep.loads.filter(function (l) {
      if (!voitCie(l, self.compagnie)) return false;
      if (sauf !== 'filtre') {
        if (self.filtre === 'encours' && !enCours(l)) return false;
        if (self.filtre === 'terminees' && !(l.etat !== 'annulee' && l.terminee)) return false;
        if (self.filtre === 'annulees' && l.etat !== 'annulee') return false;
      }
      if (sauf !== 'etape' && self.etape && l.courante !== self.etape) return false;
      if (q) {
        var champs = [l.id, l.importateurNom, l.paps, l.ref, l.lazrSuivi, l.creeParNom].concat(l.vehicules.map(function (v) { return [v.vin, v.stock, v.marque, v.modele, v.annee].join(' '); }));
        if (AMX.correspond ? !AMX.correspond(champs, q) : champs.join(' ').toLowerCase().indexOf(q.toLowerCase()) < 0) return false;
      }
      return true;
    });
  };
  VueExport.prototype.rendreListe = function () {
    var self = this, c = this.elCorps;
    var seg = h('div.segment', [['encours', 'En cours'], ['terminees', 'Terminées'], ['annulees', 'Annulées'], ['toutes', 'Toutes']].map(function (x) {
      return h('button' + (self.filtre === x[0] ? '.actif' : ''), { type: 'button', text: x[1], onclick: function () { self.filtre = x[0]; self.etape = ''; self.rendre(); } });
    }));
    var rech = h('input.saisie.recherche', { type: 'search', placeholder: 'Chercher : LD-…, NIV, # stock, PAPS, modèle…', value: this.q });
    rech.addEventListener('input', AMX.debounce(function () { self.q = rech.value.trim(); self.rendreListeCorps(); }, 200));
    c.appendChild(h('div.exu-filtres', [seg, rech]));
    this.elListe = h('div'); c.appendChild(this.elListe);
    this.rendreListeCorps();
  };
  VueExport.prototype.rendreListeCorps = function () {
    var self = this, c = this.elListe; AMX.vider(c);
    var liste = this.loadsFiltrees();
    var base = this.loadsFiltrees('etape');
    var portee = h('div');
    var filtres = [];
    if (this.etape) filtres.push(ETAPE_TEXTE[this.etape]);
    if (this.q) filtres.push('« ' + this.q + ' »');
    AMX.porteeChiffres(portee, { n: liste.length, unite: ['load', 'loads'], contexte: [this.compagnie ? nomCie(this.compagnie) : 'Toutes les concessions', { encours: 'En cours', terminees: 'Terminées', annulees: 'Annulées', toutes: 'Toutes' }[this.filtre]], filtres: filtres, effacer: function () { self.etape = ''; self.q = ''; self.rendre(); } });
    c.appendChild(portee);
    var libres = (this.rep.candidats || []).filter(function (x) { return !x.load && (!self.compagnie || x.cie === self.compagnie); }).length;
    var nbEtape = function (e) { return base.filter(function (l) { return l.courante === e; }).length; };
    var chiffre = function (cle, n, texte, ton) {
      return h('button.exu-chiffre' + (ton ? '.' + ton : '') + (self.etape === cle ? '.actif' : ''), { type: 'button', onclick: function () { self.etape = self.etape === cle ? '' : cle; self.rendreListeCorps(); } }, [h('b', { text: nb(n) }), h('span', { text: texte })]);
    };
    c.appendChild(h('div.exu-chiffres', [
      h('button.exu-chiffre.vert', { type: 'button', onclick: function () { self.aller({ voir: 'nouvelle' }); } }, [h('b', { text: nb(libres) }), h('span', { text: 'Véhicules prêts à charger (registre É.-U.)' })]),
      chiffre('documents', nbEtape('documents'), 'Documents à numériser', nbEtape('documents') ? 'ambre' : ''),
      chiffre('paps', nbEtape('paps'), 'PAPS à demander', nbEtape('paps') ? 'ambre' : ''),
      chiffre('papsRecu', nbEtape('papsRecu'), 'En attente du PAPS'),
      chiffre('frontiere', nbEtape('frontiere'), 'À passer la frontière'),
      chiffre('originaux', nbEtape('originaux'), 'Originaux à envoyer (LAZR)', nbEtape('originaux') ? 'ambre' : '')
    ]));
    var carte = this.carteAuto(); if (carte) c.appendChild(carte);
    if (!liste.length) {
      c.appendChild(h('div.exu-vide', [h('p', { text: this.rep.loads.length ? 'Aucune load ne correspond.' : 'Aucune load encore.' }), h('button.btn.primaire', { type: 'button', text: '+ Nouvelle load', onclick: function () { self.aller({ voir: 'nouvelle' }); } })]));
      return;
    }
    c.appendChild(h('div.exu-loads', liste.map(function (l) { return self.ligneLoad(l); })));
  };
  VueExport.prototype.ligneLoad = function (l) {
    var self = this;
    var modeles = l.vehicules.slice(0, 3).map(function (v) { return [v.annee, v.marque, v.modele].filter(Boolean).join(' '); }).join(' · ') + (l.vehicules.length > 3 ? ' · +' + (l.vehicules.length - 3) : '');
    var etapeTxt = l.etat === 'annulee' ? 'Annulée' : (ETAPE_TEXTE[l.courante] || '');
    return h('button.exu-load' + (l.etat === 'annulee' ? '.annulee' : ''), { type: 'button', onclick: function () { self.aller({ id: l.id }); } }, [
      h('div', [h('span.id', { text: l.id }), h('span.s', [h('span.exu-puce.' + (l.importateur === 'DIRECT' ? 'direct' : 'dent'), { text: l.importateurNom }), l.compagnies.map(nomCie).join(', ')]), h('span.s', { text: l.vehicules.length + ' véhicule' + (l.vehicules.length > 1 ? 's' : '') + ' · ' + jour(l.creeLe) + (l.creeParNom ? ' · ' + l.creeParNom : '') })]),
      h('div', [AMX.ligneAvancement(self.pas(l), { compact: true }), h('span.s', { text: modeles })]),
      h('div', [h('span.etape' + (l.terminee ? '.fini' : ''), { text: etapeTxt }), l.paps ? h('span.s', { text: 'PAPS ' + l.paps }) : null, l.docsManquants && l.courante === 'documents' ? h('span.s', { text: l.docsManquants + ' document(s) à numériser' }) : null])
    ]);
  };
  VueExport.prototype.pas = function (l) {
    return l.etapes.map(function (e) { return { court: e.court, titre: e.titre + (e.le ? ' — ' + jour(e.le) : ''), etat: l.etat === 'annulee' ? (e.fait ? 'fait' : 'saute') : (e.fait ? 'fait' : (e.id === l.courante ? 'encours' : 'afaire')), courante: e.id === l.courante }; });
  };

  /* ---------- nouvelle load : choisir les véhicules en stock, avec leurs photos ---------- */
  VueExport.prototype.rendreNouvelle = function () {
    var self = this, c = this.elCorps;
    c.appendChild(AMX.retourSujets('Retour aux loads', function () { self.aller({}); }));
    c.appendChild(h('div.amx-sujet-tete', [h('div', [h('h2', 'Nouvelle load'), h('p', { text: 'Touchez les véhicules à charger : registre É.-U., Acheté ou En stock. La photo vient du site de la concession ou de l\'app.' })])]));
    var rech = h('input.saisie.recherche', { type: 'search', placeholder: 'Chercher : NIV, # stock, modèle…', value: this.qVeh });
    var segImp = h('div.segment', [['', 'Tous les importateurs'], ['DENT', 'Mr Dent'], ['DIRECT', 'Direct']].map(function (x) {
      return h('button' + (self.impFiltre === x[0] ? '.actif' : ''), { type: 'button', text: x[1], onclick: function () { self.impFiltre = x[0]; self.rendre(); } });
    }));
    rech.addEventListener('input', AMX.debounce(function () { self.qVeh = rech.value.trim(); self.rendreGrille(); }, 200));
    c.appendChild(h('div.exu-filtres', [rech, segImp]));
    this.elGrille = h('div.exu-grille'); c.appendChild(this.elGrille);
    this.elBas = h('div.exu-barre-bas'); c.appendChild(this.elBas);
    this.rendreGrille();
  };
  function impDuRegistre(x) { var s = String(x.importateur || '').toUpperCase(); return /DENT/.test(s) ? 'DENT' : (/DIRECT|DIV/.test(s) ? 'DIRECT' : ''); }
  VueExport.prototype.candidatsVisibles = function () {
    var self = this;
    return (this.rep.candidats || []).filter(function (x) {
      if (self.compagnie && x.cie !== self.compagnie) return false;
      if (self.impFiltre && impDuRegistre(x) !== self.impFiltre) return false;
      if (self.qVeh) { var ch = [x.vin, x.stock, x.modele, x.couleur]; if (AMX.correspond ? !AMX.correspond(ch, self.qVeh) : ch.join(' ').toLowerCase().indexOf(self.qVeh.toLowerCase()) < 0) return false; }
      return true;
    }).sort(function (a, b) { return (a.load ? 1 : 0) - (b.load ? 1 : 0) || String(a.dateAjout || '').localeCompare(String(b.dateAjout || '')); });
  };
  VueExport.prototype.rendreGrille = function () {
    var self = this, g = this.elGrille; AMX.vider(g);
    var liste = this.candidatsVisibles();
    if (!liste.length) { g.appendChild(h('div.exu-vide', { style: { gridColumn: '1 / -1' }, text: 'Aucun véhicule Acheté ou En stock au registre É.-U.' + (this.compagnie ? ' pour ' + nomCie(this.compagnie) : '') + '.' })); }
    this.vinsGrille = liste.map(function (x) { return x.vin; });
    /* 18 déc. (Maxime : « les unités devraient se regrouper avec le numéro de load ») : les véhicules libres d'abord,
       puis un groupe par load (titre, nombre, « Ouvrir la load »). */
    var libres = liste.filter(function (x) { return !x.load; }), parLoad = {}, ordre = [];
    liste.forEach(function (x) { if (!x.load) return; if (!parLoad[x.load]) { parLoad[x.load] = []; ordre.push(x.load); } parLoad[x.load].push(x); });
    ordre.sort(function (a, b) { return (Number(String(b).replace(/\D/g, '')) || 0) - (Number(String(a).replace(/\D/g, '')) || 0); });
    if (libres.length && ordre.length) g.appendChild(h('div.exu-groupe', [h('b', { text: 'Prêts à charger' }), h('span', { text: nb(libres.length) + ' véhicule' + (libres.length > 1 ? 's' : '') })]));
    libres.forEach(function (x) { g.appendChild(self.carteVehicule(x)); });
    ordre.forEach(function (id) {
      var vs = parLoad[id];
      g.appendChild(h('div.exu-groupe.load', [h('b', { text: 'Load ' + id }), h('span', { text: nb(vs.length) + ' véhicule' + (vs.length > 1 ? 's' : '') + ' déjà dans cette load' }),
        h('button.btn.petit', { type: 'button', text: 'Ouvrir la load ›', onclick: function () { self.aller({ id: id }); } })]));
      vs.forEach(function (x) { g.appendChild(self.carteVehicule(x)); });
    });
    this.rendreBas();
  };
  VueExport.prototype.carteVehicule = function (x) {
    var self = this, choisie = !!this.choix[x.vin];
    var ph = h('div.ph', [h('span.sans', { text: 'Pas de photo' })]);
    var nbph = h('span.nbph'); nbph.hidden = true;
    /* 9 déc. (Maxime : « les photos ne sont pas lues, le poids et la date ne sont pas écrits ») : l'étiquette de la porte se lit
       dès la carte — toute seule quand on coche le véhicule, ou par « Lire l'étiquette ». */
    var etq = h('span.exu-etq', { role: 'button', tabindex: '0' });
    var majEtq = function () {
      var e = x.etiquette, lit = ETQ_EN_COURS[x.vin];
      etq.className = 'exu-etq' + (lit ? ' lit' : (e && e.trouve ? ' ok' : (e ? ' sans' : '')));
      etq.textContent = lit ? 'Lecture de l\'étiquette…' : (e && e.trouve ? 'GVWR ' + (e.gvwr ? nb(e.gvwr) + ' lb' : '—') + ' · fabriqué ' + (e.manuDate || '—') + '  ↻' : (e ? 'Étiquette pas trouvée — photographiez la porte  ↻' : 'Lire l\'étiquette (poids et date)'));
      etq.title = e && e.note ? e.note : 'Einstein AI lit le GVWR et la date de fabrication sur la photo de l\'étiquette de la porte.';
    };
    var lire = function (forcer) {
      if (ETQ_EN_COURS[x.vin] || (!forcer && x.etiquette && (x.couleur || x.etiquette.couleur !== undefined))) return;
      ETQ_EN_COURS[x.vin] = true; majEtq();
      post({ action: 'exuEtiquette', vin: x.vin }, { delai: 240000 }).then(function (r) {
        delete ETQ_EN_COURS[x.vin];
        if (r && r.etiquette) { x.etiquette = r.etiquette; if (self.choix[x.vin]) self.choix[x.vin].etiquette = r.etiquette; }
        if (r && r.etiquette && r.etiquette.couleur && !x.couleur) { x.couleur = r.etiquette.couleur; var sC = carte.querySelector('.s'); if (sC) sC.textContent = [x.couleur, x.km ? nb(x.km) + ' km' : 'km à inscrire'].filter(Boolean).join(' · '); }
        majEtq(); if (r && r.message && forcer) AMX.toast(r.message, r.etiquette && r.etiquette.trouve ? 'ok' : 'attention');
      }).catch(function (err) { delete ETQ_EN_COURS[x.vin]; majEtq(); AMX.toast('Étiquette : ' + ((err && err.message) || err), 'erreur'); });
    };
    etq.addEventListener('click', function (e) { e.stopPropagation(); lire(true); });
    etq.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); lire(true); } });
    majEtq();
    var carte = h('button.exu-carte' + (choisie ? '.choisie' : '') + (x.load ? '.prise' : ''), { type: 'button', 'aria-pressed': choisie ? 'true' : 'false', title: x.load ? 'Déjà dans la load ' + x.load : '' }, [
      ph, h('span.coche', { text: choisie ? '✓' : '' }), nbph,
      h('div.tx', [
        h('b', { text: x.modele || x.vin }),
        h('span.s.mono', { text: x.vin }),
        h('span.s', { text: [x.stock ? '# ' + x.stock : '', nomCie(x.cie), x.statut === 'achete' ? 'Acheté' : 'En stock'].filter(Boolean).join(' · ') }),
        h('span.s', { text: [x.couleur, x.km ? nb(x.km) + ' km' : 'km à inscrire'].filter(Boolean).join(' · ') }),
        h('span', [
          impDuRegistre(x) ? h('span.exu-puce.' + (impDuRegistre(x) === 'DIRECT' ? 'direct' : 'dent'), { text: IMPORTATEURS[impDuRegistre(x)] }) : null,
          x.enregistrement === 'oui-mauvais' ? h('span.exu-puce.rouge', { text: 'Enregistrement au mauvais nom' }) : (/^oui/.test(x.enregistrement || '') ? h('span.exu-puce.ok', { text: 'Enregistrement reçu' }) : h('span.exu-puce.ambre', { text: 'Enregistrement à recevoir' })),
          x.docsAttente ? h('span.exu-puce.ok', { text: (x.docsAttente.reg ? (x.docsAttente.bos ? 'REG et contrat reçus' : 'REG reçu') : 'Contrat reçu') + ' par courriel', title: 'Reçu à l\'adresse des numérisations : il s\'attache tout seul quand le véhicule entre dans une load.' }) : null,
          x.load ? h('span.exu-puce', { text: 'Dans ' + x.load }) : null
        ]),
        etq
      ])
    ]);
    /* La photo : celle du site de la concession s'il y en a une, sinon la 1re prise dans l'app (lue pour toute la liste d'un coup). */
    var poser = function (url, n) { if (!url) return; AMX.vider(ph).appendChild(h('img', { src: url, alt: '', loading: 'lazy' })); if (n > 1) { nbph.textContent = n + ' photos'; nbph.hidden = false; } };
    var site = AMX.photosD2c && AMX.photosD2c.image(x.vin);
    if (site && site.url) poser(site.url, AMX.photosD2c.nb(x.vin));
    else { ph.firstChild.textContent = 'Photos…'; photosLot(this.vinsGrille || [x.vin]).then(function (m) {
      if (m) { var l = m[x.vin] || []; if (l.length) poser(premiereApp(l), l.length); else ph.firstChild.textContent = 'Pas de photo'; return; }
      if (AMX.photosVehicule) AMX.photosVehicule(x.vin).then(function (l) { if (l && l.length) poser(l[0].vignette || l[0].url, l.length); else ph.firstChild.textContent = 'Pas de photo'; }, function () {});   // ancien script : un par un
    }); }
    carte.addEventListener('click', function () {
      if (x.load) { AMX.toast('Déjà dans la load ' + x.load + '.', 'info'); return; }
      if (self.choix[x.vin]) delete self.choix[x.vin]; else self.choix[x.vin] = x;
      var on = !!self.choix[x.vin];
      carte.classList.toggle('choisie', on); carte.setAttribute('aria-pressed', on ? 'true' : 'false'); carte.querySelector('.coche').textContent = on ? '✓' : '';
      if (on && (!x.etiquette || (!x.couleur && x.etiquette.couleur === undefined))) lire(false);
      self.rendreBas();
    });
    return carte;
  };
  VueExport.prototype.rendreBas = function () {
    var self = this, b = this.elBas; AMX.vider(b);
    var choisis = Object.keys(this.choix).map(function (k) { return self.choix[k]; });
    var imps = {}; choisis.forEach(function (x) { var i = impDuRegistre(x); if (i) imps[i] = (imps[i] || 0) + 1; });
    if (!this.impChoix) { var meilleur = Object.keys(imps).sort(function (a, z) { return imps[z] - imps[a]; })[0]; if (meilleur) this.impChoix = meilleur; }
    var regl = this.rep.reglages || {};
    var selImp = h('select.saisie', { 'aria-label': 'Importateur' }, [h('option', { value: '', text: 'Importateur…' })].concat(['DENT', 'DIRECT'].map(function (k) { return h('option', { value: k, text: (regl.importateurs && regl.importateurs[k] && regl.importateurs[k].nom) || IMPORTATEURS[k], selected: self.impChoix === k }); })));
    selImp.addEventListener('change', function () { self.impChoix = selImp.value; });
    var cie0 = choisis[0] && choisis[0].cie;
    var selPoe = h('select.saisie', { 'aria-label': 'Port de chargement' }, [h('option', { value: '', text: 'Port de chargement…' })].concat((this.rep.listes.poe || []).filter(function (x, i, t) { return t.indexOf(x) === i; }).map(function (p) { return h('option', { value: p, text: p, selected: (self.poeChoix || (regl.poe && regl.poe[cie0]) || '') === p }); })));
    selPoe.addEventListener('change', function () { self.poeChoix = selPoe.value; });
    var melange = Object.keys(imps).length > 1;
    b.appendChild(h('span.n', { text: choisis.length ? choisis.length + ' véhicule' + (choisis.length > 1 ? 's' : '') + ' choisi' + (choisis.length > 1 ? 's' : '') : 'Touchez les véhicules à charger' }));
    if (melange) b.appendChild(h('span.exu-puce.ambre', { text: 'Le registre dit deux importateurs différents' }));
    b.appendChild(selImp); b.appendChild(selPoe);
    var btn = h('button.btn.primaire', { type: 'button', text: 'Créer la load', disabled: !choisis.length });
    btn.addEventListener('click', function () {
      if (!self.impChoix) { AMX.toast('Choisissez l\'importateur.', 'erreur'); selImp.focus(); return; }
      btn.disabled = true; btn.textContent = 'Création…';
      post({ action: 'exuCreer', importateur: self.impChoix, vins: Object.keys(self.choix), poe: selPoe.value }).then(function (r) {
        AMX.toast(r.message || 'Load créée', 'ok');
        self.choix = {}; self.impChoix = ''; self.poeChoix = '';
        charger(true).catch(function () {});
        self.aller({ id: r.load.id });
      }, function (e) { btn.disabled = false; btn.textContent = 'Créer la load'; AMX.toast(e.message, 'erreur'); });
    });
    b.appendChild(btn);
  };

  /* ---------- les courriels lus tout seuls (ExportationCourriel.gs) ---------- */
  VueExport.prototype.adresseAuto = function () { var a = this.rep && this.rep.auto; return a && a.adresse ? a.adresse : ''; };
  VueExport.prototype.lireCourriels = function (bouton) {
    var self = this;
    if (bouton) { bouton.disabled = true; bouton.textContent = 'Lecture des courriels…'; }
    return post({ action: 'exuCourrielsLire' }, { delai: 240000 }).then(function (r) {
      AMX.toast(r.message || 'Courriels lus.', 'ok');
      if (r.erreurs && r.erreurs.length) AMX.toast(r.erreurs[0], 'erreur');
      return charger(true);
    }).then(function () { if (!self.detruit) self.rendre(); }, function (e) {
      AMX.toast(e.message, 'erreur');
      if (bouton) { bouton.disabled = false; bouton.textContent = 'Lire les courriels maintenant'; }
    });
  };
  VueExport.prototype.carteAuto = function () {
    var self = this, a = this.rep && this.rep.auto;
    if (!a || !a.adresse) return null;
    var btn = h('button.btn.petit', { type: 'button', text: 'Lire les courriels maintenant' });
    btn.addEventListener('click', function () { self.lireCourriels(btn); });
    var dernier = a.le ? 'Dernière lecture : ' + (AMX.fmtDate ? AMX.fmtDate(a.le, true) : a.le.slice(0, 16)) + (a.docs || a.paps ? ' (' + [a.docs ? a.docs + ' document(s) classé(s)' : '', a.paps ? a.paps + ' PAPS' : ''].filter(Boolean).join(', ') + ')' : '') : 'Pas encore lue.';
    return h('div.exu-auto', [
      h('span', ['Numérisations et réponses de Transgestion : ', h('span.adr', { text: a.adresse })]),
      h('button.btn.petit.fantome', { type: 'button', text: 'Copier', onclick: function () { AMX.copier(a.adresse, 'Adresse copiée'); } }),
      h('span.s', { text: 'Lue toute seule aux 10 minutes quand une load est en cours, sinon aux 30. Un document d\'un véhicule pas encore dans une load est gardé : il s\'attache tout seul quand la load est créée. ' + dernier }),
      a.attente ? h('button.btn.petit.fantome', { type: 'button', text: a.attente + ' document(s) gardé(s) en attente d\'une load', onclick: function () { self.voirAttente(); } }) : null,
      btn
    ]);
  };
  /* Les documents reçus pour des véhicules qui ne sont dans aucune load. */
  VueExport.prototype.voirAttente = function () {
    var a = (this.rep && this.rep.auto) || {}, liste = a.attenteListe || [];
    var corps = h('div', [
      h('p', { text: 'Ces documents sont arrivés à ' + (a.adresse || 'l\'adresse des numérisations') + ' pour des véhicules qui ne sont dans aucune load en cours. Ils sont gardés dans le dossier privé et s\'attachent tout seuls quand le véhicule entre dans une load (création ou « Ajouter des véhicules »).' }),
      liste.length ? h('div.exu-journal', liste.map(function (d) {
        return h('div', [h('span.d', { text: (d.recuLe || '').slice(0, 10) }), (d.type === 'bos' ? 'Contrat' : 'Enregistrement') + ' — ' + [d.modele, d.stock ? '# ' + d.stock : '', nomCie(d.cie)].filter(Boolean).join(' · ') + ' — ', h('span.exu-mono', { text: d.vin })]);
      })) : h('p', { text: 'Aucun document.' }),
      a.attente > liste.length ? h('p.s', { text: 'Et ' + (a.attente - liste.length) + ' autre(s).' }) : null
    ]);
    AMX.modale({ titre: 'Documents gardés en attente d\'une load', corps: corps, boutons: [{ texte: 'Fermer', classe: 'primaire' }] });
  };

  /* ---------- une load ---------- */
  VueExport.prototype.rendreLoad = function () {
    var self = this, c = this.elCorps;
    var l = this.rep.loads.filter(function (x) { return x.id === self.id; })[0];
    c.appendChild(AMX.retourSujets('Retour aux loads', function () { self.aller({}); }));
    if (!l) { c.appendChild(h('div.exu-vide', { text: 'Load ' + this.id + ' introuvable.' })); return; }
    this.load = l;
    var actions = [];
    if (l.importateur === 'DENT') actions.push(h('button.btn', { type: 'button', text: 'Télécharger le fichier Mr Dent', onclick: function () { self.telechargerExcel(l); } }));
    actions.push(h('button.btn', { type: 'button', text: 'Copier la load', onclick: function () { AMX.copier(l.texte, 'Load copiée (à coller dans un courriel ou un tableur)'); } }));
    var menu = [];
    if (l.etat !== 'annulee' && !l.papsDemandeLe) menu.push({ texte: 'Ajouter des véhicules', action: function () { self.ajouterVehicules(l); } });
    if (l.etat !== 'annulee') menu.push({ texte: 'Relire le décodeur (NHTSA)', action: function () { self.agir({ action: 'exuDecoder', id: l.id }); } });
    if (l.etat !== 'annulee') menu.push({ texte: 'Relire les étiquettes sur les photos (GVWR, date)', action: function () { self.etiquettes(l, '', true); } });
    if (l.etat !== 'annulee' && !l.terminee && this.adresseAuto()) menu.push({ texte: 'Lire les courriels maintenant', action: function () { self.lireCourriels(); } });
    if (l.etat !== 'annulee' && !l.frontiereLe) menu.push({ texte: 'Annuler la load…', action: function () { self.annuler(l); } });
    if (menu.length && AMX.menuActions) actions.push(AMX.menuActions(menu));
    c.appendChild(h('div.exu-tete', [
      h('div', [h('h2', { text: l.id + ' — ' + l.importateurNom + ' — ' + l.vehicules.length + ' véhicule' + (l.vehicules.length > 1 ? 's' : '') }), h('p', { text: [l.compagnies.map(nomCie).join(', '), 'créée le ' + jour(l.creeLe) + (l.creeParNom ? ' par ' + l.creeParNom : ''), l.etat === 'annulee' ? 'ANNULÉE : ' + l.annuleRaison : ''].filter(Boolean).join(' · ') })]),
      h('div.actions', actions)
    ]));
    c.appendChild(AMX.ligneAvancement(this.pas(l)));
    if (l.etat !== 'annulee') c.appendChild(this.prochaine(l));
    c.appendChild(this.sectionVehicules(l));
    c.appendChild(this.sectionLoad(l));
    /* 9 déc. : les étiquettes pas encore lues le sont toutes seules à l'ouverture (une fois par page). */
    this.etiqAuto = this.etiqAuto || {};
    if (l.etat !== 'annulee' && !l.frontiereLe && !this.etiqAuto[l.id] && l.vehicules.some(etiquetteALire)) { this.etiqAuto[l.id] = 1; this.etiquettes(l, '', false, true); }
    c.appendChild(this.sectionJournal(l));
  };
  VueExport.prototype.etiquettes = function (l, vin, forcer, discret) {
    var self = this;
    if (!discret) AMX.toast('Einstein lit l\'étiquette de la porte sur les photos…', 'info');
    return lireEtiquettes(l.id, vin, forcer).then(function (t) {
      if (!discret || t.trouves) AMX.toast(t.trouves + ' étiquette(s) lue(s) sur les photos' + (t.sans ? ', ' + t.sans + ' sans étiquette en photo' : '') + (t.erreurs.length ? ' — ' + t.erreurs[0] : ''), t.erreurs.length && !t.trouves ? 'erreur' : 'ok');
      if (!self.detruit) self.rendre();
    }, function (e) { if (!discret) AMX.toast(e.message, 'erreur'); });
  };
  VueExport.prototype.agir = function (corps, opts) {
    var self = this;
    return post(corps, opts).then(function (r) { if (r.message) AMX.toast(r.message, 'ok'); if (!self.detruit) self.rendre(); return r; }, function (e) { AMX.toast(e.message, 'erreur'); throw e; });
  };

  /* La prochaine étape, en gros. */
  VueExport.prototype.prochaine = function (l) {
    var self = this, regl = this.rep.reglages || {};
    var boite = h('div.exu-prochaine' + (l.terminee ? '.fini' : ''));
    var titre = function (t, p) { boite.appendChild(h('h3', { text: t })); if (p) boite.appendChild(h('p', { text: p })); };
    if (l.courante === 'documents') {
      var noms = l.docsDemandes.map(function (t) { return t === 'bos' ? 'le contrat (BOS…)' : 'l\'enregistrement (REG…)'; }).join(' et ');
      var adr = this.adresseAuto();
      titre('Numériser les documents', (adr ? 'Le plus simple : numérisez les documents et envoyez-les par courriel à ' + adr + ' — ScanAutomax les classe dans la bonne load tout seul (il lit le NIV). Ou déposez ' : 'Pour chaque véhicule, déposez ') + noms + ' plus bas — ScanAutomax le renomme tout seul — ou cochez « sur papier ». Il en reste ' + l.docsManquants + '.');
      if (adr) boite.appendChild(h('div', [h('button.btn.petit.fantome', { type: 'button', text: 'Copier l\'adresse', onclick: function () { AMX.copier(adr, 'Adresse copiée'); } })]));
      boite.appendChild(h('div', [h('button.btn.primaire', { type: 'button', text: 'Aller aux véhicules', onclick: function () { var el = document.getElementById('exu-vehicules'); if (el) el.scrollIntoView({ behavior: 'smooth' }); } }),
        ' ', h('button.btn', { type: 'button', text: 'Demander le PAPS quand même', onclick: function () { self.courriel(l); } })]));
    } else if (l.courante === 'paps') {
      titre('Demander le PAPS à Transgestion', 'Courriel à ' + (regl.transgestion || 'Transgestion') + (l.importateur === 'DENT' ? ', avec le fichier Mr Dent' : ', avec la load dans le courriel') + ' et les copies des enregistrements. Vous verrez le courriel avant qu\'il parte.');
      boite.appendChild(h('div', [h('button.btn.primaire', { type: 'button', text: 'Voir le courriel et l\'envoyer', onclick: function () { self.courriel(l); } })]));
    } else if (l.courante === 'papsRecu') {
      titre('En attente du PAPS', 'Demandé le ' + jour(l.papsDemandeLe) + '. ' + (this.adresseAuto() ? 'Quand Transgestion répond au courriel, ScanAutomax lit le numéro tout seul (aux 10 minutes). S\'il arrive autrement (téléphone, autre courriel), inscrivez-le ici.' : 'Quand Transgestion répond, inscrivez le numéro ici.'));
      var inPaps = h('input.saisie', { type: 'text', placeholder: 'No PAPS', value: l.paps });
      boite.appendChild(h('div.champs', [h('label', ['No PAPS', inPaps]), h('button.btn.primaire', { type: 'button', text: 'Enregistrer le PAPS', onclick: function () {
        if (!inPaps.value.trim()) { AMX.toast('Inscrivez le no PAPS.', 'erreur'); return; }
        self.agir({ action: 'exuModifier', id: l.id, champs: { paps: inPaps.value.trim() } });
      } }), h('button.btn', { type: 'button', text: 'Renvoyer le courriel', onclick: function () { self.courriel(l); } })].concat(this.adresseAuto() ? [h('button.btn.fantome', { type: 'button', text: 'Lire les courriels maintenant', onclick: function (ev) { self.lireCourriels(ev.currentTarget); } })] : [])));
    } else if (l.courante === 'frontiere') {
      titre('Passage à la frontière', 'PAPS ' + l.paps + '. Quand la load a passé, choisissez le port et la date : les ' + l.vehicules.length + ' véhicule(s) passent au statut Expédié, et un courriel part à ' + (((this.rep.reglages || {}).floorPlan || []).join(', ') || 'la comptabilité') + ' pour changer leur floor plan.');
      if (l.papsSource === 'courriel' && !l.papsVerifieLe) {
        var inCorr = h('input.saisie', { type: 'text', value: l.paps, style: 'max-width:170px' });
        boite.appendChild(h('div.exu-verifier', [
          h('span', { text: 'PAPS ' + l.paps + ' lu tout seul dans le courriel' + (l.papsDe ? ' de ' + l.papsDe : '') + ' : vérifiez-le.' }),
          h('button.btn.petit.primaire', { type: 'button', text: 'Le PAPS est bon', onclick: function () { self.agir({ action: 'exuModifier', id: l.id, champs: { papsVerifie: true } }); } }),
          inCorr,
          h('button.btn.petit', { type: 'button', text: 'Corriger', onclick: function () { var x = inCorr.value.trim(); if (!x) { AMX.toast('Inscrivez le no PAPS.', 'erreur'); return; } self.agir({ action: 'exuModifier', id: l.id, champs: { paps: x } }); } })
        ]));
      }
      var prop = l.frontierePropose || {};
      var portDefaut = l.port || prop.port || '';
      var selPort = h('select.saisie', [h('option', { value: '', text: 'Port…' })].concat(this.rep.listes.ports.map(function (p) { return h('option', { value: p, text: nomPort(p, self.rep), selected: portDefaut === p }); })));
      var inDate = h('input.saisie', { type: 'date', value: prop.date || (this.rep.aujourdhui || '') });
      var inRef = h('input.saisie', { type: 'text', placeholder: '# REF', value: l.ref || prop.ref || '' });
      if (prop.port || prop.date || prop.ref) boite.appendChild(h('p', { text: 'Rempli d\'après le courriel' + (prop.de ? ' de ' + prop.de : '') + ' — vérifiez avant de confirmer.' }));
      boite.appendChild(h('div.champs', [h('label', ['Port', selPort]), h('label', ['Date de passage', inDate]), h('label', ['# REF', inRef]),
        h('button.btn.primaire', { type: 'button', text: 'Passée à la frontière', onclick: function () {
          if (!selPort.value) { AMX.toast('Choisissez le port.', 'erreur'); return; }
          AMX.confirmer('Passée à la frontière ?', 'Les ' + l.vehicules.length + ' véhicule(s) de ' + l.id + ' passent au statut Expédié dans le registre É.-U., le ' + inDate.value + '.', { ok: 'Oui, passée' }).then(function (oui) {
            if (!oui) return;
            var suite = function () { return self.agir({ action: 'exuFrontiere', id: l.id, date: inDate.value, port: selPort.value }); };
            if (inRef.value.trim() !== (l.ref || '')) post({ action: 'exuModifier', id: l.id, champs: { ref: inRef.value.trim() } }).then(suite, function (e) { AMX.toast(e.message, 'erreur'); });
            else suite();
          });
        } })]));
    } else if (l.courante === 'originaux') {
      titre('Envoyer les enregistrements originaux', 'Par messager (compte LAZR) à ' + l.importateurNom + '. Inscrivez la date et le no de suivi.');
      var inLz = h('input.saisie', { type: 'date', value: this.rep.aujourdhui || '' });
      var inSuivi = h('input.saisie', { type: 'text', placeholder: 'No de suivi LAZR', value: l.lazrSuivi });
      boite.appendChild(h('div.champs', [h('label', ['Envoyés le', inLz]), h('label', ['No de suivi', inSuivi]), h('button.btn.primaire', { type: 'button', text: 'Enregistrer', onclick: function () {
        if (!inLz.value) { AMX.toast('Inscrivez la date.', 'erreur'); return; }
        self.agir({ action: 'exuModifier', id: l.id, champs: { lazrLe: inLz.value, lazrSuivi: inSuivi.value.trim() } });
      } })]));
    } else {
      titre('Load terminée', 'Passée à la frontière le ' + jour(l.dateFrontiere) + ', originaux envoyés le ' + jour(l.lazrLe) + (l.lazrSuivi ? ' (suivi ' + l.lazrSuivi + ')' : '') + '.');
    }
    return boite;
  };

  /* Les véhicules : photo, champs du fichier Mr Dent, documents, photos à l'importateur. */
  VueExport.prototype.sectionVehicules = function (l) {
    var self = this, modifs = {};
    var annulee = l.etat === 'annulee';
    var btnEnr = h('button.btn.primaire', { type: 'button', text: 'Enregistrer les changements', disabled: true });
    btnEnr.addEventListener('click', function () {
      var liste = Object.keys(modifs).map(function (vin) { return Object.assign({ vin: vin }, modifs[vin]); });
      if (!liste.length) return;
      btnEnr.disabled = true;
      self.agir({ action: 'exuModifier', id: l.id, vehicules: liste }).then(function () { modifs = {}; }, function () { btnEnr.disabled = false; });
    });
    var marquer = function (vin, cle, val) { (modifs[vin] = modifs[vin] || {})[cle] = val; btnEnr.disabled = false; };
    var sec = h('div.exu-section', { id: 'exu-vehicules' }, [h('h3', [h('span', { text: 'Véhicules (' + l.vehicules.length + ')' }), annulee ? null : btnEnr])]);
    var champ = function (v, cle, lib, attrs) {
      var inp = h('input.saisie', Object.assign({ type: 'text', value: v[cle] === undefined || v[cle] === null ? '' : v[cle], disabled: annulee }, attrs || {}));
      inp.addEventListener('input', function () { marquer(v.vin, cle, inp.value); });
      return h('label', [lib, inp]);
    };
    var liste = h('div.exu-vehs');
    var vinsLoad = l.vehicules.map(function (v) { return v.vin; }), lotPret = photosLot(vinsLoad);
    l.vehicules.forEach(function (v) {
      /* La vignette attend la lecture groupée : ensuite elle sort de la mémoire au lieu d'un appel par véhicule. */
      var ph = h('div.ph'); lotPret.then(function (m) { if (AMX.vignetteVehicule) ph.appendChild(AMX.vignetteVehicule(v.vin, { app: !(m && m[v.vin] && !m[v.vin].length), marque: v.marque })); });   // aucune photo dans l'app : le logo, sans redemander
      var docs = h('div.exu-docs');
      l.docsDemandes.concat(l.docsDemandes.indexOf('bos') < 0 ? [] : []).forEach(function (t) { docs.appendChild(self.boiteDoc(l, v, t)); });
      if (l.docsDemandes.indexOf('bos') < 0) docs.appendChild(self.boiteDoc(l, v, 'bos', true));
      var photos = h('button.btn.petit', { type: 'button', text: v.photosEnvoyeesLe ? 'Photos envoyées le ' + jour(v.photosEnvoyeesLe) : 'Envoyer les photos à ' + l.importateurNom, disabled: annulee, onclick: function () { self.photos(l, v); } });
      var mi = v.km ? Math.round(v.km * 0.621371) : null;
      liste.appendChild(h('div.exu-veh', [
        ph,
        h('div', [
          h('div.nom', { text: [v.annee, v.marque, v.modele].filter(Boolean).join(' ') || v.vin }),
          h('div.s', [h('span.exu-mono', { text: v.vin }), ' · ' + [v.stock ? '# ' + v.stock : '', nomCie(v.cie), mi ? nb(mi) + ' milles' : '', v.statutFait === 'transit' ? 'Expédié' : ''].filter(Boolean).join(' · ')]),
          h('div.champs', [
            champ(v, 'annee', 'Année', { inputMode: 'numeric' }), champ(v, 'marque', 'Marque'), champ(v, 'modele', 'Modèle'), champ(v, 'couleur', 'Couleur'),
            champ(v, 'km', 'Km', { inputMode: 'numeric' }), champ(v, 'prix', 'Prix d\'achat ($$$)', { inputMode: 'numeric', placeholder: 'à inscrire' }),
            champ(v, 'manuDate', 'Date de fabrication', { placeholder: 'mm/aaaa' }), champ(v, 'gvwr', 'GVWR (lb)', { title: 'Le décodeur donne la classe ; le poids exact est sur l\'étiquette de la porte.' }),
            champ(v, 'gvwrKg', 'GVWR (kg)'), champ(v, 'manu', 'Constructeur'), champ(v, 'type', 'Type'), champ(v, 'manuLoc', 'Lieu de fabrication')
          ]),
          self.ligneEtiquette(l, v),
          AMX.enregistrements ? AMX.enregistrements.bloc(v.vin, { compact: true }) : null,
          docs,
          h('div.exu-docs', [photos])
        ])
      ]));
    });
    sec.appendChild(liste);
    return sec;
  };
  /* 9 déc. : d'où viennent le GVWR et la date de fabrication. */
  VueExport.prototype.ligneEtiquette = function (l, v) {
    var self = this, e = v.etiquette, cle = l.id + '|' + v.vin, enCours = !!ETIQ_EN_COURS[cle] || !!ETIQ_EN_COURS[l.id + '|*'];
    var txt, ton = '';
    if (enCours) txt = 'Lecture de l\'étiquette sur les photos…';
    else if (!e) txt = 'Étiquette de la porte pas encore lue sur les photos.';
    else if (e.trouve) { txt = '✓ Lu sur la photo de l\'étiquette' + (e.photo ? ' (photo ' + e.photo + ')' : '') + ' : GVWR ' + (e.gvwr ? nb(Number(e.gvwr)) + ' lb / ' + nb(Number(e.gvwrKg)) + ' kg' : 'illisible') + ', fabriqué ' + (e.manuDate || 'date illisible') + (e.confiance && e.confiance !== 'haute' ? ' — à vérifier' : '') + (e.vinDifferent ? ' — ATTENTION : le NIV de l\'étiquette est différent' : ''); ton = e.vinDifferent || (e.confiance && e.confiance !== 'haute') ? 'ambre' : 'vert'; }
    else { txt = e.photos ? 'Pas d\'étiquette sur les ' + e.photos + ' photo(s) : photographiez l\'étiquette de la porte dans l\'app, puis « Lire l\'étiquette ».' : 'Aucune photo : photographiez l\'étiquette de la porte dans l\'app.'; ton = 'ambre'; }
    var btn = l.etat === 'annulee' || enCours ? null : h('button.btn.petit', { type: 'button', text: e && e.trouve ? 'Relire l\'étiquette' : 'Lire l\'étiquette', onclick: function () { if (AMX.photosOublier) AMX.photosOublier(v.vin); self.etiquettes(l, v.vin, true); setTimeout(function () { if (!self.detruit) self.rendre(); }, 50); } });
    return h('div.exu-etiq' + (ton ? '.' + ton : ''), [h('span', { text: txt }), btn]);
  };
  VueExport.prototype.boiteDoc = function (l, v, type, facultatif) {
    var self = this, annulee = l.etat === 'annulee';
    var nom = type === 'bos' ? v.nomBos : v.nomReg, doc = v[type], papier = !!v[type + 'Papier'];
    var lib = type === 'bos' ? 'Contrat' : 'Enregistrement';
    var fichier = h('input', { type: 'file', accept: 'application/pdf,image/*', hidden: true });
    fichier.addEventListener('change', function () {
      var f = fichier.files && fichier.files[0]; if (!f) return;
      var mime = mimeDe(f);
      if (f.size > 15 * 1024 * 1024) { AMX.toast('Fichier trop gros (15 Mo au plus).', 'erreur'); return; }
      AMX.toast('Envoi de ' + nom + '…', 'info');
      lireFichier(f).then(function (b64) { return self.agir({ action: 'exuDoc', id: l.id, vin: v.vin, type: type, mime: mime, base64: b64 }); }).catch(function (e) { AMX.toast(e.message, 'erreur'); });
    });
    var boite = h('div.exu-doc' + (doc ? '.ok' : (papier || facultatif ? '' : '.manque')), [h('span', { text: lib + (facultatif ? ' (facultatif)' : '') }), h('b', { text: doc ? doc.nom : nom })]);
    if (doc && doc.source === 'courriel') boite.appendChild(h('span.src', { text: 'reçu par courriel' + (doc.partage ? ' · fichier commun' : ''), title: (doc.parNom || '') + (doc.le ? ' — ' + jour(doc.le) : '') }));
    if (doc) {
      boite.appendChild(h('button.btn.petit', { type: 'button', text: 'Voir', onclick: function () {
        AMX.get({ exuDoc: 1, id: l.id, vin: v.vin, type: type }, { delai: 60000 }).then(function (d) { if (!d || d.ok === false) throw new Error((d && d.erreur) || 'Document introuvable.'); AMX.telechargerBase64(d.base64, d.nom, d.mime); }).catch(function (e) { AMX.toast(e.message, 'erreur'); });
      } }));
      if (!annulee) boite.appendChild(h('button.btn.petit.fantome', { type: 'button', text: 'Retirer', onclick: function () { AMX.confirmer('Retirer ' + doc.nom + ' ?', doc.partage ? 'Le fichier reste pour les autres véhicules qui s\'en servent.' : 'Le fichier part à la corbeille de Drive.', { ok: 'Retirer', danger: true }).then(function (oui) { if (oui) self.agir({ action: 'exuDocRetirer', id: l.id, vin: v.vin, type: type }); }); } }));
    } else if (!annulee) {
      boite.appendChild(h('button.btn.petit', { type: 'button', text: 'Déposer', onclick: function () { fichier.click(); } }));
      var cb = h('input', { type: 'checkbox', checked: papier });
      cb.addEventListener('change', function () { var m = { vin: v.vin }; m[type + 'Papier'] = cb.checked; self.agir({ action: 'exuModifier', id: l.id, vehicules: [m] }); });
      boite.appendChild(h('label', [cb, 'sur papier']));
    }
    boite.appendChild(fichier);
    return boite;
  };

  /* Les renseignements de la load (port de chargement, transporteur, PAPS, frontière, LAZR). */
  VueExport.prototype.sectionLoad = function (l) {
    var self = this, annulee = l.etat === 'annulee', ch = {};
    var regl = this.rep.reglages || {};
    var btn = h('button.btn', { type: 'button', text: 'Enregistrer', disabled: true, onclick: function () { btn.disabled = true; self.agir({ action: 'exuModifier', id: l.id, champs: ch }).catch(function () { btn.disabled = false; }); } });
    var mark = function (k, el) { el.addEventListener('input', function () { ch[k] = el.value; btn.disabled = false; }); el.addEventListener('change', function () { ch[k] = el.value; btn.disabled = false; }); return el; };
    var sel = function (k, liste, vide, nom) { nom = nom || function (x) { return x; }; var s = h('select.saisie', { disabled: annulee }, [h('option', { value: '', text: vide })].concat(liste.filter(function (x, i, t) { return t.indexOf(x) === i; }).map(function (p) { return h('option', { value: p, text: nom(p), selected: l[k] === p }); }))); if (l[k] && liste.indexOf(l[k]) < 0) s.appendChild(h('option', { value: l[k], text: nom(l[k]), selected: true })); return mark(k, s); };
    var inp = function (k, attrs) { return mark(k, h('input.saisie', Object.assign({ type: 'text', value: l[k] || '', disabled: annulee }, attrs || {}))); };
    var envois = (l.courriels || []).map(function (c) { return h('div', { text: jour(c.le) + ' — ' + (c.type === 'paps' ? 'Demande de PAPS à ' + c.a + (c.cc && c.cc.length ? ' (CC ' + c.cc.join(', ') + ')' : '') + ' — ' + (c.pieces || []).join(', ') : (c.type === 'floorplan' ? 'Floor plan (unités exportées) à ' + c.a : 'Photos à ' + c.a + ' — ' + c.vin)) + (c.parNom ? ' — ' + c.parNom : '') }); });
    return h('div.exu-section', [
      h('h3', [h('span', { text: 'La load' }), annulee ? null : btn]),
      h('div.exu-grille-champs', [
        h('label', ['Port de chargement (POE)', sel('poe', this.rep.listes.poe || [], '—')]),
        h('label', ['Transporteur', sel('transporteur', regl.transporteurs || ['Transgestion'], '—')]),
        h('label', ['No PAPS', inp('paps')]),
        h('label', ['Port (frontière)', sel('port', this.rep.listes.ports || [], '—', function (p) { return nomPort(p, self.rep); })]),
        h('label', ['# REF', inp('ref')]),
        l.frontiereLe ? h('label', ['Date de passage', inp('dateFrontiere', { type: 'date' })]) : null,
        h('label', ['Originaux envoyés le (LAZR)', inp('lazrLe', { type: 'date' })]),
        h('label', ['No de suivi LAZR', inp('lazrSuivi')])
      ]),
      envois.length ? h('div', { style: { marginTop: '12px' } }, [h('b', { text: 'Courriels envoyés' }), h('div.exu-journal', envois)]) : null,
      h('details', { style: { marginTop: '12px' } }, [h('summary', { text: 'La load en texte (pour Direct Imported ou un courriel)' }), h('textarea.saisie.exu-texte', { readOnly: true, value: l.texte || '' })])
    ]);
  };
  VueExport.prototype.sectionJournal = function (l) {
    return h('details.exu-section', [h('summary', { text: 'Journal (' + (l.journal || []).length + ')' }),
      h('div.exu-journal', (l.journal || []).slice().reverse().map(function (j) { return h('div', [h('span.d', { text: jour(j.le) }), (j.parNom || j.par ? (j.parNom || j.par) + ' — ' : '') + j.quoi]); }))]);
  };

  /* Courriel de PAPS : aperçu, puis envoi au clic. */
  VueExport.prototype.courriel = function (l) {
    var self = this;
    post({ action: 'exuCourriel', id: l.id, apercu: true }).then(function (r) {
      var a = r.apercu;
      var corps = h('div.exu-apercu', [
        a.dejaEnvoye ? h('p.exu-puce.ambre', { text: 'Déjà envoyé le ' + jour(a.dejaEnvoye) + ' : un 2e envoi le renvoie.' }) : null,
        h('dl', [h('dt', 'À'), h('dd', { text: a.a || '(adresse manquante : réglages)' }), h('dt', 'CC'), h('dd', { text: a.cc.join(', ') }), h('dt', 'Objet'), h('dd', { text: a.objet }), h('dt', 'Pièces'), h('dd', { text: a.pieces.length ? a.pieces.join(', ') : 'aucune' })]),
        a.manque.length ? h('p', [h('span.exu-puce.ambre', { text: 'Pas joints' }), ' ' + a.manque.join(', ')]) : null,
        h('pre', { text: a.texte })
      ]);
      AMX.modale({
        titre: 'Demande de PAPS — ' + l.id, corps: corps, large: true, proteger: false,
        boutons: [{ texte: 'Annuler' }, { texte: a.dejaEnvoye ? 'Renvoyer le courriel' : 'Envoyer le courriel', classe: 'primaire', action: function () {
          return self.agir({ action: 'exuCourriel', id: l.id, renvoyer: !!a.dejaEnvoye }).then(function () { return true; }, function () { return false; });
        } }]
      });
    }, function (e) { AMX.toast(e.message, 'erreur'); });
  };
  /* 28 déc. (Julien Paquette : Mr Dent n'a besoin que de 4 photos — camion, tableau de bord, collant des pneus, collant avec la date
     de fabrication) : Einstein coche ces 4-là, on corrige au besoin, et seules les photos cochées partent. */
  var ROLES_PHOTO = [['general', 'Camion'], ['cluster', 'Tableau de bord'], ['pneus', 'Collant des pneus'], ['fabrication', 'Date de fabrication']];
  VueExport.prototype.choisirPhotos = function (l, v, a) {
    var self = this, choisies = [], roles = {}, touche = false, max = a.max || 4;
    var etat = h('p.exu-ph4-etat', { 'aria-live': 'polite' }), grille = h('div.exu-ph4'), tuiles = {};
    var dessiner = function () {
      a.liste.forEach(function (p) {
        var t = tuiles[p.url], on = choisies.indexOf(p.url) >= 0, r = ROLES_PHOTO.filter(function (x) { return roles[x[0]] === p.url; }).map(function (x) { return x[1]; }).join(' + ');
        t.classList.toggle('choisie', on); t.setAttribute('aria-pressed', on ? 'true' : 'false'); t.lastChild.textContent = on ? (r || 'Choisie') : r; t.lastChild.hidden = !t.lastChild.textContent;
      });
      if (m) m.boutons([{ texte: 'Annuler' }, { texte: choisies.length ? 'Envoyer ' + choisies.length + ' photo' + (choisies.length > 1 ? 's' : '') + ' à ' + l.importateurNom : 'Choisissez les photos', classe: 'primaire', action: envoyer }]);
    };
    var poser = function (c) {
      roles = c || {}; if (touche) { dessiner(); return; }
      choisies = []; ROLES_PHOTO.forEach(function (x) { var u = roles[x[0]]; if (u && tuiles[u] && choisies.indexOf(u) < 0) choisies.push(u); });
      var manque = ROLES_PHOTO.filter(function (x) { return !tuiles[roles[x[0]]]; }).map(function (x) { return x[1].toLowerCase(); });
      etat.textContent = manque.length ? 'Pas trouvé par Einstein : ' + manque.join(', ') + '. Touchez la bonne photo, ou prenez-la dans l\'app.' : 'Einstein a choisi ces photos : vérifiez, puis envoyez.';
      dessiner();
    };
    var envoyer = function () {
      if (!choisies.length) { AMX.toast('Choisissez au moins une photo.', 'erreur'); return false; }
      AMX.toast('Lecture et envoi des photos…', 'info');
      return self.agir({ action: 'exuPhotos', id: l.id, vin: v.vin, photos: choisies.slice(), renvoyer: !!a.dejaEnvoye }, { delai: 240000 }).then(function () { return true; }, function () { return false; });
    };
    a.liste.forEach(function (p, i) {
      var t = h('button.exu-ph4-t', { type: 'button', 'aria-label': 'Photo ' + (i + 1), onclick: function () {
        var k = choisies.indexOf(p.url); touche = true;
        if (k >= 0) choisies.splice(k, 1); else if (choisies.length >= max) { AMX.toast(max + ' photos au plus : décochez-en une d\'abord.', 'erreur'); return; } else choisies.push(p.url);
        dessiner();
      } }, [h('img', { src: AMX.vignetteDrive(p.url, 400), alt: '', loading: 'lazy' }), h('span', { hidden: true })]);
      tuiles[p.url] = t; grille.appendChild(t);
    });
    var m = null;
    m = AMX.modale({ titre: 'Photos pour ' + l.importateurNom, large: true, proteger: false, corps: h('div', [
      h('p', { text: [v.annee, v.marque, v.modele].filter(Boolean).join(' ') + ' — ' + max + ' photos au plus, à ' + a.a + '.' + (a.dejaEnvoye ? ' Déjà envoyées le ' + jour(a.dejaEnvoye) + '.' : '') }), etat, grille]) });
    var garde = a.choix && ROLES_PHOTO.every(function (x) { return tuiles[a.choix[x[0]]]; });
    if (garde) { poser(a.choix); return; }
    etat.textContent = 'Einstein cherche le camion, le tableau de bord et les deux collants… Vous pouvez déjà choisir.'; dessiner();
    post({ action: 'exuPhotosProposer', id: l.id, vin: v.vin }, { delai: 240000 }).then(function (r) { if (touche) etat.textContent = 'Les photos reconnues par Einstein portent leur nom.'; poser(r.choix); }, function (e) { etat.textContent = 'Einstein n\'a pas pu choisir (' + e.message + '). Touchez les 4 photos.'; });
  };
  /* Photos d'un véhicule à l'importateur : aperçu (nombre), puis envoi au clic. */
  VueExport.prototype.photos = function (l, v) {
    var self = this;
    post({ action: 'exuPhotos', id: l.id, vin: v.vin, apercu: true }).then(function (r) {
      var a = r.apercu;
      if (!a.n) { AMX.toast('Aucune photo de ce véhicule dans ScanAutomax.', 'erreur'); return; }
      if (a.choisir && a.liste && a.liste.length) { self.choisirPhotos(l, v, a); return; }
      AMX.confirmer('Envoyer les photos ?', a.n + ' photo(s) du ' + [v.annee, v.marque, v.modele].filter(Boolean).join(' ') + ' (sur ' + a.total + ' dans ScanAutomax) à ' + a.a + '.' + (a.dejaEnvoye ? ' Déjà envoyées le ' + jour(a.dejaEnvoye) + '.' : ''), { ok: a.dejaEnvoye ? 'Renvoyer' : 'Envoyer' }).then(function (oui) {
        if (!oui) return;
        AMX.toast('Lecture et envoi des photos…', 'info');
        self.agir({ action: 'exuPhotos', id: l.id, vin: v.vin, renvoyer: !!a.dejaEnvoye }, { delai: 240000 }).catch(function () {});
      });
    }, function (e) { AMX.toast(e.message, 'erreur'); });
  };
  VueExport.prototype.telechargerExcel = function (l) {
    AMX.toast('Préparation du fichier Mr Dent…', 'info');
    AMX.get({ exuExcel: l.id }, { delai: 90000 }).then(function (d) {
      if (!d || d.ok === false || !d.base64) throw new Error((d && d.erreur) || 'Le script n\'est pas à jour (ExportationUS.gs).');
      AMX.telechargerBase64(d.base64, d.nom, d.mime);
    }).catch(function (e) { AMX.toast(e.message, 'erreur'); });
  };
  VueExport.prototype.annuler = function (l) {
    var self = this, raison = h('input.saisie', { type: 'text', placeholder: 'Raison (ex. vente annulée)' });
    AMX.modale({ titre: 'Annuler ' + l.id + ' ?', corps: h('div', [h('p', { text: 'Les véhicules redeviennent libres pour une autre load. Rien n\'est envoyé.' }), raison]),
      boutons: [{ texte: 'Garder la load' }, { texte: 'Annuler la load', classe: 'danger', action: function () {
        if (!raison.value.trim()) { AMX.toast('Écrivez la raison.', 'erreur'); return false; }
        return self.agir({ action: 'exuAnnuler', id: l.id, raison: raison.value.trim() }).then(function () { return true; }, function () { return false; });
      } }] });
  };
  VueExport.prototype.ajouterVehicules = function (l) {
    var self = this, choix = {};
    var libres = (this.rep.candidats || []).filter(function (x) { return !x.load; });
    if (!libres.length) { AMX.toast('Aucun autre véhicule libre au registre É.-U.', 'info'); return; }
    var corps = h('div.exu-vehs', libres.map(function (x) {
      var cb = h('input', { type: 'checkbox' }); cb.addEventListener('change', function () { if (cb.checked) choix[x.vin] = 1; else delete choix[x.vin]; });
      return h('label.exu-doc', [cb, h('b', { text: x.vin }), ' ' + [x.modele, x.stock ? '# ' + x.stock : '', nomCie(x.cie)].filter(Boolean).join(' · ')]);
    }));
    AMX.modale({ titre: 'Ajouter à ' + l.id, corps: corps, large: true, boutons: [{ texte: 'Annuler' }, { texte: 'Ajouter', classe: 'primaire', action: function () {
      var vins = Object.keys(choix); if (!vins.length) return false;
      return self.agir({ action: 'exuModifier', id: l.id, ajouter: vins }).then(function () { charger(true).catch(function () {}); return true; }, function () { return false; });
    } }] });
  };

  /* Réglages : adresses, importateurs, transporteurs, exportateurs. */
  VueExport.prototype.reglages = function () {
    var self = this, r = JSON.parse(JSON.stringify(this.rep.reglages || {}));
    var f = {};
    var champ = function (cle, lib, val, attrs) { f[cle] = h('input.saisie', Object.assign({ type: 'text', value: val || '' }, attrs || {})); return h('label', [lib, f[cle]]); };
    var cies = ['HAWKS', 'STM', 'BMW'].concat(Object.keys(r.exportateurs || {})).filter(function (x, i, t) { return t.indexOf(x) === i; });
    var corps = h('div.exu-grille-champs', [
      champ('transgestion', 'Transgestion (demandes de PAPS)', r.transgestion, { type: 'email' }),
      champ('cc', 'En copie (séparées par des virgules)', (r.cc || []).join(', ')),
      champ('dentNom', 'Importateur 1 — nom', r.importateurs.DENT.nom), champ('dentCourriel', 'Importateur 1 — courriel', r.importateurs.DENT.courriel, { type: 'email' }),
      champ('directNom', 'Importateur 2 — nom', r.importateurs.DIRECT.nom), champ('directCourriel', 'Importateur 2 — courriel', r.importateurs.DIRECT.courriel, { type: 'email' }),
      champ('transporteurs', 'Transporteurs (séparés par des virgules)', (r.transporteurs || []).join(', '))
    ].concat(cies.map(function (c) { return champ('exp_' + c, 'Exportateur — ' + nomCie(c), (r.exportateurs || {})[c] || ''); }))
     .concat(cies.map(function (c) { return champ('poe_' + c, 'Port de chargement par défaut — ' + nomCie(c), (r.poe || {})[c] || '', { placeholder: 'ex. Montreal' }); })));
    AMX.modale({ titre: 'Réglages — Exportation É.-U.', corps: corps, large: true, boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
      var corpsPost = { action: 'exuReglages', transgestion: f.transgestion.value, cc: f.cc.value, transporteurs: f.transporteurs.value,
        importateurs: { DENT: { nom: f.dentNom.value, courriel: f.dentCourriel.value }, DIRECT: { nom: f.directNom.value, courriel: f.directCourriel.value } }, exportateurs: {}, poe: {} };
      cies.forEach(function (c) { corpsPost.exportateurs[c] = f['exp_' + c].value; corpsPost.poe[c] = f['poe_' + c].value; });
      return post(corpsPost).then(function (res) { AMX.toast('Réglages enregistrés', 'ok'); if (cache.rep) cache.rep.reglages = res.reglages; self.rendre(); return true; }, function (e) { AMX.toast(e.message, 'erreur'); return false; });
    } }] });
  };

  /* ------------------------------------------------------------------------------------ ailleurs dans ScanAutomax */
  /* La puce d'une ligne d'Occasion (registre É.-U.) : « Load LD-101 · étape ». */
  function puceInventaire(vin) {
    if (!peutVoir()) return null;
    var l = loadDe(vin); if (!l) return null;
    var lien = AMX.lienIci ? null : null;
    var p = h('a.puce' + (l.terminee ? '.ok' : ''), { href: '#/inventaire/exportus?id=' + encodeURIComponent(l.id), title: 'Exportation É.-U. — ' + (ETAPE_TEXTE[l.courante] || ''), text: l.id + (l.terminee ? '' : ' · ' + (ETAPE_TEXTE[l.courante] || '')) });
    p.addEventListener('click', function (e) { e.stopPropagation(); });
    return p;
  }
  /* Le bloc du panneau d'un véhicule du registre É.-U. */
  function blocInventaire(v) {
    if (!peutVoir() || !v || !v.vin) return null;
    var el = h('div.exu-bloc-inv');
    var dessiner = function () {
      AMX.vider(el);
      var l = loadDe(v.vin);
      if (l) {
        el.appendChild(h('span.exu-puce.' + (l.importateur === 'DIRECT' ? 'direct' : 'dent'), { text: l.importateurNom }));
        el.appendChild(h('b', { text: l.id }));
        el.appendChild(h('span', { text: l.terminee ? 'Terminée' : (ETAPE_TEXTE[l.courante] || '') }));
        el.appendChild(h('a.btn.petit', { href: '#/inventaire/exportus?id=' + encodeURIComponent(l.id), text: 'Ouvrir la load' }));
      } else {
        var st = String(v.statut || '').toLowerCase();
        el.appendChild(h('span.doux', { text: st === 'stock' || st === 'achete' ? 'Pas encore dans une load.' : 'Aucune load.' }));
        if (st === 'stock' || st === 'achete') el.appendChild(h('a.btn.petit', { href: '#/inventaire/exportus?voir=nouvelle', text: 'Bâtir une load' }));
      }
    };
    dessiner();
    if (!cache.rep) charger(false).then(dessiner, function () {});
    return el;
  }
})();
