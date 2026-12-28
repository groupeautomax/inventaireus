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

  /* À la main : seulement si GM Canada ne répond pas, ou pour une unité bâtie avant la v731. */
  P0.batirMain = function (deja) {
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
  /* ------------------------------------------------------------ Bâtir avec le configurateur de GM Canada (28 déc. 2026, v731)
     GM donne lui-même le prix, ce qui est compris, ce qui s'ajoute et ce qui ne va pas ensemble : on n'invente aucune règle et on ne
     garde aucun prix ici. Les changements d'option passent par le script (gs/DeskingGm.gs) : GM les refuse d'un navigateur. Un prix que GM ne publie pas se tape (lu dans Global Connect). Rien sur le client ne part chez GM. */
  var HOTES = { CHEVROLET: 'www.chevrolet.ca', GMC: 'www.gmccanada.ca', BUICK: 'www.buick.ca', CADILLAC: 'www.cadillaccanada.ca' };
  var CATALOGUE = {
    CHEVROLET: [['Silverado 1500', 'silverado-1500'], ['Silverado 2500 HD', 'silverado-2500hd'], ['Silverado 3500 HD', 'silverado-3500hd'], ['Silverado EV', 'silverado-ev'], ['Colorado', 'colorado'], ['Trax', 'trax'], ['Trailblazer', 'trailblazer'], ['Equinox', 'equinox'], ['Equinox EV', 'equinox-ev'], ['Blazer', 'blazer'], ['Blazer EV', 'blazer-ev'], ['Traverse', 'traverse'], ['Tahoe', 'tahoe'], ['Suburban', 'suburban'], ['Bolt', 'bolt'], ['Corvette', 'corvette'], ['Corvette Grand Sport', 'corvette', 'corvette-gs'], ['Corvette Grand Sport X', 'corvette', 'corvette-gsx'], ['Corvette E-Ray', 'corvette', 'corvette-eray'], ['Corvette Z06', 'corvette', 'corvette-z06'], ['Corvette ZR1', 'corvette', 'corvette-zr1'], ['Corvette ZR1X', 'corvette', 'corvette-zr1x'], ['Express fourgon', 'express-cargo'], ['Express passagers', 'express-passenger']],
    GMC: [['Sierra 1500', 'sierra-1500'], ['Sierra 2500 HD', 'sierra-2500hd'], ['Sierra 3500 HD', 'sierra-3500hd'], ['Sierra EV', 'sierra-ev'], ['Canyon', 'canyon'], ['Terrain', 'terrain'], ['Acadia', 'acadia'], ['Yukon', 'yukon'], ['Yukon XL', 'yukon-xl'], ['Hummer EV camion', 'hummer'], ['Hummer EV VUS', 'hummersuv'], ['Savana fourgon', 'savana-cargo'], ['Savana passagers', 'savana-passenger']],
    BUICK: [['Envista', 'envista'], ['Encore GX', 'encore-gx'], ['Envision', 'envision'], ['Enclave', 'enclave']],
    CADILLAC: [['CT4', 'ct4'], ['CT4-V', 'ct4v'], ['CT5', 'ct5'], ['CT5-V', 'ct5v'], ['XT5', 'xt5'], ['Escalade', 'escalade'], ['Escalade ESV', 'escalade-esv'], ['Escalade IQ', 'escalade-iq'], ['Escalade IQL', 'escalade-iql'], ['Lyriq', 'lyriq'], ['Optiq', 'optiq'], ['Vistiq', 'vistiq']]
  };
  var PRIS = { SELECTED: 1, INCLUDED: 1, REQUIRED: 1, UPGRADED: 1 }, MATRICES = {};
  /* Un seul choix par groupe : liste déroulante. Le reste : cases à cocher. */
  var UNIQUES = { 'exterior.color': 'Couleur extérieure', wheels: 'Roues', 'interior.color': 'Intérieur', 'seat.type': 'Sièges' };
  function propre(t) { return String(t || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
  function nomGm(o) { var t = propre(o.primaryName || o.description || o.code).replace(/^(APL|OPL)\s*,\s*/i, ''); return t.charAt(0).toUpperCase() + t.slice(1); }
  function prixGm(o) { var a = o.msrpDisplay && o.msrpDisplay.amount; return a && typeof a.value === 'number' ? a.value : 0; }
  function inconnuGm(o) { return o.priceState !== 'Actual' && !(o.msrpDisplay && o.msrpDisplay.amount) && o.selectionState !== 'INCLUDED'; }
  function valeur(x) { return x && typeof x.value === 'number' ? x.value : null; }
  function appelGm(hote, chemin) {
    var c = typeof AbortController === 'function' ? new AbortController() : null, m = c && setTimeout(function () { c.abort(); }, 25000);
    var o = { credentials: 'omit', referrerPolicy: 'no-referrer' }; if (c) o.signal = c.signal;
    return fetch('https://' + hote + '/byo-vc/api/v3/' + chemin, o).then(function (r) { if (!r.ok) { var e = new Error('GM ' + r.status); e.absent = r.status === 422 || r.status === 404; throw e; } return r.json(); }).then(function (d) { clearTimeout(m); return d; }, function (e) { clearTimeout(m); throw e; });
  }
  /* Les options d'une configuration, rangées par groupe, dans l'ordre de GM. */
  function groupesGm(c, moteurs) {
    var m = c.modelMatrix || {}, L = [], vu = {}, aj = function (cle, titre, l, un) { l = (l || []).filter(function (o) { if (!o || !o.code || vu[o.code]) return false; vu[o.code] = 1; return true; }); if (l.length) L.push({ cle: cle, titre: titre, unique: un, l: l }); };
    var ok = function (o) { return PRIS[o.selectionState] || !o.conflict; };
    aj('moteur', 'Moteur', (m.engines || []).filter(function (o) { return PRIS[o.selectionState] || (moteurs.length ? moteurs.indexOf(o.code) >= 0 : !o.conflict); }), true); aj('boite', 'Transmission', (m.transmissions || []).filter(ok), true); aj('pont', 'Rapport de pont', (m.axleRatios || []).filter(ok), true);
    ['engines', 'transmissions', 'axleRatios'].forEach(function (k) { (m[k] || []).forEach(function (o) { vu[o.code] = 1; }); });
    /* Une pièce sans prix qui ne vient qu'avec un groupe n'est pas offerte seule : on la voit quand son groupe est pris. */
    var seule = function (o) { return PRIS[o.selectionState] || prixGm(o) || o.priceState !== 'Actual' || !o.packageContentOnly; };
    ((c.config || {}).steps || []).forEach(function (s) { var cats = (s.categories || []).slice(); (s.tabs || []).forEach(function (t) { cats = cats.concat(t.categories || []); }); cats.forEach(function (g) { aj(g.key, UNIQUES[g.key] || propre(g.label), (g.options || []).concat(g.dealerInstalledAccessories || []).filter(UNIQUES[g.key] ? Boolean : seule), !!UNIQUES[g.key]); }); });
    return L;
  }
  /** L'image que GM dessine pour cette configuration : couleur, roues, marchepieds, toit… Jamais une image approchante. */
  function imageGm(c) { var u = String(((c.config || {}).saved || {}).cgiImageUrl || '').replace(/gmds\d+\.jpg&v=deg\d+&/, 'gmds2.jpg&v=deg01&').replace('&removeCat=&', '&'); return /^https:\/\/cgi\.(chevrolet|gmc|buick|cadillac)\.com\/mmgprod-us\/dynres\/prove\/image\.gen\?i=\d{4}\/[\w-]+\/[\w-]+\/\w+gmds2\.jpg&v=deg01&std=true&country=US&BYO=true&background=[0-9A-F]{6}$/.test(u) ? u : ''; }
  function styleGm(c) { return (((c.modelMatrix || {}).styles) || []).filter(function (x) { return x.styleId === c.config.styleId; })[0] || {}; }
  /** Le prix d'une configuration. mains : prix tapés des options que GM ne publie pas. ok = false tant qu'un prix manque ou ne balance pas.
      Dès qu'une option prise n'a pas de prix publié, GM renvoie un prix de base à 0. Et ce prix de base peut changer avec le moteur :
      bases garde celui que GM a donné pour la même version et le même moteur. Sans lui, on refuse au lieu de deviner. */
  function chiffrerGm(c, groupes, mains, bases) {
    bases = bases || {};
    var p = ((c.config || {}).summary || {}).prices || {}, base = valeur(p.standardVehiclePrice), tot = valeur(p.vehicleOptionsTotal), tr = valeur(p.destination), clim = valeur(p.acTax) || 0, opts = [], somme = 0, main = 0, manque = [], inconnu = false;
    groupes.forEach(function (g) { g.l.forEach(function (o) {
      if (!PRIS[o.selectionState]) return; var x = prixGm(o); if (o.priceState !== 'Actual') inconnu = true;
      if (inconnuGm(o)) { var t = mains[o.code]; if (t === undefined || String(t).trim() === '' || !/\d/.test(String(t))) manque.push(o); else { x = nombre(t); main += x; opts.push({ nom: nomGm(o), prix: x, code: o.code, main: true }); } return; }
      somme += x; if (x) opts.push({ nom: nomGm(o), prix: x, code: o.code });
    }); });
    if (clim) opts.push({ nom: 'Frais de climatisation', prix: clim, code: '' });
    var cle = c.config.styleId + '|' + (((c.modelMatrix || {}).engines || []).filter(function (o) { return PRIS[o.selectionState]; }).map(function (o) { return o.code; })[0] || '');
    if (!inconnu && base > 1000) bases[cle] = base; else base = inconnu && bases[cle] || null;
    var balance = base !== null && tr !== null && (inconnu || (tot !== null && Math.abs(tot - base - somme) < 0.5));
    return { base: base, sansBase: base === null && inconnu, transport: tr, options: opts, pdsf: base === null ? 0 : Math.round((base + somme + main + clim) * 100) / 100, manque: manque, balance: balance, ok: balance && !manque.length };
  }

  /* GM refuse les serveurs de Google (403) : aucun changement d'option possible par le script. À remettre à true seulement avec un relais que GM accepte. */
  var RELAIS_GM = false;
  P0.batir = function (deja) {
    if (!RELAIS_GM || (deja && !deja.gm)) { this.batirMain(deja); return; }
    var self = this, postal = this.cie === 'HAWKS' ? 'K6A1A1' : 'J0L2L0', G = deja ? deja.gm : null, mains = Object.assign({}, (G && G.prix) || {}), mat = null, conf = null, groupes = [], attente = null, info = '', cherche = '', lecture = 0, occupe = false, panne = false, filtreAn = {}, bases = {};
    var sel = function (id) { return h('select.saisie', { id: 'bt-' + id }); }, champ = function (id, lib, el) { return h('div.champ', [h('label', { 'for': 'bt-' + id, text: lib }), el]); };
    var emplir = function (s, l, val) { A.vider(s); l.forEach(function (x) { s.appendChild(h('option', { value: String(x[0]), text: x[1] })); }); if (val !== undefined && l.some(function (x) { return String(x[0]) === String(val); })) s.value = String(val); };
    var sMa = sel('marque'), sMo = sel('modele'), sAn = sel('annee'), sCa = sel('carrosserie'), sRo = sel('roues'), sVe = sel('version'), cCa = champ('carrosserie', 'Cabine et caisse', sCa), cRo = champ('roues', 'Roues motrices', sRo), cVe = champ('version', 'Version', sVe), cAn = champ('annee', 'Année', sAn);
    var zC = h('div.bt-config'), im = h('img.bt-image', { alt: 'Le véhicule avec la couleur et les options choisies', hidden: true, onerror: function () { im.hidden = true; } }), zS = h('p.dk-aide', { role: 'status' }), zA = h('div.bt-avis', { role: 'alert' }), zT = h('div.bt-pied'), err = h('p.dk-etat.non', { role: 'alert' }), corps = h('div.bt', [h('div.bt-g', [champ('marque', 'Marque', sMa), champ('modele', 'Modèle', sMo), cAn, cCa, cRo, cVe]), zS, zC, h('div.bt-bas', [zA, h('div.bt-fin', [im, zT]), err])]);
    var fiche = function () { return CATALOGUE[sMa.value][Number(sMo.value) || 0]; }, hote = function () { return HOTES[sMa.value]; };
    var chemin = function (an) { var f = fiche(); return ['fr/CA', sMa.value.toLowerCase(), f[1], an || sAn.value, f[2] || f[1]].join('/'); };
    var bloquer = function (oui) { occupe = oui; [].forEach.call(corps.querySelectorAll('.bt-config input, .bt-config select'), function (x) { x.disabled = oui || x.getAttribute('data-fixe') === '1'; }); corps.setAttribute('aria-busy', String(oui)); };
    var echec = function (e) { panne = true; conf = null; bloquer(false); A.vider(zC); A.vider(zT); zS.textContent = ''; A.vider(zA); zA.appendChild(h('p', 'GM Canada ne répond pas. Réessayez dans un instant.')); zA.appendChild(h('div.bt-choix', [h('button.btn.primaire', { type: 'button', text: 'Réessayer', onclick: function () { lireAnnees(sAn.value); } }), h('button.btn', { type: 'button', text: 'Remplir à la main', onclick: function () { fen.fermer(); self.batirMain(deja); } })])); };
    var viderTout = function () { conf = null; attente = null; info = ''; panne = false; A.vider(zC); A.vider(zA); A.vider(zT); err.textContent = ''; };

    /* 1. Les années que GM offre pour ce modèle, puis cabine, roues motrices et version. */
    var lireAnnees = function (veut) {
      var n = ++lecture, a = new Date().getFullYear(), f = fiche(), k = sMa.value + '|' + sMo.value; viderTout(); mat = null; [cAn, cCa, cRo, cVe].forEach(function (x) { x.hidden = true; }); zS.textContent = 'Lecture chez GM Canada…';
      Promise.all([a - 1, a, a + 1, a + 2].map(function (an) { var c = chemin(an), m = hote() + c; if (MATRICES[m]) return Promise.resolve([an, MATRICES[m]]); return appelGm(hote(), 'trim-matrix/' + c + '?postalCode=' + postal).then(function (d) { if (!d || !(d.options || []).length) return null; MATRICES[m] = d; return [an, d]; }, function (e) { if (e.absent) return null; return 'panne'; }); })).then(function (L) {
        if (n !== lecture || !corps.isConnected) return; var ok = L.filter(function (x) { return x && x !== 'panne'; }); if (!ok.length) { if (L.indexOf('panne') >= 0) echec(); else { zS.textContent = 'GM Canada n\'offre plus le ' + f[0] + ' sur son site.'; } return; }
        filtreAn = {}; ok.forEach(function (x) { filtreAn[x[0]] = x[1]; }); emplir(sAn, ok.map(function (x) { return [x[0], String(x[0])]; }).reverse(), veut || ok[ok.length - 1][0]); cAn.hidden = false; prendreAnnee();
      });
    };
    var prendreAnnee = function (id) {
      mat = filtreAn[sAn.value]; var o = id && mat.options.filter(function (x) { return x.styleId === id; })[0], L = (mat.bodyTypes || []).filter(function (b) { return mat.options.some(function (x) { return x.bodyTypeId === b.id; }); });
      var crew = L.filter(function (b) { return /multiplace/i.test(b.description || '') && /courte|standard/i.test(b.description || ''); })[0];
      emplir(sCa, L.map(function (b) { return [b.id, propre(b.description) || 'De série']; }), o ? o.bodyTypeId : crew ? crew.id : undefined); cCa.hidden = L.length < 2; prendreCarrosserie(o);
    };
    var prendreCarrosserie = function (o) {
      var L = []; mat.options.forEach(function (x) { if (String(x.bodyTypeId) === sCa.value && L.indexOf(x.driveType) < 0) L.push(x.driveType); }); var veut = o ? o.driveType : L.indexOf(sRo.value) >= 0 ? sRo.value : L.indexOf('4RM') >= 0 ? '4RM' : L.indexOf('TI') >= 0 ? 'TI' : L[0];
      emplir(sRo, L.map(function (x) { return [x, { '4RM': '4 roues motrices', '2RM': '2 roues motrices', TI: 'Intégrale (TI)', TA: 'Traction avant', PA: 'Propulsion arrière' }[x] || x]; }), veut); cRo.hidden = L.length < 2; prendreRoues(o);
    };
    var styles = function () { var V = {}; mat.options.forEach(function (x) { if (String(x.bodyTypeId) !== sCa.value || x.driveType !== sRo.value) return; var p = valeur((x.msrp || {}).amount) || 0, y = V[x.styleId]; if (!y) V[x.styleId] = { id: x.styleId, nom: propre(x.trimName), p: p, peg: x.mmcPeg }; else if (p && (!y.p || p < y.p)) y.p = p; }); return Object.keys(V).map(function (k) { return V[k]; }).sort(function (a, b) { return a.p - b.p; }); };
    var prendreRoues = function (o) {
      var avant = sVe.selectedOptions && sVe.selectedOptions[0] ? sVe.selectedOptions[0].textContent : '', L = styles(), meme = L.filter(function (x) { return x.nom === avant; })[0];
      emplir(sVe, [['', 'Choisir la version']].concat(L.map(function (x) { return [x.id, x.nom]; })), o ? o.styleId : meme ? meme.id : L.length === 1 ? L[0].id : ''); cVe.hidden = false; lireStyle(!!o);
    };

    /* 2. La configuration de départ de GM pour cette version ; en modification, les choix gardés sont refaits un par un. */
    var lireStyle = function (refaire) {
      viderTout(); bloquer(false); var n = ++lecture; if (!sVe.value) { zS.textContent = 'Choisissez la version pour voir ses options.'; return; } if (!refaire) mains = {}; zS.textContent = 'Lecture des options et des prix chez GM Canada…';
      var tous = function (d) { return d && G.codes.every(function (x) { return d.config.selected.indexOf(x) >= 0; }) && d.config.selected.filter(function (x) { return x.charAt(0) !== '-'; }).length === G.codes.length; };
      /* Reprise d'un coup : redemander le moteur déjà pris ne change rien, et GM renvoie la configuration avec ses prix d'aujourd'hui. */
      if (refaire && G && G.ss && G.moteur) { basculer({ config: { styleId: G.id, ss: G.ss } }, G.moteur).then(function (d) { return tous(d) && !choixDe(d).length ? d : null; }, function () { return null; }).then(function (d) { if (n !== lecture || !corps.isConnected) return; if (d) { poser(d); return; } depart(n, refaire); }); return; }
      depart(n, refaire);
    };
    var depart = function (n, refaire) {
      appelGm(hote(), 'fully-configured/' + chemin() + '/' + postal + '?styleId=' + sVe.value).then(function (d) {
        if (n !== lecture || !corps.isConnected) return; if (!d || !d.config || !d.config.ss) { echec(); return; }
        if (!refaire || !G) { poser(d); return; } rejouer(d, G.codes.slice(), n);
      }, function () { if (n === lecture && corps.isConnected) echec(); });
    };
    var basculer = function (c, code) { return A.get({ desking: 'gm', marque: sMa.value, chemin: chemin().split('/').slice(3).join('/'), style: c.config.styleId, rpo: code, ss: c.config.ss, postal: postal }, { discret: true, secours: false, delai: 45000 }).then(function (d) { if (!d || !d.ok || !d.gm) throw new Error('GM'); return d.gm; }); };
    var choixDe = function (d) { return ((d.config.toggleCheck || {}).userChoiceOptions) || []; };
    var rejouer = function (d, codes, n) {
      var suite = codes.filter(function (x) { return d.config.selected.indexOf(x) < 0; }), tente = {}, pas = function () {
        if (n !== lecture || !corps.isConnected) return; var r = suite.filter(function (x) { return !tente[x] && d.config.selected.indexOf(x) < 0; })[0];
        if (!r) { var perdus = codes.filter(function (x) { return d.config.selected.indexOf(x) < 0; }); if (perdus.length) info = 'GM a changé son offre : revérifiez les options avant d\'enregistrer.'; poser(d); return; }
        tente[r] = 1; basculer(d, r).then(function (x) { var ch = choixDe(x); if (!ch.length) return x; var c = ch.filter(function (y) { return codes.indexOf(y.code) >= 0; })[0]; if (!c) return d; return basculer(x, c.code).then(function (y) { return choixDe(y).length ? d : y; }); }).then(function (x) { d = x; pas(); }, function () { if (n === lecture) echec(); });
      }; pas();
    };
    var poser = function (d) {
      if (G && G.base && G.collant && (valeur(styleGm(d).baseMsrp) === G.collant) && d.config.styleId === G.id) { var k = G.id + '|' + (G.moteur || ''); if (!bases[k]) bases[k] = G.base; }
      conf = d; attente = null; if (d.config.styleId && String(d.config.styleId) !== sVe.value) { var o = mat.options.filter(function (x) { return x.styleId === d.config.styleId; })[0]; if (o) { emplir(sCa, [].map.call(sCa.options, function (x) { return [x.value, x.textContent]; }), o.bodyTypeId); sRo.value = o.driveType; emplir(sVe, styles().map(function (x) { return [x.id, x.nom]; }), o.styleId); } } dessiner(); };

    /* 3. Un choix : GM répond ce qui s'ajoute, ce qui s'enlève, ou demande de trancher. Rien n'est gardé sans accord. */
    var detail = function (l, signe) { return l.map(function (o) { var p = prixGm(o); return nomGm(o) + (p ? ' (' + signe + ' ' + arg(p) + ')' : ''); }).join(', '); };
    var changer = function (code, depuis) {
      if (occupe || !conf) return; var n = lecture, avant = conf; info = ''; err.textContent = ''; bloquer(true); zS.textContent = 'GM vérifie ce choix…';
      basculer(depuis || conf, code).then(function (d) {
        if (n !== lecture || !corps.isConnected) return; bloquer(false); var t = d.config.toggleCheck || {}, vrai = function (o) { return o && o.code && o.code.charAt(0) !== '-'; }, ch = choixDe(d).filter(vrai), plus = (t.added || []).filter(vrai), moins = (t.deleted || []).filter(vrai);
        if (ch.length) { attente = { choix: ch, d: d }; dessiner(); return; }
        /* La même pièce sous un autre code (transmission selon le moteur) : rien à annoncer. */
        var jumelle = function (l) { return function (o) { return prixGm(o) || inconnuGm(o) || !l.some(function (y) { return nomGm(y) === nomGm(o); }); }; }, plus0 = plus; plus = plus.filter(jumelle(moins)); moins = moins.filter(jumelle(plus0));
        if (t.status === 'INVALID_OPTION') { dessiner(); err.textContent = 'GM n\'offre pas ce choix avec cette version.'; return; }
        if (!plus.length && !moins.length) { poser(d); return; }
        if (!plus.concat(moins).some(function (o) { return prixGm(o) || inconnuGm(o); }) && !moins.length) { info = 'Ajouté avec ce choix : ' + detail(plus, '+') + '.'; poser(d); return; }
        attente = { plus: plus, moins: moins, d: d }; dessiner();
      }, function () { if (n !== lecture || !corps.isConnected) return; bloquer(false); conf = avant; dessiner(); err.textContent = 'GM n\'a pas répondu : ce choix n\'a pas été fait. Réessayez.'; });
    };
    var ligneOption = function (o) {
      var pris = !!PRIS[o.selectionState], fixe = o.selectionState === 'INCLUDED' || o.selectionState === 'REQUIRED', nonva = o.selectionState === 'EXCLUDED', id = 'bt-o-' + o.code, c = h('input', { type: 'checkbox', id: id }); c.checked = pris; if (fixe) { c.disabled = true; c.setAttribute('data-fixe', '1'); }
      c.addEventListener('change', function () { c.checked = pris; changer(o.code); });
      var note = o.selectionState === 'INCLUDED' ? 'Compris' : o.selectionState === 'REQUIRED' ? 'Exigé par un autre choix' : nonva ? 'Ne va pas avec vos choix' : '', prix = inconnuGm(o) ? 'Prix non publié' : prixGm(o) ? arg(prixGm(o)) : '0 $', l = h('div.bt-gm' + (nonva ? '.nonva' : ''), [c, h('label', { 'for': id }, [h('span', { text: nomGm(o) }), note ? h('small', { text: note }) : null]), h('b', { text: o.selectionState === 'INCLUDED' ? '' : prix })]);
      if (pris && inconnuGm(o)) { var i = h('input.saisie', { type: 'text', inputmode: 'decimal', id: 'bt-p-' + o.code, value: mains[o.code] || '', placeholder: 'PDSF lu dans Global Connect', 'aria-label': 'PDSF de ' + nomGm(o) }); i.addEventListener('input', function () { mains[o.code] = i.value; pied(); }); l.appendChild(i); }
      return l;
    };
    var listeUnique = function (g) {
      var id = 'bt-u-' + g.cle.replace(/\W/g, '-'), a = g.l.filter(function (o) { return PRIS[o.selectionState]; })[0], s = h('select.saisie', { id: id }, (a ? [] : [h('option', { value: '', text: 'Choisir' })]).concat(g.l.map(function (o) { var p = prixGm(o); return h('option', { value: o.code, text: nomGm(o) + (inconnuGm(o) ? ', prix non publié' : p ? ', ' + arg(p) : '') + (o.selectionState === 'EXCLUDED' ? ' (change d\'autres choix)' : '') }); }))); s.value = a ? a.code : '';
      s.addEventListener('change', function () { var c = s.value; s.value = a ? a.code : ''; if (c) changer(c); }); var z = h('div.champ', [h('label', { 'for': id, text: g.titre }), s]);
      if (a && inconnuGm(a)) { var i = h('input.saisie', { type: 'text', inputmode: 'decimal', value: mains[a.code] || '', placeholder: 'PDSF lu dans Global Connect', 'aria-label': 'PDSF de ' + nomGm(a) }); i.addEventListener('input', function () { mains[a.code] = i.value; pied(); }); z.appendChild(i); } return z;
    };
    var filtrer = function () { var q = norm(cherche).split(' ').filter(Boolean); [].forEach.call(zC.querySelectorAll('.bt-gm'), function (l) { var t = norm(l.textContent); l.hidden = !q.every(function (m) { return t.indexOf(m) >= 0; }); }); [].forEach.call(zC.querySelectorAll('.bt-cat'), function (g) { g.hidden = !g.querySelector('.bt-gm:not([hidden])'); }); };
    var dessiner = function () {
      var act = document.activeElement && corps.contains(document.activeElement) ? document.activeElement.id : '', def = corps.parentNode, haut = []; while (def && def !== document.body) { haut.push([def, def.scrollTop]); def = def.parentNode; }
      var o0 = mat.options.filter(function (x) { return x.styleId === conf.config.styleId; }); groupes = groupesGm(conf, o0.map(function (x) { return x.engine; }).filter(Boolean)); A.vider(zC); zS.textContent = info || 'Prix de GM Canada, lus maintenant.';
      zC.appendChild(h('div.bt-g', groupes.filter(function (g) { return g.unique && !(g.cle === 'moteur' && g.l.length === 1 && /^aucun moteur/i.test(nomGm(g.l[0]))); }).map(listeUnique)));
      var C = groupes.filter(function (g) { return !g.unique; }), nb = C.reduce(function (t, g) { return t + g.l.length; }, 0);
      if (nb > 8) { var q = h('input.saisie', { type: 'search', id: 'bt-cherche', placeholder: 'Chercher une option', 'aria-label': 'Chercher une option', value: cherche }); q.addEventListener('input', function () { cherche = q.value; filtrer(); }); zC.appendChild(q); }
      C.forEach(function (g) { if (g.l.length) zC.appendChild(h('div.bt-cat', [h('h3', { text: g.titre })].concat(g.l.map(ligneOption)))); }); if (cherche) filtrer();
      avis(); pied(); haut.forEach(function (x) { x[0].scrollTop = x[1]; }); if (attente) { bloquer(true); occupe = false; var p = zA.querySelector('button'); if (p) p.focus({ preventScroll: true }); } else if (act) { var e = document.getElementById(act); if (e) e.focus({ preventScroll: true }); }
    };
    var avis = function () {
      A.vider(zA); if (!attente) return; var a = attente, garder = h('button.btn', { type: 'button', text: 'Garder comme avant', onclick: function () { attente = null; dessiner(); } });
      if (a.choix) { zA.appendChild(h('p', [h('strong', 'GM demande de choisir pour que ça aille ensemble :')])); zA.appendChild(h('div.bt-choix', a.choix.map(function (o) { var p = prixGm(o); return h('button.btn', { type: 'button', text: nomGm(o) + (p ? ', ' + arg(p) : ''), onclick: function () { attente = null; bloquer(false); changer(o.code, a.d); } }); }).concat([garder]))); return; }
      if (a.moins.length) zA.appendChild(h('p', [h('strong', 'Ne va pas avec ce choix, sera enlevé : '), detail(a.moins, '−') + '.'])); if (a.plus.length) zA.appendChild(h('p', [h('strong', 'Obligatoire avec ce choix, sera ajouté : '), detail(a.plus, '+') + '.']));
      var x = chiffrerGm(a.d, groupesGm(a.d, []), mains, bases), y = chiffrerGm(conf, groupes, mains, bases); if (x.balance && y.balance) zA.appendChild(h('p', 'Le PDSF passe de ' + arg(y.pdsf) + ' à ' + arg(x.pdsf) + '.'));
      zA.appendChild(h('div.bt-choix', [h('button.btn.primaire', { type: 'button', text: 'Accepter', onclick: function () { bloquer(false); poser(a.d); } }), garder]));
    };
    var montrer = function () { var u = conf ? imageGm(conf) : ''; if (im.getAttribute('data-u') === u) return; im.setAttribute('data-u', u); im.hidden = !u; if (u) im.src = u; };
    var pied = function () {
      montrer(); A.vider(zT); if (!conf) return; var c = chiffrerGm(conf, groupes, mains, bases); if (c.base === null) { zT.appendChild(h('p.dk-etat.non', c.sansBase ? 'Enlevez d\'abord l\'option sans prix publié, le temps que GM donne le prix de ce moteur.' : 'GM n\'a pas encore publié le prix de cette version.')); return; }
      zT.appendChild(h('p.dk-aide', { text: 'PDSF ' + arg(c.pdsf) + (c.transport !== null ? ' + transport ' + arg(c.transport) : '') })); zT.appendChild(h('p.bt-total', { text: 'Prix avec transport : ' + arg(c.pdsf + (c.transport || 0)) }));
      if (c.manque.length) zT.appendChild(h('p.dk-etat.non', { text: 'Prix non publié par GM, à inscrire : ' + c.manque.map(nomGm).join(', ') + '.' }));
    };

    emplir(sMa, Object.keys(CATALOGUE).map(function (k) { return [k, k === 'GMC' ? k : k.charAt(0) + k.slice(1).toLowerCase()]; }), G ? G.marque : 'CHEVROLET');
    var modeles = function (veut) { emplir(sMo, CATALOGUE[sMa.value].map(function (x, i) { return [i, x[0]]; }), veut); }, ix = G ? CATALOGUE[G.marque].map(function (x) { return x[0]; }).indexOf(G.modele) : 0; modeles(ix < 0 ? 0 : ix);
    sMa.addEventListener('change', function () { modeles(0); lireAnnees(); }); sMo.addEventListener('change', function () { lireAnnees(); }); sAn.addEventListener('change', function () { prendreAnnee(); }); sCa.addEventListener('change', function () { prendreCarrosserie(); }); sRo.addEventListener('change', function () { prendreRoues(); }); sVe.addEventListener('change', function () { lireStyle(false); });
    var fen = A.modale({ titre: deja ? 'Modifier l\'unité' : 'Bâtir une unité neuve', large: true, corps: corps, boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: deja ? 'Enregistrer' : 'Continuer', classe: 'primaire', action: function (f) {
      var refus = function (t) { err.textContent = t; return false; }; if (panne) return refus('GM Canada ne répond pas : réessayez.'); if (!conf) return refus('Choisissez la version.'); if (occupe) return refus('GM vérifie encore votre choix.'); if (attente) return refus('Répondez d\'abord à la question de GM.');
      var c = chiffrerGm(conf, groupes, mains, bases); if (c.manque.length) return refus('Inscrivez le PDSF de : ' + c.manque.map(nomGm).join(', ') + '.'); if (!c.ok) return refus('Les prix de GM ne balancent pas pour cette combinaison. Changez une option ou réessayez.');
      var st = (conf.modelMatrix.styles || []).filter(function (x) { return x.styleId === conf.config.styleId; })[0] || {}, o0 = mat.options.filter(function (x) { return x.styleId === conf.config.styleId; })[0] || {}, peg = String(o0.mmcPeg || (st.vehicleInfo || {}).code || '').split('_'), pris = function (cle) { var g = groupes.filter(function (y) { return y.cle === cle; })[0]; return g && g.l.filter(function (y) { return PRIS[y.selectionState]; })[0]; };
      var fi = fiche(), cab = /classique/i.test(sCa.selectedOptions[0].textContent) ? 'REGULAR' : /double/i.test(sCa.selectedOptions[0].textContent) ? 'DOUBLE' : /multiplace/i.test(sCa.selectedOptions[0].textContent) ? 'CREW' : '', mo = pris('moteur'), nm = mo && !/^aucun moteur/i.test(nomGm(mo)) ? nomGm(mo) : '', hd = /(SILVERADO|SIERRA) (2500|3500)/.test(norm(fi[0])); if (hd && mo) { var li = /(\d,\d) ?L/.exec(nm); nm = (/duramax|diesel/i.test(nm + ' ' + propre(mo.description)) ? 'Duramax diesel' : 'V8 essence') + (li ? ' ' + li[1] + ' L' : ''); }
      var codes = conf.config.selected.filter(function (x) { return x.charAt(0) !== '-'; }), gp = {}; c.options.forEach(function (x) { if (x.main) gp[x.code] = String(x.prix); }); var co = pris('exterior.color'), version = [propre(o0.trimName || st.trimName), sRo.options.length > 1 ? sRo.value : ''].filter(Boolean).join(' '), d0 = new Date(), jour = [d0.getFullYear(), ('0' + (d0.getMonth() + 1)).slice(-2), ('0' + d0.getDate()).slice(-2)].join('-');
      var v = { vin: reference(), bati: true, gm: { marque: sMa.value, modele: fi[0], annee: Number(sAn.value), id: conf.config.styleId, ss: conf.config.ss, base: c.base, collant: valeur(styleGm(conf).baseMsrp), moteur: mo ? mo.code : '', codes: codes, prix: gp, image: imageGm(conf) }, base: c.base, compagnie: self.cie, annee: Number(sAn.value), marque: sMa.value, modele: fi[0] + (cab ? ' ' + cab : ''), version: version, modelNum: peg[0] || '', moteur: nm, couleur: co ? nomGm(co) : '', stock: '', statut: 'À COMMANDER',
        options: c.options.map(function (x) { return { nom: x.nom, prix: x.prix, code: x.code }; }), prixDu: jour, prix: Math.round((c.pdsf + c.transport) * 100) / 100, pdsfTotal: c.pdsf, extra: { pdsf: c.pdsf, transport: c.transport, options: codes.concat(peg[1] ? [peg[1]] : []).join(' ') }, pdsfF: c.pdsf, transportF: c.transport, pdsfBaseF: c.base, approxF: false };
      f(); if (!I.traits(v).modele) A.toast('Pas de programme GM reconnu pour ce modèle : vérifiez les rabais et les taux.', 'attention', 7000); self.edVieux = null; self.prendre(v.vin, false, v); return false;
    } }] });
    if (G) { var id0 = G.id, prem = lireAnnees; var pa = prendreAnnee; prendreAnnee = function () { prendreAnnee = pa; pa(id0); }; prem(G.annee); } else lireAnnees();
  };

  /* Unité en stock : elle est déjà produite. On n'y ajoute que ce que la concession peut poser. */
  var USINE = /\b(MOTEUR|DURAMAX|DIESEL|TURBO|TRANSMISSION|BOITE AUTOMATIQUE|RAPPORT DE PONT|DIFFERENTIEL|SUSPENSION D USINE|TOIT OUVRANT|TOIT PANORAMIQUE|SELLERIE|CUIR|BANC|BANQUETTE|SIEGES? (CHAUFFANTS?|VENTILES?|ELECTRIQUES?|BAQUETS?)|VOLANT CHAUFFANT|SUPER ?CRUISE|REGULATEUR DE VITESSE|BOSE|AFFICHAGE TETE HAUTE|4RM|4X4|OPTION D USINE|ENGINE|SUNROOF|LEATHER|GROUPE (REMORQUAGE|COMMODITE|TECHNOLOGIE|SECURITE|LUXE|CONDUITE|MAX|Z71|SPORT|APPARENCE)|(TECHNOLOGY|SAFETY|TRAILERING|CONVENIENCE|LUXURY) PACKAGE)\b/;
  function optionUsine(nom) { var t = norm(nom); if (!t) return false; if (/^[A-Z0-9]{3}$/.test(String(nom).trim()) && !/^(GPS|LED|DEL|PPF|LMB)$/.test(t)) return true; if (/\b(HOUSSES?|COUVRE|PROTECTION|PELLICULE|TAPIS|ENTRETIEN|NETTOY\w*|CHAUFFE)\b/.test(t)) return false; return USINE.test(t); }
  I.optionUsine = optionUsine; I.gmTest = { groupes: groupesGm, chiffrer: chiffrerGm, catalogue: CATALOGUE };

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
    if (A.evalDemandes) A.evalDemandes.demander({ compagnie: this.cie, verrouCie: true, vin: x.vin, km: String(x.km || ''), client: this.o.client, telephone: this.o.telephone, vehicule: [x.annee, x.marque, x.modele].filter(Boolean).join(' ') });
  };

  I.memeClient = memeClient; I.autreClient = autreClient; I.verifierClient = verifier; I.nivDe = nivDe; I.listeOptions = listeOptions;

  if (!document.getElementById('css-desking-batir')) { var s = document.createElement('style'); s.id = 'css-desking-batir'; s.textContent = [
    '.bt{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}.bt h3{margin:6px 0 0;font-size:16px}.bt .champ[hidden]{display:none!important}.bt .saisie{width:100%;min-height:44px;font-size:16px}',
    '.bt-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}',
    '.bt-options{display:grid;gap:8px;justify-items:start}.bt-opt{display:grid;grid-template-columns:24px minmax(0,1fr) 120px 40px;gap:10px;align-items:center;width:100%}.bt-opt input[type=checkbox]{width:22px;height:22px}',
    '.bt-fin{display:flex;align-items:center;gap:16px}.bt-image{display:block;flex:none;width:210px;max-width:38%;border-radius:10px}.bt-image[hidden]{display:none}.bt-total{margin:0;font-size:20px;font-weight:700}.bt-liste{list-style:none;margin:10px 0;padding:0;max-width:560px}.bt-liste li{display:flex;justify-content:space-between;gap:14px;padding:7px 0;border-bottom:1px solid var(--ligne)}',
    '.bt-dossiers{display:grid;gap:8px;margin-top:10px}.bt-dossiers .btn{justify-content:flex-start;white-space:normal;text-align:left;min-height:44px}',
    '.bt-config{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}.bt-cat[hidden],.bt-gm[hidden]{display:none!important}.bt-cat h3{margin:0 0 6px}.bt-gm{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:4px 12px;align-items:center;min-height:44px;padding:4px 0;border-bottom:1px solid var(--ligne)}.bt-gm input[type=checkbox]{width:22px;height:22px}.bt-gm label{cursor:pointer;font-size:15px}.bt-gm small{display:block;font-size:13px;color:var(--encre-3)}.bt-gm b{font-variant-numeric:tabular-nums;white-space:nowrap}.bt-gm .saisie{grid-column:2/-1}.bt-gm.nonva label span,.bt-gm.nonva b{color:var(--encre-3)}',
    '.bt-bas{position:sticky;bottom:-20px;display:grid;gap:10px;background:var(--carte);padding:12px 0 14px;border-top:1px solid var(--ligne);z-index:2}.bt-bas>:empty{display:none}.bt-avis:empty{display:none}.bt-avis{border:2px solid var(--vert);border-radius:10px;padding:12px 14px;background:var(--carte)}.bt-avis p{margin:0 0 8px}.bt-choix{display:flex;flex-wrap:wrap;gap:8px}.bt-choix .btn{min-height:44px;white-space:normal;text-align:left}.bt-pied p{margin:0}',
    '.bt-negocie{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.bt-negocie h2{margin:0}',
    '@media(max-width:560px){.bt-fin{gap:10px}.bt-image{width:112px}.bt-total{font-size:17px}.bt-opt{grid-template-columns:24px minmax(0,1fr) 92px 36px;gap:6px}}'
  ].join('\n'); document.head.appendChild(s); }
}(this));
