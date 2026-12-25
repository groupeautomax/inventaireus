/* =========================================================================
   Outils › Opportunités d'achat (24 octobre 2026) — AMX.vues.Opportunites

   Maxime : « un outil qui sert à trouver les opportunités d'achat de véhicules de mes marques en comparant les prix
   avec OpenLane et les autres outils à notre disposition […] partout au Canada, il faut juste tenir compte des frais
   de transport ; 2023 et plus, maximum 100 000 km (modifiable) » ; puis « tu peux aussi aller sur gmfdealersource.ca ».

   Le serveur (Occasions.gs) balaie de lui-même, aux 2 heures, les annonces des concessionnaires du Canada
   (MarketCheck, ≈ 1 000 appels par mois) et lit la prévision OpenLane de chacune au km de l'annonce ; le favori
   « Automax ← DealerSource » ajoute les véhicules de fin de bail de la Financière GM. Pour chaque annonce et chaque
   concession de la marque : transport au barème, coût rendu, profit au GROS (prévision OpenLane − coût rendu) et au
   DÉTAIL (prix médian du même modèle-année au Canada, ajusté au km, − recon − coût rendu) ; « Achat max. » comme dans
   l'évaluation. Règle de Maxime (24 oct.) : un BON ACHAT = prix demandé égal ou plus bas que la prévision de gros
   OpenLane ; « rentable rendu » = bon achat qui laisse au moins le seuil après transport et frais. Le détail est indicatif.

   Page (règle v138) : filtres → « Chiffres et liste » → chiffres calculés sur la liste filtrée → liste. La concession
   choisie (en haut du site) filtre les marques et donne le transport vers elle ; « Toutes » prend la plus avantageuse.
   GET ?occasions=1 (copie du navigateur « occasions », v105) ; POST occasionStatut, occasionsParams, occasionsBalayer,
   occasionOpenlane. Toutes les données serveur passent par textContent.
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, I = AMX.icones;

  /* Favori « Automax ← Manheim » : chargeur de assets/signet-manheim.js — généré par mock/signet-manheim-build.py. */
  var CODE_SIGNET_MANHEIM = "javascript:(function () { var s = document.createElement('script'); s.src = " + JSON.stringify(AMX.SITE) + " + 'assets/signet-manheim.js?t=' + Date.now(); s.onerror = function () { alert(\"Impossible de charger le signet depuis le site d'inventaire (groupeautomax.github.io). V\u00e9rifiez votre connexion, puis recliquez.\"); }; document.body.appendChild(s); })();";
  (AMX.signets = AMX.signets || {}).manheim = { nom: 'Automax ← Manheim', code: CODE_SIGNET_MANHEIM };   /* 27 oct. : registre des favoris (Outils › Imports) */
  /* Favori autonome (DealerSource interdit les scripts venus d'ailleurs) — généré par mock/signet-gmf-build.py. */
  var CODE_SIGNET_GMF = "javascript:(function () { var SITE = " + JSON.stringify(AMX.SITE) + "; var ORIGINE_SITE = SITE.replace(/^(https?:\\/\\/[^\\/]+).*$/, '$1'); var PASSAGE = new Date().toISOString(), TAILLE_LOT = 200, PAGES_MAX = 80; if (!/gmfdealersource\\.ca$/.test(location.hostname)) { alert('Cliquez ce favori sur DealerSource (gmfdealersource.ca), connect\u00e9 : sur \u00ab Acheter \u00bb (r\u00e9sultats de recherche) pour les opportunit\u00e9s, ou sur \u00ab Mes transactions \u00bb pour entrer vos achats au registre.'); return; } if (window.__amxGmf) { alert('Une lecture est d\u00e9j\u00e0 en cours dans cette page.'); return; } window.__amxGmf = true; var bande = document.createElement('div'); bande.setAttribute('style', 'position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483647;background:#0F7B4F;color:#fff;font:14px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;padding:12px 16px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);display:flex;gap:12px;align-items:center;'); var etiquette = document.createElement('div'); etiquette.style.flex = '1'; var fermer = document.createElement('button'); fermer.textContent = 'Fermer'; fermer.setAttribute('style', 'background:rgba(255,255,255,.18);border:0;color:#fff;padding:6px 12px;border-radius:6px;cursor:pointer;font:inherit;'); var arrete = false; fermer.onclick = function () { arrete = true; bande.remove(); window.__amxGmf = false; try { if (pont && !pont.closed) pont.close(); } catch (e) {} }; bande.appendChild(etiquette); bande.appendChild(fermer); document.body.appendChild(bande); function dire(t) { etiquette.textContent = 'DealerSource \u2014 ' + t; } function erreur(t) { bande.style.background = '#B42318'; dire(t); window.__amxGmf = false; try { if (pont && !pont.closed) pont.close(); } catch (e) {} } var pont = window.open(SITE + 'pont.html?v=' + Date.now(), 'amxPont', 'width=460,height=240,menubar=no,toolbar=no,location=no,status=no'); if (!pont) { erreur('Chrome a bloqu\u00e9 la petite fen\u00eatre du site : autorisez les fen\u00eatres pop-up pour gmfdealersource.ca, puis recliquez le favori.'); return; } var attentes = {}, compteur = 0, pret = null; window.addEventListener('message', function (ev) { if (ev.source !== pont) return; var m = ev.data || {}; if (m.type === 'amx:pret' && pret) { pret(m); pret = null; } if (m.type === 'amx:resultat' && attentes[m.id]) { attentes[m.id](m.resultat); delete attentes[m.id]; } }); function attendrePont() { return new Promise(function (res, rej) { var fini = false, essais = 0; pret = function (m) { fini = true; res(m); }; (function ping() { if (fini) return; essais++; try { pont.postMessage({ type: 'amx:ping' }, ORIGINE_SITE); } catch (e) {} if (pont.closed) { rej(new Error('La petite fen\u00eatre du site a \u00e9t\u00e9 ferm\u00e9e : recliquez le favori et laissez-la ouverte.')); return; } if (essais > 60) { rej(new Error('Le site d\\'inventaire ne r\u00e9pond pas.')); return; } setTimeout(ping, 500); })(); }); } function envoyer(corps) { return new Promise(function (res) { var id = 'lot' + (++compteur); attentes[id] = res; pont.postMessage({ type: 'amx:lot', id: id, corps: corps }, ORIGINE_SITE); setTimeout(function () { if (attentes[id]) { delete attentes[id]; res({ ok: false, erreur: 'Pas de r\u00e9ponse du site (d\u00e9lai).' }); } }, 240000); }); } function tous(racine, acc) { racine.querySelectorAll('*').forEach(function (e) { acc.push(e); if (e.shadowRoot) tous(e.shadowRoot, acc); }); return acc; } function cartes() { return tous(document, []).filter(function (e) { return e.tagName && e.tagName.toLowerCase() === 'ol-vehicle-card' && e.data && e.data.vin; }); } function premierVin() { var c = cartes(); return c.length ? String(c[0].data.vin) : ''; } function suivant() { var l = tous(document, []).filter(function (e) { var ignite = /^IGNITE-BUTTON/.test(e.tagName || ''); if (!(e.tagName === 'BUTTON' || ignite || (e.getAttribute && e.getAttribute('role') === 'button'))) return false; var t = ((e.getAttribute && e.getAttribute('aria-label')) || '') + ' ' + (e.textContent || ''); if (!/suivant|next/i.test(t)) return false; if (e.disabled || (e.getAttribute && (e.getAttribute('aria-disabled') === 'true' || (ignite && e.hasAttribute('disabled'))))) return false; return true; }); var b = l.length ? l[l.length - 1] : null; if (b && /^IGNITE-BUTTON/.test(b.tagName) && b.shadowRoot) { var interne = b.shadowRoot.querySelector('button'); if (interne) return interne.disabled ? null : interne; } return b; } function boutonPage1() { var l = tous(document, []).filter(function (e) { return (e.tagName === 'BUTTON' || (e.getAttribute && e.getAttribute('role') === 'button')) && String(e.textContent || '').trim() === '1' && !(e.getAttribute && e.getAttribute('aria-current')); }); return l.length ? l[0] : null; } function totalAffiche() { var l = tous(document, []).filter(function (e) { return e.childElementCount === 0 && /R[\u00e9e]sultats\\s*:\\s*[\\d.,\\s\u00a0\u202f]+/i.test(e.textContent || ''); }); var m = l.length ? /R[\u00e9e]sultats\\s*:\\s*([\\d.,\\s\u00a0\u202f]+)/i.exec(l[0].textContent) : null; return m ? parseInt(m[1].replace(/\\D/g, ''), 10) : null; } function lien(c) { var a = tous(c.shadowRoot || c, []).filter(function (x) { return x.tagName === 'A' && /gmfdealersource\\.ca\\/oliq\\//.test(x.href || ''); })[0]; return a ? a.href : ''; } function photo(c) { var i = tous(c.shadowRoot || c, []).filter(function (x) { return x.tagName === 'IMG' && /^https:\\/\\//.test(x.src || ''); })[0]; return i ? i.src : ''; } function nombre(v) { if (v === null || v === undefined || v === '') return null; var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^0-9.\\-]/g, '')); return isFinite(n) ? n : null; } function annonce(c) { var d = c.data || {}; return { vin: String(d.vin || '').toUpperCase(), annee: nombre(d.year), marque: d.make || '', modele: d.model || '', version: d.trim || '', km: nombre(d.odometer), prixAchat: nombre(d.buyNowPrice), mise: nombre(d.startPrice), pdsf: nombre(d.msrp), dommages: nombre(d.damageCost), cote: String(d.gradeValue || d.autoGradeValue || ''), typeInv: d.inventoryType || '', statutVente: d.vehicleStatus || '', ville: d.locationCity || '', province: d.stateAbbreviation || '', codePostal: d.zipcode || '', finVente: d.auctionEndTime ? new Date(d.auctionEndTime).toISOString() : '', offres: nombre(d.bidCount), motricite: d.driveTrain || '', couleur: d.origExteriorColor || '', vendeur: d.origSellerOrganizationName || '', lien: lien(c), photo: photo(c), vid: String(d.originVehicleId || '') }; } function attendre(cond, ms) { return new Promise(function (res) { var t0 = Date.now(); (function boucle() { if (arrete) { res(false); return; } if (cond()) { res(true); return; } if (Date.now() - t0 > ms) { res(false); return; } setTimeout(boucle, 300); })(); }); } function lots(liste, taille) { var out = []; for (var i = 0; i < liste.length; i += taille) out.push(liste.slice(i, i + taille)); return out; } function lignesAchats() { return tous(document, []).filter(function (e) { return e.tagName === 'KAR-GRID-ROW' && e.data && e.data.vin; }); } function premierAchat() { var l = lignesAchats(); return l.length ? String(l[0].data.vin) : ''; } function concessionAffichee() { var i = tous(document, []).filter(function (e) { return e.tagName === 'INPUT' && /HAWKESBURY|STE[- .]*MARIE/i.test((e.placeholder || '') + ' ' + (e.value || '')); })[0]; var t = i ? ((i.placeholder || '') + ' ' + (i.value || '')) : ''; return { code: /HAWKESBURY/i.test(t) ? 'HAWKS' : (/STE[- .]*MARIE/i.test(t) ? 'STM' : ''), nom: t.trim() }; } function selectAvec(valeur) { return tous(document, []).filter(function (e) { return e.tagName === 'SELECT' && Array.prototype.some.call(e.options, function (o) { return o.value === valeur; }); })[0] || null; } function choisir(sel, valeur) { sel.value = valeur; sel.dispatchEvent(new Event('input', { bubbles: true, composed: true })); sel.dispatchEvent(new Event('change', { bubbles: true, composed: true })); } function boutonTexte(re) { return tous(document, []).filter(function (e) { return /^IGNITE-BUTTON/.test(e.tagName) && re.test(String(e.textContent || '').trim()); })[0] || null; } function totalAchats() { var l = tous(document, []).filter(function (e) { return e.tagName === 'KAR-GRID-STAT'; }); var m = l.length ? /DE\\s+([\\d\\s]+)/i.exec(l[0].textContent || '') : null; return m ? parseInt(m[1].replace(/\\D/g, ''), 10) : null; } function dateIso(v) { if (v === null || v === undefined || v === '') return ''; var d = new Date(typeof v === 'number' ? v : String(v)); return isNaN(d.getTime()) ? '' : d.toISOString(); } function achat(e) { var d = e.data || {}; return { vin: String(d.vin || '').toUpperCase(), annee: nombre(d.year), marque: d.makeName || d.make || '', modele: d.modelName || d.model || '', version: d.seriesName || d.series || '', prix: nombre(d.buyPrice), frais: nombre(d.buyFee), total: nombre(d.totalAmountDue), acheteLe: dateIso(d.purchaseDate), paye: d.paymentReceived === true, payeLe: dateIso(d.paymentReceivedDate), vendeur: d.sellerOrg || '', titre: d.titleStatusStr || d.titleStatus || '', ref: d.postSaleTransactionId ? String(d.postSaleTransactionId) : '' }; } async function lireAchats() { var cie = concessionAffichee(); if (!cie.code) { erreur('Concession non reconnue en haut de la page (Ste-Marie ou Hawkesbury) : choisissez-la, puis recliquez le favori.'); return; } var rapport = selectAvec('PURCHASE'); if (!rapport) { erreur('Ouvrez \u00ab Mes transactions \u00bb dans DealerSource, puis recliquez le favori.'); return; } if (rapport.value !== 'PURCHASE' || !lignesAchats().length) { dire(cie.nom + ' \u2014 recherche des v\u00e9hicules achet\u00e9s\u2026'); choisir(rapport, 'PURCHASE'); var inv = selectAvec('23'); if (inv && inv.value !== '-1') choisir(inv, '-1'); var r = boutonTexte(/^RECHERCHER$/i); if (r) r.click(); if (!(await attendre(function () { return lignesAchats().length > 0; }, 25000))) { erreur('Aucun achat affich\u00e9 pour ' + cie.nom + ' (30 derniers jours).'); return; } } var taille = selectAvec('100'); if (taille && taille.value !== '100') { var av0 = lignesAchats().length; choisir(taille, '100'); await attendre(function () { return lignesAchats().length > av0 || lignesAchats().length === (totalAchats() || 0); }, 15000); await attendre(function () { return false; }, 600); } var total = totalAchats(), vus = {}, liste = [], page = 1; while (!arrete && page <= 20) { lignesAchats().forEach(function (e) { var a = achat(e); if (a.vin && !vus[a.vin]) { vus[a.vin] = true; liste.push(a); } }); dire(cie.nom + ' \u2014 page ' + page + ' lue : ' + liste.length + (total ? ' / ' + total : '') + ' achats'); if (total && liste.length >= total) break; var b = boutonTexte(/^Suivant$/i); if (!b) break; var avant = premierAchat(); b.click(); if (!(await attendre(function () { var v = premierAchat(); return v && v !== avant; }, 20000))) break; await attendre(function () { return false; }, 400); page++; } if (arrete) return; if (!liste.length) { erreur('Aucun achat lu.'); return; } var paquets = lots(liste, 100), cumul = { ajoutes: 0, completes: 0, dejaLa: 0, tropVieux: 0, effaces: 0, annules: 0 }, registre = ''; for (var i = 0; i < paquets.length && !arrete; i++) { dire(cie.nom + ' \u2014 envoi au registre, lot ' + (i + 1) + ' / ' + paquets.length + '\u2026'); var rep = await envoyer({ action: 'achatsImporter', source: 'gmf', compagnie: cie.code, passage: PASSAGE, achats: paquets[i] }); if (rep && rep.refuse && !rep.erreur) throw new Error('Votre session du site d\\'inventaire a expir\u00e9 : reconnectez-vous, puis recliquez le favori.'); if (!rep || rep.ok === false || rep.refuse) throw new Error('Le site a refus\u00e9 l\\'envoi : ' + ((rep && rep.erreur) || 'erreur inconnue')); cumul.ajoutes += (rep.ajoutes || []).length; cumul.completes += (rep.completes || []).length; ['dejaLa', 'tropVieux', 'effaces', 'annules'].forEach(function (k) { cumul[k] += rep[k] || 0; }); if (rep.registres && rep.registres[cie.code]) registre = { DETAIL: 'Detail', CAN: 'Canada', US: '\u00c9.-U.' }[rep.registres[cie.code]] || rep.registres[cie.code]; } dire(cie.nom + ' \u2014 termin\u00e9 : ' + liste.length + ' achats lus \u00b7 ' + cumul.ajoutes + ' entr\u00e9s au registre' + (registre ? ' ' + registre : '') + ' (\u00ab Achet\u00e9 \u00bb, en violet \u00e0 confirmer) \u00b7 ' + cumul.dejaLa + ' d\u00e9j\u00e0 au registre (' + cumul.completes + ' fiches compl\u00e9t\u00e9es)' + (cumul.tropVieux ? ' \u00b7 ' + cumul.tropVieux + ' trop vieux' : '') + (cumul.effaces ? ' \u00b7 ' + cumul.effaces + ' effac\u00e9s \u00e0 la main' : '') + (cumul.annules ? ' \u00b7 ' + cumul.annules + ' annul\u00e9s' : '') + '. Pour l\\'autre concession : changez-la en haut, puis recliquez le favori.'); window.__amxGmf = false; setTimeout(function () { try { if (!pont.closed) pont.close(); } catch (e) {} }, 1500); } function cadreFiche(url) { return new Promise(function (res) { var f = document.createElement('iframe'); f.setAttribute('style', 'position:fixed;width:1300px;height:900px;left:-3000px;top:0;opacity:0;pointer-events:none;border:0;'); f.src = url; document.body.appendChild(f); var recus = {}, debut = Date.now(), pose = false, fini = false, vuCh = 0; var finir = function () { if (fini) return; fini = true; try { f.remove(); } catch (e) {} res(recus); }; (function sonder() { if (fini) return; if (arrete) { finir(); return; } try { var w = f.contentWindow; if (!pose && w && w.location && /\\/oliq\\//.test(w.location.href) && w.XMLHttpRequest) { pose = true; var P = w.XMLHttpRequest.prototype, op = P.open, se = P.send; P.open = function (m, u) { this.__amx = String(u); return op.apply(this, arguments); }; P.send = function () { var x = this; x.addEventListener('load', function () { var u = x.__amx || ''; if (/\\/api\\/vdp\\/v1\\.0\\/[^\\/]+\\/all\\/auctionChannels\\//.test(u)) recus.ch = x.responseText || ''; else if (/\\/api\\/vdp\\/v1\\.0\\/vehicle\\/[^\\/]+\\/inspection\\//.test(u)) recus.insp = x.responseText || ''; else if (/\\/vehicle\\/announcements\\//.test(u)) recus.ann = x.responseText || ''; }); return se.apply(this, arguments); }; } } catch (e) {} if (recus.ch && !vuCh) vuCh = Date.now(); if (recus.ch && recus.insp) { setTimeout(finir, 400); return; } if (vuCh && Date.now() - vuCh > 7000) { finir(); return; } if (Date.now() - debut > 35000) { finir(); return; } setTimeout(sonder, pose ? 200 : 5); })(); }); } function json(t) { try { return JSON.parse(t); } catch (e) { return null; } } function txt(v) { return v === null || v === undefined ? '' : String(v).trim(); } function ficheDe(a, r) { var ch = json(r.ch || ''), ins = json(r.insp || ''), an = json(r.ann || ''); if (!ch || !ch.vehicle) return null; var v = ch.vehicle, i = (ins && ins.inspection) || {}; var unite = txt(v.odometerUnitOfMeasure), km = nombre(v.odometer); if (km !== null && /mi/i.test(unite) && !/km/i.test(unite)) km = Math.round(km * 1.609344); var photos = (Array.isArray(ch.pictures) ? ch.pictures : []).slice().sort(function (x, y) { return (y.isPrimary ? 1 : 0) - (x.isPrimary ? 1 : 0); }) .map(function (p) { return txt(p.regularUrl || p.detailUrl); }).filter(function (u) { return /^https:\\/\\//.test(u); }); var dommages = []; (((i.damages || {}).regions) || []).forEach(function (rg) { (rg.damageDetails || []).forEach(function (d) { dommages.push({ r: txt(rg.name), p: txt(d.areaDes), t: txt(d.type), d: txt(d.desc), i: txt(d.regularUrl || d.midSizedPath) }); }); }); var pneus = (Array.isArray(i.tires) ? i.tires : []).map(function (p) { return { n: txt(p.tireName), p: txt(p.treadDepth), e: txt(p.tireCondition), t: txt(p.tireSize), h: /^(yes|oui|true)$/i.test(txt(p.isWinterTire)) }; }); var annonces = ((an && an.announcements) || []).map(function (x) { return txt(x && x.text); }).filter(Boolean); return { vin: a.vin, vid: txt(v.originVehicleId) || a.vid, annee: nombre(v.year), marque: txt(v.make), modele: txt(v.model), version: txt(v.trim || v.series), km: km, cote: txt(i.autoGrade && i.autoGrade.autoGradeValue), couleur: txt(v.exteriorColor), couleurInt: txt(v.interiorColor), moteur: txt(v.engineName), carburant: txt(v.fuelType), transmission: txt(v.transmission), motricite: txt(v.driveTrain), carrosserie: txt(v.bodyStyle), portes: txt(v.doors), cles: txt(v.numberOfKeyFobs), typeInv: txt(v.inventoryType), categorie: txt(v.listingCategory), ville: txt(v.locationCity), province: txt(v.stateAbbreviation), photos: photos, dommages: dommages, pneus: pneus, annonces: annonces }; } async function lireFiches(liste) { var envoi = [], faites = 0, gardees = 0, ratees = 0, i = 0, PAR = 3; async function vider(force) { if (!envoi.length || (!force && envoi.length < 10)) return; var lot = envoi.splice(0, envoi.length); var rep = await envoyer({ action: 'gmfFiches', phase: 'fiches', passage: PASSAGE, fiches: lot }); if (rep && rep.reessayer) { await attendre(function () { return false; }, 3000); rep = await envoyer({ action: 'gmfFiches', phase: 'fiches', passage: PASSAGE, fiches: lot }); } if (!rep || rep.ok === false || rep.refuse) throw new Error('Le site a refus\u00e9 les fiches : ' + ((rep && rep.erreur) || 'erreur inconnue')); gardees += rep.gardees || 0; } async function travailleur() { while (!arrete && i < liste.length) { var a = liste[i++]; var url = a.lien || (location.origin + '/oliq/?plId=74&vehicleId=' + encodeURIComponent(a.vid) + '#/vdp'); var r = await cadreFiche(url); var f = ficheDe(a, r); faites++; if (f) envoi.push(f); else ratees++; dire('fiches des v\u00e9hicules (photos et dommages) : ' + faites + ' / ' + liste.length + (ratees ? ' \u00b7 ' + ratees + ' non lues' : '') + ' \u2014 gardez cet onglet devant vous'); await vider(false); } } var ts = []; for (var k = 0; k < PAR; k++) ts.push(travailleur()); await Promise.all(ts); await vider(true); return { faites: faites, gardees: gardees, ratees: ratees }; } (async function () { try { dire('ouverture du pont vers le site\u2026'); var p = await attendrePont(); if (!p.connecte) { erreur('Vous n\\'\u00eates pas connect\u00e9 au site d\\'inventaire dans ce navigateur : ouvrez ' + SITE + ' dans un onglet, connectez-vous, puis recliquez le favori.'); return; } if (/MY_TRANSACTIONS/.test(location.href)) { await lireAchats(); return; } if (!(await attendre(function () { return cartes().length > 0; }, 20000))) { erreur('Aucun v\u00e9hicule sur cette page : ouvrez \u00ab Acheter \u00bb (r\u00e9sultats de recherche), puis recliquez le favori.'); return; } var p1 = /[?&]from=[1-9]/.test(location.href) ? boutonPage1() : null; if (p1) { var av = premierVin(); dire('retour \u00e0 la premi\u00e8re page\u2026'); p1.click(); await attendre(function () { var v = premierVin(); return v && v !== av; }, 20000); } var parPage = selectAvec('100'); if (parPage && parPage.value !== '100') { var n0 = cartes().length; dire('100 v\u00e9hicules par page\u2026'); choisir(parPage, '100'); await attendre(function () { return cartes().length > n0 || cartes().length >= (totalAffiche() || 0); }, 20000); await attendre(function () { return false; }, 600); } var total = totalAffiche(), vus = {}, annonces = [], page = 1; while (!arrete && page <= PAGES_MAX) { cartes().forEach(function (c) { var a = annonce(c); if (a.vin && !vus[a.vin]) { vus[a.vin] = true; annonces.push(a); } }); dire('page ' + page + ' lue \u2014 ' + annonces.length + (total ? ' / ' + total : '') + ' v\u00e9hicules'); var b = suivant(); if (!b) break; var avant = premierVin(); b.click(); if (!(await attendre(function () { var v = premierVin(); return v && v !== avant; }, 20000))) break; await attendre(function () { return false; }, 400); page++; } if (arrete) return; if (!annonces.length) { erreur('Aucun v\u00e9hicule lu.'); return; } var paquets = lots(annonces, TAILLE_LOT), cumul = { gardees: 0, nouvelles: 0, horsCriteres: 0, ol: 0 }; for (var i = 0; i < paquets.length && !arrete; i++) { dire('envoi au site \u2014 lot ' + (i + 1) + ' / ' + paquets.length + '\u2026'); var rep = await envoyer({ action: 'occasionsImporter', source: 'gmf', passage: PASSAGE, total: total || annonces.length, dernier: i === paquets.length - 1, annonces: paquets[i] }); if (rep && rep.refuse && !rep.erreur) throw new Error('Votre session du site d\\'inventaire a expir\u00e9 : reconnectez-vous, puis recliquez le favori.'); if (!rep || rep.ok === false || rep.refuse) throw new Error('Le site a refus\u00e9 l\\'envoi : ' + ((rep && rep.erreur) || 'erreur inconnue')); ['gardees', 'nouvelles', 'horsCriteres', 'ol'].forEach(function (k) { cumul[k] += rep[k] || 0; }); } var fic = null; if (!arrete) { dire('fiches des v\u00e9hicules : v\u00e9rification de ce qui manque\u2026'); var rl = await envoyer({ action: 'gmfFiches', phase: 'liste', vins: annonces.map(function (a) { return { vin: a.vin, vid: a.vid }; }) }); if (rl && rl.ok && Array.isArray(rl.aLire) && rl.aLire.length) { var voulu = {}; rl.aLire.forEach(function (v) { voulu[v] = true; }); fic = await lireFiches(annonces.filter(function (a) { return voulu[a.vin]; }).slice(0, window.__amxGmfRapide ? 0 : undefined)); } else if (rl && rl.ok) fic = { faites: 0, gardees: 0, ratees: 0, deja: rl.deja || 0 }; } if (arrete) return; dire((total && annonces.length < total ? '\u26a0 lecture partielle (' + annonces.length + ' / ' + total + ') \u2014 rien n\\'est retir\u00e9 ; recliquez le favori. ' : 'termin\u00e9 : ') + annonces.length + ' v\u00e9hicules lus sur ' + page + ' page' + (page > 1 ? 's' : '') + ', ' + cumul.gardees + ' gard\u00e9s (' + cumul.nouvelles + ' nouveaux) \u2014 ' + cumul.horsCriteres + ' hors crit\u00e8res' + (fic ? ' \u00b7 fiches (photos et dommages) : ' + fic.gardees + ' lues' + (fic.ratees ? ', ' + fic.ratees + ' non lues (recliquez le favori)' : '') + (fic.deja ? ', ' + fic.deja + ' d\u00e9j\u00e0 \u00e0 jour' : '') : '') + '. Voir ScanAutomax \u203a Outils \u203a Opportunit\u00e9s d\\'achat.'); window.__amxGmf = false; setTimeout(function () { try { if (!pont.closed) pont.close(); } catch (e) {} }, 1500); } catch (e) { erreur('Arr\u00eat : ' + (e && e.message || e)); } })(); })();";
  (AMX.signets = AMX.signets || {}).gmf = { nom: 'Automax ← DealerSource', code: CODE_SIGNET_GMF };   /* 27 oct. : registre des favoris (Outils › Imports) */

  /* Statut (dans « Filtres ») : par défaut « À voir » cache les écartées et les achetées ; les suivies ont leur vue. */
  var STATUTS = [['', 'À voir'], ['ecartee', 'Écartées'], ['achetee', 'Achetées'], ['tous', 'Toutes (écartées et achetées aussi)']];
  var STATUT_LIB = { '': 'À voir', suivie: 'Suivie', ecartee: 'Écartée', achetee: 'Achetée' };
  var FILTRES_US = [['', 'Tous les véhicules'], ['us', 'Fabriqués aux É.-U. (exportables)'], ['plus', 'Plus payants aux É.-U.']];
  // 5 nov. : pastilles CARFAX (Badging API, rien de commandé) — AMX.cfxPastilles (carfax-api.js).
  var FILTRES_CFX = [['', 'Tous les véhicules'], ['sans', 'Aucun accident déclaré'], ['verifier', 'Rapport à lire (sans mention « aucun accident »)'], ['inconnu', 'Pas de rapport CARFAX (ou pas encore lu)']];
  function cfx() { return AMX.cfxPastilles || null; }
  function etatCfx(o) { var c = cfx(), x = c && c.de(o.vin); return x ? x.a : ''; }
  var TRIS = [['score', 'Meilleur profit'], ['gros', 'Profit au gros'], ['detail', 'Profit au détail'], ['cote', 'Meilleure cote CarGurus'], ['marche', 'Plus sous le marché'], ['prix', 'Prix le plus bas'], ['km', 'Km le plus bas'], ['nouveau', 'Plus récentes'], ['baisse', 'Plus forte baisse de prix'], ['distance', 'Plus proches']];
  /* Cote CarGurus (sites d'annonces, Apify) : du meilleur au pire. */
  var COTES = { great: { t: 'Excellent prix', c: 'cg-great', r: 5 }, good: { t: 'Bon prix', c: 'cg-good', r: 4 }, fair: { t: 'Prix juste', c: 'cg-fair', r: 3 }, high: { t: 'Prix élevé', c: 'cg-high', r: 2 }, overpriced: { t: 'Trop cher', c: 'cg-over', r: 1 } };
  var FILTRES_COTE = [['', 'Toutes les cotes'], ['great', 'Excellent prix'], ['good', 'Bon prix ou mieux'], ['fair', 'Prix juste ou mieux'], ['sans', 'Sans cote']];
  function rangCote(o) { return COTES[o.coteCg] ? COTES[o.coteCg].r : 0; }
  function puceCote(o) {
    var c = COTES[o.coteCg]; if (!c) return null;
    var v = num(o.valeurMarche), e = num(o.ecartMarche);
    return h('span.puce.' + c.c, { text: c.t, title: 'Cote CarGurus' + (nb(v) ? ' · valeur du marché ' + AMX.fmtArgent(v) : '') + (nb(e) ? ' · ' + (e > 0 ? '+' : e < 0 ? '−' : '') + AMX.fmtArgent(Math.abs(e)) + ' par rapport au marché' : '') });
  }
  var SITES_ANNONCES = { autotrader: 'AutoTrader.ca', kijiji: 'Kijiji', cargurus: 'CarGurus.ca', carpages: 'Carpages.ca' };
  function estParticulier(o) { return o.typeInv === 'Particulier' || o.vendeur === 'Particulier'; }
  /* 3 nov. (Maxime : « enlève les sources des filtres et mets-les en haut ; seulement ce qui s'applique aux marques de la
     concession, donc pas GMF dans BMW ; regroupe CarGurus, Kijiji, AutoTrader, Carpages dans une icône ; MarketCheck et
     particuliers en premier ») : une rangée d'icônes au-dessus des filtres. Les quatre sites d'annonces n'en font qu'une ; les
     particuliers (tous les sites) sont à part, donc « Sites d'annonces » = les concessionnaires qui y affichent. DealerSource
     (marques GM) et Manheim (BMW, MINI) ne paraissent que pour une concession qui vend ces marques (réglage `marques`). */
  var SVG_SRC = {
    mc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9.5 5 4h14l2 5.5"/><path d="M3 9.5h18v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M5 13.5V20h14v-6.5"/><path d="M10 20v-4h4v4"/></svg>',
    part: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>',
    sites: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg>',
    gmf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 14l2-5a2 2 0 0 1 1.9-1.3h10.2A2 2 0 0 1 19 9l2 5v4h-2"/><path d="M5 18H3v-4h18"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="16.5" cy="18" r="1.8"/><path d="M9.3 18h5.4"/></svg>',
    mh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 4 6 6"/><path d="m11 7 6 6"/><path d="m12.5 5.5-5 5 6 6 5-5"/><path d="M10 13 3 20"/><path d="M13 21h8"/></svg>'
  };
  var ICONES_SOURCES = [
    { id: 'marketcheck', nom: 'Concessionnaires', sous: 'MarketCheck', ico: 'mc', etat: 'mc' },
    { id: 'particulier', nom: 'Particuliers', sous: 'tous les sites', ico: 'part', etat: 'sites' },
    { id: 'sites', nom: 'Sites d\'annonces', sous: 'AutoTrader · Kijiji · CarGurus · Carpages', ico: 'sites', etat: 'sites' },
    { id: 'gmf', nom: 'DealerSource', sous: 'GM Financial', ico: 'gmf', etat: 'gmf', marques: ['CHEVROLET', 'GMC', 'BUICK', 'CADILLAC'], defaut: ['STM', 'HAWKS'] },
    { id: 'manheim', nom: 'Manheim', sous: 'BMW Financial Services', ico: 'mh', etat: 'manheim', marques: ['BMW', 'MINI'], defaut: ['BMW'] }
  ];
  /* 5 nov. (Maxime : « importe tous les véhicules disponibles à l'achat sans exception ») : une place de marché choisie dans
     les icônes montre tout ce qui y est à vendre, quelle que soit la vue. */
  function estFavori(s) { return s === 'gmf' || s === 'manheim'; }
  function sourceDe(o) { if (estParticulier(o)) return 'particulier'; if (SITES_ANNONCES[o.source]) return 'sites'; if (o.source === 'gmf' || o.source === 'manheim') return o.source; return 'marketcheck'; }
  /* Une ancienne recherche gardée peut viser un seul site (« kijiji ») : c'est l'icône « Sites d'annonces ». */
  function sourceFiltre(s) { return SITES_ANNONCES[s] ? 'sites' : (s || ''); }
  function nomSource(s) { var x = ICONES_SOURCES.filter(function (i) { return i.id === sourceFiltre(s); })[0]; return x ? x.nom + (x.id === 'marketcheck' ? ' (MarketCheck)' : '') : s; }
  function libelleSource(o) { return o.source === 'gmf' ? 'GM Financial DealerSource' : o.source === 'manheim' ? 'Manheim (BMW Financial Services)' : (SITES_ANNONCES[o.source] ? SITES_ANNONCES[o.source] + (estParticulier(o) ? ' (particulier)' : '') : 'Concessionnaire (MarketCheck)'); }
  var COURTS = { STM: 'Ste Marie', HAWKS: 'Hawkesbury', BMW: 'BMW Sherbrooke', VW: 'VW Brossard', HYUNDAI: 'Hyundai Longueuil' };
  var LIMITE = 150;

  function nb(v) { return typeof v === 'number' && isFinite(v); }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }
  function argent(v) { return nb(v) ? AMX.fmtArgent(Math.round(v)) : '—'; }
  function signe(v) { return nb(v) ? (v > 0 ? '+' : (v < 0 ? '−' : '')) + AMX.fmtArgent(Math.abs(Math.round(v))) : '—'; }
  function km(v) { return nb(num(v)) ? AMX.fmtNombre(Math.round(num(v))) + ' km' : '—'; }
  function ageJ(iso) { if (!iso) return Infinity; var t = new Date(iso).getTime(); return isFinite(t) ? (Date.now() - t) / 86400000 : Infinity; }
  function vehicule(o) { return [o.annee, o.marque, o.modele, o.version].filter(Boolean).join(' '); }
  function nomMarque(m) { var x = String(m || ''); if (/^(GMC|BMW|VW|MINI)$/i.test(x)) return x.toUpperCase(); return x.charAt(0).toUpperCase() + x.slice(1).toLowerCase(); }
  /* Même score que le serveur (OCC_score_) : les bons achats (prix ≤ gros OpenLane) d'abord, par profit rendu chez nous ;
     puis les autres avec prévision ; puis sans prévision ; un prix à vérifier en dernier. */
  function scoreDe(k, marge) {
    if (!k || k.suspect) return -1e12;
    if (!nb(k.profitGros)) return nb(k.profitDetail) ? k.profitDetail - marge - 1e6 : -1e8;
    return k.sousGros ? 1e6 + k.profitGros : k.profitGros;
  }
  /* Modèle d'une annonce : « CHEVROLET|TRAX » (clé), « Chevrolet Trax » (libellé). */
  function cleModele(o) { return (AMX.texteCherche ? AMX.texteCherche(o.marque) : String(o.marque || '').toLowerCase()) + '|' + (AMX.texteCherche ? AMX.texteCherche(o.modele) : String(o.modele || '').toLowerCase()); }
  function nomModele(o) { return nomMarque(o.marque) + ' ' + (o.modele || '?'); }
  function modelesMemo() { try { var m = JSON.parse(AMX.memo.lire('occ_modeles', '') || 'null'); if (m && Array.isArray(m.liste)) return { mode: m.mode === 'inclure' ? 'inclure' : 'exclure', liste: m.liste.slice(0, 200), noms: m.noms || {} }; } catch (e) {} return { mode: 'exclure', liste: [], noms: {} }; }
  var VUES = [['top', 'Meilleures par marque'], ['bons', 'Bons achats'], ['suivies', 'Suivies'], ['toutes', 'Toutes']];
  function vueMemo() { var v = AMX.memo.lire('occ_vue', ''); if (v === 'top' || v === 'bons' || v === 'toutes' || v === 'suivies') return v; return 'top'; }
  /* 24 oct. (Maxime : « les 50 meilleures autres marques que les miennes, aux 5 dealers, en bas de 60 000 $ ») : deux groupes —
     nos marques (chacune vers ses concessions) et les autres marques (les 50 meilleures, vers la concession la plus proche). */
  function groupeMemo() { return AMX.memo.lire('occ_groupe', '') === 'autres' ? 'autres' : 'nos'; }
  var VUES_AUTRES = [['top', 'Les 50 meilleures'], ['bons', 'Bons achats'], ['suivies', 'Suivies']];
  /* 26 oct. (Maxime : « le but est de rechercher les véhicules les moins chers à acheter, et non d'analyser les concurrents ;
     les opportunités de marché, on les a déjà ») : la page n'a plus que « À acheter ». Le prix du marché de nos occasions est dans
     Inventaire › Analyse occasion (et le bloc du panneau Occasion) ; la lecture du marché du lundi continue pour eux. */
  // 26 oct. (suite, Maxime : « cache les sources et mets-les sous un onglet à droite ») : l'onglet « Sources », à droite.
  // 16 nov. (portail des acheteurs, véhicules GM Financial) : « Offres d'acheteurs » = leurs offres (assets/offres-gmf.js).
  var ONGLETS = [['acheter', 'À acheter'], ['offres', 'Offres d\'acheteurs'], ['sources', 'Sources']];
  /* Âge lisible d'une date : « il y a 12 min », « il y a 3 h », sinon la date. */
  function ilYa(iso) {
    if (!iso) return '';
    var m = (Date.now() - new Date(iso).getTime()) / 60000;
    if (!isFinite(m)) return '';
    if (m < 2) return 'à l\'instant'; if (m < 60) return 'il y a ' + Math.round(m) + ' min'; if (m < 24 * 60) return 'il y a ' + Math.round(m / 60) + ' h';
    if (m < 7 * 24 * 60) return 'il y a ' + Math.round(m / 1440) + ' j';
    return AMX.fmtDate(iso, true);
  }
  function heures(iso) { if (!iso) return Infinity; var t = new Date(iso).getTime(); return isFinite(t) ? (Date.now() - t) / 3600000 : Infinity; }
  function ton(v) { return !nb(v) ? 'neutre' : (v > 0 ? 'pos' : (v < 0 ? 'neg' : 'neutre')); }

  /* ------------------------------ Données ------------------------------ */
  var cache = { rep: null, quand: 0, promesse: null };
  function charger(force) {
    if (!force && cache.rep && Date.now() - cache.quand < AMX.dureeCopie(2 * 60000)) return Promise.resolve(cache.rep);
    if (cache.promesse) return cache.promesse;
    cache.promesse = AMX.get({ occasions: 1 }, { gz: true, copie: 'occasions', secours: false, delai: 60000 }).then(function (d) {
      cache.promesse = null;
      if (d && d.refuse) return d;
      if (!d || d.ok === false) throw new Error((d && d.erreur) || 'Réponse inattendue du serveur');
      if (!Array.isArray(d.occasions)) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).');
      cache.rep = d; cache.quand = Date.now();
      return d;
    }, function (e) { cache.promesse = null; throw e; });
    return cache.promesse;
  }

  /* ------------------------------ La vue ------------------------------ */
  function Opportunites(ctx) {
    injecterCss();
    this.generation = 0; this.donnees = null; this.erreur = ''; this.copieLe = 0;
    this.compagnie = AMX.compagnieChoisie('inventaire') || '';
    this.f = this.filtresDefaut();
    this.limite = LIMITE;
    var og = AMX.memo.lire('occ_onglet', 'acheter');
    this.onglet = ONGLETS.some(function (o) { return o[0] === og; }) ? og : 'acheter';
    this.construire();
    this.rendre();
    this.naviguer(ctx || {});
    this.montrer(this.onglet);
    this.charger(false);
    var self = this;
    if (AMX.offresGmf) AMX.offresGmf.charger(false).then(function () { self.rendreOnglets(); }, function () {});
    this.surCie = function () {
      self.compagnie = AMX.compagnieChoisie('inventaire') || ''; self.rendre();
      if (self.vueMarche) self.vueMarche.rafraichir();
      if (self.vueConc) { self.vueConc._cle = null; self.vueConc.rafraichir(); }
      if (self.vueOffres) self.vueOffres.rendre();
      self.rendreOnglets();
    };
    document.addEventListener('amx:compagnie', this.surCie);
    // Pastilles CARFAX arrivées : le compte du bouton et, si le filtre CARFAX est choisi, la liste.
    this.surTache = function (e) { if (!e.detail || e.detail.cle !== 'occSync' || self.syncEnCours) return; if (e.detail.fini) self.charger(true, true); else if (self.donnees) self.majSync(self.filtrer('vue')); };
    document.addEventListener('amx:tache', this.surTache);
    this.surCfx = AMX.debounce(function () { if (!self.donnees) return; if (self.f.cfx) self.rafraichirListeSeule(); else self.majSync(self.filtrer('vue')); }, 800);
    document.addEventListener('amx:cfxPastilles', this.surCfx);
  }
  Opportunites.prototype.filtresDefaut = function () { return { q: '', marque: '', statut: '', source: '', province: '', cote: '', prixMax: 0, kmMax: 0, anneeMin: 0, distMax: 0, us: '', cfx: '', groupe: groupeMemo(), vue: vueMemo(), modeles: modelesMemo(), tri: AMX.memo.lire('occ_tri', 'score') }; };
  Opportunites.prototype.demonter = function () { this.detruitOcc = true; document.removeEventListener('amx:tache', this.surTache); this.generation++; document.removeEventListener('amx:compagnie', this.surCie); document.removeEventListener('amx:cfxPastilles', this.surCfx); if (this.vueMarche && this.vueMarche.demonter) this.vueMarche.demonter(); };
  Opportunites.prototype.naviguer = function (ctx) {
    var p = (ctx && ctx.params) || {};
    // Anciennes adresses (avant le 26 oct.) : « Prix du marché » mène à l'Analyse occasion, « Concurrents » à la page elle-même.
    if (p.onglet === 'marche') { AMX.aller('analyse', '', p.q ? { q: p.q } : {}); return; }
    if (p.onglet && ONGLETS.some(function (o) { return o[0] === p.onglet; })) {
      this.montrer(p.onglet);
      if (p.q && p.onglet === 'marche' && this.vueMarche) { this.vueMarche.f.q = String(p.q); this.vueMarche.f.verdict = 'tous'; this.vueMarche.elQ.value = String(p.q); this.vueMarche.rafraichir(); }
      return;
    }
    if (p.vin) { this.montrer('acheter'); this.f.q = String(p.vin).toUpperCase(); this.f.statut = 'tous'; this.f.vue = 'toutes'; if (this.elQ) this.elQ.value = this.f.q; this.rendre(); }
    /* 6 nov. (recherche générale) : « ?q=terrain denali » = les annonces qui répondent, toutes vues ; « ?vin=…&fiche=1 » ouvre
       aussi la fiche de l'annonce dès que les données sont là. */
    else if (p.q) { this.montrer('acheter'); this.f.q = String(p.q); this.f.vue = 'toutes'; this.f.source = ''; this.f.marque = ''; if (this.elQ) this.elQ.value = this.f.q; this.rendre(); }
    this.ficheDemandee = p.vin && p.fiche ? String(p.vin).toUpperCase() : '';
    this.ouvrirFicheDemandee();
  };
  Opportunites.prototype.ouvrirFicheDemandee = function () {
    var vin = this.ficheDemandee, d = this.donnees;
    if (!vin || !d || !Array.isArray(d.occasions)) return;
    var o = d.occasions.filter(function (x) { return String(x.vin || '').toUpperCase() === vin; })[0];
    if (!o) { if (!cache.promesse) { this.ficheDemandee = ''; AMX.toast('Cette annonce n\'est plus dans les Opportunités d\'achat.', 'attention'); } return; }
    this.ficheDemandee = ''; this.fiche(o);
  };
  /* Les coûts (marge potentielle) : direction seulement. */
  Opportunites.prototype.voitCouts = function () { return !!(AMX.perm && (AMX.perm('modifierMontants') || AMX.perm('voirResultats'))) || (AMX.estAdmin && AMX.estAdmin()); };

  Opportunites.prototype.construire = function () {
    var self = this;
    this.elEtat = h('p.occ-etat', { text: 'Chargement des opportunités…' });
    this.btnRafraichir = h('button.btn', { type: 'button', html: I.rafraichir + '<span>Rafraîchir</span>', onclick: function () { self.charger(true); if (self.onglet === 'marche' || self.onglet === 'concurrents') self.chargerMarche(true); } });
    this.btnExport = h('button.btn', { type: 'button', html: I.telecharger + '<span>Exporter Excel</span>', onclick: function () { self.exporter(); } });
    this.btnReglages = h('button.btn', { type: 'button', text: 'Réglages', onclick: function () { self.reglages(); } });
    this.btnBalayer = h('button.btn', { type: 'button', text: 'Balayer maintenant', title: 'Un passage tout de suite, dans le budget d\'appels du jour', onclick: function () { self.balayer(); } });
    this.btnSourcesTout = h('button.btn', { type: 'button', text: 'Sources des données', onclick: function () { self.sourcesModale(''); } });
    this.btnSync = h('button.btn.occ-sync#occ-sync', { type: 'button', disabled: true, onclick: function () { self.synchroniser(); } });
    var entete = h('div.entete-page', [
      h('div', { style: { minWidth: 0 } }, [h('h1', 'Opportunités d\'achat'), this.elEtat]),
      h('div.actions', [AMX.menuActions([{ bouton: this.btnRafraichir }, { bouton: this.btnExport }, { bouton: this.btnBalayer }], { titre: 'Autres actions' }), this.btnSync, this.btnReglages])
    ]);
    // Sources : une ligne de pastilles (état et fraîcheur) ; le détail s'ouvre d'un clic.
    // 26 oct. (Maxime : « cache les sources ») : la rangée de pastilles n'est plus montrée ; l'état et les gestes de chaque
    // source (filtres et clé Apify, favoris DealerSource et Manheim, lecture du marché pour l'Analyse occasion) restent dans le
    // menu « … » › Sources des données.
    this.elSrc = h('div.occ-src', { role: 'group', 'aria-label': 'Sources des données', hidden: true });
    this.elCies = h('div.barre-cies');
    this.elOnglets = h('div.occ-onglets', { role: 'tablist', 'aria-label': 'Vues' });
    this.elSuggestions = h('datalist#occ-suggestions');
    this.elQ = h('input.saisie#occ-recherche', { type: 'search', list: 'occ-suggestions', placeholder: 'Chercher : modèle, version, NIV, vendeur, ville…', autocomplete: 'off',
      onkeydown: function (e) {
        if (e.key === 'Enter') { e.preventDefault(); self.f.q = self.elQ.value; self.rafraichir(); self.elPortee.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        else if (e.key === 'Escape' && self.elQ.value) { e.stopPropagation(); self.elQ.value = ''; self.f.q = ''; self.limite = LIMITE; self.rafraichir(); }
      }, oninput: AMX.debounce(function (e) { self.f.q = e.target.value; self.limite = LIMITE; self.rafraichir(); }, 150) });
    this.elMarques = h('div.occ-pastilles#occ-marques');
    this.elSeul = h('div.segment#occ-vue');
    this.elGroupe = h('div.segment.occ-groupe#occ-groupe');
    this.construireModeles();
    this.elSources = h('div.occ-srcic#occ-sources', { role: 'group', 'aria-label': 'Sources' });
    this.elProv = h('select.saisie#occ-province', { onchange: function () { self.f.province = self.elProv.value; self.rafraichir(); } });
    this.elCote = h('select.saisie#occ-cote', { onchange: function () { self.f.cote = self.elCote.value; self.rafraichir(); } }, FILTRES_COTE.map(function (t) { return h('option', { value: t[0], text: t[1] }); }));
    this.elStatut = h('select.saisie#occ-statut', { onchange: function () { self.f.statut = self.elStatut.value; self.limite = LIMITE; self.rafraichir(); } }, STATUTS.map(function (t) { return h('option', { value: t[0], text: t[1] }); }));
    this.elUS = h('select.saisie#occ-us', { onchange: function () { self.f.us = self.elUS.value; self.limite = LIMITE; self.rafraichir(); } }, FILTRES_US.map(function (t) { return h('option', { value: t[0], text: t[1] }); }));
    this.elCfx = h('select.saisie#occ-cfx', { onchange: function () { self.f.cfx = self.elCfx.value; self.limite = LIMITE; self.rafraichir(); } }, FILTRES_CFX.map(function (t) { return h('option', { value: t[0], text: t[1] }); }));
    this.elTri = h('select.saisie#occ-tri', { 'aria-label': 'Trier', onchange: function () { self.f.tri = self.elTri.value; AMX.memo.ecrire('occ_tri', self.f.tri); self.rafraichir(); } }, TRIS.map(function (t) { return h('option', { value: t[0], text: 'Tri : ' + t[1] }); }));
    this.construirePlus();
    this.construireRecherches();
    this.elCouverture = h('div.occ-couverture');
    var filtres = h('div.carte.occ-filtres', [h('div.carte-corps', [
      h('div.occ-ligne.occ-ligne-src', [this.elSources]),
      h('div.occ-ligne', [this.elGroupe, h('div.recherche', [h('span', { html: I.recherche }), this.elQ, this.elSuggestions]), this.elPlusEnv, this.elModelesEnv, this.elRechEnv, this.elTri]),
      h('div.occ-ligne', [this.elSeul, this.elMarques])
    ])]);
    this.elPortee = h('div.portee-chiffres');
    this.elKpis = h('div.kpis.occ-kpis');
    this.elListe = h('div.occ-liste');
    this.elPanAcheter = h('div.occ-pan#occ-pan-acheter', { role: 'tabpanel' }, [filtres, this.elPortee, this.elCouverture, this.elKpis, this.elListe]);
    this.elPanMarche = h('div.occ-pan#occ-pan-marche', { role: 'tabpanel', hidden: true });
    this.elPanConc = h('div.occ-pan#occ-pan-concurrents', { role: 'tabpanel', hidden: true });
    this.corpsSourcesOnglet = h('div.occ-src-modale.occ-src-onglet');
    this.elPanSources = h('div.occ-pan#occ-pan-sources', { role: 'tabpanel', hidden: true }, [this.corpsSourcesOnglet]);
    this.elPanOffres = h('div.occ-pan#occ-pan-offres', { role: 'tabpanel', hidden: true });
    this.el = h('div.page.occ-page', [entete, this.elSrc, this.elCies, this.elOnglets, this.elPanAcheter, this.elPanOffres, this.elPanMarche, this.elPanConc, this.elPanSources]);
    this.conteneur = null;
  };

  /* ------------------------------ Onglets ------------------------------ */
  Opportunites.prototype.montrer = function (onglet) {
    if (!ONGLETS.some(function (o) { return o[0] === onglet; })) onglet = 'acheter';
    this.onglet = onglet; if (onglet !== 'sources') AMX.memo.ecrire('occ_onglet', onglet);
    this.elPanAcheter.hidden = onglet !== 'acheter'; this.elPanMarche.hidden = onglet !== 'marche'; this.elPanConc.hidden = onglet !== 'concurrents';
    this.elPanSources.hidden = onglet !== 'sources';
    this.elPanOffres.hidden = onglet !== 'offres';
    if (onglet === 'offres') {
      if (!AMX.offresGmf) { AMX.vider(this.elPanOffres); this.elPanOffres.appendChild(h('div.vide', [h('h3', 'Page à mettre à jour'), h('div', 'Rechargez la page (assets/offres-gmf.js manquant).')])); }
      else if (!this.vueOffres) { this.vueOffres = new AMX.offresGmf.Vue(this); this.elPanOffres.appendChild(this.vueOffres.el); }
      else this.vueOffres.charger(false);
    }
    this.rendreOnglets();
    if (onglet === 'sources') this.remplirSources(this.corpsSourcesOnglet, this.sourceFocus || '');
    if (onglet === 'marche' || onglet === 'concurrents') this.chargerMarche(false);
  };
  Opportunites.prototype.rendreOnglets = function () {
    var self = this, d = this.donnees, dm = AMX.occMarche && AMX.occMarche.enCache(), cie = this.compagnie;
    var compte = {
      acheter: d && d.occasions ? d.occasions.filter(function (o) { return !o.autre && self.estOpp(o) && o.statut !== 'ecartee' && o.statut !== 'achetee'; }).length : null,
      marche: dm && dm.vehicules ? (AMX.occMarche.vehiculesActuels ? AMX.occMarche.vehiculesActuels(dm) : dm.vehicules).filter(function (v) { return v.verdict === 'cher' && (!cie || v.compagnie === cie); }).length : null,
      concurrents: this.vueConc && this.vueConc.d && this.vueConc.pret ? this.vueConc.filtrer().length : null,
      offres: AMX.offresGmf && AMX.offresGmf.enCache() ? AMX.offresGmf.aTraiterPour(cie).length : null
    };
    var sous = { acheter: 'bons achats', marche: 'trop chers', concurrents: 'voisins', offres: 'à traiter' };
    var rangEtat = { rouge: 4, ambre: 3, bleu: 2, vert: 1, gris: 0 }, pire = 'gris', nbProb = 0;
    if (d) this.sourcesEtat().forEach(function (x) { if (rangEtat[x.etat] > rangEtat[pire]) pire = x.etat; if (x.etat === 'rouge' || x.etat === 'ambre') nbProb++; });
    AMX.vider(this.elOnglets);
    this.elOnglets.hidden = ONGLETS.length < 2;   // un seul onglet : pas de barre d'onglets
    if (this.elOnglets.hidden) return;
    ONGLETS.forEach(function (o) {
      self.elOnglets.appendChild(h('button.occ-onglet' + (self.onglet === o[0] ? '.actif' : ''), { type: 'button', role: 'tab', 'aria-selected': self.onglet === o[0] ? 'true' : 'false', 'data-onglet': o[0],
        title: o[0] === 'sources' ? (nbProb ? nbProb + ' source(s) à surveiller' : 'Toutes les sources sont à jour') : '',
        onclick: function () { self.sourceFocus = ''; self.montrer(o[0]); } }, o[0] === 'sources' ? [h('i.pt.' + pire), h('span', { text: o[1] })]
        : [h('span', { text: o[1] }), compte[o[0]] !== null ? h('b', { text: AMX.fmtNombre(compte[o[0]]) + ' ' + sous[o[0]] }) : null]));
    });
  };
  Opportunites.prototype.chargerMarche = function (force) {
    var self = this;
    if (!AMX.occMarche) { AMX.vider(this.elPanMarche); this.elPanMarche.appendChild(h('div.vide', [h('h3', 'Page à mettre à jour'), h('div', 'Rechargez la page (assets/occ-marche.js manquant).')])); return Promise.resolve(); }
    if (!this.vueMarche) { this.vueMarche = new AMX.occMarche.VueMarche(this); this.elPanMarche.appendChild(this.vueMarche.el); }
    if (!this.vueConc) { this.vueConc = new AMX.occMarche.VueConcurrents(this); this.elPanConc.appendChild(this.vueConc.el); }
    var poser = function (dm) {
      if (!dm) return;
      if (dm.refuse) { [self.elPanMarche, self.elPanConc].forEach(function (p) { AMX.vider(p); p.appendChild(h('div.vide', [h('div', { html: I.cadenas }), h('h3', 'Accès non autorisé'), h('div', { text: dm.erreur || '' })])); }); return; }
      self.vueMarche.rendre(dm); self.vueConc.rendre(dm); self.rendreOnglets();
    };
    if (!this.vueMarche.d) {
      this.vueMarche.elListe.appendChild(AMX.chargeur('Prix du marché'));
      AMX.occMarche.copie().then(function (dm) { if (dm && !self.vueMarche.d) poser(dm); });
    }
    return AMX.occMarche.charger(force).then(poser, function (e) {
      var t = AMX.erreurTexte(e);
      if (self.vueMarche.d) { self.vueMarche.elEtat.textContent = AMX.occMarche.texteLecture(self.vueMarche.d) + ' — mise à jour impossible : ' + t; return; }
      AMX.vider(self.vueMarche.elListe); self.vueMarche.elListe.appendChild(h('div.vide', [h('h3', 'Prix du marché indisponibles'), h('div', { text: t })]));
      AMX.vider(self.vueConc.elListe); self.vueConc.elListe.appendChild(h('div.vide', [h('h3', 'Concurrents indisponibles'), h('div', { text: t })]));
    });
  };

  /* --------------------------- Filtre des modèles ---------------------------
     24 oct. (Maxime : « mets un filtre pour inclure / exclure des modèles ») : « Exclure ces modèles » ou « Seulement ces
     modèles », cases par modèle (nombre avec les autres filtres), mémorisé sur l'appareil. La direction peut aussi les
     retirer des recherches (balayage MarketCheck et import DealerSource : réglage `modelesExclus` du serveur). */
  Opportunites.prototype.construireModeles = function () {
    var self = this;
    this.btnModeles = h('button.btn.inv2-plus#occ-modeles', { type: 'button', 'aria-expanded': 'false' });
    this.elModeMod = h('div.segment.occ-mode');
    this.elChercheMod = h('input.saisie', { type: 'search', placeholder: 'Chercher un modèle…', autocomplete: 'off', oninput: function () { self.rendreModeles(); } });
    this.elListeMod = h('div.occ-mod-liste');
    this.elPiedMod = h('div.occ-mod-pied');
    this.popModeles = h('div.inv2-pop.occ-pop-modeles', { hidden: true, role: 'dialog', 'aria-label': 'Modèles' }, [this.elModeMod, this.elChercheMod, this.elListeMod, this.elPiedMod]);
    var dehors = function (e) { if (!self.elModelesEnv.contains(e.target)) { self.popModeles.hidden = true; self.btnModeles.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', dehors, true); } };
    this.btnModeles.addEventListener('click', function () {
      self.popModeles.hidden = !self.popModeles.hidden; self.btnModeles.setAttribute('aria-expanded', self.popModeles.hidden ? 'false' : 'true');
      if (!self.popModeles.hidden) { self.rendreModeles(); document.addEventListener('mousedown', dehors, true); self.elChercheMod.focus(); }
    });
    this.elModelesEnv = h('div.inv2-plus-env.occ-modeles-env', [this.btnModeles, this.popModeles]);
  };
  /* « Filtres » : province, cote CarGurus, prix, km, année, distance, statut — dans un panneau (la source est en icônes, en haut). */
  Opportunites.prototype.construirePlus = function () {
    var self = this;
    var champNb = function (id, place, pas, cle) {
      return h('input.saisie#' + id, { type: 'number', min: '0', step: String(pas), placeholder: place, oninput: AMX.debounce(function (e) { var v = num(e.target.value); self.f[cle] = v && v > 0 ? v : 0; self.limite = LIMITE; self.rafraichir(); }, 250) });
    };
    this.elPrixMax = champNb('occ-prixmax', 'aucun', 1000, 'prixMax');
    this.elKmMax = champNb('occ-kmmax', 'aucun', 5000, 'kmMax');
    this.elDistMax = champNb('occ-distmax', 'aucune', 50, 'distMax');
    this.elAnneeMin = h('select.saisie#occ-anneemin', { onchange: function () { self.f.anneeMin = num(self.elAnneeMin.value) || 0; self.limite = LIMITE; self.rafraichir(); } });
    this.btnPlus = h('button.btn.inv2-plus#occ-plus', { type: 'button', 'aria-expanded': 'false' });
    var ligne = function (titre, el) { return h('label.occ-plus-champ', [h('span', { text: titre }), el]); };
    this.popPlus = h('div.inv2-pop.occ-pop-plus', { hidden: true, role: 'dialog', 'aria-label': 'Filtres' }, [
      h('div.occ-plus-grille', [ligne('Prix demandé maximal ($)', this.elPrixMax), ligne('Kilométrage maximal', this.elKmMax), ligne('Année-modèle minimale', this.elAnneeMin),
        ligne('Distance maximale (km de route)', this.elDistMax), ligne('Province', this.elProv), ligne('Cote CarGurus', this.elCote), ligne('Statut', this.elStatut), ligne('États-Unis', this.elUS), ligne('CARFAX', this.elCfx)]),
      h('div.occ-mod-pied', [h('button.btn.petit.fantome', { type: 'button', text: 'Effacer ces filtres', onclick: function () {
        ['prixMax', 'kmMax', 'anneeMin', 'distMax'].forEach(function (k) { self.f[k] = 0; }); self.f.province = ''; self.f.cote = ''; self.f.statut = ''; self.f.us = ''; self.f.cfx = ''; self.limite = LIMITE; self.synchroniserChamps(); self.rafraichir();
      } })])
    ]);
    var dehors = function (e) { if (!self.elPlusEnv.contains(e.target)) { self.popPlus.hidden = true; self.btnPlus.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', dehors, true); } };
    this.btnPlus.addEventListener('click', function () {
      self.popPlus.hidden = !self.popPlus.hidden; self.btnPlus.setAttribute('aria-expanded', self.popPlus.hidden ? 'false' : 'true');
      if (!self.popPlus.hidden) { document.addEventListener('mousedown', dehors, true); self.elPrixMax.focus(); }
    });
    this.elPlusEnv = h('div.inv2-plus-env.occ-plus-env', [this.btnPlus, this.popPlus]);
  };
  Opportunites.prototype.nbPlus = function () { var f = this.f; return ['prixMax', 'kmMax', 'anneeMin', 'distMax', 'province', 'cote', 'statut', 'us', 'cfx'].filter(function (k) { return !!f[k]; }).length; };
  Opportunites.prototype.synchroniserChamps = function () {
    var f = this.f, val = function (el, v) { var t = v ? String(v) : ''; if (el.value !== t) el.value = t; };
    if (this.elQ.value !== (f.q || '')) this.elQ.value = f.q || '';
    val(this.elPrixMax, f.prixMax); val(this.elKmMax, f.kmMax); val(this.elDistMax, f.distMax);
    this.elAnneeMin.value = f.anneeMin ? String(f.anneeMin) : '';
    this.elCote.value = f.cote || ''; this.elTri.value = f.tri; this.elUS.value = f.us || ''; this.elCfx.value = f.cfx || '';
    this.elStatut.value = STATUTS.some(function (x) { return x[0] === f.statut; }) ? f.statut : '';
    if ([].some.call(this.elProv.options, function (o) { return o.value === (f.province || ''); })) this.elProv.value = f.province || '';
  };
  /* « Mes recherches » : la recherche et les filtres en cours, gardés sous un nom sur cet appareil, rappelés d'un clic. */
  var CHAMPS_RECHERCHE = ['q', 'marque', 'statut', 'source', 'province', 'cote', 'prixMax', 'kmMax', 'anneeMin', 'distMax', 'us', 'cfx', 'groupe', 'vue', 'tri', 'modeles'];
  function recherchesMemo() { try { var l = JSON.parse(AMX.memo.lire('occ_recherches', '') || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  function recherchesEcrire(l) { try { AMX.memo.ecrire('occ_recherches', JSON.stringify(l.slice(0, 20))); } catch (e) {} }
  Opportunites.prototype.construireRecherches = function () {
    var self = this;
    this.btnRech = h('button.btn.inv2-plus#occ-mes-recherches', { type: 'button', 'aria-expanded': 'false', html: (I.etoile || '') + '<span>Recherches</span>', title: 'Mes recherches gardées' });
    this.elRechListe = h('div.occ-rech-liste');
    this.elRechNom = h('input.saisie#occ-rech-nom', { type: 'text', placeholder: 'Nom de cette recherche', maxlength: '60',
      onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); self.enregistrerRecherche(); } } });
    this.popRech = h('div.inv2-pop.occ-pop-rech', { hidden: true, role: 'dialog', 'aria-label': 'Mes recherches' }, [
      this.elRechListe,
      h('div.occ-rech-nouvelle', [this.elRechNom, h('button.btn.petit.primaire#occ-rech-garder', { type: 'button', text: 'Garder', onclick: function () { self.enregistrerRecherche(); } })]),
      h('p.mini.doux', 'Gardées sur cet appareil.')
    ]);
    var dehors = function (e) { if (!self.elRechEnv.contains(e.target)) { self.popRech.hidden = true; self.btnRech.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', dehors, true); } };
    this.btnRech.addEventListener('click', function () {
      self.popRech.hidden = !self.popRech.hidden; self.btnRech.setAttribute('aria-expanded', self.popRech.hidden ? 'false' : 'true');
      if (!self.popRech.hidden) { self.rendreRecherches(); document.addEventListener('mousedown', dehors, true); }
    });
    this.elRechEnv = h('div.inv2-plus-env.occ-rech-env', [this.btnRech, this.popRech]);
  };
  Opportunites.prototype.rendreRecherches = function () {
    var self = this, l = recherchesMemo();
    AMX.vider(this.elRechListe);
    if (!l.length) this.elRechListe.appendChild(h('p.mini.doux', 'Aucune recherche gardée. Réglez vos filtres, donnez un nom ci-dessous et cliquez « Garder ».'));
    l.forEach(function (r, i) {
      self.elRechListe.appendChild(h('div.occ-rech-item', [
        h('button.lien.occ-rech-appliquer', { type: 'button', text: r.nom, title: r.resume || '', onclick: function () { self.appliquerRecherche(r); self.popRech.hidden = true; self.btnRech.setAttribute('aria-expanded', 'false'); } }),
        h('button.lien.occ-rech-suppr', { type: 'button', 'aria-label': 'Retirer « ' + r.nom + ' »', html: '&times;', onclick: function () { var l2 = recherchesMemo(); l2.splice(i, 1); recherchesEcrire(l2); self.rendreRecherches(); } })
      ]));
    });
    if (!this.elRechNom.value) this.elRechNom.value = this.resumeFiltres().slice(0, 60);
  };
  Opportunites.prototype.enregistrerRecherche = function () {
    var nom = String(this.elRechNom.value || '').trim() || this.resumeFiltres().slice(0, 60) || 'Ma recherche';
    var f = this.f, garde = {}; CHAMPS_RECHERCHE.forEach(function (k) { garde[k] = f[k]; });
    var l = recherchesMemo().filter(function (r) { return r.nom !== nom; });
    l.unshift({ nom: nom, f: JSON.parse(JSON.stringify(garde)), resume: this.resumeFiltres() });
    recherchesEcrire(l); this.elRechNom.value = '';
    AMX.toast('Recherche gardée : « ' + nom + ' »', 'ok'); this.rendreRecherches();
  };
  Opportunites.prototype.appliquerRecherche = function (r) {
    var self = this, d = this.filtresDefaut();
    CHAMPS_RECHERCHE.forEach(function (k) { self.f[k] = (r.f && r.f[k] !== undefined) ? r.f[k] : d[k]; });
    if (!this.f.modeles || !Array.isArray(this.f.modeles.liste)) this.f.modeles = { mode: 'exclure', liste: [], noms: {} };
    try { AMX.memo.ecrire('occ_modeles', JSON.stringify(this.f.modeles)); AMX.memo.ecrire('occ_groupe', this.f.groupe); AMX.memo.ecrire('occ_tri', this.f.tri); } catch (e) {}
    this.limite = LIMITE; this.rendre();
    AMX.toast('Recherche « ' + r.nom + ' » appliquée', 'ok');
  };
  /* Les filtres actifs, chacun avec de quoi le retirer (puces cliquables de « Chiffres et liste »). */
  Opportunites.prototype.filtresActifs = function () {
    var self = this, f = this.f, l = [];
    var ajout = function (t, retirer) { l.push({ t: t, retirer: function () { retirer(); self.limite = LIMITE; self.synchroniserChamps(); self.rafraichir(); } }); };
    if (f.q) ajout('« ' + f.q + ' »', function () { f.q = ''; });
    if (f.marque) ajout(nomMarque(f.marque), function () { f.marque = ''; });
    if (f.modeles && f.modeles.liste.length) ajout(this.texteModeles(), function () { f.modeles = { mode: 'exclure', liste: [], noms: {} }; AMX.memo.ecrire('occ_modeles', ''); });
    if (f.prixMax) ajout(AMX.fmtArgent(f.prixMax) + ' au plus', function () { f.prixMax = 0; });
    if (f.kmMax) ajout(AMX.fmtNombre(f.kmMax) + ' km au plus', function () { f.kmMax = 0; });
    if (f.anneeMin) ajout(f.anneeMin + ' et plus', function () { f.anneeMin = 0; });
    if (f.distMax) ajout('à ' + AMX.fmtNombre(f.distMax) + ' km au plus', function () { f.distMax = 0; });
    if (f.source) ajout(nomSource(f.source), function () { f.source = ''; });
    if (f.province) ajout(f.province, function () { f.province = ''; });
    if (f.cote) ajout(FILTRES_COTE.filter(function (x) { return x[0] === f.cote; })[0][1], function () { f.cote = ''; });
    if (f.statut) ajout((STATUTS.filter(function (s) { return s[0] === f.statut; })[0] || [0, f.statut])[1], function () { f.statut = ''; });
    if (f.us) ajout((FILTRES_US.filter(function (x) { return x[0] === f.us; })[0] || [0, 'É.-U.'])[1], function () { f.us = ''; });
    if (f.cfx) ajout('CARFAX : ' + (FILTRES_CFX.filter(function (x) { return x[0] === (f.cfx === 'accident' ? 'verifier' : f.cfx); })[0] || [0, f.cfx])[1].toLowerCase(), function () { f.cfx = ''; });
    return l;
  };
  Opportunites.prototype.resumeFiltres = function () { return this.filtresActifs().map(function (x) { return x.t; }).join(' · '); };
  Opportunites.prototype.ecrireModeles = function () {
    var m = this.f.modeles;
    try { AMX.memo.ecrire('occ_modeles', JSON.stringify({ mode: m.mode, liste: m.liste, noms: m.noms })); } catch (e) {}
    this.limite = LIMITE; this.rafraichir();
  };
  Opportunites.prototype.texteModeles = function () {
    var m = this.f.modeles; if (!m.liste.length) return '';
    var noms = m.liste.map(function (k) { return m.noms[k] || k.replace('|', ' '); });
    return (m.mode === 'inclure' ? 'Seulement : ' : 'Sans : ') + noms.slice(0, 3).join(', ') + (noms.length > 3 ? ' + ' + (noms.length - 3) : '');
  };
  Opportunites.prototype.rendreModeles = function () {
    var self = this, m = this.f.modeles, d = this.donnees || {}, p = d.params || {};
    var n = m.liste.length;
    this.btnModeles.innerHTML = I.filtre + '<span>' + (n ? (m.mode === 'inclure' ? 'Modèles : ' + n + ' seulement' : 'Modèles : ' + n + ' exclu' + (n > 1 ? 's' : '')) : 'Modèles') + '</span>';
    this.btnModeles.classList.toggle('actif', n > 0);
    if (this.popModeles.hidden) return;
    AMX.vider(this.elModeMod);
    [['exclure', 'Exclure ces modèles'], ['inclure', 'Seulement ces modèles']].forEach(function (x) {
      self.elModeMod.appendChild(h('button' + (m.mode === x[0] ? '.actif' : ''), { type: 'button', 'data-mode': x[0], text: x[1], onclick: function () { m.mode = x[0]; self.ecrireModeles(); } }));
    });
    // Modèles présents (nombre avec les autres filtres) + ceux déjà choisis
    var pour = d.occasions ? this.filtrerBase('modeles') : [], par = {};   // toutes les annonces des autres filtres, quelle que soit la vue
    pour.forEach(function (o) { var k = cleModele(o); if (!par[k]) par[k] = { cle: k, nom: nomModele(o), marque: nomMarque(o.marque), n: 0 }; par[k].n++; });
    (d.occasions || []).forEach(function (o) { var k = cleModele(o); if (!par[k] && m.liste.indexOf(k) >= 0) par[k] = { cle: k, nom: nomModele(o), marque: nomMarque(o.marque), n: 0 }; });
    m.liste.forEach(function (k) { if (!par[k]) par[k] = { cle: k, nom: m.noms[k] || k.replace('|', ' '), marque: '', n: 0 }; });
    var q = this.elChercheMod.value;
    var lst = Object.keys(par).map(function (k) { return par[k]; }).filter(function (x) { return !q || AMX.correspond([x.nom], q); });
    lst.sort(function (a, b) { return a.marque.localeCompare(b.marque, 'fr') || a.nom.localeCompare(b.nom, 'fr'); });
    var haut = this.elListeMod.scrollTop;
    AMX.vider(this.elListeMod);
    if (!lst.length) this.elListeMod.appendChild(h('div.mini.doux', { text: q ? 'Aucun modèle pour « ' + q + ' ».' : 'Aucune annonce pour ces filtres.' }));
    var marque = null;
    lst.forEach(function (x) {
      if (x.marque !== marque) { marque = x.marque; if (marque) self.elListeMod.appendChild(h('div.occ-mod-marque', { text: marque })); }
      var coche = m.liste.indexOf(x.cle) >= 0;
      var cb = h('input', { type: 'checkbox', 'data-modele': x.cle });
      cb.checked = coche;
      cb.addEventListener('change', function () {
        var i = m.liste.indexOf(x.cle);
        if (cb.checked && i < 0) { m.liste.push(x.cle); m.noms[x.cle] = x.nom; }
        if (!cb.checked && i >= 0) { m.liste.splice(i, 1); delete m.noms[x.cle]; }
        self.ecrireModeles();
      });
      self.elListeMod.appendChild(h('label.occ-mod' + (coche ? '.coche' : ''), [cb, h('span', { text: x.nom }), h('b', { text: String(x.n) })]));
    });
    this.elListeMod.scrollTop = haut;
    AMX.vider(this.elPiedMod);
    if (n) this.elPiedMod.appendChild(h('button.btn.petit.fantome', { type: 'button', text: 'Tout décocher', onclick: function () { m.liste = []; m.noms = {}; self.ecrireModeles(); } }));
    var serveur = p.modelesExclus || [];
    if (d.peutRegler && m.mode === 'exclure' && n) {
      this.elPiedMod.appendChild(h('button.btn.petit#occ-mod-serveur', { type: 'button', text: 'Ne plus les chercher', title: 'Retire ces modèles du balayage MarketCheck et de l\'import DealerSource, pour tout le monde', onclick: function () { self.exclureServeur(); } }));
    }
    if (serveur.length) this.elPiedMod.appendChild(h('div.mini.doux', { text: 'Plus cherchés (Réglages) : ' + serveur.join(', ') }));
  };
  Opportunites.prototype.exclureServeur = function () {
    var self = this, m = this.f.modeles, d = this.donnees || {}, p = d.params || {};
    var noms = m.liste.map(function (k) { return m.noms[k] || k.replace('|', ' '); });
    var deja = (p.modelesExclus || []).map(function (t) { return AMX.texteCherche(t); });
    var ajout = noms.filter(function (t) { return deja.indexOf(AMX.texteCherche(t)) < 0; });
    if (!ajout.length) { AMX.toast('Ces modèles ne sont déjà plus cherchés.', 'ok'); return; }
    AMX.confirmer('Ne plus chercher ces modèles ?', ajout.join(', ') + ' — plus balayés par MarketCheck, ignorés à l\'import DealerSource et retirés de la liste, pour tout le monde. On les remet dans Réglages.', { ok: 'Ne plus les chercher' }).then(function (ok) {
      if (!ok) return;
      return AMX.post({ action: 'occasionsParams', params: { modelesExclus: (p.modelesExclus || []).concat(ajout) } }).then(function (r) {
        if (!r || r.ok === false || r.refuse) { AMX.toast((r && r.erreur) || 'Refusé', 'erreur'); return; }
        if (!r.params || !Array.isArray(r.params.modelesExclus)) { AMX.toast('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).', 'erreur'); return; }
        m.liste = []; m.noms = {}; self.ecrireModeles();
        AMX.toast(ajout.length + ' modèle' + (ajout.length > 1 ? 's' : '') + ' retiré' + (ajout.length > 1 ? 's' : '') + ' des recherches', 'ok');
        self.charger(true);
      });
    }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };

  Opportunites.prototype.charger = function (manuel, silencieux) {
    var self = this, gen = ++this.generation;
    if (manuel) this.btnRafraichir.classList.add('occupe');
    if (!this.donnees) {
      if (cache.rep) { this.donnees = cache.rep; this.rendre(); this.ouvrirFicheDemandee(); }
      else AMX.cacheLocal.lireGz('occasions', 7 * 86400000).then(function (o) {
        if (gen !== self.generation || self.donnees || !o || !o.donnees || !Array.isArray(o.donnees.occasions)) return;
        self.donnees = o.donnees; self.copieLe = o.quand; self.rendre();
      }).catch(function () {});
    }
    return charger(!!manuel).then(function (d) {
      if (gen !== self.generation) return;
      self.btnRafraichir.classList.remove('occupe');
      self.donnees = d; self.erreur = ''; self.copieLe = 0;
      self.rendre();
      self.ouvrirFicheDemandee();
      self.chargerUS();
      self.chargerMh(!!manuel);
      if (manuel && !silencieux && !d.refuse) AMX.toast(d.occasions.length + ' annonce' + (d.occasions.length > 1 ? 's' : '') + ' suivie' + (d.occasions.length > 1 ? 's' : ''), 'ok');
    }, function (e) {
      if (gen !== self.generation) return;
      self.btnRafraichir.classList.remove('occupe');
      self.erreur = AMX.erreurTexte(e); self.rendre();
      AMX.toast((self.donnees ? 'Opportunités : mise à jour impossible (copie du navigateur affichée) — ' : 'Impossible de charger les opportunités — ') + self.erreur, 'erreur');
    });
  };

  /* 21 nov. : les fiches Manheim (BMW FS) — l'historique du prix demandé de chaque véhicule ; seulement s'il y a des annonces BMW FS. */
  Opportunites.prototype.chargerMh = function (force) {
    var self = this, d = this.donnees;
    if (!AMX.manheim || !AMX.manheim.charger || !d || !Array.isArray(d.occasions)) return;
    if (!d.occasions.some(function (o) { return o.source === 'manheim'; })) return;
    if (this.mhCharge && !force) return;
    this.mhCharge = true;
    AMX.manheim.charger(!!force).then(function () { if (self.donnees) self.rafraichirListeSeule(); }, function () { self.mhCharge = false; });
  };
  /* Taux du jour, paramètres d'exportation et gros É.-U. des évaluations (?evaluationsUs=1) : une fois par page. */
  Opportunites.prototype.chargerUS = function (force) {
    var self = this;
    if (!AMX.export || (this.usCharge && !force)) return;
    this.usCharge = true;
    Promise.all([AMX.export.charger(), AMX.export.verdicts(force)]).then(function (r) { self.verdictsUs = r[1] || {}; if (self.donnees) self.rafraichirListeSeule(); }, function () {});
  };
  /* Le calcul retenu pour une annonce : la concession choisie, sinon la plus avantageuse (celle du serveur). */
  /* 11 nov. : une BMW à vendre (BMW FS ou ailleurs) → le calculateur de location BMW (Inventaire › Occasion › Location BMW). */
  function locBmw(o) {
    return /^BMW$/i.test(String(o && o.marque || '').trim()) && !!(AMX.locationBmw && AMX.locationBmw.peutVoir && AMX.locationBmw.peutVoir()) && (!AMX.voitOnglet || AMX.voitOnglet('inventaire', 'locbmw'));
  }
  Opportunites.prototype.calc = function (o) {
    if (this.compagnie) return (o.par && o.par[this.compagnie]) || null;
    return o.calc || null;
  };
  /* Règle de Maxime (24 oct.) : bon achat = prix demandé égal ou plus bas que le gros OpenLane. */
  Opportunites.prototype.estOpp = function (o) { var k = this.calc(o); return !!(k && k.sousGros); };
  /* `sauf` = le filtre qu'on ne compte pas (pour le nombre d'une pastille : ce qu'on verrait en cliquant).
     Vue « 20 meilleures par marque » (24 oct., Maxime) : tous les bons achats et les annonces suivies, complétés jusqu'à
     `topParMarque` (20) par marque avec les meilleures des autres — une marque sans bon achat garde ses 20 meilleures. */
  Opportunites.prototype.filtrer = function (sauf) {
    var self = this, d = this.donnees, f = this.f;
    if (!d || !d.occasions) return [];
    var base = this.filtrerBase(sauf);
    if (f.vue === 'suivies' && sauf !== 'vue') return base.filter(function (o) { return o.statut === 'suivie'; });
    if (f.groupe === 'autres') {
      // Autres marques : le serveur envoie déjà les 50 meilleures ; « Bons achats » n'en garde que les prix ≤ gros OpenLane.
      if (sauf === 'vue' || f.vue !== 'bons') return base;   // « Les 50 meilleures » 
      return base.filter(function (o) { return self.estOpp(o) || o.statut === 'suivie'; });
    }
    if (sauf === 'vue' || f.vue === 'toutes') return base;
    if (f.vue === 'bons') return base.filter(function (o) { return self.estOpp(o) || o.statut === 'suivie'; });
    if (estFavori(sourceFiltre(f.source))) return base;   // place de marché : tout ce qui est à vendre
    var pp = d.params || {}, top = nb(pp.topParMarque) ? pp.topParMarque : 20, cap = nb(pp.parModeleTop) ? pp.parModeleTop : 3, marge = pp.marge || 0, par = {}, garder = [];
    base.forEach(function (o) { var m = String(o.marque || '').toUpperCase(); (par[m] = par[m] || []).push(o); });
    // 24 oct. (Maxime : « les 15 BMW qui sortent sont des X3 ») : au plus `parModeleTop` d'un même modèle d'abord, puis la marque
    // est complétée au score ; les bons achats et les suivies restent toujours.
    Object.keys(par).forEach(function (m) {
      var l = par[m].slice().sort(function (x, y) { return scoreDe(self.calc(y), marge) - scoreDe(self.calc(x), marge); });
      var pris = {}, n = 0, parMod = {};
      l.forEach(function (o) { if (n >= top) return; var k = cleModele(o); if (cap && (parMod[k] || 0) >= cap) return; parMod[k] = (parMod[k] || 0) + 1; pris[o.vin] = true; n++; });
      l.forEach(function (o) { if (n >= top || pris[o.vin]) return; pris[o.vin] = true; n++; });
      l.forEach(function (o) { if (pris[o.vin] || self.estOpp(o) || o.statut === 'suivie') garder.push(o); });
    });
    return garder;
  };
  Opportunites.prototype.filtrerBase = function (sauf) {
    var self = this, d = this.donnees, f = this.f, mods = f.modeles || { liste: [] };
    var autres = f.groupe === 'autres';
    return d.occasions.filter(function (o) {
      if (sauf !== 'groupe' && !!o.autre !== autres) return false;
      if (!self.calc(o)) return false;
      if (sauf !== 'statut') { if (f.statut === '' && (o.statut === 'ecartee' || o.statut === 'achetee')) return false; if (f.statut && f.statut !== 'tous' && o.statut !== f.statut) return false; }
      if (sauf !== 'modeles' && mods.liste.length) { var dans = mods.liste.indexOf(cleModele(o)) >= 0; if (mods.mode === 'inclure' ? !dans : dans) return false; }
      if (sauf !== 'marque' && f.marque && String(o.marque || '').toUpperCase() !== f.marque) return false;
      if (sauf !== 'source' && f.source && sourceDe(o) !== sourceFiltre(f.source)) return false;
      if (sauf !== 'province' && f.province && String(o.province || '').toUpperCase() !== f.province) return false;
      if (sauf !== 'cote' && f.cote) { if (f.cote === 'sans' ? !!COTES[o.coteCg] : rangCote(o) < COTES[f.cote].r) return false; }
      if (f.prixMax && !(num(o.prix) <= f.prixMax)) return false;
      if (f.kmMax && nb(num(o.km)) && num(o.km) > f.kmMax) return false;
      if (f.anneeMin && !(num(o.annee) >= f.anneeMin)) return false;
      if (f.distMax) { var kd = self.calc(o); if (!kd || !nb(kd.distance) || kd.distance > f.distMax) return false; }
      if (sauf !== 'cfx' && f.cfx) { var ec = etatCfx(o); if (f.cfx === 'sans' ? ec !== 'n' : ((f.cfx === 'verifier' || f.cfx === 'accident') ? ec !== 'v' : (ec === 'n' || ec === 'v'))) return false; }
      if (sauf !== 'us' && f.us) { if (!exportable(o)) return false; if (f.us === 'plus') { var u = self.us(o); if (!u || u.verdict.meilleur !== 'us') return false; } }
      if (sauf !== 'q' && f.q && !AMX.correspond([o.annee, o.marque, o.modele, o.version, o.vin, o.vendeur, o.ville, o.province, o.couleur, o.typeInv], f.q)) return false;
      return true;
    });
  };
  Opportunites.prototype.trier = function (l) {
    var self = this, t = this.f.tri;
    var v = function (o) {
      var k = self.calc(o) || {};
      if (t === 'gros') return nb(k.profitGros) ? k.profitGros : -1e12;
      if (t === 'detail') return nb(k.profitDetail) ? k.profitDetail : -1e12;
      if (t === 'cote') return rangCote(o) * 1e7 - (nb(num(o.ecartMarche)) ? num(o.ecartMarche) : 0);
      if (t === 'marche') return nb(num(o.ecartMarche)) ? -num(o.ecartMarche) : -1e12;
      if (t === 'prix') return -(num(o.prix) || 1e12);
      if (t === 'km') return -(num(o.km) || 1e12);
      if (t === 'nouveau') return new Date(o.premiereVue || 0).getTime();
      if (t === 'baisse') { var ev = evolMh(o); if (ev && ev.ecartTotal !== null) return -ev.ecartTotal; var bp = num(o.baissePrix); if (nb(bp)) return Math.abs(bp); return nb(num(o.prixPrecedent)) && nb(num(o.prix)) ? num(o.prixPrecedent) - num(o.prix) : -1e12; }
      if (t === 'distance') return -(nb(k.distance) ? k.distance : 1e12);
      return scoreDe(k, (self.donnees.params || {}).marge || 0);
    };
    return l.slice().sort(function (x, y) { return v(y) - v(x); });
  };

  Opportunites.prototype.rendre = function () {
    var self = this, d = this.donnees;
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: this.compagnie, onchange: function (c) { self.compagnie = c; self.rendre(); } });
    if (!d) {
      this.elEtat.textContent = this.erreur ? 'Serveur injoignable : ' + this.erreur : 'Chargement des opportunités…';
      AMX.vider(this.elListe); AMX.vider(this.elKpis); AMX.vider(this.elPortee);
      if (!this.erreur) this.elListe.appendChild(AMX.chargeur('Opportunités d\'achat'));
      return;
    }
    if (d.refuse) { this.elEtat.textContent = d.erreur || 'Accès refusé.'; AMX.vider(this.elListe); this.elListe.appendChild(h('div.vide', [h('div', { html: I.cadenas }), h('h3', 'Accès non autorisé'), h('div', { text: d.erreur || '' })])); return; }
    this.btnReglages.style.display = d.peutRegler ? '' : 'none';
    this.btnBalayer.style.display = d.admin ? '' : 'none';
    var p = d.params || {};
    // Une ligne courte : ce que l'outil cherche et la fraîcheur ; le détail est dans les pastilles des sources.
    this.elEtat.textContent = (this.copieLe ? 'Copie du ' + AMX.copieTexte(this.copieLe) + (this.erreur ? ' — mise à jour impossible : ' + this.erreur : ' — mise à jour en cours…') + ' · ' : '') +
      'Véhicules ' + p.anneeMin + ' et plus, ' + AMX.fmtNombre(p.kmMax) + ' km au plus, partout au Canada (Manheim et DealerSource : tout ce qui est à vendre), comparés au gros OpenLane (transport compris).';
    this.rendreSources();
    this.rendreOnglets();
    // Provinces présentes
    var provs = {}; (d.occasions || []).forEach(function (o) { if (o.province) provs[String(o.province).toUpperCase()] = true; });
    var pv = this.f.province;
    AMX.vider(this.elProv); this.elProv.appendChild(h('option', { value: '', text: 'Tout le Canada' }));
    Object.keys(provs).sort().forEach(function (x) { self.elProv.appendChild(h('option', { value: x, text: x })); });
    this.elProv.value = provs[pv] ? pv : ''; this.f.province = this.elProv.value;
    var annees = {}; (d.occasions || []).forEach(function (o) { var a = num(o.annee); if (a) annees[a] = true; });
    AMX.vider(this.elAnneeMin); this.elAnneeMin.appendChild(h('option', { value: '', text: 'Toutes' }));
    Object.keys(annees).sort().forEach(function (a) { self.elAnneeMin.appendChild(h('option', { value: a, text: a + ' et plus' })); });
    // Suggestions de la recherche : les modèles présents (marque + modèle), puis les villes.
    var sugg = {}, villes = {};
    (d.occasions || []).forEach(function (o) { var mm = (nomMarque(o.marque) + ' ' + (o.modele || '')).trim(); if (mm) sugg[mm] = (sugg[mm] || 0) + 1; if (o.ville) villes[o.ville] = true; });
    AMX.vider(this.elSuggestions);
    Object.keys(sugg).sort(function (a, b) { return sugg[b] - sugg[a]; }).slice(0, 150).concat(Object.keys(villes).sort().slice(0, 80))
      .forEach(function (t) { self.elSuggestions.appendChild(h('option', { value: t })); });
    this.synchroniserChamps();
    this.rafraichir();
  };

  /* Sources (24 oct., Maxime : « Source c'est un trop gros paragraphe ») : une pastille par source — point de couleur
     (vert = à jour, ambre = vieillit, rouge = en panne, bleu = en cours, gris = pas branché) et fraîcheur ; le détail et les
     gestes (filtres, lire maintenant, clé, favori) s'ouvrent dans une fenêtre. */
  /* 25 déc. (Maxime : « pourquoi DealerSource est à zéro ») : lu, mais plus rien en vente — les enchères de la dernière lecture sont finies. */
  Opportunites.prototype.encheresFinies = function (id) {
    var d = this.donnees || {}, x = d[id] || {};
    return !!(x.le && !(d.occasions || []).some(function (o) { return o.source === id; }));
  };
  Opportunites.prototype.sourcesEtat = function () {
    var d = this.donnees || {}, e = d.etat || {}, dern = e.dernier || {}, a = d.apify || {}, g = d.gmf || {}, mh = d.manheim || {}, m = d.marche, ol = e.openlane;
    var dn = a.derniere || {}, md = (m && m.derniere) || {};
    return [
      { id: 'mc', nom: 'Concessionnaires', etat: !e.cle ? 'rouge' : (heures(dern.le) < 5 ? 'vert' : (heures(dern.le) < 26 ? 'ambre' : 'rouge')), texte: !e.cle ? 'clé absente' : (dern.le ? ilYa(dern.le) : 'pas encore lu') },
      { id: 'sites', nom: 'Sites d\'annonces', etat: !a.present ? 'gris' : (a.enCours ? 'bleu' : (heures(dn.le) < 30 ? 'vert' : 'ambre')), texte: !a.present ? 'pas branché' : (a.enCours ? 'lecture en cours' : (dn.le ? ilYa(dn.le) : 'pas encore lu')) },
      { id: 'gmf', nom: 'DealerSource', etat: g.le ? (this.encheresFinies('gmf') ? 'rouge' : heures(g.le) < 72 ? 'vert' : (heures(g.le) < 168 ? 'ambre' : 'rouge')) : 'gris', texte: g.le ? ilYa(g.le) + (this.encheresFinies('gmf') ? ' — enchères terminées, à relire' : '') : 'jamais lu' },
      { id: 'manheim', nom: 'Manheim', etat: mh.le ? (this.encheresFinies('manheim') ? 'rouge' : heures(mh.le) < 72 ? 'vert' : (heures(mh.le) < 168 ? 'ambre' : 'rouge')) : 'gris', texte: mh.le ? ilYa(mh.le) + (this.encheresFinies('manheim') ? ' — enchères terminées, à relire' : '') : 'jamais lu' },
      { id: 'ol', nom: 'OpenLane', etat: ol ? (ol.connecte ? 'vert' : 'rouge') : 'gris', texte: ol ? (ol.connecte ? 'connecté' : 'pas connecté') : '—' },
      { id: 'marche', nom: 'Marché', etat: !m ? 'gris' : (m.enCours ? 'bleu' : (md.le ? (heures(md.le) < 8 * 24 ? 'vert' : 'ambre') : 'gris')), texte: !m ? 'à installer' : (m.enCours ? 'lecture en cours' : (md.le ? ilYa(md.le) : 'lundi, 6 h')) }
    ];
  };
  Opportunites.prototype.rendreSources = function () {
    var self = this;
    AMX.vider(this.elSrc);
    this.elSrc.appendChild(h('span.occ-src-l', { text: 'Sources' }));
    this.sourcesEtat().forEach(function (x) {
      self.elSrc.appendChild(h('button.occ-src-puce.' + x.etat, { type: 'button', 'data-source': x.id, title: 'Détails et réglages de cette source', onclick: function () { self.sourcesModale(x.id); } },
        [h('i.pt'), h('span.n', { text: x.nom }), h('span.t', { text: x.texte })]));
    });
    if (this.corpsSources && this.corpsSources.isConnected) this.remplirSources(this.corpsSources, this.sourceFocus);
    if (this.onglet === 'sources' && this.corpsSourcesOnglet) this.remplirSources(this.corpsSourcesOnglet, this.sourceFocus || '');
    if (this.elOnglets) this.rendreOnglets();
  };
  // 26 oct. : les sources ne s'ouvrent plus dans une fenêtre mais dans l'onglet « Sources » (focus = la source à montrer).
  Opportunites.prototype.sourcesModale = function (focus) {
    this.sourceFocus = focus || '';
    this.montrer('sources');
    var cible = this.corpsSourcesOnglet.querySelector('.occ-src-bloc.focus');
    if (cible) setTimeout(function () { cible.scrollIntoView({ block: 'nearest' }); }, 30);
  };
  Opportunites.prototype.remplirSources = function (el, focus) {
    var self = this, d = this.donnees || {}, e = d.etat || {}, dern = e.dernier || {}, g = d.gmf, mh = d.manheim, etats = {};
    this.sourcesEtat().forEach(function (x) { etats[x.id] = x; });
    AMX.vider(el);
    var blocSrc = function (id, titre, rythme, lignes, actions) {
      var x = etats[id] || { etat: 'gris', texte: '' };
      return h('section.occ-src-bloc' + (focus === id ? '.focus' : ''), { 'data-source': id }, [
        h('div.occ-src-tete', [h('i.pt.' + x.etat), h('b', { text: titre }), h('span.doux', { text: rythme }), h('span.occ-src-etat.' + x.etat, { text: x.texte })]),
        h('div.occ-src-lignes', lignes.filter(Boolean).map(function (t) { return typeof t === 'string' ? h('div', { text: t }) : t; })),
        actions && actions.filter(Boolean).length ? h('div.occ-apify-actions', actions.filter(Boolean)) : null
      ]);
    };
    // 1. MarketCheck
    var couv = d.couverture || {}, cles = Object.keys(couv).sort();
    var tableCouv = cles.length ? h('div.occ-couv-grille', cles.map(function (m) {
      var c = couv[m], ratio = c.modeles ? Math.round(c.lus / c.modeles * 100) : 0;
      return h('div.occ-couv', [h('span.m', { text: nomMarque(m) }), h('span.barre-couv', [h('span', { style: { width: ratio + '%' } })]), h('span.t', { text: c.lus + ' / ' + c.modeles + ' modèles-années lus' }),
        d.admin && c.lus < c.modeles ? h('button.btn.petit.fantome', { type: 'button', text: 'Lire ' + nomMarque(m) + ' maintenant', onclick: function (ev) { self.rattraper(m, ev.target); } }) : null]);
    })) : null;
    var ea = d.autres;
    el.appendChild(blocSrc('mc', 'Concessionnaires du Canada (MarketCheck)', 'automatique, aux 2 h', [
      !e.cle ? 'Clé MarketCheck absente : Admin › Données de marché.' : '',
      dern.le ? 'Dernier passage ' + AMX.fmtDate(dern.le, true) + ' : ' + (dern.gardees || 0) + ' annonces gardées, ' + (dern.ol || 0) + ' prévisions OpenLane.' : 'Pas encore balayé.',
      AMX.fmtNombre(e.appelsMois || 0) + ' / ' + AMX.fmtNombre(e.budgetMois || 0) + ' appels ce mois-ci · un modèle-année par appel, les moins chères d\'abord.',
      tableCouv,
      ea ? 'Autres marques : ' + AMX.fmtNombre(ea.unites || 0) + ' modèles-années suivis, ' + AMX.fmtNombre(ea.appelsMois || 0) + ' / ' + AMX.fmtNombre(ea.budgetMois || 0) + ' appels.' : ''
    ]));
    // 2. Sites d'annonces
    var elA = h('div'); this.rendreApify(elA);
    el.appendChild(blocSrc('sites', 'Sites d\'annonces (AutoTrader.ca, Kijiji, CarGurus.ca, Carpages.ca)', 'automatique, 1 fois par jour', [elA]));
    // 3. DealerSource
    var signet = CODE_SIGNET_GMF ? h('a.btn.petit.primaire', { href: CODE_SIGNET_GMF, text: 'Automax ← DealerSource', title: 'Glissez ce bouton dans votre barre de favoris', draggable: 'true' }) : null;
    if (signet) signet.addEventListener('click', function (ev) { ev.preventDefault(); AMX.toast('Glissez ce bouton dans la barre de favoris de Chrome (Cmd+Shift+B pour l\'afficher), puis cliquez-le sur DealerSource › Acheter.', 'attention', 8000); });
    el.appendChild(blocSrc('gmf', 'GM Financial DealerSource', 'extension Chrome (automatique) ou favori', [
      'Avec l\'extension Automax 3.16 ou plus : les véhicules à vendre sont relus aux 3 heures (7 h à 21 h), si Chrome est ouvert et connecté à DealerSource et à ScanAutomax.',
      g && g.le ? 'Dernière lecture ' + AMX.fmtDate(g.le, true) + ' par ' + (g.par || '?') + ' : ' + (g.recues || 0) + ' véhicules lus, ' + (g.gardees || 0) + ' gardés.' : 'Pas encore lu.',
      'Glissez le bouton dans vos favoris (une fois), puis cliquez-le sur gmfdealersource.ca › Acheter : il lit toutes les pages (rien n\'est acheté).',
      'Le même favori, cliqué sur « Mes transactions », entre vos achats des 30 derniers jours au registre (statut « Acheté », en violet à confirmer) — une concession à la fois. Mis à jour le 26 oct. : re-glissez le bouton une fois.'
    ], [signet]));
    // 3b. Manheim (BMW Financial Services)
    var signetMh = CODE_SIGNET_MANHEIM ? h('a.btn.petit.primaire', { href: CODE_SIGNET_MANHEIM, text: 'Automax ← Manheim', title: 'Glissez ce bouton dans votre barre de favoris', draggable: 'true' }) : null;
    if (signetMh) signetMh.addEventListener('click', function (ev) { ev.preventDefault(); AMX.toast('Glissez ce bouton dans la barre de favoris de Chrome (Cmd+Shift+B pour l\'afficher), puis cliquez-le sur marketplace.manheim.ca.', 'attention', 8000); });
    el.appendChild(blocSrc('manheim', 'Manheim — BMW Financial Services', 'favori, à la demande', [
      mh && mh.le ? 'Dernière lecture ' + AMX.fmtDate(mh.le, true) + ' par ' + (mh.par || '?') + ' : ' + (mh.recues || 0) + ' disponibles lus, ' + (mh.gardees || 0) + ' gardés.' : 'Pas encore lu.',
      'Glissez le bouton dans vos favoris (une fois). Sur marketplace.manheim.ca, cliquez-le dans l\'onglet « Disponible » (les véhicules à vendre arrivent ici, classés comme les autres annonces), puis dans l\'onglet « Achats » (photos et état ajoutés à nos véhicules). Il lit toutes les pages ; rien n\'est misé ni acheté.'
    ], [signetMh]));
    // 4. OpenLane
    var ol = e.openlane;
    el.appendChild(blocSrc('ol', 'OpenLane (prévision de gros)', 'automatique', [
      ol && ol.connecte ? 'Connecté : chaque annonce reçoit la prévision de gros au km de l\'annonce.' : 'Pas connecté : un administrateur clique le favori « Automax ← OpenLane » dans OpenLane (compte Hawkesbury).',
      ol && ol.erreur ? 'Dernière erreur : ' + ol.erreur : ''
    ]));
    // 5. Marché hebdomadaire
    var m = d.marche, md = (m && m.derniere) || {};
    var bLire = m && d.admin && !m.enCours ? h('button.btn.petit#occ-marche-lire', { type: 'button', text: 'Lire maintenant', onclick: function () { AMX.occMarche && AMX.occMarche.lancer(bLire, function () { self.charger(true); self.chargerMarche(true); }); } }) : null;
    el.appendChild(blocSrc('marche', 'Lecture du marché (Apify) — pour Inventaire › Analyse occasion', 'automatique, le lundi', !m ? ['Le script n\'est pas à jour : créez OccMarche.gs dans l\'éditeur et déployez.'] : [
      md.le ? 'Dernière lecture ' + AMX.fmtDate(md.le, true) + ' : ' + AMX.fmtNombre(md.gardees || 0) + ' annonces de ' + AMX.fmtNombre(md.vendeurs || 0) + ' concessionnaires (' + AMX.fmtNombre(md.lignes || 0) + ' modèles de notre stock).' : 'Pas encore lu : la première lecture part lundi à partir de 6 h.',
      'Concessionnaires seulement, ' + m.rayon + ' km autour de ' + m.centre + ' · ≈ ' + AMX.fmtNombre(m.estime || 0) + ' $ US par lecture · ' + AMX.fmtNombre(Math.round((m.depense || 0) * 100) / 100) + ' / ' + AMX.fmtNombre(m.budget || 0) + ' $ US ce mois-ci.',
      m.erreur ? 'Erreur : ' + m.erreur : ''
    ], [bLire]));
  };
  /* Rattrapage d'une marque (admin) : ses modèles-années jamais lus, tout de suite (dans le budget du jour). */
  Opportunites.prototype.rattraper = function (marque, b) {
    var self = this;
    if (b) b.classList.add('occupe');
    AMX.post({ action: 'occasionsBalayer', marques: [marque], mc: 16, ol: 15 }, { delai: 300000, secours: false }).then(function (r) {
      if (b) b.classList.remove('occupe');
      if (!r || r.ok === false || r.refuse) { AMX.toast((r && r.erreur) || 'Refusé', 'attention', 8000); return; }
      AMX.toast(nomMarque(marque) + ' : ' + (r.unites || 0) + ' modèles-années lus, ' + (r.gardees || 0) + ' annonces, ' + (r.ol || 0) + ' prévisions OpenLane' + (r.erreurs && r.erreurs.length ? ' — ' + r.erreurs[0] : ''), r.erreurs && r.erreurs.length ? 'attention' : 'ok', 9000);
      self.charger(true);
    }).catch(function (e) { if (b) b.classList.remove('occupe'); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };

  /* Filtres, « Chiffres et liste », chiffres, liste — sans reconstruire la recherche (le curseur reste). */
  /* Sites d'annonces (Apify) : état, lecture manuelle (admin), clé (propriétaire, jamais affichée). */
  Opportunites.prototype.rendreApify = function (el) {
    var self = this, d = this.donnees || {}, a = d.apify;
    if (!el) return;
    AMX.vider(el);
    if (!a) { el.appendChild(h('div.mini', { text: 'Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).' })); return; }
    var lignes = [];
    if (!a.present) lignes.push('Pas encore branché : il faut un compte Apify (apify.com, forfait Starter ≈ 19 $ US par mois) et sa clé d\'API, collée ci-dessous par le propriétaire.');
    else {
      lignes.push('Branché (clé …' + a.fin + ') · ' + (a.parJour || 0) + ' lecture' + (a.parJour > 1 ? 's' : '') + ' par jour · ' + (a.rayon ? a.rayon + ' km autour de ' + a.codePostal : 'tout le Canada') +
        ' · ' + (a.vendeurs === 'private' ? 'particuliers seulement' : (a.vendeurs === 'dealer' ? 'concessionnaires seulement' : 'particuliers et concessionnaires')) + ' · sites : ' + (a.sources || []).map(function (s) { return SITES_ANNONCES[s] || s; }).join(', '));
      lignes.push(texteFiltresApify(a));
      lignes.push('Ce mois-ci : ' + (a.courses || 0) + ' lecture' + (a.courses > 1 ? 's' : '') + ', ≈ ' + AMX.fmtNombre(Math.round((a.depense || 0) * 100) / 100) + ' $ US sur ' + AMX.fmtNombre(a.budget || 0) + ' $ US permis (une lecture coûte au plus ≈ ' + AMX.fmtNombre(a.estime || 0) + ' $ US)');
      if (a.enCours) lignes.push('Lecture en cours chez Apify depuis ' + AMX.fmtDate(a.enCours.le, true) + ' : les annonces arrivent au relevé suivant (aux 10 minutes).');
      var dn = a.derniere;
      if (dn && dn.le) lignes.push('Dernière lecture ' + AMX.fmtDate(dn.le, true) + (dn.statut && dn.statut !== 'SUCCEEDED' ? ' (' + dn.statut + ')' : '') + ' : ' + (dn.recus || 0) + ' annonces, ' + (dn.gardees || 0) + ' gardées (' + (dn.nouvelles || 0) + ' nouvelles), ' + (dn.sansVin || 0) + ' sans NIV, ' + (dn.horsCriteres || 0) + ' hors critères' + (dn.erreur ? ' — ' + dn.erreur : ''));
      else if (!a.enCours) lignes.push('Pas encore lu : la première lecture part à la prochaine heure après 7 h' + (d.admin ? ', ou tout de suite avec « Lire maintenant »' : '') + '.');
      if (a.erreur) lignes.push('Erreur : ' + a.erreur);
    }
    lignes.forEach(function (t) { el.appendChild(h('div.mini', { text: t })); });
    var boutons = [];
    if (d.peutRegler) boutons.push(h('button.btn.petit#occ-apify-filtres', { type: 'button', text: 'Filtres de recherche', onclick: function () { self.filtresApify(); } }));
    if (a.present && d.admin && a.filtres) boutons.push(h('button.btn.petit.fantome#occ-apify-zero', { type: 'button', text: 'Repartir à zéro', title: 'La prochaine lecture rend toutes les annonces qui correspondent aux filtres, pas seulement les nouvelles', onclick: function () { self.zeroApify(); } }));
    if (a.present && d.admin) {
      var b = h('button.btn.petit#occ-apify-lire', { type: 'button', text: a.enCours ? 'Relever la lecture' : 'Lire maintenant', onclick: function () { self.lireApify(a.enCours ? 'relever' : 'lancer', b); } });
      boutons.push(b);
    }
    if (a.peutCle) {
      if (a.present) boutons.push(h('button.btn.petit.fantome#occ-apify-retirer', { type: 'button', text: 'Retirer la clé', onclick: function () { self.cleApify(true); } }));
      else {
        var champ = h('input.saisie#occ-apify-cle', { type: 'password', placeholder: 'apify_api_…', autocomplete: 'off', style: { maxWidth: '280px' } });
        boutons.push(champ, h('button.btn.petit.primaire#occ-apify-poser', { type: 'button', text: 'Enregistrer la clé', onclick: function () { self.cleApify(false, champ); } }),
          h('a.btn.petit.fantome', { href: 'https://console.apify.com/settings/integrations', target: '_blank', rel: 'noopener', text: 'Où trouver la clé' }));
      }
    }
    if (boutons.length) el.appendChild(h('div.occ-apify-actions', boutons));
  };
  function texteFiltresApify(a) {
    var f = a.filtres;
    if (!f) return 'Filtres : ceux de l\'outil (déployez Occasions.gs pour les filtres de recherche).';
    var quoi = f.modeles && f.modeles.length ? f.modeles.join(', ') : (f.marques === 'nos' ? 'nos marques' : (f.marques === 'autres' ? 'les autres marques' : 'nos marques et les autres marques'));
    var prix = f.prixMax ? AMX.fmtArgent(f.prixMin) + ' à ' + AMX.fmtArgent(f.prixMax) : AMX.fmtArgent(f.prixMin) + ' et plus';
    return 'Filtres : ' + quoi + ' · ' + f.anneeMin + ' et plus · ' + AMX.fmtNombre(f.kmMax) + ' km au plus · ' + prix + ' · ' + AMX.fmtNombre(a.max || 0) + ' annonces au plus par lecture';
  }
  /* Fenêtre « Filtres des sites d'annonces » (direction) : ce que le robot cherche, où, et combien. */
  Opportunites.prototype.filtresApify = function () {
    var self = this, d = this.donnees || {}, p = d.params || {};
    var nb = function (id, val, place, pas) { return h('input.saisie#' + id, { type: 'number', step: String(pas || 1), value: val ? String(val) : '', placeholder: place || '' }); };
    var marques = h('select.saisie#occ-af-marques', [['toutes', 'Nos marques et les autres marques'], ['nos', 'Nos marques seulement'], ['autres', 'Les autres marques seulement']].map(function (x) { var op = h('option', { value: x[0], text: x[1] }); if ((p.apifyMarques || 'toutes') === x[0]) op.selected = true; return op; }));
    var modeles = h('textarea.saisie#occ-af-modeles', { rows: 3, placeholder: 'Facultatif, un par ligne : « Toyota RAV4 », « Chevrolet Silverado 1500 », ou une marque seule (« Kia »). Vide = toutes les marques choisies ci-dessus.' });
    modeles.value = (p.apifyModeles || []).join('\n');
    var annee = nb('occ-af-annee', p.apifyAnneeMin, String(p.anneeMin || 2023) + ' (outil)'), km = nb('occ-af-km', p.apifyKmMax, AMX.fmtNombre(p.kmMax || 100000) + ' (outil)', 1000);
    var pmin = nb('occ-af-prixmin', p.apifyPrixMin, AMX.fmtNombre(p.prixMin || 5000) + ' (outil)', 500), pmax = nb('occ-af-prixmax', p.apifyPrixMax, 'aucun', 500);
    var rayon = nb('occ-af-rayon', p.apifyRayonKm, '0 = tout le Canada', 50), cp = h('input.saisie#occ-af-cp', { type: 'text', value: p.apifyCodePostal || 'H3B', placeholder: 'H3B' });
    var vend = h('select.saisie#occ-af-vendeurs', [['any', 'Particuliers et concessionnaires'], ['private', 'Particuliers seulement'], ['dealer', 'Concessionnaires seulement']].map(function (x) { var op = h('option', { value: x[0], text: x[1] }); if ((p.apifyVendeurs || 'any') === x[0]) op.selected = true; return op; }));
    var sites = {}, sitesEl = h('div.occ-apify-sites', Object.keys(SITES_ANNONCES).map(function (k) { var c = h('input', { type: 'checkbox' }); c.checked = (p.apifySources || Object.keys(SITES_ANNONCES)).indexOf(k) >= 0; sites[k] = c; return h('label.case', [c, ' ' + SITES_ANNONCES[k]]); }));
    var max = nb('occ-af-max', p.apifyMax, '300', 25), parJour = nb('occ-af-parjour', p.apifyParJour, '1'), budget = nb('occ-af-budget', p.apifyBudgetMois, '30');
    var cout = h('p.mini#occ-af-cout');
    var majCout = function () { var m = num(max.value) || 0, j = num(parJour.value); j = j === null ? 1 : j; cout.textContent = 'Coût prévu : au plus ≈ ' + AMX.fmtNombre(Math.round(m * (p.apifyPrix1000 || 1.7) / 10) / 100) + ' $ US par lecture, ≈ ' + AMX.fmtNombre(Math.round(m * (p.apifyPrix1000 || 1.7) * j * 30 / 10) / 100) + ' $ US par mois à ' + j + ' lecture' + (j > 1 ? 's' : '') + ' par jour (Apify facture chaque véhicule rendu ; une annonce vue sur plusieurs sites compte une fois). Le forfait gratuit d\'Apify s\'arrête à 25 véhicules par lecture.'; };
    [max, parJour].forEach(function (x) { x.addEventListener('input', majCout); }); majCout();
    var champ = function (titre, el) { return h('label', [h('span', { text: titre }), el]); };
    var corps = h('div', [
      h('div.section-titre', 'Quoi chercher'),
      h('div.occ-reglages', [champ('Marques', marques), champ('Année-modèle minimale', annee), champ('Kilométrage maximal (km)', km), champ('Prix minimal ($)', pmin), champ('Prix maximal ($)', pmax)]),
      h('label.occ-prov', [h('span', 'Seulement ces modèles'), modeles]),
      h('div.section-titre', { style: { marginTop: '14px' } }, 'Où et chez qui'),
      h('div.occ-reglages', [champ('Rayon (km, 0 = tout le Canada)', rayon), champ('Centre du rayon (code postal)', cp), champ('Vendeurs', vend)]),
      h('div.occ-prov', [h('span', 'Sites'), sitesEl]),
      h('div.section-titre', { style: { marginTop: '14px' } }, 'Combien'),
      h('div.occ-reglages', [champ('Annonces au plus par lecture', max), champ('Lectures par jour (0 = arrêt)', parJour), champ('Dépense permise par mois ($ US)', budget)]),
      cout,
      h('p.mini.doux', 'Une case vide reprend le réglage de l\'outil. Les modèles exclus de l\'outil restent exclus. Après un changement de filtres, « Repartir à zéro » fait rendre à la lecture suivante toutes les annonces qui correspondent, pas seulement les nouvelles.')
    ]);
    AMX.modale({ titre: 'Filtres des sites d\'annonces', corps: corps, large: true, boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
      var v = function (el) { var x = num(el.value); return x === null ? 0 : x; };
      var params = { apifyMarques: marques.value, apifyModeles: modeles.value, apifyAnneeMin: v(annee), apifyKmMax: v(km), apifyPrixMin: v(pmin), apifyPrixMax: v(pmax),
        apifyRayonKm: v(rayon), apifyCodePostal: cp.value, apifyVendeurs: vend.value, apifySources: Object.keys(sites).filter(function (k) { return sites[k].checked; }),
        apifyMax: num(max.value) === null ? (p.apifyMax || 300) : num(max.value), apifyParJour: num(parJour.value) === null ? (p.apifyParJour || 1) : num(parJour.value), apifyBudgetMois: num(budget.value) === null ? (p.apifyBudgetMois || 30) : num(budget.value) };
      if (!params.apifySources.length) { AMX.toast('Cochez au moins un site.', 'attention'); return false; }
      return AMX.post({ action: 'occasionsParams', params: params }).then(function (r) {
        if (!r || r.ok === false || r.refuse) { AMX.toast((r && r.erreur) || 'Refusé', 'erreur'); return false; }
        if (!r.params || !('apifyMarques' in r.params)) { AMX.toast('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).', 'erreur'); return false; }
        AMX.toast('Filtres enregistrés : ils servent à la prochaine lecture.', 'ok'); self.charger(true); return true;
      }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    } }] });
  };
  Opportunites.prototype.zeroApify = function () {
    var self = this;
    AMX.confirmer('Repartir à zéro ?', 'La prochaine lecture rendra toutes les annonces qui correspondent aux filtres (jusqu\'au maximum par lecture), pas seulement les nouvelles. Utile après un changement de filtres ou de forfait Apify.', { ok: 'Repartir à zéro' }).then(function (oui) {
      if (!oui) return;
      AMX.post({ action: 'occasionsApify', mode: 'zero' }, { secours: false }).then(function (r) {
        if (!r || r.refuse || r.ok === false) { AMX.toast((r && r.erreur) || 'Refusé', 'erreur'); return; }
        if (!r.zero) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).');
        AMX.toast('C\'est fait : la prochaine lecture repart de zéro.', 'ok'); self.charger(true);
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
    });
  };
  Opportunites.prototype.lireApify = function (mode, b) {
    var self = this;
    if (b) b.classList.add('occupe');
    AMX.post({ action: 'occasionsApify', mode: mode }, { delai: 300000, secours: false }).then(function (r) {
      if (b) b.classList.remove('occupe');
      if (!r || r.refuse || r.ok === false) { AMX.toast((r && r.erreur) || 'Refusé', 'attention', 9000); return; }
      if (r.vehicules) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).');
      if (r.lance) AMX.toast('Lecture lancée chez Apify : les annonces arrivent dans 5 à 30 minutes (relevé automatique aux 10 minutes).', 'ok', 9000);
      else if (r.attente) AMX.toast('La lecture est encore en cours chez Apify (' + (r.statut || '') + ').', 'attention', 7000);
      else AMX.toast('Lecture relevée : ' + (r.recus || 0) + ' annonces, ' + (r.gardees || 0) + ' gardées (' + (r.nouvelles || 0) + ' nouvelles)' + (r.erreurs && r.erreurs.length ? ' — ' + r.erreurs[0] : ''), r.erreurs && r.erreurs.length ? 'attention' : 'ok', 9000);
      self.charger(true);
    }).catch(function (e) { if (b) b.classList.remove('occupe'); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };
  Opportunites.prototype.cleApify = function (retirer, champ) {
    var self = this;
    var envoyer = function () {
      var corps = retirer ? { action: 'occasionsApifyCle', retirer: true } : { action: 'occasionsApifyCle', cleApify: String(champ.value || '').trim() };
      if (!retirer && !corps.cleApify) { AMX.toast('Collez d\'abord la clé d\'API d\'Apify.', 'attention'); return; }
      AMX.post(corps, { secours: false }).then(function (r) {
        if (champ) champ.value = '';
        if (!r || r.refuse || r.ok === false) { AMX.toast((r && r.erreur) || 'Refusé', 'erreur', 9000); return; }
        if (!('present' in r)) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).');
        AMX.toast(retirer ? 'Clé Apify retirée' : 'Clé Apify vérifiée et enregistrée' + (r.compte ? ' (compte ' + r.compte + ')' : ''), 'ok');
        self.charger(true);
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
    };
    if (retirer) AMX.confirmer('Retirer la clé Apify ?', 'Les sites d\'annonces ne seront plus lus. Les annonces déjà reçues restent.', { ok: 'Retirer' }).then(function (oui) { if (oui) envoyer(); });
    else envoyer();
  };

  Opportunites.prototype.rafraichir = function () {
    var self = this, d = this.donnees; if (!d || d.refuse) return;
    var f = this.f, p = d.params || {};
    this.rendreIconesSources();
    // Marques (pastilles) — nombre avec les autres filtres
    AMX.vider(this.elMarques);
    var pourMarque = this.filtrer('marque'), parM = {};
    pourMarque.forEach(function (o) { var m = String(o.marque || '').toUpperCase(); parM[m] = (parM[m] || 0) + 1; });
    var marques = Object.keys(parM).sort();
    if (f.marque && !parM[f.marque]) marques.push(f.marque);
    [['', 'Toutes', pourMarque.length]].concat(marques.map(function (m) { return [m, nomMarque(m), parM[m] || 0]; })).forEach(function (x) {
      self.elMarques.appendChild(h('button.occ-pastille' + (f.marque === x[0] ? '.actif' : ''), { type: 'button', 'data-marque': x[0], onclick: function () { f.marque = x[0]; self.limite = LIMITE; self.rafraichir(); } }, [h('span', { text: x[1] }), h('b', { text: String(x[2]) })]));
    });
    // Statut (dans « Filtres ») : le nombre de chaque choix, avec les autres filtres
    var pourStatut = this.filtrer('statut');
    [].forEach.call(this.elStatut.options, function (op) {
      var s0 = op.value, n = s0 === 'tous' ? pourStatut.length : pourStatut.filter(function (o) { return s0 === '' ? (o.statut !== 'ecartee' && o.statut !== 'achetee') : o.statut === s0; }).length;
      var lib = (STATUTS.filter(function (x) { return x[0] === s0; })[0] || [0, s0])[1];
      op.textContent = lib + ' (' + n + ')';
    });
    // Nos marques / autres marques
    AMX.vider(this.elGroupe);
    var groupeAvant = f.groupe, vueAvantG = f.vue;
    [['nos', 'Nos marques'], ['autres', 'Autres marques']].forEach(function (x) {
      f.groupe = x[0]; f.vue = x[0] === 'autres' ? 'top' : vueAvantG; var n = self.filtrer().length;
      self.elGroupe.appendChild(h('button' + (groupeAvant === x[0] ? '.actif' : ''), { type: 'button', 'data-groupe': x[0], title: x[0] === 'autres' ? 'Marques que nous ne vendons pas en neuf, ' + AMX.fmtArgent((p.autresPrixMax || 60000)) + ' au plus, vers la concession la plus proche' : '',
        onclick: function () { f.groupe = x[0]; AMX.memo.ecrire('occ_groupe', x[0]); f.marque = ''; self.limite = LIMITE; self.rendre(); } }, [x[1] + ' ', h('b', { text: String(n) })]));
    });
    f.groupe = groupeAvant; f.vue = vueAvantG;
    // 20 meilleures par marque / bons achats / toutes les annonces — le nombre = ce qu'on verra en cliquant
    AMX.vider(this.elSeul);
    var vueAvant = f.vue, vuesG = f.groupe === 'autres' ? VUES_AUTRES : VUES;
    if (f.groupe === 'autres' && f.vue !== 'bons') vueAvant = 'top';
    vuesG.forEach(function (x) {
      f.vue = x[0]; var n = self.filtrer().length;
      self.elSeul.appendChild(h('button' + (vueAvant === x[0] ? '.actif' : ''), { type: 'button', 'data-vue': x[0], onclick: function () { f.vue = x[0]; if (f.groupe !== 'autres') AMX.memo.ecrire('occ_vue', x[0]); self.limite = LIMITE; self.rafraichir(); } }, [x[1] + ' ', h('b', { text: String(n) })]));
    });
    f.vue = vueAvant;
    this.rendreModeles();
    // Liste filtrée
    var liste = this.trier(this.filtrer());
    var actifsObj = this.filtresActifs(), actifs = actifsObj.map(function (x) { return x.t; });
    var nP = this.nbPlus();
    this.btnPlus.innerHTML = I.filtre ? I.filtre + '<span>Filtres' + (nP ? ' · ' + nP : '') + '</span>' : 'Filtres' + (nP ? ' · ' + nP : '');
    this.btnPlus.classList.toggle('actif', nP > 0);
    AMX.porteeChiffres(this.elPortee, { n: liste.length, unite: ['annonce', 'annonces'], contexte: [this.compagnie ? 'transport vers ' + (COURTS[this.compagnie] || this.compagnie) : (f.groupe === 'autres' ? 'concession la plus proche' : 'concession la plus avantageuse'),
        f.groupe === 'autres' ? (f.vue === 'bons' ? 'autres marques · bons achats' : 'autres marques · les ' + (p.autresTop || 50) + ' meilleures, ' + AMX.fmtArgent(p.autresPrixMax || 60000) + ' au plus') :
        (f.vue === 'top' ? (estFavori(sourceFiltre(f.source)) ? 'tout ce qui est à vendre sur ' + nomSource(f.source) : 'bons achats + ' + ((p.topParMarque || 20)) + ' meilleures par marque') : (f.vue === 'bons' ? 'bons achats (prix ≤ gros OpenLane)' : 'toutes les annonces'))],
      filtres: actifs, effacer: function () { var v = f.vue, t = f.tri, g = f.groupe; self.f = self.filtresDefaut(); self.f.vue = v; self.f.tri = t; self.f.groupe = g; self.f.modeles = { mode: 'exclure', liste: [], noms: {} }; AMX.memo.ecrire('occ_modeles', ''); self.elQ.value = ''; self.rendre(); } });
    // Chaque filtre de « Chiffres et liste » devient une puce qu'on retire d'un clic.
    [].forEach.call(this.elPortee.querySelectorAll('span.filtre'), function (sp, i) {
      var a = actifsObj[i]; if (!a) return;
      var b = h('button.filtre.occ-puce-filtre', { type: 'button', title: 'Retirer ce filtre', 'aria-label': 'Retirer le filtre ' + a.t, onclick: a.retirer }, [h('span', { text: a.t }), h('span.x', { html: '&times;' })]);
      sp.parentNode.replaceChild(b, sp);
    });
    // Une concession choisie en haut ne voit que les marques qu'elle vend (24 oct. : « je ne vois aucun BMW » — Hawkesbury
    // était choisie). On le dit, avec un bouton pour voir toutes les concessions.
    if (this.compagnie) {
      var autres = {}, nAutres = 0;
      (d.occasions || []).forEach(function (o) { if (!o.autre && f.groupe !== 'autres' && !self.calc(o)) { var m = nomMarque(o.marque); autres[m] = (autres[m] || 0) + 1; nAutres++; } });
      if (nAutres) this.elPortee.appendChild(h('div.occ-autres', [h('span', { text: AMX.fmtNombre(nAutres) + ' annonce' + (nAutres > 1 ? 's' : '') + ' d\'autres marques (' + Object.keys(autres).sort().join(', ') + ') : ' + (COURTS[this.compagnie] || this.compagnie) + ' ne les vend pas.' }),
        h('button.btn.petit#occ-toutes-cies', { type: 'button', text: 'Voir toutes les concessions', onclick: function () { AMX.choisirCompagnie(''); self.compagnie = ''; self.rendre(); } })]));
    }
    this.majSync(this.filtrer('vue'));
    this.rendreCouverture();
    this.rendreKpis(liste, p);
    this.rendreListe(liste, p);
    this.rendreOnglets();
  };
  /* Les sources qui s'appliquent : MarketCheck, particuliers et sites d'annonces partout ; DealerSource et Manheim seulement
     pour une concession qui vend leurs marques (et jamais dans « Autres marques » : ils n'en importent pas). */
  Opportunites.prototype.sourcesApplicables = function () {
    var d = this.donnees || {}, marques = (d.params || {}).marques || {}, cie = this.compagnie, autres = this.f.groupe === 'autres';
    return ICONES_SOURCES.filter(function (s) {
      if (!s.marques) return true;
      if (autres) return false;
      if (!cie) return true;
      var cies = {};
      Object.keys(marques).forEach(function (k) { if (s.marques.indexOf(String(k).toUpperCase()) >= 0) (marques[k] || []).forEach(function (c) { cies[c] = true; }); });
      if (!Object.keys(cies).length) (s.defaut || []).forEach(function (c) { cies[c] = true; });
      return !!cies[cie];
    });
  };
  Opportunites.prototype.rendreIconesSources = function () {
    var self = this, f = this.f, el = this.elSources;
    var appl = this.sourcesApplicables();
    if (f.source && !appl.some(function (s) { return s.id === sourceFiltre(f.source); })) f.source = '';
    var etats = {}; this.sourcesEtat().forEach(function (x) { etats[x.id] = x; });
    var pour = this.filtrer('source'), par = {};
    pour.forEach(function (o) { var k = sourceDe(o); if (!estFavori(k) || f.vue !== 'top') par[k] = (par[k] || 0) + 1; });
    if (f.vue === 'top') this.filtrerBase('source').forEach(function (o) { var k = sourceDe(o); if (estFavori(k)) par[k] = (par[k] || 0) + 1; });
    var actif = sourceFiltre(f.source);
    AMX.vider(el);
    var bouton = function (id, nom, sous, ico, n, etat) {
      var titre = nom + (sous ? ' — ' + sous : '') + (etat ? ' · ' + etat.nom + ' : ' + etat.texte : '') + (id === 'sites' ? ' (les particuliers sont dans « Particuliers »)' : '');
      return h('button.occ-srcic-b' + (actif === id ? '.actif' : '') + (n ? '' : '.zero'), { type: 'button', 'data-source': id, 'aria-pressed': actif === id ? 'true' : 'false', title: titre,
        onclick: function () { f.source = actif === id ? '' : id; self.limite = LIMITE; self.rafraichir(); } }, [
        ico ? h('span.ic', { html: SVG_SRC[ico] }) : null,
        h('span.t', [h('span', { text: nom }), sous ? h('small', { text: sous }) : null]),
        h('b', { text: AMX.fmtNombre(n) }),
        etat ? h('i.pt.' + etat.etat, { title: etat.nom + ' : ' + etat.texte }) : null
      ]);
    };
    el.appendChild(bouton('', 'Toutes les sources', '', '', pour.length, null));
    appl.forEach(function (s) {
      var fini = estFavori(s.id) && self.encheresFinies(s.id);
      el.appendChild(bouton(s.id, s.nom, fini ? 'enchères terminées · lu ' + ilYa(((self.donnees || {})[s.id] || {}).le) : s.sous, s.ico, par[s.id] || 0, etats[s.etat]));
    });
  };
  /* 24 oct. (Maxime : « les 15 BMW qui sortent sont des X3 ») : le robot lit un modèle-année à la fois ; tant qu'une marque
     n'est pas entièrement lue, on le dit sous la marque choisie (et un administrateur peut la lire tout de suite). */
  Opportunites.prototype.rendreCouverture = function () {
    var self = this, d = this.donnees || {}, f = this.f, el = this.elCouverture;
    AMX.vider(el);
    var couv = d.couverture || {}, m = f.marque, c = m && couv[m];
    if (f.groupe === 'autres' || !c || c.lus >= c.modeles) return;
    var e = d.etat || {}, jours = e.cycleJours;
    el.appendChild(h('div.occ-autres', [h('span', { text: 'Le robot a lu ' + c.lus + ' des ' + c.modeles + ' modèles-années ' + nomMarque(m) + ' vendus au Canada ; les autres arrivent au fil des passages (aux 2 h' + (jours ? ', tour complet en ≈ ' + jours + ' j' : '') + ').' }),
      d.admin ? h('button.btn.petit#occ-rattraper', { type: 'button', text: 'Lire ' + nomMarque(m) + ' maintenant', onclick: function (ev) { self.rattraper(m, ev.target); } }) : null]));
  };

  Opportunites.prototype.rendreKpis = function (liste, p) {
    var self = this;
    AMX.vider(this.elKpis);
    var ks = liste.map(function (o) { return self.calc(o) || {}; });
    var bons = ks.filter(function (k) { return k.sousGros; }), rentables = ks.filter(function (k) { return k.rentable; });
    var meilleur = null; liste.forEach(function (o, i) {
      var k = ks[i]; if (!k.sousGros || !nb(k.profitGros)) return;
      if (!meilleur || k.profitGros > meilleur.profit) meilleur = { o: o, profit: k.profitGros, ecart: k.ecartGros };
    });
    var sansOl = liste.filter(function (o) { return !nb(num(o.olPrix)); }).length;
    var suspects = ks.filter(function (k) { return k.suspect; }).length;
    var nouv = liste.filter(function (o) { return ageJ(o.premiereVue) < 2; }).length, baisses = liste.filter(function (o) { return o.baisseLe && ageJ(o.baisseLe) < 7; }).length;
    var tuile = function (valeur, libelle, sous, cls) { return h('div.kpi.inv2-fixe' + (cls ? '.' + cls : ''), [h('div.valeur', { text: valeur }), h('div.libelle', { text: libelle }), h('div.sous', { text: sous })]); };
    this.elKpis.appendChild(tuile(AMX.fmtNombre(bons.length), 'Bons achats', 'prix demandé égal ou plus bas que le gros OpenLane', 'pos'));
    this.elKpis.appendChild(tuile(AMX.fmtNombre(rentables.length), 'Rentables rendus', 'bons achats qui laissent ≥ ' + argent(p.seuilGros) + ' après transport et frais', 'pos'));
    this.elKpis.appendChild(tuile(meilleur ? signe(meilleur.profit) : '—', 'Meilleur', meilleur ? 'rendu chez nous · ' + vehicule(meilleur.o) + ' · ' + (meilleur.o.ville || '') : 'aucun bon achat pour ces filtres'));
    this.elKpis.appendChild(tuile(AMX.fmtNombre(nouv), 'Nouvelles', 'vues depuis 48 h · ' + baisses + ' baisse' + (baisses > 1 ? 's' : '') + ' de prix (7 j)' + (suspects ? ' · ' + suspects + ' prix à vérifier' : '') + (sansOl ? ' · ' + sansOl + ' sans prévision OpenLane' : '')));
  };

  Opportunites.prototype.rendreListe = function (liste, p) {
    var self = this;
    AMX.vider(this.elListe);
    var d = this.donnees;
    if (!liste.length) {
      var vide = !(d.occasions || []).length;
      this.elListe.appendChild(h('div.vide', [h('div', { html: I.filtre }), h('h3', vide ? 'Pas encore d\'annonces' : 'Aucune annonce pour ces filtres'),
        h('div', { text: vide ? 'Le serveur balaie les annonces aux 2 heures (6 h à 22 h) : les premières arrivent au prochain passage. Vous pouvez aussi cliquer le favori sur DealerSource.' : (this.f.seulement ? 'Essayez « Toutes les annonces » : la liste montre les annonces dont le prix bat le gros ou le détail.' : 'Rien ne correspond.') })]));
      return;
    }
    var tete = h('div.occ-rangee.occ-tete', ['Véhicule', 'Vendeur et transport', 'Prix demandé', 'Gros OpenLane', 'Achat max. (détail)', ''].map(function (t) { return h('div', { text: t }); }));
    this.elListe.appendChild(tete);
    liste.slice(0, this.limite).forEach(function (o) { self.elListe.appendChild(self.rangee(o, p)); });
    if (liste.length > this.limite) this.elListe.appendChild(h('button.btn.occ-plus', { type: 'button', text: 'Afficher ' + Math.min(LIMITE, liste.length - this.limite) + ' annonces de plus (' + (liste.length - this.limite) + ' restantes)', onclick: function () { self.limite += LIMITE; self.rafraichir(); } }));
  };

  Opportunites.prototype.rangee = function (o, p) {
    var self = this, k = this.calc(o) || {}, gmf = o.source === 'gmf' || o.source === 'manheim', mhm = o.source === 'manheim';
    var nouv = ageJ(o.premiereVue) < 2, baisse = o.baisseLe && ageJ(o.baisseLe) < 7 && nb(num(o.prixPrecedent));
    var veh = h('div.occ-veh', [AMX.logoMarque(o.marque, 'petit'), h('div', [
      h('div.nom', [h('span', { text: vehicule(o), title: 'NIV ' + o.vin }), cfx() ? cfx().puce(o.vin) : null, nouv ? h('span.puce.nouv', { text: 'Nouvelle' }) : null, exportable(o) ? h('span.puce.us', { text: 'É.-U.', title: 'Fabriqué aux États-Unis (NIV qui commence par ' + String(o.vin || '').charAt(0) + ') : comparaison É.-U. dans la fiche' }) : null, o.statut ? h('span.puce.st-' + o.statut, { text: STATUT_LIB[o.statut] }) : null]),
      h('div.mini', { text: [km(o.km), o.couleur, o.motricite].filter(Boolean).join(' · ') })])]);
    var src = gmf ? h('span.puce.' + (mhm ? 'mh' : 'gmf'), { text: mhm ? 'Manheim' : 'DealerSource' }) : (SITES_ANNONCES[o.source] ? h('span.puce.' + (estParticulier(o) ? 'part' : 'site'), { text: SITES_ANNONCES[o.source] + (estParticulier(o) ? ' · particulier' : '') }) : h('span.puce.mc', { text: 'Concessionnaire' }));
    var infos = gmf ? [o.typeInv, o.cote ? 'cote ' + o.cote : '', nb(num(o.dommages)) ? 'dommages ' + argent(num(o.dommages)) : '', o.finVente ? 'fin ' + AMX.fmtDate(o.finVente, true) : '']
      : [nb(num(o.jours)) ? 'en ligne ' + num(o.jours) + ' j' : '', num(o.nbSites) > 1 ? 'sur ' + num(o.nbSites) + ' sites' : ''];
    infos = infos.filter(Boolean).join(' · ');
    var vend = h('div.occ-vend', [h('div', { text: o.vendeur || '—' }), h('div.mini', [src, ' ', [o.ville, o.province].filter(Boolean).join(', ')]),
      infos ? h('div.mini', { text: infos }) : null,
      h('div.mini', { text: '→ ' + (COURTS[k.dest] || k.dest || '?') + (nb(k.distance) ? ' · ' + AMX.fmtNombre(k.distance) + ' km' : '') + ' · transport ' + (k.approx ? '≈ ' : '') + argent(k.transport) })]);
    var prix = h('div.occ-prix', [h('b', { text: argent(num(o.prix)) }),
      k.suspect ? h('div', [h('span.puce.suspect', { text: 'Prix à vérifier', title: 'Très bas devant la prévision OpenLane ou le marché : souvent un acompte, un paiement ou une erreur d\'annonce' })]) : null,
      mhm && evolMh(o) ? ligneEvolMh(evolMh(o)) : (baisse ? h('div.mini.pos', { text: '↓ était ' + argent(num(o.prixPrecedent)) }) : (nb(num(o.baissePrix)) ? h('div.mini.pos', { text: '↓ baisse de ' + argent(num(o.baissePrix)) }) : null)),
      puceCote(o) ? h('div', [puceCote(o)]) : null,
      gmf && nb(num(o.mise)) ? h('div.mini', { text: 'mise ' + argent(num(o.mise)) }) : null]);
    var gros = h('div.occ-gros', nb(num(o.olPrix)) ? [
      h('b.' + (k.suspect ? 'neutre' : (k.sousGros ? 'pos.opp' : 'neg')), { text: k.suspect ? 'à vérifier' : (k.sousGros ? (k.ecartGros ? argent(k.ecartGros) + ' sous le gros' : 'au prix du gros') : argent(-k.ecartGros) + ' au-dessus'), title: 'Prix demandé comparé à la prévision de gros OpenLane' }),
      h('div.mini', { text: 'OpenLane ' + argent(num(o.olPrix)) }),
      h('div.mini.' + (k.suspect ? 'neutre' : ton(k.profitGros)), { text: 'rendu chez nous ' + signe(k.profitGros), title: 'Prévision OpenLane − (prix + transport + frais)' }), this.miniUS(o)]
      : [this.miniUS(o), h('span.doux', { text: o.olErreur ? (o.olErreur === 'pas de prévision' ? (Number(o.annee) >= new Date().getFullYear() ? 'trop récent pour OpenLane' : 'pas de prévision') : 'OpenLane : à relire') : (!nb(num(o.km)) ? 'km inconnu (OpenLane)' : (num(o.km) < 1000 ? 'moins de 1 000 km (OpenLane)' : 'prévision à lire')) })]);
    var det = h('div.occ-det', nb(k.achatMax) ? [h('div', [h('b', { text: argent(k.achatMax) })]),
      h('div.mini', { text: 'marché ' + argent(k.refAjuste) + (k.plafonne ? ' (plafonné)' : ''), title: k.plafonne ? 'Gros OpenLane + ' + (p.detailMaxSurOl || 15) + ' % (marché ' + argent(k.refMarche) + ', toutes versions)' : 'Prix médian du ' + o.annee + ' ' + o.marque + ' ' + o.modele + ' au Canada (' + (o.refN || '?') + ' annonces, toutes versions), ajusté au km' })]
      : [h('span.doux', { text: '—' })]);
    var actions = h('div.occ-act', [
      o.lien ? h('a.btn.petit', { href: o.lien, target: '_blank', rel: 'noopener', text: 'Annonce ↗' }) : null,
      AMX.menuActions([
        { texte: 'Détail OpenLane' + (exportable(o) ? ' et comparaison É.-U.' : ''), action: function () { self.fiche(o); } },
        { texte: 'Évaluer ce véhicule', action: function () { AMX.aller('outils', 'evaluation', { vin: o.vin, km: num(o.km) || '' }); } },
        { texte: 'Copier le NIV', action: function () { AMX.copier(o.vin, 'NIV copié'); } },
        mhm && AMX.manheim ? { texte: 'Photos et état (Manheim)', action: function () { AMX.manheim.ouvrir(o.vin); } } : null,
        o.source === 'gmf' && AMX.offresGmf && AMX.offresGmf.voirCommeAcheteur ? { texte: 'Voir comme l\'acheteur (portail)', action: function () { AMX.offresGmf.voirCommeAcheteur(o.vin); } } : null,
        locBmw(o) ? { texte: 'Calculer la location BMW', action: function () { AMX.aller('locbmw', '', { vin: o.vin, km: num(o.km) || '' }); } } : null,
        { texte: 'Relire la prévision OpenLane', action: function () { self.relireOl(o); } },
        { texte: o.statut === 'suivie' ? 'Ne plus suivre' : 'Suivre', action: function () { self.statut(o, o.statut === 'suivie' ? '' : 'suivie'); } },
        { texte: 'Écarter', action: function () { self.statut(o, 'ecartee'); } },
        { texte: 'Achetée', action: function () { self.statut(o, 'achetee'); } },
        o.statut ? { texte: 'Remettre à voir', action: function () { self.statut(o, ''); } } : null,
        { texte: 'Note…', action: function () { self.note(o); } }
      ].filter(Boolean), { titre: 'Actions', petit: true })]);
    var r = h('div.occ-rangee' + (k.sousGros ? '.opp' : '') + (o.statut === 'ecartee' ? '.ecartee' : ''), { 'data-vin': o.vin }, [veh, vend, prix, gros, det, actions]);
    if (cfx()) cfx().ligne(r, o.vin);
    if (o.note) r.appendChild(h('div.occ-note', { text: 'Note : ' + o.note + (o.statutPar ? ' — ' + o.statutPar : '') }));
    /* 5 nov. : un clic sur l'annonce (ailleurs que sur un lien ou un bouton) ouvre sa fiche — détail OpenLane, comparaison É.-U. */
    r.classList.add('ouvrable'); r.setAttribute('tabindex', '0'); r.setAttribute('title', 'Ouvrir la fiche : détail OpenLane' + (exportable(o) ? ' et comparaison É.-U.' : ''));
    r.addEventListener('click', function (e) { if (e.target.closest('a, button, input, select, textarea, [role="menu"], [role="menuitem"]')) return; self.fiche(o); });
    r.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target === r) { e.preventDefault(); self.fiche(o); } });
    /* 2 nov. — retirer en glissant (au doigt, vers la gauche) = « Écarter », comme le menu ; « Annuler » dans le message la remet. */
    if (o.statut !== 'ecartee' && o.statut !== 'achetee' && AMX.glisserPourRetirer) AMX.glisserPourRetirer(r, { texte: 'Écarter', bouton: false, action: function () { self.statut(o, 'ecartee', undefined, true); } });
    return r;
  };

  /* ------------------------------ Gestes ------------------------------ */
  Opportunites.prototype.statut = function (o, st, note, annulable) {
    var self = this, corps = { action: 'occasionStatut', vin: o.vin, statut: st };
    if (note !== undefined) corps.note = note;
    var ancien = { statut: o.statut, note: o.note };
    o.statut = st; if (note !== undefined) o.note = note; this.rafraichir();
    return AMX.post(corps, { rejouer: true }).then(function (r) {
      if (!r || r.ok === false || r.refuse) throw new Error((r && r.erreur) || 'Refusé');
      if (!r.vin && r.vehicules) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).');
      o.statutPar = r.statutPar; o.statutLe = r.statutLe; o.note = r.note;
      AMX.toast(vehicule(o) + ' — ' + (STATUT_LIB[st] || 'À voir'), 'ok', annulable ? 6000 : 0, annulable ? { texte: 'Annuler', action: function () { self.statut(o, ancien.statut || ''); } } : null); self.rafraichir();
    }).catch(function (e) { o.statut = ancien.statut; o.note = ancien.note; self.rafraichir(); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };
  Opportunites.prototype.note = function (o) {
    var self = this, zone = h('textarea.saisie', { rows: '3', maxlength: '500', placeholder: 'Ex. : appelé le vendeur, prix final 23 500 $' });
    zone.value = o.note || '';
    AMX.modale({ titre: 'Note — ' + vehicule(o), corps: zone, boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () { return self.statut(o, o.statut || '', zone.value.trim()); } }] });
    setTimeout(function () { zone.focus(); }, 50);
  };
  /* 3 nov. (Maxime : « un bouton d'une autre couleur pour synchroniser les valeurs ») puis 5 nov. (« un bouton en haut pour
     synchroniser avec OpenLane, même chose pour les autres marques ») : « Synchroniser OpenLane », en haut de la page, lit la
     prévision de gros OpenLane de toutes les annonces des filtres choisis (source, marque, recherche… — pas seulement la vue)
     qui n'en ont pas, dont la prévision a plus de 7 jours, dont le km a bougé de plus de 2 000, ou dont la lecture a échoué.
     40 par appel, jusqu'au bout ; un 2e clic arrête. OpenLane ne prévoit rien sous 1 000 km. */
  var OL_FRAIS_J = 7, OL_ECART_KM = 2000;
  function aSynchroniser(o) {
    var k = num(o.km);
    if (o.statut === 'ecartee' || o.statut === 'achetee' || !nb(k) || k < 1000) return false;
    if (o.olErreur && o.olErreur !== 'pas de prévision') return true;               // échec de lecture : réessayer
    if (!o.olLe) return true;
    var olKm = num(o.olKm);
    if (ageJ(o.olLe) >= OL_FRAIS_J || (nb(olKm) && Math.abs(olKm - k) > OL_ECART_KM)) return true;
    return !nb(num(o.olPrix)) && !o.olErreur;
  }
  Opportunites.prototype.majSync = function (liste) {
    if (this.syncEnCours) return;
    var tEnCours = AMX.taches.get('occSync');
    if (tEnCours && this.btnSync) { this.btnSync.disabled = false; this.btnSync.classList.add('occupe'); this.btnSync.innerHTML = I.rafraichir + '<span>OpenLane… ' + AMX.fmtNombre(tEnCours.faits) + ' / ' + AMX.fmtNombre(tEnCours.total) + '</span><b>Arrêter</b>'; return; }
    if (this.btnSync) this.btnSync.classList.remove('occupe');
    var l = (liste || []).filter(aSynchroniser);
    // Les plus utiles d'abord : sans valeur, puis les ventes qui finissent bientôt, puis les plus vieilles valeurs.
    l.sort(function (x, y) {
      var vx = nb(num(x.olPrix)) ? 1 : 0, vy = nb(num(y.olPrix)) ? 1 : 0; if (vx !== vy) return vx - vy;
      var fx = x.finVente ? new Date(x.finVente).getTime() : Infinity, fy = y.finVente ? new Date(y.finVente).getTime() : Infinity;
      if (fx !== fy) return (isFinite(fx) ? fx : 9e15) - (isFinite(fy) ? fy : 9e15);
      return String(x.olLe || '').localeCompare(String(y.olLe || ''));
    });
    this.listeSync = l.map(function (o) { return o.vin; });
    // 5 nov. (Maxime : « ajoute ça à ta lecture ») : le même bouton lit aussi les pastilles CARFAX (gratuit, rien de commandé).
    var c = cfx(), cfxAFaire = c && !c.arret() ? (liste || []).filter(function (o) { return /^[A-HJ-NPR-Z0-9]{17}$/.test(String(o.vin || '').toUpperCase()) && !c.de(o.vin); }).map(function (o) { return o.vin; }) : [];
    this.listeSyncCfx = cfxAFaire;
    var n = this.listeSync.length, nc = cfxAFaire.length, b = this.btnSync, sans = l.filter(function (o) { return !nb(num(o.olPrix)); }).length;
    b.disabled = !n && !nc; b.classList.toggle('a-jour', !n && !nc);
    b.innerHTML = I.rafraichir + '<span>' + (n ? 'Synchroniser OpenLane et CARFAX' : (nc ? 'Lire les CARFAX' : 'OpenLane et CARFAX à jour')) + '</span>' + (n || nc ? '<b>' + AMX.fmtNombre(n || nc) + '</b>' : '');
    b.title = (n ? AMX.fmtNombre(n) + ' annonce' + (n > 1 ? 's' : '') + ' à lire chez OpenLane' + (sans ? ' (' + AMX.fmtNombre(sans) + ' sans valeur)' : '') + ' pour les filtres choisis — les valeurs de gros arrivent dans la liste à mesure'
      : 'Toutes les annonces des filtres choisis ont une prévision OpenLane de moins de 7 jours')
      + (nc ? ' · CARFAX : ' + AMX.fmtNombre(nc) + ' annonce' + (nc > 1 ? 's' : '') + ' pas encore lue' + (nc > 1 ? 's' : '') + ' (gratuit : seulement les pastilles d\'un rapport existant, rien de commandé)' : '');
  };
  Opportunites.prototype.synchroniser = function () {
    var self = this, d = this.donnees, vins = (this.listeSync || []).slice(), total = vins.length;
    if (AMX.taches.get('occSync')) { AMX.taches.arreter('occSync'); this.btnSync.innerHTML = I.rafraichir + '<span>Arrêt après ce lot…</span>'; return; }
    var aCfx = (this.listeSyncCfx || []).slice();
    if (aCfx.length && cfx()) {
      cfx().demander(aCfx);
      if (!total) { AMX.toast('Lecture CARFAX de ' + AMX.fmtNombre(aCfx.length) + ' annonce' + (aCfx.length > 1 ? 's' : '') + ' lancée : les pastilles CARFAX apparaissent à mesure. Gratuit, rien n\'est commandé.', 'ok', 9000); return; }
    }
    if (!total || !d) return;
    var b = this.btnSync, parVin = {};
    (d.occasions || []).forEach(function (o) { parVin[o.vin] = o; });
    /* 10 déc. : la synchronisation continue quand on change de page (AMX.taches, bande en bas à gauche). 25 déc. : elle reprend aussi où
       elle était si l'onglet est fermé ou rechargé. */
    var t = AMX.taches.lancer('occSync', { titre: 'Opportunités d\'achat — valeurs OpenLane', total: total, page: '#/outils/opportunites', reste: vins, reprise: { genre: 'occasions' } });
    if (!t) return;
    this.syncEnCours = true; b.classList.add('occupe'); b.disabled = false; b.title = 'Cliquez pour arrêter';
    var texte = function () { if (!t.arret) b.innerHTML = I.rafraichir + '<span>OpenLane… ' + AMX.fmtNombre(t.faits) + ' / ' + AMX.fmtNombre(total) + '</span><b>Arrêter</b>'; };
    texte();
    suiteOccasions(t, function (r) {
      Object.keys(r.resultats || {}).forEach(function (v) { var o = parVin[v], x = r.resultats[v]; if (o) Object.keys(x).forEach(function (c) { o[c] = x[c]; }); });
      texte(); if (!self.detruitOcc) self.rafraichirListeSeule();
    }, function () { self.syncEnCours = false; b.classList.remove('occupe'); if (!self.detruitOcc) self.charger(true, true); });
  };
  /* La lecture elle-même, par lots de 40, sans la page. t.reste = les NIV à lire. */
  function suiteOccasions(t, surLot, apres) {
    var sans = 0, vides = 0;
    var bilan = function () { return AMX.fmtNombre(t.faits) + ' valeur' + (t.faits > 1 ? 's' : '') + ' lue' + (t.faits > 1 ? 's' : '') + ' chez OpenLane : ' + AMX.fmtNombre(t.avec || 0) + ' avec une prévision' + (sans ? ', ' + AMX.fmtNombre(sans) + ' sans prévision' : '') + '.'; };
    var fin = function (msg, type) { AMX.taches.finir(t, msg, type); apres(); };
    var suite = function (essai) {
      if (!t.reste.length) { fin(bilan()); return; }
      if (t.arret) { fin(bilan() + ' Arrêté : ' + AMX.fmtNombre(t.reste.length) + ' restent à lire.', 'attention'); return; }
      var lot = t.reste.slice(0, 40);
      AMX.post({ action: 'occasionOpenlane', vins: lot }, { delai: 300000, secours: false }).then(function (r) {
        if (r && r.refuse) { fin(r.erreur || 'Refusé', 'erreur'); return; }
        if (r && !('resultats' in r) && r.reessayer && essai < 4) { setTimeout(function () { suite(essai + 1); }, 15000); return; }
        if (r && !('resultats' in r) && (r.nonConnecte || r.reessayer)) { fin((t.faits ? bilan() + ' ' : '') + r.erreur, 'attention'); return; }
        if (!r || !('resultats' in r)) { fin('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).', 'erreur'); return; }
        var restants = (r.restants || []).filter(function (v) { return lot.indexOf(v) >= 0; });
        t.reste = restants.concat(t.reste.slice(lot.length)); t.faits += r.lus || 0; t.avec = (t.avec || 0) + (r.avecPrevision || 0); sans += r.sansPrevision || 0;
        t.detail = t.avec + ' avec une prévision'; AMX.taches.maj(t);
        try { surLot(r); } catch (e) {}
        if (r.ok === false) { fin((t.faits ? bilan() + ' ' : '') + (r.erreur || 'OpenLane a refusé la lecture.'), 'attention'); return; }
        vides = r.lus ? 0 : vides + 1;
        if (vides && restants.length) { if (vides >= 4) { fin(bilan() + ' OpenLane est lent : recliquez pour lire le reste.', 'attention'); return; } setTimeout(function () { suite(1); }, 10000); return; }
        suite(1);
      }).catch(function (e) {
        if (essai >= 4) { fin((t.faits ? bilan() + ' ' : '') + AMX.erreurTexte(e), 'erreur'); return; }
        setTimeout(function () { suite(essai + 1); }, 8000 * essai);   /* réseau ou Google : on réessaie au lieu d'arrêter */
      });
    };
    suite(1);
  }
  AMX.taches.genres.occasions = function (e) { var t = AMX.taches.lancer(e.cle, e); if (t) suiteOccasions(t, function () {}, function () {}); return t; };
  /* Redessine la liste et les chiffres pendant la synchronisation (sans toucher au bouton). */
  Opportunites.prototype.rafraichirListeSeule = function () {
    if (!this.donnees) return;
    var liste = this.trier(this.filtrer()), p = this.donnees.params || {};
    this.rendreKpis(liste, p);
    this.rendreListe(liste, p);
  };
  Opportunites.prototype.relireOl = function (o) {
    var self = this;
    AMX.toast('Lecture de la prévision OpenLane…', 'info');
    AMX.post({ action: 'occasionOpenlane', vin: o.vin }, { delai: 60000 }).then(function (r) {
      if (!r || r.ok === false || r.refuse) { AMX.toast((r && r.erreur) || 'Refusé', r && r.nonConnecte ? 'attention' : 'erreur', 8000); return; }
      if (!('olPrix' in r)) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).');
      ['olPrix', 'olBas', 'olHaut', 'olKm', 'olLe', 'olErreur'].forEach(function (c) { o[c] = r[c]; });
      if (r.par) { o.par = r.par; o.calc = r.calc; o.dest = r.dest; o.score = r.score; }
      AMX.toast(nb(num(r.olPrix)) ? 'Prévision OpenLane : ' + argent(num(r.olPrix)) : 'OpenLane n\'a pas de prévision pour ce véhicule.', 'ok');
      self.rafraichir();
    }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };
  /* ------------------------- Fiche d'une annonce (5 nov.) -------------------------
     Maxime : « on doit pouvoir lire les détails des valeurs OpenLane dans Opportunités d'achat directement sur le stock, et
     pour ceux qui peuvent être exportés, inclure une comparaison US aussi ». Un clic sur une annonce ouvre sa fiche : le
     calcul (prix, transport, coût rendu, gros, détail), le détail OpenLane (ventes comparables, prévision aujourd'hui et
     30-60-90 jours, lu en direct au besoin) et, pour un véhicule fabriqué aux É.-U. (NIV 1, 4 ou 5), la comparaison É.-U. —
     le calcul de l'évaluation : MMR ($ US) × taux du jour × (1 − écart achat %) − ajustement = gros É.-U. ; profit É.-U.
     contre gros Canada (OpenLane) et détail ; marché américain (annonces MarketCheck) sur demande. */
  var MEMO_MMR = 'eq_mmr';   // la même mémoire que Relance › Équité : un MMR tapé une fois sert aux deux pages (sur cet appareil)
  var TAUX_KM_US = 0.10;     // $ US par km pour ramener une annonce américaine au km de l'annonce (comme l'évaluation)
  // Le MMR tapé est gardé en mémoire de la page d'abord (5 nov. : quand le stockage du navigateur était plein, la copie
  // ne se faisait pas et le calcul, qui ne lisait que le stockage, ne se faisait jamais).
  var MMR_SAISIS = {};
  function mmrDe(vin) {
    vin = String(vin || '').toUpperCase();
    if (Object.prototype.hasOwnProperty.call(MMR_SAISIS, vin)) return MMR_SAISIS[vin];
    var m = AMX.memo.lire(MEMO_MMR, {}) || {}; return num(m[vin]);
  }
  function mmrPoser(vin, v) {
    vin = String(vin || '').toUpperCase(); v = nb(v) && v > 0 ? Math.round(v) : null;
    MMR_SAISIS[vin] = v;
    var m = AMX.memo.lire(MEMO_MMR, {}) || {}; if (v) m[vin] = v; else delete m[vin]; AMX.memo.ecrire(MEMO_MMR, m);
  }
  function exportable(o) { return !!(o && o.vin && AMX.export && AMX.export.exportable && AMX.export.exportable(o.vin)); }
  /* 21 nov. (Maxime) : « Dead cost » dans la comparaison É.-U. — taux du jour sans rien enlever, 3 000 $ retirés au lieu de
     6 000 $. Un choix de la page (gardé sur l'appareil), qui vaut pour toutes les annonces. */
  var MEMO_DEAD = 'occ_deadcost';
  function deadCostActif() { return !!(AMX.export && AMX.export.deadCost) && AMX.memo.lire(MEMO_DEAD, '') === '1'; }

  /* 21 nov. (Maxime : « le suivi des prix BMW FS devrait aussi être dans Opportunités d'achat ») — l'historique du prix demandé
     que garde Manheim.gs (prixHisto : [[AAAA-MM-JJ, prix], …], un point à chaque changement), le même que Location BMW. */
  var MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function jourC(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return ''; var t = (Number(m[3]) === 1 ? '1er' : Number(m[3])) + ' ' + MOIS_C[Number(m[2]) - 1]; return m[1] === String(new Date().getFullYear()) ? t : t + ' ' + m[1]; }
  function evolMh(o) {
    if (!o || o.source !== 'manheim' || !AMX.manheim || !AMX.manheim.parVin) return null;
    var f = AMX.manheim.parVin(o.vin);
    if (!f) return null;
    var hst = (Array.isArray(f.prixHisto) ? f.prixHisto : []).filter(function (x) { return Array.isArray(x) && /^\d{4}-\d{2}-\d{2}$/.test(String(x[0])) && Number(x[1]) > 0; })
      .map(function (x) { return { le: String(x[0]), prix: Number(x[1]) }; });
    var prix = nb(num(f.prix)) && num(f.prix) > 0 ? num(f.prix) : (nb(num(o.prix)) ? num(o.prix) : (hst.length ? hst[hst.length - 1].prix : null));
    var r = { f: f, prix: prix, histo: hst, premier: hst.length ? hst[0] : null, avant: null, changeLe: '', ecart: null, ecartTotal: null, luLe: f.luLe || '' };
    if (prix === null || !hst.length) return r;
    for (var i = hst.length - 1; i >= 0; i--) { if (hst[i].prix !== prix) { r.avant = hst[i]; r.changeLe = hst[i + 1] ? hst[i + 1].le : ''; break; } }
    if (r.avant) r.ecart = prix - r.avant.prix;
    if (r.premier.prix !== prix) r.ecartTotal = prix - r.premier.prix;
    return r;
  }
  /* La ligne de la liste : « ↓ 1 500 $ depuis le 9 nov. » (baisse, vert), « ↑ … » (hausse, ambre), sinon « prix stable depuis … ». */
  function ligneEvolMh(ev) {
    if (!ev || !ev.premier) return null;
    var titre = 'BMW FS — premier prix vu ' + argent(ev.premier.prix) + ' le ' + jourC(ev.premier.le) + (ev.histo.length > 1 ? ' · ' + (ev.histo.length - 1) + ' changement' + (ev.histo.length > 2 ? 's' : '') : '') + ' · détail dans la fiche';
    if (ev.ecartTotal === null) return h('div.mini.doux.occ-evol', { title: titre, text: 'prix stable depuis le ' + jourC(ev.premier.le) });
    return h('div.mini.occ-evol.' + (ev.ecartTotal < 0 ? 'baisse' : 'hausse'), { title: titre, text: (ev.ecartTotal < 0 ? '↓ ' : '↑ ') + argent(Math.abs(ev.ecartTotal)) + ' depuis le ' + jourC(ev.premier.le) });
  }
  /* Le graphique de la fiche : le prix demandé dans le temps, en escalier (un point à chaque changement), puis les chiffres
     et l'historique en texte (le même renseignement sans la souris). */
  function grapheMh(ev) {
    if (!ev || ev.prix === null) return null;
    var p2 = function (n) { return String(n).padStart(2, '0'); }, d0 = new Date(), auj = d0.getFullYear() + '-' + p2(d0.getMonth() + 1) + '-' + p2(d0.getDate());
    var jm = function (iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN; };
    var pts = ev.histo.map(function (x) { return { le: x.le, prix: x.prix }; });
    if (!pts.length) pts = [{ le: auj, prix: ev.prix }];
    if (pts[pts.length - 1].prix !== ev.prix) pts.push({ le: auj, prix: ev.prix });
    var lu = ev.luLe ? String(ev.luLe).slice(0, 10) : '';
    var fin = [pts[pts.length - 1].le, lu].filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }).sort().pop();
    var t0 = jm(pts[0].le), t1 = Math.max(jm(fin), t0);
    var vals = pts.map(function (x) { return x.prix; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var marge = hi > lo ? (hi - lo) * 0.3 : Math.max(hi * 0.02, 500), dMin = lo - marge, dMax = hi + marge;
    var X = function (le, i) { return t1 > t0 ? (jm(le) - t0) / (t1 - t0) * 100 : (i ? 100 : 0); }, Y = function (v) { return (dMax - v) / (dMax - dMin) * 100; };
    var coords = pts.map(function (x, i) { return { le: x.le, prix: x.prix, x: X(x.le, i), y: Y(x.prix), ecart: i ? x.prix - pts[i - 1].prix : null }; });
    var d = 'M ' + (coords[0].x * 10).toFixed(1) + ' ' + coords[0].y.toFixed(2);
    for (var i = 1; i < coords.length; i++) d += ' H ' + (coords[i].x * 10).toFixed(1) + ' V ' + coords[i].y.toFixed(2);
    d += ' H 1000';
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'occ-pg-svg');
    [Y(hi), Y(lo)].forEach(function (y) { var g = document.createElementNS(NS, 'line'); g.setAttribute('x1', '0'); g.setAttribute('x2', '1000'); g.setAttribute('y1', y.toFixed(2)); g.setAttribute('y2', y.toFixed(2)); g.setAttribute('class', 'grille'); svg.appendChild(g); });
    var tr = document.createElementNS(NS, 'path'); tr.setAttribute('d', d); tr.setAttribute('class', 'trace'); svg.appendChild(tr);
    var zone = h('div.occ-pg-zone');
    coords.forEach(function (c, i) {
      var txt = argent(c.prix) + ' le ' + jourC(c.le) + (i === 0 ? ' (premier prix vu)' : (nb(c.ecart) ? ' (' + (c.ecart < 0 ? '−' : '+') + argent(Math.abs(c.ecart)) + ')' : ''));
      zone.appendChild(h('span.occ-pg-pt' + (i === coords.length - 1 ? '.bout' : ''), { title: txt, 'aria-label': txt, tabindex: '0', style: { left: c.x + '%', top: c.y + '%' } }, [h('span')]));
    });
    var axeY = h('div.occ-pg-axe-y', [h('span', { text: argent(hi), style: { top: Y(hi) + '%' } })].concat(hi !== lo ? [h('span', { text: argent(lo), style: { top: Y(lo) + '%' } })] : []));
    var axeX = h('div.occ-pg-axe-x', [h('span', { text: jourC(pts[0].le) }), h('span', { text: fin === auj ? 'aujourd\'hui' : jourC(fin) + ' (dernière lecture)' })]);
    var nCh = Math.max(0, ev.histo.length - 1);
    var stat = function (l, v, cls) { return h('div.occ-pg-stat' + (cls ? '.' + cls : ''), [h('span.l', { text: l }), h('span.v', { text: v })]); };
    var stats = h('div.occ-pg-stats', [
      stat('Premier prix vu', ev.premier ? argent(ev.premier.prix) + ' (' + jourC(ev.premier.le) + ')' : argent(ev.prix)),
      stat('Prix actuel', argent(ev.prix)),
      ev.ecartTotal !== null ? stat(ev.ecartTotal < 0 ? 'Baisse' : 'Hausse', argent(Math.abs(ev.ecartTotal)), ev.ecartTotal < 0 ? 'baisse' : 'hausse') : stat('Écart', 'aucun'),
      stat('Changements', String(nCh)),
      nb(num(ev.f.jours)) ? stat('Jours en vente', String(num(ev.f.jours))) : null
    ]);
    var hist = ev.histo.length > 1 ? h('div.mini.doux.occ-pg-hist', { text: 'Historique : ' + ev.histo.map(function (x, i) { var e = i ? x.prix - ev.histo[i - 1].prix : null; return jourC(x.le) + ' ' + argent(x.prix) + (nb(e) && e ? ' (' + (e < 0 ? '−' : '+') + argent(Math.abs(e)) + ')' : ''); }).join(' · ') }) : null;
    var resume = 'Prix demandé de ' + argent(ev.premier ? ev.premier.prix : ev.prix) + ' à ' + argent(ev.prix) + ', ' + nCh + ' changement' + (nCh > 1 ? 's' : '');
    return h('div.occ-pg', [
      h('div.occ-pg-tete', [h('span.occ-pg-titre', { text: 'Évolution du prix demandé (BMW FS)' }), nCh ? null : h('span.mini.doux', { text: ev.premier ? 'Même prix depuis le ' + jourC(ev.premier.le) : 'Premier prix vu à la dernière lecture' })]),
      h('div.occ-pg-graphe', { role: 'img', 'aria-label': resume }, [axeY, h('div.occ-pg-cadre', [h('div.occ-pg-plot', [svg, zone]), axeX])]),
      stats, hist
    ]);
  }
  function dollarsUS(v) { return nb(v) ? AMX.fmtArgent(Math.round(v)).replace(/\s*\$$/, '') + ' $ US' : '—'; }
  /* La comparaison É.-U. d'une annonce : l'évaluation du NIV d'abord (boîte Canada / É.-U.), sinon le MMR tapé.
     null si le véhicule n'est pas fabriqué aux É.-U. */
  Opportunites.prototype.us = function (o) {
    if (!exportable(o)) return null;
    var vin = String(o.vin || '').toUpperCase(), ev = this.verdictsUs && this.verdictsUs[vin];
    var k = this.calc(o) || {}, P = AMX.export.params() || {}, T = AMX.export.taux();
    var ecart = num(P.ecartAchatPct) !== null ? num(P.ecartAchatPct) : num(P.ecartPct);
    var dead = deadCostActif();
    if (dead) { ecart = 0; }
    var r = { mmr: null, grosUS: null, source: '', taux: T && nb(num(T.taux)) ? num(T.taux) : null, tauxDate: T ? (T.date || '') : '', ecartPct: ecart, ajustement: dead ? AMX.export.deadCostAjustement() : (num(P.ajustement) || 0), tauxAjuste: null, converti: null, deadCost: dead };
    var m = mmrDe(vin);
    if (nb(m)) {
      r.mmr = m; r.source = 'mmr';
      if (nb(r.taux)) { var c = AMX.export.calculer(m, r.taux, ecart, r.ajustement); r.grosUS = c.grosUS; r.tauxAjuste = c.tauxAjuste; r.converti = c.converti; }
    } else if (ev && dead && nb(num(ev.mmr)) && nb(r.taux)) {
      /* Dead cost : le MMR de l'évaluation, recalculé au taux du jour sans rien enlever. */
      var cd = AMX.export.deadCost(num(ev.mmr), r.taux); r.mmr = num(ev.mmr); r.grosUS = cd.grosUS; r.tauxAjuste = cd.tauxAjuste; r.converti = cd.converti; r.source = 'evaluation';
    } else if (ev && nb(num(ev.grosUS))) { r.grosUS = num(ev.grosUS); r.mmr = num(ev.mmr); r.source = 'evaluation'; r.deadCost = !!ev.deadCost; }
    r.profitUS = nb(r.grosUS) && nb(k.cout) ? Math.round(r.grosUS - k.cout) : null;
    r.profitCA = nb(k.profitGros) && !k.suspect ? k.profitGros : null;
    r.profitDetail = nb(k.profitDetail) && !k.suspect ? k.profitDetail : null;
    r.verdict = AMX.export.verdict(r.profitUS, r.profitCA, r.profitDetail);
    return r;
  };
  /* Ligne « É.-U. rendu ± » sous le gros OpenLane d'une annonce exportable dont on connaît le gros É.-U. */
  Opportunites.prototype.miniUS = function (o) {
    var u = this.us(o);
    if (!u || !nb(u.profitUS)) return null;
    var mieux = u.verdict && u.verdict.meilleur === 'us';
    return h('div.mini.' + ton(u.profitUS) + (mieux ? '.occ-us-mieux' : ''), { text: 'É.-U. rendu ' + signe(u.profitUS) + (u.deadCost ? ' (dead cost)' : '') + (mieux ? ' ★' : ''), title: 'Gros É.-U. ' + argent(u.grosUS) + (u.source === 'evaluation' ? ' (évaluation du NIV)' : ' (MMR ' + dollarsUS(u.mmr) + ')') + ' − coût rendu' + (mieux ? ' — plus payant aux États-Unis' : '') });
  };
  Opportunites.prototype.fiche = function (o) {
    var self = this, k = this.calc(o) || {}, p = (this.donnees && this.donnees.params) || {};
    var gmf = o.source === 'gmf' || o.source === 'manheim', mhm = o.source === 'manheim';
    var corps = h('div.occ-page.occ-fiche');
    // En-tête : le véhicule tel que la source le décrit.
    var src = gmf ? h('span.puce.' + (mhm ? 'mh' : 'gmf'), { text: mhm ? 'Manheim' : 'DealerSource' }) : (SITES_ANNONCES[o.source] ? h('span.puce.' + (estParticulier(o) ? 'part' : 'site'), { text: SITES_ANNONCES[o.source] + (estParticulier(o) ? ' · particulier' : '') }) : h('span.puce.mc', { text: 'Concessionnaire' }));
    corps.appendChild(h('div.occ-fiche-tete', [
      o.photo ? h('img.occ-fiche-photo', { src: o.photo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
      h('div.occ-fiche-id', [
        h('div.occ-fiche-puces', [src, exportable(o) ? h('span.puce.us', { text: 'Fabriqué aux É.-U.' }) : null, o.statut ? h('span.puce.st-' + o.statut, { text: STATUT_LIB[o.statut] }) : null, puceCote(o)]),
        h('div', { text: [km(o.km), o.couleur, o.motricite, o.typeInv, o.cote ? 'cote ' + o.cote : '', nb(num(o.dommages)) ? 'dommages ' + argent(num(o.dommages)) : ''].filter(Boolean).join(' · ') }),
        h('div.mini', { text: [o.vendeur, [o.ville, o.province].filter(Boolean).join(', '), o.finVente ? 'fin de vente ' + AMX.fmtDate(o.finVente, true) : (nb(num(o.jours)) ? 'en ligne ' + num(o.jours) + ' j' : '')].filter(Boolean).join(' — ') }),
        h('div.mini', [h('span', { text: 'NIV ' }), h('button.occ-fiche-vin', { type: 'button', text: o.vin, title: 'Copier le NIV', onclick: function () { AMX.copier(o.vin, 'NIV copié'); } })])
      ])
    ]));
    // Le rapport CARFAX (pastilles, sans rien commander) : bien en vue, juste sous l'en-tête.
    var blocCfx = cfx() && cfx().bloc(o.vin);
    if (blocCfx) corps.appendChild(h('section.occ-fiche-bloc', [h('h4', 'Rapport CARFAX'), blocCfx]));
    // 21 nov. : le suivi du prix demandé chez BMW FS (Manheim), comme dans Location BMW.
    if (mhm && AMX.manheim) {
      var blocEvol = h('section.occ-fiche-bloc.occ-fiche-evol');
      var poserEvol = function () { AMX.vider(blocEvol); var g = grapheMh(evolMh(o)); blocEvol.appendChild(g || h('div.mini.doux', { text: 'Suivi du prix : ce véhicule n\'a pas encore de fiche BMW FS lue (cliquez le favori « Automax ← Manheim » sur l\'onglet Disponible).' })); };
      corps.appendChild(blocEvol);
      if (AMX.manheim.parVin(o.vin)) poserEvol();
      else { blocEvol.appendChild(h('div.mini.doux', { text: 'Lecture du suivi des prix BMW FS…' })); AMX.manheim.charger().then(function () { if (blocEvol.isConnected) poserEvol(); }, function () { if (blocEvol.isConnected) poserEvol(); }); }
    }
    // Le calcul retenu (la concession choisie en haut, sinon la plus avantageuse).
    var lignes = [
      ['Prix demandé', argent(num(o.prix)) + (gmf && nb(num(o.mise)) ? ' (mise ' + argent(num(o.mise)) + ')' : '')],
      ['Transport vers ' + (COURTS[k.dest] || k.dest || '?') + (nb(k.distance) ? ' (' + AMX.fmtNombre(k.distance) + ' km)' : ''), (k.approx ? '≈ ' : '') + argent(k.transport)],
      ['Frais', argent(num(p.frais))],
      ['Coût rendu chez nous', argent(k.cout), 'total'],
      ['Gros OpenLane (prévision' + (nb(num(o.olKm)) ? ' à ' + km(o.olKm) : '') + (o.olLe ? ', lue le ' + AMX.fmtDateCourte(o.olLe) : '') + ')', nb(num(o.olPrix)) ? argent(num(o.olPrix)) + (nb(num(o.olBas)) && nb(num(o.olHaut)) ? ' (' + argent(num(o.olBas)) + ' – ' + argent(num(o.olHaut)) + ')' : '') : (o.olErreur || 'pas encore lue')],
      ['Prix demandé vs gros', k.suspect ? 'prix à vérifier' : (nb(k.ecartGros) ? (k.ecartGros >= 0 ? argent(k.ecartGros) + ' sous le gros' : argent(-k.ecartGros) + ' au-dessus du gros') : '—'), k.suspect ? '' : (k.sousGros ? 'pos' : (nb(k.ecartGros) ? 'neg' : ''))],
      ['Profit rendu au gros (Canada)', signe(k.profitGros), ton(k.profitGros)],
      ['Marché au détail' + (nb(num(o.refN)) ? ' (' + num(o.refN) + ' annonces, ajusté au km' + (k.plafonne ? ', plafonné' : '') + ')' : ''), argent(k.refAjuste)],
      ['Recon', argent(k.recon)],
      ['Profit au détail', signe(k.profitDetail), ton(k.profitDetail)],
      ['Achat max. (détail, marge ' + argent(num(p.marge)) + ')', argent(k.achatMax), 'total']
    ];
    corps.appendChild(h('section.occ-fiche-bloc', [h('h4', 'Le calcul'), h('table.occ-fiche-calc', [h('tbody', lignes.map(function (l) { return h('tr' + (l[2] === 'total' ? '.total' : ''), [h('th', { text: l[0] }), h('td' + (l[2] && l[2] !== 'total' ? '.' + l[2] : ''), { text: l[1] })]); }))])]));
    // Comparaison É.-U. (véhicule fabriqué aux É.-U.).
    var blocUS = h('section.occ-fiche-bloc.occ-fiche-us');
    if (exportable(o)) corps.appendChild(blocUS);
    else corps.appendChild(h('div.mini.occ-fiche-pas-us', { text: 'Pas fabriqué aux États-Unis (NIV qui commence par ' + String(o.vin || '').charAt(0) + ') : pas de comparaison É.-U.' }));
    // Le détail OpenLane (ventes comparables, prévision aujourd'hui et 30-60-90 jours).
    var zoneOl = h('div.occ-fiche-ol');
    corps.appendChild(h('section.occ-fiche-bloc', [h('h4', 'Valeurs OpenLane — détail'), zoneOl]));
    if (typeof AMX.openlaneDetail === 'function') AMX.openlaneDetail(zoneOl, o.vin, null, { km: num(o.km), source: 'occasion', compagnie: k.dest || '', liens: false });
    else zoneOl.appendChild(h('div.doux', { text: 'Rechargez la page (le détail OpenLane vient d\'être mis à jour).' }));
    var boutons = [
      o.lien ? { texte: 'Annonce ↗', action: function () { window.open(o.lien, '_blank', 'noopener'); return false; } } : null,
      mhm && AMX.manheim ? { texte: 'Photos et état (Manheim)', action: function () { AMX.manheim.ouvrir(o.vin); return false; } } : null,
      o.source === 'gmf' && AMX.offresGmf && AMX.offresGmf.voirCommeAcheteur ? { texte: 'Voir comme l\'acheteur', action: function () { AMX.offresGmf.voirCommeAcheteur(o.vin); return false; } } : null,
      locBmw(o) ? { texte: 'Calculer la location BMW', action: function () { AMX.aller('locbmw', '', { vin: o.vin, km: num(o.km) || '' }); } } : null,
      { texte: 'Évaluer', action: function () { AMX.aller('outils', 'evaluation', { vin: o.vin, km: num(o.km) || '' }); } },
      { texte: o.statut === 'suivie' ? 'Ne plus suivre' : 'Suivre', action: function () { self.statut(o, o.statut === 'suivie' ? '' : 'suivie'); } },
      { texte: 'Fermer', classe: 'primaire' }
    ].filter(Boolean);
    AMX.modale({ titre: vehicule(o), corps: corps, large: true, proteger: false, boutons: boutons });
    if (exportable(o)) this.rendreUS(blocUS, o);
  };
  /* Bloc « Comparaison É.-U. » de la fiche : MMR à taper (gardé sur l'appareil), chaîne du calcul, trois profits et le
     verdict, marché américain sur demande. */
  Opportunites.prototype.rendreUS = function (bloc, o) {
    var self = this, P = AMX.export.params() || {}, k = this.calc(o) || {};
    // Champ texte (pas « number ») : « 37 000 », « 37,000 » ou « 37000 $ » sont lus pareil ; le clavier du téléphone reste numérique.
    var champ = h('input.saisie.occ-us-mmr', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'MMR ($ US)', 'aria-label': 'MMR ($ US)' });
    var m0 = mmrDe(o.vin); if (nb(m0)) champ.value = String(m0);
    var zoneCalc = h('div.occ-us-calc'), zoneMarche = h('div.occ-us-marche');
    var marcheRes = null;   // dernière lecture du marché américain : redessinée quand le MMR change
    var dessinerMarche = function () {
      if (!marcheRes) return;
      AMX.vider(zoneMarche);
      var T = AMX.export.taux(), mmr = (self.us(o) || {}).mmr, seuil = num(P.alerteMmrPct) || 10, moy = marcheRes.moy, n = marcheRes.n;
      var pct = nb(mmr) && mmr > 0 ? Math.round((moy / mmr - 1) * 1000) / 10 : null, alerte = pct !== null && pct < seuil;
      zoneMarche.appendChild(h('div.occ-us-marche-res' + (alerte ? '.alerte' : (pct !== null ? '.ok' : '')), [
        h('div', { text: 'Annonces de détail aux É.-U. : moyenne ' + dollarsUS(moy) + (marcheRes.auKm ? ' au km de ce véhicule' : '') + ' (' + n + ' annonce' + (n > 1 ? 's' : '') + ')' + (T && nb(num(T.taux)) ? ' ≈ ' + argent(moy * num(T.taux)) + ' CA' : '') }),
        pct !== null ? h('div.mini', { text: 'Marché É.-U. vs MMR : ' + (pct > 0 ? '+' : (pct < 0 ? '−' : '')) + String(Math.abs(pct)).replace('.', ',') + ' %' + (alerte ? ' — le marché ne couvre pas le MMR (seuil + ' + seuil + ' %)' : ' (seuil + ' + seuil + ' %)') }) : h('div.mini', { text: 'Tapez le MMR pour le comparer au marché américain.' })
      ]));
    };
    var dessiner = function () {
      var u = self.us(o) || {};
      AMX.vider(zoneCalc);
      if (u.source === 'evaluation' && !nb(mmrDe(o.vin))) zoneCalc.appendChild(h('div.mini', { text: 'Gros É.-U. tiré de l\'évaluation du NIV' + (nb(u.mmr) ? ' (MMR ' + dollarsUS(u.mmr) + ')' : '') + ' — tapez un MMR pour le remplacer.' }));
      if (nb(u.mmr) && nb(u.tauxAjuste) && u.deadCost) zoneCalc.appendChild(h('div.occ-us-chaine', { text: 'Dead cost : MMR ' + dollarsUS(u.mmr) + ' × ' + String(u.taux).replace('.', ',') + ' (taux du jour, rien d\'enlevé) = ' + argent(u.converti) + ' − ' + argent(u.ajustement) + ' = ' + argent(u.grosUS) + ' (gros É.-U.)' }));
      else if (nb(u.mmr) && nb(u.tauxAjuste)) zoneCalc.appendChild(h('div.occ-us-chaine', { text: 'MMR ' + dollarsUS(u.mmr) + ' × ' + String(u.tauxAjuste).replace('.', ',') + ' (taux du jour ' + String(u.taux).replace('.', ',') + ' − ' + String(u.ecartPct).replace('.', ',') + ' %) = ' + argent(u.converti) + ' − ' + argent(u.ajustement) + ' = ' + argent(u.grosUS) + ' (gros É.-U.)' }));
      else if (nb(u.mmr) && !nb(u.taux)) zoneCalc.appendChild(h('div.mini', { text: 'Taux du jour pas encore lu…' }));
      else if (!nb(u.grosUS)) zoneCalc.appendChild(h('div.mini', { text: 'Tapez le MMR ($ US) de ce NIV : le gros É.-U. et le profit se calculent comme dans l\'évaluation (écart achat ' + String(u.ecartPct).replace('.', ',') + ' %, ajustement ' + argent(u.ajustement) + ').' }));
      var col = function (titre, v, sous, cle) {
        var mieux = u.verdict && u.verdict.meilleur === cle && u.verdict.verdict && u.verdict.verdict !== 'egal';
        return h('div.occ-us-col' + (mieux ? '.mieux' : ''), [h('div.t', { text: titre }), h('div.v.' + ton(v), { text: nb(v) ? signe(v) : '—' }), h('div.mini', { text: sous })]);
      };
      zoneCalc.appendChild(h('div.occ-us-cols', [
        col(u.deadCost ? 'Profit É.-U. (dead cost)' : 'Profit É.-U.', u.profitUS, nb(u.grosUS) ? 'gros É.-U. ' + argent(u.grosUS) + ' − coût rendu ' + argent(k.cout) : 'MMR à taper', 'us'),
        col('Profit gros Canada', u.profitCA, nb(num(o.olPrix)) ? 'OpenLane ' + argent(num(o.olPrix)) + ' − coût rendu' : 'prévision OpenLane à lire', 'ca'),
        col('Profit détail', u.profitDetail, nb(k.refAjuste) ? 'marché ' + argent(k.refAjuste) + ' − recon − coût' : 'marché inconnu', 'detail')
      ]));
      var v = u.verdict || {};
      if (v.verdict) zoneCalc.appendChild(h('div.occ-us-verdict.' + AMX.export.classeVerdict(v), { text: AMX.export.phraseVerdict(v) + (v.verdict !== 'egal' && nb(v.ecart) ? ' : ' + argent(v.ecart) + ' de plus ' + ({ us: 'qu\'aux É.-U.', ca: 'qu\'en gros au Canada', detail: 'qu\'au détail' }[v.second] || '') : '') }));
      dessinerMarche();
      if (self.donnees) { try { self.rafraichirListeSeule(); } catch (e) { /* la liste se refera au prochain rendu */ } }
    };
    var dernierMmr = mmrDe(o.vin);
    var appliquerMmr = function () {
      var v = num(champ.value); v = nb(v) && v > 0 ? Math.round(v) : null;
      if (v === dernierMmr) return;
      dernierMmr = v; mmrPoser(o.vin, v); dessiner();
    };
    var appliquerBientot = AMX.debounce(appliquerMmr, 250);
    champ.addEventListener('input', appliquerBientot);
    champ.addEventListener('change', appliquerMmr);
    champ.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); appliquerMmr(); } });
    var lancerMarche = function (b) {
      b.classList.add('occupe');
      AMX.vider(zoneMarche); zoneMarche.appendChild(h('div.mini', { text: 'Lecture des annonces américaines (MarketCheck)…' }));
      var q = { marche: 1, pays: 'us', portee: 'national', annee: o.annee || '', marque: o.marque || '', modele: o.modele || '', version: o.version || '', km: num(o.km) || '', vin: o.vin };
      AMX.get(q, { delai: 90000 }).then(function (a) {
        b.classList.remove('occupe');
        AMX.vider(zoneMarche);
        if (!a || a.refuse || a.ok === false) { zoneMarche.appendChild(h('div.mini', { text: 'Marché américain : ' + ((a && a.erreur) || 'pas de réponse') })); return; }
        var kmV = num(o.km), annonces = ((a.actifs && a.actifs.annonces) || []).filter(function (x) { return nb(num(x.prix)); });
        var ajustes = annonces.map(function (x) { var xk = num(x.km); return Math.round(num(x.prix) - (nb(kmV) && nb(xk) ? (kmV - xk) * TAUX_KM_US : 0)); });
        var moy = ajustes.length ? Math.round(ajustes.reduce(function (s2, v2) { return s2 + v2; }, 0) / ajustes.length) : (a.actifs && a.actifs.prix && nb(num(a.actifs.prix.moyenne)) ? Math.round(num(a.actifs.prix.moyenne)) : null);
        var n = ajustes.length || ((a.actifs && a.actifs.n) || 0);
        if (!nb(moy)) { marcheRes = null; zoneMarche.appendChild(h('div.mini', { text: 'Aucune annonce américaine pour ce ' + vehicule(o) + '.' })); return; }
        marcheRes = { moy: moy, n: n, auKm: ajustes.length > 0 };
        dessinerMarche();
      }, function (e) { b.classList.remove('occupe'); AMX.vider(zoneMarche); zoneMarche.appendChild(h('div.mini', { text: 'Marché américain : ' + AMX.erreurTexte(e) })); });
    };
    /* 21 nov. : « Dead cost » à cliquer — taux du jour sans rien enlever, 3 000 $ retirés au lieu de 6 000 $ (toute la page). */
    var btnDead = h('button.btn.petit', { type: 'button', 'aria-pressed': 'false', title: 'Dead cost : le même calcul au taux du jour sans rien enlever, et ' + argent(AMX.export.deadCostAjustement ? AMX.export.deadCostAjustement() : 3000) + ' retirés au lieu de ' + argent(num(P.ajustement) || 6000) + '. Vaut pour toutes les annonces de la page ; cliquez encore pour revenir.',
      onclick: function () { AMX.memo.ecrire(MEMO_DEAD, deadCostActif() ? '' : '1'); majDead(); dessiner(); } });
    var majDead = function () { var on = deadCostActif(); btnDead.textContent = on ? '✓ Dead cost' : 'Dead cost'; btnDead.setAttribute('aria-pressed', on ? 'true' : 'false'); btnDead.classList.toggle('primaire', on); btnDead.classList.toggle('fantome', !on); };
    majDead();
    if (!AMX.export.deadCost) btnDead = null;
    var btnMarche = h('button.btn.petit', { type: 'button', text: 'Marché américain (annonces)', title: 'Lit les annonces de concessionnaires aux États-Unis (MarketCheck) pour ce modèle', onclick: function (e) { lancerMarche(e.currentTarget); } });
    AMX.vider(bloc);
    bloc.appendChild(h('h4', 'Comparaison É.-U. (fabriqué aux États-Unis)'));
    bloc.appendChild(h('div.occ-us-saisie', [h('label', [h('span', { text: 'MMR ($ US)' }), champ]),
      btnDead,
      h('a.btn.petit.fantome', { href: 'https://mmr.manheim.com/', target: '_blank', rel: 'noopener', text: 'Ouvrir MMR ↗', title: 'Manheim Market Report (compte Manheim É.-U.)' }),
      btnMarche,
      h('a.btn.petit.fantome', { href: AMX.lien('outils', 'evaluation', { vin: o.vin, km: num(o.km) || '' }), text: 'Évaluation complète' })]));
    bloc.appendChild(zoneCalc);
    bloc.appendChild(zoneMarche);
    dessiner();
    if (!AMX.export.taux()) AMX.export.charger().then(function () { if (bloc.isConnected) dessiner(); });
  };
  Opportunites.prototype.balayer = function () {
    var self = this, b = this.btnBalayer;
    b.classList.add('occupe');
    var groupe = this.f.groupe === 'autres' ? 'autres' : 'nos';
    AMX.post({ action: 'occasionsBalayer', groupe: groupe }, { delai: 300000, secours: false }).then(function (r) {
      b.classList.remove('occupe');
      if (!r || r.ok === false || r.refuse) { AMX.toast((r && r.erreur) || 'Refusé', 'attention', 8000); return; }
      if (!('appels' in r)) throw new Error('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).');
      AMX.toast('Balayage' + (groupe === 'autres' ? ' des autres marques' : '') + ' : ' + r.appels + ' appels MarketCheck, ' + r.unites + ' modèles-années, ' + r.gardees + ' annonces, ' + r.ol + ' prévisions OpenLane' + (r.erreurs && r.erreurs.length ? ' — ' + r.erreurs[0] : ''), r.erreurs && r.erreurs.length ? 'attention' : 'ok', 9000);
      self.charger(true);
    }).catch(function (e) { b.classList.remove('occupe'); AMX.toast(AMX.erreurTexte(e), 'erreur'); });
  };

  /* ------------------------------ Réglages ------------------------------ */
  var CHAMPS = [
    ['anneeMin', 'Année-modèle minimale', '', 1], ['kmMax', 'Kilométrage maximal', 'km', 1000], ['prixMin', 'Prix minimal d\'une annonce', '$', 500],
    ['transportBase', 'Transport : montant de base', '$', 25], ['transportKm', 'Transport : par km de route', '$/km', 0.05], ['facteurRoute', 'Distance de route ÷ vol d\'oiseau', '×', 0.05],
    ['recon', 'Reconditionnement prévu (détail)', '$', 100], ['frais', 'Frais d\'achat (inspection, immatriculation, encan…)', '$', 50], ['marge', 'Marge visée au détail', '$', 250],
    ['tauxKm', 'Ajustement du prix au km', '$/km', 0.01], ['seuilGros', 'Profit minimal rendu (« rentable »)', '$', 100],
    ['detailMaxSurOl', 'Détail (indicatif) : au plus le gros OpenLane +', '%', 1], ['suspectPct', 'Prix à vérifier sous ce % de la prévision OpenLane', '%', 5],
    ['topParMarque', 'Vue « meilleures par marque » : annonces par marque', '', 1],
    ['autresTop', 'Autres marques : nombre de meilleures montrées', '', 1], ['autresPrixMax', 'Autres marques : prix maximal', '$', 1000],
    ['autresBudgetMois', 'Autres marques : appels MarketCheck par mois', 'appels', 50], ['autresNMin', 'Autres marques : annonces minimum pour balayer un modèle', '', 1],
    ['budgetMois', 'Appels MarketCheck par mois (outil)', 'appels', 50], ['garderParUnite', 'Annonces gardées par modèle-année', '', 1], ['olParPassage', 'Prévisions OpenLane par passage', '', 1]
  ];
  Opportunites.prototype.reglages = function () {
    var self = this, d = this.donnees || {}, p = d.params || {}, champs = {};
    var grille = h('div.occ-reglages', CHAMPS.map(function (c) {
      var inp = h('input.saisie', { type: 'number', step: String(c[3]), value: nb(p[c[0]]) ? String(p[c[0]]) : '', 'data-cle': c[0] });
      champs[c[0]] = inp;
      return h('label', [h('span', { text: c[1] + (c[2] ? ' (' + c[2] + ')' : '') }), inp]);
    }));
    var prov = h('input.saisie', { type: 'text', value: (p.provinces || []).join(', '), placeholder: 'vide = tout le Canada (ex. QC, ON)' });
    var exclus = h('textarea.saisie#occ-modeles-exclus', { rows: 3, placeholder: 'Un par ligne : « Chevrolet Trax », ou le modèle seul (« Trax ») pour toutes les marques' });
    exclus.value = (p.modelesExclus || []).join('\n');
    var autresM = h('textarea.saisie#occ-autres-marques', { rows: 3, placeholder: 'Une par ligne : Toyota, Honda, Ford…' });
    autresM.value = (p.autresMarques || []).join('\n');
    var marques = h('p.mini', { text: 'Marques suivies : ' + Object.keys(p.marques || {}).map(function (m) { return m + ' → ' + (p.marques[m] || []).map(function (c) { return COURTS[c] || c; }).join(', '); }).join(' · ') });
    var corps = h('div', [grille, h('label.occ-prov', [h('span', 'Provinces (sigles, séparés par des virgules)'), prov]),
      h('label.occ-prov', [h('span', 'Modèles à ne plus chercher (balayage, DealerSource et liste)'), exclus]),
      h('label.occ-prov', [h('span', 'Autres marques cherchées (vers la concession la plus proche)'), autresM]), marques,
      h('p.mini', 'Les sites d\'annonces (AutoTrader.ca, Kijiji, CarGurus.ca, Carpages.ca) ont leurs propres filtres : carte « Sources des annonces » › « Filtres de recherche ».'),
      h('p.mini.doux', 'Bon achat = prix demandé égal ou plus bas que la prévision de gros OpenLane. Rendu = prévision OpenLane − (prix + transport + frais) ; « rentable » = bon achat dont le rendu atteint le profit minimal. Le détail (prix médian du modèle-année au Canada, toutes versions, ajusté au km, au plus le gros OpenLane + le % indiqué) est indicatif. Un prix sous le % indiqué de la prévision OpenLane est marqué « à vérifier » (acompte, paiement ou erreur). Une année ou un km changé relance la découverte des modèles au prochain passage.')]);
    AMX.modale({ titre: 'Réglages — opportunités d\'achat', corps: corps, large: true, boutons: [{ texte: 'Annuler' }, { texte: 'Enregistrer', classe: 'primaire', action: function () {
      var params = {}; Object.keys(champs).forEach(function (k) { var v = num(champs[k].value); if (v !== null) params[k] = v; });
      params.provinces = prov.value;
      params.modelesExclus = exclus.value;
      params.autresMarques = autresM.value;
      return AMX.post({ action: 'occasionsParams', params: params }).then(function (r) {
        if (!r || r.ok === false || r.refuse) { AMX.toast((r && r.erreur) || 'Refusé', 'erreur'); return false; }
        if (!r.params) { AMX.toast('Le script n\'est pas à jour : déployez une nouvelle version (Occasions.gs).', 'erreur'); return false; }
        AMX.toast('Réglages enregistrés', 'ok'); self.charger(true); return true;
      }, function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    } }] });
  };

  /* ------------------------------ Export ------------------------------ */
  Opportunites.prototype.exporter = function () {
    if (this.onglet === 'marche' || this.onglet === 'concurrents') return this.exporterMarche();
    var self = this, liste = this.trier(this.filtrer());
    if (!liste.length) { AMX.toast('Rien à exporter.', 'attention'); return; }
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var lignes = liste.map(function (o) {
      var k = self.calc(o) || {};
      return { 'Année': o.annee, 'Marque': o.marque, 'Modèle': o.modele, 'Version': o.version, 'NIV': o.vin, 'Km': num(o.km), 'Prix': num(o.prix), 'Prix précédent': num(o.prixPrecedent),
        'Source': libelleSource(o), 'Vendeur': o.vendeur, 'Ville': o.ville, 'Province': o.province,
        'Concession d\'arrivée': COURTS[k.dest] || k.dest, 'Distance (km)': k.distance, 'Transport': k.transport, 'Coût rendu': k.cout,
        'Prévision OpenLane': num(o.olPrix), 'Profit au gros': k.profitGros,
        'CARFAX': ({ v: 'Rapport à lire (sans mention « aucun accident »)', n: 'Aucun accident déclaré', x: 'Aucun rapport' })[etatCfx(o)] || '', 'Rapport CARFAX': (cfx() && cfx().de(o.vin) || {}).l || '',
        'Fabriqué aux É.-U.': exportable(o) ? 'oui' : '', 'MMR ($ US)': (self.us(o) || {}).mmr || '', 'Gros É.-U.': (self.us(o) || {}).grosUS || '', 'Profit É.-U.': (self.us(o) || {}).profitUS === undefined || (self.us(o) || {}).profitUS === null ? '' : self.us(o).profitUS, 'Prix médian ajusté': k.refAjuste, 'Annonces de référence': num(o.refN), 'Recon': k.recon, 'Profit au détail': k.profitDetail, 'Achat max.': k.achatMax,
        'Cote CarGurus': COTES[o.coteCg] ? COTES[o.coteCg].t : '', 'Valeur du marché (CarGurus)': num(o.valeurMarche), 'Écart au marché': num(o.ecartMarche), 'Baisse de prix': num(o.baissePrix), 'Premier prix vu (BMW FS)': (evolMh(o) && evolMh(o).premier) ? evolMh(o).premier.prix : '', 'Écart depuis le premier prix (BMW FS)': (evolMh(o) && evolMh(o).ecartTotal !== null) ? evolMh(o).ecartTotal : '', 'Sites': num(o.nbSites),
        'Mise (DealerSource)': num(o.mise), 'Dommages estimés': num(o.dommages), 'Cote': o.cote, 'Fin de vente': o.finVente, 'Statut': STATUT_LIB[o.statut || ''], 'Note': o.note, 'Vue la première fois': o.premiereVue, 'Annonce': o.lien };
    });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lignes), 'Opportunités');
    XLSX.writeFile(wb, 'opportunites-achat-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export Excel — ' + lignes.length + ' annonces', 'ok');
  };

  /* Export des onglets « Prix du marché » (nos occasions filtrées) et « Concurrents » (concessionnaires filtrés, une ligne par annonce). */
  Opportunites.prototype.exporterMarche = function () {
    if (typeof XLSX === 'undefined') { AMX.toast('La bibliothèque Excel n\'est pas encore chargée. Réessayez.', 'erreur'); return; }
    var wb = XLSX.utils.book_new(), n = 0, nom;
    if (this.onglet === 'marche' && this.vueMarche && this.vueMarche.d) {
      var vm = this.vueMarche, lm = vm.trier(vm.filtrer());
      var lignes = lm.map(function (v) {
        return { 'Stock': v.stock, 'NIV': v.vin, 'Concession': COURTS[v.compagnie] || v.compagnie, 'Véhicule': [v.annee, v.marque, v.modele, v.version].filter(Boolean).join(' '), 'Km': v.km,
          'Jours en stock': AMX.joursDepuis(v.dateAjout), 'Notre prix affiché': v.notre ? v.notre.prix : null, 'Site': v.notre ? v.notre.site : '', 'Médiane du marché (ajustée au km)': v.mediane,
          '25e centile': v.p25, '75e centile': v.p75, 'Comparables': v.n, 'Rang (du moins cher)': v.rang, 'Écart ($)': v.ecart, 'Écart (%)': v.ecartPct,
          'Verdict': ({ cher: 'Trop cher', marche: 'Dans le marché', bas: 'Pas assez cher', inconnu: 'Prix affiché introuvable', peu: 'Peu de comparables' })[v.verdict] || v.verdict,
          'Âge médian des annonces (j)': v.joursMed, 'Annonce': v.notre ? v.notre.lien : '' };
      });
      n = lignes.length; nom = 'prix-du-marche';
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lignes), 'Prix du marché');
    } else if (this.onglet === 'concurrents' && this.vueConc && this.vueConc.d && this.vueConc.pret) {
      var lc = [];
      this.vueConc.filtrer().forEach(function (g) {
        g.l.forEach(function (c) { lc.push({ 'Concessionnaire': g.nom, 'Ville': g.ville, 'Province': g.pr, 'Distance (km)': g.dist, 'De': COURTS[g.versCie] || g.versCie, 'Année': c.a, 'Marque': c.m, 'Modèle': c.mo, 'Version': c.ve, 'Km': c.k, 'Prix': c.p, 'En ligne (j)': c.j, 'Annonce': c.l }); });
      });
      n = lc.length; nom = 'concurrents';
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lc), 'Concurrents');
    }
    if (!n) { AMX.toast('Rien à exporter.', 'attention'); return; }
    XLSX.writeFile(wb, nom + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    AMX.toast('Export Excel — ' + n + ' lignes', 'ok');
  };

  AMX.vues.Opportunites = Opportunites;
  AMX.opportunites = { charger: charger, enCache: function () { return cache.rep; }, vider: function () { cache.rep = null; cache.quand = 0; } };

  function injecterCss() {
    if (document.getElementById('css-occ')) return;
    var s = document.createElement('style'); s.id = 'css-occ';
    s.textContent = [
      '.occ-page .carte { margin-bottom: 14px; }',
      '.occ-page .mini { font-size: 12px; color: var(--encre-3); }',
      '.occ-ligne { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: center; }',
      '.occ-ligne + .occ-ligne { margin-top: 10px; }',
      '.occ-ligne .recherche { flex: 1 1 260px; min-width: 200px; }',
      '.occ-pastilles { display: flex; flex-wrap: wrap; gap: 6px; flex: 1 1 auto; }',
      '.occ-filtres .occ-ligne .segment { flex: 0 0 auto; } .occ-ligne > select.saisie, .occ-ligne select#occ-tri, .occ-ligne select#occm-tri, .occ-ligne select#occc-tri { width: auto; flex: 0 0 auto; max-width: 240px; }',
      '.occ-pastille { display: inline-flex; gap: 6px; align-items: center; border: 1px solid var(--trait); background: var(--carte, #fff); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 13px; cursor: pointer; color: var(--encre-2); }',
      '.occ-pastille b { font-weight: 700; color: var(--encre-1); }',
      '.occ-pastille.actif { background: var(--vert-clair); border-color: var(--vert); color: var(--vert-fonce); }',
      '.btn.occ-sync { background: var(--bleu); border-color: var(--bleu); color: #fff; font-weight: 600; } .btn.occ-sync svg { color: #fff; }',
      '.btn.occ-sync:hover:not(:disabled) { background: var(--bleu); filter: brightness(.9); color: #fff; }',
      '.btn.occ-sync b { background: rgba(255,255,255,.25); border-radius: 999px; padding: 0 7px; margin-left: 2px; font-size: 12px; }',
      '.btn.occ-sync:disabled { background: var(--carte, #fff); border-color: var(--trait); color: var(--encre-3); font-weight: 500; } .btn.occ-sync:disabled svg { color: var(--encre-3); }',
      '.btn.occ-sync.occupe { background: var(--bleu); border-color: var(--bleu); color: #fff; opacity: .85; } .btn.occ-sync.occupe svg { color: #fff; }',
      '.occ-srcic { display: grid; grid-template-columns: repeat(auto-fit, minmax(168px, 1fr)); gap: 8px; width: 100%; }',
      '.occ-srcic-b { display: inline-flex; align-items: center; gap: 10px; border: 1px solid var(--trait); background: var(--carte, #fff); border-radius: 12px; padding: 8px 12px; font: inherit; cursor: pointer; color: var(--encre-2); text-align: left; min-height: 48px; }',
      '.occ-srcic-b:hover { border-color: var(--vert); }',
      '.occ-srcic-b .ic { display: inline-flex; color: var(--encre-3); } .occ-srcic-b .ic svg { width: 22px; height: 22px; }',
      '.occ-srcic-b .t { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }',
      '.occ-srcic-b .t > span { font-weight: 600; color: var(--encre-1); font-size: 14px; } .occ-srcic-b .t small { font-size: 12px; color: var(--encre-3); }',
      '.occ-srcic-b > b { font-size: 15px; font-weight: 700; color: var(--encre-1); margin-left: 2px; }',
      '.occ-srcic-b.actif { background: var(--vert-clair); border-color: var(--vert); } .occ-srcic-b.actif .ic { color: var(--vert-fonce); }',
      '.occ-srcic-b.zero > b { color: var(--encre-3); }',
      '.occ-srcic-b .pt.vert { background: var(--vert); } .occ-srcic-b .pt.ambre { background: #D97706; } .occ-srcic-b .pt.rouge { background: var(--rouge); } .occ-srcic-b .pt.bleu { background: var(--bleu); }',
      '.occ-srcic-b { min-width: 0; } .occ-srcic-b .t { flex: 1 1 auto; } .occ-srcic-b .t > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .occ-srcic-b > b { margin-left: auto; }',
      '@media (max-width: 640px) { .occ-srcic { display: flex; flex-wrap: nowrap; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; } .occ-srcic::-webkit-scrollbar { display: none; } .occ-srcic-b { flex: 0 0 auto; min-height: 44px; padding: 6px 10px; gap: 8px; } .occ-srcic-b .t small { display: none; } .occ-srcic-b .ic svg { width: 18px; height: 18px; } }',
      '.occ-select { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; color: var(--encre-3); }',
      '.occ-select > span { font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }',
      '.occ-kpis { margin-bottom: 14px; }',
      '.occ-groupe button { font-weight: 600; }',
      '.occ-autres { flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 4px; padding: 6px 10px; border-radius: 8px; background: var(--ambre-bg, #FFF4E0); color: var(--ambre); font-size: 13px; }',
      '.occ-modeles-env { margin-left: 0; }',
      '.occ-pop-modeles { width: 320px; left: 0; right: auto; }',
      '.occ-pop-plus { width: 360px; left: 0; right: auto; } .occ-plus-grille { display: grid; gap: 10px; } .occ-plus-champ { display: grid; gap: 4px; font-size: 12.5px; color: var(--encre-2); } .occ-plus-champ .saisie { width: 100%; }',
      '.occ-pop-rech { width: 320px; left: 0; right: auto; } .occ-rech-liste { display: grid; gap: 4px; max-height: 260px; overflow: auto; margin-bottom: 10px; }',
      '.occ-rech-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 6px; } .occ-rech-item:hover { background: var(--fond); }',
      '.occ-rech-appliquer { text-align: left; font-weight: 600; } .occ-rech-suppr { font-size: 18px; line-height: 1; color: var(--encre-3); } .occ-rech-nouvelle { display: flex; gap: 6px; }',
      '.occ-rech-nouvelle .saisie { flex: 1; min-width: 0; }',
      '.portee-chiffres .occ-puce-filtre { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; border: 1px solid var(--bordure); background: var(--vert-clair); color: var(--vert-fonce); border-radius: 999px; padding: 2px 6px 2px 10px; font: inherit; font-size: 12.5px; }',
      '.portee-chiffres .occ-puce-filtre .x { font-size: 15px; line-height: 1; } .portee-chiffres .occ-puce-filtre:hover { border-color: var(--vert-fonce); }',
      '#occ-plus.actif { border-color: var(--vert-fonce); color: var(--vert-fonce); }',
      '.occ-mode { display: flex; }',
      '.occ-mode button { flex: 1 1 0; }',
      '.occ-mod-liste { max-height: 320px; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; margin: 0 -4px; padding: 0 4px; }',
      '.occ-mod-marque { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--encre-3); margin: 8px 0 2px; }',
      '.occ-mod { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 6px; cursor: pointer; font-size: 13px; }',
      '.occ-mod:hover { background: var(--fond); }',
      '.occ-mod span { flex: 1 1 auto; }',
      '.occ-mod b { font-weight: 600; color: var(--encre-3); font-variant-numeric: tabular-nums; }',
      '.occ-mod.coche span { font-weight: 600; }',
      '.occ-mod-pied { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }',
      '.occ-prov textarea { width: 100%; resize: vertical; }',
      '.occ-kpis .kpi.pos .valeur { color: var(--vert-fonce); }',
      '.occ-sources { display: grid; gap: 14px; }',
      '.occ-source p { margin: 4px 0 8px; color: var(--encre-2); }',
      '.occ-src-etat { margin-top: 6px; }',
      '.occ-liste { background: var(--carte, #fff); border: 1px solid var(--trait); border-radius: 12px; overflow: hidden; }',
      '.occ-rangee { display: grid; grid-template-columns: minmax(230px, 2.2fr) minmax(220px, 2fr) 130px 160px 140px 140px; gap: 10px; padding: 10px 14px; border-top: 1px solid var(--trait); align-items: start; font-size: 13.5px; }',
      '.occ-etat { margin: 2px 0 0; color: var(--encre-3); font-size: 13px; }',
      '.occ-src { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0 12px; }', '.occ-src[hidden] { display: none; }', '.occ-onglet[data-onglet="sources"] { margin-left: auto; align-items: center; } .occ-onglet[data-onglet="sources"] .pt { margin-right: 2px; }', '.occ-pan[hidden] { display: none; }',
      '.occ-src-l { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--encre-3); margin-right: 2px; }',
      '.occ-src-puce { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--trait); background: var(--carte, #fff); border-radius: 999px; padding: 3px 10px; font: inherit; font-size: 12.5px; cursor: pointer; color: var(--encre-2); }',
      '.occ-src-puce:hover { border-color: var(--encre-4); } .occ-src-puce .n { font-weight: 600; color: var(--encre-1); } .occ-src-puce .t { color: var(--encre-3); }',
      '.occ-page .pt, .occ-src-modale .pt { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--encre-4); flex: 0 0 auto; }',
      '.occ-src-puce.vert .pt, .occ-src-modale .pt.vert { background: var(--vert); } .occ-src-puce.ambre .pt, .occ-src-modale .pt.ambre { background: #D97706; } .occ-src-puce.rouge .pt, .occ-src-modale .pt.rouge { background: var(--rouge); } .occ-src-puce.bleu .pt, .occ-src-modale .pt.bleu { background: var(--bleu); }',
      '.occ-src-puce.rouge { border-color: #FCA5A5; } .occ-src-puce.rouge .t { color: var(--rouge); }',
      '.occ-onglets { display: flex; gap: 4px; border-bottom: 1px solid var(--trait); margin: 4px 0 14px; overflow-x: auto; }',
      '.occ-onglet { display: inline-flex; align-items: baseline; gap: 8px; border: 0; background: none; font: inherit; font-size: 15px; font-weight: 600; color: var(--encre-3); padding: 10px 14px 9px; border-bottom: 3px solid transparent; margin-bottom: -1px; cursor: pointer; white-space: nowrap; }',
      '.occ-onglet b { font-size: 12px; font-weight: 600; color: var(--encre-3); background: var(--fond); border-radius: 999px; padding: 1px 8px; }',
      '.occ-onglet.actif { color: var(--encre-1); border-bottom-color: var(--vert); } .occ-onglet.actif b { background: var(--vert-clair); color: var(--vert-fonce); }',
      '.occ-src-modale { display: grid; gap: 12px; } .occ-src-bloc { border: 1px solid var(--trait); border-radius: 10px; padding: 10px 12px; } .occ-src-bloc.focus { border-color: var(--vert); box-shadow: 0 0 0 3px var(--vert-clair); }',
      '.occ-src-tete { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .occ-src-tete .doux { font-size: 12.5px; color: var(--encre-3); } .occ-src-etat { margin-left: auto; font-size: 12.5px; color: var(--encre-3); } .occ-src-etat.rouge { color: var(--rouge); }',
      '.occ-src-lignes { display: grid; gap: 3px; margin-top: 6px; font-size: 13px; color: var(--encre-2); }',
      '.occ-couv-grille { display: grid; gap: 4px; margin: 4px 0; } .occ-couv { display: grid; grid-template-columns: 100px 110px 190px 1fr; gap: 10px; align-items: center; font-size: 12.5px; } .occ-couv .m { font-weight: 600; } .occ-couv .btn { justify-self: start; }',
      '@media (max-width: 640px) { .occ-src { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 4px; } .occ-src-l { display: none; } .occ-src-puce { flex: 0 0 auto; } .occ-couv { grid-template-columns: 90px 1fr; } .occ-couv .t, .occ-couv .btn { grid-column: 1 / -1; } }',
      '.barre-couv { height: 6px; border-radius: 3px; background: var(--fond); overflow: hidden; } .barre-couv span { display: block; height: 100%; background: var(--vert); }',
      '.occ-couverture:empty { display: none; } .occ-couverture { margin: -6px 0 12px; }',
      '.occ-det b { font-size: 14px; }',
      '.occ-rangee.occ-tete { border-top: 0; background: var(--fond); font-size: 12px; font-weight: 600; color: var(--encre-3); text-transform: uppercase; letter-spacing: .04em; }',
      '.occ-rangee.opp { box-shadow: inset 3px 0 0 var(--vert); }',
      '.occ-rangee.ecartee { opacity: .6; }',
      '.occ-veh { display: flex; gap: 10px; align-items: flex-start; min-width: 0; }',
      '.occ-veh .nom { font-weight: 600; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }',
      '.occ-veh .vin { font-family: var(--mono, ui-monospace, monospace); font-size: 12px; color: var(--encre-3); }',
      '.occ-rangee b.pos { color: var(--vert-fonce); } .occ-rangee b.neg { color: var(--rouge); } .occ-rangee b.opp { background: var(--vert-clair); padding: 0 4px; border-radius: 4px; }',
      '.occ-prix b { font-size: 15px; }',
      '.occ-act { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }',
      '.occ-rangee.ouvrable { cursor: pointer; } .occ-rangee.ouvrable:hover { background: var(--fond); } .occ-rangee.ouvrable:focus-visible { outline: 2px solid var(--vert); outline-offset: -2px; }',
      '.occ-page .puce.us { background: var(--bleu-bg); color: var(--bleu); } .occ-page .mini.occ-us-mieux { font-weight: 600; }',
      '.occ-fiche { display: flex; flex-direction: column; gap: 16px; }',
      '.occ-fiche-tete { display: flex; gap: 14px; align-items: flex-start; }',
      '.occ-fiche-photo { width: 168px; height: 112px; object-fit: cover; border-radius: var(--rayon-s); flex: 0 0 auto; background: var(--fond); }',
      '.occ-fiche-id { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: 14px; }',
      '.occ-fiche-puces { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.occ-fiche-vin { border: 0; background: none; padding: 0; font: 12px var(--mono); color: var(--bleu); cursor: pointer; text-decoration: underline dotted; }',
      '.occ-fiche-bloc h4 { margin: 0 0 8px; font-size: 14px; }',
      '.occ-fiche-calc { width: 100%; border-collapse: collapse; font-size: 13.5px; }',
      '.occ-fiche-calc th { text-align: left; font-weight: 400; color: var(--encre-2); padding: 5px 10px 5px 0; }',
      '.occ-fiche-calc td { text-align: right; padding: 5px 0; white-space: nowrap; font-variant-numeric: tabular-nums; }',
      '.occ-fiche-calc tr + tr { border-top: 1px solid var(--trait); }',
      '.occ-fiche-calc tr.total th, .occ-fiche-calc tr.total td { font-weight: 700; color: var(--encre); }',
      '.occ-fiche-calc td.pos, .occ-us-col .v.pos { color: var(--vert-fonce); } .occ-fiche-calc td.neg, .occ-us-col .v.neg { color: var(--rouge); }',
      '.occ-fiche-us { border: 1px solid var(--bleu-bord); border-radius: var(--rayon); padding: 12px 14px; background: var(--bleu-bg); }',
      '.occ-us-saisie { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; margin-bottom: 10px; }',
      '.occ-us-saisie label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--encre-3); }',
      '.occ-us-saisie .occ-us-mmr { width: 150px; }',
      '.occ-us-chaine { font-size: 12.5px; color: var(--encre-2); margin-bottom: 8px; }',
      '.occ-us-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }',
      '.occ-us-col { background: var(--carte); border: 1px solid var(--trait); border-radius: var(--rayon-s); padding: 8px 10px; }',
      '.occ-us-col.mieux { border-color: var(--vert); box-shadow: inset 0 0 0 1px var(--vert); }',
      '.occ-us-col .t { font-size: 12px; color: var(--encre-3); } .occ-us-col .v { font-size: 18px; font-weight: 700; }',
      '.occ-us-verdict { margin-top: 8px; font-weight: 600; font-size: 13.5px; } .occ-us-verdict.bleu { color: var(--bleu); } .occ-us-verdict.vert { color: var(--vert-fonce); } .occ-us-verdict.ambre { color: var(--ambre); }',
      '.occ-us-marche-res { margin-top: 8px; padding: 8px 10px; border-radius: var(--rayon-s); background: var(--carte); border: 1px solid var(--trait); font-size: 13px; }',
      '.occ-us-marche-res.alerte { background: var(--rouge-bg); border-color: var(--rouge-bord); } .occ-us-marche-res.ok { border-color: var(--vert); }',
      '@media (max-width: 640px) { .occ-fiche-tete { flex-direction: column; } .occ-fiche-photo { width: 100%; height: 180px; } .occ-us-cols { grid-template-columns: 1fr; } }',
      '.occ-evol.baisse { color: var(--vert-fonce); font-weight: 600; } .occ-evol.hausse { color: var(--ambre); font-weight: 600; }',
      '.occ-pg { border: 1px solid var(--bleu-bord, #BFD4EE); border-radius: 10px; padding: 8px 10px 6px; display: flex; flex-direction: column; gap: 6px; background: var(--carte); }',
      '.occ-pg-tete { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .occ-pg-titre { font-size: 14px; font-weight: 700; color: var(--encre); }',
      '.occ-pg-graphe { display: flex; gap: 8px; } .occ-pg-axe-y { position: relative; width: 72px; flex: 0 0 72px; height: 64px; } .occ-pg-axe-y span { position: absolute; right: 0; transform: translateY(-50%); font-size: 12px; color: var(--encre-3); font-variant-numeric: tabular-nums; white-space: nowrap; }',
      '.occ-pg-cadre { flex: 1 1 auto; min-width: 0; } .occ-pg-plot { position: relative; height: 64px; margin: 0 8px; }',
      '.occ-pg-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; } .occ-pg-svg .grille { stroke: var(--trait, #E5E7EB); stroke-width: 1; vector-effect: non-scaling-stroke; } .occ-pg-svg .trace { fill: none; stroke: var(--bleu); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }',
      '.occ-pg-zone { position: absolute; inset: 0; } .occ-pg-pt { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; display: flex; align-items: center; justify-content: center; cursor: default; outline-offset: 2px; }',
      '.occ-pg-pt span { width: 8px; height: 8px; border-radius: 50%; background: var(--bleu); box-shadow: 0 0 0 2px var(--carte); } .occ-pg-pt.bout span { width: 10px; height: 10px; }',
      '.occ-pg-axe-x { display: flex; justify-content: space-between; font-size: 12px; color: var(--encre-3); margin-top: 2px; }',
      '.occ-pg-stats { display: flex; flex-wrap: wrap; gap: 2px 14px; border-top: 1px solid var(--trait, #E5E7EB); padding-top: 5px; } .occ-pg-stat { display: flex; align-items: baseline; gap: 5px; font-size: 13px; }',
      '.occ-pg-stat .l { font-size: 12px; color: var(--encre-3); } .occ-pg-stat .v { font-weight: 700; font-variant-numeric: tabular-nums; } .occ-pg-stat.baisse .v { color: var(--vert-fonce); } .occ-pg-stat.hausse .v { color: var(--ambre); }',
      '.occ-pg-hist { line-height: 1.5; }',
      '.occ-note { grid-column: 1 / -1; font-size: 12.5px; color: var(--encre-2); background: var(--fond); border-radius: 6px; padding: 4px 8px; }',
      '.occ-page .puce.nouv { background: var(--bleu-bg, #E6F0FB); color: var(--bleu); }',
      '.occ-page .puce.mh { background: #FFF4E5; color: #8A4B00; } .occ-page .puce.gmf { background: #EEF2FF; color: #3730A3; } .occ-page .puce.mc { background: var(--fond); color: var(--encre-2); }',
      '.occ-page .puce.part { background: #FCE7F3; color: #9D174D; } .occ-page .puce.site { background: #E0F2FE; color: #075985; }',
      '.occ-prix .puce { display: inline-block; margin-top: 4px; } .occ-page .puce.cg-great { background: #D1FAE5; color: #065F46; } .occ-page .puce.cg-good { background: var(--vert-clair); color: var(--vert-fonce); }',
      '.occ-page .puce.cg-fair { background: var(--fond); color: var(--encre-2); } .occ-page .puce.cg-high { background: #FEF3C7; color: var(--ambre); } .occ-page .puce.cg-over { background: #FEE2E2; color: #991B1B; }',
      '.occ-apify-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 8px; } .occ-apify-sites { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 6px; }',
      '.occ-page .puce.st-suivie { background: var(--vert-clair); color: var(--vert-fonce); } .occ-page .puce.st-ecartee { background: var(--fond); color: var(--encre-3); } .occ-page .puce.st-achetee { background: #FEF3C7; color: var(--ambre); }',
      '.occ-plus { margin: 10px 14px; }',
      '.occ-page .puce.suspect { display: inline-block; margin-top: 4px; background: #FEF3C7; color: var(--ambre); }',
      '.occ-reglages { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px 14px; }',
      '.occ-reglages label, .occ-prov { display: grid; gap: 4px; font-size: 12.5px; color: var(--encre-2); } .occ-prov { margin-top: 12px; }',
      '@media (max-width: 1100px) { .occ-rangee { grid-template-columns: 1fr 1fr; } .occ-rangee.occ-tete { display: none; } .occ-act { justify-content: flex-start; } }',
      '@media (max-width: 640px) { .occ-rangee > .occ-veh { grid-column: 1 / -1; } }'
    ].join('\n');
    document.head.appendChild(s);
  }
})();
