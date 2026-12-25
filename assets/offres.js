/* =========================================================================
   Section « Vente » : offres reçues (négociation, contrat),
   véhicules en vente (vitrine), acheteurs externes, leads.
   Routes serveur : offresRecues, offreAction (accepter | contre | refuser |
   annuler | lien | km | signer | exportation), contratPdf, vitrineListe, publierVehicule,
   regenererCleVitrine, acheteursExternes, acheteurExterneInviter, leadListe.
   Signature électronique (7 oct.) : l'acheteur signe sur sa page ; le
   directeur contresigne ici (« Signer le contrat », tablette AMX.tablette).
   15 oct. (Maxime) : « une coche à cocher si la vente est pour exportation
   US ou France, et éliminer la possibilité de facturer avec les taxes » →
   bloc « Vente pour exportation » dans le panneau d'une offre (offreAction
   op=exportation, colonne AC) ; un acheteur des États-Unis ou de France l'est
   d'office. Le panneau montre les numéros de l'acheteur selon son pays.
   14 oct. (Maxime) : « un véhicule disponible à la vente doit pouvoir être
   envoyé à un acheteur inscrit, par texto et par courriel » → AMX.offres
   .envoyerAcheteurs(vin) (modale : acheteurs inscrits, courriel / texto,
   message ; publie dans la vitrine si besoin ; action acheteurEnvoyerVehicule),
   appelée depuis le panneau d'inventaire, « En vente » et la fiche d'un
   acheteur. Inscription par pays (CA / US / FR) : l'invitation porte le pays,
   la fiche montre les numéros du pays (SIRET, TVA, APE, EORI… / EIN, licence).
   ========================================================================= */
