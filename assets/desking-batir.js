/* Einstein Desking, 28 déc. 2026 (Maxime) : bâtir une unité neuve avec ses options et ses prix, ouvrir le desking depuis une
   évaluation, et ne jamais prendre l'échange d'un autre client sans le confirmer (prénom et nom à écrire).
   Aucun prix dans ce fichier : ils viennent du stock et des factures GM (servis par le script), ou se tapent. */
(function (racine) {
  'use strict';
  var A = racine.AMX, I = A && A.desking && A.desking.interne; if (!I || !I.Vue) return;
  var h = A.h, P0 = I.Vue.prototype, nombre = I.nombre, norm = I.norm, arg = I.arg;

  /* ------------------------------------------------------------ Le même client ? */
  function mots(t) { return norm(t).split(' ').filter(function (m) { return m && !/^(M|MR|MME|MRS|MS|MONSIEUR|MADAME)$/.test(m); }); }
  function dans(a, b) { return a.every(function (m) { return b.indexOf(m) >= 0; }); }
  /* Mêmes mots, peu importe l'ordre et les accents. Un deuxième prénom en plus passe ; un seul mot en commun ne suffit pas. */
  function memeClient(a, b) {
    var x = mots(a), y = mots(b); if (!x.length || !y.length) return false; if (x.length > y.length) { var t = x; x = y; y = t; }
    return dans(x, y) && (x.length > 1 || y.length === 1);
  }
  function autreClient(o, nom) { return !!(mots(o.client).length && mots(nom).length && !memeClient(o.client, nom)); }
  /** Appelle suite() seulement si l'échange est au même client, ou après avoir écrit le prénom et le nom de celui de la transaction. */
  function verifier(o, nom, suite, non) {
    if (!autreClient(o, nom)) { suite(false); return; }
    var i = h('input.saisie', { type: 'text', id: 'dk-confirme-nom', autocomplete: 'off', spellcheck: 'false' }), e = h('p.dk-etat.non', { role: 'alert' }), oui = false;
    var m = A.modale({ titre: 'Cet échange est à un autre client', proteger: false,
      corps: h('div', [h('p', ['Ce véhicule a été évalué pour ', h('strong', { text: nom }), '.']), h('p', ['La transaction est au nom de ', h('strong', { text: o.client }), '.']),
        h('div.champ', [h('label', { 'for': 'dk-confirme-nom', text: 'Pour le prendre quand même, écrivez le prénom et le nom du client de la transaction' }), i]), e]),
      boutons: [{ texte: 'Ne pas prendre', classe: 'primaire' }, { texte: 'Prendre cet échange', action: function (f) {
        var a = mots(i.value), b = mots(o.client);
        if (a.length < Math.min(2, b.length) || !memeClient(i.value, o.client)) { e.textContent = 'Le nom ne correspond pas à « ' + o.client + ' ».'; i.focus(); return false; }
        oui = true; f(); return false;
      } }], onFermer: function () { if (oui) suite(true); else if (non) non(); } });
    i.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); var b = m.el.querySelectorAll('.modale-pied .btn'); b[b.length - 1].click(); } });
    setTimeout(function () { i.focus(); }, 40);
  }

  /* ------------------------------------------------------------ Bâtir une unité neuve */
  var MARQUES = {
    CHEVROLET: ['Silverado 1500', 'Silverado 2500 HD', 'Silverado 3500 HD', 'Silverado EV', 'Colorado', 'Trax', 'Trailblazer', 'Equinox', 'Equinox EV', 'Blazer', 'Blazer EV', 'Traverse', 'Tahoe', 'Suburban', 'Corvette', 'Express', 'BrightDrop', 'Bolt'],
    GMC: ['Sierra 1500', 'Sierra 2500 HD', 'Sierra 3500 HD', 'Sierra EV', 'Canyon', 'Terrain', 'Acadia', 'Yukon', 'Yukon XL', 'Hummer EV', 'Savana'],
    BUICK: ['Envista', 'Encore GX', 'Envision', 'Enclave'],
    CADILLAC: ['CT5', 'XT5', 'Escalade', 'Escalade IQ', 'Lyriq', 'Optiq', 'Vistiq']
  };
  var CABINES = [['', 'Choisir'], ['CREW', 'Multiplace (crew)'], ['DOUBLE', 'Double'], ['REGULAR', 'Classique']];
  /* Référence provisoire, 17 caractères comme un NIV (le script l'exige pour sauvegarder). Le 8e est 0 : jamais Y ni 7, qui disent
     quel moteur a un camion HD. À l'écran et dans les documents on lit « À commander ». */
  function reference() { var s = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789', r = 'BATNEUF0'; for (var i = 0; i < 9; i++) r += s.charAt(Math.floor(Math.random() * s.length)); return r; }
  function marqueDe(m) { m = norm(m); return Object.keys(MARQUES).filter(function (k) { return m.indexOf(k.slice(0, 4)) === 0; })[0] || ''; }
  function optionsDe(v) { return (v && v.options) || []; }

  P0.batir = function (deja) {
    var self = this, voit = this.montants(), an = new Date().getFullYear(), src = null, codes = '', prixDu = deja ? deja.prixDu || '' : '', numOrigine = deja ? deja.modelNum || '' : '', lecture = 0;
    var opts = deja ? optionsDe(deja).map(function (x) { return { nom: x.nom, prix: String(x.prix || ''), code: x.code || '', on: true }; }) : [];
    var S = this.stock().slice().sort(function (a, b) { return (b.annee - a.annee) || [a.marque, a.modele, a.version].join(' ').localeCompare([b.marque, b.modele, b.version].join(' ')); }), G = {}, ordre = [];
    S.forEach(function (v) { var k = [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' '); if (!G[k]) { G[k] = []; ordre.push(k); } G[k].push(v); });
    var champ = function (id, lib, el, aide) { el.id = 'bt-' + id; return h('div.champ', [h('label', { 'for': 'bt-' + id, text: lib }), el, aide || null]); };
    var texte = function (val, ph, num) { return h('input.saisie', { type: 'text', autocomplete: 'off', inputmode: num ? 'decimal' : 'text', placeholder: ph || '', value: val || '' }); };
    var choix = function (l, val) { var s = h('select.saisie', l.map(function (x) { return h('option', { value: x[0], text: x[1] }); })); s.value = val || ''; return s; };
    var d = deja || {}, cab0 = /\b(CREW|DOUBLE|REGULAR)\b/.exec(norm(d.modele));
    var sDe = choix([['', 'Aucun, je remplis moi-même']].concat(ordre.map(function (k) { return [k, k]; })), '');
    var iAn = texte(d.annee || String(an + 1), '', true), sMa = choix(Object.keys(MARQUES).map(function (k) { return [k, k === 'GMC' ? k : k.charAt(0) + k.slice(1).toLowerCase()]; }), marqueDe(d.marque) || 'CHEVROLET'), iMo = texte(d.modele, 'ex. Silverado 1500'), dl = h('datalist', { id: 'bt-modeles' }), sCa = choix(CABINES, cab0 ? cab0[1] : ''), sMt = choix([['', 'Choisir'], ['V8 essence 6.6L', 'V8 6,6 L à essence'], ['Duramax diesel 6.6L', 'Duramax 6,6 L diesel']], /DURAMAX|DIESEL/.test(norm(d.moteur)) ? 'Duramax diesel 6.6L' : /V8 ESSENCE/.test(norm(d.moteur)) ? 'V8 essence 6.6L' : ''), iVe = texte(d.version, 'ex. RST'), iMt = texte(d.moteur, 'Facultatif'), iCo = texte(d.couleur, 'Facultatif');
    iMo.setAttribute('list', 'bt-modeles');
    var iBa = texte(d.base ? String(d.base) : '', 'ex. 60 000', true), iTr = texte(d.transportF ? String(d.transportF) : '', 'ex. 2 000', true), zO = h('div.bt-options'), zT = h('p.bt-total'), zS = h('p.dk-aide'), err = h('p.dk-etat.non', { role: 'alert' });
    var cCa = champ('cabine', 'Cabine', sCa), cHd = champ('moteurhd', 'Moteur', sMt), cMt = champ('moteur', 'Moteur', iMt);
    var hd = function () { return /(SILVERADO|SIERRA).*(2500|3500)/.test(norm(iMo.value)); }, camion = function () { return /SILVERADO|SIERRA/.test(norm(iMo.value)) && !/\bEV\b/.test(norm(iMo.value)); };
    var totalO = function () { return opts.reduce(function (t, x) { return t + (x.on ? nombre(x.prix) : 0); }, 0); };
    var total = function () { zT.textContent = 'Prix avec transport : ' + arg(nombre(iBa.value) + totalO() + nombre(iTr.value)); };
    var rendre = function () { cCa.hidden = !camion(); cHd.hidden = !hd(); cMt.hidden = hd(); A.vider(dl); (MARQUES[sMa.value] || []).forEach(function (m) { dl.appendChild(h('option', { value: m })); }); total(); };
    var dessinerO = function () {
      A.vider(zO);
      opts.forEach(function (x, i) {
        var c = h('input', { type: 'checkbox', 'aria-label': 'Prendre ' + (x.nom || 'cette option') }), n = texte(x.nom, 'Option'), p = texte(x.prix, 'Prix', true); c.checked = x.on; n.setAttribute('aria-label', 'Nom de l\'option'); p.setAttribute('aria-label', 'Prix de ' + (x.nom || 'l\'option')); n.maxLength = 90;
        c.addEventListener('change', function () { x.on = c.checked; total(); }); n.addEventListener('input', function () { x.nom = n.value; }); p.addEventListener('input', function () { x.prix = p.value; if (!x.on && nombre(p.value)) x.on = c.checked = true; total(); });
        zO.appendChild(h('div.bt-opt', [c, n, p, x.code ? h('span') : h('button.btn.petit', { type: 'button', text: '×', 'aria-label': 'Enlever cette option', onclick: function () { opts.splice(i, 1); dessinerO(); total(); } })]));
      });
      zO.appendChild(h('button.btn', { type: 'button', text: '+ Ajouter une option', onclick: function () { opts.push({ nom: '', prix: '', code: '', on: true }); dessinerO(); var l = zO.querySelectorAll('.bt-opt'); l[l.length - 1].querySelectorAll('input')[1].focus(); } }));
    };
    /* Les options et leur PDSF : lus sur les factures GM des véhicules du même modèle. Seul le PDSF est gardé, jamais le montant facturé. */
    var lireFactures = function (l) {
      var n = ++lecture, vues = {}, premier = null; zS.textContent = 'Lecture des options et des prix GM…';
      Promise.all(l.slice(0, 6).map(function (v) { return A.get({ factureManuf: v.vin }, { discret: true, secours: false, delai: 60000 }).then(function (r) { return { v: v, f: r && r.factures && r.factures[0] }; }, function () { return { v: v }; }); })).then(function (R) {
        if (n !== lecture || !zS.isConnected) return;
        R = R.filter(function (x) { return x.f && (x.f.options || []).length; }).sort(function (a, b) { return String(b.f.dateTr || '').localeCompare(String(a.f.dateTr || '')); });
        if (!R.length) { zS.textContent = 'Pas de facture GM pour ce modèle : le prix comprend déjà les options du véhicule copié.'; return; }
        premier = R[0]; opts = opts.filter(function (x) { return !x.code && x.nom; });
        var base = premier.f.options.filter(function (x) { return x.code && x.code === premier.f.modelNum; })[0];
        if (!base || !(Number(base.pdsf) > 1000)) { zS.textContent = 'Prix de base pas trouvé sur la facture GM : le prix comprend déjà les options du véhicule copié.'; dessinerO(); total(); return; }
        R.forEach(function (x) { x.f.options.forEach(function (y) { var p = Number(y.pdsf) || 0, k = y.code || norm(y.description); if (!k || y.code === x.f.modelNum || !p || vues[k]) return; vues[k] = 1; opts.push({ nom: String(y.description || y.code).trim(), prix: String(p), code: k, on: x === premier }); }); });
        iBa.value = String(base.pdsf); if (Number(premier.v.extra && premier.v.extra.transport)) iTr.value = String(premier.v.extra.transport); prixDu = String(premier.f.dateTr || '').slice(0, 10); codes = premier.f.modelNum; numOrigine = premier.f.modelNum;
        zS.textContent = 'Prix GM lus sur ' + (R.length > 1 ? R.length + ' factures' : 'une facture') + (prixDu ? ', la plus récente du ' + I.dateAffiche(prixDu) : '') + '. Cochez les options voulues.'; dessinerO(); total();
      });
    };
    sDe.addEventListener('change', function () {
      var l = G[sDe.value]; lecture++; opts = opts.filter(function (x) { return !x.code && x.nom; }); prixDu = ''; codes = ''; if (!l) { src = null; numOrigine = ''; zS.textContent = ''; dessinerO(); total(); return; }
      src = l[0]; var i = self.infoVehicule(src), t = I.traits(src); iAn.value = src.annee || ''; sMa.value = marqueDe(src.marque) || 'CHEVROLET'; iMo.value = src.modele || ''; iVe.value = src.version || ''; iMt.value = src.moteur || ''; numOrigine = src.modelNum || '';
      sCa.value = { crew: 'CREW', 'double': 'DOUBLE', regular: 'REGULAR' }[t.cab] || ''; sMt.value = t.diesel === 1 ? 'Duramax diesel 6.6L' : t.diesel === 0 ? 'V8 essence 6.6L' : ''; iBa.value = i.pdsf ? String(i.pdsf) : ''; iTr.value = i.transport ? String(i.transport) : ''; codes = (src.extra && src.extra.options) || '';
      zS.textContent = 'Le prix comprend déjà les options du véhicule copié.'; rendre(); dessinerO(); if (voit) lireFactures(l);
    });
    [iMo, sMa].forEach(function (x) { x.addEventListener('input', rendre); x.addEventListener('change', rendre); }); [iBa, iTr].forEach(function (x) { x.addEventListener('input', total); });
    var corps = h('div.bt', [deja ? null : champ('de', 'Partir d\'un véhicule semblable', sDe), h('div.bt-g', [champ('annee', 'Année', iAn), champ('marque', 'Marque', sMa), champ('modele', 'Modèle', iMo), cCa, champ('version', 'Version', iVe), cHd, cMt, champ('couleur', 'Couleur', iCo)]), dl,
      h('div.bt-g', [champ('base', 'PDSF de base', iBa), champ('transport', 'Transport', iTr)]), h('h3', 'Options'), zS, zO, zT, err]);
    rendre(); dessinerO();
    A.modale({ titre: deja ? 'Modifier l\'unité' : 'Bâtir une unité neuve', large: true, corps: corps, boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: deja ? 'Enregistrer' : 'Continuer', classe: 'primaire', action: function (f) {
      var base = nombre(iBa.value), tr = nombre(iTr.value), mod = iMo.value.trim(), ve = iVe.value.trim(), annee = parseInt(iAn.value, 10), refus = function (t, el) { err.textContent = t; el.focus(); return false; };
      if (!(annee > 2000 && annee < 2100)) return refus('Inscrivez l\'année.', iAn); if (!mod) return refus('Inscrivez le modèle.', iMo); if (camion() && !sCa.value) return refus('Choisissez la cabine : les programmes GM en dépendent.', sCa); if (hd() && !sMt.value) return refus('Choisissez le moteur : les programmes GM en dépendent.', sMt); if (!base) return refus('Inscrivez le PDSF de base.', iBa); if (!iTr.value.trim()) return refus('Inscrivez le transport (0 s\'il n\'y en a pas).', iTr);
      var gard = opts.filter(function (x) { return x.on && (x.nom.trim() || nombre(x.prix)); }), sansNom = gard.filter(function (x) { return !x.nom.trim(); })[0]; if (sansNom) { err.textContent = 'Nommez chaque option.'; return false; }
      if (camion()) mod = mod.replace(/\s*\b(crew|double|regular|multiplace|classique)( cab)?\b/ig, '').trim() + ' ' + sCa.value;
      var mot = hd() ? sMt.value : iMt.value.trim(); if (/essence/.test(mot)) ve = ve.replace(/\b(L5P|duramax|diesel)\b/ig, '').replace(/\s+/g, ' ').trim();
      var o2 = gard.map(function (x) { return { nom: x.nom.trim(), prix: nombre(x.prix), code: x.code }; }), t2 = o2.reduce(function (t, x) { return t + x.prix; }, 0), pd = Math.round((base + t2) * 100) / 100;
      var ref = src || deja, garde = ref && norm(ref.modele).split(' ').slice(0, 2).join(' ') === norm(mod).split(' ').slice(0, 2).join(' ') && (!camion() || !norm(numOrigine) || I.traits({ annee: annee, modele: mod, modelNum: numOrigine }).cab === I.traits({ annee: annee, modele: mod }).cab);
      var v = { vin: deja ? deja.vin : reference(), bati: true, base: base, compagnie: self.cie, annee: annee, marque: sMa.value, modele: mod, version: ve, modelNum: garde ? numOrigine : '', moteur: mot, couleur: iCo.value.trim(), stock: '', statut: 'À COMMANDER', options: o2, prixDu: prixDu, prix: Math.round((pd + tr) * 100) / 100, pdsfTotal: pd,
        extra: { pdsf: pd, transport: tr, options: (src && !o2.length && garde ? codes : o2.map(function (x) { return x.code; }).filter(Boolean).join(' ')) }, pdsfF: pd, transportF: tr, pdsfBaseF: base, approxF: false };
      f(); if (!I.traits(v).modele) A.toast('Modèle pas reconnu dans les programmes GM : vérifiez son nom.', 'attention', 7000);
      if (deja) { v.vin = reference(); } self.edVieux = null; self.prendre(v.vin, false, v); return false;
    } }] });
  };
  /* « À commander » au lieu du NIV provisoire. */
  function nivDe(v) { return v && v.bati ? 'À commander' : (v && v.vin) || ''; }
  function listeOptions(v) { var l = optionsDe(v); return l.length ? h('ul.bt-liste', l.map(function (x) { return h('li', [h('span', { text: x.nom }), h('span', { text: x.prix ? arg(x.prix) : '' })]); })) : null; }

  /* ------------------------------------------------------------ Depuis une évaluation : ?echange=NIV&client=&telephone=&km= */
  P0.arriveeEchange = function (p, brouillon) {
    var self = this, vin = String(p.echange || '').toUpperCase(), nom = String(p.client || '').trim();
    var ajouter = function () { self.chargerEvals().then(function () {
      if (self.detruit || self.o.echanges.some(function (x) { return x.vin === vin; })) return;
      var e = self.evalsConnues()[vin]; if (e && !e.client) e.client = nom;
      if (e) { if (!nombre(e.km)) e.km = p.km || ''; self.poserEchange(e); return; }
      A.get({ decoder: vin }, { secours: false, delai: 30000 }).then(function (d) { return d || {}; }, function () { return {}; }).then(function (d) { if (!self.detruit) self.poserEchange({ vin: vin, annee: d.annee, marque: d.marque, modele: d.modele, km: p.km || '', client: nom }); });
    }); };
    var neuve = function () { self.v = null; self.remiseAZero(); self.o.client = nom; self.o.telephone = String(p.telephone || ''); self.edMode = 'transaction'; self.edClientOk = !!nom; self.edVieux = null; self.onglet = 'transaction'; self.partie = 'prix'; self.tout(); ajouter(); };
    var chercher = function () {
      if (!nom) { neuve(); return; }
      self.lireSauvees({}).then(function (l) { return (l || []).filter(function (x) { return x.etape !== 'perdu' && memeClient(x.client, nom); }); }, function () { return []; }).then(function (l) {
        if (self.detruit) return; if (!l.length) { neuve(); return; }
        var fait = false, z = h('div.bt-dossiers', l.slice(0, 5).map(function (x) { return h('button.btn', { type: 'button', text: [x.client, x.vehicule].filter(Boolean).join(', '), onclick: function () { fait = true; m.fermer(); self.lireSauvees({ id: x.id, leger: '' }).then(function (r) { var y = r.filter(function (q) { return q.id === x.id; })[0]; if (!y || self.detruit) return; Promise.resolve(self.chargerSauvee(y)).then(ajouter); }, function (er) { A.toast(A.erreurTexte ? A.erreurTexte(er) : er.message, 'erreur'); }); } }); }));
        var m = A.modale({ titre: nom + ' a déjà un dossier', proteger: false, corps: h('div', [h('p', 'Ouvrir son dossier et y ajouter l\'échange :'), z]), boutons: [{ texte: 'Nouvelle transaction' }], onFermer: function () { if (!fait) neuve(); } });
      });
    };
    if (!brouillon) { chercher(); return; }
    var bc = String((brouillon.o || {}).client || '').trim();
    if (!bc || !nom || memeClient(bc, nom)) { this.onglet = 'transaction'; this.reprendre(brouillon); if (!bc) this.o.client = nom; if (!this.o.telephone && p.telephone) this.o.telephone = String(p.telephone); ajouter(); return; }
    if (JSON.stringify(brouillon.o) === brouillon.gardee) { chercher(); return; }
    var pris = false; A.modale({ titre: 'Transaction de ' + bc + ' encore ouverte', proteger: false, corps: h('p', 'Ses derniers changements ne sont pas sauvegardés.'), boutons: [{ texte: 'Commencer pour ' + (nom || 'ce client'), action: function (f) { pris = true; f(); chercher(); return false; } }, { texte: 'Garder celle de ' + bc, classe: 'primaire' }], onFermer: function () { if (!pris) { self.onglet = 'transaction'; self.reprendre(brouillon); } } });
  };

  /* ------------------------------------------------------------ Évaluer un échange, même sans le NIV sous la main au départ */
  P0.nouvelEchange = function (x) {
    var self = this, o = this.o, i = h('input.saisie', { type: 'text', id: 'bt-niv', maxlength: 17, autocomplete: 'off', spellcheck: 'false', placeholder: '17 caractères' }), k = h('input.saisie', { type: 'text', id: 'bt-km', inputmode: 'numeric', value: (x && x.km) || '' }), e = h('p.dk-etat.non', { role: 'alert' });
    A.modale({ titre: 'Évaluer l\'échange' + (o.client ? ' de ' + o.client : ''), proteger: false, corps: h('div.bt', [h('div.champ', [h('label', { 'for': 'bt-niv', text: 'NIV de l\'échange' }), i]), h('div.champ', [h('label', { 'for': 'bt-km', text: 'Kilométrage' }), k]), e]), boutons: [{ texte: 'Annuler' }, { texte: 'Continuer', classe: 'primaire', action: function (f) {
      var vin = i.value.trim().toUpperCase(), c; if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) { e.textContent = 'Le NIV a 17 caractères.'; i.focus(); return false; }
      if (o.echanges.some(function (y) { return y !== x && y.vin === vin; })) { e.textContent = 'Cet échange est déjà dans la transaction.'; return false; }
      c = self.evalsConnues()[vin]; f();
      verifier(o, c && c.client, function (ok) {
        var y = x; if (!y) { y = { vin: '', annee: '', marque: '', modele: '', km: '', valeur: '', evalue: 0, marchand: 0, solde: '', etat: '' }; o.echanges.push(y); }
        y.vin = vin; y.km = k.value.trim() || y.km || (c && c.km) || ''; y.client = (c && c.client) || ''; y.confirme = ok ? o.client : ''; if (c) ['annee', 'marque', 'modele'].forEach(function (q) { if (c[q]) y[q] = c[q]; });
        var ouvrir = function () { self.majEchanges(); self.tout(); if (c && y.evalue && !y.expiree) return; self.faireEvaluer(y); };
        if (c) { ouvrir(); return; }
        A.get({ decoder: vin }, { secours: false, delai: 30000 }).then(function (d) { ['annee', 'marque', 'modele'].forEach(function (q) { if (d && d[q]) y[q] = d[q]; }); }, function () {}).then(function () { if (!self.detruit) ouvrir(); });
      }); return false;
    } }] }); setTimeout(function () { i.focus(); }, 40);
  };
  /* La direction évalue sur place ; le représentant envoie la demande. */
  P0.faireEvaluer = function (x) {
    if (!this.portail && A.voitEvaluations && A.voitEvaluations()) { this.evaluerIci(x); return; }
    if (A.evalDemandes) A.evalDemandes.demander({ compagnie: this.cie, vin: x.vin, km: String(x.km || ''), client: this.o.client, telephone: this.o.telephone, vehicule: [x.annee, x.marque, x.modele].filter(Boolean).join(' ') });
  };

  I.memeClient = memeClient; I.autreClient = autreClient; I.verifierClient = verifier; I.nivDe = nivDe; I.listeOptions = listeOptions;

  if (!document.getElementById('css-desking-batir')) { var s = document.createElement('style'); s.id = 'css-desking-batir'; s.textContent = [
    '.bt{display:grid;gap:14px}.bt h3{margin:6px 0 0;font-size:16px}.bt .champ[hidden]{display:none!important}.bt .saisie{width:100%;min-height:44px;font-size:16px}',
    '.bt-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}',
    '.bt-options{display:grid;gap:8px;justify-items:start}.bt-opt{display:grid;grid-template-columns:24px minmax(0,1fr) 120px 40px;gap:10px;align-items:center;width:100%}.bt-opt input[type=checkbox]{width:22px;height:22px}',
    '.bt-total{margin:0;font-size:20px;font-weight:700}.bt-liste{list-style:none;margin:10px 0;padding:0;max-width:560px}.bt-liste li{display:flex;justify-content:space-between;gap:14px;padding:7px 0;border-bottom:1px solid var(--ligne)}',
    '.bt-dossiers{display:grid;gap:8px;margin-top:10px}.bt-dossiers .btn{justify-content:flex-start;white-space:normal;text-align:left;min-height:44px}',
    '.bt-negocie{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.bt-negocie h2{margin:0}',
    '@media(max-width:560px){.bt-opt{grid-template-columns:24px minmax(0,1fr) 92px 36px;gap:6px}}'
  ].join('\n'); document.head.appendChild(s); }
}(this));
