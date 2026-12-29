/* =====================================================================================================
   desking.js — Vente › Desking GM (17 déc. 2026)

   Maxime : « version 1, mais avec GM, car tu as accès à tous les programmes et aux LSS » ; « assure-toi que le calcul est
   simple, assure-toi de comprendre ce qui est cumulable ou non comme rabais ; propose des rabais quand on ne les met pas ;
   propose une meilleure transaction, par exemple avec rabais comptant et taux de banque plutôt que taux réduit du
   manufacturier ; je veux que le module soit intelligent ».

   Cinq façons de payer, calculées ensemble pour le même véhicule :
     comptant  : rabais, sans prêt
     gm        : taux réduit GM (RBC, Scotia, TD). Perd la remise non cumulative.
     banque    : remise non cumulative + taux ordinaire de la banque (Taux Einstein)
     rcl       : remise non cumulative + taux spécial GM « RCL non cumulative » (certains camions)
     location  : Financière GM
   - Données : GET ?desking=1 (Desking.gs) : montants, dates et règles de cumul des lettres GM. Elles sont CONFIDENTIELLES et
     le dépôt du site est public : jamais un montant ou un taux GM dans ce fichier, jamais de copie dans le navigateur.
   - Les rabais « avant taxes » baissent le prix ; les rabais « taxes comprises » s'enlèvent après les taxes.
   - La feuille du client ne nomme jamais une remise versée au concessionnaire (règle des lettres GM).
   ===================================================================================================== */
(function (racine) {
  'use strict';
  var A = (typeof AMX !== 'undefined') ? AMX : {};
  var MODES = ['comptant', 'gm', 'banque', 'rcl', 'quasi', 'location'];
  var NOMS = { comptant: 'Comptant', gm: 'Taux réduit GM', banque: 'Rabais + taux de banque', rcl: 'Rabais + taux spécial GM', quasi: 'Financière GM, crédit moyen', location: 'Location' };
  var TERMES = [36, 48, 60, 72, 84], TERMES_LOC = [24, 36, 48, 60];

  /* ======================================================= Le calcul (sans page : testé par desk/test.js) */
  function mil(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
  function cents(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function nombre(x) {
    if (x === null || x === undefined || x === '') return 0;
    if (typeof x === 'number') return isNaN(x) ? 0 : x;
    var t = String(x).replace(/[\s\u00a0\u202f$%]/g, '');
    t = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
    var n = Number(t); return isNaN(n) ? 0 : n;
  }
  function norm(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
  function versement(montant, taux, n) {
    if (!(montant > 0) || !n) return 0;
    var i = taux / 1200; return cents(i ? montant * i / (1 - Math.pow(1 + i, -n)) : montant / n);
  }
  function soldeApres(montant, taux, n, m) {
    if (m >= n) return 0;
    var i = taux / 1200; if (!i) return montant * (1 - m / n);
    var f = Math.pow(1 + i, m); return montant * f - (montant * i / (1 - Math.pow(1 + i, -n))) * (f - 1) / i;
  }
  /** Le taux (%) qui donne ce versement ; null si même à 0 % le versement est plus bas. */
  function tauxPour(montant, paie, n) {
    if (!(montant > 0) || paie * n <= montant) return null;
    var a = 0, b = 60; for (var k = 0; k < 60; k++) { var c = (a + b) / 2, i = c / 1200; if (montant * i / (1 - Math.pow(1 + i, -n)) < paie) a = c; else b = c; }
    return (a + b) / 2;
  }

  /* -- Règles publiques des gouvernements (vérifiées le 17 déc. 2026) --
     TAXE DE LUXE fédérale (Loi sur la taxe sur certains biens de luxe ; avis LTN2 de l'ARC) : véhicule neuf de PNBV de 3 856 kg ou
     moins, plus de 100 000 $. Le moindre de 10 % de la base et 20 % de ce qui dépasse le seuil. Base = prix, transport, préparation,
     accessoires et frais, moins les rabais du concessionnaire et les incitatifs versés au concessionnaire pour baisser le prix (position de l'ARC,
     déc. 2024). L'échange, les primes du constructeur au client et les protections n'y changent rien. TPS/TVH et TVQ s'appliquent
     ensuite sur la taxe de luxe. Électriques : seuil proposé de 150 000 $ depuis le 13 nov. 2026 (Finances Canada, 12 nov.), pas encore adopté.
     PAVÉ fédéral (Transports Canada) : 5 000 $ pour un 100 % électrique en 2026 et 2027 si la valeur finale de la transaction est de
     50 000 $ ou moins : PDSF, accessoires et frais du concessionnaire, moins les rabais ; sans transport, préparation, échange ni taxes.
     Location : 48 mois et plus = 100 %, sinon durée / 48. S'enlève après les taxes.
     ROULEZ VERT (Québec, date d'immatriculation) : 2026 : 2 000 $, PDSF sous 65 000 $ ; dès le 1er janv. 2027 (annonce du 10 déc. 2026) :
     3 000 $ sous 40 000 $, 2 000 $ de 40 000 à moins de 50 000 $, rien au-dessus. PDSF de la version, sans options ni transport. Location : 25 % de 12 à
     23 mois, 50 % de 24 à 35, 75 % de 36 à 47, 100 % à 48 et plus. S'enlève après les taxes. L'Ontario n'a pas de rabais à l'achat. */
  var ELECTRIQUES = /^(BOLT|EQUINOX EV|BLAZER EV|LYRIQ|OPTIQ|VISTIQ|ESCALADE IQ|SILVERADO EV|SIERRA EV|HUMMER EV|BRIGHTDROP)$/;
  var LOURDS = /^(SILVERADO HD|SIERRA HD|SILVERADO EV|SIERRA EV|HUMMER EV|ESCALADE IQ|EXPRESS|SAVANA|BRIGHTDROP)$/;   /* PNBV de plus de 3 856 kg */
  var PLAFOND_FED = 50000;
  function estElectrique(t) { return ELECTRIQUES.test(t.modele); }
  function seuilLuxe(t, date) { return estElectrique(t) && date >= '2026-11-13' ? 150000 : 100000; }
  function taxeLuxe(base, t, e) {
    if (e.luxe !== 'non' && e.luxeMain !== '' && e.luxeMain !== undefined && e.luxeMain !== null) return cents(Math.max(0, Number(e.luxeMain) || 0));   /* montant entré à la main */
    if (e.luxe === 'non' || (e.luxe !== 'oui' && LOURDS.test(t.modele))) return 0;
    var s = seuilLuxe(t, e.date); return base > s ? cents(Math.min(base * 0.10, (base - s) * 0.20)) : 0;
  }
  /* Colombie-Britannique : la TVP d'un véhicule de promenade monte avec le prix (bulletin PST 308). Camions HD et fourgonnettes : 7 %. */
  function tvpCB(prix, t, date) {
    if (/^(SILVERADO HD|SIERRA HD|EXPRESS|SAVANA|BRIGHTDROP)$/.test(t.modele)) return 7;
    var b = estElectrique(t) && date < '2027-02-23' ? 75000 : 55000; return prix < b ? 7 : (prix < b + 1000 ? 8 : (prix < b + 2000 ? 9 : (prix < 125000 ? 10 : (prix < 150000 ? 15 : 20))));
  }
  function incitatifsVe(t, e, valeurFinale, mois) {
    var out = []; if (!estElectrique(t) || e.usageParc) return out;
    if (t.modele !== 'BRIGHTDROP' && e.date >= '2026-02-16' && e.date < '2028-01-01' && valeurFinale > 0 && valeurFinale <= PLAFOND_FED)
      out.push({ id: 'pave', nom: 'Incitatif fédéral PAVÉ', montant: cents(5000 * (mois ? Math.min(1, mois / 48) : 1)), avant: 0, gouv: true, lss: 'Transports Canada' });
    if (e.province === 'QC' && e.pdsfBase > 0) {
      var q = e.date < '2027-01-01' ? (e.pdsfBase < 65000 ? 2000 : 0) : (e.pdsfBase < 40000 ? 3000 : (e.pdsfBase < 50000 ? 2000 : 0));
      var part = !mois || mois >= 48 ? 1 : (mois >= 36 ? 0.75 : (mois >= 24 ? 0.5 : (mois >= 12 ? 0.25 : 0)));
      if (q * part > 0) out.push({ id: 'roulezvert', nom: 'Roulez vert (Québec)', montant: q * part, avant: 0, gouv: true, lss: 'Gouvernement du Québec' });
    }
    return out.filter(function (x) { return !(e.retires || {})[x.id]; });
  }

  /* -- Reconnaître le véhicule : modèle, cabine, diesel (textes du portail GM, du DMS et du site). -- */
  var MODELES = [[/SILVERADO EV/, 'SILVERADO EV'], [/SIERRA EV/, 'SIERRA EV'], [/SILVERADO.*(2500|3500)/, 'SILVERADO HD'], [/SIERRA.*(2500|3500)/, 'SIERRA HD'], [/SILVERADO/, 'SILVERADO 1500'], [/SIERRA/, 'SIERRA 1500'],
    [/EQUINOX EV/, 'EQUINOX EV'], [/EQUINOX/, 'EQUINOX'], [/TRAILBLAZER/, 'TRAILBLAZER'], [/BLAZER EV/, 'BLAZER EV'], [/BLAZER/, 'BLAZER'], [/ESCALADE IQL?/, 'ESCALADE IQ'], [/ESCALADE/, 'ESCALADE'],
    [/YUKON XL/, 'YUKON XL'], [/YUKON/, 'YUKON'], [/ENCORE GX/, 'ENCORE GX'], [/BRIGHTDROP/, 'BRIGHTDROP'], [/HUMMER/, 'HUMMER EV'],
    [/\b(CORVETTE|CT5|ENVISTA|TRAX|ENVISION|ENCLAVE|TRAVERSE|ACADIA|COLORADO|CANYON|EXPRESS|SAVANA|TAHOE|SUBURBAN|XT5|BOLT|TERRAIN|OPTIQ|VISTIQ|LYRIQ|MALIBU)\b/, '']];
  function traits(v) {
    var x = v.extra || {}, mod = norm(v.modele), texte = norm([v.modele, v.version, x.options, v.modelNum].join(' ')), num = norm(v.modelNum).replace(/\s/g, ''), t = { an: parseInt(v.annee, 10) || null, modele: '', cab: '', diesel: null, texte: ' ' + texte + ' ', version: norm(v.version) };
    for (var i = 0; i < MODELES.length; i++) { var m = MODELES[i][0].exec(mod); if (m) { t.modele = MODELES[i][1] || m[1]; break; } }
    if (/^(SILVERADO|SIERRA) (1500|HD)$/.test(t.modele)) {
      var c = /^[CT][CK]\d\d\d(\d\d)/.exec(num);
      t.cab = /\bCREW\b|MULTIPLACE/.test(mod) ? 'crew' : (/\bDOUBLE\b/.test(mod) ? 'double' : (/\bREGULAR\b|CLASSIQUE/.test(mod) ? 'regular' : ''));
      if (c) t.cab = { 43: 'crew', 53: 'double', '03': 'regular' }[c[1]] || t.cab;
      if (/HD$/.test(t.modele)) t.diesel = /\bL5P\b|DURAMAX|DIESEL/.test(t.texte + ' ' + norm(v.moteur)) ? 1 : (/\bL8T\b|V8 ESSENCE|6 6L V8/.test(t.texte + ' ' + norm(v.moteur)) ? 0 : null);
      /* Sinon la 8e position du NIV : Y = Duramax 6,6 L (L5P), 7 = V8 6,6 L à essence (L8T). */
      if (/HD$/.test(t.modele) && t.diesel === null && v.vin) t.diesel = { Y: 1, 7: 0 }[String(v.vin).toUpperCase().charAt(7)]; if (t.diesel === undefined) t.diesel = null;
    }
    if (/^(EXPRESS|SAVANA)$/.test(t.modele)) t.cab = /CUTAWAY|TRONQUE/.test(texte) || /^[CT]G\d\d\d03/.test(num) ? 'tronque' : 'fourgon';
    return t;
  }
  function convient(regle, t, an) {
    if (an && t.an !== an) return false;
    if (regle.an && regle.an.indexOf(t.an) < 0) return false;
    if (regle.mod.indexOf(t.modele) < 0) return false;
    if (regle.cab && t.cab && regle.cab !== t.cab) return false;
    if (regle.pasCab && regle.pasCab === t.cab) return false;
    if (regle.diesel !== undefined && t.diesel !== null && regle.diesel !== t.diesel) return false;
    if (regle.pas && new RegExp(regle.pas).test(t.texte)) return false;
    if (regle.v && !new RegExp(regle.v).test(t.texte)) return false;
    return true;
  }
  /** La ligne du tableau GM à cette date : { ligne, choix: [lignes possibles], sur, raison }. */
  function trouverLigne(P, t, date, idForce) {
    var vives = P.lignes.filter(function (l) { return date >= l.du && date <= l.au; });
    if (idForce) { var base = P.lignes.filter(function (l) { return l.id === idForce; })[0]; var f = base && vives.filter(function (l) { return l.nom === base.nom && l.an === base.an; })[0]; if (f) return { ligne: f, choix: vives, sur: true, raison: '' }; }
    var ok = vives.filter(function (l) { return convient(l.regle, t, l.an); });
    var precises = ok.filter(function (l) { return !l.regle.autres; });
    var garde = precises.length ? precises : ok;
    var inconnu = [];
    if (/^(SILVERADO|SIERRA) (1500|HD)$/.test(t.modele) && !t.cab) inconnu.push('la cabine');
    if (/HD$/.test(t.modele) && t.cab === 'crew' && t.an === 2026 && t.diesel === null) inconnu.push('le moteur (essence ou diesel)');
    if (t.modele === 'SILVERADO 1500' && t.an === 2026 && t.cab === 'crew' && !t.version) inconnu.push('la version');
    /* Le 2027 n'a que la cabine multiplace dans le tableau : une seule ligne possible pour un 1500, la cabine n'y change rien. */
    if (inconnu.length === 1 && inconnu[0] === 'la cabine' && t.modele.indexOf('1500') > 0 && garde.length === 1 && vives.filter(function (l) { return l.an === t.an && l.regle.mod.indexOf(t.modele) >= 0; }).length === 1) inconnu = [];
    var sur = garde.length === 1 && !inconnu.length;
    return { ligne: garde[0] || null, choix: garde.length > 1 && !inconnu.length ? garde : vives.filter(function (l) { return l.an === t.an && (!t.modele || l.regle.mod.indexOf(t.modele) >= 0); }), sur: sur, raison: !garde.length ? 'Aucun programme GM trouvé pour ce véhicule à cette date.' : (inconnu.length ? 'Confirmez ' + inconnu.join(' et ') + ' : les rabais changent.' : (garde.length > 1 ? 'Plusieurs lignes possibles : choisissez la bonne version.' : '')) };
  }

  /* -- Les rabais possibles pour une façon de payer -- */
  /* Prix employé : le client paie la facture + un pourcentage du PDSF + les frais du programme + le transport. Ce n'est pas un rabais
     remboursé par GM : la concession renonce à sa marge et reçoit une indemnité en % du PDSF (moins les frais, retenus par GM). */
  function indemnite(e, pctInd, frais) { return Math.max(0, cents((e.pdsf || 0) * (pctInd || 0) / 100 - (frais || 0))); }
  function prixEmployes(P, t, e) {
    var R = P.employes, out = []; if (!R) return out;
    R.programmes.forEach(function (x) {
      if (e.date < x.du || e.date > x.au) return; var base = { id: x.id, cond: x.id, avant: 1, baisseTaux: 0, concession: true, employe: true };
      if (estElectrique(t)) { var m = x.ve && x.ve[t.modele]; if (m) out.push(Object.assign(base, { nom: x.nom + ' (électrique)', lss: x.lssVe, montant: m, partConcession: 0, indemnite: 0 })); return; }
      if (R.exclus.some(function (k) { return convient(k, t); })) return;
      var vendu = e.prix - e.rabaisConcession, mt = e.facture > 0 ? Math.max(0, cents(vendu - (e.facture + e.transport + x.frais + (e.pdsf || 0) * x.pct / 100))) : 0;
      out.push(Object.assign(base, { nom: x.nom, lss: x.lss, montant: mt, inconnu: !(e.facture > 0), partConcession: mt, indemnite: e.facture > 0 ? indemnite(e, x.indemnite, x.frais) : 0 }));
    });
    return out;
  }
  function rabaisPossibles(P, ligne, t, e, mode) {
    var out = [], date = e.date, terme = mode === 'location' ? e.termeLoc : e.terme;
    if (!ligne) return out;   /* véhicule pas confirmé ou hors programme : on ne promet aucun rabais GM */
    var pr = P.principaux, ajout = function (id, montant) { if (!montant || pr[id].modes.indexOf(mode) < 0) return; if (pr[id].termes && pr[id].termes.indexOf(terme) < 0) return; out.push({ id: id, nom: pr[id].nom, code: pr[id].code, lss: pr[id].lss, montant: montant, avant: 1, concession: true }); };
    if (ligne) {
      ajout('cdt', ligne.cdt); ajout('nsc', ligne.nsc); ajout('fc5', ligne.fc5); ajout('fc6', ligne.fc6 && ligne.fc6[terme]); ajout('gfc', ligne.gfc); ajout('fc3', ligne.fc3);
      if (ligne.boni500 && mode !== 'quasi') P.bonis500.forEach(function (b) { out.push({ id: b.id, nom: b.nom, lss: b.lss, montant: 500, avant: 0, cond: b.cond }); });
    }
    P.speciaux.forEach(function (s) {
      if (date < s.du || date > s.au || !convient(s.regle, t)) return;
      var conf = (s.aConfirmer || []).indexOf(mode) >= 0;
      if (s.modes.indexOf(mode) < 0 && !conf) return;
      var m = s.montant; var inc = false; if (s.parNiv) { m = (e.parNiv || {})[s.id] || 0; /* absent de la liste de GM : la lettre permet le calcul PDSF − facture − frais */ if (!m && e.facture > 0) m = Math.max(0, cents(e.pdsf - e.facture - (s.fraisProg || 0))); inc = !m; } if (s.minFrais && !(e.frais >= s.minFrais)) return;
      var emp = s.parNiv ? indemnite(e, s.indemnite, s.fraisProg) : 0;
      out.push({ id: s.id, nom: s.nom, lss: s.lss, montant: m, avant: s.avant, cond: s.cond, baisseTaux: s.baisseTaux || 0, partConcession: s.parNiv ? m : (s.partConcession || 0), indemnite: m ? emp : 0, inconnu: inc, verifier: !!s.verifier || conf, concession: !!s.avant });
    });
    prixEmployes(P, t, e).forEach(function (x) { out.push(x); });
    return out;
  }
  function valeur(r, e, taux) { return r.montant * (r.avant ? 1 + e.taxePct / 100 : 1) + (r.baisseTaux ? r.baisseTaux * 1000 : 0); }
  /** Le meilleur ensemble permis : aucun couple interdit par les lettres GM. Le nombre de rabais est petit : on les essaie tous. */
  function meilleurEnsemble(P, liste, e) {
    var interdit = function (a, b) { return P.exclusions.some(function (x) { return (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a); }); };
    var best = { v: -1, l: [] }, n = liste.length;
    for (var m = 0; m < (1 << n); m++) {
      var l = [], v = 0, ok = true;
      for (var i = 0; i < n && ok; i++) if (m & (1 << i)) { for (var j = 0; j < l.length; j++) if (interdit(l[j].id, liste[i].id)) { ok = false; break; } if (ok) { l.push(liste[i]); v += valeur(liste[i], e); } }
      if (ok && v > best.v + 0.001) best = { v: v, l: l };
    }
    return best.l;
  }

  /** Une façon de payer, au complet. e = ce que le vendeur a entré. */
  function calculer(P, ligne, t, e, mode) {
    var loc = mode === 'location', terme = loc ? e.termeLoc : e.terme, r = { mode: mode, nom: NOMS[mode], terme: mode === 'comptant' ? 0 : terme, possible: true, raison: '', avis: [] };
    if (mode === 'gm') { r.taux = ligne && ligne.fin ? ligne.fin[terme] : undefined; if (r.taux === undefined) { r.possible = false; r.raison = 'Pas de taux réduit GM pour ce véhicule.'; } }
    else if (mode === 'quasi') { r.taux = ligne && ligne.quasi && e.credit >= 1 ? ligne.quasi[e.credit - 1] : undefined; if (r.taux === undefined) { r.possible = false; r.raison = ligne && ligne.quasi ? 'Choisissez un niveau de crédit moyen.' : 'Pas offert pour ce véhicule.'; } }
    else if (mode === 'rcl') { r.taux = ligne && ligne.dgz; if (!r.taux) { r.possible = false; r.raison = 'Pas offert pour ce véhicule.'; } }
    else if (mode === 'banque') { r.taux = e.tauxBanque; if (!(r.taux >= 0)) { r.possible = false; r.raison = 'Entrez le taux de la banque.'; } }
    else if (loc) { r.taux = ligne && ligne.loc ? ligne.loc[terme] : undefined; if (r.taux === undefined) { r.possible = false; r.raison = 'Pas de location de ' + terme + ' mois pour ce véhicule.'; } else if (!e.residuelPct) { r.possible = false; r.raison = { attente: 'Valeurs résiduelles en chargement…', erreur: 'Valeurs résiduelles pas reçues : rechargez la page ou entrez le résiduel.', aucun: 'Résiduel absent de nos données : prenez-le au portail de la Financière GM et entrez-le.' }[e.residuelEtat] || 'Résiduel inconnu : choisissez la version ou entrez-le.'; } }
    if (e.credit >= 1 && (mode === 'gm' || mode === 'rcl')) { r.possible = false; r.raison = 'Réservé au crédit préférentiel.'; }
    var poss = rabaisPossibles(P, ligne, t, e, mode);
    r.aVerifier = poss.filter(function (x) { return x.verifier; });
    var admis = poss.filter(function (x) { return !x.verifier && !(e.retires || {})[x.id] && (!x.cond || (e.conds || {})[x.cond]); });
    r.rabais = meilleurEnsemble(P, admis, e);
    r.ecartes = admis.filter(function (x) { return r.rabais.indexOf(x) < 0; });
    var somme = function (f) { return r.rabais.filter(f).reduce(function (s, x) { return s + x.montant; }, 0); };
    r.avant = somme(function (x) { return x.avant; }); r.apres = somme(function (x) { return !x.avant; });
    r.partConcession = r.rabais.reduce(function (s, x) { return s + (x.partConcession || 0); }, 0); r.indemnite = r.rabais.reduce(function (s, x) { return s + (x.indemnite || 0); }, 0);
    r.prixNet = e.prix - e.rabaisConcession - r.avant;
    /* Valeur finale de la transaction du fédéral : sans transport ; tous les rabais comptent, avant ou après les taxes. */
    r.valeurFinale = cents(r.prixNet - e.transport + e.frais - r.apres);
    var ve = incitatifsVe(t, e, r.valeurFinale, loc ? terme : 0); r.rabais = r.rabais.concat(ve); r.gouv = ve.reduce(function (s, x) { return s + x.montant; }, 0); r.primes = r.apres; r.apres += r.gouv;
    r.luxeBase = cents(r.prixNet + e.frais); r.luxe = taxeLuxe(r.luxeBase, t, e); r.luxeSeuil = seuilLuxe(t, e.date); r.luxeExclu = LOURDS.test(t.modele);
    r.taxePct = e.province === 'BC' ? 5 + tvpCB(r.luxeBase + r.luxe, t, e.date) : e.taxePct; var tx = r.taxePct / 100;
    if (!loc) {
      r.avantTaxes = r.prixNet + e.frais + e.protections + r.luxe - e.echange;
      r.taxes = cents(Math.max(0, r.avantTaxes) * tx);
      r.total = cents(r.avantTaxes + r.taxes + e.solde - r.apres);
      r.montant = cents(Math.max(0, r.total - e.comptant));
      if (mode === 'comptant') { r.paiement = 0; r.cout = cents(r.total); r.interets = 0; }
      else { r.paiement = versement(r.montant, r.taux || 0, terme); r.cout = cents(r.paiement * terme + e.comptant); r.interets = Math.max(0, cents(r.paiement * terme - r.montant)); if (!r.taux) r.interets = 0; }
      if (mode === 'gm' && e.pdsfTransport && r.montant > 1.2 * e.pdsfTransport) r.avis.push('Montant financé au-dessus de 120 % du PDSF et du transport : GM limite son taux réduit.');
    } else if (r.possible) {
      r.taux = Math.max(0, cents(r.taux - r.rabais.reduce(function (s, x) { return s + (x.baisseTaux || 0); }, 0)));
      /* Accessoires GM résidualisés : ajoutés au PDSF ; démo de plus de 800 km : résiduel réduit au taux d'achat anticipé. */
      r.residuel = cents((e.pdsf + e.accResid) * e.residuelPct / 100 - (e.kmDemo > 800 ? e.kmDemo * e.centsKm / 100 : 0));
      r.montant = cents(r.prixNet + e.frais + e.protections + r.luxe - (e.echange - e.solde) - (e.comptant + r.apres) / (1 + tx));
      r.paiementAvant = cents(Math.max(0, (r.montant - r.residuel) / terme + (r.montant + r.residuel) * r.taux / 2400));
      r.paiement = cents(r.paiementAvant * (1 + tx)); r.taxes = cents(r.paiement - r.paiementAvant);
      r.cout = cents(r.paiement * terme + e.comptant); r.rachat = cents(r.residuel * (1 + tx));
      r.interets = cents(r.paiementAvant * terme - (r.montant - r.residuel));
      r.duLivraison = cents(r.paiement + e.comptant);
      if (e.kmDemo > 18000) { r.possible = false; r.raison = 'Démo de plus de 18 000 km : pas admissible à la location.'; }
      r.equite = e.echange - e.solde; if (r.montant < Math.max(r.residuel * 1.05, r.residuel + 2500)) { r.possible = false; r.raison = 'Comptant ou échange trop élevé : le coût doit dépasser le résiduel d\'au moins 5 % et 2 500 $.'; }
      if (e.pdsf && r.montant > 1.2 * e.pdsf) { r.possible = false; r.raison = 'Coût au-dessus de 120 % du PDSF : la Financière GM refuse.'; }
    }
    return r;
  }

  /* -- Augmentations de prix de GM (17 déc.) : ce que GM a ajouté au modèle depuis le collant de CE véhicule. --
     Le transport du collant dit à quel prix il a été facturé ; sinon la date de la facture ; sinon la date de réception.
     affiche = prix annoncé sur le site de la concession. Le site porte déjà les hausses : la case ramène le collant au prix annoncé,
     jamais au-dessus (Québec, LPC art. 224 c ; Ontario, prix tout compris). */
  function augmentationGm(P, v, t, o) {
    o = o || {}; var jours = {}, l = [], prix = Number(o.prix) || 0, tr = Number(o.transport) || 0, affiche = Number(o.affiche) || 0, ref = o.facture || o.recu || '';
    ((P && P.augmentations) || []).forEach(function (a) { if (!jours[a.du] && convient(a, t)) { jours[a.du] = true; l.push(Object.assign({ total: a.pdsf + a.tr }, a)); } });
    l.sort(function (a, b) { return a.du < b.du ? -1 : 1; });
    l.forEach(function (a) { a.etat = a.tr && tr ? (tr <= a.trAvant ? 'oui' : 'non') : ''; });
    l.forEach(function (a, i) {   /* collant plus vieux qu'une hausse = plus vieux que les suivantes ; et l'inverse */
      if (a.etat) return; if (l.slice(0, i).some(function (b) { return b.etat === 'oui'; })) a.etat = 'oui'; else if (l.slice(i + 1).some(function (b) { return b.etat === 'non'; })) a.etat = 'non';
      else if (ref && ref < a.du) a.etat = 'oui'; else if (o.facture) a.etat = 'non'; else a.etat = 'doute';
    });
    var som = function (z) { return z.reduce(function (s, a) { return s + a.total; }, 0); }, sur = l.filter(function (a) { return a.etat === 'oui'; }), peut = l.filter(function (a) { return a.etat !== 'non'; });
    var r = { montant: som(sur), details: sur, doute: [], source: 'lettres', ecart: 0, affiche: affiche, toutes: l };
    if (affiche && prix) {
      r.source = 'site'; r.ecart = cents(affiche - prix); r.montant = 0; r.details = [];
      for (var i = 0; i < peut.length; i++) for (var j = i + 1; j <= peut.length; j++) { var z = peut.slice(i, j), m = som(z); if (m > r.montant && m <= r.ecart + 0.5) { r.montant = m; r.details = z.filter(function (a) { return a.total; }); } }
      r.reste = cents(r.ecart - r.montant);
    } else r.doute = l.filter(function (a) { return a.etat === 'doute' && a.total; });
    return r;
  }
  function completer(e0) { return Object.assign({ date: '', prix: 0, pdsf: 0, frais: 0, protections: 0, transport: 0, pdsfBase: 0, province: 'QC', luxe: '', luxeMain: '', echange: 0, solde: 0, comptant: 0, rabaisConcession: 0, taxePct: 14.975, terme: 72, termeLoc: 48, tauxBanque: 6.99, residuelPct: 0, conds: {}, retires: {}, parNiv: {}, credit: 0, accResid: 0, kmDemo: 0, centsKm: 10, surevaluation: 0, facture: 0 }, e0 || {}); }
  /** Tout : les façons de payer, la recommandation et les propositions. */
  function analyser(P, v, e0) {
    var e = completer(e0);
    var t = traits(v), tl = trouverLigne(P, t, e.date, e.ligneId);
    /* Ligne choisie à la main : sa cabine et son moteur font foi (un choix « cabine double » enlève les bonis des cabines multiplaces). */
    if (e.ligneId && tl.ligne) { if (tl.ligne.regle.cab) t.cab = tl.ligne.regle.cab; if (tl.ligne.regle.diesel !== undefined) t.diesel = tl.ligne.regle.diesel; }
    var res = { traits: t, ligne: tl.sur ? tl.ligne : null, aChoisir: !tl.sur && !!tl.choix.length, lignes: tl.choix, sur: tl.sur, raison: tl.raison, e: e, parMode: {}, propositions: [], avis: [] };
    res.echu = e.date > P.au || e.date < P.du;
    if (res.echu) { res.raison = 'Les programmes chargés valent du ' + P.du + ' au ' + P.au + '. Aucun rabais GM n\'est calculé pour cette date.'; res.ligne = null; }
    MODES.forEach(function (m) { res.parMode[m] = calculer(P, res.ligne, t, e, m); if (res.aChoisir) res.parMode[m].rabais = res.parMode[m].rabais || []; });
    if (res.aChoisir) ['gm', 'rcl', 'quasi', 'location'].forEach(function (m) { res.parMode[m].possible = false; res.parMode[m].raison = 'Choisissez la version d\'abord.'; });
    if (res.echu) res.parMode.gm.possible = res.parMode.location.possible = res.parMode.rcl.possible = res.parMode.quasi.possible = false;
    recommander(res); if (!res.echu && res.ligne) proposer(P, v, res);
    var lx = res.parMode.comptant; if (estElectrique(t) && !LOURDS.test(t.modele) && lx.luxeBase > 100000 && e.luxe !== 'non') res.avis.push('Taxe de luxe : le seuil de 150 000 $ des électriques est appliqué depuis le 13 novembre, mais le Parlement ne l\'a pas encore adopté.');
    if (estElectrique(t) && !e.transport && e.prix) res.avis.push('Transport inconnu pour ce véhicule : le plafond fédéral de 50 000 $ est calculé comme s\'il était à 0 $.');
    var dm = null; MODES.forEach(function (m) { res.parMode[m].rabais.forEach(function (x) { if (x.id === 'duramax') dm = x; }); }); if (dm) res.avis.push('Duramax sans frais : la concession paie ' + mil(dm.partConcession) + ' $ du rabais.');
    if (['empGm', 'empConc', 'empPref'].some(function (k) { return e.conds[k]; }) && !estElectrique(t) && !(e.facture > 0)) res.avis.push('Prix employé : entrez le coûtant total du véhicule (facture GM avec les options) pour le calculer.');
    if (estElectrique(t) && ['QC', 'ON'].indexOf(e.province) < 0 && e.province) res.avis.push('Incitatif provincial pour véhicule électrique : pas calculé pour cette province.');
    /* Recoupement avec les rabais GM que le site de la concession affiche pour ce NIV (lus par le favori D2C). */
    if (e.siteNsc && res.ligne && e.siteNsc !== (res.ligne.nsc || 0)) res.avis.push('Le site de la concession affiche une remise non cumulative de ' + mil(e.siteNsc) + ' $ pour ce NIV ; le tableau GM donne ' + mil(res.ligne.nsc || 0) + ' $. Vérifiez la version avant de présenter.');
    return res;
  }
  function recommander(res) {
    var e = res.e, prets = ['gm', 'rcl', 'banque', 'quasi'].map(function (m) { return res.parMode[m]; }).filter(function (r) { return r.possible && r.paiement > 0; });
    /* Ce que le client aura déboursé s'il garde le véhicule `garde` mois : versements faits + solde à rembourser + comptant. */
    var H = e.garde && e.garde < e.terme ? e.garde : e.terme;
    prets.forEach(function (r) { r.coutGarde = cents(e.comptant + r.paiement * H + soldeApres(r.montant, r.taux || 0, r.terme, H)); });
    res.horizon = H; prets.sort(function (a, b) { return a.coutGarde - b.coutGarde; });
    res.prets = prets; res.meilleur = prets[0] || null; if (!res.meilleur) return;
    var gm = res.parMode.gm, reb = prets.filter(function (r) { return r.mode !== 'gm'; })[0];
    if (gm.possible && reb) {
      var c = res.comparaison = { gm: gm, rabais: reb, ecartMois: cents(gm.paiement - reb.paiement), ecartTotal: cents(gm.coutGarde - reb.coutGarde), rabaisPerdu: cents(gm.total - reb.total) };
      /* Le taux de banque jusqu'où le rabais reste gagnant ; c'est aussi le vrai taux du « taux réduit » quand on compte le rabais perdu. */
      var bq = res.parMode.banque; c.tauxLimite = tauxPour(bq.montant, gm.paiement, e.terme);
      /* Le mois où le taux réduit rattrape le rabais (si le client rembourse ou change avant, le rabais gagne). */
      c.moisBascule = null;
      for (var m = 1; m <= e.terme; m++) if (m * gm.paiement + soldeApres(gm.montant, gm.taux, e.terme, m) < m * reb.paiement + soldeApres(reb.montant, reb.taux, e.terme, m) - 0.5) { c.moisBascule = m; break; }
    }
  }
  function dateAffiche(iso) { var M = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], p = String(iso).split('-'); return (p[2] === '01' ? '1er' : String(+p[2])) + ' ' + M[+p[1] - 1]; }
  function lendemain(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  /** Ce que le vendeur n'a pas mis, et ce qui rendrait la transaction meilleure. Chaque gain est recalculé au complet. */
  function proposer(P, v, res) {
    var e = res.e, t = res.traits, l = res.propositions;
    var essai = function (chg) {
      var e2 = Object.assign({}, e, chg), tl = trouverLigne(P, t, e2.date, e.ligneId || res.ligne.id), o = { ligne: tl.ligne, e: e2, parMode: {} };
      MODES.forEach(function (m) { o.parMode[m] = calculer(P, tl.ligne, t, e2, m); }); recommander(o); return o;
    };
    var gainDe = function (o) { var g = { total: 0, mois: 0, mode: '', loc: 0 }; if (res.meilleur && o.meilleur) { g.total = cents(res.meilleur.coutGarde - o.meilleur.coutGarde); g.mois = cents(res.meilleur.paiement - o.meilleur.paiement); g.mode = o.meilleur.mode; } var a = res.parMode.location, b = o.parMode.location; if (a.possible && b.possible) g.loc = cents(a.paiement - b.paiement); var c1 = res.parMode.comptant, c2 = o.parMode.comptant; g.comptant = cents(c1.cout - c2.cout); return g; };
    var utile = function (g) { return g.total > 1 || g.loc > 0.5 || g.comptant > 1; };
    /* 1. Rabais retirés à la main */
    Object.keys(e.retires || {}).forEach(function (id) {
      if (!e.retires[id]) return; var r2 = Object.assign({}, e.retires); delete r2[id]; var g = gainDe(essai({ retires: r2 }));
      if (utile(g)) { var nom = ''; MODES.forEach(function (m) { rabaisPossibles(P, res.ligne, t, e, m).forEach(function (x) { if (x.id === id) nom = x.nom; }); }); l.push({ type: 'oublie', id: id, titre: 'Rabais oublié : ' + nom, gain: g, action: { remettre: id } }); }
    });
    /* 2. Rabais qui dépendent du client et qu'on n'a pas demandés */
    P.conditions.forEach(function (c) {
      if (e.conds[c.id] !== undefined) return; var cs = Object.assign({}, e.conds); cs[c.id] = true;
      var o = essai({ conds: cs }), g = gainDe(o); if (!utile(g)) return;
      var noms = {}; MODES.forEach(function (m) { o.parMode[m].rabais.forEach(function (x) { if (x.cond === c.id) noms[x.nom] = x.montant ? x.montant : 0; }); });
      var mt = Math.max.apply(null, Object.keys(noms).map(function (k) { return noms[k]; }));
      l.push({ type: 'question', id: c.id, titre: c.q, montant: isFinite(mt) ? mt : 0, gain: g, preuve: c.preuve, action: { cond: c.id } });
    });
    /* 3. La durée : une prime GM disparaît au-delà de 60 mois */
    if (res.ligne && res.ligne.fc5 && e.terme > 60) {
      var o60 = essai({ terme: 60, tauxBanque: e.banqueParTerme ? e.banqueParTerme[60] : e.tauxBanque }), a = res.parMode.gm, b = o60.parMode.gm;
      if (a.possible && b.possible) l.push({ type: 'terme', id: 'fc5', titre: 'À 60 mois, le taux réduit GM ajoute un rabais de ' + mil(res.ligne.fc5) + ' $', montant: res.ligne.fc5, detail: { mois: b.paiement, total: cents(a.cout - b.cout) }, gain: { total: cents(a.cout - b.cout), mois: cents(a.paiement - b.paiement), comptant: 0, loc: 0 }, action: { terme: 60 } });
    }
    /* 4. La date de livraison : un programme qui change pendant la période */
    var dates = {}; P.lignes.concat(P.speciaux).forEach(function (x) { if (x.du > e.date && x.du <= P.au) dates[x.du] = 1; if (x.au >= e.date && x.au < P.au) dates[lendemain(x.au, 1)] = 1; });
    if (estElectrique(t) && e.province === 'QC' && e.date < '2027-01-01') dates['2027-01-01'] = 1;   /* Roulez vert change */
    var vus = [];
    Object.keys(dates).sort().forEach(function (d) {
      var o = essai({ date: d }); if (!o.ligne && res.ligne) return; var g = gainDe(o), k = [g.total, g.comptant, g.loc].join('/'); if (vus.indexOf(k) >= 0) return; vus.push(k);
      if (g.total >= 250 || g.comptant >= 250) l.push({ type: 'date', id: d, titre: 'Livrer à partir du ' + dateAffiche(d) + ' rapporte plus au client', gain: g, action: { date: d } });
      else if (g.total <= -250 || g.comptant <= -250) l.push({ type: 'urgence', id: d, titre: 'Livrer avant le ' + dateAffiche(d) + ' : le programme baisse ensuite', gain: g, action: null });
    });
    /* 4b. Le plafond fédéral de 50 000 $ : un petit rabais peut en débloquer un gros. */
    if (estElectrique(t) && t.modele !== 'BRIGHTDROP' && !e.retires.pave && e.date < '2028-01-01') {
      var manque = null; MODES.forEach(function (m) { var q = res.parMode[m]; if (q.possible && q.valeurFinale > PLAFOND_FED && q.valeurFinale - PLAFOND_FED <= 4000) { var k = Math.ceil(q.valeurFinale - PLAFOND_FED); if (manque === null || k < manque.k) manque = { k: k, m: m }; } });
      if (manque) { var os = essai({ rabaisConcession: e.rabaisConcession + manque.k }), gs = gainDe(os); gs.comptant = cents(res.parMode.comptant.cout - os.parMode.comptant.cout); l.push({ type: 'seuil', id: 'pave', titre: 'Baisser le prix de ' + mil(manque.k) + ' $ débloque l\'incitatif fédéral de 5 000 $ (' + NOMS[manque.m] + ')', montant: 5000, gain: gs, action: { rabais: e.rabaisConcession + manque.k } }); }
    }
    /* 5. Le kilométrage de la location */
    if (e.residuels && res.parMode.location.possible) Object.keys(e.residuels).forEach(function (km) {
      if (+km >= e.km || !e.residuels[km][e.termeLoc]) return; var o = essai({ km: +km, residuelPct: e.residuels[km][e.termeLoc][1] }).parMode.location, g = cents(res.parMode.location.paiement - o.paiement);
      if (g > 3) l.push({ type: 'km', id: km, titre: 'Location à ' + mil(km) + ' km par année au lieu de ' + mil(e.km), gain: { total: 0, mois: 0, comptant: 0, loc: g }, action: { km: +km } });
    });
    /* 6. À vérifier : jamais compté tout seul */
    var dejaV = {}; ['comptant', 'banque'].forEach(function (m) { res.parMode[m].aVerifier.forEach(function (x) { if (dejaV[x.id]) return; dejaV[x.id] = 1; l.push({ type: 'verifier', id: x.id, titre: x.nom + (m === 'banque' ? ' avec un prêt ordinaire de la banque' : ''), montant: x.montant, gain: { total: 0, mois: 0, comptant: 0, loc: 0 }, lss: x.lss, action: null }); }); });
    var rang = { oublie: 0, seuil: 0.5, urgence: 1, date: 2, terme: 3, question: 4, km: 5, verifier: 6 };
    l.sort(function (a, b) { return (rang[a.type] - rang[b.type]) || (Math.max(b.gain.total, b.gain.comptant) - Math.max(a.gain.total, a.gain.comptant)); });
  }

  /* -- Travailler le prix : partir d'un paiement (ou d'un profit) et trouver ce qu'il faut changer. -- */
  function paiementAvec(P, v, e, mode, chg) { var r = analyserUn(P, v, Object.assign({}, e, chg), mode); return r.possible ? r.paiement : null; }
  function analyserUn(P, v, e, mode) {
    var t = traits(v), tl = trouverLigne(P, t, e.date, e.ligneId); e = completer(e); if (e.ligneId && tl.ligne) { if (tl.ligne.regle.cab) t.cab = tl.ligne.regle.cab; if (tl.ligne.regle.diesel !== undefined) t.diesel = tl.ligne.regle.diesel; }
    return calculer(P, tl.sur && !(e.date > P.au || e.date < P.du) ? tl.ligne : null, t, e, mode);
  }
  /** Les façons d'arriver au paiement voulu : rabais de plus, comptant de plus, ou durée plus longue. cible = $ par mois, taxes incluses. */
  function viser(P, v, e, mode, cible) {
    e = completer(e);
    var base = paiementAvec(P, v, e, mode, {}), out = { base: base, cible: cible }; if (base === null || !(cible > 0)) return null;
    var cherche = function (cle, min, max) {
      var f = function (x) { var c = {}; c[cle] = x; return paiementAvec(P, v, e, mode, c); }, a = min, b = max, fb = f(b); if (fb === null) { /* trop loin : le résultat n'est plus permis (location) */ for (var z = 0; z < 24 && fb === null; z++) { b = a + (b - a) * 0.8; fb = f(b); } } if (fb === null || fb > cible) return null;
      for (var k = 0; k < 50; k++) { var m = (a + b) / 2, y = f(m); if (y !== null && y > cible) a = m; else b = m; } return Math.ceil(b);
    };
    out.rabais = cherche('rabaisConcession', base > cible ? e.rabaisConcession : -Math.max(0, e.prix), e.prix * 0.6);
    out.comptant = base > cible ? cherche('comptant', e.comptant, e.prix) : null;
    if (mode !== 'location') TERMES.forEach(function (n) { if (out.terme || n <= e.terme || base <= cible) return; var y = paiementAvec(P, v, Object.assign({}, e, { tauxBanque: e.banqueParTerme ? e.banqueParTerme[n] : e.tauxBanque }), mode, { terme: n }); if (y !== null && y <= cible) out.terme = { mois: n, paiement: y }; });
    return out;
  }
  /** Versement à une autre fréquence (12, 24, 26 ou 52 par an), même durée, même taux. */
  function parFrequence(r, f) { if (!r || !r.possible || !r.paiement || f === 12) return r ? r.paiement : 0; if (r.mode === 'location') return cents(r.paiement * 12 / f); var n = Math.round(r.terme * f / 12), i = (r.taux || 0) / 100 / f; return cents(i ? r.montant * i / (1 - Math.pow(1 + i, -n)) : r.montant / n); }
  /** Chercher dans le stock les véhicules qui entrent dans le paiement du client. liste = [{ v, e }], cible $ par mois, modes voulus. */
  function parPaiement(P, liste, cible, modes) {
    var out = []; liste.forEach(function (x) { var best = null; modes.forEach(function (m) { var r = analyserUn(P, x.v, x.e, m); if (r.possible && r.paiement > 0 && (!best || r.paiement < best.paiement)) best = r; }); if (best && best.paiement <= cible) out.push({ v: x.v, e: x.e, r: best }); });
    return out.sort(function (a, b) { return b.r.paiement - a.r.paiement; });
  }
  /** Ce que l'échange dit tout seul : total, solde, surévaluation, et les réponses aux questions de GM. */
  function echanges(liste) {
    var o = { valeur: 0, solde: 0, surevaluation: 0, conds: {} };
    (liste || []).forEach(function (x) { var val = nombre(x.valeur), vm = nombre(x.marchand), an = parseInt(x.annee, 10) || 0, n = norm([x.marque, x.modele].join(' ')); o.valeur += val; o.solde += nombre(x.solde); if (vm) o.surevaluation += val - vm;
      if (an >= 2015 && val > 0) { o.conds.echange2015 = true; if (/SILVERADO|SIERRA|COLORADO|CANYON|F ?[1-4]50|F SERIES|RANGER|MAVERICK|\bRAM\b|TUNDRA|TACOMA|TITAN|FRONTIER|RIDGELINE|GLADIATOR|SANTA CRUZ|CYBERTRUCK|LIGHTNING/.test(n) && !/PROMASTER/.test(n)) o.conds.echangeCamion = true; }
      if (val > 0 && (estElectrique(traits({ annee: an, modele: x.modele })) || /\b(PRIME|PHEV|HYBRID|HYBRIDE|EV|TESLA|IONIQ|LEAF|VOLT)\b/.test(n))) o.conds.proprioVe = true; if (/CADILLAC/.test(n) && val > 0) o.conds.fideliteCadillac = true; if (/\b(ACURA|ALFA|AUDI|BMW|GENESIS|INFINITI|JAGUAR|LAND ROVER|LINCOLN|LEXUS|MASERATI|MINI|MERCEDES|POLESTAR|PORSCHE|TESLA|VOLVO)\b/.test(n) && val > 0) o.conds.conqueteLuxe = true; });
    return o;
  }
  /** Le tableau classique : paiement selon la durée et le comptant. */
  /** Tous les programmes GM et gouvernementaux de ce véhicule, appliqués ou non, et pourquoi. */
  function tousProgrammes(P, res) {
    var m = {}, ordre = []; if (!res.ligne) return [];
    MODES.forEach(function (mode) {
      var q = res.parMode[mode]; if (mode === 'quasi' && !res.ligne.quasi) return;
      rabaisPossibles(P, res.ligne, res.traits, res.e, mode).concat(q.rabais.filter(function (x) { return x.gouv; })).forEach(function (x) {
        var y = m[x.id]; if (!y) { y = m[x.id] = { id: x.id, nom: x.nom, lss: x.lss, cond: x.cond || '', montant: 0, baisse: 0, modes: [], applique: [], gouv: !!x.gouv, employe: !!x.employe, inconnu: !!x.inconnu, verifier: false }; ordre.push(x.id); }
        y.montant = Math.max(y.montant, x.montant || 0); y.baisse = Math.max(y.baisse, x.baisseTaux || 0); y.modes.push(mode); if (x.verifier) y.verifier = true; if (q.rabais.some(function (z) { return z.id === x.id; })) y.applique.push(mode);
      });
    });
    return ordre.map(function (k) { var y = m[k], c = y.cond ? res.e.conds[y.cond] : null; y.etat = y.inconnu && !y.montant && (!y.cond || c) ? 'cout' : y.applique.length ? 'applique' : ((res.e.retires || {})[y.id] ? 'retire' : (y.cond && c === undefined ? 'demander' : (y.cond && !c ? 'non' : (y.inconnu ? 'cout' : (y.verifier ? 'verifier' : 'ecarte'))))); return y; });
  }
  function grillePaiements(P, v, e, mode, comptants) {
    return (mode === 'location' ? TERMES_LOC : TERMES).map(function (n) {
      return { terme: n, cases: comptants.map(function (c) { var chg = { comptant: c }; if (mode === 'location') { chg.termeLoc = n; if (e.residuels && e.residuels[e.km]) chg.residuelPct = e.residuels[e.km][n] ? e.residuels[e.km][n][1] : 0; } else { chg.terme = n; if (e.banqueParTerme) chg.tauxBanque = e.banqueParTerme[n]; } return paiementAvec(P, v, e, mode, chg); }) };
    });
  }
  /** Profit avant : prix vendu − coûtant − part de la concession − ce qu'on donne de trop sur l'échange. */
  function profit(e, r, cout) { if (!cout) return null; return cents(e.prix - e.rabaisConcession - cout - (r && r.partConcession || 0) + (r && r.indemnite || 0) - (e.surevaluation || 0)); }

  /* -- Le taux ordinaire des banques (Taux Einstein) : le plus bas taux fixe offert à tous pour un neuf de cette année. -- */
  var RESERVE = /EMPLOY|ARRIVANT|RESIDENT|DETENTEUR|COMPTE|SPECIALISE|NEAR PRIME|PRET SPL|INDEPENDANT|INDEPENDENT|AUTOCAPITAL|ICEBERG|\bVW\b|HONDA|NIVEAU \d/, VERT = /\bECO\b|\bVE\b|\bEV\b|VERTE?\b|HYBRID|ELECTRI|CLEAN ENERGY/;
  function tauxBanques(progs, o) {
    var out = {}; [36, 48, 60, 72, 84].forEach(function (n) {
      (progs || []).forEach(function (p) {
        if (p.actif === false || p.enVigueur === false || p.typeTaux !== 'fixe' || p.etat === 'occasion' || p.client === 'affaires') return;
        var nom = norm(p.institution + ' ' + p.programme); if (RESERVE.test(nom) || RESERVE.test(norm(p.exige)) || (VERT.test(nom) && !o.electrique)) return;
        if (o.province === 'QC' && /\bROC\b/.test(nom)) return; if (o.province !== 'QC' && /\bQC\b|QUEBEC/.test(nom)) return;
        if ((p.concessions || []).length && p.concessions.indexOf(o.compagnie) < 0) return;
        if ((p.anneeMin && o.an < p.anneeMin) || (p.anneeMax && o.an > p.anneeMax) || (p.montantMin && o.montant && o.montant < p.montantMin) || (p.montantMax && o.montant > p.montantMax)) return;
        (p.paliers || []).forEach(function (x) {
          if ((x.termeMin && n < x.termeMin) || (x.termeMax && n > x.termeMax) || (x.montantMin && o.montant && o.montant < x.montantMin) || (x.montantMax && o.montant > x.montantMax)) return;
          if (!(x.taux > 0)) return; if (!out[n] || x.taux < out[n].taux) out[n] = { taux: x.taux, banque: p.institution, programme: p.programme };
        });
      });
    }); return out;
  }
  var Calcul = { versement: versement, soldeApres: soldeApres, tauxPour: tauxPour, traits: traits, convient: convient, augmentationGm: augmentationGm, trouverLigne: trouverLigne, rabaisPossibles: rabaisPossibles, meilleurEnsemble: meilleurEnsemble, taxeLuxe: taxeLuxe, estElectrique: estElectrique, incitatifsVe: incitatifsVe, viser: viser, parFrequence: parFrequence, parPaiement: parPaiement, echanges: echanges, analyserUn: analyserUn, completer: completer, grillePaiements: grillePaiements, profit: profit, calculer: calculer, analyser: analyser, tauxBanques: tauxBanques, nombre: nombre, norm: norm, NOMS: NOMS, TERMES: TERMES, TERMES_LOC: TERMES_LOC, dateAffiche: dateAffiche, tousProgrammes: tousProgrammes, tvpCB: tvpCB, prixEmployes: prixEmployes };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Calcul; return; }

  /* ======================================================= La page */
  var h = A.h, CIES = { STM: { nom: 'Ste-Marie Automobiles', prov: 'QC', taxe: 14.975 }, HAWKS: { nom: 'Hawkesbury Chevrolet Cadillac', prov: 'ON', taxe: 13 } };
  /* Taux de 2026 (canada.ca, table TPS/TVH par province). C.-B. : la TVP monte avec le prix, voir tvpCB. */
  var PROVS = [['QC', 'Québec', 14.975, 'TPS et TVQ'], ['ON', 'Ontario', 13, 'TVH'], ['NB', 'Nouveau-Brunswick', 15, 'TVH'], ['NS', 'Nouvelle-Écosse', 14, 'TVH'], ['PE', 'Île-du-Prince-Édouard', 15, 'TVH'], ['NL', 'Terre-Neuve-et-Labrador', 15, 'TVH'], ['MB', 'Manitoba', 12, 'TPS et TVD'], ['SK', 'Saskatchewan', 11, 'TPS et TVP'], ['AB', 'Alberta', 5, 'TPS'], ['BC', 'Colombie-Britannique', 12, 'TPS et TVP'], ['YT', 'Yukon', 5, 'TPS'], ['NT', 'Territoires du Nord-Ouest', 5, 'TPS'], ['NU', 'Nunavut', 5, 'TPS']];
  var TAXES = {}; PROVS.forEach(function (x) { TAXES[x[0]] = x[2]; });
  function pctTaxe(n) { return Number(n).toLocaleString('fr-CA', { maximumFractionDigits: 3 }) + '\u00a0%'; }
  function nomTaxe(prov, n) { var x = PROVS.filter(function (y) { return y[0] === prov; })[0]; return x ? x[3] + ' ' + pctTaxe(n === undefined ? x[2] : n) : ''; }
  var LF = { 12: '', 24: 'Deux fois par mois', 26: 'Aux 2 semaines', 52: 'Par semaine' };
  var ACCESSOIRES = [["Tapis et protection intérieure", ["Doublures de plancher toutes saisons|All-weather floor liners", "Tapis protecteurs toutes saisons|All-weather floor mats", "Doublure intégrée de l'espace utilitaire|Integrated cargo liner", "Tapis de l'espace utilitaire arrière|Cargo area mat", "Plateau de rangement de l'espace utilitaire|Cargo area tray", "Groupe de protection intérieure|Interior protection package"]], ["Caisse et remorquage", ["Doublure de caisse vaporisée|Spray-on bedliner", "Doublure de caisse amovible|Drop-in bedliner", "Cache-caisse souple|Soft tonneau cover", "Cache-caisse rigide|Hard tonneau cover", "Attelage de remorque|Trailer hitch", "Sellette d'attelage ou attelage en S|Fifth-wheel or gooseneck hitch package", "Commande de freins de remorque|Trailer brake controller"]], ["Marchepieds et carrosserie", ["Marchepieds noirs|Black assist steps", "Marchepieds tubulaires noirs, 6 po|Black tubular assist steps, 6 in.", "Marchepieds tout terrain|Off-road assist steps", "Marchepieds sport|Sport assist steps", "Pare-boue moulés, avant et arrière|Moulded splash guards, front and rear", "Porte-bagages de toit|Roof rack cross rails", "Déflecteurs de glaces|Window deflectors", "Déflecteur de capot|Hood deflector", "Pellicule protectrice de peinture|Paint protection film", "Vitres teintées|Window tint"]], ["Roues et pneus", ["Verrous de roues|Wheel locks", "Roues de 20 po|20-in. wheels", "Roues de 22 po noires|22-in. black wheels", "Roues de 24 po noires|24-in. black wheels", "Pneus d'hiver|Winter tires", "Pneus d'hiver montés sur roues|Winter tires mounted on wheels"]], ["Apparence et confort", ["Emblèmes noirs|Black emblems", "Emblème avant lumineux|Illuminated front emblem", "Plaques signalétiques noires|Black nameplates", "Couvre-pédales sport|Sport pedal covers", "Éclairage de pas de porte|Illuminated door sills", "Démarreur à distance|Remote start", "Borne de recharge à domicile|Home charging station"]]];
  function totalDe(l) { return (l || []).reduce(function (s, x) { return s + nombre(x.prix); }, 0); }
  /* Profit des accessoires : seulement ceux dont le coût est entré. */
  function gainDe(l) { return (l || []).reduce(function (s, x) { return nombre(x.prix) && nombre(x.cout) ? s + nombre(x.prix) - nombre(x.cout) : s; }, 0); }
  function accAnglais(nom) { var t = ''; ACCESSOIRES.forEach(function (g) { g[1].forEach(function (n) { var p = n.split('|'); if (p[0] === nom) t = p[1]; }); }); return t; }
  function texteAcc(l) { return (l || []).filter(function (y) { return nombre(y.prix); }).map(function (y) { return (y.nom || 'Accessoire') + ', ' + arg(nombre(y.prix), 2); }).join(' ; '); }
  var EXCLUS = ['service', 'direction_service', 'marketing', 'utilisateur', 'rh', 'inactif'];
  var STATUTS = { brouillon: 'En cours', aapprouver: 'À approuver', approuvee: 'Approuvée', refusee: 'À retravailler', vendue: 'Vendue', perdue: 'Perdue' };
  var CSS = [
    '.dk-page { max-width: 1280px; } .dk-cols { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 16px; align-items: start; }',
    '.dk-form[hidden] { display: none !important; } .dk-form { display: flex; flex-direction: column; gap: 12px; } .dk-bloc { background: var(--carte); border: 1px solid var(--ligne); border-radius: var(--rayon); padding: 14px 16px; }',
    '.dk-bloc h2 { font-size: 15px; margin: 0 0 10px; } .dk-g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }',
    '.dk-entete { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 12px; padding: 10px 14px; background: #fff; border-bottom: 3px solid #B08D3E; } .dk-form .dk-g2 { align-items: end; } .dk-entete img { height: 64px; width: auto; max-width: 60%; } .dk-entete .dk-photo { height: 110px; border-radius: 8px; object-fit: cover; }',
    '.dk-final { display: flex; justify-content: space-between; align-items: baseline; margin: 10px 0 4px; padding: 8px 12px; border-radius: 8px; background: var(--vert-clair); } .dk-final b { font-size: 17px; font-variant-numeric: tabular-nums; }',
    '.dk-page input.saisie, .dk-page select.saisie { width: 100%; height: 36px; } .dk-page .champ > label { font-size: 12.5px; color: var(--encre-3); font-weight: 600; } .dk-aide { font-size: 12.5px; color: var(--encre-3); margin: 4px 0 0; }',
    '.dk-sugg { max-height: 300px; overflow-y: auto; border: 1px solid var(--ligne-forte); border-radius: 8px; margin-top: 6px; background: var(--carte); } .dk-sugg button { display: block; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--ligne); background: none; padding: 8px 10px; } .dk-sugg button:hover, .dk-sugg button:focus-visible { background: var(--vert-clair); } .dk-sugg small { color: var(--encre-3); display: block; }',
    '.dk-veh strong { font-size: 15px; } .dk-veh p { margin: 2px 0; color: var(--encre-3); font-size: 13px; }',
    '.dk-puces { display: flex; gap: 6px; flex-wrap: wrap; } .dk-puces button { border: 1px solid var(--ligne-forte); background: var(--carte); border-radius: 8px; padding: 7px 11px; min-height: 34px; } .dk-puces button[aria-pressed=true] { background: var(--vert); border-color: var(--vert); color: #fff; font-weight: 600; }',
    '.dk-reco { background: var(--vert-clair); border: 1px solid #BFE0CD; border-radius: var(--rayon); padding: 16px 18px; } .dk-reco h2 { font-size: 20px; margin: 0 0 6px; } .dk-reco p { margin: 4px 0; font-size: 14.5px; line-height: 1.5; max-width: 75ch; } .dk-reco .dk-paie { font-variant-numeric: tabular-nums; }',
    '.dk-res { display: flex; flex-direction: column; gap: 14px; min-width: 0; } .dk-avis { background: var(--ambre-bg); border: 1px solid var(--ambre-bord); color: #6B430A; border-radius: 8px; padding: 10px 12px; font-size: 13.5px; }',
    '.dk-idees { list-style: none; margin: 0; padding: 0; } .dk-idees li { display: flex; gap: 12px; align-items: center; justify-content: space-between; padding: 10px 0; border-top: 1px solid var(--ligne); } .dk-idees li:first-child { border-top: 0; padding-top: 2px; } .dk-idees b { display: block; font-size: 14px; font-weight: 600; } .dk-idees small { color: var(--encre-3); font-size: 12.5px; display: block; } .dk-idees .dk-gain { color: var(--vert-fonce); font-weight: 600; font-size: 13px; } .dk-idees .dk-perte { color: var(--rouge); font-weight: 600; font-size: 13px; } .dk-gestes { display: flex; gap: 6px; flex: none; flex-wrap: wrap; justify-content: flex-end; }',
    '.dk-defil { overflow-x: auto; } .dk-table { width: 100%; border-collapse: collapse; font-size: 13.5px; font-variant-numeric: tabular-nums; min-width: 760px; table-layout: fixed; } .dk-table th, .dk-table td { padding: 7px 10px; text-align: right; border-bottom: 1px solid var(--ligne); vertical-align: top; } .dk-table th:first-child, .dk-table td:first-child { text-align: left; color: var(--encre-3); font-weight: 500; width: 130px; } .dk-table thead th { font-size: 13.5px; color: var(--encre); font-weight: 700; } .dk-table .dk-gros td { font-size: 18px; white-space: nowrap; font-weight: 700; color: var(--encre); } .dk-table .dk-gros td:first-child { white-space: normal; font-size: 13.5px; font-weight: 500; } .dk-table .dk-bon { background: var(--vert-clair); } .dk-table .dk-non { white-space: normal; font-weight: 400; display: block; color: var(--encre-4); font-size: 12.5px; text-align: left; } .dk-rab { display: block; font-size: 12.5px; line-height: 1.35; margin-bottom: 5px; } .dk-rab b { white-space: nowrap; } .dk-rab button { border: 0; background: none; padding: 2px 0; color: var(--encre-3); text-decoration: underline; font-size: 12px; }',
    '.dk-faits { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; } .dk-faits label { display: inline-flex; gap: 6px; align-items: center; border: 1px solid var(--ligne-forte); border-radius: 8px; padding: 5px 9px; font-size: 13px; cursor: pointer; } .dk-vide { color: var(--encre-3); padding: 28px 8px; text-align: center; }',
    '@media (max-width: 980px) { .dk-cols { grid-template-columns: minmax(0, 1fr); } } @media (max-width: 560px) { .dk-idees li { flex-direction: column; align-items: stretch; } .dk-gestes { justify-content: flex-start; } }'
    ,'.dk-onglets { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--ligne-forte); margin-bottom: 14px; } .dk-onglets button { border: 0; background: none; padding: 10px 14px; font-weight: 600; color: var(--encre-3); border-bottom: 3px solid transparent; margin-bottom: -1px; } .dk-onglets button[aria-selected=true] { color: var(--vert-fonce); border-color: var(--vert); }',
    '.dk-form details > summary { cursor: pointer; font-size: 15px; font-weight: 600; } .dk-form details[open] > summary { margin-bottom: 10px; } .dk-form summary small { float: right; font-weight: 500; color: var(--encre-3); font-size: 13px; font-variant-numeric: tabular-nums; }',
    '.dk-lu { display: flex; align-items: center; min-height: 44px; font-size: 16px; }',
    '.dk-ech { border: 1px solid var(--ligne); border-radius: 8px; padding: 10px; margin-bottom: 10px; } .dk-ech-tete { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; margin-bottom: 8px; } .dk-ech-tete b { font-size: 14px; } .dk-ech small { color: var(--encre-3); display: block; font-size: 12.5px; } .dk-etat { font-size: 12.5px; font-weight: 600; color: var(--ambre); } .dk-etat.ok { color: var(--vert-fonce); } .dk-etat.non { color: var(--rouge); }',
    '.dk-prod { display: grid; grid-template-columns: minmax(0, 1fr) 84px 84px 30px; gap: 6px; margin-bottom: 6px; } .dk-prod.sans-cout { grid-template-columns: minmax(0, 1fr) 90px 30px; }',
    '.dk-acc .dk-prod { grid-template-columns: 1fr 1fr 30px; margin-bottom: 10px; } .dk-acc .dk-prod.sans-cout { grid-template-columns: 1fr 30px; } .dk-acc .dk-prod input:first-child { grid-column: 1 / -1; } .dk-page .dk-acc select.saisie { width: 100%; }',
    '.dk-onglets[hidden] { display: none; } .dk-liste th, .dk-liste td { text-align: left !important; vertical-align: top; } .dk-liste td small { display: block; }',
    '.dk-suite { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 12px; }',
    '.dk-tete { background: var(--carte); border: 1px solid var(--ligne); border-radius: var(--rayon); padding: 14px 18px; margin-bottom: 14px; } .dk-tete-haut { display: flex; justify-content: space-between; gap: 14px; align-items: flex-end; flex-wrap: wrap; } .dk-tete h2 { font-size: 20px; margin: 4px 0 0; } .dk-tete p { margin: 2px 0 0; color: var(--encre-3); font-size: 13.5px; } .dk-tete .dk-manque { margin-top: 12px; color: var(--encre); } .dk-appro { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 10px; font-size: 13.5px; }',
    '.dk-etapes { list-style: none; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; margin: 14px 0 0; padding: 0; } .dk-etapes button { width: 100%; height: 100%; display: flex; gap: 10px; align-items: center; text-align: left; border: 1px solid var(--ligne-forte); border-radius: 8px; background: var(--carte); padding: 9px 12px; color: var(--encre); } .dk-etapes button:hover:enabled { background: var(--vert-clair); } .dk-etapes b, .dk-etapes small { display: block; } .dk-etapes b { font-size: 14px; } .dk-etapes small { font-size: 12.5px; color: var(--encre-3); } .dk-etapes button:disabled { background: var(--fond); cursor: not-allowed; } .dk-etapes button:disabled b { color: var(--encre-3); } .dk-num { flex: none; width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid var(--ligne-forte); display: grid; place-items: center; font-size: 13px; font-weight: 700; } .dk-etapes .fait .dk-num { background: var(--vert); border-color: var(--vert); color: #fff; } .dk-etapes button[aria-current=step] { border-color: var(--vert); background: var(--vert-clair); } .dk-etapes button[aria-current=step] .dk-num { border-color: var(--vert); }',
    '.dk-verrou { display: flex; justify-content: space-between; gap: 12px; align-items: center; flex-wrap: wrap; background: var(--vert-clair); border-radius: 8px; padding: 12px 14px; font-size: 14px; } .dk-form[inert], .dk-res[inert] { opacity: .65; } .dk-gauche { justify-content: flex-start; } .dk-suite { font-size: 15px; max-width: 70ch; margin: 14px 0; } .dk-corrige { max-width: 260px; margin-top: 16px; }',
    '.dk-piste { list-style: none; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin: 6px 0 0; padding: 0; } .dk-piste li { border-top: 5px solid var(--ligne-forte); padding-top: 7px; color: var(--encre-3); } .dk-piste b, .dk-piste small { display: block; font-size: 13px; } .dk-piste b { font-weight: 600; } .dk-piste li.fait, .dk-piste li.ici { border-color: var(--vert); } .dk-piste li.ici b { color: var(--encre); font-weight: 700; } .dk-journal { list-style: none; margin: 0; padding: 0; } .dk-journal li { padding: 8px 0; border-top: 1px solid var(--ligne); } .dk-journal li:first-child { border-top: 0; } .dk-journal b { display: block; font-size: 14px; font-weight: 600; } .dk-journal small { color: var(--encre-3); font-size: 12.5px; }',
    '.dk-filtres { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; } .dk-filtres .dk-cherche { width: 270px; } .dk-filtres .dk-ligne .champ:not(.dk-cherche) { width: 200px; } .dk-tableau { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; align-items: start; } .dk-tableau > section { background: var(--fond-2, #eef1f4); border-radius: 10px; padding: 12px 10px; min-width: 0; } .dk-tableau h3 { font-size: 14px; margin: 0; padding: 0 4px; display: flex; justify-content: space-between; gap: 8px; } .dk-tableau h3 span { font-variant-numeric: tabular-nums; color: var(--encre-3); } .dk-tableau section > .dk-aide { padding: 0 4px; margin: 2px 0 0; } .dk-tableau .dk-vide { padding: 16px 4px; font-size: 13px; }',
    '.dk-colonne { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; } .dk-colonne.dk-large { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); margin: 0; } .dk-carte { background: var(--carte); border: 1px solid var(--ligne); border-radius: 8px; padding: 10px 12px; overflow-wrap: anywhere; } .dk-carte.relance { border-color: var(--ambre-bord); background: var(--ambre-bg); } .dk-carte .dk-lien { font-size: 14.5px; font-weight: 600; text-align: left; } .dk-carte p { margin: 2px 0 0; font-size: 13px; } .dk-carte small { display: block; color: var(--encre-3); font-size: 12.5px; margin-top: 4px; } .dk-carte .dk-etat { display: block; margin-top: 4px; } .dk-etat.neutre { color: var(--encre-3); } .dk-carte .dk-gestes { margin-top: 8px; }',
    '@media (max-width: 1100px) { .dk-tableau { grid-template-columns: repeat(2, minmax(0, 1fr)); } } @media (max-width: 700px) { .dk-tableau, .dk-etapes { grid-template-columns: minmax(0, 1fr); } .dk-piste { grid-template-columns: minmax(0, 1fr); } .dk-piste li { border-top: 0; border-left: 5px solid var(--ligne-forte); padding: 4px 0 4px 10px; } .dk-filtres .dk-cherche, .dk-filtres .dk-ligne, .dk-filtres .dk-ligne .champ:not(.dk-cherche) { width: 100%; } }',
    '.dk-prive { border-left: 4px solid var(--encre-3); } .dk-profit { width: 100%; max-width: 560px; border-collapse: collapse; font-size: 14px; } .dk-profit td { padding: 6px 0; border-bottom: 1px solid var(--ligne); vertical-align: top; } .dk-profit td:last-child { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; padding-left: 16px; } .dk-profit small { display: block; color: var(--encre-3); font-size: 12.5px; } .dk-profit .dk-total td { font-weight: 700; font-size: 16px; }',
    '.dk-s-plus { grid-template-columns: minmax(0, 1fr); } .dk-s-plus > * { min-width: 0; } .dk-tclient { overflow-x: auto; } @media (max-width: 640px) { .dk-client .dk-entete { flex-wrap: wrap; } .dk-client .dk-entete img { max-width: 45%; object-fit: contain; } .dk-bloc.dk-client { padding: 14px 12px; } .dk-tclient th, .dk-tclient td { padding-left: 4px; padding-right: 4px; } } .dk-client { padding: 24px 28px; } .dk-client > h2 { font-size: 24px; margin: 0 0 2px; } .dk-client p { font-size: 14.5px; } .dk-cartes { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin: 18px 0; } .dk-cartes > div { background: var(--vert-clair); border-radius: 10px; padding: 14px 16px; } .dk-cartes span, .dk-cartes small { display: block; color: var(--encre-3); font-size: 13.5px; } .dk-cartes b { display: block; font-size: 28px; line-height: 1.25; font-variant-numeric: tabular-nums; } .dk-tclient { overflow-x: auto; } .dk-tclient table { width: 100%; border-collapse: collapse; font-size: 14.5px; font-variant-numeric: tabular-nums; } .dk-tclient td, .dk-tclient th { padding: 8px 10px; text-align: right; border-bottom: 1px solid var(--ligne); } .dk-tclient td:first-child, .dk-tclient th:first-child { text-align: left; } .dk-tclient .g td { font-weight: 700; } .dk-client .dk-ligne .champ { width: auto; }',
    '.dk-progs td { vertical-align: top; } .dk-progs tbody tr { cursor: default; } .dk-progs td:nth-child(3), .dk-progs th:nth-child(3), .dk-progs td:nth-child(4), .dk-progs th:nth-child(4) { text-align: left; } .dk-progs td:nth-child(4) { min-width: 170px; } .dk-progs label { display: block; margin-top: 4px; font-size: 13px; cursor: pointer; } .dk-progs .dk-etat { display: block; }',
    '.dk-chiffres { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px 18px; margin-bottom: 14px; } .dk-chiffres span { display: block; font-size: 12.5px; color: var(--encre-3); } .dk-chiffres b { font-size: 18px; font-variant-numeric: tabular-nums; } .dk-chiffres b.neg { color: var(--rouge); }',
    '.dk-ligne { display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-end; } .dk-ligne .champ { width: 170px; } .dk-stock { width: 100%; border-collapse: collapse; font-size: 13.5px; } .dk-stock th, .dk-stock td { padding: 8px 10px; border-bottom: 1px solid var(--ligne); text-align: right; font-variant-numeric: tabular-nums; } .dk-stock th:first-child, .dk-stock td:first-child { text-align: left; } .dk-stock tbody tr { cursor: pointer; } .dk-stock tbody tr:hover { background: var(--vert-clair); } .dk-stock small { color: var(--encre-3); display: block; } .dk-stock td.oui { background: var(--vert-clair); font-weight: 600; } .dk-lien { border: 0; background: none; padding: 0; color: var(--vert-fonce); font-weight: 600; text-align: left; }'
    ,'.dk-l2 { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 16px; align-items: start; } .dk-l2-liste { display: flex; flex-direction: column; gap: 8px; } .dk-lc { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 14px; align-items: center; width: 100%; min-height: 76px; text-align: left; background: var(--carte); border: 1px solid var(--ligne); border-radius: 12px; padding: 12px 16px; cursor: pointer; font: inherit; color: var(--encre); } .dk-lc:hover { border-color: var(--vert); } .dk-lc.choisi { border: 2px solid var(--vert); padding: 11px 15px; background: var(--vert-clair); } .dk-lc:focus-visible { outline: 3px solid var(--vert); outline-offset: 2px; } .dk-av { width: 44px; height: 44px; border-radius: 50%; background: #E6EBF0; color: var(--encre); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px; } .dk-lc-nom { display: block; font-size: 16.5px; font-weight: 700; overflow-wrap: anywhere; } .dk-lc-sous { display: block; font-size: 13.5px; color: var(--encre-3); margin-top: 2px; } .dk-lc-droite { text-align: right; } .dk-lc-paie { display: block; font-size: 19px; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; } .dk-lc-paie small { font-size: 12px; font-weight: 500; color: var(--encre-3); } .dk-pill { display: inline-block; margin-top: 4px; padding: 3px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 600; background: #EEF1F4; color: var(--encre-3); white-space: nowrap; } .dk-pill.ambre { background: var(--ambre-bg); color: var(--ambre); } .dk-pill.bleu { background: #E3EEFB; color: #1A64BF; } .dk-pill.vert { background: var(--vert-clair); color: var(--vert-fonce, #006B33); } .dk-pan { position: sticky; top: 12px; background: var(--carte); border: 1px solid var(--ligne); border-radius: 14px; padding: 20px; } .dk-pan h2 { font-size: 22px; margin: 0; } .dk-pan .dk-lc-sous { font-size: 14px; } .dk-pan-paie { margin: 16px 0 12px; background: var(--vert-clair); border-radius: 12px; padding: 14px 16px; } .dk-pan-paie span { display: block; font-size: 13px; color: var(--encre-3); } .dk-pan-paie b { display: block; font-size: 30px; line-height: 1.2; font-variant-numeric: tabular-nums; } .dk-pan-paie small { display: block; font-size: 13px; color: var(--encre-3); margin-top: 2px; } .dk-pan .dk-etat { display: block; margin: 6px 0; } .dk-pan-gestes { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; } .dk-pan-gestes .btn { width: 100%; justify-content: center; min-height: 44px; } .dk-l2-plus { text-align: center; } @media (max-width: 980px) { .dk-l2 { grid-template-columns: minmax(0, 1fr); } .dk-pan { display: none; } }'
    ,'.dk-gr { border-collapse: separate; border-spacing: 4px; width: 100%; font-variant-numeric: tabular-nums; } .dk-gr th { font-size: 13px; font-weight: 600; color: var(--encre-3); padding: 4px 6px; text-align: center; } .dk-gr th[scope=row] { text-align: left; white-space: nowrap; } .dk-gr td { padding: 0; } .dk-gr td button { width: 100%; min-height: 48px; border: 2px solid transparent; border-radius: 8px; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; color: var(--encre); white-space: nowrap; padding: 0 6px; } @media (max-width: 900px) { .dk-gr { border-spacing: 3px; } .dk-gr td button { font-size: 13px; padding: 0 3px; min-height: 44px; } .dk-gr th { font-size: 12px; padding: 2px 3px; } } .dk-gr td button:hover { border-color: var(--encre); } .dk-gr td button.oui { border-color: var(--encre); box-shadow: 0 0 0 2px #fff inset; } .dk-gr td button:disabled { cursor: default; background: #F4F6F8 !important; color: var(--encre-3); } .dk-gr-leg { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--encre-3); margin-top: 8px; flex-wrap: wrap; } .dk-gr-leg i { display: inline-block; width: 120px; height: 10px; border-radius: 4px; background: linear-gradient(90deg, #E6F4EC, #4FB57D, #006B33); }'
    ,'.dk-g3 { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; } .dk-coche { display: inline-flex; gap: 8px; align-items: center; margin: 12px 0; cursor: pointer; } .dk-page textarea.saisie { width: 100%; height: auto; } .dk-idees .dk-etat { display: block; }'
  ].join('\n');
  function css() { if (document.getElementById('css-desking')) return; var s = document.createElement('style'); s.id = 'css-desking'; s.textContent = CSS; document.head.appendChild(s); }
  function role() { return String((A.session && (A.session.role || (A.session.perms || {}).role)) || '').toLowerCase(); }
  function dirige() { var p = (A.session || {}).perms || {}; return ['proprietaire', 'admin', 'gestionnaire', 'direction_ventes', 'directeur_commercial'].indexOf(role()) >= 0 || !!p.gererUtilisateurs || !!p.gererAdmins; }
  function cies() { return A.codesPour ? A.codesPour('inventaire').filter(function (c) { return CIES[c]; }) : []; }
  function peutVoir() { var r = role(); return !!r && EXCLUS.indexOf(r) < 0 && cies().length > 0; }
  function arg(n, d) { return A.fmtArgent(Math.abs(n) < (d ? 0.005 : 0.5) ? 0 : n, d === undefined ? 0 : d); }
  function pct(n) { return Number(n).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '\u00a0%'; }
  function ajd() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  /* La transaction en cours survit à un détour par l'évaluation (mémoire de la page seulement). */
  var BROUILLON = null;

  /* Programmes GM : en mémoire seulement (confidentiels), 2 h. */
  var cache = { p: null, le: 0, enCours: null };
  function charger() {
    if (cache.p && Date.now() - cache.le < 7200000) return Promise.resolve(cache.p);
    if (cache.enCours) return cache.enCours;
    cache.enCours = A.get({ desking: '1' }, { secours: false, delai: 60000 }).then(function (d) {
      cache.enCours = null; if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || !d.programme) throw new Error('Le script n\'est pas à jour : déployez la version qui contient Desking.gs.');
      cache.p = d.programme; cache.le = Date.now(); return cache.p;
    }, function (e) { cache.enCours = null; throw e; });
    return cache.enCours;
  }
  /* Résiduels : les locations du mois lues sur le site de la concession (?programmesMois). */
  function jetons(t) {
    t = norm(String(t || '').replace(/SIERRA\s*:\s*([^\/]+?)\s*\/\s*(?:YKN|YUKON)\s*\/\s*YKNXL\s*:\s*(.+)$/i, function (m, a, b, pos, tout) { return /YUKON|YKN/i.test(tout.slice(0, pos)) ? b : a; }));
    t = t.replace(/PRIVILEGIE|\bPREF\b/g, 'PREFERRED').replace(/SPORT DE TOURISME?|SPORT TOURING/g, 'ST').replace(/WORK TRUCK/g, 'WT').replace(/PACKAGE WT OPTION \d/g, 'WT').replace(/PACKAGE (LT|LS|RS) OPTION (\d)/g, '$2$1').replace(/\bHI?CTRY\b|\bHICNTY\b/g, 'HIGHCOUNTRY').replace(/\bAU ULTIMATE\b/g, 'DENALI ULTIMATE').replace(/CUSTOM TRAIL BOSS/g, 'CUSTOM TRAILBOSS').replace(/LT TRAIL BOSS/g, 'LT TRAILBOSS').replace(/TRAIL BOSS/g, 'TRAILBOSS').replace(/HIGH COUNTRY/g, 'HIGHCOUNTRY').replace(/\bLT TRAILBOSS\b/g, 'TRAILBOSS').replace(/PERSONNALISEE?/g, 'CUSTOM').replace(/SIGNSPORT/g, 'SIGNATURE SPORT').replace(/LUXE HAUT DE GAMME/g, 'PREMIUM LUXURY').replace(/\bLUXE\b/g, 'LUXURY').replace(/V SERIES|SERIE V|(OPTIQ|LYRIQ) V\b/g, 'VSERIES').replace(/\bSIERRA PRO\b/g, 'PRO').replace(/CABRIOLET|CONVERTIBLE/g, 'CABRIO');
    return t.split(' ').filter(function (x) { return /^([123]?LT|[12]?LS|[12]?RS|[123]LZ|LTZ|PREMIER|RST|Z71|ZR2|WT|CUSTOM|TRAILBOSS|HIGHCOUNTRY|PRO|SLE|SLT\d?|ELEVATION|AT4X?|DENALI|ULTIMATE|PREFERRED|ST|AVENIR|ACTIV|SS|2X|3X|CABRIO|HYBRID|PASSENGER|CARGO|ESV|IQL|LUXURY|SPORT|PLATINUM|PREMIUM|SIGNATURE|VSERIES)$/.test(x); }).map(function (x) { return x === 'LTZ' ? 'PREMIER' : x.replace(/^[12](RS|LT|LS)$/, '$1').replace(/^SLT\d$/, 'SLT'); });
  }
  function autonomie(t) { t = norm(String(t || '')); return /MAX(IMUM)? RANGE|AUTONOMIE MAX/.test(t) ? 'max' : (/EXTENDED RANGE|AUTONOMIE (PROLONGEE|ETENDUE)/.test(t) ? 'ext' : (/STANDARD RANGE|AUTONOMIE STANDARD/.test(t) ? 'std' : '')); }
  function residuels(progs, v, t) {
    var num = (/(2500|3500)/.exec(norm(v.modele)) || [])[1] || '', pk = /PICKUP|SUT|CAMION/.test(norm(v.modele)), a = jetons([v.modele, v.version].join(' '));
    var l = (progs || []).filter(function (p) {
      if (t.cab === 'tronque' || p.type !== 'location' || !p.grille || +p.anneeMin > t.an || +p.anneeMax < t.an) return false;
      var pt = traits({ annee: t.an, modele: p.modele }); if (pt.modele !== t.modele) return false;
      if (num && String(p.modele).indexOf(num) < 0) return false;
      return t.modele !== 'HUMMER EV' || /PICKUP/i.test(p.modele) === pk;
    }).map(function (p) {
      var b = jetons([p.modele, p.version].join(' ')), s = 0; a.forEach(function (x) { s += b.indexOf(x) >= 0 ? 2 : -0.5; }); b.forEach(function (x) { if (a.indexOf(x) < 0) s -= 1; });
      var g = null; try { g = JSON.parse(p.grille).l; } catch (e) {} return { id: p.id, modele: p.modele, version: p.version || '', nom: [p.modele, p.version].filter(Boolean).join(' '), s: s, g: g, exact: a.length > 0 && a.slice().sort().join() === b.slice().sort().join() };
    }).filter(function (x) { return x.g; }).sort(function (x, y) { return y.s - x.s; });
    var vus = {}; l = l.filter(function (x) { if (vus[x.nom]) return false; vus[x.nom] = 1; return true; });
    /* Sûr : même version, ou tous les choix donnent le même résiduel. */
    var memes = l.length > 0 && l.every(function (x) { return JSON.stringify(x.g) === JSON.stringify(l[0].g); });
    var ex = l.filter(function (x) { return x.exact; });
    /* Silverado EV / Sierra EV : la même version existe en plusieurs autonomies. */
    var auto = autonomie([v.modele, v.version].join(' ')), exa = auto ? ex.filter(function (x) { return autonomie(x.nom) === auto; }) : []; if (exa.length) ex = exa;
    var un = ex.length > 0 && ex.every(function (x) { return JSON.stringify(x.g) === JSON.stringify(ex[0].g); });
    return { liste: l, choix: memes ? l[0] : (un ? ex[0] : null) };
  }


  /* ---------------- L'évaluation : toutes les valeurs que la personne a le droit de voir ----------------
     Représentant : ses demandes, montant confirmé seulement (evalDemandes). Les autres : aussi le registre des évaluations. */
  function evaluationsConnues() {
    var out = {}, portail = !!(A.representantEval && A.representantEval()), reg = !portail && A.evaluations && A.evaluations.enCache ? A.evaluations.enCache() : null, dem = A.evalDemandes ? A.evalDemandes.enCache() : null;
    ((reg && reg.evaluations) || []).forEach(function (r) { if (!r.vin) return; var su = r.suivi || {}; out[String(r.vin).toUpperCase()] = { vin: String(r.vin).toUpperCase(), annee: r.annee, marque: r.marque, modele: r.modele, version: r.version, km: r.km, client: su.client || '', valeur: nombre(su.valeurClient) || 0, marchand: nombre(r.prixAchat) || 0, le: r.dateMaj || '', etat: nombre(su.valeurClient) ? 'faite' : 'sansvaleur' }; });
    /* 29 déc. : de la plus vieille à la plus récente, pour qu'une réévaluation remplace l'ancien montant. Une demande refusée ne cache jamais une évaluation faite. */
    var rang = function (x) { return x.etat === 'refusee' ? 0 : 1; };
    ((dem && dem.demandes) || []).slice().sort(function (x, y) { return (rang(x) - rang(y)) || String(x.creeLe).localeCompare(String(y.creeLe)); }).forEach(function (x) {
      if (!x.vin || x.etat === 'annulee') return; var k = String(x.vin).toUpperCase(), a = out[k] || { vin: k }, m = /^(\d{4})\s+(\S+)\s+(.*)$/.exec(String(x.vehicule || '')) || [];
      a.annee = a.annee || x.annee || m[1] || ''; a.marque = a.marque || x.marque || m[2] || ''; a.modele = a.modele || x.modele || m[3] || ''; a.km = a.km || x.km || ''; a.client = a.client || x.client || ''; a.demande = x.id; a.valideJusqu = x.valideJusqu || ''; a.expiree = !!x.expiree; a.etat = x.etat; a.le = a.le || x.creeLe || x.le || '';
      if (x.etat === 'faite' && Number(x.valeur)) a.valeur = Number(x.valeur); if (!portail && Number(x.valeurEvaluateur)) a.marchand = Number(x.valeurEvaluateur); out[k] = a;
    });
    return out;
  }
  function chargerEvaluations(force) { var l = []; if (A.evalDemandes) l.push(A.evalDemandes.charger(!!force)); if (!(A.representantEval && A.representantEval()) && A.voitEvaluations && A.voitEvaluations() && A.evaluations) { if (force) A.evaluations.vider(); l.push(A.evaluations.charger()); } return Promise.all(l.map(function (p) { return Promise.resolve(p).catch(function () {}); })); }
  var ETAT_EVAL = { approbation: 'En attente de la direction', afaire: 'Chez l\'évaluateur', encours: 'En évaluation', aconfirmer: 'Montant à confirmer par la direction', refusee: 'Évaluation refusée', sansvaleur: 'Évalué, valeur client pas encore inscrite' };

  var PROGS = {};
  function Vue(c, ctx) {
    css(); A.vider(c); var self = this, p = (ctx && ctx.params) || {}, choisie = A.compagnieChoisie ? A.compagnieChoisie('inventaire') : '';
    this.cie = CIES[choisie] ? choisie : cies()[0]; this.v = null; this.P = null; this.neufs = null; this.banques = null; this.progs = {}; this.detruit = false; this.onglet = dirige() ? 'transaction' : 'suivi'; this.recherche = ''; this.triStock = 'jours'; this.portail = !!(A.representantEval && A.representantEval());
    this.remiseAZero();
    this.el = h('div.page.dk-page'); c.appendChild(this.el);
    this.elTete = this.entete(); this.el.appendChild(this.elTete);
    this.elEtapes = h('div'); this.el.appendChild(this.elEtapes);
    this.elForm = h('div.dk-form'); this.elRes = h('div.dk-res'); this.elOnglets = h('div.dk-onglets', { role: 'tablist' }); this.elCorps = h('div.dk-res'); this.elRes.appendChild(this.elOnglets); this.elRes.appendChild(this.elCorps);
    this.elCols = h('div.dk-cols', [this.elForm, this.elRes]); this.el.appendChild(this.elCols); this.tout();
    charger().then(function (P) { self.P = P; if (self.v) { self.lireSite(); if (!self.o.cout && self.coutListe()) self.o.cout = String(self.coutListe()); } self.tauxAuto(); self.tout(); }, function (e) { self.erreur = A.erreurTexte ? A.erreurTexte(e) : e.message; self.calculer(); });
    A.neufs.charger().then(function (d) { self.neufs = d; if (p.echange && self.arriveeEchange) self.arriveeEchange(p, BROUILLON); else if (p.vin) self.prendre(p.vin); else if (BROUILLON) { self.onglet = 'transaction'; self.reprendre(BROUILLON); } else if (self.onglet !== 'suivi') self.calculer(); if (p.transaction) self.ouvrirSauvee(p.transaction); }, function () {});
    A.get({ tauxBanques: 1 }, { discret: true, secours: false, delai: 60000 }).then(function (d) { self.banques = d && d.programmes || null; self.tauxAuto(); self.calculer(); }, function () {});
    if (A.rabaisD2c) A.rabaisD2c.charger().then(function () { self.lireSite(); self.calculer(); }, function () {});
    this.chargerProgs(); chargerEvaluations().then(function () { self.evalsN = 1; self.majEchanges(); if (!self.detruit && self.v) self.calculer(); });
    /* Une valeur vient d'être donnée ou confirmée : l'échange se met à jour tout seul. */
    this.surEval = function () { self.majEchanges(); }; document.addEventListener('amx:evalDemandes', this.surEval);
    this.surCredit = function () { if (self.onglet === 'fi') self.calculer(); else if (self.redessinerSuivi) self.redessinerSuivi(); }; document.addEventListener('amx:creditDt', this.surCredit); if (A.creditDt) A.creditDt.charger();
    /* Tant qu'un échange attend sa valeur, on relit les évaluations chaque minute : elle paraît sans recharger la page. */
    this.minuterieEval = setInterval(function () { if (self.detruit || document.hidden || !self.o.echanges.some(function (x) { return x.vin && !(x.etat === 'faite' && x.evalue && !x.expiree); })) return; chargerEvaluations(true).then(function () { self.majEchanges(); }); }, 60000);
    this.surRetour = function () { if (!self.detruit && self.o.echanges.length) chargerEvaluations(true).then(function () { self.majEchanges(); }); }; window.addEventListener('focus', this.surRetour);
  }
  Vue.prototype.demonter = function () { this.detruit = true; clearInterval(this.minuterieEval); document.removeEventListener('amx:evalDemandes', this.surEval); document.removeEventListener('amx:creditDt', this.surCredit); window.removeEventListener('focus', this.surRetour); BROUILLON = this.v ? this.paquet() : null; };
  Vue.prototype.remiseAZero = function () { var c = CIES[this.cie] || CIES.STM; this.id = ''; this.statut = ''; this.versions = []; this.suivi = suiviNeuf(); this.gardee = ''; this.suiviLu = 0; this.o = { client: '', telephone: '', actuel: '', prix: '', augmentation: '', rabaisConcession: '', frais: '', accResid: '', comptant: '', prov: c.prov, terme: 72, termeLoc: 48, km: 20000, garde: 0, freq: 12, credit: 0, date: ajd(), tauxBanque: '', tauxMain: false, luxe: '', luxeMain: '', kmDemo: '', centsKm: 10, conds: {}, retires: {}, ligneId: '', resId: '', residuelMain: '', cout: '', echanges: [], accessoires: [], produits: [], modeNeg: '' }; };
  Vue.prototype.tout = function () { this.dessiner(); this.calculer(); };
  Vue.prototype.paquet = function () { return { id: this.id, cie: this.cie, vin: this.v ? this.v.vin : '', o: clone(this.o), versions: clone(this.versions), statut: this.statut, suivi: clone(this.suivi), gardee: this.gardee, fiche: this.ficheCourte() }; };
  /* Le véhicule vendu sort du stock : le dossier garde sa fiche, sans aucun coût. */
  Vue.prototype.ficheCourte = function () { var v = this.v, f = {}; if (!v) return null; ['vin', 'compagnie', 'annee', 'marque', 'modele', 'version', 'modelNum', 'couleur', 'stock', 'moteur', 'prix', 'prixAffiche', 'jours', 'statut', 'km'].concat(v.bati ? ['bati', 'gm', 'base', 'options', 'extra', 'pdsfTotal', 'prixDu'] : []).forEach(function (k) { if (v[k] !== undefined && v[k] !== null) f[k] = v[k]; }); f.pdsfF = this.pdsf; f.transportF = this.transport; f.pdsfBaseF = this.pdsfBase; f.approxF = this.pdsfApprox; return f; };
  Vue.prototype.reprendre = function (b) { var o = b.o; this.prendre(b.vin, true, b.fiche); this.remiseAZero(); this.fiche = b.fiche || null; Object.assign(this.o, clone(o)); this.id = b.id || ''; this.versions = clone(b.versions || []); this.statut = b.statut || ''; this.suivi = Object.assign(suiviNeuf(), b.suivi ? clone(b.suivi) : {}); this.gardee = b.gardee || JSON.stringify(this.o); if (!this.v) A.toast('Ce véhicule n\'est plus dans le stock.', 'erreur'); this.choisirResiduel(); this.tauxAuto(); this.tout(); };
  /* Locations du mois : lentes à venir (10 à 15 s). Gardées pour la page ; l'écran dit « en chargement » au lieu de « inconnu ». */
  Vue.prototype.chargerProgs = function () {
    var self = this, c = this.cie; this.progsBase = this.progsBase || {}; this.progsEtat = this.progsEtat || {}; if (this.progsEtat[c]) return;
    var recu = function (d) { self.progs[c] = d.programmes; self.progsBase[c] = d.pdsf || {}; self.progsEtat[c] = 'pret'; };
    if (PROGS[c]) { recu(PROGS[c]); return; }
    this.progs[c] = []; this.progsEtat[c] = 'attente'; var essai = 0;
    (function lire() { A.get({ programmesMois: 1, compagnie: c }, { discret: true, secours: false, delai: 60000 }).then(function (d) {
      if (!d || !d.programmes) throw new Error('vide'); if (d.programmes.length) PROGS[c] = { programmes: d.programmes, pdsf: d.pdsf }; recu(d);
      if (self.detruit) return; self.choisirResiduel(); self.dessinerVehicule(); self.calculer();
    }).catch(function () { if (self.detruit) return; if (++essai < 2) { lire(); return; } self.progsEtat[c] = ''; self.progsErreur = self.progsErreur || {}; self.progsErreur[c] = true; self.calculer(); }); })();
  };
  Vue.prototype.montants = function () { return !!(this.neufs && this.neufs.montants); };
  /* Un même NIV arrive de plusieurs sources (portail GM, système de la concession, site) : une seule fiche. Celle en stock d'abord,
     puis le portail GM ; la version et le coûtant total (options comprises) viennent du système de la concession, jamais du site (versions parfois fausses). */
  var GROUPES_GMC = { '5SA': 'Denali', '3SA': 'SLE' };
  function enVente(v) { return !!(v.enStock && v.indisponible !== 'vendu-constructeur' && !v.venduConstructeur); }
  function fusionner(l) {
    l = l.slice().sort(function (a, b) { return (enVente(b) - enVente(a)) || ((b.source === 'portail-gm') - (a.source === 'portail-gm')); });
    var v = Object.assign({}, l[0]); v.coutTotal = 0; v.fraisAj = 0;
    /* Fiche du site en premier (démo, sorti chez GM) : son prix comprend le transport et les hausses. Le collant est celui de GM ; sinon le PDSF est approximatif. */
    if (/^d2c/.test(v.source || '')) { var gm = l.filter(function (x) { return x.source === 'portail-gm' && x.compagnie === v.compagnie && Number(x.prix) > 1000 && Number((x.extra || {}).pdsf) > 1000; })[0]; if (gm) { v.prix = gm.prix; v.extra = Object.assign({}, v.extra, { pdsf: gm.extra.pdsf, transport: gm.extra.transport, options: gm.extra.options }); if (!v.modelNum) v.modelNum = gm.modelNum; } else if (!Number((v.extra || {}).transport)) v.pdsfEnviron = true; }
    /* Démo chez GM ou à la concession : le document et les rabais doivent le savoir, peu importe la fiche retenue. */
    if (l.some(function (x) { return x.compagnie === v.compagnie && (/DEMO/i.test(x.statut || '') || x.indisponible === 'demo'); })) v.statut = 'DEMO';
    l.forEach(function (x) { if (x.compagnie === v.compagnie && (Number(x.km) || 0) > (Number(v.km) || 0)) v.km = x.km; });
    var vx = v.extra || {}, pt = Number(vx.prixTotal) || 0;
    /* Système de la concession : « prix » et « pdsf » sont ceux du modèle de base. Le prix total comprend les options et le transport. */
    if (/^drive/.test(v.source || '') && pt > (Number(v.prix) || 0)) { v.prix = pt; v.pdsfTotal = Math.max(Number(vx.pdsf) || 0, pt - (Number(vx.transport) || 0)); v.pdsfEnviron = true;
      l.forEach(function (x) { var q = Number((x.extra || {}).pdsf) || 0; if (x.source === 'portail-gm' && q > 0 && v.pdsfEnviron) { v.pdsfTotal = q; v.pdsfEnviron = false; if (Number(x.extra.transport)) v.extra = Object.assign({}, vx, { transport: x.extra.transport }); } }); }
    l.forEach(function (x) { if (/^d2c/.test(x.source || '') && x.compagnie === v.compagnie && Number((x.extra || {}).prixAffiche) > 1000) v.prixAffiche = Number(x.extra.prixAffiche); if (!v.recuLe && x.recuLe) v.recuLe = x.recuLe; });
    l.slice(1).forEach(function (x) {
      if (x.compagnie !== v.compagnie) return;  if (!v.stock && x.stock) v.stock = x.stock; if (!Number(v.prix) && Number(x.prix)) v.prix = x.prix;
      if (!v.version && x.version && /^drive/.test(x.source || '') && jetons([x.version].join(' ')).length) v.version = x.version;
    });
    /* D'abord la facture GM (rapport RBLD141A) : net avant taxes, options, transport et Programme d'excellence compris. */
    l.forEach(function (x) { if (!v.coutTotal && x.source === 'portail-gm' && x.compagnie === v.compagnie && Number(x.coutFacture) > (Number(v.prix) || 0) * 0.6) { v.coutTotal = Number(x.coutFacture); v.coutDe = 'facture'; } });
    l.forEach(function (x) {
      var e = x.extra || {}, ct = Number(e.coutTotal) || 0, base = Number(x.coutFacture) || 0, fj = Number(e.fraisAjoutes) || 0, fac = ct - (Number(e.transport) || 0) - fj, px = Number(v.prix) || 0; if (!ct || v.coutTotal || x.compagnie !== v.compagnie) return;
      /* Un total plus bas que le modèle de base, ou plus haut que le prix, est une saisie incomplète : on ne s'en sert pas. */
      if ((base && fac < base * 0.97) || (px && (fac > px * 1.02 || fac < px * 0.7))) { v.coutDouteux = ct; return; } v.coutTotal = ct; v.fraisAj = fj; v.coutDe = 'systeme';
    });
    /* Version absente, ou coupée par le système de la concession (« SILVERADO 1500 CREW CUSTO ») : celle du portail GM pour le même NIV. */
    if (!jetons([v.modele, v.version].join(' ')).length) l.forEach(function (x) { if (x.source === 'portail-gm' && x.version && jetons(x.version).length && !jetons([v.modele, v.version].join(' ')).length) v.version = x.version; });
    if (!v.version && /GMC/i.test(v.marque || '') && /SIERRA|YUKON/i.test(v.modele || '')) v.version = GROUPES_GMC[String((v.extra && v.extra.options) || '').split(' ')[0]] || '';
    return v;
  }
  Vue.prototype.fiches = function () {
    if (this.indexDe !== this.neufs) { var ix = {}; ((this.neufs && this.neufs.vehicules) || []).forEach(function (v) { var k = v.vin + '|' + v.compagnie; (ix[k] = ix[k] || []).push(v); }); Object.keys(ix).forEach(function (k) { ix[k] = fusionner(ix[k]); }); this.index = ix; this.indexDe = this.neufs; }
    return this.index || {};
  };
  Vue.prototype.stock = function (cie) {
    cie = cie || this.cie; var ix = this.fiches(); return Object.keys(ix).map(function (k) { return ix[k]; }).filter(function (v) { return enVente(v) && v.compagnie === cie && /CHEV|GMC|BUICK|CADILLAC/i.test(v.marque || ''); });
  };
  Vue.prototype.infoVehicule = function (v) {
    var x = v.extra || {}, tr = Number(x.transport) || 0, pd = Number(x.pdsf) || Math.max(0, (Number(v.prix) || 0) - tr); if (!tr && Number(v.prix) > pd) tr = Number(v.prix) - pd;
    var approx = !!v.pdsfEnviron; if (v.pdsfTotal) pd = v.pdsfTotal;
    var t = traits(v), res = residuels(this.progs[v.compagnie], v, t), base = 0, b = (this.progsBase || {})[v.compagnie]; if (res.choix && b) base = b[[res.choix.modele, res.choix.version, t.an].join('|').toLowerCase()] || 0;
    return { pdsf: pd, transport: tr, res: res, base: base || pd, approx: approx };
  };
  Vue.prototype.prendre = function (vin, silencieux, fiche) {
    var ix = this.fiches(), v = ix[vin + '|' + this.cie], autres = Object.keys(ix).filter(function (k) { return k.indexOf(vin + '|') === 0; }).map(function (k) { return ix[k]; }); if (!v || !enVente(v)) v = autres.filter(enVente)[0] || v || autres[0]; var sorti = !v && fiche && fiche.vin === vin ? fiche : null; if (sorti) v = clone(sorti); if (!v) { this.v = null; return; }
    if (CIES[v.compagnie] && v.compagnie !== this.cie) { this.cie = v.compagnie; this.chargerProgs(); }
    /* On change de véhicule en gardant le client, ses échanges et sa durée : c'est la même négociation. */
    var g = this.o, vers = this.versions, id = this.id, sv = this.suivi, stt = this.statut; this.remiseAZero(); ['client', 'telephone', 'actuel', 'frais', 'comptant', 'date', 'terme', 'termeLoc', 'km', 'garde', 'freq', 'credit', 'conds', 'echanges', 'accessoires', 'produits'].forEach(function (k) { this.o[k] = g[k]; }, this); if (!silencieux) { this.versions = vers; this.id = id; this.suivi = sv; this.statut = stt; }
    this.v = v; var i = this.infoVehicule(v); this.pdsf = i.pdsf; this.transport = i.transport; this.pdsfBase = i.base; this.pdsfApprox = i.approx; if (sorti) { this.pdsf = sorti.pdsfF || 0; this.transport = sorti.transportF || 0; this.pdsfBase = sorti.pdsfBaseF || 0; this.pdsfApprox = !!sorti.approxF; } this.o.prix = v.prix ? String(v.prix) : '';
    this.poserHausse();
    this.lireSite(); this.o.cout = v.coutTotal ? String(v.coutTotal) : (this.coutListe() ? String(this.coutListe()) : '');
    if (/DEMO/i.test(v.statut || '') && v.km) this.o.kmDemo = String(v.km); this.choisirResiduel(); this.tauxAuto(); if (!silencieux) { this.onglet = 'transaction'; this.tout(); window.scrollTo(0, 0); this.chercherFacture(); }
  };
  /** Les hausses de GM depuis le collant de ce véhicule, comparées au prix annoncé sur le site. */
  Vue.prototype.hausse = function () { var v = this.v; return v && (!v.bati || v.prixDu) ? Calcul.augmentationGm(this.P, v, traits(v), { prix: Number(v.prix) || 0, transport: this.transport || 0, affiche: v.prixAffiche || 0, recu: String(v.recuLe || '').slice(0, 10), facture: v.bati ? v.prixDu : FACTURES[v.vin] && FACTURES[v.vin].f ? String(FACTURES[v.vin].f.dateTr || '').slice(0, 10) : '' }) : { montant: 0, details: [], doute: [], ecart: 0 }; };
  /* Le prix annoncé sur le site la comprend déjà : elle se met seule. Sinon elle est seulement proposée. */
  Vue.prototype.poserHausse = function () { this.hausseAPoser = !this.P; if (!this.P) return; var x = this.hausse(); this.o.augmentation = x.source === 'site' && x.montant ? String(x.montant) : ''; };
  Vue.prototype.aideHausse = function () {
    var self = this, o = this.o, x = this.hausse(), z = h('div'), mis = nombre(o.augmentation), dire = function (l) { return l.map(function (a) { return dateAffiche(a.du) + ', ' + arg(a.total) + ' (lettre ' + a.lss + ')'; }).join(' ; '); }, mettre = function (n, t) { return h('button.btn.petit', { type: 'button', style: { marginTop: '6px' }, text: t, onclick: function () { o.augmentation = String(n); self.tout(); } }); };
    if (x.affiche) z.appendChild(h('p.dk-aide', { text: 'Prix annoncé sur votre site : ' + arg(x.affiche) + (x.ecart > 0 ? ', ' + arg(x.ecart) + ' de plus que le collant GM.' : (x.ecart < 0 ? ', ' + arg(-x.ecart) + ' de moins que le collant GM.' : ', le même que le collant GM.')) }));
    if (x.details.length) z.appendChild(h('p.dk-aide', { text: 'GM a augmenté ce modèle depuis : ' + dire(x.details) + '.' })); else if (x.doute.length) z.appendChild(h('p.dk-aide', { text: 'GM a augmenté ce modèle : ' + dire(x.doute) + '. Comparez avec le collant.' }));
    if (x.montant && mis !== x.montant) z.appendChild(mettre(x.montant, 'Ajouter ' + arg(x.montant))); if (x.ecart > 0 && x.ecart !== x.montant && mis !== x.ecart) z.appendChild(mettre(x.ecart, 'Ajouter ' + arg(x.ecart) + ', comme sur le site'));
    if (x.doute.length && !this.v.bati && !FACTURES[this.v.vin] && this.montants()) { var vin = this.v.vin; A.get({ factureManuf: vin }, { discret: true, secours: false, delai: 60000 }).then(function (d) { FACTURES[vin] = { f: d && d.factures && d.factures[0] || null, refuse: !!(d && d.refuse) }; if (!self.detruit && self.v && self.v.vin === vin && z.isConnected) z.parentNode.replaceChild(self.aideHausse(), z); }, function () {}); }
    return z;
  };
  /* La facture GM existe souvent sans être rattachée à la fiche du stock : on la lit à l'ouverture du véhicule. Le coûtant entré à la main reste. */
  Vue.prototype.chercherFacture = function () {
    var self = this, v = this.v, avant = this.o.cout; if (!v || v.bati || !this.montants() || v.coutDe === 'facture') return;
    var poser = function (f) {
      if (!f || self.detruit || !self.v || self.v.vin !== v.vin) return; var net = Number(f.net) || 0, px = Number(v.prix) || 0; if (!net || (px && (net < px * 0.6 || net > px * 1.1))) return;
      self.v = Object.assign({}, self.v, { coutTotal: Math.round(net * 100) / 100, coutDe: 'facture', fraisAj: 0 }); if (self.o.cout === avant) self.o.cout = String(self.v.coutTotal); self.calculer();
    };
    if (FACTURES[v.vin]) { poser(FACTURES[v.vin].f); return; }
    A.get({ factureManuf: v.vin }, { discret: true, secours: false, delai: 60000 }).then(function (d) { FACTURES[v.vin] = { f: d && d.factures && d.factures[0] || null, refuse: !!(d && d.refuse) }; poser(FACTURES[v.vin].f); }, function () {});
  };
  function texteHtml(t) { var d = document.createElement('textarea'); d.innerHTML = String(t || ''); return d.value; }   /* « Employ&eacute;s » */
  Vue.prototype.lireSite = function () {
    this.parNiv = {}; this.siteNsc = 0; var l = this.v && A.rabaisD2c ? A.rabaisD2c.de(this.v.vin) : null, self = this; if (!this.v) return;
    (l || []).forEach(function (x) { if (x.source !== 'GMIOM') return; var n = norm(texteHtml(x.nom)); if (/PRIX DES EMPLOYES/.test(n)) self.parNiv.employes = x.montant; if (/LIVRAISON NON CUMULATIVE/.test(n)) self.siteNsc = x.montant; if (/DURAMAX/.test(n) && !/DURAMAX/i.test(self.v.moteur || '')) self.v = Object.assign({}, self.v, { moteur: '6.6L Duramax' }); });
    var gm = ((this.P || {}).prixEmployes || {})[this.v.vin]; if (gm) this.parNiv.employes = gm;   /* la liste de NIV de GM fait foi */
  };
  /** VUS sur la liste de GM : facture = PDSF − rabais − 150 $. Sans les frais ajoutés par la concession. */
  Vue.prototype.coutListe = function () { var m = ((this.P || {}).prixEmployes || {})[this.v ? this.v.vin : '']; return m && this.pdsf && !this.pdsfApprox ? Math.round(this.pdsf - m - 150 + (this.transport || 0)) : 0; };
  Vue.prototype.choisirResiduel = function () { if (!this.v) return; var i = this.infoVehicule(this.v), r = i.res; this.res = r; this.pdsfBase = i.base; if (!this.o.resId && r.choix) this.o.resId = r.choix.id; };
  Vue.prototype.grille = function () { var id = this.o.resId, x = ((this.res && this.res.liste) || []).filter(function (y) { return y.id === id; })[0]; return x ? x.g : null; };
  Vue.prototype.tauxAuto = function () {
    var o = this.o, t = this.v ? traits(this.v) : null, b = t && this.banques ? tauxBanques(this.banques, { an: t.an, province: o.prov, compagnie: this.cie, electrique: estElectrique(t), montant: nombre(o.prix) + nombre(o.augmentation) }) : {};
    this.parBanque = b; this.banqueParTerme = {}; var self = this; TERMES.forEach(function (n) { self.banqueParTerme[n] = b[n] ? b[n].taux : (self.P ? self.P.banqueRepli[n] : 6.99); });
    if (!o.tauxMain) o.tauxBanque = String(this.banqueParTerme[o.terme]).replace('.', ',');
  };
  Vue.prototype.entrees = function () {
    var o = this.o, g = this.grille(), km = g && (g[o.km] || null), r = km && km[o.termeLoc] ? km[o.termeLoc][1] : 0, ec = echanges(o.echanges), prot = 0; o.produits.forEach(function (x) { prot += nombre(x.prix); });
    return { date: o.date, prix: nombre(o.prix) + nombre(o.augmentation), augmentation: nombre(o.augmentation), pdsf: this.pdsf || 0, pdsfBase: this.pdsfBase || 0, transport: this.transport || 0, pdsfTransport: (this.pdsf || 0) + (this.transport || 0), frais: nombre(o.frais) + totalDe(o.accessoires), protections: prot, echange: ec.valeur, solde: ec.solde, surevaluation: ec.surevaluation, comptant: nombre(o.comptant), rabaisConcession: nombre(o.rabaisConcession), taxePct: TAXES[o.prov], province: o.prov, luxe: o.luxe, luxeMain: String(o.luxeMain === undefined || o.luxeMain === null ? '' : o.luxeMain).trim() === '' ? '' : nombre(o.luxeMain), credit: o.credit, accResid: nombre(o.accResid), kmDemo: nombre(o.kmDemo), centsKm: o.centsKm, terme: o.terme, termeLoc: o.termeLoc, km: o.km, garde: o.garde,
      tauxBanque: nombre(o.tauxBanque), banqueParTerme: o.tauxMain ? null : this.banqueParTerme, residuelPct: o.residuelMain ? nombre(o.residuelMain) : r, residuels: o.residuelMain ? null : g, conds: Object.assign({}, ec.conds, o.conds), retires: o.retires, parNiv: this.parNiv, siteNsc: this.siteNsc, facture: nombre(o.cout) ? Math.max(0, nombre(o.cout) - (this.transport || 0) - (this.v && this.v.coutTotal && nombre(o.cout) === this.v.coutTotal ? this.v.fraisAj : 0)) : 0, ligneId: o.ligneId, residuelEtat: r || o.residuelMain || !this.v ? '' : ((this.progsEtat || {})[this.cie] === 'attente' ? 'attente' : ((this.progsErreur || {})[this.cie] ? 'erreur' : (((this.res && this.res.liste) || []).length ? '' : 'aucun'))) };
  };
  Vue.prototype.champ = function (cle, lib, aide, opts) {
    var self = this, i = h('input.saisie', Object.assign({ type: 'text', inputmode: 'decimal', value: this.o[cle], placeholder: '0', autocomplete: 'off', id: 'dk-' + cle }, opts || {}));
    i.addEventListener('input', function () { self.o[cle] = i.value; if (cle === 'tauxBanque') self.o.tauxMain = true; self.calculer(); });
    return h('div.champ', [h('label', { 'for': 'dk-' + cle, text: lib }), i, aide ? h('p.dk-aide', { id: 'dk-aide-' + cle, text: aide }) : null]);
  };
  Vue.prototype.puces = function (cle, valeurs, lib) { var self = this; return h('div.champ', [h('label', { text: lib }), h('div.dk-puces', { role: 'group', 'aria-label': lib }, valeurs.map(function (x) { return h('button', { type: 'button', 'aria-pressed': String(self.o[cle] === x[0]), text: x[1], onclick: function () { self.o[cle] = x[0]; if (cle === 'terme' || cle === 'prov') self.tauxAuto(); self.dessiner(); self.calculer(); } }); }))]); };
  Vue.prototype.bloc = function (titre, resume, corps, ouvert) { var d = h('details.dk-bloc', [h('summary', [titre, resume ? h('small', { text: resume }) : null])].concat(corps)), k = titre; this.ouverts = this.ouverts || {}; d.open = this.ouverts[k] !== undefined ? this.ouverts[k] : !!ouvert; var self = this; d.addEventListener('toggle', function () { self.ouverts[k] = d.open; }); return d; };
  function esp() { return h('div', { style: { height: '10px' } }); }
  /* 28 déc. (Maxime) : une transaction reste à sa concession. Dès qu'elle est gardée ou qu'elle a un échange, le choix disparaît. */
  Vue.prototype.cieVerrou = function () { return !!String(this.o.client || '').trim() && !!(this.id || this.o.echanges.length); };
  Vue.prototype.choixCie = function () { var self = this; if (cies().length > 1 && this.cieVerrou()) return h('p.dk-aide', { text: CIES[this.cie].nom + '. Pour l\'autre concession, commencez une nouvelle transaction.' }); return cies().length > 1 ? h('div.dk-puces', { style: { marginBottom: '10px' } }, cies().map(function (c) { return h('button', { type: 'button', 'aria-pressed': String(self.cie === c), text: c === 'STM' ? 'Ste-Marie' : 'Hawkesbury', onclick: function () { if (self.cie === c) return; self.cie = c; self.v = null; self.o.prov = CIES[c].prov; self.chargerProgs(); self.tout(); } }); })) : null; };
  Vue.prototype.choixProvince = function () {
    var self = this, s = h('select.saisie', { 'aria-label': 'Province du client', onchange: function () { self.o.prov = s.value; self.tauxAuto(); self.tout(); } }, PROVS.map(function (x) { return h('option', { value: x[0], text: x[1] + ', ' + (x[0] === 'BC' ? 'TPS 5 % et TVP 7 à 20 %' : nomTaxe(x[0])) }); })); s.value = this.o.prov;
    return h('div.champ', [h('label', { text: 'Province du client (taxes)' }), s, this.o.prov !== (CIES[this.cie] || {}).prov ? h('p.dk-aide', { text: 'Taxes de la province où le véhicule sera immatriculé. Livraison hors province : preuve au dossier.' }) : null]);
  };
  Vue.prototype.dessinerVehicule = function () { if (this.v) this.dessiner(); };
  /* Onglet Client : la colonne de travail disparaît au complet (coûtant, valeur réelle de l'échange, profit). */
  Vue.prototype.placer = function () { var f = !!this.v && (/^(negocier|programmes)$/.test(this.onglet) || (this.onglet === 'transaction' && (this.formOuvert || !nombre(this.o.prix)))); this.elCols.style.gridTemplateColumns = f ? '' : 'minmax(0, 1fr)'; this.elForm.hidden = !f; };
  Vue.prototype.dessiner = function () {
    var self = this, o = this.o, v = this.v; A.vider(this.elForm); this.placer(); if (!v) return;
    this.elForm.appendChild(h('section.dk-bloc', [h('h2', 'Véhicule'), h('div.dk-veh', [h('strong', { text: [v.annee, v.marque, v.modele].join(' ') }), h('p', { text: [v.version, v.moteur, v.couleur].filter(Boolean).join(' · ') }), h('p', { text: (this.pdsfApprox ? 'PDSF environ ' : 'PDSF ') + (this.pdsf ? arg(this.pdsf) : 'inconnu') + (this.transport ? ' + transport ' + arg(this.transport) : '') }), h('p', { text: [v.stock ? '# ' + v.stock : '', v.bati ? 'À commander' : 'NIV ' + v.vin, v.jours ? v.jours + ' jours en stock' : ''].filter(Boolean).join(' · ') }), this.calculLibre() ? null : h('button.btn.petit', { type: 'button', text: 'Changer de véhicule', onclick: function () { self.v = null; self.tout(); } })])]));
    this.elForm.appendChild(this.bloc('Client', o.client, [h('div.dk-g2', [this.champ('client', 'Nom', '', { inputmode: 'text', placeholder: '' }), this.champ('telephone', 'Téléphone', '', { inputmode: 'tel', placeholder: '' })]), esp(), this.champ('actuel', 'Son paiement actuel par mois')], !this.calculLibre()));
    this.elForm.appendChild(this.bloc('Prix', '', [h('div.dk-g2', [this.champ('prix', 'Prix du collant GM'), this.champ('augmentation', 'Augmentation de prix')]), h('p.dk-final', [h('span', { text: 'Prix final avant rabais' }), this.elFinal = h('b')]), h('p.dk-aide', 'L\'augmentation s\'ajoute au prix et au coûtant. Elle ne paraît ni au contrat ni devant le client.'), this.aideHausse(), esp(), h('div.dk-g2', [this.champ('comptant', 'Comptant du client'), this.champ('frais', 'Autres frais')]), esp(), this.choixProvince()], true));
    
    this.elForm.appendChild(this.bloc('Financement', o.terme + ' mois', [this.puces('terme', TERMES.map(function (n) { return [n, n + ' mois']; }), 'Durée du prêt'), esp(), this.puces('freq', [[12, 'Mois'], [26, '2 semaines'], [52, 'Semaine']], 'Fréquence'), esp(), this.puces('credit', [[0, 'Préférentiel'], [1, 'Niveau 1'], [2, 'Niveau 2'], [3, 'Niveau 3']], 'Crédit du client'), esp(),
      this.champ('tauxBanque', 'Taux ordinaire de la banque (%)', o.tauxMain ? 'Taux entré à la main.' : (this.parBanque && this.parBanque[o.terme] ? this.parBanque[o.terme].banque + ', ' + this.parBanque[o.terme].programme + '. Selon le crédit du client.' : 'Taux de repère : confirmez avec le F&I.')), esp(), this.puces('garde', [[0, 'Toute la durée'], [36, '36 mois'], [48, '48 mois'], [60, '60 mois']], 'Le client garde le véhicule')], true));
    var res = (this.res && this.res.liste) || [], sel = h('select.saisie', { 'aria-label': 'Version pour le résiduel', onchange: function () { o.resId = sel.value; self.calculer(); } }, [h('option', { value: '', text: 'Choisir la version…' })].concat(res.map(function (x) { return h('option', { value: x.id, text: x.nom }); }))); sel.value = o.resId;
    this.elForm.appendChild(this.bloc('Location', o.termeLoc + ' mois, ' + A.fmtNombre(o.km) + ' km', [this.puces('termeLoc', TERMES_LOC.map(function (n) { return [n, n + ' mois']; }), 'Durée'), esp(), this.puces('km', [[16000, '16 000'], [20000, '20 000'], [24000, '24 000']], 'Km par année'), esp(),
      res.length ? h('div.champ', [h('label', { text: 'Version (résiduel)' }), sel]) : this.champ('residuelMain', 'Résiduel (%)', 'Pas trouvé dans les programmes du mois : entrez-le.'), esp(), h('div.dk-g2', [this.champ('accResid', 'Accessoires GM ajoutés au PDSF'), this.champ('kmDemo', 'Km au compteur (démo)')]),
      this.P && this.P.accessoires ? h('p.dk-aide', { text: 'Maximum ajouté : ' + this.P.accessoires.map(function (x) { return x[0].toLowerCase() + ' ' + arg(x[1]); }).join(', ') + '.' }) : null, nombre(o.kmDemo) > 800 ? this.puces('centsKm', [[6, '6 ¢'], [8, '8 ¢'], [10, '10 ¢'], [12, '12 ¢']], 'Réduction du résiduel par km') : null]));
    this.elForm.appendChild(this.blocAccessoires());
    var d = h('input.saisie', { type: 'date', value: o.date, id: 'dk-date' }); d.addEventListener('change', function () { o.date = d.value || ajd(); self.calculer(); });
    this.elForm.appendChild(this.bloc('Livraison et taxe de luxe', dateAffiche(o.date), [h('div.champ', [h('label', { 'for': 'dk-date', text: 'Date de livraison prévue' }), d, h('p.dk-aide', { text: 'Elle décide des rabais GM et, au Québec, de Roulez vert (date d\'immatriculation).' })]), esp(), this.puces('luxe', [['', 'Automatique'], ['non', 'Ne s\'applique pas']], 'Taxe de luxe fédérale'), o.luxe !== 'non' ? this.champ('luxeMain', 'Montant de la taxe de luxe, si différent', '', { placeholder: 'Calculé' }) : null, h('p.dk-aide', { text: '« Ne s\'applique pas » : démo déjà immatriculé (taxe payée à ce moment-là) ou acheteur exempté.' })]));
  };

  /* ---------------- Échanges, branchés sur l'évaluation ---------------- */
  /* 28 déc. (Maxime) : le représentant n'inscrit jamais la valeur de l'échange. Elle vient de l'évaluation, une fois confirmée par la direction. */
  Vue.prototype.valeurVerrou = function () { return !!this.portail || /^(vendeur|bdc|evaluateur)$/.test(role()); };
  Vue.prototype.majEchanges = function () {
    if (this.detruit) return; var c = evaluationsConnues(), chg = false, recues = []; this.o.echanges.forEach(function (x) { var e = x.vin && c[x.vin]; if (!e) return; var avant = JSON.stringify([x.etat, x.evalue, x.marchand]); x.etat = e.etat; x.expiree = e.expiree; x.valideJusqu = e.valideJusqu; x.demande = e.demande; if (e.client) x.client = e.client; x.annee = x.annee || e.annee; x.marque = x.marque || e.marque; x.modele = x.modele || e.modele; if (e.marchand && !x.marchandMain) x.marchand = e.marchand;
      if (e.valeur && e.valeur !== x.evalue) { if (!nombre(x.valeur) || nombre(x.valeur) === x.evalue) { x.valeur = String(e.valeur); recues.push([x.annee, x.modele].filter(Boolean).join(' ') + ' : ' + arg(e.valeur)); } x.evalue = e.valeur; } if (avant !== JSON.stringify([x.etat, x.evalue, x.marchand])) chg = true; });
    if (chg) this.tout(); if (recues.length) A.toast('Valeur de l\'échange reçue. ' + recues.join(' ; '), 'ok');
  };
  /* 25 déc. (Maxime : « lier l'évaluation du système directement dans cette page ») : l'évaluation s'ouvre dans une fenêtre par-dessus
     la transaction ; en la fermant, ses montants reviennent dans l'échange. */
  Vue.prototype.evaluerIci = function (x) {
    var self = this, u = location.pathname + '?dans=desking' + A.lien('outils', 'evaluation', Object.assign({ vin: x.vin, cie: this.cie }, x.km ? { km: String(nombre(x.km)) } : {}, this.o.client ? { client: this.o.client } : {}, this.o.telephone ? { telephone: this.o.telephone } : {}));
    var f = h('iframe.dk-eval-cadre', { src: u, title: 'Évaluation de l\'échange' });
    f.addEventListener('load', function () { try { var d = f.contentDocument, st = d.createElement('style'); st.textContent = '#cote, #cote-bord, .barre, #sous-barre, .page-nav, #maxai-bulle, .pwa-bandeau { display: none !important; } #appli { display: block !important; }'; d.head.appendChild(st); } catch (e) {} });
    A.modale({ titre: 'Évaluation de l\'échange', large: true, classe: 'dk-eval-voile', sansFocus: true, proteger: false, corps: f, boutons: [{ texte: 'Revenir à la transaction', classe: 'primaire' }],
      onFermer: function () { chargerEvaluations(true).then(function () { if (!self.detruit) self.majEchanges(); }); } });
  };
  Vue.prototype.evalsConnues = evaluationsConnues; Vue.prototype.chargerEvals = chargerEvaluations;
  /* Un échange évalué pour un autre client n'entre pas sans confirmation ; le nom de la transaction n'est jamais remplacé. */
  Vue.prototype.poserEchange = function (e) {
    var self = this, o = this.o; if (e.vin && o.echanges.some(function (x) { return x.vin === e.vin; })) return; if (o.echanges.length > 2) { A.toast('Trois échanges au plus par transaction.', 'erreur'); return; }
    A.desking.interne.verifierClient(o, e.client, function (ok) {
      o.echanges.push({ vin: e.vin || '', annee: e.annee || '', marque: e.marque || '', modele: e.modele || '', km: e.km || '', valeur: e.valeur ? String(e.valeur) : '', evalue: e.valeur || 0, marchand: e.marchand || 0, solde: '', etat: e.etat || '', expiree: !!e.expiree, valideJusqu: e.valideJusqu || '', demande: e.demande || '', client: e.client || '', confirme: ok ? o.client : '' });
      if (!o.client && e.client) { o.client = e.client; A.toast('Client de la transaction : ' + e.client, 'info'); } self.tout();
    });
  };
  Vue.prototype.corpsEchanges = function () {
    var self = this, o = this.o, verrou = this.valeurVerrou(), corps = [], textes = [], majTextes = function () { textes.forEach(function (f) { f(); }); };
    o.echanges.forEach(function (x, i) {
      var ch = function (k, lib) { var n = h('input.saisie', { type: 'text', inputmode: 'decimal', value: x[k] || '', placeholder: '0', 'aria-label': lib }); n.addEventListener('input', function () { x[k] = n.value; if (k === 'marchand') x.marchandMain = true; majTextes(); self.calculer(); }); return h('div.champ', [h('label', { text: lib }), n]); };
      var etat = x.etat === 'faite' && x.evalue ? h('span.dk-etat' + (x.expiree ? '.non' : '.ok'), { text: x.expiree ? 'Valeur échue : faites-la confirmer' : 'Évalué à ' + arg(x.evalue) + (x.valideJusqu ? ', valide jusqu\'au ' + dateAffiche(String(x.valideJusqu).slice(0, 10)) : '') }) : h('span.dk-etat', { text: ETAT_EVAL[x.etat] || 'Pas encore évalué' });
      var gestes = [], pEcart = h('p.dk-aide');
      textes.push(function () { var vm = nombre(x.marchand), dif = vm ? nombre(x.valeur) - vm : 0; pEcart.hidden = verrou || !dif; pEcart.textContent = dif > 0 ? 'On donne ' + arg(dif) + ' de plus que le montant au livre : enlevé du profit.' : 'On donne ' + arg(-dif) + ' de moins que le montant au livre : ajouté au profit.'; });
      var idn = null;
      if (!x.vin) {
        var nv = h('input.saisie', { type: 'text', maxlength: 17, autocomplete: 'off', placeholder: '17 caractères', 'aria-label': 'NIV de l\'échange' });
        nv.addEventListener('input', function () {
          var v = nv.value.trim().toUpperCase(); if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) return; var e = evaluationsConnues()[v];
          if (e && !x.confirme && A.desking.interne.autreClient(o, e.client)) { nv.value = ''; A.desking.interne.verifierClient(o, e.client, function () { x.confirme = o.client; nv.value = v; nv.dispatchEvent(new Event('input')); }); return; }
          x.vin = v; if (e) { x.client = e.client || ''; ['annee', 'marque', 'modele'].forEach(function (c) { if (e[c]) x[c] = e[c]; }); if (!x.km) x.km = e.km || ''; self.majEchanges(); self.tout(); return; }
          A.get({ decoder: v }, { secours: false, delai: 30000 }).then(function (d) { ['annee', 'marque', 'modele'].forEach(function (c) { if (d && d[c]) x[c] = d[c]; }); }, function () {}).then(function () { self.tout(); });
        });
        idn = h('div.champ', [h('label', 'NIV (pour l\'évaluer)'), nv]);
      }
      if (!(x.etat === 'faite' && x.evalue && !x.expiree)) {
        if (!self.portail && A.voitEvaluations && A.voitEvaluations()) gestes.push(h('button.btn.petit.primaire', { type: 'button', text: 'Évaluer ici', onclick: function () { if (x.vin) self.evaluerIci(x); else self.nouvelEchange(x); } }));
        if (A.evalDemandes && !(x.demande && !x.expiree)) gestes.push(h('button.btn.petit', { type: 'button', text: 'Demander l\'évaluation', onclick: function () { A.evalDemandes.demander({ compagnie: self.cie, verrouCie: true, vin: x.vin, km: String(x.km || ''), client: o.client, telephone: o.telephone, vehicule: [x.annee, x.marque, x.modele].filter(Boolean).join(' ') }); } }));
      } else if (!self.portail && x.vin && A.voitEvaluations && A.voitEvaluations()) gestes.push(h('button.btn.petit', { type: 'button', text: 'Voir l\'évaluation', onclick: function () { self.evaluerIci(x); } }));
      var autre = x.client && A.desking.interne.autreClient(o, x.client) && !(x.confirme && A.desking.interne.memeClient(x.confirme, o.client)) ? h('div.dk-avis', [h('span', { text: 'Cet échange est au nom de ' + x.client + ', pas de ' + o.client + '. ' }), h('button.btn.petit', { type: 'button', text: 'Confirmer l\'échange', onclick: function () { A.desking.interne.verifierClient(o, x.client, function () { x.confirme = o.client; self.tout(); }); } })]) : null;
      corps.push(h('div.dk-ech', [h('div.dk-ech-tete', [h('div', [h('b', { text: [x.annee, x.marque, x.modele].filter(Boolean).join(' ') || 'Véhicule à identifier' }), h('small', { text: [x.vin ? 'NIV ' + x.vin.slice(-8) : '', x.km ? A.fmtNombre(nombre(x.km)) + ' km' : ''].filter(Boolean).join(' · ') }), etat]), h('button.btn.petit', { type: 'button', text: 'Enlever', 'aria-label': 'Enlever cet échange', onclick: function () { o.echanges.splice(i, 1); self.tout(); } })]),
        autre, idn, h('div.dk-g3', [verrou ? h('div.champ', [h('label', { text: 'Montant donné au client' }), h('b.dk-lu', { text: nombre(x.valeur) ? arg(nombre(x.valeur)) : 'En attente de la direction' })]) : ch('valeur', 'Montant donné au client'), verrou ? null : ch('marchand', 'Montant au livre (caché au client)'), ch('solde', 'Dette')]), pEcart, gestes.length ? h('div.dk-puces', { style: { marginTop: '8px' } }, gestes) : null]));
    });
    var pEq = h('p.dk-aide', { style: { marginBottom: '8px' } }); corps.push(pEq);
    textes.push(function () { var t = echanges(o.echanges), eq = t.valeur - t.solde; pEq.hidden = !(t.valeur || t.solde); pEq.textContent = eq >= 0 ? 'Équité du client : ' + arg(eq) + '.' : 'Équité négative : ' + arg(-eq) + ' ajoutés au prêt.'; });
    majTextes();
    if (o.echanges.length < 3) {
      var i = h('input.saisie', { type: 'text', placeholder: 'NIV, client ou modèle déjà évalué', 'aria-label': 'Ajouter un échange', autocomplete: 'off' }), l = h('div.dk-sugg', { hidden: true });
      var poser = function (e) { self.poserEchange(e); };
      /* 28 déc. : les évaluations de ce client se proposent toutes seules ; celles d'un autre client sont marquées et demandent une confirmation. */
      var lui = function (e) { return !!(o.client && e.client && A.desking.interne.memeClient(o.client, e.client)); }, pris = function (e) { return o.echanges.some(function (x) { return x.vin === e.vin; }); };
      var bouton = function (e) { var au = A.desking.interne.autreClient(o, e.client); l.appendChild(h('button', { type: 'button', onclick: function () { poser(e); } }, [h('b', { text: [e.annee, e.marque, e.modele].filter(Boolean).join(' ') || e.vin }), h('small', { text: [au ? 'Autre client : ' + e.client : e.client, e.vin.slice(-8), e.valeur ? arg(e.valeur) : (ETAT_EVAL[e.etat] || 'sans valeur')].filter(Boolean).join(' · ') })])); };
      var siennes = function () { var c = evaluationsConnues(), n = Object.keys(c).map(function (k) { return c[k]; }).filter(function (e) { return lui(e) && !pris(e); }).slice(0, 4); A.vider(l); n.forEach(bouton); l.hidden = !n.length; };
      siennes();
      i.addEventListener('input', function () {
        var q = norm(i.value); if (q.length < 2) { siennes(); return; } A.vider(l); l.hidden = false; var c = evaluationsConnues();
        Object.keys(c).map(function (k) { return c[k]; }).filter(function (e) { var s = norm([e.vin, e.annee, e.marque, e.modele, e.client].join(' ')); return !pris(e) && q.split(' ').every(function (m) { return s.indexOf(m) >= 0; }); }).sort(function (a, b) { return (lui(b) - lui(a)) || String(b.le).localeCompare(String(a.le)); }).slice(0, 12).forEach(bouton);
        var vin = i.value.trim().toUpperCase(); if (/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) && !c[vin]) l.appendChild(h('button', { type: 'button', onclick: function () { l.hidden = true; A.get({ decoder: vin }, { secours: false, delai: 30000 }).then(function (d) { poser({ vin: vin, annee: d && d.annee, marque: d && d.marque, modele: d && d.modele }); }, function () { poser({ vin: vin }); }); } }, [h('b', { text: 'Ajouter ce NIV' }), h('small', { text: 'Pas encore évalué' })]));
        l.appendChild(h('button', { type: 'button', onclick: function () { var m = /\b(20\d\d|19\d\d)\b/.exec(i.value) || [], w = i.value.replace(/\b(20\d\d|19\d\d)\b/, '').trim().split(/\s+/); poser({ annee: m[1], marque: w[0], modele: w.slice(1).join(' ') }); } }, [h('b', { text: 'Ajouter « ' + i.value.trim() + ' » sans NIV' }), h('small', { text: 'Écrivez année, marque, modèle' })]));
      });
      corps.push(h('div.champ', [h('label', { text: o.echanges.length ? 'Ajouter un autre échange' : 'Ajouter l\'échange du client' }), i, l]));
      if (A.evalDemandes || (A.voitEvaluations && A.voitEvaluations())) corps.push(h('button.btn', { type: 'button', style: { marginTop: '10px' }, text: 'Évaluer un nouvel échange', onclick: function () { self.nouvelEchange(); } }));
    }
    return corps;
  };
  /* Accessoires : la liste vient des descriptions des factures GM déjà dans ScanAutomax ; le prix s'entre à la main (demande de Maxime). */
  Vue.prototype.blocAccessoires = function () {
    var self = this, o = this.o, voit = this.montants(), tot = totalDe(o.accessoires), titre = null;
    var ch = function (x, k, lib, opt) { var n = h('input.saisie', Object.assign({ type: 'text', value: x[k] || '', placeholder: lib, 'aria-label': lib + (k === 'nom' ? '' : ', ' + (x.nom || 'accessoire')) }, opt || { inputmode: 'decimal' })); n.addEventListener('input', function () { x[k] = n.value; var t = totalDe(o.accessoires); if (titre) titre.textContent = t ? 'Total des accessoires : ' + arg(t, 2) : 'Entrez le prix de vente de chaque accessoire.'; self.calculer(); });
      /* Véhicule en stock : déjà produit, aucune option du manufacturier ne s'ajoute (28 déc. 2026). */
      if (k === 'nom' && self.v && !self.v.bati) n.addEventListener('change', function () { var usine = A.desking.interne.optionUsine; if (!usine || !usine(n.value)) return; x.nom = ''; x.prix = ''; x.cout = ''; self.tout(); A.toast('Ce véhicule est déjà produit : une option du manufacturier ne s\'ajoute pas. Bâtissez une unité neuve pour l\'avoir.', 'erreur', 8000); });
      return n; };
    var sel = h('select.saisie', { 'aria-label': 'Ajouter un accessoire' }, [h('option', { value: '', text: 'Ajouter un accessoire…' })].concat(ACCESSOIRES.map(function (g) { return h('optgroup', { label: g[0] }, g[1].map(function (n) { return h('option', { value: n.split('|')[0], text: n.split('|')[0] }); })); })).concat([h('option', { value: '*', text: 'Autre accessoire, à écrire' })]));
    sel.addEventListener('change', function () { if (!sel.value) return; o.accessoires.push({ nom: sel.value === '*' ? '' : sel.value, prix: '', cout: '' }); self.tout(); var l = self.elForm.querySelectorAll('.dk-acc .dk-prod'), d = l[l.length - 1], i = d && d.querySelectorAll('input'); if (i && i.length) i[o.accessoires[o.accessoires.length - 1].nom ? 1 : 0].focus(); });
    var b = this.bloc('Accessoires posés par la concession', tot ? arg(tot) : '', o.accessoires.map(function (x, i) { return h('div.dk-prod' + (voit ? '' : '.sans-cout'), [ch(x, 'nom', 'Accessoire', { maxlength: 80 }), ch(x, 'prix', 'Prix'), voit ? ch(x, 'cout', 'Coût') : null, h('button.btn.petit', { type: 'button', text: '×', 'aria-label': 'Enlever ' + (x.nom || 'cet accessoire'), onclick: function () { o.accessoires.splice(i, 1); self.tout(); } })]); }).concat([sel, titre = h('p.dk-aide', { text: tot ? 'Total des accessoires : ' + arg(tot, 2) : (o.accessoires.length ? 'Entrez le prix de vente de chaque accessoire.' : 'Choisissez dans la liste, puis entrez le prix.') })]), !!o.accessoires.length);
    b.classList.add('dk-acc'); return b;
  };
  Vue.prototype.gainTexte = function (g, montant) {
    var t = []; if (g.mois > 0.5) t.push(arg(g.mois, 2) + ' de moins par mois'); else if (g.total > 1) t.push(arg(g.total) + ' de moins au total'); if (g.loc > 0.5) t.push('location : ' + arg(g.loc, 2) + ' de moins par mois'); if ((!t.length || montant) && g.comptant > 1) t.push('comptant : ' + arg(g.comptant) + ' de moins'); return t.join(' · ');
  };
  Vue.prototype.calculer = function () {
    if (this.detruit) return; var self = this, o = this.o, el = this.elCorps; A.vider(this.elOnglets);
    var on = this.onglet; if (this.v ? /^(suivi|paiement|contrats)$/.test(on) : /^(negocier|programmes|client|offre|etat|fi|prepa|gm|reclam)$/.test(on)) this.onglet = on = this.v ? 'transaction' : 'suivi'; if (on === 'offre' && !this.finie()) this.onglet = on = 'transaction';
    if (/^(etat|fi|prepa|gm|reclam)$/.test(on) && !this.id) this.onglet = on = 'transaction'; this.placer(); this.elForm.inert = false; var cli = on === 'client' || on === 'offre', libre0 = !!this.v && this.calculLibre(), sous = libre0 ? [['transaction', nomCalcul()], ['negocier', 'Négocier le prix'], ['suivi', 'Suivi des clients'], ['paiement', 'Trouver par paiement'], ['contrats', 'Contrats signés']] : this.v ? (cli || /^(etat|fi|prepa|gm|reclam)$/.test(on) ? [] : [['transaction', 'Résumé'], ['negocier', 'Négocier le prix']]) : [['transaction', nomCalcul()], ['suivi', 'Suivi des clients'], ['paiement', 'Trouver par paiement'], ['contrats', 'Contrats signés']];
    this.elOnglets.hidden = !sous.length; this.dessinerEtapes(null);
    sous.forEach(function (x) { self.elOnglets.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': String(on === x[0]), text: x[1], onclick: function () { if (libre0 && !/^(transaction|negocier)$/.test(x[0])) { self.quitter(x[0]); return; } if (!self.v && (x[0] === 'suivi' || on === 'suivi')) self.remiseAZero(); self.onglet = x[0]; self.calculer(); } })); });
    if (on === 'contrats' || on === 'suivi') { if (this.pageMontee === on && el.firstChild && !this.refaire) return; this.refaire = false; this.pageMontee = on; A.vider(el); if (on === 'contrats') this.pageContrats(el); else this.pageSuivi(el); return; } this.pageMontee = '';
    A.vider(el); if (this.erreur) { el.appendChild(h('div.dk-avis', { text: this.erreur })); return; }
    if (this.onglet === 'paiement') { this.pagePaiement(el); return; }
    if (!this.v) { this.onglet = 'transaction'; this.pageStock(el); return; }
    if (!this.P) { el.appendChild(A.chargeur ? A.chargeur('Programmes GM') : h('p.dk-vide', 'Chargement…')); return; }
    if (this.hausseAPoser) { var vide = o.augmentation === ''; this.hausseAPoser = false; if (vide) { this.poserHausse(); this.dessiner(); } }
    var e = this.entrees(), r = this.r = analyser(this.P, this.v, e); if (this.elFinal) this.elFinal.textContent = arg(e.prix);
    this.dessinerEtapes(r); if (on === 'offre') { this.pageOffre(el, r); return; } if (on === 'fi') { this.pageFi(el, r); return; } if (on === 'prepa') { this.pagePrepa(el); return; } if (on === 'gm') { this.pageGm(el, r); return; } if (on === 'reclam') { this.pageReclam(el, r); return; }
    if (on === 'etat') { this.pageEtat(el); return; }
    if (cli) { if (e.prix) this.ecran(el, r); else this.pageClient(el, r); return; }
    if (this.change()) { var vieille = this.suivi.offre && /^(creee|envoyee|vue)$/.test(this.suivi.offre.statut); el.appendChild(h('div.dk-avis', [h('span', { text: 'Les chiffres ont changé depuis la présentation au client. ' + (vieille ? 'L\'offre envoyée montre encore les anciens : présentez de nouveau, puis refaites l\'offre (elle remplacera l\'ancienne).' : 'Présentez de nouveau pour mettre à jour sa fenêtre.') + ' ' }), h('button.btn.petit.primaire', { type: 'button', text: 'Présenter au client', onclick: function () { self.presenter('client'); } })])); }
    if (r.raison) { var s = h('select.saisie', { 'aria-label': 'Ligne du programme GM', style: { marginTop: '8px' }, onchange: function () { o.ligneId = s.value; self.calculer(); } }, [h('option', { value: '', text: 'Choisir…' })].concat(r.lignes.map(function (l) { return h('option', { value: l.id, text: l.an + ' ' + l.nom }); }))); s.value = o.ligneId; el.appendChild(h('div.dk-avis', [h('div', { text: r.raison }), r.lignes.length && !r.echu ? s : null])); }
    r.avis.forEach(function (x) { el.appendChild(h('div.dk-avis', { text: x })); });
    if (this.v.prixAffiche && e.prix - e.rabaisConcession > this.v.prixAffiche + 0.5) el.appendChild(h('div.dk-avis', { text: 'Ce prix dépasse de ' + arg(e.prix - e.rabaisConcession - this.v.prixAffiche) + ' celui annoncé sur votre site (' + arg(this.v.prixAffiche) + '). La loi interdit de demander plus que le prix annoncé : corrigez le site ou le prix.' }));
    if (!e.prix) { el.appendChild(h('div.dk-avis', { text: 'Entrez le prix du véhicule.' })); return; }
    if (this.onglet === 'negocier') { this.pageNegocier(el, r); return; }
    if (this.onglet === 'programmes') { this.pageProgrammes(el, r); return; }
    this.ecran(el, r);
  };

  /* ---------------- Le stock à travailler ---------------- */
  Vue.prototype.pageStock = function (el) {
    var self = this, voit = this.montants(), b = h('section.dk-bloc'); el.appendChild(b); b.appendChild(h('h2', { text: nomCalcul() })); b.appendChild(h('p.dk-aide', 'Choisissez un véhicule. Le calcul se fait sans client, rien n\'est sauvegardé.')); b.appendChild(esp()); b.appendChild(this.choixCie() || h('span'));
    if (!this.neufs) { b.appendChild(A.chargeur ? A.chargeur('Stock neuf') : h('p.dk-vide', 'Chargement du stock…')); return; }
    var i = h('input.saisie', { type: 'text', value: this.recherche, placeholder: '# stock, NIV, modèle, version, couleur', 'aria-label': 'Chercher dans le stock', autocomplete: 'off' }), z = h('div.dk-defil');
    var tri = h('select.saisie', { 'aria-label': 'Trier', style: { width: 'auto' }, onchange: function () { self.triStock = tri.value; liste(); } }, [['jours', 'Plus vieux en stock'], ['prix', 'Prix, du plus bas'], ['modele', 'Modèle']].map(function (x) { return h('option', { value: x[0], text: x[1] }); })); tri.value = this.triStock;
    b.appendChild(h('div.dk-ligne', { style: { marginBottom: '10px' } }, [h('div', { style: { flex: '1 1 260px' } }, [i]), tri, h('button.btn', { type: 'button', text: 'Bâtir une unité neuve', onclick: function () { self.batir(); } })])); b.appendChild(z);
    var liste = function () {
      A.vider(z); var q = norm(i.value).split(' ').filter(Boolean), l = self.stock().filter(function (v) { var t = norm([v.annee, v.marque, v.modele, v.version, v.vin, v.stock, v.couleur].join(' ')); return q.every(function (m) { return t.indexOf(m) >= 0; }); });
      l.sort(self.triStock === 'prix' ? function (a, c) { return (a.prix || 1e9) - (c.prix || 1e9); } : (self.triStock === 'modele' ? function (a, c) { return [a.modele, a.version].join(' ').localeCompare([c.modele, c.version].join(' ')); } : function (a, c) { return (c.jours || 0) - (a.jours || 0); }));
      if (!l.length) { z.appendChild(h('p.dk-vide', 'Aucun neuf en stock ne correspond.')); return; }
      z.appendChild(h('table.dk-stock', [h('thead', [h('tr', [h('th', 'Véhicule'), h('th', 'Jours'), h('th', 'Prix'), voit ? h('th', 'Coûtant') : null])]), h('tbody', l.slice(0, 80).map(function (v) { return h('tr', { onclick: function () { self.prendre(v.vin); } }, [h('td', [h('button.dk-lien', { type: 'button', text: [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ') }), h('small', { text: [v.stock ? '# ' + v.stock : '', v.vin.slice(-8), v.couleur].filter(Boolean).join(' · ') })]), h('td', { text: v.jours || v.jours === 0 ? String(v.jours) : '—' }), h('td', { text: v.prix ? arg(v.prix) : '—' }), voit ? h('td', { text: v.coutTotal ? arg(v.coutTotal) : '—' }) : null]); }))]));
      if (l.length > 80) z.appendChild(h('p.dk-aide', { text: '80 affichés sur ' + l.length + ' : précisez la recherche.' }));
    };
    i.addEventListener('input', function () { self.recherche = i.value; liste(); }); liste();
  };

  /* ---------------- Négocier : prix, profit, paiement visé, grille, banques, versions ---------------- */
  Vue.prototype.pageNegocier = function (el, r) {
    if (this.enTeteNegocier) el.appendChild(this.enTeteNegocier());
    var self = this, o = this.o, P = this.P, v = this.v, e = r.e, dispo = MODES.filter(function (m) { return m !== 'comptant' && r.parMode[m].possible; }), mode = dispo.indexOf(o.modeNeg) >= 0 ? o.modeNeg : (r.meilleur ? r.meilleur.mode : dispo[0]), x = r.parMode[mode || 'comptant'], voit = this.montants(), vendu = e.prix - e.rabaisConcession;
    var arriere = 0, profAcc = gainDe(o.accessoires); o.produits.forEach(function (q) { if (nombre(q.cout)) arriere += nombre(q.prix) - nombre(q.cout); });
    var cout = nombre(o.cout) ? nombre(o.cout) + e.augmentation : 0, pr = voit ? profit(e, x, cout) : null, chif = function (lib, val, neg) { return h('div', [h('span', { text: lib }), h('b' + (neg ? '.neg' : ''), { text: val })]); };
    el.appendChild(h('section.dk-bloc', [h('h2', 'Prix et profit'), h('div.dk-chiffres', [chif('Prix vendu', arg(vendu)), chif(vendu > e.pdsfTransport ? 'Au-dessus du collant GM' : 'Sous le PDSF et transport', arg(Math.abs(e.pdsfTransport - vendu))), voit ? chif('Coûtant', cout ? arg(cout) : 'inconnu') : null, voit && pr !== null ? chif('Profit avant', arg(pr), pr < 0) : null, voit && o.accessoires.length ? chif('Profit des accessoires', arg(profAcc), profAcc < 0) : null, voit && o.produits.length ? chif('Profit des protections', arg(arriere)) : null, voit && pr !== null ? chif('Profit total', arg(pr + arriere + profAcc), pr + arriere + profAcc < 0) : null].filter(Boolean)),
      h('div.dk-puces', [250, 500, 1000].map(function (n) { return h('button', { type: 'button', text: '−' + arg(n), onclick: function () { o.rabaisConcession = String(nombre(o.rabaisConcession) + n); self.tout(); } }); }).concat([h('button', { type: 'button', text: 'Sans rabais', onclick: function () { o.rabaisConcession = ''; self.tout(); } })])),
      voit ? h('div.dk-ligne', { style: { marginTop: '12px' } }, [this.champ('cout', 'Coûtant total (options et transport)', e.augmentation ? 'Plus ' + arg(e.augmentation) + ' d\'augmentation de prix.' : ''), (function () { var i = h('input.saisie', { type: 'text', inputmode: 'decimal', placeholder: 'ex. 2 000', id: 'dk-vprofit' }); return h('div.champ', [h('label', { 'for': 'dk-vprofit', text: 'Profit avant voulu' }), i, h('button.btn.petit', { type: 'button', style: { marginTop: '6px' }, text: 'Calculer le prix', onclick: function () { if (!cout) { A.toast('Entrez le coûtant.', 'erreur'); return; } o.rabaisConcession = String(Math.max(0, Math.round(e.prix - cout - x.partConcession + (x.indemnite || 0) - e.surevaluation - nombre(i.value)))); self.tout(); } })]); })()]) : null,
      voit && v.coutDetention ? h('p.dk-aide', { text: 'Détention accumulée : ' + arg(v.coutDetention) + ', pas comptée dans le profit.' }) : null]));
    if (!mode) return;
    var chMode = h('div.dk-puces', { style: { marginBottom: '12px' } }, dispo.map(function (m) { return h('button', { type: 'button', 'aria-pressed': String(m === mode), text: NOMS[m], onclick: function () { o.modeNeg = m; self.calculer(); } }); })), zone = h('div');
    var inp = h('input.saisie', { type: 'text', inputmode: 'decimal', value: this.cible || '', placeholder: 'ex. 650', id: 'dk-cible' }), voir = function () {
      A.vider(zone); self.cible = inp.value; var c = nombre(inp.value); if (!c) return; var s = viser(P, v, e, mode, c); if (!s) return; var li = [], plus = s.base <= c;
      var aj = function (titre, det, f) { li.push(h('li', [h('div', [h('b', { text: titre }), det ? h('small', { text: det }) : null]), h('div.dk-gestes', [h('button.btn.petit.primaire', { type: 'button', text: 'Appliquer', onclick: function () { f(); self.tout(); } })])])); };
      if (plus) { if (s.rabais !== null && s.rabais < e.rabaisConcession) { var g = e.rabaisConcession - s.rabais; aj('Le client paie déjà moins : il reste ' + arg(g) + ' de jeu sur le prix', s.rabais >= 0 ? 'Rabais de la concession à ' + arg(s.rabais) : 'Place pour des accessoires ou des protections', function () { o.rabaisConcession = String(Math.max(0, s.rabais)); }); } }
      else {
        if (s.rabais !== null) { var pf = voit && cout ? profit(Object.assign({}, e, { rabaisConcession: s.rabais }), x, cout) : null; aj('Baisser le prix de ' + arg(s.rabais - e.rabaisConcession), pf !== null ? 'Profit avant : ' + arg(pf) : 'Rabais total de la concession : ' + arg(s.rabais), function () { o.rabaisConcession = String(s.rabais); }); }
        if (s.comptant !== null) aj('Demander ' + arg(s.comptant - e.comptant) + ' de comptant de plus', 'Comptant total : ' + arg(s.comptant), function () { o.comptant = String(s.comptant); });
        if (s.terme) aj('Allonger à ' + s.terme.mois + ' mois', arg(s.terme.paiement, 2) + ' par mois', function () { o.terme = s.terme.mois; self.tauxAuto(); });
      }
      zone.appendChild(li.length ? h('ul.dk-idees', { style: { marginTop: '12px' } }, li) : h('p.dk-aide', { text: 'Impossible d\'atteindre ce paiement avec cette façon de payer.' }));
    };
    inp.addEventListener('input', voir);
    el.appendChild(h('section.dk-bloc', [h('h2', 'Partir du paiement voulu'), chMode, h('div.dk-chiffres', [chif('Paiement actuel du calcul', arg(x.paiement, 2))]), h('div.dk-ligne', [h('div.champ', [h('label', { 'for': 'dk-cible', text: 'Paiement voulu par mois, taxes incluses' }), inp])]), zone])); voir();
    this.grilleVisuelle(el, r, mode);
    this.panneauBanques(el, r); this.panneauVersions(el, r, x);
  };
  /* La grille durée × comptant : une case par paiement, plus foncée quand le paiement est plus bas ; un clic la prend. */
  Vue.prototype.grilleVisuelle = function (el, r, mode, titre) {
    var self = this, o = this.o, e = r.e, P = this.P, v = this.v; if (!P || !v || !r.parMode[mode] || !r.parMode[mode].possible || mode === 'comptant') return;
    var cs = [0, 2000, 5000, 10000]; if (e.comptant && cs.indexOf(e.comptant) < 0) { cs.push(e.comptant); cs.sort(function (a, b) { return a - b; }); } var cur = mode === 'location' ? o.termeLoc : o.terme;
    var g = grillePaiements(P, v, e, mode, cs), tous = []; g.forEach(function (l) { l.cases.forEach(function (p) { if (p !== null && p > 0) tous.push(p); }); }); if (!tous.length) return;
    var mn = Math.min.apply(null, tous), mx = Math.max.apply(null, tous);
    /* Une seule teinte, du pâle (paiement haut) au foncé (paiement bas). */
    var RAMPE = ['#E6F4EC', '#CDEBD9', '#9FD6B5', '#6FC293', '#4FB57D', '#239A5A', '#008840', '#006B33'];
    var teinte = function (p) { var t = mx > mn ? (mx - p) / (mx - mn) : 1, k = Math.round(t * (RAMPE.length - 1)); return { fond: RAMPE[k], encre: k >= 5 ? '#fff' : '#141A1F' }; };
    var tb = h('table.dk-gr', [h('thead', [h('tr', [h('th', { text: 'Durée' })].concat(cs.map(function (c) { return h('th', { scope: 'col', text: c ? arg(c) + ' comptant' : 'Sans comptant' }); })))]), h('tbody', g.map(function (l) {
      return h('tr', [h('th', { scope: 'row', text: l.terme + ' mois' })].concat(l.cases.map(function (p, i) {
        var ok = p !== null && p > 0, tt = ok ? teinte(p) : null, ici = l.terme === cur && cs[i] === e.comptant;
        var b = h('button' + (ici ? '.oui' : ''), { type: 'button', text: ok ? arg(p, 2) : '—', title: ok ? l.terme + ' mois, ' + (cs[i] ? arg(cs[i]) + ' comptant' : 'sans comptant') + ' : ' + arg(p, 2) + ' par mois. Cliquer pour prendre.' : 'Pas offert', 'aria-label': ok ? l.terme + ' mois, ' + (cs[i] ? arg(cs[i]) + ' comptant' : 'sans comptant') + ', ' + arg(p, 2) + ' par mois' : 'Pas offert', 'aria-pressed': String(ici), disabled: ok ? null : 'disabled', onclick: function () { if (!ok) return; if (mode === 'location') o.termeLoc = l.terme; else { o.terme = l.terme; self.tauxAuto(); } o.comptant = cs[i] ? String(cs[i]) : ''; self.tout(); } });
        if (ok) { b.style.background = tt.fond; b.style.color = tt.encre; }
        return h('td', [b]);
      })));
    }))]);
    el.appendChild(h('section.dk-bloc', [h('h2', { text: titre || ('Paiement selon la durée et le comptant : ' + NOMS[mode]) }), h('div.dk-defil', [tb]), h('div.dk-gr-leg', [h('span', { text: 'Paiement plus haut' }), h('i'), h('span', { text: 'plus bas' }), h('span', { style: { flexBasis: '100%' }, text: 'La case encadrée est le calcul actuel ; cliquez une case pour la prendre.' })])]));
  };
  Vue.prototype.panneauBanques = function (el, r) {
    if (!this.banques || !A.taux || !A.taux.calcul || !A.taux.calcul.comparer) return; var self = this, o = this.o, t = r.traits, b = r.parMode.banque, res = null;
    try { res = A.taux.calcul.comparer(this.banques, { annee: t.an, montant: b.montant, terme: o.terme, modalite: 'mois', etat: 'neuf', client: 'particulier', typeTaux: 'fixe', cie: this.cie }, TAXES[o.prov] / 100); } catch (e) { return; }
    var l = []; (res && res.lignes || []).forEach(function (x) { var p = x.paliers.filter(function (q) { return q.taux > 0; }).sort(function (a, c) { return a.taux - c.taux; })[0]; if (p && !RESERVE.test(norm(x.p.institution + ' ' + x.p.programme)) && !(VERT.test(norm(x.p.programme)) && !estElectrique(t))) l.push({ nom: x.p.institution, prog: x.p.programme, taux: p.taux, rist: self.montants() ? p.ristBoni : null }); });
    l.sort(function (a, c) { return a.taux - c.taux; }); if (!l.length) return;
    el.appendChild(h('section.dk-bloc', [h('h2', { text: 'Banques, ' + o.terme + ' mois' }), h('div.dk-defil', [h('table.dk-stock', [h('thead', [h('tr', [h('th', 'Programme'), h('th', 'Taux'), h('th', 'Paiement'), this.montants() ? h('th', 'Ristourne et boni') : null])]), h('tbody', l.slice(0, 8).map(function (x) { return h('tr', { onclick: function () { o.tauxBanque = String(x.taux).replace('.', ','); o.tauxMain = true; o.modeNeg = 'banque'; self.tout(); } }, [h('td', [h('button.dk-lien', { type: 'button', text: x.nom }), h('small', { text: x.prog })]), h('td', { text: pct(x.taux) }), h('td', { text: arg(versement(b.montant, x.taux, o.terme), 2) }), x.rist === null ? null : h('td', { text: x.rist ? arg(x.rist) : '—' })]); }))])]), h('p.dk-aide', { text: 'Taux Einstein, selon l\'approbation de crédit. Cliquez pour utiliser ce taux.' })]));
  };
  Vue.prototype.panneauVersions = function (el, r, x) {
    var self = this, o = this.o; el.appendChild(h('section.dk-bloc', [h('h2', 'Crayons : les propositions gardées'), this.versions.length ? h('table.dk-stock', [h('tbody', this.versions.map(function (y, i) { return h('tr', { onclick: function () { var b = self.paquet(); b.vin = y.vin; b.o = y.o; self.reprendre(b); } }, [h('td', [h('button.dk-lien', { type: 'button', text: 'Crayon ' + (i + 1) + ' : ' + y.vehicule }), h('small', { text: (y.presente ? 'Présenté au client' + (y.le ? ' le ' + dateAffiche(String(y.le).slice(0, 10)) : '') + ' · ' : '') + y.resume })]), h('td', { text: y.paiement ? arg(y.paiement, 2) + ' par mois' : '' })]); }))]) : h('p.dk-aide', { text: 'Chaque présentation au client garde un crayon. Cliquez-en un pour le reprendre.' }),
      h('button.btn', { type: 'button', style: { marginTop: '10px' }, text: 'Garder ce crayon', onclick: function () { self.garderCrayon(false); self.calculer(); } })]));
  };

  /* ---------------- Trouver un véhicule du stock d'après le paiement ---------------- */
  Vue.prototype.pagePaiement = function (el) {
    var self = this, o = this.o, b = h('section.dk-bloc'), z = h('div'); el.appendChild(b); this.q = this.q || { cible: '', types: ['gm', 'rcl', 'banque', 'location'], mot: '' }; var q = this.q; if (!this.v) b.appendChild(esp()); b.appendChild(this.choixCie() || h('span'));
    var c = h('input.saisie', { type: 'text', inputmode: 'decimal', value: q.cible, placeholder: 'ex. 600', id: 'dk-budget' }), m = h('input.saisie', { type: 'text', value: q.mot, placeholder: 'Silverado, VUS, Trax…', id: 'dk-mot' }), g = h('select.saisie', { id: 'dk-genre' }, [['tout', 'Prêt ou location'], ['pret', 'Prêt seulement'], ['location', 'Location seulement']].map(function (x) { return h('option', { value: x[0], text: x[1] }); })); g.value = q.genre || 'tout';
    var go = function () {
      q.cible = c.value; q.mot = m.value; q.genre = g.value; A.vider(z); var cible = nombre(c.value); if (!cible || !self.P || !self.neufs) return; var mots = norm(m.value).split(' ').filter(Boolean), base = self.entreesCommunes(), liste = [];
      self.stock().forEach(function (v) { if (!v.prix) return; var t = norm([v.annee, v.marque, v.modele, v.version].join(' ')); if (!mots.every(function (w) { return t.indexOf(w) >= 0; })) return; var i = self.infoVehicule(v), gr = i.res.choix ? i.res.choix.g : null, k = gr && gr[o.km], rr = k && k[o.termeLoc] ? k[o.termeLoc][1] : 0; liste.push({ v: v, e: Object.assign({}, base, { prix: Number(v.prix), pdsf: i.pdsf, pdsfBase: i.base, transport: i.transport, pdsfTransport: i.pdsf + i.transport, residuelPct: rr }) }); });
      var res = parPaiement(self.P, liste, cible, g.value === 'location' ? ['location'] : (g.value === 'pret' ? ['gm', 'rcl', 'banque', 'quasi'] : ['gm', 'rcl', 'banque', 'quasi', 'location']));
      z.appendChild(h('p.dk-aide', { style: { margin: '10px 0' }, text: res.length + ' véhicule' + (res.length > 1 ? 's' : '') + ' sur ' + liste.length + ' à ' + arg(cible) + ' par mois ou moins, au prix affiché, ' + (g.value === 'location' ? '' : 'prêt de ' + o.terme + ' mois') + (g.value === 'tout' ? ', ' : '') + (g.value === 'pret' ? '' : 'location de ' + o.termeLoc + ' mois') + (base.comptant ? ', comptant ' + arg(base.comptant) : '') + (base.echange ? ', échange compris' : '') + '.' }));
      if (res.length) z.appendChild(h('div.dk-defil', [h('table.dk-stock', [h('thead', [h('tr', [h('th', 'Véhicule'), h('th', 'Paiement'), h('th', 'Façon'), h('th', 'Prix'), h('th', 'Jours')])]), h('tbody', res.slice(0, 60).map(function (x) { return h('tr', { onclick: function () { self.prendre(x.v.vin); } }, [h('td', [h('button.dk-lien', { type: 'button', text: [x.v.annee, x.v.marque, x.v.modele, x.v.version].filter(Boolean).join(' ') }), h('small', { text: [x.v.stock ? '# ' + x.v.stock : '', x.v.vin.slice(-8), x.v.couleur].filter(Boolean).join(' · ') })]), h('td', { text: arg(x.r.paiement, 2) }), h('td', { text: NOMS[x.r.mode] + ', ' + x.r.terme + ' mois' }), h('td', { text: arg(x.v.prix) }), h('td', { text: x.v.jours || x.v.jours === 0 ? String(x.v.jours) : '—' })]); }))])]));
    };
    b.appendChild(h('h2', 'Quel véhicule entre dans son budget ?')); b.appendChild(h('div.dk-ligne', [h('div.champ', [h('label', { 'for': 'dk-budget', text: 'Budget par mois' }), c]), h('div.champ', [h('label', { 'for': 'dk-genre', text: 'Façon de payer' }), g]), h('div.champ', [h('label', { 'for': 'dk-mot', text: 'Modèle (facultatif)' }), m])])); b.appendChild(z);
    var tm = null, att = function () { clearTimeout(tm); tm = setTimeout(go, 250); }; c.addEventListener('input', att); m.addEventListener('input', att); g.addEventListener('change', go); go();
  };
  Vue.prototype.entreesCommunes = function () { var garde = this.v, e; this.v = null; e = this.entrees(); this.v = garde; ['siteNsc', 'ligneId', 'augmentation', 'rabaisConcession', 'accResid', 'kmDemo'].forEach(function (k) { e[k] = 0; }); e.ligneId = ''; e.facture = 0; e.parNiv = {}; e.retires = {}; e.residuels = null; e.luxe = ''; e.luxeMain = ''; return e; };

  /* ---------------- Sauvegarder, faire approuver, retrouver ---------------- */
  Vue.prototype.sauver = function (statut, note, opts) {
    opts = opts || {}; var self = this, r = this.r, m = r && (r.meilleur || r.parMode.comptant); if (!this.v || !m) return Promise.resolve(false); if (!String(this.o.client || '').trim()) { A.toast('Entrez le nom du client avant de sauvegarder.', 'erreur'); return Promise.resolve(false); } if (this.enSauve) return this.enSauve;
    var b = this.paquet(), vue = JSON.stringify(b.o); this.enSauve = A.post({ action: 'deskingSauver', id: this.id, compagnie: this.cie, vin: this.v.vin, vehicule: [this.v.annee, this.v.marque, this.v.modele, this.v.version].filter(Boolean).join(' '), client: this.o.client, telephone: this.o.telephone, statut: statut || '', terminer: !!opts.terminer, offre: opts.offre || '', note: note || '', resume: m.nom + (m.terme ? ', ' + m.terme + ' mois, ' + arg(m.paiement, 2) + ' par mois' : ', ' + arg(m.total)) + ', prix ' + arg(r.e.prix - r.e.rabaisConcession), donnees: { o: b.o, versions: b.versions, fiche: b.fiche } }, { secours: false, rejouer: false, delai: 60000 }).then(function (d) {
      self.enSauve = null; if (!d || !d.ok) throw new Error((d && d.erreur) || 'Le script n\'est pas à jour : déployez Desking.gs.'); self.id = d.id; self.gardee = vue; self.recevoirSuivi(d); if (!opts.silence) { A.toast(statut === 'aapprouver' ? 'Envoyée au directeur pour approbation' : 'Transaction sauvegardée', 'ok'); self.calculer(); } return true;
    }).catch(function (e) { self.enSauve = null; A.toast('Pas sauvegardée : ' + (A.erreurTexte ? A.erreurTexte(e) : e.message), 'erreur'); return false; }).then(function (ok) { if (!self.detruit && self.v) self.dessinerEtapes(self.r); return ok; }); var att = this.enSauve; this.dessinerEtapes(r); return att;
  };
  /* Sans argument : la liste courte pour le tableau. Avec id : une transaction complète. */
  Vue.prototype.lireSauvees = function (q) { return A.get(Object.assign({ desking: 'transactions', leger: 1 }, q || {}), { secours: false, delai: 60000 }).then(function (d) { if (!d || !d.ok) throw new Error((d && d.erreur) || 'Liste illisible.'); return d.transactions || []; }); };
  Vue.prototype.ouvrirSauvee = function (id) { var self = this; this.lireSauvees({ id: id, leger: '' }).then(function (l) { var x = l.filter(function (y) { return y.id === id; })[0]; if (x) self.chargerSauvee(x); }); };
  Vue.prototype.chargerSauvee = function (x) {
    if (CIES[x.compagnie] && x.compagnie !== this.cie) { this.cie = x.compagnie; this.chargerProgs(); } this.onglet = 'transaction';
    this.reprendre({ id: x.id, statut: x.statut, vin: x.vin, o: x.donnees.o, versions: x.donnees.versions, fiche: x.donnees.fiche, suivi: { etape: x.etape || 'approche', terminee: x.terminee || null, depuis: x.depuis || '', journal: x.journal || [], offre: x.offre || null } }); var self = this; window.scrollTo(0, 0); chargerEvaluations().then(function () { self.majEchanges(); });
  };

  Vue.prototype.reco = function (el, r) {
    var m = r.meilleur, c = r.comparaison, self = this; if (!m) return; var ph0 = '', l = [h('h2', { text: 'Meilleur prêt : ' + m.nom + ', ' }, []), null];
    l[0].appendChild(h('span.dk-paie', { text: arg(m.paiement, 2) + ' par mois' })); if (this.o.freq !== 12) l[0].appendChild(h('span', { text: ' (' + arg(parFrequence(m, this.o.freq), 2) + ' ' + LF[this.o.freq].toLowerCase() + ')' })); if (nombre(this.o.actuel)) { var dA = m.paiement - nombre(this.o.actuel); ph0 = (Math.abs(dA) < 1 ? 'Même paiement qu\'aujourd\'hui.' : arg(Math.abs(dA), 2) + (dA > 0 ? ' de plus' : ' de moins') + ' par mois que son paiement actuel.'); }
    var ph = ph0 ? [ph0] : [];
    if (c) {
      var autre = m.mode === 'gm' ? c.rabais : c.gm, dT = Math.abs(c.ecartTotal), dM = Math.abs(c.ecartMois), sur = r.horizon < r.e.terme ? ' s\'il garde le véhicule ' + r.horizon + ' mois' : ' sur ' + r.e.terme + ' mois';
      ph.push('Le client économise ' + arg(dT) + sur + ' par rapport à « ' + autre.nom + ' » (' + arg(autre.paiement, 2) + ' par mois).');
      if (c.rabaisPerdu > 1) {
        ph.push(m.mode === 'gm' ? 'Il renonce à ' + arg(c.rabaisPerdu) + ' de rabais (taxes comprises), mais le taux réduit lui rapporte plus.' : 'Le taux réduit de GM à ' + pct(c.gm.taux) + ' fait perdre ' + arg(c.rabaisPerdu) + ' de rabais (taxes comprises).');
        if (m.mode === 'gm' && c.moisBascule && c.moisBascule > 6) ph.push('Attention : s\'il rembourse ou change de véhicule avant le ' + c.moisBascule + 'e mois, « ' + autre.nom + ' » devient meilleur.');
        if (m.mode !== 'gm' && c.moisBascule) ph.push('Passé le ' + c.moisBascule + 'e mois, le taux réduit GM reprend l\'avantage.');
        if (c.tauxLimite !== null && c.rabais.mode === 'banque') ph.push('Avec un prêt de banque, le rabais gagne seulement sous ' + pct(c.tauxLimite) + '.');
      }
    }
    el.appendChild(h('section.dk-reco', [l[0]].concat(ph.map(function (t) { return h('p', { text: t }); }))));
  };
  /* 25 déc. (Maxime : « les rabais et incitatifs doivent être à la même place ») : ici, seulement la durée, la date et le km ;
     tous les rabais sont à l'étape 2. */
  Vue.prototype.idees = function (el, r) {
    var self = this, o = this.o, li = (r.propositions || []).map(function (p) {
      if (['terme', 'date', 'km', 'urgence'].indexOf(p.type) < 0) return null;
      if (p.type === 'urgence') return h('li', [h('div', [h('b', { text: p.titre }), h('span.dk-perte', { text: p.gain.comptant < -1 ? 'Le client perdrait ' + arg(-p.gain.comptant) + ' au comptant.' : 'Le client perdrait ' + arg(-p.gain.total) + '.' })])]);
      var sous = [], g = self.gainTexte(p.gain, p.type === 'date');
      if (p.type === 'terme') { if (p.detail.total <= 0) return null; sous.push('Le paiement monte à ' + arg(p.detail.mois, 2) + ' par mois, mais le coût total baisse.'); g = arg(p.detail.total) + ' de moins au total'; }
      return h('li', [h('div', [h('b', { text: p.titre })].concat(sous.map(function (t) { return h('span', { text: t }); }), g ? [h('span.dk-gain', { text: g })] : [])),
        h('button.btn.petit', { type: 'button', text: 'Appliquer', onclick: function () { var a = p.action; if (a.terme) { o.terme = a.terme; self.tauxAuto(); } if (a.date) o.date = a.date; if (a.km) o.km = a.km; self.dessiner(); self.calculer(); } })]);
    }).filter(Boolean);
    if (!li.length) return;
    el.appendChild(h('section.dk-bloc', [h('h2', 'Pour améliorer la transaction'), h('ul.dk-idees', li)]));
  };
  Vue.prototype.tableau = function (el, r) {
    var self = this, o = this.o, ms = MODES.filter(function (m) { return (m !== 'rcl' || r.parMode.rcl.possible) && (m !== 'quasi' || o.credit); }), L = ms.map(function (m) { return r.parMode[m]; });
    var rg = function (lib, f, cl) { if (!lib || (lib !== 'Paiement par mois' && L.every(function (x) { return !x.possible || !f(x); }))) return null; return h('tr' + (cl ? '.' + cl : ''), [h('td', { text: lib })].concat(L.map(function (x) { var bon = r.meilleur && x.mode === r.meilleur.mode ? '.dk-bon' : ''; if (!x.possible) return h('td' + bon, lib === 'Paiement par mois' ? [h('span.dk-non', { text: x.raison })] : ['—']); var v = f(x); return v && v.nodeType ? h('td' + bon, [v]) : h('td' + bon, { text: v === null || v === undefined || v === '' ? '—' : v }); }))); };
    var rab = function (x) { var d = h('div'); x.rabais.filter(function (y) { return y.montant || y.baisseTaux; }).forEach(function (y) { d.appendChild(h('span.dk-rab', { title: (y.gouv ? y.lss : 'Lettre GM ' + y.lss) }, [h('b', { text: y.montant ? arg(y.montant) : '−' + y.baisseTaux + ' %' }), h('span', { text: ' ' + y.nom + ' ' }), h('button', { type: 'button', text: 'Retirer', 'aria-label': 'Retirer ' + y.nom, onclick: function () { if (y.cond) o.conds[y.cond] = false; else o.retires[y.id] = true; self.dessiner(); self.calculer(); } })])); }); return d.childNodes.length ? d : '—'; };
    el.appendChild(h('section.dk-bloc', [h('h2', 'Toutes les façons de payer'), h('div.dk-defil', [h('table.dk-table', [h('thead', [h('tr', [h('th', { text: '' })].concat(L.map(function (x) { return h('th' + (r.meilleur && x.mode === r.meilleur.mode ? '.dk-bon' : ''), { scope: 'col', text: x.nom }); })))]), h('tbody', [
      rg('Paiement par mois', function (x) { return x.mode === 'comptant' ? '—' : arg(x.paiement, 2); }, 'dk-gros'), rg('Durée et taux', function (x) { return x.mode === 'comptant' ? '' : x.terme + ' mois à ' + pct(x.taux); }), rg('Rabais et incitatifs', rab),
      rg('Prix après rabais', function (x) { return arg(x.prixNet); }), rg('Taxe de luxe', function (x) { return x.luxe ? arg(x.luxe, 2) : ''; }), rg('Taxes, ' + nomTaxe(o.prov, r.parMode.comptant.taxePct), function (x) { return x.mode === 'location' ? arg(x.taxes, 2) + ' par mois' : arg(x.taxes); }), rg('Montant financé', function (x) { return x.mode === 'comptant' ? '' : arg(x.montant); }), rg(LF[o.freq], function (x) { return o.freq !== 12 && x.paiement ? arg(parFrequence(x, o.freq), 2) : ''; }), rg('Dû à la livraison', function (x) { return x.mode === 'location' ? arg(x.duLivraison) : ''; }), rg('Intérêts', function (x) { return x.mode === 'comptant' ? '' : arg(x.interets); }),
      rg('Valeur de rachat', function (x) { return x.mode === 'location' ? arg(x.residuel) + ' + taxes' : ''; }), rg('Total payé', function (x) { return arg(x.cout); })])])]), h('p.dk-aide', { text: 'Paiements estimés : confirmez-les au portail de la banque ou de la Financière GM. Programmes GM ' + this.P.revision + ', du ' + dateAffiche(this.P.du) + ' au ' + dateAffiche(this.P.au) + '.' })]));
  };
  /* Taxe de luxe : le calcul au complet, pour le vérifier d'un coup d'œil. Absent quand rien ne s'approche du seuil. */
  Vue.prototype.blocLuxe = function (el, r) {
    var e = r.e, L = MODES.map(function (m) { return r.parMode[m]; }).filter(function (x) { return x.possible; }), S = (L[0] || {}).luxeSeuil || 100000; if (!L.length || L[0].luxeExclu || e.luxe === 'non' || e.prix + e.frais <= S) return;
    var main = e.luxeMain !== '', rg = function (lib, f, cl) { var c = L.map(f); return c.every(function (n) { return !n; }) ? null : h('tr' + (cl || ''), [h('td', { text: lib })].concat(c.map(function (n) { return h('td', { text: arg(n, 2) }); }))); };
    el.appendChild(h('section.dk-bloc', [h('h2', 'Taxe de luxe : le calcul'), h('div.dk-defil', [h('table.dk-table', [h('thead', [h('tr', [h('th', '')].concat(L.map(function (x) { return h('th', { scope: 'col', text: x.nom }); })))]), h('tbody', [rg('Prix et transport', function () { return e.prix; }), rg('Accessoires et frais', function () { return e.frais; }), rg('Rabais de la concession', function () { return -e.rabaisConcession; }), rg('Rabais GM avant taxes', function (x) { return -x.avant; }), rg('Prix de vente final', function (x) { return x.luxeBase; }, '.dk-total'), rg('20 % au-dessus de ' + arg(S), function (x) { return Math.max(0, x.luxeBase - S) * 0.2; }), rg('Maximum, 10 % du montant', function (x) { return x.luxeBase * 0.1; }), h('tr.dk-total', [h('td', { text: main ? 'Taxe de luxe, entrée à la main' : 'Taxe de luxe' })].concat(L.map(function (x) { return h('td', { text: arg(x.luxe, 2) }); })))])])]),
      h('p.dk-aide', { text: 'La taxe est le plus petit des deux montants, sur le prix de vente final avant taxes, tous les rabais avant taxes enlevés (position CADA et ARC). L\'échange, les protections et les primes « taxes comprises » ne la changent pas. La TPS, la TVQ ou la TVH s\'ajoutent dessus.' })]));
  };
  /* Le profit, toujours visible pour qui voit les coûtants. Jamais dans l'onglet Client. */
  Vue.prototype.carteProfit = function (el, r) {
    if (!this.montants()) return; var self = this, o = this.o, e = r.e, c = nombre(o.cout), ct = c ? c + e.augmentation : 0, dispo = MODES.filter(function (m) { return r.parMode[m].possible; }), mode = dispo.indexOf(o.modeNeg) >= 0 ? o.modeNeg : (r.meilleur ? r.meilleur.mode : 'comptant'), x = r.parMode[mode], av = profit(e, x, ct);
    var lg = function (lib, n, cl, aide) { return h('tr' + (cl || ''), [h('td', [lib, aide ? h('small', { text: aide }) : null]), h('td', { text: n === null ? '—' : arg(n) })]); }, l = [];
    var emp = x.rabais.filter(function (y) { return y.employe && y.partConcession || y.id === 'employes'; })[0], dm = x.rabais.filter(function (y) { return y.id === 'duramax'; })[0], gm = x.rabais.filter(function (y) { return !y.gouv && y.montant > (y.partConcession || 0); }).reduce(function (s, y) { return s + y.montant - (y.partConcession || 0); }, 0);
    l.push(lg('Prix avant rabais', e.prix, '')); if (e.rabaisConcession) l.push(lg('Rabais de la concession', -e.rabaisConcession));
    l.push(lg('Coûtant total', c ? -c : null, '', this.v.coutTotal && c === this.v.coutTotal ? (this.v.coutDe === 'facture' ? 'Facture GM : options, transport et Programme d\'excellence compris, avant taxes' : 'Votre système : facture, options, transport et frais ajoutés') : (this.coutListe() && c === this.coutListe() ? 'Calculé de la liste GM du prix employé' : (c ? 'Entré à la main' : (this.v.coutDouteux ? 'Votre système dit ' + arg(this.v.coutDouteux) + ', ce qui semble incomplet : entrez le bon montant' : 'Inconnu pour ce véhicule : entrez-le')))));
    if (c && e.augmentation) l.push(lg('Augmentation de prix', -e.augmentation, '', 'Ajoutée au coûtant, jamais montrée au client'));
    if (emp) { l.push(lg(emp.nom, -emp.partConcession, '', 'Marge laissée au client, pas remboursée par GM')); l.push(lg('Indemnité versée par GM', emp.indemnite)); } if (dm && dm.partConcession) l.push(lg('Part de la concession, Duramax', -dm.partConcession));
    o.echanges.forEach(function (y) { var vm = nombre(y.marchand), d = vm ? vm - nombre(y.valeur) : 0; if (vm && d) l.push(lg('Échange ' + [y.annee, y.modele].filter(Boolean).join(' '), d, '', 'Montré ' + arg(nombre(y.valeur)) + ', valeur réelle ' + arg(vm))); else if (!vm && nombre(y.valeur)) l.push(lg('Échange ' + [y.annee, y.modele].filter(Boolean).join(' '), null, '', 'Entrez la valeur réelle pour compter la surévaluation')); });
    var ar = 0, pr = 0; o.produits.forEach(function (q) { pr += nombre(q.prix); if (nombre(q.cout)) ar += nombre(q.prix) - nombre(q.cout); });
    var ac = gainDe(o.accessoires), pa = totalDe(o.accessoires), sansCout = o.accessoires.filter(function (q) { return nombre(q.prix) && !nombre(q.cout); }).length;
    l.push(lg('Profit sur le véhicule', av, '.dk-total')); if (pa) l.push(lg('Profit des accessoires', ac, '', sansCout ? 'Prix moins coût ; ' + sansCout + ' sans coût entré, pas compté' : 'Prix moins coût entré')); if (pr) l.push(lg('Profit des protections', ar, '', 'Prix moins coût entré')); if (pa || pr) l.push(lg('Profit total', av === null ? null : av + ar + ac, '.dk-total'));
    var gestes = [], de = o.echanges[0];
    if (this.valeurVerrou()) de = null;
    if (de && e.rabaisConcession >= 500) gestes.push(h('button', { type: 'button', text: 'Montrer 500 $ de plus sur l\'échange, 500 $ de moins en rabais', onclick: function () { de.valeur = String(nombre(de.valeur) + 500); o.rabaisConcession = String(e.rabaisConcession - 500); self.tout(); } }));
    if (de && nombre(de.valeur) >= 500) gestes.push(h('button', { type: 'button', text: 'Montrer 500 $ de moins sur l\'échange, 500 $ de plus en rabais', onclick: function () { de.valeur = String(nombre(de.valeur) - 500); o.rabaisConcession = String(e.rabaisConcession + 500); self.tout(); } }));
    el.appendChild(h('section.dk-bloc.dk-prive', [h('h2', { text: 'Profit, caché au client' }), h('div.dk-puces', { style: { marginBottom: '10px' } }, dispo.map(function (m) { return h('button', { type: 'button', 'aria-pressed': String(m === mode), text: NOMS[m], onclick: function () { o.modeNeg = m; self.calculer(); } }); })),
      h('table.dk-profit', [h('tbody', l)]), !c ? h('div.dk-ligne', { style: { marginTop: '10px' } }, [this.champ('cout', 'Coûtant total (options et transport)')]) : null, gestes.length ? h('div.dk-puces', { style: { marginTop: '10px' } }, gestes) : null,
      this.blocFacture(),
      h('p.dk-aide', { text: (gm ? 'Les autres rabais GM (' + arg(gm) + ') sont remboursés à la concession. ' : '') + (e.solde ? 'La dette de ' + arg(e.solde) + ' sur l\'échange est payée par le montant financé : elle ne change pas le profit. ' : '') + 'Sans la détention, la retenue ni la ristourne de la banque.' })]));
  };
  var FACTURES = {};   /* mémoire de la page seulement */
  Vue.prototype.blocFacture = function () {
    if (this.v.bati) return h('span');
    var self = this, v = this.v, z = h('div'), b = h('button.btn.petit', { type: 'button', text: 'Voir la facture GM', onclick: function () { self.factureOuverte = self.factureOuverte === v.vin ? '' : v.vin; montrer(); } });
    var arg2 = function (n) { return n === null || n === undefined || n === '' ? '—' : arg(n, 2); };
    var montrer = function () {
      A.vider(z); b.textContent = self.factureOuverte === v.vin ? 'Cacher la facture GM' : 'Voir la facture GM'; if (self.factureOuverte !== v.vin) return; var d = FACTURES[v.vin];
      if (!d) { z.appendChild(h('p.dk-aide', 'Lecture de la facture…')); A.get({ factureManuf: v.vin }, { discret: true, secours: false, delai: 60000 }).then(function (r) { FACTURES[v.vin] = { f: r && r.factures && r.factures[0] || null, refuse: !!(r && r.refuse) }; if (!self.detruit && z.isConnected) montrer(); }, function () { if (z.isConnected) { A.vider(z); z.appendChild(h('p.dk-aide', 'Facture pas reçue : réessayez.')); } }); return; }
      var f = d.f; if (!f) { z.appendChild(h('p.dk-aide', { text: d.refuse ? 'Réservé aux personnes qui voient les coûtants.' : 'Pas encore de facture pour ce véhicule. Elle arrive avec l\'import des rapports GM Exchange (Comptabilité, Recevables manufacturier).' })); return; }
      z.appendChild(h('table.dk-profit', [h('tbody', [['Facture', [f.factureNo, f.dateTr ? dateAffiche(String(f.dateTr).slice(0, 10)) : ''].filter(Boolean).join(', ')], ['PDSF avec transport', arg2(f.pdsf)], ['Net avant taxes', arg2(f.net)], ['dont transport', arg2(f.transport)], f.excellence ? ['dont Programme d\'excellence', arg2(f.excellence)] : null, ['Taxes', arg2(f.taxes)], ['Total facturé', arg2(f.total)], f.memo ? ['Retenue GM, pas comptée dans le profit', arg2(f.memo)] : null].filter(Boolean).map(function (x) { return h('tr', [h('td', { text: x[0] }), h('td', { text: x[1] || '—' })]); }))]));
      if ((f.options || []).length) z.appendChild(h('div.dk-defil', [h('table.dk-stock.dk-progs', [h('thead', [h('tr', [h('th', 'Option'), h('th', 'PDSF'), h('th', { style: { textAlign: 'right' } }, 'Facturé')])]), h('tbody', f.options.map(function (x) { return h('tr', [h('td', { text: [x.code, x.description].filter(Boolean).join(' · ') }), h('td', { text: arg2(x.pdsf) }), h('td', { style: { textAlign: 'right' }, text: arg2(x.montant) })]); }))])]));
      if (nombre(f.net) && nombre(f.net) !== nombre(self.o.cout)) z.appendChild(h('button.btn.petit', { type: 'button', text: 'Utiliser ce coûtant : ' + arg(f.net), onclick: function () { v.coutTotal = Number(f.net); v.coutDe = 'facture'; v.fraisAj = 0; self.o.cout = String(f.net); self.tout(); } }));
    };
    montrer(); return h('div', { style: { marginTop: '10px' } }, [b, z]);
  };
  function logoDe(cie) { var D = window.AMX_OFFRE_DOC; return D && D.logo ? D.logo({ province: cie === 'HAWKS' ? 'ON' : (cie === 'STM' ? 'QC' : '') }) || '' : ''; }
  /* L'écran qu'on tourne vers le client. */
  Vue.prototype.pageClient = function (el, r) {
    var self = this, o = this.o, v = this.v, e = r.e, L = []; if (!e.prix) { el.appendChild(h('p.dk-vide', 'Le prix n\'est pas encore entré.')); return; }
    if (r.meilleur) L.push(['Financement', r.meilleur]); if (r.parMode.location.possible) L.push(['Location', r.parMode.location]); L.push(['Comptant', r.parMode.comptant]);
    var t = h('div.dk-tclient'); t.innerHTML = tableClient(r, e, o); [].forEach.call(t.querySelectorAll('td, th'), function (z) { if (z.textContent.length <= 14) z.style.whiteSpace = 'nowrap'; }); var eq = e.echange - e.solde;
    var lg = logoDe(self.cie), ph = imageVeh(v); if (A.photosD2c && !ph && !v.bati && this.photoDemandee !== v.vin) { this.photoDemandee = v.vin; A.photosD2c.charger().then(function () { if (!self.detruit && self.onglet === 'client' && self.v === v && A.photosD2c.image(v.vin)) self.calculer(); }, function () {}); }
    el.appendChild(h('section.dk-bloc.dk-client', [lg || ph ? h('div.dk-entete', [lg ? h('img', { src: lg, alt: CIES[self.cie].nom }) : h('span'), ph && ph.url ? h('img.dk-photo', { src: ph.url, alt: '', onerror: function () { this.hidden = true; } }) : null]) : null, h('h2', { text: [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ') }), h('p.dk-aide', { text: [v.couleur, v.stock ? '# ' + v.stock : '', CIES[self.cie].nom, o.client ? 'Préparé pour ' + o.client : ''].filter(Boolean).join(' · ') }),
      h('div.dk-cartes', L.map(function (x) { var q = x[1], f = o.freq !== 12 && q.paiement ? parFrequence(q, o.freq) : q.paiement; return h('div', [h('span', { text: x[0] }), h('b', { text: q.mode === 'comptant' ? arg(q.total) : arg(f, 2) }), h('small', { text: q.mode === 'comptant' ? 'taxes incluses' : (o.freq !== 12 ? LF[o.freq].toLowerCase() : 'par mois') + ', ' + q.terme + ' mois à ' + pct(q.taux) })]); })),
      h('div.dk-ligne', { style: { margin: '4px 0 8px' } }, [this.puces('terme', TERMES.map(function (n) { return [n, n + ' mois']; }), 'Durée du prêt'), this.puces('freq', [[12, 'Mois'], [26, '2 semaines'], [52, 'Semaine']], 'Paiements')]),
      t, o.echanges.length ? h('p', { text: 'Échange : ' + o.echanges.map(function (y) { return [y.annee, y.marque, y.modele].filter(Boolean).join(' ') + ', ' + arg(nombre(y.valeur)) + (nombre(y.solde) ? ', dette de ' + arg(nombre(y.solde)) : ''); }).join(' ; ') + '. ' + (eq >= 0 ? 'Il reste ' + arg(eq) + ' pour le client.' : 'La dette dépasse la valeur de ' + arg(-eq) + ' : ajoutés au financement.') }) : null,
      o.accessoires.some(function (y) { return nombre(y.prix); }) ? h('p', { text: 'Accessoires compris dans le prix : ' + texteAcc(o.accessoires) + '.' }) : null,
      o.produits.some(function (y) { return nombre(y.prix); }) ? h('p', { text: 'Protections choisies, facultatives : ' + o.produits.filter(function (y) { return nombre(y.prix); }).map(function (y) { return (y.nom || 'Produit') + ', ' + arg(nombre(y.prix)); }).join(' ; ') + '.' }) : null,
      h('p.dk-aide', { text: 'Taxes du client : ' + nomTaxe(o.prov, r.parMode.comptant.taxePct) + '. Proposition sujette à l\'approbation de crédit et à la date de livraison, le ' + dateAffiche(e.date) + '.' }),
      h('div.dk-puces', { style: { marginTop: '10px' } }, [h('button.btn.primaire', { type: 'button', text: 'Préparer l\'offre à signer', onclick: function () { self.onglet = 'offre'; self.calculer(); } }), h('button.btn', { type: 'button', text: 'Imprimer la feuille', onclick: function () { self.feuille(); } }), h('button.btn', { type: 'button', text: 'Copier pour texto', onclick: function () { A.copier(self.texto(), 'Résumé copié'); } })])]));
  };
  var ETATS = { applique: 'Appliqué', demander: 'À demander au client', non: 'Pas admissible', retire: 'Retiré', cout: 'Entrez le coûtant total', verifier: 'À confirmer avec GM', ecarte: 'Pas cumulable avec les rabais retenus' };
  Vue.prototype.pageProgrammes = function (el, r) {
    var self = this, o = this.o, l = tousProgrammes(this.P, r), conds = {}, COURT = { comptant: 'comptant', banque: 'banque', rcl: 'taux spécial', gm: 'taux réduit', quasi: 'quasi préférentiel', location: 'location' }; this.P.conditions.forEach(function (c) { conds[c.id] = c; });
    var rang = { applique: 0, demander: 1, cout: 2, verifier: 3, ecarte: 4, retire: 5, non: 6 }; l.sort(function (a, b) { return (rang[a.etat] - rang[b.etat]) || (b.montant - a.montant); });
    var tousModes = MODES.filter(function (m) { return m !== 'quasi' && (m !== 'rcl' || r.ligne && r.ligne.dgz); }).length;
    el.appendChild(h('section.dk-bloc', [h('h2', 'Tous les programmes pour ce véhicule'), !l.length ? h('p.dk-vide', 'Choisissez d\'abord la version du véhicule.') : h('div.dk-defil', [h('table.dk-stock.dk-progs', [h('thead', [h('tr', [h('th', 'Programme'), h('th', 'Montant'), h('th', 'Fonctionne avec'), h('th', 'État')])]), h('tbody', l.map(function (y) {
      var c = y.cond && conds[y.cond], g = null, mo = y.modes.filter(function (m, i, t) { return m !== 'quasi' && t.indexOf(m) === i; });
      if (c) { var i = h('input', { type: 'checkbox', 'aria-label': c.court }); i.checked = !!o.conds[y.cond]; i.addEventListener('change', function () { if (i.checked && y.employe) ['empGm', 'empConc', 'empPref'].forEach(function (k) { if (o.conds[k]) o.conds[k] = false; }); o.conds[y.cond] = i.checked; self.dessiner(); self.calculer(); }); g = h('label', [i, h('span', { text: ' Le client y a droit' })]); }
      else if (y.etat === 'retire') g = h('button.btn.petit', { type: 'button', text: 'Remettre', onclick: function () { delete o.retires[y.id]; self.dessiner(); self.calculer(); } });
      return h('tr', [h('td', [h('b', { text: y.nom }), h('small', { text: (y.gouv ? '' : 'Lettre GM ') + y.lss + (c ? ' · ' + c.q : '') }), c ? h('small', { text: c.preuve }) : null]), h('td', { text: y.montant ? arg(y.montant) : (y.baisse ? '−' + y.baisse + ' % de taux' : '—') }), h('td', { text: mo.length >= tousModes ? 'Tout' : mo.map(function (m) { return COURT[m]; }).join(', ') }), h('td', [h('span.dk-etat' + (y.etat === 'applique' ? '.ok' : ''), { text: ETATS[y.etat] + (y.etat === 'applique' && y.applique.filter(function (m) { return m !== 'quasi'; }).length < mo.length ? ' (' + y.applique.filter(function (m) { return m !== 'quasi'; }).map(function (m) { return COURT[m]; }).join(', ') + ')' : '') }), g])]);
    }))])]), (this.P.autres || []).length ? h('div', [h('h2', { style: { marginTop: '18px' }, text: 'Cas particuliers, pas calculés' }), h('ul.dk-idees', this.P.autres.map(function (x) { return h('li', [h('div', [h('b', { text: x[0] }), h('small', { text: x[1] })])]); }))]) : null,
      h('p.dk-aide', { text: 'Programmes GM ' + this.P.revision + ', du ' + dateAffiche(this.P.du) + ' au ' + dateAffiche(this.P.au) + '. Liste GM du prix employé du ' + dateAffiche(this.P.prixEmployesDu || this.P.du) + ' : GM la change le mardi et le jeudi.' })]));
  };
  Vue.prototype.texto = function () {
    var r = this.r, v = this.v, m = r.meilleur, l = r.parMode.location, t = [[v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ')];
    if (m) t.push('Financement ' + m.terme + ' mois : ' + arg(m.paiement, 2) + ' par mois à ' + pct(m.taux) + (this.o.freq !== 12 ? ' (' + arg(parFrequence(m, this.o.freq), 2) + ' ' + LF[this.o.freq].toLowerCase() + ')' : '')); if (l.possible) t.push('Location ' + l.terme + ' mois, ' + A.fmtNombre(r.e.km) + ' km par année : ' + arg(l.paiement, 2) + ' par mois');
    t.push('Au comptant : ' + arg(r.parMode.comptant.total)); t.push('Taxes incluses' + (r.e.comptant ? ', comptant de ' + arg(r.e.comptant) : '') + (r.e.echange ? ', échange compris' : '') + '. Livraison d\'ici le ' + dateAffiche(r.e.date) + ', sujet à l\'approbation de crédit.'); t.push(CIES[this.cie].nom); return t.join('\n');
  };
  /* La feuille du client. Les remises versées à la concession ne sont jamais nommées (lettres GM 2026-229, 230, 250, 251) :
     « Rabais » au total. Les primes au consommateur (taxes comprises) peuvent être nommées. */
  Vue.prototype.feuille = function () {
    var r = this.r, v = this.v, e = r.e, w = window.open('', '_blank'); if (!w) { if (A.toast) A.toast('Le navigateur a bloqué la fenêtre de la feuille.', 'erreur'); return; } w.document.write(feuilleHtml(r, v, e, CIES[this.cie].nom, this.o, logoDe(this.cie))); w.document.close();
  };
  /** La table du client : les mêmes chiffres à l'écran et sur papier. Aucun coûtant, profit, valeur réelle ni nom de remise versée à la concession. */
  function tableClient(r, e, o) {
    var L = [];
    if (r.meilleur) L.push(r.meilleur); if (r.parMode.location.possible) L.push(r.parMode.location); L.push(r.parMode.comptant);
    var TIT = { gm: 'Financement', banque: 'Financement', rcl: 'Financement', location: 'Location', comptant: 'Comptant' };
    var rg = function (lib, f) { var c = L.map(f); return c.every(function (y) { return !y; }) ? '' : '<tr><td>' + lib + '</td>' + c.map(function (y) { return '<td>' + (y || '—') + '</td>'; }).join('') + '</tr>'; };
    var prix = function (q) { return e.prix + e.frais; }, rab = function (q) { return e.rabaisConcession + q.avant; };
    /* Coût du crédit : intérêts + rabais au comptant auquel le client renonce. */
    var credit = function (q) { return /gm|banque|rcl/.test(q.mode) ? q.interets + Math.max(0, q.total - r.parMode.comptant.total) : 0; };
    var reel = function (q) { if (!/gm|banque|rcl/.test(q.mode)) return null; var t = tauxPour(Math.max(0, r.parMode.comptant.total - e.comptant), q.paiement, q.terme); return t === null ? 0 : t; };
    return '<table><tr><th></th>' + L.map(function (q) { return '<th>' + TIT[q.mode] + '</th>'; }).join('') + '</tr><tbody>' +
      '<tr class="g"><td>Paiement par mois, taxes incluses</td>' + L.map(function (q) { return '<td>' + (q.mode === 'comptant' ? '—' : arg(q.paiement, 2)) + '</td>'; }).join('') + '</tr>' +
      rg(LF[o.freq], function (q) { return o.freq !== 12 && q.paiement ? arg(parFrequence(q, o.freq), 2) : ''; }) + rg('Durée', function (q) { return q.terme ? q.terme + ' mois' : ''; }) + rg('Valeur au détail du véhicule (prix, accessoires et frais)', function (q) { return arg(prix(q)); }) + rg('Protections choisies', function () { return e.protections ? arg(e.protections) : ''; }) + rg('Rabais', function (q) { return rab(q) ? '−' + arg(rab(q)) : ''; }) + rg('Valeur de l\'échange', function () { return e.echange ? '−' + arg(e.echange) : ''; }) + rg('Dette sur l\'échange', function () { return e.solde ? '+' + arg(e.solde) : ''; }) + rg('Taxe de luxe fédérale', function (q) { return q.luxe ? arg(q.luxe, 2) : ''; }) + rg('Taxes, ' + nomTaxe(e.province, r.parMode.comptant.taxePct), function (q) { return q.mode === 'location' ? 'incluses au paiement' : arg(q.taxes, 2); }) +
      rg('Primes du constructeur (taxes comprises)', function (q) { return q.primes ? '−' + arg(q.primes) : ''; }) + rg('Incitatifs gouvernementaux', function (q) { return q.gouv ? '−' + arg(q.gouv) : ''; }) + rg('Comptant du client', function (q) { return q.mode !== 'comptant' && e.comptant ? arg(e.comptant) : ''; }) + rg('Montant financé', function (q) { return q.mode === 'comptant' ? '' : arg(q.montant, 2); }) + rg('Taux annuel', function (q) { return q.mode === 'comptant' ? '' : pct(q.taux); }) +
      rg('Taux de crédit, rabais au comptant compris', function (q) { var t = reel(q); return t === null ? '' : pct(t); }) + rg('Coût du crédit', function (q) { return q.mode === 'location' ? arg(q.interets, 2) : (q.mode === 'comptant' ? '' : arg(credit(q), 2)); }) + rg('Dû à la livraison', function (q) { return q.mode === 'location' ? arg(q.duLivraison, 2) : ''; }) + rg('Km par année', function (q) { return q.mode === 'location' ? A.fmtNombre(e.km) : ''; }) + rg('Rachat à la fin, avant taxes', function (q) { return q.mode === 'location' ? arg(q.residuel, 2) : ''; }) + rg('Total des paiements et du comptant', function (q) { return arg(q.cout, 2); }) +
      '</tbody></table>';
  }
  function feuilleHtml(r, v, e, concession, o, logo) {
    o = o || { echanges: [], accessoires: [], produits: [], freq: 12 };
    var x = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    return '<!DOCTYPE html><html lang="fr-CA"><head><meta charset="utf-8"><title>Proposition ' + x([v.annee, v.modele].join(' ')) + '</title><style>body{font:14px/1.5 Inter,system-ui,sans-serif;color:#111827;margin:32px auto;max-width:760px;padding:0 16px}h1{font-size:22px;margin:0}p{margin:4px 0}table{width:100%;border-collapse:collapse;margin:18px 0;font-variant-numeric:tabular-nums}td,th{padding:8px 10px;text-align:right;border-bottom:1px solid #E3E8EE}td:first-child,th:first-child{text-align:left}th{font-size:15px}.g td{font-size:20px;font-weight:700}.g td:first-child{font-size:14px;font-weight:400}small{color:#4B5563;font-size:12px}button{height:36px;padding:0 16px}@media print{button{display:none}body{margin:0}@page{size:letter;margin:.6in}}</style></head><body>' + (logo ? '<p style="border-bottom:3px solid #B08D3E;padding-bottom:8px;margin-bottom:12px"><img src="' + logo + '" alt="" height="62"></p>' : '') + '<h1>' + x([v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ')) + '</h1><p>' + x(concession) + ' · ' + (v.bati ? 'À commander' : 'NIV ' + x(v.vin)) + ' · livraison prévue le ' + dateAffiche(e.date) + '</p>' + tableClient(r, e, o) + (o.echanges.length ? '<p>Échange : ' + o.echanges.map(function (y) { return x([y.annee, y.marque, y.modele].filter(Boolean).join(' ')) + ', ' + arg(nombre(y.valeur)); }).join(' ; ') + '</p>' : '') + (totalDe(o.accessoires) ? '<p>Accessoires compris : ' + x(texteAcc(o.accessoires)) + '</p>' : '') + (o.produits.length ? '<p>Protections, facultatives : ' + o.produits.filter(function (y) { return nombre(y.prix); }).map(function (y) { return x(y.nom || 'Produit') + ', ' + arg(nombre(y.prix)); }).join(' ; ') + '</p>' : '') + '<p style="margin-top:34px;display:flex;gap:40px"><span style="flex:1;border-top:1px solid #111827;padding-top:4px">Client' + (o.client ? ' : ' + x(o.client) : '') + '</span><span style="flex:1;border-top:1px solid #111827;padding-top:4px">Représentant</span></p><p><small>Proposition, pas un contrat, sujette à l\'approbation de crédit et à la date de livraison. Les paiements exacts sont ceux du contrat de l\'institution financière.</small></p><p><button onclick="print()">Imprimer</button></p></body></html>';
  }

  /* ---------------- Offre à signer (17 déc.) : courriel, texto, sur place ou papier. Gabarit : offre-doc.js ; serveur : DeskingOffre.gs ----------------
     Cet onglet se montre au client : la colonne de travail est cachée, aucun coûtant, et seulement les offres de CE client. */
  var DOC = function () { return window.AMX_OFFRE_DOC; }, GENRES = { comptant: 'Achat comptant', location: 'Location' };
  var OFD_STATUTS = { creee: 'Prête, pas envoyée', envoyee: 'Envoyée', vue: 'Ouverte par le client', signee: 'Signée par le client', acceptee: 'Signée par les deux', refusee: 'Refusée', retiree: 'Retirée', expiree: 'Échue', papier: 'Signée sur papier' };
  function plusJours(iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  /* Se remplit seule : personne n'a à la taper (l'Ontario la demande au contrat). */
  function carrosserieDe(v) {
    var m = traits(v).modele || '', n = norm([v.modele, v.version].join(' ')); if (/SILVERADO|SIERRA|COLORADO|CANYON/.test(m) || /HUMMER.*(PICKUP|SUT|CAMION)/.test(n)) return 'Camionnette'; if (/EXPRESS|SAVANA|BRIGHTDROP/.test(m)) return 'Fourgonnette';
    if (/CORVETTE/.test(m)) return /CABRIOLET|CONVERTIBLE/.test(n) || /^1Y\w67/.test(String(v.modelNum || '')) ? 'Cabriolet' : 'Coupé'; if (/CT4|CT5|MALIBU/.test(m || n)) return 'Berline'; return m ? 'VUS' : '';
  }
  function modesOffre(r) { return MODES.filter(function (m) { return r.parMode[m].possible; }); }
  Vue.prototype.saisieOffre = function () {
    var o = this.o, s = o.offre = o.offre || {}, memo = function (k) { return A.memo && A.memo.lire ? A.memo.lire(k, '') : ''; };
    if (s.vin !== this.v.vin) { s.vin = this.v.vin; ['carrosserie', 'kmMax', 'options', 'optionsTexte', 'optionsLues'].forEach(function (k) { s[k] = ''; }); s.couleur = this.v.couleur || ''; s.carrosserie = carrosserieDe(this.v); if (this.v.bati && (this.v.options || []).length) { s.options = String(this.v.options.reduce(function (t, x) { return t + nombre(x.prix); }, 0)); s.optionsTexte = this.v.options.map(function (x) { return x.nom + ' ' + arg(x.prix); }).join(' ; ').slice(0, 1500); } }
    if (!s.expire || s.expire < ajd()) { var lim = plusJours(ajd(), 3); s.expire = this.P && this.P.au < lim && this.P.au >= ajd() ? this.P.au : lim; }
    if (s.prov === undefined) s.prov = o.prov; if (s.conseiller === undefined) s.conseiller = memo('desk_conseiller') || (A.session && A.session.nom) || ''; if (s.permis === undefined) s.permis = memo('desk_permis') || ''; if (s.langue === undefined) s.langue = 'fr'; if (s.commission === undefined) s.commission = true; return s;
  };
  /** L'image du véhicule : celle de GM avec la couleur et les options choisies (unité bâtie), sinon la photo du site de la concession. */
  function imageVeh(v) { if (v && v.bati) { var u = v.gm && v.gm.image; return u ? { url: u, gm: true } : null; } return (A.photosD2c && A.photosD2c.image && v && A.photosD2c.image(v.vin)) || null; }
  /** Le document, des mêmes chiffres que l'onglet Client. */
  Vue.prototype.documentOffre = function (r) {
    var o = this.o, v = this.v, e = r.e, s = this.saisieOffre(), ms = modesOffre(r), mode = ms.indexOf(s.mode) >= 0 ? s.mode : (r.meilleur ? r.meilleur.mode : 'comptant'), x = r.parMode[mode], loc = mode === 'location', tx = x.taxePct / 100, c2 = function (n) { return Math.round(n * 100) / 100; };
    var ac = nombre(s.acompte), cpt = Math.max(e.comptant, mode === 'comptant' ? ac : 0), tl = [], base = loc ? 0 : Math.max(0, x.avantTaxes);
    if (!loc) { var deux = { QC: 'TVQ', BC: 'TVP', SK: 'TVP', MB: 'TVD' }[e.province], une = { ON: 'TVH', NB: 'TVH', NS: 'TVH', PE: 'TVH', NL: 'TVH' }[e.province]; if (deux) { var t5 = c2(base * 0.05); tl = [{ nom: 'TPS', taux: 5, montant: t5 }, { nom: deux, taux: Math.round((x.taxePct - 5) * 1000) / 1000, montant: c2(x.taxes - t5) }]; } else tl = [{ nom: une || 'TPS', taux: x.taxePct, montant: x.taxes }]; }
    var cm = r.parMode.comptant, reel = !loc && mode !== 'comptant' ? tauxPour(Math.max(0, cm.total - e.comptant), x.paiement, x.terme) : null, exact = this.pdsf && !this.pdsfApprox && this.transport;
    return { genre: mode === 'comptant' ? 'comptant' : (loc ? 'location' : 'financement'), date: ajd(), expire: s.expire, livraison: e.date, concession: this.concessionLegale || {}, fraisTexte: s.fraisTexte || '', acompteMode: s.acompteMode || '', commission: mode !== 'comptant' && !!s.commission,
      client: { nom: o.client, adresse: s.adresse, ville: s.ville, prov: s.prov, cp: s.cp, telephone: o.telephone, courriel: s.courriel }, co: s.avecCo ? { nom: s.coNom || '', adresse: s.coAdresse || s.adresse, ville: s.coAdresse ? '' : s.ville, prov: s.coAdresse ? '' : s.prov, cp: s.coAdresse ? '' : s.cp, telephone: s.coTel, courriel: s.coCourriel } : null, vendeur: { nom: s.conseiller, permis: s.permis },
      veh: { annee: v.annee, marque: v.marque, modele: v.modele, version: v.version, vin: v.bati ? '' : v.vin, stock: v.stock, couleur: s.couleur, carrosserie: s.carrosserie, moteur: v.moteur, etat: nombre(o.kmDemo) || /DEMO/i.test(v.statut || '') ? 'demo' : 'neuf', km: nombre(o.kmDemo) || nombre(v.km), kmMax: String(s.kmMax === undefined ? '' : s.kmMax).trim() === '' ? '' : nombre(s.kmMax), pdsf: exact ? this.pdsf : 0, prixBase: exact && e.augmentation ? c2(this.pdsf + e.augmentation) : 0, transport: exact ? this.transport : 0, options: exact && nombre(s.options) < this.pdsf ? nombre(s.options) : 0, optionsTexte: s.optionsTexte || '', photo: v.bati && s.couleur !== v.couleur ? '' : (imageVeh(v) || {}).url || '' },
      prix: loc ? { vehicule: e.prix, frais: e.frais, rabais: c2(e.rabaisConcession + x.avant), luxe: x.luxe, echange: e.echange, solde: e.solde, primes: c2(x.primes / (1 + tx)), gouv: c2(x.gouv / (1 + tx)), comptant: c2(e.comptant / (1 + tx)), acompte: ac, montant: x.montant, taxes: [] }
        : { vehicule: e.prix, frais: e.frais, rabais: c2(e.rabaisConcession + x.avant), luxe: x.luxe, echange: e.echange, solde: e.solde, primes: x.primes, gouv: x.gouv, avantTaxes: c2(x.avantTaxes), taxes: tl, total: x.total, comptant: cpt, acompte: ac, montant: c2(Math.max(0, x.total - cpt)) },
      accessoires: (o.accessoires || []).filter(function (q) { return nombre(q.prix); }).map(function (q) { return { nom: q.nom || 'Accessoire', en: accAnglais(q.nom), prix: nombre(q.prix) }; }),
      produits: o.produits.filter(function (q) { return nombre(q.prix); }).map(function (q) { return { nom: q.nom || 'Protection', prix: nombre(q.prix) }; }),
      fin: mode === 'comptant' ? null : { terme: x.terme, taux: x.taux, tauxCredit: reel, paiementAvant: x.paiementAvant || 0, taxes: loc ? x.taxes : 0, paiement: x.paiement, freqNom: o.freq !== 12 ? (o.freq === 52 ? { fr: 'par semaine', en: 'weekly' } : { fr: 'aux deux semaines', en: 'every two weeks' }) : null, paiementFreq: o.freq !== 12 ? parFrequence(x, o.freq) : 0, duLivraison: x.duLivraison || 0, km: loc ? e.km : 0, residuel: x.residuel || 0, cout: loc ? 0 : c2(x.interets + Math.max(0, x.total - cm.total)), total: x.cout },
      echanges: o.echanges.filter(function (y) { return nombre(y.valeur) || nombre(y.solde); }).map(function (y) { return { annee: y.annee, marque: y.marque, modele: y.modele, version: y.version, vin: y.vin, couleur: y.couleur, km: nombre(y.km), proprio: y.proprio, valeur: nombre(y.valeur), solde: nombre(y.solde), preteur: y.preteur, declare: y.declare }; }), conditions: s.conditions || '', faits: s.faits || '' };
  };
  Vue.prototype.pageOffre = function (el, r) {
    var self = this, o = this.o, e = r.e; if (!DOC()) { el.appendChild(h('div.dk-avis', 'Rechargez la page : le gabarit de l\'offre n\'est pas arrivé.')); return; } if (!e.prix) { el.appendChild(h('p.dk-vide', 'Le prix n\'est pas encore entré.')); return; }
    if (!this.concessionLegale || this.concessionDe !== this.cie) { this.concessionLegale = null; var pour = this.cie; if (this.concessionEnCours !== pour) { this.concessionEnCours = pour; A.get({ desking: 'offreVendeur', compagnie: pour }, { discret: true, secours: false, delai: 60000 }).then(function (d) { self.concessionEnCours = ''; if (self.detruit || self.cie !== pour) return; if (!d || !d.concession) throw new Error((d && d.erreur) || 'Identité de la concession pas reçue : déployez DeskingOffre.gs.'); self.concessionLegale = d.concession; self.concessionDe = pour; if (self.onglet === 'offre') self.calculer(); }).catch(function (x) { self.concessionEnCours = ''; if (!self.detruit && el.isConnected) { A.vider(el); el.appendChild(h('div.dk-avis', { text: A.erreurTexte ? A.erreurTexte(x) : x.message })); } }); } el.appendChild(A.chargeur ? A.chargeur('Offre') : h('p.dk-vide', 'Chargement…')); return; }
    var s = this.saisieOffre(), on = this.cie === 'HAWKS', ms = modesOffre(r), zM = h('div'), zD = h('div'), tm = null, memo = function (k, v) { if (A.memo && A.memo.ecrire) A.memo.ecrire(k, v); };
    var maj = function () { clearTimeout(tm); tm = setTimeout(apercu, 200); };
    var ch = function (obj, k, lib, op) { op = op || {}; var id = 'ofd-' + k + (op.n === undefined ? '' : op.n), i = h(op.lignes ? 'textarea.saisie' : 'input.saisie', op.lignes ? { id: id, rows: op.lignes, maxlength: 1200 } : { id: id, type: op.type || 'text', inputmode: op.num ? 'decimal' : 'text', autocomplete: 'off', placeholder: op.ex || '' }); i.value = obj[k] === undefined || obj[k] === null ? '' : obj[k]; i.addEventListener('input', function () { obj[k] = i.value; if (op.apres) op.apres(i.value); maj(); }); return h('div.champ' + (op.large ? '.dk-large' : ''), [h('label', { 'for': id, text: lib }), i]); };
    var choix = function (obj, k, lib, l) { var id = 'ofd-' + k, i = h('select.saisie', { id: id }, l.map(function (x) { return h('option', { value: x[0], text: x[1] }); })); i.value = obj[k] || ''; i.addEventListener('change', function () { obj[k] = i.value; maj(); }); return h('div.champ', [h('label', { 'for': id, text: lib }), i]); };
    var coche = function (k, lib, redess) { var i = h('input', { type: 'checkbox' }); i.checked = !!s[k]; i.addEventListener('change', function () { s[k] = i.checked; if (redess) self.calculer(); else maj(); }); return h('label.dk-coche', [i, h('span', { text: lib })]); };
    var mode = ms.indexOf(s.mode) >= 0 ? s.mode : (r.meilleur ? r.meilleur.mode : 'comptant'), g = function (l) { return h('div.dk-g3', l); };
    el.appendChild(h('section.dk-bloc', [h('h2', 'Offre à signer'), h('div.champ', [h('label', 'Façon de payer'), h('div.dk-puces', { role: 'group', 'aria-label': 'Façon de payer' }, ms.map(function (m) { return h('button', { type: 'button', 'aria-pressed': String(m === mode), text: GENRES[m] || NOMS[m], onclick: function () { s.mode = m; self.calculer(); } }); }))]), esp(),
      g([ch(o, 'client', 'Nom complet du client'), ch(o, 'telephone', 'Cellulaire'), ch(s, 'courriel', 'Courriel', { type: 'email' }), ch(s, 'adresse', 'Adresse'), ch(s, 'ville', 'Ville'), choix(s, 'prov', 'Province', PROVS.map(function (x) { return [x[0], x[1]]; })), ch(s, 'cp', 'Code postal'), choix(s, 'langue', 'Langue du client', [['fr', 'Français'], ['en', 'Anglais']])]), coche('avecCo', 'Un co-acheteur signe aussi', true), s.avecCo ? g([ch(s, 'coNom', 'Nom du co-acheteur'), ch(s, 'coTel', 'Son cellulaire'), ch(s, 'coCourriel', 'Son courriel', { type: 'email' }), ch(s, 'coAdresse', 'Son adresse complète, si différente')]) : null,
      h('h2', { style: { marginTop: '16px' }, text: 'Véhicule et conditions' }), g([ch(s, 'couleur', 'Couleur'), ch(s, 'carrosserie', 'Type de carrosserie', { ex: 'VUS, camionnette…' }), ch(s, 'kmMax', 'Km maximal à la livraison', { num: true }), ch(s, 'expire', 'Offre valable jusqu\'au', { type: 'date' }), ch(s, 'acompte', 'Acompte', { num: true, ex: '0' }), choix(s, 'acompteMode', 'Acompte payé par', [['', 'Choisir…'], ['carte de crédit', 'Carte de crédit'], ['carte de débit', 'Carte de débit'], ['chèque', 'Chèque'], ['virement', 'Virement']]), ch(s, 'conseiller', 'Conseiller', { apres: function (v) { memo('desk_conseiller', v); } }), ch(s, 'permis', on ? 'Son numéro OMVIC' : 'Son numéro de permis, s\'il y a lieu', { apres: function (v) { memo('desk_permis', v); } }), ch(s, 'options', 'PDSF total des options', { num: true, ex: '0' }), ch(s, 'optionsTexte', 'Options du véhicule')].concat(nombre(o.frais) ? [ch(s, 'fraisTexte', 'Détail des autres frais')] : [])),
      o.echanges.filter(function (y) { return nombre(y.valeur) || nombre(y.solde); }).map(function (y, i) { return h('div', [h('h2', { style: { marginTop: '16px' }, text: 'Échange : ' + ([y.annee, y.marque, y.modele].filter(Boolean).join(' ') || 'véhicule') }), g([ch(y, 'vin', 'NIV', { n: i }), ch(y, 'km', 'Kilométrage', { num: true, n: i }), ch(y, 'couleur', 'Couleur', { n: i + 'e' }), ch(y, 'proprio', 'Propriétaire, si autre que le client', { n: i })].concat(nombre(y.solde) ? [ch(y, 'preteur', 'Prêteur à rembourser', { n: i })] : []).concat([ch(y, 'declare', 'Accidents, réparations, usage déclarés', { n: i })]))]); }),
      h('div.dk-g2', { style: { marginTop: '12px' } }, [ch(s, 'conditions', 'Ce qui est promis au client', { lignes: 3 }), ch(s, 'faits', 'Ce que le client juge important', { lignes: 3 })]), mode !== 'comptant' && on ? coche('commission', 'La concession peut recevoir une commission du prêteur (initiales du client)') : null, zM]));
    var cl = this.concessionLegale; if (dirige() && (!cl.permis || !cl.telephone)) { var cx = { telephone: cl.telephone, permis: cl.permis }; el.appendChild(h('section.dk-bloc', [h('h2', { text: 'Compléter la fiche de la concession' }), h('div.dk-ligne', [ch(cx, 'telephone', 'Téléphone de la concession', { n: 'c' }), ch(cx, 'permis', on ? 'Numéro OMVIC de la concession' : 'Permis de commerçant', { n: 'c' }), h('button.btn', { type: 'button', text: 'Enregistrer', onclick: function () { A.post({ action: 'deskOffreConcession', compagnie: self.cie, telephone: cx.telephone, permis: cx.permis }, { secours: false, rejouer: false, delai: 60000 }).then(function (d) { if (!d || !d.ok) throw new Error((d && d.erreur) || 'Aucune réponse'); self.concessionLegale = d.concession; A.toast('Fiche enregistrée', 'ok'); self.calculer(); }).catch(function (x) { A.toast(A.erreurTexte ? A.erreurTexte(x) : x.message, 'erreur'); }); } })]), h('p.dk-aide', 'Imprimés sur toutes les offres.')])); }
    el.appendChild(zD); var zL = h('section.dk-bloc', { hidden: true }); el.appendChild(zL);
    var cadre = h('iframe', { title: 'Aperçu de l\'offre', style: { width: '100%', border: '0', background: '#fff', height: '1100px', display: 'block' } }); zD.appendChild(h('section.dk-bloc', [h('h2', 'Aperçu'), cadre]));
    cadre.addEventListener('load', function () { try { cadre.style.height = (cadre.contentDocument.body.scrollHeight + 30) + 'px'; } catch (x) {} });
    var apercu = function () {
      if (self.detruit || !zM.isConnected) return; var d = self.documentOffre(r), mq = DOC().manque(d), blo = mq.filter(function (x) { return x.bloque; }); A.vider(zM);
      if (d.prix.acompte > d.prix.comptant && d.genre === 'financement' || d.genre === 'location' && d.prix.acompte > e.comptant) blo.push({ texte: 'Acompte plus grand que le comptant : ajustez le comptant du client' }); if (!DOC().juste(d)) blo.push({ texte: 'Total du document différent du calcul : signalez-le' }); if (r.echu || r.aChoisir) blo.push({ texte: 'Version ou date à régler dans l\'onglet Concessionnaire' });
      if (blo.length) zM.appendChild(h('div.dk-avis', { style: { marginTop: '12px' }, text: 'Avant de faire signer : ' + blo.map(function (x) { return x.texte; }).join(', ') + '.' }));
      var dou = mq.filter(function (x) { return !x.bloque; }).map(function (x) { return x.texte; }); if (d.prix.acompte && (d.client.prov === 'QC' || self.cie === 'STM') && d.acompteMode !== 'carte de crédit') dou.push('Offre signée à distance au Québec : acompte par carte de crédit seulement, avant la livraison'); if (dou.length) zM.appendChild(h('p.dk-aide', { text: 'À noter : ' + dou.join('. ') + '.' }));
      var b = function (t, f, pr) { return h('button.btn' + (pr ? '.primaire' : ''), { type: 'button', text: t, disabled: blo.length ? 'disabled' : null, onclick: f }); };
      zM.appendChild(h('div.dk-puces', { style: { marginTop: '12px' } }, [b('Faire signer ici', function () { var w = window.open('', '_blank'); self.creerOffre(d).then(function (x) { self.presentee(); if (w) w.location = x.lien + '&ici=1'; else A.toast('Le navigateur a bloqué la page de signature.', 'erreur'); liste(); }, function () { if (w) w.close(); }); }, true), b('Envoyer par courriel', function () { self.envoyerOffre(d, 'courriel', liste); }), b('Envoyer par texto', function () { self.envoyerOffre(d, 'texto', liste); }), b('Imprimer', function () { var w = window.open('', '_blank'); self.creerOffre(d).then(function (x) { self.presentee(); if (!w) { A.toast('Le navigateur a bloqué la page à imprimer.', 'erreur'); return; } var q = clone(d); q.id = x.id; w.document.write(DOC().page(q, s.langue === 'en' && d.client.prov !== 'QC' && self.cie !== 'STM' ? 'en' : 'fr', {}, { papier: true }) + '<script>setTimeout(function(){print()},300)<\/script>'); w.document.close(); liste(); }, function () { if (w) w.close(); }); })]));
      zM.appendChild(h('p.dk-aide', { text: 'L\'offre engage la concession seulement quand la direction l\'a signée aussi. Chaque changement produit une nouvelle offre et annule l\'ancienne.' }));
      cadre.srcdoc = DOC().page(d, s.langue === 'en' ? 'en' : 'fr', {}, {});
    };
    var liste = function () { self.listeOffres(zL, function (x) { return x.vin === self.v.vin && norm(x.client) === norm(o.client); }, 'Offres de ce client'); };
    apercu(); if (o.client) liste(); if (A.photosD2c && A.photosD2c.image && !A.photosD2c.image(this.v.vin)) A.photosD2c.charger().then(function () { if (zM.isConnected && A.photosD2c.image(self.v.vin)) apercu(); }, function () {}); if (!s.optionsLues && this.montants()) { s.optionsLues = '1'; this.lireOptions(function () { if (self.onglet === 'offre' && zM.isConnected) self.calculer(); }); }
  };
  /* PDSF des options : ceux de la facture GM du véhicule (les mêmes que sur le collant de la vitre). Jamais le montant facturé. */
  Vue.prototype.lireOptions = function (fini) {
    var v = this.v, s = this.o.offre; if (v.bati) return; A.get({ factureManuf: v.vin }, { discret: true, secours: false, delai: 60000 }).then(function (d) { var f = d && d.factures && d.factures[0], t = 0, l = []; ((f && f.options) || []).forEach(function (x) { var n = Number(x.pdsf) || 0; if (n > 0) { t += n; l.push((x.description || x.code) + ' ' + arg(n)); } }); if (!t || s.vin !== v.vin || s.options || s.optionsTexte) return; s.options = String(t); s.optionsTexte = l.join(' ; ').slice(0, 1500); fini(); }, function () {});
  };
  Vue.prototype.creerOffre = function (d) {
    var self = this, s = this.o.offre, cle = JSON.stringify([d, s.langue, this.cie]); if (this.offreCle === cle && this.offreFaite) return Promise.resolve(this.offreFaite);
    /* Un enregistrement en cours (présentation) donne d'abord son numéro de dossier : l'offre s'y rattache. */
    return Promise.resolve(this.enSauve).then(function () { return A.post({ action: 'deskOffreCreer', compagnie: self.cie, transaction: self.id || '', remplace: s.id || '', langue: s.langue, doc: d }, { secours: false, rejouer: false, delai: 90000 }); }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.erreur) || 'Le script n\'est pas à jour : déployez DeskingOffre.gs.'); s.id = r.offre.id; self.offreCle = cle; self.parc().cleOffre = cleDe(self.o, self.v.vin); self.offreFaite = r.offre; self.suiviLu = 0; self.sauver('', '', { silence: true }); return r.offre; }).catch(function (x) { A.toast('Offre pas créée : ' + (A.erreurTexte ? A.erreurTexte(x) : x.message), 'erreur'); throw x; });
  };
  Vue.prototype.envoyerOffre = function (d, canal, fini, deja) {
    var self = this, txt = canal === 'texto', a = h('input.saisie', { type: txt ? 'tel' : 'email', id: 'ofd-a', value: txt ? (deja ? deja.telephone : d.client.telephone) || '' : (deja ? deja.courriel : d.client.courriel) || '' }), m = h('textarea.saisie', { id: 'ofd-msg', rows: 4, maxlength: 600, placeholder: 'Message habituel si vide' }), err = h('p.dk-etat.non', { role: 'alert' }), parti = false;
    A.modale({ titre: txt ? 'Envoyer l\'offre par texto' : 'Envoyer l\'offre par courriel', corps: h('div', [h('div.champ', [h('label', { 'for': 'ofd-a', text: txt ? 'Cellulaire du client' : 'Courriel du client' }), a]), esp(), h('div.champ', [h('label', { 'for': 'ofd-msg', text: 'Message (le lien est ajouté)' }), m]), err]), boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: 'Envoyer', classe: 'primaire', action: function (f) {
      if (parti) return; parti = true; err.textContent = 'Envoi…'; (deja ? Promise.resolve(deja) : self.creerOffre(d)).then(function (x) { return A.post({ action: 'deskOffreEnvoyer', id: x.id, canal: canal, telephone: txt ? a.value : '', courriel: txt ? '' : a.value, message: m.value }, { secours: false, rejouer: false, delai: 90000 }); }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.erreur) || 'Aucune réponse'); f(); A.toast(txt ? 'Texto envoyé' : 'Courriel envoyé', 'ok'); if (self.v) { self.suiviLu = 0; self.rafraichirSuivi(); } if (fini) fini(); }).catch(function (x) { parti = false; err.textContent = A.erreurTexte ? A.erreurTexte(x) : x.message; });
    } }] });
  };
  Vue.prototype.signerOffre = function (x, role, fini) {
    if (!A.tablette) { A.toast('Rechargez la page pour signer.', 'erreur'); return; } var t = null, nom = h('input.saisie', { type: 'text', id: 'ofd-nom', value: (A.session && A.session.nom) || '' }), pad = h('div.tablette'), err = h('p.dk-etat.non', { role: 'alert' }), parti = false;
    A.modale({ titre: role === 'vendeur' ? 'Signer pour la concession' : 'Signature du conseiller', corps: h('div', [h('p', { text: x.client + ', ' + x.vehicule + ', ' + x.id + (role === 'vendeur' ? '. Votre signature engage la concession aux conditions de l\'offre.' : '.') }), h('p', [h('a', { href: x.lien + '&ici=1', target: '_blank', rel: 'noopener', text: 'Relire l\'offre' })]), h('div.champ', [h('label', { 'for': 'ofd-nom', text: 'Nom du signataire' }), nom]), esp(), pad, h('button.btn.petit', { type: 'button', text: 'Effacer', onclick: function () { if (t) t.effacer(); } }), err]), boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: 'Signer', classe: 'primaire', action: function (f) {
      var img = t && t.image(); if (!img || !nom.value.trim()) { err.textContent = 'Écrivez votre nom et tracez votre signature.'; return; } if (parti) return; parti = true; err.textContent = 'Enregistrement…';
      A.post({ action: 'deskOffreSigner', id: x.id, role: role, nom: nom.value, image: img }, { secours: false, rejouer: false, delai: 120000 }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.erreur) || 'Aucune réponse'); f(); A.toast(r.offre.statut === 'acceptee' ? 'Signée par les deux parties' + (r.avis ? '. ' + r.avis : ', copie envoyée au client') : 'Signature enregistrée', r.avis ? 'erreur' : 'ok'); fini(); }).catch(function (q) { parti = false; err.textContent = A.erreurTexte ? A.erreurTexte(q) : q.message; });
    } }] }); setTimeout(function () { t = A.tablette(pad, {}); }, 60);
  };
  /* L'état de l'offre de cette transaction, dès qu'on lit la liste : les étapes avancent sans rien faire. */
  Vue.prototype.suivreOffre = function (l) {
    var id = this.v && (this.o.offre || {}).id, x = id && l.filter(function (y) { return y.id === id; })[0], a = this.suivi.offre; if (!x || a && a.id === x.id && a.statut === x.statut) return;
    this.suivi.offre = Object.assign({}, a && a.id === x.id ? a : {}, { id: x.id, statut: x.statut }); this.dessinerEtapes(this.r);
  };
  Vue.prototype.listeOffres = function (z, filtre, titre, plus) {
    var self = this, refaire = function () { self.listeOffres(z, filtre, titre, plus); };
    /* Le client signe dans une autre fenêtre : au retour sur cette page, la liste se relit toute seule. */
    z.luLe = Date.now(); if (!z.auRetour) { z.auRetour = function () { if (self.detruit || !z.isConnected) window.removeEventListener('focus', z.auRetour); else if (Date.now() - z.luLe > 4000) refaire(); }; window.addEventListener('focus', z.auRetour); }
    A.get({ desking: 'offres' }, { discret: true, secours: false, delai: 60000 }).then(function (d) {
      if (self.detruit || !z.isConnected) return; if (!d || !d.ok) throw new Error((d && d.erreur) || 'Liste illisible.'); var l = d.offres.filter(filtre); self.suivreOffre(d.offres); A.vider(z); z.hidden = !l.length; if (!l.length) return; z.appendChild(h('h2', { text: titre }));
      z.appendChild(h('ul.dk-idees', l.map(function (x) {
        var ouv = /^(creee|envoyee|vue)$/.test(x.statut), g = [], bt = function (t, f, pr) { g.push(h('button.btn.petit' + (pr ? '.primaire' : ''), { type: 'button', text: t, onclick: f })); }, ferme = function (action, q) { A.modale({ titre: q, corps: h('p', { text: x.client + ', ' + x.vehicule + ', ' + x.id }), boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: 'Confirmer', classe: 'primaire', action: function (f) { f(); A.post({ action: action, id: x.id }, { secours: false, rejouer: false, delai: 60000 }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.erreur) || 'Aucune réponse'); refaire(); }).catch(function (e) { A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); }); } }] }); };
        if (ouv || x.statut === 'signee') { if (x.compagnie === 'HAWKS' && !x.sigs.conseiller) bt('Signer, conseiller', function () { self.signerOffre(x, 'conseiller', refaire); }); if (d.dirige && !x.sigs.vendeur) bt('Signer pour la concession', function () { self.signerOffre(x, 'vendeur', refaire); }, x.statut === 'signee'); }
        if (ouv) { bt('Signer ici', function () { window.open(x.lien + '&ici=1', '_blank'); }); bt('Courriel', function () { self.envoyerOffre(null, 'courriel', refaire, x); }); bt('Texto', function () { self.envoyerOffre(null, 'texto', refaire, x); }); bt('Signée sur papier', function () { ferme('deskOffrePapier', 'L\'original signé est au dossier ?'); }); }
        if (!/^(retiree)$/.test(x.statut)) bt(ouv ? 'Copier le lien' : 'Voir', function () { if (ouv) A.copier(x.lien, 'Lien copié'); else window.open(x.lien + '&ici=1', '_blank'); }); if (ouv || x.statut === 'signee') bt('Retirer', function () { ferme('deskOffreRetirer', 'Retirer cette offre ?'); });
        if (plus) g = plus(x).concat(g); var der = x.journal[x.journal.length - 1]; return h('li', [h('div', [h('b', { text: x.client + ', ' + x.vehicule }), h('span.dk-etat' + (x.statut === 'acceptee' || x.statut === 'papier' ? '.ok' : (/refusee|expiree|retiree/.test(x.statut) ? '.non' : '')), { text: OFD_STATUTS[x.statut] || x.statut }), h('small', { text: [x.id, 'valable jusqu\'au ' + dateAffiche(x.expire), der ? der.quoi + ' le ' + dateAffiche(String(der.le).slice(0, 10)) : ''].filter(Boolean).join(' · ') })]), h('div.dk-gestes', g)]);
      })));
    }).catch(function (e) { if (!z.isConnected) return; A.vider(z); z.hidden = false; z.appendChild(h('div.dk-avis', { text: 'Offres : ' + (A.erreurTexte ? A.erreurTexte(e) : e.message) })); });
  };

  /* ---------------- Contrats signés (17 déc., Maxime : « une fois l'offre signée il doit y avoir un endroit pour les contrats signés ») ---------------- */
  Vue.prototype.pageContrats = function (el) {
    var self = this, zone = h('div'), q = h('input.saisie', { type: 'search', placeholder: 'Client, NIV, # stock, modèle, conseiller', 'aria-label': 'Chercher un contrat', value: this.motContrat || '' }), cie = this.cieContrat || '', data = null, gr = h('div.dk-puces', { role: 'group', 'aria-label': 'Concession' });
    var bloc = h('section.dk-bloc', [h('h2', 'Contrats signés'), h('div.dk-ligne', [h('div.champ', [q]), gr]), zone]); el.appendChild(bloc); zone.appendChild(A.chargeur ? A.chargeur('Contrats') : h('p.dk-aide', 'Lecture…'));
    var fichier = function (x, b) { b.disabled = true; A.get({ desking: 'offrePdf', id: x.id }, { discret: true, secours: false, delai: 120000 }).then(function (d) { b.disabled = false; if (!d || !d.ok) throw new Error((d && d.erreur) || 'Aucune réponse'); A.telechargerBase64(d.base64, d.nom, d.mime); }).catch(function (e) { b.disabled = false; A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); }); };
    var joindre = function (x) { var i = h('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png' }); i.addEventListener('change', function () { var f = i.files && i.files[0]; if (!f) return; if (f.size > 10000000) { A.toast('Fichier de plus de 10 Mo.', 'erreur'); return; } var l = new FileReader(); l.onload = function () { A.toast('Envoi du contrat…'); A.post({ action: 'deskOffreJoindre', id: x.id, mime: f.type, base64: String(l.result).split(',')[1] }, { secours: false, rejouer: false, delai: 180000 }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.erreur) || 'Aucune réponse'); A.toast('Contrat rangé', 'ok'); lire(); }).catch(function (e) { A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); }); }; l.readAsDataURL(f); }); i.click(); };
    var rangee = function (x) {
      var g = [], pdf = h('button.btn.petit' + (x.statut === 'acceptee' ? '.primaire' : ''), { type: 'button', text: x.statut === 'papier' ? 'Ouvrir la copie' : 'Télécharger le PDF' }); pdf.addEventListener('click', function () { fichier(x, pdf); });
      if (x.statut === 'signee') { if (x.compagnie === 'HAWKS' && !x.sigs.conseiller) g.push(h('button.btn.petit', { type: 'button', text: 'Signer, conseiller', onclick: function () { self.signerOffre(x, 'conseiller', lire); } })); if (data.dirige && !x.sigs.vendeur) g.push(h('button.btn.petit.primaire', { type: 'button', text: 'Signer pour la concession', onclick: function () { self.signerOffre(x, 'vendeur', lire); } })); }
      if (x.copie || x.statut !== 'papier') g.push(pdf); if (x.statut === 'papier') g.push(h('button.btn.petit' + (x.copie ? '' : '.primaire'), { type: 'button', text: x.copie ? 'Remplacer la copie' : 'Joindre le contrat numérisé', onclick: function () { joindre(x); } })); if (x.statut !== 'papier') g.push(h('button.btn.petit', { type: 'button', text: 'Voir', onclick: function () { window.open(x.lien + '&ici=1', '_blank'); } }));
      return h('li', [h('div', [h('b', { text: x.client + ', ' + x.vehicule }), h('span.dk-etat' + (x.statut === 'signee' ? '' : '.ok'), { text: x.statut === 'signee' ? 'Il manque la signature de la concession' : (x.statut === 'papier' ? (x.copie ? 'Papier, copie au dossier' : 'Papier, copie à joindre') : 'Signé par les deux') }), h('small', { text: ['Signé le ' + dateAffiche(String(x.signeLe).slice(0, 10)), (CIES[x.compagnie] || {}).nom, (GENRES[x.genre] || 'Financement') + (x.montant ? ', ' + arg(x.montant) : ''), x.stock ? '# ' + x.stock : '', 'NIV ' + x.vin, x.par, x.id].filter(Boolean).join(' · ') })]), h('div.dk-gestes', g)]);
    };
    var dessiner = function () {
      A.vider(zone); A.vider(gr); if (cies().length > 1) [['', 'Toutes']].concat(cies().map(function (c) { return [c, c === 'STM' ? 'Ste-Marie' : 'Hawkesbury']; })).forEach(function (x) { gr.appendChild(h('button', { type: 'button', 'aria-pressed': String(cie === x[0]), text: x[1], onclick: function () { self.cieContrat = cie = x[0]; dessiner(); } })); });
      var mots = norm(q.value).split(' ').filter(Boolean), l = data.contrats.filter(function (x) { if (cie && x.compagnie !== cie) return false; var t = norm([x.client, x.vehicule, x.vin, x.stock, x.par, x.id, x.telephone, x.courriel].join(' ')); return mots.every(function (m) { return t.indexOf(m) >= 0; }); });
      if (!l.length) { zone.appendChild(h('p.dk-vide', data.contrats.length ? 'Aucun contrat ne correspond.' : 'Aucun contrat signé pour l\'instant. Ils arrivent ici dès que le client signe.')); return; }
      var att = l.filter(function (x) { return x.statut === 'signee' || (x.statut === 'papier' && !x.copie); }), fin = l.filter(function (x) { return att.indexOf(x) < 0; });
      if (att.length) { zone.appendChild(h('h2', { style: { marginTop: '16px' }, text: 'À compléter (' + att.length + ')' })); zone.appendChild(h('ul.dk-idees', att.map(rangee))); } if (fin.length) { zone.appendChild(h('h2', { style: { marginTop: '16px' }, text: 'Complets (' + fin.length + ')' })); zone.appendChild(h('ul.dk-idees', fin.slice(0, 200).map(rangee))); }
    };
    var lire = function () { A.get({ desking: 'offreContrats' }, { discret: true, secours: false, delai: 90000 }).then(function (d) { if (self.detruit || !zone.isConnected) return; if (!d || !d.ok) throw new Error((d && d.erreur) || 'Liste illisible.'); data = d; dessiner(); }).catch(function (e) { if (!zone.isConnected) return; A.vider(zone); zone.appendChild(h('div.dk-avis', { text: 'Contrats : ' + (A.erreurTexte ? A.erreurTexte(e) : e.message) })); }); };
    q.addEventListener('input', function () { self.motContrat = q.value; if (data) dessiner(); }); lire();
  };

  /* ---------------- Étapes et suivi du client (17 déc., Maxime : « des étapes à suivre… répertorier où est rendu le client ») ----------------
     1. Transaction (concessionnaire) ; 2. Fenêtre du client ; 3. Offre à signer ; 4. Suivi. Terminer la 1 ouvre la 2 et la 3 ; on peut toujours la revoir.
     L'étape du client vit dans Desking.gs. L'envoi d'une offre et la signature l'avancent tout seuls. */
  var ETAPES = [['approche', 'En approche'], ['envoyee', 'Approche envoyée'], ['conclue', 'Approche conclue'], ['commercial', 'Directeur commercial'], ['vendu', 'Vendu']], NOM_ETAPE = { perdu: 'Perdu' }, RANG = { perdu: -1 };
  ETAPES.forEach(function (x, i) { NOM_ETAPE[x[0]] = x[1]; RANG[x[0]] = i; });
  /* Jours sans mouvement avant « À relancer ». */
  var PATIENCE = { approche: 3, envoyee: 2, conclue: 2, commercial: 3 };
  function suiviNeuf() { return { etape: 'approche', terminee: null, depuis: '', journal: [], offre: null }; }
  function joursDepuis(iso) { var t = new Date(iso).getTime(); return isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86400000)); }
  function ilYA(iso) { var j = joursDepuis(iso); return j < 1 ? 'aujourd\'hui' : (j === 1 ? 'depuis 1 jour' : 'depuis ' + j + ' jours'); }
  function jourHeure(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleString('fr-CA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); }
  function nomDe(c) { return String(c || '').split('@')[0].replace(/[._-]+/g, ' '); }
  function etatOffre(x) { if (!x) return null; return { creee: ['Offre préparée, pas envoyée', ''], envoyee: ['Offre envoyée, pas encore ouverte', ''], vue: ['Offre ouverte par le client', 'ok'], signee: ['Signée par le client', 'ok'], acceptee: ['Signée par les deux', 'ok'], papier: ['Signée sur papier', 'ok'], refusee: ['Refusée par le client', 'non'], expiree: ['Offre échue', 'non'] }[x.statut] || null; }
  function aRelancer(x) { if (x.etape === 'vendu' || x.etape === 'perdu') return ''; if (x.offre && x.offre.statut === 'refusee' && x.etape === 'envoyee') return 'Refusée : à revoir'; if (x.offre && x.offre.statut === 'expiree' && x.etape === 'envoyee') return 'Offre échue : à refaire'; if (x.statut === 'refusee') return 'Le directeur demande un changement'; return joursDepuis(x.depuis) >= PATIENCE[x.etape] ? 'À relancer, ' + joursDepuis(x.depuis) + ' jours sans mouvement' : ''; }

  Vue.prototype.finie = function () { return !!(this.v && this.suivi.terminee); };
  Vue.prototype.recevoirSuivi = function (d) { if (d.etape) this.suivi.etape = d.etape; if (d.suivi) { this.suivi.terminee = d.suivi.terminee || null; this.suivi.depuis = d.suivi.depuis || ''; this.suivi.journal = d.suivi.journal || []; } if (d.statut) this.statut = d.statut; };
  /* Ce qui empêche de terminer, et ce qu'on devrait regarder avant. */
  Vue.prototype.reste = function (r) {
    var o = this.o, b = [], n = [], e = r && r.e; if (!String(o.client || '').trim()) b.push('le nom du client'); if (!r || !e.prix) b.push('le prix'); if (r && r.echu) b.push('une date de livraison couverte par les programmes GM'); else if (r && r.aChoisir) b.push('la version du programme GM');
    if (r && e.prix && this.v.prixAffiche && e.prix - e.rabaisConcession > this.v.prixAffiche + 0.5) n.push('le prix dépasse celui du site');
    if (!String(o.telephone || '').trim()) n.push('aucun téléphone'); if (this.montants() && !nombre(o.cout)) n.push('coûtant inconnu'); if (o.echanges.some(function (x) { return !nombre(x.valeur); })) n.push('un échange sans valeur'); if (o.accessoires.concat(o.produits).some(function (x) { return !nombre(x.prix); })) n.push('un accessoire ou une protection sans prix'); if (this.statut === 'aapprouver') n.push('en attente du directeur'); if (this.statut === 'refusee') n.push('le directeur demande un changement');
    return { bloque: b, avis: n };
  };
  /* Quitter une transaction commencée : on offre de la garder. */
  Vue.prototype.quitter = function (vers) {
    var self = this, go = function () { self.v = null; self.remiseAZero(); self.onglet = vers; self.tout(); window.scrollTo(0, 0); }; if (!this.v || !String(this.o.client || '').trim() || JSON.stringify(this.o) === this.gardee) { go(); return; }
    A.modale({ titre: 'Garder les changements ?', corps: h('p', { text: this.o.client + ', ' + [this.v.annee, this.v.modele].join(' ') + ' : les derniers changements ne sont pas sauvegardés.' }), boutons: [{ texte: 'Quitter sans garder', action: function (f) { f(); go(); } }, { texte: 'Sauvegarder et quitter', classe: 'primaire', action: function (f) { f(); Promise.resolve(self.sauver('', '', { silence: true })).then(function (ok) { if (ok) go(); }); } }] });
  };
  /* Les chiffres qui changent ce que voit le client. */
  function cleDe(o, vin) { return JSON.stringify([vin, o.prix, o.augmentation, o.rabaisConcession, o.frais, o.comptant, o.prov, o.luxe, o.luxeMain, o.terme, o.termeLoc, o.km, o.date, o.accResid, o.kmDemo, (o.accessoires || []).map(function (x) { return [x.nom, x.prix]; }), (o.produits || []).map(function (x) { return [x.nom, x.prix]; }), (o.echanges || []).map(function (x) { return [x.vin, x.valeur, x.solde]; }), o.conds, o.retires, o.ligneId]); }
  Vue.prototype.crayonPresente = function () { return this.versions.filter(function (y) { return y.presente; }).pop() || null; };
  /* Vrai si les chiffres ne sont plus ceux montrés au client. Sans crayon gardé (dossiers d'avant), on ne sait pas : faux. */
  Vue.prototype.change = function () { var y = this.crayonPresente(); return !!(this.finie() && y && y.cle !== cleDe(this.o, this.v.vin)); };
  /* Un crayon : la proposition telle que montrée, pour y revenir (comme l'historique des « pencils » de Tekion ou Desk-It). */
  Vue.prototype.garderCrayon = function (presente) {
    var r = this.r, m = r && (r.meilleur || r.parMode.comptant); if (!m) return; if (this.versions.length >= 8) this.versions.shift();
    this.versions.push({ vin: this.v.vin, vehicule: [this.v.annee, this.v.modele, this.v.version].filter(Boolean).join(' '), paiement: m.paiement || 0, resume: m.nom + (m.terme ? ', ' + m.terme + ' mois' : '') + ', prix ' + arg(r.e.prix - r.e.rabaisConcession) + (r.e.comptant ? ', comptant ' + arg(r.e.comptant) : ''), o: clone(this.o), le: new Date().toISOString(), presente: !!presente, cle: cleDe(this.o, this.v.vin) });
  };
  /* Présenter : garde le crayon, ouvre la fenêtre du client (ou l'offre). Le calcul reste toujours modifiable. */
  Vue.prototype.presenter = function (vers) {
    var self = this, m = this.reste(this.r), go = function () { if (vers === 'client') { self.fluide(function () { self.onglet = vers; self.calculer(); }); return; } self.onglet = vers; self.calculer(); window.scrollTo(0, 0); }; if (m.bloque.length) { A.toast('Il manque : ' + m.bloque.join(', ') + '.', 'erreur'); return; }
    var neuf = !this.finie() || this.change(); if (!neuf && this.id && JSON.stringify(this.o) === this.gardee) { go(); return; } if (neuf) this.garderCrayon(true);
    /* Sans attendre le serveur (environ 10 s) : la fenêtre s'ouvre tout de suite, l'enregistrement suit. En cas d'échec, on le dit. */
    var avant = this.suivi.terminee; if (neuf) this.suivi.terminee = { le: new Date().toISOString(), par: (A.session && A.session.courriel) || '' }; go();
    Promise.resolve(this.sauver('', '', { terminer: neuf, silence: true })).then(function (ok) { if (!ok) { if (neuf) self.suivi.terminee = avant; if (!self.detruit) self.calculer(); return; } if (!self.detruit && self.v) self.dessinerEtapes(self.r); });
  };
  /* Une offre faite sans transaction sauvée : on reconstruit le calcul à partir de l'offre, puis on garde le dossier. */
  Vue.prototype.ouvrirOffre = function (x) {
    var self = this; A.toast('Ouverture de l\'offre ' + x.id + '…');
    return A.get({ desking: 'offreDoc', id: x.id }, { secours: false, delai: 60000 }).then(function (d) { if (!d || !d.ok) throw new Error((d && d.erreur) || 'Offre illisible.'); return Promise.all([A.neufs.charger(), charger()]).then(function (t) { self.neufs = t[0]; self.P = t[1]; return d; }); }).then(function (d) {
      var q = d.doc, v = q.veh || {}, p = q.prix || {}, f = q.fin || {}, cl = q.client || {}, loc = q.genre === 'location', cie = d.offre.compagnie;
      if (CIES[cie] && cie !== self.cie) { self.cie = cie; self.chargerProgs(); } self.v = null; self.remiseAZero();
      self.prendre(v.vin, true, { vin: v.vin, compagnie: cie, annee: v.annee, marque: v.marque, modele: v.modele, version: v.version, couleur: v.couleur, stock: v.stock, moteur: v.moteur, prix: p.vehicule, pdsfF: v.pdsf || 0, transportF: v.transport || 0, pdsfBaseF: 0, approxF: !v.pdsf });
      if (!self.v) throw new Error('Véhicule introuvable : ' + v.vin + '.'); self.hausseAPoser = false;
      var o = self.o, prov = TAXES[cl.prov] !== undefined ? cl.prov : o.prov, acc = (q.accessoires || []).map(function (a) { return { nom: a.nom, prix: String(a.prix), cout: '' }; }), sa = acc.reduce(function (s, a) { return s + nombre(a.prix); }, 0), hz = nombre(o.augmentation), c2 = function (n) { return String(Math.round(n * 100) / 100); };
      Object.assign(o, { client: cl.nom || d.offre.client, telephone: cl.telephone || '', prix: c2((p.vehicule || 0) - hz), augmentation: hz ? String(hz) : '0', rabaisConcession: '', frais: (p.frais || 0) - sa > 0.01 ? c2(p.frais - sa) : '', accessoires: acc, produits: (q.produits || []).map(function (a) { return { nom: a.nom, prix: String(a.prix), cout: '' }; }), prov: prov, date: q.livraison || ajd(),
        echanges: (q.echanges || []).map(function (y) { return { annee: y.annee, marque: y.marque, modele: y.modele, version: y.version, vin: y.vin, couleur: y.couleur, km: y.km ? String(y.km) : '', valeur: y.valeur ? String(y.valeur) : '', solde: y.solde ? String(y.solde) : '', proprio: y.proprio, preteur: y.preteur, declare: y.declare, evalue: 0, etat: 'faite' }; }),
        comptant: loc ? (p.comptant ? c2(p.comptant * (1 + TAXES[prov] / 100)) : '') : (q.genre === 'comptant' ? (p.comptant > p.acompte ? c2(p.comptant) : '') : (p.comptant ? c2(p.comptant) : '')) });
      if (loc) { if (f.terme) o.termeLoc = f.terme; if (f.km) o.km = f.km; } else if (f.terme) o.terme = f.terme; if (f.freqNom) o.freq = /semaine\b/.test(f.freqNom.fr) && !/deux/.test(f.freqNom.fr) ? 52 : 26;
      var co = q.co || null; o.offre = { vin: v.vin, id: x.id, adresse: cl.adresse || '', ville: cl.ville || '', prov: cl.prov || prov, cp: cl.cp || '', courriel: cl.courriel || '', couleur: v.couleur || '', carrosserie: v.carrosserie || '', kmMax: v.kmMax === '' || v.kmMax === undefined ? '' : String(v.kmMax), expire: q.expire, acompte: p.acompte ? String(p.acompte) : '', acompteMode: q.acompteMode || '', conseiller: (q.vendeur || {}).nom || '', permis: (q.vendeur || {}).permis || '', options: v.options ? String(v.options) : '', optionsTexte: v.optionsTexte || '', optionsLues: '1', fraisTexte: q.fraisTexte || '', langue: d.offre.langue || 'fr', commission: !!q.commission, conditions: q.conditions || '', faits: q.faits || '', avecCo: !!(co && co.nom), coNom: co ? co.nom : '', coTel: co ? co.telephone : '', coCourriel: co ? co.courriel : '' };
      if (q.genre === 'comptant' || loc) o.offre.mode = q.genre;
      /* Le rabais de la concession : le rabais total de l'offre moins les rabais GM que le calcul retrouve. */
      self.calculer(); var r = self.r, mode = q.genre === 'comptant' ? 'comptant' : (loc ? 'location' : (r.meilleur ? r.meilleur.mode : 'gm')), y = r.parMode[mode], rc = Math.round(((p.rabais || 0) - (y ? y.avant : 0)) * 100) / 100; if (rc > 0.5) o.rabaisConcession = String(rc);
      self.calculer(); y = self.r.parMode[mode]; var att = loc ? p.montant : p.total, ecart = y && att ? (loc ? y.montant : y.total) - att : 0;
      self.suivi = suiviNeuf(); self.suivi.offre = { id: x.id, statut: d.offre.statut }; self.versions = []; self.garderCrayon(true); self.onglet = 'transaction';
      return Promise.resolve(self.sauver('', '', { silence: true, terminer: true, offre: x.id })).then(function (ok) { self.tout(); window.scrollTo(0, 0); if (!ok) return; A.toast(Math.abs(ecart) > 2 ? 'Offre reprise, mais le calcul d\'aujourd\'hui donne ' + arg(Math.abs(ecart), 2) + (ecart > 0 ? ' de plus' : ' de moins') + ' : vérifiez les rabais GM et le prix' : 'Offre reprise dans le calcul', Math.abs(ecart) > 2 ? 'erreur' : 'ok'); });
    }).catch(function (e) { A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); });
  };
  Vue.prototype.geste = function (q, muet) { if (!muet) A.toast('Enregistrement…'); return A.post(Object.assign({ action: 'deskingStatut' }, q), { secours: false, rejouer: false, delai: 60000 }).then(function (d) { if (!d || !d.ok) throw new Error((d && d.erreur) || 'Aucune réponse'); return d; }).catch(function (e) { A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); return null; }); };
  Vue.prototype.avancer = function (etape, note) { var self = this, av = clone(this.suivi), stt = this.statut; this.suivi.etape = etape; this.suivi.depuis = new Date().toISOString(); this.suivi.journal.push({ le: this.suivi.depuis, etape: etape, par: (A.session && A.session.courriel) || '', note: note || '' }); if (!this.detruit) this.calculer(); return this.geste({ geste: 'etape', id: this.id, etape: etape, note: note || '' }, true).then(function (d) { if (!d) { self.suivi = av; self.statut = stt; if (!self.detruit) self.calculer(); return; } self.recevoirSuivi(d); A.toast(self.o.client + ' : ' + NOM_ETAPE[etape] + (d.avis ? '. ' + d.avis : ''), /pas parti/.test(d.avis || '') ? 'erreur' : 'ok'); if (!self.detruit && self.onglet === 'etat') self.calculer(); return d; }); };
  /* L'offre montrée sur place compte comme envoyée. */
  Vue.prototype.presentee = function () { var self = this; if (!this.id || this.suivi.etape !== 'approche') return; this.geste({ geste: 'etape', id: this.id, etape: 'envoyee', note: 'Offre présentée sur place' }).then(function (d) { if (d) { self.recevoirSuivi(d); self.dessinerEtapes(self.r); } }); };
  Vue.prototype.rafraichirSuivi = function () {
    var self = this, id = this.id; if (!id || this.suiviLu && Date.now() - this.suiviLu < 8000) return; this.suiviLu = Date.now();
    this.lireSauvees({ id: id, leger: '' }).then(function (l) { var x = l[0]; if (!x || !x.etape || self.detruit || self.id !== id) return; var s = { etape: x.etape, terminee: x.terminee || null, depuis: x.depuis || '', journal: x.journal || [], offre: x.offre || null }, ch = JSON.stringify(s) !== JSON.stringify(self.suivi) || x.statut !== self.statut; self.suivi = s; self.statut = x.statut; if (ch && self.onglet === 'etat') self.calculer(); else if (ch) self.dessinerEtapes(self.r); }, function () {});
  };
  Vue.prototype.perdre = function (id, client, fini) { var self = this, i = h('input.saisie', { type: 'text', maxlength: 150, id: 'dk-raison', placeholder: 'ex. acheté ailleurs, paiement trop haut' }); A.modale({ titre: 'Marquer perdu', corps: h('div.champ', [h('label', { 'for': 'dk-raison', text: 'Pourquoi ' + client + ' n\'achète pas ?' }), i]), boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: 'Marquer perdu', classe: 'primaire', action: function (f) { f(); self.geste({ geste: 'etape', id: id, etape: 'perdu', note: i.value }).then(function (d) { if (d) fini(d); }); } }] }); };

  /* L'en-tête d'une transaction ouverte : le client, les quatre étapes, ce qui manque. */
  function nomCalcul() { return dirige() ? 'Calcul rapide' : 'Transaction'; }
  /* 27 déc. : un calcul sans client (ni nom, ni dossier). « Commencer une transaction » garde le calcul et demande le client. */
  Vue.prototype.calculLibre = function () { return !!this.v && !this.id && !String(this.o.client || '').trim(); };
  /* Passe à une étape en gardant d'abord ce qui a changé : plus besoin de « Sauvegarder » entre deux étapes. */
  Vue.prototype.passerA = function (x) {
    var self = this; if (this.enSauve) return; if (x === 'offre' || (this.id && !this.change())) { this.allerA(x); return; }
    Promise.resolve(this.sauver('', '', { silence: true })).then(function (ok) { if (ok && !self.detruit) self.allerA(x); });
  };
  Vue.prototype.dessinerEtapes = function (r) {
    var self = this, el = this.elEtapes, v = this.v, o = this.o, s = this.suivi, on = this.onglet, fini = this.finie(), cli = on === 'client' || on === 'offre'; A.vider(el); el.hidden = !v; if (!v) return;
    var m = this.reste(r), pret = !m.bloque.length, chg = this.change(), va = function (x) { return function () { if (x === 'client' || x === 'offre') self.presenter(x); else if (x === 'transaction' && self.onglet === 'client') self.fluide(function () { self.onglet = x; self.calculer(); }); else { self.onglet = x; self.calculer(); window.scrollTo(0, 0); } }; }, g = [], of = etatOffre(s.offre), libre = this.calculLibre();
    if (this.enSauve) g.push(h('span.dk-aide', { role: 'status', text: 'Enregistrement, quelques secondes…' }));
    if (libre && !cli) g.push(h('button.btn.primaire.dk-commencer', { type: 'button', text: 'Commencer une transaction ›', onclick: function () { self.ouvrirSaisie('Client', 'client'); } }));
    if (!cli && !libre) g.push(h('button.btn', { type: 'button', disabled: this.enSauve ? 'disabled' : null, text: 'Sauvegarder', onclick: function () { self.sauver(); } })); if (!cli && !libre && /^(negocier|programmes|etat)$/.test(this.onglet)) g.push(h('button.btn.primaire', { type: 'button', text: fini && !chg ? 'Fenêtre du client' : 'Présenter au client', disabled: !pret || this.enSauve ? 'disabled' : null, onclick: function () { self.presenter('client'); } }));
    var p = this.parc(), id = !!this.id, L = [['transaction', 'Transaction', 'Prix et accessoires', id && (fini || !!s.offre || this.signee()), true], ['offre', 'Offre au client', of ? of[0] : 'À envoyer ou à signer', this.signee(), pret], ['fi', 'Financement', this.finale() ? 'Contrat final signé' : 'Produits, crédit, signature', this.finale(), id], ['prepa', 'Préparation', p.prepa ? (this.aPoserDepuis().length ? 'Accessoire ajouté depuis' : 'Demande envoyée') : 'Accessoires et livraison', !!p.prepa && !this.aPoserDepuis().length, id], ['gm', 'Inscription GM', p.gm ? (r && this.gmChange(r) ? 'Changée, à reconfirmer' : p.gm.inscrit ? 'Inscrite' : 'Confirmée, à inscrire') : 'À confirmer', !!(p.gm && p.gm.inscrit && !(r && this.gmChange(r))), id], ['reclam', 'Réclamations', 'Montants à recevoir', id && !!r && reclameFini(this, r), id]], ici = /^(negocier|programmes|client)$/.test(on) ? 'transaction' : on;
    if (on === 'client') L = L.slice(0, 3); if (!cli && id && on !== 'etat') g.unshift(h('button.btn.fantome', { type: 'button', text: 'Dossier du client', onclick: va('etat') }));
    el.appendChild(h('section.dk-tete' + (on === 'transaction' || on === 'client' ? '.simple' : ''), [h('div.dk-tete-haut', [h('div', [h('button.dk-lien', { type: 'button', text: libre ? '‹ Changer de véhicule' : '‹ Tous les clients', onclick: function () { self.quitter(libre ? 'transaction' : 'suivi'); } }), h('h2', { text: String(o.client || '').trim() || (libre ? nomCalcul() : 'Nouveau client') }), h('p', { text: [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ') + (v.stock ? ', # ' + v.stock : '') + (this.id && !cli && NOM_ETAPE[s.etape] ? ' · ' + NOM_ETAPE[s.etape] : '') })]), h('div.dk-gestes', g)]),
      libre ? h('p.dk-aide', 'Calcul sans client. Quand le client dit oui, commencez la transaction : tout le calcul est gardé.') : h('ol.dk-etapes' + (L.length < 6 ? '.trois' : ''), L.map(function (x, i) { return h('li', [h('button' + (x[3] ? '.fait' : ''), { type: 'button', disabled: x[4] ? null : 'disabled', 'aria-current': ici === x[0] ? 'step' : null, onclick: va(x[0]) }, [h('span.dk-num', { text: x[3] ? '✓' : String(i + 1) }), h('span', [h('b', { text: x[1] }), h('small', { text: x[2] })])])]); })),
      libre || cli ? null : this.suite(L, ici),
      !cli && !libre && (m.bloque.length || m.avis.length) ? h('p.dk-manque', [m.bloque.length ? h('b', { text: 'Pour sauvegarder, il manque ' + m.bloque.join(', ') + '. ' }) : null, m.avis.length ? h('span', { text: 'À vérifier : ' + m.avis.join(', ') + '.' }) : null]) : null, cli || libre ? null : this.ligneApprobation()]));
  };
  /* La suite : l'étape d'avant à gauche, la prochaine à droite. Sur le dossier, on reprend à la première étape pas faite. */
  Vue.prototype.suite = function (L, ici) {
    var self = this, i = L.map(function (x) { return x[0]; }).indexOf(ici), av = i > 0 ? L[i - 1] : null, ap = i >= 0 ? L[i + 1] : L.filter(function (x) { return !x[3]; })[0];
    if (!av && !ap) return null;
    return h('div.dk-suite', [av ? h('button.btn.fantome', { type: 'button', text: '‹ ' + av[1], disabled: this.enSauve ? 'disabled' : null, onclick: function () { self.passerA(av[0]); } }) : h('span'),
      ap ? h('button.btn.primaire', { type: 'button', text: (i >= 0 ? 'Suite : ' : 'Continuer : ') + ap[1] + ' ›', disabled: this.enSauve || !ap[4] ? 'disabled' : null, onclick: function () { self.passerA(ap[0]); } }) : null]);
  };
  Vue.prototype.ligneApprobation = function () {
    var self = this, st = this.statut, dec = function (s, note) { return self.geste({ id: self.id, statut: s, note: note || '' }).then(function (d) { if (d) { self.statut = s; self.calculer(); A.toast(STATUTS[s], 'ok'); } }); };
    if (st === 'aapprouver' && dirige()) return h('div.dk-appro', [h('span', { text: 'Le vendeur demande votre approbation.' }), h('button.btn.petit.primaire', { type: 'button', text: 'Approuver', onclick: function () { dec('approuvee'); } }), h('button.btn.petit', { type: 'button', text: 'À retravailler', onclick: function () { self.renvoyer(function (n) { dec('refusee', n); }); } })]);
    if (st === 'aapprouver') return h('div.dk-appro', [h('span', { text: 'En attente de l\'approbation du directeur.' })]); if (st === 'approuvee') return h('div.dk-appro', [h('span.dk-etat.ok', { text: 'Approuvée par la direction' })]);
    return !dirige() ? h('div.dk-appro', [h('button.btn.petit', { type: 'button', text: 'Demander l\'approbation du directeur', onclick: function () { self.sauver('aapprouver'); } })]) : null;
  };
  Vue.prototype.renvoyer = function (ok) { var i = h('input.saisie', { type: 'text', maxlength: 200, placeholder: 'Quoi changer ?', 'aria-label': 'Quoi changer' }); A.modale({ titre: 'Renvoyer au vendeur', corps: i, boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: 'Renvoyer', classe: 'primaire', action: function (f) { f(); ok(i.value); } }] }); };

  /* 25 déc. : un seul parcours. Où en est chaque étape de la vente (gardé dans o.parcours, avec le calcul). */
  Vue.prototype.parc = function () { return this.o.parcours || (this.o.parcours = {}); };
  Vue.prototype.signee = function () { var f = this.suivi.offre; return !!(f && /^(signee|acceptee|papier)$/.test(f.statut)) || RANG[this.suivi.etape] >= 2; };
  Vue.prototype.finale = function () { var f = this.suivi.offre, p = this.parc(); if (!f || !/^(acceptee|papier)$/.test(f.statut)) return false; return p.cleOffre ? p.cleOffre === cleDe(this.o, this.v.vin) : !this.change(); };
  /* Écrit une étape faite (ou l'enlève avec null) ; si la sauvegarde échoue, on revient à l'état d'avant. */
  Vue.prototype.marquer = function (k, val, message) {
    var self = this, p = this.parc(), avant = p[k]; if (val === null) delete p[k]; else p[k] = val; this.calculer();
    return Promise.resolve(this.sauver('', '', { silence: true })).then(function (ok) { if (!ok) { if (avant === undefined) delete p[k]; else p[k] = avant; } else if (message) A.toast(message, 'ok'); if (!self.detruit) self.calculer(); return !!ok; });
  };
  /* La transaction a changé après la demande au service ou après la confirmation : on le dit, on ne l'efface pas. */
  Vue.prototype.aPoserDepuis = function () { var f = this.parc().prepa, o = this.o; if (!f || !f.vu) return []; return (o.accessoires || []).map(function (z) { return z.nom; }).filter(function (n) { return n && f.vu.indexOf(n) < 0; }); };
  Vue.prototype.cleLivraison = function (r) { var d = this.donneesLivraison(r); return empreinte(enTexte(d.L.concat(d.inc))); };
  Vue.prototype.gmChange = function (r) { var g = this.parc().gm; return !!(g && g.le && (!this.finale() || (g.cle && g.cle !== this.cleLivraison(r)))); };
  function empreinte(t) { var n = 5381, i; for (i = 0; i < t.length; i++) n = ((n * 33) ^ t.charCodeAt(i)) >>> 0; return n.toString(36); }
  Vue.prototype.allerA = function (x) { if (x === 'offre' || x === 'client') { this.presenter(x); return; } this.onglet = x; this.calculer(); window.scrollTo(0, 0); };
  Vue.prototype.suivant = function (texte, vers, pret) { var self = this; return h('div.dk-gestes.dk-suivant', [h('button.btn' + (pret ? '.primaire' : ''), { type: 'button', text: 'Suivant : ' + texte + ' ›', onclick: function () { self.allerA(vers); } })]); };
  function moiNom() { return (A.session && (A.session.nom || A.session.courriel)) || ''; }
  function faitLe(x) { return x && x.le ? 'le ' + dateAffiche(String(x.le).slice(0, 10)) + (x.par ? ' par ' + x.par : '') : ''; }
  function coche(ok, texte, detail) { return h('div.dk-verif' + (ok ? '.ok' : ''), [h('span', { 'aria-hidden': 'true', text: ok ? '✓' : '!' }), h('span', [h('b', { text: texte }), detail ? h('small', { text: detail }) : null])]); }
  function champ(texte, el) { return h('div.champ', [h('label', { text: texte }), el]); }
  function aCopier(y) { return h('div.dk-pc-l', [h('span', { text: y[0] }), h('b', { text: y[1] || 'à inscrire' }), y[1] ? h('button.btn.petit.fantome', { type: 'button', text: 'Copier', 'aria-label': 'Copier ' + y[0], onclick: function () { A.copier(String(y[1]), 'Copié.'); } }) : h('span')]); }
  function enTexte(l) { return l.map(function (y) { return y[0] + ' : ' + y[1]; }).join('\n'); }

  /* 27 déc. : le dossier remis à l'extension (3.18 et plus), qui remplit la demande Dealertrack. La personne relit, tape NAS, naissance,
     emploi et revenus, puis soumet elle-même. Rien n'est gardé ni envoyé par ScanAutomax. */
  function extRemplit() { var m = /^(\d+)\.(\d+)/.exec(document.documentElement.getAttribute('data-amx-ext') || ''); return !!m && Number(m[1]) * 1000 + Number(m[2]) >= 3018; }
  Vue.prototype.dossierDealertrack = function (r) {
    var o = this.o, v = this.v, s = o.offre || {}, mode = this.modeChoisi(r), x = r.parMode[mode] || {}, e = r.e, nom = String(o.client || '').trim().split(/\s+/), z = (o.echanges || [])[0], ad = /^\s*(\d+[A-Za-z]?)[\s,]+(.+)$/.exec(s.adresse || ''), notes = [];
    if (e.frais) notes.push('Frais et accessoires avant taxes : ' + arg(e.frais, 2)); if (x.luxe) notes.push('Taxe de luxe : ' + arg(x.luxe, 2)); if ((o.echanges || []).length > 1) notes.push('Il y a ' + o.echanges.length + ' échanges : seul le premier est rempli');
    if (mode === 'location') notes.push('C\'est une location : la demande doit être un crédit-bail');
    return { client: { prenom: nom.length > 1 ? nom[0] : '', nom: nom.length > 1 ? nom.slice(1).join(' ') : nom[0] || '', telephone: o.telephone || '', courriel: s.courriel || '', cp: s.cp || '', ville: s.ville || '', noCivique: ad ? ad[1] : '', rue: ad ? ad[2] : '' },
      veh: { nom: [v.annee, v.marque, v.modele].filter(Boolean).join(' '), niv: v.bati ? '' : v.vin || '', stock: v.stock || '', km: nombre(o.kmDemo) || '', pdsf: e.pdsfTransport || 0 },
      fin: { prix: x.prixNet || 0, comptant: e.comptant || 0, rabaisApres: x.apres || 0, terme: x.terme || (mode === 'location' ? o.termeLoc : o.terme) || '', taux: x.taux || '', livraison: o.date || '' },
      echange: z ? { annee: z.annee || '', marque: z.marque || '', modele: z.modele || '', niv: z.vin || '', km: z.km || '', valeur: nombre(z.valeur), solde: nombre(z.solde) } : null,
      produits: o.produits.filter(function (y) { return y.nom && nombre(y.prix); }).map(function (y) { return { nom: y.nom, prix: nombre(y.prix) }; }), notes: notes };
  };
  Vue.prototype.versDealertrack = function (r) {
    var fini = false, w = window.open('', '_blank'), fin = function (ok) {
      if (fini) return; fini = true; window.removeEventListener('message', ec);
      if (!ok) { if (w) w.close(); A.toast('L\'extension Automax ne répond pas. Rechargez cette page et réessayez.', 'erreur'); return; }
      if (w) { w.opener = null; w.location = 'https://www.dealertrack.ca/default1.aspx'; } A.toast('Le dossier est prêt. Dans Dealertrack : Créer App, puis « Remplir cette page ».', 'ok');
    }, ec = function (ev) { if (ev.source === window && ev.origin === location.origin && ev.data && ev.data.type === 'amx:dealertrack-recu') fin(!!ev.data.ok); };
    window.addEventListener('message', ec); setTimeout(function () { fin(false); }, 3000);
    window.postMessage({ type: 'amx:dealertrack', dossier: this.dossierDealertrack(r) }, location.origin);
  };

  /* Étape 3 : les produits du financement, le crédit, puis la signature finale. */
  Vue.prototype.pageFi = function (el, r) {
    var self = this, o = this.o, v = this.v, voit = this.montants(), mode = this.modeChoisi(r), x = r.parMode[mode] || {}, p = this.parc(), cr = p.fi || {}, of = this.suivi.offre, fin = this.finale();
    var tot = h('b'), paie = h('b'), refaire = function (r2) { var y = (r2.parMode[mode] || {}), t = 0; o.produits.forEach(function (z) { t += nombre(z.prix); }); tot.textContent = arg(t); paie.textContent = mode === 'comptant' ? 'Comptant' : (y.paiement ? arg(y.paiement, 2) + ' par mois' : 'à calculer'); }; refaire(r);
    var ch = function (z, k, lib, opt) { var n = h('input.saisie', Object.assign({ type: 'text', value: z[k] || '', placeholder: lib, 'aria-label': lib }, opt || { inputmode: 'decimal' })); n.addEventListener('input', function () { z[k] = n.value; try { refaire(analyser(self.P, self.v, self.entrees())); } catch (e) {} self.aGarder = true; }); return n; };
    var ajoute = function (nom) { o.produits.push({ nom: nom === 'Autre' ? '' : nom, prix: '', cout: '' }); self.calculer(); };
    var fiche = [['Client', o.client || ''], ['Véhicule', [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ')], ['NIV', v.bati ? 'À commander' : v.vin || ''], ['# stock', v.stock || ''], ['Prix', arg(nombre(o.prix) || r.e.prix || 0)], ['Comptant', arg(nombre(o.comptant))], ['Durée', mode === 'comptant' ? '' : String(x.terme || o.terme || '') + ' mois'], ['Taux', x.taux !== undefined && x.taux !== null && mode !== 'comptant' ? String(x.taux).replace('.', ',') + ' %' : ''], ['Accessoires', (o.accessoires || []).filter(function (z) { return z.nom; }).map(function (z) { return z.nom + ' ' + arg(nombre(z.prix)); }).join(', ') || 'aucun'], ['Produits', o.produits.filter(function (z) { return z.nom; }).map(function (z) { return z.nom + ' ' + arg(nombre(z.prix)); }).join(', ') || 'aucun']].filter(function (y) { return y[1]; });
    var credit = function (etat, msg) { self.marquer('fi', { credit: etat, le: ajd(), par: moiNom() }, msg); };
    el.appendChild(h('div.dk-parcours', [
      h('section.dk-volet', [h('h3', '1. Produits et garanties'), h('p.dk-aide', 'Ajoutés au montant financé. Facultatifs pour le client.'),
        h('div', o.produits.map(function (z, i) { return h('div.dk-prod' + (voit ? '' : '.sans-cout'), [ch(z, 'nom', 'Produit', {}), ch(z, 'prix', 'Prix'), voit ? ch(z, 'cout', 'Coût') : null, h('button.btn.petit', { type: 'button', text: '×', 'aria-label': 'Enlever ' + (z.nom || 'ce produit'), onclick: function () { o.produits.splice(i, 1); self.calculer(); } })]); })),
        h('div.dk-puces', ['Garantie prolongée', 'Protection de remplacement', 'Pneus et jantes', 'Antirouille', 'Autre'].filter(function (n) { return n !== 'Protection de remplacement' || self.cie !== 'STM' || ajd() < '2027-01-01'; /* Québec : plus vendue par un concessionnaire (Maxime, 27 déc.) */ }).map(function (n) { return h('button.btn.petit', { type: 'button', text: '+ ' + n, onclick: function () { ajoute(n); } }); })),
        h('div.dk-totaux', [h('span', ['Produits : ', tot]), h('span', ['Paiement : ', paie])])]),
      mode === 'comptant' ? h('section.dk-volet', [h('h3', '2. Crédit'), h('p', 'Vente comptant : aucune demande de crédit.')]) : h('section.dk-volet', [h('h3', '2. Demande de crédit dans Dealertrack'), A.creditDt ? A.creditDt.bloc(this.cie || v.compagnie, o.client) : null, cr.credit ? coche(cr.credit === 'approuve', cr.credit === 'approuve' ? 'Crédit approuvé' : cr.credit === 'refuse' ? 'Crédit refusé' : 'Demande envoyée, réponse à venir', faitLe(cr)) : null,
        h('details.dk-bloc', [h('summary', 'La transaction à inscrire dans Dealertrack'), h('div.dk-pc', fiche.map(aCopier))]),
        h('p.dk-aide', 'Le numéro d\'assurance sociale et les revenus s\'inscrivent seulement dans Dealertrack, jamais ici.'),
        extRemplit() ? h('p.dk-aide', 'L\'extension remplit la demande. Vous relisez et vous soumettez vous-même.') : null,
        h('div.dk-gestes', [extRemplit() ? h('button.btn.primaire', { type: 'button', text: 'Remplir dans Dealertrack', onclick: function () { self.versDealertrack(analyser(self.P, self.v, self.entrees())); } }) : h('button.btn', { type: 'button', text: 'Copier la transaction et ouvrir Dealertrack', onclick: function () { A.copier(enTexte(fiche), 'Transaction copiée.'); window.open('https://www.dealertrack.ca/', '_blank', 'noopener'); } }),
          cr.credit ? null : h('button.btn', { type: 'button', text: 'Demande envoyée', onclick: function () { credit('envoye', 'Demande notée.'); } }), cr.credit === 'approuve' ? h('button.btn.fantome', { type: 'button', text: 'Annuler', onclick: function () { self.marquer('fi', null); } }) : h('button.btn', { type: 'button', text: 'Crédit approuvé', onclick: function () { credit('approuve', 'Crédit approuvé.'); } })])]),
      h('section.dk-volet', [h('h3', '3. Signature finale du client'),
        fin ? coche(true, 'Contrat final signé', 'Les chiffres signés sont ceux d\'aujourd\'hui.') : coche(false, of ? 'Les chiffres ont changé, ou la concession n\'a pas encore accepté' : 'Aucun contrat signé', 'Le client signe sur place, par courriel ou par texto.'),
        h('div.dk-gestes', [h('button.btn' + (fin ? '' : '.primaire'), { type: 'button', text: fin ? 'Voir le contrat' : 'Faire signer le contrat final', onclick: function () { self.presenter('offre'); } })])]),
      this.suivant('préparation du véhicule', 'prepa', fin)]));
  };

  /* Étape 4 : une seule demande au service, avec tout ce qui est vendu. */
  Vue.prototype.pagePrepa = function (el) {
    var self = this, o = this.o, v = this.v, fait = this.parc().prepa, POSE = /antirouille|pneu|jante|mag|vitre|teint|protection|graphène|ceramique|céramique|scotch|ppf|repérage|burinage|démarreur|alarme|tapis/i, PAPIER = /garantie|remplacement|assurance|gap/i, L = [];
    (o.accessoires || []).forEach(function (z) { if (z.nom) L.push({ nom: z.nom, on: true, de: 'accessoire' }); });
    (o.produits || []).forEach(function (z) { if (z.nom) L.push({ nom: z.nom, on: POSE.test(z.nom) && !PAPIER.test(z.nom), de: 'produit' }); });
    var W = [['lavage', 'Lavage et esthétique de livraison', true], ['inspection', 'Inspection avant livraison', true], ['photos', 'Photos', false]].map(function (w) { return { code: w[0], nom: w[1], on: w[2] }; });
    var ligne = function (z) { var c = h('input', { type: 'checkbox' }); c.checked = z.on; c.addEventListener('change', function () { z.on = c.checked; }); return h('label.dk-coche', [c, h('span', { text: z.nom })]); };
    var jour = h('input.saisie', { type: 'date', value: o.date || '', 'aria-label': 'Prêt pour le' }), note = h('textarea.saisie', { rows: 2, maxlength: 400, placeholder: 'Précision pour le service (facultatif)', 'aria-label': 'Précision pour le service' });
    var bouton = h('button.btn.primaire', { type: 'button', text: 'Envoyer au service' });
    bouton.addEventListener('click', function () {
      var poser = L.filter(function (z) { return z.on; }).map(function (z) { return z.nom; }), travaux = W.filter(function (z) { return z.on; }).map(function (z) { return z.code; }); if (poser.length) travaux.push('autre');
      if (v.bati) { A.toast('Unité à commander : remplacez-la d\'abord par le véhicule arrivé (Véhicule, Changer de véhicule).', 'erreur'); return; }
      if (!travaux.length) { A.toast('Cochez au moins un travail.', 'erreur'); return; }
      var autre = poser.length ? 'À installer : ' + poser.join(', ') : ''; if (autre.length > 300) autre = autre.slice(0, 297) + '…';
      bouton.disabled = true; bouton.textContent = 'Envoi…';
      A.post({ action: 'demandeCreer', type: 'livraison', vin: v.vin, travaux: travaux, autre: autre, notes: ['Véhicule vendu, à préparer pour la livraison.', jour.value ? 'Prêt pour le ' + dateAffiche(jour.value) + '.' : '', autre.length > 296 ? 'Liste complète : ' + poser.join(', ') : '', note.value.trim()].filter(Boolean).join(' ').slice(0, 1000) }).then(function (d) {
        if (!d || d.ok === false || d.refuse) throw new Error((d && d.erreur) || 'La demande n\'est pas partie.');
        return self.marquer('prepa', { le: ajd(), par: moiNom(), vu: (o.accessoires || []).map(function (z) { return z.nom; }).filter(Boolean), demande: (d.demande || {}).id || '', quoi: poser.concat(W.filter(function (z) { return z.on; }).map(function (z) { return z.nom; })) }, 'Demande envoyée au service.');
      }).catch(function (e) { bouton.disabled = false; bouton.textContent = 'Envoyer au service'; A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); });
    });
    el.appendChild(h('div.dk-parcours', [fait ? h('section.dk-volet', [h('h3', 'Préparation du véhicule'), coche(true, 'Demande envoyée au service', faitLe(fait) + (fait.demande ? ' · ' + fait.demande : '')), this.aPoserDepuis().length ? coche(false, 'Ajouté depuis la demande : ' + this.aPoserDepuis().join(', '), 'Le service ne le sait pas encore. Avisez-le, ou faites une autre demande.') : null, h('ul', (fait.quoi || []).map(function (t) { return h('li', { text: t }); })), h('p.dk-aide', 'Le service répond avec son bon de travail ; la suite se voit dans Service.'), h('div.dk-gestes', [h('button.btn.fantome', { type: 'button', text: 'Faire une autre demande', onclick: function () { self.marquer('prepa', null); } })])])
      : h('section.dk-volet', [h('h3', 'Préparation du véhicule'), !this.finale() ? coche(false, 'Le contrat final n\'est pas signé', 'Vous pouvez quand même envoyer la demande.') : null,
        h('h4', 'À installer'), L.length ? h('div.dk-coches', L.map(ligne)) : h('p.dk-aide', 'Aucun accessoire ni produit à installer.'), h('h4', 'À faire'), h('div.dk-coches', W.map(ligne)), h('div.dk-g2', [champ('Prêt pour le', jour), champ('Note', note)]), h('div.dk-gestes', [bouton])]),
      this.suivant('inscription GM', 'gm', !!fait)]));
  };

  /* Les renseignements de la livraison GM, pour l'inscription et les réclamations. */
  Vue.prototype.donneesLivraison = function (r) {
    var o = this.o, v = this.v, fl = this.flotte && o.parc, x = r.parMode[this.modeChoisi(r)] || {}, inc = [];
    if (fl) { var P = (parcCache.d || {}).parc || {}, k = calculParc(P, r.e.prix, r.e.rabaisConcession, o.parc); if (k.prime) inc.push([o.parc.type === 'base' ? 'Prime de base des parcs (CKG, lettre ' + P.lettre + ')' : 'Prime anticoncurrentielle' + (o.parc.nom ? ' (CA ' + o.parc.nom + ')' : ''), arg(k.prime)]); if (k.affaires) inc.push([k.nomAffaires, arg(k.affaires)]); }
    else (x.rabais || []).forEach(function (y) { if (y.montant) inc.push([y.nom, arg(y.montant)]); });
    return { flotte: !!fl, inc: inc, L: [['NIV', v.bati ? '' : v.vin || ''], ['# stock', v.stock || ''], ['Date de livraison', o.date || ''], ['Client', (fl ? o.parc.client : '') || o.client || ''], ['Type de livraison', fl ? 'Parc (flotte)' : 'Détail'], ['Vendeur', A.memo.lire('desk_conseiller', '') || (A.session && A.session.nom) || '']] };
  };

  /* Étape 5 : on vérifie et on confirme ICI ; GM ne reçoit rien tant que ce n'est pas inscrit chez GM. */
  Vue.prototype.pageGm = function (el, r) {
    var self = this, d = this.donneesLivraison(r), g = this.parc().gm || {}, manque = d.L.filter(function (y) { return !y[1]; }), fin = this.finale(), chg = this.gmChange(r), texte = enTexte(d.L.concat([['Incitatifs', d.inc.length ? '' : 'aucun']], d.inc));
    var tete = !g.le ? h('div', [h('p', 'Vérifiez une fois, puis confirmez.'), coche(fin, fin ? 'Contrat final signé' : 'Le contrat final n\'est pas signé'), coche(!manque.length, manque.length ? 'Il manque : ' + manque.map(function (y) { return y[0].toLowerCase(); }).join(', ') : 'Renseignements complets')])
      : h('div', [chg ? coche(false, 'La transaction a changé depuis la confirmation', !fin ? 'Faites signer le contrat final, puis confirmez de nouveau.' : g.inscrit ? 'Confirmez de nouveau, puis corrigez l\'inscription chez GM.' : 'Vérifiez, puis confirmez de nouveau.') : coche(true, 'Vente confirmée', faitLe(g)), coche(!!g.inscrit, g.inscrit ? 'Inscrite chez GM' : 'Pas encore inscrite chez GM', g.inscrit ? faitLe(g.inscrit) : 'L\'envoi automatique n\'est pas encore branché : tout est prêt à copier.')]);
    var b = !g.le || chg ? [h('button.btn.primaire', { type: 'button', text: chg ? 'Confirmer de nouveau' : 'Confirmer la vente', disabled: manque.length || !fin ? 'disabled' : null, onclick: function () { self.marquer('gm', { le: ajd(), par: moiNom(), cle: self.cleLivraison(r) }, 'Vente confirmée.'); } })]
      : g.inscrit ? [] : [h('button.btn.primaire', { type: 'button', text: 'Copier et ouvrir l\'outil de GM', onclick: function () { A.copier(texte, 'Tout est copié.'); window.open('https://owb.vsp.autopartners.net/', '_blank', 'noopener'); } }), h('button.btn', { type: 'button', text: 'C\'est inscrit chez GM', onclick: function () { self.marquer('gm', { le: g.le, par: g.par, cle: g.cle, inscrit: { le: ajd(), par: moiNom() } }, 'Inscription notée.'); } })];
    if (g.le) b.push(h('button.btn.fantome', { type: 'button', text: g.inscrit ? 'Annuler : pas encore inscrite' : 'Annuler la confirmation', onclick: function () { self.marquer('gm', g.inscrit ? { le: g.le, par: g.par, cle: g.cle } : null); } }));
    el.appendChild(h('div.dk-parcours', [h('section.dk-volet', [h('h3', 'Inscription de la vente chez GM'), tete, h('div.dk-gestes', b), h('div.dk-pc', [h('h4', 'La livraison'), h('div', d.L.map(aCopier)), h('h4', 'Les incitatifs demandés avec la livraison'), d.inc.length ? h('div', d.inc.map(aCopier)) : h('p.dk-aide', 'Aucun incitatif en argent dans ce calcul.')])]), this.suivant('réclamations', 'reclam', !!g.inscrit)]));
  };

  /* Étape 6 : ce que GM paie seul, ce qui part avec la livraison, ce qu'il faut réclamer à la main. */
  function commentReclamer(nom, flotte) {
    var n = String(nom);
    if (/\b(FC4|FC5|JSC)\b/.test(n)) return ['auto', 'Automatique', 'GM paie sans demande.'];
    if (flotte) return ['main', 'À réclamer à la main', 'GM Dealer Direct, demandes de remboursement des parcs.'];
    if (/\b(EVP|PCT)\b/.test(n)) return ['livraison', 'Avec l\'inscription', 'Souvent refusé, puis accepté environ 24 heures après.'];
    return ['livraison', 'Avec l\'inscription', 'Demandé à l\'étape des incitatifs ; à vérifier au premier paiement de GM.'];
  }
  Vue.prototype.pageReclam = function (el, r) {
    var self = this, d = this.donneesLivraison(r), p = this.parc(), fait = p.reclam || {}, inscrit = !!(p.gm && p.gm.inscrit), G = { main: [], livraison: [], auto: [] };
    d.inc.forEach(function (y) { var c = commentReclamer(y[0], d.flotte); G[c[0]].push([y, c]); });
    var une = function (z) { var y = z[0], c = z[1], f = fait[y[0]], ok = !!f || (c[0] !== 'main' && inscrit); return h('div.dk-recl' + (ok ? '.ok' : ''), [h('span', [h('b', { text: y[0] }), h('small', { text: c[2] })]), h('b', { text: y[1] }), c[0] !== 'main' ? h('span.dk-fait' + (ok ? '.ok' : ''), { text: inscrit ? (c[0] === 'auto' ? 'Rien à faire' : 'Demandé') : 'Après l\'inscription' })
      : h('button.btn.petit' + (f ? '.fantome' : ''), { type: 'button', text: f ? '✓ Réclamé ' + faitLe(f) : 'Marquer réclamé', onclick: function () { var n = Object.assign({}, fait); if (f) delete n[y[0]]; else n[y[0]] = { le: ajd(), par: moiNom() }; self.marquer('reclam', n); } })]); };
    el.appendChild(h('div.dk-parcours', [h('section.dk-volet', [h('h3', 'Réclamations à GM'), inscrit ? null : coche(false, 'La vente n\'est pas encore inscrite chez GM', 'Rien n\'est payé avant l\'inscription.'), !d.inc.length ? h('p', 'Aucun montant à réclamer dans ce calcul.') : null]
      .concat([['main', 'À réclamer à la main'], ['livraison', 'Demandés avec l\'inscription'], ['auto', 'Payés automatiquement']].filter(function (g) { return G[g[0]].length; }).map(function (g) { return h('div', [h('h4', { text: g[1] }), h('div', G[g[0]].map(une))]); }))
      .concat([h('div.dk-gestes', [G.main.length ? h('button.btn', { type: 'button', text: 'Ouvrir GM Dealer Direct', onclick: function () { window.open('https://www.gmdealerdirect.ca/', '_blank', 'noopener'); } }) : null, h('button.btn', { type: 'button', text: 'Suivre les paiements et les refus', onclick: function () { A.aller('comptabilite', '', {}); } })])]))]));
  };
  function reclameFini(vue, r) { var d; try { d = vue.donneesLivraison(r); } catch (e) { return false; } var p = vue.parc(), f = p.reclam || {}; return !!(p.gm && p.gm.inscrit) && d.inc.every(function (y) { return commentReclamer(y[0], d.flotte)[0] !== 'main' || f[y[0]]; }); }

  /* Historique : où est rendu ce client, et quoi faire ensuite. */
  Vue.prototype.pageEtat = function (el) {
    var self = this, s = this.suivi, rg = RANG[s.etape], fini = this.finie(), va = function (x) { return function () { self.onglet = x; self.calculer(); window.scrollTo(0, 0); }; }, av = function (e) { return function () { self.avancer(e); }; }, b = function (t, f, pr) { return h('button.btn' + (pr ? '.primaire' : ''), { type: 'button', text: t, onclick: f }); }, t = '', g = [], of = etatOffre(s.offre), quand = {};
    s.journal.forEach(function (j) { if (j.etape && !quand[j.etape]) quand[j.etape] = j.le; });
    if (s.etape === 'perdu') { t = 'Ce dossier est fermé.'; g = [b('Reprendre ce client', av('approche'), true)]; }
    else if (s.etape === 'vendu') { t = 'Vendu. Le contrat se trouve dans « Contrats signés ».'; g = [b('Voir les contrats signés', function () { self.quitter('contrats'); })]; }
    else if (!fini) { t = 'Les chiffres n\'ont pas encore été présentés au client.'; g = [b('Ouvrir le calcul', va('transaction'), true)]; }
    else if (rg === 0) { t = 'Les chiffres ont été présentés. Envoyez-lui l\'offre à signer.'; g = [b('Préparer l\'offre à signer', function () { self.presenter('offre'); }, true), b('Ouvrir le calcul', va('transaction')), b('Déjà envoyée autrement', av('envoyee'))]; }
    else if (rg === 1) { t = of ? of[0] + '. Le dossier passe à « Approche conclue » dès que le client signe.' : 'Le client réfléchit. Le dossier avance tout seul s\'il signe l\'offre.'; g = [b('Le client accepte', av('conclue'), true), b('Ouvrir le calcul', va('transaction')), b('Voir ou renvoyer l\'offre', function () { self.presenter('offre'); })]; }
    else if (rg === 2) { t = 'Le client a dit oui. Passez le dossier au directeur commercial pour le crédit, les protections et les contrats.'; g = [b('Passer au directeur commercial', av('commercial'), true), b('Voir l\'offre', va('offre'))]; }
    else { t = 'Le dossier est chez le directeur commercial. Marquez-le vendu quand tout est signé et approuvé.'; g = [b('Marquer vendu', av('vendu'), true), b('Voir l\'offre', va('offre'))]; }
    if (rg >= 0 && s.etape !== 'vendu') g.push(b('Perdu', function () { self.perdre(self.id, self.o.client, function (d) { self.recevoirSuivi(d); self.calculer(); }); }));
    el.appendChild(h('section.dk-bloc', [h('h2', 'Où est rendu le client'), h('ol.dk-piste', ETAPES.map(function (x, i) { return h('li' + (i < rg ? '.fait' : (i === rg ? '.ici' : '')), { 'aria-current': i === rg ? 'step' : null }, [h('b', { text: x[1] }), h('small', { text: i <= rg && quand[x[0]] ? dateAffiche(String(quand[x[0]]).slice(0, 10)) : '' })]); })), h('p.dk-suite', { text: t }), h('div.dk-gestes.dk-gauche', g)]));
    var c = h('select.saisie', { id: 'dk-corrige' }, ETAPES.map(function (x) { return h('option', { value: x[0], text: x[1], disabled: x[0] !== 'approche' && !fini ? 'disabled' : null }); })); if (rg >= 0) c.value = s.etape; c.addEventListener('change', function () { self.avancer(c.value, 'Étape corrigée à la main'); });
    el.appendChild(h('section.dk-bloc', [h('h2', 'Historique'), s.journal.length ? h('ul.dk-journal', s.journal.slice().reverse().map(function (j) { return h('li', [h('b', { text: j.note || NOM_ETAPE[j.etape] || '' }), h('small', { text: [jourHeure(j.le), j.par ? nomDe(j.par) : '', j.note ? NOM_ETAPE[j.etape] : ''].filter(Boolean).join(' · ') })]); })) : h('p.dk-aide', 'Rien encore.'), rg >= 0 ? h('div.champ.dk-corrige', [h('label', { 'for': 'dk-corrige', text: 'Corriger l\'étape' }), c]) : null]));
    this.rafraichirSuivi();
  };

  /* L'accueil du Desking : tous les clients, par étape. */
  Vue.prototype.pageSuivi = function (el) {
    var self = this, f = this.filtreSuivi = this.filtreSuivi || { mot: '', cie: '', par: '', vue: 'cours' }, zone = h('div'), data = null, q = h('input.saisie', { type: 'search', placeholder: 'Client, téléphone, véhicule, NIV', 'aria-label': 'Chercher un client', value: f.mot }), vues = h('div.dk-puces', { role: 'group', 'aria-label': 'Quoi voir' }), filtres = h('div.dk-ligne');
    el.appendChild(h('section.dk-filtres', [vues, filtres])); el.appendChild(zone); zone.appendChild(A.chargeur ? A.chargeur('Clients') : h('p.dk-aide', 'Lecture…'));
    var ouvrir = function (x) { A.vider(zone); zone.appendChild(A.chargeur ? A.chargeur(x.client) : h('p.dk-aide', 'Lecture…')); Promise.all([self.lireSauvees({ id: x.id, leger: '' }), A.neufs.charger().then(function (d) { self.neufs = d; })]).then(function (t) { var l = t[0]; if (!l[0]) throw new Error('Transaction introuvable.'); if (!self.detruit) self.chargerSauvee(l.filter(function (y) { return y.id === x.id; })[0] || l[0]); }).catch(function (e) { A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); if (!self.detruit && zone.isConnected) dessiner(); }); };
    var pousser = function (x, e, note) { var av = [x.etape, x.statut, x.depuis]; x.etape = e; x.depuis = new Date().toISOString(); if (zone.isConnected) dessiner(); return self.geste({ geste: 'etape', id: x.id, etape: e, note: note || '' }, true).then(function (d) { if (!d) { x.etape = av[0]; x.statut = av[1]; x.depuis = av[2]; } else { x.etape = d.etape; x.statut = d.statut; x.depuis = (d.suivi || {}).depuis || x.depuis; A.toast(x.client + ' : ' + NOM_ETAPE[e] + (d.avis ? '. ' + d.avis : ''), /pas parti/.test(d.avis || '') ? 'erreur' : 'ok'); } if (zone.isConnected) dessiner(); }); };
    var gestesDe = function (x) {
      var suite = { envoyee: ['conclue', 'Le client accepte'], conclue: ['commercial', 'Au directeur commercial'], commercial: ['vendu', 'Vendu'] }[x.etape], g = [];
      if (x.statut === 'aapprouver' && data.dirige) g.push(h('button.btn.petit.primaire', { type: 'button', text: 'Voir et approuver', onclick: function () { ouvrir(x); } })); else if (x.etape === 'approche') g.push(h('button.btn.petit' + (x.terminee ? '.primaire' : ''), { type: 'button', text: 'Ouvrir le calcul', onclick: function () { ouvrir(x); } })); else if (suite && x.terminee) g.push(h('button.btn.petit', { type: 'button', text: suite[1], onclick: function () { pousser(x, suite[0]); } })); else if (suite) g.push(h('button.btn.petit', { type: 'button', text: 'Ouvrir le calcul', onclick: function () { ouvrir(x); } })); else if (x.etape === 'perdu') g.push(h('button.btn.petit', { type: 'button', text: 'Reprendre', onclick: function () { pousser(x, 'approche'); } }));
      return g;
    };
    var carte = function (x) {
      var rg = RANG[x.etape], r = aRelancer(x), of = x.etape === 'vendu' ? null : etatOffre(x.offre), g = gestesDe(x);
      return h('li.dk-carte' + (r ? '.relance' : ''), [h('button.dk-lien', { type: 'button', text: x.client || 'Sans nom', onclick: function () { ouvrir(x); } }), h('p', { text: x.vehicule }), x.resume ? h('p.dk-aide', { text: x.resume }) : null, r ? h('span.dk-etat', { text: r }) : null, x.statut === 'aapprouver' ? h('span.dk-etat', { text: 'En attente du directeur' }) : null, x.etape === 'approche' ? h('span.dk-etat' + (x.terminee ? '.ok' : '.neutre'), { text: x.terminee ? 'Chiffres présentés' : 'Pas encore présentée' }) : (rg > 0 && rg < 4 && !x.terminee ? h('span.dk-etat.neutre', { text: 'Pas encore présentée' }) : null), of && !(r && /Refusée|échue/.test(r)) ? h('span.dk-etat' + (of[1] ? '.' + of[1] : '.neutre'), { text: of[0] }) : null,
        h('small', { text: [x.etape === 'vendu' || x.etape === 'perdu' ? dateAffiche(String(x.depuis || x.majLe).slice(0, 10)) : ilYA(x.depuis || x.majLe), x.parNom, cies().length > 1 ? (x.compagnie === 'STM' ? 'Ste-Marie' : 'Hawkesbury') : ''].filter(Boolean).join(' · ') }), x.etape === 'perdu' && x.note ? h('small', { text: x.note }) : null, g.length ? h('div.dk-gestes.dk-gauche', g) : null]);
    };
    /* Grosses lignes : un clic choisit le client et montre son résumé à droite ; un 2e clic (ou double-clic) ouvre le calcul. */
    var initiales = function (n) { var m = String(n || '').trim().split(/\s+/).filter(Boolean); return ((m[0] || '?').charAt(0) + (m.length > 1 ? m[m.length - 1].charAt(0) : '')).toUpperCase(); };
    var paieDe = function (x) { var m = /([\d\s  ]+,\d{2}\s?\$) par mois/.exec(x.resume || ''); return m ? m[1].trim() : ''; };
    var pilule = function (x) { var r = aRelancer(x); if (x.statut === 'aapprouver') return ['À approuver', 'ambre']; if (r) return [r, 'ambre']; if (x.etape === 'vendu') return ['Vendu', 'vert']; if (x.etape === 'perdu') return ['Perdu', '']; if (x.etape === 'approche') return [x.terminee ? 'Chiffres présentés' : 'Pas encore présentée', x.terminee ? 'bleu' : '']; return [NOM_ETAPE[x.etape] || '', 'bleu']; };
    var etroit = function () { return window.matchMedia && window.matchMedia('(max-width: 980px)').matches; };
    var vueLignes = function (l, vide) {
      var tri = l.slice().sort(function (a, b) { return ((aRelancer(b) || b.statut === 'aapprouver' ? 1 : 0) - (aRelancer(a) || a.statut === 'aapprouver' ? 1 : 0)) || String(b.majLe || b.depuis).localeCompare(String(a.majLe || a.depuis)); });
      if (!tri.length) { zone.appendChild(h('section.dk-bloc', [h('p.dk-vide', vide)])); return; }
      var max = f.plus ? 600 : 80, sel = tri.filter(function (x) { return x.id === f.sel; })[0] || tri[0], pan = h('aside.dk-pan', { 'aria-live': 'polite' }), boutons = [];
      var montrer = function (x) {
        sel = x; f.sel = x.id; boutons.forEach(function (b) { var oui = b._x === x; b.classList.toggle('choisi', oui); if (oui) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); A.vider(pan);
        var pl = pilule(x), paie = paieDe(x), g = gestesDe(x).map(function (b) { b.classList.remove('petit'); return b; });
        pan.appendChild(h('div', [h('h2', { text: x.client || 'Sans nom' }), h('span.dk-lc-sous', { text: [x.vehicule, x.telephone].filter(Boolean).join(' · ') })]));
        pan.appendChild(paie ? h('div.dk-pan-paie', [h('span', 'Dernier calcul'), h('b', { text: paie }), h('small', { text: 'par mois · ' + String(x.resume).replace(/,\s*[\d\s  ]+,\d{2}\s?\$ par mois/, '') })]) : (x.resume ? h('div.dk-pan-paie', [h('span', 'Dernier calcul'), h('small', { text: x.resume })]) : h('p.dk-aide', { style: { margin: '14px 0' }, text: 'Pas encore de calcul.' })));
        pan.appendChild(h('span.dk-pill' + (pl[1] ? '.' + pl[1] : ''), { text: pl[0] }));
        pan.appendChild(h('p.dk-aide', { style: { margin: '10px 0 0' }, text: [NOM_ETAPE[x.etape] || '', ilYA(x.depuis || x.majLe), x.parNom, cies().length > 1 ? (x.compagnie === 'STM' ? 'Ste-Marie' : 'Hawkesbury') : ''].filter(Boolean).join(' · ') }));
        if (x.etape === 'perdu' && x.note) pan.appendChild(h('p.dk-aide', { text: x.note }));
        var ouv = h('button.btn.primaire', { type: 'button', text: x.statut === 'aapprouver' && data.dirige ? 'Voir et approuver' : 'Ouvrir le calcul complet', onclick: function () { ouvrir(x); } });
        var blocDt = A.creditDt && A.creditDt.bloc ? A.creditDt.bloc(x.compagnie, x.client, x.majLe || x.depuis) : null;
      if (blocDt) pan.appendChild(blocDt);
      pan.appendChild(h('div.dk-pan-gestes', [ouv].concat(g.filter(function (b) { return !/^(Ouvrir le calcul|Voir et approuver)$/.test(b.textContent); }))));
      };
      var liste = h('div.dk-l2-liste', { role: 'list', 'aria-label': 'Clients' }, tri.slice(0, max).map(function (x) {
        var pl = pilule(x), paie = paieDe(x), b = h('button.dk-lc', { type: 'button', role: 'listitem', title: 'Cliquer pour voir ; double-clic pour ouvrir le calcul', onclick: function () { if (etroit() || sel === x && b.classList.contains('choisi')) ouvrir(x); else montrer(x); }, ondblclick: function () { ouvrir(x); } }, [
          h('span.dk-av', { 'aria-hidden': 'true', text: initiales(x.client) }),
          h('span', [h('span.dk-lc-nom', { text: x.client || 'Sans nom' }), h('span.dk-lc-sous', { text: [x.vehicule, NOM_ETAPE[x.etape], ilYA(x.depuis || x.majLe)].filter(Boolean).join(' · ') })]),
          h('span.dk-lc-droite', [creditDe(x), paie ? h('span.dk-lc-paie', [paie, h('small', ' / mois')]) : null, h('span.dk-pill' + (pl[1] ? '.' + pl[1] : ''), { text: pl[0] })])
        ]); b._x = x; boutons.push(b); return b;
      }));
      if (tri.length > max) liste.appendChild(h('div.dk-l2-plus', [h('button.btn', { type: 'button', text: 'Afficher les ' + (tri.length - max) + ' autres', onclick: function () { f.plus = true; dessiner(); } })]));
      zone.appendChild(h('div.dk-l2', [liste, pan])); montrer(sel);
    };
    var creditDe = function (x) { return A.creditDt ? A.creditDt.icone(x.compagnie, x.client, x.majLe || x.depuis) : null; };
    self.redessinerSuivi = function () { if (zone.isConnected && data) dessiner(); };
    var dessiner = function () {
      A.vider(zone); A.vider(vues); var mots = norm(f.mot).split(' ').filter(Boolean), base = data.transactions.filter(function (x) { if (f.cie && x.compagnie !== f.cie) return false; if (f.par && x.parNom !== f.par) return false; var t = norm([x.client, x.telephone, x.vehicule, x.vin, x.parNom, x.id].join(' ')), tel = String(x.telephone || '').replace(/\D/g, ''); return mots.every(function (m) { return t.indexOf(m) >= 0 || (/^\d{3,}$/.test(m) && tel.indexOf(m) >= 0); }); });
      var V = { cours: base.filter(function (x) { return x.etape !== 'perdu'; }), relance: base.filter(aRelancer), appro: base.filter(function (x) { return x.statut === 'aapprouver'; }), perdu: base.filter(function (x) { return x.etape === 'perdu'; }) };
      [['cours', 'Tous les clients', null], ['relance', 'À relancer', V.relance.length], ['appro', 'À approuver', V.appro.length], ['perdu', 'Perdus', V.perdu.length]].forEach(function (x) { vues.appendChild(h('button', { type: 'button', 'aria-pressed': String(f.vue === x[0]), text: x[1] + (x[2] === null ? '' : ' (' + x[2] + ')'), onclick: function () { f.vue = x[0]; dessiner(); } })); });
      var aff = h('div.dk-puces', { role: 'group', 'aria-label': 'Affichage' }, [['lignes', 'Clients'], ['colonnes', 'Par étape'], ['liste', 'Tableau']].map(function (x) { return h('button', { type: 'button', 'aria-pressed': String((f.aff || 'lignes') === x[0]), text: x[1], onclick: function () { f.aff = x[0]; dessiner(); } }); })); vues.appendChild(h('span', { style: { width: '12px' } })); vues.appendChild(aff);
      if (!data.transactions.length) { zone.appendChild(h('section.dk-bloc', [h('p.dk-vide', 'Aucun client encore. Commencez par un calcul.'), h('div', { style: { textAlign: 'center' } }, [h('button.btn.primaire', { type: 'button', text: 'Nouvelle transaction', onclick: function () { self.quitter('transaction'); } })])])); autres(); return; }
      var l = V[f.vue], mois = ajd().slice(0, 7); if (!f.aff || f.aff === 'lignes') { vueLignes(f.vue === 'cours' && !mots.length ? l.filter(function (x) { return x.etape !== 'vendu' || String(x.depuis || x.majLe).slice(0, 7) === mois; }) : l, f.vue === 'perdu' ? 'Aucun client perdu.' : 'Personne.'); autres(); return; } if (f.vue === 'perdu') { zone.appendChild(h('section.dk-bloc', [l.length ? h('ul.dk-colonne.dk-large', l.map(carte)) : h('p.dk-vide', 'Aucun client perdu.')])); return; }
      if (f.aff === 'liste') { var tri = l.slice().sort(function (a, b) { return ((aRelancer(b) ? 1 : 0) - (aRelancer(a) ? 1 : 0)) || String(b.majLe).localeCompare(String(a.majLe)); }); zone.appendChild(h('section.dk-bloc', [tri.length ? h('div.dk-defil', [h('table.dk-stock.dk-liste', [h('thead', [h('tr', ['Client et véhicule', 'Étape', 'Dernier crayon', 'Vendeur', 'Dernier mouvement'].map(function (t) { return h('th', t); }))]), h('tbody', tri.slice(0, 300).map(function (x) { var rr = aRelancer(x); return h('tr', { onclick: function () { ouvrir(x); } }, [h('td', [h('button.dk-lien', { type: 'button', text: x.client || 'Sans nom' }), h('small', { text: x.vehicule })]), h('td', [NOM_ETAPE[x.etape] || '', rr ? h('small.dk-etat', { text: rr }) : null, x.statut === 'aapprouver' ? h('small.dk-etat', { text: 'En attente du directeur' }) : null]), h('td', { text: x.resume || '' }), h('td', { text: x.parNom || '' }), h('td', { text: ilYA(x.depuis || x.majLe) })]); }))])]) : h('p.dk-vide', 'Personne.')])); autres(); return; }
      zone.appendChild(h('div.dk-tableau', ETAPES.map(function (e) {
        var c = l.filter(function (x) { return x.etape === e[0]; }); if (e[0] === 'vendu' && !mots.length) c = c.filter(function (x) { return String(x.depuis || x.majLe).slice(0, 7) === mois; });
        c.sort(function (a, b) { if (e[0] === 'vendu') return String(b.depuis).localeCompare(String(a.depuis)); var d = (aRelancer(b) ? 1 : 0) - (aRelancer(a) ? 1 : 0); return d || String(a.depuis).localeCompare(String(b.depuis)); });
        return h('section', { 'aria-label': e[1] }, [h('h3', [e[1], h('span', { text: String(c.length) })]), e[0] === 'vendu' ? h('p.dk-aide', mots.length ? 'Tous les mois' : 'Ce mois-ci') : null, c.length ? h('ul.dk-colonne', c.slice(0, 60).map(carte)) : h('p.dk-vide', 'Personne')]);
      }))); autres();
    };
    /* Les offres faites avant les étapes, sans transaction sauvée. */
    var autres = function () { var z = h('section.dk-bloc', { hidden: true, style: { marginTop: '14px' } }); zone.appendChild(z); self.listeOffres(z, function (x) { return !x.transaction && !/^(retiree|refusee)$/.test(x.statut); }, 'Offres à reprendre dans le calcul', function (x) { return [h('button.btn.petit.primaire', { type: 'button', text: 'Ouvrir dans le calcul', onclick: function () { self.ouvrirOffre(x); } })]; }); };
    this.lireSauvees().then(function (l) {
      if (self.detruit || !zone.isConnected) return; l.forEach(function (x) { if (!x.etape) x.etape = x.statut === 'vendue' ? 'vendu' : (x.statut === 'perdue' ? 'perdu' : 'approche'); if (!x.depuis) x.depuis = x.creeLe || x.majLe; }); data = { transactions: l, dirige: dirige() }; self.dircom = self.dircom || {}; filtres.appendChild(h('div.champ.dk-cherche', [q])); q.addEventListener('input', function () { f.mot = q.value; dessiner(); });
      var noms = l.map(function (x) { return x.parNom; }).filter(function (x, i, t) { return x && t.indexOf(x) === i; }).sort(), choix = function (k, lib, opts) { var s = h('select.saisie', { 'aria-label': lib }, opts.map(function (x) { return h('option', { value: x[0], text: x[1] }); })); s.value = f[k]; if (s.value !== f[k]) { f[k] = ''; s.value = ''; } s.addEventListener('change', function () { f[k] = s.value; dessiner(); }); filtres.appendChild(h('div.champ', [s])); };
      if (dirige()) filtres.appendChild(h('button.btn.petit', { type: 'button', text: 'Avis au directeur commercial', onclick: function () { self.reglerDirCom(); } }));
      if (cies().length > 1) choix('cie', 'Concession', [['', 'Toutes les concessions'], ['STM', 'Ste-Marie'], ['HAWKS', 'Hawkesbury']]); if (noms.length > 1) choix('par', 'Vendeur', [['', 'Tous les vendeurs']].concat(noms.map(function (n) { return [n, n]; }))); dessiner();
    }).catch(function (e) { if (!zone.isConnected) return; A.vider(zone); zone.appendChild(h('div.dk-avis', { text: A.erreurTexte ? A.erreurTexte(e) : e.message })); });
  };

  /* La direction choisit à qui part l'avis « Dossier pour vous » de chaque concession. Vide : aucun courriel. */
  Vue.prototype.reglerDirCom = function () {
    var self = this, champs = {}, err = h('p.dk-etat.non', { role: 'alert' }), parti = false;
    A.get({ desking: 'transactions', leger: 1, id: 'aucun' }, { secours: false, delai: 60000 }).then(function (d) {
      var dc = (d && d.dircom) || {}, l = cies().filter(function (c) { return dc[c] !== undefined; });
      A.modale({ titre: 'Avis au directeur commercial', corps: h('div', [h('p', { text: 'Quand un dossier passe à « Directeur commercial », un courriel part à cette adresse avec le client, le véhicule, la proposition et le lien du dossier. Jamais de coûts. Laissez vide pour ne rien envoyer.' })].concat(l.map(function (c) { var i = champs[c] = h('input.saisie', { type: 'email', id: 'dk-dc-' + c, value: dc[c] || '', placeholder: 'directeur@…' }); return h('div.champ', { style: { marginTop: '10px' } }, [h('label', { 'for': 'dk-dc-' + c, text: c === 'STM' ? 'Ste-Marie' : 'Hawkesbury' }), i]); })).concat([err])),
        boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: 'Enregistrer', classe: 'primaire', action: function (f) { if (parti) return; parti = true; err.textContent = 'Enregistrement…'; Promise.all(l.filter(function (c) { return champs[c].value.trim() !== (dc[c] || ''); }).map(function (c) { return A.post({ action: 'deskingStatut', geste: 'dircom', compagnie: c, courriel: champs[c].value }, { secours: false, rejouer: false, delai: 60000 }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.erreur) || 'Aucune réponse'); }); })).then(function () { f(); A.toast('Adresses enregistrées', 'ok'); }).catch(function (e) { parti = false; err.textContent = A.erreurTexte ? A.erreurTexte(e) : e.message; }); } }] });
    }).catch(function (e) { A.toast(A.erreurTexte ? A.erreurTexte(e) : e.message, 'erreur'); });
  };

  /* ===== Écran simple (v711) =====
     Un gros paiement, les façons de payer côte à côte, des curseurs et les rabais en cases. Le reste est replié.
     Aucun profit ni remise au concessionnaire dans le haut de l'écran : le client peut être à côté. */
  var CSS2 = [
    '.dk-s-barre { display: flex; flex-wrap: wrap; gap: 8px; } .dk-s-barre button { font: inherit; font-size: 14px; text-align: left; background: var(--carte, #fff); border: 1px solid var(--ligne, #dfe3e8); border-radius: 12px; padding: 8px 14px; cursor: pointer; max-width: 260px; min-height: 48px; } .dk-s-barre button:hover { border-color: #008840; } .dk-s-barre small { display: block; font-size: 12px; color: var(--encre-3, #4B5563); } .dk-s-barre b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .dk-s-barre button.manque { border-color: var(--ambre, #955F10); background: #FFF8EB; }',
    '.dk-s-hero { background: #141A1F; color: #fff; border-radius: 20px; overflow: hidden; position: relative; display: flex; align-items: center; } .dk-s-txt { padding: 24px 28px; position: relative; } .dk-s-hero img { position: absolute; right: 0; top: 0; width: 58%; height: 100%; object-fit: cover; opacity: .5; -webkit-mask-image: linear-gradient(to right, transparent, #000 75%); mask-image: linear-gradient(to right, transparent, #000 75%); }',
    '.dk-parcours { display: grid; gap: 14px; max-width: 900px; margin: 0 auto; } .dk-volet { background: var(--carte); border: 1px solid var(--ligne); border-radius: 12px; padding: 18px 20px; } .dk-volet h3 { font-size: 18px; margin: 0 0 10px; } .dk-volet h4 { font-size: 15px; margin: 16px 0 6px; } .dk-volet .dk-gestes { justify-content: flex-start; margin-top: 14px; } .dk-suivant { justify-content: flex-end; } .dk-suivant .btn { font-size: 16px; padding: 11px 20px; height: auto; } .dk-totaux { display: flex; gap: 24px; flex-wrap: wrap; margin-top: 14px; font-size: 16px; }',
    '.dk-verif { display: flex; gap: 10px; align-items: flex-start; margin: 8px 0; font-size: 15px; } .dk-verif > span:first-child { flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; background: var(--ambre-bg); color: var(--ambre); } .dk-verif.ok > span:first-child { background: var(--vert); color: #fff; } .dk-verif b, .dk-verif small { display: block; } .dk-verif small, .dk-recl small { color: var(--encre-3); font-size: 13.5px; font-weight: 400; } .dk-coches { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px 16px; font-size: 15px; }',
    '.dk-recl { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 14px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--ligne); font-size: 15px; } .dk-recl small { display: block; } .dk-fait { color: var(--encre-3); font-size: 13.5px; } .dk-fait.ok { color: var(--vert-fonce); font-weight: 600; } .dk-etapes.trois { grid-template-columns: repeat(3, minmax(0, 1fr)); } @media (min-width: 701px) and (max-width: 1250px) { .dk-etapes { grid-template-columns: repeat(3, minmax(0, 1fr)); } } @media (max-width: 700px) { .dk-etapes.trois { grid-template-columns: minmax(0, 1fr); } .dk-recl { grid-template-columns: minmax(0, 1fr) auto; } .dk-volet { padding: 14px; } }',
    '@media (max-width: 700px) { .dk-tete .dk-etapes { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; } .dk-tete .dk-etapes button { padding: 8px; gap: 7px; } .dk-tete .dk-etapes small { display: none; } }',
    '.dk-tete.simple { padding: 10px 16px; } .dk-tete.simple .dk-etapes { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-top: 8px; } .dk-tete.simple .dk-etapes button { padding: 4px 10px 4px 4px; border-color: transparent; background: none; gap: 7px; } .dk-tete.simple .dk-etapes small { display: none; } .dk-tete.simple .dk-etapes button[aria-current] { background: var(--vert-clair); } .dk-tete.simple p { display: none; } .dk-tete.simple .dk-manque { display: block; margin-top: 6px; font-size: 13.5px; } .dk-tete.simple .dk-gestes .btn.primaire { display: none; }',
    '@media (min-width: 1000px) { .dk-res.dk-s-deux { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); align-items: stretch; } .dk-s-deux > * { grid-column: 1 / -1; } .dk-s-deux > .dk-s-corps { display: contents; } .dk-s-deux .dk-s-barre, .dk-s-deux .dk-s-cartes, .dk-s-deux .dk-s-corps > * { grid-column: 1 / -1; order: 1; } .dk-s-deux .dk-s-corps > .dk-s-hero { grid-column: 1; order: 2; } .dk-s-deux > .dk-s-elev { grid-column: 2; order: 3; } .dk-s-deux .dk-s-corps > .dk-s-cartes { order: 4; } .dk-s-deux > .dk-s-plus { order: 5; } .dk-s-elev > .dk-bloc { height: 100%; box-sizing: border-box; } .dk-s-deux .dk-s-lev { grid-template-columns: 1fr; gap: 14px; } .dk-s-deux .dk-s-gros { font-size: clamp(44px, 5vw, 72px); } }',
    '.dk-s-mode { font-size: 15px; color: #C9D1D9; } .dk-s-gros { font-size: clamp(44px, 7.5vw, 76px); font-weight: 800; line-height: 1.02; letter-spacing: -.02em; margin: 6px 0 2px; white-space: nowrap; font-variant-numeric: tabular-nums; } .dk-s-par { font-size: 17px; color: #E6EAEE; } .dk-s-bon { display: inline-block; background: #0E5F35; color: #fff; border-radius: 10px; padding: 7px 12px; font-size: 14.5px; margin-top: 12px; } .dk-s-ph { margin: 10px 0 0; font-size: 14.5px; color: #C9D1D9; }',
    '.dk-s-gestes { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 18px; } .dk-s-gestes .btn { font-size: 16px; padding: 12px 20px; min-height: 48px; } .dk-s-freq { display: flex; flex-wrap: wrap; gap: 6px; } .dk-s-freq button { font: inherit; font-size: 13px; background: transparent; color: #E6EAEE; border: 1px solid #4B5563; border-radius: 9px; padding: 7px 11px; cursor: pointer; } .dk-s-freq button[aria-pressed="true"] { background: #fff; color: #141A1F; border-color: #fff; }',
    '.dk-s-cartes { display: grid; grid-template-columns: repeat(auto-fit, minmax(172px, 1fr)); gap: 12px; } .dk-s-carte { font: inherit; text-align: left; background: var(--carte, #fff); border: 2px solid var(--ligne, #dfe3e8); border-radius: 16px; padding: 14px 16px; cursor: pointer; display: flex; flex-direction: column; gap: 3px; min-height: 132px; color: inherit; } .dk-s-carte:hover { border-color: #9AA5B1; } .dk-s-carte.choisi { border-color: #008840; box-shadow: 0 0 0 1px #008840; } .dk-s-carte b { font-size: 26px; font-variant-numeric: tabular-nums; white-space: nowrap; } .dk-s-carte span { font-size: 13.5px; color: var(--encre-3, #4B5563); } .dk-s-carte .nom { font-size: 15px; font-weight: 600; color: inherit; } .dk-s-carte .badge2 { align-self: flex-start; background: var(--vert-clair, #E3F4EA); color: var(--vert-fonce, #00602D); font-weight: 600; font-size: 12.5px; border-radius: 8px; padding: 2px 8px; } .dk-s-carte:disabled { cursor: default; background: #F6F7F9; opacity: .8; }',
    '.dk-s-lev { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px 28px; } .dk-s-lev label { display: flex; justify-content: space-between; gap: 10px; font-size: 15px; font-weight: 600; margin-bottom: 6px; } .dk-s-lev output { font-size: 17px; font-variant-numeric: tabular-nums; } .dk-s-lev input[type=range] { width: 100%; height: 32px; accent-color: #008840; cursor: pointer; } .dk-s-lev .dk-puces button { min-height: 42px; min-width: 52px; font-size: 15px; }',
    '.dk-s-vise { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--ligne, #dfe3e8); font-size: 15px; } .dk-s-vise input.saisie { width: 110px; flex: 0 0 110px; font-size: 18px; } .dk-s-rep { display: flex; flex-wrap: wrap; gap: 8px; flex-basis: 100%; } .dk-s-rep:empty { display: none; }',
    '.dk-s-rab { list-style: none; margin: 10px 0 0; padding: 0; } .dk-s-rab li { display: grid; grid-template-columns: 26px minmax(0, 1fr) auto; gap: 10px; align-items: start; padding: 11px 0; border-top: 1px solid var(--ligne, #eceff2); font-size: 15px; } .dk-s-rab input { width: 20px; height: 20px; accent-color: #008840; margin: 1px 0 0; } .dk-s-rab small { display: block; font-size: 13px; color: var(--encre-3, #4B5563); } .dk-s-rab li.non { color: #5F6978; } .dk-s-rab li.non b { font-weight: 500; } .dk-s-rab .conflit { color: var(--ambre, #955F10); font-weight: 600; } .dk-s-rab .mont { font-variant-numeric: tabular-nums; font-weight: 700; white-space: nowrap; } .dk-s-h3 { font-size: 14px; margin: 18px 0 0; } .dk-s-tete { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 8px; } .dk-s-tete strong { font-size: 22px; color: var(--vert-fonce, #00602D); }',
    '.dk-s-elev:empty { display: none; } .dk-s-plus { display: grid; gap: 14px; } .dk-s-plus[hidden], .dk-s-elev[hidden] { display: none; } .dk-s-det > summary { cursor: pointer; font-weight: 600; font-size: 15px; padding: 12px 0; } .dk-s-det > div { display: grid; gap: 14px; } .dk-form details.dk-bloc, details.dk-bloc { scroll-margin-top: 185px; } .dk-s-fini { position: sticky; top: 60px; z-index: 6; padding: 10px 0; background: #F4F6F8; } .dk-s-fini .btn { width: 100%; min-height: 44px; } .dk-s-liens { display: flex; flex-wrap: wrap; gap: 8px; }',
    '@media (max-width: 760px) { .dk-s-hero img { width: 100%; opacity: .22; -webkit-mask-image: none; mask-image: none; } .dk-s-txt { padding: 18px; } .dk-s-gestes .btn { width: 100%; } .dk-s-barre { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .dk-s-barre button { max-width: none; min-width: 0; } .dk-s-barre button:first-child { grid-column: 1 / -1; } .dk-s-cartes { grid-template-columns: 1fr; } .dk-s-carte { min-height: 0; } .dk-s-rab li { grid-template-columns: 26px minmax(0, 1fr); } .dk-s-rab .mont { grid-column: 2; } }'
    ,'.dk-pc-c strong { font-weight: 650; } .dk-pc-c small { display: block; font-size: 14px; font-weight: 400; color: #4B5563; margin-top: 2px; } .dk-pc-c > b > span { white-space: nowrap; } .dk-pc-c > b { text-align: right; } .dk-pc-c.info { background: #F4F6F8; cursor: default; } .dk-pc-c[disabled] { opacity: 1; cursor: default; border-style: dashed; } .dk-pc-top { font-style: normal; font-size: 13px; font-weight: 700; background: #E3F4EA; color: #006B32; border-radius: 999px; padding: 2px 9px; margin-left: 8px; } .dk-pc-g { display: flex; gap: 6px; } .dk-pc-avis { background: #FFF4DC; color: #7A4A06; border-radius: 12px; padding: 10px 14px; } .dk-pc-ok { display: flex; gap: 10px; align-items: center; font-size: 15px; padding: 6px 0; }'
    ,'.dk-pc-haut .dk-s-mode, .dk-pc-haut .dk-s-par { color: #4B5563; }'
    ,'.dk-pc { display: grid; gap: 14px; } .dk-pc h3 { margin: 0 0 8px; font-size: 17px; } .dk-pc p { margin: 6px 0; font-size: 15px; } .dk-pc-haut, .dk-pc-b { background: #fff; border-radius: 16px; padding: 18px; } .dk-pc-haut { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: center; } .dk-pc-l { display: flex; gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid #E9EDF1; font-size: 15px; } .dk-pc-l span { flex: 1; min-width: 0; } .dk-pc-l.total { border: 0; font-size: 17px; } .dk-pc-c { display: flex; width: 100%; gap: 12px; justify-content: space-between; text-align: left; border: 2px solid #E1E6EB; background: #fff; border-radius: 12px; padding: 12px 14px; min-height: 48px; margin: 0 0 8px; font: inherit; font-size: 15px; cursor: pointer; } .dk-pc-c b { white-space: nowrap; } .dk-pc-c[aria-pressed="true"] { border-color: #008840; background: #EDF8F1; } .dk-pc-r { display: flex; gap: 8px; align-items: center; } .dk-pc-non { color: #955F10; } .dk-pc input.saisie { width: 100%; } @media (max-width: 760px) { .dk-pc-haut { grid-template-columns: 1fr; } }'
    ,'.dk-p-switch { display: inline-flex; margin-left: auto; align-items: center; background: #E9EDF1; border-radius: 12px; padding: 4px; } .dk-s-barre .dk-p-switch button { border: 0; background: none; border-radius: 9px; min-height: 40px; padding: 6px 16px; font-size: 15px; font-weight: 600; } .dk-s-barre .dk-p-switch button[aria-pressed="true"] { background: #fff; color: #00602D; box-shadow: 0 1px 3px rgba(0,0,0,.18); }',
    '.dk-p-etapes { list-style: none; margin: 0; padding: 0; background: var(--carte, #fff); border: 1px solid var(--ligne, #dfe3e8); border-radius: 18px; overflow: hidden; } .dk-p-etapes > li { padding: 16px 20px 16px 58px; position: relative; } .dk-p-etapes > li + li { border-top: 1px solid var(--ligne, #eceff2); } .dk-p-etapes > li:not(:last-child)::after { content: ""; position: absolute; left: 33px; top: 48px; bottom: -14px; width: 2px; background: #CFE6D8; z-index: 1; }',
    '.dk-p-ech { margin-top: 10px; } .dk-p-ech:empty { display: none; } .dk-g3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; align-items: end; margin-top: 8px; } .dk-eval-voile .modale { width: min(1200px, 96vw); max-width: 96vw; } .dk-eval-cadre { width: 100%; height: 72vh; border: 0; display: block; }',
    '.dk-p-tete { display: flex; align-items: center; gap: 10px; min-height: 30px; } .dk-p-tete h2 { font-size: 17px; margin: 0; } .dk-p-tete strong { margin-left: auto; font-size: 20px; font-variant-numeric: tabular-nums; white-space: nowrap; } .dk-p-tete .dk-p-mod { font-size: 13.5px; min-height: 30px; } .dk-p-num { position: absolute; left: 20px; width: 28px; height: 28px; border-radius: 50%; background: #008840; color: #fff; font-weight: 700; font-size: 14.5px; display: flex; align-items: center; justify-content: center; z-index: 2; }',
    '.dk-p-l { display: flex; justify-content: space-between; gap: 14px; font-size: 14.5px; color: var(--encre-3, #4B5563); padding: 3px 0; font-variant-numeric: tabular-nums; } .dk-p-l span:last-child { white-space: nowrap; } .dk-p-cur { margin: 10px 0 4px; } .dk-p-zone > .dk-bloc { border: 0; padding: 0; margin: 0; box-shadow: none; background: none; } .dk-p-zone .dk-s-tete { display: none; } .dk-p-zone .dk-s-gestes .btn { font-size: 14px; padding: 8px 14px; min-height: 40px; } .dk-p-zone .dk-s-rab { margin-top: 4px; } .dk-p-zone .dk-s-rab li { padding: 9px 0; }',
    '.dk-p-zone .dk-s-cartes { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 10px; } .dk-p-zone .dk-s-carte { min-height: 0; padding: 12px 14px; } .dk-p-zone .dk-s-carte b { font-size: 22px; } .dk-p-duree { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 14px 0 8px; font-size: 14.5px; } .dk-p-duree .dk-puces button { min-height: 40px; min-width: 46px; font-size: 15px; }',
    '.dk-p-cli .dk-p-mod, .dk-p-cli .dk-p-ech, .dk-p-cli .dk-p-cur, .dk-p-cli .dk-s-vise { display: none; } .dk-p-bas { display: none; } ::view-transition-old(root), ::view-transition-new(root) { animation-duration: .28s; }',
    '@media (min-width: 1000px) { .dk-res.dk-s-deux { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); } .dk-s-deux > .dk-s-elev { grid-column: 1; order: 2; } .dk-s-deux .dk-s-corps > .dk-s-hero { grid-column: 2; order: 3; align-self: start; position: sticky; top: 84px; } .dk-s-deux .dk-s-gros { font-size: clamp(38px, 4vw, 58px); } .dk-s-deux .dk-s-hero { flex-direction: column-reverse; align-items: stretch; } .dk-s-deux .dk-s-hero img { position: static; width: 100%; height: 210px; opacity: 1; -webkit-mask-image: linear-gradient(#000 70%, transparent); mask-image: linear-gradient(#000 70%, transparent); } .dk-s-deux .dk-s-hero:not(.sans) .dk-s-txt { padding-top: 6px; } }',
    '@media (max-width: 999px) { .dk-p-bas:not([hidden]) { display: flex; align-items: baseline; gap: 8px; position: sticky; bottom: 78px; z-index: 5; background: #141A1F; color: #E6EAEE; border-radius: 14px; padding: 10px 16px; font-size: 14px; margin-right: 64px; } .dk-p-bas b { font-size: 22px; color: #fff; font-variant-numeric: tabular-nums; white-space: nowrap; } }',
    '@media (max-width: 760px) { .dk-p-switch { grid-column: 1 / -1; margin: 0; } .dk-s-barre .dk-p-switch button { flex: 1; text-align: center; } .dk-p-etapes > li { padding: 14px 14px 14px 50px; } .dk-p-num { left: 13px; } .dk-p-etapes > li:not(:last-child)::after { left: 26px; } .dk-p-tete { flex-wrap: wrap; } .dk-p-tete strong { font-size: 18px; } }'
  ].join('\n');
  function css2() { if (document.getElementById('css-desking-s')) return; var s = document.createElement('style'); s.id = 'css-desking-s'; s.textContent = CSS2; document.head.appendChild(s); }

  /* Deux rabais que GM ne permet pas d'additionner. */
  function interdits(P, a, b) { return (P.exclusions || []).some(function (x) { return (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a); }); }

  Vue.prototype.modeChoisi = function (r) {
    var k = this.o.modeNeg, x = k && r.parMode[k]; if (x && x.possible !== false && (x.possible || k === 'comptant')) return k;
    return r.meilleur ? r.meilleur.mode : 'comptant';
  };
  /* Ouvre la colonne de saisie, sur le bon bloc. */
  Vue.prototype.ouvrirSaisie = function (titre, champ) {
    this.formOuvert = true; this.placer(); this.calculer(); var f = this.elForm, d = null;
    Array.prototype.forEach.call(f.querySelectorAll('details'), function (x) { var s = x.querySelector('summary'); if (titre && s && s.textContent.indexOf(titre) === 0) d = x; });
    if (d) d.open = true; (d || f).style.scrollMarginTop = '96px'; (d || f).scrollIntoView({ block: 'start', behavior: 'smooth' });
    var i = champ && document.getElementById('dk-' + champ); if (i) i.focus({ preventScroll: true });
  };
  function pastille(titre, valeur, manque, clic) { return h('button' + (manque ? '.manque' : ''), { type: 'button', onclick: clic }, [h('small', { text: titre }), h('b', { text: valeur })]); }

  /* -- Flotte (parc) : primes GM servies par ?desking=parc, jamais écrites ici. -- */
  var parcCache = { d: null, le: 0, enCours: null };
  function chargerParc(force) {
    if (!force && parcCache.d && Date.now() - parcCache.le < 1800000) return Promise.resolve(parcCache.d);
    if (parcCache.enCours) return parcCache.enCours;
    parcCache.enCours = A.get({ desking: 'parc' }, { secours: false, delai: 60000 }).then(function (d) {
      parcCache.enCours = null; if (d && d.refuse) throw new Error(d.erreur || 'Accès refusé.');
      if (!d || !d.parc) throw new Error('Les rabais de flotte ne sont pas encore en ligne sur le serveur.');
      parcCache.d = d; parcCache.le = Date.now(); return d;
    }, function (e) { parcCache.enCours = null; throw e; });
    return parcCache.enCours;
  }
  var PARC_MOTS = ['EV', 'ESV', 'IQ', 'IQL', 'XL', 'GX', 'LIMITED', 'V', 'TRONQUEE'];
  /** Primes de base possibles pour ce véhicule : [{ nom, montant }]. Plusieurs = la personne choisit ; aucune = pas dans la lettre. */
  function parcPrimes(P, v) {
    var t = traits(v), an = String(t.an || ''), mots = norm([v.modele, v.version].join(' ')).split(' '), num = norm(v.modelNum).replace(/\s/g, ''), a = function (l) { return l.map(function (z) { return { nom: z[0], montant: z[1] }; }); };
    if (/^(SILVERADO|SIERRA) (1500|HD)$/.test(t.modele)) {
      var serie = '1500';
      if (/HD$/.test(t.modele)) { var c = /^[CT][CK]([23])(\d)/.exec(num), tx = t.texte; serie = (c && c[1] === '3') || / 3500/.test(tx) ? '3500HD' : '2500HD'; if (serie === '3500HD' && ((c && c[2] === '1') || /CHASSIS|CAB CHASSIS/.test(tx))) serie = '3500HD CHASSIS'; }
      var cam = ((P.camions || {})[an] || []).filter(function (z) { var n = norm(z[0]), m = n.replace(/ (CREW|DOUBLE|REGULAR)$/, ''); return m === serie && (!t.cab || n.slice(-t.cab.length) === t.cab.toUpperCase()); });
      return a(cam);
    }
    if (t.cab === 'tronque') mots.push('TRONQUEE');
    var tous = []; Object.keys((P.annees || {})[an] || {}).forEach(function (m) { tous = tous.concat(P.annees[an][m]); });
    var base = function (z) { return norm(z[0]).split(/ (?:AVEC|EXCLURE) /)[0].split(' '); };
    var l = tous.filter(function (z) { var b = base(z); return mots.indexOf(b[0]) >= 0 && b.every(function (m) { return PARC_MOTS.indexOf(m) < 0 || mots.indexOf(m) >= 0; }); });
    PARC_MOTS.forEach(function (m) { if (mots.indexOf(m) < 0) return; var q = l.filter(function (z) { return base(z).indexOf(m) >= 0; }); if (q.length) l = q; });
    var codes = l.filter(function (z) { var q = / (AVEC|EXCLURE) (.+)$/.exec(norm(z[0])); if (!q || !/\b1S[A-Z]\b|\b\dWT\b|\b\dSP\b/.test(t.texte)) return true; var a1 = q[2].split(' ').some(function (k) { return t.texte.indexOf(' ' + k + ' ') >= 0; }); return q[1] === 'AVEC' ? a1 : !a1; });
    return a(codes.length ? codes : l);
  }
  /* Même client : le numéro de parc (NCP), ou le nom sans « inc. », « ltée »… Un nom seulement voisin est proposé, jamais choisi tout seul. */
  function nomCourt(t) { return norm(t).replace(/\b\d{6}\b/g, ' ').split(' ').filter(function (m) { return m && !/^(INC|LTEE|LTD|LIMITED|LIMITEE|ENR|SENC|SENCRL|CORP|CORPORATION|CIE|LLC|QC|QUEBEC|CANADA|LES|LE|LA|GROUPE|THE)$/.test(m); }).join(' '); }
  function memeClient(x, client) {
    var n = /(?:^|\D)(\d{6})(?!\d)/.exec(String(client || '')), ncp = String(x.ncp || '').replace(/\D/g, '');
    if (n && ncp) return n[1] === ('000000' + ncp).slice(-6) ? 'oui' : '';
    var a = nomCourt(client), b = nomCourt(x.client); if (!a || !b) return norm(client) && norm(client) === norm(x.client) ? 'oui' : '';
    if (a === b) return 'oui';
    var c = a.length < b.length ? a : b, l = c === a ? b : a; return c.length >= 5 && (' ' + l + ' ').indexOf(' ' + c + ' ') >= 0 ? 'proche' : '';
  }
  function primesClient(d, cie, client) { return (d.primes || []).filter(function (x) { return x.compagnie === cie && memeClient(x, client); }); }
  /** La prime vaut-elle pour ce véhicule ? { ok, doute, pourquoi } : le moindre doute = une personne vérifie. */
  function primeVehicule(x, v, bases, date) {
    var sep = function (t) { return norm(t).replace(/(\d{4})\s*HD\b/g, '$1 HD').replace(/TRONQUEE?|CUTAWAY/g, 'CUTAWAY').replace(/MULTIPLACE/g, 'CREW').replace(/CLASSIQUE/g, 'REGULAR'); };
    var t = traits(v), txt = sep(x.modele), an = String(x.annee || (/\b(20\d\d)\b/.exec(txt) || [])[1] || ''), non = function (p) { return { ok: false, doute: false, pourquoi: p }; }, d = [];
    if (an && an !== String(t.an || v.annee)) return non('Année ' + an + ' seulement');
    if (x.debut && x.debut > date) return non('Pas encore en vigueur'); if (x.fin && x.fin < date) return non('Terminée le ' + A.fmtDate(x.fin));
    var veh = ' ' + sep([v.modele, v.version, t.modele, t.cab === 'tronque' ? 'CUTAWAY' : t.cab, bases.map(function (b) { return b.nom; }).join(' ')].join(' ')) + ' ', a = function (m) { return veh.indexOf(' ' + m + ' ') >= 0; };
    var mots = txt.replace(/\b20\d\d\b/g, ' ').split(' ').filter(function (m) { return m && !/^(GMC|CHEVROLET|CHEV|BUICK|CADILLAC|CAMION|CAMIONS|DE|DU|LE|LA|ET|A|CAB|CABINE|FOURGON|VAN|MODELE)$/.test(m); });
    if (!mots.length) return { ok: false, doute: true, pourquoi: 'Modèle pas précisé' };
    if (!a(mots[0])) return non('Autre modèle');
    var manque = mots.filter(function (m) { return !a(m); }); if (manque.some(function (m) { return /^(1500|2500|3500|EV|CUTAWAY|CHASSIS|CREW|DOUBLE|REGULAR)$/.test(m); })) return non('Autre modèle'); if (manque.length) d.push('version à confirmer');
    ['1500', '2500', '3500', 'EV', 'CUTAWAY', 'CHASSIS'].forEach(function (m) { if (a(m) && mots.indexOf(m) < 0) d.push('« ' + m + ' » pas précisé'); });
    if (!an) d.push('année pas précisée');
    return { ok: !d.length, doute: !!d.length, pourquoi: d.join(', ') };
  }
  /** Toutes les options pour ce client et ce véhicule, la plus avantageuse en tête. Le prix de détail est là pour comparer : il ne va pas avec un rabais de parc. */
  function comparerParc(d, cie, v, client, date, prix, rabais, detail, c) {
    var P = d.parc, bases = parcPrimes(P, v), hors = date < P.du || date > P.au, l = [], net = function (ch) { return calculParc(P, prix, rabais, ch).net; };
    if (!hors) bases.forEach(function (b) { var ch = { type: 'base', nom: b.nom, montant: b.montant, affaires: c.affaires, montantAffaires: c.montantAffaires }; l.push({ genre: 'base', nom: b.nom, montant: b.montant, net: net(ch), auto: bases.length === 1 }); });
    var autres = [];
    primesClient(d, cie, client).forEach(function (x) {
      if (x.source !== 'direction') return; var q = primeVehicule(x, v, bases, date), mc = memeClient(x, client);
      if (!q.ok && !q.doute) { autres.push({ x: x, pourquoi: q.pourquoi }); return; }
      var doute = [mc === 'proche' ? 'nom proche : ' + x.client : '', q.pourquoi].filter(Boolean).join(', ');
      l.push({ genre: 'cnt', id: x.id, x: x, nom: x.client, montant: nombre(x.montant), net: net({ type: 'cnt', montant: x.montant, affaires: c.affaires, montantAffaires: c.montantAffaires, affOk: c.affOk }), doute: doute, attente: x.statut === 'averifier', auto: !doute && x.statut !== 'averifier' });
    });
    if (detail) { var tx = 1 + nombre(detail.taxePct) / 100, m = nombre(detail.avant) + nombre(detail.primes) / tx; l.push({ genre: 'detail', nom: 'Rabais de détail', montant: m, net: Math.max(0, prix - rabais - m), rabais: (detail.rabais || []).filter(function (x) { return x.montant; }), auto: false }); }
    l.sort(function (a, b) { return a.net - b.net || (a.genre === 'detail' ? 1 : 0) - (b.genre === 'detail' ? 1 : 0); });
    return { options: l, autres: autres, hors: hors, bases: bases, choix: l.filter(function (x) { return x.auto; })[0] || null };
  }
  /** Prix pour la flotte, avant taxes. Prime de base OU prime anticoncurrentielle, jamais les deux. */
  function calculParc(P, prix, rabais, choix) {
    var af = (P.affaires || []).filter(function (x) { return x.nom === choix.affaires; })[0], prime = nombre(choix.montant), q = af && (choix.type !== 'cnt' || choix.affOk) ? nombre(choix.montantAffaires) || nombre(af.montant) : 0;
    if (af && af.max) q = Math.min(q, nombre(af.montant));
    return { prime: prime, affaires: q, nomAffaires: q ? af.nom : '', net: Math.max(0, prix - rabais - prime - q) };
  }
  Vue.prototype.vueFlotte = function (el, r) {
    var self = this, zone = h('section.dk-pc'); el.appendChild(zone); zone.appendChild(h('p.dk-aide', 'Lecture des rabais de flotte…'));
    chargerParc().then(function (d) { if (!self.detruit && zone.isConnected) { A.vider(zone); self.dessinerFlotte(zone, r, d); } }, function (e) { A.vider(zone); zone.appendChild(h('p.dk-aide', { text: e.message })); });
  };
  Vue.prototype.dessinerFlotte = function (z, r, d) {
    var self = this, o = this.o, P = d.parc, v = this.v, cie = this.cie, c = o.parc || (o.parc = { client: o.client || '', type: 'base', nom: '', montant: 0, affaires: '' });
    var refaire = function () { A.vider(z); self.dessinerFlotte(z, r, d); }, hors = o.date < P.du || o.date > P.au;
    /* Un seul nom : celui du dossier et celui de la flotte se suivent. */
    var nomD = String(o.client || '').trim(); if (nomD && nomD !== c.lie) { if (c.lie !== undefined || !c.client) { c.client = nomD; c.main = false; c.affOk = false; } c.lie = nomD; }
    var cmp = comparerParc(d, cie, v, c.client, o.date, r.e.prix, r.e.rabaisConcession, r.parMode.comptant, c), L = cmp.bases;
    var prendre = function (x) { c.type = x && x.genre === 'cnt' ? 'cnt' : 'base'; c.id = x && x.id || ''; c.nom = !x ? '' : (x.genre === 'cnt' ? x.x.noCA || '' : x.nom); c.montant = x ? x.montant : 0; };
    /* Choisi à la main : on garde, tant que l'option existe encore. Sinon : la meilleure option sûre. */
    var garde = c.main && cmp.options.filter(function (x) { return x.genre === c.type && !x.attente && (x.genre === 'cnt' ? x.id === c.id : x.nom === c.nom); })[0];
    if (!garde) c.main = false; prendre(garde || cmp.choix);
    var k = calculParc(P, r.e.prix, r.e.rabaisConcession, c), ligne = function (t, m, cl) { return h('div.dk-pc-l' + (cl || ''), [h('span', { text: t }), h('b', { text: m })]); };
    var choix = function (on, t, m, f) { return h('button.dk-pc-c', { type: 'button', 'aria-pressed': String(on), onclick: f }, [h('span', { text: t }), h('b', { text: m })]); };
    z.appendChild(h('div.dk-pc-haut', [h('div', [h('div.dk-s-mode', { text: [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ') }), h('div.dk-s-gros', { text: arg(k.net) }), h('div.dk-s-par', { text: 'prix flotte, avant taxes' })]),
      h('div.dk-pc-t', [ligne('Prix de vente', arg(r.e.prix)), r.e.rabaisConcession ? ligne('Rabais de la concession', '− ' + arg(r.e.rabaisConcession)) : null, k.prime ? ligne(c.type === 'base' ? 'Prime de base des parcs' : 'Prime anticoncurrentielle', '− ' + arg(k.prime)) : null, k.affaires ? ligne(k.nomAffaires, '− ' + arg(k.affaires)) : null, ligne('Avant taxes', arg(k.net), '.total')])]));
    /* 1. Le client. */
    var noms = {}; (d.primes || []).forEach(function (x) { if (x.compagnie === cie) noms[x.client] = 1; });
    var inp = h('input.saisie', { type: 'text', id: 'dk-pc-client', list: 'dk-pc-noms', value: c.client, placeholder: 'Nom de l\'entreprise ou NCP', autocomplete: 'off' });
    inp.addEventListener('change', function () {
      var avant = String(o.client || '').trim(), t = inp.value.trim(), vu = t ? primesClient(d, cie, t)[0] : null, nom = /^\d+$/.test(t) ? (vu ? vu.client : '') : t;
      c.client = t; c.main = false; c.affOk = false;
      if (nom && nom !== avant && (!avant || avant === c.lie)) { o.client = nom; c.lie = nom; self.calculer(); return; }
      refaire(); });
    z.appendChild(h('div.dk-pc-b', [h('h3', '1. Le client'), h('label', { 'for': 'dk-pc-client', text: 'Entreprise' }), inp, h('datalist#dk-pc-noms', Object.keys(noms).sort().map(function (n) { return h('option', { value: n }); })),
      h('p.dk-aide', [h('span', 'Le client doit avoir un numéro de parc (NCP) en règle chez GM. '), h('a', { href: 'https://fan.vsp.autopartners.net/search', target: '_blank', rel: 'noopener', text: 'Chercher son NCP ↗' })])]));
    /* 2. Tous les rabais possibles, comparés. */
    var bl = [h('h3', '2. Le meilleur rabais')], hautNet = cmp.options.filter(function (x) { return x.genre !== 'detail' && !x.attente && !x.doute; })[0], vues = c.client ? primesClient(d, cie, c.client).filter(function (x) { return x.source !== 'direction'; }) : [];
    if (hors) bl.push(h('p.dk-aide.dk-pc-non', { text: 'La lettre ' + P.lettre + ' vaut pour une livraison du ' + A.fmtDate(P.du) + ' au ' + A.fmtDate(P.au) + '.' }));
    else if (!L.length) bl.push(h('p.dk-aide.dk-pc-non', { text: 'Pas de prime de base pour ce véhicule (lettre ' + P.lettre + ').' }));
    if (L.length > 1 && !c.montant) bl.push(h('p.dk-aide', 'Plusieurs primes de base sont possibles : choisissez la bonne version.'));
    cmp.options.forEach(function (x) {
      var on = x.genre === c.type && (x.genre === 'cnt' ? x.id === c.id : x.nom === c.nom), titre = x.genre === 'base' ? 'Prime de base des parcs' : (x.genre === 'cnt' ? 'Prime de ' + x.nom : 'Au prix de détail (pour comparer)');
      var sous = x.genre === 'base' ? x.nom : (x.genre === 'cnt' ? [x.x.modele, x.x.noCA ? 'CA ' + x.x.noCA : '', x.x.fin ? 'jusqu\'au ' + A.fmtDate(x.x.fin) : '', x.x.origine === 'courriel' ? 'reçue de GM' : ''].filter(Boolean).join(' · ') : (x.rabais.length ? x.rabais.map(function (y) { return y.nom; }).join(' + ') : 'Aucun rabais de détail'));
      var corps = [h('span', [h('strong', { text: titre }), x === hautNet ? h('i.dk-pc-top', 'Meilleur') : null, h('small', { text: sous }), x.doute || x.attente ? h('small.dk-pc-non', { text: 'À vérifier' + (x.doute ? ' : ' + x.doute : '') + (x.attente && x.x.note ? ' · ' + x.x.note : '') }) : null]), h('b', [h('span', { text: '− ' + arg(x.montant) }), h('small', { text: arg(x.net) })])];
      var bt = x.genre === 'detail' ? h('div.dk-pc-c.info', corps) : h('button.dk-pc-c', { type: 'button', 'aria-pressed': String(on), disabled: x.attente ? 'disabled' : null, onclick: function () { prendre(x); c.main = true; refaire(); } }, corps);
      bl.push(h('div.dk-pc-r', [bt, x.genre === 'cnt' && d.peutRegler ? h('div.dk-pc-g', [x.attente ? h('button.btn.petit.primaire', { type: 'button', text: 'C\'est bon', onclick: function () { self.poserPrime(z, r, { op: 'confirmer', id: x.id }); } }) : null, h('button.btn.petit.fantome', { type: 'button', text: 'Retirer', onclick: function () { self.poserPrime(z, r, { op: 'retirer', id: x.id }); } })]) : null]));
    });
    var det = cmp.options.filter(function (x) { return x.genre === 'detail'; })[0];
    if (det && det.net < k.net - 1) bl.push(h('p.dk-pc-avis', { text: 'Le prix de détail est plus bas de ' + arg(k.net - det.net) + '. Vérifiez avec GM si ce client peut acheter au détail : les deux ne se combinent pas.' }));
    if (c.client && !cmp.options.some(function (x) { return x.genre === 'cnt'; })) bl.push(h('p.dk-aide', { text: 'Aucune prime de GM pour ' + c.client + ' sur ce véhicule.' }));
    if (cmp.autres.length) bl.push(h('details.dk-s-det', [h('summary', 'Ses autres primes, pas pour ce véhicule (' + cmp.autres.length + ')')].concat(cmp.autres.map(function (q) { return ligne(q.x.modele + ' · ' + q.pourquoi, arg(nombre(q.x.montant))); }))));
    if (vues.length) bl.push(h('details.dk-s-det', [h('summary', 'Déjà réclamé à GM pour ce client (' + vues.length + ')'), h('p.dk-aide', 'Pour information : GM approuve chaque demande.')].concat(vues.map(function (x) { return ligne((x.modele || 'Modèle inconnu') + ' · ' + x.n + (x.n > 1 ? ' véhicules' : ' véhicule') + (x.date ? ' · ' + A.fmtDate(x.date) : ''), arg(x.montant)); }))));
    bl.push(h('div.dk-s-liens', [h('a.btn', { href: 'https://www.gmdealerdirect.ca/apps/fleet/', target: '_blank', rel: 'noopener', text: 'Demander une prime à GM ↗' }), d.peutRegler ? h('button.btn', { type: 'button', text: 'Inscrire la prime d\'un client', onclick: function () { self.saisirPrime(z, r, c.client); } }) : null]));
    z.appendChild(h('div.dk-pc-b', bl));
    /* 3. Solutions d'affaires. */
    var bloc3 = [h('h3', '3. Solutions d\'affaires (une seule)')], ferme = c.type === 'cnt' && !c.affOk;
    if (c.type === 'cnt') { var cz = h('input', { type: 'checkbox', id: 'dk-pc-affok' }); cz.checked = !!c.affOk; cz.addEventListener('change', function () { c.affOk = cz.checked; refaire(); }); bloc3.push(h('label.dk-pc-ok', { 'for': 'dk-pc-affok' }, [cz, h('span', 'GM a confirmé qu\'on peut l\'ajouter à la prime du client')])); }
    if (!ferme) bloc3 = bloc3.concat([choix(!c.affaires, 'Aucune', '', function () { c.affaires = ''; refaire(); })], (P.affaires || []).map(function (x) {
      return choix(c.affaires === x.nom, x.nom, (x.max ? 'jusqu\'à ' : '') + arg(nombre(x.montant)), function () { c.affaires = x.nom; c.montantAffaires = nombre(x.montant); refaire(); }); }));
    z.appendChild(h('div.dk-pc-b', bloc3));
    var tx = P.taux || {}, tp = tx[String(v.marque || '').toUpperCase()] || tx.defaut;
    z.appendChild(h('div.dk-pc-b', [h('h3', 'À savoir'), tp ? h('p', { text: 'Taux parc de GM : ' + pct(tp) + ', jusqu\'à ' + tx.mois + ' mois (lettre ' + tx.lettre + ').' }) : null, h('p', { text: 'Va avec la prime de base : ' + (P.oui || []).join(', ') + '.' }), h('p', { text: 'Ne va pas avec : ' + (P.non || []).join(', ') + '.' }), (P.casParCas || []).length ? h('p', { text: 'Au cas par cas : ' + P.casParCas.join(', ') + '.' }) : null, d.avertissement ? h('p.dk-pc-non', { text: d.avertissement }) : null]));
    z.appendChild(h('div.dk-s-liens', [h('button.btn', { type: 'button', text: 'Inscription GM', disabled: self.id ? null : 'disabled', title: self.id ? null : 'Sauvegardez d\'abord', onclick: function () { self.allerA('gm'); } })]));
  };
  Vue.prototype.poserPrime = function (z, r, corps) {
    var self = this;
    return A.post(Object.assign({ action: 'deskOffreParcPrime' }, corps), { delai: 60000 }).then(function (d) {
      if (!d || !d.parc) throw new Error((d && d.erreur) || 'Pas enregistré : le serveur n\'est pas à jour.');
      parcCache.d = d; parcCache.le = Date.now(); if (corps.op === 'retirer' && self.o.parc && self.o.parc.id === corps.id) { self.o.parc.type = 'base'; self.o.parc.id = ''; self.o.parc.main = false; }
      if (!self.detruit && z.isConnected) { A.vider(z); self.dessinerFlotte(z, r, d); } return true;
    }).then(null, function (e) { A.toast(e.message || 'Pas enregistré.', 'erreur'); return false; });
  };
  Vue.prototype.saisirPrime = function (z, r, client) {
    var self = this, ch = {}, v = this.v, champ = function (id, t, val, type) { ch[id] = h('input.saisie', { type: type || 'text', id: 'dk-pp-' + id, value: val || '' }); return h('div.champ', [h('label', { 'for': 'dk-pp-' + id, text: t }), ch[id]]); };
    var m = A.modale({ titre: 'Prime anticoncurrentielle d\'un client', corps: h('div', [h('p.dk-aide', 'Inscrivez seulement ce que GM a approuvé.'), champ('client', 'Entreprise', client), champ('modele', 'Modèle', [v.annee, v.modele].filter(Boolean).join(' ')), champ('montant', 'Montant par véhicule'), champ('noCA', 'Numéro d\'entente (CA)'), champ('fin', 'Valide jusqu\'au', '', 'date'), champ('note', 'Note')]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Inscrire', classe: 'primaire', action: function () {
        var c = { op: 'ajouter', compagnie: self.cie, marque: v.marque || '' }; Object.keys(ch).forEach(function (k) { c[k] = ch[k].value.trim(); });
        if (!c.client || !c.modele || !nombre(c.montant)) { A.toast('Inscrivez l\'entreprise, le modèle et le montant.', 'erreur'); return false; }
        self.poserPrime(z, r, c).then(function (ok) { if (ok) { m.fermer(); A.toast('Prime inscrite.', 'succes'); } }); return false; } }] });
  };
  /** Ce qu'il faut inscrire dans l'outil de livraison de GM. Rien n'est envoyé d'ici. */
  Vue.prototype.ecran = function (el, r) {
    var self = this, o = this.o, v = this.v, k = this.modeChoisi(r), x = r.parMode[k], cli = this.onglet === 'client'; css2(); this.ecranVu = true;
    var nom = String(o.client || '').trim();
    var bascule = function (t, on, f) { return h('button', { type: 'button', 'aria-pressed': String(on), text: t, onclick: function () { if (!on) f(); } }); };
    var client = function () { if (self.formOuvert) { self.formOuvert = false; self.placer(); } if (!String(o.client || '').trim()) { /* Sans nom : on montre tout de suite, rien n'est sauvegardé. */ var bl = self.reste(self.r).bloque.filter(function (x) { return x !== 'le nom du client'; }); if (bl.length) { A.toast('Il manque : ' + bl.join(', ') + '.', 'erreur'); return; } self.fluide(function () { self.onglet = 'client'; self.calculer(); }); return; } self.presenter('client'); };
    el.appendChild(h('div.dk-s-barre', [
      cli ? null : pastille('Véhicule', [v.annee, v.modele].filter(Boolean).join(' ') + (v.stock ? ' · ' + v.stock : ''), false, function () { self.ouvrirSaisie(); }),
      cli ? null : pastille('Client', nom || 'À inscrire', !nom, function () { self.ouvrirSaisie('Client', 'client'); }),
      cli ? null : h('div.dk-p-switch', { role: 'group', 'aria-label': 'Sorte de vente' }, [bascule('Détail', !this.flotte, function () { self.flotte = false; self.calculer(); }), bascule('Flotte', !!this.flotte, function () { if (self.formOuvert) { self.formOuvert = false; self.placer(); } self.flotte = true; self.calculer(); })]),
      this.flotte && !cli ? null : h('div.dk-p-switch', { role: 'group', 'aria-label': 'Qui regarde l\'écran' }, [
        bascule('Vue vendeur', !cli, function () { self.fluide(function () { self.onglet = 'transaction'; self.calculer(); }); }), bascule('Vue client', cli, client)])
    ]));
    if (this.flotte && !cli) { A.vider(this.elLeviers); delete this.elLeviers.dataset.cle; A.vider(this.elPlus); this.elBas.textContent = ''; this.vueFlotte(el, r); return; }
    /* Le gros paiement. */
    var compt = k === 'comptant', url = '', ph = imageVeh(v); url = (ph && ph.url) || '';
    if (!url && !v.bati && A.photosD2c && A.photosD2c.charger && !this.photoDemandee) { this.photoDemandee = true; A.photosD2c.charger().then(function () { if (!self.detruit && /^(transaction|client)$/.test(self.onglet) && self.v && A.photosD2c.image(self.v.vin)) self.calculer(); }, function () {}); }
    var gros = compt ? x.total : parFrequence(x, o.freq), par = compt ? 'à payer, taxes comprises' : LF[o.freq] ? LF[o.freq].toLowerCase() : 'par mois';
    var suite = compt ? '' : ' · ' + x.terme + ' mois' + (x.taux || x.taux === 0 ? ' à ' + pct(x.taux) : '') + (k === 'location' ? ' · ' + mil(o.km) + ' km par année' : '') + ' · ' + (r.e.comptant ? arg(r.e.comptant) + ' comptant' : 'sans comptant');
    var txt = [h('div.dk-s-mode', { text: [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' ') }), h('div.dk-s-gros', { text: arg(gros, 2) }), h('div.dk-s-par', { text: par + suite })];
    if (!compt && o.freq !== 12) txt.push(h('p.dk-s-ph', { text: 'Soit ' + arg(x.paiement, 2) + ' par mois.' }));
    var c = r.comparaison;
    if (r.meilleur && k === r.meilleur.mode && c) { var au = k === 'gm' ? c.rabais : c.gm; if (au && Math.abs(c.ecartTotal) >= 1) txt.push(h('span.dk-s-bon', { text: '✓ ' + arg(Math.abs(c.ecartTotal)) + ' de moins au total que « ' + au.nom + ' »' })); }
    var act = nombre(o.actuel); if (act && !compt) { var d = x.paiement - act; txt.push(h('p.dk-s-ph', { text: Math.abs(d) < 1 ? 'Même paiement qu\'aujourd\'hui.' : arg(Math.abs(d), 2) + (d > 0 ? ' de plus' : ' de moins') + ' par mois que son paiement actuel.' })); }
    txt.push(h('div.dk-s-gestes', [
      cli ? null : h('button.btn.primaire', { type: 'button', text: 'Montrer au client', onclick: client }),
      compt ? null : h('div.dk-s-freq', { role: 'group', 'aria-label': 'Fréquence des paiements' }, [[12, 'Mois'], [26, '2 semaines'], [52, 'Semaine']].map(function (f) { return h('button', { type: 'button', 'aria-pressed': String(o.freq === f[0]), text: f[1], onclick: function () { o.freq = f[0]; self.dessiner(); self.calculer(); } }); }))
    ]));
    el.appendChild(h('section.dk-s-hero' + (url ? '' : '.sans'), [h('div.dk-s-txt', txt), url ? h('img', { src: url, alt: '' }) : null]));
    this.leviers(r, k); this.elRes.classList.toggle('dk-p-cli', cli);
    this.elBas.textContent = ''; this.elBas.appendChild(h('span', { text: compt ? 'Total' : 'Paiement' })); this.elBas.appendChild(h('b', { text: arg(gros, 2) })); this.elBas.appendChild(h('span', { text: par }));
    /* Même page pour le client : le vendeur y perd ses outils, le client y gagne sa feuille. */
    if (cli) { this.pageClient(this.elPlus, r); [].forEach.call(this.elPlus.querySelectorAll('.dk-cartes, .dk-client > .dk-ligne'), function (z) { z.parentNode.removeChild(z); }); return; }
    var det = h('div'), n = h('details.dk-s-det', [h('summary', 'Plus de détails : comparaison, grille des paiements' + (this.montants() ? ', profit' : '')), det]), plein = false;
    var remplir = function () { if (plein) return; plein = true; self.reco(det, r); if (!compt) self.grilleVisuelle(det, r, k, 'Paiement selon la durée et le comptant (' + (x.nom || NOMS[k]) + ')'); self.carteProfit(det, r); self.idees(det, r); self.tableau(det, r); self.blocLuxe(det, r); if (self.versions.length) self.panneauVersions(det, r, r.meilleur || r.parMode.comptant); };
    this.elPlus.appendChild(h('div.dk-s-liens', [['negocier', 'Négocier avec le client']].map(function (z) { return h('button.btn', { type: 'button', text: z[1], onclick: function () { self.onglet = z[0]; self.calculer(); window.scrollTo(0, 0); } }); }).concat([h('button.btn', { type: 'button', text: 'Inscription GM', disabled: self.id ? null : 'disabled', title: self.id ? null : 'Sauvegardez d\'abord', onclick: function () { self.allerA('gm'); } })])));
    if (this.detOuvert) { n.open = true; remplir(); } n.addEventListener('toggle', function () { self.detOuvert = n.open; if (n.open) remplir(); }); this.elPlus.appendChild(n);
  };

  /* Curseurs : jamais refaits pendant qu'on glisse, seulement remis à la bonne valeur. */
  Vue.prototype.fluide = function (f) {
    var doux = document.startViewTransition && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (doux && !document.hidden) { try { document.startViewTransition(f); return; } catch (e) { /* navigateur capricieux : sans transition */ } } f();
  };
  /* Le chemin du prix au paiement, en cinq étapes. Curseurs jamais refaits pendant le glissement ; les zones, à chaque calcul. */
  Vue.prototype.leviers = function (r, k) {
    var self = this, o = this.o, e = r.e, x = r.parMode[k], L = this.elLeviers, cli = this.onglet === 'client', compt = k === 'comptant', loc = k === 'location', cle = [this.v.vin || this.v.stock, compt, loc].join('|');
    var champ = function (c, n) { o[c] = n ? String(n) : ''; var i = document.getElementById('dk-' + c); if (i) i.value = o[c]; }; this.kVise = k;
    if (L.dataset.cle !== cle) {
      L.dataset.cle = cle; A.vider(L); this.sigEch = null; this.curseurs = {}; this.zones = {};
      var curseur = function (c, lib, max, pas) {
        var s = h('input', { type: 'range', min: 0, max: max, step: pas, 'aria-label': lib }), out = h('output'), att = 0; s.value = nombre(o[c]); self.curseurs[c] = { s: s, out: out };
        s.addEventListener('input', function () { champ(c, Number(s.value)); out.textContent = arg(Number(s.value)); if (att) return; att = setTimeout(function () { att = 0; self.calculer(); }, 60); });
        return h('div.dk-s-lev.dk-p-cur', [h('div', [h('label', [h('span', { text: lib }), out]), s])]);
      };
      var etape = function (id, n, titre, clic, corps, apres) {
        var m = h('strong'), z = h('div.dk-p-zone'); self.zones[id] = { m: m, z: z };
        return h('li', [h('div.dk-p-tete', [h('span.dk-p-num', { text: String(n) }), h('h2', { text: titre }), clic ? h('button.dk-lien.dk-p-mod', { type: 'button', text: 'Modifier', 'aria-label': 'Modifier : ' + titre, onclick: clic }) : null, m]), corps || null, z, apres || null]);
      };
      var rv = h('div.dk-s-rep'), vis = h('input.saisie', { type: 'text', inputmode: 'decimal', 'aria-label': 'Paiement voulu par mois', placeholder: 'ex. 650' });
      vis.addEventListener('input', function () { self.viseSimple(rv, vis, self.kVise); }); this.viseRefaire = function () { if (vis.value) self.viseSimple(rv, vis, self.kVise); };
      L.appendChild(h('ol.dk-p-etapes', [
        etape('prix', 1, 'Prix du véhicule', function () { self.ouvrirSaisie('Prix', 'prix'); }),
        etape('rabais', 2, 'Rabais et incitatifs', null, curseur('rabaisConcession', 'Rabais de la concession', Math.max(10000, nombre(o.rabaisConcession)), 100)),
        etape('echange', 3, compt ? 'Échange' : 'Échange et comptant', null, compt ? null : curseur('comptant', 'Comptant du client', Math.max(20000, nombre(o.comptant)), 250), (this.elEch = h('div.dk-p-ech'))),
        etape('taxes', 4, 'Taxes', function () { self.ouvrirSaisie(); }),
        etape('payer', 5, 'Façon de payer', null, null, compt ? null : h('div.dk-s-vise', [h('span', 'Le client veut payer'), vis, h('span', '$ par mois'), rv]))]));
    }
    Object.keys(this.curseurs).forEach(function (c) { var z = self.curseurs[c], n = nombre(o[c]); if (n > Number(z.s.max)) z.s.max = n; if (document.activeElement !== z.s) z.s.value = n; z.out.textContent = arg(n); });
    /* L'échange n'est redessiné que s'il a changé : on ne perd jamais la case où on écrit. */
    var sig = cli ? 'client' : JSON.stringify([this.portail, this.valeurVerrou(), o.echanges.map(function (y) { return [y.vin, y.annee, y.marque, y.modele, y.km, y.etat, y.evalue, y.expiree, y.valideJusqu, y.demande, y.client, y.confirme]; }), o.client, this.evalsN || 0]), vals = JSON.stringify(o.echanges.map(function (y) { return [y.valeur, y.marchand, y.solde]; }));
    if (sig !== this.sigEch || (vals !== this.valsEch && !this.elEch.contains(document.activeElement))) { A.vider(this.elEch); if (!cli) this.corpsEchanges().forEach(function (n) { self.elEch.appendChild(n); }); this.sigEch = sig; }
    this.valsEch = vals;
    if (this.viseRefaire && !compt && !cli) this.viseRefaire();
    var mont = function (id, t, l) { var z = self.zones[id]; z.m.textContent = t; A.vider(z.z); (l || []).forEach(function (n) { if (n) z.z.appendChild(n); }); };
    var li = function (a, b) { return h('div.dk-p-l', [h('span', { text: a }), h('span', { text: b })]); }, moins = function (n) { return n ? '−' + arg(n) : arg(0); };
    var plus = e.frais || e.protections;
    mont('prix', arg(e.prix + e.frais + e.protections), plus ? [li('Prix du véhicule', arg(e.prix)), e.frais ? li('Frais', arg(e.frais)) : null, e.protections ? li('Protections choisies', arg(e.protections)) : null] : []);
    var conc = e.rabaisConcession + (x.avant || 0), prim = x.primes || 0, gouv = x.gouv || 0;
    if (cli) mont('rabais', moins(conc + prim + gouv), [conc && (prim || gouv) ? li('Rabais', moins(conc)) : null, prim ? li('Primes du constructeur (taxes comprises)', moins(prim)) : null, gouv ? li('Incitatifs gouvernementaux', moins(gouv)) : null]);
    else { mont('rabais', moins(conc + prim + gouv)); this.rabaisEcran(this.zones.rabais.z, r, k); }
    var cpt = compt ? 0 : e.comptant, net = e.echange - e.solde + cpt;
    mont('echange', net > 0 ? moins(net) : net < 0 ? '+' + arg(-net) : arg(0), [e.echange ? li('Valeur de l\'échange', moins(e.echange)) : null, e.solde ? li('Dette sur l\'échange', '+' + arg(e.solde)) : null, cpt ? li('Comptant', moins(cpt)) : null, !e.echange && !e.solde && !cpt ? h('p.dk-aide', { text: compt ? 'Aucun échange.' : 'Aucun échange, aucun comptant.' }) : null]);
    mont('taxes', loc ? 'Comprises' : '+' + arg((x.taxes || 0) + (x.luxe || 0)), [x.luxe ? li('Taxe de luxe fédérale', arg(x.luxe)) : null, li(nomTaxe(o.prov, x.taxePct), loc ? 'dans chaque paiement' : arg(x.taxes || 0))]);
    var cl = loc ? 'termeLoc' : 'terme', best = r.meilleur && r.meilleur.mode;
    mont('payer', compt ? arg(x.total) : arg(parFrequence(x, o.freq), 2), [
      h('div.dk-s-cartes', ['gm', 'banque', 'rcl', 'quasi', 'location', 'comptant'].map(function (m) {
        var y = r.parMode[m], oui = y && (y.possible || m === 'comptant'); if (!y || (!oui && (cli || m === 'rcl' || m === 'quasi'))) return null; if (cli && m !== best && m !== k && m !== 'location' && m !== 'comptant') return null;
        return h('button.dk-s-carte' + (m === k ? '.choisi' : ''), { type: 'button', disabled: oui ? null : 'disabled', onclick: function () { o.modeNeg = m; self.calculer(); } }, [
          h('span.nom', { text: y.nom || NOMS[m] }), h('b', { text: oui ? arg(m === 'comptant' ? y.total : parFrequence(y, o.freq), m === 'comptant' ? 0 : 2) : '—' }),
          h('span', { text: !oui ? (y.raison || 'Pas offert sur ce véhicule.') : m === 'comptant' ? 'Total, taxes comprises' : y.terme + ' mois' + (y.taux || y.taux === 0 ? ' · ' + pct(y.taux) : '') }),
          m === best ? h('span.badge2', 'Coûte le moins cher') : null]);
      })),
      compt ? null : h('div.dk-p-duree', [h('span', 'Durée'), h('div.dk-puces', { role: 'group', 'aria-label': 'Durée' }, (loc ? TERMES_LOC : TERMES).map(function (t) { return h('button', { type: 'button', 'aria-pressed': String(o[cl] === t), text: String(t), 'aria-label': t + ' mois', onclick: function () { o[cl] = t; if (!loc) self.tauxAuto(); self.dessiner(); self.calculer(); } }); })), h('span', 'mois')]),
      compt || loc || !x.montant ? null : li('Montant financé', arg(x.montant))]);
  };
  Vue.prototype.viseSimple = function (rep, champ, k) {
    var self = this, o = this.o, cible = nombre(champ.value); A.vider(rep); if (cible < 50) return;
    var z = viser(this.P, this.v, this.entrees(), k, cible); if (!z) { rep.appendChild(h('span', 'Pas calculable avec cette façon de payer.')); return; }
    if (z.base <= cible + 0.5) { rep.appendChild(h('span.dk-s-bon', { text: '✓ Déjà atteint : ' + arg(z.base, 2) + ' par mois.' })); return; }
    var bouton = function (t, f) { rep.appendChild(h('button.btn', { type: 'button', text: t, onclick: function () { f(); champ.value = ''; A.vider(rep); self.dessiner(); self.calculer(); } })); };
    if (z.terme) bouton('Passer à ' + z.terme.mois + ' mois (' + arg(z.terme.paiement, 2) + ')', function () { o.terme = z.terme.mois; self.tauxAuto(); });
    if (z.comptant) bouton('Comptant de ' + arg(z.comptant), function () { o.comptant = String(Math.ceil(z.comptant)); });
    if (z.rabais) bouton('Rabais de la concession de ' + arg(z.rabais), function () { o.rabaisConcession = String(Math.ceil(z.rabais)); });
    if (!rep.firstChild) rep.appendChild(h('span', 'Aucun ajustement simple n\'arrive à ce paiement.'));
  };

  /* Les rabais en cases ; GM ne permet pas toutes les combinaisons : on dit laquelle bloque et on offre l'échange. */
  var UN_SEUL = ['heros', 'etudiant', 'arrivant'];
  Vue.prototype.rabaisEcran = function (el, r, k) {
    var self = this, o = this.o, P = this.P, x = r.parMode[k], tous = tousProgrammes(P, r).filter(function (y) { return y.modes.indexOf(k) >= 0; });
    var pris = x.rabais || [], ids = pris.map(function (y) { return y.id; }), parId = {}; pris.forEach(function (y) { parId[y.id] = y; });
    var conflits = function (y) { return pris.filter(function (z) { return interdits(P, y.id, z.id); }); };
    var refaire = function () { self.dessiner(); self.calculer(); };
    var ligne = function (y, coche, sous, clic, extra) {
      var c = h('input', { type: 'checkbox', 'aria-label': y.nom, onchange: function () { clic(c.checked); } }); c.checked = coche; if (!clic) c.disabled = true;
      var m = y.montant ? arg(y.montant) : y.baisse || y.baisseTaux ? '−' + pct(y.baisse || y.baisseTaux) : '';
      return h('li' + (clic ? '' : '.non'), [c, h('div', [h('b', { text: y.nom })].concat(sous || [], extra || [])), h('span.mont', { text: m })]);
    };
    var total = pris.reduce(function (s, y) { return s + (y.montant || 0); }, r.e.rabaisConcession || 0), l = [h('div.dk-s-tete', [h('h2', 'Rabais et incitatifs'), h('strong', { text: arg(total) })])];
    l.push(h('p.dk-aide', { text: pris.length ? 'La combinaison la plus avantageuse que GM permet pour « ' + (x.nom || NOMS[k]) + ' ».' : 'Aucun rabais GM pour cette façon de payer.' }));
    var lignePris = function (y) { var cd = y.cond && (P.conditions || []).filter(function (z) { return z.id === y.cond; })[0]; return ligne(y, true, cd && cd.preuve ? [h('small', { text: 'Preuve : ' + cd.preuve })] : [], function () { if (y.cond) o.conds[y.cond] = false; else o.retires[y.id] = true; refaire(); }); };
    var gvt = {}; tous.forEach(function (y) { if (y.gouv) gvt[y.id] = 1; });
    var rang = function (y) { return !y.montant ? 3 : y.gouv || gvt[y.id] ? 2 : y.avant ? 0 : 1; };
    ['Avant les taxes', 'Après les taxes, versés par GM', 'Gouvernement, après les taxes', 'Sur le taux d\'intérêt'].forEach(function (t, n) { var g = pris.filter(function (y) { return rang(y) === n; }).map(lignePris); if (n === 0 && r.e.rabaisConcession) g.unshift(ligne({ nom: 'Rabais de la concession', montant: r.e.rabaisConcession }, true, [], function () { o.rabaisConcession = ''; refaire(); })); if (g.length) { l.push(h('h3.dk-s-h3', { text: t })); l.push(h('ul.dk-s-rab', g)); } });
    /* À demander : une question par condition. */
    var dem = tous.filter(function (y) { return y.etat === 'demander' && y.cond; }), vus = {}, qs = [];
    dem.forEach(function (y) { if (!vus[y.cond]) { vus[y.cond] = []; qs.push(y.cond); } vus[y.cond].push(y); });
    if (qs.length) {
      l.push(h('h3.dk-s-h3', 'À demander au client'));
      l.push(h('ul.dk-s-rab', qs.map(function (id) {
        var cd = (P.conditions || []).filter(function (z) { return z.id === id; })[0] || { q: id }, ys = vus[id], b = [];
        ys.forEach(function (y) { conflits(y).forEach(function (z) { if (b.indexOf(z.nom) < 0) b.push(z.nom); }); });
        return ligne({ nom: cd.q, montant: Math.max.apply(null, ys.map(function (y) { return y.montant || 0; })), baisse: ys[0].baisse }, false,
          [h('small', { text: ys.map(function (y) { return y.nom; }).join(' · ') })], function (oui) { if (oui && ys.some(function (y) { return y.employe; })) ['empGm', 'empConc', 'empPref'].forEach(function (z) { if (o.conds[z]) o.conds[z] = false; }); if (oui && UN_SEUL.indexOf(id) >= 0) UN_SEUL.forEach(function (z) { if (z !== id && o.conds[z]) o.conds[z] = false; }); o.conds[id] = oui; refaire(); },
          b.length ? [h('small.conflit', { text: 'Ne s\'additionne pas avec : ' + b.join(', ') })] : []);
      })));
    }
    var ec = tous.filter(function (y) { return y.etat !== 'demander' && y.etat !== 'retire' && ids.indexOf(y.id) < 0 && (x.ecartes || []).some(function (z) { return z.id === y.id; }); });
    if (ec.length) {
      l.push(h('h3.dk-s-h3', 'Pas combinables avec les rabais ci-dessus'));
      l.push(h('ul.dk-s-rab', ec.map(function (y) {
        var b = conflits(y);
        return ligne(y, false, [h('small.conflit', { text: b.length ? 'Ne va pas avec « ' + b.map(function (z) { return z.nom; }).join(' », « ') + ' »' : 'Moins avantageux que les rabais choisis' })], null,
          [h('button.btn.petit', { type: 'button', style: { marginTop: '6px' }, text: 'Prendre celui-ci à la place', onclick: function () { self.prendreRabais(y.id, k); } })]);
      })));
    }
    var re = tous.filter(function (y) { return o.retires[y.id]; });
    if (re.length) { l.push(h('h3.dk-s-h3', 'Retirés par vous')); l.push(h('ul.dk-s-rab', re.map(function (y) { return ligne(y, false, [], function () { delete o.retires[y.id]; refaire(); }); }))); }
    /* Un rabais à condition qu'on décoche reste ici : on peut le remettre. */
    var pas = (P.conditions || []).filter(function (c) { return o.conds[c.id] === false && tous.some(function (y) { return y.cond === c.id; }); });
    if (pas.length) { l.push(h('h3.dk-s-h3', 'Pas pour ce client')); l.push(h('ul.dk-s-rab', pas.map(function (c) { var ys = tous.filter(function (y) { return y.cond === c.id; }); return ligne({ nom: c.q, montant: Math.max.apply(null, ys.map(function (y) { return y.montant || 0; })) }, false, [h('small', { text: ys.map(function (y) { return y.nom; }).join(' · ') })], function () { delete o.conds[c.id]; refaire(); }); }))); }
    var ver = tous.filter(function (y) { return y.etat === 'verifier' || y.etat === 'cout'; }).length;
    l.push(h('div.dk-s-gestes', [re.length ? h('button.btn', { type: 'button', text: 'Revenir au meilleur choix', onclick: function () { o.retires = {}; refaire(); } }) : null,
      h('button.btn.fantome', { type: 'button', 'aria-expanded': String(!!self.progsOuverts), text: (self.progsOuverts ? 'Cacher' : 'Voir') + ' tous les programmes GM' + (ver ? ' (' + ver + ' à confirmer)' : ''), onclick: function () { self.progsOuverts = !self.progsOuverts; self.calculer(); } })]));
    if (self.progsOuverts) { var tp = h('div.dk-p-progs'); self.pageProgrammes(tp, r); l.push(tp); }
    el.appendChild(h('section.dk-bloc', l));
  };
  /* Garde ce rabais et retire, un à la fois, ceux que GM ne permet pas avec lui. */
  Vue.prototype.prendreRabais = function (id, k) {
    var o = this.o, avant = clone(o.retires), i, ok = false; delete o.retires[id];
    for (i = 0; i < 8 && !ok; i++) {
      var x = analyser(this.P, this.v, this.entrees()).parMode[k], P = this.P; if (x.rabais.some(function (y) { return y.id === id; })) { ok = true; break; }
      var b = x.rabais.filter(function (y) { return interdits(P, y.id, id); }); if (!b.length) break; b.forEach(function (y) { o.retires[y.id] = true; });
    }
    if (!ok) { o.retires = avant; A.toast('GM ne permet pas ce rabais ici.', 'erreur'); return; }
    this.dessiner(); this.calculer(); A.toast('Rabais changé. « Revenir au meilleur choix » l\'annule.', 'succes');
  };

  /* L'écran simple a deux zones à lui sous le corps : les curseurs (jamais vidés) et le reste. */
  var calculerBase = Vue.prototype.calculer;
  Vue.prototype.calculer = function () {
    if (this.detruit) return; if (!this.elLeviers) { this.elLeviers = h('div.dk-s-elev'); this.elPlus = h('div.dk-s-plus'); this.elRes.appendChild(this.elLeviers); this.elRes.appendChild(this.elPlus); this.elBas = h('div.dk-p-bas', { 'aria-hidden': 'true' }); this.elRes.appendChild(this.elBas); }
    this.ecranVu = false; A.vider(this.elPlus); calculerBase.call(this); this.elLeviers.hidden = this.elPlus.hidden = this.elBas.hidden = !this.ecranVu; if (!this.ecranVu) this.elRes.classList.remove('dk-p-cli'); this.elCorps.classList.toggle('dk-s-corps', this.ecranVu); this.elRes.classList.toggle('dk-s-deux', this.ecranVu && !this.formOuvert); if (this.ecranVu) this.elOnglets.hidden = true;
    var self = this, fini = this.elForm && this.elForm.querySelector('.dk-s-fini'), montre = this.ecranVu && this.formOuvert;
    if (fini && !montre) fini.parentNode.removeChild(fini);
    if (!fini && montre) this.elForm.insertBefore(h('div.dk-s-fini', [h('button.btn.primaire', { type: 'button', text: 'Fini, fermer cette colonne', onclick: function () { self.formOuvert = false; self.placer(); self.calculer(); self.elRes.scrollIntoView({ block: 'start' }); } })]), this.elForm.firstChild);
  };

  A.section('desking', { titre: 'Einstein Desking', icone: 'vente', ordre: 17, visible: function () { return peutVoir(); }, monter: function (c, ctx) { return new Vue(c, ctx); } });
  A.desking = { parcPrimes: parcPrimes, comparerParc: comparerParc, calculParc: calculParc, calcul: Calcul, peutVoir: peutVoir, residuels: residuels, feuilleHtml: feuilleHtml,
    /* einstein-desking.js (27 déc.) : la présentation par-dessus ce calcul. */
    interne: { Vue: Vue, imageVeh: imageVeh, traits: traits, nombre: nombre, norm: norm, arg: arg, pct: pct, clone: clone, role: role, dirige: dirige, cies: cies, cleDe: cleDe, aRelancer: aRelancer, moiNom: moiNom, nomDe: nomDe, jourHeure: jourHeure, dateAffiche: dateAffiche, analyserUn: analyserUn, viser: viser, profit: profit, gainDe: gainDe, parFrequence: parFrequence, RANG: RANG, NOM_ETAPE: NOM_ETAPE, NOMS: NOMS, LF: LF, TERMES: TERMES, TERMES_LOC: TERMES_LOC } };

}(this));
