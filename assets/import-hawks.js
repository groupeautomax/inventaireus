/* =========================================================================
   Outils › Import › Importation Hawks (21 déc. 2026) — AMX.vues.ImportHawks

   Maxime : « tu vas créer un onglet Importation Hawks et après on va aller comparer avec la base de données de CDK ».
   Trois volets : Importer (le classeur « EasyDeal_Hawkesbury_classe.xlsx »), Consulter (recherche au serveur, 50 lignes à la
   fois), Comparer avec CDK (un export CDK déposé, lu dans le navigateur seulement : rapproché par NIV, sinon par # de stock).
   Serveur : ImportHawks.gs, POST importHawks. Propriétaires seulement. Aucune donnée dans ce fichier ni dans le navigateur.
   ========================================================================= */
(function (racine) {
  'use strict';
  var TABLES = ['Clients', 'Contrats', 'Soumissions', 'Véhicules échange', 'Produits F&I', 'Véhicules', 'Ventes commerçants', 'Crédit et emplois', 'Agenda', 'Doublons à vérifier'];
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
  if (typeof module !== 'undefined' && module.exports) { module.exports = { comparer: comparer, deviner: deviner, nombre: nombre, norm: norm }; return; }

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
  function tableau(entetes, lignes) {
    return h('div', { style: { overflowX: 'auto' } }, [h('table.tableau', [h('thead', [h('tr', entetes.map(function (e) { return h('th', { text: e }); }))]),
      h('tbody', lignes.map(function (r) { return h('tr', entetes.map(function (e, i) { return h('td', { text: r[i] === undefined || r[i] === null ? '' : String(r[i]) }); })); }))])]);
  }

  function ImportHawks() {
    this.volet = 'importer'; this.etat = {}; this.enCours = false;
    this.elOnglets = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '0 0 14px' } });
    this.elCorps = h('div');
    this.el = h('div.page', [h('div.entete-page', [h('div', { style: { minWidth: 0 } }, [h('h1', 'Importation Hawks'), h('p', 'Les données d\'EasyDeal de Hawkesbury, gardées avant la fermeture du 5 mars 2027. Propriétaires seulement.')])]), this.elOnglets, this.elCorps]);
    if (!peutVoir()) { this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', { text: 'Cette page est réservée aux propriétaires.' })])); return; }
    this.rendre();
    var self = this;
    appel({ op: 'etat' }, { rejouer: true }).then(function (d) { self.etat = d.etat || {}; if (!self.enCours && self.volet === 'importer') self.rendre(); }, erreur);
  }
  ImportHawks.prototype.naviguer = function () {};
  ImportHawks.prototype.demonter = function () { this.arret = true; };
  ImportHawks.prototype.rendre = function () {
    var self = this; vide(this.elOnglets); vide(this.elCorps);
    [['importer', 'Importer'], ['consulter', 'Consulter'], ['cdk', 'Comparer avec CDK']].forEach(function (v) {
      self.elOnglets.appendChild(h('button.btn' + (self.volet === v[0] ? '.primaire' : ''), { type: 'button', text: v[1], onclick: function () { if (self.enCours) { AMX.toast('Un import est en cours : attendez la fin.'); return; } self.volet = v[0]; self.rendre(); } }));
    });
    this['volet_' + this.volet]();
  };

  /* ------------------------------ Importer ------------------------------ */
  ImportHawks.prototype.volet_importer = function () {
    var self = this, fichier = h('input', { type: 'file', accept: '.xlsx', 'aria-label': 'Classeur EasyDeal' }), lignes = {}, btn = h('button.btn.primaire', { type: 'button', text: 'Importer', disabled: true }), wb = null;
    var corps = h('tbody', TABLES.map(function (t) {
      var e = self.etat[t]; lignes[t] = h('td', { text: e ? AMX.fmtNombre(e.n) + ' lignes · ' + new Date(e.le).toLocaleString('fr-CA') : 'Pas encore importé' });
      return h('tr', [h('td', { text: t }), lignes[t]]);
    }));
    fichier.addEventListener('change', function () {
      wb = null; btn.disabled = true; if (!fichier.files[0]) return;
      lireFichier(fichier.files[0]).then(function (w) {
        var m = TABLES.filter(function (t) { return w.SheetNames.indexOf(t) < 0; });
        if (m.length) throw new Error('Ce n\'est pas le bon classeur. Onglets absents : ' + m.join(', ') + '.');
        wb = w; btn.disabled = false; AMX.toast('Classeur lu. Cliquez « Importer ».');
      }).catch(erreur);
    });
    btn.addEventListener('click', function () {
      if (!wb || self.enCours) return;
      self.enCours = true; btn.disabled = true; fichier.disabled = true;
      TABLES.reduce(function (p, t) { return p.then(function () { return self.envoyer(t, feuille(wb, t), lignes[t]); }); }, Promise.resolve())
        .then(function () { AMX.toast('Importation terminée.'); }, erreur)
        .then(function () { self.enCours = false; btn.disabled = false; fichier.disabled = false; });
    });
    this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', [
      h('p', 'Choisissez le classeur « EasyDeal_Hawkesbury_classe.xlsx » et gardez cette page ouverte pendant l\'envoi. Un nouvel import remplace l\'ancien ; il n\'ajoute pas de doubles.'),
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
        return appel({ op: 'lot', table: t, lot: d.lot, depart: i, lignes: v.slice(i, i + LOT) }, { rejouer: true }).then(function () { return suite(i + LOT); });
      };
      return suite(0);
    }).then(function (r) { self.etat = r.etat; el.textContent = AMX.fmtNombre(total) + ' lignes · importé'; }, function (x) { el.textContent = 'Échec'; throw new Error(t + ' : ' + AMX.erreurTexte(x)); });
  };

  /* ------------------------------ Consulter ------------------------------ */
  ImportHawks.prototype.volet_consulter = function () {
    var sel = h('select.saisie', { 'aria-label': 'Onglet' }, TABLES.map(function (t) { return h('option', { value: t, text: t }); })), q = h('input.saisie', { type: 'search', placeholder: 'Nom, NIV, # de stock, téléphone…', 'aria-label': 'Rechercher' }), zone = h('div'), tour = 0, statut = '';
    var actifs = h('input', { type: 'checkbox' }), filtres = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', margin: '12px 0 0' } }), puces = h('span', { style: { display: 'inline-flex', gap: '8px', flexWrap: 'wrap' } });
    filtres.appendChild(puces); filtres.appendChild(h('label.case', [actifs, h('span', ' Actifs depuis 90 jours')]));
    var STATUTS = ['Acheté à Hawkesbury', 'Acheté ailleurs', 'Actif, sans achat', 'Sans achat connu'];
    var lire = function (page) {
      var ici = ++tour; vide(zone).appendChild(h('p', 'Lecture…'));
      appel({ op: 'lire', table: sel.value, q: q.value, page: page, statut: sel.value === 'Clients' ? statut : '', actifs: sel.value === 'Clients' && actifs.checked }, { rejouer: true }).then(function (d) {
        if (ici !== tour) return; vide(zone); vide(puces);
        filtres.style.display = d.statuts ? 'flex' : 'none';
        if (d.statuts) [''].concat(STATUTS).forEach(function (s) {
          var n = s ? (d.statuts[s] || 0) : STATUTS.reduce(function (a, x) { return a + (d.statuts[x] || 0); }, 0);
          puces.appendChild(h('button.btn' + (statut === s ? '.primaire' : ''), { type: 'button', 'aria-pressed': statut === s ? 'true' : 'false', text: (s || 'Tous') + ' (' + AMX.fmtNombre(n) + ')', onclick: function () { statut = s; lire(0); } }));
        });
        if (!d.total) { zone.appendChild(h('p', d.entetes.length ? 'Aucun résultat.' : 'Cet onglet n\'est pas encore importé.')); return; }
        var fin = Math.min(d.total, (page + 1) * d.parPage);
        zone.appendChild(h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', margin: '10px 0' } }, [
          h('button.btn', { type: 'button', text: 'Précédent', disabled: page === 0, onclick: function () { lire(page - 1); } }),
          h('span', { text: AMX.fmtNombre(page * d.parPage + 1) + ' à ' + AMX.fmtNombre(fin) + ' sur ' + AMX.fmtNombre(d.total) }),
          h('button.btn', { type: 'button', text: 'Suivant', disabled: fin >= d.total, onclick: function () { lire(page + 1); } })]));
        /* Clients : le statut et les dates juste après le nom, sans faire défiler tout le tableau. */
        var ordre = d.entetes.map(function (x, i) { return i; }), avant = ['Prénom', 'Nom', 'Entreprise', 'Statut client', 'Dernier achat', 'Dernière soumission'].map(function (x) { return d.entetes.indexOf(x); });
        if (d.statuts && avant.indexOf(-1) < 0) ordre = avant.concat(ordre.filter(function (i) { return avant.indexOf(i) < 0; }));
        zone.appendChild(tableau(ordre.map(function (i) { return d.entetes[i]; }), d.lignes.map(function (r) { return ordre.map(function (i) { return r[i]; }); })));
      }, function (e) { if (ici === tour) { vide(zone).appendChild(h('p', { text: AMX.erreurTexte(e) })); } });
    };
    sel.addEventListener('change', function () { lire(0); });
    actifs.addEventListener('change', function () { lire(0); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') lire(0); });
    this.elCorps.appendChild(h('div.carte', [h('div.carte-corps', [h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } }, [sel, q, h('button.btn.primaire', { type: 'button', text: 'Chercher', onclick: function () { lire(0); } })]), filtres, zone])]));
    lire(0);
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
