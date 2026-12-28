/* =========================================================================
   Inventaire › Neufs — suivi des véhicules neufs par concession (7 oct. 2026)

   Maxime : « dans le fichier VW il y a aussi les neufs (N) : on va faire un
   suivi des neufs pour chaque concession ; regarde sur le web ce qui existe
   comme modèle de suivi ». Ce que les outils du marché suivent (vAuto
   Conquest, Cox Automotive, guides NADA / Deloitte) et qu'on reprend ici :

     1. vieillissement par tranches 0-30 / 31-60 / 61-90 / 91-180 / 180+ jours
        (alerte à 60 et 90 jours ; cible : moins de 10 % au-delà de 60 j) ;
     2. jours d'approvisionnement (days supply) = unités en stock ÷ sorties par
        jour des 90 derniers jours, par modèle et par version — l'indicateur
        n° 1 pour commander et accepter les allocations (norme industrie 2026 :
        ~75 j ; les meilleurs visent 45-60) ;
     3. mix : ce qu'on a vs ce qui sort (modèle, version, année-modèle) ;
     4. pipeline : en stock / démo / échange concessionnaire / en transit… ;
     5. coût de détention : taux du plan (5 %/an, Maxime) sur le coût facture ;
     6. revue hebdo : arrivées, sorties, unités qui franchissent 60/90/180 j,
        démos à écouler, fantômes (> 2 ans dans le DMS).

   Données : GET ?neufs=1 (Neufs.gs) — la feuille « Neufs » remplie chaque jour
   par le feed du DMS (Vw.gs → NEUFS_appliquer_), et les mouvements (arrivées,
   sorties, retours) déduits d'un feed à l'autre. Les coûts n'arrivent que
   pour les comptes qui modifient les montants, les admins et les gestionnaires.
   La concession suit le choix du site (AMX.compagnieChoisie).
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, I = AMX.icones;

  var TRANCHES = [
    { id: 't30', min: 0, max: 30, libelle: '0-30 j', couleur: 'vert' },
    { id: 't60', min: 31, max: 60, libelle: '31-60 j', couleur: 'bleu' },
    { id: 't90', min: 61, max: 90, libelle: '61-90 j', couleur: 'ambre' },
    { id: 't180', min: 91, max: 180, libelle: '91-180 j', couleur: 'rouge' },
    { id: 'tplus', min: 181, max: Infinity, libelle: '180+ j', couleur: 'sombre' }
  ];
  var FENETRE_VENTES_J = 90;          // jours d'approvisionnement : sorties des 90 derniers jours
  var SEUILS = [60, 90, 180];         // revue hebdo : franchissements de la semaine
  var FANTOME_J = 730;                // > 2 ans au DMS : probablement un reste à nettoyer
  var DEMO_KM = 10000;
  var STATUTS_DMS = { 'EN-INVENT.': ['En stock', 'vert'], 'DEMO': ['Démo', 'violet'], 'ECH. CONC.': ['Échange concessionnaire', 'orange'], 'TRANSIT': ['En transit', 'bleu'], 'VENDU': ['Vendu', 'jaune'], 'COMMANDE': ['Commandé', 'bleu'] };   /* Maxime, 11 oct. : « il faut voir le statut échange en orange » */
  // (10 oct.) Portails des constructeurs : le signet « Automax ← Hyundai » (chargeur généré par mock/signet-build.py — ne jamais
  // éditer la constante à la main) lit le pipeline, les ventes déclarées (RDR) et les factures du portail des ventes Hyundai, et
  // le CSI sur BoostCX. Le stock atterrit ici (feuille Neufs, source portail-hyundai) ; ventes et commandes via ?constructeur=1.
  var CODE_SIGNET_CONSTRUCTEUR = "javascript:(function () { var h = location.hostname; if (/(^|\\.)vwhub\\.com$|(^|\\.)vwexperience\\.vw\\.ca$/.test(h)) { alert(\"Sur les portails VW (console OMC, 5-Star CEM), utilisez le favori \u00ab Automax \u2190 VW \u00bb : ces pages bloquent le favori Constructeur. Il se glisse depuis le site d'inventaire, Outils \u203a Imports.\"); return; } if (/(^|\\.)confirmit\\.ca$/.test(h)) { alert(\"Pour le CSI BMW (Forsta), utilisez le favori \u00ab Automax \u2190 CSI BMW \u00bb : cette page bloque le favori Constructeur. Il se glisse depuis le site d'inventaire, Outils \u203a Imports.\"); return; } var s = document.createElement('script'); s.src = " + JSON.stringify(AMX.SITE) + " + 'assets/signet-constructeur.js?t=' + Date.now(); s.onerror = function () { alert(\"Impossible de charger le signet depuis le site d'inventaire (groupeautomax.github.io). V\u00e9rifiez votre connexion, puis recliquez. Si la page du portail bloque les favoris venus d'un autre site, utilisez le favori propre \u00e0 ce portail (Outils \u203a Imports du site).\"); }; document.body.appendChild(s); })();";
  (AMX.signets = AMX.signets || {}).constructeur = { nom: 'Automax ← Constructeur', code: CODE_SIGNET_CONSTRUCTEUR };   /* 27 oct. : registre des favoris (Outils › Imports) */
  // (27 oct.) VW : la console OMC (www.vwhub.com) bloque les scripts d'un autre site → favori AUTONOME « Automax ← VW », qui sert aussi
  // au 5-Star CEM. Généré par mock/signet-vw-build.py à partir des sections VW de mock/signet-constructeur.src.js — ne pas éditer à la main.
  var CODE_SIGNET_VW = "javascript:(function () { var SITE = " + JSON.stringify(AMX.SITE) + "; var ORIGINE_SITE = SITE.replace(/^(https?:\\/\\/[^\\/]+).*$/, '$1'); var DELAI_MS = 60000, TAILLE_LOT = 400, PAGE_CSI = 500; var hote = location.hostname; var PASSAGE = new Date().toISOString(); var mode = /hyundai-corp\\.io$/.test(hote) ? 'portail' : (/boostcx\\.com$/.test(hote) ? 'csi' : (/owb\\.vsp\\.autopartners\\.net$/.test(hote) ? 'owb' : (/field-reporting\\.inmoment\\.com$/.test(hote) ? 'inmoment' : (/salesreporting\\.bmwgroup\\.ca$/.test(hote) ? 'rdr' : (/^ivsrfe(-[a-z]+)?\\.bmwgroup\\.com$/.test(hote) ? 'ivsr' : (/^ooo\\.aws\\.bmw\\.cloud$/.test(hote) ? 'ooo' : (/(^|\\.)confirmit\\.ca$/.test(hote) ? 'forsta' : (/(^|\\.)vwhub\\.com$/.test(hote) ? 'omc' : (/(^|\\.)vwexperience\\.vw\\.ca$/.test(hote) ? 'cemvw' : (/(^|\\.)gmdealerdirect\\.ca$/.test(hote) ? 'gmdd' : (/^dmbapp\\.vsp\\.autopartners\\.net$/.test(hote) ? 'gmx' : (/^dealerportal\\.vwfinance\\.ca$/.test(hote) ? 'vwf' : (/(^|\\.)hmfdealer\\.ca$/.test(hote) ? 'hmf' : (/(^|\\.)smartdealerportal\\.com$/.test(hote) ? 'jdp' : '')))))))))))))); if (!mode) { alert('Cliquez ce signet, connect\u00e9, sur un portail du constructeur : portail des ventes Hyundai, BoostCX, L\\'utilitaire des commandes GM (owb.vsp.autopartners.net), la Bo\u00eete de courriels des rapports GM Exchange (dmbapp.vsp.autopartners.net), l\\'ISC GM (field-reporting.inmoment.com), le portail RDR BMW (salesreporting.bmwgroup.ca), Online Ordering BMW (ooo.aws.bmw.cloud, Locator) le CSI BMW Forsta (horizons.confirmit.ca), la console OMC de VW (www.vwhub.com) le portail 5-Star CEM de VW (reporting.vwexperience.vw.ca) GM Dealer Direct (www.gmdealerdirect.ca) le Dealer Extranet de VW Finance (dealerportal.vwfinance.ca, Portfolio Manager) le portail de Hyundai Finance (www.hmfdealer.ca, Customer Portfolio) ou SmartPortal de J.D. Power (home.smartdealerportal.com, Pistes, offres de fid\u00e9lit\u00e9 Hyundai).'); return; } if (window.__amxHyundai) { alert('Une lecture est d\u00e9j\u00e0 en cours dans cette page.'); return; } window.__amxHyundai = true; var passage = (window.__amxHyundaiPassage = (window.__amxHyundaiPassage || 0) + 1); var bande = document.createElement('div'); bande.setAttribute('style', 'position:fixed;left:16px;right:16px;bottom:16px;top:auto;width:auto;height:auto;max-height:40vh;box-sizing:border-box;z-index:2147483647;background:#0F7B4F;color:#fff;font:14px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;padding:12px 16px;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.35);display:flex;gap:14px;align-items:center;'); var etiquette = document.createElement('div'); etiquette.style.flex = '1'; var barre = document.createElement('div'); barre.setAttribute('style', 'height:6px;background:rgba(255,255,255,.25);border-radius:3px;margin-top:6px;overflow:hidden;'); var rempli = document.createElement('div'); rempli.setAttribute('style', 'height:100%;width:0;background:#fff;transition:width .3s;'); barre.appendChild(rempli); var boite = document.createElement('div'); boite.style.flex = '1'; boite.appendChild(etiquette); boite.appendChild(barre); var fermer = document.createElement('button'); fermer.textContent = 'Fermer'; fermer.setAttribute('style', 'background:rgba(255,255,255,.18);border:0;color:#fff;padding:6px 12px;border-radius:6px;cursor:pointer;font:inherit;'); var arrete = false; fermer.onclick = function () { arrete = true; bande.remove(); window.__amxHyundai = false; try { if (window.__amxPont && !window.__amxPont.closed) window.__amxPont.close(); } catch (e) {} }; bande.appendChild(boite); bande.appendChild(fermer); document.body.appendChild(bande); var titre = { portail: 'Portail Hyundai', csi: 'CSI Hyundai', owb: 'Portail GM', inmoment: 'CSI GM', rdr: 'Portail BMW', ivsr: 'IVS-R BMW', ooo: 'Online Ordering BMW', forsta: 'CSI BMW', omc: 'Portail VW', cemvw: 'CSI VW', gmdd: 'GM Dealer Direct', gmx: 'Rapports GM Exchange', vwf: 'VW Finance', hmf: 'Hyundai Finance', jdp: 'Fid\u00e9lit\u00e9 Hyundai' }[mode]; var viaExt = !!window.__amxExt; function signalerExt(o) { if (viaExt) { try { o.__amx = o.__amx || 'etat'; o.mode = mode; window.postMessage(o, '*'); } catch (e) {} } } function dire(t, pct) { etiquette.textContent = titre + ' \u2014 ' + t; if (pct !== undefined) rempli.style.width = Math.max(0, Math.min(100, pct)) + '%'; signalerExt({ texte: titre + ' \u2014 ' + t, pct: pct }); } function erreur(t) { bande.style.background = '#B42318'; dire(t, 100); signalerExt({ __amx: 'fin', erreur: titre + ' \u2014 ' + t }); window.__amxHyundai = false; try { if (window.__amxPont && !window.__amxPont.closed) window.__amxPont.close(); } catch (e) {} } var pont = viaExt ? { closed: false, close: function () {}, postMessage: function (m) { window.postMessage({ __amx: 'versPont', msg: m }, '*'); } } : window.open(SITE + 'pont.html?v=' + Date.now(), 'amxPont', 'width=460,height=240,menubar=no,toolbar=no,location=no,status=no'); if (!pont) { erreur('Chrome a bloqu\u00e9 la petite fen\u00eatre du site : autorisez les fen\u00eatres pop-up pour ' + hote + ' (ic\u00f4ne \u00e0 droite de la barre d\\'adresse), puis recliquez le signet.'); return; } window.__amxPont = pont; var attentes = {}, compteur = 0, pret = null; window.addEventListener('message', function (ev) { var m; if (viaExt) { if (ev.source !== window || !ev.data || ev.data.__amx !== 'dePont') return; m = ev.data.msg || {}; } else { if (ev.source !== pont) return; m = ev.data || {}; } if (m.type === 'amx:pret' && pret) { pret(m); pret = null; } if (m.type === 'amx:resultat' && attentes[m.id]) { attentes[m.id](m.resultat); delete attentes[m.id]; } }); function attendrePont() { return new Promise(function (res, rej) { var fini = false; pret = function (m) { fini = true; res(m); }; var essais = 0; (function ping() { if (fini) return; essais++; try { pont.postMessage({ type: 'amx:ping' }, ORIGINE_SITE); } catch (e) {} if (pont.closed) { rej(new Error('La petite fen\u00eatre du site a \u00e9t\u00e9 ferm\u00e9e : recliquez le signet et laissez-la ouverte.')); return; } if (essais > 60) { rej(new Error('Le site d\\'inventaire ne r\u00e9pond pas.')); return; } setTimeout(ping, 500); })(); }); } function fermerPontPlusTard() { setTimeout(function () { try { if (window.__amxHyundaiPassage === passage && !pont.closed) pont.close(); } catch (e) {} }, 1500); } function lecture(requete) { return new Promise(function (res) { var id = 'lec' + (++compteur); attentes[id] = res; pont.postMessage({ type: 'amx:lecture', id: id, requete: requete }, ORIGINE_SITE); setTimeout(function () { if (attentes[id]) { delete attentes[id]; res({ ok: false, erreur: 'Pas de r\u00e9ponse du site (d\u00e9lai).' }); } }, 60000); }); } function envoyer(corps) { return new Promise(function (res) { var id = 'lot' + (++compteur); attentes[id] = res; pont.postMessage({ type: 'amx:lot', id: id, corps: corps }, ORIGINE_SITE); setTimeout(function () { if (attentes[id]) { delete attentes[id]; res({ ok: false, erreur: 'Pas de r\u00e9ponse du site (d\u00e9lai).' }); } }, 240000); }); } function verifier(rep, quoi) { if (rep && rep.refuse && !rep.erreur) throw new Error('Votre session du site d\\'inventaire a expir\u00e9 : reconnectez-vous sur ' + SITE + ' dans un onglet, puis recliquez le signet.'); if (!rep || rep.ok === false || rep.refuse) throw new Error('Le site a refus\u00e9 ' + quoi + ' : ' + ((rep && rep.erreur) || 'erreur inconnue')); return rep; } function appel(url, opts) { opts = opts || {}; var ctl = (typeof AbortController === 'function') ? new AbortController() : null; var minuterie = ctl ? setTimeout(function () { ctl.abort(); }, DELAI_MS) : null; var entetes = opts.entetes || { Accept: 'application/json' }; return fetch(url, { method: opts.corps ? 'POST' : 'GET', credentials: opts.credentials || 'include', headers: entetes, body: opts.corps, signal: ctl ? ctl.signal : undefined }) .then(function (r) { if (minuterie) clearTimeout(minuterie); if (r.status === 401 || r.status === 403) { var e = new Error('session refus\u00e9e (' + r.status + ') : reconnectez-vous, puis recliquez le signet'); e.session = true; throw e; } if (!r.ok) throw new Error('HTTP ' + r.status); return r.text().then(function (t) { if (/<html/i.test(t.slice(0, 200))) { var e2 = new Error('la page de connexion a r\u00e9pondu \u00e0 la place des donn\u00e9es : reconnectez-vous, puis recliquez le signet'); e2.session = true; throw e2; } try { return t ? JSON.parse(t) : null; } catch (e3) { throw new Error('r\u00e9ponse illisible'); } }); }, function (e) { if (minuterie) clearTimeout(minuterie); throw new Error(e && e.name === 'AbortError' ? 'd\u00e9lai d\u00e9pass\u00e9' : (e && e.message || String(e))); }); } function texte(v) { return v === null || v === undefined ? '' : String(v).trim(); } function nombre(v) { if (v === null || v === undefined || v === '') return null; if (typeof v === 'number') return isNaN(v) ? null : v; var n = parseFloat(String(v).replace(/[^0-9.\\-]/g, '')); return isNaN(n) ? null : n; } function dateSap(v) { var s = texte(v); if (!s || /^0000/.test(s)) return ''; var m = /\\/Date\\((-?\\d+)\\)\\//.exec(s); if (m) return iso(new Date(parseInt(m[1], 10))); return s.slice(0, 10); } function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); } function yyyymmdd(d) { return iso(d).replace(/-/g, ''); } function ilYa(jours) { return new Date(Date.now() - jours * 86400000); } function alerteVentes(rv) { var r = rv && rv.resume; return r && r.retraitRefuse ? ' \u26a0 Lecture partielle des ventes : ' + r.retraitRefuse + ' RDR connus du site n\\'ont pas \u00e9t\u00e9 revus \u2014 ils sont conserv\u00e9s ; relancez le favori plus tard.' : ''; } function lots(liste, taille) { var out = []; for (var i = 0; i < liste.length; i += taille) out.push(liste.slice(i, i + taille)); return out; } function vwCadre(chemin, opts) { return new Promise(function (res, rej) { var f = document.createElement('iframe'); f.setAttribute('style', 'position:fixed;width:1400px;height:900px;left:-3000px;top:0;opacity:0;pointer-events:none;border:0;'); f.src = chemin; document.body.appendChild(f); var recus = [], debut = Date.now(), pose = false, fini = false; var finir = function (err) { if (fini) return; fini = true; try { f.remove(); } catch (e) {} if (err) rej(err); else res(recus); }; (function sonder() { if (fini) return; if (arrete) { finir(new Error('arr\u00eat\u00e9')); return; } try { var w = f.contentWindow; if (!pose && w && w.location && w.location.href.indexOf(opts.dans) >= 0 && w.XMLHttpRequest) { pose = true; var P = w.XMLHttpRequest.prototype, op = P.open, se = P.send; P.open = function (m, u) { var url = String(u); if (opts.url) url = opts.url(url); this.__amx = url; arguments[1] = url; return op.apply(this, arguments); }; P.send = function (b) { var x = this; if (opts.corps && typeof b === 'string') { b = opts.corps(x.__amx, b); arguments[0] = b; } var corpsEnvoye = typeof b === 'string' ? b : ''; x.addEventListener('load', function () { recus.push({ url: x.__amx, texte: x.responseText || '', corpsEnvoye: corpsEnvoye }); }); return se.apply(this, arguments); }; } } catch (e) {} if (pose && opts.pret(recus)) { setTimeout(function () { finir(); }, opts.marge || 800); return; } if (Date.now() - debut > (opts.delai || 90000)) { finir(new Error('la page ' + chemin + ' ne s\\'est pas charg\u00e9e (d\u00e9lai)')); return; } setTimeout(sonder, pose ? 300 : 5); })(); }); } function vwRid(url) { try { return String(new URL(url, location.href).searchParams.get('p_p_resource_id') || ''); } catch (e) { return ''; } } function vwJson(r) { if (!r) return null; try { return JSON.parse(r.texte); } catch (e) { return null; } } function vwMontant(v) { if (v && typeof v === 'object') { var k = ['amount', 'value', 'montant', 'total'].filter(function (x) { return v[x] !== undefined && v[x] !== null; })[0]; return k ? nombre(v[k]) : null; } return nombre(v); } function vwPersonne(v) { if (!v) return ''; if (typeof v === 'string') return vwFix(v); if (typeof v === 'object') return vwFix([v.firstName || v.prenom, v.lastName || v.nom].filter(Boolean).join(' ') || v.name || v.fullName || ''); return ''; } function vwFix(s) { s = texte(s); if (/[\u00c3\u00c2]/.test(s)) { try { return decodeURIComponent(escape(s)); } catch (e) {} } return s; } function vwNom(s) { return vwFix(s).toLowerCase().replace(/(^|[\\s\\-])([a-z\u00e0-\u00ff])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\\b(Gti|Gli|R|Id\\.\\d+|Id\\.buzz|Tsi|Tdi|Awd)\\b/g, function (m) { return m.toUpperCase().replace('ID.BUZZ', 'ID. Buzz'); }); } var VW_ETAPES = { VEH_MILESTONE_ORDERED: 'Command\u00e9', VEH_MILESTONE_PROD_COMPLETE: 'Production termin\u00e9e', VEH_MILESTONE_FACTORY_OUTBOUND: 'Sortie de l\\'usine', VEH_MILESTONE_PORT_ARRIVED: 'Arriv\u00e9 au port', VEH_MILESTONE_IN_TRANSIT: 'En transit', VEH_MILESTONE_DELIVERED: 'Livr\u00e9 chez le concessionnaire' }; function vwDealer(liste) { var cpt = {}, noms = {}, best = '', n = 0; (liste || []).forEach(function (v) { var c = texte(v && (v.billToDealerCode || v.shipToDealerCode)); if (!c) return; cpt[c] = (cpt[c] || 0) + 1; if (!noms[c]) noms[c] = vwFix(v.billToDBA || v.shipToDBA); if (cpt[c] > n) { n = cpt[c]; best = c; } }); return { code: best, nom: noms[best] || 'Volkswagen Brossard' }; } function vwPersonnel(j) { var ix = {}; (Array.isArray(j) ? j : []).forEach(function (p) { if (!p || typeof p !== 'object') return; var nom = vwFix([p.firstName, p.lastName].filter(Boolean).join(' ')); if (!nom) return; (p.appIdentifiers || []).forEach(function (a) { if (a && texte(a.id)) ix[texte(a.id)] = nom; }); }); return ix; } function vwVersion(s) { return vwNom(s).replace(/(\\d[.,]\\d)\\s*tsi\\b/gi, '$1 TSI').replace(/\\bTsi\\b/g, 'TSI').replace(/\\b4motion\\b/gi, '4MOTION'); } async function passageOmc() { if (!/\\/omdjct\\//.test(location.pathname)) { erreur('Ouvrez la console OMC de VW (VW Now \u203a OMC Order Management Console (Dealer)), puis recliquez le favori.'); return; } var base = '/omdjct/fr/group/omd-can-vw-dealer/'; dire('gestion du pipeline (stock et commandes)\u2026', 6); var rp = await vwCadre(base + 'pipeline-management', { dans: 'pipeline-management', pret: function (l) { return l.some(function (r) { return /pipeline_management\\/vehicles\\/view/.test(vwRid(r.url)); }); } }); var veh = vwJson(rp.filter(function (r) { return /pipeline_management\\/vehicles\\/view/.test(vwRid(r.url)); })[0]); if (!Array.isArray(veh)) throw new Error('la console OMC n\\'a pas renvoy\u00e9 le pipeline (session expir\u00e9e ? rechargez la page OMC, puis recliquez le favori)'); var dl = vwDealer(veh); var stock = [], commandes = {}, enStock = 0, transit = 0, demos = 0, nCmd = 0; veh.forEach(function (v) { var vin = texte(v.vin).toUpperCase(), cle = texte(v.vehicleMilestoneKey), etape = VW_ETAPES[cle] || vwFix(v.etaStatus) || cle; var modele = vwNom(v.carlineFamilyDesc), version = vwVersion(v.trimShort || v.modelDesc); if (modele && version.toUpperCase().indexOf(modele.toUpperCase()) === 0) version = version.slice(modele.length).trim(); var client = vwPersonne(v.customerName); var extra = { etape: etape, code: cle, eta: texte(v.eta || v.etaDealerDeliveryDate), commande: texte(v.commNum), typeCommande: texte(v.orderType), client: client, pdsf: vwMontant(v.msrp), options: (v.factoryOptions || []).join(' '), origine: texte(v.origin), prochainArret: vwFix(v.nextPointOfRest), commentaire: vwFix(v.inventoryComments), retenue: v.stopSaleHold ? 'oui' : '', echange: texte(v.tradeStatus), venteRapportee: texte(v.reportASaleStatus), statutCommande: texte(v.orderStatus), carburant: texte(v.fuelType) }; if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || cle === 'VEH_MILESTONE_ORDERED') { var k = [v.modelYear, modele, version, vwFix(v.extColor), texte(v.orderType)].join('|'); var c = commandes[k] || (commandes[k] = { annee: v.modelYear, marque: 'Volkswagen', modele: modele, modelNum: texte(v.saleModelCode), version: version, couleur: vwFix(v.extColor), typeCommande: texte(v.orderType), n: 0, etat: 'cours' }); c.n++; nCmd++; return; } var statut, recu = '', lieu = ''; if (cle === 'VEH_MILESTONE_DELIVERED') { statut = v.demoServiceDate ? 'DEMO' : 'EN-INVENT.'; recu = texte(v.dealerDeliveryDate).slice(0, 10); lieu = vwFix(v.currentLocation) || dl.nom; if (statut === 'DEMO') demos++; else enStock++; } else { statut = 'TRANSIT'; transit++; lieu = vwFix(v.currentLocation); } stock.push({ vin: vin, annee: v.modelYear, marque: 'Volkswagen', modele: modele, modelNum: texte(v.saleModelCode), version: version, carrosserie: '', couleur: vwFix(v.extColor), couleurCode: texte(v.extColorCode), couleurInt: vwFix(v.intColor), emplacement: statut === 'TRANSIT' ? [lieu, etape].filter(Boolean).join(' \u2014 ') : (lieu || etape), statut: statut, statutLibelle: statut, recu: recu, jours: nombre(v.stockAge), stock: '', prix: vwMontant(v.msrp), coutFacture: null, memo: client ? 'Client : ' + client : '', extra: extra }); }); var vus = {}; stock.forEach(function (x) { vus[x.vin] = true; }); var court = vwJson(rp.filter(function (r) { return /courtesy_delivery_vehicles\\/view/.test(vwRid(r.url)); })[0]); (Array.isArray(court) ? court : []).forEach(function (v) { var vin = texte(v.vin).toUpperCase(); if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || vus[vin]) return; var modele = vwNom(v.carlineFamilyDesc), version = vwVersion(v.trimShort || v.modelDesc); if (modele && version.toUpperCase().indexOf(modele.toUpperCase()) === 0) version = version.slice(modele.length).trim(); demos++; vus[vin] = true; stock.push({ vin: vin, annee: v.modelYear, marque: 'Volkswagen', modele: modele, modelNum: texte(v.saleModelCode), version: version, carrosserie: '', couleur: vwFix(v.extColor), couleurCode: texte(v.extColorCode), couleurInt: vwFix(v.intColor), emplacement: 'Courtoisie \u2014 ' + (vwFix(v.currentLocation) || dl.nom), statut: 'DEMO', statutLibelle: 'DEMO', recu: texte(v.dealerDeliveryDate).slice(0, 10), jours: nombre(v.stockAge), stock: '', prix: vwMontant(v.msrp), coutFacture: null, memo: 'V\u00e9hicule de courtoisie', extra: { etape: 'Courtoisie', code: texte(v.vehicleMilestoneKey), commande: texte(v.commNum), typeCommande: texte(v.orderType), pdsf: vwMontant(v.msrp), options: (v.factoryOptions || []).join(' '), courtoisie: 'oui' } }); }); if (arrete) return; dire('stock transmis au site (' + stock.length + ' NIV)\u2026', 30); var rs = verifier(await envoyer({ action: 'constructeurImporter', source: 'vw', dealer: dl.code, nomConcession: dl.nom, phase: 'stock', lignes: stock }), 'le stock'); verifier(await envoyer({ action: 'constructeurImporter', source: 'vw', dealer: dl.code, nomConcession: dl.nom, phase: 'commandes', lignes: Object.keys(commandes).map(function (k) { return commandes[k]; }) }), 'les commandes'); if (arrete) return; var d0 = new Date(); d0.setFullYear(d0.getFullYear() - 1); d0.setDate(1); var depuis = iso(d0); dire('ventes d\u00e9clar\u00e9es depuis le ' + depuis + '\u2026', 45); var rv = await vwCadre(base + 'reported-sales-history', { dans: 'reported-sales-history', url: function (u) { return /reported_sales_history.{1,3}sales.{1,3}view/.test(u) ? u.replace(/(_p\\d+_startDate=)[0-9-]+/, '$1' + depuis) : u; }, pret: function (l) { return l.some(function (r) { return /reported_sales_history\\/sales\\/view/.test(vwRid(r.url)); }); }, marge: 1500 }); var ventesBrut = vwJson(rv.filter(function (r) { return /reported_sales_history\\/sales\\/view/.test(vwRid(r.url)); })[0]); var perso = vwPersonnel(vwJson(rv.filter(function (r) { return /dealer-?personnel/.test(vwRid(r.url)); })[0])); var ventes = (Array.isArray(ventesBrut) ? ventesBrut : []).map(function (x) { var modele = vwNom(x.carlineFamilyDesc), version = vwVersion(x.saleModelDesc); if (modele && version.toUpperCase().indexOf(modele.toUpperCase()) === 0) version = version.slice(modele.length).trim(); var vend = texte(x.salesPersonPduId), vend2 = texte(x.salesPersonId); return { vin: texte(x.vin).toUpperCase(), annee: x.modelYear, marque: 'Volkswagen', modele: modele, version: version, client: vwPersonne(x.ownerName) || vwPersonne(x.customerName), dateVente: texte(x.reportedDate).slice(0, 10) || texte(x.vehicleSaleDate).slice(0, 10), livraison: texte(x.customerDeliveryDate).slice(0, 10), dateRdr: texte(x.reportedDate).slice(0, 10), typeVente: x.dealerDelivered === false ? 'Livr\u00e9 par un autre concessionnaire' : 'D\u00e9tail', typeCode: texte(x.kindOfSale) + '/' + texte(x.financeType), saisiPar: '', conseiller: perso[vend] || perso[vend2] || vend2 || vend, statut: x.reinstateDate ? 'r\u00e9int\u00e9gr\u00e9e' : 'd\u00e9clar\u00e9e', dateRetour: texte(x.reinstateDate).slice(0, 10), reference: texte(x.commNum),    periode: '', dealer: dl.code, nomConcession: dl.nom, vehicule: [x.modelYear, 'Volkswagen', modele, version].filter(Boolean).join(' ') }; }).filter(function (x) { return /^[A-HJ-NPR-Z0-9]{17}$/.test(x.vin); }); var lotsV = lots(ventes, TAILLE_LOT), nV = 0, rvr = null; for (var j = 0; j < lotsV.length; j++) { if (arrete) return; rvr = verifier(await envoyer({ action: 'constructeurImporter', source: 'vw', dealer: dl.code, nomConcession: dl.nom, phase: 'ventes', lignes: lotsV[j], dernier: j === lotsV.length - 1, depuis: depuis, passage: PASSAGE }), 'un lot de ventes'); nV += lotsV[j].length; dire('ventes d\u00e9clar\u00e9es : ' + nV + ' / ' + ventes.length + ' transmises', 50 + 45 * nV / Math.max(1, ventes.length)); } var r = rs.resume || {}; dire('termin\u00e9 : ' + dl.nom + ' \u2014 ' + stock.length + ' v\u00e9hicules (' + enStock + ' en stock, ' + demos + ' d\u00e9mos, ' + transit + ' en route) \u00b7 ' + nCmd + ' commande' + (nCmd > 1 ? 's' : '') + ' sans NIV' + (r.initial ? ' \u2014 premier import' : ' \u00b7 ' + (r.arrivees || 0) + ' arriv\u00e9e' + (r.arrivees > 1 ? 's' : '') + ', ' + (r.sorties || 0) + ' sortie' + (r.sorties > 1 ? 's' : '')) + ' \u00b7 ' + ventes.length + ' ventes d\u00e9clar\u00e9es sur 12 mois.' + alerteVentes(rvr) + ' Voir Inventaire \u203a Neufs \u203a Manufacturier sur le site.', 100); } var CEM_PERIODES = [['MTD', '2'], ['3M', '20'], ['12M', '22']]; function cemTexte(h) { var d = new DOMParser().parseFromString(String(h || ''), 'text/html'); Array.prototype.forEach.call(d.querySelectorAll('script, style'), function (s) { s.remove(); }); return texte(d.body.textContent).replace(/\\s+/g, ' '); } function cemApres(t, re) { var m = re.exec(t); return m ? nombre(m[1].replace(',', '.')) : null; } function cemCase(j) { if (!j || !j.score) return null; var t = cemTexte(j.progressData), dist = {}; [5, 4, 3, 2, 1].forEach(function (n) { var m = new RegExp('(?:^|\\\\s)' + n + '\\\\s+(\\\\d+)\\\\s*%').exec(t); if (m) dist[n] = parseInt(m[1], 10); }); return { score: nombre(j.score.numericValue), precedent: cemApres(t, /PR[\u00c9E]C[\u00c9E]DENT\\s+(-?[\\d,.]+)/i), completion: cemApres(t, /C\\.R\\.%\\s+([\\d,.]+)/), reponse: cemApres(t, /R\\.R\\.%\\s+([\\d,.]+)/), classement: cemApres(t, /CLASSEMENT\\s+(\\d+)/i), dist: dist }; } async function cemPeriode(code) { var l = await vwCadre('/bcx/Dashboard/OverallDashboard', { dans: 'OverallDashboard', delai: 60000, marge: 2500, corps: function (u, b) { return /CallForHeaderWidget|SurveyStatistics/.test(u) ? b.replace(/^(item\\.SelectedKey=\\d+&item\\.SelectedKey=\\d{4}&item\\.SelectedKey=)\\d+(&)/, '$1' + code + '$2') : b; }, pret: function (rs) { return rs.filter(function (r) { return /CallForHeaderWidget/.test(r.url); }).length >= 6; } }); var parVue = {}; l.forEach(function (r) { if (!/CallForHeaderWidget/.test(r.url)) return; var j = vwJson(r); if (!j) return; var m = /(?:^|&)ViewName=([^&]*)/.exec(r.corpsEnvoye || ''); parVue[(j.widgetName || (m && decodeURIComponent(m[1])) || '').toLowerCase()] = j; }); return { parVue: parVue, brut: l }; } async function passageCemVw() { if (!/\\/bcx\\//i.test(location.pathname)) { erreur('Ouvrez le portail 5-Star CEM de VW (VW Now \u203a 5-Star CEM Portal), puis recliquez le favori.'); return; } var mv = /Vue\\s*:\\s*(\\d+)\\s*-\\s*([^\\n]+?)\\s*(?:ALLARD|$|\\n)/i.exec(document.body.innerText || ''), vue = mv ? mv[1] : '', nom = mv ? texte(mv[2]).replace(/\\s+[A-Z]{4,}$/, '') : ''; if (!nom) nom = 'Volkswagen Brossard'; var scores = []; for (var i = 0; i < CEM_PERIODES.length; i++) { if (arrete) return; dire('scores \u00b7 ' + CEM_PERIODES[i][0] + '\u2026', 8 + 28 * i); var r = await cemPeriode(CEM_PERIODES[i][1]), pv = r.parVue; var trouve = function (re) { var k = Object.keys(pv).filter(function (x) { return re.test(x); })[0]; return k ? pv[k] : null; }; var V = cemCase(trouve(/^sales5star$/)), S = cemCase(trouve(/^services?5star$/)), PR = cemCase(trouve(/^product5star$/)), CPO = cemCase(trouve(/^cpo5star$/)), SOC = cemCase(trouve(/^socialreviews/)); var N = trouve(/^brandnps$/), nt = N ? cemTexte(N.npsData) : '', npsVal = N ? nombre((/\"?value\"?\\s*:\\s*\"?(-?\\d+(?:\\.\\d+)?)/.exec(String(N.npsData || '')) || [])[1]) : null; var kpi = function (titre, c) { return c && c.score ? { titre: titre, valeur: c.score, cible: null, n: null, changement: c.precedent } : null; }; var ligne = function (type, c, kpis) { return c ? { periode: CEM_PERIODES[i][0], type: type, score: c.score, cibleEcart: null, district: null, zone: null, national: null, rangDistrict: c.classement !== null ? String(c.classement) : '', rangZone: '', rangNational: '', changement: c.precedent, sondages: null, tauxReponse: c.reponse, promoteurs: c.dist[5] !== undefined ? c.dist[5] : null, passifs: c.dist[4] !== undefined ? c.dist[4] : null, detracteurs: (c.dist[3] || 0) + (c.dist[2] || 0) + (c.dist[1] || 0), nps: null, recommandation: null, kpis: kpis.filter(Boolean), echelle: 'etoiles' } : null; }; [ligne('ventes', V, [kpi('Produit (5 \u00e9toiles)', PR), kpi('Occasion certifi\u00e9e (5 \u00e9toiles)', CPO), kpi('Avis en ligne (5 \u00e9toiles)', SOC)]), ligne('service', S, [])].forEach(function (x) { if (x) scores.push(x); }); if (npsVal !== null) scores.push({ periode: CEM_PERIODES[i][0], type: 'combine', score: npsVal, cibleEcart: null, district: null, zone: null, national: null, rangDistrict: '', rangZone: '', rangNational: '', changement: cemApres(nt, /PR[\u00c9E]C[\u00c9E]DENT\\s+(-?[\\d,.]+)/i), sondages: null, tauxReponse: cemApres(nt, /R\\.R\\.%\\s+([\\d,.]+)/), promoteurs: cemApres(nt, /PROMOTEUR\\s+(\\d+)\\s*%/i), passifs: cemApres(nt, /PASSIF\\s+(\\d+)\\s*%/i), detracteurs: cemApres(nt, /D[\u00c9E]TRACTEUR\\s+(\\d+)\\s*%/i), nps: npsVal, recommandation: cemApres(nt, /PROMOTEUR\\s+(\\d+)\\s*%/i), kpis: [], echelle: 'irc' }); } try { dire('remise de la p\u00e9riode d\\'origine (1 mois)\u2026', 90); await cemPeriode('2'); } catch (e) {} if (!scores.length) throw new Error('aucun score lu dans le tableau de bord global du 5-Star CEM'); verifier(await envoyer({ action: 'csiImporter', source: 'vw', vue: vue || nom, nomConcession: nom, phase: 'scores', lignes: scores }), 'les scores'); var mtd = scores.filter(function (s) { return s.periode === 'MTD'; }); dire('termin\u00e9 : ' + nom + ' \u2014 ' + mtd.map(function (s) { return (s.type === 'combine' ? 'IRC ' : s.type + ' ') + (s.score === null ? '\u2014' : String(s.score).replace('.', ',')); }).join(', ') + ' (mois en cours) \u00b7 3 et 12 mois lus aussi. Voir l\\'onglet CSI sur le site.', 100); } var GMDD_LISTES = [['LEASECTRCT', 'Portefeuille de location'], ['PAYMNTWALK', 'Portefeuille de financement'], ['OFFLEASE', '\u00c9ch\u00e9ance de location'], ['GMFPAYOFF', 'Rachat Financi\u00e8re GM'], ['DEALDRIVER', 'DealDriver']]; var GMDD_AVEC_DONNEES = { LEASECTRCT: 1, PAYMNTWALK: 1 }; var GMDD_ORDRE = 'RRSLS_fl, RRSVC_fl, FCHOT_fl, LCHOT_fl, IMNIMS_fl, FCLONG_fl, SVCDUE_fl, LCKM_FL, LCEQ_FL, LOWKM_FL, order_nbr, lead_dt DESC, full_name'; var GMDD_ETATS = { ON: 'Ouvert', IP: 'En cours', CW: 'Ferm\u00e9 et obtenu', CL: 'Ferm\u00e9 et perdu', CC: 'Ferm\u00e9 - impossible de communiquer', RS: 'Recycl\u00e9 / p\u00e9rim\u00e9', EX: 'Exportation' }; var GMDD_MOIS = [[/^janv/, 1], [/^f[\u00e9e]v/, 2], [/^mars/, 3], [/^avr/, 4], [/^mai/, 5], [/^juin/, 6], [/^juil/, 7], [/^ao[u\u00fb]/, 8], [/^sept/, 9], [/^oct/, 10], [/^nov/, 11], [/^d[\u00e9e]c/, 12]]; async function gmddSvc(nom, args) { var j = await appel('/ws/lm/LM.svc/' + nom, { corps: JSON.stringify(args), entetes: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' } }); var d = j && j.d !== undefined ? j.d : j; if (typeof d === 'string') { if (d === '' || d === '-1') return null; try { d = JSON.parse(d); } catch (e) { throw new Error('r\u00e9ponse illisible (' + nom + ')'); } } return d; } async function gmddIds() { if (window.lm && lm.container && typeof lm.container.DealerID === 'function') return { D: lm.container.DealerID(), U: lm.container.UserID(), html: '' }; var r = await fetch('/lm/Lead/myLeadLists.aspx', { credentials: 'include' }); var h = await r.text(); var m = /lm\\.initModule\\(\\s*(\\d+)\\s*,\\s*(\\d+)/.exec(h); if (!m) { var e = new Error('la session GM Dealer Direct a expir\u00e9 : reconnectez-vous, puis recliquez le signet'); e.session = true; throw e; } return { D: Number(m[1]), U: Number(m[2]), html: h }; } function gmddConcession(html) { var lire = function (racine) { return Array.prototype.map.call(racine.querySelectorAll('a[href*=\"dealerDefault\"]'), function (a) { return texte(a.textContent); }).filter(function (t) { return /[A-Za-z\u00c0-\u00ff]{3}/.test(t) && !/param[e\u00e8]tres|admin_panel|settings/i.test(t); }); }; var noms = lire(document); if (!noms.length && html) noms = lire(new DOMParser().parseFromString(html, 'text/html')); return noms[0] || ''; } function gmddNombre(v) { if (v === null || v === undefined || v === '' || v === -1) return null; if (typeof v === 'number') return isNaN(v) ? null : v; var s = String(v).trim(), neg = /^\\(.*\\)$/.test(s) || /^-/.test(s); s = s.replace(/[()\\s\u00a0\u202f$-]/g, ''); if (/,\\d{1,2}$/.test(s) && s.indexOf('.') < 0) s = s.replace(/,(\\d{1,2})$/, '.$1'); s = s.replace(/,/g, ''); var n = parseFloat(s); return isNaN(n) ? null : (neg ? -Math.abs(n) : n); } function gmddMois(t) { t = String(t || '').toLowerCase(); for (var i = 0; i < GMDD_MOIS.length; i++) if (GMDD_MOIS[i][0].test(t)) return GMDD_MOIS[i][1]; return 0; } function gmddDate(v) { var s = texte(v); if (!s) return ''; var m = /\\/Date\\((-?\\d+)/.exec(s); if (m) { var n = Number(m[1]); if (n <= 0) return ''; var d = new Date(n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); } var f = /^(\\d{1,2})\\s+([^\\s\\d.]+)\\.?\\s+(\\d{4})/.exec(s); if (f && gmddMois(f[2])) return f[3] + '-' + ('0' + gmddMois(f[2])).slice(-2) + '-' + ('0' + f[1]).slice(-2); var g = /^([^\\s\\d.]+)\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})/.exec(s); if (g && gmddMois(g[1])) return g[3] + '-' + ('0' + gmddMois(g[1])).slice(-2) + '-' + ('0' + g[2]).slice(-2); return ''; } function gmddCasse(t) { return texte(t).toLowerCase().split(' ').map(function (w) { return /\\d/.test(w) || w.length <= 2 || w === 'gmc' ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1); }).join(' '); } function gmddDetails(det) { var o = {}; (Array.isArray(det) ? det : []).forEach(function (s) { (s.SubTitles || []).forEach(function (st) { (st.SubTitleData || []).forEach(function (d) { o[texte(d.Label).toLowerCase()] = d.Value; }); }); }); var v = function (re) { var k = Object.keys(o).filter(function (x) { return re.test(x); })[0]; return k ? o[k] : null; }; return { type: texte(v(/^type de contrat/)), debut: gmddDate(v(/date de d[\u00e9e]but/)), fin: gmddDate(v(/^date d.{1,3}[\u00e9e]ch[\u00e9e]ance/)), terme: gmddNombre(v(/^dur[\u00e9e]e/)), taux: gmddNombre(v(/^taux/)), paiement: gmddNombre(v(/^mensualit/)), depot: gmddNombre(v(/^versement initial/)), residuel: gmddNombre(v(/^r[\u00e9e]siduel/)), rachat: gmddNombre(v(/^rachat$/)), rachatTaxes: gmddNombre(v(/^rachat \\(taxe/)), reprise: gmddNombre(v(/^[\u00e9e]valuation de la reprise/)), avoirNet: gmddNombre(v(/^avoir net$/)), kmContrat: gmddNombre(v(/^km du contrat/)), kmEstime: gmddNombre(v(/^km estimatif/)), kmFin: gmddNombre(v(/^km pr[\u00e9e]vu/)), coutDepassement: gmddNombre(v(/^co[\u00fbu]t km overage/)), usure: texte(v(/^usure/)), vin: texte(v(/^niv$/)).toUpperCase(), marque: texte(v(/^marque/)), modele: texte(v(/^mod[\u00e8e]le$/)), codeModele: texte(v(/^code de mod/)), annee: texte(v(/^ann[\u00e9e]e mod/)), pdsf: gmddNombre(v(/^pdsf/)), representant: texte(v(/^repr[\u00e9e]sentant/)), plusLeNiv: texte(v(/plus ce niv/)) }; } function gmddScenarios(liste) { return (Array.isArray(liste) ? liste : []).map(function (s) { var nom = texte(s.SCENARIO_NAME_FR || s.SCENARIO_NAME); return { type: /financ/i.test(texte(s.CONTRACT_TYPE) + ' ' + nom) ? 'financement' : 'location', groupe: /altern/i.test(nom) ? 'alternatif' : 'semblable', terrain: /LOT/i.test(texte(s.SCENARIO_SRC_CD)) || /terrain/i.test(nom), vehicule: [texte(s.MODEL_YEAR), gmddCasse(s.MAKE), gmddCasse(s.MODEL), texte(s.TRIM)].filter(Boolean).join(' '), code: [texte(s.DESIGNATOR), texte(s.PACKAGE_CODE)].filter(Boolean).join(' '), mensualite: gmddNombre(s.MONTHLY_PAYMENT), terme: gmddNombre(s.SELECTED_TERM), taux: gmddNombre(s.SELECTED_RATE) }; }).filter(function (p) { return p.mensualite; }); } var GMDD_PROMO_CATS = { CAMPAIGN: 'campagne', IMOFFERS: 'offre' }; var GMDD_PROMO_JOURS = 60; function gmddTexteHtml(h) { try { return texte(new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent).replace(/\\s+/g, ' ').slice(0, 1500); } catch (e) { return ''; } } function gmddAujourdhui() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); } function gmddMoinsJours(n) { var d = new Date(Date.now() - n * 86400000); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); } function gmddOffre(det) { var o = {}; (Array.isArray(det) ? det : []).forEach(function (s) { (s.SubTitles || []).forEach(function (st) { (st.SubTitleData || []).forEach(function (d) { o[texte(d.Label).toLowerCase().replace(/[\u2019`]/g, \"'\")] = d.Value; }); }); }); var v = function (re) { var k = Object.keys(o).filter(function (x) { return re.test(x); })[0]; return k ? o[k] : null; }; return { montant: gmddNombre(v(/^montant du prix/)), debut: gmddDate(v(/^d[\u00e9e]but de l'offre/)), fin: gmddDate(v(/^expiration de l'offre/)), offre: texte(v(/^description d'offre/)).slice(0, 300), moyen: texte(v(/^moyen$/)).slice(0, 40), code: texte(v(/^code de ch[\u00e8e]que/)).slice(0, 40), entree: gmddDate(v(/^date d'entr[\u00e9e]e/)), representant: texte(v(/^repr[\u00e9e]sentant$/)).slice(0, 60), vin: texte(v(/^niv$/)).toUpperCase(), annee: texte(v(/^ann[\u00e9e]e mod/)), marque: gmddCasse(v(/^marque$/)), modele: gmddCasse(v(/^mod[\u00e8e]le$/)) }; } function gmddEnCours(of, l) { var auj = gmddAujourdhui(); if (of.fin) return of.fin >= auj; var ref = of.debut || of.entree || gmddDate(l.LEAD_DT); return !ref || ref >= gmddMoinsJours(GMDD_PROMO_JOURS); } async function gmddPromotions(D, U, nom) { dire('promotions \u00b7 liste des campagnes\u2026', 88); var toutes = await gmddSvc('getLeadsList', { dealerID: D, userID: U, assigneeID: 0, leadType: 'ALL' }); var campagnes = (Array.isArray(toutes) ? toutes : []).filter(function (x) { return GMDD_PROMO_CATS[texte(x.CATEGORY).toUpperCase()]; }).map(function (x) { return { code: texte(x.SOURCE_CD || x.LEAD_SOURCE_CD), nom: texte(x.NAME_RESOURCE_CD_TEXT).slice(0, 120), type: /SERVICE/i.test(texte(x.LEAD_TYPE_CD)) ? 'service' : 'vente', genre: GMDD_PROMO_CATS[texte(x.CATEGORY).toUpperCase()], description: gmddTexteHtml(x.DESC_RESOURCE_CD_TEXT), maj: gmddDate(x.LAST_LEAD_ARRIVAL_DT), clients: 0, enCours: 0 }; }).filter(function (c) { return c.code; }); var pistes = []; for (var i = 0; i < campagnes.length; i++) { var c = campagnes[i], page = 1, total = 0, ls = []; do { if (arrete) return null; dire('promotions \u00b7 ' + c.nom + '\u2026', 88 + Math.round(4 * i / Math.max(1, campagnes.length))); var a = await gmddSvc('searchLeads', { dealerID: D, userID: U, assigneeID: 0, pageSize: 100, currentPage: page, leadTypeCD: c.type === 'service' ? 'SERVICE' : 'SALE', leadCategoryCD: '', leadSourceCD: c.code, leadStatusCD: [], leadHighlights: [], customerName: '', vin: '', modelYear: '', model: '', orderBy: GMDD_ORDRE }); ls = (a && a.LeadDetails) || []; total = a ? Number(a.totalLeads) || 0 : 0; ls.forEach(function (l) { pistes.push({ c: c, l: l }); }); page++; } while (ls.length && (page - 1) * 100 < total && page <= 20); c.clients = pistes.filter(function (x) { return x.c === c; }).length; } var revus = [], connues = null, ajd = new Date().toISOString().slice(0, 10), cleEch = 'amxGmddEchues_' + D, ech = {}; try { ech = JSON.parse(localStorage.getItem(cleEch) || '{}') || {}; } catch (e) { ech = {}; } Object.keys(ech).forEach(function (k) { if (Date.now() - ech[k] > 30 * 864e5) delete ech[k]; }); try { dire('promotions \u00b7 fiches d\u00e9j\u00e0 connues\u2026', 92); var rc = await envoyer({ action: 'constructeurImporter', source: 'gm', dealer: 'gmdd-' + D, nomConcession: nom, phase: 'promotionsConnues' }); if (rc && rc.ok !== false && rc.connues) connues = rc.connues; } catch (e) { connues = null; } var aLirePromo = pistes.filter(function (x) { var k = x.c.code + '|' + String(x.l.LEAD_ID); if (connues) { var o = connues[k]; if (o && (!o.fin || o.fin >= ajd) && o.luLe && Date.now() - Date.parse(o.luLe) < 14 * 864e5) { revus.push(k); x.c.enCours++; return false; } } if (ech[k]) return false; return true; }); var dejaEchues = pistes.length - aLirePromo.length - revus.length; var lignes = [], n = 0, echues = 0, erreurs = 0; async function lireUne(x) { var l = x.l, c = x.c; var of = gmddOffre(await gmddSvc('getLeadDetails', { dealerID: D, userID: U, leadID: l.LEAD_ID, leadSourceCD: l.LEAD_SOURCE_CD || c.code })); if (!gmddEnCours(of, l)) { echues++; ech[c.code + '|' + String(l.LEAD_ID)] = Date.now(); return; } var sc = await gmddSvc('getLeadScenarios', { dealerID: D, userID: U, leadID: l.LEAD_ID, scenarioLeadID: l.LEAD_ID, scenarioLeadSourceCD: l.LEAD_SOURCE_CD || c.code }); var pw = (sc && sc.PaymentWalkDetails) || {}; var prenom = texte(pw.FirstName), nomC = texte(pw.LastName); if (!prenom && !nomC) nomC = texte(l.FULL_NAME); c.enCours++; lignes.push({ campagne: c.code, leadId: String(l.LEAD_ID), consumerId: String(l.CONSUMER_ID || ''), prenom: prenom, nom: nomC, telephone: texte(pw.PhoneCell) || texte(pw.PhoneHome) || texte(pw.PhoneDay), courriel: texte(pw.EmailAddress).toLowerCase(), ville: gmddCasse(pw.City), province: texte(pw.Province), codePostal: texte(pw.PostalCD), vin: texte(pw.VIN || of.vin).toUpperCase(), annee: texte(pw.ModelYear || of.annee), marque: gmddCasse(pw.Make || of.marque), modele: gmddCasse(pw.Model || of.modele), montant: of.montant, debut: of.debut, fin: of.fin, offre: of.offre, moyen: of.moyen, code: of.code, entree: of.entree || gmddDate(l.LEAD_DT), representant: texte(pw.SalesPerson) || of.representant, etatLead: GMDD_ETATS[l.LEAD_STATUS_CD] || texte(l.LEAD_STATUS_CD_TEXT), ndnc: (pw.DNCCanada === 'Y' || pw.DonotMarketDLR === 'Y') ? 'oui' : 'non' }); } async function travailleur() { while (n < aLirePromo.length && !arrete) { var x = aLirePromo[n++]; try { await lireUne(x); } catch (e) { if (e && e.session) throw e; erreurs++; } dire('promotions \u00b7 fiches nouvelles ' + Math.min(n, aLirePromo.length) + ' / ' + aLirePromo.length + ' (' + revus.length + ' d\u00e9j\u00e0 \u00e0 jour)\u2026', 92 + Math.round(5 * n / Math.max(1, aLirePromo.length))); } } await Promise.all([travailleur(), travailleur(), travailleur(), travailleur(), travailleur()]); if (arrete) return null; try { localStorage.setItem(cleEch, JSON.stringify(ech)); } catch (e) {} var LOT = 200, resume = {}; for (var j = 0; j === 0 || j < lignes.length; j += LOT) { var dernier = j + LOT >= lignes.length; dire('promotions \u00b7 envoi au site\u2026', 98); var rep = await envoyer({ action: 'constructeurImporter', source: 'gm', dealer: 'gmdd-' + D, nomConcession: nom, phase: 'promotions', campagnes: j === 0 ? campagnes : null, lignes: lignes.slice(j, j + LOT), revus: j === 0 ? revus : null, dernier: dernier, passage: PASSAGE, lues: pistes.length, echues: echues }); if (rep && rep.ok === false && /Phase inconnue/i.test(rep.erreur || '')) return { erreur: 'le script du site n\\'est pas \u00e0 jour (Promotions.gs) : il faut le d\u00e9ployer' }; verifier(rep, 'les promotions'); if (dernier) resume = rep.resume || {}; } return { campagnes: campagnes.length, clients: pistes.length, enCours: lignes.length + revus.length, nouvelles: aLirePromo.length, dejaAJour: revus.length + dejaEchues, echues: echues, erreurs: erreurs, appariees: resume.appariees }; } function gmddTextePromo(p) { if (!p) return ''; if (p.erreur) return '\u26a0 Promotions pas lues : ' + p.erreur + '. '; return 'Promotions : ' + p.enCours + ' client(s) avec une offre en cours dans ' + p.campagnes + ' campagne(s)' + (p.dejaAJour ? ' (' + p.nouvelles + ' fiche(s) lue(s), ' + p.dejaAJour + ' d\u00e9j\u00e0 \u00e0 jour)' : '') + (p.echues ? ' (' + p.echues + ' offre(s) \u00e9chue(s) laiss\u00e9e(s) de c\u00f4t\u00e9)' : '') + (p.appariees !== undefined ? ', ' + p.appariees + ' dans la base d\\'\u00e9quit\u00e9' : '') + '. '; } function gmddCompte(l, sc, det, listes) { var pw = (sc && sc.PaymentWalkDetails) || {}; var vin = texte(pw.VIN || det.vin).toUpperCase(); var paiement = gmddNombre(pw.CurrentMonthlyPayment) || det.paiement; if (!vin && !paiement) return null; var methode = texte(pw.PaymentMethod).toUpperCase(); var prenom = texte(pw.FirstName), nom = texte(pw.LastName); if (!prenom || !nom) { nom = texte(l.FULL_NAME) || [prenom, nom].join(' ').trim(); prenom = ''; } var tel = texte(pw.PhoneCell) || texte(pw.PhoneHome) || texte(pw.PhoneDay); var taux = gmddNombre(pw.CurrentRate); if (taux === null) taux = det.taux; var rachat = gmddNombre(pw.RemainingBalanceOwing); if (rachat === null) rachat = det.rachat; var avoir = gmddNombre(pw.EquityAmount); if (avoir === null || (avoir === 0 && det.avoirNet)) avoir = det.avoirNet; var contratActif = (texte(pw.ContractStatus) || 'A') === 'A' && !/^(oui|yes|y)$/i.test(det.plusLeNiv); return { compte: vin || ('GM' + l.CONSUMER_ID + '-' + l.LEAD_ID), leadId: String(l.LEAD_ID), listes: listes, nom: nom, prenom: prenom, telephone: tel, telephoneTravail: texte(pw.PhoneDay) !== tel ? texte(pw.PhoneDay) : '', courriel: texte(pw.EmailAddress).toLowerCase(), ville: gmddCasse(pw.City), province: texte(pw.Province), codePostal: texte(pw.PostalCD), vin: vin, annee: texte(pw.ModelYear || det.annee), marque: gmddCasse(pw.Make || det.marque), modele: gmddCasse(pw.Model || det.modele), version: texte(pw.Trim), codeModele: texte(pw.Designator || det.codeModele), pdsf: gmddNombre(pw.MSRP) || det.pdsf, neufUsage: pw.OwnerType === 'N' ? 'New' : (pw.OwnerType === 'U' ? 'Used' : ''), typeContrat: methode === 'LEASE' ? 'Location' : (/FINANCE|RETAIL|LOAN/.test(methode) ? 'Financement' : (det.type || 'Location')), terme: gmddNombre(pw.PaymentTerm) || det.terme, dateContrat: gmddDate(pw.TermStartDate) || det.debut, echeance: gmddDate(pw.TermEndDate) || det.fin, taux: taux, paiement: paiement, depot: gmddNombre(pw.DownPayment), residuel: det.residuel, valeurBmw: gmddNombre(pw.BlackValue) || gmddNombre(pw.TradeInValueAdjusted) || det.reprise, payoffBmw: rachat, rachatTaxes: gmddNombre(pw.RemainingBalanceOwingWithTax) || det.rachatTaxes, equiteBmw: avoir, kmContrat: det.kmContrat, kmEstime: gmddNombre(pw.ProjectedKM) || det.kmEstime, kmFin: det.kmFin, coutDepassement: det.coutDepassement, usure: det.usure, conseiller: texte(pw.SalesPerson) || det.representant, etatLead: GMDD_ETATS[l.LEAD_STATUS_CD] || texte(l.LEAD_STATUS_CD_TEXT), ndnc: (pw.DNCCanada === 'Y' || pw.DonotMarketDLR === 'Y') ? 'oui' : 'non', statut: contratActif ? 'Active' : 'Inactif', propositions: gmddScenarios(sc && sc.SavedScenarios) }; } async function passageGmdd() { dire('identification de la concession\u2026', 3); var ids = await gmddIds(), D = ids.D, U = ids.U; var nom = gmddConcession(ids.html); if (!nom) throw new Error('nom de la concession introuvable en haut de la page : ouvrez \u00ab Listes de clients potentiels \u00bb, puis recliquez le signet'); var parLead = {}, ordre = []; for (var i = 0; i < GMDD_LISTES.length; i++) { var src = GMDD_LISTES[i][0], page = 1, total = 0, ls = []; do { if (arrete) return; dire('listes \u00b7 ' + GMDD_LISTES[i][1] + ' (' + ordre.length + ' clients potentiels)\u2026', 4 + i * 3); var a = await gmddSvc('searchLeads', { dealerID: D, userID: U, assigneeID: 0, pageSize: 100, currentPage: page, leadTypeCD: 'SALE', leadCategoryCD: '', leadSourceCD: src, leadStatusCD: [], leadHighlights: [], customerName: '', vin: '', modelYear: '', model: '', orderBy: GMDD_ORDRE }); ls = (a && a.LeadDetails) || []; total = a ? Number(a.totalLeads) || 0 : 0; ls.forEach(function (l) { var k = String(l.LEAD_ID); if (!parLead[k]) { parLead[k] = { l: l, src: src, liste: GMDD_LISTES[i][1] }; ordre.push(k); } }); page++; } while (ls.length && (page - 1) * 100 < total && page <= 40); } var listesParClient = {}, couverts = {}; ordre.forEach(function (k) { var x = parLead[k], c = String(x.l.CONSUMER_ID || ''); (listesParClient[c] = listesParClient[c] || {})[x.liste] = 1; if (GMDD_AVEC_DONNEES[x.src]) couverts[c] = 1; }); var aLire = ordre.filter(function (k) { var x = parLead[k]; return GMDD_AVEC_DONNEES[x.src] || !couverts[String(x.l.CONSUMER_ID || '')]; }); if (!aLire.length) throw new Error('aucun client dans les listes de la Financi\u00e8re GM (portefeuille de location, de financement, \u00e9ch\u00e9ances) pour ' + nom); var revus = [], dejaAJour = 0; try { var cn = await envoyer({ action: 'constructeurImporter', source: 'gm', dealer: 'gmdd-' + D, nomConcession: nom, phase: 'portefeuilleConnus' }); var connusP = cn && cn.ok !== false && cn.connues; if (connusP) { var moisP = gmddAujourdhui().slice(0, 7), limP = gmddMoinsJours(7), vusC = {}; aLire = aLire.filter(function (k) { var x = connusP[String(parLead[k].l.LEAD_ID)]; if (!x || !x.compte || String(x.luLe || '').slice(0, 7) !== moisP || String(x.luLe || '').slice(0, 10) < limP) return true; if (!vusC[x.compte]) { vusC[x.compte] = 1; revus.push(x.compte); } dejaAJour++; return false; }); } } catch (ec) { if (ec && ec.session) throw ec; } var cleLus = 'amxGmddLus_' + D, lusMem = {}, lusCeTour = []; try { lusMem = JSON.parse(localStorage.getItem(cleLus) || '{}') || {}; } catch (eL) { lusMem = {}; } var moisL = gmddAujourdhui().slice(0, 7), limL = gmddMoinsJours(7); Object.keys(lusMem).forEach(function (k) { var d = String(lusMem[k] || ''); if (d.slice(0, 7) !== moisL || d.slice(0, 10) < limL) delete lusMem[k]; }); aLire = aLire.filter(function (k) { if (lusMem[String(parLead[k].l.LEAD_ID)]) { dejaAJour++; return false; } return true; }); var comptes = {}, vides = 0, erreurs = 0, n = 0, premiereErreur = ''; async function lireUn(k) { var x = parLead[k], l = x.l; var res = await Promise.all([ gmddSvc('getLeadScenarios', { dealerID: D, userID: U, leadID: l.LEAD_ID, scenarioLeadID: l.LEAD_ID, scenarioLeadSourceCD: l.LEAD_SOURCE_CD }), gmddSvc('getLeadDetails', { dealerID: D, userID: U, leadID: l.LEAD_ID, leadSourceCD: l.LEAD_SOURCE_CD }) ]); var c = gmddCompte(l, res[0], gmddDetails(res[1]), Object.keys(listesParClient[String(l.CONSUMER_ID || '')] || {})); lusCeTour.push(String(l.LEAD_ID)); if (!c) { vides++; return; } var anc = comptes[c.compte]; if (anc) { anc.listes = anc.listes.concat(c.listes.filter(function (t) { return anc.listes.indexOf(t) < 0; })); if (!anc.propositions.length) anc.propositions = c.propositions; } else comptes[c.compte] = c; } async function travailleur() { while (n < aLire.length && !arrete) { var k = aLire[n++]; try { await lireUn(k); } catch (e) { if (e && e.session) throw e; erreurs++; if (!premiereErreur) premiereErreur = String(e && e.message || e); } dire('fiches des clients \u00b7 ' + Math.min(n, aLire.length) + ' / ' + aLire.length + (dejaAJour ? ' (' + dejaAJour + ' d\u00e9j\u00e0 \u00e0 jour)' : '') + '\u2026', 20 + Math.round(64 * n / Math.max(1, aLire.length))); } } await Promise.all([travailleur(), travailleur(), travailleur(), travailleur(), travailleur()]); if (arrete) return; var liste = Object.keys(comptes).map(function (k) { return comptes[k]; }); if (!liste.length && !revus.length) throw new Error('aucune fiche lisible (' + aLire.length + ' lues, ' + vides + ' sans contrat' + (premiereErreur ? ', ' + premiereErreur : '') + ')'); var LOT = 150, resume = {}; for (var j = 0; j < Math.max(1, liste.length); j += LOT) { if (arrete) return; var dernier = j + LOT >= liste.length; dire('envoi au site \u00b7 ' + Math.min(j + LOT, liste.length) + ' / ' + liste.length + '\u2026', 86 + Math.round(12 * Math.min(1, (j + LOT) / liste.length))); var rep = verifier(await envoyer({ action: 'constructeurImporter', source: 'gm', dealer: 'gmdd-' + D, nomConcession: nom, phase: 'portefeuille', lignes: liste.slice(j, j + LOT), revus: j === 0 ? revus : [], dernier: dernier, passage: PASSAGE }), 'le portefeuille'); if (!rep.resume && rep.vehicules) throw new Error('le script du site n\\'est pas \u00e0 jour (Equite.gs) : il faut le d\u00e9ployer'); if (dernier) resume = rep.resume || {}; } try { var ajdL = gmddAujourdhui(); lusCeTour.forEach(function (id) { lusMem[id] = ajdL; }); localStorage.setItem(cleLus, JSON.stringify(lusMem)); } catch (eS) {} var promo = null; try { promo = await gmddPromotions(D, U, nom); } catch (ep) { if (ep && ep.session) throw ep; promo = { erreur: String(ep && ep.message || ep) }; } if (arrete) return; var nLoc = liste.filter(function (c) { return c.typeContrat === 'Location'; }).length, nScen = liste.filter(function (c) { return c.propositions.length; }).length, nEq = liste.filter(function (c) { return c.equiteBmw !== null && c.equiteBmw > 0; }).length; dire('termin\u00e9 : ' + nom + ' \u2014 ' + liste.length + ' client(s) lu(s)' + (dejaAJour ? ', ' + dejaAJour + ' d\u00e9j\u00e0 \u00e0 jour (non relus)' : '') + ' de la Financi\u00e8re GM (' + nLoc + ' locations, ' + (liste.length - nLoc) + ' financements), ' + nEq + ' en \u00e9quit\u00e9 positive selon GM, ' + nScen + ' avec sc\u00e9narios DealDriver' + (resume.inactives ? ', ' + resume.inactives + ' contrat(s) termin\u00e9(s)' : '') + (erreurs ? ' \u00b7 ' + erreurs + ' fiche(s) illisible(s)' : '') + '. ' + gmddTextePromo(promo) + 'Voir Relance \u203a \u00c9quit\u00e9 sur le site.', 100); } var VWF_REP = []; function vwfEcouter() { if (window.__amxVwfEcoute) return; window.__amxVwfEcoute = true; var P = XMLHttpRequest.prototype, ouvrir = P.open, envoyerX = P.send; P.open = function (m, u) { this.__amxU = String(u || ''); return ouvrir.apply(this, arguments); }; P.send = function () { var x = this; if (/searchPortfolio|getPortfolioManagerDetails/.test(x.__amxU || '')) x.addEventListener('load', function () { try { VWF_REP.push({ type: /searchPortfolio/.test(x.__amxU) ? 'liste' : 'detail', j: JSON.parse(x.responseText) }); } catch (e) {} }); return envoyerX.apply(this, arguments); }; } function vwfAttendre(type, avant, test, ms) { return new Promise(function (res) { var t0 = Date.now(); (function boucle() { for (var i = avant; i < VWF_REP.length; i++) if (VWF_REP[i].type === type && (!test || test(VWF_REP[i].j))) { res(VWF_REP[i].j); return; } if (arrete || Date.now() - t0 > ms) { res(null); return; } setTimeout(boucle, 150); })(); }); } function vwfCombo(liste) { return Array.prototype.filter.call(document.querySelectorAll('[role=combobox]'), function (c) { return (c.getAttribute('aria-owns') || c.getAttribute('aria-controls') || '') === liste; })[0] || null; } async function vwfChoisir(liste, index) { var cb = vwfCombo(liste); if (!cb) throw new Error('menu \u00ab ' + liste + ' \u00bb introuvable : ouvrez Portfolio Manager, puis recliquez le favori'); cb.click(); await new Promise(function (r) { setTimeout(r, 350); }); var opts = document.querySelectorAll('#' + liste + ' [role=option]'), o = opts[index]; if (!o) throw new Error('choix introuvable dans \u00ab ' + liste + ' \u00bb'); o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); o.click(); await new Promise(function (r) { setTimeout(r, 300); }); return texte(o.textContent); } function vwfFeuille(txt) { return Array.prototype.filter.call(document.querySelectorAll('div, span, td, p, a, button'), function (e) { return e.children.length === 0 && texte(e.textContent) === txt; })[0] || null; } function vwfAllerPage(n) { var p = Array.prototype.filter.call(document.querySelectorAll('.pagination-container .pagination'), function (e) { return texte(e.textContent) === String(n); })[0]; if (p) { p.click(); return true; } var c = Array.prototype.filter.call(document.querySelectorAll('a, button, li, span'), function (e) { return e.children.length === 0 && texte(e.textContent) === String(n) && !e.closest('[role=listbox]'); }); var e = c[c.length - 1]; if (!e) return false; e.click(); return true; } async function vwfParPage(nb) { if (!vwfCombo('show-count-listbox')) return; var i = Array.prototype.map.call(document.querySelectorAll('#show-count-listbox [role=option]'), function (o) { return texte(o.textContent); }).indexOf(String(nb)); if (i >= 0) await vwfChoisir('show-count-listbox', i); await new Promise(function (r) { setTimeout(r, 700); }); } function vwfFermer() { var c = document.querySelector('.c-interaction-layer__close-btn'); if (c) c.click(); } var vwfProlongee = 0; function vwfGarderSession() { var b = Array.prototype.filter.call(document.querySelectorAll('button'), function (e) { return /^(continue session|continuer la session)$/i.test(texte(e.textContent)); })[0]; if (b) { b.click(); vwfProlongee++; } } function vwfDate(v) { var m = /^(\\d{4}-\\d{2}-\\d{2})/.exec(texte(v)); return m ? m[1] : ''; } function vwfCompte(a, d) { d = d || {}; var veh = d.vehicle || {}, parties = Array.isArray(d.parties) ? d.parties : []; var ach = parties.filter(function (p) { return /buyer|primary|borrower|lessee/i.test(texte(p.PartyRoleType)) && !/co/i.test(texte(p.PartyRoleType)); })[0] || parties[0] || {}; var co = parties.filter(function (p) { return p !== ach; })[0] || null; var tels = (Array.isArray(ach.PhoneNumbers) ? ach.PhoneNumbers : []).map(function (t) { return texte(t && (t.PhoneNumber || t.Number || t.number || t.Value || t.value || (typeof t === 'string' ? t : ''))); }).filter(Boolean); var adr = (Array.isArray(ach.Addresses) ? ach.Addresses : [])[0] || {}; var cle = function (o, re) { var k = Object.keys(o || {}).filter(function (x) { return re.test(x); })[0]; return k ? texte(o[k]) : ''; }; var location = /LEASE/i.test(texte(a.accountType || d.accountType)); var apr = gmddNombre(d.apr), mf = gmddNombre(d.moneyFactor); var taux = apr !== null && apr > 0 ? apr : (mf ? Math.round(mf * 2400 * 100) / 100 : apr); var desc = texte(veh.description); return { compte: texte(a.accountNumber || d.accountNumber), vin: texte(d.vin || a.vin).toUpperCase(), nom: texte(ach.LastName) && texte(ach.FirstName) ? texte(ach.LastName) : (texte(ach.FullName) || texte(a.customerFullName)), prenom: texte(ach.LastName) && texte(ach.FirstName) ? texte(ach.FirstName) : '', cosignataire: co ? texte(co.FullName || [co.FirstName, co.LastName].join(' ')) : '', telephone: tels[0] || '', telephoneTravail: tels[1] && tels[1] !== tels[0] ? tels[1] : '', courriel: texte(ach.EmailAddress).toLowerCase(), ville: cle(adr, /city|ville/i), province: cle(adr, /prov|state|region/i), codePostal: cle(adr, /postal|zip/i), annee: texte(veh.year), marque: gmddCasse(veh.make || 'Volkswagen'), modele: gmddCasse(veh.model || a.vehicleModel), version: desc.replace(new RegExp('^' + texte(veh.model).replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&') + '\\\\s*', 'i'), '').slice(0, 60), codeModele: texte(veh.modelCode), couleur: texte(veh.vehicleColor), neufUsage: /new|neuf/i.test(texte(d.boughtAs)) ? 'New' : (texte(d.boughtAs) ? 'Used' : ''), typeContrat: location ? 'Location' : 'Financement', terme: gmddNombre(d.contractTerm), dateContrat: vwfDate(d.contractDate), echeance: vwfDate(d.currentMaturityDate || a.maturityDate), taux: taux, paiement: gmddNombre(d.basePayment) || gmddNombre(a.monthlyBasePayment), depot: gmddNombre(d.securityDeposit) || gmddNombre(d.downPayment), residuel: gmddNombre(d.currentResidual), kmContrat: gmddNombre(d.allowedMileage), valeurBmw: gmddNombre(d.blackEstimatedMarketValue), payoffBmw: gmddNombre(d.outstandingBalance), equiteBmw: gmddNombre(d.blackEquity !== undefined ? d.blackEquity : a.blackEquity), listes: texte(a.programEligibility || d.programEligibility) && !/^none$/i.test(texte(a.programEligibility || d.programEligibility)) ? [texte(a.programEligibility || d.programEligibility)] : [], etatLead: texte(d.quoteType) ? 'Derni\u00e8re soumission : ' + vwfDate(d.lastQuoteGeneratedDt) : '', statut: /terminat|closed|inactive|paid.?off|charged.?off|cancel/i.test(texte(a.accountStatus || d.accountStatus)) ? 'Inactif' : 'Active', propositions: [] }; } function vwfLigne(no, nom) { var c = vwfFeuille(no), r = c && c.closest('tr, [role=row], li'); if (!r && nom) { var n0 = vwfFeuille(nom); r = n0 && n0.closest('tr, [role=row], li'); if (!r) return n0; } if (!r) return null; var lien = r.querySelector('a, [role=link], [role=button], button'); if (lien) return lien; var f = nom ? Array.prototype.filter.call(r.querySelectorAll('*'), function (e) { return e.children.length === 0 && texte(e.textContent) === nom; })[0] : null; return f || c; } var VWF_REPRISE = 'amx_vwf_reprise', VWF_REPRISE_MS = 8 * 3600 * 1000; function vwfReprise() { try { var r = JSON.parse(localStorage.getItem(VWF_REPRISE) || 'null'); if (r && r.passage && Date.now() - (r.le || 0) < VWF_REPRISE_MS) return r; } catch (e) {} return null; } function vwfRepriseEcrire(r) { try { localStorage.setItem(VWF_REPRISE, JSON.stringify(r)); } catch (e) {} } async function passageVwf() { if (!/portfolio-management/.test(location.pathname)) { erreur('Ouvrez \u00ab Portfolio Manager \u00bb dans le menu de gauche du Dealer Extranet, puis recliquez le favori.'); return; } vwfEcouter(); var mn = /(\\w+)\\s*-\\s*(Volkswagen[^|\\n]*|Audi[^|\\n]*)/.exec(document.body.innerText || ''), code = mn ? mn[1] : '', nom = mn ? texte(mn[2]) : ''; if (!nom) nom = 'Volkswagen Brossard'; var cb = vwfCombo('date-listbox'); if (!cb) { erreur('Le menu des \u00e9ch\u00e9ances (0 \u00e0 3 mois\u2026) est introuvable : ouvrez Portfolio Manager, onglet Active Contracts, puis recliquez le favori.'); return; } var reprise = vwfReprise(); if (reprise && reprise.code === code) PASSAGE = reprise.passage; else reprise = { passage: PASSAGE, code: code, faits: {} }; reprise.le = Date.now(); vwfRepriseEcrire(reprise); var dejaLus = Object.keys(reprise.faits).filter(function (x) { return reprise.faits[x] === 1; }).length; var opts = document.querySelectorAll('#date-listbox [role=option]'), n = opts.length || 4; var actuel = 0; Array.prototype.forEach.call(opts, function (o, i) { if (texte(cb.textContent).indexOf(texte(o.textContent)) === 0) actuel = i; }); var ordre = []; for (var i = 1; i <= n; i++) ordre.push((actuel + i) % n); var vus = {}, nDet = 0, sansDet = 0, envoyes = 0, LOT_FICHES = 20, attente = [], lib = '', base = 3; var SESSION_FINIE = 'la session du Dealer Extranet a expir\u00e9 : reconnectez-vous, rouvrez Portfolio Manager et recliquez le favori \u2014 il reprend o\u00f9 il \u00e9tait'; async function envoyerLot(lignes, dernier) { var rep = verifier(await envoyer({ action: 'constructeurImporter', source: 'vwf', dealer: 'vwf-' + code, nomConcession: nom, phase: 'portefeuille', lignes: lignes, dernier: dernier, passage: PASSAGE }), 'le portefeuille'); if (!rep.resume && rep.vehicules) throw new Error('le script du site n\\'est pas \u00e0 jour (Equite.gs) : il faut le d\u00e9ployer'); return rep.resume || {}; } async function vider() { if (!attente.length) return; var lot = attente; attente = []; dire('\u00e9ch\u00e9ances ' + lib + ' : envoi au site\u2026', base + 22); await envoyerLot(lot.map(function (x) { return x.c; }), false); envoyes += lot.length; lot.forEach(function (x) { reprise.faits[x.no] = x.det ? 1 : 0; }); reprise.le = Date.now(); vwfRepriseEcrire(reprise); } async function sessionFinie() { await vider(); throw new Error(SESSION_FINIE + (envoyes ? ' (' + envoyes + ' contrats d\u00e9j\u00e0 envoy\u00e9s au site)' : '')); } for (var k = 0; k < ordre.length; k++) { if (arrete) return; var avant = VWF_REP.length; vwfGarderSession(); lib = await vwfChoisir('date-listbox', ordre[k]); base = 3 + k * 23; dire('\u00e9ch\u00e9ances ' + lib + ' : liste\u2026' + (dejaLus ? ' (reprise : ' + dejaLus + ' contrats d\u00e9j\u00e0 lus)' : ''), base); var liste = await vwfAttendre('liste', avant, null, 25000); if (!liste) throw new Error('la liste \u00ab ' + lib + ' \u00bb n\\'est pas arriv\u00e9e (d\u00e9lai) \u2014 si la page demande de se reconnecter, reconnectez-vous puis recliquez le favori : il reprend o\u00f9 il \u00e9tait'); liste = Array.isArray(liste) ? liste : []; await vwfParPage(100); var page = 1; for (var j = 0; j < liste.length; j++) { if (arrete) return; vwfGarderSession(); if (/\\/login/.test(location.pathname)) await sessionFinie(); var a = liste[j], no = texte(a.accountNumber), nomC = texte(a.customerFullName); if (!no || vus[no]) continue; vus[no] = true; if (reprise.faits[no] === 1) continue; dire('\u00e9ch\u00e9ances ' + lib + ' : fiches ' + (j + 1) + ' / ' + liste.length + '\u2026', base + Math.round(22 * (j + 1) / Math.max(1, liste.length))); var cel = vwfLigne(no, nomC), det = null; while (!cel && page < 6) { page++; if (!vwfAllerPage(page)) break; await new Promise(function (r) { setTimeout(r, 900); }); cel = vwfLigne(no, nomC); } if (cel) { var av = VWF_REP.length; cel.click(); det = await vwfAttendre('detail', av, function (x) { return texte(x && x.accountNumber) === no; }, 9000); if (!det) { var nf = vwfFeuille(nomC); if (nf && nf !== cel) { av = VWF_REP.length; nf.click(); det = await vwfAttendre('detail', av, function (x) { return texte(x && x.accountNumber) === no; }, 6000); } } vwfFermer(); await new Promise(function (r) { setTimeout(r, 250); }); } if (!det) { await new Promise(function (r) { setTimeout(r, 1500); }); if (/\\/login/.test(location.pathname)) await sessionFinie(); } if (det) nDet++; else sansDet++; var c = vwfCompte(a, det); if (!det) c.partiel = true; attente.push({ no: no, c: c, det: !!det }); if (attente.length >= LOT_FICHES) await vider(); } await vider(); reprise.le = Date.now(); vwfRepriseEcrire(reprise); } if (!Object.keys(vus).length) throw new Error('aucun contrat dans Portfolio Manager (0 \u00e0 12 mois)'); dire('fin du passage\u2026', 97); var resume = await envoyerLot([], true); try { localStorage.removeItem(VWF_REPRISE); } catch (e) {} dire('termin\u00e9 : ' + nom + ' \u2014 ' + (resume.total || Object.keys(vus).length) + ' contrats qui finissent dans 12 mois (' + (resume.financement || 0) + ' pr\u00eats, ' + (resume.location || 0) + ' locations), ' + (resume.equitePositiveBmw || 0) + ' en \u00e9quit\u00e9 positive selon VW \u00b7 ' + nDet + ' fiche(s) lue(s) ce passage' + (dejaLus ? ', ' + dejaLus + ' au passage pr\u00e9c\u00e9dent' : '') + (sansDet ? ' \u00b7 ' + sansDet + ' fiche(s) non lue(s)' : '') + '. Voir Relance \u203a \u00c9quit\u00e9 sur le site.', 100); } function jdpMagasin() { var el = document.querySelector('[data-v-app]'), app = el && el.__vue_app__; var st = app && app.config && app.config.globalProperties && app.config.globalProperties.$store; return st && st.state && st.state.dwc ? st.state.dwc : null; } function jdpDonnees() { var d = jdpMagasin(), x = d && d.ViewLeadsSearchData; return x && Array.isArray(x.content) ? x : null; } function jdpOffre(c) { c = texte(c); if (!/fid[\u00e9e]lit[\u00e9e]|loyalty/i.test(c)) return null; var dbl = /double\\s+(fid[\u00e9e]lit[\u00e9e]|loyalty)/i.test(c); var no = /\\((?:n\\s*[\u00bao\u00b0]\\.?|#)\\s*([\\d-]+)\\)/i.exec(c), pin = /(?:code\\s*PIN|PIN\\s*code)\\s*:\\s*([A-Z0-9]+)/i.exec(c), exp = /expiration[^:]*:\\s*(\\d{4}-\\d{2}-\\d{2})/i.exec(c); return { offre: no ? no[1] : '', type: dbl ? 'double' : 'simple', pin: pin ? pin[1].toUpperCase() : '', expiration: exp ? exp[1] : '', langue: /fid[\u00e9e]lit/i.test(c) ? 'fr' : 'en' }; } function jdpPiste(x) { x = x || {}; var c = texte(x.comments), prog = texte(x.leadProgramName || x.leadSourceAndLeadProgram), o = jdpOffre(c); if (!o && !/loyalty|fid[\u00e9e]lit/i.test(prog)) return null; o = o || {}; return { id: texte(x.id || x.leadUid), commentaire: c.slice(0, 500), offre: o.offre || '', type: o.type || '', pin: o.pin || '', expiration: o.expiration || '', langue: o.langue || '', recuLe: texte(x.dateReceived || x.dateReceivedWithTimeWithTimeZone), prenom: texte(x.firstName), nom: texte(x.lastName), courriel: texte(x.email), telephone: texte(x.phone), adresse: texte(x.address), ville: texte(x.city), province: texte(x.state), codePostal: texte(x.zipCode), vehicule: [x.year, x.make, x.model].map(texte).filter(Boolean).join(' '), programme: prog, statut: texte(x.leadStatus) }; } async function passageJdp() { if (!/viewLeads/i.test(location.hash)) { erreur('Ouvrez \u00ab Pistes de vente \u00bb (View Leads) dans SmartPortal, choisissez la liste \u00ab HACC CRM -- HACC CRM - Loyalty Special Offer \u00bb, puis recliquez le favori.'); return; } if (!jdpMagasin()) throw new Error('la page de SmartPortal n\\'est pas celle attendue : rechargez la page des pistes, puis recliquez le favori'); var d = jdpDonnees(); if (!d) { var b = Array.prototype.filter.call(document.querySelectorAll('button'), function (x) { return /afficher les pistes|view leads|show leads/i.test(x.innerText || ''); })[0] || document.querySelector('button.viewlead_btn'); if (!b) throw new Error('bouton \u00ab Afficher les pistes \u00bb introuvable'); dire('affichage des pistes\u2026', 10); b.click(); for (var i = 0; i < 60 && !(d = jdpDonnees()); i++) { if (arrete) return; await new Promise(function (r) { setTimeout(r, 500); }); } if (!d) throw new Error('la liste ne s\\'est pas affich\u00e9e en 30 s : cliquez \u00ab Afficher les pistes \u00bb, puis recliquez le favori'); } var tout = d.content, pistes = tout.map(jdpPiste).filter(Boolean); var dealer = texte((tout[0] || {}).dlCode) || 'HAC31016'; if (!pistes.length) throw new Error(tout.length + ' piste(s) affich\u00e9e(s), aucune offre de fid\u00e9lit\u00e9 : choisissez la liste \u00ab HACC CRM -- HACC CRM - Loyalty Special Offer \u00bb, cliquez \u00ab Afficher les pistes \u00bb, puis recliquez le favori'); dire('envoi de ' + pistes.length + ' offre(s) de fid\u00e9lit\u00e9 au site\u2026', 60); var r = verifier(await envoyer({ action: 'fideliteImporter', dealer: dealer, nomConcession: 'Hyundai Longueuil', pistes: pistes }), 'les offres de fid\u00e9lit\u00e9'); if (!r.resume && r.vehicules) throw new Error('le script du site n\\'est pas \u00e0 jour (Fidelite.gs) : il faut le d\u00e9ployer'); var s = r.resume || {}, pages = Number(d.totalPages) || 1; dire('termin\u00e9 : ' + pistes.length + ' offre(s) de fid\u00e9lit\u00e9 lue(s), ' + (s.ajoutees || 0) + ' nouvelle(s) \u2014 ' + (s.actives || 0) + ' active(s) dont ' + (s.doubles || 0) + ' double(s), ' + (s.appariees || 0) + ' client(s) de Hyundai Finance. ' + (pages > 1 ? '\u26a0 ' + pages + ' pages : seule la page ' + ((Number(d.number) || 0) + 1) + ' est lue \u2014 affichez les autres pages et recliquez le favori. ' : '') + 'Voir Relance \u203a \u00c9quit\u00e9 (Hyundai Longueuil) sur le site.', 100); } function hmfNom(s) { return texte(s).toLowerCase().replace(/(^|[\\s\\-])([a-z\u00e0-\u00ff])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\\b(Ev|Hev|Phev|Xrt|N)\\b/g, function (m) { return m.toUpperCase(); }); } function hmfParMois(montant, freq) { var n = nombre(montant); if (n === null) return null; var f = texte(freq).toLowerCase(); if (/bi-?weekly|deux semaines/.test(f)) return Math.round(n * 26 / 12 * 100) / 100; if (/weekly|semaine/.test(f)) return Math.round(n * 52 / 12 * 100) / 100; return n; } function hmfCompte(a) { var compte = texte(a && a.accountNumber); if (!compte) return null; var loc = /lease/i.test(texte(a.financeType)); var prolonge = a.isMaturityDateExtended === true || a.isMaturityDateExtended === 'true'; var listes = []; if (prolonge) listes.push('\u00c9ch\u00e9ance prolong\u00e9e'); if (texte(a.overterm) === 'Y') listes.push('D\u00e9passement de terme'); if (texte(a.payoffRequestedDate)) listes.push('Rachat demand\u00e9 le ' + texte(a.payoffRequestedDate)); if (a.vehicleProgramFlag === true) listes.push('Programme du constructeur'); if (a.preApprovalProgramFlag === true) listes.push('Pr\u00e9-approuv\u00e9'); var valeur = nombre(a.currentMarketValue), rachat = nombre(a.payoutAmount) !== null ? nombre(a.payoutAmount) : nombre(a.remainingBalance); return { compte: compte, nom: texte(a.applicantName), prenom: '', cosignataire: texte(a.coApplicantName), telephone: texte(a.applicantPhone || a.applicantMobilePhone), telephoneTravail: texte(a.applicantOtherPhone), courriel: texte(a.applicantEmail), ville: hmfNom(a.applicantPersonMailingCity), province: texte(a.applicantPersonalMailingStateCode || a.applicantPersonalMailingState), codePostal: texte(a.applicantPersonalMailingPostalCode), vin: texte(a.vin).toUpperCase(), annee: texte(a.year), marque: hmfNom(a.make), modele: hmfNom(a.model), version: texte(a.trim), vehicule: texte(a.vehicleName), neufUsage: { New: 'Neuf', Used: 'Occasion', DEMO: 'D\u00e9mo', CPO: 'Certifi\u00e9' }[texte(a.vehicleType)] || texte(a.vehicleType), typeContrat: loc ? 'Location' : 'Financement', terme: nombre(a.leaseLoanTerm), dateContrat: texte(a.contractDate), echeance: texte(prolonge && a.extendedMaturityDate ? a.extendedMaturityDate : a.maturityDate), kmContrat: loc ? nombre(a.contractMileage) : null, taux: null, paiement: hmfParMois(a.afterTaxPayment, a.paymentFrequency), residuel: loc ? nombre(a.residualValue) : null, depot: nombre(a.securityDeposit), valeurBmw: valeur, payoffBmw: rachat, equiteBmw: valeur !== null && rachat !== null ? Math.round(valeur - rachat) : null, garantieProlongee: a.warranty === true ? 'oui' : (a.warranty === false ? 'non' : ''), autresProduits: ['gap', 'creditLife', 'accidentHealth', 'appearance'].some(function (k) { return a[k] === true; }) ? 'oui' : 'non', usure: a.excessWear === true ? 'oui' : 'non', statut: texte(a.accountStatus) || 'Active', pdsf: nombre(a.vehicleMsrp), listes: listes, etatLead: texte(a.intentEDW) }; } async function passageHmf() { if (!/^\\/hmfdp\\/s\\//.test(location.pathname)) { erreur('Ouvrez le portail de Hyundai Finance (www.hmfdealer.ca), page \u00ab Customer Portfolio \u00bb, puis recliquez le favori.'); return; } dire('lecture du portefeuille (Customer Portfolio)\u2026', 5); var recus = await vwCadre('/hmfdp/s/', { dans: '/hmfdp/s', delai: 150000, marge: 200, pret: function (r) { return r.some(function (x) { return /fetchLoggedInUserAccount/.test(x.url); }); } }); var rep = recus.filter(function (x) { return /fetchLoggedInUserAccount/.test(x.url); })[0], j = null; try { j = JSON.parse(rep.texte); } catch (e) {} if (!j || !Array.isArray(j.actions)) throw new Error('r\u00e9ponse du portefeuille illisible : rechargez la page Customer Portfolio, puis recliquez le favori'); var brut = null, nom = '', idCompte = ''; j.actions.forEach(function (a) { var v = a && a.returnValue; if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object' && 'accountNumber' in v[0]) brut = v; if (v && typeof v === 'object' && !Array.isArray(v) && v.Account && v.Account.Name) { nom = texte(v.Account.Name); idCompte = texte(v.AccountId || v.Account.Id); } }); if (j.actions.some(function (a) { return a && a.state === 'ERROR'; }) && !brut) throw new Error('Hyundai Finance a refus\u00e9 la lecture : reconnectez-vous au portail, puis recliquez le favori'); if (!brut || !brut.length) throw new Error('aucun contrat dans Customer Portfolio'); if (!nom) nom = 'Hyundai Longueuil'; var liste = brut.map(hmfCompte).filter(Boolean); var LOT = 300, resume = {}; for (var i = 0; i < liste.length; i += LOT) { if (arrete) return; var dernier = i + LOT >= liste.length; dire('envoi au site \u00b7 ' + Math.min(i + LOT, liste.length) + ' / ' + liste.length + '\u2026', 20 + Math.round(76 * Math.min(1, (i + LOT) / liste.length))); var r = verifier(await envoyer({ action: 'constructeurImporter', source: 'hmf', dealer: 'hmf-' + idCompte, nomConcession: nom, phase: 'portefeuille', lignes: liste.slice(i, i + LOT), dernier: dernier, passage: PASSAGE }), 'le portefeuille'); if (!r.resume && r.vehicules) throw new Error('le script du site n\\'est pas \u00e0 jour (Equite.gs) : il faut le d\u00e9ployer'); if (dernier) resume = r.resume || {}; } var nLoc = liste.filter(function (c) { return c.typeContrat === 'Location'; }).length, nEq = liste.filter(function (c) { return c.equiteBmw !== null && c.equiteBmw > 0; }).length; dire('termin\u00e9 : ' + nom + ' \u2014 ' + liste.length + ' contrats actifs de Hyundai Finance (' + (liste.length - nLoc) + ' pr\u00eats, ' + nLoc + ' locations), ' + nEq + ' en \u00e9quit\u00e9 positive selon Hyundai Finance' + (resume.inactives ? ', ' + resume.inactives + ' contrat(s) termin\u00e9(s)' : '') + '. Voir Relance \u203a \u00c9quit\u00e9 sur le site.', 100); } var GMX_VOULUS = /^(RINH185A|RINH180A|RBLD141A)$/; var GMX_MEMOIRE = 'amxGmxEnvoyes'; function gmxDormir(ms) { return new Promise(function (r) { setTimeout(r, ms); }); } function gmxMemoire() { try { return JSON.parse(localStorage.getItem(GMX_MEMOIRE) || '{}') || {}; } catch (e) { return {}; } } function gmxRetenir(cles) { try { var m = gmxMemoire(); cles.forEach(function (k) { m[k] = Date.now(); }); var lim = Date.now() - 120 * 864e5; Object.keys(m).forEach(function (k) { if (m[k] < lim) delete m[k]; }); localStorage.setItem(GMX_MEMOIRE, JSON.stringify(m)); } catch (e) {} } function gmxVisible(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; } function gmxLignes() { return Array.prototype.filter.call(document.querySelectorAll('table tbody tr'), function (tr) { return tr.querySelector('i.fa-cloud-download') && tr.querySelectorAll('td').length > 3; }); } function gmxRapport(tr) { var t = tr.querySelectorAll('td'); var s = texte(t[3] && t[3].textContent); var m = /R[A-Z]{3}\\d{3}A/.exec(s) || /R[A-Z]{3}\\d{3}A/.exec(texte(tr.textContent)); return m ? m[0] : s; } function gmxCle(tr) { return texte(tr.textContent).replace(/\\s+/g, ' ').slice(0, 300); } function gmxSuivant() { var c = document.querySelector('.p-paginator-next, button[aria-label*=\"next\" i], button[aria-label*=\"suivant\" i], a[aria-label*=\"next\" i]'); if (!c) { var i = Array.prototype.filter.call(document.querySelectorAll('i.fa-angle-right, i.fa-chevron-right, i.fa-angle-double-right'), gmxVisible).filter(function (x) { return !/double/.test(x.className); })[0]; c = i && (i.closest('button,a') || i); } if (!c || c.disabled || /disabled/.test(c.className + ' ' + (c.parentElement ? c.parentElement.className : '')) || c.getAttribute('aria-disabled') === 'true') return null; return c; } var GMX_MOIS = { jan: 1, janv: 1, fev: 2, feb: 2, mar: 3, mars: 3, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6, juil: 7, jul: 7, aou: 8, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 }; function gmxDate(tr) { var s = texte(tr.textContent), m, auj = new Date(), max = new Date(auj.getTime() + 2 * 864e5); function iso(a, mo, j) { if (mo < 1 || mo > 12 || j < 1 || j > 31) return ''; var d = new Date(a, mo - 1, j); return d > max ? '' : a + '-' + ('0' + mo).slice(-2) + '-' + ('0' + j).slice(-2); } if ((m = /(20\\d\\d)[-\\/.](\\d\\d?)[-\\/.](\\d\\d?)/.exec(s))) return iso(+m[1], +m[2], +m[3]); if ((m = /\\b(\\d\\d?)\\/(\\d\\d?)\\/(20\\d\\d)\\b/.exec(s))) return iso(+m[3], +m[1], +m[2]) || iso(+m[3], +m[2], +m[1]); var n = s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase(); if ((m = /\\b(\\d\\d?)\\s+([a-z]{3,5})\\.?\\s+(20\\d\\d)\\b/.exec(n)) && GMX_MOIS[m[2]]) return iso(+m[3], GMX_MOIS[m[2]], +m[1]); if ((m = /\\b([a-z]{3,5})\\.?\\s+(\\d\\d?),?\\s+(20\\d\\d)\\b/.exec(n)) && GMX_MOIS[m[1]]) return iso(+m[3], GMX_MOIS[m[1]], +m[2]); return ''; } function gmxCie(nom, txt) { var m = /GMCLRPTFIN_0?(\\d{7})_/.exec(nom || '') || /CODE D.ETABLE?:\\s*0?(\\d{7})/.exec(txt || ''); return m ? ({ '1486882': 'STM', '1496227': 'HAWKS' })[m[1]] || '' : ''; } function gmxJourAvant(iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); } function gmxPage() { var t = Array.prototype.map.call(document.querySelectorAll('*'), function (e) { return e.children.length ? '' : texte(e.textContent); }).filter(function (s) { return /page\\s+\\d+\\s+(de|of|sur)\\s+\\d+/i.test(s); })[0]; return t || ''; } async function gmxTelecharger(tr, capte) { capte.texte = null; capte.nom = ''; var icone = tr.querySelector('i.fa-cloud-download'); icone.dispatchEvent(new MouseEvent('click', { bubbles: true })); var bouton = null; for (var i = 0; i < 20 && !bouton; i++) { await gmxDormir(150); bouton = Array.prototype.filter.call(document.querySelectorAll('button, a, span, div'), function (e) { return e.children.length <= 1 && /^BRUTES$/i.test(texte(e.textContent)) && gmxVisible(e); })[0] || null; } if (!bouton) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return null; } (bouton.closest('button') || bouton).click(); for (var j = 0; j < 60 && capte.texte === null; j++) await gmxDormir(150); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); var bd = document.querySelector('.cdk-overlay-backdrop'); if (bd) bd.click(); return capte.texte === null ? null : { nom: capte.nom, texte: capte.texte }; } async function passageGmx() { if (!/mailbox/i.test(location.hash + location.pathname)) { erreur('Ouvrez la Bo\u00eete de courriels des rapports de GM Exchange (Global Connect), puis recliquez le favori.'); return; } for (var w = 0; w < 120 && !gmxLignes().length; w++) { if (w === 0) dire('chargement de la bo\u00eete de courriels\u2026', 3); await gmxDormir(250); } if (!gmxLignes().length) { erreur('La bo\u00eete de courriels GM Exchange est vide ou ne s\\'est pas charg\u00e9e : rechargez la page, puis recliquez.'); return; } var capte = { texte: null, nom: '' }, P = HTMLAnchorElement.prototype, clicOrig = P.click; P.click = function () { var a = this; if (a.download !== undefined && /^blob:/.test(a.href || '')) { var nom = a.download || ''; fetch(a.href).then(function (r) { return r.arrayBuffer(); }).then(function (b) { capte.nom = nom; capte.texte = new TextDecoder('iso-8859-1').decode(b); }, function () { capte.nom = nom; capte.texte = ''; }); return; } return clicOrig.apply(this, arguments); }; var memoire = gmxMemoire(), lot = [], clesLot = [], envoyes = 0, vus = 0, passes = 0, pages = 0, cumul = { ajoutes: 0, factures: 0, ignores: 0 }, echecs = 0, suiteEchecs = 0; var etatGmx = {}, cieCompte = '', borne = '', plusRecent = '', dejaAvant = 0, arretBorne = false, finListe = false; try { var eg = await envoyer({ action: 'recevablesImport', gmxEtat: true }); if (eg && eg.gmx) etatGmx = eg.gmx; } catch (eEt) {} async function vider() { if (!lot.length) return; var r = verifier(await envoyer({ action: 'recevablesImport', fichiers: lot }), 'les rapports GM'); cumul.ajoutes += r.ajoutes || 0; cumul.factures += (r.factures && r.factures.factures) || 0; cumul.ignores += (r.ignores || []).length; gmxRetenir(clesLot); envoyes += lot.length; lot = []; clesLot = []; } try { do { if (arrete) return; pages++; var lignes = gmxLignes(); var vieillesPage = 0, voulusPage = 0; for (var i = 0; i < lignes.length; i++) { if (arrete) return; var tr = lignes[i], rap = gmxRapport(tr), cle = gmxCle(tr), dLigne = gmxDate(tr); vus++; if (!(GMX_VOULUS.test(rap) || (/GMCLRPTFIN/.test(tr.textContent) && /^R[A-Z]{3}\\d{3}A$/.test(rap)))) { passes++; continue; } voulusPage++; if (dLigne && (!plusRecent || dLigne > plusRecent)) plusRecent = dLigne; if (dLigne && borne && dLigne < gmxJourAvant(borne, 1)) { vieillesPage++; dejaAvant++; continue; } if (memoire[cle]) { passes++; continue; } dire('page ' + (gmxPage() || pages) + ' \u00b7 ' + rap + ' \u00b7 ' + (envoyes + lot.length) + ' rapport(s) lus\u2026', Math.min(95, 5 + pages * 4)); var f = await gmxTelecharger(tr, capte); if (!f || !f.texte) { echecs++; suiteEchecs++; if (suiteEchecs >= 3 && envoyes + lot.length === 0) { erreur('La bo\u00eete GM Exchange ne r\u00e9pond plus aux t\u00e9l\u00e9chargements : la session GM a expir\u00e9. Rouvrez la bo\u00eete depuis Global Connect (Centre des applications), puis recliquez.'); return; } continue; } suiteEchecs = 0; lot.push({ nom: f.nom || ('GMCLRPTFIN_' + rap + '.rpt'), texte: f.texte }); clesLot.push(cle); if (!cieCompte) { cieCompte = gmxCie(f.nom, f.texte); if (cieCompte && etatGmx[cieCompte]) borne = etatGmx[cieCompte].jusqua || ''; } if (lot.length >= 15) await vider(); } if (borne && voulusPage && vieillesPage === voulusPage) { arretBorne = true; break; } var suiv = gmxSuivant(); if (!suiv) { finListe = true; break; } var avant = gmxLignes().map(gmxCle).join('|'); suiv.click(); var change = false; for (var k = 0; k < 40 && !change; k++) { await gmxDormir(250); change = gmxLignes().map(gmxCle).join('|') !== avant; } if (!change) break; } while (pages < 60); await vider(); var complet = !arrete && !echecs && (arretBorne || finListe); if (complet && cieCompte && plusRecent) { try { await envoyer({ action: 'recevablesImport', gmxFin: { compagnie: cieCompte, jusqua: plusRecent } }); } catch (eFin) {} } } finally { P.click = clicOrig; } dire((arretBorne ? 'arr\u00eat\u00e9 au dernier t\u00e9l\u00e9chargement (' + borne + ') \u2014 ' : '') + 'termin\u00e9 : ' + envoyes + ' rapport(s) GM envoy\u00e9s (' + cumul.ajoutes + ' refus / paiements nouveaux, ' + cumul.factures + ' facture(s) de neufs) \u00b7 ' + passes + ' ligne(s) d\u00e9j\u00e0 envoy\u00e9es ou sans int\u00e9r\u00eat' + (dejaAvant ? ' \u00b7 ' + dejaAvant + ' d\u00e9j\u00e0 lues avant le ' + borne : '') + (echecs ? ' \u00b7 ' + echecs + ' t\u00e9l\u00e9chargement(s) sans r\u00e9ponse : recliquez le favori pour les reprendre' : '') + '. Voir Comptabilit\u00e9 \u203a Recevables manufacturier.', 100); } (async function () { try { if (mode !== 'omc' && mode !== 'cemvw') { erreur('Ce favori sert \u00e0 la console OMC de VW (www.vwhub.com) et au portail 5-Star CEM (reporting.vwexperience.vw.ca).'); return; } dire('ouverture du pont vers le site\u2026', 2); var p = await attendrePont(); if (!p.connecte) { erreur('Vous n\\'\u00eates pas connect\u00e9 au site d\\'inventaire dans ce navigateur : ouvrez ' + SITE + ' dans un onglet, connectez-vous, puis recliquez le signet.'); return; } if (mode === 'omc') await passageOmc(); else await passageCemVw(); window.__amxHyundai = false; fermerPontPlusTard(); } catch (e) { erreur('Arr\u00eat : ' + (e && e.message || e)); } })(); })();";
  AMX.signets.vw = { nom: 'Automax ← VW', code: CODE_SIGNET_VW };
  // Un seul favori « Automax ← Constructeur » pour tous les portails (reconnu à l'adresse de la page).
  var PORTAILS = {
    HYUNDAI: { nom: 'Portail Hyundai', source: 'hyundai', url: 'https://salesportal-hacc.am.hyundai-corp.io/salesportal/index.html#/dealerstocklist', nomCsi: 'CSI (BoostCX)', csi: 'https://hacc.boostcx.com/bcx/dashboard/combined', liste: 'Stock › Dealer Stock List', signet: function () { return CODE_SIGNET_CONSTRUCTEUR; } },
    STM: { nom: 'Portail GM (utilitaire des commandes)', source: 'gm', url: 'https://owb.vsp.autopartners.net/ui/manage-inventory/view-inventory/preliminary', nomCsi: 'ISC (InMoment)', csi: 'https://field-reporting.inmoment.com/program/clt3hf6a4u9r91e88k56m1b7z/report/272998', liste: 'Gestion des stocks › Afficher l\'inventaire et les commandes', signet: function () { return CODE_SIGNET_CONSTRUCTEUR; } },
    HAWKS: { nom: 'Portail GM (utilitaire des commandes)', source: 'gm', url: 'https://owb.vsp.autopartners.net/ui/manage-inventory/view-inventory/preliminary', nomCsi: 'ISC (InMoment)', csi: 'https://field-reporting.inmoment.com/program/clt3hf6a4u9r91e88k56m1b7z/report/272998', liste: 'Gestion des stocks › Afficher l\'inventaire et les commandes', signet: function () { return CODE_SIGNET_CONSTRUCTEUR; } },
    // (11 oct.) BMW : le portail RDR (S-Gate › Sales › Retail Reporting) — RDR 12 mois, RDR à compléter, objectifs, crédits.
    // (19 oct.) Le stock et les commandes BMW viennent d'IVS-R Ordering (S-Gate › Sales › IVS-R, Order Tracking › Order Locator Dealer) :
    // même favori, cliqué sur la page Order Locator. Deux portails, deux clics.
    // (10 nov.) IVS-R Ordering remplacé par Online Ordering Overseas (ooo.aws.bmw.cloud) : même favori, cliqué sur n'importe quelle page du portail.
    BMW: { nom: 'Online Ordering (stock et commandes)', source: 'bmw', url: 'https://ooo.aws.bmw.cloud/ooo-ui/locator', nomCsi: 'Portail RDR (ventes déclarées)', csi: 'https://salesreporting.bmwgroup.ca/RDR', liste: 'Locator (n\'importe quelle page du portail)', signet: function () { return CODE_SIGNET_CONSTRUCTEUR; } },
    // (27 oct.) VW Brossard : la console OMC (VW Now › OMC Order Management Console) — pipeline (stock, en route, commandes, courtoisie) et
    // ventes déclarées des 12 derniers mois ; le CSI = 5-Star CEM. Favori autonome « Automax ← VW » (la console bloque le favori Constructeur).
    VW: { nom: 'Console OMC VW (stock, commandes, ventes)', source: 'vw', url: 'https://www.vwhub.com/omdjct/fr/group/omd-can-vw-dealer/dashboard', nomCsi: '5-Star CEM (CSI)', csi: 'https://reporting.vwexperience.vw.ca/bcx/Dashboard/OverallDashboard', liste: 'n\'importe quelle page de la console', signet: function () { return CODE_SIGNET_VW; }, nomSignet: 'Automax ← VW', note: 'Un favori à part pour VW : la console OMC refuse le favori Constructeur. Le même favori « Automax ← VW » se clique aussi sur le tableau de bord global du 5-Star CEM (CSI).' }
  };
  /* Ventes déclarées « neuves » : chez BMW, le portail RDR déclare aussi les occasions / certifiées (U), les changements de propriétaire (P)
     et le wholesale (W) — ils comptent dans le tableau BMW, pas dans les ventes de neufs. */
  function venteNeuve(v) { return !(String((v && v.source) || '') === 'bmw' && /^[UPW]$/.test(String((v && v.typeCode) || '').toUpperCase())); }
  var RDR_TYPES_BMW = { N: 'Neuf', D: 'Démo', U: 'Occasion / certifiée', P: 'Changement de propriétaire', W: 'Wholesale' };
  /* (11 oct., Maxime : « très important : les inventaires que tu prends des sites de constructeur sont différents des inventaires
     que tu as avec des fichiers ou des Google Sheets — fais la distinction, on va vouloir les comparer et demander les
     différences ») : deux ORIGINES jamais mélangées — « dms » (export du DMS, fichier, feuille Google) et « constructeur »
     (portail lu par le favori). La page montre une origine à la fois (sélecteur) et l'onglet Écarts compare les deux. */
  var ORIGINES = { dms: 'DMS / fichier', constructeur: 'Manufacturier' };   /* Maxime, 11 oct. : « le choix DMS et manufacturier » */
  var ORIGINES_LONG = { dms: 'DMS / fichier', constructeur: 'manufacturier (portail)' };
  function origineDe(v) { if (v && v.origine) return v.origine; return /^portail-/i.test(String((v && v.source) || '')) ? 'constructeur' : 'dms'; }
  function statutNorme(v) { var s = String((v && v.statutLibelle) || (v && v.statut) || '').toUpperCase(); if (/TRANSIT/.test(s)) return 'En transit'; if (/DEMO|DÉMO|COURTOISIE/.test(s)) return 'Démo / courtoisie'; if (/ECH/.test(s)) return 'Échange concessionnaire'; return 'En stock'; }
  /* Marquage interne (Maxime, 11 oct.) : « on utilise un fichier Google […] il faut indiquer quand le NIV est exportable
     […] ça doit être très clair quand les véhicules sont disponibles ou non » ; « jaune vendu, vert pré-enregistré (non
     vendu) ». Remplace la feuille « INVENTAIRE HAWKS ET STMARIE » (Status Vendu / Trade / Démo / LIVRÉ, Vendeur, Client,
     Localisation, PUNCH oui / non, livraison, notes) : les conseillers marquent ici, le jour même, sans attendre Global Connect. */
  var MARQUES = { vendu: ['Vendu', 'jaune'], echange: ['Échangé', 'orange'], demo: ['Démo', 'bleu'], livre: ['Livré', 'gris'] };
  var MARQUES_ORDRE = ['vendu', 'echange', 'demo', 'livre'];
  var RAISONS = { sorti: 'Sorti', vendu: 'Vendu', echange: 'Échangé', demo: 'Démo', livre: 'Livré', 'vendu-dms': 'Vendu au DMS', 'demo-dms': 'Démo au DMS', 'echange-dms': 'Échange conc. au DMS', 'vendu-constructeur': 'Vendu (manufacturier)', 'demo-constructeur': 'Démo déclarée (CTP)' };
  var EXPORTABLES = { oui: 'Exportable', non: 'Non exportable' };
  /* Menu de notes (Maxime, 11 oct. soir) : « Tire hiver · Vitre teintée · Tag / domino · À body shop · Recall » — plusieurs à la fois. */
  var ETIQUETTES = { pneus: 'Tires hiver', vitres: 'Vitres teintées', tag: 'Tag / Domino', bodyshop: 'À body shop', recall: 'Recall' };
  var ETIQUETTES_ORDRE = ['pneus', 'vitres', 'tag', 'bodyshop', 'recall'];
  function etiquettesDe(v) { var m = marquageDe(v); var e = m && m.etiquettes; if (!e) return []; if (typeof e === 'string') e = e.split(','); return ETIQUETTES_ORDRE.filter(function (k) { return e.indexOf(k) >= 0; }); }
  /* Km (Maxime : « ajoute le km ; si tu ne le vois pas, indique 25, et permets qu'on l'indique nous-mêmes ») : celui marqué par l'équipe, sinon le DMS, sinon 25. */
  var KM_DEFAUT = 25;
  function kmDe(v) {
    var m = marquageDe(v);
    if (m && m.km !== null && m.km !== undefined && m.km !== '') return { km: Number(m.km), source: 'marquage' };
    if (v.km !== null && v.km !== undefined && v.km !== '' && isFinite(Number(v.km))) return { km: Math.round(Number(v.km)), source: 'dms' };
    return { km: KM_DEFAUT, source: 'defaut' };
  }
  var KM_SOURCES = { marquage: 'indiqué par l\'équipe', dms: 'du DMS / portail', defaut: 'par défaut (non lu)' };
  /* PDSF : le portail GM donne msrp (PDSF) et msrpWithDfc (PDSF + transport) → prix ; extra.pdsf, extra.transport. */
  function pdsfDe(v) { var x = v.extra || {}; var pdsf = x.pdsf !== undefined && x.pdsf !== null && x.pdsf !== '' ? Number(x.pdsf) : null; var total = v.prix ? Number(v.prix) : null; if (total === null && pdsf !== null) total = pdsf + (Number(x.transport) || 0); return { pdsf: pdsf, transport: x.transport ? Number(x.transport) : null, total: total }; }
  /* Moteur (Maxime : « il faut voir le type de moteur 5,3, 6,2, 2,7, 3L… ») : le serveur le décode (v.moteur) ; sinon ici, des codes RPO GM. */
  var MOTEURS_GM = { L3B: '2.7L Turbo', L84: '5.3L V8', L87: '6.2L V8', LZ0: '3.0L Duramax', LM2: '3.0L Duramax', L8T: '6.6L V8', L5P: '6.6L Duramax', LT2: '6.2L V8', LT4: '6.2L V8 suralimenté', LT6: '5.5L V8', LT7: '5.5L V8 biturbo', LIH: '1.2L Turbo', L3T: '1.3L Turbo', LSY: '2.0L Turbo', LTG: '2.0L Turbo', LK0: '2.5L Turbo', LSD: '1.5L Turbo', LYX: '1.5L Turbo', LGX: '3.6L V6', LGY: '3.0L V6 biturbo', LFV: '1.5L Turbo', L96: '6.0L V8', LV3: '4.3L V6', L82: '5.3L V8', L8B: '5.3L V8', LV1: '4.3L V6', L83: '5.3L V8', L86: '6.2L V8' };
  function moteurDe(v) {
    if (v.moteur) return String(v.moteur);
    var x = v.extra || {};
    if (x.moteur) return String(x.moteur);
    var opts = String(x.options || '').toUpperCase().split(/[\s,;]+/);
    for (var i = 0; i < opts.length; i++) if (MOTEURS_GM[opts[i]]) return MOTEURS_GM[opts[i]];
    var nom = (String(v.modele || '') + ' ' + String(v.version || '')).toUpperCase();
    if (/\bEV\b|LYRIQ|OPTIQ|VISTIQ|ESCALADE IQ|HUMMER|\bBOLT\b|ID\.|\bIX\b|\bI[3457]\b|IONIQ|ELECTRIQUE|ÉLECTRIQUE/.test(nom)) return 'EV';
    return '';
  }
  /* Lien avec le système de commande (Maxime : « indique si le statut est vendu chez le manufacturier ») : étape « Livré au client » /
     « Retailed », commande vendue (SRE), ou RDR déclaré au portail pour ce NIV (rdrParVin, rempli quand le portail est chargé). */
  var rdrParVin = {}, rdrDemoVin8 = {};
  function indexerRdr(p) {
    rdrParVin = {}; rdrDemoVin8 = {};
    ((p && p.ventes) || []).forEach(function (x) {
      if (!x || !x.vin) return;
      var cie = String(x.compagnie || '').toUpperCase(), k = cie + '|' + String(x.vin).toUpperCase();
      if (!rdrParVin[k] || String(x.dateVente || '') > String(rdrParVin[k].dateVente || '')) rdrParVin[k] = x;
      if (rdrDemo(x)) rdrDemoVin8[cie + '|' + String(x.vin).toUpperCase().slice(-8)] = x;
    });
  }
  function rdrDe(v) { return rdrParVin[String(v.compagnie || '').toUpperCase() + '|' + String(v.vin || '').toUpperCase()] || null; }
  /* Un RDR de démo : BMW « Démo » (code D), GM « Courtesy Transportation Program » (025), Hyundai « Dealer Demo / SLC ».
     2 nov. : avant, « \bD\b » prenait aussi le D de « Détail » (é n'est pas une lettre pour \b) — un RDR au détail passait pour
     une démo, et le véhicule n'était pas « Vendu (manufacturier) ». */
  function rdrDemo(r) {
    if (!r) return false;
    var code = String(r.typeCode || '').trim().toUpperCase();
    return code === 'D' || code === '025' || /courtesy|courtoisie|d[ée]mo(?![a-zà-ÿ])|d[ée]monstrat|\bctp\b|\bslc\b/i.test(String(r.typeVente || ''));
  }
  /* 2 nov. (Maxime : « quand une unité est démonstrateur chez le manufacturier il faut la considérer comme étant vue dans le
     manufacturier ») : pour la comparaison avec le DMS, une démo chez le manufacturier — une ligne « Démo / courtoisie » du
     portail, même sortie de son stock (RDR démo, courtoisie CTP, « Démonstrateur / usage interne »), ou un RDR de démo pour le
     NIV — compte comme vue au portail : elle n'est plus « absente du manufacturier ». */
  function demoConstructeur(v) { return !!v && origineDe(v) === 'constructeur' && (statutNorme(v) === 'Démo / courtoisie' || /d[ée]monstrat|courtoisie|courtesy/i.test(String((v.extra || {}).etape || ''))); }
  function rdrDemoDe(cie, vin) { var c = String(cie || '').toUpperCase(), n = String(vin || '').toUpperCase(); var r = n.length === 17 ? rdrParVin[c + '|' + n] : null; return (r && rdrDemo(r) ? r : null) || (n.length >= 8 ? rdrDemoVin8[c + '|' + n.slice(-8)] || null : null); }
  function venduConstructeur(v) {
    if (v.venduConstructeur) return true;
    var x = v.extra || {};
    if (/livr[ée]e? au client|retailed/i.test(String(x.etape || ''))) return true;
    if (/^S(RE|FL)$/i.test(String(x.typeCommande || ''))) return true;
    var r = rdrDe(v); return !!(r && !rdrDemo(r));
  }
  /* FAN (Fleet Account Number = NCP, numéro de compte parc) : compte principal (extra.ncp) et, s'il diffère, l'utilisateur final
     (extra.ncpFinal) — tous deux lus au portail GM (primaryConsumerNumber / finalUserConsumerNumber) depuis le 13 oct. */
  function ncpsDe(v) { var x = v.extra || {}, out = []; if (x.ncp) out.push(String(x.ncp)); if (x.ncpFinal && String(x.ncpFinal) !== String(x.ncp || '')) out.push(String(x.ncpFinal)); return out; }
  function fanTexte(v) { var x = v.extra || {}; if (!x.ncp) return ''; return 'FAN ' + x.ncp + (x.ncpNom ? ' — ' + x.ncpNom : '') + (x.ncpFinal && String(x.ncpFinal) !== String(x.ncp) ? ' → ' + x.ncpFinal : ''); }
  function commandeTexte(v) { var x = v.extra || {}; return [x.typeCommande ? 'Commande ' + x.typeCommande + (x.typeCommande === 'SRE' ? ' (vendue)' : '') : '', x.commande ? '# ' + x.commande : '', x.etape || ''].filter(Boolean).join(' · '); }
  var LOCALISATIONS_DEFAUT = ['Showroom', 'STE', 'Lacolle', 'Dorais', '320'];   /* la feuille de Hawks / STM */
  function marquageDe(v) { var m = v && v.marquage; return (m && (m.statut || m.punch || m.exportable || m.vendeur || m.client || m.livraison || m.localisation || m.note)) ? m : null; }
  function estPunch(v) { var m = marquageDe(v); return !!(m && m.punch === 'oui'); }
  /* Couleur de la rangée : le statut marqué (jaune / orange / bleu / gris), sinon vert si pré-enregistré et pas vendu. */
  /* Emplacement lisible (Maxime : « indique Stock plutôt que Livré au concessionnaire ») : les étapes du portail en court. */
  var EMPLACEMENTS_COURTS = [[/livr[ée]e? au concessionnaire/i, 'Stock'], [/livr[ée]e? au client/i, 'Livré au client'], [/d[ée]chargement .* rampe ferroviaire|rampe ferroviaire/i, 'Rampe ferroviaire'], [/livraison interm[ée]diaire/i, 'Livraison interm.'], [/^produit$/i, 'Produit (usine)'], [/^exp[ée]di[ée]e?$/i, 'Expédié'], [/^au quai$/i, 'Au quai']];
  function emplacementTexte(e) { e = String(e || '').trim(); if (!e) return ''; for (var i = 0; i < EMPLACEMENTS_COURTS.length; i++) if (EMPLACEMENTS_COURTS[i][0].test(e)) return EMPLACEMENTS_COURTS[i][1]; return e; }
  function couleurRangee(v) { if (!v.enStock) return ''; var m = marquageDe(v); if (m && MARQUES[m.statut]) return m.statut; var c = categorieIndispo(v); if (MARQUES[c]) return c; return m && m.punch === 'oui' ? 'punch' : ''; }
  /* Résumé d'une ligne de marquage : « Sam · Tremblay · livraison 18 oct. · Showroom » */
  function resumeMarquage(m) { if (!m) return ''; return [m.vendeur, m.client, m.livraison ? 'livraison ' + AMX.fmtDateCourte(m.livraison) : '', m.localisation].filter(Boolean).join(' · '); }
  /* Pourquoi pas disponible : '' = disponible ; le marquage interne prime, sinon ce que le DMS / portail dit (vendu, démo, échange) ; en transit reste disponible. */
  function raisonIndispo(v) {
    if (!v || !v.enStock) return 'sorti';
    var m = marquageDe(v); if (m && MARQUES[m.statut]) return m.statut;
    var s = String(v.statutLibelle || v.statut || '').toUpperCase();
    if (/VENDU|SOLD/.test(s) || (v.extra || {}).venduNonLivre) return 'vendu-dms';
    if (venduConstructeur(v)) return 'vendu-constructeur';
    if (/DEMO|DÉMO|COURTOISIE/.test(s)) return 'demo-dms';
    var r = rdrDe(v); if (r && rdrDemo(r)) return 'demo-constructeur';
    if (/ECH/.test(s)) return 'echange-dms';
    return '';
  }
  function estDisponible(v) { return raisonIndispo(v) === ''; }
  function categorieIndispo(v) { return raisonIndispo(v).replace(/-(dms|constructeur)$/, ''); }   /* vendu | echange | demo | livre | sorti | '' */
  function estExportable(v) { var m = marquageDe(v); return m ? (m.exportable || '') : ''; }
  function couleurRaison(r) { r = String(r || '').replace(/-(dms|constructeur)$/, ''); return MARQUES[r] ? MARQUES[r][1] : 'gris'; }
  function pucePunch(v) { var m = marquageDe(v); return m && m.punch === 'oui' ? h('span.neufs-marq-chip.vert', { text: 'Pré-enregistré', title: 'Punché / pré-enregistré chez le constructeur, pas vendu à un client' }) : null; }
  function puceRaison(v) { var m = marquageDe(v); var out = []; if (m && MARQUES[m.statut]) out.push(h('span.neufs-marq-chip.' + MARQUES[m.statut][1], { text: MARQUES[m.statut][0] })); var pp = pucePunch(v); if (pp) out.push(pp); return out; }
  function pucesEtiquettes(v) { return etiquettesDe(v).map(function (k) { return h('span.neufs-etiq', { text: ETIQUETTES[k], 'data-etiquette': k }); }); }
  /* Puce « manufacturier » : commande vendue (SRE), étape Livré au client, RDR déclaré — le lien avec le système de commande. */
  function puceConstructeur(v, court) {
    var x = v.extra || {}, rd = rdrDe(v), out = [];
    if (/^SRE$/i.test(String(x.typeCommande || ''))) out.push(h('span.neufs-marq-chip.jaune', { text: court ? 'Commande vendue' : 'Commande vendue (SRE)', title: 'Commande client (SRE) au portail du manufacturier' + (x.commande ? ' · # ' + x.commande : '') }));
    if (!court && /livr[ée]e? au client|retailed/i.test(String(x.etape || ''))) out.push(h('span.neufs-marq-chip.jaune', { text: x.etape, title: 'Étape au portail du manufacturier' }));
    if (rd) out.push(h('span.neufs-marq-chip.' + (rdrDemo(rd) ? 'bleu' : 'jaune'), { text: 'RDR ' + AMX.fmtDateCourte(rd.dateVente) + (rdrDemo(rd) ? ' (démo)' : ''), title: 'Vente déclarée au manufacturier le ' + AMX.fmtDate(rd.dateVente) + (rd.typeVente ? ' · ' + rd.typeVente : '') + (rd.client ? ' · ' + rd.client : '') }));
    return out;
  }
  /* 12 oct. (Maxime) : le droit « Neufs — responsable de la feuille » (neufsFeuille : admin et gestionnaire d'office, à cocher pour un
     utilisateur) décide qui peut marquer ; le serveur le dit aussi (marquage.peutMarquer). Session sans ce droit (ancien script) : comme avant. */
  function peutMarquer() { var d = AMX.neufs.enCache(); if (d && d.marquage && d.marquage.peutMarquer === false) return false; var p = AMX.session && AMX.session.perms; if (p && p.neufsFeuille !== undefined) return !!p.neufsFeuille; return AMX.perm('consulter') || AMX.perm('ficheAchat') || AMX.perm('changerStatut') || AMX.estAdmin(); }
  /* Pastille « Disponible » / « Vendu » / « Échangé » / « Démo » / « Vendu au DMS »… : la réponse claire, en un coup d'œil. */
  function pastilleDispo(v, grande) {
    var r = raisonIndispo(v);
    if (!r) return h('span.dispo.oui' + (grande ? '.grande' : ''), { title: 'En stock, ni vendu, ni échangé, ni démo : à vendre maintenant' }, [h('i', { text: '✓' }), h('span', { text: 'Disponible' })]);
    var m = marquageDe(v), rd = rdrDe(v);
    var titre = MARQUES[r] ? 'Marqué « ' + MARQUES[r][0] + ' » par l\'équipe' + (m && m.par ? ' (' + m.par + ')' : '') : (r === 'sorti' ? 'Disparu du feed' : (/constructeur$/.test(r) ? 'Chez le manufacturier : ' + [commandeTexte(v), rd ? 'RDR du ' + AMX.fmtDate(rd.dateVente) + (rd.typeVente ? ' (' + rd.typeVente + ')' : '') : ''].filter(Boolean).join(' · ') : 'Ce que le DMS / le portail indique'));
    return h('span.dispo.non.' + couleurRaison(r) + (grande ? '.grande' : ''), { title: titre }, [h('i', { text: '✕' }), h('span', { text: RAISONS[r] || r })]);
  }
  function puceExportable(v) { var e = estExportable(v); return e ? h('span.badge.sans-point.' + (e === 'oui' ? 'sarcelle' : 'gris'), { text: EXPORTABLES[e], title: e === 'oui' ? 'Le NIV peut être exporté' : 'Le NIV ne doit pas être exporté' }) : null; }
  /* 21 oct. (Maxime : « enlever les onglets de la deuxième barre sauf DMS absent et manufacturier absent ») : la barre de la
     page n'a plus que Liste · Absents du DMS · Absents du manufacturier. Commandes et Ventes déclarées sont des pastilles de
     la liste (VUES_LISTE), Analyse un bouton de l'en-tête, Équité dans Relance (assets/relance.js). Les anciens ids
     (commandes, ventes, ecarts, equite) sont traduits. 4 nov. : Échanges revient ici, par la bulle « Échanges » du haut. */
  var ONGLETS_NEUFS = ['liste', 'absentsDms', 'absents', 'analyse', 'echanges'];
  var VUES_LISTE = ['table', 'commandes', 'ventes'];
  var ANCIENS_ONGLETS = { commandes: { onglet: 'liste', vue: 'commandes' }, ventes: { onglet: 'liste', vue: 'ventes' }, ecarts: { onglet: 'absentsDms' }, equite: { onglet: 'liste' } };
  /* 4 nov. (Maxime : « l'onglet échange devrait être dans le neuf, mais uniquement pour Hawks et STM, dans une bulle en haut ») :
     les échanges de neufs par texto se font entre Ste-Marie et Hawkesbury seulement. */
  var CIES_ECHANGES = ['STM', 'HAWKS'];
  function cieEchange(c) { return CIES_ECHANGES.indexOf(c) >= 0; }
  function ongletDemande(id) { if (ANCIENS_ONGLETS[id]) return ANCIENS_ONGLETS[id]; return ONGLETS_NEUFS.indexOf(id) >= 0 ? { onglet: id } : null; }
  /* Demandes d'échange (cache du module) : le compteur de Vente › Échanges de neufs sans monter la page. */
  var cacheEchanges = null;
  var MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function libMois(p) { var m = /^(\d{4})-(\d{2})/.exec(String(p || '')); return m ? MOIS_FR[Number(m[2]) - 1] + ' ' + m[1] : String(p || '—'); }
  function peutImporterPortail() { return !!(AMX.perm('ficheAchat') || AMX.perm('changerStatut') || AMX.perm('gererUtilisateurs') || AMX.estAdmin()); }
  /* Détail ou flotte (Maxime, 10 oct. : « une unité FNR veut dire flotte, il faut les séparer en flotte et détail pour GM »).
     Stock GM : le type de commande du portail (extra.typeCommande) — TRE / SRE = détail, FNR / FCN… (F…) = flotte ; les
     unités sans type (feed DMS, Hyundai) comptent au détail. Ventes déclarées GM : les livraisons « parcs » (codes 035, 038). */
  /* 25 déc. (Maxime : « F toujours flotte ») : sans type au DMS, celui du portail GM pour le même NIV, sinon le # de stock — à Ste-Marie,
     F + chiffre (F27271, F26A32) = flotte. Vérifié ce jour-là : 142 stocks F, aucun commandé en détail chez GM. */
  function typeCommandeDe(v) {
    var tc = ((v && v.extra) || {}).typeCommande; if (tc || !v) return String(tc || '').toUpperCase();
    var j = jumeauGm(v); tc = j && (j.extra || {}).typeCommande; if (tc) return String(tc).toUpperCase();
    return v.compagnie === 'STM' && /^F\d/i.test(String(v.stock || '').trim()) ? 'FLOTTE' : '';
  }
  function typeUnite(v) { var tc = typeCommandeDe(v); return tc ? (/^F/.test(tc) ? 'flotte' : 'detail') : ''; }
  function estFlotte(v) { return typeUnite(v) === 'flotte'; }
  function commandeAttente(c) { return String((c && c.etat) || '') === 'attente'; }   /* RFO (demande d'allocation) : pas encore une commande placée */
  function commandeFlotte(c) { return /^F/.test(String((c && c.typeCommande) || '').toUpperCase()); }
  function venteFlotte(v) { return /parcs|fleet|flotte/i.test(String((v && v.typeVente) || '')) || /^03[58]$/.test(String((v && v.typeCode) || '')); }
  /* Marque normalisée (le portail GM donne « Gmc », NHTSA « CHEVROLET », le DMS « VOLKSWAGEN ») ; pour une commande sans
     marque, le code modèle GM la donne : 1 = Chevrolet (autos), C = Chevrolet (camions), T = GMC, 4 = Buick, 6 = Cadillac. */
  function nomMarque(m) { var x = String(m || '').trim(); if (!x) return ''; var u = x.toUpperCase(); if (u === 'GMC' || u === 'BMW' || u === 'VW') return u; if (u === 'VOLKSWAGEN') return 'Volkswagen'; return u.charAt(0) + u.slice(1).toLowerCase(); }
  function marqueCommande(c) { if (c && c.marque) return nomMarque(c.marque); var m = String((c && c.modelNum) || '').toUpperCase(); if (c && c.source === 'gm' && m) { return { '1': 'Chevrolet', 'C': 'Chevrolet', 'T': 'GMC', '4': 'Buick', '6': 'Cadillac' }[m.charAt(0)] || ''; } return c && c.source === 'hyundai' ? 'Hyundai' : ''; }
  /* Maxime (12 oct.) : « dans Ventes déclarées, le tableau met le nombre par mois, et des détails plus clairs, structurés plus bas ».
     Les types du portail (« Achat d'un particulier », « Loc. entreprise/organisme », « Courtesy Transportation Program »…) sont
     regroupés en familles lisibles ; le type exact reste visible sous la famille dans la liste. */
  var GROUPES_VENTE = ['Détail', 'Entreprise', 'Location', 'Flotte', 'Démo / courtoisie', 'Employé / fournisseur GM', 'Autre'];
  function groupeTypeVente(t) {
    var x = String(t || '');
    if (!x) return '—';
    if (/courtesy|courtoisie|demo|démo|slc|loan/i.test(x)) return 'Démo / courtoisie';
    if (/fleet|flotte|parcs/i.test(x)) return 'Flotte';
    if (/employ|fournisseur|supplier/i.test(x)) return 'Employé / fournisseur GM';
    if (/lease|location|^loc\b|loc\./i.test(x)) return 'Location';
    if (/entreprise|organisme|business|company|commercial/i.test(x)) return 'Entreprise';
    if (/particulier|retail|detail|détail/i.test(x)) return 'Détail';
    return 'Autre';
  }
  var MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOIS_LONGS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  function libelleMois(cle, long) { var m = /^(\d{4})-(\d{2})/.exec(String(cle || '')); if (!m) return String(cle || ''); return (long ? MOIS_LONGS : MOIS_COURTS)[Number(m[2]) - 1] + ' ' + m[1]; }
  function libelleTypeVente(t) { var x = String(t || ''); if (/demo|slc|loan|courtoisie/i.test(x)) return 'Démo / courtoisie'; if (/fleet|flotte|parcs/i.test(x)) return 'Flotte'; if (/lease|location|bail/i.test(x)) return 'Location'; if (/retail|detail|détail/i.test(x)) return 'Détail'; return x || '—'; }

  function tranche(j) { if (j === null || j === undefined || isNaN(j)) return null; for (var i = 0; i < TRANCHES.length; i++) if (j >= TRANCHES[i].min && j <= TRANCHES[i].max) return TRANCHES[i]; return TRANCHES[TRANCHES.length - 1]; }
  function statutDms(v) { var cle = String(v.statutLibelle || '').toUpperCase(); var s = STATUTS_DMS[cle]; if (s) return { libelle: s[0], couleur: s[1] }; if (/TRANSIT/.test(cle)) return { libelle: 'En transit', couleur: 'bleu' }; if (/DEMO|DÉMO/.test(cle)) return { libelle: 'Démo', couleur: 'violet' }; if (/ECH/.test(cle)) return { libelle: 'Échange concessionnaire', couleur: 'orange' }; if (/VENDU|SOLD/.test(cle)) return { libelle: 'Vendu', couleur: 'jaune' }; return { libelle: v.statutLibelle || v.statut || '—', couleur: 'gris' }; }
  function estDemo(v) { return /DEMO|DÉMO/i.test(String(v.statutLibelle || '')); }
  function estEchange(v) { return /ECH/i.test(String(v.statutLibelle || '')); }
  /* 25 déc. 2026 (Maxime : « simplifier la lecture des inventaires de neuf, surtout GM ; le compteur en haut ne marche pas avec les
     choix plus bas ») — le DMS de Ste-Marie écrit « TRAVERSE Z », « SIERRA 150 », « GMC › SILVERADO »… : un seul nom par modèle GM,
     le même à Ste-Marie et à Hawkesbury, avec la bonne marque. Hors GM, le modèle reste celui du DMS. */
  var CIES_GM = ['STM', 'HAWKS'];
  var FAMILLES_GM = [[/HUMMER/, 'GMC', 'Hummer EV'], [/SUBURBAN/, 'Chevrolet', 'Suburban'], [/TAHOE/, 'Chevrolet', 'Tahoe'], [/YUKON.*\bXL\b/, 'GMC', 'Yukon XL'], [/YUKON/, 'GMC', 'Yukon'],
    [/ESCALADE IQ/, 'Cadillac', 'Escalade IQ'], [/ESCALADE/, 'Cadillac', 'Escalade'], [/EQUINOX.*\bEV\b/, 'Chevrolet', 'Equinox EV'], [/EQUINOX/, 'Chevrolet', 'Equinox'],
    [/TRAIL ?BLAZER/, 'Chevrolet', 'Trailblazer'], [/BLAZER.*\bEV\b/, 'Chevrolet', 'Blazer EV'], [/BLAZER/, 'Chevrolet', 'Blazer'], [/\bBOLT\b/, 'Chevrolet', 'Bolt'], [/ENCORE/, 'Buick', 'Encore GX'], [/ENVISION/, 'Buick', 'Envision'],
    [/ENVISTA/, 'Buick', 'Envista'], [/ENCLAVE/, 'Buick', 'Enclave'], [/LYRIQ/, 'Cadillac', 'Lyriq'], [/OPTIQ/, 'Cadillac', 'Optiq'], [/VISTIQ/, 'Cadillac', 'Vistiq'], [/\bCT4\b/, 'Cadillac', 'CT4'], [/\bCT5\b/, 'Cadillac', 'CT5'],
    [/\bXT4\b/, 'Cadillac', 'XT4'], [/\bXT5\b/, 'Cadillac', 'XT5'], [/\bXT6\b/, 'Cadillac', 'XT6'], [/ACADIA/, 'GMC', 'Acadia'], [/TERRAIN/, 'GMC', 'Terrain'], [/CANYON/, 'GMC', 'Canyon'], [/COLORADO/, 'Chevrolet', 'Colorado'],
    [/CORVETTE/, 'Chevrolet', 'Corvette'], [/TRAVERSE/, 'Chevrolet', 'Traverse'], [/\bTRAX\b/, 'Chevrolet', 'Trax'], [/MALIBU/, 'Chevrolet', 'Malibu'], [/SAVANA/, 'GMC', 'Savana'], [/EXPRESS/, 'Chevrolet', 'Express']];
  var fichesGm = { donnees: null, jumeaux: {}, dms: {}, familles: null };
  function indexerGm(d) {   /* une fois par lecture : le véhicule du DMS retrouvé au portail GM (même concession, même NIV) */
    if (!d || fichesGm.donnees === d) return;
    var j = {}, m = {}; (d.vehicules || []).forEach(function (v) { if (v.vin && v.enStock && CIES_GM.indexOf(v.compagnie) >= 0) (origineDe(v) === 'constructeur' ? j : m)[v.compagnie + '|' + v.vin] = v; });
    fichesGm = { donnees: d, jumeaux: j, dms: m, familles: new WeakMap() };
  }
  /* En transit au portail GM et pas (encore) au DMS de la même concession : tout Hawkesbury, une partie de Ste-Marie. */
  function routePortail(v) { return v.enStock && origineDe(v) === 'constructeur' && CIES_GM.indexOf(v.compagnie) >= 0 && /TRANSIT/.test(String(v.statutLibelle || '').toUpperCase()) && !fichesGm.dms[v.compagnie + '|' + v.vin]; }
  function jumeauGm(v) { return origineDe(v) === 'dms' ? fichesGm.jumeaux[v.compagnie + '|' + v.vin] || null : null; }
  function chercherFamille(v) {
    var m = normTexte(v.modele), t = (m + ' ' + normTexte(v.version)).trim(), camion = /SILVERADO|SIERRA/.exec(m) || (FAMILLES_GM.some(function (x) { return x[0].test(m); }) ? null : /SILVERADO|SIERRA/.exec(t));   /* le portail écrit « Yukon › SIERRA : AT4X/YUKON/YKNXL : … » : le modèle prime */
    if (camion) {
      var nom = camion[0] === 'SIERRA' ? 'Sierra' : 'Silverado', marque = nom === 'Sierra' ? 'GMC' : 'Chevrolet';
      if (/\bEV\b/.test(t)) return { marque: marque, nom: nom + ' EV' };
      var taille = /(1500|2500|3500)/.exec(m) || /(1500|2500|3500)/.exec(t), code = /^[CT][CK](10|15|20|25|30|35)\d/.exec(String(v.modelNum || '').toUpperCase());
      var n = taille ? taille[1] : (code ? { 1: '1500', 2: '2500', 3: '3500' }[code[1].charAt(0)] : (/\b150\b/.test(t) ? '1500' : ''));
      return { marque: marque, nom: nom + (n ? ' ' + n : ''), flou: !n };
    }
    for (var i = 0; i < FAMILLES_GM.length; i++) if (FAMILLES_GM[i][0].test(m)) {
      if (/^(Yukon|Equinox|Blazer)$/.test(FAMILLES_GM[i][2])) for (var k = 0; k < i; k++) if (FAMILLES_GM[k][0].test(t) && FAMILLES_GM[k][2].indexOf(FAMILLES_GM[i][2]) === 0) return { marque: FAMILLES_GM[k][1], nom: FAMILLES_GM[k][2] };
      return { marque: FAMILLES_GM[i][1], nom: FAMILLES_GM[i][2] };
    }
    return null;
  }
  function familleDe(v) {
    if (CIES_GM.indexOf(v.compagnie) < 0) return { marque: nomMarque(v.marque), nom: v.modele || '' };
    var garde = fichesGm.familles && fichesGm.familles.get(v); if (garde) return garde;
    var j = jumeauGm(v), f = (j && chercherFamille(j)) || chercherFamille(v);   /* même NIV au portail GM : son modèle fait foi */
    f = f || { marque: nomMarque(v.marque), nom: v.modele || '' };
    if (fichesGm.familles) fichesGm.familles.set(v, f);
    return f;
  }
  /* La version sans répéter le modèle (« TAHOE RST 4RM » → « RST 4RM ») ; vide au DMS (Hawkesbury) : celle du portail GM. */
  function versionCourte(v) {
    var j = v.version ? null : jumeauGm(v), t = String(v.version || (j && j.version) || '').split(' : ').pop().trim();
    if (CIES_GM.indexOf(v.compagnie) < 0) return t;
    familleDe(v).nom.split(' ').concat(['Silverado', 'Sierra']).forEach(function (m) { t = t.replace(new RegExp('(^|\\s)' + m + '(?=\\s|$)', 'i'), ' '); });
    return t.replace(/\b[24]WD\b|\b4dr\b/gi, ' ').replace(/\s+/g, ' ').trim();
  }
  function nomCourt(v) { return CIES_GM.indexOf(v.compagnie) < 0 ? nomVehicule(v) : [v.annee, familleDe(v).nom, versionCourte(v)].filter(Boolean).join(' '); }
  function couleurCourte(c) { c = String(c || '').trim(); return c && c === c.toUpperCase() ? c.charAt(0) + c.slice(1).toLowerCase() : c; }
  /* Pas encore arrivé : en transit ou commandé au DMS, ou en transit au portail GM (le DMS de Ste-Marie l'écrit « Commandé » ou « En stock »). */
  function estEnRoute(v) {
    var s = String(v.statutLibelle || '').toUpperCase(), j = jumeauGm(v);
    if (/TRANSIT/.test(s)) return true;
    if (j) return /TRANSIT/.test(String(j.statutLibelle || '').toUpperCase());
    return s === 'COMMANDE';
  }
  function plusDe60(v) { return (v.jours || 0) > 60 && !estEchange(v) && (v.jours || 0) < FANTOME_J; }
  function nomVehicule(v) { return [v.annee, v.modele, v.version].filter(Boolean).join(' '); }
  function cleGroupe(v) { return (v.modele || '—') + '\u0001' + (v.version || '—'); }
  function fmtJours(j) { return j === null || j === undefined || isNaN(j) ? '—' : AMX.fmtNombre(j) + ' j'; }
  function moyenne(l) { return l.length ? Math.round(l.reduce(function (a, b) { return a + b; }, 0) / l.length) : null; }
  function isoJoursAvant(n) { var d = new Date(Date.now() - n * 86400000); return d.toISOString().slice(0, 10); }
  function debut12Mois() { var n = new Date(), d = new Date(n.getFullYear(), n.getMonth() - 11, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-01'; }
  function nomCie(c) { return AMX.COMPAGNIES_TOUTES[c] || c || ''; }

  function injecterCss() {
    if (document.getElementById('css-neufs')) return;
    var s = document.createElement('style'); s.id = 'css-neufs';
    s.textContent = [
      '.neufs-page .carte { margin-bottom: 12px; }',
      /* Concessions en pastilles sur une ligne (la liste verticale commune prend 300 px : trop long ici) */
      '.neufs-flotte-badge { margin-left: 6px; font-size: 12px; vertical-align: 1px; }',
      '.neufs-rabais { font-size: 12px; color: var(--vert-fonce); font-weight: 600; white-space: nowrap; cursor: help; }',
      '.neufs-rabais-liste { margin: 0 0 10px; padding-left: 18px; font-size: 13px; } .neufs-rabais-liste li { margin: 2px 0; }',
      /* Pipeline : commandées → transit → stock → démos → vendues */
      '.neufs-pipeline .neufs-etapes { display: flex; align-items: stretch; gap: 4px; padding: 10px 12px; overflow-x: auto; } .neufs-etapes .fleche { align-self: center; color: var(--encre-4); font-size: 18px; padding: 0 2px; flex: none; }',
      '.neufs-etape { flex: 1 1 140px; min-width: 130px; text-align: left; background: var(--carte-2); border: 1px solid var(--ligne); border-radius: 10px; padding: 8px 12px; cursor: pointer; font: inherit; color: var(--encre); position: relative; overflow: hidden; } .neufs-etape:hover { border-color: var(--encre-3); }',
      '.neufs-etape::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--ligne-forte); } .neufs-etape.gris::before { background: var(--encre-4); } .neufs-etape.vert::before { background: var(--vert); } .neufs-etape.bleu::before { background: var(--bleu); } .neufs-etape.violet::before { background: var(--violet); } .neufs-etape.sombre::before { background: var(--noir-2); }',
      '@media (max-width: 640px) { .neufs-pipeline .neufs-etapes { flex-wrap: wrap; overflow: visible; } .neufs-etapes .fleche { display: none; } .neufs-etape { flex: 1 1 calc(50% - 4px); min-width: 0; } }',
      '.neufs-etape .n { font-size: 24px; font-weight: 700; line-height: 1.1; } .neufs-etape .nom { font-size: 12px; font-weight: 600; margin-top: 2px; } .neufs-etape .sous { font-size: 12px; color: var(--encre-3); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      /* Onglets de la page */
      /* 4 nov. : bulle « Échanges » à côté du titre (Ste-Marie et Hawkesbury) */
      '.neufs-titre { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .neufs-bulle-ech { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--vert-clair); background: var(--vert-clair); color: var(--vert-fonce); border-radius: 999px; padding: 4px 12px 4px 10px; font: inherit; font-size: 13px; font-weight: 600; line-height: 1.2; cursor: pointer; white-space: nowrap; } .neufs-bulle-ech .ico svg { width: 15px; height: 15px; display: block; } .neufs-bulle-ech b { font-size: 12px; font-weight: 700; color: var(--vert-fonce); background: #fff; border-radius: 999px; padding: 1px 7px; } .neufs-bulle-ech b.rouge { color: #fff; background: var(--rouge); } .neufs-bulle-ech:hover { border-color: var(--vert); } .neufs-bulle-ech.actif { background: var(--vert); border-color: var(--vert); color: #fff; } .neufs-bulle-ech.actif b { background: rgba(255,255,255,.25); color: #fff; } .neufs-bulle-ech.actif b.rouge { background: var(--rouge); } .neufs-bulle-ech .bulle-x { font-size: 16px; line-height: 1; margin-left: 2px; color: inherit; }',
      '.neufs-onglets { display: flex; gap: 4px; border-bottom: 1px solid var(--ligne); margin: 2px 0 12px; overflow-x: auto; } .neufs-onglets button { border: 0; border-bottom: 2px solid transparent; background: none; padding: 8px 12px; font: inherit; font-size: 13.5px; color: var(--encre-3); cursor: pointer; display: inline-flex; gap: 6px; align-items: center; white-space: nowrap; margin-bottom: -1px; } .neufs-onglets button b { font-weight: 600; font-size: 12px; color: var(--encre-3); background: var(--gris-bg); border-radius: 999px; padding: 1px 7px; } .neufs-onglets button:hover { color: var(--encre); } .neufs-onglets button.actif { color: var(--vert); border-bottom-color: var(--vert); font-weight: 600; } .neufs-onglets button.actif b { color: var(--vert); background: var(--vert-clair); } .neufs-onglets button b.rouge, .neufs-onglets button.actif b.rouge { color: #fff; background: var(--rouge, #B42318); }',
      '.neufs-panneau.cache { display: none; }',
      '.neufs-cmd .tableau { min-width: 640px; } .neufs-cmd td.num, .neufs-cmd th.num { text-align: right; font-variant-numeric: tabular-nums; } .neufs-cmd tr.modele { cursor: pointer; } .neufs-cmd tr.modele:hover td { background: var(--carte-2); } .neufs-cmd tr.modele.ouvert td { background: var(--carte-2); } .neufs-cmd tr.version td:first-child { padding-left: 26px; color: var(--encre-2); } .neufs-cmd tr.version.cache { display: none; } .neufs-cmd tr.total td { font-weight: 700; border-top: 2px solid var(--ligne-forte); }',
      '.neufs-panneau h3 { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); margin: 0 0 6px; }',
      '.neufs-cartes { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin-bottom: 12px; }',
      '.neufs-carte { text-align: left; background: var(--carte); border: 1px solid var(--ligne); border-radius: var(--rayon); padding: 8px 10px 7px 12px; display: flex; flex-direction: column; gap: 2px; box-shadow: var(--ombre); position: relative; overflow: hidden; cursor: pointer; }',
      '.neufs-carte::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--ligne-forte); }',
      '.neufs-carte.vert::before { background: var(--vert); } .neufs-carte.bleu::before { background: var(--bleu); } .neufs-carte.ambre::before { background: var(--ambre); } .neufs-carte.rouge::before { background: var(--rouge); } .neufs-carte.violet::before { background: var(--violet); } .neufs-carte.sombre::before { background: var(--noir-2); }',
      '.neufs-carte.actif { border-color: var(--encre); box-shadow: 0 0 0 2px rgba(0,0,0,.08); }',
      '.neufs-carte .nom { font-size: 12px; color: var(--encre-3); font-weight: 600; text-transform: uppercase; letter-spacing: .04em; } .neufs-carte .n { font-size: 20px; font-weight: 700; line-height: 1.1; } .neufs-carte .bas { font-size: 12px; color: var(--encre-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.neufs-jauge { display: flex; height: 14px; border-radius: 7px; overflow: hidden; background: var(--gris-bg); margin: 8px 0 6px; }',
      '.neufs-jauge i { display: block; height: 100%; } .neufs-jauge .vert { background: var(--vert); } .neufs-jauge .bleu { background: var(--bleu); } .neufs-jauge .ambre { background: var(--ambre); } .neufs-jauge .rouge { background: var(--rouge); } .neufs-jauge .sombre { background: var(--noir-2); }',
      '.neufs-legende { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; } .neufs-legende button { background: none; border: 0; padding: 0; font: inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; color: var(--encre-2); } .neufs-legende button.actif { font-weight: 700; color: var(--encre); } .neufs-legende i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }',
      '.neufs-legende i.vert { background: var(--vert); } .neufs-legende i.bleu { background: var(--bleu); } .neufs-legende i.ambre { background: var(--ambre); } .neufs-legende i.rouge { background: var(--rouge); } .neufs-legende i.sombre { background: var(--noir-2); }',
      '.neufs-statuts { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; } .neufs-statuts .etiquette { margin-right: 4px; } .neufs-statuts .sep { width: 1px; height: 22px; background: var(--ligne); margin: 0 6px; }',
      '.neufs-marques { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: -4px 0 12px; } .neufs-marques .etiquette { margin-right: 4px; }',
      '.neufs-marque { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--bordure); border-radius: 999px; background: var(--carte); color: var(--encre-2); font: inherit; font-size: 12.5px; cursor: pointer; } .neufs-marque:hover { border-color: var(--encre-3); } .neufs-marque b { font-weight: 600; color: var(--encre-3); } .neufs-marque.actif { border-color: var(--encre); color: var(--encre); background: var(--gris-bg); font-weight: 600; } .neufs-marque.actif b { color: var(--encre); }',
      '.neufs-statut { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border: 1px solid var(--bordure); border-radius: 999px; background: #fff; color: var(--encre); font: inherit; font-size: 13px; cursor: pointer; } .neufs-statut:hover { border-color: var(--encre-3); } .neufs-statut b { font-weight: 700; } .neufs-statut i { width: 8px; height: 8px; border-radius: 50%; background: var(--encre-3); }',
      '.neufs-statut.vert i { background: var(--vert); } .neufs-statut.bleu i { background: var(--bleu); } .neufs-statut.violet i { background: var(--violet); } .neufs-statut.ambre i { background: var(--ambre); } .neufs-statut.gris i { background: var(--encre-3); }',
      '.neufs-statut.actif { border-color: var(--vert); background: var(--vert-clair); box-shadow: 0 0 0 1px var(--vert) inset; }',
      '.neufs-outils { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; } .neufs-outils .recherche { display: flex; align-items: center; gap: 6px; flex: 1 1 200px; } .neufs-outils .recherche svg { width: 16px; height: 16px; color: var(--encre-3); } .neufs-outils .recherche input { flex: 1; height: 32px; } .neufs-outils select { height: 32px; width: auto; } .neufs-outils .compte { margin-left: auto; font-size: 12px; }',
      '.badge.orange { color: #9A4A0B; background: #FDE8D6; border-color: #F5C9A3; } .badge.jaune { color: #5C4600; background: #FFF3B0; border-color: #E8CF5A; }',
      '.neufs-etiq { display: inline-flex; align-items: center; font-size: 12px; font-weight: 600; padding: 1px 7px; border-radius: 6px; background: #EEF0F3; border: 1px solid #D5D9DF; color: var(--encre-2); margin-right: 4px; margin-top: 2px; }',
      '.neufs-table td.num { white-space: nowrap; } .neufs-table td.num .km-defaut { color: var(--encre-3); font-style: italic; }',
      '.neufs-marquage-form .etiquettes { display: flex; flex-wrap: wrap; gap: 6px; } .neufs-marquage-form .etiquettes button { font: inherit; font-size: 12.5px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--bordure); background: #fff; cursor: pointer; } .neufs-marquage-form .etiquettes button.actif { background: var(--encre); color: #fff; border-color: var(--encre); }',
      '.neufs-table { overflow-x: auto; } .neufs-table .tableau { width: 100%; table-layout: auto; } .neufs-table td, .neufs-table th { padding: 6px 8px; vertical-align: top; } .neufs-table th { white-space: nowrap; } .neufs-table tr.rangee { cursor: pointer; } .neufs-table tr.rangee:hover td { background: var(--carte-2); }',
      '.neufs-table td.dispo-cell { white-space: nowrap; } .neufs-table td.dispo-cell .sous { margin-top: 3px; } .neufs-table td.dispo-cell .sous .neufs-marq-chip { font-size: 12px; padding: 1px 6px; margin-right: 0; margin-top: 2px; } .neufs-table td.note { white-space: normal; min-width: 150px; max-width: 260px; } .neufs-table td.note .details { margin-top: 2px; } .neufs-table td.note .btn.petit { margin: 3px 0 0; display: inline-block; } .neufs-table td.note .badge { margin-right: 4px; }',
      '.neufs-table td.vehicule { min-width: 150px; } .neufs-table td.vehicule .nom { font-weight: 600; } .neufs-table td.vehicule .vin { font-family: var(--mono); font-size: 12px; color: var(--encre-3); }',
      '.neufs-table th.tri { cursor: pointer; user-select: none; } .neufs-table th.tri.actif { color: var(--encre); }',
      '.neufs-table td.num, .neufs-table th.num { text-align: right; font-variant-numeric: tabular-nums; }',
      '.neufs-table tr.sorti td { color: var(--encre-3); }',
      '.neufs-groupes .tableau { min-width: 720px; } .neufs-groupes td.num, .neufs-groupes th.num { text-align: right; font-variant-numeric: tabular-nums; } .neufs-groupes tr.modele td { background: var(--carte-2); font-weight: 700; } .neufs-groupes tr.version td:first-child { padding-left: 26px; }',
      '.neufs-groupes tr.version { cursor: pointer; } .neufs-groupes tr.version:hover td { background: var(--gris-bg); }',
      '.neufs-appro.long { color: var(--rouge); font-weight: 700; } .neufs-appro.court { color: var(--vert); font-weight: 700; }',
      '.neufs-revue { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; } .neufs-revue .bloc { background: var(--carte-2); border: 1px solid var(--ligne); border-radius: 8px; padding: 8px 10px; font-size: 12.5px; } .neufs-revue .bloc b { display: block; font-size: 15px; } .neufs-revue .bloc ul { margin: 6px 0 0; padding-left: 16px; } .neufs-revue .bloc li { margin: 2px 0; } .neufs-revue .bloc li a { cursor: pointer; }',
      '.neufs-fiche { display: grid; grid-template-columns: 1.2fr 1fr; gap: 16px; } @media (max-width: 760px) { .neufs-fiche { grid-template-columns: 1fr; } }',
      '.neufs-fiche h4 { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); margin: 14px 0 6px; } .neufs-fiche h4:first-child { margin-top: 0; }',
      '.neufs-exclus { margin-top: 12px; font-size: 12.5px; } .neufs-exclus summary { cursor: pointer; color: var(--encre-3); font-weight: 600; } .neufs-exclus ul { margin: 8px 0 0; padding-left: 18px; line-height: 1.7; } .neufs-exclus .btn.petit { margin-left: 4px; }',
      '.neufs-fiche dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 12px; font-size: 12.5px; margin: 0; } .neufs-fiche dt { color: var(--encre-3); } .neufs-fiche dd { margin: 0; }',
      '.neufs-prix { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; } .neufs-prix .tuile { background: var(--carte-2); border: 1px solid var(--ligne); border-radius: 8px; padding: 8px 10px; } .neufs-prix .l { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); } .neufs-prix .v { font-size: 16px; font-weight: 700; }',
      '.neufs-options { display: flex; flex-wrap: wrap; gap: 4px; } .neufs-options span { background: var(--gris-bg); border-radius: 999px; padding: 2px 8px; font-size: 12px; }',
      '.neufs-vide { padding: 28px 12px; text-align: center; color: var(--encre-3); }',
      '.neufs-ecarts tr.ecart { cursor: pointer; } .neufs-ecarts tr.ecart:hover td { background: var(--gris-bg); }',
      '.neufs-ecarts td.diff { color: #C62828; font-weight: 700; }',   /* 22 nov. : code modèle / couleur différents */
      '.neufs-origine { margin: 0; } .neufs-origine button, .neufs-flotte button { display: inline-flex; gap: 6px; align-items: center; padding: 5px 12px; font-size: 12.5px; } .neufs-origine button b, .neufs-flotte button b { font-weight: 600; font-size: 12px; color: var(--encre-3); background: var(--gris-bg); border-radius: 999px; padding: 0 7px; } .neufs-origine button.actif b, .neufs-flotte button.actif b { color: var(--vert); background: var(--vert-clair); } .neufs-origine button.vide:not(.actif) { color: var(--encre-3); opacity: .75; }',
      /* 21 oct. : l'entonnoir sous les concessions — Inventaire (DMS | Manufacturier) puis Type (Détail | Flotte | Tout) */
      '.neufs-etapes2 { display: flex; flex-wrap: wrap; gap: 8px 22px; align-items: center; margin: 2px 0 12px; } .neufs-palier { display: inline-flex; align-items: center; gap: 8px; } .neufs-palier .etiquette { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); font-weight: 600; } .neufs-palier.cache { display: none; }',
      '.neufs-statut.portail i { background: var(--bleu); } .neufs-statut.portail.actif { background: var(--bleu); color: #fff; } .neufs-statut.portail.actif b { color: #fff; background: rgba(255,255,255,.22); }',
      '.neufs-page .btn.actif { background: var(--encre); color: #fff; border-color: var(--encre); }',
      '.neufs-filtres-ventes { margin-bottom: 10px; }',
      '.neufs-panneau .carte-entete { flex-wrap: wrap; } .neufs-panneau .carte-entete h2 { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; min-width: 0; } .neufs-panneau .carte-entete h2 .sous { font-weight: 400; font-size: 12px; color: var(--encre-3); }',
      '.neufs-portail-grille { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }',
      '.neufs-portail-grille .tableau { min-width: 0; } .neufs-portail-grille td.num, .neufs-portail-grille th.num { text-align: right; font-variant-numeric: tabular-nums; }',
      '.neufs-mois { display: flex; gap: 4px; align-items: flex-end; height: 72px; margin: 4px 0 2px; } .neufs-mois i { flex: 1; background: var(--vert); border-radius: 3px 3px 0 0; min-height: 2px; position: relative; } .neufs-mois i.actuel { background: var(--bleu); }',
      '.neufs-mois-leg { display: flex; gap: 4px; font-size: 12px; color: var(--encre-3); } .neufs-mois-leg span { flex: 1; text-align: center; }',
      /* Marquage interne : rangées teintées aux couleurs de Maxime (vendu vert, échangé orange, démo bleu), pastille Disponible / Vendu… */
      '.neufs-demo { display: inline-block; background: #6D28D9; color: #fff; font-size: 12px; font-weight: 800; letter-spacing: .04em; line-height: 1; padding: 4px 8px; border-radius: 6px; margin-right: 8px; vertical-align: middle; }',
      '.neufs-table tr.marq-vendu td { background: #FFF3B0; } .neufs-table tr.marq-echange td { background: #FDE8D6; } .neufs-table tr.marq-demo td { background: #DDF0FB; } .neufs-table tr.marq-livre td { background: #ECECEC; color: var(--encre-2); } .neufs-table tr.marq-punch td { background: #DDF7D6; }',
      '.neufs-ventes-mois td, .neufs-ventes-mois th { padding: 5px 8px; } .neufs-ventes-mois tr.actuel td { background: var(--vert-clair); font-weight: 600; } .neufs-ventes-mois tr.vide td { color: var(--encre-3); } .neufs-ventes-mois tr.total td { border-top: 2px solid var(--bordure); font-weight: 600; } .neufs-livraisons tr.groupe td { background: var(--gris-bg); font-size: 12.5px; padding: 7px 10px; border-top: 2px solid var(--bordure); } .neufs-livraisons td.type .petit { font-size: 12px; }',
      '.neufs-table tr.rangee.absent-dms td { background: #FDE2E2; } .neufs-table tr.rangee.absent-dms td:first-child { box-shadow: inset 4px 0 0 #C62828; } .neufs-marq-chip.rouge { color: #8E1B1B; background: #FDE2E2; border-color: #F3B4B4; } .neufs-marq-chip.rouge.grande { font-size: 12.5px; padding: 4px 10px; } .neufs-statut.rouge i { background: #C62828; } .neufs-absent-dms { margin: 0 0 10px; padding: 8px 10px; border-radius: 8px; background: #FDE2E2; color: #8E1B1B; font-size: 12.5px; } .neufs-marq-chip.ambre { color: #7A4B00; background: #FFF1D6; border-color: #F2C879; } .neufs-ecarts tr.absent-manufacturier td:first-child { box-shadow: inset 4px 0 0 #C62828; } .neufs-ecarts tr.sorti-manufacturier td:first-child { box-shadow: inset 4px 0 0 #E0A52A; }',
      '.neufs-table tr.rangee.marq-vendu:hover td { background: #FFEC8F; } .neufs-table tr.rangee.marq-echange:hover td { background: #FBDCC0; } .neufs-table tr.rangee.marq-demo:hover td { background: #CBE7F8; } .neufs-table tr.rangee.marq-livre:hover td { background: #E2E2E2; } .neufs-table tr.rangee.marq-punch:hover td { background: #CDF1C3; } .neufs-table tr.rangee.absent-dms:hover td { background: #FACACA; }',
      '.dispo { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; font-size: 12px; line-height: 1; padding: 5px 10px 5px 8px; border-radius: 999px; border: 1.5px solid; white-space: nowrap; } .dispo i { font-style: normal; font-size: 12px; } .dispo.grande { font-size: 14px; padding: 8px 14px 8px 11px; }',
      '.dispo.oui { color: var(--vert-fonce); background: #fff; border-color: var(--vert); } .dispo.non { color: #fff; } .dispo.non.jaune { color: #3A2D00; background: #F6C700; border-color: #E0B300; } .dispo.non.orange { background: #E8761B; border-color: #E8761B; } .dispo.non.bleu { background: var(--bleu); border-color: var(--bleu); } .dispo.non.gris { background: var(--encre-3); border-color: var(--encre-3); }',
      '.neufs-table td.marquage .btn.petit { margin-left: 4px; } .neufs-table td.marquage .details { font-size: 12px; color: var(--encre-2); margin-top: 3px; white-space: normal; max-width: 260px; } .neufs-marq-chip { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; border: 1px solid; margin-right: 4px; } .neufs-marq-chip.vert { color: var(--vert-fonce); background: #DDF7D6; border-color: #A9DE9C; } .neufs-marq-chip.jaune { color: #5C4600; background: #FFF3B0; border-color: #E8CF5A; } .neufs-marq-chip.orange { color: #9A4A0B; background: #FDE8D6; border-color: #F5C9A3; } .neufs-marq-chip.bleu { color: var(--bleu); background: var(--bleu-bg); border-color: var(--bleu-bord); } .neufs-marq-chip.gris { color: var(--encre-2); background: #ECECEC; border-color: #CFCFCF; } .neufs-marq-chip.vente { color: var(--vert-fonce); background: #DDF7D6; border-color: #A9DE9C; cursor: pointer; } .neufs-table td.note .btn.petit.primaire { margin-left: 4px; }',
      '.neufs-statut.dispo-oui i { background: var(--vert-fonce); box-shadow: 0 0 0 2px #fff inset; } .neufs-statut.jaune i { background: #F6C700; } .neufs-statut.orange i { background: #E8761B; } .neufs-statut.sarcelle i { background: var(--sarcelle); }',
      '.neufs-marquage-form label { display: block; font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); margin: 12px 0 6px; } .neufs-marquage-form label:first-child { margin-top: 0; } .neufs-marquage-form .segment button { padding: 8px 12px; font-size: 13px; font-weight: 600; } .neufs-marquage-form .segment button.actif.jaune { background: #F6C700; color: #3A2D00; } .neufs-marquage-form .segment button.actif.vert { background: var(--vert); color: #fff; } .neufs-marquage-form .segment button.actif.orange { background: #E8761B; color: #fff; } .neufs-marquage-form .segment button.actif.bleu { background: var(--bleu); color: #fff; } .neufs-marquage-form .segment button.actif.gris { background: var(--encre-3); color: #fff; } .neufs-marquage-form .segment button.actif.oui { background: var(--vert-fonce); color: #fff; } .neufs-marquage-form .segment button.actif.non { background: var(--encre-3); color: #fff; } .neufs-marquage-form .apercu { margin: 12px 0 0; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; } .neufs-marquage-form .saisie { width: 100%; } .neufs-marquage-form .grille { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; } @media (max-width: 560px) { .neufs-marquage-form .grille { grid-template-columns: 1fr; } }',
      '.neufs-signet { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-top: 4px; } .neufs-signet p { margin: 4px 0 8px; font-size: 12.5px; color: var(--encre-2); line-height: 1.5; }',
      '.neufs-echanges .neufs-ech-chip { display: inline-block; font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; border: 1px solid; white-space: nowrap; } .neufs-ech-chip.en_attente { color: #7A4B00; background: #FFF1D6; border-color: #F2C879; } .neufs-ech-chip.accepte { color: var(--vert-fonce); background: #E3F4E6; border-color: var(--vert); } .neufs-ech-chip.refuse { color: #8E1B1B; background: #FDE2E2; border-color: #F3B4B4; } .neufs-ech-chip.annule { color: var(--encre-3); background: var(--gris-bg); border-color: var(--bordure); } .neufs-echanges td .btn.petit { margin: 2px 4px 2px 0; } .neufs-ech-texto { margin: 10px 0 0; padding: 10px 12px; border-radius: 10px; background: var(--gris-bg); font-size: 12.5px; line-height: 1.5; color: var(--encre-2); white-space: pre-wrap; } .neufs-ech-form label { display: block; font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--encre-3); margin: 12px 0 6px; } .neufs-ech-form label:first-child { margin-top: 0; } .neufs-ech-form .grille { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .neufs-ech-form .saisie, .neufs-ech-form select { width: 100%; } .neufs-ech-veh { padding: 8px 12px; border-radius: 10px; border: 1px solid var(--bordure); font-size: 13px; } .neufs-echanges .neufs-ech-attente td { background: #FFF8E8; } .neufs-echanges td.msg { white-space: normal; max-width: 260px; font-size: 12.5px; color: var(--encre-2); }'
    ].join('\n');
    document.head.appendChild(s);
  }

  /* ------------------------------ Données ------------------------------ */
  var cache = { donnees: null, le: 0, promesse: null };
  var cachePortail = { donnees: null, le: 0, promesse: null };
  /* 6 nov. (Maxime : « importe les rabais de D2C ») : les rabais affichés pour chaque véhicule sur le site de la concession,
     lus par le favori D2C à l'import (RabaisD2c.gs, ?rabaisD2c=1). Partagés avec Relance › Équité. `comptant` = réservé à
     l'achat comptant (non-stackable, cash purchase) : ne se combine pas avec un taux spécial du constructeur. */
  var rabaisCache = { rep: null, quand: 0, promesse: null };
  var RABAIS_FRAIS_J = 7;
  function jourLocal() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  AMX.rabaisD2c = {
    charger: function (force) {
      if (!force && rabaisCache.rep && Date.now() - rabaisCache.quand < AMX.dureeCopie(10 * 60000)) return Promise.resolve(rabaisCache.rep);
      if (rabaisCache.promesse) return rabaisCache.promesse;
      rabaisCache.promesse = AMX.get({ rabaisD2c: 1 }, { discret: true, secours: false }).then(function (d) {
        rabaisCache.promesse = null;
        var parVin = {}, ajd = jourLocal();
        if (d && d.ok && d.cies) Object.keys(d.cies).forEach(function (cie) {
          var c = d.cies[cie]; if (!c || !c.vins) return;
          if (Date.now() - new Date(c.le || 0).getTime() > RABAIS_FRAIS_J * 86400000) return;
          Object.keys(c.vins).forEach(function (vin) {
            var l = (c.vins[vin].r || []).filter(function (x) { return !x[3] || x[3] >= ajd; }).map(function (x) { return { nom: String(x[0] || ''), montant: Number(x[1]) || 0, source: String(x[2] || ''), fin: x[3] || '', comptant: !!x[4] }; });
            if (l.length) parVin[vin] = { cie: cie, le: c.le, liste: l };
          });
        });
        rabaisCache.rep = { cies: (d && d.cies) || {}, parVin: parVin, ancien: !(d && d.ok && d.cies) }; rabaisCache.quand = Date.now();
        try { document.dispatchEvent(new CustomEvent('amx:rabaisD2c')); } catch (e) {}
        return rabaisCache.rep;
      }, function (e) { rabaisCache.promesse = null; throw e; });
      return rabaisCache.promesse;
    },
    enCache: function () { return rabaisCache.rep; },
    /** [{ nom, montant, source, fin, comptant }] ou null */
    de: function (vin) { var r = rabaisCache.rep, x = r && r.parVin ? r.parVin[String(vin || '').toUpperCase()] : null; return x ? x.liste : null; },
    totaux: function (liste) { var t = { cumulables: 0, comptant: 0 }; (liste || []).forEach(function (x) { if (x.comptant) t.comptant += x.montant; else t.cumulables += x.montant; }); t.total = t.cumulables + t.comptant; return t; },
    texte: function (liste) { return (liste || []).map(function (x) { return x.nom + ' : ' + AMX.fmtArgent(x.montant) + (x.comptant ? ' (achat comptant seulement)' : ''); }).join('\n'); },
    vider: function () { rabaisCache = { rep: null, quand: 0, promesse: null }; }
  };
  var DUREE_CACHE_MS = 5 * 60000;
  AMX.neufs = {
    charger: function (force) {
      if (!force && cache.donnees && Date.now() - cache.le < AMX.dureeCopie(DUREE_CACHE_MS)) return Promise.resolve(cache.donnees);
      if (cache.promesse) return cache.promesse;
      cache.promesse = AMX.get({ neufs: 1 }, { gz: true, copie: 'neufs' }).then(function (d) {
        cache.promesse = null;
        if (!d || d.refuse) throw new Error((d && (d.erreur || d.message)) || 'Accès refusé.');
        if (!d.ok) throw new Error((d && (d.erreur || d.message)) || 'Réponse inattendue du serveur');
        cache.copieLe = 0;
        cache.donnees = d; cache.le = Date.now();
        try { document.dispatchEvent(new CustomEvent('amx:neufs')); } catch (e) {}
        return d;
      }, function (e) { cache.promesse = null; throw e; });
      return cache.promesse;
    },
    enCache: function () { return cache.donnees; },
    portailEnCache: function () { return cachePortail.donnees; },
    // 16 oct. (Google lent) : la dernière réponse gardée dans le navigateur (gzip), pour s'afficher d'un coup pendant
    // que la vraie requête attend. Ne remplace jamais des données déjà reçues du serveur.
    copie: function () {
      if (cache.donnees) return Promise.resolve({ donnees: cache.donnees, quand: cache.copieLe || 0 });
      return AMX.cacheLocal.lireGz('neufs', 7 * 86400000).then(function (o) {
        if (!o || !o.donnees || !Array.isArray(o.donnees.vehicules) || cache.donnees) return cache.donnees ? { donnees: cache.donnees, quand: cache.copieLe || 0 } : null;
        cache.donnees = o.donnees; cache.le = 0; cache.copieLe = o.quand;   // le = 0 : la prochaine lecture redemande au serveur
        return { donnees: o.donnees, quand: o.quand };
      });
    },
    copieLe: function () { return cache.copieLe || 0; },
    copiePortail: function () {
      if (cachePortail.donnees) return Promise.resolve({ donnees: cachePortail.donnees, quand: cachePortail.copieLe || 0 });
      return AMX.cacheLocal.lireGz('constructeur', 7 * 86400000).then(function (o) {
        if (!o || !o.donnees || cachePortail.donnees) return cachePortail.donnees ? { donnees: cachePortail.donnees, quand: cachePortail.copieLe || 0 } : null;
        cachePortail.donnees = o.donnees; cachePortail.le = 0; cachePortail.copieLe = o.quand; indexerRdr(o.donnees);
        return { donnees: o.donnees, quand: o.quand };
      });
    },
    // RDR à compléter chez le constructeur (portail RDR BMW) pour les concessions visibles — tuile de l'accueil.
    aFaireConstructeur: function () { var p = cachePortail.donnees; if (!p || !p.tableaux) return null; var out = []; Object.keys(p.tableaux).forEach(function (c) { var t = p.tableaux[c]; (t.aFaire || []).forEach(function (l) { out.push({ compagnie: c, ligne: l }); }); }); return out; },
    vider: function () { cache.donnees = null; cache.le = 0; cache.copieLe = 0; cachePortail.donnees = null; cachePortail.copieLe = 0; AMX.cacheLocal.oublier('neufs'); AMX.cacheLocal.oublier('constructeur'); AMX.rabaisD2c.vider(); },
    // Portails des constructeurs (?constructeur=1) : ventes déclarées, commandes en attente, factures, état des lectures.
    chargerPortail: function (force) {
      if (!force && cachePortail.donnees && Date.now() - cachePortail.le < AMX.dureeCopie(DUREE_CACHE_MS)) return Promise.resolve(cachePortail.donnees);
      if (cachePortail.promesse) return cachePortail.promesse;
      cachePortail.promesse = AMX.get({ constructeur: 1 }, { gz: true, copie: 'constructeur' }).then(function (d) {
        cachePortail.promesse = null;
        if (!d || d.ok === false || d.refuse) throw new Error((d && (d.erreur || d.message)) || 'Réponse inattendue du serveur');
        cachePortail.copieLe = 0;
        cachePortail.donnees = d; cachePortail.le = Date.now();
        indexerRdr(d);
        return d;
      }, function (e) { cachePortail.promesse = null; throw e; });
      return cachePortail.promesse;
    },
    // Nombre de neufs en stock de la concession choisie (compteur de l'onglet).
    compteur: function () { var d = cache.donnees; if (!d) return ''; var c = AMX.compagnieChoisie('inventaire'); var def = AMX.neufs.originesDefaut(); return d.vehicules.filter(function (v) { return v.enStock && (!c || v.compagnie === c) && origineDe(v) === def[v.compagnie]; }).length; },
    // Origine par défaut de chaque concession : le DMS / fichier quand il y en a un, sinon le portail du constructeur.
    originesDefaut: function () { var d = cache.donnees, out = {}; if (!d) return out; d.vehicules.forEach(function (v) { if (!v.enStock) return; var o = origineDe(v); if (o === 'dms' || !out[v.compagnie]) out[v.compagnie] = o; }); return out; },
    monter: function (conteneur, ctx) { return new VueNeufs(conteneur, ctx); },
    // Exposés pour les tests et l'app : calculs purs.
    tranche: tranche, groupes: groupes, revue: revue,
    // Marquage interne (11 oct.) : calculs purs partagés (tests, accueil).
    disponible: estDisponible, raisonIndispo: raisonIndispo, MARQUES: MARQUES
  };
  // Section « Neufs » du menu (11 oct.) — à côté de « Occasion » ; la page a ses propres onglets, pas de sous-barre.
  // 11 oct. (Maxime : « un onglet Inventaire, puis Neufs et Occasion ») : plus de section à part — la vue est montée par
  // Inventaire › Neufs (assets/inventaire.js, VueInventaire). L'ancienne adresse #/neufs est redirigée (app.js).
  AMX.neufs.monter = function (conteneur, ctx) { return new VueNeufs(conteneur, ctx); };
  /* 21 oct. — Vente › Échanges de neufs : les demandes d'échange (GET ?echanges=1) en cache du module, pour le compteur de la
     sous-barre et de l'accueil sans monter la page. Compteur = demandes en attente dans la portée ('' tant que rien n'est lu). */
  AMX.neufs.chargerEchanges = function () {
    return AMX.get({ echanges: 1 }).then(function (d) {
      cacheEchanges = (d && d.ok && Array.isArray(d.echanges)) ? d : { echanges: [], peutDemander: false, textosActifs: false, indisponible: (d && (d.erreur || d.message)) || 'route absente' };
      try { document.dispatchEvent(new CustomEvent('amx:echanges')); } catch (e) {}
      return cacheEchanges;
    });
  };
  AMX.neufs.echangesEnCache = function () { return cacheEchanges; };
  AMX.neufs.compteurEchanges = function () {
    if (!cacheEchanges || !AMX.neufs.echangesOfferts()) return '';
    var c = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
    var n = (cacheEchanges.echanges || []).filter(function (o) { return o.statut === 'en_attente' && (!c || o.deCompagnie === c || o.aCompagnie === c); }).length;
    return n || '';
  };
  /* 4 nov. : la bulle « Échanges » de Neufs paraît quand la concession choisie est Ste-Marie ou Hawkesbury (ou tout le groupe, si
     la personne voit l'une des deux) et que son rôle a l'onglet (clé 'vente/echanges', inchangée : Admin et Onglets.gs). */
  AMX.neufs.echangesOfferts = function (c) {
    if (AMX.voitOnglet && !AMX.voitOnglet('vente', 'echanges')) return false;
    if (c === undefined) c = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
    if (c) return cieEchange(c);
    return (AMX.codesPour ? AMX.codesPour('inventaire') : Object.keys(AMX.COMPAGNIES || {})).some(cieEchange);
  };

  /** Groupes modèle › version : en stock, tranches, sorties 90 j, jours d'approvisionnement, âge moyen. */
  function groupes(vehicules, mouvements) {
    var depuis = isoJoursAvant(FENETRE_VENTES_J);
    var sorties = (mouvements || []).filter(function (m) { return m.type === 'sortie' && String(m.date) >= depuis; });
    var par = {};
    var creer = function (cle, modele, version) { return par[cle] || (par[cle] = { cle: cle, modele: modele, version: version, enStock: 0, tranches: {}, sorties: 0, ages: [], agesSortie: [], anneeModeles: {} }); };
    vehicules.forEach(function (v) {
      if (!v.enStock) return;
      var g = creer(cleGroupe(v), v.modele || '—', v.version || '—');
      g.enStock++;
      var t = tranche(v.jours); if (t) g.tranches[t.id] = (g.tranches[t.id] || 0) + 1;
      if (v.jours !== null && v.jours !== undefined) g.ages.push(v.jours);
      if (v.annee) g.anneeModeles[v.annee] = (g.anneeModeles[v.annee] || 0) + 1;
    });
    sorties.forEach(function (m) {
      var g = creer((m.modele || '—') + '\u0001' + (m.version || '—'), m.modele || '—', m.version || '—');
      g.sorties++;
      if (m.jours !== null && m.jours !== undefined && !isNaN(m.jours)) g.agesSortie.push(Number(m.jours));
    });
    var liste = Object.keys(par).map(function (k) { return par[k]; });
    liste.forEach(function (g) {
      g.parJour = g.sorties / FENETRE_VENTES_J;
      g.appro = g.enStock && g.parJour > 0 ? Math.round(g.enStock / g.parJour) : null;    // null = pas de sortie en 90 j
      g.ageMoyen = moyenne(g.ages);
      g.ageSortieMoyen = moyenne(g.agesSortie);
    });
    // Par modèle (somme des versions)
    var parModele = {};
    liste.forEach(function (g) {
      var m = parModele[g.modele] || (parModele[g.modele] = { modele: g.modele, enStock: 0, sorties: 0, tranches: {}, ages: [], versions: [] });
      m.enStock += g.enStock; m.sorties += g.sorties; m.versions.push(g);
      Object.keys(g.tranches).forEach(function (t) { m.tranches[t] = (m.tranches[t] || 0) + g.tranches[t]; });
      m.ages = m.ages.concat(g.ages);
    });
    var modeles = Object.keys(parModele).map(function (k) { return parModele[k]; });
    modeles.forEach(function (m) {
      m.parJour = m.sorties / FENETRE_VENTES_J;
      m.appro = m.enStock && m.parJour > 0 ? Math.round(m.enStock / m.parJour) : null;
      m.ageMoyen = moyenne(m.ages);
      m.versions.sort(function (a, b) { return b.enStock - a.enStock || a.version.localeCompare(b.version); });
    });
    modeles.sort(function (a, b) { return b.enStock - a.enStock || a.modele.localeCompare(b.modele); });
    var total = { enStock: 0, sorties: 0 };
    modeles.forEach(function (m) { total.enStock += m.enStock; total.sorties += m.sorties; });
    total.parJour = total.sorties / FENETRE_VENTES_J;
    total.appro = total.enStock && total.parJour > 0 ? Math.round(total.enStock / total.parJour) : null;
    return { modeles: modeles, total: total, fenetre: FENETRE_VENTES_J };
  }

  /** Revue de la semaine : arrivées, sorties, franchissements 60/90/180 j, démos, fantômes. */
  function revue(vehicules, mouvements) {
    var semaine = isoJoursAvant(7);
    var enStock = vehicules.filter(function (v) { return v.enStock; });
    var out = {
      arrivees: (mouvements || []).filter(function (m) { return m.type === 'arrivee' && String(m.date) >= semaine; }),
      sorties: (mouvements || []).filter(function (m) { return m.type === 'sortie' && String(m.date) >= semaine; }),
      franchissements: {},
      demos: enStock.filter(function (v) { return estDemo(v) && ((v.km || 0) >= DEMO_KM || (v.jours || 0) >= 180); }),
      fantomes: enStock.filter(function (v) { return (v.jours || 0) >= FANTOME_J; }),
      echanges: enStock.filter(estEchange)
    };
    SEUILS.forEach(function (s) { out.franchissements[s] = enStock.filter(function (v) { return v.jours !== null && v.jours >= s && v.jours < s + 7 && !estEchange(v); }); });
    return out;
  }

  /* ------------------------------ La vue ------------------------------- */
  function VueNeufs(conteneur, ctx) {
    injecterCss();
    var self = this;
    this.conteneur = conteneur; this.generation = 0; this.detruit = false;
    this.donnees = null; this.erreur = '';
    this.compagnie = AMX.compagnieChoisie('inventaire');
    this.filtres = { recherche: '', tranche: '', modele: '', version: '', statut: '', annee: '', emplacement: '', sortis: false, ncp: '', dispo: '', moteur: '', etiquette: '' };   /* dispo : '' | dispo | indispo | punch | vendu | echange | demo | livre | exportable */
    this.marque = AMX.memo.lire('neufs_marque', '');   /* filtre de marque (Chevrolet, GMC, Buick, Cadillac…), '' = toutes */
    this.flotte = AMX.memo.lire('neufs_flotte', 'detail'); if (['detail', 'flotte', 'tout'].indexOf(this.flotte) < 0) this.flotte = 'detail';   /* détail par défaut : la flotte fausse les jours d'appro et l'âge */
    this.origine = AMX.memo.lire('neufs_origine', ''); if (['dms', 'constructeur'].indexOf(this.origine) < 0) this.origine = '';   /* '' = l'origine par défaut (DMS s'il y en a un) */
    this.tri = AMX.memo.lire('neufs_tri', { cle: 'jours', desc: true });
    this.vue = AMX.memo.lire('neufs_vue', 'table'); if (VUES_LISTE.indexOf(this.vue) < 0) this.vue = 'table';   /* 21 oct. : table · commandes · ventes déclarées (pastilles de la liste) */
    this.construire();
    if (ctx && ctx.params && ctx.params.vin) { this.filtres.recherche = String(ctx.params.vin).toUpperCase(); this.elRecherche.value = this.filtres.recherche; this.vinDemande = true; }
    var od = ctx && ctx.params ? ongletDemande(ctx.params.onglet || (ctx.params.seul === 'echanges' ? 'echanges' : '')) : null;   /* #/inventaire/neufs?onglet=ventes (tuile de l'accueil) ; ?onglet=echanges (bulle) */
    if (od) { this.onglet = od.onglet; if (od.vue) this.vue = od.vue; }
    this.charger();
    this.surProfil = function () {
      if (self.detruit) return;
      var c = AMX.compagnieChoisie('inventaire');
      if (c !== self.compagnie) { ['modele', 'version', 'statut', 'emplacement', 'ncp'].forEach(function (k) { if (k !== 'statut' || self.filtres.statut !== EN_ROUTE) self.filtres[k] = ''; }); self.typeParVin = null; }   /* 25 déc. : un modèle ou un emplacement de l'ancienne concession laissait la nouvelle à 0 */
      self.compagnie = c; self.rendre();
    };
    document.addEventListener('amx:profil', this.surProfil);
    this.surCie = function () { self.surProfil(); if (!self.detruit && AMX.gesteMenuRecent()) self.charger(); };   /* 3 nov. : relit si la copie a plus de 15 s */
    document.addEventListener('amx:compagnie', this.surCie);
    /* 21 oct. : les ventes déclarées (Vente › Ventes) — puce « Vente V-101 · client » sur la ligne, bouton « Vente » sinon.
       Chargées une fois en arrière-plan (toutes concessions, période courante) ; la table se redessine quand elles arrivent. */
    this.surVentes = function () { if (!self.detruit && self.donnees) self.rendreTable(); };
    document.addEventListener('amx:ventes', this.surVentes);
    /* 21 oct. : une relecture des neufs faite ailleurs (vente déclarée → marquage « Vendu ») redessine la page. */
    this.surNeufs = function () { var d = AMX.neufs.enCache(); if (!self.detruit && d && self.donnees && d !== self.donnees) { self.donnees = d; self.copieLe = 0; self.rendre(); } };
    document.addEventListener('amx:neufs', this.surNeufs);
    /* 6 nov. : rabais du site (D2C) sous le PDSF — lus une fois, la liste se redessine à leur arrivée. */
    this.surRabais = function () { if (!self.detruit && self.donnees) self.rendre(); };
    document.addEventListener('amx:rabaisD2c', this.surRabais);
    AMX.rabaisD2c.charger().catch(function () {});
    if (AMX.ventes && AMX.ventes.charger && !AMX.ventes.enCache()) setTimeout(function () { if (!self.detruit) AMX.ventes.charger('', '').catch(function () {}); }, 400);
  }
  VueNeufs.prototype.demonter = function () { this.detruit = true; this.generation++; document.removeEventListener('amx:profil', this.surProfil); document.removeEventListener('amx:compagnie', this.surCie); document.removeEventListener('amx:ventes', this.surVentes); document.removeEventListener('amx:neufs', this.surNeufs); document.removeEventListener('amx:rabaisD2c', this.surRabais); };
  // Même section, nouvelle adresse (ex. recherche globale avec un NIV).
  VueNeufs.prototype.naviguer = function (ctx) {
    if (ctx.params && ctx.params.vin) { this.filtres.recherche = String(ctx.params.vin).toUpperCase(); this.elRecherche.value = this.filtres.recherche; this.vinDemande = true; this.rendre(); }
    var od = ctx.params ? ongletDemande(ctx.params.onglet) : null;
    if (od) { if (od.vue) this.choisirVue(od.vue, true); if (this.donnees) this.montrer(od.onglet, { defiler: true }); else this.onglet = od.onglet; }
  };

  VueNeufs.prototype.construire = function () {
    var self = this;
    this.elEtat = h('p', { text: 'Chargement des neufs…' });
    this.btnRafraichir = h('button.btn', { type: 'button', html: I.rafraichir + '<span>Rafraîchir</span>', onclick: function () { self.charger(true); } });
    this.btnExport = h('button.btn', { type: 'button', html: I.telecharger + '<span>Exporter Excel</span>', onclick: function () { self.exporter(); } });
    this.btnPortail = h('button.btn', { type: 'button', html: I.externe + '<span>Portail du constructeur</span>', title: 'Lire l\'inventaire, les commandes et les ventes déclarées depuis le portail du constructeur (favori à cliquer sur le portail, connecté)', onclick: function () { self.ouvrirSignet(self.ciePortail()); } });   /* 27 oct. : un compte d'une seule concession (John, BMW) n'a pas de concession « choisie » : on prenait Hyundai par défaut */
    this.elOrigine = h('div.segment.neufs-origine', { role: 'group', 'aria-label': 'Origine de l\'inventaire', title: 'Deux inventaires distincts, jamais mélangés : l\'export du DMS (fichier ou feuille Google) et le portail du manufacturier (favori) — les onglets Absents les comparent' });
    this.elFlotte = h('div.segment.neufs-flotte', { role: 'group', 'aria-label': 'Détail ou flotte', title: 'GM : les unités commandées en FNR / FCN sont de la flotte (parcs) ; TRE / SRE, le détail' });
    // 21 oct. (Maxime : « dans Inventaire, commencer par le choix de la concession, après DMS ou manufacturier, après détail ou
    // flotte, après les menus ») : concession → origine → type → barre (Liste · Absents) → menus → liste. Analyse = bouton.
    this.btnAnalyse = h('button.btn#neufs-analyse', { type: 'button', html: I.resultat + '<span>Analyse</span>', title: 'Vieillissement, jours d\'approvisionnement, revue des modèles', onclick: function () { self.montrer(self.onglet === 'analyse' ? 'liste' : 'analyse'); } });
    var actionsEntete = [this.btnAnalyse, this.btnPortail, this.btnRafraichir, this.btnExport];
    if (AMX.ui2 && AMX.ui2()) {
      /* v134 (nouvelle interface) : Rafraîchir et Exporter descendent dans « … ». */
      actionsEntete = [AMX.menuActions([
        { texte: 'Rafraîchir', icone: I.rafraichir, action: function () { self.charger(true); } },
        { texte: 'Exporter Excel', icone: I.telecharger, action: function () { self.exporter(); } },
        { bouton: this.btnAnalyse }, { bouton: this.btnPortail }
      ])];
    }
    /* 4 nov. : bulle « Échanges » à côté du titre (Ste-Marie et Hawkesbury) — un clic montre les demandes, un 2e clic la liste. */
    this.elBulle = h('button.neufs-bulle-ech.cache', { type: 'button', 'aria-pressed': 'false', onclick: function () { if (self.onglet === 'echanges') { self.montrer('liste'); return; } self.montrer('echanges'); self.chargerEchanges(); } });   /* ouvrir = relire les demandes (la roue Automax tourne) */
    var entete = h('div.entete-page', [h('div', { style: { minWidth: 0 } }, [h('div.neufs-titre', [h('h1', 'Neufs'), this.elBulle]), this.elEtat]), h('div.actions', actionsEntete)]);
    this.elChoix = h('div.barre-cies.neufs-concessions');   /* 16 oct. : même rangée de concessions que partout (AMX.barreConcessions) */
    this.elEtapeOrigine = h('div.neufs-palier', [h('span.etiquette', { text: 'Inventaire' }), this.elOrigine]);
    this.elEtapeFlotte = h('div.neufs-palier.cache', [h('span.etiquette', { text: 'Type' }), this.elFlotte]);
    this.elEtapes = h('div.neufs-etapes2', [this.elEtapeOrigine, this.elEtapeFlotte]);
    this.elMarques = h('div.neufs-marques');
    this.elPipeline = h('div.carte.neufs-pipeline');
    this.elCartes = h('div.neufs-cartes');
    this.elOnglets = h('div.neufs-onglets', { role: 'tablist' });
    // Deuxième barre : Liste · Absents du DMS · Absents du manufacturier — un seul panneau affiché à la fois.
    this.onglet = AMX.memo.lire('neufs_onglet', 'liste'); if (ONGLETS_NEUFS.indexOf(this.onglet) < 0) this.onglet = (ANCIENS_ONGLETS[this.onglet] || {}).onglet || 'liste';
    if (this.onglet === 'analyse' || this.onglet === 'echanges') this.onglet = 'liste';   /* l'analyse et les échanges ne se mémorisent pas : on rouvre toujours sur la liste */
    this.elVieillissement = h('div.carte');
    this.elRevue = h('div.carte');
    this.elGroupes = h('div.carte');
    this.elCommandes = h('div.neufs-panneau');
    this.elVentes = h('div.neufs-panneau');
    this.elEcarts = h('div.neufs-panneau');   /* DMS vs constructeur (11 oct.) — rendu au bas d'« Absents du DMS » (21 oct.) */
    this.elAbsentsDms = h('div.neufs-panneau');   /* 21 oct. : en stock au portail du manufacturier, absents du DMS */
    this.elAbsents = h('div.neufs-panneau');   /* 12 oct. (Maxime : « absent de Global mais dans le DMS, comme onglet ») */
    this.elEchanges = h('div.neufs-panneau.cache');   /* 12 oct. : demandes d'échange entre concessions, par texto — 4 nov. : par la bulle « Échanges » */
    this.elRecherche = h('input.saisie', { type: 'search', placeholder: 'NIV, # stock, modèle, version, couleur…', autocomplete: 'off', oninput: AMX.debounce(function (e) { self.filtres.recherche = e.target.value; if (AMX.ui2 && AMX.ui2()) self.rendreSelects(); self.rendreTable(); }, 120) });
    this.selModele = h('select.saisie', { 'aria-label': 'Modèle', onchange: function (e) { self.filtres.modele = e.target.value; self.filtres.version = ''; self.rendreTable(); self.rendreSelects(); } });
    this.selVersion = h('select.saisie', { 'aria-label': 'Version', onchange: function (e) { self.filtres.version = e.target.value; self.rendreTable(); } });
    this.elStatuts = h('div.neufs-statuts', { role: 'group', 'aria-label': 'Statut' });   /* pastilles cliquables avec le compte par statut */
    this.selAnnee = h('select.saisie', { 'aria-label': 'Année-modèle', onchange: function (e) { self.filtres.annee = e.target.value; self.rendreTable(); } });
    this.selEmplacement = h('select.saisie', { 'aria-label': 'Emplacement', onchange: function (e) { self.filtres.emplacement = e.target.value; self.rendreTable(); } });
    this.selMoteur = h('select.saisie', { 'aria-label': 'Moteur', onchange: function (e) { self.filtres.moteur = e.target.value; self.rendreTable(); } });
    this.selEtiquette = h('select.saisie', { 'aria-label': 'Étiquette', title: 'Menu de notes : tires hiver, vitres teintées, Tag / Domino, body shop, recall', onchange: function (e) { self.filtres.etiquette = e.target.value; self.rendreTable(); } });
    this.selNcp = h('select.saisie.cache', { 'aria-label': 'FAN', title: 'FAN (numéro de compte parc, NCP) du client de flotte — compte principal ou utilisateur final', onchange: function (e) { self.filtres.ncp = e.target.value; self.rendreTable(); } });   /* flotte GM : visible dès qu'un NCP est connu */
    var caseSortis = this.caseSortis = h('input', { type: 'checkbox' });
    caseSortis.addEventListener('change', function () { self.filtres.sortis = caseSortis.checked; self.rendreSelects(); self.rendreTable(); });
    this.elCompte = h('span.compte.doux');
    var etiquetteSortis = h('label.case', { title: 'Les véhicules disparus du feed (vendus, livrés, transférés) sont gardés avec leur date de sortie' }, [caseSortis, h('span', 'Inclure les sortis')]);
    var barre;
    if (AMX.ui2 && AMX.ui2()) {
      /* v134 : recherche, modèle et version restent visibles ; les autres menus (moteur, année, emplacement, étiquette, FAN, sortis)
         passent dans un bouton « Filtres », comme sur Occasion. */
      var champ = function (libelle, el) { return h('div.champ', [h('label', { text: libelle }), el]); };
      /* v682 (20 déc.) : même disposition qu'Occasion — quatre grosses tuiles, « À régler », une rangée, le reste dans « Filtres ». */
      this.elFiltres2 = h('div.nf2-filtres', { hidden: !AMX.memo.lire('neufs_filtres2', false) }, [h('div.nf2-slot'), this.elStatuts, h('div.nf2-champs', [champ('Version', this.selVersion), champ('Moteur', this.selMoteur), champ('Année-modèle', this.selAnnee), champ('Emplacement', this.selEmplacement), champ('Étiquette', this.selEtiquette), champ('FAN', this.selNcp), etiquetteSortis])]);
      this.btnFiltres2 = h('button.btn', { type: 'button', 'aria-expanded': this.elFiltres2.hidden ? 'false' : 'true', html: I.filtre + '<span>Filtres</span>', onclick: function () { var x = self.elFiltres2; x.hidden = !x.hidden; self.btnFiltres2.setAttribute('aria-expanded', x.hidden ? 'false' : 'true'); AMX.memo.ecrire('neufs_filtres2', !x.hidden); } });
      this.selTri2 = h('select.saisie', { 'aria-label': 'Trier par', onchange: function (e) { var x = e.target.value.split('|'); self.tri = { cle: x[0], desc: x[1] === '1' }; AMX.memo.ecrire('neufs_tri', self.tri); self.rendreTable(); } }, TRIS2.map(function (x) { return h('option', { value: x[0], text: x[1] }); }));
      barre = h('div', [h('div.nf2-rangee', [h('div.recherche', [h('span', { html: I.recherche }), this.elRecherche]), this.selModele, this.selTri2, this.btnFiltres2]), this.elFiltres2]);
    } else {
      barre = h('div.carte', [h('div.carte-corps', [this.elStatuts, h('div.neufs-outils', [
        h('div.recherche', [h('span', { html: I.recherche }), this.elRecherche]), this.selModele, this.selVersion, this.selMoteur, this.selAnnee, this.selEmplacement, this.selEtiquette, this.selNcp,
        etiquetteSortis, this.elCompte
      ])])]);
    }
    this.elBarre = barre;
    this.elTable = h('div.neufs-table');
    this.elExclus = h('div.neufs-exclus');
    this.elCarteTable = h('div.carte', [h('div.carte-corps', [this.elTable, this.elExclus])]);
    // La liste (21 oct.) : marques, pipeline, cartes et menus (elTete, visibles pour Liste seulement), puis la table — ou, par les
    // pastilles « Portail », les commandes chez le manufacturier ou les ventes déclarées à la place de la table (panneaux frères).
    this.elPortee = h('div.portee-chiffres');
    if (AMX.ui2 && AMX.ui2()) {
      /* v138 (Maxime, 23 oct. : « les feuilles d'inventaire, c'est pas encore super, trop mélangeant » ; « la recherche et les
         onglets avant les carrés, et les chiffres doivent représenter ce qu'on a choisi ») : Inventaire · Type · Marque sur UNE
         ligne ; puis le pipeline (où sont les unités) ; puis la barre de filtres ; puis la ligne « Chiffres et liste » ; puis les
         tuiles, calculées sur les véhicules que les filtres gardent ; puis la table. */
      this.elEtapes.appendChild(this.elMarques);
      this.elTuiles2 = h('div.nf2-tuiles'); this.elRegler2 = h('div.nf2-afaire');
      this.elTete = h('div.neufs-tete', [this.elTuiles2, this.elRegler2, barre, this.elPortee]);
    } else this.elTete = h('div.neufs-tete', [this.elMarques, this.elPipeline, this.elCartes, barre]);
    this.elListe = h('div.neufs-panneau', [this.elCarteTable]);
    this.elAnalyse = h('div.neufs-panneau', [this.elVieillissement, this.elGroupes, this.elRevue]);
    this.el = h('div.page.neufs-page', [entete, this.elChoix, this.elEtapes, this.elOnglets, this.elTete, this.elListe, this.elCommandes, this.elVentes, this.elAbsentsDms, this.elAbsents, this.elAnalyse, this.elEchanges]);
    if (this.elTuiles2) {
      cssNf2();
      this.el.classList.add('nf2');
      this.elRetour2 = h('button.nf2-retour', { type: 'button', text: '‹ Retour à la liste', onclick: function () { self.choisirVue('table', true); self.montrer('liste'); } });
      this.el.insertBefore(this.elRetour2, this.elOnglets);
      if (AMX.photosD2c) AMX.photosD2c.charger().then(function () { if (self.donnees && self.el.isConnected) self.rendreTable(); }, function () {});
    }
    this.conteneur.appendChild(this.el);
  };
  /* 25 déc. : le nombre d'un choix = ce que la liste montrera si on le clique, tous les autres choix gardés. `chg` = propriétés de la
     vue à changer (origine, flotte, marque), `sauf` = filtres que ce choix efface. */
  VueNeufs.prototype.compterAvec = function (chg, sauf) {
    var self = this, avant = {}, n;
    Object.keys(chg).forEach(function (k) { avant[k] = self[k]; self[k] = chg[k]; });
    try { n = this.filtrees(null, sauf).length; } finally { Object.keys(avant).forEach(function (k) { self[k] = avant[k]; }); }
    return n;
  };
  /* Sélecteur Détail · Flotte · Tout (GM seulement : les unités FNR / FCN du portail sont de la flotte) — rangée « Type », sous
     l'origine (21 oct.) ; caché quand la portée n'a pas de flotte. */
  VueNeufs.prototype.rendreFlotte = function () {
    var self = this;
    AMX.vider(this.elFlotte);
    var aFlotte = this.aFlotte();
    this.elEtapeFlotte.classList.toggle('cache', !aFlotte);
    if (!aFlotte) return;
    var tous = this.visiblesTous().filter(function (v) { return v.enStock; }), nF = tous.filter(estFlotte).length, nD = tous.length - nF, nT = tous.length;
    if (AMX.ui2 && AMX.ui2()) { nD = this.compterAvec({ flotte: 'detail' }); nF = this.compterAvec({ flotte: 'flotte' }); nT = this.compterAvec({ flotte: 'tout' }); }
    [['detail', 'Détail', nD], ['flotte', 'Flotte', nF], ['tout', 'Tout', nT]].forEach(function (o) {
      self.elFlotte.appendChild(h('button' + (self.flotte === o[0] ? '.actif' : ''), { type: 'button', 'data-flotte': o[0], onclick: function () { if (self.flotte === o[0]) return; self.flotte = o[0]; AMX.memo.ecrire('neufs_flotte', o[0]); if (!(AMX.ui2 && AMX.ui2())) { self.filtres.modele = ''; self.filtres.version = ''; self.filtres.statut = ''; } self.rendre(); } }, [h('span', { text: o[1] }), h('b', { text: AMX.fmtNombre(o[2]) })]));
    });
  };
  /* Vue de la liste (21 oct.) : la table des véhicules, les commandes chez le manufacturier ou les ventes déclarées (RDR). */
  VueNeufs.prototype.choisirVue = function (vue, silencieux) {
    if (VUES_LISTE.indexOf(vue) < 0) vue = 'table';
    this.vue = vue; AMX.memo.ecrire('neufs_vue', vue);
    if (!silencieux) { this.rendreSelects(); this.montrerVue(); }
  };
  VueNeufs.prototype.montrerVue = function () {
    var vue = this.onglet === 'liste' ? this.vue : '';
    this.elListe.classList.toggle('cache', vue !== 'table');
    this.elCommandes.classList.toggle('cache', vue !== 'commandes');
    this.elVentes.classList.toggle('cache', vue !== 'ventes');
    if (this.elTuiles2) {   /* v682 : la liste seule, ou une autre page avec « Retour à la liste » */
      var principal = vue === 'table';
      this.el.classList.toggle('nf2-principal', principal);
      if (principal) this.elFiltres2.querySelector('.nf2-slot').appendChild(this.elEtapes); else this.el.insertBefore(this.elEtapes, this.elOnglets);
    }
  };
  /* Filtre de marque (Maxime, 11 oct.) : pastilles sous les concessions quand la concession vend plusieurs marques (GM). */
  VueNeufs.prototype.rendreMarques = function () {
    var self = this;
    AMX.vider(this.elMarques);
    var marques = this.marques();
    if (this.marque && !marques.some(function (m) { return m[0] === self.marque; })) marques.push([this.marque, 0]);
    if (marques.length < 2 && !this.marque) return;
    var ui2 = AMX.ui2 && AMX.ui2(), sauf = ['modele', 'version'];
    if (ui2) marques = marques.map(function (m) { return [m[0], self.compterAvec({ marque: m[0] }, sauf)]; });
    var total = marques.reduce(function (s, m) { return s + m[1]; }, 0);
    var pastille = function (cle, libelle, n) {
      return h('button.neufs-marque' + (self.marque === cle ? '.actif' : ''), { type: 'button', title: cle ? 'Ne montrer que ' + libelle : 'Toutes les marques', onclick: function () { self.marque = self.marque === cle ? '' : cle; AMX.memo.ecrire('neufs_marque', self.marque); self.filtres.modele = ''; self.filtres.version = ''; self.rendre(); } }, [h('span', { text: libelle }), h('b', { text: AMX.fmtNombre(n) })]);
    };
    this.elMarques.appendChild(h('span.etiquette', { text: 'Marque' }));
    this.elMarques.appendChild(pastille('', 'Toutes', ui2 ? this.compterAvec({ marque: '' }, sauf) : total));
    marques.forEach(function (m) { self.elMarques.appendChild(pastille(m[0], m[0], m[1])); });
  };
  /* Onglet actif : un seul panneau visible ; mémorisé pour la prochaine visite. */
  VueNeufs.prototype.montrer = function (onglet, options) {
    var ancien = ANCIENS_ONGLETS[onglet];   /* commandes / ventes → la liste, dans cette vue ; ecarts → Absents du DMS ; echanges / equite → la liste */
    if (ancien) { if (ancien.vue) { this.choisirVue(ancien.vue, true); if (this.donnees) this.rendreSelects(); } onglet = ancien.onglet; }
    if (ONGLETS_NEUFS.indexOf(onglet) < 0) onglet = 'liste';
    if (onglet === 'echanges' && !AMX.neufs.echangesOfferts(this.compagnie)) onglet = 'liste';   /* BMW, VW, Hyundai : pas d'échanges */
    this.onglet = onglet; if (onglet !== 'analyse' && onglet !== 'echanges') AMX.memo.ecrire('neufs_onglet', onglet);
    [['absentsDms', this.elAbsentsDms], ['absents', this.elAbsents], ['analyse', this.elAnalyse], ['echanges', this.elEchanges]].forEach(function (p) { p[1].classList.toggle('cache', p[0] !== onglet); });
    this.elTete.classList.toggle('cache', onglet !== 'liste');
    this.elEtapes.classList.toggle('cache', onglet === 'echanges');   /* DMS / manufacturier, type, marque : rien à voir avec les échanges */
    this.rendreBulle();
    this.btnAnalyse.classList.toggle('actif', onglet === 'analyse');
    this.btnAnalyse.querySelector('span').textContent = onglet === 'analyse' ? 'Retour à la liste' : 'Analyse';
    this.montrerVue();
    this.rendreOnglets();
    if (options && options.defiler) { var cible = { liste: this.vue === 'table' ? this.elBarre : (this.vue === 'commandes' ? this.elCommandes : this.elVentes), absentsDms: this.elAbsentsDms, absents: this.elAbsents, analyse: this.elAnalyse, echanges: this.elEchanges }[onglet]; if (cible) cible.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  };
  /* Nombre d'unités en stock au portail du manufacturier mais absentes du DMS (ou de la feuille de référence), dans la portée. */
  VueNeufs.prototype.nAbsentsDms = function () {
    var self = this, c = this.compagnie;
    if (!this.donnees) return 0;
    if (!this.absents) this.absents = this.calculerAbsentsDms();
    return this.donnees.vehicules.filter(function (v) { return v.enStock && (!c || v.compagnie === c) && origineDe(v) === 'constructeur' && self.absentDms(v); }).length;
  };
  VueNeufs.prototype.rendreOnglets = function () {
    var self = this, d = this.donnees;
    AMX.vider(this.elOnglets);
    if (!d) return;
    var enStock = this.visibles().filter(function (v) { return v.enStock; }).length;
    var ab = this.absentsConstructeur();
    var o = this.originesDispo(), nAbs = o.constructeur ? this.nAbsentsDms() : null;   /* sans inventaire du manufacturier : rien à comparer */
    var onglets = [['liste', 'Liste', enStock], ['absentsDms', 'Absents du DMS', nAbs], ['absents', 'Absents du manufacturier', ab ? ab.lignes.length : null]];
    onglets.forEach(function (x) {
      if (x[2] === null && x[0] !== 'liste') return;   /* concession sans portail (ou sans rien à comparer) : pas d'onglets vides */
      self.elOnglets.appendChild(h('button' + (self.onglet === x[0] ? '.actif' : ''), { type: 'button', role: 'tab', 'aria-selected': self.onglet === x[0] ? 'true' : 'false', 'data-onglet': x[0], onclick: function () { self.montrer(x[0]); } }, [h('span', { text: x[1] }), x[2] !== null ? h('b' + (x[0] !== 'liste' && x[2] ? '.rouge' : ''), { text: AMX.fmtNombre(x[2]) }) : null]));
    });
    if (this.onglet !== 'analyse' && this.onglet !== 'echanges' && !this.elOnglets.querySelector('button.actif')) { this.onglet = 'liste'; this.montrer('liste'); }
  };
  /* La bulle « Échanges » (4 nov.) : cachée hors de Ste-Marie et Hawkesbury ; le nombre = demandes en attente (rouge s'il y en
     a à répondre pour moi). Ouverte, elle est verte et ramène à la liste au clic. */
  VueNeufs.prototype.rendreBulle = function () {
    var b = this.elBulle; if (!b) return;
    var offert = AMX.neufs.echangesOfferts(this.compagnie);
    b.classList.toggle('cache', !offert);
    if (!offert) { if (this.onglet === 'echanges') this.montrer('liste'); return; }
    var ouvert = this.onglet === 'echanges', att = this.echangesEnAttente(), aMoi = att.filter(function (o) { return o.peutRepondre; }).length;
    AMX.vider(b);
    b.classList.toggle('actif', ouvert);
    b.setAttribute('aria-pressed', ouvert ? 'true' : 'false');
    b.title = ouvert ? 'Retour à la liste des neufs' : 'Demandes d\'échange de neufs par texto entre Ste-Marie et Hawkesbury';
    b.appendChild(h('span.ico', { html: I.texto }));
    b.appendChild(h('span', { text: 'Échanges' }));
    if (this.echanges && att.length) b.appendChild(h('b' + (aMoi ? '.rouge' : ''), { text: AMX.fmtNombre(att.length), title: att.length + ' en attente' + (aMoi ? ' · ' + aMoi + ' à répondre' : '') }));
    if (ouvert) b.appendChild(h('span.bulle-x', { text: '×', 'aria-hidden': 'true' }));
  };

  VueNeufs.prototype.charger = function (force) {
    var self = this, gen = ++this.generation;
    if (force) this.btnRafraichir.classList.add('occupe');
    if (!AMX.neufs.enCache()) this.elTable.appendChild(AMX.chargeur('Véhicules neufs'));
    this.portail = this.portail || null;
    if (!this.donnees) {   /* 16 oct. : la dernière copie s'affiche tout de suite, le serveur corrige ensuite */
      AMX.neufs.copie().then(function (c) { if (gen !== self.generation || self.donnees || !c || !c.donnees) return; self.donnees = c.donnees; self.copieLe = c.quand;   /* 15 déc. (vitesse) : aussi les données déjà en mémoire (quand = 0), qui attendaient le serveur pour rien */ self.erreur = ''; self.rendre(); }).catch(function () {});
      AMX.neufs.copiePortail().then(function (c) { if (gen !== self.generation || self.portail || !c || !c.donnees) return; self.portail = c.donnees; self.rendrePortailOnglets(); if (self.donnees) self.rendre(); }).catch(function () {});
    }
    AMX.neufs.chargerPortail(force).then(function (p) { if (gen !== self.generation) return; self.portail = p; indexerRdr(p); self.rendrePortailOnglets(); if (self.donnees) self.rendre(); }, function () { if (gen !== self.generation) return; self.portail = null; self.rendrePortailOnglets(); });
    this.chargerEchanges(gen);
    return AMX.neufs.charger(force).then(function (d) {
      if (gen !== self.generation) return;
      self.donnees = d; self.erreur = ''; self.typeParVin = null; self.copieLe = 0;
      self.btnRafraichir.classList.remove('occupe');
      self.rendre();
      if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre();   /* compteur « Neufs » de la sous-barre (11 oct.) */
      if (force) AMX.toast('Neufs mis à jour — ' + self.visibles().filter(function (v) { return v.enStock; }).length + ' en stock', 'ok');
    }).catch(function (e) {
      if (gen !== self.generation) return;
      self.btnRafraichir.classList.remove('occupe');
      self.erreur = AMX.erreurTexte(e); self.rendre();
      AMX.toast((self.donnees ? 'Neufs : mise à jour impossible (copie du navigateur affichée) — ' : 'Impossible de charger les neufs — ') + self.erreur, 'erreur');
    });
  };

  /* 23 nov. (vitesse) : les balayages de la liste (visiblesTous, originesDispo, aFlotte, visibles, mouvements, calculerAbsentsDms)
     étaient refaits à chaque appel — et garde() en faisait un par véhicule (modeFlotte → aFlotte → visiblesTous) : un rendu
     repassait des millions de fois sur ~3 000 unités (0,6 s dans rendreSelects seul). Chaque résultat est gardé tant que les
     données, le portail, la concession, l'origine, le mode et la marque ne changent pas ; rendre() repart à neuf. Les tableaux
     rendus sont partagés : on les filtre, on ne les trie pas sur place. */
  VueNeufs.prototype.memo = function (nom, cle, calc) {
    var m = this.memos || (this.memos = {}), e = m[nom];
    if (e && e.cle === cle && e.donnees === this.donnees && e.portail === this.portail) return e.val;
    var val = calc();
    m[nom] = { cle: cle, donnees: this.donnees, portail: this.portail, val: val };
    return val;
  };
  /** Véhicules de la concession choisie (toutes si « Toutes »). */
  /** Véhicules de la concession choisie, tous types (détail et flotte). */
  VueNeufs.prototype.visiblesTous = function () {
    var self = this;
    return this.memo('visiblesTous', this.compagnie + '|' + this.origineCourante(), function () {
      var d = self.donnees, c = self.compagnie, o = self.origineCourante();
      if (!d) return [];
      return d.vehicules.filter(function (v) { return (!c || v.compagnie === c) && origineDe(v) === o; });
    });
  };
  /* Origines présentes dans la portée (véhicules en stock de la concession choisie) : { dms: n, constructeur: n }. */
  VueNeufs.prototype.originesDispo = function () {
    var self = this;
    return this.memo('originesDispo', this.compagnie, function () {
      var d = self.donnees, c = self.compagnie, out = {};
      if (!d) return out;
      d.vehicules.forEach(function (v) { if (!v.enStock || (c && v.compagnie !== c)) return; var o = origineDe(v); out[o] = (out[o] || 0) + 1; });
      return out;
    });
  };
  VueNeufs.prototype.deuxOrigines = function () { var o = this.originesDispo(); return !!(o.dms && o.constructeur); };
  /* Origine affichée : celle choisie si elle existe dans la portée, sinon le DMS / fichier s'il y en a un, sinon le constructeur. */
  VueNeufs.prototype.origineCourante = function () {
    var o = this.originesDispo();
    if (this.origine) return this.origine;   /* choix explicite (mémorisé) : respecté même si cette origine est vide pour la concession */
    return o.dms || !o.constructeur ? 'dms' : 'constructeur';
  };
  /* 22 nov. 2026 — suggestions SDE5C9BDFD4 et SC2199154C8 (Louis Prassinos, Hyundai Longueuil) : à l'audit d'inventaire, ne pas
     comparer seulement le nombre d'unités entre le manufacturier et le DMS (Merlin), mais aussi, pour le même NIV, le CODE MODÈLE
     et la COULEUR extérieure — un véhicule mal stocké au DMS se voit tout de suite. Et compter par code modèle et couleur des deux
     côtés. Les codes viennent de `modelNum` et `couleurCode` (export du DMS, portail du constructeur) ; sans code d'un côté, les
     couleurs se comparent par leur nom. Garde-fou : quand les deux systèmes ne parlent pas le même langage (plus de la moitié des
     NIV communs « différents », sur 10 et plus), la comparaison de ce champ est mise de côté pour la concession, avec une note. */
  function normCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function normTexte(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\([^)]*\)/g, ' ').replace(/[^A-Z0-9]+/g, ' ').trim(); }
  function codeModeleDe(v) { return normCode(v && v.modelNum); }
  /* Code de la couleur extérieure : `couleurCode` (« T2G-NNB » → T2G, « GXD »), sinon le code entre parenthèses du nom. */
  function codeCouleurDe(v) {
    var c = String((v && v.couleurCode) || '').toUpperCase().trim();
    if (!c) { var m = String((v && v.couleur) || '').match(/\(([A-Z0-9]{2,5})(?:[-\/][A-Z0-9]{2,5})?\)/i); c = m ? m[1].toUpperCase() : ''; }
    return normCode(c.split(/[-\/ ]/)[0]);
  }
  function nomCouleurDe(v) { return normTexte(v && v.couleur); }
  /* Même couleur ? Codes égaux quand les deux en ont ; sinon un nom contient l'autre, ou le premier mot est le même
     (« GRIS NOCTURNE(T2G-NNB)-NOIR » et « Gris nocturne »). Rien d'un côté = rien à comparer. */
  function couleurConcorde(a, b) {
    var ca = codeCouleurDe(a), cb = codeCouleurDe(b);
    if (ca && cb) return ca === cb;
    var na = nomCouleurDe(a), nb = nomCouleurDe(b);
    if (!na || !nb) return true;
    if (na === nb || na.indexOf(nb) >= 0 || nb.indexOf(na) >= 0) return true;
    var ma = na.split(' ')[0], mb = nb.split(' ')[0];
    return ma.length >= 3 && ma === mb;
  }
  /* Compare code modèle et couleur des NIV communs d'une concession : { lignes, modeleComparable, couleurComparable, codesCouleur }. */
  function comparerCodes(paires) {
    var out = { lignes: [], modeleComparable: true, couleurComparable: true, codesModele: false, codesCouleur: false, couleursDesDeux: false }, nM = 0, dM = 0, nC = 0, dC = 0, avecCodeC = 0;
    var brut = paires.map(function (p) {
      var a = p[0], b = p[1], cmA = codeModeleDe(a), cmB = codeModeleDe(b), modele = null, couleur = null;
      if (cmA && cmB) { nM++; modele = cmA !== cmB; if (modele) dM++; }
      if (codeCouleurDe(a) && codeCouleurDe(b)) avecCodeC++;
      if ((codeCouleurDe(a) && codeCouleurDe(b)) || (nomCouleurDe(a) && nomCouleurDe(b))) { nC++; couleur = !couleurConcorde(a, b); if (couleur) dC++; }
      return { dms: a, constructeur: b, modele: !!modele, couleur: !!couleur };
    });
    if (nM >= 10 && dM / nM > 0.5) out.modeleComparable = false;
    if (nC >= 10 && dC / nC > 0.5) out.couleurComparable = false;
    out.codesModele = out.modeleComparable && paires.length > 0 && nM / paires.length >= 0.8;      /* les deux côtés ont un code modèle */
    out.couleursDesDeux = out.couleurComparable && paires.length > 0 && nC / paires.length >= 0.8;   /* … et une couleur */
    out.codesCouleur = out.couleursDesDeux && avecCodeC / paires.length >= 0.8;
    brut.forEach(function (x) {
      if (!out.modeleComparable) x.modele = false;
      if (!out.couleurComparable) x.couleur = false;
      if (x.modele || x.couleur) out.lignes.push(x);
    });
    return out;
  }
  /* Compte par code modèle et couleur, DMS contre manufacturier, pour une concession (unités en stock des deux origines).
     Sans code modèle des deux côtés : par modèle (deux premiers mots, sans la marque) ; sans couleur comparable : par modèle seul. */
  function modeleCle(v) {
    var m = normTexte(v.modele), q = normTexte(v.marque);
    if (q && m.indexOf(q + ' ') === 0) m = m.slice(q.length + 1);
    return m.split(' ').slice(0, 2).join(' ');
  }
  function resumeParCode(cie, k, cmp) {
    var parCle = {};
    var cle = function (v) { var m = cmp.codesModele ? codeModeleDe(v) : modeleCle(v); var c = !cmp.couleursDesDeux ? '' : (cmp.codesCouleur ? codeCouleurDe(v) : (nomCouleurDe(v).split(' ')[0] || '')); return m + '|' + c; };
    var poser = function (v, origine) {
      var id = cle(v), r = parCle[id] || (parCle[id] = { compagnie: cie, code: '', modele: '', couleur: '', dms: 0, constructeur: 0, ecart: 0 });
      r[origine]++;
      if (!r.modele || origine === 'dms') r.modele = [v.marque && !new RegExp('^' + String(v.marque).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(String(v.modele || '')) ? v.marque : '', v.modele].filter(Boolean).join(' ');
      if (cmp.couleursDesDeux && (!r.couleur || origine === 'dms')) r.couleur = String(v.couleur || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
      if (cmp.codesModele && (!r.code || origine === 'dms') && v.modelNum) r.code = v.modelNum;
    };
    Object.keys(k.dms).forEach(function (vin) { poser(k.dms[vin], 'dms'); });
    Object.keys(k.constructeur).forEach(function (vin) { poser(k.constructeur[vin], 'constructeur'); });
    return Object.keys(parCle).map(function (id) { var r = parCle[id]; r.ecart = r.constructeur - r.dms; return r; });
  }
  /* Écarts entre les deux origines pour la concession choisie (véhicules en stock, par NIV). */
  VueNeufs.prototype.ecarts = function () {
    var d = this.donnees, c = this.compagnie, parCie = {}, demos = {};
    if (!d) return null;
    d.vehicules.forEach(function (v) {
      if (c && v.compagnie !== c) return;
      if (demoConstructeur(v)) demos[v.compagnie + '|' + v.vin] = v;   /* une démo du manufacturier, même sortie de son stock */
      if (!v.enStock) return;
      var k = parCie[v.compagnie] || (parCie[v.compagnie] = { dms: {}, constructeur: {} }); k[origineDe(v)][v.vin] = v;
    });
    var out = { dmsSeul: [], constructeurSeul: [], statut: [], demosManuf: [], codes: [], codesNotes: [], resume: [], communs: 0, total: 0, cies: [] };
    Object.keys(parCie).sort().forEach(function (cie) {
      var k = parCie[cie]; if (!Object.keys(k.dms).length || !Object.keys(k.constructeur).length) return;
      out.cies.push(cie);
      var paires = [];
      Object.keys(k.dms).forEach(function (vin) {
        var a = k.dms[vin], b = k.constructeur[vin];
        if (!b) {
          var dm = demos[cie + '|' + vin], rd = dm ? null : rdrDemoDe(cie, vin);
          if (dm || rd) { out.communs++; out.demosManuf.push({ dms: a, constructeur: dm || null, rdr: rd || null }); }   /* vu comme démo chez le manufacturier */
          else out.dmsSeul.push(a);
        } else { out.communs++; paires.push([a, b]); if (statutNorme(a) !== statutNorme(b)) out.statut.push({ dms: a, constructeur: b }); }
      });
      Object.keys(k.constructeur).forEach(function (vin) { if (!k.dms[vin]) out.constructeurSeul.push(k.constructeur[vin]); });
      /* 22 nov. : code modèle et couleur du même NIV, puis le compte par code modèle et couleur. */
      var cmp = comparerCodes(paires);
      out.codes = out.codes.concat(cmp.lignes);
      if (!cmp.modeleComparable) out.codesNotes.push(nomCie(cie) + ' : codes modèle non comparables (le DMS et le portail n\'utilisent pas le même code)');
      else if (!cmp.codesModele && paires.length) out.codesNotes.push(nomCie(cie) + ' : pas de code modèle d\'un des deux côtés — compte par modèle');
      if (!cmp.couleurComparable) out.codesNotes.push(nomCie(cie) + ' : couleurs non comparables (le DMS et le portail ne les nomment pas pareil) — compte par modèle seulement');
      else if (!cmp.couleursDesDeux && paires.length) out.codesNotes.push(nomCie(cie) + ' : pas de couleur d\'un des deux côtés — compte par modèle seulement');
      out.resume = out.resume.concat(resumeParCode(cie, k, cmp));
    });
    out.total = out.dmsSeul.length + out.constructeurSeul.length + out.statut.length + out.codes.length;
    return out;
  };
  /* Maxime (12 oct.) : « affiche les unités présentes en stock dans manufacturier mais pas dans DMS en rouge ». Pour chaque
     concession qui a les deux origines : les lignes du portail en stock (ni en transit, ni livrées au client) dont le NIV n'est
     pas dans l'export du DMS → { 'CIE|NIV': true }. Recalculé à chaque rendu (quelques centaines de lignes). */
  function enStockPortail(v) { return v.enStock && statutNorme(v) !== 'En transit' && !/livr[ée]e? au client|retailed/i.test(String((v.extra || {}).etape || '')); }
  VueNeufs.prototype.calculerAbsentsDms = function () {
    var self = this;
    return this.memo('absentsDms', '', function () { return self.calculerAbsentsDms_(); });
  };
  VueNeufs.prototype.calculerAbsentsDms_ = function () {
    var d = this.donnees, parCie = {}, out = {};
    if (!d) return out;
    d.vehicules.forEach(function (v) { if (!v.enStock) return; var k = parCie[v.compagnie] || (parCie[v.compagnie] = { dms: {}, constructeur: [] }); if (origineDe(v) === 'dms') k.dms[v.vin] = true; else k.constructeur.push(v); });
    Object.keys(parCie).forEach(function (cie) {
      var k = parCie[cie];
      // Pas de feed DMS pour la concession : le serveur a comparé avec la référence provisoire (feuille Google) → v.absentDms
      // (Maxime, 12 oct. : « utilise les données que tu as jusqu'à ce que le feed soit ok »)
      if (!Object.keys(k.dms).length) { if (d.referenceDms && d.referenceDms[cie]) k.constructeur.forEach(function (v) { if (v.absentDms === true) out[cie + '|' + v.vin] = true; }); return; }
      k.constructeur.forEach(function (v) { if (enStockPortail(v) && !k.dms[v.vin]) out[cie + '|' + v.vin] = true; });
    });
    return out;
  };
  VueNeufs.prototype.absentDms = function (v) { return !!(this.absents && this.absents[v.compagnie + '|' + v.vin]); };
  /* D'où vient la comparaison pour une concession : le vrai DMS, ou la feuille Google en attendant le feed. */
  VueNeufs.prototype.referenceAbsents = function (cie) {
    var d = this.donnees || {}, o = {}; (d.vehicules || []).forEach(function (v) { if (v.enStock && v.compagnie === cie && origineDe(v) === 'dms') o.dms = true; });
    if (o.dms) return { type: 'dms', texte: 'l\'export du DMS' };
    var r = d.referenceDms && d.referenceDms[cie];
    if (r) return { type: 'feuille', texte: (r.source || 'la feuille Google') + (r.le ? ' du ' + AMX.fmtDateCourte(String(r.le).slice(0, 10)) : '') + ' (référence provisoire, en attendant le feed du DMS)', n: r.n, le: r.le, source: r.source || 'feuille Google' };
    return null;
  };
  function puceAbsentDms(grande, ref) { var t = ref && ref.type === 'feuille' ? 'En stock au portail du manufacturier (livré au concessionnaire), mais pas sur ' + ref.texte + ' : à vérifier' : 'En stock au portail du manufacturier (livré au concessionnaire), mais pas dans l\'export du DMS : à vérifier au DMS'; return h('span.neufs-marq-chip.rouge' + (grande ? '.grande' : ''), { text: 'Absent du DMS', title: t }); }
  /* Sélecteur « DMS / fichier · Constructeur » (seulement quand la concession a les deux origines) ; sinon une mention de la source. */
  VueNeufs.prototype.rendreOrigine = function () {
    var self = this;
    AMX.vider(this.elOrigine);
    var o = this.originesDispo(), courante = this.origineCourante();
    if (AMX.ui2 && AMX.ui2()) { var sauf = ['modele', 'version', 'statut']; o = { dms: o.dms ? this.compterAvec({ origine: 'dms' }, sauf) : 0, constructeur: o.constructeur ? this.compterAvec({ origine: 'constructeur' }, sauf) : 0 }; }
    [['dms', ORIGINES.dms, o.dms || 0], ['constructeur', ORIGINES.constructeur, o.constructeur || 0]].forEach(function (x) {
      self.elOrigine.appendChild(h('button' + (courante === x[0] ? '.actif' : '') + (x[2] ? '' : '.vide'), { type: 'button', 'data-origine': x[0], title: x[0] === 'dms' ? 'L\'inventaire du DMS (export reçu par courriel, fichier ou feuille Google)' : 'L\'inventaire du manufacturier (portail lu par le favori)', onclick: function () { if (courante === x[0]) return; self.origine = x[0]; AMX.memo.ecrire('neufs_origine', x[0]); self.typeParVin = null; self.filtres.modele = ''; self.filtres.version = ''; self.filtres.statut = ''; self.rendre(); } }, [h('span', { text: x[1] }), h('b', { text: AMX.fmtNombre(x[2]) })]));
    });
  };
  /** Y a-t-il des unités de flotte dans la portée (stock ou commandes GM) ? Sinon le sélecteur détail / flotte reste caché
      et tout s'affiche (Hyundai : ses RDR « Fleet » restent dans les ventes). */
  VueNeufs.prototype.aFlotte = function () {
    var self = this;
    return this.memo('aFlotte', this.compagnie + '|' + this.origineCourante(), function () {
      var c = self.compagnie, p = self.portail || {};
      return self.visiblesTous().some(estFlotte) || (p.commandes || []).some(function (x) { return (!c || x.compagnie === c) && commandeFlotte(x); });
    });
  };
  VueNeufs.prototype.modeFlotte = function () { return this.aFlotte() ? this.flotte : 'tout'; };
  VueNeufs.prototype.garde = function (flotte) { var m = this.modeFlotte(); return m === 'tout' || (m === 'flotte') === !!flotte; };
  /** Marques présentes dans la portée (véhicules en stock de la concession, tous types) avec leur compte. */
  VueNeufs.prototype.marques = function () {
    var self = this, comptes = {};
    this.visiblesTous().forEach(function (v) { if (!v.enStock || !self.garde(estFlotte(v))) return; var m = familleDe(v).marque; if (m) comptes[m] = (comptes[m] || 0) + 1; });
    return Object.keys(comptes).sort(function (a, b) { return comptes[b] - comptes[a] || a.localeCompare(b); }).map(function (m) { return [m, comptes[m]]; });
  };
  VueNeufs.prototype.gardeMarque = function (marque) { return !this.marque || nomMarque(marque) === this.marque; };
  VueNeufs.prototype.visibles = function () {
    var self = this;
    return this.memo('visibles', this.compagnie + '|' + this.origineCourante() + '|' + this.modeFlotte() + '|' + this.marque, function () {
      return self.visiblesTous().filter(function (v) { return self.garde(estFlotte(v)) && (!self.marque || familleDe(v).marque === self.marque); });
    });
  };
  VueNeufs.prototype.mouvements = function () {
    var self = this;
    return this.memo('mouvements', this.compagnie + '|' + this.origineCourante() + '|' + this.modeFlotte() + '|' + this.marque, function () { return self.mouvements_(); });
  };
  VueNeufs.prototype.mouvements_ = function () {
    var d = this.donnees, c = this.compagnie, self = this;
    if (!d) return [];
    if (!this.typeParVin) { this.typeParVin = {}; this.marqueParVin = {}; (d.vehicules || []).forEach(function (v) { if (v.vin) { self.typeParVin[v.vin] = estFlotte(v); self.marqueParVin[v.vin] = familleDe(v).marque; } }); }
    var o = this.origineCourante();
    return (d.mouvements || []).filter(function (m) { return (!c || m.compagnie === c) && origineDe(m) === o && self.garde(!!self.typeParVin[m.vin]) && (!self.marque || self.marqueParVin[m.vin] === self.marque || (!self.marqueParVin[m.vin] && nomMarque(m.marque) === self.marque)); });
  };

  VueNeufs.prototype.rendre = function () {
    var self = this;
    indexerGm(this.donnees); this.rechVus = null;
    this.memos = {};   /* 23 nov. (vitesse) : un rendu = chaque balayage une seule fois */
    if (this.donnees && this.vinDemande) {   /* NIV demandé (recherche globale) : on bascule concession, origine, mode et marque pour le montrer */
      this.vinDemande = false;
      if (!this.filtrees().length) {
        var q = this.filtres.recherche.trim().toUpperCase(), cieQ = this.compagnie, oQ = this.origineCourante();
        var autre = this.donnees.vehicules.filter(function (v) { return v.vin === q && (!cieQ || v.compagnie === cieQ) && origineDe(v) !== oQ; })[0] || this.donnees.vehicules.filter(function (v) { return v.vin === q; })[0];
        if (autre) { if (autre.compagnie !== this.compagnie && this.compagnie) { this.compagnie = autre.compagnie; AMX.choisirCompagnie(autre.compagnie); } this.origine = origineDe(autre); this.typeParVin = null; }
        if (!this.filtrees().length && this.filtreesSans().length) { this.flotte = 'tout'; this.marque = ''; }
      }
    }   /* NIV demandé (recherche globale) caché par l'origine, le mode ou la marque : on bascule */
    var tous = this.donnees ? this.donnees.vehicules : [];
    var def = AMX.neufs.originesDefaut ? AMX.neufs.originesDefaut() : {}, oc = this.origineCourante();
    AMX.barreConcessions(this.elChoix, { domaine: 'inventaire', valeur: this.compagnie, compte: function (c) { return tous.filter(function (v) { return v.enStock && (!c || v.compagnie === c) && origineDe(v) === (c ? (self.origine && self.compagnie === c ? oc : def[c]) : def[v.compagnie]) && self.garde(estFlotte(v)); }).length; }, onchange: function (c) { self.compagnie = c; self.typeParVin = null; self.filtres.modele = ''; self.filtres.version = ''; self.filtres.statut = ''; self.rendre(); if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre(); } });
    if (this.donnees && this.marque && !this.donnees.vehicules.some(function (v) { return v.enStock && (!self.compagnie || v.compagnie === self.compagnie) && familleDe(v).marque === self.marque; })) { this.marque = ''; AMX.memo.ecrire('neufs_marque', ''); }   /* 25 déc. : « Buick » mémorisé vidait VW */
    this.rendreOrigine();
    this.rendreFlotte();
    this.rendreMarques();
    if (this.erreur && !this.donnees) { this.elEtat.textContent = this.erreur; AMX.vider(this.elTable); this.elTable.appendChild(h('div.neufs-vide', { text: 'Impossible de charger les neufs : ' + this.erreur })); return; }
    if (!this.donnees) return;
    var liste = this.visibles(), enStock = liste.filter(function (v) { return v.enStock; });
    var origine = this.origineCourante(), feeds = (origine === 'constructeur' ? this.donnees.feedsConstructeur : this.donnees.feeds) || {}, cies = this.compagnie ? [this.compagnie] : Object.keys(AMX.COMPAGNIES);
    var derniers = cies.map(function (c) { return feeds[c] ? nomCie(c) + ' ' + AMX.fmtDate(feeds[c].le, true) : null; }).filter(Boolean);
    var nTerrain = enStock.filter(function (v) { return String(v.statutLibelle || '').toUpperCase() === 'EN-INVENT.'; }).length, nTransit = enStock.filter(function (v) { return /TRANSIT/.test(String(v.statutLibelle || '').toUpperCase()); }).length, nDemos = enStock.filter(estDemo).length;
    var mode = this.modeFlotte(), tousEnStock = this.visiblesTous().filter(function (v) { return v.enStock; }), nFlotte = tousEnStock.filter(estFlotte).length, nDetail = tousEnStock.length - nFlotte;
    var quoi = mode === 'detail' ? ' neuf' + (enStock.length > 1 ? 's' : '') + ' au détail' : (mode === 'flotte' ? ' neuf' + (enStock.length > 1 ? 's' : '') + ' en flotte' : ' neuf' + (enStock.length > 1 ? 's' : ''));
    var reste = mode === 'detail' && nFlotte ? ' · ' + nFlotte + ' en flotte' : (mode === 'flotte' ? ' · ' + nDetail + ' au détail' : (mode === 'tout' && this.aFlotte() ? ' · ' + nDetail + ' détail, ' + nFlotte + ' flotte' : ''));
    void quoi; void reste; void nTerrain; void nTransit; void nDemos;
    var codesVis = AMX.codesPour ? AMX.codesPour('inventaire') : [];
    var nDispoE = enStock.filter(estDisponible).length;
    var lus = cies.filter(function (c) { return feeds[c] && feeds[c].le; }).map(function (c) { return { c: c, le: String(feeds[c].le) }; }).sort(function (a, b) { return a.le < b.le ? 1 : -1; });
    var retard = lus.filter(function (x) { return Date.now() - new Date(x.le).getTime() > 2 * 86400000; });
    void derniers; void nDispoE;
    /* 25 déc. : plus de nombres ici (ils ne suivaient pas les filtres) — les tuiles comptent ; les lectures en retard sont nommées. */
    this.elEtat.textContent = [this.copieLe ? 'Copie du ' + AMX.copieTexte(this.copieLe) + (this.erreur ? ' — mise à jour impossible : ' + this.erreur : ' — mise à jour en cours…') : '', this.compagnie ? nomCie(this.compagnie) : (codesVis.length === 1 ? nomCie(codesVis[0]) : 'Tout le groupe'),
      lus.length ? 'lu le ' + AMX.fmtDate(lus[0].le, true) : 'rien reçu encore du ' + ORIGINES_LONG[origine], this.compagnie ? '' : (retard.length ? 'pas à jour : ' + retard.map(function (x) { return nomCie(x.c) + ' (' + AMX.fmtDate(x.le) + ')'; }).join(', ') : '')].filter(Boolean).join(' · ');
    this.btnPortail.classList.toggle('cache', !(peutImporterPortail() && (!this.compagnie || PORTAILS[this.compagnie])));
    this.rendrePipeline(enStock);
    if (!(AMX.ui2 && AMX.ui2())) this.rendreCartes(enStock);   /* v138 : en ui2, rendreTable les calcule sur la liste filtrée */
    this.rendreVieillissement(enStock);
    this.rendreCommandes();
    this.rendreVentes();
    this.rendreRevue(liste);
    this.rendreGroupes(liste);
    this.rendreSelects();
    this.rendreTable();
    this.rendreExclus();
    this.rendreAbsentsDms();
    this.rendreAbsents();
    this.rendreEchanges();
    this.montrer(this.onglet);
  };
  /* Onglet « Absents du DMS » (21 oct.) : en stock au portail du manufacturier (livré au concessionnaire) mais pas dans l'export du
     DMS — ou pas sur la feuille Google de référence tant que le feed n'est pas là. Les écarts de statut (en stock d'un côté,
     transit ou démo de l'autre) suivent au bas, avec l'export des écarts : l'ancien onglet Écarts n'existe plus. */
  VueNeufs.prototype.rendreAbsentsDms = function () {
    var self = this, d = this.donnees, c = this.compagnie;
    AMX.vider(this.elAbsentsDms);
    if (!d) return;
    var o = this.originesDispo(); if (!o.constructeur) return;
    if (!this.absents) this.absents = this.calculerAbsentsDms();
    var lignes = d.vehicules.filter(function (v) { return v.enStock && (!c || v.compagnie === c) && origineDe(v) === 'constructeur' && self.absentDms(v); }).sort(function (a, b) { return String(a.compagnie).localeCompare(String(b.compagnie)) || (b.jours || 0) - (a.jours || 0); });
    var cies = c ? [c] : Object.keys(AMX.COMPAGNIES_TOUTES || AMX.COMPAGNIES);
    var refs = cies.map(function (x) { var r = self.referenceAbsents(x); return r ? nomCie(x) + ' : ' + r.texte : null; }).filter(Boolean).join(' · ');
    var fc = d.feedsConstructeur || {}, luCon = cies.map(function (x) { return fc[x] ? nomCie(x) + ' ' + AMX.fmtDate(fc[x].le, true) : null; }).filter(Boolean).join(' · ');
    var e = this.deuxOrigines() ? this.ecarts() : null;
    var carte = function (cls, nom, n, bas) { return h('div.neufs-carte.' + cls, [h('div.nom', { text: nom }), h('div.n', { text: AMX.fmtNombre(n) }), bas ? h('div.bas', { text: bas }) : null]); };
    var tuiles = h('div.neufs-cartes', { style: { marginBottom: '0' } }, [
      carte(lignes.length ? 'rouge' : 'vert', 'Absents du DMS', lignes.length, 'au portail du manufacturier, pas au DMS / sur la feuille'),
      e ? carte('vert', 'Dans les deux', e.communs, 'même NIV au DMS et chez le manufacturier' + (e.demosManuf.length ? ' (dont ' + e.demosManuf.length + ' démo' + (e.demosManuf.length > 1 ? 's' : '') + ' chez le manufacturier)' : '')) : null,
      e ? carte(e.statut.length ? 'rouge' : 'vert', 'Statut différent', e.statut.length, 'en stock d\'un côté, transit ou démo de l\'autre') : null,
      e ? carte(e.codes.length ? 'rouge' : 'vert', 'Code modèle / couleur', e.codes.length, 'même NIV, code modèle ou couleur différents') : null   /* 22 nov. */
    ]);
    var rangee = function (v) {
      var tr = h('tr.ecart.absent-manufacturier', (c ? [] : [h('td', { text: nomCie(v.compagnie) })]).concat([
        h('td', { text: v.stock || '—' }),
        h('td.vehicule', [h('div.nom', { text: nomVehicule(v) }), h('div.vin', { text: v.vin })]),
        h('td', { text: v.couleur || '—' }),
        h('td', { text: statutNorme(v) }),
        h('td.num', { text: fmtJours(v.jours) }),
        h('td', { text: v.emplacement || (v.extra || {}).etape || '—' })
      ]));
      tr.addEventListener('click', function () { self.ouvrir(v); }); tr.title = 'Ouvrir la fiche du portail';
      return tr;
    };
    var entetes = (c ? [] : ['Concession']).concat(['# Stock', 'Véhicule', 'Couleur', 'Statut au portail', 'Jours', 'Étape / emplacement']);
    var corps = [tuiles,
      h('p.doux.petit', { style: { margin: '10px 0 0' }, text: 'Portail du manufacturier lu : ' + (luCon || 'pas de lecture') + '. Comparé à ' + (refs || 'rien (pas de DMS ni de feuille)') + '. Un NIV absent du DMS est en général une réception non saisie au DMS, un mauvais NIV ou un véhicule déjà vendu côté DMS : à vérifier au DMS.' }),
      lignes.length ? h('div.neufs-table.neufs-ecarts', { style: { marginTop: '14px' } }, [h('table.tableau', [h('thead', [h('tr', entetes.map(function (x) { return h('th', x); }))]), h('tbody', lignes.slice(0, 300).map(rangee))])]) : h('div.neufs-vide', { text: 'Tout ce que le manufacturier a en stock est au DMS / sur la feuille.' }),
      lignes.length > 300 ? h('p.doux.petit', { text: '… et ' + (lignes.length - 300) + ' autres (export Excel pour le tout).' }) : null
    ];
    if (e && e.statut.length) {
      var ligneV = function (v, cols) { var tr = h('tr.ecart', [h('td.vehicule', [h('div.nom', { text: nomVehicule(v) }), h('div.vin', { text: v.vin + (v.stock ? ' · #' + v.stock : '') })]), h('td', { text: v.couleur || '—' })].concat(cols)); tr.addEventListener('click', function () { self.ouvrir(v); }); return tr; };
      corps.push(h('div', { style: { marginTop: '18px' } }, [h('h3', { text: 'Statut différent (' + e.statut.length + ')' }), h('div.neufs-table.neufs-ecarts', [h('table.tableau', [h('thead', [h('tr', ['Véhicule', 'Couleur', 'Au DMS', 'Chez le manufacturier'].map(function (x) { return h('th', x); }))]), h('tbody', e.statut.slice(0, 200).map(function (x) { return ligneV(x.dms, [h('td', { text: statutNorme(x.dms) + (x.dms.emplacement ? ' · ' + x.dms.emplacement : '') }), h('td', { text: statutNorme(x.constructeur) + ((x.constructeur.extra || {}).etape ? ' · ' + x.constructeur.extra.etape : '') })]); }))])])]));
    }
    /* 22 nov. (suggestions de Louis Prassinos) : même NIV des deux côtés, mais code modèle ou couleur différents — un véhicule
       mal stocké au DMS ; puis le compte par code modèle et couleur, DMS contre manufacturier. */
    if (e && e.cies.length) {
      var cell = function (texte, diff) { return h('td' + (diff ? '.diff' : ''), { text: texte || '—' }); };
      var couleurTexte = function (v) { var n = String(v.couleur || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim(), k = codeCouleurDe(v); return n ? n + (k && n.toUpperCase().indexOf(k) < 0 ? ' (' + k + ')' : '') : (k || ''); };
      var ligneC = function (x) {
        var a = x.dms, b = x.constructeur;
        var tr = h('tr.ecart', (c ? [] : [h('td', { text: nomCie(a.compagnie) })]).concat([
          h('td.vehicule', [h('div.nom', { text: nomVehicule(a) }), h('div.vin', { text: a.vin + (a.stock ? ' · #' + a.stock : '') })]),
          cell(a.modelNum, x.modele), cell(b.modelNum, x.modele),
          cell(couleurTexte(a), x.couleur), cell(couleurTexte(b), x.couleur)
        ]));
        tr.addEventListener('click', function () { self.ouvrir(a); });
        return tr;
      };
      var entetesC = (c ? [] : ['Concession']).concat(['Véhicule', 'Code modèle DMS', 'Code modèle manufacturier', 'Couleur DMS', 'Couleur manufacturier']);
      corps.push(h('div', { style: { marginTop: '18px' } }, [
        h('h3', { text: 'Code modèle ou couleur différents (' + e.codes.length + ')' }),
        e.codes.length ? h('div.neufs-table.neufs-ecarts', [h('table.tableau', [h('thead', [h('tr', entetesC.map(function (x) { return h('th', x); }))]), h('tbody', e.codes.slice(0, 200).map(ligneC))])]) : h('div.neufs-vide', { text: 'Code modèle et couleur identiques pour tous les NIV communs.' }),
        e.codes.length > 200 ? h('p.doux.petit', { text: '… et ' + (e.codes.length - 200) + ' autres (export Excel pour le tout).' }) : null
      ]));
      var resume = e.resume.slice().sort(function (a, b) { return String(a.compagnie).localeCompare(String(b.compagnie)) || Math.abs(b.ecart) - Math.abs(a.ecart) || String(a.modele).localeCompare(String(b.modele)) || String(a.couleur).localeCompare(String(b.couleur)); });
      var diffs = resume.filter(function (r) { return r.ecart !== 0; }), pareils = resume.length - diffs.length;
      var ligneR = function (r) {
        return h('tr' + (r.ecart ? '.ecart' : ''), (c ? [] : [h('td', { text: nomCie(r.compagnie) })]).concat([
          h('td', { text: r.code || '—' }), h('td', { text: r.modele || '—' }), h('td', { text: r.couleur || '—' }),
          h('td.num', { text: AMX.fmtNombre(r.dms) }), h('td.num', { text: AMX.fmtNombre(r.constructeur) }),
          h('td.num' + (r.ecart ? '.diff' : ''), { text: r.ecart ? (r.ecart > 0 ? '+' : '') + AMX.fmtNombre(r.ecart) : '0' })
        ]));
      };
      var entetesR = (c ? [] : ['Concession']).concat(['Code modèle', 'Modèle', 'Couleur', 'DMS', 'Manufacturier', 'Écart']);
      var tableR = function (lignes) { return h('div.neufs-table.neufs-ecarts', [h('table.tableau', [h('thead', [h('tr', entetesR.map(function (x, i) { return h('th' + (i >= entetesR.length - 3 ? '.num' : ''), x); }))]), h('tbody', lignes.slice(0, 300).map(ligneR))])]); };
      corps.push(h('div', { style: { marginTop: '18px' } }, [
        h('h3', { text: 'Par code modèle et couleur (' + diffs.length + ' écart' + (diffs.length > 1 ? 's' : '') + ')' }),
        diffs.length ? tableR(diffs) : h('div.neufs-vide', { text: 'Le même nombre d\'unités par code modèle et couleur des deux côtés.' }),
        pareils ? h('details', { style: { marginTop: '8px' } }, [h('summary.doux.petit', { style: { cursor: 'pointer' }, text: pareils + ' code' + (pareils > 1 ? 's' : '') + ' modèle / couleur avec le même compte des deux côtés' }), tableR(resume.filter(function (r) { return r.ecart === 0; }))]) : null,
        e.codesNotes.length ? h('p.doux.petit', { style: { margin: '8px 0 0' }, text: e.codesNotes.join(' · ') }) : null
      ]));
    }
    this.elAbsentsDms.appendChild(h('div.carte', [
      h('div.carte-entete', [h('h2', ['Au portail du manufacturier, absents du DMS', h('span.sous', { text: lignes.length ? lignes.length + ' NIV à vérifier au DMS' : 'rien à signaler' })]), h('div.actions', [h('button.btn.petit', { type: 'button', html: I.telecharger + '<span>Exporter</span>', onclick: function () { self.exporterAbsentsDms(); } }), e && e.total ? h('button.btn.petit.fantome', { type: 'button', html: I.telecharger + '<span>Exporter les écarts</span>', onclick: function () { self.exporterEcarts(); } }) : null])]),
      h('div.carte-corps', corps)
    ]));
  };
  VueNeufs.prototype.exporterAbsentsDms = function () {
    var self = this, d = this.donnees, c = this.compagnie;
    if (!d) return;
    if (!this.absents) this.absents = this.calculerAbsentsDms();
    var lignes = d.vehicules.filter(function (v) { return v.enStock && (!c || v.compagnie === c) && origineDe(v) === 'constructeur' && self.absentDms(v); });
    if (!lignes.length) { AMX.toast('Aucune unité absente du DMS à exporter.', 'attention'); return; }
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var rows = lignes.map(function (v) { return { 'Concession': nomCie(v.compagnie), '# Stock': v.stock || '', 'NIV': v.vin, 'Année': v.annee, 'Marque': v.marque, 'Modèle': v.modele, 'Version': v.version, 'Couleur': v.couleur, 'Statut au portail': statutNorme(v), 'Jours': v.jours, 'Étape / emplacement': v.emplacement || (v.extra || {}).etape || '' }; });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Absents du DMS');
    XLSX.writeFile(wb, 'neufs-absents-dms-' + (this.compagnie || 'groupe').toLowerCase() + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export — ' + rows.length + ' NIV absents du DMS', 'ok');
  };
  /* Onglet Écarts : ce que le DMS / fichier a et pas le constructeur, l'inverse, et les NIV des deux côtés dont le statut diffère
     (en stock / en transit / démo). C'est la liste à envoyer au constructeur ou au DMS pour demander les différences. */
  VueNeufs.prototype.rendreEcarts = function () {
    var self = this;
    AMX.vider(this.elEcarts);
    if (!this.deuxOrigines()) return;
    var e = this.ecarts(), d = this.donnees;
    var fd = (d.feeds || {}), fc = (d.feedsConstructeur || {});
    var luDms = e.cies.map(function (c) { return fd[c] ? nomCie(c) + ' ' + AMX.fmtDate(fd[c].le, true) : null; }).filter(Boolean).join(' · ');
    var luCon = e.cies.map(function (c) { return fc[c] ? nomCie(c) + ' ' + AMX.fmtDate(fc[c].le, true) : null; }).filter(Boolean).join(' · ');
    var carte = function (cls, nom, n, bas) { return h('div.neufs-carte.' + cls, [h('div.nom', { text: nom }), h('div.n', { text: AMX.fmtNombre(n) }), bas ? h('div.bas', { text: bas }) : null]); };
    var tuiles = h('div.neufs-cartes', { style: { marginBottom: '0' } }, [
      carte('vert', 'Dans les deux', e.communs, 'même NIV au DMS et chez le constructeur'),
      carte(e.dmsSeul.length ? 'ambre' : 'vert', 'DMS seulement', e.dmsSeul.length, 'au DMS / fichier, absent du portail'),
      carte(e.constructeurSeul.length ? 'ambre' : 'vert', 'Manufacturier seulement', e.constructeurSeul.length, 'sur le portail, absent du DMS'),
      carte(e.statut.length ? 'rouge' : 'vert', 'Statut différent', e.statut.length, 'en stock d\'un côté, transit ou démo de l\'autre')
    ]);
    var ligneV = function (v, cols) { var tr = h('tr.ecart', [h('td.vehicule', [h('div.nom', { text: nomVehicule(v) }), h('div.vin', { text: v.vin + (v.stock ? ' · #' + v.stock : '') })]), h('td', { text: v.couleur || '—' })].concat(cols)); tr.addEventListener('click', function () { self.ouvrir(v); }); return tr; };
    var table = function (titre, lignes, entetes, rangee) {
      if (!lignes.length) return null;
      return h('div', { style: { marginTop: '14px' } }, [h('h3', { text: titre + ' (' + lignes.length + ')' }), h('div.neufs-table.neufs-ecarts', [h('table.tableau', [h('thead', [h('tr', [h('th', 'Véhicule'), h('th', 'Couleur')].concat(entetes.map(function (x) { return h('th', x); })))]), h('tbody', lignes.slice(0, 200).map(rangee))])]), lignes.length > 200 ? h('p.doux.petit', { text: '… et ' + (lignes.length - 200) + ' autres (export Excel pour le tout).' }) : null]);
    };
    var tri = function (l) { return l.slice().sort(function (a, b) { return (b.jours || 0) - (a.jours || 0); }); };
    var corps = [tuiles,
      h('p.doux.petit', { style: { margin: '10px 0 0' }, text: 'Véhicules en stock seulement. DMS / fichier : ' + (luDms || 'pas de lecture') + ' · manufacturier : ' + (luCon || 'pas de lecture') + '. Un NIV « DMS seulement » est en général vendu ou transféré côté manufacturier sans que le DMS le sache (ou un échange concessionnaire) ; un NIV « manufacturier seulement » n\'est pas encore reçu au DMS (en transit, livré ce matin) ou a été oublié. Exportez la liste pour demander les différences.' }),
      table('DMS / fichier seulement', tri(e.dmsSeul), ['Statut DMS', 'Jours', 'Emplacement'], function (v) { return ligneV(v, [h('td', { text: statutNorme(v) }), h('td.num', { text: fmtJours(v.jours) }), h('td', { text: v.emplacement || '—' })]); }),
      table('Manufacturier seulement', tri(e.constructeurSeul), ['Statut au portail', 'Jours', 'Étape / emplacement'], function (v) { return ligneV(v, [h('td', { text: statutNorme(v) }), h('td.num', { text: fmtJours(v.jours) }), h('td', { text: v.emplacement || (v.extra || {}).etape || '—' })]); }),
      table('Statut différent', e.statut.map(function (x) { return x.dms; }).sort(function (a, b) { return (b.jours || 0) - (a.jours || 0); }), ['Au DMS', 'Chez le manufacturier'], function (v) { var x = e.statut.filter(function (y) { return y.dms === v; })[0]; return ligneV(v, [h('td', { text: statutNorme(x.dms) + (x.dms.emplacement ? ' · ' + x.dms.emplacement : '') }), h('td', { text: statutNorme(x.constructeur) + ((x.constructeur.extra || {}).etape ? ' · ' + x.constructeur.extra.etape : '') })]); })
    ];
    this.elEcarts.appendChild(h('div.carte', [
      h('div.carte-entete', [h('h2', ['Écarts entre le DMS / fichier et le manufacturier', h('span.sous', { text: e.total ? e.total + ' écart' + (e.total > 1 ? 's' : '') + ' sur ' + (e.communs + e.dmsSeul.length + e.constructeurSeul.length) + ' NIV' : 'aucun écart : les deux inventaires concordent' })]), h('button.btn.petit', { type: 'button', html: I.telecharger + '<span>Exporter les écarts</span>', onclick: function () { self.exporterEcarts(); } })]),
      h('div.carte-corps', corps)
    ]));
  };
  VueNeufs.prototype.exporterEcarts = function () {
    var e = this.ecarts();
    if (!e || !e.total) { AMX.toast('Aucun écart à exporter.', 'attention'); return; }
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var ligne = function (v, quoi, autre) { return { 'Écart': quoi, 'Concession': nomCie(v.compagnie), 'NIV': v.vin, '# Stock': v.stock || '', 'Année': v.annee, 'Marque': v.marque, 'Modèle': v.modele, 'Version': v.version, 'Code modèle': v.modelNum || '', 'Code modèle constructeur': autre && origineDe(v) === 'dms' ? (autre.modelNum || '') : '', 'Couleur': v.couleur, 'Couleur constructeur': autre && origineDe(v) === 'dms' ? (autre.couleur || '') : '', 'Statut DMS': origineDe(v) === 'dms' ? statutNorme(v) : (autre ? statutNorme(autre) : ''), 'Statut constructeur': origineDe(v) === 'constructeur' ? statutNorme(v) : (autre ? statutNorme(autre) : ''), 'Jours': v.jours, 'Emplacement': v.emplacement || (v.extra || {}).etape || '' }; };
    var rows = e.dmsSeul.map(function (v) { return ligne(v, 'DMS seulement'); }).concat(e.constructeurSeul.map(function (v) { return ligne(v, 'Manufacturier seulement'); })).concat(e.statut.map(function (x) { return ligne(x.dms, 'Statut différent', x.constructeur); }))
      .concat((e.codes || []).map(function (x) { return ligne(x.dms, x.modele && x.couleur ? 'Code modèle et couleur différents' : (x.modele ? 'Code modèle différent' : 'Couleur différente'), x.constructeur); }));   /* 22 nov. */
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Écarts');
    if (e.resume && e.resume.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(e.resume.slice().sort(function (a, b) { return Math.abs(b.ecart) - Math.abs(a.ecart); }).map(function (r) { return { 'Concession': nomCie(r.compagnie), 'Code modèle': r.code || '', 'Modèle': r.modele, 'Couleur': r.couleur, 'DMS': r.dms, 'Manufacturier': r.constructeur, 'Écart': r.ecart }; })), 'Par code modèle et couleur');
    if (e.demosManuf.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(e.demosManuf.map(function (x) { return { 'Concession': nomCie(x.dms.compagnie), 'NIV': x.dms.vin, '# Stock': x.dms.stock || '', 'Année': x.dms.annee, 'Marque': x.dms.marque, 'Modèle': x.dms.modele, 'Statut DMS': statutNorme(x.dms), 'Chez le manufacturier': texteDemoManuf(x) }; })), 'Démos manufacturier');
    XLSX.writeFile(wb, 'neufs-ecarts-' + (this.compagnie || 'groupe').toLowerCase() + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export des écarts — ' + rows.length + ' NIV', 'ok');
  };

  /* 12 oct. (Maxime : « j'ai aussi besoin de absent de Global (manufacturier) mais dans DMS, comme onglet dans le neuf ») — l'inverse
     d'« Absent du DMS » : les unités que le DMS (ou, sans feed, la feuille Google de référence) connaît et que le portail du
     manufacturier n'a pas. Concession avec les deux origines : les lignes « DMS seulement » des écarts ; concession sans feed DMS :
     la liste calculée par le serveur d'après la feuille (absentsConstructeur : jamais vu au portail, ou sorti du portail — vendu /
     livré — mais encore sur la feuille). null = rien à comparer (pas d'inventaire du manufacturier). */
  VueNeufs.prototype.absentsConstructeur = function () {
    var d = this.donnees, c = this.compagnie, self = this;
    if (!d) return null;
    var cies = c ? [c] : Object.keys(AMX.COMPAGNIES_TOUTES || AMX.COMPAGNIES), lignes = [], sources = {}, parCie = {}, demos = [];
    d.vehicules.forEach(function (v) { var k = parCie[v.compagnie] || (parCie[v.compagnie] = { dms: 0, constructeur: 0 }); if (v.enStock) k[origineDe(v)]++; });
    var e = null;
    cies.forEach(function (cie) {
      var k = parCie[cie] || { dms: 0, constructeur: 0 };
      if (!k.constructeur) return;   /* pas d'inventaire du manufacturier : rien à comparer */
      if (k.dms) {
        sources[cie] = { type: 'dms', texte: 'l\'export du DMS' };
        e = e || self.ecarts();
        e.demosManuf.forEach(function (x) { if (x.dms.compagnie === cie) demos.push({ compagnie: cie, vin: x.dms.vin, vin8: String(x.dms.vin).slice(-8), stock: x.dms.stock || '', modele: nomVehicule(x.dms), statut: statutNorme(x.dms), texte: texteDemoManuf(x), jours: x.dms.jours, v: x.dms }); });
        e.dmsSeul.forEach(function (v) { if (v.compagnie !== cie) return; lignes.push({ compagnie: cie, vin: v.vin, vin8: String(v.vin).slice(-8), stock: v.stock || '', modele: nomVehicule(v), couleur: v.couleur || '', statut: statutNorme(v) + (v.emplacement ? ' · ' + v.emplacement : ''), onglet: 'DMS', etat: 'jamais', sortiLe: '', jours: v.jours, v: v }); });
        return;
      }
      var abs = d.absentsConstructeur && d.absentsConstructeur[cie];
      if (!abs) return;
      sources[cie] = self.referenceAbsents(cie) || { type: 'feuille', texte: 'la feuille Google', source: 'feuille Google' };
      abs.forEach(function (a) {
        var v = a.vin ? d.vehicules.filter(function (x) { return x.compagnie === cie && x.vin === a.vin && origineDe(x) === 'constructeur'; })[0] : null;
        // 2 nov. : une démo du manufacturier (ligne Démo du portail, même sortie, ou RDR de démo) compte comme vue.
        var v8 = String(a.vin || a.vin8 || '').toUpperCase().slice(-8);
        var rdD = rdrDemoDe(cie, a.vin || a.vin8), lgD = rdD ? null : d.vehicules.filter(function (x) { return x.compagnie === cie && String(x.vin || '').toUpperCase().slice(-8) === v8 && demoConstructeur(x); })[0];
        if (rdD || lgD) { demos.push({ compagnie: cie, vin: a.vin || '', vin8: a.vin8, stock: a.stock || '', modele: a.modele || '', statut: a.statut || '', texte: texteDemoManuf({ constructeur: lgD || null, rdr: rdD || null }), jours: v ? v.jours : null, v: v || null }); return; }
        lignes.push({ compagnie: cie, vin: a.vin || '', vin8: a.vin8, stock: a.stock || '', modele: a.modele || '', couleur: a.couleur || '', statut: a.statut || '', onglet: a.onglet || '', etat: a.etat, sortiLe: a.sortiLe || '', jours: v ? v.jours : null, v: v || null });
      });
    });
    if (!Object.keys(sources).length) return null;
    lignes.sort(function (a, b) { return (a.etat === b.etat ? 0 : (a.etat === 'jamais' ? -1 : 1)) || String(a.compagnie).localeCompare(String(b.compagnie)) || String(a.stock).localeCompare(String(b.stock)); });
    return { lignes: lignes, sources: sources, cies: Object.keys(sources), demos: demos };
  };
  function texteDemoManuf(x) {
    if (x.constructeur) { var et = (x.constructeur.extra || {}).etape || ''; return 'Démo au portail' + (et ? ' · ' + et : '') + (x.constructeur.enStock ? '' : ' (sortie de son stock)'); }
    if (x.rdr) return 'RDR de démo' + (x.rdr.dateVente ? ' du ' + AMX.fmtDateCourte(String(x.rdr.dateVente).slice(0, 10)) : '') + (x.rdr.typeVente ? ' · ' + x.rdr.typeVente : '');
    return 'Démo chez le manufacturier';
  }
  function texteEtatAbsent(l) { return l.etat === 'sorti' ? 'Sorti du portail' + (l.sortiLe ? ' le ' + AMX.fmtDateCourte(l.sortiLe) : '') + ' (vendu ou transféré)' : 'Jamais vu au portail'; }
  VueNeufs.prototype.rendreAbsents = function () {
    var self = this;
    AMX.vider(this.elAbsents);
    var ab = this.absentsConstructeur();
    if (!ab) return;
    var d = this.donnees, fc = (d.feedsConstructeur || {}), c = this.compagnie;
    var luCon = ab.cies.map(function (x) { return fc[x] ? nomCie(x) + ' ' + AMX.fmtDate(fc[x].le, true) : null; }).filter(Boolean).join(' · ');
    var cote = ab.cies.map(function (x) { var s = ab.sources[x]; return nomCie(x) + ' : ' + (s.type === 'feuille' ? s.texte : 'l\'export du DMS'); }).join(' · ');
    var nJamais = ab.lignes.filter(function (l) { return l.etat === 'jamais'; }).length, nSortis = ab.lignes.length - nJamais;
    var carte = function (cls, nom, n, bas) { return h('div.neufs-carte.' + cls, [h('div.nom', { text: nom }), h('div.n', { text: AMX.fmtNombre(n) }), bas ? h('div.bas', { text: bas }) : null]); };
    var tuiles = h('div.neufs-cartes', { style: { marginBottom: '0' } }, [
      carte(ab.lignes.length ? 'rouge' : 'vert', 'Absents du manufacturier', ab.lignes.length, 'au DMS / sur la feuille, pas au portail'),
      carte(nJamais ? 'rouge' : 'vert', 'Jamais vus au portail', nJamais, 'échange concessionnaire non transféré, NIV mal tapé…'),
      carte(nSortis ? 'ambre' : 'vert', 'Sortis du portail', nSortis, 'vendus ou transférés chez le manufacturier, encore au DMS / sur la feuille')
    ]);
    var rangee = function (l) {
      var tr = h('tr.ecart' + (l.etat === 'jamais' ? '.absent-manufacturier' : '.sorti-manufacturier'), (c ? [] : [h('td', { text: nomCie(l.compagnie) })]).concat([
        h('td', { text: l.stock || '—' }),
        h('td.vehicule', [h('div.nom', { text: l.modele || '—' }), h('div.vin', { text: l.vin || ('…' + l.vin8) })]),
        h('td', { text: l.couleur || '—' }),
        h('td', { text: l.statut || '—' }),
        h('td', { text: l.onglet || '—' }),
        h('td', [h('span.neufs-marq-chip' + (l.etat === 'jamais' ? '.rouge' : '.ambre'), { text: texteEtatAbsent(l) })])
      ]));
      if (l.v) { tr.addEventListener('click', function () { self.ouvrir(l.v); }); tr.title = 'Ouvrir la fiche du portail (sortie)'; } else tr.style.cursor = 'default';
      return tr;
    };
    var entetes = (c ? [] : ['Concession']).concat(['# Stock', 'Véhicule', 'Couleur', 'Statut (DMS / feuille)', 'Onglet / source', 'Au manufacturier']);
    var nDemos = (ab.demos || []).length;
    var corps = [tuiles,
      nDemos ? h('p.doux.petit', { style: { margin: '10px 0 0' }, text: nDemos + ' démo' + (nDemos > 1 ? 's' : '') + ' chez le manufacturier (RDR de démo, courtoisie, démonstrateur) ' + (nDemos > 1 ? 'sont comptées' : 'est comptée') + ' comme vue' + (nDemos > 1 ? 's' : '') + ' au portail : pas dans la liste des absents (détail au bas de l\'onglet).' }) : null,
      h('p.doux.petit', { style: { margin: '10px 0 0' }, text: 'Côté DMS — ' + cote + '. Portail du manufacturier lu : ' + (luCon || 'pas de lecture') + '. Un NIV « jamais vu au portail » est en général un échange concessionnaire (le véhicule vient d\'un autre concessionnaire et n\'a pas été transféré dans Global Connect) ou un NIV mal tapé ; un NIV « sorti du portail » a été vendu / livré ou transféré côté manufacturier mais figure encore au DMS / sur la feuille. Exportez la liste pour demander les corrections.' }),
      ab.lignes.length ? h('div.neufs-table.neufs-ecarts', { style: { marginTop: '14px' } }, [h('table.tableau', [h('thead', [h('tr', entetes.map(function (x) { return h('th', x); }))]), h('tbody', ab.lignes.slice(0, 300).map(rangee))])]) : h('div.neufs-vide', { text: 'Tout ce que le DMS / la feuille connaît est au portail du manufacturier.' }),
      ab.lignes.length > 300 ? h('p.doux.petit', { text: '… et ' + (ab.lignes.length - 300) + ' autres (export Excel pour le tout).' }) : null,
      // 2 nov. : les démos chez le manufacturier, comptées comme vues — pour vérifier, sans les mêler aux absents.
      nDemos ? h('details', { style: { marginTop: '16px' } }, [h('summary', { style: { cursor: 'pointer', fontWeight: '600' }, text: 'Démos chez le manufacturier, comptées comme vues (' + nDemos + ')' }),
        h('div.neufs-table.neufs-ecarts', { style: { marginTop: '8px' } }, [h('table.tableau', [h('thead', [h('tr', (c ? [] : ['Concession']).concat(['# Stock', 'Véhicule', 'Statut (DMS / feuille)', 'Chez le manufacturier']).map(function (x) { return h('th', x); }))]),
          h('tbody', ab.demos.slice(0, 300).map(function (l) {
            var tr = h('tr.ecart', (c ? [] : [h('td', { text: nomCie(l.compagnie) })]).concat([h('td', { text: l.stock || '—' }), h('td.vehicule', [h('div.nom', { text: l.modele || '—' }), h('div.vin', { text: l.vin || ('…' + l.vin8) })]), h('td', { text: l.statut || '—' }), h('td', [h('span.neufs-marq-chip.bleu', { text: l.texte || 'Démo chez le manufacturier' })])]));
            if (l.v) tr.addEventListener('click', function () { self.ouvrir(l.v); }); else tr.style.cursor = 'default';
            return tr;
          }))])])]) : null
    ];
    this.elAbsents.appendChild(h('div.carte', [
      h('div.carte-entete', [h('h2', ['Au DMS / sur la feuille, absents du manufacturier', h('span.sous', { text: ab.lignes.length ? ab.lignes.length + ' NIV à vérifier' : 'rien à signaler' })]), h('button.btn.petit', { type: 'button', html: I.telecharger + '<span>Exporter</span>', onclick: function () { self.exporterAbsents(); } })]),
      h('div.carte-corps', corps)
    ]));
  };
  VueNeufs.prototype.exporterAbsents = function () {
    var ab = this.absentsConstructeur();
    if (!ab || !ab.lignes.length) { AMX.toast('Aucune unité absente du manufacturier à exporter.', 'attention'); return; }
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var rows = ab.lignes.map(function (l) { return { 'Concession': nomCie(l.compagnie), '# Stock': l.stock, 'NIV': l.vin || '', 'NIV (8 derniers)': l.vin8, 'Véhicule': l.modele, 'Couleur': l.couleur, 'Statut (DMS / feuille)': l.statut, 'Onglet / source': l.onglet, 'Au manufacturier': texteEtatAbsent(l), 'Sorti le': l.sortiLe || '' }; });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Absents du manufacturier');
    XLSX.writeFile(wb, 'neufs-absents-manufacturier-' + (this.compagnie || 'groupe').toLowerCase() + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export — ' + rows.length + ' NIV absents du manufacturier', 'ok');
  };

  /* ---------------- Échanges entre concessions, par texto (12 oct.) ----------------
     Maxime : « je veux pouvoir générer un texto pour faire une demande d'échange entre Ste-Marie et Hawks, et que la réponse
     puisse faire un update directement par les textos dans la base de données ». Le responsable de la feuille des neufs d'une
     concession demande un véhicule (fiche d'un neuf d'une autre concession, ou modèle recherché en texte libre) ; le serveur
     (Echange.gs) texte les responsables de l'autre concession (admins, gestionnaires, direction des ventes, droit « Neufs —
     responsable de la feuille », avec un numéro) : « OUI E101 » marque le véhicule « Échangé » à la concession demandeuse et
     prévient le demandeur ; « NON E101 » refuse. On peut aussi répondre ici. GET ?echanges=1, POST echangeCreer / echangeRepondre. */
  VueNeufs.prototype.chargerEchanges = function (gen) {
    var self = this;
    return AMX.neufs.chargerEchanges().then(function (d) {
      if (self.detruit || (gen !== undefined && gen !== self.generation)) return;
      /* L'ancien script répond à un GET inconnu par la liste de l'inventaire (ok + vehicules) : sans tableau echanges, la route n'est pas déployée. */
      self.echanges = d;
      if (d.indisponible === 'route absente') d.indisponible = 'route absente — redéployez le script (Echange.gs)';
      self.rendreEchanges(); self.rendreBulle();
    }).catch(function (e) { if (self.detruit) return; self.echanges = { echanges: [], peutDemander: false, textosActifs: false, indisponible: AMX.erreurTexte(e) }; self.rendreEchanges(); self.rendreBulle(); });
  };
  VueNeufs.prototype.echangesEnAttente = function () {
    var c = this.compagnie;
    return ((this.echanges && this.echanges.echanges) || []).filter(function (o) { return o.statut === 'en_attente' && (!c || o.deCompagnie === c || o.aCompagnie === c); });
  };
  /* Les concessions au nom desquelles je peux demander (portée inventaire), sans celle qui a le véhicule — Ste-Marie et
     Hawkesbury seulement (4 nov.). */
  VueNeufs.prototype.concessionsDemandeuses = function (sauf) {
    return (AMX.codesPour ? AMX.codesPour('inventaire') : Object.keys(AMX.COMPAGNIES)).filter(function (c) { return c !== sauf && cieEchange(c); });
  };
  VueNeufs.prototype.peutDemanderEchange = function (v) {
    return !!(v && v.enStock && cieEchange(v.compagnie) && AMX.neufs.echangesOfferts(v.compagnie) && this.echanges && this.echanges.peutDemander && this.concessionsDemandeuses(v.compagnie).length);
  };
  function textoEchange(o) {
    var veh = [o.modele, o.stock ? '# ' + o.stock : '', o.vin ? '(NIV …' + String(o.vin).slice(-8) + ')' : ''].filter(Boolean).join(' '), msg = String(o.message || '').trim();
    return 'ScanAutomax — Échange ' + (o.id || 'E…') + ' : ' + nomCie(o.deCompagnie) + ' (' + (o.parNom || '') + ') demande ' + (veh || '…') + '.' + (msg ? ' ' + msg.slice(0, 160) + (msg.length > 160 ? '…' : '') + '.' : '') + ' Répondez OUI ' + (o.id || 'E…') + ' pour accepter ou NON ' + (o.id || 'E…') + ' pour refuser.';
  }
  VueNeufs.prototype.rendreEchanges = function () {
    this.ech = this.ech || { q: '', marque: '', cote: '', ouvert: '' };
    var self = this, e = this.echanges, c = this.compagnie;
    AMX.vider(this.elEchanges);
    if (!this.donnees) return;
    var liste = ((e && e.echanges) || []).filter(function (o) { return !c || o.deCompagnie === c || o.aCompagnie === c; });
    if (!AMX.neufs.echangesOfferts(c)) return;
    var attente = liste.filter(function (o) { return o.statut === 'en_attente'; }), aMoi = attente.filter(function (o) { return o.peutRepondre; });
    var btnDemander = e && e.peutDemander ? h('button.btn.primaire.petit.neufs-echange-nouvelle', { type: 'button', html: I.texto + '<span>Demander un échange…</span>', onclick: function () { self.demanderEchange(null); } }) : null;
    var btnRafraichir = h('button.btn.petit', { type: 'button', html: I.rafraichir + '<span>Rafraîchir</span>', onclick: function () { btnRafraichir.classList.add('occupe'); self.chargerEchanges().then(function () { btnRafraichir.classList.remove('occupe'); }); } });
    var rangee = function (o) {
      var actions = [];
      if (o.peutRepondre) { actions.push(h('button.btn.petit.primaire.neufs-ech-oui', { type: 'button', text: 'Accepter', onclick: function () { self.repondreEchange(o, 'oui'); } })); actions.push(h('button.btn.petit.neufs-ech-non', { type: 'button', text: 'Refuser', onclick: function () { self.repondreEchange(o, 'non'); } })); }
      if (o.peutAnnuler) actions.push(h('button.btn.petit.fantome.neufs-ech-annuler', { type: 'button', text: 'Annuler', onclick: function () { self.repondreEchange(o, 'annuler'); } }));
      var dest = (o.destinataires || []).map(function (d) { return d.nom + (d.ok ? '' : ' (texto non parti)'); }).join(', ');
      var reponse = o.statut === 'en_attente' ? (dest ? 'Texto envoyé à ' + dest : '—') : ((o.reponduPar ? o.reponduPar : '') + (o.repondu ? ' · ' + AMX.fmtDate(o.repondu, true) : '') + (o.reponse ? ' — « ' + o.reponse + ' »' : '') + (o.note && o.statut === 'annule' ? ' — ' + o.note : ''));
      var veh = this_veh(o);
      var tr = h('tr' + (o.statut === 'en_attente' ? '.neufs-ech-attente' : ''), { 'data-id': o.id }, [
        h('td', [h('b', { text: o.id }), h('div.doux.petit', { text: AMX.fmtDate(o.cree, true) })]),
        h('td', [h('div', { text: o.deNom || nomCie(o.deCompagnie) }), h('div.doux.petit', { text: o.parNom || o.par })]),
        h('td', { text: o.aNom || nomCie(o.aCompagnie) }),
        h('td.vehicule', [h('div.nom', { text: o.modele || '—' }), h('div.vin', { text: (o.stock ? '# ' + o.stock : '') + (o.vin ? (o.stock ? ' · ' : '') + o.vin : '') })]),
        h('td.msg', { text: o.message || '' }),
        h('td', [h('span.neufs-ech-chip.' + o.statut, { text: o.statutLibelle || o.statut })]),
        h('td.msg', { text: reponse }),
        h('td', actions.length ? actions : [h('span.doux', '—')])
      ]);
      if (veh) { tr.querySelector('td.vehicule').style.cursor = 'pointer'; tr.querySelector('td.vehicule').title = 'Ouvrir la fiche'; tr.querySelector('td.vehicule').addEventListener('click', function () { self.ouvrir(veh); }); }
      return tr;
    };
    function this_veh(o) { if (!o.vin) return null; return (self.donnees.vehicules || []).filter(function (v) { return v.compagnie === o.aCompagnie && v.vin === o.vin; })[0] || null; }
    var ilYA = function (d) { var j = Math.floor((Date.now() - new Date(d).getTime()) / 86400000); return !isFinite(j) ? '' : (j < 1 ? 'aujourd\'hui' : 'depuis ' + j + ' jour' + (j > 1 ? 's' : '')); };
    var carte = function (o) {   /* une demande en attente : une phrase et ses boutons */
      var veh = this_veh(o), actions = [];
      if (o.peutRepondre) actions.push(h('button.btn.primaire.neufs-ech-oui', { type: 'button', text: 'Accepter', onclick: function () { self.repondreEchange(o, 'oui'); } }), h('button.btn.neufs-ech-non', { type: 'button', text: 'Refuser', onclick: function () { self.repondreEchange(o, 'non'); } }));
      if (o.peutAnnuler) actions.push(h('button.btn.fantome.neufs-ech-annuler', { type: 'button', text: 'Annuler', onclick: function () { self.repondreEchange(o, 'annuler'); } }));
      return h('div.ech-demande', { 'data-id': o.id }, [h('div', [h('b', { text: courtCie(o.deCompagnie) + ' demande à ' + courtCie(o.aCompagnie) + ' : ' + (o.modele || 'véhicule à préciser') }),
        h('small', { text: [o.id, o.stock ? '#' + o.stock : '', o.parNom || o.par, ilYA(o.cree), o.message ? '« ' + o.message + ' »' : ''].filter(Boolean).join(' · ') })]),
        h('div.ech-gestes', (veh ? [h('button.btn', { type: 'button', text: 'Fiche', onclick: function () { self.ouvrir(veh); } })] : []).concat(actions))]);
    };
    var avis = [
      e && e.indisponible ? h('p.neufs-absent-dms', { text: 'Les demandes d\'échange ne sont pas disponibles : ' + e.indisponible }) : null,
      e && !e.indisponible && !e.textosActifs ? h('p.neufs-absent-dms', { text: 'Les textos ne sont pas activés (Outils › Comptes et droits › Alertes aux directeurs (textos) : compte Infobip) : les demandes seront enregistrées mais aucun texto ne partira.' }) : null,
      e && !e.indisponible && e.textosActifs && e.lectureInstallee === false && AMX.estAdmin() ? h('p.doux.petit', { style: { margin: '8px 0 0' }, text: 'Les réponses par texto ne sont pas encore lues automatiquement : Outils › Comptes et droits › Réponses par texto › Installer la lecture (toutes les minutes).' }) : null
    ];
    var passees = liste.filter(function (o) { return o.statut !== 'en_attente'; });
    cssEchanges();
    this.elEchanges.appendChild(h('div.ech-page', [
      h('div.ech-tete', [h('div', [h('h2', 'Échanges entre Ste-Marie et Hawkesbury'), h('p', { text: 'Touchez un modèle pour voir les véhicules, puis « Demander ». L\'autre concession reçoit un texto et répond OUI ou NON.' })]), h('div.ech-gestes', [btnRafraichir, btnDemander])])].concat(avis, [
      attente.length ? h('div.ech-bloc', [h('h3', { text: 'En attente (' + attente.length + ')' + (aMoi.length ? ' — ' + aMoi.length + ' à répondre' : '') })].concat(attente.map(carte))) : null,
      this.vueEnsembleEchanges(),
      passees.length ? h('details.ech-bloc.ech-passees', { open: this.ech.passees || null, ontoggle: function (ev) { self.ech.passees = ev.target.open; } }, [h('summary', { text: 'Demandes passées (' + passees.length + ')' }), h('div.neufs-table.neufs-echanges', [h('table.tableau', [h('thead', [h('tr', ['#', 'Demandé par', 'À', 'Véhicule', 'Message', 'Statut', 'Réponse / textos', ''].map(function (x) { return h('th', x); }))]), h('tbody', passees.slice(0, 200).map(rangee))])])]) : null
    ])));
  };
  function courtCie(c) { return { STM: 'Ste-Marie', HAWKS: 'Hawkesbury' }[c] || nomCie(c); }
  function cssEchanges() {
    if (document.getElementById('css-ech')) return;
    document.head.appendChild(h('style', { id: 'css-ech', text: [
      '.ech-tete { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; } .ech-tete h2 { margin: 0; font-size: 21px; } .ech-tete p { margin: 4px 0 0; font-size: 15px; color: #4B5563; }',
      '.ech-gestes { display: flex; flex-wrap: wrap; gap: 8px; flex: none; }',
      '.ech-bloc { background: #fff; border-radius: 16px; padding: 16px 20px; margin-bottom: 14px; } .ech-bloc h3 { margin: 0 0 4px; font-size: 17px; font-weight: 700; text-transform: none; letter-spacing: 0; color: var(--encre); border: 0; padding: 0; } .ech-passees summary { cursor: pointer; font-size: 16px; font-weight: 600; } .ech-passees .neufs-echanges { margin-top: 12px; }',
      '.ech-demande { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 12px 0; border-top: 1px solid #EDF0F3; } .ech-demande b { font-size: 16px; } .ech-demande small { display: block; font-size: 14px; color: #4B5563; margin-top: 2px; }',
      '.ech-barre { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0 12px; } .ech-barre .btn { height: 44px; } .ech-barre .saisie { height: 44px; font-size: 15px; width: auto; } .ech-barre input.saisie { flex: 1 1 220px; min-width: 0; }',
      '.ech-cadre { overflow-x: auto; margin: 0 -20px; } .ech-cadre .ech-table { width: 100%; border-collapse: collapse; font-size: 16px; font-variant-numeric: tabular-nums; }',
      '.ech-cadre .ech-table th, .ech-cadre .ech-table td { height: 46px; padding: 0 14px; vertical-align: middle; text-align: right; border-bottom: 1px solid #EDF0F3; } .ech-cadre .ech-table th:first-child { text-align: left; padding-left: 20px; } .ech-cadre .ech-table th:last-child, .ech-cadre .ech-table td.piste { text-align: left; }',
      '.ech-cadre .ech-table thead th { height: 34px; font-size: 14px; font-weight: 600; color: #4B5563; } .ech-cadre .ech-table thead tr:first-child th { font-size: 15px; font-weight: 700; color: var(--encre); border-bottom: 0; text-align: center; } .ech-cadre .ech-table .g { border-left: 1px solid #D5DBE1; }',
      '.ech-cadre .ech-table tr.marque td { height: 36px; text-align: left; padding-left: 20px; background: #F4F6F8; font-size: 14px; font-weight: 700; color: #4B5563; } .ech-cadre .ech-table tr.modele { cursor: pointer; } .ech-cadre .ech-table tr.modele:hover { background: #F8FAFB; }',
      '.ech-cadre .ech-table tr.modele th button { border: 0; background: none; font: inherit; font-weight: 600; color: inherit; cursor: pointer; padding: 8px 0; text-align: left; } .ech-cadre .ech-table .n { font-weight: 700; } .ech-cadre .ech-table .zero { color: #9AA5B1; font-weight: 400; } .ech-cadre .ech-table td.piste { font-size: 14px; color: #4B5563; } .ech-cadre .ech-table tfoot th, .ech-cadre .ech-table tfoot td { font-weight: 700; border-bottom: 0; }',
      '.ech-cadre .ech-table td.ouvert { height: auto; padding: 4px 20px 16px; background: #F8FAFB; text-align: left; } .ech-cotes { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; } .ech-cotes h4 { margin: 10px 0 4px; font-size: 14px; }',
      '.ech-veh.demo { background: #F5F0FF; box-shadow: inset 4px 0 0 #6D28D9; padding-left: 12px; padding-right: 8px; }',
      '.ech-veh { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid #E3E8ED; } .ech-veh button.nom { border: 0; background: none; padding: 0; font: inherit; font-size: 15px; font-weight: 600; text-align: left; cursor: pointer; color: inherit; } .ech-veh small { display: block; font-size: 14px; color: #4B5563; }  .ech-veh .deja { font-size: 14px; color: #955F10; font-weight: 600; white-space: nowrap; }',
      '@media (max-width: 760px) { .ech-tete, .ech-demande { flex-direction: column; align-items: stretch; } .ech-cotes { grid-template-columns: 1fr; gap: 6px; } .ech-cadre .ech-table .r, .ech-cadre .ech-table .piste, .ech-cadre .ech-table thead tr th.g:last-child { display: none; } .ech-cadre .ech-table th, .ech-cadre .ech-table td { padding: 0 6px; font-size: 14px; } .ech-cadre .ech-table .neufs-demo { margin-right: 0; } }'
    ].join('\n') }));
  }
  /* 25 déc. (Maxime : « rendre le tableau des échanges entre dealer GM simple à utiliser en ayant une vue d'ensemble ») : chaque modèle
     sur une ligne, les disponibles des deux concessions côte à côte ; la ligne s'ouvre sur les véhicules, avec « Demander ». L'inventaire
     est celui de la liste (DMS s'il y en a un), plus ce que le portail GM a en transit, sans la flotte. */
  VueNeufs.prototype.vueEnsembleEchanges = function () {
    var self = this, e = this.ech = this.ech || { q: '', marque: '', cote: '', ouvert: '' }, def = AMX.neufs.originesDefaut();
    var stock = (this.donnees.vehicules || []).filter(function (v) { return v.enStock && cieEchange(v.compagnie) && (origineDe(v) === def[v.compagnie] || routePortail(v)) && !estFlotte(v) && (estDisponible(v) || demoAVendre(v)) && !estEchange(v); });
    var connu = {}; stock.forEach(function (v) { connu[v.compagnie] = true; });
    var marques = {}; stock.forEach(function (v) { marques[familleDe(v).marque] = true; });
    var demandes = {}; ((this.echanges && this.echanges.echanges) || []).forEach(function (o) { if (o.statut === 'en_attente' && o.vin) demandes[o.aCompagnie + '|' + o.vin] = o.id; });
    var cadre = h('div.ech-cadre');
    var veh = function (v) {
      var id = demandes[v.compagnie + '|' + v.vin], geste = id ? h('span.deja', { text: 'Demandé ' + id }) : (self.peutDemanderEchange(v) ? h('button.btn.petit', { type: 'button', text: 'Demander', onclick: function () { self.demanderEchange(v); } }) : null);
      return h('div.ech-veh' + (demoAVendre(v) ? '.demo' : ''), [h('div', [puceDemo(v), h('button.nom', { type: 'button', text: nomCourt(v), title: 'Ouvrir la fiche', onclick: function () { self.ouvrir(v); } }), h('small', { text: [couleurCourte(v.couleur), v.stock ? '#' + v.stock : '', estEnRoute(v) ? 'en route' : ''].filter(Boolean).join(' · ') })]), geste]);
    };
    var titreCote = function (c, l) { var nd = l.filter(demoAVendre).length, n = l.length - nd; return courtCie(c) + ' — ' + n + ' disponible' + (n > 1 ? 's' : '') + (nd ? ' · ' + nd + ' démo' + (nd > 1 ? 's' : '') : ''); };
    var btnTout = h('button.btn', { type: 'button', onclick: function () { e.tout = !e.tout; e.ouvert = ''; majTout(); dessiner(); } });
    var majTout = function () { btnTout.textContent = e.tout ? 'Tout fermer' : 'Voir tous les véhicules'; btnTout.setAttribute('aria-pressed', e.tout ? 'true' : 'false'); };
    majTout();
    var dessiner = function () {
      AMX.vider(cadre);
      var mots = AMX.motsCherches(e.q);
      var garde = stock.filter(function (v) { var f = familleDe(v); return (!e.marque || f.marque === e.marque) && AMX.correspond([f.marque, f.nom, nomCourt(v), v.couleur, v.stock, v.vin, v.modelNum], mots); });
      var de = function (l, c) { return l.filter(function (v) { return v.compagnie === c; }); }, corps = h('tbody'), derniere = null, montres = [];
      parFamille(garde).forEach(function (g) {
        var cotes = CIES_ECHANGES.map(function (c) { return de(g.v, c); }), n = cotes.map(function (l) { return l.length; });
        var seul = n[0] && !n[1] ? 0 : (n[1] && !n[0] ? 1 : -1), deux = connu.STM && connu.HAWKS;
        if (e.cote === 'seul' && seul < 0) return;
        if (e.cote === 'demo' && !g.v.some(demoAVendre)) return;
        montres = montres.concat(g.v);
        if (g.groupe !== derniere) { derniere = g.groupe; corps.appendChild(h('tr.marque', [h('td', { colspan: 8, text: g.groupe || 'Autre' })])); }
        var cle = g.marque + '|' + g.nom, ouvert = !!e.tout || e.ouvert === cle;
        var basculer = function () { e.ouvert = ouvert ? '' : cle; if (e.tout) { e.tout = false; majTout(); } dessiner(); };
        var cellules = [];
        cotes.forEach(function (l, i) {
          var inconnu = !connu[CIES_ECHANGES[i]], demos = l.filter(demoAVendre).length, neufs = l.length - demos, route = l.filter(function (v) { return estEnRoute(v) && !demoAVendre(v); }).length;
          cellules.push(h('td.n.g' + (neufs ? '' : '.zero'), { text: inconnu ? '—' : AMX.fmtNombre(neufs) }), h('td.r' + (route ? '' : '.zero'), { text: route || '·' }), h('td.d' + (demos ? '' : '.zero'), demos ? [h('span.neufs-demo', { text: AMX.fmtNombre(demos) })] : '·'));
        });
        corps.appendChild(h('tr.modele', { onclick: basculer }, [h('th', { scope: 'row' }, [h('button', { type: 'button', 'aria-expanded': ouvert ? 'true' : 'false', text: (ouvert ? '▾ ' : '▸ ') + g.nom, onclick: function (ev) { ev.stopPropagation(); basculer(); } })])].concat(cellules, [h('td.piste.g', { text: deux && seul >= 0 ? 'Seulement à ' + courtCie(CIES_ECHANGES[seul]) : '' })])));
        if (ouvert) corps.appendChild(h('tr', [h('td.ouvert', { colspan: 8 }, [h('div.ech-cotes', cotes.map(function (l, i) {
          var c = CIES_ECHANGES[i];
          return h('div', [h('h4', { text: titreCote(c, l) })].concat(l.length ? l.slice().sort(function (a, b) { return (demoAVendre(a) ? 1 : 0) - (demoAVendre(b) ? 1 : 0) || nomCourt(a).localeCompare(nomCourt(b), 'fr', { numeric: true }) || String(a.stock || '').localeCompare(String(b.stock || '')); }).map(veh) : [h('small.doux', { text: connu[c] ? 'Aucun' : 'Inventaire non visible avec votre compte' })]));
        }))])]));
      });
      if (!montres.length) { cadre.appendChild(h('div.neufs-vide', { text: stock.length ? 'Aucun modèle ne correspond.' : 'Aucun neuf disponible à comparer.' })); return; }
      var tot = []; CIES_ECHANGES.forEach(function (c) { var l = de(montres, c); var nd = l.filter(demoAVendre).length; tot.push(h('td.g', { text: connu[c] ? AMX.fmtNombre(l.length - nd) : '—' }), h('td.r', { text: AMX.fmtNombre(l.filter(function (v) { return estEnRoute(v) && !demoAVendre(v); }).length) }), h('td.d', { text: AMX.fmtNombre(nd) })); });
      cadre.appendChild(h('table.ech-table', [h('thead', [h('tr', [h('th')].concat(CIES_ECHANGES.map(function (c) { return h('th.g', { colspan: window.innerWidth <= 760 ? 2 : 3, scope: 'colgroup', text: courtCie(c) }); }), [h('th.g')])),
        h('tr', [h('th', { scope: 'col', text: 'Modèle' })].concat(CIES_ECHANGES.reduce(function (l) { return l.concat([h('th.g', { scope: 'col', text: window.innerWidth <= 760 ? 'Dispo' : 'Disponibles' }), h('th.r', { scope: 'col', text: 'En route' }), h('th.d', { scope: 'col', text: 'Démos' })]); }, []), [h('th.g', { scope: 'col', text: 'À remarquer' })]))]), corps,
        h('tfoot', [h('tr', [h('th', { scope: 'row', text: 'Total' })].concat(tot, [h('td.piste.g')]))])]));
    };
    var champ = h('input.saisie', { type: 'search', value: e.q, placeholder: 'Modèle, version, couleur, # stock…', 'aria-label': 'Chercher un véhicule à échanger', autocomplete: 'off', oninput: AMX.debounce(function (ev) { e.q = ev.target.value; dessiner(); }, 120) });
    var choix = function (nom, valeurs, cle) { return h('select.saisie', { 'aria-label': nom, onchange: function (ev) { e[cle] = ev.target.value; dessiner(); } }, valeurs.map(function (x) { return h('option', { value: x[0], text: x[1], selected: e[cle] === x[0] || null }); })); };
    dessiner();
    return h('div.ech-bloc', [h('h3', 'Vue d\'ensemble des neufs disponibles'), h('small.doux', { text: 'Au détail, en route compris (DMS et portail GM). Les démos sont comptés à part. Sans les vendus ni la flotte.' }), h('div.ech-barre', [champ, choix('Marque', [['', 'Toutes les marques']].concat(Object.keys(marques).sort().map(function (m) { return [m, m]; })), 'marque'), choix('Modèles à montrer', [['', 'Tous les modèles'], ['seul', 'Dans une seule concession'], ['demo', 'Avec des démos']], 'cote'), btnTout]), cadre]);
  };
  /* Formulaire de demande : concession demandeuse, concession qui a le véhicule, véhicule (fiche) ou modèle recherché, message, aperçu du texto. */
  VueNeufs.prototype.demanderEchange = function (v) {
    var self = this, e = this.echanges || {};
    var codesDe = this.concessionsDemandeuses(v ? v.compagnie : ''), tous = CIES_ECHANGES.slice();
    if (!codesDe.length) { AMX.toast('Aucune concession au nom de laquelle demander.', 'attention'); return; }
    var maCie = AMX.maConcession ? AMX.maConcession() : '';
    var deDefaut = (maCie && codesDe.indexOf(maCie) >= 0) ? maCie : ((this.compagnie && codesDe.indexOf(this.compagnie) >= 0 && (!v || this.compagnie !== v.compagnie)) ? this.compagnie : codesDe[0]);
    var aDefaut = v ? v.compagnie : (tous.filter(function (x) { return x !== deDefaut; })[0] || '');
    var selDe = h('select.saisie.ech-de', { 'aria-label': 'Concession demandeuse' }, codesDe.map(function (x) { return h('option', { value: x, selected: x === deDefaut || null, text: nomCie(x) }); }));
    var selA = h('select.saisie.ech-a', { 'aria-label': 'Concession qui a le véhicule', disabled: !!v || null }, tous.map(function (x) { return h('option', { value: x, selected: x === aDefaut || null, text: nomCie(x) }); }));
    var modele = h('input.saisie.ech-modele', { type: 'text', maxlength: '80', placeholder: 'Ex. : Silverado 1500 LT 2026, noir, 5.3L', autocomplete: 'off' });
    var vin = h('input.saisie.ech-vin', { type: 'text', maxlength: '17', placeholder: 'NIV (facultatif, 17 caractères)', autocomplete: 'off', style: { textTransform: 'uppercase' } });
    var message = h('input.saisie.ech-message', { type: 'text', maxlength: '300', placeholder: 'Ex. : client prêt à signer, livraison vendredi (facultatif)', autocomplete: 'off' });
    var apercu = h('div.neufs-ech-texto');
    var lire = function () { return { compagnie: selDe.value, aCompagnie: selA.value, vin: v ? v.vin : vin.value.trim().toUpperCase(), modele: v ? '' : modele.value.trim(), message: message.value.trim() }; };
    var rendre = function () {
      var o = lire();
      Array.prototype.forEach.call(selA.options, function (op) { op.disabled = op.value === o.compagnie; });
      if (selA.value === o.compagnie) { var autre = tous.filter(function (x) { return x !== o.compagnie; })[0]; if (autre) selA.value = autre; o = lire(); }
      apercu.textContent = 'Texto aux responsables de ' + nomCie(o.aCompagnie) + ' :\n' + textoEchange({ id: '', deCompagnie: o.compagnie, parNom: AMX.session.nom || AMX.session.courriel, modele: v ? nomVehicule(v) + (v.couleur ? ' ' + v.couleur : '') : o.modele, stock: v ? v.stock : '', vin: o.vin, message: o.message });
    };
    [selDe, selA, modele, vin, message].forEach(function (el) { el.addEventListener('input', rendre); el.addEventListener('change', rendre); });
    var corps = h('div.neufs-ech-form', [
      h('label', 'Concession qui demande'), selDe,
      h('label', 'Concession qui a le véhicule'), selA,
      h('label', 'Véhicule demandé'),
      v ? h('div.neufs-ech-veh', [h('b', { text: nomVehicule(v) + (v.couleur ? ' · ' + v.couleur : '') }), h('div.doux.petit', { text: (v.stock ? '# ' + v.stock + ' · ' : '') + v.vin + ' · ' + nomCie(v.compagnie) })]) : h('div.grille', [modele, vin]),
      h('label', 'Message (facultatif)'), message,
      apercu,
      e.textosActifs === false ? h('p.neufs-absent-dms', { style: { marginTop: '10px' }, text: 'Les textos ne sont pas activés : la demande sera enregistrée mais aucun texto ne partira.' }) : h('p.doux.petit', { style: { margin: '10px 0 0' }, text: 'Les responsables de la concession répondent OUI ou NON au texto (avec le numéro E…) : un OUI marque le véhicule « Échangé » à ' + nomCie(deDefaut) + ' et vous prévient par texto et courriel.' })
    ]);
    rendre();
    AMX.modale({ titre: 'Demande d\'échange par texto', corps: corps, large: true, boutons: [
      { texte: 'Annuler', action: function (fermer) { fermer(); } },
      { texte: 'Envoyer le texto', classe: 'primaire neufs-ech-envoyer', action: function () {
        var o = lire();
        if (!v && !o.modele && !o.vin) { AMX.toast('Indiquez le véhicule demandé (modèle recherché ou NIV).', 'attention'); return false; }
        if (o.vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(o.vin)) { AMX.toast('NIV invalide (17 caractères).', 'attention'); return false; }
        return AMX.post(Object.assign({ action: 'echangeCreer' }, o)).then(function (r) {
          if (r && r.refuse) throw new Error(r.erreur || 'Refusé.');
          if (!r || (!r.ok && !r.echange)) throw new Error((r && r.erreur) || 'Réponse inattendue.');
          AMX.toast(r.ok ? 'Demande ' + r.echange.id + ' envoyée par texto à ' + r.envoyes + ' responsable' + (r.envoyes > 1 ? 's' : '') + ' de ' + nomCie(o.aCompagnie) : 'Demande ' + r.echange.id + ' enregistrée — ' + (r.erreur || 'aucun texto parti'), r.ok ? 'ok' : 'attention');
          return self.chargerEchanges().then(function () { self.montrer('echanges', { defiler: true }); return true; });
        }).catch(function (err) { AMX.toast('Demande impossible — ' + AMX.erreurTexte(err), 'erreur'); return false; });
      } }
    ] });
  };
  /* Répondre depuis le site (oui / non) ou annuler sa demande. Un OUI recharge les neufs (le véhicule passe « Échangé »). */
  VueNeufs.prototype.repondreEchange = function (o, reponse) {
    var self = this;
    var note = h('input.saisie.ech-note', { type: 'text', maxlength: '200', placeholder: reponse === 'oui' ? 'Ex. : transfert mardi (facultatif)' : (reponse === 'non' ? 'Ex. : déjà vendu (facultatif)' : 'Raison (facultatif)'), autocomplete: 'off' });
    var titres = { oui: 'Accepter l\'échange ' + o.id + ' ?', non: 'Refuser l\'échange ' + o.id + ' ?', annuler: 'Annuler la demande ' + o.id + ' ?' };
    var textes = { oui: (o.vin ? o.modele + (o.stock ? ' # ' + o.stock : '') + ' sera marqué « Échangé » à ' + (o.deNom || nomCie(o.deCompagnie)) + ' et ' : 'La demande sera acceptée et ') + (o.parNom || o.par) + ' sera prévenu par texto et courriel.', non: (o.parNom || o.par) + ' sera prévenu du refus par texto et courriel.', annuler: 'La demande ne pourra plus être acceptée ; les responsables de ' + (o.aNom || nomCie(o.aCompagnie)) + ' qui répondraient par texto seront avisés qu\'elle est annulée.' };
    var corps = h('div', [h('p', { style: { margin: '0 0 10px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: textes[reponse] }), note]);
    return AMX.confirmer(titres[reponse], corps, { ok: { oui: 'Accepter', non: 'Refuser', annuler: 'Annuler la demande' }[reponse], danger: reponse !== 'oui' }).then(function (ok) {
      if (!ok) return;
      return AMX.post({ action: 'echangeRepondre', id: o.id, reponse: reponse, note: note.value.trim() }).then(function (r) {
        AMX.verifier(r, 'Réponse refusée.');
        AMX.toast('Échange ' + o.id + ' ' + ({ oui: 'accepté', non: 'refusé', annuler: 'annulé' }[reponse]) + (r.marque ? ' — véhicule marqué « Échangé »' : ''), 'ok');
        if (r.marque) { AMX.neufs.vider(); return self.charger(true); }
        return self.chargerEchanges();
      }).catch(function (e) { AMX.toast('Échec — ' + AMX.erreurTexte(e), 'erreur'); });
    });
  };

  /* Exclusions permanentes (Maxime, 7 oct. : « enlever de manière permanente les 4 unités de VW vieilles »).
     Un NIV retiré du suivi disparaît des feuilles et le feed du DMS ne le ramène plus (Neufs.gs, propriété NEUFS_EXCLUS).
     Réservé aux administrateurs : bouton « Retirer du suivi » dans la fiche, liste des exclus sous le tableau avec « Réinclure ». */
  VueNeufs.prototype.exclure = function (v) {
    var self = this;
    var raison = h('input.saisie', { type: 'text', placeholder: 'Raison (ex. : fantôme au DMS, vendu hors feed)', autocomplete: 'off' });
    var corps = h('div', [
      h('p', { style: { margin: '0 0 10px', color: 'var(--encre-2)', lineHeight: '1.5' }, text: nomVehicule(v) + (v.stock ? ' — # ' + v.stock : '') + ' (' + v.vin + ') sera retiré du suivi des neufs pour de bon : il disparaît des listes et des mouvements, et le feed quotidien du DMS ne le ramènera plus. Un administrateur peut le réinclure plus tard.' }),
      raison
    ]);
    return AMX.confirmer('Retirer du suivi des neufs ?', corps, { ok: 'Retirer pour de bon', danger: true }).then(function (ok) {
      if (!ok) return;
      return AMX.post({ action: 'neufsExclure', vin: v.vin, raison: raison.value.trim() || 'Retiré du suivi' }).then(function (d) {
        AMX.verifier(d, 'Retrait refusé');
        AMX.toast(nomVehicule(v) + ' retiré du suivi des neufs', 'ok');
        AMX.neufs.vider();
        return self.charger(true);
      }).catch(function (e) { AMX.toast('Échec — ' + AMX.erreurTexte(e), 'erreur'); });
    });
  };
  VueNeufs.prototype.reinclure = function (x) {
    var self = this;
    return AMX.confirmer('Réinclure ce véhicule ?', (x.modele || x.vin) + ' reviendra dans le suivi au prochain feed du DMS (comme une arrivée).', { ok: 'Réinclure' }).then(function (ok) {
      if (!ok) return;
      return AMX.post({ action: 'neufsReinclure', vin: x.vin }).then(function (d) {
        AMX.verifier(d, 'Réinclusion refusée');
        AMX.toast((x.modele || x.vin) + ' réinclus — il reviendra au prochain feed', 'ok');
        AMX.neufs.vider();
        return self.charger(true);
      }).catch(function (e) { AMX.toast('Échec — ' + AMX.erreurTexte(e), 'erreur'); });
    });
  };
  VueNeufs.prototype.rendreExclus = function () {
    var self = this, d = this.donnees || {};
    AMX.vider(this.elExclus);
    if (!d.gererExclus || !(d.exclus || []).length) return;
    var liste = (d.exclus || []).filter(function (x) { return !self.compagnie || !x.compagnie || x.compagnie === self.compagnie; });
    if (!liste.length) return;
    var det = h('details', [h('summary', { text: liste.length + ' véhicule' + (liste.length > 1 ? 's' : '') + ' retiré' + (liste.length > 1 ? 's' : '') + ' du suivi pour de bon' })]);
    det.appendChild(h('ul', liste.map(function (x) {
      return h('li', [
        h('span.mono', { text: x.vin }), ' ', h('span', { text: (x.compagnie ? nomCie(x.compagnie) + ' · ' : '') + (x.modele || '') + (x.stock ? ' # ' + x.stock : '') }),
        x.raison ? h('span.doux', { text: ' — ' + x.raison }) : null, x.le ? h('span.doux.petit', { text: ' (' + AMX.fmtDate(x.le) + (x.par ? ', ' + x.par : '') + ')' }) : null,
        ' ', h('button.btn.petit', { type: 'button', text: 'Réinclure', onclick: function () { self.reinclure(x); } })
      ]);
    })));
    this.elExclus.appendChild(det);
  };

  /* Données du portail du constructeur (?constructeur=1) pour la concession choisie : ventes déclarées (RDR), commandes, états. */
  VueNeufs.prototype.portailVisible = function () {
    var p = this.portail || {}, c = this.compagnie;
    var self = this;
    var filtre = function (l, flotte, marque) { return (l || []).filter(function (x) { return (!c || x.compagnie === c) && self.garde(flotte(x)) && (!self.marque || marque(x) === self.marque); }); };
    var visibles = AMX.codesPour('inventaire') || [];
    var cies = c ? [c] : Object.keys(PORTAILS).filter(function (x) { return visibles.indexOf(x) >= 0; }), etats = p.etats || {}, tableaux = {};
    var lus = cies.filter(function (x) { return etats[x] && etats[x].le; });
    cies.forEach(function (x) { if (p.tableaux && p.tableaux[x]) tableaux[x] = p.tableaux[x]; });
    var neuves = (p.ventes || []).filter(venteNeuve), usagees = (p.ventes || []).filter(function (v) { return !venteNeuve(v) && (!c || v.compagnie === c); });
    var commandes = filtre(p.commandes, commandeFlotte, marqueCommande), autresAnnees = {}, anneeMin = new Date().getFullYear();
    // Maxime (12 oct.) : « je vois des commandes 2023 chez Hawks, faut enlever ça » : les années-modèle plus vieilles que l'année
    // civile en cours (vieilles commandes jamais fermées dans le carnet du constructeur) sont masquées ; un clic les ramène.
    if (!this.commandesToutesAnnees) commandes = commandes.filter(function (x) { var a = Number(x.annee) || 0; if (!a || a >= anneeMin) return true; var k = String(x.annee); autresAnnees[k] = (autresAnnees[k] || 0) + (x.n || 0); return false; });
    return { ventes: filtre(neuves, venteFlotte, function (v) { return nomMarque(v.marque); }), ventesUsagees: usagees, commandes: commandes, autresAnnees: autresAnnees, anneeMin: anneeMin, etats: etats, tableaux: tableaux, lus: lus, cies: cies, montants: !!p.montants, factures: p.factures || {} };
  };
  /* (11 oct.) Tableau du constructeur — portail RDR BMW : objectifs (mois et cumul), crédits, RDR à compléter, occasions déclarées. */
  VueNeufs.prototype.rendreTableau = function (pv) {
    var self = this, cies = Object.keys(pv.tableaux || {});
    if (!cies.length) return null;
    var cie = cies[0], t = pv.tableaux[cie], o = t.objectifs || {}, cr = t.credits || {}, aFaire = t.aFaire || [];
    var fmtObj = function (x) { return x && x.objectif ? AMX.fmtNombre(x.reel || 0) + ' / ' + AMX.fmtNombre(x.objectif) : (x && x.reel !== null && x.reel !== undefined ? AMX.fmtNombre(x.reel) : '—'); };
    var pct = function (x) { return x && x.objectif ? Math.round(100 * (x.reel || 0) / x.objectif) : null; };
    var couleur = function (x) { var p = pct(x); return p === null ? 'gris' : (p >= 100 ? 'vert' : (p >= 85 ? 'ambre' : 'rouge')); };
    var moisLib = o.periode ? libMois(o.periode) : 'mois en cours';
    var carte = function (cls, nom, n, bas, action) { var b = h('button.neufs-carte.' + cls, { type: 'button' }, [h('div.nom', { text: nom }), h('div.n', { text: n }), bas ? h('div.bas', { text: bas }) : null]); if (action) b.addEventListener('click', action); return b; };
    var tuiles = h('div.neufs-cartes', { style: { marginBottom: '0' } });
    var m = o.mois || {}, cu = o.cumul || {};
    if (m.neufs) tuiles.appendChild(carte(couleur(m.neufs), 'Neufs + démos — ' + moisLib, fmtObj(m.neufs), (pct(m.neufs) !== null ? pct(m.neufs) + ' % de l\'objectif' : 'pas d\'objectif') + (m.neufs.vsAnDernier !== null && m.neufs.vsAnDernier !== undefined ? ' · ' + m.neufs.vsAnDernier + ' % de l\'an dernier' : '')));
    if (m.usages) tuiles.appendChild(carte(couleur(m.usages), 'Occasions — ' + moisLib, fmtObj(m.usages), (pct(m.usages) !== null ? pct(m.usages) + ' % de l\'objectif' : 'pas d\'objectif') + (m.usages.vsAnDernier ? ' · ' + m.usages.vsAnDernier + ' % de l\'an dernier' : '')));
    if (cu.neufs) tuiles.appendChild(carte(couleur(cu.neufs), 'Neufs + démos — cumul ' + (o.annee || ''), fmtObj(cu.neufs), pct(cu.neufs) !== null ? pct(cu.neufs) + ' % de l\'objectif annuel' : 'pas d\'objectif'));
    if (cu.usages) tuiles.appendChild(carte(couleur(cu.usages), 'Occasions — cumul ' + (o.annee || ''), fmtObj(cu.usages), pct(cu.usages) !== null ? pct(cu.usages) + ' % de l\'objectif annuel' : 'pas d\'objectif'));
    var tot = cr.total || {};
    if (cr.total) tuiles.appendChild(carte(tot.attente ? 'ambre' : 'vert', 'Crédits ' + nomMarque(cie) + ' approuvés', AMX.fmtArgent(tot.approuve || 0, 0), 'depuis ' + (cr.depuis || '—') + ' · en attente ' + AMX.fmtArgent(tot.attente || 0, 0) + (tot.refuse ? ' · refusés ' + AMX.fmtArgent(tot.refuse, 0) : '')));
    var parType = {}; aFaire.forEach(function (l) { var k = RDR_TYPES_BMW[l.type] || l.type || '—'; parType[k] = (parType[k] || 0) + 1; });
    tuiles.appendChild(carte(aFaire.length ? 'rouge' : 'vert', 'RDR à compléter', AMX.fmtNombre(aFaire.length), aFaire.length ? Object.keys(parType).map(function (k) { return k + ' ' + parType[k]; }).join(' · ') : 'rien en suspens sur le portail'));
    var usag = pv.ventesUsagees.filter(function (v) { return String(v.dateVente) >= debut12Mois(); }), parU = {}; usag.forEach(function (v) { var k = RDR_TYPES_BMW[v.typeCode] || v.typeVente || '—'; parU[k] = (parU[k] || 0) + 1; });
    if (usag.length) tuiles.appendChild(carte('sombre', 'Occasions déclarées — 12 mois', AMX.fmtNombre(usag.length), Object.keys(parU).map(function (k) { return k + ' ' + parU[k]; }).join(' · ')));
    var corps = [tuiles];
    if (aFaire.length) {
      var rows = aFaire.slice(0, 80).map(function (l) { return h('tr', [h('td', { text: RDR_TYPES_BMW[l.type] || l.type || '—' }), h('td', { text: l.dateRdr ? AMX.fmtDate(l.dateRdr) : '—' }), h('td.vehicule', [h('div.nom', { text: l.vehicule || '—' }), h('div.vin', { text: l.vin || '' })]), h('td', { text: l.client || '—' }), h('td', { text: l.conseiller || '—' }), h('td', [h('span.badge.' + (/corriger/.test(l.statut || '') ? 'rouge' : 'ambre'), { text: l.statut || '—' })])]); });
      corps.push(h('h3', { style: { margin: '14px 0 6px' }, text: 'RDR à compléter sur le portail (' + aFaire.length + ')' }));
      corps.push(h('div.neufs-table', [h('table.tableau', [h('thead', [h('tr', [h('th', 'Type'), h('th', 'Date RDR'), h('th', 'Véhicule'), h('th', 'Client'), h('th', 'Conseiller'), h('th', 'Statut')])]), h('tbody', rows)])]));
      corps.push(h('p.doux.petit', { style: { margin: '6px 0 0' }, text: 'Les RDR « à corriger » bloquent le crédit du constructeur : à régler sur le portail (RDR › RDR List). Une occasion vendue en gros (encan) doit être déclaré en « Wholesale Registration ».' + (aFaire.length > 80 ? ' … ' + (aFaire.length - 80) + ' autres sur le portail.' : '') }));
    }
    if (cr.mois && cr.mois.length) {
      corps.push(h('h3', { style: { margin: '14px 0 6px' }, text: 'Crédits ' + nomMarque(cie) + ' par mois' }));
      corps.push(h('table.tableau', [h('thead', [h('tr', [h('th', 'Mois'), h('th.num', 'Approuvés'), h('th.num', 'En attente'), h('th.num', 'Refusés'), h('th.num', 'NIV')])]), h('tbody', cr.mois.slice(0, 13).map(function (x) { var n = (cr.lignes || []).filter(function (l) { return l.periode === x.periode; }).length; return h('tr', [h('td', { text: libMois(x.periode) }), h('td.num', { text: AMX.fmtArgent(x.approuve || 0, 0) }), h('td.num', { style: x.attente ? { color: 'var(--ambre)', fontWeight: '600' } : {}, text: x.attente ? AMX.fmtArgent(x.attente, 0) : '—' }), h('td.num', { text: x.refuse ? AMX.fmtArgent(x.refuse, 0) : '—' }), h('td.num', { text: n ? String(n) : '—' })]); }))]));
    }
    return h('div.carte', [
      h('div.carte-entete', [h('h2', ['Objectifs et crédits ' + nomMarque(cie) + ' (portail RDR)', h('span.sous', { text: 'lu le ' + AMX.fmtDate(t.luLe, true) + (t.par ? ' par ' + String(t.par).split('@')[0] : '') })]), peutImporterPortail() ? h('button.btn.petit', { type: 'button', html: I.externe + '<span>Relire le portail</span>', onclick: function () { self.ouvrirSignet(cie); } }) : null]),
      h('div.carte-corps', corps)
    ]);
  };
  VueNeufs.prototype.rendrePortailOnglets = function () {
    if (!this.donnees) return;
    indexerGm(this.donnees);
    var enStock = this.visibles().filter(function (v) { return v.enStock; });
    this.rendreFlotte(); this.rendreMarques(); this.rendrePipeline(enStock); this.rendreCommandes(); this.rendreVentes(); this.rendreOnglets();
  };
  /* Bande « pipeline » : commandées → en transit → en stock → démos / courtoisie → vendues (RDR). Chaque étape mène au détail. */
  VueNeufs.prototype.rendrePipeline = function (enStock) {
    var self = this, pv = this.portailVisible();
    AMX.vider(this.elPipeline);
    var statut = function (cle) { return enStock.filter(function (v) { return String(v.statutLibelle || '').toUpperCase() === cle; }).length; };
    var transit = enStock.filter(function (v) { return /TRANSIT/.test(String(v.statutLibelle || '').toUpperCase()); }).length;
    var demos = enStock.filter(estDemo).length, echanges = enStock.filter(estEchange).length;
    var terrain = statut('EN-INVENT.');
    var commandes = pv.commandes.filter(function (x) { return !commandeAttente(x); }).reduce(function (s, x) { return s + (x.n || 0); }, 0);
    var attente = pv.commandes.filter(commandeAttente).reduce(function (s, x) { return s + (x.n || 0); }, 0);
    var mois = new Date().toISOString().slice(0, 7), depuis12 = debut12Mois();
    var ventes12 = pv.ventes.filter(function (v) { return String(v.dateVente) >= depuis12; }), ceMois = ventes12.filter(function (v) { return String(v.dateVente).slice(0, 7) === mois; }).length;
    var sorties90 = this.mouvements().filter(function (m) { return m.type === 'sortie' && String(m.date) >= isoJoursAvant(90); }).length;
    var portail = pv.lus.length > 0;
    var etape = function (cls, nom, n, sous, action) {
      var b = h('button.neufs-etape.' + cls, { type: 'button', title: sous || '' }, [h('div.n', { text: n === null ? '—' : AMX.fmtNombre(n) }), h('div.nom', { text: nom }), sous ? h('div.sous', { text: sous }) : null]);
      b.addEventListener('click', action);
      return b;
    };
    var versListe = function (cle) { return function () { self.filtres.statut = cle; self.filtres.tranche = ''; self.filtres.sortis = false; self.rendreSelects(); self.rendreTable(); self.montrer('liste', { defiler: true }); }; };
    var etapes = [];
    if (attente) etapes.push(etape('gris', 'En attente (RFO)', attente, 'demandes d\'allocation, années à venir', function () { self.montrer('commandes', { defiler: true }); }));
    if (portail || commandes) etapes.push(etape('bleu', 'Commandées', commandes, portail ? 'en cours chez le constructeur' : 'pas de lecture du portail', function () { self.montrer('commandes', { defiler: true }); }));
    etapes.push(etape('bleu', 'En transit', transit, 'en route vers la concession', versListe('TRANSIT')));
    etapes.push(etape('vert', 'En stock', terrain, 'sur le terrain, à vendre', versListe('EN-INVENT.')));
    etapes.push(etape('violet', 'Démos / courtoisie', demos, echanges ? '+ ' + echanges + ' échange' + (echanges > 1 ? 's' : '') + ' concessionnaire' : 'en service, à écouler', versListe('DEMO')));
    if (portail) etapes.push(etape('sombre', 'Vendus (RDR)', ceMois, ventes12.length + ' sur 12 mois · déclarés au constructeur', function () { self.montrer('ventes', { defiler: true }); }));
    else etapes.push(etape('sombre', 'Sorties 90 j', sorties90, 'déduites du feed du DMS', function () { self.montrer('analyse', { defiler: true }); }));
    var corps = h('div.neufs-etapes');
    etapes.forEach(function (e, i) { if (i) corps.appendChild(h('span.fleche', { 'aria-hidden': 'true', text: '→' })); corps.appendChild(e); });
    this.elPipeline.appendChild(corps);
  };
  /* Onglet Commandes : ce qui est commandé chez le constructeur (par modèle › version · couleur), puis ce qui est en route. */
  VueNeufs.prototype.rendreCommandes = function () {
    var self = this, pv = this.portailVisible();
    AMX.vider(this.elCommandes);
    var etat = pv.lus.length ? pv.etats[pv.lus[0]] : null;
    var lu = pv.lus.map(function (x) { return nomCie(x) + ' lu le ' + AMX.fmtDate(pv.etats[x].le, true) + (pv.etats[x].par ? ' par ' + String(pv.etats[x].par).split('@')[0] : ''); }).join(' · ');
    var total = pv.commandes.filter(function (x) { return !commandeAttente(x); }).reduce(function (s, x) { return s + (x.n || 0); }, 0);
    var totalAttente = pv.commandes.filter(commandeAttente).reduce(function (s, x) { return s + (x.n || 0); }, 0);
    var carte = h('div.carte');
    carte.appendChild(h('div.carte-entete', [h('h2', ['Commandes chez le constructeur', h('span.sous', { text: (total || totalAttente ? total + ' commandée' + (total > 1 ? 's' : '') + (totalAttente ? ' · ' + totalAttente + ' en attente (RFO, années à venir)' : '') : '') + (lu ? (total || totalAttente ? ' · ' : '') + lu : '') })]), peutImporterPortail() ? h('button.btn.petit', { type: 'button', html: I.externe + '<span>Relire le portail</span>', onclick: function () { self.ouvrirSignet(pv.lus[0] || pv.cies[0]); } }) : null]));
    if (!pv.commandes.length) {
      carte.appendChild(h('div.carte-corps', [h('div.neufs-vide', { text: pv.lus.length ? 'Aucune commande en cours au dernier passage.' : 'Pas encore de lecture du portail : cliquez le favori « Automax ← Constructeur » sur le portail du constructeur, connecté.' })]));
      this.elCommandes.appendChild(carte); return;
    }
    // Par modèle (regroupé), détail version · couleur · type en dessous
    var parModele = {};
    pv.commandes.forEach(function (x) { var k = x.modele || '—'; var m = parModele[k] || (parModele[k] = { modele: k, n: 0, attente: 0, lignes: [], annees: {}, cies: {} }); if (commandeAttente(x)) m.attente += x.n || 0; else m.n += x.n || 0; m.lignes.push(x); if (x.annee) m.annees[x.annee] = (m.annees[x.annee] || 0) + (x.n || 0); if (!self.compagnie) m.cies[x.compagnie] = (m.cies[x.compagnie] || 0) + (x.n || 0); });
    var modeles = Object.keys(parModele).map(function (k) { return parModele[k]; }).sort(function (a, b) { return (b.n + b.attente) - (a.n + a.attente) || a.modele.localeCompare(b.modele); });
    var enStockPar = {}; this.visibles().forEach(function (v) { if (v.enStock && !/TRANSIT/.test(String(v.statutLibelle || '').toUpperCase())) enStockPar[v.modele || '—'] = (enStockPar[v.modele || '—'] || 0) + 1; });
    var transitPar = {}; this.visibles().forEach(function (v) { if (v.enStock && /TRANSIT/.test(String(v.statutLibelle || '').toUpperCase())) transitPar[v.modele || '—'] = (transitPar[v.modele || '—'] || 0) + 1; });
    var g = groupes(this.visibles(), this.mouvements()), sortiesPar = {}; g.modeles.forEach(function (m) { sortiesPar[m.modele] = m.sorties; });
    var corps = h('tbody');
    modeles.forEach(function (m) {
      var annees = Object.keys(m.annees).sort().map(function (a) { return a + ' ×' + m.annees[a]; }).join(', ');
      var tr = h('tr.modele', [h('td', [h('b', { text: m.modele }), self.compagnie ? null : h('span.doux.petit', { text: ' ' + Object.keys(m.cies).map(function (c) { return nomCie(c) + ' ' + m.cies[c]; }).join(' · ') })]), h('td', { text: annees })].concat(totalAttente ? [h('td.num.doux', { text: m.attente ? String(m.attente) : '' })] : []).concat([h('td.num', [h('b', { text: m.n ? String(m.n) : '' })]), h('td.num', { text: transitPar[m.modele] ? String(transitPar[m.modele]) : '' }), h('td.num', { text: enStockPar[m.modele] ? String(enStockPar[m.modele]) : '' }), h('td.num', { text: sortiesPar[m.modele] ? String(sortiesPar[m.modele]) : '' })]));
      var ouvert = false, details = [];
      tr.addEventListener('click', function () { ouvert = !ouvert; details.forEach(function (d) { d.classList.toggle('cache', !ouvert); }); tr.classList.toggle('ouvert', ouvert); });
      corps.appendChild(tr);
      m.lignes.sort(function (a, b) { return (commandeAttente(a) ? 1 : 0) - (commandeAttente(b) ? 1 : 0) || (b.n || 0) - (a.n || 0); }).forEach(function (x) {
        var d = h('tr.version.cache', [h('td', { text: [x.annee, x.version || '—', x.couleur].filter(Boolean).join(' · ') + (x.typeCommande ? ' — ' + (x.source === 'gm' ? (commandeFlotte(x) ? 'flotte' : 'détail') + ' (' + x.typeCommande + ')' : x.typeCommande) : '') + (x.ncp ? ' · NCP ' + x.ncp + (x.ncpNom ? ' — ' + x.ncpNom : '') : '') + (commandeAttente(x) ? ' · en attente (RFO)' : '') }), h('td')].concat(totalAttente ? [h('td.num.doux', { text: commandeAttente(x) ? String(x.n || 0) : '' })] : []).concat([h('td.num', { text: commandeAttente(x) ? '' : String(x.n || 0) }), h('td'), h('td'), h('td')]));
        details.push(d); corps.appendChild(d);
      });
    });
    corps.appendChild(h('tr.total', [h('td', 'Total'), h('td')].concat(totalAttente ? [h('td.num.doux', { text: String(totalAttente) })] : []).concat([h('td.num', [h('b', { text: String(total) })]), h('td.num', { text: String(Object.keys(transitPar).reduce(function (s, k) { return s + transitPar[k]; }, 0) || '') }), h('td.num', { text: String(Object.keys(enStockPar).reduce(function (s, k) { return s + enStockPar[k]; }, 0) || '') }), h('td.num', { text: String(g.total.sorties || '') })])));
    carte.appendChild(h('div.carte-corps', [
      h('div.neufs-cmd', { style: { overflowX: 'auto' } }, [h('table.tableau', [h('thead', [h('tr', [h('th', 'Modèle'), h('th', 'Années-modèle')].concat(totalAttente ? [h('th.num', { text: 'En attente', title: 'RFO : demandes d\'allocation pas encore commandées, années-modèle à venir seulement' })] : []).concat([h('th.num', 'Commandées'), h('th.num', 'En transit'), h('th.num', 'En stock'), h('th.num', 'Sorties ' + g.fenetre + ' j')]))]), corps])]),
      (function () { var a = Object.keys(pv.autresAnnees || {}).sort().reverse(); if (!a.length && !self.commandesToutesAnnees) return null; return h('p.doux.petit.neufs-cmd-annees', { style: { margin: '8px 0 0' } }, [h('span', { text: self.commandesToutesAnnees ? 'Toutes les années-modèle sont affichées, même les vieilles commandes jamais fermées. ' : 'Vieilles commandes masquées (année-modèle avant ' + pv.anneeMin + ', jamais fermées dans le carnet du constructeur) : ' + a.map(function (k) { return k + ' (' + pv.autresAnnees[k] + ')'; }).join(', ') + '. ' }), h('a', { text: self.commandesToutesAnnees ? 'Les masquer' : 'Les afficher', onclick: function () { self.commandesToutesAnnees = !self.commandesToutesAnnees; self.rendre(); } })]); })(),
      h('p.doux.petit', { style: { margin: '8px 0 0' }, text: 'Cliquez un modèle pour le détail par version et couleur.' + (totalAttente ? ' « En attente » = demandes d\'allocation (RFO) des années-modèle à venir, pas encore commandées ; les RFO des années passées ne sont pas comptées.' : '') + ' Les sorties sont celles des ' + g.fenetre + ' derniers jours : commandes + transit + stock très au-dessus des sorties = surapprovisionnement à venir.' + (etat && etat.stock ? ' Dernier passage : ' + (etat.stock.total || 0) + ' NIV (' + (etat.stock.enStock || 0) + ' en stock, ' + (etat.stock.demos || 0) + ' démos / courtoisie, ' + (etat.stock.transit || 0) + ' en transit)' + (etat.stock.initial ? ' — premier import' : ' · ' + (etat.stock.arrivees || 0) + ' arrivée' + (etat.stock.arrivees > 1 ? 's' : '') + ', ' + (etat.stock.sorties || 0) + ' sortie' + (etat.stock.sorties > 1 ? 's' : '')) + '.' : '') })
    ]));
    this.elCommandes.appendChild(carte);
    // En route : les NIV en transit, avec l'étape et la date d'arrivée prévue quand le portail la donne
    var transit = this.visibles().filter(function (v) { return v.enStock && /TRANSIT/.test(String(v.statutLibelle || '').toUpperCase()); });
    if (transit.length) {
      transit.sort(function (a, b) { return String((a.extra || {}).eta || '9999').localeCompare(String((b.extra || {}).eta || '9999')) || nomVehicule(a).localeCompare(nomVehicule(b)); });
      var c2 = h('div.carte', [h('div.carte-entete', [h('h2', ['En route', h('span.sous', { text: transit.length + ' véhicule' + (transit.length > 1 ? 's' : '') + ' en transit' })]), h('button.btn.petit', { type: 'button', text: 'Voir dans la liste', onclick: function () { self.filtres.statut = 'TRANSIT'; self.rendreSelects(); self.rendreTable(); self.montrer('liste', { defiler: true }); } })])]);
      var rows = transit.slice(0, 60).map(function (v) { var x = v.extra || {}; var tr = h('tr.rangee', [h('td.vehicule', [h('div.nom', { text: nomVehicule(v) }), h('div.vin', { text: v.vin + (x.commande ? ' · cmd ' + x.commande : '') })]), h('td', { text: v.couleur || '—' }), h('td', { text: v.emplacement || x.etape || '—' }), h('td', { text: x.eta ? AMX.fmtDate(x.eta) : '—' })]); tr.addEventListener('click', function () { self.ouvrir(v); }); return tr; });
      c2.appendChild(h('div.carte-corps', [h('div.neufs-table', [h('table.tableau', [h('thead', [h('tr', [h('th', 'Véhicule'), h('th', 'Couleur'), h('th', 'Étape'), h('th', 'Arrivée prévue')])]), h('tbody', rows)])]), transit.length > 60 ? h('p.doux.petit', { style: { margin: '8px 0 0' }, text: '… et ' + (transit.length - 60) + ' autres — voir la liste, statut « En transit ».' }) : null]));
      this.elCommandes.appendChild(c2);
    }
  };
  /* Onglet Ventes déclarées : les RDR des 12 derniers mois (par mois, par type, par modèle) et les dernières livraisons. */
  VueNeufs.prototype.rendreVentes = function () {
    var self = this, pv = this.portailVisible();
    AMX.vider(this.elVentes);
    var lu = pv.lus.map(function (x) { return nomCie(x) + ' lu le ' + AMX.fmtDate(pv.etats[x].le, true); }).join(' · ');
    var tableau = this.rendreTableau(pv);
    if (tableau) this.elVentes.appendChild(tableau);
    var carte = h('div.carte');
    if (!pv.ventes.length) {
      carte.appendChild(h('div.carte-entete', [h('h2', 'Ventes déclarées au constructeur (RDR)')]));
      carte.appendChild(h('div.carte-corps', [h('div.neufs-vide', { text: pv.lus.length ? 'Aucune vente déclarée lue au dernier passage.' : 'Pas encore de lecture du portail : cliquez le favori « Automax ← Constructeur » sur le portail du constructeur, connecté.' })]));
      this.elVentes.appendChild(carte); return;
    }
    var mois = [], now = new Date();
    for (var i = 11; i >= 0; i--) { var d = new Date(now.getFullYear(), now.getMonth() - i, 1); mois.push({ cle: d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2), libelle: ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'][d.getMonth()], n: 0 }); }
    var parMois = {}; mois.forEach(function (m) { parMois[m.cle] = m; });
    var parType = {}, parModele = {}, total12 = 0, ceMois = 0, cleMois = mois[11].cle, moisPrec = mois[10].cle, nPrec = 0;
    mois.forEach(function (m) { m.par = {}; });
    pv.ventes.forEach(function (v) { var k = String(v.dateVente).slice(0, 7); if (parMois[k]) { parMois[k].n++; total12++; var t = groupeTypeVente(v.typeVente); parType[t] = (parType[t] || 0) + 1; parMois[k].par[t] = (parMois[k].par[t] || 0) + 1; var m = v.modele || '—'; parModele[m] = parModele[m] || { n: 0, cout: 0, nCout: 0 }; parModele[m].n++; if (v.coutFacture) { parModele[m].cout += v.coutFacture; parModele[m].nCout++; } } if (k === cleMois) ceMois++; if (k === moisPrec) nPrec++; });
    var jourMois = now.getDate(), rythme = ceMois / Math.max(1, jourMois), joursMois = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    carte.appendChild(h('div.carte-entete', [h('h2', ['Ventes déclarées au constructeur (RDR)', h('span.sous', { text: total12 + ' sur 12 mois · ' + ceMois + ' ce mois' + (lu ? ' · ' + lu : '') })]), h('span.doux.petit', { text: 'livraisons déclarées, pas les profits (voir Vente › Résultats › Neufs)' })]));
    // Tableau par mois (Maxime, 12 oct. : « le tableau met le nombre par mois ») : une ligne par mois, le total et les familles de vente
    var familles = GROUPES_VENTE.filter(function (g) { return parType[g]; }).concat(parType['—'] ? ['—'] : []);
    var colMois = h('div', [
      h('h3', { text: 'Par mois — 12 mois' }),
      h('table.tableau.neufs-ventes-mois', [
        h('thead', [h('tr', [h('th', 'Mois'), h('th.num', 'Ventes')].concat(familles.map(function (g) { return h('th.num', { text: g === '—' ? 'Sans type' : g }); })))]),
        h('tbody', mois.map(function (m, i) {
          return h('tr' + (i === 11 ? '.actuel' : '') + (m.n ? '' : '.vide'), [h('td', { text: libelleMois(m.cle) + (i === 11 ? ' (en cours)' : '') }), h('td.num', [h('b', { text: String(m.n) })])].concat(familles.map(function (g) { return h('td.num', { text: m.par[g] ? String(m.par[g]) : '' }); })));
        }).concat([h('tr.total', [h('td', '12 mois'), h('td.num', [h('b', { text: String(total12) })])].concat(familles.map(function (g) { return h('td.num', { text: String(parType[g] || '') }); })))]))
      ]),
      h('p.doux.petit', { style: { margin: '6px 0 0' }, text: 'Ce mois : ' + ceMois + ' en ' + jourMois + ' jour' + (jourMois > 1 ? 's' : '') + (ceMois ? ' (≈ ' + Math.round(rythme * joursMois) + ' au rythme actuel)' : '') + ' · mois précédent : ' + nPrec + '. Détail = particulier ; Entreprise = achat d\'une entreprise ou d\'un organisme ; Démo / courtoisie = CTP, démos et prêts.' })
    ]);
    var modeles = Object.keys(parModele).sort(function (a, b) { return parModele[b].n - parModele[a].n; }).slice(0, 10);
    var colModeles = h('div', [
      h('h3', { text: 'Par modèle — 12 mois' }),
      h('table.tableau', [h('thead', [h('tr', [h('th', 'Modèle'), h('th.num', 'Ventes'), h('th.num', 'Part')].concat(pv.montants ? [h('th.num', 'Coût facture moy.')] : []))]), h('tbody', modeles.map(function (m) { var x = parModele[m]; return h('tr', [h('td', { text: m }), h('td.num', { text: String(x.n) }), h('td.num', { text: Math.round(100 * x.n / Math.max(1, total12)) + ' %' })].concat(pv.montants ? [h('td.num', { text: x.nCout ? AMX.fmtArgent(x.cout / x.nCout, 0) : '—' })] : [])); }))])
    ]);
    carte.appendChild(h('div.carte-corps', [h('div.neufs-portail-grille', [colMois, colModeles])]));
    this.elVentes.appendChild(carte);
    // Livraisons déclarées avec filtres (Maxime, 11 oct. : « mettre un filtre aux livraisons déclarées ») : période, type, modèle,
    // conseiller, recherche (NIV, client, modèle) ; 60 jours par défaut, 200 lignes au plus à l'écran (export pour le tout).
    this.filtresVentes = this.filtresVentes || { q: '', type: '', modele: '', conseiller: '', periode: '60' };
    var fv = this.filtresVentes, toutes = pv.ventes.slice().sort(function (a, b) { return String(b.dateVente).localeCompare(String(a.dateVente)); });
    var depuis = fv.periode === '12m' ? debut12Mois() : isoJoursAvant(Number(fv.periode) || 60);
    var recentes = toutes.filter(function (v) { return String(v.dateVente) >= depuis; });
    if (recentes.length || toutes.length) {
      var elLivr = h('div.neufs-table'), elCompteLivr = h('span.sous');
      var options = function (sel, valeurs, libelleTous, courant) { AMX.vider(sel); sel.appendChild(h('option', { value: '', text: libelleTous })); valeurs.forEach(function (x) { sel.appendChild(h('option', { value: x[0], selected: courant === x[0], text: x[1] })); }); };
      var comptes = function (liste, cle, fmt) { var n = {}; liste.forEach(function (v) { var k = cle(v); if (k) n[k] = (n[k] || 0) + 1; }); return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || a.localeCompare(b); }).map(function (k) { return [k, (fmt ? fmt(k) : k) + ' (' + n[k] + ')']; }); };
      var selPeriode = h('select.saisie', { 'aria-label': 'Période', onchange: function (e) { fv.periode = e.target.value; self.rendreVentes(); } });
      [['30', '30 jours'], ['60', '60 jours'], ['90', '90 jours'], ['12m', '12 mois']].forEach(function (o) { selPeriode.appendChild(h('option', { value: o[0], selected: fv.periode === o[0], text: o[1] })); });
      var selType = h('select.saisie', { 'aria-label': 'Type', onchange: function (e) { fv.type = e.target.value; dessiner(); } });
      var selModele = h('select.saisie', { 'aria-label': 'Modèle', onchange: function (e) { fv.modele = e.target.value; dessiner(); } });
      var selConseiller = h('select.saisie', { 'aria-label': 'Conseiller', onchange: function (e) { fv.conseiller = e.target.value; dessiner(); } });
      var inputQ = h('input.saisie', { type: 'search', placeholder: 'NIV, client, modèle…', value: fv.q, oninput: AMX.debounce(function (e) { fv.q = e.target.value; dessiner(); }, 120) });
      options(selType, comptes(recentes, function (v) { return groupeTypeVente(v.typeVente); }), 'Tous les types', fv.type);
      options(selModele, comptes(recentes, function (v) { return v.modele || '—'; }), 'Tous les modèles', fv.modele);
      var conseillers = comptes(recentes, function (v) { return v.conseiller || ''; });
      options(selConseiller, conseillers, 'Tous les conseillers', fv.conseiller);
      selConseiller.classList.toggle('cache', !conseillers.length);
      var dessiner = function () {
        var q = fv.q.trim().toUpperCase();
        var lignes = recentes.filter(function (v) { return (!fv.type || groupeTypeVente(v.typeVente) === fv.type) && (!fv.modele || (v.modele || '—') === fv.modele) && (!fv.conseiller || v.conseiller === fv.conseiller) && (!q || [v.vin, v.client, v.modele, v.version, v.couleur, v.annee, v.conseiller, v.saisiPar, v.reference].join(' ').toUpperCase().indexOf(q) >= 0); });
        AMX.vider(elLivr);
        elCompteLivr.textContent = lignes.length + (lignes.length !== recentes.length ? ' sur ' + recentes.length : '') + ' · ' + (fv.periode === '12m' ? '12 mois' : fv.periode + ' jours');
        if (!lignes.length) { elLivr.appendChild(h('div.neufs-vide', { text: recentes.length ? 'Aucune livraison déclarée ne correspond aux filtres.' : 'Aucune livraison déclarée sur cette période.' })); return; }
        var avecClient = lignes.some(function (v) { return v.client; }), avecPar = lignes.some(function (v) { return v.saisiPar; }), avecConseiller = lignes.some(function (v) { return v.conseiller; });
        var nCol = 4 + (avecClient ? 1 : 0) + (avecConseiller ? 1 : 0) + (avecPar ? 1 : 0) + (pv.montants ? 1 : 0);
        // Structuré par mois (Maxime, 12 oct.) : une ligne d'en-tête par mois avec le total et les familles, puis les livraisons du mois
        var rows = [], moisCourant = '', parMoisL = {};
        lignes.forEach(function (v) { var k = String(v.dateVente).slice(0, 7); var m = parMoisL[k] || (parMoisL[k] = { n: 0, par: {} }); m.n++; var g = groupeTypeVente(v.typeVente); m.par[g] = (m.par[g] || 0) + 1; });
        lignes.slice(0, 200).forEach(function (v) {
          var k = String(v.dateVente).slice(0, 7);
          if (k !== moisCourant) { moisCourant = k; var m = parMoisL[k]; rows.push(h('tr.groupe', [h('td', { colspan: nCol }, [h('b', { text: libelleMois(k, true) + ' — ' + m.n + ' livraison' + (m.n > 1 ? 's' : '') }), h('span.doux', { text: ' · ' + GROUPES_VENTE.concat(['—']).filter(function (g) { return m.par[g]; }).map(function (g) { return (g === '—' ? 'sans type' : g) + ' ' + m.par[g]; }).join(' · ') })])])); }
          var g = groupeTypeVente(v.typeVente);
          rows.push(h('tr', [h('td', { text: AMX.fmtDate(v.dateVente) }), h('td.vehicule', [h('div.nom', { text: [v.annee, v.modele, v.version].filter(Boolean).join(' ') }), h('div.vin', { text: v.vin + (v.statut && !/compl/.test(v.statut) ? ' · ' + v.statut : '') })]), h('td', { text: v.couleur || '—' }), h('td.type', [h('div', { text: g }), v.typeVente && String(v.typeVente) !== g ? h('div.doux.petit', { text: String(v.typeVente) }) : null])].concat(avecClient ? [h('td', { text: v.client || '—' })] : []).concat(avecConseiller ? [h('td', { text: v.conseiller || '—' })] : []).concat(avecPar ? [h('td', { text: v.saisiPar || '—' })] : []).concat(pv.montants ? [h('td.num', { text: v.coutFacture ? AMX.fmtArgent(v.coutFacture) : '—' })] : [])));
        });
        elLivr.appendChild(h('table.tableau.neufs-livraisons', [h('thead', [h('tr', [h('th', 'Date'), h('th', 'Véhicule'), h('th', 'Couleur'), h('th', 'Type')].concat(avecClient ? [h('th', 'Client')] : []).concat(avecConseiller ? [h('th', 'Conseiller')] : []).concat(avecPar ? [h('th', 'Saisi par')] : []).concat(pv.montants ? [h('th.num', 'Coût facture')] : []))]), h('tbody', rows)]));
        if (lignes.length > 200) elLivr.appendChild(h('p.doux.petit', { style: { margin: '8px 0 0' }, text: '… et ' + (lignes.length - 200) + ' autres (export Excel pour le tout).' }));
      };
      dessiner();
      var c2 = h('div.carte', [h('div.carte-entete', [h('h2', ['Livraisons déclarées', elCompteLivr])]), h('div.carte-corps', [h('div.neufs-outils.neufs-filtres-ventes', [h('div.recherche', [h('span', { html: I.recherche }), inputQ]), selPeriode, selType, selModele, selConseiller]), elLivr])]);
      this.elVentes.appendChild(c2);
    }
  };
  /* Fenêtre du signet : le favori à glisser, le mode d'emploi, les liens vers le portail et le CSI. */
  /* 27 oct. : la concession du portail = celle choisie en haut, sinon la seule que le compte voit ; sinon on demande. */
  VueNeufs.prototype.ciePortail = function () {
    if (this.compagnie) return this.compagnie;
    var codes = (AMX.codesPour('inventaire') || []).filter(function (c) { return PORTAILS[c]; });
    return codes.length === 1 ? codes[0] : '';
  };
  VueNeufs.prototype.choisirPortail = function () {
    var self = this, codes = (AMX.codesPour('inventaire') || []).filter(function (c) { return PORTAILS[c]; });
    if (!codes.length) { AMX.toast('Aucun portail de constructeur pour vos concessions.', 'attention'); return; }
    var m = AMX.modale({ titre: 'Quel portail ?', corps: h('div.actions-ligne', { style: { flexWrap: 'wrap', gap: '8px' } }, codes.map(function (c) { return h('button.btn', { type: 'button', text: (AMX.COMPAGNIES_TOUTES[c] || c) + ' — ' + PORTAILS[c].nom, onclick: function () { m.fermer(); self.ouvrirSignet(c); } }); })), boutons: [{ texte: 'Annuler', action: function (fermer) { fermer(); } }] });
  };
  VueNeufs.prototype.ouvrirSignet = function (cie) {
    if (!PORTAILS[cie]) { this.choisirPortail(); return; }
    var p = PORTAILS[cie], code = p.signet();
    var signet = h('a.btn.primaire', { href: code, text: p.nomSignet || 'Automax ← Constructeur', title: 'Glissez ce bouton dans votre barre de favoris', draggable: 'true' });
    signet.addEventListener('click', function (e) { e.preventDefault(); AMX.toast('Glissez ce bouton dans la barre de favoris de Chrome (Cmd+Shift+B pour l\'afficher), puis cliquez-le depuis le portail, connecté.', 'attention', 8000); });
    var corps = h('div', [
      h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)', lineHeight: '1.5' } }, 'Un seul favori pour tous les portails des constructeurs (Hyundai, GM, BMW…), reconnu à l\'adresse de la page. Cliqué sur le portail des ventes, il lit l\'inventaire complet (en stock, démos et courtoisie, en transit, commandes en cours), les ventes déclarées des 12 derniers mois et, quand le portail les donne, les factures du constructeur (coût de chaque NIV), puis les envoie ici : le suivi des neufs se remplit comme avec un feed du DMS. Sur le portail RDR BMW (Retail Reporting), il lit les RDR des 12 mois, les RDR à compléter, les objectifs et les crédits. Cliqué sur le site CSI du constructeur (BoostCX, ISC InMoment), il lit les scores, le composite de la marque et les sondages (onglet CSI). Rien n\'est modifié sur les portails.'),
      p.note ? h('p', { style: { margin: '0 0 12px', padding: '8px 12px', background: 'var(--ambre-bg, #FFF4E0)', borderRadius: '8px', lineHeight: '1.5' }, text: p.note }) : null,
      h('div.neufs-signet', [
        h('div', [h('div.section-titre', '1. Installer (une fois)'), h('p', 'Glissez ce bouton dans la barre de favoris de Chrome. Si la barre est cachée : Cmd+Shift+B.'), signet]),
        h('div', [h('div.section-titre', '2. Ouvrir le portail'), h('p', { text: 'Connecté avec votre compte du constructeur, sur la liste de l\'inventaire (' + (p.liste || 'n\'importe quelle liste') + ').' }), h('a.btn', { href: p.url, target: '_blank', rel: 'noopener', html: I.externe + '<span>' + p.nom + '</span>' }), p.csi ? h('a.btn', { href: p.csi, target: '_blank', rel: 'noopener', style: { marginLeft: '6px' }, html: I.externe + '<span>' + (p.nomCsi || 'CSI') + '</span>' }) : null]),
        h('div', [h('div.section-titre', '3. Cliquer le favori'), h('p', 'Une bande verte suit la progression en bas de la page (de 30 secondes à 3 minutes selon le portail). À la fin, revenez ici : « Rafraîchir ». Une fois par jour suffit ; un passage par semaine pour le CSI.')])
      ])
    ]);
    AMX.modale({ titre: p.nom + ' → ScanAutomax', corps: corps, large: true, boutons: [{ texte: 'Fermer', action: function (fermer) { fermer(); } }] });
  };

  VueNeufs.prototype.rendreCartes = function (enStock, filtre) {
    var self = this, d = this.donnees, f0 = this.filtres;
    AMX.vider(this.elCartes);
    // v138 (ui2) : `filtre` = les tuiles portent sur la liste filtrée ; les sorties (jours d'appro) suivent le modèle et la version.
    var mvts = this.mouvements();
    if (filtre) mvts = mvts.filter(function (m) { return (!f0.modele || m.modele === f0.modele) && (!f0.version || m.version === f0.version); });
    var g = groupes(enStock, mvts);
    // Âge moyen et « plus de 60 jours » : hors échanges concessionnaire et fantômes (> 2 ans au DMS),
    // qui sont des cas de nettoyage, pas des véhicules à vendre — ils ont leur bloc dans la revue.
    var vendables = enStock.filter(function (v) { return !estEchange(v) && (v.jours || 0) < FANTOME_J; });
    var ages = vendables.map(function (v) { return v.jours; }).filter(function (j) { return j !== null && j !== undefined; });
    var plus60 = vendables.filter(function (v) { return (v.jours || 0) > 60; }).length;
    var pct60 = vendables.length ? Math.round(100 * plus60 / vendables.length) : 0;
    var demos = enStock.filter(estDemo).length, echanges = enStock.filter(estEchange).length;
    var anneeMax = enStock.reduce(function (m, v) { return Math.max(m, Number(v.annee) || 0); }, 0);
    var ancienne = enStock.filter(function (v) { return Number(v.annee) && Number(v.annee) < anneeMax; }).length;
    var detention = d.montants ? enStock.reduce(function (s, v) { return s + (v.coutDetention || 0); }, 0) : null;
    var detentionJour = d.montants ? Math.round(enStock.reduce(function (s, v) { return s + ((v.coutFacture || 0) * (d.parametres.tauxPlan || 5) / 100 / 365); }, 0)) : null;
    var carte = function (couleur, nom, n, bas, filtre) {
      var secondaire = /^(Sorties 90 jours|Âge moyen|Ancienne année-modèle|Coût de détention)$/.test(nom);   /* v134 : en ui2, dans Analyse */
      var c = h('button.neufs-carte.' + couleur + (secondaire ? '.neufs-carte-analyse' : ''), { type: 'button' }, [h('div.nom', { text: nom }), h('div.n', { text: n }), bas ? h('div.bas', { text: bas }) : null]);
      c.addEventListener('click', function () { if (filtre) { var o = filtre(); self.rendreSelects(); self.montrer(typeof o === 'string' ? o : 'liste', { defiler: true }); } });   /* un filtre peut renvoyer le nom d'un onglet (12 oct. : « absents ») */
      return c;
    };
    var nDispo = enStock.filter(estDisponible).length, nMarq = enStock.filter(function (v) { return !!couleurRangee(v); }).length;
    this.elCartes.appendChild(carte('sombre', 'Disponibles', AMX.fmtNombre(nDispo), 'sur ' + enStock.length + ' en stock · ' + (nMarq ? nMarq + ' marqué' + (nMarq > 1 ? 's' : '') + ' par l\'équipe' : 'ni vendus, ni échangés, ni démos'), function () { self.filtres.dispo = 'dispo'; self.rendreTable(); }));
    this.elCartes.appendChild(carte(g.total.sorties ? 'vert' : 'gris', 'Sorties 90 jours', AMX.fmtNombre(g.total.sorties), g.total.sorties ? (Math.round(g.total.parJour * 7 * 10) / 10) + ' par semaine' : 'déduites du feed, d\'un jour à l\'autre', function () { self.montrer('analyse', { defiler: true }); }));
    this.elCartes.appendChild(carte(g.total.appro === null ? 'gris' : (g.total.appro > 90 ? 'rouge' : (g.total.appro > 60 ? 'ambre' : 'vert')), 'Jours d\'approvisionnement', g.total.appro === null ? '—' : fmtJours(g.total.appro), 'stock ÷ ventes/jour (90 j) · norme ~75 j'));
    this.elCartes.appendChild(carte(ages.length ? (moyenne(ages) > 90 ? 'rouge' : (moyenne(ages) > 60 ? 'ambre' : 'vert')) : 'gris', 'Âge moyen', fmtJours(moyenne(ages)), 'cible < 45 j · hors échanges et fantômes'));
    this.elCartes.appendChild(carte(pct60 > 10 ? 'rouge' : 'vert', 'Plus de 60 jours', AMX.fmtNombre(plus60) + ' (' + pct60 + ' %)', 'cible < 10 % · hors échanges et fantômes', function () { self.filtres.tranche = 'plus60'; self.rendreTable(); }));
    if (anneeMax) this.elCartes.appendChild(carte(ancienne ? 'ambre' : 'vert', 'Ancienne année-modèle', AMX.fmtNombre(ancienne), 'avant ' + anneeMax + ' — à écouler d\'abord', function () { self.filtres.annee = 'ancienne'; self.rendreTable(); }));
    if (detention !== null) this.elCartes.appendChild(carte('sombre', 'Coût de détention', AMX.fmtArgent(detention), AMX.fmtArgent(detentionJour) + ' / jour à ' + (d.parametres.tauxPlan || 5) + ' %'));
    // Maxime (12 oct.) : « les unités en stock chez le manufacturier [mais pas au DMS] : mettre le nombre dans un icône en haut, en rouge »
    var o = this.originesDispo(), c = this.compagnie;
    if (o.constructeur && !filtre) {   /* ui2 : « Absents du DMS / du manufacturier » sont déjà les onglets du haut, en rouge */
      this.absents = this.calculerAbsentsDms();
      var nAbs = d.vehicules.filter(function (v) { return v.enStock && (!c || v.compagnie === c) && self.absentDms(v); }).length;
      var ref = c ? this.referenceAbsents(c) : (o.dms ? { type: 'dms' } : (d.referenceDms && Object.keys(d.referenceDms).length ? { type: 'feuille', source: 'feuille Google' } : null));
      var versListe = function () { self.origine = 'constructeur'; AMX.memo.ecrire('neufs_origine', 'constructeur'); self.filtres.dispo = 'absentDms'; self.rendre(); };
      if (ref && ref.type === 'dms') this.elCartes.appendChild(carte(nAbs ? 'rouge' : 'vert', 'Absents du DMS', AMX.fmtNombre(nAbs), nAbs ? 'en stock chez le manufacturier, pas au DMS' : 'tout le stock du manufacturier est au DMS', versListe));
      else if (ref && ref.type === 'feuille') this.elCartes.appendChild(carte(nAbs ? 'rouge' : 'vert', 'Absents du DMS', AMX.fmtNombre(nAbs), 'd\'après ' + (ref.source || 'la feuille Google') + (ref.le ? ' du ' + AMX.fmtDateCourte(String(ref.le).slice(0, 10)) : '') + ', en attendant le feed du DMS', versListe));
      else this.elCartes.appendChild(carte('gris', 'Absents du DMS', '—', 'aucun export du DMS à comparer'));
      // 12 oct. (Maxime : « absent de Global (manufacturier) mais dans le DMS ») — l'inverse, en rouge aussi ; le clic ouvre l'onglet
      var ab = this.absentsConstructeur();
      if (ab) {
        var src = c ? ab.sources[c] : null, nAb = ab.lignes.length;
        this.elCartes.appendChild(carte(nAb ? 'rouge' : 'vert', 'Absents du manufacturier', AMX.fmtNombre(nAb), nAb ? (src && src.type === 'feuille' ? 'sur ' + (src.source || 'la feuille Google') + ', pas au portail du manufacturier' : 'au DMS, pas au portail du manufacturier') : (src && src.type === 'feuille' ? 'toute la feuille Google est au portail' : 'tout le DMS est au portail du manufacturier'), function () { return 'absents'; }));
      }
    }
  };

  VueNeufs.prototype.rendreVieillissement = function (enStock) {
    var self = this;
    AMX.vider(this.elVieillissement);
    var comptes = {}; enStock.forEach(function (v) { var t = tranche(v.jours); if (t) comptes[t.id] = (comptes[t.id] || 0) + 1; });
    var total = enStock.length || 1;
    var jauge = h('div.neufs-jauge', TRANCHES.map(function (t) { return h('i.' + t.couleur, { style: { width: (100 * (comptes[t.id] || 0) / total) + '%' }, title: t.libelle + ' : ' + (comptes[t.id] || 0) }); }));
    var legende = h('div.neufs-legende', TRANCHES.map(function (t) {
      return h('button' + (self.filtres.tranche === t.id ? '.actif' : ''), { type: 'button', onclick: function () { self.filtres.tranche = self.filtres.tranche === t.id ? '' : t.id; self.rendreVieillissement(enStock); self.rendreTable(); } }, [h('i.' + t.couleur), h('span', { text: t.libelle + ' : ' + (comptes[t.id] || 0) })]);
    }));
    this.elVieillissement.appendChild(h('div.carte-entete', [h('h2', 'Vieillissement'), h('span.doux.petit', { text: 'jours depuis la réception au DMS · alerte à 60 et 90 jours' })]));
    this.elVieillissement.appendChild(h('div.carte-corps', [jauge, legende]));
  };

  VueNeufs.prototype.rendreRevue = function (liste) {
    var self = this;
    AMX.vider(this.elRevue);
    var r = revue(liste, this.mouvements());
    var lien = function (v) { return h('a', { text: (v.stock ? '#' + v.stock + ' · ' : '') + nomVehicule(v) + (v.jours !== null && v.jours !== undefined ? ' — ' + fmtJours(v.jours) : ''), onclick: function () { self.ouvrir(v); } }); };
    var lienM = function (m) { return h('span', { text: (m.stock ? '#' + m.stock + ' · ' : '') + [m.annee, m.modele, m.version].filter(Boolean).join(' ') + (m.type === 'sortie' && m.jours !== null && m.jours !== undefined ? ' — ' + fmtJours(m.jours) + ' en stock' : '') + ' (' + AMX.fmtDateCourte(m.date) + ')' }); };
    var bloc = function (titre, n, items, rendu, vide) { return h('div.bloc', [h('div', { text: titre }), h('b', { text: AMX.fmtNombre(n) }), items.length ? h('ul', items.slice(0, 8).map(function (x) { return h('li', [rendu(x)]); }).concat(items.length > 8 ? [h('li.doux', { text: '… et ' + (items.length - 8) + ' autre' + (items.length - 8 > 1 ? 's' : '') })] : [])) : h('div.doux.petit', { text: vide })]); };
    var blocs = [
      bloc('Arrivées — 7 jours', r.arrivees.length, r.arrivees, lienM, 'aucune arrivée vue dans le feed'),
      bloc('Sorties — 7 jours', r.sorties.length, r.sorties, lienM, 'aucune sortie'),
      bloc('Passent 60 jours cette semaine', r.franchissements[60].length, r.franchissements[60], lien, '—'),
      bloc('Passent 90 jours', r.franchissements[90].length, r.franchissements[90], lien, '—'),
      bloc('Passent 180 jours', r.franchissements[180].length, r.franchissements[180], lien, '—'),
      bloc('Démos à écouler', r.demos.length, r.demos, lien, 'démo ≥ ' + AMX.fmtNombre(DEMO_KM) + ' km ou ≥ 180 j : aucun'),
      bloc('Fantômes au DMS (> 2 ans)', r.fantomes.length, r.fantomes, lien, 'rien à nettoyer')
    ];
    this.elRevue.appendChild(h('div.carte-entete', [h('h2', 'Revue de la semaine'), h('span.doux.petit', { text: 'ce qui mérite un coup d\'œil au meeting d\'inventaire' })]));
    this.elRevue.appendChild(h('div.carte-corps', [h('div.neufs-revue', blocs)]));
  };

  VueNeufs.prototype.rendreGroupes = function (liste) {
    var self = this;
    AMX.vider(this.elGroupes);
    var g = groupes(liste, this.mouvements());
    var approCell = function (x) { var cls = x.appro === null ? '' : (x.appro > 90 ? '.long' : (x.appro <= 60 ? '.court' : '')); return h('td.num', [h('span.neufs-appro' + cls, { text: x.appro === null ? (x.enStock ? '∞' : '—') : fmtJours(x.appro), title: x.appro === null ? 'aucune sortie en ' + g.fenetre + ' jours' : x.enStock + ' en stock ÷ ' + x.sorties + ' sortie(s) en ' + g.fenetre + ' j' })]); };
    var entete = h('tr', [h('th', 'Modèle › version'), h('th.num', 'En stock')].concat(TRANCHES.map(function (t) { return h('th.num', { text: t.libelle }); })).concat([h('th.num', 'Sorties ' + g.fenetre + ' j'), h('th.num', 'Jours d\'appro'), h('th.num', 'Âge moyen'), h('th', 'Années')]));
    var corps = h('tbody');
    var rang = function (x, classe, nom) {
      var annees = x.anneeModeles ? Object.keys(x.anneeModeles).sort().map(function (a) { return a + ' ×' + x.anneeModeles[a]; }).join(', ') : '';
      var tr = h('tr.' + classe, [h('td', { text: nom }), h('td.num', { text: x.enStock })].concat(TRANCHES.map(function (t) { return h('td.num', { text: x.tranches[t.id] || '' }); })).concat([h('td.num', { text: x.sorties || '' }), approCell(x), h('td.num', { text: fmtJours(x.ageMoyen) }), h('td', { text: annees })]));
      return tr;
    };
    g.modeles.forEach(function (m) {
      corps.appendChild(rang(m, 'modele', m.modele));
      m.versions.forEach(function (v) {
        var tr = rang(v, 'version', v.version);
        tr.addEventListener('click', function () { self.filtres.modele = v.modele; self.filtres.version = v.version; self.rendreSelects(); self.rendreTable(); self.elTable.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        corps.appendChild(tr);
      });
    });
    corps.appendChild(h('tr.modele', [h('td', 'Total'), h('td.num', { text: g.total.enStock })].concat(TRANCHES.map(function () { return h('td'); })).concat([h('td.num', { text: g.total.sorties || '' }), approCell(g.total), h('td'), h('td')])));
    this.elGroupes.appendChild(h('div.carte-entete', [h('h2', 'Par modèle et version'), h('span.doux.petit', { text: 'jours d\'approvisionnement = en stock ÷ sorties par jour des ' + g.fenetre + ' derniers jours · vert ≤ 60 j, rouge > 90 j' })]));
    this.elGroupes.appendChild(h('div.carte-corps', [h('div.neufs-groupes', { style: { overflowX: 'auto' } }, [h('table.tableau', [h('thead', [entete]), corps])])]));
    if (!g.total.sorties) this.elGroupes.querySelector('.carte-corps').appendChild(h('p.doux.petit', { style: { margin: '8px 0 0' }, text: 'Les sorties se déduisent d\'un feed à l\'autre : les jours d\'approvisionnement apparaissent après quelques jours de feed.' }));
  };

  VueNeufs.prototype.rendreSelects = function () {
    var self = this, liste = this.visibles(), f = this.filtres;
    var remplir = function (sel, valeurs, vide, courant) { AMX.vider(sel); sel.appendChild(h('option', { value: '', text: vide })); valeurs.forEach(function (v) { sel.appendChild(h('option', { value: v[0], text: v[1], selected: courant === v[0] })); }); };
    var ui2 = AMX.ui2 && AMX.ui2();
    /* 25 déc. : le compte d'un menu = ce que la liste montrera avec ce choix (avant : les véhicules sortis étaient comptés aussi). */
    var uniques = function (fn, cle, courant) { var o = {}; (ui2 && cle ? self.filtrees(null, cle) : liste).forEach(function (v) { var k = fn(v); if (k) o[k] = (o[k] || 0) + 1; }); if (ui2 && courant && !o[courant]) o[courant] = 0; return Object.keys(o).sort().map(function (k) { return [k, k + ' (' + o[k] + ')']; }); };
    remplir(this.selModele, uniques(function (v) { return ui2 ? familleDe(v).nom : v.modele; }, ['modele', 'version'], f.modele), 'Tous les modèles', f.modele);
    remplir(this.selVersion, uniques(function (v) { return (ui2 || !f.modele || v.modele === f.modele) ? v.version : ''; }, 'version', f.version), 'Toutes les versions', f.version);
    // Statuts : une pastille par statut présent (sur les véhicules en stock, ou tous si « Inclure les sortis »), avec le compte.
    var base = ui2 ? this.filtrees(null, 'statut') : liste.filter(function (v) { return f.sortis || v.enStock; }), statuts = {}, ordre = [];
    base.forEach(function (v) { var k = String(v.statutLibelle || '').toUpperCase(), s = statutDms(v); if (!statuts[k]) { statuts[k] = { libelle: s.libelle, couleur: s.couleur, n: 0 }; ordre.push(k); } statuts[k].n++; });
    if (f.statut && !statuts[f.statut]) { if (ui2) { statuts[f.statut] = { libelle: f.statut === EN_ROUTE ? 'En route' : f.statut, couleur: f.statut === EN_ROUTE ? 'bleu' : '', n: f.statut === EN_ROUTE ? base.filter(estEnRoute).length : 0 }; ordre.push(f.statut); } else f.statut = ''; }   /* ui2 : un statut choisi reste visible, à 0 */
    var rang = { 'EN-INVENT.': 0, 'DEMO': 1, 'TRANSIT': 2, 'COMMANDE': 3, 'ECH. CONC.': 4 };
    ordre.sort(function (a, b) { var ra = rang[a] === undefined ? 9 : rang[a], rb = rang[b] === undefined ? 9 : rang[b]; return ra - rb || statuts[b].n - statuts[a].n; });
    AMX.vider(this.elStatuts);
    var pastille = function (cle, libelle, n, couleur) {
      return h('button.neufs-statut' + (couleur ? '.' + couleur : '') + (f.statut === cle ? '.actif' : ''), { type: 'button', title: cle ? 'Ne montrer que « ' + libelle + ' »' : 'Tous les statuts', onclick: function () { f.statut = f.statut === cle ? '' : cle; self.rendreSelects(); self.rendreTable(); } }, [couleur ? h('i') : null, h('span', { text: libelle }), h('b', { text: AMX.fmtNombre(n) })]);
    };
    // Disponibilité (11 oct.) : la première chose à voir — disponibles, vendus, échangés, démos (marquage interne ou DMS), exportables
    var enStockBase = (ui2 ? this.filtrees(null, 'dispo') : base).filter(function (v) { return v.enStock; });
    var nDispo = enStockBase.filter(estDisponible).length, parCat = { vendu: 0, echange: 0, demo: 0, livre: 0 }, nExp = enStockBase.filter(function (v) { return estExportable(v) === 'oui'; }).length, nPunch = enStockBase.filter(estPunch).length;
    enStockBase.forEach(function (v) { var c = categorieIndispo(v); if (parCat[c] !== undefined) parCat[c]++; });
    var pastilleDispoF = function (cle, libelle, n, cls, titre) {
      return h('button.neufs-statut' + (cls ? '.' + cls : '') + (f.dispo === cle ? '.actif' : ''), { type: 'button', title: titre, onclick: function () { f.dispo = f.dispo === cle ? '' : cle; self.rendreSelects(); self.rendreTable(); } }, [cls ? h('i') : null, h('span', { text: libelle }), h('b', { text: AMX.fmtNombre(n) })]);
    };
    this.elStatuts.appendChild(h('span.etiquette', { text: 'Disponibilité' }));
    this.elStatuts.appendChild(pastilleDispoF('dispo', 'Disponibles', nDispo, 'dispo-oui', 'En stock, ni vendus, ni échangés, ni démos, ni livrés : à vendre maintenant (les pré-enregistrés en font partie)'));
    if (nPunch || f.dispo === 'punch') this.elStatuts.appendChild(pastilleDispoF('punch', 'Pré-enregistrés', nPunch, 'vert', 'Punchés / pré-enregistrés chez le constructeur, pas vendus (vert) — toujours disponibles'));
    this.elStatuts.appendChild(pastilleDispoF('vendu', 'Vendus', parCat.vendu, 'jaune', 'Marqués vendus par l\'équipe (jaune), ou vendus au DMS — pas encore livrés'));
    this.elStatuts.appendChild(pastilleDispoF('echange', 'Échangés', parCat.echange, 'orange', 'Échangés à un autre concessionnaire — « Trade » (orange)'));
    this.elStatuts.appendChild(pastilleDispoF('demo', 'Démos', parCat.demo, 'bleu', 'En service comme démo / courtoisie (bleu)'));
    if (parCat.livre || f.dispo === 'livre') this.elStatuts.appendChild(pastilleDispoF('livre', 'Livrés', parCat.livre, 'gris', 'Livrés au client, pas encore sortis du DMS (gris)'));
    if (nExp || f.dispo === 'exportable') this.elStatuts.appendChild(pastilleDispoF('exportable', 'Exportables', nExp, 'sarcelle', 'NIV marqués exportables'));
    this.absents = this.calculerAbsentsDms();
    var nAbs = enStockBase.filter(function (v) { return self.absentDms(v); }).length;
    var refP = this.compagnie ? this.referenceAbsents(this.compagnie) : null;
    if (nAbs || f.dispo === 'absentDms') this.elStatuts.appendChild(pastilleDispoF('absentDms', 'Absents du DMS', nAbs, 'rouge', refP && refP.type === 'feuille' ? 'En stock au portail du manufacturier mais pas sur ' + refP.texte + ' (rouge)' : 'En stock au portail du manufacturier mais pas dans l\'export du DMS (rouge) — à vérifier au DMS'));
    this.elStatuts.appendChild(h('span.sep'));
    this.elStatuts.appendChild(h('span.etiquette', { text: 'Statut' }));
    this.elStatuts.appendChild(pastille('', 'Tous', base.length, ''));
    ordre.forEach(function (k) { self.elStatuts.appendChild(pastille(k, statuts[k].libelle, statuts[k].n, statuts[k].couleur)); });
    // (Le choix Détail / Flotte / Tout est la rangée « Type » du haut, 21 oct.)
    // Portail (21 oct.) : Commandes et Ventes déclarées — des pastilles de la liste, plus des onglets. Elles remplacent la
    // table par le panneau correspondant ; un clic sur une pastille de statut ou de disponibilité ramène la table.
    var pv = this.portailVisible(), portail = !this.compagnie || !!PORTAILS[this.compagnie];
    if (portail && !ui2 && (pv.lus.length || pv.commandes.length || pv.ventes.length)) {
      var nCmd = pv.commandes.filter(function (x) { return !commandeAttente(x); }).reduce(function (s, x) { return s + (x.n || 0); }, 0);
      var depuis12 = debut12Mois(), nVentes = pv.ventes.filter(function (x) { return String(x.dateVente) >= depuis12; }).length;
      var pastilleVue = function (vue, libelle, n, titre) {
        return h('button.neufs-statut.portail' + (self.vue === vue ? '.actif' : ''), { type: 'button', 'data-vue': vue, title: titre, onclick: function () { self.choisirVue(self.vue === vue ? 'table' : vue); } }, [h('i'), h('span', { text: libelle }), h('b', { text: AMX.fmtNombre(n) })]);
      };
      this.elStatuts.appendChild(h('span.sep'));
      this.elStatuts.appendChild(h('span.etiquette', { text: 'Portail' }));
      this.elStatuts.appendChild(pastilleVue('commandes', 'Commandes', nCmd, 'Ce qui est commandé chez le manufacturier (en cours, en attente RFO), par modèle'));
      this.elStatuts.appendChild(pastilleVue('ventes', 'Ventes déclarées', nVentes, 'Les ventes déclarées au manufacturier (RDR) sur 12 mois'));
    } else if (this.vue !== 'table' && !(ui2 && portail)) { this.vue = 'table'; }
    // Un filtre touché (disponibilité, statut, menus, recherche) ramène la table si un panneau du portail était affiché.
    var empreinte = JSON.stringify(f);
    if (this.vue !== 'table' && this.empreinteVue !== undefined && empreinte !== this.empreinteVue) { this.vue = 'table'; AMX.memo.ecrire('neufs_vue', 'table'); this.elStatuts.querySelectorAll('button.portail.actif').forEach(function (b) { b.classList.remove('actif'); }); }
    this.empreinteVue = empreinte;
    this.montrerVue();
    var annees = uniques(function (v) { return v.annee; }, 'annee', f.annee === 'ancienne' ? '' : f.annee).reverse();
    remplir(this.selAnnee, [['ancienne', 'Ancienne année-modèle']].concat(annees), 'Toutes les années', f.annee);
    remplir(this.selEmplacement, uniques(function (v) { return v.emplacement; }, 'emplacement', f.emplacement).map(function (o) { return [o[0], o[1].replace(o[0], emplacementTexte(o[0]))]; }), 'Tous les emplacements', f.emplacement);
    remplir(this.selMoteur, uniques(function (v) { return (f.sortis || v.enStock) ? moteurDe(v) : ''; }, 'moteur', f.moteur), 'Tous les moteurs', f.moteur);
    var etiq = {}; (ui2 ? this.filtrees(null, 'etiquette') : liste).forEach(function (v) { if (f.sortis || v.enStock) etiquettesDe(v).forEach(function (k) { etiq[k] = (etiq[k] || 0) + 1; }); });
    remplir(this.selEtiquette, ETIQUETTES_ORDRE.map(function (k) { return [k, ETIQUETTES[k] + ' (' + (etiq[k] || 0) + ')']; }), 'Toutes les notes', f.etiquette);
    // NCP (numéro de compte parc, flotte GM) : « 123456 — Nom du client (n) »
    var ncps = {}; (ui2 ? this.filtrees(null, 'ncp') : liste).forEach(function (v) { if (!(f.sortis || v.enStock)) return; ncpsDe(v).forEach(function (k, i) { ncps[k] = ncps[k] || { nom: '', n: 0, final: i > 0 }; ncps[k].n++; if (!ncps[k].nom && i === 0 && (v.extra || {}).ncpNom) ncps[k].nom = v.extra.ncpNom; if (i === 0) ncps[k].final = false; }); });
    var listeNcp = Object.keys(ncps).sort(function (a, b) { return (ncps[a].final ? 1 : 0) - (ncps[b].final ? 1 : 0) || ncps[b].n - ncps[a].n || a.localeCompare(b); }).map(function (k) { return [k, 'FAN ' + k + (ncps[k].nom ? ' — ' + ncps[k].nom : (ncps[k].final ? ' (utilisateur final)' : '')) + ' (' + ncps[k].n + ')']; });
    if (f.ncp && !ncps[f.ncp]) { if (ui2) { ncps[f.ncp] = { nom: '', n: 0, final: false }; listeNcp.push([f.ncp, 'FAN ' + f.ncp + ' (0)']); } else f.ncp = ''; }
    remplir(this.selNcp, listeNcp, 'Tous les FAN (clients de parc)', f.ncp);
    this.selNcp.classList.toggle('cache', !listeNcp.length);
  };

  /** Ce que les filtres de la liste retiendraient parmi les véhicules cachés par le mode détail / flotte ou la marque. */
  VueNeufs.prototype.filtreesSans = function () {
    var self = this, vus = {};
    this.visibles().forEach(function (v) { vus[v.vin] = true; });
    return this.filtrees(this.visiblesTous().filter(function (v) { return !vus[v.vin]; }));
  };
  /* 25 déc. : `sauf` = n'importe quel filtre, ou une liste. */
  /* v138 : `sauf` ('statut' ou 'dispo') = le filtre à ne pas appliquer, pour compter une pastille (ce qu'on verra en cliquant). */
  VueNeufs.prototype.filtrees = function (source, sauf) {
    var self = this, f = Object.assign({}, this.filtres);
    [].concat(sauf || []).forEach(function (k) { f[k] = ''; });
    var mots = AMX.motsCherches(f.recherche);   /* v138 : même recherche partout (AMX.correspond) */
    if (!this.rechVus || this.rechVus.q !== f.recherche) this.rechVus = { q: f.recherche, m: new WeakMap() };   /* un rendu compte une quinzaine de fois : chaque véhicule n'est comparé au texte tapé qu'une fois */
    var vus = this.rechVus.m;
    if (!this.absents) this.absents = this.calculerAbsentsDms();
    var liste = source || this.visibles();
    var anneeMax = liste.reduce(function (m, v) { return v.enStock ? Math.max(m, Number(v.annee) || 0) : m; }, 0);
    return liste.filter(function (v) {
      if (!f.sortis && !v.enStock) return false;
      if (f.tranche === 'plus60') { if (!plusDe60(v)) return false; }
      else if (f.tranche) { var t = tranche(v.jours); if (!t || t.id !== f.tranche) return false; }
      if (f.modele && v.modele !== f.modele && familleDe(v).nom !== f.modele) return false;
      if (f.version && v.version !== f.version) return false;
      if (f.statut === EN_ROUTE) { if (!estEnRoute(v)) return false; }
      else if (f.statut && String(v.statutLibelle || '').toUpperCase() !== f.statut) return false;
      if (f.annee === 'ancienne') { if (!(Number(v.annee) && Number(v.annee) < anneeMax)) return false; }
      else if (f.annee && String(v.annee) !== f.annee) return false;
      if (f.emplacement && v.emplacement !== f.emplacement) return false;
      if (f.moteur && moteurDe(v) !== f.moteur) return false;
      if (f.etiquette && etiquettesDe(v).indexOf(f.etiquette) < 0) return false;
      if (f.ncp && ncpsDe(v).indexOf(f.ncp) < 0) return false;
      var dispo = f.dispo;
      if (dispo === 'dispo' && !estDisponible(v)) return false;
      if (dispo === 'indispo' && estDisponible(v)) return false;
      if (dispo === 'exportable' && estExportable(v) !== 'oui') return false;
      if (dispo === 'punch' && !estPunch(v)) return false;
      if (dispo === 'absentDms' && !self.absentDms(v)) return false;
      if (MARQUES[dispo] && categorieIndispo(v) !== dispo) return false;
      if (!mots.length) return true;
      if (vus.has(v)) return vus.get(v);
      var mq = marquageDe(v) || {}, oui = AMX.correspond([familleDe(v).nom, familleDe(v).marque, versionCourte(v), v.vin, v.stock, v.marque, v.modele, v.version, v.couleur, v.annee, v.modelNum, v.emplacement, (v.extra || {}).ncp, (v.extra || {}).ncpNom, (v.extra || {}).ncpFinal, (v.extra || {}).commande, (v.extra || {}).code, mq.vendeur, mq.client, mq.localisation, mq.note, moteurDe(v), etiquettesDe(v).map(function (k) { return ETIQUETTES[k]; }).join(' ')], mots);
      vus.set(v, oui);
      return oui;
    });
  };

  /* Origine choisie sans aucun véhicule pour la concession : on le dit au lieu d'une liste vide muette. */
  VueNeufs.prototype.messageOrigineVide = function () {
    var o = this.originesDispo(), c = this.origineCourante();
    if (o[c]) return null;
    var cie = this.compagnie ? nomCie(this.compagnie) : 'ce groupe';
    return c === 'constructeur' ? 'Aucun inventaire du manufacturier pour ' + cie + ' : cliquez le favori « Automax ← Constructeur » sur le portail du manufacturier, connecté (bouton « Portail du constructeur »).' + (o.dms ? ' Le DMS / fichier, lui, a ' + o.dms + ' véhicule' + (o.dms > 1 ? 's' : '') + '.' : '') : 'Aucun inventaire DMS / fichier pour ' + cie + ' : il faut programmer l\'export quotidien du DMS (ou une feuille Google) vers le site.' + (o.constructeur ? ' Le manufacturier, lui, en a ' + o.constructeur + '.' : '');
  };
  function classer(el, c) { el.classList.add(c); return el; }
  VueNeufs.prototype.rendrePortee = function (lignes) {
    var self = this, f = this.filtres, filtres = [], t = (f.recherche || '').trim();
    if (!this.elPortee) return;
    var dispoLib = { dispo: 'Disponibles', indispo: 'Pas disponibles', punch: 'Pré-enregistrés', vendu: 'Vendus', echange: 'Échangés', demo: 'Démos', livre: 'Livrés', exportable: 'Exportables', absentDms: 'Absents du DMS' };
    if (f.dispo) filtres.push(dispoLib[f.dispo] || f.dispo);
    if (f.statut) { var st = this.donnees ? this.donnees.vehicules.filter(function (v) { return String(v.statutLibelle || '').toUpperCase() === f.statut; })[0] : null; filtres.push(f.statut === EN_ROUTE ? 'En route' : 'Statut ' + (st ? statutDms(st).libelle : f.statut)); }
    if (f.modele) filtres.push(f.modele + (f.version ? ' › ' + f.version : ''));
    else if (f.version) filtres.push(f.version);
    if (f.annee) filtres.push(f.annee === 'ancienne' ? 'Ancienne année-modèle' : String(f.annee));
    if (f.tranche) filtres.push(f.tranche === 'plus60' ? 'Plus de 60 jours' : ((TRANCHES.filter(function (x) { return x.id === f.tranche; })[0] || {}).libelle || 'Âge choisi'));
    if (f.moteur) filtres.push(f.moteur);
    if (f.emplacement) filtres.push(emplacementTexte(f.emplacement));
    if (f.etiquette) filtres.push(ETIQUETTES[f.etiquette] || f.etiquette);
    if (f.ncp) filtres.push('FAN ' + f.ncp);
    if (f.sortis) filtres.push('sortis compris');
    if (t) filtres.push('« ' + t + ' »');
    var mode = this.modeFlotte();
    AMX.porteeChiffres(this.elPortee, { n: lignes.length, unite: ['véhicule', 'véhicules'],
      contexte: [this.compagnie ? nomCie(this.compagnie) : 'tout le groupe', ({ dms: 'DMS / fichier', constructeur: 'manufacturier' })[this.origineCourante()] || '', this.aFlotte() ? { detail: 'détail', flotte: 'flotte', tout: 'détail + flotte' }[mode] : '', this.marque || ''],
      filtres: filtres,
      effacer: function () { self.effacerFiltres(); } });
  };
  VueNeufs.prototype.effacerFiltres = function () {
    var f = this.filtres; Object.keys(f).forEach(function (k) { f[k] = typeof f[k] === 'boolean' ? false : ''; });
    this.elRecherche.value = ''; if (this.caseSortis) this.caseSortis.checked = false;
    if (this.marque) { this.marque = ''; AMX.memo.ecrire('neufs_marque', ''); this.rendre(); return; }
    this.rendreSelects(); this.rendreTable();
  };
  /* ------------------------------------------------------------------ v682 (20 déc. 2026) : Neufs, même disposition qu'Occasion */
  var EN_ROUTE = '_ROUTE';   /* filtre de la tuile « En route » (estEnRoute), pas un statut du DMS */
  var TRIS2 = [['jours|1', 'Plus vieux d\'abord'], ['jours|0', 'Plus récents d\'abord'], ['pdsf|0', 'PDSF, du plus bas'], ['pdsf|1', 'PDSF, du plus haut'], ['vehicule|0', 'Véhicule'], ['stock|0', '# stock']];
  function cssNf2() {
    if (document.getElementById('css-nf2')) return;
    document.head.appendChild(h('style', { id: 'css-nf2', text: [
      '.nf2 .neufs-onglets, .nf2.nf2-principal .nf2-retour, .nf2:not(.nf2-principal) .neufs-tete { display: none; }',
      '.nf2-retour { border: 0; background: none; padding: 8px 0 14px; font: inherit; font-size: 16px; font-weight: 600; color: var(--vert-fonce); cursor: pointer; }',
      '.nf2-tuiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; margin-bottom: 14px; }',
      '.nf2-tuile { text-align: left; background: #fff; border: 2px solid transparent; border-radius: 16px; padding: 16px 20px; font: inherit; color: var(--encre); cursor: pointer; min-width: 0; }',
      '.nf2-tuile.total { background: #17212B; color: #fff; } .nf2-tuile.total span, .nf2-tuile.total small { color: #D5DBE1; }',
      '.nf2-tuile:hover { border-color: #D5DBE1; } .nf2-tuile.actif { border-color: var(--vert); }',
      '.nf2-tuile span, .nf2-tuile b, .nf2-tuile small { display: block; } .nf2-tuile span { font-size: 15px; color: #4B5563; }',
      '.nf2-tuile b { font-size: 34px; line-height: 1.15; font-weight: 700; font-variant-numeric: tabular-nums; } .nf2-tuile small { font-size: 14px; color: #4B5563; min-height: 18px; } .nf2-tuile.rouge b { color: #B42318; }',
      '.nf2-afaire { display: flex; flex-wrap: wrap; gap: 6px 20px; margin: 0 4px 14px; font-size: 15px; color: #4B5563; } .nf2-afaire > div { display: flex; flex-wrap: wrap; gap: 4px 14px; }',
      '.nf2-afaire button { border: 0; background: none; padding: 0; font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; color: var(--encre); } .nf2-afaire button.presse { color: #955F10; font-weight: 600; }',
      '.nf2-rangee { display: flex; gap: 10px; margin-bottom: 10px; } .nf2-rangee .recherche { flex: 1 1 260px; min-width: 0; max-width: none; }',
      '.nf2-rangee .saisie, .nf2-rangee .btn { height: 46px; border-radius: 12px; font-size: 15px; } .nf2-rangee select.saisie { flex: 0 1 210px; width: auto; min-width: 0; } .nf2-rangee .recherche .saisie { width: 100%; } .nf2-rangee .btn { flex: none; background: #fff; }',
      '.nf2-filtres { background: #fff; border-radius: 16px; padding: 16px 18px; margin-bottom: 12px; } .nf2-filtres[hidden] { display: none; } .nf2-filtres .neufs-statuts { margin: 12px 0; }',
      '.nf2-champs { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; align-items: end; } .nf2-champs .saisie { height: 42px; width: 100%; font-size: 15px; } .nf2-champs label { font-size: 14px; }',
      '.nf2 .neufs-panneau > .carte.nf2-nu { background: none; border: 0; box-shadow: none; } .nf2 .nf2-nu > .carte-corps { padding: 0; }',
      '.nf2-bascule { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin: 0 0 10px; } .nf2-bascule .lien { border: 0; background: none; font: inherit; font-size: 15px; font-weight: 600; color: var(--vert-fonce); cursor: pointer; padding: 6px 0; }',
      '.nf2-cadre { background: #fff; border-radius: 16px; overflow-x: auto; } .nf2-cadre .nf2-modeles { width: 100%; border-collapse: collapse; font-size: 16px; font-variant-numeric: tabular-nums; }',
      '.nf2-cadre .nf2-modeles th, .nf2-cadre .nf2-modeles td { padding: 0 14px; height: 44px; vertical-align: middle; text-align: right; border-bottom: 1px solid #EDF0F3; white-space: nowrap; } .nf2-cadre .nf2-modeles th:first-child, .nf2-cadre .nf2-modeles tr.marque td { text-align: left; padding-left: 20px; }',
      '.nf2-cadre .nf2-modeles thead th { font-size: 14px; font-weight: 600; color: #4B5563; } .nf2-cadre .nf2-modeles tr.marque td { height: 38px; background: #F4F6F8; font-size: 14px; font-weight: 700; color: #4B5563; } .nf2-cadre .nf2-modeles tfoot th, .nf2-cadre .nf2-modeles tfoot td { font-weight: 700; border-bottom: 0; }',
      '.nf2-cadre .nf2-modeles button { border: 0; background: none; font: inherit; color: inherit; cursor: pointer; padding: 8px 4px; margin: 0 -4px; } .nf2-cadre .nf2-modeles tbody button:hover { text-decoration: underline; text-underline-offset: 3px; } .nf2-cadre .nf2-modeles tbody th button { font-weight: 600; text-align: left; } .nf2-cadre .nf2-modeles .fort { font-weight: 700; } .nf2-cadre .nf2-modeles .rouge { color: #B42318; font-weight: 600; } .nf2-cadre .nf2-modeles .zero { color: #9AA5B1; }',
      '.nf2-cadre .nf2-modeles tbody tr:not(.marque):hover { background: #F8FAFB; }',
      '.nf2-liste { background: #fff; border-radius: 16px; overflow: hidden; }',
      '.nf2-ligne { display: grid; grid-template-columns: 84px minmax(0, 1fr) minmax(130px, .42fr) 108px 70px 176px; gap: 0 18px; align-items: center; padding: 12px 16px; min-height: 78px; border-bottom: 1px solid #EDF0F3; border-left: 5px solid transparent; cursor: pointer; }',
      '.nf2-ligne:last-child { border-bottom: 0; } .nf2-ligne:hover { background: #F8FAFB; } .nf2-ligne.sorti { opacity: .6; }',
      '.nf2-ligne.c-vendu { border-left-color: #F2C200; } .nf2-ligne.c-echange { border-left-color: #F08A24; } .nf2-ligne.c-demo { border-left-color: #2F7FD6; } .nf2-ligne.c-livre { border-left-color: #9AA5B1; } .nf2-ligne.c-punch { border-left-color: #2FA65A; } .nf2-ligne.c-absent { border-left-color: #D92D20; }',
      '.nf2-photo { position: relative; width: 84px; height: 60px; border-radius: 10px; overflow: hidden; background: #F1F4F6; display: flex; align-items: center; justify-content: center; } .nf2-photo > * { max-width: 46px; max-height: 40px; }',
      '.nf2-photo .logo-marque { width: 46px; height: 40px; display: flex; align-items: center; justify-content: center; } .nf2-photo .logo-marque img { max-width: 40px; max-height: 34px; width: auto; height: auto; object-fit: contain; } .nf2-champs > *:has(> .cache) { display: none; }',
      '.nf2-photo img.vue { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; object-fit: cover; opacity: 0; } .nf2-photo.a-photo img.vue { opacity: 1; }',
      '.nf2-nom { font-size: 16px; font-weight: 700; line-height: 1.25; } .nf2-sous { font-size: 14px; color: #4B5563; margin-top: 2px; overflow-wrap: anywhere; } .nf2-sous button { border: 0; background: none; padding: 0; font: inherit; color: inherit; cursor: copy; font-family: ui-monospace, Menlo, monospace; }',
      '.nf2-etat { font-size: 15px; font-weight: 600; } .nf2-etat small { display: block; font-size: 14px; font-weight: 400; color: #4B5563; } .nf2-etat .absent { color: #B42318; } .nf2-etat a { cursor: pointer; text-decoration: underline; }',
      '.nf2-num { text-align: right; font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; } .nf2-num small { display: block; font-size: 13px; font-weight: 400; color: #4B5563; } .nf2-num.rouge { color: #B42318; }',
      '.nf2-gestes { display: flex; gap: 8px; justify-content: flex-end; } .nf2-gestes .btn { font-size: 14px; }',
      '@media (min-width: 1181px) { .nf2-ligne.sans-jours { grid-template-columns: 84px minmax(0, 1fr) minmax(130px, .42fr) 108px 176px; } }',
      '@media (max-width: 1180px) { .nf2-ligne { grid-template-columns: 84px minmax(0, 1fr) minmax(110px, .4fr) 100px 62px; } .nf2-gestes { grid-column: 2 / -1; justify-content: flex-start; margin-top: 8px; } }',
      '@media (max-width: 760px) { .nf2-tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .nf2-tuile.total { grid-column: 1 / -1; } .nf2-tuile { padding: 12px 14px; } .nf2-tuile b { font-size: 28px; }',
      '  .nf2-rangee { flex-wrap: wrap; } .nf2-rangee .recherche { flex: 1 1 100%; } .nf2-rangee select.saisie { flex: 1 1 0; } .nf2-rangee .saisie { font-size: 16px; }',
      '  .nf2-liste { background: none; border-radius: 0; } .nf2-ligne { grid-template-columns: 84px minmax(0, 1fr) auto; gap: 8px 12px; background: #fff; border-radius: 14px; margin-bottom: 10px; border-bottom: 0; padding: 12px; }',
      '  .nf2-ligne .nf2-nom-bloc { grid-column: 2 / -1; } .nf2-etat { grid-column: 1 / 3; } .nf2-num.prix { grid-column: 1 / 3; grid-row: 3; text-align: left; } .nf2-num.prix.sans { display: none; } .nf2-num.jours { grid-column: 3; grid-row: 2; } .nf2-gestes { grid-column: 1 / -1; margin: 0; } .nf2-gestes .btn { flex: 1; height: 42px; } }'
    ].join('\n') }));
  }
  /* 25 déc. : les tuiles suivent TOUS les choix du bas (disponibilité, statut, type, marque, menus, recherche). Chacune ne remplace que
     son propre filtre : on peut donc combiner « Disponibles » et « Plus de 60 jours », et son nombre est ce qu'un clic montrera. */
  VueNeufs.prototype.rendreTuiles2 = function (lignes) {
    var self = this, f = this.filtres, stock = function (v) { return v.enStock; };
    var liste = function (cle, test) { return self.filtrees(null, cle).filter(function (v) { return v.enStock && test(v); }); };
    var enRoute = liste('statut', estEnRoute), dispo = liste('dispo', estDisponible), vieux = liste('tranche', plusDe60), vendus = liste('dispo', function (v) { return categorieIndispo(v) === 'vendu'; });
    var nDispoRoute = dispo.filter(estEnRoute).length, max = vieux.reduce(function (m, v) { return Math.max(m, v.jours || 0); }, 0);
    var nPortail = 0;   /* DMS affiché : ce que le portail GM a en transit et que le DMS n'a pas, mêmes choix */
    if (this.origineCourante() === 'dms' && (this.originesDispo().constructeur)) { var og = this.origine; this.origine = 'constructeur'; try { nPortail = this.filtrees(null, 'statut').filter(routePortail).length; } finally { this.origine = og; } }
    var nSortis = lignes.length - lignes.filter(stock).length, filtre = !!this.marque || Object.keys(f).some(function (k) { return !!f[k]; });
    AMX.vider(this.elTuiles2);
    [[filtre ? 'Selon vos choix' : 'Total', lignes.length, nSortis ? 'dont ' + nSortis + ' sorti' + (nSortis > 1 ? 's' : '') : (filtre ? 'toucher pour tout revoir' : 'neufs dans la liste'), null, '', ''],
      ['Disponibles', dispo.length, nDispoRoute ? 'dont ' + nDispoRoute + ' en route' : 'à vendre', 'dispo', 'dispo', ''],
      ['En route', enRoute.length, nPortail ? '+ ' + nPortail + ' au portail GM' : 'commandés ou en transit', 'statut', EN_ROUTE, ''],
      ['Vendus à livrer', vendus.length, 'encore au stock', 'dispo', 'vendu', ''],
      ['Plus de 60 jours', vieux.length, max ? 'le plus vieux : ' + max + ' jours' : 'aucun', 'tranche', 'plus60', vieux.length ? 'rouge' : '']
    ].forEach(function (t) {
      var actif = !!t[3] && f[t[3]] === t[4];
      self.elTuiles2.appendChild(h('button.nf2-tuile' + (t[3] ? '' : '.total') + (actif ? '.actif' : '') + (t[5] ? '.' + t[5] : ''), { type: 'button', 'aria-pressed': t[3] ? (actif ? 'true' : 'false') : null, onclick: function () { if (!t[3]) { self.effacerFiltres(); return; } f[t[3]] = actif ? '' : t[4]; self.rendreTable(); } }, [h('span', { text: t[0] }), h('b', { text: AMX.fmtNombre(t[1]) }), h('small', { text: t[2] })]));
    });
    /* À régler (absents) et les autres pages de Neufs */
    var lien = function (texte, action, presse) { return h('button' + (presse ? '.presse' : ''), { type: 'button', text: texte, onclick: action }); };
    var s = function (n) { return n > 1 ? 's' : ''; }, regler = [], voir = [], o = this.originesDispo();
    var nA = o.constructeur ? this.nAbsentsDms() : 0, ab = this.absentsConstructeur(), nB = ab ? ab.lignes.length : 0, pv = this.portailVisible() || {};
    if (nA) regler.push(lien(nA + ' absent' + s(nA) + ' du DMS', function () { self.montrer('absentsDms'); }, true));
    if (nB) regler.push(lien(nB + ' absent' + s(nB) + ' du manufacturier', function () { self.montrer('absents'); }, true));
    var page = function (vue) { return function () { self.choisirVue(vue); window.scrollTo(0, 0); }; };
    if ((pv.commandes || []).length) voir.push(lien('Commandes', page('commandes')));
    if ((pv.ventes || []).length) voir.push(lien('Ventes déclarées', page('ventes')));
    voir.push(lien('Analyse', function () { self.montrer('analyse'); }));
    AMX.vider(this.elRegler2);
    if (regler.length) this.elRegler2.appendChild(h('div', [h('span', { text: 'À régler :' })].concat(regler)));
    this.elRegler2.appendChild(h('div', [h('span', { text: 'Voir aussi :' })].concat(voir)));
    var n = ['version', 'annee', 'moteur', 'emplacement', 'etiquette', 'ncp'].filter(function (k) { return f[k]; }).length + (f.sortis ? 1 : 0) + (this.marque ? 1 : 0)
      + (f.dispo && f.dispo !== 'dispo' && f.dispo !== 'vendu' ? 1 : 0) + (f.statut && f.statut !== EN_ROUTE ? 1 : 0);
    this.btnFiltres2.querySelector('span').textContent = 'Filtres' + (n ? ' · ' + n : '');
    this.selTri2.value = this.tri.cle + '|' + (this.tri.desc ? '1' : '0');
  };
  /* 25 déc. : trois façons de lire la même liste — par modèle (d'abord, chez GM), véhicules, tableau détaillé. Un modèle choisi ou une
     recherche montre les véhicules. */
  VueNeufs.prototype.affichage = function () {
    var a = AMX.memo.lire('neufs_affichage', ''), f = this.filtres;
    if (['modeles', 'liste', 'detail'].indexOf(a) < 0) a = AMX.memo.lire('neufs_detail', false) ? 'detail' : (CIES_GM.indexOf(this.compagnie) >= 0 ? 'modeles' : 'liste');
    return a === 'modeles' && (f.modele || (f.recherche || '').trim()) ? 'liste' : a;
  };
  VueNeufs.prototype.bascule2 = function () {
    var self = this, a = this.affichage(), voulu = AMX.memo.lire('neufs_affichage', '') || (CIES_GM.indexOf(this.compagnie) >= 0 ? 'modeles' : ''), f = this.filtres;
    this.elCarteTable.classList.toggle('nf2-nu', a !== 'detail');
    return h('div.nf2-bascule', [a === 'liste' && voulu === 'modeles' && f.modele ? h('button.lien', { type: 'button', text: '‹ Tous les modèles', onclick: function () { f.modele = ''; f.version = ''; self.rendreTable(); } }) : h('span'),
      h('div.segment', { role: 'group', 'aria-label': 'Affichage' }, [['modeles', 'Par modèle'], ['liste', 'Véhicules'], ['detail', 'Tableau détaillé']].map(function (x) {
        return h('button' + (a === x[0] ? '.actif' : ''), { type: 'button', 'aria-pressed': a === x[0] ? 'true' : 'false', text: x[1], onclick: function () { AMX.memo.ecrire('neufs_affichage', x[0]); if (x[0] === 'modeles') { f.modele = ''; f.version = ''; f.recherche = ''; self.elRecherche.value = ''; } self.rendreTable(); } });
      }))]);
  };
  /* 28 déc. (Hawkesbury : « répartis comme la feuille Excel, par groupe de véhicules ») : les groupes et l'ordre
     de la feuille « INVENTAIRE HAWKS ET STMARIE », pour les neufs GM. Un modèle absent d'ici va dans « Autres modèles ». */
  var GROUPES_GM = [['Hummer', ['Hummer EV']], ['Cadillac', ['CT4', 'CT5', 'XT4', 'XT5', 'XT6', 'Escalade', 'Escalade IQ', 'Optiq', 'Lyriq', 'Vistiq']], ['Corvette', ['Corvette']],
    ['Chevrolet — pick-up', ['Colorado', 'Silverado', 'Silverado 1500', 'Silverado 2500', 'Silverado 3500']], ['GMC — pick-up', ['Canyon', 'Sierra', 'Sierra 1500', 'Sierra 2500', 'Sierra 3500']],
    ['Pick-up électriques', ['Silverado EV', 'Sierra EV']], ['Chevrolet — VUS', ['Trax', 'Trailblazer', 'Equinox', 'Blazer', 'Traverse', 'Tahoe', 'Suburban']], ['GMC — VUS', ['Terrain', 'Acadia', 'Yukon', 'Yukon XL']],
    ['Buick', ['Envista', 'Encore GX', 'Envision', 'Enclave']], ['Électriques', ['Bolt', 'Equinox EV', 'Blazer EV']], ['Express et Savana', ['Express', 'Savana']]];
  var RANGS_GM = {}; GROUPES_GM.forEach(function (g, i) { g[1].forEach(function (m, j) { RANGS_GM[m] = { groupe: g[0], rang: i * 100 + j }; }); });
  function groupeGm(nom) { return RANGS_GM[nom] || { groupe: 'Autres modèles', rang: 9900 }; }
  /* Démo encore à vendre (pas vendu au DMS ni chez le manufacturier). */
  function demoAVendre(v) { return v.enStock && categorieIndispo(v) === 'demo' && !/VENDU|SOLD/i.test(String(v.statutLibelle || v.statut || '')) && !(v.extra || {}).venduNonLivre && !venduConstructeur(v); }
  function puceDemo(v) { return v.enStock && categorieIndispo(v) === 'demo' ? h('span.neufs-demo', { text: 'DÉMO' }) : null; }
  function parFamille(liste) {   /* [{ marque, groupe, nom, v: [véhicules] }] : chez GM, dans l'ordre de la feuille ; ailleurs, par marque (la plus grosse d'abord) puis modèle */
    var o = {}, marques = {};
    liste.forEach(function (v) { var f = familleDe(v), k = f.marque + '|' + f.nom; if (!o[k]) { var gm = CIES_GM.indexOf(v.compagnie) >= 0 ? groupeGm(f.nom) : null; o[k] = { marque: f.marque, groupe: gm ? gm.groupe : f.marque, rang: gm ? gm.rang : 1e6, nom: f.nom || 'Modèle à préciser', cle: f.nom, v: [] }; } o[k].v.push(v); marques[f.marque] = (marques[f.marque] || 0) + 1; });
    return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return a.rang - b.rang || marques[b.marque] - marques[a.marque] || a.marque.localeCompare(b.marque) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }); });
  }
  VueNeufs.prototype.rendreModeles2 = function (lignes) {
    var self = this, f = this.filtres, corps = h('tbody'), derniere = null;
    this.elTable.appendChild(this.bascule2());
    var colonnes = [['Disponibles', estDisponible, 'dispo', 'dispo'], ['En route', estEnRoute, 'statut', EN_ROUTE], ['Vendus', function (v) { return categorieIndispo(v) === 'vendu'; }, 'dispo', 'vendu'], ['Démos', function (v) { return categorieIndispo(v) === 'demo'; }, 'dispo', 'demo'], ['+ de 60 j', plusDe60, 'tranche', 'plus60']];
    var enStock = lignes.filter(function (v) { return v.enStock; });
    var ouvrir = function (g, c) { f.modele = g.cle; f.version = ''; if (c) f[c[2]] = c[3]; self.rendreTable(); };
    parFamille(lignes).forEach(function (g) {
      if (g.groupe !== derniere) { derniere = g.groupe; corps.appendChild(h('tr.marque', [h('td', { colspan: 7, text: g.groupe || 'Autre' })])); }
      corps.appendChild(h('tr', [h('th', { scope: 'row' }, [h('button', { type: 'button', text: g.nom, title: 'Voir les véhicules', onclick: function () { if (g.cle) ouvrir(g); } })]), h('td.fort', { text: AMX.fmtNombre(g.v.length) })].concat(colonnes.map(function (c, i) {
        var n = g.v.filter(function (v) { return v.enStock && c[1](v); }).length;
        return h('td' + (i === 4 && n ? '.rouge' : ''), n ? [h('button', { type: 'button', text: AMX.fmtNombre(n), 'aria-label': g.nom + ' — ' + c[0] + ' : ' + n, onclick: function () { if (g.cle) ouvrir(g, c); } })] : [h('span.zero', '·')]);
      }))));
    });
    if (!lignes.length) corps.appendChild(h('tr', [h('td', { colspan: 7, text: this.messageOrigineVide() || 'Aucun véhicule neuf ne correspond.' })]));
    this.elTable.appendChild(h('div.nf2-cadre', [h('table.nf2-modeles', [h('thead', [h('tr', ['Modèle', 'Total'].concat(colonnes.map(function (c) { return c[0]; })).map(function (t) { return h('th', { scope: 'col', text: t }); }))]), corps,
      h('tfoot', [h('tr', [h('th', { scope: 'row', text: 'Total' }), h('td', { text: AMX.fmtNombre(lignes.length) })].concat(colonnes.map(function (c) { return h('td', { text: AMX.fmtNombre(enStock.filter(c[1]).length) }); })))])])]));
  };
  function photoNeuf(v) {
    var boite = h('div.nf2-photo', [AMX.logoMarque ? AMX.logoMarque(v.marque) : null]);
    var p = AMX.photosD2c && AMX.photosD2c.image ? AMX.photosD2c.image(v.vin) : null;
    if (p && p.url) { var img = h('img.vue', { alt: '', loading: 'lazy' }); img.addEventListener('load', function () { if (img.naturalWidth > 1) boite.classList.add('a-photo'); }); img.src = p.url; boite.appendChild(img); }
    return boite;
  }
  VueNeufs.prototype.rendreLignes2 = function (lignes) {
    var self = this, d = this.donnees, marquable = peutMarquer(), n = this.nLignes2 || 150;
    this.elTable.appendChild(this.bascule2());
    if (!lignes.length) {
      var caches = this.filtreesSans();
      this.elTable.appendChild(h('div.neufs-vide', [h('div', { text: this.messageOrigineVide() || 'Aucun véhicule neuf ne correspond.' }), caches.length ? h('p', [h('button.btn', { type: 'button', text: 'Voir les ' + caches.length + ' hors du filtre', onclick: function () { self.flotte = 'tout'; self.marque = ''; self.rendre(); } })]) : null]));
      return;
    }
    var boite = h('div.nf2-liste');
    lignes.slice(0, n).forEach(function (v) {
      var cat = couleurRangee(v), absent = self.absentDms(v), mq = marquageDe(v), km = kmDe(v), pd = pdsfDe(v), st = statutDms(v);
      var venteDe = AMX.ventes && AMX.ventes.parVin ? AMX.ventes.parVin(v.vin) : null, dispo = estDisponible(v), ci = categorieIndispo(v);
      var vendable = v.enStock && !/vendu|echange|livre|sorti/.test(String(v.indisponible || ''));
      var rb = AMX.rabaisD2c ? AMX.rabaisD2c.de(v.vin) : null, tt = rb ? AMX.rabaisD2c.totaux(rb).total : 0;
      var etat = !v.enStock ? 'Sorti le ' + AMX.fmtDateCourte(v.sortiLe) : (dispo ? (cat === 'punch' ? 'Disponible · punché' : 'Disponible') : ((MARQUES[ci] || [])[0] || 'Pas disponible'));
      var ou = [v.enStock && estEnRoute(v) ? 'En route' : '', emplacementTexte(v.emplacement)].filter(Boolean).filter(function (x, i, l) { return l.indexOf(x) === i && x !== 'Stock'; })[0] || '';
      var copier = h('button', { type: 'button', text: String(v.vin || '').slice(-8), title: v.vin + ' — copier', onclick: function (e) { e.stopPropagation(); AMX.copier(v.vin); } });
      var infos = [v.stock ? '#' + v.stock : '', couleurCourte(v.couleur), AMX.fmtNombre(km.km) + ' km'].filter(Boolean).join(' · ');
      var gestes = [
        AMX.ventes && vendable && !venteDe && AMX.ventes.peutDeclarer() ? h('button.btn.petit.primaire', { type: 'button', text: 'Vente', title: 'Déclarer la vente', onclick: function (e) { e.stopPropagation(); AMX.ventes.declarer({ compagnie: v.compagnie, type: 'neuf', vin: v.vin, stock: v.stock, annee: v.annee, marque: v.marque, modele: v.modele, version: v.version, coutant: v.coutFacture, source: 'Inventaire › Neufs', resterIci: true }); } }) : null,
        marquable && v.enStock ? h('button.btn.petit', { type: 'button', text: mq ? 'Modifier' : 'Marquer', title: 'Vendu, échangé, démo, livré, pré-enregistré…', onclick: function (e) { e.stopPropagation(); self.marquer(v); } }) : null].filter(Boolean);
      var ligne = h('div.nf2-ligne' + (CIES_GM.indexOf(self.compagnie) >= 0 ? '.sans-jours' : '') + (v.enStock ? '' : '.sorti') + (absent ? '.c-absent' : (cat ? '.c-' + cat : '')), { role: 'button', tabindex: '0', 'data-vin': v.vin, onclick: function () { self.ouvrir(v); }, onkeydown: function (e) { if (e.target === ligne && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); self.ouvrir(v); } } }, [
        photoNeuf(v),
        h('div.nf2-nom-bloc', [h('div.nf2-nom', [puceDemo(v), h('span', { text: nomCourt(v) })]), h('div.nf2-sous', [infos + ' · ', copier, estFlotte(v) ? ' · Flotte' : '', !self.compagnie ? ' · ' + nomCie(v.compagnie) : ''])]),
        h('div.nf2-etat', [h('span', { text: etat }), ou ? h('small', { text: ou }) : null, absent ? h('small.absent', { text: 'Absent du DMS' }) : null,
          venteDe ? h('small', [h('a', { text: 'Vente ' + venteDe.id, onclick: function (e) { e.stopPropagation(); AMX.aller('ventes', 'liste', { id: venteDe.id }); } })]) : null,
          mq && (mq.vendeur || mq.localisation) ? h('small', { text: [mq.vendeur, mq.localisation].filter(Boolean).join(' · ') }) : null]),
        h('div.nf2-num.prix' + (pd.total ? '' : '.sans'), [pd.total ? AMX.fmtArgent(pd.total) : '—', h('small', { text: tt ? 'rabais −' + AMX.fmtArgent(tt) : 'PDSF' })]),
        CIES_GM.indexOf(self.compagnie) >= 0 ? null : h('div.nf2-num.jours' + ((v.jours || 0) > 90 ? '.rouge' : ''), { title: v.recuLe ? 'Reçu le ' + AMX.fmtDate(v.recuLe) : '' }, [v.jours === null || v.jours === undefined ? '—' : String(v.jours), h('small', { text: 'jours' })]),
        h('div.nf2-gestes', gestes)]);
      void st;
      if (d.gererExclus && AMX.glisserPourRetirer) AMX.glisserPourRetirer(ligne, { texte: 'Retirer du suivi', bouton: false, action: function () { self.exclure(v); } });
      boite.appendChild(ligne);
    });
    this.elTable.appendChild(boite);
    if (lignes.length > n) this.elTable.appendChild(h('p', { style: { textAlign: 'center' } }, [h('button.btn', { type: 'button', text: 'Voir les ' + (lignes.length - n) + ' autres', onclick: function () { self.nLignes2 = 5000; self.rendreTable(); } })]));
  };
  VueNeufs.prototype.rendreTable = function () {
    var self = this, d = this.donnees;
    AMX.vider(this.elTable);
    if (!d) return;
    if (AMX.ui2 && AMX.ui2() && !this.dansSelects) { this.dansSelects = true; try { this.rendreSelects(); } finally { this.dansSelects = false; } }   /* v138 : nombres des pastilles à jour */
    var lignes = this.filtrees();
    var tri = this.tri;
    var valeur = function (v) {
      switch (tri.cle) {
        case 'jours': return v.jours === null || v.jours === undefined ? -1 : v.jours;
        case 'vehicule': return nomVehicule(v);
        case 'couleur': return v.couleur || '';
        case 'emplacement': return emplacementTexte(v.emplacement);
        case 'statut': return statutDms(v).libelle;
        case 'dispo': return estDisponible(v) ? 0 : (MARQUES_ORDRE.indexOf(categorieIndispo(v)) + 1 || 9);
        case 'moteur': return moteurDe(v);
        case 'km': return kmDe(v).km;
        case 'pdsf': return pdsfDe(v).total || 0;
        case 'note': var mq = marquageDe(v); return mq ? [etiquettesDe(v).map(function (k) { return ETIQUETTES[k]; }).join(' '), resumeMarquage(mq), mq.exportable || '', mq.note || ''].join(' ').trim() : '';
        case 'cout': return v.coutFacture || 0;
        case 'detention': return v.coutDetention || 0;
        case 'stock': return v.stock || '';
        default: return v.jours || 0;
      }
    };
    lignes.sort(function (a, b) { var x = valeur(a), y = valeur(b); var r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr'); return tri.desc ? -r : r; });
    this.elCompte.textContent = lignes.length + ' véhicule' + (lignes.length > 1 ? 's' : '');
    if (AMX.ui2 && AMX.ui2()) { this.absents = this.calculerAbsentsDms(); this.rendreOrigine(); this.rendreFlotte(); this.rendreMarques(); this.rendreTuiles2(lignes); this.rendrePortee(lignes); var aff = this.affichage(); if (aff === 'modeles') { this.rendreModeles2(lignes); return; } if (aff === 'liste') { this.rendreLignes2(lignes); return; } this.elTable.appendChild(this.bascule2()); }
    var th = function (cle, texte, num) {
      var el = h('th.tri' + (num ? '.num' : '') + (tri.cle === cle ? '.actif' : ''), { text: texte + (tri.cle === cle ? (tri.desc ? ' ↓' : ' ↑') : '') });
      el.addEventListener('click', function () { if (tri.cle === cle) tri.desc = !tri.desc; else { tri.cle = cle; tri.desc = cle === 'jours' || cle === 'cout' || cle === 'detention'; } AMX.memo.ecrire('neufs_tri', tri); self.rendreTable(); });
      return el;
    };
    var marquable = peutMarquer();
    /* Maxime (12 oct.) : « Marquage » devient « Note », à la fin ; « Reçu le » enlevé (on a les jours) ; le tableau tient dans la page. */
    /* 28 déc. (Hawkesbury) : chez GM, ni Statut DMS, ni jours, ni coût facture dans le tableau — tout reste dans la fiche. */
    var simple = CIES_GM.indexOf(this.compagnie) >= 0;
    var entete = h('tr', [th('stock', '# Stock'), th('vehicule', 'Véhicule'), classer(th('moteur', 'Moteur'), 'col-moteur'), classer(th('couleur', 'Couleur'), 'col-couleur'), th('km', 'Km', true), th('pdsf', 'PDSF', true), th('dispo', 'Disponible'), th('emplacement', 'Emplacement')].concat(simple ? [] : [th('statut', 'Statut DMS'), th('jours', 'Jours', true)]).concat(d.montants && !simple ? [th('cout', 'Coût facture', true), classer(th('detention', 'Détention', true), 'col-detention')] : []).concat([th('note', 'Note')]));
    var corps = h('tbody');
    if (!lignes.length) {
      // Les mêmes filtres sur ce que le mode cache (flotte en mode détail, etc.) : on le dit et on propose de l'afficher
      var caches = this.filtreesSans();
      var vide = h('div.neufs-vide', [h('div', { text: this.messageOrigineVide() || 'Aucun véhicule neuf ne correspond.' })]);
      if (caches.length) {
        var nF = caches.filter(estFlotte).length;
        vide.appendChild(h('p', { style: { margin: '8px 0 0' } }, [h('span', { text: caches.length + ' véhicule' + (caches.length > 1 ? 's' : '') + ' correspond' + (caches.length > 1 ? 'ent' : '') + ' hors du filtre actuel' + (nF ? ' (' + nF + ' en flotte)' : '') + '. ' }), h('a', { text: 'Tout afficher', onclick: function () { self.flotte = 'tout'; AMX.memo.ecrire('neufs_flotte', 'tout'); self.marque = ''; AMX.memo.ecrire('neufs_marque', ''); self.rendre(); } })]));
      }
      corps.appendChild(h('tr', [h('td', { colspan: simple ? 9 : (d.montants ? 13 : 11) }, [vide])]));
    }
    this.absents = this.calculerAbsentsDms();
    lignes.forEach(function (v) {
      var t = tranche(v.jours), s = statutDms(v), mq = marquageDe(v), cat = couleurRangee(v), absent = self.absentDms(v);
      var btnMarq = marquable && v.enStock ? h('button.btn.petit.fantome.neufs-marquer', { type: 'button', text: mq ? 'Modifier' : 'Marquer', title: 'Vendu, échangé, démo, livré, pré-enregistré, exportable, vendeur, client…', onclick: function (e) { e.stopPropagation(); self.marquer(v); } }) : null;
      var details = mq ? [resumeMarquage(mq), mq.note].filter(Boolean).join(' — ') : '';
      var pe = pucesEtiquettes(v), pc = (absent ? [puceAbsentDms(false, self.referenceAbsents(v.compagnie))] : []).concat(puceConstructeur(v, true));
      /* 21 oct. : la vente se déclare dans ScanAutomax (ventes.js) et le script remplit le Livre des ventes. */
      var venteDe = AMX.ventes && AMX.ventes.parVin ? AMX.ventes.parVin(v.vin) : null;
      var vendable = v.enStock && !/vendu|echange|livre|sorti/.test(String(v.indisponible || ''));   /* un neuf déjà marqué vendu / échangé / livré ne se vend pas deux fois */
      var btnVente = AMX.ventes && vendable && !venteDe && AMX.ventes.peutDeclarer() ? h('button.btn.petit.primaire.neufs-vendre', { type: 'button', text: 'Vente', title: 'Déclarer la vente de ce véhicule — ScanAutomax écrit la ligne dans le Livre des ventes', onclick: function (e) { e.stopPropagation(); AMX.ventes.declarer({ compagnie: v.compagnie, type: 'neuf', vin: v.vin, stock: v.stock, annee: v.annee, marque: v.marque, modele: v.modele, version: v.version, coutant: v.coutFacture, source: 'Inventaire › Neufs', resterIci: true }); } }) : null;
      var puceVente = venteDe ? h('span.neufs-marq-chip.vente', { text: 'Vente ' + venteDe.id + (venteDe.client ? ' · ' + venteDe.client : ''), title: 'Déclarée le ' + AMX.fmtDate(venteDe.dateVente) + ' — Vente › Livre des ventes', onclick: function (e) { e.stopPropagation(); AMX.aller('ventes', 'liste', { id: venteDe.id }); } }) : null;
      var cellNote = h('td.marquage.note', [pucePunch(v), puceExportable(v), puceVente].concat(pe).concat([details ? h('div.details', { text: details }) : null, btnMarq, btnVente]));
      var km = kmDe(v), pd = pdsfDe(v);
      var tr = h('tr.rangee' + (v.enStock ? '' : '.sorti') + (cat ? '.marq-' + cat : '') + (absent ? '.absent-dms' : ''), [
        h('td', { text: v.stock || '—' }),
        h('td.vehicule', [h('div.nom', [puceDemo(v), nomVehicule(v), AMX.cfxPastilles ? AMX.cfxPastilles.puce(v.vin) : null, estFlotte(v) ? h('span.badge.ambre.sans-point.neufs-flotte-badge', { text: 'Flotte', title: (v.extra || {}).typeCommande ? 'Commande ' + v.extra.typeCommande + ' (flotte / parcs)' : 'Flotte (portail GM ou # de stock F…)' }) : null]), h('div.vin', { text: v.vin + (v.modelNum ? ' · ' + v.modelNum : '') + (fanTexte(v) ? ' · ' + fanTexte(v) : '') + ((v.extra || {}).code ? ' · évol. ' + v.extra.code : '') }), h('div.sous-ui2', { text: [v.couleur, moteurDe(v)].filter(Boolean).join(' · ') })]),   /* v138 (ui2) : couleur et moteur sous le nom, deux colonnes de moins */
        h('td.col-moteur', { text: moteurDe(v) || '—', title: 'Moteur' }),
        h('td.col-couleur', { text: v.couleur || '—' }),
        h('td.num', [h('span' + (km.source === 'defaut' ? '.km-defaut' : ''), { text: AMX.fmtNombre(km.km) + ' km', title: 'Km ' + KM_SOURCES[km.source] + (km.source === 'defaut' ? ' — cliquez Marquer pour l\'indiquer' : '') })]),
        (function () {
          var rb = AMX.rabaisD2c.de(v.vin), tt = rb ? AMX.rabaisD2c.totaux(rb) : null;
          return h('td.num', [h('div', { text: pd.total ? AMX.fmtArgent(pd.total) : '—', title: pd.pdsf ? 'PDSF ' + AMX.fmtArgent(pd.pdsf) + (pd.transport ? ' + transport ' + AMX.fmtArgent(pd.transport) : '') : 'PDSF (avec transport) lu au portail du manufacturier' }),
            tt && tt.total ? h('div.neufs-rabais', { text: 'rabais −' + AMX.fmtArgent(tt.total), title: 'Rabais affichés sur le site (D2C) :\n' + AMX.rabaisD2c.texte(rb) }) : null]);
        })(),
        h('td.dispo-cell', [pastilleDispo(v), simple && v.enStock && estEnRoute(v) ? h('div.sous', { text: 'En route' }) : null].concat(pc.length ? [h('div.sous', pc)] : [])),
        h('td', { text: emplacementTexte(v.emplacement) || '—', title: v.emplacement || '' })
      ].concat(simple ? [] : [
        h('td', [v.enStock ? h('span.badge.' + s.couleur, { text: s.libelle }) : h('span.badge.gris', { text: 'Sorti le ' + AMX.fmtDateCourte(v.sortiLe) })]),
        h('td.num', [t ? h('span.badge.' + t.couleur + '.sans-point', { text: fmtJours(v.jours), title: v.recuLe ? 'Reçu le ' + AMX.fmtDate(v.recuLe) : '' }) : h('span', '—')])
      ]).concat(d.montants && !simple ? [h('td.num', { text: v.coutFacture ? AMX.fmtArgent(v.coutFacture) : '—' }), h('td.num.col-detention', { text: v.coutDetention ? AMX.fmtArgent(v.coutDetention) : '—' })] : []).concat([cellNote]));
      tr.addEventListener('click', function () { self.ouvrir(v); });
      if (AMX.cfxPastilles) AMX.cfxPastilles.ligne(tr, v.vin);
      /* 2 nov. — retirer en glissant (au doigt, vers la gauche) : le même « Retirer du suivi » que la fiche, réservé aux
         administrateurs, avec sa confirmation. À la souris : la fiche. */
      if (d.gererExclus && AMX.glisserPourRetirer) AMX.glisserPourRetirer(tr, { texte: 'Retirer du suivi', bouton: false, action: function () { self.exclure(v); } });
      corps.appendChild(tr);
    });
    this.elTable.appendChild(h('table.tableau', [h('thead', [entete]), corps]));
  };

  /* 3 déc. (Maxime : « les factures du manufacturier, tu peux les joindre au stock neuf pour qu'on y ait accès visuellement ») :
     la facture GM (rapport RBLD141A de GM Exchange, importée avec les autres rapports GM) dans la fiche d'un neuf GM.
     Chargée à l'ouverture de la fiche (?factureManuf=NIV) ; seulement pour les comptes qui voient les coûts. */
  function blocFactureGm(v) {
    var boite = h('div.neufs-facture-gm', [h('p.doux.petit', { text: 'Recherche de la facture GM…' })]);
    var argent = function (n) { return n === null || n === undefined ? '—' : AMX.fmtArgent(n, 2); };
    AMX.get({ factureManuf: v.vin }, { discret: true, secours: false }).then(function (r) {
      boite.innerHTML = '';
      var f = r && r.factures && r.factures[0];
      if (!f) { boite.appendChild(h('p.doux.petit', { text: r && r.refuse ? 'Réservé aux personnes qui voient les coûts.' : 'Aucune facture GM reçue pour ce NIV (import des rapports GM Exchange : Comptabilité › Recevables manufacturier).' })); return; }
      var paires = [['Facture', f.factureNo], ['Date', f.dateTr ? AMX.fmtDate(f.dateTr) : ''], ['Expédié', f.expedie ? AMX.fmtDate(f.expedie) : ''], ['Commande', f.commande],
        ['PDSF total', argent(f.pdsf)], ['Montant équipement', argent(f.montantEquipement)], ['Transport', argent(f.transport)], ['Programme d\'excellence', f.excellence ? argent(f.excellence) : ''],
        ['Taxes', argent(f.taxes)], ['Total facturé', argent(f.total)], ['Net (avant taxes)', argent(f.net)], ['Mémo (retenue)', f.memo ? argent(f.memo) : ''],
        ['Fin du financement gratuit', f.finTran ? AMX.fmtDate(f.finTran) : ''], ['Début des intérêts', f.debInt ? AMX.fmtDate(f.debInt) : ''], ['Banque', f.banque]];
      boite.appendChild(h('dl', paires.filter(function (p) { return p[1] && p[1] !== '—'; }).map(function (p) { return [h('dt', { text: p[0] }), h('dd', { text: String(p[1]) })]; })));
      if ((f.options || []).length) boite.appendChild(h('table.neufs-table', { style: { marginTop: '8px', fontSize: '12px' } }, [
        h('thead', [h('tr', [h('th', 'Code'), h('th', 'Description'), h('th', { style: { textAlign: 'right' } }, 'PDSF'), h('th', { style: { textAlign: 'right' } }, 'Montant')])]),
        h('tbody', f.options.map(function (o) { return h('tr', [h('td', { text: o.code }), h('td', { text: o.description }), h('td', { style: { textAlign: 'right' }, text: argent(o.pdsf) }), h('td', { style: { textAlign: 'right' }, text: argent(o.montant) })]); }))]));
      var brut = h('pre', { style: { display: 'none', fontSize: '11px', lineHeight: '1.3', overflowX: 'auto', background: 'var(--fond-2, #f6f6f4)', padding: '8px', borderRadius: '6px' }, text: f.texte || '' });
      boite.appendChild(h('div', { style: { marginTop: '6px', display: 'flex', gap: '8px' } }, [
        h('button.btn.petit', { type: 'button', text: 'Voir la facture telle quelle', onclick: function () { brut.style.display = brut.style.display === 'none' ? 'block' : 'none'; } }),
        h('button.btn.petit', { type: 'button', text: 'Imprimer', onclick: function () { var w = window.open('', '_blank'); if (!w) return; w.document.write('<pre style="font:12px/1.3 monospace">' + String(f.texte || '').replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</pre>'); w.document.close(); w.print(); } })]));
      boite.appendChild(brut);
      if (r.factures.length > 1) boite.appendChild(h('p.doux.petit', { text: (r.factures.length - 1) + ' facture(s) plus ancienne(s) pour ce NIV (avis de crédit ou refacturation).' }));
    }, function () { boite.innerHTML = ''; boite.appendChild(h('p.doux.petit', { text: 'Facture GM indisponible pour l\'instant.' })); });
    return boite;
  }
  function estMarqueGm(v) { return /^(CHEVROLET|GMC|BUICK|CADILLAC|CHEV)/i.test(String(v.marque || '')) || /^(STM|HAWKS)$/.test(String(v.compagnie || '').toUpperCase()); }

  VueNeufs.prototype.ouvrir = function (v) {
    var d = this.donnees || {}, t = tranche(v.jours), s = statutDms(v), x = v.extra || {};
    var dl = function (paires) { return h('dl', paires.filter(function (p) { return p[1] !== '' && p[1] !== null && p[1] !== undefined; }).map(function (p) { return [h('dt', { text: p[0] }), h('dd', { text: String(p[1]) })]; })); };
    var mouv = (d.mouvements || []).filter(function (m) { return m.vin === v.vin; }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    /* 16 nov. (Maxime : « les photos doivent suivre » ; « le window sticker doit être automatique pour tous les produits GM et
       Chrysler / RAM ») : les photos du site de la concession (D2C) et de l'app, et l'étiquette d'origine du constructeur. */
    var stk = AMX.sticker ? AMX.sticker(v.vin, [v.marque, v.modele, nomVehicule(v)].join(' ')) : null;
    var gauche = h('div', [
      AMX.blocPhotosVehicule ? h('h4', 'Photos') : null,
      AMX.blocPhotosVehicule ? AMX.blocPhotosVehicule(v.vin, { vide: 'Aucune photo de ce véhicule sur le site de la concession.' }) : null,
      stk ? h('div', { style: { margin: '8px 0 4px' } }, [h('a.btn.petit', { href: stk.url, target: '_blank', rel: 'noopener', title: 'Étiquette d\'origine du constructeur (' + stk.source + '), en PDF', text: 'Window sticker ↗' })]) : null,
      d.montants && estMarqueGm(v) ? h('h4', 'Facture GM') : null,
      d.montants && estMarqueGm(v) ? blocFactureGm(v) : null,
      h('h4', 'Véhicule'),
      dl([['NIV', v.vin], ['# Stock', v.stock], ['Moteur', moteurDe(v)], ['Km', AMX.fmtNombre(kmDe(v).km) + ' km (' + KM_SOURCES[kmDe(v).source] + ')'], ['Code modèle', v.modelNum], ['Type', typeUnite(v) === 'flotte' ? 'Flotte' + (x.typeCommande ? ' (' + x.typeCommande + ')' : '') : (x.typeCommande ? 'Détail (' + x.typeCommande + ')' : '')], ['FAN / NCP (compte parc)', x.ncp ? x.ncp + (x.ncpNom ? ' — ' + x.ncpNom : '') : ''], ['FAN utilisateur final', x.ncpFinal], ['Commande', x.commande], ['Évolution (code GM)', x.code ? x.code + (x.etape ? ' — ' + x.etape : '') : ''], ['Livraison prévue (ETA)', x.eta ? AMX.fmtDate(x.eta) : ''], ['Série', x.serie], ['Carrosserie', v.carrosserie === 'T' ? 'Camion / VUS' : (v.carrosserie === 'C' ? 'Auto' : '')], ['Groupe', x.groupe], ['Couleur', v.couleur + (v.couleurCode ? ' (' + v.couleurCode + ')' : '')], ['Intérieur', v.couleurInt], ['Cylindres', x.cylindres], ['Transmission', x.transmission], ['Carburant', x.carburant]]),
      h('h4', { text: origineDe(v) === 'constructeur' ? 'Au portail du constructeur' : 'Au DMS / fichier' }),
      dl([['Statut', s.libelle + (v.statut ? ' (' + v.statut + ')' : '')], ['Emplacement', v.emplacement], ['Reçu le', v.recuLe ? AMX.fmtDate(v.recuLe) : ''], ['Jours en stock', fmtJours(v.jours)], ['Sorti le', v.sortiLe ? AMX.fmtDate(v.sortiLe) : ''], ['Mémo', v.memo], ['Vu dans le feed', (v.premiereVue ? 'du ' + AMX.fmtDate(v.premiereVue) : '') + (v.derniereVue ? ' au ' + AMX.fmtDate(v.derniereVue, true) : '')]]),
      (v.options || []).length || (v.ensembles || []).length ? h('h4', 'Options et ensembles') : null,
      (v.options || []).length || (v.ensembles || []).length ? h('div.neufs-options', (v.ensembles || []).map(function (o) { return h('span', { text: 'Ensemble ' + o }); }).concat((v.options || []).map(function (o) { return h('span', { text: o }); }))) : null,
      (x.accessoiresUsine || []).length ? h('h4', 'Accessoires d\'usine') : null,
      (x.accessoiresUsine || []).length ? h('div.neufs-options', x.accessoiresUsine.map(function (o) { return h('span', { text: o }); })) : null,
      (x.accessoiresConc || []).length ? h('h4', 'Accessoires concessionnaire') : null,
      (x.accessoiresConc || []).length ? h('div.neufs-options', x.accessoiresConc.map(function (o) { return h('span', { text: o }); })) : null
    ]);
    var mq = marquageDe(v);
    var droite = h('div', [
      h('h4', 'Disponibilité'),
      h('div.neufs-dispo-fiche', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '8px' } }, [pastilleDispo(v, true), pucePunch(v), puceExportable(v)].concat(this.absentDms(v) ? [puceAbsentDms(true, this.referenceAbsents(v.compagnie))] : []).concat(puceConstructeur(v)).concat(pucesEtiquettes(v))),
      this.absentDms(v) ? h('p.neufs-absent-dms', { text: (function (ref) { return ref && ref.type === 'feuille' ? 'En stock au portail du manufacturier (livré au concessionnaire) mais absent de ' + ref.texte + ' : à vérifier (réception non saisie au DMS, mauvais NIV, ou véhicule déjà vendu).' : 'En stock au portail du manufacturier (livré au concessionnaire) mais absent de l\'export du DMS : à vérifier au DMS (réception non saisie, mauvais NIV, ou véhicule déjà vendu côté DMS).'; })(this.referenceAbsents(v.compagnie)) }) : null,
      v.absentDmsNonCompare ? h('p.doux.petit', { style: { margin: '0 0 10px' }, text: v.absentDmsNonCompare === 'flotte' ? 'Unité de flotte : la feuille Google de référence ne liste que le détail, pas de comparaison au DMS pour l\'instant.' : 'Reçu après la dernière mise à jour de la feuille Google : pas encore comparé au DMS.' }) : null,
      mq ? dl([['Vendeur', mq.vendeur], ['Client', mq.client], ['Livraison', mq.livraison ? AMX.fmtDate(mq.livraison) : ''], ['Localisation', mq.localisation], ['Notes', etiquettesDe(v).map(function (k) { return ETIQUETTES[k]; }).join(', ')], ['Note', mq.note], ['Marqué', (mq.par ? 'par ' + mq.par : '') + (mq.le ? ' le ' + AMX.fmtDate(mq.le, true) : '')]]) : h('p.doux.petit', { style: { margin: '6px 0 0' }, text: v.enStock ? 'Aucun marquage interne : ce que le DMS / le portail dit fait foi.' : 'Sorti du feed.' }),
      (function () { var rd = rdrDe(v), cmd = commandeTexte(v), pdf = pdsfDe(v); return (cmd || rd || pdf.total) ? h('div', [h('h4', 'Chez le manufacturier'), dl([['Commande', cmd], ['Vendu chez le manufacturier', venduConstructeur(v) ? 'Oui' : 'Non'], ['RDR déclaré', rd ? AMX.fmtDate(rd.dateVente) + (rd.typeVente ? ' · ' + rd.typeVente : '') + (rd.client ? ' · ' + rd.client : '') : ''], ['PDSF', pdf.pdsf ? AMX.fmtArgent(pdf.pdsf) + (pdf.transport ? ' + transport ' + AMX.fmtArgent(pdf.transport) + ' = ' + AMX.fmtArgent(pdf.total) : '') : (pdf.total ? AMX.fmtArgent(pdf.total) : '')]])]) : null; })(),
      (function () { var rb = AMX.rabaisD2c.de(v.vin); return rb ? h('div', [h('h4', 'Rabais affichés sur le site (D2C)'), h('ul.neufs-rabais-liste', rb.map(function (x) { return h('li', [h('span', { text: x.nom }), h('b', { text: ' −' + AMX.fmtArgent(x.montant) }), x.comptant ? h('span.doux', { text: ' · achat comptant seulement' }) : null, x.source ? h('span.doux', { text: ' · ' + x.source }) : null]); }))]) : null; })(),
      h('h4', 'Vieillissement'),
      h('div', [t ? h('span.badge.' + t.couleur, { text: t.libelle + ' — ' + fmtJours(v.jours) }) : h('span.doux', '—')]),
      d.montants ? h('h4', 'Coûts') : null,
      d.montants ? h('div.neufs-prix', [
        h('div.tuile', [h('div.l', 'Coût facture'), h('div.v', { text: v.coutFacture ? AMX.fmtArgent(v.coutFacture) : '—' })]),
        h('div.tuile', [h('div.l', 'Coût calculé'), h('div.v', { text: v.coutCalc ? AMX.fmtArgent(v.coutCalc) : '—' })]),
        h('div.tuile', [h('div.l', 'Holdback'), h('div.v', { text: v.holdback ? AMX.fmtArgent(v.holdback) : '—' })]),
        h('div.tuile', [h('div.l', 'PDI'), h('div.v', { text: v.pdi ? AMX.fmtArgent(v.pdi) : '—' })]),
        h('div.tuile', [h('div.l', 'Frais de vente'), h('div.v', { text: v.coutVente ? AMX.fmtArgent(v.coutVente) : '—' })]),
        h('div.tuile', [h('div.l', 'Détention (' + ((d.parametres || {}).tauxPlan || 5) + ' %)'), h('div.v', { text: v.coutDetention ? AMX.fmtArgent(v.coutDetention) : '—' })])
      ]) : null,
      v.prix ? h('p', { text: 'Prix affiché au DMS : ' + AMX.fmtArgent(v.prix) }) : null,
      h('h4', 'Mouvements'),
      mouv.length ? h('ul', { style: { margin: 0, paddingLeft: '16px', fontSize: '12.5px' } }, mouv.map(function (m) { return h('li', { text: AMX.fmtDate(m.date) + ' — ' + ({ initial: 'premier feed', arrivee: 'arrivée', sortie: 'sortie' + (m.jours !== null && m.jours !== undefined ? ' après ' + fmtJours(m.jours) : ''), retour: 'retour' }[m.type] || m.type) }); })) : h('p.doux.petit', 'aucun mouvement enregistré')
    ]);
    var self = this;
    var boutons = [];
    if (d.gererExclus) boutons.push({ texte: 'Retirer du suivi', classe: 'danger fantome', action: function (fermer) { fermer(); self.exclure(v); return false; } });
    if (this.peutDemanderEchange(v)) boutons.push({ texte: 'Demander un échange…', classe: 'fantome neufs-demander-echange', action: function (fermer) { fermer(); self.demanderEchange(v); return false; } });
    if (peutMarquer() && v.enStock) boutons.push({ texte: mq ? 'Modifier le marquage' : 'Marquer (vendu, échangé, démo…)', classe: 'primaire', action: function (fermer) { fermer(); self.marquer(v); return false; } });
    if (AMX.ventes && v.enStock && !/vendu|echange|livre|sorti/.test(String(v.indisponible || '')) && !AMX.ventes.parVin(v.vin) && AMX.ventes.peutDeclarer()) boutons.push({ texte: 'Déclarer la vente', classe: 'primaire neufs-vendre', action: function (fermer) { fermer(); AMX.ventes.declarer({ compagnie: v.compagnie, type: 'neuf', vin: v.vin, stock: v.stock, annee: v.annee, marque: v.marque, modele: v.modele, version: v.version, coutant: v.coutFacture, source: 'Inventaire › Neufs', resterIci: true }); return false; } });   /* 21 oct. */
    boutons.push({ texte: 'Fermer', action: function (fermer) { fermer(); } });
    AMX.modale({ titre: nomVehicule(v) + (v.stock ? ' — # ' + v.stock : ''), corps: h('div.neufs-fiche', [gauche, droite]), large: true, boutons: boutons });
  };

  /* Marquer un neuf : vendu (vert) / échangé (orange) / démo (bleu), exportable oui / non, une note — ce que l'équipe sait
     avant que Global Connect ou le DMS le montre. Tout utilisateur de la concession peut le faire (Maxime, 11 oct.). */
  /* Vendeurs et localisations déjà saisis dans la concession (listes de suggestions du formulaire). */
  VueNeufs.prototype.suggestionsMarquage = function (cie) {
    var d = this.donnees || {}, vendeurs = {}, locs = {};
    (d.vehicules || []).forEach(function (x) { var m = marquageDe(x); if (!m || (cie && x.compagnie !== cie)) return; if (m.vendeur) vendeurs[m.vendeur] = (vendeurs[m.vendeur] || 0) + 1; if (m.localisation) locs[m.localisation] = (locs[m.localisation] || 0) + 1; });
    var tri = function (o) { return Object.keys(o).sort(function (a, b) { return o[b] - o[a] || a.localeCompare(b, 'fr'); }); };
    var locDefaut = (d.marquage && d.marquage.localisations && d.marquage.localisations.length) ? d.marquage.localisations : LOCALISATIONS_DEFAUT;
    return { vendeurs: tri(vendeurs), localisations: locDefaut.concat(tri(locs).filter(function (l) { return locDefaut.indexOf(l) < 0; })) };
  };
  VueNeufs.prototype.marquer = function (v) {
    var self = this, m = marquageDe(v) || {};
    var etat = { statut: MARQUES[m.statut] ? m.statut : '', punch: m.punch === 'oui' || m.punch === 'non' ? m.punch : '', exportable: m.exportable === 'oui' || m.exportable === 'non' ? m.exportable : '' };
    var segStatut = h('div.segment.bloc', { role: 'group', 'aria-label': 'Marquage' }), segPunch = h('div.segment.bloc', { role: 'group', 'aria-label': 'Pré-enregistré' }), segExp = h('div.segment.bloc', { role: 'group', 'aria-label': 'Exportable' });
    var apercu = h('div.apercu');
    var sugg = this.suggestionsMarquage(v.compagnie), id = 'marq-' + Date.now();
    var listeV = h('datalist#' + id + '-v', sugg.vendeurs.map(function (x) { return h('option', { value: x }); }));
    var listeL = h('datalist#' + id + '-l', sugg.localisations.map(function (x) { return h('option', { value: x }); }));
    var champ = function (nom, cls, attrs) { return h('input.saisie.' + cls, Object.assign({ type: 'text', autocomplete: 'off', oninput: function () { rendre(); } }, attrs)); };
    var vendeur = champ('vendeur', 'marq-vendeur', { value: m.vendeur || '', placeholder: 'Sam, Martin, House…', maxlength: '80', list: id + '-v' });
    var client = champ('client', 'marq-client', { value: m.client || '', placeholder: 'Nom du client', maxlength: '80' });
    var livraison = h('input.saisie.marq-livraison', { type: 'date', value: m.livraison || '', onchange: function () { rendre(); } });
    var localisation = champ('localisation', 'marq-localisation', { value: m.localisation || '', placeholder: 'Showroom, STE, Lacolle, Dorais, 320…', maxlength: '80', list: id + '-l' });
    var note = h('input.saisie.marq-note', { type: 'text', value: m.note || '', placeholder: 'Essai routier, accessoires… (facultatif)', maxlength: '300', autocomplete: 'off', oninput: function () { rendre(); } });
    var kmActuel = kmDe(v);
    var km = h('input.saisie.marq-km', { type: 'number', min: '0', step: '1', inputmode: 'numeric', value: m.km !== null && m.km !== undefined && m.km !== '' ? String(m.km) : '', placeholder: kmActuel.source === 'marquage' ? '' : AMX.fmtNombre(kmActuel.km) + ' (' + KM_SOURCES[kmActuel.source] + ')', oninput: function () { rendre(); } });
    etat.etiquettes = etiquettesDe(v).slice();
    var elEtiquettes = h('div.etiquettes');
    var lire = function () { return { statut: etat.statut, punch: etat.punch, exportable: etat.exportable, vendeur: vendeur.value.trim(), client: client.value.trim(), livraison: livraison.value || '', localisation: localisation.value.trim(), note: note.value.trim(), km: km.value.trim(), etiquettes: etat.etiquettes.slice() }; };
    var simule = function () { return Object.assign({}, v, { marquage: lire() }); };
    var rendre = function () {
      AMX.vider(segStatut); AMX.vider(segPunch); AMX.vider(segExp); AMX.vider(apercu);
      [['', 'Disponible', ''], ['vendu', 'Vendu', 'jaune'], ['echange', 'Échangé (trade)', 'orange'], ['demo', 'Démo', 'bleu'], ['livre', 'Livré', 'gris']].forEach(function (o) {
        segStatut.appendChild(h('button' + (etat.statut === o[0] ? '.actif' : '') + (o[2] ? '.' + o[2] : ''), { type: 'button', 'data-statut': o[0], onclick: function () { etat.statut = o[0]; rendre(); } }, [h('span', { text: o[1] })]));
      });
      [['', 'Pas indiqué', ''], ['oui', 'Pré-enregistré (punch)', 'vert'], ['non', 'Pas punché', 'non']].forEach(function (o) {
        segPunch.appendChild(h('button' + (etat.punch === o[0] ? '.actif' : '') + (o[2] ? '.' + o[2] : ''), { type: 'button', 'data-punch': o[0], onclick: function () { etat.punch = o[0]; rendre(); } }, [h('span', { text: o[1] })]));
      });
      [['', 'Pas indiqué', ''], ['oui', 'Exportable', 'oui'], ['non', 'Non exportable', 'non']].forEach(function (o) {
        segExp.appendChild(h('button' + (etat.exportable === o[0] ? '.actif' : '') + (o[2] ? '.' + o[2] : ''), { type: 'button', 'data-exportable': o[0], onclick: function () { etat.exportable = o[0]; rendre(); } }, [h('span', { text: o[1] })]));
      });
      AMX.vider(elEtiquettes);
      ETIQUETTES_ORDRE.forEach(function (k) { elEtiquettes.appendChild(h('button' + (etat.etiquettes.indexOf(k) >= 0 ? '.actif' : ''), { type: 'button', 'data-etiquette': k, text: ETIQUETTES[k], onclick: function () { var i = etat.etiquettes.indexOf(k); if (i >= 0) etat.etiquettes.splice(i, 1); else etat.etiquettes.push(k); rendre(); } })); });
      var sim = simule();
      apercu.appendChild(h('span.doux.petit', { text: 'Résultat : ' })); apercu.appendChild(pastilleDispo(sim)); var pp = pucePunch(sim); if (pp) apercu.appendChild(pp); var pe = puceExportable(sim); if (pe) apercu.appendChild(pe); pucesEtiquettes(sim).forEach(function (c) { apercu.appendChild(c); });
      var kmS = kmDe(sim); apercu.appendChild(h('span.doux.petit', { text: AMX.fmtNombre(kmS.km) + ' km (' + KM_SOURCES[kmS.source] + ')' }));
      var r = resumeMarquage(sim.marquage); if (r) apercu.appendChild(h('span.doux.petit', { text: r }));
    };
    var corps = h('div.neufs-marquage-form', [
      h('p.doux', { style: { margin: '0 0 10px', fontSize: '12.5px', lineHeight: '1.5' }, text: 'Ce que l\'équipe sait avant Global Connect / le DMS — l\'ancienne feuille Google. Vendu (jaune), échangé à un autre concessionnaire (orange), démo (bleu) ou livré (gris) : plus disponible. Pré-enregistré (vert) : punché, pas vendu, toujours disponible. Visible par tous les utilisateurs de ' + nomCie(v.compagnie) + '.' }),
      h('label', 'Marquage'), segStatut,
      h('div.grille', [h('div', [h('label', 'Pré-enregistré'), segPunch]), h('div', [h('label', 'Exportable'), segExp])]),
      h('div.grille', [h('div', [h('label', 'Vendeur'), vendeur, listeV]), h('div', [h('label', 'Client'), client])]),
      h('div.grille', [h('div', [h('label', 'Date de livraison'), livraison]), h('div', [h('label', 'Localisation'), localisation, listeL])]),
      h('div.grille', [h('div', [h('label', 'Km'), km]), h('div', [h('label', 'Notes (menu)'), elEtiquettes])]),
      h('label', 'Note libre'), note,
      apercu,
      m.par ? h('p.doux.petit', { style: { margin: '10px 0 0' }, text: 'Dernier marquage par ' + m.par + (m.le ? ' le ' + AMX.fmtDate(m.le, true) : '') }) : null
    ]);
    rendre();
    var boutons = [];
    if (marquageDe(v)) boutons.push({ texte: 'Effacer le marquage', classe: 'danger fantome', action: function () { return self.enregistrerMarquage(v, {}); } });
    boutons.push({ texte: 'Annuler', action: function (fermer) { fermer(); } });
    boutons.push({ texte: 'Enregistrer', classe: 'primaire', action: function () { return self.enregistrerMarquage(v, lire()); } });
    AMX.modale({ titre: 'Marquer — ' + nomVehicule(v) + (v.stock ? ' · # ' + v.stock : ''), corps: corps, boutons: boutons, large: true });
  };
  VueNeufs.prototype.enregistrerMarquage = function (v, donnees) {
    var self = this;
    var corps = { action: 'neufsMarquer', compagnie: v.compagnie, vin: v.vin };
    ['statut', 'punch', 'exportable', 'vendeur', 'client', 'livraison', 'localisation', 'note', 'km'].forEach(function (c) { corps[c] = (donnees || {})[c] || ''; });
    corps.etiquettes = (donnees && donnees.etiquettes) ? donnees.etiquettes.join(',') : '';
    return AMX.post(corps).then(function (r) {
      AMX.verifier(r, 'Marquage refusé.');
      var mq = r.marquage || null;
      (self.donnees && self.donnees.vehicules || []).forEach(function (x) { if (x.compagnie === v.compagnie && x.vin === v.vin) { x.marquage = mq; x.indisponible = raisonIndispo(x); x.disponible = x.indisponible === ''; } });
      v.marquage = mq; v.indisponible = raisonIndispo(v); v.disponible = v.indisponible === '';
      AMX.toast(mq ? nomVehicule(v) + ' — ' + (MARQUES[mq.statut] ? MARQUES[mq.statut][0] : (mq.punch === 'oui' ? 'pré-enregistré, disponible' : 'disponible')) + (mq.exportable ? ' · ' + EXPORTABLES[mq.exportable].toLowerCase() : '') : nomVehicule(v) + ' — marquage effacé, disponible', 'ok');
      self.rendre();
      if (AMX.rafraichirSousBarre) AMX.rafraichirSousBarre();
      return true;
    }).catch(function (e) { AMX.toast('Marquage impossible — ' + AMX.erreurTexte(e), 'erreur'); return false; });
  };

  VueNeufs.prototype.exporter = function () {
    var self = this, d = this.donnees || {}, lignes = this.filtrees();
    if (!lignes.length) { AMX.toast('Aucun véhicule à exporter.', 'attention'); return; }
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var rows = lignes.map(function (v) {
      var mq = marquageDe(v) || {}, rI = raisonIndispo(v);
      var r = { 'Concession': nomCie(v.compagnie), 'Origine': ORIGINES[origineDe(v)], '# Stock': v.stock, 'NIV': v.vin, 'Année': v.annee, 'Marque': v.marque, 'Modèle': v.modele, 'Code modèle': v.modelNum, 'Version': v.version, 'Couleur': v.couleur, 'Code couleur': v.couleurCode, 'Intérieur': v.couleurInt, 'Moteur': moteurDe(v), 'Km': kmDe(v).km, 'Source km': KM_SOURCES[kmDe(v).source], 'PDSF': pdsfDe(v).pdsf, 'Transport': pdsfDe(v).transport, 'PDSF + transport': pdsfDe(v).total, 'Rabais (site D2C)': (function () { var rb = AMX.rabaisD2c.de(v.vin); return rb ? AMX.rabaisD2c.totaux(rb).total : ''; })(), 'Détail des rabais': (function () { var rb = AMX.rabaisD2c.de(v.vin); return rb ? AMX.rabaisD2c.texte(rb).replace(/\n/g, ' · ') : ''; })(), 'Disponible': rI ? 'Non — ' + (RAISONS[rI] || rI) : 'Oui', 'Vendu chez le manufacturier': venduConstructeur(v) ? 'Oui' : '', 'Absent du DMS': self.absentDms(v) ? 'Oui' : '', 'Commande': commandeTexte(v), 'RDR': (function () { var r = rdrDe(v); return r ? String(r.dateVente || '') + (r.typeVente ? ' ' + r.typeVente : '') : ''; })(), 'Marquage': MARQUES[mq.statut] ? MARQUES[mq.statut][0] : '', 'Pré-enregistré': mq.punch === 'oui' ? 'Oui' : (mq.punch === 'non' ? 'Non' : ''), 'Exportable': EXPORTABLES[mq.exportable] || '', 'Notes': etiquettesDe(v).map(function (k) { return ETIQUETTES[k]; }).join(', '), 'Vendeur': mq.vendeur || '', 'Client': mq.client || '', 'Livraison': mq.livraison || '', 'Localisation': mq.localisation || '', 'Note marquage': mq.note || '', 'Marqué par': mq.par || '', 'Marqué le': mq.le ? String(mq.le).slice(0, 10) : '', 'Emplacement': v.emplacement, 'Statut': statutDms(v).libelle, 'Type': typeUnite(v) === 'flotte' ? 'Flotte' : (typeUnite(v) ? 'Détail' : ''), 'FAN (NCP)': (v.extra || {}).ncp || '', 'Client de parc': (v.extra || {}).ncpNom || '', 'FAN utilisateur final': (v.extra || {}).ncpFinal || '', 'Évolution GM': (v.extra || {}).code || '', 'Reçu le': v.recuLe, 'Jours': v.jours, 'Tranche': (tranche(v.jours) || {}).libelle || '', 'Sorti le': v.sortiLe, 'Options': (v.options || []).join(', '), 'Ensembles': (v.ensembles || []).join(', '), 'Mémo': v.memo };
      if (d.montants) { r['Coût facture'] = v.coutFacture; r['Coût calculé'] = v.coutCalc; r['Holdback'] = v.holdback; r['PDI'] = v.pdi; r['Frais de vente'] = v.coutVente; r['Coût de détention'] = v.coutDetention; }
      return r;
    });
    var g = groupes(this.visibles(), this.mouvements());
    var rows2 = [];
    g.modeles.forEach(function (m) { rows2.push({ 'Modèle': m.modele, 'Version': '(total)', 'En stock': m.enStock, 'Sorties 90 j': m.sorties, 'Jours d\'appro': m.appro, 'Âge moyen': m.ageMoyen }); m.versions.forEach(function (v) { rows2.push({ 'Modèle': m.modele, 'Version': v.version, 'En stock': v.enStock, 'Sorties 90 j': v.sorties, 'Jours d\'appro': v.appro, 'Âge moyen': v.ageMoyen }); }); });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Neufs');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows2), 'Par modèle');
    XLSX.writeFile(wb, 'neufs-' + (this.compagnie || 'groupe').toLowerCase() + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export Excel — ' + lignes.length + ' véhicule' + (lignes.length > 1 ? 's' : ''), 'ok');
  };
})();
