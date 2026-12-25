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
  /* ------------------------------ Régions (pure, testée) ------------------------------
     D'après le code postal ; sans adresse (plus de la moitié d'EasyDeal), d'après l'indicatif du téléphone, et on le dit. */
  var REGIONS = ['Hawkesbury et Prescott', 'Rockland, Casselman et Russell', 'Glengarry et Cornwall', 'Ottawa', 'Argenteuil (Lachute, Grenville)', 'Petite-Nation (Papineauville)', 'Gatineau et Outaouais', 'Vaudreuil-Soulanges', 'Laurentides', 'Montréal et Laval', 'Montérégie et Rive-Sud', 'Lanaudière', 'Ailleurs au Québec', 'Ailleurs en Ontario', 'Autres provinces'];
  var INDICATIFS = [[/^(613|343|753)/, 'Sans adresse · tél. 613 / 343 (Est ontarien)'], [/^(819|873|468)/, 'Sans adresse · tél. 819 / 873 (Outaouais, Mauricie, Estrie)'], [/^(450|579|354)/, 'Sans adresse · tél. 450 / 579 (couronne de Montréal)'], [/^(514|438|263)/, 'Sans adresse · tél. 514 / 438 (Montréal)']], SANS = 'Sans adresse · autre indicatif';
  function regionDe(cp, ville, tel) {
    var c = norm(cp).slice(0, 3), v = norm(ville);
    if (!/^[A-Z]\d[A-Z]$/.test(c)) { var t = String(tel || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); for (var i = 0; i < INDICATIFS.length; i++) if (INDICATIFS[i][0].test(t)) return INDICATIFS[i][1]; return SANS; }
    if (/^K(6A|0B)/.test(c)) return REGIONS[0];
    if (c === 'K0A') return /FITZROY|OSGOODE|CARLSBAD|ASHTON|^CARP$|PAKENHAM|WOODLAWN|WOODLAND|WHITELAKE|METCALF|RICHMOND|GREELY|KINBURN|DUNROBIN|MUNSTER|NORTHGOWER|KARS|CUMBERLAND|NAVAN|EDWARDS|VERNON|ALMONTE|KENMORE/.test(v) ? REGIONS[3] : REGIONS[1];
    if (/^K4[KR]/.test(c)) return REGIONS[1];
    if (/^K(0C|6[HJK])/.test(c)) return REGIONS[2];
    if (/^K[124]/.test(c)) return REGIONS[3];
    if (/^J8[GH]/.test(c)) return REGIONS[4];
    if (c === 'J0V') return /AVEL|PAPINEAU|MONTEBEL|FASSET|RIPON|NOTREDAME|PLAISANCE|CHENE|LACSIMON|DUHAMEL|NAMUR|NEMUR|MONTPEL|BOILEAU|BONSECOURS|EMILE|SIXTE/.test(v) && !/POINTEAUXCHENE/.test(v) ? REGIONS[5] : /PLACIDE|JEROME/.test(v) ? REGIONS[8] : REGIONS[4];
    if (/^J(8[L-Z]|9[ABHJ]|0X)/.test(c)) return REGIONS[6];
    if (/^J(7[TVWX]|0P)/.test(c)) return REGIONS[7];
    if (/^J(8[A-F]|5[LJ]|6Z|7[A-HJNPRYZ]|0[RTN])/.test(c)) return REGIONS[8];
    if (/^H/.test(c)) return REGIONS[9];
    if (/^J(5[MNTWXYZ]|6[AEVWXY]|7[KLM]|0K)/.test(c)) return REGIONS[11];
    if (/^J(3|4|5[ABCR]|6[JKNRST]|2[WXYSTKNL]|0[LSHJ])/.test(c)) return REGIONS[10];
    if (/^[GJ]/.test(c)) return REGIONS[12];
    if (/^[KLMNP]/.test(c)) return REGIONS[13];
    return REGIONS[14];
  }
  /* « ST-ANDRE-D'ARGENTEUIL », « Saint André d Argenteuil » : une seule ville dans la liste. */
  function cleVille(v) { return norm(String(v || '').replace(/\bSTE\b\.?/gi, 'SAINTE').replace(/\bST\b\.?/gi, 'SAINT')).replace(/^LORIGNAL.*|^LORIGNIAL$|^ORIGNAL$/, 'LORIGNAL').replace(/^(VANKLEEK|VANLEEK|VANKLEE).*$/, 'VANKLEEKHILL').replace(/^P[AL]*ANTAGENET$/, 'PLANTAGENET').replace(/^.*GR.*SURLAROUGE$|^GRENVILLESURROUGE$/, 'GRENVILLESURLAROUGE').replace(/^BROW.*CHAT.*$/, 'BROWNSBURGCHATHAM').replace(/^S.*ANDRE.*ARGENT.*$/, 'SAINTANDREDARGENTEUIL').replace(/^S.*ANDREAVEL.*$/, 'SAINTANDREAVELLIN').replace(/^CASSLEMAN$/, 'CASSELMAN'); }
  function joli(x) { return String(x || '').trim().toLowerCase().replace(/(^|[\s'’\-.(])([a-zà-ÿ])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  /* ------------------------------ Modèles, versements et dettes (pures, testées) ------------------------------
     « K1500 SIERRA CREW CAB DENALI STD/BOX (5SA) », « Sierra 1500 » et « 1500 DENALI » : un seul choix dans la liste. */
  var FAMILLES = [[/SIERRA.*\bEV\b/, 'GMC Sierra EV'], [/SILV(ERADO)?\b.*\bEV\b/, 'Chevrolet Silverado EV'], [/HUMMER/, 'GMC Hummer EV'], [/EQUINOX.*\bEV\b/, 'Chevrolet Equinox EV'], [/EQUINOX/, 'Chevrolet Equinox'], [/TRAIL ?BLAZER/, 'Chevrolet Trailblazer'], [/BLAZER.*\bEV\b/, 'Chevrolet Blazer EV'], [/BLAZER/, 'Chevrolet Blazer'], [/\bBOLT/, 'Chevrolet Bolt'],
    [/ENCORE ?GX/, 'Buick Encore GX'], [/ENCORE/, 'Buick Encore'], [/ENVISION/, 'Buick Envision'], [/ENVISTA/, 'Buick Envista'], [/ENCLAVE/, 'Buick Enclave'], [/ESCALADE.*\bIQL?\b|^IQL?\b/, 'Cadillac Escalade IQ'], [/ESCALADE/, 'Cadillac Escalade'], [/\b(LYRIQ|OPTIQ|VISTIQ|XT4|XT5|XT6|CT4|CT5)/, 'Cadillac *'], [/\b(TRAX|TRAVERSE|TAHOE|SUBURBAN|COLORADO|MALIBU|CRUZE|SPARK|CAMARO|CORVETTE|EXPRESS|IMPALA|SONIC)\b/, 'Chevrolet *'], [/\b(TERRAIN|ACADIA|YUKON|CANYON|SAVANA)\b/, 'GMC *']];
  function familleDe(marque, modele) {
    var m = String(modele || '').toUpperCase().replace(/[^A-Z0-9/().\- ]/g, ' ').trim(), b = String(marque || '').toUpperCase(); if (!m) return '';
    if (b.indexOf(' ') > 0 && /^[A-Z0-9]{4,7}$/.test(m)) { m = b; b = b.split(' ')[0]; }   /* « CHEVROLET TRAX FWD » + « 1TU58 » : le modèle est dans la marque */
    for (var i = 0; i < FAMILLES.length; i++) { var x = FAMILLES[i][0].exec(m); if (x) return FAMILLES[i][1].replace('*', /^(XT|CT)/.test(x[1] || '') ? x[1] : joli(x[1] || '')); }
    var hd = /2500|3500|\bHD\b|HEAVY/.test(m), silv = /SILV/.test(m), sierra = /SIERRA|DENALI|AT4|ELEVATION/.test(m);
    if (silv || sierra || (/\b[CK]?(1500|2500|3500)\b/.test(m) && /CHEV|GMC|^$/.test(b))) return (sierra && !silv || (!silv && /GMC/.test(b)) ? 'GMC Sierra ' : 'Chevrolet Silverado ') + (hd ? 'HD' : '1500');
    var t = m.split(/\s+/); return (joli(b) + ' ' + (/^(GRAND|SANTA|MODEL|LAND|RANGE|TOWN|PARK|CROWN|MUSTANG|COROLLA|PT)$/.test(t[0]) && t[1] && !/^(LE|SE|GT)$/.test(t[1]) ? t[0] + ' ' + t[1] : t[0]).replace(/[A-Z]{4,}/g, joli)).trim();
  }
  var FREQ = { 'MENSUEL': [12, '/ mois'], '2 SEMAINES': [26, '/ 2 sem.'], 'HEBDOMADAIRE': [52, '/ sem.'], '2 x MOIS': [24, '2 x / mois'] };
  /* c = { type, versement, freq, terme, taux, residuel, debut }. Le solde = la valeur, au taux du contrat, des versements qui restent
     (plus le résiduel d'une location). Estimé : on suppose tous les versements faits, sans paiement anticipé. */
  function calculer(c, quand) {
    var v = nombre(c.versement), f = FREQ[String(c.freq || '')], n = nombre(c.terme), d = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(c.debut || '')), out = { comptant: c.type === 'Comptant', versement: null, dette: null };
    if (out.comptant || !/^(Financement|Location)$/.test(c.type) || !v || !f) return out;
    out.versement = v; out.par = f[1]; out.mois = v * f[0] / 12;
    if (!n || !d) return out;
    var total = Math.round(n * f[0] / 12), faits2 = Math.max(0, Math.floor((quand - new Date(+d[1], d[2] - 1, +d[3])) / 86400000 / 365.25 * f[0])), reste = Math.max(0, total - faits2), i = (nombre(c.taux) || 0) / 100 / f[0];
    out.reste = reste; out.restants = Math.ceil(reste * 12 / f[0]); out.dette = reste ? v * (i ? (1 - Math.pow(1 + i, -reste)) / i : reste) + (c.type === 'Location' ? (nombre(c.residuel) || 0) * Math.pow(1 + i, -reste) : 0) : 0;
    return out;
  }
  /* Dates (22 déc.) : un même contrat doit être acheté dans la première plage ET finir dans la seconde. */
  function dansPlage(x, du, au) { x = String(x || '').slice(0, 10); return (!du && !au) || (/^\d{4}-\d\d-\d\d$/.test(x) && (!du || x >= du) && (!au || x <= au)); }
  function aDates(f) { return !!(f.achDu || f.achAu || f.finDu || f.finAu); }
  function bonneDate(o, f) { return dansPlage(o.debut, f.achDu, f.achAu) && dansPlage(o.type === 'Comptant' ? '' : o.fin, f.finDu, f.finAu); }
  function dansDates(c, f) { return !aDates(f) || c.tous.concat(c.autres).some(function (o) { return bonneDate(o, f); }); }
  /* ------------------------------ Synchroniser avec Relance › Équité (pure, testée) ------------------------------
     Le dernier contrat de chaque NIV, encore en cours. Jamais un véhicule que la Financière GM suit déjà (son solde est exact), ni un
     véhicule revenu chez nous après le contrat. Un compte « easydeal » qui n'est plus en cours devient inactif. */
  function comptesEquite(o) {
    var jour = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }, auj = jour(o.quand), dernier = {}, garde = {}, out = { lignes: [], fermer: [], financement: 0, location: 0, chezGm: 0, revenus: 0, sansNiv: 0, incomplets: 0 };
    var gm = {}; (o.equite || []).forEach(function (c) { if (c.actif !== false && c.actif !== 'non' && String(c.source) !== 'easydeal') gm[String(c.vin).toUpperCase()] = 1; });
    (o.contrats || []).forEach(function (x) {
      var niv = String(x[13] || '').toUpperCase().trim(), cours = /^(Financement|Location)$/.test(x[6]) && String(x[5]) > auj;
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(niv)) { if (cours) out.sansNiv++; return; }
      if (!dernier[niv] || String(x[4]) >= String(dernier[niv][4])) dernier[niv] = x;
    });
    Object.keys(dernier).forEach(function (niv) {
      var x = dernier[niv], c = o.clients[x[0]]; if (!/^(Financement|Location)$/.test(x[6]) || !(String(x[5]).slice(0, 10) > auj)) return;
      if (gm[niv]) { out.chezGm++; return; }
      if (o.retours[niv] && o.retours[niv] > String(x[4]).slice(0, 10)) { out.revenus++; return; }
      var k = calculer({ type: x[6], versement: x[7], freq: x[8], terme: x[9], taux: x[10], residuel: x[11], debut: x[4] }, o.quand);
      if (!c || !k.reste || !(k.mois > 0) || (x[6] === 'Location' && !(nombre(x[11]) > 0))) { out.incomplets++; return; }
      var fam = familleDe(x[2], x[3]), mots = fam.split(' '), cp = String(c['Code postal'] || '').toUpperCase().replace(/\s/g, ''), compte = 'ED-' + niv;
      garde[compte] = 1; out[x[6] === 'Location' ? 'location' : 'financement']++;
      out.lignes.push({ compte: compte, statut: 'Active', nom: c.Nom || c.Entreprise, prenom: c['Prénom'], telephone: c['Téléphone'] || c['Cellulaire / autre'], telephoneTravail: c.Bureau, courriel: c.Courriel, ville: c.Ville, codePostal: cp, province: /^[KLMNP]/.test(cp) ? 'ON' : /^[GHJ]/.test(cp) ? 'QC' : '',
        vin: niv, annee: x[1], marque: mots[0], modele: mots.slice(1).join(' ') || x[3], version: x[3], vehicule: [x[1], fam].join(' ').trim(), typeContrat: x[6], terme: nombre(x[9]), dateContrat: String(x[4]).slice(0, 10), echeance: String(x[5]).slice(0, 10), taux: nombre(x[10]), paiement: Math.round(k.mois * 100) / 100,
        residuel: x[6] === 'Location' ? nombre(x[11]) : null, conseiller: joli(c['Conseiller (dernier)']), listes: x[12] ? 'Prêteur : ' + x[12] : '', ndnc: /^oui/i.test(c['Ne pas téléphoner (GM)'] || '') ? 'oui' : '' });
    });
    (o.equite || []).forEach(function (c) { if (String(c.source) === 'easydeal' && c.actif !== false && c.actif !== 'non' && !garde[c.compte]) out.fermer.push({ compte: c.compte, statut: 'Inactif', partiel: true }); });
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { comptesEquite: comptesEquite, dansDates: dansDates, familleDe: familleDe, calculer: calculer, regionDe: regionDe, cleVille: cleVille, joli: joli, REGIONS: REGIONS, regrouper: regrouper, comparer: comparer, deviner: deviner, nombre: nombre, norm: norm }; return; }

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
    'Contrats': { nom: 'Contrats', s: 'achats et locations', ic: 'vente', titre: VEH, date: 'Livraison', montant: 'Prix de vente', puces: ['État', 'Type', 'Statut'], faits: ['Terme (mois)', 'Taux (%)', 'Banque', 'Versement', 'Fréquence', 'Comptant', 'Échange alloué', 'Solde dû échange', 'Résiduel ($)', '# Stock', 'NIV'] },
    'Soumissions': { nom: 'Soumissions', s: 'tous les prix présentés', ic: 'offres', titre: VEH, date: 'Date', montant: 'Prix de vente', puces: ['État', 'Type', 'Raison de la perte'], faits: ['Versement', 'Fréquence', 'Terme (mois)', 'Taux (%)', 'Comptant', 'Échange alloué', 'Solde dû échange', '# Stock', 'NIV'] },
    'Ventes au Livre': { nom: 'Livre des ventes', s: 'les ventes de ScanAutomax', ic: 'resultat', titre: VEH, date: 'Date', puces: ['Type', 'Statut'], faits: ['Paiement', '# Stock', 'NIV', 'Client au Livre'] },
    'Contrats GM': { nom: 'Financière GM', s: 'contrats de GM Dealer Direct', ic: 'relance', titre: ['Année', 'Modèle'], date: 'Fin', dateNom: 'Finit le', puces: ['Type'], faits: ['Début', 'Terme (mois)', 'Nom chez GM', 'NIV', 'Note'] },
    'Véhicules échange': { nom: 'Échanges', s: 'véhicules repris ou évalués', ic: 'voiture', titre: VEH, date: 'Date', montant: 'Valeur allouée', puces: [], faits: ['Solde dû', 'Km', 'Valeur réelle', 'Surévaluation', 'NIV'] },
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
  /* Tous les clients, une seule lecture par visite (op « index ») : tuiles, filtres, recherche et tri sont ensuite immédiats. */
  function indexClients() {
    return garde({ op: 'index' }).then(function (d) {
      if (d.pret) return d;
      var e = d.entetes, ix = function (n) { return e.indexOf(n); }, iV = ix('Ville'), iP = ix('Code postal'), iT = [ix('Téléphone'), ix('Cellulaire / autre'), ix('Bureau')], iC = ix('Conseiller (dernier)'), noms = {};
      d.clients = d.lignes.map(function (r) {
        var kv = cleVille(r[iV]), v = kv ? joli(String(r[iV]).replace(/[-_]/g, ' ').replace(/\s+/g, ' ')) : ''; if (kv) { noms[kv] = noms[kv] || {}; noms[kv][v] = (noms[kv][v] || 0) + 1; }
        return { r: r, id: r[0], cons: joli(r[iC]) || 'Sans conseiller', region: regionDe(r[iP], r[iV], r[iT[0]] || r[iT[1]] || r[iT[2]]), kv: kv, ville: '', statut: r[ix('Statut client')], recent: r[ix('Actif (90 jours)')] === 'Oui', nom: norm(r[2] || r[3] || r[1]) + ' ' + norm(r[1]),
          date: [r[ix('Dernier achat')], r[ix('Dernière soumission')]].sort().pop(), texte: r.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), tel: r.join('|').replace(/[^\d|]/g, '') };
      });
      var plusVu = {}; Object.keys(noms).forEach(function (k) { plusVu[k] = Object.keys(noms[k]).sort(function (a, b) { return noms[k][b] - noms[k][a]; })[0]; });
      var parId = {}, auj = new Date(); d.clients.forEach(function (c) { c.ville = c.kv === 'LORIGNAL' ? 'L\'Orignal' : c.kv ? plusVu[c.kv] : ''; c.a = {}; c.vu = {}; c.autos = 0; c.tous = []; c.autres = []; parId[c.id] = c; });
      var a = function (id, annee, marque, modele, niv) { var c = parId[id], f = familleDe(marque, modele); if (!c) return null; if (f) c.a[f] = 1; c.texte += ' ' + [annee, marque, modele, f, niv].join(' ').toLowerCase(); return c; };
      (d.contrats || []).slice().sort(function (x, y) { return x[4] < y[4] ? -1 : 1; }).forEach(function (x) {   /* le plus récent en dernier : c'est lui que la carte montre */
        var c = a(x[0], x[1], x[2], x[3], x[13]); if (!c) return; c.autos++;
        c.auto = { annee: x[1], famille: familleDe(x[2], x[3]), debut: x[4], fin: x[5], type: x[6], banque: x[12], k: calculer({ type: x[6], versement: x[7], freq: x[8], terme: x[9], taux: x[10], residuel: x[11], debut: x[4] }, auj) }; c.tous.push(c.auto);
      });
      var nivs = {}; (d.contrats || []).forEach(function (x) { if (x[13]) nivs[x[13]] = 1; });   /* le même véhicule au Livre ou chez GM : le contrat suffit */
      (d.livre || []).forEach(function (x) { if (nivs[x[5]]) return; var c = a(x[0], x[1], x[2], x[3], x[5]); if (c) c.autres.push({ annee: x[1], famille: familleDe(x[2], x[3]), type: 'Livre des ventes', k: { versement: null, dette: null, comptant: true } }); }); (d.gm || []).forEach(function (x) { if (nivs[x[6]]) return; var c = a(x[0], x[1], '', x[2], x[6]); if (c) c.autres.push({ annee: x[1], famille: familleDe('', x[2]), fin: x[4], type: x[5], banque: 'Financière GM', k: { versement: null, dette: null } }); });
      (d.soumissions || []).forEach(function (x) { var c = parId[x[0]], f = familleDe(x[1], x[2]); if (c && f) c.vu[f] = 1; });
      d.pret = true; return d;
    });
  }
  function trier(l, f, sauf) {   /* sauf = le filtre à ignorer : une liste déroulante montre ce que chaque choix donnerait */
    return l.filter(function (c) { return (sauf === 'cons' || !f.cons || c.cons === f.cons) && (sauf === 'region' || !f.region || c.region === f.region) && (sauf === 'region' || sauf === 'ville' || !f.ville || c.kv === f.ville) && (sauf === 'a' || !f.a || c.a[f.a]) && (sauf === 'vu' || !f.vu || c.vu[f.vu]) && dansDates(c, f); });
  }
  function chercher(l, q) {
    var mots = String(q || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean), num = String(q || '').replace(/[\s().\-+]/g, '');
    if (!mots.length) return l;
    if (/^\d{4,}$/.test(num)) return l.filter(function (c) { return c.tel.indexOf(num) >= 0; });
    return l.filter(function (c) { return mots.every(function (m) { return c.texte.indexOf(m) >= 0; }); });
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
      '.hk-boite > summary { display: none; }',
      '.hk-dates { flex: 1 1 330px; display: flex; gap: 8px; align-items: flex-end; min-width: 0; } .hk-dates input { width: 100%; box-sizing: border-box; } @media (max-width: 640px) { .hk-filtres .hk-dates { grid-column: 1 / -1; } }',
      '.hk-filtres { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin: 0 0 18px; } .hk-filtres label { flex: 1 1 210px; min-width: 0; } .hk-filtres label span { display: block; margin: 0 0 5px 4px; font-size: 14px; font-weight: 700; color: var(--encre-2); } .hk-filtres select, .hk-filtres input { width: 100%; min-height: 52px; padding: 0 14px; font: inherit; font-size: 16px; font-weight: 600; color: var(--encre); background: var(--carte); border: 1px solid var(--ligne-forte); border-radius: 14px; text-overflow: ellipsis; } .hk-filtres select.actif, .hk-filtres input.actif { border: 2px solid var(--vert); background: var(--vert-clair); } .hk-filtres button { min-height: 52px; padding: 0 20px; border-radius: 14px; font-size: 15px; } .hk-lecture { margin: 0 0 18px; font-size: 14px; color: var(--encre-3); }',
      '.hk-tuiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }',
      '.hk-tuile { display: flex; flex-direction: column; gap: 4px; min-height: 148px; padding: 18px 20px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 20px; }',
      '.hk-tuile .t { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; color: var(--encre-2); } .hk-tuile .t .hk-ic { color: var(--vert-fonce); }',
      '.hk-tuile .v { font-size: 40px; font-weight: 800; line-height: 1.15; letter-spacing: -.02em; font-variant-numeric: tabular-nums; } .hk-tuile .s { margin-top: auto; font-size: 14px; color: var(--encre-3); }',
      '.hk-tuile.vert .v { color: var(--vert-fonce); } .hk-tuile.bleu .v { color: var(--bleu); } .hk-tuile.rouge .v { color: var(--rouge); }',
      '.hk-tuile.ambre { background: #FEF6E7; border-color: #F6DEA8; } .hk-tuile.ambre .v { color: var(--ambre); }',
      'button.hk-tuile { font: inherit; text-align: left; cursor: pointer; color: inherit; } .hk-tuile.prive { background: var(--violet-bg); border-color: var(--violet-bord); } .hk-tuile.prive .v { color: var(--violet); font-size: 28px; } .hk-tuile.prive .s + .s { margin-top: 0; } .hk h3 { scroll-margin-top: 90px; }',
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
      '.hk-auto { padding: 10px 14px; border-radius: 12px; background: var(--carte-2); } .hk-auto b { display: block; font-size: 16px; } .hk-auto span { font-size: 14px; color: var(--encre-3); } .hk-faits strong { font-size: 16px; font-variant-numeric: tabular-nums; } .hk-note { margin: 10px 4px 0; font-size: 14px; color: var(--encre-3); }',
      '.hk-gros { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; } .hk-gros > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 12px 14px; border-radius: 14px; background: var(--vert-clair); } .hk-gros span { font-size: 13px; color: var(--encre-2); } .hk-gros b { font-size: 20px; font-weight: 800; line-height: 1.2; font-variant-numeric: tabular-nums; } .hk-gros .vide { background: var(--carte-2); } .hk-gros .vide b { font-size: 16px; font-weight: 600; color: var(--encre-3); } .hk-gros i { font-style: normal; font-size: 13px; color: var(--encre-3); }',
      '.hk-plus { display: flex; justify-content: center; margin: 20px 0; } .hk-plus button { min-height: 54px; padding: 0 30px; font-size: 16px; border-radius: 16px; }',
      '.hk-fiche { padding: 24px 26px; border-radius: 20px; margin-bottom: 16px; } .hk-fiche h2 { margin: 0; font-size: 28px; line-height: 1.2; overflow-wrap: anywhere; } .hk-fiche .hk-actions { margin: 0; } .hk-fiche .hk-action { min-height: 50px; }',
      '.hk-sections { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; margin: 0 0 18px; } .hk-section { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 76px; padding: 8px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 16px; font: inherit; cursor: pointer; color: var(--encre-2); } .hk-section b { font-size: 22px; font-weight: 800; line-height: 1.1; color: var(--encre); } .hk-section span { font-size: 14px; font-weight: 700; } .hk-section.actif { background: var(--vert); border-color: var(--vert); color: #fff; } .hk-section.actif b { color: #fff; }',
      '.hk h3 { margin: 22px 0 10px; font-size: 19px; } .hk h3:first-child { margin-top: 0; } .hk-vide { padding: 34px 20px; text-align: center; font-size: 16px; color: var(--encre-3); background: var(--carte); border: 1px dashed var(--ligne-forte); border-radius: 18px; }',
      '.hk-paire { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .hk-paire > div { display: flex; flex-direction: column; gap: 4px; min-width: 0; overflow-wrap: anywhere; font-size: 14px; padding: 12px; border-radius: 12px; background: var(--carte-2); } .hk-paire .nom { font-size: 16px; } .hk-paire .hk-action { margin-top: auto; }',
      '@media (max-width: 1000px) { .hk-tuiles { grid-template-columns: 1fr 1fr; } .hk-sections { grid-template-columns: repeat(3, minmax(0, 1fr)); } }',
      '@media (max-width: 640px) { .hk-boite { margin: 0 0 16px; } .hk-boite > summary { display: flex; align-items: center; justify-content: center; min-height: 54px; padding: 0 16px; font-size: 16px; font-weight: 700; background: var(--carte); border: 1px solid var(--ligne-forte); border-radius: 16px; cursor: pointer; } .hk-boite.actifs > summary { background: var(--vert-clair); border: 2px solid var(--vert); } .hk-boite[open] > summary { margin-bottom: 12px; } .hk-gros { grid-template-columns: 1fr 1fr; } .hk-gros b { font-size: 18px; } .hk-filtres { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .hk-filtres button { grid-column: 1 / -1; } .hk-filtres select, .hk-filtres input { font-size: 16px; padding: 0 10px; } .hk-dedans .entete-page, .hk-dedans .hk-onglets { display: none; } .hk { padding-bottom: 90px; } .hk-onglets { grid-template-columns: 1fr 1fr; gap: 10px; } .hk-onglet { min-height: 60px; font-size: 16px; padding: 8px; } .hk-tuiles { gap: 10px; } .hk-tuile { min-height: 132px; padding: 14px; border-radius: 16px; } .hk-tuile .t { font-size: 15px; line-height: 1.25; } .hk-tuile .v { font-size: 32px; } .hk-tuile .s { font-size: 13px; } .hk-tuile .t .hk-ic { display: none; } .hk-liste { grid-template-columns: 1fr; } .hk-cherche button { padding: 0 16px; } .hk-fiche { padding: 18px; } .hk-fiche h2 { font-size: 24px; } .hk-fiche .hk-action { flex: 1 1 auto; white-space: nowrap; } }'
    ].join('\n');
    document.head.appendChild(s);
  }

  function ImportHawks(ctx) {
    style();
    this.etat = {}; this.etatConnu = 'attente'; this.enCours = false; this.q = ''; this.f = { cons: '', region: '', ville: '', a: '', vu: '', achDu: '', achAu: '', finDu: '', finAu: '', tri: 'recent' }; this.pages = {}; this.hauteurs = {}; this.tour = 0;   /* 21 déc. : l'état n'est jamais « pas importé » avant la réponse du serveur */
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
      self.etat = d.etat || {}; self.etatConnu = 'oui'; self.prive = d.prive || null;
      var t = {}; Object.keys(self.etat).forEach(function (k) { t[k] = self.etat[k].n; }); totaux(t);
    }, function (e) { self.etatConnu = 'echec'; erreur(e); }).then(function () { if (!self.enCours && !self.arret && /^(clients|dossiers|verifier|import)$/.test(self.p)) self.rendre(); });
  };
  ImportHawks.prototype.demonter = function () { this.arret = true; };
  /* L'adresse décide de l'écran. On retient la hauteur de défilement de l'écran quitté pour y revenir au même endroit. */
  ImportHawks.prototype.naviguer = function (ctx) {
    if (!peutVoir()) return;
    if (this.enCours) { AMX.toast('Un import est en cours : attendez la fin.'); return; }
    this.params = (ctx && ctx.params) || {}; this.p = /^(clients|dossiers|verifier|import|liste|fiche|prive)$/.test(this.params.p) ? this.params.p : 'clients';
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
    var self = this, t = this.params.t, actif = this.p === 'liste' ? (t ? (DOSSIERS.indexOf(t) >= 0 ? 'dossiers' : 'verifier') : 'clients') : this.p === 'fiche' || this.p === 'prive' ? 'clients' : this.p;
    this.el.classList.toggle('hk-dedans', this.p === 'liste' || this.p === 'fiche' || this.p === 'prive');   /* sur téléphone, une liste ou une fiche prend tout l'écran */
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
  /* Conseiller, région, ville (et tri dans une liste). Les choix restent d'un écran à l'autre jusqu'à « Effacer ». */
  ImportHawks.prototype.filtres = function (d, avecTri, change) {
    var self = this, f = this.f, el = h('div.hk-filtres'), titre = h('summary'), boite = h('details.hk-boite', { 'data-sans-cycle': '', open: window.innerWidth > 640 || !!this.filtresOuverts }, [titre, el]);
    boite.addEventListener('toggle', function () { self.filtresOuverts = boite.open; });
    var liste = function (nom, cle, tous, options) {
      var x = h('select', { 'aria-label': nom, class: f[cle] ? 'actif' : '' }, [h('option', { value: '', text: tous })].concat(options.map(function (o) { return h('option', { value: o[0], text: o[1] + ' (' + AMX.fmtNombre(o[2]) + ')', selected: f[cle] === o[0] }); })));
      x.addEventListener('change', function () { f[cle] = x.value; if (cle === 'region') f.ville = ''; dessiner(); change(); });
      return h('label', [h('span', { text: nom }), x]);
    };
    var plage = function (nom, du, au) {
      return h('div.hk-dates', { role: 'group', 'aria-label': nom }, [[du, 'du'], [au, 'au']].map(function (z) {
        var x = h('input', { type: 'date', class: f[z[0]] ? 'actif' : '', value: f[z[0]], 'aria-label': nom + ' ' + z[1] }), poser = function () { if (x.value === f[z[0]] || (x.value && x.value < '1990')) return; f[z[0]] = x.value; dessiner(); change(); };
        x.addEventListener('blur', poser); x.addEventListener('keydown', function (e) { if (e.key === 'Enter') poser(); }); x.addEventListener('change', function () { if (document.activeElement !== x || !tape) poser(); }); var tape = false; x.addEventListener('keydown', function () { tape = true; }); x.addEventListener('pointerdown', function () { tape = false; });
        return h('label', [h('span', { text: z[1] === 'du' ? nom + ', du' : 'au' }), x]);
      }));
    };
    var compter = function (l, k) { var n = {}; l.forEach(function (c) { if (c[k]) n[c[k]] = (n[c[k]] || 0) + 1; }); return n; };
    var dessiner = function () {
      vide(el); var actifs = ['cons', 'region', 'ville', 'a', 'vu'].filter(function (k) { return f[k]; }).length + (f.achDu || f.achAu ? 1 : 0) + (f.finDu || f.finAu ? 1 : 0);
      titre.textContent = actifs ? 'Filtres · ' + actifs + ' actif' + (actifs > 1 ? 's' : '') : 'Filtrer : conseiller, région, modèle, dates';
      boite.classList.toggle('actifs', !!actifs);
      var nc = compter(trier(d.clients, f, 'cons'), 'cons'), nr = compter(trier(d.clients, f, 'region'), 'region'), lv = trier(d.clients, f, 'ville'), nv = compter(lv, 'kv'), nom = {}; lv.forEach(function (c) { if (c.kv) nom[c.kv] = c.ville; });
      if (f.cons && !nc[f.cons]) nc[f.cons] = 0; if (f.region && !nr[f.region]) nr[f.region] = 0; if (f.ville && !nv[f.ville]) { nv[f.ville] = 0; nom[f.ville] = (d.clients.filter(function (c) { return c.kv === f.ville; })[0] || {}).ville || f.ville; }
      el.appendChild(liste('Conseiller', 'cons', 'Tous les conseillers', Object.keys(nc).sort(function (x, y) { return (x === 'Sans conseiller') - (y === 'Sans conseiller') || nc[y] - nc[x]; }).map(function (k) { return [k, k, nc[k]]; })));
      el.appendChild(liste('Région', 'region', 'Toutes les régions', REGIONS.concat(INDICATIFS.map(function (x) { return x[1]; }), [SANS]).filter(function (k) { return k in nr; }).map(function (k) { return [k, k, nr[k]]; })));
      var villes = Object.keys(nv).sort(function (x, y) { return nom[x].localeCompare(nom[y], 'fr'); });
      if (villes.length) el.appendChild(liste('Ville', 'ville', 'Toutes les villes', villes.map(function (k) { return [k, nom[k], nv[k]]; })));
      [['Modèle acheté', 'a', 'Tous les modèles'], ['Modèle regardé', 'vu', 'Tous les modèles']].forEach(function (m) {
        var n = {}; trier(d.clients, f, m[1]).forEach(function (c) { Object.keys(c[m[1]]).forEach(function (k) { n[k] = (n[k] || 0) + 1; }); }); if (f[m[1]] && !n[f[m[1]]]) n[f[m[1]]] = 0;
        el.appendChild(liste(m[0], m[1], m[2], Object.keys(n).sort(function (x, y) { return x.localeCompare(y, 'fr'); }).map(function (k) { return [k, k, n[k]]; })));
      });
      el.appendChild(plage('Date d\'achat', 'achDu', 'achAu')); el.appendChild(plage('Fin de contrat', 'finDu', 'finAu'));
      if (avecTri) { var t = h('select', { 'aria-label': 'Trier' }, [['recent', 'Plus récents d\'abord'], ['nom', 'Nom, A à Z'], ['fin', 'Fin de contrat proche'], ['dette', 'Plus grosse dette'], ['versement', 'Plus gros versement']].map(function (o) { return h('option', { value: o[0], text: o[1], selected: f.tri === o[0] }); })); t.addEventListener('change', function () { f.tri = t.value; change(); }); el.appendChild(h('label', [h('span', 'Trier'), t])); }
      if (filtree(f)) el.appendChild(h('button.btn', { type: 'button', text: 'Effacer les filtres', onclick: function () { f.cons = f.region = f.ville = f.a = f.vu = f.achDu = f.achAu = f.finDu = f.finAu = ''; dessiner(); change(); } }));
    };
    dessiner(); return boite;
  };
  /* Le contrat montré et trié : le plus récent, ou celui du modèle choisi. */
  function viser(c, f) {
    var o = c.auto; if (f.a) c.autres.concat(c.tous).forEach(function (x) { if (x.famille === f.a) o = x; });
    if (aDates(f)) { var bons = c.autres.concat(c.tous).filter(function (x) { return bonneDate(x, f); }), b2 = bons.filter(function (x) { return !f.a || x.famille === f.a; }); o = b2.pop() || bons.pop() || o; }
    c.montre = o || null; c.dette = o && o.k.dette !== null ? o.k.dette : -1; c.versement = o && o.k.versement !== null ? o.k.mois : -1; c.fin = o && o.k.reste ? o.fin : '9999'; return c;
  }
  function filtree(f) { return !!(f.cons || f.region || f.ville || f.a || f.vu || aDates(f)); }
  function duStatut(l, x) { return l.filter(function (c) { return x.recent ? c.recent : !x.v || c.statut === x.v; }); }
  ImportHawks.prototype.ecran_clients = function () {
    var self = this, ici = this.tour, g = h('div.hk-tuiles'), barre = h('div'); this.q = '';   /* une tuile montre toujours toute sa liste */
    this.elCorps.appendChild(this.recherche('Nom, téléphone, modèle, NIV…', function () { self.partir({ p: 'liste' }); }));
    var dessiner = function (n) { vide(g); STATUTS.forEach(function (x) { var v = n[x.id || 'tous']; g.appendChild(tuile(self, x.id ? { p: 'liste', g: x.id } : { p: 'liste' }, x.nom, v === undefined ? '…' : AMX.fmtNombre(v), x.s, x.c)); }); if (self.prive) { var y = tuile(self, { p: 'prive' }, self.prive.titre, 'Ouvrir', self.prive.sous, 'prive', 'cadenas'); y.appendChild(h('div.s', { text: self.prive.note })); g.appendChild(y); } };
    var f = this.f, t = totaux(); dessiner(filtree(f) ? {} : t.clients || { tous: t.Clients });
    barre.appendChild(h('p.hk-lecture', 'Les filtres par conseiller, région et modèle arrivent…')); this.elCorps.appendChild(barre); this.elCorps.appendChild(g);
    indexClients().then(function (d) {
      if (ici !== self.tour) return;
      var compter = function () { var l = trier(d.clients, f), n = {}; STATUTS.forEach(function (x) { n[x.id || 'tous'] = duStatut(l, x).length; }); if (!filtree(f)) totaux({ clients: n }); dessiner(n); };
      vide(barre).appendChild(self.filtres(d, false, compter)); compter();
    }, function (e) { if (ici === self.tour) vide(barre).appendChild(h('p', { text: AMX.erreurTexte(e) })); });
  };

  /* ------------------------------ Écran privé : le serveur décide qui y a droit et fournit tous les textes ------------------------------ */
  ImportHawks.prototype.ecran_prive = function () {
    var self = this, ici = this.tour, zone = h('div', [h('div.hk-plus', [AMX.chargeur('Croisement des ventes', { compact: true })])]);
    this.retour({ p: 'clients' }, 'Toutes les tuiles'); this.elCorps.appendChild(zone);
    garde({ op: 'prive' }).then(function (d) {
      if (ici !== self.tour) return; vide(zone);
      var com = d.commun, zc = h('div', { style: { scrollMarginTop: '150px' } }), arg = function (n) { return n === null ? 'Sans valeur' : AMX.fmtArgent(n, 0); };
      var montrerCom = function (tous) {
        vide(zc); var l = tous ? com.l : com.l.filter(function (c) { return c.jours <= 30; });
        zc.appendChild(h('div.hk-actions', { style: { margin: '0 0 14px' } }, [[false, '30 jours ou moins (' + com.l.filter(function (c) { return c.jours <= 30; }).length + ')'], [true, 'Toutes (' + com.l.length + ')']].map(function (b) { return h('button.btn' + (b[0] === tous ? '.primaire' : ''), { type: 'button', style: { minHeight: '48px' }, 'aria-pressed': b[0] === tous ? 'true' : 'false', text: b[1], onclick: function () { montrerCom(b[0]); } }); })));
        zc.appendChild(h('div.hk-liste', l.map(function (c) {
          var col = function (titre, ev) { return h('div', [h('b', { text: titre })].concat(ev.map(function (y) { return h('div', { style: { marginBottom: '8px' } }, [h('div', { style: { fontSize: '19px', fontWeight: '800' }, text: arg(y[1]) }), h('div', { text: y[0] + (y[2] ? ' · ' + AMX.fmtNombre(y[2]) + ' km' : '') }), h('div.sous', { text: [y[3], y[4], y[5]].filter(Boolean).join(' · ') })]); }))); };
          return h('div.hk-carte', [h('div', [h('div.nom', { text: c.auto }), h('div.sous', { text: c.niv })]), h('div.hk-puces', [puce(c.jours === 0 ? 'Le même jour' : c.jours + (c.jours > 1 ? ' jours d\'écart' : ' jour d\'écart'), c.jours <= 30 ? 'rouge' : 'gris'), puce(c.premier + ' en premier', 'bleu'), c.ecart ? puce('Hawkesbury ' + (c.ecart > 0 ? '+' : '−') + AMX.fmtArgent(Math.abs(c.ecart), 0), 'ambre') : c.ecart === 0 ? puce('Même valeur', 'gris') : null].concat(c.repris.map(function (x) { return puce('Repris par ' + x, 'vert'); }))), h('div.hk-paire', [col(d.colonnes[0], c.stm), col(d.colonnes[1], c.hawks)])]);
        })));
      };
      if (com) zone.appendChild(h('div.hk-tuiles', { style: { marginBottom: '14px' } }, [h('button.hk-tuile.prive', { type: 'button', onclick: function () { zc.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, [h('div.t', { text: com.t }), h('div.v', { text: AMX.fmtNombre(com.l.length) }), h('div.s', { text: com.s })])]));
      zone.appendChild(h('div.hk-tuiles', d.sections.map(function (x, i) { return h('button.hk-tuile' + (x.c && x.c !== 'gris' ? '.' + x.c : ''), { type: 'button', onclick: function () { document.getElementById('hk-pv' + i).scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, [h('div.t', { text: x.t }), h('div.v', { text: AMX.fmtNombre(x.l.length) }), h('div.s', { text: x.s })]); })));
      zone.appendChild(h('p.hk-note', { text: AMX.fmtNombre(d.ventes) + ' ventes au détail vérifiées depuis le ' + d.depuis + '. ' + d.note }));
      d.sections.forEach(function (x, i) {
        if (!x.l.length) return; zone.appendChild(h('h3', { id: 'hk-pv' + i, text: x.t + ' (' + x.l.length + ')' }));
        zone.appendChild(h('div.hk-liste', x.l.map(function (c) {
          var col = function (titre, l) { return h('div', [h('b', { text: titre })].concat(l.map(function (y) { return h('div', [h('div', { text: [y[1] || 'Véhicule non inscrit', y[2]].filter(Boolean).join(' · ') }), h('div.sous', { text: [y[0], y[3]].filter(Boolean).join(' · ') })]); }))); };
          return h('div.hk-carte', [h('div.nom', { text: c.noms.join(' / ') || 'Sans nom' }), h('div.hk-puces', [puce('Même ' + c.par.join(', '), x.c), c.noms.length > 1 ? puce('Plusieurs noms, même numéro', 'ambre') : null]),
            h('div.hk-gros', [['Évalué à Ste-Marie', c.dates.stm], ['Évalué à Hawkesbury', c.dates.hawks], ['Vendu à Hawkesbury', c.dates.vente]].map(function (y) { return h('div' + (y[1] ? '' : '.vide'), [h('span', { text: y[0] }), h('b', { text: y[1] ? y[1][0] : 'Aucune trouvée' }), y[1] ? h('i', { text: [y[1][1], y[1][2]].filter(Boolean).join(' · ') }) : null]); })),
            c.dates.jours !== null && c.dates.jours >= 0 ? h('div.sous', { text: c.dates.jours === 0 ? 'Vendu le jour même de l\'évaluation de Ste-Marie.' : 'Vendu ' + AMX.fmtNombre(c.dates.jours) + (c.dates.jours > 1 ? ' jours' : ' jour') + ' après l\'évaluation de Ste-Marie.' }) : null,
            c.dates.toutes.length > 1 ? h('details', [h('summary', 'Toutes les évaluations (' + c.dates.toutes.length + ')')].concat(c.dates.toutes.map(function (y) { return h('div', { text: y[0] + ' · ' + y[1] + ' · ' + [y[2], y[3]].filter(Boolean).join(' · ') }); }))) : null,
            h('div.hk-paire', [col(d.colonnes[0], c.stm), col(d.colonnes[1], c.hawks)]), h('div.hk-actions', [c.tels[0] ? h('span.sous', { text: 'Tél. ' + c.tels.map(function (t) { return AMX.telephoneTexte(t); }).join(', ') }) : null, c.id ? self.lien('hk-action', { p: 'fiche', id: c.id }, {}, 'Voir la fiche') : null])]);
        })));
      });
      if (com) { zone.appendChild(h('h3', { text: com.t + ' (' + com.l.length + ')' })); zone.appendChild(zc); montrerCom(false); }
      var y = self.hauteurs[self.cle]; if (y) window.scrollTo(0, y);
    }, function (e) { if (ici === self.tour) vide(zone).appendChild(h('div.hk-vide', { text: AMX.erreurTexte(e) })); });
  };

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
  ImportHawks.prototype.ecran_import = function () { this.volet_importer(); this.elCorps.appendChild(h('h3', 'Synchroniser avec Équité')); this.volet_equite(); this.elCorps.appendChild(h('h3', 'Comparer avec CDK')); this.volet_cdk(); };

  /* ------------------------------ Synchroniser avec Équité ------------------------------ */
  function echanges(avance) {   /* date de la dernière reprise de chaque NIV (table « Véhicules échange », 50 par page, 4 pages à la fois) */
    var dates = {}, lire = function (p) { return appel({ op: 'lire', table: 'Véhicules échange', page: p, q: '', statut: '', actifs: false }, { rejouer: true }).then(function (d) { var iN = d.entetes.indexOf('NIV'), iD = d.entetes.indexOf('Date'); if (iN < 0 || iD < 0) throw new Error('Table des échanges illisible.'); d.lignes.forEach(function (r) { var v = String(r[iN] || '').toUpperCase(), j = String(r[iD] || '').slice(0, 10); if (v.length === 17 && j > (dates[v] || '')) dates[v] = j; }); return d; }); };
    return lire(1).then(function (d) {
      var n = Math.ceil(d.total / (d.parPage || d.lignes.length || 1)) || 1, p = 1, faites = 1, suite = function () { if (p >= n) return Promise.resolve(); p++; return lire(p).then(function () { faites++; avance(faites, n); return suite(); }); };
      return Promise.all([suite(), suite(), suite(), suite()]).then(function () { return dates; });
    });
  }
  ImportHawks.prototype.volet_equite = function () {
    var self = this, ici = this.tour, zone = h('div'), btn = h('button.btn.primaire', { type: 'button', text: 'Préparer' }), envoi = null, dire = function (t) { vide(zone).appendChild(h('p', { text: t })); };
    btn.addEventListener('click', function () { btn.disabled = true; self.enCours = true; (envoi ? function () { return AMX.taches.suivre('hawksEquite', { titre: 'Hawkesbury — clients EasyDeal vers Équité', page: location.hash }, envoyer) || Promise.resolve(); } : preparer)().catch(function (e) { dire(AMX.erreurTexte(e)); envoi = null; btn.textContent = 'Préparer'; }).then(function () { self.enCours = false; btn.disabled = false; }); });
    function preparer() {
      dire('Lecture des contrats, d\'Équité, de l\'inventaire et des échanges…');
      return Promise.all([indexClients(), AMX.get({ equite: 1, compagnie: 'HAWKS' }), echanges(function (a, n) { dire('Lecture des échanges : ' + a + ' / ' + n); })].concat(['US', 'CAN', 'DETAIL'].map(function (x) { return AMX.inventaire.lire(x); }))).then(function (z) {
        AMX.verifier(z[1]); if (!Array.isArray(z[1].comptes)) throw new Error('Équité n\'a pas répondu. Réessayez.');
        var retours = z[2], cl = {}, ent = z[0].entetes; [z[3], z[4], z[5]].forEach(function (l) { (l || []).forEach(function (v) { var n = String(v.vin || '').toUpperCase(), j = String(v.dateAjout || '').slice(0, 10); if (n.length === 17 && j > (retours[n] || '')) retours[n] = j; }); });
        z[0].lignes.forEach(function (r) { var c = {}; ent.forEach(function (e, i) { c[e] = r[i]; }); cl[r[0]] = c; });
        envoi = comptesEquite({ contrats: z[0].contrats, clients: cl, equite: z[1].comptes, retours: retours, quand: new Date() });
        var ligne = function (n, t) { return n ? h('li', { text: AMX.fmtNombre(n) + ' ' + t }) : null; };
        vide(zone).appendChild(h('p', [h('b', { text: AMX.fmtNombre(envoi.lignes.length) + ' clients à mettre dans Équité' }), ' : ' + AMX.fmtNombre(envoi.financement) + ' financements et ' + AMX.fmtNombre(envoi.location) + ' locations encore en cours.']));
        zone.appendChild(h('ul', [ligne(envoi.chezGm, 'laissés de côté : la Financière GM les a déjà dans Équité'), ligne(envoi.revenus, 'laissés de côté : le véhicule est revenu chez nous'), ligne(envoi.sansNiv, 'sans NIV'), ligne(envoi.incomplets, 'incomplets (versement, terme ou résiduel absent)'), ligne(envoi.fermer.length, 'à retirer d\'Équité : contrat terminé ou remplacé')]));
        btn.textContent = 'Synchroniser'; if (!envoi.lignes.length && !envoi.fermer.length) { envoi = null; btn.textContent = 'Préparer'; }
      });
    }
    function envoyer() {
      var tout = envoi.lignes.concat(envoi.fermer), n = tout.length, nb = envoi.lignes.length, passage = new Date().toISOString(), i = 0, lot = function (essai) {
        if (i >= n) return Promise.resolve();
        dire('Envoi à Équité : ' + AMX.fmtNombre(i) + ' / ' + AMX.fmtNombre(n) + ' · ne fermez pas le site');
        /* dernier: false — un envoi d'EasyDeal ne rend jamais inactif un compte de la Financière GM. */
        return AMX.post({ action: 'constructeurImporter', source: 'easydeal', dealer: 'easydeal-HAWKS', nomConcession: 'Hawkesbury', compagnie: 'HAWKS', phase: 'portefeuille', lignes: tout.slice(i, i + 250), dernier: false, passage: passage }, { delai: 180000 }).then(function (d) {
          if (d && d.reessayer) throw new Error(d.erreur || 'Le serveur est occupé.'); AMX.verifier(d); i += 250; return lot(0);
        }).catch(function (e) { if (essai >= 3) throw e; return new Promise(function (ok) { setTimeout(ok, 5000); }).then(function () { return lot(essai + 1); }); });
      };
      return lot(0).then(function () {
        envoi = null; btn.textContent = 'Préparer'; if (AMX.equite && AMX.equite.vider) AMX.equite.vider(); if (ici !== self.tour) { AMX.toast('Équité est à jour : ' + nb + ' clients.'); return; }
        vide(zone).appendChild(h('p', [h('b', { text: 'Équité est à jour : ' + AMX.fmtNombre(nb) + ' clients. ' }), h('a', { href: AMX.lien('relance', 'equite', { cie: 'HAWKS' }), text: 'Ouvrir Équité ›' })]));
      });
    }
    this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', [h('p', { text: 'Met dans Relance › Équité les financements et les locations encore en cours. La dette est estimée d\'après le contrat : tous les versements faits, sans paiement anticipé. Les vendeurs y verront leurs propres clients. À refaire après chaque import.' }), btn, zone])]));
  };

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
      /* 25 déc. : l'import continue quand on quitte la page (avant, il s'arrêtait exprès), et ne part jamais deux fois. */
      var tk = AMX.taches.lancer('hawksImport', { titre: 'Importation Hawks — EasyDeal', total: TABLES.length, page: location.hash });
      if (!tk) { AMX.toast('L\'importation est déjà en cours : elle n\'est pas relancée.', 'attention'); return; }
      self.enCours = true; btn.disabled = true; fichier.disabled = true;
      var lus = {};
      TABLES.reduce(function (p, t, no) { return p.then(function () {
        tk.faits = no; tk.detail = t; AMX.taches.maj(tk);
        if (t === 'Fiches') return self.envoyer(t, regrouper(lus), lignes[t]);
        if (wb.SheetNames.indexOf(t) < 0) { lignes[t].textContent = 'Absent du classeur (attend l\'export de CDK)'; return null; }
        lus[t] = feuille(wb, t); return self.envoyer(t, lus[t].slice(), lignes[t]);
      }); }, Promise.resolve())
        .then(function () { CACHE.m = {}; try { localStorage.removeItem(NOMBRES); } catch (e) {} AMX.toast('Importation terminée.'); }, erreur)
        .then(function () { AMX.taches.finir(tk); self.enCours = false; btn.disabled = false; fichier.disabled = false; });
    });
    this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', [
      h('p', 'Choisissez le classeur « EasyDeal_Hawkesbury_classe » et gardez le site ouvert pendant l\'envoi (vous pouvez changer de page). Un nouvel import remplace l\'ancien ; il n\'ajoute pas de doubles.'),
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', margin: '12px 0' } }, [fichier, btn]),
      h('table.tableau', [h('thead', [h('tr', [h('th', 'Onglet'), h('th', 'État')])]), corps])])]));
  };
  ImportHawks.prototype.envoyer = function (t, v, el) {
    var self = this, e = v.shift(), total = v.length;
    el.textContent = 'Début…';
    return appel({ op: 'debut', table: t, entetes: e }).then(function (d) {
      var suite = function (i) {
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
  function chiffre(y) { return h('div', [h('span', { text: y[0] }), h('b', { text: y[1] }), y[2] ? h('i', { text: y[2] }) : null]); }
  function arrondi(n) { return AMX.fmtArgent(Math.round(n), 0); }
  /* Les chiffres d'un contrat : versement, dette estimée, fin. o = { type, banque, fin, k: calculer(…) } */
  function chiffres(o) {
    var k = o.k, l = [];
    if (k.versement !== null) l.push(['Versement', AMX.fmtArgent(k.versement, 2) + ' ' + k.par, k.par === '/ mois' ? '' : '≈ ' + arrondi(k.mois) + ' / mois']);
    if (k.dette !== null) l.push([o.type === 'Location' ? 'Solde estimé avec résiduel' : 'Dette estimée', k.reste ? arrondi(k.dette) : 'Terminé', k.reste ? k.restants + ' mois à faire' : 'contrat fini']);
    if (!k.comptant && plein(o.fin)) l.push(['Fin du contrat', montre('', o.fin), '']);
    return l;
  }
  ImportHawks.prototype.carteClient = function (e, r, x) {
    var self = this, c = objet(e, r), id = String(c['ID client']), q = { p: 'fiche', id: id };
    return h('div.hk-carte.clic', { onclick: function (ev) { if (!ev.target.closest('a')) self.partir(q); } }, [
      h('div', [this.lien('nom', q, {}, nomDe(c)), h('div.sous', { text: [c.Entreprise && c.Entreprise !== nomDe(c) ? c.Entreprise : '', joli(c.Ville), joli(c['Conseiller (dernier)'])].filter(Boolean).join(' · ') })]),
      pucesClient(c), x && x.montre ? h('div.hk-auto', [h('b', { text: [x.montre.annee, x.montre.famille].join(' ') }), h('span', { text: [x.montre.type === 'Comptant' ? 'Payé comptant' : x.montre.type, x.montre.banque ? joli(x.montre.banque) : '', x.autos > 1 ? x.autos + ' contrats' : ''].filter(Boolean).join(' · ') })]) : null,
      x && x.montre && chiffres(x.montre).length ? h('div.hk-faits', chiffres(x.montre).map(function (y) { return h('div', [h('b', { text: y[0] }), h('strong', { text: y[1] })]); })) : null, faits(c, ['Dernier achat', 'Dernière soumission']), actions(c)]);
  };
  /* Une ligne de n'importe quel onglet. dansFiche = sans le nom du client ni le lien vers sa fiche. */
  ImportHawks.prototype.carte = function (t, e, r, dansFiche) {
    var self = this, x = CARTES[t], o = objet(e, r);
    if (t === 'Doublons à vérifier') return h('div.hk-carte', { style: { gridColumn: 'span 1' } }, [h('div.nom', { text: o.Raison || 'À vérifier' }), h('div.hk-paire', ['A', 'B'].map(function (z) {
      return h('div', [h('div.nom', { text: o['Nom ' + z] || 'Sans nom' })].concat(['Téléphone ', 'Courriel ', 'Ville ', 'Statut '].map(function (k) { return plein(o[k + z]) ? h('div', { text: o[k + z] }) : null; }), [plein(o['ID client ' + z]) ? self.lien('hk-action', { p: 'fiche', id: String(o['ID client ' + z]) }, {}, 'Voir la fiche') : null]));
    }))]);
    var id = o['ID client'], pris = x.titre.concat(x.puces, x.faits, [x.date, x.montant, x.sous, 'Client', 'ID client'].filter(Boolean)), reste = e.filter(function (k) { return pris.indexOf(k) < 0 && !/^ID /.test(k); });
    var titre = x.titre.map(function (k) { return o[k]; }).filter(plein).join(' ') || x.sinon || x.nom, sous = [dansFiche ? '' : o[x.sous || 'Client'], plein(o[x.date]) ? (x.dateNom ? x.dateNom + ' ' : '') + montre('', o[x.date]) : ''].filter(Boolean).join(' · ');
    var calc = t === 'Contrats' && o.Statut !== 'Annulé' ? chiffres({ type: o.Type, fin: o['Fin de contrat'], k: calculer({ type: o.Type, versement: o.Versement, freq: o['Fréquence'], terme: o['Terme (mois)'], taux: o['Taux (%)'], residuel: o['Résiduel ($)'], debut: o.Livraison }, new Date()) }) : [];
    var q = id && !dansFiche ? { p: 'fiche', id: String(id) } : null, f2 = faits(o, reste);
    return h('div.hk-carte', [
      h('div.haut', [h('div', { style: { minWidth: 0 } }, [h('div.nom', { text: titre }), sous ? h('div.sous', { text: sous }) : null]), x.montant && plein(o[x.montant]) ? h('div.prix', { text: montre(x.montant, o[x.montant]) }) : null]),
      x.puces.some(function (k) { return plein(o[k]); }) ? h('div.hk-puces', x.puces.filter(function (k) { return plein(o[k]); }).map(function (k) { return puce(k === 'Contrat' ? 'Contrat ' + String(o[k]).toLowerCase() : o[k], couleur(k, o[k])); })) : null,
      calc.length ? h('div.hk-gros', calc.map(chiffre)) : null, faits(o, x.faits), f2 ? h('details', { open: !!dansFiche }, [h('summary', 'Tous les détails'), f2]) : null, q ? h('div.hk-actions', [this.lien('hk-action', q, {}, 'Voir la fiche du client')]) : null]);
  };
  var SANS_CLIENT = /^(Produits F&I|Véhicules|Ventes commerçants|Doublons à vérifier|Écarts GM et Livre)$/, PAS = 50;
  ImportHawks.prototype.ecran_liste = function () {
    var self = this, t = TABLES.indexOf(this.params.t) >= 0 && CARTES[this.params.t] ? this.params.t : '', x = t ? null : STATUTS.filter(function (y) { return y.id === (self.params.g || ''); })[0] || STATUTS[0], ici = this.tour, cle = this.cle, f = this.f;
    this.retour({ p: t ? (DOSSIERS.indexOf(t) >= 0 ? 'dossiers' : 'verifier') : 'clients' }, t ? (DOSSIERS.indexOf(t) >= 0 ? 'Dossiers' : 'À vérifier') : 'Toutes les tuiles');
    var champ = this.recherche(t ? 'Client, NIV, # stock…' : 'Nom, téléphone, modèle, NIV…', function () { neuf(); }), barre = h('div'), compte = h('span', { 'aria-live': 'polite' }), l = h('div'), plus = h('div.hk-plus'), index = null, tour = 0;
    [champ, barre, h('div.hk-tete', [h('h2', { text: t ? CARTES[t].nom : x.nom }), compte]), l, plus].forEach(function (e) { self.elCorps.appendChild(e); });
    var attente = function (e, quoi) { vide(e).appendChild(AMX.chargeur(quoi, { compact: true })); };
    var echec = function (e, encore) { if (ici !== self.tour) return; vide(plus).appendChild(h('div.hk-vide', [h('p', { text: AMX.erreurTexte(e) }), h('button.btn', { type: 'button', text: 'Réessayer', onclick: encore })])); };
    var resume = function (n) { compte.textContent = AMX.fmtNombre(n) + (n > 1 ? ' résultats' : ' résultat') + (self.q ? ' pour « ' + self.q + ' »' : ''); };
    var rien = function (texte) { vide(l).appendChild(h('div.hk-vide', { text: texte })); };
    var remettre = function () { var y = self.hauteurs[cle]; if (y) window.scrollTo(0, y); };
    /* Clients : tout est déjà dans la page. */
    var montrerClients = function (vues) {
      var r = duStatut(chercher(trier(index.clients, f), self.q), x).map(function (c) { return viser(c, f); }).sort(f.tri === 'nom' ? function (a, b) { return a.nom < b.nom ? -1 : 1; } : f.tri === 'fin' ? function (a, b) { return a.fin < b.fin ? -1 : a.fin > b.fin ? 1 : a.nom < b.nom ? -1 : 1; } : f.tri === 'dette' || f.tri === 'versement' ? function (a, b) { return b[f.tri] - a[f.tri] || (a.nom < b.nom ? -1 : 1); } : function (a, b) { return a.date === b.date ? (a.nom < b.nom ? -1 : 1) : a.date < b.date ? 1 : -1; });
      var g = h('div.hk-liste'), n = 0, suite = function (jusqua) { for (; n < Math.min(jusqua, r.length); n++) g.appendChild(self.carteClient(index.entetes, r[n].r, r[n])); self.pages[cle] = Math.ceil(n / PAS); vide(plus); if (n < r.length) plus.appendChild(h('button.btn', { type: 'button', text: 'Voir les ' + Math.min(PAS, r.length - n) + ' suivants (' + AMX.fmtNombre(n) + ' sur ' + AMX.fmtNombre(r.length) + ')', onclick: function () { suite(n + PAS); } })); };
      resume(r.length); vide(plus); if (!r.length) { rien(index.entetes.length ? 'Aucun client avec ces choix. Effacez un filtre ou la recherche.' : 'Les clients ne sont pas encore importés.'); return; }
      vide(l).appendChild(g); suite(vues * PAS);
    };
    /* Dossiers : lus au serveur, 50 à la fois ; conseiller et région y deviennent la liste des clients visés. */
    var lire = function (page, jusqua) {
      var moi = page ? tour : ++tour, filtre = index && filtree(f) ? trier(index.clients, f).map(function (c) { return c.id; }) : null; if (!page) { vide(l).appendChild(h('div.hk-liste')); compte.textContent = ''; }
      attente(plus, 'Lecture des données');
      garde(Object.assign({ op: 'lire', table: t, q: self.q, page: page, statut: '', actifs: false }, filtre ? { clients: filtre } : {})).then(function (d) {
        if (ici !== self.tour || moi !== tour) return; vide(plus); resume(d.total);
        if (!d.total) { rien(d.entetes.length ? 'Aucun résultat avec ces choix. Effacez un filtre ou la recherche.' : 'Cette partie n\'est pas encore importée.'); return; }
        d.lignes.forEach(function (r) { l.firstChild.appendChild(self.carte(t, d.entetes, r)); }); self.pages[cle] = page + 1;
        if (page + 1 < jusqua) return lire(page + 1, jusqua);
        if (jusqua > 1) remettre();
        var vus = Math.min(d.total, (page + 1) * d.parPage);
        if (vus < d.total) plus.appendChild(h('button.btn', { type: 'button', text: 'Voir les ' + Math.min(d.parPage, d.total - vus) + ' suivants (' + AMX.fmtNombre(vus) + ' sur ' + AMX.fmtNombre(d.total) + ')', onclick: function () { lire(page + 1, 0); } }));
      }, function (e) { if (moi === tour) echec(e, function () { lire(page, jusqua); }); });
    };
    var neuf = function () { self.hauteurs[cle] = 0; if (t) lire(0, 1); else if (index) montrerClients(1); };
    if (!t) { var min = null, q = champ.querySelector('input'); q.addEventListener('input', function () { clearTimeout(min); min = setTimeout(function () { if (ici !== self.tour) return; self.q = q.value.trim(); neuf(); }, 200); }); }
    if (t && SANS_CLIENT.test(t)) { lire(0, this.pages[cle] || 1); return; }
    var ouvrir = function () {
      if (!t) attente(plus, 'Lecture des clients (une seule fois)');
      return indexClients().then(function (d) {
        if (ici !== self.tour) return; index = d; vide(barre).appendChild(self.filtres(d, !t, neuf));
        if (!t) { montrerClients(self.pages[cle] || 1); remettre(); } else if (filtree(f)) lire(0, self.pages[cle] || 1);
      }, function (e) { if (!t || filtree(f)) echec(e, ouvrir); });
    };
    if (t && !filtree(f)) lire(0, this.pages[cle] || 1); else if (t) attente(plus, 'Lecture des données');
    ouvrir();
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
      zone.appendChild(h('div.hk-carte.hk-fiche', [h('h2', { text: nomDe(c) }), h('div.sous', { text: [c.Entreprise && c.Entreprise !== nomDe(c) ? c.Entreprise : '', joli(c.Ville), c['Conseiller (dernier)'] ? 'Conseiller : ' + joli(c['Conseiller (dernier)']) : ''].filter(Boolean).join(' · ') }), pucesClient(c), actions(c)]));
      var montrer = function (i) {
        vide(nav); vide(corps);
        PARTIES.forEach(function (p, j) {
          var n = p[1].reduce(function (a, t) { return a + (s[t] ? s[t].l.length : 0); }, 0);
          nav.appendChild(h('button.hk-section' + (i === j ? '.actif' : ''), { type: 'button', 'aria-pressed': i === j ? 'true' : 'false', onclick: function () { montrer(j); } }, [j ? h('b', { text: p[0] === 'Service' && !self.etat.Service && !n ? '—' : AMX.fmtNombre(n) }) : icone('admin'), h('span', { text: p[0] })]));
        });
        if (!i) {
          var dernier = s.Contrats && s.Contrats.l.length ? s.Contrats.l.map(function (r) { return [(r[s.Contrats.e.indexOf('Statut')] === 'Annulé' ? '0' : '1') + String(r[s.Contrats.e.indexOf('Livraison')] || ''), r]; }).sort(function (a, b) { return a[0] < b[0] ? 1 : -1; })[0][1] : null;
          corps.appendChild(h('div.hk-carte', [faits(c, d.fiche.client.map(function (x) { return x[0]; }).filter(function (k) { return !/^(ID |Prénom$|Nom$|Statut client|Actif \(90|Financière GM|Fin du contrat GM|Ne pas téléphoner|Langue \(code|Fiches réunies|Supprimé)/.test(k); }))]));
          var ech = s['Véhicules échange'], du = ech ? ech.l.map(function (r) { return objet(ech.e, r); }).filter(function (o) { return nombre(o['Solde dû']); }).sort(function (a, b) { return String(a.Date) < String(b.Date) ? 1 : -1; })[0] : null;
          if (du) { corps.appendChild(h('h3', 'Dette sur le véhicule d\'échange')); corps.appendChild(self.carte('Véhicules échange', ech.e, ech.l.filter(function (r) { var o = objet(ech.e, r); return o.Date === du.Date && o.NIV === du.NIV && o['Solde dû'] === du['Solde dû']; })[0], true)); }
          if (dernier) { corps.insertBefore(self.carte('Contrats', s.Contrats.e, dernier, true), corps.firstChild); corps.insertBefore(h('h3', 'Dernier contrat'), corps.firstChild); corps.insertBefore(h('p.hk-note', 'La dette est estimée à partir du contrat (versement, taux, terme), en supposant tous les versements faits. Le solde exact vient du prêteur.'), corps.children[2]); return; }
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
