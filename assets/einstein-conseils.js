/* einstein-conseils.js — 27 déc. 2026 (Maxime : « qu'Einstein soit intelligent dans le desking, qu'il propose des alternatives et de bonnes
   idées, qu'il comprenne l'essence d'une transaction et comment maximiser les profits avec les meilleures pratiques de l'industrie »).
   Aucun appel payant : chaque idée est recalculée avec les vrais chiffres de la vente. La discussion (AMX.maxai) ne part qu'au clic.
   Pratiques suivies : bouger la durée et le comptant avant le prix ; montrer prêt, location et comptant dès la première proposition ; aller chercher
   tous les rabais ; présenter tous les produits à tous ; garder le client en équité pour la prochaine vente ; vendre d'abord ce qui dort en stock.
   Limites voulues : jamais au-dessus du prix annoncé, produits toujours facultatifs, le coût total pour le client est dit.
   CONFIDENTIEL : jamais un montant ou un taux GM ici. */
(function () {
  'use strict';
  var A = AMX, h = A.h, D = A.desking, I = D && D.interne; if (!I) return;
  var arg = I.arg, nombre = I.nombre;
  function an(m) { var d = new Date(); d.setMonth(d.getMonth() + m); return d.getFullYear(); }
  function maj(t) { t = String(t || ''); return /^(gmc|bmw|ram)$/i.test(t) ? t.toUpperCase() : t.charAt(0).toUpperCase() + t.slice(1); }
  function moins(n) { return arg(Math.abs(n), 2) + (n < 0 ? ' de moins' : ' de plus') + ' par mois'; }

  /* Refus : celui de Dealertrack (toutes les banques qui ont répondu), coché à la main, ou l'offre refusée par le client. */
  function refus(vue) {
    var cr = ((vue.o.parcours || {}).fi || {}).credit, f = vue.suivi.offre, l = A.creditDt && A.creditDt.trouver && vue.o.client ? A.creditDt.trouver(vue.cie, vue.o.client, vue.suivi.depuis || new Date().toISOString()) : null, P = (l && l.preteurs) || [];
    var non = P.filter(function (p) { return p.statut === 'RE'; }).map(function (p) { return p.banque; }), oui = P.some(function (p) { return /^(AP|AC|DB|DR|DI|PS)$/.test(p.statut); });
    if (cr === 'refuse' || (cr !== 'approuve' && non.length && !oui)) return { genre: 'banque', banques: non };
    return f && f.statut === 'refusee' ? { genre: 'client', banques: [] } : null;
  }
  /* Le taux d'un usagé dans Taux Einstein : le plus bas offert à tous, ou celui d'un prêteur de deuxième chance après un refus. */
  var SPECIAL = /SPECIALISE|NEAR PRIME|ICEBERG|AUTOCAPITAL|DEUXIEME CHANCE|2E CHANCE/, RESERVE = /EMPLOY|ARRIVANT|RESIDENT|DETENTEUR|COMPTE|PRET SPL|INDEPENDANT|INDEPENDENT|NIVEAU \d|HONDA|\bVW\b|\bECO\b|\bVE\b|\bEV\b|VERTE?\b|HYBRID|ELECTRI|CLEAN ENERGY/;
  function tauxUsage(vue, a, montant, terme, special) {
    var b = null, prov = vue.o.prov; (vue.banques || []).forEach(function (p) {
      if (p.actif === false || p.enVigueur === false || p.typeTaux !== 'fixe' || p.etat === 'neuf' || p.client === 'affaires') return; var n = I.norm(p.institution + ' ' + p.programme), sp = SPECIAL.test(n);
      if (sp !== !!special || (!sp && (RESERVE.test(n) || RESERVE.test(I.norm(p.exige))))) return; if (prov === 'QC' ? /\bROC\b/.test(n) : /\bQC\b|QUEBEC/.test(n)) return; if ((p.concessions || []).length && p.concessions.indexOf(vue.cie) < 0) return;
      if ((p.anneeMin && a < p.anneeMin) || (p.anneeMax && a > p.anneeMax) || (p.montantMin && montant < p.montantMin) || (p.montantMax && montant > p.montantMax)) return;
      (p.paliers || []).forEach(function (x) { if ((x.termeMin && terme < x.termeMin) || (x.termeMax && terme > x.termeMax) || (x.montantMin && montant < x.montantMin) || (x.montantMax && montant > x.montantMax) || !(x.taux > 0)) return; if (!b || x.taux < b.taux) b = { taux: x.taux, banque: p.institution }; });
    }); return b;
  }
  /* Des véhicules qui font le même travail, toutes marques : le client refusé pour un neuf achète souvent l'usagé d'à côté. */
  var SORTES = [['camion', /SILVERADO|SIERRA|\bF ?(1|2|3)50|\bRAM\b|TUNDRA|TITAN/], ['petit camion', /COLORADO|CANYON|RANGER|TACOMA|FRONTIER|RIDGELINE|GLADIATOR|MAVERICK|SANTA CRUZ/], ['petit VUS', /TRAX|TRAIL ?BLAZER|ENCORE|ENVISTA|KONA|VENUE|HR V|CX 3|KICKS|QASHQAI|TAOS|SELTOS|CROSSTREK|\bX1\b|BOLT|BRONCO SPORT|COMPASS|RENEGADE|ECOSPORT/], ['VUS', /EQUINOX|TERRAIN|ENVISION|TUCSON|TIGUAN|RAV4|CR V|ROGUE|CX 5|ESCAPE|FORESTER|SPORTAGE|CHEROKEE|OUTLANDER|\bXT4\b|\bX3\b|\bQ5\b|IONIQ 5|\bID 4\b|OPTIQ/], ['VUS intermédiaire', /BLAZER|TRAVERSE|ACADIA|ENCLAVE|SANTA FE|PALISADE|ATLAS|PILOT|HIGHLANDER|EXPLORER|PATHFINDER|SORENTO|TELLURIDE|\bXT[56]\b|\bX5\b|CX 9|LYRIQ|VISTIQ/], ['grand VUS', /TAHOE|SUBURBAN|YUKON|ESCALADE|EXPEDITION|SEQUOIA|WAGONEER/], ['fourgon', /EXPRESS|SAVANA|TRANSIT|PROMASTER|SPRINTER/]];
  function sorte(t) { t = ' ' + I.norm(t) + ' '; for (var i = 0; i < SORTES.length; i++) if (SORTES[i][1].test(t)) return SORTES[i][0]; return ''; }
  function nomCie(c) { return { STM: 'Ste-Marie', HAWKS: 'Hawkesbury', BMW: 'BMW Sherbrooke', VW: 'VW Brossard', HYUNDAI: 'Hyundai Longueuil' }[c] || c; }
  function usages(vue, r, ref, rf) {
    var e = r.e, v = vue.v, s = sorte(v.modele), d = A.occMarche && A.occMarche.enCache && A.occMarche.enCache(), l = [], modele = I.norm(v.modele).split(' ')[0]; if (!s || !d) return l;
    (d.vehicules || []).forEach(function (u) {
      var px = u.notre && Number(u.notre.prix); if (!(px > 1000) || !/^(stock|achete)$/.test(u.statut) || sorte(u.modele) !== s) return; var a = Number(u.annee) || 0, m = Math.round(((px - e.echange) * (1 + e.taxePct / 100) + e.solde - e.comptant) * 100) / 100; if (m < 3000) return;
      var q = null, t = 0; [72, 60, 48, 36].some(function (n) { if (n > Math.max(60, e.terme)) return false; q = tauxUsage(vue, a, m, n, rf && rf.genre === 'banque') || (rf && rf.genre === 'banque' ? tauxUsage(vue, a, m, n, false) : null); t = n; return !!q; }); if (!q) return;
      var p = D.calcul.versement(m, q.taux, t); if (!(p > 0) || (ref && p > ref * 0.95)) return;
      l.push({ u: u, prix: px, p: p, t: t, q: q, meme: I.norm(u.modele).indexOf(modele) === 0 ? 1 : 0, profit: vue.montants() && Number(u.cout) > 0 ? px - Number(u.cout) : null });
    });
    /* Même modèle d'abord, notre concession ensuite, puis le plus récent. */
    return l.sort(function (x, y) { return (y.meme - x.meme) || ((y.u.compagnie === vue.cie) - (x.u.compagnie === vue.cie)) || (Number(y.u.annee) - Number(x.u.annee)) || (x.p - y.p); });
  }

  /** Les idées pour cette vente, la meilleure en premier. T = { calc, chg, gain, qui, option } (einstein-desking.js). */
  function idees(vue, r, k, T) {
    var o = vue.o, e = r.e, v = vue.v, x = r.parMode[k], w = T.qui(), compt = k === 'comptant', loc = k === 'location', pret = !compt && !loc, pf = T.gain(vue, x), l = [];
    var met = function (n, z) { z.n = n; l.push(z); }, refaire = function (f) { return function () { f(); vue.tauxAuto(); vue.tout(); }; }, pour = function (c) { var y = I.analyserUn(vue.P, v, Object.assign(vue.entrees(), c), k); return y.possible || compt ? y : null; };
    var rf = refus(vue), ref = compt ? (r.meilleur ? r.meilleur.paiement : 0) : x.paiement;
    if (!compt && !x.possible) return l;
    var mille = pour({ protections: e.protections + 1000 }), parMille = !compt && mille ? mille.paiement - x.paiement : 0;

    if (pf !== null && pf < 0) met(1000, { id: 'perte', titre: 'Vous perdez ' + arg(-pf) + ' sur cette vente', dit: 'Avant de la présenter, reprenez une part du rabais ou de l\'échange, ou vendez des accessoires et des protections.' });

    /* Un refus : la banque ou le client a dit non, il reste des ventes à faire. */
    if (rf && rf.genre === 'banque') {
      met(990, { id: 'refus', titre: 'Crédit refusé' + (rf.banques.length ? ' par ' + rf.banques.slice(0, 3).join(', ') : ''), dit: 'Demandez la raison au prêteur avant de renvoyer la demande : revenu, dette, ou historique ? Un cosignataire règle souvent les deux premières.' });
      var moinsF = compt ? 0 : Math.ceil(x.montant * 0.1 / 500) * 500, mc = moinsF ? pour({ comptant: e.comptant + moinsF }) : null;
      if (mc && mc.possible) met(972, { id: 'refus-mise', titre: 'Renvoyez avec ' + arg(e.comptant + moinsF) + ' de comptant', dit: 'Le prêteur finance 10 % de moins et le paiement tombe à ' + arg(mc.paiement, 2) + '. C\'est ce qui réduit le plus son risque.', dire: '« Avec ' + arg(e.comptant + moinsF) + ' au départ, je peux retourner voir la banque. C\'est possible pour vous ? »', profit: 0, bouton: ['Essayer', refaire(function () { o.comptant = String(e.comptant + moinsF); })] });
      if (!e.credit && I.role) { var qe = [1, 2, 3].map(function (n) { var c = vue.entrees(); c.credit = n; return I.analyserUn(vue.P, v, c, 'quasi'); }).map(function (y, n) { return { y: y, n: n + 1 }; }).filter(function (z) { return z.y.possible; })[0]; if (qe) met(968, { id: 'refus-gm', titre: 'Essayez la Financière GM, crédit moyen', dit: 'Niveau ' + qe.n + ', ' + qe.y.terme + ' mois : ' + arg(qe.y.paiement, 2) + ' par mois. GM y prend des dossiers que les banques refusent.', bouton: ['Voir', refaire(function () { o.credit = qe.n; o.modeNeg = 'quasi'; })] }); }
      var sp = {}; (vue.banques || []).forEach(function (p) { if (p.actif !== false && p.enVigueur !== false && SPECIAL.test(I.norm(p.institution + ' ' + p.programme))) sp[p.institution] = 1; }); sp = Object.keys(sp); if (sp.length && w !== 'rep') met(940, { id: 'refus-special', titre: 'Un prêteur de deuxième chance', dit: 'Dans Taux Einstein : ' + sp.slice(0, 4).join(', ') + '. Taux plus haut : montrez-lui le coût total.' });
    } else if (rf) met(990, { id: 'refus', titre: 'Le client a refusé l\'offre', dit: 'Ne baissez pas le prix tout de suite. Demandez ce qui bloque : le paiement, le véhicule, l\'échange ou le moment ?', dire: '« Si on réglait ça, est-ce qu\'on ferait affaire aujourd\'hui ? »' });
    var us = usages(vue, r, ref, rf); if (us.length) {
      var u1 = us[0], ligneU = function (z) { return [z.u.annee, maj(z.u.marque), z.u.modele, z.u.versionLibelle || z.u.version].filter(Boolean).join(' ') + (z.u.km ? ', ' + A.fmtNombre(z.u.km) + ' km' : '') + ', ' + arg(z.prix) + ' : ' + arg(z.p, 2) + ' par mois, ' + z.t + ' mois à ' + I.pct(z.q.taux) + (z.u.compagnie !== vue.cie ? ' (' + nomCie(z.u.compagnie) + ')' : ''); };
      met(rf ? 980 : 540, { id: 'usage', titre: 'Un usagé semblable à ' + arg(u1.p, 2) + ' par mois', dit: ref ? arg(ref - u1.p, 2) + ' de moins par mois que le neuf.' : '', liste: us.slice(0, 3).map(function (z) { return { t: ligneU(z), profit: w === 'rep' ? null : z.profit, clic: function () { window.open(location.pathname + '#/inventaire/usage?vin=' + z.u.vin, '_blank'); } }; }), note: 'Prix affiché sur le site, taxes comprises dans le paiement' + (rf && rf.genre === 'banque' ? '. Le taux dépendra de son crédit.' : '.') });
    }

    /* 1. Reprendre le rabais : durée ou comptant, au même paiement. */
    if (w !== 'fi' && !compt && e.rabaisConcession >= 100) {
      var sans = Object.assign(vue.entrees(), { rabaisConcession: 0 }), z = I.viser(vue.P, v, sans, k, x.paiement);
      var part = pf !== null ? e.rabaisConcession / (pf + e.rabaisConcession) : 0, donne = pf !== null && pf > 0 ? 'Il a coûté ' + Math.round(part * 100) + ' % du profit. ' : '';
      if (z && z.comptant && z.comptant - e.comptant <= 8000) met(920, { id: 'rabais', titre: 'Reprenez votre rabais de ' + arg(e.rabaisConcession), dit: donne + 'Le même paiement s\'obtient sans rabais, avec ' + arg(z.comptant) + ' de comptant.', dire: '« Pour rester à ce paiement, vous pouvez mettre ' + arg(z.comptant) + ' au départ. Ça vous va ? »', profit: e.rabaisConcession, bouton: ['Essayer', refaire(function () { o.rabaisConcession = ''; o.comptant = String(Math.ceil(z.comptant)); })] });
      else if (z && z.terme) { var lg = I.analyserUn(vue.P, v, Object.assign({}, sans, { terme: z.terme.mois, tauxBanque: sans.banqueParTerme ? sans.banqueParTerme[z.terme.mois] : sans.tauxBanque }), k); met(900, { id: 'rabais', titre: 'Reprenez votre rabais de ' + arg(e.rabaisConcession), dit: donne + 'Sans rabais, à ' + z.terme.mois + ' mois, il paie ' + arg(z.terme.paiement, 2) + '. En tout, il paiera ' + arg(lg.cout - x.cout) + ' de plus : dites-le-lui.', profit: e.rabaisConcession, bouton: ['Essayer', refaire(function () { o.rabaisConcession = ''; o.terme = z.terme.mois; })] }); }
    }

    /* 2. L'argent des autres : rabais oubliés, seuils, questions à poser, dates. Le profit ne bouge pas. */
    var question = false;
    (r.propositions || []).forEach(function (p) {
      var g = p.gain || {}, vaut = Math.max(compt ? 0 : loc ? 0 : g.total || 0, compt ? g.comptant || 0 : 0), txt = loc && g.loc > 0.5 ? arg(g.loc, 2) + ' de moins par mois' : vaut > 1 ? arg(vaut) + ' de moins pour lui' : '';
      if (p.type === 'oublie' && txt) met(860, { id: 'oublie', titre: p.titre, dit: 'Le client y a droit : ' + txt + '. Ce rabais a été retiré à la main.', profit: 0, bouton: ['Le remettre', refaire(function () { delete o.retires[p.id]; })] });
      if (p.type === 'seuil' && w !== 'fi') met(850, { id: 'seuil', titre: p.titre, dit: 'Un petit effort de votre part en débloque un gros du gouvernement.', profit: -(p.action.rabais - e.rabaisConcession), bouton: ['Essayer', refaire(function () { o.rabaisConcession = String(p.action.rabais); })] });
      if (p.type === 'question' && !question && txt) { question = true; met(800, { id: 'question', titre: 'Posez-lui cette question', dit: p.titre + ' Si oui, ' + txt + (p.preuve ? '. Preuve : ' + String(p.preuve).replace(/[\s.]+$/, '') : '') + '.', profit: 0, bouton: ['Oui, il y a droit', refaire(function () { o.conds[p.action.cond] = true; })], autre: ['Non', refaire(function () { o.conds[p.action.cond] = false; })] }); }
      if (p.type === 'terme' && k === 'gm' && p.detail.total > 0) met(760, { id: 'terme60', titre: p.titre, dit: 'Le paiement passe à ' + arg(p.detail.mois, 2) + ', mais il paie ' + arg(p.detail.total) + ' de moins en tout, et il sera prêt à changer plus tôt.', profit: 0, bouton: ['Essayer', refaire(function () { o.terme = 60; })] });
      if (p.type === 'urgence') met(780, { id: 'urgence', titre: p.titre, dit: 'Après cette date, il perd ' + arg(Math.max(-(g.total || 0), -(g.comptant || 0))) + '. C\'est une vraie raison de signer maintenant.', profit: 0 });
      if (p.type === 'km' && loc && g.loc > 3) met(520, { id: 'km', titre: p.titre, dit: arg(g.loc, 2) + ' de moins par mois. Demandez-lui combien il roule vraiment.', profit: 0, bouton: ['Essayer', refaire(function () { o.km = p.action.km; })] });
    });

    /* 3. Toujours trois choix : le client compare vos propositions entre elles, pas avec celles d'un concurrent. */
    var trois = troisChoix(vue, r, k, T);
    if ((o.options || []).length < 2 && trois.length > 1) met(820, { id: 'trois', titre: 'Montrez-lui ' + (trois.length > 2 ? 'trois' : 'deux') + ' choix plutôt qu\'un prix', dit: trois.map(function (q) { var y = T.calc(vue, q.m, q.t, q.c, q.km); return I.NOMS[q.m] + (q.t ? ' ' + q.t + ' mois' : '') + ' : ' + (q.m === 'comptant' ? arg(y.total) : arg(y.paiement, 2)); }).join(' ; ') + '.', dire: '« Laquelle vous convient le mieux ? »', profit: null, bouton: ['Préparer les choix', function () { o.options = trois; vue.calculer(); }] });

    /* 4. La location : souvent le paiement le plus bas, et un client qui revient. */
    var lo = r.parMode.location;
    if (!loc && lo.possible && (compt || lo.paiement < x.paiement - 5)) met(compt ? 610 : 700, { id: 'location', titre: 'Proposez la location ' + lo.terme + ' mois', dit: arg(lo.paiement, 2) + ' par mois' + (compt ? '' : ', ' + moins(lo.paiement - x.paiement)) + '. Il revient en ' + an(lo.terme) + ' : une autre vente.', bouton: ['Voir', refaire(function () { o.modeNeg = 'location'; })] });
    if (compt && r.meilleur) met(690, { id: 'comptant', titre: 'Montrez aussi un paiement', dit: I.NOMS[r.meilleur.mode] + ', ' + r.meilleur.terme + ' mois : ' + arg(r.meilleur.paiement, 2) + '. Un client qui paie comptant garde ainsi son argent, si le taux lui convient.', bouton: ['Voir', refaire(function () { o.modeNeg = r.meilleur.mode; })] });

    /* 5. L'échange. */
    if (!e.echange && !(o.echanges || []).length && w !== 'fi') met(740, { id: 'echange', titre: 'Demandez s\'il a un véhicule à échanger', dit: 'Chaque 10 000 $ d\'échange lui épargne ' + arg(10000 * r.e.taxePct / 100) + ' de taxes, et vous donne un usagé à revendre.', dire: '« Qu\'est-ce que vous conduisez en ce moment ? »' });
    if (e.solde > e.echange && e.solde) met(870, { id: 'dette', titre: 'La dette dépasse son échange de ' + arg(e.solde - e.echange), dit: 'Ce montant s\'ajoute au prêt et peut faire refuser le dossier. Demandez un comptant qui le couvre, ou regardez un véhicule moins cher.', profit: 0, bouton: compt || e.comptant >= e.solde - e.echange ? null : ['Couvrir avec un comptant', refaire(function () { o.comptant = String(Math.ceil(e.solde - e.echange)); })] });

    /* 6. Produits (F&I) et accessoires (représentant) : tous, à chaque client. */
    var noms = I.norm((o.produits || []).map(function (y) { return y.nom; }).join(' ')), manque = [['Garantie prolongée', /GARANTIE/], ['Pneus et jantes', /PNEU|JANTE/], ['Antirouille', /ANTIROUILLE/]].filter(function (y) { return !y[1].test(noms); }).map(function (y) { return y[0]; });
    if (w !== 'rep' && manque.length) met(w === 'fi' ? 950 : 660, { id: 'produits', titre: 'Présentez tous les produits', dit: 'Pas encore dans le calcul : ' + manque.join(', ').toLowerCase() + '. ' + (parMille ? 'Chaque 1 000 $ ajoute ' + arg(parMille, 2) + ' par mois. ' : '') + 'Le client choisit ; chaque produit est facultatif et montré à part.', bouton: vue.id ? ['Ouvrir les produits', function () { vue.allerA('fi'); }] : null });
    if (w !== 'rep' && !compt && manque.indexOf('Garantie prolongée') >= 0) met(w === 'fi' ? 960 : rf ? 400 : 810, { id: 'garantie', titre: 'Donnez le paiement avec la garantie prolongée', dit: 'Montrez les deux paiements, avec et sans, et le prix de la garantie. Le client compare et choisit.', saisie: { val: A.memo.lire('desk_prix_garantie', ''), texte: function (n) { var y = pour({ protections: e.protections + n }); return y ? 'Avec : ' + arg(y.paiement, 2) + ' par mois. Sans : ' + arg(x.paiement, 2) + '. Différence : ' + arg(y.paiement - x.paiement, 2) + '.' : ''; }, fait: function (n) { A.memo.ecrire('desk_prix_garantie', String(n)); (o.produits || (o.produits = [])).push({ nom: 'Garantie prolongée', prix: String(n), cout: '' }); vue.tout(); } } });
    if (w !== 'fi' && !(o.accessoires || []).some(function (y) { return nombre(y.prix); })) met(600, { id: 'accessoires', titre: 'Proposez les accessoires maintenant', dit: (parMille ? 'Chaque 1 000 $ ajoute seulement ' + arg(parMille, 2) + ' par mois' : 'Il paie déjà le véhicule') + ' : plus facile aujourd\'hui qu\'après la livraison.', bouton: ['Ajouter', function () { vue.ouvrirSaisie('Accessoires'); }] });

    /* 7. Une autre unité du même modèle : plus vieille en stock, ou plus payante. */
    var a = w === 'fi' ? null : autreUnite(vue, r, k, x);
    if (a) met(a.score, { id: 'stock', titre: (v.enStock ? 'Regardez aussi' : 'Celui-ci n\'est pas en stock. Prêt à livrer :') + ' le # ' + (a.v.stock || a.v.vin.slice(-8)) + (a.v.compagnie !== v.compagnie ? ', à ' + nomCie(a.v.compagnie) : ''), dit: [a.v.annee, a.v.modele, a.v.version, a.v.couleur].filter(Boolean).join(' ') + (compt ? '' : ', ' + arg(a.y.paiement, 2) + ' par mois') + '. ' + (a.jours > (Number(v.jours) || 0) ? a.jours + ' jours en stock, contre ' + (Number(v.jours) || 0) + ' pour celui-ci.' : '') + (a.v.compagnie !== v.compagnie ? ' À faire venir de l\'autre concession.' : ''), profit: a.gain, bouton: ['Voir ce véhicule', function () { if (a.v.compagnie === v.compagnie) { vue.prendre(a.v.vin); return; } window.open(location.pathname + '#/inventaire/neufs?vin=' + a.v.vin, '_blank'); }] });
    if (Number(v.jours) >= 120) met(500, { id: 'age', titre: v.jours + ' jours en stock', dit: 'Il coûte des intérêts chaque mois. Mieux vaut le vendre aujourd\'hui avec un profit plus mince que l\'attendre.' });

    /* 8. Comptant, durée, fréquence, repère. */
    if (!compt && !e.comptant) { var m2 = pour({ comptant: 2000 }); if (m2) met(580, { id: 'mise', titre: 'Demandez un comptant avant de toucher au prix', dit: 'Avec 2 000 $, le paiement baisse de ' + arg(x.paiement - m2.paiement, 2) + '. Votre profit ne bouge pas.', dire: '« Combien pensiez-vous mettre au départ ? »', profit: 0, bouton: ['Essayer 2 000 $', refaire(function () { o.comptant = '2000'; })] }); }
    if (pret && o.terme >= 84) { var ct = T.calc(vue, k, 72, e.comptant); if (ct.possible) met(430, { id: 'court', titre: 'Montrez aussi 72 mois', dit: arg(ct.paiement - x.paiement, 2) + ' de plus par mois, mais ' + arg(x.cout - ct.cout) + ' de moins en tout. Il doit moins, plus vite : il pourra changer plus tôt.', profit: 0, bouton: ['Essayer', refaire(function () { o.terme = 72; })] }); if (ct.possible && x.cout <= ct.cout) l.pop(); }
    if (!nombre(o.actuel) && !compt && w !== 'fi') met(560, { id: 'actuel', titre: 'Demandez son paiement actuel', dit: 'Vous vendrez la différence par mois, pas le prix au complet.', dire: '« Vous payez combien en ce moment ? »', bouton: ['Inscrire', function () { vue.ouvrirSaisie('Client', 'actuel'); }] });
    if (!compt && o.freq === 12) met(300, { id: 'freq', titre: 'Montrez-le aux 2 semaines', dit: arg(I.parFrequence(x, 26), 2) + ' : ça suit sa paie. Le montant par mois reste affiché.', profit: 0, bouton: ['Afficher', refaire(function () { o.freq = 26; })] });

    /* 9. Québec : les concessionnaires ne peuvent plus distribuer l'assurance de remplacement (F.P.Q. no 5) dès le 1er janvier 2027 (AMF). */
    if (vue.cie === 'STM' && /REMPLACEMENT/.test(noms) && (e.date || '') >= '2027-01-01') met(990, { id: 'fpq5', titre: 'Protection de remplacement : vérifiez avant de vendre', dit: 'Au Québec, un concessionnaire ne peut plus vendre l\'assurance de remplacement (F.P.Q. no 5) depuis le 1er janvier 2027.' });
    return l.sort(function (p, q) { return q.n - p.n; });
  }

  /* La proposition actuelle, puis la location ou un prêt différent, puis une durée différente. */
  function troisChoix(vue, r, k, T) {
    var o = vue.o, ici = T.option(k), l = [ici], c = nombre(o.comptant), ok = function (q) { var y = T.calc(vue, q.m, q.t, q.c, q.km); return y.possible && y.paiement > 0 && !l.some(function (z) { return z.m === q.m && z.t === q.t; }); }, met = function (q) { if (l.length < 3 && ok(q)) l.push(q); };
    var pr = r.meilleur ? r.meilleur.mode : 'banque';
    met({ m: 'location', t: o.termeLoc, c: c, km: o.km }); if (k === 'location' || k === 'comptant') met({ m: pr, t: o.terme, c: c, km: 0 }); else met({ m: k === 'gm' ? (r.parMode.rcl.possible ? 'rcl' : 'banque') : 'gm', t: o.terme, c: c, km: 0 });
    var base = k === 'location' || k === 'comptant' ? pr : k; [o.terme >= 72 ? 60 : 84, 72, 48].forEach(function (t) { met({ m: base, t: t, c: c, km: 0 }); }); return l;
  }

  function autreUnite(vue, r, k, x) {
    var o = vue.o, v = vue.v, t = D.calcul.traits(v), voit = vue.montants(), base = vue.entreesCommunes(), ici = Number(v.jours) || 0, m0 = voit && nombre(o.cout) ? r.e.prix - r.e.augmentation - nombre(o.cout) : null, l = [], ref = k === 'comptant' ? x.total : x.paiement;
    var dispo = !!v.enStock; I.cies().reduce(function (z, c) { return z.concat(vue.stock(c)); }, []).forEach(function (u) {
      if (u.vin === v.vin || !Number(u.prix)) return; var tu = D.calcul.traits(u); if (!tu.modele || tu.modele !== t.modele || tu.cab !== t.cab) return;
      var i = vue.infoVehicule(u), g = i.res.choix ? i.res.choix.g : null, km = g && g[o.km], rr = km && km[o.termeLoc] ? km[o.termeLoc][1] : 0;
      var y = I.analyserUn(vue.P, u, Object.assign({}, base, { prix: Number(u.prix), pdsf: i.pdsf, pdsfBase: i.base, transport: i.transport, pdsfTransport: i.pdsf + i.transport, residuelPct: rr }), k), val = k === 'comptant' ? y.total : y.paiement;
      if ((k !== 'comptant' && !y.possible) || !(val > 0) || val > ref * (dispo ? 1.03 : 1.1)) return;
      var j = Number(u.jours) || 0, mg = voit && u.coutTotal ? Number(u.prix) - u.coutTotal : null, gain = m0 !== null && mg !== null ? mg - m0 : null, vieux = j >= 60 && j - ici >= 30;
      var loin = u.compagnie !== v.compagnie; if (dispo && ((!vieux && !(gain !== null && gain >= 500)) || (gain !== null && gain < -300))) return;
      l.push({ v: u, y: y, jours: j, gain: gain, score: dispo ? 720 : 960, tri: j - ici + (gain || 0) / 20 - (loin ? 200 : 0) });
    });
    return l.sort(function (a, b) { return b.tri - a.tri; })[0] || null;
  }

  /* Pour la discussion : les chiffres, jamais le nom ni le téléphone du client. */
  function resume(vue, r, k, T, l) {
    var o = vue.o, e = r.e, x = r.parMode[k], v = vue.v, pf = T.gain(vue, x), p = [[v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' '), v.jours ? v.jours + ' jours en stock' : '', 'prix ' + arg(e.prix), 'rabais de la concession ' + arg(e.rabaisConcession), 'autres rabais ' + arg((x.avant || 0) + (x.apres || 0)), e.echange ? 'échange ' + arg(e.echange) + ', dette ' + arg(e.solde) : 'aucun échange', 'comptant ' + arg(e.comptant), I.NOMS[k] + (k === 'comptant' ? ' ' + arg(x.total) : ' ' + x.terme + ' mois, ' + arg(x.paiement, 2) + ' par mois'), nombre(o.actuel) ? 'paiement actuel ' + arg(nombre(o.actuel)) : '', pf === null ? '' : 'profit ' + arg(pf), 'accessoires et produits ' + arg(e.protections + e.frais), refus(vue) ? (refus(vue).genre === 'banque' ? 'crédit refusé' : 'le client a refusé l\'offre') : ''];
    return 'Je suis dans Einstein Desking (' + (T.qui() === 'fi' ? 'F&I' : 'vente') + '). La vente, au ' + (vue.cie === 'HAWKS' ? 'Ontario' : 'Québec') + ' : ' + p.filter(Boolean).join(' ; ') + '. Idées déjà affichées : ' + l.slice(0, 6).map(function (y) { return y.titre; }).join(' ; ') + '. Agis comme un directeur des ventes d\'expérience : donne-moi trois autres idées concrètes pour conclure en protégeant le profit, avec la phrase à dire au client. Bouge la durée, le comptant et l\'échange avant le prix. Jamais au-dessus du prix annoncé, produits toujours facultatifs, rien de caché au client. N\'invente aucun taux ni rabais.';
  }

  function saisie(s) {
    var i = h('input.saisie', { type: 'text', inputmode: 'decimal', id: 'ed-garantie', value: s.val || '', placeholder: 'son prix' }), t = h('p'), b = h('button.btn.petit.primaire', { type: 'button', text: 'Ajouter au calcul', onclick: function () { s.fait(nombre(i.value)); } }), maj2 = function () { var n = nombre(i.value); t.textContent = n >= 100 ? s.texte(n) : ''; b.disabled = n < 100; };
    i.addEventListener('input', maj2); maj2(); return h('div', [h('div.ed-prixg', [h('label', { 'for': 'ed-garantie', text: 'Prix de la garantie' }), i, b]), t]);
  }

  D.conseils = { refus: refus, idees: idees, resume: resume, carte: function (vue, r, k, T) {
    var l = idees(vue, r, k, T), z = h('section.dk-bloc.ed-conseil', { 'aria-label': 'Conseils d\'Einstein' }), vus = vue.edIdeesVues || (vue.edIdeesVues = {}), actives = l.filter(function (y) { return !vus[y.id]; });
    var une = function (y) {
      return h('li', [h('div', [h('b', { text: y.titre }), h('p', { text: y.dit }), y.dire ? h('p.ed-dire', { text: y.dire }) : null, y.liste ? h('ol.ed-choix', y.liste.map(function (z) { return h('li', [h('button.dk-lien', { type: 'button', text: z.t, onclick: z.clic }), z.profit === null || z.profit === undefined ? null : h('small', { text: 'profit affiché ' + arg(z.profit) })]); })) : null, y.note ? h('small.ed-note', { text: y.note }) : null, y.saisie ? saisie(y.saisie) : null, y.profit ? h('span.ed-effet' + (y.profit < 0 ? '.neg' : ''), { text: T.gain(vue, r.parMode[k]) === null && y.id !== 'stock' ? '' : (y.profit > 0 ? '+' : '−') + arg(Math.abs(y.profit)) + ' de profit' }) : y.profit === 0 ? h('span.ed-effet.zero', 'Votre profit ne bouge pas') : null]),
        h('div.ed-gestes', [y.bouton ? h('button.btn.petit.primaire', { type: 'button', text: y.bouton[0], 'aria-label': y.bouton[0] + ' : ' + y.titre, onclick: y.bouton[1] }) : null, y.autre ? h('button.btn.petit', { type: 'button', text: y.autre[0], onclick: y.autre[1] }) : null, y.id === 'fpq5' || y.id === 'perte' ? null : h('button.btn.petit.fantome', { type: 'button', text: 'Passer', 'aria-label': 'Passer cette idée : ' + y.titre, onclick: function () { vus[y.id] = true; vue.calculer(); } })])]);
    };
    z.appendChild(h('div.ed-ctete', [h('img', { src: 'assets/einstein-desking.png', alt: '', width: 44, height: 44 }), h('h2', 'Einstein conseille'), A.maxai ? h('button.btn.petit', { type: 'button', text: 'En discuter avec Einstein', title: 'Envoie les chiffres de la vente, sans le nom du client', onclick: function () { A.maxai.ouvrir(resume(vue, r, k, T, l)); } }) : null]));
    if (!actives.length) { z.appendChild(h('p.dk-aide', 'Rien d\'autre à proposer sur cette vente.')); return z; }
    var n = vue.edToutes ? actives.length : 2; z.appendChild(h('ul', actives.slice(0, n).map(une)));
    if (actives.length > 2) z.appendChild(h('button.dk-lien', { type: 'button', 'aria-expanded': String(!!vue.edToutes), text: vue.edToutes ? 'Montrer moins' : 'Voir ' + (actives.length - 2) + ' autre' + (actives.length > 3 ? 's idées' : ' idée'), onclick: function () { vue.edToutes = !vue.edToutes; vue.calculer(); } }));
    return z;
  } };
}());
