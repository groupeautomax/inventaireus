/* =====================================================================================================
   lmb.js — Vente › LMB : Location LMB, la compagnie de location du Groupe Automax (29 oct. 2026)

   Maxime : « un onglet dans Vente que moi seul je vais avoir accès, avec LMB, pour connecter le Google Sheet
   LMB et un onglet que je vais t'envoyer ; un beau résumé et facile à rechercher ».
   - Réservé au propriétaire (rôle proprietaire). Le serveur (Lmb.gs) refuse tous les autres.
   - Lecture seule des classeurs de LMB (GET ?lmb=1) ; le propriétaire connecte ou retire des onglets
     (GET ?lmbOnglets=1&lien=, POST lmbSources).
   - Vues : Résumé (chiffres clés, à surveiller, locataires, prélèvements, fins de contrat, sources) puis une
     vue par onglet connecté (Flotte, Contrats, Vendus, Achats / revente, onglets libres).
   - Une seule recherche pour tout (AMX.correspond sur toutes les colonnes), et la règle v138 : filtres →
     « Chiffres et liste » → chiffres de la liste filtrée → liste.
   ===================================================================================================== */
(function () {
  'use strict';
  var h = AMX.h;

  var CSS = [
    '.lmb-sugg[hidden] { display: none !important; } .lmb-sugg { display: grid; gap: 4px; margin: 6px 0 10px; max-height: 260px; overflow: auto; } .lmb-sugg button { text-align: left; border: 1px solid var(--ligne); background: var(--carte); border-radius: 10px; padding: 9px 12px; cursor: pointer; font: inherit; } .lmb-sugg button:hover { border-color: var(--vert); } .lmb-sugg span { display: block; font-size: 13px; color: var(--encre-3); }',
    '.lmb-nl-titre { margin: 14px 0 6px; font-size: 15px; } .lmb-tablette { border: 1px solid var(--ligne-forte, var(--ligne)); border-radius: 12px; height: 170px; background: #fff; touch-action: none; } .lmb-reprise { padding: 18px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; justify-content: space-between; margin-bottom: 12px; }',
    '.lmb-vues { display: flex; gap: 6px; flex-wrap: wrap; margin: 0 0 10px; }',
    '.lmb-vues button { border: 1px solid var(--ligne); background: var(--carte); border-radius: 999px; padding: 6px 13px; font-size: 13px; font-weight: 600; color: var(--encre-2); cursor: pointer; display: inline-flex; gap: 6px; align-items: center; }',
    '.lmb-vues button.actif { background: var(--vert-fonce); border-color: var(--vert-fonce); color: #fff; }',
    '.lmb-vues button .n { font-weight: 700; opacity: .75; font-variant-numeric: tabular-nums; }',
    '.lmb-vues button.erreur { border-color: var(--rouge); color: var(--rouge); }',
    '.lmb-filtres { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 0 0 8px; }',
    '.lmb-filtres .saisie.recherche { flex: 1 1 280px; max-width: 520px; }',
    '.lmb-filtres .lmb-client { width: auto; flex: 0 1 300px; max-width: 340px; }',
    '.lmb-pastilles { display: flex; gap: 6px; flex-wrap: wrap; }',
    '.lmb-pastilles button { border: 1px solid var(--ligne); background: var(--carte); border-radius: 999px; padding: 4px 11px; font-size: 12.5px; cursor: pointer; color: var(--encre-2); }',
    '.lmb-pastilles button.actif { background: var(--encre); border-color: var(--encre); color: #fff; }',
    '.lmb-pastilles button.alerte { border-color: var(--rouge-bg); color: var(--rouge); } .lmb-pastilles button.alerte.actif { background: var(--rouge); border-color: var(--rouge); color: #fff; }',
    '.lmb-grille { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 14px; }',
    '@media (max-width: 900px) { .lmb-grille { grid-template-columns: 1fr; } }',
    '.lmb-grille .carte.large { grid-column: 1 / -1; }',
    '.lmb-liste-simple { list-style: none; margin: 0; padding: 0; }',
    '.lmb-liste-simple li { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px dashed var(--ligne); font-size: 13px; }',
    '.lmb-liste-simple li:last-child { border-bottom: none; }',
    '.lmb-liste-simple li.cliquable { cursor: pointer; } .lmb-liste-simple li.cliquable:hover { background: var(--carte-2); }',
    '.lmb-liste-simple .g { min-width: 0; } .lmb-liste-simple .g b { display: block; } .lmb-liste-simple .g span { color: var(--encre-3); font-size: 12px; }',
    '.lmb-liste-simple .d { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }',
    '.lmb-barre { height: 6px; border-radius: 3px; background: var(--gris-bg); overflow: hidden; margin-top: 4px; } .lmb-barre i { display: block; height: 100%; background: var(--vert); }',
    '.lmb-alerte-n { min-width: 28px; height: 24px; border-radius: 999px; display: inline-grid; place-items: center; font-weight: 800; font-size: 12.5px; padding: 0 8px; }',
    '.lmb-alerte-n.rouge { background: var(--rouge-bg); color: var(--rouge); } .lmb-alerte-n.ambre { background: var(--ambre-bg); color: var(--ambre); } .lmb-alerte-n.ok { background: var(--vert-clair); color: var(--vert-fonce); }',
    '.lmb-table-cadre { overflow-x: auto; }',
    '.lmb-table th.lmb-retirer, .lmb-table td.lmb-retirer { width: 38px; padding: 2px 4px; text-align: right; }',
    '.lmb-table td .s { display: block; color: var(--encre-3); font-size: 12px; }',
    '.lmb-table td.num, .lmb-table th.num { white-space: nowrap; text-align: right; }',
    '.lmb-table td.mono, .lmb-table td .mono { font-family: var(--mono); font-size: 12px; }',
    '.lmb-table mark, .lmb-detail mark { background: #fff1a8; color: inherit; border-radius: 2px; }',
    '.lmb-detail { display: grid; grid-template-columns: minmax(150px, 34%) 1fr; gap: 0; margin: 0; }',
    '.lmb-detail dt, .lmb-detail dd { padding: 7px 8px; border-bottom: 1px solid var(--ligne); margin: 0; font-size: 13px; }',
    '.lmb-detail dt { color: var(--encre-3); font-weight: 600; } .lmb-detail dd { word-break: break-word; }',
    '.lmb-erreur-source { border-left: 4px solid var(--rouge); background: var(--rouge-bg); padding: 10px 12px; border-radius: 8px; margin: 0 0 10px; font-size: 13px; }',
    '.lmb-erreur-source code { font-family: var(--mono); font-weight: 700; }',
    '.lmb-vide { padding: 28px; text-align: center; color: var(--encre-3); }',
    '.lmb-outils { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 0 0 8px; }',
    '.lmb-table td.note { max-width: 260px; white-space: normal; font-size: 12.5px; color: var(--encre-2); }',
    '.lmb-note { display: block; margin-top: 3px; padding: 4px 8px; background: #fff8d6; border-left: 3px solid #e0b400; border-radius: 4px; color: var(--encre); font-size: 12.5px; white-space: normal; }',
    '.lmb-maitre { margin-left: auto; align-self: center; font-size: 13px; font-weight: 700; color: var(--vert-fonce); text-decoration: none; border: 1px solid var(--vert-clair); background: var(--vert-clair); border-radius: 999px; padding: 6px 13px; }',
    '.lmb-maitre:hover { text-decoration: underline; }',
    '.lmb-lien-maitre { display: block; font-size: 12px; font-weight: 600; color: var(--vert-fonce); text-decoration: none; margin-top: 2px; } .lmb-lien-maitre:hover { text-decoration: underline; }',
    '.lmb-contrat-maitre { display: grid; gap: 3px; margin: 0 0 10px; padding: 9px 12px; border-left: 4px solid var(--vert); background: var(--vert-clair); border-radius: 6px; font-size: 13px; }',
    '.lmb-contrat-maitre a { font-weight: 700; color: var(--vert-fonce); }',
    '.lmb-masquees { margin-top: 14px; border: 1px dashed var(--ligne); border-radius: 10px; padding: 8px 12px; background: var(--carte); }',
    '.lmb-masquees summary { cursor: pointer; font-weight: 700; color: var(--encre-2); font-size: 13px; }',
    '.lmb-masquees .lmb-liste-simple li { opacity: .85; }',
    '.lmb-autres { width: auto; max-width: 220px; } .lmb-gros { font-size: 15px; padding: 10px 18px; }',
    '.lmb-groupe { margin: 0 0 10px; padding: 0; overflow: hidden; } .lmb-groupe summary { display: flex; gap: 12px; align-items: baseline; padding: 14px 16px; cursor: pointer; font-size: 16px; list-style: none; } .lmb-groupe summary::-webkit-details-marker { display: none; } .lmb-groupe summary::before { content: "▸"; color: var(--encre-3); } .lmb-groupe[open] summary::before { content: "▾"; } .lmb-groupe summary .n { color: var(--encre-3); font-size: 14px; } .lmb-groupe summary .m { margin-left: auto; white-space: nowrap; }',
    '.lmb-loc { display: grid; grid-template-columns: minmax(0, 1fr) 150px 120px; gap: 12px; width: 100%; text-align: left; border: 0; border-top: 1px solid var(--ligne); background: none; padding: 11px 16px; font: inherit; color: inherit; cursor: pointer; } .lmb-loc:hover { background: var(--carte-2); } .lmb-loc b { display: block; font-size: 15px; } .lmb-loc span span { color: var(--encre-3); font-size: 13px; } .lmb-loc .b, .lmb-loc .c { text-align: right; } .lmb-loc b.defaut { color: var(--encre-3); font-style: italic; font-weight: 600; }',
    '.lmb-loc-env { display: flex; align-items: center; border-top: 1px solid var(--ligne); } .lmb-loc-env .lmb-loc { border-top: 0; flex: 1; width: auto; min-width: 0; } .lmb-dette { margin-right: 14px; flex: none; }',
    '@media (max-width: 640px) { .lmb-loc { grid-template-columns: minmax(0, 1fr) 100px; } .lmb-loc .b { display: none; } .lmb-groupe summary { flex-wrap: wrap; } }',
    '.lmb-nl-grille { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-top: 12px; } .lmb-nl-grille[hidden] { display: none; } .lmb-nl-res > div { margin-top: 12px; padding: 12px; border-radius: 8px; background: var(--vert-clair); display: flex; gap: 14px; align-items: baseline; } .lmb-nl-res b { font-size: 20px; color: var(--vert-fonce); }'
  ].join('\n');
  function css() { if (!document.getElementById('css-lmb')) { var s = document.createElement('style'); s.id = 'css-lmb'; s.textContent = CSS; document.head.appendChild(s); } }

  /* ------------------------------------------------------------------------------- données */
  var cache = { rep: null, le: 0, enCours: null, copieLe: 0, masques: lireMasquesLocaux(), masquesLus: false };
  /* 29 oct. (Maxime) : « enlever une location ou autre qu'on ne veut plus suivre, mais pas l'effacer dans la base de
     données ». Rien n'est écrit dans les classeurs : la liste des lignes retirées est gardée par le script (lmbSources
     op 'masquer', GET ?lmb=1&masques=1) et copiée dans ce navigateur pour s'appliquer dès l'ouverture. */
  function lireMasquesLocaux() { try { var o = AMX.cacheLocal && AMX.cacheLocal.lire('lmb_masques', 30 * 864e5); return (o && o.donnees && typeof o.donnees === 'object') ? o.donnees : {}; } catch (e) { return {}; } }
  function poserMasques(m) { cache.masques = (m && typeof m === 'object' && !Array.isArray(m)) ? m : {}; cache.masquesLus = true; try { if (AMX.cacheLocal) AMX.cacheLocal.ecrire('lmb_masques', cache.masques); } catch (e) {} }
  function chargerMasques() {
    return AMX.get({ lmb: '1', masques: '1' }, { delai: 30000, secours: false }).then(function (d) {
      if (d && d.ok !== false && !d.refuse && d.masques && typeof d.masques === 'object' && !Array.isArray(d.masques)) { poserMasques(d.masques); return true; }
      return false;   /* script d'avant (pas de « masques ») : on garde la copie locale */
    }, function () { return false; });
  }
  function charger(force) {
    if (cache.enCours && !force) return cache.enCours;
    var p = force ? { lmb: '1', frais: '1' } : { lmb: '1' };
    cache.enCours = AMX.get(p, { delai: 150000, secours: false, gz: true, copie: 'lmb' }).then(function (d) {
      cache.enCours = null;
      if (d && d.refuse) throw new Error(d.erreur || 'Réservé au propriétaire.');
      if (!d || d.ok === false) throw new Error((d && d.erreur) || 'Lecture impossible.');
      if (!Array.isArray(d.sources)) throw new Error('Le script n\'est pas à jour — déployez la version qui contient Lmb.gs.');
      cache.rep = d; cache.le = Date.now(); cache.copieLe = 0;
      return d;
    }, function (e) { cache.enCours = null; throw e; });
    return cache.enCours;
  }
  /* Le rôle est lu au démarrage dans les permissions gardées (comme la page KPI) : AMX.session.role peut arriver plus tard. */
  function peutVoir() { var p = AMX.session && AMX.session.perms; return !!((p && p.role === 'proprietaire') || (AMX.session && AMX.session.role === 'proprietaire') || ['mefournier@groupeautomax.com'].indexOf(String(AMX.session && AMX.session.courriel || '').toLowerCase()) >= 0); }   /* 9 déc. : Marie-Émilie aussi */

  var TYPES = { flotte: 'Flotte', contrats: 'Contrats', vendus: 'Vendus', achats: 'Achats / revente', libre: 'Onglet' };
  var argent = function (n) { return n === null || n === undefined || isNaN(n) ? '—' : AMX.fmtArgent(n); };
  var argent2 = function (n) { return n === null || n === undefined || isNaN(n) ? '—' : AMX.fmtArgent(n, 2); };
  var somme = function (l, f) { return l.reduce(function (a, x) { var v = x.f[f]; return a + (typeof v === 'number' ? v : 0); }, 0); };
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function plusJours(iso, j) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + j); return d.toISOString().slice(0, 10); }
  function plusMois(iso, m) { var d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + m); return d.toISOString().slice(0, 10); }
  function joursEntre(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); }
  function dateCourte(iso) { return iso ? AMX.fmtDateCourte(iso + 'T12:00:00') + ' ' + iso.slice(0, 4) : '—'; }
  function pluriel(n, s, p) { return AMX.fmtNombre(n) + ' ' + (n > 1 ? (p || s + 's') : s); }

  /* Type de location d'une ligne de la flotte (colonne FLOOR PLAN : RENTAL / LEASE / À FINANCER…). */
  function typeLoc(f) {
    var t = AMX.texteCherche(f.type || '');
    if (/lease/.test(t)) return 'LEASE';
    if (/rental/.test(t)) return 'RENTAL';
    if (/financ/.test(t)) return 'À FINANCER';
    return 'Autre';
  }
  /* Enrichit chaque ligne une fois (champs calculés préfixés par _). */
  /* 29 oct. (Maxime) : « fais un croisement entre les ventes et les locations pour enlever les vendus des locations actives ».
     Un véhicule de la flotte dont le NIV (complet, ou ses 8 derniers caractères) ou le no LOC est aussi dans un onglet
     « Vendus » n'est plus une location active. */
  /* 29 oct. (Maxime) : « location long terme : inclure un lien vers le fichier maître de calcul de location ». Le fichier maître =
     « Calcul LMB - Suivi Location » (onglet Contrats : soldes, échéanciers). Son adresse vient de la source « contrats » ; à défaut,
     de l'identifiant connu. */
  var ID_FICHIER_MAITRE = '1nyIISPlTH29HbbbsUQrshT1dmtgw3OBcak2jhyWL2Yw';
  function fichierMaitre(rep) {
    var s = ((rep && rep.sources) || []).filter(function (x) { return x.type === 'contrats' && x.id; })[0];
    return { lien: s ? s.lien : 'https://docs.google.com/spreadsheets/d/' + ID_FICHIER_MAITRE + '/edit', nom: (s && s.classeur) || 'Calcul LMB - Suivi Location', source: s || null };
  }
  function lienLigne(s, l) { return s.base || !s.lien ? '' : s.lien + (s.lien.indexOf('#') >= 0 ? '&' : '#') + 'range=A' + l.r; }
  function cleNiv(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function indexVendus(rep) {
    var idx = { vin: {}, fin: {}, stock: {} };
    (rep.sources || []).forEach(function (s) {
      if (s.type !== 'vendus') return;
      (s._toutes || s.lignes || []).forEach(function (l) {   /* une ligne Vendus retirée du suivi dit quand même que le véhicule est vendu */
        var v = cleNiv(l.f.vin), st = cleNiv(l.f.stock), info = { onglet: s.nom, stock: l.f.stock || '', r: l.r, vin: v };
        if (v.length >= 11) idx.vin[v] = info;
        if (v.length >= 8) idx.fin[v.slice(-8)] = info;
        if (/^LOC\d{3,}$/.test(st)) idx.stock[st] = info;
      });
    });
    return idx;
  }
  function vendu(idx, f) {
    var v = cleNiv(f.vin), st = cleNiv(f.stock);
    if (v.length >= 11 && idx.vin[v]) return idx.vin[v];
    if (v.length >= 8 && idx.fin[v.slice(-8)]) return idx.fin[v.slice(-8)];
    if (st && idx.stock[st] && (!v || !idx.stock[st].vin)) return idx.stock[st];
    return null;
  }
  /* Client d'une ligne, selon l'onglet, et sa clé (sans ce qui est entre parenthèses, sans « inc », sans accents). */
  function clientDe(type, f) { return type === 'contrats' ? f.client : (type === 'achats' ? f.acheteur : f.loueA); }
  function cleClient(nom) {
    var t = AMX.texteCherche(String(nom || '').replace(/\(.*?\)/g, ' ').replace(/\s+-\s+.*$/, ' '));
    return t.replace(/\b(inc|ltee|ltd|enr|senc)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  /* Clé stable d'une ligne : onglet + NIV et client (un même véhicule reloué à un autre client reste suivi), sinon # stock,
     sinon le début du texte de la ligne. Ne dépend pas du numéro de ligne : un tri du classeur ne change rien. */
  function cleLigne(s, l) {
    var f = l.f || {}, v = cleNiv(f.vin), st = cleNiv(f.stock), id;
    if (v.length >= 11) id = 'v:' + v + (f._clientCle ? '~' + f._clientCle.slice(0, 40) : '');
    else if (st) id = 's:' + st + (f._clientCle ? '~' + f._clientCle.slice(0, 40) : '');
    else id = 't:' + AMX.texteCherche((l.c || []).filter(Boolean).slice(0, 3).join(' ')).replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80);
    return (s.cle + '|' + id).slice(0, 160);
  }
  /* Colonne NOTE (ajoutée par Maxime le 29 oct.) : lue dans les colonnes de la ligne si le script ne la nomme pas encore. */
  function colNote(s, l) {
    var ent = (l.b && s.blocs && s.blocs[l.b]) || s.entetes || [];
    for (var i = 0; i < ent.length; i++) if (/^notes?$/.test(AMX.texteCherche(ent[i] || '').trim())) return i;
    return -1;
  }
  function indexContrats(rep) {
    var idx = { vin: {}, fin: {}, stock: {} };
    (rep.sources || []).forEach(function (s) {
      if (s.type !== 'contrats') return;
      (s._toutes || s.lignes || []).forEach(function (l) {
        var v = cleNiv(l.f.vin), st = cleNiv(l.f.stock), info = { s: s, l: l };
        if (v.length >= 11) idx.vin[v] = info;
        if (v.length >= 8) idx.fin[v.slice(-8)] = info;
        if (/^LOC\d{3,}$/.test(st)) idx.stock[st] = info;
      });
    });
    return idx;
  }
  function contratDe(idx, f) {
    var v = cleNiv(f.vin), st = cleNiv(f.stock);
    if (v.length >= 11 && idx.vin[v]) return idx.vin[v];
    if (v.length >= 8 && idx.fin[v.slice(-8)]) return idx.fin[v.slice(-8)];
    if (st && idx.stock[st] && (!v || !cleNiv(idx.stock[st].l.f.vin))) return idx.stock[st];
    return null;
  }
  /* 3 déc. (Maxime) : montant manquant = 500 $ par mois pour toutes les concessions sauf JFK, « à moins que le montant soit
     déjà inscrit autrement » (colonne du coût, sinon paiement du contrat au calculateur). Affiché seulement : le classeur ne
     change pas. */
  var MOIS_DEFAUT = 500;
  var PAS_LOUE = /^(vendu|demande de|pas encore)/;
  var CONCESSIONS = [['stm', 'Ste-Marie', /\b(stm|ste marie|sainte marie|courtoisie)\b/], ['hawks', 'Hawkesbury', /\bhawk/], ['hyundai', 'Hyundai Longueuil', /\bhyundai\b/], ['vw', 'VW Brossard', /\b(volks\w*|vw)\b/], ['bmw', 'BMW Sherbrooke', /\bbmw\b/]];
  function concession(loueA) {
    var t = AMX.texteCherche(loueA || '').replace(/[^a-z0-9]+/g, ' ');
    if (!t || /\bjfk\b/.test(t)) return null;
    /* une autre concession l'emporte sur le seul mot « courtoisie » */
    var c = CONCESSIONS.slice(1).filter(function (x) { return x[2].test(t); })[0] || (CONCESSIONS[0][2].test(t) ? CONCESSIONS[0] : null);
    return c ? { cle: c[0], nom: c[1] } : null;
  }
  function poserMois(f) {
    var c = concession(f.loueA), m = f._contratMaitre && f._contratMaitre.l.f;
    f._groupe = c ? 'cie:' + c.cle : (f._clientCle || ''); f._groupeNom = c ? c.nom : (f._client || 'Non inscrit');
    f._mois = undefined; f._moisSource = '';
    if (typeof f.cout === 'number' && f.cout > 0) { f._mois = f.cout; f._moisSource = 'classeur'; }
    else if (m && typeof m.paiement === 'number' && m.paiement > 0) { f._mois = m.paiement; f._moisSource = 'contrat'; }
    else if (f._actif && c && !/\bjfk\b/i.test(f.loueAAvant || '')) {   /* 16 déc. : une location passée de JFK à Ste-Marie reste sans montant par défaut (règle du 3 déc.) */
       f._mois = MOIS_DEFAUT; f._moisSource = 'defaut'; }
  }
  function preparer(rep) {
    var auj = aujourdhui(), idxV = indexVendus(rep), idxC = indexContrats(rep), masques = cache.masques || {};
    (rep.sources || []).forEach(function (s) {
      if (!s._toutes) { try { Object.defineProperty(s, '_toutes', { value: s.lignes || [], enumerable: false, configurable: true, writable: true }); } catch (eT) { s._toutes = s.lignes || []; } }
      s._toutes.forEach(function (l) {
        var f = l.f || (l.f = {});
        try { Object.defineProperty(l, '_src', { value: s, enumerable: false, configurable: true }); } catch (e0) {}
        if (f.note === undefined) { var iN = colNote(s, l); if (iN >= 0 && l.c[iN]) f.note = l.c[iN]; }
        var nomC = (s.type === 'flotte' || s.type === 'vendus') && !f.vin ? '' : clientDe(s.type, f);   /* une ligne de dépôt (sans NIV) n'a pas de client */
        f._client = nomC ? String(nomC).replace(/\s+/g, ' ').trim() : ''; f._clientCle = f._client ? cleClient(f._client) : '';
        if (s.type === 'flotte' || s.type === 'vendus') {
          f._loc = typeLoc(f);
          f._vendu = s.type === 'flotte' ? vendu(idxV, f) : null;
          try { Object.defineProperty(f, '_contratMaitre', { value: s.type === 'flotte' ? contratDe(idxC, f) : null, enumerable: false, configurable: true, writable: true }); } catch (eC) {}
          f._actif = s.type === 'flotte' && !!f.vin && !f.retour && !f.retourTexte && !f._vendu && !!f.loueA && !PAS_LOUE.test(AMX.texteCherche(f.loueA));
          poserMois(f);
          var al = [];
          if (s.type === 'flotte') {
            if (f._actif && f._loc === 'LEASE' && !f.rdprm) al.push(['rdprm', 'RDPRM non noté']);
            if (f._actif && !f.contrat && !f.contratTexte) al.push(['contrat', 'Sans date de contrat']);
            if ((f.retour || f.retourTexte) && !f.payeFp) al.push(['fp', 'Retourné, floor plan pas payé']);
            if ((f.retour || f.retourTexte) && f.rdprm && !f.radiation) al.push(['radiation', 'Retourné, RDPRM pas radié']);
          }
          f._alertes = al;
        }
        if (s.type === 'achats') {
          f._doublon = false;
          f._note = typeof f.prixPaye !== 'number' && typeof f.prixVente !== 'number' && typeof f.profit !== 'number';
          f._vehicule = [f.annee, f.marque, f.modeleNom].filter(Boolean).join(' ');
        }
        if (s.type === 'contrats') {
          if (f.debut && f.duree) { f._fin = plusMois(f.debut, Math.round(f.duree)); f._joursFin = joursEntre(auj, f._fin); }
          if (f.prochain) f._joursProchain = joursEntre(auj, f.prochain);
          f._incomplet = /incomplet/i.test(f.statut || '');
        }
        f._cle = cleLigne(s, l); f._masque = masques[f._cle] || null;
      });
      s.lignes = s._toutes.filter(function (l) { return !l.f._masque; });
      try { Object.defineProperty(s, 'masquees', { value: s._toutes.filter(function (l) { return !!l.f._masque; }), enumerable: false, configurable: true, writable: true }); } catch (eM) { s.masquees = []; }
      /* Achats / revente : un véhicule inscrit dans les deux tableaux de l'onglet (même NIV) ne compte qu'une fois — la ligne la plus basse gagne. */
      if (s.type === 'achats') {
        var vu = {};
        for (var i = (s.lignes || []).length - 1; i >= 0; i--) { var f2 = s.lignes[i].f, v = String(f2.vin || '').toUpperCase(); if (f2._note || !/^[A-Z0-9]{11,17}$/.test(v)) continue; if (vu[v]) f2._doublon = true; else vu[v] = true; }
      }
    });
    /* 16 déc. (S7CAB45C414) : un véhicule marqué « revenu » dans ScanAutomax paraît aussi dans l'onglet Vendus
       (s'il n'y est pas déjà). La ligne reste celle de la flotte : Rouvrir, Modifier et les papiers marchent pareil. */
    var flottesBase = (rep.sources || []).filter(function (s) { return s.type === 'flotte' && s.base; });
    (rep.sources || []).forEach(function (sv) {
      if (sv.type !== 'vendus') return;
      flottesBase.forEach(function (sf) {
        (sf.lignes || []).forEach(function (l) {
          var f = l.f || {};
          if (!(f.retour || f.retourTexte) || f._vendu) return;
          var f2 = Object.assign({}, f); f2._retourScan = true;
          var l2 = { r: l.r, c: l.c, f: f2 };
          try { Object.defineProperty(l2, '_src', { value: sf, enumerable: false, configurable: true }); } catch (eR) {}
          sv.lignes.push(l2);
        });
      });
    });
    return rep;
  }

  /* ------------------------------------------------------------------------------- section */
  AMX.section('lmb', {
    titre: 'LMB', icone: 'kpi', ordre: 52,
    visible: function () { return peutVoir(); },
    monter: function (conteneur, ctx) { return new Lmb(conteneur, ctx); }
  });
  AMX.lmb = { charger: charger, vider: function () { cache = { rep: null, le: 0, enCours: null, copieLe: 0, masques: {}, masquesLus: false }; try { if (AMX.cacheLocal) AMX.cacheLocal.oublier('lmb_masques'); } catch (e) {} } };

  function Lmb(conteneur, ctx) {
    css();
    var self = this;
    this.conteneur = conteneur; this.detruit = false;
    this.vue = (ctx && ctx.params && (ctx.params.page || ctx.params.vue)) || 'actives';
    this.q = ''; this.filtres = {}; this.client = ''; this.explicites = {};
    this.erreur = '';
    AMX.vider(conteneur);
    var page = h('div.page'); conteneur.appendChild(page); conteneur = page;
    this.btnNouvelle = h('button.btn.primaire.lmb-gros', { type: 'button', text: '+ Nouvelle location', onclick: function () { self.nouvelle(); } });
    this.btnRafraichir = h('button.btn', { type: 'button', text: 'Rafraîchir', onclick: function () { self.charger(true); } });
    this.btnExport = h('button.btn', { type: 'button', text: 'Exporter (Excel)', onclick: function () { self.exporter(); } });
    this.btnSources = h('button.btn', { type: 'button', text: 'Onglets connectés', onclick: function () { self.ouvrirSources(); } });
    this.btnOuvrir = h('button.btn', { type: 'button', text: 'Ouvrir le classeur', onclick: function () { var s = self.sourceVue() || (self.rep && self.rep.sources[0]); if (s && s.lien) window.open(s.lien, '_blank', 'noopener'); } });
    this.btnContrats = h('button.btn', { type: 'button', text: 'Contrats', onclick: function () { self.contrats(); } });
    this.btnReglages = h('button.btn', { type: 'button', text: 'Réglages des contrats', onclick: function () { self.reglages(); } });
    this.btnChanger = h('button.btn', { type: 'button', text: 'Changer un client partout', title: 'Passer toutes les locations d\'un client au nom d\'un autre, avec une note', onclick: function () { self.changerClient(); } });
    this.elSous = h('p');
    conteneur.appendChild(h('div.entete-page', [
      h('div', [h('h1', 'Location LMB'), this.elSous]),
      h('div.actions', AMX.actionsEntete([this.btnRafraichir, this.btnExport, this.btnSources, this.btnOuvrir, this.btnReglages, this.btnChanger, this.btnContrats, this.btnNouvelle], [this.btnContrats, this.btnNouvelle]))
    ]));
    this.elVues = h('div.lmb-vues');
    this.inRecherche = h('input.saisie.recherche', { type: 'search', placeholder: 'Chercher : stock, NIV, client, plaque, modèle, montant…', autocomplete: 'off', 'aria-label': 'Chercher dans LMB' });
    this.elPastilles = h('div.lmb-pastilles');
    this.elPortee = h('div');
    this.elKpis = h('div.kpis');
    this.elCorps = h('div');
    conteneur.appendChild(this.elVues);
    this.selClient = h('select.saisie.lmb-client', { 'aria-label': 'Filtrer par client' });
    this.selClient.addEventListener('change', function () { self.choisirClient(self.selClient.value); });
    conteneur.appendChild(h('div.lmb-filtres', [this.inRecherche, this.selClient, this.elPastilles]));
    conteneur.appendChild(this.elPortee);
    conteneur.appendChild(this.elKpis);
    conteneur.appendChild(this.elCorps);
    var relancer = AMX.debounce(function () { self.q = self.inRecherche.value; self.rafraichir(); }, 160);
    this.inRecherche.addEventListener('input', relancer);
    this.inRecherche.addEventListener('keydown', function (e) { if (e.key === 'Escape') { self.inRecherche.value = ''; self.q = ''; self.rafraichir(); } });
    if (cache.rep) { this.rep = cache.rep; this.rendre(); }
    else {
      this.elCorps.appendChild(AMX.chargeur('Location LMB'));
      if (AMX.cacheLocal && AMX.cacheLocal.lireGz) AMX.cacheLocal.lireGz('lmb', 7 * 864e5).then(function (o) { if (o && o.donnees && !self.rep && !self.detruit && Array.isArray(o.donnees.sources)) { self.rep = preparer(o.donnees); cache.copieLe = o.quand; self.rendre(); } }).catch(function () {});
    }
    this.selection = AMX.modeSelection ? AMX.modeSelection({ liste: this.elCorps, selecteur: 'tr',
      actions: [{ texte: 'Ne plus suivre', action: function (cles, fini) { self.masquer(self.lignesDeCles(cles), true, fini); } }] }) : null;
    this.charger(false);
    chargerMasques().then(function (ok) { if (ok && self.rep && !self.detruit) { self.rep = preparer(self.rep); self.rendre(); } });
  }
  Lmb.prototype.lignesDeCles = function (cles) {
    var voulu = {}, out = []; (cles || []).forEach(function (c) { voulu[c] = true; });
    this.sources().forEach(function (s) { (s._toutes || s.lignes || []).forEach(function (l) { if (voulu[l.f._cle]) { out.push(l); voulu[l.f._cle] = false; } }); });
    return out;
  };
  /* Retirer du suivi (masquer = true) ou remettre (false). Rien n'est écrit dans le classeur. */
  Lmb.prototype.masquer = function (lignes, masquer, fini) {
    var self = this, n = lignes.length;
    if (!n) return Promise.resolve(false);
    var envoyer = function (raison) {
      var titres = {}; lignes.forEach(function (l) { titres[l.f._cle] = (titreLigne(l._src || self.sourceVue(), l) || '').slice(0, 90); });
      return AMX.post({ action: 'lmbSources', op: 'masquer', cles: lignes.map(function (l) { return l.f._cle; }), masquer: masquer, raison: raison || '', titres: titres }, { delai: 30000 }).then(function (d) {
        if (!d || d.refuse) throw new Error((d && d.erreur) || 'Refusé.');
        if (d.ok === false) throw new Error(/op[ée]ration inconnue/i.test(d.erreur || '') ? 'Le script n\'est pas à jour — déployez la version qui contient « Ne plus suivre ».' : (d.erreur || 'Refusé.'));
        if (!d.masques) throw new Error('Le script n\'est pas à jour — déployez la version qui contient « Ne plus suivre ».');
        poserMasques(d.masques);
        if (self.rep) self.rep = preparer(self.rep);
        if (fini) fini();
        self.rendre();
        AMX.toast(masquer ? pluriel(n, 'ligne') + ' retirée' + (n > 1 ? 's' : '') + ' du suivi (rien n\'est effacé)' : pluriel(n, 'ligne') + ' remise' + (n > 1 ? 's' : '') + ' au suivi', 'ok');
        return true;
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    };
    if (!masquer) return envoyer('');
    var inRaison = h('input.saisie', { type: 'text', maxlength: '120', placeholder: 'Raison (facultatif) : terminé, doublon, essai…', autocomplete: 'off' });
    var titre1 = n === 1 ? (titreLigne(lignes[0]._src || this.sourceVue(), lignes[0]) || 'cette ligne') : '';
    AMX.modale({ titre: n === 1 ? 'Ne plus suivre « ' + titre1 + ' »' : 'Ne plus suivre ' + n + ' lignes', proteger: false,
      corps: h('div', [
        h('p', { style: { margin: '0 0 10px' }, text: 'Rien n\'est effacé : ' + (n === 1 ? 'la ligne reste' : 'les lignes restent') + ' dans le classeur Google. ' + (n === 1 ? 'Elle disparaît' : 'Elles disparaissent') + ' de cette page et des chiffres ; « Retirés du suivi », au bas de l\'onglet, permet de ' + (n === 1 ? 'la' : 'les') + ' remettre.' }),
        h('label.champ', [h('span', { text: 'Raison' }), inRaison])
      ]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Ne plus suivre', classe: 'primaire', action: function () { return envoyer(inRaison.value.trim()); } }] });
    setTimeout(function () { try { inRaison.focus(); } catch (e) {} }, 50);
    return Promise.resolve(true);
  };
  AMX.lmb.Vue = Lmb; AMX.lmb.outils = { envoyer: envoyer, dateCourte: dateCourte };   /* 15 déc. : lmb-dossiers.js */
  Lmb.prototype.demonter = function () { this.detruit = true; if (this.selection && this.selection.actif()) this.selection.quitter(); };
  /* 3 déc. : gestes du menu de gauche de LMB (?geste=nouvelle|contrats|reglages) ; l'adresse revient à la page pour pouvoir recliquer. */
  Lmb.prototype.gesteDemande = function (g) {
    if (!g) return;
    if (this.rep && !this.rep.base) { AMX.toast('Faites d\'abord la reprise des locations.', 'attention'); return; }
    history.replaceState(null, '', '#/vente/lmb?page=' + encodeURIComponent(this.vue));
    if (g === 'nouvelle') this.nouvelle(); else if (g === 'contrats') this.contrats(); else if (g === 'reglages') this.reglages();
  };
  Lmb.prototype.naviguer = function (ctx) { var p = (ctx && ctx.params) || {}; if (p.page || p.vue) { this.vue = p.page || p.vue; this.filtres = {}; this.explicites = {}; this.rendre(); } this.gesteDemande(p.geste); if (p.q !== undefined) { this.inRecherche.value = p.q; this.q = p.q; this.rafraichir(); } };
  Lmb.prototype.charger = function (force) {
    var self = this;
    if (force) { this.btnRafraichir.disabled = true; this.btnRafraichir.textContent = 'Lecture…'; }
    charger(force).then(function (d) {
      if (self.detruit) return;
      self.btnRafraichir.disabled = false; self.btnRafraichir.textContent = 'Rafraîchir';
      self.erreur = ''; self.rep = preparer(d); self.rendre();
      if (force) AMX.toast('À jour', 'ok');
    }, function (e) {
      if (self.detruit) return;
      self.btnRafraichir.disabled = false; self.btnRafraichir.textContent = 'Rafraîchir';
      self.erreur = AMX.erreurTexte(e);
      if (!self.rep) { AMX.vider(self.elCorps); self.elCorps.appendChild(h('div.lmb-vide', { text: self.erreur })); }
      else AMX.toast(self.erreur + ' (copie affichée)', 'erreur');
      self.rendreSous();
    });
  };
  Lmb.prototype.sourceVue = function () { var v = this.vue; return (this.rep && this.rep.sources || []).filter(function (s) { return s.cle === v; })[0] || null; };
  Lmb.prototype.sources = function (type) { return (this.rep && this.rep.sources || []).filter(function (s) { return !type || s.type === type; }); };
  Lmb.prototype.rendreSous = function () {
    var d = this.rep, t = [];
    t.push('Compagnie de location');
    if (d && d.luLe) t.push((cache.copieLe ? 'copie du ' + AMX.copieTexte(cache.copieLe) : 'lus ' + AMX.fmtDate(d.luLe, true).replace(/^\S+\s/, 'à ')));
    if (this.erreur && d) t.push('mise à jour impossible : ' + this.erreur);
    this.elSous.textContent = t.join(' · ');
  };
  /* Lignes qui passent la recherche (toutes les colonnes de l'onglet). */
  Lmb.prototype.trouvees = function (s) {
    var q = this.q, cle = this.client, nom = this.clientNom();
    return (s.lignes || []).filter(function (l) {
      if (!AMX.correspond(l.c, q)) return false;
      if (!cle) return true;
      if (s.type === 'libre') return AMX.correspond(l.c, nom);
      return l.f._clientCle === cle;
    });
  };
  /* Les clients de tous les onglets (la graphie la plus fréquente), avec leur nombre de lignes. */
  Lmb.prototype.clients = function () {
    var par = {};
    this.sources().forEach(function (s) {
      if (s.type === 'libre') return;
      (s.lignes || []).forEach(function (l) {
        var k = l.f._clientCle; if (!k) return;
        var c = par[k] || (par[k] = { cle: k, n: 0, noms: {} });
        c.n++; c.noms[l.f._client] = (c.noms[l.f._client] || 0) + 1;
      });
    });
    return Object.keys(par).map(function (k) {
      var c = par[k], noms = Object.keys(c.noms).sort(function (a, b) { return c.noms[b] - c.noms[a]; });
      return { cle: k, nom: noms[0], n: c.n };
    }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  };
  Lmb.prototype.clientNom = function () {
    var cle = this.client; if (!cle) return '';
    var c = (this.listeClients || []).filter(function (x) { return x.cle === cle; })[0];
    return c ? c.nom : cle;
  };
  /* 29 oct. (Maxime) : « quand je choisis, le premier filtre se fait automatiquement » — un client absent de l'onglet ouvert
     mène au premier onglet où il a des lignes, et les pastilles repartent du premier filtre qui a des lignes. */
  Lmb.prototype.choisirClient = function (cle) {
    var self = this;
    this.client = cle || ''; this.explicites = {}; this.filtres = {};
    if (this.client && this.vue !== 'resume' && this.vue !== 'actives') {
      var s0 = this.sourceVue();
      if (!s0 || !this.trouvees(s0).length) {
        var autre = this.sources().filter(function (s) { return !s.erreur && self.trouvees(s).length; })[0];
        if (autre) this.vue = autre.cle;
      }
    }
    this.rendre();
  };
  Lmb.prototype.rendreClients = function () {
    var self = this, sel = this.selClient;
    this.listeClients = this.clients();
    AMX.vider(sel);
    sel.appendChild(h('option', { value: '', text: 'Tous les clients (' + this.listeClients.length + ')' }));
    this.listeClients.forEach(function (c) { sel.appendChild(h('option', { value: c.cle, text: c.nom + ' — ' + c.n, selected: c.cle === self.client ? true : undefined })); });
    if (this.client && !this.listeClients.some(function (c) { return c.cle === self.client; })) this.client = '';
    sel.value = this.client;
  };

  Lmb.prototype.rendre = function () {
    if (this.detruit || !this.rep) return;
    var self = this;
    if (this.vue !== 'resume' && this.vue !== 'actives' && !(this.vue === 'dossiers' && this.rendreDossiers) && !this.sourceVue()) this.vue = 'actives';
    this.rendreSous();
    AMX.vider(this.elVues);
    var bouton = function (cle, titre, n, erreur) {
      return h('button' + (self.vue === cle ? '.actif' : '') + (erreur ? '.erreur' : ''), { type: 'button', onclick: function () { self.vue = cle; self.filtres = {}; self.explicites = {}; self.rendre(); } }, [titre, n !== null ? h('span.n', { text: AMX.fmtNombre(n) }) : null]);
    };
    var nAct = this.actives().length;
    this.elVues.appendChild(bouton('actives', 'Locations actives', nAct));
    this.elVues.appendChild(bouton('resume', 'Résumé', null));
    if (this.rendreDossiers) this.elVues.appendChild(bouton('dossiers', 'Dossiers papier', null));   /* 15 déc. : lmb-dossiers.js */
    var autres = h('select.saisie.lmb-autres', { 'aria-label': 'Autres onglets', onchange: function () { if (!autres.value) return; self.vue = autres.value; self.filtres = {}; self.explicites = {}; self.rendre(); } }, [h('option', { value: '', text: 'Autres onglets…' })].concat(this.sources().map(function (s) { return h('option', { value: s.cle, text: s.nom + (s.erreur ? ' (à partager)' : ' — ' + (s.lignes || []).length) }); })));
    autres.value = this.sourceVue() ? this.vue : '';
    this.elVues.appendChild(autres);
    var fm = fichierMaitre(this.rep), base = !!this.rep.base;
    this.btnNouvelle.hidden = this.btnContrats.hidden = !base;
    if (!base) this.elVues.appendChild(h('a.lmb-maitre', { href: fm.lien, target: '_blank', rel: 'noopener', title: fm.nom + ' — soldes, échéanciers et calculs des locations long terme' }, ['Fichier maître de calcul ↗']));
    var sv = this.sourceVue();
    this.btnOuvrir.hidden = !!(sv && sv.base) || (base && !sv);
    this.btnOuvrir.textContent = sv && sv.type === 'contrats' ? 'Ouvrir le fichier maître' : 'Ouvrir le classeur';
    this.rendreClients();
    this.rafraichir();
    if (AMX.rafraichirSousBarre) setTimeout(function () { if (!self.detruit) AMX.rafraichirSousBarre(); }, 0);   /* le menu de gauche suit la vue */
  };
  Lmb.prototype.rafraichir = function () {
    if (!this.rep) return;
    if (!this.sourceVue() && this.selection && this.selection.actif()) this.selection.quitter();
    if (this.vue === 'actives') this.rendreActives(); else if (this.vue === 'resume') this.rendreResume(); else if (this.vue === 'dossiers') this.rendreDossiers(); else this.rendreSource(this.sourceVue());
  };

  /* ------------------------------------------------------------------------------- résumé */
  Lmb.prototype.rendreResume = function () {
    var self = this, q = this.q;
    AMX.vider(this.elPastilles);
    var flotte = [], contrats = [], achats = [], toutes = 0;
    this.sources().forEach(function (s) {
      var l = self.trouvees(s); toutes += l.length;
      if (s.type === 'flotte') flotte = flotte.concat(l);
      if (s.type === 'contrats') contrats = contrats.concat(l);
      if (s.type === 'achats') achats = achats.concat(l.filter(function (x) { return garde('achats', 'tous', x); }));
    });
    AMX.porteeChiffres(this.elPortee, { n: toutes, unite: ['ligne', 'lignes'], contexte: 'tous les onglets connectés', filtres: [this.client ? 'Client : ' + this.clientNom() : '', q.trim() ? '« ' + q.trim() + ' »' : ''], effacer: function () { self.effacerFiltres(); } });
    var actifs = flotte.filter(function (l) { return l.f._actif; });
    var lease = actifs.filter(function (l) { return l.f._loc === 'LEASE'; }).length, rental = actifs.filter(function (l) { return l.f._loc === 'RENTAL'; }).length;
    var revenu = somme(actifs, '_mois'), avecCout = actifs.filter(function (l) { return l.f._mois > 0; }).length;
    var solde = somme(contrats, 'solde'), interet = somme(contrats, 'interetJour');
    var sept = contrats.filter(function (l) { return l.f._joursProchain !== undefined && l.f._joursProchain >= 0 && l.f._joursProchain <= 7; });
    var profit = somme(achats, 'profit');
    AMX.vider(this.elKpis);
    /* 29 oct. (Maxime) : « quand je clique sur une icône, on doit voir le détail du clic » — chaque chiffre ouvre ses lignes. */
    var tuile = function (valeur, libelle, sous, vue, classe, detail) {
      return h('button.kpi' + (classe ? '.' + classe : ''), { type: 'button', title: 'Voir le détail', onclick: function () { if (detail) self.ouvrirDetail(Object.assign({ titre: libelle, total: valeur, aller: vue }, detail)); else if (vue) { self.vue = vue.cle; self.filtres = vue.filtres || {}; self.explicites = {}; self.rendre(); } } }, [h('span.libelle', { text: libelle }), h('span.valeur', { text: valeur }), sous ? h('span.sous', { text: sous }) : null]);
    };
    var cleFlotte = (this.sources('flotte')[0] || {}).cle, cleContrats = (this.sources('contrats')[0] || {}).cle, cleAchats = (this.sources('achats')[0] || {}).cle;
    var vendusRetires = flotte.filter(function (l) { return l.f._vendu; }).length;
    this.elKpis.appendChild(tuile(AMX.fmtNombre(actifs.length), 'Véhicules en location', lease + ' LEASE · ' + rental + ' RENTAL · ' + (actifs.length - lease - rental) + ' autres' + (vendusRetires ? ' · ' + vendusRetires + ' vendu' + (vendusRetires > 1 ? 's' : '') + ' retiré' + (vendusRetires > 1 ? 's' : '') : ''), cleFlotte ? { cle: cleFlotte } : null, null, { lignes: actifs, droite: function (l) { return l.f._loc + (typeof l.f.cout === 'number' ? ' · ' + argent2(l.f.cout) + ' / mois' : ''); } }));
    this.elKpis.appendChild(tuile(argent(revenu), 'Location mensuelle', avecCout ? 'moyenne ' + argent(revenu / avecCout) + ' · ' + pluriel(avecCout, 'véhicule') : 'coût de location non inscrit', cleFlotte ? { cle: cleFlotte } : null, null, { lignes: actifs.filter(function (l) { return l.f._mois > 0; }), valeur: '_mois' }));
    if (this.sources('contrats').length) {
      this.elKpis.appendChild(tuile(argent(solde), 'Solde des contrats', pluriel(contrats.length, 'contrat') + ' · intérêt ' + argent2(interet) + ' / jour', cleContrats ? { cle: cleContrats } : null, null, { lignes: contrats, valeur: 'solde', droite: function (l) { return typeof l.f.interetJour === 'number' ? 'intérêt ' + argent2(l.f.interetJour) + ' / jour' : ''; } }));
      this.elKpis.appendChild(tuile(argent(somme(sept, 'paiement')), 'Prélèvements 7 jours', pluriel(sept.length, 'contrat'), cleContrats ? { cle: cleContrats, filtres: { contrats: 'prochain' } } : null, null, { lignes: sept, valeur: 'paiement', droite: function (l) { return l.f.prochain ? 'le ' + dateCourte(l.f.prochain) : ''; } }));
      this.elKpis.appendChild(tuile(argent(somme(contrats, 'encaisse')), 'Encaissé à ce jour', 'intérêt gagné ' + argent(somme(contrats, 'interetGagne')), cleContrats ? { cle: cleContrats } : null, null, { lignes: contrats, valeur: 'encaisse', droite: function (l) { return typeof l.f.interetGagne === 'number' ? 'intérêt ' + argent(l.f.interetGagne) : ''; } }));
    }
    if (this.sources('achats').length) this.elKpis.appendChild(tuile(argent(profit), 'Profit achats / revente', pluriel(achats.length, 'transaction'), cleAchats ? { cle: cleAchats } : null, null, { lignes: achats, valeur: 'profit', droite: function (l) { return typeof l.f.prixVente === 'number' ? 'vendu ' + argent(l.f.prixVente) : ''; } }));

    AMX.vider(this.elCorps);
    var grille = h('div.lmb-grille');
    if ((q && q.trim()) || this.client) grille.appendChild(this.carteResultats());
    grille.appendChild(this.carteAlertes(flotte, contrats));
    grille.appendChild(this.carteNotes(flotte));
    grille.appendChild(this.carteLocataires(actifs));
    if (this.sources('contrats').length) {
      grille.appendChild(this.cartePrelevements(contrats));
      grille.appendChild(this.carteFins(contrats));
    }
    grille.appendChild(this.carteSources());
    this.elCorps.appendChild(grille);
  };
  function carte(titre, droite, corps, large) {
    return h('div.carte' + (large ? '.large' : ''), [h('div.carte-entete', [h('h2', titre), droite || null]), h('div.carte-corps', [corps])]);
  }
  Lmb.prototype.effacerFiltres = function () { this.inRecherche.value = ''; this.q = ''; this.client = ''; this.selClient.value = ''; this.rafraichir(); };
  Lmb.prototype.carteResultats = function () {
    var self = this, ul = h('ul.lmb-liste-simple'), n = 0;
    this.sources().forEach(function (s) {
      self.trouvees(s).slice(0, 40).forEach(function (l) {
        n++;
        ul.appendChild(h('li.cliquable', { onclick: function () { self.detail(s, l); } }, [
          h('div.g', [h('b', { text: titreLigne(s, l) }), h('span', { text: s.nom + ' · ' + sousLigne(s, l) })]),
          h('div.d', [h('span.puce', { text: TYPES[s.type] || 'Onglet' })])
        ]));
      });
    });
    if (!n) ul.appendChild(h('li', [h('span.doux', { text: 'Rien ne correspond.' })]));
    return carte(this.client && !this.q.trim() ? 'Tout pour ' + this.clientNom() : 'Résultats de la recherche', h('span.doux', { text: n >= 40 ? '40 premiers par onglet' : '' }), ul, true);
  };
  Lmb.prototype.carteAlertes = function (flotte, contrats) {
    var self = this, ul = h('ul.lmb-liste-simple'), cleF = (this.sources('flotte')[0] || {}).cle, cleC = (this.sources('contrats')[0] || {}).cle;
    var compte = function (code) { return flotte.filter(function (l) { return (l.f._alertes || []).some(function (a) { return a[0] === code; }); }).length; };
    var lignes = [
      ['rdprm', 'Baux (LEASE) sans RDPRM noté au classeur', 'Colonne « RDPRM » vide. Un bail de plus d\'un an se publie au RDPRM dans les 7 jours (art. 1852 C.c.Q.) pour être opposable aux tiers.', compte('rdprm'), 'rouge', cleF, { flotte: 'al:rdprm' }],
      ['radiation', 'Retournés : RDPRM pas radié', 'Radier l\'inscription une fois le véhicule revenu.', compte('radiation'), 'ambre', cleF, { flotte: 'al:radiation' }],
      ['fp', 'Retournés : floor plan pas payé', 'Colonne « Payé floor plan » vide.', compte('fp'), 'ambre', cleF, { flotte: 'al:fp' }],
      ['contrat', 'Loués sans date de contrat', 'Véhicule au nom d\'un locataire, sans date du contrat de location.', compte('contrat'), 'ambre', cleF, { flotte: 'al:contrat' }]
    ];
    if (this.sources('contrats').length) {
      lignes.push(['fin90', 'Contrats qui finissent dans 90 jours', 'Prévoir le rachat (valeur résiduelle) ou le retour.', contrats.filter(function (l) { return l.f._joursFin !== undefined && l.f._joursFin >= 0 && l.f._joursFin <= 90; }).length, 'ambre', cleC, { contrats: 'fin90' }]);
      lignes.push(['incomplet', 'Contrats incomplets dans le calculateur', 'Prix, durée, date, paiement, taux ou jour de prélèvement manquant à la feuille source.', contrats.filter(function (l) { return l.f._incomplet; }).length, 'rouge', cleC, { contrats: 'incomplet' }]);
    }
    lignes.forEach(function (a) {
      if (!a[5]) return;
      var classe = a[3] ? a[4] : 'ok';
      ul.appendChild(h('li' + (a[3] ? '.cliquable' : ''), { onclick: a[3] ? function () { self.vue = a[5]; self.filtres = a[6]; self.rendre(); } : null }, [
        h('div.g', [h('b', { text: a[1] }), h('span', { text: a[2] })]), h('div.d', [h('span.lmb-alerte-n.' + classe, { text: a[3] ? String(a[3]) : '✓' })])
      ]));
    });
    return carte('À surveiller', null, ul);
  };
  /* 29 oct. (Maxime) : la colonne NOTE du classeur des locations, dans le résumé — les véhicules en location d'abord. */
  Lmb.prototype.carteNotes = function (flotte) {
    var self = this, s = this.sources('flotte')[0], avec = flotte.filter(function (l) { return l.f.note; });
    avec.sort(function (a, b) { return (b.f._actif ? 1 : 0) - (a.f._actif ? 1 : 0) || String(a.f.stock || '').localeCompare(String(b.f.stock || ''), 'fr', { numeric: true }); });
    var ul = h('ul.lmb-liste-simple');
    avec.slice(0, 25).forEach(function (l) {
      ul.appendChild(h('li.cliquable', { onclick: function () { self.detail(l._src || s, l); } }, [
        h('div.g', { style: { flex: '1' } }, [h('b', { text: titreLigne(l._src || s, l) || '—' }), h('span', { text: [l.f.loueA, l.f._actif ? (l.f._loc || '') : (l.f._vendu ? 'vendu' : (l.f.retour || l.f.retourTexte ? 'retourné' : ''))].filter(Boolean).join(' · ') }), h('span.lmb-note', { text: l.f.note })])
      ]));
    });
    if (!avec.length) ul.appendChild(h('li', [h('span.doux', { text: s ? 'Aucune note dans la colonne NOTE.' : 'Onglet des locations non connecté.' })]));
    var droite = avec.length && s ? h('button.btn.petit', { type: 'button', text: avec.length > 25 ? 'Les ' + avec.length + ' notes' : 'Voir dans la liste', onclick: function () { self.vue = s.cle; self.filtres = { flotte: 'note' }; self.explicites = { flotte: true }; self.rendre(); } }) : null;
    return carte('Notes des locations' + (avec.length ? ' (' + avec.length + ')' : ''), droite, ul);
  };
  Lmb.prototype.carteLocataires = function (actifs) {
    var self = this, par = {};
    actifs.forEach(function (l) { var k = l.f._client || 'Non inscrit', cle = l.f._clientCle || ''; if (!par[cle]) par[cle] = { nom: k, cle: cle, n: 0, cout: 0 }; par[cle].n++; par[cle].cout += l.f._mois || 0; });
    var liste = Object.keys(par).map(function (k) { return par[k]; }).sort(function (a, b) { return b.n - a.n || b.cout - a.cout; }).slice(0, 10), max = liste.length ? liste[0].n : 1;
    var ul = h('ul.lmb-liste-simple'), cleF = (this.sources('flotte')[0] || {}).cle;
    liste.forEach(function (x) {
      ul.appendChild(h('li.cliquable', { title: 'Filtrer sur ce client', onclick: function () { self.client = x.cle; self.rendre(); } }, [
        h('div.g', { style: { flex: '1' } }, [h('b', { text: x.nom }), h('div.lmb-barre', [h('i', { style: { width: Math.round(100 * x.n / max) + '%' } })])]),
        h('div.d', [h('b', { text: pluriel(x.n, 'véhicule') }), h('span.s', { style: { display: 'block', color: 'var(--encre-3)', fontSize: '12px' }, text: x.cout ? argent(x.cout) + ' / mois' : '' })])
      ]));
    });
    if (!liste.length) ul.appendChild(h('li', [h('span.doux', { text: 'Aucun véhicule en location.' })]));
    return carte('Par locataire', h('span.doux', { text: actifs.length ? 'véhicules en location' : '' }), ul);
  };
  Lmb.prototype.cartePrelevements = function (contrats) {
    var self = this, s = this.sources('contrats')[0];
    var liste = contrats.filter(function (l) { return l.f._joursProchain !== undefined && l.f._joursProchain >= 0 && l.f._joursProchain <= 14; }).sort(function (a, b) { return a.f._joursProchain - b.f._joursProchain; });
    var ul = h('ul.lmb-liste-simple');
    liste.forEach(function (l) {
      ul.appendChild(h('li.cliquable', { onclick: function () { self.detail(s, l); } }, [
        h('div.g', [h('b', { text: (l.f.client || '—') + ' · ' + (l.f.stock || '') }), h('span', { text: dateCourte(l.f.prochain) + (l.f._joursProchain === 0 ? ' (aujourd\'hui)' : ' (dans ' + pluriel(l.f._joursProchain, 'jour') + ')') })]),
        h('div.d', [h('b', { text: argent2(l.f.paiement) })])
      ]));
    });
    if (!liste.length) ul.appendChild(h('li', [h('span.doux', { text: 'Aucun prélèvement dans les 14 prochains jours.' })]));
    return carte('Prochains prélèvements', h('span.doux', { text: liste.length ? argent2(somme(liste, 'paiement')) + ' en 14 jours' : '' }), ul);
  };
  Lmb.prototype.carteFins = function (contrats) {
    var self = this, s = this.sources('contrats')[0];
    var liste = contrats.filter(function (l) { return l.f._joursFin !== undefined && l.f._joursFin >= -30 && l.f._joursFin <= 365; }).sort(function (a, b) { return a.f._joursFin - b.f._joursFin; });
    var ul = h('ul.lmb-liste-simple');
    liste.forEach(function (l) {
      ul.appendChild(h('li.cliquable', { onclick: function () { self.detail(s, l); } }, [
        h('div.g', [h('b', { text: (l.f.client || '—') + ' · ' + (l.f.modele || l.f.stock || '') }), h('span', { text: 'fin ' + dateCourte(l.f._fin) + (l.f._joursFin < 0 ? ' (passée)' : ' (dans ' + pluriel(l.f._joursFin, 'jour') + ')') })]),
        h('div.d', [h('b', { text: argent(l.f.residuelle) }), h('span.s', { style: { display: 'block', color: 'var(--encre-3)', fontSize: '12px' }, text: 'valeur résiduelle' })])
      ]));
    });
    if (!liste.length) ul.appendChild(h('li', [h('span.doux', { text: 'Aucun contrat ne finit dans les 12 prochains mois.' })]));
    return carte('Fins de contrat (12 mois)', h('span.doux', { text: liste.length ? argent(somme(liste, 'residuelle')) + ' de résiduelles' : '' }), ul);
  };
  Lmb.prototype.carteSources = function () {
    var self = this, ul = h('ul.lmb-liste-simple');
    this.sources().forEach(function (s) {
      ul.appendChild(h('li.cliquable', { onclick: function () { if (s.erreur) self.ouvrirSources(); else { self.vue = s.cle; self.filtres = {}; self.rendre(); } } }, [
        h('div.g', [h('b', { text: s.nom }), h('span', { text: (s.classeur || 'classeur') + ' › ' + s.onglet })]),
        h('div.d', [s.erreur ? h('span.puce.alerte', { text: 'À partager', title: s.erreur }) : h('span.puce.ok', { text: pluriel((s.lignes || []).length, 'ligne') }),
          (s.masquees || []).length ? h('span.s', { style: { display: 'block', color: 'var(--encre-3)', fontSize: '12px' }, text: (s.masquees || []).length + ' retirée' + ((s.masquees || []).length > 1 ? 's' : '') + ' du suivi' }) : null])
      ]));
    });
    return carte('Onglets connectés', h('button.btn.petit', { type: 'button', text: 'Gérer', onclick: function () { self.ouvrirSources(); } }), ul, true);
  };

  /* ------------------------------------------------------------------------------- vue d'un onglet */
  function moisEl(f) {
    if (f._moisSource === 'defaut') return [h('span', { style: { color: 'var(--encre-3)', fontStyle: 'italic' }, text: argent2(f._mois) }), h('span.s', { text: 'par défaut' })];
    return [h('span', { text: argent2(f._mois) }), f._moisSource === 'contrat' ? h('span.s', { text: 'du contrat' }) : null];
  }
  /* ------------------------------------------------------------------------------- locations actives (3 déc.) */
  Lmb.prototype.actives = function () {
    var out = []; this.sources('flotte').forEach(function (s) { (s.lignes || []).forEach(function (l) { if (l.f._actif) out.push(l); }); });
    return out;
  };
  Lmb.prototype.rendreActives = function () {
    var self = this, parClient = AMX.memo.lire('lmb_par', 'client') !== 'stock', cle = this.client, q = this.q;
    AMX.vider(this.elPastilles); AMX.vider(this.elKpis); AMX.vider(this.elCorps);
    var err = this.sources('flotte').filter(function (s) { return s.erreur; })[0];
    if (err) { AMX.vider(this.elPortee); this.rendreSource(err); return; }
    if (this.rep.base === null) this.elCorps.appendChild(this.carteReprise());
    this.elPastilles.appendChild(h('div.segment', [['client', 'Par client'], ['stock', 'Par stock']].map(function (x) {
      var actif = (x[0] === 'client') === parClient;
      return h('button' + (actif ? '.actif' : ''), { type: 'button', 'aria-pressed': actif ? 'true' : 'false', text: x[1], onclick: function () { AMX.memo.ecrire('lmb_par', x[0]); self.rendreActives(); } });
    })));
    var liste = this.actives().filter(function (l) { return (!cle || l.f._clientCle === cle) && AMX.correspond(l.c.concat([l.f._groupeNom]), q); });
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: ['location active', 'locations actives'], contexte: '', filtres: [cle ? 'Client : ' + this.clientNom() : '', q.trim() ? '« ' + q.trim() + ' »' : ''], effacer: function () { self.effacerFiltres(); } });
    var def = liste.filter(function (l) { return l.f._moisSource === 'defaut'; }), sans = liste.filter(function (l) { return !l.f._moisSource; });
    var t = function (v, lib, sous, d) { self.elKpis.appendChild(h('button.kpi', { type: 'button', onclick: function () { self.ouvrirDetail(Object.assign({ titre: lib, total: v }, d)); } }, [h('span.libelle', { text: lib }), h('span.valeur', { text: v }), h('span.sous', { text: sous })])); };
    t(AMX.fmtNombre(liste.length), 'Locations actives', '', { lignes: liste, valeur: '_mois' });
    t(argent(somme(liste, '_mois')), 'Par mois', def.length ? 'dont ' + def.length + ' à 500 $ par défaut' : '', { lignes: liste.filter(function (l) { return l.f._mois > 0; }), valeur: '_mois', droite: function (l) { return l.f._moisSource === 'defaut' ? 'par défaut' : ''; } });
    t(AMX.fmtNombre(sans.length), 'Sans montant', 'à inscrire', { lignes: sans });
    /* 15 déc. (SDFE9C022EE, Marie-Émilie) : les LOC mis d'office par ScanAutomax avant le 15 déc., pour les corriger d'un coup
       (ouvrir la location › Modifier › taper votre # stock ou vider la case). */
    var auto = liste.filter(function (l) { return l.f._stockAuto; });
    if (auto.length) t(AMX.fmtNombre(auto.length), '# stock automatique', 'à corriger (LOC mis par ScanAutomax)', { lignes: auto });
    if (!liste.length) { this.elCorps.appendChild(h('div.lmb-vide', { text: 'Aucune location.' })); return; }
    var nVin = {}; this.actives().forEach(function (l) { var v = cleNiv(l.f.vin); nVin[v] = (nVin[v] || 0) + 1; });
    var rangee = function (l) {
      var f = l.f, c = f._contratMaitre && f._contratMaitre.l.f;
      return h('div.lmb-loc-env', [h('button.lmb-loc', { type: 'button', onclick: function () { self.detail(l._src, l); } }, [
        h('span.a', [h('b', { text: f.modele || '—' }), h('span', { text: [f.stock, f.plaque, parClient ? (f._groupeNom !== f._client ? f.loueA : '') : f._groupeNom, f.note].filter(Boolean).join(' · ') }), nVin[cleNiv(f.vin)] > 1 ? h('span.puce.attention', { text: 'NIV en double' }) : null, f._stockAuto ? h('span.puce.attention', { text: '# stock automatique', title: 'Numéro LOC mis par ScanAutomax : Modifier pour taper le vôtre ou le vider' }) : null]),
        h('span.b', c ? [h('b', { text: typeof c.solde === 'number' ? argent(c.solde) : '' }), h('span', { text: c.prochain ? 'prochain ' + dateCourte(c.prochain) : (c.statut || '') })] : []),
        h('span.c', [f._mois ? h('b' + (f._moisSource === 'defaut' ? '.defaut' : ''), { text: argent2(f._mois) }) : h('b.defaut', { text: '—' }), h('span', { text: f._moisSource === 'defaut' ? 'par défaut' : (f._mois ? 'par mois' : '') })])
      ]), h('button.btn.lmb-dette', { type: 'button', text: 'Dette', onclick: function () { self.dette(l); } })]);
    };
    var tri = function (a, b) { return String(a.f.stock || '').localeCompare(String(b.f.stock || ''), 'fr', { numeric: true }); };
    if (!parClient) { this.elCorps.appendChild(h('div.carte', liste.slice().sort(tri).map(rangee))); return; }
    var par = {}; liste.forEach(function (l) { var k = l.f._groupe, g = par[k] || (par[k] = { nom: l.f._groupeNom, l: [] }); g.l.push(l); });
    var groupes = Object.keys(par).map(function (k) { return par[k]; }).sort(function (a, b) { return b.l.length - a.l.length || a.nom.localeCompare(b.nom, 'fr'); });
    groupes.forEach(function (g) {
      self.elCorps.appendChild(h('details.carte.lmb-groupe', { open: groupes.length === 1 || q.trim() ? true : undefined }, [
        h('summary', [h('b', { text: g.nom }), h('span.n', { text: pluriel(g.l.length, 'véhicule') }), h('b.m', { text: somme(g.l, '_mois') ? argent(somme(g.l, '_mois')) + ' / mois' : '—' })])
      ].concat(g.l.sort(tri).map(rangee))));
    });
  };
  /* ------------------------------------------------------------------------------- tout se fait dans ScanAutomax (3 déc.) */
  function paiement(o) {
    var cap = (o.prix || 0) - (o.depot || 0) - (o.echange || 0), n = o.duree, i = (o.taux || 0) / 1200, r = o.residuelle || 0;
    if (!(cap > 0) || !(n >= 1)) return null;
    var ht = i ? (cap - r / Math.pow(1 + i, n)) * i / (1 - Math.pow(1 + i, -n)) : (cap - r) / n;
    return ht > 0 ? { avantTaxes: Math.round(ht * 100) / 100, total: Math.round(ht * 114.975) / 100 } : null;
  }
  var lireNombre = function (t) { t = String(t || '').replace(/[^\d.,]/g, '').replace(/[.,]$/, ''); t = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''); var n = parseFloat(t); return isFinite(n) ? n : null; };
  var fmtSaisie = function (n) { return n === undefined || n === null || n === '' ? '' : String(n).replace('.', ','); };
  /* Une écriture ne repart jamais toute seule. */
  function envoyer(b, delai) {
    return AMX.post(Object.assign({ action: 'lmbSources' }, b), { secours: false, delai: delai || 90000 }).then(function (r) {
      if (!r || r.refuse) throw new Error((r && r.erreur) || 'Refusé.');
      if (r.ok === false && r.code !== 'DEJA') throw new Error(/inconnue/i.test(r.erreur || '') ? 'Le script n\'est pas à jour — déployez la version LMB.' : (r.erreur || 'Refusé.'));
      return r;
    });
  }
  function nomCie(c) { return (AMX.COMPAGNIES_TOUTES || {})[c] || c || ''; }
  Lmb.prototype.carteReprise = function () {
    var self = this;
    return h('div.carte.lmb-reprise', [h('div', [h('b', { text: 'Passer les locations dans ScanAutomax' }), h('p.doux', { style: { margin: '4px 0 0' }, text: 'Copie une fois la liste et les calculs du fichier Google. Ensuite, tout se fait ici.' })]),
      h('button.btn.primaire.lmb-gros', { type: 'button', text: 'Reprendre les locations', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; b.textContent = 'Lecture…';
        var fin = function () { b.disabled = false; b.textContent = 'Reprendre les locations'; };
        envoyer({ op: 'reprise', simuler: true }, 120000).then(function (r) {
          if (!r.simulation) throw new Error('Le script n\'est pas à jour — déployez la version LMB.');
          return AMX.confirmer('Reprendre les locations', pluriel(r.aAjouter, 'location') + ' à copier, dont ' + r.avecCalcul + ' avec un calcul long terme. Le fichier Google ne change pas, mais il ne sera plus lu pour les locations et les calculs.').then(function (oui) {
            if (!oui) return fin();
            b.textContent = 'Copie…';
            return envoyer({ op: 'reprise' }, 120000).then(function (x) { AMX.toast(pluriel(x.aAjouter, 'location') + ' dans ScanAutomax', 'ok'); self.charger(true); });
          });
        }).catch(function (e2) { fin(); AMX.toast(AMX.erreurTexte(e2), 'erreur'); });
      } })]);
  };
  /* Tous les stocks des concessions (neufs et occasions), pour en louer un par LMB. */
  function stocks() {
    if (cache.stocks && Date.now() - cache.stocks.le < 300000) return cache.stocks.p;
    var occ = AMX.inventaire ? AMX.inventaire.tout().catch(function () { return []; }) : Promise.resolve([]);
    var nf = AMX.neufs ? AMX.neufs.charger().then(function (d) { return (d && d.vehicules) || []; }).catch(function () { return []; }) : Promise.resolve([]);
    var p = Promise.all([occ, nf]).then(function (x) {
      var par = {}, out = [];
      x[1].forEach(function (v) {
        if (!v.vin || v.sortiLe) return;
        var o = par[v.vin] || (par[v.vin] = { vin: v.vin, cie: v.compagnie, genre: 'Neuf' });
        if (!o.stock && v.stock) o.stock = v.stock;
        o.modele = o.modele && o.modele.length >= 8 ? o.modele : [v.marque, v.modele, v.annee].filter(Boolean).join(' ');
        o.cout = o.cout || +v.coutFacture || +v.coutCalc || 0; o.km = o.km || +v.km || 0; o.couleur = o.couleur || v.couleur || '';
      });
      x[0].forEach(function (v) {
        if (!v.vin || par[v.vin] || /^(arrive|comptabilise)$/.test(v.statut || '')) return;
        par[v.vin] = { vin: v.vin, cie: v.compagnie, genre: 'Occasion', stock: v.stock, modele: v.modele, cout: typeof v.cout === 'number' ? v.cout : lireNombre(v.cout) || 0 };
      });
      Object.keys(par).forEach(function (k) { out.push(par[k]); });
      return out;
    });
    cache.stocks = { le: Date.now(), p: p };
    return p;
  }
  /* Photo du permis → champs (Einstein) ; la photo n'est gardée nulle part. surLu(champs). */
  function boutonPermis(surLu) {
    var inp = h('input', { type: 'file', accept: 'image/*,application/pdf', hidden: true }), b = h('button.btn.lmb-gros', { type: 'button', text: 'Permis : photo ou fichier', onclick: function () { inp.value = ''; inp.click(); } }), dit = h('span.doux');
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; if (!f) return;
      b.disabled = true; dit.textContent = 'Lecture du permis…';
      var fin = function (t) { b.disabled = false; dit.textContent = t; }, im = new Image(), u = URL.createObjectURL(f);
      var lire = function (data) {
        envoyer({ op: 'contratPermis', image: data }, 90000).then(function (r) {
          if (!r.permisLu) throw new Error('Le script n\'est pas à jour — déployez la version LMB.');
          surLu(r.champs); var echu = r.champs.permisExp && r.champs.permisExp < aujourdhui(); fin(echu ? 'Attention : permis expiré.' : 'Permis lu : vérifiez.');
        }).catch(function (e) { fin(AMX.erreurTexte(e)); });
      };
      if (f.type === 'application/pdf') { URL.revokeObjectURL(u); var fr = new FileReader(); fr.onload = function () { lire(fr.result); }; fr.onerror = function () { fin('Fichier illisible.'); }; fr.readAsDataURL(f); return; }
      im.onerror = function () { URL.revokeObjectURL(u); fin('Photo illisible.'); };
      im.onload = function () {
        var k = Math.min(1, 1800 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        lire(c.toDataURL('image/jpeg', 0.85));
      };
      im.src = u;
    });
    return h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', margin: '4px 0 12px' } }, [b, inp, dit]);
  }
  var COORD = [['courriel', 'Courriel du locataire', 'email'], ['telephone', 'Téléphone', 'tel'], ['adresse', 'Adresse'], ['ville', 'Ville'], ['province', 'Province'], ['codePostal', 'Code postal']];
  Lmb.prototype.nouvelle = function (l) {
    var self = this, f0 = (l && l.f) || {}, c0 = f0.calc || {}, noms = {};
    Object.keys(AMX.COMPAGNIES_TOUTES || {}).forEach(function (k) { noms[nomCie(k)] = true; });
    this.actives().forEach(function (x) { noms[x.f._client] = true; });
    var ch = {}, champ = function (cle, lib, attr) { ch[cle] = h('input.saisie', Object.assign({ type: 'text', autocomplete: 'off' }, attr || {})); return h('label.champ', [h('span', { text: lib }), ch[cle]]); };
    var long = !!f0.calc, maitre = !!c0.maitre, zone = h('div.lmb-nl-grille', { hidden: !long }), res = h('div.lmb-nl-res'), avis = h('div'), simple, origine = f0.origine || '', stockDetail = f0.stockDetail || '';
    var dl = h('datalist', { id: 'lmb-clients' }, Object.keys(noms).filter(Boolean).sort().map(function (n) { return h('option', { value: n }); }));
    var seg = h('div.segment', [[false, 'Location simple'], [true, 'Long terme (calcul)']].map(function (x) {
      return h('button' + (x[0] === long ? '.actif' : ''), { type: 'button', text: x[1], onclick: function (e) { long = x[0]; Array.prototype.forEach.call(seg.children, function (b) { b.classList.toggle('actif', b === e.currentTarget); }); zone.hidden = !long; simple.hidden = long; calculer(); } });
    }));
    var inStock = h('input.saisie', { type: 'search', placeholder: '# stock, NIV ou modèle, toutes les concessions', autocomplete: 'off', 'aria-label': 'Choisir un stock d\'une concession' }), sugg = h('div.lmb-sugg', { hidden: true }), elOrigine = h('p.doux', { style: { margin: '0 0 8px' } });
    var montrerOrigine = function () { elOrigine.textContent = origine ? 'Stock de ' + origine + (stockDetail ? ' · ' + stockDetail : '') : ''; };
    var prendre = function (v) {
      sugg.hidden = true; inStock.value = '';
      ch.vin.value = v.vin; ch.modele.value = String(v.modele || '').toUpperCase(); origine = nomCie(v.cie); stockDetail = v.stock || ''; montrerOrigine();
      ch.coutant.value = v.cout ? fmtSaisie(v.cout) : ''; if (v.cout && !ch.prix.value) ch.prix.value = fmtSaisie(v.cout);
      if (v.km) ch.km.value = v.km;
      if (v.genre === 'Occasion' && AMX.ficheDe) AMX.ficheDe(v.vin).then(function (d) { var k = d && lireNombre(d['f-km']); if (k && !ch.km.value && ch.vin.value === v.vin) ch.km.value = k; }, function () {});
      calculer();
    };
    inStock.addEventListener('input', AMX.debounce(function () {
      var q = inStock.value.trim(); if (q.length < 2) { sugg.hidden = true; return; }
      sugg.hidden = false; AMX.vider(sugg); sugg.appendChild(h('span', { text: 'Recherche…' }));
      stocks().then(function (liste) {
        if (inStock.value.trim() !== q) return;
        var t = cleNiv(q), r = liste.filter(function (v) { return AMX.correspond([v.stock, v.vin, v.modele, nomCie(v.cie)], q) || (t.length >= 4 && v.vin.slice(-t.length) === t); });
        r.sort(function (a, b) { return (cleNiv(b.stock) === t ? 1 : 0) - (cleNiv(a.stock) === t ? 1 : 0) || String(a.stock || 'zz').localeCompare(String(b.stock || 'zz'), 'fr', { numeric: true }); });
        AMX.vider(sugg);
        if (!r.length) sugg.appendChild(h('span', { text: 'Aucun véhicule.' }));
        r.slice(0, 12).forEach(function (v) { sugg.appendChild(h('button', { type: 'button', onclick: function () { prendre(v); } }, [h('b', { text: (v.stock ? v.stock + ' · ' : '') + (v.modele || v.vin) }), h('span', { text: [nomCie(v.cie), v.genre, v.vin.slice(-8), v.cout ? 'coûtant ' + argent(v.cout) : ''].filter(Boolean).join(' · ') })])); });
      });
    }, 250));
    /* Le locataire : déjà dans le système, une nouvelle personne ou une nouvelle compagnie. */
    var mode = '', perso = {}, cd0 = f0.coord || {}, zP, zC, zS, zPermis;
    var chClient = champ('client', 'Client (ou concession)', { list: 'lmb-clients', value: f0.loueA || '' });
    var nomLoc = function () { return (mode === 'personne' ? ch.prenom.value + ' ' + ch.nomP.value : mode === 'compagnie' ? ch.nomC.value : ch.client.value).replace(/\s+/g, ' ').trim(); };
    var segL = h('div.segment', [['', 'Dans le système'], ['personne', 'Nouvelle personne'], ['compagnie', 'Nouvelle compagnie']].map(function (x) { return h('button' + (x[0] === '' ? '.actif' : ''), { type: 'button', text: x[1], onclick: function (e) { mode = x[0]; Array.prototype.forEach.call(segL.children, function (b) { b.classList.toggle('actif', b === e.currentTarget); }); montrerLoc(); } }); }));
    zS = h('div.lmb-nl-grille', [chClient]); zP = h('div.lmb-nl-grille', [champ('prenom', 'Prénom'), champ('nomP', 'Nom')]); zC = h('div.lmb-nl-grille', [champ('nomC', 'Nom de la compagnie')]);
    var zCoord = h('div.lmb-nl-grille', COORD.map(function (x) { return champ(x[0], x[1], { type: x[2] || 'text', value: cd0[x[0]] || (x[0] === 'province' ? 'QC' : '') }); }));
    zPermis = boutonPermis(function (p) {
      perso = { permis: p.permis, permisExp: p.permisExp, permisProv: p.permisProv, naissance: p.naissance };
      if (mode === 'personne') { if (p.prenom) ch.prenom.value = p.prenom; if (p.nom) ch.nomP.value = p.nom; ['adresse', 'ville', 'province', 'codePostal'].forEach(function (k) { if (p[k]) ch[k].value = p[k]; }); }
    });
    var montrerLoc = function () { zS.hidden = mode !== ''; zP.hidden = mode !== 'personne'; zC.hidden = mode !== 'compagnie'; zPermis.hidden = mode === ''; zCoord.hidden = mode === '' && !!concession(ch.client.value); };
    var reprendreCoord = function () { montrerLoc(); var n = AMX.texteCherche(ch.client.value || ''); var x = n && self.actives().filter(function (a) { return a.f.coord && AMX.texteCherche(a.f.loueA || '') === n; })[0]; if (x) COORD.forEach(function (k) { if (x.f.coord[k[0]]) ch[k[0]].value = x.f.coord[k[0]]; }); };
    ch.client.addEventListener('change', reprendreCoord); montrerLoc();
    var corps = h('div', [l ? null : h('label.champ', [h('span', { text: 'Choisir un stock d\'une concession' }), inStock]), sugg, elOrigine, h('h3.lmb-nl-titre', { text: 'Locataire' }), l ? null : segL, zPermis, zS, zP, zC, zCoord, h('h3.lmb-nl-titre', { text: 'Location' }), seg,
      h('div.lmb-nl-grille', [champ('stock', '# stock', { maxlength: '20', placeholder: 'Facultatif', value: f0.stock || '', title: 'Votre numéro de stock. Laissé vide, la location reste sans # stock (15 déc. : plus de LOC automatique).' }), champ('vin', 'NIV', { maxlength: '17', placeholder: 'NIV (17 caractères)', value: f0.vin || '' }), champ('modele', 'Véhicule', { placeholder: 'GMC SIERRA 1500 2026', value: f0.modele || '' }), champ('date', 'Date du contrat', { type: 'date', value: f0.contrat || (l ? '' : aujourdhui()) }), champ('plaque', 'Plaque', { value: f0.plaque || '' }), champ('coutant', 'Coûtant', { inputmode: 'decimal', value: fmtSaisie(f0.coutant) }), champ('note', 'Note', { value: f0.note || '' })]), dl,
      simple = h('div.lmb-nl-grille', { hidden: long }, [champ('montant', 'Montant par mois', { inputmode: 'decimal', value: fmtSaisie(f0.cout) })]), zone, res, avis]);
    var CALC = ['prix', 'depot', 'echange', 'residuelle', 'duree', 'taux', 'jour', 'km'];
    [['prix', 'Prix avant taxes'], ['depot', 'Dépôt'], ['echange', 'Échange'], ['residuelle', 'Valeur résiduelle'], ['duree', 'Durée (mois)'], ['taux', 'Taux annuel %'], ['jour', 'Jour de prélèvement'], ['km', 'Kilométrage']].forEach(function (x) { zone.appendChild(champ(x[0], x[1], { inputmode: 'decimal', value: fmtSaisie(c0[x[0]]), disabled: maitre ? true : undefined })); });
    if (maitre) { zone.appendChild(h('p.doux', { text: 'Ce calcul vient du fichier maître : il ne change pas.' })); Array.prototype.forEach.call(seg.children, function (b) { b.disabled = true; }); }
    var calcul = function () { var o = {}; CALC.forEach(function (k) { o[k] = lireNombre(ch[k].value); }); return o; };
    function calculer() {
      AMX.vider(res); if (!long || maitre) return;
      var p = paiement(calcul());
      if (p) res.appendChild(h('div', [h('b', { text: argent2(p.total) + ' par mois' }), h('span', { text: argent2(p.avantTaxes) + ' avant taxes' })]));
    }
    montrerOrigine(); calculer();
    zone.addEventListener('input', calculer);
    ch.client.addEventListener('input', function () { if (!ch.montant.value || ch.montant._auto) { var c = concession(ch.client.value); ch.montant.value = c ? '500' : ''; ch.montant._auto = !!c; } });
    ch.montant.addEventListener('input', function () { ch.montant._auto = false; });
    ch.vin.addEventListener('input', AMX.debounce(function () {
      var v = cleNiv(ch.vin.value); if (v.length !== 17 || ch.modele.value.trim()) return;
      AMX.get({ decoder: v }).then(function (d) { if (d && d.ok !== false && d.modele && !ch.modele.value.trim()) ch.modele.value = [d.marque, d.modele, d.annee].filter(Boolean).join(' ').toUpperCase(); }, function () {});
    }, 300));
    var envoi = false;
    var inscrire = function (forcer, apres) {
      if (envoi) return false;
      var nom = nomLoc(), dansCie = !mode && concession(ch.client.value), manque = !nom ? 'Inscrivez le locataire.' : mode === 'personne' && !(ch.prenom.value.trim() && ch.nomP.value.trim()) ? 'Inscrivez le prénom et le nom.' : (mode || ch.courriel.value.trim()) && !dansCie && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(ch.courriel.value.trim()) ? 'Inscrivez le courriel du locataire.' : /\blmb\b/i.test(nom) && !l ? 'Location LMB est le locateur, pas le locataire.' : '';
      if (manque) { AMX.vider(avis); avis.appendChild(h('div.lmb-erreur-source', { text: manque })); return false; }
      var coord = null; if (!dansCie && COORD.some(function (k) { return k[0] !== 'province' && ch[k[0]].value.trim(); })) { coord = {}; COORD.forEach(function (k) { coord[k[0]] = ch[k[0]].value.trim(); }); }
      envoi = true; AMX.vider(avis); avis.appendChild(h('p.doux', { text: 'Enregistrement…' }));
      var fini = function (e) { envoi = false; AMX.vider(avis); if (e) avis.appendChild(h('div.lmb-erreur-source', { text: e })); };
      var b = { op: 'location', forcer: !!forcer, stock: ch.stock.value.trim(), client: nom, locataire: mode, vin: ch.vin.value, modele: ch.modele.value, date: ch.date.value, plaque: ch.plaque.value, note: ch.note.value, coutant: ch.coutant.value, origine: origine, stockDetail: stockDetail };
      if (coord) b.coord = coord;
      if (l) b.id = f0.baseId; else b.genre = long ? 'LEASE' : (concession(nom) ? 'RENTAL' : 'LEASE');
      if (long) { if (!maitre) b.calcul = calcul(); } else b.montant = ch.montant.value;
      envoyer(b).then(function (r) {
        if (r.code === 'DEJA') { fini(r.erreur); return AMX.confirmer('Déjà en location', r.erreur + ' L\'inscrire quand même ?').then(function (oui) { if (oui) inscrire(true, apres); }); }
        if (!r.id) throw new Error('Le script n\'est pas à jour — déployez la version LMB.');
        m.fermer(); AMX.toast((r.stock || 'Location') + (l ? ' enregistrée' : ' inscrite'), 'ok'); self.charger(true);
        if (apres) self.contrat({ f: Object.assign({}, f0, { baseId: r.id, stock: r.stock, loueA: nom, coord: coord || f0.coord, locataire: mode || f0.locataire, perso: Object.assign({}, perso, mode === 'personne' ? { prenom: ch.prenom.value.trim(), nom: ch.nomP.value.trim() } : {}), vin: cleNiv(ch.vin.value), modele: ch.modele.value.toUpperCase(), plaque: ch.plaque.value, contrat: ch.date.value, km: lireNombre(ch.km.value), cout: r.montant, _mois: r.montant, calc: long ? (maitre ? c0 : calcul()) : null }) });
      }).catch(function (e) { fini(AMX.erreurTexte(e)); });
      return false;
    };
    var m = AMX.modale({ titre: l ? 'Modifier ' + (f0.stock || 'la location') : 'Nouvelle location', large: true, corps: corps, boutons: [{ texte: 'Annuler' }].concat(l ? [] : [{ texte: 'Inscrire seulement', action: function () { return inscrire(false, false); } }], [l ? { texte: 'Enregistrer', classe: 'primaire', action: function () { return inscrire(false, false); } } : { texte: 'Inscrire et faire le contrat', classe: 'primaire', action: function () { return inscrire(false, true); } }]) });
  };
  Lmb.prototype.terminer = function (l) {
    var self = this, d = h('input.saisie', { type: 'date', value: aujourdhui() }), k = h('input.saisie', { type: 'text', inputmode: 'numeric' });
    AMX.modale({ titre: 'Véhicule revenu — ' + (l.f.stock || l.f.modele || ''), corps: h('div.lmb-nl-grille', [h('label.champ', [h('span', { text: 'Date de retour' }), d]), h('label.champ', [h('span', { text: 'Km au retour' }), k])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Terminer la location', classe: 'primaire', action: function () { return envoyer({ op: 'fermer', id: l.f.baseId, date: d.value, km: k.value }).then(function () { AMX.toast('Location terminée', 'ok'); self.charger(true); return true; }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; }); } }] });
  };
  /* 12 déc. (S6037D0C192, Marie-Émilie) : une location inscrite par erreur sort des listes et des totaux. Rien n'est effacé
     dans la feuille du script (la ligne garde qui, quand et pourquoi) ; refusé si un contrat est signé. */
  Lmb.prototype.supprimer = function (l) {
    var self = this, raison = h('input.saisie', { type: 'text', maxlength: '200', placeholder: 'Ex. : inscrite deux fois' });
    AMX.modale({ titre: 'Supprimer ' + (l.f.stock || 'la location'), corps: h('div', [h('p', { text: (l.f.modele || '') + (l.f.loueA ? ' — ' + l.f.loueA : '') }), h('p.doux', { text: 'À faire seulement pour une location inscrite par erreur. Elle disparaît des listes et des totaux. Pour un véhicule rendu, utilisez plutôt « Véhicule revenu ».' }), h('label.champ', [h('span', { text: 'Pourquoi' }), raison])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Supprimer la location', classe: 'danger', action: function () {
        if (!raison.value.trim()) { AMX.toast('Écrivez pourquoi.', 'erreur'); return false; }
        return envoyer({ op: 'supprimer', id: l.f.baseId, raison: raison.value.trim() }).then(function () { AMX.toast((l.f.stock || 'Location') + ' supprimée', 'ok'); self.charger(true); return true; }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
      } }] });
  };
  /* 16 déc. (S015753BE87, Marie-Émilie) : toutes les locations d'un client (en cours et terminées) passent au nom d'un autre, avec une
     note. Les contrats déjà faits ne changent pas. */
  Lmb.prototype.changerClient = function () {
    var self = this, lignes = [], par = {}, noms = {};
    this.sources('flotte').forEach(function (s) { if (s.base) (s.lignes || []).forEach(function (l) { if (l.f.baseId && l.f.loueA) lignes.push(l); }); });
    if (!lignes.length) { AMX.toast('Aucune location à changer.', 'attention'); return; }
    Object.keys(AMX.COMPAGNIES_TOUTES || {}).forEach(function (k) { noms[nomCie(k)] = true; });
    lignes.forEach(function (l) { var n = String(l.f.loueA).replace(/\s+/g, ' ').trim(), k = AMX.texteCherche(n); (par[k] = par[k] || { nom: n, l: [] }).l.push(l); noms[n] = true; });
    var cles = Object.keys(par).sort(function (a, b) { return par[a].nom.localeCompare(par[b].nom, 'fr'); });
    var de = h('select.saisie', [h('option', { value: '', text: 'Choisir…' })].concat(cles.map(function (k) { return h('option', { value: k, text: par[k].nom + ' (' + par[k].l.length + ')' }); })));
    var vers = h('input.saisie', { type: 'text', list: 'lmb-clients-changer', maxlength: '80', autocomplete: 'off' }), note = h('input.saisie', { type: 'text', maxlength: '60', autocomplete: 'off' }), zone = h('div'), envoi = false;
    var dl = h('datalist', { id: 'lmb-clients-changer' }, Object.keys(noms).filter(Boolean).sort().map(function (n) { return h('option', { value: n }); }));
    de.addEventListener('change', function () {
      AMX.vider(zone); var g = par[de.value]; if (!g) return;
      note.value = g.nom.slice(0, 60);
      var finies = g.l.filter(function (l) { return l.f.retour || l.f.retourTexte; }).length;
      zone.appendChild(h('p', [h('b', { text: pluriel(g.l.length, 'location') }), finies ? ' dont ' + pluriel(finies, 'terminée') : '']));
      zone.appendChild(h('p.doux', { text: g.l.map(function (l) { return l.f.stock || cleNiv(l.f.vin).slice(-6); }).join(', ') }));
    });
    AMX.modale({ titre: 'Changer un client partout', corps: h('div', [
      h('label.champ', [h('span', { text: 'Locations au nom de' }), de]), h('label.champ', [h('span', { text: 'Nouveau nom' }), vers]), h('label.champ', [h('span', { text: 'Note à ajouter' }), note]), dl, zone,
      h('p.doux', { text: 'Les montants ne changent pas. Les contrats déjà envoyés ou signés gardent l\'ancien nom : refaites le contrat au besoin.' })]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Changer le nom', classe: 'primaire', action: function () {
        var g = par[de.value], nom = vers.value.replace(/\s+/g, ' ').trim(); if (envoi) return false;
        if (!g || !nom) { AMX.toast(g ? 'Inscrivez le nouveau nom.' : 'Choisissez le client à changer.', 'erreur'); return false; }
        envoi = true;
        return envoyer({ op: 'changerClient', ids: g.l.map(function (l) { return l.f.baseId; }), client: nom, note: note.value.trim() }).then(function (r) {
          AMX.toast(pluriel(r.changees || 0, 'location') + ' au nom de ' + nom, 'ok'); self.charger(true); return true;
        }, function (e) { envoi = false; AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
      } }] });
  };
  Lmb.prototype.rouvrir = function (l) {
    var self = this; envoyer({ op: 'rouvrir', id: l.f.baseId }).then(function () { AMX.toast('Location rouverte', 'ok'); self.charger(true); }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };
  /* ------------------------------------------------------------------------------- contrats */
  function ouvrirPdf(promesse, nom) {
    var w = window.open('', '_blank');
    return promesse.then(function (r) {
      if (!r.pdf) throw new Error('Le script n\'est pas à jour — déployez la version LMB.');
      var b = atob(r.pdf), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
      var u = URL.createObjectURL(new Blob([o], { type: 'application/pdf' }));
      if (w) w.location = u; else { var a = h('a', { href: u, download: nom || 'contrat.pdf' }); document.body.appendChild(a); a.click(); a.remove(); }
      return r;
    }).catch(function (e) { if (w) w.close(); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  }
  function enJpeg(png) {
    return new Promise(function (ok, non) {
      var im = new Image(); im.onerror = non;
      im.onload = function () { var c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0); ok(c.toDataURL('image/jpeg', 0.85)); };
      im.src = png;
    });
  }
  var CH_CONTRAT = {
    client: [['nom', 'Nom ou compagnie'], ['prenom', 'Prénom'], ['courriel', 'Courriel'], ['telephone', 'Téléphone'], ['adresse', 'Adresse'], ['ville', 'Ville'], ['province', 'Province'], ['codePostal', 'Code postal'], ['permis', 'No de permis de conduire'], ['permisExp', 'Expiration du permis', 'date'], ['naissance', 'Date de naissance', 'date']],
    veh: [['marque', 'Marque'], ['modele', 'Modèle'], ['annee', 'Année'], ['vin', 'NIV'], ['plaque', 'Plaque'], ['couleur', 'Couleur'], ['km', 'Kilométrage'], ['date', 'Date', 'date']],
    court: [['heure', 'Heure au départ'], ['retour', 'Retour prévu', 'date'], ['tauxMois', 'Tarif par mois (avant taxes)', 'n'], ['nbMois', 'Nombre de mois', 'n'], ['tauxJour', 'Tarif par jour', 'n'], ['nbJours', 'Nombre de jours', 'n'], ['protection', 'Protection', 'n'], ['divers', 'Frais divers', 'n'], ['depot', 'Dépôt', 'n']],
    long: [['prix', 'Prix avant taxes', 'n'], ['comptant', 'Comptant', 'n'], ['echange', 'Échange', 'n'], ['soldeEchange', 'Solde dû sur l\'échange', 'n'], ['residuelle', 'Valeur résiduelle', 'n'], ['duree', 'Durée (mois)', 'n'], ['taux', 'Taux annuel %', 'n'], ['loyer', 'Loyer avant taxes (vide = calculé)', 'n'], ['kmAn', 'Km par année'], ['kmExc', 'Km excédentaire (¢)'], ['garantie', 'Garantie prolongée', 'n'], ['pneus', 'Droits sur pneus', 'n'], ['rdprm', 'RDPRM', 'n'], ['immatriculation', 'Immatriculation', 'n'], ['depotGarantie', 'Dépôt de garantie', 'n'], ['conseiller', 'Conseiller']]
  };
  Lmb.prototype.contrat = function (l) {
    var self = this, f = l.f, calc = f.calc || null, coord = f.coord || {}, mod = String(f.modele || '').trim(), an = (/\b(19|20)\d{2}\b/.exec(mod) || [''])[0], mots = mod.replace(an, ' ').replace(/\s+/g, ' ').trim().split(' ');
    var v = { nom: /\blmb\b/i.test(f.loueA || '') ? '' : f.loueA || '', courriel: coord.courriel, telephone: coord.telephone, adresse: coord.adresse, ville: coord.ville, province: coord.province || 'QC', codePostal: coord.codePostal, marque: mots[0] || '', modele: mots.slice(1).join(' '), annee: an, vin: f.vin, plaque: f.plaque, km: (calc && calc.km) || f.km, date: f.contrat || aujourdhui(), tauxMois: f._mois, nbMois: 1 };
    if (f.perso) Object.keys(f.perso).forEach(function (k) { if (f.perso[k]) v[k] = f.perso[k]; });
    if (calc) { v.prix = calc.prix; v.comptant = calc.depot; v.echange = calc.echange; v.residuelle = calc.residuelle; v.duree = calc.duree; v.taux = calc.taux; v.kmAn = calc.kmAn; v.kmExc = calc.kmExc; }
    /* Le paiement d'un long terme est gardé taxes comprises : le tarif du contrat, lui, est avant taxes. */
    if (calc) {
      var pc = paiement(calc), ht = calc.paiementHt || (calc.paiement ? Math.round(calc.paiement / 1.14975 * 100) / 100 : 0) || (pc && pc.avantTaxes);
      if (ht) { v.tauxMois = ht; if (!pc || Math.abs(pc.avantTaxes - ht) > 0.01) v.loyer = ht; }
    }
    var type = calc ? 'long' : 'court', ins = {}, concessions = [], avis = h('div'), occupe = false;
    var grille = function (liste) { return h('div.lmb-nl-grille', liste.map(function (x) { ins[x[0]] = h('input.saisie', { type: x[2] === 'date' ? 'date' : 'text', inputmode: x[2] === 'n' ? 'decimal' : undefined, autocomplete: 'off', value: (x[2] === 'n' ? fmtSaisie(v[x[0]]) : v[x[0]] || '') }); return h('label.champ', [h('span', { text: x[1] }), ins[x[0]]]); })); };
    var choix = function (cle, lib, opts) { ins[cle] = h('select.saisie', opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); return h('label.champ', [h('span', { text: lib }), ins[cle]]); };
    var selLocataire = h('select.saisie', [h('option', { value: '', text: 'Une personne' }), h('option', { value: '__cie', text: 'Une compagnie' })].concat(Object.keys(AMX.COMPAGNIES_TOUTES || {}).map(function (c) { return h('option', { value: c, text: nomCie(c) }); })));
    var remplirCie = function () {
      var c = concessions.filter(function (x) { return x.cle === selLocataire.value; })[0]; if (!c) return;
      ['nom', 'adresse', 'ville', 'province', 'codePostal', 'telephone', 'courriel'].forEach(function (k) { ins[k].value = c[k] || ''; });
      ins.prenom.value = '';
    };
    var avisDeux = h('p', { hidden: true, style: { margin: '8px 0', fontWeight: '600' }, text: 'Concession : le contrat court terme ET le contrat long terme partent ensemble.' });
    var estCie = function () { return !!selLocataire.value && selLocataire.value !== '__cie'; };
    var majCie = function () { avisDeux.hidden = !estCie(); if (estCie() && !ins.duree.value) ins.duree.value = '12'; var md = corps.closest('.modale'), b = md && md.querySelector('.modale-pied .btn.primaire'); if (b) b.textContent = estCie() ? 'Signer et envoyer les deux contrats' : 'Signer et envoyer au client'; };
    if (f.locataire === 'compagnie') selLocataire.value = '__cie';
    selLocataire.addEventListener('change', function () { remplirCie(); majCie(); });
    var zoneCourt = h('div', [grille(CH_CONTRAT.court), h('div.lmb-nl-grille', [choix('responsabilite', 'Dommages', [['', 'Pas un véhicule de remplacement'], ['remplacement', 'Véhicule de remplacement'], ['limitation', 'Limitation de responsabilité']])])]);
    var zoneLong = h('div', [grille(CH_CONTRAT.long), h('div.lmb-nl-grille', [choix('optionAchat', 'Option d\'achat', [['oui', 'Oui (valeur résiduelle)'], ['non', 'Non']]), choix('neuf', 'Véhicule', [['non', 'Occasion'], ['oui', 'Neuf']])])]);
    ['prix', 'garantie', 'echange', 'soldeEchange', 'comptant', 'residuelle', 'duree', 'taux'].forEach(function (k) { ins[k].addEventListener('input', function () { ins.loyer.value = ''; }); });
    var montrer = function () { zoneCourt.hidden = type !== 'court'; zoneLong.hidden = type !== 'long'; Array.prototype.forEach.call(seg.children, function (b) { b.classList.toggle('actif', b.value === type); }); };
    var seg = h('div.segment', [['court', 'Court terme'], ['long', 'Long terme']].map(function (x) { return h('button', { type: 'button', value: x[0], text: x[1], onclick: function () { type = x[0]; montrer(); } }); }));
    var pad = h('div.lmb-tablette'), tablette = null;
    /* Adhésion au prélèvement bancaire (LmbDpa.gs, 5 déc.) : part avec le contrat ; le client tape lui-même ses numéros de banque. */
    var dpaMontant = function () { var ht = ins.tauxMois && Number(String(ins.tauxMois.value).replace(/\s/g, '').replace(',', '.')); return calc && calc.paiement ? calc.paiement : ht > 0 ? Math.round(ht * 1.14975 * 100) / 100 : ''; };
    var dpaOui = h('input', { type: 'checkbox' }); dpaOui.checked = true;
    var dpaFreq = h('select.saisie', [['mensuelle', 'Mensuelle'], ['deuxSemaines', 'Aux deux semaines'], ['bimensuelle', 'Bimensuelle'], ['hebdomadaire', 'Hebdomadaire']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var dpaMt = h('input.saisie', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'vide = loyer taxes comprises' });
    var dpaSvc = h('input.saisie', { type: 'text', autocomplete: 'off', placeholder: 'vide = « Location du véhicule … »' });
    var dpaFrais = h('input.saisie', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0' }), dpaFraisLib = h('input.saisie', { type: 'text', autocomplete: 'off', placeholder: 'ex. frais de livraison, immatriculation' });
    var zoneDpa = h('div', [h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '4px 0 10px', fontWeight: '600' } }, [dpaOui, h('span', { text: 'Joindre l\'adhésion au prélèvement bancaire (le client la signe juste après le contrat, avec un chèque annulé)' })]),
      h('div.lmb-nl-grille', [h('label.champ', [h('span', { text: 'Fréquence' }), dpaFreq]), h('label.champ', [h('span', { text: 'Montant prélevé (taxes comprises)' }), dpaMt]), h('label.champ', [h('span', { text: 'Pour le service' }), dpaSvc]), h('label.champ', [h('span', { text: 'Frais au 1er prélèvement seulement (livraison)' }), dpaFrais]), h('label.champ', [h('span', { text: 'Pour quoi (frais)' }), dpaFraisLib])])]);
    setTimeout(function () { var m0 = dpaMontant(); if (m0 && !dpaMt.value) dpaMt.value = fmtSaisie(m0); }, 0);
    dpaOui.addEventListener('change', function () { dpaFreq.disabled = dpaMt.disabled = dpaSvc.disabled = dpaFrais.disabled = dpaFraisLib.disabled = !dpaOui.checked; });
    var dpa = function () { return dpaOui.checked ? { joindre: true, frequence: dpaFreq.value, montant: dpaMt.value, service: dpaSvc.value, fraisPremier: dpaFrais.value, fraisLibelle: dpaFraisLib.value } : null; };
    var corps = h('div', [seg, avisDeux, h('div.lmb-nl-grille', [h('div.champ', [h('span', { text: 'Locateur' }), h('b', { text: 'Location LMB' })]), h('label.champ', [h('span', { text: 'Locataire' }), selLocataire])]),
      h('h3.lmb-nl-titre', { text: 'Locataire' }), boutonPermis(function (p) {
        var personne = selLocataire.value === '';
        ['permis', 'permisExp', 'permisProv', 'naissance'].concat(personne ? ['prenom', 'nom', 'adresse', 'ville', 'province', 'codePostal'] : []).forEach(function (k) { if (ins[k] && p[k]) ins[k].value = p[k]; });
      }), grille(CH_CONTRAT.client), h('h3.lmb-nl-titre', { text: 'Véhicule' }), grille(CH_CONTRAT.veh), h('h3.lmb-nl-titre', { text: 'Contrat' }), zoneCourt, zoneLong, h('h3.lmb-nl-titre', { text: 'Prélèvement bancaire' }), zoneDpa,
      h('h3.lmb-nl-titre', { text: 'Votre signature (locateur)' }), pad, h('button.btn.petit.fantome', { type: 'button', text: 'Effacer', onclick: function () { if (tablette) tablette.effacer(); } }), h('p.doux', { text: 'Ce qui manque (adresse, permis…) sera demandé au client avant de signer.' }), avis]);
    var champs = function () { var o = {}; Object.keys(ins).forEach(function (k) { o[k] = ins[k].value; }); if (estCie()) { o.entreprise = 'oui'; return o; } if (selLocataire.value === '__cie') o.compagnie = 'oui'; if (type === 'court') CH_CONTRAT.long.forEach(function (x) { delete o[x[0]]; }); else CH_CONTRAT.court.forEach(function (x) { delete o[x[0]]; }); return o; };
    var dire = function (t, doux) { AMX.vider(avis); if (t) avis.appendChild(h(doux ? 'p.doux' : 'div.lmb-erreur-source', { text: t })); };
    var m = AMX.modale({ titre: 'Contrat — ' + (f.stock || f.modele || ''), large: true, corps: corps, boutons: [{ texte: 'Fermer' },
      { texte: 'Aperçu PDF', action: function () { ouvrirPdf(envoyer({ op: 'contratApercu', type: type, champs: champs(), locId: f.baseId || '', stock: f.stock || '' }), 'apercu.pdf'); return false; } },
      { texte: 'Signer et envoyer au client', classe: 'primaire', action: function () {
        if (occupe) return false;
        var png = tablette && tablette.image(); if (!png) { dire('Signez dans le cadre.'); return false; }
        if (!/@/.test(ins.courriel.value)) { dire('Inscrivez le courriel du client.'); ins.courriel.focus(); return false; }
        occupe = true;
        AMX.confirmer('Envoyer le contrat', (estCie() ? 'Les deux contrats (court et long terme) partent' : 'Le courriel part') + ' à ' + ins.courriel.value.trim() + ', au nom de Location LMB.').then(function (oui) {
          if (!oui) { occupe = false; return; }
          dire('Envoi…', true);
          return enJpeg(png).then(function (jpg) { return envoyer({ op: 'contratEnvoyer', type: type, champs: champs(), signature: jpg, locId: f.baseId || '', stock: f.stock || '', dpa: dpa() }, 120000); }).then(function (r) {
            if (!r.contrat) throw new Error('Le script n\'est pas à jour — déployez la version LMB.');
            if (dpaOui.checked && !(r.contrats || []).some(function (c) { return c.type === 'dpa'; })) r.avertissement = 'L\'adhésion au prélèvement n\'est pas partie : le script n\'est pas à jour.';
            if (estCie() && !(r.contrats && r.contrats.filter(function (c) { return c.type !== 'dpa'; }).length === 2)) r.avertissement = 'Un seul contrat est parti : le script n\'est pas à jour.';
            m.fermer(); AMX.toast(r.avertissement || (estCie() ? 'Les deux contrats sont envoyés' : 'Contrat envoyé'), r.avertissement ? 'attention' : 'ok', 6000); self.contrats();
          });
        }).catch(function (e) { occupe = false; dire(AMX.erreurTexte(e) + ' Avant de renvoyer, regardez la liste des contrats.'); });
        return false;
      } }] });
    montrer();
    setTimeout(function () { if (AMX.tablette) tablette = AMX.tablette(pad, {}); }, 60);
    envoyer({ op: 'contratListe' }, 45000).then(function (r) {
      concessions = r.concessions || [];
      var c = concession(f.loueA), cle = c && { stm: 'STM', hawks: 'HAWKS', hyundai: 'HYUNDAI', vw: 'VW', bmw: 'BMW' }[c.cle];
      if (cle && !coord.adresse && !selLocataire.value && !ins.adresse.value) { selLocataire.value = cle; remplirCie(); }
      else if (cle && !selLocataire.value) selLocataire.value = cle;
      majCie();
    }, function (e) { dire(AMX.erreurTexte(e)); });
  };
  var ETATS_C = { envoye: ['Envoyé', 'info'], ouvert: ['Ouvert', 'attention'], signe: ['Signé', 'ok'], echu: ['Échu', 'alerte'], annule: ['Annulé', ''] };
  Lmb.prototype.contrats = function () {
    var self = this, corps = h('div', [h('p.doux', { text: 'Lecture…' })]);
    AMX.modale({ titre: 'Contrats', large: true, proteger: false, corps: corps, boutons: [{ texte: 'Fermer' }] });
    var lire = function () {
      envoyer({ op: 'contratListe' }, 45000).then(function (r) {
        AMX.vider(corps);
        if (!Array.isArray(r.contrats)) throw new Error('Le script n\'est pas à jour — déployez la version LMB.');
        if (!r.contrats.length) { corps.appendChild(h('div.lmb-vide', { text: 'Aucun contrat. Ouvrez une location, puis « Faire le contrat ».' })); return; }
        corps.appendChild(h('ul.lmb-liste-simple', r.contrats.map(function (c) {
          var e = ETATS_C[c.etat] || [c.etat, ''];
          return h('li', [h('div.g', { style: { flex: '1' } }, [h('b', { text: c.nom + ' · ' + c.vehicule }), h('span', { text: [c.id, c.type === 'dpa' ? 'adhésion au prélèvement' : c.type === 'court' ? 'court terme' : 'long terme', c.signeLe ? 'signé le ' + dateCourte(c.signeLe.slice(0, 10)) : 'envoyé le ' + dateCourte(String(c.envoyeLe).slice(0, 10)), c.courriel].join(' · ') })]),
            h('div.d', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' } }, [h('span.puce' + (e[1] ? '.' + e[1] : ''), { text: e[0] }),
              h('button.btn.petit', { type: 'button', text: 'PDF', onclick: function () { ouvrirPdf(envoyer({ op: 'contratPdf', id: c.id }), c.id + '.pdf'); } }),
              c.type !== 'dpa' && c.etat !== 'annule' && !r.contrats.some(function (y) { return y.type === 'dpa' && y.pour === c.id && y.etat !== 'annule' && y.etat !== 'echu'; }) ? h('button.btn.petit', { type: 'button', text: 'Adhésion au prélèvement', onclick: function () { self.dpaSeule(c, lire); } }) : null,
              c.lien && c.etat !== 'echu' ? h('button.btn.petit', { type: 'button', text: 'Copier le lien', onclick: function () { AMX.copier(c.lien, 'Lien copié'); } }) : null,
              c.etat !== 'signe' && c.etat !== 'annule' ? h('button.btn.petit.fantome', { type: 'button', text: 'Annuler', onclick: function () { AMX.confirmer('Annuler ce contrat', 'Le lien du client ne marchera plus.').then(function (oui) { if (oui) envoyer({ op: 'contratAnnuler', id: c.id }).then(lire, function (x) { AMX.toast(AMX.erreurTexte(x), 'erreur'); }); }); } }) : null])]);
        })));
      }).catch(function (e) { AMX.vider(corps); corps.appendChild(h('div.lmb-erreur-source', { text: AMX.erreurTexte(e) })); });
    };
    lire();
  };
  /* L'adhésion au prélèvement bancaire seule, pour un contrat déjà envoyé ou signé (op contratDpa). Un courriel au client, au clic. */
  Lmb.prototype.dpaSeule = function (c, apres) {
    var freq = h('select.saisie', [['mensuelle', 'Mensuelle'], ['deuxSemaines', 'Aux deux semaines'], ['bimensuelle', 'Bimensuelle'], ['hebdomadaire', 'Hebdomadaire']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var mt = h('input.saisie', { type: 'text', inputmode: 'decimal', placeholder: 'vide = loyer taxes comprises du contrat' }), svc = h('input.saisie', { type: 'text', placeholder: 'vide = « Location du véhicule … »' }), frais = h('input.saisie', { type: 'text', inputmode: 'decimal', placeholder: '0' }), fraisLib = h('input.saisie', { type: 'text', placeholder: 'ex. frais de livraison' }), avis = h('div'), occupe = false;
    var m = AMX.modale({ titre: 'Adhésion au prélèvement — ' + c.nom, corps: h('div', [h('p.doux', { text: 'Le client reçoit un lien par courriel (' + c.courriel + ') : il tape lui-même son institution, son transit et son compte, joint un chèque annulé et signe.' }), h('div.lmb-nl-grille', [h('label.champ', [h('span', { text: 'Fréquence' }), freq]), h('label.champ', [h('span', { text: 'Montant prélevé (taxes comprises)' }), mt]), h('label.champ', [h('span', { text: 'Pour le service' }), svc]), h('label.champ', [h('span', { text: 'Frais au 1er prélèvement seulement (livraison)' }), frais]), h('label.champ', [h('span', { text: 'Pour quoi (frais)' }), fraisLib])]), avis]),
      boutons: [{ texte: 'Fermer' }, { texte: 'Envoyer au client', classe: 'primaire', action: function () {
        if (occupe) return false; occupe = true; AMX.vider(avis); avis.appendChild(h('p.doux', { text: 'Envoi…' }));
        envoyer({ op: 'contratDpa', id: c.id, dpa: { frequence: freq.value, montant: mt.value, service: svc.value, fraisPremier: frais.value, fraisLibelle: fraisLib.value } }, 90000).then(function (r) {
          if (!r.contrat) throw new Error(r.erreur || 'Le script n\'est pas à jour — déployez la version LMB.');
          m.fermer(); AMX.toast(r.avertissement || 'Adhésion envoyée à ' + c.courriel, r.avertissement ? 'attention' : 'ok', 6000); if (apres) apres();
        }).catch(function (e) { occupe = false; AMX.vider(avis); avis.appendChild(h('div.lmb-erreur-source', { text: AMX.erreurTexte(e) })); });
        return false;
      } }] });
  };
  /* Dette à ce jour : le solde du dernier prélèvement + l'intérêt de chaque jour depuis. */
  function detteDe(fc) {
    if (!fc || typeof fc.solde !== 'number') return null;
    if (typeof fc.dette === 'number') return { solde: fc.solde, couru: fc.couru || 0, jours: fc.jours || 0, interetJour: fc.interetJour || 0, dette: fc.dette, prochain: fc.prochain || '', dernier: fc.dernier || '' };
    var j = 0; if (fc.prochain) { var d = new Date(fc.prochain + 'T12:00:00'), jm = d.getDate(); d.setMonth(d.getMonth() - 1); if (d.getDate() !== jm) d.setDate(0); j = Math.max(0, Math.floor((Date.now() - d) / 864e5 + 0.5)); }
    var pj = typeof fc.interetJour === 'number' ? fc.interetJour : 0, couru = Math.round(pj * j * 100) / 100;
    return { solde: fc.solde, couru: couru, jours: j, interetJour: pj, dette: Math.round((fc.solde + couru) * 100) / 100, prochain: fc.prochain || '' };
  }
  Lmb.prototype.dette = function (l) {
    var self = this, f = l.f, fc = l._src && l._src.type === 'contrats' ? f : (f._contratMaitre && f._contratMaitre.l.f), id = f.baseId || '', corps = h('div'), r = null;
    var stock = (fc && fc.stock) || f.stock, vin = f.vin || (fc && fc.vin);
    AMX.modale({ titre: 'Dette — ' + [f.stock, f.modele].filter(Boolean).join(' · '), proteger: false, corps: corps, boutons: [{ texte: 'Fermer' }, { texte: 'Envoyer par courriel', classe: 'primaire', action: function () { if (!r) { AMX.toast('Lecture en cours…'); return false; } self.courrielDette(l, r, d()); return true; } }] });
    var d = function () { return (r && r.dette) || detteDe(fc); };
    var dessiner = function (avis) {
      var s = d(); AMX.vider(corps);
      if (s) {
        corps.appendChild(h('div', { style: { textAlign: 'center', padding: '10px 0 16px' } }, [h('div.doux', { text: 'Dette aujourd\'hui, avant taxes' }), h('div', { style: { fontSize: '40px', fontWeight: '700' }, text: argent2(s.dette) })]));
        corps.appendChild(h('dl.lmb-fiche', [['Solde au dernier prélèvement', argent2(s.solde)], ['Intérêt depuis (' + s.jours + ' j × ' + argent2(s.interetJour) + ')', argent2(s.couru)], ['Prochain prélèvement', s.prochain ? dateCourte(s.prochain) : '—']].map(function (x) { return h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '8px 0', borderBottom: '1px solid var(--trait)' } }, [h('span', { text: x[0] }), h('b', { text: x[1] })]); })));
      } else corps.appendChild(h('div.lmb-vide', { text: 'Location au mois : pas de dette.' }));
      var lien = r && r.lien;
      if (lien) corps.appendChild(h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px' } }, [h('button.btn', { type: 'button', text: 'Copier le lien du client', onclick: function () { AMX.copier(lien, 'Lien copié'); } }), h('button.btn', { type: 'button', text: 'Ouvrir', onclick: function () { window.open(lien, '_blank', 'noopener'); } })]));
      else corps.appendChild(h('p.doux', { text: avis || (r ? (s ? 'Pas de lien client.' : '') : 'Lecture du lien…') }));
    };
    dessiner();
    envoyer({ op: 'contratDette', id: id, stock: stock, vin: vin }, 60000).then(function (x) { if (!x.contratDette) throw new Error('Le script n\'est pas à jour — déployez la version LMB.'); r = x; r.stock = stock; r.vin = vin; dessiner(); }).catch(function (e) { dessiner(AMX.erreurTexte(e)); });
  };
  Lmb.prototype.courrielDette = function (l, r, s) {
    var f = l.f, lmb = r.lmb || {}, veh = [f.modele, f.stock].filter(Boolean).join(' · ');
    var a = h('input.saisie', { type: 'email', multiple: 'multiple', value: r.courriel || '', placeholder: 'courriel@exemple.ca' }), objet = h('input.saisie', { type: 'text', value: 'Votre location — ' + veh });
    var cts = r.contrats.map(function (c) { return { c: c, b: h('input', { type: 'checkbox' }) }; }); cts.forEach(function (x, i) { x.b.checked = x.c.type !== 'dpa' && (x.c.etat === 'signe' || i === 0); });
    var bl = h('input', { type: 'checkbox' }); bl.checked = !!r.lien;
    var msg = h('textarea.saisie', { rows: 8 }); msg.value = 'Bonjour,\n\nVoici ' + (cts.length ? 'le contrat' + (r.lien ? ' et le lien pour suivre la dette' : '') : 'le lien pour suivre la dette') + ' de la location : ' + veh + '.' + (s ? '\n\nDette aujourd\'hui, avant taxes : ' + argent2(s.dette) + (s.prochain ? '. Prochain prélèvement : ' + dateCourte(s.prochain) : '') + '.' : '') + '\n\nMerci,\n' + (lmb.nom || 'Location LMB');
    var err = h('p', { style: { color: 'var(--rouge)', fontWeight: '600', margin: '8px 0 0' } }), occupe = false;
    var champ = function (t, e) { return h('label.champ', { style: { display: 'block', marginBottom: '10px' } }, [h('span', { text: t }), e]); }, coche = function (b, t) { return h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '6px 0' } }, [b, h('span', { text: t })]); };
    AMX.modale({ titre: 'Courriel', corps: h('div', [champ('À', a), champ('Objet', objet), champ('Message', msg)].concat(
      cts.map(function (x) { return coche(x.b, 'Joindre ' + x.c.id + ' (' + (x.c.type === 'court' ? 'court terme' : 'long terme') + (x.c.etat === 'signe' ? ', signé' : ', pas signé') + ')'); }), cts.length ? [] : [h('p.doux', { text: 'Aucun contrat fait dans ScanAutomax pour cette location.' })], r.lien ? [coche(bl, 'Joindre le lien privé de la dette')] : [], [err])),
      boutons: [{ texte: 'Annuler' }, { texte: 'Envoyer', classe: 'primaire', action: function () {
        if (occupe) return false; occupe = true; err.textContent = '';
        return envoyer({ op: 'contratCourriel', id: f.baseId || '', stock: r.stock, vin: r.vin, a: a.value, objet: objet.value, message: msg.value, contrats: cts.filter(function (x) { return x.b.checked; }).map(function (x) { return x.c.id; }), dette: !!(r.lien && bl.checked) }, 120000)
          .then(function (x) { if (!x.envoye) throw new Error('Le script n\'est pas à jour — déployez la version LMB.'); AMX.toast('Courriel envoyé', 'ok'); return true; }, function (e) { occupe = false; err.textContent = AMX.erreurTexte(e); return false; });
      } }] });
  };
  Lmb.prototype.reglages = function () {
    var ch = {}, corps = h('div', [h('p.doux', { text: 'Lecture…' })]);
    AMX.modale({ titre: 'Location LMB sur les contrats', corps: corps, boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
      if (!ch.nom) return false; var r = {}; Object.keys(ch).forEach(function (k) { r[k] = ch[k].value; });
      return envoyer({ op: 'contratReglages', reglages: r }).then(function () { AMX.toast('Enregistré', 'ok'); return true; }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    } }] });
    envoyer({ op: 'contratReglages' }, 45000).then(function (d) {
      if (!d.reglages) throw new Error('Le script n\'est pas à jour — déployez la version LMB.');
      AMX.vider(corps);
      corps.appendChild(h('div.lmb-nl-grille', [['nom', 'Nom légal'], ['adresse', 'Adresse'], ['ville', 'Ville, province, code postal'], ['telephone', 'Téléphone'], ['courriel', 'Courriel'], ['tps', 'No TPS'], ['tvq', 'No TVQ']].map(function (x) { ch[x[0]] = h('input.saisie', { type: 'text', value: d.reglages[x[0]] || '' }); return h('label.champ', [h('span', { text: x[1] }), ch[x[0]]]); })));
    }).catch(function (e) { AMX.vider(corps); corps.appendChild(h('div.lmb-erreur-source', { text: AMX.erreurTexte(e) })); });
  };
  var PASTILLES = {
    flotte: [['actifs', 'En location'], ['lease', 'LEASE'], ['rental', 'RENTAL'], ['retour', 'Retournés'], ['vendus', 'Vendus (onglet Vendus)', 1], ['tous', 'Toutes les lignes'], ['al:rdprm', 'RDPRM non noté', 1], ['al:radiation', 'RDPRM pas radié', 1], ['al:fp', 'Floor plan pas payé', 1], ['al:contrat', 'Sans date de contrat', 1], ['note', 'Avec une note', 2]],
    contrats: [['tous', 'Tous'], ['prochain', 'Prélèvement 7 j'], ['fin90', 'Fin dans 90 j'], ['incomplet', 'Incomplets', 1]]
  };
  function garde(type, filtre, l) {
    var f = l.f;
    if (type === 'flotte') {
      if (filtre === 'actifs') return f._actif;
      if (filtre === 'lease') return f._actif && f._loc === 'LEASE';
      if (filtre === 'rental') return f._actif && f._loc === 'RENTAL';
      if (filtre === 'retour') return !!(f.retour || f.retourTexte);
      if (filtre === 'vendus') return !!f._vendu;
      if (filtre === 'note') return !!f.note;
      if (/^al:/.test(filtre)) return (f._alertes || []).some(function (a) { return a[0] === filtre.slice(3); });
      return true;
    }
    if (type === 'achats') return !f._note && !f._doublon;
    if (type === 'contrats') {
      if (filtre === 'prochain') return f._joursProchain !== undefined && f._joursProchain >= 0 && f._joursProchain <= 7;
      if (filtre === 'fin90') return f._joursFin !== undefined && f._joursFin >= 0 && f._joursFin <= 90;
      if (filtre === 'incomplet') return f._incomplet;
    }
    return true;
  }
  Lmb.prototype.rendreSource = function (s) {
    var self = this;
    AMX.vider(this.elPastilles); AMX.vider(this.elKpis); AMX.vider(this.elCorps);
    if (s.erreur) {
      AMX.vider(this.elPortee);
      var compte = (this.rep && this.rep.compteScript) || 'le compte du script';
      this.elCorps.appendChild(h('div.lmb-erreur-source', [h('b', { text: s.nom + ' : ' }), s.erreur, s.partage ? h('div', { style: { marginTop: '6px' } }, ['Dans Google Sheets : Partager › ajouter ', h('code', { text: compte }), ' en « Lecteur », puis Rafraîchir.']) : null,
        s.ongletsDispo ? h('div', { style: { marginTop: '6px' }, text: 'Onglets du classeur : ' + s.ongletsDispo.join(', ') }) : null]));
      this.elCorps.appendChild(h('div', [h('button.btn', { type: 'button', text: 'Ouvrir le classeur', onclick: function () { window.open(s.lien, '_blank', 'noopener'); } }), ' ', h('button.btn', { type: 'button', text: 'Rafraîchir', onclick: function () { self.charger(true); } })]));
      return;
    }
    var defs = PASTILLES[s.type], filtre = this.filtres[s.type] || (s.type === 'flotte' ? 'actifs' : 'tous');
    var trouvees = this.trouvees(s);
    var comptes = defs ? defs.map(function (d) { return trouvees.filter(function (l) { return garde(s.type, d[0], l); }).length; }) : [];
    if (defs && !this.explicites[s.type]) {
      var iCour = defs.map(function (d) { return d[0]; }).indexOf(filtre);
      if (iCour < 0 || !comptes[iCour]) { var iPrem = comptes.findIndex(function (n) { return n > 0; }); if (iPrem >= 0) { filtre = defs[iPrem][0]; this.filtres[s.type] = filtre; } }
    }
    if (defs) defs.forEach(function (d, i) {
      var n = comptes[i];
      if (d[2] && !n && filtre !== d[0]) return;
      self.elPastilles.appendChild(h('button' + (filtre === d[0] ? '.actif' : '') + (d[2] === 1 ? '.alerte' : ''), { type: 'button', onclick: function () { self.filtres[s.type] = d[0]; self.explicites[s.type] = true; self.rafraichir(); } }, [d[1] + ' ', h('b', { text: AMX.fmtNombre(n) })]));
    });
    var liste = trouvees.filter(function (l) { return garde(s.type, filtre, l); });
    var libFiltre = defs ? (defs.filter(function (d) { return d[0] === filtre; })[0] || [])[1] : '';
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: ['ligne', 'lignes'], contexte: s.nom,
      filtres: [defs && filtre !== (s.type === 'flotte' ? 'actifs' : 'tous') ? libFiltre : '', this.client ? 'Client : ' + this.clientNom() : '', this.q.trim() ? '« ' + this.q.trim() + ' »' : ''],
      effacer: function () { self.filtres[s.type] = null; self.explicites[s.type] = false; self.effacerFiltres(); } });
    this.rendreChiffres(s, liste);
    if (s.type === 'achats') { var dbl = trouvees.filter(function (l) { return l.f._doublon; }).length; if (dbl) this.elCorps.appendChild(h('p.doux', { style: { margin: '0 0 8px' }, text: pluriel(dbl, 'véhicule') + ' inscrit' + (dbl > 1 ? 's' : '') + ' dans les deux tableaux de l\'onglet (même NIV) : compté' + (dbl > 1 ? 's' : '') + ' une seule fois.' })); }
    if (this.selection) {
      var nMasq = (s.masquees || []).length;
      this.elCorps.appendChild(h('div.lmb-outils', [this.selection.bouton, h('span.doux', { text: 'Cochez des lignes pour « Ne plus suivre » — rien n\'est effacé du classeur' + (nMasq ? ' · ' + pluriel(nMasq, 'ligne') + ' retirée' + (nMasq > 1 ? 's' : '') + ' du suivi (au bas)' : '') + '.' })]));
    }
    this.elCorps.appendChild(this.tableau(s, liste));
    var masq = this.masqueesTrouvees(s);
    if (masq.length) this.elCorps.appendChild(this.blocMasquees(s, masq));
  };
  Lmb.prototype.masqueesTrouvees = function (s) {
    var q = this.q, cle = this.client, nom = this.clientNom();
    return (s.masquees || []).filter(function (l) {
      if (!AMX.correspond(l.c, q)) return false;
      if (!cle) return true;
      return s.type === 'libre' ? AMX.correspond(l.c, nom) : l.f._clientCle === cle;
    });
  };
  Lmb.prototype.blocMasquees = function (s, masq) {
    var self = this, ul = h('ul.lmb-liste-simple');
    masq.slice(0, 300).forEach(function (l) {
      var m = l.f._masque || {};
      ul.appendChild(h('li', [
        h('div.g', { style: { cursor: 'pointer' }, onclick: function () { self.detail(s, l); } }, [h('b', { text: titreLigne(s, l) || '—' }),
          h('span', { text: [sousLigne(s, l), 'retirée ' + (m.le ? 'le ' + AMX.fmtDateCourte(m.le) : '') + (m.par ? ' par ' + m.par : ''), m.r ? '« ' + m.r + ' »' : ''].filter(Boolean).join(' · ') })]),
        h('div.d', [h('button.btn.petit', { type: 'button', text: 'Reprendre le suivi', onclick: function () { self.masquer([l], false); } })])
      ]));
    });
    var tout = masq.length > 1 ? h('button.btn.petit.fantome', { type: 'button', text: 'Tout reprendre (' + masq.length + ')', onclick: function (e) { e.preventDefault(); AMX.confirmer('Reprendre le suivi', pluriel(masq.length, 'ligne') + ' ' + (masq.length > 1 ? 'reviennent' : 'revient') + ' dans la liste et les chiffres.', { ok: 'Reprendre' }).then(function (oui) { if (oui) self.masquer(masq, false); }); } }) : null;
    return h('details.lmb-masquees', [h('summary', { text: 'Retirés du suivi (' + masq.length + ') — toujours dans le classeur, pas comptés ici' }), h('div', { style: { margin: '8px 0 4px' } }, [tout]), ul]);
  };
  Lmb.prototype.rendreChiffres = function (s, liste) {
    var self = this, k = this.elKpis;
    /* Chaque chiffre est cliquable : il ouvre les lignes qui le composent (d = { lignes, valeur, droite }). */
    var t = function (v, lib, sous, d) { k.appendChild(h('button.kpi', { type: 'button', title: 'Voir le détail', onclick: function () { self.ouvrirDetail(Object.assign({ titre: lib + ' — ' + s.nom, total: v }, d || { lignes: liste })); } }, [h('span.libelle', { text: lib }), h('span.valeur', { text: v }), sous ? h('span.sous', { text: sous }) : null])); };
    var avec = function (champ) { return liste.filter(function (l) { return typeof l.f[champ] === 'number' && l.f[champ] !== 0; }); };
    if (s.type === 'flotte') {
      var cout = avec('_mois'), lease = liste.filter(function (l) { return l.f._loc === 'LEASE'; }), rental = liste.filter(function (l) { return l.f._loc === 'RENTAL'; }), alertes = liste.filter(function (l) { return (l.f._alertes || []).length || l.f._vendu; });
      var typeEtCout = function (l) { return l.f._loc + (typeof l.f.cout === 'number' ? ' · ' + argent2(l.f.cout) + ' / mois' : ''); };
      t(AMX.fmtNombre(liste.length), 'Lignes', liste.filter(function (l) { return l.f._actif; }).length + ' en location', { lignes: liste, droite: typeEtCout });
      t(argent(somme(liste, '_mois')), 'Location mensuelle', cout.length ? 'moyenne ' + argent(somme(cout, '_mois') / cout.length) : '', { lignes: cout, valeur: '_mois' });
      t(String(lease.length), 'LEASE', 'baux clients', { lignes: lease, valeur: 'cout' });
      t(String(rental.length), 'RENTAL', 'courtoisie, concessions', { lignes: rental, valeur: 'cout' });
      t(String(alertes.length), 'À surveiller', 'lignes avec une alerte', { lignes: alertes, droite: function (l) { return (l.f._vendu ? ['Vendu'] : []).concat((l.f._alertes || []).map(function (a) { return a[1]; })).join(' · '); } });
    } else if (s.type === 'contrats') {
      t(AMX.fmtNombre(liste.length), 'Contrats', '', { lignes: liste, droite: function (l) { return l.f.statut || ''; } });
      t(argent(somme(liste, 'solde')), 'Solde de la dette', 'intérêt ' + argent2(somme(liste, 'interetJour')) + ' / jour', { lignes: avec('solde'), valeur: 'solde', droite: function (l) { return typeof l.f.interetJour === 'number' ? 'intérêt ' + argent2(l.f.interetJour) + ' / jour' : ''; } });
      t(argent2(somme(liste, 'paiement')), 'Paiements mensuels', 'taxes incluses', { lignes: avec('paiement'), valeur: 'paiement', droite: function (l) { return l.f.jour ? 'le ' + l.f.jour + ' du mois' : ''; } });
      t(argent(somme(liste, 'encaisse')), 'Encaissé à ce jour', 'intérêt gagné ' + argent(somme(liste, 'interetGagne')), { lignes: avec('encaisse'), valeur: 'encaisse', droite: function (l) { return typeof l.f.interetGagne === 'number' ? 'intérêt ' + argent(l.f.interetGagne) : ''; } });
      t(argent(somme(liste, 'residuelle')), 'Valeurs résiduelles', 'rachats en fin de bail', { lignes: avec('residuelle'), valeur: 'residuelle', droite: function (l) { return l.f._fin ? 'fin ' + dateCourte(l.f._fin) : ''; } });
    } else if (s.type === 'achats') {
      var paye = somme(liste, 'prixPaye'), vente = somme(liste, 'prixVente'), profit = somme(liste, 'profit');
      t(AMX.fmtNombre(liste.length), 'Transactions', '', { lignes: liste, valeur: 'profit' });
      t(argent(paye), 'Achats', '', { lignes: avec('prixPaye'), valeur: 'prixPaye', droite: function (l) { return l.f.vendeur || ''; } });
      t(argent(vente), 'Ventes', '', { lignes: avec('prixVente'), valeur: 'prixVente', droite: function (l) { return l.f.acheteur || ''; } });
      t(argent(profit), 'Profit', paye ? (Math.round(1000 * profit / paye) / 10).toString().replace('.', ',') + ' % de l\'achat' : '', { lignes: avec('profit'), valeur: 'profit' });
    } else {
      t(AMX.fmtNombre(liste.length), 'Lignes', s.classeur ? s.classeur : '', { lignes: liste });
    }
  };
  /* Fenêtre « détail d'un chiffre » : les lignes qui le composent, triées par montant, avec le total ; un clic sur une ligne
     ouvre toutes ses colonnes. o = { titre, total, lignes, valeur (champ), droite(l), aller { cle, filtres } }. */
  Lmb.prototype.ouvrirDetail = function (o) {
    var self = this, lignes = (o.lignes || []).slice(), champ = o.valeur;
    if (champ) lignes.sort(function (a, b) { return (b.f[champ] || 0) - (a.f[champ] || 0); });
    var ul = h('ul.lmb-liste-simple'), max = 400;
    lignes.slice(0, max).forEach(function (l) {
      var s = l._src || self.sourceVue() || self.sources()[0];
      var d = o.droite ? o.droite(l) : '';
      ul.appendChild(h('li.cliquable', { onclick: function () { self.detail(s, l); } }, [
        h('div.g', [h('b', { text: titreLigne(s, l) || '—' }), h('span', { text: sousLigne(s, l) })]),
        h('div.d', [champ ? h('b', { text: argent2(l.f[champ]) }) : null, d ? h('span', { style: { display: 'block', color: 'var(--encre-3)', fontSize: '12px' }, text: d }) : null])
      ]));
    });
    if (!lignes.length) ul.appendChild(h('li', [h('span.doux', { text: 'Aucune ligne.' })]));
    var tete = h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', margin: '0 0 8px' } }, [
      h('span.doux', { text: pluriel(lignes.length, 'ligne') + (lignes.length > max ? ' (' + max + ' premières)' : '') + (this.client ? ' · client : ' + this.clientNom() : '') + (this.q.trim() ? ' · « ' + this.q.trim() + ' »' : '') }),
      h('b', { style: { fontSize: '18px' }, text: o.total || '' })
    ]);
    var boutons = [{ texte: 'Fermer' }];
    if (o.aller && o.aller.cle) boutons.push({ texte: 'Voir dans la liste', classe: 'primaire', action: function () { self.vue = o.aller.cle; self.filtres = o.aller.filtres || {}; self.explicites = {}; if (o.aller.filtres) Object.keys(o.aller.filtres).forEach(function (k) { self.explicites[k] = true; }); self.rendre(); return true; } });
    AMX.modale({ titre: o.titre, corps: h('div', [tete, ul]), large: true, proteger: false, boutons: boutons });
  };
  /* Colonnes du tableau par type ; un onglet libre montre ses 8 premières colonnes. */
  function colonnes(s) {
    if (s.type === 'flotte' || s.type === 'vendus') return [
      ['Stock', function (f) { return h('b.mono', { text: f.stock || '—' }); }],
      ['Véhicule', function (f) { return [f.modele || '—', f.vin ? h('span.s.mono', { text: f.vin }) : null]; }],
      ['Plaque', function (f) { return f.plaque || '—'; }],
      ['Loué à', function (f) { return f.loueA || '—'; }],
      ['Type', function (f) { return f._loc === 'Autre' ? (f.type || '—') : h('span.puce' + (f._loc === 'LEASE' ? '.info' : (f._loc === 'RENTAL' ? '.ok' : '.attention')), { text: f._loc }); }],
      ['Contrat', function (f) { var c = f._contratMaitre; return [f.contrat ? dateCourte(f.contrat) : (f.contratTexte || '—'), c && !c.s.base ? h('a.lmb-lien-maitre', { href: lienLigne(c.s, c.l), target: '_blank', rel: 'noopener', title: 'Ouvrir le contrat dans le fichier maître de calcul', onclick: function (e) { e.stopPropagation(); } }, ['Fichier maître' + (typeof c.l.f.solde === 'number' ? ' · solde ' + argent(c.l.f.solde) : '') + ' ↗']) : null]; }],
      ['Location / mois', function (f) { return moisEl(f); }, 'num'],
      ['Retour', function (f) { return f.retour ? [dateCourte(f.retour), f.kmRetour ? h('span.s', { text: AMX.fmtNombre(f.kmRetour) + ' km' }) : null] : (f.retourTexte || ''); }],
      ['Note', function (f) { return f.note || ''; }, 'note'],
      ['À surveiller', function (f) { return (f._vendu ? [h('span.puce', { text: 'Vendu (' + f._vendu.onglet + ')', style: { marginRight: '4px' } })] : []).concat(f._retourScan ? [h('span.puce.info', { text: 'Revenu (ScanAutomax)', style: { marginRight: '4px' } })] : []).concat((f._alertes || []).map(function (a) { return h('span.puce.' + (a[0] === 'rdprm' ? 'alerte' : 'attention'), { text: a[1], style: { marginRight: '4px' } }); })); }]
    ];
    if (s.type === 'contrats') return [
      ['Stock', function (f) { return h('b.mono', { text: f.stock || '—' }); }],
      ['Client', function (f) { return [f.client || '—', f.modele ? h('span.s', { text: f.modele }) : null]; }],
      ['Paiement', function (f) { return [argent2(f.paiement), f.jour ? h('span.s', { text: 'le ' + f.jour + ' du mois' }) : null]; }, 'num'],
      ['Prochain', function (f) { return f.prochain ? dateCourte(f.prochain) : '—'; }],
      ['Solde', function (f) { return argent2(f.solde); }, 'num'],
      ['Intérêt / jour', function (f) { return argent2(f.interetJour); }, 'num'],
      ['Résiduelle', function (f) { return argent(f.residuelle); }, 'num'],
      ['Fin', function (f) { return f._fin ? dateCourte(f._fin) : '—'; }],
      ['Statut', function (f) { return [f.statut ? h('span.puce' + (f._incomplet ? '.alerte' : ''), { text: f.statut }) : '—', f.note ? h('span.lmb-note', { text: f.note }) : null]; }]
    ];
    if (s.type === 'achats') return [
      ['Achat', function (f) { return f.date ? dateCourte(f.date) : (f.stock ? h('b.mono', { text: f.stock }) : '—'); }],
      ['Véhicule', function (f) { return [f._vehicule || '—', f.vin ? h('span.s.mono', { text: f.vin }) : null]; }],
      ['Vendeur', function (f) { return f.vendeur || '—'; }],
      ['Prix payé', function (f) { return argent2(f.prixPaye); }, 'num'],
      ['Acheteur', function (f) { return f.acheteur || '—'; }],
      ['Prix de vente', function (f) { return argent2(f.prixVente); }, 'num'],
      ['Profit', function (f) { return argent2(f.profit); }, 'num']
    ];
    return null;
  }
  Lmb.prototype.tableau = function (s, liste) {
    var self = this, cols = colonnes(s);
    if (!liste.length) return h('div.lmb-vide', { text: this.q ? 'Rien ne correspond à la recherche.' : 'Aucune ligne.' });
    var max = 500, thead, corps = h('tbody');
    if (cols) thead = h('thead', [h('tr', cols.map(function (c) { return h('th' + (c[2] ? '.' + c[2] : ''), { text: c[0] }); }))]);
    else thead = h('thead', [h('tr', s.entetes.slice(0, 8).map(function (e) { return h('th', { text: e }); }))]);
    /* 2 nov. — « retirer en glissant … applique ce principe partout » : au doigt, glisser la ligne vers la gauche ; à la souris,
       le × de la dernière colonne. Même « Ne plus suivre » que la fiche et « Sélectionner » : rien n'est effacé du classeur. */
    var glisse = !!AMX.glisserPourRetirer;
    if (glisse) thead.firstChild.appendChild(h('th.lmb-retirer', { 'aria-label': 'Ne plus suivre' }));
    liste.slice(0, max).forEach(function (l) {
      var tds = cols ? cols.map(function (c) { return h('td' + (c[2] ? '.' + c[2] : ''), [c[1](l.f)]); }) : l.c.slice(0, 8).map(function (v) { return h('td', { text: v }); });
      var tr = h('tr.cliquable', { 'data-vin': l.f._cle || '', onclick: function () { self.detail(l._src || s, l); } }, tds);
      if (glisse) {
        var td = h('td.lmb-retirer');
        if (l.f._cle) {
          var g = AMX.glisserPourRetirer(tr, { texte: 'Ne plus suivre', titre: 'Ne plus suivre cette ligne (au doigt : glisser la ligne vers la gauche) — le classeur ne change pas', icone: AMX.icones.fermer, action: function () { self.masquer([l], true); } });
          if (g.bouton) td.appendChild(g.bouton);
        }
        tr.appendChild(td);
      }
      corps.appendChild(tr);
    });
    var bloc = h('div', [h('div.lmb-table-cadre', [h('table.tableau.lmb-table', [thead, corps])])]);
    if (liste.length > max) bloc.appendChild(h('p.doux', { text: max + ' premières lignes sur ' + AMX.fmtNombre(liste.length) + ' — précisez la recherche.' }));
    return bloc;
  };
  function titreLigne(s, l) {
    var f = l.f;
    if (s.type === 'contrats') return (f.stock ? f.stock + ' · ' : '') + (f.client || f.modele || '');
    if (s.type === 'achats') return (f.stock ? f.stock + ' · ' : '') + (f._vehicule || f.vin || '') + (f.acheteur ? ' → ' + f.acheteur : '');
    if (f.stock || f.modele) return (f.stock ? f.stock + ' · ' : '') + (f.modele || '');
    return l.c.filter(Boolean).slice(0, 2).join(' · ');
  }
  function sousLigne(s, l) {
    var f = l.f;
    if (s.type === 'contrats') return [f.modele, f.solde !== undefined ? 'solde ' + argent(f.solde) : ''].filter(Boolean).join(' · ');
    if (s.type === 'flotte' || s.type === 'vendus') return [f.loueA, f.plaque, f.vin].filter(Boolean).join(' · ');
    if (s.type === 'achats') return [f.vendeur, f.profit !== undefined ? 'profit ' + argent(f.profit) : ''].filter(Boolean).join(' · ');
    return l.c.filter(Boolean).slice(2, 5).join(' · ');
  }
  Lmb.prototype.detail = function (s, l) {
    var dl = h('dl.lmb-detail'), ent = (l.b && s.blocs && s.blocs[l.b]) || s.entetes;
    ent.forEach(function (e, i) { var v = l.c[i]; if (!v) return; dl.appendChild(h('dt', { text: e })); dl.appendChild(h('dd', { text: v })); });
    if (!dl.firstChild) dl.appendChild(h('dd', { text: 'Ligne vide.' }));
    var self = this, lien = lienLigne(s, l), m = l.f._masque;
    var avis = m ? h('div.lmb-erreur-source', { style: { borderLeftColor: 'var(--ambre)', background: 'var(--ambre-bg)' }, text: 'Retirée du suivi' + (m.le ? ' le ' + AMX.fmtDateCourte(m.le) : '') + (m.par ? ' par ' + m.par : '') + (m.r ? ' — « ' + m.r + ' »' : '') + '. Elle reste dans le classeur.' }) : null;
    var note = l.f.note ? h('div.lmb-note', { style: { margin: '0 0 10px' }, text: 'Note : ' + l.f.note }) : null;
    var c = l.f._contratMaitre, blocC = null;
    if (c) {
      var fc = c.l.f;
      blocC = h('div.lmb-contrat-maitre', [
        h('b', { text: c.s.base ? 'Calcul' : 'Contrat au fichier maître de calcul' + (fc.stock ? ' — ' + fc.stock : '') }),
        h('span', { text: [fc.client, fc.statut, typeof fc.solde === 'number' ? 'solde ' + argent2(fc.solde) : '', typeof fc.paiement === 'number' ? 'paiement ' + argent2(fc.paiement) + ' / mois' : '', fc.prochain ? 'prochain prélèvement ' + dateCourte(fc.prochain) : '', fc._fin ? 'fin ' + dateCourte(fc._fin) : ''].filter(Boolean).join(' · ') }),
        lienLigne(c.s, c.l) ? h('a', { href: lienLigne(c.s, c.l), target: '_blank', rel: 'noopener', text: 'Ouvrir le contrat dans le fichier maître ↗' }) : null
      ]);
    }
    var estMaitre = s.type === 'contrats';
    AMX.modale({ titre: titreLigne(s, l) || s.nom, corps: h('div', [h('p.doux', { style: { margin: '0 0 10px' }, text: s.base ? 'Inscrit dans ScanAutomax' : s.nom + ' · ' + (s.classeur || '') + ' › ' + s.onglet + ', ligne ' + l.r }), avis, note, blocC, dl]), large: true,
      boutons: [{ texte: 'Fermer' }].concat(estMaitre || s.type === 'flotte' ? [{ texte: 'Dette', action: function () { self.dette(l); return true; } }] : [], self.papiersDe && (s.type === 'flotte' || s.type === 'vendus') ? [{ texte: 'Papiers', action: function () { self.papiersDe(l); return true; } }] : [], [
        { texte: m ? 'Reprendre le suivi' : 'Ne plus suivre', action: function () { if (m) return self.masquer([l], false); self.masquer([l], true); return true; } }],
        s.base && !estMaitre ? [
          l.f.retour || l.f.retourTexte ? { texte: 'Rouvrir', action: function () { self.rouvrir(l); return true; } } : { texte: 'Véhicule revenu', action: function () { self.terminer(l); return true; } },
          { texte: 'Modifier', action: function () { self.nouvelle(l); return true; } },
          { texte: 'Supprimer', action: function () { self.supprimer(l); return true; } },
          { texte: 'Faire le contrat', classe: 'primaire', action: function () { self.contrat(l); return true; } }
        ] : lien ? [{ texte: estMaitre ? 'Ouvrir dans le fichier maître' : 'Ouvrir la ligne dans Google Sheets', classe: 'primaire', action: function () { window.open(lien, '_blank', 'noopener'); return false; } }] : []) });
  };

  /* ------------------------------------------------------------------------------- onglets connectés */
  Lmb.prototype.ouvrirSources = function () {
    var self = this, rep = this.rep || { sources: [] }, compte = rep.compteScript || 'le compte du script';
    var corps = h('div');
    var liste = h('ul.lmb-liste-simple');
    (rep.sources || []).forEach(function (s) {
      liste.appendChild(h('li', [
        h('div.g', [h('b', { text: s.nom + ' — ' + (TYPES[s.type] || 'Onglet') }), h('span', { text: (s.classeur || s.id) + ' › ' + s.onglet + (s.erreur ? ' · ' + s.erreur : ' · ' + pluriel((s.lignes || []).length, 'ligne')) })]),
        h('div.d', [h('button.btn.petit.fantome', { type: 'button', text: 'Retirer', onclick: function () { AMX.confirmer('Retirer « ' + s.nom + ' »', 'L\'onglet ne sera plus lu par ScanAutomax (le classeur ne change pas).', { ok: 'Retirer', danger: true }).then(function (oui) { if (oui) self.sourcesPost({ op: 'retirer', cle: s.cle }, 'Onglet retiré', m); }); } })])
      ]));
    });
    corps.appendChild(liste);
    corps.appendChild(h('h4', { style: { margin: '16px 0 6px' }, text: 'Connecter un onglet' }));
    corps.appendChild(h('p.doux', { style: { margin: '0 0 8px' }, text: 'Collez le lien du classeur Google Sheets. Il doit être partagé en lecture avec ' + compte + '.' }));
    var inLien = h('input.saisie', { type: 'url', placeholder: 'https://docs.google.com/spreadsheets/d/…', autocomplete: 'off' });
    var btnVoir = h('button.btn', { type: 'button', text: 'Voir les onglets' });
    var zone = h('div', { style: { marginTop: '10px' } });
    corps.appendChild(h('div', { style: { display: 'flex', gap: '6px' } }, [inLien, btnVoir]));
    corps.appendChild(zone);
    btnVoir.addEventListener('click', function () {
      var lien = inLien.value.trim(); if (!lien) { inLien.focus(); return; }
      btnVoir.disabled = true; AMX.vider(zone); zone.appendChild(h('p.doux', { text: 'Lecture du classeur…' }));
      AMX.get({ lmbOnglets: '1', lien: lien }, { delai: 60000, secours: false }).then(function (d) {
        btnVoir.disabled = false; AMX.vider(zone);
        if (!d || d.ok === false || d.refuse) { zone.appendChild(h('div.lmb-erreur-source', { text: (d && d.erreur) || 'Lecture impossible.' })); return; }
        var sel = h('select.saisie'), inNom = h('input.saisie', { type: 'text', placeholder: 'Nom dans ScanAutomax' }), selType = h('select.saisie');
        d.onglets.forEach(function (o) { sel.appendChild(h('option', { value: o.nom, text: o.nom + ' (' + o.lignes + ' lignes)' })); });
        Object.keys(TYPES).forEach(function (t) { selType.appendChild(h('option', { value: t, text: t === 'libre' ? 'Libre (colonnes telles quelles)' : TYPES[t] })); });
        var majType = function () { var o = d.onglets.filter(function (x) { return x.nom === sel.value; })[0]; if (o) selType.value = o.type; inNom.value = sel.value; };
        sel.addEventListener('change', majType); majType();
        zone.appendChild(h('p', { style: { margin: '0 0 6px' } }, [h('b', { text: d.classeur })]));
        zone.appendChild(h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' } }, [sel, inNom, selType]));
        zone.appendChild(h('div', { style: { marginTop: '8px' } }, [h('button.btn.primaire', { type: 'button', text: 'Connecter cet onglet', onclick: function () { self.sourcesPost({ op: 'ajouter', lien: lien, onglet: sel.value, nom: inNom.value.trim() || sel.value, type: selType.value }, 'Onglet connecté', m); } })]));
      }, function (e) { btnVoir.disabled = false; AMX.vider(zone); zone.appendChild(h('div.lmb-erreur-source', { text: AMX.erreurTexte(e) })); });
    });
    var m = AMX.modale({ titre: 'Onglets connectés', corps: corps, large: true, proteger: false,
      boutons: [{ texte: 'Remettre par défaut', action: function () { AMX.confirmer('Remettre les onglets par défaut', 'Les quatre onglets de départ (flotte, contrats, vendus, achats / revente) reviennent ; les autres sont retirés.', { ok: 'Remettre' }).then(function (oui) { if (oui) self.sourcesPost({ op: 'reinitialiser' }, 'Onglets remis par défaut', m); }); return false; } }, { texte: 'Fermer' }] });
  };
  Lmb.prototype.sourcesPost = function (corps, ok, modale) {
    var self = this;
    corps.action = 'lmbSources';
    return AMX.post(corps, { delai: 60000 }).then(function (d) {
      if (!d || d.ok === false || d.refuse) { AMX.toast((d && d.erreur) || 'Refusé', 'erreur'); return; }
      AMX.toast(ok, 'ok');
      if (modale) try { modale.fermer(); } catch (e) {}
      if (corps.cle && corps.op === 'retirer' && self.vue === corps.cle) self.vue = 'resume';
      if (d.cle) self.vue = d.cle;
      self.charger(true);
    }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };

  /* ------------------------------------------------------------------------------- export */
  Lmb.prototype.exporter = function () {
    if (!this.rep) return;
    var self = this, feuilles = [];
    this.sources().forEach(function (s) {
      if (s.erreur) return;
      var l = self.trouvees(s); if (!l.length) return;
      feuilles.push({ nom: s.nom.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), lignes: [s.entetes].concat(l.map(function (x) { return x.c; })) });
    });
    if (!feuilles.length) { AMX.toast('Rien à exporter.', 'attention'); return; }
    var nom = 'lmb-' + new Date().toISOString().slice(0, 10);
    if (typeof XLSX === 'undefined') { AMX.toast('Excel indisponible dans ce navigateur.', 'erreur'); return; }
    var wb = XLSX.utils.book_new();
    feuilles.forEach(function (f) { var ws = XLSX.utils.aoa_to_sheet(f.lignes); ws['!cols'] = f.lignes[0].map(function (e, i) { return { wch: Math.min(40, Math.max(10, f.lignes.reduce(function (m, r) { return Math.max(m, String(r[i] || '').length); }, 0) + 2)) }; }); XLSX.utils.book_append_sheet(wb, ws, f.nom); });
    XLSX.writeFile(wb, nom + '.xlsx');
    AMX.toast(pluriel(feuilles.length, 'onglet') + ' exporté' + (feuilles.length > 1 ? 's' : '') + (this.q ? ' (filtrés par la recherche)' : ''), 'ok');
  };
})();
