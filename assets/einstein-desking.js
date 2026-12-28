/* einstein-desking.js — 27 déc. 2026 (Maxime : « fais des tuiles », « une forme de calendrier », « séparer le travail F&I et représentant »,
   « appelle-le Einstein Desking »). La présentation seulement : le calcul, les sauvegardes et les offres restent dans desking.js.
   Où est rendu le dossier : l'étape du serveur (approche, envoyee, conclue = Vente ; commercial = Financement ; vendu = Livraison), puis
   o.parcours.relais { livre, fini, coches } et o.parcours.dates { S, B, L, G }, sauvés avec la transaction.
   CONFIDENTIEL : jamais un montant ou un taux GM ici. */
(function () {
  'use strict';
  var A = AMX, h = A.h, D = A.desking, I = D && D.interne; if (!I) return;
  var Vue = I.Vue, P0 = Vue.prototype, nombre = I.nombre, arg = I.arg, clone = I.clone, base = {};
  ['calculer', 'pageSuivi', 'pageEtat', 'dessinerEtapes', 'ecran', 'sauver', 'pageFi', 'signee', 'chargerSauvee'].forEach(function (k) { base[k] = P0[k]; });
  function neuf() { return true; }
  /* 28 déc. (Maxime : « l'ancienne version est plus claire ») : la transaction reprend l'écran en étapes numérotées, le calcul ouvert à
     gauche et le paiement à droite. RECU = true ramène le reçu à droite des v725 à v733. */
  var RECU = false;

  /* ------------------------------------------------------------ Qui fait quoi */
  var NOM = { rep: 'représentant', fi: 'F&I' }, comme = '';
  function compte() { var r = I.role(), p = (A.session || {}).perms || {}; if (r === 'directeur_commercial') return 'fi'; if (/^(vendeur|bdc|evaluateur)$/.test(r)) return p.ventesFI === true ? 'fi' : 'rep'; if (I.dirige()) return 'dir'; return p.ventesFI === true ? 'fi' : 'rep'; }
  function qui() { return compte() === 'dir' && comme ? comme : compte(); }
  var PH = [
    { nom: 'Vente', de: 'rep', passe: 'Passer au F&I' },
    { nom: 'Financement', de: 'fi', passe: 'Rendre pour la livraison' },
    { nom: 'Livraison', de: 'rep', passe: 'Livré, passer au F&I' },
    { nom: 'GM', de: 'fi', passe: 'Dossier terminé' }];
  var DATES = { S: ['Signature de l\'offre', 'Offre', 'rep'], B: ['Réponse de la banque', 'Banque', 'fi'], L: ['Livraison', 'Livraison', 'rep'], G: ['Rabais GM', 'Rabais GM', 'fi'] };
  function parcDe(o) { return (o && o.parcours) || {}; }
  function relais(o) { return parcDe(o).relais || {}; }
  function phase(x, o) { var r = relais(o); return x.etape === 'commercial' ? 1 : x.etape === 'vendu' ? (r.fini ? 4 : r.livre ? 3 : 2) : 0; }
  function offreSignee(f) { return !!(f && /^(signee|acceptee|papier)$/.test(f.statut)); }
  /* Les gestes de chaque bloc. fait = lu dans le dossier, sinon coché à la main (cle). */
  function gestes(x, o) {
    var p = parcDe(o), c = relais(o).coches || {}, cr = (p.fi || {}).credit, compt = o && o.modeNeg === 'comptant', f = x.offre, rg = I.RANG[x.etape] || 0;
    var fin = !!(f && /^(acceptee|papier)$/.test(f.statut)) && (!p.cleOffre || !x.vin || p.cleOffre === I.cleDe(o, x.vin));
    return [
      [{ t: 'Véhicule et échange', fait: !!nombre((o || {}).prix) && !((o || {}).echanges || []).some(function (y) { return !nombre(y.valeur); }), va: 'transaction', dit: 'Ouvrir le calcul' },
        { t: 'Paiement accepté', fait: rg >= 2, etape: 'conclue', avant: x.terminee ? '' : 'client', dit: 'Présenter au client' },
        { t: 'Offre signée', fait: offreSignee(f) || !!c.offre, cle: 'offre', va: 'offre', dit: 'Ouvrir l\'offre' },
        { t: 'Permis et assurance reçus', fait: !!c.permis, cle: 'permis' }],
      [{ t: 'Demande de crédit envoyée', fait: compt || !!cr, credit: 'envoye', va: 'fi', dit: 'Ouvrir', note: compt ? 'Vente comptant' : '' },
        { t: 'Réponse de la banque', fait: compt || cr === 'approuve', credit: 'approuve', note: compt ? 'Vente comptant' : cr === 'refuse' ? 'Refusé. Voyez les idées d\'Einstein.' : '', refus: cr !== 'refuse' && !compt },
        { t: 'Produits présentés', fait: !!c.produits, cle: 'produits', va: 'fi', dit: 'Ouvrir' },
        { t: 'Contrat signé', fait: fin || !!c.contrat, cle: 'contrat', va: 'offre', dit: 'Ouvrir' }],
      [{ t: 'Travaux et accessoires faits', fait: !!c.travaux, cle: 'travaux', va: 'prepa', dit: p.prepa ? 'Voir la demande' : 'Demander au service' },
        { t: 'Plaque et assurance', fait: !!c.plaque, cle: 'plaque' },
        { t: 'Clés remises au client', fait: !!c.cles, cle: 'cles' }],
      [{ t: 'Vente inscrite chez GM', fait: !!(p.gm && p.gm.inscrit), va: 'gm', dit: 'Ouvrir', seul: true },
        { t: 'Rabais demandés', fait: !!c.demandes, cle: 'demandes', va: 'reclam', dit: 'Ouvrir' },
        { t: 'Rabais payés', fait: !!c.payes, cle: 'payes' }]];
  }
  function aFaire(x, o) { var k = phase(x, o); if (k > 3) return 'Terminé'; if (!o) return PH[k].nom; var l = gestes(x, o)[k].filter(function (g) { return !g.fait; }); return l.length ? l[0].t : PH[k].passe; }

  /* ------------------------------------------------------------ Les jours */
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function de(t) { return new Date(t + 'T12:00:00'); }
  function auj() { return iso(new Date()); }
  function quand(t) { var n = Math.round((de(t) - de(auj())) / 864e5); return n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : n < 0 ? 'il y a ' + -n + ' jours' : de(t).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }); }
  function datesDe(o) { var d = parcDe(o).dates || {}; return Object.keys(DATES).filter(function (k) { return /^\d{4}-\d\d-\d\d$/.test(d[k] || ''); }).map(function (k) { return { k: k, t: d[k] }; }).sort(function (a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : 0; }); }
  /* Une date passée n'est plus à faire quand son geste est coché. */
  function dateFaite(k, x, o) { var g = gestes(x, o); return k === 'S' ? g[0][2].fait : k === 'B' ? g[1][1].fait : k === 'L' ? phase(x, o) > 2 : g[3][2].fait; }
  function dates(x, o) { return datesDe(o).filter(function (d) { return !dateFaite(d.k, x, o); }); }
  function ton(d) { return d.t < auj() ? 'ed-tard' : 'ed-' + DATES[d.k][2]; }
  function maj1(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  /* ------------------------------------------------------------ L'en-tête */
  P0.refaireTete = function () { var avant = this.elTete, z = this.entete(); if (avant && avant.parentNode) avant.parentNode.replaceChild(z, avant); };
  P0.entete = function () {
    css(); var self = this, n = neuf(); if (n && !this.edOcc && A.occMarche) { this.edOcc = true; A.occMarche.charger().then(function () { if (!self.detruit && self.v && /^(transaction|etat)$/.test(self.onglet)) self.calculer(); }, function () {}); }
    var z = h('div.entete-page.ed-tete');
    var nouv = h('button.btn.primaire', { type: 'button', text: compte() === 'dir' ? 'Calcul direction' : 'Nouveau calcul', onclick: function () { self.quitter('transaction'); } }); this.elNouv = nouv;
    if (!n) { z.appendChild(h('div', [h('h1', 'Desking GM'), h('p', { text: 'Montez la transaction, présentez-la au client et suivez-le jusqu\'à la vente.' })])); z.appendChild(h('div.actions', [nouv])); }
    else {
      z.appendChild(h('div.ed-titre', [h('img', { src: 'assets/einstein-desking.png', alt: '', width: 48, height: 48 }), h('h1', 'Einstein Desking')]));
      z.appendChild(h('div.actions', [nouv]));
      if (compte() === 'dir') z.appendChild(h('div.ed-roles', [h('div.segment', { role: 'group', 'aria-label': 'Travail de' }, [['', 'Direction'], ['rep', 'Représentant'], ['fi', 'F&I']].map(function (x) { return h('button' + (comme === x[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': String(comme === x[0]), text: x[1], onclick: function () { comme = x[0]; self.refaireTete(); self.refaire = true; self.calculer(); } }); }))]));
      else z.appendChild(h('div.ed-roles', [h('span.ed-chez.ed-' + compte(), { text: compte() === 'fi' ? 'F&I : crédit, produits, contrat et GM' : 'Représentant : vente et livraison' })]));
    }
    this.elTete = z; return z;
  };

  /* ------------------------------------------------------------ Les clients : tuiles et calendrier */
  function paieDe(x) { var m = /([\d\s\u00a0\u202f]+,\d{2}\s?\$) par mois/.exec(x.resume || ''); return m ? m[1].trim() : ''; }
  function oDe(x) { return x.donnees && x.donnees.o; }
  /* « Créé le 12 déc. · dernier geste hier » */
  function jours(x) {
    var j = function (v) { var t = v ? new Date(v) : null; return t && !isNaN(t) ? t : null; }, c = j(x.creeLe), m = j(x.majLe || x.depuis), f = function (t) { return t.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', timeZone: 'America/Toronto' }); };
    return [c ? 'Créé le ' + f(c) : '', m && (!c || f(m) !== f(c)) ? 'dernier geste le ' + f(m) : ''].filter(Boolean).join(' · ');
  }
  var ETAT = { mode: 'tuiles', mot: '', cie: '', par: '', fermes: false, mois: null, jour: '', miennes: true };
  P0.ouvrirDossier = function (id, zone, echec) {
    var self = this; A.vider(zone); zone.appendChild(A.chargeur ? A.chargeur('Dossier') : h('p.dk-aide', 'Lecture…'));
    return Promise.all([this.lireSauvees({ id: id, leger: '' }), A.neufs.charger().then(function (d) { self.neufs = d; })]).then(function (t) {
      var x = t[0].filter(function (y) { return y.id === id; })[0]; if (!x) throw new Error('Transaction introuvable.'); if (self.detruit) return;
      self.chargerSauvee(x); self.reprendreIci(); self.calculer(); window.scrollTo(0, 0);
    }).catch(function (e) { A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); if (!self.detruit && zone.isConnected && echec) echec(); });
  };
  P0.pageSuivi = function (el) {
    if (!neuf()) return base.pageSuivi.call(this, el);
    var self = this, f = ETAT, zone = h('div'), outils = h('div.ed-outils'), data = null, moi = qui(), plusieurs = I.cies().length > 1;
    if (A.creditDt) A.creditDt.charger();
    if (!f.mois) { var m0 = new Date(); f.mois = new Date(m0.getFullYear(), m0.getMonth(), 1, 12); } if (!f.jour) f.jour = auj();
    el.appendChild(outils); el.appendChild(zone); zone.appendChild(A.chargeur ? A.chargeur('Clients') : h('p.dk-aide', 'Lecture…'));
    var ouvrir = function (x) { self.ouvrirDossier(x.id, zone, dessiner); };
    var tuile = function (x) {
      var o = oDe(x), k = phase(x, o), w = k < 4 ? PH[k].de : '', d = o ? dates(x, o)[0] : null, p = paieDe(x), alerte = x.statut === 'aapprouver' ? 'À approuver' : I.aRelancer(x);
      return h('button.ep-rang', { type: 'button', onclick: function () { ouvrir(x); } }, [
        h('span', [h('strong', { text: x.client || 'Sans nom' }), h('small', { text: [x.vehicule, x.parNom].filter(Boolean).join(' · ') })]),
        h('span', { text: x.etape === 'perdu' ? 'Perdu' : k > 3 ? 'Dossier terminé' : 'À faire : ' + aFaire(x, o) }),
        h('span', p ? [h('strong', { text: p }), h('small', 'par mois')] : [h('small', 'Pas de paiement')]),
        h('span', [alerte && k < 1 ? h('span.ed-date.ed-tard', { text: alerte }) : null, d ? h('span.ed-date.' + ton(d), { text: DATES[d.k][0] + ' ' + quand(d.t) }) : null]),
        h('em', k > 3 || x.etape === 'perdu' ? 'Voir ›' : 'Continuer ›')]);
    };
    var groupe = function (titre, aide, l) { if (l.length) { zone.appendChild(h('div.ed-gt', [h('h2', { text: titre }), h('small', { text: aide })])); zone.appendChild(h('div.ep-clients', l.slice(0, 200).map(tuile))); } };
    var filtrer = function () {
      var mots = I.norm(f.mot).split(' ').filter(Boolean);
      return data.filter(function (x) { if (f.cie && x.compagnie !== f.cie) return false; if (f.par && x.parNom !== f.par) return false; var t = I.norm([x.client, x.telephone, x.vehicule, x.vin, x.parNom, x.id].join(' ')), tel = String(x.telephone || '').replace(/\D/g, ''); return mots.every(function (m) { return t.indexOf(m) >= 0 || (/^\d{3,}$/.test(m) && tel.indexOf(m) >= 0); }); });
    };
    var calendrier = function (l) {
      var ev = {}; l.forEach(function (x) { var o = oDe(x); if (!o || x.etape === 'perdu') return; datesDe(o).forEach(function (d) { if (moi !== 'dir' && f.miennes && DATES[d.k][2] !== moi) return; (ev[d.t] = ev[d.t] || []).push({ k: d.k, t: d.t, x: x, fait: dateFaite(d.k, x, o) }); }); });
      var cl = function (e) { return e.fait ? 'ed-fait' : ton(e); }, bouger = function (n) { return function () { f.mois = new Date(f.mois.getFullYear(), f.mois.getMonth() + n, 1, 12); dessiner(); }; }, mi = h('input', { type: 'checkbox', onchange: function () { f.miennes = mi.checked; dessiner(); } }); mi.checked = f.miennes;
      var a = new Date(f.mois); a.setDate(1 - a.getDay()); var fin = new Date(f.mois.getFullYear(), f.mois.getMonth() + 1, 0, 12), nb = Math.ceil((f.mois.getDay() + fin.getDate()) / 7) * 7, g = h('div.ed-mois', ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'].map(function (t) { return h('span', { text: t }); }));
      for (var i = 0; i < nb; i++) (function (i) {
        var d = new Date(a); d.setDate(a.getDate() + i); var t = iso(d), e = ev[t] || [];
        g.appendChild(h('button.ed-jour' + (d.getMonth() !== f.mois.getMonth() ? '.hors' : '') + (t === auj() ? '.auj' : '') + (t === f.jour ? '.pris' : ''), { type: 'button', 'aria-pressed': String(t === f.jour), 'aria-label': d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'long' }) + ', ' + (e.length ? e.length + ' rendez-vous' : 'rien de prévu'), onclick: function () { f.jour = t; dessiner(); } }, [h('em', { text: String(d.getDate()) })].concat(e.slice(0, 3).map(function (y) { return h('span.' + cl(y), { text: DATES[y.k][1] + ' · ' + (y.x.client || 'Sans nom') }); })).concat(e.length > 3 ? [h('small', { text: '+ ' + (e.length - 3) })] : [])));
      })(i);
      var j = ev[f.jour] || [];
      zone.appendChild(h('section.ed-cal', [h('div.ed-nav', [h('h2', { text: maj1(f.mois.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })) }), moi === 'dir' ? null : h('label', [mi, ' Mes dates']), h('button.btn', { type: 'button', text: '‹', 'aria-label': 'Mois précédent', onclick: bouger(-1) }), h('button.btn', { type: 'button', text: 'Aujourd\'hui', onclick: function () { var n = new Date(); f.mois = new Date(n.getFullYear(), n.getMonth(), 1, 12); f.jour = auj(); dessiner(); } }), h('button.btn', { type: 'button', text: '›', 'aria-label': 'Mois suivant', onclick: bouger(1) })]), g,
        h('div.ed-liste', [h('strong', { text: maj1(de(f.jour).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })) })].concat(j.length ? j.map(function (y) { return h('button.' + cl(y), { type: 'button', onclick: function () { ouvrir(y.x); } }, [h('span', [h('b', { text: DATES[y.k][0] + (y.fait ? ', fait' : '') }), y.x.client || 'Sans nom']), h('span', { text: y.x.vehicule })]); }) : [h('small', 'Rien de prévu. Les dates s\'inscrivent dans le dossier de chaque client.')]))]));
    };
    var enTete = function () {
      A.vider(outils); var bas = function (k, lib) { return h('button' + (f.mode === k ? '.actif' : ''), { type: 'button', 'aria-pressed': String(f.mode === k), text: lib, onclick: function () { f.mode = k; dessiner(); } }); };
      var q = h('input.saisie', { type: 'search', placeholder: 'Client, téléphone, véhicule', 'aria-label': 'Chercher un client', value: f.mot }); q.addEventListener('input', function () { f.mot = q.value; corps(); });
      outils.appendChild(h('div.segment', { role: 'group', 'aria-label': 'Affichage' }, [bas('tuiles', 'Liste'), bas('cal', 'Calendrier')])); outils.appendChild(q);
      var choix = function (k, lib, l) { var s = h('select.saisie', { 'aria-label': lib, onchange: function () { f[k] = s.value; corps(); } }, l.map(function (y) { return h('option', { value: y[0], text: y[1] }); })); s.value = f[k]; if (s.value !== f[k]) { f[k] = ''; s.value = ''; } outils.appendChild(s); };
      if (plusieurs) choix('cie', 'Concession', [['', 'Toutes les concessions'], ['STM', 'Ste-Marie'], ['HAWKS', 'Hawkesbury']]);
      var noms = data.map(function (x) { return x.parNom; }).filter(function (x, i, t) { return x && t.indexOf(x) === i; }).sort(); if (noms.length > 1) choix('par', 'Vendeur', [['', 'Tous les vendeurs']].concat(noms.map(function (n) { return [n, n]; }))); else f.par = '';
      if (f.mode === 'tuiles') { var c = h('input', { type: 'checkbox', onchange: function () { f.fermes = c.checked; corps(); } }); c.checked = f.fermes; outils.appendChild(h('label.ed-coche', [c, ' Terminés et perdus'])); }
      if (I.dirige() && moi === 'dir') outils.appendChild(h('button.btn.petit', { type: 'button', text: 'Avis au F&I', title: 'À qui part le courriel quand un dossier passe au F&I', onclick: function () { self.reglerDirCom(); } }));
    };
    var corps = function () {
      A.vider(zone); var l = filtrer(); if (f.mode === 'cal') { calendrier(l); return; }
      var tri = function (a, b) { var da = oDe(a) && dates(a, oDe(a))[0], db = oDe(b) && dates(b, oDe(b))[0]; return ((b.statut === 'aapprouver' ? 1 : 0) - (a.statut === 'aapprouver' ? 1 : 0)) || (da && db ? (da.t < db.t ? -1 : da.t > db.t ? 1 : 0) : da ? -1 : db ? 1 : String(b.majLe).localeCompare(String(a.majLe))); };
      if (f.fermes) { var fe = l.filter(function (x) { return x.etape === 'perdu' || phase(x, oDe(x)) > 3; }); groupe('Terminés et perdus', String(fe.length), fe); if (!fe.length) zone.appendChild(h('p.dk-vide', 'Aucun dossier fermé.')); return; }
      var act = l.filter(function (x) { return x.etape !== 'perdu' && phase(x, oDe(x)) < 4; }).sort(tri), chez = function (w) { return act.filter(function (x) { return PH[phase(x, oDe(x))].de === w; }); };
      if (moi === 'dir') { groupe('Chez les représentants', String(chez('rep').length), chez('rep')); groupe('Chez le F&I', String(chez('fi').length), chez('fi')); }
      else { var w2 = moi === 'rep' ? 'fi' : 'rep'; groupe('À vous', 'c\'est votre tour', chez(moi)); if (!chez(moi).length && act.length) zone.appendChild(h('p.dk-aide', 'Aucun dossier à vous en ce moment.')); groupe('Chez le ' + NOM[w2], 'pour suivre seulement', chez(w2)); }
      if (!act.length) zone.appendChild(h('section.dk-bloc', [h('p.dk-vide', { text: data.length ? 'Aucun client en cours ne correspond.' : 'Aucun client encore. Commencez par un calcul.' })]));
      var z = h('section.dk-bloc', { hidden: true, style: { marginTop: '18px' } }); zone.appendChild(z); self.listeOffres(z, function (x) { return !x.transaction && !/^(retiree|refusee)$/.test(x.statut); }, 'Offres à reprendre dans le calcul', function (x) { return [h('button.btn.petit.primaire', { type: 'button', text: 'Ouvrir dans le calcul', onclick: function () { self.ouvrirOffre(x); } })]; });
    };
    var dessiner = function () { enTete(); corps(); };
    self.redessinerSuivi = null;
    var propre = function (l) { l.forEach(function (x) { if (!x.etape) x.etape = x.statut === 'vendue' ? 'vendu' : (x.statut === 'perdue' ? 'perdu' : 'approche'); if (!x.depuis) x.depuis = x.creeLe || x.majLe; }); return l; }, vivant = function () { return !self.detruit && zone.isConnected && self.onglet === 'suivi'; };
    /* La liste courte d'abord ; les dates et les gestes cochés sont dans les dossiers complets, lus tout de suite après. */
    this.lireSauvees().then(function (l) {
      if (!vivant()) return; data = propre(l); dessiner(); if (!l.length) return;
      return self.lireSauvees({ leger: '' }).then(function (c) { if (!vivant() || !data) return; var par = {}; propre(c).forEach(function (x) { par[x.id] = x; }); data = data.map(function (x) { return par[x.id] || x; }); if (!zone.querySelector('.amx-chargeur')) corps(); }, function () { if (vivant()) A.toast('Les dates des dossiers ne sont pas arrivées. Rouvrez la page.', 'erreur'); });
    }).catch(function (e) { if (!vivant()) return; A.vider(zone); zone.appendChild(h('div.dk-avis', { text: A.erreurTexte ? A.erreurTexte(e) : e.message })); });
  };

  /* ------------------------------------------------------------ Le dossier : deux colonnes, une par personne */
  P0.chargerSauvee = function (x) { base.chargerSauvee.call(this, x); this.edLu = JSON.stringify((x.donnees || {}).o || null); this.edLe = Date.now(); };
  /* Un lien de courriel (?transaction=…) ouvre le dossier, pas le calcul. */
  var ouvrirBase = P0.ouvrirSauvee;
  P0.ouvrirSauvee = function (id) { if (!neuf()) return ouvrirBase.call(this, id); return this.ouvrirDossier(id, this.elCorps); };
  P0.sauver = function (a, b, c) { var self = this, vu = JSON.stringify(this.o); return Promise.resolve(base.sauver.call(this, a, b, c)).then(function (ok) { if (ok) { self.edLu = vu; self.edLe = Date.now(); } return ok; }); };
  /* Deux personnes travaillent dans le même dossier : on relit avant d'écrire, pour ne pas effacer ce que l'autre vient de faire. */
  P0.siFrais = function (f) {
    var self = this, id = this.id; if (!this.edLu || Date.now() - this.edLe < 20000 || JSON.stringify(this.o) !== this.gardee) { f(); return; } if (this.edOccupe) return; this.edOccupe = true; A.toast('Vérification du dossier…');
    this.lireSauvees({ id: id, leger: '' }).then(function (l) {
      self.edOccupe = false; var x = l.filter(function (y) { return y.id === id; })[0]; if (self.detruit || self.id !== id) return; if (!x || (JSON.stringify((x.donnees || {}).o || null) === self.edLu && x.etape === self.suivi.etape)) { self.edLe = Date.now(); f(); return; }
      self.chargerSauvee(x); self.reprendreIci(); self.calculer(); A.toast('Quelqu\'un vient de changer ce dossier. Le voici à jour : refaites votre geste.', 'erreur');
    }, function (e) { self.edOccupe = false; A.toast('Pas enregistré : ' + (A.erreurTexte ? A.erreurTexte(e) : e.message), 'erreur'); });
  };
  P0.edRelais = function (chg, message) { var r = clone(this.parc().relais || {}); Object.keys(chg).forEach(function (k) { if (chg[k] === null) delete r[k]; else r[k] = chg[k]; }); return this.marquer('relais', r, message); };
  P0.edCocher = function (k, oui) { var c = clone((this.parc().relais || {}).coches || {}); if (oui) c[k] = { le: auj(), par: I.moiNom() }; else delete c[k]; return this.edRelais({ coches: c }); };
  /* 27 déc. (Maxime : « à chaque refus, le représentant, le F&I et les directeurs reçoivent un courriel express client refusé »). Le serveur
     choisit les destinataires (DeskingRefus.gs) et n'écrit qu'une fois par refus ; les refus lus dans Dealertrack partent de là aussi. */
  P0.edAviserRefus = function () {
    A.post({ action: 'deskingStatut', geste: 'refus', id: this.id }, { secours: false, rejouer: false, delai: 60000 }).then(function (d) { if (!d || !d.ok || d.envoyes === undefined) throw new Error((d && d.erreur) || ''); A.toast(d.deja ? 'Refus noté. Le courriel était déjà parti.' : 'Refus noté. Courriel envoyé à ' + d.envoyes + ' personne' + (d.envoyes > 1 ? 's' : '') + '.', 'ok'); }).catch(function () { A.toast('Refus noté, mais le courriel aux directeurs n\'est pas parti. Avisez-les.', 'erreur'); });
  };
  P0.edRetour = function (k) {
    var self = this, w = NOM[PH[k - 1].de], i = h('input.saisie', { type: 'text', maxlength: 150, id: 'ed-motif', placeholder: 'ex. le permis est échu' });
    A.modale({ titre: 'Retourner au ' + w, corps: h('div.champ', [h('label', { 'for': 'ed-motif', text: 'Quoi corriger ?' }), i]), boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: 'Retourner', classe: 'primaire', action: function (f) {
      var t = i.value.trim(); if (!t) { A.toast('Écrivez quoi corriger.', 'erreur'); i.focus(); return; } f();
      self.siFrais(function () { if (k === 3) self.edRelais({ livre: null, retour: { le: auj(), par: I.moiNom(), note: t } }, 'Retourné au ' + w + '.'); else self.avancer(k === 1 ? 'conclue' : 'commercial', 'Retourné : ' + t); });
    } }] });
  };
  P0.edPasser = function (k) {
    var self = this; this.siFrais(function () {
      if (k === 0) self.avancer('commercial', 'Passé au F&I'); else if (k === 1) self.avancer('vendu', 'Rendu pour la livraison');
      else if (k === 2) self.edRelais({ livre: { le: auj(), par: I.moiNom() }, retour: null }, 'Livré. Le dossier est au F&I.'); else self.edRelais({ fini: { le: auj(), par: I.moiNom() } }, 'Dossier terminé.');
    });
  };
  P0.pageEtat = function (el) {
    if (!neuf()) return base.pageEtat.call(this, el);
    var self = this, o = this.o, s = this.suivi, x = { etape: s.etape, terminee: s.terminee, offre: s.offre, vin: this.v.vin }, k = phase(x, o), G = gestes(x, o), w = k < 4 ? PH[k].de : '', role = qui(), perdu = s.etape === 'perdu', dt = this.parc().dates || {}, ret = (this.parc().relais || {}).retour, occupe = !!this.enSauve;
    if (G[1][3].fait && this.change()) G[1][3].note = 'Les chiffres ont changé depuis';
    var der = s.journal[s.journal.length - 1], motif = k === 2 && ret ? ret.note : der && /^Retourné : /.test(der.note || '') ? der.note.slice(11) : '';
    if (perdu) el.appendChild(h('div.dk-avis', ['Ce dossier est perdu. ', h('button.btn.petit', { type: 'button', text: 'Reprendre ce client', onclick: function () { self.avancer('approche'); } })]));
    if (motif) el.appendChild(h('div.dk-avis', { text: 'À corriger : ' + motif }));
    var ligne = function (g, i, moi) {
      var b = [], fait = function () { self.siFrais(function () { if (g.etape) self.avancer(g.etape); else if (g.credit) self.marquer('fi', { credit: g.credit, le: auj(), par: I.moiNom() }); else self.edCocher(g.cle, true); }); };
      if (moi && !g.fait) { if (g.avant) b.push(h('button.btn.petit', { type: 'button', text: g.dit, onclick: function () { self.presenter(g.avant); } })); else { if (g.va) b.push(h('button.btn.petit.fantome', { type: 'button', text: g.dit, onclick: function () { self.allerA(g.va); } })); if (g.cle || g.etape || g.credit) b.push(h('button.btn.petit', { type: 'button', disabled: occupe ? 'disabled' : null, 'aria-label': g.t + ' : fait', text: g.refus !== undefined ? 'Approuvé' : 'Fait', onclick: fait })); if (g.refus) b.push(h('button.btn.petit', { type: 'button', text: 'Refusé', disabled: occupe ? 'disabled' : null, onclick: function () { self.siFrais(function () { self.marquer('fi', { credit: 'refuse', le: auj(), par: I.moiNom() }).then(function (ok) { if (ok) self.edAviserRefus(); }); }); } })); } }
      else if (moi && g.fait) { if (g.va) b.push(h('button.btn.petit.fantome', { type: 'button', text: 'Voir', 'aria-label': 'Voir : ' + g.t, onclick: function () { self.allerA(g.va); } })); if (g.cle && ((self.parc().relais || {}).coches || {})[g.cle]) b.push(h('button.btn.petit.fantome', { type: 'button', text: 'Annuler', disabled: occupe ? 'disabled' : null, 'aria-label': 'Annuler : ' + g.t, onclick: function () { self.siFrais(function () { self.edCocher(g.cle, false); }); } })); }
      return h('li', [h('span.ed-pt' + (g.fait ? '.ok' : ''), { text: g.fait ? '✓' : '', role: 'img', 'aria-label': g.fait ? 'Fait' : 'À faire' }), h('span', [g.t, g.note ? h('small', { text: g.note }) : null])].concat(b));
    };
    var colonne = function (c) {
      var tour = w === c && !perdu, peut = role === 'dir' || role === c, blocs = [];
      PH.forEach(function (q, i) {
        if (q.de !== c) return; var ici = i === k && !perdu, reste = G[i].filter(function (g) { return !g.fait; });
        blocs.push(h('h3', { text: (i + 1) + '. ' + q.nom })); blocs.push(h('ul', G[i].map(function (g) { return ligne(i < k ? Object.assign({}, g, { fait: true }) : g, i, ici && peut); })));
        if (ici && peut) { blocs.push(h('button.btn.primaire.ed-geste', { type: 'button', text: q.passe, disabled: occupe || (reste.length && role !== 'dir') || (i === 0 && !s.terminee) ? 'disabled' : null, onclick: function () { self.edPasser(i); } })); if (reste.length) blocs.push(h('small', { text: (role === 'dir' && !(i === 0 && !s.terminee) ? 'Pas encore coché : ' : 'Il reste : ') + reste.map(function (g) { return g.t.toLowerCase(); }).join(', ') + '.' })); if (i) blocs.push(h('button.btn.ed-geste', { type: 'button', text: 'Retourner au ' + NOM[PH[i - 1].de], disabled: occupe ? 'disabled' : null, onclick: function () { self.edRetour(i); } })); }
      });
      blocs.push(h('h3', 'Dates')); blocs.push(h('ul', Object.keys(DATES).filter(function (z) { return DATES[z][2] === c; }).map(function (z) {
        var i = h('input.saisie', { type: 'date', id: 'ed-d-' + z, value: dt[z] || '', disabled: peut && !occupe ? null : 'disabled' }); i.addEventListener('change', function () { var val = i.value; self.siFrais(function () { var n = clone(self.parc().dates || {}); if (val) n[z] = val; else delete n[z]; self.marquer('dates', n, 'Date enregistrée.'); }); });
        return h('li', [h('label', { 'for': 'ed-d-' + z }, [DATES[z][0], dt[z] ? h('small', { text: dateFaite(z, x, o) ? 'fait' : (dt[z] < auj() ? 'en retard, ' : '') + quand(dt[z]) }) : null]), i]);
      })));
      if (c === 'rep' && peut && dt.L && dt.L !== o.date && !offreSignee(s.offre)) blocs.push(h('p.dk-aide', ['Le calcul utilise le ' + I.dateAffiche(o.date) + ' : c\'est cette date qui décide des rabais GM. ', h('button.dk-lien', { type: 'button', text: 'Calculer avec la date de livraison', onclick: function () { o.date = dt.L; self.onglet = 'transaction'; self.dessiner(); self.calculer(); A.toast('Date changée dans le calcul. Vérifiez le paiement, puis sauvegardez.'); } })]));
      return h('section.ed-col' + (tour ? '' : '.att'), { 'aria-label': NOM[c] }, [h('header.ed-' + c, [h('b', { text: c === 'fi' ? 'F&I' : 'Représentant' }), h('span', { text: tour ? (role === c ? 'c\'est votre tour' : 'c\'est son tour') : k > 3 ? 'terminé' : 'en attente' })])].concat(blocs));
    };
    el.appendChild(h('div.ed-deux', [colonne('rep'), colonne('fi')]));
    if (D.conseils && this.r && !perdu && k < 2) { var rf = D.conseils.refus(this); if (rf) el.insertBefore(D.conseils.carte(this, this.r, this.modeChoisi(this.r), Object.assign({}, OUTILS, { option: function (m) { return self.edOption(m); } })), el.firstChild); }
    if (A.creditDt && A.creditDt.bloc && role !== 'rep') { var bl = A.creditDt.bloc(this.cie, o.client); if (bl) el.appendChild(h('section.dk-bloc', [bl])); }
    var j = h('details.dk-bloc', [h('summary', 'Historique')]); j.appendChild(s.journal.length ? h('ul.dk-journal', s.journal.slice().reverse().map(function (y) { return h('li', [h('b', { text: y.note || I.NOM_ETAPE[y.etape] || '' }), h('small', { text: [I.jourHeure(y.le), y.par ? I.nomDe(y.par) : ''].filter(Boolean).join(' · ') })]); })) : h('p.dk-aide', 'Rien encore.')); el.appendChild(j);
    if (!perdu && k === 0 && role !== 'fi') el.appendChild(h('div', [h('button.btn.fantome', { type: 'button', text: 'Marquer perdu', onclick: function () { self.perdre(self.id, o.client, function (d) { self.recevoirSuivi(d); self.calculer(); }); } })]));
    this.rafraichirSuivi();
  };
  P0.signee = function () { return neuf() ? offreSignee(this.suivi.offre) || !!((this.parc().relais || {}).coches || {}).offre : base.signee.call(this); };

  /* ------------------------------------------------------------ Les étapes du haut, à la couleur de chacun */
  P0.dessinerEtapes = function (r) {
    base.dessinerEtapes.call(this, r); if (!RECU || !neuf() || !this.v) return;
    var ol = this.elEtapes.querySelector('.dk-etapes'), c = ['rep', 'rep', 'fi', 'rep', 'fi', 'fi'];
    if (ol) { [].forEach.call(ol.querySelectorAll('button'), function (b, i) { b.classList.add('ed-e-' + c[i]); var t = b.querySelector('small'); if (t) t.textContent = (c[i] === 'fi' ? 'F&I · ' : 'Représentant · ') + t.textContent; }); }
    [].forEach.call(this.elEtapes.querySelectorAll('.dk-gestes button'), function (b) { if (b.textContent === 'Dossier du client') { b.classList.remove('fantome'); } });
    if (this.onglet === 'etat') { var x = { etape: this.suivi.etape }, k = phase(x, this.o), g = this.elEtapes.querySelector('.dk-tete-haut > div'); if (g && x.etape !== 'perdu') g.appendChild(h('span.ed-chez' + (k < 4 ? '.ed-' + PH[k].de : ''), { text: k < 4 ? 'Dossier au ' + NOM[PH[k].de] : 'Dossier terminé' })); }
  };

  /* ------------------------------------------------------------ Le calcul : grille avec profit, paiement visé, trois options */
  function chg(vue, m, t, c, km) {
    var e = vue.entrees(), z = { comptant: c }; if (m === 'location') { z.termeLoc = t; if (km && km !== e.km) z.km = km; var g = e.residuels && e.residuels[km || e.km]; if (g) z.residuelPct = g[t] ? g[t][1] : 0; } else if (m !== 'comptant') { z.terme = t; if (e.banqueParTerme) z.tauxBanque = e.banqueParTerme[t]; }
    return Object.assign(e, z);
  }
  function calc(vue, m, t, c, km) { return I.analyserUn(vue.P, vue.v, chg(vue, m, t, c, km), m); }
  /* Même profit que la carte « Profit » : véhicule, accessoires et protections dont le coût est entré. null = coûtant inconnu ou caché. */
  function gain(vue, x) { var o = vue.o, c = nombre(o.cout); if (!c || !vue.montants() || qui() === 'rep') return null; var e = vue.entrees(), p = I.profit(e, x, c + e.augmentation); return p === null ? null : p + I.gainDe(o.accessoires) + I.gainDe(o.produits); }
  function memeOption(a, b) { return a.m === b.m && a.t === b.t && a.c === b.c && a.km === b.km; }
  P0.edOption = function (k) { var o = this.o; return { m: k, t: k === 'comptant' ? 0 : k === 'location' ? o.termeLoc : o.terme, c: k === 'comptant' ? 0 : nombre(o.comptant), km: k === 'location' ? o.km : 0 }; };
  var OUTILS = { calc: calc, gain: gain, qui: qui };
  P0.edPrendre = function (q) { var o = this.o; o.modeNeg = q.m; if (q.m === 'location') { o.termeLoc = q.t; if (q.km) o.km = q.km; } else if (q.m !== 'comptant') { o.terme = q.t; } if (q.m !== 'comptant') o.comptant = q.c ? String(q.c) : ''; this.tauxAuto(); this.tout(); };
  P0.edRetenir = function (q) { var l = this.o.options || (this.o.options = []), i = -1; l.forEach(function (y, n) { if (memeOption(y, q)) i = n; }); if (i >= 0) l.splice(i, 1); else { if (l.length > 2) { A.toast('Trois options au plus. Enlevez-en une d\'abord.', 'erreur'); return; } l.push(q); } this.calculer(); };
  P0.edGrille = function (r, k) {
    var self = this, o = this.o, e = r.e, x = r.parMode[k], loc = k === 'location', compt = k === 'comptant', z = h('section.dk-bloc.ed-calc'), ici = this.edOption(k), ret = o.options || [], pf = gain(this, x);
    z.appendChild(h('div.ed-modes', { role: 'group', 'aria-label': 'Façon de payer' }, ['banque', 'gm', 'rcl', 'quasi', 'location', 'comptant'].map(function (m) {
      var y = r.parMode[m], oui = y && (y.possible || m === 'comptant'); if (!y || (!oui && (m === 'rcl' || m === 'quasi'))) return null;
      return h('button' + (m === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(m === k), disabled: oui ? null : 'disabled', title: oui ? null : y.raison || '', onclick: function () { o.modeNeg = m; self.calculer(); } }, [h('b', { text: { banque: 'Prêt banque', gm: 'Prêt GM', rcl: 'GM et rabais', quasi: 'GM, crédit moyen', location: 'Location', comptant: 'Comptant' }[m] }), h('small', { text: !oui ? 'pas offert' : m === 'comptant' ? arg(y.total) : arg(I.parFrequence(y, o.freq), 2) + ', ' + y.terme + ' mois' }), r.meilleur && r.meilleur.mode === m ? h('small.ed-mieux', 'coûte le moins cher') : null]);
    })));
    if (pf !== null) z.appendChild(h('p.ed-profit' + (pf < 0 ? '.neg' : ''), ['Profit ', h('b', { text: arg(pf) }), h('small', 'caché au client, sans la ristourne de la banque')]));
    else if (this.montants() && qui() !== 'rep' && !nombre(o.cout)) z.appendChild(h('p.dk-aide', 'Coûtant inconnu : le profit n\'est pas calculé. Entrez-le dans « Plus de détails ».'));
    if (!compt && x.possible) {
      var cs = [0, 2000, 5000]; if (cs.indexOf(e.comptant) < 0) { cs.push(e.comptant); cs.sort(function (a, b) { return a - b; }); }
      z.appendChild(h('table.ed-grille', [h('thead', [h('tr', [h('th', 'Durée')].concat(cs.map(function (c) { return h('th', { scope: 'col', text: c ? arg(c) : 'Sans comptant' }); })))]), h('tbody', (loc ? I.TERMES_LOC : I.TERMES).map(function (t) {
        return h('tr', [h('th', { scope: 'row', text: t + ' mois' })].concat(cs.map(function (c) {
          var y = calc(self, k, t, c), ok = y.possible && y.paiement > 0, q = { m: k, t: t, c: c, km: loc ? o.km : 0 }, on = memeOption(q, ici), n = -1, g = ok ? gain(self, y) : null; ret.forEach(function (w, i) { if (memeOption(w, q)) n = i; });
          return h('td', [h('button' + (on ? '.on' : ''), { type: 'button', disabled: ok ? null : 'disabled', 'aria-pressed': String(on), 'aria-label': ok ? t + ' mois, ' + (c ? arg(c) + ' comptant' : 'sans comptant') + ', ' + arg(I.parFrequence(y, o.freq), 2) + (n >= 0 ? ', option ' + (n + 1) : '') : 'Pas offert', onclick: function () { self.edPrendre(q); } }, [n >= 0 ? h('i', { text: String(n + 1) }) : null, h('b', { text: ok ? arg(I.parFrequence(y, o.freq)) : '—' }), g === null ? null : h('small' + (g < 0 ? '.neg' : ''), { text: (g < 0 ? '−' : '+') + arg(Math.abs(g)) })])]);
        })));
      }))]));
      z.appendChild(this.edViser(r, k));
    }
    var deja = ret.some(function (w) { return memeOption(w, ici); });
    z.appendChild(h('div.ed-options', [h('div', ret.length ? [h('b', 'Options pour le client')].concat(ret.map(function (q, i) { var y = calc(self, q.m, q.t, q.c, q.km); return h('span.ed-op', [h('button.dk-lien', { type: 'button', text: (i + 1) + '. ' + I.NOMS[q.m] + ', ' + (y.possible || q.m === 'comptant' ? arg(q.m === 'comptant' ? y.total : I.parFrequence(y, o.freq), 2) : 'plus offert'), onclick: function () { self.edPrendre(q); } }), h('button.btn.petit.fantome', { type: 'button', text: '×', 'aria-label': 'Enlever l\'option ' + (i + 1), onclick: function () { self.edRetenir(q); } })]); })) : [h('small', 'Retenez jusqu\'à trois options : le client les verra côte à côte.')]),
      h('button.btn', { type: 'button', text: deja ? 'Enlever cette option' : 'Retenir cette option', onclick: function () { self.edRetenir(ici); } })]));
    return z;
  };
  P0.edViser = function (r, k) {
    var self = this, o = this.o, i = h('input.saisie', { type: 'text', inputmode: 'decimal', id: 'ed-vise', placeholder: 'ex. 650', value: this.edCible || '' }), rep = h('ul.ed-leviers');
    var remplir = function () {
      A.vider(rep); var c = nombre(i.value); self.edCible = i.value; if (c < 50) return; var x = self.r.parMode[k], pf = gain(self, x), l = [], z = I.viser(self.P, self.v, self.entrees(), k, c);
      if (!z) { rep.appendChild(h('li', 'Pas calculable avec cette façon de payer.')); return; } if (z.base <= c + 0.5) { rep.appendChild(h('li', { text: '✓ Déjà atteint : ' + arg(z.base, 2) + ' par mois.' })); return; }
      if (z.terme) l.push(['Passer à ' + z.terme.mois + ' mois : ' + arg(z.terme.paiement, 2), 'même profit', function () { o.terme = z.terme.mois; }]);
      if (z.comptant) l.push(['Comptant de ' + arg(z.comptant), 'même profit', function () { o.comptant = String(Math.ceil(z.comptant)); }]);
      ['banque', 'gm', 'rcl', 'location'].forEach(function (m) { if (m === k) return; var y = r.parMode[m]; if (!y || !y.possible || y.paiement > c) return; var g = gain(self, y); l.push([I.NOMS[m] + ', ' + y.terme + ' mois : ' + arg(y.paiement, 2), g === null ? '' : 'profit ' + arg(g), function () { o.modeNeg = m; }]); });
      if (z.rabais && qui() !== 'fi') l.push(['Rabais de la concession de ' + arg(z.rabais), pf === null ? '' : 'le profit passe à ' + arg(pf - (z.rabais - nombre(o.rabaisConcession))), function () { o.rabaisConcession = String(Math.ceil(z.rabais)); }]);
      l.forEach(function (y) { rep.appendChild(h('li', [h('span', [y[0], y[1] && pf !== null ? h('small', { text: y[1] }) : null]), h('button.btn.petit', { type: 'button', text: 'Appliquer', 'aria-label': 'Appliquer : ' + y[0], onclick: function () { y[2](); self.edCible = ''; self.tauxAuto(); self.tout(); } })])); });
      if (!l.length) rep.appendChild(h('li', 'Aucun changement seul ne suffit.'));
    };
    i.addEventListener('input', remplir); this.edViseRemplir = remplir;
    return h('div.ed-viser', [h('div.champ', [h('label', { 'for': 'ed-vise', text: 'Le client veut payer (par mois)' }), i]), rep]);
  };
  /* Les conseils et la grille durée × comptant attendent derrière un bouton : l'écran reste le calcul et le paiement. */
  P0.edClassique = function (hero, r, k) {
    var self = this, b = h('div.ed-plus');
    if (D.conseils) b.appendChild(h('button.btn', { type: 'button', text: 'Conseils d\'Einstein', onclick: function () { self.edFenetre('Conseils d\'Einstein', function () { return D.conseils.carte(self, self.r, self.modeChoisi(self.r), Object.assign({}, OUTILS, { option: function (m) { return self.edOption(m); } })); }); } }));
    b.appendChild(h('button.btn', { type: 'button', text: 'Comparer durées et comptants', onclick: function () { self.edFenetre('Comparer durées et comptants', function () { return self.edGrille(self.r, self.modeChoisi(self.r)); }); } }));
    (hero.querySelector('.dk-s-txt') || hero).appendChild(b);
  };
  P0.edFenetre = function (titre, faire) {
    var self = this, z = h('div.dk-page.ed-fen'); z.appendChild(faire()); this.edFen = { z: z, faire: faire };
    A.modale({ titre: titre, large: true, proteger: false, sansFocus: true, corps: z, boutons: [{ texte: 'Revenir à la transaction', classe: 'primaire' }], onFermer: function () { self.edFen = null; } });
  };
  P0.ecran = function (el, r) {
    base.ecran.call(this, el, r); var cli = this.onglet === 'client', n = neuf(), rien = !n || (this.flotte && !cli); this.elRes.classList.toggle('ed-ecran', RECU && !rien && !cli); if (rien) return;
    var self = this, o = this.o, k = this.modeChoisi(r), hero = el.querySelector('.dk-s-hero'), l = (o.options || []).slice(0, 3);
    if (!cli && !RECU) { this.edClassique(hero, r, k); return; }
    if (!cli) { var d = h('div.ed-droite'); hero.parentNode.insertBefore(d, hero); d.appendChild(hero); if (D.conseils) d.appendChild(D.conseils.carte(this, r, k, Object.assign({}, OUTILS, { option: function (m) { return self.edOption(m); } }))); d.appendChild(this.edGrille(r, k)); if (this.edCible && this.edViseRemplir) this.edViseRemplir(); return; }
    var vus = l.map(function (q) { return { q: q, x: calc(self, q.m, q.t, q.c, q.km) }; }).filter(function (y) { return y.x.possible || y.q.m === 'comptant'; }); if (vus.length < 2) return;
    var ici = this.edOption(k); hero.hidden = true;
    hero.parentNode.insertBefore(h('section.ed-cartes', vus.map(function (y) {
      var q = y.q, x = y.x, c = q.m === 'comptant', on = memeOption(q, ici), dd = function (a, b) { return [h('dt', { text: a }), h('dd', { text: b })]; };
      return h('div.ed-carte' + (on ? '.pris' : ''), [h('h2', { text: { banque: 'Prêt de la banque', gm: 'Prêt GM', rcl: 'Prêt GM', quasi: 'Prêt GM', location: 'Location', comptant: 'Achat comptant' }[q.m] }), h('b.ed-paie', { text: arg(c ? x.total : I.parFrequence(x, o.freq), 2) }), h('small', { text: c ? 'à payer, taxes comprises' : (I.LF[o.freq] ? I.LF[o.freq].toLowerCase() : 'par mois') + ', taxes comprises' }),
        h('dl', [].concat(c ? [] : dd('Durée', q.t + ' mois'), c ? [] : dd('Taux', I.pct(x.taux || 0)), c ? [] : dd('Comptant', q.c ? arg(q.c) : 'aucun'), q.m === 'location' ? dd('Km par année', A.fmtNombre(q.km || o.km)) : [], c ? [] : dd(q.m === 'location' ? 'Payé pendant la location' : 'Payé en tout', arg(x.cout)), q.m === 'location' ? dd('À la fin', 'remettre ou racheter') : [])),
        h('button.btn' + (on ? '' : '.primaire'), { type: 'button', 'aria-pressed': String(on), text: on ? '✓ Choisie' : 'Choisir', onclick: function () { if (on) return; self.edPrendre(q); if (self.id && String(o.client || '').trim()) self.presenter('client'); } })]);
    })), hero);
  };

  /* Chacun ses cases : le F&I ne change pas le prix ni l'échange, le représentant ne change pas les produits. La direction change tout. */
  P0.calculer = function () {
    base.calculer.call(this); if (this.elNouv) this.elNouv.style.display = !neuf() && /^(transaction|negocier)$/.test(this.onglet) && (!this.v || this.calculLibre()) ? 'none' : ''; if (this.detruit || !this.elLeviers) return; var n = neuf(), w = n ? qui() : 'dir', on = this.onglet, fi = w === 'fi' && !!this.v && /^(transaction|negocier|programmes)$/.test(on);
    if (!this.ecranVu || !n) this.elRes.classList.remove('ed-ecran');
    this.elLeviers.inert = fi; if (fi) this.elForm.inert = true; var bloque = (fi && on !== 'transaction') || (w === 'rep' && /^(fi|gm|reclam)$/.test(on)) || (w === 'fi' && on === 'prepa'); this.elCorps.inert = bloque;
    var t = fi ? 'Le prix et l\'échange viennent du représentant. Retournez-lui le dossier pour les changer.' : bloque ? (w === 'rep' ? 'Cette étape est au F&I. Vous pouvez la lire.' : 'Cette étape est au représentant. Vous pouvez la lire.') : '';
    if (this.elVerrou) { if (this.elVerrou.parentNode) this.elVerrou.parentNode.removeChild(this.elVerrou); this.elVerrou = null; }
    if (t) { this.elVerrou = h('p.ed-verrou.ed-' + (fi || (bloque && w === 'fi') ? 'rep' : 'fi'), { text: t }); this.elRes.insertBefore(this.elVerrou, this.elRes.firstChild); }
  };

  /* ------------------------------------------------------------ Le style */
  /* ------------------------------------------------------------ Le reçu à droite : une partie à la fois, le reçu sert de menu */
  base.pageStock = P0.pageStock;
  base.placer = P0.placer;
  /* « Représentant » vu par la direction : jamais le coûtant ni le profit */
  base.montants = P0.montants;
  P0.montants = function () { return !(neuf() && qui() === 'rep') && base.montants.call(this); };
  /* La direction qui regarde « Représentant » voit la valeur comme lui : à lire seulement. */
  base.valeurVerrou = P0.valeurVerrou;
  P0.valeurVerrou = function () { return base.valeurVerrou.call(this) || qui() === 'rep'; };
  P0.placer = function () { base.placer.call(this); if (this.enRecu() && !this.formOuvert) { this.elCols.style.gridTemplateColumns = 'minmax(0, 1fr)'; this.elForm.hidden = true; } };
  var edCalc = P0.calculer, edEntete = P0.entete;
  var PARTIES = [['client', 'Client'], ['vehicule', 'Véhicule'], ['prix', 'Prix'], ['rabais', 'Rabais'], ['echange', 'Échange'], ['taxes', 'Taxes et frais'], ['payer', 'Paiement']];
  function clientDe(v) { return String(v.o.client || '').trim(); }
  function vehDe(v) { return [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ') || v.vin || ''; }
  P0.enRecu = function () { return RECU && neuf() && !!this.v && !this.flotte && !/^(suivi|paiement|contrats|client|programmes)$/.test(this.onglet); };
  P0.estRapide = function () { return qui() === 'dir' && this.edMode !== 'transaction' && !this.id && !clientDe(this); };
  P0.versPartie = function (p) {
    this.partie = p; if (this.formOuvert) { this.formOuvert = false; this.placer(); }
    this.onglet = 'transaction'; this.calculer(); if (window.innerWidth < 1000) window.scrollTo(0, 0);
  };
  P0.edOu = function () {
    var x = { etape: this.suivi.etape, terminee: this.suivi.terminee, offre: this.suivi.offre, vin: this.v && this.v.vin }, k = phase(x, this.o);
    return { x: x, k: k, g: k < 4 && x.etape !== 'perdu' ? gestes(x, this.o)[k].filter(function (y) { return !y.fait; })[0] : null };
  };
  /* Ouvrir un client = reprendre la transaction où elle était rendue */
  P0.reprendreIci = function () {
    this.edMode = 'transaction'; this.edClientOk = true; this.edVieux = null;
    if (!neuf() || !this.v) { this.onglet = 'etat'; return; }
    var e = this.edOu(), g = e.g, w = qui(), va = g ? (g.va || (g.etape ? 'transaction' : 'etat')) : 'etat';
    if (g && w !== 'dir' && PH[e.k].de !== w) va = 'etat';
    if (va === 'offre') va = 'transaction';
    this.onglet = va; if (va === 'transaction') this.partie = !clientDe(this) ? 'client' : !nombre(this.o.prix) ? 'prix' : 'payer';
  };
  P0.entete = function () {
    var z = edEntete.call(this), self = this, a = this.elNouv; if (!neuf() || !a || !a.parentNode) return z;
    var b = h('button.btn.primaire', { type: 'button', text: '+ Nouvelle transaction', onclick: function () { self.edMode = 'transaction'; self.edClientOk = false; self.edVieux = null; self.edLead = ''; self.partie = 'prix'; self.quitter('transaction'); } });
    a.parentNode.replaceChild(b, a); this.elNouv = b;
    b.parentNode.insertBefore(h('button.btn', { type: 'button', text: 'Suivi des clients', onclick: function () { if (self.v) self.quitter('suivi'); else { self.onglet = 'suivi'; self.calculer(); } } }), b);
    if (qui() === 'dir') b.parentNode.insertBefore(h('button.btn', { type: 'button', text: 'Calcul rapide', title: 'Sans client, rien n\'est sauvegardé', onclick: function () { self.edMode = 'rapide'; self.edVieux = null; self.partie = 'payer'; self.quitter('transaction'); } }), b);
    return z;
  };
  P0.pageStock = function (el) {
    var self = this; if (!neuf()) return base.pageStock.call(this, el);
    var rapide = qui() === 'dir' && this.edMode !== 'transaction';
    if (!rapide && !this.edClientOk && !this.edVieux) { this.pageQui(el); return; }
    el.appendChild(h('div.ep-bandeau', [
      h('div', [h('strong', { text: rapide ? 'Calcul rapide' : clientDe(this) || 'Client sans nom' }), h('small', { text: rapide ? 'Rien n\'est sauvegardé. Choisissez un véhicule.' : this.edLead ? 'Demande reçue : ' + this.edLead : 'Choisissez le véhicule.' })]),
      this.edVieux ? h('button.btn', { type: 'button', text: 'Garder le véhicule actuel', onclick: function () { self.v = self.edVieux; self.edVieux = null; self.tout(); } })
        : rapide ? null : h('button.btn', { type: 'button', text: 'Changer de client', onclick: function () { self.edClientOk = false; self.calculer(); } })]));
    return base.pageStock.call(this, el);
  };
  P0.pageQui = function (el) {
    var self = this, o = this.o;
    var n = h('input.saisie', { type: 'text', id: 'ep-nom', autocomplete: 'off', value: o.client || '' }), t = h('input.saisie', { type: 'tel', id: 'ep-tel', autocomplete: 'off', value: o.telephone || '' });
    var liste = h('div.ep-clients', { 'data-sans-cycle': '' }), zone = h('div.ep-qui'), deja = [], leads = null;
    var suite = function () { if (!n.value.trim()) { A.toast('Inscrivez le nom du client.', 'erreur'); n.focus(); return; } o.client = n.value.trim(); o.telephone = t.value.trim(); self.edLead = ''; self.edClientOk = true; self.calculer(); window.scrollTo(0, 0); };
    zone.appendChild(h('section.dk-bloc', [h('h2', 'Pour quel client ?'), h('div.ep-champs', [h('div.champ', [h('label', { 'for': 'ep-nom', text: 'Nom' }), n]), h('div.champ', [h('label', { 'for': 'ep-tel', text: 'Téléphone' }), t]), h('button.btn.primaire', { type: 'button', text: 'Continuer ›', onclick: suite })])]));
    [n, t].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter') suite(); }); });
    zone.appendChild(liste); el.appendChild(zone);
    var rang = function (nom, sous, geste, f) { return h('button.ep-client', { type: 'button', onclick: f }, [h('span', [h('strong', { text: nom || 'Sans nom' }), h('small', { text: sous || '' })]), h('em', { text: geste })]); };
    var dessine = function () {
      A.vider(liste); var m = I.norm(n.value).trim(), ok = function (x) { return !m || I.norm(x).indexOf(m) >= 0; };
      var d = deja.filter(function (x) { return x.etape !== 'perdu' && ok(x.client || ''); }).slice(0, m ? 8 : 4);
      var l = (leads || []).filter(function (x) { return ok([x.nom, x.vehicule].join(' ')); }).slice(0, 8);
      if (d.length) { liste.appendChild(h('h3', 'Déjà en cours')); d.forEach(function (x) { liste.appendChild(rang(x.client, x.vehicule, 'Continuer ›', function () { self.ouvrirDossier(x.id, zone, function () { self.calculer(); }); })); }); }
      if (l.length) {
        liste.appendChild(h('h3', 'Demandes reçues (leads)'));
        l.forEach(function (x) { var s = [x.vehicule, x.source].filter(Boolean).join(' · '); liste.appendChild(rang(x.nom, s, 'Importer ›', function () { o.client = x.nom || ''; o.telephone = x.telephone || ''; self.edLead = s; self.edClientOk = true; self.calculer(); window.scrollTo(0, 0); })); });
      } else if (leads === null) liste.appendChild(h('p.dk-aide', 'Lecture des demandes reçues…'));
    };
    n.addEventListener('input', dessine); dessine();
    var vif = function () { return !self.detruit && zone.isConnected; };
    this.lireSauvees({}).then(function (x) { deja = x || []; if (vif()) dessine(); }, function () {});
    A.get({ crmLeads: 1 }, { secours: false, delai: 45000 }).then(function (d) { leads = (d && d.leads) || []; if (vif()) dessine(); }, function () { leads = []; if (vif()) dessine(); });
    setTimeout(function () { if (vif()) n.focus(); }, 30);
  };
  P0.edPart = function (p) {
    var self = this, o = this.o;
    if (p === 'client') {
      var ch = function (k, lib, type) {
        var i = h('input.saisie', { type: type, id: 'ep-' + k, value: o[k] || '' });
        i.addEventListener('change', function () { o[k] = i.value.trim(); if (k === 'client' && o[k]) self.edMode = 'transaction'; setTimeout(function () { if (!self.detruit) self.recu(self.r); }, 0); });
        return h('div.champ', [h('label', { 'for': 'ep-' + k, text: lib }), i]);
      };
      return h('section.dk-bloc', [h('h2', 'Le client'), h('div.ep-champs', [ch('client', 'Nom', 'text'), ch('telephone', 'Téléphone', 'tel')])]);
    }
    if (p === 'prix') return h('section.dk-bloc', [h('h2', 'Le prix'), h('div.ep-champs', [this.champ('prix', 'Prix du collant GM'), this.champ('augmentation', 'Augmentation de prix')])]);
    var im = I.imageVeh(this.v);
    return h('section.dk-bloc', [h('h2', 'Le véhicule'), im && im.url ? h('img.ep-photo', { src: im.url, alt: '' }) : null, h('p', [h('strong', { text: vehDe(this.v) })]), h('p.dk-aide', { text: [this.v.stock ? '# ' + this.v.stock : '', this.v.bati ? 'À commander' : this.v.vin].filter(Boolean).join(' · ') }), this.v.bati ? I.listeOptions(this.v) : null,
      this.v.bati ? h('button.btn', { type: 'button', style: { marginRight: '8px' }, text: 'Modifier l\'unité', onclick: function () { self.batir(self.ficheCourte()); } }) : null,
      h('button.btn', { type: 'button', text: 'Changer de véhicule', onclick: function () { self.edVieux = self.v; self.v = null; self.onglet = 'transaction'; self.tout(); window.scrollTo(0, 0); } })]);
  };
  P0.recu = function (r) {
    var self = this, o = this.o, on = this.onglet, tr = on === 'transaction', rap = this.estRapide(), Z = this.zones || {}, z = this.elRecu;
    if (!z || z.parentNode !== this.elRes) { z = this.elRecu = h('aside.ep-recu', { 'aria-label': 'Résumé de la transaction', 'data-sans-cycle': '' }); this.elRes.appendChild(z); }
    z.hidden = false; A.vider(z);
    var M = this.edMontants || {}, k = r ? this.modeChoisi(r) : '', x = r && r.parMode[k];
    Object.keys(Z).forEach(function (q) { if (tr && Z[q].m) M[q] = Z[q].m.textContent; }); this.edMontants = M;
    /* Négocier : même transaction, même reçu. Les montants suivent chaque changement. */
    if (on === 'negocier' && x && r.e) {
      var e0 = r.e, moins = function (n) { return n ? '−' + arg(n) : arg(0); }, net = e0.echange - e0.solde + (k === 'comptant' ? 0 : e0.comptant);
      M = this.edMontants = Object.assign({}, M, { prix: arg(e0.prix + e0.frais + e0.protections), rabais: moins(e0.rabaisConcession + (x.avant || 0) + (x.primes || 0) + (x.gouv || 0)), echange: net > 0 ? moins(net) : net < 0 ? '+' + arg(-net) : arg(0), taxes: k === 'location' ? 'Comprises' : '+' + arg((x.taxes || 0) + (x.luxe || 0)) });
    }
    var prix = nombre(o.prix); if (!prix) M = {};
    var paie = !x || !prix ? '' : k === 'comptant' ? arg(x.total) : x.possible ? arg(I.parFrequence(x, o.freq), 2) : 'à voir';
    var detail = { client: o.telephone || '', vehicule: this.v.stock ? '# ' + this.v.stock : this.v.bati ? 'À commander' : '', payer: !prix ? '' : x && x.possible && k !== 'comptant' ? I.NOMS[k] + ', ' + x.terme + ' mois' : k ? I.NOMS[k] || '' : '' };
    var val = { client: clientDe(this) || 'À inscrire', vehicule: vehDe(this.v), payer: paie };
    var ligne = function (t, d, m, actif, f, non) { z.appendChild(h('button.ep-l' + (actif ? '.on' : ''), { type: 'button', 'aria-current': actif ? 'step' : null, disabled: non ? 'disabled' : null, onclick: f }, [h('span', [t, d ? h('small', { text: d }) : null]), h('em', { text: m || '' })])); };
    PARTIES.forEach(function (p) { if (rap && p[0] === 'client') return; ligne(p[1], detail[p[0]], p[0] in val ? val[p[0]] : M[p[0]], tr && self.partie === p[0], function () { self.versPartie(p[0]); }); });
    if (!rap) {
      var e = this.edOu(), G = gestes(e.x, o), fait = function (i, n) { return G[i] && G[i][n] && G[i][n].fait ? '✓' : ''; };
      z.appendChild(h('p.ep-titre', 'La suite du dossier'));
      [['offre', 'Offre', fait(0, 2)], ['fi', 'Financement', e.k > 1 ? '✓' : ''], ['etat', 'Suivi et livraison', e.k > 2 ? '✓' : ''], ['gm', 'GM', fait(3, 0)], ['reclam', 'Réclamations', fait(3, 2)]].forEach(function (y) {
        ligne(y[1], '', y[2], on === y[0] || (y[0] === 'etat' && on === 'prepa'), function () { if (y[0] === 'offre') self.presenter('offre'); else self.passerA(y[0]); }, !self.id && y[0] !== 'offre');
      });
    }
    var i = -1; PARTIES.forEach(function (p, n) { if (p[0] === self.partie) i = n; }); var suite = null;
    if (rap && on !== 'negocier') suite = ['En faire une transaction ›', function () { self.edMode = 'transaction'; self.edClientOk = true; self.versPartie('client'); }];
    else if (on === 'negocier') suite = ['‹ Retour à la transaction', function () { self.versPartie('payer'); }];
    else if (tr && i >= 0 && i < PARTIES.length - 1) suite = ['Suite : ' + PARTIES[i + 1][1].toLowerCase() + ' ›', function () { self.versPartie(PARTIES[i + 1][0]); }];
    else if (!clientDe(this)) suite = ['Suite : client ›', function () { self.versPartie('client'); }];
    else { var g = this.edOu().g; if (g) suite = [(g.dit || g.t) + ' ›', function () { if (g.etape || g.va === 'offre') self.presenter(g.etape ? 'client' : 'offre'); else self.passerA(g.va || 'etat'); }]; }
    z.appendChild(h('div.ep-fin', [h('small', { text: k === 'comptant' ? 'Total' : I.LF && I.LF[o.freq] ? I.LF[o.freq] : 'Paiement' }), h('b', { text: paie || '—' }), suite ? h('button.btn.primaire', { type: 'button', text: suite[0], onclick: suite[1] }) : null,
      h('div.ep-deux', [h('button.btn', { type: 'button', text: 'Montrer au client', onclick: function () { self.presenter('client'); } }), rap ? null : h('button.btn', { type: 'button', text: 'Sauvegarder', onclick: function () { self.sauver(); } })])]));
  };
  /* « Négocier » reste dans la transaction : rabais et comptant sous la main, rien à recommencer. */
  P0.enTeteNegocier = function () {
    var self = this, o = this.o; if (!this.v || this.flotte) return h('span');
    var ch = function (k, lib) { var i = h('input.saisie', { type: 'text', inputmode: 'decimal', id: 'ep-n-' + k, value: o[k] || '', placeholder: '0', autocomplete: 'off' }); i.addEventListener('change', function () { o[k] = i.value; setTimeout(function () { if (!self.detruit) self.tout(); }, 0); }); return h('div.champ', [h('label', { 'for': 'ep-n-' + k, text: lib }), i]); };
    return h('section.dk-bloc', [h('div.bt-negocie', [h('h2', { text: clientDe(this) ? 'Négocier avec ' + clientDe(this) : 'Négocier' }), h('button.btn', { type: 'button', text: '‹ Retour à la transaction', onclick: function () { self.versPartie('payer'); } })]), h('div.ep-champs', [ch('rabaisConcession', 'Rabais de la concession'), ch('comptant', 'Comptant du client')])]);
  };
  P0.calculer = function () {
    edCalc.call(this); if (this.detruit || !this.elRes) return;
    
    if (neuf() && qui() !== 'dir' && this.el) Array.prototype.forEach.call(this.el.querySelectorAll('button, h2'), function (b) { if (b.textContent.trim() === 'Calcul rapide') b.textContent = 'Transaction'; });var on = this.enRecu(), self = this, tr = on && this.onglet === 'transaction';
    if (tr && !this.partie) this.partie = 'payer';
    if (tr && !nombre(this.o.prix) && !/^(client|vehicule)$/.test(this.partie)) this.partie = 'prix';
    var p = tr ? this.partie : '', fiche = p === 'client' || p === 'vehicule';
    if (on && this.onglet === 'negocier') this.elOnglets.hidden = true;
    this.elRes.classList.toggle('ep-duo', on); this.el.classList.toggle('ep-page', on);
    var garde = this.elPart && this.elPartP === p && this.elPart.contains(document.activeElement);
    if (this.elPart && !garde) { if (this.elPart.parentNode) this.elPart.parentNode.removeChild(this.elPart); this.elPart = null; }
    var cache = function (z, oui) { if (z) z.classList.toggle('ep-cache', !!oui); };
    cache(this.elCorps, tr && p !== 'payer'); cache(this.elPlus, tr && p !== 'payer'); cache(this.elLeviers, tr && (fiche || !nombre(this.o.prix)));
    Object.keys(this.zones || {}).forEach(function (k) { var li = self.zones[k].m && self.zones[k].m.closest('li'); cache(li, tr && k !== p); });
    if (this.edFen && this.r && this.v && !this.edFen.z.contains(document.activeElement && /INPUT/.test(document.activeElement.tagName) ? document.activeElement : null)) { A.vider(this.edFen.z); this.edFen.z.appendChild(this.edFen.faire()); }
    if (!on) { if (this.elRecu) this.elRecu.hidden = true; return; }
    if ((fiche || p === 'prix') && !garde) { this.elPartP = p; this.elPart = h('div.ep-part', [this.edPart(p)]); this.elRes.insertBefore(this.elPart, this.elRes.firstChild); }
    this.recu(this.r);
  };

  function css() {
    if (document.getElementById('css-einstein-desking')) return; var s = document.createElement('style'); s.id = 'css-einstein-desking'; s.textContent = [
      '.ed-plus { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; } .ed-plus .btn { background: transparent; color: #fff; border-color: rgba(255,255,255,.35); } .ed-plus .btn:hover { background: rgba(255,255,255,.12); }',
      '.ed-tete { flex-wrap: wrap; } .ed-titre { display: flex; gap: 12px; align-items: center; } .ed-titre img { flex: none; border-radius: 50%; background: #fff; padding: 3px; border: 1px solid var(--ligne); } .ed-titre h1 { margin: 0; } .ed-roles { flex-basis: 100%; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; font-size: 13.5px; color: var(--encre-3); }',
      '.ed-rep { background: #dbe8fb; color: #0f3b78; } .ed-fi { background: #ebe0f8; color: #50217f; } .ed-tard { background: #fde0dc; color: #8c1d13; } .ed-fait { background: var(--gris-bg); color: var(--encre-3); } .ed-chez { display: inline-block; align-self: flex-start; border-radius: 8px; padding: 3px 9px; font-size: 13px; font-weight: 700; } .ed-chez:not(.ed-rep):not(.ed-fi) { background: var(--gris-bg); color: var(--encre); }',
      '.ed-outils { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 4px; } .dk-page .ed-outils input.saisie { width: 260px; } .dk-page .ed-outils select.saisie { width: 190px; } .ed-coche { display: inline-flex; gap: 6px; align-items: center; font-size: 13.5px; } .ed-gt { display: flex; gap: 10px; align-items: baseline; margin: 18px 0 10px; } .ed-gt h2 { font-size: 18px; margin: 0; } .ed-gt small { color: var(--encre-3); font-size: 14px; }',
      '.ed-tuiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(216px, 1fr)); gap: 14px; } .ed-tuile { display: flex; flex-direction: column; justify-content: space-between; gap: 8px; text-align: left; border: 1px solid var(--ligne); border-radius: 18px; padding: 16px; min-height: 232px; background: var(--carte); color: var(--encre); font: inherit; cursor: pointer; overflow-wrap: anywhere; } .ed-tuile:hover { border-color: var(--vert); box-shadow: 0 0 0 2px var(--vert); } .ed-tuile:focus-visible, .ed-jour:focus-visible, .ed-grille button:focus-visible, .ed-modes button:focus-visible { outline: 3px solid var(--vert); outline-offset: 2px; } .ed-tuile strong { display: block; font-size: 17px; line-height: 1.2; margin-top: 7px; } .ed-tuile small { display: block; color: var(--encre-3); font-size: 13px; } .ed-gros { display: block; font-size: 25px; font-weight: 700; line-height: 1.1; color: var(--vert-fonce); font-variant-numeric: tabular-nums; }',
      '.ed-date.ed-sans { background: #f3f5f6; color: #56636d; } .ed-jours { display: block; font-size: 12px; color: #66737d; margin-top: 4px; }',
      '.ed-pas { display: flex; gap: 4px; margin-bottom: 5px; } .ed-pas i { flex: 1; height: 7px; border-radius: 4px; background: #dde3e7; } .ed-pas .f { background: #8fa3b0; } .ed-pas .o.rep { background: #2563b8; } .ed-pas .o.fi { background: #7b3bb5; } .ed-date { border-radius: 11px; padding: 7px 10px; font-size: 13.5px; line-height: 1.25; } .ed-date b { display: block; }',
      '.ed-cal { background: var(--carte); border: 1px solid var(--ligne); border-radius: 18px; padding: 14px; margin-top: 12px; } .ed-nav { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; } .ed-nav h2 { flex: 1; font-size: 19px; margin: 0; } .ed-nav label { display: inline-flex; gap: 5px; align-items: center; } .ed-mois { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; } .ed-mois > span { font-size: 13px; color: var(--encre-3); padding: 0 6px; }',
      '.ed-jour { display: flex; flex-direction: column; gap: 3px; align-items: stretch; justify-content: flex-start; min-height: 92px; padding: 5px; text-align: left; border: 1px solid var(--ligne); border-radius: 10px; background: var(--carte); color: var(--encre); font: inherit; cursor: pointer; min-width: 0; } .ed-jour.hors { opacity: .45; } .ed-jour.pris { border: 2px solid var(--vert); padding: 4px; } .ed-jour em { font-style: normal; font-size: 13px; width: 25px; height: 25px; border-radius: 50%; display: grid; place-items: center; } .ed-jour.auj em { background: var(--noir); color: #fff; } .ed-jour span { font-size: 12.5px; border-radius: 6px; padding: 2px 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ed-liste { display: grid; gap: 7px; margin-top: 14px; } .ed-liste button { display: flex; justify-content: space-between; gap: 12px; border: 0; border-radius: 10px; padding: 10px 14px; text-align: left; font: inherit; cursor: pointer; } .ed-liste b { display: block; } .ed-liste small { color: var(--encre-3); }',
      '.ed-deux { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; } .ed-col { background: var(--carte); border: 1px solid var(--ligne); border-radius: 16px; padding: 14px; } .ed-col > header { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; border-radius: 11px; padding: 10px 13px; font-size: 16px; } .ed-col > header span { font-size: 13.5px; } .ed-col h3 { font-size: 15px; margin: 16px 0 2px; } .ed-col ul { list-style: none; margin: 0; padding: 0; } .ed-col li { display: flex; gap: 10px; align-items: center; min-height: 46px; padding: 5px 0; border-bottom: 1px solid var(--ligne); } .ed-col li > span:nth-child(2), .ed-col li > label { flex: 1; min-width: 0; } .ed-col li small, .ed-col > small { display: block; color: var(--encre-3); font-size: 13px; } .dk-page .ed-col li input.saisie { width: 158px; } .ed-geste { width: 100%; margin: 12px 0 4px; justify-content: center; } .ed-col.att h3, .ed-col.att li { color: var(--encre-3); }',
      '.ed-pt { width: 22px; height: 22px; flex: none; border: 2px solid #b3bec7; border-radius: 50%; display: grid; place-items: center; font-size: 13px; color: #fff; } .ed-pt.ok { background: var(--vert); border-color: var(--vert); }',
      '.dk-etapes button.ed-e-rep { border-top: 4px solid #2563b8; } .dk-etapes button.ed-e-fi { border-top: 4px solid #7b3bb5; } .dk-etapes[hidden] { display: none; } .ed-e-rep:not(.fait) .dk-num { border-color: #2563b8; color: #0f3b78; } .ed-e-fi:not(.fait) .dk-num { border-color: #7b3bb5; color: #50217f; } .ed-verrou { border-radius: 10px; padding: 10px 14px; margin: 0; font-size: 14px; } .dk-s-elev[inert] { opacity: .65; }',
      '.ed-droite { display: flex; flex-direction: column; gap: 14px; min-width: 0; } .ed-ecran .dk-s-elev .dk-p-etapes > li:last-child .dk-p-zone, .ed-ecran .dk-s-elev .dk-s-vise { display: none; } .ed-calc { height: auto !important; }',
      '@media (min-width: 1000px) { .dk-res.dk-s-deux.ed-ecran { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); } .ed-ecran.dk-s-deux .dk-s-corps > .ed-droite { grid-column: 2; order: 3; } .ed-ecran.dk-s-deux .dk-s-hero { position: relative; top: 0; flex-direction: row; } .ed-ecran.dk-s-deux .dk-s-hero img { position: absolute; width: 50%; height: 100%; -webkit-mask-image: linear-gradient(to right, transparent, #000 75%); mask-image: linear-gradient(to right, transparent, #000 75%); opacity: .55; } .ed-ecran.dk-s-deux .dk-s-hero:not(.x) .dk-s-txt { padding: 20px 24px; } }',
      '.ed-conseil { border: 2px solid #f0c9b8; } .ed-ctete { display: flex; gap: 10px; align-items: center; } .ed-ctete img { flex: none; border-radius: 50%; } .ed-ctete h2 { flex: 1; margin: 0; } .ed-conseil ul { list-style: none; margin: 6px 0 0; padding: 0; } .ed-conseil li { display: flex; justify-content: space-between; gap: 14px; padding: 12px 0; border-top: 1px solid var(--ligne); } .ed-conseil li:first-child { border-top: 0; } .ed-conseil li b { font-size: 15px; } .ed-conseil li p { margin: 3px 0 0; font-size: 14px; line-height: 1.45; } .ed-conseil .ed-dire { font-style: italic; color: var(--encre-3); } .ed-effet { display: inline-block; margin-top: 5px; font-size: 13px; font-weight: 700; color: var(--vert-fonce); } .ed-effet.neg { color: var(--rouge); } .ed-effet.zero { color: var(--encre-3); font-weight: 500; } .ed-gestes { display: flex; flex-direction: column; gap: 6px; flex: none; align-items: stretch; } .ed-gestes .btn { justify-content: center; } @media (max-width: 760px) { .ed-conseil li { flex-direction: column; gap: 8px; } .ed-gestes { flex-direction: row; flex-wrap: wrap; } .ed-ctete { flex-wrap: wrap; } }',
      '.ed-choix { margin: 6px 0 0; padding-left: 20px; } .ed-conseil .ed-choix li { display: list-item; border: 0; padding: 3px 0; } .ed-choix .dk-lien { text-align: left; font-size: 14px; } .ed-choix small, .ed-note { display: block; color: var(--encre-3); font-size: 13px; } .ed-prixg { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; } .dk-page .ed-prixg input.saisie { width: 110px; } .ed-modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 6px; } .ed-modes button { text-align: left; border: 2px solid var(--ligne-forte); border-radius: 10px; background: var(--carte); color: var(--encre); padding: 8px 10px; font: inherit; cursor: pointer; } .ed-modes button.on { border-color: var(--vert); background: var(--vert-clair); } .ed-modes button:disabled { opacity: .55; cursor: not-allowed; } .ed-modes b, .ed-modes small { display: block; } .ed-modes b { font-size: 14px; } .ed-modes small { font-size: 12.5px; color: var(--encre-3); } .ed-modes .ed-mieux { color: var(--vert-fonce); font-weight: 600; }',
      '.ed-profit { margin: 12px 0 0; background: var(--ambre-bg); color: #6B430A; border-radius: 9px; padding: 8px 12px; } .ed-profit.neg b { color: var(--rouge); } .ed-profit small { display: block; } .ed-grille { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 5px; margin: 8px -5px 0; font-variant-numeric: tabular-nums; } .ed-grille th { font-size: 13px; font-weight: 500; color: var(--encre-3); text-align: left; padding: 2px; } .ed-grille th:first-child { width: 62px; } .ed-grille td { padding: 0; } .ed-grille button { position: relative; width: 100%; min-height: 54px; text-align: left; border: 2px solid var(--ligne); border-radius: 9px; background: var(--carte); color: var(--encre); padding: 5px 8px; font: inherit; cursor: pointer; } .ed-grille button.on { border-color: var(--vert); background: var(--vert-clair); } .ed-grille b { display: block; font-size: 16px; white-space: nowrap; } .ed-grille small { color: var(--vert-fonce); font-size: 12.5px; white-space: nowrap; } .ed-grille small.neg { color: var(--rouge); } .ed-grille i { position: absolute; top: -6px; right: -4px; width: 20px; height: 20px; border-radius: 50%; background: var(--noir); color: #fff; font-size: 12px; font-style: normal; display: grid; place-items: center; }',
      '.ed-viser { display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 14px; margin-top: 12px; align-items: start; } .ed-leviers { list-style: none; margin: 0; padding: 0; } .ed-leviers li { display: flex; justify-content: space-between; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--ligne); font-size: 14px; } .ed-leviers small { display: block; color: var(--encre-3); } .ed-options { display: flex; justify-content: space-between; gap: 12px; align-items: center; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--ligne); } .ed-options > div { min-width: 0; } .ed-options b { display: block; font-size: 14px; } .ed-options .btn { flex: none; } .ed-op { display: flex; align-items: center; gap: 4px; } .ed-op .dk-lien { text-align: left; }',
      '.ed-cartes { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; grid-column: 1 / -1; order: 2; } .ed-carte { background: var(--carte); border: 1px solid var(--ligne); border-radius: 16px; padding: 20px; display: grid; align-content: start; gap: 4px; } .ed-carte.pris { border: 3px solid var(--vert); padding: 18px; } .ed-carte h2 { font-size: 17px; margin: 0; } .ed-paie { font-size: clamp(32px, 4vw, 44px); line-height: 1.05; color: var(--vert-fonce); white-space: nowrap; font-variant-numeric: tabular-nums; } .ed-carte > small { color: var(--encre-3); font-size: 14px; } .ed-carte dl { display: grid; grid-template-columns: 1fr auto; gap: 7px 10px; margin: 12px 0; padding-top: 12px; border-top: 1px solid var(--ligne); } .ed-carte dt { color: var(--encre-3); } .ed-carte dd { margin: 0; text-align: right; font-weight: 600; } .ed-carte .btn { justify-content: center; min-height: 44px; }',
      '@media (max-width: 760px) { .ed-deux, .ed-viser { grid-template-columns: minmax(0, 1fr); } .ed-tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .ed-tuile { padding: 12px; border-radius: 15px; min-height: 210px; } .ed-tuile strong { font-size: 15.5px; } .ed-gros { font-size: 20px; } .dk-page .ed-outils input.saisie, .dk-page .ed-outils select.saisie { width: 100%; } .ed-titre img { width: 60px; height: 60px; } .ed-cal { padding: 9px; } .ed-nav h2 { flex-basis: 100%; } .ed-mois { gap: 3px; } .ed-mois > span { padding: 0; text-align: center; } .ed-jour { min-height: 54px; padding: 2px; align-items: center; } .ed-jour.pris { padding: 1px; } .ed-jour span { width: 100%; height: 7px; padding: 0; font-size: 0; background: currentColor; } .ed-grille { border-spacing: 3px; margin: 8px -3px 0; } .ed-grille th:first-child { width: 48px; } .ed-grille th { font-size: 12px; } .ed-grille button { padding: 5px 4px; } .ed-grille b { font-size: 14px; } .ed-grille small { font-size: 12px; } .ed-options { flex-direction: column; align-items: stretch; } .ed-options .btn:not(.petit) { justify-content: center; } }',
      '.ep-cache{display:none!important}',
      '.dk-page .dk-res.ep-duo.ep-duo{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:20px;align-items:start}',
      '.dk-page .dk-res.ep-duo.ep-duo>*{grid-column:1;min-width:0}',
      '.dk-page .dk-res.ep-duo.ep-duo>.dk-s-corps{display:flex;flex-direction:column;gap:16px}',
      '.dk-page .dk-res.ep-duo.ep-duo>.ep-recu{grid-column:2;grid-row:1 / span 30;position:sticky;top:90px}',
      '.ep-recu[hidden]{display:none!important}',
      '.ep-page .dk-etapes,.ep-page .dk-gestes,.ep-page .dk-commencer,.ep-page .dk-tete.simple,.ep-page .dk-s-barre>button{display:none}.ep-clients{display:grid;gap:8px}.ep-rang{display:grid;grid-template-columns:2fr 2fr 1fr 1.3fr auto;gap:18px;align-items:center;width:100%;min-height:72px;padding:12px 18px;border:1px solid var(--bordure);border-radius:14px;background:#fff;font:inherit;font-size:16px;text-align:left;cursor:pointer}.ep-rang:hover{border-color:var(--vert)}.ep-rang strong,.ep-rang small{display:block}.ep-rang strong{font-size:18px}.ep-rang small{font-size:14px;color:var(--encre-3)}.ep-rang em{font-style:normal;font-weight:600;color:var(--vert-fonce);white-space:nowrap}@media(max-width:760px){.ep-rang{grid-template-columns:1fr auto;gap:6px 12px}.ep-rang>span:nth-child(2),.ep-rang>span:nth-child(4){grid-column:1/-1}.ep-rang>em{grid-column:1/-1}}',
      '.ep-recu{background:#F4F6F8;border-radius:16px;padding:10px 0 0;overflow:hidden}',
      '.ep-l{display:flex;justify-content:space-between;align-items:center;gap:14px;width:100%;min-height:50px;padding:6px 20px;border:0;border-bottom:1px solid #E3E7EB;background:none;font:inherit;font-size:16px;text-align:left;cursor:pointer;color:inherit}',
      '.ep-l span{flex:0 0 auto;max-width:55%}.ep-l small{display:block;font-size:14px;color:var(--encre-3)}',
      '.ep-bandeau+.dk-bloc>h2,.ep-bandeau+.dk-bloc>.dk-aide:nth-child(2){display:none}.ep-l em{font-style:normal;font-weight:600;text-align:right;min-width:0;font-variant-numeric:tabular-nums}',
      '.ep-l:hover{background:#fff}.ep-l.on{background:#fff;box-shadow:inset 4px 0 0 var(--vert)}.ep-l[disabled]{color:var(--encre-4);cursor:default;background:none}',
      '.ep-titre{margin:14px 20px 4px;font-size:14px;color:var(--encre-3)}',
      '.ep-fin{padding:16px 20px;border-top:2px solid var(--encre,#141A1F);background:#F4F6F8;display:grid;gap:8px}.ep-fin small{font-size:14px}.ep-fin b{font-size:34px;line-height:1.1;font-variant-numeric:tabular-nums}',
      '.ep-fin .btn{min-height:44px;justify-content:center;white-space:normal}.ep-deux{display:flex;gap:8px}.ep-deux .btn{flex:1}',
      '.ep-qui h3{font-size:16px;margin:18px 0 2px}.ep-clients{display:grid;gap:8px}',
      '.ep-client{display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:60px;padding:8px 18px;border:1px solid #E3E7EB;border-radius:12px;background:#fff;font:inherit;font-size:16px;text-align:left;cursor:pointer;width:100%;color:inherit}',
      '.ep-client:hover{border-color:var(--vert)}.ep-client strong,.ep-client small{display:block}.ep-client small{font-size:14px;color:var(--encre-3)}.ep-client em{font-style:normal;font-weight:600;color:var(--vert-fonce);white-space:nowrap}',
      '.ep-champs{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;align-items:end}.ep-champs .saisie{width:100%;font-size:16px;min-height:44px}.ep-champs .btn{min-height:44px;justify-content:center}',
      '.ep-bandeau{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;padding:12px 18px;margin-bottom:14px;background:#fff;border-radius:14px}.ep-bandeau strong{display:block;font-size:18px}.ep-bandeau small{font-size:14px}',
      '.ep-photo{display:block;width:100%;max-width:420px;border-radius:12px;margin-bottom:10px}',
      '@media (max-width:1000px){.dk-page .dk-res.ep-duo.ep-duo{grid-template-columns:minmax(0,1fr)}.dk-page .dk-res.ep-duo.ep-duo>.ep-recu{grid-column:1;grid-row:auto;position:static;overflow:visible}}'
    ].join('\n'); document.head.appendChild(s);
  }
}());
