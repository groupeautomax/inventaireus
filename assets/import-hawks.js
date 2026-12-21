/* =========================================================================
   Outils › Import › Importation Hawks (21 déc. 2026) — AMX.vues.ImportHawks

   Maxime : « tu vas créer un onglet Importation Hawks et après on va aller comparer avec la base de données de CDK ».
   Quatre gros onglets : Clients et Dossiers (tuiles, puis cartes ; recherche au serveur, 50 à la fois), À vérifier, Import et
   CDK (le classeur « EasyDeal_Hawkesbury_classe.xlsx » ; un export CDK déposé, lu dans le navigateur seulement : rapproché par NIV, sinon par # de stock).
   Serveur : ImportHawks.gs, POST importHawks. Propriétaires seulement. Aucune donnée dans ce fichier ni dans le navigateur.
   ========================================================================= */
(function (racine) {
  'use strict';
  var TABLES = ['Clients', 'Contrats', 'Contrats GM', 'Ventes au Livre', 'Soumissions', 'Véhicules échange', 'Produits F&I', 'Crédit et emplois', 'Bons de préparation', 'Service', 'Agenda', 'Véhicules', 'Ventes commerçants', 'Doublons à vérifier', 'Écarts GM et Livre', 'Fiches'],
    FACULTATIFS = ['Service', 'Fiches'], SECTIONS = ['Contrats', 'Contrats GM', 'Ventes au Livre', 'Service', 'Soumissions', 'Véhicules échange', 'Produits F&I', 'Crédit et emplois', 'Bons de préparation', 'Agenda', 'Doublons à vérifier'],
    MORCEAU = 40000;
  var LOT = 400;

  /* ------------------------------ Comparaison (pure, testée) ------------------------------ */
  function norm(s) { return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function nombre(s) {
    var t = String(s === null || s === undefined ? '' : s).replace(/[^\d.,\-]/g, '');
    if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
    return t === '' || isNaN(t) ? null : Number(t);
  }
  function deviner(entetes) {
    var n = entetes.map(norm), tr = function (re) { for (var i = 0; i < n.length; i++) if (re.test(n[i])) return i; return -1; };
    return { niv: tr(/^(VIN|NIV)|(VIN|NIV)(NO|NUMBER|NUMERO)?$|NUMERODESERIE|SERIALN/), stock: tr(/STOCK|^STK|INVENTAIRENO/), prix: tr(/^(PRIXDEVENTE|SALEPRICE|SELLINGPRICE|CASHPRICE|VEHICLEPRICE|PRIXVENTE)/) };
  }
  /* Tous les onglets regroupés par client. tables = { nom: [entetes, ligne, …] }. Rend [['ID client','Morceau','JSON'], …]. */
  function regrouper(tables) {
    var c = tables.Clients, m = {}, parContrat = {}, ordre = [], out = [['ID client', 'Morceau', 'JSON']];
    c.slice(1).forEach(function (r) { var id = String(r[0]); ordre.push(id); m[id] = { client: c[0].map(function (e, i) { return [e, r[i]]; }).filter(function (x) { return x[1] !== '' && x[1] !== undefined && x[1] !== null; }), sections: {} }; });
    var iK = tables.Contrats[0].indexOf('ID contrat'), iC = tables.Contrats[0].indexOf('ID client');
    tables.Contrats.slice(1).forEach(function (r) { parContrat[String(r[iK])] = String(r[iC]); });
    SECTIONS.forEach(function (t) {
      var v = tables[t]; if (!v || v.length < 2) return;
      var e = v[0], a = e.indexOf('ID client'), k = e.indexOf('ID contrat'), p = [e.indexOf('ID client A'), e.indexOf('ID client B')], garde = e.map(function (x, i) { return i; }).filter(function (i) { return !/^(ID client|Client|ID ligne)$/.test(e[i]); });
      v.slice(1).forEach(function (r) {
        (p[0] >= 0 ? [String(r[p[0]]), String(r[p[1]])] : [a >= 0 ? String(r[a]) : parContrat[String(r[k])]]).forEach(function (id) {
          if (!m[id]) return; var s = m[id].sections[t] || (m[id].sections[t] = { e: garde.map(function (i) { return e[i]; }), l: [] }); s.l.push(garde.map(function (i) { return r[i]; }));
        });
      });
    });
    ordre.forEach(function (id) { var j = JSON.stringify(m[id]); for (var n = 0; n * MORCEAU < j.length; n++) out.push([id, n, j.slice(n * MORCEAU, (n + 1) * MORCEAU)]); });
    return out;
  }
  /* a = EasyDeal { entetes, lignes }, b = CDK { entetes, lignes, col }. Chaque ligne CDK sert une seule fois. */
  function comparer(a, b) {
    var ca = { niv: a.entetes.indexOf('NIV'), stock: a.entetes.indexOf('# Stock'), prix: a.entetes.indexOf('Prix de vente') }, c = b.col, parNiv = {}, parStock = {}, pris = {};
    var ajoute = function (m, k, i) { if (k) (m[k] = m[k] || []).push(i); };
    b.lignes.forEach(function (r, i) { if (c.niv >= 0) { var k = norm(r[c.niv]); if (k.length === 17) ajoute(parNiv, k, i); } if (c.stock >= 0) ajoute(parStock, norm(r[c.stock]), i); });
    var libre = function (l) { return (l || []).filter(function (i) { return !pris[i]; }); };
    var out = { communs: [], ecarts: [], easydeal: [], cdk: [] }, reste = [];
    var pose = function (r, i, par) {
      pris[i] = true; var x = { a: r, b: b.lignes[i], par: par, prixA: null, prixB: null };
      if (ca.prix >= 0 && c.prix >= 0) { x.prixA = nombre(r[ca.prix]); x.prixB = nombre(b.lignes[i][c.prix]); }
      out.communs.push(x); if (x.prixA !== null && x.prixB !== null && Math.abs(x.prixA - x.prixB) >= 1) out.ecarts.push(x);
    };
    a.lignes.forEach(function (r) {   /* le NIV d'abord pour tout le monde : un # de stock réutilisé ne vole pas la bonne ligne */
      var l = libre(parNiv[norm(r[ca.niv])]);
      if (l.length > 1 && ca.prix >= 0 && c.prix >= 0) { var p = nombre(r[ca.prix]); l.sort(function (x, y) { return Math.abs((nombre(b.lignes[x][c.prix]) || 0) - p) - Math.abs((nombre(b.lignes[y][c.prix]) || 0) - p); }); }
      if (l.length) pose(r, l[0], 'NIV'); else reste.push(r);
    });
    reste.forEach(function (r) {
      var nv = norm(r[ca.niv]), l = libre(parStock[norm(r[ca.stock])]).filter(function (i) { var z = c.niv >= 0 ? norm(b.lignes[i][c.niv]) : ''; return !(nv.length === 17 && z.length === 17); });
      if (l.length === 1) pose(r, l[0], '# de stock'); else out.easydeal.push(r);
    });
    out.cdk = b.lignes.filter(function (r, i) { return !pris[i]; });
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { regrouper: regrouper, comparer: comparer, deviner: deviner, nombre: nombre, norm: norm }; return; }

  var AMX = racine.AMX, h = AMX.h;
  function peutVoir() { var p = AMX.session && AMX.session.perms; return !!(p && p.role === 'proprietaire'); }
  function appel(o, opts) { return AMX.post(Object.assign({ action: 'importHawks' }, o), Object.assign({ delai: 120000 }, opts || {})).then(function (d) { return AMX.verifier(d); }); }
  function erreur(e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); }
  function vide(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function lireFichier(f) {
    if (typeof XLSX === 'undefined') return Promise.reject(new Error('La bibliothèque Excel n\'est pas encore chargée. Réessayez.'));
    return f.arrayBuffer().then(function (b) { return XLSX.read(b, { type: 'array', cellNF: true }); });
  }
  /* Une date = le texte affiché par Excel (AAAA-MM-JJ), jamais un objet Date : aucun décalage de fuseau horaire. */
  function feuille(wb, nom) {
    var ws = wb.Sheets[nom], p = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : null, out = [];
    if (!p) return out;
    for (var r = p.s.r; r <= p.e.r; r++) {
      var l = [], plein = false;
      for (var c = p.s.c; c <= p.e.c; c++) {
        var x = ws[XLSX.utils.encode_cell({ r: r, c: c })], v = '';
        if (x && x.v !== undefined && x.v !== null) { v = x.t === 'n' ? (/[yd]/i.test(String(x.z || '').replace(/"[^"]*"|\[[^\]]*\]/g, '')) && x.w ? x.w : Math.round(x.v * 100) / 100) : (x.t === 'e' ? '' : x.v); }
        if (v !== '') plein = true; l.push(v);
      }
      if (plein) out.push(l);
    }
    return out;
  }
  function tableau(entetes, lignes, clic) {
    return h('div', { style: { overflowX: 'auto' } }, [h('table.tableau', [h('thead', [h('tr', entetes.map(function (e) { return h('th', { text: e }); }))]),
      h('tbody', lignes.map(function (r) { return h('tr', clic ? { style: { cursor: 'pointer' }, tabindex: '0', title: 'Ouvrir la fiche client', onclick: function () { clic(r); }, onkeydown: function (e) { if (e.key === 'Enter') clic(r); } } : {}, entetes.map(function (e, i) { return h('td', { text: r[i] === undefined || r[i] === null ? '' : String(r[i]) }); })); }))])]);
  }

  /* ------------------------------ Navigation (21 déc. 2026) ------------------------------
     Maxime : « fais un meilleur visuel, inspire-toi des pages que l'on a faites dernièrement, par tuiles, facile à naviguer
     avec de gros onglets ». Quatre gros onglets, des tuiles cliquables, des cartes au lieu des tableaux. Chaque écran a son
     adresse (#/outils/hawks?p=…) : le bouton Retour du téléphone fonctionne. Le texte cherché ne va jamais dans l'adresse.
     CACHE : les réponses déjà lues, en mémoire de la page seulement (rien de personnel n'est écrit sur l'appareil). */
  var ONGLETS = [['clients', 'Clients', 'admin'], ['dossiers', 'Dossiers', 'achat'], ['verifier', 'À vérifier', 'alerte'], ['import', 'Import et CDK', 'telecharger']];
  var STATUTS = [
    { id: '', nom: 'Tous les clients', s: 'toutes les fiches, sans doublons', c: '' },
    { id: 'achete', v: 'Acheté à Hawkesbury', nom: 'Acheté à Hawkesbury', s: 'au moins un véhicule acheté ou loué ici', c: 'vert' },
    { id: 'ailleurs', v: 'Acheté ailleurs', nom: 'Acheté ailleurs', s: 'ont choisi un autre concessionnaire', c: 'rouge' },
    { id: 'actif', v: 'Actif, sans achat', nom: 'Actifs, sans achat', s: 'à relancer : une démarche récente, pas d\'achat', c: 'ambre' },
    { id: 'recent', recent: true, nom: 'Actifs 90 jours', s: 'tous ceux qui ont bougé récemment', c: 'bleu' },
    { id: 'sans', v: 'Sans achat connu', nom: 'Sans achat connu', s: 'aucun achat trouvé', c: '' }];
  /* Chaque onglet du classeur : sa tuile, puis ce qu'une carte montre en premier. Le reste est sous « Tous les détails ». */
  var VEH = ['Année', 'Marque', 'Modèle', 'Version'];
  var CARTES = {
    'Contrats': { nom: 'Contrats', s: 'achats et locations', ic: 'vente', titre: VEH, date: 'Livraison', montant: 'Prix de vente', puces: ['État', 'Type', 'Statut'], faits: ['Versement', 'Fréquence', 'Terme (mois)', 'Taux (%)', 'Banque', 'Fin de contrat', '# Stock', 'NIV'] },
    'Soumissions': { nom: 'Soumissions', s: 'tous les prix présentés', ic: 'offres', titre: VEH, date: 'Date', montant: 'Prix de vente', puces: ['État', 'Type', 'Raison de la perte'], faits: ['Versement', 'Fréquence', 'Terme (mois)', 'Taux (%)', 'Comptant', 'Échange alloué', '# Stock', 'NIV'] },
    'Ventes au Livre': { nom: 'Livre des ventes', s: 'les ventes de ScanAutomax', ic: 'resultat', titre: VEH, date: 'Date', puces: ['Type', 'Statut'], faits: ['Paiement', '# Stock', 'NIV', 'Client au Livre'] },
    'Contrats GM': { nom: 'Financière GM', s: 'contrats de GM Dealer Direct', ic: 'relance', titre: ['Année', 'Modèle'], date: 'Fin', dateNom: 'Finit le', puces: ['Type'], faits: ['Début', 'Terme (mois)', 'Nom chez GM', 'NIV', 'Note'] },
    'Véhicules échange': { nom: 'Échanges', s: 'véhicules repris ou évalués', ic: 'voiture', titre: VEH, date: 'Date', montant: 'Valeur allouée', puces: [], faits: ['Km', 'Valeur réelle', 'Solde dû', 'Surévaluation', 'NIV'] },
    'Produits F&I': { nom: 'Produits F&I', s: 'protections et garanties', ic: 'ok', titre: ['Produit'], date: 'Date contrat', montant: 'Prix de vente', puces: ['Contrat'], faits: ['Coûtant', 'Profit'] },
    'Crédit et emplois': { nom: 'Crédit et emplois', s: 'demandes de crédit', ic: 'cadenas', titre: ['Employeur'], sinon: 'Demande de crédit', date: 'Date', puces: ['Rôle', 'Portail'], faits: ['Occupation', 'Revenu brut (annuel probable)', 'Revenu mensuel brut', 'Loyer ou paiement mensuel', 'Commentaires'] },
    'Bons de préparation': { nom: 'Bons de préparation', s: 'travaux avant livraison', ic: 'outils', titre: ['Année', 'Marque', 'Modèle'], date: 'Date', puces: [], faits: ['Travaux', 'Livraison', '# Stock', 'NIV'] },
    'Service': { nom: 'Service', s: 'visites et réparations', ic: 'service', titre: VEH, sinon: 'Visite au service', date: 'Date', montant: 'Montant', puces: [], faits: [] },
    'Agenda': { nom: 'Agenda', s: 'appels et livraisons prévus', ic: 'texto', titre: ['Action'], date: 'Date', puces: [], faits: ['Note', 'Conseiller', 'Traité'] },
    'Véhicules': { nom: 'Véhicules', s: 'tout l\'inventaire passé', ic: 'inventaire', titre: VEH, date: 'Reçu le', dateNom: 'Reçu le', montant: 'Prix détail', puces: ['État', 'Statut'], faits: ['Km', 'Prix coûtant', '# Stock', 'NIV'] },
    'Ventes commerçants': { nom: 'Ventes commerçants', s: 'véhicules vendus à d\'autres marchands', ic: 'externe', titre: VEH, sous: 'Acheteur', date: 'Date', montant: 'Prix détail (fiche)', puces: ['État'], faits: ['Ville', 'Coûtant (fiche)', '# Stock', 'NIV'] },
    'Doublons à vérifier': { nom: 'Doublons possibles', s: 'deux fiches qui sont peut-être la même personne', ic: 'copier', c: 'ambre' },
    'Écarts GM et Livre': { nom: 'Écarts GM et Livre', s: 'EasyDeal, GM et le Livre ne disent pas la même chose', ic: 'alerte', c: 'ambre', titre: ['Écart'], date: 'Date', puces: [], faits: ['Nom EasyDeal', 'Nom chez GM ou au Livre', 'NIV', 'Précision'] }
  };
  var DOSSIERS = ['Contrats', 'Soumissions', 'Ventes au Livre', 'Contrats GM', 'Véhicules échange', 'Produits F&I', 'Crédit et emplois', 'Bons de préparation', 'Agenda', 'Véhicules', 'Ventes commerçants', 'Service'];
  var CACHE = { qui: '', m: {} }, NOMBRES = 'amx_cache_hawks';   /* NOMBRES : seulement des totaux, pour des tuiles pleines dès l'ouverture ; effacé à la déconnexion */
  function garde(o) {
    var qui = AMX.session.courriel || '', k = JSON.stringify(o);
    if (CACHE.qui !== qui) CACHE = { qui: qui, m: {} };
    if (!CACHE.m[k]) { var m = CACHE.m; m[k] = appel(o, { rejouer: true }).catch(function (e) { delete m[k]; throw e; }); }
    return CACHE.m[k];
  }
  function totaux(x) {
    var t = {}; try { t = JSON.parse(localStorage.getItem(NOMBRES) || '{}') || {}; } catch (e) {}
    if (x) { Object.assign(t, x); try { localStorage.setItem(NOMBRES, JSON.stringify(t)); } catch (e) {} }
    return t;
  }
  function lienVers(q) { return AMX.lien('outils', 'hawks', q || {}); }
  function icone(n) { return h('span.hk-ic', { html: AMX.icones[n] || AMX.icones.info, 'aria-hidden': 'true' }); }
  function plein(x) { return x !== '' && x !== null && x !== undefined; }
  function montant(e, x) { if (!/^(Prix|PDSF|Versement|Comptant|Échange alloué|Solde|Valeur|Coûtant|Profit|Surévaluation|Résiduel|Revenu|Commissions|Autres revenus|Loyer|Hypothèque|Montant)/.test(e)) return null; var n = nombre(x); return n === null ? null : AMX.fmtArgent(n, n % 1 ? 2 : 0); }
  function montre(e, x) { var m = montant(e, x); if (m !== null) return m; if (e === 'Km') { var n = nombre(x); return n === null ? x : AMX.fmtNombre(n) + ' km'; } return String(x).replace(/^(\d{4}-\d\d-\d\d)[ T]00:00.*$/, '$1'); }
  function couleur(e, x) { return /^(Annulé|Annulée|Raison)/.test(x) || e === 'Raison de la perte' ? 'rouge' : /^(Actif|Vendue|Livré)$/.test(x) ? 'vert' : x === 'Location' ? 'violet' : /^(Neuf|Financement)$/.test(x) ? 'bleu' : 'gris'; }
  function puce(t, c) { return h('span.badge.sans-point.' + c, { text: t }); }

  function style() {
    if (document.getElementById('css-hawks')) return;
    var s = document.createElement('style'); s.id = 'css-hawks';
    s.textContent = [
      '.hk { max-width: 1240px; } .hk a { color: inherit; text-decoration: none; }',
      '.hk-onglets { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 0 0 20px; }',
      '.hk-onglet { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 64px; padding: 10px 14px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 18px; font: inherit; font-size: 17px; font-weight: 700; color: var(--encre-2); cursor: pointer; text-align: center; }',
      '.hk-onglet:hover, .hk-tuile:hover, .hk-carte.clic:hover { border-color: var(--ligne-forte); box-shadow: 0 6px 18px rgba(16, 24, 40, .07); }',
      '.hk a.hk-onglet.actif, .hk-onglet.actif { background: var(--vert); border-color: var(--vert); color: #fff; }',
      '.hk-ic { display: inline-flex; flex: none; } .hk-ic svg { width: 24px; height: 24px; }',
      '.hk-cherche { display: flex; gap: 10px; margin: 0 0 18px; } .hk-cherche input { flex: 1 1 auto; min-width: 0; min-height: 56px; padding: 0 20px; font: inherit; font-size: 17px; border: 1px solid var(--ligne-forte); border-radius: 16px; background: var(--carte); color: var(--encre); } .hk-cherche input:focus { outline: none; border-color: var(--vert); box-shadow: 0 0 0 3px rgba(0, 136, 64, .15); }',
      '.hk-cherche button { min-height: 56px; padding: 0 24px; border-radius: 16px; font-size: 16px; }',
      '.hk-tuiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }',
      '.hk-tuile { display: flex; flex-direction: column; gap: 4px; min-height: 148px; padding: 18px 20px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 20px; }',
      '.hk-tuile .t { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; color: var(--encre-2); } .hk-tuile .t .hk-ic { color: var(--vert-fonce); }',
      '.hk-tuile .v { font-size: 40px; font-weight: 800; line-height: 1.15; letter-spacing: -.02em; font-variant-numeric: tabular-nums; } .hk-tuile .s { margin-top: auto; font-size: 14px; color: var(--encre-3); }',
      '.hk-tuile.vert .v { color: var(--vert-fonce); } .hk-tuile.bleu .v { color: var(--bleu); } .hk-tuile.rouge .v { color: var(--rouge); }',
      '.hk-tuile.ambre { background: #FEF6E7; border-color: #F6DEA8; } .hk-tuile.ambre .v { color: var(--ambre); }',
      '.hk-tuile.attend { border-style: dashed; border-color: var(--ligne-forte); } .hk-tuile.attend .v { font-size: 22px; color: var(--encre-3); }',
      '.hk-retour { display: inline-flex; align-items: center; min-height: 48px; padding: 0 20px; margin: 0 0 14px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 14px; font: inherit; font-size: 16px; font-weight: 700; cursor: pointer; color: var(--encre); }',
      '.hk-tete { display: flex; align-items: baseline; gap: 6px 14px; flex-wrap: wrap; margin: 0 0 14px; } .hk-tete h2 { margin: 0; font-size: 24px; } .hk-tete span { font-size: 15px; color: var(--encre-3); }',
      '.hk-liste { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; }',
      '.hk-carte { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 18px 20px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 18px; } .hk-carte.clic { cursor: pointer; }',
      '.hk-carte .haut { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; } .hk-carte .nom { font-size: 18px; font-weight: 700; line-height: 1.3; overflow-wrap: anywhere; } .hk-carte .prix { font-size: 19px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }',
      '.hk-carte .sous { font-size: 14px; color: var(--encre-3); overflow-wrap: anywhere; } .hk-puces { display: flex; flex-wrap: wrap; gap: 6px; } .hk .badge { font-size: 13px; white-space: normal; }',
      '.hk-faits { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px 16px; } .hk-faits > div { min-width: 0; overflow-wrap: anywhere; font-size: 15px; } .hk-faits .large { grid-column: 1 / -1; } .hk-faits b { display: block; font-size: 13px; font-weight: 500; color: var(--encre-3); }',
      '.hk-carte details { font-size: 14px; } .hk-carte summary { min-height: 32px; display: flex; align-items: center; cursor: pointer; font-weight: 600; color: var(--vert-fonce); } .hk-carte details .hk-faits { margin-top: 8px; }',
      '.hk-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; } .hk a.hk-action { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 16px; border: 1px solid var(--ligne-forte); border-radius: 12px; font-size: 15px; font-weight: 700; } .hk a.hk-action.plein { background: var(--vert); border-color: var(--vert); color: #fff; }',
      '.hk-plus { display: flex; justify-content: center; margin: 20px 0; } .hk-plus button { min-height: 54px; padding: 0 30px; font-size: 16px; border-radius: 16px; }',
      '.hk-fiche { padding: 24px 26px; border-radius: 20px; margin-bottom: 16px; } .hk-fiche h2 { margin: 0; font-size: 28px; line-height: 1.2; overflow-wrap: anywhere; } .hk-fiche .hk-actions { margin: 0; } .hk-fiche .hk-action { min-height: 50px; }',
      '.hk-sections { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; margin: 0 0 18px; } .hk-section { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 76px; padding: 8px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 16px; font: inherit; cursor: pointer; color: var(--encre-2); } .hk-section b { font-size: 22px; font-weight: 800; line-height: 1.1; color: var(--encre); } .hk-section span { font-size: 14px; font-weight: 700; } .hk-section.actif { background: var(--vert); border-color: var(--vert); color: #fff; } .hk-section.actif b { color: #fff; }',
      '.hk h3 { margin: 22px 0 10px; font-size: 19px; } .hk h3:first-child { margin-top: 0; } .hk-vide { padding: 34px 20px; text-align: center; font-size: 16px; color: var(--encre-3); background: var(--carte); border: 1px dashed var(--ligne-forte); border-radius: 18px; }',
      '.hk-paire { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .hk-paire > div { display: flex; flex-direction: column; gap: 4px; min-width: 0; overflow-wrap: anywhere; font-size: 14px; padding: 12px; border-radius: 12px; background: var(--carte-2); } .hk-paire .nom { font-size: 16px; } .hk-paire .hk-action { margin-top: auto; }',
      '@media (max-width: 1000px) { .hk-tuiles { grid-template-columns: 1fr 1fr; } .hk-sections { grid-template-columns: repeat(3, minmax(0, 1fr)); } }',
      '@media (max-width: 640px) { .hk-dedans .entete-page, .hk-dedans .hk-onglets { display: none; } .hk { padding-bottom: 90px; } .hk-onglets { grid-template-columns: 1fr 1fr; gap: 10px; } .hk-onglet { min-height: 60px; font-size: 16px; padding: 8px; } .hk-tuiles { gap: 10px; } .hk-tuile { min-height: 132px; padding: 14px; border-radius: 16px; } .hk-tuile .t { font-size: 15px; line-height: 1.25; } .hk-tuile .v { font-size: 32px; } .hk-tuile .s { font-size: 13px; } .hk-tuile .t .hk-ic { display: none; } .hk-liste { grid-template-columns: 1fr; } .hk-cherche button { padding: 0 16px; } .hk-fiche { padding: 18px; } .hk-fiche h2 { font-size: 24px; } .hk-fiche .hk-action { flex: 1 1 auto; white-space: nowrap; } }'
    ].join('\n');
    document.head.appendChild(s);
  }

  function ImportHawks(ctx) {
    style();
    this.etat = {}; this.etatConnu = 'attente'; this.enCours = false; this.q = ''; this.pages = {}; this.hauteurs = {}; this.tour = 0;   /* 21 déc. : l'état n'est jamais « pas importé » avant la réponse du serveur */
    this.elOnglets = h('nav.hk-onglets', { 'aria-label': 'Importation Hawks' });
    this.elCorps = h('div');
    this.el = h('div.page.hk', [h('div.entete-page', [h('div', { style: { minWidth: 0 } }, [h('h1', 'Clients de Hawkesbury'), h('p', 'EasyDeal, GM et le Livre des ventes réunis. Propriétaires seulement.')])]), this.elOnglets, this.elCorps]);
    if (!peutVoir()) { this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', { text: 'Cette page est réservée aux propriétaires.' })])); return; }
    this.lireEtat();
    this.naviguer(ctx || {});
  }
  ImportHawks.prototype.lireEtat = function () {
    var self = this;
    return appel({ op: 'etat' }, { rejouer: true }).then(function (d) {
      self.etat = d.etat || {}; self.etatConnu = 'oui';
      var t = {}; Object.keys(self.etat).forEach(function (k) { t[k] = self.etat[k].n; }); totaux(t);
    }, function (e) { self.etatConnu = 'echec'; erreur(e); }).then(function () { if (!self.enCours && !self.arret && /^(clients|dossiers|verifier|import)$/.test(self.p)) self.rendre(); });
  };
  ImportHawks.prototype.demonter = function () { this.arret = true; };
  /* L'adresse décide de l'écran. On retient la hauteur de défilement de l'écran quitté pour y revenir au même endroit. */
  ImportHawks.prototype.naviguer = function (ctx) {
    if (!peutVoir()) return;
    if (this.enCours) { AMX.toast('Un import est en cours : attendez la fin.'); return; }
    this.params = (ctx && ctx.params) || {}; this.p = /^(clients|dossiers|verifier|import|liste|fiche)$/.test(this.params.p) ? this.params.p : 'clients';
    this.cle = JSON.stringify([this.p, this.params.g, this.params.t, this.params.id]);
    this.rendre();
    var self = this, y = this.hauteurs[this.cle]; if (y) setTimeout(function () { window.scrollTo(0, y); }, 60);
  };
  ImportHawks.prototype.partir = function (q) { this.hauteurs[this.cle] = window.scrollY; AMX.aller('outils', 'hawks', q); };
  ImportHawks.prototype.lien = function (sel, q, attrs, enfants) {   /* un vrai lien : appui long, nouvel onglet et Retour fonctionnent */
    var self = this;
    return h('a.' + sel, Object.assign({ href: lienVers(q), onclick: function (e) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; self.hauteurs[self.cle] = window.scrollY; } }, attrs || {}), enfants);
  };
  ImportHawks.prototype.rendre = function () {
    var self = this, t = this.params.t, actif = this.p === 'liste' ? (t ? (DOSSIERS.indexOf(t) >= 0 ? 'dossiers' : 'verifier') : 'clients') : this.p === 'fiche' ? 'clients' : this.p;
    this.el.classList.toggle('hk-dedans', this.p === 'liste' || this.p === 'fiche');   /* sur téléphone, une liste ou une fiche prend tout l'écran */
    this.tour++; vide(this.elOnglets); vide(this.elCorps);
    ONGLETS.forEach(function (o) { self.elOnglets.appendChild(self.lien('hk-onglet' + (o[0] === actif ? '.actif' : ''), { p: o[0] }, { 'aria-current': o[0] === actif ? 'page' : null }, [icone(o[2]), h('span', { text: o[1] })])); });
    this['ecran_' + this.p]();
  };
  ImportHawks.prototype.retour = function (q, texte) { this.elCorps.appendChild(this.lien('hk-retour', q, {}, '‹ ' + texte)); };

  /* ------------------------------ Gros onglet Clients : recherche et tuiles ------------------------------ */
  ImportHawks.prototype.recherche = function (invite, chercher) {
    var self = this, q = h('input', { type: 'search', placeholder: invite, 'aria-label': invite, value: this.q, enterkeyhint: 'search', autocomplete: 'off' });
    var go = function () { self.q = q.value.trim(); chercher(); };
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { q.blur(); go(); } });
    return h('div.hk-cherche', [q, h('button.btn.primaire', { type: 'button', text: 'Chercher', onclick: go })]);
  };
  function tuile(self, q, titre, valeur, sous, classe, ic) {
    return self.lien('hk-tuile' + (classe ? '.' + classe : ''), q, {}, [h('div.t', [ic ? icone(ic) : null, h('span', { text: titre })]), h('div.v', { text: valeur }), h('div.s', { text: sous })]);
  }
  ImportHawks.prototype.ecran_clients = function () {
    var self = this, g = h('div.hk-tuiles'); this.q = '';   /* une tuile montre toujours toute sa liste */
    this.elCorps.appendChild(this.recherche('Nom, téléphone, ville…', function () { self.partir({ p: 'liste' }); }));
    var dessiner = function () {
      var n = totaux(); vide(g);
      STATUTS.forEach(function (x) { var v = x.recent ? n.recent : x.v ? n['s_' + x.id] : n.Clients; g.appendChild(tuile(self, x.id ? { p: 'liste', g: x.id } : { p: 'liste' }, x.nom, v === undefined ? '…' : AMX.fmtNombre(v), x.s, x.c)); });
    };
    dessiner(); this.elCorps.appendChild(g);
    /* Les chiffres, puis les listes les plus ouvertes, lues d'avance : un clic sur une tuile est alors immédiat. */
    var suite = function (o) { return function () { return self.arret || self.p !== 'clients' ? null : garde(o); }; };
    garde(demande({}, '', 0)).then(function (d) {
      var t = {}; STATUTS.forEach(function (x) { if (x.v) t['s_' + x.id] = (d.statuts || {})[x.v] || 0; }); totaux(t); if (g.isConnected) dessiner();
    }).then(suite(demande(STATUTS[4], '', 0))).then(function (d) { if (!d) return; totaux({ recent: d.total }); if (g.isConnected) dessiner(); })
      .then(suite(demande(STATUTS[1], '', 0))).then(suite(demande(STATUTS[3], '', 0))).catch(function (e) { if (g.isConnected && totaux().s_achete === undefined) erreur(e); });
  };
  function demande(x, q, page) { return { op: 'lire', table: 'Clients', q: q, page: page, statut: x.v || '', actifs: !!x.recent }; }

  /* ------------------------------ Gros onglets Dossiers et À vérifier ------------------------------ */
  ImportHawks.prototype.tuilesDe = function (l) {
    var self = this, n = totaux(); this.q = '';
    this.elCorps.appendChild(h('div.hk-tuiles', l.map(function (t) {
      var c = CARTES[t], sans = t === 'Service' && !self.etat.Service;
      return tuile(self, sans ? { p: 'import' } : { p: 'liste', t: t }, c.nom, sans ? 'Attend CDK' : n[t] === undefined ? (self.etatConnu === 'attente' ? '…' : '—') : AMX.fmtNombre(n[t]), sans ? 'l\'historique viendra de l\'export de CDK' : c.s, sans ? 'attend' : c.c, c.ic);
    })));
  };
  ImportHawks.prototype.ecran_dossiers = function () { this.tuilesDe(DOSSIERS); };
  ImportHawks.prototype.ecran_verifier = function () { this.tuilesDe(['Doublons à vérifier', 'Écarts GM et Livre']); };
  ImportHawks.prototype.ecran_import = function () { this.volet_importer(); this.elCorps.appendChild(h('h3', 'Comparer avec CDK')); this.volet_cdk(); };

  /* ------------------------------ Importer ------------------------------ */
  ImportHawks.prototype.volet_importer = function () {
    var self = this, fichier = h('input', { type: 'file', accept: '.xlsx', 'aria-label': 'Classeur EasyDeal' }), lignes = {}, btn = h('button.btn.primaire', { type: 'button', text: 'Importer', disabled: true }), wb = null;
    var corps = h('tbody', TABLES.map(function (t) {
      var e = self.etat[t]; lignes[t] = h('td', { text: e ? AMX.fmtNombre(e.n) + ' lignes · ' + new Date(e.le).toLocaleString('fr-CA') : (self.etatConnu === 'attente' ? 'Vérification…' : self.etatConnu === 'echec' ? 'État inconnu : rechargez la page' : t === 'Service' ? 'Attend l\'export de CDK' : 'Pas encore importé') });
      return h('tr', [h('td', { text: t === 'Fiches' ? 'Fiches client (tout regroupé)' : t }), lignes[t]]);
    }));
    fichier.addEventListener('change', function () {
      wb = null; btn.disabled = true; if (!fichier.files[0]) return;
      lireFichier(fichier.files[0]).then(function (w) {
        var m = TABLES.filter(function (t) { return FACULTATIFS.indexOf(t) < 0 && w.SheetNames.indexOf(t) < 0; });
        if (m.length) throw new Error('Ce n\'est pas le bon classeur. Onglets absents : ' + m.join(', ') + '.');
        wb = w; btn.disabled = false; AMX.toast('Classeur lu. Cliquez « Importer ».');
      }).catch(erreur);
    });
    btn.addEventListener('click', function () {
      if (!wb || self.enCours) return;
      self.enCours = true; btn.disabled = true; fichier.disabled = true;
      var lus = {};
      TABLES.reduce(function (p, t) { return p.then(function () {
        if (t === 'Fiches') return self.envoyer(t, regrouper(lus), lignes[t]);
        if (wb.SheetNames.indexOf(t) < 0) { lignes[t].textContent = 'Absent du classeur (attend l\'export de CDK)'; return null; }
        lus[t] = feuille(wb, t); return self.envoyer(t, lus[t].slice(), lignes[t]);
      }); }, Promise.resolve())
        .then(function () { CACHE.m = {}; try { localStorage.removeItem(NOMBRES); } catch (e) {} AMX.toast('Importation terminée.'); }, erreur)
        .then(function () { self.enCours = false; btn.disabled = false; fichier.disabled = false; });
    });
    this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', [
      h('p', 'Choisissez le classeur « EasyDeal_Hawkesbury_classe » et gardez cette page ouverte pendant l\'envoi. Un nouvel import remplace l\'ancien ; il n\'ajoute pas de doubles.'),
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', margin: '12px 0' } }, [fichier, btn]),
      h('table.tableau', [h('thead', [h('tr', [h('th', 'Onglet'), h('th', 'État')])]), corps])])]));
  };
  ImportHawks.prototype.envoyer = function (t, v, el) {
    var self = this, e = v.shift(), total = v.length;
    el.textContent = 'Début…';
    return appel({ op: 'debut', table: t, entetes: e }).then(function (d) {
      var suite = function (i) {
        if (self.arret) throw new Error('Importation arrêtée : la page a été quittée.');
        if (i >= total) return appel({ op: 'fin', table: t, lot: d.lot, attendu: total });
        el.textContent = AMX.fmtNombre(i) + ' / ' + AMX.fmtNombre(total);
        var n = 0, taille = 0; while (n < LOT && i + n < total && (n === 0 || taille < 900000)) { taille += t === 'Fiches' ? v[i + n][2].length : 200; n++; }
        return appel({ op: 'lot', table: t, lot: d.lot, depart: i, lignes: v.slice(i, i + n) }, { rejouer: true }).then(function () { return suite(i + n); });
      };
      return suite(0);
    }).then(function (r) { self.etat = r.etat; el.textContent = AMX.fmtNombre(total) + ' lignes · importé'; }, function (x) { el.textContent = 'Échec'; throw new Error(t + ' : ' + AMX.erreurTexte(x)); });
  };

  /* ------------------------------ Une liste, en cartes ------------------------------ */
  function telephone(c) { return c['Ne pas téléphoner (GM)'] === 'Oui' ? '' : (c['Téléphone'] || c['Cellulaire / autre'] || ''); }
  function actions(c) {   /* jamais de bouton Appeler pour un client marqué « ne pas téléphoner » */
    var t = telephone(c), m = c.Courriel, stop = function (e) { e.stopPropagation(); };
    return t || m ? h('div.hk-actions', [t ? h('a.hk-action.plein', { href: 'tel:' + String(t).replace(/[^\d+]/g, ''), onclick: stop, text: 'Appeler ' + t }) : null, m ? h('a.hk-action', { href: 'mailto:' + m, onclick: stop }, [icone('courriel'), 'Courriel']) : null]) : null;
  }
  function pucesClient(c) {
    var s = c['Statut client'], l = [];
    if (s) l.push(puce(s, s === 'Acheté à Hawkesbury' ? 'vert' : s === 'Acheté ailleurs' ? 'rouge' : s === 'Actif, sans achat' ? 'ambre' : 'gris'));
    if (c['Actif (90 jours)'] === 'Oui') l.push(puce('Actif depuis 90 jours', 'bleu'));
    if (c['Financière GM'] === 'Oui') l.push(puce('Financière GM' + (c['Fin du contrat GM'] ? ' · finit le ' + montre('', c['Fin du contrat GM']) : ''), 'violet'));
    if (c['Ne pas téléphoner (GM)'] === 'Oui') l.push(puce('Ne pas téléphoner', 'rouge'));
    return h('div.hk-puces', l);
  }
  function nomDe(c) { return [c['Prénom'], c.Nom].filter(Boolean).join(' ') || c.Entreprise || 'Client sans nom'; }
  function objet(e, r) { var o = {}; e.forEach(function (x, i) { if (plein(r[i])) o[x] = r[i]; }); return o; }
  function faits(o, cles) {
    var l = cles.filter(function (k) { return plein(o[k]); });
    return l.length ? h('div.hk-faits', l.map(function (k) { var v = montre(k, o[k]); return h('div' + (v.length > 40 ? '.large' : ''), [h('b', { text: k }), v]); })) : null;
  }
  ImportHawks.prototype.carteClient = function (e, r) {
    var self = this, c = objet(e, r), id = String(c['ID client']), q = { p: 'fiche', id: id };
    return h('div.hk-carte.clic', { onclick: function (ev) { if (!ev.target.closest('a')) self.partir(q); } }, [
      h('div', [this.lien('nom', q, {}, nomDe(c)), h('div.sous', { text: [c.Entreprise && c.Entreprise !== nomDe(c) ? c.Entreprise : '', c.Ville, c['Conseiller (dernier)']].filter(Boolean).join(' · ') })]),
      pucesClient(c), faits(c, ['Dernier achat', 'Dernière soumission']), actions(c)]);
  };
  /* Une ligne de n'importe quel onglet. dansFiche = sans le nom du client ni le lien vers sa fiche. */
  ImportHawks.prototype.carte = function (t, e, r, dansFiche) {
    var self = this, x = CARTES[t], o = objet(e, r);
    if (t === 'Doublons à vérifier') return h('div.hk-carte', { style: { gridColumn: 'span 1' } }, [h('div.nom', { text: o.Raison || 'À vérifier' }), h('div.hk-paire', ['A', 'B'].map(function (z) {
      return h('div', [h('div.nom', { text: o['Nom ' + z] || 'Sans nom' })].concat(['Téléphone ', 'Courriel ', 'Ville ', 'Statut '].map(function (k) { return plein(o[k + z]) ? h('div', { text: o[k + z] }) : null; }), [plein(o['ID client ' + z]) ? self.lien('hk-action', { p: 'fiche', id: String(o['ID client ' + z]) }, {}, 'Voir la fiche') : null]));
    }))]);
    var id = o['ID client'], pris = x.titre.concat(x.puces, x.faits, [x.date, x.montant, x.sous, 'Client', 'ID client'].filter(Boolean)), reste = e.filter(function (k) { return pris.indexOf(k) < 0 && !/^ID /.test(k); });
    var titre = x.titre.map(function (k) { return o[k]; }).filter(plein).join(' ') || x.sinon || x.nom, sous = [dansFiche ? '' : o[x.sous || 'Client'], plein(o[x.date]) ? (x.dateNom ? x.dateNom + ' ' : '') + montre('', o[x.date]) : ''].filter(Boolean).join(' · ');
    var q = id && !dansFiche ? { p: 'fiche', id: String(id) } : null, f2 = faits(o, reste);
    return h('div.hk-carte', [
      h('div.haut', [h('div', { style: { minWidth: 0 } }, [h('div.nom', { text: titre }), sous ? h('div.sous', { text: sous }) : null]), x.montant && plein(o[x.montant]) ? h('div.prix', { text: montre(x.montant, o[x.montant]) }) : null]),
      x.puces.some(function (k) { return plein(o[k]); }) ? h('div.hk-puces', x.puces.filter(function (k) { return plein(o[k]); }).map(function (k) { return puce(k === 'Contrat' ? 'Contrat ' + String(o[k]).toLowerCase() : o[k], couleur(k, o[k])); })) : null,
      faits(o, x.faits), f2 ? h('details', [h('summary', 'Tous les détails'), f2]) : null, q ? h('div.hk-actions', [this.lien('hk-action', q, {}, 'Voir la fiche du client')]) : null]);
  };
  ImportHawks.prototype.ecran_liste = function () {
    var self = this, t = TABLES.indexOf(this.params.t) >= 0 && CARTES[this.params.t] ? this.params.t : '', x = t ? null : STATUTS.filter(function (y) { return y.id === (self.params.g || ''); })[0] || STATUTS[0], ici = this.tour, cle = this.cle;
    this.retour({ p: t ? (DOSSIERS.indexOf(t) >= 0 ? 'dossiers' : 'verifier') : 'clients' }, t ? (DOSSIERS.indexOf(t) >= 0 ? 'Dossiers' : 'À vérifier') : 'Toutes les tuiles');
    this.elCorps.appendChild(this.recherche(t ? 'Client, NIV, # stock…' : 'Nom, téléphone, ville…', function () { self.pages[cle] = 1; self.rendre(); }));
    var compte = h('span', { 'aria-live': 'polite' }), l = h('div.hk-liste'), plus = h('div.hk-plus');
    this.elCorps.appendChild(h('div.hk-tete', [h('h2', { text: t ? CARTES[t].nom : x.nom }), compte])); this.elCorps.appendChild(l); this.elCorps.appendChild(plus);
    var lire = function (page, jusqua) {
      vide(plus).appendChild(AMX.chargeur('Lecture (15 à 20 secondes la première fois)', { compact: true }));
      garde(t ? { op: 'lire', table: t, q: self.q, page: page, statut: '', actifs: false } : demande(x, self.q, page)).then(function (d) {
        if (ici !== self.tour) return; vide(plus);
        compte.textContent = AMX.fmtNombre(d.total) + (d.total > 1 ? ' résultats' : ' résultat') + (self.q ? ' pour « ' + self.q + ' »' : '');
        if (!d.total) { l.replaceWith(h('div.hk-vide', { text: d.entetes.length ? 'Aucun résultat. Essayez un autre mot, ou videz la recherche.' : 'Cette partie n\'est pas encore importée.' })); return; }
        d.lignes.forEach(function (r) { l.appendChild(t ? self.carte(t, d.entetes, r) : self.carteClient(d.entetes, r)); });
        self.pages[cle] = page + 1;
        if (page + 1 < jusqua) return lire(page + 1, jusqua);
        var y = self.hauteurs[cle]; if (jusqua > 1 && y) window.scrollTo(0, y);
        var vus = Math.min(d.total, (page + 1) * d.parPage);
        if (vus < d.total) plus.appendChild(h('button.btn', { type: 'button', text: 'Voir les ' + Math.min(d.parPage, d.total - vus) + ' suivants (' + AMX.fmtNombre(vus) + ' sur ' + AMX.fmtNombre(d.total) + ')', onclick: function () { lire(page + 1, 0); } }));
      }, function (e) { if (ici !== self.tour) return; vide(plus).appendChild(h('div.hk-vide', [h('p', { text: AMX.erreurTexte(e) }), h('button.btn', { type: 'button', text: 'Réessayer', onclick: function () { lire(page, jusqua); } })])); });
    };
    lire(0, this.pages[cle] || 1);
  };

  /* ------------------------------ Fiche client : tout au même endroit ------------------------------ */
  var PARTIES = [['Résumé', []], ['Véhicules', ['Contrats', 'Ventes au Livre', 'Véhicules échange']], ['Service', ['Service']], ['Soumissions', ['Soumissions']], ['Finances', ['Contrats GM', 'Produits F&I', 'Crédit et emplois']], ['Suivi', ['Agenda', 'Bons de préparation', 'Doublons à vérifier']]];
  ImportHawks.prototype.ecran_fiche = function () {
    var self = this, ici = this.tour, zone = h('div', [h('div.hk-plus', [AMX.chargeur('Ouverture de la fiche', { compact: true })])]);
    this.elCorps.appendChild(h('button.hk-retour', { type: 'button', text: '‹ Retour à la liste', onclick: function () { if (Object.keys(self.hauteurs).length && history.length > 1) history.back(); else self.partir({ p: 'clients' }); } }));
    this.elCorps.appendChild(zone);
    garde({ op: 'fiche', table: 'Fiches', id: String(this.params.id || '') }).then(function (d) {
      if (ici !== self.tour) return;
      var c = {}, s = d.fiche.sections, corps = h('div'), nav = h('nav.hk-sections', { 'aria-label': 'Parties de la fiche', 'data-sans-cycle': '' }); d.fiche.client.forEach(function (x) { c[x[0]] = x[1]; }); vide(zone);
      zone.appendChild(h('div.hk-carte.hk-fiche', [h('h2', { text: nomDe(c) }), h('div.sous', { text: [c.Entreprise && c.Entreprise !== nomDe(c) ? c.Entreprise : '', c.Ville, c['Conseiller (dernier)'] ? 'Conseiller : ' + c['Conseiller (dernier)'] : ''].filter(Boolean).join(' · ') }), pucesClient(c), actions(c)]));
      var montrer = function (i) {
        vide(nav); vide(corps);
        PARTIES.forEach(function (p, j) {
          var n = p[1].reduce(function (a, t) { return a + (s[t] ? s[t].l.length : 0); }, 0);
          nav.appendChild(h('button.hk-section' + (i === j ? '.actif' : ''), { type: 'button', 'aria-pressed': i === j ? 'true' : 'false', onclick: function () { montrer(j); } }, [j ? h('b', { text: p[0] === 'Service' && !self.etat.Service && !n ? '—' : AMX.fmtNombre(n) }) : icone('admin'), h('span', { text: p[0] })]));
        });
        if (!i) {
          var dernier = s.Contrats && s.Contrats.l.length ? s.Contrats.l.map(function (r) { return [String(r[s.Contrats.e.indexOf('Livraison')] || ''), r]; }).sort(function (a, b) { return a[0] < b[0] ? 1 : -1; })[0][1] : null;
          corps.appendChild(h('div.hk-carte', [faits(c, d.fiche.client.map(function (x) { return x[0]; }).filter(function (k) { return !/^(ID |Prénom$|Nom$|Statut client|Actif \(90|Financière GM|Fin du contrat GM|Ne pas téléphoner|Langue \(code|Fiches réunies|Supprimé)/.test(k); }))]));
          if (dernier) { corps.appendChild(h('h3', { style: { marginTop: '22px' }, text: 'Dernier contrat' })); corps.appendChild(self.carte('Contrats', s.Contrats.e, dernier, true)); }
          return;
        }
        var rien = true;
        PARTIES[i][1].forEach(function (t) {
          var x = s[t]; if (!x || !x.l.length) return; rien = false;
          var k = x.e.indexOf(CARTES[t].date || '-'), li = x.l.slice(), l = h('div.hk-liste'), plus = h('div.hk-plus'); if (k >= 0) li.sort(function (a, b) { return String(a[k]) < String(b[k]) ? 1 : -1; });
          var suite = function (de) { li.slice(de, de + 12).forEach(function (r) { l.appendChild(self.carte(t, x.e, r, true)); }); vide(plus); if (li.length > de + 12) plus.appendChild(h('button.btn', { type: 'button', text: 'Voir la suite (' + (li.length - de - 12) + ')', onclick: function () { suite(de + 12); } })); };
          corps.appendChild(h('h3', { text: CARTES[t].nom + ' (' + li.length + ')' })); corps.appendChild(l); corps.appendChild(plus); suite(0);
        });
        if (rien) corps.appendChild(h('div.hk-vide', { text: PARTIES[i][0] === 'Service' && !self.etat.Service ? 'L\'historique du service viendra de l\'export de CDK.' : 'Rien au dossier dans cette partie.' }));
      };
      zone.appendChild(nav); zone.appendChild(corps); montrer(0);
    }, function (e) { if (ici === self.tour) vide(zone).appendChild(h('div.hk-vide', { text: AMX.erreurTexte(e) })); });
  };

  /* ------------------------------ Comparer avec CDK ------------------------------ */
  ImportHawks.prototype.volet_cdk = function () {
    var f = h('input', { type: 'file', accept: '.xlsx,.xls,.csv', 'aria-label': 'Export CDK' }), sel = h('select.saisie', { 'aria-label': 'Données EasyDeal' }, [h('option', { value: 'Contrats', text: 'Contrats EasyDeal' }), h('option', { value: 'Véhicules', text: 'Véhicules EasyDeal' })]);
    var choix = h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', margin: '12px 0' } }), zone = h('div'), btn = h('button.btn.primaire', { type: 'button', text: 'Comparer', disabled: true }), cdk = null, sels = {};
    f.addEventListener('change', function () {
      cdk = null; btn.disabled = true; vide(choix); vide(zone); if (!f.files[0]) return;
      lireFichier(f.files[0]).then(function (wb) {
        var v = feuille(wb, wb.SheetNames[0]), l = 0;   /* un rapport CDK peut avoir un titre au-dessus des en-têtes */
        for (var i = 0; i < Math.min(20, v.length); i++) { var g = deviner(v[i]); if (g.niv >= 0 || g.stock >= 0) { l = i; break; } }
        if (v.length < l + 2) throw new Error('Aucune ligne dans ce fichier.');
        cdk = { entetes: v[l].map(String), lignes: v.slice(l + 1) }; var d = deviner(cdk.entetes);
        [['niv', 'NIV'], ['stock', '# de stock'], ['prix', 'Prix de vente']].forEach(function (c) {
          sels[c[0]] = h('select.saisie', {}, [h('option', { value: '-1', text: '— Aucune —' })].concat(cdk.entetes.map(function (e, i) { return h('option', { value: String(i), text: e || 'Colonne ' + (i + 1) }); })));
          sels[c[0]].value = String(d[c[0]]); choix.appendChild(h('label', [h('span', { text: 'Colonne ' + c[1] + ' ' }), sels[c[0]]]));
        });
        btn.disabled = false;
      }).catch(erreur);
    });
    btn.addEventListener('click', function () {
      if (!cdk) return; cdk.col = { niv: +sels.niv.value, stock: +sels.stock.value, prix: +sels.prix.value };
      if (cdk.col.niv < 0 && cdk.col.stock < 0) { AMX.toast('Choisissez la colonne du NIV ou du # de stock.', 'erreur'); return; }
      btn.disabled = true; vide(zone).appendChild(h('p', 'Comparaison…'));
      appel({ op: 'cles', table: sel.value }, { rejouer: true }).then(function (a) {
        var r = comparer(a, cdk), e2 = a.entetes, jeux = [
          ['Dans les deux', ['Rapproché par'].concat(e2), r.communs.map(function (x) { return [x.par].concat(x.a); })],
          ['Prix différent', ['Prix EasyDeal', 'Prix CDK', 'Écart'].concat(e2), r.ecarts.map(function (x) { return [x.prixA, x.prixB, Math.round((x.prixB - x.prixA) * 100) / 100].concat(x.a); })],
          ['Seulement EasyDeal', e2, r.easydeal], ['Seulement CDK', cdk.entetes, r.cdk]];
        vide(zone); var liste = h('div');
        var voir = function (j) { vide(liste).appendChild(h('p', { text: j[0] + ' : ' + AMX.fmtNombre(j[2].length) + (j[2].length > 200 ? ' (200 premières ; tout est dans l\'Excel)' : '') })); liste.appendChild(tableau(j[1], j[2].slice(0, 200))); };
        zone.appendChild(h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '10px 0' } }, jeux.map(function (j) { return h('button.btn', { type: 'button', text: j[0] + ' (' + AMX.fmtNombre(j[2].length) + ')', onclick: function () { voir(j); } }); }).concat([
          h('button.btn.primaire', { type: 'button', text: 'Télécharger en Excel', onclick: function () { var w = XLSX.utils.book_new(); jeux.forEach(function (j) { XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet([j[1]].concat(j[2])), j[0]); }); XLSX.writeFile(w, 'comparaison-easydeal-cdk.xlsx'); } })])));
        zone.appendChild(liste); voir(jeux[2]);
      }).catch(function (e) { vide(zone); erreur(e); }).then(function () { btn.disabled = false; });
    });
    this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', [h('p', 'Déposez un export de CDK (Excel ou CSV) avec le NIV ou le numéro de stock. Le fichier reste dans votre navigateur. Pour une comparaison juste, prenez la même période : depuis mars 2024.'),
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' } }, [sel, f, btn]), choix, zone])]));
  };

  AMX.vues = AMX.vues || {};
  AMX.vues.ImportHawks = ImportHawks;
  AMX.importHawks = { voit: peutVoir };
})(typeof window !== 'undefined' ? window : this);