(function () {
  'use strict';
  var h = AMX.h, esc = AMX.esc, I = AMX.icones;

  var cache = { offres: null, vente: null, cle: '', acheteurs: null, concessions: null };

  AMX.section('offres', {
    titre: 'Vente', icone: 'offres', ordre: 20,
    visible: function () { return AMX.perm('changerStatut') || AMX.perm('voirResultats'); },
    onglets: [
      { id: 'recues', titre: 'Offres reçues', compteur: function () { return cache.offres ? cache.offres.filter(function (o) { return o.statut === 'nouvelle'; }).length : ''; } },
      { id: 'vente', titre: 'En vente', compteur: function () { return cache.vente ? cache.vente.length : ''; } },
      { id: 'acheteurs', titre: 'Acheteurs', compteur: function () { return cache.acheteurs ? cache.acheteurs.length : ''; } },
      { id: 'leads', titre: 'Leads', compteur: function () { return (AMX.leads && AMX.leads.compteur) ? AMX.leads.compteur() : ''; } }
    ],
    monter: function (conteneur, ctx) { return new Offres(conteneur, ctx); }
  });

  function Offres(conteneur, ctx) {
    this.conteneur = conteneur; this.onglet = ''; this.sous = null;
    this.naviguer(ctx);
  }
  Offres.prototype.naviguer = function (ctx) {
    if (ctx.onglet !== this.onglet) {
      if (this.sous && this.sous.demonter) { try { this.sous.demonter(); } catch (e) {} }
      AMX.vider(this.conteneur);
      this.onglet = ctx.onglet;
      if (ctx.onglet === 'leads') this.sous = (AMX.leads && AMX.leads.monter) ? AMX.leads.monter(this.conteneur, ctx) : (this.conteneur.appendChild(h('div.page', [h('div.vide', 'Module des leads introuvable.')])), {});
      else if (ctx.onglet === 'vente') this.sous = new EnVente(this.conteneur, ctx);
      else if (ctx.onglet === 'acheteurs') this.sous = new Acheteurs(this.conteneur, ctx);
      else this.sous = new Recues(this.conteneur, ctx);
    } else if (this.sous && this.sous.naviguer) this.sous.naviguer(ctx);
  };
  Offres.prototype.demonter = function () { if (this.sous && this.sous.demonter) this.sous.demonter(); };

  /* ------------------------------ Partagé ------------------------------ */
  function vignetteVin(vin, aPhotos, marqueVehicule) {
    // Logo du constructeur en attendant (ou à défaut de) la photo.
    var el = h('div.vignette', [AMX.logoMarque(marqueVehicule)]);
    if (aPhotos !== false && AMX.photosDe) AMX.photosDe(vin).then(function (p) {
      if (!(p && p.length)) return;
      var img = h('img', { src: AMX.vignetteDrive(p[0].url, 200), alt: '', loading: 'lazy' });
      img.addEventListener('error', function () { AMX.vider(el).appendChild(AMX.logoMarque(marqueVehicule)); });
      AMX.vider(el).appendChild(img);
    });
    return el;
  }
  function vehiculeDe(vin) { return AMX.inventaire.parVin(vin) || {}; }
  function marque(modele) { return String(modele || '').trim().split(' ')[0].toUpperCase(); }
  function lienPublic(cle, vin) { return AMX.SITE + 'vitrine/vehicle.html?k=' + encodeURIComponent(cle) + '&vin=' + encodeURIComponent(vin); }
  function nomConcession(id) { return AMX.CONCESSIONS[String(id || '').toLowerCase()] || id || '—'; }
  var PAYS = { CA: 'Canada', US: 'États-Unis', FR: 'France' };
  /* 15 oct. : destinations d'exportation (colonne AC des offres) — sans taxes canadiennes. */
  var EXPORTATIONS = { US: 'États-Unis', FR: 'France', XX: 'Autre pays' };
  // 5 nov. : marchés du portail des acheteurs (colonne L de la feuille Vitrine) — l'acheteur ne voit que son pays.
  var MARCHES = [['FR', 'France'], ['US', 'É.-U.'], ['CA', 'Canada']];
  function marchesDe(p) { var m = (p && Array.isArray(p.marches) && p.marches.length) ? p.marches : ['CA']; return MARCHES.filter(function (x) { return m.indexOf(x[0]) >= 0; }); }
  function libelleMarches(p) { return marchesDe(p).map(function (x) { return x[1]; }).join(' · '); }
  var URL_PORTAIL = AMX.SITE + 'vitrine/portail.html';
  // État du portail d'une fiche d'acheteur : approuve | suspendu | attente (inscrit pas encore approuvé) | '' (pas inscrit).
  function etatPortail(a) { if (a.portail === 'approuve') return 'approuve'; if (a.portail === 'suspendu') return 'suspendu'; return a.statut === 'inscrit' ? 'attente' : ''; }
  var ETATS_PORTAIL = { approuve: { libelle: 'Portail ouvert', classe: 'ok' }, suspendu: { libelle: 'Portail suspendu', classe: 'alerte' }, attente: { libelle: 'Portail à approuver', classe: 'attention' } };
  function exportationTexte(code) { return code ? 'Vente pour exportation — ' + (EXPORTATIONS[code] || code) + ' · sans taxes canadiennes' : ''; }
  function paysDe(a) { var c = String((a && a.paysCode) || '').toUpperCase(); if (PAYS[c]) return c; var p = String((a && a.pays) || '').toLowerCase(); if (/états-unis|etats-unis|united states/.test(p)) return 'US'; if (/france/.test(p)) return 'FR'; if (/canada/.test(p)) return 'CA'; return ''; }
  function paysNom(a) { var c = paysDe(a); return c ? PAYS[c] : (a && a.pays) || ''; }
  function numerosDe(a) {
    var c = paysDe(a), l = [];
    if (c === 'FR') { l.push(['SIRET', a.siret], ['TVA intracommunautaire', a.tvaIntra], ['APE / NAF', a.ape], ['EORI', a.eori], ['RCS', a.rcs], ['RNE', a.rne]); }
    else if (c === 'US') { l.push(['EIN', a.ein], ['Licence de concessionnaire', (a.noConcessionnaire || '') + (a.licenceEtat ? ' (' + a.licenceEtat + ')' : '')], ['Certificat de revente', a.certificatRevente]); }
    else { l.push(['Permis de commerçant', a.noConcessionnaire], ['No entreprise / NEQ', a.noEntreprise], ['TPS / TVH', a.tps], ['TVQ', a.tvq]); }
    return l;
  }
  function telephoneTexto(a) {
    var s = String((a && a.telephone) || '').trim(); if (!s) return '';
    var d = s.replace(/[^0-9]/g, ''), plus = s.charAt(0) === '+' || s.indexOf('00') === 0; if (s.indexOf('00') === 0) d = d.slice(2);
    if (plus) return d.length >= 8 && d.length <= 15 ? '+' + d : '';
    if (paysDe(a) === 'FR') return d.length === 10 && d.charAt(0) === '0' ? '+33' + d.slice(1) : (d.length === 11 && d.indexOf('33') === 0 ? '+' + d : '');
    return d.length === 10 ? '+1' + d : (d.length === 11 && d.charAt(0) === '1' ? '+' + d : '');
  }
  function chargerAcheteurs(force) {
    if (cache.acheteurs && !force) return Promise.resolve(cache.acheteurs);
    return AMX.get({ acheteursExternes: 1 }).then(function (d) { AMX.verifier(d, 'Impossible de lire les acheteurs'); cache.acheteurs = d.acheteurs || []; return cache.acheteurs; });
  }
  function chargerVente(force) {
    if (cache.vente && !force) return Promise.resolve(cache.vente);
    return AMX.get({ vitrineListe: 1 }).then(function (d) { AMX.verifier(d, 'Impossible de lire la vitrine'); cache.vente = d.vehicules || []; cache.cle = d.cle || cache.cle; return cache.vente; });
  }

  /* ---------------- Plusieurs véhicules d'un coup (16 nov.) ----------------
     Maxime : « il faut une boîte qu'on peut mettre un crochet pour enlever ou ajouter plusieurs unités ».
     - AMX.offres.mettreEnVenteLot(vins) : une case par véhicule (cochée pour ceux qu'on a sélectionnés dans Occasion ;
       sinon toute l'inventaire disponible, rien de coché), le prix de chacun, les pays du portail ; puis un
       publierVehicule par véhicule, l'un après l'autre (même geste que « Mettre en vente »).
     - AMX.offres.retirerLot(liste) / changerPaysLot(liste) : depuis En vente › Sélectionner. */
  AMX.offres = AMX.offres || {};
  var STATUTS_PARTIS_VENTE = ['arrive', 'comptabilise', 'transit', 'manheimpa'];
  function lireVitrine() {
    if (cache.vente) return Promise.resolve(cache.vente);
    return AMX.get({ vitrineListe: 1 }).then(function (d) { d = AMX.verifier(d, 'Impossible de lire la vitrine'); cache.vente = d.vehicules || []; cache.cle = d.cle || cache.cle; return cache.vente; }).catch(function () { return []; });
  }
  /* Envoie les publications une à une ; `progres(i, n)` à chaque fin ; résout { faits, erreurs: [{ vin, erreur }] }. */
  var nLots = 0;
  function publierSuite(corpsListe, progres) {
    var faits = 0, erreurs = [], i = 0, tk = AMX.taches.lancer('vitrineLot' + (++nLots), { titre: 'Vitrine — mise à jour des véhicules', total: corpsListe.length, page: '' });
    function suivant() {
      if (i >= corpsListe.length) { AMX.taches.finir(tk); return Promise.resolve({ faits: faits, erreurs: erreurs }); }
      var c = corpsListe[i++];
      return AMX.post(Object.assign({ action: 'publierVehicule' }, c), { delai: 60000 }).then(function (d) {
        AMX.verifier(d, 'Publication impossible'); if (d.cle) cache.cle = d.cle; faits++;
      }).catch(function (e) { erreurs.push({ vin: c.vin, erreur: AMX.erreurTexte(e) }); }).then(function () { tk.faits = i; AMX.taches.maj(tk); if (progres) progres(i, corpsListe.length); return suivant(); });
    }
    return suivant();
  }
  function casesPays(depart) {
    var cases = {};
    var el = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px 18px' } }, MARCHES.map(function (m) {
      var c = h('input', { type: 'checkbox', checked: (depart || ['CA']).indexOf(m[0]) >= 0 });
      cases[m[0]] = c;
      return h('label.case', [c, h('span', { text: m[0] === 'US' ? 'États-Unis' : m[1] })]);
    }));
    return { el: el, valeur: function () { return MARCHES.map(function (m) { return m[0]; }).filter(function (k) { return cases[k].checked; }); } };
  }
  function bilanLot(res, verbe) {
    if (!res.erreurs.length) { AMX.toast(res.faits + ' véhicule' + (res.faits > 1 ? 's' : '') + ' ' + verbe, 'ok'); return; }
    AMX.modale({ titre: res.faits + ' fait' + (res.faits > 1 ? 's' : '') + ', ' + res.erreurs.length + ' en erreur', corps: h('div', res.erreurs.map(function (e) {
      var v = vehiculeDe(e.vin); return h('p', { style: { margin: '0 0 6px' } }, [h('b', { text: (v.modele || e.vin) + (v.stock ? ' · ' + v.stock : '') }), ' — ' + e.erreur]);
    })), boutons: [{ texte: 'Fermer', classe: 'primaire' }] });
  }
  function injecterCssLot() {
    if (document.getElementById('css-vente-lot')) return;
    var st = document.createElement('style'); st.id = 'css-vente-lot';
    st.textContent = '.vente-lot-voile .modale.large { width: min(980px, 96vw); }\n' +
      '.vente-lot-outils { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }\n' +
      '.vente-lot-outils .saisie { flex: 1 1 220px; }\n' +
      '.vente-lot-liste { max-height: min(52vh, 560px); overflow: auto; border: 1px solid var(--ligne); border-radius: 10px; }\n' +
      '.vente-lot-ligne { display: grid; grid-template-columns: 28px minmax(0, 1fr) 140px; gap: 10px; align-items: center; padding: 8px 12px; border-bottom: 1px solid var(--ligne); cursor: pointer; }\n' +
      '.vente-lot-ligne:last-child { border-bottom: 0; }\n' +
      '.vente-lot-ligne.cochee { background: var(--vert-clair); }\n' +
      '.vente-lot-ligne.deja { opacity: .6; cursor: default; }\n' +
      '.vente-lot-ligne input[type=checkbox] { width: 20px; height: 20px; accent-color: var(--vert); }\n' +
      '.vente-lot-ligne .t { font-weight: 600; }\n' +
      '.vente-lot-ligne .s { font-size: 13px; color: var(--encre-3); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }\n' +
      '.vente-lot-ligne .saisie { height: 34px; }\n' +
      '.vente-lot-progres { margin-top: 10px; font-weight: 600; color: var(--vert-fonce); }\n' +
      '@media (max-width: 640px) { .vente-lot-ligne { grid-template-columns: 28px minmax(0, 1fr); } .vente-lot-ligne .prix { grid-column: 2; } }';
    document.head.appendChild(st);
  }
  AMX.offres.mettreEnVenteLot = function (vinsDepart, o) {
    o = o || {};
    if (!AMX.perm('changerStatut')) { AMX.toast('Mettre en vente : réservé aux comptes qui peuvent changer les statuts.', 'attention'); return Promise.resolve(false); }
    injecterCssLot();
    var depart = (vinsDepart || []).map(function (v) { return String(v || '').trim().toUpperCase(); }).filter(Boolean);
    return Promise.all([AMX.inventaire.tout().catch(function () { return []; }), lireVitrine()]).then(function (r) {
      var tout = r[0] || [], enVente = {};
      (r[1] || []).forEach(function (p) { enVente[String(p.vin || '').toUpperCase()] = p; });
      var vus = {}, cands = [];
      tout.forEach(function (v) {
        var vin = String(v.vin || '').toUpperCase();
        if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || vus[vin]) return;
        if (depart.length ? depart.indexOf(vin) < 0 : STATUTS_PARTIS_VENTE.indexOf(v.statut) >= 0) return;
        vus[vin] = 1; cands.push(v);
      });
      depart.forEach(function (vin) { if (!vus[vin] && /^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) { vus[vin] = 1; cands.push({ vin: vin }); } });
      var cie = AMX.compagnieChoisie ? AMX.compagnieChoisie('inventaire') : '';
      var etat = {}; cands.forEach(function (v) { var vin = String(v.vin).toUpperCase(); etat[vin] = { coche: depart.length > 0 && !enVente[vin], prix: '' }; });
      var filtre = { q: '', registre: depart.length ? '' : 'DETAIL' };
      var elListe = h('div.vente-lot-liste'), elCompte = h('span.doux'), progres = h('div.vente-lot-progres');
      var rech = h('input.saisie', { type: 'search', placeholder: 'Modèle, NIV, # stock', oninput: AMX.debounce(function (e) { filtre.q = e.target.value; dessiner(); }, 120) });
      var selReg = h('select.saisie', { style: { flex: '0 0 auto', width: 'auto' }, onchange: function (e) { filtre.registre = e.target.value; dessiner(); } }, [['', 'Tous les registres'], ['DETAIL', 'Detail'], ['CAN', 'Canada'], ['US', 'É.-U.']].map(function (x) { return h('option', { value: x[0], text: x[1], selected: x[0] === filtre.registre }); }));
      function visibles() {
        return cands.filter(function (v) {
          if (!depart.length && cie && String(v.compagnie || '').toUpperCase() !== cie) return false;
          if (filtre.registre && v._feuille && v._feuille !== filtre.registre) return false;
          return !filtre.q || AMX.correspond([v.vin, v.modele, v.stock, v.compagnie], filtre.q);
        });
      }
      function nbCoches() { return Object.keys(etat).filter(function (k) { return etat[k].coche; }).length; }
      function majCompte() { var n = nbCoches(); elCompte.textContent = n + ' coché' + (n > 1 ? 's' : ''); var b = document.querySelector('.vente-lot-voile .modale-pied .primaire'); if (b) b.textContent = 'Mettre en vente' + (n ? ' (' + n + ')' : ''); }
      var btnTout = h('button.btn.petit', { type: 'button', text: 'Tout cocher', onclick: function () {
        var l = visibles().filter(function (v) { return !enVente[String(v.vin).toUpperCase()]; });
        var tous = l.length && l.every(function (v) { return etat[String(v.vin).toUpperCase()].coche; });
        l.forEach(function (v) { etat[String(v.vin).toUpperCase()].coche = !tous; }); dessiner();
      } });
      function dessiner() {
        AMX.vider(elListe);
        var l = visibles();
        if (!l.length) { elListe.appendChild(h('div.vide', { style: { padding: '24px' } }, [h('div', 'Aucun véhicule ne correspond.')])); majCompte(); return; }
        l.slice(0, 300).forEach(function (v) {
          var vin = String(v.vin).toUpperCase(), e = etat[vin], deja = enVente[vin];
          var c = h('input', { type: 'checkbox', checked: !!e.coche, disabled: !!deja, 'aria-label': 'Choisir ' + (v.modele || vin) });
          var prix = h('input.saisie.prix', { type: 'number', step: '100', min: '0', placeholder: 'Prix (vide = sur demande)', value: e.prix, disabled: !!deja,
            oninput: function () { e.prix = prix.value; if (prix.value && !e.coche) { e.coche = true; c.checked = true; ligne.classList.add('cochee'); majCompte(); } },
            onclick: function (ev) { ev.stopPropagation(); } });
          var st = v.statut ? AMX.statut(v.statut, v._feuille) : null;
          var ligne = h('label.vente-lot-ligne' + (e.coche ? '.cochee' : '') + (deja ? '.deja' : ''), [c,
            h('div', { style: { minWidth: 0 } }, [h('div.t', { text: v.modele || vin }), h('div.s', [h('span.vin', { text: vin }), v.stock ? h('span.puce.mono', { text: v.stock }) : null, v._feuille ? h('span.puce', { text: AMX.inventaire.nomFeuille(v._feuille) }) : null, v.compagnie ? h('span.puce', { text: v.compagnie }) : null, st ? h('span.badge.' + st.couleur, { text: st.libelle }) : null, deja ? h('span.puce.ok', { text: 'Déjà en vente' }) : null])]),
            deja ? h('div.doux', { text: AMX.montant(deja.prix) > 0 ? AMX.fmtArgent(deja.prix) : 'Sur demande' }) : prix]);
          c.addEventListener('change', function () { e.coche = c.checked; ligne.classList.toggle('cochee', c.checked); majCompte(); });
          elListe.appendChild(ligne);
        });
        if (l.length > 300) elListe.appendChild(h('div.doux', { style: { padding: '8px 12px' }, text: (l.length - 300) + ' autres : précisez la recherche.' }));
        majCompte();
      }
      var pays = casesPays(['CA']);
      var corps = h('div', [
        h('p.doux', { style: { margin: '0 0 10px' }, text: depart.length ? 'Les véhicules sélectionnés sont cochés. Décochez ceux à laisser de côté et inscrivez le prix demandé de chacun.' : 'Cochez les véhicules à mettre en vente et inscrivez le prix demandé de chacun (vide = prix sur demande).' }),
        h('div.vente-lot-outils', [rech, depart.length ? null : selReg, btnTout, elCompte]),
        elListe,
        h('div.champ', { style: { marginTop: '12px' } }, [h('label', 'Portail des acheteurs — pays qui voient ces véhicules'), pays.el]),
        progres
      ]);
      var enCours = false;
      AMX.modale({ titre: 'Mettre plusieurs véhicules en vente', large: true, classe: 'vente-lot-voile', corps: corps, proteger: false, boutons: [
        { texte: 'Annuler' },
        { texte: 'Mettre en vente', classe: 'primaire', action: function (fermer) {
          if (enCours) return false;
          var marches = pays.valeur();
          if (!marches.length) { AMX.toast('Cochez au moins un pays.', 'attention'); return false; }
          var liste = Object.keys(etat).filter(function (k) { return etat[k].coche && !enVente[k]; }).map(function (k) { return { vin: k, publie: true, prix: String(etat[k].prix || '').trim(), description: '', marches: marches }; });
          if (!liste.length) { AMX.toast('Cochez au moins un véhicule.', 'attention'); return false; }
          enCours = true;
          var pied = document.querySelectorAll('.vente-lot-voile .modale-pied button'); pied.forEach(function (b) { b.disabled = true; });
          progres.textContent = 'Mise en vente… 0 / ' + liste.length;
          publierSuite(liste, function (i, n) { progres.textContent = 'Mise en vente… ' + i + ' / ' + n; }).then(function (res) {
            cache.vente = null; fermer(); bilanLot(res, 'mis en vente');
            if (o.apres) o.apres(res);
          });
          return false;
        } }
      ] });
      dessiner();
      return true;
    });
  };
  AMX.offres.retirerLot = function (liste, o) {
    o = o || {};
    if (!liste.length) return Promise.resolve(false);
    var un = liste.length === 1;
    return AMX.confirmer('Retirer ' + liste.length + ' véhicule' + (un ? '' : 's') + ' de la vente', (un ? 'Il ne sera plus visible' : 'Ils ne seront plus visibles') + ' sur la vitrine ni dans le portail des acheteurs ; les liens déjà envoyés afficheront « véhicule retiré ».', { danger: true, ok: 'Retirer' }).then(function (ok) {
      if (!ok) return false;
      AMX.toast('Retrait de ' + liste.length + ' véhicule' + (liste.length > 1 ? 's' : '') + '…', 'info');
      return publierSuite(liste.map(function (p) { return { vin: p.vin, publie: false, prix: p.prix, description: p.description }; })).then(function (res) { cache.vente = null; bilanLot(res, 'retiré' + (res.faits > 1 ? 's' : '') + ' de la vente'); if (o.apres) o.apres(res); return true; });
    });
  };
  AMX.offres.changerPaysLot = function (liste, o) {
    o = o || {};
    if (!liste.length) return Promise.resolve(false);
    var pays = casesPays(marchesDe(liste[0]).map(function (x) { return x[0]; }));
    var enCours = false;
    AMX.modale({ titre: 'Pays du portail pour ' + liste.length + ' véhicule' + (liste.length > 1 ? 's' : ''), corps: h('div', [h('p.doux', { style: { margin: '0 0 10px' }, text: 'Les acheteurs approuvés de ces pays les voient dans leur portail. Le prix et la description ne changent pas.' }), pays.el]), boutons: [
      { texte: 'Annuler' },
      { texte: 'Enregistrer', classe: 'primaire', action: function (fermer) {
        if (enCours) return false;
        var marches = pays.valeur(); if (!marches.length) { AMX.toast('Cochez au moins un pays.', 'attention'); return false; }
        enCours = true; fermer();
        AMX.toast('Mise à jour de ' + liste.length + ' véhicule' + (liste.length > 1 ? 's' : '') + '…', 'info');
        publierSuite(liste.map(function (p) { return { vin: p.vin, publie: true, prix: p.prix, description: p.description, marches: marches }; })).then(function (res) { cache.vente = null; bilanLot(res, 'mis à jour'); if (o.apres) o.apres(res); });
        return false;
      } }
    ] });
    return Promise.resolve(true);
  };

  /* ---------------- Envoyer un véhicule à des acheteurs inscrits (14 oct.) ----------------
     Depuis le panneau d'inventaire, « En vente » ou la fiche d'un acheteur. Le serveur
     (acheteurEnvoyerVehicule) publie le véhicule dans la vitrine s'il ne l'est pas (prix demandé),
     puis envoie à chaque acheteur inscrit le lien de la page publique : courriel au nom de la
     concession qui vend, texto (Infobip) au numéro de la fiche (+1 / +33). */
  AMX.offres = AMX.offres || {};
  AMX.offres.envoyerAcheteurs = function (vin, opts) {
    opts = opts || {};
    vin = String(vin || '').trim().toUpperCase();
    if (!vin) { AMX.toast('Choisissez un véhicule.', 'attention'); return Promise.resolve(false); }
    if (!(AMX.perm('changerStatut') || AMX.perm('voirResultats'))) { AMX.toast('Envoi aux acheteurs non autorisé pour ce compte.', 'attention'); return Promise.resolve(false); }
    var v = vehiculeDe(vin);
    var titre = v.modele || vin;
    var corps = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [AMX.chargeur('Acheteurs inscrits')]);
    var modale = AMX.modale({ titre: 'Envoyer à un acheteur inscrit', corps: corps, boutons: [{ texte: 'Fermer' }] });
    return Promise.all([chargerAcheteurs(), chargerVente(), AMX.inventaire.tout().catch(function () { return []; })]).then(function (r) {
      var inscrits = (r[0] || []).filter(function (a) { return a.statut === 'inscrit'; });
      var pub = (r[1] || []).filter(function (p) { return p.vin === vin; })[0] || null;
      var choisis = {}; (opts.ids || []).forEach(function (id) { choisis[id] = true; });
      var recherche = '', elListe = h('div.liste.compacte', { style: { maxHeight: '320px', overflow: 'auto' } });
      var canalCourriel = h('input', { type: 'checkbox', checked: true }), canalTexto = h('input', { type: 'checkbox', checked: !!opts.texto });
      var message = h('textarea.saisie', { rows: '3', placeholder: 'Message facultatif ajouté au courriel et au texto (ex. disponible dès maintenant, inspection possible…)' });
      var prix = h('input.saisie', { type: 'number', step: '100', placeholder: 'Vide = prix sur demande', value: pub ? pub.prix : (v.prixVente || '') });
      var compte = h('span.compte');
      var rendreListe = function () {
        AMX.vider(elListe);
        var t = recherche.toLowerCase();
        var l = inscrits.filter(function (a) { return !t || [a.nomLegal, a.nomCommercial, a.signataire, a.courriel, a.ville, paysNom(a)].join(' ').toLowerCase().indexOf(t) >= 0; });
        if (!inscrits.length) elListe.appendChild(h('div.vide', [h('h3', 'Aucun acheteur inscrit'), h('div', 'Invitez d\'abord un acheteur (Vente › Acheteurs) : il remplit sa fiche, puis vous pouvez lui envoyer des véhicules.')]));
        else if (!l.length) elListe.appendChild(h('div.doux.petit', { style: { padding: '8px' }, text: 'Aucun acheteur ne correspond.' }));
        l.forEach(function (a) {
          var tel = telephoneTexto(a), c = paysDe(a);
          var case_ = h('input', { type: 'checkbox', checked: !!choisis[a.id], onchange: function (e) { if (e.target.checked) choisis[a.id] = true; else delete choisis[a.id]; majCompte(); } });
          elListe.appendChild(h('label.ligne', { style: { cursor: 'pointer', gap: '10px', alignItems: 'center' } }, [case_,
            h('div', { style: { minWidth: 0, flex: '1' } }, [h('div.titre', { text: a.nomLegal || a.signataire || a.courriel }), h('div.sous', [h('span.doux', { text: (a.signataire ? a.signataire + ' · ' : '') + a.courriel }), tel ? h('span.puce.texto', { text: 'Texto ' + tel }) : h('span.puce.attention', { text: 'Pas de numéro de texto' }), c ? h('span.puce', { text: PAYS[c] }) : null, a.langue === 'en' ? h('span.puce', { text: 'EN' }) : null])]),
            a.dernierEnvoiLe ? h('span.doux.petit', { text: 'Dernier envoi ' + AMX.fmtDate(a.dernierEnvoiLe) }) : null]));
        });
      };
      var majCompte = function () { var n = Object.keys(choisis).length; compte.textContent = n ? n + ' acheteur' + (n > 1 ? 's' : '') + ' choisi' + (n > 1 ? 's' : '') : 'Aucun acheteur choisi'; };
      var rech = h('div.recherche', [h('span', { html: I.recherche }), h('input.saisie', { type: 'search', placeholder: 'Nom, entreprise, courriel, ville, pays', oninput: AMX.debounce(function (e) { recherche = e.target.value; rendreListe(); }, 120) })]);
      AMX.vider(corps);
      corps.appendChild(h('div.alerte-bloc.info', [h('span', { html: I.voiture }), h('div', [h('b', { text: titre }), h('div.doux.petit', [h('span.vin', { text: vin }), v.stock ? ' · stock ' + v.stock : '', v.compagnie ? ' · ' + v.compagnie : '', pub ? ' · en vente' + (AMX.montant(pub.prix) > 0 ? ' à ' + AMX.fmtArgent(pub.prix) : ' (prix sur demande)') : ' · pas encore dans la vitrine'])])]));
      if (!pub) corps.appendChild(h('div.champ', [h('label', 'Prix demandé ($) — le véhicule sera publié dans la vitrine avec sa page publique'), prix]));
      corps.appendChild(h('div', [h('div.outils-liste', [rech, compte]), elListe]));
      corps.appendChild(h('div.grille.c2', [h('label.case', [canalCourriel, h('span', 'Par courriel (au nom de la concession qui vend)')]), h('label.case', [canalTexto, h('span', 'Par texto (numéro de la fiche de l\'acheteur)')])]));
      corps.appendChild(h('div.champ', [h('label', 'Message'), message]));
      corps.appendChild(h('p.doux.petit', { style: { margin: 0 }, text: 'L\'acheteur reçoit le lien de la page publique du véhicule (photos, options, prix demandé) et peut y faire son offre ; son contrat sera pré-rempli avec sa fiche.' }));
      rendreListe(); majCompte();
      if (modale && modale.boutons) modale.boutons([{ texte: 'Annuler' }, { texte: 'Envoyer', classe: 'primaire', action: function () {
        var ids = Object.keys(choisis);
        if (!ids.length) { AMX.toast('Choisissez au moins un acheteur.', 'attention'); return false; }
        if (!canalCourriel.checked && !canalTexto.checked) { AMX.toast('Choisissez courriel et / ou texto.', 'attention'); return false; }
        var corpsReq = { action: 'acheteurEnvoyerVehicule', vin: vin, ids: ids, canaux: { courriel: canalCourriel.checked, texto: canalTexto.checked }, message: message.value.trim() };
        if (!pub) corpsReq.prix = prix.value.trim();
        if (opts.concession) corpsReq.concession = opts.concession;
        return AMX.post(corpsReq, { delai: 90000 }).then(function (d) {
          AMX.verifier(d, 'Envoi impossible');
          if (d.publie) { cache.vente = null; if (d.lien && !cache.cle) cache.cle = ''; }
          cache.acheteurs = null;
          var texte = 'Envoyé à ' + ids.length + ' acheteur' + (ids.length > 1 ? 's' : '') + ' — ' + d.courriels + ' courriel' + (d.courriels > 1 ? 's' : '') + ', ' + d.textos + ' texto' + (d.textos > 1 ? 's' : '') + (d.publie ? ' · véhicule publié dans la vitrine' : '');
          if (d.erreurs && d.erreurs.length) AMX.toast(texte + '. Problèmes : ' + d.erreurs.join(' ; '), 'attention', 12000);
          else AMX.toast(texte, 'ok', 6000);
          document.dispatchEvent(new CustomEvent('amx:acheteurs', { detail: { vin: vin, publie: !!d.publie } }));
          return true;
        }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
      } }]);
      return true;
    }).catch(function (e) { AMX.vider(corps); corps.appendChild(h('div.vide', [h('div', { html: I.alerte }), h('h3', 'Acheteurs indisponibles'), h('div', { text: AMX.erreurTexte(e) })])); return false; });
  };
  /** Choisir d'abord le véhicule (depuis la fiche d'un acheteur), puis la modale d'envoi. */
  AMX.offres.envoyerVehiculeA = function (acheteur) {
    var champVin = h('input.saisie.mono', { type: 'text', placeholder: 'VIN, modèle ou # stock de l\'inventaire' });
    var suggestions = h('div'), contexte = h('div.doux.petit', { style: { marginTop: '6px' } });
    var majContexte = function () { var v = vehiculeDe(champVin.value); if (v && v.vin) { contexte.textContent = ''; contexte.appendChild(h('span', [h('b', { text: v.modele || '' }), ' · ' + AMX.inventaire.nomFeuille(v._feuille) + (v.stock ? ' · stock ' + v.stock : '') + ' · ', AMX.badgeStatut(v.statut, v._feuille)])); } else contexte.textContent = ''; };
    champVin.addEventListener('input', AMX.debounce(function () {
      var q = champVin.value.trim().toUpperCase(); AMX.vider(suggestions); majContexte();
      if (q.length < 2) return;
      AMX.inventaire.tout().then(function (tout) {
        tout.filter(function (v) { return [v.vin, v.modele, v.stock].join(' ').toUpperCase().indexOf(q) >= 0 && ['arrive', 'comptabilise'].indexOf(v.statut) < 0; }).slice(0, 6).forEach(function (v) {
          var b = h('button.btn.petit', { type: 'button', style: { marginRight: '6px', marginBottom: '6px' }, text: (v.modele || v.vin) + (v.stock ? ' · ' + v.stock : '') });
          b.addEventListener('click', function () { champVin.value = v.vin; AMX.vider(suggestions); majContexte(); });
          suggestions.appendChild(b);
        });
      });
    }, 150));
    AMX.modale({ titre: 'Envoyer un véhicule à ' + (acheteur.nomLegal || acheteur.courriel), corps: h('div', [h('div.champ', [h('label', 'Véhicule de l\'inventaire'), champVin, contexte, suggestions])]), boutons: [{ texte: 'Annuler' }, { texte: 'Continuer', classe: 'primaire', action: function (fermer) {
      var v = champVin.value.trim().toUpperCase();
      if (!/^[A-HJ-NPR-Z0-9]{11,17}$/.test(v)) { champVin.style.borderColor = 'var(--rouge)'; champVin.focus(); AMX.toast('Choisissez un véhicule (VIN).', 'attention'); return false; }
      fermer(); AMX.offres.envoyerAcheteurs(v, { ids: [acheteur.id], texto: !!telephoneTexto(acheteur) }); return false;
    } }] });
  };
  function compagnieVersConcession(c) { return AMX.COMPAGNIE_CONCESSION[String(c || '').toUpperCase()] || ''; }

  /* Tablette de signature (7 oct.) — source : site/mock/tablette-signature.js
     (même code dans vitrine/offre.html et vitrine/reponse.html). */
  function creerTablette(conteneur, opts) {
    opts = opts || {};
    var canvas = document.createElement('canvas');
    canvas.className = 'tablette-canvas';
    canvas.setAttribute('aria-label', 'Zone de signature');
    conteneur.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    var traits = (opts.traits || []).map(function (t) { return t.slice(); });
    var courant = null, largeur = 0, hauteur = 0, ratio = 1;

    function mesurer() {
      ratio = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      largeur = Math.max(100, conteneur.clientWidth || 300);
      hauteur = Math.max(100, conteneur.clientHeight || 180);
      canvas.width = Math.round(largeur * ratio); canvas.height = Math.round(hauteur * ratio);
      canvas.style.width = largeur + 'px'; canvas.style.height = hauteur + 'px';
      redessiner();
    }
    function tracer(c, t, echelle, dx, dy) {
      if (t.length < 2) {
        c.beginPath(); c.arc((t[0][0] - dx) * echelle, (t[0][1] - dy) * echelle, 1.3 * echelle, 0, Math.PI * 2); c.fill();
        return;
      }
      c.beginPath();
      c.moveTo((t[0][0] - dx) * echelle, (t[0][1] - dy) * echelle);
      for (var i = 1; i < t.length - 1; i++) {
        var mx = (t[i][0] + t[i + 1][0]) / 2, my = (t[i][1] + t[i + 1][1]) / 2;
        c.quadraticCurveTo((t[i][0] - dx) * echelle, (t[i][1] - dy) * echelle, (mx - dx) * echelle, (my - dy) * echelle);
      }
      var d = t[t.length - 1];
      c.lineTo((d[0] - dx) * echelle, (d[1] - dy) * echelle);
      c.stroke();
    }
    function preparer(c, echelle) {
      c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#111'; c.fillStyle = '#111'; c.lineWidth = 2.4 * echelle;
    }
    function redessiner() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      preparer(ctx, ratio);
      traits.forEach(function (t) { tracer(ctx, t, ratio, 0, 0); });
    }
    function point(e) {
      var r = canvas.getBoundingClientRect();
      return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10];
    }
    function debut(e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      courant = [point(e)];
      traits.push(courant);
    }
    function mouvement(e) {
      if (!courant) return;
      e.preventDefault();
      var p = point(e), d = courant[courant.length - 1];
      if (Math.abs(p[0] - d[0]) < 0.6 && Math.abs(p[1] - d[1]) < 0.6) return;
      courant.push(p);
      preparer(ctx, ratio);
      ctx.beginPath();
      ctx.moveTo(d[0] * ratio, d[1] * ratio); ctx.lineTo(p[0] * ratio, p[1] * ratio); ctx.stroke();
    }
    function fin(e) {
      if (!courant) return;
      courant = null;
      redessiner();
      if (opts.onChange) opts.onChange();
    }
    canvas.addEventListener('pointerdown', debut);
    canvas.addEventListener('pointermove', mouvement);
    canvas.addEventListener('pointerup', fin);
    canvas.addEventListener('pointercancel', fin);
    canvas.addEventListener('pointerleave', fin);
    window.addEventListener('resize', mesurer);
    mesurer();

    function longueur() {
      var l = 0;
      traits.forEach(function (t) { for (var i = 1; i < t.length; i++) l += Math.sqrt(Math.pow(t[i][0] - t[i - 1][0], 2) + Math.pow(t[i][1] - t[i - 1][1], 2)); });
      return l;
    }
    return {
      vide: function () { return longueur() < 40; },
      traits: function () { return traits.map(function (t) { return t.slice(); }); },
      effacer: function () { traits = []; courant = null; redessiner(); if (opts.onChange) opts.onChange(); },
      detruire: function () { window.removeEventListener('resize', mesurer); },
      image: function () {
        if (longueur() < 40) return '';
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        traits.forEach(function (t) { t.forEach(function (p) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; }); });
        var marge = 12, w = Math.max(40, x1 - x0 + marge * 2), hh = Math.max(40, y1 - y0 + marge * 2);
        var echelle = Math.min(1, 600 / w, 220 / hh) * 2;
        var sortie = document.createElement('canvas');
        sortie.width = Math.ceil(w * echelle); sortie.height = Math.ceil(hh * echelle);
        var c = sortie.getContext('2d');
        preparer(c, echelle);
        traits.forEach(function (t) { tracer(c, t, echelle, x0 - marge, y0 - marge); });
        return sortie.toDataURL('image/png');
      }
    };
  }
  AMX.tablette = creerTablette;

  /* =================================================================== */
  /*                           OFFRES REÇUES                             */
  /* =================================================================== */
  function Recues(conteneur, ctx) {
    var self = this;
    this.conteneur = conteneur;
    this.offres = cache.offres || [];
    this.selection = ctx.params.o || '';
    this.filtres = { recherche: '', statuts: ['nouvelle', 'contre', 'acceptee', 'contrat'], compagnie: AMX.compagnieChoisie('inventaire') };   /* 16 oct. : même concession que le reste du site */
    this.construire();
    this.charger();
    this.minuterie = setInterval(function () { if (!document.hidden && !self.ecriture) self.charger(true); }, 90000);
  }
  Recues.prototype.demonter = function () { clearInterval(this.minuterie); this.detruit = true; if (this.surProfil) document.removeEventListener('amx:profil', this.surProfil); };
  Recues.prototype.naviguer = function (ctx) { if (ctx.params.o !== this.selection) { this.selection = ctx.params.o || ''; this.rendre(); } };

  Recues.prototype.construire = function () {
    var self = this;
    this.elKpis = h('div.kpis'); this.elRail = h('aside.rail'); this.elListe = h('div'); this.elOutils = h('div.outils-liste'); this.elPanneau = h('aside.panneau');
    this.elAgencement = h('div.agencement', [this.elRail, h('div.colonne-liste', [this.elOutils, this.elListe]), this.elPanneau]);
    this.elCies = h('div.barre-cies');   /* 16 oct. : rangée de concessions sous l'en-tête, comme partout */
    this.conteneur.appendChild(h('div.page', [
      h('div.entete-page', [
        h('div', [h('h1', 'Offres reçues'), h('p#off-etat', 'Les offres faites par les acheteurs sur les véhicules en vente.')]),
        h('div.actions', AMX.actionsEntete([
          h('button.btn.fantome.icone', { title: 'Filtres', html: I.filtre, onclick: function () { self.elRail.classList.toggle('ouvert'); } }),
          h('button.btn', { html: I.rafraichir + '<span>Rafraîchir</span>', onclick: function () { self.charger(true); } })
        ], []))
      ]),
      this.elCies, this.elKpis, this.elAgencement
    ]));
    this.construireRail();
    this.surProfil = function () { if (!self.detruit) { self.filtres.compagnie = AMX.compagnieChoisie('inventaire'); self.construireRail(); self.rendre(); } };
    document.addEventListener('amx:profil', this.surProfil);
  };
  Recues.prototype.construireRail = function () {
    var self = this, f = this.filtres;
    AMX.vider(this.elRail);
    var rech = h('div.recherche', [h('span', { html: I.recherche }), h('input.saisie', { type: 'search', placeholder: 'Véhicule, VIN, acheteur', value: f.recherche, oninput: AMX.debounce(function (e) { f.recherche = e.target.value; self.rendre(); }, 120) })]);
    var grp = h('div.groupe', [h('h3', ['Statut', h('button', { type: 'button', text: 'Tout', onclick: function () { f.statuts = Object.keys(AMX.STATUTS_OFFRE); self.construireRail(); self.rendre(); } })])]);
    Object.keys(AMX.STATUTS_OFFRE).forEach(function (s) {
      var st = AMX.STATUTS_OFFRE[s];
      var n = self.offres.filter(function (o) { return o.statut === s; }).length;
      var cb = h('input', { type: 'checkbox', checked: f.statuts.indexOf(s) >= 0 });
      cb.addEventListener('change', function () { if (cb.checked) f.statuts.push(s); else f.statuts = f.statuts.filter(function (x) { return x !== s; }); self.rendre(); });
      grp.appendChild(h('label.case', [cb, h('span.pastille', { style: { background: 'var(--' + st.couleur + ')' } }), h('span', { text: st.libelle }), h('span.compte', { text: n })]));
    });
    // 16 oct. : la concession se choisit dans la rangée sous l'en-tête (compte des offres visibles par concession du véhicule)
    var offres = this.offres;
    AMX.barreConcessions(this.elCies, { domaine: 'inventaire', valeur: f.compagnie,
      compte: function (c) { return offres.filter(function (o) { return f.statuts.indexOf(o.statut) >= 0 && (!c || (vehiculeDe(o.vin).compagnie || '') === c); }).length; },
      onchange: function (c) { f.compagnie = c; self.construireRail(); self.rendre(); } });
    this.elRail.appendChild(h('div.groupe', [h('h3', 'Recherche'), rech]));
    this.elRail.appendChild(grp);
  };
  Recues.prototype.charger = function (force) {
    var self = this;
    var etat = document.getElementById('off-etat');
    if (!cache.offres) { AMX.vider(this.elListe); this.elListe.appendChild(AMX.chargeur('Offres reçues')); }
    return Promise.all([AMX.get({ offresRecues: 1 }), AMX.inventaire.tout().catch(function () { return []; })]).then(function (r) {
      var d = AMX.verifier(r[0], 'Impossible de lire les offres');
      cache.offres = d.offres || [];
      self.offres = cache.offres;
      if (etat) etat.textContent = self.offres.length + ' offre' + (self.offres.length > 1 ? 's' : '') + ' · synchronisé à ' + new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
      self.construireRail(); self.rendre(); AMX.rafraichirSousBarre();
    }).catch(function (e) {
      AMX.vider(self.elListe); self.elListe.appendChild(h('div.vide', [h('div', { html: I.alerte }), h('h3', 'Offres indisponibles'), h('div', { text: AMX.erreurTexte(e) })]));
      if (etat) etat.textContent = AMX.erreurTexte(e);
    });
  };
  Recues.prototype.filtrer = function () {
    var f = this.filtres;
    var l = this.offres.filter(function (o) { return f.statuts.indexOf(o.statut || 'nouvelle') >= 0; });
    if (f.compagnie) l = l.filter(function (o) { return (vehiculeDe(o.vin).compagnie || '') === f.compagnie; });
    if (f.recherche) { var t = f.recherche.toLowerCase(); l = l.filter(function (o) { return [o.modele, o.vin, o.nom, o.entreprise, o.courriel, vehiculeDe(o.vin).stock].join(' ').toLowerCase().indexOf(t) >= 0; }); }
    return l.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  };
  Recues.prototype.rendre = function () {
    var self = this, f = this.filtres;
    AMX.vider(this.elKpis);
    var aContresigner = self.offres.filter(function (o) { return o.statut === 'contrat' && !o.contresigne; }).length;
    [['nouvelle', 'À traiter'], ['contre', 'Contre-offres en attente'], ['acceptee', 'Acceptées à finaliser'], ['contrat', 'Contrats signés']].forEach(function (k) {
      var n = self.offres.filter(function (o) { return o.statut === k[0]; }).length;
      var actif = f.statuts.length === 1 && f.statuts[0] === k[0];
      var attention = (k[0] === 'nouvelle' && n) || (k[0] === 'contrat' && aContresigner);
      var libelle = k[1] + (k[0] === 'contrat' && aContresigner ? ' · ' + aContresigner + ' à contresigner' : '');
      self.elKpis.appendChild(h('button.kpi' + (actif ? '.actif' : '') + (attention ? '.attention' : ''), { type: 'button', onclick: function () { f.statuts = actif ? ['nouvelle', 'contre', 'acceptee', 'contrat'] : [k[0]]; self.construireRail(); self.rendre(); } }, [h('div.valeur', { text: n }), h('div.libelle', { text: libelle }), h('span.pastille', { style: { background: 'var(--' + AMX.STATUTS_OFFRE[k[0]].couleur + ')' } })]));
    });
    var liste = this.filtrer();
    AMX.vider(this.elOutils);
    this.elOutils.appendChild(h('span.compte', [h('b', { text: liste.length }), ' offre' + (liste.length > 1 ? 's' : '')]));
    AMX.vider(this.elListe);
    if (!liste.length) this.elListe.appendChild(h('div.vide', [h('div', { html: I.offres }), h('h3', 'Aucune offre'), h('div', 'Aucune offre ne correspond aux filtres.')]));
    else { var ul = h('div.liste'); liste.forEach(function (o) { ul.appendChild(self.ligne(o)); }); this.elListe.appendChild(ul); }
    this.rendrePanneau();
  };
  Recues.prototype.ligne = function (o) {
    var self = this, v = vehiculeDe(o.vin), st = AMX.STATUTS_OFFRE[o.statut] || { libelle: o.statut, couleur: 'gris' };
    var montant = o.statut === 'contrat' || o.statut === 'acceptee' ? o.prixFinal : (o.statut === 'contre' ? o.contre : o.prix);
    var el = h('div.ligne' + (this.selection === o.id ? '.actif' : ''), { dataset: { id: o.id } }, [
      vignetteVin(o.vin, v.hasPhotos, marque(o.modele || v.modele)),
      h('div', { style: { minWidth: 0 } }, [h('div.titre', { text: o.modele || v.modele || o.vin }), h('div.sous', [h('span.vin', { text: o.vin }), v.stock ? h('span.puce.mono', { text: v.stock }) : null, v.compagnie ? h('span.puce', { text: v.compagnie }) : null])]),
      h('div.cell', [h('span.l', 'Acheteur'), h('span.v', { text: o.nom || o.courriel || '—' }), h('span.v.doux', { text: o.entreprise || o.courriel || '' })]),
      h('div.cell.statut', [h('span.l', 'Statut'), h('span', [h('span.badge.' + st.couleur, { text: st.libelle })]), h('span.jours', { text: AMX.fmtDate(o.date, true) })]),
      h('div.cell.indic', [h('span.l', 'Négociation'), h('div.indicateurs', [h('span.puce', { text: 'Offert ' + AMX.fmtArgent(o.prix) }), o.contre ? h('span.puce.info', { text: 'Contre ' + AMX.fmtArgent(o.contre) }) : null, o.exportation ? h('span.puce.info', { text: 'Export ' + (EXPORTATIONS[o.exportation] || o.exportation), title: exportationTexte(o.exportation) }) : null, o.noContrat ? h('span.puce.ok', { text: o.noContrat }) : null, o.statut === 'contrat' ? h('span.puce' + (o.contresigne ? '.ok' : '.attention'), { text: o.contresigne ? 'Signé ×2' : 'À contresigner' }) : null])]),
      h('div.montant', [h('span.l', o.statut === 'contrat' || o.statut === 'acceptee' ? 'Prix convenu' : (o.statut === 'contre' ? 'Contre-offre' : 'Offert')), h('span', { text: AMX.fmtArgent(montant) })]),
      h('button.plus', { 'aria-label': 'Ouvrir la fiche', type: 'button', html: I.chevron })
    ]);
    el.addEventListener('click', function () { self.selectionner(o.id); });
    return el;
  };
  Recues.prototype.selectionner = function (id) {
    this.selection = id;
    history.replaceState(null, '', AMX.lien('offres', 'recues', id ? { o: id } : {}));
    this.elListe.querySelectorAll('.ligne').forEach(function (l) { l.classList.toggle('actif', l.dataset.id === id); });
    this.rendrePanneau();
  };
  Recues.prototype.rendrePanneau = function () {
    var self = this;
    var o = this.selection ? this.offres.filter(function (x) { return x.id === self.selection; })[0] : null;
    this.elAgencement.classList.toggle('avec-panneau', !!o);
    AMX.vider(this.elPanneau);
    if (!o) { this.elPanneau.style.display = 'none'; return; }
    this.elPanneau.style.display = '';
    var v = vehiculeDe(o.vin), st = AMX.STATUTS_OFFRE[o.statut] || { libelle: o.statut, couleur: 'gris' };
    var peut = AMX.perm('changerStatut');
    var agir = function (op, extra, message) {
      self.ecriture = true;
      return AMX.post(Object.assign({ action: 'offreAction', op: op, id: o.id, vin: o.vin }, extra || {})).then(function (d) {
        AMX.verifier(d, 'Action refusée');
        if (d.courrielEnvoye === false && op !== 'km' && op !== '') AMX.toast('Enregistré, mais le courriel à l\'acheteur n\'est pas parti : ' + (d.courrielErreur || 'raison inconnue'), 'attention', 9000);
        else if (message) AMX.toast(message, 'ok');
        return self.charger(true).then(function () { return d; });
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); throw e; }).finally(function () { self.ecriture = false; });
    };

    // Négociation
    var blocNego = h('div.bloc', [h('h3', 'Négociation')]);
    var dl = h('dl.kv.serre', [
      h('dt', 'Prix offert'), h('dd', [h('b', { text: AMX.fmtArgent(o.prix) }), o.conditions ? h('div.doux.petit', { text: 'Conditions : ' + o.conditions }) : null]),
      o.contre ? h('dt', 'Contre-offre') : null, o.contre ? h('dd', { text: AMX.fmtArgent(o.contre) + (o.contrePar ? ' · ' + o.contrePar : '') + (o.contreLe ? ' · ' + AMX.fmtDate(o.contreLe) : '') }) : null,
      o.prixFinal ? h('dt', 'Prix convenu') : null, o.prixFinal ? h('dd', [h('b', { text: AMX.fmtArgent(o.prixFinal) }), h('span.doux', { text: (o.acceptePar ? ' · ' + o.acceptePar : '') + (o.accepteLe ? ' · ' + AMX.fmtDate(o.accepteLe) : '') })]) : null,
      h('dt', 'Reçue le'), h('dd', { text: AMX.fmtDate(o.date, true) }),
      o.traitePar ? h('dt', 'Traitée par') : null, o.traitePar ? h('dd', { text: o.traitePar }) : null
    ]);
    blocNego.appendChild(dl);
    // 15 oct. : vente pour exportation (sans taxes canadiennes). Un acheteur des
    // États-Unis ou de France l'est d'office ; sinon l'équipe coche la case.
    var paysO = o.paysAcheteur || paysDe(o.acheteur || {});
    var imposee = paysO === 'US' || paysO === 'FR';
    var figee = o.statut === 'contrat' || !peut;
    var cbExport = h('input', { type: 'checkbox' });
    cbExport.checked = !!o.exportation || imposee;
    cbExport.disabled = figee || imposee;
    var selExport = h('select.saisie.petit', Object.keys(EXPORTATIONS).map(function (k) { return h('option', { value: k, text: EXPORTATIONS[k] }); }));
    selExport.value = o.exportation || paysO || 'US';
    selExport.disabled = figee || imposee;
    selExport.style.display = cbExport.checked ? '' : 'none';
    var poserExport = function () {
      var code = cbExport.checked ? selExport.value : '';
      agir('exportation', { exportation: code }, code ? 'Vente pour exportation — ' + EXPORTATIONS[code] + ' : le contrat sortira sans taxes canadiennes' : 'Vente au Canada : taxes selon le lieu de livraison').catch(function () {});
    };
    cbExport.addEventListener('change', function () { selExport.style.display = cbExport.checked ? '' : 'none'; poserExport(); });
    selExport.addEventListener('change', poserExport);
    blocNego.appendChild(h('div.export-bloc' + (o.exportation || imposee ? '.actif' : ''), { style: { marginTop: '10px' } }, [
      h('label.case', [cbExport, h('span', [h('b', 'Vente pour exportation'), ' — sans taxes canadiennes (TPS/TVQ/TVH à 0 %)'])]),
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginTop: '6px' } }, [h('span.doux.petit', 'Destination'), selExport]),
      imposee ? h('div.doux.petit', { style: { marginTop: '4px' }, text: 'Acheteur ' + (paysO === 'FR' ? 'de France' : 'des États-Unis') + ' : la vente est pour exportation, il n\'y a pas moyen de facturer les taxes.' }) : (o.statut === 'contrat' ? h('div.doux.petit', { style: { marginTop: '4px' }, text: o.exportation ? exportationTexte(o.exportation) : 'Contrat généré avec les taxes du lieu de livraison.' }) : h('div.doux.petit', { style: { marginTop: '4px' }, text: 'Une fois cochée, le contrat ne peut plus être facturé avec les taxes, quel que soit le lieu de livraison.' }))
    ]));
    var actions = h('div.actions-ligne', { style: { marginTop: '12px' } });
    if (peut && o.statut === 'nouvelle') {
      actions.appendChild(h('button.btn.primaire', { html: I.ok + '<span>Accepter ' + esc(AMX.fmtArgent(o.prix)) + '</span>', onclick: function () { AMX.confirmer('Accepter l\'offre', 'Accepter ' + AMX.fmtArgent(o.prix) + ' pour ' + (o.modele || o.vin) + ' ? L\'acheteur reçoit le lien pour finaliser et signer.').then(function (ok) { if (ok) agir('accepter', {}, 'Offre acceptée — lien envoyé à l\'acheteur'); }); } }));
      actions.appendChild(h('button.btn', { text: 'Contre-offre', onclick: function () { self.modaleContre(o, agir); } }));
      actions.appendChild(h('button.btn.danger', { text: 'Refuser', onclick: function () { self.modaleRefus(o, agir); } }));
    } else if (peut && (o.statut === 'contre' || o.statut === 'acceptee')) {
      blocNego.appendChild(h('div.alerte-bloc.info', { style: { marginTop: '10px' } }, [h('span', { html: I.info }), h('div', o.statut === 'contre' ? 'En attente de la réponse de l\'acheteur à votre contre-offre.' : 'Prix convenu : l\'acheteur doit finaliser (coordonnées, livraison, signature) depuis son lien.')]));
      actions.appendChild(h('button.btn', { html: I.courriel + '<span>Renvoyer le lien</span>', onclick: function () { agir('lien', {}, 'Lien renvoyé à l\'acheteur'); } }));
      actions.appendChild(h('button.btn.danger', { text: 'Annuler l\'offre', onclick: function () { AMX.confirmer('Annuler l\'offre', 'Annuler la négociation avec ' + (o.nom || o.courriel) + ' ?', { danger: true, ok: 'Annuler l\'offre' }).then(function (ok) { if (ok) agir('annuler', {}, 'Offre annulée'); }); } }));
    } else if (o.statut === 'contrat') {
      var sg = o.signatures || {}, sA = sg.acheteur, sV = sg.vendeur;
      var ligneA = 'Signé par l\'acheteur' + (sA && sA.nom ? ' (' + sA.nom + ')' : '') + ' le ' + AMX.fmtDate((sA && sA.quand) || o.contratLe, true) + (sA && sA.tracee === false ? ' — nom tapé' : '');
      if (o.contresigne) {
        blocNego.appendChild(h('div.alerte-bloc.ok', { style: { marginTop: '10px' } }, [h('span', { html: I.ok }), h('div', [h('div', ['Contrat ', h('b', { text: o.noContrat || '' }), ' signé par les deux parties' + (o.livraison ? ' · livraison ' + o.livraison : '') + (o.exportation ? ' · exportation ' + (EXPORTATIONS[o.exportation] || o.exportation) + ' (sans taxes)' : '')]), h('div.petit', { text: ligneA }), h('div.petit', { text: 'Contresigné pour le vendeur' + (sV && sV.nom ? ' par ' + sV.nom : '') + ' le ' + AMX.fmtDate(sV && sV.quand, true) + ' — version finale envoyée aux deux parties' })])]));
      } else {
        blocNego.appendChild(h('div.alerte-bloc.attention', { style: { marginTop: '10px' } }, [h('span', { html: I.alerte }), h('div', [h('div', ['Contrat ', h('b', { text: o.noContrat || '' }), ' — à contresigner' + (o.livraison ? ' · livraison ' + o.livraison : '') + (o.exportation ? ' · exportation ' + (EXPORTATIONS[o.exportation] || o.exportation) + ' (sans taxes)' : '')]), h('div.petit', { text: ligneA + '. Il reste la signature du vendeur : les deux PDF seront refaits et renvoyés à l\'acheteur.' })])]));
        if (peut) actions.appendChild(h('button.btn.primaire', { html: I.ok + '<span>Signer le contrat</span>', onclick: function () { self.modaleSigner(o, agir); } }));
      }
      if (peut) actions.appendChild(h('button.btn.danger', { text: 'Annuler le contrat…', onclick: function () { self.modaleAnnulerContrat(o, agir); } }));
      ['vendeur', 'acheteur'].forEach(function (copie) {
        actions.appendChild(h('button.btn', { html: I.telecharger + '<span>Contrat PDF (' + copie + ')</span>', onclick: function (e) {
          var b = e.currentTarget; b.classList.add('occupe');
          AMX.post({ action: 'contratPdf', id: o.id, copie: copie }, { delai: 90000 }).then(function (d) { AMX.verifier(d, 'Contrat introuvable'); AMX.telechargerBase64(d.base64, d.nom || ('contrat-' + copie + '.pdf'), 'application/pdf'); }).catch(function (err) { AMX.toast(AMX.erreurTexte(err), 'erreur'); }).finally(function () { b.classList.remove('occupe'); });
        } }));
      });
    }
    if (actions.childNodes.length) blocNego.appendChild(actions);

    // Km + note interne
    var km = h('input.saisie', { type: 'number', value: o.km || '', placeholder: 'km' });
    var note = h('textarea.saisie', { rows: '2', placeholder: 'Note interne (jamais vue par l\'acheteur)', text: o.noteInterne || '' });
    var btnSauver = h('button.btn.petit', { text: 'Enregistrer', style: { visibility: 'hidden' } });
    var surChangement = function () { btnSauver.style.visibility = (km.value !== String(o.km || '') || note.value !== String(o.noteInterne || '')) ? 'visible' : 'hidden'; };
    km.addEventListener('input', surChangement); note.addEventListener('input', surChangement);
    btnSauver.addEventListener('click', function () { btnSauver.classList.add('occupe'); agir('km', { km: km.value, note: note.value }, 'Enregistré').catch(function () {}).finally(function () { btnSauver.classList.remove('occupe'); }); });
    var blocNote = h('div.bloc', [h('h3', ['Kilométrage et note interne', btnSauver]), h('div.grille.c2', [h('div.champ', [h('label', 'Kilométrage' + (o.kmSource === 'fiche' ? ' (fiche d\'achat)' : '')), km]), h('div.plein', [h('div.champ', [h('label', 'Note interne'), note])])])]);
    if (o.statut === 'contrat') { km.disabled = true; }

    // Acheteur
    var a = o.acheteur || {};
    var blocAcheteur = h('div.bloc', [h('h3', 'Acheteur'), h('dl.kv.serre', [
      h('dt', 'Nom'), h('dd', { text: o.nom || '—' }),
      h('dt', 'Entreprise'), h('dd', { text: a.nomLegal || o.entreprise || '—' }),
      h('dt', 'Courriel'), h('dd', [o.courriel ? h('a', { href: 'mailto:' + o.courriel, text: o.courriel }) : '—']),
      h('dt', 'Téléphone'), h('dd', [o.telephone ? h('a', { href: 'tel:' + o.telephone, text: o.telephone }) : '—']),
      h('dt', 'Langue'), h('dd', { text: o.langue === 'en' ? 'Anglais' : 'Français' }),
      a.adresse ? h('dt', 'Adresse') : null, a.adresse ? h('dd', { text: [a.adresse, [a.ville, a.province, a.codePostal].filter(Boolean).join(' '), a.pays].filter(Boolean).join(', ') }) : null,
      (paysO || a.pays) ? h('dt', 'Pays') : null, (paysO || a.pays) ? h('dd', { text: (PAYS[paysO] || a.pays || '') + (o.exportation ? ' · exportation ' + (EXPORTATIONS[o.exportation] || o.exportation) : '') }) : null
    ].concat(numerosDe(a).filter(function (n) { return n[1]; }).map(function (n) { return [h('dt', n[0]), h('dd', { text: n[1] })]; }).reduce(function (acc, x) { return acc.concat(x); }, [])))]);

    // Historique
    var hist = (o.historique || []).slice().reverse();
    var LIB = { offre: 'Offre de l\'acheteur', contre: 'Contre-offre', acceptee: 'Acceptée', refusee: 'Refusée', annulee: 'Annulée', lien: 'Lien renvoyé', signature: 'Signature de l\'acheteur', signatureVendeur: 'Signature du vendeur', signe: 'Contrat signé par les deux parties', contrat: 'Contrat généré', courrielEchec: 'Courriel à l\'acheteur non parti', contratAnnule: 'Contrat annulé', courrielAnnulation: 'Acheteur prévenu de l\'annulation', km: 'Kilométrage', note: 'Note', exportation: 'Exportation' };
    var blocHist = h('div.bloc', [h('h3', 'Historique'), hist.length ? h('ul.chrono', hist.map(function (e) {
      return h('li' + (e.par === 'systeme' ? '.systeme' : '') + (e.type === 'courrielEchec' ? '.alerte' : ''), [
        h('div', [h('b', { text: LIB[e.type] || e.type }), e.montant ? ' · ' + AMX.fmtArgent(e.montant) : '', e.qui ? h('span.doux', { text: ' · ' + e.qui }) : null]),
        e.note ? h('div.doux.petit', { text: e.note }) : null,
        h('div.quand', { text: AMX.fmtDate(e.quand, true) })
      ]);
    })) : h('div.doux.petit', 'Aucun événement.')]);

    // Liens
    var blocLiens = h('div.bloc', [h('h3', 'Liens'), h('div.actions-ligne', [
      o.url ? h('a.btn', { href: o.url, target: '_blank', rel: 'noopener', html: I.externe + '<span>Page de l\'offre (acheteur)</span>' }) : null,
      o.url ? h('button.btn', { html: I.copier + '<span>Copier le lien</span>', onclick: function () { AMX.copier(o.url, 'Lien de l\'offre copié'); } }) : null,
      v._feuille ? h('a.btn', { href: AMX.lien('inventaire', v._feuille.toLowerCase(), { vin: o.vin }), html: I.inventaire + '<span>Voir à l\'inventaire</span>' }) : null,
      cache.cle ? h('a.btn', { href: lienPublic(cache.cle, o.vin), target: '_blank', rel: 'noopener', html: I.externe + '<span>Page du véhicule</span>' }) : null
    ])]);

    this.elPanneau.appendChild(h('div.carte', [
      h('div.panneau-entete', [
        h('div', { style: { minWidth: 0 } }, [h('h2', { text: o.modele || v.modele || o.vin }), h('div.sous', [h('span.mono', { text: o.vin }), v.stock ? h('span.puce.mono', { text: v.stock }) : null, h('span.badge.' + st.couleur, { text: st.libelle })])]),
        h('button.fermer', { html: I.fermer, onclick: function () { self.selectionner(''); } })
      ]),
      blocNego, blocNote, blocAcheteur, blocHist, blocLiens
    ]));
  };
  /* Contresignature du directeur (7 oct.) : tablette, nom, autorisation. */
  Recues.prototype.modaleSigner = function (o, agir) {
    var cadre = h('div.tablette.vide', [h('div.indice', 'Signez ici')]);
    var nom = h('input.saisie', { type: 'text', autocomplete: 'name', placeholder: 'Nom du signataire', value: AMX.session.nom || '' });
    var accepte = h('input', { type: 'checkbox' });
    var vendeur = compagnieVersConcession(vehiculeDe(o.vin).compagnie);
    var nomVendeur = vendeur ? nomConcession(vendeur) : 'le vendeur';
    var erreur = h('div.alerte-bloc.erreur', { style: { display: 'none' } });
    var tablette = null;
    var modale = AMX.modale({ titre: 'Signer le contrat ' + (o.noContrat || ''), corps: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
      h('p', { style: { margin: 0, color: 'var(--encre-2)' }, text: 'Tracez votre signature (souris, doigt ou stylet). Elle sera imprimée sur les deux copies du contrat avec la date, l\'heure et votre courriel ; les PDF refaits partent aussitôt à l\'acheteur et à l\'équipe.' }),
      h('div', [cadre, h('div.tablette-outils', [h('span', 'Votre signature apparaîtra sur le contrat.'), h('button', { type: 'button', text: 'Effacer et recommencer', onclick: function () { if (tablette) tablette.effacer(); } })])]),
      h('div.champ', [h('label', 'Nom du signataire (imprimé au contrat)'), nom]),
      h('label.case', [accepte, h('span', { text: 'Je suis autorisé(e) à signer ce contrat pour ' + nomVendeur + ' et j\'en accepte les conditions.' })]),
      erreur
    ]), boutons: [{ texte: 'Annuler' }, { texte: 'Signer le contrat', classe: 'primaire', action: function () {
      var montrer = function (t) { erreur.textContent = t; erreur.style.display = ''; return false; };
      if (nom.value.trim().length < 3) return montrer('Inscrivez le nom du signataire.');
      var image = tablette ? tablette.image() : '';
      if (!image) return montrer('Tracez votre signature dans le cadre.');
      if (!accepte.checked) return montrer('Cochez la case d\'autorisation.');
      erreur.style.display = 'none';
      return agir('signer', { nom: nom.value.trim(), signatureImage: image, accepte: true, agent: navigator.userAgent }, 'Contrat contresigné — version finale envoyée à l\'acheteur et à l\'équipe').then(function () { return true; }, function () { return false; });
    } }], onFermer: function () { if (tablette) tablette.detruire(); } });
    tablette = AMX.tablette(cadre, { onChange: function () { cadre.classList.toggle('vide', tablette.vide()); } });
    return modale;
  };
  Recues.prototype.modaleContre = function (o, agir) {
    var montant = h('input.saisie', { type: 'number', step: '100', placeholder: 'Montant de la contre-offre', value: o.contre || '' });
    var message = h('textarea.saisie', { rows: '3', placeholder: 'Message à l\'acheteur (facultatif)' });
    AMX.modale({ titre: 'Contre-offre — ' + (o.modele || o.vin), corps: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
      h('p', { style: { margin: 0, color: 'var(--encre-2)' }, text: 'Offert : ' + AMX.fmtArgent(o.prix) + ' par ' + (o.nom || o.courriel) + '. L\'acheteur reçoit votre contre-offre par courriel et peut l\'accepter, la refuser ou refaire une offre.' }),
      h('div.champ', [h('label', 'Contre-offre ($)'), montant]), h('div.champ', [h('label', 'Message'), message])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Envoyer la contre-offre', classe: 'primaire', action: function () {
        var m = AMX.montant(montant.value); if (!(m > 0)) { montant.style.borderColor = 'var(--rouge)'; montant.focus(); return false; }
        return agir('contre', { montant: String(m), message: message.value.trim() }, 'Contre-offre envoyée à l\'acheteur');
      } }] });
  };
  /* 16 nov. : annuler un contrat (signé par l'acheteur ou par les deux). Raison interne obligatoire ; l'acheteur prévenu si la
     case est cochée (jamais la raison) ; les ventes et la comptabilité le sont toujours. Les PDF restent, marqués « ANNULÉ ». */
  Recues.prototype.modaleAnnulerContrat = function (o, agir) {
    var raison = h('textarea.saisie', { rows: '3', placeholder: 'Ex. : refus de crédit, l\'acheteur se désiste, erreur de prix…' });
    var prevenir = h('input', { type: 'checkbox' }); prevenir.checked = true;
    var message = h('textarea.saisie', { rows: '3', placeholder: 'Message à l\'acheteur (facultatif)' });
    var blocMsg = h('div.champ', [h('label', 'Message à l\'acheteur'), message]);
    prevenir.addEventListener('change', function () { blocMsg.style.display = prevenir.checked ? '' : 'none'; });
    var deux = !!o.contresigne;
    AMX.modale({ titre: 'Annuler le contrat ' + (o.noContrat || ''), corps: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
      h('p', { style: { margin: 0, color: 'var(--encre-2)' }, text: 'Contrat ' + (deux ? 'signé par les deux parties' : 'signé par l\'acheteur') + ' pour ' + (o.modele || o.vin) + ' — ' + ((o.acheteur && o.acheteur.nomLegal) || o.nom || o.courriel) + ', ' + AMX.fmtArgent(o.prixFinal) + '. L\'annulation ne s\'efface pas : les deux PDF restent dans Drive, marqués « ANNULÉ », et le véhicule n\'est plus réservé.' }),
      h('div.champ', [h('label', 'Raison (interne, jamais montrée à l\'acheteur)'), raison]),
      h('label.case', [prevenir, h('span', 'Prévenir l\'acheteur par courriel')]),
      blocMsg,
      h('div.doux.petit', { text: 'Les ventes et la comptabilité reçoivent un courriel « Contrat annulé ».' + (deux ? ' Si la vente est au Livre des ventes, annulez-la aussi.' : '') })]),
      boutons: [{ texte: 'Garder le contrat' }, { texte: 'Annuler le contrat', classe: 'danger', action: function () {
        var r = raison.value.trim();
        if (r.length < 3) { raison.style.borderColor = 'var(--rouge)'; raison.focus(); return false; }
        return agir('annulerContrat', { raison: r, prevenir: prevenir.checked, messageAcheteur: prevenir.checked ? message.value.trim() : '' }, 'Contrat annulé' + (prevenir.checked ? ' — l\'acheteur est prévenu' : ''));
      } }] });
  };
  Recues.prototype.modaleRefus = function (o, agir) {
    var message = h('textarea.saisie', { rows: '3', placeholder: 'Message à l\'acheteur (facultatif)' });
    AMX.modale({ titre: 'Refuser l\'offre', corps: h('div', [h('p', { style: { margin: '0 0 12px', color: 'var(--encre-2)' }, text: 'Refuser ' + AMX.fmtArgent(o.prix) + ' de ' + (o.nom || o.courriel) + ' pour ' + (o.modele || o.vin) + ' ? L\'acheteur en est informé par courriel.' }), h('div.champ', [h('label', 'Message'), message])]),
      boutons: [{ texte: 'Annuler' }, { texte: 'Refuser l\'offre', classe: 'danger', action: function () { return agir('refuser', { message: message.value.trim() }, 'Offre refusée'); } }] });
  };

  /* =================================================================== */
  /*                             EN VENTE                                */
  /* =================================================================== */
  function EnVente(conteneur, ctx) {
    this.conteneur = conteneur; this.liste = cache.vente || []; this.recherche = '';
    this.construire(); this.charger();
    if (ctx.params.vin) this.vinInitial = ctx.params.vin;
  }
  EnVente.prototype.demonter = function () {};
  EnVente.prototype.naviguer = function (ctx) { if (ctx.params.vin) this.modalePublier(ctx.params.vin); };
  EnVente.prototype.construire = function () {
    var self = this;
    this.elKpis = h('div.kpis'); this.elListe = h('div'); this.elOutils = h('div.outils-liste');
    this.conteneur.appendChild(h('div.page', [
      h('div.entete-page', [
        h('div', [h('h1', 'En vente'), h('p#vente-etat', 'La vitrine envoyée aux acheteurs : chaque véhicule publié a sa page publique.')]),
        h('div.actions', (function (l) { return AMX.actionsEntete(l, [l[3]]); })([
          h('button.btn', { html: I.rafraichir + '<span>Rafraîchir</span>', onclick: function () { self.charger(true); } }),
          h('button.btn', { html: I.copier + '<span>Lien de la vitrine</span>', title: 'Copier le lien de la liste complète', onclick: function () { if (!cache.cle) return AMX.toast('Clé non chargée', 'attention'); AMX.copier(AMX.SITE + 'vitrine/index.html?k=' + encodeURIComponent(cache.cle), 'Lien de la vitrine copié'); } }),
          AMX.estAdmin() ? h('button.btn.fantome', { text: 'Régénérer la clé', onclick: function () { self.regenerer(); } }) : null,
          AMX.perm('changerStatut') ? h('button.btn.primaire', { html: I.plus + '<span>Mettre en vente</span>', onclick: function () { self.modalePublier(''); } }) : null,
          AMX.perm('changerStatut') ? h('button.btn', { html: I.plus + '<span>Mettre plusieurs en vente</span>', title: 'Cocher plusieurs véhicules de l\'inventaire et les mettre en vente d\'un coup', onclick: function () { AMX.offres.mettreEnVenteLot([], { apres: function () { self.charger(true); } }); } }) : null
        ]))
      ]),
      this.elKpis, h('div.colonne-liste', [this.elOutils, this.elListe])
    ]));
    this.creerSelection();
  };
  /* 16 nov. : cocher plusieurs véhicules en vente pour les retirer ou changer leurs pays d'un coup. */
  EnVente.prototype.creerSelection = function () {
    var self = this;
    if (this.sel) this.sel.quitter();
    if (!AMX.perm('changerStatut')) { this.sel = null; return; }
    var choisis = function (vins) { return self.liste.filter(function (p) { return vins.indexOf(String(p.vin).toUpperCase()) >= 0 || vins.indexOf(p.vin) >= 0; }); };
    this.sel = AMX.modeSelection({ liste: this.elListe, selecteur: '.ligne-vente', actions: [
      { texte: 'Pays du portail', icone: I.info || '', action: function (vins, vider) { AMX.offres.changerPaysLot(choisis(vins), { apres: function () { vider(); self.charger(true); } }); } },
      { texte: 'Retirer de la vente', icone: I.corbeille || '', danger: true, action: function (vins, vider) { AMX.offres.retirerLot(choisis(vins), { apres: function () { vider(); self.charger(true); } }); } }
    ] });
  };
  EnVente.prototype.charger = function (force) {
    var self = this, etat = document.getElementById('vente-etat');
    if (!cache.vente) { AMX.vider(this.elListe); this.elListe.appendChild(AMX.chargeur('Véhicules en vente')); }
    return Promise.all([AMX.get({ vitrineListe: 1 }), AMX.inventaire.tout().catch(function () { return []; })]).then(function (r) {
      var d = AMX.verifier(r[0], 'Impossible de lire la vitrine');
      cache.vente = d.vehicules || []; cache.cle = d.cle || cache.cle;
      self.liste = cache.vente;
      // 16 nov. : le serveur retire de la vente les véhicules vendus au Livre des ventes (ou partis au registre).
      if (d.retiresVendus && d.retiresVendus.length) {
        var nR = d.retiresVendus.length;
        AMX.toast(nR + ' véhicule' + (nR > 1 ? 's vendus retirés' : ' vendu retiré') + ' de la vente : ' + d.retiresVendus.map(function (x) { var v = vehiculeDe(x.vin); return (v.modele || x.vin) + (v.stock ? ' (' + v.stock + ')' : ''); }).join(', '), 'info', 9000);
      }
      if (etat) etat.textContent = self.liste.length + ' véhicule' + (self.liste.length > 1 ? 's' : '') + ' en vente · synchronisé à ' + new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
      self.rendre(); AMX.rafraichirSousBarre();
      if (self.vinInitial) { var vin = self.vinInitial; self.vinInitial = ''; self.modalePublier(vin); }
    }).catch(function (e) { AMX.vider(self.elListe); self.elListe.appendChild(h('div.vide', [h('div', { html: I.alerte }), h('h3', 'Vitrine indisponible'), h('div', { text: AMX.erreurTexte(e) })])); });
  };
  EnVente.prototype.rendre = function () {
    var self = this;
    AMX.vider(this.elKpis);
    var avecPrix = this.liste.filter(function (p) { return AMX.montant(p.prix) > 0; }).length;
    var sansDesc = this.liste.filter(function (p) { return !String(p.description || '').trim(); }).length;
    var vendus = this.liste.filter(function (p) { var v = vehiculeDe(p.vin); return v.statut === 'arrive' || v.statut === 'comptabilise'; }).length;
    this.elKpis.appendChild(h('div.kpi.neutre', [h('div.valeur', { text: this.liste.length }), h('div.libelle', 'En vente')]));
    this.elKpis.appendChild(h('div.kpi.neutre', [h('div.valeur', { text: avecPrix }), h('div.libelle', 'Avec prix affiché')]));
    this.elKpis.appendChild(h('div.kpi.neutre' + (sansDesc ? '.attention' : ''), [h('div.valeur', { text: sansDesc }), h('div.libelle', 'Sans description')]));
    if (vendus) this.elKpis.appendChild(h('div.kpi.neutre.alerte', [h('div.valeur', { text: vendus }), h('div.libelle', 'Déjà vendus (à retirer)')]));
    AMX.vider(this.elOutils);
    var rech = h('div.recherche', { style: { width: '280px' } }, [h('span', { html: I.recherche }), h('input.saisie', { type: 'search', placeholder: 'Modèle, VIN, # stock', value: this.recherche, oninput: AMX.debounce(function (e) { self.recherche = e.target.value; self.rendreListe(); }, 120) })]);
    if (this.sel) this.elOutils.appendChild(this.sel.bouton);
    this.elOutils.appendChild(rech);
    this.rendreListe();
  };
  EnVente.prototype.rendreListe = function () {
    var self = this, t = this.recherche.toLowerCase();
    var l = this.liste.filter(function (p) { var v = vehiculeDe(p.vin); return !t || [p.vin, v.modele, v.stock, p.description].join(' ').toLowerCase().indexOf(t) >= 0; });
    AMX.vider(this.elListe);
    if (!l.length) { this.elListe.appendChild(h('div.vide', [h('div', { html: I.voiture }), h('h3', 'Aucun véhicule en vente'), h('div', 'Mettez un véhicule de l\'inventaire en vente pour générer sa page publique.')])); return; }
    var ul = h('div.liste');
    l.forEach(function (p) {
      var v = vehiculeDe(p.vin); var st = v.statut ? AMX.statut(v.statut, v._feuille) : null;
      var lien = cache.cle ? lienPublic(cache.cle, p.vin) : '';
      // 16 nov. (Maxime : « on doit pouvoir cliquer sur le véhicule et voir les détails que le client voit ») : un clic sur la
      // ligne (hors boutons et liens) ouvre la page publique du véhicule, telle que l'acheteur la voit.
      var el = h('div.ligne.ligne-vente', { role: 'button', tabindex: '0', title: 'Voir la page telle que le client la voit', 'data-vin': String(p.vin || '').toUpperCase(),
        onclick: function (e) { if (e.target.closest && e.target.closest('button, a, input, select')) return; self.apercuClient(p, v); },
        onkeydown: function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); self.apercuClient(p, v); } } }, [   /* v136 : huit colonnes (le bouton « Envoyer » chevauchait le prix) */
        vignetteVin(p.vin, v.hasPhotos, marque(v.modele)),
        h('div', { style: { minWidth: 0 } }, [h('div.titre', { text: v.modele || p.vin }), h('div.sous', [h('span.vin', { text: p.vin }), v.stock ? h('span.puce.mono', { text: v.stock }) : null, v.compagnie ? h('span.puce', { text: v.compagnie }) : null, st ? h('span.badge.' + st.couleur, { text: st.libelle }) : null, h('span.puce.info', { text: libelleMarches(p), title: 'Pays du portail des acheteurs qui voient ce véhicule' })])]),
        h('div.cell', [h('span.l', 'Description'), h('span.v', { text: p.description || '— aucune —', title: p.description || '' })]),
        h('div.cell.maj', [h('span.l', 'Publié'), h('span.v', { text: AMX.fmtDate(p.publieLe) }), h('span.v.doux', { text: p.publiePar || '' })]),
        h('div.cell.indic', [h('span.l', 'Lien'), h('div.indicateurs', [lien ? h('button.puce.info', { type: 'button', html: 'Copier le lien', onclick: function () { AMX.copier(lien, 'Lien de la page copié'); } }) : null, lien ? h('a.puce', { href: lien, target: '_blank', rel: 'noopener', text: 'Ouvrir' }) : null, p.video ? h('span.puce.ok', { text: 'Vidéo' }) : null])]),
        h('div.montant', [h('span.l', 'Prix'), h('span', { text: AMX.montant(p.prix) > 0 ? AMX.fmtArgent(p.prix) : 'Sur demande' })]),
        h('button.btn.petit', { type: 'button', title: 'Envoyer la page de ce véhicule à des acheteurs inscrits (courriel, texto)', html: I.courriel + '<span>Envoyer à un acheteur</span>', onclick: function () { AMX.offres.envoyerAcheteurs(p.vin, { concession: compagnieVersConcession(v.compagnie) }); } }),
        h('button.btn.petit.pastille-modifier', { 'aria-label': 'Modifier la publication', type: 'button', title: 'Modifier la publication', text: 'Modifier', onclick: function () { self.modalePublier(p.vin, p); } })
      ]);
      ul.appendChild(el);
    });
    this.elListe.appendChild(ul);
  };
  /* 16 nov. : la page publique du véhicule (vitrine/vehicle.html) dans une grande fenêtre — exactement ce que voit le client. */
  EnVente.prototype.apercuClient = function (p, v) {
    var self = this;
    if (!cache.cle) { AMX.toast('Clé de la vitrine pas encore chargée : rafraîchissez la page.', 'attention'); return; }
    var lien = lienPublic(cache.cle, p.vin);
    var cadre = h('iframe.apercu-client', { src: lien, title: 'Page du véhicule vue par le client', loading: 'eager' });
    var corps = h('div.apercu-client-corps', [
      h('p.doux', { style: { margin: '0 0 10px' }, text: 'Voici la page que reçoit l\'acheteur quand vous lui envoyez ce véhicule (le prix, les photos, la description, le rapport CARFAX et le formulaire d\'offre).' }),
      cadre
    ]);
    AMX.modale({ titre: (v && v.modele) || p.vin, large: true, classe: 'apercu-client-voile', corps: corps, proteger: false, boutons: [
      { texte: 'Fermer' },
      { texte: 'Copier le lien', action: function () { AMX.copier(lien, 'Lien de la page copié'); return false; } },
      { texte: 'Ouvrir dans un onglet', action: function () { window.open(lien, '_blank', 'noopener'); return false; } },
      { texte: 'Envoyer à un acheteur', classe: 'primaire', action: function (fermer) { fermer(); AMX.offres.envoyerAcheteurs(p.vin, { concession: compagnieVersConcession(v && v.compagnie) }); return false; } }
    ] });
    if (!document.getElementById('css-apercu-client')) {
      var st = document.createElement('style'); st.id = 'css-apercu-client';
      st.textContent = '.apercu-client-voile .modale.large { width: min(1100px, 96vw); }\n.apercu-client { width: 100%; height: min(72vh, 900px); border: 1px solid var(--ligne); border-radius: 12px; background: #fff; display: block; }\n.ligne-vente[role=button] { cursor: pointer; }\n.ligne-vente[role=button]:focus-visible { outline: 2px solid var(--vert); outline-offset: 2px; }';
      document.head.appendChild(st);
    }
  };
  EnVente.prototype.modalePublier = function (vin, existant) {
    var self = this;
    existant = existant || this.liste.filter(function (p) { return p.vin === String(vin).toUpperCase(); })[0] || null;
    var choisi = vin ? vehiculeDe(vin) : null;
    var champVin = h('input.saisie.mono', { type: 'text', placeholder: 'VIN, modèle ou # stock de l\'inventaire', value: vin || '', disabled: !!existant });
    var suggestions = h('div');
    var contexte = h('div.doux.petit', { style: { marginTop: '6px' } });
    var majContexte = function () {
      var v = vehiculeDe(champVin.value);
      if (v && v.vin) { contexte.textContent = ''; contexte.appendChild(h('span', [h('b', { text: v.modele || '' }), ' · ' + AMX.inventaire.nomFeuille(v._feuille) + (v.stock ? ' · stock ' + v.stock : '') + ' · ', AMX.badgeStatut(v.statut, v._feuille)])); }
      else contexte.textContent = champVin.value ? 'Ce VIN n\'est pas à l\'inventaire : la page publique n\'aura ni modèle ni photos.' : '';
    };
    champVin.addEventListener('input', AMX.debounce(function () {
      var q = champVin.value.trim().toUpperCase(); AMX.vider(suggestions); majContexte();
      if (q.length < 2) return;
      AMX.inventaire.tout().then(function (tout) {
        tout.filter(function (v) { return [v.vin, v.modele, v.stock].join(' ').toUpperCase().indexOf(q) >= 0 && v.statut !== 'comptabilise'; }).slice(0, 6).forEach(function (v) {
          var b = h('button.btn.petit', { type: 'button', style: { marginRight: '6px', marginBottom: '6px' }, text: (v.modele || v.vin) + (v.stock ? ' · ' + v.stock : '') });
          b.addEventListener('click', function () { champVin.value = v.vin; AMX.vider(suggestions); majContexte(); });
          suggestions.appendChild(b);
        });
      });
    }, 150));
    majContexte();
    var prix = h('input.saisie', { type: 'number', step: '100', placeholder: 'Vide = prix sur demande', value: existant ? existant.prix : '' });
    var desc = h('textarea.saisie', { rows: '4', placeholder: 'Ce que l\'acheteur verra : état, équipement, particularités…', text: existant ? existant.description : '' });
    var sticker = h('input.saisie', { type: 'url', placeholder: 'Lien du window sticker (PDF), facultatif' });
    var verif = h('input', { type: 'checkbox' });
    var marchesInit = existant ? marchesDe(existant).map(function (x) { return x[0]; }) : ['CA'];
    var casesMarches = {};
    var blocMarches = h('div.champ', [
      h('label', 'Portail des acheteurs — pays qui voient ce véhicule'),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px 18px' } }, MARCHES.map(function (m) {
        var c = h('input', { type: 'checkbox', checked: marchesInit.indexOf(m[0]) >= 0 });
        casesMarches[m[0]] = c;
        return h('label.case', [c, h('span', { text: m[0] === 'US' ? 'États-Unis' : m[1] })]);
      })),
      h('div.doux.petit', { text: 'Les acheteurs approuvés de ces pays le voient dans leur portail et peuvent l\'acheter. Le lien public de la page ne change pas.' })
    ]);
    var corps = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
      h('div.champ', [h('label', 'Véhicule'), champVin, contexte, suggestions]),
      h('div.grille.c2', [h('div.champ', [h('label', 'Prix demandé ($)'), prix]), h('div.champ', [h('label', 'Window sticker'), sticker])]),
      h('div.champ', [h('label', 'Description'), desc]),
      h('label.case', [verif, h('span', 'Window sticker vérifié (correspond au véhicule)')]),
      blocMarches,
      existant ? h('div.alerte-bloc.info', [h('span', { html: I.info }), h('div', 'Publié le ' + AMX.fmtDate(existant.publieLe, true) + (existant.publiePar ? ' par ' + existant.publiePar : '') + '. Le lien public reste le même après modification.')]) : null
    ]);
    var boutons = [{ texte: 'Annuler' }];
    if (existant) boutons.push({ texte: 'Retirer de la vente', classe: 'danger', action: function (fermer) {
      return AMX.confirmer('Retirer de la vente', 'Le véhicule ' + (choisi && choisi.modele ? choisi.modele : existant.vin) + ' ne sera plus visible sur la vitrine ; les liens déjà envoyés afficheront « véhicule retiré ».', { danger: true, ok: 'Retirer' }).then(function (ok) {
        if (!ok) return false;
        return self.publier({ vin: existant.vin, publie: false, prix: existant.prix, description: existant.description }, 'Retiré de la vente');
      });
    } });
    boutons.push({ texte: existant ? 'Enregistrer' : 'Publier', classe: 'primaire', action: function () {
      var v = champVin.value.trim().toUpperCase();
      if (!/^[A-HJ-NPR-Z0-9]{11,17}$/.test(v)) { champVin.style.borderColor = 'var(--rouge)'; champVin.focus(); AMX.toast('Choisissez un véhicule (VIN).', 'attention'); return false; }
      var marches = MARCHES.map(function (m) { return m[0]; }).filter(function (c) { return casesMarches[c].checked; });
      if (!marches.length) { AMX.toast('Cochez au moins un pays pour le portail des acheteurs.', 'attention'); return false; }
      var corpsReq = { vin: v, publie: true, prix: prix.value.trim(), description: desc.value.trim(), marches: marches };
      if (sticker.value.trim()) corpsReq.sticker = sticker.value.trim();
      if (verif.checked) corpsReq.stickerVerifie = true;
      return self.publier(corpsReq, existant ? 'Modifications enregistrées' : 'Véhicule mis en vente');
    } });
    AMX.modale({ titre: existant ? 'Modifier la mise en vente' : 'Mettre un véhicule en vente', corps: corps, boutons: boutons });
  };
  EnVente.prototype.publier = function (corps, message) {
    var self = this;
    return AMX.post(Object.assign({ action: 'publierVehicule' }, corps), { delai: 60000 }).then(function (d) {
      AMX.verifier(d, 'Publication impossible');
      if (d.cle) cache.cle = d.cle;
      AMX.toast(message, 'ok');
      if (corps.publie && cache.cle) { var lien = lienPublic(cache.cle, corps.vin); AMX.modale({ titre: 'Page publique prête', corps: h('div', [h('p', { style: { margin: '0 0 10px', color: 'var(--encre-2)' }, text: 'Envoyez ce lien à l\'acheteur : il voit les photos, la description et peut faire une offre.' }), h('input.saisie.mono', { value: lien, readonly: true })]), boutons: [{ texte: 'Fermer' }, { texte: 'Copier le lien', classe: 'primaire', action: function () { AMX.copier(lien, 'Lien copié'); return false; } }] }); }
      return self.charger(true);
    }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
  };
  EnVente.prototype.regenerer = function () {
    var self = this;
    AMX.confirmer('Régénérer la clé de la vitrine', 'Tous les liens déjà envoyés aux acheteurs cesseront de fonctionner. Les nouveaux liens utiliseront la nouvelle clé. Continuer ?', { danger: true, ok: 'Régénérer' }).then(function (ok) {
      if (!ok) return;
      AMX.post({ action: 'regenererCleVitrine' }).then(function (d) { AMX.verifier(d, 'Régénération impossible'); cache.cle = d.cle; AMX.toast('Nouvelle clé générée', 'ok'); self.rendre(); }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
    });
  };

  /* =================================================================== */
  /*                             ACHETEURS                               */
  /* =================================================================== */
  function Acheteurs(conteneur, ctx) {
    this.conteneur = conteneur; this.liste = cache.acheteurs || []; this.selection = ctx.params.a || '';
    this.filtres = { recherche: '', statut: '' };
    this.construire(); this.charger();
  }
  Acheteurs.prototype.demonter = function () {};
  Acheteurs.prototype.naviguer = function (ctx) { if ((ctx.params.a || '') !== this.selection) { this.selection = ctx.params.a || ''; this.rendre(); } };
  Acheteurs.prototype.construire = function () {
    var self = this;
    this.elKpis = h('div.kpis'); this.elRail = h('aside.rail'); this.elListe = h('div'); this.elOutils = h('div.outils-liste'); this.elPanneau = h('aside.panneau');
    this.elAgencement = h('div.agencement', [this.elRail, h('div.colonne-liste', [this.elOutils, this.elListe]), this.elPanneau]);
    this.conteneur.appendChild(h('div.page', [
      h('div.entete-page', [
        h('div', [h('h1', 'Acheteurs'), h('p#ach-etat', 'Les concessionnaires qui achètent nos véhicules : invités par courriel, ils remplissent leur fiche eux-mêmes ; les contrats sont ensuite pré-remplis.')]),
        h('div.actions', (function (l) { return AMX.actionsEntete(l, [l[2]]); })([
          h('button.btn.fantome.icone', { title: 'Filtres', html: I.filtre, onclick: function () { self.elRail.classList.toggle('ouvert'); } }),
          h('button.btn', { html: I.rafraichir + '<span>Rafraîchir</span>', onclick: function () { self.charger(true); } }),
          AMX.perm('changerStatut') ? h('button.btn.primaire', { html: I.courriel + '<span>Inviter un acheteur</span>', onclick: function () { self.modaleInviter(null); } }) : null
        ]))
      ]),
      this.elKpis, this.elAgencement
    ]));
    this.construireRail();
  };
  Acheteurs.prototype.construireRail = function () {
    var self = this, f = this.filtres;
    AMX.vider(this.elRail);
    var rech = h('div.recherche', [h('span', { html: I.recherche }), h('input.saisie', { type: 'search', placeholder: 'Nom, entreprise, courriel, ville', value: f.recherche, oninput: AMX.debounce(function (e) { f.recherche = e.target.value; self.rendre(); }, 120) })]);
    var seg = h('div.segment.bloc');
    [['', 'Tous'], ['inscrit', 'Inscrits'], ['invite', 'Invités'], ['portail', 'Portail à approuver']].forEach(function (c) { seg.appendChild(h('button' + (f.statut === c[0] ? '.actif' : ''), { type: 'button', text: c[1], onclick: function () { f.statut = c[0]; self.construireRail(); self.rendre(); } })); });
    this.elRail.appendChild(h('div.groupe', [h('h3', 'Recherche'), rech, h('div', { style: { height: '10px' } }), h('div.etiquette', { style: { marginBottom: '6px' }, text: 'Statut' }), seg]));
  };
  Acheteurs.prototype.charger = function (force) {
    var self = this, etat = document.getElementById('ach-etat');
    if (!cache.acheteurs) { AMX.vider(this.elListe); this.elListe.appendChild(AMX.chargeur('Acheteurs')); }
    var pConc = cache.concessions ? Promise.resolve(cache.concessions) : AMX.get({ leadListe: 1 }).then(function (d) { cache.concessions = (d && d.concessions) || Object.keys(AMX.CONCESSIONS).map(function (k) { return { id: k, nom: AMX.CONCESSIONS[k] }; }); return cache.concessions; }).catch(function () { return Object.keys(AMX.CONCESSIONS).map(function (k) { return { id: k, nom: AMX.CONCESSIONS[k] }; }); });
    return Promise.all([AMX.get({ acheteursExternes: 1 }), pConc]).then(function (r) {
      var d = AMX.verifier(r[0], 'Impossible de lire les acheteurs');
      cache.acheteurs = d.acheteurs || []; self.liste = cache.acheteurs;
      if (etat) etat.textContent = self.liste.length + ' acheteur' + (self.liste.length > 1 ? 's' : '') + ' · synchronisé à ' + new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
      self.rendre(); AMX.rafraichirSousBarre();
    }).catch(function (e) { AMX.vider(self.elListe); self.elListe.appendChild(h('div.vide', [h('div', { html: I.alerte }), h('h3', 'Acheteurs indisponibles'), h('div', { text: AMX.erreurTexte(e) })])); });
  };
  Acheteurs.prototype.rendre = function () {
    var self = this, f = this.filtres;
    AMX.vider(this.elKpis);
    var inscrits = this.liste.filter(function (a) { return a.statut === 'inscrit'; }).length;
    this.elKpis.appendChild(h('button.kpi' + (f.statut === 'inscrit' ? '.actif' : ''), { type: 'button', onclick: function () { f.statut = f.statut === 'inscrit' ? '' : 'inscrit'; self.construireRail(); self.rendre(); } }, [h('div.valeur', { text: inscrits }), h('div.libelle', 'Inscrits'), h('span.pastille', { style: { background: 'var(--vert)' } })]));
    this.elKpis.appendChild(h('button.kpi' + (f.statut === 'invite' ? '.actif' : ''), { type: 'button', onclick: function () { f.statut = f.statut === 'invite' ? '' : 'invite'; self.construireRail(); self.rendre(); } }, [h('div.valeur', { text: this.liste.length - inscrits }), h('div.libelle', 'Invités, en attente'), h('span.pastille', { style: { background: 'var(--ambre)' } })]));
    // 5 nov. : portail des acheteurs — les fiches inscrites qui attendent l'approbation de la direction.
    var aApprouver = this.liste.filter(function (a) { return etatPortail(a) === 'attente'; }).length;
    var ouverts = this.liste.filter(function (a) { return etatPortail(a) === 'approuve'; }).length;
    this.elKpis.appendChild(h('button.kpi' + (f.statut === 'portail' ? '.actif' : '') + (aApprouver ? '.attention' : ''), { type: 'button', title: 'Fiches inscrites dont l\'accès au portail des acheteurs attend votre approbation', onclick: function () { f.statut = f.statut === 'portail' ? '' : 'portail'; self.construireRail(); self.rendre(); } }, [h('div.valeur', { text: aApprouver }), h('div.libelle', 'Portail à approuver'), h('span.pastille', { style: { background: 'var(--ambre)' } })]));
    this.elKpis.appendChild(h('div.kpi', { title: 'Acheteurs qui peuvent entrer au portail' }, [h('div.valeur', { text: ouverts }), h('div.libelle', 'Portail ouvert'), h('span.pastille', { style: { background: 'var(--vert)' } })]));
    var l = this.liste.filter(function (a) { return !f.statut || (f.statut === 'portail' ? etatPortail(a) === 'attente' : a.statut === f.statut); });
    if (f.recherche) { var t = f.recherche.toLowerCase(); l = l.filter(function (a) { return [a.nomLegal, a.nomCommercial, a.signataire, a.courriel, a.ville, a.telephone, paysNom(a), a.siret, a.ein].join(' ').toLowerCase().indexOf(t) >= 0; }); }
    AMX.vider(this.elOutils); this.elOutils.appendChild(h('span.compte', [h('b', { text: l.length }), ' acheteur' + (l.length > 1 ? 's' : '')]));
    AMX.vider(this.elListe);
    if (!l.length) this.elListe.appendChild(h('div.vide', [h('div', { html: I.admin }), h('h3', 'Aucun acheteur'), h('div', 'Invitez un concessionnaire : il recevra un courriel au nom de la concession choisie et remplira sa fiche.')]));
    else { var ul = h('div.liste'); l.forEach(function (a) { ul.appendChild(self.ligne(a)); }); this.elListe.appendChild(ul); }
    this.rendrePanneau();
  };
  Acheteurs.prototype.ligne = function (a) {
    var self = this;
    var inscrit = a.statut === 'inscrit';
    var el = h('div.ligne' + (this.selection === a.id ? '.actif' : ''), { dataset: { id: a.id } }, [
      h('div.vignette', { text: AMX.initiales(a.nomLegal || a.signataire || a.courriel) }),
      h('div', { style: { minWidth: 0 } }, [h('div.titre', { text: a.nomLegal || a.signataire || a.courriel }), h('div.sous', [h('span.doux', { text: a.courriel }), paysDe(a) ? h('span.puce', { text: PAYS[paysDe(a)] }) : null, a.langue === 'en' ? h('span.puce', { text: 'EN' }) : null, etatPortail(a) ? h('span.puce.' + ETATS_PORTAIL[etatPortail(a)].classe, { text: ETATS_PORTAIL[etatPortail(a)].libelle }) : null])]),
      h('div.cell', [h('span.l', 'Contact'), h('span.v', { text: a.signataire || '—' }), h('span.v.doux', { text: a.telephone || '' })]),
      h('div.cell.statut', [h('span.l', 'Statut'), h('span', [h('span.badge.' + (inscrit ? 'vert' : 'ambre'), { text: inscrit ? 'Inscrit' : 'Invité' })]), h('span.jours', { text: inscrit ? 'le ' + AMX.fmtDate(a.inscritLe) : 'le ' + AMX.fmtDate(a.inviteLe) })]),
      h('div.cell.indic', [h('span.l', 'Lieu'), h('span.v', { text: [a.ville, a.province].filter(Boolean).join(', ') || '—' }), a.dernierEnvoiLe ? h('span.v.doux', { text: 'Envoi ' + AMX.fmtDate(a.dernierEnvoiLe) }) : null]),
      h('div.montant', [h('span.l', 'Concession'), h('span', { style: { fontWeight: 500, fontSize: '12px' }, text: a.concession ? nomConcession(a.concession).split(' ')[0] : '—' })]),
      h('button.plus', { 'aria-label': 'Ouvrir la fiche', type: 'button', html: I.chevron })
    ]);
    el.addEventListener('click', function () { self.selectionner(a.id); });
    return el;
  };
  Acheteurs.prototype.selectionner = function (id) {
    this.selection = id;
    history.replaceState(null, '', AMX.lien('offres', 'acheteurs', id ? { a: id } : {}));
    this.elListe.querySelectorAll('.ligne').forEach(function (l) { l.classList.toggle('actif', l.dataset.id === id); });
    this.rendrePanneau();
  };
  Acheteurs.prototype.rendrePanneau = function () {
    var self = this;
    var a = this.selection ? this.liste.filter(function (x) { return x.id === self.selection; })[0] : null;
    this.elAgencement.classList.toggle('avec-panneau', !!a);
    AMX.vider(this.elPanneau);
    if (!a) { this.elPanneau.style.display = 'none'; return; }
    this.elPanneau.style.display = '';
    var inscrit = a.statut === 'inscrit';
    var offresDe = (cache.offres || []).filter(function (o) { return String(o.courriel || '').toLowerCase() === String(a.courriel || '').toLowerCase(); });
    this.elPanneau.appendChild(h('div.carte', [
      h('div.panneau-entete', [
        h('div', { style: { minWidth: 0 } }, [h('h2', { text: a.nomLegal || a.signataire || a.courriel }), h('div.sous', [h('span.badge.' + (inscrit ? 'vert' : 'ambre'), { text: inscrit ? 'Inscrit' : 'Invité' }), a.nomCommercial ? h('span', { text: a.nomCommercial }) : null])]),
        h('button.fermer', { html: I.fermer, onclick: function () { self.selectionner(''); } })
      ]),
      h('div.bloc', [h('h3', 'Fiche'), h('dl.kv.serre', [
        h('dt', 'Signataire'), h('dd', { text: a.signataire || '—' }),
        h('dt', 'Courriel'), h('dd', [h('a', { href: 'mailto:' + a.courriel, text: a.courriel })]),
        h('dt', 'Téléphone'), h('dd', [a.telephone ? h('a', { href: 'tel:' + a.telephone, text: a.telephone }) : '—']),
        h('dt', 'Adresse'), h('dd', { text: [a.adresse, [a.ville, a.province, a.codePostal].filter(Boolean).join(' '), paysNom(a)].filter(Boolean).join(', ') || '—' }),
        h('dt', 'Pays'), h('dd', { text: paysNom(a) || '—' })].concat(numerosDe(a).reduce(function (acc, n) { acc.push(h('dt', n[0]), h('dd', { text: n[1] || '—' })); return acc; }, [])).concat([
        h('dt', 'Langue'), h('dd', { text: a.langue === 'en' ? 'Anglais' : 'Français' }),
        a.dernierEnvoiLe ? h('dt', 'Dernier envoi') : null, a.dernierEnvoiLe ? h('dd', [h('span', { text: AMX.fmtDate(a.dernierEnvoiLe, true) + ' · ' }), h('a', { href: AMX.lien('offres', 'vente', { vin: a.dernierEnvoiVin }), text: (vehiculeDe(a.dernierEnvoiVin).modele || a.dernierEnvoiVin) })]) : null,
        h('dt', 'Invité par'), h('dd', { text: (a.invitePar || '—') + (a.concession ? ' · ' + nomConcession(a.concession) : '') + (a.inviteLe ? ' · ' + AMX.fmtDate(a.inviteLe) : '') }),
        inscrit ? h('dt', 'Inscrit le') : null, inscrit ? h('dd', { text: AMX.fmtDate(a.inscritLe, true) }) : null,
        a.source ? h('dt', 'Source') : null, a.source ? h('dd', { text: a.source === 'contrat' ? 'Créé à la signature d\'un contrat' : 'Invitation' }) : null,
        a.note ? h('dt', 'Note') : null, a.note ? h('dd', { text: a.note }) : null
      ]))]),
      this.blocPortail(a),
      h('div.bloc', [h('h3', 'Actions'), h('div.actions-ligne', [
        inscrit ? h('button.btn.primaire', { html: I.voiture + '<span>Envoyer un véhicule</span>', title: 'Choisir un véhicule de l\'inventaire et lui envoyer sa page (courriel, texto)', onclick: function () { AMX.offres.envoyerVehiculeA(a); } }) : null,
        AMX.perm('changerStatut') ? h('button.btn' + (inscrit ? '' : '.primaire'), { html: I.courriel + '<span>' + (inscrit ? 'Renvoyer le lien de la fiche' : 'Renvoyer l\'invitation') + '</span>', onclick: function () { self.modaleInviter(a); } }) : null,
        h('a.btn', { href: 'mailto:' + a.courriel, html: I.externe + '<span>Écrire</span>' })
      ])]),
      h('div.bloc', [h('h3', 'Offres de cet acheteur'), offresDe.length ? h('ul.chrono', offresDe.map(function (o) { var st = AMX.STATUTS_OFFRE[o.statut] || { libelle: o.statut }; return h('li', [h('a', { href: AMX.lien('offres', 'recues', { o: o.id }), text: (o.modele || o.vin) + ' — ' + AMX.fmtArgent(o.prixFinal || o.contre || o.prix) }), h('div.quand', { text: st.libelle + ' · ' + AMX.fmtDate(o.date) })]); })) : h('div.doux.petit', (cache.offres ? 'Aucune offre.' : 'Ouvrez « Offres reçues » pour charger les offres.'))])
    ]));
  };
  /* Portail des acheteurs (5 nov.) : l'acheteur inscrit n'entre qu'après l'approbation de la direction ;
     il voit alors le stock mis en vente pour son pays et peut l'acheter (offre au prix ou plus basse). */
  Acheteurs.prototype.blocPortail = function (a) {
    var self = this, etat = etatPortail(a);
    var peut = AMX.perm('changerStatut') || AMX.perm('voirResultats');
    var e = ETATS_PORTAIL[etat];
    var lignes = [
      h('dt', 'Accès'), h('dd', [e ? h('span.puce.' + e.classe, { text: e.libelle }) : h('span.doux', { text: 'Fiche pas encore remplie' })])
    ];
    if (a.portailLe && etat !== 'attente') lignes.push(h('dt', etat === 'approuve' ? 'Ouvert' : 'Changé'), h('dd', { text: AMX.fmtDate(a.portailLe, true) + (a.portailPar ? ' par ' + a.portailPar : '') }));
    if (etat === 'approuve') {
      lignes.push(h('dt', 'Stock visible'), h('dd', { text: 'Véhicules en vente pour ' + (paysNom(a) || 'Canada') }));
      lignes.push(h('dt', 'Dernière visite'), h('dd', { text: a.portailVuLe ? AMX.fmtDate(a.portailVuLe, true) + (a.portailConnecte ? ' · ' + a.portailConnecte + ' appareil' + (a.portailConnecte > 1 ? 's' : '') + ' connecté' + (a.portailConnecte > 1 ? 's' : '') : '') : 'Jamais connecté' }));
    }
    var boutons = [];
    if (peut && a.statut === 'inscrit') {
      if (etat !== 'approuve') boutons.push(h('button.btn.primaire', { type: 'button', html: I.ok + '<span>' + (etat === 'suspendu' ? 'Rouvrir l\'accès' : 'Approuver l\'accès') + '</span>', onclick: function () { self.modaleAcces(a, 'approuve'); } }));
      else boutons.push(h('button.btn.danger', { type: 'button', text: 'Suspendre l\'accès', onclick: function () { self.modaleAcces(a, 'suspendu'); } }));
    }
    boutons.push(h('button.btn', { type: 'button', html: I.copier + '<span>Copier le lien du portail</span>', onclick: function () { AMX.copier(URL_PORTAIL, 'Lien du portail copié'); } }));
    return h('div.bloc', [h('h3', 'Portail des acheteurs'), h('dl.kv.serre', lignes), h('div.actions-ligne', boutons)]);
  };
  Acheteurs.prototype.modaleAcces = function (a, acces) {
    var self = this, nom = a.nomLegal || a.signataire || a.courriel;
    var prevenir = h('input', { type: 'checkbox' });
    var corps = acces === 'approuve'
      ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
          h('p', { style: { margin: 0, color: 'var(--encre-2)' }, text: nom + ' pourra se connecter au portail des acheteurs avec ' + a.courriel + ' (code par courriel ou par texto). Il verra seulement les véhicules mis en vente pour ' + (paysNom(a) || 'Canada') + ' et pourra les acheter au prix demandé ou faire une offre ; l\'offre arrive dans « Offres reçues » comme celles de la vitrine.' }),
          h('label.case', [prevenir, h('span', 'Prévenir l\'acheteur par courriel (lien du portail, au nom de la concession)')])
        ])
      : h('p', { style: { margin: 0, color: 'var(--encre-2)' }, text: nom + ' ne pourra plus entrer au portail ; ses appareils connectés sont déconnectés tout de suite. Ses offres en cours restent dans « Offres reçues ».' });
    AMX.modale({ titre: acces === 'approuve' ? 'Ouvrir l\'accès au portail' : 'Suspendre l\'accès au portail', corps: corps, boutons: [{ texte: 'Annuler' }, { texte: acces === 'approuve' ? 'Approuver' : 'Suspendre', classe: acces === 'approuve' ? 'primaire' : 'danger', action: function () {
      return AMX.post({ action: 'acheteurPortailAcces', id: a.id, acces: acces, prevenir: !!prevenir.checked }).then(function (d) {
        AMX.verifier(d, 'Changement impossible');
        if (!d.acheteur) throw new Error('Le script n\'est pas à jour : redéployez-le (PortailAcheteurs.gs).');
        var i = (cache.acheteurs || []).map(function (x) { return x.id; }).indexOf(a.id);
        if (i >= 0) cache.acheteurs[i] = d.acheteur;
        self.liste = cache.acheteurs || self.liste;
        if (acces === 'approuve') AMX.toast(d.courrielEnvoye === false ? 'Accès ouvert, mais le courriel n\'est pas parti.' : (d.courrielEnvoye ? 'Accès ouvert — courriel envoyé à ' + a.courriel : 'Accès au portail ouvert'), d.courrielEnvoye === false ? 'attention' : 'ok');
        else AMX.toast('Accès au portail suspendu', 'ok');
        self.rendre(); AMX.rafraichirSousBarre();
        return true;
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    } }] });
  };
  Acheteurs.prototype.modaleInviter = function (existant) {
    var self = this;
    var courriel = h('input.saisie', { type: 'email', placeholder: 'acheteur@concession.com', value: existant ? existant.courriel : '', disabled: !!existant });
    var nom = h('input.saisie', { type: 'text', placeholder: 'Prénom et nom', value: existant ? existant.signataire : '' });
    var entreprise = h('input.saisie', { type: 'text', placeholder: 'Nom de la concession acheteuse', value: existant ? existant.nomLegal : '' });
    var concession = h('select.saisie');
    (cache.concessions || Object.keys(AMX.CONCESSIONS).map(function (k) { return { id: k, nom: AMX.CONCESSIONS[k] }; })).forEach(function (c) { concession.appendChild(h('option', { value: c.id, text: c.nom })); });
    concession.appendChild(h('option', { value: 'groupe', text: 'Groupe Automax' }));   // 16 nov. : invitation au nom du groupe (réponses à l'adresse du groupe)
    concession.value = (existant && existant.concession) || AMX.memo.lire('ach_concession', '') || concession.value;
    var langue = 'fr'; if (existant && existant.langue === 'en') langue = 'en';
    var pays = h('select.saisie', [h('option', { value: '', text: 'L\'acheteur choisira' })].concat(Object.keys(PAYS).map(function (c) { return h('option', { value: c, text: PAYS[c] }); })));
    pays.value = (existant && paysDe(existant)) || AMX.memo.lire('ach_pays', '') || '';
    // 16 nov. : l'accès au portail des acheteurs ouvert dès l'inscription (l'acheteur ne voit rien avant d'avoir rempli sa fiche).
    var avance = h('input', { type: 'checkbox', checked: existant ? existant.portail === 'approuve' : AMX.memo.lire('ach_avance', '1') !== '0', disabled: !!(existant && existant.portail === 'suspendu') });
    var segLangue = h('div.segment');
    var majLangue = function () { AMX.vider(segLangue); [['fr', 'Français'], ['en', 'English']].forEach(function (l) { segLangue.appendChild(h('button' + (langue === l[0] ? '.actif' : ''), { type: 'button', text: l[1], onclick: function () { langue = l[0]; majLangue(); } })); }); };
    majLangue();
    var corps = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
      h('p', { style: { margin: 0, color: 'var(--encre-2)' }, text: existant ? 'Un nouveau courriel part au nom de la concession choisie, avec le lien de sa fiche.' : 'L\'acheteur reçoit un courriel au nom de la concession choisie avec un lien pour inscrire sa concession (coordonnées, numéros de taxes). Ses offres et contrats seront ensuite pré-remplis.' }),
      h('div.champ', [h('label', 'Courriel'), courriel]),
      h('div.grille.c2', [h('div.champ', [h('label', 'Nom du contact'), nom]), h('div.champ', [h('label', 'Entreprise'), entreprise])]),
      h('div.grille.c2', [h('div.champ', [h('label', 'Invitation au nom de'), concession]), h('div.champ', [h('label', 'Langue du courriel'), segLangue])]),
      h('div.grille.c2', [h('div.champ', [h('label', 'Pays de l\'acheteur'), pays]), h('div.doux.petit', { style: { alignSelf: 'end', paddingBottom: '8px' }, text: 'Sa fiche demandera les numéros de son pays : Canada (permis, NEQ, TPS/TVQ), États-Unis (EIN, licence), France (SIRET, TVA intra, APE 4511Z, EORI, RCS, RNE).' })]),
      h('label.case', { style: { display: 'flex', gap: '8px', alignItems: 'flex-start' } }, [avance, h('span', { text: 'Ouvrir son accès au portail des acheteurs dès son inscription (sinon, vous l\'approuvez ensuite). Le courriel explique toute la marche à suivre : inscription, connexion par code, offres et contrat.' })])
    ]);
    AMX.modale({ titre: existant ? 'Renvoyer l\'invitation' : 'Inviter un acheteur', corps: corps, boutons: [{ texte: 'Annuler' }, { texte: existant ? 'Renvoyer' : 'Envoyer l\'invitation', classe: 'primaire', action: function (fermer) {
      var c = courriel.value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) { courriel.style.borderColor = 'var(--rouge)'; courriel.focus(); return false; }
      AMX.memo.ecrire('ach_concession', concession.value); AMX.memo.ecrire('ach_pays', pays.value); AMX.memo.ecrire('ach_avance', avance.checked ? '1' : '0');
      return AMX.post({ action: 'acheteurExterneInviter', courriel: c, nom: nom.value.trim(), entreprise: entreprise.value.trim(), concession: concession.value, langue: langue, paysCode: pays.value, renvoyer: !!existant, portailAvance: avance.checked }).then(function (d) {
        AMX.verifier(d, 'Invitation impossible');
        if (d.deja && !existant) AMX.toast('Cet acheteur est déjà inscrit.', 'attention');
        else if (d.courrielEnvoye === false) AMX.toast('Fiche créée, mais le courriel n\'est pas parti : ' + (d.courrielErreur || 'raison inconnue'), 'attention', 9000);
        else AMX.toast('Invitation envoyée à ' + c, 'ok');
        if (d.url) { fermer(); AMX.modale({ titre: 'Lien d\'inscription', corps: h('div', [h('p', { style: { margin: '0 0 10px', color: 'var(--encre-2)' }, text: 'Le même lien que dans le courriel, à envoyer par texto ou autrement si besoin.' }), h('input.saisie.mono', { value: d.url, readonly: true })]), boutons: [{ texte: 'Fermer' }, { texte: 'Copier', classe: 'primaire', action: function () { AMX.copier(d.url, 'Lien copié'); return false; } }] }); }
        return self.charger(true).then(function () { return true; });
      }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); return false; });
    } }] });
  };
})();
